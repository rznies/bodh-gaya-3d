// WO-018 (Tier 2B, ADR-009): tests for the lazy Rapier moving-carpet physics. These exercise the REAL
// @dimforge/rapier3d-compat WASM from node_modules, and one test additionally loads the vendored
// lib/rapier/rapier.mjs — the exact file the browser imports through the index.html import map:
//   node --test js/extras/bodhgaya/physics.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ensureRapier, extractCellBoxes, createPhysicsWorld, createLazyPhysics, makeRampBox, STATIC_COLLIDERS } from './physics.js';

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

// ---- WO-046 (Tier 4C): sloped ramp colliders, baseY/pitch box schema, and the hand-built STATIC_COLLIDERS ----

test('WO-046: makeRampBox puts its top face exactly through both endpoints and normalises their order', () => {
  const r = makeRampBox({ key: 'r', x0: 0, y0: 0, x1: 7, y1: 1.47, z: 5, halfW: 2, thickness: 0.25 });
  assert.equal(r.pitch, Math.atan2(1.47, 7));
  assert.equal(r.halfL, Math.hypot(7, 1.47) / 2);
  assert.equal(r.halfH, 0.125);
  // top-face centre = centre + normal * halfH must be the endpoint midpoint (3.5, 0.735)
  const nx = -Math.sin(r.pitch),
    ny = Math.cos(r.pitch),
    tcx = r.x + nx * r.halfH,
    tcy = r.centerY + ny * r.halfH;
  assert.ok(Math.abs(tcx - 3.5) < 1e-12 && Math.abs(tcy - 0.735) < 1e-12, `top centre=(${tcx}, ${tcy})`);
  // and the top face reaches exactly (0, 0) and (7, 1.47) along the tilted local +X
  const ux = Math.cos(r.pitch),
    uy = Math.sin(r.pitch);
  assert.ok(Math.abs(tcx - ux * r.halfL) < 1e-9 && Math.abs(tcy - uy * r.halfL) < 1e-9, 'top face starts at (0, 0)');
  assert.ok(Math.abs(tcx + ux * r.halfL - 7) < 1e-9 && Math.abs(tcy + uy * r.halfL - 1.47) < 1e-9, 'top face ends at (7, 1.47)');
  // reversed endpoints normalise to the identical box
  const rev = makeRampBox({ key: 'r', x0: 7, y0: 1.47, x1: 0, y1: 0, z: 5, halfW: 2, thickness: 0.25 });
  assert.deepEqual(rev, r);
  // a flat ramp is a plain slab: pitch 0, centreY = midY - halfH
  const flat = makeRampBox({ key: 'f', x0: 0, y0: 2, x1: 4, y1: 2, z: 0, halfW: 1 });
  assert.equal(flat.pitch, 0);
  assert.equal(flat.centerY, 2 - 0.125);
});

