// WO-031 (Tier 3A Wave 1): the living street level of Bodh Gaya — Tibetan prayer-flag strings (lungta) fluttering
// in one shared wind uniform at the curated sacred spots, and the blue/charcoal Sintex rooftop water tanks on the
// town's flat roofs. Two parts, one file:
//
//   1. Prayer flags. Thirteen strings between pairs of thin bamboo poles at the sacred spots in STRINGS below
//   (scene coords: x = east, z = -north). Each string carries a thin dark rope on a parabolic catenary and 14-22
//   cloth pennants (0.38 x 0.44 m) in the five authentic lungta colours, cycling blue, white, red, green, yellow
//   along the span. Every pennant vertex carries aCol (rgb), aPin (0 pinned at the rope, 1 free at the hem) and
//   aPhase (phase along the span + a per-pennant seed); the vertex shader flutters the free bottom edge only,
//   driven by one shared uTime uniform that updatePrayerFlags(dt, eye) advances. All thirteen strings are baked
//   into ONE merged BufferGeometry (~2,200 tris), one double-sided mat() material built on COMMON + lit() (the
//   scene holds no THREE.Light), one draw call, never added to shadowScene. moving() marks the material so the
//   temporal antialiasing forgets the fluttering cloth quickly and leaves no trails. Zero texture2D/dFdx/dFdy in
//   any branch or loop, so the Windows Direct3D shader gate stays clean. WO-073: the pennants gained real
//   directional backlit translucency (the low sun shining through the thin cotton, muted in cast shadow and
//   after dark); an aCloth vertex attribute (1 pennant, 0 rope/pole) keeps the ropes and poles opaque. The
//   whole group hides once the eye is beyond 1800 m from the Mahabodhi.
//
//   2. Sintex tanks. hooks.cell reads the ordinary buildings of each arriving cell through boxes(cell, D)
//   (js/props.js) — the same pattern as js/extras/bodhgaya/poles.js — and stands 1-2 ribbed cylindrical tanks
//   (r 0.55 m, h 1.15 m, with lid and filler knob) plus occasional slender grey rebar rods on flat-roofed town
//   buildings (kinds 0-3, h 3.2..16 m — all single flat-topped boxes below the 36 m TOWER shaping threshold in
//   js/massing.js, so the roof top is exactly base + H), within 1400 m of the Mahabodhi and strictly outside
//   cleared(x, -z). One merged BufferGeometry per cell with a vertex-colour attribute, disposed on hooks.drop,
//   hidden past 950 m from the eye, capped at 90 tanks per cell.
//
// Coordinate verification (WO-031): every string was checked against the landmark geometry in page.js (b.at maps
// landmark [east, north] to scene [x, -north]; box(x, y, z, l, h, w) takes y as the base). Ten strings sit clear.
// Three ticket coordinates would have buried flags inside solid geometry and were moved the minimum distance to
// clear it, keeping the ticket's intent (overhead strings at the sacred spot):
//   - Tergar south string: z = -530 -> -524. The monastery's monk wing (page.js: box(0, 0, 20, 46, 7.5, 12) plus
//     its crimson band and cap) occupies local z 13.6..26.4 = scene z -538.9..-526.1 and stands 9.5 m tall, so a
//     6.5 m string at z = -530 would pass through it. z = -524 (local +28.5) clears the wing by 2.1 m and stays
//     on the courtyard slab (local z <= +41).
//   - Sujata Stupa strings: z = 14 -> -5 and z = 44 -> 63. The stupa dome (page.js loft: base radius 32 m at
//     y = 0.06, radius 27.5 m at y = 5.5) is centred on scene z = 29.2; the ticket's z = 14/44 lie only ~15 m
//     from the centre, inside the dome, which stands ~10.9 m tall there. The strings now flank the dome's true
//     base edge at 33.8-34.2 m from the centre (dome base 32 m, apron edge 40 m), poles off the apron on open
//     ground, still inside the cleared plot (scene z -12..71).
// The Mahabodhi east-gate poles (x = 862) stand 2 m outside the cleared plot on the approach; their clearance
// from auto-generated town buildings is for the visual review gate (tools/check.mjs --at), as with every new
// placement (AGENTS.md).
import * as THREE from 'three';
import { mat, moving, scene } from '../../engine.js';
import { COMMON } from '../../glsl.js';
import { hooks } from '../../hooks.js';
import { boxes } from '../../props.js';
import { cleared } from './ground.js';

