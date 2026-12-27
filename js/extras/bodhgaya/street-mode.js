// WO-019 (Tier 2B, issue #16, ADR-009): the playable street level of Bodh Gaya — a Walk mode on a Rapier capsule
// and a Drive mode in a spring-suspended auto-rickshaw, both running on the lazy moving-carpet physics of
// physics.js (WO-018). Like physics.js and live-weather.js this module is pure at load: zero static imports
// apart from physics.js itself (which is pure too) and no DOM, so `node --test js/extras/bodhgaya/street-mode.test.mjs`
// runs it directly. Everything browser-shaped (THREE, the engine's mat/scene/camera, the COMMON shader chunk, the
// cell hooks, the sound mod) arrives through initStreetMode(ctx) — by injection or lazy dynamic import — and the
// ~4 MB Rapier WASM itself loads only when phys.ready() is first awaited on a Walk/Drive entry, so map and fly
// users never pay for it (ADR-009).
//
//   suspensionForce(compression, compressionVel, { k, c })   the clamped spring-damper curve (pure)
//   createStreetState()                                       mode machine + yaw/pitch/bob/horn/speed (pure)
//   walkVelocity(move, yaw, { walk, sprint, sprinting })      keyed move -> scene velocity, speed-clamped (pure)
//   rotateBy(q, x, y, z)                                      quaternion rotation of a local vector (pure)
//   clampWalkSpawn(phys, x, z)                                a safe capsule spawn, pushed out of buildings (WASM)
//   stepChassis(phys, body, rig, input, dt, opts)             4-corner raycast suspension + drive forces (WASM)
//   CHASSIS                                                   the auto-rickshaw rig constants shared by both
//
//   initStreetMode(ctx)        save ctx, attach the lazy physics to the engine's cell hooks (no Rapier yet)
//   updateStreetMode(dt, eye)  step physics + move the camera, only while mode !== 'off'
//   enterWalk() / enterDrive() async: load Rapier on first use, spawn the body, take the camera (C.pilot)
//   leave()                    release C.pilot, drop the body, glide the map camera back to the player
//   getMode() / onModeChange   the mode and its listeners, like bird.onChange
//
// All positions are Scene Points (GLOSSARY.md): x = east, y = up, z = -north, metres from CITY.origin.
// The frame order follows the physics.js gotcha exactly: syncCarpet(px, pz) -> step(dt) -> raycastDown(...).
import { createLazyPhysics } from './physics.js';

// ---- tuning (metres, seconds, kilograms) ----
const WALK = 5, // m/s on foot
  SPRINT = 9.5, // m/s with Shift
  CAP_HALF = 0.55, // capsule half-height of the cylindrical part
  CAP_R = 0.35, // capsule radius: 2 * (0.55 + 0.35) = 1.8 m tall in all
  EYE = 0.75; // eye above the capsule centre: 0.9 + 0.75 = 1.65 m above the feet

// The auto-rickshaw rig, shared by enterDrive(), stepChassis() and the tests.
export const CHASSIS = {
  hx: 0.75,
  hy: 0.45,
  hz: 1.35, // collider half extents: 1.5 x 0.9 x 2.7 m
  density: 140, // kg/m^3 over 3.645 m^3 -> ~510 kg, a laden Bihar auto-rickshaw
  rest: 0.95, // suspension rest length, m
  reach: 1.7, // suspension ray reach, m (rest + travel)
  corners: [
    // local [x, z] of the four suspension rays; local -Z is forward, so the first pair is the front
    [-0.65, -1.05],
    [0.65, -1.05],
    [-0.65, 1.05],
    [0.65, 1.05],
  ],
  accel: 4.5, // m/s^2 of throttle (linear damping 0.4 caps the top speed near 11 m/s on its own)
  brake: 8, // m/s^2 of brake while still rolling forward
  reverse: 3, // m/s^2 of reverse once stopped
  turn: 1.9, // rad/s of steering at full speed
  grip: 8, // share of lateral velocity cancelled per second
};

// ---- pure helpers (no DOM, no Rapier: node --test exercises these directly) ----

