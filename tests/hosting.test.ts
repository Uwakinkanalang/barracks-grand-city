// @ts-nocheck: the project has no Node type definitions, and only this test needs them.
import { spawn, type ChildProcess } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import zlib from 'node:zlib';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import WebSocket from 'ws';

// These run the server as its own program, the way an internet host does, so a crash is a crash.
const ROOT = path.join(__dirname, '..'), wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
let proc: ChildProcess, port = 0, dir = '', out = '', gone = false;
const freePort = () => new Promise<number>((r) => { const s = net.createServer(); s.listen(0, '127.0.0.1', () => { const p = (s.address() as net.AddressInfo).port; s.close(() => r(p)); }); });
const status = async () => (await fetch(`http://127.0.0.1:${port}/status`)).json();
const raw = (p: string, headers: Record<string, string> = {}) => new Promise<{ code: number; headers: http.IncomingHttpHeaders; body: Buffer }>((r) => { const q = http.get({ host: '127.0.0.1', port, path: p, headers }, (s) => { const b: Buffer[] = []; s.on('data', (d) => b.push(d)); s.on('end', () => r({ code: s.statusCode!, headers: s.headers, body: Buffer.concat(b) })); }); q.on('error', () => r({ code: 0, headers: {}, body: Buffer.alloc(0) })); });
beforeEach(async () => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'barracks-host-')); fs.mkdirSync(path.join(dir, 'dist/assets'), { recursive: true }); fs.writeFileSync(path.join(dir, 'dist/index.html'), '<title>ok</title>'); fs.writeFileSync(path.join(dir, 'dist/assets/big.js'), 'const a = 1;\n'.repeat(20000));
  port = await freePort(); out = ''; gone = false; proc = spawn(process.execPath, ['server/server.mjs', '--public', '--dist', path.join(dir, 'dist')], { cwd: ROOT, env: { ...process.env, PORT: String(port), DATA_DIR: path.join(dir, 'world') } }); proc.stdout!.on('data', (d) => { out += d; }); proc.stderr!.on('data', (d) => { out += d; }); proc.on('exit', () => { gone = true; });
  for (let i = 0; i < 200 && !out.includes('running') && !gone; i++) await wait(20);
});
afterEach(async () => { if (!gone) { proc.kill(); while (!gone) await wait(10); } fs.rmSync(dir, { recursive: true, force: true }); });

interface P { ws: WebSocket; id: string; log: any[]; closed: number; send(m: object): void; count(t: string): number }
/** A player whose visitor address is what the host's front door would report. */
const join = async (name: string, ip = '203.0.113.5'): Promise<P> => { const ws = new WebSocket(`ws://127.0.0.1:${port}/play`, { headers: { 'x-real-ip': ip } }), p: P = { ws, id: '', log: [], closed: 0, send: (m) => ws.send(JSON.stringify(m)), count: (t) => p.log.filter((m) => m.t === t).length }; ws.on('message', (d) => p.log.push(JSON.parse(String(d)))); ws.on('close', (c) => { p.closed = c || 1; }); ws.on('error', () => { p.closed ||= 1; }); ws.on('open', () => p.send({ t: 'hello', v: 1, name, token: name.toLowerCase().padEnd(20, '-') })); for (let i = 0; i < 200 && !p.id && !p.closed; i++) { p.id = p.log.find((m) => m.t === 'welcome')?.you || ''; await wait(10); } return p; };
const at = (x: number, z: number) => [x, 0.15, z, 1.2, 3, 'move', 'fists', 0, 0, '', 0, x, z];

