// BARRACKS: GRAND CITY, online play. Serves the built game and connects its players, all on one port.
//   node server/server.mjs                 only this computer can join
//   node server/server.mjs --lan           people on the same network can join too
//   node server/server.mjs --public        for an internet host that passes visitors on to this program
// Options: --port 5179, --data <folder for the shared world>, --dist <folder with the built game>. A host can set PORT and DATA_DIR instead.
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import crypto from 'node:crypto';
import zlib from 'node:zlib';
import { pipeline } from 'node:stream';
import { fileURLToPath } from 'node:url';
import { WebSocketServer } from 'ws';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const LIFE = JSON.parse(fs.readFileSync(path.join(ROOT, 'src/game/life.json'), 'utf8'));
const HOMES = new Set(LIFE.homes.map((h) => h.id)), BIZ = new Set(Object.keys(LIFE.work).filter((b) => b !== 'freight'));
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.woff': 'font/woff', '.wasm': 'application/wasm', '.webmanifest': 'application/manifest+json', '.bin': 'application/octet-stream', '.png': 'image/png' };
const SQUEEZE = new Set(['.html', '.js', '.css', '.json', '.svg', '.webmanifest', '.bin']);
const MAX_PLAYERS = 32, PER_ADDRESS = 40, MAX_SOCKETS = 160, SIGHT = 350, TICK = 66, ASK_MS = 45000, HEX = /^#[0-9a-f]{6}$/i;
const num = (v, a, b, d = 0) => (typeof v === 'number' && Number.isFinite(v) ? Math.min(b, Math.max(a, v)) : d), int = (v, a, b, d = 0) => Math.round(num(v, a, b, d));
const text = (v, max) => (typeof v === 'string' ? v.replace(/[\p{C}\p{Zl}\p{Zp}]/gu, '').replace(/\s+/g, ' ').trim().slice(0, max) : '');
const word = (v, max = 24) => (typeof v === 'string' && /^[a-z0-9:_-]*$/i.test(v) ? v.slice(0, max) : '');
/** Look up a name a client sent. Plain o[k] would also find things every object has, such as "constructor". */
const own = (o, k) => (o && typeof k === 'string' && Object.hasOwn(o, k) ? o[k] : undefined);
const near = (v) => LIFE.shares.reduce((a, b) => (Math.abs(b - v) < Math.abs(a - v) ? b : a));

// Everything a client says about itself is rebuilt field by field, so nothing unexpected is stored or passed on.
const cleanLook = (l) => ({ gender: l?.gender === 1 ? 1 : 0, skin: HEX.test(l?.skin) ? l.skin : '#a9744f', hair: int(l?.hair, 0, 6, 1), hairColor: HEX.test(l?.hairColor) ? l.hairColor : '#1b1512', outfit: word(l?.outfit) || 'fatigue', accessory: int(l?.accessory, 0, 7) });
const cleanHomes = (o) => { const r = {}; for (const [id, h] of Object.entries(o && typeof o === 'object' ? o : {})) if (HOMES.has(id)) r[id] = { wall: int(h?.wall, 0, 11), accent: int(h?.accent, 0, 11), open: ['all', 'ask', 'none'].includes(h?.open) ? h.open : 'ask' }; return r; };
const cleanBiz = (o) => { const r = {}; for (const [id, b] of Object.entries(o && typeof o === 'object' ? o : {})) if (BIZ.has(id)) r[id] = { level: int(b?.level, 1, 3, 1), hiring: b?.hiring === true, share: near(num(b?.share, 0, 1, 0.5)) }; return r; };
function cleanState(s) {
  if (!Array.isArray(s) || s.length < 13) return null; const v = s[13];
  const o = [num(s[0], -6000, 6000), num(s[1], -200, 500), num(s[2], -6000, 6000), num(s[3], -7, 7), num(s[4], 0, 120), word(s[5], 10) || 'move', word(s[6], 10) || 'fists', s[7] ? 1 : 0, num(s[8], -2, 2), word(s[9], 60), int(s[10], 0, 255), num(s[11], -6000, 6000), num(s[12], -6000, 6000)];
  if (Array.isArray(v)) o.push([word(v[0]) || 'marlowe', HEX.test(v[1]) ? v[1] : '#888888', num(v[2], -1, 1), num(v[3], -1, 1), num(v[4], -1, 1), num(v[5], -1, 1, 1), num(v[6], -120, 120), num(v[7], -1, 1), v[8] ? 1 : 0, v[9] ? 1 : 0, v[10] ? 1 : 0, num(v[11], 0, 1)]);
  return o;
}

