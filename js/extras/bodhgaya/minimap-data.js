// WO-050 (Tier 4D): the pure data layer of the Bodh Gaya road/river/pond minimap, the quality presets and the
// virtual-thumbstick clamp. 100% pure at load — zero three.js, zero DOM, zero city.js imports — so this module
// is safe to unit-test under plain `node --test` and safe to statically import from game-hud.js.
//
// Coordinate contract (see AGENTS.md "Coordinate flip"): the city pipeline works in map metres
// [east, north] from CITY.origin, while the three.js scene uses [x, z] with z = -north. Every decoder here
// accepts map-space input and emits SCENE space: x = east, z = -north.
//
//   decodeCellRoads(cellMeta, D, opts)  cell road ribbons (D.g) -> compact scene segments [{ x0, z0, x1, z1, c, w }]
//   decodeRiver(rawRiver)               data/river.json -> scene polylines [[[x, z, hw], ...], ...]
//   createMinimapStore()                the cell/river/pond store with a bbox spatial query
//   QUALITY_PRESETS                     the three engine quality tiers shown in the Settings drawer
//   clampStick(dx, dy, maxR)            pointer offset -> normalized stick vector { x, y } in [-1, 1]
//   findRoadRoute(store, fromX, fromZ, toX, toZ, opts)  WO-061: A* over the snapped road graph ->
//                                       scene waypoints [[x, z], ...] (direct-line fallback)
//   nextTurnHint(routePts, px, pz, headingDeg, opts)    WO-061: null | { dir, dist } for the next
//                                       >=35° bend ahead, read against the player's heading
//   distToRoute(routePts, px, pz)       WO-061: point-to-polyline distance (the deviation test)
//   computeDriveMotionFactor(speedKmh, opts)  WO-069: the speed-gated drive motion-blur amount 0..0.85
//                                       (pure; lens.js imports it from here because lens.js itself pulls
//                                       in three.js, which plain node --test cannot resolve)

// Decodes the flat road ribbons of one streamed cell into lightweight scene-space segments.
//
// cellMeta = { cx, cy, GX, GY, S }: the cell's grid coordinates plus the engine's grid origin and cell size
// (js/engine.js exports S = 1250, GX = CITY.grid.x, GY = CITY.grid.y). D is the worker's raw cell data; the
// road ribbons live in D.g as a vertex soup mirroring js/mod/citystreets.js `lines()`:
//   - a has 4 floats per vertex: [edge, s (running length), w (road width), k (class flags)]
//   - p has 3 floats per vertex; vertices v and v+1 are the two sides of the ribbon cross-section, so the
//     centreline point of cross-section v is the midpoint of p[v*3..] and p[v*3+3..]
//   - the loop steps v += 2 while v + 1 < a.length / 4; road class c = k % 16, flat roads are c in 1..6
//   - map [east, north] = [ox + (p[v*3] + p[v*3+3])/2, oy - (p[v*3+2] + p[v*3+5])/2] with
//     ox = GX + (cx + 0.5) * S, oy = GY + (cy + 0.5) * S; scene [x, z] = [east, -north]
//
// Consecutive cross-sections of the same ribbon (same k and w, strictly increasing s) are chained into
// polylines; vertices closer than minStep metres to the last emitted point are merged away so each cell
// holds compact crisp lines. The result is capped at maxSegs, preferring lower c (main roads) and then
// wider w, while keeping the original spatial order among the survivors. Returns [] on any missing data.
export function decodeCellRoads(cellMeta, D, { maxSegs = 600, minStep = 8 } = {}) {
  const g = D?.g;
  if (!g || !g.p || !g.a) return [];
  const { p, a } = g,
    { cx = 0, cy = 0, GX = 0, GY = 0, S = 1250 } = cellMeta ?? {},
    ox = GX + (cx + 0.5) * S,
    oy = GY + (cy + 0.5) * S,
    n = Math.floor(a.length / 4);
  if (n < 2 || p.length < n * 3) return [];

  const segs = [];
  let cur = null; // the open ribbon: { k, w, c, s, lx, lz } — lx/lz is the last EMITTED point
  for (let v = 0; v + 1 < n; v += 2) {
    const s = a[v * 4 + 1],
      w = a[v * 4 + 2],
      k = a[v * 4 + 3],
      c = ((k % 16) + 16) % 16,
      x = ox + (p[v * 3] + p[v * 3 + 3]) / 2,
      z = -(oy - (p[v * 3 + 2] + p[v * 3 + 5]) / 2); // scene z = -north
    if (c < 1 || c > 6 || !Number.isFinite(x) || !Number.isFinite(z)) {
      cur = null; // non-road or corrupt vertex: breaks the ribbon
      continue;
    }
    if (!cur || cur.k !== k || cur.w !== w || s <= cur.s) {
      cur = { k, w, c, s, lx: x, lz: z }; // a new ribbon opens; its first point stays pending
      continue;
    }
    cur.s = s;
    if (Math.hypot(x - cur.lx, z - cur.lz) >= minStep) {
      segs.push({ x0: cur.lx, z0: cur.lz, x1: x, z1: z, c, w });
      cur.lx = x;
      cur.lz = z;
    }
  }

  if (segs.length <= maxSegs) return segs;
  // over budget: keep the lower-class / wider main roads, preserving spatial order among the survivors
  const keep = segs
    .map((s, i) => i)
    .sort((i, j) => segs[i].c - segs[j].c || segs[j].w - segs[i].w || i - j)
    .slice(0, maxSegs)
    .sort((i, j) => i - j);
  return keep.map((i) => segs[i]);
}

