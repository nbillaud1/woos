// Protocole des salons (pur, sans E/S) : partagé par le Worker (serveur) et le client (src/online).
// Le serveur ne joue jamais : il tient la liste des membres et relaie (hôte → tous : `state`, invité → hôte : `action`).
export const ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ'; // ni I, ni L, ni O
export const CODE_LEN = 4;
export const MAX_MEMBERS = 8;
export const MAX_NAME = 20;
export const MAX_MSG = 32 * 1024;
export const GRACE_MS = 60000; // délai de reconnexion d'un membre dont le socket est tombé
const TO_SERVER = new Set(['state', 'action', 'kick']); // kick : { id } envoyé par l'hôte (salle d'attente)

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
  if (m?.type === 'leave') return { type: 'leave', data: {} }; // départ volontaire : pas de données
  if (!m || typeof m !== 'object' || !TO_SERVER.has(m.type) || !m.data || typeof m.data !== 'object' || Array.isArray(m.data)) return null;
  return { type: m.type, data: m.data };
}

// Membres : [{id, name, host}] dans l'ordre d'arrivée. Erreurs : exists | notfound | full | name.
export function addMember(members, rawName, { create = false, token } = {}) {
  const hasHost = members.some((m) => m.host);
  if (create && hasHost) return { error: 'exists' };
  if (!create && !hasHost) return { error: 'notfound' };
  if (members.length >= MAX_MEMBERS) return { error: 'full' };
  const name = cleanName(rawName);
  if (!name) return { error: 'name' };
  const member = { id: members.reduce((m, x) => Math.max(m, x.id), 0) + 1, name: uniqueName(name, members.map((m) => m.name)), host: create, ...(token ? { token } : {}) };
  return { members: [...members, member], member };
}
// Retrait d'un invité par l'hôte : seulement un autre membre, jamais l'hôte. null si refusé.
export function kickMember(members, byId, id) {
  const by = members.find((x) => x.id === byId), m = members.find((x) => x.id === id);
  if (!by?.host || !m || m.host) return null;
  return members.filter((x) => x.id !== id);
}
// Départ d'un membre ; celui de l'hôte ferme le salon (liste vidée).
export function removeMember(members, id) {
  const m = members.find((x) => x.id === id);
  if (!m) return { members, closed: false };
  return m.host ? { members: [], closed: true } : { members: members.filter((x) => x.id !== id), closed: false };
}

// Secret d'un membre : 16 octets aléatoires en base64url (22 caractères), envoyé à lui seul.
export function makeToken(getRandomValues = (a) => crypto.getRandomValues(a)) {
  const b = getRandomValues(new Uint8Array(16));
  return btoa(String.fromCharCode(...b)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}
// Vue publique d'un membre : jamais le token ; `away` seulement si absent.
export const publicMembers = (members) => members.map(({ id, name, host, away }) => ({ id, name, host, ...(away != null ? { away: true } : {}) }));
// Socket tombé : le membre est marqué absent (depuis `now`) au lieu d'être retiré.
export const markAway = (members, id, now) => members.map((m) => (m.id === id ? { ...m, away: now } : m));
// Reprise par token : le membre correspondant (absent dans le délai, ou encore présent si le serveur n'a pas vu la coupure), sinon null.
export const findByToken = (members, token, now, grace = GRACE_MS) =>
  (typeof token === 'string' && token ? members.find((m) => m.token === token && (m.away == null || now - m.away < grace)) ?? null : null);
export const comeBack = (members, id) => members.map((m) => { if (m.id !== id) return m; const { away, ...rest } = m; return rest; });
// Fin du délai : les absents depuis `grace` ms sont retirés ; l'hôte retiré ferme le salon (liste vidée).
export function expire(members, now, grace = GRACE_MS) {
  const gone = members.filter((m) => m.away != null && now - m.away >= grace);
  if (!gone.length) return { members, closed: false, changed: false };
  if (gone.some((m) => m.host)) return { members: [], closed: true, changed: true };
  return { members: members.filter((m) => !gone.includes(m)), closed: false, changed: true };
}
// Prochaine échéance (ms epoch) du délai d'un absent, ou null.
export const nextDeadline = (members, grace = GRACE_MS) => members.reduce((a, m) => (m.away != null ? Math.min(a ?? Infinity, m.away + grace) : a), null);

// Origin : navigateurs seulement (un client sans Origin, hors navigateur, n'est pas concerné).
export const originAllowed = (o) => !o || /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(o) || o === 'https://nbillaud1.github.io';
