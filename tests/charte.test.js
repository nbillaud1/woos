import { describe, it, expect } from 'vitest';
import { contrast, pale, inkOn, INK } from '../src/core/color.js';
import { COLORS } from '../src/ui/dom.js';

describe('couleurs des joueurs', () => {
  it('teinte pâle : 85 % de blanc', () => {
    expect(pale('#000000')).toBe('#d9d9d9');
    expect(pale('#ffffff')).toBe('#ffffff');
  });
  it.each(COLORS)('%s : texte lisible sur la couleur et encre lisible sur la teinte pâle', (c) => {
    expect(contrast(c, inkOn(c))).toBeGreaterThanOrEqual(4.5);
    expect(contrast(pale(c), INK)).toBeGreaterThanOrEqual(4.5);
  });
});
