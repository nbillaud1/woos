import { describe, it, expect } from 'vitest';
import { step, createGame, winners, TURN_MS } from '../src/core/game.js';
import { drawWords } from '../src/core/words.js';
import { mulberry32 } from '../src/core/rng.js';

const words = Array.from({ length: 20 }, (_, i) => `mot${i}`);
const start = (players = ['A', 'B', 'C']) => step(null, { type: 'START', players, words, now: 0 });
const submit = (s, title, now = 1000) => step(s, { type: 'SUBMIT', title, now });
const result = (s, status, now = 2000) => step(s, { type: 'RESULT', id: s.pending.id, status, now });
const ok = (s, title = 'Titre un') => result(submit(s, title), 'valid');

describe('timer', () => {
  it('starts with a 30 s deadline', () => expect(start().deadline).toBe(TURN_MS));
  it('TICK before the deadline changes nothing', () => {
    const s = start();
    expect(step(s, { type: 'TICK', now: 29999 })).toBe(s);
  });
  it('TICK at the deadline ends the round', () => {
    const s = step(start(), { type: 'TICK', now: 30000 });
    expect(s.phase).toBe('roundOver');
    expect(s.endReason).toBe('time');
  });
  it('TICK after the deadline ends the round', () => expect(step(start(), { type: 'TICK', now: 99999 }).phase).toBe('roundOver'));
  it('timer is frozen while checking (no timeout, remaining kept)', () => {
    const s = submit(start(), 'x', 10000);
    expect(s.remainingMs).toBe(20000);
    expect(step(s, { type: 'TICK', now: 999999 }).phase).toBe('checking');
  });
  it('invalid gives back the remaining time', () => {
    const s = result(submit(start(), 'x', 10000), 'invalid', 14000);
    expect(s.phase).toBe('turn');
    expect(s.deadline).toBe(14000 + 20000);
  });
  it('timer is frozen during judge', () => {
    const s = result(submit(start(), 'x', 5000), 'unknown', 9000);
    expect(s.phase).toBe('judge');
    expect(step(s, { type: 'TICK', now: 500000 }).phase).toBe('judge');
  });
  it('PAUSE freezes and RESUME restores the remaining time', () => {
    const p = step(start(), { type: 'PAUSE', now: 12000 });
    expect(step(p, { type: 'TICK', now: 900000 }).phase).toBe('turn');
    expect(step(p, { type: 'RESUME', now: 50000 }).deadline).toBe(50000 + 18000);
  });
});

describe('turns', () => {
  it('rejects 0 and 9 players', () => {
    expect(() => start([])).toThrow();
    expect(() => start(Array(9).fill('x'))).toThrow();
  });
  it('empty title is ignored', () => {
    const s = start();
    expect(submit(s, '   ')).toBe(s);
  });
  it('valid scores +1 and shows the result', () => {
    const s = ok(start());
    expect(s.players[0].score).toBe(1);
    expect(s.phase).toBe('shown');
    expect(s.cited[0]).toMatchObject({ player: 0, how: 'auto' });
  });
  it('after shown, next player gets a fresh 30 s', () => {
    const s = step(ok(start()), { type: 'TICK', now: 4500 });
    expect(s.current).toBe(1);
    expect(s.deadline).toBe(4500 + TURN_MS);
  });
  it('player order wraps around', () => {
    let s = start(['A', 'B']);
    for (let i = 0; i < 2; i++) s = step(ok(s, `t${i}`), { type: 'TICK', now: 1e6 * (i + 1) });
    expect(s.current).toBe(0);
  });
  it('same title in the same round flashes dup and stays on turn', () => {
    let s = step(ok(start()), { type: 'TICK', now: 1e5 });
    s = submit(s, 'TITRE UN!', 1e5 + 100);
    expect(s.phase).toBe('turn');
    expect(s.flash).toBe('dup');
    expect(s.players[1].score).toBe(0);
  });
  it('invalid lets the player retry', () => {
    const s = result(submit(start(), 'x'), 'invalid');
    expect(s).toMatchObject({ phase: 'turn', flash: 'absent', current: 0 });
    expect(submit(s, 'y').phase).toBe('checking');
  });
  it('stale RESULT (wrong id) is ignored', () => {
    const s = submit(start(), 'x');
    expect(step(s, { type: 'RESULT', id: 999, status: 'valid', now: 1 })).toBe(s);
  });
  it('unknown then JUDGE ok scores +1 (judged)', () => {
    const s = step(result(submit(start(), 'x'), 'unknown'), { type: 'JUDGE', ok: true, now: 3000 });
    expect(s.players[0].score).toBe(1);
    expect(s.cited[0].how).toBe('judged');
    expect(s.phase).toBe('shown');
  });
  it('unknown then JUDGE no ends the round', () => {
    const s = step(result(submit(start(), 'x'), 'unknown'), { type: 'JUDGE', ok: false, now: 3000 });
    expect(s).toMatchObject({ phase: 'roundOver', endReason: 'refused' });
    expect(s.players[0].score).toBe(0);
  });
  it('solo game: the same player plays again', () => {
    const s = step(ok(start(['Solo'])), { type: 'TICK', now: 1e5 });
    expect(s.current).toBe(0);
  });
});

describe('rounds', () => {
  const over = (s, now) => step(step(s, { type: 'TICK', now: s.deadline }), { type: 'NEXT', now });
  it('NEXT rotates the starter, changes word and clears cited', () => {
    let s = ok(start());
    s = step(step(s, { type: 'TICK', now: 1e5 }), { type: 'TICK', now: 1e6 });
    const n = step(s, { type: 'NEXT', now: 2e6 });
    expect(n).toMatchObject({ round: 2, starter: 1, current: 1, word: 'mot1', cited: [] });
  });
  it('starter wraps modulo the number of players', () => {
    let s = start(['A', 'B']);
    for (let i = 0; i < 2; i++) s = over(s, 0);
    expect(s.starter).toBe(0);
    expect(s.round).toBe(3);
  });
  it('after round 20 the game is over', () => {
    let s = start();
    for (let i = 0; i < 19; i++) s = over(s, 0);
    expect(s.round).toBe(20);
    s = step(step(s, { type: 'TICK', now: s.deadline }), { type: 'NEXT', now: 0 });
    expect(s.phase).toBe('over');
  });
  it('the same title can be cited again in a new round', () => {
    let s = step(step(ok(start()), { type: 'TICK', now: 1e5 }), { type: 'TICK', now: 1e6 });
    s = step(s, { type: 'NEXT', now: 2e6 });
    expect(submit(s, 'Titre un', 2e6 + 1).phase).toBe('checking');
  });
});

describe('winners', () => {
  it('single winner', () => expect(winners(ok(start()))).toEqual(['A']));
  it('ties return everyone at the top', () => expect(winners(start())).toEqual(['A', 'B', 'C']));
  it('createGame state is serialisable', () => {
    const s = createGame({ players: ['A'], words, now: 0 });
    expect(JSON.parse(JSON.stringify(s))).toEqual(s);
  });
});

describe('drawWords', () => {
  const pool = Array.from({ length: 50 }, (_, i) => `w${i}`);
  it('draws 20 distinct words', () => expect(new Set(drawWords(pool, 20, mulberry32(1))).size).toBe(20));
  it('same seed gives the same draw', () => expect(drawWords(pool, 20, mulberry32(7))).toEqual(drawWords(pool, 20, mulberry32(7))));
  it('throws when the pool is too small', () => expect(() => drawWords(['a', 'a', 'b'], 3)).toThrow());
});
