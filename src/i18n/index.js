import fr from './fr.js';
import en from './en.js';

const dicts = { fr, en };
let lang = 'fr';

export const getLang = () => lang;
export function setLang(l) {
  lang = dicts[l] ? l : 'fr';
  document.documentElement.lang = lang;
}

// t('round', {n: 3}) ; une clé inconnue est rendue telle quelle (visible, donc détectée).
export function t(key, vars = {}) {
  const s = dicts[lang][key] ?? key;
  return s.replace(/\{(\w+)\}/g, (_, k) => vars[k] ?? `{${k}}`);
}

// data-i : textContent ; data-ip : placeholder ; data-ia : aria-label
export function applyI18n(root = document) {
  for (const [attr, set] of [['i', (e, v) => (e.textContent = v)], ['ip', (e, v) => (e.placeholder = v)], ['ia', (e, v) => e.setAttribute('aria-label', v)]])
    root.querySelectorAll(`[data-${attr}]`).forEach((e) => set(e, t(e.dataset[attr], e.dataset.vars ? JSON.parse(e.dataset.vars) : {})));
}
