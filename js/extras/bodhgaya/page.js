// Bodh Gaya's hand-made parts: tracer-bullet blockouts of the Mahabodhi Temple and the monasteries, at the surveyed
// positions in docs/bodh-gaya/LANDMARKS.md (metres east and north of the origin; z is minus north). Proportions and
// colours first, detail later: each is well under 10k triangles.
import { M, square, temple, thaiRoof } from '../../build.js';
import { loadLitGlb } from './glb.js';
import { initPoles, updatePoles } from './poles.js';
import * as street from './street-mode.js';
import { initPrayerFlags, updatePrayerFlags } from './prayer-flags.js';
import { initLotuses, updateLotuses, getPassport } from './lotuses.js';
import { initMahabodhiComplex, updateMahabodhiComplex } from './mahabodhi-complex.js';
import { initMahabodhiCorridor, updateMahabodhiCorridor } from './mahabodhi-corridor.js';
import { initFareWorld, updateFareWorld } from './fare-world.js';
import { initAtmosphere, updateAtmosphere } from './atmosphere.js';
import * as THREE from 'three';
import { mat, scene } from '../../engine.js';
import { COMMON } from '../../glsl.js';

// WO-005: the sculpted Mahabodhi GLB stands in place of the procedural tower in f(b) below. main.js awaits initMods()
// before the first picture and before ?still screenshots, so the GLB is in the scene whenever the city is seen; if the
// load fails, glbReady stays false and f(b) builds the procedural tower as the fallback.
let glbReady = false;
// WO-024: same pattern for the Great Buddha Statue — when the CC0 Pala Buddha GLB loads, it stands on the lotus
// pedestal and f(b) skips only the procedural seated figure; buddhaGlbReady stays false and the figure is built
// as the fallback if the load fails.
let buddhaGlbReady = false;

// WO-017: the Dungeshwari (Pragbodhi) Hills, the gentle sandstone ridge northeast of Bodh Gaya across the Falgu
// Sandbar (GLOSSARY.md). The scene holds no THREE.Light, so the hills are shaded with the engine's own light model: a
// mat() material built on COMMON + lit(), the same pattern as the GLB hero in glb.js. Geometry is baked in world
// space (east, y, -north) and each mesh stands at the origin; the hills join scene only, never shadowScene — 6 km
// away they would only consume the shadow cascade budget.

// Geometry is baked into world space and each mesh stands at the origin, so position is the world point and this one
// vertex shader serves the main camera.
const HILL_VS = `
varying vec3 vP, vN;
void main() {
  vP = position;
  vN = normal;
  gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.);
}
`;

// texture2D stays at the top level of main, outside every branch and loop (the Windows Direct3D compiler lays
// branches out flat). Dry Bihar earth and scrub: warm dusty olive-ochre lower slopes rising into weathered
// sandstone-grey ridges, varied subtly by the tiling noise; lit() then adds the golden-hour sun, the sky dome and
// the atmospheric fade, so the ridge sits softly on the horizon instead of dominating the town landmarks.
const HILL_FS = `
varying vec3 vP, vN;
void main() {
  vec3 N = normalize(vN);
  float fd = dot(N, uCam - vP) < 0. ? -1. : 1.; // double-sided: the normal turns to the viewer
  N *= fd;
  float n = ns(vP.xz * 0.004).g;
  vec3 a = mix(vec3(0.24, 0.23, 0.17), vec3(0.32, 0.28, 0.22), smoothstep(6.0, 100.0, vP.y));
  a *= 0.84 + 0.32 * n;
  vec3 o = lit(a, N, vP, 0.94, 0.0, 0.02, 0.88);
  gl_FragColor = vec4(max(o, vec3(0.0)), 1.0);
}
`;

// One curved ridge as a heightfield grid (segU x segV segments, ~1k triangles) spanning east0..east1 and
// north0..north1 in Map Points; z is minus north. The height is a deterministic multi-sine profile along the east
// axis, carried on a crest line that meanders across the width so the ridgeline curves in plan, and tapered by sin()
// envelopes to exactly 0 at all four edges — every border vertex sits on the base skirt at y = -4, so no bottom edge
// ever floats. The tallest vertex is normalised to `peak` metres above the skirt. Faces wind counter-clockwise seen
// from above, so the computed vertex normals look up; the material is double-sided regardless.
const ridgeGeometry = ({ east0, east1, north0, north1, peak, phase = 0, segU = 48, segV = 12 }) => {
  const z0 = -north1,
    z1 = -north0,
    pos = [],
    idx = [],
    H = [];
  let maxH = 0;
  // sin(PI) is a float epsilon rather than 0, so the envelope endpoints are snapped to 0 by hand: every border
  // vertex then sits at exactly y = -4
  const env = (t, p) => (t <= 0 || t >= 1 ? 0 : Math.pow(Math.sin(Math.PI * t), p));
  for (let j = 0; j <= segV; j++) {
    const v = j / segV;
    for (let i = 0; i <= segU; i++) {
      const u = i / segU;
      // the crest line meanders across the ridge width (v), so the ridgeline curves in plan like the real hills
      const crest = 0.5 + 0.16 * Math.sin(u * 5.3 + phase) + 0.08 * Math.sin(u * 11.9 + phase * 2.7);
      // a deterministic multi-sine profile along the ridge: summits and saddles that never look periodic
      const profile = Math.min(
        1,
        Math.max(
          0.08,
          0.58 +
            0.26 * Math.sin(u * 9.7 + phase * 1.3) +
            0.16 * Math.sin(u * 23.3 + phase * 2.1) +
            0.1 * Math.sin(u * 47.9 + phase * 3.7),
        ),
      );
      // highest along the crest, easing down the flanks
      const d = (v - crest) / 0.42,
        boost = 0.55 + 0.45 * Math.max(0, 1 - d * d);
      // the sin() envelopes guarantee h = 0 at every edge vertex
      const h = env(u, 0.65) * env(v, 0.9) * profile * boost;
      H.push(h);
      if (h > maxH) maxH = h;
      pos.push(east0 + (east1 - east0) * u, -4, z0 + (z1 - z0) * v);
    }
  }
  const s = maxH > 0 ? peak / maxH : 0;
  for (let k = 0; k < H.length; k++) pos[k * 3 + 1] = -4 + H[k] * s;
  for (let j = 0; j < segV; j++)
    for (let i = 0; i < segU; i++) {
      const a = j * (segU + 1) + i,
        b = a + 1,
        c = a + segU + 1,
        d = c + 1;
      idx.push(a, d, b, a, c, d);
    }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
};

let hillMat = null;
// one material serves both ridges, as the engine's own landmark materials are shared
const hillMaterial = () => (hillMat ??= mat(HILL_VS, COMMON + HILL_FS, {}, { side: 2 }));

export const mods = {
  heroGlb: {
    async init(ctx) {
      try {
        await loadLitGlb('data/models/mahabodhi-temple.glb', {
          east: 787.8, // metres east of the origin, survey in docs/bodh-gaya/LANDMARKS.md
          north: -232.6, // metres north of it; Three.js z is minus north
          footY: 0.12, // bottom flush just above the plaza slab (its top lies at 0.08)
          targetHeight: 49.0, // the GLB brings its own railing, shrines and finial, up to ~49 m
          onReady: () => (glbReady = true),
        });
      } catch (e) {
        console.error('heroGlb: keeping the procedural Mahabodhi tower:', e.message || e);
      }
    },
  },
  // WO-024 + WO-026: the CC0 Cleveland Museum Pala Buddha (data/models/pala-buddha.glb) stands on the Great Buddha
  // Statue's lotus pedestal — since WO-026 the GLB carries its own baked matte Chunar sandstone albedo, so no tint
  // override; the procedural seated figure in f(b) below is the fallback when the load fails.
  greatBuddhaGlb: {
    async init() {
      try {
        await loadLitGlb('data/models/pala-buddha.glb', {
          east: -191.4,
          north: -823.6,
          footY: 3.6, // WO-026: sunk 0.9 m into the pedestal top (4.5 m) so the rounded stone base never hovers on the rim
          targetHeight: 21.4, // total monument height = 3.6 + 21.4 = 25.0 m, unchanged
          rotY: Math.PI / 2, // glTF +Z faces east (+X) toward the approach plaza
          uplightHeight: 26.0, // WO-047: dusk uplight scaled to the 25 m statue, so the head never blows out
          uplightStrength: 0.42,
          onReady: () => (buddhaGlbReady = true),
        });
      } catch (e) {
        console.error('greatBuddhaGlb: keeping the procedural Great Buddha:', e.message || e);
      }
    },
  },
  // WO-017: the Dungeshwari horizon — a wide curved ridgeline northeast across the Falgu Sandbar (east 5200..7800,
  // north 2200..6800, peak 140 m) with a softer low spur slightly north of it (east 3600..5200, north 5600..7400,
  // peak 95 m) for natural layered depth. Added straight to the scene, no shadow casters.
  dungeshwariHills: {
    init() {
      const material = hillMaterial();
      for (const [name, spec] of [
        ['dungeshwari hills', { east0: 5200, east1: 7800, north0: 2200, north1: 6800, peak: 140, phase: 0 }],
        ['dungeshwari spur', { east0: 3600, east1: 5200, north0: 5600, north1: 7400, peak: 95, phase: 2.4 }],
      ]) {
        const mesh = new THREE.Mesh(ridgeGeometry(spec), material);
        mesh.name = name;
        mesh.matrixAutoUpdate = false;
        scene.add(mesh);
      }
    },
  },
  // WO-020: the concrete electric poles and their sagging black catenary wires along the town roads (poles.js) —
  // per-cell meshes on scene only, distance-culled past 1400 m in updatePoles(eye).
  utilityPoles: {
    init: initPoles,
    update: (dt, eye) => updatePoles(eye),
  },
  // WO-019: the playable street level — Walk (G) on a Rapier capsule and Drive (V) in a spring-suspended
  // auto-rickshaw (street-mode.js), on the lazy moving-carpet physics of physics.js. init only attaches the
  // cell hooks; the ~4 MB Rapier WASM loads on the first Walk/Drive entry, so map and fly stay at 0 bytes.
  // WO-034: getTelemetry and triggerHorn are exposed alongside for the HUD and the lotus collect checks.
  streetMode: {
    init: street.initStreetMode,
    update: street.updateStreetMode,
    enterWalk: street.enterWalk,
    enterDrive: street.enterDrive,
    leave: street.leave,
    getMode: street.getMode,
    onModeChange: street.onModeChange,
    getTelemetry: street.getTelemetry,
    triggerHorn: street.triggerHorn,
  },
  // WO-031 (wired here in WO-034): the wind-animated Tibetan prayer-flag strings and Sintex rooftop tanks.
  prayerFlags: {
    init: initPrayerFlags,
    update: updatePrayerFlags,
  },
  // WO-034 (Tier 3A Wave 2): the 12 Golden Lotus collectibles and the one shared Pilgrim Passport —
  // getPassport() hands the single passport instance to game-hud.js, so stamps and collects have one source
  // of truth.
  lotuses: {
    init: initLotuses,
    update: updateLotuses,
    getPassport,
  },
  // WO-039 (wired here in WO-041): the UNESCO Seven Sacred Weeks shrines, the Muchalinda Naga Buddha and the
  // butter-lamp glow inside the Mahabodhi precinct (mahabodhi-complex.js).
  mahabodhiComplex: {
    init: initMahabodhiComplex,
    update: updateMahabodhiComplex,
  },
  // WO-040 (wired here in WO-041): the East Approach Corridor — pilgrim stalls, barricades, festoons and the
  // lantern-lit walkway straight to the Mahabodhi East Gate (mahabodhi-corridor.js).
  mahabodhiCorridor: {
    init: initMahabodhiCorridor,
    update: updateMahabodhiCorridor,
  },
  // WO-053 (Tier 5A): the waiting & waving pilgrim NPCs at the eight fare pickup stands and the active
  // drop-off golden beacon (fare-world.js) — driven by getFares() from street-mode.js.
  fareWorld: {
    init: initFareWorld,
    update: updateFareWorld,
  },
  // WO-055 (Tier 5B): the winter dusk atmosphere — warm lantern ground pools and floating golden incense
  // motes (atmosphere.js), additive, scaled by the scene-wide uNight, culled past 1400 m from the Mahabodhi.
  atmosphere: {
    init: initAtmosphere,
    update: updateAtmosphere,
  },
};

// a unit rectangle, counter-clockwise seen from above like `square` in js/build.js; r is depth over length
const rect = (r) => [
  [1, r],
  [1, -r],
  [-1, -r],
  [-1, r],
];

// a dark recessed opening with a rounded arch head, on a wall whose normal is the x or z axis
const archWindow = (b, x, y, z, w, h, d) => {
  b.ink(0x1a1210, M.plain).box(x, y, z, d === 'x' ? 0.14 : w, h, d === 'x' ? w : 0.14);
  b.push().move(x, y + h, z);
  if (d === 'x') b.size(0.16, 1, 1);
  else b.size(1, 1, 0.16);
  b.loft(
    [
      [w / 2, 0],
      [(w / 2) * 0.92, w * 0.2],
      [(w / 2) * 0.55, w * 0.38],
      [0, w * 0.48],
    ],
    8,
  );
  b.pop();
};

const BRICK = 0xb86b43,
  PALE = 0xcfc4ae,
  GOLD = 0xc9a24a,
  CRIMSON = 0x7a1f2b,
  WHITE = 0xe8e4da,
  TILE = 0x3f4448;

// a Tibetan monastery hall: white walls, a crimson frieze under the eaves, a gilded hipped roof and its finial
const tibetan = (b, L, W, wall, frieze, rise) => {
  const y = wall + frieze;
  b.ink(WHITE, M.white).box(0, 0, 0, L, wall, W);
  b.ink(CRIMSON, M.plain).box(0, wall, 0, L + 0.6, frieze, W + 0.6);
  b.ink(GOLD, M.gold).loft(
    [
      [L / 2 + 0.9, y],
      [L / 2 + 0.9, y + 1.1],
      [L * 0.16, y + rise],
      [L * 0.16, y + rise + 0.5],
      [0, y + rise + 1.1],
    ],
    rect(W / L),
  );
  b.ink(GOLD, M.gold).rod([0, y + rise + 1.1, 0], [0, y + rise + 2.3, 0], 0.22, 0.04, 6);
};

