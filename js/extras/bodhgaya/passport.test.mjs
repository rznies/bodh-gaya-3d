// WO-030 (Tier 3A Wave 1): unit tests for the pure Pilgrim Passport module. No imports, no DOM, no three:
//   node --test js/extras/bodhgaya/passport.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { LOTUSES, bearingDegrees, createPassport } from './passport.js';

// A localStorage-shaped mock: getItem/setItem over a Map, inspectable via .map
const mockStorage = () => {
  const map = new Map();
  return {
    map,
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => map.set(k, String(v)),
  };
};

const approx = (actual, expected, eps = 1e-9) =>
  assert.ok(Math.abs(actual - expected) < eps, `expected ${actual} to be within ${eps} of ${expected}`);

test('bearingDegrees maps scene deltas onto compass bearings: cardinals and diagonals', () => {
  assert.equal(bearingDegrees(0, -1), 0); // north (-Z)
  assert.equal(bearingDegrees(1, 0), 90); // east (+X)
  assert.equal(bearingDegrees(0, 1), 180); // south (+Z)
  assert.equal(bearingDegrees(-1, 0), 270); // west (-X)
  assert.equal(bearingDegrees(1, -1), 45); // north-east
  assert.equal(bearingDegrees(1, 1), 135); // south-east
  assert.equal(bearingDegrees(-1, 1), 225); // south-west
  assert.equal(bearingDegrees(-1, -1), 315); // north-west
});

test('bearingDegrees keeps the direction at any magnitude and always stays in [0, 360)', () => {
  assert.equal(bearingDegrees(0, -50), 0);
  assert.equal(bearingDegrees(30, 0), 90);
  assert.equal(bearingDegrees(0, 0), 0); // a zero delta has no direction: reads north
  approx(bearingDegrees(10, -100), 5.710593137499643);
  approx(bearingDegrees(-200, -100), 296.565051177078);
  approx(bearingDegrees(-3, -7), 336.8014094863518);
  for (const [dx, dz] of [
    [1, 0],
    [0, 1],
    [-7, 3],
    [3, -7],
    [-0.001, 0.001],
  ]) {
    const b = bearingDegrees(dx, dz);
    assert.ok(b >= 0 && b < 360, `bearing ${b} in range`);
  }
});

test('check() stamps each spot once and returns only newly unlocked events', () => {
  const spots = [
    ['a', 'Spot A', 'a', 0, 0],
    ['b', 'Spot B', 'b', 50, 0], // scene (50, 0): inside the 85 m radius of the origin too
  ];
  const p = createPassport({ spots, lotuses: [], storage: mockStorage() });
  const first = p.check(0, 1.8, 0);
  assert.deepEqual(
    first.map((e) => [e.type, e.item.id]),
    [
      ['spot', 'a'],
      ['spot', 'b'],
    ],
  );
  assert.ok(p.hasSpot('a') && p.hasSpot('b'));
  assert.deepEqual(p.check(0, 1.8, 0), []); // everything in range already stamped: idempotent
  assert.deepEqual(p.check(500, 1.8, 500), []); // nothing in range
  assert.equal(p.getState().visitedCount, 2);
});

test('check() honours the spotRadius and maxStampHeight boundaries', () => {
  const spots = [['a', 'A', 'a', 0, 0]]; // scene (0, 0)
  const stamps = (x, y, z) => createPassport({ spots, lotuses: [], storage: mockStorage() }).check(x, y, z).length;
  assert.equal(stamps(85, 1.8, 0), 1); // exactly on the radius: stamps (<=)
  assert.equal(stamps(85.1, 1.8, 0), 0); // just outside: too far
  assert.equal(stamps(0, 1.8, -85), 1); // horizontal distance: z counts the same as x
  assert.equal(stamps(0, 140, 0), 1); // exactly at maxStampHeight: stamps (<=)
  assert.equal(stamps(0, 140.1, 0), 0); // above it: too high, even directly overhead
  assert.equal(stamps(0, -5, 0), 1); // spec sets no lower bound: below ground still stamps
  const p = createPassport({ spots, lotuses: [], storage: mockStorage(), spotRadius: 10, maxStampHeight: 5 });
  assert.equal(p.check(9, 5, 0).length, 1);
  assert.equal(p.check(11, 1, 0).length, 0);
  assert.equal(p.check(0, 6, 0).length, 0);
});

