// WO-019 (Tier 2B, issue #16): tests for the street-mode helpers — the pure spring-damper curve, the mode
// toggle/escape state machine, the walk velocity and spawn clamps, and the REAL Rapier chassis suspension of
// stepChassis() settling at a stable equilibrium height against the @dimforge/rapier3d-compat WASM from
// node_modules (the same build the browser loads vendored through the import map). WO-027 (playtest bug-fix
// blitz) added the isStreetKey key test, the safeStreetSpawn hero-monument keep-out nudges and the
// clampOutOfWater pond bank clamp. WO-032 (Tier 3A wave 1) added the computeEnginePitch purr curve, the
// headingDegreesFromYaw compass conversion and the getTelemetry/triggerHorn HUD snapshot tests. WO-049
// (Tier 4D) added the pickSafeExit step-out tests (driver side first on open street, left-side fallback
// when the right side is blocked by a Rapier box collider or a pond, always outside the rickshaw
// footprint), the mergeWalkInput / mergeDriveInput keyboard+touch merge tests and the setMobileInput /
// leave() touch-feed tests. WO-059 (Sprint 1, issue #58) added the safeDriveSpawn corridor/courtyard/pond
// rejection tests (road-mouth nudge facing west, pond-bank push-out, walk-only ghat yaw stripped), the
// isCorridorOrSacred flag tests, the Muchalinda north-bank ghat nudge + yawOverride test, the isRaining /
// dustColorForWeather rain-spray tint tests and the softened-grip stepChassis opt test. WO-074 added the
// dustColorForSurface per-emit-point tint tests (heavy/light rain spray first, the Falgu sandbar x-range
// winning over the surface label, missing/garbage args). Run with:
//   node --test js/extras/bodhgaya/street-mode.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ensureRapier, createPhysicsWorld } from './physics.js';
import {
  suspensionForce,
  createStreetState,
  walkVelocity,
  mergeWalkInput,
  mergeDriveInput,
  rotateBy,
  isStreetKey,
  clampWalkSpawn,
  safeStreetSpawn,
  clampOutOfWater,
  pickSafeExit,
  computeEnginePitch,
  headingDegreesFromYaw,
  getTelemetry,
  triggerHorn,
  setMobileInput,
  getMobileInput,
  leave,
  stepChassis,
  CHASSIS,
  safeDriveSpawn,
  isCorridorOrSacred,
  isRaining,
  dustColorForWeather,
  dustColorForSurface,
  passengerPaletteFor,
  isOffRoad,
} from './street-mode.js';

const R = await ensureRapier('@dimforge/rapier3d-compat');

// One 60 Hz step. Rapier only shows newly created colliders to ray casts after the next world.step(), so tests
// tick once after creating a world or syncing in new carpet boxes (the same gotcha as physics.test.mjs).
const tick = (pw) => pw.step(1 / 60);

// ---- suspensionForce: the pure spring-damper curve ----

test('suspensionForce is zero when the spring is extended (compression <= 0)', () => {
  assert.equal(suspensionForce(0, 0), 0);
  assert.equal(suspensionForce(-0.5, 0), 0);
  assert.equal(suspensionForce(-0.5, 3), 0); // extended and rebounding: the clamp holds
  // extended but compressing fast: the damper term still fires (max(0, -56 + 65) = 9) — that is what
  // cushions a landing; the spring term alone can never pull the chassis down, thanks to the clamp
  assert.equal(suspensionForce(-2, -10), 9);
});

test('suspensionForce pushes up positive when compressed', () => {
  assert.equal(suspensionForce(0.5, 0), 0.5 * 28); // the pure spring at zero velocity
  assert.ok(suspensionForce(0.2, 0) > 0);
  assert.ok(suspensionForce(1, 0) > suspensionForce(0.5, 0)); // more compression, more force
});

test('suspensionForce damps fast compression and rebound, and never goes negative', () => {
  const still = suspensionForce(0.4, 0);
  // compressing fast (the spring length shrinking: negative compressionVel) raises the force...
  assert.ok(suspensionForce(0.4, -2) > still);
  // ...and rebounding fast (positive compressionVel) bleeds it — the damper acts either way
  assert.ok(suspensionForce(0.4, 2) < still);
  assert.ok(suspensionForce(0.4, 2) >= 0);
  assert.equal(suspensionForce(0.1, 100), 0); // the max(0, ...) clamp
  // custom k/c are honoured
  assert.equal(suspensionForce(0.5, 0, { k: 10, c: 1 }), 5);
  assert.equal(suspensionForce(0.5, 1, { k: 10, c: 1 }), 4);
});

// ---- createStreetState: the mode toggle / escape state machine ----

test('createStreetState walks off -> walk -> drive -> off and notifies listeners on real changes only', () => {
  const s = createStreetState(),
    seen = [];
  s.onModeChange.push((m) => seen.push(m));
  assert.equal(s.getMode(), 'off');
  assert.equal(s.set('walk'), 'walk');
  assert.equal(s.getMode(), 'walk');
  assert.equal(s.set('drive'), 'drive'); // straight over, no stop in between
  assert.equal(s.set('off'), 'off');
  assert.deepEqual(seen, ['walk', 'drive', 'off']);
  assert.equal(s.set('off'), 'off'); // a repeat is a no-op: no extra notification
  assert.equal(s.set('walk'), 'walk');
  assert.equal(s.set('walk'), 'walk');
  assert.deepEqual(seen, ['walk', 'drive', 'off', 'walk']);
  assert.throws(() => s.set('fly'), /unknown mode/);
});

