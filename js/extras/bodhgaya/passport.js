// Pilgrim Passport for Bodh Gaya (WO-030, Tier 3A Wave 1): the pure core behind the spot-stamp passport and the
// 12 Golden Lotuses. No imports, no DOM, no three.js at load — spots, lotuses and storage arrive by injection,
// so `node --test js/extras/bodhgaya/passport.test.mjs` runs it directly in Node.
//
//   LOTUSES               the 12 Golden Lotuses as Scene Points { id, name, x, y, z, hint }
//   bearingDegrees(dx, dz)   scene delta -> compass bearing in [0, 360): 0 = north (-Z), 90 = east (+X)
// WO-064 (Sprint 2): intentional stamping — createPassport gained `autoStamp` (default true, so every WO-030
// unit test keeps its exact semantics) and a separate passive `seen` set. With `autoStamp: false` (the live
// game passport in lotuses.js), check() records proximity as a 'seen' event instead of stamping: flying past
// a landmark never stamps it — the pilgrim stamps intentionally from the Passport drawer's Stamp button
// (game-hud.js). `seen` persists alongside `visited` (only while non-empty, so the WO-030 storage shape is
// byte-identical) and clears on reset().
//
//   createPassport({ spots, lotuses, storage, storageKey, spotRadius, lotusRadius, maxStampHeight, autoStamp }) -> passport
//     check(x, y, z, { isFlying, autoStamp })   stamp (or passively see) spots in range + collect lotuses
//                                                 in range -> new 'spot'/'seen'/'lotus' events
//     stampSpot(id) / collectLotus(id)   explicit idempotent unlocks (known ids only) -> event or null
//     getState()                      { visited, lotuses, visitedCount, totalSpots, lotusCount, totalLotuses }
//     hasSpot(id) / hasLotus(id)      membership tests
//     hasSeen(id)                     passive-proximity membership test (WO-064)
//     nearestUnvisitedSpot(x, z)      { id, name, local, x, z, dist, bearingDeg } or null when all stamped
//     nearestLotus(x, y, z)           { id, name, x, y, z, dist, bearingDeg } or null when all collected
//     reset()                         clear all sets, persist, fire { type: 'reset' }
//     onEvent(fn)                     subscribe -> unsubscribe; events: 'spot', 'lotus', 'complete', 'reset'
//
// Coordinates: CITY.spots tuples are MAP coords [id, name, local, east, north, ...]; Scene Points flip z = -north.
// LOTUSES below are already Scene Points (x = east, y = up, z = -north), so lotuses.js & game-hud.js consume them
// directly with zero flip bugs. check() returns only the newly unlocked 'spot'/'seen'/'lotus' events; 'complete'
// and 'reset' are notifications for onEvent listeners. State persists as JSON { visited: [], lotuses: [] }
// (plus an optional `seen: []` once any spot was passively seen) through the injected storage, else
// globalThis.localStorage, else this instance's memory only — every storage failure is swallowed (private
// mode) and one broken listener never silences the others.

// The 12 Golden Lotuses, verified against CITY.spots / docs/bodh-gaya/LANDMARKS.md plots. Scene Points:
// x = east, y = up, z = -north, metres from CITY.origin. Ground lotuses sit at eye height y = 1.8; the crown,
// sky and stupa lotuses are Fly targets (or walkable only up on the structure itself).
export const LOTUSES = [
  { id: 'lotus-mahabodhi-east', name: 'Mahabodhi East Gate Lotus', x: 862, y: 1.8, z: 232.6, hint: 'Outside Mahabodhi East Gate' },
  { id: 'lotus-mahabodhi-crown', name: 'Mahabodhi Crown Lotus', x: 787.8, y: 51, z: 232.6, hint: 'High above the Mahabodhi spire' },
  { id: 'lotus-muchalinda', name: 'Muchalinda Lotus', x: 722, y: 1.8, z: 370.9, hint: 'Beside Muchalinda Lotus Pond' },
  { id: 'lotus-great-buddha', name: 'Great Buddha Lotus', x: -163, y: 1.8, z: 823.6, hint: 'East approach to the Great Buddha' },
  { id: 'lotus-royal-thai', name: 'Royal Thai Lotus', x: 137, y: 1.8, z: 400, hint: 'By the Royal Thai Monastery' },
  { id: 'lotus-tergar', name: 'Tergar Courtyard Lotus', x: -71.7, y: 1.8, z: -552.5, hint: 'Outside Tergar Monastery' },
  { id: 'lotus-tegar-sky', name: 'Tergar Sky Lotus', x: -71.7, y: 24, z: -552.5, hint: "Above Tergar's golden roof" },
  { id: 'lotus-sri-lankan', name: 'Sri Lankan Dagoba Lotus', x: 642, y: 1.8, z: 120.9, hint: 'Beside the Sri Lankan bell stupa' },
  { id: 'lotus-cambodian', name: 'Cambodian Lotus', x: -105, y: 1.8, z: 862, hint: 'Front of the Cambodian Monastery' },
  { id: 'lotus-metta', name: 'Metta Gate Lotus', x: -236, y: 1.8, z: -147.7, hint: "At Metta Buddharam's gate" },
  { id: 'lotus-falgu', name: 'Falgu Sandbar Lotus', x: 1450, y: 1.8, z: 195, hint: 'Out on the golden Falgu sandbar' },
  { id: 'lotus-sujata', name: 'Sujata Stupa Lotus', x: 2005.5, y: 17.8, z: 29.2, hint: 'Atop Sujata Stupa in Bakraur' },
];

