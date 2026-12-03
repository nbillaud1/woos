import { createController } from '../controller.js';
import { searchLyrics } from '../lyrics/client.js';
import { createSuggester } from '../lyrics/suggest.js';
import { searchDeezer, searchItunes } from '../lyrics/deezer.js';
import { splitLine } from '../lyrics/match.js';
import { winners, podium } from '../core/game.js';
import { drawWords } from '../core/words.js';
import { SHOWN_MS } from '../core/game.js';
import { t, setLang, getLang, applyI18n } from '../i18n/index.js';
import { createAudio, createTicker } from '../audio/index.js';
import { fetchTheme } from '../words/theme.js';
import { createStore, soundOr, turnSecOr, roundsOr, stepRounds, themeOr, themeWordsOr, shortInfo, validSettings, validLists, validCurrent, addHistory, snapshotGame } from '../store/storage.js';
import { $, el, avatar, trophy, COLORS, crossIcon } from './dom.js';
import { pale, inkOn, dark } from '../core/color.js';
import { initEditor } from './editor.js';
import { initHistory } from './history.js';
import { initCombo } from './combo.js';

const loaders = { fr: () => import('../data/fr.json'), en: () => import('../data/en.json'), es: () => import('../data/es.json') };
const dataCache = {};
const loadWords = async (l) => (dataCache[l] ??= (await loaders[l]()).default);