// the Mahabodhi Temple in scene [x, z] (map point [788, -233]; z is minus north)
const TEMPLE = [788, 233],
  FLAG_CULL = 1800, // the whole flag group hides once the eye is beyond this from the Mahabodhi
  TANK_REACH = 1400, // tanks only on roofs within this of the Mahabodhi
  TANK_CULL = 950, // a cell's tank mesh hides once it lies beyond this from the eye
  TANK_MAX = 90; // tank cap per cell, so mobile and desktop stay fast

// hex -> linear rgb, the same convention as the street-mode paint uniform (new THREE.Color(hex))
const hexCol = (hex) => {
  const c = new THREE.Color(hex);
  return [c.r, c.g, c.b];
};

// the five authentic lungta colours in their traditional order, cycling along every string
const FLAG_COLS = [0x2856a8, 0xece9e2, 0xc2352c, 0x2e8540, 0xe5b82e].map(hexCol),
  ROPE_COL = hexCol(0x2b2620),
  POLE_COL = hexCol(0x7a6a50),
  TANK_BLUE = hexCol(0x1b5fa8),
  TANK_CHAR = hexCol(0x26292e),
  REBAR_COL = hexCol(0x8a8d91),
  KNOB_COL = hexCol(0x33363b);

// deterministic 0..1 hash: the same string or cell always grows the same flags and tanks
const hash = (n) => {
  const s = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return s - Math.floor(s);
};

// ---- pure geometry: the pennant anchor points along one string ----

// a, b: [x, y, z] rope ends (the pole tops); count: pennants; sag: metres the rope drops at mid-span (the same
// parabolic catenary as the wires in poles.js). Returns count points { x, y, z, t } — each pennant's top-edge
// centre on the rope, t running 0..1 along the span. Pure and deterministic: same input, same output.
export function flagPoints(a, b, count, sag) {
  const pts = [];
  for (let i = 0; i < count; i++) {
    const t = (i + 0.5) / count;
    pts.push({
      x: a[0] + (b[0] - a[0]) * t,
      y: a[1] + (b[1] - a[1]) * t - sag * 4 * t * (1 - t),
      z: a[2] + (b[2] - a[2]) * t,
      t,
    });
  }
  return pts;
}

// the curated sacred spots: [ax, az, bx, bz, y] — pole foot points in scene [x, z] and the rope height in metres.
// See the header for the three coordinates adjusted clear of solid landmark geometry.
const STRINGS = [
  [862, 224, 862, 241, 6.2], // Mahabodhi east gate approach, high overhead of Drive and Walk
  [760, 172, 815, 172, 5.8], // Mahabodhi north outside walkway (clear of the stepped terrace)
  [760, 294, 815, 294, 5.8], // Mahabodhi south outside walkway
  [-158, 813, -158, 834, 6.0], // Great Buddha east plaza approach, clear of the statue face
  [-96, -575, -48, -575, 6.5], // Tergar Monastery courtyard, north string
  [-96, -524, -48, -524, 6.5], // Tergar Monastery courtyard, south string (was z = -530: inside the monk wing)
  [352, 54, 402, 54, 6.0], // Shechen Tibetan Temple, north string
  [352, 92, 402, 92, 6.0], // Shechen Tibetan Temple, south string
  [-105, 696, -69, 696, 5.5], // Karma Temple north side
  [-150, 625, -112, 625, 5.8], // Mongolian Temple north side
  [68, 623, 94, 623, 5.6], // Bhutanese Temple north side
  [1980, -5, 2030, -5, 5.5], // Sujata Stupa base edge, north (was z = 14: inside the dome)
  [1980, 63, 2030, 63, 5.5], // Sujata Stupa base edge, south (was z = 44: inside the dome)
];

// ---- shaders: geometry is baked in world space and every mesh stands at the origin ----

