// Rapier WASM physics for Bodh Gaya (WO-018, Tier 2B, ADR-009): a lazy-loaded @dimforge/rapier3d-compat world
// plus a pure moving-carpet streamer of static oriented cuboid colliders around the player, for the Walk and
// Drive modes. Map and Fly users never pay for it: the ~4 MB base64-WASM module is imported only when
// createLazyPhysics().ready() is first awaited, and cell boxes cost zero Rapier bodies until the player
// walks or drives within `radius` metres of them.
//
// Zero imports on purpose: the browser resolves `rapier` through the index.html import map
// ("rapier" -> ./lib/rapier/rapier.mjs, the vendored Apache-2.0 build, kept external in tools/build.mjs),
// while node --test passes '@dimforge/rapier3d-compat' or a relative path, so this file runs unchanged in
// both. Run the tests with:
//   node --test js/extras/bodhgaya/physics.test.mjs
//
//   extractCellBoxes(cellMeta, D)                        packed D.a/D.b cell data -> [{ key, x, z, halfL, halfW, halfH, yaw }]
//   ensureRapier(specifier = 'rapier')                   lazy one-time import + R.init() -> the Rapier namespace
//   makeRampBox({ key, x0, y0, x1, y1, z, halfW, ... })   solid sloped cuboid whose top face hits both endpoints
//   STATIC_COLLIDERS                                     Bodh Gaya's hand-built landmark/stair/stall box specs
//   createPhysicsWorld(R, { gravity, radius })           ground plane + candidate store + syncCarpet/raycastDown/step
//   createLazyPhysics({ cellHooks, radius, grid, ... })  hooks.cell/hooks.drop metadata now, Rapier world on .ready()
//
// All positions are Scene Points (GLOSSARY.md): x = east, y = up, z = -north, metres from CITY.origin.

// ---- pure geometry: decode the engine's packed cell boxes (same format js/mod/signs.js buildings() reads) ----

// Tiny debris needs no collider: skip anything under a metre in plan or under 1.5 m tall.
const MIN_L = 1,
  MIN_W = 1,
  MIN_H = 1.5;

// cellMeta = { cx, cy, GX, GY, S }: the cell's grid indices plus the engine grid constants (S = cell size in
// metres, GX/GY = grid origin in Map Points); an optional cellMeta.key prefixes every box key and defaults to
// `${cx}_${cy}` (the engine's own Cell.key). D is the decoded cell data whose D.a / D.b Uint16Arrays pack four
// words per building, exactly as js/mod/signs.js decodes them:
//   x = x0 + (D.a[i] / 65535) * S    z = z0 - (D.a[i + 1] / 65535) * S    (x0 = GX + cx * S, z0 = -(GY + cy * S))
//   L = D.a[i + 2] / 50              W = D.a[i + 3] / 50
//   H = D.b[i + 1] / 20              yaw = (D.b[i] / 65535) * Math.PI
// Returns [{ key, x, z, halfL, halfW, halfH, yaw }] with half extents ready for ColliderDesc.cuboid; the box
// base sits on the ground (y = 0..2*halfH) and yaw turns it about the Y axis, L along local +X.
export function extractCellBoxes(cellMeta, D) {
  const { cx, cy, GX, GY, S } = cellMeta,
    boxes = [];
  if (!D || !D.a || !D.b) return boxes;
  const x0 = GX + cx * S,
    z0 = -(GY + cy * S),
    cellKey = cellMeta.key || cx + '_' + cy;
  for (let i = 0; i + 3 < D.a.length && i + 1 < D.b.length; i += 4) {
    const L = D.a[i + 2] / 50,
      W = D.a[i + 3] / 50,
      H = D.b[i + 1] / 20;
    if (L < MIN_L || W < MIN_W || H < MIN_H) continue;
    boxes.push({
      key: cellKey + ':' + i,
      x: x0 + (D.a[i] / 65535) * S,
      z: z0 - (D.a[i + 1] / 65535) * S,
      halfL: L / 2,
      halfW: W / 2,
      halfH: H / 2,
      yaw: (D.b[i] / 65535) * Math.PI,
    });
  }
  return boxes;
}

// ---- pure geometry: a solid sloped ramp cuboid (WO-046, Tier 4C) ----

