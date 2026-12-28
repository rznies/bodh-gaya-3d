// WO-039 (Tier 4A Wave 1): the complete Mahabodhi inner complex — the seven UNESCO Sacred Weeks landmarks
// (Vajrasana & Bodhi Tree polish, Animeshlochana Chaitya, Ratnachakrama Jewel Walk, Ratnaghar Chaitya, Ajapala
// Nigrodha Pillar, the Muchalinda Lotus Pond centrepiece with the Naga Buddha, and the Rajayatana Tree shrine),
// plus the East Outer shoe-drop pavilions and the ambient butter-lamp / walkway lantern glow.
//
// The scene holds NO THREE.Light, so all three materials are mat() shaders built on COMMON + lit()
// (js/shade/common.js via js/glsl.js), the same pattern as poles.js and lotuses.js. Zero texture2D/dFdx/dFdy in
// these shaders (the Windows ANGLE rule); the only branch is the viewer-facing normal ternary both files use.
// Geometry is baked directly in scene world space (x = east, y = up, z = -north) and merged into THREE meshes —
// opaque stone/brick/foliage and gilt bronze via the aCol vertex colour, plus one warm emissive mesh for every
// butter-lamp flame and lantern. WO-054 (Sprint 2, issue #55): week6's Naga throne, seated Buddha, seven-hood
// canopy and lotus clusters are smooth-normal THREE lathe/torus/sphere/CatmullRom geometry merged into the same
// builders (mergeGeo/lathe/blob/flute below) — still three draw calls. WO-046 (Tier 4C): the stone and gilt meshes also stand in shadowScene as
// depth-only sun-shadow casters sharing their geometry (the lamp flames stay out). updateMahabodhiComplex(dt, eye)
// advances one shared uTime clock for the subtle butter-lamp flicker and hides the whole complex past 1400 m
// from the Mahabodhi Temple.
//
// Coordinates: the Mahabodhi Temple centre is map (787.8, -232.6) -> scene (787.8, 0, 232.6); "local" below is the
// page.js landmark frame (metres from that centre, z = -north), so world = (787.8 + lx, 232.6 + lz). The central
// plaza slab top lies at y = 0.08; every base is sunk ~0.03 m into whatever it stands on so no two visible faces
// are ever coplanar. Keep-clear envelope respected: main tower GLB (|x| < 19, |z| < 16 local), the Bodhi stone
// railing (local x -34.5..-19.5, z +/-6), the axial walkways (|z| < 2.2 / |x| < 2.2, with rail/table gaps left on
// the walkway axes), the corner lawn trees, and the 27 votive stupas page.js always builds (their positions are
// mirrored in STUPAS below so every new prop was placed clear of them).
//
// Exports (wired into mods.* in page.js by the architect): initMahabodhiComplex(), updateMahabodhiComplex(dt, eye).

import * as THREE from 'three';
import { mat, scene, shadowScene, shadowsDirty } from '../../engine.js';
import { COMMON } from '../../glsl.js';

const TX = 787.8, // Mahabodhi Temple centre, scene x (east)
  TZ = 232.6, // scene z (-north)
  TREE = [TX - 27, TZ], // the Bodhi Tree / Vajrasana, local (-27, 0)
  POND = [786.5, 370.9], // Muchalinda Lotus Pond centre, scene (map 786.5, -370.9) — the surveyed open-water centroid
  CULL = 1400; // metres from the Mahabodhi — the whole complex hides beyond this

// palette (linearised through THREE.Color, the lotuses.js convention)
const BRICK = 0xb86b43,
  BRICK_D = 0x9c5a38,
  SAND = 0xd2a673,
  SAND_D = 0xc99c6d,
  PALE = 0xcfc4ae,
  CREAM = 0xe8dcc0,
  STONE = 0xcfc1ab,
  STONE_D = 0x8c7f70,
  GREY = 0x9a958c,
  GREY_D = 0x8f8a80,
  RED_SAND = 0xa8603c,
  GOLD = 0xc9a24a,
  BRASS = 0xb08d3e,
  BUDDHA = 0xc8a048, // WO-054: warm burnished bronze-gold
  NAGA = 0x3e4f3d, // WO-054: weathered dark-bronze green patina, deep -> light
  NAGA_M = 0x45573f,
  NAGA_L = 0x4c5d46,
  NAGA_D = 0x3a4a38,
  HOOD = 0x3d4e3c,
  HOOD_L = 0x42543e,
  HOOD_D = 0x36452f,
  HAIR = 0x6b5326,
  LOTUS_HEART = 0xe8c86a,
  DARK = 0x2d1e15,
  WOOD = 0x5a4a3a,
  MARBLE = 0xe8e4da,
  TERRA = 0xb06a3e,
  TRUNK = 0x5a3d28,
  PINK = 0xf2a7c3,
  BLOSSOM = 0xf5eef2,
  FLAME = 0xffc46a,
  LANTERN = 0xffcf82,
  GREENS = [0x2b5126, 0x38632e, 0x467236];

// the 27 votive stupas page.js builds around the plinth (local coords), mirrored here so new props stay clear
const STUPAS = [
  [-13.5, -17.5], [-9.2, -17.5], [-4.8, -17.5], [4.6, -17.5], [9.0, -17.5], [13.4, -17.5],
  [-11.2, -20.8], [-6.4, -20.8], [6.2, -20.8], [11.0, -20.8],
  [-13.5, 17.5], [-9.2, 17.5], [-4.8, 17.5], [4.6, 17.5], [9.0, 17.5], [13.4, 17.5],
  [-11.2, 20.8], [-6.4, 20.8], [6.2, 20.8], [11.0, 20.8],
  [-21.2, -12.8], [-23.6, -10.4], [-20.9, -8.4],
  [-22.9, 8.4], [-20.7, 10.4], [-23.3, 12.8], [-21.5, 13.8],
];

// ---- flat-shaded triangle soup with per-vertex colour, baked in world space (the poles.js builder, + aCol) ----