// Converts data/river.json into scene polylines [[[x, z, hw], ...], ...] with z = -north.
// Accepts both shapes found in the wild: a single flat polyline [[east, north, hw], ...] (the current
// data/river.json) and an array of polylines [[[east, north, hw], ...], ...]. Invalid points are skipped,
// polylines left with fewer than 2 valid points are dropped, and any invalid input safely returns [].
export function decodeRiver(rawRiver) {
  if (!Array.isArray(rawRiver)) return [];
  const lines = Array.isArray(rawRiver[0]) && typeof rawRiver[0][0] === 'number' ? [rawRiver] : rawRiver,
    out = [];
  for (const line of lines) {
    if (!Array.isArray(line)) continue;
    const pts = [];
    for (const pt of line) {
      if (!Array.isArray(pt) || pt.length < 3) continue;
      const [e, n, hw] = pt;
      if (!Number.isFinite(e) || !Number.isFinite(n) || !Number.isFinite(hw)) continue;
      pts.push([e, -n, hw]);
    }
    if (pts.length >= 2) out.push(pts);
  }
  return out;
}

// The minimap store: streamed cell road segments keyed by cell key, plus the static river polylines and
// pond ellipses (all in scene coordinates). getNearSegments does a bounding-box overlap cull against the
// square [x - range, z - range, x + range, z + range] — cheap enough to run on the HUD's slow tick.
export function createMinimapStore() {
  const cells = new Map(),
    store = {
      cells,
      river: [],
      ponds: [],
      setCell(key, segs) {
        if (key == null) return;
        if (Array.isArray(segs) && segs.length) cells.set(String(key), segs);
        else cells.delete(String(key));
      },
      dropCell(key) {
        if (key != null) cells.delete(String(key));
      },
      setRiver(polylines) {
        store.river = Array.isArray(polylines) ? polylines : [];
      },
      // ponds arrive as map [east, north, hw, hh] (CITY.ponds) and are flipped to scene [x, z, hw, hh]
      setPonds(ponds) {
        store.ponds = (Array.isArray(ponds) ? ponds : [])
          .filter(
            (p) =>
              Array.isArray(p) &&
              p.length >= 4 &&
              Number.isFinite(p[0]) &&
              Number.isFinite(p[1]) &&
              Number.isFinite(p[2]) &&
              Number.isFinite(p[3]),
          )
          .map((p) => [p[0], -p[1], p[2], p[3]]);
      },
      getNearSegments(x, z, range) {
        const x0 = x - range,
          z0 = z - range,
          x1 = x + range,
          z1 = z + range,
          out = [];
        for (const segs of cells.values())
          for (const s of segs) {
            if (Math.max(s.x0, s.x1) < x0 || Math.min(s.x0, s.x1) > x1) continue;
            if (Math.max(s.z0, s.z1) < z0 || Math.min(s.z0, s.z1) > z1) continue;
            out.push(s);
          }
        return out;
      },
    };
  return store;
}

