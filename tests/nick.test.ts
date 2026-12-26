import { describe, expect, it } from 'vitest';
// @ts-ignore: plain JavaScript, shared with the server
import { nick } from '../server/clean.mjs';

describe('names from the Barracks server', () => {
  it('keeps the clan mark and tag as they are in Discord', () => { for (const n of ['🐈‍⬛ BRK Kai', '👮|Nova', 'ÆON Ñiño', '𝓚𝓪𝓲', '🏴‍☠️ PRT Émile', '👩🏽‍🚀 Ari', 'ノヴァ']) expect(nick(n)).toBe(n); });
  it('leaves out the mark for being away from Discord', () => { expect(nick('[AFK] BRK Kai')).toBe('BRK Kai'); expect(nick('BRK [AFK] Kai')).toBe('BRK [AFK] Kai'); });
  it('takes out what cannot be seen or would turn the text around', () => { expect(nick('Kai\u202egnp\u200b')).toBe('Kaignp'); expect(nick('K\u200dai\u200d')).toBe('Kai'); expect(nick(' BRK \n  Kai ')).toBe('BRK Kai'); for (const n of ['', '\u3164', '\u2800 \u115f', '[AFK] ', null, 7, {}]) expect(nick(n)).toBe(''); });
  it('does not let marks pile up over other people', () => { expect([...nick('K' + '\u0301'.repeat(40) + 'ai')].length).toBeLessThan(8); });
  it('never cuts an emoji in half', () => { const n = nick('🐈‍⬛'.repeat(40)); expect(n.length).toBeLessThanOrEqual(64); expect(n.replaceAll('🐈‍⬛', '')).toBe(''); });
});
