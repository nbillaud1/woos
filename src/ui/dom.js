export const $ = (id) => document.getElementById(id);
export const COLORS = ['#FF5A5F', '#2D7FF9', '#f0a500', '#2bb673', '#9b5de5', '#ff7eb6', '#00a6d6', '#8d6e63'];
// Tout texte venant d'un tiers (titres, paroles, noms) passe par textContent / createElement : jamais innerHTML.
export const el = (tag, text, cls) => { const e = document.createElement(tag); if (text != null) e.textContent = text; if (cls) e.className = cls; return e; };
export const avatar = (name, i) => { const a = el('span', [...(name || '?')][0].toUpperCase(), 'avatar'); a.style.background = COLORS[i % 8]; return a; };
// Bouton à double clic (suppression) : le premier clic arme, le second confirme, 4 s plus tard on désarme.
export function confirmButton(btn, labelKey, confirmKey, t, onConfirm) {
  let armed = 0;
  const set = (on) => { clearTimeout(armed); armed = on ? setTimeout(() => set(false), 4000) : 0; btn.textContent = t(on ? confirmKey : labelKey); btn.classList.toggle('red', on); };
  btn.addEventListener('click', () => { if (armed) { set(false); onConfirm(); } else set(true); });
  return () => set(false);
}
