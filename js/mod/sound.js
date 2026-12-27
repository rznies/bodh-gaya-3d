// What the city sounds like, made here in Web Audio without a single recording. Silent until the visitor asks for it.
//
//   toggle(), on(yes)    promises of whether it now plays; `failed` when the browser will not start it
//   playing, volume(v)   0..1
//   thunder(dist, power) a clap now; lightning calls it by itself, late by the distance over the speed of sound
//   probe                levels and an analyser, for tests
import * as E from '../engine.js';
import { hooks } from '../hooks.js';
import { roads, roadPoint } from '../props.js';
import { CITY } from '../city.js';
const { sin, cos, exp, max, min, hypot, random, PI, sqrt, pow } = Math,
  cl = (x, a = 0, b = 1) => max(a, min(b, x)),
  ss = (a, b, x) => ((x = cl((x - a) / (b - a))), x * x * (3 - 2 * x)),
  rnd = (a, b) => a + random() * (b - a);
// WO-052: every voice added below is Bodh Gaya's own; this one gate keeps all other cities untouched.
const DESI = CITY.extras === 'bodhgaya';
export let playing = false,
  failed = false;
export const probe = { an: null, level: {}, claps: 0, trains: 0, bells: 0, birds: 0 };
let ctx, master, wet, bed, noise;
let mods = null,
  vol = 0.8;
const v = {}; // the voices that run all the time

// ---- what is where: roads, elevated rail and trees near the ear, gathered as the map arrives ----
const BIN = 125,
  trees = new Map(), // how many in each square of 125 m
  ways = new Map(),
  rails = new Map();
const spot = (x, z) => Math.floor(x / BIN) + ',' + Math.floor(z / BIN);
export function init() {
  hooks.cell.push((cell, D) => {
    const k = cell.key,
      x = cell.mid.x - E.S / 2,
      z = cell.mid.z + E.S / 2,
      R = [],
      L = [];
    for (const r of roads(D)) {
      const out = r.c >= 8 ? L : r.c <= 4 ? R : null;
      if (!out) continue;
      for (let i = 0; i < r.x.length; i += out === R ? 2 : 1) {
        const p = roadPoint(cell, r, i);
        out.push(p[0], r.h ? r.h[i] : 0, p[1], out === R ? 1 - r.c * 0.14 : 1);
      }
    }
    if (R.length) ways.set(k, R);
    if (L.length) rails.set(k, L);
    if (D.t) {
      const T = new Map();
      for (let i = 0; i < D.t.length; i += 4) {
        const s = spot(x + (D.t[i] / 65535) * E.S, z - (D.t[i + 1] / 65535) * E.S);
        T.set(s, (T.get(s) || 0) + 1);
      }
      trees.set(k, T);
    }
  });
  hooks.drop.push((c) => [trees, ways, rails].forEach((m) => m.delete(c.key)));
  document.addEventListener('visibilitychange', () => {
    if (ctx && playing) document.hidden ? ctx.suspend() : ctx.resume();
  });
  import('../mods.js').then((m) => {
    mods = m.mods;
    mods.weather?.onStrike?.push((d, s) => playing && thunder(d, s?.power ?? 0.6, d / 343, s));
  });
}
const cellsNear = (e, r) => {
  const out = [];
  for (const c of E.cells.values()) if (hypot(c.mid.x - e.x, c.mid.z - e.z) < E.S * 0.71 + r) out.push(c.key);
  return out;
};
// loudest and nearest of a list of points, and which side it is on
function hear(map, e, r) {
  let sum = 0,
    best = 1e9,
    p = null;
  for (const k of cellsNear(e, r)) {
    const L = map.get(k);
    if (!L) continue;
    for (let i = 0; i < L.length; i += 4) {
      const d = hypot(L[i] - e.x, L[i + 1] - e.y, L[i + 2] - e.z);
      if (d > r) continue;
      sum += L[i + 3] / (1 + (d / 28) ** 2);
      if (d < best) [best, p] = [d, [L[i], L[i + 1], L[i + 2]]];
    }
  }
  return { sum, d: best, p };
}
const wood = (e) => {
  let n = 0;
  for (const k of cellsNear(e, 200)) {
    const T = trees.get(k);
    if (T)
      for (let i = -1; i <= 1; i++)
        for (let j = -1; j <= 1; j++) n += (T.get(spot(e.x + i * BIN, e.z + j * BIN)) || 0) * (i || j ? 0.5 : 1);
  }
  return n;
};

