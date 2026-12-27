// WO-036 (Tier 3B Wave 1): unit tests for the pure traffic-bump resolver and its sim.js coordinate
// conversion. No imports of sim.js, no DOM, no three:
//   node --test js/extras/bodhgaya/traffic-bump.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { carToScene, resolveTrafficBump } from './traffic-bump.js';

const approx = (actual, expected, eps = 1e-9) =>
  assert.ok(Math.abs(actual - expected) < eps, `expected ${actual} to be within ${eps} of ${expected}`);

// Build a sim.js-shaped vehicle (x = east, y = north, an = heading atan2 in the east/north plane, front
// axle at x/y, rear axle at rx/ry — wb = 0.58 L and symmetric overhangs exactly as sim.js add() builds
// them) from scene coords (x = east, z = -north, unit forward (fx, fz) in (x, z)).
function simCar({ x, z, fx = 1, fz = 0, L = 4, W = 1.8, speed = 0 }) {
  const an = Math.atan2(-fz, fx), // scene forward (fx, fz) -> sim (east, north) forward (fx, -fz)
    cx = x,
    cy = -z,
    wb = L * 0.58,
    hx = Math.cos(an),
    hy = Math.sin(an);
  return {
    x: cx + (hx * wb) / 2, // front axle
    y: cy + (hy * wb) / 2,
    rx: cx - (hx * wb) / 2, // rear axle
    ry: cy - (hy * wb) / 2,
    an,
    L,
    W,
    v: speed,
    nose: (L - wb) / 2,
    wb,
  };
}

test('carToScene maps sim (east, north) to scene (x, z = -north) with the verified heading convention', () => {
  // raw sim fixture: front axle (100, 40), rear axle (98, 40) -> body centre (99, 40) in (east, north)
  const v = { x: 100, y: 40, rx: 98, ry: 40, an: 0, L: 4, W: 1.8, v: 0 };
  const c = carToScene(v);
  approx(c.x, 99); // scene x = east
  approx(c.z, -40); // scene z = -north
  approx(c.fx, 1); // an = 0 -> sim forward (1, 0) = east -> scene forward +x
  approx(c.fz, 0);
  approx(c.L, 4);
  approx(c.W, 1.8);
  approx(c.speed, 0);
  assert.equal(c.car, v);

  // an = -PI/2 -> sim forward (cos, sin) = (0, -1) = south -> scene forward (0, +1) = +z
  const south = carToScene({ x: 0, y: 0, rx: 0, ry: 0, an: -Math.PI / 2, L: 4, W: 1.8, v: 0 });
  approx(south.fx, 0);
  approx(south.fz, 1);

  // fixtures missing rear-axle/heading fields fall back to the front axle and zero heading
  const bare = carToScene({ x: 5, y: 6, L: 4 });
  approx(bare.x, 5);
  approx(bare.z, -6);
  approx(bare.fx, 1);
  approx(bare.fz, 0);
});

test('carToScene round-trips scene fixtures built in sim shape', () => {
  for (const f of [
    { x: 10, z: -5, fx: 1, fz: 0 },
    { x: -3, z: 7, fx: 0, fz: 1 },
    { x: 0, z: 0, fx: -1, fz: 0 },
    { x: 4, z: 2, fx: Math.SQRT1_2, fz: Math.SQRT1_2 },
  ]) {
    const c = carToScene(simCar(f));
    approx(c.x, f.x);
    approx(c.z, f.z);
    approx(c.fx, f.fx);
    approx(c.fz, f.fz);
  }
});

test('returns null for empty cars, far cars, and near-but-clear cars', () => {
  const player = { x: 0, z: 0 };
  assert.equal(resolveTrafficBump(player, []), null);
  assert.equal(resolveTrafficBump(player, null), null);
  assert.equal(resolveTrafficBump(player, [simCar({ x: 50, z: 0 })]), null); // 50 m away
  assert.equal(resolveTrafficBump(player, [simCar({ x: 0, z: 8 })]), null); // 8 m away, clear of the 1.35 m player
  assert.equal(resolveTrafficBump(player, [null, simCar({ x: 60, z: 60 })]), null); // null entries skipped
});

test('detects a head-on overlap: normal points from the car toward the player', () => {
  const car = simCar({ x: 0, z: 0, fx: 1, fz: 0 }); // facing +x, body centre at the origin
  const hit = resolveTrafficBump({ x: 2.6, z: 0, r: 1.35 }, [car]);
  assert.ok(hit && hit.hit);
  assert.equal(hit.car, car);
  approx(hit.nx, 1);
  approx(hit.nz, 0);
  approx(hit.depth, 0.75); // nose at x = 2, player surface reaches 2.6 - 1.35 = 1.25 -> overlap 0.75
  approx(hit.pushX, 0.75);
  approx(hit.pushZ, 0);
});

test('detects a side-swipe: normal is lateral', () => {
  const car = simCar({ x: 0, z: 0, fx: 1, fz: 0 });
  const hit = resolveTrafficBump({ x: 0, z: 1.5, r: 1.35 }, [car]);
  assert.ok(hit);
  approx(hit.nx, 0);
  approx(hit.nz, 1);
  approx(hit.depth, 0.75); // side at z = 0.9, player surface at 1.5 - 1.35 = 0.15 -> overlap 0.75
});