// The three engine quality tiers offered in the Settings drawer (WO-050). `scale` is capped to the
// device pixel ratio at apply time so High never renders above the screen's own pixels. `tier` (WO-069)
// is copied into the engine's Q.tier by game-hud.js's applyQuality — lens.js reads `settings.tier ??
// E.Q.tier`, so the ladder drives AO, motion blur, DoF, streaks and the planar mirror cadence too.
export const QUALITY_PRESETS = {
  low: { label: 'Low (Fast)', scale: 0.75, shadow: 1024, mirror: false, taa: false, trees: 900, tier: 0 },
  balanced: { label: 'Balanced', scale: 1.0, shadow: 2048, mirror: true, taa: true, trees: 2300, tier: 1 },
  high: { label: 'High (Sharp)', scale: 1.5, shadow: 2048, mirror: true, taa: true, trees: 3200, tier: 2 },
};

// WO-069: the speed-gated drive motion-blur amount, 0..0.85. Pure (no three.js, no DOM) and exported
// from here so js/mod/lens.js can import it and node --test can reach it (lens.js itself imports
// three.js, which Node cannot resolve). Returns 0 when the blur is disabled, when the visitor prefers
// reduced motion, on a non-finite speed, and at or below 18 km/h; then smoothsteps from 18..45 km/h up
// to 0.85 and clamps to [0, 0.85], so a parked or crawling rickshaw never blurs and top speed never
// over-blurs.
export function computeDriveMotionFactor(speedKmh, { enabled = true, calm = false } = {}) {
  if (!enabled || calm || !Number.isFinite(speedKmh) || speedKmh <= 18) return 0;
  const t = Math.min(1, (speedKmh - 18) / (45 - 18)), s = t * t * (3 - 2 * t);
  return Math.min(0.85, Math.max(0, s * 0.85));
}

// A pure virtual-thumbstick clamp: a pointer offset (dx, dy) in px from the pad centre becomes a stick
// vector { x, y } normalized to [-1, 1]. Deflection past maxR px clamps to magnitude 1 (diagonals included),
// and anything inside the tiny 0.12 deadzone (of maxR) reports exactly { x: 0, y: 0 }.
export function clampStick(dx, dy, maxR = 40) {
  const r = Math.hypot(dx, dy);
  if (!(r > 0) || !(maxR > 0)) return { x: 0, y: 0 };
  const mag = r / maxR;
  if (mag <= 0.12) return { x: 0, y: 0 };
  const m = Math.min(1, mag);
  return { x: (dx / r) * m, y: (dy / r) * m };
}

// ---- WO-061 (Sprint 1 Wave 2): the road-following fare route — a pure lightweight pathfinder over the ----
// ---- minimap store's road segments, plus the next-turn hint and the route-deviation distance. ----------

// The straight-line fallback every routing failure returns: just the two endpoints.
const directRoute = (fromX, fromZ, toX, toZ) => [
  [fromX, fromZ],
  [toX, toZ],
];

