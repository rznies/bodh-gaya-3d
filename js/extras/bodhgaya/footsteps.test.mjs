// WO-037 (Tier 3B Wave 1): tests for the pure surface classifier + procedural Web Audio footsteps.
// Runs in plain Node (no DOM, no three, no Web Audio needed):
//   node --test js/extras/bodhgaya/footsteps.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import {
  SURFACE_PROFILES,
  BODHGAYA_SURFACES,
  surfaceAt,
  createFootsteps,
} from './footsteps.js';

// Map point (east, north) -> scene point (x = east, z = -north).
const scene = (east, north) => [east, -north];

test('SURFACE_PROFILES has exactly the 5 spec surfaces with the spec recipe values', () => {
  assert.deepEqual(Object.keys(SURFACE_PROFILES).sort(), ['dirt', 'grass', 'road', 'sand', 'stone']);
  assert.deepEqual(SURFACE_PROFILES.sand, { heelFreq: 85, noiseFreq: 1350, q: 0.7, dur: 0.16, gain: 0.08 });
  assert.deepEqual(SURFACE_PROFILES.stone, { heelFreq: 190, noiseFreq: 2400, q: 1.6, dur: 0.075, gain: 0.07 });
  assert.deepEqual(SURFACE_PROFILES.grass, { heelFreq: 95, noiseFreq: 900, q: 0.5, dur: 0.13, gain: 0.055 });
  assert.deepEqual(SURFACE_PROFILES.road, { heelFreq: 145, noiseFreq: 1850, q: 1.1, dur: 0.08, gain: 0.075 });
  assert.deepEqual(SURFACE_PROFILES.dirt, { heelFreq: 115, noiseFreq: 1550, q: 0.9, dur: 0.115, gain: 0.07 });
});

test('every SURFACE_PROFILES parameter is positive and finite', () => {
  for (const [name, p] of Object.entries(SURFACE_PROFILES)) {
    for (const key of ['heelFreq', 'noiseFreq', 'q', 'dur', 'gain']) {
      assert.ok(Number.isFinite(p[key]) && p[key] > 0, `${name}.${key} must be positive finite, got ${p[key]}`);
    }
  }
});

test('BODHGAYA_SURFACES carries the Falgu dry river and the 7 stone courtyards', () => {
  assert.deepEqual(BODHGAYA_SURFACES.dryRivers, [[1430, 0, 260, 5200]]);
  const plots = BODHGAYA_SURFACES.stonePlots;
  assert.equal(plots.length, 7);
  for (const plot of [
    [720, -305, 860, -170], // Mahabodhi precinct
    [-225, -860, -155, -790], // Great Buddha Statue
    [600, -148, 658, -94], // Sri Lankan
    [219, -422, 298, -356], // Bangladesh
    [-140, -932, -70, -864], // Cambodian
    [-315, 134, -240, 186], // Metta Buddharam
    [112, -458, 161, -406], // Royal Thai
  ]) {
    assert.ok(plots.some((p) => p.length === 4 && p.every((v, i) => v === plot[i])), `missing stone plot ${plot}`);
  }
});

test("surfaceAt returns 'sand' on the Falgu sandbar (rect, and x > 1180 fallback when dryRivers omitted)", () => {
  assert.equal(surfaceAt(...scene(1430, -100), BODHGAYA_SURFACES), 'sand'); // inside [1430,0,260,5200]
  assert.equal(surfaceAt(...scene(1200, 3000), BODHGAYA_SURFACES), 'sand'); // rect reaches x = 1170..1690
  assert.equal(surfaceAt(1500, 0), 'sand'); // no opts at all -> fallback east of town centre
  assert.equal(surfaceAt(1500, 0, { dryRivers: [] }), 'dirt'); // explicit empty list disables the fallback
  assert.equal(surfaceAt(1000, 0), 'dirt'); // west of the Falgu bed
  assert.equal(surfaceAt(...scene(1169, 0), BODHGAYA_SURFACES), 'dirt'); // just outside the rect, no fallback
});

test("surfaceAt returns 'stone' inside Mahabodhi, Great Buddha and monastery courtyards", () => {
  assert.equal(surfaceAt(...scene(790, -240), BODHGAYA_SURFACES), 'stone'); // Mahabodhi precinct
  assert.equal(surfaceAt(...scene(-190, -825), BODHGAYA_SURFACES), 'stone'); // Great Buddha plaza
  assert.equal(surfaceAt(...scene(137, -433), BODHGAYA_SURFACES), 'stone'); // Royal Thai courtyard
  assert.equal(surfaceAt(...scene(630, -120), BODHGAYA_SURFACES), 'stone'); // Sri Lankan courtyard
  assert.equal(surfaceAt(...scene(-262, 148), BODHGAYA_SURFACES), 'stone'); // Metta Buddharam courtyard
});

