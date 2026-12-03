import * as THREE from 'three';
import { buildWord, fitWord } from './word3d.js';
import { createDecor } from './decor.js';
import { inkOn } from '../core/color.js';

const CAM = { fov: 40, z: 16 };

// Dégradation : fps moyen < 30 sur 3 s → un cran de qualité en moins (0 normal, 1 pixel ratio 1, 2 pixel ratio 0.75).
export const QUALITY_PR = [null, 1, 0.75];
export const nextQuality = (avgFps, level) => (avgFps < 30 && level < QUALITY_PR.length - 1 ? level + 1 : level);

// Un seul renderer et une seule boucle rAF. Le canvas est plein écran : les px de #slot sont ceux de la fenêtre.
export function createStage(canvas, slotEl, { showFps = false } = {}) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(CAM.fov, 1, 0.1, 100);
  camera.position.z = CAM.z;
  scene.add(new THREE.AmbientLight(0xffffff, 1.4));
  const sun = new THREE.DirectionalLight(0xffffff, 2.2);
  sun.position.set(4, 6, 10);
  scene.add(sun);
  const decor = createDecor(scene, camera);
  const pcard = document.querySelector('.pcard');
  // Bande sans décor derrière le panneau des joueurs (s'il est affiché et laisse de la place sur les côtés).
  function bandOf() {
    const r = pcard?.getClientRects().length ? pcard.getBoundingClientRect() : null, w = window.innerWidth;
    if (!r || r.width > w * 0.7) return null;
    return [(r.left / w) * 2 - 1 + 0.06, (r.right / w) * 2 - 1 - 0.06];
  }

  let font = null, keep = false, tint = '', text = '', word = null, raf = 0, level = 0, frames = 0, t0 = 0;
  const reduce = window.matchMedia('(prefers-reduced-motion: reduce)');
  const fpsEl = showFps ? Object.assign(document.body.appendChild(document.createElement('div')), { id: 'fps' }) : null;

  function layout() {
    const w = window.innerWidth, h = window.innerHeight;
    const pr = Math.min(window.devicePixelRatio || 1, w < 700 ? 1.5 : 2, QUALITY_PR[level] ?? 9);
    renderer.setPixelRatio(pr);
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    place();
  }

  // Le canevas est fixe : le mot doit suivre sa case quand la page défile, sinon il reste collé en haut.
  function place() {
    if (!word) return;
    const r = slotEl.getBoundingClientRect();
    const f = fitWord(r, { width: window.innerWidth, height: window.innerHeight }, CAM, word.box);
    word.group.scale.setScalar(f.scale);
    word.group.position.set(f.x, f.y, 0);
    slotEl.dataset.fit = JSON.stringify({ scale: +f.scale.toFixed(3), x: +f.x.toFixed(2), y: +f.y.toFixed(2) });
  }

  function setWord(t, keepCase = false) {
    text = t; keep = keepCase;
    if (!font) return;
    if (word) { scene.remove(word.group); word.dispose(); word = null; }
    if (!t) return;
    word = buildWord(t, font, keep);
    if (tint) word.tint(cur.tile, cur.letter);
    scene.add(word.group);
    layout();
  }

  // Couleur du joueur sur les tuiles : fondu de 1,2 s d'un joueur à l'autre (instantané au premier mot ou en reduced-motion).
  const cur = { tile: new THREE.Color(), letter: new THREE.Color() }, from = { tile: new THREE.Color(), letter: new THREE.Color() }, to = { tile: new THREE.Color(), letter: new THREE.Color() };
  let tw0 = -1;
  function setTint(hex) {
    hex = hex || '';
    if (hex === tint) return;
    const had = !!tint;
    tint = hex;
    if (!hex) return;
    to.tile.set(hex); to.letter.set(inkOn(hex));
    if (had && word && !reduce.matches) { from.tile.copy(cur.tile); from.letter.copy(cur.letter); tw0 = performance.now(); return; }
    cur.tile.copy(to.tile); cur.letter.copy(to.letter); tw0 = -1;
    word?.tint(cur.tile, cur.letter);
  }
  function stepTint() {
    if (tw0 < 0 || !word) return;
    const k = Math.min(1, (performance.now() - tw0) / 1200), e = k < 0.5 ? 2 * k * k : 1 - (-2 * k + 2) ** 2 / 2;
    cur.tile.lerpColors(from.tile, to.tile, e); cur.letter.lerpColors(from.letter, to.letter, e);
    word.tint(cur.tile, cur.letter);
    if (k === 1) tw0 = -1;
  }

  function frame(ms) {
    stepTint();
    const t = reduce.matches ? 0 : ms / 1000; // reduced-motion : mot et caméra immobiles
    camera.position.x = Math.sin(t * 0.5) * 0.3;
    camera.lookAt(0, 0, 0);
    decor.setBand(bandOf());
    decor.update(t);
    word?.update(t);
    renderer.render(scene, camera);
    if (!t0) t0 = ms;
    frames++;
    if (ms - t0 >= 3000) {
      const fps = (frames * 1000) / (ms - t0);
      if (fpsEl) fpsEl.textContent = `${fps.toFixed(1)} fps · q${level}`;
      const q = nextQuality(fps, level);
      if (q !== level) { level = q; layout(); }
      frames = 0; t0 = ms;
    }
    raf = requestAnimationFrame(frame);
  }

  window.addEventListener('resize', layout);
  window.addEventListener('scroll', place, { passive: true });
  const ro = new ResizeObserver(layout);
  ro.observe(slotEl);
  document.addEventListener('visibilitychange', () => (document.hidden ? stop() : start()));
  function start() { if (!raf) { frames = 0; t0 = 0; raf = requestAnimationFrame(frame); } }
  function stop() { cancelAnimationFrame(raf); raf = 0; }
  layout();

  return {
    setWord, start,
    setTint, // '' = couleurs d'origine au prochain mot
    stop, hasFont: () => !!font,
    // Le mot 3D se cale sur l'emplacement courant (titre d'accueil ou mot du jeu).
    setSlot(el) { ro.disconnect(); slotEl = el; ro.observe(el); layout(); },
    setFont(f) { font = f; if (text) setWord(text, keep); },
  };
}