test('createStreetState toggle() is the G/V key behaviour and leave() is Esc', () => {
  const s = createStreetState();
  assert.equal(s.toggle('walk'), 'walk'); // G from the map
  assert.equal(s.toggle('walk'), 'off'); // G again exits
  assert.equal(s.toggle('drive'), 'drive'); // V from the map
  assert.equal(s.toggle('walk'), 'walk'); // G switches straight over
  assert.equal(s.toggle('drive'), 'drive'); // V switches back
  s.bob = 1;
  s.horn = 1;
  s.speed = 4;
  assert.equal(s.leave(), 'off'); // Esc
  assert.equal(s.bob, 0); // leaving resets the ride
  assert.equal(s.horn, 0);
  assert.equal(s.speed, 0);
  assert.equal(s.leave(), 'off'); // Esc on the map is a no-op
  assert.equal(s.toggle('off'), 'off');
});

// ---- walkVelocity: the keyed move, speed-clamped ----

test('walkVelocity moves along the camera axes at the walk and sprint speeds', () => {
  assert.deepEqual(walkVelocity({ f: 0, r: 0 }, 0), { x: 0, z: 0 });
  const fwd = walkVelocity({ f: 1, r: 0 }, 0);
  assert.ok(Math.abs(fwd.x) < 1e-9 && Math.abs(fwd.z + 5) < 1e-9, `yaw 0 forward is -z: ${JSON.stringify(fwd)}`);
  const right = walkVelocity({ f: 0, r: 1 }, 0);
  assert.ok(Math.abs(right.x - 5) < 1e-9 && Math.abs(right.z) < 1e-9, `yaw 0 right is +x: ${JSON.stringify(right)}`);
  const sprint = walkVelocity({ f: 1, r: 0 }, 0, { sprinting: true });
  assert.ok(Math.abs(Math.hypot(sprint.x, sprint.z) - 9.5) < 1e-9, 'Shift sprints at 9.5 m/s');
  const turned = walkVelocity({ f: 1, r: 0 }, Math.PI / 2);
  assert.ok(Math.abs(turned.x + 5) < 1e-9 && Math.abs(turned.z) < 1e-9, 'yaw PI/2 turns forward onto -x');
});

test('walkVelocity clamps diagonals to the straight-line speed', () => {
  for (const [f, r] of [
    [1, 1],
    [1, -1],
    [-1, 1],
    [2, 2],
  ]) {
    const v = walkVelocity({ f, r }, 0.7);
    assert.ok(Math.hypot(v.x, v.z) <= 5 + 1e-9, `diagonal ${f},${r} clamped to 5 m/s, got ${Math.hypot(v.x, v.z)}`);
  }
  const half = walkVelocity({ f: 0.5, r: 0 }, 0); // analog input keeps its magnitude
  assert.ok(Math.abs(Math.hypot(half.x, half.z) - 2.5) < 1e-9);
});

// ---- rotateBy: the pure quaternion rotation the chassis rays and camera share ----

test('rotateBy turns local axes by a yaw quaternion', () => {
  const yaw = 0.6,
    q = { x: 0, y: Math.sin(yaw / 2), z: 0, w: Math.cos(yaw / 2) };
  const f = rotateBy(q, 0, 0, -1); // local forward (-Z) -> (-sin yaw, 0, -cos yaw)
  assert.ok(Math.abs(f.x + Math.sin(yaw)) < 1e-9 && Math.abs(f.z + Math.cos(yaw)) < 1e-9 && Math.abs(f.y) < 1e-9);
  const r = rotateBy(q, 1, 0, 0); // local right (+X) -> (cos yaw, 0, -sin yaw)
  assert.ok(Math.abs(r.x - Math.cos(yaw)) < 1e-9 && Math.abs(r.z + Math.sin(yaw)) < 1e-9 && Math.abs(r.y) < 1e-9);
});

// ---- clampWalkSpawn: the walk capsule clamp, against the real WASM world ----

test('clampWalkSpawn stands the capsule on open street, on a raised slab, and pushes it out of a building', () => {
  const pw = createPhysicsWorld(R, { radius: 100 });
  tick(pw); // the ground plane joins the query pipeline on the first step
  // open street: the spawn stays put, on the ground (y = 0)
  assert.deepEqual(clampWalkSpawn(pw, 0, 0), { x: 0, y: 0, z: 0 });
  // a low slab (top at 0.8 m): open but raised, so the capsule stands on it
  pw.registerBoxes('s', [{ key: 's:0', x: 30, z: 0, halfL: 2, halfW: 2, halfH: 0.4, yaw: 0 }]);
  pw.syncCarpet(30, 0);
  tick(pw);
  const slab = clampWalkSpawn(pw, 30, 0);
  assert.ok(Math.abs(slab.x - 30) < 1e-9 && Math.abs(slab.z) < 1e-9 && Math.abs(slab.y - 0.8) < 1e-3, `on the slab: ${JSON.stringify(slab)}`);
  // a building box spanning x 7.5..12.5, z -2.5..2.5, y 0..6: the spawn inside it is pushed cleanly out
  pw.registerBoxes('a', [{ key: 'a:0', x: 10, z: 0, halfL: 2.5, halfW: 2.5, halfH: 3, yaw: 0 }]);
  pw.syncCarpet(10, 0);
  tick(pw);
  const inside = clampWalkSpawn(pw, 10, 0);
  assert.ok(Math.hypot(inside.x - 10, inside.z) > 0.5, `moved out of the footprint: ${JSON.stringify(inside)}`);
  assert.ok(Math.abs(inside.y) < 1e-3, `back on the street: y=${inside.y}`);
  const probe = pw.raycastDown(inside.x, 1.0, inside.z, 60);
  assert.ok(probe && probe.toi > 0.02, 'the pushed-out spot is clear of solids');
  pw.dispose();
});

// ---- stepChassis: the real Rapier suspension and drive forces ----