test('surfaceAt respects the map-to-scene coordinate flip (z = -north)', () => {
  // Same map point (790, -240) is stone only when north = -z; the un-flipped scene z = -240
  // means north = +240, far outside the Mahabodhi plot [-305..-170] -> plain dirt.
  assert.equal(surfaceAt(790, 240, BODHGAYA_SURFACES), 'stone');
  assert.equal(surfaceAt(790, -240, BODHGAYA_SURFACES), 'dirt');
  // Great Buddha plot [-225, -860, -155, -790]: scene z must be +790..+860.
  assert.equal(surfaceAt(-190, 825, BODHGAYA_SURFACES), 'stone');
  assert.equal(surfaceAt(-190, -825, BODHGAYA_SURFACES), 'dirt');
});

test("surfaceAt returns 'road' when onRoad, 'grass' inside a lawn plot, 'dirt' on open ground", () => {
  assert.equal(surfaceAt(0, 0, { onRoad: true }), 'road');
  assert.equal(surfaceAt(...scene(150, 150), { lawnPlots: [[100, 100, 200, 200]] }), 'grass');
  assert.equal(surfaceAt(0, 0), 'dirt');
  assert.equal(surfaceAt(-500, 500, BODHGAYA_SURFACES), 'dirt'); // open dusty ground, no plot
});

test('surfaceAt priority: sand > road > grass > stone > dirt', () => {
  // Sand beats road even when onRoad is set.
  assert.equal(surfaceAt(...scene(1430, 0), { ...BODHGAYA_SURFACES, onRoad: true }), 'sand');
  // Road beats grass.
  assert.equal(surfaceAt(...scene(150, 150), { onRoad: true, lawnPlots: [[100, 100, 200, 200]] }), 'road');
  // Grass beats stone when plots overlap.
  assert.equal(
    surfaceAt(...scene(790, -240), { lawnPlots: [[720, -305, 860, -170]], stonePlots: [[720, -305, 860, -170]] }),
    'grass',
  );
  // Stone beats the dirt default.
  assert.equal(surfaceAt(...scene(790, -240), { stonePlots: [[720, -305, 860, -170]] }), 'stone');
});