// The spring-damper curve of one suspension corner, per kilogram of sprung mass. `compression` is how much
// shorter than its rest length the spring is (m; <= 0 when extended), and `compressionVel` is how fast the
// spring length is changing (m/s; negative while it compresses). The damper term therefore pushes harder while
// the spring compresses and bleeds force while it rebounds — a real shock absorber — and the max() clamp keeps
// an extended wheel from pulling the chassis down. stepChassis() multiplies the result by the body's mass, so
// the ride height does not depend on how heavy the chassis is.
export function suspensionForce(compression, compressionVel, { k = 28, c = 6.5 } = {}) {
  return Math.max(0, compression * k - compressionVel * c);
}

// The whole street-mode state in one pure object: the mode ('off' | 'walk' | 'drive'), where the visitor looks
// (yaw, pitch), the head-bob phase (bob), the horn pulse countdown (horn) and the ground speed (speed). set()
// hard-sets a mode, toggle() is the G/V key behaviour (pressing the active mode leaves it, the other mode
// switches straight over), leave() is Esc. Listeners on onModeChange hear every real change, like bird.onChange.
export function createStreetState() {
  const s = {
    mode: 'off',
    yaw: 0,
    pitch: 0,
    bob: 0,
    horn: 0,
    speed: 0,
    onModeChange: [],
    getMode: () => s.mode,
    set(next) {
      if (next !== 'off' && next !== 'walk' && next !== 'drive')
        throw new Error(`street mode: unknown mode "${next}"`);
      if (next === s.mode) return s.mode;
      s.mode = next;
      if (next === 'off') s.bob = s.horn = s.speed = 0;
      for (const f of s.onModeChange) f(next);
      return next;
    },
    toggle(next) {
      return s.set(next === 'off' ? 'off' : s.mode === next ? 'off' : next);
    },
    leave: () => s.set('off'),
  };
  return s;
}

// The keyed walk move ({ f: forward -1..1, r: right -1..1 }) turned into a scene velocity at `yaw`, clamped to
// the walk or sprint speed: a diagonal is normalised so it never beats a straight line, and the axes are the
// map's own (js/controls.js) — forward is (-sin yaw, -cos yaw), right is (cos yaw, -sin yaw).
export function walkVelocity(move, yaw, { walk = WALK, sprint = SPRINT, sprinting = false } = {}) {
  let f = +move.f || 0,
    r = +move.r || 0;
  const l = Math.hypot(f, r);
  if (l > 1) {
    f /= l;
    r /= l;
  }
  // the keyed direction (normalised only past full deflection) times the speed; the +0 keeps -0 out of the result
  const k = sprinting ? sprint : walk,
    c = Math.cos(yaw),
    s = Math.sin(yaw);
  return { x: 0 + (r * c - f * s) * k, z: 0 + (-r * s - f * c) * k };
}

// A yaw about the Y axis as a quaternion (the same convention as physics.js): local -Z turns to
// (-sin yaw, 0, -cos yaw), the map camera's forward at that yaw.
const yawQuat = (yaw) => ({ x: 0, y: Math.sin(yaw / 2), z: 0, w: Math.cos(yaw / 2) });

// Rotate a local vector by a quaternion { x, y, z, w } (v' = v + 2w(q x v) + 2 q x (q x v)). Pure; shared by the
// chassis suspension rays, the drive forces and the chase camera.
export function rotateBy(q, x, y, z) {
  const t1x = q.y * z - q.z * y,
    t1y = q.z * x - q.x * z,
    t1z = q.x * y - q.y * x,
    t2x = q.y * t1z - q.z * t1y,
    t2y = q.z * t1x - q.x * t1z,
    t2z = q.x * t1y - q.y * t1x;
  return { x: x + 2 * (q.w * t1x + t2x), y: y + 2 * (q.w * t1y + t2y), z: z + 2 * (q.w * t1z + t2z) };
}

// A safe place to stand the walk capsule at map (x, z): the surface height under the point, found with a down
// ray from eye height. When the probe starts inside a solid (a building box — a solid ray reports toi 0), the
// spot is pushed out along widening rings until a clear street-level probe is found; when the point is open but
// raised (a low plinth) the capsule stands on it; and when every ring is boxed in, it is raised onto whatever
// roof lies below instead. Returns { x, y, z } with y the surface height. Before the physics world exists every
// probe reads null and the open-street answer { x, y: 0, z } comes back.
export function clampWalkSpawn(phys, x, z, { eye = 1.0, reach = 60, clearY = 0.6, rings = [1.5, 3, 6, 12] } = {}) {
  const probe = (px, pz, from = eye) => phys.raycastDown(px, from, pz, reach),
    open = (h) => h && h.toi > 0.02 && h.y <= clearY,
    hit = probe(x, z);
  if (open(hit)) return { x, y: hit.y, z };
  if (hit && hit.toi > 0.02) return { x, y: hit.y, z }; // open but raised: stand on it
  for (const r of rings)
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2,
        px = x + Math.cos(a) * r,
        pz = z + Math.sin(a) * r,
        h = probe(px, pz);
      if (open(h)) return { x: px, y: h.y, z: pz };
    }
  // boxed in on every side: stand on the roof above the original spot, or the street if even that reads null
  const high = probe(x, z, 60);
  return { x, y: high && high.toi > 0.02 ? high.y : 0, z };
}

