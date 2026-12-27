// Live weather for Bodh Gaya (WO-016, issue #12): the real sky over the town, read key-free from Open-Meteo and
// mapped onto the four kinds js/mod/weather.js knows: clear, haze, rain, storm. A pure module: no imports and no
// DOM at load, so `node --test` runs it directly; everything browser-shaped (fetch, storage, the weather mod)
// arrives by injection, and every failure is silent.
//
//   mapWmoWeather(code, visibilityM)                        WMO code + visibility in metres -> one of the four kinds
//   syncLiveWeather({ lat, lon, setWeather, fetchFn, nowMs, cache })   one sync -> the kind, or null when offline
//   startLiveWeather({ setWeather, ... })                   sync now, then every 10 min and on tab focus -> { kind, stop }

const TTL = 600000, // a cached reading is good for 10 minutes
  TIMEOUT = 8000, // give up on the network after 8 s
  KEY = 'bodh-gaya-live-weather',
  memory = { at: 0, kind: null }; // the cache when none is handed in

// WMO weather interpretation codes -> our four kinds, checked in this order: storm and rain codes win over low
// visibility, and low visibility wins over a dry code. Anything unknown (snow, null, garbage) is haze, the
// Bodh Gaya winter default.
export function mapWmoWeather(wmoCode, visibilityM = 10000) {
  const code = typeof wmoCode === 'number' && Number.isFinite(wmoCode) ? wmoCode : NaN,
    vis = typeof visibilityM === 'number' && Number.isFinite(visibilityM) ? visibilityM : 10000;
  if (code === 95 || code === 96 || code === 99) return 'storm'; // thunderstorm, with or without hail
  if ((code >= 51 && code <= 67) || (code >= 80 && code <= 82)) return 'rain'; // drizzle, rain, freezing rain, showers
  if (code === 45 || code === 48 || vis < 4500 || (code === 3 && vis < 7000)) return 'haze'; // fog, or simply thick air
  if (code === 0 || code === 1 || code === 2 || code === 3) return 'clear'; // clear to overcast, and dry
  return 'haze';
}

const url = (lat, lon) =>
  `https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}&current=weather_code,visibility,cloud_cover`;

// The cache is either a plain object carrying { at, kind } or a wrapper with get(key) / set(key, json) around
// something like localStorage. Unreadable or blocked storage reads as an empty cache; failed writes are dropped.
function readCache(cache) {
  if (!cache) return memory;
  if (typeof cache.get !== 'function') return cache;
  try {
    const raw = cache.get(KEY);
    return typeof raw === 'string' ? JSON.parse(raw) : raw && typeof raw === 'object' ? raw : null;
  } catch {
    return null;
  }
}

function writeCache(cache, entry) {
  if (!cache) {
    memory.at = entry.at;
    memory.kind = entry.kind;
  } else if (typeof cache.set === 'function') {
    try {
      cache.set(KEY, JSON.stringify(entry));
    } catch {
      // a full or blocked storage is not worth surfacing
    }
  } else {
    cache.at = entry.at;
    cache.kind = entry.kind;
  }
}

// One sync with the live sky over Bodh Gaya. Returns the kind that was applied, the cached kind while the cache
// is still fresh, or null, silently, on any network error, timeout or bad JSON. setWeather(kind, 12) fires only
// when a live response arrives; a fresh cache is returned as-is, and a failure never throws, never caches and
// never touches setWeather.
export async function syncLiveWeather({
  lat = 24.696,
  lon = 84.986,
  setWeather,
  fetchFn = globalThis.fetch,
  nowMs = Date.now(),
  cache = null,
} = {}) {
  try {
    const hit = readCache(cache);
    if (hit && typeof hit.kind === 'string' && typeof hit.at === 'number' && hit.at <= nowMs && nowMs - hit.at < TTL)
      return hit.kind;
    if (typeof fetchFn !== 'function') return null;
    const ctrl = typeof AbortController === 'function' ? new AbortController() : null,
      timer = ctrl ? setTimeout(() => ctrl.abort(), TIMEOUT) : null;
    let kind;
    try {
      const r = await fetchFn(url(lat, lon), ctrl ? { signal: ctrl.signal } : undefined);
      if (!r || !r.ok) return null;
      const c = (await r.json())?.current;
      if (!c || typeof c !== 'object') return null;
      kind = mapWmoWeather(c.weather_code ?? null, c.visibility);
    } finally {
      if (timer) clearTimeout(timer);
    }
    writeCache(cache, { at: nowMs, kind });
    if (typeof setWeather === 'function') setWeather(kind, 12);
    return kind;
  } catch {
    return null; // offline, timed out, bad JSON: the sky stays as it is, and nobody hears about it
  }
}

// Wire the live sky into the page: one sync now, then one every 10 minutes and another whenever the tab comes
// back into view. Everything is injectable for tests; in the browser setWeather defaults to the weather mod's own
// set() and the cache to localStorage. -> { kind, stop }, kind being null when the first sync saw no network.
export async function startLiveWeather({ setWeather, lat, lon, fetchFn, cache, intervalMs = TTL, nowMs } = {}) {
  if (typeof setWeather !== 'function') {
    try {
      ({ set: setWeather } = await import('../../mod/weather.js'));
    } catch {
      return { kind: null, stop: () => {} };
    }
  }
  if (cache === undefined) {
    try {
      const ls = globalThis.localStorage;
      cache = ls ? { get: (k) => ls.getItem(k), set: (k, v) => ls.setItem(k, v) } : null;
    } catch {
      cache = null;
    }
  }
  const sync = () => syncLiveWeather({ lat, lon, setWeather, fetchFn, nowMs, cache }),
    first = await sync(),
    timer = setInterval(sync, intervalMs);
  if (timer.unref) timer.unref(); // never keep a Node test process alive
  if (typeof document !== 'undefined')
    document.addEventListener('visibilitychange', () => {
      if (!document.hidden) sync();
    });
  return { kind: first, stop: () => clearInterval(timer) };
}