// One vertex shader serves the flags, the ropes and the poles. The wind is two out-of-step sines felt only by
// the free bottom edge (aPin 0 at the rope, 1 at the hem); ropes and poles carry aPin 0 and a zero aDir, so they
// never move. No texture2D, no derivatives, no branches: the Windows Direct3D compiler stays fast.
const FLAG_VS = `
attribute vec3 aCol;
attribute float aPin;
attribute float aPhase;
attribute vec3 aDir;
attribute float aCloth;
uniform float uTime;
varying vec3 vP, vN, vCol;
varying float vCloth;
void main() {
  vec3 p = position;
  vec3 N = normal;
  float w = sin(uTime * 2.3 + aPhase) * 0.6 + sin(uTime * 3.9 + aPhase * 1.7) * 0.4;
  float free = aPin * aPin;
  p += aDir * (w * 0.14 * free);
  p.y += sin(uTime * 2.9 + aPhase * 1.3) * 0.045 * free;
  N = normalize(N + vec3(0., 1., 0.) * cos(uTime * 2.3 + aPhase) * 0.3 * free);
  vP = p;
  vN = N;
  vCol = aCol;
  vCloth = aCloth;
  gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.);
}
`;

// the cloth: lit() with the engine's own light model, the normal turned to the viewer (double-sided), plus
// WO-073 real backlit translucency in place of the old flat directionless glow — the low sun shines THROUGH
// the thin cotton: fwd when the sun stands directly behind the pennant (against a golden sky), backN on the
// grazing back face, both muted in cast shadow and under cloud (sunVis) and gone once the sun is down, in a
// slightly warmer tint so white/red/yellow cotton reads authentically translucent. Ropes and poles carry
// vCloth 0 and stay fully opaque. shadow() already sits in this shader through lit(), so the one extra call
// (the same shadow(vP, uSun) pattern tree.js uses for light through leaves) costs nothing to compile; no
// texture2D/dFdx/dFdy in any branch or loop, so the Windows Direct3D shader gate stays clean.
const FLAG_FS = `
varying vec3 vP, vN, vCol;
varying float vCloth;
void main() {
  vec3 N = normalize(vN);
  N *= dot(N, uCam - vP) < 0. ? -1. : 1.;
  vec3 a = vCol;
  vec3 o = lit(a, N, vP, 0.85, 0.0, 0.03, 0.9);
  vec3 V = normalize(uCam - vP);
  float fwd = pow(max(dot(-V, uSun), 0.0), 2.8);
  float backN = max(dot(-N, uSun), 0.0);
  float sunVis = (uSun.y > 0.0) ? shadow(vP, uSun) * cloudSh(vP.xz) : 0.0;
  o += a * vec3(1.12, 0.98, 0.82) * uSunCol * sunVis * (backN * 0.35 + fwd * 0.85) * 0.52 * vCloth;
  gl_FragColor = vec4(max(o, vec3(0.0)), 1.0);
}
`;

// the tanks: one vertex shader and one fragment shader serve every cell, coloured per vertex through aCol
const TANK_VS = `
attribute vec3 aCol;
varying vec3 vP, vN, vCol;
void main() {
  vP = position;
  vN = normal;
  vCol = aCol;
  gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.);
}
`;

// glossy moulded HDPE; the normal turns to the viewer so the double-sided material never lights a back face wrong
const TANK_FS = `
varying vec3 vP, vN, vCol;
void main() {
  vec3 N = normalize(vN);
  N *= dot(N, uCam - vP) < 0. ? -1. : 1.;
  vec3 o = lit(vCol, N, vP, 0.42, 0.0, 0.05, 0.92);
  gl_FragColor = vec4(max(o, vec3(0.0)), 1.0);
}
`;

// one shared wind clock for every pennant on every string; updatePrayerFlags(dt, eye) advances it
const wind = { uTime: { value: 0 } };

let flagMat = null,
  // double-sided cloth on COMMON + lit(); moving() so the TAA leaves no trails behind the fluttering pennants
  flagMaterial = () => (flagMat ??= moving(mat(FLAG_VS, COMMON + FLAG_FS, { uTime: wind.uTime }, { side: 2 })));

