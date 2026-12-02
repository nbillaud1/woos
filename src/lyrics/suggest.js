import { pickSuggestion, filterByArtist, findLine, normalizeTitle } from './match.js';
import { dedupeCandidates } from './deezer.js';

const MAX_CHECKS = 3; // appels LRCLIB par chanson candidate : au-delà, LRCLIB répond 429 (vu le 2026-12-02 avec 25 appels)

// Une recherche à la fois, en mémoire seulement : start() annule la précédente, cancel() ignore toute réponse tardive.
// 1 appel LRCLIB q=mot (paroles incluses) ; candidats Deezer puis iTunes dont le TITRE contient le mot, par popularité ;
// d'abord rapprochés des résultats LRCLIB déjà reçus (0 appel), sinon vérifiés un par un (MAX_CHECKS au plus) ; sinon meilleur résultat LRCLIB.
// Sans `sources` (tests J5), seul LRCLIB q est utilisé.
export function createSuggester(search, { sources = [], budgetMs = 6000 } = {}) {
  let ctl = null;
  const cancel = () => { ctl?.abort(); ctl = null; };
  async function start(word, citedTitles, onResult) {
    cancel();
    const mine = (ctl = new AbortController());
    const { signal } = mine;
    const timer = setTimeout(() => mine.abort(), budgetMs);
    let pick = null;
    const aborted = new Promise((r) => signal.addEventListener('abort', r)); // ne dépend pas du bon vouloir des sources
    try {
      const verify = async (c) => {
        const res = filterByArtist(await search(c.title, { param: 'track_name', artist: c.artist, signal }), c.artist);
        return pickSuggestion(res, word, citedTitles);
      };
      await Promise.race([aborted, (async () => {
      const pool = await search(word, { param: 'q', signal });
      let checks = 0;
      for (const source of sources) {
        if (signal.aborted) break;
        // Deezer cherche « à peu près » (sucre → Secret, Sacré…) : on ne garde que les titres qui contiennent le mot exact
        const cands = dedupeCandidates(await source(word, { signal }), citedTitles).filter((c) => findLine(c.title, word));
        for (const c of cands) { // déjà dans les résultats LRCLIB ? aucun appel de plus
          pick = pickSuggestion(filterByArtist(pool, c.artist).filter((r) => normalizeTitle(r.trackName ?? '') === normalizeTitle(c.title)), word, citedTitles);
          if (pick) break;
        }
        for (const c of cands) {
          if (pick || signal.aborted || checks >= MAX_CHECKS) break;
          checks++; pick = await verify(c);
        }
        if (pick) break;
      }
      if (!pick && !signal.aborted) pick = pickSuggestion(pool, word, citedTitles);
      })()]);
    } catch { pick = null; } finally { clearTimeout(timer); }
    if (ctl !== mine) return; // annulé ou remplacé : réponse ignorée
    ctl = null;
    onResult(signal.aborted ? null : pick); // budget dépassé → null : « Le mot était » reste
  }
  return { start, cancel };
}
