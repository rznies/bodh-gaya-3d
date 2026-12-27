# Handoff

Rolling snapshot (overwrite after each completed Work Order; keep concise).

## Current state (2026-12-27)
- **Public repo:** `https://github.com/rznies/bodh-gaya-3d` (`origin`, clean orphan `main` branch — no 261 MB Bangkok history or Maxar imagery).
- **Local remotes:** `origin` = `rznies/bodh-gaya-3d` · `upstream` = `pk-code-pk/flyaroundbkk` (read-only reference).
- **WO-001, WO-002, WO-002b, WO-003 COMPLETE & visually verified:**
  - Promoted Bodh Gaya data to root `data/` (**17 files, ~6.8 MB** incl. `trees2.webp`) and `.work/bodh-gaya/try/city.js` to root `js/city.js`.
  - **31,677 buildings** (`21,084` Google 2.5D heights), **498 km** roads, **519,182** trees, **154** water shapes (`9.1 km²`, river `Lilājān Nadi`, `boats: []` — barges removed!).
  - `g1.webp`: **100.0% real Sentinel-2 coverage** (`missing before fill: 0.00%`).
  - Auto-rickshaw re-skinned (`BR-02 BG` · `बिहार · BIHAR` · `बोध गया · BODH GAYA` + gold `ॐ` badge), monk spawn boosted (`0.14`) with saffron + Tibetan maroon robes, `CITY.words` pilgrim signage added.
  - Hero screenshots saved in `docs/screenshots/` (`overview.png`, `mahabodhi.png`, `great-buddha.png`, `sujata-stupa.png`, `tergar-monastery.png`, `royal-thai.png`) and `load.jpg`.
- **Vibe CLI rule (ALWAYS enforce):** Always pass `--thinking max` with `active_model = "mistral-5-0-flash"`.

## Active Work Order: WO-004 (Visual Polish Pass 2: Mahabodhi Sandstone, Votive Clusters, Winter Seam, Readme Hygiene)

**Owner:** Scoped executor (`Mistral 5 Flash max` via Vibe CLI, `--thinking max`).
**Allowed writes:** `js/extras/bodhgaya/page.js`, `js/city.js` (keep synced with `.work/bodh-gaya/try/city.js`), `pipeline/satellite.py` (optional winter-month preference).
**Do NOT touch:** `LICENSE`, `DATA.md`, `data/trees2.webp`, `js/shade/*` (unless explicitly approved for `check:windows`).

### Next targets
1. **Mahabodhi Temple (`js/extras/bodhgaya/page.js`):** Soften the zebra-like alternating stripes toward warm weathered sandstone (`#c99c6d` / `#b57f50` / `#a86f44`), pull the 27 votive stupas into tighter natural clusters closer to the temple base, add small sandstone walkways on east/north/south/west axes, and enrich the Bodhi Tree bark/roots slightly.
2. **Great Buddha (`js/extras/bodhgaya/page.js`):** Prepare `GLTFLoader` + `DRACOLoader` integration plan (or sculpt smoother shoulders/arms/halo/earlobes/robe folds in `js/build.js` before Blender GLB pass).
3. **Monastery detail pass:** Add windows/finials/porches to Chinese, Bhutanese, Indosan Nipponji, Daijokyo, Vietnamese, and Burmese temples (matching Tergar's quality jump).
4. **Sentinel-2 seasonal seam:** Prefer matching winter scenes (Nov–Mar) inside `pipeline/satellite.py` ranking so the 7.3% `45RTH` Orbit B strip matches `Feb 2023` / `Mar 2024` greenery.
5. **Repo hygiene:** Update `README.md` screenshots and commit + push cleanly to `origin main` after every verified Work Order.

## Milestone log
- `2026-12-26`: Research, live coverage audit, ADRs, `AGENTS.md` + `docs/bodh-gaya/` created.
- `2026-12-26`: `WO-001` complete (31,677 buildings, 21,084 Google 2.5D heights, 519k trees, 498 km roads).
- `2026-12-26`: `WO-002` + `WO-002b` complete (12 landmarks, `city.js`, Sentinel-2 two-orbit fix `missing before fill: 0.00%`).
- `2026-12-27`: `WO-003` complete (`boats: []`, `BR-02 BG` auto-rickshaw, saffron+maroon monks, `CITY.words`, Mahabodhi/Great Buddha/Sujata/Tergar upgraded); promoted to root `data/` + `js/city.js` and published to `https://github.com/rznies/bodh-gaya-3d`.
