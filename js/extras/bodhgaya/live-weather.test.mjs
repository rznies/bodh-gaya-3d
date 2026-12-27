// WO-016 (issue #12): unit tests for the Open-Meteo live-weather helper. The module is pure: no imports, no DOM,
// so node runs it directly:
//   node --test js/extras/bodhgaya/live-weather.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mapWmoWeather, syncLiveWeather, startLiveWeather } from './live-weather.js';

const okJson = (current) => ({ ok: true, json: async () => ({ current }) });

test('mapWmoWeather maps the WMO codes onto the four kinds', () => {
  assert.equal(mapWmoWeather(0), 'clear');
  assert.equal(mapWmoWeather(1), 'clear');
  assert.equal(mapWmoWeather(2), 'clear');
  assert.equal(mapWmoWeather(3), 'clear'); // overcast but dry, with decent visibility
  assert.equal(mapWmoWeather(45), 'haze'); // fog
  assert.equal(mapWmoWeather(48), 'haze'); // depositing rime fog
  assert.equal(mapWmoWeather(51), 'rain'); // drizzle
  assert.equal(mapWmoWeather(61), 'rain'); // rain
  assert.equal(mapWmoWeather(67), 'rain'); // freezing rain
  assert.equal(mapWmoWeather(80), 'rain'); // showers
  assert.equal(mapWmoWeather(82), 'rain'); // violent showers
  assert.equal(mapWmoWeather(95), 'storm'); // thunderstorm
  assert.equal(mapWmoWeather(96), 'storm'); // thunderstorm with hail
  assert.equal(mapWmoWeather(99), 'storm'); // thunderstorm with heavy hail
});

test('mapWmoWeather reads visibility: thick air is haze even under a dry code', () => {
  assert.equal(mapWmoWeather(0, 3000), 'haze');
  assert.equal(mapWmoWeather(1, 3000), 'haze');
  assert.equal(mapWmoWeather(2, 4499), 'haze');
  assert.equal(mapWmoWeather(2, 4500), 'clear'); // the boundary itself is still clear
  assert.equal(mapWmoWeather(3, 5000), 'haze'); // overcast and thick: haze below 7000 m
  assert.equal(mapWmoWeather(3, 7000), 'clear');
  assert.equal(mapWmoWeather(3, 24000), 'clear');
});

test('mapWmoWeather checks storm and rain before visibility, and defaults the unknown to haze', () => {
  assert.equal(mapWmoWeather(61, 3000), 'rain'); // raining hard enough to cut visibility is still rain
  assert.equal(mapWmoWeather(95, 2000), 'storm');
  assert.equal(mapWmoWeather(null), 'haze'); // the Bodh Gaya winter default
  assert.equal(mapWmoWeather(undefined), 'haze');
  assert.equal(mapWmoWeather(NaN), 'haze');
  assert.equal(mapWmoWeather(71), 'haze'); // snow is not a Bodh Gaya problem: unknown -> haze
  assert.equal(mapWmoWeather(999), 'haze');
  assert.equal(mapWmoWeather(0, null), 'clear'); // a null visibility reads as the 10000 m default
});

test('syncLiveWeather fetches Open-Meteo once, caches the kind for 10 min, and applies it', async () => {
  const urls = [],
    calls = [],
    cache = {},
    fetchFn = async (u) => {
      urls.push(u);
      return okJson({ weather_code: 61, visibility: 9000, cloud_cover: 80 });
    },
    setWeather = (kind, secs) => calls.push([kind, secs]),
    t0 = 1_000_000_000;
  const first = await syncLiveWeather({ setWeather, fetchFn, cache, nowMs: t0 });
  assert.equal(first, 'rain');
  assert.deepEqual(urls, [
    'https://api.open-meteo.com/v1/forecast?latitude=24.696&longitude=84.986&current=weather_code,visibility,cloud_cover',
  ]);
  assert.deepEqual(calls, [['rain', 12]]);
  assert.deepEqual(cache, { at: t0, kind: 'rain' });
  // inside the 10 min window the cache answers: no fetch, no re-apply
  const second = await syncLiveWeather({ setWeather, fetchFn, cache, nowMs: t0 + 599_999 });
  assert.equal(second, 'rain');
  assert.equal(urls.length, 1);
  assert.equal(calls.length, 1);
  // past the window a fresh reading is fetched and applied again
  const third = await syncLiveWeather({ setWeather, fetchFn, cache, nowMs: t0 + 600_001 });
  assert.equal(third, 'rain');
  assert.equal(urls.length, 2);
  assert.deepEqual(calls, [
    ['rain', 12],
    ['rain', 12],
  ]);
  assert.deepEqual(cache, { at: t0 + 600_001, kind: 'rain' });
});

