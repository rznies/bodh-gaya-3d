// WO-040 (Tier 4A Wave 1): the Mahabodhi East Approach Corridor — the living pilgrim street directly east of the
// Mahabodhi East Gate (scene x = 859, z = 232.6): a 72 m sandstone-paved pedestrian approach (x = 863..936,
// z = 225.2..240.0) lined with pilgrim stalls, striped police barricades, parked e-rickshaws and bikes, carved
// sandstone bollards, marigold planters, a painted "MAHABODHI TEMPLE" archway at x = 930 and five overhead
// festoon strings of warm lanterns with fluttering marigold garlands. The central 7 m carriageway (z = 229..236)
// is kept completely open, so players can walk OR drive the BR-02 auto-rickshaw straight down the middle of the
// corridor to the East Gate.
//
// Architecture (matches poles.js / prayer-flags.js): the scene holds NO THREE.Light, so every material is
// mat(VS, COMMON + FS, uniforms, opts) built on COMMON + lit() from ../../glsl.js & ../../engine.js. Zero
// texture2D/dFdx/dFdy in any branch or loop (the Windows ANGLE rule). All geometry is baked in scene world space
// (x = east, y = up, z = -north), merged into THREE low-draw-call meshes standing at the origin, added to scene;
// WO-045 added one static shadow caster sharing the corridor geometry in shadowScene (dirtied once) plus the
// bilingual CanvasTexture archway sign planes:
//   1. 'mahabodhi corridor' — opaque vertex-coloured (aCol) geometry carrying a per-vertex aSpec (roughness,
//      metal) pair: walkway pavers with darker geometric border tiles, flush curbs, barricades, 14 pilgrim
//      stalls (marigold/incense, chai/momo, beads/books/thangka), the archway, e-rickshaws, bikes, bollards,
//      planters, festoon poles, ropes and drop cords. One draw call.
//   2. 'corridor lanterns' — the glowing amber bulbs, paper lanterns, chai-stall bulbs and incense embers,
//      emissive driven by uNight (magical at dusk 19:30) with a subtle per-vertex-phase uTime warmth flicker.
//      One draw call.
//   3. 'corridor festoons' — the fluttering marigold garland strips on the festoon strings, vertex-fluttered by
//      aPin/aPhase/aDir exactly like the prayer-flag pennants, moving() so the TAA leaves no trails. One draw call.
//
// Coordinate verification (WO-040): the Kalachakra Mandala Pavilion (scene 898.6, 214.3, plinth 14x10 m, spans
// z = 209..219) clears the corridor's northernmost geometry (stall backs at z = 223.15) by 3.8 m. The WO-031
// prayer-flag string at x = 862 (poles at z = 224/241) stands 1 m west of the walkway slab (x = 863) and clear
// of every prop. The WO-026 East Gate piers/stairs (x ~ 859) clear the westernmost props (planters at
// x = 864.5) by 5 m. Every stall, vehicle, bollard, planter and barricade was checked to stay out of the open
// carriageway z = 229..236; the archway beam bottom (y = 5.6) and the festoon ropes (y = 5.45..6.0, bulbs to
// y ~ 4.97) clear the auto-rickshaw. Exports (wired into page.js mods as `mahabodhiCorridor: { init, update }`):
//   initMahabodhiCorridor()          — builds the three merged meshes once and adds them to scene.
//   updateMahabodhiCorridor(dt, eye) — advances the shared uTime clock softly and hides all three meshes once
//                                      the eye is beyond 1400 m from [898, 233].
import * as THREE from 'three';
import { mat, moving, scene, shadowScene, shadowsDirty } from '../../engine.js';
import { COMMON } from '../../glsl.js';

// ---- the corridor plan (scene metres: x = east, y = up, z = -north) ----

const WALK = { x0: 863, x1: 936, z0: 225.2, z1: 240.0, y: 0.05, curb: 0.09 }, // paved strip + flush curb height
  LANE = { z0: 229, z1: 236 }, // the open central carriageway — nothing may stand here
  CULL_AT = [898, 233], // distance-cull centre (corridor midpoint)
  CULL = 1400, // hide all three meshes beyond this from the eye
  NORTH_Z = 224.2, // north stall front counter line (faces +z, inward toward the lane)
  SOUTH_Z = 241.0, // south stall front counter line (faces -z, inward)
  STALL_X = [871, 880, 889, 898, 907, 916, 925], // 7 stalls per side, 9 m pitch, ~4.6 m wide
  STRING_X = [875.5, 884.5, 893.5, 902.5, 911.5], // 5 festoon strings, each in a gap between stalls
  STRING_Z0 = 224.5,
  STRING_Z1 = 240.7,
  STRING_Y = 6.0, // rope attach height; sag 0.55 m takes the mid-span to 5.45 m
  BOLLARD_Z = [225.75, 239.45], // bollard rows framing the pedestrian strips
  BOLLARD_X = Array.from({ length: 12 }, (_, k) => 866 + k * 6),
  PLANTERS = [
    [864.8, 226.0],
    [864.8, 239.2],
    [891.5, 225.9],
    [891.5, 239.3],
    [928.6, 225.9],
    [928.6, 239.3],
  ],
  // [x, z, yaw, pair] — pair 0: Bihar yellow/black, pair 1: blue/white; all angled clear of the lane
  BARRICADES = [
    [867, 226.9, 0.6, 0],
    [867, 238.3, -0.6, 0],
    [934.5, 226.6, -0.5, 1],
    [934.5, 238.6, 0.5, 1],
  ],
  // [x, z, yaw, body colour] — parked on the outer apron, clear of z = 229..236
  ERICKSHAWS = [
    [924.5, 226.8, Math.PI, 0x2456a8],
    [926.5, 238.4, 0, 0x1f7a8c],
  ],
  BIKES = [
    [930.5, 227.1, 0.35, 0xc0392b],
    [932, 238.4, -0.35, 0x2e5fa3],
  ],
  ARCH_X = 930, // the painted archway
ARCH_ZN = 225.9,
ARCH_ZS = 239.3; // the archway post lines; the WO-045 sign planes span between them

// hex -> linear rgb, the same convention as the prayer-flags and street-mode paint colours (new THREE.Color(hex))
const hexCol = (hex) => {
  const c = new THREE.Color(hex);
  return [c.r, c.g, c.b];
};
const shadeCol = (c, f) => [c[0] * f, c[1] * f, c[2] * f];

// deterministic 0..1 hash: the same corridor always grows the same pavers, fruit and flicker phases
const hash = (n) => {
  const s = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return s - Math.floor(s);
};

const PAVE_A = hexCol(0xc9a876),
  PAVE_B = hexCol(0xbf8f77), // warm buff / rose sandstone pavers
  PAVE_C = hexCol(0xd4b48a),
  PAVE_D = hexCol(0xb08268),
  JOINT = hexCol(0x6b5d4a), // dark bedding under the inset tiles, shows as the paver joints
  BORDER_A = hexCol(0x8a5f4a),
  BORDER_B = hexCol(0x74503e), // darker geometric border course
  CURB_A = hexCol(0xb5a184),
  CURB_B = hexCol(0xa8956f),
  SLAB_SIDE = hexCol(0x9a8468),
  LANE_A = hexCol(0x6e6a62),
  LANE_B = hexCol(0x7a766e), // dark granite setts marking the carriageway edges
  STEEL_COL = hexCol(0x8a8d91),
  IRON = hexCol(0x3a3d42),
  DARK = hexCol(0x26262a),
  YELLOW = hexCol(0xe8b82e),
  BLUE = hexCol(0x2f5fa8),
  WHITE = hexCol(0xe8e6e0),
  WOOD = hexCol(0x8a6a48),
  WOOD_D = hexCol(0x6b4f34),
  MARIGOLD = hexCol(0xe8801f),
  MARIGOLD_Y = hexCol(0xf2b632),
  MARIGOLD_D = hexCol(0xd96a1a),
  ROSE = hexCol(0xa82a3a),
  BRASS = hexCol(0xb08d3e),
  BASKET = hexCol(0xb08d57),
  TIN_A = hexCol(0x9aa0a4),
  TIN_B = hexCol(0x7e8488),
  OCHRE = hexCol(0xc98a3d),
  TEAL = hexCol(0x2e7f7a),
  TERRA = hexCol(0xb05e3c),
  STEEL_K = hexCol(0xb8bcc0),
  PLASTIC_R = hexCol(0xc0392b),
  PLASTIC_B = hexCol(0x2e5fa3),
  SAFFRON = hexCol(0xe08a2e),
  MAROON = hexCol(0x7a2a2e),
  CREAM = hexCol(0xe8dcc0),
  THANGKA_R = hexCol(0x9e2b34),
  GOLD = hexCol(0xd4a93c),
  TURQUOISE = hexCol(0x3aa8a0),
  BOOK_COLS = [hexCol(0x3d5a80), hexCol(0x8a3b3b), hexCol(0x4a7a5a), hexCol(0xd9c9a8), hexCol(0x6b4f8a)],
  ROOF_D = hexCol(0x26292e),
  SEAT_R = hexCol(0x6e2a32),
  TIRE = hexCol(0x1e1e22),
  RIM = hexCol(0x9aa0a4),
  GLASS = hexCol(0x9fc4d8),
  SANDSTONE = hexCol(0xb5a184),
  CARVE = hexCol(0x8a7a5e),
  POT = hexCol(0xb05e3c),
  POT_D = hexCol(0x8f4a30),
  SOIL = hexCol(0x3a2e24),
  LEAF = hexCol(0x3e6b34),
  ROPE_COL = hexCol(0x2b2620),
  BULB = hexCol(0xffd98a),
  LANTERN_A = hexCol(0xffb347),
  LANTERN_B = hexCol(0xff7a3c),
  EMBER = hexCol(0xff6a2a),
  CREAM_PAINT = hexCol(0xd8c9a8),
  BOARD = hexCol(0x5e1f24),
  CHAI_COLS = [OCHRE, TEAL, TERRA];

