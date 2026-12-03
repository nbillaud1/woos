import { t, getLang, applyI18n } from '../i18n/index.js';
import { $, el, confirmButton, trophy } from './dom.js';

// sourceLabel(entry.source, entry.wordLang) → texte (champ lexical : étiquette dans la langue de l'interface).
export function initHistory({ getHistory, clearHistory, sourceLabel, onBack }) {
  const reset = confirmButton($('hiClear'), 'clearHistory', 'clearConfirm', t, () => { clearHistory(); render(); });
  async function render() {
    applyI18n($('history'));
    const h = getHistory();
    $('hiClear').hidden = !h.length;
    const rows = await Promise.all(h.map(async (g) => {
      const li = el('li', null, 'game');
      const d = new Date(g.date);
      li.append(el('b', isNaN(d) ? '?' : d.toLocaleString(getLang()), 'when'),
        el('span', `${g.wordLang.toUpperCase()} · ${await sourceLabel(g.source, g.wordLang)}${g.rounds && g.turnSec ? ` · ${t('nRounds', { n: g.rounds })} · ${t('nSec', { n: g.turnSec })}` : ''}${g.online ? ` · ${t('online')}` : ''}`, 'meta'));
      const ps = el('span', null, 'ps');
      g.players.forEach((p) => { const win = g.winners.includes(p.name), s = el('span', null, win ? 'w' : ''); if (win) s.append(trophy(), ' '); s.append(`${p.name} ${p.score}`); ps.append(s); });
      li.append(ps);
      return li;
    }));
    $('hiList').replaceChildren(...(rows.length ? rows : [el('li', t('noHistory'))]));
  }
  $('hiBack').addEventListener('click', onBack);
  return { open() { reset(); render(); }, render };
}
