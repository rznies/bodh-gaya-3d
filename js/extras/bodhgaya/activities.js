// WO-038 (Tier 3B Wave 2): the categorized `U` Activities catalog for Bodh Gaya — one joyful front door to
// every Tier 3 system (fares, Walk/Drive teleports, the passport, Fly views and timed temple visits), inspired
// by MIT blendi/manhattan activities.js. The catalog itself is pure data (no DOM, no three.js at load, so the
// module stays Node-safe like fares.js/passport.js); only createActivitiesMenu() touches the DOM, and only when
// the browser calls it.
//
//   ACTIVITY_GROUPS                        the category pills: ['All', 'Jobs', 'Pilgrimage', 'Rides', 'Views']
//   ACTIVITIES                             the curated activities, each a plain descriptor:
//                            { id, kind, cat, icon, title, desc, key?, ...kind-specific fields }
//                            kinds: 'fare' (routeId? -> fares.start + Drive teleport to route.from)
//                                   'fare-picker' (expand: true, routes: [...] -> nested route rows)
//                                   'passport' (open the Passport drawer)
//                                   'walk-at' / 'drive-at' ({ x, z, yaw } scene-point teleport; a walk-at may
//                                   also carry raw: true — WO-041, stand inside the Mahabodhi courtyard)
//                                   'fly-at' ({ x, y, z } -> enter Fly aimed at the point)
//                                   'visit' ({ spotId, hour?, weather? } -> set clock/sky, visit the spot)
//   createActivitiesMenu({ onRun, onClose }) -> { el, open, close, toggle, isOpen }
//                            builds the dark-glass overlay menu (search field, category pills, rows with kbd
//                            hints), owns Esc close + per-activity quick keys while open, and seals every other
//                            game key so the map/street handlers behind it never fire. onRun(activity) fires
//                            when a row is activated (the menu closes first); onClose() when it closes.
//
// WO-041 (Tier 4A Wave 2) added the Tier 4A pilgrimage activities: Walk the Seven Weeks (a walk-at right on
// the inner east walkway inside the Mahabodhi courtyard — street-mode.js startWalkAt() raises raw itself for
// any explicit point inside the temple keep-out disc, because this menu's dispatcher in game-hud.js forwards
// only { x, z, yaw }; the descriptor's raw: true documents the intent and serves direct callers), the
// Mahabodhi Corridor (Dusk) walk-at under the WO-040 archway, and the Muchalinda Naga Buddha visit of the
// lotus-pond spot.
//
// WO-064 (Sprint 2) added `weeks: true` to Walk the Seven Weeks: the game-hud.js dispatcher opens the
// guided #weeksCard journey (seven-weeks.js) alongside the walk-at teleport.
//
// WO-067 (Sprint 3) added the second curated journey: Across Bodh Gaya (by rickshaw) — a drive-at with
// `journey: true` whose game-hud.js dispatcher leg drives to the saved stop and opens the #journeyCard
// 6-stop guided drive (journeys.js RICKSHAW_STOPS, progress in localStorage 'bodhgaya.journey.v1'). Walk
// the Seven Weeks moved to the top of the Pilgrimage group so the two curated journeys sit side by side.
//
// Coordinates are Scene Points (x = east, z = -north, metres from CITY.origin), matching street-mode.js and
// fares.js — the same convention every Tier 3 module already shares.

import { FARE_ROUTES } from './fares.js';
import { LOTUSES } from './passport.js';

export const ACTIVITY_GROUPS = ['All', 'Jobs', 'Pilgrimage', 'Rides', 'Views'];

// The Mahabodhi crown lotus, straight from the shared passport catalog (a Fly target high over the spire).
const CROWN = LOTUSES.find((l) => l.id === 'lotus-mahabodhi-crown') ?? { x: 787.8, y: 51, z: 232.6 };

// The four iconic routes of the fare picker, resolved straight from FARE_ROUTES so the board never drifts.
const pickRoutes = (ids) =>
  ids.map((id) => FARE_ROUTES.find((r) => r.id === id)).filter(Boolean);

