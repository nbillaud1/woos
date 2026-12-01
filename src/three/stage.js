import * as THREE from 'three';
import { buildWord, fitWord } from './word3d.js';

const CAM = { fov: 40, z: 16 };

// Un seul renderer et une seule boucle rAF. Le canvas est plein écran : les px de #slot sont ceux de la fenêtre.
export function createStage(canvas, slotEl) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(CAM.fov, 1, 0.1, 100);
  camera.position.z = CAM.z;
  scene.add(new THREE.AmbientLight(0xffffff, 1.4));
  const sun = new THREE.DirectionalLight(0xffffff, 2.2);
  sun.position.set(4, 6, 10);
  scene.add(sun);

  let font = null, text = '', word = null, raf = 0;

  function layout() {
    const w = window.innerWidth, h = window.innerHeight;
    const pr = Math.min(window.devicePixelRatio || 1, w < 700 ? 1.5 : 2);
    renderer.setPixelRatio(pr);
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    if (!word) return;
    const r = slotEl.getBoundingClientRect();
    const f = fitWord(r, { width: w, height: h }, CAM, word.box);
    word.group.scale.setScalar(f.scale);
    word.group.position.set(f.x, f.y, 0);
    slotEl.dataset.fit = JSON.stringify({ scale: +f.scale.toFixed(3), x: +f.x.toFixed(2), y: +f.y.toFixed(2) });
  }

  function setWord(t) {
    text = t;
    if (!font) return;
    if (word) { scene.remove(word.group); word.dispose(); word = null; }
    if (!t) return;
    word = buildWord(t, font);
    scene.add(word.group);
    layout();
  }

  function frame(ms) {
    const t = ms / 1000;
    camera.position.x = Math.sin(t * 0.5) * 0.3;
    camera.lookAt(0, 0, 0);
    word?.update(t);
    renderer.render(scene, camera);
    raf = requestAnimationFrame(frame);
  }

  window.addEventListener('resize', layout);
  new ResizeObserver(layout).observe(slotEl);
  document.addEventListener('visibilitychange', () => (document.hidden ? stop() : start()));
  function start() { if (!raf) raf = requestAnimationFrame(frame); }
  function stop() { cancelAnimationFrame(raf); raf = 0; }
  layout();

  return {
    setWord, start, stop,
    setFont(f) { font = f; if (text) setWord(text); },
  };
}
