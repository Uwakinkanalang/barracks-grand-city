import fs from 'node:fs';
import { loadCars } from '../src/render/vehicles';

/** Load the sculpted cars from disk, for tests that need to know where doors, seats and steering wheels are. */
export async function setupCars() { const real = globalThis.fetch; globalThis.fetch = (async (name: string) => { const b = fs.readFileSync(new URL(`../src/assets/${name}.bin`, import.meta.url)); return { arrayBuffer: async () => b.buffer.slice(b.byteOffset, b.byteOffset + b.length) }; }) as never; await loadCars('cars', 'jeeps'); globalThis.fetch = real; }
