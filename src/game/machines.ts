import { GAMES, type GameId } from '../../server/wagers.mjs';
import { ABOUT, FUN, type FunId } from '../arcade';

/** Everything that can be played on a machine in the arcade: for the score, or for a bet. */
export type Cab = GameId | FunId;
export const MACHINES: GameId[] = ['bslot', 'broulette', 'bmine', 'btalpak', 'bcoinflip'];
export const CABS: Cab[] = [...FUN, ...MACHINES];
export const NEON: Record<Cab, string> = { flyuwak: '#ff9a4a', runsoldier: '#c3d65a', bbomber: '#ff5a4a', bsnake: '#5fe0a0', bslot: '#ff4fa3', broulette: '#4fe08c', bmine: '#ffc23a', btalpak: '#ff6a3d', bcoinflip: '#4cc9ff' };
export const isFun = (id: Cab): id is FunId => (FUN as Cab[]).includes(id);
export const titleOf = (id: Cab) => (isFun(id) ? ABOUT[id].name : GAMES[id].name);
/** The game on a cabinet in the arcade, by the name of the spot in front of it. */
export const gameAt = (spot: string): Cab | null => { const m = /^m(\d)$/.exec(spot); return m ? CABS[+m[1] % CABS.length] : null; };
