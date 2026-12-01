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

// Première ligne contenant le mot exact (casse ignorée, accents conservés, frontières Unicode), sinon null.
// shortcut: pas de paramètre de langue (casse via le drapeau i), à ajouter si le turc pose problème.
export function findLine(lyrics, word) {
  if (!lyrics || !word) return null;
  const re = new RegExp(`(?<![\\p{L}\\p{N}])${esc(word.normalize('NFC'))}(?![\\p{L}\\p{N}])`, 'iu');
  for (const line of lyrics.normalize('NFC').split(/\r?\n/)) if (re.test(line)) return line.trim();
  return null;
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
