import { normalizeTitle } from './match.js';
import { parseSuggestions } from './itunes.js';

// Titres les plus connus d'après Deezer (rang de popularité). Pas de CORS : JSONP. Mémoire seulement.
export function parseDeezer(data, max = 25) {
  const out = [];
  for (const r of Array.isArray(data?.data) ? data.data : []) {
    const title = r?.title, artist = r?.artist?.name;
    if (typeof title !== 'string' || typeof artist !== 'string' || !title.trim()) continue;
    out.push({ title: title.trim(), artist: artist.trim(), rank: Number.isFinite(r.rank) ? r.rank : 0 });
  }
  return out.sort((a, b) => b.rank - a.rank).slice(0, max);
}

let seq = 0;
// Charge l'URL en <script> ; rend les données ou null (erreur, délai, abandon). Callback et <script> toujours retirés.
export function jsonp(url, { signal, timeoutMs = 4000, doc = globalThis.document, win = globalThis } = {}) {
  return new Promise((resolve) => {
    if (!doc || signal?.aborted) return resolve(null);
    const name = `__woos_dz${Date.now().toString(36)}_${++seq}`;
    const script = doc.createElement('script');
    let timer;
    const done = (v, early = false) => {
      clearTimeout(timer);
      signal?.removeEventListener('abort', onAbort);
      // délai ou abandon : le script peut encore arriver et appeler le callback → no-op qui se retire seul (60 s au plus)
      if (early) { win[name] = () => delete win[name]; setTimeout(() => delete win[name], 60000); } else delete win[name];
      script.remove();
      resolve(v);
    };
    const onAbort = () => done(null, true);
    win[name] = (d) => done(d ?? null);
    script.onerror = () => done(null);
    script.src = `${url}&output=jsonp&callback=${name}`;
    timer = setTimeout(() => done(null, true), timeoutMs);
    signal?.addEventListener('abort', onAbort);
    doc.head.appendChild(script);
  });
}

export async function searchDeezer(word, { loader = jsonp, signal } = {}) {
  const data = await loader(`https://api.deezer.com/search/track?q=${encodeURIComponent(word)}&order=RANKING&limit=25`, { signal });
  return parseDeezer(data);
}

// iTunes (CORS ouvert), ordre de popularité conservé.
export async function searchItunes(word, { fetch: f = globalThis.fetch, signal } = {}) {
  try {
    const res = await f(`https://itunes.apple.com/search?term=${encodeURIComponent(word)}&entity=song&limit=10`, { signal, cache: 'no-store' });
    if (res.status !== 200) return [];
    return parseSuggestions(await res.json(), 10);
  } catch { return []; }
}

// Candidats sans doublon, titres déjà cités ce tour écartés. Pure.
export function dedupeCandidates(list, citedTitles = []) {
  const cited = new Set(citedTitles.map(normalizeTitle)), seen = new Set(), out = [];
  for (const c of list) {
    const t = normalizeTitle(c.title), k = t + '|' + normalizeTitle(c.artist);
    if (cited.has(t) || seen.has(k)) continue;
    seen.add(k); out.push(c);
  }
  return out;
}

// Candidats déjà triés du plus connu au moins connu ; verify(c) → résultat ou null. Lots parallèles, mais on lit
// dans l'ordre du rang : le premier valide dans l'ordre gagne, même si un moins bien classé répond plus tôt. Pure.
export async function selectBest(candidates, verify, { batch = 5, cancelled = () => false } = {}) {
  for (let i = 0; i < candidates.length; i += batch) {
    const ps = candidates.slice(i, i + batch).map((c) => verify(c).catch(() => null));
    for (const p of ps) {
      const r = await p;
      if (cancelled()) return null;
      if (r) return r;
    }
  }
  return null;
}