// One drive-mode physics tick for the auto-rickshaw chassis. Four suspension rays (one per corner, transformed
// to world space) each push up with the spring-damper curve applied at the corner point, so the chassis visibly
// leans on turns, bounces gently over landings and stays glued to the ground; then the drive forces —
// throttle/brake/reverse along the chassis forward (local -Z), velocity-scaled steering about Y (inverted when
// reversing), and lateral-grip cancellation so it corners like a punchy auto-rickshaw instead of spinning on
// ice. Call it AFTER phys.step(dt) — the physics.js order is syncCarpet -> step -> raycastDown — so the forces
// take effect on the next step. Rapier keeps added forces until they are reset, so each call first clears the
// previous frame's forces and torques, then adds this frame's. `rig` carries the per-corner memory
// ({ susp: [] }); input is { throttle: -1..1, steer: -1..1 } with +steer turning left. Returns { speed,
// grounded }: the signed forward speed in m/s and how many corners currently push.
export function stepChassis(phys, body, rig, input, dt, opts = {}) {
  const {
    rest = CHASSIS.rest,
    reach = CHASSIS.reach,
    corners = CHASSIS.corners,
    k = 28,
    c = 6.5,
    accel = CHASSIS.accel,
    brake = CHASSIS.brake,
    reverse = CHASSIS.reverse,
    turn = CHASSIS.turn,
    grip = CHASSIS.grip,
  } = opts;
  const t = body.translation(),
    q = body.rotation(),
    v = body.linvel(),
    m = body.mass() || 1,
    fwd = rotateBy(q, 0, 0, -1),
    right = rotateBy(q, 1, 0, 0),
    speed = v.x * fwd.x + v.z * fwd.z; // signed forward speed
  // Rapier keeps added forces until they are reset: clear last frame's, then add this frame's below
  body.resetForces(false);
  body.resetTorques(false);
  // ---- suspension: one down ray per corner, spring-damper force at the corner ----
  const susp = rig.susp || (rig.susp = []);
  let grounded = 0;
  for (let i = 0; i < corners.length; i++) {
    const w = rotateBy(q, corners[i][0], 0, corners[i][1]),
      px = t.x + w.x,
      py = t.y + w.y,
      pz = t.z + w.z,
      hit = phys.raycastDown(px, py, pz, reach),
      st = susp[i] || (susp[i] = { len: rest });
    if (!hit) {
      st.len = reach; // wheel in the air: no force, and re-entry starts from full extension
      continue;
    }
    const len = hit.toi,
      vel = dt > 0 ? (len - st.len) / dt : 0;
    st.len = len;
    const f = suspensionForce(rest - len, vel, { k, c }) * m;
    if (f > 0) {
      body.addForceAtPoint({ x: 0, y: f, z: 0 }, { x: px, y: py, z: pz }, true);
      grounded++;
    }
  }
  // ---- throttle, brake and reverse along the chassis forward ----
  const throttle = Math.max(-1, Math.min(1, +input.throttle || 0));
  let a = 0;
  if (throttle > 0) a = accel * throttle;
  else if (throttle < 0) a = (speed > 0.3 ? brake : reverse) * throttle;
  if (a) body.addForce({ x: fwd.x * a * m, y: 0, z: fwd.z * a * m }, true);
  // ---- steering: a velocity-scaled yaw rate, inverted when reversing; pitch and roll stay with the springs ----
  const steer = Math.max(-1, Math.min(1, +input.steer || 0)),
    av = body.angvel(),
    want = steer * turn * Math.min(1, Math.abs(speed) / 6) * (speed < -0.3 ? -1 : 1);
  body.setAngvel({ x: av.x, y: av.y + (want - av.y) * Math.min(1, dt * 10), z: av.z }, true);
  // ---- lateral grip: bleed off sideways velocity so it corners instead of sliding ----
  const lat = v.x * right.x + v.z * right.z;
  if (lat) {
    const g = Math.min(1, dt * grip);
    body.setLinvel({ x: v.x - right.x * lat * g, y: v.y, z: v.z - right.z * lat * g }, true);
  }
  return { speed, grounded };
}

