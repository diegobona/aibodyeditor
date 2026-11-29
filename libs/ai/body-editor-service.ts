import { Buffer } from 'node:buffer';
import { bodyEditConfig, LEGACY_BODY_EDIT_INTENSITIES } from '../../config/body-editor';
import { BODY_EDIT_CREDIT_COST, BODY_EDIT_WELCOME_CREDITS } from '../../config/credits';
import { BodyImageEditError, prepareBodyImageEdit, type editBodyImage, type BodyImageEditOptions } from './body-edit';
import { BodyEditError, type BodyEditRepository, type BodyEditResultStore, type BodyEditOutcome } from '../credits/body-edit-types';
import { isTransientDatabaseError } from '../database/shared/transient-error';

export { BodyEditError as BodyEditorServiceError } from '../credits/body-edit-types';
export type { BodyEditOutcome } from '../credits/body-edit-types';
export interface SubmitBodyEdit {
  userId: string;
  requestId: string;
  image: BodyImageEditOptions['sourceImage'];
  mode: BodyImageEditOptions['mode'];
  intensity?: BodyImageEditOptions['intensity'];
  instructions?: string;
  focus?: BodyImageEditOptions['focus'];
}
export interface BodyEditorService {
  submit(input: SubmitBodyEdit): Promise<BodyEditOutcome>;
  getJob(input: { userId: string; jobId: string }): Promise<BodyEditOutcome>;
  getRequest(input: { userId: string; requestId: string }): Promise<BodyEditOutcome>;
}
export const isBodyEditUuid = (value: string) => /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value);

// Only idempotent terminal transitions may retry. Never repeat a reservation,
// provider generation or storage upload after an uncertain acknowledgement.
async function settleJob(operation: () => Promise<BodyEditOutcome>, jobId: string): Promise<BodyEditOutcome> {
  for (let attempt = 0; ; attempt++) {
    try { return await operation(); }
    catch (error) {
      if (attempt === 0 && isTransientDatabaseError(error)) {
        await new Promise(resolve => setTimeout(resolve, 250));
        continue;
      }
      console.warn('[body-edit] settlement unavailable', { jobId, connectionFailure: isTransientDatabaseError(error) });
      throw new BodyEditError('INTERNAL_ERROR', 500, jobId);
    }
  }
}

