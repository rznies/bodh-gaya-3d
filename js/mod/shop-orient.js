// Which wall of a building is its shopfront: deterministically, the one facing the highest-class adjacent road.
// Pure module — no three.js, no DOM — so it unit-tests under node:test (see shop-orient.test.mjs).
// Road class, lower is bigger: 0 motorway, 1 trunk, 2 primary, 3 secondary, 4 tertiary, 5 residential, 6 service, 9 none.

// walls: [{ x, z, nx, nz, l, face }]; streetFn(wall) returns [kerb, cls] — metres from the wall to the kerb of the
// road it faces, and that road's class. Returns the qualifying wall with the lowest cls, tie-broken by the smallest
// kerb and then the longest l; null when no wall is within maxKerb of a road (the caller falls back to isFront()).
export function pickFrontWall(walls, streetFn, maxKerb = 18) {
  let best = null;
  for (const w of walls) {
    const [kerb, cls] = streetFn(w);
    if (!(kerb <= maxKerb)) continue; // beyond the kerb limit, or no road at all (99, NaN)
    if (!best || cls < best.cls || (cls === best.cls && (kerb < best.kerb || (kerb === best.kerb && w.l > best.w.l))))
      best = { w, kerb, cls };
  }
  return best ? best.w : null;
}

// Categories that keep a warm glow after dark — lodgings, temples, pharmacies — rather than shuttered retail.
const WARM = ['hotel', 'resort', 'lodg', 'guest', 'worship', 'temple', 'monast', 'religious', 'hospital', 'pharmacy', 'clinic', 'atm'];
export const isLodgingOrSacred = (category) => {
  const c = String(category || '').toLowerCase();
  return WARM.some((k) => c.includes(k));
};