// makeRampBox({ key, x0, y0, x1, y1, z, halfW, thickness = 0.25 }) returns a box spec whose TOP surface passes
// exactly through (x0, y0, z) and (x1, y1, z): a solid cuboid `thickness` thick, pitched about Z by
// atan2(dy, dx) and `halfW` wide along Z, ready for addStaticBox / addStaticRamp. Endpoints are normalised so
// x0 <= x1 (a ramp descending toward +X just takes a negative pitch). The top-face normal of a box pitched by
// `pitch` about +Z is (-sin pitch, cos pitch, 0), so the centre sits halfH below the top-face midpoint along
// that normal — which puts the top face exactly through both endpoints.
export function makeRampBox({ key, x0, y0, x1, y1, z, halfW, thickness = 0.25 }) {
  if (x0 > x1) [x0, x1, y0, y1] = [x1, x0, y1, y0];
  const dx = x1 - x0,
    dy = y1 - y0,
    len = Math.hypot(dx, dy),
    pitch = Math.atan2(dy, dx),
    halfL = len / 2,
    halfH = thickness / 2;
  return {
    key,
    x: (x0 + x1) / 2 + Math.sin(pitch) * halfH,
    z,
    halfL,
    halfW,
    halfH,
    yaw: 0,
    pitch,
    centerY: (y0 + y1) / 2 - Math.cos(pitch) * halfH,
  };
}

// ---- Bodh Gaya's hand-built landmark colliders (WO-046, Tier 4C; WO-059 Bodhi enclosure), all in Scene Points ----
// Hand-built extras (the page.js Mahabodhi precinct, the Great Buddha pedestal, the East Approach Corridor
// stalls) have no Overture building boxes, so the Walk/Drive carpet gets these solid specs automatically through
// createLazyPhysics({ landmarks }) — pass landmarks: [] to opt out. Every axial gate opening stays wide open:
// the east wall splits at |z - 232.6| < 3.6 (the grand stair lane), the west/north/south walls at their 4.2 m
// axial gates, and the corridor stall strips clear the central 7 m lane (z = 229..236).
export const STATIC_COLLIDERS = [
  // the Mahabodhi East Gate grand staircase as one clean ramp: scene x 848.8..855.8, y 0.08 -> 1.55, 7.2 m wide
  makeRampBox({ key: 'mahabodhi:east-gate-ramp', x0: 848.8, y0: 0.08, x1: 855.8, y1: 1.55, z: 232.6, halfW: 3.6, thickness: 0.35 }),
  // the East Gate landing (top y = 1.55): scene x 855.8..859.3, z 227.0..238.2
  { key: 'mahabodhi:east-gate-landing', x: 857.55, z: 232.6, halfL: 1.75, halfW: 5.6, halfH: 0.775, baseY: 0 },
  // the East Corridor approach ramp: down from the landing (x 859.3, y 1.55) to the corridor walk (x 862.8, y 0.05)
  makeRampBox({ key: 'mahabodhi:east-corridor-ramp', x0: 859.3, y0: 1.55, x1: 862.8, y1: 0.05, z: 232.6, halfW: 3.6, thickness: 0.35 }),
  // the outer perimeter wall (top y = 2.04), split at all four axial gates
  { key: 'mahabodhi:wall-north-west', x: 755.75, z: 185.6, halfL: 29.95, halfW: 0.45, halfH: 1.02 },
  { key: 'mahabodhi:wall-north-east', x: 819.85, z: 185.6, halfL: 29.95, halfW: 0.45, halfH: 1.02 },
  { key: 'mahabodhi:wall-south-west', x: 755.75, z: 279.6, halfL: 29.95, halfW: 0.45, halfH: 1.02 },
  { key: 'mahabodhi:wall-south-east', x: 819.85, z: 279.6, halfL: 29.95, halfW: 0.45, halfH: 1.02 },
  { key: 'mahabodhi:wall-east-north', x: 848.8, z: 206.8, halfL: 0.45, halfW: 22.2, halfH: 1.02 },
  { key: 'mahabodhi:wall-east-south', x: 848.8, z: 258.4, halfL: 0.45, halfW: 22.2, halfH: 1.02 },
  { key: 'mahabodhi:wall-west-north', x: 726.8, z: 207.55, halfL: 0.45, halfW: 22.95, halfH: 1.02 },
  { key: 'mahabodhi:wall-west-south', x: 726.8, z: 257.65, halfL: 0.45, halfW: 22.95, halfH: 1.02 },
  // the main temple plinth core under the tower GLB
  { key: 'mahabodhi:plinth-core', x: 787.8, z: 232.6, halfL: 13.5, halfW: 13.5, halfH: 4.0 },
  // WO-059: the Bodhi Tree + Vajrasana enclosure — one solid box over the brass circumambulation rail
  // (rail half-extents RX = 8.5, RZ = 6.6 at the TREE scene point (760.8, 232.6) in mahabodhi-complex.js;
  // the box adds 0.1 m all round and stands 3 m tall, so Walk and Drive can never clip the trunk,
  // roots or Vajrasana railing). It sits inside the courtyard, clear of all four axial wall gates.
  { key: 'mahabodhi:bodhi-enclosure', x: 760.8, z: 232.6, halfL: 8.6, halfW: 6.7, halfH: 1.5 },
  // the Great Buddha Statue lotus pedestal
  { key: 'great-buddha:pedestal', x: -191.4, z: 823.6, halfL: 6.5, halfW: 6.5, halfH: 2.25 },
  // the East Approach Corridor stall strips, clear of the central 7 m lane (z 229..236)
  { key: 'corridor:stalls-north', x: 898.0, z: 224.3, halfL: 30.0, halfW: 1.5, halfH: 1.4 },
  { key: 'corridor:stalls-south', x: 898.0, z: 240.9, halfL: 30.0, halfW: 1.5, halfH: 1.4 },
];

