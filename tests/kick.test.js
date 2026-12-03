import { describe, it, expect } from 'vitest';
import { kickMember, parseMessage } from '../worker/src/protocol.js';

const ms = [{ id: 1, name: 'nat', host: true }, { id: 2, name: 'Léa', host: false }, { id: 3, name: 'Sam', host: false }];
describe('retrait d’un invité par l’hôte', () => {
  it('l’hôte retire un invité', () => expect(kickMember(ms, 1, 2).map((m) => m.id)).toEqual([1, 3]));
  it('un invité ne peut retirer personne', () => expect(kickMember(ms, 3, 2)).toBeNull());
  it('l’hôte ne se retire pas lui-même ; id inconnu refusé', () => { expect(kickMember(ms, 1, 1)).toBeNull(); expect(kickMember(ms, 1, 9)).toBeNull(); });
  it('message kick accepté par le protocole', () => expect(parseMessage(JSON.stringify({ type: 'kick', data: { id: 2 } }))).toEqual({ type: 'kick', data: { id: 2 } }));
});
