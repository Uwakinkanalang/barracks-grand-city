import { account, newProfile, profile, settings } from '../core/store';
import { comesAs, star } from '../render/characters';

/** Ask the city this page came from whether it keeps accounts, and who is logged in here. Without an answer the game works without one. */
export async function whoAmI(): Promise<void> {
  if (typeof location === 'undefined' || !/^https?:$/.test(location.protocol)) return;
  try {
    const q = await (await fetch('/api/me', { signal: AbortSignal.timeout(6000) })).json(); if (typeof q?.login !== 'boolean') return; star.mine = q.star === true;
    Object.assign(account, { on: q.login, in: q.login && q.in === true, bcash: q.bcash === true, name: q.name || '', named: q.named === true, started: q.started === true }); if (!account.on) return;
    settings.setState({ server: '', ...(account.in ? { name: account.name } : {}) }); if (account.in) profile.setState({ ...newProfile(), ...(q.look ? { look: q.look } : {}), started: account.started }, true); if (account.in) profile.setState((s) => ({ look: comesAs(s.look, star.mine, true) }));
  } catch { /* an older city, or no server at all */ }
}
/** What the address asks for: other sites send their players straight through with ?login=discord. True when the page is about to leave. */
export function arriving(): boolean {
  const u = new URL(location.href), how = u.searchParams.get('login'); if (!how) return false; u.searchParams.delete('login'); history.replaceState(null, '', u.pathname + u.search + u.hash);
  if (how === 'failed') account.failed = account.on; if (how !== 'discord' || !account.on || account.in) return false; login(); return true;
}
export function login() { location.assign('/auth/discord'); }
export async function logout() { await fetch('/api/out', { method: 'POST' }).catch(() => null); location.reload(); }