// ---- lazy Rapier loader ----

// ensureRapier(specifier) imports the WASM build once per specifier and awaits R.init() before handing back
// the namespace. The browser calls it with the default 'rapier' (import map); node --test passes
// '@dimforge/rapier3d-compat'. A failed load is evicted so a later call can retry.
const rapierLoads = new Map();

export function ensureRapier(specifier = 'rapier') {
  let load = rapierLoads.get(specifier);
  if (!load) {
    load = (async () => {
      const mod = await import(specifier),
        R = mod.default || mod;
      await R.init();
      return R;
    })();
    rapierLoads.set(specifier, load);
    load.catch(() => rapierLoads.delete(specifier));
  }
  return load;
}

// ---- the moving-carpet physics world ----

// createPhysicsWorld(R, { gravity = -9.81, radius = 140 }) wraps one Rapier world with an infinite static
// ground plane whose top surface sits exactly at y = 0, plus a candidate store of box metadata
// (registerBoxes / dropCell / addStaticBox / addStaticRamp — zero Rapier cost) that syncCarpet(px, pz)
// materialises into static oriented cuboid colliders within `radius` metres of the player, evicting them
// beyond radius * 1.25 (hysteresis, so colliders do not thrash at the boundary). Landmark boxes join the same
// carpet through addStaticBox under the 'landmarks' cell key. Box schema (WO-046): { key, x, z, halfL, halfW,
// halfH, yaw, baseY, pitch, centerY } — baseY defaults to 0 (the box base height), pitch to 0 (a slope about
// local Z, radians) and centerY overrides the translation Y outright, so every WO-018 box spec works unchanged.
export function createPhysicsWorld(R, { gravity = -9.81, radius = 140 } = {}) {
  const world = new R.World({ x: 0, y: gravity, z: 0 });
  world.createCollider(R.ColliderDesc.cuboid(50000, 0.5, 50000).setTranslation(0, -0.5, 0)); // top face at y = 0

  const EXCLUDE_DYNAMIC = R.QueryFilterFlags ? R.QueryFilterFlags.EXCLUDE_DYNAMIC : 0,
    candidates = new Map(), // cellKey -> Map(boxKey -> box)
    active = new Map(); // boxKey -> { collider, cellKey, x, z }
  let last = null, // the last syncCarpet player position
    disposed = false;

  const bucket = (cellKey) => {
    let m = candidates.get(cellKey);
    if (!m) candidates.set(cellKey, (m = new Map()));
    return m;
  };
  // Orientation as one quaternion: a yaw about Y then a pitch about Z (WO-046). With pitch = 0 this is exactly
  // the old yaw-only quaternion (local +X turns to (cos yaw, 0, -sin yaw), matching signs.js); with yaw = 0 and
  // pitch > 0 the local +X axis tilts up (+Y), so a ramp rising toward +X takes pitch = atan2(dy, dx) > 0.
  const boxQuat = (yaw, pitch) => {
    const cy = Math.cos(yaw / 2),
      sy = Math.sin(yaw / 2),
      cp = Math.cos(pitch / 2),
      sp = Math.sin(pitch / 2);
    return { x: -sy * sp, y: sy * cp, z: cy * sp, w: cy * cp };
  };

  // Store candidate box metadata for one cell. Re-registering a key that is already active replaces its
  // collider, so the next syncCarpet rebuilds it from the new geometry.
  function registerBoxes(cellKey, boxes) {
    if (disposed) return;
    const m = bucket(cellKey);
    for (const b of boxes || []) {
      if (!b || b.key == null) continue;
      m.set(b.key, b);
      const a = active.get(b.key);
      if (a) {
        world.removeCollider(a.collider, false);
        active.delete(b.key);
      }
    }
  }

  // Forget a cell's candidates and evict its live colliders (the engine dropped the cell).
  function dropCell(cellKey) {
    if (disposed) return;
    candidates.delete(cellKey);
    for (const [key, a] of active)
      if (a.cellKey === cellKey) {
        world.removeCollider(a.collider, false);
        active.delete(key);
      }
  }

  // A landmark box { key, x, z, halfL, halfW, halfH, yaw, baseY, pitch, centerY } joins the carpet under the
  // 'landmarks' cell; when the player position is already known and the box is near, its collider appears at once.
  function addStaticBox(b) {
    if (disposed || !b || b.key == null) return;
    bucket('landmarks').set(b.key, b);
    if (last) syncCarpet(last.px, last.pz);
  }

  // A sloped walk/drive surface (WO-046): addStaticRamp(rampSpec) is addStaticBox(makeRampBox(rampSpec)) — one
  // solid cuboid whose top face passes through both ramp endpoints.
  function addStaticRamp(rampSpec) {
    addStaticBox(makeRampBox(rampSpec));
  }

  // The moving carpet: create static oriented cuboids for every candidate within `radius` of (px, pz) and
  // evict live colliders beyond radius * 1.25. Returns { active, added, removed } counts.
  function syncCarpet(px, pz) {
    if (disposed) return { active: 0, added: 0, removed: 0 };
    let added = 0,
      removed = 0;
    const near2 = radius * radius,
      far2 = near2 * 1.5625; // (radius * 1.25)^2
    for (const [cellKey, boxes] of candidates)
      for (const [key, b] of boxes) {
        if (active.has(key)) continue;
        const dx = b.x - px,
          dz = b.z - pz;
        if (dx * dx + dz * dz > near2) continue;
        const collider = world.createCollider(
          R.ColliderDesc.cuboid(b.halfL, b.halfH, b.halfW)
            .setTranslation(b.x, b.centerY ?? (b.baseY ?? 0) + b.halfH, b.z) // base on the ground by default
            .setRotation(boxQuat(b.yaw || 0, b.pitch || 0)),
        );
        active.set(key, { collider, cellKey, x: b.x, z: b.z });
        added++;
      }
    for (const [key, a] of active) {
      const dx = a.x - px,
        dz = a.z - pz;
      if (dx * dx + dz * dz > far2) {
        world.removeCollider(a.collider, false);
        active.delete(key);
        removed++;
      }
    }
    last = { px, pz };
    return { active: active.size, added, removed };
  }

  // Vehicle suspension probe: a ray straight down from (x, y, z). Dynamic bodies are excluded by default
  // (pass 0 as filterFlags to hit everything, e.g. debris). Returns { toi, y, normal } — y is the hit height —
  // or null when nothing solid lies within maxDist metres below. Rapier only shows newly created colliders
  // to ray casts after the next world.step() (removals apply at once), so the Walk/Drive loop order is
  // syncCarpet -> step -> raycastDown.
  function raycastDown(x, y, z, maxDist = 4, filterFlags = EXCLUDE_DYNAMIC) {
    if (disposed) return null;
    const hit = world.castRayAndGetNormal(new R.Ray({ x, y, z }, { x: 0, y: -1, z: 0 }), maxDist, true, filterFlags);
    if (!hit) return null;
    const toi = hit.timeOfImpact ?? hit.toi;
    return { toi, y: y - toi, normal: hit.normal };
  }

  // Advance the simulation; dt is clamped to 50 ms so a stalled frame cannot explode the solver.
  function step(dt) {
    if (disposed || !(dt > 0)) return;
    world.timestep = Math.min(dt, 0.05);
    world.step();
  }

  function dispose() {
    if (disposed) return;
    disposed = true;
    candidates.clear();
    active.clear();
    world.free();
  }

  return { R, world, radius, registerBoxes, dropCell, addStaticBox, addStaticRamp, syncCarpet, raycastDown, step, dispose };
}