// ---- raw material ----
function buffer(sec, fill, ch = 2) {
  const n = Math.floor(sec * ctx.sampleRate),
    b = ctx.createBuffer(ch, n, ctx.sampleRate);
  for (let c = 0; c < ch; c++) fill(b.getChannelData(c), n, c);
  return b;
}
// fold the end over the beginning so that a loop has no seam
function seam(d, n, m) {
  for (let i = 0; i < m; i++) {
    const k = i / m;
    d[i] = d[i] * sqrt(k) + d[n - m + i] * sqrt(1 - k);
  }
}
const white = (d, n) => {
  for (let i = 0; i < n; i++) d[i] = random() * 2 - 1;
};
const pink = (d, n) => {
  let a = 0,
    b = 0,
    c = 0;
  for (let i = 0; i < n; i++) {
    const w = random() * 2 - 1;
    a = 0.99765 * a + w * 0.099046;
    b = 0.963 * b + w * 0.2965164;
    c = 0.57 * c + w * 1.0526913;
    d[i] = (a + b + c + w * 0.1848) * 0.16;
  }
  seam(d, n, n >> 3);
};
const brown = (d, n) => {
  let a = 0;
  for (let i = 0; i < n; i++) {
    a = (a + 0.02 * (random() * 2 - 1)) / 1.02;
    d[i] = a * 3.4;
  }
  seam(d, n, n >> 3);
};
// Single drops: a tick as each lands and the small ring of what it lands on
const drops = (rate, lo, hi, ring) => (d, n) => {
  const sr = ctx.sampleRate,
    N = (n / sr) * rate;
  for (let k = 0; k < N; k++) {
    const at = (random() * n) | 0,
      f = lo * pow(hi / lo, random()),
      a = pow(random(), 3.2) * 0.9 + 0.04,
      len = (ring * rnd(0.5, 1.5) * sr) | 0,
      w = (2 * PI * f) / sr;
    for (let i = 0; i < len; i++) {
      const e = exp((-6 * i) / len);
      d[(at + i) % n] += a * e * (sin(w * i) * 0.7 + (i < 40 ? (random() * 2 - 1) * 0.8 : 0));
    }
  }
};
// Field crickets: three quick pulses to a chirp, each singer at its own pitch and pace
const crickets = (d, n, ch) => {
  const sr = ctx.sampleRate;
  for (let k = 0; k < 9; k++) {
    const f = rnd(4100, 5300),
      times = Math.round((n / sr) * rnd(1.6, 3.1)), // a whole number of chirps in the loop
      gap = n / times,
      pulse = rnd(0.014, 0.019) * sr,
      a = pow(random(), 1.6) * 0.2 + 0.03,
      off = random() * gap,
      m = 3 + ((random() * 2) | 0);
    for (let q = 0; q < times; q++) {
      if (random() < 0.07) continue;
      for (let p = 0; p < m; p++) {
        const at = off + q * gap + p * pulse * 1.75;
        for (let i = 0; i < pulse; i++) {
          const j = Math.floor(at + i) % n;
          d[j] += a * sin((PI * i) / pulse) * sin((2 * PI * f * (at + i)) / sr + ch * 0.9 * (k % 3));
        }
      }
    }
  }
};
// Bullfrogs in the wet grass: a long hollow moan, one answering another
const frogs = (d, n, ch) => {
  const sr = ctx.sampleRate;
  for (let k = 0; k < 5; k++) {
    const f = rnd(175, 255),
      gap = n / Math.round((n / sr) * rnd(0.55, 0.95)),
      a = rnd(0.08, 0.3) * (ch ? k / 5 + 0.2 : 1.2 - k / 5),
      off = random() * gap;
    for (let at = off; at < n + off - 1; at += gap) {
      const len = rnd(0.42, 0.6) * sr;
      for (let i = 0; i < len; i++) {
        const t = i / sr,
          e = sin((PI * i) / len) ** 0.6,
          p = 2 * PI * (f * t + 9 * t * t);
        d[Math.floor(at + i) % n] +=
          a * e * (sin(p) + 0.5 * sin(2 * p) + 0.22 * sin(3 * p)) * (0.75 + 0.25 * sin(2 * PI * 31 * t));
      }
    }
  }
};
const gain = (g, to) => {
  const n = ctx.createGain();
  n.gain.value = g;
  n.connect(to);
  return n;
};
const filt = (type, f, q, to) => {
  const n = ctx.createBiquadFilter();
  n.type = type;
  n.frequency.value = f;
  n.Q.value = q;
  n.connect(to);
  return n;
};
const pan = (p, to) => {
  if (!ctx.createStereoPanner) return to;
  const n = ctx.createStereoPanner();
  n.pan.value = p;
  n.connect(to);
  return n;
};
const loop = (buf, to, rate = 1) => {
  const s = ctx.createBufferSource();
  s.buffer = buf;
  s.loop = true;
  s.playbackRate.value = rate;
  s.connect(to);
  s.start(0, random() * buf.duration);
  return s;
};
const pause = () => new Promise((r) => setTimeout(r));

