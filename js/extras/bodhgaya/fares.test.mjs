// WO-035 (Tier 3B Wave 1): unit tests for the pure Pilgrim Fare Shift engine. No imports, no DOM, no three:
//   node --test js/extras/bodhgaya/fares.test.mjs
// WO-059 (Sprint 1, issue #58) added the pause-on-G / resume-on-V tests: pause() freezes the meter (step()
// returns null, the timer does not tick), resume() thaws it, and start()/stop()/complete/timeout clear the pause.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { FARE_ROUTES, bearingDeg, createFareShift } from './fares.js';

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

// A minimal custom route: pickup (0, 0), drop-off (0, -100) — 100 m due north, well clear of the default
// 18 m arrive radius until the last metres. easy-brake promise, ₹10 bonus.
const customRoute = (overrides = {}) => ({
  id: 'custom',
  title: 'Custom Run',
  passenger: 'Test Pilgrim',
  fromLabel: 'Origin',
  from: { x: 0, z: 0 },
  toLabel: 'North Gate',
  to: { x: 0, z: -100 },
  baseFare: 50,
  timeLimit: 60,
  promise: { kind: 'easy-brake', label: 'Smooth braking — +₹10 bonus!', bonusRupees: 10 },
  ...overrides,
});

test('bearingDeg maps scene deltas onto compass bearings: cardinals, diagonals, range', () => {
  assert.equal(bearingDeg(0, -1), 0); // north (-Z)
  assert.equal(bearingDeg(1, 0), 90); // east (+X)
  assert.equal(bearingDeg(0, 1), 180); // south (+Z)
  assert.equal(bearingDeg(-1, 0), 270); // west (-X)
  assert.equal(bearingDeg(1, -1), 45); // north-east
  assert.equal(bearingDeg(1, 1), 135); // south-east
  assert.equal(bearingDeg(-1, 1), 225); // south-west
  assert.equal(bearingDeg(-1, -1), 315); // north-west
  assert.equal(bearingDeg(0, 0), 0); // a zero delta has no direction: reads north
  assert.equal(bearingDeg(0, -50), 0); // magnitude does not matter
  assert.equal(bearingDeg(30, 0), 90);
  approx(bearingDeg(10, -100), 5.710593137499643);
  for (const [dx, dz] of [
    [1, 0],
    [0, 1],
    [-7, 3],
    [3, -7],
    [-0.001, 0.001],
  ]) {
    const b = bearingDeg(dx, dz);
    assert.ok(b >= 0 && b < 360, `bearing ${b} in range`);
  }
});

test('FARE_ROUTES holds the 8 curated routes: unique ids, positive fares/limits, finite scene coords', () => {
  assert.equal(FARE_ROUTES.length, 8);
  const ids = FARE_ROUTES.map((r) => r.id);
  assert.equal(new Set(ids).size, 8); // all unique
  // exact ticket table: [id, fromX, fromZ, toX, toZ, baseFare, timeLimit]
  const expected = [
    ['great-to-mahabodhi', -160, 823.6, 868, 232.6, 60, 180],
    ['thai-to-sujata', 137, 400, 2005.5, 29.2, 110, 240],
    ['mahabodhi-to-tergar', 868, 232.6, -71.7, -552.5, 75, 210],
    ['sri-to-metta', 642, 120.9, -236, -147.7, 65, 180],
    ['cambodian-to-museum', -105, 862, 389.3, 348.2, 55, 160],
    ['pond-to-chinese', 718, 370.9, 368.1, 176, 45, 140],
    ['mahabodhi-to-falgu', 868, 232.6, 1450, 195, 50, 150],
    ['daijokyo-to-burmese', -142.3, 745.6, 1055.4, -363.9, 90, 220],
  ];
  for (const [id, fx, fz, tx, tz, baseFare, timeLimit] of expected) {
    const r = FARE_ROUTES.find((route) => route.id === id);
    assert.ok(r, `missing route ${id}`);
    assert.deepEqual([r.from.x, r.from.z, r.to.x, r.to.z], [fx, fz, tx, tz], `${id} coords`);
    assert.equal(r.baseFare, baseFare, `${id} baseFare`);
    assert.equal(r.timeLimit, timeLimit, `${id} timeLimit`);
  }
  for (const r of FARE_ROUTES) {
    assert.ok(r.baseFare > 0 && Number.isFinite(r.baseFare), `${r.id} baseFare positive`);
    assert.ok(r.timeLimit > 0 && Number.isFinite(r.timeLimit), `${r.id} timeLimit positive`);
    for (const k of ['x', 'z']) {
      assert.ok(Number.isFinite(r.from[k]), `${r.id}.from.${k} finite`);
      assert.ok(Number.isFinite(r.to[k]), `${r.id}.to.${k} finite`);
    }
    for (const k of ['title', 'passenger', 'fromLabel', 'toLabel']) {
      assert.equal(typeof r[k], 'string', `${r.id}.${k} string`);
      assert.ok(r[k].length > 0, `${r.id}.${k} non-empty`);
    }
    assert.ok(['easy-brake', 'slow-zone'].includes(r.promise.kind), `${r.id} promise kind`);
    assert.equal(typeof r.promise.label, 'string');
    assert.ok(r.promise.label.length > 0, `${r.id} promise label non-empty`);
    assert.ok(Number.isFinite(r.promise.bonusRupees) && r.promise.bonusRupees > 0, `${r.id} bonus positive`);
    if (r.promise.kind === 'slow-zone')
      assert.ok(Number.isFinite(r.promise.limitKmh) && r.promise.limitKmh > 0, `${r.id} slow-zone limitKmh`);
  }
  // both promise kinds are represented across the 8 routes
  assert.ok(FARE_ROUTES.some((r) => r.promise.kind === 'easy-brake'));
  assert.ok(FARE_ROUTES.some((r) => r.promise.kind === 'slow-zone'));
});

