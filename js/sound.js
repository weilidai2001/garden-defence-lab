// Music and sound effects, synthesised by Web Audio while the game plays. There are no audio
// files: nothing to download, cache or license, and all of it is original. The music is in
// js/tracks.js; js/cues.js decides which battle events make a sound as the replay plays.
//
// Browsers only allow sound after a tap, so the AudioContext is made on the first one, and it
// is suspended while the page is hidden. With music and sounds both off it is never made.
//
// Every voice and effect takes (context, output, startTime), so tools can render them into an
// OfflineAudioContext as well as play them live.

import { TRACKS, STINGERS, compileTrack } from './tracks.js';

const noop = () => {};
const perContext = typeof WeakMap === 'function' ? new WeakMap() : null;

function shared(ac) {
  let s = perContext && perContext.get(ac);
  if (!s) {
    const len = Math.floor(ac.sampleRate);
    const noise = ac.createBuffer(1, len, ac.sampleRate);
    const data = noise.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
    // A 25% pulse wave, the classic chiptune lead.
    const n = 32;
    const real = new Float32Array(n);
    const imag = new Float32Array(n);
    for (let k = 1; k < n; k++) {
      real[k] = Math.sin(2 * Math.PI * k * 0.25) / (Math.PI * k);
      imag[k] = (1 - Math.cos(2 * Math.PI * k * 0.25)) / (Math.PI * k);
    }
    s = { noise, pulse: ac.createPeriodicWave(real, imag) };
    if (perContext) perContext.set(ac, s);
  }
  return s;
}

function oscillator(ac, type, f, t) {
  const o = ac.createOscillator();
  if (type === 'pulse') o.setPeriodicWave(shared(ac).pulse);
  else o.type = type;
  o.frequency.setValueAtTime(f, t);
  return o;
}

function filter(ac, type, f, q) {
  const b = ac.createBiquadFilter();
  b.type = type;
  b.frequency.value = f;
  b.Q.value = q || 0.7;
  return b;
}

function wobble(ac, param, t, end, rate, depth) {
  const lfo = ac.createOscillator();
  lfo.frequency.value = rate;
  const g = ac.createGain();
  g.gain.value = depth;
  lfo.connect(g);
  g.connect(param);
  lfo.start(t);
  lfo.stop(end);
}

// Attack, decay to sustain, hold until dur, release. Returns when the voice is silent.
function adsr(param, t, dur, peak, a, d, s, r) {
  const end = t + Math.max(dur, a + 0.02);
  param.setValueAtTime(0, t);
  param.linearRampToValueAtTime(peak, t + a);
  param.setTargetAtTime(peak * s, t + a, d / 3);
  param.setTargetAtTime(0, end, r / 3);
  return end + r * 2;
}

function route(ac, node, dest, send) {
  node.connect(dest.dry);
  if (dest.echo && send) {
    const g = ac.createGain();
    g.gain.value = send;
    node.connect(g);
    g.connect(dest.echo);
  }
}

// A short percussive tone: exponential attack and decay, optional pitch glide, filter,
// tremolo (trem) and vibrato (vib).
function tone(ac, out, t, o) {
  const end = t + o.dur;
  const osc = oscillator(ac, o.type || 'sine', o.f, t);
  if (o.f2) osc.frequency.exponentialRampToValueAtTime(o.f2, t + (o.glide || o.dur));
  if (o.vib) wobble(ac, osc.frequency, t, end + 0.05, o.vib.rate, o.vib.depth);
  const g = ac.createGain();
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(o.gain, t + (o.attack || 0.005));
  g.gain.exponentialRampToValueAtTime(0.0001, end);
  let node = osc;
  if (o.filter) {
    const b = filter(ac, o.filter.type, o.filter.f, o.filter.q);
    if (o.filter.f2) b.frequency.exponentialRampToValueAtTime(o.filter.f2, end);
    node.connect(b);
    node = b;
  }
  node.connect(g);
  if (o.trem) {
    const tg = ac.createGain();
    tg.gain.value = 1 - o.trem.depth / 2;
    wobble(ac, tg.gain, t, end + 0.05, o.trem.rate, o.trem.depth / 2);
    g.connect(tg);
    tg.connect(out);
  } else {
    g.connect(out);
  }
  osc.start(t);
  osc.stop(end + 0.05);
}

