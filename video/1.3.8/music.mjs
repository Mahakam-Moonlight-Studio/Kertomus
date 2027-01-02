// Original background score for the Kertomus 1.3.8 films.
//
// Pure synthesis: every sound is built from sine waves and noise in this file.
// No samples, no third-party recordings, no rights to clear. The score is
// released with the repo under the same MIT license as Kertomus, so the films
// can be uploaded anywhere without a music licence or attribution.
//
//   node video/1.3.8/music.mjs 30 out.wav
//   import { renderMusic } from './music.mjs'
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';

const SR = 48000;
const BPM = 96;
const BEAT = 60 / BPM;
const BAR = BEAT * 4; // 2.5 s

const midiHz = (m) => 440 * 2 ** ((m - 69) / 12);

function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const TABLE = 4096;
const SIN = new Float32Array(TABLE + 1);
for (let i = 0; i <= TABLE; i += 1) SIN[i] = Math.sin((i / TABLE) * Math.PI * 2);
function sinLut(phase) {
  let p = phase - Math.floor(phase);
  const x = p * TABLE;
  const i = x | 0;
  return SIN[i] + (SIN[i + 1] - SIN[i]) * (x - i);
}

// One bar of wavetable for the pad: soft, hollow, warm.
function padTable(harmonics) {
  const t = new Float32Array(TABLE);
  let peak = 0;
  for (let i = 0; i < TABLE; i += 1) {
    const ph = (i / TABLE) * Math.PI * 2;
    let s = 0;
    for (let h = 0; h < harmonics.length; h += 1) s += harmonics[h] * Math.sin(ph * (h + 1));
    t[i] = s;
    peak = Math.max(peak, Math.abs(s));
  }
  for (let i = 0; i < TABLE; i += 1) t[i] /= peak;
  return t;
}
const PAD_TABLE = padTable([1, 0.3, 0.13, 0.06, 0.025]);
const BASS_TABLE = padTable([1, 0.32, 0.1]);

function panGains(pan) {
  const p = (Math.max(-1, Math.min(1, pan)) + 1) / 2;
  return [Math.cos((p * Math.PI) / 2), Math.sin((p * Math.PI) / 2)];
}

class Mix {
  constructor(duration) {
    this.n = Math.round(duration * SR);
    this.L = new Float32Array(this.n);
    this.R = new Float32Array(this.n);
    this.sL = new Float32Array(this.n);
    this.sR = new Float32Array(this.n);
  }
  add(i, l, r, send) {
    if (i < 0 || i >= this.n) return;
    this.L[i] += l;
    this.R[i] += r;
    if (send > 0) {
      this.sL[i] += l * send;
      this.sR[i] += r * send;
    }
  }
}

// ---------------------------------------------------------------------------
// Instruments
// ---------------------------------------------------------------------------

// Felt piano: inharmonic partials with faster decay on the upper ones.
const PARTIALS = [
  [1, 1.0, 1.0],
  [2, 0.42, 0.62],
  [3, 0.2, 0.42],
  [4, 0.1, 0.3],
  [5, 0.05, 0.22],
  [6, 0.025, 0.16]
];

function piano(mix, t0, midi, vel, pan, hold, send = 0.34) {
  const f0 = midiHz(midi);
  const start = Math.round(t0 * SR);
  if (start >= mix.n) return;
  const tau = Math.min(3.2, 2.3 * (220 / f0) ** 0.34);
  const cap = hold != null ? hold : 4.2;
  const total = Math.min(mix.n - start, Math.round(Math.min(cap, tau * 4.2) * SR));
  const [gl, gr] = panGains(pan);
  const inc = new Float64Array(PARTIALS.length);
  const env = new Float64Array(PARTIALS.length);
  const dec = new Float64Array(PARTIALS.length);
  const ph = new Float64Array(PARTIALS.length);
  for (let k = 0; k < PARTIALS.length; k += 1) {
    const [h, a, d] = PARTIALS[k];
    inc[k] = (f0 * h * Math.sqrt(1 + 0.0003 * h * h)) / SR;
    env[k] = a;
    dec[k] = Math.exp(-1 / (tau * d * SR));
  }
  const atk = 0.005 * SR;
  const rel = 0.09 * SR;
  const amp = 0.23 * vel;
  for (let i = 0; i < total; i += 1) {
    let s = 0;
    for (let k = 0; k < PARTIALS.length; k += 1) {
      s += env[k] * sinLut(ph[k]);
      ph[k] += inc[k];
      env[k] *= dec[k];
    }
    let e = i < atk ? i / atk : 1;
    const left = total - i;
    if (left < rel) e *= left / rel;
    s *= amp * e;
    mix.add(start + i, s * gl, s * gr, send);
  }
}