let tankMat = null,
  // one material serves every cell's tanks, as the engine's own landmark materials are shared
  tankMaterial = () => (tankMat ??= mat(TANK_VS, COMMON + TANK_FS, {}, { side: 2 }));

// ---- flat-shaded vertex soup, baked in world space, carrying the pennant attributes ----

const builder = () => {
  const p = [],
    n = [],
    c = [],
    pin = [],
    ph = [],
    dr = [],
    cl = [];
  // one vertex: position, normal, colour, pin (0 rope .. 1 hem), phase, flutter direction d, cloth (1 cloth
  // pennant, 0 rope/pole — WO-073: only the pennants take the backlit translucency in FLAG_FS)
  const vert = (x, y, z, nx, ny, nz, col, pn, phase, d, cloth = 0) => {
    p.push(x, y, z);
    n.push(nx, ny, nz);
    c.push(col[0], col[1], col[2]);
    pin.push(pn);
    ph.push(phase);
    dr.push(d[0], d[1], d[2]);
    cl.push(cloth);
  };
  // a flat face from 3 or 4 corners [x, y, z]; out is the direction it should look to — the winding and the
  // normal are flipped to match, so single-sided views always face outward
  const face = (pts, out, col, pn = 0, phase = 0, d = [0, 0, 0], cloth = 0) => {
    const [a, b, c2] = pts,
      ux = b[0] - a[0],
      uy = b[1] - a[1],
      uz = b[2] - a[2],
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
      for (const q of [seq[0], seq[i], seq[i + 1]]) vert(q[0], q[1], q[2], nx, ny, nz, col, pn, phase, d, cloth);
  };
  return { p, n, c, pin, ph, dr, cl, vert, face };
};

// ---- the flag strings ----

const FLAG_W = 0.38, // pennant width along the rope
  FLAG_H = 0.44, // pennant drop below the rope
  ROPE_R = 0.022, // rope tube half-width in metres
  ROPE_SEGS = 6, // rope segments per span
  POLE_R = 0.075; // bamboo pole radius at the foot

// one thin bamboo pole at (x, z), from the ground up to `top`
const pole = (b, x, z, top) => {
  const SEG = 6,
    ring = (y, r) => {
      const pts = [];
      for (let j = 0; j < SEG; j++) {
        const a = (j / SEG) * Math.PI * 2;
        pts.push([x + Math.cos(a) * r, y, z + Math.sin(a) * r]);
      }
      return pts;
    },
    lo = ring(0, POLE_R),
    hi = ring(top, POLE_R * 0.7);
  for (let j = 0; j < SEG; j++) {
    const j2 = (j + 1) % SEG,
      mx = (lo[j][0] + lo[j2][0]) * 0.5 - x,
      mz = (lo[j][2] + lo[j2][2]) * 0.5 - z;
    b.face([lo[j], lo[j2], hi[j2], hi[j]], [mx, 0, mz], POLE_COL);
  }
  for (let j = 0; j < SEG; j++) b.face([hi[j], hi[(j + 1) % SEG], [x, top, z]], [0, 1, 0], POLE_COL);
};

// the rope between two attach points [x, y, z]: a parabolic catenary with `sag` metres at mid-span, sampled as a
// thin four-sided tube so it reads from every angle (the same construction as the wires in poles.js)
const rope = (b, A, B, sag) => {
  const pts = [];
  for (let k = 0; k <= ROPE_SEGS; k++) {
    const u = k / ROPE_SEGS;
    pts.push([A[0] + (B[0] - A[0]) * u, A[1] + (B[1] - A[1]) * u - sag * 4 * u * (1 - u), A[2] + (B[2] - A[2]) * u]);
  }
  const rings = [];
  for (let k = 0; k <= ROPE_SEGS; k++) {
    const p0 = pts[Math.max(0, k - 1)],
      p1 = pts[Math.min(ROPE_SEGS, k + 1)];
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
      const ox = (sx * cs + (ux / ul) * sn) * ROPE_R,
        oy = ((uy / ul) * sn) * ROPE_R,
        oz = (sz * cs + (uz / ul) * sn) * ROPE_R;
      ring.push({ p: [pts[k][0] + ox, pts[k][1] + oy, pts[k][2] + oz], o: [ox, oy, oz] });
    }
    rings.push(ring);
  }
  for (let k = 0; k < ROPE_SEGS; k++)
    for (let j = 0; j < 4; j++) {
      const j2 = (j + 1) % 4,
        o = [
          rings[k][j].o[0] + rings[k][j2].o[0],
          rings[k][j].o[1] + rings[k][j2].o[1],
          rings[k][j].o[2] + rings[k][j2].o[2],
        ];
      b.face([rings[k][j].p, rings[k][j2].p, rings[k + 1][j2].p, rings[k + 1][j].p], o, ROPE_COL);
    }
};

