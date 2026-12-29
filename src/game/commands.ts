import type { Poi } from '../world/citymap';
import LIST from './commands.json';
import BOSS from './bulkan.json';
import FLASH from './flashlevels.json';

export interface Command { id: string; args: string; what: string; /** Only for whoever runs the city. */ host?: boolean }
export const COMMANDS = LIST as Command[];
/** A name as someone would type it: without signs, spaces and capitals. */
export const plain = (s: string) => s.normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');

/** What an admin did to the player's body. */
export interface Cheat { fly: boolean; jump: number; /** Kept from moving. */ held: boolean }
export const uncheated = (): Cheat => ({ fly: false, jump: 1, held: false });

export interface Hint { fill: string; note: string }
export interface Known { host: boolean; players: string[]; cars: { id: string; name: string }[]; places: string[] }
const TIMES = { morning: '08:00', noon: '12:00', evening: '18:30', night: '22:00' }, SKIES = { clear: 'Blue sky', cloudy: 'Clouds', rain: 'Rain', storm: 'Rain, thunder and lightning', fog: 'Thick fog', auto: 'Back to the usual weather' }, PULLS = { normal: 'As always', low: 'Jumps go twice as high', moon: 'Everyone floats' };
/** What can come after each command, with what it means. */
const words = (o: object) => Object.entries(o) as [string, string][];
export const CHOICES = { time: words(TIMES), weather: words(SKIES), gravity: words(PULLS) };
const TIMESFIVE = [1, 2, 3, 4, 5].map((n): [string, string] => [String(n), n > 1 ? `${n} times as much` : 'As always']), STARS = [0, 1, 2, 3, 4, 5].map((n): [string, string] => [String(n), n ? `${n} ${n > 1 ? 'stars' : 'star'}` : 'The police give up']);
const PACES = FLASH.levels.map((l, i): [string, string] => [String(i + 1), l.name]);
/** What can come after `/flash`. Those that end in a space need more. */
const BOLT: [string, string][] = [['on', 'Run like lightning'], ['off', 'Run like everyone else again'], ['give ', 'Let a player use Flash'], ['remove ', 'Take Flash away from a player'], ['speed ', 'Set the level, for you or for a player'], ['status ', 'Whether a player has Flash, and uses it'], ['list', 'Everyone who may use Flash'], ['max ', 'The highest level anyone gets'], ['all ', 'Switch it off for everyone']], ALLS: [string, string][] = [['off', 'It ends for everyone, and they can start again'], ['stop', 'Nobody but admins can use it until you allow it again'], ['allow', 'Players who have it can use it again']];
/** What can come after `/bulkan`. */
const BOSSES: [string, string][] = [['spawn ', 'Here, next to a player, or at x and z'], ['despawn', 'It sinks back into the ground'], ['status', 'How the fight goes'], ['health ', 'A number, or auto'], ['height ', 'In metres'], ['damage ', 'In percent'], ['steam ', 'On, off or percent'], ['speed ', 'In percent'], ['difficulty ', 'How hard it hits'], ['reward ', 'For everyone who helps'], ['ability ', 'Switch one attack off or on'], ['freeze', 'It stands still'], ['unfreeze', 'It moves again'], ['heal', 'Back to full health'], ['hurt ', 'Take some of its health'], ['reset', 'All settings as at first']], ONOFF: [string, string][] = [['on', ''], ['off', '']];
const ONE = new Set(['kick', 'ban', 'admin', 'unadmin']), MANY = new Set(['heal', 'armor', 'guns', 'bring', 'freeze', 'free']);

/** Never done to whoever happens to be first on the list: these need a name that was typed or picked. */
const RISKY = new Set(['kick', 'ban', 'freeze', 'admin', 'unadmin']);
/** What Enter does with what was typed and the line that is lit up: run something, or fill it in because it needs more. `moved` is true once the player picked a line. */
export function press(text: string, k: Known, chosen: number, moved: boolean): { run: string } | { fill: string } {
  const typed = text.trim(), m = /^\/(\S*)(\s*)(.*)$/.exec(text), hint = suggest(text, k)[chosen]; if (!m) return { run: typed }; const of = (id: string) => COMMANDS.find((c) => c.id === id && (k.host || !c.host)), needs = (c?: Command) => c?.args[0] === '<';
  if (!m[2]) { const own = of(m[1].toLowerCase()), c = !moved && own ? own : hint ? of(hint.fill.slice(1).trim()) : own; return !c ? { run: typed } : needs(c) ? { fill: `/${c.id} ` } : { run: '/' + c.id }; }
  const own = of(m[1].toLowerCase()); const go = (h: Hint) => (h.fill.endsWith(' ') ? { fill: h.fill } : { run: h.fill.trim() }); if (moved && hint) return go(hint); if (!m[3]) return !needs(own) ? { run: typed } : hint && !RISKY.has(own!.id) ? go(hint) : { fill: `/${own!.id} ` };
  return hint && !/\s$/.test(text) && !options(text, k).some((h) => h.fill === text) ? go(hint) : { run: typed };
}