function noise(ac, out, t, o) {
  const end = t + o.dur;
  const src = ac.createBufferSource();
  src.buffer = shared(ac).noise;
  const b = filter(ac, o.type || 'bandpass', o.f, o.q);
  if (o.f2) b.frequency.exponentialRampToValueAtTime(o.f2, end);
  const g = ac.createGain();
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(o.gain, t + (o.attack || 0.003));
  g.gain.exponentialRampToValueAtTime(0.0001, end);
  src.connect(b);
  b.connect(g);
  g.connect(out);
  src.start(t, Math.random() * 0.5);
  src.stop(end + 0.05);
}

// A soft FM bell: a sine whose brightness fades faster than its volume.
function bell(ac, out, t, f, dur, gain) {
  const car = oscillator(ac, 'sine', f, t);
  const mod = oscillator(ac, 'sine', f * 2, t);
  const mg = ac.createGain();
  mg.gain.setValueAtTime(f * 1.4, t);
  mg.gain.exponentialRampToValueAtTime(f * 0.05, t + 0.35);
  mod.connect(mg);
  mg.connect(car.frequency);
  const g = ac.createGain();
  g.gain.setValueAtTime(0, t);
  g.gain.linearRampToValueAtTime(gain, t + 0.004);
  g.gain.exponentialRampToValueAtTime(0.0005, t + dur);
  car.connect(g);
  g.connect(out);
  car.start(t);
  mod.start(t);
  car.stop(t + dur + 0.05);
  mod.stop(t + dur + 0.05);
  return g;
}

// ---- instruments for the music ----------------------------------------------------------------
// (context, {dry, echo}, start, frequency, duration, velocity)

export const INSTRUMENTS = {
  lead(ac, dest, t, f, dur, vel) {
    const o = oscillator(ac, 'pulse', f, t);
    const lp = filter(ac, 'lowpass', 2600);
    const g = ac.createGain();
    const stop = adsr(g.gain, t, dur * 0.9, 0.075 * vel, 0.008, 0.18, 0.55, 0.12);
    wobble(ac, o.frequency, t + 0.2, stop, 5.5, f * 0.005);
    o.connect(lp);
    lp.connect(g);
    route(ac, g, dest, 0.25);
    o.start(t);
    o.stop(stop);
  },
  flute(ac, dest, t, f, dur, vel) {
    const o = oscillator(ac, 'triangle', f, t);
    const g = ac.createGain();
    const stop = adsr(g.gain, t, dur * 0.92, 0.16 * vel, 0.07, 0.3, 0.8, 0.28);
    wobble(ac, o.frequency, t + 0.25, stop, 5, f * 0.007);
    o.connect(g);
    route(ac, g, dest, 0.3);
    o.start(t);
    o.stop(stop);
  },
  bell(ac, dest, t, f, dur, vel) {
    const g = bell(ac, dest.dry, t, f, Math.max(1.2, dur), 0.07 * vel);
    if (dest.echo) {
      const s = ac.createGain();
      s.gain.value = 0.3;
      g.connect(s);
      s.connect(dest.echo);
    }
  },
  // A struck wooden bar: the note, and a bright overtone that dies almost at once.
  marimba(ac, dest, t, f, dur, vel) {
    const mix = ac.createGain();
    const body = oscillator(ac, 'sine', f, t);
    const gb = ac.createGain();
    gb.gain.setValueAtTime(0, t);
    gb.gain.linearRampToValueAtTime(0.1 * vel, t + 0.004);
    gb.gain.exponentialRampToValueAtTime(0.0005, t + 0.5);
    const ring = oscillator(ac, 'sine', f * 4, t);
    const gr = ac.createGain();
    gr.gain.setValueAtTime(0, t);
    gr.gain.linearRampToValueAtTime(0.035 * vel, t + 0.002);
    gr.gain.exponentialRampToValueAtTime(0.0005, t + 0.08);
    body.connect(gb);
    ring.connect(gr);
    gb.connect(mix);
    gr.connect(mix);
    route(ac, mix, dest, 0.2);
    body.start(t);
    ring.start(t);
    body.stop(t + 0.55);
    ring.stop(t + 0.12);
  },
  bass(ac, dest, t, f, dur, vel) {
    const o = oscillator(ac, 'triangle', f, t);
    const g = ac.createGain();
    const stop = adsr(g.gain, t, dur * 0.9, 0.24 * vel, 0.006, 0.15, 0.8, 0.06);
    o.connect(g);
    g.connect(dest.dry);
    o.start(t);
    o.stop(stop);
  },
  pad(ac, dest, t, f, dur, vel) {
    const lp = filter(ac, 'lowpass', 1000);
    const g = ac.createGain();
    const stop = adsr(g.gain, t, dur, 0.018 * vel, 0.45, 0.6, 0.85, 0.7);
    for (const cents of [-7, 7]) {
      const o = oscillator(ac, 'sawtooth', f, t);
      o.detune.value = cents;
      o.connect(lp);
      o.start(t);
      o.stop(stop);
    }
    lp.connect(g);
    route(ac, g, dest, 0.15);
  },
  kick(ac, dest, t, f, dur, vel) {
    tone(ac, dest.dry, t, { type: 'sine', f: 130, f2: 45, glide: 0.11, dur: 0.22, gain: 0.32 * vel });
  },
  snare(ac, dest, t, f, dur, vel) {
    noise(ac, dest.dry, t, { type: 'bandpass', f: 1900, q: 0.9, dur: 0.13, gain: 0.1 * vel });
    tone(ac, dest.dry, t, { type: 'triangle', f: 200, f2: 140, dur: 0.07, gain: 0.06 * vel });
  },
  hat(ac, dest, t, f, dur, vel) {
    noise(ac, dest.dry, t, { type: 'highpass', f: 7500, dur: 0.035, gain: 0.05 * vel });
  },
};

