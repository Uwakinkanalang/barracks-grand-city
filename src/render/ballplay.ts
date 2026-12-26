import type { Clip, Pose } from './moves';

/** What someone is doing with a basketball. */
export const HOOP = { none: 0, dribble: 1, shoot: 2, follow: 3, dunk: 4 } as const;
export type HoopAct = (typeof HOOP)[keyof typeof HOOP];
const WORDS = ['', 'h:d', 'h:s', 'h:f', 'h:k'];
/** The few letters that tell other players about it. */
export const hoopWord = (k: HoopAct) => WORDS[k];
export const hoopOf = (s: string) => Math.max(0, WORDS.indexOf(s)) as HoopAct;

/** One bounce, from 0 to 1: the hand pushes the ball until PUSHED, it reaches the ground at LOW and is back in the hand at 1. */
export const PUSHED = 0.26, LOW = 0.52;
/** Bounces a second: quicker on the run. */
export const beatsAt = (v: number) => 1.5 + Math.min(7, v) * 0.1;
/** How far down the hand is during a bounce: 0 up, 1 pushed all the way. */
export const pushAt = (u: number) => (u < PUSHED ? 0.5 - 0.5 * Math.cos((u / PUSHED) * Math.PI) : 0.5 + 0.5 * Math.cos(Math.min(1, (u - PUSHED) / 0.46) * Math.PI));

const both = (ra: [number, number, number], rf: number, rh: [number, number, number]): Pose => ({ la: [ra[0], -ra[1], -ra[2]], lf: [rf, 0, 0], lh: [0, -rh[1] * 0.4, -rh[2] * 0.5], ra, rf: [rf, 0, 0], rh });
const BENT: Pose = { ll: [-0.62, 0, 0.09], lk: [1.05, 0, 0], rl: [-0.5, 0, -0.09], rk: [1.0, 0, 0] }, TALL: Pose = { ll: [-0.1, 0, 0.05], lk: [0.18, 0, 0], rl: [-0.02, 0, -0.05], rk: [0.14, 0, 0] }, HANG: Pose = { ll: [-0.16, 0, 0.06], lk: [0.42, 0, 0], rl: [0.02, 0, -0.06], rk: [0.36, 0, 0] };
const UP: Pose = { h: [-0.02, 0, 0], s: [-0.04, 0, 0], c: [-0.05, 0, 0], n: [-0.16, 0, 0] }, SET = both([-2.12, 0.1, 0.12], -0.86, [0, 0.5, -0.35]), DOWN: Pose = { la: [-0.1, 0, 0.1], lf: [-0.3, 0, 0], lh: [0, 0, 0], ra: [-0.2, 0, -0.1], rf: [-0.4, 0, 0], rh: [0, 0, 0] };
/** Down with the ball, up in front of the face and over the head, and held there until it is let go. */
export const SHOOT: Clip = { dur: 0.72, keys: [{ t: 0, p: { h: [0.12, 0, 0], s: [0.14, 0, 0], c: [0.08, 0, 0], n: [-0.24, 0, 0], ...BENT, ...both([-0.5, 0.18, 0], -1.5, [0, 0, 0]) } }, { t: 0.12, p: { h: [0.14, 0, 0], s: [0.14, 0, 0], c: [0.06, 0, 0], n: [-0.3, 0, 0], ...BENT, ...both([-0.7, 0.2, 0], -1.75, [0, 0.1, -0.1]) } }, { t: 0.26, p: { ...UP, ...TALL, ...both([-1.7, 0.16, 0.08], -1.35, [0, 0.4, -0.3]) } }, { t: 0.42, p: { ...UP, ...HANG, ...SET } }, { t: 0.72, p: { ...UP, ...HANG, ...SET } }] };
/** The wrist snaps, the arm stays up for a moment, then everything relaxes. */
export const FOLLOW: Clip = { dur: 0.62, keys: [{ t: 0, p: { ...UP, ...HANG, ...SET } }, { t: 0.07, p: { ...UP, ...HANG, la: [-2.0, -0.05, 0.02], lf: [-0.75, 0, 0], lh: [0, 0, 0], ra: [-2.5, 0.05, 0.05], rf: [-0.12, 0, 0], rh: [0, 1.2, 0.95] } }, { t: 0.34, p: { ...UP, ...TALL, la: [-1.6, -0.05, 0.08], lf: [-0.8, 0, 0], lh: [0, 0, 0], ra: [-2.4, 0.05, 0.03], rf: [-0.18, 0, 0], rh: [0, 1.2, 1.0] } }, { t: 0.62, p: { h: [0.03, 0, 0], s: [0.03, 0, 0], c: [0.02, 0, 0], n: [-0.05, 0, 0], ...TALL, ...DOWN } }] };
/** One hand carries the ball up and slams it down through the hoop. */
export const DUNK: Clip = { dur: 0.95, keys: [{ t: 0, p: { h: [0.12, 0, 0], s: [0.16, 0, 0], c: [0.08, 0, 0], n: [-0.25, 0, 0], ...BENT, ...both([-0.6, 0.18, 0], -1.5, [0, 0, 0]) } }, { t: 0.18, p: { h: [-0.03, 0.1, 0], s: [-0.06, 0.08, 0], c: [-0.06, 0.1, 0], n: [-0.3, -0.1, 0], ll: [-1.25, 0, 0.1], lk: [1.55, 0, 0], rl: [0.15, 0, -0.08], rk: [0.5, 0, 0], la: [-1.5, -0.2, 0.1], lf: [-0.9, 0, 0], lh: [0, 0, 0], ra: [-1.9, 0.05, 0.02], rf: [-0.9, 0, 0], rh: [0, 0.8, 0] } }, { t: 0.4, p: { h: [-0.03, 0, 0], s: [-0.08, 0, 0], c: [-0.06, 0, 0], n: [-0.3, 0, 0], ll: [-0.9, 0, 0.14], lk: [1.5, 0, 0], rl: [0.2, 0, -0.12], rk: [1.0, 0, 0], la: [-1.0, -0.1, 0.6], lf: [-0.6, 0, 0], lh: [0, 0, 0], ra: [-2.55, 0.02, 0.04], rf: [-0.22, 0, 0], rh: [0, 1.1, 0.35] } }, { t: 0.58, p: { h: [0.12, 0, 0], s: [0.2, 0, 0], c: [0.15, 0, 0], n: [-0.1, 0, 0], ll: [-0.6, 0, 0.14], lk: [1.0, 0, 0], rl: [-0.1, 0, -0.12], rk: [0.9, 0, 0], la: [-0.6, 0, 0.7], lf: [-0.5, 0, 0], lh: [0, 0, 0], ra: [-2.0, 0.05, 0], rf: [-0.3, 0, 0], rh: [0, 1.2, 0.9] } }, { t: 0.95, p: { h: [0.05, 0, 0], s: [0.05, 0, 0], c: [0.03, 0, 0], n: [-0.05, 0, 0], ...TALL, ...DOWN } }] };
export const ACTS: Record<number, Clip> = { [HOOP.shoot]: SHOOT, [HOOP.follow]: FOLLOW, [HOOP.dunk]: DUNK };