// per-vertex surface spec [roughness, metal] for the opaque material
const SP_MATTE = [0.85, 0.0],
  SP_WOOD = [0.7, 0.0],
  SP_CLOTH = [0.9, 0.0],
  SP_PAINT = [0.6, 0.05],
  SP_PLASTIC = [0.45, 0.0],
  SP_STEEL = [0.35, 0.85],
  SP_BRASS = [0.3, 0.9],
  SP_TIN = [0.5, 0.6],
  SP_GLASS = [0.15, 0.3],
  ZERO3 = [0, 0, 0];

// ---- shaders: geometry is baked in world space and every mesh stands at the origin ----

// the opaque street furniture: vertex colour + per-vertex roughness/metal through the engine's own light model
const STATIC_VS = `
attribute vec3 aCol;
attribute vec2 aSpec;
varying vec3 vP, vN, vCol;
varying vec2 vSpec;
void main() {
  vP = position;
  vN = normal;
  vCol = aCol;
  vSpec = aSpec;
  gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.);
}
`;

const STATIC_FS = `
varying vec3 vP, vN, vCol;
varying vec2 vSpec;
void main() {
  vec3 N = normalize(vN);
  vec3 o = lit(vCol, N, vP, vSpec.x, vSpec.y, 0.04, 0.9);
  gl_FragColor = vec4(max(o, vec3(0.0)), 1.0);
}
`;

// the lanterns and bulbs: dim lit() base plus a warm emission that uNight boosts after dark; the per-vertex
// phase desynchronises the gentle warmth flicker. No texture2D, no derivatives, no branches or loops of our
// own: the Windows Direct3D compiler stays fast.
const GLOW_VS = `
attribute vec3 aCol;
attribute float aPhase;
varying vec3 vP, vN, vCol;
varying float vPhase;
void main() {
  vP = position;
  vN = normal;
  vCol = aCol;
  vPhase = aPhase;
  gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.);
}
`;

const GLOW_FS = `
varying vec3 vP, vN, vCol;
varying float vPhase;
void main() {
  vec3 N = normalize(vN);
  N *= dot(N, uCam - vP) < 0. ? -1. : 1.;
  vec3 o = lit(vCol * 0.35, N, vP, 0.45, 0.0, 0.06, 0.9);
  float warm = 0.88 + 0.12 * sin(uTime * 2.3 + vPhase) * sin(uTime * 1.13 + vPhase * 1.7);
  o += vCol * (0.2 + 1.05 * uNight) * warm;
  gl_FragColor = vec4(max(o, vec3(0.0)), 1.0);
}
`;

// the marigold garland strips: the same wind flutter as the prayer-flag pennants — two out-of-step sines felt
// only by the free hem (aPin 0 pinned at the rope, 1 at the hem), driven by the shared uTime clock
const FLUTTER_VS = `
attribute vec3 aCol;
attribute float aPin;
attribute float aPhase;
attribute vec3 aDir;
uniform float uTime;
varying vec3 vP, vN, vCol;
void main() {
  vec3 p = position;
  float w = sin(uTime * 2.1 + aPhase) * 0.6 + sin(uTime * 3.7 + aPhase * 1.6) * 0.4;
  float free = aPin * aPin;
  p += aDir * (w * 0.07 * free);
  p.y += sin(uTime * 2.6 + aPhase * 1.3) * 0.02 * free;
  vP = p;
  vN = normal;
  vCol = aCol;
  gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.);
}
`;

const FLUTTER_FS = `
varying vec3 vP, vN, vCol;
void main() {
  vec3 N = normalize(vN);
  N *= dot(N, uCam - vP) < 0. ? -1. : 1.;
  vec3 o = lit(vCol, N, vP, 0.85, 0.0, 0.03, 0.9);
  o += vCol * uNight * 0.3; // the garlands catch the lantern light after dark
  gl_FragColor = vec4(max(o, vec3(0.0)), 1.0);
}
`;

// one shared soft clock for the lantern warmth and the garland flutter; updateMahabodhiCorridor(dt, eye) advances it
const clock = { uTime: { value: 0 } };

let staticMat = null,
  glowMat = null,
  flutterMat = null;
const staticMaterial = () => (staticMat ??= mat(STATIC_VS, COMMON + STATIC_FS, { uTime: clock.uTime }));
const glowMaterial = () => (glowMat ??= mat(GLOW_VS, COMMON + GLOW_FS, { uTime: clock.uTime }));
const flutterMaterial = () => (flutterMat ??= moving(mat(FLUTTER_VS, COMMON + FLUTTER_FS, { uTime: clock.uTime }, { side: 2 })));

// ---- flat-shaded vertex soup, baked in world space ----

// A builder collects positions, flat face normals, colours, surface specs and the flutter attributes; face()
// fixes the winding so every face looks outward, which keeps both the culling and the lit() normals correct.
const builder = () => {
  const p = [],
    n = [],
    c = [],
    s = [],
    pin = [],
    ph = [],
    dr = [];
  const vert = (x, y, z, nx, ny, nz, col, spec = SP_MATTE, pn = 0, phase = 0, d = ZERO3) => {
    p.push(x, y, z);
    n.push(nx, ny, nz);
    c.push(col[0], col[1], col[2]);
    s.push(spec[0], spec[1]);
    pin.push(pn);
    ph.push(phase);
    dr.push(d[0], d[1], d[2]);
  };
  // pts: 3 or 4 corners [x, y, z] in cyclic order; out: the direction the face should look to
  const face = (pts, out, col, spec = SP_MATTE, pn = 0, phase = 0, d = ZERO3) => {
    const [a, b2, c2] = pts,
      ux = b2[0] - a[0],
      uy = b2[1] - a[1],
      uz = b2[2] - a[2],
      vx = c2[0] - a[0],
      vy = c2[1] - a[1],
      vz = c2[2] - a[2];
    let nx = uy * vz - uz * vy,
      ny = uz * vx - ux * vz,
      nz = ux * vy - uy * vx;
    const l = Math.hypot(nx, ny, nz) || 1;
    nx /= l;
    ny /= l;
    nz /= l;
    let seq = pts;
    if (nx * out[0] + ny * out[1] + nz * out[2] < 0) {
      nx = -nx;
      ny = -ny;
      nz = -nz;
      seq = [pts[0], ...pts.slice(1).reverse()];
    }
    for (let i = 1; i < seq.length - 1; i++)
      for (const q of [seq[0], seq[i], seq[i + 1]]) vert(q[0], q[1], q[2], nx, ny, nz, col, spec, pn, phase, d);
  };
  return { p, n, c, s, pin, ph, dr, vert, face };
};

// a box centred on (cx, cy, cz) with half-sizes (hx, hy, hz), turned by yaw about Y (the three.js rotation.y
// convention: local +X maps to (cos yaw, 0, -sin yaw)) — the same construction as the boxes in poles.js
const box = (b, cx, cy, cz, hx, hy, hz, yaw, col, spec = SP_MATTE) => {
  const co = Math.cos(yaw),
    si = Math.sin(yaw),
    W = (lx, ly, lz) => [cx + lx * co + lz * si, cy + ly, cz - lx * si + lz * co],
    C = {};
  for (const sx of [-1, 1])
    for (const sy of [-1, 1]) for (const sz of [-1, 1]) C[sx + ',' + sy + ',' + sz] = W(sx * hx, sy * hy, sz * hz);
  const c = (sx, sy, sz) => C[sx + ',' + sy + ',' + sz];
  b.face([c(1, -1, -1), c(1, 1, -1), c(1, 1, 1), c(1, -1, 1)], [co, 0, -si], col, spec);
  b.face([c(-1, -1, -1), c(-1, -1, 1), c(-1, 1, 1), c(-1, 1, -1)], [-co, 0, si], col, spec);
  b.face([c(-1, 1, -1), c(-1, 1, 1), c(1, 1, 1), c(1, 1, -1)], [0, 1, 0], col, spec);
  b.face([c(-1, -1, -1), c(1, -1, -1), c(1, -1, 1), c(-1, -1, 1)], [0, -1, 0], col, spec);
  b.face([c(-1, -1, 1), c(1, -1, 1), c(1, 1, 1), c(-1, 1, 1)], [si, 0, co], col, spec);
  b.face([c(-1, -1, -1), c(-1, 1, -1), c(1, 1, -1), c(1, -1, -1)], [-si, 0, -co], col, spec);
};

