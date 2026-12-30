export type Weather = 'clear' | 'cloudy' | 'rain' | 'storm' | 'fog';
/** The weather changes on a fixed timetable worked out from the time of day outside the game, so every player sees the same sky and a forecast always comes true. An hour in the city is a minute outside it. */
export const FORECAST_HOURS = 3, SLOT_MS = FORECAST_HOURS * 60000;
/** How far this computer's clock is from the city's. */
export const clock = { skew: 0 };
export const cityTime = () => Date.now() + clock.skew;

const roll = (n: number, salt: number) => { let h = Math.imul(n ^ salt, 0x9e3779b1); h ^= h >>> 15; h = Math.imul(h, 0x85ebca6b); h ^= h >>> 13; h = Math.imul(h, 0xc2b2ae35); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
/** Fronts drift in and out over several stretches, which is what keeps a storm from appearing out of a clear sky. */
const front = (i: number) => { const a = Math.floor(i / 4), t = (i / 4 - a), s = t * t * (3 - 2 * t); return roll(a, 71) * (1 - s) + roll(a + 1, 71) * s; };
export function weatherIn(slot: number): Weather { const f = front(slot); if (f < 0.56) return f < 0.4 && roll(slot, 907) < 0.09 ? 'fog' : 'clear'; if (f < 0.7) return 'cloudy'; if (f < 0.87) return 'rain'; return front(slot - 1) >= 0.56 ? 'storm' : 'cloudy'; }
/** Weather an admin chose for everyone, until they let it go again. */
export const order: { weather: Weather | null } = { weather: null };
export const weatherNow = () => order.weather ?? weatherIn(Math.floor(cityTime() / SLOT_MS));

const WARM: Record<Weather, number> = { clear: 0, cloudy: -2, rain: -4, storm: -5, fog: -3 };
export const degrees = (w: Weather, hour: number) => Math.round(27.5 + 4.5 * Math.cos(((hour - 14.5) / 24) * Math.PI * 2) + WARM[w]);
export interface Outlook { weather: Weather; hour: number; /** Minutes from now, outside the game. */ minutes: number; temp: number }
export function forecast(now: number, hour: number, n: number, rate = 1): Outlook[] {
  const s = Math.floor(now / SLOT_MS); return Array.from({ length: n }, (_, i) => { const minutes = i ? ((s + i) * SLOT_MS - now) / 60000 : 0, h = (hour + minutes * rate) % 24, weather = order.weather ?? weatherIn(s + i); return { weather, hour: h, minutes, temp: degrees(weather, h) }; });
}
