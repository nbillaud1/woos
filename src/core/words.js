// Tire n mots distincts du pool (Fisher-Yates partiel sur une copie dédoublonnée).
export function drawWords(pool, n, rng = Math.random) {
  const a = [...new Set(pool)];
  if (a.length < n) throw new Error(`pool too small: ${a.length} < ${n}`);
  for (let i = 0; i < n; i++) {
    const j = i + Math.floor(rng() * (a.length - i));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a.slice(0, n);
}
