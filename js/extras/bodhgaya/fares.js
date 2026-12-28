// Pilgrim Fare Shift for Bodh Gaya (WO-035, Tier 3B Wave 1): the pure auto-rickshaw fare engine behind the
// pilgrim rides — comfort scoring, promise bonuses and persisted shift records, inspired by MIT
// blendi/manhattan/city/fares.js. No imports, no DOM, no three.js at load, so
// `node --test js/extras/bodhgaya/fares.test.mjs` runs it directly in Node.
//
//   FARE_ROUTES             the 8 curated pilgrim routes: { id, title, passenger, fromLabel, from: { x, z },
//                           toLabel, to: { x, z }, baseFare, timeLimit,
//                           promise: { kind: 'easy-brake' | 'slow-zone', label, limitKmh?, bonusRupees } }
//   bearingDeg(dx, dz)      scene delta -> compass bearing in [0, 360): 0 = north (-Z), 90 = east (+X)
//   createFareShift({ routes, storage, storageKey, arriveRadius }) -> fareShift
//     start(routeId, opts)  begin a fare: the requested route, or the next one rotating deterministically
//                           -> snapshot or null (unknown id / no routes); fires { type: 'start', fare }.
//                           Starting while a fare is active replaces it silently (only the new 'start' fires).
//                           WO-061: opts.withBoarding opens with the observable boarding beat — state
//                           'boarding' for ~1.4 s at the pickup (the meter frozen), firing
//                           { type: 'boarding', fare } immediately and { type: 'boarded', fare } when
//                           step() lands the passenger -> 'to-dropoff'. Plain start(routeId) is unchanged.
//     stop()                cancel the active fare -> its snapshot or null; fires { type: 'stop' } when one was active
//     pause()               WO-059: freeze an active fare (G, Drive -> Walk) -> its snapshot or null; fires
//                           { type: 'pause', fare }. While paused, step() returns null and the timer does NOT tick
//     resume()              WO-059: unfreeze a paused fare (V, back into Drive) -> its snapshot or null; fires
//                           { type: 'resume', fare }
//     isPaused()            WO-059: whether an active fare is currently paused (boolean)
//     onBump(normalSpeedMs) suspension hit: above 1.1 m/s costs comfort -> { type: 'bump', comfort, penalty } or null
//     onContact({ reason, penalty })   WO-061: low-speed contact (traffic scrape / off-road buffeting) costs
//                           comfort through a dedicated 1.1 s cooldown -> { type: 'contact', ... } or null.
//                           onBump() above is untouched (gentle taps <= 1.1 m/s stay ignored)
//     getPassengerState()   WO-061: 'none' | 'boarding' | 'seated' — where the active fare's passenger is
//     step(sample)          advance { x, z, speedKmh, braking, dt } -> result on arrival, { type: 'timeout', fare }
//                           on timeout, else null; fires { type: 'complete', result } / { type: 'timeout', fare }.
//                           Returns null while paused (WO-059) — the meter is frozen, not silently stopped
//     getActive()           snapshot of the active fare incl. dist + bearingDeg toward the drop-off and the
//                           WO-059 paused flag, or null
//     getRecords()          cloned { totalFares, totalRupees, cleanRides, bestComfort, bestShiftRupees }
//     resetRecords()        zero the records and persist; returns the cleared records
//     onEvent(fn)           subscribe -> unsubscribe; events: 'start', 'stop', 'pause', 'resume', 'bump',
//                           'complete', 'timeout', plus WO-061 'boarding', 'boarded' and 'contact'
//
// Coordinates: scene coords (x = east, z = -north, metres from CITY.origin), matching street-mode.js telemetry
// and passport.js — no map-coord flip anywhere in this module. Each fare is one shift: shiftRupees starts at 0
// and becomes the fare's total on completion, so bestShiftRupees tracks the best single-fare payout. Records
// persist as validated, clamped JSON through the injected storage, else globalThis.localStorage, else this
// instance's memory only — every storage failure is swallowed (private mode) and one broken listener never
// silences the others. Hard-brake penalties and slow-zone breaks show through getActive(); only the five events
// above are fired.

