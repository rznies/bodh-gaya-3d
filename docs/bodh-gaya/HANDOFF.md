# Handoff

Rolling snapshot (overwrite after each completed Work Order; keep concise).

## Current state (2026-12-27 — Tier 1 + Tier 2A COMPLETE!)
- **Public repo:** `https://github.com/rznies/bodh-gaya-3d` (`origin`, branch `main-bodh-gaya` tracking `origin/main`).
- **Skills & workflow LIVE:** 17 `mattpocock/skills` (MIT) installed in `.agents/skills/`, **GitHub Issues (`--repo rznies/bodh-gaya-3d` — ALWAYS pass `--repo` because bare `gh` resolves to `upstream`!)** via `docs/agents/issue-tracker.md`, single-context `GLOSSARY.md` + `docs/bodh-gaya/DECISIONS.md` via `docs/agents/domain.md`, and full operating manual in [`docs/bodh-gaya/WORKFLOW.md`](WORKFLOW.md).
- **Role split (HARD RULE — see [`WORKFLOW.md`](WORKFLOW.md#2-role-split-hard-rule)):**
  - **Architect (this assistant):** `grill-with-docs`, research, `to-spec`, `to-tickets`, Vibe prompts, heavy CLI runs (`fetch.py`/`build.py`/`npm run build`/`tools/check.mjs --window`), `code-review`, PNG inspection, `retro`, docs, `git commit`/`push`, and GitHub issue closeout. **Does NOT write production feature code.**
  - **Mistral 5 Flash `max` (`vibe.exe`):** Executes **one** scoped ticket per fresh run (`implement` + `tdd` + allowed files only) using `--model mistral-5-0-flash --thinking max --time-limit 1200 --max-turns 50 --auto-approve --trust`. Parallel sessions allowed ONLY on 100% disjoint files (max ~3 concurrent). Never commits, pushes, or picks scope.
- **WO-001 through WO-017 (ALL OF TIER 1 + TIER 2A) COMPLETE, built (`dist/`), & visually verified:**
  - `data/`: 16 base files + `shops.json` (**`742` real Bodh Gaya Shops**, `74` Buddhist monasteries/temples, Overture `2026-12-16.0`) + winter `Feb 2023 + Mar 2024` Sentinel-2 `g0*/g1*` (`0.0%` cloud, `missing before fill: 0.00%`) + `mahabodhi-temple.glb` (`4.0 MB`, CC0 1.0) + **`data/pbr/`** (Poly Haven CC0 1K `sandy_gravel_02` + `concrete_pavers`, `2.4 MB`).
  - **17 built landmarks + 18 `CITY.spots` + 700+ searchable places** (`places.json` + `shops.json`).
  - **Tier 2A visual leap (`Spec #8`):**
    - `WO-013` (`a401322`, `#9`): Falgu hyacinth/pier removed, gilded gold Mahabodhi finial tint verified, +16 non-Latin monasteries recovered (`35/35` Python tests green).
    - `WO-014` (`#10`): CC0 PBR ground blend live (`js/shade/ground.js` + `js/engine.js`) — 21 m synthetic grid completely gone!
    - `WO-015` (`bbec39e`, `#11`): Zero Bangkok `'fridge'` coolers outside shops; Bihar-gated ochre/terracotta plaster + `sunbake()` wall-foot dust & slab bands.
    - `WO-016` (`d84e36d`, `#12`): Key-free Open-Meteo live weather sync (`9/9` Node tests green, skipped on `?still`/`?w=`) + 3-partial bronze temple bell chimes within 550 m of sacred spots.
    - `WO-017` (`b83dd50`, `#13`): Layered **Dungeshwari (Pragbodhi) Hills** (140 m main ridge + 95 m spur) NE across the Falgu Sandbar.
  - **Build & GPU verification:** `npm run build` clean (`dist/js/main.js` `1.25 MB`); 4-shot GPU `--window` sweep (`788,233`, `420,30`, `1430,195`, `1800,-150` NE `-45°`) passed **`good`** on desktop + phone (**`20 data files read`**, 0 errors).

## Minor Polish Backlog (Captured During Tier 2A Review)
- Slightly tone down PBR dirt warm tint in `js/shade/ground.js` (`vec3(1.18, 1.03, .80)` → `vec3(1.06, 1.00, .88)`) so bare open earth matches winter Sentinel-2 soil even more subtly.
- Sync `js/mod/signs.js` `PAINT` array with Bihar `house_paint()` palette in `js/shade/low.js`.
- Check `js/mod/sound.js` `SACRED` regex (`buddhist` currently not matched — misses `Daijokyo Buddhist House`).
- 4 unmapped OSM monasteries (Sri Lankan, Bangladesh, Cambodian, Metta Buddharam) + CC0 Pala Buddha Great Buddha test.

## Next Action (Start Here in a New Conversation)
1. Run **`wayfinder`** or **`grill-with-docs` for Tier 2B** (physics & ground-level exploration):
   - `@dimforge/rapier3d-compat` WASM "moving carpet" static colliders near the player
   - **3 playable modes:** Walk (`1.65 m`), Drive (ground auto-rickshaw), Fly (existing `BR-02 BG`)
   - `polygon-clipping` raised sidewalks / curb returns + concrete electric poles with sagging black catenary wires + chai stalls / parked bikes
   - Deeper ~5 m Mahabodhi sunken courtyard stairs & carved 2–3 m river bank drop
2. Also decide whether to start **Tier 3** (hero 3DGS `.spz` precinct via `sparkjsdev/spark` or opt-in WebGPU/TSL branch).

## Milestone log
- `2026-12-26`: Research, live coverage audit, ADRs, `AGENTS.md` + `docs/bodh-gaya/` created.
- `2026-12-26`–`2026-12-27`: `WO-001`–`WO-007` complete (`02f74a4`: 17 landmarks, 18 spots, CC0 Mahabodhi GLB).
- `2026-12-27`: `3cbd1bb` (V2 goals + `RESEARCH_FINDINGS.md`), `23cf291` (17 `mattpocock/skills` + `WORKFLOW.md` + `GLOSSARY.md`), `da3cad8` (role split), `cdae5d1` (`--repo rznies/bodh-gaya-3d`).
- `2026-12-27`: **Tier 1 COMPLETE (Spec `#2`):** `WO-008` `e3a9229`, `WO-012` `cc4b4e8`, `WO-010` `8074b06`, `WO-009` `14f11a2`, `WO-011` `920cf45`.
- `2026-12-27`: **Tier 2A COMPLETE (Spec `#8`):** `WO-013` `a401322`, `WO-015` `bbec39e`, `WO-016` `d84e36d`, `WO-017` `b83dd50`, `WO-014` (CC0 PBR ground blend + docs closeout).
