// WO-063 (Sprint 2 — Cultural & Sacred Authenticity, ticket #64): the freestanding colossal Great Buddha
// Statue of Bodh Gaya — a seated Buddha in DHYANA MUDRA (both arms descending along the sides, hands folded
// palm-up in the centre of the lap; NOT bhumisparsha, NOT a relief stele) on a sculpted double-lotus cushion,
// with the 10 principal disciples standing on carved plinths round the red-sandstone plaza, facing inward.
//
// Monument bands (metres, world y): page.js keeps the circular plaza, perimeter railing and the stepped
// red-sandstone pedestal base y = 0.08..4.5; this module builds the lotus cushion y = 4.5..7.0 (waisted drum,
// 18 downward-curving lower petals y ~4.4..5.5, 18 outward-curving upper petals y ~5.5..6.9) and the figure
// y = 7.0..25.0 (crossed padmasana legs spanning ~10.6 m across Z, sanghati robe ridge over the left shoulder,
// dhyana hands at x ~+2.2 / y ~9.1 / z 0, serene head with elongated ears, dark curled hair cap rising into
// the ushnisha peaking at y = 25.0), facing EAST +X toward the approach plaza. The 10 disciples (5 north,
// 5 south, ~4.1-4.4 m tall incl. plinth) stand on an arc of radius 15.5 m, turned inward.
//
// The scene holds NO THREE.Light, so both materials are mat() shaders built on COMMON + lit()
// (js/shade/common.js via js/glsl.js), the same pattern as mahabodhi-complex.js and poles.js. Zero
// texture2D/dFdx/dFdy inside any branch or loop (the Windows ANGLE rule): the sandstone grain, horizontal
// coursing and the hair's snail-shell curls are branchless top-level ns() reads, and the only branch is the
// viewer-facing normal ternary every double-sided engine material uses. A soft warm dusk uplight driven by
// uNight fades in from y = 25.0 down to the pedestal (max ~0.35, so the face never blows out).
//
// Smooth normals: every part is a THREE primitive (LatheGeometry, TubeGeometry over CatmullRomCurve3,
// sculpted SphereGeometry, TorusGeometry) or a small parametric petal grid with computeVertexNormals();
// parts are baked in world space with per-vertex aCol colours and merged with the vendored
// BufferGeometryUtils.mergeGeometries() into TWO draw calls — sandstone (cushion, figure, disciples) and
// dark hair (cap, ushnisha).
//
// WO-068 (perf & polish sweep): the hair cap is now a parametric dome whose rim arcs from the centre of
// the forehead down round the temples to the nape (no more straight horizontal cap brim), and the face
// gained soft arcing brow ridges, calm downcast closed eyes, a seam-free nose bridge and a faint lip
// line — parametric strips that hug the head surface and taper to nothing at both ends, so no hard
// intersection seam remains on the forehead. Still TWO draw calls, well under 20k tris. Both join shadowScene as depth-only sun-shadow casters sharing their geometry
// (the glb.js / WO-046 pattern) with shadowsDirty() marked, and the whole monument hides past 1400 m.
//
// Coordinates: map point (-191.4, -823.6) -> scene (BX, 0, BZ) with z = -north; geometry is baked in world
// space and each mesh stands at the origin. Local build space below has +X = east (the facing direction),
// +Y = up, +Z = south, origin at the pedestal centre; world y equals local y.
//
// Exports (wired into mods.* in page.js): initGreatBuddha(), updateGreatBuddha(dt, eye).

import * as THREE from 'three';
import { mat, scene, shadowScene, shadowsDirty } from '../../engine.js';
import { COMMON } from '../../glsl.js';
import { mergeGeometries } from '../../../lib/jsm/utils/BufferGeometryUtils.js';

const BX = -191.4, // scene x (east) of the monument centre
  BZ = 823.6, // scene z (-north) of it
  CULL = 1400; // metres from the monument — the whole group hides beyond this

