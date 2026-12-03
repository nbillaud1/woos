import { MAX_MSG, isCode } from '../../worker/src/protocol.js';

// URL du serveur de salons : VITE_ROOMS_URL à la construction ; sinon le Worker local (`npm run rooms:dev`).
export const roomsUrl = () => (import.meta.env?.VITE_ROOMS_URL || 'ws://localhost:8787').replace(/\/$/, '');

// Session de salon (par onglet : sessionStorage) : { code, token, name, role } pour se reconnecter après rechargement ou coupure.
export const SESSION_KEY = 'woos.room', HOSTGAME_KEY = 'woos.hostgame';
export const validSession = (v) => !!v && isCode(v.code) && typeof v.token === 'string' && v.token.length >= 16 && typeof v.name === 'string' && (v.role === 'host' || v.role === 'guest');
export function ssSave(key, v, st = globalThis.sessionStorage) { try { st.setItem(key, JSON.stringify(v)); } catch { /* stockage indisponible */ } }
export function ssLoad(key, ok = () => true, st = globalThis.sessionStorage) { try { const v = JSON.parse(st.getItem(key)); return v && ok(v) ? v : null; } catch { return null; } }
export function ssClear(key, st = globalThis.sessionStorage) { try { st.removeItem(key); } catch { /* ignoré */ } }
export const backoff = (n) => Math.min(1000 * 2 ** n, 8000); // 1 s, 2 s, 4 s, 8 s, 8 s…

// Connexion à un salon. Rappels : onMembers(members, you, token), onState(data), onAction(from, data), onClosed(), onFail(reason).
// reason : exists | notfound | full | name (refus du serveur), unreachable (jamais connecté), lost (coupé en cours de salon), closed (l'hôte est parti), kicked (retiré par l'hôte).
export function connect({ url = roomsUrl(), code, name, create = false, token = '', WS = globalThis.WebSocket }, h) {
  let ws, joined = false, done = false;
  const end = (reason) => { if (done) return; done = true; h.onFail?.(reason); };
  try { ws = new WS(`${url}/rooms/${code}?name=${encodeURIComponent(name)}${create ? '&create=1' : ''}${token ? `&token=${encodeURIComponent(token)}` : ''}`); } catch { setTimeout(() => end('unreachable')); }
  if (ws) {
    ws.onmessage = (e) => {
      let m; try { m = JSON.parse(e.data); } catch { return; }
      if (m.type === 'members') { joined = true; h.onMembers?.(m.members, m.you, m.token); }
      else if (m.type === 'state' && m.data) h.onState?.(m.data);
      else if (m.type === 'action' && m.data) h.onAction?.(m.from, m.data);
      else if (m.type === 'closed') end('closed');
      else if (m.type === 'kicked') end('kicked');
      else if (m.type === 'error') end(m.error);
    };
    ws.onclose = () => end(joined ? 'lost' : 'unreachable');
    ws.onerror = () => {};
  }
  return {
    send(type, data) { const raw = JSON.stringify({ type, data }); if (ws?.readyState === 1 && raw.length <= MAX_MSG) ws.send(raw); },
    leave() { this.send('leave', {}); this.close(); }, // départ volontaire : retrait immédiat côté serveur
    close() { done = true; try { ws?.close(); } catch { /* déjà fermé */ } },
  };
}