export const ACTIVITIES = [
  {
    id: 'fare-shift',
    kind: 'fare',
    cat: 'Jobs',
    icon: '₹',
    key: 'v',
    title: 'Auto-Rickshaw Pilgrim Shift',
    desc: 'Start the next fare and spawn at its pickup — smooth rides earn tips and promise bonuses.',
  },
  {
    id: 'fare-picker',
    kind: 'fare-picker',
    cat: 'Jobs',
    icon: '≡',
    expand: true,
    title: 'Pick a Specific Route',
    desc: 'Four iconic pilgrim runs straight from the fare board.',
    routes: pickRoutes(['great-to-mahabodhi', 'thai-to-sujata', 'mahabodhi-to-tergar', 'mahabodhi-to-falgu']),
  },
  {
    id: 'passport',
    kind: 'passport',
    cat: 'Pilgrimage',
    icon: '✦',
    title: 'Pilgrim Passport',
    desc: 'Open the passport drawer — sacred-site stamps, Golden Lotuses and progress.',
  },
  {
    id: 'walk-seven-weeks',
    kind: 'walk-at',
    cat: 'Pilgrimage',
    icon: '☸',
    title: 'Walk the Seven Weeks',
    desc: 'The guided Seven Sacred Weeks journey on foot — bilingual EN/HI UNESCO 1056 stops with Prev / Stamp Stop / Next / Go.',
    x: 830,
    z: 232.6,
    yaw: Math.PI / 2, // face west, straight at the Mahabodhi spire
    raw: true, // WO-041: stand inside the courtyard keep-out disc on purpose (street-mode.js startWalkAt)
    weeks: true, // WO-064: also opens the #weeksCard guided journey (game-hud.js dispatcher)
  },
  {
    id: 'rickshaw-journey',
    kind: 'drive-at',
    cat: 'Pilgrimage',
    icon: '➜',
    title: 'Across Bodh Gaya (by rickshaw)',
    desc: 'The guided 6-stop rickshaw journey — East Gate, Muchalinda, Royal Thai, Great Buddha, Tergar and Sujata Stupa — with bilingual notes, narration and saved progress.',
    journey: true, // WO-067: the game-hud.js dispatcher drives to the saved stop and opens the #journeyCard
    x: 946,
    z: 232.6,
    yaw: Math.PI / 2, // stop 1: the Mahabodhi East Gate, facing west to the temple
    hour: 17.3,
    weather: 'haze',
  },
  {
    id: 'walk-east-gate',
    kind: 'walk-at',
    cat: 'Pilgrimage',
    icon: '✿',
    key: 'g',
    title: 'Walk the East Gate',
    desc: 'Spawn on foot at the Mahabodhi East Gate, under the festoon-lit approach corridor, facing the grand stairs.',
    x: 868,
    z: 232.6,
    yaw: Math.PI / 2, // face west, straight at the East Gate
  },
  {
    id: 'muchalinda-naga-buddha',
    kind: 'visit',
    cat: 'Pilgrimage',
    icon: '≈',
    title: 'Muchalinda Naga Buddha',
    desc: 'Visit the Muchalinda Lotus Pond, where the serpent king Muchalinda sheltered the Buddha through the sixth week.',
    spotId: 'lotus-pond',
  },
  {
    id: 'falgu-cruise',
    kind: 'drive-at',
    cat: 'Rides',
    icon: '➜',
    title: 'Falgu Sandbar Cruise',
    desc: 'Spawn the auto-rickshaw out on the wide golden Falgu sandbar, pointed north along the river.',
    x: 1440,
    z: 195,
    yaw: 0,
  },
  {
    id: 'mahabodhi-corridor-dusk',
    kind: 'walk-at',
    cat: 'Views',
    icon: '✧',
    title: 'Mahabodhi Corridor (Dusk)',
    desc: 'Set the clock to 19:18 haze and spawn on foot under the outer corridor archway, facing west down the lantern-lit marigold and chai-stall corridor toward the illuminated Mahabodhi Gate.',
    x: 924,
    z: 232.6,
    yaw: Math.PI / 2, // face west, straight down the corridor toward the Mahabodhi Gate
    hour: 19.3, // WO-060: the dusk in the name is real — the clock and sky come along
    weather: 'haze',
  },
  {
    id: 'lotus-roof-hunt',
    kind: 'fly-at',
    cat: 'Views',
    icon: '★',
    key: 'f',
    title: 'Golden Lotus Roof Hunt',
    desc: 'Take the flyer high over the Mahabodhi crown lotus and hunt it from the air.',
    x: CROWN.x,
    y: CROWN.y,
    z: CROWN.z,
  },
  {
    id: 'dawn-tour',
    kind: 'visit',
    cat: 'Views',
    icon: '☀',
    title: 'Dawn Mahabodhi Tour',
    desc: 'Set the clock to 06:12 clear skies and visit the Mahabodhi Temple.',
    spotId: 'mahabodhi',
    hour: 6.2,
    weather: 'clear',
  },
  {
    id: 'evening-glow',
    kind: 'visit',
    cat: 'Views',
    icon: '☾',
    title: 'Evening Temple Glow',
    desc: 'Set the clock to 19:12 haze and watch the Mahabodhi Temple glow.',
    spotId: 'mahabodhi',
    hour: 19.2,
    weather: 'haze',
  },
];

// ---- the menu (browser only: everything below runs inside createActivitiesMenu) ----

