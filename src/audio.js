// Every sound in River Blaze is synthesized live with WebAudio — no audio files at all.
// The AudioContext is created lazily on the first user gesture (browsers require one).

let ctx = null;
let master = null, sfxBus = null, musicBus = null, delaySend = null;
let noiseBuf = null;
let engine = null;

let muted = false;
try { muted = localStorage.getItem('riverblaze.muted') === '1'; } catch { /* private mode, no biggie */ }

function ensure() {
  if (ctx) {
    if (ctx.state === 'suspended') ctx.resume();
    return ctx;
  }
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!AC) return null;
  ctx = new AC();
  master = ctx.createGain();
  master.gain.value = muted ? 0 : 1;
  master.connect(ctx.destination);
  sfxBus = ctx.createGain(); sfxBus.gain.value = 0.85; sfxBus.connect(master);
  musicBus = ctx.createGain(); musicBus.gain.value = 0.30; musicBus.connect(master);
  // A shared feedback delay gives the arp its synthwave shimmer.
  const delay = ctx.createDelay(0.6); delay.delayTime.value = 0.23;
  const fb = ctx.createGain(); fb.gain.value = 0.3;
  const wet = ctx.createGain(); wet.gain.value = 0.4;
  delay.connect(fb); fb.connect(delay); delay.connect(wet); wet.connect(musicBus);
  delaySend = delay;
  // Pre-render a second of white noise, reused by every percussive sound.
  noiseBuf = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
  const d = noiseBuf.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  return ctx;
}

// One enveloped oscillator. `at` is an absolute AudioContext time (music), otherwise now.
function tone({ type = 'square', f0 = 440, f1 = null, dur = 0.1, vol = 0.2, when = 0, at = null, send = false, bus = null }) {
  if (!ensure()) return;
  const t0 = (at !== null ? at : ctx.currentTime + when);
  const o = ctx.createOscillator();
  o.type = type;
  o.frequency.setValueAtTime(Math.max(1, f0), t0);
  if (f1 !== null && f1 !== f0) o.frequency.exponentialRampToValueAtTime(Math.max(1, f1), t0 + dur);
  const g = ctx.createGain();
  g.gain.setValueAtTime(vol, t0);
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  o.connect(g);
  g.connect(bus || sfxBus);
  if (send && delaySend) g.connect(delaySend);
  o.start(t0);
  o.stop(t0 + dur + 0.05);
}

// One enveloped filtered noise burst.
function noise({ dur = 0.3, vol = 0.4, f0 = 2000, f1 = 200, type = 'lowpass', q = 1, when = 0, at = null, bus = null }) {
  if (!ensure()) return;
  const t0 = (at !== null ? at : ctx.currentTime + when);
  const s = ctx.createBufferSource();
  s.buffer = noiseBuf; s.loop = true;
  const f = ctx.createBiquadFilter();
  f.type = type; f.Q.value = q;
  f.frequency.setValueAtTime(Math.max(20, f0), t0);
  f.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t0 + dur);
  const g = ctx.createGain();
  g.gain.setValueAtTime(vol, t0);
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  s.connect(f); f.connect(g); g.connect(bus || sfxBus);
  s.start(t0, Math.random());
  s.stop(t0 + dur + 0.05);
}

// ---- music: a tiny lookahead-scheduled synthwave loop (Am–F–C–G) ----
const BPM = 140;
const STEP = 60 / BPM / 4; // 16th note
const CHORDS = [
  { root: 110.0, tones: [0, 3, 7, 12] },  // Am
  { root: 87.31, tones: [0, 4, 7, 12] },  // F
  { root: 130.81, tones: [0, 4, 7, 12] }, // C
  { root: 98.0, tones: [0, 4, 7, 12] },   // G
];
const ARP = [0, 2, 1, 3, 2, 3, 1, 2];
const music = { on: false, step: 0, next: 0 };

function scheduleStep(step, at) {
  const bar = Math.floor(step / 16) % 4;
  const s = step % 16;
  const ch = CHORDS[bar];
  // Driving 8th-note bass.
  if (s % 2 === 0) {
    const oct = (s % 8 === 4) ? 2 : 1;
    tone({ type: 'sawtooth', f0: (ch.root / 2) * oct, dur: 0.13, vol: 0.34, at, bus: musicBus });
  }
  // Kick on the beats, hat on the off-beats.
  if (s % 4 === 0) tone({ type: 'sine', f0: 135, f1: 44, dur: 0.12, vol: 0.5, at, bus: musicBus });
  if (s % 4 === 2) noise({ dur: 0.03, vol: 0.07, f0: 7000, f1: 5000, type: 'highpass', at, bus: musicBus });
  // Sparkly 16th arp through the delay.
  const semi = ch.tones[ARP[s % 8]];
  const f = ch.root * 2 * Math.pow(2, semi / 12);
  tone({ type: 'square', f0: f, dur: 0.09, vol: 0.055, at, send: true, bus: musicBus });
}

let lastShoot = 0;
let lastAlarm = 0;
let lastRefuel = 0;