// palette (linearised through THREE.Color, the lotuses.js convention): warm weathered pale buff / pink-cream
// Chunar sandstone for the figure, warm ochre buff for the lotus, greyer sandstone for the disciples,
// red sandstone plinths tying into the plaza, dark weathered charcoal-brown for the hair
const hexCol = (hex) => {
  const c = new THREE.Color(hex);
  return [c.r, c.g, c.b];
};
const BUDDHA = hexCol(0xdcc4ab),
  BUDDHA_D = hexCol(0xd2b899), // the sanghati robe ridges, a touch deeper for definition
  LOTUS = hexCol(0xd4b493),
  LOTUS_D = hexCol(0xcaa884),
  DISC = hexCol(0xc9b299),
  DISC_D = hexCol(0xbfae95),
  PLINTH = hexCol(0xa67a63),
  HAIR = hexCol(0x3d342c);

// ---- geometry helpers: every part is an indexed geometry with position + normal + aCol ----

// prepare() drops uv, bakes the vertex colour into aCol and applies the optional matrix (three.js transforms
// the normals by the normal matrix, so non-uniform sculpt scales stay correctly lit), then collects the part.
const prepare = (list, g, rgb, m) => {
  g.deleteAttribute('uv');
  if (m) g.applyMatrix4(m);
  const n = g.attributes.position.count,
    a = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) (a[i * 3] = rgb[0]), (a[i * 3 + 1] = rgb[1]), (a[i * 3 + 2] = rgb[2]);
  g.setAttribute('aCol', new THREE.BufferAttribute(a, 3));
  list.push(g);
};

// a compose matrix: translate (px, py, pz), turn ry about Y, scale (sx, sy, sz)
const M4 = (px, py, pz, sx = 1, sy = 1, sz = 1, ry = 0) =>
  new THREE.Matrix4().compose(
    new THREE.Vector3(px, py, pz),
    new THREE.Quaternion().setFromEuler(new THREE.Euler(0, ry, 0)),
    new THREE.Vector3(sx, sy, sz),
  );

// a smooth surface of revolution about the vertical axis through (px, pz): prof is [[r, y], ...] bottom to
// top; sx/sz sculpt the circular section into an ellipse (the torso and head are deeper than they are wide)
const lathe = (list, rgb, prof, seg, px = 0, py = 0, pz = 0, sx = 1, sz = 1) => {
  const g = new THREE.LatheGeometry(
    prof.map(([r, y]) => new THREE.Vector2(r, y)),
    seg,
  );
  prepare(list, g, rgb, M4(px, py, pz, sx, 1, sz));
};

// a smooth round tube through [x, y, z] points on a Catmull-Rom curve (arms, robe ridges, ears, thighs)
const tube = (list, rgb, pts, r, seg = 16, rad = 8) => {
  const curve = new THREE.CatmullRomCurve3(pts.map((p) => new THREE.Vector3(p[0], p[1], p[2])));
  prepare(list, new THREE.TubeGeometry(curve, seg, r, rad, false), rgb);
};

// a sculpted ellipsoid centred at (px, py, pz) with radii (rx, ry, rz)
const blob = (list, rgb, px, py, pz, rx, ry, rz, w = 16, h = 12) => {
  prepare(list, new THREE.SphereGeometry(1, w, h), rgb, M4(px, py, pz, rx, ry, rz));
};

// a horizontal torus ring at height py (collar folds): three.js tori lie in the XY plane, so pre-rotate
const ring = (list, rgb, R, r, py, sx = 1, sz = 1) => {
  const g = new THREE.TorusGeometry(R, r, 8, 20);
  g.rotateX(Math.PI / 2);
  prepare(list, g, rgb, M4(0, py, 0, sx, 1, sz));
};

// ---- the head surface, shared by the head lathe and every facial feature (WO-068) ----

// the serene oval head's profile [r, y] bottom to top — one constant, so the facial ridges and the hair
// cap can hug the exact surface the lathe builds (HEAD_SX/HEAD_SZ sculpt it deeper than it is wide)
const HEAD_PROF = [
    [1.0, 18.75],
    [1.42, 19.5],
    [1.68, 20.4],
    [1.76, 21.3],
    [1.6, 22.1],
    [1.12, 22.7],
    [0.5, 23.05],
    [0, 23.15],
  ],
  HEAD_SX = 1.02,
  HEAD_SZ = 0.94;

