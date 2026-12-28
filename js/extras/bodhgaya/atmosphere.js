// Bodh Gaya winter atmosphere: two subtle additive layers, both fully
// procedural (no texture fetches) and Windows-ANGLE safe (no derivatives).
//   1. Warm dusk ground lantern pools - one merged disc mesh, gentle per-pool
//      flicker (uTime + aPhase), scaled purely by uNight (0 at midday).
//   2. Floating golden incense / dust motes - 220 THREE.Points with a soft
//      radial sprite, lazy drift wrapped seamlessly via mod().
// Both layers are culled past 1400 m from [840, 233] in updateAtmosphere().

import * as THREE from 'three';
import { scene, mat } from '../../engine.js';
import { COMMON } from '../../glsl.js';

const CULL_X = 840;
const CULL_Z = 233;
const CULL_R2 = 1400 * 1400;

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
// Lifecycle
// ---------------------------------------------------------------------------

let group = null;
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

  group = new THREE.Group();
  group.name = 'atmosphere';
  group.add(pools);
  group.add(motes);
  scene.add(group);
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
  group.visible = dx * dx + dz * dz <= CULL_R2;
}
