import { validateList } from '../data/validate.js';
import { t, applyI18n } from '../i18n/index.js';
import { $, el, confirmButton } from './dom.js';

export const MIN_WORDS = 20; // = nombre de tours

// « mot, mot » ou un par ligne ; espaces coupés, doublons retirés (sans tenir compte de la casse).
export function parseWords(text) {
  const seen = new Set();
  return text.split(/[\n,;]+/).map((w) => w.trim()).filter((w) => w && !seen.has(w.toLowerCase()) && seen.add(w.toLowerCase()));
}

// Messages localisés à partir de validateList (qui reste la seule règle de validité).
export function listErrors(words) {
  const errs = validateList(words, MIN_WORDS);
  const out = [];
  const bad = errs.filter((e) => /invalid|outside/.test(e)).map((e) => e.match(/"([^"]*)"/)?.[1]);
  if (bad.length) out.push(t('errBad', { words: bad.slice(0, 6).join(', ') }));
  if (errs.some((e) => /words </.test(e))) out.push(t('errMin', { n: MIN_WORDS, have: words.length }));
  return out;
}

export function initEditor({ getLists, saveLists, getWordLang, onBack }) {
  let ed = null; // {id|null, name, lang}
  const reset = confirmButton($('edDel'), 'delete', 'deleteConfirm', t, () => {
    saveLists(getLists().filter((l) => l.id !== ed.id)); ed = null; render();
  });

  function pick(l) {
    ed = l ? { id: l.id, lang: l.lang } : { id: null, lang: getWordLang() };
    $('edName').value = l?.name ?? ''; $('edWords').value = (l?.words ?? []).join('\n');
    $('edErr').replaceChildren(); reset(); render();
  }

  function render() {
    applyI18n($('editor'));
    const lists = getLists();
    $('edLists').replaceChildren(...(lists.length ? lists.map((l) => {
      const b = el('button', `${l.name} (${l.words.length})`, 'chip' + (l.id === ed?.id ? ' sel' : '')); b.type = 'button'; b.addEventListener('click', () => pick(l)); return b;
    }) : [el('span', t('noLists'))]));
    $('edForm').hidden = !ed;
    if (!ed) return;
    document.querySelectorAll('[data-el]').forEach((b) => b.classList.toggle('sel', b.dataset.el === ed.lang));
    $('edDel').hidden = !ed.id;
    $('edCount').textContent = t('nWords', { n: parseWords($('edWords').value).length, min: MIN_WORDS });
  }

  document.querySelectorAll('[data-el]').forEach((b) => b.addEventListener('click', () => { ed.lang = b.dataset.el; render(); }));
  $('edWords').addEventListener('input', () => ed && ($('edCount').textContent = t('nWords', { n: parseWords($('edWords').value).length, min: MIN_WORDS })));
  $('edNew').addEventListener('click', () => pick(null));
  $('edBack').addEventListener('click', onBack);
  $('edForm').addEventListener('submit', (e) => {
    e.preventDefault();
    const name = $('edName').value.trim(), words = parseWords($('edWords').value);
    const errs = [...(name ? [] : [t('errName')]), ...listErrors(words)];
    $('edErr').replaceChildren(...errs.map((m) => el('li', m)));
    if (errs.length) return;
    const lists = getLists(), prev = lists.find((l) => l.id === ed.id);
    const next = { id: ed.id ?? 'l' + Date.now().toString(36) + Math.random().toString(36).slice(2, 5), name, lang: ed.lang, words, updatedAt: Date.now() };
    saveLists(prev ? lists.map((l) => (l === prev ? next : l)) : [...lists, next]);
    ed.id = next.id; $('edErr').replaceChildren(el('li', t('saved'), 'ok')); render();
  });
  return { open() { ed = null; reset(); render(); } };
}
