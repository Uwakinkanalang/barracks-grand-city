import fs from 'node:fs';
import { loadCars } from '../src/render/vehicles';

/** Load the sculpted cars from disk, for tests that need to know where doors, seats and steering wheels are. */
export async function setupCars() { const b = fs.readFileSync(new URL('../src/assets/cars.bin', import.meta.url)), real = globalThis.fetch; globalThis.fetch = (async () => ({ arrayBuffer: async () => b.buffer.slice(b.byteOffset, b.byteOffset + b.length) })) as never; await loadCars('cars'); globalThis.fetch = real; }