const builder = () => {
  const p = [],
    n = [],
    c = [];
  let col = [1, 1, 1];
  const api = {
    p,
    n,
    c,
    ink(hex) {
      const t = new THREE.Color(hex);
      col = [t.r, t.g, t.b];
      return api;
    },
    // a, b, d: [x, y, z] corners; out: the direction the face must look to (winding is fixed to match)
    tri(a, b, d, out) {
      let ux = b[0] - a[0],
        uy = b[1] - a[1],
        uz = b[2] - a[2],
        vx = d[0] - a[0],
        vy = d[1] - a[1],
        vz = d[2] - a[2];
      let nx = uy * vz - uz * vy,
        ny = uz * vx - ux * vz,
        nz = ux * vy - uy * vx;
      if (out && nx * out[0] + ny * out[1] + nz * out[2] < 0) {
        const t = b;
        b = d;
        d = t;
        ux = b[0] - a[0];
        uy = b[1] - a[1];
        uz = b[2] - a[2];
        vx = d[0] - a[0];
        vy = d[1] - a[1];
        vz = d[2] - a[2];
        nx = uy * vz - uz * vy;
        ny = uz * vx - ux * vz;
        nz = ux * vy - uy * vx;
      }
      const l = Math.hypot(nx, ny, nz) || 1;
      p.push(a[0], a[1], a[2], b[0], b[1], b[2], d[0], d[1], d[2]);
      n.push(nx / l, ny / l, nz / l, nx / l, ny / l, nz / l, nx / l, ny / l, nz / l);
      c.push(col[0], col[1], col[2], col[0], col[1], col[2], col[0], col[1], col[2]);
    },
    // a, b, d, e: corners in order; degenerate corners (cone tips) are dropped, then fan-triangulated
    quad(a, b, d, e, out) {
      const eq = (p, q) => Math.abs(p[0] - q[0]) < 1e-9 && Math.abs(p[1] - q[1]) < 1e-9 && Math.abs(p[2] - q[2]) < 1e-9;
      const pts = [a, b, d, e].filter((q, i, arr) => i === 0 || !eq(q, arr[i - 1]));
      if (pts.length > 1 && eq(pts[0], pts[pts.length - 1])) pts.pop();
      for (let i = 1; i < pts.length - 1; i++) api.tri(pts[0], pts[i], pts[i + 1], out);
    },
    // a box centred on (cx, cy, cz) with half-sizes (hx, hy, hz), turned by yaw about Y (poles.js convention:
    // local +X maps to world (cos yaw, -sin yaw))
    box(cx, cy, cz, hx, hy, hz, yaw = 0) {
      const co = Math.cos(yaw),
        si = Math.sin(yaw),
        W = (lx, ly, lz) => [cx + lx * co + lz * si, cy + ly, cz - lx * si + lz * co],
        C = {};
      for (const sx of [-1, 1]) for (const sy of [-1, 1]) for (const sz of [-1, 1]) C[sx + ',' + sy + ',' + sz] = W(sx * hx, sy * hy, sz * hz);
      const c = (sx, sy, sz) => C[sx + ',' + sy + ',' + sz],
        X = W(1, 0, 0),
        Y = [0, 1, 0],
        Z = W(0, 0, 1),
        face = (pts, out) => api.quad(pts[0], pts[1], pts[2], pts[3], out);
      face([c(1, -1, -1), c(1, 1, -1), c(1, 1, 1), c(1, -1, 1)], [X[0] - cx, 0, X[2] - cz]);
      face([c(-1, -1, -1), c(-1, -1, 1), c(-1, 1, 1), c(-1, 1, -1)], [cx - X[0], 0, cz - X[2]]);
      face([c(-1, 1, -1), c(-1, 1, 1), c(1, 1, 1), c(1, 1, -1)], Y);
      face([c(-1, -1, -1), c(1, -1, -1), c(1, -1, 1), c(-1, -1, 1)], [0, -1, 0]);
      face([c(-1, -1, 1), c(1, -1, 1), c(1, 1, 1), c(-1, 1, 1)], [Z[0] - cx, 0, Z[2] - cz]);
      face([c(-1, -1, -1), c(-1, 1, -1), c(1, 1, -1), c(1, -1, -1)], [cx - Z[0], 0, cz - Z[2]]);
    },
    // a surface of revolution about the vertical axis at (cx, cz): prof is [[r, y], ...] bottom to top, seg sides.
    // a0..a1 < 2*PI leaves the revolve open (no wrap) — used for the Naga hood arching over the Buddha.
    loft(prof, seg, cx = 0, cz = 0, capBottom = false, capTop = false, a0 = 0, a1 = Math.PI * 2) {
      const full = a1 - a0 >= Math.PI * 2 - 1e-9,
        cnt = full ? seg : seg + 1,
        rings = prof.map(([r, y]) => {
          const ring = [];
          for (let j = 0; j < cnt; j++) {
            const a = a0 + ((a1 - a0) * j) / seg;
            ring.push([cx + Math.cos(a) * r, y, cz + Math.sin(a) * r]);
          }
          return ring;
        });
      for (let i = 0; i < prof.length - 1; i++)
        for (let j = 0; j < seg; j++) {
          const j2 = full ? (j + 1) % seg : j + 1,
            am = a0 + ((a1 - a0) * (j + 0.5)) / seg;
          api.quad(rings[i][j], rings[i][j2], rings[i + 1][j2], rings[i + 1][j], [Math.cos(am), 0, Math.sin(am)]);
        }
      const cap = (ring, y, up) => {
        const ctr = [cx, y, cz],
          out = [0, up ? 1 : -1, 0];
        for (let j = 0; j < seg; j++) {
          const j2 = full ? (j + 1) % seg : j + 1;
          if (j2 < ring.length) api.tri(ctr, ring[j], ring[j2], out);
        }
      };
      if (capBottom && prof[0][0] > 1e-9) cap(rings[0], prof[0][1], false);
      if (capTop && prof[prof.length - 1][0] > 1e-9) cap(rings[rings.length - 1], prof[prof.length - 1][1], true);
    },
  };
  return api;
};

// a straight bar between two ground-plane points at height y (rail bars): half-height hy, half-thickness hp
const bar = (b, x0, z0, x1, z1, y, hy, hp) => {
  const dx = x1 - x0,
    dz = z1 - z0,
    len = Math.hypot(dx, dz);
  if (len < 1e-6) return;
  b.box((x0 + x1) / 2, y, (z0 + z1) / 2, len / 2 + hp, hy, hp, Math.atan2(-dz, dx));
};

// ---- WO-054 smooth-normal geometry helpers: THREE lathe/torus/sphere geometries and elliptical-section
// CatmullRom tubes keep their smooth vertex normals and merge into the same flat builders (one draw call per
// material), so the Naga throne, the Buddha, the hood canopy and the lotus clusters sculpt smoothly ----

// merge an indexed THREE geometry into a builder, transformed by m4 into world space; col is a hex or a
// per-vertex [r, g, b] array (colours linearised through THREE.Color, the file convention)
const mergeGeo = (b, geo, col, m4) => {
  const pos = geo.attributes.position,
    nor = geo.attributes.normal,
    idx = geo.index,
    nm = m4 ? new THREE.Matrix3().getNormalMatrix(m4) : null,
    uni = typeof col === 'number' ? new THREE.Color(col) : null,
    v = new THREE.Vector3(),
    n = new THREE.Vector3(),
    put = (i) => {
      v.fromBufferAttribute(pos, i);
      n.fromBufferAttribute(nor, i);
      if (m4) {
        v.applyMatrix4(m4);
        n.applyMatrix3(nm).normalize();
      }
      b.p.push(v.x, v.y, v.z);
      b.n.push(n.x, n.y, n.z);
      if (uni) b.c.push(uni.r, uni.g, uni.b);
      else b.c.push(col[i * 3], col[i * 3 + 1], col[i * 3 + 2]);
    };
  if (idx) for (let i = 0; i < idx.count; i++) put(idx.getX(i));
  else for (let i = 0; i < pos.count; i++) put(i);
};

const smooth = (b, geo, hex, m4) => mergeGeo(b, geo, hex, m4);

// a smooth surface of revolution from a [[r, y], ...] profile (THREE.LatheGeometry), placed by matrix m;
// phiLength < 2*PI leaves a radial notch (the lily pads)
const lathe = (b, prof, seg, hex, m, phiStart = 0, phiLength = Math.PI * 2) =>
  smooth(b, new THREE.LatheGeometry(prof.map(([r, y]) => new THREE.Vector2(r, y)), seg, phiStart, phiLength), hex, m);

// a smooth ellipsoid (unit sphere scaled by m) — knees, hands, ears, lotus petals
const blob = (b, hex, m, wSeg = 8, hSeg = 6) => smooth(b, new THREE.SphereGeometry(1, wSeg, hSeg), hex, m);

// piecewise-smoothstep interpolation through [t, v] control points
const prof1d = (pts) => (t) => {
  if (t <= pts[0][0]) return pts[0][1];
  for (let i = 0; i < pts.length - 1; i++) {
    const [t0, v0] = pts[i],
      [t1, v1] = pts[i + 1];
    if (t <= t1) {
      const k = (t - t0) / (t1 - t0),
        s = k * k * (3 - 2 * k);
      return v0 + (v1 - v0) * s;
    }
  }
  return pts[pts.length - 1][1];
};