function padChord(mix, t0, dur, notes, gain) {
  const start = Math.round(Math.max(0, t0 - 0.12) * SR);
  const release = 1.7;
  const total = Math.min(mix.n - start, Math.round((dur + release + 0.12) * SR));
  if (total <= 0) return;
  const atk = 1.15 * SR;
  const rel = release * SR;
  const durS = dur * SR;
  const amp = (0.11 * gain) / Math.sqrt(notes.length);
  const voices = [];
  for (let n = 0; n < notes.length; n += 1) {
    const f = midiHz(notes[n]);
    const p = n % 2 === 0 ? -0.55 : 0.55;
    for (const cents of [-7, 6]) {
      const [gl, gr] = panGains(p + (cents < 0 ? -0.25 : 0.25));
      voices.push({
        inc: (f * 2 ** (cents / 1200)) / SR,
        ph: ((n * 0.37 + cents * 0.01) % 1 + 1) % 1,
        gl: gl * amp,
        gr: gr * amp,
        lfo: 0.2 + 0.05 * n,
        lfoPh: n * 0.6 + (cents > 0 ? 0.4 : 0)
      });
    }
  }
  for (let i = 0; i < total; i += 1) {
    let a = i < atk ? i / atk : 1;
    // smoothstep the attack, then the release
    if (i < atk) {
      const x = i / atk;
      a = x * x * (3 - 2 * x);
    }
    if (i > durS) {
      const x = Math.min(1, (i - durS) / rel);
      a *= 1 - x * x * (3 - 2 * x);
    }
    let l = 0;
    let r = 0;
    const t = i / SR;
    for (let v = 0; v < voices.length; v += 1) {
      const vo = voices[v];
      const s = PAD_TABLE[(vo.ph * TABLE) | 0] * (0.86 + 0.14 * Math.sin(6.2832 * vo.lfo * t + vo.lfoPh));
      vo.ph += vo.inc;
      if (vo.ph >= 1) vo.ph -= 1;
      l += s * vo.gl;
      r += s * vo.gr;
    }
    mix.add(start + i, l * a, r * a, 0.42);
  }
}

function bassNote(mix, t0, midi, dur, gain) {
  const start = Math.round(t0 * SR);
  if (start >= mix.n) return;
  const total = Math.min(mix.n - start, Math.round((dur + 0.12) * SR));
  const inc = midiHz(midi) / SR;
  let ph = 0;
  const atk = 0.018 * SR;
  const rel = 0.1 * SR;
  const holdS = dur * SR;
  const amp = 0.17 * gain;
  for (let i = 0; i < total; i += 1) {
    let e = i < atk ? i / atk : 1;
    if (i > holdS) e *= Math.max(0, 1 - (i - holdS) / rel);
    e *= 0.72 + 0.28 * Math.exp(-i / (0.35 * SR));
    const s = BASS_TABLE[(ph * TABLE) | 0] * amp * e;
    ph += inc;
    if (ph >= 1) ph -= 1;
    mix.add(start + i, s, s, 0.04);
  }
}