async function build() {
  master = ctx.createGain();
  master.gain.value = 0;
  const squash = ctx.createDynamicsCompressor();
  squash.threshold.value = -16;
  squash.ratio.value = 5;
  squash.release.value = 0.4;
  master.connect(squash).connect(ctx.destination);
  probe.an = ctx.createAnalyser();
  probe.an.fftSize = 8192;
  squash.connect(probe.an);
  bed = gain(1, master);
  noise = { white: buffer(3, white), pink: buffer(7, pink), brown: buffer(11, brown) };
  await pause();
  // the street canyons give a clap back for seconds
  const rev = ctx.createConvolver();
  rev.buffer = buffer(4.5, (d, n) => {
    let a = 0;
    for (let i = 0; i < n; i++) {
      const t = i / n;
      a += ((random() * 2 - 1) * exp(-5.2 * t) * (0.6 + 0.4 * sin(t * 47) * sin(t * 13)) - a) * (0.42 - 0.36 * t); // duller as it dies
      d[i] = a;
    }
  });
  rev.connect(gain(0.9, master));
  wet = gain(1, rev);
  await pause();

  v.hiss = gain(0, bed);
  loop(noise.pink, filt('highpass', 1400, 0.4, (v.hissTop = filt('lowpass', 8000, 0.3, v.hiss))));
  v.drops = gain(0, bed);
  loop(buffer(5, drops(210, 1700, 6800, 0.006)), v.drops);
  await pause();
  v.splash = gain(0, bed); // on puddles, tin and awnings, close by
  loop(buffer(7, drops(46, 520, 2300, 0.024)), v.splash);
  await pause();

  v.wind = gain(0, bed);
  v.windF = filt('bandpass', 320, 0.7, v.wind);
  loop(noise.pink, v.windF, 0.83);
  v.rush = gain(0, bed);
  v.rushF = filt('bandpass', 900, 1.1, (v.rushP = pan(0, v.rush)));
  loop(noise.white, v.rushF, 0.9);

  v.rumble = gain(0, bed);
  loop(noise.brown, filt('lowpass', 170, 0.5, v.rumble));
  v.road = gain(0, bed);
  v.roadP = pan(0, v.road);
  loop(noise.pink, filt('highpass', 160, 0.5, (v.roadF = filt('lowpass', 900, 0.4, v.roadP))), 0.71);

  // the nearest train: wheels, and motors that sing higher the faster it goes. The oscillators start with the first train
  v.rail = gain(0, bed);
  v.railP = pan(0, v.rail);
  loop(noise.brown, gain(1.5, filt('lowpass', 420, 0.5, v.railP)), 1.6);
  loop(noise.pink, gain(0.28, filt('bandpass', 1300, 1.2, v.railP)), 0.95);

  v.night = gain(0, bed);
  loop(buffer(8, crickets), filt('highpass', 2500, 0.5, v.night));
  await pause();
  v.frog = gain(0, bed);
  loop(buffer(9, frogs), filt('lowpass', 1100, 0.5, v.frog));
  if (DESI) {
    // WO-052: a warm chanting drone around the sacred places. Three detuned voices - root 108 Hz, its
    // fifth, and a twin 0.4 Hz off for slow natural beating - softened at 680 Hz and fed through a
    // resonant formant that a 0.11 Hz breath moves +/-110 Hz, so it swells like distant voices.
    v.chant = gain(0, bed);
    v.chantF = filt('bandpass', 420, 1.4, v.chant);
    const soft = filt('lowpass', 680, 0.6, v.chantF);
    for (const [type, f, a] of [
      ['sawtooth', 108, 0.5],
      ['triangle', 162, 0.32],
      ['sawtooth', 108.4, 0.42],
    ]) {
      const o = ctx.createOscillator();
      o.type = type;
      o.frequency.value = f;
      o.connect(gain(a, soft));
      o.start();
    }
    const lfo = ctx.createOscillator();
    lfo.type = 'sine';
    lfo.frequency.value = 0.11;
    lfo.connect(gain(110, v.chantF.frequency));
    lfo.start();
    v.chant.connect(gain(0.35, wet));
    // WO-052: the pilgrim market murmur of the East Approach Corridor: looped pink noise through the
    // voice band, panned slightly toward the corridor midpoint (898, 232.6) as the ear moves.
    v.market = gain(0, bed);
    v.marketP = pan(0, v.market);
    loop(noise.pink, filt('bandpass', 520, 1.1, filt('highpass', 220, 0.5, v.marketP)));
  }
}
let want = false,
  making = null; // it takes a second or two to build: a hasty second click waits for the same building, and its wish counts