// A chassis built exactly the way enterDrive() builds it (WO-059: spawned at suspension rest height), on a
// flat world with no carpet boxes.
const chassis = (pw, y = CHASSIS.rest) => {
  const body = pw.world.createRigidBody(
    R.RigidBodyDesc.dynamic().setTranslation(0, y, 0).setLinearDamping(0.4).setAngularDamping(2.2),
  );
  pw.world.createCollider(
    R.ColliderDesc.cuboid(CHASSIS.hx, CHASSIS.hy, CHASSIS.hz)
      .setDensity(CHASSIS.density)
      .setFriction(0.6)
      .setRestitution(0.1),
    body,
  );
  return body;
};

// One drive tick in the mandated order: syncCarpet -> step -> raycastDown (inside stepChassis).
const drive = (pw, body, rig, input, dt = 1 / 60) => {
  const t = body.translation();
  pw.syncCarpet(t.x, t.z);
  pw.step(dt);
  return stepChassis(pw, body, rig, input, dt);
};

test('stepChassis suspension settles at a stable equilibrium height after 120 steps', () => {
  const pw = createPhysicsWorld(R, { radius: 100 });
  tick(pw);
  const body = chassis(pw),
    rig = { susp: [] };
  for (let i = 0; i < 120; i++) drive(pw, body, rig, { throttle: 0, steer: 0 });
  const y = body.translation().y;
  assert.ok(y > 0.3 && y < 1.8, `equilibrium height y=${y} inside (0.3, 1.8)`);
  // the spring-damper balance is mass-independent: 4 corners x k x compression = g, so the centre settles at
  // rest - g / (4k) = 0.95 - 9.81 / 112 = 0.862 m
  assert.ok(Math.abs(y - (0.95 - 9.81 / 112)) < 0.06, `equilibrium y=${y} near the predicted 0.862 m`);
  // stable: thirty more steps barely move it, and all four corners carry the chassis
  const before = body.translation().y;
  let res = null;
  for (let i = 0; i < 30; i++) res = drive(pw, body, rig, { throttle: 0, steer: 0 });
  assert.ok(Math.abs(body.translation().y - before) < 0.02, 'the equilibrium holds');
  assert.equal(res.grounded, 4, 'all four suspension corners push at rest');
  pw.dispose();
});

test('stepChassis throttle drives forward and velocity-scaled steering turns the chassis', () => {
  const pw = createPhysicsWorld(R, { radius: 100 });
  tick(pw);
  const body = chassis(pw),
    rig = { susp: [] };
  for (let i = 0; i < 90; i++) drive(pw, body, rig, { throttle: 0, steer: 0 }); // settle first
  // throttle: 60 steps of full gas reaches a real forward speed along local -Z (world -z at yaw 0)
  let res = null;
  for (let i = 0; i < 60; i++) res = drive(pw, body, rig, { throttle: 1, steer: 0 });
  assert.ok(res.speed > 2, `throttle reaches ${res.speed.toFixed(2)} m/s forward`);
  const v = body.linvel();
  assert.ok(v.z < -2 && Math.abs(v.x) < 1.5, `velocity is along -z with little slide: ${JSON.stringify(v)}`);
  // steering at speed: +steer turns left, so the forward vector tilts towards -x
  for (let i = 0; i < 45; i++) res = drive(pw, body, rig, { throttle: 1, steer: 1 });
  const f = rotateBy(body.rotation(), 0, 0, -1);
  assert.ok(f.x < -0.05, `steering left turned the nose towards -x: fwd=${JSON.stringify(f)}`);
  // no turning on the spot: at a standstill the yaw rate target is zero
  const still = chassis(pw, 0.9);
  const rig2 = { susp: [] };
  for (let i = 0; i < 30; i++) drive(pw, still, rig2, { throttle: 0, steer: 1 });
  assert.ok(Math.abs(still.angvel().y) < 0.05, `no yaw on the spot: ${still.angvel().y}`);
  pw.dispose();
});

// ---- isStreetKey: the WO-027 showstopper — the old regex matched the literal string "wasd" ----

test('isStreetKey accepts the single movement and horn keys and rejects lookalikes', () => {
  for (const k of ['w', 'a', 's', 'd', 'arrowup', 'arrowdown', 'arrowleft', 'arrowright', 'shift', 'h', 'b', ' '])
    assert.ok(isStreetKey(k), `'${k}' is a street key`);
  for (const k of ['wasd', 'f', 'escape', 'arrow', 'W', '', 'hh', 'shiftx'])
    assert.ok(!isStreetKey(k), `'${k}' is not a street key`);
});

// ---- safeStreetSpawn: the WO-027 keep-out discs for hand-made landmarks with no building colliders ----

test('safeStreetSpawn nudges the hero-monument centres out to open street, clear of every disc', () => {
  const pw = createPhysicsWorld(R, { radius: 100 });
  tick(pw); // the ground plane joins the query pipeline on the first step
  // each monument centre (Scene Points: x = east, z = -north) is nudged to its open street target, on the ground
  const temple = safeStreetSpawn(787.8, 232.6, pw); // Mahabodhi Temple raised terrace
  assert.ok(
    Math.abs(temple.x - 868) < 1e-9 && Math.abs(temple.z - 232.6) < 1e-9 && Math.abs(temple.y) < 1e-3,
    `Mahabodhi nudged east: ${JSON.stringify(temple)}`,
  );
  const buddha = safeStreetSpawn(-191.4, 823.6, pw); // Great Buddha Statue circular plaza
  assert.ok(
    Math.abs(buddha.x + 160) < 1e-9 && Math.abs(buddha.z - 823.6) < 1e-9 && Math.abs(buddha.y) < 1e-3,
    `Great Buddha nudged east: ${JSON.stringify(buddha)}`,
  );
  const pond = safeStreetSpawn(786.5, 370.9, pw); // Muchalinda Sarovar surveyed water (WO-043/WO-059)
  assert.ok(
    Math.abs(pond.x - 786.5) < 1e-9 && Math.abs(pond.z - 326.5) < 1e-9 && Math.abs(pond.y) < 1e-3,
    `Lotus Pond nudged to the north-bank ghat: ${JSON.stringify(pond)}`,
  );
  assert.equal(pond.yawOverride, Math.PI, 'WO-059: the ghat nudge faces south over the water to the Naga Buddha');
  // every nudged point sits cleanly outside all three keep-out discs
  const discs = [
    [787.8, 232.6, 74],
    [-191.4, 823.6, 28],
    [786.5, 370.9, 44],
  ];
  for (const s of [temple, buddha, pond])
    for (const [cx, cz, r] of discs)
      assert.ok(Math.hypot(s.x - cx, s.z - cz) >= r, `spawn ${JSON.stringify(s)} outside disc ${cx},${cz} r${r}`);
  // open street far from every monument is left exactly where it is
  assert.deepEqual(safeStreetSpawn(0, 0, pw), { x: 0, y: 0, z: 0 });
  pw.dispose();
});

