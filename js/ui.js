// Page controls: flying, landmarks, search, clock, weather, tour, name labels, and when all of it should get out of the way.
import { Vector3 } from 'three';
import * as E from './engine.js';
import { mods } from './mods.js';
import { Stick } from './controls.js';
import { CITY } from './city.js';
import { START, DUSK, localTime } from './place.js';
import { SPOTS, MORE, PASSING, TOUR, places } from './spots.js';
const $ = (i) => document.getElementById(i),
  R = Math.PI / 180,
  calm = matchMedia('(prefers-reduced-motion: reduce)').matches,
  coarse = matchMedia('(pointer: coarse)').matches,
  body = document.body.classList;
export function ui(C, opts = {}) {
  const { bird, weather, lens, sound } = mods;
  // WO-069: prefers-reduced-motion always wins over the speed-gated drive motion blur (the Settings
  // drawer's Motion blur checkbox respects it too); the default 'clean' preset selection is untouched
  if (calm) lens?.setMotionBlurEnabled?.(false);
  // Bodh Gaya's Walk/Drive street modes (js/extras/bodhgaya/street-mode.js), when this city's extras register them
  const street = mods.streetMode,
    streetOn = () => !!street?.getMode && street.getMode() !== 'off';
  const view = (s) => ({
    x: s[3],
    z: -s[4],
    y: s[5],
    d: s[6] * (innerWidth < innerHeight ? 1.35 : 1),
    yaw: s[7] * R,
    pit: s[8] * R,
  });
  let cur = null,
    hourAnim = null,
    run = false,
    names = true,
    own = false, // the visitor has set the clock, so landmarks leave it alone
    ownSky = false, // and the same for the weather
    hashSpot = null, // WO-060: the landmark tuple currently riding in the URL hash, if any
    urlTimer = 0, // WO-060: the pending syncUrl write, if any
    urlReady = false, // WO-060: whether boot (and its cold deep-link parsing) has finished
    // WO-062: the sync fast-path of the onboarding gate — the opening camera must be framed before the
    // first cell streams, while onboarding.js itself loads async (the game-hud pattern). The canonical
    // gate is onboarding.js#shouldOnboard; this mirrors it so the boot decision never waits on a fetch.
    // The storage key is onboarding.js's ONBOARD_KEY ('bodhgaya-onboarded').
    firstMinute =
      CITY.extras === 'bodhgaya' &&
      !opts.hasAt &&
      !opts.hasHour &&
      !location.hash &&
      !calm &&
      !body.contains('clean') &&
      (() => {
        try {
          return localStorage.getItem('bodhgaya-onboarded') !== '1';
        } catch {
          return false;
        }
      })();

  // ---- clock ----
  const fmt = (h) => {
    h = ((h % 24) + 24) % 24;
    const m = Math.round(h * 60) % 1440;
    return String((m / 60) | 0).padStart(2, '0') + ':' + String(m % 60).padStart(2, '0');
  };
  const hour = (h) => {
    h = ((h % 24) + 24) % 24;
    E.setHour(h);
    $('hm').textContent = fmt(h);
    $('time').value = h;
    $('time').setAttribute('aria-valuetext', fmt(h));
    syncUrl(); // WO-060: the address bar follows the clock
  };
  const toHour = (h, sec) => {
    if (calm || !sec) return hour(h);
    const a = E.hour;
    let d = h - a;
    if (d > 12) d -= 24;
    if (d < -12) d += 24;
    hourAnim = Math.abs(d) < 0.02 ? null : { a, d, t: 0, T: sec };
  };
  $('time').addEventListener('input', (e) => {
    own = true;
    hourAnim = null;
    if (run) toggleRun();
    hour(Math.min(23.99, +e.target.value));
  });
  $('now').onclick = () => {
    own = true;
    if (run) toggleRun();
    toHour(localTime(), 2);
  };
  const toggleRun = () => {
    run = !run;
    $('run').setAttribute('aria-pressed', String(run));
    $('run').textContent = run ? 'Pause the day' : 'Run the day';
  };
  $('run').onclick = () => {
    own = true;
    hourAnim = null;
    toggleRun();
  };

  // ---- weather, one word each ----
  const skies = [...$('sky').children];
  const sky = (kind, sec) => {
    weather.set(kind, calm ? 0 : sec);
    for (const b of skies) {
      const on = b.dataset.k === kind;
      b.setAttribute('aria-checked', String(on));
      b.tabIndex = on ? 0 : -1;
    }
    syncUrl(); // WO-060: and the sky
  };
  for (const b of skies)
    b.onclick = () => {
      ownSky = true;
      sky(b.dataset.k, 7);
    };
  $('sky').addEventListener('keydown', (e) => {
    const d = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key];
    if (!d) return;
    e.preventDefault();
    e.stopPropagation();
    const b = skies[(skies.indexOf(document.activeElement) + d + skies.length) % skies.length];
    b.focus();
    b.click();
  });

  // ---- WO-060: live URL state — the address bar reflects the clock, the sky and the hashed landmark ----
  // A trailing throttle (~800 ms): a single change lands shortly after it happens, while a continuously
  // running clock still syncs at most every 800 ms instead of starving a pure debounce. Boot is excluded
  // (urlReady) so cold deep-links (?at=, ?hour=, #hash) parse untouched, and calm / headless-clean modes
  // never write. Only hour, w and the hash are touched; every other param (?at=, ?q=, ?film=) survives.
  const syncUrl = () => {
    if (!urlReady || calm || body.contains('clean') || urlTimer) return;
    urlTimer = setTimeout(() => {
      urlTimer = 0;
      if (!urlReady || calm || body.contains('clean')) return;
      try {
        const u = new URL(location.href);
        u.searchParams.set('hour', E.hour.toFixed(1));
        const w = weather?.current;
        if (w && w !== 'clear') u.searchParams.set('w', w);
        else u.searchParams.delete('w');
        u.hash = hashSpot ? '#' + hashSpot[0] : '';
        history.replaceState(null, '', u);
      } catch {}
    }, 800);
  };
  // where the visitor actually is, in scene metres: the street body in Walk/Drive, the bird in flight,
  // the map camera target otherwise (all expose plain { x, z })
  const eyeXZ = () => {
    if (streetLevel()) {
      const t = street.getTelemetry?.();
      if (t && Number.isFinite(t.x)) return t;
    }
    if (bird.flying?.()) return bird.state.p;
    return C.t;
  };

  // ---- film look, sound, names, nothing at all ----
  // WO-060: sharp 'clean' is the default look; the film grading is opt-in — the #film button anytime,
  // or an explicit ?film=1 (or ?lens=film) deep-link, which always wins over the default
  let film =
    new URLSearchParams(location.search).get('film') === '1' ||
    new URLSearchParams(location.search).get('lens') === 'film';
  if (lens?.preset) {
    lens.preset(film ? 'film' : 'clean');
    $('film').onclick = () => {
      film = !film;
      lens.preset(film ? 'film' : 'clean');
      $('film').setAttribute('aria-pressed', String(film));
    };
  } else $('film').hidden = true;
  $('film').setAttribute('aria-pressed', String(film));
  if (sound?.toggle)
    $('snd').onclick = async () => {
      $('snd').setAttribute('aria-pressed', String(!sound.playing)); // it takes a moment to build; answer at once
      const on = await sound.toggle();
      $('snd').setAttribute('aria-pressed', String(on));
      if (on === false && sound.failed) hint('This browser would not start the sound.', 5);
    };
  else $('snd').hidden = true;
  // names of places: on over the map, off in flight and at street level (WO-060: floating city-map names
  // must not cut through the Mahabodhi courtyard or clutter Walk/Drive), each remembering the last choice
  let named = false;
  const streetLevel = () => {
    const m = street?.getMode?.();
    return m === 'walk' || m === 'drive';
  };
  const tags = () => {
    const on = !streetLevel() && (bird.flying?.() ? named : names);
    $('lab').setAttribute('aria-pressed', String(on));
    $('names').hidden = !on;
    return on;
  };
  $('lab').onclick = () => {
    if (bird.flying?.()) named = !named;
    else names = !names;
    tags();
  };
  let bare = false;
  const strip = (on = !bare) => {
    bare = on;
    if (on) document.activeElement?.blur?.();
    body.toggle('bare', on);
    if (on) hint(coarse ? 'Tap to bring the controls back.' : 'Press H to bring the controls back.', 2.6);
    else hint('');
    wake();
  };
  $('hide').onclick = () => strip(true);

  // ---- what the header says ----
  const say = (n, t, f) => {
    $('whereName').textContent = n;
    $('whereTh').textContent = t || '';
    $('fact').textContent = f || '';
    body.toggle('home', n === CITY.name); // the title need not say it twice
  };
  const mark = (s) => {
    cur = s;
    document
      .querySelectorAll('#places button')
      .forEach((b) => b.setAttribute('aria-current', String(!!s && b.dataset.id === s[0])));
  };
  let hintEnd = 0;
  const hint = (text, sec = 0) => {
    if (text) $('hint').textContent = text;
    $('hint').classList.toggle('gone', !text);
    hintEnd = sec ? performance.now() + sec * 1000 : 0;
  };

  // ---- landmarks ----
  const ground = () => {
    if (bird.flying?.()) bird.leave();
    if (streetOn()) street.leave();
  };
  const visit = (s, sec, withHour) => {
    ground();
    mark(s);
    say(s[1], s[2], s[10]);
    // WO-060: the visited landmark rides in the URL hash (syncUrl clears it once the visitor moves on)
    hashSpot = s;
    try {
      history.replaceState(null, '', '#' + s[0]);
    } catch {}
    const b = document.querySelector(`#places [data-id="${s[0]}"]`);
    b?.scrollIntoView({ block: 'nearest', inline: 'center', behavior: calm ? 'auto' : 'smooth' });
    if (withHour || !own) toHour(s[9], calm ? 0 : sec || 3);
    if (!ownSky) sky(s[12] || 'clear', sec || 4);
    if (calm) {
      C.set(view(s));
      return {};
    }
    return C.go(view(s), sec);
  };
  $('places').append(
    ...SPOTS.map((s) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.dataset.id = s[0];
      b.textContent = s[1];
      b.onclick = () => {
        endTour();
        visit(s); // WO-060: visit() itself sets the #hash now
      };
      return b;
    }),
  );

  // ---- tour ----
  // WO-060: while the tour runs, a compact Prev / progress / Next / Stop bar replaces #tour, and the dock
  // never fades into the idle rest (body.touring in style.css) — the DOM is injected here, index.html untouched
  let touring = false,
    tourIdx = 0;
  const tourBar = document.createElement('span');
  tourBar.id = 'tourBar';
  tourBar.hidden = true;
  const tourBtn = (label, aria) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.textContent = label;
    b.setAttribute('aria-label', aria);
    return b;
  };
  const tourPrev = tourBtn('◀', 'Previous tour stop'),
    tourBadge = document.createElement('span'),
    tourNext = tourBtn('▶', 'Next tour stop'),
    tourStop = tourBtn('Stop', 'Stop the tour');
  tourBadge.id = 'tourBadge';
  tourBar.append(tourPrev, tourBadge, tourNext, tourStop);
  $('tour').after(tourBar);
  const paintTour = () => {
    body.toggle('touring', touring);
    $('tour').hidden = touring || !TOUR.length;
    tourBar.hidden = !touring;
    $('tour').textContent = touring ? 'Stop the tour' : 'Take the tour';
    tourBadge.textContent = TOUR.length ? `${(tourIdx % TOUR.length) + 1} / ${TOUR.length}` : '';
  };
  const endTour = () => {
    if (!touring) return;
    touring = false;
    C.tour = null;
    paintTour();
  };
  C.onTour = () => {
    touring = false;
    paintTour();
  };
  const stopTour = () => {
    C.stop();
    endTour();
  };
  const leg = (i) => {
    const n = TOUR.length,
      j = ((i % n) + n) % n; // Prev from the first stop wraps round to the last
    tourIdx = j;
    const s = SPOTS.find((q) => q[0] === TOUR[j]),
      f = visit(s, j ? 6.5 : 4, true);
    paintTour(); // the progress badge follows the leg
    const dwell = () => {
      let t = 0;
      C.tour = (dt) => {
        t += dt;
        if (!calm) {
          C.g.yaw += dt * 0.05;
          C.set(C.g);
        }
        if (t > (calm ? 6 : 9)) leg(j + 1);
      };
    };
    if (calm) dwell();
    else f.end = (ok) => (ok ? dwell() : C.onTour());
  };
  tourPrev.onclick = () => {
    if (touring) leg(tourIdx - 1);
    tourPrev.blur();
  };
  tourNext.onclick = () => {
    if (touring) leg(tourIdx + 1);
    tourNext.blur();
  };
  tourStop.onclick = () => {
    stopTour();
    tourStop.blur();
  };
  $('tour').hidden = !TOUR.length;
  $('tour').onclick = () => {
    if (touring) {
      stopTour();
      return;
    }
    ground();
    touring = true;
    tourIdx = 0;
    run && toggleRun();
    paintTour();
    hint('');
    leg(0);
  };

  // ---- street modes (Bodh Gaya only): Walk and Drive on the Rapier carpet, beside the fly button ----
  const streetGo = (which) => {
    if (!street?.enterWalk) return;
    if (street.getMode() === which) return street.leave(); // the active mode's button or key exits again
    if (bird.flying?.()) bird.leave(); // the bird yields the camera first
    endTour();
    $('q')?.blur(); // WASD must walk, not keep typing into the search box
    hint('');
    which === 'walk' ? street.enterWalk() : street.enterDrive();
  };
  if (street?.enterWalk) {
    const button = (label, which) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.textContent = label;
      b.setAttribute('aria-pressed', 'false');
      b.onclick = () => {
        streetGo(which);
        b.blur();
      };
      return b;
    };
    const walkB = button('Walk', 'walk'),
      driveB = button('Drive', 'drive');
    // inside #bar right after #fly, so the #dock button styles and the phone layout apply unchanged
    $('fly').after(walkB, driveB);
    const paint = (mode) => {
      walkB.textContent = mode === 'walk' ? 'Exit walk' : 'Walk';
      walkB.setAttribute('aria-pressed', String(mode === 'walk'));
      driveB.textContent = mode === 'drive' ? 'Exit drive' : 'Drive';
      driveB.setAttribute('aria-pressed', String(mode === 'drive'));
    };
    street.onModeChange.push(paint);
    street.onModeChange.push(tags); // WO-060: floating names hide the moment Walk/Drive begins
    // the key hint of the mode just entered; leaving street mode clears only our own hint, never a bird or tour one
    const STREET_HINT = {
      walk: 'WASD move · Shift sprint · Drag to look · Esc to exit',
      drive: 'WASD drive · Space horn · Drag to orbit · Esc to exit',
    };
    street.onModeChange.push((mode) => {
      if (STREET_HINT[mode]) hint(STREET_HINT[mode], 6);
      else if (Object.values(STREET_HINT).includes($('hint').textContent)) hint('');
    });
    paint(street.getMode());
  }

  // ---- WO-033 game HUD (Bodh Gaya only): passport pill & drawer, street pill + radar, stamp toasts, photo/share.
  // Dynamic import, only when this city's extras registered the shared passport (WO-034 mods.lotuses), so every
  // other city stays 100% untouched; the HUD mounts its own DOM, subscribes to street mode itself, and hands
  // back an update() that the frame loop below calls (it throttles to ~15 Hz).
  // WO-038: the HUD's Activities menu also receives the clock/sky/fly hooks here — setTime/setWeather take
  // over the visitor's own clock and sky (landmarks leave them alone afterwards, as with the sliders), and
  // enterFlyAt parks the map camera behind a scene point so bird.enter() starts the flight right there,
  // aimed at it (C.set places the camera synchronously, so no frame passes in between).
  const enterFlyAt = (t) => {
    if (!bird.enter || !t) return;
    street?.leave?.();
    endTour();
    if (bird.flying?.()) bird.leave();
    C.stop?.();
    $('q')?.blur();
    hint('');
    const d = Math.max(130, (t.y || 0) * 2.4);
    C.set({ x: t.x, z: t.z, y: t.y || 0, d, yaw: 0.9, pit: 0.16 });
    bird.enter({ auto: false });
  };
  let hud = null;
  if (CITY.extras === 'bodhgaya' && mods.lotuses?.getPassport)
    import('./extras/bodhgaya/game-hud.js')
      .then(({ initGameHud }) => {
        hud = initGameHud({
          mods,
          spots: SPOTS,
          onVisit: (s) => {
            endTour();
            visit(s);
          },
          canvas: $('c'),
          camera: E.camera,
          setTime: (h) => {
            own = true;
            hourAnim = null;
            if (run) toggleRun();
            hour(h);
          },
          setWeather: (kind) => {
            ownSky = true;
            sky(kind, 2);
          },
          enterFly: enterFlyAt,
        });
      })
      .catch((e) => console.error('game-hud', e));

  // ---- WO-062: East Gate onboarding & sacred-zone etiquette (Bodh Gaya only, dynamic import like the HUD) ----
  // onboarding.js carries the first-minute welcome card (createWelcome — cold first-time loads only; the
  // camera framing itself happens synchronously in the boot section below) and the Drive-mode sacred-zone
  // quiet notices (createSacredEtiquette — every session, ticked from step()).
  let onboarding = null, // the welcome-card controller while a first-time visitor is choosing
    etiquette = null; // the sacred-zone etiquette tick
  if (CITY.extras === 'bodhgaya')
    import('./extras/bodhgaya/onboarding.js')
      .then((m) => {
        etiquette = m.createSacredEtiquette({ mods });
        if (firstMinute) {
          onboarding = m.createWelcome({
            mods,
            facts: {
              extras: CITY.extras,
              hasAt: !!opts.hasAt,
              hasHour: !!opts.hasHour,
              hash: location.hash,
              calm,
              clean: body.contains('clean'),
            },
            onDismiss: (choice) => {
              onboarding = null;
              // Walk/Drive paint their own key hint through street.onModeChange; Free Explore gets the map hint
              if (choice === 'free')
                hint(
                  coarse
                    ? 'One finger moves. Two fingers turn, tilt and zoom.'
                    : 'Drag to move, right-drag to turn, scroll to zoom. F to fly.',
                  9,
                );
            },
          });
          // the module can land after the loading screen lifted on a slow network — show at once then
          if (begun && onboarding) {
            hint('');
            onboarding.show();
          }
        }
      })
      .catch((e) => console.error('onboarding', e));

  // ---- flying ----
  const stick = new Stick($('c'), {
    over: (e) => e.target !== $('c') && !body.contains('rest'),
    take: (how) => take(how),
    zoom: (k) => (bird.settings.zoom = Math.max(0.6, Math.min(2.6, bird.settings.zoom * k))),
  });
  bird.input?.((dt, h) => stick.read(dt, h));
  let told = false,
    opening = false;
  const HOW = coarse
    ? 'Drag to steer. A second finger fires the jets.'
    : 'The mouse steers. Space fires the jets, S dives, E lands, Esc goes back to the map.';
  function take(how) {
    if (!bird.flying() || !bird.state.auto) return;
    // a key or a press on the picture is a wish to steer; a gamepad only once a stick has moved
    bird.steer();
  }
  const fly = () => {
    // it is flying by itself: take it over. Already in the visitor's hands: back to the map
    if (bird.flying()) {
      stick.wake();
      return bird.state.auto ? bird.steer() : bird.leave();
    }
    street?.leave?.(); // cancel any active or pending street mode so the bird takes the camera cleanly
    hud?.closePassport?.(); // WO-044: the Passport drawer never floats over the flight
    endTour();
    C.stop();
    $('q')?.blur();
    hint('');
    bird.enter({ auto: false });
  };
  $('fly').onclick = () => {
    fly();
    $('fly').blur();
  };
  if (!bird.enter) $('fly').hidden = true;
  $('land').onclick = () => {
    stick.wake();
    bird.land();
  };
  $('map').onclick = () => bird.leave();
  for (const [id, k] of [
    ['flap', 'flap'],
    ['dive', 'dive'],
  ]) {
    const b = $(id);
    const set = (x) => (e) => {
      e.preventDefault();
      stick.pad[k] = x;
      stick.wake();
      if (x) take('press');
    };
    b.addEventListener('pointerdown', set(1));
    for (const q of ['pointerup', 'pointercancel', 'pointerleave']) b.addEventListener(q, set(0));
    b.addEventListener('contextmenu', (e) => e.preventDefault());
  }
  bird.onChange?.push((w) => {
    tags();
    if (w === 'enter') {
      stick.live = true;
      stick.quiet = 0;
      stick.mouse = null;
      mark(null);
      body.toggle('fly', !bird.state.auto);
      if (!bird.state.auto) tellHow();
    } else if (w === 'steer') {
      body.add('fly');
      opening = false;
      tellHow();
    } else if (w === 'glide') {
      body.remove('fly');
    } else if (w === 'leave') {
      stick.live = opening = false;
      stick.pad.flap = stick.pad.dive = 0;
      body.remove('fly');
      say(CITY.name, CITY.local, '');
      hint('');
      wake();
    } else if (w === 'perch') hint(coarse ? 'Tap Boost to take off.' : 'Space to take off.', 5);
    else if (w === 'away') hint('');
    else if (w === 'nowhere') hint('No flat roof near enough. Come lower.', 3);
    $('land').textContent = w === 'perch' ? 'Take off' : 'Land';
    $('fly').textContent = bird.flying() && !bird.state.auto ? 'Back to the map' : 'Fly the auto-rickshaw';
  });
  const tellHow = () => {
    if (told) return hint('');
    told = true;
    hint(HOW, 8);
  };
  // a caption for what is underneath, now and then
  let lastPlace = '',
    capped = 0;
  const passing = (now) => {
    if (now - capped < 7000) return;
    const { x, z } = bird.state.p;
    let best = 1e9,
      q = null;
    for (const p of PASSING) {
      const d = Math.hypot(p[2] - x, -p[3] - z) / p[4];
      if (d < 1 && d < best) [best, q] = [d, p];
    }
    if (!q)
      for (const s of [...SPOTS, ...MORE]) {
        const d = Math.hypot(s[3] - x, -s[4] - z) / (s[0] === CITY.start.spot ? 1 : Math.min(s[6] * 0.7, 420));
        if (d < 1 && d < best) [best, q] = [d, [s[1], s[2]]];
      }
    if (!q || q[0] === lastPlace) return;
    lastPlace = q[0];
    capped = now;
    say(q[0], q[1], '');
    body.add('cap');
  };

  // ---- the controls fade when nobody needs them ----
  let seen = performance.now(),
    resting = false;
  const inUse = () =>
    $('about').open ||
    !$('hits').hidden ||
    document.activeElement?.matches?.('#q, #time:active') ||
    document.querySelector((coarse ? '' : '#dock:hover, #find:hover, ') + '#dock :focus-visible, #find :focus-visible');
  const wake = () => {
    seen = performance.now();
    if (resting) {
      resting = false;
      body.remove('rest');
    }
  };
  const steering = () => bird.flying?.() && !bird.state.auto && bird.state.mode !== 'perch';
  addEventListener('pointermove', (e) => {
    // while the mouse steers, only the very edge of the screen calls the controls back; a finger that steers never does
    if (steering() && (e.pointerType !== 'mouse' || (e.clientY < innerHeight - 8 && resting))) return;
    wake();
  });
  addEventListener('pointerdown', () => {
    if (bare && coarse) return strip(false);
    if (!steering()) wake();
  });
  addEventListener('focusin', (e) => e.target !== $('c') && wake());
  const rest = (now) => {
    if (resting || bare || inUse()) return;
    if (now - seen > (steering() ? 1400 : 6000)) {
      resting = true;
      body.add('rest');
      if (document.activeElement?.closest?.('#dock')) document.activeElement.blur();
    }
  };
  addEventListener('keydown', (e) => {
    if (/INPUT|TEXTAREA|SELECT/.test(e.target.tagName) && e.target.type !== 'range') return;
    if (e.metaKey || e.ctrlKey || e.altKey || $('about').open) return;
    const k = e.key.toLowerCase();
    if (k === 'tab') return wake();
    if (e.repeat) return;
    // WO-038: U toggles the Activities menu; while the menu is open it owns every other key (Esc closes it
    // inside the menu itself, in the capture phase, before this handler ever sees the event)
    if (hud?.activitiesOpen?.()) {
      if (k === 'u') {
        e.preventDefault(); // WO-038c: the closing U must not leak a "u" into the auto-focused #actSearch either
        hud.toggleActivities();
      }
      return wake();
    }
    if (k === 'u' && hud?.toggleActivities) {
      e.preventDefault(); // WO-038c: opening auto-focuses #actSearch, so the U keypress must never type "u" into it
      hud.toggleActivities();
      return wake();
    }
    if (k === 'f') fly();
    else if (k === 'g' && street?.enterWalk) streetGo('walk');
    else if (k === 'v' && street?.enterDrive) streetGo('drive');
    else if (k === 'h' && !streetOn()) strip(); // H is the horn while a street mode is on
    else if (k === 'm' && !$('snd').hidden) $('snd').click();
    else if (k === 'escape') {
      if (bare) strip(false);
      else if (streetOn()) street.leave();
      else {
        street?.leave?.(); // also cancel any first-time WASM load still in flight
        if (bird.flying?.()) bird.leave();
        else if (touring) stopTour(); // WO-060: #tour is hidden while touring; stop through the shared path
      }
      wake();
    } else if (!steering()) wake();
  });

  $('credit').onclick = () => $('about').showModal();
  $('about').addEventListener('click', (e) => {
    if (e.target === $('about')) $('about').close();
  });

  // ---- search ----
  let list = [],
    sel = 0,
    res = [];
  places.then((a) => (list = a));
  const KIND = { b: 'Building', t: 'Temple', s: 'Temple, monastery or stop', p: 'Park or grounds', d: 'District', l: 'Landmark' };
  const search = () => {
    const q = $('q').value.trim().toLowerCase();
    res = [];
    if (q) {
      const all = [
        ...[...SPOTS, ...MORE].map((s) => [s[1], s[2], s[3], s[4], s[6], 'l', s]),
        ...list.filter((p) => !MORE.some((s) => s[1] === p[0])),
      ];
      res = all
        .map((p, i) => {
          const n = p[0].toLowerCase(),
            t = p[1] || '';
          const k = n === q ? 0 : n.startsWith(q) ? 1 : n.includes(' ' + q) ? 2 : n.includes(q) || t.includes(q) ? 3 : 9;
          return [k, i, p];
        })
        .filter((r) => r[0] < 9)
        .sort((a, b) => a[0] - b[0] || a[1] - b[1])
        .slice(0, 8)
        .map((r) => r[2]);
    }
    const u = $('hits');
    u.replaceChildren(
      ...res.map((p, i) => {
        const l = document.createElement('li'),
          m = document.createElement('small');
        l.id = 'hit' + i;
        l.role = 'option';
        l.setAttribute('aria-selected', String(i === sel));
        l.textContent = p[0] || p[1];
        m.textContent = [KIND[p[5]], p[0] ? p[1] : ''].filter(Boolean).join(', ');
        l.append(m);
        l.onpointerdown = (e) => {
          e.preventDefault();
          pick(i);
        };
        return l;
      }),
    );
    if (q && !res.length) {
      const l = document.createElement('li');
      l.textContent = list.length ? 'No match. Try a monastery, temple, hotel or road.' : 'Places are still loading.';
      u.append(l);
    }
    u.hidden = !q;
    $('q').setAttribute('aria-expanded', String(!!q));
    if (res.length) $('q').setAttribute('aria-activedescendant', 'hit' + sel);
    else $('q').removeAttribute('aria-activedescendant');
  };
  const pick = (i) => {
    const p = res[i];
    if (!p) return;
    wake();
    endTour();
    $('q').value = '';
    search();
    $('q').blur();
    if (p[6]) {
      visit(p[6]);
      return;
    }
    ground();
    mark(null);
    say(p[0] || p[1], p[0] ? p[1] : '', '');
    const v = { x: p[2], z: -p[3], y: 0, d: p[4] * 1.5, yaw: C.yaw, pit: (p[5] === 'd' ? 34 : 26) * R };
    calm ? C.set(v) : C.go(v);
    keep = p;
  };
  let keep = null; // a place picked from the search keeps its name in the header until the view has left it
  $('q').addEventListener('input', () => {
    wake();
    sel = 0;
    search();
  });
  $('q').addEventListener('keydown', (e) => {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      sel = Math.max(0, Math.min(res.length - 1, sel + (e.key === 'ArrowDown' ? 1 : -1)));
      search();
    } else if (e.key === 'Enter') pick(sel);
    else if (e.key === 'Escape') {
      e.stopPropagation();
      $('q').value = '';
      search();
      $('q').blur();
    }
  });
  $('q').addEventListener('blur', () => setTimeout(() => ($('hits').hidden = true), 120));
  $('q').addEventListener('focus', search);

  // ---- landmark links ----
  const fromHash = () => {
    const s = [...SPOTS, ...MORE].find((q) => '#' + q[0] === location.hash);
    if (s) {
      endTour();
      visit(s);
    }
    return s;
  };
  addEventListener('hashchange', fromHash);

  // ---- floating names ----
  const lab = SPOTS.map((s) => {
      const b = document.createElement('b');
      b.textContent = s[1];
      b.style.display = 'none';
      $('names').append(b);
      return { s, b, p: new Vector3(s[3], s[11], -s[4]) };
    }),
    v = new Vector3();
  const labels = () => {
    const W = innerWidth,
      H = innerHeight,
      boxes = [];
    for (const l of lab) l.d = l.p.distanceTo(E.camera.position);
    lab.sort((a, b) => a.d - b.d);
    let n = 0;
    for (const l of lab) {
      v.copy(l.p).project(E.camera);
      const x = (v.x * 0.5 + 0.5) * W,
        y = (0.5 - v.y * 0.5) * H - 50,
        w = l.s[1].length * 8.4 + 22; // WO-060: the contrast plate adds ~8 px over the old plain text
      let on =
        v.z < 1 &&
        l.d < 11000 &&
        l.d > 140 &&
        x > 8 &&
        x < W - w &&
        y > 8 &&
        y < H - 170 &&
        n < (W < 700 ? 4 : 9) &&
        !(y < 150 && x < 360) &&
        !(y < 80 && x > W - 320);
      if (on)
        for (const b of boxes)
          if (x < b[0] + b[2] && x + w > b[0] && Math.abs(y - b[1]) < 26) {
            on = false;
            break;
          }
      if (on) {
        boxes.push([x, y, w]);
        n++;
        l.b.style.transform = `translate(${x.toFixed(1)}px,${y.toFixed(1)}px)`;
        l.b.style.opacity = Math.max(0.35, Math.min(1, 1.25 - l.d / 9000)).toFixed(2);
      }
      l.b.style.display = on ? '' : 'none';
    }
  };

  // ---- where the page begins ----
  const here = [...SPOTS, ...MORE].find((q) => '#' + q[0] === location.hash),
    first = CITY.start;
  if (here) {
    mark(here);
    say(here[1], here[2], here[10]);
    hashSpot = here; // WO-060: a cold #hash deep-link joins the live URL sync from the start
    C.set(view(here));
    hour(here[9]);
    sky(here[12] || 'clear', 0);
    if (!calm)
      C.tour = (dt) => {
        C.g.yaw += dt * 0.018;
        C.set(C.g);
      };
  } else {
    // nightfall over the middle of town. A tuk-tuk is already in the air; the first press or key takes it over
    const s = SPOTS.find((q) => q[0] === first.spot);
    // WO-048: with ?at= the camera already stands where main.js placed it — say the city cleanly and never move
    // it (no CITY.start overwrite, no opening flight, opening stays false); with ?h= / ?hour= the clock is
    // already set — sync the slider & readout to it instead of stomping it with DUSK. No params: as before.
    if (opts.hasAt) say(CITY.name, CITY.local, first.fact);
    else s ? say(s[1], s[2], s[10]) : say(first.name || CITY.name, first.name ? first.local : CITY.local, first.fact);
    if (opts.hasHour) {
      hour(E.hour);
      own = true;
    } else hour(DUSK);
    sky(first.weather || 'clear', 0);
    if (!opts.hasAt) {
      if (firstMinute) {
        // WO-062: a first-time cold load opens framed on the Mahabodhi East Approach Corridor at dusk —
        // looking west straight down the corridor toward the temple spire — instead of the auto-flyover.
        // The welcome card itself arrives with onboarding.js (above) and offers the three ways in.
        hour(19.2);
        sky('haze', 0);
        C.set({ x: 918, z: 232.6, y: 8, d: 68, yaw: Math.PI / 2, pit: 0.14 });
      } else if (calm || !bird.enter) {
        if (s) mark(s);
        const { still: q, d = 2600, yaw = 0.35, pit = 0.34 } = first;
        C.set(
          q
            ? { x: q.at[0], z: -q.at[1], y: q.height, d: q.distance, yaw: q.turn * R, pit: q.tilt * R }
            : { x: START[0], z: -START[1], y: 0, d, yaw, pit },
        );
      } else {
        opening = true;
        bird.enter({ auto: true, fresh: true });
      }
    }
  }
  hint('');
  let begun = false,
    padded = false;
  // the loading screen has gone
  const begin = () => {
    begun = true;
    seen = performance.now();
    if (onboarding) {
      // WO-062: the welcome card speaks first — no key hints behind it
      hint('');
      onboarding.show();
      return;
    }
    if (opening) hint(coarse ? 'Touch and drag to fly.' : 'Click to fly. Esc for the map.', 9);
    else if (!bird.flying?.())
      hint(
        coarse
          ? 'One finger moves. Two fingers turn, tilt and zoom.'
          : 'Drag to move, right-drag to turn, scroll to zoom. F to fly.',
        9,
      );
  };
  const step = (dt) => {
    const now = performance.now();
    if (hourAnim) {
      const a = hourAnim;
      a.t += dt / a.T;
      const t = Math.min(1, a.t);
      hour(a.a + a.d * (t * t * (3 - 2 * t)));
      if (t >= 1) hourAnim = null;
    } else if (run) hour(E.hour + dt * 0.32);
    const up = bird.flying?.();
    // Start on a gamepad takes off and comes back
    const start = [...(navigator.getGamepads?.() || [])].some((g) => g?.buttons[9]?.pressed);
    if (begun && start && !padded) fly();
    padded = start;
    if (begun) {
      rest(now);
      if (hintEnd && now > hintEnd) hint('');
      if (up) {
        passing(now);
        // hands off for a while: it finds its own way again
        if (!bird.state.auto && bird.state.mode === 'air' && stick.quiet > 25 && !calm) bird.glide();
      }
    }
    if (body.contains('cap') && now - capped > 4200) body.remove('cap');
    const at = keep ? [keep[2], keep[3], keep[4] * 1.5] : cur && [cur[3], cur[4], cur[6]];
    if (at && !up && !C.fly && Math.hypot(C.t.x - at[0], C.t.z + at[1]) > at[2] * 0.9 + 200) {
      mark(null);
      keep = null;
      say(CITY.name, CITY.local, '');
    }
    // WO-060: a hashed landmark goes stale once the visitor moves >120 m away from it — walking the East
    // Gate must not keep #great-buddha stuck in the address bar. Camera flights and tours are exempt (the
    // hash is set at the start of a flight to the very spot it names).
    if (hashSpot && !C.fly && !touring) {
      const p = eyeXZ(),
        d = Math.hypot(p.x - hashSpot[3], p.z + hashSpot[4]); // spots are [east, north]; scene z = -north
      if (d > 120) {
        hashSpot = null;
        syncUrl();
      }
    }
    if (!streetLevel() && (up ? named : names) && (up || !resting)) labels(); // WO-060: never at street level
    // WO-069: the lens's speed-gated drive motion blur follows the rickshaw's own speed (0 outside Drive)
    const tel = streetLevel() ? street?.getTelemetry?.() : null;
    lens?.setDriveSpeed?.(tel?.mode === 'drive' ? tel.speedKmh : 0);
    hud?.update(); // WO-033: the game HUD refreshes itself, throttled to ~15 Hz
    etiquette?.tick(); // WO-062: the sacred-zone quiet notices ride the same frame loop
  };
  urlReady = true; // WO-060: boot and its deep-link parsing are done — live URL sync may start
  return { step, begin };
}