// a vertical (tapered) cylinder at (cx, cz) from y0 up h metres, r0 at the foot and r1 at the top
const cylY = (b, cx, y0, cz, r0, r1, h, seg, col, spec = SP_MATTE, capTop = true) => {
  const ring = (y, r) => {
    const pts = [];
    for (let j = 0; j < seg; j++) {
      const a = (j / seg) * Math.PI * 2;
      pts.push([cx + Math.cos(a) * r, y, cz + Math.sin(a) * r]);
    }
    return pts;
  };
  const lo = ring(y0, r0),
    hi = ring(y0 + h, r1);
  for (let j = 0; j < seg; j++) {
    const j2 = (j + 1) % seg,
      mx = (lo[j][0] + lo[j2][0]) * 0.5 - cx,
      mz = (lo[j][2] + lo[j2][2]) * 0.5 - cz;
    b.face([lo[j], lo[j2], hi[j2], hi[j]], [mx, 0, mz], col, spec);
  }
  if (capTop) for (let j = 0; j < seg; j++) b.face([hi[j], hi[(j + 1) % seg], [cx, y0 + h, cz]], [0, 1, 0], col, spec);
};

// a short horizontal-axis cylinder (a wheel): centre (cx, cy, cz), radius r, half-width halfW, the axle along
// the unit xz direction (ax, az); hubCol adds a slightly wider smaller disc as the rim
const disc = (b, cx, cy, cz, r, halfW, ax, az, seg, col, spec = SP_MATTE, hubCol = null) => {
  const px = -az,
    pz = ax,
    ring = (s) => {
      const pts = [];
      for (let j = 0; j < seg; j++) {
        const a = (j / seg) * Math.PI * 2,
          ca = Math.cos(a),
          sa = Math.sin(a);
        pts.push([cx + ax * s * halfW + px * r * ca, cy + r * sa, cz + az * s * halfW + pz * r * ca]);
      }
      return pts;
    },
    A = ring(-1),
    B = ring(1);
  for (let j = 0; j < seg; j++) {
    const j2 = (j + 1) % seg,
      a = ((j + 0.5) / seg) * Math.PI * 2;
    b.face([A[j], A[j2], B[j2], B[j]], [px * Math.cos(a), Math.sin(a), pz * Math.cos(a)], col, spec);
  }
  for (let j = 0; j < seg; j++) {
    const j2 = (j + 1) % seg;
    b.face([A[j2], A[j], [cx - ax * halfW, cy, cz - az * halfW]], [-ax, 0, -az], col, spec);
    b.face([B[j], B[j2], [cx + ax * halfW, cy, cz + az * halfW]], [ax, 0, az], col, spec);
  }
  if (hubCol) disc(b, cx, cy, cz, r * 0.38, halfW * 1.06, ax, az, seg, hubCol, SP_STEEL);
};

// a lat-long ellipsoid centred on (cx, cy, cz) with radii (rx, ry, rz): bulbs, lanterns, marigold mounds, foliage
const blob = (b, cx, cy, cz, rx, ry, rz, W, H, col, phase = 0, spec = SP_MATTE) => {
  const row = (i) => {
    const phi = (i / H) * Math.PI,
      pts = [];
    for (let j = 0; j < W; j++) {
      const th = (j / W) * Math.PI * 2;
      pts.push([cx + rx * Math.sin(phi) * Math.cos(th), cy + ry * Math.cos(phi), cz + rz * Math.sin(phi) * Math.sin(th)]);
    }
    return pts;
  };
  const outOf = (q) => [(q[0] - cx) / (rx * rx), (q[1] - cy) / (ry * ry), (q[2] - cz) / (rz * rz)],
    mid = (pts) => [
      pts.reduce((t, q) => t + q[0], 0) / pts.length,
      pts.reduce((t, q) => t + q[1], 0) / pts.length,
      pts.reduce((t, q) => t + q[2], 0) / pts.length,
    ];
  const top = [cx, cy + ry, cz],
    bot = [cx, cy - ry, cz];
  let prev = row(1);
  for (let j = 0; j < W; j++) {
    const j2 = (j + 1) % W;
    b.face([top, prev[j], prev[j2]], outOf(mid([prev[j], prev[j2]])), col, spec, 0, phase);
  }
  for (let i = 2; i <= H - 1; i++) {
    const cur = row(i);
    for (let j = 0; j < W; j++) {
      const j2 = (j + 1) % W;
      b.face([prev[j], prev[j2], cur[j2], cur[j]], outOf(mid([prev[j], prev[j2], cur[j], cur[j2]])), col, spec, 0, phase);
    }
    prev = cur;
  }
  for (let j = 0; j < W; j++) {
    const j2 = (j + 1) % W;
    b.face([prev[j], prev[j2], bot], outOf(mid([prev[j], prev[j2]])), col, spec, 0, phase);
  }
};

// a general 8-corner hexahedron (sloped awnings, tilted slabs): cs = [b0..b3, t0..t3], the bottom ring in
// cyclic order and the matching top ring; every face is oriented outward from the hull centre
const hexa = (b, cs, col, spec = SP_MATTE) => {
  const ctr = [0, 0, 0];
  for (const q of cs) {
    ctr[0] += q[0] / 8;
    ctr[1] += q[1] / 8;
    ctr[2] += q[2] / 8;
  }
  const out = (pts) => {
    const m = [0, 0, 0];
    for (const q of pts) {
      m[0] += q[0] / pts.length;
      m[1] += q[1] / pts.length;
      m[2] += q[2] / pts.length;
    }
    return [m[0] - ctr[0], m[1] - ctr[1], m[2] - ctr[2]];
  };
  const B = cs.slice(0, 4),
    T = cs.slice(4, 8);
  b.face(B, out(B), col, spec);
  b.face(T, out(T), col, spec);
  for (let i = 0; i < 4; i++) {
    const j = (i + 1) % 4,
      q = [B[i], B[j], T[j], T[i]];
    b.face(q, out(q), col, spec);
  }
};

// a sagging rope between two attach points [x, y, z]: a parabolic catenary with `sag` metres at mid-span,
// sampled as a thin four-sided tube so it reads from every angle (the same construction as the wires in poles.js)
const rope = (b, A, B, sag, segs, r, col) => {
  const pts = [];
  for (let k = 0; k <= segs; k++) {
    const u = k / segs;
    pts.push([A[0] + (B[0] - A[0]) * u, A[1] + (B[1] - A[1]) * u - sag * 4 * u * (1 - u), A[2] + (B[2] - A[2]) * u]);
  }
  const rings = [];
  for (let k = 0; k <= segs; k++) {
    const p0 = pts[Math.max(0, k - 1)],
      p1 = pts[Math.min(segs, k + 1)];
    let dx = p1[0] - p0[0],
      dy = p1[1] - p0[1],
      dz = p1[2] - p0[2];
    const l = Math.hypot(dx, dy, dz) || 1;
    dx /= l;
    dy /= l;
    dz /= l;
    let sx = -dz,
      sz = dx;
    const sl = Math.hypot(sx, sz);
    if (sl < 1e-6) {
      sx = 1;
      sz = 0;
    } else {
      sx /= sl;
      sz /= sl;
    }
    const ux = -sz * dy,
      uy = sz * dx - sx * dz,
      uz = sx * dy,
      ul = Math.hypot(ux, uy, uz) || 1,
      ring = [];
    for (const [cs, sn] of [
      [1, 1],
      [-1, 1],
      [-1, -1],
      [1, -1],
    ]) {
      const ox = (sx * cs + (ux / ul) * sn) * r,
        oy = (uy / ul) * sn * r,
        oz = (sz * cs + (uz / ul) * sn) * r;
      ring.push({ p: [pts[k][0] + ox, pts[k][1] + oy, pts[k][2] + oz], o: [ox, oy, oz] });
    }
    rings.push(ring);
  }
  for (let k = 0; k < segs; k++)
    for (let j = 0; j < 4; j++) {
      const j2 = (j + 1) % 4,
        o = [rings[k][j].o[0] + rings[k][j2].o[0], rings[k][j].o[1] + rings[k][j2].o[1], rings[k][j].o[2] + rings[k][j2].o[2]];
      b.face([rings[k][j].p, rings[k][j2].p, rings[k + 1][j2].p, rings[k + 1][j].p], o, col);
    }
};