test('syncLiveWeather maps the visibility of the live response, not just the code', async () => {
  const calls = [],
    setWeather = (k, s) => calls.push([k, s]);
  const hazy = await syncLiveWeather({
    setWeather,
    fetchFn: async () => okJson({ weather_code: 1, visibility: 3000, cloud_cover: 10 }),
    cache: {},
    nowMs: 2_000_000,
  });
  assert.equal(hazy, 'haze');
  assert.deepEqual(calls, [['haze', 12]]);
});

test('syncLiveWeather returns null silently on any failure, touching neither setWeather nor the cache', async () => {
  const calls = [],
    cache = {},
    setWeather = (...a) => calls.push(a),
    cases = [
      async () => {
        throw new Error('offline'); // rejected fetch
      },
      async () => ({ ok: false, status: 503, json: async () => ({}) }), // HTTP error
      async () => ({
        ok: true,
        json: async () => {
          throw new Error('bad json'); // bad JSON
        },
      }),
      async () => ({ ok: true, json: async () => ({ no: 'current' }) }), // wrong shape
      async () => null, // nothing at all
      null, // no fetch available
    ];
  for (const fetchFn of cases) {
    assert.equal(await syncLiveWeather({ setWeather, fetchFn, cache, nowMs: 3_000_000 }), null);
  }
  assert.deepEqual(calls, []);
  assert.deepEqual(cache, {});
});

test('syncLiveWeather works without setWeather, and falls back to an in-memory cache', async () => {
  let fetches = 0;
  const fetchFn = async () => {
    fetches++;
    return okJson({ weather_code: 0, visibility: 24000, cloud_cover: 5 });
  };
  // no setWeather handed in: the kind is still returned, nothing throws
  assert.equal(await syncLiveWeather({ fetchFn, nowMs: 4_000_000 }), 'clear');
  assert.equal(fetches, 1);
  // no cache handed in: the module-level memory answers the second call inside the window
  assert.equal(await syncLiveWeather({ fetchFn, nowMs: 4_000_100 }), 'clear');
  assert.equal(fetches, 1);
});

test('syncLiveWeather reads and writes a localStorage-style cache wrapper', async () => {
  const store = new Map(),
    wrapper = { get: (k) => store.get(k) ?? null, set: (k, v) => store.set(k, v) },
    calls = [],
    fetchFn = async () => okJson({ weather_code: 95, visibility: 8000, cloud_cover: 100 });
  const first = await syncLiveWeather({
    setWeather: (k, s) => calls.push([k, s]),
    fetchFn,
    cache: wrapper,
    nowMs: 5_000_000,
  });
  assert.equal(first, 'storm');
  assert.deepEqual(calls, [['storm', 12]]);
  assert.equal(store.size, 1);
  assert.deepEqual(JSON.parse([...store.values()][0]), { at: 5_000_000, kind: 'storm' });
  // a second sync inside the window is answered by the wrapper alone
  let fetches = 0;
  const counting = async (...a) => {
    fetches++;
    return fetchFn(...a);
  };
  assert.equal(await syncLiveWeather({ setWeather: () => {}, fetchFn: counting, cache: wrapper, nowMs: 5_000_500 }), 'storm');
  assert.equal(fetches, 0);
});

test('startLiveWeather syncs once, hands back a handle, and stops cleanly', async () => {
  const calls = [],
    cache = {};
  const handle = await startLiveWeather({
    setWeather: (k, s) => calls.push([k, s]),
    fetchFn: async () => okJson({ weather_code: 3, visibility: 24000, cloud_cover: 90 }),
    cache,
    nowMs: 6_000_000,
  });
  assert.equal(handle.kind, 'clear'); // overcast, but dry and far-seeing
  assert.deepEqual(calls, [['clear', 12]]);
  assert.equal(typeof handle.stop, 'function');
  handle.stop();
});