test('start() begins a fare with the spec shape and fires start; unknown ids and empty routes return null', () => {
  const engine = createFareShift({ storage: mockStorage() });
  const seen = [];
  engine.onEvent((e) => seen.push(e));
  const fare = engine.start('pond-to-chinese');
  assert.equal(fare.route.id, 'pond-to-chinese');
  assert.equal(fare.state, 'to-dropoff');
  assert.equal(fare.comfort, 100);
  assert.equal(fare.elapsed, 0);
  assert.equal(fare.bumps, 0);
  assert.equal(fare.hardBrakes, 0);
  assert.equal(fare.promiseKept, true);
  assert.equal(fare.shiftRupees, 0);
  assert.equal(fare.remaining, 140); // route.timeLimit
  assert.equal(seen.length, 1);
  assert.equal(seen[0].type, 'start');
  assert.equal(seen[0].fare.route.id, 'pond-to-chinese');
  // an unknown id changes nothing and returns null
  assert.equal(engine.start('no-such-route'), null);
  assert.equal(engine.getActive().route.id, 'pond-to-chinese');
  assert.equal(seen.length, 1);
  // no routes at all: every start returns null
  const empty = createFareShift({ routes: [], storage: mockStorage() });
  assert.equal(empty.start(), null);
  assert.equal(empty.start('pond-to-chinese'), null);
  assert.equal(empty.getActive(), null);
});

test('start() with no id rotates deterministically through the routes and wraps', () => {
  const engine = createFareShift({ storage: mockStorage() });
  const order = FARE_ROUTES.map((r) => r.id);
  for (let i = 0; i < 9; i++) {
    const fare = engine.start();
    assert.equal(fare.route.id, order[i % 8], `pick ${i}`);
  }
  // an explicit pick continues the rotation after that route
  const engine2 = createFareShift({ storage: mockStorage() });
  assert.equal(engine2.start('sri-to-metta').route.id, 'sri-to-metta'); // index 3
  assert.equal(engine2.start().route.id, 'cambodian-to-museum'); // index 4 follows
});

test('getActive() reports dist and bearingDeg toward the drop-off from the last sample', () => {
  const engine = createFareShift({ routes: [customRoute()], storage: mockStorage() });
  engine.start('custom');
  let active = engine.getActive();
  assert.equal(active.dist, 100); // (0, 0) -> (0, -100)
  assert.equal(active.bearingDeg, 0); // due north (-Z)
  engine.step({ x: 0, z: -50, dt: 1 }); // 50 m out: still outside the 18 m radius
  active = engine.getActive();
  assert.equal(active.dist, 50);
  assert.equal(active.bearingDeg, 0);
  engine.step({ x: -40, z: -50, dt: 1 });
  active = engine.getActive();
  approx(active.dist, Math.hypot(40, 50));
  approx(active.bearingDeg, (Math.atan2(40, 50) * 180) / Math.PI); // north-east of the drop-off
  assert.equal(active.remaining, 58); // 60 - 2 s elapsed
  // the snapshot is a clone: mutating it cannot touch engine state
  active.route.to.x = 999;
  active.comfort = 1;
  const fresh = engine.getActive();
  assert.equal(fresh.route.to.x, 0);
  assert.equal(fresh.comfort, 100);
  // a real route: bearing points from the pickup toward the drop-off
  const real = createFareShift({ storage: mockStorage() });
  real.start('mahabodhi-to-falgu'); // (868, 232.6) -> (1450, 195): east and slightly north
  const a = real.getActive();
  approx(a.dist, Math.hypot(1450 - 868, 195 - 232.6));
  approx(a.bearingDeg, bearingDeg(1450 - 868, 195 - 232.6));
  assert.ok(a.bearingDeg > 0 && a.bearingDeg < 90);
});

