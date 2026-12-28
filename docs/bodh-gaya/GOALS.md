# Goals: 3D Bodh Gaya

Personal, non-commercial playable 3D browser model of **Bodh Gaya, Bihar, India** (`24.696°N, 84.986°E`), built on `flyaroundbkk`.

## Quality bar

The experience must **feel like Bodh Gaya**, not a stylized box town or generic city with swapped footprints: real road layout and junctions, real Bodh Gaya shop/hotel/monastery names and Devanagari/pilgrim signage, PBR stone/brick/dust materials, recognizable sacred silhouettes (Mahabodhi Temple complex, Bodhi Tree, Great Buddha Statue, national monasteries), dry-season Falgu/Niranjana golden sandbar mood, Indian left-hand traffic and auto-rickshaws, winter Bihar light, and grounded physics/interaction. Generic, blurry, or Thai-leaking defaults are a failure state.

## Milestones

### MVP (tracer bullet) — DONE (`WO-001`–`WO-002`)
- [x] Playable 10x10 km Bodh Gaya (`data/`, 16 base files / `5.27 MB`, 31,677 buildings, 21,084 Google 2.5D heights, 519k trees, 498 km roads).
- [x] Verified Overture footprint count, height split, Falgu River shape, and `lookup.py` coordinates recorded in `HANDOFF.md` and `LANDMARKS.md`.
- [x] Baseline desktop and mobile GPU screenshots verified via `tools/check.mjs --window`.

### V1 (recognizable Bodh Gaya) — DONE (except 4 OSM monasteries + Pala Buddha follow-up)
- [x] `js/city.js` tuned for winter pilgrimage season (`Asia/Kolkata`, `drive: left`, 18 `spots`, `tour`, opening flight loop, `credits`, `BR-02 BG` auto-rickshaw, boosted saffron/maroon monk ratio, `CITY.words` overrides).
- [x] 17 built landmarks live on cleared plots (CC0 Mint Mahabodhi GLB via `js/extras/bodhgaya/glb.js`, Great Buddha Statue, 13 monasteries/temples, Archaeological Museum, Amitabha Rotunda, Kalachakra Pavilion, Sujata Stupa) + static `index.html` cleanup.
- [x] Fix runtime `#fly` button label in `js/ui.js:317` (`"Fly the auto-rickshaw"` — `WO-009`).
- [x] Rebuild winter-season Sentinel-2 ground tile (`Feb 2023 + Mar 2024`, 0.0% cloud, `missing before fill: 0.00%` — `WO-012`).
- [x] Trace and build the 4 unmapped monasteries from OSM (Sri Lankan, Bangladesh, Cambodian, Metta Buddharam).
- [x] Test CC0 Pala Buddha GLB for Great Buddha Statue.
- [ ] Run `npm run check:windows` if Wine/MinGW become available (currently using native Windows Direct3D/ANGLE `--window` checks).

### V2: 100x Photorealism, Physics, Real Shops & Geography *(Active North Star)*
See [`RESEARCH_FINDINGS.md`](RESEARCH_FINDINGS.md) for verified builder patterns, exact local bottlenecks, and live Alexandria probe numbers.

#### Tier 1: Instant 10x Authenticity — **DONE (`WO-008`–`WO-012`, Spec `#2`)**
- [x] **Overture `theme=places` pipeline** (`WO-008`, `e3a9229`, `#3`) — `1,021` raw → `699` cleaned real Bodh Gaya Shops in `data/shops.json`, 32/32 Python unit tests green.
- [x] **Real Bodh Gaya shopfronts** (`WO-011`, `#6`) — 48/16 Devanagari + English sign slots, `pickFrontWall()` highest-class-road orientation (7/7 unit tests), branchless retail night dimming, 677 deduplicated searchable places in `js/spots.js`.
- [x] **Falgu/Niranjana dry sandbar override** (`WO-009`, `14f11a2`, `#4`) — organic braided golden sandbar + thin meandering trickle at `east ~1430 m`; Muchalinda Lotus Pond stays mirror-reflective; `#fly` label fixed.
- [x] **`glb.js` full PBR upgrade** (`WO-010`, `8074b06`, `#5`) — screen-space `dFdx`/`dFdy` TBN normal mapping + ORM metallic/roughness decoding verified on Mahabodhi day/dusk GPU checks.
- [x] **Winter `Nov–Mar` Sentinel-2 ground rebuild** (`WO-012`, `cc4b4e8`, `#7`).

