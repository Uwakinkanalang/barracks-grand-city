import { describe, expect, it } from 'vitest';
import { Rig, showsWeapon, type Stance } from '../src/render/characters';
import { WEAPON_ORDER } from '../src/game/combat';

describe('what is in the hand', () => {
  const rig = (stance: Stance, more: Partial<Rig> = {}) => Object.assign(new Rig(), { weapon: 'blade', stance }, more);
  it('puts every weapon away in a car and on a bike', () => { for (const weapon of WEAPON_ORDER) for (const s of ['sit', 'ride'] as const) expect(showsWeapon(rig(s, { weapon })), `${weapon} ${s}`).toBe(false); });
  it('puts it away to lift, work, swim, rest, carry something or use the phone', () => { for (const s of ['bench', 'squat', 'work', 'swim', 'lounge', 'down', 'dead'] as const) expect(showsWeapon(rig(s)), s).toBe(false); expect(showsWeapon(rig('move', { carry: true }))).toBe(false); expect(showsWeapon(rig('move', { held: 1 }))).toBe(false); });
  it('shows it on foot, also in the air', () => { for (const s of ['move', 'air'] as const) expect(showsWeapon(rig(s)), s).toBe(true); expect(showsWeapon(rig('move', { weapon: 'fists' }))).toBe(false); });
});