export const audio = {
  ensure,

  get muted() { return muted; },

  toggleMute() {
    muted = !muted;
    try { localStorage.setItem('riverblaze.muted', muted ? '1' : '0'); } catch { /* ignore */ }
    if (master && ctx) master.gain.setTargetAtTime(muted ? 0 : 1, ctx.currentTime, 0.02);
    return muted;
  },

  shoot() {
    const n = performance.now();
    if (n - lastShoot < 45) return;
    lastShoot = n;
    tone({ type: 'square', f0: 1500, f1: 340, dur: 0.07, vol: 0.11 });
    noise({ dur: 0.05, vol: 0.045, f0: 4200, f1: 1400, type: 'bandpass', q: 1.4 });
  },

  explosion(size = 1) {
    noise({ dur: 0.3 + 0.3 * size, vol: 0.3 + 0.16 * size, f0: 2600, f1: 90 });
    tone({ type: 'sine', f0: 120, f1: 38, dur: 0.4 + 0.2 * size, vol: 0.3 + 0.12 * size });
    noise({ dur: 0.12, vol: 0.14, f0: 5000, f1: 2000, type: 'highpass', when: 0.02 });
  },

  bombWhistle() { tone({ type: 'sine', f0: 1000, f1: 180, dur: 0.7, vol: 0.09 }); },

  bombBig() {
    tone({ type: 'sine', f0: 1200, f1: 110, dur: 0.5, vol: 0.18 });
    noise({ dur: 0.9, vol: 0.55, f0: 3200, f1: 60 });
    tone({ type: 'sine', f0: 90, f1: 32, dur: 0.9, vol: 0.5 });
    noise({ dur: 0.25, vol: 0.2, f0: 6000, f1: 3000, type: 'highpass' });
  },

  splash() { noise({ dur: 0.22, vol: 0.16, f0: 800, f1: 2600, type: 'bandpass', q: 0.8 }); },

  hitmark() { tone({ type: 'sawtooth', f0: 320, f1: 120, dur: 0.07, vol: 0.1 }); },

  refuelTick() {
    const n = performance.now();
    if (n - lastRefuel < 180) return;
    lastRefuel = n;
    tone({ type: 'triangle', f0: 600 + Math.random() * 120, f1: 900, dur: 0.06, vol: 0.09 });
  },

  pickup() {
    tone({ type: 'square', f0: 880, dur: 0.06, vol: 0.12 });
    tone({ type: 'square', f0: 1320, dur: 0.09, vol: 0.12, when: 0.06 });
  },

  bombGain() {
    tone({ type: 'triangle', f0: 520, f1: 1040, dur: 0.18, vol: 0.14 });
    tone({ type: 'triangle', f0: 780, f1: 1560, dur: 0.2, vol: 0.1, when: 0.1 });
  },

  alarm() {
    const n = performance.now();
    if (n - lastAlarm < 700) return;
    lastAlarm = n;
    tone({ type: 'square', f0: 1150, dur: 0.09, vol: 0.08 });
    tone({ type: 'square', f0: 1150, dur: 0.09, vol: 0.08, when: 0.14 });
  },

  whoosh() { noise({ dur: 0.5, vol: 0.22, f0: 250, f1: 2800, type: 'bandpass', q: 1.1 }); },

  zone() {
    [523, 659, 784, 1047].forEach((f, i) =>
      tone({ type: 'triangle', f0: f, dur: 0.16, vol: 0.13, when: i * 0.09, send: true }));
  },

  ui() { tone({ type: 'square', f0: 700, f1: 1200, dur: 0.07, vol: 0.1 }); },

  gameOver() {
    [392, 311, 262, 196].forEach((f, i) =>
      tone({ type: 'sawtooth', f0: f, f1: f * 0.97, dur: 0.32, vol: 0.11, when: i * 0.24 }));
    noise({ dur: 1.2, vol: 0.16, f0: 900, f1: 70, when: 0.25 });
  },

  // ---- continuous engine hum, pitched by speed ----
  engineStart() {
    if (!ensure() || engine) return;
    const o1 = ctx.createOscillator(); o1.type = 'sawtooth'; o1.frequency.value = 70;
    const o2 = ctx.createOscillator(); o2.type = 'sawtooth'; o2.frequency.value = 71.5; // detuned = fat
    const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 340; f.Q.value = 2;
    const g = ctx.createGain(); g.gain.value = 0;
    o1.connect(f); o2.connect(f); f.connect(g); g.connect(sfxBus);
    o1.start(); o2.start();
    engine = { o1, o2, f, g };
    g.gain.setTargetAtTime(0.05, ctx.currentTime, 0.3);
  },

  engineUpdate(speed01, boosting) {
    if (!engine || !ctx) return;
    const t = ctx.currentTime;
    engine.o1.frequency.setTargetAtTime(58 + 66 * speed01 + (boosting ? 26 : 0), t, 0.08);
    engine.o2.frequency.setTargetAtTime(59.5 + 67 * speed01 + (boosting ? 27 : 0), t, 0.08);
    engine.f.frequency.setTargetAtTime(300 + 900 * speed01 + (boosting ? 550 : 0), t, 0.1);
    engine.g.gain.setTargetAtTime(0.04 + 0.03 * speed01 + (boosting ? 0.03 : 0), t, 0.15);
  },

  engineStop(fade = 0.5) {
    if (!engine || !ctx) return;
    const e = engine;
    engine = null;
    e.g.gain.setTargetAtTime(0, ctx.currentTime, fade / 3);
    setTimeout(() => { try { e.o1.stop(); e.o2.stop(); } catch { /* already stopped */ } }, fade * 1000 + 500);
  },

  // ---- music control; pump() is called every frame from the scene ----
  musicStart() {
    if (!ensure()) return;
    music.on = true;
    music.step = 0;
    music.next = ctx.currentTime + 0.1;
  },

  musicStop() { music.on = false; },

  pump() {
    if (!music.on || !ctx) return;
    while (music.next < ctx.currentTime + 0.2) {
      scheduleStep(music.step, music.next);
      music.step++;
      music.next += STEP;
    }
  },
};