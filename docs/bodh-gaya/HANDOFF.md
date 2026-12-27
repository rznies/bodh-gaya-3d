# Handoff

Rolling snapshot (overwrite after each completed Work Order; keep concise).

## Current state (2026-12-27)
- **Public repo:** `https://github.com/rznies/bodh-gaya-3d` (`origin`, clean orphan `main` branch).
- **Vibe CLI rule (ALWAYS enforce):** Always pass `--thinking max` with `active_model = "mistral-5-0-flash"`, and use **`--time-limit 1200 --max-turns 50`** on coding WOs.
- **WO-001 through WO-005b COMPLETE & visually verified:**
  - `data/`: 16 base files (`5.27 MB`) + `data/models/mahabodhi-temple.glb` (`4.0 MB`, CC0 1.0, `check_glb.py` passed 2048×2048 PBR maps).
  - Vendored exact `three@0.170.0` `GLTFLoader.js` + `BufferGeometryUtils.js` in `lib/jsm/` (bundles cleanly via `tools/build.mjs`).
  - `js/extras/bodhgaya/glb.js`: promise-cached GLB loader with engine-native `mat()` shader (`COMMON + lit()`, hardware `SRGB8_ALPHA8`, top-level Windows-safe `texture2D`, `0.78 / 46 m` warm dusk uplight, matching `DEPTH` shadow caster).
  - All 4 `WO-005b` `--window` shots passed `good` in **`8-20 s`** with **zero shader/console errors**:
    - Mahabodhi GLB (`16:30`, `17:00`, `19:12` dusk) looks *dramatically* more realistic — carved brick & stone shikhara, 4 corner + 4 side shrines, carved railing base, Bodhi Tree, Vajrasana, 27 votive stupas, golden dusk uplight!
    - Vien-Giak's SE obstruction is a real multi-storey neighbour across the street outside its plot (`[380, 12, 444, 71]`). Shoot Vien-Giak from N/W in WO-006 rather than erasing real town buildings.
  - `README.md` + `DATA.md` + `docs/screenshots/{mahabodhi,mahabodhi-dusk}.png` + `load.jpg` updated.

## Active Work Order: WO-006 (Next — Option A: Final Monastery Set + Local Courtyard Garden Polish)

- Add **Sri Lankan, Bangladesh, Cambodian, and Metta Buddharam** monasteries + **Archaeological Museum** + **Kalachakra Ground** plaza polish.
- Add small perimeter trees/shrubs/lamps inside **Mahabodhi's** large sandstone courtyard corners so it feels lush rather than sparse.
- Optional: upgrade **Great Buddha Statue** via sculpted Blender GLB (when ready) + CC0 Cleveland Museum Pala Buddha inside the sanctum.
- After WO-006: **WO-007** = winter Sentinel-2 rebuild (`Nov-Mar`), `npm run build`, **`npm run check:windows`**, and final public polish.

## Milestone log
- `2026-12-26`: Research, live coverage audit, ADRs, `AGENTS.md` + `docs/bodh-gaya/` created.
- `2026-12-26`: `WO-001` complete (31,677 buildings, 21,084 Google 2.5D heights, 519k trees, 498 km roads).
- `2026-12-26`: `WO-002` + `WO-002b` complete (12 landmarks, `city.js`, Sentinel-2 two-orbit fix `missing before fill: 0.00%`).
- `2026-12-27`: `WO-003` complete (`boats: []`, `BR-02 BG` auto-rickshaw, saffron+maroon monks, `CITY.words`); published `faeb799`.
- `2026-12-27`: `WO-004` complete (sandstone Mahabodhi, Great Buddha polish, 6 monastery upgrades, winter Sentinel-2 rank, removed `docs/miami-day.jpg`); pushed `f9fcd23`.
- `2026-12-27`: `WO-005` + `WO-005b` complete (vendored `three@0.170.0` `GLTFLoader`, custom `COMMON + lit()` GLB shader + shadow caster, CC0 Mint Mahabodhi GLB live with dusk uplight, zero errors).