// a stall frame: local +Z faces the lane, local +X runs along the corridor; yaw turns local onto world with the
// same convention as box() (north stalls yaw 0 at z = 224.2, south stalls yaw PI at z = 241.0)
const frame = (x, z, yaw) => {
  const co = Math.cos(yaw),
    si = Math.sin(yaw),
    W = (lx, ly, lz) => [x + lx * co + lz * si, ly, z - lx * si + lz * co];
  return {
    W,
    D: (lx, lz) => [lx * co + lz * si, -lx * si + lz * co],
    box: (b, lx, ly, lz, hx, hy, hz, col, spec = SP_MATTE) => {
      const w = W(lx, ly, lz);
      box(b, w[0], w[1], w[2], hx, hy, hz, yaw, col, spec);
    },
    cyl: (b, lx, y0, lz, r0, r1, h, seg, col, spec = SP_MATTE) => {
      const w = W(lx, y0, lz);
      cylY(b, w[0], w[1], w[2], r0, r1, h, seg, col, spec);
    },
    blob: (b, lx, ly, lz, rx, ry, rz, W2, H2, col, phase = 0, spec = SP_MATTE) => {
      const w = W(lx, ly, lz);
      blob(b, w[0], w[1], w[2], rx, ry, rz, W2, H2, col, phase, spec);
    },
  };
};

// ---- part 1: the sandstone-paved walkway with its darker geometric border and flush curbs ----

const pavers = (b) => {
  const { x0, x1, z0, z1, y } = WALK;
  // the dark bedding plane; the inset tiles above it leave dark joint lines between the pavers
  b.face(
    [
      [x0, y - 0.012, z0],
      [x1, y - 0.012, z0],
      [x1, y - 0.012, z1],
      [x0, y - 0.012, z1],
    ],
    [0, 1, 0],
    JOINT,
  );
  const TX = 1.22,
    TZ = 0.96,
    IN = 0.028,
    BORDER = 0.78,
    nx = Math.round((x1 - x0) / TX),
    nz = Math.round((z1 - z0) / TZ),
    dx = (x1 - x0) / nx,
    dz = (z1 - z0) / nz;
  for (let i = 0; i < nx; i++)
    for (let j = 0; j < nz; j++) {
      const ax = x0 + i * dx + IN,
        bx = x0 + (i + 1) * dx - IN,
        az = z0 + j * dz + IN,
        bz = z0 + (j + 1) * dz - IN,
        cx = (ax + bx) * 0.5,
        cz = (az + bz) * 0.5,
        h = hash(i * 7.13 + j * 13.71),
        edge = Math.min(cx - x0, x1 - cx, cz - z0, z1 - cz) < BORDER;
      if (edge) {
        // the darker geometric border course: each tile split in two, alternating shades
        const mx = (ax + bx) * 0.5;
        b.face(
          [
            [ax, y, az],
            [mx, y, az],
            [mx, y, bz],
            [ax, y, bz],
          ],
          [0, 1, 0],
          h < 0.5 ? BORDER_A : BORDER_B,
        );
        b.face(
          [
            [mx, y, az],
            [bx, y, az],
            [bx, y, bz],
            [mx, y, bz],
          ],
          [0, 1, 0],
          h < 0.5 ? BORDER_B : BORDER_A,
        );
      } else {
        const col = h < 0.25 ? PAVE_A : h < 0.5 ? PAVE_B : h < 0.75 ? PAVE_C : PAVE_D;
        b.face(
          [
            [ax, y, az],
            [bx, y, az],
            [bx, y, bz],
            [ax, y, bz],
          ],
          [0, 1, 0],
          shadeCol(col, 0.92 + hash(i * 3.7 + j * 9.1) * 0.16),
        );
      }
    }
  // dark granite sett strips marking the open carriageway edges (z = 229 and z = 236)
  for (const zc of [LANE.z0, LANE.z1]) {
    const n2 = Math.round((x1 - x0) / 2.44),
      dw = (x1 - x0) / n2;
    for (let i = 0; i < n2; i++)
      b.face(
        [
          [x0 + i * dw, y + 0.005, zc - 0.11],
          [x0 + (i + 1) * dw, y + 0.005, zc - 0.11],
          [x0 + (i + 1) * dw, y + 0.005, zc + 0.11],
          [x0 + i * dw, y + 0.005, zc + 0.11],
        ],
        [0, 1, 0],
        i % 2 ? LANE_A : LANE_B,
      );
  }
  // the slab sides, buried 3 cm so no gap shows at the edges
  const yb = -0.03;
  b.face(
    [
      [x0, yb, z0],
      [x1, yb, z0],
      [x1, y, z0],
      [x0, y, z0],
    ],
    [0, 0, -1],
    SLAB_SIDE,
  );
  b.face(
    [
      [x0, yb, z1],
      [x1, yb, z1],
      [x1, y, z1],
      [x0, y, z1],
    ],
    [0, 0, 1],
    SLAB_SIDE,
  );
  b.face(
    [
      [x0, yb, z0],
      [x0, yb, z1],
      [x0, y, z1],
      [x0, y, z0],
    ],
    [-1, 0, 0],
    SLAB_SIDE,
  );
  b.face(
    [
      [x1, yb, z0],
      [x1, yb, z1],
      [x1, y, z1],
      [x1, y, z0],
    ],
    [1, 0, 0],
    SLAB_SIDE,
  );
  // the low flush curbs along both long edges, in alternating stone segments (top at y = WALK.curb)
  for (const zc of [z0, z1]) {
    const n2 = Math.round((x1 - x0) / 2.43),
      dw = (x1 - x0) / n2;
    for (let i = 0; i < n2; i++)
      box(b, x0 + (i + 0.5) * dw, WALK.curb / 2, zc, dw * 0.5 - 0.015, WALK.curb / 2, 0.1, 0, i % 2 ? CURB_A : CURB_B);
  }
};

// ---- part 1b (WO-048, Tier 4D): the stepped sandstone bridge ramp off the East Gate outer landing ----
//
// The WO-046 Rapier collider ramp ('mahabodhi:east-corridor-ramp') already carries Walk and Drive smoothly down
// from the East Gate outer landing (scene x = 859.3, y = 1.55) to the corridor walk (x = 862.8, y = 0.05) across
// the 7.2 m lane z = 229.0..236.2; this is its visible masonry. Seven solid weathered-sandstone treads,
// td = 0.5 m, descend evenly from y = 1.55 to y = 0.05, each reaching 0.05 m into its downhill neighbour so no
// two visible faces are ever coplanar (the same burial trick as the WO-026 gate flight), and two low cheek walls
// flank the lane, their CURB_A coping stepping down from y = 2.05 to y = 0.45, clear of the central 7.2 m.
// Everything merges into the 'mahabodhi corridor' mesh: zero extra draw calls and free static sun shadows.
// The WO-031 prayer-flag string at x = 862 (poles at z = 224 / 241) clears the cheek walls (z = 228.75 / 236.45)
// by over 4.5 m.

const RAMP = {
  x0: 859.3, // the East Gate outer landing edge (the WO-026 landing, top y = 1.55, ends here)
  x1: 862.8, // the corridor walk connection (the WO-046 collider ramp foot)
  y0: 1.55,
  y1: 0.05,
  z0: 229.0, // the 7.2 m central lane, exactly the WO-046 collider's z = 232.6 +/- 3.6
  z1: 236.2,
  treads: 7,
  cheekZ: [228.75, 236.45], // cheek-wall centrelines, 0.35 m thick, clear of the lane
  cheekY0: 2.05, // coping top at the landing end
  cheekY1: 0.45, // coping top at the corridor end
};

// one solid tread from the buried base y = -0.03 up to its walking top: the top face in `topCol` (PAVE_A/B/C
// alternating), every vertical face — above all the downhill riser — in SLAB_SIDE
const tread = (b, xa, xb, top, topCol) => {
  const { z0, z1 } = RAMP,
    yb = -0.03;
  b.face(
    [
      [xa, top, z0],
      [xb, top, z0],
      [xb, top, z1],
      [xa, top, z1],
    ],
    [0, 1, 0],
    topCol,
  );
  b.face(
    [
      [xb, yb, z0],
      [xb, yb, z1],
      [xb, top, z1],
      [xb, top, z0],
    ],
    [1, 0, 0],
    SLAB_SIDE,
  ); // the downhill riser
  b.face(
    [
      [xa, yb, z0],
      [xa, yb, z1],
      [xa, top, z1],
      [xa, top, z0],
    ],
    [-1, 0, 0],
    SLAB_SIDE,
  ); // the uphill face, buried in the neighbour above
  for (const [z, out] of [
    [z0, [0, 0, -1]],
    [z1, [0, 0, 1]],
  ])
    b.face(
      [
        [xa, yb, z],
        [xb, yb, z],
        [xb, top, z],
        [xa, top, z],
      ],
      out,
      SLAB_SIDE,
    ); // the long flanking sides
  b.face(
    [
      [xa, yb, z0],
      [xb, yb, z0],
      [xb, yb, z1],
      [xa, yb, z1],
    ],
    [0, -1, 0],
    SLAB_SIDE,
  ); // the buried bottom
};

