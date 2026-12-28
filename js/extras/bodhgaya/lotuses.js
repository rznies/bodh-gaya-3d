// WO-034 (Tier 3A Wave 2): the 12 Golden Lotus collectibles of the Pilgrim Passport (WO-030), standing as glowing
// sacred blossoms at the curated LOTUSES scene points (x = east, y = up, z = -north, metres from CITY.origin), plus
// the one shared passport instance itself — the single source of truth for spot stamps and lotus collects that
// game-hud.js reads through getPassport().
//
// Each uncollected lotus is one stylized golden blossom: an outer ring of 8 wide-open tilted petals and an inner
// ring of 8 upright tilted petals around a warm glowing core sphere, with two subtle golden beacon rings stacked
// vertically beneath and above it (~2.3 m of gold altogether) so the spot reads cleanly while walking, driving OR
// flying. All twelve blossoms share ONE BufferGeometry built once in local space and one mat() material each —
// identical shader code, so three.js compiles a single program; only the uPhase uniform differs, desynchronising
// the pulse. The scene holds no THREE.Light, so the blossom is shaded with the engine's own light model:
// mat(VS, COMMON + FS, uniforms, { side: 2 }) built on lit() plus the warm golden emission pulse. Zero
// texture2D/dFdx/dFdy anywhere in these shaders (the Windows ANGLE rule), and the meshes join scene only, never
// shadowScene.
//
// updateLotuses(dt, eye) advances one shared pulse clock, bobs each blossom ±0.28 m and spins it gently, checks
// the passport against the eye AND — while Walk/Drive is live — against the player telemetry position too (so the
// chase camera trailing the rickshaw cannot miss a lotus), hides collected blossoms in the same frame, and rings
// the synthesized bronze temple bell (mod/sound.js, dynamic import, fire-and-forget, never throws) on every
// 'spot'/'lotus'/'complete' event.
// WO-064 (Sprint 2): the shared passport now runs with autoStamp: false (spotRadius 32, maxStampHeight 28) —
// proximity records a passive 'seen' (which never rings the bell), and spot stamps happen only through the
// intentional Stamp button in the Passport drawer (game-hud.js).
//
// WO-074c (Sprint 3 polish): every 'lotus' collect and 'spot' stamp also fires a brief golden petal/sparkle
// shimmer burst - one pooled THREE.Points of 32 particles (~1.1 s lifetime, soft additive radial disc, zero
// textures, depthWrite: false, deliberately NOT moving()) right at the collected lotus or stamped spot world
// coordinates (spot items carry no y, so a stamp bursts at head height y = 2.2 above the spot).
//
// Exports: initLotuses(ctx), updateLotuses(dt, eye), getPassport() (the initialized passport, or null before init).
import * as THREE from 'three';
import { mat, moving, scene } from '../../engine.js';
import { COMMON } from '../../glsl.js';
import { CITY } from '../../city.js';
import { LOTUSES, createPassport } from './passport.js';

// hex -> linear rgb, the same convention as the prayer-flags and street-mode paint colours (new THREE.Color(hex))
const hexCol = (hex) => {
  const c = new THREE.Color(hex);
  return [c.r, c.g, c.b];
};

const PETAL_COL = hexCol(0xc9a24a), // the gilded petal gold of the temple finials
  CORE_COL = hexCol(0xffe6a8), // the warm bright heart
  BEACON_COL = hexCol(0xe8c56a); // the pale beacon gold

// ---- shaders: one program serves all twelve blossoms; each mesh moves by its own modelMatrix ----

// World position and normal through the mesh's own model matrix (rotation + translation only, no non-uniform
// scale, so mat3(modelMatrix) is exact); vPhase is the per-lotus pulse phase carried from the uPhase uniform.
const LOTUS_VS = `
attribute vec3 aCol;
uniform float uPhase;
varying vec3 vP, vN, vCol;
varying float vPhase;
void main() {
  vec4 wp = modelMatrix * vec4(position, 1.);
  vP = wp.xyz;
  vN = normalize(mat3(modelMatrix) * normal);
  vCol = aCol;
  vPhase = uPhase;
  gl_Position = projectionMatrix * viewMatrix * wp;
}
`;

// Gilt metal under the engine's own light model — lit() with a high metal share so the albedo tints the specular
// gold — plus the warm golden emission pulse (uTime and uCam are declared in COMMON). The normal turns to the
// viewer so the double-sided material never lights a back face wrong. No texture2D, no derivatives, no branches
// or loops of our own: the Windows Direct3D compiler stays fast.
const LOTUS_FS = `
varying vec3 vP, vN, vCol;
varying float vPhase;
void main() {
  vec3 N = normalize(vN);
  N *= dot(N, uCam - vP) < 0. ? -1. : 1.;
  vec3 o = lit(vCol, N, vP, 0.32, 0.85, 0.55, 0.9);
  o += vec3(1.1, 0.78, 0.16) * (0.55 + 0.35 * sin(uTime * 2.4 + vPhase));
  gl_FragColor = vec4(max(o, vec3(0.0)), 1.0);
}
`;