// ---- clampOutOfWater: the WO-027 pond bank clamp (Muchalinda Lotus Pond) ----

test('clampOutOfWater pushes a point inside the Muchalinda Lotus Pond out to the dry bank', () => {
  const ponds = [[786.5, -370.9, 44, 48]]; // CITY.ponds: [east, north, halfW, halfH] in map coords; scene z = -north (WO-043: the surveyed Muchalinda Sarovar water polygon)
  // the pond centre in scene coords (786.5, 370.9): pushed out along the shallowest axis to a bank edge
  const c = clampOutOfWater(786.5, 370.9, ponds);
  assert.ok(c.wet, 'the centre reads as wet');
  assert.ok(
    Math.abs(c.x - 786.5) >= 45.5 || Math.abs(c.z - 370.9) >= 49.5,
    `pushed out to a dry edge: ${JSON.stringify(c)}`,
  );
  assert.ok(!clampOutOfWater(c.x, c.z, ponds).wet, 'the pushed-out point is dry when re-checked');
  // near the east bank: pushed out east, outward normal +x (halfW + 1.5 m margin = 45.5)
  assert.deepEqual(clampOutOfWater(826.5, 370.9, ponds), { x: 832, z: 370.9, wet: true, nx: 1, nz: 0 });
  // near the west bank: pushed out west, outward normal -x
  assert.deepEqual(clampOutOfWater(746.5, 370.9, ponds), { x: 741, z: 370.9, wet: true, nx: -1, nz: 0 });
  // near the south bank (scene +z): pushed out south, outward normal +z (halfH + margin = 49.5)
  assert.deepEqual(clampOutOfWater(786.5, 410.9, ponds), { x: 786.5, z: 420.4, wet: true, nx: 0, nz: 1 });
  // dry land and an empty pond list are untouched
  assert.deepEqual(clampOutOfWater(700, 100, ponds), { x: 700, z: 100, wet: false, nx: 0, nz: 0 });
  assert.deepEqual(clampOutOfWater(786.5, 370.9, []), { x: 786.5, z: 370.9, wet: false, nx: 0, nz: 0 });
});

// ---- WO-032: computeEnginePitch — the 2-stroke purr curve ----

test('computeEnginePitch idles at 52 Hz, rises monotonically with speed and caps at 155 Hz past 12 m/s', () => {
  assert.equal(computeEnginePitch(0), 52); // the idle floor
  assert.equal(computeEnginePitch(-3), 52); // a negative speed still floors at idle
  assert.equal(computeEnginePitch(NaN), 52); // garbage in, idle out
  let prev = computeEnginePitch(0);
  for (let s = 0.25; s <= 12; s += 0.25) {
    const f = computeEnginePitch(s);
    assert.ok(f > prev, `monotonic at ${s} m/s: ${f} should exceed ${prev}`);
    prev = f;
  }
  assert.equal(computeEnginePitch(12), 155); // the top of the curve, exactly
  assert.equal(computeEnginePitch(30), 155); // capped cleanly past 12 m/s
  assert.equal(computeEnginePitch(300), computeEnginePitch(12));
  assert.ok(computeEnginePitch(6) > computeEnginePitch(2), 'midrange rises too');
});

// ---- WO-032: headingDegreesFromYaw — scene yaw -> compass degrees ----

test('headingDegreesFromYaw maps the scene yaw onto compass degrees [0, 360)', () => {
  // the scene forward at yaw is (-sin yaw, -cos yaw) in (x = east, z = -north)
  assert.equal(headingDegreesFromYaw(0), 0); // forward (0, -1) faces north (-Z) -> 0
  assert.equal(headingDegreesFromYaw(-Math.PI / 2), 90); // forward (+1, 0) faces east (+X) -> 90
  assert.equal(headingDegreesFromYaw(Math.PI), 180); // forward (0, +1) faces south (+Z) -> 180
  assert.equal(headingDegreesFromYaw(Math.PI / 2), 270); // forward (-1, 0) faces west (-X) -> 270
  assert.equal(headingDegreesFromYaw(-Math.PI), 180); // -PI is the same south
  for (const y of [-7.3, -2.1, 0.4, 3.7, 12.9, 2 * Math.PI, 1e6]) {
    const d = headingDegreesFromYaw(y);
    assert.ok(d >= 0 && d < 360, `yaw ${y} -> ${d} stays inside [0, 360)`);
  }
  assert.ok(Math.abs(headingDegreesFromYaw(2 * Math.PI)) < 1e-9, 'a full turn wraps back to north');
  assert.ok(Math.abs(headingDegreesFromYaw(-7.3) - 58.25919044550096) < 1e-9, 'an arbitrary yaw converts exactly');
});

// ---- WO-032: getTelemetry / triggerHorn — the WO-033 HUD snapshot, safe when idle ----

test('getTelemetry returns a zeroed off snapshot when no street mode is live', () => {
  // node --test never enters a street mode, so the module state is idle: mode off, no body
  assert.deepEqual(getTelemetry(), {
    mode: 'off',
    x: 0,
    y: 0,
    z: 0,
    speedMs: 0,
    speedKmh: 0,
    headingDeg: 0,
    braking: false,
    horn: false,
  });
});

