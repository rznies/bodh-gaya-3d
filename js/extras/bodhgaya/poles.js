// WO-020 (Tier 2B): the Indian concrete electric poles of Bodh Gaya town — weathered pale-grey posts with a
// crossarm, three ceramic insulators and two sagging black catenary wires along the primary, secondary, tertiary
// and residential roads, kept strictly out of the Mahabodhi Temple and every monastery plot (cleared() in
// ground.js). The scene holds no THREE.Light, so both materials are mat() shaders built on COMMON + lit()
// (js/shade/common.js), the same pattern as the Dungeshwari hills in page.js; no texture2D/dFdx anywhere, so the
// Windows Direct3D shader gate stays clean. Geometry is baked in world space (east, y, -north) and merged per
// 1250 m cell, each mesh standing at the origin; the poles join scene only, never shadowScene — thin posts and
// wires would only consume the shadow cascade budget. Road geometry comes from hooks.cell through roads(D) +
// roadPoint(cell, r, i) (js/props.js), the same pattern as js/mod/sound.js and js/bird/solid.js; residential
// streets (class 5) ride in D.lanes rather than D.cars (js/worker.js), so both lists are read, as js/mod/signs.js
// does. roadPoint returns scene [x, z] with x = east and z = -north, so cleared() is asked as cleared(x, -z).
import * as THREE from 'three';
import { mat, scene } from '../../engine.js';
import { COMMON } from '../../glsl.js';
import { hooks } from '../../hooks.js';
import { roads, roadPoint } from '../../props.js';
import { cleared } from './ground.js';

const SPACING = 36, // metres between poles along a road
  OFFSET = 0.9, // metres beyond the kerb: poles stand at road half-width + this, on the left of travel
  SAG = 0.55, // metres of parabolic sag at mid-span
  MIN_GAP = 15, // no two poles closer than this, checked on a spatial hash
  REACH = 2600, // metres from the Mahabodhi Temple — keeps the draw cost focused on Bodh Gaya town
  CULL = 1400, // a cell's meshes are hidden once all of its poles lie beyond this from the eye
  MAX_PER_CELL = 180, // pole cap per cell, so mobile and desktop stay fast
  HASH = 15, // spatial-hash bucket size in metres (>= MIN_GAP, so a 3x3 bucket scan suffices)
  WIRE_R = 0.035, // wire tube half-width in metres
  WIRE_SEGS = 4, // segments per span
  MAX_SPAN = SPACING * 1.5; // wires only span gaps up to this, so a skipped pole breaks the line
// the Mahabodhi Temple in scene [x, z] (map point [788, -233]; z is minus north)
const TEMPLE = [788, 233];

// ---- pure geometry: where the poles and their spans lie ----

// Walk a road centreline given as scene [x, z] points (as roadPoint() returns) and place a pole every `spacing`
// metres, offset `width / 2 + offset` metres to the LEFT of the direction of travel — scene left of a unit
// direction (dx, dz) is (dz, -dx), because x is east and z is minus north. Deterministic: same input, same
// output. Returns { poles, spans }: poles are { x, z, dx, dz } (position and unit road direction, the crossarm
// turns perpendicular to it), spans are { a, b, sag } indexing consecutive poles with their parabolic sag.
export function computePoleSpans(points, width, { spacing = SPACING, offset = OFFSET, sag = SAG } = {}) {
  const poles = [],
    spans = [];
  if (!points || points.length < 2) return { poles, spans };
  const off = width * 0.5 + offset;
  let walked = 0,
    next = 0; // metres walked so far, and the walk distance of the next pole
  for (let i = 1; i < points.length; i++) {
    const [ax, az] = points[i - 1],
      [bx, bz] = points[i],
      dx = bx - ax,
      dz = bz - az,
      l = Math.hypot(dx, dz);
    if (l < 1e-6) continue;
    const ux = dx / l,
      uz = dz / l;
    while (next <= walked + l) {
      const t = (next - walked) / l;
      poles.push({ x: ax + dx * t + uz * off, z: az + dz * t - ux * off, dx: ux, dz: uz });
      next += spacing;
    }
    walked += l;
  }
  for (let i = 1; i < poles.length; i++) spans.push({ a: i - 1, b: i, sag });
  return { poles, spans };
}

