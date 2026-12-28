// WO-064 (Sprint 2 — Cultural & Sacred Authenticity, ticket #65): the Seven Sacred Weeks ordered journey
// (UNESCO 1056) plus the organic multi-branch Bodhi Tree, lazy-loaded from game-hud.js so page.js (parallel
// WO-065) stays untouched.
//
//   WEEKS                       the 7 ordered stops, Scene Points (x = east, z = -north, metres from
//                               CITY.origin) relative to the Mahabodhi Temple (TX = 787.8, TZ = 232.6),
//                               each with bilingual EN/HI titles + notes and a walk stand point
//   getStampedWeeks() / isWeekStamped(n) / stampWeek(n)
//                               the stamped-weeks store, persisted in localStorage 'bodhgaya.weeks.v1'
//   showWeekMarker(n) / hideWeekMarker() / setActiveWeek(n) / getActiveWeek()
//                               the golden ground halo ring + floating numeral marker at the active stop
//   initSevenWeeks(ctx)         build the tree + marker (called once, lazily, from game-hud.js)
//   updateSevenWeeks(dt, eye)   advance the pulse clock, bob/billboard the numeral, cull the marker past 600 m
//
// The Sacred Pipal (Ficus religiosa) grows around TREE = [760.8, 232.6], y 0..22 m: flared gnarled buttress
// roots radiating organically INSIDE the RX = 8.5 / RZ = 6.6 brass enclosure (never into the walkway — the
// due-east/west axial crossings stay clear), a curved tapering main trunk splitting at y ~ 5.5 m into 6
// sweeping gnarled primary limbs (TubeGeometry-style tapered tubes along CatmullRomCurve3, smooth vertex
// normals, warm grey-brown bark variation), and layered broad drooping canopy clusters (overlapping matte
// olive/emerald/pipal-green domes with sunlit golden-green tops, ~18-19 m across) that envelop the older
// blockout tree page.js builds at the same spot. Zero THREE.Lights, zero texture2D, zero dFdx/dFdy; the
// opaque trunk and canopy also stand in shadowScene as depth-only casters (shadowsDirty()).
//
// The waypoint marker is one additive golden annulus (the fare-world.js ring pattern, deliberately NOT
// moving() so its fade survives) plus a floating 7-segment numeral (opaque gilt, moving() for the TAA),
// shown only while the journey card is open and culled past 600 m from the eye.
import * as THREE from 'three';
import { mat, moving, scene, shadowScene, shadowsDirty, camera as engineCamera } from '../../engine.js';
import { COMMON } from '../../glsl.js';

// ---- the 7 ordered UNESCO 1056 stops (Scene Points: x = east, z = -north) ----

