import './game/hotdogStall';
import '@fontsource/big-shoulders-stencil-display/800';
import '@fontsource/big-shoulders-stencil-display/700';
import '@fontsource/barlow-condensed/500.css';
import '@fontsource/barlow-condensed/600.css';
import '@fontsource/barlow-condensed/700.css';
import './ui/style.css';
import { Game } from './game/game';
import { arriving, whoAmI } from './net/account';
import { RAPIER } from './game/physics';
import { heroesAt, loadPeople, loadSkin, loadWardrobe, signatureAt } from './render/people';
import signatureUrl from './assets/signature.bin?url';
import signatureSkinUrl from './assets/signature-skin.webp';
import heroesUrl from './assets/heroes.bin?url';
import peopleUrl from './assets/people.bin?url';
import wardrobeUrl from './assets/wardrobe.bin?url';
import { loadCars } from './render/vehicles';
import carsUrl from './assets/cars.bin?url';
import jeepsUrl from './assets/jeeps.bin?url';
import { loadProps } from './world/props';
import propsUrl from './assets/props.bin?url';
import { loadKitchen } from './world/ware';
import kitchenUrl from './assets/kitchen.bin?url';
import reliefUrl from './assets/skin-relief.webp';
import toneUrl from './assets/skin-tone.webp';
import { loadGround, loadWalls } from './render/walls';
import groundUrl from './assets/ground.webp';
import groundSmallUrl from './assets/ground-small.webp';
import groundReliefUrl from './assets/ground-relief.webp';
import wallsUrl from './assets/walls.webp';
import wallsSmallUrl from './assets/walls-small.webp';
import wallsReliefUrl from './assets/walls-relief.webp';
import wallsGlassUrl from './assets/walls-glass.png';
import { loadFaces } from './render/faces';
import facesUrl from './assets/faces.bin?url';

const boot = document.getElementById('boot')!, bar = boot.querySelector<HTMLElement>('.bar i')!, msg = document.getElementById('bootmsg')!;
const step = async (n: number, t: string) => { bar.style.transform = `scaleX(${n})`; msg.textContent = t; await new Promise((r) => setTimeout(r, 30)); };
/** The costumes follow once the game is running. If the connection drops, it tries again. */
const costumes = (left = 6) => { void loadWardrobe(wardrobeUrl).catch(() => { if (left) setTimeout(() => costumes(left - 1), 10000); }); };
heroesAt(heroesUrl); signatureAt(signatureUrl, signatureSkinUrl);
/** Phones and tablets get smaller pictures. */
const small = matchMedia('(pointer: coarse)').matches;
async function start() {
  await step(0.1, 'Waking up the physics'); await Promise.all([RAPIER.init(), whoAmI()]); if (arriving()) return void (msg.textContent = 'Going to Discord to log in'); await step(0.25, 'Painting the signs'); await Promise.all([loadPeople(peopleUrl), loadCars(carsUrl, jeepsUrl), loadProps(propsUrl), loadKitchen(kitchenUrl), loadFaces(facesUrl), loadSkin(reliefUrl, toneUrl), loadWalls(small ? wallsSmallUrl : wallsUrl, wallsReliefUrl, wallsGlassUrl), loadGround(small ? groundSmallUrl : groundUrl, groundReliefUrl), ...['800 40px "Big Shoulders Stencil Display"', '600 40px "Barlow Condensed"', '700 40px "Barlow Condensed"'].map((f) => document.fonts.load(f).catch(() => null))]);
  await step(0.4, 'Raising the skyline'); const game = new Game(document.getElementById('view') as HTMLCanvasElement, () => {}); await step(0.85, 'Letting the traffic in'); (window as unknown as { game: Game }).game = game; let last = performance.now(), failed = 0;
  game.renderer.setAnimationLoop(() => { const now = performance.now(), dt = Math.max(0, (now - last) / 1000); last = now; try { game.frame(dt); failed = 0; } catch (e) { console.error(e); if (++failed > 30) { game.renderer.setAnimationLoop(null); fail(e); } } }); costumes(); await step(1, 'Ready'); boot.classList.add('gone'); setTimeout(() => boot.remove(), 800);
}
function fail(e: unknown) { console.error(e); const gl = document.createElement('canvas').getContext('webgl2'); document.body.append(boot); boot.classList.remove('gone'); msg.textContent = gl ? 'Something broke while loading. Refresh the page to try again.' : 'This game needs WebGL 2. Turn on hardware acceleration or try another browser.'; }
start().catch(fail);
