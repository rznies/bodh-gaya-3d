# Goals: 3D Bodh Gaya

Personal, non-commercial playable 3D browser model of **Bodh Gaya, Bihar, India** (`24.696°N, 84.986°E`), built on `flyaroundbkk`.

## Quality bar

The experience must **feel like Bodh Gaya**, not a stylized box town or generic city with swapped footprints: real road layout and junctions, real Bodh Gaya shop/hotel/monastery names and Devanagari/pilgrim signage, PBR stone/brick/dust materials, recognizable sacred silhouettes (Mahabodhi Temple complex, Bodhi Tree, Great Buddha Statue, national monasteries), dry-season Falgu/Niranjana golden sandbar mood, Indian left-hand traffic and auto-rickshaws, winter Bihar light, and grounded physics/interaction. Generic, blurry, or Thai-leaking defaults are a failure state.

## Milestones

### MVP (tracer bullet) — DONE (`WO-001`–`WO-002`)
- [x] Playable 10x10 km Bodh Gaya (`data/`, 16 base files / `5.27 MB`, 31,677 buildings, 21,084 Google 2.5D heights, 519k trees, 498 km roads).
- [x] Verified Overture footprint count, height split, Falgu River shape, and `lookup.py` coordinates recorded in `HANDOFF.md` and `LANDMARKS.md`.
- [x] Baseline desktop and mobile GPU screenshots verified via `tools/check.mjs --window`.

### V1 (recognizable Bodh Gaya) — MOSTLY DONE (`WO-003`–`WO-007`)
- [x] `js/city.js` tuned for winter pilgrimage season (`Asia/Kolkata`, `drive: left`, 18 `spots`, `tour`, opening flight loop, `credits`, `BR-02 BG` auto-rickshaw, boosted saffron/maroon monk ratio, `CITY.words` overrides).
- [x] 17 built landmarks live on cleared plots (CC0 Mint Mahabodhi GLB via `js/extras/bodhgaya/glb.js`, Great Buddha Statue, 13 monasteries/temples, Archaeological Museum, Amitabha Rotunda, Kalachakra Pavilion, Sujata Stupa) + static `index.html` cleanup.
- [ ] Fix runtime `#fly` button label in `js/page.js` (currently resets `"Fly the auto-rickshaw"` → `"Fly the tuk-tuk"`).
- [ ] Rebuild winter-season Sentinel-2 ground tile (`Nov–Mar` rank already in `pipeline/satellite.py`) and promote `g0*/g1*` to `data/`.
- [ ] Trace and build the 4 unmapped monasteries from OSM (Sri Lankan, Bangladesh, Cambodian, Metta Buddharam).
- [ ] Run `npm run check:windows` if Wine/MinGW become available (currently using native Windows Direct3D/ANGLE `--window` checks).

### V2: 100x Photorealism, Physics, Real Shops & Geography *(Active North Star)*
See [`RESEARCH_FINDINGS.md`](RESEARCH_FINDINGS.md) for verified builder patterns, exact local bottlenecks, and live Alexandria probe numbers.

#### Tier 1: Instant 10x Authenticity *(zero engine rewrite, ~3–5 days)*
- [ ] **Overture `theme=places` pipeline** (`pipeline/fetch.py` + `places.py` → `data/shops.json`) with `min_confidence >= 0.55`, spam blocklist, monastery category cleanup (e.g. fix `The Royal Butanese Temple` mis-tagged as `hindu_place_of_worship`), and provenance tags (`verified` / `estimated` / `procedural`).
- [ ] **Real Bodh Gaya shopfronts** (replace fake Bangkok-mapped strings in `js/mod/shopart.js` with real Bodh Gaya businesses, Devanagari + English signage, monastery-script gates, front-wall-faces-biggest-road placement check, ribbed shutters after dark).
- [ ] **Falgu/Niranjana dry sandbar override** (`js/shade/water.js` + sandy bed mesh with thin meandering channel; keep reflective mirror water strictly for Muchalinda Lotus Pond).
- [ ] **`glb.js` full PBR upgrade** (screen-space derivative TBN normal mapping without baked tangents + metallic/ORM decoding for gilded spire & bronze Buddhas; test CC0 Pala Buddha GLB for Great Buddha Statue).
- [ ] Finish V1 leftovers (`#fly` runtime label in `js/page.js`, winter Sentinel-2 rebuild, 4 missing OSM monasteries).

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