test('the car heading rotates the collision box', () => {
  // same player point (0, 3): a car facing +z reaches it nose-first, a car facing +x passes it by
  const facingZ = simCar({ x: 0, z: 0, fx: 0, fz: 1 });
  const hit = resolveTrafficBump({ x: 0, z: 3, r: 1.35 }, [facingZ]);
  assert.ok(hit);
  approx(hit.nx, 0);
  approx(hit.nz, 1);
  approx(hit.depth, 0.35); // nose at z = 2, player surface at 3 - 1.35 = 1.65 -> overlap 0.35
  const facingX = simCar({ x: 0, z: 0, fx: 1, fz: 0 });
  assert.equal(resolveTrafficBump({ x: 0, z: 3, r: 1.35 }, [facingX]), null);
});

test('normalSpeed is the closing speed along the normal: positive approaching, 0 moving away', () => {
  const parked = simCar({ x: 0, z: 0, fx: 1, fz: 0, speed: 0 });
  // player driving at the parked car head-on (car ahead on +x, normal +x)
  approx(resolveTrafficBump({ x: 2.6, z: 0, vx: -8, vz: 0 }, [parked]).normalSpeed, 8);
  // same overlap, player driving away
  approx(resolveTrafficBump({ x: 2.6, z: 0, vx: 8, vz: 0 }, [parked]).normalSpeed, 0);
  // tangential sliding contributes nothing
  approx(resolveTrafficBump({ x: 2.6, z: 0, vz: 5 }, [parked]).normalSpeed, 0);
  // car driving toward a stationary player
  const moving = simCar({ x: 0, z: 0, fx: 1, fz: 0, speed: 6 });
  approx(resolveTrafficBump({ x: 2.6, z: 0 }, [moving]).normalSpeed, 6);
  // car facing away and driving away -> 0
  const receding = simCar({ x: 0, z: 0, fx: -1, fz: 0, speed: 6 });
  approx(resolveTrafficBump({ x: 2.6, z: 0 }, [receding]).normalSpeed, 0);
});

test('pushX/pushZ move the player cleanly out of the overlap', () => {
  const car = simCar({ x: 0, z: 0, fx: 1, fz: 0 });
  for (const p of [
    { x: 2.6, z: 0 }, // head-on
    { x: 0, z: 1.5 }, // side-swipe
    { x: 0.5, z: 0.2 }, // player centre inside the box
    { x: -1.5, z: -0.5 }, // rear half, inside the box
  ]) {
    const player = { ...p, r: 1.35 };
    const hit = resolveTrafficBump(player, [car]);
    assert.ok(hit, `expected a hit at ${JSON.stringify(p)}`);
    approx(Math.hypot(hit.pushX, hit.pushZ), hit.depth); // push magnitude == depth
    const moved = { ...player, x: player.x + hit.pushX, z: player.z + hit.pushZ };
    const again = resolveTrafficBump(moved, [car]);
    assert.ok(!again || again.depth < 1e-9, `push did not clear the overlap at ${JSON.stringify(p)}`);
  }
});

test('picks the deepest overlap, then the closest car on ties', () => {
  // scene-shaped fixtures (carToScene output shape): centre (x, z), unit forward (fx, fz)
  const player = { x: 0, z: 0, r: 1.35 };
  const near = { x: 3, z: 0, fx: 1, fz: 0, L: 4, W: 1.8, speed: 0 }; // depth 0.35, centre 3 m away
  const deep = { x: 0, z: 3.5, fx: 0, fz: 1, L: 6, W: 1.8, speed: 0 }; // depth 0.85, centre 3.5 m away
  const deepest = resolveTrafficBump(player, [near, deep]);
  assert.equal(deepest.car, deep); // deeper wins even though it is farther

  const far = { x: 0, z: 4, fx: 0, fz: 1, L: 6, W: 1.8, speed: 0 }; // depth 0.35, centre 4 m away
  const closest = resolveTrafficBump(player, [far, near]); // equal depth 0.35 -> closer centre wins
  assert.equal(closest.car, near);
});

test('circle approximation mode uses cr = max(1.0, L * 0.42) + player.r', () => {
  const car = simCar({ x: 0, z: 0, fx: 1, fz: 0, L: 4 }); // cr = 1.68, rr = 1.68 + 1.35 = 3.03
  const hit = resolveTrafficBump({ x: 2.5, z: 0, r: 1.35 }, [car], { shape: 'circle' });
  assert.ok(hit);
  approx(hit.nx, 1);
  approx(hit.nz, 0);
  approx(hit.depth, 0.53); // 3.03 - 2.5
  assert.equal(resolveTrafficBump({ x: 3.5, z: 0, r: 1.35 }, [car], { shape: 'circle' }), null); // 3.5 > 3.03
  // the 1.0 m floor: a tiny car still gets cr = 1.0
  const tiny = simCar({ x: 0, z: 0, L: 2 });
  const tinyHit = resolveTrafficBump({ x: 2.0, z: 0, r: 1.35 }, [tiny], { shape: 'circle' });
  assert.ok(tinyHit);
  approx(tinyHit.depth, 0.35); // (1.0 + 1.35) - 2.0
});

test('accepts raw sim vehicles and carToScene outputs interchangeably', () => {
  const raw = simCar({ x: 1, z: -2, fx: Math.SQRT1_2, fz: Math.SQRT1_2, speed: 3 });
  const scene = carToScene(raw);
  const player = { x: 2.2, z: -0.8, vx: -1, vz: 2, r: 1.35 };
  const a = resolveTrafficBump(player, [raw]);
  const b = resolveTrafficBump(player, [scene]);
  assert.ok(a && b);
  approx(a.nx, b.nx, 1e-12);
  approx(a.nz, b.nz, 1e-12);
  approx(a.depth, b.depth, 1e-12);
  approx(a.normalSpeed, b.normalSpeed, 1e-12);
});