// Schedule one step of a compiled track or jingle.
export function playStep(ac, dest, compiled, step, t) {
  const evs = compiled.byStep[step];
  if (!evs) return;
  for (const e of evs) {
    const voice = INSTRUMENTS[e.inst];
    const dur = e.len * compiled.stepDur;
    if (!e.freqs.length) voice(ac, dest, t, 0, dur, e.vel);
    else for (const f of e.freqs) voice(ac, dest, t, f, dur, e.vel);
  }
}

// A soft echo for the music, so a few oscillators sound like a room.
export function makeEcho(ac, out) {
  const input = ac.createGain();
  const delay = ac.createDelay(1);
  delay.delayTime.value = 0.33;
  const lp = filter(ac, 'lowpass', 1800);
  const fb = ac.createGain();
  fb.gain.value = 0.3;
  input.connect(delay);
  delay.connect(lp);
  lp.connect(fb);
  fb.connect(delay);
  lp.connect(out);
  return input;
}

// ---- sound effects ----------------------------------------------------------------------------
// (context, output, start, options)

const C6 = 1046.5;

export const SFX = {
  // interface
  tap: (ac, out, t) => tone(ac, out, t, { type: 'sine', f: 880, f2: 660, dur: 0.06, gain: 0.18 }),
  tick: (ac, out, t) => tone(ac, out, t, { type: 'triangle', f: 1400, dur: 0.03, gain: 0.12 }),
  step: (ac, out, t) => tone(ac, out, t, { type: 'triangle', f: 900, dur: 0.025, gain: 0.09 }),
  select(ac, out, t) {
    tone(ac, out, t, { type: 'triangle', f: 660, f2: 990, dur: 0.08, gain: 0.2 });
    tone(ac, out, t + 0.05, { type: 'sine', f: 1320, dur: 0.1, gain: 0.1 });
  },
  whoosh: (ac, out, t) => noise(ac, out, t, { type: 'bandpass', f: 500, f2: 2500, q: 1.2, dur: 0.28, gain: 0.12, attack: 0.08 }),
  back(ac, out, t) {
    noise(ac, out, t, { type: 'bandpass', f: 2200, f2: 600, q: 1.2, dur: 0.2, gain: 0.08, attack: 0.04 });
    tone(ac, out, t, { type: 'sine', f: 520, f2: 380, dur: 0.08, gain: 0.1 });
  },
  page(ac, out, t) {
    noise(ac, out, t, { type: 'highpass', f: 2000, dur: 0.1, gain: 0.07, attack: 0.03 });
    noise(ac, out, t + 0.12, { type: 'highpass', f: 2600, dur: 0.1, gain: 0.05, attack: 0.03 });
  },
  chime(ac, out, t) {
    bell(ac, out, t, C6, 1.2, 0.15);
    bell(ac, out, t + 0.1, 1568, 1.2, 0.11);
  },
  nope(ac, out, t) {
    tone(ac, out, t, { type: 'square', f: 196, dur: 0.09, gain: 0.08, filter: { type: 'lowpass', f: 900 } });
    tone(ac, out, t + 0.12, { type: 'square', f: 185, dur: 0.12, gain: 0.08, filter: { type: 'lowpass', f: 900 } });
  },

  // planning: the same sprout plays when you plant in the plan and when the program plants in battle
  pick(ac, out, t) {
    tone(ac, out, t, { type: 'sine', f: 740, f2: 990, dur: 0.07, gain: 0.16 });
    noise(ac, out, t, { type: 'highpass', f: 4500, dur: 0.03, gain: 0.04 });
  },
  sprout(ac, out, t) {
    noise(ac, out, t, { type: 'lowpass', f: 900, f2: 200, dur: 0.09, gain: 0.18 });
    tone(ac, out, t + 0.02, { type: 'sine', f: 280, f2: 840, glide: 0.12, dur: 0.18, gain: 0.2 });
  },
  move(ac, out, t) {
    tone(ac, out, t, { type: 'triangle', f: 520, dur: 0.05, gain: 0.15 });
    tone(ac, out, t + 0.06, { type: 'triangle', f: 780, dur: 0.06, gain: 0.15 });
  },
  blockAdd(ac, out, t) {
    tone(ac, out, t, { type: 'triangle', f: 392, f2: 784, dur: 0.09, gain: 0.24 });
    tone(ac, out, t + 0.07, { type: 'triangle', f: 587, f2: 1175, dur: 0.12, gain: 0.2 });
    noise(ac, out, t, { type: 'bandpass', f: 3000, dur: 0.05, gain: 0.05 });
  },
  remove(ac, out, t) {
    tone(ac, out, t, { type: 'triangle', f: 660, f2: 220, dur: 0.16, gain: 0.22 });
    noise(ac, out, t, { type: 'lowpass', f: 1200, f2: 300, dur: 0.12, gain: 0.08 });
  },
  go(ac, out, t) {
    [523.25, 659.25, 783.99, C6].forEach((f, i) => {
      tone(ac, out, t + i * 0.07, { type: 'triangle', f, dur: 0.14, gain: 0.2 });
      tone(ac, out, t + i * 0.07, { type: 'sine', f: f * 2, dur: 0.1, gain: 0.05 });
    });
  },

  // the battle (js/cues.js picks which to play as the replay runs)
  hit(ac, out, t, o) {
    // a little higher for the top rows, so a row of spitters doesn't sound like one machine
    const k = 1 + (2 - (o.row >= 0 ? o.row : 2)) * 0.05;
    tone(ac, out, t, { type: 'sine', f: 900 * k, f2: 450 * k, dur: 0.045, gain: 0.14 });
    noise(ac, out, t, { type: 'bandpass', f: 2600 * k, q: 1.5, dur: 0.025, gain: 0.05 });
  },
  frostHit(ac, out, t) {
    tone(ac, out, t, { type: 'sine', f: 1760, f2: 1320, dur: 0.06, gain: 0.1 });
    tone(ac, out, t, { type: 'sine', f: 2637, dur: 0.08, gain: 0.04 });
  },
  freeze(ac, out, t) {
    [2093, 2637, 3136, 4186].forEach((f, i) => tone(ac, out, t + i * 0.035, { type: 'sine', f, dur: 0.12, gain: 0.06 }));
    noise(ac, out, t, { type: 'highpass', f: 6000, f2: 9000, dur: 0.25, gain: 0.03, attack: 0.05 });
  },
  sun(ac, out, t) {
    bell(ac, out, t, 1568, 0.7, 0.12);
    bell(ac, out, t + 0.08, 2093, 0.8, 0.1);
  },
  armed(ac, out, t) {
    tone(ac, out, t, { type: 'sine', f: 220, f2: 660, glide: 0.22, dur: 0.3, gain: 0.2, vib: { rate: 18, depth: 30 } });
    tone(ac, out, t + 0.26, { type: 'triangle', f: 1320, dur: 0.06, gain: 0.08 });
  },
  // a Puffball going off: a soft whump and a cloud of spores
  puff(ac, out, t) {
    noise(ac, out, t, { type: 'lowpass', f: 2500, f2: 250, dur: 0.4, gain: 0.35, attack: 0.01 });
    tone(ac, out, t, { type: 'sine', f: 180, f2: 55, dur: 0.35, gain: 0.4 });
    noise(ac, out, t + 0.05, { type: 'bandpass', f: 1200, q: 0.8, dur: 0.3, gain: 0.1 });
  },
  // a Boom Berry: bigger, with crackle
  boom(ac, out, t) {
    noise(ac, out, t, { type: 'lowpass', f: 6000, f2: 300, dur: 0.55, gain: 0.35 });
    tone(ac, out, t, { type: 'sine', f: 120, f2: 32, dur: 0.6, gain: 0.55 });
    tone(ac, out, t, { type: 'square', f: 900, f2: 60, dur: 0.4, gain: 0.08, filter: { type: 'lowpass', f: 2500, f2: 300 } });
    for (let i = 0; i < 4; i++) noise(ac, out, t + 0.08 + i * 0.06, { type: 'bandpass', f: 3000, q: 4, dur: 0.03, gain: 0.08 });
  },
  defeat(ac, out, t, o) {
    if (o.inv === 'beetle') {
      tone(ac, out, t, { type: 'square', f: 300, f2: 80, dur: 0.35, gain: 0.1, filter: { type: 'lowpass', f: 1200 } });
      noise(ac, out, t, { type: 'lowpass', f: 1500, f2: 200, dur: 0.25, gain: 0.2 });
      tone(ac, out, t + 0.05, { type: 'sine', f: 600, f2: 150, dur: 0.4, gain: 0.15, vib: { rate: 10, depth: 20 } });
    } else if (o.inv === 'snail') {
      noise(ac, out, t, { type: 'bandpass', f: 3200, q: 5, dur: 0.05, gain: 0.25 });
      tone(ac, out, t + 0.03, { type: 'sine', f: 700, f2: 200, dur: 0.35, gain: 0.16, vib: { rate: 9, depth: 25 } });
    } else {
      noise(ac, out, t, { type: 'bandpass', f: 900, f2: 300, q: 2, dur: 0.15, gain: 0.18 });
      tone(ac, out, t, { type: 'sine', f: 800, f2: 250, dur: 0.3, gain: 0.14, vib: { rate: 12, depth: 30 } });
    }
  },
  // a plant eaten: munch, munch, munch, and a sad little fall
  eaten(ac, out, t) {
    for (let i = 0; i < 3; i++) noise(ac, out, t + i * 0.11, { type: 'lowpass', f: 1400, f2: 500, dur: 0.07, gain: 0.25 });
    tone(ac, out, t + 0.33, { type: 'triangle', f: 440, f2: 220, dur: 0.35, gain: 0.14 });
  },
  // a new wave: a garden horn
  wave(ac, out, t) {
    tone(ac, out, t, { type: 'sawtooth', f: 392, dur: 0.22, gain: 0.09, attack: 0.03, filter: { type: 'lowpass', f: 1500 }, vib: { rate: 5.5, depth: 3 } });
    tone(ac, out, t, { type: 'sine', f: 196, dur: 0.22, gain: 0.06, attack: 0.03 });
    tone(ac, out, t + 0.24, { type: 'sawtooth', f: 523.25, dur: 0.5, gain: 0.09, attack: 0.03, filter: { type: 'lowpass', f: 1500 }, vib: { rate: 5.5, depth: 4 } });
    tone(ac, out, t + 0.24, { type: 'sine', f: 261.63, dur: 0.5, gain: 0.06, attack: 0.03 });
  },
  breach(ac, out, t) {
    tone(ac, out, t, { type: 'square', f: 330, f2: 247, dur: 0.28, gain: 0.12, filter: { type: 'lowpass', f: 1300 } });
    tone(ac, out, t + 0.3, { type: 'square', f: 262, f2: 185, dur: 0.5, gain: 0.12, filter: { type: 'lowpass', f: 1100 } });
    tone(ac, out, t, { type: 'sine', f: 90, f2: 45, dur: 0.4, gain: 0.35 });
  },
  // the program at work: an IF going one way or the other, a WAIT UNTIL coming true, a block skipped
  branch(ac, out, t, o) {
    const yes = o.branch !== 'else';
    tone(ac, out, t, { type: 'triangle', f: yes ? 784 : 1175, f2: yes ? 1175 : 784, dur: 0.07, gain: 0.1 });
  },
  until: (ac, out, t) => bell(ac, out, t, 1318.5, 0.5, 0.1),
  skip: (ac, out, t) => tone(ac, out, t, { type: 'triangle', f: 520, f2: 350, dur: 0.08, gain: 0.1 }),
};