// a smooth elliptical-section tube along a CatmullRom spine (world space), baked straight into a builder:
// the tapering Naga neck, the seven flared cobra-hood blades, the Buddha's arms and robe folds. w(t) and d(t)
// are the half-width (kept in the plane normal to `up`) and half-thickness; colFn(t, a) colours each vertex by
// spine parameter t and ring angle a (with up = +Z, a = -PI/2 faces front, -z)
const flute = (b, spine, samples, segs, w, d, colFn, up = [0, 0, 1]) => {
  const wf = typeof w === 'function' ? w : () => w,
    df = typeof d === 'function' ? d : () => d,
    curve = new THREE.CatmullRomCurve3(spine.map((p) => new THREE.Vector3(p[0], p[1], p[2]))),
    pts = curve.getPoints(samples - 1),
    pos = [],
    col = [],
    index = [],
    T = new THREE.Vector3(),
    W = new THREE.Vector3(),
    D = new THREE.Vector3(),
    U = new THREE.Vector3(up[0], up[1], up[2]);
  for (let i = 0; i < pts.length; i++) {
    const t = i / (pts.length - 1),
      p = pts[i],
      q = pts[Math.min(i + 1, pts.length - 1)],
      o = pts[Math.max(i - 1, 0)];
    T.subVectors(q, o).normalize();
    W.crossVectors(T, U);
    if (W.lengthSq() < 1e-8) W.set(1, 0, 0);
    else W.normalize();
    D.crossVectors(W, T).normalize();
    const hw = wf(t),
      hd = df(t);
    for (let j = 0; j < segs; j++) {
      const a = (j / segs) * Math.PI * 2,
        ca = Math.cos(a) * hw,
        sa = Math.sin(a) * hd,
        c = new THREE.Color(colFn(t, a));
      pos.push(p.x + W.x * ca + D.x * sa, p.y + W.y * ca + D.y * sa, p.z + W.z * ca + D.z * sa);
      col.push(c.r, c.g, c.b);
    }
  }
  for (let i = 0; i < pts.length - 1; i++)
    for (let j = 0; j < segs; j++) {
      const j2 = (j + 1) % segs,
        r0 = i * segs,
        r1 = (i + 1) * segs;
      index.push(r0 + j, r0 + j2, r1 + j2, r0 + j, r1 + j2, r1 + j);
    }
  // close both ends with a centre fan so no open tube shows its interior
  for (const end of [0, 1]) {
    const i = end ? pts.length - 1 : 0,
      c = new THREE.Color(colFn(end, 0)),
      ctr = pos.length / 3,
      p = pts[i];
    pos.push(p.x, p.y, p.z);
    col.push(c.r, c.g, c.b);
    for (let j = 0; j < segs; j++) {
      const j2 = (j + 1) % segs;
      if (end) index.push(ctr, i * segs + j, i * segs + j2);
      else index.push(ctr, i * segs + j2, i * segs + j);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setIndex(index);
  geo.computeVertexNormals();
  mergeGeo(b, geo, col, null);
};

// a local frame at world (cx, cz) turned by yaw: local +Z maps to world (sin yaw, cos yaw) — the "front"
const frame = (cx, cz, yaw = 0) => {
  const co = Math.cos(yaw),
    si = Math.sin(yaw),
    pt = (lx, lz) => [cx + lx * co + lz * si, cz - lx * si + lz * co];
  return {
    pt,
    box: (b, lx, y, lz, hx, hy, hz) => {
      const [x, z] = pt(lx, lz);
      b.box(x, y, z, hx, hy, hz, yaw);
    },
    loft: (b, prof, seg, lx, lz, cb = false, ct = false, a0 = 0, a1 = Math.PI * 2) => {
      const [x, z] = pt(lx, lz);
      b.loft(prof, seg, x, z, cb, ct, a0, a1);
    },
  };
};

// ---- the two lamp kinds: a ground butter-lamp bowl, and a walkway lantern on a short stone post ----
// Bowls and posts join the opaque stone mesh; only the flame joins the warm emissive mesh.

const lampBowl = (B, x, z, y0 = 0.06) => {
  B.stone.ink(STONE);
  B.stone.loft(
    [
      [0.13, y0],
      [0.17, y0 + 0.07],
      [0.14, y0 + 0.15],
      [0.09, y0 + 0.19],
    ],
    6,
    x,
    z,
  );
  B.lamp.ink(FLAME);
  B.lamp.loft(
    [
      [0.045, y0 + 0.15],
      [0.07, y0 + 0.22],
      [0.035, y0 + 0.3],
      [0, y0 + 0.36],
    ],
    5,
    x,
    z,
  );
};

const lampPost = (B, x, z, y0 = 0.06) => {
  B.stone.ink(STONE);
  B.stone.box(x, y0 + 0.5, z, 0.09, 0.5, 0.09);
  B.stone.loft(
    [
      [0.15, y0 + 0.98],
      [0.19, y0 + 1.06],
      [0.16, y0 + 1.16],
      [0.09, y0 + 1.2],
    ],
    6,
    x,
    z,
  );
  B.lamp.ink(FLAME);
  B.lamp.loft(
    [
      [0.05, y0 + 1.16],
      [0.075, y0 + 1.24],
      [0.04, y0 + 1.34],
      [0, y0 + 1.42],
    ],
    5,
    x,
    z,
  );
};

// ---- Week 1: Vajrasana & Bodhi Tree polish (local -27, 0) ----

const week1 = (B) => {
  const cx = TREE[0],
    cz = TREE[1],
    RX = 8.5, // brass rail half-extents: ~1 m outside the 15 x 12 m stone railing
    RZ = 6.6,
    GAP = 2.4; // walkway gap on the west and east runs (|z| < GAP local)
  // the low gilded brass circumambulation rail just outside the stone railing; the east run stands in the real
  // gap between the stone railing and the tower GLB, and both axial walkway crossings stay open
  B.gold.ink(BRASS);
  const seen = new Set(),
    post = (x, z) => {
      const k = x.toFixed(2) + ',' + z.toFixed(2);
      if (seen.has(k)) return;
      seen.add(k);
      B.gold.box(x, 0.485, z, 0.055, 0.425, 0.055);
    };
  for (const [x0, z0, x1, z1] of [
    [-RX, -RZ, RX, -RZ],
    [-RX, RZ, RX, RZ],
    [-RX, -RZ, -RX, -GAP],
    [-RX, GAP, -RX, RZ],
    [RX, -RZ, RX, -GAP],
    [RX, GAP, RX, RZ],
  ]) {
    const ax = cx + x0,
      az = cz + z0,
      bx = cx + x1,
      bz = cz + z1,
      n = Math.max(1, Math.round(Math.hypot(bx - ax, bz - az) / 2.1));
    for (let i = 0; i <= n; i++) post(ax + ((bx - ax) * i) / n, az + ((bz - az) * i) / n);
    bar(B.gold, ax, az, bx, bz, 0.86, 0.035, 0.035);
    bar(B.gold, ax, az, bx, bz, 0.47, 0.03, 0.03);
  }
  // ornate offering tables: two flanking the west walkway gap, two at the east end of the ring (placed clear of
  // the votive stupas at local (-20.9, -8.4) and (-20.7, 10.4))
  const table = (x, z) => {
    B.stone.ink(PALE);
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) B.stone.box(x + sx * 0.68, 0.41, z + sz * 0.3, 0.08, 0.35, 0.08);
    B.stone.box(x, 0.8, z, 0.85, 0.06, 0.42);
    B.stone.ink(SAND);
    B.stone.box(x, 0.3, z, 0.72, 0.04, 0.32);
    B.gold.ink(BRASS);
    B.gold.box(x, 0.87, z, 0.8, 0.015, 0.37);
  };
  table(cx - 11.8, cz - 4.8);
  table(cx - 11.8, cz + 4.8);
  table(cx + 7.0, cz - 11.5);
  table(cx + 7.0, cz + 7.9);
  // the warm butter-lamp row circling the tree base — on an ellipse that clears the 9 x 7 m Vajrasana slab and
  // stays inside the stone railing
  for (let i = 0; i < 14; i++) {
    const a = (i / 14) * Math.PI * 2;
    lampBowl(B, cx + Math.cos(a) * 6.6, cz + Math.sin(a) * 5.2);
  }
  // item 9: lamp bowls along the outside of the rail (north, south and west runs; the east side is the temple
  // approach and stays clear)
  for (const lx of [-7, -3.5, 0, 3.5]) lampBowl(B, cx + lx, cz - RZ - 0.45);
  for (const lx of [-7, -3.5, 0, 3.5, 7]) lampBowl(B, cx + lx, cz + RZ + 0.45);
  for (const lz of [-5.6, -3.2, 3.2, 5.6]) lampBowl(B, cx - RX - 0.45, cz + lz);
};

// ---- Week 2: Animeshlochana Chaitya (local +28, -24 -> scene 815.8, 208.6) ----

const week2 = (B) => {
  const cx = TX + 28,
    cz = TZ - 24,
    yaw = Math.atan2(TREE[0] - cx, TREE[1] - cz), // the front (+Z local) faces SW toward the Bodhi Tree
    F = frame(cx, cz, yaw);
  // raised platform: two brick courses + a sandstone cap, top ~1.4 m above the plaza
  B.stone.ink(BRICK_D);
  F.box(B.stone, 0, 0.31, 0, 4.6, 0.25, 4.6);
  B.stone.ink(BRICK);
  F.box(B.stone, 0, 0.975, 0, 4.25, 0.445, 4.25);
  B.stone.ink(STONE);
  F.box(B.stone, 0, 1.445, 0, 4.35, 0.055, 4.35);
  // the 7.5 x 7.5 m shrine body, walls 4.2 m, sunk 0.03 into the cap
  B.stone.ink(BRICK);
  F.box(B.stone, 0, 3.585, 0, 3.75, 2.115, 3.75);
  // carved sandstone corner pilasters and mid-wall strips (the front face carries the door instead)
  B.stone.ink(PALE);
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) F.box(B.stone, sx * 3.55, 3.6, sz * 3.55, 0.28, 2.1, 0.28);
  F.box(B.stone, 0, 3.6, -3.72, 0.22, 2.1, 0.14);
  F.box(B.stone, 3.72, 3.6, 0, 0.14, 2.1, 0.22);
  F.box(B.stone, -3.72, 3.6, 0, 0.14, 2.1, 0.22);
  // the recessed dark arched doorway, its jambs, lintel and gilt band on the front
  B.stone.ink(DARK);
  F.box(B.stone, 0, 2.85, 3.7, 0.85, 1.35, 0.12);
  F.box(B.stone, 0, 4.32, 3.7, 0.62, 0.12, 0.12);
  F.box(B.stone, 0, 4.54, 3.7, 0.36, 0.1, 0.12);
  B.stone.ink(PALE);
  for (const s of [-1, 1]) F.box(B.stone, s * 1.02, 2.9, 3.76, 0.15, 1.4, 0.1);
  F.box(B.stone, 0, 4.36, 3.76, 1.17, 0.12, 0.1);
  B.gold.ink(GOLD);
  F.box(B.gold, 0, 4.52, 3.78, 1.22, 0.05, 0.08);
  // three steps down to the plaza on the front
  B.stone.ink(STONE);
  for (let k = 1; k <= 3; k++) {
    const top = 1.5 - k * 0.47;
    F.box(B.stone, 0, (0.06 + top) / 2, 4.35 + (k - 0.5) * 0.45, 1.6, (top - 0.06) / 2, 0.245);
  }
  // the stepped pyramidal shikhara: 7 receding courses alternating brick and carved sandstone
  for (let i = 0; i < 7; i++) {
    B.stone.ink(i % 2 ? SAND_D : BRICK);
    const h = 3.3 - i * 0.4;
    F.box(B.stone, 0, 5.7 + i * 1.05 + 0.505, 0, h, 0.545, h);
  }
  // the fluted amalaka and the gold finial, to ~15 m
  B.stone.ink(STONE);
  F.loft(
    B.stone,
    [
      [1.05, 13.02],
      [1.05, 13.35],
      [0.85, 13.55],
      [0.85, 13.75],
    ],
    10,
    0,
    0,
    false,
    true,
  );
  B.gold.ink(GOLD);
  F.loft(
    B.gold,
    [
      [0.5, 13.75],
      [0.55, 14.0],
      [0.32, 14.4],
      [0.16, 14.75],
      [0, 15.05],
    ],
    8,
    0,
    0,
  );
  // dark blind niches on the three closed faces
  B.stone.ink(DARK);
  for (const s of [-1, 1]) {
    F.box(B.stone, s * 3.76, 3.3, -1.6, 0.08, 0.6, 0.45);
    F.box(B.stone, -1.6, 3.3, -3.76, 0.45, 0.6, 0.08);
    F.box(B.stone, s * 1.6, 3.3, -3.76, 0.45, 0.6, 0.08);
  }
  // item 9: butter lamps flanking the foot of the steps
  lampBowl(B, ...F.pt(-2.3, 6.1));
  lampBowl(B, ...F.pt(2.3, 6.1));
};