test('triggerHorn is a safe no-op on the map and never leaks into the off snapshot', () => {
  assert.doesNotThrow(() => triggerHorn()); // no window, no audio, no street mode: still safe
  assert.equal(getTelemetry().horn, false);
  assert.deepEqual(getTelemetry().mode, 'off');
});

// ---- WO-049: pickSafeExit — the G-from-Drive step-out beside the parked rickshaw ----

test('pickSafeExit steps out on the driver (right) side on open street, outside the rickshaw footprint', () => {
  const pw = createPhysicsWorld(R, { radius: 100 });
  tick(pw); // the ground plane joins the query pipeline on the first step
  // yaw 0: forward is -z, so the right/driver side is +x — the first candidate is (1.9, 0)
  const spot = pickSafeExit(0, 0, 0, pw);
  assert.ok(Math.abs(spot.x - 1.9) < 1e-9 && Math.abs(spot.z) < 1e-9, `driver side: ${JSON.stringify(spot)}`);
  assert.ok(Math.abs(spot.y) < 1e-3, `on the street: y=${spot.y}`);
  assert.ok(Math.hypot(spot.x, spot.z) >= 1.2, 'outside the rickshaw footprint');
  // yaw PI/2 faces -x (west), so the right side swings round to -z (north): the candidate is (0, -1.9)
  const turned = pickSafeExit(0, 0, Math.PI / 2, pw);
  assert.ok(
    Math.abs(turned.x) < 1e-9 && Math.abs(turned.z + 1.9) < 1e-9,
    `right side at yaw PI/2: ${JSON.stringify(turned)}`,
  );
  assert.ok(Math.hypot(turned.x, turned.z) >= 1.2, 'still outside the rickshaw footprint');
  pw.dispose();
});

test('pickSafeExit falls back to the left side when the driver side is blocked by a building box', () => {
  const pw = createPhysicsWorld(R, { radius: 100 });
  tick(pw);
  // a solid box spanning x 0.5..3.9, z -2..2, y 0..6: the driver-side candidate (1.9, 0) starts inside it,
  // and the spawn clamp's first clear ring point lands at (0.4, 0) — inside the rickshaw footprint (< 1.2 m)
  pw.registerBoxes('b', [{ key: 'b:0', x: 2.2, z: 0, halfL: 1.7, halfW: 2, halfH: 3, yaw: 0 }]);
  pw.syncCarpet(0, 0);
  tick(pw);
  const spot = pickSafeExit(0, 0, 0, pw);
  assert.ok(Math.abs(spot.x + 1.9) < 1e-9 && Math.abs(spot.z) < 1e-9, `left side: ${JSON.stringify(spot)}`);
  assert.ok(Math.hypot(spot.x, spot.z) >= 1.2, 'outside the rickshaw footprint');
  assert.ok(Math.abs(spot.y) < 1e-3, `on the street: y=${spot.y}`);
  pw.dispose();
});

test('pickSafeExit rejects a pond on the driver side and falls back to the plain safe spawn when boxed in', () => {
  const pw = createPhysicsWorld(R, { radius: 100 });
  tick(pw);
  // a pond in map coords [east, north, halfW, halfH] (scene z = -north) whose 1.5 m margin covers the
  // driver-side candidate (1.9, 0) but not the left one (-1.9, 0)
  const ponds = [[3, 0, 2, 2]]; // scene rect x 1..5, z -2..2
  const dry = pickSafeExit(0, 0, 0, pw, { ponds });
  assert.ok(Math.abs(dry.x + 1.9) < 1e-9 && Math.abs(dry.z) < 1e-9, `left side: ${JSON.stringify(dry)}`);
  assert.ok(!clampOutOfWater(dry.x, dry.z, ponds).wet, 'the chosen spot is dry');
  assert.ok(Math.hypot(dry.x, dry.z) >= 1.2, 'outside the rickshaw footprint');
  // one huge pond covers every candidate: the plain safeStreetSpawn(x, z) fallback comes back
  const boxed = pickSafeExit(0, 0, 0, pw, { ponds: [[0, 0, 50, 50]] });
  assert.deepEqual(boxed, safeStreetSpawn(0, 0, pw));
  assert.deepEqual(boxed, { x: 0, y: 0, z: 0 });
  pw.dispose();
});

// ---- WO-049: mergeWalkInput / mergeDriveInput — keyboard + WO-050 touch, clamped, keyboard wins ----

test('mergeWalkInput clamps to [-1, 1], lets a held key override touch and passes touch through otherwise', () => {
  // a held key wins on its axis, even against an opposite touch value; the free axis fills in from touch
  assert.deepEqual(mergeWalkInput({ f: 1, r: 0, sprinting: false }, { f: -1, r: 1, sprinting: true }), {
    f: 1,
    r: 1,
    sprinting: true,
  });
  // no key held: the analogue touch values pass through seamlessly
  assert.deepEqual(mergeWalkInput({ f: 0, r: 0, sprinting: false }, { f: 0.5, r: -0.25, sprinting: false }), {
    f: 0.5,
    r: -0.25,
    sprinting: false,
  });
  // both sources clamp to [-1, 1]
  assert.deepEqual(mergeWalkInput({ f: 5, r: -3 }, { f: 2, r: -2 }), { f: 1, r: -1, sprinting: false });
  assert.deepEqual(mergeWalkInput({}, { f: 2, r: -2 }), { f: 1, r: -1, sprinting: false });
  // garbage reads as 0, so the touch value fills in
  assert.deepEqual(mergeWalkInput({ f: NaN, r: undefined }, { f: 0.5, r: 1 }), { f: 0.5, r: 1, sprinting: false });
  // sprinting is either source, and empty input is a clean zero
  assert.equal(mergeWalkInput({ sprinting: true }, {}).sprinting, true);
  assert.equal(mergeWalkInput({}, { sprinting: true }).sprinting, true);
  assert.deepEqual(mergeWalkInput(), { f: 0, r: 0, sprinting: false });
});

