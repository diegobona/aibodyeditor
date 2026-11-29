import { describe, expect, test } from 'vitest';
import { getBodyEditTargets, volumeIncreaseToWidthScale } from '../../../config/body-editor-targets';
import { buildBodyContourPreview } from '../../../libs/body-preview/geometry';
import type { BodyPhotoAnalysis, PreviewPoint } from '../../../libs/body-preview/types';
import { buildBodyEditPrompt } from '../../../libs/ai/body-edit-prompts';

const modes = ['slim', 'muscle', 'proportions', 'breast'] as const;
function analysis(): BodyPhotoAnalysis {
  const landmarks = Array.from({ length: 33 }, () => ({ x: .5, y: .15, visibility: 1 }));
  for (const [index, x, y] of [[11,.35,.25],[12,.65,.25],[13,.25,.45],[14,.75,.45],[15,.26,.62],[16,.74,.62],[23,.4,.55],[24,.6,.55],[25,.4,.75],[26,.6,.75],[27,.4,.95],[28,.6,.95]]) {
    landmarks[index] = { x, y, visibility: 1 };
  }
  // Contour includes head, shoulder, chest, waist, hip, leg and foot samples.
  const left: PreviewPoint[] = [
    {x:.5,y:.05},{x:.43,y:.1},{x:.43,y:.2},{x:.3,y:.25},
    {x:.25,y:.33},{x:.22,y:.4},{x:.25,y:.45},{x:.35,y:.34},
    {x:.37,y:.46},{x:.35,y:.55},{x:.34,y:.65},{x:.35,y:.75},
    {x:.36,y:.9},{x:.34,y:.95},{x:.32,y:.99},
  ];
  return { width: 800, height: 1200, landmarks, contours: [left.concat(left.slice().reverse().map(p => ({ x: 1 - p.x, y: p.y })))] };
}
const coordinates = (path: string) => [...path.matchAll(/(-?\d+(?:\.\d+)?),(-?\d+(?:\.\d+)?)/g)].map(match => ({x:Number(match[1]),y:Number(match[2])}));
const displacement = (original: string, target: string) => {
  const before = coordinates(original), after = coordinates(target);
  return before.reduce((sum, point, i) => sum + Math.hypot(point.x-after[i].x,point.y-after[i].y),0);
};