// ---- Week 3: Ratnachakrama / Jewel Walk (local 0, -19.2 -> scene 787.8, 213.4) ----

const week3 = (B) => {
  const cx = TX,
    cz = TZ - 19.2;
  // the UNESCO dossier promenade: 16.2 m east-west x 1.15 m wide x 0.9 m tall, red sandstone with a pale cap,
  // running alongside the north wall of the main temple (it crosses the north axial walkway, as specified)
  B.stone.ink(RED_SAND);
  B.stone.box(cx, 0.45, cz, 8.1, 0.39, 0.575);
  B.stone.ink(SAND);
  B.stone.box(cx, 0.9, cz, 8.15, 0.06, 0.6);
  // 18 raised cream-sandstone lotus medallions, 0.42 m across, spaced evenly along the top
  for (let i = 0; i < 18; i++) {
    B.stone.ink(CREAM);
    B.stone.loft(
      [
        [0.21, 0.96],
        [0.21, 1.01],
        [0.12, 1.05],
        [0, 1.07],
      ],
      8,
      cx - 7.65 + i * 0.9,
      cz,
    );
  }
  // subtle low stone pillar bases along the north flank, in the gap left clear of the votive stupa rows
  B.stone.ink(PALE);
  for (const lx of [-4, -2, 0, 2, 4]) B.stone.box(cx + lx, 0.26, cz - 0.95, 0.25, 0.2, 0.25);
  // item 9: butter lamps at the four ends of the walk (vetted clear of the votive stupas)
  lampBowl(B, cx - 8.9, cz);
  lampBowl(B, cx + 8.9, cz);
  lampBowl(B, cx - 8.9, cz - 1.2);
  lampBowl(B, cx + 8.9, cz - 1.2);
};

// ---- Week 4: Ratnaghar Chaitya (local +11, -35 -> scene 798.8, 197.6; clear of the NE lawn bed) ----

const week4 = (B) => {
  const cx = TX + 11,
    cz = TZ - 35;
  B.stone.ink(BRICK_D);
  B.stone.box(cx, 0.235, cz, 3.5, 0.175, 3.5);
  // the historic square unroofed shrine: four brick walls, 6.2 x 6.2 m outer, 0.5 m thick, 4.2 m tall
  B.stone.ink(BRICK);
  const wy = 2.48,
    wh = 2.13; // y 0.35..4.61, sunk into the plinth
  B.stone.box(cx, wy, cz - 2.85, 3.1, wh, 0.25);
  B.stone.box(cx, wy, cz + 2.85, 3.1, wh, 0.25);
  B.stone.box(cx - 2.85, wy, cz, 0.25, wh, 2.65);
  B.stone.box(cx + 2.85, wy, cz, 0.25, wh, 2.65);
  // the interior floor and the small central altar
  B.stone.ink(STONE_D);
  B.stone.box(cx, 0.425, cz, 2.6, 0.035, 2.6);
  B.stone.ink(PALE);
  B.stone.box(cx, 0.73, cz, 0.6, 0.28, 0.6);
  // the dark arched portal facing south (grand), and smaller open arches on the other three faces
  B.stone.ink(DARK);
  B.stone.box(cx, 1.93, cz + 3.03, 0.7, 1.52, 0.1);
  B.stone.box(cx, 3.55, cz + 3.03, 0.5, 0.1, 0.1);
  B.stone.box(cx, 3.73, cz + 3.03, 0.28, 0.08, 0.1);
  B.stone.box(cx, 1.9, cz - 3.03, 0.45, 1.0, 0.1);
  B.stone.box(cx, 2.98, cz - 3.03, 0.3, 0.08, 0.1);
  for (const s of [-1, 1]) {
    B.stone.box(cx + s * 3.03, 1.9, cz, 0.1, 1.0, 0.45);
    B.stone.box(cx + s * 3.03, 2.98, cz, 0.1, 0.08, 0.3);
  }
  B.stone.ink(PALE);
  for (const s of [-1, 1]) B.stone.box(cx + s * 0.85, 1.95, cz + 3.07, 0.12, 1.55, 0.08);
  B.stone.box(cx, 3.66, cz + 3.07, 1.0, 0.1, 0.08);
  // the stepped cornice and the gold roof corner markers
  B.stone.ink(STONE);
  B.stone.box(cx, 4.725, cz, 3.4, 0.145, 3.4);
  B.stone.box(cx, 4.955, cz, 3.55, 0.115, 3.55);
  B.gold.ink(GOLD);
  for (const sx of [-1, 1])
    for (const sz of [-1, 1])
      B.gold.loft(
        [
          [0.16, 5.07],
          [0.2, 5.22],
          [0.12, 5.5],
          [0, 5.75],
        ],
        6,
        cx + sx * 3.3,
        cz + sz * 3.3,
      );
};

// ---- Week 5: Ajapala Nigrodha Pillar (local +46, +5.2 -> scene 833.8, 237.8) ----

