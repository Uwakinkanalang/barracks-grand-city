import type { GameId } from '../../server/wagers.mjs';

export const MACHINES: GameId[] = ['bslot', 'broulette', 'bmine', 'btalpak', 'bcoinflip'];
export const NEON: Record<GameId, string> = { bslot: '#ff4fa3', broulette: '#4fe08c', bmine: '#ffc23a', btalpak: '#ff6a3d', bcoinflip: '#4cc9ff' };
/** The game on a cabinet in the arcade, by the name of the spot in front of it. */
export const gameAt = (spot: string): GameId | null => { const m = /^m(\d)$/.exec(spot); return m ? MACHINES[+m[1] % MACHINES.length] : null; };