// the head's radius at height y (linear between profile points, clamped at both ends)
const headR = (y) => {
  const P = HEAD_PROF;
  if (y <= P[0][1]) return P[0][0];
  for (let i = 1; i < P.length; i++)
    if (y <= P[i][1]) {
      const [r0, y0] = P[i - 1],
        [r1, y1] = P[i];
      return r0 + ((r1 - r0) * (y - y0)) / (y1 - y0);
    }
  return 0;
};

// x of the head's front (+X) surface at height y and lateral z — the ellipse the lathe approximates
const faceX = (y, z) => {
  const r = headR(y),
    rz = r * HEAD_SZ;
  if (rz <= 1e-4) return 0;
  const t = 1 - (z / rz) * (z / rz);
  return r * HEAD_SX * Math.sqrt(Math.max(t, 0));
};

// WO-068: a soft sculpted facial ridge (nose bridge, brow, closed eye, lip) — a parametric strip laid on
// the head's front surface whose half-width and protrusion both taper to zero at both ends and whose
// edges sink back into the stone, so it emerges tangentially and never leaves a hard intersection seam
// (the old nose tube's circular exit read as a vertical forehead seam). spine: [[y, z], ...] along the
// feature; w: max half-width (m); rise: max protrusion along +X (m); wu/ru: exponents placing where the
// width and protrusion peak along the spine (> 1 pushes the peak toward the far end); sink: how deep
// the strip's edges bury into the head (m).
const faceRidge = (list, rgb, spine, w, rise, { wu = 0.8, ru = 0.9, sink = 0.03, U = 8, V = 3 } = {}) => {
  const curve = new THREE.SplineCurve(spine.map(([y, z]) => new THREE.Vector2(y, z))),
    pos = [],
    idx = [];
  for (let i = 0; i <= U; i++) {
    const u = i / U,
      p = curve.getPoint(u), // p.x = y, p.y = z
      t = curve.getTangent(u), // t.x = dy, t.y = dz
      ey = -t.y,
      ez = t.x, // the in-plane perpendicular: the strip's width direction
      hw = w * Math.sin(Math.PI * Math.pow(u, wu)),
      up = rise * Math.sin(Math.PI * Math.pow(u, ru));
    for (let j = 0; j <= V; j++) {
      const v = (j / V) * 2 - 1,
        y = p.x + ey * hw * v,
        z = p.y + ez * hw * v,
        // rounded across the width: full protrusion on the centre line, sunk at both edges
        x = faceX(y, z) - sink + up * (0.5 + 0.5 * Math.cos(v * Math.PI));
      pos.push(x, y, z);
    }
  }
  for (let i = 0; i < U; i++)
    for (let j = 0; j < V; j++) {
      const q = i * (V + 1) + j;
      idx.push(q, q + V + 1, q + 1, q + 1, q + V + 1, q + V + 2);
    }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  prepare(list, g, rgb);
};

// WO-068: the dark curled hair cap as a parametric dome whose rim ARCS — 21.55 m at the centre of the
// forehead, sweeping down round the temples to the nape — so the hairline reads as a soft rounded
// contour instead of the old lathe's straight horizontal cap brim. The surface hugs the head (headR
// plus a small offset tapering toward the crown) and its top ring hides under the ushnisha.
const hairCap = (list, rgb) => {
  const A = 28, // segments around the head
    U = 5, // rings from the rim to the crown
    Y_TOP = 23.22,
    pos = [],
    idx = [];
  for (let i = 0; i <= A; i++) {
    const a = (i / A) * Math.PI * 2,
      ca = Math.cos(a),
      sa = Math.sin(a),
      // the rim height: high at the centre of the forehead (a = 0, the +X face), arcing down over the
      // temples (a = ±PI/2) to the nape (a = PI)
      yRim = 21.55 - 0.22 * sa * sa - 0.4 * Math.pow(Math.max(0, -ca), 1.3);
    for (let j = 0; j <= U; j++) {
      const u = j / U,
        y = yRim + (Y_TOP - yRim) * u,
        r = headR(y) + 0.07 - 0.05 * u; // 7 cm of hair at the rim, 2 cm at the crown
      pos.push(r * HEAD_SX * ca, y, r * HEAD_SZ * sa);
    }
  }
  for (let i = 0; i < A; i++)
    for (let j = 0; j < U; j++) {
      const q = i * (U + 1) + j;
      idx.push(q, q + U + 1, q + 1, q + 1, q + U + 1, q + U + 2);
    }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  prepare(list, g, rgb);
};