const week5 = (B) => {
  const cx = TX + 46,
    cz = TZ + 5.2;
  // the stepped plinth and the carved plaque base
  B.stone.ink(STONE);
  B.stone.box(cx, 0.21, cz, 0.8, 0.15, 0.8);
  B.stone.ink(PALE);
  B.stone.box(cx, 0.665, cz, 0.65, 0.335, 0.65);
  // the carved plaque on the north face, toward the east central path
  B.stone.ink(DARK);
  B.stone.box(cx, 0.685, cz - 0.67, 0.45, 0.235, 0.03);
  B.stone.ink(SAND);
  B.stone.box(cx, 0.42, cz - 0.68, 0.5, 0.03, 0.04);
  // the octagonal pale-sandstone shaft with two carved bands
  B.stone.ink(PALE);
  B.stone.loft(
    [
      [0.34, 0.97],
      [0.3, 1.4],
      [0.28, 3.7],
      [0.32, 3.8],
    ],
    8,
    cx,
    cz,
  );
  B.stone.ink(SAND);
  B.stone.loft(
    [
      [0.36, 1.7],
      [0.36, 1.82],
    ],
    8,
    cx,
    cz,
    false,
    true,
  );
  B.stone.loft(
    [
      [0.34, 2.8],
      [0.34, 2.92],
    ],
    8,
    cx,
    cz,
    false,
    true,
  );
  // the lotus capital, abacus and bud finial — top ~4.8 m above the plaza
  B.stone.ink(PALE);
  B.stone.loft(
    [
      [0.32, 3.8],
      [0.52, 3.98],
      [0.56, 4.18],
      [0.4, 4.36],
      [0.24, 4.46],
    ],
    8,
    cx,
    cz,
  );
  B.stone.box(cx, 4.54, cz, 0.45, 0.1, 0.45);
  B.stone.loft(
    [
      [0.2, 4.62],
      [0.24, 4.72],
      [0.12, 4.82],
      [0, 4.88],
    ],
    8,
    cx,
    cz,
  );
  // the paired low marble offering curb with its butter lamp, between the pillar and the path
  B.stone.ink(MARBLE);
  B.stone.box(cx, 0.2, cz - 1.35, 1.2, 0.14, 0.25);
  B.stone.ink(TERRA);
  B.stone.loft(
    [
      [0.12, 0.34],
      [0.16, 0.4],
      [0.13, 0.46],
      [0.08, 0.49],
    ],
    6,
    cx,
    cz - 1.35,
  );
  B.lamp.ink(FLAME);
  B.lamp.loft(
    [
      [0.04, 0.45],
      [0.065, 0.52],
      [0.03, 0.6],
      [0, 0.66],
    ],
    5,
    cx,
    cz - 1.35,
  );
};

// ---- Week 6: the Muchalinda Lotus Pond centrepiece (scene 786.5, 370.9, the surveyed open-water centre) ----
// WO-054 (Sprint 2, issue #55): smooth-normal sculpted upgrade — the coiled Naga throne, the seated
// dhyana-mudra Buddha, the seven-hooded cobra canopy and the lotus clusters are THREE lathe/torus/sphere
// geometries and elliptical-section CatmullRom tubes whose smooth vertex normals merge into the same
// stone/gold builders (still 3 draw calls + 2 shadow casters). Exact anchors unchanged: plinth foundation
// -2.0, water plane WL = -1.6, ghat treads to -1.65, lotus pads flush at -1.59. Local +Z is the north-facing
// front (toward the temple); the Naga rises at world +Z, behind the Buddha's back.

