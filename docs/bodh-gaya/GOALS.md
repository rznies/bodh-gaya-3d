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
- [ ] Trace and build the 4 unmapped monasteries from OSM (Sri Lankan, Bangladesh, Cambodian, Metta Buddharam).
- [ ] Test CC0 Pala Buddha GLB for Great Buddha Statue.
- [ ] Run `npm run check:windows` if Wine/MinGW become available (currently using native Windows Direct3D/ANGLE `--window` checks).

### V2: 100x Photorealism, Physics, Real Shops & Geography *(Active North Star)*
See [`RESEARCH_FINDINGS.md`](RESEARCH_FINDINGS.md) for verified builder patterns, exact local bottlenecks, and live Alexandria probe numbers.

#### Tier 1: Instant 10x Authenticity — **DONE (`WO-008`–`WO-012`, Spec `#2`)**
- [x] **Overture `theme=places` pipeline** (`WO-008`, `e3a9229`, `#3`) — `1,021` raw → `699` cleaned real Bodh Gaya Shops in `data/shops.json`, 32/32 Python unit tests green.
- [x] **Real Bodh Gaya shopfronts** (`WO-011`, `#6`) — 48/16 Devanagari + English sign slots, `pickFrontWall()` highest-class-road orientation (7/7 unit tests), branchless retail night dimming, 677 deduplicated searchable places in `js/spots.js`.
- [x] **Falgu/Niranjana dry sandbar override** (`WO-009`, `14f11a2`, `#4`) — organic braided golden sandbar + thin meandering trickle at `east ~1430 m`; Muchalinda Lotus Pond stays mirror-reflective; `#fly` label fixed.
- [x] **`glb.js` full PBR upgrade** (`WO-010`, `8074b06`, `#5`) — screen-space `dFdx`/`dFdy` TBN normal mapping + ORM metallic/roughness decoding verified on Mahabodhi day/dusk GPU checks.
- [x] **Winter `Nov–Mar` Sentinel-2 ground rebuild** (`WO-012`, `cc4b4e8`, `#7`).

#### Tier 2: Street-Level Photorealism & Physics *(~1–2 weeks)*
- [ ] **CC0 PBR ground blend** (`ambientcg-com` / `polyhaven-com` 2K packed dust, worn asphalt, cracked sandstone pavers, brick rubble, grass tufts replacing the 21 m synthetic grid in `js/shade/ground.js`; Sentinel-2 used only as low-frequency tint).
- [ ] **South Asian building shader & rooftops** (painted street-facing fronts, bare brick + grey RCC slab bands + rain streaks on side/rear walls, ribbed rolling shutters, tin/cloth awnings, instanced black water tanks, rebar stubs, dish antennas, wind-animated Tibetan prayer flags).
- [ ] **Clipped road junctions & Indian street furniture** (`polygon-clipping` raised sidewalks & curb returns, dusty unpaved Bihari shoulders via HeiGIT/OSM surface tags, zebra crossings, concrete electric poles + sagging black catenary wires, chai stalls, barricades, solar lamps, parked bikes/e-rickshaws).
- [ ] **Rapier WASM physics + 3 playable modes** (streaming static colliders near player: **Walk** at 1.65 m eye height, **Drive** auto-rickshaw/bike with suspension & horn, **Fly** existing `BR-02 BG` hovering auto-rickshaw).
- [ ] **Living atmosphere & spatial audio** (live `open-meteo-com` weather toggle, shared wind vector for flags/leaves/incense/dust, CC0 spatial Web Audio from `bigsoundbank-com` + procedural temple bells/chanting/traffic/footsteps).
- [ ] **Dungeshwari (Pragbodhi) horizon hills** + carved 2–3 m river bed depression + deeper ~5 m Mahabodhi sunken courtyard stairs.

#### Tier 3: Pinnacle Showcase *(optional, ~2–4 weeks)*
- [ ] **Hero 3DGS `.spz` precinct** via `sparkjsdev/spark` (WebGL2, inside existing Three.js scene) paired with invisible Rapier collision mesh — only for Mahabodhi inner courtyard / Great Buddha plaza from legally captured multi-angle video or open scans.
- [ ] **Opt-in WebGPU/TSL branch** (`@takram/three-atmosphere` + `@takram/three-clouds`, wet-road puddle SSR, parallax interior windows) only after Tier 2 ships.

## Non-goals & Guardrails

- Commercial monetization, ads, or proprietary brand logos (do not ship Google/Mapbox/Esri scraped imagery or copyrighted shop branding).
- Replacing the core engine with Google Photorealistic 3D Tiles (ToS §3.2.3 bans caching/deriving models; India quota caps at 7k free monthly Enterprise events then `$3.30/1k`).
- Whole-city 3DGS built from single-pass drone/YouTube flyovers (shatters at 30–45° off-path or street level).
- Premature full-engine WebGPU/TSL rewrite before Tier 2 ships.
- Real-time multiplayer or interior walkthroughs of every monastery.
