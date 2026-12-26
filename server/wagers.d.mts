export type GameId = 'bslot' | 'broulette' | 'bmine' | 'btalpak' | 'bcoinflip';
/** One bet, or one move in a mine round. The same id is never settled twice. */
export interface Bet { id: string; game: GameId; action: 'play' | 'start' | 'pick' | 'cashout'; bet: number; choice: string; betType: string; number: number; tile: number; roundId: string }
export interface MineRound { id: string; bet: number; revealed: number[]; status: 'active' | 'lost' | 'won' | 'cashed_out' | 'expired'; outcome: string; payout: number; multiplier: number; /** Milliseconds left, while it runs. */ left?: number; /** Where the mines were, once it is over. */ mines?: number[] }
export interface Settled { id: string; ok: boolean; why: string; game: GameId; action: Bet['action']; bet: number; payout: number; /** Nobody knows yet whether the bet was made, so ask again with the same id. */ unsure?: boolean; again?: boolean; resumed?: boolean; result?: { won: boolean; multiplier: number; symbols?: string[]; name?: string; outcome?: string; number?: number; color?: string }; round?: MineRound }
export interface Purse { have: number; round: { id: string; bet: number; mines: number[]; revealed: number[]; until: number } | null }
export const MAX_BET: number, TILES: number, MINES: number, ROUND_MS: number;
export const GAMES: Record<GameId, { name: string; min: number }>;
export const SLOTS: { mark: string; name: string; pays: number; chance: number }[];
export function colorOf(n: number): 'green' | 'red' | 'black';
export function multiplier(safe: number): number;
export function cleanBet(q: unknown): Bet | null;
export function refuse(q: Bet, have: number): string;
export function play(purse: Purse, q: Bet, rnd: (max: number) => number, now: number): Settled;
export function fromBot(q: Bet, r: any, now: number): Settled;
