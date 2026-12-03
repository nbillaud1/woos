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
    const res = await f(url, { signal: ctl.signal, cache: 'no-store' });
    if (res.status !== 200) throw new Error('http');
    return res.json();
  };
  try { return await Promise.race([run(), timeout]); } catch { return null; } finally {
    clearTimeout(timer);
    signal?.removeEventListener('abort', onAbort);
  }
}

const wiktionnaire = async (page, opts) => {
  const d = await getJson(`https://fr.wiktionary.org/w/api.php?action=parse&page=${encodeURIComponent(`Thésaurus:${page}/français`)}&prop=links&redirects=1&format=json&origin=*`, opts);
  return Array.isArray(d?.parse?.links) ? d.parse.links.filter((l) => l.ns === 0).map((l) => l['*']) : [];
};
const datamuse = async (word, lang, opts) => {
  const d = await getJson(`https://api.datamuse.com/words?ml=${encodeURIComponent(word)}&max=100${lang === 'en' ? '' : `&v=${lang}`}`, opts);
  return Array.isArray(d) ? d.map((x) => x?.word) : [];
};

export async function fetchTheme(word, lang, opts = {}) {
  const w = String(word ?? '').trim();
  if (!w) return [];
  let raw = [];
  if (lang === 'fr') {
    raw = cleanThemeWords(await wiktionnaire(w, opts), w);
    if (!raw.length && w !== w.toLowerCase()) raw = cleanThemeWords(await wiktionnaire(w.toLowerCase(), opts), w);
    if (raw.length) return raw;
  }
  return cleanThemeWords(await datamuse(w, lang, opts), w);
}