test('check() flips map tuples [id, name, local, east, north, ...] to scene x = east, z = -north', () => {
  // the real CITY.spots shape for Tergar: east = -71.7, north = +552.5 -> scene z = -552.5
  const spots = [['tegar', 'Tergar Monastery', 'तेरगर मठ', -71.7, 552.5, 11, 360, -55, 12, 9.8, 'The Indian seat of the Karmapa.', 26]];
  const p = createPassport({ spots, lotuses: [], storage: mockStorage() });
  assert.equal(p.check(-71.7, 1.8, -552.5).length, 1); // the flipped scene position stamps
  const p2 = createPassport({ spots, lotuses: [], storage: mockStorage() });
  assert.deepEqual(p2.check(-71.7, 1.8, 552.5), []); // the un-flipped z is 1105 m away: no stamp
  assert.ok(!p2.hasSpot('tegar'));
});

test('spots also accept scene { x, z } or map { east, north } objects', () => {
  const spots = [
    { id: 'scene', name: 'Scene', x: 100, z: 200 },
    { id: 'map', name: 'Map', east: 100, north: -200 }, // same scene point: z = -north = 200
  ];
  const p = createPassport({ spots, lotuses: [], storage: mockStorage() });
  assert.equal(p.check(100, 1.8, 200).length, 2);
});

test('check() collects a low lotus on foot and a high lotus only with the flying bonus radius', () => {
  const lotuses = [
    { id: 'low', name: 'Low', x: 0, y: 1.8, z: 0, hint: 'low' },
    { id: 'high', name: 'High', x: 100, y: 51, z: 0, hint: 'high' },
  ];
  const p = createPassport({ spots: [], lotuses, storage: mockStorage() });
  assert.deepEqual(p.check(0, 1.8, 0).map((e) => e.item.id), ['low']); // 3D distance 0 on foot
  assert.deepEqual(p.check(100, 1.8, 0), []); // the high lotus is 49.2 m up: out of reach on foot
  assert.deepEqual(p.check(100, 1.8, 0, { isFlying: true }), []); // even the 18 m fly radius misses from the ground
  assert.deepEqual(p.check(100, 51, 12), []); // on foot at 12 m: the 10 m radius misses
  assert.deepEqual(p.check(100, 51, 12, { isFlying: true }).map((e) => e.item.id), ['high']); // flying: 12 <= 18
  assert.deepEqual(p.check(100, 51, 12, { isFlying: true }), []); // idempotent
  assert.ok(p.hasLotus('low') && p.hasLotus('high'));
});

test('the real LOTUSES behave: east gate on foot, crown and Sujata need height', () => {
  const p = createPassport({ spots: [], storage: mockStorage() }); // default lotuses = LOTUSES
  assert.deepEqual(p.check(862, 1.8, 232.6).map((e) => e.item.id), ['lotus-mahabodhi-east']);
  assert.deepEqual(p.check(787.8, 1.8, 232.6), []); // directly under the crown, 49.2 m below it
  assert.deepEqual(p.check(787.8, 1.8, 232.6, { isFlying: true }), []); // still out of the 18 m fly radius
  assert.deepEqual(p.check(787.8, 51, 232.6, { isFlying: true }).map((e) => e.item.id), ['lotus-mahabodhi-crown']);
  // Sujata Stupa: the lotus floats at y = 17.8 above the brick harmika (WO-068) — not reachable from the ground below
  const p2 = createPassport({ spots: [], storage: mockStorage() });
  assert.deepEqual(p2.check(2005.5, 1.8, 29.2), []); // 16 m below: outside the 10 m foot radius
  assert.deepEqual(p2.check(2005.5, 17.8, 29.2).map((e) => e.item.id), ['lotus-sujata']);
});

test('stampSpot and collectLotus are explicit, idempotent, and ignore unknown ids', () => {
  const spots = [['a', 'A', 'a', 0, 0]];
  const lotuses = [{ id: 'l', name: 'L', x: 0, y: 1.8, z: 0, hint: '' }];
  const p = createPassport({ spots, lotuses, storage: mockStorage() });
  const e1 = p.stampSpot('a');
  assert.equal(e1.type, 'spot');
  assert.equal(e1.item.id, 'a');
  assert.equal(p.stampSpot('a'), null); // already stamped
  assert.equal(p.stampSpot('nope'), null); // unknown id
  assert.equal(p.collectLotus('nope'), null);
  const e2 = p.collectLotus('l');
  assert.equal(e2.type, 'lotus');
  assert.equal(p.collectLotus('l'), null);
  assert.deepEqual(p.getState(), { visited: ['a'], lotuses: ['l'], visitedCount: 1, totalSpots: 1, lotusCount: 1, totalLotuses: 1 });
});