// ---- browser wiring (everything below runs only after initStreetMode(ctx)) ----

let ctx = null,
  phys = null,
  THREE = null,
  COMMON = null,
  modsRef = null,
  body = null, // the live Rapier body: the walk capsule or the drive chassis
  rig = null, // the drive suspension memory { susp: [] }
  mesh = null, // the auto-rickshaw visual, built lazily on the first drive
  camPos = null, // the smoothed chase-camera position in drive
  look3 = null, // a reused THREE.Vector3 for the camera focus
  audio = null, // the horn's Web Audio context, built on first use
  keys = new Set(), // movement keys held right now
  drag = null, // the pointer drag that turns the walk view
  gen = 0, // enter/leave generation: an enter*() still awaiting its WASM load aborts when this moves
  readyPromise = null; // the shared one-time phys.ready() so concurrent enters cannot build two worlds
const state = createStreetState();

export const onModeChange = state.onModeChange;
export const getMode = () => state.mode;

// The shared one-time phys.ready(): concurrent enters await the same WASM load instead of building two worlds,
// and a rejection clears readyPromise so the next entry retries instead of failing forever.
const ensureReady = () => (readyPromise ??= phys.ready().catch((e) => { readyPromise = null; throw e; }));

// Save ctx and attach the lazy physics to the engine's cell hooks: cell metadata is recorded from now on, but
// no Rapier import happens here — the WASM world is created only when .ready() is first awaited on entry.
export async function initStreetMode(c) {
  ctx = c;
  const [H, G, T, M] = await Promise.all([
    import('../../hooks.js'),
    import('../../glsl.js'),
    import('three'),
    import('../../mods.js').catch(() => null),
  ]);
  COMMON = G.COMMON;
  THREE = T;
  modsRef = M && M.mods;
  const E = ctx.E;
  phys = createLazyPhysics({ cellHooks: H.hooks, grid: { GX: E.GX, GY: E.GY, S: E.S }, radius: 140 });
  listen();
}

// The mod update: steps the physics and moves the camera, only while a street mode is on. The frame order is the
// physics.js gotcha exactly — syncCarpet(px, pz) -> step(dt) -> raycastDown(...) — so freshly streamed building
// boxes are visible to the suspension rays in the same tick they appear.
export function updateStreetMode(dt, eye) {
  if (state.mode === 'off' || !body || !phys?.world || !ctx) return;
  const t = body.translation();
  phys.syncCarpet(t.x, t.z);
  phys.step(dt);
  if (state.mode === 'walk') stepWalk(dt);
  else stepDrive(dt);
}

export async function enterWalk() {
  if (!ctx) return getMode();
  if (state.mode === 'walk') {
    leave();
    return getMode();
  }
  const myGen = ++gen; // this entry's generation: a newer enter/leave while the WASM loads cancels this one
  try {
    if (body) dropBody(); // switching straight over from drive
    await ensureReady(); // the one-time ~4 MB WASM load (ADR-009): map and fly never pay it
    if (myGen !== gen || !ctx) return getMode(); // superseded while loading: abort without spawning or touching C.pilot
    const { C } = ctx;
    if (modsRef?.bird?.flying?.()) modsRef.bird.leave(); // the bird yields the camera (the ui does this too)
    C.stop?.();
    // prime the query pipeline so the spawn probe sees the fresh colliders (syncCarpet -> step -> raycastDown)
    phys.syncCarpet(C.t.x, C.t.z);
    phys.step(1 / 60);
    const spot = clampWalkSpawn(phys, C.t.x, C.t.z),
      R = phys.R;
    body = phys.world.createRigidBody(
      R.RigidBodyDesc.dynamic()
        .setTranslation(spot.x, spot.y + CAP_HALF + CAP_R + 0.05, spot.z)
        .lockRotations(), // stands upright: no tipping, no spinning
    );
    phys.world.createCollider(R.ColliderDesc.capsule(CAP_HALF, CAP_R).setFriction(0.2).setRestitution(0), body);
    state.yaw = C.yaw; // keep facing the way the map camera looked
    state.pitch = 0;
    state.bob = 0;
    C.hold?.(0.7); // ease the camera down from the map view
    C.pilot = pilot; // the map controls stand aside (js/controls.js)
    state.set('walk');
  } catch (e) {
    console.error('street-mode walk:', (e && e.message) || e);
  }
  return getMode();
}

