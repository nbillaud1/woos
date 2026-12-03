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
const TROPHY = [['M7 4h10v5a5 5 0 0 1-10 0z', 'body'], ['M7 6H4.5v1a3.5 3.5 0 0 0 3.5 3.5'], ['M17 6h2.5v1a3.5 3.5 0 0 1-3.5 3.5'], ['M12 14v3'], ['M8.5 21h7v-1.5a2 2 0 0 0-2-2h-3a2 2 0 0 0-2 2z', 'body']];
export function trophy() {
  const ns = 'http://www.w3.org/2000/svg', svg = document.createElementNS(ns, 'svg');
  svg.setAttribute('viewBox', '0 0 24 24'); svg.setAttribute('class', 'ico trophy'); svg.setAttribute('aria-hidden', 'true'); svg.setAttribute('focusable', 'false');
  for (const [d, cls] of TROPHY) { const p = document.createElementNS(ns, 'path'); p.setAttribute('d', d); if (cls) p.setAttribute('class', cls); svg.append(p); }
  return svg;
}
// Petite croix dessinée (le caractère « × » ne se centre pas pareil selon la police).
export function crossIcon() {
  const ns = 'http://www.w3.org/2000/svg', svg = document.createElementNS(ns, 'svg'), p = document.createElementNS(ns, 'path');
  svg.setAttribute('viewBox', '0 0 24 24'); svg.setAttribute('class', 'cross'); svg.setAttribute('aria-hidden', 'true'); svg.setAttribute('focusable', 'false');
  p.setAttribute('d', 'M6 6 18 18M18 6 6 18'); svg.append(p); return svg;
}
