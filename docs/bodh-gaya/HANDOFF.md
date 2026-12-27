# Handoff

Rolling snapshot (overwrite after each completed Work Order; keep concise).

## Current state (2026-12-27)
- **Public repo:** `https://github.com/rznies/bodh-gaya-3d` (`origin`, branch `main-bodh-gaya` tracking `origin/main`).
- **Skills & workflow LIVE:** 17 `mattpocock/skills` (MIT) installed in `.agents/skills/`, configured for **GitHub Issues (`rznies/bodh-gaya-3d`)** via `docs/agents/issue-tracker.md`, single-context `GLOSSARY.md` + `docs/bodh-gaya/DECISIONS.md` via `docs/agents/domain.md`, and full operating manual in [`docs/bodh-gaya/WORKFLOW.md`](WORKFLOW.md).
- **Role split (HARD RULE — see [`WORKFLOW.md`](WORKFLOW.md#2-role-split-hard-rule)):**
  - **Architect (this assistant):** `grill-with-docs`, research, `to-spec`, `to-tickets`, Vibe prompts, heavy CLI runs (`fetch.py`/`build.py`/`npm run build`/`tools/check.mjs --window`), `code-review`, PNG inspection, `retro`, docs, `git commit`/`push`, and GitHub issue closeout. **Does NOT write production feature code.**
  - **Mistral 5 Flash `max` (`vibe.exe`):** Executes **one** scoped ticket per fresh run (`implement` + `tdd` + allowed files only) using `--model mistral-5-0-flash --thinking max --time-limit 1200 --max-turns 50 --auto-approve --trust`. Never commits, pushes, or picks scope.
- **WO-001 through WO-007 COMPLETE, built (`dist/`), & visually verified:**
  - `data/`: 16 base files (`5.27 MB`) + `data/models/mahabodhi-temple.glb` (`4.0 MB`, CC0 1.0, `check_glb.py` passed 2048×2048 PBR maps).
  - Vendored exact `three@0.170.0` `GLTFLoader.js` + `BufferGeometryUtils.js` in `lib/jsm/` (bundles cleanly via `tools/build.mjs` → `dist/js/main.js`, `1.23 MB`).
  - `js/extras/bodhgaya/glb.js`: promise-cached GLB loader with engine-native `mat()` shader (`COMMON + lit()`, hardware `SRGB8_ALPHA8`, top-level Windows-safe `texture2D`, `0.78 / 46 m` warm dusk uplight, matching `DEPTH` shadow caster).
  - **17 built landmarks live + 18 searchable `CITY.spots`** (added `burmese`, `museum`, `shechen`, `mongolian`, `amitabha`, `kalachakra` to `js/city.js`).
  - **Plot margins fixed (`WO-007`):** Tergar Monastery `[-109, 510, -28, 592]` (≥1.3 m margin) and Sujata Stupa `[1964, -71, 2047, 12]` (≥1.2 m margin on all 4 sides).
  - **Static `index.html` fallback cleaned:** Bodh Gaya title, description, aria-labels, credit line, auto-rickshaw copy, and load screen (engine selectors, `data-extras`, and `Kanit` link untouched).
  - **Build & GPU verification:** `npm run build` clean; `tools/check.mjs --window` passed `good` on default landing view (desktop `5 s`, phone `4 s`, flight test OK), Tergar, Sujata, and Burmese on native Windows Direct3D/ANGLE (`wine`/`mingw` not installed for `npm run check:windows`).
  - **Not yet mapped in Overture `building.parquet`:** Sri Lankan, Bangladesh, Cambodian, and Metta Buddharam monasteries need OSM tracing before adding `PLOTS` or geometry.

## Next Action (Start Here in a New Conversation)
Follow [`docs/bodh-gaya/WORKFLOW.md`](WORKFLOW.md) — **do NOT re-research** (read [`RESEARCH_FINDINGS.md`](RESEARCH_FINDINGS.md)) and **do NOT run `/wayfinder` for Tier 1** (fog is already cleared):
1. Load `.agents/skills/grill-with-docs/SKILL.md` and run a quick Tier 1 alignment session (`data/shops.json` schema, Devanagari/monastery shopfront rules, Falgu sandbar look, `glb.js` PBR scope).
2. Run `to-spec` → `to-tickets` to publish `WO-008`–`WO-012` as GitHub Issues on `rznies/bodh-gaya-3d`.
3. Execute each ticket one-by-one via Mistral Vibe CLI (`implement` + `tdd`), review with `code-review` + `tools/check.mjs --window`, update this file, commit & push.
4. Optional Tier 1 items from `GOALS.md`: runtime `#fly` label in `js/page.js`, winter Sentinel-2 ground rebuild, 4 missing OSM monasteries, CC0 Pala Buddha test for Great Buddha Statue.

## Milestone log
- `2026-12-26`: Research, live coverage audit, ADRs, `AGENTS.md` + `docs/bodh-gaya/` created.
- `2026-12-26`: `WO-001` complete (31,677 buildings, 21,084 Google 2.5D heights, 519k trees, 498 km roads).
- `2026-12-26`: `WO-002` + `WO-002b` complete (12 landmarks, `city.js`, Sentinel-2 two-orbit fix `missing before fill: 0.00%`).
- `2026-12-27`: `WO-003` complete (`boats: []`, `BR-02 BG` auto-rickshaw, saffron+maroon monks, `CITY.words`); published `faeb799`.
- `2026-12-27`: `WO-004` complete (sandstone Mahabodhi, Great Buddha polish, 6 monastery upgrades, winter Sentinel-2 rank, removed `docs/miami-day.jpg`); pushed `f9fcd23`.
- `2026-12-27`: `WO-005` + `WO-005b` complete (vendored `three@0.170.0` `GLTFLoader`, custom `COMMON + lit()` GLB shader + shadow caster, CC0 Mint Mahabodhi GLB live with dusk uplight, zero errors).
- `2026-12-27`: `WO-006` + `WO-006b` complete (5 new landmarks: Museum, Shechen, Mongolian, Amitabha Rotunda, Kalachakra Pavilion; Mahabodhi sandstone-curbed corner lawns, 10 trees, 14 dusk lamps; all `good` on desktop + phone).
- `2026-12-27`: `WO-007` complete (18 `CITY.spots`, Tergar & Sujata plot margins widened, `index.html` Bodh Gaya metadata/fallbacks, `npm run build` clean, default + Tergar + Sujata + Burmese GPU `--window` checks passed `good`).