// one sculpted lotus petal on the cushion ring at angle a: a parametric shell along the spine (u 0..1) and
// across (v -1..1), built directly in place. R/y0: base radius/height on the drum; tilt: radians from
// vertical, outward positive (> PI/2 hangs down); len: spine length; w: max half-width; cup: edge wrap
// (negative tucks the edges back against the drum); curl: extra outward flare at the tip. Indexed grid with
// smooth computed normals; the double-sided material turns them to the viewer regardless of winding.
const petal = (list, rgb, a, R, y0, tilt, len, w, cup, curl) => {
  const U = 6,
    V = 4,
    ca = Math.cos(a),
    sa = Math.sin(a),
    st = Math.sin(tilt),
    ct = Math.cos(tilt),
    pos = [],
    idx = [];
  for (let i = 0; i <= U; i++) {
    const u = i / U,
      hw = w * Math.sin(Math.PI * Math.pow(u, 0.8)), // 0 at base and tip, widest near the middle
      bx = R * ca + (ca * st * len + ca * curl * u) * u,
      by = y0 + ct * len * u,
      bz = R * sa + (sa * st * len + sa * curl * u) * u;
    for (let j = 0; j <= V; j++) {
      const v = (j / V) * 2 - 1,
        off = cup * v * v * hw;
      pos.push(bx - sa * hw * v + ca * ct * off, by - st * off, bz + ca * hw * v + sa * ct * off);
    }
  }
  for (let i = 0; i < U; i++)
    for (let j = 0; j < V; j++) {
      const q = i * (V + 1) + j;
      idx.push(q, q + V + 1, q + 1, q + 1, q + V + 1, q + V + 2);
    }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  prepare(list, g, rgb);
};

// ---- the double-lotus cushion (y = 4.5..7.0), standing on the page.js pedestal top (r 5.8 at y 4.5) ----

const cushion = (stone) => {
  // the waisted drum, its base sunk into the pedestal cap and its top closed under the seated figure
  lathe(
    stone,
    LOTUS_D,
    [
      [5.6, 4.5],
      [6.1, 4.9],
      [5.9, 5.5],
      [6.25, 6.1],
      [6.0, 6.7],
      [5.4, 7.0],
      [0, 7.0],
    ],
    36,
  );
  // 18 downward-curving lower petals, hanging over the pedestal rim (tips ~y 4.4), and 18 outward-curving
  // upper petals (tips ~y 6.9) offset half a step so each upper petal covers a lower gap
  for (let i = 0; i < 18; i++) {
    const a = (i / 18) * Math.PI * 2;
    petal(stone, i % 2 ? LOTUS : LOTUS_D, a, 6.2, 5.5, 2.653, 1.25, 0.95, -0.22, -0.2);
    petal(stone, i % 2 ? LOTUS_D : LOTUS, a + Math.PI / 18, 6.0, 5.5, 0.611, 1.6, 1.0, -0.25, 0.15);
  }
};

// ---- the freestanding Buddha in dhyana mudra (y = 7.0..25.0), facing east +X ----