// one cloth pennant hanging from the rope point q: 2 columns x 3 rows, the top row pinned to the rope (aPin 0),
// the bottom hem free (aPin 1); the flutter direction F is horizontal, perpendicular to the rope
const pennant = (b, q, ux, uz, F, col, phase) => {
  const hw = FLAG_W * 0.5,
    V = [];
  for (const [dy, pn] of [
    [0, 0],
    [-FLAG_H * 0.5, 0.5],
    [-FLAG_H, 1],
  ])
    for (const s of [-1, 1]) V.push([q.x + ux * hw * s, q.y + dy, q.z + uz * hw * s, pn]);
  // V: 0 top-left, 1 top-right, 2 mid-left, 3 mid-right, 4 hem-left, 5 hem-right; double-sided, so any winding
  const tri = (i, j, k) => {
    for (const m of [i, j, k]) {
      const v = V[m];
      b.vert(v[0], v[1], v[2], F[0], 0, F[2], col, v[3], phase, F, 1);
    }
  };
  tri(0, 1, 3);
  tri(0, 3, 2);
  tri(2, 3, 5);
  tri(2, 5, 4);
};

// one complete string: two bamboo poles, the sagging rope and its pennants, all baked into the shared builder
const string = (b, ax, az, bx, bz, y, si) => {
  const dx = bx - ax,
    dz = bz - az,
    len = Math.hypot(dx, dz);
  if (len < 1) return;
  const ux = dx / len,
    uz = dz / len, // along the rope
    F = [-uz, 0, ux], // the horizontal flutter direction
    A = [ax, y, az],
    B = [bx, y, bz],
    sag = Math.min(1.5, Math.max(0.35, len * 0.055)),
    count = Math.min(22, Math.max(14, Math.round(len / 1.2)));
  pole(b, ax, az, y + 0.3);
  pole(b, bx, bz, y + 0.3);
  rope(b, A, B, sag);
  const pts = flagPoints(A, B, count, sag);
  for (let i = 0; i < pts.length; i++)
    pennant(b, pts[i], ux, uz, F, FLAG_COLS[i % 5], pts[i].t * 4 + hash(i * 3.7 + si * 17.3) * 6.2832);
};

let flagMesh = null;