test('WO-046: the Mahabodhi East Gate ramp raycasts cleanly from the courtyard up to the landing', () => {
  const pw = createPhysicsWorld(R, { radius: 100 });
  tick(pw);
  pw.addStaticBox(makeRampBox({ key: 'ramp', x0: 848.8, y0: 0.08, x1: 855.8, y1: 1.55, z: 232.6, halfW: 3.6, thickness: 0.35 }));
  pw.addStaticBox({ key: 'landing', x: 857.55, z: 232.6, halfL: 1.75, halfW: 5.6, halfH: 0.775, baseY: 0 });
  pw.syncCarpet(852.3, 232.6);
  tick(pw);
  const slope = (1.55 - 0.08) / (855.8 - 848.8), // 0.21 — the page.js flight rise/run
    at = (x) => pw.raycastDown(x, 10, 232.6, 20);
  const bottom = at(848.9);
  assert.ok(bottom && Math.abs(bottom.y - (0.08 + 0.1 * slope)) < 0.02, `ramp bottom y=${bottom && bottom.y}`);
  const mid = at(852.3);
  assert.ok(mid && Math.abs(mid.y - 0.815) < 0.02, `ramp midpoint y=${mid && mid.y}`);
  const top = at(855.7);
  assert.ok(top && Math.abs(top.y - (0.08 + 6.9 * slope)) < 0.02, `ramp top y=${top && top.y}`);
  // the landing continues flat at y = 1.55 past the ramp head
  const landing = at(857.5);
  assert.ok(landing && Math.abs(landing.y - 1.55) < 1e-3, `landing top y=${landing && landing.y}`);
  // the ramp rises toward +X, so its top normal tilts back toward -X
  assert.ok(mid.normal.y > 0.9 && mid.normal.x < -0.1, `ramp normal=${JSON.stringify(mid.normal)}`);
  // off the side of the 7.2 m lane the ray reaches the open ground
  const off = pw.raycastDown(852.3, 10, 232.6 + 4.5, 20);
  assert.ok(off && Math.abs(off.y) < 1e-3, `off-lane ground y=${off && off.y}`);
  pw.dispose();
});

test('WO-046: the East Corridor approach ramp descends cleanly from the landing to the corridor walk', () => {
  const pw = createPhysicsWorld(R, { radius: 100 });
  tick(pw);
  // endpoints passed in descending order (x0 > x1) — addStaticRamp / makeRampBox normalise them
  pw.addStaticRamp({ key: 'corr', x0: 862.8, y0: 0.05, x1: 859.3, y1: 1.55, z: 232.6, halfW: 3.6, thickness: 0.35 });
  pw.syncCarpet(861, 232.6);
  tick(pw);
  const slope = (1.55 - 0.05) / (862.8 - 859.3); // ≈ 0.4286
  const hi = pw.raycastDown(859.4, 10, 232.6, 20);
  assert.ok(hi && Math.abs(hi.y - (1.55 - 0.1 * slope)) < 0.02, `ramp head y=${hi && hi.y}`);
  const lo = pw.raycastDown(862.7, 10, 232.6, 20);
  assert.ok(lo && Math.abs(lo.y - (0.05 + 0.1 * slope)) < 0.02, `ramp foot y=${lo && lo.y}`);
  // descending toward +X, so the top normal tilts toward +X
  assert.ok(hi.normal.y > 0.9 && hi.normal.x > 0.1, `ramp normal=${JSON.stringify(hi.normal)}`);
  pw.dispose();
});

test('WO-046: STATIC_COLLIDERS keep the East Gate lane open while the adjacent wall is solid', () => {
  const pw = createPhysicsWorld(R, { radius: 200 });
  tick(pw);
  pw.registerBoxes('landmarks', STATIC_COLLIDERS);
  pw.syncCarpet(848.8, 232.6);
  tick(pw);
  // the gate lane on the wall centreline: no wall collider blocks it (a blocker would read y = 2.04)
  const lane = pw.raycastDown(848.8, 10, 232.6, 20);
  assert.ok(lane && lane.y < 0.5, `gate lane open, hit y=${lane && lane.y}`);
  // the adjacent east wall segment IS solid, top at y = 2.04
  const wall = pw.raycastDown(848.8, 10, 250.0, 20);
  assert.ok(wall && Math.abs(wall.y - 2.04) < 1e-3, `east wall top y=${wall && wall.y}`);
  pw.dispose();
});

test('WO-046: STATIC_COLLIDERS keep the corridor central lane open while the stall strips are solid', () => {
  const pw = createPhysicsWorld(R, { radius: 200 });
  tick(pw);
  pw.registerBoxes('landmarks', STATIC_COLLIDERS);
  pw.syncCarpet(898, 232.6);
  tick(pw);
  const lane = pw.raycastDown(898, 10, 232.6, 20);
  assert.ok(lane && lane.y < 0.5, `central lane open, hit y=${lane && lane.y}`);
  const north = pw.raycastDown(898, 10, 224.3, 20);
  assert.ok(north && Math.abs(north.y - 2.8) < 1e-3, `north stalls top y=${north && north.y}`);
  const south = pw.raycastDown(898, 10, 240.9, 20);
  assert.ok(south && Math.abs(south.y - 2.8) < 1e-3, `south stalls top y=${south && south.y}`);
  pw.dispose();
});