export const landmarks = [
  {
    name: 'Mahabodhi Temple',
    x: 787.8, // metres east of the origin in js/city.js
    y: -232.6, // metres north of it
    f(b) {
      b.at(787.8, -232.6, 0);
      // the sandstone courtyard plaza, hiding the blurry 10 m ground pixels
      b.ink(0xcbb89d, M.stone).box(0, 0, 0, 124, 0.08, 96);
      // the low outer perimeter brick wall round the precinct, with a sandstone coping cap — WO-026 splits every
      // wall at its axial gate so the descending stairs below pass through with zero blocking wall: a 7.2 m grand
      // gateway in the east wall (z -3.6..+3.6) and 4.2 m gateways in the west wall (z -2.1..+2.1) and in the
      // north and south walls (x -2.1..+2.1)
      b.ink(0xb4774c, M.plain);
      for (const s of [1, -1]) {
        b.box(32.05, 0.08, s * 47, 59.9, 1.8, 0.6);
        b.box(-32.05, 0.08, s * 47, 59.9, 1.8, 0.6);
      }
      b.box(61, 0.08, 25.8, 0.6, 1.8, 44.4);
      b.box(61, 0.08, -25.8, 0.6, 1.8, 44.4);
      b.box(-61, 0.08, 25.05, 0.6, 1.8, 45.9);
      b.box(-61, 0.08, -25.05, 0.6, 1.8, 45.9);
      b.ink(0xcfc1ab, M.stone);
      for (const s of [1, -1]) {
        b.box(32.175, 1.88, s * 47, 60.15, 0.16, 1.1);
        b.box(-32.175, 1.88, s * 47, 60.15, 0.16, 1.1);
      }
      b.box(61, 1.88, 25.925, 1.1, 0.16, 44.65);
      b.box(61, 1.88, -25.925, 1.1, 0.16, 44.65);
      b.box(-61, 1.88, 25.175, 1.1, 0.16, 46.15);
      b.box(-61, 1.88, -25.175, 1.1, 0.16, 46.15);

      // WO-026 (issue #24): the UNESCO sunken-courtyard impression on the flat y = 0 engine (ADR-003) — nothing
      // inside the wall moves. A raised stepped embankment ring strictly OUTSIDE the perimeter wall (|x| > 61.6,
      // |z| > 47.6) and inside the cleared PLOTS envelope (x -67.8..72.2, z -62.6..72.4) frames the whole
      // enclosure as sitting ~1.5 m down inside a sunken stone terrace: weathered sandstone-grey terraces with
      // flush stone caps, the inner promenade rim at y = 1.55 m stepping outward through 1.05 -> 0.55 -> 0.08 m,
      // with clear openings on the four axial gate axes (|z| < 4.5 east/west, |x| < 3.5 north/south). Every
      // abutting box reaches 0.05 m into its downhill neighbour so no two visible faces are ever coplanar (the
      // landmark material is double-sided); bottom treads wear the plaza tone, their tops lying on the slab.
      const WO26_RISER = 0x8c7f70,
        WO26_CAPSTONE = 0xb2a592,
        WO26_CAP = 0.12;
      // one embankment terrace: weathered stone riser + flush capstone, or a bare capstone slab at the 0.08 m apron
      const terrace = (cx, cz, sx, sz, top) => {
        if (top < 0.2) {
          b.ink(WO26_CAPSTONE, M.stone).box(cx, 0, cz, sx, top, sz);
          return;
        }
        b.ink(WO26_RISER, M.stone).box(cx, 0, cz, sx, top - WO26_CAP, sz);
        b.ink(WO26_CAPSTONE, M.stone).box(cx, top - WO26_CAP, cz, sx, WO26_CAP, sz);
      };
      // terrace bands, inner to outer: [walking top, centre offset from the run's inner edge, box plan size].
      // Each box already carries the 0.05 m downhill burial, so consecutive bands overlap inside the lower one.
      const BANDS = [
        [1.55, 0.75, 1.5],
        [1.05, 2.2, 1.5],
        [0.55, 3.65, 1.5],
        [0.08, 5.1, 1.5],
      ];
      // the four runs: [step axis, outward sign, inner edge, along-axis half extent, gate opening half width]
      for (const [axis, sign, inner, half, gap] of [
        ['x', 1, 61.7, 47.75, 4.5], // east
        ['x', -1, 61.7, 47.75, 4.5], // west
        ['z', -1, 47.7, 67.5, 3.5], // north
        ['z', 1, 47.7, 67.5, 3.5], // south
      ]) {
        for (const [top, off, size] of BANDS) {
          for (const [a0, a1] of [
            [gap, half],
            [-half, -gap],
          ]) {
            const ac = (a0 + a1) / 2,
              as = a1 - a0,
              c = sign * (inner + off);
            if (axis === 'x') terrace(c, ac, size, as, top);
            else terrace(ac, c, as, size, top);
          }
        }
      }
      // a straight descending flight of `n` solid treads from the outer terrace level y = 1.55 down to the inner
      // walkway y = 0.08, running along `axis` from the wall centreline `wallAt` outward (sign) by `run` metres,
      // 2 * halfW wide and centred on the gate axis. Each tread reaches 0.05 m into its downhill neighbour and
      // the top tread 0.05 m into the outer landing, so no visible faces are coplanar.
      const flight = (axis, sign, wallAt, run, halfW, n) => {
        const rise = 1.47 / n,
          td = run / n;
        for (let k = 1; k <= n; k++) {
          const top = 1.55 - k * rise,
            u0 = run - k * td - 0.05,
            u1 = run - (k - 1) * td + (k === 1 ? 0.05 : 0),
            p = wallAt + sign * u0,
            q = wallAt + sign * u1,
            lo = Math.min(p, q),
            hi = Math.max(p, q),
            c = (lo + hi) / 2,
            len = hi - lo;
          b.ink(k === n ? 0xcbb89d : WO26_CAPSTONE, M.stone);
          if (axis === 'x') b.box(c, 0, 0, len, top, 2 * halfW);
          else b.box(0, 0, c, 2 * halfW, top, len);
        }
      };
      // the raised outer landing (top y = 1.55, stone riser + capstone) at the head of a flight
      const landing = (axis, sign, wallAt, run, depth, halfW) => {
        const p = wallAt + sign * run,
          q = wallAt + sign * (run + depth),
          lo = Math.min(p, q),
          hi = Math.max(p, q),
          c = (lo + hi) / 2,
          len = hi - lo,
          w = 2 * halfW;
        b.ink(WO26_RISER, M.stone);
        if (axis === 'x') b.box(c, 0, 0, len, 1.55 - WO26_CAP, w);
        else b.box(0, 0, c, w, 1.55 - WO26_CAP, len);
        b.ink(WO26_CAPSTONE, M.stone);
        if (axis === 'x') b.box(c, 1.55 - WO26_CAP, 0, len, WO26_CAP, w);
        else b.box(0, 1.55 - WO26_CAP, c, w, WO26_CAP, len);
      };
      // a gate pier on the landing top (y = 1.55): stone plinth, stone shaft, two stepped stone
      // cornices, a lotus-bud cap, and a small warm lamp half-sunk into the face looking back at the temple
      const pier = (px, pz, w, d, shaftH, lampAxis, lampSign) => {
        const yS = 1.85,
          yC1 = yS + shaftH,
          yC2 = yC1 + 0.2,
          yL = yC2 + 0.16,
          r = Math.min(w, d) / 2 + 0.02;
        b.ink(WO26_CAPSTONE, M.stone).box(px, 1.55, pz, w + 0.3, 0.3, d + 0.3);
        b.ink(WO26_RISER, M.stone).box(px, yS, pz, w, shaftH, d);
        b.ink(WO26_CAPSTONE, M.stone).box(px, yC1, pz, w + 0.3, 0.2, d + 0.3);
        b.box(px, yC2, pz, w + 0.1, 0.16, d + 0.1);
        b.loft(
          [
            [r, yL],
            [r * 1.1, yL + 0.13],
            [r * 0.88, yL + 0.29],
            [r * 0.48, yL + 0.43],
            [0, yL + 0.54],
          ],
          8,
          px,
          0,
          pz,
        );
        const ly = 1.55 + shaftH * 0.55,
          lx = lampAxis === 'x' ? px + (lampSign * w) / 2 : px,
          lz = lampAxis === 'z' ? pz + (lampSign * d) / 2 : pz;
        b.ink(0xffcf82, M.lamp);
        if (lampAxis === 'x') b.box(lx, ly, lz, 0.12, 0.45, 0.3);
        else b.box(lx, ly, lz, 0.3, 0.45, 0.12);
      };
      // the four axial gates — grand on the east (8 treads, 7.2 m wide, x 61..68, tall piers at z = ±4.8),
      // simpler on the north, south and west (6 treads, 4.2 m wide, small piers) — each descending through its
      // split wall straight onto the inner axial walkway
      flight('x', 1, 61, 7, 3.6, 8);
      landing('x', 1, 61, 7, 3.5, 5.6);
      for (const s of [1, -1]) pier(68.9, s * 4.8, 1.2, 1.1, 4.1, 'x', -1);
      flight('x', -1, -61, 5.2, 2.1, 6);
      landing('x', -1, -61, 5.2, 1.4, 3.4);
      for (const s of [1, -1]) pier(-66.9, s * 2.8, 0.8, 0.8, 2.6, 'x', 1);
      flight('z', -1, -47, 5.2, 2.1, 6);
      landing('z', -1, -47, 5.2, 1.4, 3.4);
      for (const s of [1, -1]) pier(s * 2.8, -52.9, 0.8, 0.8, 2.6, 'z', 1);
      flight('z', 1, 47, 5.2, 2.1, 6);
      landing('z', 1, 47, 5.2, 1.4, 3.4);
      for (const s of [1, -1]) pier(s * 2.8, 52.9, 0.8, 0.8, 2.6, 'z', -1);
      // four axial sandstone walkways from the outer walls to the central plinth; the west one
      // stops at the Bodhi Tree railing and resumes between the railing and the plinth
      b.ink(0xdcd0bc, M.stone);
      b.box(39.5, 0.08, 0, 43, 0.03, 3); // east
      b.box(0, 0.08, -31, 3, 0.03, 32); // north
      b.box(0, 0.08, 31, 3, 0.03, 32); // south
      b.box(-47.75, 0.08, 0, 26.5, 0.03, 3); // west, wall to the tree railing
      b.box(-18.75, 0.08, 0, 1.5, 0.03, 3); // west, railing to the plinth
      // WO-005: when the sculpted GLB stands here (mods.heroGlb above), the procedural tower is left out — the GLB
      // brings its own base, railing, corner and side shrines and finial. If the load failed, all of this is built as
      // the fallback. SAND and TERRA stay outside the guard: the votive stupas below use them either way.
      const SAND = 0xd2a673,
        TERRA = 0xb06a3e;
      if (!glbReady) {
        // the square base platform, the mapped outline of the complex
        b.ink(PALE, M.stone).box(0, 0.08, 0, 36, 1.2, 30);
        // the inner carved stone Ashokan railing around the tower
        b.ink(PALE, M.stone);
        const AR = 13;
        for (const s of [1, -1]) {
          b.box(0, 0.08, s * AR, 2 * AR, 1.0, 0.3);
          b.box(s * AR, 0.08, 0, 0.3, 1.0, 2 * AR);
        }
        for (const sx of [1, -1]) for (const sz of [1, -1]) b.box(sx * AR, 0.08, sz * AR, 0.6, 1.5, 0.6);
        for (let i = -2; i <= 2; i++) {
          if (!i) continue;
          b.box((i * AR) / 2.5, 0.08, AR, 0.4, 1.3, 0.4);
          b.box((i * AR) / 2.5, 0.08, -AR, 0.4, 1.3, 0.4);
          b.box(AR, 0.08, (i * AR) / 2.5, 0.4, 1.3, 0.4);
          b.box(-AR, 0.08, (i * AR) / 2.5, 0.4, 1.3, 0.4);
        }
        // the sanctum hall
        b.ink(BRICK, M.plain).box(0, 1.28, 0, 19, 7.8, 19);
        // the 52 m shikhara: 20 fine stepped courses alternating carved sandstone and deep terracotta,
        // each with a projecting cornice ledge at its top
        const NC = 20,
          SHIKHARA = [0xc99c6d, 0xb88255, 0xa66d43]; // warm weathered sandstone, not zebra stripes
        let pr = 7.2,
          ph = 9.08;
        for (let i = 0; i < NC; i++) {
          const taper = 0.38 * (1 - (i / NC) * 0.45),
            nr = pr - taper,
            nh = ph + 1.9;
          b.ink(SHIKHARA[i % 3], M.plain);
          b.loft(
            [
              [pr, ph],
              [nr, nh],
              [nr + 0.15, nh],
            ],
            square,
          );
          pr = nr + 0.15;
          ph = nh;
        }
        // dark blind-arch niche accents on all four faces of the shikhara
        b.ink(0x2d1e15, M.plain);
        for (const [dx, dz] of [
          [1, 0],
          [-1, 0],
          [0, 1],
          [0, -1],
        ])
          for (const h of [18, 27, 36]) {
            const t = (h - 9.08) / 38,
              r = 7.2 - 3.9 * Math.pow(t, 1.22);
            b.box(dx * (r + 0.02), h, dz * (r + 0.02), dx ? 0.15 : 1.1, 1.8, dz ? 0.15 : 1.1);
          }
        // the recessed dark-arched east portal doorway, flanked by carved pillars
        b.ink(0x2d1e15, M.plain).box(9.3, 1.28, 0, 0.4, 5.2, 3.0);
        b.ink(SAND, M.plain);
        b.box(9.8, 1.28, 2.1, 0.6, 5.8, 0.6);
        b.box(9.8, 1.28, -2.1, 0.6, 5.8, 0.6);
        b.box(9.8, 7.08, 0, 0.6, 0.5, 4.8);
        // the circular fluted lotus-amalaka (16 sides) and the tapered gold kalasha, to 52 m
        b.ink(GOLD, M.gold).loft(
          [
            [3.5, 47.08],
            [3.5, 47.7],
            [3.15, 48.1],
            [3.15, 48.6],
            [2.3, 48.6],
            [2.3, 49.1],
            [0, 49.1],
          ],
          16,
        );
        b.ink(GOLD, M.gold).loft(
          [
            [1.2, 49.1],
            [1.4, 49.5],
            [1.1, 50.1],
            [0.7, 50.7],
            [0.45, 51.3],
            [0.2, 51.7],
            [0, 52],
          ],
          8,
        );
        // four corner miniature spires with cream/ochre alternating tiers and circular gold finials
        for (const sx of [1, -1])
          for (const sz of [1, -1]) {
            let cr = 1.5,
              ch = 9.08;
            for (let i = 0; i < 7; i++) {
              const nr2 = cr - 0.13,
                nh2 = ch + 1.9;
              b.ink(SHIKHARA[i % 3], M.plain);
              b.loft(
                [
                  [cr, ch],
                  [nr2, nh2],
                  [nr2 + 0.08, nh2],
                ],
                square,
                sx * 7.9,
                0,
                sz * 7.9,
              );
              cr = nr2 + 0.08;
              ch = nh2;
            }
            b.ink(GOLD, M.gold).loft([[0.55, ch], [0.55, ch + 0.5], [0.3, ch + 0.9], [0, ch + 1.4]], 10, sx * 7.9, 0, sz * 7.9);
          }
        // the entrance hall on the east front
        b.ink(BRICK, M.plain).box(13.5, 1.28, 0, 9, 7, 15);
        b.ink(PALE, M.stone).box(13.5, 8.28, 0, 9.6, 0.6, 15.6);
      }
      // 27 miniature votive stupas in tight clusters round the north, south and west sides of the
      // plinth, clear of the east porch walkway and the Bodhi Tree railing
      const STUPAS = [
        [-13.5, -17.5], [-9.2, -17.5], [-4.8, -17.5], [4.6, -17.5], [9.0, -17.5], [13.4, -17.5],
        [-11.2, -20.8], [-6.4, -20.8], [6.2, -20.8], [11.0, -20.8],
        [-13.5, 17.5], [-9.2, 17.5], [-4.8, 17.5], [4.6, 17.5], [9.0, 17.5], [13.4, 17.5],
        [-11.2, 20.8], [-6.4, 20.8], [6.2, 20.8], [11.0, 20.8],
        [-21.2, -12.8], [-23.6, -10.4], [-20.9, -8.4],
        [-22.9, 8.4], [-20.7, 10.4], [-23.3, 12.8], [-21.5, 13.8],
      ];
      for (let i = 0; i < STUPAS.length; i++) {
        const [px, pz] = STUPAS[i];
        const h = 1.2 + ((i * 7) % 5) * 0.65,
          r = h * 0.3;
        b.ink(i % 2 ? SAND : TERRA, M.plain);
        b.loft(
          [
            [r * 1.4, 0.08],
            [r * 1.4, h * 0.12],
            [r, h * 0.12],
            [r, h * 0.5],
            [r * 0.75, h * 0.68],
            [r * 0.35, h * 0.84],
            [0, h],
          ],
          8,
          px,
          0,
          pz,
        );
      }
      // the pale stone railing round the Bodhi Tree and the Vajrasana, west of the tower
      const RX = -27,
        RZ = 0,
        RW = 7.5,
        RD = 6;
      b.ink(PALE, M.stone);
      for (const s of [1, -1]) {
        b.box(RX, 0.08, RZ + s * RD, 2 * RW, 1.1, 0.35); // the north and south rails
        b.box(RX + s * RW, 0.08, RZ, 0.35, 1.1, 2 * RD); // the east and west rails
      }
      for (const sx of [1, -1]) for (const sz of [1, -1]) b.box(RX + sx * RW, 0.08, RZ + sz * RD, 0.7, 1.7, 0.7);
      // the gilded Vajrasana throne slab under the Bodhi Tree
      b.ink(0xc9a24a, M.gold).box(RX, 0.08, RZ, 9, 0.5, 7);
      // the Bodhi Tree: a thick gnarled trunk with root buttresses
      b.ink(0x5a3d28, M.plain);
      b.rod([RX, 0.58, RZ], [RX, 6.5, RZ], 1.1, 0.7, 8);
      for (const [dx, dz] of [
        [1.5, 0],
        [-1.5, 0],
        [0, 1.5],
        [0, -1.5],
        [1.1, 1.1],
        [-1.1, -1.1],
      ])
        b.rod([RX + dx * 1.8, 0.08, RZ + dz * 1.8], [RX + dx * 0.3, 2.5, RZ + dz * 0.3], 0.35, 0.5, 6);
      // four subtle angled root buttresses round the trunk
      for (const [dx, dz] of [
        [1, 1],
        [1, -1],
        [-1, 1],
        [-1, -1],
      ])
        b.rod([RX + dx * 2.1, 0.08, RZ + dz * 2.1], [RX + dx * 0.45, 3.4, RZ + dz * 0.45], 0.45, 0.22, 6);
      // the crown: 14 overlapping rounded lobes in three natural greens
      const GREENS = [0x2b5126, 0x38632e, 0x467236],
        LOBES = [
          [0, 8.5, 0, 5.5],
          [3.5, 8, 1.5, 4.2],
          [-3.5, 8, -1.5, 4.2],
          [1.5, 8, -3.5, 4.0],
          [-1.5, 8, 3.5, 4.0],
          [4.5, 9.5, -1, 3.5],
          [-4.5, 9.5, 1, 3.5],
          [1, 10, 4.5, 3.5],
          [-1, 10, -4.5, 3.5],
          [2.5, 11, 2.5, 3.0],
          [-2.5, 11, -2.5, 3.0],
          [0, 12, 0, 3.8],
          [3, 10.5, -3, 2.8],
          [-3, 10.5, 3, 2.8],
        ];
      for (let i = 0; i < LOBES.length; i++) {
        const [dx, dy, dz, r] = LOBES[i];
        b.ink(GREENS[i % 3], M.leaf);
        b.loft(
          [
            [r, dy - r * 0.6],
            [r * 1.05, dy],
            [r * 0.7, dy + r * 0.5],
            [0, dy + r * 0.8],
          ],
          10,
          RX + dx,
          0,
          RZ + dz,
        );
      }
      // WO-006: four subtle lawn beds inset ~4 m from the outer wall in the corners, keeping wide margins round all
      // four axial walkways, the temple footprint, the Bodhi Tree and the 27 votive stupas; low rounded trees tucked
      // strictly inside the beds, and carved sandstone lamps flanking the walkways and the outer corners so dusk
      // (19:12) reads warm and inviting. All of it stands on the plaza slab, clear of the GLB and the fallback tower.
      b.ink(0x4d6b3c, M.plain);
      for (const sx of [1, -1]) for (const sz of [1, -1]) b.box(sx * 40, 0.08, sz * 34, 32, 0.06, 16);
      // a crisp low sandstone curb round all four sides of each lawn bed
      b.ink(0xcfc1ab, M.stone);
      for (const sx of [1, -1])
        for (const sz of [1, -1])
          for (const s of [1, -1]) {
            b.box(sx * 40, 0.08, sz * 34 + s * 8, 32.45, 0.12, 0.45); // north/south
            b.box(sx * 40 + s * 16, 0.08, sz * 34, 0.45, 0.12, 16.45); // east/west
          }
      const TGREENS = [0x2e5628, 0x3b6832, 0x274a22],
        TREES = [
          [30, -36, 6.4],
          [40, -32, 5.6],
          [50, -36, 7.2], // NE bed
          [32, 36, 6.0],
          [48, 32, 7.0], // SE bed
          [-30, -36, 6.8],
          [-40, -32, 5.8],
          [-50, -36, 7.4], // NW bed
          [-32, 36, 6.2],
          [-48, 32, 5.6], // SW bed
        ];
      for (let i = 0; i < TREES.length; i++) {
        const [tx, tz, th] = TREES[i],
          tr = 2.0 + (i % 3) * 0.3,
          cy = th - tr * 0.9;
        b.ink(0x5a3d28, M.plain).rod([tx, 0.14, tz], [tx, th * 0.62, tz], 0.42, 0.26, 6);
        for (let k = 0; k < 3; k++) {
          const a = (k / 3) * Math.PI * 2 + i * 1.7,
            lr = tr * (k ? 0.78 : 1);
          b.ink(TGREENS[(i + k) % 3], M.leaf).loft(
            [
              [lr, cy - lr * 0.55],
              [lr * 1.04, cy],
              [lr * 0.72, cy + lr * 0.5],
              [0, cy + lr * 0.85],
            ],
            8,
            tx + Math.cos(a) * tr * 0.45,
            0,
            tz + Math.sin(a) * tr * 0.45,
          );
        }
      }
      const LAMPS = [
        [30, -3.2],
        [30, 3.2],
        [50, -3.2],
        [50, 3.2], // the east walkway
        [-3.2, -30],
        [3.2, -30], // the north walkway
        [-3.2, 30],
        [3.2, 30], // the south walkway
        [-44, -3.2],
        [-44, 3.2], // the west walkway
        [58, -44],
        [58, 44],
        [-58, -44],
        [-58, 44], // the four outer corners
      ];
      for (const [lx, lz] of LAMPS) {
        b.ink(0xcfc1ab, M.stone).box(lx, 0.08, lz, 0.52, 0.16, 0.52);
        b.box(lx, 0.24, lz, 0.26, 1.56, 0.26);
        b.ink(0xffcf82, M.lamp).box(lx, 1.8, lz, 0.56, 0.42, 0.56);
        b.ink(0xcfc1ab, M.stone).box(lx, 2.22, lz, 0.68, 0.12, 0.68);
      }
    },
  },
  {
    name: 'Great Buddha Statue',
    x: -191.4,
    y: -823.6,
    f(b) {
      b.at(-191.4, -823.6, 0);
      // the red-sandstone circular plaza with a low perimeter railing
      b.ink(0xa67a63, M.stone).loft(
        [
          [24, 0],
          [24, 0.08],
        ],
        32,
      );
      b.ink(PALE, M.stone);
      for (let i = 0; i < 24; i++) {
        const a = (i / 24) * Math.PI * 2;
        b.box(Math.cos(a) * 23.5, 0.08, Math.sin(a) * 23.5, 0.3, 0.9, 0.3);
      }
      b.loft(
        [
          [23.8, 0.08],
          [23.8, 0.95],
        ],
        32,
      );
      // the wide lotus-petal base, closed with a flat cap disc at y = 4.5 (WO-026: it stopped as an open hollow
      // ring, showing sunlight through the gap behind the rim)
      b.ink(0xc98a5b, M.plain).loft(
        [
          [8.5, 0.08],
          [8.5, 1.0],
          [7.8, 1.0],
          [7.8, 2.2],
          [6.8, 2.2],
          [6.8, 3.4],
          [5.8, 3.4],
          [5.8, 4.5],
          [0, 4.5],
        ],
        16,
      );
      // the carved lotus-petal rim round the pedestal base
      b.ink(0xd49a68, M.plain);
      for (let i = 0; i < 16; i++) {
        const a = (i / 16) * Math.PI * 2;
        b.loft(
          [
            [0.62, 0.08],
            [0.78, 0.42],
            [0.6, 0.78],
            [0, 0.95],
          ],
          8,
          Math.cos(a) * 8.05,
          0,
          Math.sin(a) * 8.05,
        );
      }
      // WO-024: when the CC0 Pala Buddha GLB stands on the pedestal (mods.greatBuddhaGlb above), only this
      // procedural seated figure above the lotus base (y = 4.5) is left out — the plaza, railing, lotus base and
      // flanking plinths are built either way. If the load failed, this figure is the fallback.
      if (!buddhaGlbReady) {
        // the seated sandstone figure, facing east: 25 m in all, smooth 16-sided curves
        b.ink(0xb9a894, M.stone);
        // the crossed legs: a wide rounded base with knee lobes
        b.loft(
          [
            [5.5, 4.5],
            [5.8, 5.5],
            [5.5, 7.0],
            [4.8, 8.2],
            [3.8, 9.0],
          ],
          16,
        );
        for (const s of [1, -1]) b.loft([[1.8, 5.0], [2.0, 6.0], [1.5, 7.2], [0, 7.8]], 10, 0.5, 0, s * 3.8);
        // the tapered meditating waist and broad rounded shoulders
        b.loft(
          [
            [3.2, 9.0],
            [3.0, 11.0],
            [3.3, 13.5],
            [3.8, 15.5],
            [4.05, 16.9],
            [3.95, 17.9],
            [3.45, 18.7],
            [2.5, 19.15],
            [1.4, 19.4],
          ],
          16,
        );
        // the curved draping robe ridge across the torso
        b.ink(0xae9c88, M.stone).loft(
          [
            [3.95, 12.0],
            [4.15, 13.5],
            [3.85, 15.2],
          ],
          16,
        );
        b.ink(0xb9a894, M.stone);
        // the smooth rounded arms: right hand reaching down over the knee (bhumisparsha), left resting in the lap (dhyana)
        b.rod([1.5, 17.5, 3.2], [4.2, 8.5, 4.2], 0.65, 0.5, 8);
        b.loft([[0.8, 7.8], [0.9, 8.3], [0.5, 8.8], [0, 9.0]], 8, 4.3, 0, 4.3);
        b.rod([-1.5, 17.5, -3.2], [0.8, 11.5, -1.8], 0.65, 0.5, 8);
        b.loft([[0.9, 10.8], [1.0, 11.3], [0.6, 11.8], [0, 12.0]], 8, 1.0, 0, -1.5);
        // the serene rounded head with elongated ears and the curled ushnisha
        b.loft(
          [
            [1.3, 19.4],
            [1.6, 20.2],
            [1.7, 21.5],
            [1.5, 22.8],
            [1.0, 23.8],
            [0.5, 24.4],
            [0.3, 24.7],
            [0, 25],
          ],
          16,
        );
        for (const s of [1, -1]) b.rod([s * 1.5, 22.5, 0], [s * 1.7, 20.0, 0], 0.22, 0.18, 6);
        // the weathered dark hair cap and curled ushnisha, distinct from the sandstone face
        b.ink(0x4a4138, M.plain).loft(
          [
            [1.78, 21.3],
            [1.72, 22.6],
            [1.35, 23.6],
            [0.88, 24.25],
            [0.5, 24.7],
            [0, 25.02],
          ],
          16,
        );
        b.ink(0x4a4138, M.plain).loft(
          [
            [0.48, 24.6],
            [0.55, 24.95],
            [0.35, 25.25],
            [0, 25.4],
          ],
          10,
        );
      } else {
        // Weathered Chunar sandstone backing arch and stepped buttress for the GLB stele.
        b.ink(0x8e6f56, M.stone).box(-2.95, 4.0, 0, 1.6, 11.5, 11.2);
        b.ink(0x8e6f56, M.stone).box(-2.85, 15.5, 0, 1.5, 5.0, 9.6);
        b.ink(0x8e6f56, M.stone);
        b.push()
          .move(-2.85, 20.5, 0)
          .size(0.16, 1, 1)
          .loft(
            [
              [4.8, 0],
              [4.5, 1.4],
              [3.6, 2.5],
              [2.2, 3.2],
              [0, 3.6],
            ],
            10,
          )
          .pop();
        b.ink(0x8e6f56, M.stone).box(-3.75, 4.0, 0, 0.8, 10.5, 1.4);
        b.ink(0x8e6f56, M.stone).box(-3.65, 14.5, 0, 0.6, 6.0, 1.0);
        for (const s of [1, -1]) {
          b.ink(0x8e6f56, M.stone).box(-2.9, 4.0, s * 5.0, 0.8, 12.5, 0.9);
          b.ink(0x765a45, M.stone).box(-2.9, 16.5, s * 5.0, 1.0, 0.3, 1.1);
        }
        b.ink(0x765a45, M.stone).box(-2.95, 9.0, 0, 1.7, 0.18, 11.4);
        b.ink(0x765a45, M.stone).box(-2.95, 14.2, 0, 1.7, 0.18, 11.4);
        b.ink(0x765a45, M.stone).box(-2.85, 18.8, 0, 1.6, 0.18, 9.8);
      }
      // 10 small flanking pedestal plinths with seated statues, 5 north and 5 south
      for (const s of [1, -1])
        for (let i = 0; i < 5; i++) {
          const px = -8 + i * 4,
            pz = s * 14;
          b.ink(0xa67a63, M.stone).box(px, 0.08, pz, 2.0, 1.2, 2.0);
          b.ink(0xb9a894, M.stone);
          b.loft(
            [
              [0.7, 1.28],
              [0.8, 1.8],
              [0.6, 2.4],
              [0.35, 2.9],
              [0, 3.2],
            ],
            8,
            px,
            0,
            pz,
          );
        }
    },
  },
  {
    name: 'Sujata Stupa',
    x: 2005.5,
    y: -29.2,
    f(b) {
      b.at(2005.5, -29.2, 0);
      // the subtle brick/earth apron round the mound
      b.ink(0xa58d72, M.plain).loft(
        [
          [40, 0],
          [40, 0.06],
        ],
        32,
      );
      // the smooth 18-point curved weathered brick dome, rising to ~14 m
      b.ink(0x9e5a3c, M.plain).loft(
        [
          [32, 0.06],
          [31.5, 1.5],
          [30, 3.5],
          [27.5, 5.5],
          [24, 7.5],
          [20, 9.3],
          [15.5, 10.8],
          [11, 12.0],
          [7, 13.0],
          [4, 13.6],
          [2.5, 14.0],
        ],
        18,
      );
      // a lighter weathered band round the middle of the dome
      b.ink(0xb06c4c, M.plain).loft(
        [
          [24.2, 7.4],
          [23.8, 7.8],
          [20.2, 9.2],
        ],
        18,
      );
      // the low ruined brick drum crowning the dome
      b.ink(0x9e5a3c, M.plain).loft(
        [
          [2.8, 14.0],
          [2.8, 15.2],
          [2.2, 15.2],
          [2.2, 16.0],
          [1.2, 16.0],
          [1.2, 16.5],
          [0, 16.8],
        ],
        18,
      );
    },
  },
  {
    name: 'Royal Thai Monastery',
    x: 137.0,
    y: -433.3,
    f(b) {
      b.at(137.0, -433.3, 0);
      // the ordination hall: white walls under a stepped red roof with gilded rim, gables and chofa
      temple(b, 30, 26, 25, { rim: GOLD });
      // the lower entrance porch on the east front
      b.ink(0xe9e4d8, M.white).box(18.5, 0, 0, 7, 5.5, 12);
      b.push().move(18.5, 0, 0);
      thaiRoof(b, 7, 12, 5.5, 3.5, { segs: 2, rim: GOLD });
      b.pop();
    },
  },
  {
    name: 'Tergar Monastery',
    x: -71.7,
    y: 552.5,
    f(b) {
      b.at(-71.7, 552.5, 0);
      // the courtyard paving slab
      b.ink(0xc4b8a5, M.stone).box(0, 0, 4, 72, 0.07, 74);
      tibetan(b, 40, 28, 11, 2.4, 4.5); // the gold-roofed prayer hall
      // a lower wing of monk cells along the south side, white with a crimson band and a flat roof
      b.ink(WHITE, M.white).box(0, 0, 20, 46, 7.5, 12);
      b.ink(CRIMSON, M.plain).box(0, 7.5, 20, 46.6, 1.6, 12.6);
      b.ink(PALE, M.stone).box(0, 9.1, 20, 46.8, 0.4, 12.8);
      // two rows of dark recessed Tibetan windows with crimson/saffron lintel awnings
      // across all four walls of the main hall
      const WIN = 0x1a1210,
        AWN1 = 0x8c1f2b,
        AWN2 = 0xc8690f;
      for (const row of [0, 1]) {
        const wy = 3.5 + row * 3.5;
        // east and west walls of the main hall (40 long, 28 wide, 11 tall)
        for (let i = -3; i <= 3; i++) {
          for (const s of [1, -1]) {
            b.ink(WIN, M.plain).box(s * 20.05, wy, i * 3.5, 0.15, 1.6, 1.1);
            b.ink(i % 2 ? AWN1 : AWN2, M.plain).box(s * 20.1, wy + 1.7, i * 3.5, 0.3, 0.25, 1.5);
          }
        }
        // north and south walls of the main hall
        for (let i = -2; i <= 2; i++) {
          for (const s of [1, -1]) {
            b.ink(WIN, M.plain).box(i * 5.0, wy, s * 14.05, 1.1, 1.6, 0.15);
            b.ink(i % 2 ? AWN2 : AWN1, M.plain).box(i * 5.0, wy + 1.7, s * 14.1, 1.5, 0.25, 0.3);
          }
        }
        // the south monk wing (46 long, 12 deep, at z=20)
        for (let i = -4; i <= 4; i++) {
          b.ink(WIN, M.plain).box(i * 4.5, wy, 26.05, 1.0, 1.4, 0.15);
          b.ink(i % 2 ? AWN1 : AWN2, M.plain).box(i * 4.5, wy + 1.5, 26.1, 1.4, 0.22, 0.3);
          b.ink(WIN, M.plain).box(i * 4.5, wy, 13.95, 1.0, 1.4, 0.15);
          b.ink(i % 2 ? AWN2 : AWN1, M.plain).box(i * 4.5, wy + 1.5, 13.9, 1.4, 0.22, 0.3);
        }
      }
      // the columned east entrance porch: crimson pillars, gilded lintel, gold Dharma wheel above the door
      b.ink(0x8c1f2b, M.plain);
      for (const s of [1, -1]) b.rod([22, 0.07, s * 3.5], [22, 6.5, s * 3.5], 0.4, 0.35, 8);
      b.ink(GOLD, M.gold).box(22, 6.5, 0, 1.2, 0.6, 8.5);
      b.ink(GOLD, M.gold).loft(
        [
          [1.5, 7.1],
          [1.5, 7.5],
          [1.2, 7.8],
          [1.2, 8.3],
          [0, 8.3],
        ],
        16,
        22,
        0,
        0,
      );
      // prayer-flag strings: rod poles with tiny multi-colour boxes in blue/white/red/green/yellow
      const FLAGS = [0x2b3f8f, 0xe8e4da, 0xb03030, 0x2f7a3f, 0xd4a017];
      for (const [px, pz, tx, tz] of [
        [24, -12, 24, 30],
        [-24, -12, -24, 30],
        [24, 30, -24, 30],
      ]) {
        b.ink(0x5a4a3a, M.plain).rod([px, 0.07, pz], [px, 8.5, pz], 0.12, 0.08, 6);
        b.rod([tx, 0.07, tz], [tx, 8.5, tz], 0.12, 0.08, 6);
        const n = 12;
        for (let i = 0; i <= n; i++) {
          const t = i / n,
            fx = px + (tx - px) * t,
            fz = pz + (tz - pz) * t,
            fy = 8.5 - Math.sin(t * Math.PI) * 1.2;
          b.ink(FLAGS[i % 5], M.plain).box(fx, fy - 0.4, fz, 0.5, 0.7, 0.06);
        }
      }
    },
  },
  {
    name: 'Karma Temple',
    x: -87.4,
    y: -711.0,
    f(b) {
      b.at(-87.4, -711.0, 0);
      tibetan(b, 24, 20, 8.5, 2, 3.5);
      // the entrance porch on the east front
      b.ink(WHITE, M.white).box(14.5, 0, 0, 6, 6, 10);
      b.ink(CRIMSON, M.plain).box(14.5, 6, 0, 6.6, 1.2, 10.6);
      b.ink(PALE, M.stone).box(14.5, 7.2, 0, 6.8, 0.3, 10.8);
    },
  },
  {
    name: 'Indosan Nippon Japanese Temple',
    x: 50.3,
    y: -749.7,
    f(b) {
      b.at(50.3, -749.7, 0);
      // the gravel courtyard slab, sized to sit strictly inside the cleared plot
      b.ink(0xd6cfc0, M.stone).box(-0.3, 0, 0.3, 43.4, 0.07, 43.4);
      // a Japanese hall: cream walls under a broad, low hipped roof of dark grey tile with deep eaves
      b.ink(PALE, M.stone).box(0, 0, 0, 34, 0.8, 30); // the stone plinth
      b.ink(0xeee9dd, M.white).box(0, 0.8, 0, 26, 6.5, 20); // the hall
      b.ink(TILE, M.plain).loft(
        [[15.5, 7.3], [15.5, 8.3], [10, 9.3], [4.5, 12.2], [4.5, 12.7], [0, 13.3]], // prettier-ignore
        rect(20 / 26),
      );
      // vermilion columns along the east front
      b.ink(0xb5441c, M.plain);
      for (let i = -2; i <= 2; i++) b.rod([13.2, 0.8, i * 4.4], [13.2, 7.3, i * 4.4], 0.32, 0.32, 6);
      // dark timber vertical lattice over shoji window bands on all four walls
      const SHOJI = 0xdfd8c8, TIMBER = 0x2a2018;
      b.ink(SHOJI, M.plain);
      b.box(13.05, 2.2, 0, 0.12, 3.6, 17);
      b.box(-13.05, 2.2, 0, 0.12, 3.6, 17);
      b.box(0, 2.2, -10.05, 23, 3.6, 0.12);
      b.box(0, 2.2, 10.05, 23, 3.6, 0.12);
      b.ink(TIMBER, M.plain);
      for (const s of [1, -1]) {
        b.box(s * 13.14, 2.2, 0, 0.1, 0.2, 17);
        b.box(s * 13.14, 5.6, 0, 0.1, 0.2, 17);
        b.box(0, 2.2, s * 10.14, 23, 0.2, 0.1);
        b.box(0, 5.6, s * 10.14, 23, 0.2, 0.1);
        for (const i of [-7.7, -5.5, -3.3, -1.1, 1.1, 3.3, 5.5, 7.7]) b.box(s * 13.14, 2.38, i, 0.1, 3.24, 0.14);
        for (const i of [-10, -7.5, -5, -2.5, 0, 2.5, 5, 7.5, 10]) b.box(i, 2.38, s * 10.14, 0.14, 3.24, 0.1);
      }
      // gold caps on the four ends of the roof's top ridge
      b.ink(GOLD, M.gold);
      for (const sx of [1, -1]) for (const sz of [1, -1]) b.box(sx * 4.5, 12.45, sz * 3.46, 0.8, 0.5, 0.8);
      // the vermilion torii-style front gate on the east side
      b.ink(0xb5441c, M.plain);
      for (const s of [1, -1]) b.rod([19.5, 0.07, s * 2.4], [19.5, 5.0, s * 2.4], 0.3, 0.26, 8);
      b.box(19.5, 4.1, 0, 0.45, 0.28, 5.4);
      b.box(19.5, 5.0, 0, 0.8, 0.3, 6.8);
    },
  },
  {
    name: 'Daijokyo Buddhist House',
    x: -142.3,
    y: -745.6,
    f(b) {
      b.at(-142.3, -745.6, 0);
      // the walkway apron: round the house, along to the school, and round the school
      b.ink(0xc4b8a5, M.stone);
      b.box(0, 0, 0, 34, 0.07, 22);
      b.box(-17.1, 0, 18, 4, 0.07, 16);
      b.box(-17.1, 0, 31.9, 24, 0.07, 18);
      // the house: two storeys of cream wall under a hipped roof of dark tile
      b.ink(0xe6ddc8, M.plain).box(0, 0, 0, 30, 8, 18);
      b.ink(0x5a4a3a, M.plain).box(0, 3.9, 0, 30.3, 0.35, 18.3); // the band between the storeys
      b.ink(TILE, M.plain).loft([[16.5, 8], [16.5, 8.8], [5, 11.6], [5, 12.1], [0, 12.7]], rect(18 / 30));
      // recessed dark window rows on both floors of the house
      b.ink(0x1a1210, M.plain);
      for (const y of [1.2, 4.9]) {
        for (const i of [-6, -2, 2, 6]) {
          b.box(15.06, y, i, 0.12, 1.6, 1.2);
          b.box(-15.06, y, i, 0.12, 1.6, 1.2);
        }
        for (const i of [-10, -5, 0, 5, 10]) {
          b.box(i, y, -9.06, 1.2, 1.6, 0.12);
          b.box(i, y, 9.06, 1.2, 1.6, 0.12);
        }
      }
      // the school, southwest of the house at its mapped place
      b.push().move(-17.1, 0, 31.9);
      b.ink(0xe6ddc8, M.plain).box(0, 0, 0, 20, 6, 14);
      b.ink(TILE, M.plain).loft([[11.5, 6], [11.5, 6.7], [3.5, 8.8], [3.5, 9.2], [0, 9.7]], rect(14 / 20));
      // recessed dark window rows on the school
      b.ink(0x1a1210, M.plain);
      for (const y of [1.3, 3.5]) {
        for (const i of [-4.5, -1.5, 1.5, 4.5]) {
          b.box(10.06, y, i, 0.12, 1.3, 1.1);
          b.box(-10.06, y, i, 0.12, 1.3, 1.1);
        }
        for (const i of [-6, 0, 6]) {
          b.box(i, y, -7.06, 1.1, 1.3, 0.12);
          b.box(i, y, 7.06, 1.1, 1.3, 0.12);
        }
      }
      b.pop();
      // the small entry porch canopy on the east front of the house
      b.ink(0x1a1210, M.plain).box(15.06, 0, 0, 0.12, 2.4, 1.7);
      b.ink(0x5a4a3a, M.plain);
      for (const s of [1, -1]) b.rod([16.4, 0.07, s * 1.3], [16.4, 2.7, s * 1.3], 0.12, 0.1, 6);
      b.ink(TILE, M.plain).box(16.1, 2.7, 0, 2.4, 0.16, 3.6);
    },
  },
  {
    name: 'Bhutanese Temple',
    x: 80.9,
    y: -635.2,
    f(b) {
      b.at(80.9, -635.2, 0);
      // the paved courtyard slab, sized to sit strictly inside the cleared plot
      b.ink(0xc9bfae, M.stone).box(0.1, 0, 0.3, 31.4, 0.07, 32.4);
      // whitewashed walls under a broad crimson band and a gilded roof, with a central tower (utse) above it
      b.ink(0xefe9dc, M.white).box(0, 0, 0, 18, 7, 18);
      b.ink(CRIMSON, M.plain).box(0, 7, 0, 18.6, 2.6, 18.6);
      b.ink(GOLD, M.gold).loft([[10.2, 9.6], [10.2, 10.4], [0, 14]], square);
      b.ink(0xefe9dc, M.white).box(0, 9.6, 0, 6, 5.4, 6); // the utse rising through the roof
      b.ink(CRIMSON, M.plain).box(0, 15, 0, 6.5, 1.3, 6.5);
      b.ink(GOLD, M.gold).loft([[3.6, 16.3], [3.6, 16.9], [0, 18.6]], square);
      // dark recessed Bhutanese windows with small crimson lintels on the hall and the utse
      b.ink(0x1a1210, M.plain);
      for (const i of [-5, 0, 5]) {
        b.box(-9.06, 3.0, i, 0.14, 2.0, 1.3);
        b.box(i, 3.0, -9.06, 1.3, 2.0, 0.14);
        b.box(i, 3.0, 9.06, 1.3, 2.0, 0.14);
      }
      for (const i of [-5, 5]) b.box(9.06, 3.0, i, 0.14, 2.0, 1.3);
      for (const [x, z] of [
        [-3.06, 0],
        [3.06, 0],
        [0, -3.06],
        [0, 3.06],
      ])
        b.box(x, 13.2, z, x ? 0.14 : 1.0, 1.4, x ? 1.0 : 0.14);
      b.ink(CRIMSON, M.plain);
      for (const i of [-5, 0, 5]) {
        b.box(-9.16, 5.05, i, 0.32, 0.22, 1.7);
        b.box(i, 5.05, -9.16, 1.7, 0.22, 0.32);
        b.box(i, 5.05, 9.16, 1.7, 0.22, 0.32);
      }
      for (const i of [-5, 5]) b.box(9.16, 5.05, i, 0.32, 0.22, 1.7);
      for (const [x, z] of [
        [-3.16, 0],
        [3.16, 0],
        [0, -3.16],
        [0, 3.16],
      ])
        b.box(x, 14.65, z, x ? 0.32 : 1.4, 0.2, x ? 1.4 : 0.32);
      // the front door and steps on the east front
      b.ink(0x1a1210, M.plain).box(9.06, 0.45, 0, 0.14, 2.2, 1.7);
      b.ink(0xcfc4ae, M.stone);
      b.box(10.1, 0.07, 0, 2.2, 0.38, 3.2);
      b.box(11.8, 0.07, 0, 1.2, 0.26, 3.2);
      b.box(12.9, 0.07, 0, 1.0, 0.13, 3.2);
      // two prayer-flag poles flanking the front, with a string of flags between them
      const FLAGS = [0x2b3f8f, 0xe8e4da, 0xb03030, 0x2f7a3f, 0xd4a017];
      b.ink(0x5a4a3a, M.plain);
      b.rod([13.0, 0.07, -6.0], [13.0, 7.0, -6.0], 0.1, 0.08, 6);
      b.rod([13.0, 0.07, 6.0], [13.0, 7.0, 6.0], 0.1, 0.08, 6);
      for (let i = 0; i <= 10; i++) {
        const t = i / 10,
          fz = -6.0 + 12.0 * t,
          fy = 7.0 - Math.sin(t * Math.PI) * 1.0;
        b.ink(FLAGS[i % 5], M.plain).box(13.0, fy - 0.35, fz, 0.06, 0.6, 0.5);
      }
    },
  },
  {
    name: 'Chinese Temple',
    x: 368.1,
    y: -176.0,
    f(b) {
      b.at(368.1, -176.0, 0);
      // the paved courtyard slab, sized to sit strictly inside the cleared plot
      b.ink(0xbfb7a6, M.stone).box(-0.1, 0, 0, 41.4, 0.07, 43.4);
      // red pillars and cream walls under a green glazed roof with upturned eaves
      b.ink(PALE, M.stone).box(0, 0, 0, 32, 1, 30); // the stone terrace
      b.ink(0xe8e0d0, M.plain).box(0, 1, 0, 24, 6, 22); // the hall
      b.ink(0x8a2f2a, M.plain).box(0, 1, 0, 24.5, 1.1, 22.5); // the red base band
      b.ink(0x2f4f3e, M.plain).loft(
        [[13.8, 7], [14.6, 7.7], [11.5, 8.8], [11.5, 9.4], [3.5, 12.6], [3.5, 13.1], [0, 13.6]], // prettier-ignore
        rect(22 / 24),
      );
      // the row of red pillars along the east front, and the lanterns under the eaves
      b.ink(0x8a2f2a, M.plain);
      for (let i = -2; i <= 2; i++) b.rod([12.4, 1, i * 4.6], [12.4, 7, i * 4.6], 0.34, 0.34, 6);
      b.ink(0xc0392b, M.lamp);
      for (let i = -2; i <= 2; i++) b.box(13.4, 6.1, i * 4.6, 0.7, 0.9, 0.7);
      // dark windows on the north, south and west walls of the hall
      b.ink(0x1a1210, M.plain);
      for (const i of [-8, -4, 0, 4, 8]) {
        b.box(i, 3.2, -11.05, 1.4, 1.8, 0.15);
        b.box(i, 3.2, 11.05, 1.4, 1.8, 0.15);
      }
      for (const i of [-7.5, -2.5, 2.5, 7.5]) b.box(-12.05, 3.2, i, 0.15, 1.8, 1.4);
      // the gold finial on the roof ridge
      b.ink(GOLD, M.gold).rod([0, 13.5, 0], [0, 14.8, 0], 0.25, 0.06, 8);
      b.ink(GOLD, M.gold).loft([[0.45, 14.7], [0.5, 15.0], [0.3, 15.3], [0, 15.5]], 8);
      // the low red courtyard wall with a green cap, open at the east gate
      b.ink(0x8a2f2a, M.plain);
      b.box(-0.1, 0.07, -21.2, 40.4, 1.3, 0.5);
      b.box(-0.1, 0.07, 21.2, 40.4, 1.3, 0.5);
      b.box(-20.3, 0.07, 0, 0.5, 1.3, 42.4);
      b.box(20.1, 0.07, -12.2, 0.5, 1.3, 18.0);
      b.box(20.1, 0.07, 12.2, 0.5, 1.3, 18.0);
      b.ink(0x2f4f3e, M.plain);
      b.box(-0.1, 1.37, -21.2, 40.8, 0.15, 0.7);
      b.box(-0.1, 1.37, 21.2, 40.8, 0.15, 0.7);
      b.box(-20.3, 1.37, 0, 0.7, 0.15, 42.8);
      b.box(20.1, 1.37, -12.2, 0.7, 0.15, 18.4);
      b.box(20.1, 1.37, 12.2, 0.7, 0.15, 18.4);
      // the paifang archway gate on the east edge
      b.ink(0x8a2f2a, M.plain);
      for (const s of [1, -1]) b.rod([20.0, 0.07, s * 2.6], [20.0, 5.2, s * 2.6], 0.35, 0.3, 8);
      b.box(20.0, 4.1, 0, 0.4, 0.3, 5.6);
      b.box(20.0, 5.2, 0, 0.55, 0.45, 6.6);
      b.ink(0x2f4f3e, M.plain);
      b.box(20.0, 5.65, 0, 1.5, 0.2, 7.2);
      b.box(20.0, 5.85, 0, 1.1, 0.16, 6.4);
      b.ink(GOLD, M.gold).loft([[0.28, 0], [0.32, 0.22], [0.16, 0.4], [0, 0.52]], 8, 20.0, 6.01, 0);
    },
  },
  {
    name: 'Vien-Giak Vietnamese Temple',
    x: 408.7,
    y: 49.5,
    f(b) {
      b.at(408.7, 49.5, 0);
      // the courtyard slab, sized to sit strictly inside the cleared plot
      b.ink(0xc9b8a3, M.stone).box(-0.2, 0, 0, 48.4, 0.07, 42.4);
      // the hall: dark red walls under a grey-green tiled roof with gently upturned eaves
      b.ink(0x7a3b2e, M.plain).box(0, 0, 0, 26, 7, 20);
      b.ink(0x455a4c, M.plain).loft(
        [[14.5, 7], [15.2, 7.7], [11, 8.9], [11, 9.5], [3.5, 12.4], [3.5, 12.9], [0, 13.4]], // prettier-ignore
        rect(20 / 26),
      );
      // dark arched windows on the hall, and the arched east doorway
      archWindow(b, 13.07, 0, 0, 1.9, 3.0, 'x');
      for (const i of [-6.5, 6.5]) archWindow(b, 13.07, 2.2, i, 1.3, 2.2, 'x');
      for (const i of [-6, 6]) archWindow(b, -13.07, 2.2, i, 1.3, 2.2, 'x');
      for (const i of [-9, -3, 3, 9]) {
        archWindow(b, i, 2.2, -10.07, 1.3, 2.2, 'z');
        archWindow(b, i, 2.2, 10.07, 1.3, 2.2, 'z');
      }
      // the gold crest on the hall roof ridge
      b.ink(GOLD, M.gold);
      for (const sx of [1, -1]) for (const sz of [1, -1]) b.box(sx * 3.5, 12.75, sz * 2.69, 0.7, 0.4, 0.7);
      b.ink(GOLD, M.gold).loft([[0.45, 13.3], [0.5, 13.6], [0.28, 13.9], [0, 14.1]], 8);
      // the multi-storey tower on the west side, each roof a deck round the storey above
      b.push().move(-15.5, 0, 0);
      b.ink(0x7a3b2e, M.plain).box(0, 0, 0, 8, 9, 8);
      b.ink(0x455a4c, M.plain).loft([[5.6, 9], [5.6, 9.7], [3.4, 11.3], [3.4, 11.6]], square);
      // dark arched windows on all three tower tiers
      archWindow(b, -4.07, 3.0, 0, 1.2, 2.0, 'x');
      archWindow(b, 0, 3.0, -4.07, 1.2, 2.0, 'z');
      archWindow(b, 0, 3.0, 4.07, 1.2, 2.0, 'z');
      b.ink(0x7a3b2e, M.plain).box(0, 11.6, 0, 6, 4.5, 6);
      b.ink(0x455a4c, M.plain).loft([[4.4, 16.1], [4.4, 16.8], [2.6, 18.1], [2.6, 18.4]], square);
      for (const [x, z] of [
        [-3.07, 0],
        [3.07, 0],
        [0, -3.07],
        [0, 3.07],
      ])
        archWindow(b, x, 13.0, z, 1.0, 1.6, x ? 'x' : 'z');
      b.ink(0x7a3b2e, M.plain).box(0, 18.4, 0, 4, 3.2, 4);
      b.ink(0x455a4c, M.plain).loft([[3.1, 21.6], [3.1, 22.2], [0, 23.8]], square);
      for (const [x, z] of [
        [-2.07, 0],
        [2.07, 0],
        [0, -2.07],
        [0, 2.07],
      ])
        archWindow(b, x, 19.4, z, 0.9, 1.2, x ? 'x' : 'z');
      b.ink(GOLD, M.gold).rod([0, 23.8, 0], [0, 25.4, 0], 0.18, 0.03, 6);
      b.pop();
      // the twin entry gate pillars on the east edge of the courtyard
      b.ink(0x7a3b2e, M.plain);
      for (const s of [1, -1]) b.box(22.0, 0.07, s * 2.8, 0.7, 3.9, 0.7);
      b.ink(GOLD, M.gold);
      for (const s of [1, -1]) {
        b.box(22.0, 3.97, s * 2.8, 0.95, 0.22, 0.95);
        b.loft([[0.32, 0], [0.36, 0.22], [0.2, 0.42], [0, 0.55]], 8, 22.0, 4.19, s * 2.8);
      }
    },
  },
  {
    name: 'Burmese Temple',
    x: 1055.4,
    y: 363.9,
    f(b) {
      b.at(1055.4, 363.9, 0);
      // the courtyard slab
      b.ink(0xd8cbb8, M.stone).box(0, 0, 0, 34, 0.07, 26);
      // white walls under a tiered pyatthat roof: receding gilded tiers and a spire
      b.ink(0xefe9dc, M.white).box(0, 0, 0, 22, 7, 14);
      b.ink(GOLD, M.gold).loft([[12.5, 7], [12.5, 7.8], [8.5, 9.6], [8.5, 10]], rect(14 / 22));
      b.ink(0xefe9dc, M.white).box(0, 10, 0, 13, 2.8, 10);
      b.ink(GOLD, M.gold).loft([[7, 12.8], [7, 13.5], [4, 15], [4, 15.4]], rect(10 / 13));
      b.ink(0xefe9dc, M.white).box(0, 15.4, 0, 6, 2.4, 5);
      b.ink(GOLD, M.gold).loft([[3.6, 17.8], [3.6, 18.4], [0, 19.8]], rect(5 / 6));
      b.ink(GOLD, M.gold).rod([0, 19.8, 0], [0, 21.8, 0], 0.2, 0.03, 6);
      // the dark arched doorway and window row on the white base
      archWindow(b, 11.07, 0, 0, 2.0, 3.0, 'x');
      for (const i of [-4.5, 4.5]) archWindow(b, 11.07, 2.4, i, 1.2, 1.8, 'x');
      for (const i of [-4, 0, 4]) archWindow(b, -11.07, 2.4, i, 1.2, 1.8, 'x');
      for (const i of [-6, 0, 6]) {
        archWindow(b, i, 2.4, -7.07, 1.2, 1.8, 'z');
        archWindow(b, i, 2.4, 7.07, 1.2, 1.8, 'z');
      }
      // the stepped gold hti rings on the spire
      b.ink(GOLD, M.gold);
      for (const [r, y] of [
        [0.5, 20.1],
        [0.42, 20.5],
        [0.34, 20.9],
        [0.26, 21.3],
      ])
        b.loft(
          [
            [r, 0],
            [r * 1.04, 0.06],
            [r * 0.6, 0.14],
          ],
          10,
          0,
          y,
          0,
        );
      // four small white and gold corner stupas
      for (const sx of [1, -1])
        for (const sz of [1, -1]) {
          b.ink(0xefe9dc, M.white).box(sx * 13.5, 0.07, sz * 9.5, 1.7, 0.6, 1.7);
          b.ink(GOLD, M.gold).loft(
            [
              [0.75, 0.67],
              [0.8, 1.0],
              [0.6, 1.6],
              [0.35, 2.0],
              [0.15, 2.2],
              [0, 2.35],
            ],
            8,
            sx * 13.5,
            0,
            sz * 9.5,
          );
          b.ink(GOLD, M.gold).rod([sx * 13.5, 2.35, sz * 9.5], [sx * 13.5, 2.75, sz * 9.5], 0.06, 0.02, 6);
        }
    },
  },
  {
    // WO-006: the five landmarks verified via pipeline/lookup.py on 2026-12-27, coords in docs/bodh-gaya/LANDMARKS.md
    name: 'Archaeological Museum',
    x: 389.3,
    y: -348.2,
    f(b) {
      b.at(389.3, -348.2, 0);
      // the paved plaza and the front walkway to the portico
      b.ink(0xcfc4ae, M.stone).box(0, 0, 0, 44, 0.07, 42);
      b.ink(0xdcd0bc, M.stone).box(20.25, 0.07, 0, 5.5, 0.03, 4.5);
      // the cream colonial block on a pale plinth, under a low terracotta hipped roof
      b.ink(0xcfc4ae, M.stone).box(-2.5, 0.07, 0, 31, 0.6, 23);
      b.ink(0xdfd5c2, M.plain).box(-2.5, 0.67, 0, 30, 6.6, 22);
      b.ink(0xdfd5c2, M.plain).box(-2.5, 7.27, 0, 31, 0.35, 23);
      b.ink(0x9c563a, M.plain).loft(
        [
          [16.2, 7.62],
          [16.2, 8.1],
          [9.5, 9.6],
          [3.0, 10.5],
          [0, 10.8],
        ],
        rect(23 / 31),
        -2.5,
        0,
        0,
      );
      // the pillared front portico on the east front, with its own low terracotta roof
      b.ink(0xcfc4ae, M.stone).box(15, 0.07, 0, 5, 0.25, 18);
      for (const lz of [-7.5, -4.5, -1.5, 1.5, 4.5, 7.5]) {
        b.ink(0xe8e4da, M.white).box(16.6, 0.32, lz, 0.62, 0.18, 0.62);
        b.rod([16.6, 0.5, lz], [16.6, 5.0, lz], 0.28, 0.24, 8);
        b.box(16.6, 5.0, lz, 0.6, 0.22, 0.6);
      }
      b.ink(0xdfd5c2, M.plain).box(15, 5.22, 0, 5.4, 0.7, 18.6);
      b.ink(0x9c563a, M.plain).loft([[3.0, 5.92], [3.0, 6.15], [0, 7.0]], rect(18.6 / 6.0), 15, 0, 0);
      b.ink(0xcfc4ae, M.stone).box(18.3, 0.07, 0, 1.6, 0.15, 6.5);
      // dark recessed arched windows on all four walls, and the arched east door under the portico
      archWindow(b, 12.55, 0.32, 0, 2.3, 3.3, 'x');
      for (const s of [1, -1]) archWindow(b, 12.55, 1.9, s * 10.2, 1.2, 2.5, 'x');
      for (const lz of [-8, -4, 0, 4, 8]) archWindow(b, -17.55, 1.9, lz, 1.35, 2.5, 'x');
      for (const lx of [-14, -9, -4, 1, 6, 11]) {
        archWindow(b, lx, 1.9, -11.05, 1.35, 2.5, 'z');
        archWindow(b, lx, 1.9, 11.05, 1.35, 2.5, 'z');
      }
    },
  },
  {
    name: 'Shechen Tibetan Temple and Institute',
    x: 379.8,
    y: -76.6,
    f(b) {
      b.at(379.8, -76.6, 0);
      // the courtyard slab covering both mapped buildings
      b.ink(0xc4b8a5, M.stone).box(-6, 0, -16, 52, 0.07, 62);
      // the main hall at the surveyed temple middle: white walls, crimson frieze, gilded roof
      tibetan(b, 30, 22, 9, 2.2, 4);
      // the lower white/crimson Institute wing at its exact offset: 16.1 m west, 36.2 m north (z is minus north)
      b.ink(WHITE, M.white).box(-16.1, 0.07, -36.2, 24, 6, 14);
      b.ink(CRIMSON, M.plain).box(-16.1, 6.07, -36.2, 24.6, 1.4, 14.6);
      b.ink(PALE, M.stone).box(-16.1, 7.47, -36.2, 24.8, 0.3, 14.8);
      // two rows of dark recessed windows with crimson/saffron lintel awnings across the hall walls
      const WIN = 0x1a1210,
        AWN1 = 0x8c1f2b,
        AWN2 = 0xc8690f;
      for (const row of [0, 1]) {
        const wy = 3.0 + row * 3.2;
        for (let i = -2; i <= 2; i++) {
          for (const s of [1, -1]) {
            if (!(s === 1 && i === 0 && row === 0)) {
              b.ink(WIN, M.plain).box(s * 15.05, wy, i * 3.5, 0.15, 1.6, 1.1);
              b.ink(i % 2 ? AWN1 : AWN2, M.plain).box(s * 15.1, wy + 1.7, i * 3.5, 0.3, 0.25, 1.5);
            }
            b.ink(WIN, M.plain).box(i * 5.0, wy, s * 11.05, 1.1, 1.6, 0.15);
            b.ink(i % 2 ? AWN2 : AWN1, M.plain).box(i * 5.0, wy + 1.7, s * 11.1, 1.5, 0.25, 0.3);
          }
        }
      }
      // the institute windows: five on the courtyard face, three on the east face
      for (let i = -2; i <= 2; i++) {
        b.ink(WIN, M.plain).box(-16.1 + i * 4.5, 1.8, -29.15, 1.0, 1.5, 0.15);
        b.ink(i % 2 ? AWN1 : AWN2, M.plain).box(-16.1 + i * 4.5, 3.4, -29.1, 1.4, 0.22, 0.3);
      }
      for (const lz of [-40.2, -36.2, -32.2]) {
        b.ink(WIN, M.plain).box(-4.05, 1.8, lz, 0.15, 1.5, 1.0);
        b.ink(AWN2, M.plain).box(-4.0, 3.4, lz, 0.3, 0.22, 1.4);
      }
      // the columned east porch: crimson pillars, gilded lintel, gold Dharma wheel above the door
      b.ink(WIN, M.plain).box(15.05, 0.07, 0, 0.15, 3.4, 2.6);
      b.ink(0x8c1f2b, M.plain);
      for (const s of [1, -1]) b.rod([17.5, 0.07, s * 3.5], [17.5, 6.5, s * 3.5], 0.4, 0.35, 8);
      b.ink(GOLD, M.gold).box(17.5, 6.5, 0, 1.2, 0.6, 8.5);
      b.ink(GOLD, M.gold).loft(
        [
          [1.5, 7.1],
          [1.5, 7.5],
          [1.2, 7.8],
          [1.2, 8.3],
          [0, 8.3],
        ],
        16,
        17.5,
        0,
        0,
      );
      // two prayer-flag poles flanking the east front, with a string of flags between them
      const FLAGS = [0x2b3f8f, 0xe8e4da, 0xb03030, 0x2f7a3f, 0xd4a017];
      b.ink(0x5a4a3a, M.plain);
      b.rod([19.5, 0.07, -11], [19.5, 8.5, -11], 0.12, 0.08, 6);
      b.rod([19.5, 0.07, 11], [19.5, 8.5, 11], 0.12, 0.08, 6);
      for (let i = 0; i <= 12; i++) {
        const t = i / 12,
          fy = 8.5 - Math.sin(t * Math.PI) * 1.2;
        b.ink(FLAGS[i % 5], M.plain).box(19.5, fy - 0.4, -11 + 22 * t, 0.06, 0.7, 0.5);
      }
    },
  },
  {
    name: 'Mongolian Temple',
    x: -131.6,
    y: -642.0,
    f(b) {
      b.at(-131.6, -642.0, 0);
      // the stone apron and the front walkway
      b.ink(0xc9bfae, M.stone).box(0, 0, 0, 40, 0.07, 40);
      b.ink(0xdcd0bc, M.stone).box(16.5, 0.07, 0, 7, 0.03, 5);
      // white walls under a deep crimson band
      b.ink(0xefe9dc, M.white).box(0, 0.07, 0, 24, 6.5, 20);
      b.ink(CRIMSON, M.plain).box(0, 6.57, 0, 24.6, 1.8, 20.6);
      // the deep green lower roof with a gilded eave edge and upturned gold-tipped corners
      b.ink(0x205c38, M.plain).loft(
        [
          [13.6, 8.37],
          [15.2, 8.8],
          [14.4, 9.3],
          [8.8, 10.8],
          [8.8, 11.2],
          [0, 11.2],
        ],
        rect(0.84),
      );
      b.ink(GOLD, M.gold).loft([[15.2, 8.8], [15.45, 8.95], [15.1, 9.05]], rect(0.84));
      b.ink(GOLD, M.gold);
      for (const sx of [1, -1])
        for (const sz of [1, -1]) b.rod([sx * 14.9, 8.8, sz * 12.5], [sx * 16.0, 9.9, sz * 13.4], 0.16, 0.05, 6);
      // the clerestory and the upper green roof with its gold edge
      b.ink(0xefe9dc, M.white).box(0, 11.2, 0, 10, 2.0, 8);
      b.ink(CRIMSON, M.plain).box(0, 13.2, 0, 10.5, 0.9, 8.5);
      b.ink(0x205c38, M.plain).loft(
        [
          [6.8, 14.1],
          [7.6, 14.5],
          [6.9, 14.95],
          [3.2, 16.3],
          [3.2, 16.7],
          [0, 17.3],
        ],
        rect(0.8),
      );
      b.ink(GOLD, M.gold).loft([[7.6, 14.5], [7.8, 14.62], [7.5, 14.72]], rect(0.8));
      // the small gold Dharma wheel finial and spire
      b.ink(GOLD, M.gold).loft(
        [
          [1.1, 17.3],
          [1.1, 17.6],
          [0.85, 17.85],
          [0.85, 18.25],
          [0, 18.25],
        ],
        16,
      );
      b.rod([0, 18.25, 0], [0, 19.3, 0], 0.12, 0.03, 6);
      b.ink(GOLD, M.gold).loft([[0.18, 19.3], [0.22, 19.45], [0.12, 19.6], [0, 19.7]], 8);
      // recessed dark windows with crimson lintels on all four walls, and the east door with its steps
      const WIN = 0x1a1210;
      b.ink(WIN, M.plain).box(12.05, 0.07, 0, 0.15, 2.8, 2.2);
      for (const lz of [-7.2, -3.6, 3.6, 7.2]) {
        b.ink(WIN, M.plain).box(12.05, 2.0, lz, 0.15, 1.7, 1.2);
        b.ink(CRIMSON, M.plain).box(12.12, 3.85, lz, 0.3, 0.22, 1.6);
      }
      for (const lz of [-7.2, -3.6, 0, 3.6, 7.2]) {
        b.ink(WIN, M.plain).box(-12.05, 2.0, lz, 0.15, 1.7, 1.2);
        b.ink(CRIMSON, M.plain).box(-12.12, 3.85, lz, 0.3, 0.22, 1.6);
      }
      for (const s of [1, -1]) {
        for (const lx of [-8, -4, 0, 4, 8]) {
          b.ink(WIN, M.plain).box(lx, 2.0, s * 10.05, 1.2, 1.7, 0.15);
          b.ink(CRIMSON, M.plain).box(lx, 3.85, s * 10.12, 1.6, 0.22, 0.3);
        }
      }
      b.ink(0xcfc4ae, M.stone).box(13.3, 0.1, 0, 2.6, 0.17, 3.6);
      b.box(14.9, 0.1, 0, 1.4, 0.07, 3.6);
    },
  },
  {
    name: 'Amitabha Foundation Rotunda',
    x: 710.4,
    y: 226.2,
    f(b) {
      b.at(710.4, 226.2, 0);
      // the pale stone apron and the two circular steps
      b.ink(0xcfc4ae, M.stone).loft([[16.5, 0], [16.5, 0.07], [0, 0.07]], 20);
      b.ink(0xe8e4da, M.white).loft(
        [
          [14.2, 0.07],
          [14.2, 0.42],
          [13.4, 0.42],
          [13.4, 0.77],
          [0, 0.77],
        ],
        20,
      );
      // the white 20-sided drum and its cornice
      b.ink(0xe8e4da, M.white).loft([[11.5, 0.77], [11.5, 5.9]], 20);
      b.ink(0xcfc4ae, M.stone).loft(
        [
          [11.5, 5.9],
          [11.9, 6.05],
          [11.9, 6.35],
          [11.5, 6.35],
        ],
        20,
      );
      // the band of dark arched meditation windows round the drum, and the arched east door; each opening sits on
      // its polygon face, turned so the arch faces outward
      const RP = 11.5 * Math.cos(Math.PI / 20);
      for (let k = 0; k < 20; k++) {
        const a = ((k + 0.5) * Math.PI) / 10;
        b.push()
          .move(RP * Math.cos(a), 0, -RP * Math.sin(a))
          .turn(a);
        if (k === 0) archWindow(b, 0, 0.77, 0, 1.9, 2.9, 'x');
        else if (k % 2) archWindow(b, 0, 2.1, 0, 1.15, 2.1, 'x');
        b.pop();
      }
      // the curved saffron-gold dome cap and the slender stupa spire with its rings
      b.ink(0xd99a3a, M.gold).loft(
        [
          [11.9, 6.35],
          [11.7, 7.1],
          [10.9, 8.0],
          [9.5, 8.9],
          [7.6, 9.7],
          [5.2, 10.4],
          [2.8, 10.9],
          [0, 11.15],
        ],
        20,
      );
      b.ink(GOLD, M.gold).box(0, 11.15, 0, 1.3, 0.7, 1.3);
      b.ink(GOLD, M.gold).loft(
        [
          [0.6, 11.85],
          [0.52, 12.5],
          [0.4, 13.3],
          [0.28, 14.1],
          [0.16, 14.9],
          [0.07, 15.5],
          [0, 15.8],
        ],
        8,
      );
      for (const [r, y] of [
        [0.56, 12.7],
        [0.44, 13.5],
        [0.32, 14.3],
      ])
        b.ink(GOLD, M.gold).loft(
          [
            [r, 0],
            [r * 1.08, 0.06],
            [r * 0.55, 0.13],
          ],
          10,
          0,
          y,
          0,
        );
    },
  },
  {
    name: 'Kalachakra Mandala Pavilion',
    x: 898.6,
    y: -214.3,
    f(b) {
      b.at(898.6, -214.3, 0);
      // the pale stone plinth, two shallow steps
      b.ink(0xcfc4ae, M.stone).box(0, 0, 0, 14, 0.05, 10);
      b.box(0, 0.05, 0, 13, 0.05, 9);
      // six red columns with gold bases and caps, carrying red architraves with gold trim
      for (const sx of [1, -1])
        for (const lz of [-3.2, 0, 3.2]) {
          const lx = sx * 5;
          b.ink(GOLD, M.gold).box(lx, 0.1, lz, 0.55, 0.16, 0.55);
          b.ink(0x8a2f2a, M.plain).rod([lx, 0.26, lz], [lx, 3.5, lz], 0.2, 0.17, 8);
          b.ink(GOLD, M.gold).box(lx, 3.5, lz, 0.5, 0.16, 0.5);
        }
      b.ink(0x8a2f2a, M.plain);
      for (const s of [1, -1]) {
        b.box(0, 3.66, s * 3.2, 10.4, 0.28, 0.36);
        b.box(s * 5, 3.66, 0, 0.36, 0.28, 6.76);
      }
      b.ink(GOLD, M.gold);
      for (const s of [1, -1]) {
        b.box(0, 3.94, s * 3.2, 10.6, 0.1, 0.44);
        b.box(s * 5, 3.94, 0, 0.44, 0.1, 6.9);
      }
      // the gentle gilded roof and its small kalasha finial; open on all sides, well below the Mahabodhi sightline
      b.ink(GOLD, M.gold).loft(
        [
          [7.0, 4.04],
          [7.0, 4.35],
          [4.6, 5.15],
          [1.6, 5.75],
          [0, 5.95],
        ],
        rect(9.6 / 14),
      );
      b.ink(GOLD, M.gold).loft([[0.34, 5.95], [0.4, 6.15], [0.28, 6.4], [0.12, 6.55], [0, 6.7]], 8);
      b.rod([0, 6.7, 0], [0, 7.05, 0], 0.05, 0.015, 6);
      // the low central mandala altar
      b.ink(0xcfc4ae, M.stone).box(0, 0.1, 0, 2.4, 0.75, 2.4);
      b.ink(GOLD, M.gold).loft([[0.9, 0.85], [0.9, 0.95], [0, 0.95]], 16);
      b.ink(GOLD, M.gold).loft([[0.22, 0.95], [0.26, 1.1], [0.16, 1.25], [0, 1.35]], 8);
    },
  },
  // WO-023 (issue #21): the four national monasteries traced on OSM Overpass and verified against Overture
  // building.parquet + data/shops.json on 2026-12-27; surveyed coordinates in docs/bodh-gaya/LANDMARKS.md.
  {
    // Sri Lankan Temple (Jaya Sri Maha Bodhi Viharaya, Mahabodhi Society), OSM way 386647617
    name: 'Sri Lankan Temple',
    x: 632.9,
    y: -120.9,
    f(b) {
      b.at(632.9, -120.9, 0);
      // the lawn courtyard and the pale stone walkway from the east gate, strictly inside the cleared plot
      b.ink(0x4d6b3c, M.plain).box(-4, 0, 1, 50, 0.05, 48);
      b.ink(0xdcd0bc, M.stone).box(12.5, 0.05, 3, 17, 0.03, 3.2);
      // the low white courtyard wall with lotus-bud crenellations, open at the east gate
      b.ink(WHITE, M.white);
      b.box(-4, 0, -23, 50, 1.15, 0.5);
      b.box(-4, 0, 25, 50, 1.15, 0.5);
      b.box(-29, 0, 1, 0.5, 1.15, 48);
      b.box(21, 0, -11.5, 0.5, 1.15, 23);
      b.box(21, 0, 15.5, 0.5, 1.15, 19);
      for (let cx = -27; cx <= 19; cx += 5.5)
        for (const cz of [-23, 25]) {
          b.box(cx, 1.15, cz, 1.0, 0.22, 1.0);
          b.box(cx, 1.37, cz, 0.55, 0.35, 0.55);
        }
      for (let cz = -21; cz <= 23; cz += 5.5) {
        b.box(-29, 1.15, cz, 1.0, 0.22, 1.0);
        b.box(-29, 1.37, cz, 0.55, 0.35, 0.55);
      }
      for (const [c0, c1] of [
        [-21, -1],
        [7, 23],
      ])
        for (let cz = c0; cz <= c1; cz += 5.5) {
          b.box(21, 1.15, cz, 1.0, 0.22, 1.0);
          b.box(21, 1.37, cz, 0.55, 0.35, 0.55);
        }
      // the east gate: two white pillars with gold finials
      for (const gz of [0, 6]) {
        b.box(21, 0, gz, 1.1, 2.4, 1.1);
        b.box(21, 2.4, gz, 1.4, 0.22, 1.4);
      }
      b.ink(GOLD, M.gold);
      for (const gz of [0, 6]) b.loft([[0.3, 2.62], [0.35, 2.9], [0.18, 3.3], [0, 3.6]], 8, 21, 0, gz);
      // the Kandyan vihara hall: whitewashed walls under a stepped terracotta clay-tile hipped roof
      b.ink(PALE, M.stone);
      b.box(-8, 0, 3, 25, 0.5, 19);
      b.box(5.9, 0, 3, 4.6, 0.5, 14); // the porch plinth
      b.ink(WHITE, M.white).box(-8, 0.5, 3, 23, 5.4, 17);
      b.ink(0x9c452c, M.plain).box(-8, 5.9, 3, 23.6, 0.5, 17.6);
      b.ink(0xa84d32, M.plain).loft([[13.2, 6.4], [13.2, 7.1], [9.0, 9.9], [9.0, 10.4]], rect(17 / 23), -8, 0, 3);
      b.ink(0x9c452c, M.plain).loft([[9.0, 10.4], [9.0, 10.9], [4.4, 12.9], [4.4, 13.3], [0, 14.0]], rect(17 / 23), -8, 0, 3);
      // the darker ridge cap closing the apex pyramid, under the gold finial
      b.ink(0x7d3320, M.plain).loft([[4.55, 13.28], [4.55, 13.5], [0, 14.08]], rect(17 / 23), -8, 0, 3);
      b.ink(GOLD, M.gold).loft([[0.4, 14.0], [0.45, 14.3], [0.25, 14.8], [0, 15.2]], 8, -8, 0, 3);
      // the colonnaded porch facing east
      b.ink(WHITE, M.white);
      for (const pz of [-2.5, 1.0, 4.5, 8.0]) {
        b.box(6.3, 0.5, pz, 0.8, 0.3, 0.8);
        b.rod([6.3, 0.8, pz], [6.3, 5.2, pz], 0.3, 0.26, 6);
      }
      b.box(5.4, 5.2, 3, 3.4, 0.5, 13);
      b.ink(0xa84d32, M.plain).loft([[2.6, 5.7], [2.6, 6.0], [0, 6.9]], rect(13 / 5.2), 5.4, 0, 3);
      b.ink(PALE, M.stone).box(7.6, 0, 3, 1.8, 0.22, 5);
      // the door with its gold frame, and the dark recessed windows
      b.ink(0x1a1210, M.plain).box(3.57, 0.5, 3, 0.15, 2.8, 2.4);
      b.ink(GOLD, M.gold);
      b.box(3.62, 0.5, 1.7, 0.2, 3.0, 0.25);
      b.box(3.62, 0.5, 4.3, 0.2, 3.0, 0.25);
      b.box(3.62, 3.3, 3, 0.2, 0.25, 2.85);
      b.ink(0x1a1210, M.plain);
      for (const wx of [-14, -8, -2]) {
        b.box(wx, 2.2, -5.57, 1.4, 1.8, 0.15);
        b.box(wx, 2.2, 11.57, 1.4, 1.8, 0.15);
      }
      for (const wz of [-1, 7]) b.box(-19.57, 2.2, wz, 0.15, 1.8, 1.4);
      // WO-028: two extra arched windows so the long south wall reads rhythmic, not sparse
      for (const wx of [-17.5, 1.5]) archWindow(b, wx, 2.2, 11.56, 1.3, 1.8, 'z');
      // the gleaming white bell dagoba on a lotus-stepped square plinth, with its gold hti spire
      b.ink(PALE, M.stone).loft([[4.6, 0], [4.6, 0.3], [4.1, 0.3], [4.1, 0.55]], square, 13, 0, -13);
      b.ink(WHITE, M.white).loft([[4.1, 0.55], [4.1, 0.85], [3.5, 0.85], [3.5, 1.15], [3.0, 1.15], [3.0, 1.45]], square, 13, 0, -13);
      b.ink(WHITE, M.white).loft(
        [[2.9, 1.45], [3.0, 1.9], [2.95, 2.5], [2.7, 3.2], [2.3, 3.9], [1.8, 4.5], [1.2, 5.0], [0.6, 5.35], [0, 5.5]],
        16,
        13,
        0,
        -13,
      );
      b.ink(WHITE, M.white).box(13, 5.5, -13, 1.1, 0.55, 1.1);
      b.ink(GOLD, M.gold).loft([[0.5, 6.05], [0.55, 6.35], [0.4, 6.9], [0.3, 7.5], [0.2, 8.1], [0.1, 8.6], [0, 8.9]], 8, 13, 0, -13);
      for (const [r, y] of [
        [0.62, 6.5],
        [0.5, 7.1],
        [0.38, 7.7],
      ])
        b.ink(GOLD, M.gold).loft([[r, 0], [r * 1.05, 0.07], [r * 0.55, 0.15]], 10, 13, y, -13);
      // three small courtyard trees
      for (const [tx, tz] of [
        [-24, -18],
        [-24, 18],
        [16, 18],
      ]) {
        b.ink(0x5a3d28, M.plain).rod([tx, 0.05, tz], [tx, 2.6, tz], 0.3, 0.2, 6);
        for (const [dx, dz, r] of [
          [0, 0, 1.9],
          [0.9, 0.6, 1.3],
          [-0.8, -0.7, 1.2],
        ])
          b.ink(0x38632e, M.leaf).loft([[r, 2.2], [r * 1.04, 2.9], [r * 0.7, 3.5], [0, 3.9]], 8, tx + dx, 0, tz + dz);
      }
    },
  },
  {
    // Bangladesh Buddhist Monastery, OSM way 313292515
    name: 'Bangladesh Buddhist Monastery',
    x: 259.5,
    y: -384.5,
    f(b) {
      b.at(259.5, -384.5, 0);
      // the lawn courtyard, the packed-earth apron before the hall and the walkway from the north gate
      b.ink(0x4d6b3c, M.plain).box(-1, 0, 4.5, 72, 0.05, 59);
      b.ink(0xc9b18a, M.plain).box(11, 0.05, 3.5, 34, 0.04, 11);
      b.ink(0xdcd0bc, M.stone).box(10, 0.05, -8, 3.4, 0.03, 34);
      // the low brick perimeter wall with a cream coping, open at the north gate
      b.ink(BRICK, M.plain);
      b.box(-15.5, 0, -25, 43, 1.0, 0.45);
      b.box(24.5, 0, -25, 21, 1.0, 0.45);
      b.box(-1, 0, 34, 72, 1.0, 0.45);
      b.box(-37, 0, 4.5, 0.45, 1.0, 59);
      b.box(35, 0, 4.5, 0.45, 1.0, 59);
      b.ink(0xe6d7b8, M.plain);
      b.box(-15.5, 1.0, -25, 43.3, 0.18, 0.65);
      b.box(24.5, 1.0, -25, 21.3, 0.18, 0.65);
      b.box(-1, 1.0, 34, 72.3, 0.18, 0.65);
      b.box(-37, 1.0, 4.5, 0.65, 0.18, 59.3);
      b.box(35, 1.0, 4.5, 0.65, 0.18, 59.3);
      // the north gate: cream pillars, a brick lintel and small gold finials
      for (const gx of [6, 14]) {
        b.box(gx, 0, -25, 1.2, 2.2, 1.2);
        b.box(gx, 2.2, -25, 1.5, 0.2, 1.5);
      }
      b.ink(BRICK, M.plain).box(10, 2.2, -25, 9.2, 0.5, 0.8);
      b.ink(0xe6d7b8, M.plain).box(10, 2.7, -25, 9.6, 0.18, 1.0);
      b.ink(GOLD, M.gold);
      for (const gx of [6, 14]) b.loft([[0.28, 2.4], [0.33, 2.65], [0.17, 3.0], [0, 3.3]], 8, gx, 0, -25);
      // the Bengali monastery hall on the south-east footprint: cream walls, a saffron band, a terracotta roof
      b.ink(PALE, M.stone);
      b.box(10.6, 0, 19.6, 35, 0.5, 19);
      b.box(10.6, 0, 9.0, 17, 0.5, 4.2); // the portico plinth
      b.ink(0xe6d7b8, M.plain).box(10.6, 0.5, 19.6, 33, 5.2, 17);
      b.ink(0xd9a05b, M.plain).box(10.6, 5.7, 19.6, 33.6, 0.55, 17.6);
      b.ink(0xc98a4b, M.plain).box(10.6, 6.25, 19.6, 34.2, 0.3, 18.2);
      b.ink(0xb06a3e, M.plain).loft(
        [[18.2, 6.55], [18.2, 7.3], [11.5, 10.3], [5.0, 12.3], [5.0, 12.8], [0, 13.5]],
        rect(17 / 33),
        10.6,
        0,
        19.6,
      );
      b.ink(GOLD, M.gold).loft([[0.35, 13.5], [0.4, 13.8], [0.2, 14.3], [0, 14.6]], 8, 10.6, 0, 19.6);
      // the arched portico facing the courtyard
      archWindow(b, 10.6, 0.5, 11.03, 2.6, 3.4, 'z');
      for (const ax of [4.6, 16.6]) archWindow(b, ax, 1.6, 11.03, 1.5, 2.2, 'z');
      b.ink(0xe6d7b8, M.plain);
      for (const px of [3.6, 7.6, 13.6, 17.6]) {
        b.box(px, 0.5, 8.6, 0.7, 0.25, 0.7);
        b.rod([px, 0.75, 8.6], [px, 4.6, 8.6], 0.28, 0.24, 6);
      }
      b.box(10.6, 4.6, 9.9, 16, 0.5, 3.0);
      b.ink(0xb06a3e, M.plain);
      b.box(10.6, 5.1, 9.9, 17, 0.25, 3.4);
      b.box(10.6, 5.35, 9.9, 15, 0.2, 2.6);
      // dark windows with saffron lintels on the side walls
      b.ink(0x1a1210, M.plain);
      for (const wz of [14.5, 19.6, 24.7]) {
        b.box(27.17, 2.0, wz, 0.15, 1.8, 1.3);
        b.box(-5.97, 2.0, wz, 0.15, 1.8, 1.3);
      }
      b.ink(0xd9a05b, M.plain);
      for (const wz of [14.5, 19.6, 24.7]) {
        b.box(27.22, 3.9, wz, 0.25, 0.22, 1.7);
        b.box(-6.02, 3.9, wz, 0.25, 0.22, 1.7);
      }
      // WO-028: a rhythmic row of arched windows with saffron lintels on the blank south wall of the hall
      for (const wx of [-1.4, 4.6, 10.6, 16.6, 22.6]) {
        archWindow(b, wx, 2.0, 28.16, 1.5, 2.0, 'z');
        b.ink(0xd9a05b, M.plain).box(wx, 4.85, 28.19, 1.9, 0.22, 0.3);
      }
      // the stepped golden mini-shikhara on the west lawn flanking the walkway (WO-028: it stood on the axial
      // walkway, blocking it) — 8 m off the walkway centreline, on its square stone plinth, so the axial
      // walkway runs clear from the north gate straight to the main hall porch
      b.ink(PALE, M.stone).loft([[2.6, 0], [2.6, 0.3], [2.2, 0.3], [2.2, 0.6], [1.8, 0.6], [1.8, 0.9]], square, 2.3, 0, 0);
      b.ink(GOLD, M.gold).loft(
        [[1.7, 0.9], [1.7, 1.3], [1.35, 1.3], [1.35, 1.9], [1.0, 1.9], [1.0, 2.6], [0.65, 2.6], [0.65, 3.3], [0.35, 3.3], [0.35, 4.0], [0, 4.6]],
        square,
        2.3,
        0,
        0,
      );
      b.ink(GOLD, M.gold).loft([[0.55, 4.6], [0.55, 4.9], [0.35, 5.2], [0.35, 5.5], [0, 5.5]], 12, 2.3, 0, 0);
      b.ink(GOLD, M.gold).rod([2.3, 5.5, 0], [2.3, 6.1, 0], 0.07, 0.02, 6);
      // the west residential wing on its mapped footprint: two storeys of cream wall under a hipped
      // terracotta-tiled roof with projecting white cornice eaves (WO-028: it read as a bare flat box)
      b.ink(PALE, M.stone).box(-25, 0, -4, 18, 0.4, 29);
      b.ink(0xe6d7b8, M.plain).box(-25, 0.4, -4, 16, 6.8, 27);
      b.ink(0xc98a4b, M.plain).box(-25, 3.8, -4, 16.4, 0.3, 27.4);
      b.ink(0xb08360, M.plain).box(-25, 7.2, -4, 16.6, 0.3, 27.6);
      // the projecting white cornice eave, then the hipped saffron-fascia / terracotta-tile roof closing to its cap
      b.ink(WHITE, M.white).box(-25, 7.5, -4, 17.2, 0.3, 28.2);
      b.ink(0xc98a4b, M.plain).loft([[8.4, 7.8], [8.4, 8.4]], rect(28.2 / 17.2), -25, 0, -4);
      b.ink(0xb06a3e, M.plain).loft([[8.4, 8.4], [2.2, 11.2], [2.2, 11.5], [0, 12.1]], rect(28.2 / 17.2), -25, 0, -4);
      // arched windows and the canopied door on the courtyard face of the wing
      for (const wz of [-12, -6, 0, 6]) archWindow(b, -16.93, 1.0, wz, 1.3, 2.0, 'x');
      b.ink(0x1a1210, M.plain);
      for (const wz of [-13, -8, -3, 2, 7]) b.box(-16.95, 4.4, wz, 0.15, 1.5, 1.2);
      b.box(-16.95, 0.4, -4, 0.15, 2.4, 1.8);
      b.ink(0xb06a3e, M.plain).box(-16.0, 3.0, -4, 1.8, 0.15, 2.6);
      b.ink(0x5a4a3a, M.plain);
      for (const s of [1, -1]) b.rod([-16.4, 0.4, -4 + s * 1.1], [-16.4, 3.0, -4 + s * 1.1], 0.09, 0.07, 6);
      // courtyard trees
      for (const [tx, tz] of [
        [-30, 22],
        [28, -18],
        [-12, 30],
      ]) {
        b.ink(0x5a3d28, M.plain).rod([tx, 0.05, tz], [tx, 2.8, tz], 0.32, 0.22, 6);
        for (const [dx, dz, r] of [
          [0, 0, 2.1],
          [1.0, 0.7, 1.4],
          [-0.9, -0.8, 1.3],
        ])
          b.ink(0x2e5628, M.leaf).loft([[r, 2.4], [r * 1.04, 3.1], [r * 0.7, 3.8], [0, 4.2]], 8, tx + dx, 0, tz + dz);
      }
    },
  },
  {
    // Cambodian Buddhist Monastery, OSM node 3947849329 + Overture Places
    name: 'Cambodian Buddhist Monastery',
    x: -105.0,
    y: -896.0,
    f(b) {
      b.at(-105.0, -896.0, 0);
      // the lawn courtyard and the stone axial walkway from the north gate
      b.ink(0x4d6b3c, M.plain).box(0.5, 0, 2, 61, 0.05, 60);
      b.ink(0xdcd0bc, M.stone).box(0, 0.05, -3, 4, 0.03, 46);
      // the low cream courtyard wall with a gold coping, open at the north gate; the west run is pulled 1 m
      // inward (WO-028) so it no longer visually crowds the neighbouring auto-building on the west
      b.ink(0xe8e0c8, M.plain);
      b.box(-16.5, 0, -28, 27, 1.0, 0.45);
      b.box(17, 0, -28, 28, 1.0, 0.45);
      b.box(0.5, 0, 32, 61, 1.0, 0.45);
      b.box(-30, 0, 2, 0.45, 1.0, 60);
      b.box(31, 0, 2, 0.45, 1.0, 60);
      b.ink(GOLD, M.gold);
      b.box(-16.5, 1.0, -28, 27.3, 0.12, 0.6);
      b.box(17, 1.0, -28, 28.3, 0.12, 0.6);
      b.box(0.5, 1.0, 32, 61.3, 0.12, 0.6);
      b.box(-30, 1.0, 2, 0.6, 0.12, 60.3);
      b.box(31, 1.0, 2, 0.6, 0.12, 60.3);
      // the north gate and its stepped stone apron
      b.ink(0xe8e0c8, M.plain);
      for (const gx of [-3, 3]) {
        b.box(gx, 0, -28, 1.2, 2.6, 1.2);
        b.box(gx, 2.6, -28, 1.5, 0.2, 1.5);
      }
      b.box(0, 2.6, -28, 7.2, 0.4, 0.7);
      b.ink(GOLD, M.gold);
      b.box(0, 3.0, -28, 7.6, 0.15, 0.9);
      for (const gx of [-3, 3]) b.loft([[0.3, 2.8], [0.35, 3.05], [0.18, 3.45], [0, 3.75]], 8, gx, 0, -28);
      b.ink(PALE, M.stone);
      b.box(0, 0, -25.5, 8, 0.3, 3);
      b.box(0, 0, -22.5, 7, 0.2, 3);
      b.box(0, 0, -19.5, 6, 0.1, 3);
      // the Khmer ordination hall (vihear): cream walls, gold pilasters, crimson gables, tiered saffron-gold roofs
      b.ink(PALE, M.stone);
      b.box(0, 0, 12, 22, 0.4, 16);
      b.box(0, 0.4, 12, 20, 0.4, 14);
      b.ink(0xe8e0c8, M.plain).box(0, 0.8, 12, 16, 4.6, 10);
      b.ink(GOLD, M.gold);
      for (const sx of [1, -1]) {
        for (const sz of [1, -1]) b.box(sx * 7.9, 0.8, 12 + sz * 4.9, 0.6, 4.6, 0.6);
        b.box(sx * 8.05, 0.8, 12, 0.3, 4.6, 0.6);
        for (const sz of [1, -1]) b.box(sx * 4, 0.8, 12 + sz * 5.05, 0.6, 4.6, 0.3);
      }
      b.ink(0xc8952e, M.metal).loft([[10.5, 5.4], [10.5, 6.2], [6.8, 8.8], [6.8, 9.3]], rect(10 / 16), 0, 0, 12);
      // WO-028: the clerestory drum bridging the lower roof ridge into the upper roof eave — both roof openings
      // are x ±6.8, z 12 ±4.25, so the drum plugs them with a 0.05 m inset and 0.1 m burial into each roof:
      // zero air gap from any angle. Cream wall, gold corner pilasters, recessed dark arched clerestory windows
      b.ink(WHITE, M.white).box(0, 9.2, 12, 13.5, 1.8, 8.4);
      b.ink(GOLD, M.gold);
      for (const sx of [1, -1])
        for (const sz of [1, -1]) b.box(sx * 6.53, 9.2, 12 + sz * 3.98, 0.5, 1.75, 0.5);
      for (const wx of [-4.5, -1.5, 1.5, 4.5]) {
        archWindow(b, wx, 9.55, 7.74, 1.1, 0.7, 'z');
        archWindow(b, wx, 9.55, 16.26, 1.1, 0.7, 'z');
      }
      for (const wz of [10, 14]) {
        archWindow(b, 6.81, 9.55, wz, 1.1, 0.7, 'x');
        archWindow(b, -6.81, 9.55, wz, 1.1, 0.7, 'x');
      }
      b.ink(0xd9a02f, M.metal).loft([[6.8, 10.9], [6.8, 11.5], [3.4, 13.9], [3.4, 14.3], [0, 15.0]], rect(10 / 16), 0, 0, 12);
      // the curved upturned chofah finials on the lower roof corners and the apex spire
      b.ink(GOLD, M.gold);
      for (const sx of [1, -1])
        for (const sz of [1, -1]) {
          b.rod([sx * 6.8, 9.3, 12 + sz * 4.25], [sx * 7.6, 10.3, 12 + sz * 4.9], 0.13, 0.05, 5);
          b.rod([sx * 7.6, 10.3, 12 + sz * 4.9], [sx * 7.3, 11.0, 12 + sz * 4.7], 0.05, 0.015, 5);
        }
      b.ink(GOLD, M.gold).loft([[0.4, 15.0], [0.45, 15.3], [0.25, 15.8], [0.1, 16.3], [0, 16.6]], 8, 0, 0, 12);
      b.ink(GOLD, M.gold).rod([0, 16.6, 12], [0, 17.1, 12], 0.06, 0.02, 6);
      // the stepped crimson gable pediments on the east and west faces
      b.ink(CRIMSON, M.plain);
      for (const sx of [1, -1]) {
        b.box(sx * 8.1, 5.4, 12, 0.4, 0.8, 8.4);
        b.box(sx * 8.1, 6.2, 12, 0.4, 0.8, 6.0);
        b.box(sx * 8.1, 7.0, 12, 0.4, 0.8, 3.6);
      }
      // the arched north door with its gold frame and steps, and the side windows
      archWindow(b, 0, 0.8, 6.93, 2.2, 3.0, 'z');
      b.ink(GOLD, M.gold);
      b.box(-1.4, 0.8, 6.88, 0.3, 4.1, 0.25);
      b.box(1.4, 0.8, 6.88, 0.3, 4.1, 0.25);
      b.box(0, 4.9, 6.88, 3.1, 0.3, 0.25);
      b.ink(PALE, M.stone);
      b.box(0, 0, 3.4, 4.5, 0.25, 1.4);
      b.box(0, 0, 2.2, 4.5, 0.12, 1.0);
      for (const sx of [1, -1])
        for (const wz of [9.5, 14.5]) archWindow(b, sx * 8.07, 1.8, wz, 1.2, 1.8, 'x');
      // the central lotus-crown Khmer stepped prang spire on the courtyard axis, shifted behind the hall
      // (WO-028: it stood on the axial walkway in front of the hall) so the walkway runs clear gate to porch
      b.ink(PALE, M.stone).loft([[3.2, 0], [3.2, 0.35], [2.7, 0.35], [2.7, 0.7], [2.2, 0.7], [2.2, 1.0]], square, 0, 0, 26);
      b.ink(GOLD, M.gold).loft(
        [[2.1, 1.0], [2.5, 1.3], [2.1, 1.6], [1.8, 1.6], [1.8, 2.2], [1.5, 2.2], [1.5, 2.9], [1.2, 2.9], [1.2, 3.7], [0.95, 3.7], [0.95, 4.6], [0.7, 4.6], [0.7, 5.5], [0.5, 5.5], [0.5, 6.4], [0.32, 6.4], [0.32, 7.2], [0, 7.9]],
        square,
        0,
        0,
        26,
      );
      b.ink(GOLD, M.gold).loft([[0.4, 7.9], [0.45, 8.2], [0.25, 8.6], [0.25, 8.9], [0, 9.4]], 8, 0, 0, 26);
      b.ink(GOLD, M.gold).rod([0, 9.4, 26], [0, 10.0, 26], 0.06, 0.02, 6);
      // courtyard trees
      for (const [tx, tz] of [
        [-24, -20],
        [24, -20],
        [-24, 24],
        [24, 24],
      ]) {
        b.ink(0x5a3d28, M.plain).rod([tx, 0.05, tz], [tx, 2.8, tz], 0.32, 0.22, 6);
        for (const [dx, dz, r] of [
          [0, 0, 2.1],
          [1.0, 0.7, 1.4],
          [-0.9, -0.8, 1.3],
        ])
          b.ink(0x38632e, M.leaf).loft([[r, 2.4], [r * 1.04, 3.1], [r * 0.7, 3.8], [0, 4.2]], 8, tx + dx, 0, tz + dz);
      }
    },
  },
  {
    // Metta Buddharam Temple (Wat Mettabuddharam), OSM node 3965247724 + Overture Places
    name: 'Metta Buddharam Temple',
    x: -262.1,
    y: 147.7,
    f(b) {
      b.at(-262.1, 147.7, 0);
      // the lawn courtyard, strictly inside the cleared plot
      b.ink(0x4d6b3c, M.plain).box(-14.5, 0, -12.5, 69, 0.05, 45);
      // the crisp white masonry hall under multi-tiered silver roofs with gold trim and spires
      b.ink(PALE, M.stone);
      b.box(0, 0, 0, 30, 0.6, 15);
      b.box(16.2, 0, 0, 4.4, 0.6, 12); // the porch plinth
      b.ink(WHITE, M.white).box(0, 0.6, 0, 28, 6.2, 13);
      b.ink(0xdadce0, M.metal).loft([[16, 6.8], [16, 7.6], [10.5, 10.2], [10.5, 10.7]], rect(13 / 28), 0, 0, 0);
      b.ink(GOLD, M.gold);
      b.box(0, 6.8, 7.42, 32.2, 0.18, 0.25);
      b.box(0, 6.8, -7.42, 32.2, 0.18, 0.25);
      b.box(16, 6.8, 0, 0.25, 0.18, 14.9);
      b.box(-16, 6.8, 0, 0.25, 0.18, 14.9);
      for (const sx of [1, -1]) for (const sz of [1, -1]) b.rod([sx * 15.6, 7.6, sz * 7.2], [sx * 16.6, 8.6, sz * 7.9], 0.12, 0.03, 5);
      // WO-028: the clerestory drum bridging the lower roof ridge (top opening x ±10.5, z ±4.875 at y = 10.7)
      // into the upper roof eave (bottom opening x ±8, z ±4.31 at y = 12.7): a white drum plugging the lower
      // opening, a pale-gold cornice band, small recessed dark arched windows, and a silver skirt roof rising
      // into the upper tier — the tiers overlap vertically everywhere, so zero air gap shows from any angle
      b.ink(WHITE, M.white).box(0, 10.4, 0, 20.9, 1.5, 9.64);
      b.ink(0xd9c9a3, M.plain).box(0, 11.74, 0, 21.04, 0.14, 9.76);
      for (const wx of [-6, -2, 2, 6]) {
        archWindow(b, wx, 10.85, -4.88, 0.9, 0.45, 'z');
        archWindow(b, wx, 10.85, 4.88, 0.9, 0.45, 'z');
      }
      for (const wz of [-2, 2]) {
        archWindow(b, 10.51, 10.85, wz, 0.9, 0.45, 'x');
        archWindow(b, -10.51, 10.85, wz, 0.9, 0.45, 'x');
      }
      b.ink(0xdadce0, M.metal).loft([[10.6, 11.85], [10.6, 12.05], [8.0, 12.8]], rect(13 / 28), 0, 0, 0);
      b.ink(0xdadce0, M.metal).loft([[8, 12.7], [8, 13.3], [4, 15.5], [4, 15.9], [0, 16.6]], rect(7 / 13), 0, 0, 0);
      b.ink(GOLD, M.gold).loft([[0.5, 16.6], [0.55, 16.9], [0.35, 17.5], [0.2, 18.1], [0.08, 18.6], [0, 18.9]], 8, 0, 0, 0);
      for (const [r, y] of [
        [0.6, 17.2],
        [0.45, 17.9],
      ])
        b.ink(GOLD, M.gold).loft([[r, 0], [r * 1.05, 0.07], [r * 0.55, 0.15]], 10, 0, y, 0);
      // the columned entrance porch and the dark glass doors on the east front
      b.ink(WHITE, M.white);
      for (const pz of [-4.5, -1.5, 1.5, 4.5]) {
        b.box(16.5, 0.6, pz, 0.7, 0.25, 0.7);
        b.rod([16.5, 0.85, pz], [16.5, 5.4, pz], 0.28, 0.24, 6);
      }
      b.box(15.6, 5.4, 0, 3.6, 0.5, 11.5);
      b.ink(0xdadce0, M.metal).loft([[2.6, 5.9], [2.6, 6.3], [0, 7.4]], rect(11.5 / 5.2), 15.6, 0, 0);
      b.ink(GOLD, M.gold).box(15.6, 5.9, 0, 5.4, 0.12, 11.7);
      b.ink(0x2a3a4a, M.plain).box(14.07, 0.6, 0, 0.15, 3.2, 4.5);
      b.ink(GOLD, M.gold);
      b.box(14.12, 0.6, -2.4, 0.2, 3.4, 0.25);
      b.box(14.12, 0.6, 2.4, 0.2, 3.4, 0.25);
      b.box(14.12, 3.8, 0, 0.2, 0.25, 5.05);
      b.ink(PALE, M.stone);
      b.box(18.3, 0, 0, 1.8, 0.3, 5.4);
      b.box(19.4, 0, 0, 1.0, 0.15, 5.4);
      // WO-028: rhythmic arched monastic windows with crisp white mullions and sills replace the long
      // featureless dark glass bands on the hall side walls
      for (const wx of [-11, -6.6, -2.2, 2.2, 6.6, 11])
        for (const sz of [1, -1]) {
          archWindow(b, wx, 2.2, sz * 6.56, 1.6, 2.2, 'z');
          b.ink(WHITE, M.white);
          b.box(wx, 2.2, sz * 6.56, 0.1, 2.2, 0.2);
          b.box(wx, 3.25, sz * 6.56, 1.6, 0.1, 0.2);
          b.box(wx, 2.02, sz * 6.56, 2.0, 0.18, 0.34);
        }
      for (const wz of [-3.5, 0, 3.5]) {
        archWindow(b, -14.06, 2.2, wz, 1.6, 2.2, 'x');
        b.ink(WHITE, M.white);
        b.box(-14.06, 2.2, wz, 0.2, 2.2, 0.1);
        b.box(-14.06, 3.25, wz, 0.2, 0.1, 1.6);
        b.box(-14.06, 2.02, wz, 0.34, 0.18, 2.0);
      }
      // the west hall pavilion on its mapped footprint
      b.ink(PALE, M.stone).box(-36.9, 0, -24.5, 22, 0.5, 16);
      b.ink(WHITE, M.white).box(-36.9, 0.5, -24.5, 20, 5.0, 14);
      b.ink(0xdadce0, M.metal).loft([[12, 5.5], [12, 6.2], [7, 8.6], [3.2, 10.4], [3.2, 10.8], [0, 11.4]], rect(14 / 20), -36.9, 0, -24.5);
      b.ink(GOLD, M.gold);
      b.box(-36.9, 5.5, -16.1, 24.2, 0.15, 0.22);
      b.box(-36.9, 5.5, -32.9, 24.2, 0.15, 0.22);
      b.box(-24.9, 5.5, -24.5, 0.22, 0.15, 16.9);
      b.box(-48.9, 5.5, -24.5, 0.22, 0.15, 16.9);
      b.ink(GOLD, M.gold).loft([[0.4, 11.4], [0.45, 11.7], [0.25, 12.2], [0.1, 12.7], [0, 13.0]], 8, -36.9, 0, -24.5);
      b.ink(0x2a3a4a, M.plain);
      b.box(-26.85, 0.5, -24.5, 0.15, 2.6, 2.6);
      b.box(-36.9, 2.8, -17.43, 12, 1.4, 0.15);
      b.ink(0xdadce0, M.metal).box(-25.9, 3.4, -24.5, 2.2, 0.15, 3.4);
      b.ink(WHITE, M.white);
      for (const s of [1, -1]) b.rod([-26.4, 0.5, -24.5 + s * 1.4], [-26.4, 3.4, -24.5 + s * 1.4], 0.1, 0.08, 6);
      // the stepped white perimeter wall with a gold cap, open at the east gate
      b.ink(WHITE, M.white);
      for (const wz of [-35, 10]) {
        b.box(-14.5, 0, wz, 69, 0.9, 0.7);
        b.box(-14.5, 0.9, wz, 69, 0.5, 0.45);
      }
      b.box(-49, 0, -12.5, 0.7, 0.9, 45);
      b.box(-49, 0.9, -12.5, 0.45, 0.5, 45);
      for (const [wz, wl] of [
        [-19.25, 31.5],
        [6.75, 6.5],
      ]) {
        b.box(20, 0, wz, 0.7, 0.9, wl);
        b.box(20, 0.9, wz, 0.45, 0.5, wl);
      }
      b.ink(GOLD, M.gold);
      for (const wz of [-35, 10]) b.box(-14.5, 1.4, wz, 69.2, 0.1, 0.55);
      b.box(-49, 1.4, -12.5, 0.55, 0.1, 45.2);
      for (const [wz, wl] of [
        [-19.25, 31.7],
        [6.75, 6.7],
      ])
        b.box(20, 1.4, wz, 0.55, 0.1, wl);
      // the east gate: white pillars with gold caps and finials
      b.ink(WHITE, M.white);
      for (const gz of [-3.5, 3.5]) {
        b.box(20, 0, gz, 1.3, 2.8, 1.3);
        b.box(20, 2.8, gz, 1.6, 0.2, 1.6);
      }
      b.box(20, 2.8, 0, 0.8, 0.5, 8.2);
      b.ink(GOLD, M.gold);
      b.box(20, 3.3, 0, 1.0, 0.15, 8.6);
      for (const gz of [-3.5, 3.5]) b.loft([[0.35, 3.0], [0.4, 3.3], [0.2, 3.8], [0, 4.1]], 8, 20, 0, gz);
      // courtyard trees
      for (const [tx, tz] of [
        [-44, 6],
        [-20, -30],
        [8, -30],
        [10, -12],
      ]) {
        b.ink(0x5a3d28, M.plain).rod([tx, 0.05, tz], [tx, 2.8, tz], 0.32, 0.22, 6);
        for (const [dx, dz, r] of [
          [0, 0, 2.1],
          [1.0, 0.7, 1.4],
          [-0.9, -0.8, 1.3],
        ])
          b.ink(0x2e5628, M.leaf).loft([[r, 2.4], [r * 1.04, 3.1], [r * 0.7, 3.8], [0, 4.2]], 8, tx + dx, 0, tz + dz);
      }
    },
  },
];
