// WO-018 (Tier 2B, ADR-009): tests for the lazy Rapier moving-carpet physics. These exercise the REAL
// @dimforge/rapier3d-compat WASM from node_modules, and one test additionally loads the vendored
// lib/rapier/rapier.mjs — the exact file the browser imports through the index.html import map:
//   node --test js/extras/bodhgaya/physics.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ensureRapier, extractCellBoxes, createPhysicsWorld, createLazyPhysics } from './physics.js';

const R = await ensureRapier('@dimforge/rapier3d-compat');

// Step a physics world for `seconds` at 60 Hz.
const run = (pw, seconds, dt = 1 / 60) => {
  for (let t = 0; t < seconds; t += dt) pw.step(dt);
};

// One 60 Hz step. Rapier only shows newly created colliders to ray casts after the next world.step()
// (removals apply at once), so tests tick once after creating a world or syncing in new carpet boxes.
const tick = (pw) => pw.step(1 / 60);

// A dynamic ball of radius r at (x, y, z), optionally thrown with linear velocity v = [vx, vy, vz].
const ball = (pw, x, y, z, r = 0.5, v = null) => {
  const desc = pw.R.RigidBodyDesc.dynamic().setTranslation(x, y, z);
  if (v) desc.setLinvel(v[0], v[1], v[2]);
  const body = pw.world.createRigidBody(desc);
  pw.world.createCollider(pw.R.ColliderDesc.ball(r).setFriction(0).setRestitution(0), body);
  return body;
};

test('ground plane stops a falling dynamic sphere at y ≈ r after stepping', () => {
  const pw = createPhysicsWorld(R);
  const body = ball(pw, 0, 5, 0, 0.5);
  run(pw, 3);
  const y = body.translation().y;
  assert.ok(Math.abs(y - 0.5) < 0.02, `sphere rests at y=${y}, expected ≈ 0.5 (its radius)`);
  run(pw, 1);
  assert.ok(Math.abs(body.translation().y - 0.5) < 0.02, 'and it stays there');
  pw.dispose();
});

test('step clamps dt to 50 ms and ignores non-positive dt', () => {
  const pw = createPhysicsWorld(R);
  pw.step(1);
  assert.ok(Math.abs(pw.world.timestep - 0.05) < 1e-6, `timestep=${pw.world.timestep}`);
  pw.step(0.01);
  assert.ok(Math.abs(pw.world.timestep - 0.01) < 1e-6, `timestep=${pw.world.timestep}`);
  pw.step(0);
  pw.step(-1);
  pw.step(NaN);
  assert.ok(Math.abs(pw.world.timestep - 0.01) < 1e-6, 'non-positive dt leaves the timestep alone');
  pw.dispose();
});

test('syncCarpet adds boxes inside radius, holds the hysteresis band, and evicts beyond radius * 1.25', () => {
  const pw = createPhysicsWorld(R, { radius: 100 });
  tick(pw); // the ground plane becomes visible to ray casts after the first step
  pw.registerBoxes('a', [{ key: 'a:0', x: 10, z: 0, halfL: 2, halfW: 2, halfH: 3, yaw: 0 }]);
  pw.registerBoxes('b', [{ key: 'b:0', x: 200, z: 0, halfL: 2, halfW: 2, halfH: 3, yaw: 0 }]);
  assert.deepEqual(pw.syncCarpet(0, 0), { active: 1, added: 1, removed: 0 }); // A near, B far
  assert.deepEqual(pw.syncCarpet(0, 0), { active: 1, added: 0, removed: 0 }); // steady state
  // player at (120, 0): A is 110 m away — outside radius but inside radius * 1.25, so it stays — and B is 80 m away
  assert.deepEqual(pw.syncCarpet(120, 0), { active: 2, added: 1, removed: 0 });
  // back at the origin: B is 200 m away and is evicted, A stays
  assert.deepEqual(pw.syncCarpet(0, 0), { active: 1, added: 0, removed: 1 });
  // far away everything is evicted
  assert.deepEqual(pw.syncCarpet(1000, 1000), { active: 0, added: 0, removed: 1 });
  // evicted colliders are really gone from the world: the ray now reaches the ground, not the box top
  const ground = pw.raycastDown(10, 10, 0, 20);
  assert.ok(ground && Math.abs(ground.toi - 10) < 1e-3, `ground toi=${ground && ground.toi}`);
  // coming back re-adds A from its candidate metadata
  assert.deepEqual(pw.syncCarpet(0, 0), { active: 1, added: 1, removed: 0 });
  tick(pw); // the re-created collider joins the query pipeline on this step
  const top = pw.raycastDown(10, 10, 0, 20);
  assert.ok(top && Math.abs(top.y - 6) < 1e-3, `re-added box top y=${top && top.y}`);
  // dropCell forgets the candidates and evicts the live collider
  pw.dropCell('a');
  assert.deepEqual(pw.syncCarpet(0, 0), { active: 0, added: 0, removed: 0 });
  assert.deepEqual(pw.syncCarpet(0, 0), { active: 0, added: 0, removed: 0 });
  pw.dispose();
});