function kick(mix, t0, gain) {
  const start = Math.round(t0 * SR);
  if (start >= mix.n) return;
  const total = Math.min(mix.n - start, Math.round(0.3 * SR));
  const atk = 0.004 * SR;
  let ph = 0;
  const amp = 0.5 * gain;
  for (let i = 0; i < total; i += 1) {
    const f = 46 + 92 * Math.exp(-i / (0.04 * SR));
    ph += f / SR;
    if (ph >= 1) ph -= 1;
    const e = (i < atk ? i / atk : 1) * Math.exp(-i / (0.105 * SR));
    const s = sinLut(ph) * amp * e;
    mix.add(start + i, s, s, 0.03);
  }
}

function shaker(mix, t0, gain, pan, rnd) {
  const start = Math.round(t0 * SR);
  if (start >= mix.n) return;
  const total = Math.min(mix.n - start, Math.round(0.1 * SR));
  const [gl, gr] = panGains(pan);
  const amp = 0.085 * gain;
  const atk = 0.003 * SR;
  let hp = 0;
  let prev = 0;
  for (let i = 0; i < total; i += 1) {
    const x = rnd() * 2 - 1;
    hp = 0.92 * (hp + x - prev);
    prev = x;
    const e = (i < atk ? i / atk : 1) * Math.exp(-i / (0.024 * SR));
    const s = hp * amp * e;
    mix.add(start + i, s * gl, s * gr, 0.12);
  }
}

// ---------------------------------------------------------------------------
// Composition: D major, 4-bar loop Dmaj9 – Bm11 – Gmaj9 – A9sus → D
// ---------------------------------------------------------------------------

const CHORDS = [
  { bass: 38, pad: [50, 57, 61, 64, 66], arp: [62, 66, 69, 73, 69, 76, 73, 69] },
  { bass: 35, pad: [47, 54, 57, 62, 64], arp: [59, 62, 66, 69, 66, 71, 69, 66] },
  { bass: 43, pad: [43, 50, 54, 59, 62], arp: [59, 62, 66, 69, 66, 71, 69, 66] },
  { bass: 45, pad: [45, 52, 57, 62, 64], arp: [57, 62, 64, 67, 64, 69, 67, 64] }
];

const ARP_VEL = [0.56, 0.36, 0.44, 0.32, 0.5, 0.38, 0.44, 0.32];

// [beat, midi, length in beats, velocity]
const THEME = [
  [[0, 78, 1.5, 0.78], [1.5, 76, 0.5, 0.62], [2, 74, 1, 0.7], [3, 69, 1, 0.6]],
  [[0, 71, 1.5, 0.74], [1.5, 74, 0.5, 0.62], [2, 78, 1, 0.74], [3, 76, 1, 0.64]],
  [[0, 74, 1.5, 0.76], [1.5, 71, 0.5, 0.6], [2, 69, 1, 0.68], [3, 71, 1, 0.62]],
  [[0, 76, 2, 0.78], [2, 74, 1, 0.66], [3, 73, 1, 0.64]]
];
const CADENCE = [[0, 74, 1, 0.7], [1, 78, 2.5, 0.76], [3.5, 74, 0.5, 0.5]];

function energyFor(bar, bars) {
  if (bars <= 12) {
    if (bar < 1) return { pad: 0.85, arp: 0.78, bass: 0, kick: 0, shaker: 0, melody: 0 };
    if (bar < 2) return { pad: 0.88, arp: 0.84, bass: 0.72, kick: 0.5, shaker: 0.45, melody: 0 };
    if (bar < 4) return { pad: 0.92, arp: 0.9, bass: 0.85, kick: 0.72, shaker: 0.7, melody: 0 };
    if (bar < 10) return { pad: 1, arp: 1, bass: 1, kick: 1, shaker: 1, melody: 1 };
    if (bar === 10) return { pad: 1, arp: 0.86, bass: 0.86, kick: 0.55, shaker: 0.55, melody: 0.9 };
    return { pad: 1.05, arp: 0.72, bass: 0.75, kick: 0, shaker: 0, melody: 1, final: true };
  }
  if (bar < 2) return { pad: 0.85, arp: 0.78, bass: 0, kick: 0, shaker: 0, melody: 0 };
  if (bar < 4) return { pad: 0.9, arp: 0.86, bass: 0.78, kick: 0, shaker: 0.55, melody: 0 };
  if (bar < 12) return { pad: 1, arp: 0.96, bass: 0.95, kick: 0.9, shaker: 0.95, melody: 0.95 };
  if (bar < 16) return { pad: 1, arp: 1, bass: 1, kick: 1, shaker: 1, melody: 1, double: true };
  if (bar < 20) return { pad: 0.98, arp: 0.78, bass: 0.8, kick: 0, shaker: 0.32, melody: 0.62 };
  if (bar < 32) return { pad: 1, arp: 1, bass: 1, kick: 1, shaker: 1, melody: 1, double: true };
  if (bar < 34) return { pad: 1, arp: 0.82, bass: 0.82, kick: 0.6, shaker: 0.5, melody: 1 };
  return { pad: 1.05, arp: 0.66, bass: 0.7, kick: 0, shaker: 0, melody: 1, final: true };
}

