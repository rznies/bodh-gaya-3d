// WO-050 (Tier 4D): unit tests for the pure minimap data layer. No imports, no DOM, no three:
//   node --test js/extras/bodhgaya/minimap-data.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  decodeCellRoads,
  decodeRiver,
  createMinimapStore,
  QUALITY_PRESETS,
  clampStick,
  findRoadRoute,
  nextTurnHint,
  distToRoute,
  computeDriveMotionFactor,
} from './minimap-data.js';

const approx = (actual, expected, eps = 1e-9) =>
  assert.ok(Math.abs(actual - expected) < eps, `expected ${actual} to be within ${eps} of ${expected}`);

// ---- a synthetic D.g ribbon builder, mirroring js/mod/citystreets.js `lines()` ----
// Cross-sections are pairs of vertices (the two ribbon sides); the centreline point of cross-section i is
// the midpoint of vertices 2i and 2i+1. `sections` is a list of { x, z, s, w, k } in CELL-LOCAL p-space:
// p holds [px, 0, pz] per vertex with the ribbon half-width spreading pz by +/-hwZ.
const cellMeta = { cx: 0, cy: 0, GX: 0, GY: 0, S: 1250 }; // ox = oy = 625
const ribbon = (sections, hwZ = 5) => {
  const p = [],
    a = [];
  sections.forEach((sec, i) => {
    for (const side of [-1, 1]) {
      p.push(sec.x, 0, sec.z + side * hwZ);
      a.push(0, sec.s ?? i * 10, sec.w ?? 10, sec.k ?? 1);
    }
  });
  return { g: { p, a } };
};
// the scene-space centreline point of a cell-local cross-section (map north = oy - pz, scene z = -north)
const scenePt = (sec) => [625 + sec.x, -(625 - sec.z)];

test('decodeCellRoads flips map north to scene z = -north and emits { x0, z0, x1, z1, c, w }', () => {
  // two cross-sections due "north" of each other in map space: pz 525 -> north 100, pz 425 -> north 200
  const D = ribbon([
    { x: 0, z: 525, s: 0 },
    { x: 0, z: 425, s: 100 },
  ]);
  const segs = decodeCellRoads(cellMeta, D);
  assert.equal(segs.length, 1);
  const [s] = segs;
  approx(s.x0, 625);
  approx(s.z0, -100); // map north 100 -> scene z -100
  approx(s.x1, 625);
  approx(s.z1, -200); // map north 200 -> scene z -200
  assert.equal(s.c, 1);
  assert.equal(s.w, 10);
  assert.deepEqual(Object.keys(s).sort(), ['c', 'w', 'x0', 'x1', 'z0', 'z1']);
});

test('decodeCellRoads skips non-roads (c === 0, c > 6) but keeps k flags with c in 1..6', () => {
  const mk = (k) =>
    ribbon([
      { x: 0, z: 0, s: 0, k },
      { x: 50, z: 0, s: 50, k },
    ]);
  assert.deepEqual(decodeCellRoads(cellMeta, mk(0)), []); // c = 0: not a road
  assert.deepEqual(decodeCellRoads(cellMeta, mk(7)), []); // c = 7: not a flat road
  assert.deepEqual(decodeCellRoads(cellMeta, mk(16)), []); // c = 0 again
  assert.equal(decodeCellRoads(cellMeta, mk(19)).length, 1); // k = 19 -> c = 3
  assert.equal(decodeCellRoads(cellMeta, mk(32 + 2)).length, 1); // k = 34 -> c = 2
  assert.equal(decodeCellRoads(cellMeta, mk(6)).length, 1); // c = 6 boundary stays
});

