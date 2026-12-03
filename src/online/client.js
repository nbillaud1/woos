import { MAX_MSG } from '../../worker/src/protocol.js';

// URL du serveur de salons : VITE_ROOMS_URL à la construction ; sinon le Worker local (`npm run rooms:dev`).
export const roomsUrl = () => (import.meta.env?.VITE_ROOMS_URL || 'ws://localhost:8787').replace(/\/$/, '');

// Connexion à un salon. Rappels : onMembers(members, you), onState(data), onAction(from, data), onClosed(), onFail(reason).
// reason : exists | notfound | full | name (refus du serveur), unreachable (jamais connecté), lost (coupé en cours de salon), closed (l'hôte est parti).
export function connect({ url = roomsUrl(), code, name, create = false, WS = globalThis.WebSocket }, h) {
  let ws, joined = false, done = false;
  const end = (reason) => { if (done) return; done = true; h.onFail?.(reason); };
  try { ws = new WS(`${url}/rooms/${code}?name=${encodeURIComponent(name)}${create ? '&create=1' : ''}`); } catch { setTimeout(() => end('unreachable')); }
  if (ws) {
    ws.onmessage = (e) => {
      let m; try { m = JSON.parse(e.data); } catch { return; }
      if (m.type === 'members') { joined = true; h.onMembers?.(m.members, m.you); }
      else if (m.type === 'state' && m.data) h.onState?.(m.data);
      else if (m.type === 'action' && m.data) h.onAction?.(m.from, m.data);
      else if (m.type === 'closed') end('closed');
      else if (m.type === 'error') end(m.error);
    };
    ws.onclose = () => end(joined ? 'lost' : 'unreachable');
    ws.onerror = () => {};
  }
  return {
    send(type, data) { const raw = JSON.stringify({ type, data }); if (ws?.readyState === 1 && raw.length <= MAX_MSG) ws.send(raw); },
    close() { done = true; try { ws?.close(); } catch { /* déjà fermé */ } },
  };
}