#### Tier 2: Street-Level Photorealism & Physics
##### Tier 2A: Visual Realism & Atmosphere — **DONE (`WO-013`–`WO-017`, Spec `#8`)**
- [x] **Tier 1 QA polish + non-Latin monasteries** (`WO-013`, `a401322`, `#9`): Falgu hyacinth/pier removed, gold Mahabodhi finial tint verified, `data/shops.json` now `742` real Shops (`74` monasteries!), 35/35 Python tests green.
- [x] **CC0 PBR ground blend** (`WO-014`, `#10`): Poly Haven 1K `sandy_gravel_02` + `concrete_pavers` replacing the 21 m synthetic grid in `js/shade/ground.js` (top-level `texture2D`, verified visually).
- [x] **Weathered Bihar walls & Indian street props** (`WO-015`, `bbec39e`, `#11`): zero Bangkok `'fridge'` coolers in `OUTSIDE`, Bihar-gated warm ochre/terracotta plaster + `sunbake()` wall-foot dust & slab bands.
- [x] **Live Open-Meteo weather + procedural temple bells** (`WO-016`, `d84e36d`, `#12`): key-free weather sync (9/9 unit tests green, skipped on `?still`/`?w=`) + 3-partial bronze bell chimes within 550 m of sacred spots.
- [x] **Dungeshwari (Pragbodhi) NE horizon hills** (`WO-017`, `b83dd50`, `#13`): 140 m main ridge + 95 m northern spur verified NE across the Falgu Sandbar.

##### Tier 2B: Rapier Physics, Utility Wires & Ground Modes — **DONE (`WO-018`–`WO-021`, Spec `#14`)**
- [x] **Rapier WASM moving-carpet physics core** (`WO-018`, `e5078b6`, `#15`): `@dimforge/rapier3d-compat@0.21.0` (`Apache-2.0`) vendored in `lib/rapier/rapier.mjs` (lazy-loaded external, 0 boot bytes), `physics.js` oriented cuboid streamer, 10/10 real WASM tests green.
- [x] **Playable `Walk` + `Drive` suspension modes** (`WO-019`, `#16`): dynamic capsule (`1.65 m`, `G`) + 4-corner raycast spring-damped auto-rickshaw chassis (`V`, steering/brake/horn), `Esc` returns to map, 11/11 real WASM tests green.
- [x] **Concrete electric poles & sagging black catenary wires** (`WO-020`, `a8c3e4f`, `#17`): instanced along primary..residential town lanes (outside `PLOTS`), GPU-verified at `420, 30`.
- [x] **Tier 2A polish fixes** (`WO-021`, `3da0909`, `#18`): softened PBR dirt tint `vec3(1.06, 1.00, .88)`, Bihar `PAINT` sync, `buddhist` in `SACRED` bell regex.

##### Tier 2C: Assets, Road Geometry & Hero Sculptures — **DONE (`WO-022`–`WO-026`, Spec `#19`)**
- [x] **Cancel pending Rapier WASM load on `Esc`/`Fly`** (`WO-022`, `b967e67`, `#20`): unconditional `street?.leave?.()` in `js/ui.js`.
- [x] **4 verified Bodh Gaya monasteries** (`WO-023`, `d4333a7`, `#21`): Sri Lankan (Jaya Sri Maha Bodhi Viharaya), Bangladesh, Cambodian, and Metta Buddharam added with OSM Overpass + Overture footprints, `PLOTS` entries, `CITY.spots`, and `LANDMARKS.md` updated.
- [x] **CC0 Pala Buddha GLB for Great Buddha Statue** (`WO-024`, `#23`): Cleveland Museum of Art `1935.146` (`CC0 1.0`, `1.05 MB`, 24.3k tris, Draco stripped, matte Chunar sandstone PBR baked) seated solidly on capped lotus pedestal (`footY: 3.6`, `targetHeight: 21.4`) with procedural fallback.
- [x] **Deduplicate poles & Indianize road kerbs/shoulders** (`WO-025`, `7cb9eab`, `#22`): `citystreets.js` skips Bangkok poles/cables when `CITY.extras === 'bodhgaya'`; `road.js` warmed kerbs/pavements to dusty Bihar sandstone/ochre/terracotta/lime-white tones.
- [x] **Mahabodhi sunken courtyard terrace & Falgu horizon fix** (`WO-026`, `#24`): stepped outer brick/sandstone embankment + split axial gate walls + 8-step East grand descending staircase and twin gate piers + `dryRiver` extended edge-to-edge (`[2300, 0, 1250, 5200]`).
- [ ] *(Optional polish)* Fix pre-existing 21×2 m `PLOTS` overlap between Great Buddha & Daijokyo; `polygon-clipping` raised sidewalks + unpaved HeiGIT shoulders + chai stalls/barricades.

