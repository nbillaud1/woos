import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';

const PAL = [0xff5a5f, 0xffc93c, 0x2d7fff];
const mat = (c) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.45, metalness: 0 });
const rnd = (a, b) => a + Math.random() * (b - a);

// Décor flottant de la maquette (cubes, boules, anneaux, notes) dans la scène partagée, derrière le mot (z < 0).
// Chaque objet dérive lentement sur tout l'écran (coordonnées -1..1 ramenées au champ visible à sa profondeur),
// sort d'un côté et revient de l'autre ; update(t) est pur en t : t = 0 → décor immobile, réparti sur tout le fond.
const wrap = (x) => ((((x + 1.2) % 2.4) + 2.4) % 2.4) - 1.2;
const drift = () => ({ u0: rnd(-1.1, 1.1), v0: rnd(-1, 1), vu: rnd(0.008, 0.02) * (Math.random() < 0.5 ? -1 : 1), vv: rnd(-0.006, 0.006) });
// Écrase -1.2..1.2 sur l'écran privé de la bande [a, b] : un objet qui y arrive passe d'un bord à l'autre (caché par le panneau).
export function skip(x, band) {
  if (!band) return x;
  const [a, b] = band, y = -1.2 + ((x + 1.2) * (2.4 - (b - a))) / 2.4;
  return y >= a ? y + (b - a) : y;
}
export function createDecor(scene, camera) {
  const tanHalf = Math.tan((camera.fov * Math.PI) / 360);
  let band = null; // [a, b] en -1..1 : bande verticale sans objet (derrière le panneau des joueurs)
  const place = (o, u, t) => { // u : userData ; renvoie y de base (sans l'oscillation)
    const halfH = tanHalf * (camera.position.z - o.position.z), halfW = halfH * camera.aspect;
    o.position.x = skip(wrap(u.u0 + u.vu * t), band) * halfW;
    return wrap(u.v0 + u.vv * t) * halfH;
  };
  const geos = [new RoundedBoxGeometry(1, 1, 1, 4, 0.22), new THREE.SphereGeometry(0.55, 24, 16), new THREE.TorusGeometry(0.5, 0.2, 14, 28),
    new THREE.ConeGeometry(0.55, 1, 20), new THREE.IcosahedronGeometry(0.6, 0)];
  const group = new THREE.Group();
  const shapes = [], notes = [];
  for (let i = 0; i < 32; i++) {
    const m = new THREE.Mesh(geos[i % 5], mat(PAL[i % 3]));
    m.position.z = rnd(-8, -2);
    m.scale.setScalar(rnd(0.6, 1.5));
    m.userData = { ...drift(), ph: rnd(0, 6.28), sp: rnd(0.4, 1), rx: rnd(0, 0.4), ry: rnd(0, 0.4) };
    group.add(m); shapes.push(m);
  }
  const headG = new THREE.SphereGeometry(0.25, 16, 12), stemG = new THREE.CylinderGeometry(0.045, 0.045, 1, 8);
  for (let i = 0; i < 14; i++) {
    const g = new THREE.Group(), c = mat(PAL[i % 3]); // notes rouges, jaunes, bleues (simples et doubles croches dans les trois)
    const note = (x) => { // tête + hampe
      const head = new THREE.Mesh(headG, c); head.scale.set(1.25, 0.9, 0.9); head.position.x = x;
      const stem = new THREE.Mesh(stemG, c); stem.position.set(x + 0.27, 0.5, 0);
      g.add(head, stem);
    };
    note(0);
    if (i % 2) { // double croche : deux notes reliées par une barre
      note(0.75);
      for (const y of [0.94]) { const beam = new THREE.Mesh(new RoundedBoxGeometry(0.84, 0.13, 0.08, 2, 0.03), c); beam.position.set(0.645, y, 0); g.add(beam); }
    } else {
      const flag = new THREE.Mesh(new RoundedBoxGeometry(0.4, 0.2, 0.08, 2, 0.04), c); flag.position.set(0.45, 0.9, 0); flag.rotation.z = -0.6; g.add(flag);
    }
    g.position.z = rnd(-5, -1);
    g.userData = { ...drift(), ph: rnd(0, 6.28) };
    group.add(g); notes.push(g);
  }
  scene.add(group);
  return {
    setBand(b) { band = b; },
    update(t) {
      for (const m of shapes) { const u = m.userData; m.position.y = place(m, u, t) + Math.sin(t * u.sp + u.ph) * 0.5; m.rotation.x = t * u.rx + u.ph; m.rotation.y = t * u.ry; }
      for (const n of notes) { const u = n.userData; n.position.y = place(n, u, t) + Math.sin(t * 0.8 + u.ph) * 0.6; n.rotation.z = Math.sin(t * 1.2 + u.ph) * 0.25; }
    },
  };
}