// WO-061: a road-following route between two scene points over the minimap store's streamed road segments.
// Builds a snapped adjacency graph from store.getNearSegments() around the from->to midpoint (endpoints
// quantized to 12 m buckets so intersecting ribbons join cleanly at intersections), then runs A* (Euclidean
// heuristic) from the road node nearest the origin to the node nearest the destination. Returns scene
// waypoints [[x, z], ...] — the exact from/to bookending the snapped road nodes — or the direct
// [[from], [to]] fallback when the graph is empty, either end cannot snap within snapDist, or A* cannot
// connect them (disconnected roads, or the maxNodes expansion budget ran out). Pure: no DOM, no three.js.
export function findRoadRoute(store, fromX, fromZ, toX, toZ, { maxNodes = 600, snapDist = 18 } = {}) {
  const fallback = directRoute(fromX, fromZ, toX, toZ);
  if (!store || typeof store.getNearSegments !== 'function') return fallback;
  if (![fromX, fromZ, toX, toZ].every(Number.isFinite)) return fallback;
  const midX = (fromX + toX) / 2,
    midZ = (fromZ + toZ) / 2,
    range = Math.hypot(toX - fromX, toZ - fromZ) / 2 + snapDist + 60;
  let segs = [];
  try {
    segs = store.getNearSegments(midX, midZ, range) || [];
  } catch {
    return fallback;
  }
  if (!segs.length) return fallback;

  // ---- the snapped graph: 12 m endpoint buckets, positions averaged over each bucket's members ----
  const BUCKET = 12,
    nodes = new Map(),
    keyOf = (x, z) => `${Math.round(x / BUCKET)},${Math.round(z / BUCKET)}`,
    nodeAt = (x, z) => {
      const k = keyOf(x, z);
      let n = nodes.get(k);
      if (!n) nodes.set(k, (n = { x: 0, z: 0, n: 0, edges: [] }));
      n.x += x;
      n.z += z;
      n.n += 1;
      return n;
    };
  for (const s of segs) {
    if (!s || ![s.x0, s.z0, s.x1, s.z1].every(Number.isFinite)) continue;
    const a = nodeAt(s.x0, s.z0),
      b = nodeAt(s.x1, s.z1);
    if (a === b) continue; // both ends in one bucket: no usable edge
    const w = Math.hypot(s.x1 - s.x0, s.z1 - s.z0);
    a.edges.push({ to: b, w });
    b.edges.push({ to: a, w });
  }
  if (!nodes.size) return fallback;
  for (const n of nodes.values()) {
    n.x /= n.n;
    n.z /= n.n;
  }

  // ---- snap both ends to their nearest road node within snapDist ----
  const nearest = (x, z) => {
    let best = null,
      bestD = Infinity;
    for (const n of nodes.values()) {
      const d = Math.hypot(n.x - x, n.z - z);
      if (d < bestD) (bestD = d), (best = n);
    }
    return bestD <= snapDist ? best : null;
  };
  const startN = nearest(fromX, fromZ),
    goalN = nearest(toX, toZ);
  if (!startN || !goalN) return fallback;

  // ---- A* over the graph, Euclidean heuristic, capped at maxNodes expansions ----
  const h = (n) => Math.hypot(n.x - goalN.x, n.z - goalN.z),
    gScore = new Map([[startN, 0]]),
    came = new Map(),
    closed = new Set(),
    open = [startN];
  let found = startN === goalN,
    expanded = 0;
  while (!found && open.length && expanded < maxNodes) {
    let bi = 0,
      bf = Infinity;
    for (let i = 0; i < open.length; i++) {
      const f = (gScore.get(open[i]) ?? Infinity) + h(open[i]);
      if (f < bf) (bf = f), (bi = i);
    }
    const cur = open.splice(bi, 1)[0];
    if (cur === goalN) {
      found = true;
      break;
    }
    if (closed.has(cur)) continue;
    closed.add(cur);
    expanded += 1;
    for (const e of cur.edges) {
      const tentative = (gScore.get(cur) ?? Infinity) + e.w;
      if (tentative < (gScore.get(e.to) ?? Infinity)) {
        gScore.set(e.to, tentative);
        came.set(e.to, cur);
        if (!closed.has(e.to)) open.push(e.to);
      }
    }
  }
  if (!found) return fallback;

  // ---- reconstruct: the exact from/to bookending the snapped road nodes, near-duplicates merged ----
  const chain = [];
  for (let cur = goalN; cur; cur = came.get(cur)) chain.push([cur.x, cur.z]);
  chain.reverse();
  const pts = [[fromX, fromZ]];
  for (const p of chain) {
    const last = pts[pts.length - 1];
    if (Math.hypot(p[0] - last[0], p[1] - last[1]) > 0.5) pts.push(p);
  }
  const tail = pts[pts.length - 1];
  if (Math.hypot(toX - tail[0], toZ - tail[1]) > 0.5) pts.push([toX, toZ]);
  else pts[pts.length - 1] = [toX, toZ];
  return pts;
}

// WO-061: the shortest distance from a scene point to a route polyline (the fare-deviation test).
// Returns Infinity for a missing/degenerate route or a non-finite point. Pure.
export function distToRoute(routePts, px, pz) {
  if (!Array.isArray(routePts) || !routePts.length || !Number.isFinite(px) || !Number.isFinite(pz)) return Infinity;
  const pts = routePts.filter((p) => Array.isArray(p) && p.length >= 2 && Number.isFinite(p[0]) && Number.isFinite(p[1]));
  if (!pts.length) return Infinity;
  if (pts.length === 1) return Math.hypot(px - pts[0][0], pz - pts[0][1]);
  let best = Infinity;
  for (let i = 0; i + 1 < pts.length; i++) {
    const ax = pts[i][0],
      az = pts[i][1],
      dx = pts[i + 1][0] - ax,
      dz = pts[i + 1][1] - az,
      len2 = dx * dx + dz * dz,
      t = len2 > 0 ? Math.max(0, Math.min(1, ((px - ax) * dx + (pz - az) * dz) / len2)) : 0,
      qx = ax + dx * t - px,
      qz = az + dz * t - pz,
      d = Math.hypot(qx, qz);
    if (d < best) best = d;
  }
  return best;
}