export const WEEKS = [
  {
    n: 1,
    id: 'week-1-bodhi-tree',
    en: 'Bodhi Tree & Vajrasana',
    hi: 'बोधिवृक्ष और वज्रासन',
    note: 'Enlightenment beneath the pipal tree on the Diamond Throne — the spiritual heart of the Mahabodhi complex (UNESCO 1056, west of the temple).',
    noteHi: 'बोधिवृक्ष के नीचे वज्रासन पर ज्ञान की प्राप्ति — महाबोधि परिसर का आध्यात्मिक हृदय (यूनेस्को 1056, मंदिर के पश्चिम)।',
    x: 760.8,
    z: 232.6,
    stand: { x: 748.5, z: 232.6, yaw: -Math.PI / 2 }, // on the west walkway, facing east toward the tree
    // the stop is the tree itself: the ring floats just above the Vajrasana slab (top y ~ 0.33), scaled to
    // clear the trunk flare, and the numeral hangs west of the trunk where the pilgrim stands
    marker: { y: 0.42, scale: 1.35, dx: -5.5, dz: 0 },
  },
  {
    n: 2,
    id: 'week-2-animeshlochan',
    en: 'Animeshlochan Chaitya',
    hi: 'अनिमेषलोचन चैत्य',
    note: 'The Buddha gazed unblinking for seven days in gratitude at the Bodhi Tree (UNESCO 1056, north-east of the temple).',
    noteHi: 'बुद्ध ने कृतज्ञता में सात दिन तक अनिमेष नेत्रों से बोधिवृक्ष को निहारा (यूनेस्को 1056, मंदिर के उत्तर-पूर्व)।',
    x: 815.8,
    z: 208.6,
    stand: { x: 815.8, z: 226.0, yaw: 0 }, // south of the shrine, facing north
    // the stop is the chaitya centre: the ring hovers at platform-top height (y ~ 1.5), scaled past the
    // shrine walls, and the numeral floats south of the platform toward the stand point
    marker: { y: 1.6, scale: 2.0, dx: 0, dz: 5.5 },
  },
  {
    n: 3,
    id: 'week-3-jewel-walk',
    en: 'Ratnachakrama — Jewel Walk',
    hi: 'रत्नचक्रम / रत्न मार्ग',
    note: 'The raised north promenade carved with 18 lotus footprints, where the Buddha meditated while walking (UNESCO 1056).',
    noteHi: 'अठारह कमल चिह्नों से अंकित उत्तर का ऊँचा पथ, जहाँ बुद्ध चलते हुए ध्यान करते रहे (यूनेस्को 1056)।',
    x: 787.8,
    z: 211.0,
    stand: { x: 810.0, z: 211.0, yaw: Math.PI / 2 }, // the east end of the walk, facing west along it
  },
  {
    n: 4,
    id: 'week-4-ratnaghar',
    en: 'Ratnaghar Chaitya',
    hi: 'रत्नघर चैत्य',
    note: 'The "jewel house" where a five-coloured aura shone as he reflected on the Abhidhamma (UNESCO 1056, north-west).',
    noteHi: 'वह "रत्नघर" जहाँ अभिधम्म पर चिंतन करते हुए पाँच रंगों का प्रभामंडल चमक उठा (यूनेस्को 1056, उत्तर-पश्चिम)।',
    x: 758.0,
    z: 208.6,
    stand: { x: 758.0, z: 222.0, yaw: 0 }, // south of the shrine, facing north
  },
  {
    n: 5,
    id: 'week-5-ajapala',
    en: 'Ajapala Nigrodha Pillar',
    hi: 'अजपाल निग्रोध स्तंभ',
    note: "The goatherd's banyan site east of the steps, where he clarified what makes a true spiritual person (UNESCO 1056).",
    noteHi: 'सीढ़ियों के पूर्व अजपाल का बरगद-स्थल, जहाँ उन्होंने सच्चे आध्यात्मिक पुरुष की पहचान स्पष्ट की (यूनेस्को 1056)।',
    x: 833.0,
    z: 232.6,
    stand: { x: 815.0, z: 232.6, yaw: -Math.PI / 2 }, // on the east axis, facing the pillar
  },
  {
    n: 6,
    id: 'week-6-muchalinda',
    en: 'Muchalinda Sarovar',
    hi: 'मुचलिंद सरोवर',
    note: 'Protected from monsoon rain for seven days by the serpent king Muchalinda — the north-bank ghat looks south to the Naga Buddha at 370.9 (UNESCO 1056).',
    noteHi: 'सात दिन की मानसून वर्षा में सर्पराज मुचलिंद की रक्षा — उत्तरी घाट से दक्षिण में 370.9 पर नाग-बुद्ध का दर्शन (यूनेस्को 1056)।',
    x: 786.5,
    z: 326.5,
    stand: { x: 786.5, z: 326.5, yaw: Math.PI }, // the north-bank ghat itself, facing south to the Naga Buddha
  },
  {
    n: 7,
    id: 'week-7-rajayatana',
    en: 'Rajayatana Tree Shrine',
    hi: 'राजायतन वृक्ष',
    note: 'Where the merchants Tapussa and Bhallika offered honey cakes and became the first lay disciples (UNESCO 1056, south-east).',
    noteHi: 'जहाँ व्यापारी तपुस्स और भल्लिक ने मधुकक अर्पित किया और पहले गृहस्थ शिष्य बने (यूनेस्को 1056, दक्षिण-पूर्व)।',
    x: 826.0,
    z: 260.0,
    stand: { x: 826.0, z: 278.0, yaw: 0 }, // south of the shrine, facing north
  },
];

