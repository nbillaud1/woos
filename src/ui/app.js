import { createController } from '../controller.js';
import { searchLyrics } from '../lyrics/client.js';
import { splitLine } from '../lyrics/match.js';
import { winners } from '../core/game.js';
import { drawWords } from '../core/words.js';
import { t, setLang, getLang, applyI18n } from '../i18n/index.js';

const $ = (id) => document.getElementById(id);
const COLORS = ['#FF5A5F', '#2D7FF9', '#f0a500', '#2bb673', '#9b5de5', '#ff7eb6', '#00a6d6', '#8d6e63'];
const ROUNDS = 20;
const loaders = { fr: () => import('../data/fr.json'), en: () => import('../data/en.json'), es: () => import('../data/es.json') };
const dataCache = {};
const loadWords = async (l) => (dataCache[l] ??= (await loaders[l]()).default);

// Tout texte venant d'un tiers (titres, paroles) passe par textContent / createElement : jamais innerHTML.
const el = (tag, text, cls) => { const e = document.createElement(tag); if (text != null) e.textContent = text; if (cls) e.className = cls; return e; };
const avatar = (name, i) => { const a = el('span', [...(name || '?')][0].toUpperCase(), 'avatar'); a.style.background = COLORS[i % 8]; return a; };

export function initApp({ stage, debug = false, forcedWord = null }) {
  const cfg = { wordLang: 'fr', source: 'random', field: 'love', players: ['', '', ''] };
  let lastGlow = 0, glowTimer = 0;

  const ctrl = createController({ search: searchLyrics, debug, onState: (s, p) => renderGame(s, p) });
  const name = (i) => cfg.players[i].trim() || t('playerN', { n: i + 1 });
  const stateName = (s, i) => s.players[i].name;

  function show(id) {
    document.querySelectorAll('.screen').forEach((e) => e.classList.toggle('on', e.id === id));
    if (id !== 'game') stage.setWord('');
  }

  // ---------- accueil ----------
  async function renderHome() {
    applyI18n();
    document.querySelectorAll('[data-lang]').forEach((b) => b.classList.toggle('on', b.dataset.lang === getLang()));
    const pl = $('plist');
    pl.replaceChildren(...cfg.players.map((_, i) => {
      const row = el('div', null, 'row');
      const inp = el('input'); inp.type = 'text'; inp.maxLength = 14; inp.value = cfg.players[i]; inp.placeholder = t('playerN', { n: i + 1 });
      inp.setAttribute('aria-label', t('playerN', { n: i + 1 }));
      inp.addEventListener('input', () => (cfg.players[i] = inp.value));
      row.append(avatar(name(i), i), inp);
      if (cfg.players.length > 1) {
        const x = el('button', '×', 'x'); x.type = 'button'; x.setAttribute('aria-label', t('removePlayer', { name: name(i) }));
        x.addEventListener('click', () => { cfg.players.splice(i, 1); renderHome(); });
        row.append(x);
      }
      return row;
    }));
    $('addp').disabled = cfg.players.length >= 8;
    document.querySelectorAll('[data-src]').forEach((b) => b.classList.toggle('sel', b.dataset.src === cfg.source));
    document.querySelectorAll('[data-wl]').forEach((b) => b.classList.toggle('sel', b.dataset.wl === cfg.wordLang));
    $('fieldBox').hidden = cfg.source !== 'field';
    const d = await loadWords(cfg.wordLang);
    $('fields').replaceChildren(...d.fields.map((f) => {
      const b = el('button', f.label[getLang()], 'chip' + (f.id === cfg.field ? ' sel' : '')); b.type = 'button';
      b.addEventListener('click', () => { cfg.field = f.id; renderHome(); });
      return b;
    }));
  }

  async function start() {
    const d = await loadWords(cfg.wordLang);
    const pool = cfg.source === 'field' ? d.fields.find((f) => f.id === cfg.field).words : d.random;
    const words = forcedWord ? Array(ROUNDS).fill(forcedWord) : drawWords(pool, ROUNDS);
    show('game');
    ctrl.dispatch({ type: 'START', players: cfg.players.map((_, i) => name(i)), words });
  }

  // ---------- jeu ----------
  function glow(kind, hold) {
    const g = $('glow');
    clearTimeout(glowTimer);
    g.className = '';
    void g.offsetWidth; // relance l'animation
    g.className = kind;
    if (!hold) glowTimer = setTimeout(() => (g.className = ''), 1200);
  }

  function renderGame(s, p) {
    if (s.phase === 'over') { renderEnd(s); return; }
    if (!p || p.round !== s.round || p.word !== s.word) {
      stage.setWord(s.word);
      $('slot').setAttribute('aria-label', s.word);
    }
    applyI18n($('game'));
    $('round').textContent = t('round', { n: s.round, max: s.rounds });
    const cur = s.players[s.current];
    $('avatar').replaceWith(Object.assign(avatar(cur.name, s.current), { id: 'avatar' }));
    $('who').textContent = t('turnOf', { name: cur.name });
    $('scores').replaceChildren(...s.players.map((pl, i) => {
      const li = el('li', null, i === s.current ? 'cur' : ''); li.append(avatar(pl.name, i), document.createTextNode(pl.name), el('b', String(pl.score))); return li;
    }));
    $('titles').replaceChildren(...(s.cited.length ? s.cited.map((c) => { const li = el('li', '♪ ' + c.title); li.append(el('em', stateName(s, c.player))); return li; }) : [el('li', t('noCited'))]));

    const over = s.phase === 'roundOver';
    $('turnCard').hidden = over;
    $('overCard').hidden = !over;
    const inTurn = s.phase === 'turn';
    $('song').disabled = !inTurn; $('submit').disabled = !inTurn;
    $('spin').hidden = s.phase !== 'checking';
    $('judge').hidden = s.phase !== 'judge';
    $('res').hidden = s.phase !== 'shown';
    $('msg').textContent = s.phase === 'checking' ? t('checking') : s.phase === 'judge' ? t('unknown')
      : inTurn && s.flash === 'absent' ? t('absent', { word: s.word }) : inTurn && s.flash === 'dup' ? t('dup') : '';

    if (s.flashSeq !== lastGlow) { lastGlow = s.flashSeq; if (s.flashSeq) glow('ko'); }
    if (s.phase === 'shown') {
      if (p?.phase !== 'shown') glow('ok', true);
      const r = s.result, c = s.cited[s.cited.length - 1];
      $('rTitle').textContent = r?.status === 'valid' ? `♪ ${r.track || c.title}${r.artist ? ' — ' + r.artist : ''}` : `♪ ${c.title}`;
      const line = $('rLine'); line.replaceChildren();
      if (r?.status === 'valid') {
        const x = splitLine(r.line, s.word);
        line.append(x.before, el('mark', x.match), x.after);
      } else line.textContent = t('judged');
      $('song').value = '';
    } else if (p?.phase === 'shown') $('glow').className = '';
    if (inTurn && p?.phase !== 'turn') { if (s.flash) $('song').select(); $('song').focus(); }

    if (over) {
      $('overTitle').textContent = s.endReason === 'time' ? t('roundOverTime', { name: cur.name }) : t('roundOverRefused');
      $('overWord').textContent = `${t('theWord')} : ${s.word}`;
      $('next').textContent = s.round >= s.rounds ? t('seeResults') : t('nextRound');
    }
    updateTimer();
  }

  function updateTimer() {
    const s = ctrl.getState();
    if (!s) return;
    const ms = s.deadline !== null ? s.deadline - Date.now() : s.remainingMs;
    const sec = Math.max(0, Math.ceil(ms / 1000));
    $('sec').textContent = sec;
    $('sec').classList.toggle('low', sec <= 5);
    $('fill').style.width = `${Math.max(0, Math.min(100, (ms / s.turnMs) * 100))}%`;
    $('bar').className = 'bar' + (sec <= 5 ? ' low' : sec <= 10 ? ' mid' : '');
    $('bar').setAttribute('aria-valuenow', sec);
  }

  // ---------- fin ----------
  function renderEnd(s) {
    show('end');
    applyI18n($('end'));
    $('glow').className = '';
    const w = winners(s);
    $('crown').textContent = '🏆 ' + t(w.length > 1 ? 'winsMany' : 'wins', { names: w.join(' & ') });
    const sorted = s.players.map((pl, i) => ({ ...pl, i })).sort((a, b) => b.score - a.score);
    let rank = 0;
    $('rank').replaceChildren(...sorted.map((pl, k) => {
      if (k === 0 || pl.score !== sorted[k - 1].score) rank = k + 1;
      const li = el('li', null, rank === 1 ? 'cur' : ''); li.append(el('span', `${rank}.`), avatar(pl.name, pl.i), document.createTextNode(pl.name), el('b', String(pl.score))); return li;
    }));
    $('hist').replaceChildren(...ctrl.getRounds().map((r) => {
      const d = el('div'); d.append(el('b', String(r.round)), el('span', r.word),
        el('span', r.cited.length ? r.cited.map((c) => `${s.players[c.player].name} · ${c.title}`).join(' ; ') : t('noTitles')));
      return d;
    }));
  }

  // ---------- événements ----------
  document.querySelectorAll('[data-lang]').forEach((b) => b.addEventListener('click', () => {
    setLang(b.dataset.lang); renderHome();
    const s = ctrl.getState(); if (s) s.phase === 'over' ? renderEnd(s) : renderGame(s, s);
  }));
  document.querySelectorAll('[data-src]').forEach((b) => b.addEventListener('click', () => { cfg.source = b.dataset.src; renderHome(); }));
  document.querySelectorAll('[data-wl]').forEach((b) => b.addEventListener('click', () => { cfg.wordLang = b.dataset.wl; renderHome(); }));
  $('addp').addEventListener('click', () => { if (cfg.players.length < 8) { cfg.players.push(''); renderHome(); } });
  $('play').addEventListener('click', start);
  $('again').addEventListener('click', start);
  $('menu').addEventListener('click', () => { ctrl.stop(); show('home'); renderHome(); });
  $('quit').addEventListener('click', () => { ctrl.stop(); $('glow').className = ''; show('home'); renderHome(); });
  $('form').addEventListener('submit', (e) => { e.preventDefault(); ctrl.dispatch({ type: 'SUBMIT', title: $('song').value }); });
  $('accept').addEventListener('click', () => ctrl.dispatch({ type: 'JUDGE', ok: true }));
  $('refuse').addEventListener('click', () => ctrl.dispatch({ type: 'JUDGE', ok: false }));
  $('next').addEventListener('click', () => ctrl.dispatch({ type: 'NEXT' }));

  // chrono : échéance, pas décompte ; onglet caché → pause
  setInterval(() => { ctrl.dispatch({ type: 'TICK' }); updateTimer(); }, 100);
  document.addEventListener('visibilitychange', () => ctrl.dispatch({ type: document.hidden ? 'PAUSE' : 'RESUME' }));

  renderHome();
  if (forcedWord) start();
  return ctrl;
}
