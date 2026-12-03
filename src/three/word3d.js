import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { TextGeometry } from 'three/addons/geometries/TextGeometry.js';
import { Font } from 'three/addons/loaders/FontLoader.js';
import { inkOn } from '../core/color.js';
import latinUrl from '@fontsource/fredoka/files/fredoka-latin-700-normal.woff?url';
import latinExtUrl from '@fontsource/fredoka/files/fredoka-latin-ext-700-normal.woff?url';

export const TILE = 2.2;
export const GAP = 0.3;

// Taille du mot à l'échelle 1 (unités monde) : n tuiles (les espaces valent une demi-tuile).
export function wordBox(text) {
  let w = 0;
  for (const ch of [...text]) w += (ch === ' ' ? TILE / 2 : TILE) + GAP;
  return { width: Math.max(0, w - GAP), height: TILE };
}

// Pur. Place le mot dans le rectangle `slot` (px, repère fenêtre) : plan z = 0, caméra en (0,0,cam.z).
// Marge de 10 % pour le balancement de la caméra et le rebond des tuiles.
export function fitWord(slot, viewport, cam, box) {
  const visH = 2 * cam.z * Math.tan((cam.fov * Math.PI) / 360);
  const k = visH / viewport.height; // unités monde par pixel
  const scale = Math.min(1, (0.9 * slot.width * k) / box.width, (0.9 * slot.height * k) / box.height);
  return {
    scale,
    x: (slot.left + slot.width / 2 - viewport.width / 2) * k,
    y: -(slot.top + slot.height / 2 - viewport.height / 2) * k,
  };
}

// Fredoka 700 : TTFLoader (import dynamique, embarque opentype.js) sur les deux .woff latin + latin-ext.
export async function loadFont() {
  const { TTFLoader } = await import('three/addons/loaders/TTFLoader.js');
  const loader = new TTFLoader();
  const [a, b] = await Promise.all([latinUrl, latinExtUrl].map(async (u) => loader.parse(await (await fetch(u)).arrayBuffer())));
  return new Font({ ...a, glyphs: { ...b.glyphs, ...a.glyphs } });
}

const COLORS = [0xff5a5f, 0xffc93c, 0x2d7fff];
const hasGlyph = (font, ch) => ch in font.data.glyphs && ch !== ' ';

function canvasLetter(ch) {
  const c = document.createElement('canvas');
  c.width = c.height = 256;
  const g = c.getContext('2d');
  g.font = '700 190px Fredoka, system-ui, sans-serif';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillStyle = '#fff';
  g.fillText(ch, 128, 140);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

// Construit le mot : tuiles RoundedBox rebondissantes + lettres extrudées (repli CanvasTexture par caractère manquant).
export function buildWord(text, font, keepCase = false) {
  const chars = [...(keepCase ? text : text.toLocaleUpperCase())];
  const box = wordBox(chars.join(''));
  const group = new THREE.Group();
  const geos = [new RoundedBoxGeometry(TILE, TILE, 0.8, 4, 0.35)];
  const mats = COLORS.map((c) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.45 }));
  const ink = new THREE.MeshStandardMaterial({ color: 0x1b1b2f, roughness: 0.5 });
  const white = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.5 });
  const extra = [ink, white];
  const tiles = [], letters = [ink, white];
  let x = -box.width / 2;
  chars.forEach((ch, i) => {
    if (ch === ' ') { x += TILE / 2 + GAP; return; }
    const pivot = new THREE.Group();
    const ci = tiles.length % 3;
    pivot.add(new THREE.Mesh(geos[0], mats[ci]));
    const lm = white; // lettres blanches sur toutes les couleurs, jaune compris (choix de l'utilisateur, 2026-12-03)
    if (hasGlyph(font, ch)) {
      const g = new TextGeometry(ch, { font, size: 1.4, height: 0.3, curveSegments: 6, bevelEnabled: false });
      g.computeBoundingBox();
      const bb = g.boundingBox;
      g.translate(-(bb.min.x + bb.max.x) / 2, -(bb.min.y + bb.max.y) / 2, 0);
      geos.push(g);
      const m = new THREE.Mesh(g, lm);
      m.position.z = 0.4;
      pivot.add(m);
    } else {
      const tex = canvasLetter(ch);
      const mat = new THREE.MeshBasicMaterial({ map: tex, transparent: true, color: 0xffffff });
      extra.push(mat, tex); letters.push(mat);
      const pg = new THREE.PlaneGeometry(TILE * 0.9, TILE * 0.9);
      geos.push(pg);
      const m = new THREE.Mesh(pg, mat);
      m.position.z = 0.41;
      pivot.add(m);
    }
    pivot.position.set(x + TILE / 2, 0, 0);
    tiles.push(pivot);
    group.add(pivot);
    x += TILE + GAP;
  });
  return {
    group, box,
    // Une seule couleur pour toutes les tuiles ; lettres blanches ou encre selon la clarté de la tuile.
    tint(hex, letter = inkOn(hex)) { // hex et letter : chaîne ou THREE.Color (fondu de couleur, voir stage.js)
      mats.forEach((m) => m.color.set(hex));
      letters.forEach((m) => m.color.set(letter));
    },
    update(t) {
      tiles.forEach((p, i) => {
        p.position.y = Math.sin(t * 2.2 + i * 0.7) * 0.18;
        p.rotation.z = Math.sin(t * 1.6 + i) * 0.05;
      });
    },
    dispose() {
      geos.forEach((g) => g.dispose());
      [...mats, ...extra].forEach((m) => m.dispose());
    },
  };
}
