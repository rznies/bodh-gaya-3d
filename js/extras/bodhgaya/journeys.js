// WO-067 (Sprint 3 — Living Bihar, ticket #69): the "Across Bodh Gaya (by rickshaw)" curated journey —
// six ordered stops with bilingual EN/HI copy, provenance tags and optional Web Speech API narration.
// Pure data + DOM-safe helpers only (no three.js, no DOM at load), so the module stays Node-safe like
// fares.js/passport.js and can be unit-tested directly; only the helpers touch browser APIs, and always
// through globalThis with every failure swallowed.
//
//   RICKSHAW_JOURNEY              the journey metadata (bilingual title + story line)
//   RICKSHAW_STOPS                the 6 ordered stops, Scene Points (x = east, z = -north, metres from
//                                 CITY.origin) matching LANDMARKS.md / CITY.spots, each with:
//                                   { n, id, en, hi, note, noteHi, provenance, x, z, yaw, hour, weather }
//   clampStopIndex(i)             coerce any value to a valid 0-based stop index
//   wrapStopIndex(i)              wrap any integer onto 0..5 (Prev/Next carousel)
//   getJourneyStop()              the persisted 0-based stop index (localStorage 'bodhgaya.journey.v1')
//   setJourneyStop(i)             persist + return the clamped index
//   speechAvailable()             true when the Web Speech API exists (button hides otherwise)
//   narrateStop(stop, { onend })  speak the stop's EN then HI copy; false (no-op) when unavailable
//   stopNarration()               cancel any ongoing narration; false (no-op) when unavailable
//
// Coordinates are Scene Points (x = east, z = -north), the same convention street-mode.js, fares.js and
// activities.js share. yaw follows the scene-forward rule (-sin yaw, -cos yaw): PI/2 faces west, PI faces
// south (+z), 0 faces north (-z), -PI/2 faces east.

export const RICKSHAW_JOURNEY = {
  id: 'across-bodh-gaya',
  en: 'Across Bodh Gaya (by rickshaw)',
  hi: 'बोधगया की सैर (रिक्शा से)',
  note: 'Six curated stops across the town and beyond the Falgu — drive the whole loop or hop to any stop.',
  noteHi: 'शहर और फल्गु पार के छह चुनिंदा पड़ाव — पूरी यात्रा करें या किसी भी पड़ाव पर जाएँ।',
};

export const RICKSHAW_STOPS = [
  {
    n: 1,
    id: 'mahabodhi-east-gate',
    en: 'Mahabodhi East Gate',
    hi: 'महाबोधि पूर्वी द्वार',
    note: 'The UNESCO 1056 approach to the Mahabodhi Temple through the lantern-lit East Corridor — a quiet sacred zone, so drive gently.',
    noteHi: 'दीपक-से सजे पूर्वी गलियारे से महाबोधि मंदिर तक यूनेस्को 1056 का मार्ग — शांत पवित्र क्षेत्र, धीरे चलें।',
    provenance: 'UNESCO 1056',
    x: 946,
    z: 232.6,
    yaw: Math.PI / 2, // face west, straight at the East Gate and the temple spire
    hour: 17.3,
    weather: 'haze',
  },
  {
    n: 2,
    id: 'muchalinda-sarovar',
    en: 'Muchalinda Sarovar',
    hi: 'मुचलिंद सरोवर',
    note: 'The Sixth Week: the serpent king Muchalinda sheltered the meditating Buddha from monsoon rain beside this lotus pond. Park on the north edge — quiet zone.',
    noteHi: 'छठा सप्ताह: सर्पराज मुचलिंद ने कमल सरोवर के पास ध्यानस्थ बुद्ध को मानसून की वर्षा से बचाया। उत्तर किनारे पर रुकें — शांत क्षेत्र।',
    provenance: 'UNESCO 1056',
    x: 786.5,
    z: 326.5,
    yaw: Math.PI, // the north-bank ghat, facing south across the pond to the Naga Buddha
    hour: 7.4,
    weather: 'clear',
  },
  {
    n: 3,
    id: 'royal-thai-monastery',
    en: 'Royal Thai Monastery',
    hi: 'रॉयल थाई मठ',
    note: 'Wat Thai Buddhagaya — tiered gilded gables, chofa finials and a Naga stair porch, built for Thai pilgrims in the 1950s.',
    noteHi: 'वाट थाई बुद्धगया — सुनहरी तहदार छतें, चोफ़ा शिखर और नाग-सीढ़ियों का दुआर; 1950 के दशक में थाई श्रद्धालुओं के लिए बना।',
    provenance: 'Bihar Tourism',
    x: 168,
    z: 433.3,
    yaw: Math.PI / 2, // face west, straight at the monastery gate
    hour: 9.0,
    weather: 'clear',
  },
  {
    n: 4,
    id: 'great-buddha-statue',
    en: 'Great Buddha Statue',
    hi: 'विशाल बुद्ध प्रतिमा',
    note: 'An 80 ft Chunar sandstone Buddha seated in dhyana mudra on a lotus, ringed by his ten principal disciples; inaugurated in 1989.',
    noteHi: '80 फुट की चुनार बलुआ पत्थर की बुद्ध प्रतिमा कमल पर ध्यान मुद्रा में, दस प्रमुख शिष्यों से घिरी; 1989 में स्थापित।',
    provenance: 'Bihar Tourism',
    x: -160,
    z: 823.6,
    yaw: Math.PI / 2, // face west, straight at the Great Buddha
    hour: 16.6,
    weather: 'clear',
  },
  {
    n: 5,
    id: 'tergar-monastery',
    en: 'Tergar Monastery',
    hi: 'तेरगर मठ',
    note: 'The Tibetan Karma Kagyu seat — prayer wheels, a Dharma wheel flanked by kneeling deer, and gyaltsen victory banners.',
    noteHi: 'तिब्बती कर्मा काग्यू पीठ — प्रार्थना चक्र, घुटने टेके हिरणों से घिरा धर्मचक्र और ग्याल्त्सेन ध्वजाएँ।',
    provenance: 'Bihar Tourism',
    x: -71.7,
    z: -500,
    yaw: 0, // face north, straight at the Tibetan portico
    hour: 9.8,
    weather: 'clear',
  },
  {
    n: 6,
    id: 'sujata-stupa-bakraur',
    en: 'Sujata Stupa, Bakraur',
    hi: 'सुजाता स्तूप, बकरौर',
    note: 'Cross the dry Falgu sandbar to Bakraur: a three-phase Pala-period brick stupa marking where Sujata offered the Buddha kheer before his enlightenment.',
    noteHi: 'सूखी फल्गु रेत पार करके बकरौर: तीन-चरणीय पाल काल का ईंट स्तूप, जहाँ सुजाता ने ज्ञान से पहले बुद्ध को खीर अर्पित की।',
    provenance: 'ASI',
    x: 1945,
    z: 29.2,
    yaw: -Math.PI / 2, // face east, across the sandbar to the stupa
    hour: 16.7,
    weather: 'haze',
  },
];