test('carpet colliders block a dynamic body thrown horizontally into them', () => {
  const pw = createPhysicsWorld(R, { gravity: 0, radius: 100 });
  pw.registerBoxes('a', [{ key: 'a:0', x: 10, z: 0, halfL: 2, halfW: 2, halfH: 3, yaw: 0 }]);
  // control: before the carpet syncs, a ball thrown at the box sails straight through where it stands
  const ghost = ball(pw, -20, 3, 0, 0.5, [15, 0, 0]);
  run(pw, 2.5);
  assert.ok(ghost.translation().x > 12, `control ball passed through, x=${ghost.translation().x}`);
  // now the carpet materialises the box (face at x = 8) and the same throw is blocked
  assert.deepEqual(pw.syncCarpet(0, 0), { active: 1, added: 1, removed: 0 });
  const blocked = ball(pw, -20, 3, 0, 0.5, [15, 0, 0]);
  run(pw, 2.5);
  const bx = blocked.translation().x;
  assert.ok(bx < 8 && bx > 6, `blocked ball stopped at x=${bx}, expected just before the face at x=8`);
  pw.dispose();
});

test('carpet colliders keep their yaw orientation', () => {
  const pw = createPhysicsWorld(R, { gravity: 0, radius: 100 });
  // halfL = 4 along local +X and halfW = 1 along local +Z, yaw = 90°: the long side ends up along Z,
  // so the box spans x in [9, 11] and z in [-4, 4]
  pw.registerBoxes('r', [{ key: 'r:0', x: 10, z: 0, halfL: 4, halfW: 1, halfH: 3, yaw: Math.PI / 2 }]);
  assert.deepEqual(pw.syncCarpet(0, 0), { active: 1, added: 1, removed: 0 });
  const hit = ball(pw, -20, 3, 3, 0.5, [15, 0, 0]); // z = 3: inside the rotated long side
  const miss = ball(pw, -20, 3, 6, 0.5, [15, 0, 0]); // z = 6: outside even the rotated box
  run(pw, 2.5);
  const hx = hit.translation().x,
    mx = miss.translation().x;
  assert.ok(hx < 9 && hx > 7, `oriented box blocked the z=3 ball at x=${hx}, expected before the x=9 face`);
  assert.ok(mx > 12, `z=6 ball sailed past, x=${mx}`);
  pw.dispose();
});

test('raycastDown hits the ground and the top of a carpet box, and returns null beyond maxDist', () => {
  const pw = createPhysicsWorld(R, { radius: 100 });
  tick(pw); // ray casts only see colliders created before the last step
  // open ground: from y = 10 the ray travels 10 m down to the y = 0 plane
  const ground = pw.raycastDown(0, 10, 0, 20);
  assert.ok(ground, 'ray hits the ground');
  assert.ok(Math.abs(ground.toi - 10) < 1e-3, `ground toi=${ground.toi} ≈ startY`);
  assert.ok(Math.abs(ground.y) < 1e-3, `ground hit y=${ground.y}`);
  assert.ok(ground.normal.y > 0.999, `ground normal=${JSON.stringify(ground.normal)}`);
  // nothing within 4 m below: null
  assert.equal(pw.raycastDown(0, 10, 0, 4), null);
  assert.equal(pw.raycastDown(100, 10, 100, 4), null);
  // a carpet box under the ray: top at y = 6, so toi = 4 from y = 10
  pw.registerBoxes('a', [{ key: 'a:0', x: 5, z: 5, halfL: 2, halfW: 2, halfH: 3, yaw: 0 }]);
  assert.deepEqual(pw.syncCarpet(0, 0), { active: 1, added: 1, removed: 0 });
  tick(pw);
  const top = pw.raycastDown(5, 10, 5, 20);
  assert.ok(top, 'ray hits the box top');
  assert.ok(Math.abs(top.toi - 4) < 1e-3, `box toi=${top.toi}`);
  assert.ok(Math.abs(top.y - 6) < 1e-3, `box top y=${top.y}`);
  assert.ok(top.normal.y > 0.999);
  // maxDist shorter than the distance to the top: null
  assert.equal(pw.raycastDown(5, 10, 5, 3), null);
  // dynamic bodies are excluded by default: a ball resting on the ground does not intercept the ray
  ball(pw, 50, 5, 50, 0.5);
  run(pw, 2); // let it settle at y ≈ 0.5, top ≈ 1.0
  const overBall = pw.raycastDown(50, 10, 50, 20);
  assert.ok(overBall && overBall.toi > 9.5, `default filter reaches the ground past the ball, toi=${overBall && overBall.toi}`);
  const throughBall = pw.raycastDown(50, 10, 50, 20, 0);
  assert.ok(throughBall && throughBall.toi < 9.5, `filterFlags 0 hits the ball first, toi=${throughBall && throughBall.toi}`);
  pw.dispose();
});

