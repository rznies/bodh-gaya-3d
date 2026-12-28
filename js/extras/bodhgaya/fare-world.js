// WO-053 (Tier 5A): the living fare world of Bodh Gaya — a waiting, waving pilgrim NPC at each of the
// 8 FARE_ROUTES pickup stands (fares.js) and the golden drop-off beacon that marks the active fare's
// destination. The scene holds no THREE.Light, so every material is mat(VS, COMMON + FS, uniforms, opts)
// built on the engine's own light model (lit()), the same pattern as lotuses.js and prayer-flags.js.
// Zero texture2D and zero dFdx/dFdy anywhere in these shaders (the Windows ANGLE rule).
//
//   initFareWorld()           build the 8 pickup stands + the one drop-off beacon (hidden until a fare runs)
//   updateFareWorld(dt, eye)  advance the pulse clock, wave the arms, bob the bodies, float the halos,
//                             position the beacon at getFares()?.getActive?.().route.to, hide the boarded
//                             passenger's stand (WO-061: only once seated — during 'boarding' the pilgrim
//                             stays visible, bowing and edging closer), and distance-cull every stand
//                             beyond 900 m from the eye
//
// Animated OPAQUE meshes (the figures and the spinning diamond) are wrapped in moving() so the TAA leaves
// zero trails; the translucent additive beacons (halo rings, ground ring, light column) and the soft ground
// shadow discs are deliberately NOT wrapped — moving() forces alpha .98, which would break their fade
// (the street-mode headlight beam rule). All positions are Scene Points: x = east, y = up, z = -north,
// metres from CITY.origin; every FARE_ROUTES from/to is already in scene { x, z }.
import * as THREE from 'three';
import { mat, moving, scene } from '../../engine.js';
import { COMMON } from '../../glsl.js';
import { FARE_ROUTES } from './fares.js';
import { getFares } from './street-mode.js';

// hex -> linear rgb, the same convention as lotuses.js and the street-mode paint colours (new THREE.Color(hex))
const hexCol = (hex) => {
  const c = new THREE.Color(hex);
  return [c.r, c.g, c.b];
};

// ---- who waits at each stand: keyword groups matched as lowercase substrings of route.passenger, ----
// ---- first group wins. 'nun' sits with the monastics — a Burmese temple nun wears the saffron family. ----
const SKIN = 0x9c6b4a, // warm brown skin shared by every figure
  SKIN_SHAVEN = 0x8a5f42, // the shaved warm-brown head of a monk, novice or nun
  HAIR = 0x2a1e16, // dark hair cap
  HAIR_GREY = 0x9a938a; // the village elder's grey
const PALETTES = [
  { keys: ['tibetan', 'karmapa'], top: 0x7a1f2b, bottom: 0x7a1f2b, accent: 0xd4a017, hair: HAIR }, // maroon robe + golden sash
  { keys: ['monk', 'novice', 'nun'], top: 0xc8690f, bottom: 0xc8690f, accent: 0xa8550c, shaved: true }, // Theravada saffron, shaved head
  { keys: ['thai'], top: 0xe8e4da, bottom: 0xe8e4da, accent: 0x1f7a8c, hair: HAIR }, // cream robe + teal sash
  { keys: ['elder', 'caretaker'], top: 0xe8dfd4, bottom: 0xe8dfd4, accent: 0xc8690f, hair: HAIR_GREY }, // white kurta + saffron shawl
  { keys: ['student', 'father'], top: 0x55677e, bottom: 0x8a6f4d, accent: null, hair: HAIR }, // muted blue shirt, ochre trousers
];
const CASUAL = { top: 0x55677e, bottom: 0x8a6f4d, accent: null, hair: HAIR }; // default: warm muted blue/ochre
const paletteFor = (passenger) => {
  const p = String(passenger || '').toLowerCase();
  for (const pal of PALETTES) if (pal.keys.some((k) => p.includes(k))) return pal;
  return CASUAL;
};

// ---- shaders: one program per kind; each pilgrim's colours ride in the aCol vertex attribute ----

