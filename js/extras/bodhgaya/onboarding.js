// WO-062 (Sprint 1 Wave 2, parent #58): the first-minute East Gate onboarding and the sacred-zone etiquette.
// Self-contained UI module — it builds its own DOM (zero framework deps, index.html untouched) and reads the
// street APIs through the same registry-then-module pattern as game-hud.js, so street-mode.js, fares.js and
// game-hud.js need zero changes (WO-061 owns those files in parallel).
//
// js/ui.js loads this module with a dynamic import only when CITY.extras === 'bodhgaya', so every other city
// stays 100% untouched. The static imports below (street-mode.js, fares.js) are pure at load — no Rapier, no
// three, no DOM at import time — and for Bodh Gaya they are already in the module graph via page.js.
//
//   shouldOnboard(facts)                     the WO-062 gate, pure apart from the try/catch localStorage read:
//                                            extras === 'bodhgaya', no deep-link (hasAt/hasHour/hash), not
//                                            calm / headless-clean, and localStorage 'bodhgaya-onboarded' !== '1'
//   createWelcome({ mods, facts, onDismiss }) -> controller | null
//                                            the dark-glass 3-choice welcome card (#onboardCard). Returns null
//                                            when shouldOnboard() fails. Controller: { show, hide, visible }.
//                                            While visible it adds body.onboarding (style.css gently hides
//                                            #dock/#places/#find and the HUD pills) and swallows the game keys
//                                            so the opening frame stays serene; Esc dismisses as Free Explore.
//   createSacredEtiquette({ mods }) -> { tick }
//                                            the Drive-mode quiet-zone notices (#quietNotice), ticked every
//                                            frame from ui.js's step(): approaching the Mahabodhi courtyard
//                                            perimeter (< 80 m of the temple) or honking near the temple
//                                            (< 95 m) / Muchalinda pond (< 55 m) shows a polite, non-blocking
//                                            toast, rate-limited to one every 12 s. Reads street.getTelemetry()
//                                            only — zero changes needed to street-mode.js.
//
// All positions are Scene Points (GLOSSARY.md): x = east, z = -north, metres from CITY.origin — the same
// space street-mode's telemetry reports in, so no coordinate flip anywhere in this module.
import * as streetModule from './street-mode.js';
import { FARE_ROUTES } from './fares.js';

// the localStorage flag: '1' means the visitor has already chosen a way in (private mode throws on both
// read and write — every access is wrapped, and a failed read fails closed so the card never nag-loops)
export const ONBOARD_KEY = 'bodhgaya-onboarded';

const hadOnboarded = () => {
  try {
    return localStorage.getItem(ONBOARD_KEY) === '1';
  } catch {
    return true; // no storage, no memory: treat as onboarded rather than re-asking every cold load
  }
};

const markOnboarded = () => {
  try {
    localStorage.setItem(ONBOARD_KEY, '1');
  } catch {}
};

// The WO-062 gate. ui.js mirrors the synchronously-available parts as a boot fast-path (the opening camera
// must be framed before the first cell streams, while this module loads async) — this is the canonical check,
// re-run inside createWelcome() so the card can never appear when the gate says no.
export function shouldOnboard({ extras = null, hasAt = false, hasHour = false, hash = '', calm = false, clean = false } = {}) {
  if (extras !== 'bodhgaya') return false;
  if (hasAt || hasHour || hash) return false; // deep-links (?at= / ?hour= / #hash) never trigger onboarding
  if (calm || clean) return false; // reduced-motion and headless screenshot modes stay untouched
  return !hadOnboarded();
}