describe('on the open internet', () => {
  it('keeps running when asked for an impossible file name', async () => { expect((await raw('/%00')).code).toBe(400); expect((await status()).game).toBe('barracks'); });
  it('keeps running when a player names someone who cannot exist', async () => {
    const a = await join('Asha'); for (const who of ['__proto__', 'constructor', 'toString']) for (const t of ['visit', 'apply', 'offer', 'job', 'quit', 'fire']) a.send({ t, owner: who, to: who, worker: who, home: who, biz: who }); await wait(300); expect(gone, out).toBe(false); expect((await status()).players).toBe(1);
  });
  it('keeps running when a refused visitor hangs up at once', async () => {
    for (let i = 0; i < 40; i++) await new Promise<void>((r) => { const s = net.connect(port, '127.0.0.1', () => { s.write('GET /play HTTP/1.1\r\nHost: x\r\nConnection: Upgrade\r\nUpgrade: websocket\r\nSec-WebSocket-Version: 13\r\nSec-WebSocket-Key: dGhlIHNhbXBsZSBub25jZQ==\r\nOrigin: https://evil.example\r\n\r\n' + 'x'.repeat(5000)); setTimeout(() => { s.resetAndDestroy(); r(); }, i % 4); }); s.on('error', () => r()); }); await wait(200); expect(gone, out).toBe(false); expect((await status()).game).toBe('barracks');
  });
  it('lets a whole internet cafe in from one address, but not an endless crowd', async () => {
    const all = await Promise.all(Array.from({ length: 32 }, (_, i) => join('Seat ' + (i + 1)))); expect(all.filter((p) => p.id).length).toBe(32); const idle = await Promise.all(Array.from({ length: 30 }, () => new Promise<boolean>((r) => { const w = new WebSocket(`ws://127.0.0.1:${port}/play`, { headers: { 'x-real-ip': '203.0.113.5' } }); w.on('open', () => r(true)); w.on('error', () => r(false)); }))); expect(idle.filter(Boolean).length).toBeLessThan(20);
    expect(await new Promise((r) => { const w = new WebSocket(`ws://127.0.0.1:${port}/play`, { headers: { 'x-real-ip': '198.51.100.7' } }); w.on('open', () => r('in')); w.on('error', () => r('refused')); })).toBe('in');
  });
  it('does not let one player flood everyone else', async () => { const a = await join('Asha'), b = await join('Bruno'); await wait(50); b.log.length = 0; for (let i = 0; i < 250; i++) a.send({ t: 'me', homes: {} }); await wait(500); expect(b.count('person')).toBeGreaterThan(0); expect(b.count('person')).toBeLessThan(80); expect(a.closed).toBe(0); });
  it('sends every step of players nearby and only the whereabouts of those far away', async () => {
    const a = await join('Asha'), near = await join('Nina'), far = await join('Faro'); a.send({ t: 'state', s: at(0, 0) }); await wait(100); a.log.length = 0; for (let i = 0; i < 32; i++) { near.send({ t: 'state', s: at(20 + i * 0.1, 0) }); far.send({ t: 'state', s: at(-900 + i * 0.1, 0) }); await wait(75); }
    const got = (id: string) => a.log.filter((m) => m.t === 's' && m.s.some((q: any) => q[0] === id)).length; expect(got(near.id)).toBeGreaterThan(20); expect(got(far.id)).toBeGreaterThanOrEqual(1); expect(got(far.id)).toBeLessThan(6);
  });
  it('sends the game compressed to browsers that can read it', async () => { const plain = await raw('/assets/big.js'), br = await raw('/assets/big.js', { 'accept-encoding': 'gzip, deflate, br' }), gz = await raw('/assets/big.js', { 'accept-encoding': 'gzip' }); expect(plain.headers['content-encoding']).toBeUndefined(); expect(br.headers['content-encoding']).toBe('br'); expect(br.headers.vary).toMatch(/accept-encoding/i); expect(br.body.length).toBeLessThan(plain.body.length / 10); expect(zlib.brotliDecompressSync(br.body).equals(plain.body)).toBe(true); expect(zlib.gunzipSync(gz.body).equals(plain.body)).toBe(true); });
  it('keeps the shared world where the host says to', async () => { await join('Asha'); await wait(1500); expect(fs.existsSync(path.join(dir, 'world/world.json'))).toBe(true); });
});
