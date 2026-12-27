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
import { Vector3 } from 'three';
import { LOTUSES, bearingDegrees } from './passport.js';
import { FARE_ROUTES } from './fares.js';
import { createActivitiesMenu } from './activities.js';
import * as street from './street-mode.js';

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
  let menu = null; // WO-044: assigned in the WO-038 section below; drawer and menu are mutually exclusive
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
          li = el('li', null, got ? 'stamped' : ''),
          txt = el('div', null, 'spotTxt'),
          nm = el('b', null, null, s.name),
          go = el('button', null, 'go', 'Go');
        if (s.local) {
          const lo = el('span', null, 'local', s.local);
          lo.lang = 'hi';
          nm.append(' ', lo);
        }
        txt.append(nm, el('small', null, null, s.fact));
        go.type = 'button';
        go.setAttribute('aria-label', `Visit ${s.name}`);
        go.onclick = () => {
          closeDrawer();
          onVisit?.(s.tuple);
        };
        li.append(el('span', null, 'seal', got ? '✦' : '○'), txt, go);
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
    paintPill();
    if (drawerOpen) renderDrawer();
  });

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
    switch (a.kind) {
      case 'fare': {
        const started = getFares?.()?.start?.(a.routeId ?? null) ?? null,
          route = started?.route ?? FARE_ROUTES.find((r) => r.id === a.routeId) ?? FARE_ROUTES[0];
        if (route) {
          const dx = route.to.x - route.from.x,
            dz = route.to.z - route.from.z;
          // scene forward is (-sin yaw, -cos yaw), so facing the drop-off means yaw = atan2(-dx, -dz)
          startDriveAt?.({ x: route.from.x, z: route.from.z, yaw: Math.atan2(-dx, -dz) });
        }
        break;
      }
      case 'drive-at':
        startDriveAt?.({ x: a.x, z: a.z, yaw: a.yaw });
        break;
      case 'walk-at':
        startWalkAt?.({ x: a.x, z: a.z, yaw: a.yaw, raw: !!a.raw }); // WO-044: forward the descriptor's raw flag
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
    if (!menu.isOpen()) closeDrawer();
    menu.toggle();
    activitiesBtn.setAttribute('aria-expanded', String(menu.isOpen()));
  };
  activitiesBtn.onclick = () => {
    toggleActivities();
    activitiesBtn.blur();
  };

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
  targetEl.append(targetTxt, targetArrow);
  streetPill.append(speedEl, compassEl, targetEl, hornBtn, exitBtn);
  body.append(streetPill);

  const radar = el('canvas', 'streetRadar');
  radar.width = 110;
  radar.height = 110;
  radar.hidden = true;
  radar.setAttribute('aria-hidden', 'true');
  body.append(radar);
  const rg = radar.getContext('2d');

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
  };
  modeChanges.push?.(paintMode);
  paintMode(getMode());

  // ---- the radar: heading-up, so a world bearing b sits at (b - heading) around the rim, 0 = ahead = up ----
  const RANGE = 600; // metres from the player to the radar rim; beyond it, dots clamp to the rim
  const drawRadar = (t, deg) => {
    if (!rg) return;
    const cx = 55,
      cy = 55,
      R = 40,
      Rim = 46,
      now = performance.now();
    rg.clearRect(0, 0, 110, 110);
    rg.fillStyle = 'rgba(10, 14, 20, 0.55)';
    rg.beginPath();
    rg.arc(cx, cy, Rim, 0, Math.PI * 2);
    rg.fill();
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
    rg.font = '600 10px Kanit, sans-serif';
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
      rg.arc(px, py, 2.4, 0, Math.PI * 2);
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
        r = 3 + pulse * 1.6;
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
    rg.moveTo(cx, cy - 6.5);
    rg.lineTo(cx - 4.5, cy + 5);
    rg.lineTo(cx + 4.5, cy + 5);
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
    // next target: the nearest unstamped spot, else the nearest lotus, else the completion line
    const spot = passport.nearestUnvisitedSpot(t.x, t.z),
      tgt = spot ?? passport.nearestLotus(t.x, t.y, t.z);
    if (tgt) {
      targetTxt.textContent = `${spot ? '' : '✿ '}${tgt.name} · ${Math.round(tgt.dist)} m`;
      targetArrow.style.transform = `rotate(${tgt.bearingDeg - deg}deg)`;
    } else {
      targetTxt.textContent = '★ All stamped — pilgrim complete!';
      targetArrow.style.transform = 'none';
    }
    drawRadar(t, deg);
  };

  // ---- WO-038: the pilgrim fare strip (tiny top-center, keeping the bottom pill ultra-clean) ----
  const fareStrip = el('div', 'fareStrip'),
    fareRoute = el('span', 'fareRoute'),
    fareComfort = el('span', 'fareComfort'),
    fareRupees = el('span', 'fareRupees'),
    fareTimer = el('span', 'fareTimer'),
    farePromise = el('span', 'farePromise');
  fareStrip.hidden = true;
  fareStrip.append(fareRoute, fareComfort, fareRupees, fareTimer, farePromise);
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
    if (e.type === 'complete') {
      const r = e.result,
        parts = [];
      if (r.tip) parts.push(`tip +₹${r.tip}`);
      if (r.bonus) parts.push(`bonus +₹${r.bonus}`);
      showToast(`★ ${r.stars}★ Fare Complete! ₹${r.total}${parts.length ? ` (${parts.join(', ')})` : ''}`, {
        ms: 5200,
      });
    } else if (e.type === 'bump') showToast(`Oof! Comfort -${e.penalty}%`, { gold: false, ms: 2200 });
    else if (e.type === 'timeout') showToast('Fare expired', { gold: false, ms: 2600 });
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
      return;
    }
    fareStrip.hidden = false;
    body.classList.add('fare-on'); // style.css steps the toast down below the strip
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
    pinV.set(act.route.to.x, 2.5, act.route.to.z).project(camera);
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
    farePin.textContent = `Drop-off · ${Math.round(act.dist)} m`;
    farePin.style.transform = `translate(${Math.max(70, Math.min(W - 70, x)).toFixed(1)}px, ${y.toFixed(1)}px) translate(-50%, -100%)`;
  };

  // ---- the frame update, called from ui.js's step() every frame; throttled to ~15 Hz ----
  // The passport itself is checked by the lotuses mod (WO-034 updateLotuses: against the eye, and against the
  // player telemetry while Walk/Drive is live) — this HUD only reads the shared state and renders it.
  // WO-038: the drop-off pin projects every frame (a 15 Hz pin would visibly step while driving); the strip
  // text rides the slow tick.
  let last = 0;
  const update = () => {
    const f = syncFares();
    paintPin(f);
    const now = performance.now();
    if (now - last < 66) return;
    last = now;
    paintPill();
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