export function createBodyEditorService(deps: {
  repository: BodyEditRepository;
  storage: BodyEditResultStore;
  editImage: typeof editBodyImage;
  checkAvailable: () => boolean | Promise<boolean>;
  now?: () => Date;
  newJobId?: () => string;
}): BodyEditorService {
  const now = deps.now ?? (() => new Date());
  return {
    async submit(input) {
      if (!input?.userId || !isBodyEditUuid(input.requestId ?? '')) throw new BodyEditError('INVALID_INPUT', 400);
      const options: BodyImageEditOptions = { sourceImage: input.image, mode: input.mode, intensity: input.intensity, instructions: input.instructions, ...(input.focus !== undefined ? { focus: input.focus } : {}) };
      let prepared: ReturnType<typeof prepareBodyImageEdit>;
      try { prepared = prepareBodyImageEdit(options); }
      catch (error) {
        const code = (error as { code?: string }).code;
        if (code === 'INVALID_INSTRUCTIONS') throw new BodyEditError('INVALID_INSTRUCTIONS', 400);
        const unavailable = code === 'INVALID_CONFIGURATION';
        throw new BodyEditError(unavailable ? 'NOT_CONFIGURED' : 'INVALID_INPUT', unavailable ? 503 : 400);
      }
      options.instructions = prepared.instructions;
      if (!(await deps.checkAvailable())) throw new BodyEditError('NOT_CONFIGURED', 503);
      // Preserve the hash format of old in-flight requests when an old client retries.
      const hashIntensity = typeof input.intensity === 'string' && Object.hasOwn(LEGACY_BODY_EDIT_INTENSITIES, input.intensity)
        ? input.intensity : prepared.intensity;
      const prefix = new TextEncoder().encode(prepared.focus
        ? `body-edit:v3\0${JSON.stringify({ mode: prepared.mode, intensity: prepared.intensity, mimeType: prepared.mimeType, focus: prepared.focus, instructions: prepared.instructions })}\0`
        : prepared.instructions
        ? `body-edit:v2\0${JSON.stringify({ mode: prepared.mode, intensity: prepared.intensity, mimeType: prepared.mimeType, instructions: prepared.instructions })}\0`
        : `${prepared.mode}\0${hashIntensity}\0${prepared.mimeType}\0`);
      const hashInput = new Uint8Array(prefix.length + input.image.bytes.length);
      hashInput.set(prefix); hashInput.set(input.image.bytes, prefix.length);
      const digest = await crypto.subtle.digest('SHA-256', hashInput);
      const inputHash = Buffer.from(digest).toString('hex');
      const started = now();
      const reserved = await deps.repository.reserve({
        jobId: (deps.newJobId ?? (() => crypto.randomUUID()))(), userId: input.userId, requestId: input.requestId.toLowerCase(),
        inputHash, mode: prepared.mode, intensity: prepared.intensity, model: prepared.model,
        ...(prepared.focus ? { focus: prepared.focus } : {}),
        costCredits: BODY_EDIT_CREDIT_COST,
        trialCredits: BODY_EDIT_WELCOME_CREDITS,
        now: started, deadlineAt: new Date(started.getTime() + bodyEditConfig.timeoutMs + bodyEditConfig.resultTimeoutMs + 10_000),
      });
      // A matching request hash also fixes scope for guest retries without a credit ledger.
      const withFocus = (outcome: BodyEditOutcome): BodyEditOutcome => prepared.focus
        ? { ...outcome, job: { ...outcome.job, focus: prepared.focus } } : outcome;
      if (reserved.reused) return withFocus(reserved);
      const jobId = reserved.job.id;
      let storedKey: string | undefined;
      let stage: 'provider' | 'storage' | 'complete' = 'provider';
      try {
        const result = await deps.editImage(options);
        // CDN results already contain validated bytes. Do not inflate 4K images to
        // base64 and then decode them again before writing private storage.
        const match = result.imageBytes ? null : /^data:(image\/(?:png|jpeg|webp));base64,([A-Za-z0-9+/]+=*)$/.exec(result.imageUrl);
        const mimeType = result.imageBytes && result.outputFormat ? `image/${result.outputFormat}` : match?.[1];
        const decoded = match ? Buffer.from(match[2], 'base64') : undefined;
        const bytes = result.imageBytes ?? (decoded ? new Uint8Array(decoded.buffer, decoded.byteOffset, decoded.byteLength) : undefined);
        if (!bytes || !mimeType) throw new BodyEditError('RESULT_UNAVAILABLE');
        stage = 'storage';
        storedKey = await deps.storage.put(jobId, bytes, mimeType);
        stage = 'complete';
        const key = storedKey;
        const outcome = await settleJob(() => deps.repository.succeed(input.userId, jobId, key, mimeType, now()), jobId);
        if (outcome.job.status !== 'succeeded') await deps.storage.delete(storedKey).catch(() => undefined);
        return withFocus(outcome);
      } catch (error) {
        // A lost COMMIT reply can mean success. Do not refund/delete that output
        // just because its acknowledgement could not be read; reconcile by ID.
        if (stage === 'complete') throw error;
        const allowed = new Set(['TIMEOUT', 'CANCELLED', 'UPSTREAM_ERROR', 'INVALID_RESPONSE', 'OUTPUT_TOO_LARGE', 'ASYNC_RESPONSE', 'NOT_CONFIGURED', 'RESULT_UNAVAILABLE']);
        const rawCode = (error as { code?: string })?.code;
        const code = stage === 'storage' ? 'STORAGE_ERROR' : allowed.has(rawCode ?? '') ? rawCode! : 'UPSTREAM_ERROR';
        // Never log original photos, full URLs, credentials or raw provider/storage messages.
        console.warn('[body-edit] failed', {
          jobId, provider: 'openai', model: prepared.model, mode: prepared.mode, intensity: prepared.intensity, stage, code,
          ...(error instanceof BodyImageEditError ? {
            providerRequestId: error.requestId, upstreamStatus: error.status, diagnostic: error.diagnostic,
          } : {}),
        });
        const outcome = await settleJob(() => deps.repository.fail(input.userId, jobId, code, now()), jobId);
        if (storedKey && outcome.job.status !== 'succeeded') await deps.storage.delete(storedKey).catch(() => undefined);
        return withFocus(outcome);
      }
    },
    async getJob({ userId, jobId }) {
      if (!isBodyEditUuid(jobId)) throw new BodyEditError('NOT_FOUND', 404);
      return deps.repository.get(userId, jobId, now());
    },
    async getRequest({ userId, requestId }) {
      if (!isBodyEditUuid(requestId)) throw new BodyEditError('NOT_FOUND', 404);
      return deps.repository.getByRequest(userId, requestId, now());
    },
  };
}
