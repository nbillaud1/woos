import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';

const PAL = [0xff5a5f, 0xffc93c, 0x2d7fff];
const mat = (c) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.45, metalness: 0 });
const rnd = (a, b) => a + Math.random() * (b - a);

// Décor flottant de la maquette (cubes, boules, anneaux, notes) dans la scène partagée, derrière le mot (z < 0).
// Chaque objet dérive lentement sur tout l'écran (coordonnées -1..1 ramenées au champ visible à sa profondeur),
// sort d'un côté et revient de l'autre ; update(t) est pur en t : t = 0 → décor immobile, réparti sur tout le fond.
const wrap = (x) => ((((x + 1.2) % 2.4) + 2.4) % 2.4) - 1.2;
const drift = () => ({ u0: rnd(-1.1, 1.1), v0: rnd(-1, 1), vu: rnd(0.025, 0.06) * (Math.random() < 0.5 ? -1 : 1), vv: rnd(-0.02, 0.02) });
export function createDecor(scene, camera) {
  const tanHalf = Math.tan((camera.fov * Math.PI) / 360);
  const place = (o, u, t) => { // u : userData ; renvoie y de base (sans l'oscillation)
    const halfH = tanHalf * (camera.position.z - o.position.z), halfW = halfH * camera.aspect;
    o.position.x = wrap(u.u0 + u.vu * t) * halfW;
    return wrap(u.v0 + u.vv * t) * halfH;
  };
  const geos = [new RoundedBoxGeometry(1, 1, 1, 4, 0.22), new THREE.SphereGeometry(0.55, 24, 16), new THREE.TorusGeometry(0.5, 0.2, 14, 28),
    new THREE.ConeGeometry(0.55, 1, 20), new THREE.IcosahedronGeometry(0.6, 0)];
  const group = new THREE.Group();
  const shapes = [], notes = [];
  for (let i = 0; i < 22; i++) {
    const m = new THREE.Mesh(geos[i % 5], mat(PAL[i % 3]));
    m.position.z = rnd(-8, -2);
    m.scale.setScalar(rnd(0.6, 1.5));
    m.userData = { ...drift(), ph: rnd(0, 6.28), sp: rnd(0.4, 1), rx: rnd(0, 0.8), ry: rnd(0, 0.8) };
    group.add(m); shapes.push(m);
  }
  for (let i = 0; i < 7; i++) {
    const g = new THREE.Group(), c = mat(i % 2 ? 0xff5a5f : i % 4 ? 0x2d7fff : 0xffc93c); // notes : rouges, jaunes et bleues (plus de noires)
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.25, 16, 12), c); head.scale.set(1.25, 0.9, 0.9);
    const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.045, 1, 8), c); stem.position.set(0.27, 0.5, 0);
    const flag = new THREE.Mesh(new RoundedBoxGeometry(0.4, 0.2, 0.08, 2, 0.04), c); flag.position.set(0.45, 0.9, 0); flag.rotation.z = -0.6;
    g.add(head, stem, flag);
    g.position.z = rnd(-5, -1);
    g.userData = { ...drift(), ph: rnd(0, 6.28) };
    group.add(g); notes.push(g);
  }
  scene.add(group);
  return {
    update(t) {
      for (const m of shapes) { const u = m.userData; m.position.y = place(m, u, t) + Math.sin(t * u.sp + u.ph) * 0.5; m.rotation.x = t * u.rx + u.ph; m.rotation.y = t * u.ry; }
      for (const n of notes) { const u = n.userData; n.position.y = place(n, u, t) + Math.sin(t * 0.8 + u.ph) * 0.6; n.rotation.z = Math.sin(t * 1.2 + u.ph) * 0.25; }
    },
  };
}