// The street API: prefer what the mods registry exposes, fall back to the module directly (game-hud.js pattern).
// mods.streetMode currently registers enter*/leave/getMode/getTelemetry/triggerHorn only, so startWalkAt,
// startDriveAt and getFares resolve to the module exports.
const streetApi = (mods) => {
  const sm = mods?.streetMode ?? {};
  return {
    getMode: sm.getMode ?? streetModule.getMode,
    getTelemetry: sm.getTelemetry ?? streetModule.getTelemetry,
    getFares: sm.getFares ?? streetModule.getFares,
    startWalkAt: sm.startWalkAt ?? streetModule.startWalkAt,
    startDriveAt: sm.startDriveAt ?? streetModule.startDriveAt,
    enterWalk: sm.enterWalk ?? streetModule.enterWalk,
    enterDrive: sm.enterDrive ?? streetModule.enterDrive,
  };
};

const el = (tag, id, cls, text) => {
  const n = document.createElement(tag);
  if (id) n.id = id;
  if (cls) n.className = cls;
  if (text != null) n.textContent = text;
  return n;
};

// ---- the first-minute welcome card ----
// The three ways in, per the WO: Walk right at the East Gate archway, Drive the flagship great-to-mahabodhi
// fare from the Great Buddha, or Free Explore (the plain map with all its chrome). Every choice — and Esc —
// persists 'bodhgaya-onboarded' = '1', so returning visitors go straight to normal mode.
export function createWelcome({ mods = null, facts = {}, onDismiss = null } = {}) {
  if (!shouldOnboard(facts)) return null;
  const street = streetApi(mods);

  const card = el('div', 'onboardCard');
  card.setAttribute('role', 'dialog');
  card.setAttribute('aria-label', 'Welcome to Mahabodhi');
  card.hidden = true;
  const eyebrow = el('p', 'onboardEyebrow', null, 'बोध गया · BODH GAYA'),
    title = el('h2', 'onboardTitle', null, 'Welcome to Mahabodhi'),
    sub = el('p', 'onboardSub', null, 'Walk the Seven Sacred Weeks, drive a pilgrim fare, or explore the whole town.'),
    actions = el('div', 'onboardActions');
  const button = (label, cls, choice) => {
    const b = el('button', null, cls, label);
    b.type = 'button';
    b.onclick = () => choose(choice);
    return b;
  };
  const walkB = button('Explore the Sacred Precinct', 'primary', 'walk'),
    fareB = button('Drive a Pilgrim Fare', null, 'fare'),
    freeB = button('Free Explore', 'ghost', 'free');
  actions.append(walkB, fareB, freeB);
  card.append(eyebrow, title, sub, actions);
  document.body.append(card);

  let visible = false;

  // While the card is up it owns the keyboard: Esc dismisses as Free Explore, Tab still walks the buttons,
  // browser shortcuts (ctrl/meta/alt) always pass, and every other game key is swallowed so no flyover,
  // street mode or HUD drawer can start behind the card. Keys aimed at the card's own buttons pass through
  // so Enter/Space activate them normally. Capture phase + stopPropagation keeps ui.js's window handler out.
  const onKey = (e) => {
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    if (e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      choose('free');
      return;
    }
    if (e.key === 'Tab') return;
    if (e.key.length === 1 && !e.target?.closest?.('#onboardCard')) {
      e.preventDefault();
      e.stopPropagation();
    }
  };

  function choose(choice) {
    if (!visible) return;
    visible = false;
    markOnboarded();
    card.hidden = true;
    document.body.classList.remove('onboarding');
    removeEventListener('keydown', onKey, true);
    document.activeElement?.blur?.();
    if (choice === 'walk') {
      // right at the East Gate archway, facing west down the corridor toward the temple
      if (street.startWalkAt) street.startWalkAt({ x: 924, z: 232.6, yaw: Math.PI / 2 });
      else street.enterWalk?.();
    } else if (choice === 'fare') {
      // the flagship fare first (a fresh start clears any pause), then the rickshaw at its pickup — the
      // Great Buddha East Approach — facing the Mahabodhi East Gate drop-off. The second start() argument
      // is WO-061's withBoarding option (parallel work order); plain start(routeId) ignores extra
      // arguments, so this call is safe against either version of fares.js.
      street.getFares?.()?.start?.('great-to-mahabodhi', { withBoarding: true });
      const route = FARE_ROUTES.find((r) => r.id === 'great-to-mahabodhi');
      if (route && street.startDriveAt) {
        const dx = route.to.x - route.from.x,
          dz = route.to.z - route.from.z;
        // scene forward is (-sin yaw, -cos yaw), so facing the drop-off means yaw = atan2(-dx, -dz)
        street.startDriveAt({ x: route.from.x, z: route.from.z, yaw: Math.atan2(-dx, -dz) });
      } else street.enterDrive?.();
    }
    // 'free' needs no mode: dismissing reveals the full map chrome where the camera already stands
    onDismiss?.(choice);
  }

  const show = () => {
    if (visible) return;
    visible = true;
    card.hidden = false;
    document.body.classList.add('onboarding');
    addEventListener('keydown', onKey, true);
    walkB.focus({ preventScroll: true }); // keyboard users land on the primary action
  };
  const hide = () => {
    if (visible) choose('free');
  };

  return { show, hide, visible: () => visible };
}

