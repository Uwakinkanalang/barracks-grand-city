import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { CameraRig } from '../src/game/camera';
import { Rig, type Stance } from '../src/render/characters';

/** The view over someone's shoulder in a room of a given height, whose walls are far away. */
function room(height: number, stance: Stance, y: number, pitch: number) {
  const p: any = { pos: new THREE.Vector3(3000, y, 0), heading: 0, speed: 0, alive: true, stance: 'ground', vehicle: null, aboard: null, interior: 'studio', busy: false, pin: null, crouch: false, aiming: false, rig: new Rig(), look: { scale: 1 } }; p.rig.stance = stance;
  const g: any = { player: p, mode: 'play', rooms: { studio: { height } }, input: { lookX: 0, lookY: 0, moveX: 0, moveY: 0, device: 'mouse', hit: () => false }, phys: { cast: () => -1 }, phone: { lens: null, zoom: 1 }, rail: { ride: null }, fight: { heat: 0, dodging: false }, post: { speed: 0 }, hud: { toast() {} } }, cam = new THREE.PerspectiveCamera(), C = new CameraRig(...([g, cam].slice(0, CameraRig.length) as [any, any]));
  C.pitch = pitch; let top = 0; for (let i = 0; i < 240; i++) { C.pitch = pitch; C.update(1 / 60); if (i > 1) top = Math.max(top, (C as any).cam.position.y); } return { top, dist: (C as any).cam.position.distanceTo(new THREE.Vector3(3000, y, 0)) };
}
describe('the camera indoors', () => {
  it.each([['asleep', 0.79], ['move', 0], ['lounge', 0.45]] as [Stance, number][])('stays below the ceiling, however steeply someone %s looks down', (stance, y) => { for (const pitch of [-0.4, -0.95, -1.25]) expect(room(2.75, stance, y, pitch).top).toBeLessThan(2.75 - 0.12); });
  it('keeps its distance where the ceiling is out of the way', () => { expect(room(2.75, 'move', 0, -0.05).dist).toBeGreaterThan(2.7); expect(room(9, 'asleep', 0.79, -0.95).top).toBeGreaterThan(3); });
});
