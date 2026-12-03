import { describe, it, expect } from 'vitest';
import { contrast, pale, inkOn, INK } from '../src/core/color.js';
import { COLORS } from '../src/ui/dom.js';

describe('couleurs des joueurs', () => {
  it('teinte pâle : 85 % de blanc', () => {
    expect(pale('#000000')).toBe('#d9d9d9');
    expect(pale('#ffffff')).toBe('#ffffff');
  });
  it.each(COLORS)('%s : encre seulement sur jaune et rose, blanc ailleurs ; encre lisible sur la teinte pâle', (c) => {
    expect(inkOn(c)).toBe(['#f0a500', '#ff7eb6'].includes(c) ? INK : '#ffffff');
    expect(contrast(pale(c), INK)).toBeGreaterThanOrEqual(4.5);
  });
});

import { dark } from '../src/core/color.js';
describe('teinte foncée du joueur', () => {
  it.each(COLORS)('%s : texte foncé lisible sur la teinte pâle (≥ 4,5)', (c) => {
    expect(contrast(dark(c), pale(c))).toBeGreaterThanOrEqual(4.5);
  });
});