// one cheek-wall segment: a SLAB_SIDE body course inset 0.01 m at each end (neighbouring segments never share
// a face plane) under a CURB_A coping cap that overhangs 0.02 m in z and overlaps the body 0.02 m vertically,
// so no two faces of the wall are coplanar either
const cheekSeg = (b, xa, xb, zc, top) => {
  const yb = -0.03,
    t = 0.175; // half the 0.35 m wall thickness
  box(b, (xa + xb) / 2, (yb + top - 0.1) / 2, zc, (xb - xa) / 2 - 0.01, (top - 0.1 - yb) / 2, t, 0, SLAB_SIDE);
  box(b, (xa + xb) / 2, top - 0.06, zc, (xb - xa) / 2, 0.06, t + 0.02, 0, CURB_A);
};

// the whole ramp: 7 treads + 2 x 7 cheek segments, baked into the corridor's static builder
const bridgeRamp = (b) => {
  const { x0, x1, y0, y1, treads, cheekZ, cheekY0, cheekY1 } = RAMP,
    td = (x1 - x0) / treads, // 0.5 m
    PAVE = [PAVE_A, PAVE_B, PAVE_C];
  for (let i = 0; i < treads; i++) {
    const xa = x0 + i * td,
      xb = xa + td + 0.05, // 0.05 m into the downhill neighbour: no coplanar faces
      top = y0 - (i * (y0 - y1)) / (treads - 1), // evenly from y = 1.55 down to y = 0.05
      ctop = cheekY0 - (i * (cheekY0 - cheekY1)) / (treads - 1); // the coping steps 2.05 -> 0.45
    tread(b, xa, xb, top, PAVE[i % 3]);
    for (const zc of cheekZ) cheekSeg(b, xa, xb, zc, ctop);
  }
};

// ---- part 2: striped Indian police barricades ----

// one steel crowd barrier, length 2.4 m along local X, 1.05 m tall, standing at y0; the rails and infill bars
// carry the alternating hazard stripes, angled by yaw so the centre lane stays open
const barricade = (b, x, z, yaw, y0, colA, colB) => {
  const co = Math.cos(yaw),
    si = Math.sin(yaw),
    W = (lx, ly, lz) => [x + lx * co + lz * si, y0 + ly, z - lx * si + lz * co],
    lb = (lx, ly, lz, hx, hy, hz, col, spec = SP_STEEL) => {
      const w = W(lx, ly, lz);
      box(b, w[0], w[1], w[2], hx, hy, hz, yaw, col, spec);
    };
  for (const s of [-1, 1]) {
    lb(s * 1.15, 0.55, 0, 0.03, 0.55, 0.03, STEEL_COL); // end posts
    lb(s * 1.15, 0.04, 0, 0.04, 0.04, 0.24, STEEL_COL); // feet
  }
  for (let k = 0; k < 6; k++) {
    const lx = -1.0 + k * 0.4;
    lb(lx, 1.0, 0, 0.2, 0.035, 0.028, k % 2 ? colA : colB, SP_PAINT); // top rail, striped
    lb(lx, 0.52, 0, 0.2, 0.03, 0.024, k % 2 ? colB : colA, SP_PAINT); // mid rail, opposite phase
  }
  for (let k = 0; k < 7; k++) lb(-0.9 + k * 0.3, 0.76, 0, 0.016, 0.21, 0.016, k % 2 ? colA : colB, SP_PAINT); // infill bars
};

// ---- part 3: the flanking pilgrim stalls ----

// marigold & incense flower stand: a wooden bench piled with garland mounds, a draped garland strand, crimson
// rose baskets and a brass incense holder whose ember tips glow after dark (glow mesh)
const stallFlower = (S, G, f, seed) => {
  f.box(S, 0, 0.76, -0.35, 1.8, 0.05, 0.75, WOOD, SP_WOOD); // table top
  for (const sx of [-1, 1])
    for (const sz of [-1, 1]) f.box(S, sx * 1.66, 0.38, -0.35 + sz * 0.62, 0.05, 0.38, 0.05, WOOD_D, SP_WOOD);
  f.box(S, 0, 0.3, -0.35, 1.7, 0.03, 0.65, WOOD_D, SP_WOOD); // lower shelf
  for (const sx of [-1, 1]) f.box(S, sx * 1.75, 1.05, -1.05, 0.05, 1.05, 0.05, WOOD_D, SP_WOOD); // back posts
  f.box(S, 0, 1.5, -1.05, 1.8, 0.55, 0.02, SAFFRON, SP_CLOTH); // saffron backdrop cloth
  f.box(S, 0, 2.12, -1.05, 1.85, 0.05, 0.04, WOOD_D, SP_WOOD);
  for (let k = 0; k < 5; k++) {
    // marigold garland mounds piled on the table
    const lx = -1.4 + k * 0.7,
      col = k % 2 ? MARIGOLD : MARIGOLD_Y;
    f.blob(S, lx, 0.95, -0.35 + (hash(seed + k) - 0.5) * 0.3, 0.3, 0.17, 0.28, 7, 4, col);
    f.blob(S, lx + 0.15, 0.88, -0.1, 0.2, 0.12, 0.2, 6, 3, k % 2 ? MARIGOLD_Y : MARIGOLD_D);
  }
  for (let k = 0; k < 7; k++) {
    // a garland strand draped over the front edge
    const t = k / 6;
    f.blob(
      S,
      -1.5 + t * 3.0,
      1.02 - Math.sin(t * Math.PI) * 0.22,
      0.42,
      0.055,
      0.055,
      0.055,
      5,
      3,
      k % 2 ? MARIGOLD : MARIGOLD_Y,
    );
  }
  for (const sx of [-1, 1]) {
    // crimson rose baskets on the ground in front
    f.box(S, sx * 1.15, 0.14, 0.55, 0.3, 0.14, 0.24, BASKET, SP_WOOD);
    f.blob(S, sx * 1.15, 0.32, 0.55, 0.26, 0.12, 0.2, 6, 3, ROSE);
  }
  f.cyl(S, 0.55, 0.81, -0.3, 0.07, 0.09, 0.1, 8, BRASS, SP_BRASS); // brass incense holder
  for (let k = 0; k < 3; k++) {
    const lx = 0.5 + k * 0.05,
      lz = -0.32 + (k - 1) * 0.03;
    f.box(S, lx, 1.02, lz, 0.006, 0.11, 0.006, WOOD_D); // incense sticks
    const w = f.W(lx, 1.14, lz);
    blob(G, w[0], w[1], w[2], 0.014, 0.02, 0.014, 4, 3, EMBER, seed * 3.1 + k * 2.2); // ember tips
  }
};

// chai & momo stall: a corrugated tin awning on four thin iron poles, a painted wooden counter, steel kettle
// and urn silhouettes, small plastic stools and one warm bulb under the awning (glow mesh)
const stallChai = (S, G, f, seed, paint) => {
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) f.cyl(S, sx * 1.55, 0, sz * 0.75, 0.035, 0.03, 2.5, 6, IRON, SP_STEEL);
  const N = 6;
  for (let k = 0; k < N; k++) {
    // the corrugated tin awning, sloping down toward the lane, in alternating tin strips
    const x0 = -1.7 + (k * 3.4) / N,
      x1 = -1.7 + ((k + 1) * 3.4) / N;
    hexa(
      S,
      [
        f.W(x0, 2.5, -0.95),
        f.W(x1, 2.5, -0.95),
        f.W(x1, 2.28, 0.95),
        f.W(x0, 2.28, 0.95),
        f.W(x0, 2.55, -0.95),
        f.W(x1, 2.55, -0.95),
        f.W(x1, 2.33, 0.95),
        f.W(x0, 2.33, 0.95),
      ],
      k % 2 ? TIN_A : TIN_B,
      SP_TIN,
    );
  }
  f.box(S, 0, 0.5, 0.45, 1.5, 0.5, 0.32, paint, SP_PAINT); // painted counter
  f.box(S, 0, 1.03, 0.45, 1.58, 0.045, 0.38, WOOD_D, SP_WOOD); // countertop
  f.box(S, 0, 0.18, 0.45, 1.52, 0.03, 0.34, shadeCol(paint, 0.7), SP_PAINT); // kick board
  f.cyl(S, -0.55, 1.075, 0.45, 0.13, 0.15, 0.28, 8, STEEL_K, SP_STEEL); // steel kettle
  f.cyl(S, -0.55, 1.355, 0.45, 0.15, 0.05, 0.06, 8, STEEL_K, SP_STEEL);
  f.box(S, -0.55, 1.44, 0.45, 0.03, 0.03, 0.03, DARK, SP_STEEL); // lid knob
  f.box(S, -0.32, 1.25, 0.45, 0.14, 0.025, 0.025, STEEL_K, SP_STEEL); // spout
  f.cyl(S, 0.55, 1.075, 0.45, 0.19, 0.19, 0.3, 8, STEEL_K, SP_STEEL); // steel urn / momo steamer
  f.cyl(S, 0.55, 1.375, 0.45, 0.2, 0.12, 0.07, 8, STEEL_K, SP_STEEL);
  for (let k = 0; k < 3; k++) f.cyl(S, 0.95, 1.075 + k * 0.035, 0.5, 0.09, 0.09, 0.025, 6, CREAM); // momo plates
  f.box(S, 0, 0.9, -0.7, 1.4, 0.04, 0.25, WOOD_D, SP_WOOD); // back shelf
  for (const sx of [-0.8, 0.8]) f.box(S, sx, 0.45, -0.7, 0.04, 0.45, 0.2, WOOD_D, SP_WOOD);
  f.cyl(S, -0.5, 0.94, -0.7, 0.12, 0.12, 0.18, 7, STEEL_K, SP_STEEL);
  f.cyl(S, 0.3, 0.94, -0.7, 0.1, 0.1, 0.14, 7, STEEL_K, SP_STEEL);
  for (let k = 0; k < 3; k++) {
    // small plastic stools in front of the counter
    const lx = -0.9 + k * 0.9,
      col = k % 2 ? PLASTIC_B : PLASTIC_R;
    f.box(S, lx, 0.44, 0.95, 0.15, 0.025, 0.15, col, SP_PLASTIC);
    for (const sx of [-1, 1])
      for (const sz of [-1, 1]) f.box(S, lx + sx * 0.11, 0.21, 0.95 + sz * 0.11, 0.018, 0.21, 0.018, col, SP_PLASTIC);
  }
  const w = f.W(0, 2.2, 0.1); // one warm bulb under the awning
  box(S, w[0], w[1] + 0.12, w[2], 0.008, 0.14, 0.008, 0, DARK);
  blob(G, w[0], w[1] - 0.08, w[2], 0.07, 0.09, 0.07, 6, 4, BULB, seed * 2.3);
};