// The 8 curated pilgrim auto-rickshaw routes, verified against docs/bodh-gaya/LANDMARKS.md plots and the
// passport.js lotuses. Scene Points: x = east, z = -north, metres from CITY.origin.
export const FARE_ROUTES = [
  {
    id: 'great-to-mahabodhi',
    title: 'Great Buddha → Mahabodhi East Gate',
    passenger: 'Thai pilgrim auntie',
    fromLabel: 'Great Buddha East Approach',
    from: { x: -160, z: 823.6 },
    toLabel: 'Mahabodhi East Gate',
    to: { x: 868, z: 232.6 },
    baseFare: 60,
    timeLimit: 180,
    promise: { kind: 'slow-zone', label: 'Keep under 30 km/h — +₹25 bonus!', limitKmh: 30, bonusRupees: 25 },
  },
  {
    id: 'thai-to-sujata',
    title: 'Royal Thai Monastery → Sujata Stupa',
    passenger: 'Laotian novice monk',
    fromLabel: 'Royal Thai Monastery',
    from: { x: 137, z: 400 },
    toLabel: 'Sujata Stupa',
    to: { x: 2005.5, z: 29.2 },
    baseFare: 110,
    timeLimit: 240,
    promise: { kind: 'easy-brake', label: 'Smooth braking — +₹30 bonus!', bonusRupees: 30 },
  },
  {
    id: 'mahabodhi-to-tergar',
    title: 'Mahabodhi East Gate → Tergar Monastery',
    passenger: 'Tibetan Karmapa devotee',
    fromLabel: 'Mahabodhi East Gate',
    from: { x: 868, z: 232.6 },
    toLabel: 'Tergar Monastery',
    to: { x: -71.7, z: -552.5 },
    baseFare: 75,
    timeLimit: 210,
    promise: { kind: 'slow-zone', label: 'Keep under 25 km/h — +₹25 bonus!', limitKmh: 25, bonusRupees: 25 },
  },
  {
    id: 'sri-to-metta',
    title: 'Sri Lankan Temple → Metta Buddharam',
    passenger: 'Sri Lankan pilgrim father',
    fromLabel: 'Sri Lankan Temple',
    from: { x: 642, z: 120.9 },
    toLabel: 'Metta Buddharam',
    to: { x: -236, z: -147.7 },
    baseFare: 65,
    timeLimit: 180,
    promise: { kind: 'easy-brake', label: 'Smooth braking — +₹20 bonus!', bonusRupees: 20 },
  },
  {
    id: 'cambodian-to-museum',
    title: 'Cambodian Monastery → Archaeological Museum',
    passenger: 'Khmer architecture student',
    fromLabel: 'Cambodian Monastery',
    from: { x: -105, z: 862 },
    toLabel: 'Archaeological Museum',
    to: { x: 389.3, z: 348.2 },
    baseFare: 55,
    timeLimit: 160,
    promise: { kind: 'slow-zone', label: 'Keep under 30 km/h — +₹15 bonus!', limitKmh: 30, bonusRupees: 15 },
  },
  {
    id: 'pond-to-chinese',
    title: 'Muchalinda Pond Bank → Chinese Temple',
    passenger: 'Chinese temple caretaker',
    fromLabel: 'Muchalinda Pond Bank',
    from: { x: 718, z: 370.9 },
    toLabel: 'Chinese Temple',
    to: { x: 368.1, z: 176 },
    baseFare: 45,
    timeLimit: 140,
    promise: { kind: 'easy-brake', label: 'Smooth braking — +₹15 bonus!', bonusRupees: 15 },
  },
  {
    id: 'mahabodhi-to-falgu',
    title: 'Mahabodhi East Gate → Falgu Sandbar',
    passenger: 'Bakraur village elder',
    fromLabel: 'Mahabodhi East Gate',
    from: { x: 868, z: 232.6 },
    toLabel: 'Falgu Sandbar',
    to: { x: 1450, z: 195 },
    baseFare: 50,
    timeLimit: 150,
    promise: { kind: 'slow-zone', label: 'Keep under 35 km/h — +₹20 bonus!', limitKmh: 35, bonusRupees: 20 },
  },
  {
    id: 'daijokyo-to-burmese',
    title: 'Daijokyo House → Burmese Temple',
    passenger: 'Burmese temple nun',
    fromLabel: 'Daijokyo House',
    from: { x: -142.3, z: 745.6 },
    toLabel: 'Burmese Temple',
    to: { x: 1055.4, z: -363.9 },
    baseFare: 90,
    timeLimit: 220,
    promise: { kind: 'easy-brake', label: 'Smooth braking — +₹25 bonus!', bonusRupees: 25 },
  },
];