// ---- the stamped-weeks store (localStorage 'bodhgaya.weeks.v1', every failure swallowed) ----

const WEEKS_KEY = 'bodhgaya.weeks.v1';

const loadStamped = () => {
  try {
    const raw = globalThis.localStorage?.getItem(WEEKS_KEY);
    const arr = raw ? JSON.parse(raw) : [];
    return Array.isArray(arr) ? arr.filter((n) => Number.isInteger(n) && n >= 1 && n <= WEEKS.length) : [];
  } catch {
    return [];
  }
};

const stamped = new Set(loadStamped());

const persistStamped = () => {
  try {
    globalThis.localStorage?.setItem(WEEKS_KEY, JSON.stringify([...stamped].sort((a, b) => a - b)));
  } catch {
    // private mode / quota: the in-memory set is the whole state for this session
  }
};

export const getStampedWeeks = () => [...stamped].sort((a, b) => a - b);

export const isWeekStamped = (n) => stamped.has(n);

// returns true only when the week was newly stamped (idempotent, known weeks only)
export function stampWeek(n) {
  if (!Number.isInteger(n) || n < 1 || n > WEEKS.length || stamped.has(n)) return false;
  stamped.add(n);
  persistStamped();
  return true;
}

// ---- hex -> linear rgb (the lotuses.js / fare-world.js convention) ----

const hexCol = (hex) => {
  const c = new THREE.Color(hex);
  return [c.r, c.g, c.b];
};

const GOLD = hexCol(0xffd766),
  RING_GOLD = 0xffd054;

// ---- shaders: the engine's own light model (lit()), zero texture2D, zero derivatives, no branches/loops ----

// world position + normal through the mesh's own model matrix; aCol is the baked linear-rgb vertex colour
const ORGANIC_VS = `
attribute vec3 aCol;
varying vec3 vP, vN, vCol;
void main() {
  vec4 wp = modelMatrix * vec4(position, 1.);
  vP = wp.xyz;
  vN = normalize(mat3(modelMatrix) * normal);
  vCol = aCol;
  gl_Position = projectionMatrix * viewMatrix * wp;
}
`;

// bark and leaf under the engine's light model — high roughness, no metal, a small after-dark lift so the
// tree stays readable at dusk; the normal turns to the viewer so the double-sided material never lights a
// back face wrong
const ORGANIC_FS = `
varying vec3 vP, vN, vCol;
void main() {
  vec3 N = normalize(vN);
  N *= dot(N, uCam - vP) < 0. ? -1. : 1.;
  vec3 o = lit(vCol, N, vP, 0.88, 0.0, 0.04, 0.9);
  o += vCol * uNight * 0.12;
  gl_FragColor = vec4(max(o, vec3(0.0)), 1.0);
}
`;

// the additive ground halo ring: aR runs 0 at the inner rim to 1 at the outer rim (the fare-world pattern)
const RING_VS = `
attribute float aR;
varying float vR;
void main() {
  vR = aR;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.);
}
`;
const RING_FS = `
uniform vec3 uColor;
uniform float uPhase, uAlpha;
varying float vR;
void main() {
  float edge = smoothstep(0.0, 0.3, vR) * (1.0 - smoothstep(0.7, 1.0, vR));
  float pulse = 0.75 + 0.25 * sin(uTime * 2.2 + uPhase);
  gl_FragColor = vec4(uColor * (0.85 + 0.45 * pulse), edge * pulse * uAlpha);
}
`;

// the floating numeral: gilt under lit() plus a warm emission pulse; moving() appends the TAA alpha below
const NUM_VS = `
varying vec3 vP, vN;
void main() {
  vec4 wp = modelMatrix * vec4(position, 1.);
  vP = wp.xyz;
  vN = normalize(mat3(modelMatrix) * normal);
  gl_Position = projectionMatrix * viewMatrix * wp;
}
`;
const NUM_FS = `
uniform vec3 uColor;
varying vec3 vP, vN;
void main() {
  vec3 N = normalize(vN);
  N *= dot(N, uCam - vP) < 0. ? -1. : 1.;
  vec3 o = lit(uColor, N, vP, 0.3, 0.6, 0.5, 0.9);
  o += uColor * (0.85 + 0.35 * sin(uTime * 2.6));
  gl_FragColor = vec4(max(o, vec3(0.0)), 1.0);
}
`;

