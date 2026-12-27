// WO-036 (Tier 3B Wave 1): pure 2D player-vs-traffic bump resolver for the BR-02 auto-rickshaw — the
// anti-ghost counterpart to the setPlayerObstacle() yield hook in js/traffic/sim.js. No imports, no DOM,
// no three.js, no sim.js at load, so `node --test js/extras/bodhgaya/traffic-bump.test.mjs` runs it directly.
//
// Coordinate convention (verified against js/traffic/sim.js, js/traffic/net.js at() and js/traffic.js):
//   - sim.js stores v.x = EAST metres and v.y = NORTH metres from CITY.origin; the Three.js scene is
//     x = east, z = -north (js/traffic.js: sim.focus(eye.x, -eye.z, …) and ball.center.set(cx, y, -cy)).
//   - the heading is v.an, an atan2 in the (east, north) plane: forward = (cos an, sin an) there, hence
//     scene forward = (cos an, -sin an) in (x, z). NOTE: v.a is ACCELERATION, not an angle; there is no v.yaw.
//   - v.x / v.y is the FRONT axle (v.p measures it, v.nose is the bodywork ahead of it); the body centre is
//     the midpoint of front axle (v.x, v.y) and rear axle (v.rx, v.ry) — the same midpoint the renderer uses.
//   - v.L = length, v.W = width, v.v = speed in m/s.
//
//   carToScene(v)                            sim vehicle -> scene car { x, z, fx, fz, L, W, speed, car }
//   resolveTrafficBump(player, cars, opts)   -> null | { hit, nx, nz, depth, normalSpeed, pushX, pushZ, car }
//     player  { x, z, vx = 0, vz = 0, r = 1.35 }   scene coords, velocity in m/s
//     cars    iterable of raw sim.js vehicles (auto-converted via carToScene) or carToScene() outputs
//             (scene-shaped cars carry z but no y; raw sim vehicles carry y but no z)
//     opts    { maxDist = 12, shape = 'obb' }
//               maxDist: broad-phase surface gap in metres — cars whose bounding circle comes no closer
//                        than this to the player circle are skipped (default 12)
//               shape:   'obb'    exact 2D OBB-vs-circle using the car's heading (default)
//                        'circle' bounding-circle approximation, cr = max(1.0, L * 0.42) + player.r
//     result  (nx, nz) is the contact normal pointing from the car toward the player, depth > 0 is the
//             overlap in metres, pushX/pushZ = (nx, nz) * depth moves the player cleanly out,
//             normalSpeed >= 0 is the closing speed along the contact normal (feed straight into
//             fares.onBump(normalSpeed) and the recoil impulse), car is the exact vehicle object hit.
//             Deepest overlap wins; ties go to the closest car centre, then to the first in iteration order.

const clamp = (x, lo, hi) => (x < lo ? lo : x > hi ? hi : x);

// sim.js vehicle -> scene car. Scene: x = east, z = -north; (fx, fz) is the unit forward vector in (x, z).
// Fixtures missing rear-axle or heading fields fall back to the front axle and a zero heading.
export function carToScene(v) {
  const cx = (v.x + (typeof v.rx === 'number' ? v.rx : v.x)) / 2,
    cy = (v.y + (typeof v.ry === 'number' ? v.ry : v.y)) / 2,
    a = typeof v.an === 'number' ? v.an : 0;
  return {
    x: cx,
    z: -cy,
    fx: Math.cos(a),
    fz: -Math.sin(a),
    L: v.L || 4.0,
    W: v.W || 1.8,
    speed: v.v || 0,
    car: v,
  };
}

// Already-scene cars (carToScene outputs or hand-built fixtures) carry z but no y; raw sim vehicles carry
// y but no z — the two shapes are mutually exclusive, so the discriminator is unambiguous.
const asScene = (v) => (typeof v.z === 'number' && typeof v.y !== 'number' ? v : carToScene(v));

export function resolveTrafficBump(player, cars, opts = {}) {
  const maxDist = opts.maxDist ?? 12,
    shape = opts.shape ?? 'obb',
    px = player.x,
    pz = player.z,
    pr = player.r ?? 1.35,
    pvx = player.vx ?? 0,
    pvz = player.vz ?? 0;
  let best = null,
    bestD2 = 0;
  for (const raw of cars || []) {
    if (!raw) continue;
    const c = asScene(raw),
      L = c.L || 4.0,
      W = c.W || 1.8,
      speed = c.speed || 0,
      dx = px - c.x,
      dz = pz - c.z,
      d2 = dx * dx + dz * dz,
      halfL = L / 2,
      halfW = W / 2,
      // broad phase: skip when even the bounding circles are more than maxDist apart (surface gap)
      boundR = shape === 'circle' ? Math.max(1.0, L * 0.42) : Math.hypot(halfL, halfW),
      reach = maxDist + boundR + pr;
    if (d2 > reach * reach) continue;
    let nx, nz, depth;
    if (shape === 'circle') {
      const rr = boundR + pr;
      if (d2 >= rr * rr) continue;
      const d = Math.sqrt(d2);
      if (d > 1e-9) {
        nx = dx / d;
        nz = dz / d;
      } else {
        nx = 1; // exactly coincident centres: any normal will do, pick +x
        nz = 0;
      }
      depth = rr - d;
    } else {
      // exact 2D OBB-vs-circle: world -> car-local (along = forward axis, side = perp axis (-fz, fx))
      const along = dx * c.fx + dz * c.fz,
        side = dz * c.fx - dx * c.fz;
      if (Math.abs(along) <= halfL && Math.abs(side) <= halfW) {
        // player centre inside the box: exit along the least-penetration axis
        const penL = halfL - Math.abs(along) + pr,
          penW = halfW - Math.abs(side) + pr;
        if (penL <= penW) {
          const s = along >= 0 ? 1 : -1;
          nx = c.fx * s;
          nz = c.fz * s;
          depth = penL;
        } else {
          const s = side >= 0 ? 1 : -1;
          nx = -c.fz * s;
          nz = c.fx * s;
          depth = penW;
        }
      } else {
        // closest point on the box to the player centre, in world coords
        const cf = clamp(along, -halfL, halfL),
          cs = clamp(side, -halfW, halfW),
          qx = c.x + c.fx * cf - c.fz * cs,
          qz = c.z + c.fz * cf + c.fx * cs,
          ex = px - qx,
          ez = pz - qz,
          e2 = ex * ex + ez * ez;
        if (e2 >= pr * pr) continue;
        const d = Math.sqrt(e2);
        if (d > 1e-9) {
          nx = ex / d;
          nz = ez / d;
        } else {
          const dl = Math.sqrt(d2) || 1;
          nx = dx / dl;
          nz = dz / dl;
        }
        depth = pr - d;
      }
    }
    // closing speed along the contact normal (n points car -> player): positive when approaching,
    // whether the player drives into the car or the car drives into the player
    const normalSpeed = Math.max(0, (speed * c.fx - pvx) * nx + (speed * c.fz - pvz) * nz);
    if (!best || depth > best.depth || (depth === best.depth && d2 < bestD2)) {
      best = { hit: true, nx, nz, depth, normalSpeed, pushX: nx * depth, pushZ: nz * depth, car: raw };
      bestD2 = d2;
    }
  }
  return best;
}
