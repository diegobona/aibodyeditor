import type { BodyEditMode } from './body-editor';

/** A fixed edit scope, separate from optional user instructions. */
export const BODY_EDIT_FOCUS_MODES = {
  waist: 'slim', legs: 'proportions', slim: 'slim', muscle: 'muscle',
  arms: 'muscle', shoulders: 'muscle', abs: 'muscle', breast: 'breast',
} as const satisfies Record<string, BodyEditMode>;
export type BodyEditFocus = keyof typeof BODY_EDIT_FOCUS_MODES;
export const MUSCLE_EDIT_FOCI = ['muscle', 'arms', 'shoulders', 'abs'] as const satisfies readonly BodyEditFocus[];

export function isBodyEditFocus(value: unknown): value is BodyEditFocus {
  return typeof value === 'string' && Object.hasOwn(BODY_EDIT_FOCUS_MODES, value);
}

export function normalizeBodyEditFocus(value: unknown, mode: BodyEditMode): BodyEditFocus | undefined {
  if (value === undefined) return undefined;
  if (!isBodyEditFocus(value) || BODY_EDIT_FOCUS_MODES[value] !== mode) throw new TypeError('Unsupported body edit focus');
  return value;
}
