import { readFileSync } from 'node:fs';
import { validateWords } from '../src/data/validate.js';

let bad = 0;
for (const l of ['fr', 'en', 'es']) {
  const d = JSON.parse(readFileSync(new URL(`../src/data/${l}.json`, import.meta.url), 'utf8'));
  const errs = validateWords(d);
  console.log(`${l}: random=${d.random.length} fields=${d.fields.length} (${d.fields.map((f) => f.words.length).join(',')}) ${errs.length ? 'ERREURS' : 'ok'}`);
  errs.forEach((e) => console.log('  ' + e));
  bad += errs.length;
}
process.exit(bad ? 1 : 0);