// How loud each effect plays, measured by tools/sounds.html against the music (which averages
// about -23 dB, its loudest moments about -21): the battle's big moments (a burst, an invader
// defeated, a plant eaten, a wave, a breach) 1-4 dB above the music's loudest, buttons about 4-6 dB
// below it, seed hits and the program's blips 7-8 dB below, ticks quieter still. No peak above -3 dB.
export const SFX_LEVEL = {
  tap: 3.39, tick: 4.32, step: 4.95, select: 2.99, whoosh: 11.6, back: 4.37, page: 5.13, chime: 0.89, nope: 3.2,
  pick: 3.47, sprout: 2.21, move: 3.67, blockAdd: 2.09, remove: 2.4, go: 1.68,
  hit: 3.94, frostHit: 4.22, freeze: 3.59, sun: 1.36, armed: 2.19, puff: 1.36, boom: 0.82, defeat: 3.13, eaten: 4.32,
  wave: 5.01, breach: 1.57, branch: 4.73, until: 1.58, skip: 4.47,
};

export function playSfx(ac, out, name, t, opts) {
  const g = ac.createGain();
  g.gain.value = SFX_LEVEL[name] || 1;
  g.connect(out);
  SFX[name](ac, g, t, opts || {});
  return g;
}

export const SFX_NAMES = Object.keys(SFX);
export const TRACK_NAMES = Object.keys(TRACKS);
export const STINGER_NAMES = Object.keys(STINGERS);

