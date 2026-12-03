export const $ = (id) => document.getElementById(id);
import { inkOn } from '../core/color.js';
export const COLORS = ['#FF5A5F', '#1D6AE5', '#f0a500', '#2bb673', '#8547d9', '#ff7eb6', '#00a6d6', '#8d6e63'];
// Tout texte venant d'un tiers (titres, paroles, noms) passe par textContent / createElement : jamais innerHTML.
export const el = (tag, text, cls) => { const e = document.createElement(tag); if (text != null) e.textContent = text; if (cls) e.className = cls; return e; };
export const avatar = (name, i) => { const a = el('span', [...(name || '?')][0].toUpperCase(), 'avatar'); a.style.background = COLORS[i % 8]; a.style.color = inkOn(COLORS[i % 8]); return a; };
// Bouton à double clic (suppression) : le premier clic arme, le second confirme, 4 s plus tard on désarme.
export function confirmButton(btn, labelKey, confirmKey, t, onConfirm) {
  let armed = 0;
  const set = (on) => { clearTimeout(armed); armed = on ? setTimeout(() => set(false), 4000) : 0; btn.textContent = t(on ? confirmKey : labelKey); btn.classList.toggle('armed', on); };
  btn.addEventListener('click', () => { if (armed) { set(false); onConfirm(); } else set(true); });
  return () => set(false);
}
// Trophée dessiné (même style que l'icône son : trait --ink épais, corps jaune), à la place de l'emoji 🏆.
// Trophée style pop : coupe jaune, anses, étoile, reflet, socle rouge à plaque (couleurs de la charte).
const TROPHY_SVG = '<path d="M13 9H6.5v3.5A8 8 0 0 0 14 20.5M35 9h6.5v3.5A8 8 0 0 1 34 20.5" fill="none" stroke="var(--ink)" stroke-width="3.2" stroke-linecap="round"/>'
  + '<path d="M12 5h24v11a12 12 0 0 1-24 0z" fill="var(--yellow)" stroke="var(--ink)" stroke-width="3" stroke-linejoin="round"/>'
  + '<path d="M16.5 9v7a8 8 0 0 0 3 6.2" fill="none" stroke="#fff" stroke-width="2.4" stroke-linecap="round" opacity=".75"/>'
  + '<polygon points="24.00,10.00 25.29,13.22 28.76,13.45 26.09,15.68 26.94,19.05 24.00,17.20 21.06,19.05 21.91,15.68 19.24,13.45 22.71,13.22" fill="#fff" stroke="var(--ink)" stroke-width="1.4" stroke-linejoin="round"/>'
  + '<path d="M21 28h6v5h-6z" fill="var(--yellow)" stroke="var(--ink)" stroke-width="3" stroke-linejoin="round"/>'
  + '<rect x="12" y="33" width="24" height="10" rx="3" fill="var(--red)" stroke="var(--ink)" stroke-width="3"/>'
  + '<rect x="18" y="36.5" width="12" height="3.2" rx="1.2" fill="var(--yellow)"/>';
export function trophy() {
  const ns = 'http://www.w3.org/2000/svg', svg = document.createElementNS(ns, 'svg');
  svg.setAttribute('viewBox', '0 0 48 48'); svg.setAttribute('class', 'trophy'); svg.setAttribute('aria-hidden', 'true'); svg.setAttribute('focusable', 'false');
  svg.innerHTML = TROPHY_SVG;
  return svg;
}
// Couronne de lauriers (deux branches de feuilles) posée autour d'un avatar : <span class="laurel"> svg + avatar </span>.
const LEAVES = (() => {
  const out = [], cx = 50, cy = 52, r = 40;
  const branch = (sx) => {
    const p = (deg) => [cx + sx * r * Math.cos(deg * Math.PI / 180), cy + r * Math.sin(deg * Math.PI / 180)];
    const [x0, y0] = p(100), [x1, y1] = p(235);
    out.push(`<path d="M${x0.toFixed(1)} ${y0.toFixed(1)}A${r} ${r} 0 0 ${sx > 0 ? 1 : 0} ${x1.toFixed(1)} ${y1.toFixed(1)}" fill="none" stroke="var(--ink)" stroke-width="2.5" stroke-linecap="round"/>`);
    for (let k = 0; k < 6; k++) {
      const deg = 112 + k * 23, [x, y] = p(deg), rot = sx * (deg + 90) + (sx > 0 ? -28 : 28 + 180);
      out.push(`<ellipse cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" rx="9" ry="4.3" transform="rotate(${rot.toFixed(0)} ${x.toFixed(1)} ${y.toFixed(1)})" fill="#2bb673" stroke="var(--ink)" stroke-width="2"/>`);
    }
  };
  branch(-1); branch(1);
  return out.join('');
})();
export function laurel(child) {
  const w = el('span', null, 'laurel'), ns = 'http://www.w3.org/2000/svg', svg = document.createElementNS(ns, 'svg');
  svg.setAttribute('viewBox', '0 0 100 100'); svg.setAttribute('aria-hidden', 'true'); svg.setAttribute('focusable', 'false');
  svg.innerHTML = LEAVES; w.append(svg, child); return w;
}
// Petite croix dessinée (le caractère « × » ne se centre pas pareil selon la police).
export function crossIcon() {
  const ns = 'http://www.w3.org/2000/svg', svg = document.createElementNS(ns, 'svg'), p = document.createElementNS(ns, 'path');
  svg.setAttribute('viewBox', '0 0 24 24'); svg.setAttribute('class', 'cross'); svg.setAttribute('aria-hidden', 'true'); svg.setAttribute('focusable', 'false');
  p.setAttribute('d', 'M6 6 18 18M18 6 6 18'); svg.append(p); return svg;
}