/** The part of the world every player shares. Kept in one file, swapped in whole so a crash cannot leave it half written. */
class World {
  constructor(dir) { this.file = dir && path.join(dir, 'world.json'); this.d = { v: 1, next: 1, hour: 9, people: {}, contracts: [], mail: {} }; if (dir) { fs.mkdirSync(dir, { recursive: true }); if (fs.existsSync(this.file)) { try { this.d = { ...this.d, ...JSON.parse(fs.readFileSync(this.file, 'utf8')) }; } catch { fs.copyFileSync(this.file, this.file + '.damaged'); console.error('The saved world could not be read. A copy was kept as world.json.damaged.'); } } } }
  touch() { if (!this.file || this.timer) return; this.timer = setTimeout(() => this.save(), 1200); }
  save() { clearTimeout(this.timer); this.timer = null; if (!this.file) return; fs.writeFileSync(this.file + '.new', JSON.stringify(this.d)); fs.renameSync(this.file + '.new', this.file); }
  person(key) { for (const [id, p] of Object.entries(this.d.people)) if (p.key === key) return id; const id = 'p' + this.d.next++; this.d.people[id] = { key, name: '', look: cleanLook(), homes: {}, biz: {}, seen: Date.now() }; this.trim(); return id; }
  /** Forget the longest-gone visitors once there are very many, except anyone still owed money or employed. */
  trim() { const all = Object.entries(this.d.people); if (all.length <= 400) return; for (const [id] of all.sort((a, b) => a[1].seen - b[1].seen)) { if (Object.keys(this.d.people).length <= 400) return; if (!this.d.mail[id]?.length && !this.d.contracts.some((c) => c.owner === id || c.worker === id)) delete this.d.people[id]; } }
}