const buddha = (stone, hair) => {
  // the crossed padmasana legs: one wide oval mass with the ankles and calves flowing smoothly together,
  // knee lobes spanning ~10.6 m across Z, raised thigh ridges and a soft lap mound under the hands
  blob(stone, BUDDHA, 0.4, 7.9, 0, 3.6, 1.5, 5.3, 28, 18);
  for (const s of [1, -1]) {
    blob(stone, BUDDHA, 0.7, 8.75, s * 3.8, 1.35, 1.05, 1.5, 16, 12);
    tube(stone, BUDDHA, [
      [2.0, 9.35, s * 0.7],
      [1.2, 9.3, s * 2.6],
      [0.7, 9.0, s * 3.9],
    ], 0.55, 10, 8);
  }
  blob(stone, BUDDHA, 1.2, 9.25, 0, 1.3, 0.45, 1.8, 16, 12);
  // the torso: broad calm shoulders (~6.3 m across Z), gently tapered waist, base sunk into the leg mass;
  // the section is sculpted deeper than wide (sx 0.72)
  lathe(
    stone,
    BUDDHA,
    [
      [3.3, 8.8],
      [2.9, 10.0],
      [2.55, 11.3],
      [2.75, 12.8],
      [3.05, 14.6],
      [3.15, 16.2],
      [2.85, 17.0],
      [1.9, 17.6],
      [1.15, 17.9],
    ],
    28,
    0,
    0,
    0,
    0.72,
    1.0,
  );
  // the sanghati robe ridge curving across the left shoulder (north, -Z) and chest down over the lap,
  // with a shorter second fold on the right chest
  tube(stone, BUDDHA_D, [
    [0.2, 17.2, -2.45],
    [1.6, 15.4, -1.85],
    [2.15, 13.4, -1.0],
    [2.4, 11.4, -0.35],
    [2.5, 9.9, 0.2],
    [2.3, 9.45, 0.6],
  ], 0.26, 20, 8);
  tube(stone, BUDDHA_D, [
    [0.9, 17.0, 2.55],
    [1.95, 14.9, 1.75],
    [2.3, 13.0, 0.75],
  ], 0.18, 12, 6);
  // both arms descending along the sides, elbows bending forward cleanly into the lap (dhyana mudra)
  for (const s of [1, -1])
    tube(stone, BUDDHA, [
      [0, 16.6, s * 2.75],
      [0.1, 14.0, s * 3.0],
      [0.4, 11.8, s * 2.9],
      [1.6, 10.2, s * 1.9],
      [2.25, 9.45, s * 0.55],
    ], 0.5, 20, 10);
  // the hands folded palm-up at the centreline: right hand resting atop the left, x ~+2.2, y ~9.1, z 0
  blob(stone, BUDDHA, 2.2, 9.14, 0, 0.62, 0.16, 0.5, 14, 10);
  blob(stone, BUDDHA, 2.24, 9.38, 0.04, 0.58, 0.14, 0.46, 14, 10);
  // the graceful cylindrical neck with slight collar folds
  lathe(stone, BUDDHA, [
    [1.08, 17.4],
    [1.0, 18.2],
    [1.06, 19.0],
  ], 16, 0, 0, 0, 0.88, 0.96);
  ring(stone, BUDDHA, 1.14, 0.13, 18.02, 0.88, 0.96);
  ring(stone, BUDDHA, 1.06, 0.11, 18.28, 0.88, 0.96);
  // the serene oval head, with tall elongated earlobes framing the jaw
  lathe(stone, BUDDHA, HEAD_PROF, 24, 0, 0, 0, HEAD_SX, HEAD_SZ);
  // WO-068: soft sculpted features that hug the head surface and taper to nothing at both ends — a subtle
  // serene nose bridge (replacing the old tube whose circular exit read as a vertical forehead seam),
  // gentle arcing brow ridges, calm downcast closed eyes and a faint lip line
  faceRidge(stone, BUDDHA, [
    [21.02, 0],
    [20.78, 0],
    [20.55, 0],
    [20.34, 0],
  ], 0.13, 0.15, { wu: 1.2, ru: 1.4, V: 4 }); // the nose bridge, fullest near the tip
  for (const s of [1, -1]) {
    faceRidge(stone, BUDDHA, [
      [20.98, s * 0.18],
      [21.08, s * 0.5],
      [20.99, s * 0.82],
    ], 0.05, 0.06, { sink: 0.025, U: 6, V: 2 }); // the gently arcing brow ridge
    faceRidge(stone, BUDDHA_D, [
      [20.87, s * 0.22],
      [20.89, s * 0.47],
      [20.8, s * 0.74],
    ], 0.035, 0.055, { U: 6, V: 2 }); // the calm downcast closed eye, its outer corner lowering
    tube(stone, BUDDHA, [
      [0.05, 21.7, s * 1.6],
      [0.1, 20.7, s * 1.72],
      [0.2, 19.7, s * 1.66],
    ], 0.19, 8, 6); // the elongated earlobe
  }
  faceRidge(stone, BUDDHA_D, [
    [19.89, -0.25],
    [19.84, 0],
    [19.89, 0.25],
  ], 0.03, 0.045, { U: 6, V: 2 }); // the faintest serene lip line
  // the distinct dark weathered charcoal-brown curled hair (snail-shell contour in the shader): a dome
  // whose rim arcs from the centre of the forehead down round the temples to the nape (WO-068: no more
  // straight horizontal cap brim), a widow's peak curl, and the ushnisha topknot peaking at y = 25.0
  hairCap(hair, HAIR);
  lathe(
    hair,
    HAIR,
    [
      [0.72, 22.84],
      [1.0, 23.42],
      [0.9, 24.1],
      [0.6, 24.6],
      [0.28, 24.9],
      [0, 25.0],
    ],
    20,
    -0.05,
    0,
    0,
    1.0,
    0.96,
  );
};

