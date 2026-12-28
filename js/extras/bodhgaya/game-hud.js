// WO-033 (Tier 3A Wave 2): the game HUD of Bodh Gaya — the compact Pilgrim Passport pill and its drawer, the
// auto-collapse street pill with compass and mini radar, the celebratory stamp toasts, and one-click
// Photo/Share. Self-contained: it builds its own DOM with zero framework deps and reads the WO-032 street
// telemetry (street-mode.js, pure at load) directly, so this module never pays for Rapier or three.
// js/ui.js loads it with a dynamic import only when CITY.extras === 'bodhgaya' and mods.lotuses?.getPassport
// exists; every other city stays untouched, and index.html needs no change because all DOM is mounted here.
//
//   initGameHud({ mods, spots, onVisit, canvas }) -> { update, passport }
//     update()    called every frame from ui.js's step(); throttles itself to ~15 Hz so no DOM work is wasted
//
// The passport is the ONE shared instance of the lotuses mod (WO-034): mods.lotuses.getPassport() hands it
// over as the single source of truth for stamps and collects, and that mod's updateLotuses() runs the
// passport.check() calls (against the eye, and against the player telemetry while Walk/Drive is live). This
// HUD is pure UI over that instance — live counts from getState(), toasts from onEvent, radar dots from
// hasSpot/nearestLotus — and never creates a second passport or runs its own checks. mods.streetMode's own
// getTelemetry/triggerHorn/leave are preferred over the direct module imports when the registry exposes them.
// WO-038 (Tier 3B wave 2) added the Activities (U) button + menu (activities.js) with its dispatcher, the
// top-center pilgrim fare strip (comfort / ₹ / timer / promise badge), the per-frame 3D→screen projected
// Golden Drop-Off Waypoint Pin with HUD safe-zone culling, and the fare event toasts (complete / bump /
// timeout) — reading street.getFares() and calling street.startDriveAt()/startWalkAt() directly, with the
// clock/sky/fly/visit hooks arriving from ui.js as options.
// WO-050 (Tier 4D) added the retina heading-up Road/River/Pond minimap on #streetRadar (fed by the pure
// minimap-data.js store through lazy hooks.cell/hooks.drop wiring), the Settings (⚙) drawer with engine
// quality presets and the touch-controls toggle, and the mobile virtual thumbstick + action buttons that
// talk to street-mode's setMobileInput (WO-049) through optional chaining only.
// WO-056 (Tier 5B) added the Sound Volume slider (0-100%, default 80%) to the Settings drawer, persisted
// in localStorage 'bodhgaya-volume' and applied to mods.sound?.volume?.(v) on input and once on boot.
// WO-061 (Sprint 1 Wave 2) added the observable boarding beat (Activities fares start with
// { withBoarding: true }; boarding/boarded toasts; the pin shows BOARDING at the pickup until seated),
// the crisp payment-breakdown complete toast, the golden road-following fare route on #streetRadar
// (findRoadRoute, recomputed on fare start or >45 m deviation, throttled) and the next-turn hint in the
// street target pill (nextTurnHint within 140 m).
// WO-064 (Sprint 2) added the Seven Sacred Weeks guided journey: seven-weeks.js is lazy-loaded from HERE
// (never from page.js, which parallel WO-065 owns) and mounts the organic multi-branch Bodhi Tree plus the
// golden waypoint halo; the #weeksCard journey card (Prev / Stamp Stop / Next / Go / Close, bilingual
// UNESCO 1056 stops, stamped weeks persisted in localStorage 'bodhgaya.weeks.v1'), the intentional Stamp
// button in the Passport drawer (gated on the honest 32 m / 28 m envelope), the passive 'seen' row state,
// and the quiet #stampHint proximity pill ("Near <site> — press Stamp or open Passport…").
// WO-067 (Sprint 3) added the second curated journey: journeys.js (pure data + DOM-safe helpers) is
// imported statically here; the #journeyCard rickshaw card (Stop X / 6, Prev / Drive Here / Next / Read /
// Close, bilingual EN/HI stops with provenance tags, optional Web Speech API narration, progress persisted
// in localStorage 'bodhgaya.journey.v1') is mutually exclusive with #weeksCard, and the Activities
// dispatcher drives to the saved stop when a drive-at carries journey: true.
import { Vector3 } from 'three';
import { LOTUSES, bearingDegrees } from './passport.js';
import { FARE_ROUTES } from './fares.js';
import { createActivitiesMenu } from './activities.js';
import {
  RICKSHAW_JOURNEY,
  RICKSHAW_STOPS,
  getJourneyStop,
  setJourneyStop,
  wrapStopIndex,
  speechAvailable,
  narrateStop,
  stopNarration,
} from './journeys.js';
import * as street from './street-mode.js';
import {
  decodeCellRoads,
  decodeRiver,
  createMinimapStore,
  QUALITY_PRESETS,
  clampStick,
  findRoadRoute,
  nextTurnHint,
  distToRoute,
} from './minimap-data.js';

// the 8-wind compass label for a heading in degrees
const DIRS = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
const compass = (deg) => DIRS[Math.round((((deg % 360) + 360) % 360) / 45) % 8];