// depth-only sun-shadow casters (the mahabodhi-complex WO-046 pattern; world-baked geometry, mesh at origin)
const DEPTH_FS = 'void main(){gl_FragColor=vec4(1.);}';
const SHADOW_VS = 'void main(){gl_Position=projectionMatrix*viewMatrix*vec4(position,1.);}';
let depthMat = null;
const depthMaterial = () => (depthMat ??= mat(SHADOW_VS, DEPTH_FS, {}, { side: 2 }));

// one shared pulse clock for the ring + numeral, advanced by updateSevenWeeks
const clock = { uTime: { value: 0 } };

// ---- pure geometry helpers ----

// a flat annulus in the XZ plane (facing up); aR = 0 on the inner rim, 1 on the outer rim
const annulus = (inner, outer, seg = 48) => {
  const pos = [],
    aR = [],
    idx = [];
  for (let j = 0; j <= seg; j++) {
    const a = (j / seg) * Math.PI * 2,
      ca = Math.cos(a),
      sa = Math.sin(a);
    pos.push(ca * inner, 0, sa * inner, ca * outer, 0, sa * outer);
    aR.push(0, 1);
  }
  for (let j = 0; j < seg; j++) {
    const q = j * 2;
    idx.push(q, q + 2, q + 1, q + 1, q + 2, q + 3);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('aR', new THREE.Float32BufferAttribute(aR, 1));
  g.setIndex(idx);
  g.computeBoundingSphere();
  return g;
};

// piecewise-linear radius profile over a tube's parameter t (radii aligned to the curve's control points)
const profile = (radii) => (t) => {
  const p = Math.max(0, Math.min(1, t)) * (radii.length - 1),
    i = Math.min(Math.floor(p), radii.length - 2),
    u = p - i;
  return radii[i] + (radii[i + 1] - radii[i]) * u;
};

// a tapered tube along a CatmullRomCurve3 (the TubeGeometry index/frame convention, but with a varying
// radius and baked per-vertex colour); smooth normals come from computeVertexNormals over the shared verts
const tubeGeo = (curve, rFn, colFn, tub = 12, rad = 8) => {
  const frames = curve.computeFrenetFrames(tub, false),
    pos = [],
    col = [],
    idx = [],
    P = new THREE.Vector3();
  for (let i = 0; i <= tub; i++) {
    const t = i / tub;
    curve.getPoint(t, P);
    const r = rFn(t),
      N = frames.normals[i],
      B = frames.binormals[i];
    for (let j = 0; j <= rad; j++) {
      const v = (j / rad) * Math.PI * 2,
        sn = Math.sin(v),
        cs = -Math.cos(v),
        nx = cs * N.x + sn * B.x,
        ny = cs * N.y + sn * B.y,
        nz = cs * N.z + sn * B.z;
      pos.push(P.x + r * nx, P.y + r * ny, P.z + r * nz);
      const c = colFn(t, v);
      col.push(c[0], c[1], c[2]);
    }
  }
  for (let i = 1; i <= tub; i++)
    for (let j = 1; j <= rad; j++) {
      const a = (rad + 1) * (i - 1) + (j - 1),
        b = (rad + 1) * i + (j - 1),
        c = (rad + 1) * i + j,
        d = (rad + 1) * (i - 1) + j;
      idx.push(a, b, d, b, c, d);
    }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('aCol', new THREE.Float32BufferAttribute(col, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
};

// merge queued parts into one non-indexed BufferGeometry with position, normal and aCol. A part is
// { geo, matrix?, col? | colFn? }: tubes carry their baked aCol; blobs transform by matrix and colour
// per-vertex through colFn(worldX, worldY, worldZ, nx, ny, nz)
const mergeParts = (parts) => {
  const pos = [],
    nor = [],
    col = [],
    v = new THREE.Vector3(),
    n = new THREE.Vector3(),
    nm = new THREE.Matrix3();
  for (const { geo, matrix = null, col: c = null, colFn = null } of parts) {
    const g = geo.index ? geo.toNonIndexed() : geo;
    if (matrix) nm.getNormalMatrix(matrix);
    const p = g.attributes.position,
      q = g.attributes.normal,
      a = g.attributes.aCol;
    for (let i = 0; i < p.count; i++) {
      v.fromBufferAttribute(p, i);
      n.fromBufferAttribute(q, i);
      if (matrix) {
        v.applyMatrix4(matrix);
        n.applyMatrix3(nm).normalize();
      }
      pos.push(v.x, v.y, v.z);
      nor.push(n.x, n.y, n.z);
      const rgb = colFn ? colFn(v.x, v.y, v.z, n.x, n.y, n.z) : c ? c : [a.getX(i), a.getY(i), a.getZ(i)];
      col.push(rgb[0], rgb[1], rgb[2]);
    }
    if (g !== geo) g.dispose();
    geo.dispose();
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  out.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  out.setAttribute('aCol', new THREE.Float32BufferAttribute(col, 3));
  out.computeBoundingSphere();
  return out;
};

// ---- the Sacred Pipal's palette ----

const BARK_COLS = [hexCol(0x6b5a48), hexCol(0x7a6750), hexCol(0x5c4c3a), hexCol(0x86735a)]; // warm grey-browns
const LEAF_COLS = [0x2b5126, 0x38632e, 0x467236, 0x3f6b2f, 0x527a38].map(hexCol); // olive/emerald/pipal
const GOLDEN = hexCol(0xa8bf5e); // the sunlit golden-green highlight

// gnarled bark variation around and along every tube, damp-darkened near the ground
const barkCol = (t, a) => {
  const c = BARK_COLS[Math.abs(Math.floor(t * 13 + a * 2.7)) % BARK_COLS.length],
    k = (0.8 + 0.2 * Math.sin(a * 3.1 + t * 19.7)) * (t < 0.12 ? 0.82 : 1);
  return [c[0] * k, c[1] * k, c[2] * k];
};

// matte-soft leaf shading baked per vertex: darker undersides, golden-green sunlit tops (lit() adds the sun)
const leafCol = (base) => (x, y, z, nx, ny, nz) => {
  const up = Math.max(0, ny),
    k = 0.74 + 0.36 * up,
    g = up * up * 0.35;
  return [base[0] * k + GOLDEN[0] * g, base[1] * k + GOLDEN[1] * g, base[2] * k + GOLDEN[2] * g];
};

// ---- the tree, baked in world space around TREE = [760.8, 232.6] ----

const TREE_X = 760.8,
  TREE_Z = 232.6;

const tp = (x, y, z) => new THREE.Vector3(TREE_X + x, y, TREE_Z + z);

const buildTreeParts = () => {
  const bark = [],
    blobs = [];

  // the curved tapering main trunk — continues to y ~ 10 as a central leader so the older blockout trunk
  // (page.js, y 0.58..6.5, r <= 1.1) stays hidden inside it
  const trunkPts = [
    [0, 0, 0],
    [0.18, 1.5, -0.12],
    [-0.22, 3.1, 0.16],
    [0.12, 4.5, -0.08],
    [-0.05, 5.7, 0.05],
    [0.14, 7.0, -0.1],
    [-0.08, 8.5, 0.06],
    [0, 10.0, 0],
  ].map((p) => tp(...p));
  bark.push(
    tubeGeo(
      new THREE.CatmullRomCurve3(trunkPts),
      profile([1.78, 1.52, 1.28, 1.08, 0.94, 0.8, 0.58, 0.32]),
      barkCol,
      20,
      10,
    ),
  );

  // the flared root collar round the base (hides the old root tops near the axis)
  bark.push(
    tubeGeo(
      new THREE.CatmullRomCurve3([tp(0, 0, 0), tp(0.05, 0.9, 0), tp(0, 1.9, 0)]),
      profile([2.35, 1.9, 1.5]),
      barkCol,
      6,
      10,
    ),
  );

  // 8 gnarled buttress roots radiating organically — angles avoid due east/west so the axial walkway
  // crossings stay clear; tips stay inside the 5.8 x 4.4 ellipse (the lamp row circles at 6.6 x 5.2 and
  // the stone railing at 7.5 x 6, the brass rail at 8.5 x 6.6 — nothing protrudes into the walkway)
  for (const deg of [24, 62, 118, 156, 204, 246, 298, 336]) {
    const a = (deg * Math.PI) / 180,
      dx = Math.cos(a),
      dz = Math.sin(a);
    bark.push(
      tubeGeo(
        new THREE.CatmullRomCurve3([
          tp(dx * 1.1, 1.5, dz * 0.9),
          tp(dx * 2.0, 1.25, dz * 1.6),
          tp(dx * 3.1, 0.85, dz * 2.5),
          tp(dx * 4.6, 0.42, dz * 3.5),
          tp(dx * 5.8, 0.12, dz * 4.4),
        ]),
        profile([0.5, 0.42, 0.3, 0.2, 0.1]),
        barkCol,
        10,
        7,
      ),
    );
  }

  // 6 sweeping gnarled primary limbs, splitting at y ~ 5.3-6.4 off the trunk
  const limbEnds = [];
  for (let i = 0; i < 6; i++) {
    const a = ((15 + i * 60) * Math.PI) / 180,
      dx = Math.cos(a),
      dz = Math.sin(a),
      px = -dz,
      pz = dx,
      side = (i % 2 ? 1 : -1) * 0.6,
      y0 = 5.3 + (i % 3) * 0.55,
      reach = 6.2 + (i % 2) * 1.1,
      rise = 4.6 + (i % 3) * 0.7,
      ex = dx * reach,
      ey = y0 + rise * 0.92,
      ez = dz * reach;
    bark.push(
      tubeGeo(
        new THREE.CatmullRomCurve3([
          tp(dx * 0.35, y0, dz * 0.35),
          tp(dx * 1.7 + px * side * 0.5, y0 + 1.5, dz * 1.7 + pz * side * 0.5),
          tp(dx * reach * 0.55, y0 + rise * 0.75, dz * reach * 0.55),
          tp(dx * reach * 0.85 + px * side, y0 + rise, dz * reach * 0.85 + pz * side),
          tp(ex, ey, ez),
        ]),
        profile([0.6, 0.46, 0.32, 0.22, 0.13]),
        barkCol,
        12,
        8,
      ),
    );
    limbEnds.push({ ex, ey, ez, dx, dz, px, pz });

    // 2 drooping branch tips per limb, each carrying a small leaf cluster
    for (let k = 0; k < 2; k++) {
      const f = 1.06 + k * 0.1,
        drop = 1.6 + k * 0.9,
        sd = (k ? 1 : -1) * 0.9,
        tx = ex * f + px * sd,
        ty = ey - drop,
        tz = ez * f + pz * sd;
      bark.push(
        tubeGeo(
          new THREE.CatmullRomCurve3([
            tp(ex, ey, ez),
            tp(ex * f * 0.6 + px * sd * 0.5, ey - drop * 0.35, ez * f * 0.6 + pz * sd * 0.5),
            tp(tx, ty, tz),
          ]),
          profile([0.12, 0.07, 0.035]),
          barkCol,
          8,
          6,
        ),
      );
      blobs.push({ x: tx, y: ty, z: tz, r: 0.95 + k * 0.25, sy: 0.8 });
    }
  }

  // the layered broad canopy: overlapping matte domes ~18-19 m across, y up to ~20 m, enveloping the old
  // blockout crown (page.js lobes span y ~5..13, r <= 5.8) inside the lower skirt layer
  const dome = (x, y, z, r, sy, i) =>
    blobs.push({ x, y, z, r, sy, col: LEAF_COLS[i % LEAF_COLS.length] });
  let bi = 0;
  // layer A — the low skirt that wraps the old crown (bottoms reach y ~ 5.5)
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2 + 0.3,
      rad = 3.8 + (i % 3) * 0.7;
    dome(Math.cos(a) * rad, 7.8 + (i % 2) * 1.1, Math.sin(a) * rad, 3.1 + (i % 3) * 0.35, 0.72, bi++);
  }
  // layer B — the mid canopy
  for (let i = 0; i < 7; i++) {
    const a = (i / 7) * Math.PI * 2 + 0.8,
      rad = 2.2 + (i % 3) * 1.1;
    dome(Math.cos(a) * rad, 11.6 + (i % 2) * 1.5, Math.sin(a) * rad, 3.0 + (i % 3) * 0.4, 0.75, bi++);
  }
  // layer C — the top crown, staying under y = 22
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2 + 1.7,
      rad = 0.6 + (i % 2) * 1.5;
    dome(Math.cos(a) * rad, 15.8 + (i % 2) * 1.6, Math.sin(a) * rad, 2.7 + (i % 2) * 0.5, 0.7, bi++);
  }
  dome(0, 13.2, 0, 3.6, 0.8, bi++);
  dome(0, 16.8, 0, 3.0, 0.75, bi++);

  // blob parts: one shared unit sphere, placed by matrix, coloured per vertex by leafCol
  const sphere = new THREE.SphereGeometry(1, 12, 8);
  const blobParts = blobs.map((b, i) => ({
    geo: sphere.clone(),
    matrix: new THREE.Matrix4().compose(
      tp(b.x, b.y, b.z),
      new THREE.Quaternion(),
      new THREE.Vector3(b.r, b.r * b.sy, b.r),
    ),
    colFn: leafCol(b.col ?? LEAF_COLS[i % LEAF_COLS.length]),
  }));
  sphere.dispose();
  return { barkParts: bark.map((geo) => ({ geo })), blobParts };
};

// ---- the floating numeral: 7-segment digits 1..7, merged boxes in the XY plane facing +Z ----

const DIGIT_SEGS = { 1: 'bc', 2: 'abged', 3: 'abgcd', 4: 'fgbc', 5: 'afgcd', 6: 'afgecd', 7: 'abc' };

const buildDigitGeo = (n) => {
  const W = 0.6,
    H = 1.05,
    T = 0.1,
    D = 0.08,
    SEG = {
      a: [0, H / 2, 0, W + T, T, D],
      g: [0, 0, 0, W + T, T, D],
      d: [0, -H / 2, 0, W + T, T, D],
      f: [-W / 2, H / 4, 0, T, H / 2 + T, D],
      b: [W / 2, H / 4, 0, T, H / 2 + T, D],
      e: [-W / 2, -H / 4, 0, T, H / 2 + T, D],
      c: [W / 2, -H / 4, 0, T, H / 2 + T, D],
    };
  return mergeParts(
    [...DIGIT_SEGS[n]].map((s) => {
      const [x, y, z, sx, sy, sz] = SEG[s];
      return {
        geo: new THREE.BoxGeometry(sx, sy, sz),
        matrix: new THREE.Matrix4().makeTranslation(x, y, z),
        col: GOLD,
      };
    }),
  );
};

// ---- module state ----

let ready = false,
  time = 0,
  markerOn = false,
  activeWeek = 1,
  marker = null,
  ringMesh = null,
  numeralGroup = null,
  digits = [];

export const getActiveWeek = () => activeWeek;

// position the marker at a week's stop and show it (called by the journey card on open / Prev / Next)
export function showWeekMarker(n) {
  if (Number.isInteger(n) && n >= 1 && n <= WEEKS.length) activeWeek = n;
  markerOn = true;
  syncMarker();
}

export function hideWeekMarker() {
  markerOn = false;
  if (marker) marker.visible = false;
}

export function setActiveWeek(n) {
  if (Number.isInteger(n) && n >= 1 && n <= WEEKS.length) {
    activeWeek = n;
    if (markerOn) syncMarker();
  }
}

const syncMarker = () => {
  if (!marker) return;
  const w = WEEKS[activeWeek - 1],
    m = w.marker ?? {};
  marker.position.set(w.x, 0, w.z);
  ringMesh.position.y = m.y ?? 0.12;
  const s = m.scale ?? 1;
  ringMesh.scale.set(s, 1, s);
  numeralGroup.position.x = m.dx ?? 0;
  numeralGroup.position.z = m.dz ?? 0;
  digits.forEach((d, i) => (d.visible = i === activeWeek - 1));
  marker.visible = markerOn;
};

// ---- init / update (wired lazily from game-hud.js — never from page.js) ----

export function initSevenWeeks(ctx = {}) {
  if (ready) return;
  ready = true;

  // the tree: one material, two world-baked meshes (trunk & limbs / canopy) + two depth-only casters
  const { barkParts, blobParts } = buildTreeParts();
  const organicMat = mat(ORGANIC_VS, COMMON + ORGANIC_FS, {}, { side: THREE.DoubleSide });
  const bark = new THREE.Mesh(mergeParts(barkParts), organicMat);
  bark.name = 'bodhi tree: gnarled trunk, roots & limbs';
  bark.matrixAutoUpdate = false;
  const canopy = new THREE.Mesh(mergeParts(blobParts), organicMat);
  canopy.name = 'bodhi tree: spreading pipal canopy';
  canopy.matrixAutoUpdate = false;
  scene.add(bark, canopy);
  for (const [mesh, name] of [
    [bark, 'bodhi tree: trunk shadow'],
    [canopy, 'bodhi tree: canopy shadow'],
  ]) {
    const c = new THREE.Mesh(mesh.geometry, depthMaterial());
    c.name = name;
    c.matrixAutoUpdate = false;
    shadowScene.add(c);
  }
  shadowsDirty();

  // the waypoint marker: additive ground halo ring + floating numeral, hidden until the journey opens
  marker = new THREE.Group();
  marker.name = 'seven weeks: active stop marker';
  const ring = new THREE.Mesh(annulus(2.1, 3.0, 48), mat(
    RING_VS,
    COMMON + RING_FS,
    {
      uTime: clock.uTime,
      uColor: { value: new THREE.Color(RING_GOLD) },
      uPhase: { value: 0 },
      uAlpha: { value: 0.55 },
    },
    { transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide },
  ));
  ring.name = 'seven weeks: ground halo ring';
  ring.position.y = 0.12;
  ringMesh = ring;
  numeralGroup = new THREE.Group();
  numeralGroup.position.y = 3.3;
  const numMat = moving(
    mat(NUM_VS, COMMON + NUM_FS, { uTime: clock.uTime, uColor: { value: new THREE.Color(0xffd766) } }, { side: THREE.DoubleSide }),
  );
  digits = [];
  for (let n = 1; n <= 7; n++) {
    const d = new THREE.Mesh(buildDigitGeo(n), numMat);
    d.name = `seven weeks: numeral ${n}`;
    d.visible = false;
    numeralGroup.add(d);
    digits.push(d);
  }
  marker.add(ring, numeralGroup);
  marker.visible = false;
  scene.add(marker);

  ctx?.onReady?.();
}

// Advances the shared pulse clock, bobs and billboards the floating numeral toward the eye, and culls the
// whole marker past 600 m from the eye (the WO-064 rule). The tree itself always stands — two draw calls.
export function updateSevenWeeks(dt, eye) {
  if (!ready) return;
  dt = dt || 0;
  time += dt;
  clock.uTime.value = time;
  if (!marker) return;
  const e = eye || engineCamera?.position || null;
  if (markerOn && e) {
    const w = WEEKS[activeWeek - 1],
      d = Math.hypot(e.x - w.x, (e.y || 0) - 1.5, e.z - w.z);
    marker.visible = d <= 600; // culled past 600 m
  } else marker.visible = false;
  if (!marker.visible) return;
  if (e) numeralGroup.rotation.y = Math.atan2(e.x - marker.position.x, e.z - marker.position.z);
  numeralGroup.position.y = 3.3 + Math.sin(time * 1.6) * 0.18; // the gentle bob
}