// Compass bearing of a scene delta in [0, 360): dx = 0, dz = -1 (north, -Z) -> 0; dx = 1, dz = 0 (east, +X) -> 90;
// dx = 0, dz = 1 (south, +Z) -> 180; dx = -1, dz = 0 (west, -X) -> 270. A zero delta has no direction, reads north.
export function bearingDeg(dx, dz) {
  if (dx === 0 && dz === 0) return 0;
  return ((Math.atan2(dx, -dz) * 180) / Math.PI + 360) % 360;
}

// Records are persisted as validated, clamped JSON: counts and rupees are whole numbers in [0, 1e9], bestComfort
// in [0, 100]; anything non-finite or missing reads as 0.
const MAX_RECORD = 1e9;
const clampCount = (v) => (Number.isFinite(v) ? Math.min(Math.max(Math.floor(v), 0), MAX_RECORD) : 0);
const clampComfortRecord = (v) => (Number.isFinite(v) ? Math.min(Math.max(Math.round(v), 0), 100) : 0);

const emptyRecords = () => ({ totalFares: 0, totalRupees: 0, cleanRides: 0, bestComfort: 0, bestShiftRupees: 0 });

const validateRecords = (data) => ({
  totalFares: clampCount(data?.totalFares),
  totalRupees: clampCount(data?.totalRupees),
  cleanRides: clampCount(data?.cleanRides),
  bestComfort: clampComfortRecord(data?.bestComfort),
  bestShiftRupees: clampCount(data?.bestShiftRupees),
});

const PROMISE_KINDS = new Set(['easy-brake', 'slow-zone']);

// WO-061: how long the observable boarding beat holds at the pickup stand before the passenger is seated
const BOARDING_SECONDS = 1.4;

// Routes are validated and cloned at creation so the engine is insulated from later mutation of FARE_ROUTES.
// Anything without a usable id, finite scene coords, positive baseFare/timeLimit or a known promise kind is dropped.
const validateRoute = (r) => {
  if (!r || typeof r !== 'object') return null;
  const { id, title, passenger, fromLabel, from, toLabel, to, baseFare, timeLimit, promise } = r;
  if (typeof id !== 'string' || !id) return null;
  if (!from || !Number.isFinite(from.x) || !Number.isFinite(from.z)) return null;
  if (!to || !Number.isFinite(to.x) || !Number.isFinite(to.z)) return null;
  if (!Number.isFinite(baseFare) || baseFare <= 0) return null;
  if (!Number.isFinite(timeLimit) || timeLimit <= 0) return null;
  if (!promise || !PROMISE_KINDS.has(promise.kind)) return null;
  if (!Number.isFinite(promise.bonusRupees) || promise.bonusRupees < 0) return null;
  return {
    id,
    title: String(title ?? id),
    passenger: String(passenger ?? 'Pilgrim'),
    fromLabel: String(fromLabel ?? ''),
    from: { x: from.x, z: from.z },
    toLabel: String(toLabel ?? ''),
    to: { x: to.x, z: to.z },
    baseFare,
    timeLimit,
    promise: {
      kind: promise.kind,
      label: String(promise.label ?? ''),
      ...(Number.isFinite(promise.limitKmh) && promise.limitKmh > 0 ? { limitKmh: promise.limitKmh } : {}),
      bonusRupees: promise.bonusRupees,
    },
  };
};

