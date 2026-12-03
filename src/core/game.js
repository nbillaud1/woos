import { normalizeTitle } from '../lyrics/match.js';

export const TURN_MS = 30000;
export const SHOWN_MS = 2500;

// Les phases où le chrono est gelé gardent `remainingMs` ; `deadline` vaut null tant qu'il est gelé.
export function createGame({ players, words, now, turnMs = TURN_MS }) {
  if (!Array.isArray(players) || players.length < 1 || players.length > 8) throw new Error('1 to 8 players');
  if (!Array.isArray(words) || words.length < 1) throw new Error('words required');
  return {
    phase: 'turn', round: 1, rounds: words.length,
    players: players.map((name) => ({ name, score: 0 })),
    current: 0, starter: 0, word: words[0], words: [...words],
    cited: [], pending: null, result: null, flash: null,
    deadline: now + turnMs, remainingMs: turnMs, until: null, turnMs,
    endReason: null, seq: 0, flashSeq: 0,
  };
}

const award = (s, how, now) => ({
  ...s,
  players: s.players.map((p, i) => (i === s.current ? { ...p, score: p.score + 1 } : p)),
  cited: [...s.cited, { title: s.pending.title, norm: s.pending.norm, artist: s.pending.artist, player: s.current, round: s.round, how }],
  phase: 'shown', pending: null, flash: null, deadline: null, until: now + SHOWN_MS,
});

// Joueur suivant qui n'est pas parti (salon en ligne : `out`) ; sans départ, c'est simplement (i + 1) % n.
const nextIn = (s, i) => { let k = i; do k = (k + 1) % s.players.length; while (s.players[k].out); return k; };

export function step(s, a) {
  switch (a.type) {
    case 'START':
      return createGame(a);
    case 'SUBMIT': {
      if (s.phase !== 'turn' || s.deadline === null) return s;
      const title = String(a.title ?? '').trim();
      const norm = normalizeTitle(title);
      if (!norm) return s;
      if (s.cited.some((c) => c.round === s.round && c.norm === norm)) return { ...s, flash: 'dup', flashSeq: s.flashSeq + 1 };
      const seq = s.seq + 1;
      return { ...s, phase: 'checking', seq, flash: null, result: null,
        remainingMs: Math.max(0, s.deadline - a.now), deadline: null, pending: { id: seq, title, norm, artist: String(a.artist ?? '').trim() } };
    }
    case 'RESULT': {
      if (s.phase !== 'checking' || a.id !== s.pending.id) return s;
      const result = { status: a.status, track: a.track ?? null, artist: a.artist ?? null, line: a.line ?? null };
      if (a.status === 'valid') return { ...award(s, 'auto', a.now), result };
      if (a.status === 'invalid') return { ...s, phase: 'turn', flash: 'absent', flashSeq: s.flashSeq + 1, result, pending: null, deadline: a.now + s.remainingMs };
      return { ...s, phase: 'judge', result };
    }
    case 'JUDGE': {
      if (s.phase !== 'judge') return s;
      if (a.ok) return award(s, 'judged', a.now);
      return { ...s, phase: 'roundOver', pending: null, endReason: 'refused' };
    }
    case 'TICK':
      if (s.phase === 'turn' && s.deadline !== null && a.now >= s.deadline)
        return { ...s, phase: 'roundOver', deadline: null, remainingMs: 0, endReason: 'time' };
      if (s.phase === 'shown' && a.now >= s.until)
        return { ...s, phase: 'turn', current: nextIn(s, s.current), result: null, until: null,
          deadline: a.now + (s.turnMs ?? TURN_MS), remainingMs: s.turnMs ?? TURN_MS };
      return s;
    case 'PAUSE':
      if (s.phase !== 'turn' || s.deadline === null) return s;
      return { ...s, remainingMs: Math.max(0, s.deadline - a.now), deadline: null };
    case 'RESUME':
      if (s.phase !== 'turn' || s.deadline !== null) return s;
      return { ...s, deadline: a.now + s.remainingMs };
    case 'LEAVE': { // joueur en ligne parti : sorti de la rotation, score gardé ; seul restant → fin ; son tour en cours s'arrête
      if (!s.players[a.index] || s.players[a.index].out) return s;
      const players = s.players.map((p, i) => (i === a.index ? { ...p, out: true } : p));
      if (players.filter((p) => !p.out).length < 2) return { ...s, players, phase: 'over', pending: null, deadline: null };
      if (a.index === s.current && ['turn', 'checking', 'judge'].includes(s.phase))
        return { ...s, players, phase: 'roundOver', pending: null, deadline: null, remainingMs: 0, endReason: 'left' };
      return { ...s, players };
    }
    case 'NEXT': {
      if (s.phase !== 'roundOver') return s;
      if (s.round >= s.rounds) return { ...s, phase: 'over' };
      const starter = nextIn(s, s.starter);
      return { ...s, phase: 'turn', round: s.round + 1, starter, current: starter, word: s.words[s.round],
        cited: [], pending: null, result: null, flash: null, endReason: null,
        deadline: a.now + (s.turnMs ?? TURN_MS), remainingMs: s.turnMs ?? TURN_MS };
    }
    default:
      return s;
  }
}

// Podium : les 3 meilleurs scores distincts, un échelon par score (les ex æquo le partagent). [{score, players:[{name,i}]}]
export function podium(players) {
  const steps = [];
  players.map((p, i) => ({ name: p.name, i, score: p.score })).sort((a, b) => b.score - a.score).forEach((p) => {
    const last = steps[steps.length - 1];
    if (last?.score === p.score) last.players.push({ name: p.name, i: p.i });
    else if (steps.length < 3) steps.push({ score: p.score, players: [{ name: p.name, i: p.i }] });
  });
  return steps;
}

// Ex æquo : tous les joueurs au meilleur score.
export function winners(s) {
  const max = Math.max(...s.players.map((p) => p.score));
  return s.players.filter((p) => p.score === max).map((p) => p.name);
}