export async function on(yes = true) {
  want = yes;
  if (yes === playing) return playing;
  if (yes) {
    try {
      if (!ctx) {
        ctx = new (window.AudioContext || window.webkitAudioContext)({ latencyHint: 'playback' });
        ctx.resume();
        making = build();
      }
      await making;
      await (want ? ctx.resume() : ctx.suspend());
      failed = false;
    } catch {
      failed = true;
      want = false;
      return false;
    }
    if (!want || playing) return playing;
    playing = true;
    sense = 0;
    seen = -1;
  } else playing = false;
  master?.gain.setTargetAtTime(playing ? vol : 0, ctx.currentTime, playing ? 0.7 : 0.15);
  if (!playing) setTimeout(() => !want && ctx?.suspend(), 900);
  return playing;
}
export const toggle = () => on(!want);
export function volume(x) {
  vol = cl(x);
  if (playing) master.gain.setTargetAtTime(vol, ctx.currentTime, 0.1);
}

// ---- things that happen ----
const burst = (buf, at, len, out, rate = 1) => {
  const s = ctx.createBufferSource();
  s.buffer = buf;
  s.playbackRate.value = rate;
  s.connect(out);
  s.start(at, random() * (buf.duration - 0.1));
  s.stop(at + len);
  s.loop = true;
  return s;
};
// which side a point is on, -1..1
function side(x, z) {
  const m = E.camera.matrixWorld.elements,
    dx = x - m[12],
    dz = z - m[14];
  return cl(((dx * m[0] + dz * m[2]) / (hypot(dx, dz) || 1)) * 0.8, -0.8, 0.8);
}
export function thunder(dist = 1500, power = 0.6, wait = 0, at) {
  if (!playing) return;
  probe.claps++;
  const t = ctx.currentTime + wait,
    near = exp(-dist / 1500),
    p = at ? side(at.x, at.z) * (0.3 + 0.7 * near) : rnd(-0.4, 0.4),
    // air swallows the high notes first: a crack close by, a mutter from the horizon
    top = 90 + 5200 * exp(-dist / 900),
    loud = cl(0.25 + 0.9 * power) * (0.35 + 1.1 * near),
    out = gain(1, pan(p, master)),
    f = filt('lowpass', top, 0.4, out);
  f.connect(gain(0.5, wet));
  if (dist < 1700) {
    // the tearing sound just before, and the crack
    const g = gain(0, f);
    burst(noise.white, t, 0.9, filt('highpass', 700, 0.5, g));
    g.gain.setValueAtTime(0, t);
    for (let i = 0, u = t; i < 7; i++, u += rnd(0.015, 0.09)) {
      g.gain.linearRampToValueAtTime(loud * near * rnd(0.4, 1.3), u + 0.004);
      g.gain.exponentialRampToValueAtTime(0.02, u + rnd(0.03, 0.09));
    }
    g.gain.linearRampToValueAtTime(0, t + 0.9);
  }
  // then the roll: the far parts of the channel arriving one after another
  const len = rnd(4, 6.5) + dist / 1600,
    g = gain(0, f),
    n = 7 + ((random() * 6) | 0);
  burst(noise.brown, t, len, g, rnd(0.8, 1.25));
  g.gain.setValueAtTime(0.0001, t);
  for (let i = 0; i < n; i++) {
    const u = t + len * 0.86 * pow((i + random() * 0.7) / n, 1.25),
      a = loud * 3.4 * (1 - (u - t) / len) * rnd(0.35, 1);
    g.gain.setTargetAtTime(a, u, 0.05 + 0.1 * (1 - near));
    g.gain.setTargetAtTime(a * 0.25, u + rnd(0.14, 0.3), 0.25);
  }
  g.gain.setTargetAtTime(0, t + len * 0.84, len * 0.04);
}
// The sacred places a temple bell belongs to (WO-016): CITY.spots whose id or name says mahabodhi, temple,
// monastery, stupa or buddha, held as scene points [x, z]: x is east, z is minus north. A city with no such
// spots keeps its silence.
let sacred = null;
const SACRED = /mahabodhi|temple|monastery|stupa|buddh/i;
function sacredSpots() {
  if (!sacred) {
    sacred = [];
    for (const s of CITY.spots || []) if (SACRED.test(s[0] + ' ' + s[1])) sacred.push([s[3], -s[4]]);
  }
  return sacred;
}
// A bronze temple bell, struck now and then near the sacred places: three sine partials, a fundamental near
// 216 Hz and the 2.76x and 5.40x overtones cast bronze actually rings with, each dying away exponentially, the
// high ones sooner, sent to the street and into the reverb. No recording, like every sound here. The parameter
// is called gain, so the gain() helper is shadowed inside: the few nodes are made by hand.
const BELL = [
  [1, 1, 3.8], // the fundamental: the long ring
  [2.76, 0.4, 2.3], // first overtone
  [5.4, 0.16, 1.2], // second overtone, gone in a moment
];
export function bell(gain = 0.08) {
  if (!playing || !ctx) return;
  probe.bells++;
  const t = ctx.currentTime + 0.03,
    f = 216 * rnd(0.98, 1.02),
    out = ctx.createGain(),
    send = ctx.createGain();
  out.gain.value = 1;
  send.gain.value = 0.45;
  out.connect(pan(rnd(-0.3, 0.3), master));
  out.connect(send);
  send.connect(wet);
  for (const [k, a, dec] of BELL) {
    const o = ctx.createOscillator(),
      g = ctx.createGain();
    o.type = 'sine';
    o.frequency.value = f * k;
    o.connect(g);
    g.connect(out);
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(gain * a, t + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dec);
    o.start(t);
    o.stop(t + dec + 0.05);
  }
}
// WO-052: daylight birds, Bodh Gaya only. Mostly a small flock: two or three quick upward sine
// whistles, gently panned, sent softly to the street and the reverb. Now and then a distant Indian
// koel, "ku-oo": one warm sine rising ~950 -> ~1320 Hz over 0.42 s, mostly into the reverb so it
// stays far away. No recording, like every sound here.
function birdChirp() {
  if (!DESI || !playing || !ctx) return;
  probe.birds++;
  const t = ctx.currentTime + 0.02;
  if (random() < 0.7) {
    const out = pan(rnd(-0.5, 0.5), master),
      send = gain(0.3, wet),
      n = 2 + ((random() * 2) | 0);
    for (let i = 0; i < n; i++) {
      const at = t + i * rnd(0.09, 0.17),
        len = rnd(0.06, 0.11),
        f = rnd(2200, 3800),
        o = ctx.createOscillator(),
        g = ctx.createGain();
      o.type = 'sine';
      o.frequency.setValueAtTime(f * rnd(0.9, 1), at);
      o.frequency.exponentialRampToValueAtTime(f * rnd(1.15, 1.4), at + len);
      o.connect(g);
      g.connect(out);
      g.connect(send);
      g.gain.setValueAtTime(0, at);
      g.gain.linearRampToValueAtTime(rnd(0.012, 0.028), at + len * 0.35);
      g.gain.exponentialRampToValueAtTime(0.0001, at + len);
      o.start(at);
      o.stop(at + len + 0.02);
    }
  } else {
    const o = ctx.createOscillator(),
      g = ctx.createGain(),
      len = 0.42;
    o.type = 'sine';
    o.frequency.setValueAtTime(rnd(930, 970), t);
    o.frequency.exponentialRampToValueAtTime(rnd(1280, 1360), t + len);
    o.connect(g);
    g.connect(pan(rnd(-0.6, 0.6), master));
    g.connect(gain(0.55, wet));
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(0.028, t + 0.08);
    g.gain.setValueAtTime(0.028, t + len * 0.75);
    g.gain.exponentialRampToValueAtTime(0.0001, t + len + 0.14);
    o.start(t);
    o.stop(t + len + 0.16);
  }
}
// the tuk-tuk: a two-stroke that putters, and under it the breath of the jets
function motor() {
  const m = (v.motor = { out: gain(0, bed) });
  m.f = filt('lowpass', 700, 1.2, m.out);
  m.chop = gain(0.55, m.f);
  m.osc = [
    ['sawtooth', 1, 0.5],
    ['square', 0.5, 0.35],
    ['sawtooth', 2.01, 0.16],
  ].map(([type, k, a]) => {
    const o = ctx.createOscillator();
    o.type = type;
    o.connect(gain(a, m.chop));
    o.start();
    return [o, k];
  });
  // it misses a beat now and then, as they do
  const l = ctx.createOscillator();
  l.type = 'square';
  l.connect(gain(0.4, m.chop.gain));
  l.start();
  m.osc.push([l, 0.25]);
  m.jet = gain(0, bed);
  m.jetF = filt('bandpass', 420, 0.6, m.jet);
  loop(noise.pink, m.jetF, 0.9);
  m.fan = gain(0, bed);
  loop(noise.white, filt('bandpass', 2300, 5, m.fan), 0.7);
}
function drive(s) {
  if (!v.motor) motor();
  const m = v.motor,
    air = 1 - s.stand,
    hz = 34 + 46 * s.beat + 0.9 * s.v + 3 * sin(swell * 5.1);
  for (const [o, k] of m.osc) to(o.frequency, hz * k, 0.12);
  to(m.f.frequency, 420 + 900 * s.beat + 12 * s.v, 0.15);
  to(m.out.gain, 0.03 + 0.045 * s.beat, 0.12);
  to(m.jet.gain, air * (0.05 + 0.24 * s.beat), 0.18);
  to(m.jetF.frequency, 260 + 420 * s.beat + 9 * s.v, 0.2);
  to(m.fan.gain, air * 0.025 * (1 + s.slow), 0.3);
}
function park() {
  const m = v.motor;
  if (m) for (const g of [m.out, m.jet, m.fan]) to(g.gain, 0, 0.3);
}
// a vehicle going by: tyres, and an engine that drops in pitch as it passes
function passby(h, w) {
  const t = ctx.currentTime + 0.05,
    len = rnd(2.6, 5),
    mid = t + len * 0.5,
    g = gain(0, bed),
    a = cl(0.34 * exp(-h.d / 45)),
    dir = random() < 0.5 ? 1 : -1,
    p = ctx.createStereoPanner?.();
  if (p) {
    p.pan.setValueAtTime(-0.75 * dir, t);
    p.pan.linearRampToValueAtTime(0.75 * dir, t + len);
    p.connect(g);
  }
  const to = p || g,
    f = filt('bandpass', 700 + 1500 * w, 0.5, to);
  burst(noise.pink, t, len, f);
  g.gain.setValueAtTime(0, t);
  g.gain.setTargetAtTime(a, t + len * 0.18, len * 0.13);
  g.gain.setTargetAtTime(0, mid, len * 0.12);
  const kind = random(),
    base = kind < 0.3 ? rnd(95, 135) : kind < 0.45 ? rnd(62, 74) : rnd(38, 55), // motorcycle, tuk-tuk, car
    o = ctx.createOscillator(),
    og = gain(kind < 0.45 ? 0.3 : 0.16, filt('lowpass', kind < 0.45 ? 1500 : 420, 0.8, to));
  o.type = 'sawtooth';
  o.frequency.setValueAtTime(base * 1.05, t);
  o.frequency.setValueAtTime(base * 1.05, mid - 0.35);
  o.frequency.linearRampToValueAtTime(base * 0.93, mid + 0.35);
  if (kind >= 0.3 && kind < 0.45) {
    // the two-stroke's putter
    const l = ctx.createOscillator(),
      lg = gain(0.24, og.gain);
    l.type = 'square';
    l.frequency.value = rnd(15, 19);
    l.connect(lg);
    l.start(t);
    l.stop(t + len);
  }
  o.connect(og);
  o.start(t);
  o.stop(t + len);
}
// a train on the viaduct: wheels on slab track, and the whine of the motors
function train(h) {
  probe.trains++;
  const t = ctx.currentTime + 0.05,
    len = rnd(9, 13),
    a = cl(0.5 * exp(-h.d / 110)),
    g = gain(0, pan(h.p ? side(h.p[0], h.p[2]) : 0, bed));
  g.gain.setValueAtTime(0, t);
  g.gain.setTargetAtTime(a, t, len * 0.2);
  g.gain.setTargetAtTime(0, t + len * 0.6, len * 0.12);
  burst(noise.brown, t, len, gain(1.5, filt('lowpass', 420, 0.5, g)), 1.6);
  burst(noise.pink, t, len, gain(0.28, filt('bandpass', 1300, 1.2, g)));
  const w = gain(0.075, filt('lowpass', 2600, 0.4, g));
  for (const [m, lv] of MOTOR) {
    const o = ctx.createOscillator();
    o.type = 'triangle';
    o.frequency.setValueAtTime(290 * m, t);
    o.frequency.linearRampToValueAtTime(410 * m, t + len * 0.45);
    o.frequency.linearRampToValueAtTime(250 * m, t + len);
    o.connect(gain(lv, w));
    o.start(t);
    o.stop(t + len);
  }
}

