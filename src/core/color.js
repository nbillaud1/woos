// Couleurs d'un joueur : teinte pâle (mélange avec du blanc) et texte lisible (encre ou blanc, le meilleur contraste).
export const INK = '#1B1B2F';
const rgb = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
const hex = (c) => '#' + c.map((v) => Math.round(v).toString(16).padStart(2, '0')).join('');
const lum = (h) => { const [r, g, b] = rgb(h).map((v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
export function contrast(a, b) { const x = lum(a), y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); }
export const pale = (h, k = 0.85) => hex(rgb(h).map((v) => v + (255 - v) * k));
// Choix de l'utilisateur (2026-12-03) : lettres encre seulement sur le jaune et le rose, blanches sur toutes les autres couleurs.
const INK_ON = new Set(['#f0a500', '#ffc93c', '#ff7eb6']);
export const inkOn = (h) => (INK_ON.has(String(h).toLowerCase()) ? INK : '#ffffff');
// Teinte foncée (mélange avec du noir) : textes, cadres et contours en partie ; k = 0.5 → contraste ≥ 6 sur la teinte pâle pour les 8 couleurs.
export const dark = (h, k = 0.5) => hex(rgb(h).map((v) => v * (1 - k)));