const week6 = (B) => {
  const px = POND[0],
    pz = POND[1],
    F = frame(px, pz, Math.PI), // the Buddha faces north (-z), back toward the Mahabodhi Temple
    FM = new THREE.Matrix4().makeRotationY(Math.PI).setPosition(px, 0, pz), // F's local -> world matrix
    mat4 = (x, y, z, rx = 0, ry = 0, rz = 0, sx = 1, sy = 1, sz = 1) =>
      new THREE.Matrix4().compose(
        new THREE.Vector3(x, y, z),
        new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)),
        new THREE.Vector3(sx, sy, sz),
      ),
    M = (lx, ly, lz, rx = 0, ry = 0, rz = 0, sx = 1, sy = 1, sz = 1) =>
      new THREE.Matrix4().multiplyMatrices(FM, mat4(lx, ly, lz, rx, ry, rz, sx, sy, sz)),
    W3 = (lx, ly, lz) => {
      const [x, z] = F.pt(lx, lz);
      return [x, ly, z];
    };
  // the carved circular grey-sandstone stepped water plinth, r = 4.6 m, y = -2.0..1.8: the base course reaches
  // below the real stenciled water plane (engine.js WL = -1.6), so the island rises solidly out of the water
  // with no air gap from low angles; the upper steps and the Buddha height are unchanged
  B.stone.ink(GREY);
  B.stone.loft(
    [
      [4.6, -2.0],
      [4.6, 0.3],
    ],
    16,
    px,
    pz,
    false,
    true,
  );
  B.stone.loft(
    [
      [3.9, 0.3],
      [3.9, 1.0],
    ],
    16,
    px,
    pz,
    false,
    true,
  );
  B.stone.ink(GREY_D);
  B.stone.loft(
    [
      [3.2, 1.0],
      [3.2, 1.8],
    ],
    16,
    px,
    pz,
    false,
    true,
  );
  // WO-054 item 5: carved recessed water-step lotus moulding around the plinth top rim (y = 1.55..1.85) and
  // the lower base (y = -1.7..-1.3, straddling the waterline) — double-bead profiles sunk into the walls
  lathe(
    B.stone,
    [
      [3.16, 1.55],
      [3.36, 1.61],
      [3.36, 1.67],
      [3.24, 1.71],
      [3.36, 1.75],
      [3.36, 1.81],
      [3.16, 1.85],
    ],
    24,
    PALE,
    mat4(px, 0, pz),
  );
  lathe(
    B.stone,
    [
      [4.56, -1.7],
      [4.74, -1.64],
      [4.74, -1.56],
      [4.62, -1.5],
      [4.74, -1.44],
      [4.74, -1.36],
      [4.56, -1.3],
    ],
    28,
    PALE,
    mat4(px, 0, pz),
  );

  // WO-054 item 2: the coiled serpent throne — three plump, tightly stacked bronze-patina coils (tube
  // r ~0.38 m, ring radii 2.15 -> 1.95 -> 1.75 m, rising y = 1.8..3.1) around a domed body mass that seats
  // the Buddha
  smooth(B.gold, new THREE.TorusGeometry(2.15, 0.38, 12, 32), NAGA, mat4(px, 2.12, pz, Math.PI / 2));
  smooth(B.gold, new THREE.TorusGeometry(1.95, 0.38, 12, 32), NAGA_M, mat4(px, 2.42, pz, Math.PI / 2));
  smooth(B.gold, new THREE.TorusGeometry(1.75, 0.38, 12, 32), NAGA_L, mat4(px, 2.72, pz, Math.PI / 2));
  lathe(
    B.gold,
    [
      [0, 1.78],
      [1.72, 1.78],
      [1.6, 2.2],
      [1.42, 2.65],
      [1.15, 2.95],
      [0.8, 3.1],
      [0.4, 3.15],
      [0, 3.17],
    ],
    20,
    NAGA_D,
    mat4(px, 0, pz),
  );

  // the sculpted tapering serpent body rising cleanly behind the Buddha's back (world +z, away from his
  // north-facing front), subtle banded patina, sprouting the hood fan at y ~5.9
  flute(
    B.gold,
    [
      [px, 2.7, pz + 1.5],
      [px, 3.6, pz + 1.44],
      [px, 4.5, pz + 1.3],
      [px, 5.25, pz + 1.08],
      [px, 5.78, pz + 0.9],
      [px, 5.95, pz + 0.85],
    ],
    16,
    12,
    prof1d([
      [0, 0.36],
      [0.35, 0.3],
      [0.7, 0.22],
      [1, 0.13],
    ]),
    prof1d([
      [0, 0.36],
      [0.35, 0.3],
      [0.7, 0.22],
      [1, 0.13],
    ]),
    (t) => (Math.sin(t * 34) > 0.55 ? NAGA_L : NAGA_M),
  );

  // WO-054 item 4: the iconic seven-hooded cobra canopy — smooth, curved, flared blades with flattened wide
  // oval cross-sections fanning in a regal protective mandala halo behind the Buddha's head, arching over and
  // slightly forward. Total width ~3.8 m, the centre tip peaking at y ~7.2; deep weathered bronze-green
  // exterior with warm antique-gold inner hood rim/rib accents
  for (let k = 0; k < 7; k++) {
    const phi = (k - 3) * (Math.PI / 7.2), // fan angles: -75..+75 degrees
      sp = Math.sin(phi),
      cp = Math.cos(phi);
    flute(
      B.gold,
      [
        [px + 0.1 * sp, 5.8, pz + 0.88],
        [px + 0.55 * sp, 6.3 + 0.25 * cp, pz + 0.62],
        [px + 1.15 * sp, 6.55 + 0.55 * cp, pz + 0.3],
        [px + 1.7 * sp, 5.88 + 1.24 * cp, pz + 0.02],
        [px + 1.85 * sp, 5.8 + 1.3 * cp, pz - 0.14],
      ],
      14,
      10,
      prof1d([
        [0, 0.09],
        [0.35, 0.24],
        [0.7, 0.4],
        [0.9, 0.34],
        [1, 0.1],
      ]),
      prof1d([
        [0, 0.07],
        [0.5, 0.1],
        [0.85, 0.09],
        [1, 0.05],
      ]),
      (t, a) => {
        const s = Math.sin(a); // a = -PI/2 faces front (-z): the concave inner hood face
        if (s < -0.2 && (t > 0.72 || s < -0.85)) return BRASS; // antique-gold inner rim & centre rib
        if (t < 0.15) return HOOD_D; // shadowed root
        return k % 2 ? HOOD : HOOD_L;
      },
    );
  }

  // WO-054 item 3: the graceful seated meditating Buddha (warm burnished bronze-gold 0xc8a048), sitting
  // comfortably atop the top serpent coil at y = 3.05..6.1, facing north toward the temple
  lathe(
    B.gold,
    [
      [0, 2.98],
      [0.9, 2.98],
      [1.5, 2.98],
      [1.6, 3.04],
      [1.58, 3.3],
      [1.35, 3.48],
      [1.0, 3.6],
      [0.6, 3.68],
      [0, 3.72],
    ],
    20,
    BUDDHA,
    M(0, 0, 0, 0, 0, 0, 1, 1, 0.8),
  ); // the broad crossed legs (padmasana), skirt sunk into the top coil
  blob(B.gold, BUDDHA, M(1.05, 3.3, 0.75, 0, -0.5, 0, 0.42, 0.2, 0.26)); // the crossed knees
  blob(B.gold, BUDDHA, M(-1.05, 3.3, 0.75, 0, 0.5, 0, 0.42, 0.2, 0.26));
  lathe(
    B.gold,
    [
      [0, 3.56],
      [0.52, 3.58],
      [0.58, 3.82],
      [0.54, 4.05],
      [0.64, 4.35],
      [0.76, 4.62],
      [0.8, 4.82],
      [0.72, 4.98],
      [0.5, 5.08],
      [0.24, 5.14],
      [0, 5.16],
    ],
    18,
    BUDDHA,
    M(0, 0, 0, 0, 0, 0, 1, 1, 0.82),
  ); // the tapered waist & broad rounded shoulders
  // the draped robe contour: a diagonal fold across the chest
  flute(
    B.gold,
    [W3(-0.5, 4.9, 0.5), W3(-0.28, 4.6, 0.62), W3(0, 4.3, 0.56), W3(0.26, 4.05, 0.43), W3(0.46, 3.86, 0.29)],
    10,
    6,
    0.05,
    0.05,
    () => BRASS,
  );
  // the curved arms descending into dhyana mudra — hands folded palm-up inside the lap
  for (const s of [-1, 1]) {
    flute(
      B.gold,
      [W3(s * 0.7, 4.86, 0.04), W3(s * 0.84, 4.34, 0.1), W3(s * 0.86, 4.0, 0.22), W3(s * 0.58, 3.82, 0.38), W3(s * 0.2, 3.78, 0.44)],
      12,
      10,
      prof1d([
        [0, 0.16],
        [0.5, 0.13],
        [1, 0.085],
      ]),
      prof1d([
        [0, 0.16],
        [0.5, 0.13],
        [1, 0.085],
      ]),
      () => BUDDHA,
    );
    blob(B.gold, BUDDHA, M(s * 0.14, 3.77 + (s > 0 ? 0.05 : 0), 0.44, 0, 0, 0, 0.15, 0.055, 0.11)); // the folded hands
  }
  // the serene oval head, elongated ears, curved hair cap and the distinct ushnisha topknot
  lathe(
    B.gold,
    [
      [0, 5.12],
      [0.17, 5.16],
      [0.25, 5.26],
      [0.31, 5.4],
      [0.33, 5.54],
      [0.31, 5.66],
      [0.25, 5.78],
      [0.14, 5.86],
      [0, 5.89],
    ],
    16,
    BUDDHA,
    M(0, 0, 0, 0, 0, 0, 1, 1, 0.95),
  );
  lathe(
    B.gold,
    [
      [0.3, 5.58],
      [0.345, 5.64],
      [0.335, 5.74],
      [0.27, 5.84],
      [0.15, 5.9],
      [0, 5.92],
    ],
    16,
    HAIR,
    M(0, 0, 0, 0, 0, 0, 1, 1, 0.95),
  ); // the curved hair cap
  lathe(
    B.gold,
    [
      [0, 5.88],
      [0.11, 5.9],
      [0.135, 5.98],
      [0.08, 6.06],
      [0, 6.1],
    ],
    12,
    BUDDHA,
    M(0, 0, 0, 0, 0, 0, 1, 1, 0.95),
  ); // the ushnisha topknot
  for (const s of [-1, 1]) blob(B.gold, BUDDHA, M(s * 0.31, 5.4, 0.02, 0, 0, s * 0.12, 0.045, 0.15, 0.03)); // elongated ears
  blob(B.gold, BUDDHA, M(0, 5.42, 0.3, 0, 0, 0, 0.05, 0.075, 0.045)); // the nose
  // the north-bank ghat (WO-046): a landing whose foundation reaches below the real water plane (WL = -1.6) and
  // eight sandstone treads descending from y = +0.55 right into the water at y = -1.65 across scene
  // z = 327.0..331.4, at the pond's real north bank edge (the surveyed waterline lies at z ~325.8), with the low
  // twin lantern piers
  B.stone.ink(STONE);
  B.stone.box(px, -0.675, 325.7, 2.2, 1.225, 1.3); // landing foundation y = -1.9..+0.55
  for (let k = 0; k < 8; k++) {
    const top = 0.55 - (k + 1) * 0.275;
    B.stone.ink(k % 2 ? STONE : STONE_D);
    B.stone.box(px, (top - 2.0) / 2, 327.0 + (k + 0.5) * 0.55, 1.8, (top + 2.0) / 2, 0.295); // foundation bottom -2.0
  }
  for (const s of [-1, 1]) {
    const lx = px + s * 2.6;
    B.stone.ink(STONE);
    B.stone.box(lx, -0.45, 326.5, 0.28, 1.45, 0.28); // pier base y = -1.9..1.0
    B.stone.box(lx, 1.07, 326.5, 0.36, 0.07, 0.36);
    B.lamp.ink(LANTERN);
    B.lamp.box(lx, 1.36, 326.5, 0.2, 0.22, 0.2);
    B.stone.ink(STONE);
    B.stone.box(lx, 1.63, 326.5, 0.26, 0.05, 0.26);
  }
  // WO-054 item 5: lush multi-pad floating lotus clusters replacing the 18 isolated dots — 11 clusters ringing
  // the plinth at r = 5.6..8.2 m plus 4 drifting nearer the north ghat corners. Each cluster has 3-5 broad
  // notched lily pads flush on the water at y = -1.59 and 1-2 blooming multi-petal pink/white blossoms
  // (y = -1.56..-1.32). Placement is deterministic (a fixed hash, no Math.random)
  const rnd = (i) => {
    const x = Math.sin(i * 127.1 + 311.7) * 43758.5453;
    return x - Math.floor(x);
  };
  const pad = (x, z, r, rot, ci) =>
    lathe(
      B.stone,
      [
        [0, -1.592],
        [r * 0.6, -1.59],
        [r * 0.95, -1.586],
        [r, -1.582],
        [r, -1.574],
        [r * 0.9, -1.576],
        [0, -1.58],
      ],
      12,
      GREENS[ci % 3],
      mat4(x, 0, z),
      rot,
      Math.PI * 2 - 0.7,
    ); // the classic radial notch
  const petalM = (x, y, z, a, tilt, len, sx, sy, sz) => {
    const m = mat4(x, y, z, 0, Math.PI / 2 - a, 0);
    m.multiply(new THREE.Matrix4().makeRotationX(tilt));
    m.multiply(new THREE.Matrix4().makeTranslation(0, len, 0));
    m.multiply(new THREE.Matrix4().makeScale(sx, sy, sz));
    return m;
  };
  const blossom = (x, z, hex, seed) => {
    for (let i = 0; i < 8; i++)
      blob(B.stone, hex, petalM(x, -1.56, z, (i / 8) * Math.PI * 2 + seed, 0.95, 0.16, 0.085, 0.16, 0.032), 6, 4);
    for (let i = 0; i < 6; i++)
      blob(B.stone, hex === PINK ? BLOSSOM : PINK, petalM(x, -1.56, z, (i / 6) * Math.PI * 2 + seed + 0.4, 0.55, 0.13, 0.07, 0.13, 0.03), 6, 4);
    blob(B.stone, LOTUS_HEART, mat4(x, -1.5, z, 0, 0, 0, 0.055, 0.06, 0.055), 6, 4);
  };
  const cluster = (x, z, seed) => {
    const nPads = 3 + Math.floor(rnd(seed * 3 + 1) * 3),
      nFlowers = 1 + Math.floor(rnd(seed * 5 + 2) * 2);
    for (let i = 0; i < nPads; i++) {
      const a = rnd(seed * 7 + i * 13) * Math.PI * 2,
        d = 0.3 + rnd(seed * 11 + i * 17) * 0.6;
      let fx = x + Math.cos(a) * d,
        fz = z + Math.sin(a) * d;
      const dx = fx - px,
        dz = fz - pz,
        dist = Math.hypot(dx, dz);
      if (dist < 5.5) {
        // keep every pad clear of the plinth wall and its moulding
        const kk = 5.5 / (dist || 1);
        fx = px + dx * kk;
        fz = pz + dz * kk;
      }
      pad(fx, fz, 0.42 + rnd(seed * 13 + i * 19) * 0.22, rnd(seed * 17 + i * 23) * Math.PI * 2, seed + i);
    }
    for (let i = 0; i < nFlowers; i++) {
      const a = rnd(seed * 23 + i * 29) * Math.PI * 2,
        d = rnd(seed * 31 + i * 37) * 0.3;
      blossom(x + Math.cos(a) * d, z + Math.sin(a) * d, i % 2 ? PINK : BLOSSOM, rnd(seed * 41 + i * 43) * Math.PI * 2);
    }
  };
  for (let i = 0; i < 11; i++) {
    const a = (i / 11) * Math.PI * 2 + 0.35,
      r = 5.6 + rnd(i * 43 + 7) * 2.6;
    cluster(px + Math.cos(a) * r, pz + Math.sin(a) * r, i + 1);
  }
  for (const [dx, dz, seed] of [
    [-4.2, -38.4, 101],
    [4.2, -38.4, 102],
    [-6.8, -34.4, 103],
    [6.8, -34.4, 104],
  ])
    cluster(px + dx, pz + dz, seed);
};