export function createActivitiesMenu({ onRun = null, onClose = null } = {}) {
  const el = (tag, id, cls, text) => {
    const n = document.createElement(tag);
    if (id) n.id = id;
    if (cls) n.className = cls;
    if (text != null) n.textContent = text;
    return n;
  };

  const root = el('div', 'activitiesMenu');
  root.hidden = true;
  root.setAttribute('role', 'dialog');
  root.setAttribute('aria-label', 'Activities');

  const panel = el('div', 'actPanel'),
    head = el('div', 'actHead'),
    title = el('h2', 'actTitle', null, 'Activities'),
    closeBtn = el('button', 'actClose', null, '×'),
    search = el('input', 'actSearch'),
    pills = el('div', 'actPills'),
    list = el('div', 'actList');
  closeBtn.type = 'button';
  closeBtn.setAttribute('aria-label', 'Close the activities menu');
  search.type = 'search';
  search.placeholder = 'Search activities…';
  search.setAttribute('aria-label', 'Search activities');
  head.append(title, closeBtn);
  panel.append(head, search, pills, list);
  root.append(panel);
  document.body.append(root);

  let open = false,
    cat = 'All',
    query = '';
  const expanded = new Set();

  // ---- category pills ----
  const paintPills = () => {
    pills.replaceChildren(
      ...ACTIVITY_GROUPS.map((g) => {
        const b = el('button', null, 'actPill' + (g === cat ? ' on' : ''), g);
        b.type = 'button';
        b.setAttribute('aria-pressed', String(g === cat));
        b.onclick = () => {
          cat = g;
          paintPills();
          render();
        };
        return b;
      }),
    );
  };

  // ---- the rows: one button per activity, nested route rows under an expanded picker ----
  const row = (a, cls = '') => {
    const b = el('button', null, 'actRow' + (cls ? ' ' + cls : ''));
    b.type = 'button';
    b.dataset.id = a.id;
    const txt = el('span', 'actTxt');
    txt.append(el('b', null, null, a.title), el('small', null, null, a.desc));
    b.append(el('span', 'actIcon', null, a.icon), txt);
    if (a.key) b.append(el('kbd', 'actKbd', null, a.key.toUpperCase()));
    if (a.cat) b.append(el('span', 'actCat', null, a.cat));
    b.onclick = () => activate(a);
    return b;
  };

  const routeRow = (r) => {
    const b = row(
      {
        id: 'fare-' + r.id,
        kind: 'fare',
        routeId: r.id,
        icon: '₹',
        title: r.title,
        desc: `${r.passenger} · ₹${r.baseFare} · ${Math.round(r.timeLimit / 60)} min · ${r.promise.label}`,
      },
      'actRoute',
    );
    return b;
  };

  const render = () => {
    const q = query.trim().toLowerCase(),
      shown = ACTIVITIES.filter(
        (a) =>
          (cat === 'All' || a.cat === cat) &&
          (!q || (a.title + ' ' + a.desc + ' ' + a.cat).toLowerCase().includes(q)),
      );
    const rows = [];
    for (const a of shown) {
      rows.push(row(a));
      if (a.expand && expanded.has(a.id)) for (const r of a.routes || []) rows.push(routeRow(r));
    }
    if (!rows.length) rows.push(el('p', 'actEmpty', null, 'No activities match.'));
    list.replaceChildren(...rows);
  };

  // ---- open / close / run ----
  const activate = (a) => {
    if (a.expand) {
      // the fare picker expands in place instead of running and closing
      if (expanded.has(a.id)) expanded.delete(a.id);
      else expanded.add(a.id);
      render();
      return;
    }
    closeMenu();
    onRun?.(a);
  };

  const openMenu = () => {
    if (open) return;
    open = true;
    query = '';
    search.value = '';
    render();
    root.hidden = false;
    requestAnimationFrame(() => {
      root.classList.add('in');
      // deferred to the next frame: the opening 'U' keypress must finish dispatching first,
      // otherwise its 'u' character leaks into #actSearch; keys typed here must never reach
      // the map/street handlers behind the menu
      if (open) search.focus();
    });
  };

  const closeMenu = () => {
    if (!open) return;
    open = false;
    root.classList.remove('in');
    search.blur();
    setTimeout(() => {
      if (!open) root.hidden = true;
    }, 220);
    onClose?.();
  };

  const toggle = () => (open ? closeMenu() : openMenu());

  closeBtn.onclick = () => closeMenu();
  root.addEventListener('pointerdown', (e) => {
    if (e.target === root) closeMenu(); // a click on the dim backdrop closes
  });
  search.addEventListener('input', () => {
    query = search.value;
    render();
  });

  // ---- keyboard, capture phase: Esc closes (without also exiting street mode), quick keys run their
  // activity, and every other game key is sealed inside the menu while it is open. 'u' is left to bubble
  // up to ui.js, which toggles the menu shut; Tab/Enter keep their native focus/activation behaviour. ----
  const onKey = (e) => {
    if (!open) return;
    if (e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      closeMenu();
      return;
    }
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    if (/INPUT|TEXTAREA|SELECT/.test(e.target.tagName)) return; // the search field keeps its own keys
    const k = e.key.toLowerCase();
    if (k === 'tab' || k === 'enter' || k === 'u') return;
    const act = ACTIVITIES.find((a) => a.key === k && !a.expand);
    if (act && !e.repeat) {
      e.preventDefault();
      e.stopPropagation();
      activate(act);
      return;
    }
    e.stopPropagation(); // every other key stays inside the menu
  };
  document.addEventListener('keydown', onKey, true);

  paintPills();
  render();

  return { el: root, open: openMenu, close: closeMenu, toggle, isOpen: () => open };
}
