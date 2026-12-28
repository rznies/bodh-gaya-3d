// WO-019 (Tier 2B, issue #16, ADR-009): the playable street level of Bodh Gaya — a Walk mode on a Rapier capsule
// and a Drive mode in a spring-suspended auto-rickshaw, both running on the lazy moving-carpet physics of
// physics.js (WO-018). WO-027 (playtest bug-fix blitz) fixed the WASD key regex (isStreetKey), trapped spawns
// inside hand-made landmarks (safeStreetSpawn keep-out discs), driving across the Muchalinda Lotus Pond
// (clampOutOfWater), the low chase camera (7.6 m back, 3.2 m up, plus a pointer-drag driveOrbit), the blocky
// rickshaw visual, and the horn, which now always plays on h / b / space. WO-032 (Tier 3A wave 1) added the
// juice and the telemetry: the pure computeEnginePitch/headingDegreesFromYaw curves, getTelemetry()/triggerHorn()
// for the corner HUD (WO-033), the dynamic FOV pull in stepDrive (restored on leave so map and fly never keep
// it), the glowing uBrake tail lights, the quiet 2-stroke Web Audio purr and the pooled rear-wheel dust puffs.
// Like physics.js and live-weather.js this module is pure at load: zero static imports
// apart from physics.js itself (which is pure too) and no DOM, so `node --test js/extras/bodhgaya/street-mode.test.mjs`
// runs it directly. Everything browser-shaped (THREE, the engine's mat/scene/camera, the COMMON shader chunk, the
// cell hooks, the sound mod, CITY) arrives through initStreetMode(ctx) — by injection or lazy dynamic import — and the
// ~4 MB Rapier WASM itself loads only when phys.ready() is first awaited on a Walk/Drive entry, so map and fly
// users never pay for it (ADR-009).
//
//   suspensionForce(compression, compressionVel, { k, c })   the clamped spring-damper curve (pure)
//   createStreetState()                                       mode machine + yaw/pitch/bob/horn/speed (pure)
//   walkVelocity(move, yaw, { walk, sprint, sprinting })      keyed move -> scene velocity, speed-clamped (pure)
//   mergeWalkInput(kb, mob) / mergeDriveInput(kb, mob)        WO-049: keyboard + touch input merged, clamped to
//                                                             [-1, 1] — a held key wins, touch fills in (pure)
//   rotateBy(q, x, y, z)                                      quaternion rotation of a local vector (pure)
//   isStreetKey(k)                                            the street-key test: WASD/arrows/shift/horn (pure)
//   clampWalkSpawn(phys, x, z)                                a safe capsule spawn, pushed out of buildings (WASM)
//   safeStreetSpawn(x, z, phys, { raw })                      clampWalkSpawn + hero-monument keep-out nudges
//                                                             (WO-041: raw skips only the Mahabodhi disc)
//   inMahabodhiCourtyard(x, z)                                the Mahabodhi keep-out disc test (pure, WO-041)
//   safeDriveSpawn(x, z, phys, opts)                          WO-059: a safe rickshaw spawn — never inside the
//                                                             East Corridor stalls, the sacred courtyard or a pond
//   isCorridorOrSacred(x, z, ponds?)                          WO-059: the drive-spawn rejection test (pure)
//   isRaining(weatherNow)                                     WO-059: the rain > 0.15 test on mods.weather.now (pure)
//   dustColorForWeather(weatherNow)                           WO-059: { colorHex, isWet } puff tint for the weather (pure)
//   dustColorForSurface({ x, z, rain, surface })             WO-074: { colorHex, opacity, isWet } puff tint for one
//                                                             ground point — rain spray first, then the Falgu sandbar
//                                                             x-range, else pale road dust; baked per-particle (pure)
//   clampOutOfWater(x, z, ponds)                              a scene point pushed out of a pond to its bank (pure)
//   pickSafeExit(x, z, yaw, phys, opts)                       WO-049: a safe step-out beside the parked rickshaw
//                                                             — driver side first, then left/behind/wider (pure)
//   computeEnginePitch(speedMs)                               the 2-stroke purr: 52 Hz idle -> 155 Hz at 12 m/s (pure)
//   passengerPaletteFor(passenger)                            WO-061: the seated passenger's route palette (pure)
//   isOffRoad(surface, speedKmh, opts)                        WO-061: the bumpy-ground speed check (pure)
//   headingDegreesFromYaw(yaw)                                scene yaw -> compass degrees [0, 360) (pure)
//   stepChassis(phys, body, rig, input, dt, opts)             4-corner raycast suspension + drive forces (WASM)
//   CHASSIS                                                   the auto-rickshaw rig constants shared by both
//
//   initStreetMode(ctx)        save ctx, attach the lazy physics to the engine's cell hooks (no Rapier yet)
//   updateStreetMode(dt, eye)  step physics + move the camera, only while mode !== 'off'
//   enterWalk() / enterDrive() async: load Rapier on first use, spawn the body, take the camera (C.pilot)
//   leave()                    release C.pilot, drop the body, glide the map camera back to the player
//   getMode() / onModeChange   the mode and its listeners, like bird.onChange
//   getTelemetry()             the WO-033 HUD snapshot: mode, position, speed, heading, braking, horn
//   triggerHorn()              the HUD pill's clickable horn button, same horn() as the h / b / space keys
//   setMobileInput(next) / getMobileInput()   WO-049: the WO-050 mobile touch feed — clamped, safe in any
//                              mode, reset by null/{} and cleared by leave()
//   getFares()                 WO-038: the pilgrim fare shift instance (null until the dynamic import lands)
//   startWalkAt(pt) / startDriveAt(pt)   WO-038: Activities-menu teleports — enter Walk/Drive spawned at a
//                              chosen scene point { x, z, yaw } instead of the map camera's focus
//                              WO-041: startWalkAt raises { raw: true } inside the Mahabodhi courtyard
//
// WO-038 (Tier 3B wave 2) wired the Tier 3B systems in through optional dynamic imports inside
// initStreetMode (a failed import leaves that system silently off, and the load stays pure): the traffic
// sim's setPlayerObstacle yield hook plus resolveTrafficBump recoil with a micro camera shake in stepDrive,
// the createFareShift step()/onBump() fare engine, and material footsteps on stride zero-crossings in
// stepWalk. leave()/dropBody() clear the player obstacle so the AI traffic resumes on the map and in flight.
//
// WO-041 (Tier 4A wave 2) added the raw courtyard teleport for Walk the Seven Weeks: startWalkAt() raises
// { raw: true } when the explicit Activities point lies inside the Mahabodhi keep-out disc, and
// safeStreetSpawn(..., { raw }) then skips that one disc's nudge — so the player stands on the inner east
// walkway [830, 232.6] among the Seven Weeks shrines instead of being pushed back out to the east street.
// The Great Buddha and Muchalinda pond discs, the clampWalkSpawn() building clamp and the default
// enterWalk()/enterDrive() map spawns (the Walk/Drive buttons and G/V) are all exactly as before.
//
// WO-049 (Tier 4D) fixed the G-from-Drive step-out that spawned the walk capsule inside dark roadside
// geometry (trees/stalls): enterWalk() now captures the parked chassis pose before dropBody() and, when
// there is no Activities teleport, spawns at pickSafeExit() — the first driver-side / left / behind / wider
// candidate whose safeStreetSpawn() result stays outside the rickshaw footprint (>= 1.2 m) and out of every
// pond — keeping the chassis heading so the player steps out facing the street. It also added the WO-050
// mobile touch feed: setMobileInput() stores clamped { f, r, throttle, steer, sprinting } (null/{} resets;
// leave() clears), and stepWalk()/stepDrive() merge it with the keyboard through the pure
// mergeWalkInput()/mergeDriveInput() helpers — a held key wins, otherwise the touch value drives
// seamlessly. The load stays pure: no new static imports.
//
// WO-059 (Sprint 1, issue #58) hardened every mode switch and spawn: physics.js STATIC_COLLIDERS gained the
// solid Bodhi Tree + Vajrasana enclosure box; safeDriveSpawn() keeps the rickshaw out of the East Approach
// Corridor stalls (nudged to the road mouth at 946, 232.6 facing west), the sacred courtyard and the ponds;
// the Muchalinda keep-out now spawns Walk on the north-bank ghat (786.5, 326.5) facing south over the water
// (spot.yawOverride = PI); enterWalk()/enterDrive() zero the keys, drag, touch feed, speed, braking,
// steering and the fresh body's linvel/angvel/rotation on every entry, and the chassis spawns at suspension
// rest height instead of a hard 1.4 m drop; a G press pauses the active fare (fares.pause()) and V resumes
// it (fares.resume()) while Esc still abandons it; and rain turns the rear-wheel dust into a cool, low,
// short-lived spray (isRaining/dustColorForWeather) with softened lateral grip on the wet Falgu sandbar.
//
// WO-061 (Sprint 1 Wave 2) added the observable boarding beat's visual half and honest contact scoring:
// the seated passenger group on the rickshaw's rear bench (passengerPaletteFor tints it to the active
// pilgrim route; visible while a fare is active and past 'boarding'), resolveTrafficBump hits now always
// cost comfort through fares.onContact() (even low-speed scrapes onBump() ignores) with the soft thud,
// and fast driving over the Falgu sandbar ('sand' surface) costs a gentle cooldown-guarded offroad
// penalty (isOffRoad — 'dirt' is deliberately not wired live, see its note).
//
// All positions are Scene Points (GLOSSARY.md): x = east, y = up, z = -north, metres from CITY.origin.
// The frame order follows the physics.js gotcha exactly: syncCarpet(px, pz) -> step(dt) -> raycastDown(...).
//
// WO-074 (action-tied particles): dustColorForSurface() tints every puff by the ground under its EMIT point
// — heavy/light rain spray, the warm Falgu sandbar (scene x 1250..2600, tested by x range because
// footsteps.surfaceAt() reads 'dirt' on paved town roads too), or pale Bihar road dust — baked into
// per-particle aCol (vec3) / aOp (float) attributes, so puffs already in the air NEVER retroactively
// recolour when crossing onto the sandbar. The shared pool grew 40 -> 80 (still one draw call, zero
// textures) and now also serves tiny walk footstep puffs at the stride zero-crossing (skipped on Low tier,
// ctx.E.Q?.tier === 0) and 4-6-puff bright traffic-bump contact bursts at the exact impact side; wheel
// puffs gain a speed-scaled directional push behind the rear wheels plus an extra burst when braking hard
// or steering sharply, and the flat disc edge became a soft wispy radial breakup from procedural polar
// lobes in the fragment shader (no texture2D). The headlight ground fan gained pow(1-t, 1.8) longitudinal
// AND smoothstep lateral feathering (zero hard triangle edges), a soft uNight + uRain + uWet activation
// and a very subtle angled low haze skirt for the rear chase cam. Finally stepDrive() feeds the WO-069
// lens motion blur through modsRef?.lens?.setDriveSpeed?.(state.speed * 3.6), and leave() / enterWalk() /
// dropBody() call setDriveSpeed?.(0) so motion blur never leaks into Walk, Map or Fly — every call
// optional-chained so a missing mock or module never throws.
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
// (yaw, pitch), the head-bob phase (bob), the horn pulse countdown (horn), the ground speed (speed) and the
// brake flag (braking: throttle < 0 in drive, read by the tail lights and the WO-033 HUD). set() hard-sets a
// mode, toggle() is the G/V key behaviour (pressing the active mode leaves it, the other mode switches straight
// over), leave() is Esc. Listeners on onModeChange hear every real change, like bird.onChange.
export function createStreetState() {
  const s = {
    mode: 'off',
    yaw: 0,
    pitch: 0,
    bob: 0,
    horn: 0,
    speed: 0,
    braking: false,
    onModeChange: [],
    getMode: () => s.mode,
    set(next) {
      if (next !== 'off' && next !== 'walk' && next !== 'drive')
        throw new Error(`street mode: unknown mode "${next}"`);
      if (next === s.mode) return s.mode;
      s.mode = next;
      if (next === 'off') {
        s.bob = s.horn = s.speed = 0;
        s.braking = false;
      }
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

// WO-049: one analogue input axis clamped to [-1, 1]; garbage (NaN, undefined, non-numeric) reads as 0
const clampAxis = (v) => Math.max(-1, Math.min(1, +v || 0));

// WO-049: merge one axis of the keyboard and the WO-050 mobile touch input — a held key (nonzero) wins,
// otherwise the touch value fills in seamlessly, so a touch joystick keeps working next to the WASD keys
const mergeAxis = (k, m) => {
  const kv = clampAxis(k);
  return kv !== 0 ? kv : clampAxis(m);
};

// WO-049: the Walk input { f, r, sprinting } merged from the keyboard (kb) and the touch feed (mob), each
// axis clamped to [-1, 1]; sprinting is either source. Pure: stepWalk() and node --test call it directly.
export function mergeWalkInput(kb = {}, mob = {}) {
  return {
    f: mergeAxis(kb.f, mob.f),
    r: mergeAxis(kb.r, mob.r),
    sprinting: !!(kb.sprinting || mob.sprinting),
  };
}

// WO-049: the Drive input { throttle, steer } merged the same way — a held key wins, touch fills in otherwise
export function mergeDriveInput(kb = {}, mob = {}) {
  return { throttle: mergeAxis(kb.throttle, mob.throttle), steer: mergeAxis(kb.steer, mob.steer) };
}

// The keys street mode listens for, as lowercased e.key values: the single characters w/a/s/d, the arrow keys,
// Shift, and the horn keys h, b and space. The alternation is the fix for the WO-027 showstopper: [wasd] is a
// character class matching ONE key, so the literal 4-character string 'wasd' is rejected, as is any other key.
export const isStreetKey = (k) => /^([wasd]|arrow\w+|shift|h|b| )$/.test(k);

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

// Hand-made hero monuments have no Overture building colliders in physics.js, so a Walk/Drive entry focused on
// one spawned the capsule or chassis trapped inside its pedestal or courtyard steps (WO-027). These keep-out
// discs — Scene Points, x = east, z = -north — nudge such a spawn to a fixed open street point outside:
const STREET_KEEPOUT = [
  // [centre x, centre z, radius, nudge x, nudge z]
  [787.8, 232.6, 74, 868, 232.6], // Mahabodhi Temple raised terrace -> the open east street outside the grand stairs
  [-191.4, 823.6, 28, -160, 823.6], // Great Buddha Statue circular plaza -> the open east approach outside the railing
  [786.5, 370.9, 44, 786.5, 326.5], // WO-043/WO-059: Muchalinda Sarovar surveyed water polygon -> the accessible north-bank ghat (z = 325.7..330, outside the r = 44 disc and north of the z = 329.9 water edge)
];

// WO-041: the Mahabodhi Temple disc (the first keep-out above) — the one disc an explicit raw teleport may
// stand inside: Walk the Seven Weeks spawns on the inner east walkway of the courtyard, on purpose.
const MAHABODHI_KEEPOUT = STREET_KEEPOUT[0],
  // WO-059: the Muchalinda pond disc (the third keep-out above) — its nudge also turns the walker to face
  // south (+Z) over the water to the Naga Buddha, via safeStreetSpawn()'s yawOverride
  MUCHALINDA_KEEPOUT = STREET_KEEPOUT[2];

// WO-041: is a scene point (x, z) inside the Mahabodhi Temple keep-out disc — the raised terrace precinct
// round the GLB? Pure, and derived from STREET_KEEPOUT so the disc lives in exactly one place.
export function inMahabodhiCourtyard(x, z) {
  const [cx, cz, r] = MAHABODHI_KEEPOUT;
  return Math.hypot(x - cx, z - cz) < r;
}

// A safe street spawn at scene (x, z): inside a hero-monument keep-out disc the point is nudged to that disc's
// open street target (each target is clear of every disc), then clampWalkSpawn() pushes the result out of any
// real building colliders. Returns { x, y, z } with y the surface height, exactly like clampWalkSpawn().
// WO-041: { raw: true } skips ONLY the Mahabodhi disc's nudge (the other discs and the building clamp still
// apply), so an explicit curated teleport can stand inside the courtyard; the default stays fully nudged.
// WO-059: the Muchalinda nudge also returns yawOverride = Math.PI (face +Z, south over the water to the Naga
// Buddha) — the key appears ONLY when that nudge fired, so plain { x, y, z } deep-equals stay valid.
export function safeStreetSpawn(x, z, phys, { raw = false } = {}) {
  let nx = x,
    nz = z,
    yawOverride;
  for (const disc of STREET_KEEPOUT) {
    if (raw && disc === MAHABODHI_KEEPOUT) continue;
    const [cx, cz, r, tx, tz] = disc;
    if (Math.hypot(nx - cx, nz - cz) < r) {
      nx = tx;
      nz = tz;
      if (disc === MUCHALINDA_KEEPOUT) yawOverride = Math.PI; // WO-059: face south over the pond
    }
  }
  const spot = clampWalkSpawn(phys, nx, nz);
  return yawOverride === undefined ? spot : { ...spot, yawOverride };
}

// WO-059: the East Approach Corridor stall rect (scene x 862..938, z 220..245) — a pedestrian market lane a
// rickshaw must NEVER spawn inside (it would tip into the fabric/chai stalls) — and the clear road mouth
// outside the outer archway such a spawn is nudged to instead, facing west back down the approach
const CORRIDOR_STALLS = { x0: 862, x1: 938, z0: 220, z1: 245 },
  CORRIDOR_MOUTH = { x: 946, z: 232.6, yaw: Math.PI / 2 }; // forward (-sin yaw, -cos yaw) = (-1, 0): due west

// WO-059: is a scene point inside the East Approach Corridor stall rect? Pure.
const inCorridorStalls = (x, z) =>
  x >= CORRIDOR_STALLS.x0 && x <= CORRIDOR_STALLS.x1 && z >= CORRIDOR_STALLS.z0 && z <= CORRIDOR_STALLS.z1;

// WO-059: the drive-spawn rejection test — inside the corridor stalls, inside the sacred Mahabodhi courtyard
// disc, or inside a CITY.ponds water rect (map coords [east, north, halfW, halfH]; scene z = -north). Pure;
// `ponds` defaults to the lazily imported CITY.ponds (null in node --test, so tests pass their own list).
export function isCorridorOrSacred(x, z, ponds = CITY?.ponds ?? []) {
  return inCorridorStalls(x, z) || inMahabodhiCourtyard(x, z) || clampOutOfWater(x, z, ponds).wet;
}

// WO-059: a safe DRIVE spawn at scene (x, z) — safeStreetSpawn() (keep-out discs + building clamp, signature
// untouched) plus a hard guarantee that the rickshaw never spawns inside the East Approach Corridor stalls,
// the sacred Mahabodhi courtyard or a pond:
// - corridor stall rect or courtyard -> the clear road mouth outside the outer archway (946, 232.6), returned
//   with yawOverride = PI/2 (facing west) so enterDrive() turns the chassis to match the nudge;
// - pond water -> pushed out to the nearest dry bank through clampOutOfWater() + clampWalkSpawn().
// The walk-only Muchalinda ghat yawOverride from safeStreetSpawn() is stripped: a drive spawn keeps the
// caller's yaw. Returns { x, y, z, yawOverride? } — yawOverride present only when the mouth nudge fired.
// Pure: no DOM, no THREE — node --test exercises it directly against a real Rapier world.
export function safeDriveSpawn(x, z, phys, opts = {}) {
  const ponds = opts.ponds ?? CITY?.ponds ?? [];
  let spot = safeStreetSpawn(x, z, phys, opts);
  if (spot.yawOverride !== undefined) spot = { x: spot.x, y: spot.y, z: spot.z }; // the ghat yaw is walk-only
  const w = clampOutOfWater(spot.x, spot.z, ponds);
  if (w.wet) spot = clampWalkSpawn(phys, w.x, w.z); // out of the water, onto the nearest dry bank
  if (inCorridorStalls(spot.x, spot.z) || inMahabodhiCourtyard(spot.x, spot.z)) {
    const mouth = safeStreetSpawn(CORRIDOR_MOUTH.x, CORRIDOR_MOUTH.z, phys, opts);
    return { x: mouth.x, y: mouth.y, z: mouth.z, yawOverride: CORRIDOR_MOUTH.yaw };
  }
  return spot;
}

// A scene point (x, z) pushed out of every pond. `ponds` are CITY.ponds entries [east, north, halfW, halfH] in
// MAP coordinates, so a pond centre's scene z is -north. Inside a pond rectangle plus `margin` metres the point
// is pushed out along the shallowest axis to the nearest bank edge; the returned (nx, nz) is the outward bank
// normal (unit, axis-aligned) so the caller can bleed off velocity into the water. Dry land (and an empty pond
// list) comes back untouched with wet: false.
export function clampOutOfWater(x, z, ponds, margin = 1.5) {
  for (const [east, north, halfW, halfH] of ponds || []) {
    const cz = -north, // the pond centre's scene z
      dx = x - east,
      dz = z - cz,
      px = halfW + margin - Math.abs(dx), // penetration past the east/west bank
      pz = halfH + margin - Math.abs(dz); // penetration past the north/south bank
    if (px <= 0 || pz <= 0) continue; // outside this pond (plus margin)
    if (px < pz) {
      const s = dx < 0 ? -1 : 1;
      return { x: east + s * (halfW + margin), z, wet: true, nx: s, nz: 0 };
    }
    const s = dz < 0 ? -1 : 1;
    return { x, z: cz + s * (halfH + margin), wet: true, nx: 0, nz: s };
  }
  return { x, z, wet: false, nx: 0, nz: 0 };
}

// WO-049: a safe Walk step-out beside the parked auto-rickshaw (pressing G in Drive used to spawn the
// capsule inside roadside trees/stalls). Candidates in priority order — the driver (right) side at 1.9 m,
// the left side at 1.9 m, behind at 2.4 m, then a wider right/left pair at 3.0 m — each resolved through
// safeStreetSpawn() and accepted only when the result stayed outside the rickshaw footprint (>= 1.2 m from
// the chassis centre) and out of every pond. Scene right is (cos yaw, -sin yaw) and behind is
// (+sin yaw, +cos yaw). `opts` passes through to safeStreetSpawn() ({ raw }) and may carry `ponds`
// (default: CITY.ponds once initStreetMode has loaded it, else none). Boxed in on every side, the plain
// safeStreetSpawn(x, z) fallback comes back. Pure: no DOM, no THREE — node --test exercises it directly
// against a real Rapier world.
export function pickSafeExit(x, z, yaw, phys, opts = {}) {
  const c = Math.cos(yaw),
    s = Math.sin(yaw),
    ponds = opts.ponds ?? CITY?.ponds ?? [];
  const candidates = [
    [x + c * 1.9, z - s * 1.9], // 1. right/driver side, 1.9 m perpendicular right
    [x - c * 1.9, z + s * 1.9], // 2. left side, 1.9 m perpendicular left
    [x + s * 2.4, z + c * 2.4], // 3. behind, 2.4 m along (+sin yaw, +cos yaw)
    [x + c * 3.0, z - s * 3.0], // 4. wider right, 3.0 m
    [x - c * 3.0, z + s * 3.0], // 5. wider left, 3.0 m
  ];
  for (const [cx, cz] of candidates) {
    const spot = safeStreetSpawn(cx, cz, phys, opts);
    if (Math.hypot(spot.x - x, spot.z - z) < 1.2) continue; // the clamp pushed it back inside the rickshaw
    if (clampOutOfWater(spot.x, spot.z, ponds).wet) continue; // ...or out into a pond
    return spot;
  }
  return safeStreetSpawn(x, z, phys, opts); // boxed in everywhere: the plain safe spawn fallback
}

// WO-032: the 2-stroke engine purr's pitch at a ground speed — 52 Hz at idle, rising smoothly (a smoothstep,
// so the note never jumps when pulling away or settling) to 155 Hz at 12 m/s, and capped cleanly past that.
// Pure: the Web Audio graph in stepDrive() simply follows this curve, and node --test exercises it directly.
export function computeEnginePitch(speedMs) {
  const t = Math.min(Math.max(0, +speedMs || 0) / 12, 1); // 0..1 across 0..12 m/s, clamped at both ends
  return 52 + 103 * t * t * (3 - 2 * t); // smoothstep: 52 Hz idle -> 155 Hz at 12 m/s
}

// WO-032: the scene yaw turned into compass degrees [0, 360). The scene's forward at `yaw` is
// (-sin yaw, -cos yaw) in (x = east, z = -north), so the heading is atan2(east, north) = atan2(-sin yaw, cos yaw)
// = -yaw: yaw 0 faces north (-Z) -> 0, yaw -PI/2 faces east (+X) -> 90, yaw PI faces south (+Z) -> 180 and
// yaw PI/2 faces west (-X) -> 270. Pure; getTelemetry() hands the result to the HUD.
export function headingDegreesFromYaw(yaw) {
  return (((-(+yaw || 0) * 180) / Math.PI) % 360 + 360) % 360;
}

// WO-059: is the live weather raining hard enough to turn wheel dust into spray? `weatherNow` is
// mods.weather.now ({ rain: 0..1 } — rain 0.55, storm 1); garbage or a missing reading reads as dry. Pure.
export function isRaining(weatherNow) {
  return (+weatherNow?.rain || 0) > 0.15;
}

// WO-059: the rear-wheel puff tint for the live weather — warm ochre dust (0xc29e74) when dry, a cool misty
// rain spray (0xc8d4df) once rain > 0.15, and a lighter wet-spray tint (0xd7e0e8) in heavy rain (rain > 0.4).
// Returns { colorHex, isWet }; WO-074's per-particle bake (dustColorForSurface / spawnPuff) carries the
// same behavior forward — wet spray rises lower, lives shorter and fades fainter — so wheels never throw
// tan dry-dust clouds during rain. Pure: node --test runs it.
export function dustColorForWeather(weatherNow) {
  const rain = +weatherNow?.rain || 0;
  if (rain > 0.4) return { colorHex: 0xd7e0e8, isWet: true };
  if (rain > 0.15) return { colorHex: 0xc8d4df, isWet: true };
  return { colorHex: 0xc29e74, isWet: false };
}

// WO-074: the puff tint for one ground point — heavy rain spray (rain > 0.4), light rain spray (rain >
// 0.15), the warm golden Falgu sandbar, or pale Bihar road dust. The sandbar is tested by its scene x range
// (1250..2600, the same range stepDrive() uses for wet-sand grip) and NOT by footsteps.surfaceAt(), which
// reads 'dirt' on paved town roads too; `surface` is therefore accepted for caller context but deliberately
// never consulted, and `z` rides along for the same reason. Returns { colorHex, opacity, isWet }; the
// opacity is baked into each particle's own aOp attribute at emit time. Pure: node --test runs it.
export function dustColorForSurface(o = {}) {
  const { x, z, rain, surface } = o || {}; // null-safe, like dustColorForWeather/isRaining
  const r = +rain || 0;
  if (r > 0.4) return { colorHex: 0xd7e0e8, opacity: 0.22, isWet: true };
  if (r > 0.15) return { colorHex: 0xc8d4df, opacity: 0.2, isWet: true };
  if (+x > 1250 && +x < 2600) return { colorHex: 0xd4a668, opacity: 0.34, isWet: false };
  return { colorHex: 0xb99e7c, opacity: 0.28, isWet: false };
}

// WO-061: the seated passenger's palette, matched loosely to the fare-world.js pickup-stand attire —
// maroon for the Tibetan devotees, saffron for the monastics (monk/novice/nun), cream for the Thai
// pilgrims, white for the elders/caretakers, muted blue for the students/fathers and everyone else.
// Pure: node --test exercises it directly.
export function passengerPaletteFor(passenger) {
  const p = String(passenger || '').toLowerCase();
  if (p.includes('tibetan') || p.includes('karmapa'))
    return { top: 0x7a1f2b, bottom: 0x7a1f2b, accent: 0xd4a017, hair: 0x2a1e16, shaved: false };
  if (p.includes('monk') || p.includes('novice') || p.includes('nun'))
    return { top: 0xc8690f, bottom: 0xc8690f, accent: 0xa8550c, hair: 0x8a5f42, shaved: true };
  if (p.includes('thai'))
    return { top: 0xe8e4da, bottom: 0xe8e4da, accent: 0x1f7a8c, hair: 0x2a1e16, shaved: false };
  if (p.includes('elder') || p.includes('caretaker'))
    return { top: 0xe8dfd4, bottom: 0xe8dfd4, accent: 0xc8690f, hair: 0x9a938a, shaved: false };
  return { top: 0x55677e, bottom: 0x8a6f4d, accent: 0x55677e, hair: 0x2a1e16, shaved: false }; // student/father/casual
}

// WO-061: the off-road comfort check — is this surface reading bumpy ground at a speed that rattles a
// passenger? `surfaces` defaults to the spec's ['sand', 'dirt'] and `thresholdKmh` to 26. Pure; the live
// wiring in stepDrive() feeds it the footsteps surface classifier. NOTE: that classifier reads 'dirt'
// for ALL unplotted ground (paved town roads included — it has no onRoad input out here), so stepDrive()
// narrows the live trigger to 'sand' (the genuinely bumpy Falgu sandbar and dry river beds) to keep
// smooth city streets honest; the 'dirt' branch stays available for an onRoad-aware classifier.
export function isOffRoad(surface, speedKmh, { thresholdKmh = 26, surfaces = ['sand', 'dirt'] } = {}) {
  return +speedKmh > thresholdKmh && surfaces.includes(surface);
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
  CITY = null, // CITY.ponds, lazily imported in initStreetMode so the load stays pure
  body = null, // the live Rapier body: the walk capsule or the drive chassis
  rig = null, // the drive suspension memory { susp: [] }
  mesh = null, // the auto-rickshaw visual, built lazily on the first drive
  camPos = null, // the smoothed chase-camera position in drive
  driveOrbit = 0, // the drive chase-camera yaw offset from pointer drags (reset on enterDrive)
  look3 = null, // a reused THREE.Vector3 for the camera focus
  audio = null, // the Web Audio context shared by the horn and the engine purr, built on first use
  baseFov = null, // WO-032/043: the camera's own FOV, saved on drive entry and restored by restoreFov() on leave (null until saved, so enterDrive's ??= captures it exactly once per session)
  brakeMat = null, // WO-032: the shared tail-light material; stepDrive() raises its uBrake uniform while braking
  engine = null, // WO-032: the 2-stroke purr's audio graph { osc, filter, gain }, only while driving
  engineTried = false, // WO-032: one start attempt per drive session, so blocked autoplay never spams contexts
  dust = null, // WO-032/074: the pooled dust puffs (wheel spray, walk footsteps, bump bursts), built lazily on first use
  dustAcc = 0, // WO-032: seconds since the last dust puff was emitted
  dustSide = 0, // WO-032: which rear wheel puffs next — 0 left, 1 right; they alternate
  burstAcc = 0, // WO-074: seconds since the last hard-braking / sharp-steering wheel burst
  scratchCol = null, // WO-074: lazy browser-only THREE.Color scratch for hexRgb() (node --test never calls it)
  simRef = null, // WO-038: the traffic sim module (cars + setPlayerObstacle), dynamically imported in initStreetMode
  bumpRef = null, // WO-038: resolveTrafficBump from traffic-bump.js
  fares = null, // WO-038: the pilgrim fare shift instance from fares.js
  footsteps = null, // WO-038: the procedural footstep synth from footsteps.js
  footstepsMod = null, // WO-038: the footsteps module itself (surfaceAt + BODHGAYA_SURFACES)
  stepPhase = 0, // WO-038: the previous frame's sin(state.bob * 2), for stride zero-crossing footsteps
  shakeT = 0, // WO-038: seconds of micro camera shake left after a traffic bump
  shakeAmp = 0, // WO-038: the shake's metre amplitude
  wheelAngle = 0, // WO-045: the shared wheel-spin angle (rad), advanced by the signed speed in stepDrive
  steerVis = 0, // WO-045: the smoothed visual steering angle of the front fork pivot
  wheels = [], // WO-045: the three wheel groups (tire + hubcap + lug bars) rickshaw() built
  frontPivot = null, // WO-045: the steering pivot group carrying the front fork, mudguard and front wheel
  contactBlob = null, // WO-045: the soft ground contact-shadow mesh on scene (never shadowScene)
  passengerGroup = null, // WO-061: the seated passenger group inside the rickshaw cabin (built by rickshaw())
  passengerMats = null, // WO-061: the passenger's own paint materials { top, bottom, accent, skin, hair }
  passengerRouteId = null, // WO-061: the route whose palette the passenger currently wears
  keys = new Set(), // movement keys held right now
  mobileInput = { f: 0, r: 0, throttle: 0, steer: 0, sprinting: false }, // WO-049: the WO-050 touch feed
  drag = null, // the pointer drag that turns the walk view or orbits the drive chase camera
  gen = 0, // enter/leave generation: an enter*() still awaiting its WASM load aborts when this moves
  readyPromise = null; // the shared one-time phys.ready() so concurrent enters cannot build two worlds
const state = createStreetState();

export const onModeChange = state.onModeChange;
export const getMode = () => state.mode;

// WO-032: the clean telemetry snapshot for the corner HUD (WO-033). While a street mode is live it reads the
// live body and state; when the mode is off (or no body exists yet) it returns a zeroed 'off' snapshot, so the
// HUD can poll it unconditionally every frame without guarding. Positions are Scene Points; speedMs is the
// ground speed, speedKmh its km/h, headingDeg the compass heading of state.yaw, braking the throttle < 0 flag
// and horn whether the horn pulse is still sounding.
export function getTelemetry() {
  if (state.mode === 'off' || !body)
    return { mode: 'off', x: 0, y: 0, z: 0, speedMs: 0, speedKmh: 0, headingDeg: 0, braking: false, horn: false };
  const t = body.translation(),
    speedMs = state.speed || 0;
  return {
    mode: state.mode,
    x: t.x,
    y: t.y,
    z: t.z,
    speedMs,
    speedKmh: speedMs * 3.6,
    headingDeg: headingDegreesFromYaw(state.yaw),
    braking: !!state.braking,
    horn: state.horn > 0,
  };
}

// WO-032: the HUD pill's clickable Horn button calls this instead of reaching into the key handling — the same
// horn() as the h / b / space keys. Drive only (WO-045: matches the WO-043 keydown guard), never an invisible
// honk on foot or on the map, where there is no rickshaw to honk.
export function triggerHorn() {
  if (state.mode !== 'drive') return;
  horn();
}

// WO-049: the WO-050 mobile touch controls feed their state in here — { f, r } for Walk, { throttle, steer }
// for Drive, sprinting for both — every field clamped to [-1, 1] and merged with the keyboard inside
// stepWalk()/stepDrive() by mergeWalkInput()/mergeDriveInput(). Passing null or {} resets every field to
// zero; a partial object zeroes the fields it does not mention. Safe to call in any mode (including 'off'
// before initStreetMode), and leave() clears it so a stale touch never drives the next session. Returns a
// copy of the clamped state.
export function setMobileInput(next = null) {
  const n = next || {};
  mobileInput = {
    f: clampAxis(n.f),
    r: clampAxis(n.r),
    throttle: clampAxis(n.throttle),
    steer: clampAxis(n.steer),
    sprinting: !!n.sprinting,
  };
  return { ...mobileInput };
}

// WO-049: a copy of the current touch input, for the WO-050 controls and the tests
export function getMobileInput() {
  return { ...mobileInput };
}

// WO-038: the pilgrim fare shift instance (null until initStreetMode's dynamic import lands) — the HUD and
// the Activities menu read getActive() / start() / onEvent() through it.
export function getFares() {
  return fares;
}

// WO-038: Activities-menu teleports — enter Walk/Drive spawned at a chosen scene point (a fare pickup, the
// Mahabodhi East Gate, the Falgu sandbar) instead of the map camera's focus. `respawn` re-spawns in place
// when the mode is already active, where the plain enter*() would toggle straight back off.
// WO-041: an explicit walk teleport inside the Mahabodhi courtyard — Walk the Seven Weeks on the inner east
// walkway [830, 232.6] — stands where it is put: raw skips the temple keep-out disc's nudge back to the east
// street (the other discs and the clampWalkSpawn building clamp still apply). The Activities dispatcher in
// game-hud.js forwards only { x, z, yaw }, so the courtyard test raises raw here; a direct caller may also
// pass { raw: true }. Map Walk/Drive (enterWalk()/enterDrive() with no `at`) and startDriveAt() keep the
// default safeStreetSpawn() behaviour exactly as before.
export function startWalkAt(pt = {}) {
  const raw =
    pt.raw === true || (Number.isFinite(pt.x) && Number.isFinite(pt.z) && inMahabodhiCourtyard(pt.x, pt.z));
  return enterWalk({ respawn: true, at: pt, raw });
}

export function startDriveAt(pt = {}) {
  return enterDrive({ respawn: true, at: pt });
}

// The shared one-time phys.ready(): concurrent enters await the same WASM load instead of building two worlds,
// and a rejection clears readyPromise so the next entry retries instead of failing forever.
const ensureReady = () => (readyPromise ??= phys.ready().catch((e) => { readyPromise = null; throw e; }));

// WO-059: a mode switch never carries stale input over — no held keys, no pointer drag, no touch feed, no
// residual speed/brake/steering — so a rickshaw NEVER creeps on spawn without fresh throttle and a walk
// capsule never inherits a stale push. Called by enterWalk()/enterDrive() on every entry (respawns included).
function resetInputState() {
  keys.clear();
  drag = null;
  setMobileInput(null);
  state.speed = 0;
  state.braking = false;
  steerVis = 0;
}

// Save ctx and attach the lazy physics to the engine's cell hooks: cell metadata is recorded from now on, but
// no Rapier import happens here — the WASM world is created only when .ready() is first awaited on entry.
export async function initStreetMode(c) {
  ctx = c;
  const [H, G, T, M, CI] = await Promise.all([
    import('../../hooks.js'),
    import('../../glsl.js'),
    import('three'),
    import('../../mods.js').catch(() => null),
    import('../../city.js'), // pure data (CITY.ponds); dynamic so node --test never loads it
  ]);
  COMMON = G.COMMON;
  THREE = T;
  modsRef = M && M.mods;
  CITY = CI.CITY;
  // WO-038 (Tier 3B): the traffic yield hook, the bump resolver, the fare shift and the footsteps — all
  // dynamic and all optional: a failed import (offline, tests) leaves that system silently off, and none of
  // them is paid for at load (node --test never calls initStreetMode).
  const [SIM, BUMP, FARES, STEPS] = await Promise.all([
    import('../../traffic/sim.js').catch(() => null),
    import('./traffic-bump.js').catch(() => null),
    import('./fares.js').catch(() => null),
    import('./footsteps.js').catch(() => null),
  ]);
  simRef = SIM;
  bumpRef = BUMP?.resolveTrafficBump ?? null;
  if (FARES?.createFareShift) fares = FARES.createFareShift();
  if (STEPS?.createFootsteps) {
    footstepsMod = STEPS;
    // WO-045: wire the #snd Sound toggle into the footsteps (the isMuted option WO-043 added), so a muted
    // walk stays silently silent exactly like the muted engine purr
    footsteps = STEPS.createFootsteps({ isMuted: () => (modsRef?.sound ? !modsRef.sound.playing : false) });
  }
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

export async function enterWalk(opts = {}) {
  if (!ctx) return getMode();
  if (state.mode === 'walk' && !opts.respawn) {
    leave();
    return getMode();
  }
  const myGen = ++gen; // this entry's generation: a newer enter/leave while the WASM loads cancels this one
  // WO-049: pressing G in Drive steps out of the parked rickshaw — capture its pose BEFORE dropBody()
  // removes the chassis, so the walk capsule can spawn beside it instead of inside roadside geometry
  const fromDrive = state.mode === 'drive' && !!body,
    exitPose = fromDrive ? { ...body.translation(), yaw: state.yaw } : null;
  try {
    if (body) {
      // WO-059: switching straight over from Drive PAUSES the active Pilgrim Fare BEFORE the chassis drops
      // (WO-043 used to stop it) — pressing G steps out on foot while the meter waits, and V resumes it
      if (state.mode === 'drive') fares?.pause?.();
      dropBody();
    }
    await ensureReady(); // the one-time ~4 MB WASM load (ADR-009): map and fly never pay it
    if (myGen !== gen || !ctx) return getMode(); // superseded while loading: abort without spawning or touching C.pilot
    resetInputState(); // WO-059: no stale keys, drag, touch feed, speed or steering carries into the new mode
    modsRef?.lens?.setDriveSpeed?.(0); // WO-074: stepping out on foot kills the drive motion blur instantly
    const { C } = ctx,
      at = opts.at && Number.isFinite(opts.at.x) && Number.isFinite(opts.at.z) ? opts.at : null;
    if (modsRef?.bird?.flying?.()) modsRef.bird.leave(); // the bird yields the camera (the ui does this too)
    C.stop?.();
    // WO-049: a G press in Drive with no Activities teleport steps out beside the parked chassis — prime the
    // query pipeline around IT, so pickSafeExit() probes the colliders actually next to the rickshaw
    const stepOut = fromDrive && !at,
      px = stepOut ? exitPose.x : at ? at.x : C.t.x,
      pz = stepOut ? exitPose.z : at ? at.z : C.t.z;
    // prime the query pipeline so the spawn probe sees the fresh colliders (syncCarpet -> step -> raycastDown);
    // a WO-038 teleport primes around its target instead of the old map focus
    phys.syncCarpet(px, pz);
    phys.step(1 / 60);
    // WO-041: raw applies only to an explicit `at` teleport (startWalkAt) — the map-focus spawn keeps every nudge
    const spot = stepOut
        ? pickSafeExit(exitPose.x, exitPose.z, exitPose.yaw, phys)
        : safeStreetSpawn(px, pz, phys, { raw: opts.raw === true && at !== null }),
      R = phys.R,
      // WO-049: a step-out keeps the rickshaw's heading, so the player faces the street it parked along;
      // any other spawn keeps facing the way the map camera looked. WO-059: a keep-out nudge that moved the
      // spot (the Muchalinda ghat) overrides both — the player looks south over the pond, never at a wall
      yaw = spot.yawOverride ?? (stepOut ? exitPose.yaw : at && Number.isFinite(at.yaw) ? at.yaw : C.yaw);
    body = phys.world.createRigidBody(
      R.RigidBodyDesc.dynamic()
        .setTranslation(spot.x, spot.y + CAP_HALF + CAP_R + 0.05, spot.z)
        .lockRotations(), // stands upright: no tipping, no spinning
    );
    phys.world.createCollider(R.ColliderDesc.capsule(CAP_HALF, CAP_R).setFriction(0.2).setRestitution(0), body);
    // WO-059: zero velocity and tilt on every entry — a respawn never inherits a stale push or spin
    body.setLinvel({ x: 0, y: 0, z: 0 }, true);
    body.setAngvel({ x: 0, y: 0, z: 0 }, true);
    body.setRotation(yawQuat(yaw), true);
    state.yaw = yaw;
    state.pitch = 0;
    state.bob = 0;
    stepPhase = 0; // WO-038: a fresh stride phase for the footsteps
    if (!opts.respawn) C.hold?.(0.7); // ease the camera down from the map view (a teleport cuts straight in)
    C.pilot = pilot; // the map controls stand aside (js/controls.js)
    state.set('walk');
  } catch (e) {
    console.error('street-mode walk:', (e && e.message) || e);
  }
  return getMode();
}

export async function enterDrive(opts = {}) {
  if (!ctx) return getMode();
  if (state.mode === 'drive' && !opts.respawn) {
    leave();
    return getMode();
  }
  const myGen = ++gen; // this entry's generation: a newer enter/leave while the WASM loads cancels this one
  try {
    if (body) dropBody(); // switching straight over from walk
    await ensureReady();
    if (myGen !== gen || !ctx) return getMode(); // superseded while loading: abort without spawning or touching C.pilot
    resetInputState(); // WO-059: no stale keys, drag, touch feed, speed or steering carries into the new mode
    const { C } = ctx,
      at = opts.at && Number.isFinite(opts.at.x) && Number.isFinite(opts.at.z) ? opts.at : null;
    if (modsRef?.bird?.flying?.()) modsRef.bird.leave();
    C.stop?.();
    phys.syncCarpet(at ? at.x : C.t.x, at ? at.z : C.t.z);
    phys.step(1 / 60);
    // WO-059: safeDriveSpawn keeps the rickshaw out of the corridor stalls, the sacred courtyard and the
    // ponds; a nudge to the road mouth carries its own yawOverride (facing west down the approach)
    const spot = safeDriveSpawn(at ? at.x : C.t.x, at ? at.z : C.t.z, phys),
      R = phys.R,
      yaw = spot.yawOverride ?? (at && Number.isFinite(at.yaw) ? at.yaw : C.yaw);
    body = phys.world.createRigidBody(
      R.RigidBodyDesc.dynamic()
        // WO-059: spawn at the suspension rest height (CHASSIS.rest = 0.95 m) instead of dropping hard from
        // 1.4 m — the wheels settle gently without bouncing or tipping on a slope or edge
        .setTranslation(spot.x, spot.y + CHASSIS.rest, spot.z)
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
    // WO-059: zero velocity and tilt on every entry — the rickshaw never creeps or tips on spawn
    body.setLinvel({ x: 0, y: 0, z: 0 }, true);
    body.setAngvel({ x: 0, y: 0, z: 0 }, true);
    body.setRotation(yawQuat(yaw), true);
    rig = { susp: [] };
    state.yaw = yaw;
    state.pitch = 0;
    state.speed = 0;
    state.braking = false;
    camPos = null; // the chase camera snaps in behind on the first frame
    driveOrbit = 0; // ...and centred, until a pointer drag swings it around the chassis
    // WO-062b + WO-068: frame 0 must already frame the upright BR-02 dead-centre — snap the camera behind the
    // fresh chassis HERE, before any C.hold() below clones the camera pose (a hold captured from the old map
    // view would ease in from far away and leave the rickshaw out of frame until the first drag-orbit)
    const t0 = body.translation(),
      cam0 = ctx.E.camera,
      teleport = !!(opts.respawn || at), // an Activities teleport (startDriveAt) cuts in on frame 0
      snap = { x: t0.x + Math.sin(yaw) * 7.6, y: t0.y + 3.2, z: t0.z + Math.cos(yaw) * 7.6 };
    if (cam0) {
      cam0.position.set(snap.x, snap.y, snap.z);
      cam0.up.set(0, 1, 0);
      cam0.lookAt(t0.x, t0.y + 0.9, t0.z);
    }
    if (teleport) {
      // WO-068: C.stop() above never clears a glide still in flight — controls.js settle() keeps running even
      // while C.pilot is set and would keep sweeping the camera in from the old aerial pose during BOARDING… —
      // so hold(0) kills the stale mix, and camPos starts AT the snap so the first stepDrive() frame cannot
      // lerp in from anywhere else either
      C.hold?.(0);
      camPos = { ...snap };
    }
    baseFov ??= ctx.E.camera?.fov || 50; // WO-032/043: the map camera's own FOV, restored by restoreFov() on leave — ??= saves it on EVERY entry (respawn teleports included) yet never re-captures mid-session, so the pull cannot ratchet
    rickshaw().visible = true;
    shakeT = 0; // WO-038: no leftover bump shake on a fresh chassis
    if (!teleport) C.hold?.(0.7); // a teleport cuts straight in instead of easing from the old view
    C.pilot = pilot;
    state.set('drive');
    // WO-059: V back into the driver's seat resumes a fare that G paused on the way out — but never an
    // Activities teleport (`at`): a brand-new route called fares.start() first, which already cleared the pause
    if (!at && fares?.isPaused?.()) fares.resume?.();
  } catch (e) {
    console.error('street-mode drive:', (e && e.message) || e);
  }
  return getMode();
}

// Remove the live body from the Rapier world and hide the rickshaw; the carpet and the world itself stay, so the
// next entry is instant. WO-032: also stops the engine purr, restores the camera FOV and hides the dust pool,
// so no hum, FOV pull or hanging dust leaks into Walk, Map or Fly.
function dropBody() {
  if (body && phys?.world) {
    try {
      phys.world.removeRigidBody(body);
    } catch {}
  }
  body = null;
  rig = null;
  if (mesh) mesh.visible = false;
  if (contactBlob) contactBlob.visible = false;
  if (passengerGroup) passengerGroup.visible = false; // WO-061: no hanging passenger between drives
  passengerRouteId = null;
  steerVis = 0;
  stopEngine();
  restoreFov();
  modsRef?.lens?.setDriveSpeed?.(0); // WO-074: the drive motion blur never leaks into Walk, Map or Fly
  hideDust();
  simRef?.setPlayerObstacle?.(null); // WO-038: off the street, the AI traffic resumes normally
  stepPhase = 0;
  shakeT = 0;
  engineTried = false; // the next drive session gets one fresh start attempt
  keys.clear();
  drag = null;
  camPos = null;
}

export function leave() {
  gen++; // cancel any enter*() still awaiting the WASM load: it aborts at its generation check, even while the mode still reads 'off'
  setMobileInput(null); // WO-049: leaving the street clears the WO-050 touch feed, so no stale touch drives the next session
  stopEngine(); // WO-032: even a half-entered drive never leaks its hum or FOV pull into map/fly
  restoreFov();
  modsRef?.lens?.setDriveSpeed?.(0); // WO-074: ...and never leaks its motion blur either
  if (contactBlob) contactBlob.visible = false; // WO-045: leaving Walk/Drive never leaves a stray shadow blob on the road
  simRef?.setPlayerObstacle?.(null); // WO-038: back on the map or flying, the AI traffic resumes normally
  if (state.mode === 'off' || !ctx) return getMode();
  // WO-038c: leaving Drive (Esc, V or Fly) ends the active Pilgrim Fare shift instead of leaving it running on
  // the map; WO-059: a G-paused fare is abandoned too — Esc/leave() is the explicit abandon action
  if (state.mode === 'drive' || fares?.isPaused?.()) fares?.stop?.();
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

// Push the live body out of any CITY pond (the Muchalinda Lotus Pond) to the nearest bank edge and bleed off
// its velocity into the water, so neither the rickshaw nor the walk capsule can cross the water surface
// (WO-027: the auto-rickshaw drove straight across the pond). Runs after phys.step(), inside the mode steps.
function keepOutOfWater() {
  if (!body || !CITY?.ponds?.length) return;
  const t = body.translation(),
    w = clampOutOfWater(t.x, t.z, CITY.ponds);
  if (!w.wet) return;
  body.setTranslation({ x: w.x, y: t.y, z: w.z }, true);
  const v = body.linvel(),
    into = v.x * w.nx + v.z * w.nz; // negative while moving into the pond (the normal points out to the bank)
  if (into < 0) body.setLinvel({ x: v.x - w.nx * into, y: v.y, z: v.z - w.nz * into }, true);
}

function stepWalk(dt) {
  keepOutOfWater();
  const cam = ctx.E.camera,
    t = body.translation(),
    v = body.linvel(),
    on = (...ks) => (ks.some((k) => keys.has(k)) ? 1 : 0),
    // WO-049: the keyboard and the WO-050 touch feed merged — a held key wins, touch fills in otherwise
    move = mergeWalkInput(
      {
        f: on('w', 'arrowup') - on('s', 'arrowdown'),
        r: on('d', 'arrowright') - on('a', 'arrowleft'),
        sprinting: keys.has('shift'),
      },
      mobileInput,
    ),
    vel = walkVelocity(move, state.yaw, { sprinting: move.sprinting });
  // The horizontal velocity is driven and the vertical is left to gravity: real Rapier collision stops and
  // slides the capsule against every building box the carpet has streamed in.
  body.setLinvel({ x: vel.x, y: v.y, z: vel.z }, true);
  const speed = Math.hypot(vel.x, vel.z);
  state.speed = speed;
  state.braking = false; // WO-032: on foot there is no brake light
  if (state.horn > 0) state.horn = Math.max(0, state.horn - dt); // WO-032: the HUD's horn pill fades here too
  // a gentle sinusoidal head-bob while moving, its phase locked to the distance walked
  if (speed > 0.1) state.bob += dt * (3.5 + speed * 1.1);
  // WO-038: the walk capsule is a yielding obstacle for the AI traffic, and every stride zero-crossing of
  // the head-bob plays a material footstep (sand / stone / road …) while actually moving
  simRef?.setPlayerObstacle?.(t.x, t.z, 0.9);
  const stride = Math.sin(state.bob * 2),
    crossed = stepPhase !== 0 && stride !== 0 && (stepPhase < 0) !== (stride < 0);
  stepPhase = stride;
  let footPuff = false;
  if (crossed && speed > 0.4) {
    if (footsteps && footstepsMod)
      footsteps.play(footstepsMod.surfaceAt(t.x, t.z, footstepsMod.BODHGAYA_SURFACES), {
        sprinting: move.sprinting,
      });
    // WO-074: a tiny soft low dust puff at the striding foot, tinted for the ground under it — skipped on
    // Low quality (ctx.E.Q?.tier === 0) so the light tier stays light
    if (ctx.E.Q?.tier !== 0) {
      emitFootPuff(t, stride > 0 ? 1 : -1);
      footPuff = true;
    }
  }
  // WO-074: age the shared puff pool in Walk too — footstep puffs live ~0.5 s after the stride that made them
  if (footPuff || dust) stepPuffs(dt);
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
  keepOutOfWater();
  const cam = ctx.E.camera,
    t = body.translation(),
    q = body.rotation(),
    on = (...ks) => (ks.some((k) => keys.has(k)) ? 1 : 0),
    // WO-049: the keyboard and the WO-050 touch feed merged — a held key wins, touch fills in otherwise
    input = mergeDriveInput(
      {
        throttle: on('w', 'arrowup') - on('s', 'arrowdown'),
        steer: on('a', 'arrowleft') - on('d', 'arrowright'),
      },
      mobileInput,
    ),
    throttle = input.throttle,
    steer = input.steer,
    // WO-059: rain on the Falgu sandbar (scene x 1250..2600) softens the lateral grip to 78% — wet sand feels
    // noticeably slicker than dry road without becoming uncontrollable
    wetSand = isRaining(modsRef?.weather?.now) && t.x > 1250 && t.x < 2600,
    res = stepChassis(phys, body, rig, input, dt, wetSand ? { grip: CHASSIS.grip * 0.78 } : {});
  state.speed = Math.abs(res.speed);
  state.braking = throttle < 0; // WO-032: braking or reversing — the tail lights and the HUD read this
  modsRef?.lens?.setDriveSpeed?.(state.speed * 3.6); // WO-074: the WO-069 lens motion blur follows the rickshaw's own speed (km/h)
  // WO-045: spin all three wheels by the signed speed (tire radius 0.26 m; local -Z is forward, so positive
  // speed rolls forward through a negative X rotation) and steer the front fork pivot smoothly
  wheelAngle -= (res.speed * dt) / 0.26;
  for (const w of wheels) w.rotation.x = wheelAngle;
  steerVis += (steer * 0.42 - steerVis) * Math.min(1, dt * 10);
  if (frontPivot) frontPivot.rotation.y = steerVis;
  const f = rotateBy(q, 0, 0, -1);
  state.yaw = Math.atan2(-f.x, -f.z); // the chassis heading, for the map view leave() returns to
  // ---- WO-038: anti-ghost traffic yield + bump recoil + the pilgrim fare shift ----
  simRef?.setPlayerObstacle?.(t.x, t.z, 2.4);
  if (bumpRef && simRef?.cars) {
    const bv = body.linvel(),
      hit = bumpRef({ x: t.x, z: t.z, vx: bv.x, vz: bv.z, r: 1.35 }, simRef.cars);
    if (hit) {
      // push the chassis cleanly out along the contact normal, then a damped recoil: the inward normal
      // velocity is removed and a soft, capped bounce is added back along the normal
      const bt = body.translation();
      body.setTranslation({ x: bt.x + hit.pushX, y: bt.y, z: bt.z + hit.pushZ }, true);
      const vn = bv.x * hit.nx + bv.z * hit.nz; // negative while driving into the car
      if (vn < 0) {
        const bounce = Math.min(-vn * 0.3, 2.2);
        body.setLinvel({ x: bv.x - hit.nx * (vn - bounce), y: bv.y, z: bv.z - hit.nz * (vn - bounce) }, true);
      }
      fares?.onBump?.(hit.normalSpeed);
      // WO-061: honest contact — even a low-speed scrape where onBump() stays silent (normalSpeed <= 1.1)
      // costs real comfort through the cooldown-guarded onContact() channel, and the soft thud plays
      // whenever the contact actually landed (or the hit was hard enough for the WO-043 thud anyway)
      const contact = fares?.onContact?.({
        reason: 'traffic',
        penalty: Math.max(3, Math.round(hit.depth * 14)),
      });
      if (hit.normalSpeed > 1.1 || contact) playBumpThud(Math.max(hit.normalSpeed, 0.8));
      shakeT = 0.25; // a quick micro camera shake
      shakeAmp = Math.min(0.3, 0.1 + hit.normalSpeed * 0.04);
      // WO-074: a quick bright dusty/spark burst at the exact impact side — the contact normal points from
      // the car toward the player, so the impact sits on the opposite side of the chassis
      emitBumpBurst(bt.x - hit.nx * 1.15, bt.y - 0.35, bt.z - hit.nz * 1.15, hit);
    }
  }
  // WO-061: off-road buffeting — fast over the bumpy Falgu sandbar (the surface classifier's 'sand'):
  // a gentle, cooldown-guarded comfort cost. 'dirt' is deliberately NOT wired live: the classifier reads
  // it for every unplotted ground including paved town roads, which would spam smooth city streets.
  if (footstepsMod && state.speed * 3.6 > 26) {
    const surface = footstepsMod.surfaceAt(t.x, t.z, footstepsMod.BODHGAYA_SURFACES);
    if (isOffRoad(surface, state.speed * 3.6, { surfaces: ['sand'] }))
      fares?.onContact?.({ reason: 'offroad', penalty: 2 });
  }
  fares?.step({ x: t.x, z: t.z, speedKmh: state.speed * 3.6, braking: state.braking, dt });
  // WO-061: the seated passenger — visible exactly while a fare is active and past the boarding beat,
  // re-tinted to the active pilgrim route's palette whenever the route changes
  if (passengerGroup) {
    const act = fares?.getActive?.() ?? null,
      seated = !!act && act.state !== 'boarding';
    passengerGroup.visible = seated;
    if (seated && act.route.id !== passengerRouteId) {
      passengerRouteId = act.route.id;
      const pal = passengerPaletteFor(act.route.passenger);
      passengerMats.top.uniforms.uPaint.value.setHex(pal.top);
      passengerMats.bottom.uniforms.uPaint.value.setHex(pal.bottom);
      passengerMats.accent.uniforms.uPaint.value.setHex(pal.accent);
      passengerMats.hair.uniforms.uPaint.value.setHex(pal.hair);
      passengerMats.skin.uniforms.uPaint.value.setHex(pal.shaved ? 0x8a5f42 : 0x9c6b4a);
    }
  }
  if (state.horn > 0) state.horn = Math.max(0, state.horn - dt);
  // ---- WO-032 juice: brake lights, engine purr, dust puffs and the dynamic FOV pull ----
  if (brakeMat) {
    // the shared tail-light glow: bright while the throttle is negative, a subtle dim ember otherwise
    const u = brakeMat.uniforms.uBrake;
    u.value += ((throttle < 0 ? 1 : 0.1) - u.value) * Math.min(1, dt * 14);
  }
  if (!engine && !engineTried) {
    engineTried = true;
    startEngine(); // lazily, on the first drive frame — the V keypress already counts as a user gesture
  }
  if (engine) {
    try {
      const now = audio.currentTime,
        hz = computeEnginePitch(state.speed),
        // WO-043: the continuous purr follows the #snd Sound toggle (gain 0 while muted); the explicit
        // horn keypress stays audible either way
        audible = modsRef?.sound ? modsRef.sound.playing : true;
      engine.osc.frequency.setTargetAtTime(hz, now, 0.07); // the purr follows the speed curve
      engine.filter.frequency.setTargetAtTime(300 + hz * 2.4, now, 0.09); // ...and brightens with it
      engine.gain.gain.setTargetAtTime(audible ? 0.02 + Math.min(state.speed / 11, 1) * 0.01 : 0, now, 0.15);
    } catch {}
  }
  stepDust(dt, t, q, input);
  // the dynamic FOV pull: baseFov when stopped, opening smoothly to baseFov + 7 at ~11 m/s; the projection
  // matrix is refreshed only when the FOV actually moved more than 0.05 degrees. restoreFov() puts baseFov
  // back on leave(), so Map and Fly never keep the pull.
  if (!baseFov) baseFov = cam.fov || 50;
  const wantFov = baseFov + 7 * Math.min(state.speed / 11, 1),
    nextFov = cam.fov + (wantFov - cam.fov) * (1 - Math.exp(-dt * 2.2));
  if (Math.abs(nextFov - cam.fov) > 0.05) {
    cam.fov = nextFov;
    cam.updateProjectionMatrix();
  }
  // the chase camera: 7.6 m behind and 3.2 m above the chassis, smoothed, so all three wheels, the shadow,
  // the chassis and the road sit comfortably above the bottom dock; driveOrbit swings it around the chassis
  const a = state.yaw + driveOrbit, // behind the chassis is (sin yaw, cos yaw); the orbit rotates that
    want = { x: t.x + Math.sin(a) * 7.6, y: t.y + 3.2, z: t.z + Math.cos(a) * 7.6 };
  if (!camPos) camPos = { ...want };
  else {
    const k = 1 - Math.exp(-dt * 3.5);
    camPos.x += (want.x - camPos.x) * k;
    camPos.y += (want.y - camPos.y) * k;
    camPos.z += (want.z - camPos.z) * k;
  }
  camPos.y = Math.max(camPos.y, 0.8);
  cam.position.set(camPos.x, camPos.y, camPos.z);
  // WO-038: the bump shake — a decaying random offset over a quarter second, gone without a trace
  if (shakeT > 0) {
    shakeT = Math.max(0, shakeT - dt);
    const s = shakeAmp * (shakeT / 0.25);
    cam.position.x += (Math.random() * 2 - 1) * s;
    cam.position.y += (Math.random() * 2 - 1) * s * 0.6;
    cam.position.z += (Math.random() * 2 - 1) * s;
  }
  cam.up.set(0, 1, 0);
  // WO-062b: aim at the chassis centre (not the road beneath it) with the subtle forward lead, which fades as
  // the orbit swings round — the rickshaw stays framed dead-centre and never drifts off-edge
  const ahead = 2.0 * Math.cos(driveOrbit);
  cam.lookAt(t.x + f.x * ahead, t.y + 0.9, t.z + f.z * ahead);
  // the visual rides the body exactly
  const m = rickshaw();
  m.position.set(t.x, t.y, t.z);
  m.quaternion.set(q.x, q.y, q.z, q.w);
  // WO-045: the contact shadow hugs the ground directly beneath the chassis (a fresh down-ray every frame,
  // so it follows roads, courtyards and ramps) and yaws with the body — zero shadow-map rebuild cost
  if (contactBlob) {
    const groundY = phys.raycastDown(t.x, t.y, t.z, 3)?.y ?? 0;
    contactBlob.position.set(t.x, groundY + 0.03, t.z);
    contactBlob.rotation.y = state.yaw;
    contactBlob.visible = true;
  }
}

// ---- input (active only while a street mode is on; the map's own listeners stand aside via C.pilot) ----

function listen() {
  const el = ctx.E.renderer?.domElement || document.getElementById('c'),
    typing = (e) => /INPUT|TEXTAREA|SELECT|DIALOG/.test(e.target.tagName) || e.metaKey || e.ctrlKey || e.altKey;
  addEventListener('keydown', (e) => {
    if (state.mode === 'off' || typing(e)) return;
    const k = e.key.toLowerCase();
    if (k === ' ' && e.target.tagName === 'BUTTON') return; // a focused button keeps its space
    if (!isStreetKey(k)) return; // WO-027: the old /^(wasd|...)$/ regex matched the literal string "wasd"
    if (k === ' ' || k.startsWith('arrow')) e.preventDefault();
    if ((k === 'h' || k === 'b' || k === ' ') && state.mode === 'drive' && !e.repeat) horn(); // WO-043: the horn is the rickshaw's — Drive only, never an invisible honk on foot
    keys.add(k);
  });
  addEventListener('keyup', (e) => keys.delete(e.key.toLowerCase()));
  addEventListener('blur', () => keys.clear());
  // pointer drag turns the walk view, and in drive orbits the chase camera around the chassis
  el.addEventListener('pointerdown', (e) => {
    if (state.mode === 'off') return;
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
    if (state.mode === 'drive') {
      driveOrbit -= dx * 0.0045; // swing the chase camera around the chassis; it stays where dragged
      return;
    }
    state.yaw -= dx * 0.0045;
    state.pitch = Math.max(-1.2, Math.min(1.2, state.pitch - dy * 0.003));
  });
  const up = (e) => {
    if (drag && e.pointerId === drag.id) drag = null;
  };
  el.addEventListener('pointerup', up);
  el.addEventListener('pointercancel', up);
}

// The auto-rickshaw horn: a short crisp dual-tone "pee-pee" over Web Audio on every explicit h / b / space
// press, whether or not the ambient Sound mod is on (WO-027: it used to silently abort when Sound was off).
// Optional: muted, blocked or absent audio never throws and never interrupts the drive.
function horn() {
  state.horn = 0.3;
  try {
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

// WO-043: the traffic-bump thud — a crisp short "thump" fired from stepDrive() when resolveTrafficBump
// reports a real hit (hit.normalSpeed > 1.1 m/s): a low sine pitch drop 120 -> 38 Hz plus a brief muffled
// lowpass noise puff, louder the harder the hit. Pure Web Audio like the horn, wrapped in try/catch so
// blocked or absent audio never throws; unlike the horn (an explicit keypress) it respects the #snd Sound
// toggle, so a muted drive stays silent.
function playBumpThud(normalSpeed) {
  try {
    if (modsRef?.sound && !modsRef.sound.playing) return; // the Sound toggle is off
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    audio ||= new AC();
    if (audio.state === 'suspended') audio.resume().catch(() => {});
    const t0 = audio.currentTime,
      loud = Math.min(1, 0.25 + normalSpeed * 0.1); // harder hits thud louder, capped
    // the low sine drop: 120 -> 38 Hz over 0.18 s
    const o = audio.createOscillator(),
      g = audio.createGain();
    o.type = 'sine';
    o.frequency.setValueAtTime(120, t0);
    o.frequency.exponentialRampToValueAtTime(38, t0 + 0.18);
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(0.14 * loud, t0 + 0.008);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.22);
    o.connect(g).connect(audio.destination);
    o.start(t0);
    o.stop(t0 + 0.24);
    // the muffled puff: 0.12 s of decaying noise through a lowpass, heard through the chassis
    const len = Math.max(1, Math.floor(audio.sampleRate * 0.12)),
      buf = audio.createBuffer(1, len, audio.sampleRate),
      data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / len);
    const src = audio.createBufferSource(),
      lp = audio.createBiquadFilter(),
      ng = audio.createGain();
    src.buffer = buf;
    lp.type = 'lowpass';
    lp.frequency.value = 420;
    ng.gain.setValueAtTime(0.09 * loud, t0);
    ng.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.12);
    src.connect(lp).connect(ng).connect(audio.destination);
    src.start(t0);
    src.stop(t0 + 0.14);
  } catch {}
}

// WO-032: the 2-stroke auto-rickshaw purr — one quiet sawtooth oscillator through a lowpass filter, started
// lazily on the first drive frame (the V keypress already counts as a user gesture) and stopped inside
// dropBody()/leave() so no hum leaks into Walk, Map or Fly. Autoplay-blocked or absent audio never throws:
// everything is wrapped, and engineTried gives each drive session exactly one start attempt. stepDrive()
// retunes the oscillator with computeEnginePitch(state.speed) every tick.
function startEngine() {
  if (engine) return;
  try {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    audio ||= new AC();
    if (audio.state === 'suspended') audio.resume().catch(() => {});
    const osc = audio.createOscillator(),
      filter = audio.createBiquadFilter(),
      gain = audio.createGain();
    osc.type = 'sawtooth'; // the 2-stroke buzz
    osc.frequency.value = computeEnginePitch(0);
    filter.type = 'lowpass';
    filter.frequency.value = 420; // heard from under the seat, not from the exhaust pipe
    filter.Q.value = 0.6;
    gain.gain.value = 0.024; // a quiet purr under the horn and the city
    osc.connect(filter).connect(gain).connect(audio.destination);
    osc.start();
    engine = { osc, filter, gain };
  } catch {
    engine = null;
  }
}

// WO-032: stop and disconnect the purr cleanly; a no-op when the engine never started.
function stopEngine() {
  if (!engine) return;
  try {
    engine.osc.stop();
    engine.osc.disconnect();
    engine.filter.disconnect();
    engine.gain.disconnect();
  } catch {}
  engine = null;
}

// WO-032: put the camera's FOV back to the value saved on drive entry, so Map and Fly never keep the pull.
function restoreFov() {
  const cam = ctx?.E?.camera;
  if (cam && baseFov && Math.abs(cam.fov - baseFov) > 0.001) {
    cam.fov = baseFov;
    cam.updateProjectionMatrix();
  }
  baseFov = null; // unsaved again: the next enterDrive() ??= captures a fresh base
}

// ---- WO-032/074: the pooled dust puffs — wheel spray, Walk footsteps and traffic-bump bursts ----

// 80 translucent sprites in one THREE.Points. WO-032 emitted them alternately behind the two rear wheels
// while driving past 2.2 m/s, drifting gently upward, expanding and fading over ~0.9 s; WO-074 grew the
// shared pool 40 -> 80 (still one draw call, zero textures) so it also serves the tiny Walk footstep puffs
// at the stride zero-crossing and the 4-6-puff traffic-bump contact bursts. Every puff carries its own
// aCol (vec3) / aOp (float) attributes, baked at EMIT time from dustColorForSurface({ x, z, rain }) — the
// ground under the emit point — so puffs already in the air never retroactively recolour when the rickshaw
// crosses onto the Falgu sandbar. One draw call, zero THREE.Lights, zero textures: each sprite is a soft
// wispy radial breakup from procedural polar lobes in the fragment shader, so there is no texture2D
// anywhere (the Windows shader gate). Built lazily on first use, hidden and emptied by hideDust() whenever
// the drive ends. Not wrapped in moving(): that helper forces alpha .98, which would override the fade.
const DUST_N = 80,
  DUST_LIFE = 0.9, // seconds a wheel puff lives (jittered per puff)
  DUST_RATE = 0.055, // seconds between wheel puffs while the wheels spin
  BURST_RATE = 0.09; // WO-074: seconds between the extra wheel bursts while braking hard / steering sharply

function dustPuffs() {
  if (dust) return dust;
  const pos = new Float32Array(DUST_N * 3),
    age = new Float32Array(DUST_N).fill(1), // 1 = dead: fully faded, zero size
    size = new Float32Array(DUST_N),
    col = new Float32Array(DUST_N * 3), // WO-074: per-particle tint, baked at emit time
    op = new Float32Array(DUST_N), // WO-074: per-particle opacity, baked at emit time
    geo = new THREE.BufferGeometry(),
    VS = `
attribute float aAge;
attribute float aSize;
attribute vec3 aCol;
attribute float aOp;
uniform float uScale;
varying float vFade;
varying vec3 vCol;
varying float vOp;
void main() {
  vFade = 1.0 - aAge;
  vCol = aCol;
  vOp = aOp;
  vec4 mv = modelViewMatrix * vec4(position, 1.);
  gl_PointSize = min(aSize * uScale / max(-mv.z, 0.5) * (0.55 + 0.45 * aAge), 140.0);
  gl_Position = projectionMatrix * mv;
}
`,
    FS = `
varying float vFade;
varying vec3 vCol;
varying float vOp;
void main() {
  vec2 pc = gl_PointCoord - vec2(0.5);
  float d = length(pc);
  // the +1e-5 keeps atan(0, 0) defined at the exact centre pixel; the angle bias is negligible elsewhere
  float ang = atan(pc.y, pc.x + 1e-5);
  // WO-074: a soft wispy radial breakup — two crossed polar lobe trains wobble the disc radius per angle,
  // so no puff ever shows a hard circular edge. Pure procedure: zero texture2D, zero derivatives.
  float lobes = sin(ang * 3.0 + 1.7) * sin(ang * 5.0 - 0.6);
  float edge = 0.34 + 0.16 * lobes; // 0.18..0.50: the wispy radius at this angle
  float a = (1.0 - smoothstep(edge * 0.2, edge, d)) * vFade * vOp;
  if (a < 0.004) discard;
  gl_FragColor = vec4(vCol, a);
}
`,
    material = ctx.E.mat(VS, FS, { uScale: { value: 800 } }, { transparent: true, depthWrite: false }),
    points = new THREE.Points(geo, material);
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('aAge', new THREE.BufferAttribute(age, 1));
  geo.setAttribute('aSize', new THREE.BufferAttribute(size, 1));
  geo.setAttribute('aCol', new THREE.BufferAttribute(col, 3));
  geo.setAttribute('aOp', new THREE.BufferAttribute(op, 1));
  points.name = 'street rickshaw dust';
  points.frustumCulled = false; // the pool's bounding sphere never reflects the live puffs
  points.visible = false;
  ctx.E.scene.add(points);
  dust = {
    points,
    geo,
    material,
    pos,
    age,
    size,
    col,
    op,
    parts: Array.from({ length: DUST_N }, () => ({
      t: 0,
      life: 0,
      x: 0,
      y: 0,
      z: 0,
      vx: 0,
      vy: 0,
      vz: 0,
      s0: 0,
      s1: 0,
      buoy: 0.22, // WO-059: dry dust stays buoyant; wet spray is baked 0.05 at emit time
    })),
    cursor: 0,
  };
  return dust;
}

// WO-074: a hex tint -> [r, g, b] 0..1 through one lazy THREE.Color scratch — the same conversion
// new THREE.Color(hex) applies, so the baked aCol matches the old uColor uniform exactly. Browser-only:
// node --test never reaches this (every emitter needs the live ctx).
function hexRgb(hex) {
  scratchCol ||= new THREE.Color();
  scratchCol.setHex(hex);
  return [scratchCol.r, scratchCol.g, scratchCol.b];
}

// WO-074: one shared spawn for every puff kind — writes the slot's position/age/size attributes immediately
// (so a puff born this frame renders at its own spot even before the next ageing pass) and bakes the
// per-particle aCol / aOp tint from the ground under the EMIT point via dustColorForSurface(). The pool is
// round-robin, so a busy road just recycles the oldest puff. `opMul` brightens a puff into a spark.
function spawnPuff(o) {
  const d = dustPuffs(),
    i = d.cursor,
    p = d.parts[i];
  d.cursor = (d.cursor + 1) % DUST_N;
  p.t = 0;
  p.life = o.life;
  p.x = o.x;
  p.y = o.y;
  p.z = o.z;
  p.vx = o.vx;
  p.vy = o.vy;
  p.vz = o.vz;
  p.s0 = o.s0;
  p.s1 = o.s1;
  p.buoy = o.rain > 0.15 ? 0.05 : 0.22; // WO-059: wet spray barely rises; dry dust stays buoyant
  const tint = dustColorForSurface({ x: o.x, z: o.z, rain: o.rain }),
    rgb = hexRgb(tint.colorHex);
  d.col[i * 3] = rgb[0];
  d.col[i * 3 + 1] = rgb[1];
  d.col[i * 3 + 2] = rgb[2];
  d.op[i] = Math.min(1, tint.opacity * (o.opMul || 1));
  d.pos[i * 3] = o.x;
  d.pos[i * 3 + 1] = o.y;
  d.pos[i * 3 + 2] = o.z;
  d.age[i] = 0;
  d.size[i] = o.s0;
  d.geo.attributes.position.needsUpdate = true;
  d.geo.attributes.aAge.needsUpdate = true;
  d.geo.attributes.aSize.needsUpdate = true;
  d.geo.attributes.aCol.needsUpdate = true;
  d.geo.attributes.aOp.needsUpdate = true;
}

// One puff behind a rear wheel: the chassis-local offset ([±0.62, -0.58, 0.95], the rear wheels' ground
// contact) turned into world space by the body's rotation, with a gentle upward-outward drift, a
// speed-scaled directional kickback along -forward (WO-074: the faster the rickshaw, the further behind
// it the cloud is thrown) and a jittered size and lifetime. WO-059: in rain the spray rises gentler and
// lives shorter; heavy rain shortens it further.
function emitDust(t, q, side, rain = 0, kick = 0) {
  const w = rotateBy(q, side ? 0.62 : -0.62, -0.58, 0.95),
    f = rotateBy(q, 0, 0, -1), // the chassis forward (local -Z): the kickback throws puffs out behind
    r = Math.random,
    wet = rain > 0.15,
    heavy = rain > 0.4,
    s0 = 0.14 + r() * 0.08; // world diameter at birth
  spawnPuff({
    x: t.x + w.x + (r() - 0.5) * 0.12,
    y: t.y + w.y + r() * 0.08,
    z: t.z + w.z + (r() - 0.5) * 0.12,
    vx: w.x * 0.4 - f.x * kick + (r() - 0.5) * 0.5, // the wheel's outward push + the directional kickback
    vy: wet ? 0.12 + r() * 0.18 : 0.35 + r() * 0.45, // WO-059: rain spray stays low; dry dust drifts up
    vz: w.z * 0.4 - f.z * kick + (r() - 0.5) * 0.5,
    s0,
    s1: s0 + 0.3 + r() * 0.25, // ...and fully expanded
    life: DUST_LIFE * (0.75 + r() * 0.5) * (heavy ? 0.55 : wet ? 0.8 : 1),
    rain,
  });
}

// WO-074: a tiny soft low puff at the striding foot during Walk — emitted at the stride zero-crossing in
// stepWalk(), alternating sides with the bob phase. The foot lands 0.9 m below the capsule centre; the
// side offset rides the walk yaw's right vector (cos yaw, 0, -sin yaw).
function emitFootPuff(t, side) {
  const r = Math.random,
    rain = +modsRef?.weather?.now?.rain || 0,
    rx = Math.cos(state.yaw),
    rz = -Math.sin(state.yaw),
    s0 = 0.07 + r() * 0.04;
  spawnPuff({
    x: t.x + rx * side * 0.16 + (r() - 0.5) * 0.1,
    y: t.y - 0.85 + r() * 0.06,
    z: t.z + rz * side * 0.16 + (r() - 0.5) * 0.1,
    vx: rx * side * 0.18 + (r() - 0.5) * 0.2,
    vy: 0.1 + r() * 0.12,
    vz: rz * side * 0.18 + (r() - 0.5) * 0.2,
    s0,
    s1: s0 + 0.12 + r() * 0.1,
    life: 0.45 + r() * 0.2, // footstep puffs live ~0.5 s after the stride that made them
    rain,
  });
}

// WO-074: the traffic-bump contact burst — 4-6 quick dusty/spark puffs at the exact impact point stepDrive()
// computed (the chassis side facing the car), thrown out along the contact push direction (hit.pushX /
// hit.pushZ, normalised — the way the chassis is shoved) with a short bright life, so the hit reads
// instantly. Every second puff is brightened into a spark via opMul.
function emitBumpBurst(x, y, z, hit) {
  const r = Math.random,
    rain = +modsRef?.weather?.now?.rain || 0,
    pl = Math.hypot(hit?.pushX || 0, hit?.pushZ || 0) || 1,
    px = (hit?.pushX || 0) / pl,
    pz = (hit?.pushZ || 0) / pl,
    n = 4 + Math.floor(r() * 3); // 4..6 puffs
  for (let k = 0; k < n; k++) {
    const s0 = 0.05 + r() * 0.05,
      sp = 0.8 + r() * 1.6;
    spawnPuff({
      x: x + (r() - 0.5) * 0.3,
      y: y + (r() - 0.5) * 0.2,
      z: z + (r() - 0.5) * 0.3,
      vx: px * sp + (r() - 0.5) * 0.8,
      vy: 0.5 + r() * 0.9, // the sparks jump up
      vz: pz * sp + (r() - 0.5) * 0.8,
      s0,
      s1: s0 + 0.1 + r() * 0.12,
      life: 0.25 + r() * 0.2, // quick
      rain,
      opMul: k % 2 ? 1 : 1.8, // alternating dusty and bright spark puffs
    });
  }
}

// WO-074: age every live puff, integrate its drift and write the pool attributes — shared by stepDust()
// (drive) and stepWalk() (footstep puffs live on after the stride that made them). Existing puffs finish
// their life even after the emitter stops; the Points hides itself once the last puff dies.
function stepPuffs(dt) {
  const d = dustPuffs(),
    el = ctx.E.renderer?.domElement;
  if (el) d.material.uniforms.uScale.value = el.height / (2 * Math.tan((ctx.E.camera.fov * Math.PI) / 360));
  let live = false,
    died = false;
  for (let i = 0; i < DUST_N; i++) {
    const p = d.parts[i];
    if (p.life <= 0) continue; // a dead slot: its attributes already read faded and zero-sized
    p.t += dt;
    if (p.t >= p.life) {
      p.life = 0;
      d.age[i] = 1;
      d.size[i] = 0;
      died = true;
      continue;
    }
    live = true;
    const a = p.t / p.life, // 0..1 age fraction
      drag = Math.exp(-dt * 1.6);
    p.vy += p.buoy * dt; // WO-059: wet spray barely rises; dry dust stays buoyant (baked per puff)
    p.vx *= drag;
    p.vz *= drag;
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    p.z += p.vz * dt;
    d.pos[i * 3] = p.x;
    d.pos[i * 3 + 1] = p.y;
    d.pos[i * 3 + 2] = p.z;
    d.age[i] = a;
    d.size[i] = p.s0 + (p.s1 - p.s0) * a; // expanding as it fades
  }
  d.points.visible = live;
  if (live || died) {
    d.geo.attributes.position.needsUpdate = true;
    d.geo.attributes.aAge.needsUpdate = true;
    d.geo.attributes.aSize.needsUpdate = true;
  }
}

// Per drive frame: emit new puffs alternately behind the two rear wheels while the ground speed is past
// 2.2 m/s — each with a speed-scaled directional kickback (WO-074) — plus an extra two-wheel burst every
// BURST_RATE seconds while braking hard (input.brake, falling back to throttle < 0) or steering sharply at
// speed, then age the whole pool through stepPuffs().
function stepDust(dt, t, q, input) {
  const rain = +modsRef?.weather?.now?.rain || 0;
  if (state.speed > 2.2 && (dustAcc += dt) >= DUST_RATE) {
    dustAcc = 0;
    emitDust(t, q, dustSide, rain, Math.min(state.speed * 0.12, 1.2));
    dustSide = 1 - dustSide; // alternate wheels
  }
  // WO-074: the extra burst — braking hard or steering sharply at speed throws a visibly denser cloud
  const throttle = input?.throttle ?? 0,
    braking = input?.brake ?? (throttle < 0),
    sharp = Math.abs(input?.steer ?? 0) > 0.65;
  if (state.speed > 3 && (braking || sharp)) {
    if ((burstAcc += dt) >= BURST_RATE) {
      burstAcc = 0;
      const kick = Math.min(state.speed * 0.2, 2);
      emitDust(t, q, dustSide, rain, kick);
      emitDust(t, q, 1 - dustSide, rain, kick);
    }
  } else burstAcc = 0;
  stepPuffs(dt);
}

// WO-032: leaving the drive hides the pool and kills every live puff, so no dust hangs in the air.
function hideDust() {
  if (!dust) return;
  dust.points.visible = false;
  for (let i = 0; i < DUST_N; i++) {
    dust.parts[i].life = 0;
    dust.age[i] = 1;
    dust.size[i] = 0;
  }
  dust.geo.attributes.aAge.needsUpdate = true;
  dust.geo.attributes.aSize.needsUpdate = true;
  dustAcc = 0;
  burstAcc = 0; // WO-074: no half-wound burst timer survives the drive
}

// ---- the auto-rickshaw visual ----

// The procedural auto-rickshaw: a crisp recognizable Gaya/Bihar BR-02 auto — dark undercarriage pan and
// bumper, a rounded green lower shell with a yellow waist stripe and curved yellow driver nose, a steel front
// fork and mudguard with a warm round headlight, four slender canopy pillars under a curved yellow-green roof
// cap (open airy sides, never a solid cube), a bench seat inside, and three hubcapped tires. Built once on the
// first drive entry, hidden whenever the mode is not drive, and shaded with the engine's own light model
// (mat() + COMMON + lit(), wrapped in moving() so the TAA forgets it quickly). Zero THREE.Lights; the mesh
// joins scene only, never shadowScene. Local -Z is forward, matching the physics body (the rear is +Z).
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
  // WO-032: the tail lights' own shader — the same lit() paint plus a uBrake glow term, so the two rear lights
  // share one material whose uniform stepDrive() raises while the throttle is negative (braking or reversing)
  const BRAKE_FS = `
uniform vec3 uPaint;
uniform float uBrake;
varying vec3 vP, vN;
void main() {
  vec3 N = normalize(vN);
  N *= dot(N, uCam - vP) < 0. ? -1. : 1.;
  vec3 o = lit(uPaint, N, vP, 0.55, 0.0, 0.04, 0.9);
  o += vec3(1.6, 0.08, 0.04) * uBrake;
  gl_FragColor = vec4(max(o, vec3(0.0)), 1.0);
}
`;
  // WO-045: the textured-part vertex shader — the same world-space varyings plus vUv for the CanvasTexture
  // parts (the BR-02 BG license plate)
  const UV_VS = `
varying vec2 vUv;
varying vec3 vP, vN;
void main() {
  vUv = uv;
  vec4 w = modelMatrix * vec4(position, 1.);
  vP = w.xyz;
  vN = normalize(mat3(modelMatrix) * normal);
  gl_Position = projectionMatrix * viewMatrix * w;
}
`;
  // WO-045: the license plate — the texture sampled at TOP LEVEL (the Windows ANGLE rule: no texture2D in
  // any branch or loop), lit by the engine's own light model with a small uNight lift so the plate stays
  // readable after dark. Three.js r170 decodes SRGBColorSpace on the GPU, so no manual pow() here.
  const PLATE_FS = `
uniform sampler2D uPlate;
varying vec2 vUv;
varying vec3 vP, vN;
void main() {
  vec3 col = texture2D(uPlate, vUv).rgb;
  vec3 N = normalize(vN);
  N *= dot(N, uCam - vP) < 0. ? -1. : 1.;
  vec3 o = lit(col, N, vP, 0.5, 0.0, 0.04, 0.9);
  o += col * uNight * 0.35;
  gl_FragColor = vec4(max(o, vec3(0.0)), 1.0);
}
`;
  // WO-045: the headlight's own shader — the same lit() paint plus a warm glow that rises after dark
  const HEAD_FS = `
uniform vec3 uPaint;
varying vec3 vP, vN;
void main() {
  vec3 N = normalize(vN);
  N *= dot(N, uCam - vP) < 0. ? -1. : 1.;
  vec3 o = lit(uPaint, N, vP, 0.55, 0.0, 0.04, 0.9);
  o += vec3(1.5, 1.32, 0.9) * (0.25 + 1.45 * uNight);
  gl_FragColor = vec4(max(o, vec3(0.0)), 1.0);
}
`;
  // WO-045/074: the soft ground-hugging headlight beam fan. Additive and invisible on a dry day; the
  // aBeam attribute carries (lateral -1..1, axial 0..1) so the fragment shader needs zero texture2D and
  // zero dFdx/dFdy (the Windows ANGLE rule). WO-074 moved the feathering into the fragment shader (smooth
  // longitudinal pow(1-t, 1.8) AND lateral smoothstep over the densely tessellated fan) and made the
  // activation follow uNight / uRain / uWet softly. Deliberately NOT wrapped in moving(): moving() forces
  // alpha .98, which would break the translucent additive fade.
  const BEAM_VS = `
attribute vec2 aBeam;
varying vec2 vBeam;
void main() {
  vBeam = aBeam;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.);
}
`;
  // WO-074: smooth longitudinal pow(1 - t, 1.8) AND lateral smoothstep feathering, evaluated per fragment
  // over the densely tessellated fan (beamGrid below) — ZERO hard triangle edges on the road. Active
  // softly with uNight / uRain / uWet: invisible on a dry day, a faint shimmer in daytime rain, the full
  // warm cone after dark (strongest on a wet road).
  const BEAM_FS = `
varying vec2 vBeam;
void main() {
  float t = clamp(vBeam.y, 0.0, 1.0); // 0 at the nose -> 1 at the far end
  float lat = abs(vBeam.x); // 0 on the centre line -> 1 at the fan edges
  float longitudinal = pow(1.0 - t, 1.8) * smoothstep(0.0, 0.08, t);
  float lateral = 1.0 - smoothstep(0.15, 1.0, lat);
  lateral *= lateral;
  float beamOn = clamp(uNight + uRain * 0.35 + uWet * 0.2, 0.0, 1.0);
  float a = longitudinal * lateral * beamOn * 0.3;
  gl_FragColor = vec4(vec3(1.0, 0.86, 0.6), a);
}
`;
  // WO-074: the very subtle angled low haze skirt over the fan — the same aBeam feathering at a fraction
  // of the alpha, on a plane that rises towards the far end so the rear chase cam sees a soft volume of
  // lit haze at dusk and in rain
  const SKIRT_FS = `
varying vec2 vBeam;
void main() {
  float t = clamp(vBeam.y, 0.0, 1.0);
  float lat = abs(vBeam.x);
  float longitudinal = pow(1.0 - t, 1.5) * smoothstep(0.0, 0.25, t);
  float lateral = 1.0 - smoothstep(0.1, 1.0, lat);
  float beamOn = clamp(uNight * 0.8 + uRain * 0.5 + uWet * 0.25, 0.0, 1.0);
  float a = longitudinal * lateral * lateral * beamOn * 0.05;
  gl_FragColor = vec4(vec3(1.0, 0.88, 0.66), a);
}
`;
  // WO-045: the soft elliptical ground contact shadow under the chassis — a plain uv radial smoothstep,
  // zero texture2D, zero derivatives
  const BLOB_VS = `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.);
}
`;
  const BLOB_FS = `
varying vec2 vUv;
void main() {
  vec2 d = (vUv - 0.5) * 2.0;
  float a = (1.0 - smoothstep(0.25, 1.0, dot(d, d))) * 0.42;
  gl_FragColor = vec4(0.0, 0.0, 0.0, a);
}
`;
  // WO-045: the real BR-02 BG Bihar commercial plate, painted once on a 256 x 96 canvas — warm yellow with
  // a black border and bold black text (browser-only, like the rest of the rickshaw build)
  const plateTexture = () => {
    const cv = document.createElement('canvas');
    cv.width = 256;
    cv.height = 96;
    const c = cv.getContext('2d');
    c.fillStyle = '#e8b824';
    c.fillRect(0, 0, 256, 96);
    c.strokeStyle = '#141414';
    c.lineWidth = 8;
    c.strokeRect(4, 4, 256 - 8, 96 - 8);
    c.fillStyle = '#141414';
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.font = 'bold 38px Arial, sans-serif';
    c.fillText('BR-02 BG', 128, 30);
    c.font = 'bold 34px Arial, sans-serif';
    c.fillText('1056', 128, 68);
    const tex = new THREE.CanvasTexture(cv);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = 4;
    return tex;
  };
  const paint = (hex, fs = FS, extra = {}) =>
      ctx.E.moving(ctx.E.mat(VS, COMMON + fs, { uPaint: { value: new THREE.Color(hex) }, ...extra })),
    DARK = paint(0x2a2d33),
    YELLOW = paint(0xd8b42a),
    GREEN = paint(0x7a9c2e),
    GLASS = paint(0x1a2228),
    STEEL = paint(0x9aa0a8), // the front fork and mudguard
    SILVER = paint(0xbfc4c9), // the pale hubcaps
    AMBER = paint(0xd98a1f), // the side indicators
    HEAD = paint(0xfff2c2, HEAD_FS), // WO-045: the warm round headlight with its own dusk glow shader
    BRAKE = paint(0xc22e2e, BRAKE_FS, { uBrake: { value: 0.1 } }), // WO-032: the shared tail-light material
    g = new THREE.Group();
  brakeMat = BRAKE; // the module-level ref whose uBrake uniform stepDrive() animates
  g.name = 'street auto-rickshaw';
  const add = (geo, mat, x, y, z, parent = g) => {
    const m = new THREE.Mesh(geo, mat);
    m.position.set(x, y, z);
    parent.add(m);
    return m;
  };
  const box = (mat, hx, hy, hz, x, y, z, parent = g) =>
    add(new THREE.BoxGeometry(hx * 2, hy * 2, hz * 2), mat, x, y, z, parent);
  // a full elliptical tube along Z: the rounded lower body shell and its waist stripe
  const tube = (mat, rx, ry, len, x, y, z) => {
    const geo = new THREE.CylinderGeometry(1, 1, 1, 20);
    geo.rotateX(Math.PI / 2);
    geo.scale(rx, ry, len);
    return add(geo, mat, x, y, z);
  };
  // a top-arc half tube: chord half-width rx along X, rise ry, length len along Z (roof cap, mudguard);
  // rotY = PI/2 lays the length along X instead (the mudguard over the front wheel)
  const arc = (mat, rx, ry, len, x, y, z, rotY = 0, parent = g) => {
    const geo = new THREE.CylinderGeometry(1, 1, 1, 16, 1, true, -Math.PI / 2, Math.PI);
    geo.rotateX(-Math.PI / 2);
    geo.scale(rx, ry, len);
    const m = add(geo, mat, x, y, z, parent);
    m.rotation.y = rotY;
    return m;
  };
  // an ellipsoid: the curved driver nose fairing
  const ball = (mat, rx, ry, rz, x, y, z) => {
    const geo = new THREE.SphereGeometry(1, 16, 12);
    geo.scale(rx, ry, rz);
    return add(geo, mat, x, y, z);
  };
  // ---- undercarriage: dark pan, rear bumper, mudflaps ----
  box(DARK, 0.6, 0.06, 1.15, 0, -0.4, 0.05); // the pan, low between the wheels
  box(DARK, 0.68, 0.045, 0.05, 0, -0.36, 1.24); // the rear bumper (+Z is the rear)
  box(DARK, 0.13, 0.12, 0.015, -0.62, -0.56, 1.12); // left mudflap behind the rear wheel
  box(DARK, 0.13, 0.12, 0.015, 0.62, -0.56, 1.12); // right mudflap
  // ---- rounded lower body: green shell, yellow waist stripe, curved yellow driver nose ----
  tube(GREEN, 0.62, 0.2, 2.1, 0, -0.14, 0.1); // the rounded lower body shell (z -0.95..1.15)
  tube(YELLOW, 0.63, 0.21, 0.16, 0, -0.14, 0.3); // the yellow waist stripe wrapped round the shell
  ball(YELLOW, 0.58, 0.24, 0.38, 0, -0.1, -0.98); // the curved driver nose fairing over the front wheel
  // ---- WO-045: the steering front end — the fork legs, mudguard and front wheel ride inside frontPivot at
  // (0, 0, -1.0); every child's local z is shifted +1.0 so each part keeps its exact world position, and
  // stepDrive() turns the pivot by the smoothed steerVis angle ----
  frontPivot = new THREE.Group();
  frontPivot.position.set(0, 0, -1.0);
  g.add(frontPivot);
  box(STEEL, 0.022, 0.15, 0.022, -0.08, -0.47, 0, frontPivot); // left fork leg down to the hub
  box(STEEL, 0.022, 0.15, 0.022, 0.08, -0.47, 0, frontPivot); // right fork leg
  arc(STEEL, 0.32, 0.34, 0.2, 0, -0.62, 0, Math.PI / 2, frontPivot); // the mudguard arcing over the front wheel
  // ---- round warm headlight, amber side indicators ----
  const hl = new THREE.CylinderGeometry(0.075, 0.075, 0.05, 12);
  hl.rotateX(Math.PI / 2);
  add(hl, HEAD, 0, -0.06, -1.34); // the round warm headlight, facing forward (-Z)
  box(AMBER, 0.025, 0.035, 0.07, -0.54, -0.05, -1.08); // left amber side indicator
  box(AMBER, 0.025, 0.035, 0.07, 0.54, -0.05, -1.08); // right amber side indicator
  // ---- open cabin: four slender dark canopy pillars (airy sides), bench seat, windshield, mirrors ----
  for (const [px, pz] of [
    [-0.56, -0.8],
    [0.56, -0.8],
    [-0.56, 1.0],
    [0.56, 1.0],
  ])
    box(DARK, 0.035, 0.36, 0.035, px, 0.29, pz); // slender canopy corner pillars, shell top to roof cap
  box(DARK, 0.46, 0.04, 0.16, 0, 0.02, 0.6); // the passenger bench seat base
  box(DARK, 0.46, 0.14, 0.035, 0, 0.16, 0.74); // the bench backrest
  // ---- WO-061: the seated passenger — a small stylized figure on the rear bench (seat top y = 0.06,
  // backrest z = 0.74, canopy chord y = 0.64, so the whole figure stays under y = 0.64), facing -Z like
  // the chassis. Built once with its own paint materials so stepDrive() can re-tint the torso/shawl to
  // the active pilgrim route; visible only while a fare is active and no longer boarding. The chase
  // camera sits behind the rickshaw, so the shawl draped over the shoulders is the readable part. ----
  passengerGroup = new THREE.Group();
  passengerGroup.name = 'street rickshaw passenger';
  passengerMats = {
    top: paint(0xe8e4da),
    bottom: paint(0x8a6f4d),
    accent: paint(0xc8690f),
    skin: paint(0x9c6b4a),
    hair: paint(0x2a1e16),
  };
  box(passengerMats.bottom, 0.15, 0.055, 0.15, 0, 0.145, 0.45, passengerGroup); // the thighs, knees forward (-Z)
  box(passengerMats.bottom, 0.045, 0.19, 0.045, -0.08, -0.1, 0.37, passengerGroup); // the left shin to the footwell
  box(passengerMats.bottom, 0.045, 0.19, 0.045, 0.08, -0.1, 0.37, passengerGroup); // the right shin
  box(passengerMats.top, 0.17, 0.07, 0.12, 0, 0.13, 0.6, passengerGroup); // the hips on the seat
  const passTorso = box(passengerMats.top, 0.155, 0.16, 0.095, 0, 0.35, 0.63, passengerGroup); // the torso
  passTorso.rotation.x = -0.12; // leaning gently back against the backrest
  box(passengerMats.accent, 0.175, 0.045, 0.105, 0, 0.47, 0.63, passengerGroup); // the shawl over the shoulders
  box(passengerMats.top, 0.04, 0.11, 0.04, -0.17, 0.3, 0.56, passengerGroup); // the left arm resting on the lap
  box(passengerMats.top, 0.04, 0.11, 0.04, 0.17, 0.3, 0.56, passengerGroup); // the right arm
  add(new THREE.SphereGeometry(0.08, 12, 10), passengerMats.skin, 0, 0.545, 0.615, passengerGroup); // the head
  add(
    new THREE.SphereGeometry(0.085, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.55),
    passengerMats.hair,
    0,
    0.548,
    0.615,
    passengerGroup,
  ); // the hair cap
  passengerGroup.visible = false;
  g.add(passengerGroup);
  const wsFrame = box(DARK, 0.54, 0.26, 0.02, 0, 0.32, -0.82); // the dark windshield frame
  wsFrame.rotation.x = 0.35; // raked back at the top
  const wsGlass = box(GLASS, 0.48, 0.21, 0.015, 0, 0.32, -0.86); // the dark tinted windshield pane
  wsGlass.rotation.x = 0.35;
  box(DARK, 0.05, 0.012, 0.012, -0.6, 0.5, -0.78); // left mirror stalk
  box(DARK, 0.02, 0.05, 0.03, -0.65, 0.5, -0.78); // left mirror head
  box(DARK, 0.05, 0.012, 0.012, 0.6, 0.5, -0.78); // right mirror stalk
  box(DARK, 0.02, 0.05, 0.03, 0.65, 0.5, -0.78); // right mirror head
  // ---- curved bright yellow-green canopy roof cap with yellow front and rear lips ----
  arc(GREEN, 0.74, 0.15, 2.15, 0, 0.64, 0.12); // the curved canopy cap over cabin and driver
  arc(YELLOW, 0.75, 0.16, 0.18, 0, 0.64, -0.86); // the yellow front lip of the cap
  arc(YELLOW, 0.75, 0.16, 0.18, 0, 0.64, 1.1); // the yellow rear lip of the cap
  // ---- rear (+Z): two red tail lights on the shared WO-032 brake material (uBrake glows while braking) and
  // the WO-045 real BR-02 BG license plate — a crisp yellow CanvasTexture plane on a thin dark bezel ----
  box(BRAKE, 0.045, 0.035, 0.02, -0.48, -0.08, 1.16); // left tail light
  box(BRAKE, 0.045, 0.035, 0.02, 0.48, -0.08, 1.16); // right tail light
  box(DARK, 0.18, 0.07, 0.007, 0, -0.2, 1.157); // the thin dark bezel behind the plate
  const plate = new THREE.Mesh(
    new THREE.PlaneGeometry(0.34, 0.12),
    ctx.E.moving(ctx.E.mat(UV_VS, COMMON + PLATE_FS, { uPlate: { value: plateTexture() } })),
  );
  plate.name = 'street rickshaw plate';
  plate.position.set(0, -0.2, 1.168); // faces +Z (the rear): PlaneGeometry already looks down +Z
  g.add(plate);
  // ---- WO-045: three spinning wheels — each a GROUP (tire + hubcap + two crossed dark lug bars across the
  // hub face, so the rotation is unmistakable) seated at y = -0.62 (touching ground at equilibrium).
  // stepDrive() spins every group about its local X axle by the shared wheelAngle. The front wheel lives
  // inside frontPivot so it steers; the rear pair stays on the chassis at (±0.62, -0.62, 0.85) ----
  const tireGeo = new THREE.CylinderGeometry(0.26, 0.26, 0.14, 14);
  tireGeo.rotateZ(Math.PI / 2); // the axle along local X
  const hubGeo = new THREE.CylinderGeometry(0.1, 0.1, 0.15, 10);
  hubGeo.rotateZ(Math.PI / 2); // slightly wider than the tire, so the hubcap shows on both sides
  const lugGeoA = new THREE.BoxGeometry(0.16, 0.19, 0.04), // a vertical bar across the hub face
    lugGeoB = new THREE.BoxGeometry(0.16, 0.04, 0.19); // ...and the horizontal one, crossed
  const wheel = (x, z, parent = g) => {
    const w = new THREE.Group();
    w.position.set(x, -0.62, z);
    w.add(
      new THREE.Mesh(tireGeo, DARK),
      new THREE.Mesh(hubGeo, SILVER),
      new THREE.Mesh(lugGeoA, DARK),
      new THREE.Mesh(lugGeoB, DARK),
    );
    parent.add(w);
    wheels.push(w);
    return w;
  };
  wheel(0, 0, frontPivot); // the front wheel, steering inside the pivot (world z = -1.0)
  wheel(-0.62, 0.85);
  wheel(0.62, 0.85); // one front, two rear
  // ---- WO-045/074: the soft ground-hugging headlight beam fan, attached to the chassis right in front of
  // the nose (z = -1.35 out to -10.5, y = -0.82 just above the ground, width fanning 0.5 m -> 4.2 m), plus
  // WO-074's very subtle angled low haze skirt over it. Both are densely tessellated grids, NOT two big
  // triangles: the perspective-correct interpolation of aBeam stays smooth across the small triangles, so
  // the fragment feathering leaves ZERO hard triangle edges on the road. Additive, driven softly by
  // uNight / uRain / uWet: invisible by day, a warm golden cone at dusk and night ----
  const beamGrid = (z0, z1, y0, y1, hw0, hw1, nx, nz) => {
    const pos = [],
      ab = [],
      idx = [];
    for (let iz = 0; iz <= nz; iz++) {
      const t = iz / nz,
        z = z0 + (z1 - z0) * t,
        y = y0 + (y1 - y0) * t,
        hw = hw0 + (hw1 - hw0) * t;
      for (let ix = 0; ix <= nx; ix++) {
        const s = (ix / nx) * 2 - 1; // -1..1 lateral
        pos.push(s * hw, y, z);
        ab.push(s, t); // aBeam: (lateral -1..1, axial 0..1)
      }
    }
    for (let iz = 0; iz < nz; iz++)
      for (let ix = 0; ix < nx; ix++) {
        const a = iz * (nx + 1) + ix,
          b = a + 1,
          c = a + nx + 1,
          d = c + 1;
        idx.push(a, c, b, b, c, d);
      }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute('aBeam', new THREE.Float32BufferAttribute(ab, 2));
    geo.setIndex(idx);
    return geo;
  };
  const beamOpts = {
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
  };
  const beam = new THREE.Mesh(
    beamGrid(-1.35, -10.5, -0.82, -0.82, 0.25, 2.1, 8, 12),
    ctx.E.mat(BEAM_VS, COMMON + BEAM_FS, {}, beamOpts),
  );
  beam.name = 'street headlight beam';
  g.add(beam);
  // WO-074: the haze skirt — the same fan width, but rising from y = -0.8 at z = -2.0 to y = 0.15 at the
  // far end, so the plane angles up into the rear chase cam's view at dusk and in rain
  const skirt = new THREE.Mesh(
    beamGrid(-2.0, -10.5, -0.8, 0.15, 0.3, 2.0, 8, 12),
    ctx.E.mat(BEAM_VS, COMMON + SKIRT_FS, {}, beamOpts),
  );
  skirt.name = 'street headlight haze skirt';
  g.add(skirt);
  // ---- WO-045: the soft ground contact-shadow blob — a SEPARATE flat mesh on scene (never shadowScene,
  // never a child of g), so it hugs the ground under the chassis while the body pitches on its springs.
  // stepDrive() positions it every frame; dropBody()/leave() hide it ----
  const blobGeo = new THREE.PlaneGeometry(1.9, 3.0);
  blobGeo.rotateX(-Math.PI / 2); // lay it flat facing up; the 3.0 m side runs along the chassis z axis
  contactBlob = new THREE.Mesh(blobGeo, ctx.E.mat(BLOB_VS, BLOB_FS, {}, { transparent: true, depthWrite: false }));
  contactBlob.name = 'street rickshaw contact shadow';
  contactBlob.visible = false;
  ctx.E.scene.add(contactBlob);
  g.visible = false;
  ctx.E.scene.add(g);
  mesh = g;
  return g;
}