// ---- Week 7: Rajayatana Tree Shrine (local +20, +25 -> scene 807.8, 257.6) ----

const week7 = (B) => {
  const cx = TX + 20,
    cz = TZ + 25;
  // the curved octagonal stone pedestal, r = 3.2 m, h = 0.75 m
  B.stone.ink(STONE);
  B.stone.loft(
    [
      [3.2, 0.06],
      [3.2, 0.5],
      [3.05, 0.62],
    ],
    8,
    cx,
    cz,
    false,
    true,
  );
  B.stone.ink(PALE);
  B.stone.loft(
    [
      [3.05, 0.62],
      [3.05, 0.81],
    ],
    8,
    cx,
    cz,
    false,
    true,
  );
  // the spreading sacred tree: trunk, root flares and a multi-lobed rich green canopy
  B.stone.ink(TRUNK);
  B.stone.loft(
    [
      [0.42, 0.81],
      [0.34, 1.6],
      [0.28, 2.6],
      [0.22, 3.3],
    ],
    7,
    cx,
    cz,
  );
  for (const [dx, dz] of [
    [1, 0],
    [-1, 0],
    [0, 1],
    [0, -1],
  ])
    B.stone.loft(
      [
        [0.16, 0.81],
        [0.1, 1.15],
        [0.05, 1.35],
      ],
      5,
      cx + dx * 0.55,
      cz + dz * 0.55,
    );
  const LOBES = [
    [0, 4.3, 0, 2.3],
    [1.9, 4.0, 0.6, 1.7],
    [-1.9, 4.0, -0.6, 1.7],
    [0.6, 4.1, -1.9, 1.6],
    [-0.6, 4.1, 1.9, 1.6],
    [1.2, 4.9, -1.2, 1.5],
    [-1.2, 4.9, 1.2, 1.5],
  ];
  for (let i = 0; i < LOBES.length; i++) {
    const [dx, dy, dz, r] = LOBES[i];
    B.stone.ink(GREENS[i % 3]);
    B.stone.loft(
      [
        [r, dy - r * 0.55],
        [r * 1.04, dy],
        [r * 0.7, dy + r * 0.5],
        [0, dy + r * 0.8],
      ],
      8,
      cx + dx,
      cz + dz,
    );
  }
  // the dark offering plaque on the north side of the pedestal, with a gilt top trim, and the warm lamp
  B.stone.ink(DARK);
  B.stone.box(cx, 1.35, cz - 2.75, 0.35, 0.5, 0.08);
  B.gold.ink(GOLD);
  B.gold.box(cx, 1.88, cz - 2.75, 0.38, 0.03, 0.1);
  lampBowl(B, cx + 2.3, cz, 0.81);
};

// ---- item 8: the East Outer shoe-drop & security pavilions (local +68.5, +/-11.5) ----
// ---- item 9 (cont.): the East Gate approach lanterns ----

const eastGate = (B) => {
  const pavilion = (cx, cz) => {
    B.stone.ink(STONE);
    B.stone.box(cx, 0.21, cz, 2.3, 0.15, 1.6);
    B.stone.ink(PALE);
    for (const sx of [-1.9, 0, 1.9])
      for (const sz of [-1.15, 1.15])
        B.stone.loft(
          [
            [0.15, 0.36],
            [0.13, 2.5],
            [0.16, 2.56],
          ],
          6,
          cx + sx,
          cz + sz,
        );
    // the low terracotta tiled hip roof, stepped
    B.stone.ink(TERRA);
    B.stone.box(cx, 2.65, cz, 2.6, 0.09, 1.9);
    B.stone.box(cx, 2.83, cz, 2.2, 0.09, 1.55);
    B.stone.box(cx, 3.01, cz, 1.7, 0.09, 1.15);
    B.stone.box(cx, 3.19, cz, 1.1, 0.09, 0.7);
    B.stone.box(cx, 3.35, cz, 0.5, 0.07, 0.32);
    // the shoe-rack benches and the small dark sign board on the gate side
    B.stone.ink(WOOD);
    B.stone.box(cx, 0.55, cz - 0.7, 1.7, 0.06, 0.3);
    B.stone.box(cx, 0.85, cz - 0.7, 1.7, 0.06, 0.3);
    for (const sx of [-1.5, 1.5]) B.stone.box(cx + sx, 0.45, cz - 0.7, 0.06, 0.2, 0.25);
    B.stone.ink(DARK);
    B.stone.box(cx - 2.0, 1.6, cz, 0.06, 0.35, 0.5);
  };
  pavilion(TX + 68.5, TZ - 11.5); // scene 856.3, 221.1
  pavilion(TX + 68.5, TZ + 11.5); // scene 856.3, 244.1
  // walkway lanterns flanking the East Gate approach: two inside the wall on the plaza, four outside on the ground
  lampPost(B, TX + 58.5, TZ - 3.5);
  lampPost(B, TX + 58.5, TZ + 3.5);
  for (const lx of [74, 79]) for (const s of [-1, 1]) lampPost(B, TX + lx, TZ + s * 4.5, -0.05);
};

// ---- shaders: one world-space vertex shader serves all three materials ----

const VS = `
attribute vec3 aCol;
varying vec3 vP, vN, vCol;
void main() {
  vP = position;
  vN = normal;
  vCol = aCol;
  gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.);
}
`;

