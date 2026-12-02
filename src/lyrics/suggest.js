import { pickSuggestion, filterByArtist } from './match.js';
import { searchDeezer, searchItunes, dedupeCandidates, selectBest } from './deezer.js';

// Une recherche à la fois, en mémoire seulement : start() annule la précédente, cancel() ignore toute réponse tardive.
// Chaîne : Deezer (rang) → iTunes → LRCLIB q ; on garde la chanson la plus connue dont les paroles contiennent le mot.
// Sans `sources` (tests J5), seul LRCLIB q est utilisé.
export function createSuggester(search, { sources = [], budgetMs = 6000, batch = 5 } = {}) {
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
      for (const source of sources) {
        const cands = dedupeCandidates(await source(word, { signal }), citedTitles);
        pick = await selectBest(cands, verify, { batch, cancelled: () => signal.aborted });
        if (pick || signal.aborted) break;
      }
      if (!pick && !signal.aborted) pick = pickSuggestion(await search(word, { param: 'q', signal }), word, citedTitles);
      })()]);
    } catch { pick = null; } finally { clearTimeout(timer); }
    if (ctl !== mine) return; // annulé ou remplacé : réponse ignorée
    ctl = null;
    onResult(signal.aborted ? null : pick); // budget dépassé → null : « Le mot était » reste
  }
  return { start, cancel };
}