// ---- the live player ----------------------------------------------------------------------------

const MUSIC_LEVEL = 0.55;
const LOOKAHEAD = 0.3; // seconds of music scheduled ahead, so a slow repaint never makes it stutter
const FADE = 0.8;

const compiled = {};
function track(id) {
  if (!compiled[id]) compiled[id] = compileTrack(TRACKS[id] || STINGERS[id]);
  return compiled[id];
}

const live = {
  ac: null,
  tapped: false,
  music: true,
  sfx: true,
  wanted: null,
  players: [],
  timer: null,
  musicBus: null,
  sfxBus: null,
  echo: null,
};

function AudioCtor() {
  if (typeof window === 'undefined') return null;
  return window.AudioContext || window.webkitAudioContext || null;
}

function context() {
  if (live.ac) return live.ac;
  const Ctor = AudioCtor();
  if (!Ctor || !live.tapped || (!live.music && !live.sfx)) return null;
  let ac;
  try {
    ac = new Ctor();
  } catch (e) {
    return null;
  }
  const comp = ac.createDynamicsCompressor();
  comp.threshold.value = -12;
  comp.ratio.value = 4;
  comp.connect(ac.destination);
  const master = ac.createGain();
  master.gain.value = 0.9;
  master.connect(comp);
  live.musicBus = ac.createGain();
  live.musicBus.gain.value = live.music ? MUSIC_LEVEL : 0;
  live.musicBus.connect(master);
  live.sfxBus = ac.createGain();
  live.sfxBus.connect(master);
  live.echo = makeEcho(ac, live.musicBus);
  // Old iOS only unlocks audio once something has played inside the tap.
  const b = ac.createBufferSource();
  b.buffer = ac.createBuffer(1, 1, 22050);
  b.connect(ac.destination);
  b.start(0);
  live.ac = ac;
  live.timer = setInterval(pump, 60);
  return ac;
}

