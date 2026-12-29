import type { MissionKind } from '../game/missions';
import type { Poi } from '../world/citymap';

/** A symbol drawn in a box of 24 by 24. Where filled shapes overlap they leave a hole. `line` is drawn as a stroke `w` wide. */
interface Drawing { fill: string; line?: string; w?: number }
const M = (d: Record<string, Drawing | string>) => d;
const CAR = 'M6.500 5.500h11l2 5.200 1.500 1.300V19h-2.500v2h-3v-2h-7v2h-3v-2H3v-7l1.500-1.300zM8 7.500l-1.200 3.500h10.400L16 7.500zM6.800 13.400a1.500 1.500 0 1 1 0 3 1.500 1.500 0 0 1 0-3zM17.200 13.400a1.500 1.500 0 1 1 0 3 1.500 1.500 0 0 1 0-3z';
const RAW = M({
  stripes: 'M12 3.500l8.500 5.200v4L12 7.500l-8.500 5.200v-4zM12 11.500l8.500 5.200v4L12 15.500l-8.500 5.200v-4z',
  gun: 'M1.500 6h21v4.700h-8.700l-.9 2.900a1.600 1.600 0 0 1-1.500 1.100H8.700L7.300 20H2.500l1.900-9.300H1.500zM9.700 10.700l-.7 2.200h2l.7-2.200z',
  shirt: 'M8.300 3.500C8.900 5.200 10.200 6.100 12 6.100s3.100-.9 3.700-2.600l6.300 3.200-2 5.200-2.800-1.100v9.700H6.800v-9.700L4 11.900 2 6.700z',
  burger: { fill: 'M3 10.300C3 6.200 7 3.800 12 3.800s9 2.400 9 6.500zM2.500 11.900h19v3h-19zM3 16.500h18v1.200a3 3 0 0 1-3 3H6a3 3 0 0 1-3-3z' },
  cart: 'M1.500 3.500h4.100l.7 2.600h15.900l-2.400 8.800H8.100L4.200 5.500H1.500zM9.700 16.800a2.200 2.200 0 1 1 0 4.400 2.200 2.200 0 0 1 0-4.400zM17.300 16.800a2.200 2.200 0 1 1 0 4.400 2.200 2.200 0 0 1 0-4.400z',
  key: 'M7.500 6.200a5.800 5.800 0 1 0 5.500 7.600h2.200v3h3.300v-3h3.500v-3.600H13a5.800 5.800 0 0 0-5.500-4zM7.300 9.800a2.200 2.200 0 1 1 0 4.400 2.200 2.200 0 0 1 0-4.400z',
  wrench: 'M21.300 7a5.900 5.900 0 0 1-7.700 7L7 20.700a2.700 2.700 0 0 1-3.800-3.800L10 10.300a5.900 5.900 0 0 1 7-7.700l-3.500 3.500.6 3.700 3.700.6z',
  badge: 'M12 2l8.500 3.200v6.300c0 5.200-3.500 8.800-8.500 10.700-5-1.900-8.500-5.500-8.500-10.700V5.200zM12 6.500l1.600 3.200 3.500.5-2.600 2.500.6 3.500-3.100-1.700-3.100 1.700.6-3.500-2.600-2.500 3.500-.5z',
  cross: 'M8.700 2.800h6.600v5.900h5.900v6.600h-5.900v5.900H8.700v-5.900H2.800V8.700h5.900z',
  peso: { fill: '', line: 'M8 21.500V3.500h5.200a4.700 4.700 0 0 1 0 9.400H8M4.300 6.700h16M4.300 9.900h16', w: 2.300 },
  weights: 'M1.500 9.700h2V6.800h3.700v3.700h9.600V6.800h3.700v2.900h2v4.600h-2v2.900h-3.700v-3.700H7.200v3.700H3.500v-2.900h-2z',
  ball: { fill: '', line: 'M12 2.500a9.500 9.500 0 1 1 0 19 9.500 9.500 0 0 1 0-19zM12 2.500v19M2.500 12h19M5.400 5.200c3.700 3.900 3.700 9.700 0 13.600M18.600 5.200c-3.700 3.900-3.700 9.700 0 13.600', w: 1.900 },
  box: 'M12 2.200l8.600 4.500L12 11.200 3.400 6.700zM2.900 8.400l8.200 4.300v9.200l-8.200-4.300zM21.100 8.400l-8.200 4.300v9.200l8.200-4.300z',
  home: 'M12 2.800l10.300 9h-3v8.900h-5.200v-6H9.900v6H4.700v-8.900h-3z',
  flats: 'M3.500 1.800h17V22h-6.300v-4.800H9.800V22H3.500zM6.600 4.700v2.900h2.900V4.700zM14.500 4.700v2.900h2.900V4.700zM6.600 10.700v2.900h2.900v-2.900zM14.500 10.700v2.900h2.900v-2.900z',
  drink: 'M2.300 3.500h19.400L13.500 13v5.300h4.200V21H6.300v-2.700h4.200V13zM7.700 6l1.900 2.300h4.800L16.300 6z',
  bowl: 'M2 11.800h20c0 4.200-2.400 7-5.800 8.700H7.800C4.400 18.800 2 16 2 11.800zM4.800 10.300c0-2.400 1.600-4.100 3.800-4.100s3.800 1.700 3.800 4.100zM15.300 2l2.200.6-2.200 7.700h-2.400zM19.700 3.200l2 1.100-3.500 6h-2.600z',
  stick: 'M12 1.800a4.200 4.200 0 0 1 1.700 8V14h-3.400V9.800a4.200 4.200 0 0 1 1.700-8zM4.500 15.200h15a1.800 1.800 0 0 1 1.800 1.800v4.500H2.700V17a1.800 1.800 0 0 1 1.800-1.800z',
  drop: 'M12 1.800s7.500 7.700 7.500 12.700a7.500 7.500 0 0 1-15 0C4.500 9.500 12 1.800 12 1.800zM7.500 14.300a4.600 4.600 0 0 0 4.700 4.700v-2.200a2.500 2.500 0 0 1-2.500-2.500z',
  taxi: 'M8.500 1.500h7v2.800h-7z' + CAR, car: CAR,
  alert: 'M9.300 2h5.400l-1.100 12.300h-3.200zM12 16.300a2.700 2.700 0 1 1 0 5.400 2.700 2.700 0 0 1 0-5.400z',
  ask: { fill: 'M12 17.300a2.200 2.200 0 1 1 0 4.400 2.200 2.200 0 0 1 0-4.400z', line: 'M7.500 8.200C7.500 5.500 9.300 3.700 12 3.700s4.500 1.600 4.500 4c0 3.300-4.500 3.500-4.500 7.300', w: 3.200 },
  race: 'M3 2h2.400v20H3zM6.500 3h4.600v4.200H6.500zM15.700 3h4.600v4.200h-4.600zM11.100 7.200h4.600v4.200h-4.600zM6.500 11.400h4.600v4.200H6.500zM15.700 11.400h4.600v4.200h-4.600z',
  flag: 'M4.500 2h2.800v20H4.500zM8.500 3h12.700l-3.700 5.200 3.700 5.300H8.500z',
  pin: 'M12 1.200A8 8 0 0 1 20 9.200C20 15 12 23 12 23S4 15 4 9.200a8 8 0 0 1 8-8zM12 6a3.200 3.200 0 1 1 0 6.400A3.200 3.200 0 0 1 12 6z',
  skull: 'M12 2c5.400 0 9.300 3.500 9.300 8.400 0 2.700-1.200 4.800-3.300 6.200v4.700h-3v-2.200h-1.500v2.200h-3v-2.200H9v2.200H6v-4.700c-2.100-1.400-3.300-3.500-3.300-6.200C2.700 5.500 6.600 2 12 2zM8.300 8.700a2.400 2.400 0 1 1 0 4.800 2.400 2.400 0 0 1 0-4.800zM15.700 8.700a2.400 2.400 0 1 1 0 4.800 2.400 2.400 0 0 1 0-4.800z',
  crown: 'M1.800 6l5.400 4.500L12 3l4.800 7.500L22.200 6l-3 14H4.800z',
  siren: 'M6.300 16.500v-3.800a5.700 5.700 0 0 1 11.400 0v3.800zM3.800 18h16.400v3.300H3.800zM10.700 1.800h2.600v3.400h-2.600zM2.700 6.400l1.800-1.800 2.500 2.300-1.900 1.900zM21.300 6.400l-1.800-1.800L17 6.900l1.900 1.900z',
  chopper: 'M2.500 3.500h19v2.300h-8.300v2h1.500c4 0 6.800 2.700 7.300 7 .1 1.300-.7 2.200-2 2.200h-8.300c-2.800 0-4.600-1.600-5.600-4.300L2 11.200V7h2.300l1.300 2.500h5.200V5.800H2.500zM15.300 10v3.800h4.200c-.6-2.300-2-3.600-4.200-3.800zM8.500 18.500h12v2.300h-12z',
  scissors: { fill: '', line: 'M8.300 15.100L18.500 3M15.700 15.100L5.500 3M6.300 14.700a3 3 0 1 1 0 6 3 3 0 0 1 0-6zM17.700 14.700a3 3 0 1 1 0 6 3 3 0 0 1 0-6z', w: 2.400 },
  bone: { fill: '', line: 'M5.300 9.200h.01M5.300 14.800h.01M18.700 9.200h.01M18.700 14.800h.01M5.600 12h12.800', w: 5 },
  bed: 'M1.500 5h2.600v8.200h7V7.500h7.200c2.400 0 4.200 1.700 4.200 4.200V19h-2.600v-2.700H4.100V19H1.500zM7.500 7.600a2.300 2.300 0 1 1 0 4.600 2.300 2.300 0 0 1 0-4.600z',
  train: 'M7 1.500h10A3.700 3.700 0 0 1 20.700 5.200v10A3.700 3.700 0 0 1 17 18.900H7a3.700 3.700 0 0 1-3.700-3.700v-10A3.700 3.700 0 0 1 7 1.500zM6.300 5.200v5.900h11.400V5.200zM7.700 13.200a1.600 1.600 0 1 1 0 3.200 1.600 1.600 0 0 1 0-3.200zM16.300 13.200a1.600 1.600 0 1 1 0 3.200 1.600 1.600 0 0 1 0-3.200zM6.300 19.900h3.200L7.700 22.700H4.400zM17.700 19.900h-3.200l1.800 2.800h3.300z',
  bolt: 'M14.200 1.500L3.800 13.800h6.500L8.800 22.500 20.200 9.700h-6.800z',
  person: 'M12 2.300a4.500 4.500 0 1 1 0 9 4.500 4.500 0 0 1 0-9zM3.500 21c0-5 3.500-8.300 8.500-8.300s8.500 3.300 8.500 8.300z',
  foot: 'M12 22.300c-3.700 0-5.300-2.500-5.300-5.600 0-3.300.8-7.700 5.300-7.700s5.300 4.400 5.300 7.700c0 3.100-1.600 5.600-5.300 5.600zM5.400 6.700a1.800 2.200 0 1 1 0 4.400 1.800 2.200 0 0 1 0-4.400zM9.300 2.700a1.900 2.500 0 1 1 0 5 1.900 2.500 0 0 1 0-5zM14.700 2.700a1.900 2.500 0 1 1 0 5 1.900 2.500 0 0 1 0-5zM18.600 6.700a1.800 2.200 0 1 1 0 4.400 1.800 2.200 0 0 1 0-4.400z',
  mic: 'M12 1.500a4.200 4.200 0 0 1 4.200 4.200v5.300a4.200 4.200 0 0 1-8.400 0V5.700A4.200 4.200 0 0 1 12 1.500zM3.900 10.300h2.400a5.700 5.700 0 0 0 11.400 0h2.400a8.100 8.100 0 0 1-6.900 8v1.700h3.600v2.500H7.200V20h3.600v-1.700a8.100 8.100 0 0 1-6.900-8z',
  smile: 'M7.700 6.300a2.100 2.300 0 1 1 0 4.600 2.100 2.300 0 0 1 0-4.600zM16.300 6.300a2.100 2.300 0 1 1 0 4.600 2.100 2.300 0 0 1 0-4.600zM4.300 13h15.400a7.700 7.700 0 0 1-15.400 0z',
});
export type Mark = 'bone' | 'scissors' | 'bed' | 'train' | 'stripes' | 'gun' | 'shirt' | 'burger' | 'cart' | 'key' | 'wrench' | 'badge' | 'cross' | 'peso' | 'weights' | 'ball' | 'box' | 'home' | 'flats' | 'drink' | 'bowl' | 'stick' | 'drop' | 'taxi' | 'car' | 'alert' | 'ask' | 'race' | 'flag' | 'pin' | 'skull' | 'crown' | 'siren' | 'chopper' | 'bolt' | 'person' | 'smile' | 'foot' | 'mic';
export const MARKS = Object.fromEntries(Object.entries(RAW).map(([k, d]) => [k, typeof d === 'string' ? { fill: d } : d])) as Record<Mark, Drawing>;
/** What stands on a badge, and the colour of the badge. */
export interface Sign { mark: Mark; color: string }
const INK = '#14130f', MINE = '#35c2b0', JOB = '#ffb020', SIDE = '#ff6a9a', TRADE = '#e8d27a';
const PLACES: Partial<Record<Poi['type'], Sign>> = { hq: { mark: 'stripes', color: JOB }, gun: { mark: 'gun', color: '#d8d2c2' }, clothes: { mark: 'shirt', color: '#c79bff' }, salon: { mark: 'scissors', color: '#ff9ab0' }, pets: { mark: 'bone', color: '#ffc46a' }, food: { mark: 'burger', color: '#ff9a7a' }, store: { mark: 'cart', color: '#7fe0a0' }, dealer: { mark: 'key', color: '#6fd0f0' }, garage: { mark: 'wrench', color: '#ff7a55' }, police: { mark: 'badge', color: '#6aa8ff' }, hospital: { mark: 'cross', color: '#ff6a6a' }, atm: { mark: 'peso', color: '#9ad08a' }, gym: { mark: 'weights', color: '#c8f04a' }, court: { mark: 'ball', color: '#ff9440' }, event: { mark: 'mic', color: '#ff7ad0' }, work: { mark: 'box', color: '#c79a6a' }, hotel: { mark: 'bed', color: '#6fd0f0' }, home: { mark: 'home', color: '#f1ead9' }, flats: { mark: 'flats', color: '#f1ead9' }, station: { mark: 'train', color: '#f4d04a' } };
const TRADES: Record<string, Mark> = { club: 'drink', noodle: 'bowl', arcade: 'stick', carwash: 'drop', depot: 'taxi' };
/** Whether a home stays off the map for now: one of many alike that is neither close to `at` nor somebody's own. */
export const quietNow = (q: { x: number; z: number; quiet?: boolean }, mine: boolean, at: { x: number; z: number }) => !!q.quiet && !mine && Math.hypot(q.x - at.x, q.z - at.z) > 75;
/** The sign for a place, or nothing if it is not shown. */
export function poiMark(q: { id: string; type: Poi['type'] }, mine: boolean): Sign | null { const s = q.type === 'property' ? { mark: TRADES[q.id] || 'peso', color: TRADE } : PLACES[q.type]; return s ? (mine ? { mark: s.mark, color: MINE } : s) : null; }
const KIND: Record<MissionKind, Sign> = { Story: { mark: 'alert', color: JOB }, Vehicle: { mark: 'car', color: JOB }, Race: { mark: 'race', color: SIDE }, 'Time trial': { mark: 'race', color: SIDE }, Delivery: { mark: 'box', color: SIDE }, Courier: { mark: 'box', color: SIDE }, Taxi: { mark: 'taxi', color: SIDE }, 'Side quest': { mark: 'ask', color: SIDE } };
export const missionMark = (k: MissionKind): Sign => KIND[k];
const S = (mark: Mark, color: string): Sign => ({ mark, color }), P = (t: Poi['type']) => PLACES[t]!;
/** What the big map explains, a line at a time. */
export const LEGEND: { text: string; marks: Sign[] }[] = [
  { text: 'Story', marks: [KIND.Story, KIND.Vehicle] }, { text: 'Race, delivery, taxi, side quest', marks: [KIND.Race, KIND.Delivery, KIND.Taxi, KIND['Side quest']] }, { text: 'Where to go now', marks: [S('flag', '#ffd23a')] }, { text: 'Your marker', marks: [S('pin', '#ff4d8d')] },
  { text: 'The Barracks', marks: [P('hq')] }, { text: 'Home for sale, yours', marks: [P('home'), S('home', MINE)] }, { text: 'Apartment, yours', marks: [P('flats'), S('flats', MINE)] }, { text: 'Hotel', marks: [P('hotel')] }, { text: 'Train station', marks: [P('station')] }, { text: 'Your car', marks: [S('car', MINE)] }, { text: 'Club, noodles, arcade, car wash, cabs', marks: Object.values(TRADES).map((m) => S(m, TRADE)) }, { text: 'Day work', marks: [P('work')] }, { text: 'Cash machine', marks: [P('atm')] },
  { text: 'Weapons', marks: [P('gun')] }, { text: 'Clothing', marks: [P('clothes')] }, { text: 'Barber shop, salon', marks: [P('salon')] }, { text: 'Pet shop', marks: [P('pets')] }, { text: 'Food', marks: [P('food')] }, { text: 'Convenience store', marks: [P('store')] }, { text: 'Vehicles for sale', marks: [P('dealer')] }, { text: 'Workshop', marks: [P('garage')] }, { text: 'Gym', marks: [P('gym')] }, { text: 'Basketball', marks: [P('court')] }, { text: 'Event plaza', marks: [P('event')] }, { text: 'Hospital', marks: [P('hospital')] }, { text: 'Police, on patrol', marks: [P('police'), S('siren', '#5aa2ff')] },
  { text: 'Enemy, gang boss', marks: [S('skull', '#ff5a36'), S('crown', '#ff5a36')] }, { text: 'Player, friend', marks: [S('person', '#5dff9a'), S('smile', '#5dff9a')] }, { text: 'City event', marks: [S('bolt', '#4fd6c0')] },
];

