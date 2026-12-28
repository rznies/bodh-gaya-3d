// Bodh Gaya winter atmosphere: four subtle additive layers, all fully procedural (no texture fetches) and
// Windows-ANGLE safe (no derivatives, no texture2D/ns()/dFdx/dFdy inside branches or loops).
//   1. Warm dusk ground lantern pools - one merged disc mesh, gentle per-pool
//      flicker (uTime + aPhase), scaled purely by uNight (0 at midday).
//   2. Floating golden incense / dust motes - 220 THREE.Points with a soft
//      radial sprite, lazy drift wrapped seamlessly via mod().
//   3. WO-074c: rising golden-ivory incense smoke wisps - 48 THREE.Points with a soft procedural radial +
//      curling noise falloff, rising lazily from the Vajrasana butter-lamp ring, the East Approach stall
//      incense holders and the Great Buddha plaza; visible gently by day too (0.35 + 0.65 * uNight).
//   4. WO-074c: subtle vertical dusk lantern glow halos - 19 THREE.Points of soft vertically-stretched
//      radial glow above the East Approach festoon mid-lines and the East Gate outer lamps, additive and
//      scaled purely by uNight, keeping the Mahabodhi stepped silhouette completely clear.
// Layers 1, 2 and 4 are culled past 1400 m from [840, 233] in updateAtmosphere(); the wisps (layer 3) keep
// their own group with a second cull circle around the Great Buddha plaza (~1188 m from the core - inside
// the 1400 m radius, but reachable while the eye is beyond it) and hide entirely when Q.tier === 0 (Low).
// No translucent Points layer is ever wrapped in moving() (it forces alpha = 0.98 and kills the fades).

import * as THREE from 'three';
import { Q, scene, mat } from '../../engine.js';
import { COMMON } from '../../glsl.js';

const CULL_X = 840;
const CULL_Z = 233;
const CULL_R2 = 1400 * 1400;

// WO-074c: the Great Buddha plaza, ~1188 m southwest of the core cull centre - inside the 1400 m core radius,
// but the eye can stand beside the Great Buddha while beyond 1400 m from the core, so the incense wisps keep
// a second cull circle here (their own group; the corridor-local layers stay on the core cull alone).
const GB_X = -191.4;
const GB_Z = 823.6;
const GB_CULL_R2 = 700 * 700;