test('step() advances elapsed/remaining; a clean arrival awards exact baseFare + tip + bonus with 5 stars', () => {
  const storage = mockStorage();
  const engine = createFareShift({ storage });
  const seen = [];
  engine.onEvent((e) => seen.push(e));
  engine.start('pond-to-chinese'); // baseFare 45, easy-brake bonus 15, timeLimit 140
  const mid = engine.step({ x: 718, z: 370.9, dt: 5 }); // at the pickup, ~400 m from the drop-off
  assert.equal(mid, null);
  let active = engine.getActive();
  assert.equal(active.elapsed, 5);
  assert.equal(active.remaining, 135);
  const result = engine.step({ x: 368.1, z: 176, dt: 5 }); // at the Chinese Temple
  assert.deepEqual(result, {
    routeId: 'pond-to-chinese',
    title: 'Muchalinda Pond Bank → Chinese Temple',
    passenger: 'Chinese temple caretaker',
    stars: 5, // comfort 100 >= 92
    comfort: 100,
    bumps: 0,
    hardBrakes: 0,
    promiseKept: true,
    elapsed: 10,
    baseFare: 45,
    tip: 16, // round(45 * 0.35) = round(15.75)
    bonus: 15, // promise kept
    total: 76, // 45 + 16 + 15
    shiftRupees: 76,
  });
  assert.equal(engine.getActive(), null); // fare cleared
  assert.deepEqual(engine.getRecords(), { totalFares: 1, totalRupees: 76, cleanRides: 1, bestComfort: 100, bestShiftRupees: 76 });
  assert.deepEqual(
    seen.map((e) => e.type),
    ['start', 'complete'],
  );
  assert.deepEqual(seen[1].result, result);
  // steps after completion are safe no-ops
  assert.equal(engine.step({ x: 368.1, z: 176, dt: 5 }), null);
});

test('arrival honours the arriveRadius boundary (<=) and a custom radius', () => {
  const at = (z, arriveRadius) => {
    const engine = createFareShift({ routes: [customRoute()], storage: mockStorage(), ...(arriveRadius ? { arriveRadius } : {}) });
    engine.start('custom');
    return engine.step({ x: 0, z, dt: 0 });
  };
  assert.ok(at(-82)); // dist 18 <= 18: arrives exactly on the default radius
  assert.equal(at(-81.9), null); // dist 18.1: just outside
  assert.ok(at(-96, 5)); // dist 4 <= 5 with a custom radius
  assert.equal(at(-94.9, 5), null); // dist 5.1: outside the custom radius
});

test('onBump() ignores gentle taps <= 1.1, drops comfort, breaks the promise at 2 bumps or a hard hit', () => {
  const engine = createFareShift({ storage: mockStorage() });
  const seen = [];
  engine.onEvent((e) => seen.push(e));
  // no active fare: safe no-op
  assert.equal(engine.onBump(5), null);
  engine.start('pond-to-chinese');
  assert.equal(engine.onBump(1.1), null); // exactly at the threshold: ignored
  assert.equal(engine.onBump(0.4), null);
  assert.equal(engine.getActive().comfort, 100);
  assert.equal(engine.getActive().bumps, 0);
  assert.equal(seen.length, 1); // only the 'start' event so far
  const e1 = engine.onBump(1.2); // 1.2 * 4.5 = 5.4 -> penalty 5
  assert.deepEqual(e1, { type: 'bump', comfort: 95, penalty: 5 });
  assert.equal(engine.getActive().bumps, 1);
  assert.equal(engine.getActive().promiseKept, true); // one soft bump keeps the promise
  const e2 = engine.onBump(3); // 3 * 4.5 = 13.5 -> penalty 14; second bump breaks the promise
  assert.deepEqual(e2, { type: 'bump', comfort: 81, penalty: 14 });
  assert.equal(engine.getActive().promiseKept, false);
  assert.deepEqual(
    seen.map((e) => e.type),
    ['start', 'bump', 'bump'],
  );
  // a single hard hit above 4.5 m/s breaks the promise immediately: 5 * 4.5 = 22.5 -> penalty 23
  const engine2 = createFareShift({ storage: mockStorage() });
  engine2.start('pond-to-chinese');
  const hard = engine2.onBump(5);
  assert.deepEqual(hard, { type: 'bump', comfort: 77, penalty: 23 });
  assert.equal(engine2.getActive().bumps, 1);
  assert.equal(engine2.getActive().promiseKept, false);
  // the per-hit penalty caps at 35 and comfort floors at 0
  const engine3 = createFareShift({ storage: mockStorage() });
  engine3.start('pond-to-chinese');
  engine3.onBump(100); // min(35, 450) = 35
  engine3.onBump(100); // 65 -> 30
  engine3.onBump(100); // 30 -> 0 (floored)
  assert.equal(engine3.getActive().comfort, 0);
  engine3.onBump(100);
  assert.equal(engine3.getActive().comfort, 0);
  // non-finite input is ignored
  assert.equal(engine3.onBump(NaN), null);
});

test('bumps reduce stars and tip at arrival: 77 comfort -> 3 stars, small tip, no bonus', () => {
  const engine = createFareShift({ storage: mockStorage() });
  engine.start('pond-to-chinese'); // baseFare 45, bonus 15
  engine.onBump(2); // penalty 9 -> comfort 91, promise kept (1 bump)
  engine.onBump(3); // penalty 14 -> comfort 77, promise broken (2 bumps)
  const result = engine.step({ x: 368.1, z: 176, dt: 1 });
  assert.equal(result.comfort, 77);
  assert.equal(result.stars, 3); // 77 >= 60 but < 78
  assert.equal(result.tip, 7); // 77 >= 65 -> round(45 * 0.15) = round(6.75)
  assert.equal(result.bonus, 0); // promise broken
  assert.equal(result.total, 52); // 45 + 7 + 0
  assert.deepEqual(engine.getRecords(), { totalFares: 1, totalRupees: 52, cleanRides: 0, bestComfort: 77, bestShiftRupees: 52 });
  // a fully trashed ride: 0 comfort -> 1 star, no tip, base fare only
  const engine2 = createFareShift({ routes: [customRoute()], storage: mockStorage() });
  engine2.start('custom');
  for (let i = 0; i < 4; i++) engine2.onBump(100);
  const result2 = engine2.step({ x: 0, z: -100, dt: 1 });
  assert.equal(result2.stars, 1);
  assert.equal(result2.tip, 0);
  assert.equal(result2.bonus, 0);
  assert.equal(result2.total, 50);
});

