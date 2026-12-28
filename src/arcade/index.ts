import { Bomber } from './bomber';
import { Fly } from './fly';
import type { Cabinet } from './kit';
import { Run } from './run';
import { Snake } from './snake';

export { Cabinet, H, W, words, type Key } from './kit';
/** The games that are played for the score, without a bet. */
export type FunId = 'flyuwak' | 'runsoldier' | 'bbomber' | 'bsnake';
export const FUN: FunId[] = ['flyuwak', 'runsoldier', 'bbomber', 'bsnake'];
export const START: Record<FunId, (seed: number) => Cabinet> = { flyuwak: (s) => new Fly(s), runsoldier: (s) => new Run(s), bbomber: (s) => new Bomber(s), bsnake: (s) => new Snake(s) };
/** What the machine says about each game, and the buttons it needs on a phone. */
export const ABOUT: Record<FunId, { name: string; how: string; tap: string; pad: boolean; go: string; down?: string }> = {
  flyuwak: { name: 'Fly Uwak', how: 'Press Space to flap. Get through the gaps.', tap: 'Tap to flap. Get through the gaps.', pad: false, go: 'Flap' },
  runsoldier: { name: 'Run Soldier', how: 'Space jumps, longer goes higher. Hold down to duck under drones.', tap: 'Jump over things and duck under drones. Hold Jump to go higher.', pad: false, go: 'Jump', down: 'Duck' },
  bbomber: { name: 'B-Bomber', how: 'Arrows walk, Space sets a bomb. Be the last one in the yard.', tap: 'Walk with the arrows and set bombs. Be the last one in the yard.', pad: true, go: 'Bomb' },
  bsnake: { name: 'B-Snake', how: 'Turn with the arrows. Eat mangoes, and keep off the walls and your tail.', tap: 'Swipe or use the arrows. Eat mangoes, and keep off the walls and your tail.', pad: true, go: '' },
};