// ---- the sacred-zone etiquette (Drive mode only, every session) ----
// Two polite triggers, both read off street.getTelemetry() so street-mode.js stays untouched:
//   1. approaching the Mahabodhi sacred courtyard perimeter — within 80 m of the temple (787.8, 232.6),
//      i.e. right at the East Gate ramp/mouth — suggests continuing on foot (G);
//   2. a horn press (Space/H/B, the HUD button or the touch button — telemetry.horn covers them all) near
//      the quiet zone: < 95 m of the temple or < 55 m of the Muchalinda pond (786.5, 370.9).
// Both are edge-triggered (zone entry / horn rising edge) and share one 12 s rate limit so the notice can
// never spam. The toast itself is non-blocking: pointer-events none, self-fading after 4.5 s.
export function createSacredEtiquette({ mods = null } = {}) {
  const street = streetApi(mods),
    TEMPLE = { x: 787.8, z: 232.6 },
    POND = { x: 786.5, z: 370.9 },
    GATE_M = 80,
    TEMPLE_M = 95,
    POND_M = 55,
    COOLDOWN_MS = 12000,
    SHOW_MS = 4500;
  let notice = null,
    hideAt = 0,
    lastShown = -Infinity,
    wasNear = false,
    wasHorn = false;

  const show = (text, now) => {
    if (!notice) {
      notice = el('div', 'quietNotice');
      notice.setAttribute('role', 'status');
      document.body.append(notice);
    }
    notice.textContent = text;
    notice.classList.add('on');
    lastShown = now;
    hideAt = now + SHOW_MS;
  };

  const tick = () => {
    const now = performance.now();
    if (notice && hideAt && now > hideAt) {
      notice.classList.remove('on');
      hideAt = 0;
    }
    if (street.getMode?.() !== 'drive') {
      wasNear = wasHorn = false;
      return;
    }
    const t = street.getTelemetry?.();
    if (!t || !Number.isFinite(t.x) || !Number.isFinite(t.z)) return;
    const dTemple = Math.hypot(t.x - TEMPLE.x, t.z - TEMPLE.z),
      near = dTemple < GATE_M;
    if (near && !wasNear && now - lastShown >= COOLDOWN_MS)
      show('Quiet Sacred Zone ahead — press G to enter Mahabodhi on foot.', now);
    wasNear = near;
    const horn = !!t.horn;
    if (horn && !wasHorn && now - lastShown >= COOLDOWN_MS) {
      const dPond = Math.hypot(t.x - POND.x, t.z - POND.z);
      if (dTemple < TEMPLE_M || dPond < POND_M) show('Please keep horns quiet near the sacred precinct.', now);
    }
    wasHorn = horn;
  };

  return { tick };
}