test('hard braking above 18 km/h for > 0.35 s costs 6 comfort with a 1 s cooldown, easy-brake promise breaks', () => {
  const engine = createFareShift({ routes: [customRoute()], storage: mockStorage() });
  engine.start('custom');
  const brake = () => engine.step({ x: 0, z: 0, speedKmh: 25, braking: true, dt: 0.2 });
  brake(); // timer 0.2: under 0.35 s, no penalty
  assert.equal(engine.getActive().comfort, 100);
  brake(); // timer 0.4 > 0.35: first penalty
  let active = engine.getActive();
  assert.equal(active.comfort, 94);
  assert.equal(active.hardBrakes, 1);
  assert.equal(active.promiseKept, false); // easy-brake promise broken
  brake(); // cooldown 0.8, timer 0.2: no penalty
  brake(); // timer 0.4 > 0.35 but cooldown 0.6: blocked
  assert.equal(engine.getActive().comfort, 94);
  assert.equal(engine.getActive().hardBrakes, 1);
  brake(); // cooldown 0.4
  brake(); // cooldown 0.2
  brake(); // cooldown 0, timer 1.0 > 0.35: second penalty, exactly 1 s after the first
  active = engine.getActive();
  assert.equal(active.comfort, 88);
  assert.equal(active.hardBrakes, 2);
  // releasing the brake resets the build-up timer
  engine.step({ x: 0, z: 0, speedKmh: 25, braking: false, dt: 0.2 });
  engine.step({ x: 0, z: 0, speedKmh: 25, braking: true, dt: 0.2 }); // timer 0.2 again, cooldown still running
  assert.equal(engine.getActive().comfort, 88);
  // braking at or under 18 km/h never accumulates; speeding without braking never does either
  const engine2 = createFareShift({ routes: [customRoute()], storage: mockStorage() });
  engine2.start('custom');
  engine2.step({ x: 0, z: 0, speedKmh: 18, braking: true, dt: 1 });
  engine2.step({ x: 0, z: 0, speedKmh: 30, braking: false, dt: 1 });
  assert.equal(engine2.getActive().comfort, 100);
  assert.equal(engine2.getActive().hardBrakes, 0);
  assert.equal(engine2.getActive().promiseKept, true);
  // on a slow-zone route a hard brake costs comfort but does NOT break the promise
  const slow = customRoute({ promise: { kind: 'slow-zone', label: 'Keep under 30 km/h!', limitKmh: 30, bonusRupees: 10 } });
  const engine3 = createFareShift({ routes: [slow], storage: mockStorage() });
  engine3.start('custom');
  engine3.step({ x: 0, z: 0, speedKmh: 25, braking: true, dt: 0.2 });
  engine3.step({ x: 0, z: 0, speedKmh: 25, braking: true, dt: 0.2 });
  assert.equal(engine3.getActive().comfort, 94);
  assert.equal(engine3.getActive().hardBrakes, 1);
  assert.equal(engine3.getActive().promiseKept, true);
});

test('slow-zone promises break over the limit (default 32); easy-brake promises ignore speed', () => {
  const slow = customRoute({ promise: { kind: 'slow-zone', label: 'Keep under 30 km/h!', limitKmh: 30, bonusRupees: 10 } });
  const engine = createFareShift({ routes: [slow], storage: mockStorage() });
  engine.start('custom');
  engine.step({ x: 0, z: 0, speedKmh: 30, dt: 0.1 }); // exactly at the limit: kept
  assert.equal(engine.getActive().promiseKept, true);
  engine.step({ x: 0, z: 0, speedKmh: 30.1, dt: 0.1 }); // over: broken
  assert.equal(engine.getActive().promiseKept, false);
  // a slow-zone promise without limitKmh falls back to 32 km/h
  const slowDefault = customRoute({ promise: { kind: 'slow-zone', label: 'Easy now!', bonusRupees: 10 } });
  const engine2 = createFareShift({ routes: [slowDefault], storage: mockStorage() });
  engine2.start('custom');
  engine2.step({ x: 0, z: 0, speedKmh: 32, dt: 0.1 });
  assert.equal(engine2.getActive().promiseKept, true);
  engine2.step({ x: 0, z: 0, speedKmh: 33, dt: 0.1 });
  assert.equal(engine2.getActive().promiseKept, false);
  // easy-brake promises never check speed
  const engine3 = createFareShift({ routes: [customRoute()], storage: mockStorage() });
  engine3.start('custom');
  engine3.step({ x: 0, z: 0, speedKmh: 80, dt: 0.1 });
  assert.equal(engine3.getActive().promiseKept, true);
  // breaking the slow-zone promise costs the bonus at arrival but not the tip
  const result = engine.step({ x: 0, z: -100, dt: 0.1 });
  assert.equal(result.promiseKept, false);
  assert.equal(result.bonus, 0);
  assert.equal(result.tip, 18); // comfort 100 -> round(50 * 0.35) = round(17.5)
  assert.equal(result.total, 68); // 50 + 18 + 0
});

