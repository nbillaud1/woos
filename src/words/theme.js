// Mots liés à un thème tapé par les joueurs : thésaurus du Wiktionnaire (FR), Datamuse (EN, ES, secours FR).
// Seul le thème tapé part sur le réseau. Toute défaillance → [] (l'écran affiche « aucun mot »).
const MAX = 150;

// Mots simples en minuscules : lettres seulement (accents permis), ≥ 3, sans nom propre ni sigle (majuscule initiale).
export function cleanThemeWords(raw, theme = '') {
  const skip = new Set([String(theme).trim().toLowerCase(), 'thésaurus', 'thesaurus']);
  const out = new Set();
  for (const w of raw ?? []) {
    if (typeof w !== 'string' || !/^\p{L}{3,}$/u.test(w) || w !== w.toLowerCase()) continue;
    if (!skip.has(w)) out.add(w);
  }
  return [...out].slice(0, MAX);
}

async function getJson(url, { fetch: f = globalThis.fetch, timeoutMs = 5000, signal } = {}) {
  const ctl = new AbortController();
  const onAbort = () => ctl.abort();
  signal?.addEventListener('abort', onAbort);
  let timer;
  const timeout = new Promise((_, rej) => { timer = setTimeout(() => { ctl.abort(); rej(new Error('timeout')); }, timeoutMs); });
  const run = async () => {
    if (signal?.aborted) throw new Error('aborted');
    const headers = url.includes('wiktionary.org') ? { 'Api-User-Agent': 'wOOs (https://github.com/nbillaud1/woos)' } : undefined; // règle d'usage de l'API Wikimedia
    const res = await f(url, { signal: ctl.signal, cache: 'no-store', headers });
    if (res.status !== 200) throw new Error('http');
    return res.json();
  };
  try { return await Promise.race([run(), timeout]); } catch { return null; } finally {
    clearTimeout(timer);
    signal?.removeEventListener('abort', onAbort);
  }
}

// Les mots courants d'abord : tri stable par score décroissant (absent = 0, l'ordre d'origine départage).
export const byScore = (words, score) => words.map((w, i) => [w, score.get(w) ?? 0, i]).sort((a, b) => b[1] - a[1] || a[2] - b[2]).map((x) => x[0]);

const wiktionnaire = async (page, opts) => {
  const d = await getJson(`https://fr.wiktionary.org/w/api.php?action=parse&page=${encodeURIComponent(`Thésaurus:${page}/français`)}&prop=links&redirects=1&format=json&origin=*`, opts);
  return Array.isArray(d?.parse?.links) ? d.parse.links.filter((l) => l.ns === 0).map((l) => l['*']) : [];
};
// Taille de la page Wiktionnaire de chaque mot = indice « mot courant » (tomber 46 ko, noctinaute 0,6 ko ; mesuré le 2026-12-03).
// 50 titres par appel ; un échec laisse simplement le mot sans score.
const wikiLengths = async (words, opts) => {
  const score = new Map();
  const batches = [];
  for (let i = 0; i < words.length; i += 50) batches.push(words.slice(i, i + 50));
  await Promise.all(batches.map(async (b) => {
    const d = await getJson(`https://fr.wiktionary.org/w/api.php?action=query&prop=info&format=json&formatversion=2&origin=*&titles=${encodeURIComponent(b.join('|'))}`, opts);
    for (const pg of Array.isArray(d?.query?.pages) ? d.query.pages : []) if (typeof pg?.title === 'string' && Number.isFinite(pg.length)) score.set(pg.title, pg.length);
  }));
  return score;
};
// md=f : Datamuse ajoute la fréquence d'usage (tag « f:12.3 ») sans appel de plus.
const datamuse = async (word, lang, opts) => {
  const d = await getJson(`https://api.datamuse.com/words?ml=${encodeURIComponent(word)}&max=100&md=f${lang === 'en' ? '' : `&v=${lang}`}`, opts);
  const score = new Map();
  if (!Array.isArray(d)) return { words: [], score };
  for (const x of d) { const f = (x?.tags ?? []).find?.((t) => typeof t === 'string' && t.startsWith('f:')); if (typeof x?.word === 'string' && f) score.set(x.word, Number(f.slice(2)) || 0); }
  return { words: d.map((x) => x?.word), score };
};

export async function fetchTheme(word, lang, opts = {}) {
  const w = String(word ?? '').trim();
  if (!w) return [];
  if (lang === 'fr') {
    let raw = cleanThemeWords(await wiktionnaire(w, opts), w);
    if (!raw.length && w !== w.toLowerCase()) raw = cleanThemeWords(await wiktionnaire(w.toLowerCase(), opts), w);
    if (raw.length) return byScore(raw, await wikiLengths(raw, opts));
  }
  const { words, score } = await datamuse(w, lang, opts);
  return byScore(cleanThemeWords(words, w), score);
}