#### Tier 3A: Addictive Gameplay, Pilgrim Passport, Prayer Flags & Auto-Rickshaw Juice — **DONE (`WO-030`–`WO-034`, Spec `#25`)**
- [x] **Pilgrim Passport & 12 Golden Lotuses** (`WO-030`, `4f2e7b6`, `#26`; `WO-034`, `#30`): `localStorage` stamp book for all 22 sacred sites + 12 bobbing glowing 3D Golden Lotuses (rooftops, courtyards, Falgu sandbar) with `sound.bell()` chime & toast card (`17/17` tests pass).
- [x] **Tibetan prayer flags (`lungta`) & rooftop Sintex tanks** (`WO-031`, `2a4a368`, `#27`): 13 wind-animated 5-colour prayer flag strings (`moving()` TAA guard) + blue/charcoal rooftop Sintex water tanks across Bodh Gaya town center.
- [x] **Auto-rickshaw juice & telemetry** (`WO-032`, `377a5d8`, `#28`): `getTelemetry()`, `triggerHorn()`, dynamic FOV pull, glowing red brake lights, speed-pitched 2-stroke engine purr, 40-puff dust pool (`18/18` WASM tests pass).
- [x] **Auto-collapse street HUD, radar & Share/Photo** (`WO-033`, `#29`): sleek 46 px `#streetHud` pill + `110×110` corner compass/radar (clears BR-02 wheels/plate), clickable Passport drawer (`Go` + 2-click Reset), Copy Link & Photo PNG, `style.css` `#bar` overlap fixed.

#### Tier 3B: Inspired by `blendi/manhattan` (MIT) — **DONE (`WO-035`–`WO-038`, Spec `#31`)**
- [x] **Auto-Rickshaw Pilgrim Fare Shift** (`WO-035`, `d46fc56`, `#32`; `WO-038`, `#35`): 8 real Bodh Gaya routes, `comfort = 100` scoring, mid-ride `easy-brake`/`slow-zone` bonus promises, clamped `localStorage` records, `#fareStrip` bar, 3D→screen `#farePin` waypoint with safe-zone culling (`18/18` tests pass).
- [x] **Anti-ghost traffic & bump recoil** (`WO-036`, `9babb26`, `#33`): `setPlayerObstacle()` yield hook in `js/traffic/sim.js` (verified `v.an` heading & front-axle midpoint coords) + 2D OBB-vs-circle recoil (`11/11` tests pass).
- [x] **Material-specific procedural footsteps** (`WO-037`, `5b6e397`, `#34`): two-stage heel+toe 38 ms Web Audio footsteps for Falgu `sand`, courtyard `stone`, `grass`, paved `road`, and dusty `dirt` (`13/13` tests pass).
- [x] **`U` Activities quick-launch menu** (`WO-038`, `#35`): glass modal with search & 5 category pills (`All`, `Jobs`, `Pilgrimage`, `Rides`, `Views`), launching Pilgrim Shift, route picks, East Gate Walk, Falgu Sandbar Cruise, Golden Lotus Roof Hunt, Dawn & Evening tours.

