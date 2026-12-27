// WO-037 (Tier 3B Wave 1): material-specific procedural footsteps for Bodh Gaya, inspired by the
// two-stage heel/toe pattern in MIT blendi/manhattan sound.js. Zero MP3 files: every step is
// synthesized with Web Audio — a heel-thump oscillator drop plus a toe-scuff bandpass noise burst
// ~38 ms later — with subtle ±10% pitch/gain jitter so repeated steps never sound identical.
//
// 100% pure at load: zero DOM, zero three, zero city.js static imports, so the tests run in plain
// Node and this file can also be loaded inside a Web Worker:
//   node --test js/extras/bodhgaya/footsteps.test.mjs
//
//   SURFACE_PROFILES            acoustic recipe per walking surface (heel/noise freqs, Q, dur, gain)
//   BODHGAYA_SURFACES           default dryRivers + stonePlots for Bodh Gaya
//   surfaceAt(x, z, opts)       pure scene-coords surface classifier -> 'sand'|'road'|'grass'|'stone'|'dirt'
//   createFootsteps({ audioCtx, isMuted })  lazy Web Audio synth: play(surface, { sprinting }), dispose()
//                                       isMuted?.() === true skips scheduling entirely (WO-043 #snd mute)
//
// Scene Points (GLOSSARY.md): x = east, z = -north, metres from CITY.origin. Map plots are
// [w, s, e, n] (west/south/east/north map metres, so scene z = -north flips the sign); dry river
// rects are [east, north, hw, hh] (centre + half extents in map metres).

// ---- acoustic recipes (WO-037 spec): heel thump freq, scuff noise freq, bandpass Q, duration, gain ----

export const SURFACE_PROFILES = {
  sand: { heelFreq: 85, noiseFreq: 1350, q: 0.7, dur: 0.16, gain: 0.08 }, // Falgu golden sandbar: soft wide low-mid crunch, long grain tail
  stone: { heelFreq: 190, noiseFreq: 2400, q: 1.6, dur: 0.075, gain: 0.07 }, // Mahabodhi & monastery courtyards/stairs: crisp short tap
  grass: { heelFreq: 95, noiseFreq: 900, q: 0.5, dur: 0.13, gain: 0.055 }, // monastery lawns: hushed soft rustle
  road: { heelFreq: 145, noiseFreq: 1850, q: 1.1, dur: 0.08, gain: 0.075 }, // paved asphalt: tight low-mid thud
  dirt: { heelFreq: 115, noiseFreq: 1550, q: 0.9, dur: 0.115, gain: 0.07 }, // dusty Bihari lanes/shoulders: dry gritty mid crunch
};

// Default Bodh Gaya surface plots (map metres from CITY.origin, [w, s, e, n] for plots,
// [east, north, hw, hh] for dry rivers). Courtyard plots from docs/bodh-gaya/LANDMARKS.md.
export const BODHGAYA_SURFACES = {
  dryRivers: [[1430, 0, 260, 5200]], // sandy Falgu channel edge east of town
  stonePlots: [
    [720, -305, 860, -170], // Mahabodhi Temple precinct
    [-225, -860, -155, -790], // Great Buddha Statue (Daijokyo) plaza
    [600, -148, 658, -94], // Sri Lankan Temple (Mahabodhi Society) courtyard
    [219, -422, 298, -356], // Bangladesh Buddhist Monastery courtyard
    [-140, -932, -70, -864], // Cambodian Buddhist Monastery courtyard
    [-315, 134, -240, 186], // Metta Buddharam Temple courtyard
    [112, -458, 161, -406], // Royal Thai Monastery (Wat Thai Buddhagaya) courtyard
  ],
};

// ---- pure classifier (scene coords: x = east, z = -north) ----

// Inside a [w, s, e, n] map plot? Map north = -scene z, hence the -z comparisons.
const inMapPlot = (x, z, plot) => {
  const [w, s, e, n] = plot;
  return x >= w && x <= e && -z >= s && -z <= n;
};

// Priority: dry river sand -> road -> lawn grass -> stone plot -> default dirt.
// opts = { onRoad, dryRivers: [[east, north, hw, hh]...], stonePlots: [[w,s,e,n]...], lawnPlots: [[w,s,e,n]...] }
// When opts.dryRivers is omitted entirely, an x > 1180 fallback marks the Falgu bed east of the
// Bodh Gaya town centre as sand; pass dryRivers: [] to disable that fallback explicitly.
export function surfaceAt(x, z, opts = {}) {
  const { onRoad = false, stonePlots = [], lawnPlots = [] } = opts;
  const dryRivers = opts.dryRivers;
  if (dryRivers === undefined || dryRivers === null) {
    if (x > 1180) return 'sand';
  } else {
    for (const [east, north, hw, hh] of dryRivers) {
      if (x >= east - hw && x <= east + hw && -z >= north - hh && -z <= north + hh) return 'sand';
    }
  }
  if (onRoad) return 'road';
  for (const plot of lawnPlots) if (inMapPlot(x, z, plot)) return 'grass';
  for (const plot of stonePlots) if (inMapPlot(x, z, plot)) return 'stone';
  return 'dirt';
}

// ---- procedural Web Audio footsteps (no samples, no network, silent no-op when audio is absent) ----

const NOISE_SECONDS = 0.22; // cached mono noise buffer length
const TOE_DELAY = 0.038; // toe scuff lands ~38 ms after the heel thump (blendi/manhattan pattern)