// Buddhist beads, book & thangka stall: a striped saffron/maroon/cream cloth canopy with a valance, hanging
// crimson/gold thangka banners, stacked books and dangling bead strands
const stallBeads = (S, G, f, seed) => {
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) f.box(S, sx * 1.7, 1.2, sz * 0.8, 0.05, 1.2, 0.05, WOOD_D, SP_WOOD);
  const COLS = [SAFFRON, MAROON, CREAM],
    N = 6;
  for (let k = 0; k < N; k++) {
    // the striped cloth canopy, sloping down toward the lane
    const x0 = -1.8 + (k * 3.6) / N,
      x1 = -1.8 + ((k + 1) * 3.6) / N;
    hexa(
      S,
      [
        f.W(x0, 2.3, -0.9),
        f.W(x1, 2.3, -0.9),
        f.W(x1, 2.12, 0.9),
        f.W(x0, 2.12, 0.9),
        f.W(x0, 2.36, -0.9),
        f.W(x1, 2.36, -0.9),
        f.W(x1, 2.18, 0.9),
        f.W(x0, 2.18, 0.9),
      ],
      COLS[k % 3],
      SP_CLOTH,
    );
    // the front valance strip, striped to match
    hexa(
      S,
      [
        f.W(x0, 1.92, 0.9),
        f.W(x1, 1.92, 0.9),
        f.W(x1, 1.92, 0.94),
        f.W(x0, 1.92, 0.94),
        f.W(x0, 2.12, 0.9),
        f.W(x1, 2.12, 0.9),
        f.W(x1, 2.12, 0.94),
        f.W(x0, 2.12, 0.94),
      ],
      COLS[k % 3],
      SP_CLOTH,
    );
  }
  f.box(S, 0, 0.78, 0.1, 1.6, 0.05, 0.6, WOOD, SP_WOOD); // display table
  for (const sx of [-1, 1])
    for (const sz of [-1, 1]) f.box(S, sx * 1.45, 0.38, 0.1 + sz * 0.5, 0.045, 0.38, 0.045, WOOD_D, SP_WOOD);
  f.box(S, 0, 0.5, 0.68, 1.6, 0.28, 0.02, MAROON, SP_CLOTH); // maroon drape
  for (let k = 0; k < 3; k++) {
    // hanging thangka banners on the back frame
    const lx = -1.1 + k * 1.1;
    f.box(S, lx, 1.55, -0.78, 0.32, 0.45, 0.015, k % 2 ? THANGKA_R : GOLD, SP_CLOTH);
    f.box(S, lx, 1.55, -0.76, 0.24, 0.36, 0.012, k % 2 ? GOLD : THANGKA_R, SP_CLOTH);
    f.box(S, lx, 2.06, -0.78, 0.36, 0.03, 0.02, WOOD_D, SP_WOOD); // hanging rod
  }
  for (let k = 0; k < 8; k++) {
    // stacked books on the table, two piles
    const pile = k % 2,
      level = Math.floor(k / 2);
    f.box(
      S,
      (pile ? 0.55 : -0.55) + (hash(seed + k * 3.1) - 0.5) * 0.1,
      0.855 + level * 0.055,
      0.1 + (hash(seed + k * 7.7) - 0.5) * 0.15,
      0.16,
      0.025,
      0.11,
      BOOK_COLS[k % 5],
    );
  }
  for (let k = 0; k < 4; k++) {
    // bead strands dangling from the canopy front edge
    const lx = -1.35 + k * 0.9;
    for (let m = 0; m < 5; m++)
      f.box(S, lx, 2.02 - m * 0.07, 0.92, 0.028, 0.028, 0.028, [ROSE, SAFFRON, CREAM, TURQUOISE][m % 4]);
  }
};

// ---- part 4: the painted overhead archway sign near x = 930 ----

// two cream posts with maroon bands carry a maroon beam (bottom y = 5.6, well over the auto-rickshaw); both
// faces carry a deep-maroon board with gold trim, and the WO-045 bilingual CanvasTexture sign planes
// (buildArchwaySigns below) carry the crisp "महाबोधि मंदिर / MAHABODHI TEMPLE · UNESCO" lettering, readable
// by pilgrims walking west toward the glowing spire
const archway = (b, x, y0) => {
  const zN = ARCH_ZN,
    zS = ARCH_ZS,
    topY = y0 + 5.55;
  for (const zc of [zN, zS]) {
    box(b, x, y0 + 0.14, zc, 0.3, 0.14, 0.3, 0, SLAB_SIDE); // plinth
    box(b, x, y0 + 0.28 + (topY - y0 - 0.28) / 2, zc, 0.17, (topY - y0 - 0.28) / 2, 0.17, 0, CREAM_PAINT, SP_PAINT);
    box(b, x, y0 + 1.3, zc, 0.19, 0.12, 0.19, 0, MAROON, SP_PAINT);
    box(b, x, y0 + 4.4, zc, 0.19, 0.12, 0.19, 0, MAROON, SP_PAINT);
    box(b, x, topY + 0.06, zc, 0.22, 0.06, 0.22, 0, GOLD, SP_BRASS); // cap
  }
  const zc = (zN + zS) / 2,
    half = (zS - zN) / 2 + 0.25;
  box(b, x, topY + 0.45, zc, 0.15, 0.45, half, 0, MAROON, SP_PAINT); // beam
  box(b, x, topY + 0.03, zc, 0.17, 0.05, half, 0, CREAM_PAINT, SP_PAINT); // lower trim
  box(b, x, topY + 0.92, zc, 0.17, 0.05, half, 0, CREAM_PAINT, SP_PAINT); // upper trim
  for (const s of [-1, 1]) {
    const xf = x + s * 0.17;
    box(b, xf, topY + 0.45, zc, 0.025, 0.34, half - 0.35, 0, BOARD, SP_PAINT); // sign board backing
    box(b, xf + s * 0.01, topY + 0.75, zc, 0.02, 0.03, half - 0.35, 0, GOLD, SP_BRASS);
    box(b, xf + s * 0.01, topY + 0.15, zc, 0.02, 0.03, half - 0.35, 0, GOLD, SP_BRASS);
  }
};

// ---- WO-045 (Tier 4C): the crisp bilingual archway signage ----