test('persists JSON to injected storage and round-trips into a fresh passport', () => {
  const storage = mockStorage();
  const spots = [
    ['a', 'A', 'a', 0, 0],
    ['b', 'B', 'b', 500, 0],
  ];
  const lotuses = [{ id: 'l1', name: 'L1', x: 0, y: 1.8, z: 0, hint: '' }];
  const p1 = createPassport({ spots, lotuses, storage });
  const events = p1.check(0, 1.8, 0); // stamps 'a' and collects 'l1' (both at the origin)
  assert.equal(events.length, 2); // the 'complete' for the finished lotus track is listener-only, not returned
  assert.deepEqual(JSON.parse(storage.map.get('bodhgaya.passport.v1')), { visited: ['a'], lotuses: ['l1'] });
  const p2 = createPassport({ spots, lotuses, storage }); // a fresh instance resumes exactly there
  assert.ok(p2.hasSpot('a') && p2.hasLotus('l1'));
  assert.ok(!p2.hasSpot('b'));
  assert.deepEqual(p2.getState(), { visited: ['a'], lotuses: ['l1'], visitedCount: 1, totalSpots: 2, lotusCount: 1, totalLotuses: 1 });
  // a custom storageKey is honoured
  const storage2 = mockStorage();
  const p3 = createPassport({ spots, lotuses, storage: storage2, storageKey: 'custom.key' });
  p3.stampSpot('b');
  assert.ok(storage2.map.has('custom.key'));
  assert.ok(!storage2.map.has('bodhgaya.passport.v1'));
  // pre-seeded JSON is read back; corrupt JSON reads as empty and the next write heals it
  const seeded = mockStorage();
  seeded.map.set('bodhgaya.passport.v1', JSON.stringify({ visited: ['b'], lotuses: [] }));
  assert.ok(createPassport({ spots, lotuses, storage: seeded }).hasSpot('b'));
  const corrupt = mockStorage();
  corrupt.map.set('bodhgaya.passport.v1', '{not json');
  const p4 = createPassport({ spots, lotuses, storage: corrupt });
  assert.equal(p4.getState().visitedCount, 0);
  p4.stampSpot('a');
  assert.deepEqual(JSON.parse(corrupt.map.get('bodhgaya.passport.v1')), { visited: ['a'], lotuses: [] });
});

test('storage that throws (private mode) degrades to in-memory without breaking the passport', () => {
  const broken = {
    getItem() {
      throw new Error('denied');
    },
    setItem() {
      throw new Error('denied');
    },
  };
  const spots = [['a', 'A', 'a', 0, 0]];
  const p = createPassport({ spots, lotuses: [], storage: broken });
  assert.equal(p.getState().visitedCount, 0); // unreadable storage reads as empty, no throw
  assert.equal(p.check(0, 1.8, 0).length, 1); // stamping still works in memory
  assert.ok(p.hasSpot('a'));
  // a read-only storage (getItem fine, setItem throws) also degrades gracefully on the first write
  const readOnly = {
    getItem: () => null,
    setItem: () => {
      throw new Error('quota');
    },
  };
  const p2 = createPassport({ spots, lotuses: [], storage: readOnly });
  p2.stampSpot('a');
  assert.ok(p2.hasSpot('a'));
  assert.equal(p2.getState().visitedCount, 1);
});

test('with no storage available at all, state lives only in the instance', (t) => {
  if (typeof globalThis.localStorage !== 'undefined') return t.skip('global localStorage exists in this runtime');
  const spots = [['a', 'A', 'a', 0, 0]];
  const p = createPassport({ spots, lotuses: [] });
  p.stampSpot('a');
  assert.ok(p.hasSpot('a'));
  const fresh = createPassport({ spots, lotuses: [] });
  assert.ok(!fresh.hasSpot('a')); // nothing leaks between instances
});

test('nearestUnvisitedSpot tracks the closest remaining spot and returns null when complete', () => {
  const spots = [
    ['near', 'Near Spot', 'नियर', 0, 0], // scene (0, 0)
    ['far', 'Far Spot', 'फार', 0, -300], // north = -300 -> scene z = +300
  ];
  const p = createPassport({ spots, lotuses: [], storage: mockStorage() });
  // queried from (0, 100): 'near' is 100 m north (-Z), 'far' is 200 m south (+Z)
  assert.deepEqual(p.nearestUnvisitedSpot(0, 100), {
    id: 'near',
    name: 'Near Spot',
    local: 'नियर',
    x: 0,
    z: 0,
    dist: 100,
    bearingDeg: 0,
  });
  p.stampSpot('near');
  assert.deepEqual(p.nearestUnvisitedSpot(0, 100), {
    id: 'far',
    name: 'Far Spot',
    local: 'फार',
    x: 0,
    z: 300,
    dist: 200,
    bearingDeg: 180,
  });
  p.stampSpot('far');
  assert.equal(p.nearestUnvisitedSpot(0, 100), null);
});