test('decodeCellRoads decimates vertices closer than minStep into longer segments', () => {
  // cell-local x steps of 5, 7, 1, 17 m with minStep 8: only two segments survive
  const D = ribbon([
    { x: 0, z: 0, s: 0 },
    { x: 5, z: 0, s: 5 },
    { x: 12, z: 0, s: 12 },
    { x: 13, z: 0, s: 13 },
    { x: 30, z: 0, s: 30 },
  ]);
  const segs = decodeCellRoads(cellMeta, D, { minStep: 8 });
  assert.equal(segs.length, 2);
  approx(segs[0].x0, 625);
  approx(segs[0].x1, 637); // the 5 m vertex merged away
  approx(segs[1].x0, 637);
  approx(segs[1].x1, 655); // the 1 m vertex merged away
  // a larger minStep decimates harder
  assert.equal(decodeCellRoads(cellMeta, D, { minStep: 100 }).length, 0);
});

test('decodeCellRoads breaks ribbons on class/width change or non-increasing s', () => {
  // same class but the width changes mid-line: no segment may bridge the two ribbons
  const D = ribbon([
    { x: 0, z: 0, s: 0, w: 10 },
    { x: 50, z: 0, s: 50, w: 10 },
    { x: 100, z: 0, s: 100, w: 20 },
    { x: 150, z: 0, s: 150, w: 20 },
  ]);
  const segs = decodeCellRoads(cellMeta, D);
  assert.equal(segs.length, 2);
  approx(segs[0].x1, 675);
  approx(segs[1].x0, 725);
  // s running backwards also opens a new ribbon
  const back = ribbon([
    { x: 0, z: 0, s: 50 },
    { x: 50, z: 0, s: 10 },
    { x: 100, z: 0, s: 60 },
  ]);
  assert.equal(decodeCellRoads(cellMeta, back).length, 1);
  approx(decodeCellRoads(cellMeta, back)[0].x0, 675);
});

test('decodeCellRoads respects maxSegs, preferring lower c and wider w, in spatial order', () => {
  // ribbon A: class 1, width 20 (9 segments); ribbon B: class 5, width 6 (9 segments)
  const sections = [];
  for (let i = 0; i < 10; i++) sections.push({ x: i * 10, z: 0, s: i * 10, w: 20, k: 1 });
  for (let i = 0; i < 10; i++) sections.push({ x: 200 + i * 10, z: 0, s: i * 10, w: 6, k: 5 });
  const D = ribbon(sections);
  const all = decodeCellRoads(cellMeta, D);
  assert.equal(all.length, 18);
  const capped = decodeCellRoads(cellMeta, D, { maxSegs: 10 });
  assert.equal(capped.length, 10);
  assert.equal(capped.filter((s) => s.c === 1).length, 9); // all main-road segments win the cap
  assert.equal(capped.filter((s) => s.c === 5).length, 1);
  // survivors keep their original spatial order
  for (let i = 1; i < capped.length; i++) assert.ok(capped[i].x0 >= capped[i - 1].x0);
  // no cap needed -> identical output
  assert.deepEqual(decodeCellRoads(cellMeta, D, { maxSegs: 600 }), all);
});

test('decodeCellRoads safely returns [] on missing or corrupt D.g', () => {
  assert.deepEqual(decodeCellRoads(cellMeta, null), []);
  assert.deepEqual(decodeCellRoads(cellMeta, {}), []);
  assert.deepEqual(decodeCellRoads(cellMeta, { g: {} }), []);
  assert.deepEqual(decodeCellRoads(cellMeta, { g: { p: [1, 2, 3] } }), []);
  assert.deepEqual(decodeCellRoads(cellMeta, { g: { a: [0, 0, 10, 1] } }), []);
  assert.deepEqual(decodeCellRoads(null, ribbon([{ x: 0, z: 0 }, { x: 50, z: 0 }])).length, 1); // meta defaults
});