// ---- the 10 principal disciples: standing robed sandstone monks on carved plinths, facing inward ----

// one disciple in local space (origin at the plinth base, facing +X, ~4.1 m tall), built once and then
// cloned around the plaza arc
const discipleParts = () => {
  const parts = [];
  // the carved octagonal plinth, two weathered steps and a cap
  lathe(parts, PLINTH, [
    [0.95, 0],
    [0.95, 0.22],
    [0.8, 0.22],
    [0.8, 0.5],
    [0.9, 0.5],
    [0.9, 0.62],
    [0.72, 0.62],
    [0.72, 0.85],
    [0, 0.85],
  ], 8);
  // the robed standing figure: flared hem, calm shoulders, hands together in front
  lathe(parts, DISC, [
    [0.62, 0.8],
    [0.58, 1.6],
    [0.5, 2.4],
    [0.44, 3.0],
    [0.46, 3.25],
    [0.3, 3.45],
    [0.15, 3.55],
    [0, 3.58],
  ], 10, 0, 0, 0, 1.0, 1.12);
  blob(parts, DISC_D, 0.02, 3.78, 0, 0.21, 0.25, 0.2, 10, 8);
  blob(parts, DISC_D, -0.01, 4.0, 0, 0.09, 0.1, 0.09, 6, 5);
  for (const s of [1, -1])
    tube(parts, DISC, [
      [0, 3.28, s * 0.36],
      [0.05, 2.55, s * 0.4],
      [0.3, 2.1, s * 0.1],
    ], 0.085, 5, 5);
  return parts;
};

const disciples = (stone) => {
  const local = discipleParts(),
    R = 15.5, // arc radius inside the 24 m plaza, clear of the 8.5 m pedestal foot
    SCALES = [1.0, 1.05, 0.98, 1.03, 1.07]; // deterministic height variety (~4.1..4.4 m)
  // 5 along the north side (z < 0) and 5 along the south side, spread on the arc; the east approach
  // axis (z ~ 0, x > 0) stays open. Each turns inward: yaw = PI - theta faces the monument centre.
  for (const base of [210, 30]) {
    for (let i = 0; i < 5; i++) {
      const th = ((base + i * 30) * Math.PI) / 180,
        m = M4(R * Math.cos(th), 0.05, R * Math.sin(th), SCALES[i], SCALES[i], SCALES[i], Math.PI - th);
      for (const g of local) {
        const c = g.clone();
        c.applyMatrix4(m);
        stone.push(c);
      }
    }
  }
};

