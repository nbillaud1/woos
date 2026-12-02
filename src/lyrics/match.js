const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

// Minuscules, sans accents ni ponctuation, espaces réduits : « Night Fever » = « night fever! »
export function normalizeTitle(s) {
  return String(s)
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLocaleLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();
}

// Casse ignorée, accents conservés, frontières Unicode.
// shortcut: pas de paramètre de langue (casse via le drapeau i), à ajouter si le turc pose problème.
const wordRe = (word) => new RegExp(`(?<![\\p{L}\\p{N}])${esc(word.normalize('NFC'))}(?![\\p{L}\\p{N}])`, 'iu');

// Première ligne contenant le mot exact, sinon null.
export function findLine(lyrics, word) {
  if (!lyrics || !word) return null;
  const re = wordRe(word);
  for (const line of lyrics.normalize('NFC').split(/\r?\n/)) if (re.test(line)) return line.trim();
  return null;
}

// Découpe la ligne autour du mot pour l'affichage (≈ max caractères) : {before, match, after}. Jamais de HTML.
export function splitLine(line, word, max = 120) {
  const m = wordRe(word).exec(line);
  if (!m) return { before: line.slice(0, max), match: '', after: '' };
  const room = Math.max(0, Math.floor((max - m[0].length) / 2));
  let before = line.slice(0, m.index);
  let after = line.slice(m.index + m[0].length);
  if (before.length > room) before = '…' + before.slice(-room);
  if (after.length > room) after = after.slice(0, room) + '…';
  return { before, match: m[0], after };
}

// results : tableau LRCLIB. Retourne {status:'valid'|'invalid'|'unknown', track, artist, line}.
export function verdict(results, word) {
  let sawLyrics = false;
  for (const r of Array.isArray(results) ? results : []) {
    if (!r || r.instrumental || typeof r.plainLyrics !== 'string' || !r.plainLyrics.trim()) continue;
    sawLyrics = true;
    const line = findLine(r.plainLyrics, word);
    if (line) return { status: 'valid', track: r.trackName ?? '', artist: r.artistName ?? '', line };
  }
  return { status: sawLyrics ? 'invalid' : 'unknown', track: null, artist: null, line: null };
}

// Première chanson dont les paroles contiennent le mot et dont le titre n'a pas déjà été cité ; sinon null.
// Ne garde que titre, artiste et la ligne d'affichage (jamais les paroles entières).
export function pickSuggestion(results, word, citedTitles = []) {
  const seen = new Set(citedTitles.map(normalizeTitle));
  for (const r of Array.isArray(results) ? results : []) {
    if (!r || r.instrumental || typeof r.plainLyrics !== 'string' || !r.trackName || seen.has(normalizeTitle(r.trackName))) continue;
    const line = findLine(r.plainLyrics, word);
    if (line) return { title: r.trackName, artist: r.artistName ?? '', line };
  }
  return null;
}

// Garde les résultats LRCLIB dont l'artiste correspond à celui d'iTunes ou à son premier nom (avant « & », « , », « feat. »).
export function filterByArtist(results, artist) {
  const first = normalizeTitle(String(artist).split(/\s*(?:&|,|\bfeat\.?|\bft\.?)\s*/i)[0]);
  if (!first) return [];
  return (Array.isArray(results) ? results : []).filter((r) => r && normalizeTitle(r.artistName ?? '').includes(first));
}