test('extractCellBoxes decodes the signs.js D.a/D.b format and filters tiny debris', () => {
  const meta = { cx: 2, cy: 3, GX: 1000, GY: 2000, S: 1250 }; // x0 = 3500, z0 = -5750
  // seven packed buildings, four words each; b[i + 3] carries style bits the extractor ignores
  const a = new Uint16Array([
    65535, 0, 500, 250, // 0: x = 4750, z = -5750, L = 10, W = 5
    32768, 32768, 100, 100, // 4: mid-cell, L = 2, W = 2
    1000, 1000, 40, 100, // 8: L = 0.8 -> debris
    1000, 1000, 100, 100, // 12: H = 1.0 -> debris (see b)
    1000, 1000, 100, 40, // 16: W = 0.8 -> debris
    500, 500, 100, 100, // 20: H = 1.5 exactly -> kept (boundary)
    500, 500, 50, 50, // 24: L = W = 1 exactly -> kept (boundary)
  ]);
  const b = new Uint16Array([
    0, 100, 0, 0, // 0: yaw = 0, H = 5
    65535, 60, 0, 0, // 4: yaw = PI, H = 3
    0, 100, 0, 0, // 8
    0, 20, 0, 0, // 12: H = 1.0
    0, 100, 0, 0, // 16
    0, 30, 0, 0, // 20: H = 1.5
    0, 100, 0, 0, // 24: H = 5
  ]);
  const boxes = extractCellBoxes(meta, { a, b });
  assert.equal(boxes.length, 4);
  assert.deepEqual(boxes[0], { key: '2_3:0', x: 4750, z: -5750, halfL: 5, halfW: 2.5, halfH: 2.5, yaw: 0 });
  const f = 32768 / 65535;
  assert.deepEqual(boxes[1], {
    key: '2_3:4',
    x: 3500 + f * 1250,
    z: -5750 - f * 1250,
    halfL: 1,
    halfW: 1,
    halfH: 1.5,
    yaw: Math.PI,
  });
  // sanity: mid-cell really is about half a cell in from the cell corner
  assert.ok(Math.abs(boxes[1].x - 4125.01) < 0.01 && Math.abs(boxes[1].z + 6375.01) < 0.01);
  const g = 500 / 65535;
  assert.deepEqual(boxes[2], {
    key: '2_3:20',
    x: 3500 + g * 1250,
    z: -5750 - g * 1250,
    halfL: 1,
    halfW: 1,
    halfH: 0.75,
    yaw: 0,
  });
  assert.deepEqual(boxes[3], {
    key: '2_3:24',
    x: 3500 + g * 1250,
    z: -5750 - g * 1250,
    halfL: 0.5,
    halfW: 0.5,
    halfH: 2.5,
    yaw: 0,
  });
  // an explicit cellMeta.key prefixes the box keys
  const keyed = extractCellBoxes({ ...meta, key: 'cell_9' }, { a, b });
  assert.equal(keyed.length, 4);
  assert.equal(keyed[0].key, 'cell_9:0');
  // no packed boxes -> empty
  assert.deepEqual(extractCellBoxes(meta, {}), []);
  assert.deepEqual(extractCellBoxes(meta, null), []);
  assert.deepEqual(extractCellBoxes(meta, { poly: {} }), []);
});

