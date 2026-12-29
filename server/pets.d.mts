export interface Coat { name: string; main: string; light: string; mark: string; second: string; iris: string; nose: string }
export type Voice = 'bark' | 'meow' | 'squeak' | 'crow' | 'moo';
export interface PetKind { name: string; price: number; about: string; voice: Voice; pitch: number; run: number; coats: Coat[] }
/** One pet: `home` is the house it lives in, `with` when it goes along with its owner. */
export interface Pet { id: string; kind: string; coat: number; name: string; home?: string; with?: true }
export const MOST: number;
export const PETS: Record<string, PetKind>;
export const NAMES: string[];
export const petName: (v: unknown) => string;
export function cleanPets(l: unknown, homes: object | null | undefined): Pet[];