// one shared pulse clock for every blossom; updateLotuses(dt, eye) advances it (the prayer-flag wind pattern)
const clock = { uTime: { value: 0 } };

// ---- pure geometry: one blossom in local space, origin at the heart ----

// one cupped petal tilted out from the heart: a parametric grid along the spine (u 0..1) and across (v -1..1).
// a: angle around the blossom; tilt: radians from vertical; len: spine length; r0/y0: base radius/height;
// w: max half-width; cup: edge lift; curl: tip lift; tint: linear rgb.
const petal = (pos, col, idx, a, tilt, len, r0, y0, w, cup, curl, tint) => {
  const U = 6,
    V = 4,
    ca = Math.cos(a),
    sa = Math.sin(a),
    base = pos.length / 3;
  for (let i = 0; i <= U; i++) {
    const u = i / U,
      sr = r0 + Math.sin(tilt) * len * u,
      sy = y0 + Math.cos(tilt) * len * u + curl * u * u,
      hw = w * Math.sin(Math.PI * Math.pow(u, 0.8)); // 0 at base and tip, widest near the middle
    for (let j = 0; j <= V; j++) {
      const v = (j / V) * 2 - 1,
        across = hw * v;
      pos.push(ca * sr - sa * across, sy + cup * v * v * hw, sa * sr + ca * across);
      col.push(tint[0], tint[1], tint[2]);
    }
  }
  for (let i = 0; i < U; i++)
    for (let j = 0; j < V; j++) {
      const q = base + i * (V + 1) + j;
      idx.push(q, q + V + 1, q + 1, q + 1, q + V + 1, q + V + 2);
    }
};

// the glowing heart: a small lat-long sphere centred at (cx, cy, cz)
const heart = (pos, col, idx, cx, cy, cz, r, tint, W = 10, H = 7) => {
  const base = pos.length / 3;
  for (let i = 0; i <= H; i++) {
    const phi = (i / H) * Math.PI;
    for (let j = 0; j <= W; j++) {
      const th = (j / W) * Math.PI * 2;
      pos.push(cx + r * Math.sin(phi) * Math.cos(th), cy + r * Math.cos(phi), cz + r * Math.sin(phi) * Math.sin(th));
      col.push(tint[0], tint[1], tint[2]);
    }
  }
  for (let i = 0; i < H; i++)
    for (let j = 0; j < W; j++) {
      const q = base + i * (W + 1) + j;
      idx.push(q, q + 1, q + W + 1, q + 1, q + W + 2, q + W + 1);
    }
};

// one beacon ring: a short truncated-cone band from (y0, r0) up to (y1, r1), read from the side and from above
// (the material is double-sided, so the inner wall shows too)
const beacon = (pos, col, idx, y0, r0, y1, r1, tint, SEG = 24) => {
  const base = pos.length / 3;
  for (let j = 0; j <= SEG; j++) {
    const a = (j / SEG) * Math.PI * 2,
      ca = Math.cos(a),
      sa = Math.sin(a);
    pos.push(ca * r0, y0, sa * r0, ca * r1, y1, sa * r1);
    col.push(tint[0], tint[1], tint[2], tint[0], tint[1], tint[2]);
  }
  for (let j = 0; j < SEG; j++) {
    const q = base + j * 2;
    idx.push(q, q + 2, q + 1, q + 1, q + 2, q + 3);
  }
};

