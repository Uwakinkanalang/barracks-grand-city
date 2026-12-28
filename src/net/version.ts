/** The name of the code this page runs, which changes with every version of the game. Empty while developing. */
export const mine = typeof document === 'undefined' ? '' : [...document.scripts].map((s) => /assets\/index-([\w-]+)\.js/.exec(s.src)?.[1]).find(Boolean) || '';
/** Whether this page was opened before the last update. */
export const outdated = (own: string, theirs: unknown) => !!own && typeof theirs === 'string' && !!theirs && own !== theirs;
const TRIED = 'barracks-grand-city/updated';
/** Load the page again to get the new version. When that did not help the last time, it stays as it is. */
export function renew(id: string, force = false) { try { if (!force && sessionStorage.getItem(TRIED) === id) return false; sessionStorage.setItem(TRIED, id); } catch { if (!force) return false; } location.reload(); return true; }