// ---- shaders: one vertex shader serves both materials (geometry is baked in world space) ----

const POLE_VS = `
varying vec3 vP, vN;
void main() {
  vP = position;
  vN = normal;
  gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.);
}
`;

// weathered pale-grey Bihar concrete, its lower 0..1.4 m darkened by road dust; lit() adds the sun, sky and haze
const POLE_FS = `
varying vec3 vP, vN;
void main() {
  vec3 N = normalize(vN);
  vec3 a = vec3(0.46, 0.44, 0.40);
  a *= mix(0.6, 1.0, smoothstep(0.0, 1.4, vP.y));
  vec3 o = lit(a, N, vP, 0.92, 0.0, 0.02, 0.85);
  gl_FragColor = vec4(max(o, vec3(0.0)), 1.0);
}
`;

// matte charcoal-black wire, double-sided so the thin tubes never vanish edge-on
const WIRE_FS = `
varying vec3 vP, vN;
void main() {
  vec3 N = normalize(vN);
  N *= dot(N, uCam - vP) < 0. ? -1. : 1.; // double-sided: the normal turns to the viewer
  vec3 a = vec3(0.035, 0.035, 0.038);
  vec3 o = lit(a, N, vP, 0.8, 0.1, 0.04, 0.9);
  gl_FragColor = vec4(max(o, vec3(0.0)), 1.0);
}
`;

// two lightweight materials, shared by every cell, made once
let poleMat = null,
  wireMat = null;
const poleMaterial = () => (poleMat ??= mat(POLE_VS, COMMON + POLE_FS, {}));
const wireMaterial = () => (wireMat ??= mat(POLE_VS, COMMON + WIRE_FS, {}, { side: 2 }));

// ---- flat-shaded triangle soup, baked in world space ----

// A builder collects positions and flat face normals; quad() fixes the winding so every face looks outward,
// which keeps both the culling and the lit() normals correct.
const builder = () => {
  const p = [],
    n = [];
  const tri = (a, b, c) => {
    const ux = b[0] - a[0],
      uy = b[1] - a[1],
      uz = b[2] - a[2],
      vx = c[0] - a[0],
      vy = c[1] - a[1],
      vz = c[2] - a[2],
      nx = uy * vz - uz * vy,
      ny = uz * vx - ux * vz,
      nz = ux * vy - uy * vx,
      l = Math.hypot(nx, ny, nz) || 1;
    p.push(a[0], a[1], a[2], b[0], b[1], b[2], c[0], c[1], c[2]);
    n.push(nx / l, ny / l, nz / l, nx / l, ny / l, nz / l, nx / l, ny / l, nz / l);
  };
  // a, b, c, d: [x, y, z] corners in order; out: the direction the face looks to
  const quad = (a, b, c, d, out) => {
    const ux = b[0] - a[0],
      uy = b[1] - a[1],
      uz = b[2] - a[2],
      vx = c[0] - a[0],
      vy = c[1] - a[1],
      vz = c[2] - a[2],
      nx = uy * vz - uz * vy,
      ny = uz * vx - ux * vz,
      nz = ux * vy - uy * vx;
    if (nx * out[0] + ny * out[1] + nz * out[2] < 0) [b, d] = [d, b];
    tri(a, b, c);
    tri(a, c, d);
  };
  // a box centred on (cx, cy, cz) with half-sizes (hx, hy, hz), turned by yaw about Y
  const box = (cx, cy, cz, hx, hy, hz, yaw = 0) => {
    const co = Math.cos(yaw),
      si = Math.sin(yaw),
      W = (lx, ly, lz) => [cx + lx * co + lz * si, cy + ly, cz - lx * si + lz * co],
      C = {};
    for (const sx of [-1, 1])
      for (const sy of [-1, 1])
        for (const sz of [-1, 1]) C[sx + ',' + sy + ',' + sz] = W(sx * hx, sy * hy, sz * hz);
    const c = (sx, sy, sz) => C[sx + ',' + sy + ',' + sz],
      X = W(1, 0, 0),
      Y = [0, 1, 0],
      Z = W(0, 0, 1),
      face = (pts, out) => quad(pts[0], pts[1], pts[2], pts[3], out);
    face([c(1, -1, -1), c(1, 1, -1), c(1, 1, 1), c(1, -1, 1)], [X[0] - cx, 0, X[2] - cz]); // +X
    face([c(-1, -1, -1), c(-1, -1, 1), c(-1, 1, 1), c(-1, 1, -1)], [cx - X[0], 0, cz - X[2]]); // -X
    face([c(-1, 1, -1), c(-1, 1, 1), c(1, 1, 1), c(1, 1, -1)], Y); // +Y
    face([c(-1, -1, -1), c(1, -1, -1), c(1, -1, 1), c(-1, -1, 1)], [0, -1, 0]); // -Y
    face([c(-1, -1, 1), c(1, -1, 1), c(1, 1, 1), c(-1, 1, 1)], [Z[0] - cx, 0, Z[2] - cz]); // +Z
    face([c(-1, -1, -1), c(-1, 1, -1), c(1, 1, -1), c(1, -1, -1)], [cx - Z[0], 0, cz - Z[2]]); // -Z
  };
  return { p, n, tri, quad, box };
};

