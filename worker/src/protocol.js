// Protocole des salons (pur, sans E/S) : partagé par le Worker (serveur) et le client (src/online).
// Le serveur ne joue jamais : il tient la liste des membres et relaie (hôte → tous : `state`, invité → hôte : `action`).
export const ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ'; // ni I, ni L, ni O
export const CODE_LEN = 4;
export const MAX_MEMBERS = 8;
export const MAX_NAME = 20;
export const MAX_MSG = 32 * 1024;
const TO_SERVER = new Set(['state', 'action']);

export function makeCode(rand = Math.random) {
  let c = '';
  for (let i = 0; i < CODE_LEN; i++) c += ALPHABET[Math.floor(rand() * ALPHABET.length)];
  return c;
}
export const isCode = (c) => typeof c === 'string' && c.length === CODE_LEN && [...c].every((x) => ALPHABET.includes(x));
// Saisie utilisateur → code possible : majuscules, lettres de l'alphabet seulement, 4 au plus.
export const cleanCode = (s) => [...String(s ?? '').toUpperCase()].filter((x) => ALPHABET.includes(x)).slice(0, CODE_LEN).join('');

export function cleanName(raw) {
  const n = [...String(raw ?? '').replace(/\s+/g, ' ').trim()].slice(0, MAX_NAME).join('').trim();
  return n || null;
}
export function uniqueName(name, taken) {
  const low = new Set(taken.map((x) => x.toLowerCase()));
  let out = name;
  for (let k = 2; low.has(out.toLowerCase()); k++) out = [...name].slice(0, MAX_NAME - String(k).length - 1).join('') + ' ' + k;
  return out;
}

// Message reçu d'un client : { type, data } valide, ou null (JSON invalide, type inconnu, trop gros, data non objet).
export function parseMessage(raw) {
  if (typeof raw !== 'string' || raw.length > MAX_MSG) return null;
  let m;
  try { m = JSON.parse(raw); } catch { return null; }
  if (!m || typeof m !== 'object' || !TO_SERVER.has(m.type) || !m.data || typeof m.data !== 'object' || Array.isArray(m.data)) return null;
  return { type: m.type, data: m.data };
}

// Membres : [{id, name, host}] dans l'ordre d'arrivée. Erreurs : exists | notfound | full | name.
export function addMember(members, rawName, { create = false } = {}) {
  const hasHost = members.some((m) => m.host);
  if (create && hasHost) return { error: 'exists' };
  if (!create && !hasHost) return { error: 'notfound' };
  if (members.length >= MAX_MEMBERS) return { error: 'full' };
  const name = cleanName(rawName);
  if (!name) return { error: 'name' };
  const member = { id: members.reduce((m, x) => Math.max(m, x.id), 0) + 1, name: uniqueName(name, members.map((m) => m.name)), host: create };
  return { members: [...members, member], member };
}
// Départ d'un membre ; celui de l'hôte ferme le salon (liste vidée).
export function removeMember(members, id) {
  const m = members.find((x) => x.id === id);
  if (!m) return { members, closed: false };
  return m.host ? { members: [], closed: true } : { members: members.filter((x) => x.id !== id), closed: false };
}

// Origin : navigateurs seulement (un client sans Origin, hors navigateur, n'est pas concerné).
export const originAllowed = (o) => !o || /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(o) || o === 'https://nbillaud1.github.io';
