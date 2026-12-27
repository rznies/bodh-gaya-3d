# Handoff

Rolling snapshot (overwrite after each completed Work Order; keep concise).

## Current state (2026-12-27 — Tier 1–3B + Tier 4A Mahabodhi Complex & Corridor COMPLETE!)
- **Public repo:** `https://github.com/rznies/bodh-gaya-3d` (`origin`, branch `main-bodh-gaya` tracking `origin/main`).
- **Skills & workflow LIVE:** 17 `mattpocock/skills` (MIT) installed in `.agents/skills/`, **GitHub Issues (`--repo rznies/bodh-gaya-3d` — ALWAYS pass `--repo` because bare `gh` resolves to `upstream`!)** via `docs/agents/issue-tracker.md`, single-context `GLOSSARY.md` + `docs/bodh-gaya/DECISIONS.md` (`ADR-001`–`ADR-009`) via `docs/agents/domain.md`, and full operating manual in [`docs/bodh-gaya/WORKFLOW.md`](WORKFLOW.md).
- **Role split (HARD RULE — see [`WORKFLOW.md`](WORKFLOW.md#2-role-split-hard-rule)):**
  - **Architect (this assistant):** `grill-with-docs`, research, `to-spec`, `to-tickets`, Vibe prompts, heavy CLI runs (`fetch.py`/`build.py`/`npm run build`/`tools/check.mjs --window`), `code-review`, PNG inspection, `retro`, docs, `git commit`/`push`, and GitHub issue closeout. **Does NOT write production feature code.**
  - **Mistral 5 Flash `max` (`vibe.exe`):** Executes **one** scoped ticket per fresh run (`implement` + `tdd` + allowed files only) using `--model mistral-5-0-flash --thinking max --time-limit 1200 --max-turns 50 --auto-approve --trust`. Parallel sessions allowed ONLY on 100% disjoint files (max ~3 concurrent). Never commits, pushes, or picks scope.
- **WO-001 through WO-029 (Tier 1 + 2A + 2B + 2C + Full Live Playtest Bug-Fix Blitz) COMPLETE, built (`dist/`), & playtest-verified:**
  - `data/`: 16 base files + `shops.json` (**`742` real Bodh Gaya Shops**, `74` Buddhist monasteries/temples, Overture `2026-12-16.0`) + winter `Feb 2023 + Mar 2024` Sentinel-2 `g0*/g1*` (`0.0%` cloud, `missing before fill: 0.00%`) + `mahabodhi-temple.glb` (`4.0 MB`, CC0 1.0) + **`pala-buddha.glb` (`1.05 MB`, CC0 1.0, CMA `1935.146`, baked matte Chunar sandstone PBR)** + `data/pbr/` (Poly Haven CC0 1K `sandy_gravel_02` + `concrete_pavers`, `2.4 MB`).
  - `lib/`: `three@0.170.0` + `lib/jsm/` `GLTFLoader` (`MIT`) + **`lib/rapier/rapier.mjs`** (`@dimforge/rapier3d-compat@0.21.0`, `Apache-2.0`, lazy-loaded external — **0 boot bytes for map/fly!**).
  - **21 built landmarks + 22 `CITY.spots` + 700+ searchable places** (`places.json` + `shops.json`).
  - **Tier 2B (`Spec #14`):**
    - `WO-018` (`e5078b6`, `#15`): Rapier WASM moving-carpet oriented cuboid collider streamer (`physics.js`, **10/10 real WASM tests green**).
    - `WO-019` (`#16`): Playable **`Walk`** (`G`, dynamic capsule `1.65 m`, Sprint, head-bob, building collision sliding) + **`Drive`** (`V`, dynamic auto-rickshaw chassis, 4-corner raycast spring-damped suspension, steering/brake/horn) via `controls.pilot`, `Esc` returns to map (**11/11 real WASM tests green**).
    - `WO-020` (`a8c3e4f`, `#17`): Concrete **electric poles + crossarms + sagging black catenary wires** along town roads outside `PLOTS` (GPU-verified at `420, 30`).
    - `WO-021` (`3da0909`, `#18`): Softened PBR dirt tint (`vec3(1.06, 1.00, .88)`), Bihar `PAINT` sync, `buddhist` in `SACRED` bell regex.
  - **Tier 2C (`Spec #19`):**
    - `WO-022` (`b967e67`, `#20`): Unconditional `street?.leave?.()` on `Esc` and `Fly` (`js/ui.js`) cancels pending first-time Rapier WASM loads.
    - `WO-023` (`d4333a7`, `#21`): 4 verified national monasteries (Sri Lankan / Jaya Sri Maha Bodhi Viharaya, Bangladesh, Cambodian, Metta Buddharam) from OSM Overpass + Overture `building.parquet` + `shops.json`.
    - `WO-025` (`7cb9eab`, `#22`): Deduplicated `citystreets.js` Bangkok poles/cables against `poles.js` + Bihar dusty sandstone/ochre/terracotta kerb & pavement shading (`js/shade/road.js`).
    - `WO-024` (`d506c6b`, `#23`): CC0 Cleveland Museum of Art `1935.146` Pala Buddha GLB (`1.05 MB`, 24.3k tris, Draco stripped, matte Chunar sandstone PBR baked) seated on capped lotus pedestal (`footY: 3.6`, `targetHeight: 21.4`) with optional `tint` support in `glb.js`.
    - `WO-026` (`d506c6b`, `#24`): Mahabodhi stepped outer brick/sandstone embankment + split axial gate walls + 8-step East grand descending staircase & twin gate piers + `dryRiver` extended edge-to-edge (`[2300, 0, 1250, 5200]`).
  - **Live Playtest & Close-Up Bug-Fix Blitz (`WO-027`–`WO-029`):**
    - `WO-027` (`e6f4075`): Fixed `^(wasd|...)$` → `^([wasd]|...)$` showstopper (`isStreetKey`), `safeStreetSpawn()` monument keep-outs, `clampOutOfWater()` Muchalinda pond barrier, chase camera `7.6 m / 3.2 m` + pointer orbit, upgraded BR-02 auto-rickshaw mesh, explicit Web Audio horn (**14/14 WASM tests green**).
    - `WO-028` (`336d41c`, incl. `WO-028b/c`): Closed floating clerestory gaps on Cambodian & Metta Buddharam monasteries, aligned Cambodian spire, rhythmic arched Metta windows, cleared Bangladesh walkway + pitched west roof, terracotta Sri Lankan roof, flush weathered Chunar sandstone rear backing arch on Great Buddha, calmed Mahabodhi dusk terrace glow.
    - `WO-029` (`671d1e7`): Fixed `#find`/header overlap, `#bar` wrap at `683×604`, scrollable `dialog#about`, search-box blur on `Walk`/`Drive`/`Fly`, key hints, Walk/Drive docs + `Rapier (Apache-2.0)` credit, carryover copy cleanup.
  - **Tier 3A (`Spec #25` — Addictive Gameplay, Passport, Prayer Flags & Juice):**
    - `WO-030` (`4f2e7b6`, `#26`): Pure `localStorage` Pilgrim Passport (`22` sacred sites) + `12` curated Golden Lotuses (`passport.js`, **17/17 tests green**).
    - `WO-031` (`2a4a368`, `#27`): 13 wind-animated 5-colour Tibetan prayer flag strings (`lungta`, shared wind uniform + `moving()` TAA guard) + rooftop blue/charcoal Sintex tanks (`prayer-flags.js`).
    - `WO-032` (`377a5d8`, `#28`): `getTelemetry()`, `triggerHorn()`, dynamic FOV pull, glowing red brake lights, speed-pitched 2-stroke engine purr, 40-puff dust pool (`street-mode.js`, **18/18 WASM tests green**).
    - `WO-034` (`#30`): 12 glowing bobbing 3D Golden Lotuses (`lotuses.js`) + wired `prayerFlags`, `lotuses`, `getTelemetry`, `triggerHorn` in `page.js`.
    - `WO-033` (`#29`, incl. `WO-033b`): Auto-collapse 46 px `#streetHud` pill + `110×110` corner compass/radar, clickable Passport drawer (`Go` + 2-click Reset), celebratory Stamp Toast + `sound.bell()`, Copy Link & Photo PNG (`game-hud.js`, `ui.js`, `style.css`).
  - **Tier 3B (`Spec #31` — Inspired by MIT `blendi/manhattan`, cloned read-only under `.work/ref/manhattan`):**
    - `WO-035` (`d46fc56`, `#32`): Pure Pilgrim Fare Shift engine (`8` real Bodh Gaya routes, `comfort = 100`, `easy-brake`/`slow-zone` bonuses, clamped `localStorage` records, **18/18 tests green**).
    - `WO-036` (`9babb26`, `#33`): Anti-ghost traffic — `setPlayerObstacle()` yield hook in `js/traffic/sim.js` (`v.an` heading & front-axle midpoint coords) + 2D OBB-vs-circle recoil (`traffic-bump.js`, **11/11 tests green**).
    - `WO-037` (`5b6e397`, `#34`): Two-stage procedural Web Audio material footsteps (`sand`/`stone`/`grass`/`road`/`dirt`, `footsteps.js`, **13/13 tests green**).
    - `WO-038` (`#35`, incl. `WO-038b/c/d`): `U` Activities glass modal (`activities.js`), `#fareStrip` bar + 3D→screen `#farePin` golden waypoint pin with safe-zone culling (`game-hud.js`, `style.css`), full wiring into `street-mode.js` & `ui.js`, deferred `#actSearch` focus so `U` never leaks `"u"`, clean fare stop on `Esc`.
  - **Tier 4A (`Spec #36` — Complete UNESCO 1056 Mahabodhi Complex & East Approach Corridor):**
    - `WO-039` (`5e50583`, `#37`): All 7 Sacred Weeks shrines (Vajrasana gilded rail & butter-lamps, Animeshlochana Chaitya, exact `16.2×1.15×0.9 m` Jewel Walk w/ 18 lotuses, Ratnaghar Chaitya, Ajapala pillar, Muchalinda 7-hooded Naga Buddha + ghat + 18 floating lotuses, Rajayatana tree shrine, 2 East pavilions; `8,217` tris, `3` draw calls).
    - `WO-040` (`ab44db8`, `#38`): Pedestrian East Approach Corridor (`east 864..936`: 14 pilgrim stalls, 4 barricades, `"MAHABODHI TEMPLE"` archway, 2 e-rickshaws + 2 bikes, 5 glowing lantern/marigold festoons, 24 bollards + 6 planters; `23,244` tris, `3` draw calls).
    - `WO-041` + `WO-041b` (`#39`): Wired both into `page.js`, added `Walk the Seven Weeks` / `Mahabodhi Corridor (Dusk)` / `Muchalinda Naga Buddha` in `activities.js`, raw courtyard spawn in `street-mode.js`, exact `water.parquet` `Muchalinda Sarovar` centroid **`(786.5, -370.9)`** + taller curved 7-hooded cobra arch, `CITY.bare` tree clearing over East Corridor.
  - **Build & verification:** `npm run build` clean (`dist/js/main.js` `1.37 MB`); **`77/77` unit + WASM tests pass**; tight GPU close-ups **`good`** (`21 data files read`, 0 errors) — East Corridor day & dusk (`19:18`), Muchalinda 7-hooded Naga Buddha centered in open water, aerial dusk complex.

## Minor Backlog
- Two small Overture auto-houses (`Handicraft Shop Bodhgaya` + blue-roof house behind it) stand inside the East Corridor paving — add a tight `PLOTS` rect in `ground.js` if desired to open the central lane completely.
- Sync 3 legacy `[790, 330]` pond refs to `[786.5, 370.9]` (`street-mode.js:209`, `passport.js:30`, `street-mode.test.mjs:282`).
- Minor polish: pressing `G` while driving switches directly to Walk without calling `leave()`; on narrow `683×604` width `#fareStrip` slightly kisses the final `"a"` in `"Bodh Gaya"`.
- Pre-existing 21×2 m `PLOTS` overlap between Great Buddha `[-225,-860,-155,-790]` and Daijokyo `[-176,-792,-116,-728]` (from `HEAD`).
- **Tier 3C:** Hero 3DGS `.spz` precinct (`sparkjsdev/spark`) or opt-in WebGPU/TSL branch (`@takram/three-atmosphere` + `@takram/three-clouds`).

## Next Action (Start Here in a New Conversation)
Explore at **`http://127.0.0.1:8000/`**: press **`U`** → **`Walk the Seven Weeks`**, **`Mahabodhi Corridor (Dusk)`**, and **`Muchalinda Naga Buddha`** — then choose whether to clear the 2 corridor auto-houses + sync the 3 pond refs, or explore **Tier 3C** (3DGS hero / WebGPU branch).

## Milestone log
- `2026-12-26`: Research, live coverage audit, ADRs, `AGENTS.md` + `docs/bodh-gaya/` created.
- `2026-12-26`–`2026-12-27`: `WO-001`–`WO-007` (`02f74a4`: 17 landmarks, 18 spots, CC0 Mahabodhi GLB).
- `2026-12-27`: `3cbd1bb` (`RESEARCH_FINDINGS.md`), `23cf291` (17 `mattpocock/skills` + `WORKFLOW.md` + `GLOSSARY.md`), `da3cad8` (role split), `cdae5d1` (`--repo rznies/bodh-gaya-3d`).
- `2026-12-27`: **Tier 1 (`Spec #2`):** `WO-008` `e3a9229`, `WO-012` `cc4b4e8`, `WO-010` `8074b06`, `WO-009` `14f11a2`, `WO-011` `920cf45`.
- `2026-12-27`: **Tier 2A (`Spec #8`):** `WO-013` `a401322`, `WO-015` `bbec39e`, `WO-016` `d84e36d`, `WO-017` `b83dd50`, `WO-014` `5058091`.
- `2026-12-27`: **Tier 2B (`Spec #14`):** `WO-021` `3da0909`, `WO-020` `a8c3e4f`, `WO-018` `e5078b6`, `WO-019` `2899857` (`Walk` + `Drive` Rapier modes).
- `2026-12-27`: **Tier 2C (`Spec #19`):** `WO-022` `b967e67`, `WO-025` `7cb9eab`, `WO-023` `d4333a7`, `WO-024` + `WO-026` `d506c6b` (CC0 Pala Buddha GLB, Mahabodhi sunken courtyard stairs, Falgu horizon extend).
- `2026-12-27`: **Playtest Bug-Fix Blitz:** `WO-027` `e6f4075`, `WO-029` `671d1e7`, `WO-028` `336d41c` (all verified via 14/14 tests, 6 close-up GPU shots, and live browser re-playtest).
- `2026-12-27`: **Tier 3A (`Spec #25`):** `WO-030` `4f2e7b6`, `WO-031` `2a4a368`, `WO-032` `377a5d8`, `WO-033` + `WO-034` `667f6d1` (Pilgrim Passport, 12 Golden Lotuses, Prayer Flags, Sintex tanks, Drive juice, auto-collapse `#streetHud` + radar, Share/Photo).
- `2026-12-27`: **Tier 3B (`Spec #31`):** `WO-035` `d46fc56`, `WO-036` `9babb26`, `WO-037` `5b6e397`, `WO-038` + `b/c/d` `ee1ffa3` (`U` Activities menu, Pilgrim Fare Shift, `#fareStrip` + `#farePin`, anti-ghost traffic, material footsteps).
- `2026-12-27`: **Tier 4A (`Spec #36`):** `WO-039` `5e50583`, `WO-040` `ab44db8`, `WO-041` + `WO-041b` (UNESCO 1056 7 Sacred Weeks, Muchalinda 7-hooded Naga Buddha at exact `water.parquet` centroid, East Approach Corridor, pilgrim stalls, lantern festoons).