test('decodeRiver flips [east, north, hw] to scene [x, -north, hw] for both input shapes', () => {
  // the real data/river.json shape: one flat polyline
  const single = decodeRiver([
    [1860, -5000, 232],
    [1853, -4961, 234],
  ]);
  assert.equal(single.length, 1);
  assert.deepEqual(single[0], [
    [1860, 5000, 232],
    [1853, 4961, 234],
  ]);
  // the nested shape: an array of polylines
  const multi = decodeRiver([
    [
      [1, 2, 3],
      [4, 5, 6],
    ],
    [
      [7, 8, 9],
      [10, 11, 12],
    ],
  ]);
  assert.equal(multi.length, 2);
  assert.deepEqual(multi[0], [
    [1, -2, 3],
    [4, -5, 6],
  ]);
  assert.deepEqual(multi[1][0], [7, -8, 9]);
});

test('decodeRiver handles bad input safely', () => {
  assert.deepEqual(decodeRiver(null), []);
  assert.deepEqual(decodeRiver(undefined), []);
  assert.deepEqual(decodeRiver('river'), []);
  assert.deepEqual(decodeRiver(42), []);
  assert.deepEqual(decodeRiver([]), []);
  assert.deepEqual(decodeRiver([null, 7]), []);
  // invalid points are skipped; a polyline left with < 2 valid points is dropped
  assert.deepEqual(
    decodeRiver([
      [1, 2, 3],
      ['x', 2, 3],
      [4, 5, 6],
    ]),
    [
      [
        [1, -2, 3],
        [4, -5, 6],
      ],
    ],
  );
  assert.deepEqual(decodeRiver([[['a'], [1, 2, 3]]]), []);
});

test('createMinimapStore setCell/dropCell/getNearSegments culls by bounding box', () => {
  const store = createMinimapStore();
  assert.ok(store.cells instanceof Map);
  const near = { x0: 0, z0: 0, x1: 100, z1: 0, c: 1, w: 10 },
    far = { x0: 500, z0: 500, x1: 600, z1: 500, c: 3, w: 8 },
    diag = { x0: 0, z0: 0, x1: 100, z1: 100, c: 2, w: 12 };
  store.setCell('0_0', [near, diag]);
  store.setCell('1_0', [far]);
  assert.equal(store.cells.size, 2);

  // a query square around (50, 0) catches the near segment and the diagonal's bbox, not the far one
  const hits = store.getNearSegments(50, 0, 10);
  assert.equal(hits.length, 2);
  assert.ok(hits.includes(near));
  assert.ok(hits.includes(diag)); // bbox overlap, even though the line itself passes away
  assert.deepEqual(store.getNearSegments(500, 0, 10), []);
  assert.deepEqual(store.getNearSegments(550, 500, 10).map((s) => s.c), [3]);

  store.dropCell('0_0');
  assert.equal(store.cells.size, 1);
  assert.deepEqual(store.getNearSegments(50, 0, 10), []);
  store.dropCell('1_0');
  assert.equal(store.cells.size, 0);

  // empty segment lists drop the key instead of littering the map
  store.setCell('2_2', []);
  assert.equal(store.cells.size, 0);
  store.setCell(null, [near]);
  assert.equal(store.cells.size, 0);
});

test('createMinimapStore setPonds flips map [east, north, hw, hh] to scene, setRiver stores as-is', () => {
  const store = createMinimapStore();
  store.setPonds([[786.5, -370.9, 44, 41]]); // CITY.ponds: Muchalinda Sarovar, map metres
  assert.deepEqual(store.ponds, [[786.5, 370.9, 44, 41]]); // scene z = -north
  store.setPonds('junk');
  assert.deepEqual(store.ponds, []);
  store.setPonds([
    [1, 2, 3],
    [4, 5, 6, 7],
  ]);
  assert.deepEqual(store.ponds, [[4, -5, 6, 7]]); // short rows are filtered out
  const lines = [
    [
      [1, 2, 3],
      [4, 5, 6],
    ],
  ];
  store.setRiver(lines);
  assert.equal(store.river, lines);
  store.setRiver(null);
  assert.deepEqual(store.river, []);
});

