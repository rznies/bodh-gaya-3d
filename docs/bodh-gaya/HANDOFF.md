# Handoff

Rolling snapshot (overwrite after each completed Work Order; keep concise).

## Current state (2026-12-27 — Tier 1 + Tier 2A + Tier 2B COMPLETE!)
- **Public repo:** `https://github.com/rznies/bodh-gaya-3d` (`origin`, branch `main-bodh-gaya` tracking `origin/main`).
- **Skills & workflow LIVE:** 17 `mattpocock/skills` (MIT) installed in `.agents/skills/`, **GitHub Issues (`--repo rznies/bodh-gaya-3d` — ALWAYS pass `--repo` because bare `gh` resolves to `upstream`!)** via `docs/agents/issue-tracker.md`, single-context `GLOSSARY.md` + `docs/bodh-gaya/DECISIONS.md` (`ADR-001`–`ADR-009`) via `docs/agents/domain.md`, and full operating manual in [`docs/bodh-gaya/WORKFLOW.md`](WORKFLOW.md).
- **Role split (HARD RULE — see [`WORKFLOW.md`](WORKFLOW.md#2-role-split-hard-rule)):**
  - **Architect (this assistant):** `grill-with-docs`, research, `to-spec`, `to-tickets`, Vibe prompts, heavy CLI runs (`fetch.py`/`build.py`/`npm run build`/`tools/check.mjs --window`), `code-review`, PNG inspection, `retro`, docs, `git commit`/`push`, and GitHub issue closeout. **Does NOT write production feature code.**
  - **Mistral 5 Flash `max` (`vibe.exe`):** Executes **one** scoped ticket per fresh run (`implement` + `tdd` + allowed files only) using `--model mistral-5-0-flash --thinking max --time-limit 1200 --max-turns 50 --auto-approve --trust`. Parallel sessions allowed ONLY on 100% disjoint files (max ~3 concurrent). Never commits, pushes, or picks scope.
- **WO-001 through WO-021 (ALL OF TIER 1 + TIER 2A + TIER 2B) COMPLETE, built (`dist/`), & visually verified:**
  - `data/`: 16 base files + `shops.json` (**`742` real Bodh Gaya Shops**, `74` Buddhist monasteries/temples, Overture `2026-12-16.0`) + winter `Feb 2023 + Mar 2024` Sentinel-2 `g0*/g1*` (`0.0%` cloud, `missing before fill: 0.00%`) + `mahabodhi-temple.glb` (`4.0 MB`, CC0 1.0) + `data/pbr/` (Poly Haven CC0 1K `sandy_gravel_02` + `concrete_pavers`, `2.4 MB`).
  - `lib/`: `three@0.170.0` + `lib/jsm/` `GLTFLoader` (`MIT`) + **`lib/rapier/rapier.mjs`** (`@dimforge/rapier3d-compat@0.21.0`, `Apache-2.0`, lazy-loaded external — **0 boot bytes for map/fly!**).
  - **17 built landmarks + 18 `CITY.spots` + 700+ searchable places** (`places.json` + `shops.json`).
  - **Tier 2B (`Spec #14`):**
    - `WO-018` (`e5078b6`, `#15`): Rapier WASM moving-carpet oriented cuboid collider streamer (`physics.js`, **10/10 real WASM tests green**).
    - `WO-019` (`#16`): Playable **`Walk`** (`G`, dynamic capsule `1.65 m`, Sprint, head-bob, building collision sliding) + **`Drive`** (`V`, dynamic auto-rickshaw chassis, 4-corner raycast spring-damped suspension, steering/brake/horn) via `controls.pilot`, `Esc` returns to map (**11/11 real WASM tests green**).
    - `WO-020` (`a8c3e4f`, `#17`): Concrete **electric poles + crossarms + sagging black catenary wires** along town roads outside `PLOTS` (GPU-verified at `420, 30`).
    - `WO-021` (`3da0909`, `#18`): Softened PBR dirt tint (`vec3(1.06, 1.00, .88)`), Bihar `PAINT` sync, `buddhist` in `SACRED` bell regex.
  - **Build & GPU verification:** `npm run build` clean (`dist/js/main.js` `1.27 MB` + `dist/lib/rapier/rapier.mjs` copied); `tools/check.mjs --window` passed **`good`** (`desktop 7 s / flew 59 m`, `phone 5 s / flew 67 m`, **`22 data files read`**, 0 errors).

## Minor Backlog
- In `js/ui.js:437`, call `street.leave()` unconditionally on `Esc` (not gated on `streetOn()`) so `Esc` also cancels a *first-time* WASM load mid-flight.
- **Tier 2C:** `polygon-clipping` raised sidewalks + unpaved Bihari shoulders (HeiGIT), chai stalls/parked bikes, 4 unmapped OSM monasteries (Sri Lankan, Bangladesh, Cambodian, Metta Buddharam), CC0 Pala Buddha Great Buddha test, deeper ~5 m Mahabodhi sunken courtyard stairs.
- **Tier 3:** Hero 3DGS `.spz` precinct (`sparkjsdev/spark`) or opt-in WebGPU/TSL branch (`@takram/three-atmosphere` + `@takram/three-clouds`).

## Next Action (Start Here in a New Conversation)
Live-playtest **`Walk` (`G`)**, **`Drive` (`V`)**, and **`Fly` (`F`)** at `http://127.0.0.1:8000/`, then choose **Tier 2C** (sidewalks + 4 OSM monasteries + Pala Buddha) or **Tier 3** (3DGS hero / WebGPU branch) via `grill-with-docs` + `to-spec` + `to-tickets`!

## Milestone log
- `2026-12-26`: Research, live coverage audit, ADRs, `AGENTS.md` + `docs/bodh-gaya/` created.
- `2026-12-26`–`2026-12-27`: `WO-001`–`WO-007` (`02f74a4`: 17 landmarks, 18 spots, CC0 Mahabodhi GLB).
- `2026-12-27`: `3cbd1bb` (`RESEARCH_FINDINGS.md`), `23cf291` (17 `mattpocock/skills` + `WORKFLOW.md` + `GLOSSARY.md`), `da3cad8` (role split), `cdae5d1` (`--repo rznies/bodh-gaya-3d`).
- `2026-12-27`: **Tier 1 (`Spec #2`):** `WO-008` `e3a9229`, `WO-012` `cc4b4e8`, `WO-010` `8074b06`, `WO-009` `14f11a2`, `WO-011` `920cf45`.
- `2026-12-27`: **Tier 2A (`Spec #8`):** `WO-013` `a401322`, `WO-015` `bbec39e`, `WO-016` `d84e36d`, `WO-017` `b83dd50`, `WO-014` `5058091`.
- `2026-12-27`: **Tier 2B (`Spec #14`):** `WO-021` `3da0909`, `WO-020` `a8c3e4f`, `WO-018` `e5078b6`, `WO-019` (`Walk` + `Drive` Rapier modes + docs closeout).