export async function startServer({ port = 5179, host = 'localhost', dist = path.join(ROOT, 'dist'), data = path.join(ROOT, 'server/data'), quiet = false, proxied = false } = {}) {
  const world = new World(data), D = world.d, online = new Map(), asks = new Map(); let askId = 1;
  /** Each file is compressed once, the first time someone asks for it. */
  const packed = new Map(), pack = (file, st, br) => { const key = `${br} ${st.mtimeMs} ${file}`; let p = packed.get(key); if (!p) { p = fs.promises.readFile(file).then((b) => new Promise((ok, no) => { const cb = (e, z) => (e ? no(e) : ok(z)); if (br) zlib.brotliCompress(b, { params: { [zlib.constants.BROTLI_PARAM_QUALITY]: 6, [zlib.constants.BROTLI_PARAM_SIZE_HINT]: b.length } }, cb); else zlib.gzip(b, cb); })); packed.set(key, p); p.catch(() => packed.delete(key)); } return p; };
  const root = path.resolve(dist), page = (req, res) => {
    if (req.method !== 'GET' && req.method !== 'HEAD') { res.writeHead(405).end(); return; } let name; try { name = decodeURIComponent(new URL(req.url, 'http://x').pathname); } catch { name = '\0'; } if (name.includes('\0')) { res.writeHead(400).end(); return; }
    if (name === '/status') { res.writeHead(200, { 'content-type': 'application/json', 'cache-control': 'no-store' }).end(JSON.stringify({ game: 'barracks', protocol: LIFE.protocol, players: online.size })); return; }
    const file = path.resolve(root, '.' + (name.endsWith('/') ? name + 'index.html' : name)); if (file !== root && !file.startsWith(root + path.sep)) { res.writeHead(404).end('Not found'); return; }
    fs.stat(file, (e, st) => { if (e || !st.isFile()) { res.writeHead(404).end(fs.existsSync(path.join(root, 'index.html')) ? 'Not found' : 'The game is not built yet. Run: npm run build'); return; } const ext = path.extname(file), takes = String(req.headers['accept-encoding'] || ''), br = /\bbr\b/.test(takes), small = SQUEEZE.has(ext) && st.size > 1000 && (br || /\bgzip\b/.test(takes)), head = { 'content-type': TYPES[ext] || 'application/octet-stream', 'x-content-type-options': 'nosniff', 'cache-control': name.startsWith('/assets/') ? 'public, max-age=31536000, immutable' : 'no-cache', ...(SQUEEZE.has(ext) ? { vary: 'Accept-Encoding' } : {}) };
      if (small) { pack(file, st, br).then((z) => { res.writeHead(200, { ...head, 'content-encoding': br ? 'br' : 'gzip', 'content-length': z.length }); res.end(req.method === 'HEAD' ? undefined : z); }, () => res.writeHead(500).end()); return; }
      res.writeHead(200, { ...head, 'content-length': st.size }); if (req.method === 'HEAD') res.end(); else pipeline(fs.createReadStream(file), res, () => {}); });
  };

  const send = (id, m) => { const c = online.get(id); if (c && c.ws.readyState === 1) c.ws.send(JSON.stringify(m)); }, all = (m, but) => { const s = JSON.stringify(m); for (const [id, c] of online) if (id !== but && c.ws.readyState === 1) c.ws.send(s); };
  const staffOf = (owner, biz) => D.contracts.filter((c) => c.owner === owner && c.biz === biz), seats = (owner, biz) => (D.people[owner]?.biz[biz]?.level || 0) * LIFE.staffPerLevel;
  const pub = (id) => { const p = D.people[id], biz = {}; for (const [b, o] of Object.entries(p.biz)) biz[b] = { ...o, staff: staffOf(id, b).length }; return { id, name: p.name, look: p.look, homes: p.homes, biz, on: online.has(id) }; };
  const show = (id) => all({ t: 'person', p: pub(id) }), papers = (id) => send(id, { t: 'staff', list: D.contracts.filter((c) => c.owner === id || c.worker === id).map((c) => ({ ...c, ownerName: D.people[c.owner]?.name || 'Someone', workerName: D.people[c.worker]?.name || 'Someone' })) });
  const note = (id, s, kind = '') => send(id, { t: 'note', text: s, kind });
  /** Money is held here until the player's game confirms it has it, so nothing earned while away is lost. */
  const pay = (id, amount, kind, why, biz) => { if (amount <= 0 || !D.people[id]) return; const box = (D.mail[id] ||= []), last = box.at(-1); if (!online.has(id) && last && !last.sent && last.kind === kind && last.biz === biz) { last.amount += amount; last.n++; } else { const m = { id: 'm' + D.next++, amount, kind, why, biz, n: 1, sent: online.has(id) }; box.push(m); send(id, { t: 'pay', ...m }); } world.touch(); };
  const endJob = (c) => { D.contracts.splice(D.contracts.indexOf(c), 1); world.touch(); papers(c.owner); papers(c.worker); show(c.owner); };
  const hire = (owner, biz, worker) => { const o = own(D.people, owner), b = own(o?.biz, biz); if (!b || !own(D.people, worker)) return 'That business is gone.'; if (staffOf(owner, biz).some((c) => c.worker === worker)) return 'Already on the team.'; if (staffOf(owner, biz).length >= seats(owner, biz)) return 'That business has no room for more staff.'; D.contracts.push({ owner, biz, worker, share: b.share, jobs: 0, earned: 0, made: 0, last: 0 }); world.touch(); papers(owner); papers(worker); show(owner); note(worker, `You are hired by ${o.name}. Your cut is ${Math.round(b.share * 100)}%.`, 'good'); note(owner, `${D.people[worker].name} joined your staff.`, 'good'); return ''; };
  const ask = (to, from, kind, extra) => { for (const a of asks.values()) if (a.to === to && a.from === from && a.kind === kind) return false; const id = 'a' + askId++; asks.set(id, { id, to, from, kind, ...extra, at: Date.now() }); send(to, { t: 'ask', id, kind, from, name: D.people[from].name, ...extra }); return true; };
  const inside = (id, inst) => { const [k, home, owner] = inst.split(':'); return k !== 'home' || owner === id || online.get(id)?.guest === `${home}:${owner}`; };

  const on = {
    state(c, m) { const s = cleanState(m.s); if (!s) return; if (!inside(c.id, s[9])) s[9] = 'hidden'; c.state = s; c.fresh = true; },
    me(c, m) { const p = D.people[c.id]; if (m.look) p.look = cleanLook(m.look); if (m.homes) { p.homes = cleanHomes(m.homes); for (const [g, q] of online) if (q.guest) { const [h, o] = q.guest.split(':'); if (o === c.id && (!p.homes[h] || p.homes[h].open === 'none')) { q.guest = ''; send(g, { t: 'out', text: `${p.name} asked everyone to leave.` }); } } } if (m.biz) { p.biz = cleanBiz(m.biz); for (const k of D.contracts.filter((q) => q.owner === c.id)) { const b = p.biz[k.biz]; if (!b) { note(k.worker, `${p.name} closed the business.`, 'warn'); endJob(k); } else if (b.share !== k.share) { k.share = b.share; note(k.worker, `${p.name} changed your cut to ${Math.round(b.share * 100)}%.`); papers(k.worker); papers(c.id); } } } world.touch(); show(c.id); },
    chat(c, m) { const s = text(m.text, 120); if (!s || Date.now() - c.said < 700) return; c.said = Date.now(); all({ t: 'chat', from: c.id, name: D.people[c.id].name, text: s }); },
    visit(c, m) { const o = own(D.people, m.owner), h = own(o?.homes, m.home); if (!h || m.owner === c.id) return note(c.id, 'Nobody lives there any more.', 'warn'); const let_ = () => { c.guest = `${m.home}:${m.owner}`; send(c.id, { t: 'visit', owner: m.owner, home: m.home }); }; if (h.open === 'all') { let_(); note(m.owner, `${D.people[c.id].name} is visiting your place.`); } else if (h.open === 'none') note(c.id, `${o.name} is not taking visitors.`, 'warn'); else if (!online.has(m.owner)) note(c.id, `${o.name} is away. Try again when they are online.`, 'warn'); else if (ask(m.owner, c.id, 'visit', { home: m.home })) note(c.id, `You rang the bell. Waiting for ${o.name}.`); },
    left(c) { c.guest = ''; },
    offer(c, m) { const b = own(D.people[c.id].biz, m.biz); if (!b) return; if (!online.has(m.to) || m.to === c.id) return note(c.id, 'They are not online.', 'warn'); if (staffOf(c.id, m.biz).some((k) => k.worker === m.to)) return note(c.id, 'They already work for you.', 'warn'); if (staffOf(c.id, m.biz).length >= seats(c.id, m.biz)) return note(c.id, 'No room for more staff. Expand the business first.', 'warn'); note(c.id, ask(m.to, c.id, 'job', { biz: m.biz, share: b.share }) ? `Offer sent to ${D.people[m.to].name}.` : 'They have not answered your last offer yet.'); },
    apply(c, m) { const o = own(D.people, m.owner), b = own(o?.biz, m.biz); if (!b || m.owner === c.id) return; if (b.hiring) { const e = hire(m.owner, m.biz, c.id); if (e) note(c.id, e, 'warn'); } else if (!online.has(m.owner)) note(c.id, `${o.name} is away and not hiring right now.`, 'warn'); else if (ask(m.owner, c.id, 'apply', { biz: m.biz })) note(c.id, `You asked ${o.name} for a job.`); },
    answer(c, m) { const a = asks.get(m.id); if (!a || a.to !== c.id) return; asks.delete(a.id); const me = D.people[c.id].name; if (!m.yes) return note(a.from, a.kind === 'visit' ? `${me} is not letting anyone in.` : a.kind === 'job' ? `${me} turned down your offer.` : `${me} said no to your job request.`, 'warn'); if (a.kind === 'visit') { const g = online.get(a.from); if (g && D.people[c.id].homes[a.home]) { g.guest = `${a.home}:${c.id}`; send(a.from, { t: 'visit', owner: c.id, home: a.home }); } return; } const e = a.kind === 'job' ? hire(a.from, a.biz, c.id) : hire(c.id, a.biz, a.from); if (e) note(c.id, e, 'warn'); },
    quit(c, m) { const k = D.contracts.find((q) => q.owner === m.owner && q.biz === m.biz && q.worker === c.id); if (k) { note(k.owner, `${D.people[c.id].name} left your staff.`, 'warn'); endJob(k); } },
    fire(c, m) { const k = D.contracts.find((q) => q.owner === c.id && q.biz === m.biz && q.worker === m.worker); if (k) { note(k.worker, `${D.people[c.id].name} let you go.`, 'warn'); endJob(k); } },
    job(c, m) { const k = D.contracts.find((q) => q.owner === m.owner && q.biz === m.biz && q.worker === c.id), w = own(LIFE.work, m.biz), now = Date.now(); if (!k || !w) return note(c.id, 'You no longer work there.', 'warn'); if (now - k.last < w.min * 900) return; k.last = now; const value = Math.round(w.pay * (1 + (D.people[k.owner].biz[k.biz].level - 1) * LIFE.levelBonus)), mine = Math.round(value * k.share); k.jobs++; k.earned += mine; k.made += value - mine; pay(c.id, mine, 'wage', D.people[k.owner].name, k.biz); pay(k.owner, value - mine, 'staff', D.people[c.id].name, k.biz); papers(k.owner); papers(c.id); },
    got(c, m) { const box = D.mail[c.id]; if (!box) return; const i = box.findIndex((q) => q.id === m.id); if (i >= 0) { box.splice(i, 1); if (!box.length) delete D.mail[c.id]; world.touch(); } },
  };

  const wss = new WebSocketServer({ noServer: true, maxPayload: 8192 }), crowd = new Map(); let sockets = 0;
  /** An internet host passes everyone on from its own address and names the visitor in a header. Without one, that header could be made up. */
  const visitor = (req) => (proxied && (req.headers['x-real-ip'] || String(req.headers['x-forwarded-for'] || '').split(',').at(-1).trim())) || req.socket.remoteAddress || '';
  const upgrade = (req, sock, head) => {
    sock.on('error', () => sock.destroy()); // a visitor hanging up here must not take the city down
    let ok = false; try { const u = new URL(req.url, 'http://x'), o = req.headers.origin; if (u.pathname === '/play') { if (!o || o === 'null' || o.startsWith('app:') || o.startsWith('file:')) ok = true; else { const h = new URL(o); ok = h.host === req.headers.host || ['localhost', '127.0.0.1', '[::1]'].includes(h.hostname); } } } catch { /* refused below */ } // only pages from this server or this computer may connect
    if (!ok) { sock.end('HTTP/1.1 403 Forbidden\r\n\r\n'); return; }
    const who = visitor(req), n = crowd.get(who) || 0; if (n >= PER_ADDRESS || sockets >= MAX_SOCKETS) { sock.end('HTTP/1.1 503 Service Unavailable\r\n\r\n'); return; } // room for a whole internet cafe behind one address
    crowd.set(who, n + 1); sockets++; sock.once('close', () => { sockets--; const k = crowd.get(who) - 1; if (k > 0) crowd.set(who, k); else crowd.delete(who); }); wss.handleUpgrade(req, sock, head, (ws) => wss.emit('connection', ws));
  };
  wss.on('connection', (ws) => {
    let c = null, budget = 90, talk = 40; const refill = setInterval(() => { budget = Math.min(90, budget + 45); talk = Math.min(40, talk + 4); }, 500), hello = setTimeout(() => ws.close(4000, 'No greeting'), 8000); ws.alive = true; ws.on('pong', () => { ws.alive = true; }); ws.on('error', () => ws.close());
    ws.on('message', (raw, bin) => {
      if (bin || --budget < 0) { if (budget < -200) ws.close(4008, 'Too many messages'); return; } let m; try { m = JSON.parse(raw.toString()); } catch { return; } if (!m || typeof m !== 'object') return;
      if (!c) {
        if (m.t !== 'hello') return; if (m.v !== LIFE.protocol) return ws.close(4001, 'This game is a different version. Refresh the page.'); const name = text(m.name, 16); if (name.length < 2) return ws.close(4002, 'Pick a name with at least 2 letters.'); if (typeof m.token !== 'string' || m.token.length < 16 || m.token.length > 80) return ws.close(4002, 'Could not identify this player.');
        const id = world.person(crypto.createHash('sha256').update(m.token).digest('hex')), old = online.get(id); if (!old && online.size >= MAX_PLAYERS) return ws.close(4003, 'This city is full.'); if (Object.entries(D.people).some(([q, p]) => q !== id && online.has(q) && p.name.toLowerCase() === name.toLowerCase())) return ws.close(4002, 'Someone online already uses that name.'); if (old) { old.ws.close(4004, 'You joined from another window.'); online.delete(id); }
        clearTimeout(hello); const p = D.people[id]; p.name = name; p.seen = Date.now(); c = { id, ws, state: null, fresh: false, due: false, said: 0, guest: '' }; online.set(id, c); p.look = cleanLook(m.look); p.homes = cleanHomes(m.homes); p.biz = cleanBiz(m.biz); world.touch();
        send(id, { t: 'welcome', you: id, hour: D.hour, people: Object.keys(D.people).filter((q) => q !== id).map(pub), states: [...online].filter(([q, k]) => q !== id && k.state).map(([q, k]) => [q, k.state]) }); show(id); papers(id); for (const k of D.contracts.filter((q) => q.owner === id && !p.biz[q.biz])) endJob(k); for (const b of D.mail[id] || []) { b.sent = true; send(id, { t: 'pay', ...b }); } if (!quiet) console.log(`${online.size} online`); return;
      }
      if (m.t !== 'state' && --talk < 0) return; // everything but movement is passed on to everyone, so it is counted more strictly
      const f = own(on, m.t); if (f) try { f(c, m); } catch (e) { console.error(`A "${m.t}" message failed:`, e); }
    });
    ws.on('close', () => { clearInterval(refill); clearTimeout(hello); if (!c || online.get(c.id) !== c) return; online.delete(c.id); D.people[c.id].seen = Date.now(); for (const [k, a] of asks) if (a.to === c.id || a.from === c.id) asks.delete(k); show(c.id); world.touch(); if (!quiet) console.log(`${online.size} online`); });
  });

  /** Players out of sight only need a dot on the map, so they are sent once a second. That is most of the traffic in a busy city. */
  const sees = (a, b) => !a.state || Math.hypot(a.state[0] - b.state[0], a.state[2] - b.state[2]) < SIGHT;
  let beat = 0, turn = 0, last = Date.now(); const loop = setInterval(() => {
    const now = Date.now(), map = ++turn % 15 === 0; for (const [, c] of online) if (c.fresh) c.due = true; const moved = [...online].filter(([, c]) => (map ? c.due : c.fresh)); D.hour = (D.hour + (now - last) / 60000) % 24; last = now; // an in-game hour passes every minute
    if (moved.length) { for (const [id, c] of online) { const s = moved.filter(([q, k]) => q !== id && (map || sees(c, k))).map(([q, k]) => [q, k.state]); if (s.length && c.ws.readyState === 1 && c.ws.bufferedAmount < 262144) c.ws.send(JSON.stringify({ t: 's', s })); } for (const [, c] of moved) { c.fresh = false; if (map) c.due = false; } }
    if (now - beat > 10000) { beat = now; all({ t: 'clock', hour: D.hour }); for (const [k, a] of asks) if (now - a.at > ASK_MS) { asks.delete(k); send(a.to, { t: 'unask', id: k }); note(a.from, `${D.people[a.to]?.name || 'They'} did not answer.`, 'warn'); } for (const [, c] of online) { if (!c.ws.alive) { c.ws.terminate(); continue; } c.ws.alive = false; c.ws.ping(); } if (online.size) world.touch(); }
  }, TICK);

  const hosts = host === 'localhost' ? ['127.0.0.1', '::1'] : [host], servers = [];
  for (const h of hosts) { const s = http.createServer(page); s.on('upgrade', upgrade); await new Promise((ok, no) => { s.once('error', (e) => (h === '::1' && e.code !== 'EADDRINUSE' ? ok() : no(e))); s.listen(servers[0]?.address().port ?? port, h, ok); }); if (s.listening) servers.push(s); }
  return { port: servers[0].address().port, world, async stop() { clearInterval(loop); for (const [, c] of online) c.ws.close(1001, 'The server is closing.'); for (const w of wss.clients) w.terminate(); world.save(); await Promise.all(servers.map((s) => new Promise((r) => { s.close(r); s.closeAllConnections(); }))); } };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const arg = (n) => { const i = process.argv.indexOf('--' + n); return i > 0 ? process.argv[i + 1] : undefined; }, lan = process.argv.includes('--lan'), pub = process.argv.includes('--public'), data = arg('data') || process.env.DATA_DIR, port = Number(arg('port') || process.env.PORT || 5179);
  try {
    const s = await startServer({ port, host: lan || pub ? '0.0.0.0' : 'localhost', proxied: pub, ...(data ? { data: path.resolve(data) } : {}), ...(arg('dist') ? { dist: path.resolve(arg('dist')) } : {}) });
    console.log(`Barracks: Grand City is running.\n  On this computer: http://localhost:${s.port}`); if (pub) console.log('  Open to everyone this host lets through.'); else if (lan) { for (const l of Object.values(os.networkInterfaces())) for (const a of l || []) if (a.family === 'IPv4' && !a.internal) console.log(`  For friends on your network: http://${a.address}:${s.port}`); } else console.log('  Only this computer can join. Add --lan to let people on your network in.');
    const bye = async () => { await s.stop(); process.exit(0); }; process.on('SIGINT', bye); process.on('SIGTERM', bye);
  } catch (e) { console.error(e.code === 'EADDRINUSE' ? `Port ${port} is already in use. Close the other program or add --port 5190.` : e); process.exit(1); }
}
