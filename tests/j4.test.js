import { describe, it, expect } from 'vitest';
import { createGame, step, TURN_MS } from '../src/core/game.js';
import { snapshotGame, turnSecOr, roundsOr, addHistory } from '../src/store/storage.js';
import { drawWords } from '../src/core/words.js';
import fr from '../src/i18n/fr.js';
import en from '../src/i18n/en.js';

const words = ['a1', 'b2', 'c3'];
const mk = (turnMs) => step(null, { type: 'START', players: ['A', 'B'], words, now: 0, turnMs });
const ok = (s, now) => {
  s = step(s, { type: 'SUBMIT', title: 'x', now });
  s = step(s, { type: 'RESULT', id: s.pending.id, status: 'valid', now });
  return s;
};

describe('J4 reglages', () => {
  it('uses the custom time at start', () => {
    const s = mk(45000);
    expect([s.deadline, s.remainingMs, s.turnMs]).toEqual([45000, 45000, 45000]);
  });
  it('defaults to TURN_MS', () => expect(mk(undefined).turnMs).toBe(TURN_MS));
  it('custom time applies to next player and next round', () => {
    let s = ok(mk(45000), 1000);
    s = step(s, { type: 'TICK', now: 1000 + 2500 });
    expect(s.current).toBe(1);
    expect(s.deadline).toBe(3500 + 45000);
    s = step(s, { type: 'TICK', now: 3500 + 45000 });
    expect(s.phase).toBe('roundOver');
    s = step(s, { type: 'NEXT', now: 60000 });
    expect(s.deadline).toBe(60000 + 45000);
  });
  it('round count ends the game', () => {
    let s = createGame({ players: ['A'], words: ['a1', 'b2'], now: 0, turnMs: 10000 });
    expect(s.rounds).toBe(2);
    s = step(s, { type: 'TICK', now: 10000 }); s = step(s, { type: 'NEXT', now: 10000 });
    s = step(s, { type: 'TICK', now: 20000 }); s = step(s, { type: 'NEXT', now: 20000 });
    expect(s.phase).toBe('over');
  });
  it('validates saved settings with fallback', () => {
    expect([turnSecOr(45), turnSecOr(10), turnSecOr(90)]).toEqual([45, 10, 90]);
    for (const v of [undefined, null, '45', 7, 95, 5, 12, NaN, 45.5]) expect(turnSecOr(v)).toBe(30);
    expect([roundsOr(10), roundsOr(30)]).toEqual([10, 30]);
    for (const v of [undefined, '10', 4, 31, 12.5, 0, null]) expect(roundsOr(v)).toBe(20);
  });
  it('old saved game without turnMs resumes with 30 s', () => {
    const old = createGame({ players: ['A', 'B'], words, now: 0 });
    delete old.turnMs;
    const { state } = snapshotGame(old, [], 0);
    let s = ok({ ...state, deadline: 5000 }, 1000);
    s = step(s, { type: 'TICK', now: 3500 });
    expect(s.deadline).toBe(3500 + TURN_MS);
  });
  it('a resumed game keeps its own time', () => {
    const { state } = snapshotGame(mk(60000), [], 0);
    expect(JSON.parse(JSON.stringify(state)).turnMs).toBe(60000);
  });
  it('history entries with and without the new fields coexist', () => {
    const h = addHistory([{ date: 'd', wordLang: 'fr', source: { type: 'random' }, players: [], winners: [] }], { rounds: 30, turnSec: 45 });
    expect(h[0]).toMatchObject({ rounds: 30, turnSec: 45 });
    expect(h[1].rounds).toBeUndefined();
  });
  it('a pool shorter than the round count cannot be drawn', () => {
    const pool = Array.from({ length: 25 }, (_, i) => 'mot' + i);
    expect(() => drawWords(pool, 30)).toThrow();
    expect(drawWords(pool, 20)).toHaveLength(20);
  });
  it('i18n has the new keys in both languages', () => {
    for (const k of ['turnTime', 'roundsLabel', 'nSec', 'nRounds', 'tooShort']) { expect(fr[k]).toBeTruthy(); expect(en[k]).toBeTruthy(); }
  });
});