// the whole blossom: the outer ring of 8 wide-open petals, the inner ring of 8 upright petals offset half a
// step, the glowing heart, and the two beacon rings stacked beneath and above it
const buildLotusGeometry = () => {
  const pos = [],
    col = [],
    idx = [];
  for (let i = 0; i < 8; i++)
    petal(pos, col, idx, (i / 8) * Math.PI * 2, 1.15, 0.95, 0.16, -0.1, 0.3, 0.5, 0.1, PETAL_COL);
  for (let i = 0; i < 8; i++)
    petal(pos, col, idx, ((i + 0.5) / 8) * Math.PI * 2, 0.62, 0.78, 0.1, -0.02, 0.24, 0.45, 0.14, PETAL_COL);
  heart(pos, col, idx, 0, 0.16, 0, 0.3, CORE_COL);
  beacon(pos, col, idx, -1.05, 0.8, -0.82, 0.62, BEACON_COL);
  beacon(pos, col, idx, 0.95, 0.55, 1.25, 0.34, BEACON_COL);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('aCol', new THREE.Float32BufferAttribute(col, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
};

// ---- the one shared Pilgrim Passport and the twelve blossom meshes ----

let passport = null,
  modsRef = null,
  time = 0;
const meshes = [];

// ---- WO-074c: the golden petal/sparkle shimmer burst (one pooled THREE.Points of 32 particles) ----

const BURST_N = 32,
  BURST_LIFE = 1.1; // seconds
// Deterministic PRNG (mulberry32), the same pattern as atmosphere.js: an identical burst on every load.
function seeded(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// 32 pooled particles: a random outward-up direction, a seed and a size each; the whole flight lives in the
// vertex shader off uBurst (the origin) + uStart (the birth time on the shared lotus clock), so retriggering
// a burst is just two uniform writes.
function buildBurstGeometry(rand) {
  const pos = [],
    dir = [],
    seed = [],
    size = [];
  for (let i = 0; i < BURST_N; i++) {
    pos.push(0, 0, 0); // every particle starts at the burst origin (uBurst)
    const u = rand() * 2 - 1,
      th = rand() * Math.PI * 2,
      r = Math.sqrt(Math.max(0, 1 - u * u));
    // a sphere direction lifted into a fountain (45% upward bias), normalised
    const dx = r * Math.cos(th),
      dy = u * 0.55 + 0.45,
      dz = r * Math.sin(th),
      len = Math.hypot(dx, dy, dz) || 1;
    dir.push(dx / len, dy / len, dz / len);
    seed.push(rand());
    size.push(0.16 + rand() * 0.22);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('aDir', new THREE.Float32BufferAttribute(dir, 3));
  g.setAttribute('aSeed', new THREE.Float32BufferAttribute(seed, 1));
  g.setAttribute('aSize', new THREE.Float32BufferAttribute(size, 1));
  return g;
}

const BURST_VS = `
uniform float uTime;
uniform vec3 uBurst;
uniform float uStart;
attribute vec3 aDir;
attribute float aSeed;
attribute float aSize;
varying float vBurstAlpha;
varying vec3 vBurstTint;
void main() {
  float s1 = fract(aSeed * 13.17);
  float s2 = fract(aSeed * 47.31);
  float age = uTime - uStart;
  float k = clamp(age / ${BURST_LIFE.toFixed(2)}, 0.0, 1.0);
  float alive = step(0.0, age) * (1.0 - step(${BURST_LIFE.toFixed(2)}, age));
  // ease-out flight: the petals fly out fast, then slow; a gentle rise with a soft settle at the end
  float fly = k * (2.0 - k);
  vec3 p = uBurst + aDir * (fly * mix(0.9, 2.1, s1));
  p.y += fly * mix(0.5, 1.4, s2) - k * k * 0.35;
  float sw = k * 2.4 + s1 * 6.2831;
  p.x += sin(sw) * 0.18 * k;
  p.z += cos(sw) * 0.18 * k;
  vec4 mv = modelViewMatrix * vec4(p, 1.0);
  gl_Position = projectionMatrix * mv;
  float dist = max(-mv.z, 0.001);
  gl_PointSize = clamp(aSize * 260.0 / dist, 1.0, 40.0);
  float fade = smoothstep(0.0, 0.1, k) * (1.0 - smoothstep(0.45, 1.0, k));
  vBurstAlpha = alive * fade * 0.85;
  vBurstTint = mix(vec3(1.0, 0.85, 0.42), vec3(1.0, 0.95, 0.75), s2); // petal gold -> pale sparkle
}
`;

const BURST_FS = `
varying float vBurstAlpha;
varying vec3 vBurstTint;
void main() {
  // soft additive radial disc, zero textures, no branches - Windows Direct3D/ANGLE safe
  vec2 pc = gl_PointCoord - vec2(0.5);
  float d = length(pc);
  float fall = 1.0 - smoothstep(0.06, 0.5, d);
  fall *= fall;
  gl_FragColor = vec4(vBurstTint * fall, fall * vBurstAlpha);
}
`;

const burstUniforms = {
  uTime: clock.uTime,
  uBurst: { value: new THREE.Vector3(0, -999, 0) },
  uStart: { value: -999 }, // no burst until the first collect or stamp
};
let burstPoints = null;

// Retrigger the pooled burst at a world position (scene metres); the ~1.1 s flight runs off the shared clock.
function burstAt(x, y, z) {
  if (!burstPoints) return;
  burstUniforms.uBurst.value.set(x, y, z);
  burstUniforms.uStart.value = time;
}

// the single source of truth for the HUD (game-hud.js): the initialized passport, or null before initLotuses
export function getPassport() {
  return passport;
}

export async function initLotuses(ctx) {
  if (passport) return;
  // the live mods registry (the same lazy pattern as street-mode.js): bird.flying() for the isFlying reach and
  // streetMode.getTelemetry() for the player position while Walk/Drive is live
  const M = await import('../../mods.js').catch(() => null);
  modsRef = M && M.mods;
  // CITY.spots tuples are MAP coords [id, name, local, east, north]; createPassport flips them to scene points.
  // WO-064: the LIVE game passport never auto-stamps — check() only records a passive 'seen' when the pilgrim
  // is within an honest on-foot envelope (32 m, at or below 28 m), so flying past a landmark no longer stamps
  // it. Stamping is intentional: the Passport drawer's Stamp button (game-hud.js) calls stampSpot() directly.
  // Lotuses stay proximity collectibles, exactly as WO-030 designed them.
  passport = createPassport({ spots: CITY.spots, lotuses: LOTUSES, autoStamp: false, spotRadius: 32, maxStampHeight: 28 });
  // the synthesized bronze temple bell on every unlock — dynamic import, fire-and-forget, never throws.
  // WO-043: ring only while the Sound mod is playing (the #snd mute wins); bell() itself no-ops when muted,
  // so a missing mod or blocked audio stays a silent, gentle no-op
  passport.onEvent((e) => {
    if (!e || (e.type !== 'spot' && e.type !== 'lotus' && e.type !== 'complete')) return;
    if (modsRef?.sound && !modsRef.sound.playing) return;
    import('../../mod/sound.js')
      .then((m) => m.bell?.(0.11))
      .catch(() => {});
  });
  // WO-074c: the golden shimmer burst on every collect/stamp (a second subscription, so the bell logic above
  // stays untouched); 'seen'/'complete'/'reset' carry no collectible coordinates and never burst
  passport.onEvent((e) => {
    if (!e || (e.type !== 'lotus' && e.type !== 'spot') || !e.item) return;
    const it = e.item;
    // lotus items carry their scene y; spot items are normalised to { x, z } only, so a stamp bursts at
    // head height above the spot's ground position
    burstAt(it.x, Number.isFinite(it.y) ? it.y : 2.2, it.z);
  });
  // WO-074c: one pooled Points object (32 particles) reused by every burst - additive, depthWrite false,
  // zero textures, deliberately NOT moving() (moving() forces alpha .98 and would kill the fade)
  burstPoints = new THREE.Points(
    buildBurstGeometry(seeded(7404)),
    mat(BURST_VS, BURST_FS, burstUniforms, {
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    })
  );
  burstPoints.name = 'lotus shimmer burst';
  burstPoints.frustumCulled = false; // particles fly outward in the shader, beyond the static bounds
  scene.add(burstPoints);
  const geo = buildLotusGeometry();
  for (let i = 0; i < LOTUSES.length; i++) {
    const l = LOTUSES[i],
      // one material per lotus — identical shader code (one compiled program), only uPhase differs; moving()
      // (WO-043, the prayer-flags pattern) marks the bobbing/spinning blossom so the TAA forgets it quickly
      // and leaves zero ghost trails behind it
      material = moving(mat(LOTUS_VS, COMMON + LOTUS_FS, { uTime: clock.uTime, uPhase: { value: i * 0.9 } }, { side: 2 })),
      mesh = new THREE.Mesh(geo, material);
    mesh.name = 'golden lotus: ' + l.id;
    mesh.position.set(l.x, l.y, l.z);
    mesh.visible = !passport.hasLotus(l.id);
    scene.add(mesh); // scene only, never shadowScene
    meshes.push(mesh);
  }
}

// Advances the shared pulse clock, bobs each uncollected blossom ±0.28 m and spins it gently, checks the
// passport against the eye and — while Walk/Drive is live — against the player telemetry too (the chase camera
// trails the rickshaw by ~7 m), and hides collected blossoms in the same frame.
export function updateLotuses(dt, eye) {
  if (!passport) return;
  dt = dt || 0;
  time += dt;
  clock.uTime.value = time;
  const isFlying = !!modsRef?.bird?.flying?.();
  if (eye) passport.check(eye.x, eye.y, eye.z, { isFlying });
  const t = modsRef?.streetMode?.getTelemetry?.();
  if (t && t.mode && t.mode !== 'off') passport.check(t.x, t.y, t.z, { isFlying });
  for (let i = 0; i < meshes.length; i++) {
    const mesh = meshes[i],
      l = LOTUSES[i];
    mesh.visible = !passport.hasLotus(l.id);
    if (!mesh.visible) continue;
    mesh.position.y = l.y + Math.sin(time * 1.7 + i * 1.3) * 0.28;
    mesh.rotation.y += dt * 0.6;
  }
}