// ---- lazy hook attachment ----

// createLazyPhysics({ cellHooks, radius = 140, grid, specifier = 'rapier', gravity, landmarks }) pushes cheap
// metadata-only callbacks onto hooks.cell / hooks.drop immediately — no WASM import, no Rapier world — and
// creates the real physics world only when .ready() is awaited (typically on the first Walk/Drive entry).
// `landmarks` (default STATIC_COLLIDERS, WO-046) registers Bodh Gaya's hand-built landmark/stair/stall boxes
// into the world on .ready(); pass landmarks: [] to opt out (synthetic unit tests).
// `grid` = { GX, GY, S } from js/engine.js is required whenever cellHooks is given, so cell boxes decode to
// the right Scene Points; it may also hang off cellHooks.grid. Before .ready(), syncCarpet / raycastDown /
// step are safe no-ops and registerBoxes / addStaticBox / dropCell only record metadata, replayed into the
// world by .ready(). Integration:
//   import { hooks, GX, GY, S } from '../../engine.js';
//   export const physics = createLazyPhysics({ cellHooks: hooks, grid: { GX, GY, S } });
//   await physics.ready(); // on first Walk/Drive entry
export function createLazyPhysics({ cellHooks, radius = 140, grid = null, specifier = 'rapier', gravity = -9.81, landmarks = STATIC_COLLIDERS } = {}) {
  const G = grid || (cellHooks && cellHooks.grid) || null;
  if (cellHooks && !G)
    throw new Error('createLazyPhysics: pass grid { GX, GY, S } from js/engine.js so cell boxes decode to the right Scene Points');
  const pending = new Map(), // cellKey -> boxes[], metadata only until .ready()
    keyOf = (cell) => cell.key || cell.cx + '_' + cell.cy;
  let phys = null,
    R = null;

  const onCell = (cell, D) => {
    const key = keyOf(cell),
      boxes = extractCellBoxes({ cx: cell.cx, cy: cell.cy, key, ...G }, D);
    if (phys) phys.registerBoxes(key, boxes);
    else pending.set(key, boxes);
  };
  const onDrop = (cell) => {
    pending.delete(keyOf(cell));
    if (phys) phys.dropCell(keyOf(cell));
  };
  if (cellHooks) {
    cellHooks.cell.push(onCell);
    cellHooks.drop.push(onDrop);
  }

  const api = {
    get R() {
      return R;
    },
    get world() {
      return phys ? phys.world : null;
    },
    radius,
    // Import the WASM build and create the world, replaying every cell seen so far. Idempotent.
    ready: async () => {
      if (!phys) {
        R = await ensureRapier(specifier);
        phys = createPhysicsWorld(R, { gravity, radius });
        if (landmarks) phys.registerBoxes('landmarks', landmarks); // WO-046: hand-built landmark colliders
        for (const [key, boxes] of pending) phys.registerBoxes(key, boxes); // caller boxes win key conflicts
        pending.clear();
      }
      return api;
    },
    registerBoxes: (cellKey, boxes) => (phys ? phys.registerBoxes(cellKey, boxes) : pending.set(cellKey, boxes)),
    dropCell: (cellKey) => {
      pending.delete(cellKey);
      if (phys) phys.dropCell(cellKey);
    },
    addStaticBox: (b) => {
      if (phys) phys.addStaticBox(b);
      else pending.set('landmarks', [...(pending.get('landmarks') || []), b]);
    },
    addStaticRamp: (spec) => api.addStaticBox(makeRampBox(spec)),
    syncCarpet: (px, pz) => (phys ? phys.syncCarpet(px, pz) : { active: 0, added: 0, removed: 0 }),
    raycastDown: (x, y, z, maxDist = 4, filterFlags) => (phys ? phys.raycastDown(x, y, z, maxDist, filterFlags) : null),
    step: (dt) => {
      if (phys) phys.step(dt);
    },
    dispose: () => {
      if (cellHooks) {
        const i = cellHooks.cell.indexOf(onCell),
          j = cellHooks.drop.indexOf(onDrop);
        if (i >= 0) cellHooks.cell.splice(i, 1);
        if (j >= 0) cellHooks.drop.splice(j, 1);
      }
      if (phys) phys.dispose();
      phys = null;
      R = null;
      pending.clear();
    },
  };
  return api;
}
