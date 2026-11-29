import type { BodyEditMode, BodyEditIntensity } from './body-editor';
import type { BodyEditFocus } from './body-editor-focus';

/** Focused topics keep their target when examples or extra instructions change. */
export const EDITING_TOPICS = {
  bodyEditor: { mode: 'slim', intensity: 70, cases: undefined },
  skinnyFilter: { mode: 'slim', focus: 'slim', intensity: 60, cases: ['naturalSlim'] },
  breastExpansion: { mode: 'breast', focus: 'breast', intensity: 40, cases: ['breast', 'breastSubtle'] },
  muscleGenerator: { mode: 'muscle', focus: 'muscle', intensity: 60, cases: ['muscle', 'shoulders'] },
  legLengthener: { mode: 'proportions', focus: 'legs', intensity: 60, cases: ['legProportions'] },
  waistSlimmer: { mode: 'slim', focus: 'waist', intensity: 60, cases: ['waistOnly'] },
} as const satisfies Record<string, { mode: BodyEditMode; focus?: BodyEditFocus; intensity: BodyEditIntensity; cases?: readonly string[] }>;

export function editingTopic(key: string) {
  return Object.prototype.hasOwnProperty.call(EDITING_TOPICS, key) ? EDITING_TOPICS[key as keyof typeof EDITING_TOPICS] : undefined;
}