const paths = new Map<string, Path2D>(), path = (d: string) => { let p = paths.get(d); if (!p) paths.set(d, (p = new Path2D(d))); return p; };
/** Draw a sign with its middle at x, y. `r` is half as wide as the badge. A pin stands on its point and has no badge. */
export function drawMark(g: CanvasRenderingContext2D, x: number, y: number, s: Sign, r: number) {
  const D = MARKS[s.mark], pin = s.mark === 'pin', k = (r * (pin ? 2.5 : s.mark === 'smile' ? 1.75 : 1.42)) / 24; g.save(); g.translate(x, pin ? y - r * 1.05 : y); g.lineJoin = 'round'; g.lineCap = 'round';
  if (!pin) { g.beginPath(); g.arc(0, 0, r, 0, 7); g.fillStyle = s.color; g.strokeStyle = 'rgba(15,14,11,.9)'; g.lineWidth = Math.max(1, r * 0.24); g.stroke(); g.fill(); }
  g.scale(k, k); g.translate(-12, -12); if (pin) { g.strokeStyle = 'rgba(15,14,11,.9)'; g.lineWidth = 3; g.stroke(path(D.fill)); } g.fillStyle = pin ? s.color : INK; if (D.fill) g.fill(path(D.fill), 'evenodd'); if (D.line) { g.strokeStyle = INK; g.lineWidth = D.w!; g.stroke(path(D.line)); } g.restore();
}
/** The same sign for menus and lists. */
export function markSvg(mark: Mark, color: string) { const D = MARKS[mark], pin = mark === 'pin'; return `<svg viewBox="0 0 34 34" aria-hidden="true">${pin ? '' : `<circle cx="17" cy="17" r="16" fill="${color}"/>`}<g transform="translate(${pin ? '1 1' : mark === 'smile' ? '3 3' : '5.500 5.500'}) scale(${pin ? 1.33 : mark === 'smile' ? 1.17 : 0.96})">${D.fill ? `<path fill="${pin ? color : INK}" fill-rule="evenodd" d="${D.fill}"/>` : ''}${D.line ? `<path fill="none" stroke="${INK}" stroke-width="${D.w}" stroke-linecap="round" stroke-linejoin="round" d="${D.line}"/>` : ''}</g></svg>`; }
/** The spot closest to x, y where a word, `half` as wide as that and `h` high, runs into no sign, or into as few as possible. */
export function freeSpot(signs: { x: number; y: number; r: number }[], x: number, y: number, half: number, h: number): [number, number] {
  let best: [number, number] = [x, y], least = Infinity; for (let j = -4; j <= 4; j++) for (let k = -7; k <= 7; k++) { const u = x + j * h, v = y + k * h * 0.6, away = Math.hypot(u - x, v - y); if (away >= least) continue; let n = away; for (const q of signs) if (Math.abs(q.x - u) < half + q.r && q.y > v - h - q.r && q.y < v + q.r + 2) n += h * 9; if (n < least) { least = n; best = [u, v]; } } return best;
}
/** Nudge signs that would cover each other apart, but never far from where they belong. */
export function spread<T extends { x: number; y: number; r: number }>(list: T[]): T[] {
  const out = list.map((q) => ({ ...q })); for (let n = 0; n < 40; n++) { let moved = false; for (let i = 0; i < out.length; i++) for (let j = 0; j < i; j++) { const a = out[i], b = out[j], want = (a.r + b.r) * 0.96; let dx = a.x - b.x, dy = a.y - b.y, d = Math.hypot(dx, dy); if (d >= want - 0.05) continue; if (d < 0.01) { dx = Math.cos(i * 2.4); dy = Math.sin(i * 2.4); d = 1; } const m = (want - Math.hypot(a.x - b.x, a.y - b.y)) / 2; a.x += (dx / d) * m; a.y += (dy / d) * m; b.x -= (dx / d) * m; b.y -= (dy / d) * m; moved = true; }
    out.forEach((q, i) => { const o = list[i], dx = q.x - o.x, dy = q.y - o.y, d = Math.hypot(dx, dy), top = o.r * 1.9; if (d > top) { q.x = o.x + (dx / d) * top; q.y = o.y + (dy / d) * top; } }); if (!moved) break; } return out;
}
