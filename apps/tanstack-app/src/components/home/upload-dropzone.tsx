import { SocialAuth, useSocialSignIn } from "@/components/social-auth";
import GoogleIcon from "@libs/ui/icons/google.svg";
import { useEffect, useId, useMemo, useRef, useState, type DragEvent, type RefObject } from "react";
import { ChevronDown, Download, Images, ImageUp, LoaderCircle, PencilLine, RefreshCw, Sparkles, X } from "lucide-react";
import { authClientReact } from "@libs/auth/authClient";
import { Button } from "@libs/react-shared/ui/button";
import { CreditPackOptions } from "@/components/credit-pack-purchase";
import { Textarea } from "@libs/react-shared/ui/textarea";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@libs/react-shared/ui/dialog";
import { BodyEditComparison } from "@libs/react-shared/components/body-edit-comparison";
import { loadBodyEditResultFile, loadSavedBodyEdit } from '@libs/react-shared/utils/body-edit-result-file';
import { readSavedBodyEdit, clearSavedBodyEdit } from '@libs/react-shared/utils/body-edit-history-handoff';
import { BodyEditIntensitySlider } from "@libs/react-shared/components/body-edit-intensity";
import { BodyContourPreview } from "@libs/react-shared/components/body-contour-preview";
import { useBodyEdit, type BodyEditView } from "@libs/react-shared/hooks/use-body-edit";
import { useBodyEditBatch } from "@libs/react-shared/hooks/use-body-edit-batch";
import { useBodyEditAccount } from "@libs/react-shared/hooks/use-body-edit-account";
import { cn } from "@libs/ui/utils/cn";
import {
  BODY_EDIT_BATCH_MAX_FILES,
  BODY_EDIT_MODES,
  BODY_EDIT_INTENSITY,
  bodyEditConfig,
  type BodyEditMode,
  type BodyEditIntensity,
} from "../../../../../config/body-editor";
import { BODY_EDIT_CREDIT_COST } from "../../../../../config/credits";
import { BODY_EDIT_FOCUS_MODES, MUSCLE_EDIT_FOCI, type BodyEditFocus } from "../../../../../config/body-editor-focus";
import { useTranslation } from "@/hooks/use-translation";
// import { LoginForm } from "@/components/login-form";
// import { SignupForm } from "@/components/signup-form";
import { localizedPath } from "@/lib/i18n-path";
import { BodyEditBatchPanel } from "./body-edit-batch-panel";
import { PreparedPhotoList } from "./prepared-photo-list";
import { photoKey } from "./batch-photo-thumbnail";
import { BatchPickerHint, BatchPickerLaunch } from "./batch-photo-picker";
import type { EditorPhotoSource, EditorSample, EditorSettings } from "./showcase-data";

type SavedPhoto = { file?: File; name: string; result: BodyEditView };
type PreparedPhotos = { first: File; remaining: File[]; saved?: SavedPhoto };

/** Load the original half as a photo for the shared outline and editing flow. */
async function sampleOriginal(sample: EditorSample): Promise<File> {
  const url = new URL(sample.src, window.location.origin);
  if (
    url.origin !== window.location.origin ||
    !url.pathname.startsWith("/examples/")
  )
    throw new Error("INVALID_INPUT");
  const response = await fetch(url.toString(), { credentials: "same-origin" });
  if (!response.ok) throw new Error("INVALID_INPUT");
  const bitmap = await createImageBitmap(await response.blob());
  try {
    const canvas = document.createElement("canvas");
    canvas.width = Math.floor(bitmap.width / 2);
    canvas.height = bitmap.height;
    const context = canvas.getContext("2d");
    if (!context) throw new Error("INVALID_INPUT");
    context.drawImage(
      bitmap,
      0,
      0,
      canvas.width,
      canvas.height,
      0,
      0,
      canvas.width,
      canvas.height,
    );
    const blob = await new Promise<Blob>((resolve, reject) =>
      canvas.toBlob(
        (value) =>
          value ? resolve(value) : reject(new Error("INVALID_INPUT")),
        "image/png",
      ),
    );
    return new File([blob], sample.id + "-original.png", { type: "image/png" });
  } finally {
    bitmap.close();
  }
}