// ---- index helpers (pure) ----

export const clampStopIndex = (i) => {
  const n = Number.isFinite(i) ? Math.trunc(i) : 0;
  return Math.min(RICKSHAW_STOPS.length - 1, Math.max(0, n));
};

export const wrapStopIndex = (i) => {
  const len = RICKSHAW_STOPS.length,
    n = Number.isFinite(i) ? Math.trunc(i) : 0;
  return ((n % len) + len) % len;
};

// ---- the persisted progress store (localStorage 'bodhgaya.journey.v1', every failure swallowed) ----
// Read lazily at call time (never at module load) so tests can install a mock localStorage on globalThis.

const JOURNEY_KEY = 'bodhgaya.journey.v1';

const storage = () => {
  try {
    return globalThis.localStorage ?? null;
  } catch {
    return null;
  }
};

export function getJourneyStop() {
  const s = storage();
  if (!s) return 0;
  try {
    const raw = s.getItem(JOURNEY_KEY);
    if (raw === null || raw === undefined) return 0;
    return clampStopIndex(JSON.parse(raw));
  } catch {
    return 0; // corrupt JSON: start from the first stop
  }
}

export function setJourneyStop(i) {
  const idx = clampStopIndex(i);
  try {
    storage()?.setItem(JOURNEY_KEY, JSON.stringify(idx));
  } catch {
    // private mode / quota: the in-memory index the HUD keeps is the whole state for this session
  }
  return idx;
}

// ---- optional Web Speech API narration (zero external audio files; graceful no-op when unavailable) ----

export const speechAvailable = () => {
  try {
    return (
      typeof globalThis.speechSynthesis !== 'undefined' &&
      typeof globalThis.SpeechSynthesisUtterance !== 'undefined'
    );
  } catch {
    return false;
  }
};

// Speaks the stop's English title + note, then the Hindi title + note (hi-IN voice when the platform
// provides one). Returns true when narration started; false is a silent no-op. onend fires after the
// Hindi utterance finishes (or is cancelled), so the HUD can flip its Read/Stop button back.
export function narrateStop(stop, { onend = null, rate = 0.95 } = {}) {
  if (!speechAvailable() || !stop) return false;
  try {
    const synth = globalThis.speechSynthesis,
      mk = (text, lang) => {
        const u = new globalThis.SpeechSynthesisUtterance(text);
        u.lang = lang;
        u.rate = rate;
        return u;
      },
      uEn = mk(`${stop.en}. ${stop.note}`, 'en-IN'),
      uHi = mk(`${stop.hi}. ${stop.noteHi}`, 'hi-IN');
    synth.cancel();
    if (onend) {
      uHi.onend = onend;
      uHi.onerror = onend;
    }
    synth.speak(uEn);
    synth.speak(uHi);
    return true;
  } catch {
    return false;
  }
}

export function stopNarration() {
  if (!speechAvailable()) return false;
  try {
    globalThis.speechSynthesis.cancel();
    return true;
  } catch {
    return false;
  }
}
