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