export function initGameHud({
  mods = {},
  spots = [],
  onVisit = null,
  canvas = null,
  camera = null, // WO-038: the live THREE camera, for the projected drop-off waypoint pin
  setTime = null, // WO-038: (hour) => set the clock (Activities: dawn / evening temple views)
  setWeather = null, // WO-038: (kind) => set the sky
  enterFly = null, // WO-038: ({ x, y, z }) => enter Fly aimed at a scene point
} = {}) {
  const $ = (id) => document.getElementById(id),
    body = document.body;

  // ---- the one shared passport, owned by the lotuses mod (WO-034); null only if it never initialized ----
  const passport = mods.lotuses?.getPassport?.() ?? null;
  if (!passport) {
    console.warn('game-hud: mods.lotuses.getPassport() returned null — the HUD stays off');
    return {
      update: () => {},
      passport: null,
      toggleActivities: () => {},
      activitiesOpen: () => false,
      closePassport: () => {}, // WO-044: ui.js's fly() calls this defensively
    };
  }

  // ---- the street API: prefer what the mods registry exposes, fall back to the module directly ----
  const sm = mods.streetMode ?? {},
    getMode = sm.getMode ?? street.getMode,
    telemetry = sm.getTelemetry ?? street.getTelemetry,
    horn = sm.triggerHorn ?? street.triggerHorn,
    leaveStreet = sm.leave ?? street.leave,
    modeChanges = sm.onModeChange ?? street.onModeChange,
    getFares = sm.getFares ?? street.getFares, // WO-038
    startDriveAt = sm.startDriveAt ?? street.startDriveAt, // WO-038
    startWalkAt = sm.startWalkAt ?? street.startWalkAt; // WO-038

  // WO-050: touch input reaches street-mode through setMobileInput (WO-049; optional until it lands, so
  // every call goes through optional chaining and a missing export is a silent no-op)
  const mobileInput = (v) => (sm.setMobileInput ?? street.setMobileInput)?.(v);

  // spots normalised once to scene points { id, name, local, fact, x, z, tuple } (tuples flip z = -north)
  const spotPts = (Array.isArray(spots) ? spots : [])
    .map((s) =>
      Array.isArray(s)
        ? { id: s[0], name: s[1], local: s[2] || '', fact: s[10] || '', x: s[3], z: -s[4], tuple: s }
        : { id: s.id, name: s.name, local: s.local || '', fact: s.fact || '', x: s.x, z: s.z, tuple: s },
    )
    .filter((s) => typeof s.id === 'string' && Number.isFinite(s.x) && Number.isFinite(s.z));

  // ---- DOM helpers ----
  const el = (tag, id, cls, text) => {
    const n = document.createElement(tag);
    if (id) n.id = id;
    if (cls) n.className = cls;
    if (text != null) n.textContent = text;
    return n;
  };
  body.classList.add('hud-on');

  // ---- the toast: one pill near top-center, a small queue so simultaneous stamps each get their moment ----
  const toast = el('div', 'stampToast');
  toast.setAttribute('role', 'status');
  toast.hidden = true;
  body.append(toast);
  const queue = [];
  let showing = false;
  const nextToast = () => {
    const item = queue.shift();
    if (!item) return (showing = false);
    showing = true;
    toast.textContent = item.text;
    toast.classList.toggle('gold', !!item.gold);
    toast.hidden = false;
    requestAnimationFrame(() => toast.classList.add('in'));
    setTimeout(() => {
      toast.classList.remove('in');
      setTimeout(() => {
        toast.hidden = true;
        nextToast();
      }, 420);
    }, item.ms);
  };
  const showToast = (text, { ms = 3800, gold = true } = {}) => {
    queue.push({ text, ms, gold });
    if (!showing) nextToast();
  };

  // ---- the passport pill, bottom-left above the credits line (which steps aside for it in style.css) ----
  const pill = el('button', 'passportBtn');
  pill.type = 'button';
  pill.setAttribute('aria-haspopup', 'dialog');
  pill.setAttribute('aria-expanded', 'false');
  pill.setAttribute('aria-label', 'Open the Pilgrim Passport');
  body.append(pill);
  let pillLabel = '';
  const paintPill = () => {
    const st = passport.getState(),
      label = `🪪 ${st.visitedCount} / ${st.totalSpots} · ✿ ${st.lotusCount} / ${st.totalLotuses}`;
    if (label !== pillLabel) ((pillLabel = label), (pill.textContent = label));
  };
  paintPill();

  // ---- the Pilgrim Passport drawer ----
  const drawer = el('aside', 'passportDrawer');
  drawer.setAttribute('aria-label', 'Pilgrim Passport');
  drawer.hidden = true;
  const dHead = el('div', null, 'dHead'),
    dTitle = el('h2', null, null, 'Pilgrim Passport'),
    dClose = el('button', 'passportClose', null, '×');
  dClose.type = 'button';
  dClose.setAttribute('aria-label', 'Close the passport');
  dHead.append(dTitle, dClose);
  const pgWrap = el('div', null, 'pgWrap'),
    pgBar = el('i', 'pgBar'),
    pgText = el('p', 'pgText'),
    driverStats = el('p', 'driverStats'), // WO-044: persistent Fare Records line under the progress bar
    spotList = el('ul', 'spotList'),
    lotusList = el('ul', 'lotusList'),
    resetBtn = el('button', 'passportReset', null, 'Reset progress');
  pgWrap.append(pgBar);
  resetBtn.type = 'button';
  // inline styling: style.css is outside this ticket's allowed files
  driverStats.style.cssText = 'margin:2px 0 10px;font-size:12px;letter-spacing:.02em;color:#ffd766;opacity:.9';
  drawer.append(
    dHead,
    pgWrap,
    pgText,
    driverStats,
    el('h3', null, null, 'Sacred Sites'),
    spotList,
    el('h3', null, null, 'Golden Lotuses'),
    lotusList,
    resetBtn,
  );
  body.append(drawer);

  let drawerOpen = false;
  // WO-060: a spot the pilgrim picked in the Passport drawer to track on the street compass pill
  // ({ id, name, x, z } in scene metres, or null); auto-clears once that spot is stamped
  let selectedTarget = null;
  let lastPos = null; // WO-064: the pilgrim's last known position, gating the intentional Stamp button
  let menu = null; // WO-044: assigned in the WO-038 section below; drawer and menu are mutually exclusive
  // WO-050: assigned in the Settings / touch section below; declared early so the drawer, menu and mode
  // painters above can reference them without a temporal-dead-zone surprise
  let closeSettings = () => {},
    closeJourneyCard = () => {}, // WO-067: assigned in the journey-card section below; #journeyCard and #weeksCard never overlap
    updateTouchVisibility = () => {},
    store = null; // the minimap store, created by the lazy WO-050 boot below
  const renderDrawer = () => {
    const st = passport.getState(),
      total = st.totalSpots + st.totalLotuses,
      done = st.visitedCount + st.lotusCount;
    pgBar.style.transform = `scaleX(${total ? done / total : 0})`;
    pgText.textContent = `${st.visitedCount} / ${st.totalSpots} sites stamped · ${st.lotusCount} / ${st.totalLotuses} lotuses found`;
    // WO-044: the persistent Driver Stats line — saved fare records from the shift engine (fares.getRecords())
    const rec = getFares?.()?.getRecords?.() ?? null;
    if (!rec) driverStats.hidden = true;
    else {
      driverStats.hidden = false;
      driverStats.textContent = rec.totalFares
        ? `Auto-rickshaw: ₹${rec.totalRupees} earned · ${rec.totalFares} fare${rec.totalFares === 1 ? '' : 's'} · ${rec.cleanRides} clean · Best ${rec.bestComfort}%`
        : 'Auto-rickshaw: ₹0 earned · no fares yet';
    }
    spotList.replaceChildren(
      ...spotPts.map((s) => {
        const got = passport.hasSpot(s.id),
          seen = !got && !!passport.hasSeen?.(s.id), // WO-064: passively seen (flew/walked past), NOT stamped
          tracking = selectedTarget?.id === s.id,
          li = el('li', null, got ? 'stamped' : seen ? 'seen' : ''),
          txt = el('div', null, 'spotTxt'),
          nm = el('b', null, null, s.name),
          track = el('button', null, 'track' + (tracking ? ' on' : ''), tracking ? 'Tracking ×' : 'Track'),
          go = el('button', null, 'go', 'Go');
        // WO-064: the intentional Stamp button — enabled only inside the live passport's honest on-foot
        // envelope (32 m horizontally, at or below 28 m), so a visit is earned on arrival, never by a fly-past
        let stamp = null;
        if (!got) {
          const near = !!lastPos && lastPos.y <= 28 && Math.hypot(lastPos.x - s.x, lastPos.z - s.z) <= 32;
          stamp = el('button', null, 'stamp' + (near ? '' : ' off'), 'Stamp');
          stamp.type = 'button';
          stamp.disabled = !near;
          stamp.title = near ? `Stamp ${s.name} into your passport` : 'Walk within ~30 m of the site to stamp it';
          stamp.setAttribute('aria-label', near ? `Stamp ${s.name}` : `${s.name} — get closer to stamp`);
          stamp.onclick = () => passport.stampSpot(s.id); // the 'spot' event toasts + re-renders the drawer
        }
        if (s.local) {
          const lo = el('span', null, 'local', s.local);
          lo.lang = 'hi';
          nm.append(' ', lo);
        }
        txt.append(nm, el('small', null, null, s.fact));
        if (seen) txt.append(el('span', null, 'seenChip', 'seen — stamp on arrival to record it'));
        // WO-060: Track points the street compass pill at this spot (a second tap clears it)
        track.type = 'button';
        track.setAttribute('aria-pressed', String(tracking));
        track.setAttribute(
          'aria-label',
          tracking ? `Stop tracking ${s.name}` : `Track ${s.name} on the street compass`,
        );
        track.onclick = () => {
          selectedTarget = tracking ? null : { id: s.id, name: s.name, x: s.x, z: s.z };
          renderDrawer();
          showToast(
            selectedTarget ? `Tracking ${s.name} — follow the street pill` : 'Target cleared',
            { gold: false, ms: 2200 },
          );
        };
        go.type = 'button';
        go.setAttribute('aria-label', `Visit ${s.name}`);
        go.onclick = () => {
          closeDrawer();
          onVisit?.(s.tuple);
        };
        li.append(el('span', null, 'seal', got ? '✦' : seen ? '◌' : '○'), txt, ...(stamp ? [stamp] : []), track, go);
        return li;
      }),
    );
    lotusList.replaceChildren(
      ...LOTUSES.map((l) => {
        const got = passport.hasLotus(l.id),
          li = el('li', null, got ? 'stamped' : ''),
          txt = el('div', null, 'spotTxt');
        txt.append(el('b', null, null, l.name), el('small', null, null, got ? 'Collected' : l.hint));
        li.append(el('span', null, 'seal', got ? '✿' : '○'), txt);
        return li;
      }),
    );
  };
  const openDrawer = () => {
    menu?.close?.(); // WO-044: opening the Passport closes the Activities menu — mutually exclusive overlays
    closeSettings(); // WO-050: ... and the Settings drawer
    drawerOpen = true;
    renderDrawer();
    drawer.hidden = false;
    requestAnimationFrame(() => drawer.classList.add('in'));
    pill.setAttribute('aria-expanded', 'true');
  };
  const closeDrawer = () => {
    if (!drawerOpen) return;
    drawerOpen = false;
    drawer.classList.remove('in');
    setTimeout(() => {
      if (!drawerOpen) drawer.hidden = true;
    }, 320);
    pill.setAttribute('aria-expanded', 'false');
  };
  pill.onclick = () => (drawerOpen ? closeDrawer() : openDrawer());
  dClose.onclick = () => closeDrawer();
  // Esc closes the drawer without also exiting street mode: capture phase, before the window-level handlers
  document.addEventListener(
    'keydown',
    (e) => {
      if (e.key === 'Escape' && drawerOpen) {
        e.stopPropagation();
        e.preventDefault();
        closeDrawer();
      }
    },
    true,
  );

  // reset never wipes on a single accidental tap: the first click only arms, the second within 3 s confirms
  let resetArmed = 0,
    resetTimer = 0;
  resetBtn.onclick = () => {
    const now = performance.now();
    clearTimeout(resetTimer);
    if (now - resetArmed < 3000) {
      resetArmed = 0;
      resetBtn.textContent = 'Reset progress';
      passport.reset();
      renderDrawer();
      showToast('Passport reset — a fresh pilgrimage.', { gold: false, ms: 2400 });
    } else {
      resetArmed = now;
      resetBtn.textContent = 'Click again to confirm';
      resetTimer = setTimeout(() => {
        resetArmed = 0;
        resetBtn.textContent = 'Reset progress';
      }, 3000);
    }
  };

  // ---- stamp toasts + live pill/drawer refresh on every passport event ----
  passport.onEvent((e) => {
    const st = passport.getState();
    if (e.type === 'spot') showToast(`✦ Stamped: ${e.item.name} · ${st.visitedCount}/${st.totalSpots}`);
    else if (e.type === 'lotus') showToast(`✿ Golden Lotus Found! · ${st.lotusCount}/${st.totalLotuses}`);
    else if (e.type === 'complete') showToast('★ Bodh Gaya Pilgrim Complete!', { ms: 5200 });
    // WO-060: a tracked target clears itself once the pilgrim stamps that very spot
    if (e.type === 'spot' && selectedTarget?.id === e.item?.id) selectedTarget = null;
    paintPill();
    if (drawerOpen) renderDrawer();
  });

  // ---- WO-064 (Sprint 2): the Seven Sacred Weeks guided journey + the organic Bodhi Tree ----
  // seven-weeks.js is lazy-loaded HERE (never from page.js, which parallel WO-065 owns): it mounts the lush
  // multi-branch Bodhi Tree over the Vajrasana and the golden waypoint halo, and owns the UNESCO 1056 stop
  // data + the stamped-weeks store (localStorage 'bodhgaya.weeks.v1'). The #weeksCard DOM below is pure HUD.
  let weeksMod = null,
    weeksBoot = null;
  const bootWeeks = () => {
    if (!weeksBoot)
      weeksBoot = import('./seven-weeks.js')
        .then((m) => {
          weeksMod = m;
          try {
            m.initSevenWeeks({ mods, camera, passport });
          } catch (e) {
            console.warn('game-hud: seven-weeks init failed', e);
          }
          return m;
        })
        .catch((e) => {
          console.warn('game-hud: seven-weeks.js failed to load', e);
          return null;
        });
    return weeksBoot;
  };
  bootWeeks(); // mount the tree + marker immediately, zero conflict with page.js

  // the journey card state: 0-based week index + open flag
  let weekIdx = 0,
    weeksOpen = false;

  // #weeksCard: a sleek, non-intrusive bottom-right journey card
  const weeksCard = el('div', 'weeksCard');
  weeksCard.hidden = true;
  weeksCard.setAttribute('role', 'region');
  weeksCard.setAttribute('aria-label', 'Seven Sacred Weeks journey');
  const wkHead = el('div', null, 'wkHead'),
    wkTitle = el('h2', null, null, '☸ Seven Sacred Weeks'),
    wkClose = el('button', 'wkClose', null, '×'),
    wkCount = el('p', null, 'wkCount'),
    wkEn = el('b', null, 'wkEn'),
    wkHi = el('span', null, 'wkHi'),
    wkNote = el('small', null, 'wkNote'),
    wkNoteHi = el('small', null, 'wkNoteHi'),
    wkEta = el('p', null, 'wkEtiquette', 'Quiet worship zone — walk gently'),
    wkDots = el('div', null, 'wkDots'),
    wkBtns = el('div', null, 'wkBtns'),
    wkPrev = el('button', null, 'wkBtn', 'Prev'),
    wkStamp = el('button', null, 'wkBtn wkStamp', 'Stamp Stop'),
    wkNext = el('button', null, 'wkBtn', 'Next'),
    wkGo = el('button', null, 'wkBtn wkGo', 'Go'),
    wkClose2 = el('button', null, 'wkBtn', 'Close');
  wkClose.type = 'button';
  wkClose.setAttribute('aria-label', 'Close the Seven Weeks journey');
  wkHi.lang = 'hi';
  wkNoteHi.lang = 'hi';
  for (const b of [wkPrev, wkStamp, wkNext, wkGo, wkClose2]) b.type = 'button';
  wkHead.append(wkTitle, wkClose);
  wkBtns.append(wkPrev, wkStamp, wkNext, wkGo, wkClose2);
  weeksCard.append(wkHead, wkCount, wkEn, wkHi, wkNote, wkNoteHi, wkEta, wkDots, wkBtns);
  body.append(weeksCard);

  const renderWeeksCard = () => {
    const W = weeksMod?.WEEKS;
    if (!W) return;
    const w = W[weekIdx],
      got = weeksMod.getStampedWeeks();
    wkCount.textContent = `Week ${w.n} / 7${weeksMod.isWeekStamped(w.n) ? ' · stamped ✦' : ''}`;
    wkEn.textContent = w.en;
    wkHi.textContent = w.hi;
    wkNote.textContent = w.note;
    wkNoteHi.textContent = w.noteHi;
    wkDots.replaceChildren(
      ...W.map((s) => {
        const d = el('i', null, 'wkDot' + (s.n === w.n ? ' on' : '') + (got.includes(s.n) ? ' got' : ''));
        d.title = `Week ${s.n}: ${s.en}`;
        return d;
      }),
    );
    wkStamp.disabled = weeksMod.isWeekStamped(w.n);
    wkStamp.textContent = weeksMod.isWeekStamped(w.n) ? 'Stamped ✦' : 'Stamp Stop';
  };

  const showWeekMarker = () => weeksMod?.showWeekMarker?.(weekIdx + 1);

  const openWeeksCard = async () => {
    const m = await bootWeeks();
    if (!m?.WEEKS)
      return showToast('The Seven Weeks journey is unavailable right now.', { gold: false, ms: 2600 });
    closeDrawer(); // WO-044 mutual exclusion, extended to the journey card
    menu?.close?.();
    closeSettings();
    closeJourneyCard(); // WO-067: the two journey cards are mutually exclusive — never overlap
    weeksOpen = true;
    renderWeeksCard();
    weeksCard.hidden = false;
    requestAnimationFrame(() => weeksCard.classList.add('in'));
    showWeekMarker();
  };
  const closeWeeksCard = () => {
    if (!weeksOpen) return;
    weeksOpen = false;
    weeksCard.classList.remove('in');
    setTimeout(() => {
      if (!weeksOpen) weeksCard.hidden = true;
    }, 320);
    weeksMod?.hideWeekMarker?.();
  };

  wkClose.onclick = wkClose2.onclick = () => closeWeeksCard();
  wkPrev.onclick = () => {
    weekIdx = (weekIdx + 6) % 7;
    renderWeeksCard();
    showWeekMarker();
  };
  wkNext.onclick = () => {
    weekIdx = (weekIdx + 1) % 7;
    renderWeeksCard();
    showWeekMarker();
  };
  wkStamp.onclick = () => {
    const w = weeksMod?.WEEKS?.[weekIdx];
    if (!w || !weeksMod.stampWeek(w.n)) return;
    renderWeeksCard();
    showToast(`☸ Week ${w.n} stamped — ${w.en} · ${weeksMod.getStampedWeeks().length}/7`);
  };
  wkGo.onclick = () => {
    const w = weeksMod?.WEEKS?.[weekIdx];
    if (!w?.stand) return;
    // WO-062b: a teleport never silently drags a stale G-paused fare across town
    if (getFares?.()?.isPaused?.()) {
      getFares().stop?.();
      showToast('Previous fare ended', { gold: false, ms: 2400 });
    }
    startWalkAt?.({ x: w.stand.x, z: w.stand.z, yaw: w.stand.yaw, raw: true });
    showToast(`Walking to Week ${w.n} — ${w.en}`, { gold: false, ms: 2600 });
  };
  // Esc closes the card in the capture phase, like the drawer and Settings
  document.addEventListener(
    'keydown',
    (e) => {
      if (e.key === 'Escape' && weeksOpen) {
        e.stopPropagation();
        e.preventDefault();
        closeWeeksCard();
      }
    },
    true,
  );

  // ---- WO-067 (Sprint 3): the Across Bodh Gaya rickshaw journey card (#journeyCard) ----
  // journeys.js is pure data + DOM-safe helpers imported statically above. The card is mutually exclusive
  // with #weeksCard (two journey cards never overlap), shows Stop X / 6 with bilingual EN/HI copy and a
  // provenance tag, drives the rickshaw to any stop, narrates through the Web Speech API when the platform
  // provides it (zero external audio files; the Read button hides otherwise), and persists the current
  // stop in localStorage 'bodhgaya.journey.v1' through journeys.js's store.
  let journeyIdx = getJourneyStop(),
    journeyOpen = false,
    narrating = false;

  const journeyCard = el('div', 'journeyCard');
  journeyCard.hidden = true;
  journeyCard.setAttribute('role', 'region');
  journeyCard.setAttribute('aria-label', 'Across Bodh Gaya rickshaw journey');
  const jnHead = el('div', null, 'jnHead'),
    jnTitle = el('h2', null, null, '➜ Across Bodh Gaya'),
    jnClose = el('button', 'jnClose', null, '×'),
    jnCount = el('p', null, 'jnCount'),
    jnEn = el('b', null, 'jnEn'),
    jnHi = el('span', null, 'jnHi'),
    jnNote = el('small', null, 'jnNote'),
    jnNoteHi = el('small', null, 'jnNoteHi'),
    jnProv = el('span', null, 'jnProv'),
    jnDots = el('div', null, 'jnDots'),
    jnBtns = el('div', null, 'jnBtns'),
    jnPrev = el('button', null, 'jnBtn', 'Prev'),
    jnDrive = el('button', null, 'jnBtn jnDrive', 'Drive Here'),
    jnNext = el('button', null, 'jnBtn', 'Next'),
    jnRead = el('button', null, 'jnBtn jnRead', 'Read'),
    jnClose2 = el('button', null, 'jnBtn', 'Close');
  jnClose.type = 'button';
  jnClose.setAttribute('aria-label', 'Close the rickshaw journey');
  jnHi.lang = 'hi';
  jnNoteHi.lang = 'hi';
  for (const b of [jnPrev, jnDrive, jnNext, jnRead, jnClose2]) b.type = 'button';
  jnRead.hidden = !speechAvailable(); // gracefully hidden when the Web Speech API is unavailable
  jnHead.append(jnTitle, jnClose);
  jnBtns.append(jnPrev, jnDrive, jnNext, jnRead, jnClose2);
  journeyCard.append(jnHead, jnCount, jnEn, jnHi, jnNote, jnNoteHi, jnProv, jnDots, jnBtns);
  body.append(journeyCard);

  const setNarrating = (on) => {
    narrating = on;
    jnRead.textContent = on ? 'Stop' : 'Read';
  };
  const endNarration = () => {
    stopNarration();
    setNarrating(false);
  };

  const renderJourneyCard = () => {
    const s = RICKSHAW_STOPS[journeyIdx] ?? RICKSHAW_STOPS[0];
    jnCount.textContent = `Stop ${s.n} / ${RICKSHAW_STOPS.length} · ${RICKSHAW_JOURNEY.en}`;
    jnEn.textContent = s.en;
    jnHi.textContent = s.hi;
    jnNote.textContent = s.note;
    jnNoteHi.textContent = s.noteHi;
    jnProv.textContent = s.provenance;
    jnDots.replaceChildren(
      ...RICKSHAW_STOPS.map((stop) => {
        const d = el('i', null, 'jnDot' + (stop.n === s.n ? ' on' : ''));
        d.title = `Stop ${stop.n}: ${stop.en}`;
        return d;
      }),
    );
  };

  const openJourneyCard = () => {
    closeWeeksCard(); // WO-067: the two journey cards are mutually exclusive — never overlap
    closeDrawer();
    menu?.close?.();
    closeSettings();
    journeyOpen = true;
    renderJourneyCard();
    journeyCard.hidden = false;
    requestAnimationFrame(() => journeyCard.classList.add('in'));
  };
  closeJourneyCard = () => {
    if (!journeyOpen) return;
    journeyOpen = false;
    endNarration();
    journeyCard.classList.remove('in');
    setTimeout(() => {
      if (!journeyOpen) journeyCard.hidden = true;
    }, 320);
  };

  const goJourneyStop = (i) => {
    journeyIdx = setJourneyStop(wrapStopIndex(i)); // wrap + persist in localStorage 'bodhgaya.journey.v1'
    endNarration();
    renderJourneyCard();
  };

  jnClose.onclick = jnClose2.onclick = () => closeJourneyCard();
  jnPrev.onclick = () => goJourneyStop(journeyIdx - 1);
  jnNext.onclick = () => goJourneyStop(journeyIdx + 1);
  jnDrive.onclick = () => {
    const s = RICKSHAW_STOPS[journeyIdx] ?? RICKSHAW_STOPS[0];
    // WO-062b: a teleport never silently drags a stale G-paused fare across town
    if (getFares?.()?.isPaused?.()) {
      getFares().stop?.();
      showToast('Previous fare ended', { gold: false, ms: 2400 });
    }
    if (Number.isFinite(s.hour)) setTime?.(s.hour);
    if (s.weather) setWeather?.(s.weather);
    startDriveAt?.({ x: s.x, z: s.z, yaw: s.yaw });
    showToast(`Driving to Stop ${s.n} — ${s.en}`, { gold: false, ms: 2600 });
  };
  jnRead.onclick = () => {
    if (narrating) return endNarration();
    const s = RICKSHAW_STOPS[journeyIdx] ?? RICKSHAW_STOPS[0];
    if (narrateStop(s, { onend: () => setNarrating(false) })) setNarrating(true);
  };
  // Esc closes the card in the capture phase, like the drawer, Settings and the weeks card
  document.addEventListener(
    'keydown',
    (e) => {
      if (e.key === 'Escape' && journeyOpen) {
        e.stopPropagation();
        e.preventDefault();
        closeJourneyCard();
      }
    },
    true,
  );

  // the Passport drawer's own door into the journey (sits under the Driver Stats line)
  const weeksBtn = el('button', 'passportWeeks', null, '☸ Walk the Seven Weeks — guided journey');
  weeksBtn.type = 'button';
  weeksBtn.onclick = () => openWeeksCard();
  driverStats.after(weeksBtn);

  // #stampHint: the quiet proximity pill when close to an unstamped landmark — clicking opens the Passport
  const stampHint = el('button', 'stampHint');
  stampHint.type = 'button';
  stampHint.hidden = true;
  stampHint.setAttribute('aria-label', 'Open the Passport to stamp this site');
  body.append(stampHint);
  stampHint.onclick = () => {
    openDrawer();
    stampHint.blur();
  };

  // WO-064: track the pilgrim's position every slow tick and show the hint near an unstamped landmark.
  // Flying past only ever recorded a passive 'seen' (lotuses.js runs autoStamp: false) — the stamp itself
  // is earned here, inside the same honest 32 m / 28 m envelope the drawer's Stamp button uses.
  const paintStampHint = () => {
    const t = telemetry();
    let x = NaN,
      y = 0,
      z = NaN;
    if (t && (t.mode === 'walk' || t.mode === 'drive')) ({ x, y, z } = t);
    else if (camera?.position) ({ x, y, z } = camera.position);
    if (!Number.isFinite(x)) {
      stampHint.hidden = true;
      return;
    }
    lastPos = { x, y, z };
    const near = passport.nearestUnvisitedSpot(x, z),
      show = !!near && near.dist <= 32 && y <= 28 && !drawerOpen && !weeksOpen && !journeyOpen && !menu?.isOpen?.();
    if (!show) {
      stampHint.hidden = true;
      return;
    }
    const text = `Near ${near.name} — press Stamp or open Passport to record your visit`;
    if (stampHint.textContent !== text) stampHint.textContent = text;
    stampHint.hidden = false;
  };

  // ---- WO-038: the Activities (U) button, stacked right above the passport pill ----
  const activitiesBtn = el('button', 'activitiesBtn', null, 'Activities (U)');
  activitiesBtn.type = 'button';
  activitiesBtn.setAttribute('aria-haspopup', 'dialog');
  body.append(activitiesBtn);

  // The dispatcher: every activity descriptor from activities.js lands here. Fare activities start the
  // shift and teleport the Drive spawn right to the pickup, facing the drop-off; the rest route to the
  // street teleports, the passport drawer, or the ui.js hooks (visit / clock / sky / fly).
  const runActivity = (a) => {
    if (!a) return;
    // WO-062b: a fresh Activity teleport never silently drags a stale G-paused fare across town — end it with
    // a brief toast first (plain G -> V still pauses & resumes normally; a 'fare' activity's own start()
    // already clears any pause, so only the walk-at / drive-at teleports need this)
    if ((a.kind === 'walk-at' || a.kind === 'drive-at') && getFares?.()?.isPaused?.()) {
      getFares().stop?.();
      showToast('Previous fare ended', { gold: false, ms: 2400 });
    }
    switch (a.kind) {
      case 'fare': {
        // WO-061: every Activities fare starts with the observable boarding beat at the pickup stand
        const started = getFares?.()?.start?.(a.routeId ?? null, { withBoarding: true }) ?? null,
          route = started?.route ?? FARE_ROUTES.find((r) => r.id === a.routeId) ?? FARE_ROUTES[0];
        if (route) {
          const dx = route.to.x - route.from.x,
            dz = route.to.z - route.from.z;
          // scene forward is (-sin yaw, -cos yaw), so facing the drop-off means yaw = atan2(-dx, -dz)
          startDriveAt?.({ x: route.from.x, z: route.from.z, yaw: Math.atan2(-dx, -dz) });
        }
        break;
      }
      case 'drive-at': {
        // WO-060: a descriptor may carry its own clock and sky (a dusk drive, a dawn cruise)
        // WO-067: a journey drive-at retargets to the saved journey stop and opens the #journeyCard
        const stop = a.journey ? (RICKSHAW_STOPS[journeyIdx] ?? RICKSHAW_STOPS[0]) : null,
          px = stop ? stop.x : a.x,
          pz = stop ? stop.z : a.z,
          pyaw = stop ? stop.yaw : a.yaw,
          phour = stop ? stop.hour : a.hour,
          pweather = stop ? stop.weather : a.weather;
        if (Number.isFinite(phour)) setTime?.(phour);
        if (pweather) setWeather?.(pweather);
        startDriveAt?.({ x: px, z: pz, yaw: pyaw });
        if (a.journey) openJourneyCard();
        break;
      }
      case 'walk-at':
        if (Number.isFinite(a.hour)) setTime?.(a.hour); // WO-060: e.g. Mahabodhi Corridor (Dusk)
        if (a.weather) setWeather?.(a.weather);
        startWalkAt?.({ x: a.x, z: a.z, yaw: a.yaw, raw: !!a.raw }); // WO-044: forward the descriptor's raw flag
        if (a.weeks) openWeeksCard(); // WO-064: Walk the Seven Weeks opens the guided journey card
        break;
      case 'passport':
        openDrawer();
        break;
      case 'fly-at':
        enterFly?.({ x: a.x, y: a.y, z: a.z });
        break;
      case 'visit': {
        if (Number.isFinite(a.hour)) setTime?.(a.hour);
        if (a.weather) setWeather?.(a.weather);
        const spot = spotPts.find((p) => p.id === a.spotId);
        if (spot) onVisit?.(spot.tuple);
        break;
      }
    }
  };

  menu = createActivitiesMenu({
    onRun: runActivity,
    onClose: () => activitiesBtn.setAttribute('aria-expanded', 'false'),
  });
  // WO-044: mutually exclusive overlays — opening the Activities menu closes the Passport drawer
  const toggleActivities = () => {
    if (!menu.isOpen()) {
      closeDrawer();
      closeSettings(); // WO-050: mutually exclusive with the Settings drawer too
    }
    menu.toggle();
    activitiesBtn.setAttribute('aria-expanded', String(menu.isOpen()));
  };
  activitiesBtn.onclick = () => {
    toggleActivities();
    activitiesBtn.blur();
  };

  // ---- WO-050 (Tier 4D): the Settings (⚙) drawer, the mobile touch controls, and the lazy minimap boot.
  // Everything here is defensive: the dynamic imports and the fetch are wrapped so a failure can never
  // break the HUD, and every street-mode call goes through optional chaining (WO-049 lands setMobileInput
  // in parallel on disjoint files). ----

  // ===== the minimap store: pure data fed by hooks.cell / hooks.drop + data/river.json + CITY.ponds =====
  try {
    let booted = false;
    const bootMinimap = async () => {
      if (booted) return;
      booted = true;
      const [{ hooks }, { GX, GY, S }, { CITY }] = await Promise.all([
        import('../../hooks.js'),
        import('../../engine.js'),
        import('../../city.js'),
      ]);
      store = createMinimapStore();
      const keyOf = (cell) => cell?.key ?? (cell ? `${cell.cx}_${cell.cy}` : null);
      hooks.cell.push((cell, D) => {
        try {
          const segs = decodeCellRoads({ cx: cell.cx, cy: cell.cy, GX, GY, S }, D);
          if (segs.length) store.setCell(keyOf(cell), segs);
        } catch {}
      });
      hooks.drop.push((cell) => {
        try {
          store.dropCell(keyOf(cell));
        } catch {}
      });
      if (Array.isArray(CITY?.ponds)) store.setPonds(CITY.ponds);
      try {
        const res = await fetch('data/river.json');
        if (res.ok) store.setRiver(decodeRiver(await res.json()));
      } catch {}
    };
    bootMinimap().catch(() => {});
  } catch {}

  // ===== the Settings button + drawer (mutually exclusive with the Passport and Activities overlays) =====
  const settingsBtn = el('button', 'settingsBtn', null, '⚙');
  settingsBtn.type = 'button';
  settingsBtn.setAttribute('aria-haspopup', 'dialog');
  settingsBtn.setAttribute('aria-expanded', 'false');
  settingsBtn.setAttribute('aria-label', 'Open settings');
  body.append(settingsBtn);

  const settingsDrawer = el('aside', 'settingsDrawer');
  settingsDrawer.setAttribute('aria-label', 'Settings');
  settingsDrawer.hidden = true;
  const sHead = el('div', null, 'dHead'),
    sTitle = el('h2', null, null, 'Settings'),
    sClose = el('button', 'settingsClose', null, '×');
  sClose.type = 'button';
  sClose.setAttribute('aria-label', 'Close settings');
  sHead.append(sTitle, sClose);

  // quality presets — applied through the engine's own Q + resize (the same module ui.js already uses)
  const qGroup = el('div', 'setGroup');
  qGroup.append(el('h3', null, null, 'Quality'));
  const qBtns = {};
  for (const [key, preset] of Object.entries(QUALITY_PRESETS)) {
    const b = el('button', null, 'setOpt', preset.label);
    b.type = 'button';
    b.setAttribute('aria-pressed', 'false');
    b.onclick = () => applyQuality(key, true);
    qBtns[key] = b;
    qGroup.append(b);
  }

  // touch controls toggle: Auto (coarse pointer or a narrow window), Always On, Off
  const tGroup = el('div', 'setGroup');
  tGroup.append(el('h3', null, null, 'Touch controls'));
  const tBtns = {};
  for (const [key, label] of [
    ['auto', 'Auto'],
    ['on', 'Always On'],
    ['off', 'Off'],
  ]) {
    const b = el('button', null, 'setOpt', label);
    b.type = 'button';
    b.setAttribute('aria-pressed', 'false');
    b.onclick = () => {
      setTouchMode(key);
      try {
        localStorage.setItem('bodhgaya-touch', key);
      } catch {}
    };
    tBtns[key] = b;
    tGroup.append(b);
  }
  // WO-056 (Tier 5B): the sound volume slider — 0-100%, default 80%, persisted in localStorage and
  // driving the shared sound mod (js/mod/sound.js volume(v), 0..1) through optional chaining only
  const sGroup = el('div', 'setGroup');
  sGroup.append(el('h3', null, null, 'Sound volume'));
  const sRange = el('input', 'volRange'),
    sLabel = el('span', 'volLabel', null, '80%');
  sRange.type = 'range';
  sRange.min = '0';
  sRange.max = '100';
  sRange.step = '1';
  sRange.value = '80';
  sRange.setAttribute('aria-label', 'Sound volume');
  // inline styling: style.css is outside this ticket's allowed files
  sRange.style.cssText = 'width: 100%; accent-color: #d9136e; cursor: pointer;';
  sRange.addEventListener('input', () => {
    const v = Math.max(0, Math.min(1, +sRange.value / 100));
    sLabel.textContent = `${Math.round(v * 100)}%`;
    try {
      localStorage.setItem('bodhgaya-volume', String(Math.round(v * 100)));
    } catch {}
    mods.sound?.volume?.(v);
  });
  sGroup.append(sRange, sLabel);

  // WO-069: the Motion blur checkbox — the speed-gated drive blur of js/mod/lens.js, persisted in
  // localStorage 'bodhgaya-motion-blur' (default '1') and wired through optional chaining only. Under
  // prefers-reduced-motion: reduce it is forced off and disabled, and the saved value is left untouched.
  const mGroup = el('div', 'setGroup');
  mGroup.append(el('h3', null, null, 'Motion blur'));
  const mCheck = el('input', 'motionBlurCheck'),
    mText = el('span', 'motionBlurLabel'),
    mRow = el('label', 'motionBlurRow');
  mCheck.type = 'checkbox';
  mCheck.setAttribute('aria-label', 'Motion blur while driving');
  // inline styling: style.css is outside this ticket's allowed files
  mRow.style.cssText = 'display:flex;align-items:center;gap:8px;font-size:13px;cursor:pointer;';
  mCheck.style.cssText = 'accent-color:#d9136e;cursor:pointer;';
  mRow.append(mCheck, mText);
  mGroup.append(mRow);
  const reduceMotion = !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  let motionBlurOn = true;
  try {
    motionBlurOn = localStorage.getItem('bodhgaya-motion-blur') !== '0'; // default '1'
  } catch {}
  if (reduceMotion) motionBlurOn = false; // reduced motion always wins, without rewriting the saved value
  mCheck.checked = motionBlurOn;
  mCheck.disabled = reduceMotion;
  mText.textContent = reduceMotion ? 'Off — reduced motion' : 'Speed-gated while driving';
  mCheck.addEventListener('change', () => {
    const on = mCheck.checked && !reduceMotion;
    try {
      localStorage.setItem('bodhgaya-motion-blur', on ? '1' : '0');
    } catch {}
    mods.lens?.setMotionBlurEnabled?.(on);
  });
  settingsDrawer.append(sHead, qGroup, tGroup, sGroup, mGroup);
  body.append(settingsDrawer);

  // WO-056: a saved volume applies on boot too, once
  try {
    const saved = localStorage.getItem('bodhgaya-volume');
    if (saved !== null) {
      const v = Math.max(0, Math.min(1, +saved / 100));
      sRange.value = String(Math.round(v * 100));
      sLabel.textContent = `${Math.round(v * 100)}%`;
      mods.sound?.volume?.(v);
    }
  } catch {}

  // WO-069: the saved motion-blur preference applies on boot too, once (off under reduced motion)
  mods.lens?.setMotionBlurEnabled?.(motionBlurOn);

  let settingsOpen = false;
  const openSettings = () => {
    closeDrawer();
    menu?.close?.();
    settingsOpen = true;
    settingsDrawer.hidden = false;
    requestAnimationFrame(() => settingsDrawer.classList.add('in'));
    settingsBtn.setAttribute('aria-expanded', 'true');
  };
  closeSettings = () => {
    if (!settingsOpen) return;
    settingsOpen = false;
    settingsDrawer.classList.remove('in');
    setTimeout(() => {
      if (!settingsOpen) settingsDrawer.hidden = true;
    }, 320);
    settingsBtn.setAttribute('aria-expanded', 'false');
  };
  settingsBtn.onclick = () => {
    if (settingsOpen) closeSettings();
    else openSettings();
    settingsBtn.blur();
  };
  sClose.onclick = () => closeSettings();
  // Esc closes the Settings drawer in the capture phase, before the window-level street/map handlers
  document.addEventListener(
    'keydown',
    (e) => {
      if (e.key === 'Escape' && settingsOpen) {
        e.stopPropagation();
        e.preventDefault();
        closeSettings();
      }
    },
    true,
  );

  // ---- quality presets: mutate the engine's Q, resize, persist the key, toast ----
  let qualityKey = 'balanced';
  try {
    qualityKey = localStorage.getItem('bodhgaya-quality') || 'balanced';
  } catch {}
  const paintQuality = () => {
    for (const [k, b] of Object.entries(qBtns)) b.setAttribute('aria-pressed', String(k === qualityKey));
  };
  const applyQuality = async (key, tell) => {
    const preset = QUALITY_PRESETS[key];
    if (!preset) return;
    qualityKey = key;
    paintQuality();
    try {
      const { Q, resize } = await import('../../engine.js');
      Q.scale = Math.min(preset.scale, window.devicePixelRatio || 1); // never render above the screen's pixels
      Q.shadow = preset.shadow;
      Q.mirror = preset.mirror;
      Q.taa = preset.taa;
      Q.trees = preset.trees;
      if (preset.tier !== undefined) Q.tier = preset.tier; // WO-069: the ladder also drives lens AO, motion blur, DoF, streaks & mirror cadence
      resize(window.innerWidth, window.innerHeight);
      try {
        localStorage.setItem('bodhgaya-quality', key);
      } catch {}
      if (tell) showToast(`Quality: ${preset.label}`, { gold: false, ms: 2000 });
    } catch {
      if (tell) showToast('Could not change quality.', { gold: false, ms: 2000 });
    }
  };
  paintQuality();
  // a saved preset applies on boot too — unless the URL explicitly overrides quality (?q=), which always wins
  try {
    if (qualityKey && QUALITY_PRESETS[qualityKey] && !new URLSearchParams(location.search).has('q'))
      applyQuality(qualityKey, false);
  } catch {}

  // ---- the touch-controls preference ----
  let touchMode = 'auto';
  try {
    touchMode = localStorage.getItem('bodhgaya-touch') || 'auto';
  } catch {}
  if (!['auto', 'on', 'off'].includes(touchMode)) touchMode = 'auto';
  const touchAllowed = () =>
    touchMode === 'on' ||
    (touchMode === 'auto' && (window.matchMedia?.('(pointer: coarse)').matches || window.innerWidth <= 768));
  const setTouchMode = (key) => {
    touchMode = key;
    paintTouchMode();
  };
  const paintTouchMode = () => {
    for (const [k, b] of Object.entries(tBtns)) b.setAttribute('aria-pressed', String(k === touchMode));
    updateTouchVisibility();
  };

  // ===== the mobile touch controls: a virtual thumbstick bottom-left, action buttons bottom-right =====
  const touchPad = el('div', 'touchPad'),
    touchKnob = el('div', 'touchKnob');
  touchPad.append(touchKnob);
  touchPad.hidden = true;
  body.append(touchPad);

  const touchBtns = el('div', 'touchBtns');
  touchBtns.hidden = true;
  const mkTouchBtn = (id, label, aria) => {
    const b = el('button', id, null, label);
    b.type = 'button';
    b.setAttribute('aria-label', aria);
    return b;
  };
  const brakeBtn = mkTouchBtn('touchBrake', 'Brake', 'Brake (hold)'),
    touchHornBtn = mkTouchBtn('touchHorn', 'Horn', 'Sound the horn'),
    sprintBtn = mkTouchBtn('touchSprint', 'Sprint', 'Sprint (hold)');
  touchBtns.append(brakeBtn, touchHornBtn, sprintBtn);
  body.append(touchBtns);

  const STICK_R = 40; // px of travel for full deflection — matches clampStick's default maxR
  let stickId = null,
    stickVec = { x: 0, y: 0 },
    brakeHeld = false,
    sprintHeld = false;

  // every send composes the FULL current input for the mode, so it stays correct whether setMobileInput
  // replaces or merges: Drive { throttle, steer }, Walk { f, r, sprinting } (WO-049's signature)
  const sendInput = () => {
    const mode = getMode();
    if (mode === 'drive') mobileInput({ throttle: brakeHeld ? -1 : -stickVec.y, steer: -stickVec.x });
    else if (mode === 'walk') mobileInput({ f: -stickVec.y, r: stickVec.x, sprinting: sprintHeld });
    else mobileInput(null);
  };
  // pointer up / cancel: reset to null once nothing is held any more, else recompose without the released control
  const releaseInput = () => {
    if (stickId === null && !brakeHeld && !sprintHeld) mobileInput(null);
    else sendInput();
  };

  const stickMove = (e) => {
    if (e.pointerId !== stickId) return;
    const rect = touchPad.getBoundingClientRect(),
      v = clampStick(
        e.clientX - (rect.left + rect.width / 2),
        e.clientY - (rect.top + rect.height / 2),
        STICK_R,
      );
    stickVec = v;
    touchKnob.style.transform = `translate(${(v.x * STICK_R).toFixed(1)}px, ${(v.y * STICK_R).toFixed(1)}px)`;
    sendInput();
  };
  touchPad.addEventListener('pointerdown', (e) => {
    if (stickId !== null) return;
    stickId = e.pointerId;
    try {
      touchPad.setPointerCapture(e.pointerId);
    } catch {}
    e.preventDefault();
    stickMove(e);
  });
  touchPad.addEventListener('pointermove', stickMove);
  const stickEnd = (e) => {
    if (e.pointerId !== stickId) return;
    stickId = null;
    stickVec = { x: 0, y: 0 };
    touchKnob.style.transform = '';
    releaseInput();
  };
  touchPad.addEventListener('pointerup', stickEnd);
  touchPad.addEventListener('pointercancel', stickEnd);

  const holdBtn = (btn, set) => {
    btn.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      set(true);
      sendInput();
    });
    const up = () => {
      set(false);
      releaseInput();
    };
    btn.addEventListener('pointerup', up);
    btn.addEventListener('pointercancel', up);
  };
  holdBtn(brakeBtn, (v) => (brakeHeld = v));
  holdBtn(sprintBtn, (v) => (sprintHeld = v));
  touchHornBtn.onclick = () => {
    horn();
    touchHornBtn.blur();
  };

  updateTouchVisibility = () => {
    const mode = getMode(),
      on = mode === 'walk' || mode === 'drive',
      show = on && touchAllowed();
    touchPad.hidden = !show;
    touchBtns.hidden = !show;
    brakeBtn.hidden = mode !== 'drive';
    touchHornBtn.hidden = mode !== 'drive';
    sprintBtn.hidden = mode !== 'walk';
    if (!show) {
      // leaving Walk/Drive (or switching the preference off) always resets the street input
      stickId = null;
      stickVec = { x: 0, y: 0 };
      brakeHeld = sprintHeld = false;
      touchKnob.style.transform = '';
      if (!on) mobileInput(null);
    }
  };
  paintTouchMode();

  // ---- Photo & Share, inside the #look bar ----
  const shareBtn = el('button', 'shareBtn', null, 'Share'),
    photoBtn = el('button', 'photoBtn', null, 'Photo');
  shareBtn.type = photoBtn.type = 'button';
  ($('look') ?? body).append(shareBtn, photoBtn);

  shareBtn.onclick = async () => {
    shareBtn.blur();
    // the focused landmark rides along in the link, read from the places row's own aria-current mark
    const id = document.querySelector('#places button[aria-current="true"]')?.dataset.id,
      url = location.href.split('#')[0] + (id ? '#' + id : '');
    let ok = false;
    try {
      await navigator.clipboard.writeText(url);
      ok = true;
    } catch {
      // clipboard API blocked (http, permissions): the old textarea route
      const ta = el('textarea');
      ta.value = url;
      ta.style.cssText = 'position:fixed;left:0;top:0;opacity:0';
      body.append(ta);
      ta.select();
      try {
        ok = document.execCommand('copy');
      } catch {}
      ta.remove();
    }
    showToast(ok ? 'Link copied' : 'Could not copy the link.', { gold: false, ms: 2000 });
  };

  photoBtn.onclick = () => {
    photoBtn.blur();
    if (!canvas?.toBlob) return showToast('Photo is not supported in this browser.', { gold: false, ms: 2400 });
    // preserveDrawingBuffer is off, so the pixels are read inside the next animation frame, before the
    // compositor clears the drawing buffer; a null blob falls back to a graceful message
    requestAnimationFrame(() =>
      canvas.toBlob((blob) => {
        if (!blob) return showToast('Photo came out empty — try again.', { gold: false, ms: 2400 });
        const a = el('a');
        a.href = URL.createObjectURL(blob);
        a.download = 'bodh-gaya-3d.png';
        body.append(a);
        a.click();
        a.remove();
        setTimeout(() => URL.revokeObjectURL(a.href), 5000);
        showToast('Photo saved · bodh-gaya-3d.png', { gold: false, ms: 2400 });
      }, 'image/png'),
    );
  };

  // ---- the auto-collapse street HUD pill + mini radar, only while walk/drive ----
  const streetPill = el('div', 'streetHud'),
    speedEl = el('span', 'hudSpeed', null, 'WALK'),
    compassEl = el('span', 'hudCompass'),
    targetEl = el('span', 'hudTarget'),
    targetTxt = el('span', 'hudTargetTxt'),
    targetArrow = el('i', 'hudArrow', null, '→'),
    hornBtn = el('button', 'hudHorn', null, 'Horn'),
    exitBtn = el('button', 'hudExit', null, 'Exit');
  streetPill.hidden = true;
  hornBtn.type = exitBtn.type = 'button';
  hornBtn.title = 'Sound the horn (Space)'; // WO-060: compact, unambiguous street controls
  exitBtn.title = 'Back to the map (Esc)';
  targetEl.append(targetTxt, targetArrow);
  streetPill.append(speedEl, compassEl, targetEl, hornBtn, exitBtn);
  body.append(streetPill);

  const radar = el('canvas', 'streetRadar');
  // WO-050: 132 x 132 CSS px (style.css sets the display size), with a retina backing store capped at 2x
  const RADAR_CSS = 132,
    RADAR_DPR = Math.min(window.devicePixelRatio || 1, 2);
  radar.width = Math.round(RADAR_CSS * RADAR_DPR);
  radar.height = Math.round(RADAR_CSS * RADAR_DPR);
  radar.hidden = true;
  radar.setAttribute('aria-hidden', 'true');
  body.append(radar);
  const rg = radar.getContext('2d');

  // ---- WO-061: the active fare's road-following route polyline on the minimap ----
  // Recomputed when a fare starts or the player deviates > 45 m from the current polyline, throttled to
  // at most once every 500 ms — never every frame. findRoadRoute() itself falls back to the direct line
  // when the streamed road graph cannot connect the ends.
  let fareRoutePts = null,
    fareRouteId = null,
    fareRouteAt = 0;
  const syncFareRoute = (act, t) => {
    if (!act || !store) {
      fareRoutePts = null;
      fareRouteId = null;
      return;
    }
    const dev = fareRoutePts ? distToRoute(fareRoutePts, t.x, t.z) : Infinity,
      due = fareRouteId !== act.route.id || !fareRoutePts || dev > 45,
      nowMs = performance.now();
    if (due && nowMs - fareRouteAt >= 500) {
      fareRouteAt = nowMs;
      fareRouteId = act.route.id;
      fareRoutePts = findRoadRoute(store, t.x, t.z, act.route.to.x, act.route.to.z);
    }
  };

  hornBtn.onclick = () => {
    horn();
    hornBtn.blur();
  };
  exitBtn.onclick = () => {
    leaveStreet();
    exitBtn.blur();
  };

  // the mode subscription: street-on lets style.css fade the dock, search and fact paragraph completely away
  const paintMode = (mode) => {
    const on = mode === 'walk' || mode === 'drive';
    body.classList.toggle('street-on', on);
    streetPill.hidden = !on;
    radar.hidden = !on;
    hornBtn.hidden = mode !== 'drive';
    if (!on) mobileInput(null); // WO-050: never leave stale touch input behind when leaving Walk/Drive
    updateTouchVisibility(); // WO-050: the touch controls follow the mode and the touch preference
  };
  modeChanges.push?.(paintMode);
  paintMode(getMode());

  // ---- the radar: heading-up, so a world bearing b sits at (b - heading) around the rim, 0 = ahead = up ----
  const RANGE = 600; // metres from the player to the radar rim; beyond it, dots clamp to the rim
  const drawRadar = (t, deg) => {
    if (!rg) return;
    const cx = 66,
      cy = 66,
      R = 52,
      Rim = 60,
      now = performance.now();
    rg.setTransform(RADAR_DPR, 0, 0, RADAR_DPR, 0, 0);
    rg.clearRect(0, 0, RADAR_CSS, RADAR_CSS);
    rg.fillStyle = 'rgba(10, 14, 20, 0.55)';
    rg.beginPath();
    rg.arc(cx, cy, Rim, 0, Math.PI * 2);
    rg.fill();

    // ---- WO-050: the heading-up world layer — river, pond, corridor and live town roads, clipped to the
    // dish. Canvas 2D rotate() turns clockwise on screen (+y down), so rotate(-deg) swings the world
    // counter-clockwise as the heading rises: at deg = 0 north (0, -1) points UP; at deg = 90 (east) east
    // (+1, 0) points UP and north (0, -1) maps to (-1, 0), the LEFT — the heading-up contract exactly.
    if (store) {
      rg.save();
      rg.beginPath();
      rg.arc(cx, cy, Rim, 0, Math.PI * 2);
      rg.clip();
      rg.translate(cx, cy);
      rg.rotate((-deg * Math.PI) / 180);
      rg.scale(R / RANGE, R / RANGE);
      rg.translate(-t.x, -t.z);
      const wm = (px) => (px * RANGE) / R; // screen px -> world metres at this zoom (for line widths)
      rg.lineCap = 'round';
      rg.lineJoin = 'round';

      // 1. the Falgu river: a warm translucent golden sandbar ribbon (#b89762, half width * 1.4) with a
      //    thin blue-grey centre channel line
      for (const line of store.river) {
        for (let i = 0; i + 1 < line.length; i++) {
          const [x0, z0, h0] = line[i],
            [x1, z1, h1] = line[i + 1];
          rg.strokeStyle = 'rgba(184, 151, 98, 0.5)';
          rg.lineWidth = ((h0 + h1) / 2) * 1.4;
          rg.beginPath();
          rg.moveTo(x0, z0);
          rg.lineTo(x1, z1);
          rg.stroke();
        }
        if (line.length > 1) {
          rg.strokeStyle = 'rgba(130, 150, 170, 0.85)';
          rg.lineWidth = wm(1.1);
          rg.beginPath();
          line.forEach(([x, z], i) => (i ? rg.lineTo(x, z) : rg.moveTo(x, z)));
          rg.stroke();
        }
      }

      // 2. the Muchalinda Sarovar pond: a cool reflective blue-slate ellipse (#3d6478)
      rg.fillStyle = 'rgba(61, 100, 120, 0.85)';
      for (const [ponX, ponZ, hw, hh] of store.ponds) {
        rg.beginPath();
        rg.ellipse(ponX, ponZ, hw, hh, 0, 0, Math.PI * 2);
        rg.fill();
      }

      // 3. the Mahabodhi East Approach Corridor: a warm sandstone accent strip (#c9a06a)
      rg.fillStyle = 'rgba(201, 160, 106, 0.9)';
      rg.fillRect(863, 225.2, 936 - 863, 240.0 - 225.2);

      // 4. the live town roads near the player: wider and bright for main roads (c <= 2), crisp and
      //    subtle for the rest (c 3..6)
      for (const s of store.getNearSegments(t.x, t.z, RANGE * 1.2)) {
        const main = s.c <= 2;
        rg.strokeStyle = main ? '#9aa6b5' : '#5f6b7a';
        rg.lineWidth = main ? Math.max(s.w, wm(1.7)) : Math.max(s.w * 0.7, wm(0.9));
        rg.beginPath();
        rg.moveTo(s.x0, s.z0);
        rg.lineTo(s.x1, s.z1);
        rg.stroke();
      }

      // 5. WO-061: the active fare's road-following route — a soft golden halo under a crisp #ffd766
      //    core, drawn in the world layer so it sits beneath the player arrow (screen space, below)
      if (fareRoutePts && fareRoutePts.length > 1) {
        rg.strokeStyle = 'rgba(255, 215, 102, 0.25)';
        rg.lineWidth = wm(6);
        rg.beginPath();
        fareRoutePts.forEach(([x, z], i) => (i ? rg.lineTo(x, z) : rg.moveTo(x, z)));
        rg.stroke();
        rg.strokeStyle = '#ffd766';
        rg.lineWidth = wm(2.6);
        rg.beginPath();
        fareRoutePts.forEach(([x, z], i) => (i ? rg.lineTo(x, z) : rg.moveTo(x, z)));
        rg.stroke();
      }
      rg.restore();
    }

    // ---- back in screen space: the rim, the turning N tick, the dots, the lotus, the player arrow ----
    rg.strokeStyle = 'rgba(255, 255, 255, 0.35)';
    rg.lineWidth = 1.5;
    rg.beginPath();
    rg.arc(cx, cy, Rim, 0, Math.PI * 2);
    rg.stroke();
    const pt = (bearing, r) => {
      const a = ((bearing - deg) * Math.PI) / 180;
      return [cx + Math.sin(a) * r, cy - Math.cos(a) * r];
    };
    // the north tick on the rim, turning as the player turns
    const [nx, ny] = pt(0, Rim);
    rg.fillStyle = '#ff4f9d';
    rg.font = '600 11px Kanit, sans-serif';
    rg.textAlign = 'center';
    rg.textBaseline = 'middle';
    rg.fillText('N', nx, ny);
    // unstamped sacred sites: gold dots, clamped to the rim when beyond range
    for (const s of spotPts) {
      if (passport.hasSpot(s.id)) continue;
      const dx = s.x - t.x,
        dz = s.z - t.z,
        d = Math.hypot(dx, dz),
        [px, py] = pt(bearingDegrees(dx, dz), d >= RANGE ? R : Math.max(3, (d / RANGE) * R));
      rg.fillStyle = '#ffd766';
      rg.beginPath();
      rg.arc(px, py, 2.6, 0, Math.PI * 2);
      rg.fill();
    }
    // the nearest uncollected lotus: a pulsing amber diamond
    const l = passport.nearestLotus(t.x, t.y, t.z);
    if (l) {
      const dx = l.x - t.x,
        dz = l.z - t.z,
        d = Math.hypot(dx, dz),
        [px, py] = pt(bearingDegrees(dx, dz), d >= RANGE ? R : Math.max(5, (d / RANGE) * R)),
        pulse = 0.5 + 0.5 * Math.sin(now / 190),
        r = 3.4 + pulse * 1.8;
      rg.save();
      rg.translate(px, py);
      rg.rotate(Math.PI / 4);
      rg.fillStyle = `rgba(255, 190, 60, ${(0.55 + 0.45 * pulse).toFixed(3)})`;
      rg.fillRect(-r, -r, r * 2, r * 2);
      rg.restore();
    }
    // the player arrow, fixed at the centre pointing up
    rg.fillStyle = '#fff';
    rg.beginPath();
    rg.moveTo(cx, cy - 8);
    rg.lineTo(cx - 5.5, cy + 6);
    rg.lineTo(cx + 5.5, cy + 6);
    rg.closePath();
    rg.fill();
  };

  // ---- the throttled street refresh: speed, compass, next target, radar ----
  const paintStreet = () => {
    const t = telemetry(),
      mode = t.mode;
    if (mode !== 'walk' && mode !== 'drive') return;
    const deg = ((t.headingDeg % 360) + 360) % 360;
    speedEl.textContent = mode === 'drive' ? `${Math.round(t.speedKmh)} km/h` : 'WALK';
    speedEl.classList.toggle('braking', !!t.braking);
    compassEl.textContent = `${compass(deg)} ${Math.round(deg)}°`;
    // WO-060: the target pill follows a three-level priority — (1) the active fare's drop-off, (2) a spot
    // the pilgrim picked with Track in the Passport drawer, (3) the nearest unstamped spot / lotus as before
    const active = getFares?.()?.getActive?.() ?? null;
    syncFareRoute(active, t); // WO-061: keep the minimap route polyline fresh (throttled inside)
    let name = '',
      dist = 0,
      bearing = 0,
      clearable = false;
    if (active) {
      name = `₹ ${active.route.toLabel}`;
      dist = active.dist;
      bearing = active.bearingDeg;
    } else if (selectedTarget) {
      const dx = selectedTarget.x - t.x,
        dz = selectedTarget.z - t.z;
      name = selectedTarget.name;
      dist = Math.hypot(dx, dz);
      bearing = bearingDegrees(dx, dz);
      clearable = true;
    } else {
      const spot = passport.nearestUnvisitedSpot(t.x, t.z),
        tgt = spot ?? passport.nearestLotus(t.x, t.y, t.z);
      if (tgt) {
        name = `${spot ? '' : '✿ '}${tgt.name}`;
        dist = tgt.dist;
        bearing = tgt.bearingDeg;
      }
    }
    if (name) {
      let text = `${name} · ${Math.round(dist)} m`;
      // WO-061: a bend within 140 m ahead on the fare route appends a crisp turn hint to the pill
      if (active && fareRoutePts) {
        const hint = nextTurnHint(fareRoutePts, t.x, t.z, deg);
        if (hint && hint.dist <= 140) {
          const arrow = hint.dir === 'left' ? '↰' : hint.dir === 'right' ? '↱' : '↑',
            label = hint.dir === 'left' ? 'Turn left' : hint.dir === 'right' ? 'Turn right' : 'Keep straight';
          text += ` · ${arrow} ${label} · ${Math.round(hint.dist)} m`;
        }
      }
      targetTxt.textContent = text;
      targetArrow.style.transform = `rotate(${bearing - deg}deg)`;
    } else {
      targetTxt.textContent = '★ All stamped — pilgrim complete!';
      targetArrow.style.transform = 'none';
    }
    // WO-060: a Passport-picked target can also be cleared straight from the pill
    targetEl.onclick = clearable
      ? () => {
          selectedTarget = null;
          showToast('Target cleared', { gold: false, ms: 1800 });
        }
      : null;
    targetEl.title = clearable ? 'Tracked target — click to clear' : '';
    drawRadar(t, deg);
  };

  // ---- WO-038: the pilgrim fare strip (tiny top-center, keeping the bottom pill ultra-clean) ----
  const fareStrip = el('div', 'fareStrip'),
    fareRoute = el('span', 'fareRoute'),
    fareState = el('span', 'fareState'), // WO-060: the subtle '(PAUSED · V)' badge while a fare is paused
    fareComfort = el('span', 'fareComfort'),
    fareRupees = el('span', 'fareRupees'),
    fareTimer = el('span', 'fareTimer'),
    farePromise = el('span', 'farePromise');
  fareStrip.hidden = true;
  fareState.hidden = true;
  fareStrip.append(fareRoute, fareState, fareComfort, fareRupees, fareTimer, farePromise);
  body.append(fareStrip);

  // ---- WO-038: the 3D→screen projected Golden Drop-Off Waypoint Pin ----
  const farePin = el('div', 'farePin');
  farePin.hidden = true;
  body.append(farePin);
  const pinV = new Vector3();

  // The fare shift instance appears only after street-mode's dynamic import lands, so the hookup is lazy:
  // the first update() that sees an instance subscribes to its events exactly once.
  let faresInst = null;
  const onFareEvent = (e) => {
    if (e.type === 'start') {
      // WO-061: a fresh fare always re-routes the minimap polyline from the new pickup
      fareRoutePts = null;
      fareRouteId = null;
    }
    if (e.type === 'complete') {
      // WO-061: the crisp payment breakdown — Paid ₹total (Base · Tip · Bonus) · stars
      const r = e.result,
        parts = [`Base ₹${r.baseFare}`];
      if (r.tip) parts.push(`Tip ₹${r.tip}`);
      if (r.bonus) parts.push(`Bonus ₹${r.bonus}`);
      showToast(`Paid ₹${r.total} (${parts.join(' · ')}) · ${r.stars}★`, { ms: 5200 });
    } else if (e.type === 'boarding')
      // WO-061: the observable pickup beat
      showToast(`Passenger boarding: ${e.fare?.route?.passenger ?? 'pilgrim'}…`, { gold: false, ms: 2600 });
    else if (e.type === 'boarded')
      showToast(`Seated! Head to ${e.fare?.route?.toLabel ?? 'the drop-off'}`, { ms: 3000 });
    else if (e.type === 'bump') showToast(`Oof! Comfort -${e.penalty}%`, { gold: false, ms: 2200 });
    else if (e.type === 'timeout') showToast('Fare expired', { gold: false, ms: 2600 });
    // WO-060: pause/resume are emitted by fares.js when the shift supports them; optional until then
    else if (e.type === 'pause') showToast('Fare paused — press V to resume', { gold: false, ms: 3000 });
    else if (e.type === 'resume') showToast('Fare resumed', { gold: false, ms: 2000 });
    if (e.type === 'complete' && drawerOpen) renderDrawer(); // WO-044: keep the Driver Stats line live
  };
  const syncFares = () => {
    const f = getFares?.() ?? null;
    if (f !== faresInst) {
      faresInst = f;
      f?.onEvent?.(onFareEvent);
    }
    return f;
  };

  // The strip text, on the slow HUD tick: comfort, base fare, the mm:ss timer and the promise badge.
  const paintFare = (f) => {
    const act = f?.getActive?.() ?? null;
    if (!act) {
      if (!fareStrip.hidden) {
        fareStrip.hidden = true;
        body.classList.remove('fare-on');
      }
      fareStrip.classList.remove('paused'); // WO-060: no fare, no paused badge
      return;
    }
    fareStrip.hidden = false;
    body.classList.add('fare-on'); // style.css steps the toast down below the strip
    // WO-060: a paused fare goes quiet — the badge says how to resume, the urgency drains out (style.css)
    const paused = !!act.paused,
      boarding = act.state === 'boarding'; // WO-061: the pickup beat shows in the strip too
    fareStrip.classList.toggle('paused', paused);
    fareState.hidden = !paused && !boarding;
    if (paused) fareState.textContent = '(PAUSED · V)';
    else if (boarding) fareState.textContent = '(BOARDING…)';
    fareRoute.textContent = act.route.title;
    fareComfort.textContent = `${act.comfort}%`;
    fareComfort.className = 'fareComfort ' + (act.comfort >= 80 ? 'good' : act.comfort >= 50 ? 'warn' : 'bad');
    fareRupees.textContent = `₹${act.route.baseFare}`;
    const s = Math.max(0, Math.ceil(act.remaining));
    fareTimer.textContent = `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
    const p = act.route.promise;
    farePromise.textContent =
      p.kind === 'slow-zone' ? `≤${p.limitKmh || 32} km/h · +₹${p.bonusRupees}` : `Easy brake · +₹${p.bonusRupees}`;
    farePromise.classList.toggle('broken', !act.promiseKept);
  };

  // The pin, every frame so it tracks the camera smoothly: project the drop-off, then cull it out of the
  // HUD safe zones — the top header/strip, the bottom pill, and the corner radar and passport button.
  const paintPin = (f) => {
    const act = f?.getActive?.() ?? null;
    if (!act || !camera) {
      if (!farePin.hidden) farePin.hidden = true;
      return;
    }
    // WO-061: during the boarding beat the drop-off pin stands down and a BOARDING label shows near the
    // pickup instead; once seated it lights up for the drop-off as before
    const boarding = act.state === 'boarding';
    pinV.set(boarding ? act.route.from.x : act.route.to.x, 2.5, boarding ? act.route.from.z : act.route.to.z).project(camera);
    if (pinV.z >= 1) {
      if (!farePin.hidden) farePin.hidden = true; // behind the camera
      return;
    }
    const W = innerWidth,
      H = innerHeight,
      x = (pinV.x * 0.5 + 0.5) * W,
      y = (0.5 - pinV.y * 0.5) * H;
    if (y < 76 || y > H - 110 || (x > W - 150 && y > H - 170) || (x < 190 && y > H - 140)) {
      if (!farePin.hidden) farePin.hidden = true;
      return;
    }
    farePin.hidden = false;
    farePin.textContent = boarding ? 'BOARDING…' : `Drop-off · ${Math.round(act.dist)} m`;
    farePin.style.transform = `translate(${Math.max(70, Math.min(W - 70, x)).toFixed(1)}px, ${y.toFixed(1)}px) translate(-50%, -100%)`;
  };

  // ---- the frame update, called from ui.js's step() every frame; throttled to ~15 Hz ----
  // The passport itself is checked by the lotuses mod (WO-034 updateLotuses: against the eye, and against the
  // player telemetry while Walk/Drive is live) — this HUD only reads the shared state and renders it.
  // WO-038: the drop-off pin projects every frame (a 15 Hz pin would visibly step while driving); the strip
  // text rides the slow tick.
  let last = 0,
    lastFrame = performance.now();
  const update = () => {
    const now = performance.now(),
      dt = Math.min(0.25, Math.max(0, (now - lastFrame) / 1000));
    lastFrame = now;
    // WO-064: the Seven Weeks marker pulses/bobs/culls every frame (not on the 15 Hz throttle)
    if (weeksMod) weeksMod.updateSevenWeeks(dt, camera?.position ?? null);
    const f = syncFares();
    paintPin(f);
    if (now - last < 66) return;
    last = now;
    paintPill();
    paintStampHint(); // WO-064: the quiet proximity hint + lastPos for the drawer's Stamp gating
    const mode = getMode();
    if (mode === 'walk' || mode === 'drive') paintStreet();
    paintFare(f);
  };

  return {
    update,
    passport,
    toggleActivities, // WO-038: the U key in ui.js toggles through here (WO-044: opening closes the drawer)
    activitiesOpen: () => menu.isOpen(),
    closePassport: closeDrawer, // WO-044: ui.js's fly() closes the Passport drawer cleanly
  };
}