export function initApp({ stage, debug = false, forcedWord = null }) {
  const warn = (kind) => { $('warn').textContent = t(kind === 'quota' ? 'warnQuota' : 'warnUnavailable'); $('warn').hidden = false; };
  const store = createStore(undefined, warn);
  const audio = createAudio();
  const tick = createTicker((n) => audio.play('tick', n));
  store.migrate();
  if (!store.available()) warn('unavailable');

  // source : 'random' | 'field' | 'list' ; field = id du champ ; listId = id de la liste perso (réglage `source:{type,id}`)
  const cfg = { wordLang: 'fr', source: 'random', field: 'love', listId: null, players: ['', '', ''], turnSec: 30, rounds: 20,
    theme: '', themeWords: [], searching: false, searched: false }; // thème : texte cherché, mots gardés (× les retire)
  const saved = store.load('settings', null, validSettings);
  if (saved) {
    audio.mute(!soundOr(saved.sound));
    cfg.turnSec = turnSecOr(saved.turnSec); cfg.rounds = roundsOr(saved.rounds);
    if (['fr', 'en', 'es'].includes(saved.wordLang)) cfg.wordLang = saved.wordLang;
    if (['random', 'field', 'list', 'theme'].includes(saved.source?.type)) {
      cfg.source = saved.source.type;
      if (cfg.source === 'field' && saved.source.id) cfg.field = saved.source.id;
      if (cfg.source === 'list') cfg.listId = saved.source.id ?? null;
      if (cfg.source === 'theme') { cfg.theme = themeOr(saved.source.id); cfg.themeWords = themeWordsOr(saved.themeWords); cfg.searched = !!cfg.theme; }
    }
    const pl = saved.players.slice(0, 8).map((n) => n.slice(0, 14));
    if (pl.length) cfg.players = pl;
    setLang(saved.uiLang === 'en' ? 'en' : 'fr');
  }
  let lists = store.load('lists', [], validLists);
  let history = store.load('history', [], Array.isArray);
  const saveLists = (l) => { lists = l; store.save('lists', lists); renderHome(); };
  const saveCfg = () => store.save('settings', { uiLang: getLang(), wordLang: cfg.wordLang,
    source: { type: cfg.source, id: cfg.source === 'field' ? cfg.field : cfg.source === 'list' ? cfg.listId : cfg.source === 'theme' ? cfg.theme : null }, themeWords: cfg.themeWords, players: cfg.players, turnSec: cfg.turnSec, rounds: cfg.rounds, sound: !audio.isMuted() });
  const curList = () => (cfg.source === 'list' ? lists.find((l) => l.id === cfg.listId) : null);
  let meta = null; // réglages de la partie en cours (pour l'historique, y compris après reprise)
  let lastGlow = 0, glowTimer = 0;
  let dups = [], dupRound = 0, dupSeq = 0; // doublons refusés du tour (affichage barré seulement, non sauvegardés)

  const combo = initCombo($('song'), $('sugList'));
  const suggester = createSuggester(searchLyrics, { sources: [searchDeezer, searchItunes] });
  let sugKey = ''; // manche déjà interrogée (une seule recherche par fin de manche)
  const ctrl = createController({ search: searchLyrics, debug, onState: (s, p) => { renderGame(s, p); persist(s, p); } });

  // Après chaque étape : partie en cours sauvegardée (sans paroles) ; à la fin : historique, puis effacement.
  function persist(s, p) {
    if (s.phase !== 'over') { store.save('current', { ...snapshotGame(s, ctrl.getRounds(), Date.now()), meta }); return; }
    if (p?.phase !== 'over' && meta) {
      history = addHistory(history, { date: new Date().toISOString(), wordLang: meta.wordLang, source: meta.source, rounds: s.rounds, turnSec: Math.round(s.turnMs / 1000),
        players: s.players.map(({ name, score }) => ({ name, score })), winners: winners(s) });
      store.save('history', history);
    }
    store.remove('current');
  }
  const name = (i) => cfg.players[i].trim() || t('playerN', { n: i + 1 });
  const stateName = (s, i) => s.players[i].name;

  function show(id) {
    document.querySelectorAll('.screen').forEach((e) => e.classList.toggle('on', e.id === id));
    $('hero').classList.toggle('three', stage.hasFont());
    if (id === 'home') { lastPc = ''; stage.setTint(''); stage.setSlot($('hslot')); stage.setWord('wOOs', true); }
    else if (id === 'game') stage.setSlot($('slot'));
    else stage.setWord('');
    audio.music(id !== 'end'); // fanfare seule sur l'écran de fin
  }
  document.addEventListener('woos:font', () => { if ($('home').classList.contains('on')) show('home'); });

  // ---------- accueil ----------
  function openSettings(open) { $('setCard').hidden = !open; $('gearBtn').hidden = open; $('gearBtn').setAttribute('aria-expanded', String(open)); }
  async function renderHome() {
    applyI18n();
    document.querySelectorAll('[data-lang]').forEach((b) => b.classList.toggle('on', b.dataset.lang === getLang()));
    const pl = $('plist');
    pl.replaceChildren(...cfg.players.map((_, i) => {
      const row = el('div', null, 'row');
      const inp = el('input'); inp.type = 'text'; inp.maxLength = 14; inp.value = cfg.players[i]; inp.placeholder = t('playerN', { n: i + 1 });
      inp.setAttribute('aria-label', t('playerN', { n: i + 1 }));
      inp.addEventListener('input', () => { cfg.players[i] = inp.value; saveCfg(); });
      row.append(avatar(name(i), i), inp);
      if (cfg.players.length > 1) {
        const x = el('button', null, 'x'); x.type = 'button'; x.append(crossIcon()); // croix SVG : centrage exact x.setAttribute('aria-label', t('removePlayer', { name: name(i) }));
        x.addEventListener('click', () => { cfg.players.splice(i, 1); renderHome(); });
        row.append(x);
      }
      return row;
    }));
    $('addp').disabled = cfg.players.length >= 8;
    document.querySelectorAll('[data-src]').forEach((b) => { const on = b.dataset.src === cfg.source; b.classList.toggle('sel', on); b.setAttribute('aria-selected', String(on)); b.tabIndex = on ? 0 : -1; }); // onglets
    document.querySelectorAll('[data-wl]').forEach((b) => b.classList.toggle('sel', b.dataset.wl === cfg.wordLang));
    $('fieldBox').hidden = cfg.source !== 'field';
    $('listBox').hidden = cfg.source !== 'list';
    $('themeBox').hidden = cfg.source !== 'theme';
    $('wlBox').hidden = cfg.source === 'list'; // une liste perso a sa propre langue
    $('lists').replaceChildren(...lists.map((l) => { const o = el('option', `${l.name} (${l.lang.toUpperCase()})`); o.value = l.id; return o; })); // liste déroulante
    if (lists.length) $('lists').value = curList()?.id ?? lists[0].id; // sans choix valide, la 1re liste est celle jouée (resolveSource)
    $('listWrap').hidden = !lists.length; $('listNone').hidden = !!lists.length;
    $('turnDown').disabled = cfg.turnSec <= 10; $('turnUp').disabled = cfg.turnSec >= 90;
    $('turnOut').textContent = t('nSec', { n: cfg.turnSec });
    $('roundsDown').disabled = cfg.rounds <= 5; $('roundsUp').disabled = cfg.rounds >= 30;
    $('roundsOut').textContent = t('nRounds', { n: cfg.rounds });
    $('themeMsg').textContent = cfg.searching ? t('themeSearching') : cfg.source === 'theme' && !cfg.themeWords.length ? (cfg.searched ? t('themeNone') : '') : '';
    $('themeWords').replaceChildren(...cfg.themeWords.map((w) => {
      const c = el('span', w, 'chip'), x = el('button', '×', 'x'); x.type = 'button'; x.setAttribute('aria-label', t('removeWord', { word: w }));
      x.addEventListener('click', () => { cfg.themeWords = cfg.themeWords.filter((k) => k !== w); renderHome(); });
      c.append(x); return c;
    }));
    saveCfg();
    const { pool, list, wordLang } = await resolveSource();
    const have = new Set(pool).size, { short, fit } = shortInfo(have, cfg.rounds);
    const msg = !short || (cfg.source === 'theme' && !have) ? '' : t(have < 5 ? 'tooFew' : 'tooShort', { have, n: cfg.rounds }); // thème vide : le message du champ suffit
    $('shortMsg').hidden = !msg; $('shortMsg').textContent = msg;
    $('playN').hidden = !fit; $('playN').textContent = t('playN', { n: fit });
    $('playN').onclick = () => { cfg.rounds = fit; renderHome(); };
    $('play').disabled = short; // choix : « Jouer » désactivé, pas de plafonnement silencieux
    if (short) openSettings(true); // sinon « Jouer » grisé sans explication visible
    const d = await loadWords(cfg.wordLang);
    $('fields').replaceChildren(...d.fields.map((f) => { const o = el('option', f.label[getLang()]); o.value = f.id; return o; })); // liste déroulante
    $('fields').value = cfg.field;
    const src = list ? list.name : cfg.source === 'theme' ? cfg.theme || t('srcTheme') : cfg.source === 'field' ? d.fields.find((f) => f.id === cfg.field).label[getLang()] : t('srcRandom');
    $('recap').textContent = [src, wordLang.toUpperCase(), t('nSec', { n: cfg.turnSec }), t('nRounds', { n: cfg.rounds })].join(' · ');
  }

  async function resolveSource() {
    let list = curList();
    if (cfg.source === 'list' && !list) { if (lists.length) list = lists[0]; else cfg.source = 'random'; } // liste supprimée
    const wordLang = list ? list.lang : cfg.wordLang;
    const d = await loadWords(wordLang);
    const pool = list ? list.words : cfg.source === 'theme' ? cfg.themeWords : cfg.source === 'field' ? d.fields.find((f) => f.id === cfg.field).words : d.random;
    return { list, wordLang, pool };
  }

  async function start() {
    const { list, wordLang, pool } = await resolveSource();
    if (new Set(pool).size < cfg.rounds && !forcedWord) return; // « Jouer » est déjà désactivé ; garde-fou
    meta = { wordLang, source: list ? { type: 'list', id: list.id, name: list.name } : { type: cfg.source, id: cfg.source === 'field' ? cfg.field : cfg.source === 'theme' ? cfg.theme : null } };
    dups = []; dupSeq = 0;
    const words = forcedWord ? Array(cfg.rounds).fill(forcedWord) : drawWords(cfg.source === 'theme' ? pool.slice(0, cfg.rounds * 2) : pool, cfg.rounds); // thème : tirage parmi les plus courants (liste triée)
    show('game');
    ctrl.dispatch({ type: 'START', players: cfg.players.map((_, i) => name(i)), words, turnMs: cfg.turnSec * 1000 });
  }

  // ---------- reprise ----------
  const current = store.load('current', null, validCurrent);
  function resume() {
    const { state, rounds } = current;
    meta = current.meta ?? { wordLang: cfg.wordLang, source: { type: 'random', id: null } };
    show('game');
    ctrl.restore(state.phase === 'shown' ? { ...state, until: Date.now() + SHOWN_MS } : state, rounds);
    ctrl.dispatch({ type: 'RESUME' }); // le chrono était figé à la sauvegarde
    $('resume').hidden = true;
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

  let lastPc = '';
  // Changement de joueur : une bande diagonale à sa couleur, avec son icône, traverse l'écran de gauche à droite et
  // dévoile derrière elle l'écran à ses couleurs (View Transitions ; la bande a son propre calque au-dessus).
  // Sans View Transitions ou en reduced-motion : changement instantané. La nouvelle vue reste vivante (saisie, 3D).
  function reveal(paint, pc, av) {
    if (!document.startViewTransition || matchMedia('(prefers-reduced-motion: reduce)').matches) return paint();
    const band = $('band'), stripe = band.firstElementChild;
    const vt = document.startViewTransition(() => { paint(); stripe.style.background = pale(pc); stripe.replaceChildren(av); band.hidden = false; });
    vt.ready.then(() => {
      const w = innerWidth, h = innerHeight, sw = stripe.offsetWidth, s = Math.tan(Math.PI / 10) * h / 2; // pente : skewX(-18deg)
      const x0 = -(sw / 2 + s + 10), x1 = w + sw / 2 + s + 10, opt = { duration: 950, easing: 'ease-in-out' };
      stripe.animate({ transform: [`translateX(${x0 - sw / 2}px) skewX(-18deg)`, `translateX(${x1 - sw / 2}px) skewX(-18deg)`] }, opt);
      const poly = (x) => `polygon(0 0, ${x + s}px 0, ${x - s}px ${h}px, 0 ${h}px)`; // bord du dévoilement = milieu de la bande
      document.documentElement.animate({ clipPath: [poly(x0), poly(x1)] }, { ...opt, pseudoElement: '::view-transition-new(root)' });
    }).catch(() => {});
    vt.finished.finally(() => { band.hidden = true; });
  }
  function renderGame(s, p) {
    if (s.phase === 'over') { suggester.cancel(); sugKey = ''; renderEnd(s); if (p?.phase !== 'over') audio.play('fanfare'); return; }
    const pc = COLORS[s.current % 8], tc = $('game').style; // couleur du joueur sur tout l'écran de jeu : mot 3D, zone de réponse, fin de tour, scores, titres
    const paint = () => { tc.setProperty('--pc', pc); tc.setProperty('--pc-pale', pale(pc)); tc.setProperty('--pc-ink', inkOn(pc)); tc.setProperty('--pc-dark', dark(pc)); stage.setTint(pc); };
    if (lastPc && pc !== lastPc) reveal(paint, pc, avatar(s.players[s.current].name, s.current)); else paint(); // changement de joueur : bande diagonale
    lastPc = pc;
    if (!p || p.round !== s.round || p.word !== s.word) {
      stage.setWord(s.word);
      $('slot').setAttribute('aria-label', s.word);
    }
    if (s.round !== dupRound) { dups = []; dupRound = s.round; }
    if (s.flash === 'dup' && s.flashSeq !== dupSeq) { dupSeq = s.flashSeq; dups.push({ title: $('song').value.trim(), who: s.players[s.current].name }); }
    applyI18n($('game'));
    $('game').classList.toggle('shown', s.phase === 'shown');
    $('form').hidden = s.phase === 'shown'; // le résultat vert reste visible sans défiler
    $('round').textContent = t('round', { n: s.round, max: s.rounds });
    const cur = s.players[s.current];
    $('avatar').replaceWith(Object.assign(avatar(cur.name, s.current), { id: 'avatar' }));
    $('who').textContent = t('turnOf', { name: cur.name });
    $('scores').replaceChildren(...s.players.map((pl, i) => {
      const li = el('li', null, i === s.current ? 'cur' : ''); li.append(avatar(pl.name, i), document.createTextNode(pl.name), el('b', String(pl.score))); return li;
    }));
    const dupLis = dups.map((d) => { const li = el('li', '♪ ' + d.title, 'no'); li.append(el('em', d.who)); return li; }); // nom figé à la tentative
    $('titles').replaceChildren(...(s.cited.length || dupLis.length ? [...s.cited.map((c) => { const li = el('li', '♪ ' + c.title + (c.artist ? ' — ' + c.artist : '')); li.append(el('em', stateName(s, c.player))); return li; }), ...dupLis] : [el('li', t('noCited'))]));

    const over = s.phase === 'roundOver';
    $('turnCard').hidden = over;
    $('overCard').hidden = !over;
    const inTurn = s.phase === 'turn';
    if (!inTurn) combo.cancel();
    $('song').disabled = !inTurn; $('submit').disabled = !inTurn;
    $('spin').hidden = s.phase !== 'checking';
    $('judge').hidden = s.phase !== 'judge';
    $('res').hidden = s.phase !== 'shown';
    $('msg').textContent = s.phase === 'checking' ? t('checking') : s.phase === 'judge' ? t('unknown')
      : inTurn && s.flash === 'absent' ? t('absent', { word: s.word }) : inTurn && s.flash === 'dup' ? t('dup') : '';

    if (s.flashSeq !== lastGlow) { lastGlow = s.flashSeq; if (s.flashSeq) { glow('ko'); audio.play('red'); } }
    if (s.phase === 'shown') {
      if (p?.phase !== 'shown') { glow('ok', true); audio.play('green'); }
      const r = s.result, c = s.cited[s.cited.length - 1];
      $('rTitle').textContent = r?.status === 'valid' ? `♪ ${r.track || c.title}${r.artist ? ' — ' + r.artist : ''}` : `♪ ${c.title}`;
      const line = $('rLine'); line.replaceChildren();
      if (r?.status === 'valid') {
        const x = r.line ? splitLine(r.line, s.word) : null;
        if (r.line) line.append(x.before, el('mark', x.match), x.after); // la ligne n'est pas sauvegardée : absente après une reprise
      } else line.textContent = t('judged');
      $('song').value = '';
    } else if (p?.phase === 'shown') $('glow').className = '';
    if (!over) { suggester.cancel(); sugKey = ''; }
    if (inTurn && p?.phase !== 'turn') { combo.reset(); if (s.flash) $('song').select(); $('song').focus(); }

    if (over) {
      if (p?.phase !== 'roundOver') audio.play('over');
      $('overTitle').textContent = s.endReason === 'time' ? t('roundOverTime', { name: cur.name }) : t('roundOverRefused');
      $('overWord').textContent = `${t('theWord')} : ${s.word}`;
      $('overWord').hidden = !$('overRes').hidden; // la suggestion remplace « Le mot était »
      const key = `${s.round}|${s.word}`;
      if (key !== sugKey) {
        sugKey = key;
        $('overRes').hidden = true; $('overSug').hidden = false; $('overSugT').textContent = t('suggesting');
        suggester.start(s.word, s.cited.map((c) => c.title), (sg) => {
          $('overSug').hidden = true;
          if (!sg) return; // rien, erreur ou délai : « Le mot était » reste
          const x = splitLine(sg.line, s.word);
          $('overWord').hidden = true;
          $('oTitle').textContent = `${t('suggestion')} : ${sg.title}${sg.artist ? ' — ' + sg.artist : ''}`;
          $('oLine').replaceChildren(x.before, el('mark', x.match), x.after);
          $('overRes').hidden = false;
        });
      }
      $('next').textContent = s.round >= s.rounds ? t('seeResults') : t('nextRound');
    }
    updateTimer();
  }

  function updateTimer() {
    const s = ctrl.getState();
    if (!s) return;
    const ms = s.deadline !== null ? s.deadline - Date.now() : s.remainingMs;
    const sec = Math.max(0, Math.ceil(ms / 1000));
    tick(sec, s.phase === 'turn' && s.deadline !== null);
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
    $('crown').replaceChildren(trophy(), ' ' + t(w.length > 1 ? 'winsMany' : 'wins', { names: w.join(' & ') }));
    $('podium').replaceChildren(...podium(s.players).map((st, k) => {
      const d = el('div', null, `step p${k + 1}`), names = el('span', st.players.map((p) => p.name).join(' & '), 'pn');
      const av = el('span', null, 'avs'); av.append(...st.players.map((p) => avatar(p.name, p.i)));
      d.append(av, names, el('big', String(st.score))); return d;
    })); // ordre visuel 2-1-3 réglé en CSS (order), l'ordre du DOM reste 1-2-3
    $('rankCard').hidden = s.players.length <= 3;
    const sorted = s.players.map((pl, i) => ({ ...pl, i })).sort((a, b) => b.score - a.score);
    let rank = 0;
    $('rank').replaceChildren(...sorted.map((pl, k) => {
      if (k === 0 || pl.score !== sorted[k - 1].score) rank = k + 1;
      const li = el('li', null, rank === 1 ? 'cur' : ''); li.append(el('span', `${rank}.`), avatar(pl.name, pl.i), document.createTextNode(pl.name), el('b', String(pl.score))); return li;
    }));
    $('hist').replaceChildren(...ctrl.getRounds().map((r) => {
      const d = el('div'); d.append(el('b', String(r.round)), el('span', r.word, 'pill2'),
        el('span', r.cited.length ? r.cited.map((c) => `${s.players[c.player].name} · ${c.title}`).join(' ; ') : t('noTitles'), r.cited.length ? 'tt' : 'tt none'));
      return d;
    }));
  }

  // ---------- événements ----------
  document.querySelectorAll('[data-lang]').forEach((b) => b.addEventListener('click', () => {
    setLang(b.dataset.lang); renderHome(); hist.render(); syncSnd();
    const s = ctrl.getState(); if (s) s.phase === 'over' ? renderEnd(s) : renderGame(s, s);
  }));
  const stepTurn = (d) => { cfg.turnSec = turnSecOr(Math.min(90, Math.max(10, cfg.turnSec + d))); renderHome(); }; // renderHome sauvegarde déjà
  $('turnDown').addEventListener('click', () => stepTurn(-5));
  $('turnUp').addEventListener('click', () => stepTurn(5));
  $('roundsDown').addEventListener('click', () => { cfg.rounds = stepRounds(cfg.rounds, -1); renderHome(); });
  $('roundsUp').addEventListener('click', () => { cfg.rounds = stepRounds(cfg.rounds, 1); renderHome(); });
  // thème : une recherche par clic ou Entrée, jamais pendant la frappe ; cache de session par langue + thème
  const themeCache = new Map();
  let themeCtl = null;
  async function searchTheme() {
    const q = $('themeIn').value.trim().slice(0, 40), lang = cfg.wordLang;
    if (!q) return;
    themeCtl?.abort();
    const ctl = (themeCtl = new AbortController());
    cfg.theme = q; cfg.searching = true; cfg.searched = true; cfg.themeWords = []; renderHome();
    const key = `${lang}|${q.toLowerCase()}`;
    const words = themeCache.get(key) ?? await fetchTheme(q, lang, { signal: ctl.signal });
    if (ctl.signal.aborted) return; // une recherche plus récente a pris la main
    if (words.length) themeCache.set(key, words);
    cfg.themeWords = words; cfg.searching = false; renderHome();
  }
  $('themeGo').addEventListener('click', searchTheme);
  $('themeIn').addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); searchTheme(); } });
  $('themeIn').addEventListener('input', (e) => { const v = e.target.value.replace(/[^\p{L}]+/gu, ''); if (v !== e.target.value) e.target.value = v; }); // un seul mot : lettres seulement (ni espace, ni tiret, ni apostrophe)
  document.querySelectorAll('[data-src]').forEach((b) => b.addEventListener('click', () => { cfg.source = b.dataset.src; renderHome(); }));
  $('src').addEventListener('keydown', (e) => { // onglets : flèches gauche/droite, Début/Fin
    const tabs = [...$('src').querySelectorAll('[data-src]')], i = tabs.indexOf(document.activeElement);
    const j = { ArrowRight: i + 1, ArrowLeft: i - 1, Home: 0, End: tabs.length - 1 }[e.key];
    if (i < 0 || j === undefined) return;
    e.preventDefault(); const t = tabs[(j + tabs.length) % tabs.length]; cfg.source = t.dataset.src; renderHome(); t.focus();
  });
  document.querySelectorAll('[data-wl]').forEach((b) => b.addEventListener('click', () => { cfg.wordLang = b.dataset.wl; if (cfg.source === 'theme' && cfg.theme) { $('themeIn').value = cfg.theme; searchTheme(); } else renderHome(); }));
  $('lists').addEventListener('change', (e) => { cfg.listId = e.target.value; renderHome(); });
  $('fields').addEventListener('change', (e) => { cfg.field = e.target.value; renderHome(); });
  $('addp').addEventListener('click', () => { if (cfg.players.length < 8) { cfg.players.push(''); renderHome(); } });
  $('play').addEventListener('click', start);
  $('again').addEventListener('click', start);
  $('menu').addEventListener('click', () => { ctrl.stop(); show('home'); renderHome(); });
  $('quit').addEventListener('click', () => { ctrl.stop(); store.remove('current'); $('glow').className = ''; show('home'); renderHome(); });
  $('form').addEventListener('submit', (e) => { e.preventDefault(); combo.cancel(); ctrl.dispatch({ type: 'SUBMIT', title: $('song').value, artist: combo.chosen()?.artist ?? '' }); });
  $('accept').addEventListener('click', () => ctrl.dispatch({ type: 'JUDGE', ok: true }));
  $('refuse').addEventListener('click', () => ctrl.dispatch({ type: 'JUDGE', ok: false }));
  $('next').addEventListener('click', () => ctrl.dispatch({ type: 'NEXT' }));

  // chrono : échéance, pas décompte ; onglet caché → pause
  setInterval(() => { ctrl.dispatch({ type: 'TICK' }); updateTimer(); }, 100);
  document.addEventListener('visibilitychange', () => { audio.hidden(document.hidden); ctrl.dispatch({ type: document.hidden ? 'PAUSE' : 'RESUME' }); });

  // ---------- son ----------
  // Icône pop : haut-parleur jaune cerné d'encre ; ondes si le son est actif, croix rouge s'il est coupé (SVG statique, aucune donnée externe).
  const speaker = (on) => `<svg class="ico" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path class="body" d="M3.5 9.5h4l5-4v13l-5-4h-4z"/>${on ? '<path d="M16 9.5a3.5 3.5 0 0 1 0 5M18.5 6.5a7 7 0 0 1 0 11"/>' : '<path class="x" d="M16 9.5l5 5M21 9.5l-5 5"/>'}</svg>`;
  $('gearBtn').addEventListener('click', () => { openSettings(true); $('setClose').focus(); });
  $('setClose').addEventListener('click', () => { openSettings(false); $('gearBtn').focus(); });
  const syncSnd = () => { const m = audio.isMuted(); for (const b of [$('snd'), $('sndG')]) { b.innerHTML = speaker(!m); b.setAttribute('aria-pressed', String(m)); b.setAttribute('aria-label', t(m ? 'soundOn' : 'soundOff')); } };
  for (const id of ['snd', 'sndG']) $(id).addEventListener('click', () => { audio.mute(!audio.isMuted()); syncSnd(); saveCfg(); }); // aussi pendant la partie
  // le premier geste débloque l'audio ; petit « pop » sur les boutons et pastilles (pas sur la saisie de texte)
  document.addEventListener('pointerdown', () => audio.unlock(), { capture: true });
  document.addEventListener('keydown', () => audio.unlock(), { capture: true });
  document.addEventListener('click', (e) => { if (e.target.closest?.('button')) audio.play('pop'); });
  syncSnd();

  // ---------- listes et historique ----------
  const sourceLabel = async (src, wl) => {
    if (src.type === 'list') return src.name;
    if (src.type === 'theme') return t('themeOf', { theme: String(src.id ?? '') });
    if (src.type === 'field') return (await loadWords(wl)).fields.find((f) => f.id === src.id)?.label[getLang()] ?? src.id;
    return t('srcRandom');
  };
  const hist = initHistory({ getHistory: () => history, clearHistory: () => { history = []; store.save('history', history); }, sourceLabel, onBack: () => { show('home'); } });
  const editor = initEditor({ getLists: () => lists, saveLists, getWordLang: () => cfg.wordLang, onBack: () => { show('home'); renderHome(); } });
  $('toEditor').addEventListener('click', () => { show('editor'); editor.open(); });
  $('toHistory').addEventListener('click', () => { show('history'); hist.open(); });
  $('resYes').addEventListener('click', resume);
  $('resNo').addEventListener('click', () => { store.remove('current'); $('resume').hidden = true; });

  $('themeIn').value = cfg.theme;
  renderHome();
  show('home');
  $('resume').hidden = !current;
  if (forcedWord) start();
  return ctrl;
}