test('QUALITY_PRESETS exposes the three labelled tiers', () => {
  assert.deepEqual(Object.keys(QUALITY_PRESETS), ['low', 'balanced', 'high']);
  assert.equal(QUALITY_PRESETS.low.label, 'Low (Fast)');
  assert.equal(QUALITY_PRESETS.balanced.label, 'Balanced');
  assert.equal(QUALITY_PRESETS.high.label, 'High (Sharp)');
  assert.equal(QUALITY_PRESETS.low.scale, 0.75);
  assert.equal(QUALITY_PRESETS.high.scale, 1.5);
  assert.equal(QUALITY_PRESETS.low.shadow, 1024);
  assert.equal(QUALITY_PRESETS.high.trees, 3200);
  assert.equal(QUALITY_PRESETS.low.mirror, false);
  assert.equal(QUALITY_PRESETS.balanced.taa, true);
  // WO-069: the ladder tiers feed the engine's Q.tier (lens AO, motion blur, DoF, streaks, mirror cadence)
  assert.equal(QUALITY_PRESETS.low.tier, 0);
  assert.equal(QUALITY_PRESETS.balanced.tier, 1);
  assert.equal(QUALITY_PRESETS.high.tier, 2);
});

test('clampStick applies the deadzone, clamps to maxR and normalizes diagonals', () => {
  assert.deepEqual(clampStick(0, 0), { x: 0, y: 0 });
  // deadzone: 0.12 * 40 = 4.8 px
  assert.deepEqual(clampStick(4, 0), { x: 0, y: 0 });
  assert.deepEqual(clampStick(0, -4.8), { x: 0, y: 0 });
  assert.deepEqual(clampStick(3, 3), { x: 0, y: 0 }); // hypot 4.24 < 4.8
  // inside the live zone the vector scales linearly
  const mid = clampStick(20, 0);
  approx(mid.x, 0.5);
  approx(mid.y, 0);
  // full deflection at maxR, and clamping beyond it
  assert.deepEqual(clampStick(40, 0), { x: 1, y: 0 });
  assert.deepEqual(clampStick(0, -40), { x: 0, y: -1 });
  assert.deepEqual(clampStick(120, 0), { x: 1, y: 0 });
  assert.deepEqual(clampStick(0, 200), { x: 0, y: 1 });
  // diagonals normalize to magnitude 1, never past it
  const d = clampStick(30, 30);
  approx(Math.hypot(d.x, d.y), 1);
  approx(d.x, Math.SQRT1_2);
  approx(d.y, Math.SQRT1_2);
  const d2 = clampStick(10, 10); // inside maxR: magnitude hypot(10, 10) / 40
  approx(Math.hypot(d2.x, d2.y), Math.hypot(10, 10) / 40);
  // a custom radius scales the response
  assert.deepEqual(clampStick(10, 0, 10), { x: 1, y: 0 });
  // degenerate input is safe
  assert.deepEqual(clampStick(NaN, 0), { x: 0, y: 0 });
  assert.deepEqual(clampStick(10, 10, 0), { x: 0, y: 0 });
});

// ---- WO-061 (Sprint 1 Wave 2): findRoadRoute / nextTurnHint / distToRoute — the road-following fare
// ---- route, the turn hint and the deviation distance, all pure over a synthetic minimap store ----

// a store with one cell of hand-built scene segments { x0, z0, x1, z1, c, w }
const storeWith = (segs) => {
  const store = createMinimapStore();
  store.setCell('t', segs);
  return store;
};
const seg = (x0, z0, x1, z1) => ({ x0, z0, x1, z1, c: 1, w: 10 });

