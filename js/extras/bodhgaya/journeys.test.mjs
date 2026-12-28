// WO-067 (Sprint 3, ticket #69): unit tests for the pure "Across Bodh Gaya (by rickshaw)" journey data,
// its persisted progress store and its DOM-safe Web Speech API helpers. No DOM, no three:
//   node --test js/extras/bodhgaya/journeys.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  RICKSHAW_JOURNEY,
  RICKSHAW_STOPS,
  clampStopIndex,
  wrapStopIndex,
  getJourneyStop,
  setJourneyStop,
  speechAvailable,
  narrateStop,
  stopNarration,
} from './journeys.js';

// A localStorage-shaped mock: getItem/setItem over a Map, inspectable via .map (the fares.test.mjs pattern)
const mockStorage = () => {
  const map = new Map();
  return {
    map,
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => map.set(k, String(v)),
  };
};

// Install a mock on globalThis for the duration of fn, then restore whatever was there before
const withGlobal = (key, value, fn) => {
  const had = Object.prototype.hasOwnProperty.call(globalThis, key),
    prev = globalThis[key];
  globalThis[key] = value;
  try {
    return fn();
  } finally {
    if (had) globalThis[key] = prev;
    else delete globalThis[key];
  }
};

const DEVANAGARI = /[\u0900-\u097F]/;

test('RICKSHAW_STOPS is exactly 6 ordered stops with unique ids and n = 1..6', () => {
  assert.equal(RICKSHAW_STOPS.length, 6);
  assert.deepEqual(
    RICKSHAW_STOPS.map((s) => s.n),
    [1, 2, 3, 4, 5, 6],
  );
  assert.equal(new Set(RICKSHAW_STOPS.map((s) => s.id)).size, 6);
});

test('every stop carries the exact WO-067 Scene Point coordinates, yaw, hour and weather', () => {
  const spec = [
    { x: 946, z: 232.6, yaw: Math.PI / 2, hour: 17.3, weather: 'haze' }, // Mahabodhi East Gate
    { x: 786.5, z: 326.5, yaw: Math.PI, hour: 7.4, weather: 'clear' }, // Muchalinda Sarovar
    { x: 168, z: 433.3, yaw: Math.PI / 2, hour: 9.0, weather: 'clear' }, // Royal Thai Monastery
    { x: -160, z: 823.6, yaw: Math.PI / 2, hour: 16.6, weather: 'clear' }, // Great Buddha Statue
    { x: -71.7, z: -500, yaw: 0, hour: 9.8, weather: 'clear' }, // Tergar Monastery
    { x: 1945, z: 29.2, yaw: -Math.PI / 2, hour: 16.7, weather: 'haze' }, // Sujata Stupa, Bakraur
  ];
  assert.equal(RICKSHAW_STOPS.length, spec.length);
  RICKSHAW_STOPS.forEach((s, i) => {
    const want = spec[i];
    assert.equal(s.x, want.x, `stop ${s.n} x`);
    assert.equal(s.z, want.z, `stop ${s.n} z`);
    assert.equal(s.yaw, want.yaw, `stop ${s.n} yaw`);
    assert.equal(s.hour, want.hour, `stop ${s.n} hour`);
    assert.equal(s.weather, want.weather, `stop ${s.n} weather`);
  });
});

test('every stop has finite scene points, a valid hour and a known weather kind', () => {
  for (const s of RICKSHAW_STOPS) {
    assert.ok(Number.isFinite(s.x) && Number.isFinite(s.z), `stop ${s.n} finite x/z`);
    assert.ok(Number.isFinite(s.yaw), `stop ${s.n} finite yaw`);
    assert.ok(s.hour >= 0 && s.hour < 24, `stop ${s.n} hour in [0, 24)`);
    assert.ok(['clear', 'haze', 'rain'].includes(s.weather), `stop ${s.n} weather`);
  }
});

test('every stop is bilingual: EN + Hindi titles and 2-line story notes, Hindi in Devanagari', () => {
  for (const s of RICKSHAW_STOPS) {
    for (const key of ['en', 'hi', 'note', 'noteHi', 'provenance']) {
      assert.ok(typeof s[key] === 'string' && s[key].trim().length > 0, `stop ${s.n} ${key} non-empty`);
    }
    assert.ok(DEVANAGARI.test(s.hi), `stop ${s.n} hi is Devanagari`);
    assert.ok(DEVANAGARI.test(s.noteHi), `stop ${s.n} noteHi is Devanagari`);
    assert.ok(!DEVANAGARI.test(s.en), `stop ${s.n} en is Latin`);
    assert.ok(!DEVANAGARI.test(s.note), `stop ${s.n} note is Latin`);
  }
});

test('the exact WO-067 bilingual titles and provenance tags', () => {
  assert.deepEqual(
    RICKSHAW_STOPS.map((s) => s.en),
    [
      'Mahabodhi East Gate',
      'Muchalinda Sarovar',
      'Royal Thai Monastery',
      'Great Buddha Statue',
      'Tergar Monastery',
      'Sujata Stupa, Bakraur',
    ],
  );
  assert.deepEqual(
    RICKSHAW_STOPS.map((s) => s.hi),
    ['महाबोधि पूर्वी द्वार', 'मुचलिंद सरोवर', 'रॉयल थाई मठ', 'विशाल बुद्ध प्रतिमा', 'तेरगर मठ', 'सुजाता स्तूप, बकरौर'],
  );
  assert.deepEqual(
    RICKSHAW_STOPS.map((s) => s.provenance),
    ['UNESCO 1056', 'UNESCO 1056', 'Bihar Tourism', 'Bihar Tourism', 'Bihar Tourism', 'ASI'],
  );
});