export async function enterDrive() {
  if (!ctx) return getMode();
  if (state.mode === 'drive') {
    leave();
    return getMode();
  }
  const myGen = ++gen; // this entry's generation: a newer enter/leave while the WASM loads cancels this one
  try {
    if (body) dropBody(); // switching straight over from walk
    await ensureReady();
    if (myGen !== gen || !ctx) return getMode(); // superseded while loading: abort without spawning or touching C.pilot
    const { C } = ctx;
    if (modsRef?.bird?.flying?.()) modsRef.bird.leave();
    C.stop?.();
    phys.syncCarpet(C.t.x, C.t.z);
    phys.step(1 / 60);
    const spot = clampWalkSpawn(phys, C.t.x, C.t.z),
      R = phys.R,
      yaw = C.yaw;
    body = phys.world.createRigidBody(
      R.RigidBodyDesc.dynamic()
        .setTranslation(spot.x, spot.y + 1.4, spot.z)
        .setRotation(yawQuat(yaw)) // local -Z (forward) faces the way the camera looks
        .setLinearDamping(0.4)
        .setAngularDamping(2.2),
    );
    phys.world.createCollider(
      R.ColliderDesc.cuboid(CHASSIS.hx, CHASSIS.hy, CHASSIS.hz)
        .setDensity(CHASSIS.density)
        .setFriction(0.6)
        .setRestitution(0.1),
      body,
    );
    rig = { susp: [] };
    state.yaw = yaw;
    state.pitch = 0;
    state.speed = 0;
    camPos = null; // the chase camera snaps in behind on the first frame
    rickshaw().visible = true;
    C.hold?.(0.7);
    C.pilot = pilot;
    state.set('drive');
  } catch (e) {
    console.error('street-mode drive:', (e && e.message) || e);
  }
  return getMode();
}

// Remove the live body from the Rapier world and hide the rickshaw; the carpet and the world itself stay, so the
// next entry is instant.
function dropBody() {
  if (body && phys?.world) {
    try {
      phys.world.removeRigidBody(body);
    } catch {}
  }
  body = null;
  rig = null;
  if (mesh) mesh.visible = false;
  keys.clear();
  drag = null;
  camPos = null;
}

export function leave() {
  gen++; // cancel any enter*() still awaiting the WASM load: it aborts at its generation check, even while the mode still reads 'off'
  if (state.mode === 'off' || !ctx) return getMode();
  const { C } = ctx,
    t = body ? body.translation() : { x: C.t.x, y: 0, z: C.t.z },
    yaw = state.yaw;
  dropBody();
  C.pilot = null;
  // Glide the map camera back to where the player stands — same spot, same heading, up and back — so the return
  // is a smooth pull-back, never a teleport: C.hold captures the street pose and C.set lands the map view, and
  // the controls' own settle() blends between them over the next second.
  C.hold?.(1.1);
  C.set({ x: t.x, z: t.z, y: 0, d: 70, yaw, pit: 0.5 });
  state.set('off');
  return getMode();
}

// While C.pilot is set the map controls stand aside (js/controls.js) and this runs inside C.update each tick,
// after updateStreetMode has placed the camera. All that is left here is the renderer focus: C.t and C.d tell
// js/engine.js where to stream, where the sharpest shadows fall and how near the near plane may come.
function pilot() {
  const { C, E } = ctx,
    c = E.camera;
  look3 ||= new THREE.Vector3();
  c.getWorldDirection(look3);
  C.t.set(c.position.x + look3.x * 40, Math.max(0, c.position.y + look3.y * 40), c.position.z + look3.z * 40);
  C.d = 60;
}

// ---- the two modes, per frame ----