test('timeout emits timeout and clears the active fare; arrival on the same sample wins', () => {
  const engine = createFareShift({ routes: [customRoute()], storage: mockStorage() });
  const seen = [];
  engine.onEvent((e) => seen.push(e));
  engine.start('custom'); // timeLimit 60
  assert.equal(engine.step({ x: 0, z: 0, dt: 30 }), null);
  assert.equal(engine.getActive().remaining, 30);
  const event = engine.step({ x: 0, z: 0, dt: 30 }); // elapsed 60 -> remaining 0, still 100 m out
  assert.equal(event.type, 'timeout');
  assert.equal(event.fare.route.id, 'custom');
  assert.equal(event.fare.remaining, 0);
  assert.equal(engine.getActive(), null);
  assert.deepEqual(
    seen.map((e) => e.type),
    ['start', 'timeout'],
  );
  assert.deepEqual(engine.getRecords(), { totalFares: 0, totalRupees: 0, cleanRides: 0, bestComfort: 0, bestShiftRupees: 0 });
  // reaching the drop-off on the final allowed sample completes instead of timing out
  const engine2 = createFareShift({ routes: [customRoute()], storage: mockStorage() });
  const seen2 = [];
  engine2.onEvent((e) => seen2.push(e.type));
  engine2.start('custom');
  const result = engine2.step({ x: 0, z: -100, dt: 60 });
  assert.equal(result.total, 78); // 50 + round(17.5) + 10
  assert.deepEqual(seen2, ['start', 'complete']);
});

test('stop() cancels the active fare cleanly with a stop event; otherwise a safe no-op', () => {
  const engine = createFareShift({ storage: mockStorage() });
  const seen = [];
  engine.onEvent((e) => seen.push(e.type));
  assert.equal(engine.stop(), null); // nothing active: no event
  assert.deepEqual(seen, []);
  engine.start('sri-to-metta');
  const fare = engine.stop();
  assert.equal(fare.route.id, 'sri-to-metta');
  assert.equal(engine.getActive(), null);
  assert.deepEqual(seen, ['start', 'stop']);
  assert.equal(engine.stop(), null); // already stopped: no second event
  assert.deepEqual(seen, ['start', 'stop']);
  assert.equal(engine.step({ x: 0, z: 0, dt: 1 }), null); // steps after stop are no-ops
  assert.equal(engine.onBump(5), null);
});

test('records persist to injected storage and round-trip into a fresh engine; custom storageKey honoured', () => {
  const storage = mockStorage();
  const engine = createFareShift({ storage });
  engine.start('pond-to-chinese');
  engine.step({ x: 368.1, z: 176, dt: 1 }); // clean ride: total 76
  assert.deepEqual(JSON.parse(storage.map.get('bodhgaya.fares.v1')), {
    totalFares: 1,
    totalRupees: 76,
    cleanRides: 1,
    bestComfort: 100,
    bestShiftRupees: 76,
  });
  const fresh = createFareShift({ storage }); // a fresh instance resumes exactly there
  assert.deepEqual(fresh.getRecords(), { totalFares: 1, totalRupees: 76, cleanRides: 1, bestComfort: 100, bestShiftRupees: 76 });
  fresh.start('pond-to-chinese');
  fresh.step({ x: 368.1, z: 176, dt: 1 });
  assert.deepEqual(fresh.getRecords(), { totalFares: 2, totalRupees: 152, cleanRides: 2, bestComfort: 100, bestShiftRupees: 76 });
  // a custom storageKey is honoured
  const storage2 = mockStorage();
  const custom = createFareShift({ storage: storage2, storageKey: 'custom.key' });
  custom.start('pond-to-chinese');
  custom.step({ x: 368.1, z: 176, dt: 1 });
  assert.ok(storage2.map.has('custom.key'));
  assert.ok(!storage2.map.has('bodhgaya.fares.v1'));
  // pre-seeded valid JSON is read back
  const seeded = mockStorage();
  seeded.map.set('bodhgaya.fares.v1', JSON.stringify({ totalFares: 3, totalRupees: 200, cleanRides: 2, bestComfort: 88, bestShiftRupees: 90 }));
  assert.deepEqual(createFareShift({ storage: seeded }).getRecords(), {
    totalFares: 3,
    totalRupees: 200,
    cleanRides: 2,
    bestComfort: 88,
    bestShiftRupees: 90,
  });
});