describe('real-photo target contour', () => {
  test('the fallback chest ellipse follows strength without scaling its saved alignment', () => {
    const photo = { ...analysis(), landmarks: [] };
    const initial = buildBodyContourPreview(photo, 'breast', 70);
    const adjusted = { ...initial.region, x: initial.region.x + .03, y: initial.region.y + .02 };
    let previousX = 0, previousY = 0;
    for (let strength = 1; strength <= 100; strength++) {
      const result = buildBodyContourPreview(photo, 'breast', strength, adjusted);
      expect(result.guideRegion.radiusX).toBeGreaterThan(previousX);
      expect(result.guideRegion.radiusY).toBeGreaterThan(previousY);
      expect(result.guideRegion.x).toBe(adjusted.x);
      expect(result.guideRegion.y).toBe(adjusted.y);
      expect(result.region).toEqual(adjusted);
      expect(result.targetAvailable).toBe(false);
      expect(result.targetPath).toBe(result.originalPath);
      previousX = result.guideRegion.radiusX;
      previousY = result.guideRegion.radiusY;
    }
    expect(initial.guideRegion).toEqual(initial.region);
  });

  test('breast keeps upper-arm edges fixed while changing visible torso edges', () => {
    const photo = analysis();
    // An outer arm edge lies inside the old radial chest deformation field.
    photo.contours[0].splice(4, 0, { x: .3, y: .34 });
    const result = buildBodyContourPreview(photo, 'breast', 100);
    const before = coordinates(result.originalPath), after = coordinates(result.targetPath);
    expect(after[4]).toEqual(before[4]);
    expect(displacement(result.originalPath, result.targetPath)).toBeGreaterThan(1);
    expect(result.targetAvailable).toBe(true);
  });

  test('breast does not infer a chest target from low-confidence or missing pose anchors', () => {
    for (const landmarks of [[], analysis().landmarks.map(p => ({ ...p, visibility: .2 }))]) {
      const result = buildBodyContourPreview({ ...analysis(), landmarks }, 'breast', 100);
      expect(result.targetAvailable).toBe(false);
      expect(result.targetPath).toBe(result.originalPath);
    }
  });

  test('breast leaves a covered torso unchanged instead of expanding nearby arms', () => {
    const photo = analysis();
    photo.contours = [[
      { x:.5, y:.05 }, { x:.43, y:.2 }, { x:.3, y:.25 },
      { x:.3, y:.34 }, { x:.24, y:.42 }, { x:.35, y:.55 },
      { x:.34, y:.95 }, { x:.66, y:.95 }, { x:.65, y:.55 },
      { x:.76, y:.42 }, { x:.7, y:.34 }, { x:.7, y:.25 }, { x:.57, y:.2 },
    ]];
    const result = buildBodyContourPreview(photo, 'breast', 100);
    expect(result.targetAvailable).toBe(false);
    expect(result.targetPath).toBe(result.originalPath);
  });

  test('breast protects forearms crossing a visible chest edge', () => {
    const photo = analysis();
    photo.landmarks[13] = { x:.24, y:.34, visibility:1 };
    photo.landmarks[15] = { x:.7, y:.34, visibility:1 };
    const result = buildBodyContourPreview(photo, 'breast', 100);
    const before = coordinates(result.originalPath), after = coordinates(result.targetPath);
    expect(after[7]).toEqual(before[7]);
  });

  test('moving off visible chest edges keeps the region but does not claim a target deformation', () => {
    const initial = buildBodyContourPreview(analysis(), 'breast', 100);
    const moved = buildBodyContourPreview(analysis(), 'breast', 100, { ...initial.region, y: 1 });
    expect(moved.targetPath).toBe(moved.originalPath);
    expect(moved.targetAvailable).toBe(false);
    expect(moved.region.y).toBe(1);
  });

  test.each(modes)('%s uses the detected contour and preserves its image coordinate system', mode => {
    const photo = analysis();
    const result = buildBodyContourPreview(photo, mode, 70);
    coordinates(result.originalPath).forEach((point,index) => {
      expect(point.x).toBeCloseTo(photo.contours[0][index].x*800,2);
      expect(point.y).toBeCloseTo(photo.contours[0][index].y*1200,2);
    });
    expect(coordinates(result.targetPath)).toHaveLength(photo.contours[0].length);
    expect(displacement(result.originalPath, result.targetPath)).toBeGreaterThan(1);
    for (const point of coordinates(result.targetPath)) {
      expect(Number.isFinite(point.x) && Number.isFinite(point.y)).toBe(true);
      expect(point.x).toBeGreaterThanOrEqual(0);
      expect(point.x).toBeLessThanOrEqual(800);
      expect(point.y).toBeGreaterThanOrEqual(0);
      expect(point.y).toBeLessThanOrEqual(1200);
    }
  });

  test.each(modes)('%s stays unchanged above shoulders and at feet at every strength', mode => {
    for (const strength of [1,25,70,100]) {
      const result = buildBodyContourPreview(analysis(), mode, strength);
      const before = coordinates(result.originalPath), after = coordinates(result.targetPath);
      before.forEach((point,index) => {
        if (point.y < .25*1200 || point.y >= .95*1200) expect(after[index]).toEqual(point);
      });
    }
  });

  test.each(modes)('%s increases total contour displacement continuously with strength', mode => {
    const photo = analysis();
    let previous = 0;
    for (let value = 1; value <= 100; value++) {
      const result = buildBodyContourPreview(photo,mode,value);
      const change = displacement(result.originalPath,result.targetPath);
      expect(change).toBeGreaterThan(previous);
      previous = change;
    }
  });

  test('modes produce distinct target contours from the same photo', () => {
    expect(new Set(modes.map(mode => buildBodyContourPreview(analysis(), mode, 70).targetPath)).size).toBe(4);
  });

  test('slim narrows the actual waist and muscle broadens the actual upper arm', () => {
    const photo = analysis();
    const slim = buildBodyContourPreview(photo,'slim',100);
    const before = coordinates(slim.originalPath), after = coordinates(slim.targetPath);
    expect(after[8].x).toBeGreaterThan(before[8].x);
    const muscle = coordinates(buildBodyContourPreview(photo,'muscle',100).targetPath);
    expect(muscle[4].x).toBeLessThan(before[4].x);
    expect(muscle[6]).toEqual(before[6]); // Actual elbow anchor is not displaced.
  });

  test('proportions move actual hip and knee heights upward, preserving planted feet', () => {
    const result = buildBodyContourPreview(analysis(),'proportions',100);
    const before = coordinates(result.originalPath), after = coordinates(result.targetPath);
    expect(after[9].y).toBeLessThan(before[9].y);
    expect(after[11].y).toBeLessThan(before[11].y);
    expect(after[13]).toEqual(before[13]);
    expect(after[14]).toEqual(before[14]);
  });

  test('waist focus narrows the waist without moving arms, hips, thighs or photo height', () => {
    const result = buildBodyContourPreview(analysis(), 'slim', 100, undefined, 'waist');
    const before = coordinates(result.originalPath), after = coordinates(result.targetPath);
    expect(after[8].x).toBeGreaterThan(before[8].x);
    expect(after[before.length - 1 - 8].x).toBeLessThan(before[before.length - 1 - 8].x);
    for (const index of [0, 1, 2, 3, 4, 5, 6, 7, 9, 10, 11, 12, 13, 14]) {
      expect(after[index]).toEqual(before[index]);
      expect(after[before.length - 1 - index]).toEqual(before[before.length - 1 - index]);
    }
    after.forEach((point, index) => expect(point.y).toBe(before[index].y));
    expect(result.targetPath).not.toBe(buildBodyContourPreview(analysis(), 'slim', 100).targetPath);
  });

  test('waist focus protects a forearm crossing the waist boundary', () => {
    const photo = analysis();
    photo.landmarks[13] = { x: .3, y: .46, visibility: 1 };
    photo.landmarks[15] = { x: .7, y: .46, visibility: 1 };
    const result = buildBodyContourPreview(photo, 'slim', 100, undefined, 'waist');
    const before = coordinates(result.originalPath), after = coordinates(result.targetPath);
    expect(after[8]).toEqual(before[8]);
    expect(after[before.length - 1 - 8]).toEqual(before[before.length - 1 - 8]);
  });

  test('legs focus changes hip and knee heights while keeping every outline width unchanged', () => {
    const result = buildBodyContourPreview(analysis(), 'proportions', 100, undefined, 'legs');
    const before = coordinates(result.originalPath), after = coordinates(result.targetPath);
    after.forEach((point, index) => expect(point.x).toBe(before[index].x));
    expect(after[9].y).toBeLessThan(before[9].y);
    expect(after[11].y).toBeLessThan(before[11].y);
    expect(after[0]).toEqual(before[0]);
    expect(after[13]).toEqual(before[13]);
    expect(after[14]).toEqual(before[14]);
    expect(result.targetPath).not.toBe(buildBodyContourPreview(analysis(), 'proportions', 100).targetPath);
  });

  test.each([['slim', 'waist'], ['proportions', 'legs']] as const)('%s focus preserves alignment and scales with strength', (mode, focus) => {
    const initial = buildBodyContourPreview(analysis(), mode, 70, undefined, focus);
    const adjusted = { ...initial.region, y: initial.region.y - .025 };
    const low = buildBodyContourPreview(analysis(), mode, 25, adjusted, focus);
    const high = buildBodyContourPreview(analysis(), mode, 100, adjusted, focus);
    expect(low.region).toEqual(adjusted);
    expect(high.region).toEqual(adjusted);
    expect(high.originalPath).toBe(initial.originalPath);
    expect(high.targetPath).not.toBe(buildBodyContourPreview(analysis(), mode, 100, undefined, focus).targetPath);
    expect(displacement(high.originalPath, high.targetPath)).toBeGreaterThan(displacement(low.originalPath, low.targetPath));
  });

  test('an unrelated focus does not alter another mode', () => {
    for (const [mode, focus] of [['slim', 'legs'], ['proportions', 'waist'], ['muscle', 'waist'], ['breast', 'legs']] as const) {
      expect(buildBodyContourPreview(analysis(), mode, 70, undefined, focus))
        .toEqual(buildBodyContourPreview(analysis(), mode, 70));
    }
  });

  test.each(['slim', 'muscle', 'breast'] as const)('%s tool focus keeps the matching general preview', mode => {
    expect(buildBodyContourPreview(analysis(), mode, 70, undefined, mode))
      .toEqual(buildBodyContourPreview(analysis(), mode, 70));
  });

  test('arms focus broadens visible upper arms without moving shoulders, torso or legs', () => {
    const result = buildBodyContourPreview(analysis(), 'muscle', 100, undefined, 'arms');
    const before = coordinates(result.originalPath), after = coordinates(result.targetPath);
    expect(after[4].x).toBeLessThan(before[4].x);
    expect(result.targetAvailable).toBe(true);
    for (const index of [0, 1, 2, 3, 6, 7, 8, 9, 10, 11, 12, 13, 14]) {
      expect(after[index]).toEqual(before[index]);
      expect(after[before.length - 1 - index]).toEqual(before[before.length - 1 - index]);
    }
  });

  test('shoulders focus widens the shoulder edge without thickening arms or changing the torso', () => {
    const result = buildBodyContourPreview(analysis(), 'muscle', 100, undefined, 'shoulders');
    const before = coordinates(result.originalPath), after = coordinates(result.targetPath);
    expect(after[3].x).toBeLessThan(before[3].x);
    expect(result.targetAvailable).toBe(true);
    for (const index of [0, 1, 2, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14]) {
      expect(after[index]).toEqual(before[index]);
      expect(after[before.length - 1 - index]).toEqual(before[before.length - 1 - index]);
    }
    after.forEach((point, index) => expect(point.y).toBe(before[index].y));
  });

  test('abs focus provides an adjustable core area without inventing muscle contours', () => {
    for (const strength of [1, 70, 100]) {
      const result = buildBodyContourPreview(analysis(), 'muscle', strength, undefined, 'abs');
      expect(result.targetAvailable).toBe(false);
      expect(result.targetPath).toBe(result.originalPath);
      expect(result.region.y).toBeGreaterThan(.34);
      expect(result.region.y).toBeLessThan(.55);
      const moved = { ...result.region, x: result.region.x + .04 };
      const adjusted = buildBodyContourPreview(analysis(), 'muscle', strength, moved, 'abs');
      expect(adjusted.region).toEqual(moved);
      expect(adjusted.guideRegion).toEqual(moved);
      expect(adjusted.targetPath).toBe(result.originalPath);
    }
  });

  test.each(['arms', 'shoulders'] as const)('%s focus scales with strength and keeps alignment without guessing missing landmarks', focus => {
    const initial = buildBodyContourPreview(analysis(), 'muscle', 70, undefined, focus);
    const adjusted = { ...initial.region, x: initial.region.x + .02 };
    const low = buildBodyContourPreview(analysis(), 'muscle', 25, adjusted, focus);
    const high = buildBodyContourPreview(analysis(), 'muscle', 100, adjusted, focus);
    expect(high.region).toEqual(adjusted);
    expect(displacement(high.originalPath, high.targetPath)).toBeGreaterThan(displacement(low.originalPath, low.targetPath));
    const missing = buildBodyContourPreview({ ...analysis(), landmarks: [] }, 'muscle', 100, undefined, focus);
    expect(missing.targetAvailable).toBe(false);
    expect(missing.targetPath).toBe(missing.originalPath);
  });

  test('a user adjustment relocates the target area without inventing contour segments', () => {
    const first = buildBodyContourPreview(analysis(),'breast',100);
    const moved = buildBodyContourPreview(analysis(),'breast',100,{...first.region,y:first.region.y+.15});
    expect(moved.targetPath).not.toEqual(first.targetPath);
    expect(moved.originalPath).toEqual(first.originalPath);
    expect(coordinates(moved.targetPath)).toHaveLength(coordinates(first.originalPath).length);
  });

  test('invalid optional regions are normalized to finite bounded controls', () => {
    const result = buildBodyContourPreview(analysis(),'muscle',100,{x:NaN,y:Infinity,radiusX:-1,radiusY:100});
    expect(Number.isFinite(result.region.x) && Number.isFinite(result.region.y)).toBe(true);
    expect(result.region.radiusX).toBe(.02);
    expect(result.region.radiusY).toBe(1);
    expect(result.targetPath).not.toMatch(/NaN|Infinity/);
  });

  test('missing landmarks fall back to visible mask bounds without generating hidden anatomy', () => {
    const photo = analysis(); photo.landmarks = [];
    for (const mode of modes) {
      const result = buildBodyContourPreview(photo,mode,70);
      expect(result.targetPath).not.toMatch(/NaN|Infinity/);
      expect(coordinates(result.targetPath)).toHaveLength(photo.contours[0].length);
    }
  });

  test('empty detection does not fabricate a generic person', () => {
    const photo = analysis(); photo.contours = [];
    const result = buildBodyContourPreview(photo,'muscle',70);
    expect(result.originalPath).toBe(''); expect(result.targetPath).toBe('');
  });

  test('rejects unsupported strength and invalid dimensions', () => {
    expect(() => buildBodyContourPreview(analysis(),'muscle',101)).toThrow();
    expect(() => buildBodyContourPreview({...analysis(),width:0},'muscle',70)).toThrow();
  });
});

describe('shared preview and prompt targets', () => {
  test('uses the same numeric muscle target and explicitly converts volume to width', () => {
    const targets = getBodyEditTargets(73);
    expect(buildBodyEditPrompt({mode:'muscle',intensity:73})).toContain(`${targets.muscle.volumeIncreasePercent.toFixed(1)}% greater upper-arm`);
    expect(volumeIncreaseToWidthScale(65)).toBeCloseTo(Math.sqrt(1.65));
  });

  test('preserves the existing endpoint targets of all four modes', () => {
    expect(getBodyEditTargets(1).slim.waistReductionPercent).toBe(2);
    expect(getBodyEditTargets(100).slim.waistReductionPercent).toBe(32);
    expect(getBodyEditTargets(100).muscle.volumeIncreasePercent).toBe(65);
    expect(getBodyEditTargets(100).proportions.legTorsoIncreasePercent).toBe(40);
    expect(getBodyEditTargets(100).breast.fullnessIncreasePercent).toBe(150);
  });
});