test('mergeDriveInput clamps to [-1, 1], lets a held key override touch and passes touch through otherwise', () => {
  // a held key wins on its axis; the free axis fills in from touch
  assert.deepEqual(mergeDriveInput({ throttle: 1, steer: 0 }, { throttle: -1, steer: 0.5 }), {
    throttle: 1,
    steer: 0.5,
  });
  // no key held: the analogue touch values pass through seamlessly
  assert.deepEqual(mergeDriveInput({ throttle: 0, steer: 0 }, { throttle: 0.7, steer: -0.7 }), {
    throttle: 0.7,
    steer: -0.7,
  });
  // both sources clamp to [-1, 1], and empty input is a clean zero
  assert.deepEqual(mergeDriveInput({ throttle: 4, steer: -4 }, {}), { throttle: 1, steer: -1 });
  assert.deepEqual(mergeDriveInput({}, { throttle: -2, steer: 2 }), { throttle: -1, steer: 1 });
  assert.deepEqual(mergeDriveInput(), { throttle: 0, steer: 0 });
});

// ---- WO-049: setMobileInput — the WO-050 touch feed, safe in any mode and cleared by leave() ----

test('setMobileInput clamps its fields, resets on null or {}, and never throws while the mode is off', () => {
  assert.equal(getTelemetry().mode, 'off'); // node --test never enters a street mode
  assert.doesNotThrow(() => setMobileInput({ f: 2, r: -2, throttle: 5, steer: -5, sprinting: true }));
  assert.deepEqual(getMobileInput(), { f: 1, r: -1, throttle: 1, steer: -1, sprinting: true });
  // null resets every field to zero
  assert.doesNotThrow(() => setMobileInput(null));
  assert.deepEqual(getMobileInput(), { f: 0, r: 0, throttle: 0, steer: 0, sprinting: false });
  // a partial object zeroes the fields it does not mention; {} resets everything
  setMobileInput({ f: 0.5, steer: -0.25 });
  assert.deepEqual(getMobileInput(), { f: 0.5, r: 0, throttle: 0, steer: -0.25, sprinting: false });
  setMobileInput({});
  assert.deepEqual(getMobileInput(), { f: 0, r: 0, throttle: 0, steer: 0, sprinting: false });
  // garbage is clamped to zero, never thrown
  assert.doesNotThrow(() => setMobileInput({ f: NaN, throttle: 'x' }));
  assert.deepEqual(getMobileInput(), { f: 0, r: 0, throttle: 0, steer: 0, sprinting: false });
});

test('leave() clears the mobile touch input', () => {
  setMobileInput({ f: 1, throttle: 1, sprinting: true });
  assert.deepEqual(getMobileInput(), { f: 1, r: 0, throttle: 1, steer: 0, sprinting: true });
  assert.doesNotThrow(() => leave()); // safe with no street mode and no ctx
  assert.deepEqual(getMobileInput(), { f: 0, r: 0, throttle: 0, steer: 0, sprinting: false });
});

// ---- WO-059: safeDriveSpawn — the rickshaw never spawns in the corridor stalls, courtyard or ponds ----

test('WO-059: safeDriveSpawn nudges corridor-stall and courtyard spawns to the road mouth, facing west', () => {
  const pw = createPhysicsWorld(R, { radius: 100 });
  tick(pw); // the ground plane joins the query pipeline on the first step
  // inside the East Approach Corridor stall rect (scene x 862..938, z 220..245) — the central lane included
  for (const [x, z] of [
    [898, 232.6], // the central pedestrian lane
    [900, 224.3], // beside the north fabric/chai stalls
    [870, 240.9], // beside the south stalls
    [787.8, 232.6], // the Mahabodhi centre: safeStreetSpawn nudges to 868, 232.6 — still inside the rect
  ]) {
    const spot = safeDriveSpawn(x, z, pw);
    assert.ok(
      Math.abs(spot.x - 946) < 1e-9 && Math.abs(spot.z - 232.6) < 1e-9,
      `(${x}, ${z}) nudged to the road mouth: ${JSON.stringify(spot)}`,
    );
    assert.ok(Math.abs(spot.y) < 1e-3, `on the open road: y=${spot.y}`);
    assert.equal(spot.yawOverride, Math.PI / 2, 'facing west back down the approach');
  }
  // open street far from everything is left exactly where it is, with no yawOverride key
  assert.deepEqual(safeDriveSpawn(0, 0, pw), { x: 0, y: 0, z: 0 });
  pw.dispose();
});

test('WO-059: safeDriveSpawn rejects pond water to the nearest dry bank and strips the walk-only ghat yaw', () => {
  const pw = createPhysicsWorld(R, { radius: 100 });
  tick(pw);
  const ponds = [[786.5, -370.9, 44, 41]]; // CITY.ponds: map coords [east, north, halfW, halfH]; scene z = -north
  // the pond centre: the keep-out disc nudges to the north-bank ghat (786.5, 326.5) — dry land, so the drive
  // spawn stands there but WITHOUT the walk-only yawOverride
  const ghat = safeDriveSpawn(786.5, 370.9, pw, { ponds });
  assert.ok(
    Math.abs(ghat.x - 786.5) < 1e-9 && Math.abs(ghat.z - 326.5) < 1e-9,
    `north-bank ghat: ${JSON.stringify(ghat)}`,
  );
  assert.equal(ghat.yawOverride, undefined, 'the walk-only ghat yaw never leaks into a drive spawn');
  assert.ok(!clampOutOfWater(ghat.x, ghat.z, ponds).wet, 'the ghat bank is dry');
  // a pond-rect corner outside the keep-out disc (826, 408): pushed out along the shallowest axis (south bank)
  const corner = safeDriveSpawn(826, 408, pw, { ponds });
  assert.ok(!clampOutOfWater(corner.x, corner.z, ponds).wet, `pushed out of the water: ${JSON.stringify(corner)}`);
  assert.ok(Math.abs(corner.x - 826) < 1e-9 && corner.z > 411.9, `south bank: ${JSON.stringify(corner)}`);
  pw.dispose();
});