export function createFareShift({ routes = FARE_ROUTES, storage = null, storageKey = 'bodhgaya.fares.v1', arriveRadius = 18 } = {}) {
  const routeList = (Array.isArray(routes) ? routes : []).map(validateRoute).filter(Boolean);
  const radius = Number.isFinite(arriveRadius) && arriveRadius > 0 ? arriveRadius : 18;

  // Storage: the injected getItem/setItem pair wins, else globalThis.localStorage, else memory only (the records
  // below ARE the memory). Any throw — blocked, private mode, quota — drops the backend for the rest of the session.
  let backend = null;
  if (storage && typeof storage.getItem === 'function' && typeof storage.setItem === 'function') backend = storage;
  else
    try {
      const ls = globalThis.localStorage;
      if (ls && typeof ls.getItem === 'function' && typeof ls.setItem === 'function') backend = ls;
    } catch {
      backend = null;
    }

  // One read at creation. A blocked getItem kills the backend; corrupt JSON reads as empty but keeps the backend
  // so the next persist heals it. Anything that is not a plain records shape reads as clamped zeros.
  const read = () => {
    if (!backend) return emptyRecords();
    let raw = null;
    try {
      raw = backend.getItem(storageKey);
    } catch {
      backend = null;
      return emptyRecords();
    }
    if (typeof raw !== 'string' || !raw) return emptyRecords();
    try {
      return validateRecords(JSON.parse(raw));
    } catch {
      return emptyRecords();
    }
  };

  let records = read();
  const listeners = new Set();
  let active = null; // internal active fare state (brakeTimer/brakeCooldown never leave the engine)
  let paused = false; // WO-059: a G press (Drive -> Walk) freezes the meter instead of silently stopping the fare
  let lastX = 0,
    lastZ = 0; // last known scene position; route.from at start
  let rotation = 0; // deterministic next-route pointer for implicit starts

  const persist = () => {
    if (!backend) return; // no storage: the records in this instance are the whole state
    try {
      backend.setItem(storageKey, JSON.stringify(records));
    } catch {
      backend = null; // blocked write: keep the session in memory only
    }
  };

  const fire = (event) => {
    for (const fn of [...listeners])
      try {
        fn(event);
      } catch {
        // one broken listener must not silence the others or break the fare shift
      }
  };

  // A fresh snapshot every call: the route is cloned so callers cannot mutate engine state through it. dist and
  // bearingDeg point from the last sampled position (the pickup before the first step) toward the drop-off.
  const snapshot = () => {
    if (!active) return null;
    const dx = active.route.to.x - lastX,
      dz = active.route.to.z - lastZ;
    return {
      route: {
        ...active.route,
        from: { ...active.route.from },
        to: { ...active.route.to },
        promise: { ...active.route.promise },
      },
      state: active.state,
      boardingRemaining: active.state === 'boarding' ? active.boardingTimer : 0, // WO-061: seconds of boarding left
      comfort: active.comfort,
      elapsed: active.elapsed,
      bumps: active.bumps,
      hardBrakes: active.hardBrakes,
      contacts: active.contacts, // WO-061: low-speed contact hits (traffic scrapes, off-road buffeting)
      promiseKept: active.promiseKept,
      shiftRupees: active.shiftRupees,
      remaining: active.remaining,
      paused: Boolean(paused), // WO-059: the meter is frozen while a G pause holds
      dist: Math.hypot(dx, dz),
      bearingDeg: bearingDeg(dx, dz),
    };
  };

  // Explicit id picks that route and continues the rotation after it; no id picks the next route rotating
  // deterministically through the list. An unknown id changes nothing and returns null.
  // WO-061: start(routeId, { withBoarding: true }) opens with the observable boarding beat — state 'boarding'
  // for BOARDING_SECONDS at the pickup stand (the meter frozen, the car paused), then step() lands the
  // passenger and the fare runs as 'to-dropoff'. Plain start(routeId) is byte-for-byte the old behaviour.
  const start = (routeId = null, opts = {}) => {
    let route = null;
    if (routeId != null) {
      const idx = routeList.findIndex((r) => r.id === routeId);
      if (idx === -1) return null;
      route = routeList[idx];
      rotation = (idx + 1) % routeList.length;
    } else {
      if (routeList.length === 0) return null;
      route = routeList[rotation % routeList.length];
      rotation = (rotation + 1) % routeList.length;
    }
    lastX = route.from.x;
    lastZ = route.from.z;
    paused = false; // WO-059: a fresh fare (a brand-new route) always starts unpaused
    const withBoarding = !!(opts && opts.withBoarding); // WO-061: the observable pickup/boarding beat
    active = {
      route,
      state: withBoarding ? 'boarding' : 'to-dropoff',
      boardingTimer: withBoarding ? BOARDING_SECONDS : 0, // WO-061: seconds of boarding left
      comfort: 100,
      elapsed: 0,
      bumps: 0,
      hardBrakes: 0,
      promiseKept: true,
      shiftRupees: 0,
      remaining: route.timeLimit,
      brakeTimer: 0,
      brakeCooldown: 0,
      contacts: 0, // WO-061: low-speed contact hits (traffic scrapes, off-road buffeting)
      contactCooldown: 0, // WO-061: seconds until the next contact may cost comfort
    };
    const fare = snapshot();
    fire({ type: 'start', fare });
    if (withBoarding) fire({ type: 'boarding', fare: snapshot() }); // WO-061: the pickup beat starts now
    return fare;
  };

  const stop = () => {
    if (!active) return null;
    paused = false; // WO-059: stopping clears any G pause
    const fare = snapshot();
    active = null;
    fire({ type: 'stop' });
    return fare;
  };

  // WO-059: freeze the meter on a Drive -> Walk switch (G) — the fare survives on foot and resumes on V.
  // Returns the paused snapshot (paused: true) and fires { type: 'pause', fare }; null when no fare is
  // active or it is already paused (a double G never fires twice).
  const pause = () => {
    if (!active || paused) return null;
    paused = true;
    const fare = snapshot();
    fire({ type: 'pause', fare });
    return fare;
  };

  // WO-059: thaw a G-paused fare on the V switch back into Drive. Returns the resumed snapshot
  // (paused: false) and fires { type: 'resume', fare }; null when no fare is active or it is not paused.
  const resume = () => {
    if (!active || !paused) return null;
    paused = false;
    const fare = snapshot();
    fire({ type: 'resume', fare });
    return fare;
  };

  // WO-059: whether an active fare is currently frozen by a G pause
  const isPaused = () => Boolean(active && paused);

  // A suspension hit above 1.1 m/s costs comfort (capped per hit, floored at 0); two bumps or one hard hit
  // above 4.5 m/s breaks the promise. Gentle taps at or below 1.1 m/s are ignored.
  const onBump = (normalSpeedMs) => {
    if (!active || !Number.isFinite(normalSpeedMs) || normalSpeedMs <= 1.1) return null;
    const penalty = Math.min(35, Math.round(normalSpeedMs * 4.5));
    active.bumps += 1;
    active.comfort = Math.max(0, active.comfort - penalty);
    if (active.bumps >= 2 || normalSpeedMs > 4.5) active.promiseKept = false;
    const event = { type: 'bump', comfort: active.comfort, penalty };
    fire(event);
    return event;
  };

  // WO-061: honest low-speed contact scoring — a dedicated channel for traffic scrapes and off-road
  // buffeting that onBump() deliberately ignores (gentle taps <= 1.1 m/s). A 1.1 s cooldown means a car
  // leaning on the rickshaw costs real comfort without draining 100 -> 0 in a second. Comfort only: the
  // promise and the clean-ride record are onBump()'s business, not this channel's. Returns the event or
  // null (no active fare, paused, on cooldown).
  const onContact = ({ reason = 'traffic', penalty = 4 } = {}) => {
    if (!active || paused || active.contactCooldown > 0) return null;
    const p = Math.max(1, Math.round(Number.isFinite(penalty) ? penalty : 4));
    active.contacts += 1;
    active.comfort = Math.max(0, active.comfort - p);
    active.contactCooldown = 1.1;
    const event = { type: 'contact', reason: String(reason ?? 'traffic'), comfort: active.comfort, penalty: p };
    fire(event);
    return event;
  };

  // WO-061: where the active fare's passenger is — 'none' (no fare), 'boarding' (climbing in at the
  // pickup) or 'seated' (riding along to the drop-off)
  const getPassengerState = () => {
    if (!active) return 'none';
    return active.state === 'boarding' ? 'boarding' : 'seated';
  };

  // One telemetry sample. Arrival at the drop-off is checked before the timeout, so reaching the gate on the
  // final allowed sample still completes the ride. WO-059: while a G pause holds, the sample is ignored
  // entirely — the timer does NOT tick down, no braking or speed promise is judged, nothing moves.
  const step = (sample = {}) => {
    if (!active || paused) return null;
    const { x, z, speedKmh = 0, braking = false, dt = 0 } = sample || {};
    const fare = active,
      route = fare.route;
    const stepDt = Number.isFinite(dt) && dt > 0 ? dt : 0;
    const speed = Number.isFinite(speedKmh) ? speedKmh : 0;
    if (Number.isFinite(x) && Number.isFinite(z)) {
      lastX = x;
      lastZ = z;
    }

    // WO-061: the boarding beat — while the passenger climbs in at the pickup stand the meter stays frozen
    // (elapsed/remaining do not tick, no braking or speed promise is judged, no arrival check); only the
    // boarding timer and the contact cooldown run. When the timer lands, the passenger is seated and the
    // fare continues as a plain 'to-dropoff' ride from the next sample on.
    if (fare.state === 'boarding') {
      fare.boardingTimer = Math.max(0, fare.boardingTimer - stepDt);
      fare.contactCooldown = Math.max(0, fare.contactCooldown - stepDt);
      if (fare.contactCooldown < 1e-9) fare.contactCooldown = 0;
      if (fare.boardingTimer <= 0) {
        fare.state = 'to-dropoff';
        fire({ type: 'boarded', fare: snapshot() });
      }
      return null;
    }
    fare.elapsed += stepDt;
    fare.remaining = Math.max(0, route.timeLimit - fare.elapsed);
    // The cooldown ticks down with the sample dt; sub-nanosecond residues (float drift) count as expired so
    // the 1 s cooldown stays exact from frame to frame.
    fare.brakeCooldown = Math.max(0, fare.brakeCooldown - stepDt);
    if (fare.brakeCooldown < 1e-9) fare.brakeCooldown = 0;
    fare.contactCooldown = Math.max(0, fare.contactCooldown - stepDt); // WO-061
    if (fare.contactCooldown < 1e-9) fare.contactCooldown = 0;

    // Hard braking: braking above 18 km/h continuously for more than 0.35 s costs 6 comfort (1 s cooldown
    // between penalties) and breaks an easy-brake promise. Releasing the brake or slowing resets the timer.
    if (braking && speed > 18) {
      fare.brakeTimer += stepDt;
      if (fare.brakeTimer > 0.35 && fare.brakeCooldown <= 0) {
        fare.comfort = Math.max(0, fare.comfort - 6);
        fare.hardBrakes += 1;
        if (route.promise.kind === 'easy-brake') fare.promiseKept = false;
        fare.brakeTimer = 0;
        fare.brakeCooldown = 1.0;
      }
    } else {
      fare.brakeTimer = 0;
    }

    // Slow-zone promise: any sample over the limit (default 32 km/h) breaks the promise.
    if (route.promise.kind === 'slow-zone' && speed > (route.promise.limitKmh || 32)) fare.promiseKept = false;

    if (Math.hypot(lastX - route.to.x, lastZ - route.to.z) <= radius) {
      const comfort = fare.comfort;
      const stars = comfort >= 92 ? 5 : comfort >= 78 ? 4 : comfort >= 60 ? 3 : comfort >= 40 ? 2 : 1;
      const tip = comfort >= 85 ? Math.round(route.baseFare * 0.35) : comfort >= 65 ? Math.round(route.baseFare * 0.15) : 0;
      const bonus = fare.promiseKept ? route.promise.bonusRupees : 0;
      const total = route.baseFare + tip + bonus;
      fare.shiftRupees = total;
      const result = {
        routeId: route.id,
        title: route.title,
        passenger: route.passenger,
        stars,
        comfort,
        bumps: fare.bumps,
        hardBrakes: fare.hardBrakes,
        promiseKept: fare.promiseKept,
        elapsed: fare.elapsed,
        baseFare: route.baseFare,
        tip,
        bonus,
        total,
        shiftRupees: fare.shiftRupees,
      };
      records = validateRecords({
        totalFares: records.totalFares + 1,
        totalRupees: records.totalRupees + total,
        cleanRides: records.cleanRides + (fare.bumps === 0 ? 1 : 0),
        bestComfort: Math.max(records.bestComfort, comfort),
        bestShiftRupees: Math.max(records.bestShiftRupees, total),
      });
      persist();
      active = null;
      paused = false; // WO-059: a completed fare leaves no pause behind
      fire({ type: 'complete', result });
      return result;
    }

    if (fare.remaining <= 0) {
      const event = { type: 'timeout', fare: snapshot() };
      active = null;
      paused = false; // WO-059: a timed-out fare leaves no pause behind
      fire(event);
      return event;
    }

    return null;
  };

  const getActive = () => snapshot();

  const getRecords = () => ({ ...records });

  const resetRecords = () => {
    records = emptyRecords();
    persist();
    return getRecords();
  };

  const onEvent = (fn) => {
    if (typeof fn !== 'function') return () => {};
    listeners.add(fn);
    return () => listeners.delete(fn);
  };

  return {
    start,
    stop,
    pause,
    resume,
    isPaused,
    onBump,
    onContact,
    getPassengerState,
    step,
    getActive,
    getRecords,
    resetRecords,
    onEvent,
  };
}