// One shared 1024 x 128 CanvasTexture painted once at init: a deep maroon field with a subtle aged border
// mottle, a crisp double gold frame inset, the Devanagari "महाबोधि मंदिर" in warm gold-cream over the Latin
// "MAHABODHI TEMPLE · UNESCO" in crisp cream. Three.js r170 decodes SRGBColorSpace on the GPU, so the shader
// receives linear colour with no manual pow(). Browser-only (document.createElement), like the rest of page.js.
const archwaySignTexture = () => {
  const cv = document.createElement('canvas');
  cv.width = 1024;
  cv.height = 128;
  const c = cv.getContext('2d');
  c.fillStyle = '#4a1418'; // the deep maroon field
  c.fillRect(0, 0, 1024, 128);
  // the subtle aged border: a soft dark vignette top and bottom plus deterministic faint age spots
  const vig = c.createLinearGradient(0, 0, 0, 128);
  vig.addColorStop(0, 'rgba(0,0,0,0.30)');
  vig.addColorStop(0.2, 'rgba(0,0,0,0)');
  vig.addColorStop(0.8, 'rgba(0,0,0,0)');
  vig.addColorStop(1, 'rgba(0,0,0,0.30)');
  c.fillStyle = vig;
  c.fillRect(0, 0, 1024, 128);
  for (let i = 0; i < 90; i++) {
    c.fillStyle = `rgba(22,7,9,${(0.05 + hash(i * 7.7) * 0.08).toFixed(3)})`;
    c.beginPath();
    c.arc(hash(i * 3.7) * 1024, hash(i * 9.1 + 4) * 128, 2 + hash(i * 5.3) * 9, 0, Math.PI * 2);
    c.fill();
  }
  // the crisp double gold frame inset
  c.strokeStyle = '#d4a93c';
  c.lineWidth = 5;
  c.strokeRect(8, 8, 1024 - 16, 128 - 16);
  c.lineWidth = 2;
  c.strokeRect(17, 17, 1024 - 34, 128 - 34);
  // the top line: Devanagari in warm gold-cream (the WO-044 boot font stack)
  c.fillStyle = '#f0dfb0';
  c.font = 'bold 44px "Noto Sans Devanagari", "Nirmala UI", sans-serif';
  c.textAlign = 'center';
  c.textBaseline = 'middle';
  c.fillText('महाबोधि मंदिर', 512, 45);
  // the bottom line: crisp cream Latin with clean letter spacing
  c.fillStyle = '#f5eeda';
  c.font = '600 32px Georgia, serif';
  c.letterSpacing = '4px'; // harmless no-op on canvas implementations without the property
  c.fillText('MAHABODHI TEMPLE  ·  UNESCO', 512, 93);
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
};

// the sign planes are ordinary transformed meshes (unlike the baked world-space corridor geometry), so the
// vertex shader works through modelMatrix; the fragment shader samples the shared texture at TOP LEVEL (the
// Windows ANGLE rule: no texture2D inside any branch or loop), lights it with the engine's own lit() model and
// adds a gentle warm dusk backlit wash so the lettering stays readable at midday 16.5 and dusk 19.3 alike
const SIGN_VS = `
varying vec2 vUv;
varying vec3 vP, vN;
void main() {
  vUv = uv;
  vec4 w = modelMatrix * vec4(position, 1.);
  vP = w.xyz;
  vN = normalize(mat3(modelMatrix) * normal);
  gl_Position = projectionMatrix * viewMatrix * w;
}
`;

const SIGN_FS = `
uniform sampler2D uSign;
varying vec2 vUv;
varying vec3 vP, vN;
void main() {
  vec3 col = texture2D(uSign, vUv).rgb;
  vec3 N = normalize(vN);
  N *= dot(N, uCam - vP) < 0. ? -1. : 1.;
  vec3 o = lit(col, N, vP, 0.52, 0.05, 0.04, 0.92);
  o += col * uNight * 0.65; // the warm dusk backlit wash: the sign stays legible after dark
  gl_FragColor = vec4(max(o, vec3(0.0)), 1.0);
}
`;

// Two planes on the archway beam faces, sharing one geometry, one material and the one shared CanvasTexture.
// East face (x + 0.21) turns +PI/2 to face +X and reads left-to-right for pilgrims walking west toward the
// temple; west face (x - 0.21) turns -PI/2 to face -X and reads left-to-right for pilgrims exiting east. Both
// join meshes[] so updateMahabodhiCorridor culls them together with the rest of the corridor.
function buildArchwaySigns() {
  const half = (ARCH_ZS - ARCH_ZN) / 2 + 0.25, // the same half-span the archway beam uses
    geo = new THREE.PlaneGeometry(half * 2 - 0.7, 0.68),
    material = mat(SIGN_VS, COMMON + SIGN_FS, { uSign: { value: archwaySignTexture() } }),
    y = WALK.y + 5.55 + 0.45,
    z = (ARCH_ZN + ARCH_ZS) / 2;
  for (const s of [1, -1]) {
    const m = new THREE.Mesh(geo, material);
    m.name = s > 0 ? 'archway sign east' : 'archway sign west';
    m.position.set(ARCH_X + s * 0.21, y, z);
    m.rotation.y = (s * Math.PI) / 2;
    scene.add(m);
    meshes.push(m);
  }
}

// ---- part 5: parked electric rickshaws & motorbikes on the outer apron ----

// one cute Bihar e-rickshaw, local +X forward, parked at y0 on the walkway apron: boxy painted body, canopy
// roof on four thin posts, windshield, maroon seat, rear cargo bed and three wheels (axles along local Z)
const erickshaw = (S, x, z, yaw, bodyHex) => {
  const f = frame(x, z, yaw),
    y0 = WALK.y,
    bodyCol = hexCol(bodyHex),
    [axx, axz] = f.D(0, 1);
  f.box(S, 0, y0 + 0.5, 0, 1.2, 0.3, 0.6, bodyCol, SP_PAINT); // chassis
  f.box(S, -0.35, y0 + 1.1, 0, 0.7, 0.4, 0.56, bodyCol, SP_PAINT); // cabin
  f.box(S, 0.38, y0 + 1.25, 0, 0.03, 0.32, 0.52, DARK, SP_STEEL); // windshield frame
  f.box(S, 0.4, y0 + 1.25, 0, 0.015, 0.27, 0.46, GLASS, SP_GLASS);
  f.box(S, -0.3, y0 + 1.8, 0, 1.0, 0.05, 0.64, ROOF_D); // canopy roof
  for (const sx of [-1, 1])
    for (const sz of [-1, 1]) f.box(S, -0.3 + sx * 0.9, y0 + 1.5, sz * 0.58, 0.025, 0.3, 0.025, DARK, SP_STEEL);
  f.box(S, -0.5, y0 + 0.88, 0, 0.45, 0.07, 0.48, SEAT_R); // seat
  f.box(S, -0.92, y0 + 1.12, 0, 0.05, 0.22, 0.48, SEAT_R); // backrest
  f.box(S, 0.95, y0 + 0.55, 0, 0.28, 0.22, 0.48, bodyCol, SP_PAINT); // nose
  f.box(S, 1.2, y0 + 0.7, 0, 0.03, 0.07, 0.1, CREAM, SP_GLASS); // headlight
  f.box(S, 0.55, y0 + 1.0, 0, 0.025, 0.025, 0.42, DARK, SP_STEEL); // handlebar
  f.box(S, -1.15, y0 + 0.72, 0, 0.3, 0.12, 0.52, shadeCol(bodyCol, 0.75), SP_PAINT); // cargo bed
  for (const [lx, lz] of [
    [0.9, 0],
    [-0.8, 0.48],
    [-0.8, -0.48],
  ]) {
    const w = f.W(lx, y0 + 0.26, lz);
    disc(S, w[0], w[1], w[2], 0.26, 0.055, axx, axz, 8, TIRE, SP_MATTE, RIM);
  }
};

// one parked motorbike, local +X forward: two wheels, painted body and tank, seat, forks, handlebar, headlight
const bike = (S, x, z, yaw, colHex) => {
  const f = frame(x, z, yaw),
    y0 = WALK.y,
    col = hexCol(colHex),
    [axx, axz] = f.D(0, 1);
  for (const lx of [-0.62, 0.62]) {
    const w = f.W(lx, y0 + 0.3, 0);
    disc(S, w[0], w[1], w[2], 0.3, 0.045, axx, axz, 8, TIRE, SP_MATTE, RIM);
  }
  f.box(S, 0, y0 + 0.52, 0, 0.34, 0.1, 0.12, col, SP_PAINT);
  f.box(S, 0.14, y0 + 0.68, 0, 0.17, 0.09, 0.11, col, SP_PAINT);
  f.box(S, -0.28, y0 + 0.7, 0, 0.24, 0.045, 0.1, DARK);
  f.box(S, 0.5, y0 + 0.9, 0, 0.025, 0.025, 0.28, DARK, SP_STEEL);
  for (const sz of [-1, 1]) f.box(S, 0.56, y0 + 0.6, sz * 0.07, 0.025, 0.3, 0.018, STEEL_COL, SP_STEEL);
  f.box(S, 0.56, y0 + 0.82, 0, 0.03, 0.05, 0.07, CREAM, SP_GLASS);
  f.box(S, -0.1, y0 + 0.34, 0.12, 0.2, 0.02, 0.02, DARK, SP_STEEL);
};

// ---- part 6: low carved sandstone bollards & potted marigold planters ----

const bollard = (S, x, z) => {
  const y0 = WALK.y;
  box(S, x, y0 + 0.05, z, 0.16, 0.05, 0.16, 0, CARVE);
  box(S, x, y0 + 0.27, z, 0.105, 0.17, 0.105, 0, SANDSTONE);
  box(S, x, y0 + 0.36, z, 0.12, 0.045, 0.12, 0, CARVE); // carved band
  box(S, x, y0 + 0.5, z, 0.14, 0.05, 0.14, 0, SANDSTONE); // cap
};