// ---- shaders: one world-space vertex shader serves both materials and the depth casters ----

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

// warm weathered Chunar sandstone: fine procedural grain plus faint horizontal coursing bands, all
// branchless top-level noise reads (the Windows ANGLE rule), under lit() with a soft warm dusk uplight
// driven by uNight that fades in from the head (y 25) down to the pedestal (max ~0.35).
// WO-070: a distance-faded micro-normal from offset grain reads gives the pedestal, lotus petals, robe
// folds and disciples tactile sandstone relief, but it is calmed right down over the face zone
// (faceCalm, y ~19.8..22.2) so the serene eyes, brows, nose and lips stay smooth and sculptural; varied
// roughness, analytic cavity/height AO and a very subtle matte warm terminator wrap complete the stone
const STONE_FS = `
varying vec3 vP, vN, vCol;
void main() {
  vec3 N = normalize(vN);
  N *= dot(N, uCam - vP) < 0. ? -1. : 1.;
  vec4 n1 = ns(vP.xz * 0.42 + vP.y * 0.13); // fine Chunar sandstone grain
  vec4 n2 = ns(vec2(vP.y * 0.7, (vP.x - vP.z) * 0.03)); // the horizontal coursing bands
  float grain = n1.g;
  float band = n2.r;
  // offset reads of the grain field: a branchless micro-normal, faded with distance and calmed over the face
  float sx = ns(vP.xz * 0.42 + vP.y * 0.13 + vec2(0.02, 0.0)).g - grain;
  float sz = ns(vP.xz * 0.42 + vP.y * 0.13 + vec2(0.0, 0.02)).g - grain;
  float sy = ns(vP.xz * 0.42 + (vP.y + 0.15) * 0.13).g - grain;
  float nr = 1.0 - smoothstep(18.0, 95.0, length(uCam - vP));
  float faceCalm = 1.0 - smoothstep(18.8, 19.8, vP.y) * (1.0 - smoothstep(22.2, 23.0, vP.y));
  N = normalize(N + vec3(sx, sy, sz) * (0.15 * nr * faceCalm));
  float ro = clamp(0.80 + 0.14 * grain - 0.08 * smoothstep(0.5, 0.85, band), 0.68, 0.95);
  float ao = mix(0.62, 1.0, smoothstep(0.0, 2.8, vP.y)) * mix(0.76, 1.0, clamp(N.y * 0.5 + 0.5, 0.0, 1.0));
  vec3 a = vCol * (0.9 + 0.2 * grain);
  a *= 0.95 + 0.07 * sin(vP.y * 2.6 + band * 3.0);
  vec3 o = lit(a, N, vP, ro, 0.0, 0.03, ao);
  // a very subtle matte warm terminator wrap — never waxy: it peaks at the terminator and dies in full sun
  float wrap = smoothstep(-0.28, 0.30, dot(N, uSun)) * (1.0 - max(dot(N, uSun), 0.0));
  o += a * uSunCol * 0.038 * wrap;
  o += a * vec3(1.0, 0.62, 0.32) * uNight * 0.35 * smoothstep(25.0, 4.5, vP.y);
  gl_FragColor = vec4(max(o, vec3(0.0)), 1.0);
}
`;