export function createFootsteps({ audioCtx = null, isMuted = null } = {}) {
  let ctx = audioCtx,
    ownsCtx = false,
    noise = null; // cached noise AudioBuffer, created on first step

  // Lazy context: only ever constructed inside play(), never at module load. Returns null when
  // Web Audio is absent (Node, headless), which makes play() a silent no-op.
  const ensureCtx = () => {
    if (ctx) return ctx;
    const AC =
      typeof globalThis !== 'undefined' && (globalThis.AudioContext || globalThis.webkitAudioContext);
    if (!AC) return null;
    try {
      ctx = new AC();
      ownsCtx = true;
    } catch {
      ctx = null; // constructor threw (autoplay policy, headless shell): stay silent
    }
    return ctx;
  };

  // One cached 0.22 s mono buffer of pink-ish noise (Paul Kellet's refined filter) mixed with
  // white grain; both the heel texture and the toe scuff read from it.
  const ensureNoise = (c) => {
    if (noise) return noise;
    const len = Math.max(1, Math.floor(c.sampleRate * NOISE_SECONDS));
    const buf = c.createBuffer(1, len, c.sampleRate);
    const data = buf.getChannelData(0);
    let b0 = 0,
      b1 = 0,
      b2 = 0,
      b3 = 0,
      b4 = 0,
      b5 = 0,
      b6 = 0;
    for (let i = 0; i < len; i++) {
      const white = Math.random() * 2 - 1;
      b0 = 0.99886 * b0 + white * 0.0555179;
      b1 = 0.99332 * b1 + white * 0.0750759;
      b2 = 0.969 * b2 + white * 0.153852;
      b3 = 0.8665 * b3 + white * 0.3104856;
      b4 = 0.55 * b4 + white * 0.5329522;
      b5 = -0.7616 * b5 - white * 0.016898;
      const pink = b0 + b1 + b2 + b3 + b4 + b5 + b6 + white * 0.5362;
      b6 = white * 0.115926;
      data[i] = Math.max(-1, Math.min(1, pink * 0.08 + white * 0.25));
    }
    noise = buf;
    return noise;
  };

  // play(surface, { sprinting }) -> true when a step was scheduled, false on silent no-op.
  // Never throws: Node / headless / autoplay-blocked / partial Web Audio impls all no-op.
  const play = (surface = 'dirt', { sprinting = false } = {}) => {
    try {
      if (isMuted?.()) return false; // WO-043: the Sound toggle is off — schedule no audio nodes, stay quietly silent
      const c = ensureCtx();
      if (!c || c.state === 'closed') return false;
      if (c.state === 'suspended' && typeof c.resume === 'function') {
        const p = c.resume(); // autoplay-blocked: try to unlock, ignore rejection
        if (p && typeof p.catch === 'function') p.catch(() => {});
      }
      const profile = SURFACE_PROFILES[surface] || SURFACE_PROFILES.dirt;
      const buf = ensureNoise(c);
      const t = c.currentTime;
      const jitter = () => 1 + (Math.random() * 2 - 1) * 0.1; // ±10%
      const pitch = jitter() * (sprinting ? 1.06 : 1);
      const level = profile.gain * jitter() * (sprinting ? 1.4 : 1);

      // Stage 1 — heel thump: sine oscillator dropping from heelFreq to 40% over the profile duration.
      const heel = c.createOscillator();
      heel.type = 'sine';
      const heelGain = c.createGain();
      heel.frequency.setValueAtTime(profile.heelFreq * pitch, t);
      heel.frequency.exponentialRampToValueAtTime(profile.heelFreq * pitch * 0.4, t + profile.dur);
      heelGain.gain.setValueAtTime(0.0001, t);
      heelGain.gain.exponentialRampToValueAtTime(level, t + 0.008);
      heelGain.gain.exponentialRampToValueAtTime(0.0001, t + profile.dur);
      heel.connect(heelGain);
      heelGain.connect(c.destination);
      heel.start(t);
      heel.stop(t + profile.dur + 0.02);

      // Stage 2 — toe scuff: bandpass-filtered noise burst TOE_DELAY after the heel.
      const toe = c.createBufferSource();
      toe.buffer = buf;
      const band = c.createBiquadFilter();
      band.type = 'bandpass';
      const toeGain = c.createGain();
      const toeDur = profile.dur * 0.7;
      band.frequency.setValueAtTime(profile.noiseFreq * pitch, t + TOE_DELAY);
      band.Q.setValueAtTime(profile.q, t + TOE_DELAY);
      toeGain.gain.setValueAtTime(0.0001, t + TOE_DELAY);
      toeGain.gain.exponentialRampToValueAtTime(level * 0.8, t + TOE_DELAY + 0.006);
      toeGain.gain.exponentialRampToValueAtTime(0.0001, t + TOE_DELAY + toeDur);
      toe.connect(band);
      band.connect(toeGain);
      toeGain.connect(c.destination);
      toe.start(t + TOE_DELAY);
      toe.stop(t + TOE_DELAY + toeDur + 0.02);
      return true;
    } catch {
      return false;
    }
  };

  // Closes the context only when this instance created it; a caller-supplied audioCtx stays open.
  const dispose = () => {
    noise = null;
    if (ownsCtx && ctx && typeof ctx.close === 'function') {
      try {
        ctx.close();
      } catch {
        // already closed — nothing to clean up
      }
    }
    if (ownsCtx) {
      ctx = null;
      ownsCtx = false;
    }
  };

  return { play, dispose };
}