// opaque stone / brick / foliage: the vertex colour under lit(), with branchless multi-octave world-space
// ns() sandstone/brick weathering (WO-070): macro stains, fine grain and faint masonry coursing replace the
// old blocky per-cell hash, a distance-faded micro-normal from offset noise reads lets raking sun catch the
// carved relief, and varied roughness plus analytic height/contact AO ground the shrine plinths on the
// courtyard. Every ns() sample sits at the top level of main() — no texture2D in any branch or loop
const STONE_FS = `
varying vec3 vP, vN, vCol;
void main() {
  vec3 N = normalize(vN);
  N *= dot(N, uCam - vP) < 0. ? -1. : 1.;
  vec4 n1 = ns(vP.xz * 0.09 + vP.y * 0.07); // macro weathering
  vec4 n2 = ns(vP.xz * 0.65 + vP.y * 0.55); // fine grain
  float course = sin(vP.y * 8.5 + n1.r * 1.6); // faint horizontal masonry coursing
  // offset reads of the fine-grain field: a branchless micro-normal, faded out with distance so far
  // walls never alias into noise
  float sx = ns(vP.xz * 0.65 + vP.y * 0.55 + vec2(0.02, 0.0)).r - n2.r;
  float sz = ns(vP.xz * 0.65 + vP.y * 0.55 + vec2(0.0, 0.02)).r - n2.r;
  float sy = ns(vP.xz * 0.65 + (vP.y + 0.03) * 0.55).r - n2.r;
  float nr = 1.0 - smoothstep(18.0, 95.0, length(uCam - vP));
  N = normalize(N + vec3(sx, sy, sz) * (0.18 * nr));
  float ro = clamp(0.76 + 0.16 * n2.r - 0.10 * smoothstep(0.55, 0.85, n1.g), 0.62, 0.94);
  float ao = mix(0.68, 1.0, smoothstep(0.0, 1.8, vP.y)) * mix(0.84, 1.0, clamp(N.y * 0.5 + 0.5, 0.0, 1.0));
  vec3 a = vCol * (0.92 + 0.08 * n1.g + 0.06 * n2.r + 0.03 * course);
  vec3 o = lit(a, N, vP, ro, 0.0, 0.04, ao);
  gl_FragColor = vec4(max(o, vec3(0.0)), 1.0);
}
`;

// gilt brass, gold finials and the golden-bronze Buddha / Naga: lit() with a high metal share so the albedo
// tints the specular, the lotuses.js gold recipe. WO-070: a hammered-gilt micro-normal from offset ns()
// reads (distance-faded, top level of main()) and varied roughness, so the metal glints richly under sky
// and sun
const GOLD_FS = `
varying vec3 vP, vN, vCol;
void main() {
  vec3 N = normalize(vN);
  N *= dot(N, uCam - vP) < 0. ? -1. : 1.;
  vec4 n2 = ns(vP.xz * 0.9 + vP.y * 0.7); // the hammered-gilt grain
  float sx = ns(vP.xz * 0.9 + vP.y * 0.7 + vec2(0.02, 0.0)).g - n2.g;
  float sz = ns(vP.xz * 0.9 + vP.y * 0.7 + vec2(0.0, 0.02)).g - n2.g;
  float sy = ns(vP.xz * 0.9 + (vP.y + 0.025) * 0.7).g - n2.g;
  float nr = 1.0 - smoothstep(18.0, 95.0, length(uCam - vP));
  N = normalize(N + vec3(sx, sy, sz) * (0.08 * nr));
  float ro = clamp(0.24 + 0.18 * n2.g, 0.18, 0.44);
  vec3 o = lit(vCol, N, vP, ro, 0.82, 0.5, 0.9);
  gl_FragColor = vec4(max(o, vec3(0.0)), 1.0);
}
`;

// the warm emissive mesh: every butter-lamp flame and lantern. Subtle in daylight, rich magical amber at dusk
// via uNight, with a soft position-phased flicker driven by the shared uTime clock updateMahabodhiComplex advances
const LAMP_FS = `
varying vec3 vP, vN, vCol;
void main() {
  vec3 N = normalize(vN);
  N *= dot(N, uCam - vP) < 0. ? -1. : 1.;
  float fl = 0.78 + 0.22 * sin(uTime * 6.7 + vP.x * 0.9 + vP.z * 1.3) * sin(uTime * 2.9 + vP.z * 0.7 - vP.x * 0.5);
  vec3 o = vCol * (0.32 + 1.5 * uNight) * fl;
  o += lit(vCol * 0.18, N, vP, 0.7, 0.0, 0.06, 0.9) * (1.0 - 0.85 * uNight);
  gl_FragColor = vec4(max(o, vec3(0.0)), 1.0);
}
`;

// one shared flicker clock (the prayer-flags / lotuses pattern) and the three materials, made once
const clock = { uTime: { value: 0 } };
let stoneMat = null,
  goldMat = null,
  lampMat = null;
const stoneMaterial = () => (stoneMat ??= mat(VS, COMMON + STONE_FS, {}, { side: 2 }));
const goldMaterial = () => (goldMat ??= mat(VS, COMMON + GOLD_FS, {}, { side: 2 }));
const lampMaterial = () => (lampMat ??= mat(VS, COMMON + LAMP_FS, { uTime: clock.uTime }, { side: 2 }));

// WO-046 (Tier 4C): sun shadows. js/engine.js keeps its DEPTH fragment shader private; a shadow map never looks
// at colour, so the same one line serves (the glb.js pattern). Geometry is baked in world space and every mesh
// stands at the origin, so this vertex shader serves the shadow cameras as-is.
const DEPTH_FS = 'void main(){gl_FragColor=vec4(1.);}';
const SHADOW_VS = 'void main(){gl_Position=projectionMatrix*viewMatrix*vec4(position,1.);}';
let depthMat = null;
const depthMaterial = () => (depthMat ??= mat(SHADOW_VS, DEPTH_FS, {}, { side: 2 }));

// ---- the three merged meshes, baked in world space and standing at the origin ----

const meshes = [],
  casters = [];
const addMesh = (b, material, name) => {
  if (!b.p.length) return null;
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(b.p, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(b.n, 3));
  g.setAttribute('aCol', new THREE.Float32BufferAttribute(b.c, 3));
  g.computeBoundingSphere();
  const m = new THREE.Mesh(g, material);
  m.name = name;
  m.matrixAutoUpdate = false;
  scene.add(m);
  meshes.push(m);
  return m;
};

// a depth-only sun-shadow caster sharing the visible mesh's geometry (WO-046); hidden with the complex
const addCaster = (mesh, name) => {
  const m = new THREE.Mesh(mesh.geometry, depthMaterial());
  m.name = name;
  m.matrixAutoUpdate = false;
  shadowScene.add(m);
  casters.push(m);
};

let built = false;
export function initMahabodhiComplex() {
  if (built) return;
  built = true;
  const B = { stone: builder(), gold: builder(), lamp: builder() };
  week1(B);
  week2(B);
  week3(B);
  week4(B);
  week5(B);
  week6(B);
  week7(B);
  eastGate(B);
  const stone = addMesh(B.stone, stoneMaterial(), 'mahabodhi complex: stone & brick');
  const gold = addMesh(B.gold, goldMaterial(), 'mahabodhi complex: gilt bronze');
  addMesh(B.lamp, lampMaterial(), 'mahabodhi complex: butter lamps'); // the flames stay out of shadowScene
  if (stone) addCaster(stone, 'mahabodhi complex: stone shadow');
  if (gold) addCaster(gold, 'mahabodhi complex: gold shadow');
  if (casters.length) shadowsDirty();
}

// Advances the shared flicker clock softly and hides the whole complex once the eye is past CULL metres from
// the Mahabodhi Temple, so distant horizon shots stay clean and fast.
let lastVis = null;
export function updateMahabodhiComplex(dt, eye) {
  clock.uTime.value += dt || 0;
  if (!eye || !meshes.length) return;
  const vis = Math.hypot(eye.x - TX, eye.y - 8, eye.z - TZ) < CULL;
  if (vis !== lastVis) {
    lastVis = vis;
    if (casters.length) shadowsDirty(); // a stale shadow map must not keep the hidden complex's shadow
  }
  for (const m of meshes) m.visible = vis;
  for (const m of casters) m.visible = vis;
}
