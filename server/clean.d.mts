import type { HomeState, Profile } from '../src/core/store';
export function cleanPlan(v: unknown): string;
export function cleanHomes(o: unknown): Record<string, HomeState>;
export function cleanSave(s: unknown): Partial<Profile> | null;
export function cleanState(s: unknown): any[] | null;
