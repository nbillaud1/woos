// Validation du format des fichiers de mots (partagée par `npm run check:words` et les tests).
export const FIELD_IDS = ['love', 'night', 'party', 'travel', 'nature', 'body', 'colors', 'weather', 'city', 'feelings'];
const WORD = /^\p{L}+$/u; // lettres seulement (accents permis) : ni espace, ni chiffre, ni tiret

function checkList(where, words, min, errors) {
  if (!Array.isArray(words)) return errors.push(`${where}: not an array`);
  const seen = new Set();
  for (const w of words) {
    if (typeof w !== 'string' || !WORD.test(w)) errors.push(`${where}: invalid word "${w}"`);
    else if (w.length < 2 || w.length > 12) errors.push(`${where}: length of "${w}" outside 2-12`);
    if (seen.has(String(w).toLowerCase())) errors.push(`${where}: duplicate "${w}"`);
    seen.add(String(w).toLowerCase());
  }
  if (words.length < min) errors.push(`${where}: ${words.length} words < ${min}`);
}

export function validateWords(d) {
  const errors = [];
  if (!d || typeof d !== 'object') return ['not an object'];
  if (!['fr', 'en', 'es'].includes(d.lang)) errors.push(`bad lang ${d.lang}`);
  if (d.version !== 1) errors.push('bad version');
  checkList('random', d.random, 200, errors);
  const ids = (d.fields ?? []).map((f) => f.id);
  if (ids.join() !== FIELD_IDS.join()) errors.push(`field ids must be ${FIELD_IDS.join()}`);
  for (const f of d.fields ?? []) {
    if (!f.label?.fr || !f.label?.en) errors.push(`${f.id}: label fr/en missing`);
    checkList(`field ${f.id}`, f.words, 25, errors);
  }
  return errors;
}

// Liste perso de l'éditeur : mêmes règles que les listes intégrées ; `min` = nombre de tours (drawWords en exige autant).
export function validateList(words, min = 20) {
  const errors = [];
  checkList('list', words, min, errors);
  return errors;
}