test('WO-046: baseY lifts a static box; omitting it keeps the WO-018 ground-based behaviour', () => {
  const pw = createPhysicsWorld(R, { radius: 100 });
  tick(pw);
  pw.addStaticBox({ key: 'lifted', x: 0, z: 0, halfL: 2, halfW: 2, halfH: 1, baseY: 3 });
  pw.addStaticBox({ key: 'plain', x: 10, z: 0, halfL: 2, halfW: 2, halfH: 1 });
  pw.syncCarpet(5, 0);
  tick(pw);
  const lifted = pw.raycastDown(0, 10, 0, 20);
  assert.ok(lifted && Math.abs(lifted.y - 5) < 1e-3, `baseY=3 box top y=${lifted && lifted.y} (base 3 + 2*halfH)`);
  const plain = pw.raycastDown(10, 10, 0, 20);
  assert.ok(plain && Math.abs(plain.y - 2) < 1e-3, `plain box top y=${plain && plain.y}`);
  pw.dispose();
});

test('WO-046: addStaticRamp works before and after ready()', async () => {
  const lazy = createLazyPhysics({ radius: 100, specifier: '@dimforge/rapier3d-compat', landmarks: [] });
  // before ready(): metadata only — the raycast is a safe no-op
  lazy.addStaticRamp({ key: 'pre', x0: 0, y0: 0, x1: 7, y1: 1.47, z: 0, halfW: 2, thickness: 0.35 });
  assert.equal(lazy.raycastDown(3.5, 10, 0, 20), null);
  await lazy.ready();
  lazy.syncCarpet(3.5, 0);
  lazy.step(1 / 60);
  const pre = lazy.raycastDown(3.5, 10, 0, 20);
  assert.ok(pre && Math.abs(pre.y - 0.735) < 0.02, `pre-ready ramp top y=${pre && pre.y}`);
  // after ready(): the ramp joins the carpet on the next sync
  lazy.addStaticRamp({ key: 'post', x0: 20, y0: 0, x1: 27, y1: 1.47, z: 0, halfW: 2, thickness: 0.35 });
  lazy.syncCarpet(23.5, 0);
  lazy.step(1 / 60);
  const post = lazy.raycastDown(23.5, 10, 0, 20);
  assert.ok(post && Math.abs(post.y - 0.735) < 0.02, `post-ready ramp top y=${post && post.y}`);
  lazy.dispose();
});

test('WO-046: createLazyPhysics auto-registers STATIC_COLLIDERS on ready() unless landmarks: []', async () => {
  const spec = { radius: 200, specifier: '@dimforge/rapier3d-compat' };
  const withLandmarks = createLazyPhysics(spec);
  await withLandmarks.ready();
  withLandmarks.syncCarpet(848.8, 232.6);
  withLandmarks.step(1 / 60);
  const wall = withLandmarks.raycastDown(848.8, 10, 250.0, 20);
  assert.ok(wall && Math.abs(wall.y - 2.04) < 1e-3, `auto-registered east wall top y=${wall && wall.y}`);
  const lane = withLandmarks.raycastDown(848.8, 10, 232.6, 20);
  assert.ok(lane && lane.y < 0.5, `gate lane stays open, hit y=${lane && lane.y}`);
  withLandmarks.dispose();
  // opting out leaves the wall line equally bare (open ground only)
  const bare = createLazyPhysics({ ...spec, landmarks: [] });
  await bare.ready();
  bare.syncCarpet(848.8, 232.6);
  bare.step(1 / 60);
  const bareWall = bare.raycastDown(848.8, 10, 250.0, 20);
  assert.ok(bareWall && Math.abs(bareWall.y) < 1e-3, `opted-out wall line is open ground, y=${bareWall && bareWall.y}`);
  bare.dispose();
});

