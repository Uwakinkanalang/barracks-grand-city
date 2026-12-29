// The pets that can be adopted, and what the city accepts as somebody's pets. The game and the server use the same list.

/** How many one player can look after. */
export const MOST = 6;
/** Every kind: what adopting one costs, how it sounds, how fast it runs, and the colours it comes in. */
export const PETS = {
  aspin: { name: 'Aspin', price: 150, about: 'The dog of every street here. Loyal and clever', voice: 'bark', pitch: 1, run: 8.5, coats: [
    { name: 'Tan', main: '#b9824c', light: '#ead2ac', mark: '#2f2622', second: '#8d5a32', iris: '#6b3d1c', nose: '#1c1817' },
    { name: 'Black and tan', main: '#26211f', light: '#b9783f', mark: '#1a1615', second: '#171413', iris: '#5b3418', nose: '#141112' },
    { name: 'White', main: '#ece3d4', light: '#f8f3ea', mark: '#e7d8c2', second: '#c99a66', iris: '#6b3d1c', nose: '#2a2120' },
    { name: 'Brown', main: '#6f4629', light: '#c9a27a', mark: '#33211a', second: '#4d2f1d', iris: '#7a4a22', nose: '#2a1c18' },
  ] },
  puspin: { name: 'Puspin', price: 120, about: 'Rules the rooftops. Now and then it rules you too', voice: 'meow', pitch: 1, run: 8, coats: [
    { name: 'Grey tabby', main: '#8d8474', light: '#f0ebe0', mark: '#332e29', second: '#8d8474', iris: '#a8b84a', nose: '#b3736a' },
    { name: 'Orange tabby', main: '#d98f45', light: '#f8ead2', mark: '#a85a1e', second: '#d98f45', iris: '#c9992e', nose: '#d48a80' },
    { name: 'Calico', main: '#f3ede2', light: '#fbf8f2', mark: '#f0e4d0', second: '#c9772f', iris: '#8fae4a', nose: '#d48a80' },
    { name: 'Black', main: '#201e20', light: '#2a282a', mark: '#161517', second: '#1c1b1d', iris: '#d8b23a', nose: '#2b2526' },
  ] },
  rabbit: { name: 'Rabbit', price: 300, about: 'Soft, quiet and always chewing on something', voice: 'squeak', pitch: 1, run: 7, coats: [
    { name: 'Brown', main: '#a07c58', light: '#f0e6d6', mark: '#8a6646', second: '#a07c58', iris: '#3a2218', nose: '#c48a80' },
    { name: 'Black and white', main: '#f4f0ea', light: '#fbf9f5', mark: '#2a2728', second: '#f7f3ee', iris: '#2c1a14', nose: '#d09890' },
    { name: 'White', main: '#f2eee8', light: '#fbfaf7', mark: '#ece6de', second: '#f2eee8', iris: '#a83a48', nose: '#e0a49c' },
    { name: 'Grey', main: '#84868a', light: '#e4e3e0', mark: '#6b6d72', second: '#84868a', iris: '#2e2420', nose: '#a87f7c' },
  ] },
  manok: { name: 'Native rooster', price: 450, about: 'Wakes the whole barangay. You are welcome', voice: 'crow', pitch: 1, run: 6, coats: [
    { name: 'Red', main: '#7a2f16', light: '#7a2f16', mark: '#d98a2b', second: '#16302c', iris: '#d8782a', nose: '#c9a24a' },
    { name: 'White', main: '#efe9dc', light: '#efe9dc', mark: '#f7f1e2', second: '#d8d2c4', iris: '#d8782a', nose: '#d9b45a' },
    { name: 'Black', main: '#1b1c20', light: '#1b1c20', mark: '#3a2a1c', second: '#12201f', iris: '#b8562a', nose: '#6a5c3c' },
  ] },
  shihtzu: { name: 'Shih Tzu', price: 1200, about: 'A small dog with a big opinion and better hair than you', voice: 'bark', pitch: 1.5, run: 6, coats: [
    { name: 'Gold and white', main: '#f1e8da', light: '#f8f3ea', mark: '#b9803f', second: '#d8b482', iris: '#4a2a18', nose: '#1c1817' },
    { name: 'Black and white', main: '#eee9e2', light: '#f8f5f0', mark: '#2a2626', second: '#5a5452', iris: '#4a2a18', nose: '#171415' },
    { name: 'Chocolate', main: '#8a5f3f', light: '#c49a72', mark: '#5d3b26', second: '#a87a54', iris: '#6a4422', nose: '#3d2820' },
  ] },
  persian: { name: 'Persian', price: 1800, about: 'Expects a cushion, an electric fan and total silence', voice: 'meow', pitch: 0.85, run: 6.5, coats: [
    { name: 'Cream', main: '#e6cda6', light: '#f6ead6', mark: '#d9ac74', second: '#e6cda6', iris: '#d08a2a', nose: '#d08a80' },
    { name: 'Himalayan', main: '#e9dfcf', light: '#f5efe4', mark: '#5a4437', second: '#e9dfcf', iris: '#4f9bd8', nose: '#4a3530' },
    { name: 'Smoke', main: '#7d8088', light: '#b9bcc2', mark: '#575a62', second: '#7d8088', iris: '#d8962a', nose: '#5a4c4c' },
  ] },
  husky: { name: 'Husky', price: 3500, about: 'Made for snow. Settles for the floor in front of your fridge', voice: 'bark', pitch: 0.72, run: 11, coats: [
    { name: 'Grey', main: '#5d6067', light: '#f1efeb', mark: '#5d6067', second: '#3a3c42', iris: '#7fc4ea', nose: '#1c1a1b' },
    { name: 'Black', main: '#242427', light: '#f4f2ee', mark: '#242427', second: '#18181a', iris: '#7fc4ea', nose: '#151314' },
    { name: 'Red', main: '#a25f36', light: '#f5eee3', mark: '#a25f36', second: '#7d4526', iris: '#8a5a2a', nose: '#5a3428' },
  ] },
  carabao: { name: 'Baby carabao', price: 8000, about: 'Will be stronger than your car one day', voice: 'moo', pitch: 1, run: 7, coats: [
    { name: 'Grey', main: '#6e6a68', light: '#bdb4a8', mark: '#6e6a68', second: '#3b3736', iris: '#2c1a12', nose: '#2c2828' },
    { name: 'Dark', main: '#46413f', light: '#a39a8e', mark: '#46413f', second: '#26211f', iris: '#24150f', nose: '#1c1919' },
    { name: 'White', main: '#d9c3ae', light: '#ecdccb', mark: '#d9c3ae', second: '#c29c84', iris: '#5a3a24', nose: '#c08a7c' },
  ] },
};
/** Names people give when they cannot think of one. */
export const NAMES = ['Bantot', 'Muning', 'Choco', 'Brownie', 'Tisoy', 'Pepper', 'Whitey', 'Kulas', 'Ulap', 'Bituin', 'Putik', 'Munggo', 'Siopao', 'Pandesal', 'Kalabaw Jr', 'Boss'];
const has = (o, k) => !!o && typeof k === 'string' && Object.hasOwn(o, k);
/** A name without anything that cannot be seen. */
export const petName = (v) => (typeof v === 'string' ? v.replace(/[\p{C}\p{Zl}\p{Zp}]/gu, '').replace(/\s+/g, ' ').trim().slice(0, 16).trim() : '');
/** Somebody's pets, rebuilt field by field. Each lives in a home its owner has, or stays with the pet shop. One at a time goes along. */
export function cleanPets(l, homes) {
  const out = [], seen = new Set(); let along = false; for (const p of (Array.isArray(l) ? l : []).slice(0, 40)) {
    if (out.length >= MOST) break; if (!p || typeof p !== 'object' || !has(PETS, p.kind) || typeof p.id !== 'string' || !/^[a-z0-9]{4,12}$/.test(p.id) || seen.has(p.id)) continue; seen.add(p.id); const K = PETS[p.kind], coat = Number.isInteger(p.coat) && p.coat >= 0 && p.coat < K.coats.length ? p.coat : 0, go = p.with === true && !along; if (go) along = true;
    out.push({ id: p.id, kind: p.kind, coat, name: petName(p.name) || K.name, ...(has(homes, p.home) ? { home: p.home } : {}), ...(go ? { with: true } : {}) });
  } return out;
}
