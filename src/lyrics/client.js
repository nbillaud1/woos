// Interroge LRCLIB par titre. Toute défaillance (réseau, délai, HTTP, JSON) → [] (= « unknown »).
// Rien n'est mis en cache ni stocké : la réponse ne vit que le temps du calcul.
export async function searchLyrics(title, { fetch: f = globalThis.fetch, timeoutMs = 5000, signal } = {}) {
  const ctl = new AbortController();
  const onAbort = () => ctl.abort();
  signal?.addEventListener('abort', onAbort);
  let timer;
  const timeout = new Promise((_, rej) => {
    timer = setTimeout(() => { ctl.abort(); rej(new Error('timeout')); }, timeoutMs);
  });
  const run = async () => {
    if (signal?.aborted) throw new Error('aborted');
    const res = await f(`https://lrclib.net/api/search?track_name=${encodeURIComponent(title)}`, {
      signal: ctl.signal,
      cache: 'no-store',
    });
    if (res.status !== 200) throw new Error('http');
    const data = await res.json();
    if (!Array.isArray(data)) throw new Error('shape');
    return data;
  };
  try {
    return await Promise.race([run(), timeout]);
  } catch {
    return [];
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener('abort', onAbort);
  }
}
