import { connect } from '../online/client.js';
import { makeCode, cleanCode } from '../../worker/src/protocol.js';
import { t, applyI18n } from '../i18n/index.js';
import { $, el, avatar } from './dom.js';

// Salons en ligne : fenêtre « rejoindre », écran « salle d'attente », session WebSocket. L'état de la partie est géré par app.js (crochets `h`).
const CROWN = '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M3 8l4.5 4L12 5l4.5 7L21 8l-2 11H5z" fill="var(--yellow)" stroke="var(--ink)" stroke-width="2" stroke-linejoin="round"/></svg>'; // icône d'hôte

export function initOnline(h) {
  let conn = null, role = null, code = '', members = [], me = 0, recap = '', short = false, joined = false, inLobby = false;
  const isHost = () => role === 'host';
  const hostOf = () => members.find((m) => m.host)?.name ?? '';
  const homeMsg = (txt) => { $('roomMsg').textContent = txt; $('roomMsg').hidden = !txt; };
  const toHome = (txt) => { restoreSettings(); h.show('home'); h.renderHome(); homeMsg(txt); };
  const errText = (r) => ({ notfound: 'errNotFound', full: 'errFull', exists: 'errConn', name: 'errNoName', unreachable: 'errConn' }[r] ?? 'errConn');

  // La carte Réglages de l'accueil est déplacée dans la salle d'attente le temps de « Modifier », puis remise à sa place.
  function restoreSettings() {
    const c = $('setCard');
    if (c.parentElement.id === 'lobSet') { document.querySelector('.grid2').insertBefore(c, document.querySelector('.grid2 .cta')); h.openSettings(false); }
  }

  function renderLobby() {
    applyI18n($('lobby'));
    const host = isHost();
    $('lobCode').textContent = code;
    $('lobWho').innerHTML = host ? CROWN : ''; $('lobWho').append(t(host ? 'hostNote' : 'guestNote')); // couronne devant « Créateur »
    $('lobLeave').textContent = t(host ? 'closeRoom' : 'quit');
    $('lobHost').hidden = !host; $('lobGuest').hidden = host;
    $('lobWait').textContent = t('guestWait', { name: hostOf() }); $('lobWait').hidden = host;
    $('lobCount').textContent = t('membersN', { n: members.length });
    $('lobMembers').replaceChildren(...members.map((m, i) => {
      const li = el('li'); li.append(avatar(m.name, i), document.createTextNode(m.id === me ? `${m.name} ${t('you')}` : m.name));
      if (m.host) { // icône d'hôte (couronne) au lieu d'une pastille ; le texte reste pour les lecteurs d'écran
        const c = el('span', null, 'hosticon'); c.title = t('hostBadge'); c.setAttribute('role', 'img'); c.setAttribute('aria-label', t('hostBadge'));
        c.innerHTML = CROWN;
        li.append(c);
      }
      return li;
    }));
    $('lobRecap').textContent = recap;
    $('lobMod').hidden = !host || !$('setCard').hidden; $('lobRecapCard').hidden = host && !$('setCard').hidden; // pas deux cartes Réglages pendant l'édition
    $('lobGo').hidden = !host; $('lobSetBox').hidden = !host;
    $('lobGo').disabled = !host || short || members.length < 2;
    $('lobNeed').hidden = !host || members.length >= 2;
  }

  function sendLobby() { if (isHost() && inLobby) conn?.send('state', { kind: 'lobby', recap }); }

  function open(opts, onJoined) {
    conn?.close(); joined = false; members = [];
    conn = connect(opts, {
      onMembers(ms, you) {
        members = ms;
        if (you) { me = you; joined = true; role = opts.create ? 'host' : 'guest'; code = opts.code; recap = h.recap(); inLobby = true; homeMsg(''); onJoined(); }
        if (isHost()) { if (inLobby) sendLobby(); else h.onMembers(ms); } // l'hôte renvoie l'état courant aux nouveaux arrivants
        if ($('lobby').classList.contains('on')) renderLobby();
      },
      onState(d) { // invité
        if (d.kind === 'lobby') { recap = String(d.recap ?? ''); if (!$('lobby').classList.contains('on')) { h.onLobby(); h.show('lobby'); } renderLobby(); }
        else if (d.kind === 'game' && d.s && Array.isArray(d.roster)) h.onGame(d);
      },
      onAction: (from, d) => h.onAction(from, d),
      onFail(reason) {
        const wasIn = joined, who = hostOf();
        conn = null; role = null; joined = false;
        if (!wasIn) { // refus à l'entrée
          if (opts.create && reason === 'exists' && (opts.retry ?? 0) < 5) return create(opts.retry + 1);
          if (opts.create) return toHome(t(errText(reason)));
          $('joinErrT').textContent = t(errText(reason)); $('joinErrD').textContent = t(reason === 'notfound' ? 'errNotFoundD' : reason === 'full' ? 'errFullD' : 'errConnD'); $('joinErr').hidden = false;
          $('joinGo').disabled = false; return;
        }
        h.onEnd();
        toHome(reason === 'closed' ? t('hostLeft', { name: who }) : t('connLost'));
      },
    });
  }

  function create(retry = 0) {
    homeMsg(''); $('roomCreate').disabled = true;
    open({ code: makeCode(), name: h.hostName(), create: true, retry }, () => { $('roomCreate').disabled = false; h.show('lobby'); renderLobby(); $('lobCode').focus(); });
    setTimeout(() => ($('roomCreate').disabled = false), 4000);
  }
  function join() {
    const c = cleanCode($('joinCode').value), n = $('joinName').value.trim();
    $('joinErr').hidden = true;
    if (c.length < 4 || !n) { $('joinErrT').textContent = t(c.length < 4 ? 'errCode' : 'errNoName'); $('joinErrD').textContent = ''; $('joinErr').hidden = false; return; }
    $('joinGo').disabled = true;
    open({ code: c, name: n, create: false }, () => { $('joinGo').disabled = false; $('join').close(); h.show('lobby'); renderLobby(); });
  }
  function leave() { conn?.close(); conn = null; role = null; joined = false; h.onEnd(); toHome(''); }

  function openJoin(c = '') {
    $('joinErr').hidden = true; $('joinGo').disabled = false;
    $('joinCode').value = cleanCode(c);
    if (!$('joinName').value) $('joinName').value = h.hostName().replace(/^Joueur \d+$|^Player \d+$/, '');
    applyI18n($('join')); if (!$('join').open) $('join').showModal();
    (c ? $('joinName') : $('joinCode')).focus();
  }

  $('roomCreate').addEventListener('click', () => create());
  $('roomJoin').addEventListener('click', () => openJoin());
  $('joinBack').addEventListener('click', () => $('join').close());
  $('join').addEventListener('close', () => { if (!joined) { conn?.close(); conn = null; } $('roomJoin').focus(); }); // fermeture (croix, Échap) : tentative en cours abandonnée
  $('joinCode').addEventListener('input', (e) => { const v = cleanCode(e.target.value); if (v !== e.target.value) e.target.value = v; });
  $('joinForm').addEventListener('submit', (e) => { e.preventDefault(); join(); });
  $('lobLeave').addEventListener('click', leave);
  $('lobGo').addEventListener('click', () => { restoreSettings(); inLobby = false; h.startGame(members); });
  $('lobMod').addEventListener('click', () => { $('lobSet').append($('setCard')); h.openSettings(true); $('gearBtn').hidden = true; renderLobby(); $('setClose').focus(); });
  $('setClose').addEventListener('click', () => { if ($('lobby').classList.contains('on')) { $('gearBtn').hidden = true; renderLobby(); $('lobMod').focus(); } });
  $('lobCopy').addEventListener('click', async () => {
    const link = `${location.origin}${location.pathname}?salon=${code}`;
    try { await navigator.clipboard.writeText(link); $('lobCopied').textContent = t('copied'); } catch { $('lobCopied').textContent = link; }
  });

  // shortcut: site publié sans serveur de salons déployé (pas de VITE_ROOMS_URL) → onglet Salon masqué ; à retirer une fois le Worker en ligne
  if (import.meta.env.PROD && !import.meta.env.VITE_ROOMS_URL) $('tabR').hidden = true;
  // lien ?salon=CODE : ouvre « Rejoindre » avec le code déjà rempli, puis l'enlève de l'adresse (un rechargement ne rouvre pas un vieux salon)
  const link = cleanCode(new URLSearchParams(location.search).get('salon'));
  if (link.length === 4) queueMicrotask(() => openJoin(link));
  if (location.search.includes('salon=')) history.replaceState(null, '', location.pathname);

  return {
    active: () => !!conn && joined, isHost, me: () => me, send: (type, data) => conn?.send(type, data), leave,
    // recap/short viennent de renderHome ; l'hôte renvoie le récapitulatif aux invités quand il change
    refresh(s) { short = s; const r = h.recap(); if (isHost() && r !== recap) { recap = r; sendLobby(); } if ($('lobby').classList.contains('on')) renderLobby(); },
    toLobby() { inLobby = true; h.onLobby(); h.show('lobby'); recap = h.recap(); renderLobby(); sendLobby(); },
  };
}