// one concrete pole at (x, z) with road direction (dx, dz): a 0.18 x 0.18 x 7.8 m post, a 1.5 m crossarm at
// y = 7.2 m turned perpendicular to the road, and three tiny ceramic insulators on it
const pole = (b, x, z, dx, dz) => {
  const yaw = Math.atan2(dx, dz), // turns +X onto the crossarm axis (dz, -dx), perpendicular to the road
    ax = dz,
    az = -dx; // the crossarm axis (scene left of travel)
  b.box(x, 3.9, z, 0.09, 3.9, 0.09);
  b.box(x, 7.2, z, 0.75, 0.04, 0.04, yaw);
  for (const t of [-0.6, 0, 0.6]) b.box(x + ax * t, 7.33, z + az * t, 0.035, 0.09, 0.035, yaw);
};

// one sagging wire between two attach points [x, y, z]: a parabolic catenary with `sag` metres at mid-span,
// sampled over WIRE_SEGS segments as a thin four-sided tube of half-width WIRE_R so it reads from every angle
const wire = (b, A, B, sag) => {
  const pts = [];
  for (let k = 0; k <= WIRE_SEGS; k++) {
    const u = k / WIRE_SEGS;
    pts.push([A[0] + (B[0] - A[0]) * u, A[1] + (B[1] - A[1]) * u - sag * 4 * u * (1 - u), A[2] + (B[2] - A[2]) * u]);
  }
  const rings = [];
  for (let k = 0; k <= WIRE_SEGS; k++) {
    const p0 = pts[Math.max(0, k - 1)],
      p1 = pts[Math.min(WIRE_SEGS, k + 1)];
    let dx = p1[0] - p0[0],
      dy = p1[1] - p0[1],
      dz = p1[2] - p0[2];
    const l = Math.hypot(dx, dy, dz) || 1;
    dx /= l;
    dy /= l;
    dz /= l;
    // side: horizontal, perpendicular to the wire; up2: perpendicular to both, roughly vertical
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
    const ux = -sz * dy, // up2 = side x direction, roughly vertical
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
      const ox = (sx * cs + (ux / ul) * sn) * WIRE_R,
        oy = (uy / ul) * sn * WIRE_R,
        oz = (sz * cs + (uz / ul) * sn) * WIRE_R;
      ring.push({ p: [pts[k][0] + ox, pts[k][1] + oy, pts[k][2] + oz], o: [ox, oy, oz] });
    }
    rings.push(ring);
  }
  for (let k = 0; k < WIRE_SEGS; k++)
    for (let j = 0; j < 4; j++) {
      const j2 = (j + 1) % 4,
        o = [rings[k][j].o[0] + rings[k][j2].o[0], rings[k][j].o[1] + rings[k][j2].o[1], rings[k][j].o[2] + rings[k][j2].o[2]];
      b.quad(rings[k][j].p, rings[k][j2].p, rings[k + 1][j2].p, rings[k + 1][j].p, o);
    }
};

// ---- the poles of the loaded cells, and the spatial hash that keeps them 15 m apart ----

const cells = new Map(), // cell key -> { pole, wire, refs }
  grid = new Map(); // "hx,hz" -> [{ x, z } ...] of every placed pole, across all loaded cells