test('corrupted, garbage and throwing storage degrade safely and clamp records', () => {
  // corrupt JSON reads as empty; the next persist heals it
  const corrupt = mockStorage();
  corrupt.map.set('bodhgaya.fares.v1', '{not json');
  const engine = createFareShift({ storage: corrupt });
  assert.deepEqual(engine.getRecords(), { totalFares: 0, totalRupees: 0, cleanRides: 0, bestComfort: 0, bestShiftRupees: 0 });
  engine.start('pond-to-chinese');
  engine.step({ x: 368.1, z: 176, dt: 1 });
  assert.deepEqual(JSON.parse(corrupt.map.get('bodhgaya.fares.v1')), {
    totalFares: 1,
    totalRupees: 76,
    cleanRides: 1,
    bestComfort: 100,
    bestShiftRupees: 76,
  });
  // non-object JSON reads as zeros
  for (const junk of ['"hello"', 'null', '[1,2]', '42']) {
    const s = mockStorage();
    s.map.set('bodhgaya.fares.v1', junk);
    assert.deepEqual(createFareShift({ storage: s }).getRecords(), { totalFares: 0, totalRupees: 0, cleanRides: 0, bestComfort: 0, bestShiftRupees: 0 });
  }
  // garbage field values are clamped: counts floor to [0, 1e9], bestComfort to [0, 100]
  const garbage = mockStorage();
  garbage.map.set(
    'bodhgaya.fares.v1',
    JSON.stringify({ totalFares: -5, totalRupees: 'abc', cleanRides: 3.7, bestComfort: 500, bestShiftRupees: 1e12 }),
  );
  assert.deepEqual(createFareShift({ storage: garbage }).getRecords(), {
    totalFares: 0,
    totalRupees: 0,
    cleanRides: 3,
    bestComfort: 100,
    bestShiftRupees: 1e9,
  });
  // storage that throws on read and write (private mode) degrades to in-memory without breaking the engine
  const broken = {
    getItem() {
      throw new Error('denied');
    },
    setItem() {
      throw new Error('denied');
    },
  };
  const mem = createFareShift({ storage: broken });
  mem.start('pond-to-chinese');
  const result = mem.step({ x: 368.1, z: 176, dt: 1 });
  assert.equal(result.total, 76);
  assert.equal(mem.getRecords().totalFares, 1); // kept in memory
  // a read-only storage (getItem fine, setItem throws) also degrades gracefully on the first write
  const readOnly = {
    getItem: () => null,
    setItem: () => {
      throw new Error('quota');
    },
  };
  const mem2 = createFareShift({ storage: readOnly });
  mem2.start('pond-to-chinese');
  mem2.step({ x: 368.1, z: 176, dt: 1 });
  assert.equal(mem2.getRecords().totalFares, 1);
});

test('getRecords() returns a clone; resetRecords() zeroes and persists the records', () => {
  const storage = mockStorage();
  const engine = createFareShift({ storage });
  engine.start('pond-to-chinese');
  engine.step({ x: 368.1, z: 176, dt: 1 });
  const clone = engine.getRecords();
  clone.totalFares = 999;
  clone.bestComfort = -1;
  assert.equal(engine.getRecords().totalFares, 1); // internal state untouched
  assert.equal(engine.getRecords().bestComfort, 100);
  const cleared = engine.resetRecords();
  assert.deepEqual(cleared, { totalFares: 0, totalRupees: 0, cleanRides: 0, bestComfort: 0, bestShiftRupees: 0 });
  assert.deepEqual(engine.getRecords(), cleared);
  assert.deepEqual(JSON.parse(storage.map.get('bodhgaya.fares.v1')), cleared); // reset persists
});

test('onEvent fires the full lifecycle; unsubscribe detaches; a throwing listener never breaks the engine', () => {
  const engine = createFareShift({ routes: [customRoute()], storage: mockStorage() });
  const seen = [];
  const off = engine.onEvent((e) => seen.push(e.type));
  engine.start('custom');
  engine.onBump(2);
  engine.step({ x: 0, z: -100, dt: 1 }); // arrival -> complete
  engine.start('custom');
  engine.stop();
  engine.start('custom');
  engine.step({ x: 0, z: 0, dt: 60 }); // timeout
  assert.deepEqual(seen, ['start', 'bump', 'complete', 'start', 'stop', 'start', 'timeout']);
  off();
  engine.start('custom');
  assert.equal(seen.length, 7); // unsubscribed: no more events
  // a throwing listener is isolated; a non-function subscription is a safe no-op
  const engine2 = createFareShift({ routes: [customRoute()], storage: mockStorage() });
  const seen2 = [];
  engine2.onEvent(() => {
    throw new Error('boom');
  });
  engine2.onEvent((e) => seen2.push(e.type));
  engine2.start('custom');
  engine2.step({ x: 0, z: -100, dt: 1 });
  assert.deepEqual(seen2, ['start', 'complete']);
  assert.equal(engine2.onEvent(null)(), undefined);
});

test('invalid routes are dropped at creation; step() with no active fare is a safe no-op', () => {
  const bad = [
    null,
    { id: 42 },
    customRoute({ id: 'no-coords', from: { x: NaN, z: 0 } }),
    customRoute({ id: 'no-fare', baseFare: 0 }),
    customRoute({ id: 'no-limit', timeLimit: -3 }),
    customRoute({ id: 'no-promise', promise: { kind: 'teleport', bonusRupees: 5 } }),
    customRoute({ id: 'no-bonus', promise: { kind: 'easy-brake', label: 'x', bonusRupees: -1 } }),
  ];
  const engine = createFareShift({ routes: [...bad, customRoute({ id: 'good' })], storage: mockStorage() });
  assert.equal(engine.start('good').route.id, 'good');
  assert.equal(engine.start('no-fare'), null); // dropped routes cannot be started
  engine.stop();
  assert.equal(engine.step({ x: 0, z: -100, dt: 1 }), null); // no active fare
  assert.equal(engine.step(), null); // no sample at all
  assert.equal(engine.getActive(), null);
});