test('RICKSHAW_JOURNEY metadata is bilingual and non-empty', () => {
  assert.equal(RICKSHAW_JOURNEY.en, 'Across Bodh Gaya (by rickshaw)');
  assert.ok(DEVANAGARI.test(RICKSHAW_JOURNEY.hi));
  assert.ok(RICKSHAW_JOURNEY.note.length > 0 && RICKSHAW_JOURNEY.noteHi.length > 0);
});

test('clampStopIndex coerces anything onto 0..5', () => {
  assert.equal(clampStopIndex(0), 0);
  assert.equal(clampStopIndex(5), 5);
  assert.equal(clampStopIndex(-1), 0);
  assert.equal(clampStopIndex(99), 5);
  assert.equal(clampStopIndex(2.7), 2);
  assert.equal(clampStopIndex(NaN), 0);
  assert.equal(clampStopIndex(undefined), 0);
  assert.equal(clampStopIndex('3'), 0); // non-numbers fall back to the first stop
});

test('wrapStopIndex wraps Prev/Next onto the 6-stop carousel', () => {
  assert.equal(wrapStopIndex(0), 0);
  assert.equal(wrapStopIndex(5), 5);
  assert.equal(wrapStopIndex(6), 0); // Next past the last stop returns to the first
  assert.equal(wrapStopIndex(-1), 5); // Prev before the first stop wraps to the last
  assert.equal(wrapStopIndex(-7), 5);
  assert.equal(wrapStopIndex(13), 1);
  assert.equal(wrapStopIndex(NaN), 0);
});

test('journey progress: defaults to stop 0 with no storage, persists, and clamps on the way in', () => {
  const store = mockStorage();
  withGlobal('localStorage', store, () => {
    assert.equal(getJourneyStop(), 0); // nothing saved yet
    assert.equal(setJourneyStop(3), 3);
    assert.equal(getJourneyStop(), 3);
    assert.equal(store.map.get('bodhgaya.journey.v1'), '3'); // persisted as a plain JSON integer
    assert.equal(setJourneyStop(-4), 0); // clamped, not wrapped
    assert.equal(getJourneyStop(), 0);
    assert.equal(setJourneyStop(42), 5);
    assert.equal(getJourneyStop(), 5);
  });
});

test('journey progress: corrupt or out-of-range stored values fall back safely', () => {
  const store = mockStorage();
  withGlobal('localStorage', store, () => {
    store.map.set('bodhgaya.journey.v1', '{not json');
    assert.equal(getJourneyStop(), 0);
    store.map.set('bodhgaya.journey.v1', '99');
    assert.equal(getJourneyStop(), 5); // clamped into range
    store.map.set('bodhgaya.journey.v1', '"text"');
    assert.equal(getJourneyStop(), 0); // non-numeric JSON falls back to the first stop
  });
});

test('journey progress: no localStorage at all is a silent no-op, never a throw', () => {
  withGlobal('localStorage', undefined, () => {
    assert.equal(getJourneyStop(), 0);
    assert.equal(setJourneyStop(2), 2); // clamps and returns, just cannot persist
  });
});

test('speech helpers are graceful no-ops when the Web Speech API is unavailable (Node)', () => {
  withGlobal('speechSynthesis', undefined, () => {
    withGlobal('SpeechSynthesisUtterance', undefined, () => {
      assert.equal(speechAvailable(), false);
      assert.equal(narrateStop(RICKSHAW_STOPS[0]), false);
      assert.equal(stopNarration(), false);
    });
  });
});

test('narrateStop speaks EN then HI through the Web Speech API and wires onend', () => {
  const spoken = [];
  let cancelled = 0;
  const synth = {
    cancel: () => cancelled++,
    speak: (u) => spoken.push(u),
  };
  class Utterance {
    constructor(text) {
      this.text = text;
    }
  }
  withGlobal('speechSynthesis', synth, () => {
    withGlobal('SpeechSynthesisUtterance', Utterance, () => {
      assert.equal(speechAvailable(), true);
      let ended = 0;
      const stop = RICKSHAW_STOPS[0];
      assert.equal(narrateStop(stop, { onend: () => ended++ }), true);
      assert.equal(cancelled, 1); // any previous narration is cancelled first
      assert.equal(spoken.length, 2); // EN then HI
      assert.equal(spoken[0].lang, 'en-IN');
      assert.equal(spoken[1].lang, 'hi-IN');
      assert.ok(spoken[0].text.includes(stop.en) && spoken[0].text.includes(stop.note));
      assert.ok(spoken[1].text.includes(stop.hi) && spoken[1].text.includes(stop.noteHi));
      assert.equal(typeof spoken[1].onend, 'function');
      spoken[1].onend(); // the platform fires this when the Hindi utterance finishes
      assert.equal(ended, 1);
      assert.equal(stopNarration(), true);
      assert.equal(cancelled, 2);
    });
  });
});

test('narrateStop refuses a missing stop without throwing', () => {
  const synth = { cancel: () => {}, speak: () => {} };
  class Utterance {
    constructor(text) {
      this.text = text;
    }
  }
  withGlobal('speechSynthesis', synth, () => {
    withGlobal('SpeechSynthesisUtterance', Utterance, () => {
      assert.equal(narrateStop(null), false);
      assert.equal(narrateStop(undefined), false);
    });
  });
});
