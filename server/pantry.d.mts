export interface Food { name: string; price: number; n: number; hp?: number; pep?: number; drink?: boolean }
export interface Dish { name: string; hp: number; uses: Record<string, number>; pan: string }
export type Stock = Record<string, number>;
export const FOODS: Record<string, Food>;
export const DISHES: Record<string, Dish>;
export const ROOM: number;
export const nameOf: (k: string) => string;
export const packs: (s: Stock) => string[];
export const fits: (s: Stock, k: string, n: number) => number;
export const add: (s: Stock, k: string, n: number) => Stock;
export const take: (s: Stock, k: string, n: number) => Stock;
export const lacking: (d: string, ...all: Stock[]) => Stock;
export function use(d: string, a: Stock, b: Stock): [Stock, Stock] | null;
export const least: (a: Stock, b: Stock) => Stock;
export function swap(f: Stock, out: Stock, put?: Stock, all?: boolean): { fridge: Stock; took: Stock; kept: Stock };
export function stock(o: unknown): Stock;