// ---- WO-059 (Sprint 1, issue #58): pause-on-G / resume-on-V — the meter freezes instead of silently stopping ----

test('WO-059: pause() freezes an active fare — step() returns null and the timer does not tick', () => {
  const engine = createFareShift({ routes: [customRoute()], storage: mockStorage() });
  const seen = [];
  engine.onEvent((e) => seen.push(e));
  assert.equal(engine.pause(), null); // no active fare: safe no-op, no event
  assert.equal(engine.isPaused(), false);
  assert.deepEqual(seen, []);
  engine.start('custom');
  assert.equal(engine.getActive().paused, false); // a fresh fare starts unpaused
  assert.equal(engine.isPaused(), false);
  const fare = engine.pause();
  assert.ok(fare, 'pause returns the snapshot');
  assert.equal(fare.paused, true);
  assert.equal(fare.route.id, 'custom');
  assert.equal(engine.isPaused(), true);
  assert.equal(engine.getActive().paused, true);
  assert.deepEqual(
    seen.map((e) => e.type),
    ['start', 'pause'],
  );
  assert.equal(seen[1].fare.paused, true);
  // a double pause is a no-op: no second event
  assert.equal(engine.pause(), null);
  assert.deepEqual(
    seen.map((e) => e.type),
    ['start', 'pause'],
  );
  // while paused the meter is frozen: step returns null and elapsed/remaining/comfort do not move
  const before = engine.getActive();
  assert.equal(engine.step({ x: 0, z: -50, dt: 5 }), null);
  assert.equal(engine.step({ x: 0, z: -100, dt: 60 }), null); // even an arrival sample is ignored
  const after = engine.getActive();
  assert.ok(after, 'the fare survives the pause');
  assert.equal(after.elapsed, before.elapsed);
  assert.equal(after.remaining, before.remaining);
  assert.equal(after.comfort, before.comfort);
});

test('WO-059: resume() thaws a paused fare and the meter ticks again; stop()/start() clear the pause', () => {
  const engine = createFareShift({ routes: [customRoute()], storage: mockStorage() });
  const seen = [];
  engine.onEvent((e) => seen.push(e.type));
  assert.equal(engine.resume(), null); // nothing active
  engine.start('custom');
  assert.equal(engine.resume(), null); // active but not paused: no event
  engine.step({ x: 0, z: 0, dt: 2 });
  engine.pause();
  assert.equal(engine.getActive().elapsed, 2);
  const fare = engine.resume();
  assert.ok(fare, 'resume returns the snapshot');
  assert.equal(fare.paused, false);
  assert.equal(engine.isPaused(), false);
  assert.deepEqual(seen, ['start', 'pause', 'resume']);
  // the meter ticks again from exactly where it froze
  engine.step({ x: 0, z: 0, dt: 3 });
  assert.equal(engine.getActive().elapsed, 5);
  // pause -> stop clears the pause: no resume is possible afterwards, and the stop snapshot reads clean
  engine.pause();
  assert.equal(engine.isPaused(), true);
  const stopped = engine.stop();
  assert.equal(stopped.paused, false);
  assert.equal(engine.isPaused(), false);
  assert.equal(engine.resume(), null);
  assert.equal(engine.getActive(), null);
  // pause -> start (a brand-new route) also clears the pause
  engine.start('custom');
  engine.pause();
  engine.start('custom');
  assert.equal(engine.isPaused(), false);
  assert.equal(engine.getActive().paused, false);
  // and a paused fare still completes normally after a resume
  engine.pause();
  engine.resume();
  const result = engine.step({ x: 0, z: -100, dt: 1 });
  assert.equal(result.routeId, 'custom');
  assert.equal(engine.isPaused(), false);
  assert.equal(engine.getActive(), null);
});

// ---- WO-061 (Sprint 1 Wave 2, issue #58): the observable boarding beat, the passenger state and honest
// ---- low-speed contact scoring (onBump() itself is untouched — the tests above pin its thresholds) ----

