import { normalizeTitle } from './match.js';

// Suggestions « Titre — Artiste » d'iTunes Search (CORS ouvert). Mémoire seulement, rien n'est stocké.
export function parseSuggestions(data, max = 6) {
  const out = [], seen = new Set();
  for (const r of Array.isArray(data?.results) ? data.results : []) {
    if (!r || typeof r.trackName !== 'string' || typeof r.artistName !== 'string' || !r.trackName.trim()) continue;
    const k = normalizeTitle(r.trackName) + '|' + normalizeTitle(r.artistName);
    if (seen.has(k)) continue;
    seen.add(k);
    out.push({ title: r.trackName.trim(), artist: r.artistName.trim() });
    if (out.length >= max) break;
  }
  return out;
}

// input(texte) : ≥ min caractères, anti-rebond, requête précédente annulée, cache par texte (reset() = nouveau tour).
// Toute erreur, HTTP ≠ 200 ou délai → liste vide (la saisie n'est jamais bloquée).
export function createAutocomplete({ fetch: f = globalThis.fetch, onList, delay = 350, timeoutMs = 4000, min = 3 }) {
  let timer = 0, ctl = null, cache = new Map();
  const cancel = () => { clearTimeout(timer); ctl?.abort(); ctl = null; };
  async function run(text) {
    const mine = (ctl = new AbortController());
    const to = setTimeout(() => mine.abort(), timeoutMs);
    let list = null;
    try {
      const res = await f(`https://itunes.apple.com/search?term=${encodeURIComponent(text)}&entity=song&limit=8`, { signal: mine.signal, cache: 'no-store' });
      if (res.status === 200) list = parseSuggestions(await res.json());
    } catch { /* silence : liste vide */ } finally { clearTimeout(to); }
    if (ctl !== mine) return; // remplacée ou annulée
    ctl = null;
    if (list) cache.set(text, list);
    onList(list ?? []);
  }
  function input(raw) {
    cancel();
    const text = String(raw).trim();
    if (text.length < min) return onList([]);
    if (cache.has(text)) return onList(cache.get(text));
    timer = setTimeout(() => run(text), delay);
  }
  return { input, cancel, reset: () => { cancel(); cache = new Map(); } };
}
