// Groceries, recipes and how much fits in a fridge. The game and the server use the same list.

/** What the store sells: `n` portions in a pack, `hp` when it can be eaten as it is, and `pep` for the stamina it gives back. */
export const FOODS = {
  eggs: { name: 'Eggs', price: 10, n: 5 },
  bread: { name: 'Sliced bread', price: 8, n: 5, hp: 8 },
  ricebag: { name: 'Rice', price: 12, n: 5 },
  chicken: { name: 'Chicken legs', price: 14, n: 2 },
  beef: { name: 'Beef', price: 18, n: 2 },
  fish: { name: 'Milkfish', price: 16, n: 1 },
  noodlepack: { name: 'Noodles', price: 8, n: 2 },
  greens: { name: 'Cabbage and carrots', price: 9, n: 4 },
  apples: { name: 'Apples', price: 7, n: 4, hp: 12 },
  milk: { name: 'Milk', price: 7, n: 3, hp: 12, drink: true },
  cola: { name: 'Volta Cola', price: 6, n: 1, hp: 15, pep: 100, drink: true },
};
/** What can be cooked: portions it `uses`, health it gives, and which model lies in the pan meanwhile. */
export const DISHES = {
  eggtoast: { name: 'Egg toast', hp: 40, uses: { eggs: 2, bread: 2 }, pan: 'panegg' },
  sinangag: { name: 'Garlic fried rice', hp: 35, uses: { ricebag: 1, greens: 1 }, pan: 'panrice' },
  pancit: { name: 'Pancit', hp: 60, uses: { noodlepack: 1, greens: 1 }, pan: 'pannoodles' },
  adobo: { name: 'Chicken adobo', hp: 80, uses: { chicken: 1, ricebag: 1 }, pan: 'panchicken' },
  bangus: { name: 'Fried bangus', hp: 90, uses: { fish: 1, ricebag: 1, greens: 1 }, pan: 'panfish' },
  tapsilog: { name: 'Tapsilog', hp: 100, uses: { beef: 1, ricebag: 1, eggs: 1 }, pan: 'panbeef' },
};
/** Places in a fridge, and in a bag. */
export const ROOM = 12;
const has = (o, k) => Object.hasOwn(o, k), known = (k) => has(FOODS, k) || has(DISHES, k), per = (k) => (has(FOODS, k) ? FOODS[k].n : 1);
export const nameOf = (k) => (has(FOODS, k) ? FOODS[k] : DISHES[k])?.name || '';
/** One entry for each place that is taken: an opened pack needs as much room as a full one. */
export const packs = (s) => Object.keys(s).flatMap((k) => Array(Math.ceil(s[k] / per(k))).fill(k));
/** How many of `n` portions still fit. */
export const fits = (s, k, n) => Math.max(0, Math.min(n, (ROOM - packs(s).length) * per(k) + (Math.ceil((s[k] || 0) / per(k)) * per(k) - (s[k] || 0))));
export const add = (s, k, n) => ({ ...s, [k]: (s[k] || 0) + n });
export const take = (s, k, n) => { const { [k]: v = 0, ...rest } = s; return v > n ? { ...s, [k]: v - n } : rest; };
/** What is still needed for a dish, counting everything that is at hand. */
export const lacking = (d, ...all) => Object.fromEntries(Object.entries(DISHES[d].uses).map(([k, n]) => [k, n - all.reduce((a, s) => a + (s[k] || 0), 0)]).filter(([, n]) => n > 0));
/** Take what a dish needs, from the first place while it lasts. Nothing happens if something is missing. */
export function use(d, a, b) {
  if (Object.keys(lacking(d, a, b)).length) return null;
  for (const [k, n] of Object.entries(DISHES[d].uses)) { const m = Math.min(n, a[k] || 0); if (m) a = take(a, k, m); if (n > m) b = take(b, k, n - m); } return [a, b];
}
/** No more of anything than `b` has. */
export const least = (a, b) => Object.fromEntries(Object.entries(b).map(([k, n]) => [k, Math.min(n, a[k] || 0)]).filter(([, n]) => n > 0));
/** Take some food out of a fridge and then put some in: what is there, and what fits. With `all` it is everything or nothing at all. */
export function swap(f, out, put = {}, all = false) {
  const took = least(f, out), kept = {}; if (all && Object.keys(out).some((k) => (took[k] || 0) < out[k])) return { fridge: f, took: {}, kept }; let fridge = f;
  for (const [k, n] of Object.entries(took)) fridge = take(fridge, k, n); for (const [k, n] of Object.entries(put)) { const m = fits(fridge, k, n); if (m > 0) { fridge = add(fridge, k, m); kept[k] = m; } } return { fridge, took, kept };
}
/** Food as someone's game describes it, with anything unreal left out. */
export function stock(o) {
  let r = {}; if (!o || typeof o !== 'object') return r;
  for (const k of Object.keys(o).slice(0, 60)) if (known(k) && typeof o[k] === 'number' && Number.isFinite(o[k])) { const n = fits(r, k, Math.round(o[k])); if (n > 0) r = add(r, k, n); } return r;
}
