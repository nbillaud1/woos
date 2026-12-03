import { describe, it, expect } from 'vitest';
import { skip } from '../src/three/decor.js';

describe('skip (bande sans décor)', () => {
  it('sans bande : inchangé', () => expect(skip(0.3, null)).toBe(0.3));
  it('aucune position ne tombe dans la bande, les bords restent', () => {
    const band = [-0.3, 0.4];
    for (let x = -1.2; x <= 1.2; x += 0.01) { const y = skip(x, band); expect(y < band[0] || y >= band[1]).toBe(true); }
    expect(skip(-1.2, band)).toBeCloseTo(-1.2);
    expect(skip(1.2, band)).toBeCloseTo(1.2);
  });
});
