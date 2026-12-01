import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import opentype from 'three/addons/libs/opentype.module.js';
import { fitWord, wordBox } from '../src/three/word3d.js';

const CAM = { fov: 40, z: 16 };
// Mise en page de la maquette : colonne de gauche = 100 % - 24 % - marges ; slot en haut de la colonne.
function slotFor(w, h) {
  const pad = Math.min(36, Math.max(12, w * 0.022));
  const side = Math.max(260, w * 0.24);
  const left = pad;
  const width = w - 2 * pad - side - Math.min(28, Math.max(12, w * 0.02));
  return w <= 900 ? { left, top: 60, width: w - 2 * pad, height: Math.max(150, h * 0.3) } : { left, top: 80, width, height: Math.max(150, Math.min(420, h * 0.34)) };
}
const worldToPx = (v, f, wordW) => {
  const k = (2 * CAM.z * Math.tan((CAM.fov * Math.PI) / 360)) / v.height;
  return { halfW: (wordW * f.scale) / 2 / k, cx: v.width / 2 + f.x / k };
};

describe.each([[1366, 768], [1920, 1080], [390, 844]])('fitWord 12 lettres à %i×%i', (w, h) => {
  const v = { width: w, height: h };
  const slot = slotFor(w, h);
  const box = wordBox('ABCDEFGHIJKL');
  const f = fitWord(slot, v, CAM, box);
  it('le mot reste dans le slot (px)', () => {
    const { halfW, cx } = worldToPx(v, f, box.width);
    expect(cx - halfW).toBeGreaterThanOrEqual(slot.left - 0.5);
    expect(cx + halfW).toBeLessThanOrEqual(slot.left + slot.width + 0.5);
  });
  it('le mot ne dépasse pas la hauteur du slot', () => {
    const k = (2 * CAM.z * Math.tan((CAM.fov * Math.PI) / 360)) / h;
    expect((box.height * f.scale) / k).toBeLessThanOrEqual(slot.height);
  });
  it('le centre du mot est le centre du slot', () => {
    const k = (2 * CAM.z * Math.tan((CAM.fov * Math.PI) / 360)) / h;
    expect(h / 2 - f.y / k).toBeCloseTo(slot.top + slot.height / 2, 3);
  });
});

describe('fitWord', () => {
  it('ne grossit jamais au-delà de 1', () => expect(fitWord({ left: 0, top: 0, width: 5000, height: 5000 }, { width: 5000, height: 5000 }, CAM, wordBox('A')).scale).toBe(1));
  it('un slot centré donne x = 0 et y = 0', () => {
    const f = fitWord({ left: 400, top: 200, width: 566, height: 368 }, { width: 1366, height: 768 }, CAM, wordBox('NUIT'));
    expect(f.x).toBeCloseTo(0, 6);
    expect(f.y).toBeCloseTo(0, 6);
  });
});

describe('couverture des glyphes Fredoka 700 (woff latin + latin-ext)', () => {
  const dir = createRequire(import.meta.url).resolve('@fontsource/fredoka/package.json').replace(/package\.json$/, 'files/');
  const fonts = ['latin', 'latin-ext'].map((s) => {
    const b = readFileSync(`${dir}fredoka-${s}-700-normal.woff`);
    return opentype.parse(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength));
  });
  const has = (ch) => fonts.some((f) => f.charToGlyph(ch).index !== 0);
  it.each([...'éèàçœñáíóúü¿¡ÉÑ'])('glyphe %s présent', (ch) => expect(has(ch), `${ch} manquant (repli CanvasTexture)`).toBe(true));
});

describe('TTFLoader sur le .woff (chemin réellement utilisé dans le navigateur)', () => {
  it('produit des glyphes é, Ñ et ¿ exploitables par TextGeometry', async () => {
    const { TTFLoader } = await import('three/addons/loaders/TTFLoader.js');
    const dir = createRequire(import.meta.url).resolve('@fontsource/fredoka/package.json').replace(/package\.json$/, 'files/');
    const b = readFileSync(`${dir}fredoka-latin-700-normal.woff`);
    const json = new TTFLoader().parse(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength));
    for (const ch of 'éÑ¿N') expect(json.glyphs[ch]?.o, ch).toBeTruthy();
  });
});
