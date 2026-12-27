import type { Appearance } from '../core/store';
import { HAIR_COLORS, HAIR_NAMES, SKINS, dress } from '../render/characters';
import { EYE_COLORS, shapely, type Build, type Slider } from '../render/faces';

/** What can be shaped on a face, part by part, in the words players see. */
export const GROUPS: { id: Part; name: string; dials: [Slider, string][] }[] = [
  { id: 'eyes', name: 'Eyes', dials: [['eyeSize', 'Open'], ['eyeWidth', 'Width'], ['eyeSpace', 'Apart'], ['eyeHeight', 'Height'], ['eyeTilt', 'Tilt'], ['eyeDepth', 'Forward']] },
  { id: 'brows', name: 'Brows', dials: [['browHeight', 'Height'], ['browRidge', 'Brow bone'], ['forehead', 'Forehead']] },
  { id: 'nose', name: 'Nose', dials: [['noseWidth', 'Width'], ['noseLength', 'Length'], ['noseBridge', 'Bridge'], ['noseTip', 'Tip'], ['noseTurn', 'Turned up']] },
  { id: 'mouth', name: 'Mouth', dials: [['mouthWidth', 'Width'], ['upperLip', 'Upper lip'], ['lowerLip', 'Lower lip'], ['mouthHeight', 'Height'], ['mouthCorners', 'Corners']] },
  { id: 'jaw', name: 'Jaw', dials: [['jawWidth', 'Jaw width'], ['chinWidth', 'Chin width'], ['chinLength', 'Chin length'], ['chinForward', 'Chin forward']] },
  { id: 'cheeks', name: 'Cheeks, ears', dials: [['cheekbones', 'Cheekbones'], ['cheeks', 'Full cheeks'], ['earSize', 'Ear size'], ['earsOut', 'Ears out']] },
];
export const FIGURE: [Build, string][] = [['height', 'Height'], ['weight', 'Weight'], ['muscle', 'Muscle'], ['shoulders', 'Shoulders'], ['waist', 'Waist'], ['hips', 'Hips']];
export type Part = 'eyes' | 'brows' | 'nose' | 'mouth' | 'jaw' | 'cheeks'; export type Tab = 'body' | 'face' | 'hair' | 'clothes';
/** Skin tones to pick from, light to dark. The six everyone else in the city has are among them. */
export const TONES = ['#f6dcc6', SKINS[0], '#e6bb98', SKINS[1], '#cd9870', SKINS[2], SKINS[3], '#94623f', SKINS[4], '#6a4430', SKINS[5], '#3d261b'];

const one = <T,>(l: readonly T[]) => l[Math.floor(Math.random() * l.length)];
/** Something by chance for the tab that is open, and nothing else. */
export function chance(tab: Tab, L: Appearance, owned: string[]): Partial<Appearance> {
  if (tab === 'face') return { face: shapely().face, eyes: one(EYE_COLORS) }; if (tab === 'body') return { skin: one(TONES), body: shapely().body };
  if (tab === 'hair') return { hair: Math.floor(Math.random() * HAIR_NAMES.length), hairColor: Math.random() < 0.75 ? one(HAIR_COLORS.slice(0, 5)) : one(HAIR_COLORS) }; return dress(L, one(owned));
}