// world position and normal through the mesh's own model matrix (rotation + translation only, no
// non-uniform scale on the meshes themselves, so mat3(modelMatrix) is exact); aCol is the baked
// linear-rgb vertex colour of the part.
const FIGURE_VS = `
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

// cloth and skin under the engine's own light model — lit() with a high roughness and no metal — plus a
// small after-dark lift so the pilgrims stay readable at dusk. The normal turns to the viewer so the
// double-sided material never lights a back face wrong. moving() appends the TAA alpha below.
const FIGURE_FS = `
varying vec3 vP, vN, vCol;
void main() {
  vec3 N = normalize(vN);
  N *= dot(N, uCam - vP) < 0. ? -1. : 1.;
  vec3 o = lit(vCol, N, vP, 0.85, 0.0, 0.04, 0.9);
  o += vCol * uNight * 0.15;
  gl_FragColor = vec4(max(o, vec3(0.0)), 1.0);
}
`;

// additive ring (the pickup halos and the drop-off ground ring): aR runs 0 at the inner rim to 1 at the
// outer rim of the annulus, so the fragment shader fades both rims with zero texture2D and zero derivatives.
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
  float pulse = 0.75 + 0.25 * sin(uTime * 2.4 + uPhase);
  gl_FragColor = vec4(uColor * (0.85 + 0.45 * pulse), edge * pulse * uAlpha);
}
`;

// the drop-off light column: world position only; the whole fade lives in the fragment shader.
const COLUMN_VS = `
varying vec3 vP;
void main() {
  vec4 wp = modelMatrix * vec4(position, 1.);
  vP = wp.xyz;
  gl_Position = projectionMatrix * viewMatrix * wp;
}
`;
const COLUMN_FS = `
uniform vec3 uColor;
varying vec3 vP;
void main() {
  // the column spans world y 0.1..26.1 (the beacon group never leaves y = 0)
  float t = clamp((vP.y - 0.1) / 26.0, 0.0, 1.0);
  float fade = 1.0 - smoothstep(0.0, 1.0, t); // alpha 0.36 at the foot -> 0 at the top (y = 26)
  float rim = 1.0 - smoothstep(0.0, 0.05, t); // the bright golden rim right at the bottom
  float near = smoothstep(1.5, 6.0, length(uCam - vP)); // soften the wash when the camera drives through
  float pulse = 0.9 + 0.1 * sin(uTime * 1.7);
  gl_FragColor = vec4(uColor * (1.0 + 0.6 * rim), 0.36 * fade * pulse * near);
}
`;

// the floating drop-off diamond: gilt under lit() plus a warm emission pulse; moving() marks it for the TAA.
const DIAMOND_VS = `
varying vec3 vP, vN;
void main() {
  vec4 wp = modelMatrix * vec4(position, 1.);
  vP = wp.xyz;
  vN = normalize(mat3(modelMatrix) * normal);
  gl_Position = projectionMatrix * viewMatrix * wp;
}
`;
const DIAMOND_FS = `
uniform vec3 uColor;
varying vec3 vP, vN;
void main() {
  vec3 N = normalize(vN);
  N *= dot(N, uCam - vP) < 0. ? -1. : 1.;
  vec3 o = lit(uColor, N, vP, 0.3, 0.6, 0.5, 0.9);
  o += uColor * (0.9 + 0.4 * sin(uTime * 3.0));
  gl_FragColor = vec4(max(o, vec3(0.0)), 1.0);
}
`;

// the soft circular ground shadow under each waiting pilgrim: a plain uv radial fade, rgba(0,0,0,0.28)
// at the centre easing to nothing at the rim — zero texture2D, zero derivatives.
const SHADOW_VS = `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.);
}
`;
const SHADOW_FS = `
varying vec2 vUv;
void main() {
  vec2 d = (vUv - 0.5) * 2.0;
  float a = (1.0 - smoothstep(0.15, 1.0, dot(d, d))) * 0.28;
  gl_FragColor = vec4(0.0, 0.0, 0.0, a);
}
`;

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

// one primitive queued for merging: geometry, linear-rgb tint and the local matrix that places it
const part = (geo, hex, x, y, z, sx = 1, sy = 1, sz = 1) => ({
  geo,
  col: hexCol(hex),
  matrix: new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion(), new THREE.Vector3(sx, sy, sz)),
});