const planter = (S, x, z, seed) => {
  const y0 = WALK.y;
  cylY(S, x, y0, z, 0.24, 0.31, 0.4, 8, POT);
  cylY(S, x, y0 + 0.4, z, 0.33, 0.33, 0.06, 8, POT_D);
  cylY(S, x, y0 + 0.44, z, 0.27, 0.27, 0.02, 8, SOIL);
  blob(S, x, y0 + 0.6, z, 0.3, 0.17, 0.3, 7, 4, LEAF);
  for (let k = 0; k < 6; k++) {
    const a = hash(seed + k * 2.3) * Math.PI * 2,
      r = 0.08 + hash(seed + k * 5.1) * 0.16;
    blob(
      S,
      x + Math.cos(a) * r,
      y0 + 0.72 + hash(seed + k * 7.7) * 0.06,
      z + Math.sin(a) * r,
      0.06,
      0.05,
      0.06,
      5,
      3,
      k % 2 ? MARIGOLD : MARIGOLD_Y,
    );
  }
};

// ---- part 7: the overhead warm lantern & marigold festoon strings ----

// one fluttering marigold garland strip (torchon) hanging from a rope point q: 2 columns x 4 rows in the rope
// plane (width along z), the top row pinned (aPin 0) and the hem free (aPin 1), fluttering along x — written
// vertex by vertex like the prayer-flag pennants, into the flutter builder
const garland = (F, q, phase, k) => {
  const HW = 0.07,
    ROWS = [
      [0, 0],
      [-0.12, 0.34],
      [-0.24, 0.67],
      [-0.36, 1],
    ],
    cols = ROWS.map(([dy, pn]) => [
      [q[0], q[1] + dy, q[2] - HW, pn],
      [q[0], q[1] + dy, q[2] + HW, pn],
    ]);
  for (let r = 0; r < 3; r++) {
    const [a, b2, c2, d2] = [cols[r][0], cols[r][1], cols[r + 1][1], cols[r + 1][0]],
      col = (r + k) % 2 ? MARIGOLD : MARIGOLD_Y;
    for (const v of [a, b2, c2, a, c2, d2]) F.vert(v[0], v[1], v[2], 1, 0, 0, col, SP_CLOTH, v[3], phase, [1, 0, 0]);
  }
};

// one complete festoon string across the corridor at x = sx: two iron poles, the sagging rope, twelve hanging
// amber bulbs / paper lanterns (glow mesh) and six fluttering marigold garland strips (flutter mesh)
const festoon = (S, G, F, sx, si) => {
  const sag = 0.55;
  for (const zc of [STRING_Z0, STRING_Z1]) {
    cylY(S, sx, 0, zc, 0.05, 0.038, 6.3, 6, IRON, SP_STEEL);
    box(S, sx, 6.34, zc, 0.06, 0.05, 0.06, 0, BRASS, SP_BRASS); // finial
  }
  const A = [sx, STRING_Y, STRING_Z0],
    B = [sx, STRING_Y, STRING_Z1];
  rope(S, A, B, sag, 8, 0.018, ROPE_COL);
  const at = (t) => [sx, STRING_Y - sag * 4 * t * (1 - t), STRING_Z0 + (STRING_Z1 - STRING_Z0) * t];
  for (let i = 0; i < 12; i++) {
    const q = at((i + 0.5) / 12),
      phase = si * 7.1 + i * 1.73;
    box(S, q[0], q[1] - 0.09, q[2], 0.007, 0.09, 0.007, 0, DARK); // drop cord
    if (i % 2 === 0) blob(G, q[0], q[1] - 0.24, q[2], 0.085, 0.1, 0.085, 6, 4, BULB, phase);
    else {
      blob(G, q[0], q[1] - 0.3, q[2], 0.15, 0.18, 0.15, 8, 5, i % 4 === 1 ? LANTERN_A : LANTERN_B, phase);
      box(S, q[0], q[1] - 0.13, q[2], 0.05, 0.025, 0.05, 0, MAROON); // lantern top cap
    }
  }
  for (let k = 0; k < 6; k++) {
    const q = at((k + 0.5) / 6);
    garland(F, [q[0], q[1] - 0.04, q[2]], si * 3.3 + k * 2.1, k);
  }
};

// ---- the whole corridor, baked once into three builders ----

function buildGeometry() {
  const S = builder(),
    G = builder(),
    F = builder();
  pavers(S);
  bridgeRamp(S); // WO-048: the stepped sandstone bridge ramp down from the East Gate outer landing
  for (const [x, z, yaw, pair] of BARRICADES)
    barricade(S, x, z, yaw, WALK.y, pair === 0 ? YELLOW : BLUE, pair === 0 ? DARK : WHITE);
  const STALL_FNS = [stallFlower, stallChai, stallBeads];
  for (let i = 0; i < STALL_X.length; i++) {
    const x = STALL_X[i];
    STALL_FNS[i % 3](S, G, frame(x, NORTH_Z, 0), i * 13.7 + 1, CHAI_COLS[i % 3]);
    STALL_FNS[(i + 1) % 3](S, G, frame(x, SOUTH_Z, Math.PI), i * 13.7 + 2, CHAI_COLS[(i + 1) % 3]);
  }
  archway(S, ARCH_X, WALK.y);
  for (const [x, z, yaw, col] of ERICKSHAWS) erickshaw(S, x, z, yaw, col);
  for (const [x, z, yaw, col] of BIKES) bike(S, x, z, yaw, col);
  for (let i = 0; i < STRING_X.length; i++) festoon(S, G, F, STRING_X[i], i);
  for (const x of BOLLARD_X) for (const z of BOLLARD_Z) bollard(S, x, z);
  for (let i = 0; i < PLANTERS.length; i++) planter(S, PLANTERS[i][0], PLANTERS[i][1], i * 9.3 + 1);
  return { S, G, F };
}

// ---- init & update (the mods.* pattern: wired in page.js as mahabodhiCorridor { init, update }) ----

// WO-045: the static sun-shadow caster shaders. The corridor geometry is baked in world space and its meshes
// stand at the origin (identity model matrix), so the shadow map's own viewProjection transforms the raw
// position directly; the depth fragment shader just fills colour (the depth buffer does the work) — the same
// pattern as the engine's own DEPTH material. No texture2D, no derivatives, no branches.
const SHADOW_VS = 'void main(){gl_Position=projectionMatrix*viewMatrix*vec4(position,1.);}',
  DEPTH_FS = 'void main(){gl_FragColor=vec4(1.);}';

const meshes = [];
let built = false;

export function initMahabodhiCorridor() {
  if (built) return;
  built = true;
  const { S, G, F } = buildGeometry();
  const mk = (b, material, name, attrs) => {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(b.p, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(b.n, 3));
    for (const [an, arr, sz] of attrs) g.setAttribute(an, new THREE.Float32BufferAttribute(arr, sz));
    g.computeBoundingSphere();
    const m = new THREE.Mesh(g, material);
    m.name = name;
    m.matrixAutoUpdate = false;
    scene.add(m);
    meshes.push(m);
    return m;
  };
  const corridor = mk(S, staticMaterial(), 'mahabodhi corridor', [
    ['aCol', S.c, 3],
    ['aSpec', S.s, 2],
  ]);
  mk(G, glowMaterial(), 'corridor lanterns', [
    ['aCol', G.c, 3],
    ['aPhase', G.ph, 1],
  ]);
  mk(F, flutterMaterial(), 'corridor festoons', [
    ['aCol', F.c, 3],
    ['aPin', F.pin, 1],
    ['aPhase', F.ph, 1],
    ['aDir', F.dr, 3],
  ]);
  // WO-045: one static shadow caster sharing the corridor geometry, so the stalls, archway and street
  // furniture drop real sun shadows onto the walkway. Added once and the static map dirtied once; the
  // lanterns and festoons deliberately stay out of shadowScene (glowing bulbs cast no sun shadow).
  const caster = new THREE.Mesh(corridor.geometry, mat(SHADOW_VS, DEPTH_FS, {}, { side: 2 }));
  caster.name = 'mahabodhi corridor shadow';
  caster.matrixAutoUpdate = false;
  shadowScene.add(caster);
  shadowsDirty();
  buildArchwaySigns(); // WO-045: the bilingual CanvasTexture sign planes on both archway faces
}

// Advances the one shared clock softly (the lantern warmth and the garland flutter) and hides all three meshes
// once the eye is beyond CULL metres from the corridor midpoint [898, 233].
export function updateMahabodhiCorridor(dt, eye) {
  clock.uTime.value += dt || 0;
  if (!eye || !meshes.length) return;
  const vis = Math.hypot(eye.x - CULL_AT[0], eye.z - CULL_AT[1]) < CULL;
  for (const m of meshes) m.visible = vis;
}