test('nearestLotus tracks the closest uncollected lotus in 3D and returns null when complete', () => {
  const lotuses = [
    { id: 'l-near', name: 'Near Lotus', x: 10, y: 1.8, z: 0, hint: '' },
    { id: 'l-far', name: 'Far Lotus', x: -200, y: 1.8, z: 0, hint: '' },
  ];
  const p = createPassport({ spots: [], lotuses, storage: mockStorage() });
  let n = p.nearestLotus(0, 1.8, 100);
  assert.equal(n.id, 'l-near');
  assert.equal(n.name, 'Near Lotus');
  assert.deepEqual([n.x, n.y, n.z], [10, 1.8, 0]);
  approx(n.dist, Math.hypot(10, 100));
  approx(n.bearingDeg, 5.710593137499643); // mostly north, slightly east
  p.collectLotus('l-near');
  n = p.nearestLotus(0, 1.8, 100);
  assert.equal(n.id, 'l-far');
  approx(n.dist, Math.hypot(200, 100));
  approx(n.bearingDeg, 296.565051177078); // north-west
  p.collectLotus('l-far');
  assert.equal(p.nearestLotus(0, 1.8, 100), null);
});

test("onEvent fires 'spot', 'lotus', 'complete' and 'reset'; unsubscribe detaches", () => {
  const storage = mockStorage();
  const spots = [
    ['s1', 'Spot One', 'one', 0, 0],
    ['s2', 'Spot Two', 'two', 500, 0],
  ];
  const lotuses = [{ id: 'l1', name: 'Lotus One', x: 0, y: 1.8, z: 500, hint: '' }];
  const p = createPassport({ spots, lotuses, storage });
  const seen = [];
  const off = p.onEvent((e) => seen.push(e));
  p.check(0, 1.8, 0); // stamps s1 only: no complete yet, s2 is still unvisited
  assert.deepEqual(seen.map((e) => e.type), ['spot']);
  assert.equal(seen[0].item.id, 's1');
  p.stampSpot('s2'); // explicit helper finishes the spot track
  assert.deepEqual(seen.map((e) => e.type), ['spot', 'spot', 'complete']);
  assert.equal(seen[2].total, 2); // all 2 spots reached
  p.check(0, 1.8, 500); // collects the only lotus
  assert.deepEqual(seen.map((e) => e.type), ['spot', 'spot', 'complete', 'lotus', 'complete']);
  assert.equal(seen[3].item.id, 'l1');
  assert.equal(seen[4].total, 1); // all 1 lotuses reached
  p.check(0, 1.8, 0); // everything already unlocked: complete does not re-fire
  assert.equal(seen.length, 5);
  p.reset();
  assert.equal(seen[5].type, 'reset');
  assert.deepEqual(p.getState(), { visited: [], lotuses: [], visitedCount: 0, totalSpots: 2, lotusCount: 0, totalLotuses: 1 });
  assert.deepEqual(JSON.parse(storage.map.get('bodhgaya.passport.v1')), { visited: [], lotuses: [] }); // reset persists
  off();
  p.stampSpot('s1');
  assert.equal(seen.length, 6); // unsubscribed: no more events
});

test('a throwing listener never breaks the passport or the other listeners', () => {
  const p = createPassport({ spots: [['a', 'A', 'a', 0, 0]], lotuses: [], storage: mockStorage() });
  const seen = [];
  p.onEvent(() => {
    throw new Error('boom');
  });
  p.onEvent((e) => seen.push(e.type));
  assert.equal(p.check(0, 1.8, 0).length, 1); // still stamps
  assert.deepEqual(seen, ['spot', 'complete']);
  assert.equal(p.onEvent(null)(), undefined); // a non-function subscription is a safe no-op
});