test('WO-061: findRoadRoute follows an L-shaped road around the corner instead of cutting across', () => {
  // the L: east along z = 0 from x 0..100, then south (+z) along x = 100 from z 0..100
  const store = storeWith([seg(0, 0, 100, 0), seg(100, 0, 100, 100)]);
  const pts = findRoadRoute(store, -5, 2, 105, 98);
  assert.deepEqual(pts[0], [-5, 2]); // the exact from
  assert.deepEqual(pts[pts.length - 1], [105, 98]); // the exact to
  // the route must visit the corner (~100, 0) — a straight diagonal never comes near it
  assert.ok(pts.some(([x, z]) => Math.hypot(x - 100, z) < 12), `corner waypoint: ${JSON.stringify(pts)}`);
  // and every intermediate waypoint sits on one of the two road legs
  for (const [x, z] of pts.slice(1, -1))
    assert.ok(Math.abs(z) < 12 || Math.abs(x - 100) < 12, `on the road: ${x},${z}`);
});

test('WO-061: findRoadRoute runs straight along a straight road and falls back when disconnected', () => {
  const straight = storeWith([seg(0, 0, 50, 0), seg(50, 0, 100, 0)]);
  const pts = findRoadRoute(straight, 0, 0, 100, 0);
  assert.ok(pts.length >= 3); // from, the mid node, to
  for (const [x, z] of pts) approx(z, 0, 1e-6); // every waypoint on the z = 0 road
  // disconnected: two parallel roads with no junction between them
  const broken = storeWith([seg(0, 0, 100, 0), seg(0, 500, 100, 500)]);
  assert.deepEqual(findRoadRoute(broken, 0, 0, 100, 500), [
    [0, 0],
    [100, 500],
  ]);
  // an empty store and a missing store both fall back to the direct line
  assert.deepEqual(findRoadRoute(createMinimapStore(), 1, 2, 3, 4), [
    [1, 2],
    [3, 4],
  ]);
  assert.deepEqual(findRoadRoute(null, 1, 2, 3, 4), [
    [1, 2],
    [3, 4],
  ]);
  // either end too far from any road node (> snapDist) falls back
  assert.deepEqual(findRoadRoute(straight, 0, 100, 100, 0), [
    [0, 100],
    [100, 0],
  ]);
  // a zero maxNodes budget cannot finish the search: fallback, never a hang
  assert.deepEqual(findRoadRoute(straight, 0, 0, 100, 0, { maxNodes: 0 }), [
    [0, 0],
    [100, 0],
  ]);
});

test('WO-061: nextTurnHint reports the first >=35° bend ahead with direction and distance', () => {
  // east along z = 0, then south (+z) at x = 100: a 90° RIGHT bend for a player heading east
  const route = [
    [0, 0],
    [100, 0],
    [100, 100],
  ];
  const hint = nextTurnHint(route, 0, 0, 90); // heading 90 = east
  assert.equal(hint.dir, 'right');
  approx(hint.dist, 100);
  // closer to the corner, the distance shrinks
  approx(nextTurnHint(route, 90, 0, 90).dist, 10);
  // a player already lined up with the outgoing road gets 'straight' (no steering needed)
  assert.equal(nextTurnHint(route, 0, 0, 180).dir, 'straight'); // heading 180 = south = the outgoing leg
  // the mirrored L (east, then north) is a LEFT bend
  const left = [
    [0, 0],
    [100, 0],
    [100, -100],
  ];
  assert.equal(nextTurnHint(left, 0, 0, 90).dir, 'left');
  // a straight route never hints
  assert.equal(
    nextTurnHint(
      [
        [0, 0],
        [100, 0],
        [200, 0],
      ],
      0,
      0,
      90,
    ),
    null,
  );
  // a bend behind the player never hints
  assert.equal(nextTurnHint(route, 100, 50, 180), null);
  // a gentle <35° kink is not a bend
  assert.equal(
    nextTurnHint(
      [
        [0, 0],
        [100, 0],
        [200, 30],
      ],
      0,
      0,
      90,
    ),
    null,
  );
  // garbage in, null out
  assert.equal(nextTurnHint(null, 0, 0, 90), null);
  assert.equal(nextTurnHint([], 0, 0, 90), null);
  assert.equal(nextTurnHint([[0, 0]], 0, 0, 90), null);
  assert.equal(nextTurnHint(route, NaN, 0, 90), null);
});