const near = (x, z) => {
  const hx = Math.floor(x / HASH),
    hz = Math.floor(z / HASH);
  for (let i = -1; i <= 1; i++)
    for (let j = -1; j <= 1; j++) {
      const b = grid.get(hx + i + ',' + (hz + j));
      if (b) for (const q of b) if (Math.hypot(q.x - x, q.z - z) < MIN_GAP) return true;
    }
  return false;
};

const onCell = (cell, D) => {
  const key = cell.key ?? cell.cx + '_' + cell.cy,
    concrete = builder(),
    wires = builder(),
    refs = [];
  let count = 0;
  // residential streets (class 5) ride in D.lanes, the rest in D.cars (js/worker.js); both are read, as in signs.js
  for (const r of [...roads(D), ...(D.lanes || [])]) {
    if (r.h || r.c < 2 || r.c > 5) continue; // non-elevated primary..residential only
    const pts = [];
    for (let i = 0; i < r.x.length; i++) pts.push(roadPoint(cell, r, i));
    const { poles, spans } = computePoleSpans(pts, r.w),
      keep = new Array(poles.length).fill(false);
    for (let i = 0; i < poles.length; i++) {
      if (count >= MAX_PER_CELL) break;
      const q = poles[i];
      if (cleared(q.x, -q.z)) continue; // never inside the Mahabodhi Temple or a monastery plot
      if (Math.hypot(q.x - TEMPLE[0], q.z - TEMPLE[1]) > REACH) continue;
      if (near(q.x, q.z)) continue;
      keep[i] = true;
      count++;
      pole(concrete, q.x, q.z, q.dx, q.dz);
      const ref = { x: q.x, z: q.z };
      refs.push(ref);
      const hk = Math.floor(q.x / HASH) + ',' + Math.floor(q.z / HASH);
      let bucket = grid.get(hk);
      if (!bucket) grid.set(hk, (bucket = []));
      bucket.push(ref);
    }
    // two wires per span, on the outer insulators, only where both poles stood and the gap stays sane
    for (const s of spans) {
      if (!keep[s.a] || !keep[s.b]) continue;
      const A = poles[s.a],
        B = poles[s.b];
      if (Math.hypot(B.x - A.x, B.z - A.z) > MAX_SPAN) continue;
      for (const t of [-0.6, 0.6]) {
        const a = [A.x + A.dz * t, 7.42, A.z - A.dx * t],
          b = [B.x + B.dz * t, 7.42, B.z - B.dx * t];
        wire(wires, a, b, s.sag);
      }
    }
  }
  if (!count) return;
  const mesh = (b, material, name) => {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(b.p, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(b.n, 3));
    g.computeBoundingSphere();
    const m = new THREE.Mesh(g, material);
    m.name = name;
    m.matrixAutoUpdate = false;
    scene.add(m);
    return m;
  };
  cells.set(key, {
    pole: mesh(concrete, poleMaterial(), 'utility poles'),
    wire: wires.p.length ? mesh(wires, wireMaterial(), 'utility wires') : null,
    refs,
  });
};

const onDrop = (c) => {
  const key = c.key ?? c.cx + '_' + c.cy,
    e = cells.get(key);
  if (!e) return;
  cells.delete(key);
  scene.remove(e.pole);
  e.pole.geometry.dispose();
  if (e.wire) {
    scene.remove(e.wire);
    e.wire.geometry.dispose();
  }
  for (const ref of e.refs) {
    const hk = Math.floor(ref.x / HASH) + ',' + Math.floor(ref.z / HASH),
      bucket = grid.get(hk);
    if (!bucket) continue;
    const i = bucket.indexOf(ref);
    if (i >= 0) bucket.splice(i, 1);
    if (!bucket.length) grid.delete(hk);
  }
};

export function initPoles() {
  hooks.cell.push(onCell);
  hooks.drop.push(onDrop);
}

// Hide a cell's meshes once all of its poles lie beyond CULL metres from the eye, so distant horizon shots
// stay clean and fast; anything within reach always stays visible.
export function updatePoles(eye) {
  if (!eye) return;
  for (const e of cells.values()) {
    const bs = e.pole.geometry.boundingSphere,
      vis = !bs || Math.hypot(bs.center.x - eye.x, bs.center.y - eye.y, bs.center.z - eye.z) - bs.radius < CULL;
    e.pole.visible = vis;
    if (e.wire) e.wire.visible = vis;
  }
}