function resume() {
  const ac = live.ac;
  if (!ac || ac.state === 'running' || ac.state === 'closed') return;
  if (typeof document !== 'undefined' && document.hidden) return;
  const p = ac.resume();
  if (p && p.catch) p.catch(noop);
}

function pump() {
  const ac = live.ac;
  if (!ac || ac.state !== 'running') return;
  const now = ac.currentTime;
  const until = now + LOOKAHEAD;
  const dest = { dry: null, echo: live.echo };
  live.players = live.players.filter((p) => {
    if (p.stopAt !== null && now > p.stopAt + 2) {
      p.gain.disconnect();
      return false;
    }
    dest.dry = p.gain;
    // If the page was busy and we fell behind, skip ahead rather than play a pile of late notes.
    while (p.time < now - 0.05) {
      p.time += p.c.stepDur;
      p.step = (p.step + 1) % p.c.length;
    }
    while (p.time < until && (p.stopAt === null || p.time < p.stopAt)) {
      playStep(ac, dest, p.c, p.step, p.time);
      p.time += p.c.stepDur;
      p.step = (p.step + 1) % p.c.length;
    }
    return true;
  });
}

function fadeOut(p) {
  const ac = live.ac;
  const now = ac.currentTime;
  p.gain.gain.cancelScheduledValues(now);
  p.gain.gain.setValueAtTime(p.gain.gain.value, now);
  p.gain.gain.linearRampToValueAtTime(0, now + FADE);
  p.stopAt = now + FADE;
}

