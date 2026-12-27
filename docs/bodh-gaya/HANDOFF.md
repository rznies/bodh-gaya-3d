# Handoff

Rolling snapshot (overwrite after each completed Work Order; keep concise).

## Current state (2026-12-27)
- **Public repo:** `https://github.com/rznies/bodh-gaya-3d` (`origin`, clean orphan `main` branch).
- **Vibe CLI rule (ALWAYS enforce):** Always pass `--thinking max` with `active_model = "mistral-5-0-flash"`.
- **WO-001 through WO-004 COMPLETE & visually verified:**
  - `data/`: 16 clean Bodh Gaya files (**5.27 MB** total); `docs/miami-day.jpg` removed.
  - All 7 `WO-004` `--window` shots passed `good` in `8-11 s`:
    - **Mahabodhi (`5,114` tris):** warm weathered sandstone, sandstone-capped outer wall, 4 axial walkways, tightened 27 votive stupas, Bodhi Tree root buttresses.
    - **Great Buddha (`2,978` tris):** dark hair/ushnisha cap, rounder shoulder drape, 16-petal lotus rim, red-granite plaza + 10 plinths.
    - **Burmese (`1,248` tris), Bhutanese (`548` tris), Indosan Nipponji (`678` tris), Chinese (`602` tris), Daijokyo (`800` tris), Vien-Giak Vietnamese (`1,566` tris):** all upgraded with courtyards, windows, gates, prayer flags, stupas, and hti rings; **all verified strictly inside `ground.js` cleared boxes**.
    - **Verified `CITY.words` live in screenshots:** `TEA & CHAI` and `SILK & SHAWLS` signs rendered naturally on local storefronts!
  - **Tiny defects noted for WO-005:**
    - Generated neighbour building sits closely in front of **Vien-Giak Vietnamese Temple** from SE camera (`409, -50`).
    - `pipeline/satellite.py` now has winter-month (`Nov-Mar`) preference, **not yet rebuilt** (rebuild only when ready for the ~12 min Sentinel-2 download).
    - **Biggest remaining quality jump:** sculpted **Blender `.glb`** hero assets for **Great Buddha Statue** and **Mahabodhi Temple** (plus optional CC0 [Cleveland Museum of Art Pala Buddha](https://sketchfab.com/3d-models/1935146-buddha-calling-on-earth-to-witness-e33fc223cece454bb85f7c8756c3ac37) inside sanctum).

## Active Work Order: WO-005 (Next — GLB Loader Seam + Vietnamese Angle + Final Monastery Set)

**Status:** Queued (awaiting user priority choice: sculpted Blender GLB pipeline vs remaining monasteries vs winter Sentinel-2 rebuild).
- Wire matching Three.js `GLTFLoader` (+ `DRACOLoader`) cleanly into `js/extras/bodhgaya/` with promise caching and proper disposal (per `threejs-asset-loading` pattern).
- Add Sri Lankan, Bangladesh, Cambodian, and Metta Buddharam monasteries + Archaeological Museum + Kalachakra Ground open-plaza polish.
- Inspect & clear/trim the overlapping neighbour footprint SE of Vien-Giak Vietnamese Temple.
- Re-run `python pipeline/build.py` (delete `.work/bodh-gaya/satellite.npz` only) to pick up matching winter Orbit B imagery.

## Milestone log
- `2026-12-26`: Research, live coverage audit, ADRs, `AGENTS.md` + `docs/bodh-gaya/` created.
- `2026-12-26`: `WO-001` complete (31,677 buildings, 21,084 Google 2.5D heights, 519k trees, 498 km roads).
- `2026-12-26`: `WO-002` + `WO-002b` complete (12 landmarks, `city.js`, Sentinel-2 two-orbit fix `missing before fill: 0.00%`).
- `2026-12-27`: `WO-003` complete (`boats: []`, `BR-02 BG` auto-rickshaw, saffron+maroon monks, `CITY.words`); published `faeb799` to `https://github.com/rznies/bodh-gaya-3d`.
- `2026-12-27`: `WO-004` complete (Mahabodhi sandstone/walkways/stupa clusters, Great Buddha polish, 6 monastery upgrades, winter Sentinel-2 rank, removed `docs/miami-day.jpg`).
