import { createAutocomplete } from '../lyrics/itunes.js';
import { el } from './dom.js';

// Combobox accessible (motif ARIA 1.2, liste sans sélection automatique) sur un champ texte.
// chosen() : {title, artist} tant que le texte n'a pas été modifié depuis le choix, sinon null.
export function initCombo(input, list, { fetch } = {}) {
  let items = [], active = -1, pick = null;
  const open = () => !list.hidden;
  function close() {
    list.hidden = true; active = -1; items = [];
    input.setAttribute('aria-expanded', 'false'); input.removeAttribute('aria-activedescendant');
  }
  function mark(i) {
    active = i;
    [...list.children].forEach((li, k) => { li.setAttribute('aria-selected', String(k === i)); li.classList.toggle('act', k === i); });
    if (i >= 0) { input.setAttribute('aria-activedescendant', list.children[i].id); list.children[i].scrollIntoView?.({ block: 'nearest' }); }
    else input.removeAttribute('aria-activedescendant');
  }
  function choose(i) {
    pick = items[i]; input.value = pick.title; close(); ac.cancel(); input.focus();
  }
  function show(l) {
    if (!l.length || document.activeElement !== input) return close();
    items = l;
    list.replaceChildren(...l.map((s, i) => {
      const li = el('li', null, 'opt'); li.id = `sug-${i}`; li.setAttribute('role', 'option'); li.setAttribute('aria-selected', 'false');
      li.append(el('b', s.title), el('em', s.artist));
      li.addEventListener('pointerdown', (e) => e.preventDefault()); // garde le focus du champ
      li.addEventListener('click', () => choose(i));
      return li;
    }));
    list.hidden = false; active = -1; input.setAttribute('aria-expanded', 'true'); input.removeAttribute('aria-activedescendant');
  }
  const ac = createAutocomplete({ fetch, onList: show });
  input.setAttribute('role', 'combobox'); input.setAttribute('aria-autocomplete', 'list'); input.setAttribute('aria-expanded', 'false'); input.setAttribute('aria-controls', list.id);
  list.setAttribute('role', 'listbox'); list.hidden = true;
  input.addEventListener('input', () => { pick = null; close(); ac.input(input.value); }); // pas d'ancienne liste pendant la nouvelle recherche
  input.addEventListener('blur', close);
  input.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && open()) { e.preventDefault(); close(); }
    else if (open() && (e.key === 'ArrowDown' || e.key === 'ArrowUp')) { e.preventDefault(); const n = items.length; mark(e.key === 'ArrowDown' ? (active + 1) % n : active <= 0 ? n - 1 : active - 1); }
    else if (open() && e.key === 'Enter' && active >= 0) { e.preventDefault(); choose(active); }
  });
  return { chosen: () => (pick && pick.title === input.value.trim() ? pick : null), close, cancel: () => { ac.cancel(); close(); }, reset: ac.reset };
}