/** How a command that is being typed could go on. */
export const suggest = (text: string, k: Known): Hint[] => options(text, k).filter((h) => h.fill !== text);
function options(text: string, k: Known): Hint[] {
  if (text[0] !== '/') return []; const m = /^\/(\S*)(\s+)?(.*)$/.exec(text); if (!m) return []; const word = m[1].toLowerCase();
  if (m[2] === undefined) return COMMANDS.filter((c) => c.id.startsWith(word) && (k.host || !c.host)).map((c) => ({ fill: `/${c.id}${c.args ? ' ' : ''}`, note: c.what }));
  let front = `/${word} `, rest = m[3], list: [string, string][] = []; const people = (all: boolean): [string, string][] => [...k.players.map((n): [string, string] => [n, 'In the city now']), ...(all ? [['all', 'Everyone in the city'] as [string, string]] : [])];
  if (word === 'flash') {
    const q = /^(\S+) (.*)$/.exec(rest); if (!q) list = BOLT; else { const what = q[1].toLowerCase(); front += what + ' '; rest = q[2]; const who = k.players.find((n) => rest.startsWith(n + ' ')); if (what === 'speed' && who) { front += who + ' '; rest = rest.slice(who.length + 1); list = PACES; } else list = what === 'speed' ? [...PACES, ...k.players.map((n): [string, string] => [n + ' ', 'In the city now'])] : what === 'max' ? PACES : what === 'all' ? ALLS : BOLT.some(([n]) => n.trim() === what) && what !== 'list' ? people(false) : []; }
  }
  if (word === 'bulkan') { const q = /^(\S+) (.*)$/.exec(rest); if (!q) list = BOSSES; else { const what = q[1].toLowerCase(); front += what + ' '; rest = q[2]; const p = what === 'ability' && BOSS.powers.find((a) => rest.startsWith(a.id + ' ')); if (p) { front += p.id + ' '; rest = rest.slice(p.id.length + 1); list = ONOFF; } else list = what === 'spawn' ? people(false) : what === 'difficulty' ? Object.entries(BOSS.levels).map(([id, l]) => [id, l.name]) : what === 'ability' ? BOSS.powers.map((a) => [a.id + ' ', a.what]) : what === 'steam' ? ONOFF : what === 'health' ? [['auto', 'By the number of players']] : []; } }
  const number = /^(\d+)\s+(.*)$/.exec(rest); if ((word === 'wanted' || word === 'money') && number) { front += number[1] + ' '; rest = number[2]; list = people(true); }
  else if (word in CHOICES) list = CHOICES[word as keyof typeof CHOICES]; else if (word === 'speed') list = PACES; else if (word === 'jump') list = TIMESFIVE; else if (word === 'wanted') list = STARS; else if (word === 'car') list = k.cars.map((c) => [c.id, c.name]); else if (word === 'go') list = [...people(false), ...k.places.map((n): [string, string] => [n, 'A place'])]; else if (ONE.has(word) || MANY.has(word)) list = people(MANY.has(word));
  const w = plain(rest), starts = list.filter(([n]) => plain(n).startsWith(w)), more = word in CHOICES ? [] : list.filter((q) => !starts.includes(q) && (plain(q[0]).includes(w) || (word === 'car' && plain(q[1]).includes(w)))); return [...starts, ...more].map(([n, note]) => ({ fill: front + n, note }));
}

/** What people call the places that have a name of their own. */
const KINDS: Record<string, Poi['type']> = { pet: 'pets', pets: 'pets', petshop: 'pets', 'pet shop': 'pets', barber: 'salon', salon: 'salon', haircut: 'salon', train: 'station', station: 'station', mrt: 'station', lrt: 'station', event: 'event', events: 'event', plaza: 'event', stage: 'event', basketball: 'court', court: 'court', gun: 'gun', guns: 'gun', weapons: 'gun', clothes: 'clothes', clothing: 'clothes', food: 'food', store: 'store', hospital: 'hospital', police: 'police', hotel: 'hotel', gym: 'gym', atm: 'atm', bank: 'atm', garage: 'garage', workshop: 'garage', cars: 'dealer', dealer: 'dealer', base: 'hq', hq: 'hq', apartment: 'flats', apartments: 'flats', flats: 'flats' };
/** The place someone means: by its whole name, by what kind of place it is, or by a part of its name. The closest one counts. */
export function findPlace(pois: Poi[], what: string, at: { x: number; z: number }): Poi | undefined {
  const w = plain(what); if (!w) return undefined; const kind = Object.hasOwn(KINDS, w) ? KINDS[w] : undefined; for (const ok of [(q: Poi) => plain(q.name) === w, (q: Poi) => q.type === kind, (q: Poi) => plain(q.name).startsWith(w), (q: Poi) => plain(q.name).includes(w)]) { const l = pois.filter(ok); if (l.length) return l.reduce((a, b) => (Math.hypot(b.x - at.x, b.z - at.z) < Math.hypot(a.x - at.x, a.z - at.z) ? b : a)); } return undefined;
}