test('LOTUSES holds the 12 required lotuses with unique ids and finite scene coordinates', () => {
  assert.equal(LOTUSES.length, 12);
  const ids = new Set(LOTUSES.map((l) => l.id));
  assert.equal(ids.size, 12); // all unique
  for (const id of [
    'lotus-mahabodhi-east',
    'lotus-mahabodhi-crown',
    'lotus-muchalinda',
    'lotus-great-buddha',
    'lotus-royal-thai',
    'lotus-tergar',
    'lotus-tegar-sky',
    'lotus-sri-lankan',
    'lotus-cambodian',
    'lotus-metta',
    'lotus-falgu',
    'lotus-sujata',
  ])
    assert.ok(ids.has(id), `missing ${id}`);
  for (const l of LOTUSES) {
    assert.equal(typeof l.name, 'string');
    assert.equal(typeof l.hint, 'string');
    for (const k of ['x', 'y', 'z']) assert.ok(Number.isFinite(l[k]), `${l.id}.${k} must be finite`);
  }
  // spot-check the coordinate flip against CITY.spots: Mahabodhi north = -232.6 -> scene z = +232.6
  const east = LOTUSES.find((l) => l.id === 'lotus-mahabodhi-east');
  assert.deepEqual([east.x, east.y, east.z], [862, 1.8, 232.6]);
  assert.equal(east.hint, 'Outside Mahabodhi East Gate');
  const crown = LOTUSES.find((l) => l.id === 'lotus-mahabodhi-crown');
  assert.deepEqual([crown.x, crown.y, crown.z], [787.8, 51, 232.6]);
  const tegar = LOTUSES.find((l) => l.id === 'lotus-tergar');
  assert.deepEqual([tegar.x, tegar.y, tegar.z], [-71.7, 1.8, -552.5]); // Tergar north = +552.5 -> z = -552.5
});

// ---- WO-064: intentional stamping — the passive `seen` set and the autoStamp option ----

test('autoStamp: false records a passive seen instead of stamping; a per-call override still stamps', () => {
  const spots = [['a', 'A', 'a', 0, 0]];
  const storage = mockStorage();
  const p = createPassport({ spots, lotuses: [], storage, autoStamp: false, spotRadius: 32, maxStampHeight: 28 });
  const events = p.check(10, 1.8, 0);
  assert.deepEqual(
    events.map((e) => [e.type, e.item.id]),
    [['seen', 'a']],
  );
  assert.ok(!p.hasSpot('a'), 'flying past must NOT stamp');
  assert.ok(p.hasSeen('a'));
  assert.equal(p.getState().visitedCount, 0);
  assert.deepEqual(p.check(10, 1.8, 0), []); // seen once: idempotent, no repeat events
  // the intentional path: an explicit per-call override (or stampSpot) stamps
  const stamped = p.check(10, 1.8, 0, { autoStamp: true });
  assert.deepEqual(
    stamped.map((e) => e.type),
    ['spot'],
  );
  assert.ok(p.hasSpot('a'));
  // persisted JSON carries `seen` alongside `visited` once non-empty, and round-trips
  const data = JSON.parse(storage.map.get('bodhgaya.passport.v1'));
  assert.deepEqual(data.visited, ['a']);
  assert.deepEqual(data.seen, ['a']);
  const p2 = createPassport({ spots, lotuses: [], storage, autoStamp: false });
  assert.ok(p2.hasSpot('a') && p2.hasSeen('a'));
});

test('the live-game shape (autoStamp: false, spotRadius 32, maxStampHeight 28) keeps fly-bys honest', () => {
  const spots = [['a', 'A', 'a', 0, 0]];
  const p = createPassport({ spots, lotuses: [], storage: mockStorage(), autoStamp: false, spotRadius: 32, maxStampHeight: 28 });
  assert.deepEqual(p.check(40, 1.8, 0), []); // beyond 32 m: not even seen
  assert.deepEqual(p.check(0, 40, 0), []); // above 28 m: not even seen, directly overhead
  assert.deepEqual(
    p.check(0, 1.8, 0).map((e) => e.type),
    ['seen'],
  ); // close on foot: seen only, never stamped
  assert.ok(!p.hasSpot('a'));
  p.stampSpot('a'); // the Passport drawer's Stamp button path
  assert.ok(p.hasSpot('a'));
  assert.equal(p.getState().visitedCount, 1);
});

test('a passport that never saw anything persists the byte-identical WO-030 shape (no seen key)', () => {
  const storage = mockStorage();
  const p = createPassport({ spots: [['a', 'A', 'a', 0, 0]], lotuses: [], storage });
  p.stampSpot('a');
  assert.deepEqual(JSON.parse(storage.map.get('bodhgaya.passport.v1')), { visited: ['a'], lotuses: [] });
});

test('reset() clears the passive seen set too', () => {
  const storage = mockStorage();
  const p = createPassport({ spots: [['a', 'A', 'a', 0, 0]], lotuses: [], storage, autoStamp: false });
  p.check(0, 1.8, 0);
  assert.ok(p.hasSeen('a'));
  p.reset();
  assert.ok(!p.hasSeen('a'));
  assert.deepEqual(JSON.parse(storage.map.get('bodhgaya.passport.v1')), { visited: [], lotuses: [] });
});