export function renderMusic(duration, outPath) {
  if (!(duration > 0)) throw new Error('duration must be positive');
  const bars = Math.max(1, Math.round(duration / BAR));
  const mix = new Mix(duration);
  const rnd = rng(20270102);

  for (let bar = 0; bar < bars; bar += 1) {
    const tBar = bar * BAR;
    const e = energyFor(bar, bars);
    const chord = e.final ? CHORDS[0] : CHORDS[bar % 4];
    const isLast = bar === bars - 1;

    padChord(mix, tBar, BAR, chord.pad, e.pad);

    // Bass: root on the downbeat and a softer push before beat three.
    if (e.bass > 0) {
      if (isLast || e.final) {
        bassNote(mix, tBar, chord.bass, BEAT * 2.6, e.bass * 0.85);
      } else {
        bassNote(mix, tBar, chord.bass, BEAT * 1.9, e.bass * 0.85);
        bassNote(mix, tBar + BEAT * 2.5, chord.bass, BEAT * 1.0, e.bass * 0.62);
      }
    }

    // Arpeggio on eighth notes, with a little human timing and velocity.
    if (e.arp > 0) {
      for (let s = 0; s < 8; s += 1) {
        if (bar === 0 && s % 2 === 1) continue;
        if (e.final && s > 3) continue;
        const jitter = (rnd() - 0.5) * 0.012;
        const t = tBar + s * (BEAT / 2) + jitter;
        const vel = (ARP_VEL[s] + (rnd() - 0.5) * 0.05) * e.arp;
        const pan = -0.32 + (s % 4) * 0.2 + (rnd() - 0.5) * 0.1;
        piano(mix, Math.max(0, t), chord.arp[s], vel, pan, 1.9, 0.36);
      }
    }

    // Theme from bar four onward, cadence on the last bar. On the 90 s cut the
    // cadence lands once at 1:25 and the last bar lets the chord ring out.
    if (e.melody > 0 && bar >= 4 && !(e.final && bars > 12 && isLast)) {
      const phrase = e.final ? CADENCE : THEME[bar % 4];
      for (const [beat, midi, len, vel] of phrase) {
        const v = vel * e.melody;
        const t = tBar + beat * BEAT + (rnd() - 0.5) * 0.008;
        piano(mix, t, midi, v, 0.08, len * BEAT + 0.5, 0.42);
        if (e.double) piano(mix, t + 0.012, midi + 12, v * 0.42, -0.2, len * BEAT + 0.4, 0.46);
      }
    }

    // Soft pulse: kick on one and the and-of-three, shaker on eighths.
    if (e.kick > 0 && !isLast) {
      kick(mix, tBar, e.kick);
      if (e.kick > 0.6) kick(mix, tBar + BEAT * 2.5, e.kick * 0.72);
    }
    if (e.shaker > 0 && !isLast) {
      for (let s = 0; s < 8; s += 1) {
        const accent = s % 4 === 2 ? 1 : s % 2 === 0 ? 0.55 : 0.7;
        const pan = s % 2 === 0 ? -0.28 : 0.28;
        shaker(mix, tBar + s * (BEAT / 2) + 0.004, e.shaker * accent, pan, rnd);
      }
    }
  }

  // Reverb: 4 damped comb filters and 2 allpasses per channel.
  const wetL = reverb(mix.sL, 0);
  const wetR = reverb(mix.sR, 23);
  const out = new Float32Array(mix.n * 2);
  let peak = 0;
  let hp = 0;
  let hpPrev = 0;
  for (let i = 0; i < mix.n; i += 1) {
    const l = mix.L[i] + wetL[i] * 0.9;
    const r = mix.R[i] + wetR[i] * 0.9;
    // one-pole highpass at ~28 Hz removes DC and sub rumble
    const xl = l;
    hp = 0.9963 * (hp + xl - hpPrev);
    hpPrev = xl;
    const hl = l - hp;
    out[i * 2] = hl;
    out[i * 2 + 1] = r;
    peak = Math.max(peak, Math.abs(hl), Math.abs(r));
  }
  const norm = peak > 0 ? 0.9 / peak : 1;
  for (let i = 0; i < out.length; i += 1) out[i] *= norm;

  writeWav(outPath, out);
  return { path: outPath, duration, bars, peak };
}