function syncMusic() {
  const ac = live.ac;
  if (!ac) return;
  const want = live.music ? live.wanted : null;
  const current = live.players.filter((p) => p.stopAt === null)[0] || null;
  if (current && current.id === want) return;
  if (current) fadeOut(current);
  if (!want || !TRACKS[want]) return;
  const now = ac.currentTime;
  const gain = ac.createGain();
  gain.gain.setValueAtTime(0, now);
  gain.gain.linearRampToValueAtTime(1, now + FADE);
  gain.connect(live.musicBus);
  live.players.push({ id: want, c: track(want), gain, step: 0, time: now + 0.05, stopAt: null });
  pump();
}

// Call from a tap (the first one makes the AudioContext).
export function unlock() {
  live.tapped = true;
  if (!live.music && !live.sfx) return;
  if (!context()) return;
  resume();
  syncMusic();
}

export function setPrefs(music, sfx) {
  live.music = !!music;
  live.sfx = !!sfx;
  const ac = live.tapped ? context() : live.ac;
  if (!ac) return;
  const now = ac.currentTime;
  live.musicBus.gain.cancelScheduledValues(now);
  live.musicBus.gain.setTargetAtTime(live.music ? MUSIC_LEVEL : 0, now, 0.1);
  if (!live.music && !live.sfx) {
    for (const p of live.players) if (p.stopAt === null) fadeOut(p);
    const s = ac.suspend();
    if (s && s.catch) s.catch(noop);
    return;
  }
  resume();
  syncMusic();
}

// Which track the current screen wants; it starts once a tap has allowed sound.
export function music(id) {
  if (live.wanted === id) return;
  live.wanted = id;
  syncMusic();
}

export function sfx(name, opts) {
  if (!live.sfx) return;
  const ac = live.ac;
  if (!ac || ac.state !== 'running' || !SFX[name]) return;
  const o = opts || {};
  const g = playSfx(ac, live.sfxBus, name, ac.currentTime + 0.01 + (o.delay || 0), o);
  setTimeout(() => g.disconnect(), 3000 + 1000 * (o.delay || 0));
}

// A jingle over the music, which dips while it plays.
export function stinger(name) {
  if (!live.sfx) return;
  const ac = live.ac;
  if (!ac || ac.state !== 'running' || !STINGERS[name]) return;
  const c = track(name);
  const t0 = ac.currentTime + 0.05;
  const dest = { dry: live.sfxBus, echo: null };
  for (let i = 0; i < c.length; i++) playStep(ac, dest, c, i, t0 + i * c.stepDur);
  if (live.music) {
    const g = live.musicBus.gain;
    g.cancelScheduledValues(ac.currentTime);
    g.setTargetAtTime(MUSIC_LEVEL * 0.3, ac.currentTime, 0.05);
    g.setTargetAtTime(MUSIC_LEVEL, t0 + c.duration, 0.4);
  }
}

// Listen for the taps that allow sound, and go quiet while the page is hidden.
export function install() {
  if (typeof document === 'undefined') return;
  const tap = () => unlock();
  for (const type of ['touchend', 'click', 'keydown']) document.addEventListener(type, tap, true);
  document.addEventListener('visibilitychange', () => {
    const ac = live.ac;
    if (!ac) return;
    if (document.hidden) {
      const s = ac.suspend();
      if (s && s.catch) s.catch(noop);
    } else if (live.music || live.sfx) {
      resume();
    }
  });
}
