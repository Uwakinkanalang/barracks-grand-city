import LIFE from '../game/life.json';

/** One thing somebody said to everyone. */
export interface Said { from: string; name: string; text: string; at: number }
/** How many of them are kept, here and in the city. */
export const KEPT = LIFE.room;
/** Everything that was said, without the people this player has blocked. */
export const spoken = (room: Said[], blocked: string[]) => (blocked.length ? room.filter((m) => !blocked.includes(m.from)) : room);
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'], two = (n: number) => String(n).padStart(2, '0');
/** The time something was said, on the clock of whoever reads it. */
export function stamp(at: number, now: number) { const d = new Date(at), n = new Date(now), day = (q: Date, back = 0) => new Date(q.getFullYear(), q.getMonth(), q.getDate() - back).getTime(), time = `${two(d.getHours())}:${two(d.getMinutes())}`; return day(d) === day(n) ? time : day(d) === day(n, 1) ? `Yesterday ${time}` : `${d.getDate()} ${MONTHS[d.getMonth()]} ${time}`; }