test('footsteps.js is pure at load: no static imports and no CommonJS require', async () => {
  const src = await readFile(new URL('./footsteps.js', import.meta.url), 'utf8');
  assert.ok(!/^\s*import\s/m.test(src), 'footsteps.js must not use static import statements');
  assert.ok(!/\brequire\s*\(/.test(src), 'footsteps.js must not use require()');
});

test('createFootsteps().play() silently no-ops in Node where Web Audio is absent', () => {
  assert.equal(typeof globalThis.AudioContext, 'undefined', 'test assumes Node has no AudioContext');
  const fs = createFootsteps();
  for (const surface of ['sand', 'stone', 'grass', 'road', 'dirt', 'lava', undefined]) {
    assert.doesNotThrow(() => fs.play(surface), `play(${surface}) must never throw`);
    assert.equal(fs.play(surface), false, `play(${surface}) no-ops without Web Audio`);
  }
  assert.doesNotThrow(() => fs.play('dirt', { sprinting: true }));
  assert.doesNotThrow(() => fs.dispose());
  assert.doesNotThrow(() => createFootsteps({ audioCtx: null }).play('stone'));
});

// ---- minimal fake Web Audio context: records every node the synth builds ----

const makeFakeCtx = () => {
  const calls = { oscillators: [], sources: [], filters: [], gains: [], buffers: [], closed: 0 };
  const param = (v = 0) => ({
    value: v,
    events: [],
    setValueAtTime(v2, t) {
      this.events.push(['set', v2, t]);
      this.value = v2;
    },
    exponentialRampToValueAtTime(v2, t) {
      this.events.push(['ramp', v2, t]);
      this.value = v2;
    },
  });
  const node = (kind) => ({ kind, connections: [], connect(dest) { this.connections.push(dest); }, disconnect() {} });
  const ctx = {
    sampleRate: 8000, // small rate keeps the 0.22 s noise buffer tiny and fast
    currentTime: 1.5,
    state: 'running',
    destination: node('destination'),
    createOscillator() {
      const o = node('oscillator');
      o.type = 'sine';
      o.frequency = param(440);
      o.start = (t) => { o.startedAt = t; };
      o.stop = (t) => { o.stoppedAt = t; };
      calls.oscillators.push(o);
      return o;
    },
    createGain() {
      const g = node('gain');
      g.gain = param(1);
      calls.gains.push(g);
      return g;
    },
    createBiquadFilter() {
      const f = node('biquad');
      f.type = 'lowpass';
      f.frequency = param(350);
      f.Q = param(1);
      calls.filters.push(f);
      return f;
    },
    createBufferSource() {
      const s = node('source');
      s.buffer = null;
      s.start = (t) => { s.startedAt = t; };
      s.stop = (t) => { s.stoppedAt = t; };
      calls.sources.push(s);
      return s;
    },
    createBuffer(channels, len, rate) {
      const b = {
        numberOfChannels: channels,
        length: len,
        sampleRate: rate,
        data: Array.from({ length: channels }, () => new Float32Array(len)),
        getChannelData(i) { return this.data[i]; },
      };
      calls.buffers.push(b);
      return b;
    },
    resume() { ctx.state = 'running'; return Promise.resolve(); },
    close() { calls.closed++; ctx.state = 'closed'; return Promise.resolve(); },
  };
  return { ctx, calls };
};

const near = (actual, expected, tol, msg) =>
  assert.ok(Math.abs(actual - expected) <= tol, `${msg}: expected ${expected} ±${tol}, got ${actual}`);

test('play() builds the two-stage heel/toe step and caches one 0.22 s mono noise buffer', () => {
  const { ctx, calls } = makeFakeCtx();
  const fs = createFootsteps({ audioCtx: ctx });
  assert.equal(fs.play('stone'), true);

  // One cached mono 0.22 s buffer, reused by the second step.
  assert.equal(calls.buffers.length, 1);
  assert.equal(calls.buffers[0].numberOfChannels, 1);
  assert.equal(calls.buffers[0].length, Math.floor(8000 * 0.22));
  assert.equal(fs.play('stone'), true);
  assert.equal(calls.buffers.length, 1, 'noise buffer is cached across steps');
  assert.equal(calls.oscillators.length, 2);
  assert.equal(calls.sources.length, 2);

  // Stage 1 (heel): sine oscillator at heelFreq ±10% jitter, started at currentTime.
  const heel = calls.oscillators[0];
  assert.equal(heel.type, 'sine');
  near(heel.frequency.events[0][1], 190, 190 * 0.1, 'heel freq jitter');
  assert.equal(heel.frequency.events[0][2], 1.5);
  assert.equal(heel.startedAt, 1.5);
  near(heel.frequency.events[1][1], 190 * 0.4, 190 * 0.1 * 0.4, 'heel freq drops to 40%');

  // Stage 2 (toe): bandpass noise burst ~38 ms after the heel, at noiseFreq ±10% with profile Q.
  const toe = calls.sources[0];
  assert.equal(toe.buffer, calls.buffers[0]);
  near(toe.startedAt, 1.5 + 0.038, 1e-9, 'toe scuff delay');
  const band = calls.filters[0];
  assert.equal(band.type, 'bandpass');
  near(band.frequency.events[0][1], 2400, 2400 * 0.1, 'scuff noise freq jitter');
  assert.equal(band.Q.events[0][1], 1.6, 'bandpass Q comes from the profile');

  // Both stages route to the destination through their gain envelopes.
  assert.ok(heel.connections.includes(calls.gains[0]));
  assert.ok(toe.connections.includes(band));
  assert.ok(calls.gains.some((g) => g.connections.includes(ctx.destination)));

  // Unknown surfaces fall back to the dirt recipe instead of throwing.
  assert.equal(fs.play('lava'), true);
  near(calls.filters[2].frequency.events[0][1], 1550, 1550 * 0.1, 'unknown surface uses dirt noiseFreq');

  // A caller-supplied context is not owned: dispose() must not close it.
  fs.dispose();
  assert.equal(calls.closed, 0);
});

test('createFootsteps() lazily creates its own context and dispose() closes only that one', () => {
  const { ctx, calls } = makeFakeCtx();
  globalThis.AudioContext = function () { return ctx; }; // `new AC()` yields the fake ctx
  try {
    const fs = createFootsteps();
    assert.equal(calls.buffers.length, 0, 'nothing is synthesized before the first step');
    assert.equal(fs.play('sand'), true);
    assert.equal(calls.buffers.length, 1);
    fs.dispose();
    assert.equal(calls.closed, 1, 'instance-owned context is closed on dispose');
    fs.dispose();
    assert.equal(calls.closed, 1, 'dispose is idempotent');
  } finally {
    delete globalThis.AudioContext;
  }
});

test('play() no-ops without throwing on a broken/partial Web Audio implementation', () => {
  const fs = createFootsteps({ audioCtx: { state: 'running', currentTime: 0 } }); // no factory methods
  assert.doesNotThrow(() => fs.play('stone'));
  assert.equal(fs.play('stone'), false);
  const closed = createFootsteps({ audioCtx: { state: 'closed' } });
  assert.equal(closed.play('stone'), false);
});