function stepWalk(dt) {
  const cam = ctx.E.camera,
    t = body.translation(),
    v = body.linvel(),
    on = (...ks) => (ks.some((k) => keys.has(k)) ? 1 : 0),
    f = on('w', 'arrowup') - on('s', 'arrowdown'),
    r = on('d', 'arrowright') - on('a', 'arrowleft'),
    vel = walkVelocity({ f, r }, state.yaw, { sprinting: keys.has('shift') });
  // The horizontal velocity is driven and the vertical is left to gravity: real Rapier collision stops and
  // slides the capsule against every building box the carpet has streamed in.
  body.setLinvel({ x: vel.x, y: v.y, z: vel.z }, true);
  const speed = Math.hypot(vel.x, vel.z);
  state.speed = speed;
  // a gentle sinusoidal head-bob while moving, its phase locked to the distance walked
  if (speed > 0.1) state.bob += dt * (3.5 + speed * 1.1);
  const bob = speed > 0.1 ? Math.sin(state.bob * 2) * 0.03 * Math.min(1, speed / WALK) : 0;
  // the eye rides 1.65 m above the feet — capsule centre + 0.75 — plus the bob
  const eyeY = t.y + EYE + bob,
    cp = Math.cos(state.pitch),
    fx = -Math.sin(state.yaw) * cp,
    fy = Math.sin(state.pitch),
    fz = -Math.cos(state.yaw) * cp;
  cam.position.set(t.x, eyeY, t.z);
  cam.up.set(0, 1, 0);
  cam.lookAt(t.x + fx, eyeY + fy, t.z + fz);
}

function stepDrive(dt) {
  const cam = ctx.E.camera,
    t = body.translation(),
    q = body.rotation(),
    on = (...ks) => (ks.some((k) => keys.has(k)) ? 1 : 0),
    res = stepChassis(
      phys,
      body,
      rig,
      { throttle: on('w', 'arrowup') - on('s', 'arrowdown'), steer: on('a', 'arrowleft') - on('d', 'arrowright') },
      dt,
    );
  state.speed = Math.abs(res.speed);
  const f = rotateBy(q, 0, 0, -1);
  state.yaw = Math.atan2(-f.x, -f.z); // the chassis heading, for the map view leave() returns to
  if (state.horn > 0) state.horn = Math.max(0, state.horn - dt);
  // the chase camera: ~5.8 m behind and 2.4 m above the chassis, smoothed, looking ahead of it
  const want = { x: t.x - f.x * 5.8, y: t.y + 2.4, z: t.z - f.z * 5.8 };
  if (!camPos) camPos = { ...want };
  else {
    const k = 1 - Math.exp(-dt * 3.5);
    camPos.x += (want.x - camPos.x) * k;
    camPos.y += (want.y - camPos.y) * k;
    camPos.z += (want.z - camPos.z) * k;
  }
  camPos.y = Math.max(camPos.y, 0.8);
  cam.position.set(camPos.x, camPos.y, camPos.z);
  cam.up.set(0, 1, 0);
  cam.lookAt(t.x + f.x * 4, t.y + 1.0, t.z + f.z * 4);
  // the visual rides the body exactly
  const m = rickshaw();
  m.position.set(t.x, t.y, t.z);
  m.quaternion.set(q.x, q.y, q.z, q.w);
}

// ---- input (active only while a street mode is on; the map's own listeners stand aside via C.pilot) ----

function listen() {
  const el = ctx.E.renderer?.domElement || document.getElementById('c'),
    typing = (e) => /INPUT|TEXTAREA|SELECT|DIALOG/.test(e.target.tagName) || e.metaKey || e.ctrlKey || e.altKey;
  addEventListener('keydown', (e) => {
    if (state.mode === 'off' || typing(e)) return;
    const k = e.key.toLowerCase();
    if (k === ' ' && e.target.tagName === 'BUTTON') return; // a focused button keeps its space
    if (!/^(wasd|arrow\w+|shift|h| )$/.test(k)) return;
    if (k === ' ' || k.startsWith('arrow')) e.preventDefault();
    if ((k === 'h' || k === ' ') && !e.repeat) horn();
    keys.add(k);
  });
  addEventListener('keyup', (e) => keys.delete(e.key.toLowerCase()));
  addEventListener('blur', () => keys.clear());
  // pointer drag turns the walk view (drive keeps its chase camera)
  el.addEventListener('pointerdown', (e) => {
    if (state.mode !== 'walk') return;
    drag = { id: e.pointerId, x: e.clientX, y: e.clientY };
    try {
      el.setPointerCapture(e.pointerId);
    } catch {}
  });
  el.addEventListener('pointermove', (e) => {
    if (!drag || e.pointerId !== drag.id) return;
    const dx = e.clientX - drag.x,
      dy = e.clientY - drag.y;
    drag.x = e.clientX;
    drag.y = e.clientY;
    state.yaw -= dx * 0.0045;
    state.pitch = Math.max(-1.2, Math.min(1.2, state.pitch - dy * 0.003));
  });
  const up = (e) => {
    if (drag && e.pointerId === drag.id) drag = null;
  };
  el.addEventListener('pointerup', up);
  el.addEventListener('pointercancel', up);
}

