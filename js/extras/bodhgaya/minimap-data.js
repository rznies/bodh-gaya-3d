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
// device pixel ratio at apply time so High never renders above the screen's own pixels.
export const QUALITY_PRESETS = {
  low: { label: 'Low (Fast)', scale: 0.75, shadow: 1024, mirror: false, taa: false, trees: 900 },
  balanced: { label: 'Balanced', scale: 1.0, shadow: 2048, mirror: true, taa: true, trees: 2300 },
  high: { label: 'High (Sharp)', scale: 1.5, shadow: 2048, mirror: true, taa: true, trees: 3200 },
};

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
