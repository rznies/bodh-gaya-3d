# Handoff

Rolling snapshot (overwrite after each completed Work Order; keep concise).

## Current state (2026-12-27)
- **Public repo:** `https://github.com/rznies/bodh-gaya-3d` (`origin`, clean orphan `main` branch).
- **Vibe CLI rule (ALWAYS enforce):** Always pass `--thinking max` with `active_model = "mistral-5-0-flash"`, and use **`--time-limit 1200 --max-turns 50`** on coding WOs.
- **WO-001 through WO-006b COMPLETE & visually verified:**
  - `data/`: 16 base files (`5.27 MB`) + `data/models/mahabodhi-temple.glb` (`4.0 MB`, CC0 1.0, `check_glb.py` passed 2048×2048 PBR maps).
  - Vendored exact `three@0.170.0` `GLTFLoader.js` + `BufferGeometryUtils.js` in `lib/jsm/` (bundles cleanly via `tools/build.mjs`).
  - `js/extras/bodhgaya/glb.js`: promise-cached GLB loader with engine-native `mat()` shader (`COMMON + lit()`, hardware `SRGB8_ALPHA8`, top-level Windows-safe `texture2D`, `0.78 / 46 m` warm dusk uplight, matching `DEPTH` shadow caster).
  - **17 landmarks live** in `js/extras/bodhgaya/page.js` + `PLOTS` in `ground.js`: original 12 + **Archaeological Museum**, **Shechen Tibetan Temple + Institute**, **Mongolian Temple**, **Amitabha Foundation Rotunda**, and **Kalachakra Mandala Pavilion**.
  - **Mahabodhi courtyard garden (`WO-006` + `WO-006b`):** 4 sandstone-curbed corner lawn beds (`M.plain`, zero diagonal noise striping), 10 rounded trees seated at `y: 0.14`, and 14 enlarged amber walkway/corner lanterns (`0xffcf82`, `0.56×0.42×0.56`) verified crisp at both `16:30` and `19:12` dusk.
  - All 8 `WO-006` `--window` shots + 2 `WO-006b` re-shoots passed `good` (desktop + phone) with **zero shader/console errors**. Vien-Giak Vietnamese Pagoda reads cleanly from N/W (`409,-50,95,-35,20,9`).
  - `README.md` + `docs/screenshots/` updated (17 landmarks + 8 new/refreshed shots).
  - **Not yet mapped in Overture `building.parquet`:** Sri Lankan, Bangladesh, Cambodian, and Metta Buddharam monasteries need OSM tracing before adding `PLOTS` or geometry.

## Active Work Order: WO-007 (Final Ship & Polish Pass)

- Clean remaining pre-existing defaults: `index.html` metadata/fallback labels, minor Sujata Stupa (`0.5–1.2 m`) and Tergar (`1.7/6.5 m`) courtyard plot overhangs.
- Optional: rebuild winter-season Sentinel-2 (`Nov–Mar`) ground tile (`Remove-Item .work\bodh-gaya\satellite.npz`, rebuild, inspect `g1.webp`, promote `g0*/g1*` to root `data/`).
- Optional: test CC0 [Cleveland Museum of Art Pala Buddha](https://sketchfab.com/3d-models/1935146-buddha-calling-on-earth-to-witness-e33fc223cece454bb85f7c8756c3ac37) or sculpted Blender GLB for **Great Buddha Statue** via `glb.js`.
- Run `npm run build`, `npm run check`, and mandatory **`npm run check:windows`** shader gate; commit & push final release to `origin/main`.

## Milestone log
- `2026-12-26`: Research, live coverage audit, ADRs, `AGENTS.md` + `docs/bodh-gaya/` created.
- `2026-12-26`: `WO-001` complete (31,677 buildings, 21,084 Google 2.5D heights, 519k trees, 498 km roads).
- `2026-12-26`: `WO-002` + `WO-002b` complete (12 landmarks, `city.js`, Sentinel-2 two-orbit fix `missing before fill: 0.00%`).
- `2026-12-27`: `WO-003` complete (`boats: []`, `BR-02 BG` auto-rickshaw, saffron+maroon monks, `CITY.words`); published `faeb799`.
- `2026-12-27`: `WO-004` complete (sandstone Mahabodhi, Great Buddha polish, 6 monastery upgrades, winter Sentinel-2 rank, removed `docs/miami-day.jpg`); pushed `f9fcd23`.
- `2026-12-27`: `WO-005` + `WO-005b` complete (vendored `three@0.170.0` `GLTFLoader`, custom `COMMON + lit()` GLB shader + shadow caster, CC0 Mint Mahabodhi GLB live with dusk uplight, zero errors).
- `2026-12-27`: `WO-006` + `WO-006b` complete (5 new landmarks: Museum, Shechen, Mongolian, Amitabha Rotunda, Kalachakra Pavilion; Mahabodhi sandstone-curbed corner lawns, 10 trees, 14 dusk lamps; all `good` on desktop + phone).