// ---- WO-059 (Sprint 1, issue #58): the Bodhi Tree + Vajrasana enclosure collider and the outer-wall audit ----

test('WO-059: STATIC_COLLIDERS carry the solid Bodhi Tree + Vajrasana enclosure box spec', () => {
  const spec = STATIC_COLLIDERS.find((b) => b.key === 'mahabodhi:bodhi-enclosure');
  assert.ok(spec, 'the enclosure spec exists');
  assert.deepEqual(
    { x: spec.x, z: spec.z, halfL: spec.halfL, halfW: spec.halfW, halfH: spec.halfH },
    { x: 760.8, z: 232.6, halfL: 8.6, halfW: 6.7, halfH: 1.5 }, // TREE scene point + rail 8.5 x 6.6 + 0.1 m
  );
});

test('WO-059: the Bodhi enclosure is solid over the tree and open just outside its rail line', () => {
  const pw = createPhysicsWorld(R, { gravity: 0, radius: 200 });
  tick(pw);
  pw.registerBoxes('landmarks', STATIC_COLLIDERS);
  pw.syncCarpet(760.8, 232.6);
  tick(pw);
  // the box top sits at 2 * halfH = 3.0 m over the tree centre (760.8, 232.6)
  const top = pw.raycastDown(760.8, 10, 232.6, 20);
  assert.ok(top && Math.abs(top.y - 3.0) < 1e-3, `enclosure top y=${top && top.y}`);
  // just outside the rail line (halfW 6.7 -> z 239.3) the ground is open
  const outside = pw.raycastDown(760.8, 10, 240.0, 20);
  assert.ok(outside && Math.abs(outside.y) < 1e-3, `outside the enclosure y=${outside && outside.y}`);
  // a ball thrown horizontally into the trunk line is blocked at the box face (x = 760.8 - 8.6 = 752.2)
  const blocked = ball(pw, 740, 1.5, 232.6, 0.5, [15, 0, 0]);
  run(pw, 2.5);
  const bx = blocked.translation().x;
  assert.ok(bx < 752.2 && bx > 750.5, `blocked at the enclosure face, x=${bx}`);
  pw.dispose();
});

test('WO-059: the Mahabodhi outer wall keeps all four axial gates open and every corner solid', () => {
  const pw = createPhysicsWorld(R, { radius: 200 });
  tick(pw);
  pw.registerBoxes('landmarks', STATIC_COLLIDERS);
  pw.syncCarpet(787.8, 232.6);
  tick(pw);
  // the four axial gates stay walkable (no wall collider blocks the lane; the east lane reads the 0.08 m ramp)
  for (const [x, z, name] of [
    [787.8, 185.6, 'north gate'],
    [726.8, 232.6, 'west gate'],
    [787.8, 279.6, 'south gate'],
    [848.8, 232.6, 'east gate ramp lane'],
  ]) {
    const hit = pw.raycastDown(x, 10, z, 20);
    assert.ok(hit && hit.y < 0.5, `${name} open, hit y=${hit && hit.y}`);
  }
  // all four wall corners are solid (top y = 2.04) — no walkable gap at any corner
  for (const [x, z, name] of [
    [726.8, 185.6, 'north-west corner'],
    [848.8, 185.6, 'north-east corner'],
    [726.8, 279.6, 'south-west corner'],
    [848.8, 279.6, 'south-east corner'],
  ]) {
    const hit = pw.raycastDown(x, 10, z, 20);
    assert.ok(hit && Math.abs(hit.y - 2.04) < 1e-3, `${name} solid, top y=${hit && hit.y}`);
  }
  pw.dispose();
});
