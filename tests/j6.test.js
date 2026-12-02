import { describe, it, expect, vi, afterEach } from 'vitest';
import { createAudio, createTicker } from '../src/audio/index.js';
import { soundOr } from '../src/store/storage.js';
import fr from '../src/i18n/fr.js';
import en from '../src/i18n/en.js';

// Faux AudioContext : compte les oscillateurs créés et arrêtés.
function fake() {
  const log = { ctx: 0, osc: 0, stopped: 0, resumed: 0 };
  const param = () => ({ value: 0, setValueAtTime() {}, linearRampToValueAtTime() {}, exponentialRampToValueAtTime() {}, setTargetAtTime() {} });
  class Ctx {
    constructor() { log.ctx++; this.currentTime = 0; this.destination = {}; }
    resume() { log.resumed++; return Promise.resolve(); }
    createGain() { return { gain: param(), connect() {}, disconnect() {} }; }
    createOscillator() { log.osc++; return { frequency: param(), connect() {}, start() {}, stop() { log.stopped++; } }; }
  }
  return { Ctx, log };
}
afterEach(() => vi.useRealTimers());

describe('audio', () => {
  it('rien avant le premier geste', () => {
    const { Ctx, log } = fake(); const a = createAudio(() => Ctx);
    a.music(true); a.play('green');
    expect(log.ctx).toBe(0); expect(log.osc).toBe(0);
  });
  it('unlock crée un seul contexte, lance la musique, les effets sonnent', () => {
    vi.useFakeTimers();
    const { Ctx, log } = fake(); const a = createAudio(() => Ctx);
    a.music(true); a.unlock(); a.unlock();
    expect(log.ctx).toBe(1); expect(a.isPlayingMusic()).toBe(true);
    const n = log.osc; a.play('green'); expect(log.osc).toBe(n + 4);
  });
  it('mute arrête tout tout de suite et bloque les sons ; unmute relance la musique', () => {
    vi.useFakeTimers();
    const { Ctx, log } = fake(); const a = createAudio(() => Ctx);
    a.music(true); a.unlock(); a.play('fanfare');
    const n = log.osc, before = log.stopped; a.mute(true);
    expect(log.stopped - before).toBe(n); // chaque voix en cours reçoit stop() expect(a.isPlayingMusic()).toBe(false);
    a.play('red'); a.play('pop'); expect(log.osc).toBe(n);
    a.mute(false); expect(a.isPlayingMusic()).toBe(true);
  });
  it('onglet caché : musique coupée, reprise au retour', () => {
    vi.useFakeTimers();
    const { Ctx } = fake(); const a = createAudio(() => Ctx);
    a.music(true); a.unlock(); a.hidden(true); expect(a.isPlayingMusic()).toBe(false);
    a.hidden(false); expect(a.isPlayingMusic()).toBe(true);
  });
  it('muet au départ : pas de musique après unlock', () => {
    const { Ctx } = fake(); const a = createAudio(() => Ctx);
    a.mute(true); a.music(true); a.unlock(); expect(a.isPlayingMusic()).toBe(false);
  });
  it('sans Web Audio ou contexte qui lève : aucune exception', () => {
    for (const get of [() => undefined, () => { throw new Error('x'); }, () => class { constructor() { throw new Error('y'); } }]) {
      const a = createAudio(get);
      expect(() => { a.music(true); a.unlock(); a.play('green'); a.mute(true); a.mute(false); a.hidden(true); }).not.toThrow();
    }
  });
});

describe('tic-tac', () => {
  it('seulement les 5 dernières secondes, une fois par seconde, et seulement en tour', () => {
    const on = vi.fn(); const tick = createTicker(on);
    for (const s of [30, 6]) tick(s, true);
    expect(on).not.toHaveBeenCalled();
    for (const s of [5, 5, 5, 4, 4, 3, 2, 1, 1, 0, 0]) tick(s, true);
    expect(on.mock.calls.map((c) => c[0])).toEqual([5, 4, 3, 2, 1]);
    tick(3, false); expect(on).toHaveBeenCalledTimes(5);
  });
  it('un nouveau tour rejoue le tic-tac', () => {
    const on = vi.fn(); const tick = createTicker(on);
    tick(2, true); tick(30, true); tick(2, true);
    expect(on).toHaveBeenCalledTimes(2);
  });
});

describe('réglage son', () => {
  it('absent ou invalide → activé ; false → coupé', () => {
    for (const v of [undefined, null, 'non', 0, {}]) expect(soundOr(v)).toBe(true);
    expect(soundOr(true)).toBe(true); expect(soundOr(false)).toBe(false);
  });
  it('libellés FR et EN présents', () => {
    for (const d of [fr, en]) { expect(d.soundOff).toBeTruthy(); expect(d.soundOn).toBeTruthy(); }
  });
});
