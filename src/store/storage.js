// localStorage versionné (ARCHITECTURE §6). Aucune parole n'est jamais écrite : voir snapshotGame().
export const SCHEMA = 1;
export const HISTORY_MAX = 50;
const P = 'woos.v1.';

// getStorage() peut lever (mode privé, stockage désactivé) : alors tout fonctionne sans sauvegarde.
// onWarn('quota' | 'unavailable') est appelé quand une écriture échoue.
export function createStore(getStorage = () => globalThis.localStorage, onWarn = () => {}) {
  const ls = () => { try { return getStorage() ?? null; } catch { return null; } };

  // valid(v) refuse une forme inattendue : traitée comme du JSON corrompu.
  function load(key, def, valid = () => true) {
    const s = ls();
    if (!s) return def;
    let raw = null;
    try {
      raw = s.getItem(P + key);
      if (raw === null) return def;
      const v = JSON.parse(raw);
      if (valid(v)) return v;
    } catch { /* corrompu */ }
    try { if (raw !== null) s.setItem(`woos.corrupt.${key}`, raw); s.removeItem(P + key); } catch { /* rien de plus à tenter */ }
    return def;
  }

  function save(key, value) {
    const s = ls();
    if (!s) { onWarn('unavailable'); return false; }
    try { s.setItem(P + key, JSON.stringify(value)); return true; } catch (e) {
      onWarn(e?.name === 'QuotaExceededError' || e?.code === 22 ? 'quota' : 'unavailable');
      return false;
    }
  }

  function remove(key) { try { ls()?.removeItem(P + key); } catch { /* ignoré */ } }

  // Pas de version antérieure au J2 : on écrit simplement la version courante.
  function migrate() {
    const s = ls();
    if (!s) return;
    try {
      const v = Number(s.getItem('woos.schema'));
      // if (v === 1) { …passer à 2… } : à ajouter ici quand le schéma changera
      if (v !== SCHEMA) s.setItem('woos.schema', String(SCHEMA));
    } catch { /* ignoré */ }
  }

  return { load, save, remove, migrate, available: () => ls() !== null };
}

const isArr = Array.isArray;
export const validSettings = (v) => v && typeof v === 'object' && isArr(v.players) && v.players.every((p) => typeof p === 'string') && (v.source == null || typeof v.source === 'object');
export const validLists = (v) => isArr(v) && v.every((l) => l && typeof l.id === 'string' && typeof l.name === 'string' && isArr(l.words));
export const validCurrent = (v) => v && typeof v === 'object' && v.state && isArr(v.state.players) && isArr(v.state.words) && isArr(v.rounds);

// Réglages de partie : valeur invalide ou absente → défaut (30 s, 20 tours).
export const turnSecOr = (v) => (Number.isInteger(v) && v >= 10 && v <= 90 && v % 5 === 0 ? v : 30);
// Son : seul `false` coupe ; absent ou invalide → activé.
export const soundOr = (v) => v !== false;
export const roundsOr = (v) => (Number.isInteger(v) && v >= 5 && v <= 30 ? v : 20);
// Flèches des tours : prochain multiple de 5 (13 → 15 en haut, 10 en bas), bornes 5 et 30.
export const stepRounds = (r, dir) => (dir > 0 ? Math.min(30, (Math.floor(r / 5) + 1) * 5) : Math.max(5, (Math.ceil(r / 5) - 1) * 5));
// Thème : thème tapé (≤ 40 car.) et mots gardés (≤ 150 chaînes) ; forme invalide → vide.
export const themeOr = (v) => (typeof v === 'string' ? v.trim().slice(0, 40) : '');
export const themeWordsOr = (v) => (Array.isArray(v) ? [...new Set(v.filter((w) => typeof w === 'string' && w && w.length <= 40))].slice(0, 150) : []);
// Pas assez de mots : `short`, et `fit` = nombre de tours proposé (« Jouer en N tours ») seulement si 5 ≤ N < tours.
export const shortInfo = (have, rounds) => ({ short: have < rounds, fit: have >= 5 && have < rounds ? have : 0 });

// Historique : les 50 dernières parties, la plus récente en tête.
export const addHistory = (list, entry) => [entry, ...list].slice(0, HISTORY_MAX);

// Partie en cours sans parole : result.line (texte de chanson) est retiré, le chrono est figé (deadline → remainingMs).
// Le titre et l'artiste (saisis par les joueurs / métadonnées) restent ; jamais le texte des paroles.
export function snapshotGame(s, rounds, now) {
  const state = { ...s, result: s.result ? { ...s.result, line: null } : null };
  if (s.deadline !== null) { state.remainingMs = Math.max(0, s.deadline - now); state.deadline = null; }
  // vérification interrompue : on revient au tour pour que le joueur renvoie son titre
  if (s.phase === 'checking') { state.phase = 'turn'; state.pending = null; state.result = null; }
  return { state, rounds };
}