test('WO-059: isCorridorOrSacred flags the corridor stalls, the sacred courtyard and pond water', () => {
  const ponds = [[786.5, -370.9, 44, 41]];
  assert.ok(isCorridorOrSacred(898, 232.6, ponds), 'the corridor central lane');
  assert.ok(isCorridorOrSacred(900, 224.3, ponds), 'beside the north stalls');
  assert.ok(isCorridorOrSacred(787.8, 232.6, ponds), 'the Mahabodhi courtyard disc');
  assert.ok(isCorridorOrSacred(786.5, 370.9, ponds), 'the pond centre');
  assert.ok(isCorridorOrSacred(826, 408, ponds), 'a pond-rect corner outside the disc');
  assert.ok(!isCorridorOrSacred(946, 232.6, ponds), 'the road mouth is clear');
  assert.ok(!isCorridorOrSacred(786.5, 326.5, ponds), 'the north-bank ghat is dry land');
  assert.ok(!isCorridorOrSacred(0, 0, ponds), 'open street');
  assert.ok(isCorridorOrSacred(898, 232.6), 'no ponds passed: the corridor still flags');
});

// ---- WO-059: isRaining / dustColorForWeather — rain spray instead of dry tan dust ----

test('WO-059: isRaining reads mods.weather.now.rain with a 0.15 threshold and treats garbage as dry', () => {
  assert.equal(isRaining({ rain: 0 }), false);
  assert.equal(isRaining({ rain: 0.15 }), false); // exactly at the threshold: still dry
  assert.equal(isRaining({ rain: 0.16 }), true);
  assert.equal(isRaining({ rain: 0.55 }), true); // the weather mod's rain kind
  assert.equal(isRaining({ rain: 1 }), true); // storm
  assert.equal(isRaining({}), false);
  assert.equal(isRaining(undefined), false);
  assert.equal(isRaining(null), false);
  assert.equal(isRaining({ rain: NaN }), false);
});

test('WO-059: dustColorForWeather returns warm ochre dust when dry and cool wet spray in rain', () => {
  assert.deepEqual(dustColorForWeather({ rain: 0 }), { colorHex: 0xc29e74, isWet: false });
  assert.deepEqual(dustColorForWeather({ rain: 0.15 }), { colorHex: 0xc29e74, isWet: false });
  assert.deepEqual(dustColorForWeather(undefined), { colorHex: 0xc29e74, isWet: false });
  assert.deepEqual(dustColorForWeather({ rain: 0.2 }), { colorHex: 0xc8d4df, isWet: true });
  assert.deepEqual(dustColorForWeather({ rain: 0.4 }), { colorHex: 0xc8d4df, isWet: true }); // at 0.4: still misty
  assert.deepEqual(dustColorForWeather({ rain: 0.55 }), { colorHex: 0xd7e0e8, isWet: true }); // heavy rain: lighter
  assert.deepEqual(dustColorForWeather({ rain: 1 }), { colorHex: 0xd7e0e8, isWet: true });
});

test('WO-059: stepChassis honours a softened grip opt — wet sand keeps more lateral slide', () => {
  const pw = createPhysicsWorld(R, { radius: 100 });
  tick(pw);
  const slide = (grip) => {
    const body = chassis(pw),
      rig = { susp: [] };
    body.setLinvel({ x: 5, y: 0, z: 0 }, true); // pure lateral at yaw 0 (scene right is +x)
    stepChassis(pw, body, rig, { throttle: 0, steer: 0 }, 1 / 60, { grip });
    const x = body.linvel().x;
    pw.world.removeRigidBody(body);
    return x;
  };
  const dry = slide(CHASSIS.grip),
    wet = slide(CHASSIS.grip * 0.78);
  // one 60 Hz tick bleeds lat * min(1, dt * grip): dry keeps 5 * (1 - 8/60), the wet multiplier keeps more
  assert.ok(Math.abs(dry - 5 * (1 - CHASSIS.grip / 60)) < 1e-6, `dry grip bleed: ${dry}`);
  assert.ok(Math.abs(wet - 5 * (1 - (CHASSIS.grip * 0.78) / 60)) < 1e-6, `wet grip bleed: ${wet}`);
  assert.ok(wet > dry, `softened grip slides more: wet ${wet} > dry ${dry}`);
  pw.dispose();
});

// ---- WO-061 (Sprint 1 Wave 2): passengerPaletteFor / isOffRoad — the seated passenger tint and the
// ---- off-road comfort check ----

test('WO-061: passengerPaletteFor matches the pilgrim attire families and falls back to muted blue', () => {
  assert.deepEqual(passengerPaletteFor('Thai pilgrim auntie'), {
    top: 0xe8e4da,
    bottom: 0xe8e4da,
    accent: 0x1f7a8c,
    hair: 0x2a1e16,
    shaved: false,
  });
  assert.equal(passengerPaletteFor('Tibetan Karmapa devotee').top, 0x7a1f2b); // maroon
  assert.equal(passengerPaletteFor('Laotian novice monk').top, 0xc8690f); // saffron
  assert.equal(passengerPaletteFor('Laotian novice monk').shaved, true);
  assert.equal(passengerPaletteFor('Burmese temple nun').top, 0xc8690f); // the monastics sit together
  assert.equal(passengerPaletteFor('Bakraur village elder').top, 0xe8dfd4); // white kurta
  assert.equal(passengerPaletteFor('Chinese temple caretaker').top, 0xe8dfd4);
  assert.equal(passengerPaletteFor('Khmer architecture student').top, 0x55677e); // muted blue fallback
  assert.equal(passengerPaletteFor('Sri Lankan pilgrim father').top, 0x55677e);
  assert.equal(passengerPaletteFor('').top, 0x55677e); // garbage reads as the casual fallback
  assert.equal(passengerPaletteFor(null).top, 0x55677e);
});