// the dark hair cap and ushnisha: two crossed noise octaves read as tight snail-shell curl bumps.
// WO-070: offset reads of the curl field add a subtle distance-faded snail-curl normal bump (top level of
// main(), the Windows ANGLE rule) and the roughness varies with the curls
const HAIR_FS = `
varying vec3 vP, vN, vCol;
void main() {
  vec3 N = normalize(vN);
  N *= dot(N, uCam - vP) < 0. ? -1. : 1.;
  float c1 = ns(vP.xz * 2.6 + vP.y * 1.9).r;
  float c2 = ns(vec2(vP.y * 2.2 + vP.z * 1.3, vP.x * 1.7 - vP.z * 0.9)).g;
  // offset reads of the curl field: the snail-shell bump, faded out with distance so the tight curls
  // never alias into sparkle far away
  float sx = ns(vP.xz * 2.6 + vP.y * 1.9 + vec2(0.03, 0.0)).r - c1;
  float sz = ns(vP.xz * 2.6 + vP.y * 1.9 + vec2(0.0, 0.03)).r - c1;
  float sy = ns(vP.xz * 2.6 + (vP.y + 0.016) * 1.9).r - c1;
  float nr = 1.0 - smoothstep(18.0, 95.0, length(uCam - vP));
  N = normalize(N + vec3(sx, sy, sz) * (0.18 * nr));
  float ro = clamp(0.84 + 0.12 * c1, 0.78, 0.96);
  vec3 a = vCol * (0.72 + 0.55 * c1 * c2 + 0.2 * c2);
  vec3 o = lit(a, N, vP, ro, 0.0, 0.02, 0.9);
  o += a * vec3(1.0, 0.62, 0.32) * uNight * 0.3 * smoothstep(25.0, 4.5, vP.y);
  gl_FragColor = vec4(max(o, vec3(0.0)), 1.0);
}
`;

// one shared DEPTH material serves both sun-shadow casters (the glb.js / mahabodhi-complex.js pattern)
const DEPTH_FS = 'void main(){gl_FragColor=vec4(1.);}';
const SHADOW_VS = 'void main(){gl_Position=projectionMatrix*viewMatrix*vec4(position,1.);}';

let stoneMat = null,
  hairMat = null,
  depthMat = null;
const stoneMaterial = () => (stoneMat ??= mat(VS, COMMON + STONE_FS, {}, { side: 2 }));
const hairMaterial = () => (hairMat ??= mat(VS, COMMON + HAIR_FS, {}, { side: 2 }));
const depthMaterial = () => (depthMat ??= mat(SHADOW_VS, DEPTH_FS, {}, { side: 2 }));

// ---- the two merged meshes, baked in world space and standing at the origin ----

const meshes = [],
  casters = [];

const addMesh = (geo, material, name) => {
  const m = new THREE.Mesh(geo, material);
  m.name = name;
  m.matrixAutoUpdate = false;
  scene.add(m);
  meshes.push(m);
  return m;
};

// a depth-only sun-shadow caster sharing the visible mesh's geometry; hidden with the monument
const addCaster = (mesh, name) => {
  const m = new THREE.Mesh(mesh.geometry, depthMaterial());
  m.name = name;
  m.matrixAutoUpdate = false;
  shadowScene.add(m);
  casters.push(m);
};

let built = false;

export function initGreatBuddha() {
  if (built) return;
  built = true;
  const stone = [],
    hair = [];
  cushion(stone);
  buddha(stone, hair);
  disciples(stone);
  const stoneGeo = mergeGeometries(stone, false),
    hairGeo = mergeGeometries(hair, false);
  for (const g of [stoneGeo, hairGeo]) {
    g.translate(BX, 0, BZ); // bake the world offset; world y equals local y throughout
    g.computeBoundingSphere();
  }
  const s = addMesh(stoneGeo, stoneMaterial(), 'great buddha: sandstone');
  const h = addMesh(hairGeo, hairMaterial(), 'great buddha: hair & ushnisha');
  addCaster(s, 'great buddha: stone shadow');
  addCaster(h, 'great buddha: hair shadow');
  shadowsDirty();
}

// Hides the whole monument once the eye is past CULL metres from it, so distant horizon shots stay clean
// and fast; a stale shadow map must not keep the hidden monument's shadow.
let lastVis = null;

export function updateGreatBuddha(dt, eye) {
  if (!eye || !meshes.length) return;
  const vis = Math.hypot(eye.x - BX, eye.y - 12, eye.z - BZ) < CULL;
  if (vis !== lastVis) {
    lastVis = vis;
    if (casters.length) shadowsDirty();
  }
  for (const m of meshes) m.visible = vis;
  for (const m of casters) m.visible = vis;
}