// Deterministic PRNG (mulberry32): identical scatter on every load.
function seeded(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// ---------------------------------------------------------------------------
// Layer 1: warm dusk ground lantern pools (additive flat discs)
// ---------------------------------------------------------------------------

// Warm-amber tint per lamp family (rgb).
const TINT_FESTOON = [1.0, 0.56, 0.24];
const TINT_LAMP = [1.0, 0.64, 0.3];
const TINT_BUTTER = [1.0, 0.74, 0.38];

function poolDefs() {
  const defs = [];
  // East Approach festoon mid-lines: 5 x-positions x 3 z-lines, y = 0.095.
  const xs = [875.5, 884.5, 893.5, 902.5, 911.5];
  const zs = [228.5, 232.6, 236.7];
  for (const x of xs) {
    for (const z of zs) {
      defs.push({ x, z, y: 0.095, r: 5.2, s: 0.26, tint: TINT_FESTOON });
    }
  }
  // East Gate outer approach lamps, y = 0.095.
  const gates = [
    [861.8, 228.1],
    [861.8, 237.1],
    [866.8, 228.1],
    [866.8, 237.1],
  ];
  for (const [x, z] of gates) {
    defs.push({ x, z, y: 0.095, r: 4.2, s: 0.28, tint: TINT_LAMP });
  }
  // Mahabodhi courtyard plaza, y = 0.115.
  defs.push({ x: 760.8, z: 232.6, y: 0.115, r: 9.5, s: 0.24, tint: TINT_BUTTER }); // Vajrasana butter-lamp ring
  defs.push({ x: 812.0, z: 232.6, y: 0.115, r: 8.5, s: 0.26, tint: TINT_BUTTER }); // temple east axial entrance
  return defs;
}

const POOL_SEG = 28;

// One merged non-indexed BufferGeometry: a flat triangle fan per pool.
// aDisc is the normalised disc coordinate (length 0 at centre, 1 at rim).
function buildPoolGeometry(rand) {
  const pos = [];
  const disc = [];
  const phase = [];
  const strength = [];
  const tint = [];
  const vert = (x, y, z, dx, dz, ph, st, ti) => {
    pos.push(x, y, z);
    disc.push(dx, dz);
    phase.push(ph);
    strength.push(st);
    tint.push(ti[0], ti[1], ti[2]);
  };
  for (const p of poolDefs()) {
    const ph = rand() * Math.PI * 2;
    const j = 0.92 + rand() * 0.16; // subtle per-pool level jitter
    const ti = [p.tint[0] * j, p.tint[1] * (j + (rand() - 0.5) * 0.08), p.tint[2] * j];
    for (let i = 0; i < POOL_SEG; i++) {
      const a0 = (i / POOL_SEG) * Math.PI * 2;
      const a1 = ((i + 1) / POOL_SEG) * Math.PI * 2;
      const c0 = Math.cos(a0);
      const s0 = Math.sin(a0);
      const c1 = Math.cos(a1);
      const s1 = Math.sin(a1);
      vert(p.x, p.y, p.z, 0, 0, ph, p.s, ti);
      vert(p.x + c0 * p.r, p.y, p.z + s0 * p.r, c0, s0, ph, p.s, ti);
      vert(p.x + c1 * p.r, p.y, p.z + s1 * p.r, c1, s1, ph, p.s, ti);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('aDisc', new THREE.Float32BufferAttribute(disc, 2));
  g.setAttribute('aPhase', new THREE.Float32BufferAttribute(phase, 1));
  g.setAttribute('aStrength', new THREE.Float32BufferAttribute(strength, 1));
  g.setAttribute('aTint', new THREE.Float32BufferAttribute(tint, 3));
  return g;
}

const POOL_VS = `
uniform float uTime;
uniform float uNight;
attribute vec2 aDisc;
attribute float aPhase;
attribute float aStrength;
attribute vec3 aTint;
varying vec2 vPoolDisc;
varying vec3 vPoolTint;
varying float vPoolGlow;
void main() {
  vPoolDisc = aDisc;
  vPoolTint = aTint;
  // Gentle irregular flicker: product of two out-of-phase sines.
  float flicker = 0.86 + 0.14 * sin(uTime * 1.7 + aPhase) * sin(uTime * 0.9 + aPhase * 1.63);
  // Fade near the 1400 m cull boundary so pools never pop.
  float dx = position.x - 840.0;
  float dz = position.z - 233.0;
  float farFade = 1.0 - smoothstep(1100.0, 1400.0, sqrt(dx * dx + dz * dz));
  vPoolGlow = aStrength * uNight * flicker * farFade;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`;

const POOL_FS = `
varying vec2 vPoolDisc;
varying vec3 vPoolTint;
varying float vPoolGlow;
void main() {
  float d = length(vPoolDisc);
  float fall = 1.0 - smoothstep(0.0, 1.0, d);
  fall *= fall;
  gl_FragColor = vec4(vPoolTint * fall, fall * vPoolGlow);
}
`;

// ---------------------------------------------------------------------------
// Layer 2: floating golden winter incense / dust motes (THREE.Points)
// ---------------------------------------------------------------------------

// Scatter regions: Mahabodhi courtyard + East Approach Corridor.
const MOTE_REGIONS = [
  { x: [735, 845], z: [190, 275], y: [0.6, 11.0], n: 150 },
  { x: [865, 934], z: [225, 240], y: [0.6, 7.5], n: 70 },
];

function buildMoteGeometry(rand) {
  const pos = [];
  const seed = [];
  const yRange = [];
  const size = [];
  for (const r of MOTE_REGIONS) {
    for (let i = 0; i < r.n; i++) {
      pos.push(
        r.x[0] + rand() * (r.x[1] - r.x[0]),
        r.y[0] + rand() * (r.y[1] - r.y[0]),
        r.z[0] + rand() * (r.z[1] - r.z[0])
      );
      seed.push(rand());
      yRange.push(r.y[0], r.y[1]);
      size.push(0.05 + rand() * 0.07);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('aSeed', new THREE.Float32BufferAttribute(seed, 1));
  g.setAttribute('aYRange', new THREE.Float32BufferAttribute(yRange, 2));
  g.setAttribute('aSize', new THREE.Float32BufferAttribute(size, 1));
  return g;
}

const MOTE_VS = `
uniform float uTime;
uniform float uNight;
attribute float aSeed;
attribute vec2 aYRange;
attribute float aSize;
varying float vMoteAlpha;
varying vec3 vMoteTint;
void main() {
  float s1 = fract(aSeed * 13.17);
  float s2 = fract(aSeed * 47.31);
  float s3 = fract(aSeed * 91.7);
  vec3 p = position;
  // Lazy upward drift, wrapped seamlessly inside the region height range.
  float span = max(aYRange.y - aYRange.x, 0.001);
  float speed = mix(0.1, 0.34, s3);
  p.y = aYRange.x + mod(p.y - aYRange.x + uTime * speed + s1 * span, span);
  // Lazy sideways sway.
  p.x += sin(uTime * 0.21 + s1 * 6.2831) * 0.55;
  p.z += cos(uTime * 0.17 + s2 * 6.2831) * 0.55;
  vec4 mv = modelViewMatrix * vec4(p, 1.0);
  gl_Position = projectionMatrix * mv;
  float dist = max(-mv.z, 0.001);
  gl_PointSize = clamp(aSize * 900.0 / dist, 1.0, 14.0);
  float nearFade = smoothstep(0.6, 2.8, dist);
  float dx = p.x - 840.0;
  float dz = p.z - 233.0;
  float farFade = 1.0 - smoothstep(1100.0, 1400.0, sqrt(dx * dx + dz * dz));
  float twinkle = 0.85 + 0.15 * sin(uTime * 0.8 + s2 * 12.566);
  vMoteAlpha = (0.12 + 0.24 * uNight) * nearFade * farFade * twinkle;
  vMoteTint = mix(vec3(1.0, 0.72, 0.38), vec3(1.0, 0.56, 0.24), s1);
}
`;

const MOTE_FS = `
varying float vMoteAlpha;
varying vec3 vMoteTint;
void main() {
  // Soft radial disc sprite, drawn procedurally (no texture).
  vec2 pc = gl_PointCoord - vec2(0.5);
  float d = length(pc);
  float fall = 1.0 - smoothstep(0.08, 0.5, d);
  fall *= fall;
  gl_FragColor = vec4(vMoteTint * fall, fall * vMoteAlpha);
}
`;

// ---------------------------------------------------------------------------
// Layer 3 (WO-074c): rising golden-ivory incense smoke wisps (THREE.Points)
// ---------------------------------------------------------------------------

// 48 wisps from three incense sources, in scene metres (x = east, z = -north): 16 around the Vajrasana
// butter-lamp ring [760.8, 232.6], 24 at the East Approach stall incense holders (2 per holder at the six
// stall x positions on both rows, just in front of the counters at z = 224.2 / 241.0) and 8 scattered around
// the Great Buddha plaza [-191.4, 823.6]. position.y holds each wisp's initial height inside its column;
// aYRange is the column's base and top.
function buildWispGeometry(rand) {
  const pos = [],
    yRange = [],
    seed = [],
    size = [];
  // n wisps at one holder, each with a small deterministic jitter and its own rise span
  const holder = (x, z, y0, spanMin, spanMax, n) => {
    for (let i = 0; i < n; i++) {
      const span = spanMin + rand() * (spanMax - spanMin),
        yBase = y0 + rand() * 0.25;
      pos.push(x + (rand() - 0.5) * 0.7, yBase + rand() * span, z + (rand() - 0.5) * 0.7);
      yRange.push(yBase, yBase + span);
      seed.push(rand());
      size.push(0.5 + rand() * 0.6);
    }
  };
  // Vajrasana butter-lamp ring: 16 wisps on a 3.2..6.4 m ring around the lamp row
  for (let i = 0; i < 16; i++) {
    const a = (i / 16) * Math.PI * 2 + rand() * 0.2,
      r = 3.2 + rand() * 3.2;
    holder(760.8 + Math.cos(a) * r, 232.6 + Math.sin(a) * r, 0.5, 2.2, 5.0, 1);
  }
  // East Approach stall incense holders [871..916, 226 / 239]: 24 wisps, 2 per holder on both stall rows
  for (const x of [871, 880, 889, 898, 907, 916]) {
    for (const z of [226, 239]) holder(x, z, 1.0, 1.8, 4.2, 2);
  }
  // Great Buddha plaza: 8 wisps scattered 1.5..7 m around [-191.4, 823.6]
  for (let i = 0; i < 8; i++) {
    const a = rand() * Math.PI * 2,
      r = 1.5 + rand() * 5.5;
    holder(-191.4 + Math.cos(a) * r, 823.6 + Math.sin(a) * r, 0.4, 2.5, 5.5, 1);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('aYRange', new THREE.Float32BufferAttribute(yRange, 2));
  g.setAttribute('aSeed', new THREE.Float32BufferAttribute(seed, 1));
  g.setAttribute('aSize', new THREE.Float32BufferAttribute(size, 1));
  return g;
}

const WISP_VS = `
uniform float uTime;
uniform float uNight;
attribute vec2 aYRange;
attribute float aSeed;
attribute float aSize;
varying float vWispAlpha;
varying vec3 vWispTint;
varying float vWispSeed;
void main() {
  float s1 = fract(aSeed * 13.17);
  float s2 = fract(aSeed * 47.31);
  float s3 = fract(aSeed * 91.7);
  vec3 p = position;
  // lazy rise, wrapped seamlessly inside the column so a wisp never pops at the top
  float span = max(aYRange.y - aYRange.x, 0.001);
  float speed = mix(0.16, 0.42, s3);
  p.y = aYRange.x + mod(p.y - aYRange.x + uTime * speed + s1 * span, span);
  float h = (p.y - aYRange.x) / span; // 0 at the holder, 1 at the top of the column
  // curling sway: two out-of-phase sines whose amplitude grows with height - an S-curve smoke trail
  float curl = 0.1 + 0.55 * h;
  p.x += sin(uTime * 0.55 + s1 * 6.2831 + h * 4.2) * curl;
  p.z += cos(uTime * 0.43 + s2 * 6.2831 + h * 3.4) * curl;
  vec4 mv = modelViewMatrix * vec4(p, 1.0);
  gl_Position = projectionMatrix * mv;
  float dist = max(-mv.z, 0.001);
  gl_PointSize = clamp(aSize * 300.0 / dist, 2.0, 46.0);
  // fade in above the holder and out at the top so the mod() wrap never pops; the eye-distance fades keep
  // each source local (Great Buddha wisps never show from the corridor, and vice versa)
  float life = smoothstep(0.0, 0.12, h) * (1.0 - smoothstep(0.62, 1.0, h));
  float nearFade = smoothstep(0.5, 2.2, dist);
  float farFade = 1.0 - smoothstep(300.0, 560.0, dist);
  float twinkle = 0.8 + 0.2 * sin(uTime * 0.9 + s2 * 12.566);
  // visible gently in the warm golden afternoon too, strongest after dusk
  vWispAlpha = (0.35 + 0.65 * uNight) * 0.15 * life * nearFade * farFade * twinkle;
  vWispTint = mix(vec3(1.0, 0.94, 0.8), vec3(1.0, 0.8, 0.52), s1); // golden-ivory
  vWispSeed = aSeed;
}
`;

const WISP_FS = `
uniform float uTime;
varying float vWispAlpha;
varying vec3 vWispTint;
varying float vWispSeed;
void main() {
  // soft procedural radial disc with a curling, slowly drifting edge - zero textures, zero derivatives,
  // no branches: Windows Direct3D/ANGLE safe
  vec2 pc = gl_PointCoord - vec2(0.5);
  float d = length(pc);
  float warp = 1.0 + 0.13 * sin(d * 14.0 - uTime * 1.1 + vWispSeed * 6.2831) * sin(pc.x * 7.0 + pc.y * 5.0 + uTime * 0.7 + vWispSeed * 4.1);
  float fall = 1.0 - smoothstep(0.05, 0.42, d * warp);
  fall *= fall;
  gl_FragColor = vec4(vWispTint * fall, fall * vWispAlpha);
}
`;

// ---------------------------------------------------------------------------
// Layer 4 (WO-074c): subtle vertical dusk lantern glow halos (THREE.Points)
// ---------------------------------------------------------------------------

// 19 soft glow points above the 5 East Approach festoon mid-lines (bulbs hang at y ~ 4.97..5.45 mid-span)
// and the 4 East Gate outer lamps. Additive, scaled purely by uNight (invisible by day) and faded out beyond
// ~480 m from the eye; they sit at the corridor (x 861.8..911.5), far east of and far below the Mahabodhi
// spire (x ~ 787.8, 50+ m tall), so the temple's stepped silhouette stays completely clear.
function buildHaloGeometry(rand) {
  const pos = [],
    phase = [],
    strength = [],
    tint = [],
    size = [];
  const halo = (x, y, z, s, sz, ti) => {
    pos.push(x, y, z);
    phase.push(rand() * Math.PI * 2);
    strength.push(s * (0.9 + rand() * 0.2));
    tint.push(ti[0], ti[1], ti[2]);
    size.push(sz);
  };
  const xs = [875.5, 884.5, 893.5, 902.5, 911.5],
    zs = [228.5, 232.6, 236.7];
  for (const x of xs) for (const z of zs) halo(x, 5.6, z, 0.1, 2.6, TINT_FESTOON);
  for (const [x, z] of [
    [861.8, 228.1],
    [861.8, 237.1],
    [866.8, 228.1],
    [866.8, 237.1],
  ])
    halo(x, 1.8, z, 0.12, 1.7, TINT_LAMP);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('aPhase', new THREE.Float32BufferAttribute(phase, 1));
  g.setAttribute('aStrength', new THREE.Float32BufferAttribute(strength, 1));
  g.setAttribute('aTint', new THREE.Float32BufferAttribute(tint, 3));
  g.setAttribute('aSize', new THREE.Float32BufferAttribute(size, 1));
  return g;
}

const HALO_VS = `
uniform float uTime;
uniform float uNight;
attribute float aPhase;
attribute float aStrength;
attribute vec3 aTint;
attribute float aSize;
varying vec3 vHaloTint;
varying float vHaloAlpha;
void main() {
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  gl_Position = projectionMatrix * mv;
  float dist = max(-mv.z, 0.001);
  gl_PointSize = clamp(aSize * 300.0 / dist, 3.0, 84.0);
  // gentle irregular flicker, the same two-sine product as the ground pools
  float flicker = 0.88 + 0.12 * sin(uTime * 1.9 + aPhase) * sin(uTime * 1.1 + aPhase * 1.71);
  float nearFade = smoothstep(0.8, 3.0, dist);
  float farFade = 1.0 - smoothstep(260.0, 480.0, dist);
  vHaloAlpha = aStrength * uNight * flicker * nearFade * farFade; // purely uNight-scaled
  vHaloTint = aTint;
}
`;

const HALO_FS = `
varying vec3 vHaloTint;
varying float vHaloAlpha;
void main() {
  // soft radial glow stretched into a tall vertical ellipse (semi-axes 0.32 x 0.5 of the sprite half-size),
  // fully contained so the square point sprite never clips it
  vec2 pc = gl_PointCoord - vec2(0.5);
  float d = length(vec2(pc.x * 3.125, pc.y * 2.0)) * 0.5;
  float fall = 1.0 - smoothstep(0.05, 0.5, d);
  fall *= fall;
  gl_FragColor = vec4(vHaloTint * fall, fall * vHaloAlpha);
}
`;

// ---------------------------------------------------------------------------
// Lifecycle
// ---------------------------------------------------------------------------

let group = null;
let wispGroup = null; // WO-074c: the rising incense wisps keep their own group (second cull circle + tier gate)
const clock = { uTime: { value: 0 } };
let time = 0;

export function initAtmosphere() {
  if (group) return group;
  const rand = seeded(840233); // deterministic seed
  // uTime is advanced in updateAtmosphere(); uNight is driven scene-wide.

  const pools = new THREE.Mesh(
    buildPoolGeometry(rand),
    mat(POOL_VS, COMMON + POOL_FS, { uTime: clock.uTime }, {
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
    })
  );
  pools.name = 'lantern-pools';

  const motes = new THREE.Points(
    buildMoteGeometry(rand),
    mat(MOTE_VS, COMMON + MOTE_FS, { uTime: clock.uTime }, {
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    })
  );
  motes.name = 'incense-motes';
  motes.frustumCulled = false; // vertices drift in the shader, beyond static bounds

  // WO-074c layer 4: the vertical dusk lantern halos - corridor-local, so they join the core-cull group
  const halos = new THREE.Points(
    buildHaloGeometry(rand),
    mat(HALO_VS, HALO_FS, { uTime: clock.uTime }, {
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    })
  );
  halos.name = 'dusk-lantern-halos';
  halos.frustumCulled = false; // point sprites reach past the static vertex bounds

  group = new THREE.Group();
  group.name = 'atmosphere';
  group.add(pools);
  group.add(motes);
  group.add(halos);
  scene.add(group);

  // WO-074c layer 3: the rising incense wisps - their own group on scene (NOT inside `group`) so the Great
  // Buddha plaza keeps a second cull circle without waking the corridor-local layers, and so Q.tier === 0
  // (the Low quality preset) hides them cleanly at runtime. Deliberately NOT moving(): it forces alpha = 0.98.
  const wisps = new THREE.Points(
    buildWispGeometry(rand),
    mat(WISP_VS, WISP_FS, { uTime: clock.uTime }, {
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    })
  );
  wisps.name = 'incense-wisps';
  wisps.frustumCulled = false; // vertices rise and curl in the shader, beyond the static bounds
  wispGroup = new THREE.Group();
  wispGroup.name = 'atmosphere-wisps';
  wispGroup.add(wisps);
  scene.add(wispGroup);
  return group;
}

export function updateAtmosphere(dt, eye) {
  if (!group) return;
  time = (time + (dt || 0)) % 3600; // bound float precision in the shaders
  clock.uTime.value = time;
  if (!eye) return;
  const ex = Array.isArray(eye) ? eye[0] : eye.x;
  const ez = Array.isArray(eye) ? (eye.length > 2 ? eye[2] : eye[1]) : eye.z;
  const dx = ex - CULL_X;
  const dz = ez - CULL_Z;
  const nearCore = dx * dx + dz * dz <= CULL_R2;
  group.visible = nearCore;
  // WO-074c: the wisps also rise at the Great Buddha plaza (~1188 m from the core - inside the 1400 m radius,
  // but the eye can stand beside the Great Buddha while beyond it), so they keep a second cull circle there;
  // Q.tier === 0 (the Low quality preset) hides them cleanly, at boot and after any runtime quality switch.
  if (wispGroup) {
    const gx = ex - GB_X;
    const gz = ez - GB_Z;
    wispGroup.visible = Q.tier !== 0 && (nearCore || gx * gx + gz * gz <= GB_CULL_R2);
  }
}
