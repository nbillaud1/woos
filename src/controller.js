import { step } from './core/game.js';
import { verdict, filterByArtist } from './lyrics/match.js';

// Relie step() au monde : horloge, vérification LRCLIB (annulable), historique des tours.
// search(title, {signal}) → tableau LRCLIB ; onState(next, prev) est appelé à chaque changement d'état.
export function createController({ search, onState = () => {}, now = Date.now, clock = () => performance.now(), debug = false, log = console.log }) {
  let state = null;
  let ctl = null;
  let rounds = [];

  function dispatch(action) {
    if (!state && action.type !== 'START') return state;
    const prev = state;
    state = step(state, { ...action, now: now() });
    if (state === prev) return state;
    if (prev?.phase === 'checking' && state.phase !== 'checking') ctl?.abort();
    if ((state.phase === 'roundOver' && prev?.phase !== 'roundOver') || (state.phase === 'over' && !['roundOver', 'over'].includes(prev?.phase))) rounds.push({ round: state.round, word: state.word, cited: state.cited }); // fin directe (départ en ligne) : le tour en cours compte aussi
    if (action.type === 'START') rounds = [];
    if (state.phase === 'checking' && prev?.phase !== 'checking') check(state.pending, state.word);
    onState(state, prev);
    return state;
  }

  async function check(pending, word) {
    ctl = new AbortController();
    const t0 = clock();
    const { signal } = ctl;
    let v = null;
    if (pending.artist) { // version choisie : vérifiée seule ; rien d'exploitable → recherche par titre seul
      v = verdict(filterByArtist(await search(pending.title, { signal, artist: pending.artist }), pending.artist), word);
      if (v.status === 'unknown') v = null;
    }
    v ??= verdict(await search(pending.title, { signal }), word);
    if (debug) log(`[woos] verification ${Math.round(clock() - t0)} ms`);
    // RESULT périmé (id différent ou phase quittée) est ignoré par step().
    if (state?.phase === 'checking') dispatch({ type: 'RESULT', id: pending.id, ...v });
  }

  // Reprise après rechargement : état et historique des tours déjà joués, sans vérification en cours.
  function restore(s, r) { state = s; rounds = r; ctl = null; onState(state, null); }

  function stop() { ctl?.abort(); state = null; }

  return { dispatch, stop, restore, getState: () => state, getRounds: () => rounds };
}