// WO-061: the next turn hint along a route polyline — null, or { dir: 'left' | 'right' | 'straight', dist }
// for the first bend of >= minBendDeg (default 35°) ahead of the player. The player is projected onto the
// polyline; vertices at or behind them are skipped and the scan stops `lookahead` metres (default 260)
// along the route. `dist` is the along-route distance from the player to the bend. The direction is read
// against the player's own heading (headingDeg, compass: 0 = north = -Z, 90 = east = +X): 'left'/'right'
// when the outgoing road sits >= minBendDeg off the current heading, 'straight' when the player is already
// lined up with it (the road bends, but no steering action is needed). Scene-plane sign convention:
// cross > 0 means the outgoing road bears right of the heading (north -> east, east -> south). Pure.
export function nextTurnHint(routePts, px, pz, headingDeg, { minBendDeg = 35, lookahead = 260 } = {}) {
  if (!Array.isArray(routePts) || !Number.isFinite(px) || !Number.isFinite(pz)) return null;
  const pts = routePts.filter((p) => Array.isArray(p) && p.length >= 2 && Number.isFinite(p[0]) && Number.isFinite(p[1]));
  if (pts.length < 2) return null;
  // cumulative along-route distances
  const cum = [0];
  for (let i = 0; i + 1 < pts.length; i++)
    cum.push(cum[i] + Math.hypot(pts[i + 1][0] - pts[i][0], pts[i + 1][1] - pts[i][1]));
  // project the player onto the polyline (nearest segment wins)
  let bestSeg = 0,
    bestT = 0,
    bestD2 = Infinity;
  for (let i = 0; i + 1 < pts.length; i++) {
    const ax = pts[i][0],
      az = pts[i][1],
      dx = pts[i + 1][0] - ax,
      dz = pts[i + 1][1] - az,
      len2 = dx * dx + dz * dz,
      t = len2 > 0 ? Math.max(0, Math.min(1, ((px - ax) * dx + (pz - az) * dz) / len2)) : 0,
      qx = ax + dx * t - px,
      qz = az + dz * t - pz,
      d2 = qx * qx + qz * qz;
    if (d2 < bestD2) (bestD2 = d2), (bestSeg = i), (bestT = t);
  }
  const playerS = cum[bestSeg] + (cum[bestSeg + 1] - cum[bestSeg]) * bestT;
  // the player's heading vector in scene (x, z): compass 0 = north = (0, -1), 90 = east = (1, 0)
  const hr = ((+headingDeg || 0) * Math.PI) / 180,
    hx = Math.sin(hr),
    hz = -Math.cos(hr);
  for (let i = 1; i + 1 < pts.length; i++) {
    const s = cum[i];
    if (s <= playerS + 1) continue; // at or behind the player
    if (s - playerS > lookahead) break; // beyond the lookahead: no hint this far out
    const inX = pts[i][0] - pts[i - 1][0],
      inZ = pts[i][1] - pts[i - 1][1],
      outX = pts[i + 1][0] - pts[i][0],
      outZ = pts[i + 1][1] - pts[i][1],
      inL = Math.hypot(inX, inZ),
      outL = Math.hypot(outX, outZ);
    if (inL < 1e-6 || outL < 1e-6) continue;
    const bend = (Math.acos(Math.max(-1, Math.min(1, (inX * outX + inZ * outZ) / (inL * outL)))) * 180) / Math.PI;
    if (bend < minBendDeg) continue;
    // the bend is real: read its direction against the player's own heading
    const ox = outX / outL,
      oz = outZ / outL,
      rel = (Math.atan2(hx * oz - hz * ox, hx * ox + hz * oz) * 180) / Math.PI;
    return { dir: Math.abs(rel) < minBendDeg ? 'straight' : rel > 0 ? 'right' : 'left', dist: s - playerS };
  }
  return null;
}
