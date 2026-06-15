// Tiny synthesized sound engine (WebAudio). No asset files — every effect is
// generated from oscillators so the game stays a single static deploy.

let ctx = null;
let master = null;
let enabled = true;

function ensure() {
  if (ctx) return ctx;
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!AC) return null;
  ctx = new AC();
  master = ctx.createGain();
  master.gain.value = 0.35;
  master.connect(ctx.destination);
  return ctx;
}

// Call once from a user gesture (browsers block audio until then).
export function unlock() {
  const c = ensure();
  if (c && c.state === 'suspended') c.resume();
}

export function setEnabled(v) { enabled = v; }

function blip({ type = 'square', from, to = from, dur = 0.08, gain = 0.3, delay = 0 }) {
  if (!enabled) return;
  const c = ensure();
  if (!c) return;
  const t0 = c.currentTime + delay;
  const osc = c.createOscillator();
  const g = c.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(from, t0);
  osc.frequency.exponentialRampToValueAtTime(Math.max(1, to), t0 + dur);
  g.gain.setValueAtTime(0.0001, t0);
  g.gain.exponentialRampToValueAtTime(gain, t0 + 0.005);
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  osc.connect(g);
  g.connect(master);
  osc.start(t0);
  osc.stop(t0 + dur + 0.02);
}

function noise({ dur = 0.2, gain = 0.3 }) {
  if (!enabled) return;
  const c = ensure();
  if (!c) return;
  const t0 = c.currentTime;
  const len = Math.floor(c.sampleRate * dur);
  const buf = c.createBuffer(1, len, c.sampleRate);
  const data = buf.getChannelData(0);
  for (let i = 0; i < len; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / len);
  const src = c.createBufferSource();
  const g = c.createGain();
  const filt = c.createBiquadFilter();
  filt.type = 'lowpass';
  filt.frequency.value = 1200;
  src.buffer = buf;
  g.gain.value = gain;
  src.connect(filt);
  filt.connect(g);
  g.connect(master);
  src.start(t0);
}

export const SFX = {
  shoot: () => blip({ type: 'square', from: 880, to: 220, dur: 0.07, gain: 0.18 }),
  hitMush: () => blip({ type: 'triangle', from: 320, to: 180, dur: 0.05, gain: 0.16 }),
  killMush: () => blip({ type: 'triangle', from: 500, to: 90, dur: 0.12, gain: 0.22 }),
  hitSegment: () => { blip({ type: 'square', from: 660, to: 130, dur: 0.1, gain: 0.24 }); },
  killHead: () => { blip({ type: 'sawtooth', from: 740, to: 110, dur: 0.16, gain: 0.26 }); },
  spider: () => blip({ type: 'sine', from: 200, to: 60, dur: 0.16, gain: 0.2 }),
  flea: () => blip({ type: 'square', from: 1200, to: 1600, dur: 0.06, gain: 0.1 }),
  scorpion: () => blip({ type: 'sawtooth', from: 140, to: 90, dur: 0.2, gain: 0.18 }),
  death: () => {
    noise({ dur: 0.5, gain: 0.3 });
    blip({ type: 'sawtooth', from: 300, to: 40, dur: 0.5, gain: 0.25 });
  },
  wave: () => {
    [523, 659, 784, 1046].forEach((f, i) =>
      blip({ type: 'square', from: f, to: f, dur: 0.1, gain: 0.16, delay: i * 0.08 }));
  },
  extraLife: () => {
    [659, 784, 1046, 1318].forEach((f, i) =>
      blip({ type: 'triangle', from: f, to: f, dur: 0.12, gain: 0.18, delay: i * 0.07 }));
  },
  coin: () => {
    blip({ type: 'square', from: 988, to: 988, dur: 0.08, gain: 0.18 });
    blip({ type: 'square', from: 1318, to: 1318, dur: 0.14, gain: 0.18, delay: 0.08 });
  },
};