export function UploadDropzone({
  className,
  layout = "card",
  compactWorkbench = false,
  selectedMode,
  defaultMode = "slim",
  defaultIntensity = BODY_EDIT_INTENSITY.default,
  focus,
  onModeChange,
  sample,
  onSampleClear,
  onPendingChange,
  onPhotoChange,
  photoInputRef,
  onSettingsChange,
  preserveSettingsOnPhotoChange = false,
}: {
  className?: string;
  layout?: "card" | "workbench";
  compactWorkbench?: boolean;
  selectedMode?: BodyEditMode;
  defaultMode?: BodyEditMode;
  defaultIntensity?: BodyEditIntensity;
  focus?: BodyEditFocus;
  onModeChange?: (mode: BodyEditMode) => void;
  sample?: EditorSample;
  onSampleClear?: () => void;
  onPendingChange?: (pending: boolean) => void;
  onPhotoChange?: (source: EditorPhotoSource) => void;
  photoInputRef?: RefObject<HTMLInputElement | null>;
  onSettingsChange?: (settings: EditorSettings) => void;
  preserveSettingsOnPhotoChange?: boolean;
}) {
  const { t, locale } = useTranslation();
  const copy = t.home.upload,
    editCopy = t.home.editing;
  const session = authClientReact.useSession();
  const editing = useBodyEdit(session.data?.user?.id, session.isPending);
  const wallet = useBodyEditAccount(session.data?.user?.id, session.isPending);
  const batch = useBodyEditBatch(session.data?.user?.id);
  const inputId = useId();
  const localInputRef = useRef<HTMLInputElement>(null);
  const inputRef = photoInputRef ?? localInputRef;
  const editorRef = useRef<HTMLDivElement>(null);
  const [file, setFile] = useState<File | null>(null);
  const [prepared, setPrepared] = useState<PreparedPhotos>();
  const [queueError, setQueueError] = useState("");
  const selectionOwner = useRef(session.data?.user?.id);
  const [pickerSession, setPickerSession] = useState(0);
  const [photoSource, setPhotoSource] = useState<EditorPhotoSource>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [localMode, setLocalMode] = useState<BodyEditMode>(defaultMode);
  const [inheritedFocus, setInheritedFocus] = useState<BodyEditFocus>();
  const [customMuscleRecipe, setCustomMuscleRecipe] = useState(false);
  const [intensity, setIntensity] = useState<BodyEditIntensity>(defaultIntensity);
  const [instructions, setInstructions] = useState("");
  const inheritedInstructions = useRef<{ mode: BodyEditMode; focus?: BodyEditFocus } | undefined>(undefined);
  const [instructionsOpen, setInstructionsOpen] = useState(false);
  const [error, setError] = useState(""),
    [dragging, setDragging] = useState(false);
  const [signinOpen, setSigninOpen] = useState(false),
    [preparing, setPreparing] = useState(false);
  // const [signup, setSignup] = useState(false);
  const [creditsOpen, setCreditsOpen] = useState(false);
  const googleLogin = useSocialSignIn(async () => {
    await session.refetch();
    setSigninOpen(false);
    setError('');
  });
  const [loadingSample, setLoadingSample] = useState(false);
  const [downloading, setDownloading] = useState(false);
  const [continuing, setContinuing] = useState(false);
  const batchUncertain = batch.items.some(item => item.status === 'uncertain');
  const batchChecking = batch.items.some(item => item.status === 'checking');
  const batchBusy = batch.running || batchUncertain;
  const [historyLoading, setHistoryLoading] = useState(false), [historyError, setHistoryError] = useState(false), [historyAttempt, setHistoryAttempt] = useState(0);
  const continuationRequest = useRef<AbortController | null>(null);
  const mounted = useRef(true);
  const currentOwner = useRef(session.data?.user?.id ?? 'guest');
  currentOwner.current = session.data?.user?.id ?? 'guest';
  const [reference, setReference] = useState<EditorSample>();
  const [sampleNeedsGeneration, setSampleNeedsGeneration] = useState(false);
  const [generatedSettings, setGeneratedSettings] = useState<EditorSettings>();
  const [mobileView, setMobileView] = useState<"original" | "result">("original");
  const workbench = layout === "workbench";
  const workspace = t.home.examples;
  const startLock = useRef(false);
  const inheritedMuscleFocus = inheritedFocus && (MUSCLE_EDIT_FOCI as readonly BodyEditFocus[]).includes(inheritedFocus);
  const selectedFocus = focus === "muscle" && inheritedMuscleFocus ? inheritedFocus : focus ?? inheritedFocus;
  const mode = selectedFocus ? BODY_EDIT_FOCUS_MODES[selectedFocus] : selectedMode ?? localMode,
    pending = editing.pending || preparing;
  // Preserve older mixed-area recipes; choosing any muscle area fixes its scope.
  const activeFocus = selectedFocus ?? (mode === "muscle" && !customMuscleRecipe ? "muscle" : undefined);
  const showMuscleTargets = mode === "muscle";
  const focusedCopy = activeFocus ? t.home.focusedEditing[activeFocus] : undefined;
  const pendingLabel = editing.checkingPrevious ? editCopy.checkingPrevious : editCopy.pending;
  const unresolved = editing.error?.uncertain === true,
    locked = pending || unresolved || continuing || batchBusy;
  const available = editing.config?.available,
    cost = editing.config?.costCredits ?? BODY_EDIT_CREDIT_COST;
  const needsCredits = Boolean(session.data?.user && wallet.account && wallet.account.balance < cost);
  useEffect(() => {
    if (session.isPending) return;
    const nextOwner = session.data?.user?.id;
    if (selectionOwner.current && selectionOwner.current !== nextOwner) {
      clearDraft();
      setCreditsOpen(false);
      setPickerSession(value => value + 1);
    }
    selectionOwner.current = nextOwner;
  }, [session.data?.user?.id, session.isPending]);
  const aliases: Record<string, string> = {
    UNAUTHORIZED: "UNAUTHENTICATED",
    INVALID_ORIGIN: "FORBIDDEN",
    IDEMPOTENCY_CONFLICT: "CONFLICT",
    INTERNAL_ERROR: "UNKNOWN",
    STORAGE_ERROR: "RESULT_UNAVAILABLE",
  };
  const code = editing.error
    ? (aliases[editing.error.code] ?? editing.error.code)
    : "";
  const editError = code
    ? (editCopy.errors[code as keyof typeof editCopy.errors] ??
      editCopy.errors.UNKNOWN)
    : "";
  useEffect(() => {
    mounted.current = true;
    // The native picker can return files before React has hydrated the upload area.
    if (inputRef.current?.files?.length) takeSelection(inputRef.current);
    return () => { mounted.current = false; continuationRequest.current?.abort(); };
  }, []);
  useEffect(() => {
    onPendingChange?.(locked);
  }, [locked, onPendingChange]);
  useEffect(() => {
    onPhotoChange?.(photoSource);
  }, [photoSource, onPhotoChange]);
  useEffect(() => {
    onSettingsChange?.({ mode, intensity, instructions, focus: activeFocus });
  }, [mode, intensity, instructions, activeFocus, onSettingsChange]);
  useEffect(() => {
    if (!file) {
      setPreviewUrl(null);
      return;
    }
    const url = URL.createObjectURL(file);
    setPreviewUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [file]);
  useEffect(() => {
    if (!sample) {
      setLoadingSample(false);
      return;
    }
    if (locked) return;
    let active = true;
    if (batch.items.length) batch.reset();
    clearSavedBodyEdit(); setHistoryError(false);
    setError("");
    setInheritedFocus(sample.focus);
    setCustomMuscleRecipe(sample.mode === "muscle" && !sample.focus && Boolean(sample.instructions?.trim()));
    setLocalMode(sample.mode);
    onModeChange?.(sample.mode);
    setIntensity(sample.intensity ?? BODY_EDIT_INTENSITY.default);
    inheritedInstructions.current = sample.instructions ? { mode: sample.mode, focus: sample.focus } : undefined;
    setInstructions(sample.instructions ?? "");
    setInstructionsOpen(Boolean(sample.instructions));
    if (sample.loadPhoto === false) {
      setLoadingSample(false);
      return;
    }
    setPrepared(undefined);
    editing.reset();
    setReference(undefined);
    setSampleNeedsGeneration(false);
    setMobileView("original");
    setFile(null);
    setPreviewUrl(null);
    setPhotoSource(null);
    setLoadingSample(true);
    if (inputRef.current) inputRef.current.value = "";
    void sampleOriginal(sample)
      .then((source) => { if (active) { setFile(source); setPhotoSource("sample"); setReference(sample); } })
      .catch(() => { if (active) setError(editCopy.errors.INVALID_INPUT); })
      .finally(() => { if (active) setLoadingSample(false); });
    return () => { active = false; };
  }, [sample]);
  useEffect(() => {
    if (inheritedInstructions.current && (inheritedInstructions.current.mode !== mode || inheritedInstructions.current.focus !== activeFocus)) {
      inheritedInstructions.current = undefined;
      setInstructions("");
    }
  }, [mode, activeFocus]);
  useEffect(() => {
    if (code === "UNAUTHENTICATED" || code === "TRIAL_EXHAUSTED") setSigninOpen(true);
    if (code === 'INSUFFICIENT_CREDITS') { setCreditsOpen(true); void wallet.refresh(); }
  }, [code]);
  useEffect(() => {
    if (editing.result && editing.result.credits.charged > 0) wallet.setBalance(editing.result.credits.balance);
  }, [editing.result, wallet.setBalance]);
  useEffect(() => {
    if (editing.error?.refunded && !editing.error.guest) void wallet.refresh();
  }, [editing.error]);
  useEffect(() => {
    if (session.data?.user?.id) setSigninOpen(false);
  }, [session.data?.user?.id]);
  function photoError(candidate: File) {
    if (!(bodyEditConfig.allowedMimeTypes as readonly string[]).includes(candidate.type)) return copy.errors.type;
    if (!candidate.size) return editCopy.errors.INVALID_INPUT;
    if (candidate.size > bodyEditConfig.maxInputBytes) return copy.errors.size;
    return "";
  }
  const pickFile = (candidate: File | undefined, group?: PreparedPhotos, keepSettings = preserveSettingsOnPhotoChange) => {
    if (!candidate || locked || startLock.current) return;
    const message = photoError(candidate);
    if (message) { setError(message); return; }
    if (batch.items.length && !batch.reset()) return;
    setError("");
    setQueueError("");
    setPrepared(group);
    editing.reset();
    if (!keepSettings) {
      inheritedInstructions.current = undefined;
      setInstructions("");
      setInstructionsOpen(false);
    }
    setReference(undefined);
    setSampleNeedsGeneration(false);
    setGeneratedSettings(undefined);
    setMobileView("original");
    setFile(candidate);
    setPhotoSource("local");
    clearSavedBodyEdit(); setHistoryError(false);
    onSampleClear?.();
  };
  function mergeSelection(selection: FileList | File[], existing: File[], saved?: SavedPhoto) {
    const batchCopy = t.home.batchEditing;
    const photos = new Map(existing.map(photo => [photoKey(photo), photo]));
    for (const photo of Array.from(selection)) {
      if (photoError(photo)) return { error: batchCopy.invalidFile.replace("{name}", () => photo.name) };
      const key = photoKey(photo);
      if (saved?.file && key === photoKey(saved.file)) continue;
      if (!photos.has(key)) photos.set(key, photo);
    }
    const limit = BODY_EDIT_BATCH_MAX_FILES - (saved ? 1 : 0);
    if (photos.size > limit) return { error: batchCopy.entryLimit.replace("{max}", String(limit)) };
    if (photos.size === existing.length) return { error: batchCopy.duplicate };
    const [first, ...remaining] = photos.values();
    return { group: { first, remaining, saved } };
  }
  function selectPhotos(selection: FileList | File[]) {
    if (locked || startLock.current || !selection?.length) return;
    if (selection.length === 1) {
      pickFile(selection[0]);
      return;
    }
    const { group, error } = mergeSelection(selection, []);
    if (group) pickFile(group.first, group.remaining.length ? group : undefined);
    else setError(error);
  }
  function takeSelection(input: HTMLInputElement) {
    const files = Array.from(input.files ?? []);
    input.value = "";
    if (input.disabled || !files.length) return;
    if (!prepared) {
      selectPhotos(files);
      return;
    }
    // Replacing the preview photo keeps the rest of the selected queue.
    const [first] = files;
    if (prepared.saved?.file && photoKey(first) === photoKey(prepared.saved.file)) {
      setQueueError(t.home.batchEditing.duplicate);
      return;
    }
    if (photoKey(first) !== photoKey(prepared.first)) {
      const remaining = prepared.remaining.filter(photo => photoKey(photo) !== photoKey(first));
      pickFile(first, remaining.length || prepared.saved ? { ...prepared, first, remaining } : undefined);
    }
  }
  function addPrepared(selection: FileList | File[] | null) {
    if (!selection?.length || !prepared || locked) return "";
    const { group, error } = mergeSelection(selection, [prepared.first, ...prepared.remaining], prepared.saved);
    if (group) setPrepared(group);
    setQueueError(error ?? "");
    return error ?? "";
  }
  function removePrepared(index: number) {
    if (!prepared || locked) return;
    setQueueError("");
    if (index > 0) {
      const remaining = prepared.remaining.filter((_, i) => i !== index - 1);
      setPrepared(remaining.length || prepared.saved ? { ...prepared, remaining } : undefined);
      return;
    }
    const [first, ...remaining] = prepared.remaining;
    if (first) pickFile(first, remaining.length || prepared.saved ? { ...prepared, first, remaining } : undefined, true);
    else clearPhoto();
  }
  function movePrepared(photo: File, destination: File) {
    if (!prepared || locked || startLock.current || loadingSample || historyLoading) return;
    const photos = [prepared.first, ...prepared.remaining];
    const from = photos.indexOf(photo), to = photos.indexOf(destination);
    if (from < 0 || to < 0 || from === to) return;
    photos.splice(from, 1);
    photos.splice(to, 0, photo);
    const [first, ...remaining] = photos;
    if (first === prepared.first) setPrepared({ ...prepared, first, remaining });
    else pickFile(first, { ...prepared, first, remaining }, true);
  }
  const onDrop = (event: DragEvent<HTMLElement>) => {
    event.preventDefault();
    setDragging(false);
    if (prepared) addPrepared(event.dataTransfer.files);
    else selectPhotos(event.dataTransfer.files);
  };
  const handleSubmit = async () => {
    if (locked || loadingSample || startLock.current || session.isPending || googleLogin.loadingProvider) return;
    if (!session.data?.user) { await googleLogin.signIn('google'); return; }
    if (session.data?.user && wallet.error) { await wallet.refresh(); return; }
    // Former batch-only sign-in path: single and batch edits now share the dialog.
    /*
    if (prepared && !session.data?.user) {
      window.open(localizedPath('/signin', locale), '_blank', 'noopener,noreferrer');
      return;
    }
    */
    if (needsCredits) { setCreditsOpen(true); return; }
    if (historyError) { setHistoryAttempt(value => value + 1); return; }
    if (!file) {
      inputRef.current?.click();
      return;
    }
    // Former exhausted-guest prompt; every new edit now requires sign-in above.
    /*
    if (!session.data?.user && editing.guestRemaining === 0) {
      setSigninOpen(true);
      return;
    }
    */
    if (available === false) {
      setError(editCopy.errors.NOT_CONFIGURED);
      return;
    }
    if (prepared) {
      const account = wallet.account;
      if (!account || account.ownerId !== session.data?.user?.id || wallet.loading) return;
      const photos = [prepared.first, ...prepared.remaining];
      if (account.balance < photos.length * cost) { setCreditsOpen(true); return; }
      if (batch.start(photos, { mode, intensity, instructions, focus: activeFocus }, cost, account.balance, prepared.saved)) {
        clearPhoto();
        requestAnimationFrame(() => {
          const results = editorRef.current?.querySelector<HTMLElement>('[data-batch-results]');
          if (!results) return;
          results.focus({ preventScroll: true });
          const top = results.getBoundingClientRect().top;
          if (top < 0 || top > window.innerHeight - 80) results.scrollIntoView({ block: 'start', behavior: 'instant' });
        });
      }
      return;
    }
    startLock.current = true;
    setPreparing(true);
    setError("");
    try {
      setGeneratedSettings({ mode, intensity, instructions, focus: activeFocus });
      setReference(undefined);
      setSampleNeedsGeneration(false);
      setMobileView("result");
      await editing.submit(file, mode, intensity, instructions, activeFocus);
    } catch {
      setError(editCopy.errors.INVALID_INPUT);
    } finally {
      setPreparing(false);
      startLock.current = false;
    }
  };
  const downloadResult = async () => {
    if (!editing.result || downloading) return;
    setDownloading(true); setError('');
    try {
      const response = await fetch(editing.result.result.downloadUrl, { credentials: 'same-origin', cache: 'no-store' });
      const mime = response.headers.get('Content-Type')?.split(';')[0] ?? '';
      if (!response.ok || !(bodyEditConfig.allowedMimeTypes as readonly string[]).includes(mime)) throw new Error('RESULT_UNAVAILABLE');
      const blob = await response.blob();
      if (!blob.size || blob.size > bodyEditConfig.maxOutputBytes) throw new Error('RESULT_UNAVAILABLE');
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a'); link.href = url;
      link.download = `ai-body-edit-${editing.result.jobId}.${mime.slice('image/'.length)}`;
      link.click(); setTimeout(() => URL.revokeObjectURL(url), 30_000);
    } catch { setError(editCopy.errors.RESULT_UNAVAILABLE); }
    finally { setDownloading(false); }
  };
  const continueEditing = async () => {
    if (!editing.result || locked || loadingSample || startLock.current || session.isPending || wallet.loading) return;
    if (!session.data?.user?.id) { setSigninOpen(true); return; }
    if (wallet.error) { await wallet.refresh(); return; }
    if (needsCredits) { setCreditsOpen(true); return; }
    const result = editing.result;
    const owner = currentOwner.current;
    const controller = new AbortController();
    continuationRequest.current = controller;
    startLock.current = true;
    setContinuing(true); setError('');
    const timer = setTimeout(() => controller.abort(), 20_000);
    try {
      const nextOriginal = await loadBodyEditResultFile({ imageUrl: result.result.imageUrl, jobId: result.jobId, origin: window.location.origin, signal: controller.signal });
      if (!mounted.current || controller.signal.aborted || currentOwner.current !== owner) return;
      editing.reset();
      setReference(undefined); setGeneratedSettings(undefined);
      setSampleNeedsGeneration(false);
      setInheritedFocus(result.result.focus);
      setCustomMuscleRecipe(result.result.mode === "muscle" && !result.result.focus && Boolean(result.sourceInstructions?.trim()));
      setFile(nextOriginal); setPhotoSource('generated'); setMobileView('original');
      if (inputRef.current) inputRef.current.value = '';
      onSampleClear?.();
    } catch (error) {
      if (mounted.current && currentOwner.current === owner) {
        if (error instanceof Error && error.message === 'UNAUTHORIZED') setSigninOpen(true);
        else if (error instanceof Error && error.message === 'INSUFFICIENT_CREDITS') { setCreditsOpen(true); void wallet.refresh(); }
        else setError(editCopy.continueEditingError);
      }
    }
    finally {
      clearTimeout(timer); startLock.current = false; continuationRequest.current = null;
      if (mounted.current) setContinuing(false);
    }
  };
  useEffect(() => {
    if (!workbench || session.isPending || !session.data?.user?.id) return;
    const owner = session.data.user.id;
    const jobId = readSavedBodyEdit(owner);
    if (!jobId) return;
    let active = true;
    const controller = new AbortController();
    continuationRequest.current = controller;
    const timer = setTimeout(() => controller.abort(), 30_000);
    startLock.current = true; setContinuing(true); setHistoryLoading(true); setHistoryError(false); setError('');
    void (async () => {
      try {
        const account = await wallet.refresh();
        if (!active || currentOwner.current !== owner) return;
        if (!account) throw new Error('ACCOUNT_UNAVAILABLE');
        if (account.balance < BODY_EDIT_CREDIT_COST) throw new Error('INSUFFICIENT_CREDITS');
        const saved = await loadSavedBodyEdit({ jobId, origin: window.location.origin, signal: controller.signal });
        if (!active || currentOwner.current !== owner) return;
        setPrepared(undefined);
        editing.reset();
        setReference(undefined); setGeneratedSettings(undefined); setSampleNeedsGeneration(false);
        inheritedInstructions.current = undefined; setInstructions(''); setInstructionsOpen(false);
        setInheritedFocus(saved.focus);
        setCustomMuscleRecipe(false);
        setLocalMode(saved.mode); onModeChange?.(saved.mode); setIntensity(saved.intensity);
        setFile(saved.file); setPhotoSource('generated'); setMobileView('original');
        if (inputRef.current) inputRef.current.value = '';
        onSampleClear?.(); clearSavedBodyEdit();
      } catch (error) {
        if (!active || currentOwner.current !== owner) return;
        setHistoryError(true);
        if (error instanceof Error && error.message === 'INSUFFICIENT_CREDITS') { setCreditsOpen(true); void wallet.refresh(); }
        else if (error instanceof Error && error.message === 'UNAUTHORIZED') setSigninOpen(true);
        else setError(editCopy.historyLoadError);
      } finally {
        clearTimeout(timer);
        if (active) { startLock.current = false; setContinuing(false); setHistoryLoading(false); }
        if (continuationRequest.current === controller) continuationRequest.current = null;
      }
    })();
    return () => {
      active = false; controller.abort(); clearTimeout(timer); startLock.current = false;
      if (mounted.current) { setContinuing(false); setHistoryLoading(false); }
    };
  }, [workbench, session.isPending, session.data?.user?.id, historyAttempt]);

  const clearResult = () => {
    if (locked || downloading) return;
    editing.reset();
    setReference(undefined); setGeneratedSettings(undefined);
    setSampleNeedsGeneration(false); setError("");
  };
  const clearOriginal = () => {
    if (locked) return;
    if (prepared) { removePrepared(0); return; }
    setPrepared(undefined);
    clearSavedBodyEdit(); setHistoryError(false);
    setFile(null); setPhotoSource(null); setMobileView("original"); onSampleClear?.();
    if (inputRef.current) inputRef.current.value = "";
  };
  function clearDraft() {
    setInheritedFocus(undefined);
    setCustomMuscleRecipe(false);
    setPrepared(undefined); setQueueError("");
    setHistoryError(false); setReference(undefined); setGeneratedSettings(undefined);
    setPreviewUrl(null);
    setSampleNeedsGeneration(false);
    setError("");
    inheritedInstructions.current = undefined;
    setInstructions(""); setInstructionsOpen(false); setFile(null); setPhotoSource(null);
    setMobileView("original"); onSampleClear?.();
    if (inputRef.current) inputRef.current.value = "";
  }
  const clearPhoto = () => {
    if (locked) return;
    clearDraft();
    clearSavedBodyEdit();
    editing.reset();
  };
  const batchSettings = useMemo(() => {
    const result = editing.result;
    if (!result || result.sourceInstructions === undefined) return undefined;
    return { mode: result.result.mode, intensity: result.result.intensity, instructions: result.sourceInstructions, focus: result.result.focus };
  }, [editing.result]);
  function applyToMorePhotos(photos: File[]) {
    if (!photos.length || !batchSettings || !editing.result || locked) return;
    const saved = { result: editing.result, file: file ?? undefined, name: file?.name ?? t.home.batchEditing.firstPhoto };
    const selection = mergeSelection(photos, [], saved);
    if (!selection.group) { setError(selection.error); return; }
    pickFile(selection.group.first, selection.group, true);
    inheritedInstructions.current = undefined;
    setInheritedFocus(batchSettings.focus);
    setCustomMuscleRecipe(batchSettings.mode === "muscle" && !batchSettings.focus && Boolean(batchSettings.instructions.trim()));
    setLocalMode(batchSettings.mode); onModeChange?.(batchSettings.mode);
    setIntensity(batchSettings.intensity); setInstructions(batchSettings.instructions);
    setInstructionsOpen(Boolean(batchSettings.instructions));
  }
  const savedSettings = editing.result ? batchSettings : reference;
  const settingsChanged = !!savedSettings && (savedSettings.mode !== mode || savedSettings.intensity !== intensity ||
    savedSettings.focus !== activeFocus || (savedSettings.instructions ?? "").trim() !== instructions.trim());
  const changedSample = !!reference && settingsChanged;
  const needsSampleResult = !editing.result && (sampleNeedsGeneration || changedSample);
  useEffect(() => {
    if (changedSample) {
      setReference(undefined);
      setSampleNeedsGeneration(true);
    }
  }, [changedSample]);
  const resetOnChange = () => { if (!workbench) editing.reset(); };
  const resultExists = !!editing.result || !!reference;
  const resultSettings = editing.result?.result ?? (needsSampleResult ? { mode, intensity, focus: activeFocus } : generatedSettings && (pending || editing.error || error) ? generatedSettings : reference);
  const generationIncomplete = !!generatedSettings && !editing.result && !!(editing.error || error);
  const showBatchEntry = !file && !resultExists && !historyLoading && !loadingSample;
  const input = <input key={pickerSession} ref={inputRef} id={inputId} data-editor-photo-input type="file"
    multiple={!prepared} accept={bodyEditConfig.allowedMimeTypes.join(",")} disabled={locked}
    hidden aria-label={copy.inputLabel} onChange={event => takeSelection(event.currentTarget)} />;
  const photoActions = <div className="flex shrink-0 items-center gap-1.5">
    <button type="button" disabled={locked} aria-label={copy.replace} title={copy.replace} onClick={() => inputRef.current?.click()}
      className={cn("flex items-center justify-center gap-1.5 rounded-full border border-primary bg-primary text-xs font-semibold text-primary-foreground shadow-sm transition-colors hover:bg-primary/90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring disabled:opacity-50", workbench ? "min-h-9 px-2.5" : "min-h-10 px-3")}>
      <RefreshCw className="size-4 shrink-0" aria-hidden="true" /><span className={workbench ? "hidden sm:inline" : undefined}>{copy.replace}</span>
    </button>
    <button type="button" disabled={locked} aria-label={copy.clear} title={copy.clear} onClick={clearOriginal}
      className={cn("flex items-center justify-center gap-1.5 rounded-full bg-card/95 text-xs font-medium text-muted-foreground shadow-sm hover:text-destructive focus-visible:outline-2 focus-visible:outline-ring disabled:opacity-50", workbench ? "min-h-8 border px-2 text-[11px]" : "min-h-10 px-3")}>
      <X className="size-3.5" aria-hidden="true" /><span className={workbench ? "hidden sm:inline lg:hidden xl:inline" : undefined}>{copy.clear}</span>
    </button>
  </div>;
  const photo = (
    <div className={cn("relative", workbench && "h-full min-h-0")} onDragOver={(event) => {
      event.preventDefault(); if (!locked) setDragging(true);
    }} onDragLeave={() => setDragging(false)} onDrop={onDrop}>
      {file && previewUrl ? <>
        <BodyContourPreview file={file} previewUrl={previewUrl} mode={mode} intensity={intensity} focus={activeFocus}
          disabled={locked} alt={copy.previewAlt} copy={editCopy.contourPreview}
          className={workbench ? "flex h-full flex-col rounded-none border-0 [&>div:last-child]:min-h-20" : undefined}
          frameClassName={workbench ? "h-[420px] sm:h-[480px] lg:h-auto lg:min-h-0 lg:flex-1" : undefined} />
        {!workbench && <div className="absolute right-2 top-2 flex max-w-[calc(100%-1rem)] flex-wrap justify-end gap-2">{photoActions}</div>}
      </> : <div className={cn(
        "relative isolate flex min-h-80 flex-col items-center justify-center gap-4 border-2 border-dashed p-5 text-center transition-colors sm:p-8",
        workbench ? "h-full min-h-0 rounded-2xl" : "rounded-[20px]",
        dragging ? "border-primary bg-accent" : "border-input bg-background hover:border-primary/60") }>
        <div className="flex flex-col items-center gap-2">
          <span className="mb-1 flex size-16 items-center justify-center rounded-2xl bg-accent text-primary">
            {loadingSample || historyLoading ? <LoaderCircle className="size-8 animate-spin" aria-hidden="true" /> : <ImageUp className="size-8" aria-hidden="true" />}
          </span>
          <span className="max-w-md text-xl font-semibold">{historyLoading ? editCopy.historyLoading : loadingSample ? workspace.loadingSample : focusedCopy?.uploadTitle ?? copy.dropTitle}</span>
          <span className="text-sm text-muted-foreground">{copy.dropHint}</span>
        </div>
        {showBatchEntry && <div data-batch-intro className="flex max-w-sm flex-col items-center gap-1.5">
          <Button asChild className="h-10 cursor-pointer rounded-full px-5 font-semibold after:absolute after:inset-0">
            <label htmlFor={inputId} role="button" tabIndex={locked ? -1 : 0} aria-disabled={locked}
              aria-haspopup="dialog" aria-describedby={inputId + "-batch-intro"}
              onKeyDown={event => {
                if (event.key === "Enter" || event.key === " ") {
                  event.preventDefault();
                  if (!locked && !event.repeat) inputRef.current?.click();
                }
              }}>
              {t.home.batchEditing.choose}
            </label>
          </Button>
          <BatchPickerHint id={inputId + "-batch-intro"} max={BODY_EDIT_BATCH_MAX_FILES} />
          {error && <p role="alert" className="text-sm font-medium text-destructive">{error}</p>}
        </div>}
      </div>}
      {pending && !workbench && <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 rounded-[20px] bg-background/90" role="status">
        <LoaderCircle className="size-7 animate-spin text-primary" aria-hidden="true" /><p className="max-w-xs text-sm font-medium">{pendingLabel}</p>
      </div>}
    </div>
  );
  const controls = <>
    {!focus && <fieldset data-edit-modes disabled={locked} className={cn("flex flex-wrap items-center gap-2", workbench ? "grid grid-cols-2" : "mt-3 px-1")}>
      <legend className="sr-only">{copy.modeLabel}</legend>
      {BODY_EDIT_MODES.map((value) => <label key={value} className={cn(
        "rounded-xl border px-3 py-2.5 text-center text-sm font-semibold transition-colors has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-ring",
        locked ? "cursor-default" : "cursor-pointer", mode === value ? "border-primary bg-accent text-foreground" : "border-border bg-card text-muted-foreground hover:text-foreground")}>
        <input type="radio" name={"edit-mode-" + inputId} value={value} checked={mode === value} className="sr-only"
          onChange={() => { setCustomMuscleRecipe(false); setInheritedFocus(value === "muscle" ? "muscle" : undefined); setLocalMode(value); onModeChange?.(value); resetOnChange(); }} />{copy.modes[value]}
      </label>)}
    </fieldset>}
    {showMuscleTargets ? <fieldset data-muscle-targets disabled={locked} className={cn("grid grid-cols-2 gap-2", !focus && "mt-4")}>
      <legend className="mb-2 text-sm font-semibold">{t.home.muscleTargets.label}</legend>
      {MUSCLE_EDIT_FOCI.map(value => <label key={value} className={cn(
        "rounded-xl border px-2 py-2.5 text-center text-sm font-semibold transition-colors has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-ring",
        locked ? "cursor-default" : "cursor-pointer", activeFocus === value ? "border-primary bg-accent text-foreground" : "border-border bg-card text-muted-foreground hover:text-foreground")}>
        <input type="radio" name={"muscle-target-" + inputId} value={value} checked={activeFocus === value} className="sr-only"
          onChange={() => { setCustomMuscleRecipe(false); setInheritedFocus(value); resetOnChange(); }} />{t.home.muscleTargets[value]}
      </label>)}
    </fieldset> : focusedCopy && <p data-edit-target className={cn("text-sm font-semibold text-primary", !focus && "mt-4")}>{focusedCopy.target}</p>}
    <div className={cn("mt-5 min-w-0", !workbench && "px-1")}>
      <BodyEditIntensitySlider value={intensity} onChange={(value) => { setIntensity(value); resetOnChange(); }} disabled={locked}
        label={focusedCopy?.intensityLabel ?? editCopy.intensityLabel} lowLabel={editCopy.intensityLow} highLabel={editCopy.intensityHigh}
        valueLabel={editCopy.intensityValue.replace('{value}', String(intensity))}
        description={focusedCopy?.description ?? editCopy.intensityDescriptions[mode]} hint={workbench ? "" : editCopy.intensityHint} />
      <div className="mt-4 min-w-0">
        <button type="button" disabled={locked} aria-expanded={instructionsOpen} aria-controls={inputId + "-instructions-panel"}
          onClick={() => setInstructionsOpen(value => !value)}
          className="flex min-h-9 max-w-full items-center gap-1.5 rounded-md text-xs font-medium text-muted-foreground hover:text-foreground focus-visible:outline-2 focus-visible:outline-ring disabled:opacity-50">
          <ChevronDown className={cn("size-3.5 shrink-0 transition-transform", instructionsOpen && "rotate-180")} aria-hidden="true" />{editCopy.instructionsToggle}
        </button>
        <div id={inputId + "-instructions-panel"} hidden={!instructionsOpen} className="min-w-0 space-y-1.5 pt-1">
          <label htmlFor={inputId + "-instructions"} className="sr-only">{editCopy.instructionsLabel}</label>
          <Textarea id={inputId + "-instructions"} value={instructions} onChange={event => { inheritedInstructions.current = undefined; setInstructions(event.currentTarget.value); resetOnChange(); }}
            disabled={locked} maxLength={bodyEditConfig.maxInstructionsLength} rows={workbench ? 3 : 2} placeholder={focusedCopy?.instructionsPlaceholder ?? editCopy.instructionsPlaceholder}
            aria-invalid={code === "INVALID_INSTRUCTIONS" || undefined}
            aria-describedby={inputId + "-instructions-hint " + inputId + "-instructions-counter" + (code === "INVALID_INSTRUCTIONS" ? " " + inputId + "-error" : "")}
            className="min-h-20 resize-y rounded-xl" />
          <div className="flex flex-wrap justify-between gap-x-3 gap-y-1 text-xs text-muted-foreground">
            {!workbench && <p>{editCopy.instructionsExample}</p>}
            <span id={inputId + "-instructions-counter"} className="ml-auto shrink-0 tabular-nums">{editCopy.instructionsCounter.replace("{count}", String(instructions.length)).replace("{max}", String(bodyEditConfig.maxInstructionsLength))}</span>
          </div>
          <p id={inputId + "-instructions-hint"} className="text-xs leading-relaxed text-muted-foreground">{focusedCopy?.instructionsHint ?? editCopy.instructionsHint}</p>
        </div>
      </div>
    </div>
  </>;
  const needsPhoto = !file && !historyLoading && !historyError && !unresolved;
  const batchCopy = t.home.batchEditing;
  const count = prepared ? 1 + prepared.remaining.length : 0;
  const queueTitle = count === 1 ? batchCopy.queuePhotoOne : batchCopy.queuePhotos.replace("{count}", String(count));
  const total = count * cost;
  const balanceAfterBatch = prepared && wallet.account?.ownerId === session.data?.user?.id && wallet.account &&
    !session.isPending && !wallet.loading && !wallet.error ? wallet.account.balance - total : undefined;
  const shortOnBatch = balanceAfterBatch !== undefined && balanceAfterBatch < 0;
  const batchQuote = (count === 1 ? batchCopy.totalOne : batchCopy.totalMany)
    .replace("{count}", String(count)).replace("{cost}", String(cost)).replace("{total}", String(total));
  let submitLabel = focusedCopy?.submit ?? copy.submit;
  if (prepared) {
    if (!session.data?.user) submitLabel = batchCopy.signIn;
    else if (shortOnBatch) submitLabel = t.payment.checkout.buy;
    else submitLabel = (focusedCopy ? (count === 1 ? focusedCopy.submitOne : focusedCopy.submitBatch) : count === 1 ? batchCopy.startBatchOne : batchCopy.startBatch)
      .replace("{count}", String(count)).replace("{total}", String(total));
  }
  const signedOut = !session.data?.user;
  const purchaseNeeded = !locked && !wallet.loading && !wallet.error && (needsCredits || shortOnBatch);
  const action = (!needsPhoto || signedOut || purchaseNeeded) && <Button type="button" data-editor-primary-action size="lg" className={cn("h-12 rounded-full px-6 text-base", workbench && "w-full", signedOut && "gap-2 whitespace-normal bg-orange-500 px-3 text-sm leading-tight text-white hover:bg-orange-600")}
    aria-busy={Boolean(googleLogin.loadingProvider) || pending}
    disabled={pending || loadingSample || continuing || batch.running || historyLoading || session.isPending || wallet.loading || Boolean(googleLogin.loadingProvider)}
    onClick={batchUncertain ? batch.checkStatus : unresolved ? () => { void editing.recover(); } : () => { void handleSubmit(); }}>
    {((pending && !editing.checkingPrevious) || historyLoading || googleLogin.loadingProvider) ? <LoaderCircle className="size-4 shrink-0 animate-spin" aria-hidden="true" /> : signedOut && <GoogleIcon className="size-4 shrink-0" aria-hidden="true" />}
    {editing.checkingPrevious || batchChecking ? editCopy.checkingPrevious : unresolved || batchUncertain ? editCopy.checkEdit : signedOut ? editCopy.signinRequired : pending ? pendingLabel : wallet.error ? editCopy.retryBalance : purchaseNeeded ? editCopy.getCredits : prepared ? submitLabel : historyLoading ? editCopy.preparingNextEdit : historyError ? editCopy.retry : submitLabel}
  </Button>;
  const notices = <>
    {((error && !showBatchEntry) || (editError && !['INSUFFICIENT_CREDITS', 'TRIAL_EXHAUSTED'].includes(code))) && <p role="alert" id={inputId + "-error"} className="mt-3 text-sm font-medium text-destructive">
      {error || editError}{editing.error?.refunded && <span className="mt-1 block">{editing.error.guest ? editCopy.guestRetryNote : editCopy.refunded}</span>}
    </p>}
    {prepared && (!session.data?.user || shortOnBatch) && <p data-batch-estimate role="status" className="mt-2 text-sm font-semibold">{batchQuote}</p>}
    {balanceAfterBatch !== undefined && wallet.account ? <div data-batch-balance role="status" className="mt-2 text-xs leading-relaxed tabular-nums">
      <p className="text-muted-foreground">{batchCopy.balance.replace("{balance}", String(wallet.account.balance))}</p>
      {shortOnBatch
        ? <p className="font-semibold text-destructive">{batchCopy.shortage.replace("{missing}", String(-balanceAfterBatch))}</p>
        : <p className="font-semibold">{batchCopy.projectedBalance.replace("{balance}", String(balanceAfterBatch))}</p>}
    </div> : !prepared && <p className="mt-3 text-xs leading-relaxed text-muted-foreground" role="status">{editing.isGuest ? editCopy.trialNote
      : wallet.loading ? editCopy.loadingBalance : wallet.error ? editCopy.balanceError
      : editCopy.balanceNote.replace('{balance}', String(wallet.account?.balance ?? 0)).replace('{credits}', String(cost))}</p>}
    {wallet.account?.bonusGranted && <p className="mt-1 text-xs text-primary" role="status">{editCopy.welcomeNote.replace('{credits}', String(wallet.account.welcomeCredits))}</p>}
    {purchaseNeeded && <p data-editor-purchase-prompt className="mt-2 text-sm font-medium text-primary" role="status">{editCopy.buyCreditsHint}</p>}
  </>;
  const download = editing.result && <Button asChild variant="outline" size="sm" className="rounded-full">
    <a href={editing.result.result.downloadUrl} download title={t.imageDetails.downloadOriginal} aria-label={editCopy.download} aria-disabled={downloading} onClick={event => { event.preventDefault(); void downloadResult(); }}>
      <Download className="size-4" aria-hidden="true" /><span className={workbench ? 'hidden xl:inline' : undefined}>{editCopy.download}</span>
    </a>
  </Button>;
  const continueAction = editing.result && !prepared && <Button type="button" variant="outline" size="sm" disabled={locked || loadingSample || session.isPending || wallet.loading}
    title={editCopy.continueEditingRequirement.replace('{credits}', String(BODY_EDIT_CREDIT_COST))}
    aria-label={editCopy.continueEditing} onClick={() => void continueEditing()} className="h-8 rounded-full border-primary/30 px-2.5 text-xs text-primary hover:bg-accent">
    {continuing ? <LoaderCircle className="size-3.5 animate-spin" aria-hidden="true" /> : <PencilLine className="size-3.5" aria-hidden="true" />}
    {continuing ? editCopy.preparingNextEdit : editCopy.continueEditing}
  </Button>;
  const clearResultAction = (editing.result || (reference && !needsSampleResult)) && <Button type="button" variant="outline" size="sm" disabled={locked || downloading}
    aria-label={editCopy.clearResult} title={editCopy.clearResult} onClick={clearResult}
    className="h-8 rounded-full px-2.5 text-xs text-muted-foreground hover:text-destructive">
    <X className="size-3.5" aria-hidden="true" /><span className={workbench ? 'hidden xl:inline' : undefined}>{editCopy.clearResult}</span>
  </Button>;
  const showBatchResults = batch.items.length > 0 && !file && !prepared && !historyLoading && !historyError;
  const queueFull = count + (prepared?.saved ? 1 : 0) >= BODY_EDIT_BATCH_MAX_FILES;
  return (
    <div ref={editorRef} className={cn("flex flex-col", workbench ? "overflow-hidden rounded-3xl border bg-card shadow-sm" : "rounded-[28px] bg-card p-3 shadow-sm", className)}
      data-body-editor data-layout={layout} data-edit-focus={activeFocus} data-photo-source={photoSource ?? "empty"} aria-busy={loadingSample || historyLoading}>
      {input}
      {showBatchResults ? <>
        <BodyEditBatchPanel batch={batch} onChoosePhotos={() => inputRef.current?.click()} />
        {error && <p role="alert" className="px-4 pb-3 text-sm text-destructive">{error}</p>}
      </> : <>{workbench ? <div className={cn("grid min-w-0 lg:min-h-[320px] lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_288px]",
        compactWorkbench ? "lg:h-[calc(100dvh-300px)] lg:max-h-[640px]" : "lg:h-[calc(100dvh-236px)] lg:max-h-[720px]") }>
        <div className="min-w-0 lg:col-span-2 lg:min-h-0">
          {prepared ? photo : (file && previewUrl) || editing.result || reference ? <>
            <div role="tablist" aria-label={workspace.photoViews} className="flex border-b p-2 lg:hidden">
              {(["original", "result"] as const).map(view => <button key={view} type="button" role="tab" id={inputId + "-" + view + "-tab"}
                aria-selected={mobileView === view} aria-controls={inputId + "-" + view} onClick={() => setMobileView(view)}
                className={cn("min-h-10 flex-1 rounded-xl text-sm font-semibold", mobileView === view ? "bg-accent text-primary" : "text-muted-foreground")}>{view === "original" ? workspace.original : workspace.result}</button>)}
            </div>
            <div className="grid h-full min-w-0 lg:grid-cols-2">
              <section id={inputId + "-original"} aria-label={workspace.original} data-photo-panel="original"
                className={cn("min-h-0 min-w-0 flex-col lg:flex lg:border-r", mobileView === "original" ? "flex" : "hidden")}>
                <div className="flex h-11 shrink-0 items-center justify-between gap-2 border-b px-4 text-xs font-semibold"><span>{workspace.original}</span>{file && previewUrl && photoActions}</div>
                <div className="min-h-0 flex-1">{photo}</div>
              </section>
              <section id={inputId + "-result"} aria-label={workspace.result} data-photo-panel="result"
                className={cn("min-h-0 min-w-0 flex-col lg:flex", mobileView === "result" ? "flex" : "hidden")}>
                <div className="flex h-11 shrink-0 items-center justify-between gap-2 border-b px-4 text-xs font-semibold">
                  <span className="min-w-0 truncate">{editing.result ? editCopy.resultTitle : pending ? pendingLabel : generationIncomplete ? workspace.generationIncomplete : reference && !needsSampleResult ? workspace.sampleResult : workspace.result}</span><div className="flex shrink-0 items-center gap-1.5">{continueAction}{download}{clearResultAction}</div>
                </div>
                <div id="editor-result" className="contents"><div id="hero-showcase" data-result-example={!editing.result && !needsSampleResult ? reference?.id : undefined}
                  className="relative flex h-[420px] min-h-0 items-center justify-center bg-background sm:h-[480px] lg:h-auto lg:flex-1">
                  {pending ? <div role="status" className="flex max-w-xs flex-col items-center gap-3 p-6 text-center"><LoaderCircle className="size-7 animate-spin text-primary" /><p className="text-sm">{pendingLabel}</p></div>
                    : editing.result ? <BodyEditComparison key={editing.result.jobId} beforeSrc={null} afterSrc={editing.result.result.imageUrl}
                      beforeAlt={editCopy.beforeAlt} afterAlt={editCopy.afterAlt} beforeLabel={editCopy.before} afterLabel={editCopy.after}
                      controlLabel={editCopy.compareLabel} hint={editCopy.compareHint} loadingLabel={editCopy.loadingResult}
                      loadErrorLabel={editCopy.resultLoadError} reloadLabel={editCopy.reloadResult}
                      className="absolute inset-0" frameClassName="h-full rounded-none bg-background sm:h-full" />
                    : generationIncomplete ? <div role="status" className="flex max-w-sm flex-col items-center gap-3 p-6 text-center">
                      <RefreshCw className="size-7 text-muted-foreground" aria-hidden="true" />
                      <p className="text-sm font-semibold">{workspace.generationIncomplete}</p>
                      <p className="text-sm leading-relaxed text-muted-foreground">{error || editError}</p>
                    </div> : needsSampleResult ? <div role="status" className="flex max-w-xs flex-col items-center gap-3 p-6 text-center text-muted-foreground">
                      <Sparkles className="size-7 text-primary/60" aria-hidden="true" /><p className="text-sm font-medium">{focusedCopy?.resultHint ?? workspace.sampleSettingsChanged}</p>
                    </div> : reference ? <svg role="img" aria-label={reference.afterAlt ?? editCopy.afterAlt} viewBox="0 0 768 1024" preserveAspectRatio="xMidYMid meet" className="h-full w-full overflow-hidden">
                      <defs><clipPath id={inputId + "-sample-result-clip"}><rect width={768} height={1024} /></clipPath></defs>
                      <image href={reference.src} x={-768} width={1536} height={1024} clipPath={`url(#${inputId}-sample-result-clip)`} />
                    </svg>
                    : <div className="flex max-w-xs flex-col items-center gap-3 p-6 text-center text-muted-foreground"><Sparkles className="size-7 text-primary/60" /><p className="text-sm font-medium">{photoSource === 'generated' ? editCopy.continueEditingReady : workspace.resultPlaceholder}</p></div>}
                </div></div>
                <div className="flex min-h-20 shrink-0 flex-col justify-center gap-1 border-t px-4 py-2 text-xs leading-relaxed text-muted-foreground" aria-live="polite">
                  {resultSettings && <p data-result-settings className="font-semibold text-foreground">{resultSettings.focus ? t.home.focusedEditing[resultSettings.focus].name : copy.modes[resultSettings.mode]} · {t.home.realResults.intensity.replace("{value}", String(resultSettings.intensity ?? BODY_EDIT_INTENSITY.default))}</p>}
                  {settingsChanged && resultExists ? <p role="status" className="text-primary">{workspace.currentSettingsDiffer}</p> : <p>{editing.result ? workspace.reviewResult : pending ? pendingLabel : unresolved ? editCopy.checkEdit : reference ? focusedCopy?.sampleNote ?? workspace.sampleNote : focusedCopy?.resultHint ?? workspace.resultPlaceholderHint}</p>}
                </div>
              </section>
            </div>
          </> : <div className="h-full min-h-[380px] p-4 sm:min-h-[460px] sm:p-6 lg:min-h-0 lg:p-4">{photo}</div>}
        </div>
        <aside data-editor-settings className="flex min-h-0 min-w-0 flex-col border-t lg:border-l lg:border-t-0">
          <h2 className="flex h-11 shrink-0 items-center border-b px-4 text-sm font-semibold">{focusedCopy?.settingsTitle ?? workspace.settingsTitle}</h2>
          <div className="min-h-0 flex-1 overflow-y-auto p-4">{controls}</div>
          <div className="shrink-0 border-t p-4">{action}{notices}</div>
        </aside>
      </div> : <>
        {editing.result ? <div className="px-1 pb-2">
          <p className="mb-3 text-sm font-semibold" role="status">{editCopy.resultTitle}</p>
          <BodyEditComparison key={editing.result.jobId} beforeSrc={previewUrl} afterSrc={editing.result.result.imageUrl}
            beforeAlt={editCopy.beforeAlt} afterAlt={editCopy.afterAlt} beforeLabel={editCopy.before} afterLabel={editCopy.after}
            controlLabel={editCopy.compareLabel} hint={editCopy.compareHint} loadingLabel={editCopy.loadingResult}
            loadErrorLabel={editCopy.resultLoadError} reloadLabel={editCopy.reloadResult} />
          <div className="mt-4 flex flex-wrap items-center justify-between gap-3"><Button type="button" variant="outline" disabled={locked} className="rounded-full" onClick={clearPhoto}>{editCopy.editAnother}</Button><div className="flex flex-wrap items-center gap-2">{continueAction}{download}{clearResultAction}</div></div>
        </div> : <>{photo}{controls}<div className="mt-4 flex justify-end">{action}</div></>}
        <div className="px-2 pb-1">{notices}</div>
      </>}
      {prepared && <section data-prepared-queue aria-label={queueTitle}
        className="order-first space-y-2 border-b bg-accent/25 px-3 py-3 sm:px-4"
        onDragOver={event => event.preventDefault()} onDrop={event => { event.preventDefault(); addPrepared(event.dataTransfer.files); }}>
        <div className="flex flex-wrap items-center gap-2">
          <h2 className="mr-auto text-sm font-semibold">{queueTitle}</h2>
          <BatchPickerLaunch onSelect={addPrepared} disabled={locked || queueFull}>
            {({ openPicker }) => <Button type="button" size="sm" variant="outline" disabled={locked || queueFull}
              aria-haspopup="dialog" onClick={openPicker} className="h-9 rounded-full border-primary/40 text-primary">
              <Images aria-hidden="true" />{batchCopy.add}
            </Button>}
          </BatchPickerLaunch>
          <Button type="button" size="sm" variant="ghost" disabled={locked} onClick={clearPhoto}
            className="h-9 px-2 text-xs text-muted-foreground">{batchCopy.cancelQueue}</Button>
        </div>
        <PreparedPhotoList photos={[prepared.first, ...prepared.remaining]}
          disabled={locked || loadingSample || historyLoading} onMove={movePrepared} onRemove={removePrepared} />
        {queueError && <p role="alert" className="text-sm text-destructive">{queueError}</p>}
      </section>}
      {editing.result && batchSettings && !prepared && <div className="border-t px-4 py-2">
        <BatchPickerLaunch disabled={locked} onSelect={applyToMorePhotos}>
          {({ openPicker }) => <Button type="button" size="sm" variant="outline" disabled={locked}
            aria-haspopup="dialog" onClick={openPicker}><Images aria-hidden="true" />{batchCopy.apply}</Button>}
        </BatchPickerLaunch>
      </div>}
      </>}
      <Dialog open={signinOpen} onOpenChange={setSigninOpen}>
        <DialogContent className="max-h-[90vh] overflow-y-auto">
          <DialogHeader><DialogTitle>{editCopy.signinTitle}</DialogTitle><DialogDescription>{editCopy.signinDescription}</DialogDescription></DialogHeader>
          {/* Email signup/login disabled; retained for reference.
          {signup ? <SignupForm onSignin={() => setSignup(false)} onSuccess={async () => { await session.refetch(); setSigninOpen(false); setError(''); }} />
            : <LoginForm onSignup={() => setSignup(true)} onSuccess={async () => { await session.refetch(); setSigninOpen(false); setError(''); }} />}
          */}
          <SocialAuth onSuccess={async () => { await session.refetch(); setSigninOpen(false); setError(''); }} />
        </DialogContent>
      </Dialog>
      <Dialog open={creditsOpen} onOpenChange={setCreditsOpen}>
        <DialogContent data-credit-purchase-dialog className="max-h-[calc(100dvh-1rem)] w-[calc(100%-1rem)] max-w-[calc(100%-1rem)] gap-3 overflow-y-auto rounded-2xl p-3 sm:max-w-[900px] sm:gap-4 sm:p-5">
          <DialogHeader className="gap-1 pr-7 text-left"><DialogTitle className="text-base sm:text-xl">{editCopy.creditsTitle}</DialogTitle><DialogDescription className="text-xs">{t.home.pricing.quality}</DialogDescription></DialogHeader>
          <CreditPackOptions />
          <div className="flex items-center justify-between gap-3 border-t pt-3">
            <p className="text-xs leading-snug text-muted-foreground">{editCopy.packTerms}</p>
            <Button type="button" variant="outline" className="h-9 shrink-0 rounded-xl px-3 text-xs" onClick={() => setCreditsOpen(false)}>{editCopy.backToEditor}</Button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