test('addStaticBox landmark boxes join the carpet and can be dropped', () => {
  const pw = createPhysicsWorld(R, { radius: 100 });
  tick(pw);
  pw.addStaticBox({ key: 'mahabodhi', x: 20, z: 0, halfL: 5, halfW: 5, halfH: 8, yaw: 0.3 });
  assert.deepEqual(pw.syncCarpet(0, 0), { active: 1, added: 1, removed: 0 });
  tick(pw);
  // the rotated box top is still flat at y = 16: the ray from y = 20 travels 4 m
  const top = pw.raycastDown(20, 20, 0, 30);
  assert.ok(top && Math.abs(top.y - 16) < 1e-3, `landmark top y=${top && top.y}`);
  // with the player position known, a new landmark goes live immediately, no explicit sync needed
  pw.addStaticBox({ key: 'stupa', x: 30, z: 0, halfL: 3, halfW: 3, halfH: 4, yaw: 0 });
  tick(pw);
  const stupa = pw.raycastDown(30, 20, 0, 30);
  assert.ok(stupa && Math.abs(stupa.y - 8) < 1e-3, `stupa top y=${stupa && stupa.y}`);
  // far away both are evicted, and dropCell('landmarks') forgets them for good
  assert.deepEqual(pw.syncCarpet(500, 500), { active: 0, added: 0, removed: 2 });
  pw.dropCell('landmarks');
  assert.deepEqual(pw.syncCarpet(0, 0), { active: 0, added: 0, removed: 0 });
  pw.dispose();
});

test('createLazyPhysics attaches hooks cheaply and builds the world only on ready()', async () => {
  const cellHooks = { cell: [], drop: [] };
  const lazy = createLazyPhysics({
    cellHooks,
    grid: { GX: 1000, GY: 2000, S: 1250 },
    radius: 100,
    specifier: '@dimforge/rapier3d-compat',
  });
  assert.equal(cellHooks.cell.length, 1);
  assert.equal(cellHooks.drop.length, 1);
  assert.equal(lazy.world, null); // no Rapier world yet
  assert.deepEqual(lazy.syncCarpet(0, 0), { active: 0, added: 0, removed: 0 }); // safe no-op
  assert.equal(lazy.raycastDown(0, 10, 0, 20), null);
  // the engine streams a cell: metadata only, still no world
  const D = { a: new Uint16Array([0, 0, 500, 500]), b: new Uint16Array([0, 100, 0, 0]) };
  cellHooks.cell[0]({ cx: 2, cy: 3, key: '2_3' }, D); // box at x = 3500, z = -5750, L = W = 10, H = 5
  assert.equal(lazy.world, null);
  // ready() imports the WASM build and replays the cell into the world
  await lazy.ready();
  assert.ok(lazy.world);
  const w1 = lazy.world;
  await lazy.ready(); // idempotent
  assert.equal(lazy.world, w1);
  assert.deepEqual(lazy.syncCarpet(3500, -5750), { active: 1, added: 1, removed: 0 });
  lazy.step(1 / 60); // the new collider joins the query pipeline on this step
  const top = lazy.raycastDown(3500, 10, -5750, 20);
  assert.ok(top && Math.abs(top.y - 5) < 1e-3, `cell box top y=${top && top.y}`);
  // dropping the cell evicts its collider
  cellHooks.drop[0]({ cx: 2, cy: 3, key: '2_3' });
  assert.deepEqual(lazy.syncCarpet(3500, -5750), { active: 0, added: 0, removed: 0 });
  // dispose detaches the hooks and frees the world
  lazy.dispose();
  assert.equal(cellHooks.cell.length, 0);
  assert.equal(cellHooks.drop.length, 0);
  assert.equal(lazy.world, null);
  // grid is required whenever cellHooks is given
  assert.throws(() => createLazyPhysics({ cellHooks: { cell: [], drop: [] } }), /grid/);
});

test('the vendored lib/rapier/rapier.mjs (what the browser loads) works through ensureRapier', async () => {
  const V = await ensureRapier('../../../lib/rapier/rapier.mjs');
  assert.equal(V.version(), '0.21.0');
  const pw = createPhysicsWorld(V);
  tick(pw);
  const ground = pw.raycastDown(0, 10, 0, 20);
  assert.ok(ground && Math.abs(ground.toi - 10) < 1e-3, `vendored ground toi=${ground && ground.toi}`);
  const body = ball(pw, 0, 5, 0, 0.5);
  run(pw, 3);
  assert.ok(Math.abs(body.translation().y - 0.5) < 0.02, `vendored sphere rests at y=${body.translation().y}`);
  pw.dispose();
});