// The auto-rickshaw horn: a tiny dual-tone "pee-pee" over Web Audio, only while the Sound mod is on. Optional:
// muted, blocked or absent audio never throws and never interrupts the drive.
function horn() {
  state.horn = 0.3;
  try {
    if (!modsRef?.sound?.playing) return;
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    audio ||= new AC();
    if (audio.state === 'suspended') audio.resume().catch(() => {});
    const t0 = audio.currentTime;
    for (const [f, at] of [
      [392, 0],
      [466, 0.1],
    ]) {
      const o = audio.createOscillator(),
        g = audio.createGain();
      o.type = 'square';
      o.frequency.value = f;
      g.gain.setValueAtTime(0.0001, t0 + at);
      g.gain.exponentialRampToValueAtTime(0.06, t0 + at + 0.012);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + at + 0.17);
      o.connect(g).connect(audio.destination);
      o.start(t0 + at);
      o.stop(t0 + at + 0.19);
    }
  } catch {}
}

// ---- the auto-rickshaw visual ----

// The procedural auto-rickshaw: a dark chassis under a bright Gaya yellow-green roof with three wheels, built
// once on the first drive entry, hidden whenever the mode is not drive, and shaded with the engine's own light
// model (mat() + COMMON + lit(), wrapped in moving() so the TAA forgets it quickly). Zero THREE.Lights; the
// mesh joins scene only, never shadowScene. Local -Z is forward, matching the physics body.
function rickshaw() {
  if (mesh) return mesh;
  const VS = `
varying vec3 vP, vN;
void main() {
  vec4 w = modelMatrix * vec4(position, 1.);
  vP = w.xyz;
  vN = normalize(mat3(modelMatrix) * normal);
  gl_Position = projectionMatrix * viewMatrix * w;
}
`;
  const FS = `
uniform vec3 uPaint;
varying vec3 vP, vN;
void main() {
  vec3 N = normalize(vN);
  N *= dot(N, uCam - vP) < 0. ? -1. : 1.;
  vec3 o = lit(uPaint, N, vP, 0.55, 0.0, 0.04, 0.9);
  gl_FragColor = vec4(max(o, vec3(0.0)), 1.0);
}
`;
  const paint = (hex) => ctx.E.moving(ctx.E.mat(VS, COMMON + FS, { uPaint: { value: new THREE.Color(hex) } })),
    DARK = paint(0x2a2d33),
    YELLOW = paint(0xd8b42a),
    GREEN = paint(0x7a9c2e),
    GLASS = paint(0x1a2228),
    g = new THREE.Group();
  g.name = 'street auto-rickshaw';
  const box = (mat, hx, hy, hz, x, y, z) => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(hx * 2, hy * 2, hz * 2), mat);
    m.position.set(x, y, z);
    g.add(m);
  };
  box(DARK, 0.72, 0.22, 1.3, 0, -0.18, 0); // the chassis pan, low between the wheels
  box(YELLOW, 0.68, 0.3, 0.85, 0, 0.28, 0.35); // the passenger cabin, rear-biased (forward is -Z)
  box(GREEN, 0.74, 0.07, 1.05, 0, 0.62, 0.3); // the bright roof over the cabin
  box(YELLOW, 0.6, 0.26, 0.42, 0, 0.22, -0.95); // the driver's nose
  box(GLASS, 0.55, 0.24, 0.05, 0, 0.42, -0.72); // the windscreen
  const wheel = (x, z) => {
    const m = new THREE.Mesh(new THREE.CylinderGeometry(0.26, 0.26, 0.14, 12), DARK);
    m.rotation.z = Math.PI / 2;
    m.position.set(x, -0.62, z); // at the equilibrium ride height these touch the ground
    g.add(m);
  };
  wheel(0, -1.0);
  wheel(-0.62, 0.85);
  wheel(0.62, 0.85); // one front, two rear
  g.visible = false;
  ctx.E.scene.add(g);
  mesh = g;
  return g;
}
