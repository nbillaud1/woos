import { pickSuggestion } from './match.js';

// Une recherche à la fois, en mémoire seulement : start() annule la précédente, cancel() ignore toute réponse tardive.
export function createSuggester(search) {
  let ctl = null;
  const cancel = () => { ctl?.abort(); ctl = null; };
  async function start(word, citedTitles, onResult) {
    cancel();
    const mine = (ctl = new AbortController());
    const results = await search(word, { param: 'q', signal: mine.signal });
    if (ctl !== mine || mine.signal.aborted) return; // annulé ou remplacé : réponse ignorée
    onResult(pickSuggestion(results, word, citedTitles));
  }
  return { start, cancel };
}