function reverb(input, offset) {
  const n = input.length;
  const out = new Float32Array(n);
  const combLens = [1695, 1760, 1623, 1548].map((v) => v + offset);
  const apLens = [605, 480].map((v) => v + offset);
  const combs = combLens.map((len) => ({ buf: new Float32Array(len), idx: 0, lp: 0 }));
  const allpasses = apLens.map((len) => ({ buf: new Float32Array(len), idx: 0 }));
  const room = 0.8;
  const damp = 0.32;
  for (let i = 0; i < n; i += 1) {
    const x = input[i] * 0.25;
    let sum = 0;
    for (let c = 0; c < combs.length; c += 1) {
      const cb = combs[c];
      const y = cb.buf[cb.idx];
      cb.lp = y * (1 - damp) + cb.lp * damp;
      cb.buf[cb.idx] = x + cb.lp * room;
      cb.idx += 1;
      if (cb.idx === cb.buf.length) cb.idx = 0;
      sum += y;
    }
    for (let a = 0; a < allpasses.length; a += 1) {
      const ap = allpasses[a];
      const bufout = ap.buf[ap.idx];
      ap.buf[ap.idx] = sum + bufout * 0.5;
      ap.idx += 1;
      if (ap.idx === ap.buf.length) ap.idx = 0;
      sum = bufout - sum;
    }
    out[i] = sum;
  }
  return out;
}

function writeWav(file, samples) {
  const channels = 2;
  const dataBytes = samples.length * 2;
  const buf = Buffer.alloc(44 + dataBytes);
  buf.write('RIFF', 0);
  buf.writeUInt32LE(36 + dataBytes, 4);
  buf.write('WAVE', 8);
  buf.write('fmt ', 12);
  buf.writeUInt32LE(16, 16);
  buf.writeUInt16LE(1, 20);
  buf.writeUInt16LE(channels, 22);
  buf.writeUInt32LE(SR, 24);
  buf.writeUInt32LE(SR * channels * 2, 28);
  buf.writeUInt16LE(channels * 2, 32);
  buf.writeUInt16LE(16, 34);
  buf.write('data', 36);
  buf.writeUInt32LE(dataBytes, 40);
  for (let i = 0; i < samples.length; i += 1) {
    const s = Math.max(-1, Math.min(1, samples[i]));
    buf.writeInt16LE(Math.round(s * 32767), 44 + i * 2);
  }
  fs.writeFileSync(file, buf);
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const [durArg, outArg] = process.argv.slice(2);
  const duration = Number(durArg);
  if (!duration || !outArg) {
    console.error('Usage: node video/1.3.8/music.mjs <seconds> <out.wav>');
    process.exit(1);
  }
  const info = renderMusic(duration, outArg);
  console.log(`music: ${outArg}  ${info.duration}s  ${info.bars} bars  peak ${info.peak.toFixed(3)}`);
}