// Compass bearing of a scene delta in [0, 360): dx = 0, dz = -1 (north, -Z) -> 0; dx = 1, dz = 0 (east, +X) -> 90;
// dx = 0, dz = 1 (south, +Z) -> 180; dx = -1, dz = 0 (west, -X) -> 270. A zero delta has no direction, reads north.
export function bearingDegrees(dx, dz) {
  if (dx === 0 && dz === 0) return 0;
  return ((Math.atan2(dx, -dz) * 180) / Math.PI + 360) % 360;
}

export function createPassport({
  spots = [],
  lotuses = LOTUSES,
  storage = null,
  storageKey = 'bodhgaya.passport.v1',
  spotRadius = 85,
  lotusRadius = 10,
  maxStampHeight = 140,
  autoStamp = true, // WO-064: false -> check() records a passive 'seen', never a stamp
} = {}) {
  // Spots normalised to Scene Points { id, name, local, x, z }: tuples flip [east, north] -> x = east, z = -north;
  // plain objects are taken as scene { x, z } or map { east, north }. Anything without a usable id/coords is dropped.
  // nz keeps the flip from leaking negative zero: north = 0 must give z = 0, not -0.
  const nz = (v) => (v === 0 ? 0 : v);
  const spotList = (Array.isArray(spots) ? spots : [])
    .map((s) => {
      if (Array.isArray(s)) {
        const [id, name, local, east, north] = s;
        return { id, name, local, x: nz(east), z: nz(-north) };
      }
      if (s && typeof s === 'object') {
        const { id, name, local } = s;
        if (Number.isFinite(s.x) && Number.isFinite(s.z)) return { id, name, local, x: nz(s.x), z: nz(s.z) };
        if (Number.isFinite(s.east) && Number.isFinite(s.north)) return { id, name, local, x: nz(s.east), z: nz(-s.north) };
      }
      return null;
    })
    .filter((s) => s && typeof s.id === 'string' && Number.isFinite(s.x) && Number.isFinite(s.z));
  const lotusList = (Array.isArray(lotuses) ? lotuses : []).filter(
    (l) => l && typeof l.id === 'string' && Number.isFinite(l.x) && Number.isFinite(l.y) && Number.isFinite(l.z),
  );
  const totalSpots = spotList.length,
    totalLotuses = lotusList.length;

  // Storage: the injected getItem/setItem pair wins, else globalThis.localStorage, else memory only (the sets
  // below ARE the memory). Any throw — blocked, private mode, quota — drops the backend for the rest of the session.
  let backend = null;
  if (storage && typeof storage.getItem === 'function') backend = storage;
  else
    try {
      const ls = globalThis.localStorage;
      if (ls && typeof ls.getItem === 'function') backend = ls;
    } catch {
      backend = null;
    }

  // One read at creation. A blocked getItem kills the backend; corrupt JSON reads as empty but keeps the backend
  // so the next persist heals it. Anything that is not a plain { visited: [], lotuses: [] } shape reads as empty
  // (WO-064: an optional `seen` array rides along when present).
  const empty = () => ({ visited: [], lotuses: [], seen: [] });
  const read = () => {
    if (!backend) return empty();
    let raw = null;
    try {
      raw = backend.getItem(storageKey);
    } catch {
      backend = null;
      return empty();
    }
    if (typeof raw !== 'string' || !raw) return empty();
    try {
      const data = JSON.parse(raw);
      return {
        visited: Array.isArray(data?.visited) ? data.visited.filter((v) => typeof v === 'string') : [],
        lotuses: Array.isArray(data?.lotuses) ? data.lotuses.filter((v) => typeof v === 'string') : [],
        seen: Array.isArray(data?.seen) ? data.seen.filter((v) => typeof v === 'string') : [],
      };
    } catch {
      return empty();
    }
  };

  const initial = read(),
    visited = new Set(initial.visited),
    collected = new Set(initial.lotuses),
    seen = new Set(initial.seen), // WO-064: passive proximity, never a stamp
    listeners = new Set();

  const persist = () => {
    if (!backend) return; // no storage: the sets in this instance are the whole state
    try {
      // WO-064: `seen` is written only while non-empty, so a passport that never passively saw anything
      // persists the byte-identical WO-030 shape { visited, lotuses }
      const data = { visited: [...visited], lotuses: [...collected] };
      if (seen.size) data.seen = [...seen];
      backend.setItem(storageKey, JSON.stringify(data));
    } catch {
      backend = null; // blocked write: keep the session in memory only
    }
  };

  const fire = (event) => {
    for (const fn of [...listeners])
      try {
        fn(event);
      } catch {
        // one broken listener must not silence the others or break the passport
      }
  };

  const spotsDone = () => totalSpots > 0 && spotList.every((s) => visited.has(s.id)),
    lotusesDone = () => totalLotuses > 0 && lotusList.every((l) => collected.has(l.id));

  // The shared unlock path: unknown or already-unlocked ids are a no-op returning null; a fresh unlock persists,
  // fires its event, and fires { type: 'complete', total } when it finishes a whole track (all spots or all lotuses).
  const unlockSpot = (id) => {
    const spot = spotList.find((s) => s.id === id);
    if (!spot || visited.has(id)) return null;
    visited.add(id);
    persist();
    const event = { type: 'spot', item: spot };
    fire(event);
    if (spotsDone()) fire({ type: 'complete', total: totalSpots });
    return event;
  };
  const unlockLotus = (id) => {
    const lotus = lotusList.find((l) => l.id === id);
    if (!lotus || collected.has(id)) return null;
    collected.add(id);
    persist();
    const event = { type: 'lotus', item: lotus };
    fire(event);
    if (lotusesDone()) fire({ type: 'complete', total: totalLotuses });
    return event;
  };

  // One position sample: with autoStamp (the default) stamps every unvisited spot within spotRadius
  // horizontally and at or below maxStampHeight; with autoStamp: false (WO-064, the live game passport)
  // records each in-range spot once in the passive `seen` set and fires a 'seen' event instead — flying
  // past a landmark never stamps it. Collects every uncollected lotus within lotusRadius in 3D (x1.8 while
  // flying) either way. Returns the newly unlocked 'spot'/'seen'/'lotus' events, spots first; 'complete'
  // goes to onEvent listeners only. A per-call `autoStamp` overrides the instance default.
  const check = (x, y, z, { isFlying = false, autoStamp: stamp = autoStamp } = {}) => {
    const events = [];
    for (const spot of spotList) {
      if (visited.has(spot.id)) continue;
      if (y <= maxStampHeight && Math.hypot(x - spot.x, z - spot.z) <= spotRadius) {
        if (stamp) {
          const event = unlockSpot(spot.id);
          if (event) events.push(event);
        } else if (!seen.has(spot.id)) {
          seen.add(spot.id);
          persist();
          const event = { type: 'seen', item: spot };
          fire(event);
          events.push(event);
        }
      }
    }
    const radius = isFlying ? lotusRadius * 1.8 : lotusRadius;
    for (const lotus of lotusList) {
      if (collected.has(lotus.id)) continue;
      if (Math.hypot(x - lotus.x, y - lotus.y, z - lotus.z) <= radius) {
        const event = unlockLotus(lotus.id);
        if (event) events.push(event);
      }
    }
    return events;
  };

  const hasSpot = (id) => visited.has(id),
    hasLotus = (id) => collected.has(id),
    hasSeen = (id) => seen.has(id); // WO-064: passive proximity membership

  // Plain arrays, serialization-friendly; counts are the raw set sizes, totals the injected list sizes.
  const getState = () => ({
    visited: [...visited],
    lotuses: [...collected],
    visitedCount: visited.size,
    totalSpots,
    lotusCount: collected.size,
    totalLotuses,
  });

  // Nearest still-locked target in scene coords; bearingDeg points from the queried position toward the target
  // (0 = north -Z, 90 = east +X, 180 = south +Z, 270 = west -X). null when the track is complete.
  const nearestUnvisitedSpot = (x, z) => {
    let best = null;
    for (const spot of spotList) {
      if (visited.has(spot.id)) continue;
      const dist = Math.hypot(x - spot.x, z - spot.z);
      if (!best || dist < best.dist)
        best = {
          id: spot.id,
          name: spot.name,
          local: spot.local,
          x: spot.x,
          z: spot.z,
          dist,
          bearingDeg: bearingDegrees(spot.x - x, spot.z - z),
        };
    }
    return best;
  };
  const nearestLotus = (x, y, z) => {
    let best = null;
    for (const lotus of lotusList) {
      if (collected.has(lotus.id)) continue;
      const dist = Math.hypot(x - lotus.x, y - lotus.y, z - lotus.z);
      if (!best || dist < best.dist)
        best = {
          id: lotus.id,
          name: lotus.name,
          x: lotus.x,
          y: lotus.y,
          z: lotus.z,
          dist,
          bearingDeg: bearingDegrees(lotus.x - x, lotus.z - z),
        };
    }
    return best;
  };

  const reset = () => {
    visited.clear();
    collected.clear();
    seen.clear(); // WO-064: a reset pilgrim has not even seen the sites yet
    persist();
    fire({ type: 'reset' });
  };

  const onEvent = (fn) => {
    if (typeof fn !== 'function') return () => {};
    listeners.add(fn);
    return () => listeners.delete(fn);
  };

  return {
    check,
    stampSpot: unlockSpot,
    collectLotus: unlockLotus,
    getState,
    hasSpot,
    hasLotus,
    hasSeen,
    nearestUnvisitedSpot,
    nearestLotus,
    reset,
    onEvent,
  };
}