test('WO-061: start(routeId, { withBoarding: true }) opens in boarding, fires boarding, then step() seats the passenger', () => {
  const engine = createFareShift({ routes: [customRoute()], storage: mockStorage() });
  const seen = [];
  engine.onEvent((e) => seen.push(e));
  const fare = engine.start('custom', { withBoarding: true });
  assert.equal(fare.state, 'boarding');
  assert.equal(fare.boardingRemaining, 1.4);
  assert.equal(engine.getPassengerState(), 'boarding');
  assert.deepEqual(
    seen.map((e) => e.type),
    ['start', 'boarding'],
  );
  assert.equal(seen[1].fare.state, 'boarding');
  // the meter is frozen at the pickup while boarding: elapsed/remaining do not tick
  assert.equal(engine.step({ x: 0, z: 0, dt: 1.0 }), null);
  let active = engine.getActive();
  assert.equal(active.state, 'boarding');
  assert.equal(active.elapsed, 0);
  assert.equal(active.remaining, 60);
  approx(active.boardingRemaining, 0.4);
  assert.equal(engine.getPassengerState(), 'boarding');
  // the timer lands inside step(): the passenger is seated and 'boarded' fires exactly once
  assert.equal(engine.step({ x: 0, z: 0, dt: 0.5 }), null);
  active = engine.getActive();
  assert.equal(active.state, 'to-dropoff');
  assert.equal(active.boardingRemaining, 0);
  assert.equal(engine.getPassengerState(), 'seated');
  assert.deepEqual(
    seen.map((e) => e.type),
    ['start', 'boarding', 'boarded'],
  );
  assert.equal(seen[2].fare.state, 'to-dropoff');
  // the meter ticks again from zero once seated, and the ride completes with the unchanged result shape
  engine.step({ x: 0, z: 0, dt: 1 });
  assert.equal(engine.getActive().elapsed, 1);
  const result = engine.step({ x: 0, z: -100, dt: 1 });
  assert.equal(result.routeId, 'custom');
  assert.equal(result.total, 78); // 50 + round(17.5) + 10, exactly as without boarding
  assert.equal(engine.getPassengerState(), 'none');
  assert.deepEqual(
    seen.map((e) => e.type),
    ['start', 'boarding', 'boarded', 'complete'],
  );
});

test('WO-061: a plain start() keeps the old behaviour — straight to-dropoff, seated, no boarding events', () => {
  const engine = createFareShift({ routes: [customRoute()], storage: mockStorage() });
  const seen = [];
  engine.onEvent((e) => seen.push(e.type));
  const fare = engine.start('custom');
  assert.equal(fare.state, 'to-dropoff');
  assert.equal(fare.boardingRemaining, 0);
  assert.equal(engine.getPassengerState(), 'seated');
  assert.deepEqual(seen, ['start']);
  engine.stop();
  assert.equal(engine.getPassengerState(), 'none');
});

test('WO-061: a G pause freezes the boarding timer too; resume lets it land', () => {
  const engine = createFareShift({ routes: [customRoute()], storage: mockStorage() });
  engine.start('custom', { withBoarding: true });
  engine.pause();
  assert.equal(engine.step({ x: 0, z: 0, dt: 5 }), null); // paused: nothing moves, boarding included
  assert.equal(engine.getActive().state, 'boarding');
  approx(engine.getActive().boardingRemaining, 1.4);
  engine.resume();
  engine.step({ x: 0, z: 0, dt: 1.5 });
  assert.equal(engine.getActive().state, 'to-dropoff');
  assert.equal(engine.getPassengerState(), 'seated');
});

test('WO-061: onContact() costs comfort through a 1.1 s cooldown; onBump() thresholds are untouched', () => {
  const engine = createFareShift({ routes: [customRoute()], storage: mockStorage() });
  const seen = [];
  engine.onEvent((e) => seen.push(e));
  // no active fare: safe no-op
  assert.equal(engine.onContact({ reason: 'traffic', penalty: 5 }), null);
  engine.start('custom');
  // a low-speed scrape that onBump() ignores still costs real comfort through onContact()
  assert.equal(engine.onBump(0.5), null); // gentle tap: ignored, as pinned above
  const e1 = engine.onContact({ reason: 'traffic', penalty: 5 });
  assert.deepEqual(e1, { type: 'contact', reason: 'traffic', comfort: 95, penalty: 5 });
  assert.equal(engine.getActive().contacts, 1);
  // the cooldown: a car leaning on the rickshaw cannot drain 100 -> 0 in a second
  assert.equal(engine.onContact({ reason: 'traffic', penalty: 5 }), null);
  assert.equal(engine.getActive().comfort, 95);
  // the cooldown ticks down with step() dt and then contact costs again
  engine.step({ x: 0, z: 0, dt: 0.6 });
  assert.equal(engine.onContact({ reason: 'traffic', penalty: 5 }), null); // 0.5 s left
  engine.step({ x: 0, z: 0, dt: 0.6 });
  const e2 = engine.onContact({ reason: 'offroad', penalty: 2 });
  assert.deepEqual(e2, { type: 'contact', reason: 'offroad', comfort: 93, penalty: 2 });
  assert.deepEqual(
    seen.map((e) => e.type),
    ['start', 'contact', 'contact'],
  );
  // the default penalty is 4 and garbage input degrades safely; comfort floors at 0
  const engine2 = createFareShift({ routes: [customRoute()], storage: mockStorage() });
  engine2.start('custom');
  assert.equal(engine2.onContact({}).penalty, 4);
  engine2.step({ x: 0, z: 0, dt: 1.2 });
  assert.equal(engine2.onContact({ penalty: NaN }).penalty, 4);
  engine2.step({ x: 0, z: 0, dt: 1.2 });
  engine2.onContact({ penalty: 1000 });
  assert.equal(engine2.getActive().comfort, 0);
  // contact never breaks the promise or the clean-ride record — that is onBump()'s business
  assert.equal(engine2.getActive().promiseKept, true);
  assert.equal(engine2.getActive().bumps, 0);
});