#### Tier 4A: Complete Mahabodhi Temple Complex (UNESCO 1056) & Approach Corridor — **DONE (`WO-039`–`WO-041`, Spec `#36`)**
- [x] **All 7 Sacred Weeks shrines & Muchalinda Naga Buddha** (`WO-039`, `5e50583`, `#37` + `WO-041b`): Vajrasana gilded rail & butter-lamp ring, Animeshlochana Chaitya, exact `16.2×1.15×0.9 m` Ratnachakrama / Jewel Walk w/ 18 carved lotuses, Ratnaghar Chaitya, Ajapala Nigrodha pillar, **Muchalinda Sarovar** (`786.5, -370.9`, exact `water.parquet` centroid, `4,614 m²`) central 7-hooded cobra Naga Buddha + ghat + 18 floating lotuses, Rajayatana tree shrine, 2 East shoe/security pavilions (`8,217` tris, `3` draw calls).
- [x] **Mahabodhi East Approach Corridor & Indian pilgrim stalls** (`WO-040`, `ab44db8`, `#38`): geometric sandstone paver lane (`east 864..936`), 14 staggered stalls (marigold/incense, chai/momo, beads/book/thangka), 4 striped barricades, `"MAHABODHI TEMPLE"` archway, 2 e-rickshaws + 2 bikes, 5 glowing lantern/marigold festoon strings, 24 bollards + 6 planters (`23,244` tris, `3` draw calls).
- [x] **Wired + `U` Activities + `CITY.bare` corridor clearing** (`WO-041`, `#39`): added **Walk the Seven Weeks**, **Mahabodhi Corridor (Dusk)**, and **Muchalinda Naga Buddha** in `activities.js`; raw courtyard spawn in `street-mode.js`; `CITY.bare` clears trees over the East Corridor.
- [x] **Clear the 2 tiny Overture auto-houses inside East Corridor + sync all 5 stale `[790, 330]` pond refs** (`WO-042`, `#41`; `WO-043`, `#42`) — East Corridor lane now 100% open and verified at dusk (`19:18`)!

#### Tier 4B: Audit Quick-Wins Blitz — **DONE (`WO-042`–`WO-044`, Spec `#40`)**
- [x] Sync stale Muchalinda refs, clear East Corridor auto-houses & Great Buddha × Daijokyo overlap (`0` overlaps across 23 `PLOTS`), guard `sim.js` 22 s override, Bihar `TUK` palette, `lotuses.js` `moving()`, bump thud, mute, `lang="hi"`, Devanagari boot font, `dialog#about`, Driver Stats UI.

#### Tier 4C: Ground-Level Realism & Feel — **DONE (`WO-045`–`WO-047`, Spec `#44`)**
- [x] **Bilingual archway sign, corridor shadows & BR-02 BG rickshaw polish** (`WO-045`, `#45`): Devanagari + English `CanvasTexture` (`महाबोधि मंदिर · MAHABODHI TEMPLE · UNESCO`) on both archway faces, corridor static sun shadows, `BR-02 BG 1056` yellow commercial plate, spinning wheels w/ crossed lug bars, steering front fork/wheel, dusk headlight cone beam, soft ground contact-shadow AO blob, `isMuted` footsteps wiring & Drive-only `triggerHorn()`.
- [x] **Muchalinda depth (`WL = -1.6`), shrine shadows & Rapier landmark/ramp colliders** (`WO-046`, `#46`): island plinth base `-2.0`, 8 ghat steps descending into `-1.65`, 18 floating lotuses flush at `-1.59..-1.44`, static sun shadows for stone + gilt shrines, `makeRampBox()` + `addStaticRamp()` + 15 `STATIC_COLLIDERS` (`physics.test.mjs` **18/18 pass**).
- [x] **CC0 PBR ground normal maps, wet-asphalt rain sheen & Great Buddha uplight** (`WO-047`, `#47`): Poly Haven 1K `dirt_nor.jpg` + `paver_nor.jpg` (branchless top-level `texture2D`, inverse-rotated tangent normals), inverted `uWet` rain sheen fixed (`LAMP_GLINT` + `ROAD_FS` verified live in Rain at dusk!), parameterized `uplightHeight`/`uplightStrength` in `glb.js` (`greatBuddhaGlb` tuned to `26.0 / 0.42`).