// all thirteen strings baked into one merged geometry, one draw call, standing at the origin
const buildFlags = () => {
  const b = builder();
  for (let i = 0; i < STRINGS.length; i++) {
    const [ax, az, bx, bz, y] = STRINGS[i];
    string(b, ax, az, bx, bz, y, i);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(b.p, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(b.n, 3));
  g.setAttribute('aCol', new THREE.Float32BufferAttribute(b.c, 3));
  g.setAttribute('aPin', new THREE.Float32BufferAttribute(b.pin, 1));
  g.setAttribute('aPhase', new THREE.Float32BufferAttribute(b.ph, 1));
  g.setAttribute('aDir', new THREE.Float32BufferAttribute(b.dr, 3));
  g.setAttribute('aCloth', new THREE.Float32BufferAttribute(b.cl, 1));
  g.computeBoundingSphere();
  flagMesh = new THREE.Mesh(g, flagMaterial());
  flagMesh.name = 'prayer flags';
  flagMesh.matrixAutoUpdate = false;
  scene.add(flagMesh);
};

// ---- the Sintex rooftop tanks ----

// one ribbed cylindrical tank (r 0.55 m, h 1.15 m) with a flared lid and a filler knob, on a roof at y0
const tank = (b, x, y0, z, col) => {
  const SEG = 8,
    R = 0.55,
    H = 1.15,
    ring = (y, r) => {
      const pts = [];
      for (let j = 0; j < SEG; j++) {
        const a = (j / SEG) * Math.PI * 2;
        pts.push([x + Math.cos(a) * r, y, z + Math.sin(a) * r]);
      }
      return pts;
    },
    // the alternating radii read as the moulded ribs of a Sintex tank
    rs = [ring(y0, R * 0.96), ring(y0 + H * 0.33, R * 1.045), ring(y0 + H * 0.66, R * 0.96), ring(y0 + H, R * 1.02)];
  for (let k = 0; k < rs.length - 1; k++)
    for (let j = 0; j < SEG; j++) {
      const j2 = (j + 1) % SEG,
        mx = (rs[k][j][0] + rs[k][j2][0]) * 0.5 - x,
        mz = (rs[k][j][2] + rs[k][j2][2]) * 0.5 - z;
      b.face([rs[k][j], rs[k][j2], rs[k + 1][j2], rs[k + 1][j]], [mx, 0, mz], col);
    }
  // the lid: a short flared band closing to a disc, then the small filler knob
  const lid = ring(y0 + H + 0.06, R * 1.1);
  for (let j = 0; j < SEG; j++) {
    const j2 = (j + 1) % SEG,
      mx = (rs[3][j][0] + rs[3][j2][0]) * 0.5 - x,
      mz = (rs[3][j][2] + rs[3][j2][2]) * 0.5 - z;
    b.face([rs[3][j], rs[3][j2], lid[j2], lid[j]], [mx, 0, mz], col);
    b.face([lid[j], lid[j2], [x, y0 + H + 0.06, z]], [0, 1, 0], col);
  }
  const kb = ring(y0 + H + 0.06, 0.09),
    kt = ring(y0 + H + 0.17, 0.09);
  for (let j = 0; j < SEG; j++) {
    const j2 = (j + 1) % SEG,
      mx = (kb[j][0] + kb[j2][0]) * 0.5 - x,
      mz = (kb[j][2] + kb[j2][2]) * 0.5 - z;
    b.face([kb[j], kb[j2], kt[j2], kt[j]], [mx, 0, mz], KNOB_COL);
    b.face([kt[j], kt[j2], [x, y0 + H + 0.17, z]], [0, 1, 0], KNOB_COL);
  }
};

// a slender grey rod (rebar) standing on a roof at (x, y0, z), square section s, height h
const rod = (b, x, y0, z, s, h, col) => {
  const c = [
    [x - s, z - s],
    [x + s, z - s],
    [x + s, z + s],
    [x - s, z + s],
  ];
  for (let j = 0; j < 4; j++) {
    const [x1, z1] = c[j],
      [x2, z2] = c[(j + 1) % 4],
      mx = (x1 + x2) * 0.5 - x,
      mz = (z1 + z2) * 0.5 - z;
    b.face(
      [
        [x1, y0, z1],
        [x2, y0, z2],
        [x2, y0 + h, z2],
        [x1, y0 + h, z1],
      ],
      [mx, 0, mz],
      col,
    );
  }
  b.face(
    [
      [x - s, y0 + h, z - s],
      [x + s, y0 + h, z - s],
      [x + s, y0 + h, z + s],
      [x - s, y0 + h, z + s],
    ],
    [0, 1, 0],
    col,
  );
};

// three slender rebar rods at a roof corner, the classic unfinished-penthouse signature; u along the length
// axis, w across the width axis (both in scene x, z, as props.js documents)
const rebar = (b, q, y0, ux, uz, wx, wz, hL, hW) => {
  const sx = hash(q.seed * 3.1) < 0.5 ? -1 : 1,
    sz = hash(q.seed * 5.7) < 0.5 ? -1 : 1,
    cx = q.x + ux * (hL - 0.35) * sx + wx * (hW - 0.35) * sz,
    cz = q.z + uz * (hL - 0.35) * sx + wz * (hW - 0.35) * sz;
  for (let k = 0; k < 3; k++) {
    const ou = (hash(q.seed * 7.7 + k * 2.3) - 0.5) * 0.6,
      ow = (hash(q.seed * 9.3 + k * 4.1) - 0.5) * 0.6,
      h = 0.45 + hash(q.seed * 4.9 + k * 6.1) * 0.5;
    rod(b, cx + ux * ou + wx * ow, y0, cz + uz * ou + wz * ow, 0.035, h, REBAR_COL);
  }
};

const tankCells = new Map(); // cell key -> { mesh }

const onCell = (cell, D) => {
  const key = cell.key ?? cell.cx + '_' + cell.cy,
    b = builder();
  let count = 0;
  for (const q of boxes(cell, D)) {
    if (count >= TANK_MAX) break;
    // flat-roofed town buildings only: kinds 0-3 (shophouse, house, small block, condominium); at h <= 16 m
    // every one is a single flat-topped box (js/massing.js shapes only towers from 36 m), so the roof top is
    // exactly base + H
    if (q.kind > 3 || q.H < 3.2 || q.H > 16) continue;
    if (Math.hypot(q.x - TEMPLE[0], q.z - TEMPLE[1]) > TANK_REACH) continue;
    if (cleared(q.x, -q.z)) continue; // never inside the Mahabodhi Temple or a monastery plot
    const hL = q.L / 2,
      hW = q.W / 2;
    if (hL < 0.9 || hW < 0.9) continue; // the roof must fit a tank with a margin
    const y0 = q.base + q.H,
      ux = Math.cos(q.ang),
      uz = -Math.sin(q.ang), // the length axis in scene (x, z)
      wx = Math.sin(q.ang),
      wz = Math.cos(q.ang), // the width axis
      n = hash(q.seed * 91.7) < 0.5 ? 1 : 2;
    for (let k = 0; k < n && count < TANK_MAX; k++) {
      const ol = (hash(q.seed * 13.1 + k * 7.7) - 0.5) * 2 * (hL - 0.9),
        ow = (hash(q.seed * 17.3 + k * 5.1) - 0.5) * 2 * (hW - 0.9),
        col = hash(q.seed * 23.9 + k * 3.3) < 0.7 ? TANK_BLUE : TANK_CHAR;
      tank(b, q.x + ux * ol + wx * ow, y0, q.z + uz * ol + wz * ow, col);
      count++;
    }
    if (hash(q.seed * 29.3) < 0.35) rebar(b, q, y0, ux, uz, wx, wz, hL, hW);
  }
  if (!count) return;
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(b.p, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(b.n, 3));
  g.setAttribute('aCol', new THREE.Float32BufferAttribute(b.c, 3));
  g.computeBoundingSphere();
  const m = new THREE.Mesh(g, tankMaterial());
  m.name = 'sintex tanks';
  m.matrixAutoUpdate = false;
  scene.add(m);
  tankCells.set(key, { mesh: m });
};

const onDrop = (c) => {
  const key = c.key ?? c.cx + '_' + c.cy,
    e = tankCells.get(key);
  if (!e) return;
  tankCells.delete(key);
  scene.remove(e.mesh);
  e.mesh.geometry.dispose();
};

export function initPrayerFlags() {
  if (!flagMesh) buildFlags();
  hooks.cell.push(onCell);
  hooks.drop.push(onDrop);
}

// Advances the one shared wind clock smoothly and updates visibility: the whole flag group hides beyond
// FLAG_CULL metres from the Mahabodhi, each cell's tank mesh beyond TANK_CULL metres from the eye.
export function updatePrayerFlags(dt, eye) {
  wind.uTime.value += dt || 0;
  if (!eye) return;
  if (flagMesh) flagMesh.visible = Math.hypot(eye.x - TEMPLE[0], eye.y - 6, eye.z - TEMPLE[1]) < FLAG_CULL;
  for (const e of tankCells.values()) {
    const bs = e.mesh.geometry.boundingSphere,
      vis = !bs || Math.hypot(bs.center.x - eye.x, bs.center.y - eye.y, bs.center.z - eye.z) - bs.radius < TANK_CULL;
    e.mesh.visible = vis;
  }
}