// a tapered limb segment from a to b (rA at a, rB at b), queued for merging
const limb = (arr, hex, a, b, rA, rB, seg = 8) => {
  const A = new THREE.Vector3(...a),
    B = new THREE.Vector3(...b),
    dir = new THREE.Vector3().subVectors(B, A),
    len = dir.length() || 1e-4,
    q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize());
  arr.push({
    geo: new THREE.CylinderGeometry(rB, rA, len, seg, 1),
    col: hexCol(hex),
    matrix: new THREE.Matrix4().compose(
      new THREE.Vector3().addVectors(A, B).multiplyScalar(0.5),
      q,
      new THREE.Vector3(1, 1, 1),
    ),
  });
};

// merge queued primitives into one non-indexed BufferGeometry with position, normal and aCol attributes;
// the primitives' own smooth normals are carried through the normal matrix, so spheres and cylinders
// stay smooth instead of faceting
const mergeParts = (parts) => {
  const pos = [],
    nor = [],
    col = [],
    v = new THREE.Vector3(),
    n = new THREE.Vector3(),
    nm = new THREE.Matrix3();
  for (const { geo, col: c, matrix } of parts) {
    const g = geo.index ? geo.toNonIndexed() : geo;
    nm.getNormalMatrix(matrix);
    const p = g.attributes.position,
      q = g.attributes.normal;
    for (let i = 0; i < p.count; i++) {
      v.fromBufferAttribute(p, i).applyMatrix4(matrix);
      pos.push(v.x, v.y, v.z);
      n.fromBufferAttribute(q, i).applyMatrix3(nm).normalize();
      nor.push(n.x, n.y, n.z);
      col.push(c[0], c[1], c[2]);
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

// One stylized articulated pilgrim, ~1.68 m tall, grounded at y = 0 and built facing -Z (the figure's
// right side is then +X). Returns the merged static body and the merged right arm in SHOULDER-LOCAL
// space (pivot at the origin), so the arm group can oscillate around the shoulder at (0.215, 1.36, 0).
const buildFigure = (pal) => {
  const body = [],
    arm = [],
    skin = pal.shaved ? SKIN_SHAVEN : SKIN;
  // the robe skirt / trousers, y 0..0.95
  body.push(part(new THREE.CylinderGeometry(0.2, 0.26, 0.95, 12, 1), pal.bottom, 0, 0.475, 0));
  // the torso, y 0.95..1.38, and the rounded shoulders
  body.push(part(new THREE.CylinderGeometry(0.165, 0.2, 0.43, 12, 1), pal.top, 0, 1.165, 0));
  body.push(part(new THREE.SphereGeometry(0.19, 12, 8), pal.top, 0, 1.36, 0, 1.12, 0.5, 0.8));
  // the sash / shawl band round the waist (open-ended; the material is double-sided)
  if (pal.accent != null)
    body.push(part(new THREE.CylinderGeometry(0.207, 0.212, 0.13, 12, 1, true), pal.accent, 0, 1.13, 0));
  // the neck and the head, crown at y = 1.68
  body.push(part(new THREE.CylinderGeometry(0.048, 0.055, 0.1, 8), skin, 0, 1.43, 0));
  body.push(part(new THREE.SphereGeometry(0.11, 14, 10), skin, 0, 1.57, 0));
  // the hair cap (none for a shaved monastic) and a small nose so the facing reads
  if (!pal.shaved)
    body.push(part(new THREE.SphereGeometry(0.115, 14, 8, 0, Math.PI * 2, 0, Math.PI * 0.55), pal.hair ?? HAIR, 0, 1.57, 0));
  body.push(part(new THREE.SphereGeometry(0.022, 6, 5), skin, 0, 1.555, -0.105));
  // the left arm, hanging relaxed (the figure's left is -X when facing -Z)
  limb(body, pal.top, [-0.21, 1.34, 0], [-0.26, 0.98, 0.02], 0.055, 0.045);
  body.push(part(new THREE.SphereGeometry(0.05, 8, 6), skin, -0.265, 0.94, 0.02));
  // the right arm, raised to wave — shoulder-local: upper arm up-out to the elbow, bare forearm, hand
  limb(arm, pal.top, [0, 0, 0], [0.13, 0.24, 0], 0.055, 0.048);
  limb(arm, skin, [0.13, 0.24, 0], [0.19, 0.5, 0], 0.042, 0.036);
  arm.push(part(new THREE.SphereGeometry(0.052, 8, 6), skin, 0.2, 0.55, 0));
  return { bodyGeo: mergeParts(body), armGeo: mergeParts(arm) };
};

// ---- state ----
let ready = false,
  time = 0;
// one shared pulse clock, advanced by updateFareWorld (the lotuses.js pattern)
const clock = { uTime: { value: 0 } };
const npcs = []; // { routeId, x, z, phase, root, body, arm, halo }
let beacon = null,
  diamond = null;

export function initFareWorld() {
  if (ready) return;
  ready = true;

  // one shared figure material for every body and arm — the per-pilgrim colours ride in aCol, so all
  // sixteen meshes compile a single program; moving() marks the waving/bobbing figures for the TAA
  const figureMat = moving(mat(FIGURE_VS, COMMON + FIGURE_FS, {}, { side: THREE.DoubleSide }));
  const shadowMat = mat(SHADOW_VS, COMMON + SHADOW_FS, {}, { transparent: true, depthWrite: false });
  const haloGeo = annulus(0.3, 0.42, 32);
  const discGeo = new THREE.PlaneGeometry(0.95, 0.95);
  discGeo.rotateX(-Math.PI / 2); // lay it flat, facing up
  // additive ring material factory — deliberately NOT moving(): moving() forces alpha .98 and would
  // break the translucent fade (the street-mode headlight beam rule)
  const ringMat = (hex, phase, alpha) =>
    mat(
      RING_VS,
      COMMON + RING_FS,
      {
        uTime: clock.uTime,
        uColor: { value: new THREE.Color(hex) },
        uPhase: { value: phase },
        uAlpha: { value: alpha },
      },
      { transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide },
    );

  // ---- the 8 waiting & waving pickup stands, one per FARE_ROUTES entry ----
  const geoCache = new Map(); // palette -> { bodyGeo, armGeo }: palettes repeat across routes
  const taken = []; // occupied stand points, so duplicate pickups never stack two figures
  FARE_ROUTES.forEach((route, i) => {
    const pal = paletteFor(route.passenger);
    let fig = geoCache.get(pal);
    if (!fig) geoCache.set(pal, (fig = buildFigure(pal)));
    // the stand sits at route.from; when an earlier route shares the exact spot (two routes leave the
    // Mahabodhi East Gate), sidestep 1.2 m perpendicular to the route direction so both pilgrims show
    let x = route.from.x,
      z = route.from.z;
    const dx = route.to.x - x,
      dz = route.to.z - z,
      dl = Math.hypot(dx, dz) || 1;
    for (const t of taken)
      if (Math.hypot(t.x - x, t.z - z) < 0.5) {
        x += (-dz / dl) * 1.2;
        z += (dx / dl) * 1.2;
      }
    taken.push({ x, z });
    const root = new THREE.Group();
    root.name = 'fare pickup: ' + route.id;
    root.position.set(x, 0, z);
    root.rotation.y = Math.atan2(-dx, -dz); // built facing -Z: turn to face down the road (from -> to)
    const body = new THREE.Group();
    const bodyMesh = new THREE.Mesh(fig.bodyGeo, figureMat);
    bodyMesh.name = 'fare pilgrim body';
    const arm = new THREE.Group();
    arm.position.set(0.215, 1.36, 0); // the right shoulder pivot
    const armMesh = new THREE.Mesh(fig.armGeo, figureMat);
    armMesh.name = 'fare pilgrim waving arm';
    arm.add(armMesh);
    body.add(bodyMesh, arm);
    const halo = new THREE.Mesh(haloGeo, ringMat(0xffc24a, i * 0.9, 0.5));
    halo.name = 'fare pickup halo';
    halo.position.y = 2.25;
    const disc = new THREE.Mesh(discGeo, shadowMat);
    disc.name = 'fare pilgrim ground shadow';
    disc.position.y = 0.02;
    root.add(body, halo, disc);
    scene.add(root); // scene only, never shadowScene
    npcs.push({ routeId: route.id, x, z, phase: i * 1.7, root, body, arm, halo });
  });

  // ---- the one active drop-off beacon, built once and hidden until a fare is active ----
  beacon = new THREE.Group();
  beacon.name = 'fare drop-off beacon';
  const groundRing = new THREE.Mesh(annulus(4.9, 5.5, 64), ringMat(0xffd054, 0, 0.6));
  groundRing.name = 'fare drop-off ground ring';
  groundRing.position.y = 0.09;
  const column = new THREE.Mesh(
    new THREE.CylinderGeometry(4.8, 5.2, 26, 24, 1, true),
    mat(
      COLUMN_VS,
      COMMON + COLUMN_FS,
      { uTime: clock.uTime, uColor: { value: new THREE.Color(0xffd054) } },
      { transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide },
    ),
  );
  column.name = 'fare drop-off light column';
  column.position.y = 13.1; // spans y 0.1..26.1
  diamond = new THREE.Mesh(
    new THREE.OctahedronGeometry(0.5, 0),
    moving(
      mat(
        DIAMOND_VS,
        COMMON + DIAMOND_FS,
        { uTime: clock.uTime, uColor: { value: new THREE.Color(0xffd054) } },
        { side: THREE.DoubleSide },
      ),
    ),
  );
  diamond.name = 'fare drop-off diamond';
  diamond.scale.set(1, 1.35, 1);
  diamond.position.y = 5.5;
  beacon.add(groundRing, column, diamond);
  beacon.visible = false;
  scene.add(beacon);
}

// Advances the shared pulse clock, waves each visible pilgrim's right arm and bobs the body subtly,
// floats the halo, hides the stand whose passenger boarded the active fare, positions the drop-off
// beacon at the active route's to, and distance-culls every stand beyond 900 m from the camera eye.
export function updateFareWorld(dt, eye) {
  if (!ready) return;
  dt = dt || 0;
  time += dt;
  clock.uTime.value = time;
  const act = getFares()?.getActive?.() ?? null,
    activeId = act?.route?.id ?? null,
    // WO-061: the boarded passenger's stand hides only once the fare is truly under way ('to-dropoff');
    // during the 'boarding' beat the pilgrim stays visible, walking up / bowing to the rickshaw
    boardingId = act?.state === 'boarding' ? activeId : null;
  // the beacon: shown exactly while a fare is active, standing at its drop-off
  if (act && Number.isFinite(act.route?.to?.x) && Number.isFinite(act.route?.to?.z)) {
    beacon.visible = true;
    beacon.position.set(act.route.to.x, 0, act.route.to.z);
    diamond.rotation.y += dt * 1.4;
    diamond.position.y = 5.5 + Math.sin(time * 1.8) * 0.22;
  } else beacon.visible = false;
  // the waiting stands
  for (const n of npcs) {
    // WO-061: the active fare's stand stays visible during 'boarding' (the pilgrim walks up to the
    // rickshaw) and hides only once seated ('to-dropoff' — already boarded)
    let vis = n.routeId !== activeId || n.routeId === boardingId;
    if (vis && eye) {
      const dx = eye.x - n.x,
        dy = (eye.y || 0) - 1,
        dz = eye.z - n.z;
      if (dx * dx + dy * dy + dz * dz > 900 * 900) vis = false; // distance-cull beyond 900 m
    }
    n.root.visible = vis;
    if (!vis) continue;
    if (n.routeId === boardingId) {
      // WO-061: the boarding beat — the wave settles, the pilgrim bows and edges forward up the stand
      const bow = 0.5 + 0.5 * Math.sin(time * 3.1 + n.phase);
      n.body.position.y = Math.sin(time * 1.6 + n.phase) * 0.02;
      n.body.rotation.x = 0.1 + bow * 0.16; // a gentle forward bow toward the rickshaw
      n.body.position.z = -bow * 0.22; // ...and a subtle step closer (local -Z is the facing direction)
      n.arm.rotation.z = 0.1 + Math.sin(time * 2.2 + n.phase) * 0.22 * (1 - bow * 0.7); // the wave settling
      n.arm.rotation.x = Math.sin(time * 2.2 + n.phase) * 0.06;
      n.halo.position.y = 2.25 + Math.sin(time * 1.3 + n.phase) * 0.06;
      continue;
    }
    n.body.position.y = Math.sin(time * 1.6 + n.phase) * 0.02; // the subtle bob
    n.body.rotation.x = 0; // WO-061: reset any leftover boarding bow
    n.body.position.z = 0;
    n.arm.rotation.z = 0.1 + Math.sin(time * 2.2 + n.phase) * 0.22; // the gentle wave
    n.arm.rotation.x = Math.sin(time * 2.2 + n.phase) * 0.06;
    n.halo.position.y = 2.25 + Math.sin(time * 1.3 + n.phase) * 0.06; // the floating halo
  }
}