#### Tier 4D: Polish, Road/River Minimap, Mobile Touch, Settings Drawer & Cold URL Deep-Links — **DONE (`WO-048`–`WO-051`, Spec `#48`)**
- [x] **East Corridor clearing, stepped bridge ramp & cold deep-links** (`WO-048`, `#49`): extended `PLOTS` east `936 → 950` (gabled house behind archway removed), 7-step sandstone bridge ramp + cheek walls matching Rapier collider, `?at=` / `?h=` / `?hour=` cold deep-links honored without auto-fly override.
- [x] **Safe Drive→Walk step-out & mobile input hook** (`WO-049`, `#50`): `pickSafeExit()` (right 1.9 m → left → behind → wider → fallback, avoiding Rapier boxes & ponds), `mergeWalkInput()` / `mergeDriveInput()` / `setMobileInput()` (**25/25 `street-mode` tests pass**).
- [x] **Live road/river minimap, mobile touch controls, Settings drawer & polish** (`WO-050`, `#51`; `WO-051`): pure `minimap-data.js` (**12/12 tests pass**), retina `132×132` heading-up road + Falgu River + pond + corridor minimap, virtual thumbstick + Horn/Brake/Sprint buttons (`bottom: 222px` clear of minimap), `⚙` Settings/Quality drawer (`Low`/`Balanced`/`High` default active + touch mode toggle), `user-select: none` on HUD chrome/sliders, and ramp-side lamp posts nudged outside cheek walls (`TZ ± 4.5`).

#### Tier 5A–5C: Living Soundscape, Pilgrim NPCs, Dusk Atmosphere & Showcase Release — **DONE (`WO-052`–`WO-057`)**
- [x] **Procedural Bodh Gaya ambient soundscape** (`WO-052`, `84de2d7`, `#53`): dawn/day koel & bird chorus, Tibetan/Buddhist chanting fifths drone, and East Approach Corridor market murmur (all gated on `CITY.extras === 'bodhgaya'`, zero recordings).
- [x] **Waving pilgrim NPCs & golden drop-off beacon** (`WO-053`, `84de2d7`, `#54`): 8 waiting passenger figures matching `FARE_ROUTES` attire with bob/wave animation, amber pickup halos, and glowing pulsing golden drop-off ring + rising light column (`fare-world.js`).
- [x] **Dusk lantern pools & golden incense motes** (`WO-055` + `WO-057`, `24e5a80`, `#56`): 21 warm additive ground lantern pools driven by scene-wide `G.uNight` + 220 drifting golden winter incense motes (`atmosphere.js`).
- [x] **Settings volume slider & `DATA.md` credits** (`WO-056`, `24e5a80`, `#57`): persisted `0–100%` sound volume slider inside `⚙` Settings + Poly Haven, CMA `1935.146`, Overture `places`, Open-Meteo, and Rapier attributions.
- [x] **Showcase `README.md` & fresh `docs/screenshots/`** (`corridor-dusk.png`, `archway-day.png`, `east-gate-ramp.png`, `great-buddha-dusk.png`, `muchalinda-pond.png`), **`130/130` Node + WASM tests pass**.
- [ ] *(Optional nice-to-have `#55`)* Smooth-normal `Lathe`/`Tube` sculpt upgrade for Muchalinda Naga Buddha (current figure is verified flush on `WL = -1.6` with plinth base `-2.0`, 8 ghat steps, and 18 floating lotuses).

#### Tier 3C: Pinnacle Showcase *(optional, ~2–4 weeks)*
- [ ] **Hero 3DGS `.spz` precinct** via `sparkjsdev/spark` (WebGL2, inside existing Three.js scene) paired with invisible Rapier collision mesh — only for Mahabodhi inner courtyard / Great Buddha plaza from legally captured multi-angle video or open scans.
- [ ] **Opt-in WebGPU/TSL branch** (`@takram/three-atmosphere` + `@takram/three-clouds`, wet-road puddle SSR, parallax interior windows) only after Tier 2 ships.

## Non-goals & Guardrails

- Commercial monetization, ads, or proprietary brand logos (do not ship Google/Mapbox/Esri scraped imagery or copyrighted shop branding).
- Replacing the core engine with Google Photorealistic 3D Tiles (ToS §3.2.3 bans caching/deriving models; India quota caps at 7k free monthly Enterprise events then `$3.30/1k`).
- Whole-city 3DGS built from single-pass drone/YouTube flyovers (shatters at 30–45° off-path or street level).
- Premature full-engine WebGPU/TSL rewrite before Tier 2 ships.
- Real-time multiplayer or interior walkthroughs of every monastery.
