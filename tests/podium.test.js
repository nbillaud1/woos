import { describe, it, expect } from 'vitest';
import { podium } from '../src/core/game.js';

const P = (...scores) => scores.map((score, i) => ({ name: 'J' + (i + 1), score }));
const names = (s) => s.map((x) => x.players.map((p) => p.name));

describe('podium', () => {
  it('3 joueurs : un échelon chacun, trié', () => expect(names(podium(P(2, 9, 5)))).toEqual([['J2'], ['J3'], ['J1']]));
  it('ex æquo : même échelon', () => expect(names(podium(P(7, 7, 6)))).toEqual([['J1', 'J2'], ['J3']]));
  it('au plus 3 échelons pour 8 joueurs', () => {
    const s = podium(P(5, 4, 4, 3, 3, 2, 1, 0));
    expect(names(s)).toEqual([['J1'], ['J2', 'J3'], ['J4', 'J5']]);
  });
  it('tous à égalité, ou un seul joueur : un échelon', () => {
    expect(names(podium(P(0, 0, 0)))).toEqual([['J1', 'J2', 'J3']]);
    expect(names(podium(P(4)))).toEqual([['J1']]);
  });
  it('garde l’indice du joueur (couleur d’avatar)', () => expect(podium(P(1, 3))[0].players[0].i).toBe(1));
});