const MOTOR = [
  [1, 1],
  [2.02, 0.6],
  [5.1, 0.28],
];
// where the trains are known one by one (js/hero/rail.js), follow the nearest
function follow(eye) {
  let best = 1e9,
    q = null;
  for (const t of mods.rail.trains()) {
    const d = hypot(t.x - eye.x, t.h - eye.y, t.y + eye.z);
    if (d < best) [best, q] = [d, t];
  }
  if (q && best < 420 && !v.motor) {
    const f = filt('lowpass', 2600, 0.4, gain(0.075, v.railP));
    v.motor = MOTOR.map(([m, lv]) => {
      const o = ctx.createOscillator();
      o.type = 'triangle';
      o.frequency.value = 200 * m;
      o.connect(gain(lv, f));
      o.start();
      return o;
    });
  }
  const run = q ? ss(0.3, 9, q.speed) : 0;
  probe.level.rail = q ? 0.55 * exp(-best / 105) * (0.12 + 0.88 * run) : 0;
  to(v.rail.gain, probe.level.rail);
  if (!q || best > 420) return;
  if (v.railP.pan) to(v.railP.pan, side(q.x, -q.y) * ss(5, 45, best));
  v.motor.forEach((o, i) => to(o.frequency, (170 + 15 * q.speed) * MOTOR[i][0], 0.3));
}