test('WO-061: distToRoute measures the point-to-polyline distance for the deviation check', () => {
  const route = [
    [0, 0],
    [100, 0],
    [100, 100],
  ];
  approx(distToRoute(route, 50, 0), 0); // on the first leg
  approx(distToRoute(route, 50, 10), 10); // 10 m off the first leg
  approx(distToRoute(route, 100, 50), 0); // on the second leg
  approx(distToRoute(route, 120, 50), 20); // 20 m east of the second leg
  approx(distToRoute(route, -30, 0), 30); // past the start: the endpoint distance
  assert.equal(distToRoute(null, 0, 0), Infinity);
  assert.equal(distToRoute([], 0, 0), Infinity);
  assert.equal(distToRoute(route, NaN, 0), Infinity);
  approx(distToRoute([[5, 5]], 5, 8), 3); // a single-point route: the point distance
});

// ---- WO-069: computeDriveMotionFactor — the speed-gated drive motion-blur curve. Pure and exported
// ---- from minimap-data.js so node --test can reach it (js/mod/lens.js imports three.js, which Node
// ---- cannot resolve); lens.js imports and re-exports this very function. ----

test('WO-069: computeDriveMotionFactor is 0 when disabled, calm, non-finite or at/below 18 km/h', () => {
  assert.equal(computeDriveMotionFactor(30, { enabled: false }), 0);
  assert.equal(computeDriveMotionFactor(30, { calm: true }), 0);
  assert.equal(computeDriveMotionFactor(30, { enabled: false, calm: true }), 0);
  assert.equal(computeDriveMotionFactor(NaN), 0);
  assert.equal(computeDriveMotionFactor(Infinity), 0);
  assert.equal(computeDriveMotionFactor(-Infinity), 0);
  assert.equal(computeDriveMotionFactor(-5), 0);
  assert.equal(computeDriveMotionFactor(0), 0);
  assert.equal(computeDriveMotionFactor(17.9), 0);
  assert.equal(computeDriveMotionFactor(18), 0); // the gate is inclusive
});

test('WO-069: computeDriveMotionFactor smoothsteps 18..45 km/h up to 0.85 and clamps there', () => {
  // the midpoint 31.5 km/h: t = 0.5, smoothstep = 0.5 -> 0.425
  approx(computeDriveMotionFactor(31.5), 0.425);
  // a crawl just above the gate barely blurs
  assert.ok(computeDriveMotionFactor(18.001) > 0);
  assert.ok(computeDriveMotionFactor(18.001) < 0.001);
  // the quarter point follows the smoothstep, not a linear ramp: t = 0.25 -> 0.15625
  approx(computeDriveMotionFactor(24.75), 0.15625 * 0.85);
  // monotonic non-decreasing across the whole ramp
  let prev = 0;
  for (let v = 18; v <= 45; v += 0.5) {
    const f = computeDriveMotionFactor(v);
    assert.ok(f >= prev, `monotonic at ${v} km/h`);
    prev = f;
  }
  // full blur at and above 45 km/h, clamped to [0, 0.85] everywhere
  approx(computeDriveMotionFactor(45), 0.85);
  approx(computeDriveMotionFactor(80), 0.85);
  approx(computeDriveMotionFactor(200), 0.85);
  for (let v = 0; v <= 200; v += 1) {
    const f = computeDriveMotionFactor(v);
    assert.ok(f >= 0 && f <= 0.85, `clamped at ${v} km/h`);
  }
});

test('WO-069: computeDriveMotionFactor defaults to enabled and not calm', () => {
  assert.ok(computeDriveMotionFactor(40) > 0);
  assert.equal(computeDriveMotionFactor(40, {}), computeDriveMotionFactor(40));
  assert.equal(computeDriveMotionFactor(10), 0); // below the gate even when enabled
});
