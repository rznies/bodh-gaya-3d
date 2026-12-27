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
// (registerBoxes / dropCell / addStaticBox — zero Rapier cost) that syncCarpet(px, pz) materialises into
// static oriented cuboid colliders within `radius` metres of the player, evicting them beyond radius * 1.25
// (hysteresis, so colliders do not thrash at the boundary). Landmark boxes join the same carpet through
// addStaticBox under the 'landmarks' cell key.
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
  // A yaw about the Y axis as a quaternion; local +X turns to (cos yaw, 0, -sin yaw), matching signs.js.
  const yawQuat = (yaw) => ({ x: 0, y: Math.sin(yaw / 2), z: 0, w: Math.cos(yaw / 2) });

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

  // A landmark box { key, x, z, halfL, halfW, halfH, yaw } joins the carpet under the 'landmarks' cell; when
  // the player position is already known and the box is near, its collider appears at once.
  function addStaticBox(b) {
    if (disposed || !b || b.key == null) return;
    bucket('landmarks').set(b.key, b);
    if (last) syncCarpet(last.px, last.pz);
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
            .setTranslation(b.x, b.halfH, b.z) // base on the ground, top at 2 * halfH
            .setRotation(yawQuat(b.yaw || 0)),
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

  return { R, world, radius, registerBoxes, dropCell, addStaticBox, syncCarpet, raycastDown, step, dispose };
}

// ---- lazy hook attachment ----

// createLazyPhysics({ cellHooks, radius = 140, grid, specifier = 'rapier', gravity }) pushes cheap
// metadata-only callbacks onto hooks.cell / hooks.drop immediately — no WASM import, no Rapier world — and
// creates the real physics world only when .ready() is awaited (typically on the first Walk/Drive entry).
// `grid` = { GX, GY, S } from js/engine.js is required whenever cellHooks is given, so cell boxes decode to
// the right Scene Points; it may also hang off cellHooks.grid. Before .ready(), syncCarpet / raycastDown /
// step are safe no-ops and registerBoxes / addStaticBox / dropCell only record metadata, replayed into the
// world by .ready(). Integration:
//   import { hooks, GX, GY, S } from '../../engine.js';
//   export const physics = createLazyPhysics({ cellHooks: hooks, grid: { GX, GY, S } });
//   await physics.ready(); // on first Walk/Drive entry
export function createLazyPhysics({ cellHooks, radius = 140, grid = null, specifier = 'rapier', gravity = -9.81 } = {}) {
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
        for (const [key, boxes] of pending) phys.registerBoxes(key, boxes);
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
