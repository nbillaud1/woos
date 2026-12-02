// Sons synthétisés (Web Audio, aucun fichier). Rien ne sonne avant unlock() (premier geste) ; sans Web Audio, tout est silencieux.
const hz = (n) => 440 * 2 ** ((n - 69) / 12); // note MIDI → Hz
const MUSIC_VOL = 0.1, DUCK_VOL = 0.03, LOOP_S = 8;
const CHORDS = [[60, 64, 67], [57, 60, 64], [53, 57, 60], [55, 59, 62]]; // Do, La m, Fa, Sol (2 s chacun)

export function createAudio(getCtor = () => globalThis.AudioContext ?? globalThis.webkitAudioContext) {
  let ctx = null, master = null, muted = false, wantMusic = false, hidden = false;
  let music = null, loopTimer = 0, nextT = 0, duckTimer = 0;
  const voices = new Set();
  const safe = (f) => { try { return f(); } catch { /* audio indisponible : silence */ } };

  function voice(freq, t, dur, { type = 'sine', vol = 0.25, to = 0, dest = master } = {}) {
    const o = ctx.createOscillator(), g = ctx.createGain();
    o.type = type; o.frequency.setValueAtTime(freq, t);
    if (to) o.frequency.exponentialRampToValueAtTime(to, t + dur);
    g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(vol, t + 0.01); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g); g.connect(dest); o.start(t); o.stop(t + dur + 0.05);
    voices.add(o); o.onended = () => voices.delete(o);
  }

  const FX = {
    green: (t) => { [72, 76, 79, 84].forEach((n, i) => voice(hz(n), t + i * 0.07, 0.25, { type: 'triangle' })); return 0.5; },
    red: (t) => { voice(110, t, 0.35, { type: 'sawtooth', vol: 0.2, to: 70 }); voice(116, t, 0.35, { type: 'square', vol: 0.1, to: 74 }); return 0.4; },
    tick: (t, n) => { voice(n === 1 ? 1320 : 990, t, 0.06, { type: 'square', vol: 0.12 }); return 0.1; },
    over: (t) => { voice(hz(55), t, 1.4, { vol: 0.35 }); voice(hz(62), t, 1.0, { vol: 0.2 }); voice(hz(67), t + 0.1, 0.9, { type: 'triangle', vol: 0.1 }); return 1.4; },
    fanfare: (t) => {
      [[60, 0], [64, 0.15], [67, 0.3], [72, 0.45]].forEach(([n, d]) => voice(hz(n), t + d, 0.2, { type: 'square', vol: 0.12 }));
      [60, 64, 67, 72].forEach((n) => voice(hz(n), t + 0.7, 1.1, { type: 'triangle', vol: 0.15 }));
      return 1.8;
    },
    pop: (t) => { voice(520, t, 0.07, { vol: 0.12, to: 880 }); return 0.07; },
  };

  function duck(dur) {
    if (!music) return;
    const now = ctx.currentTime;
    music.gain.setTargetAtTime(DUCK_VOL, now, 0.02);
    clearTimeout(duckTimer);
    duckTimer = setTimeout(() => safe(() => music?.gain.setTargetAtTime(MUSIC_VOL, ctx.currentTime, 0.3)), dur * 1000);
  }

  function play(name, arg) {
    if (!ctx || muted) return;
    safe(() => { const d = FX[name](ctx.currentTime, arg); if (name !== 'pop' && name !== 'tick') duck(d); });
  }

  function loop() {
    for (let c = 0; c < CHORDS.length; c++) {
      const t = nextT + c * 2;
      CHORDS[c].forEach((n) => voice(hz(n), t, 2, { type: 'triangle', vol: 0.5, dest: music }));
      voice(hz(CHORDS[c][0] - 24), t, 1.9, { vol: 0.7, dest: music });
      for (let b = 0; b < 4; b++) voice(110, t + b * 0.5, 0.18, { vol: 0.8, to: 45, dest: music }); // grosse caisse douce
    }
    nextT += LOOP_S;
    loopTimer = setTimeout(() => safe(loop), (LOOP_S - 1) * 1000);
  }

  function startMusic() {
    music = ctx.createGain(); music.gain.value = MUSIC_VOL; music.connect(master);
    nextT = ctx.currentTime + 0.1; safe(loop);
  }
  function stopMusic() {
    clearTimeout(loopTimer); clearTimeout(duckTimer);
    for (const o of voices) safe(() => o.stop());
    voices.clear();
    safe(() => music?.disconnect()); music = null;
  }
  function sync() {
    if (!ctx) return;
    const should = !muted && wantMusic && !hidden;
    if (should && !music) safe(startMusic); else if (!should && music) stopMusic();
  }

  return {
    // à appeler sur un geste utilisateur (les navigateurs bloquent l'audio avant)
    unlock() {
      safe(() => {
        if (!ctx) { const C = getCtor(); if (!C) return; ctx = new C(); master = ctx.createGain(); master.connect(ctx.destination); }
        Promise.resolve(ctx.resume?.()).catch(() => {});
        sync();
      });
    },
    mute(b) {
      muted = !!b;
      if (muted) stopMusic(); // arrête aussi les effets en cours
      sync();
    },
    isMuted: () => muted,
    music(on) { wantMusic = !!on; sync(); },
    hidden(b) { hidden = !!b; sync(); },
    play,
    isPlayingMusic: () => !!music,
  };
}

// Tic-tac : un seul son par seconde entière restante (5..1), seulement pendant un tour qui court.
export function createTicker(onTick) {
  let last = 0;
  return (sec, active) => {
    if (!active || sec > 5 || sec < 1) { if (!active || sec > 5) last = 0; return; }
    if (sec !== last) { last = sec; onTick(sec); }
  };
}
