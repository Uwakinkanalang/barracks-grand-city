import { account, profile, settings, type Appearance } from '../core/store';
import { partAt } from '../game/mirror';
import type { Game } from '../game/game';
import { ACC_NAMES, hasAccessory, HAIR_COLORS, HAIR_NAMES, accessorize, dress, star, wardrobeOf } from '../render/characters';
import { BODY, EYE_COLORS, SLIDERS, buildOf, plain } from '../render/faces';
import { FIGURE, GROUPS, TONES, chance, type Part, type Tab } from './parts';

const h = (html: string) => { const t = document.createElement('template'); t.innerHTML = html.trim(); return t.content.firstElementChild as HTMLElement; };
const TABS: [Tab, string][] = [['body', 'Body'], ['face', 'Face'], ['hair', 'Hair'], ['clothes', 'Clothes']], WORD: Record<Tab, string> = { body: 'Random body', face: 'Random face', hair: 'Random hair', clothes: 'Random outfit' };

/** The screen where a player makes their character: body, face, hair and clothes, with the person next to it all the time. */
export function creator(g: Game, go: () => void, back: () => void) {
  const e = h('<div class="screen fit studio"><div class="panel side cut"><header><h2>Who are you?</h2><p>Drag the view to turn your character. Tap a part of the face to shape it.</p><div class="tabs" role="tablist"></div></header><div class="body"></div><footer><span class="msg" role="status"></span><button class="btn cut" data-go>Hit the streets</button><button class="btn alt cut" data-back>Back</button></footer></div></div>'), body = e.querySelector<HTMLElement>('.body')!, msg = e.querySelector<HTMLElement>('.msg')!, look = () => profile.getState().look;
  let tab: Tab = 'body', part: Part | 'faces' = 'faces', undo: Appearance | null = null, name = settings.getState().name; const shots: HTMLCanvasElement[] = []; let shown = '';
  /** Change something about them. The picture follows at once, the list only when something else has to be marked. */
  const set = (k: Partial<Appearance>, again = true) => { profile.setState((s) => ({ look: { ...s.look, ...k } })); g.mirror.changed(); if (again) { undo = null; g.audio.ui('move'); draw(); } };
  const open = (t: Tab, p: Part | 'faces' = 'faces') => { const same = t === tab; tab = t; part = p; if (!same) undo = null; if (!same) g.mirror.look(t === 'face' ? 'face' : t === 'hair' ? 'head' : 'whole'); g.audio.ui('move'); draw(true); };
  const title = (t: string) => body.append(h(`<h3>${t}</h3>`));
  const pick = (t: string, list: [string, boolean, () => void][]) => { const d = h('<div class="pick"></div>'); for (const [n, on, f] of list) { const b = h(`<button class="${on ? 'on' : ''}" aria-pressed="${on}"></button>`); b.textContent = n; b.onclick = f; d.append(b); } if (t) title(t); body.append(d); };
  const colors = (t: string, list: string[], cur: string | undefined, f: (c: string) => void) => { const d = h('<div class="sw2"></div>'); list.forEach((c, i) => { const b = h(`<button aria-label="${t} ${i + 1}" aria-pressed="${c === cur}" class="${c === cur ? 'on' : ''}" style="background:${c}"></button>`); b.onclick = () => f(c); d.append(b); }); title(t); body.append(d); };
  const dials = (list: [string, string][], read: (id: string) => number, write: (id: string, v: number) => void, reset: () => void) => {
    const d = h('<div class="dials"></div>'), none = h('<button class="btn alt small cut">Reset these</button>') as HTMLButtonElement, fresh = () => { none.disabled = list.every(([id]) => !read(id)); };
    for (const [id, n] of list) { const l = h(`<label><span>${n}</span><input type="range" min="-100" max="100" step="1" value="${read(id)}"></label>`), i = l.querySelector('input')!; i.oninput = () => { write(id, Math.abs(+i.value) < 4 ? 0 : +i.value); undo = null; fresh(); }; d.append(l); } none.onclick = reset; fresh(); body.append(d); return none;
  };
  const face = () => { const f = look().face; return f?.length ? [...f] : [0, ...SLIDERS.map(() => 0)]; }, shape = (f: number[], again: boolean) => set({ face: plain(f) ? undefined : f }, again), figure = (b: number[], again: boolean) => set({ body: plain(b) ? undefined : b }, again);
  /** Small pictures of the ready-made faces. They are taken anew when the skin or the hair changes. */
  const faces = () => {
    const L = look(), key = [L.gender, L.skin, L.hair, L.hairColor, L.eyes, L.outfit].join(), d = h('<div class="faces"></div>'), now = face()[0];
    if (key !== shown) { shown = key; shots.length = 0; g.mirror.portraits((i, c) => { shots[i] = c; body.querySelectorAll('.faces button')[i]?.replaceChildren(c); }); }
    for (let i = 0; i <= 9; i++) { const b = h(`<button aria-label="${i ? `Face ${i}` : 'Plain face'}" aria-pressed="${i === now}" class="${i === now ? 'on' : ''}"></button>`); if (shots[i]) b.append(shots[i]); b.onclick = () => { const f = face(); f[0] = i; shape(f, true); }; d.append(b); } title('Start from a face'); body.append(d);
  };
  const draw = (top = false) => {
    const L = look(), sc = body.scrollTop, had = (document.activeElement as HTMLElement | null)?.closest('.body') ? [...body.querySelectorAll('button,input')].indexOf(document.activeElement!) : -1; let none: HTMLElement | null = null; body.replaceChildren(); e.querySelectorAll('.tabs button').forEach((b, i) => { const on = TABS[i][0] === tab; b.classList.toggle('on', on); b.setAttribute('aria-selected', String(on)); });
    const own = !!L.sign && star.mine, which = () => { if (star.mine) pick('Face and hair', [['Your own', own, () => set({ sign: true })], ['One you make here', !own, () => set({ sign: false })]]); };
    if (own && (tab === 'face' || tab === 'hair')) which(); else if (tab === 'body') {
      if (account.named) { const n = h('<p class="named">Other players see <b></b>, your name in the Barracks server.</p>'); n.querySelector('b')!.textContent = account.name; body.append(n); } else { const l = h('<label class="join">Name other players see<input maxlength="16" autocomplete="off" spellcheck="false"></label>'), i = l.querySelector('input')!; i.value = name; i.oninput = () => { name = i.value; msg.textContent = ''; }; i.onkeydown = (q) => { if (q.key === 'Enter') { q.preventDefault(); done(); } }; body.append(l); }
      which(); if (!own) pick('Body', [['Masculine', L.gender === 0, () => set({ gender: 0 })], ['Feminine', L.gender === 1, () => set({ gender: 1 })]]); if (!own) colors('Skin', TONES, L.skin, (c) => set({ skin: c })); title('Shape');
      none = dials(FIGURE, (id) => buildOf(look().body)[BODY.indexOf(id as never)], (id, v) => { const b = buildOf(look().body); b[BODY.indexOf(id as never)] = v; figure(b, false); }, () => set({ body: undefined }));
    } else if (tab === 'face') {
      which(); pick('', [['Faces', part === 'faces', () => open('face')], ...GROUPS.map((q): [string, boolean, () => void] => [q.name, part === q.id, () => open('face', q.id)])]); const q = GROUPS.find((x) => x.id === part);
      if (!q) faces(); else { title(q.name); none = dials(q.dials, (id) => face()[1 + SLIDERS.indexOf(id as never)], (id, v) => { const f = face(); f[1 + SLIDERS.indexOf(id as never)] = v; shape(f, false); }, () => { const f = face(); for (const [id] of q.dials) f[1 + SLIDERS.indexOf(id)] = 0; shape(f, true); }); } if (!q || q.id === 'eyes') colors('Eye color', EYE_COLORS, L.eyes, (c) => set({ eyes: c }));
    } else if (tab === 'hair') { which(); pick('Hair', HAIR_NAMES.map((n, i) => [n, L.hair === i, () => set({ hair: i })])); colors('Hair color', HAIR_COLORS, L.hairColor, (c) => set({ hairColor: c })); }
    else { pick('Outfit', wardrobeOf(profile.getState()).map((o) => [o.name, L.outfit === o.id, () => set(dress(L, o.id))])); pick('Accessories', ACC_NAMES.flatMap((n, i) => (hasAccessory(profile.getState(), i) ? [[n, !!(L.accessory & (1 << i)), () => set({ accessory: accessorize(L.accessory, i) })] as [string, boolean, () => void]] : []))); }
    const more = h('<div class="more"></div>'), dice = h(`<button class="btn alt small cut">${WORD[tab]}</button>`); dice.onclick = () => { const was = look(); set(chance(tab, was, wardrobeOf(profile.getState()).map((o) => o.id)), true); undo = was; draw(); }; if (!own || tab === 'clothes') more.append(dice); if (undo) { const b = h('<button class="btn alt small cut">Undo</button>'), was = undo; b.onclick = () => { profile.setState({ look: was }); set({}); }; more.append(b); } if (none) more.append(none); body.append(more);
    body.scrollTop = top ? 0 : sc; if (had >= 0) body.querySelectorAll<HTMLElement>('button,input')[had]?.focus({ preventScroll: true });
  };
  for (const [id, n] of TABS) { const b = h(`<button role="tab">${n}</button>`); b.onclick = () => open(id); e.querySelector('.tabs')!.append(b); }
  const done = () => { const n = account.named ? account.name : name.trim(); if (!account.named && n.length < 2) { open('body'); msg.textContent = 'Pick a name with at least 2 letters.'; body.querySelector<HTMLElement>('input[maxlength]')?.focus(); return; } settings.setState({ name: n }); g.audio.start(); go(); };
  e.querySelector<HTMLElement>('[data-go]')!.onclick = done; e.querySelector<HTMLElement>('[data-back]')!.onclick = back;
  // Dragging turns them; a tap on the face opens the sliders for that part.
  let drag = false, far = 0; e.onpointerdown = (x) => { drag = x.target === e; far = 0; if (drag) e.setPointerCapture(x.pointerId); }; e.onpointermove = (x) => { if (!drag) return; far += Math.abs(x.movementX) + Math.abs(x.movementY); if (far > 5) g.creatorYaw += x.movementX * 0.01; }; e.onpointercancel = () => { drag = false; };
  e.onpointerup = (x) => { if (!drag) return; drag = false; if (far > 5) return; const whole = g.mirror.view === 'whole', p = partAt(g, x.clientX, x.clientY, whole ? 0.1 : 0.034); if (p) open('face', whole ? 'faces' : p); };
  draw(); if (!g.input.touch.on) (body.querySelector<HTMLElement>('input[maxlength]') || e.querySelector<HTMLElement>('[data-go]'))!.dataset.focus = ''; return e;
}