// ---- mixing, a few times a second ----
let sense = 0,
  nextCar = 2,
  nextTrain = 6,
  nextBell = 12,
  nextBird = 5,
  R = { sum: 0, d: 1e9 },
  T = { sum: 0, d: 1e9 },
  W = 0,
  swell = 0;
const to = (p, x, k = 0.25) => p.setTargetAtTime(x, ctx.currentTime, k);
export function update(dt, eye) {
  if (!playing) return;
  const n = mods?.weather?.now ?? { rain: 0, wet: 0, cover: 0 },
    b = mods?.bird,
    fly = !!b?.flying?.(),
    s = b?.state;
  nextCar -= dt;
  nextTrain -= dt;
  nextBell -= dt;
  if (DESI) nextBird -= dt;
  swell += dt;
  if ((sense -= dt) > 0) return;
  sense = 0.15;
  if (fly && s) drive(s);
  else park();
  const y = max(eye.y, 0),
    night = E.G.uNight.value,
    L = probe.level;
  if (y < 500) {
    R = hear(ways, eye, 220);
    T = hear(rails, eye, 260);
    W = wood(eye);
  } else R = T = { sum: 0, d: 1e9 };
  const low = exp(-y / 60),
    quiet = E.hour > 1 && E.hour < 5 ? 0.4 : 1;
  // rain: all round at any height, but the drops themselves only near something to land on
  const under = fly ? s.height : y;
  L.hiss = 0.34 * pow(n.rain, 0.7) * (0.55 + 0.45 * exp(-under / 90));
  L.drops = 0.5 * n.rain * exp(-under / 22);
  L.splash = 0.42 * pow(n.rain, 0.6) * exp(-under / 14) + 0.1 * max(n.wet - n.rain, 0) * exp(-under / 8);
  to(v.hiss.gain, L.hiss);
  to(v.drops.gain, L.drops);
  to(v.splash.gain, L.splash);
  to(v.hissTop.frequency, 4200 + 5200 * n.rain);
  // wind: past the ears in flight, over the roofs otherwise
  const speed = fly ? s.vel.length() : 0,
    gust = 0.75 + 0.25 * sin(swell * 0.7) * sin(swell * 0.31 + 1) + 0.12 * sin(swell * 2.3);
  L.wind = (0.05 + 0.13 * ss(8, 260, y) + 0.12 * n.rain) * gust + 0.3 * ss(5, 36, speed) * gust;
  L.rush = 0.17 * ss(16, 38, speed) + (fly ? 0.03 * s.tuck : 0);
  to(v.wind.gain, L.wind);
  to(v.windF.frequency, 230 + 14 * speed + 90 * gust);
  to(v.rush.gain, L.rush);
  to(v.rushF.frequency, 600 + 26 * speed);
  if (fly && v.rushP.pan) to(v.rushP.pan, cl(s.bank * 0.7, -0.7, 0.7));
  // the city itself
  L.rumble = (0.16 + 0.3 * exp(-y / 240)) * (0.55 + 0.45 * quiet) * ss(9000, 1500, y);
  L.road = cl(0.05 * pow(R.sum, 0.6), 0, 0.34) * quiet;
  to(v.rumble.gain, L.rumble);
  to(v.road.gain, L.road);
  to(v.roadF.frequency, 700 + 900 * low + 2300 * n.wet); // wet asphalt hisses
  if (R.p && v.roadP.pan) to(v.roadP.pan, side(R.p[0], R.p[2]) * ss(6, 40, R.d) * 0.6, 0.5);
  // crickets keep still in heavy rain; frogs wait for it
  const green = ss(4, 60, W) * exp(-y / 45) * night;
  L.night = 0.32 * green * (1 - 0.85 * ss(0.1, 0.6, n.rain));
  L.frog = 0.3 * green * ss(0.3, 0.9, n.wet) * (1 - 0.4 * n.rain);
  to(v.night.gain, L.night, 0.8);
  to(v.frog.gain, L.frog, 0.8);
  if (nextCar < 0) {
    nextCar = rnd(1.2, 4) / quiet;
    if (R.d < 70) passby(R, n.wet);
  }
  // a bronze temple bell now and then, only within earshot of the sacred places (WO-016)
  if (nextBell < 0) {
    nextBell = rnd(14, 26);
    for (const [x, z] of sacredSpots())
      if (hypot(eye.x - x, y, eye.z - z) < 550) {
        bell();
        break;
      }
  }
  // WO-052: birds in the daylight hours, faster among the trees; silent in heavy rain and high up
  if (DESI && nextBird < 0) {
    const rainHeavy = n.rain > 0.45;
    if (E.hour >= 5.2 && E.hour <= 18.2 && !rainHeavy && y <= 220) {
      nextBird = W > 6 ? rnd(3.5, 9.0) : rnd(10, 18);
      birdChirp();
    } else nextBird = 3;
  }
  // WO-052: the chanting drone near the sacred places and the corridor market murmur (Bodh Gaya only)
  L.chant = 0;
  L.market = 0;
  if (DESI) {
    let ds = 1e9;
    for (const [x, z] of sacredSpots()) ds = min(ds, hypot(eye.x - x, eye.z - z));
    const h = E.hour,
      dawn = ss(4.4, 5.2, h) * (1 - ss(9.0, 10.4, h)),
      dusk = ss(16.2, 17.2, h) * (1 - ss(21.5, 22.6, h)),
      midday = ss(9.8, 11.2, h) * (1 - ss(15.8, 17.0, h)),
      // tod peaks at dawn (05:00..09:00) and dusk (17:00..21:30), 0.35 at midday, 0.08 deep night
      tod = max(0.08, max(dawn, dusk, 0.35 * midday));
    L.chant = 0.022 * exp(-ds / 180) * exp(-y / 90) * (0.35 + 0.65 * tod);
    if (v.chant) to(v.chant.gain, L.chant, 0.6);
    const dm = hypot(eye.x - 898, eye.z - 232.6),
      mTod = h >= 6 && h <= 22 ? 1 : 0;
    L.market = 0.055 * exp(-dm / 110) * exp(-y / 55) * mTod * (1 - 0.7 * ss(0.2, 0.7, n.rain));
    if (v.market) {
      to(v.market.gain, L.market, 0.5);
      if (v.marketP.pan) to(v.marketP.pan, side(898, 232.6) * 0.5, 0.5);
    }
  }
  if (mods?.rail?.trains) follow(eye);
  else if (nextTrain < 0) {
    nextTrain = T.d < 230 ? rnd(24, 55) : 4;
    if (T.d < 230 && quiet === 1) train(T);
  }
}