test('WO-061: isOffRoad flags bumpy ground only beyond the speed threshold', () => {
  assert.equal(isOffRoad('sand', 30), true); // fast over the Falgu sandbar
  assert.equal(isOffRoad('dirt', 30), true); // fast over open dirt (helper level)
  assert.equal(isOffRoad('sand', 26), false); // exactly at the threshold: no
  assert.equal(isOffRoad('sand', 12), false);
  assert.equal(isOffRoad('road', 40), false); // paved: never off-road
  assert.equal(isOffRoad('stone', 40), false);
  assert.equal(isOffRoad('grass', 40), false);
  assert.equal(isOffRoad('sand', 30, { thresholdKmh: 40 }), false); // a custom threshold is honoured
  assert.equal(isOffRoad('sand', 50, { thresholdKmh: 40 }), true);
  assert.equal(isOffRoad('dirt', 30, { surfaces: ['sand'] }), false); // a narrowed surface list (the live wiring)
  assert.equal(isOffRoad('sand', 30, { surfaces: ['sand'] }), true);
  assert.equal(isOffRoad(undefined, 30), false); // garbage surface: not off-road
  assert.equal(isOffRoad('sand', NaN), false); // garbage speed: not off-road
});

// ---- WO-074: dustColorForSurface — the per-emit-point puff tint baked into each particle's aCol/aOp ----
// ---- (rain spray first, then the Falgu sandbar scene x-range, else pale Bihar road dust) ----

test('WO-074: dustColorForSurface returns heavy and light rain spray before any ground tint', () => {
  assert.deepEqual(dustColorForSurface({ x: 800, z: 0, rain: 0.55 }), { colorHex: 0xd7e0e8, opacity: 0.22, isWet: true });
  assert.deepEqual(dustColorForSurface({ x: 800, z: 0, rain: 1 }), { colorHex: 0xd7e0e8, opacity: 0.22, isWet: true });
  // heavy rain wins even on the sandbar: the spray tint comes first
  assert.deepEqual(dustColorForSurface({ x: 1500, z: 0, rain: 0.55 }), { colorHex: 0xd7e0e8, opacity: 0.22, isWet: true });
  assert.deepEqual(dustColorForSurface({ x: 800, z: 0, rain: 0.2 }), { colorHex: 0xc8d4df, opacity: 0.2, isWet: true });
  assert.deepEqual(dustColorForSurface({ x: 800, z: 0, rain: 0.4 }), { colorHex: 0xc8d4df, opacity: 0.2, isWet: true }); // at 0.4: still misty
  // exactly at 0.15 the rain is not enough: dry ground tint applies
  assert.deepEqual(dustColorForSurface({ x: 800, z: 0, rain: 0.15 }), { colorHex: 0xb99e7c, opacity: 0.28, isWet: false });
});

test('WO-074: dustColorForSurface reads the Falgu sandbar by scene x range, never by the surface label', () => {
  // x = 1500 (the sandbar) even when the classifier says 'road'
  assert.deepEqual(dustColorForSurface({ x: 1500, z: 0, rain: 0, surface: 'road' }), {
    colorHex: 0xd4a668,
    opacity: 0.34,
    isWet: false,
  });
  // x = 800 (town) even when the classifier says 'dirt'
  assert.deepEqual(dustColorForSurface({ x: 800, z: 0, rain: 0, surface: 'dirt' }), {
    colorHex: 0xb99e7c,
    opacity: 0.28,
    isWet: false,
  });
  // the range edges are strict: 1250 and 2600 themselves are town dust, just inside is sandbar
  assert.equal(dustColorForSurface({ x: 1250, z: 0, rain: 0 }).colorHex, 0xb99e7c);
  assert.equal(dustColorForSurface({ x: 2600, z: 0, rain: 0 }).colorHex, 0xb99e7c);
  assert.equal(dustColorForSurface({ x: 1251, z: 0, rain: 0 }).colorHex, 0xd4a668);
  assert.equal(dustColorForSurface({ x: 2599, z: 0, rain: 0 }).colorHex, 0xd4a668);
  // z rides along but never decides anything
  assert.equal(dustColorForSurface({ x: 1500, z: -999, rain: 0 }).colorHex, 0xd4a668);
  assert.equal(dustColorForSurface({ x: 800, z: 1500, rain: 0 }).colorHex, 0xb99e7c);
});

test('WO-074: dustColorForSurface treats missing and garbage args as dry town road dust', () => {
  const town = { colorHex: 0xb99e7c, opacity: 0.28, isWet: false };
  assert.deepEqual(dustColorForSurface(), town);
  assert.deepEqual(dustColorForSurface(undefined), town);
  assert.deepEqual(dustColorForSurface(null), town);
  assert.deepEqual(dustColorForSurface({}), town);
  assert.deepEqual(dustColorForSurface({ x: NaN, z: 'garbage', rain: NaN, surface: 42 }), town);
  assert.deepEqual(dustColorForSurface({ x: undefined, rain: 'abc' }), town);
  // numeric strings coerce, like the other pure helpers in this module
  assert.deepEqual(dustColorForSurface({ x: '1500', rain: '0' }), { colorHex: 0xd4a668, opacity: 0.34, isWet: false });
  assert.deepEqual(dustColorForSurface({ x: '800', rain: '0.5' }), { colorHex: 0xd7e0e8, opacity: 0.22, isWet: true });
});
