# Handoff

Rolling snapshot (overwrite after each completed Work Order; keep concise).

## Current state (2026-12-27 — Tier 1 COMPLETE!)
- **Public repo:** `https://github.com/rznies/bodh-gaya-3d` (`origin`, branch `main-bodh-gaya` tracking `origin/main`).
- **Skills & workflow LIVE:** 17 `mattpocock/skills` (MIT) installed in `.agents/skills/`, **GitHub Issues (`--repo rznies/bodh-gaya-3d` — ALWAYS pass `--repo` because bare `gh` resolves to `upstream`!)** via `docs/agents/issue-tracker.md`, single-context `GLOSSARY.md` + `docs/bodh-gaya/DECISIONS.md` via `docs/agents/domain.md`, and full operating manual in [`docs/bodh-gaya/WORKFLOW.md`](WORKFLOW.md).
- **Role split (HARD RULE — see [`WORKFLOW.md`](WORKFLOW.md#2-role-split-hard-rule)):**
  - **Architect (this assistant):** `grill-with-docs`, research, `to-spec`, `to-tickets`, Vibe prompts, heavy CLI runs (`fetch.py`/`build.py`/`npm run build`/`tools/check.mjs --window`), `code-review`, PNG inspection, `retro`, docs, `git commit`/`push`, and GitHub issue closeout. **Does NOT write production feature code.**
  - **Mistral 5 Flash `max` (`vibe.exe`):** Executes **one** scoped ticket per fresh run (`implement` + `tdd` + allowed files only) using `--model mistral-5-0-flash --thinking max --time-limit 1200 --max-turns 50 --auto-approve --trust`. Parallel sessions allowed ONLY on 100% disjoint files (max ~3 concurrent). Never commits, pushes, or picks scope.
- **WO-001 through WO-012 (ALL OF TIER 1) COMPLETE, built (`dist/`), & visually verified:**
  - `data/`: 16 base files + `shops.json` (`699` real Bodh Gaya Shops, `155 KB`, Overture `2026-12-16.0`) + winter `Feb 2023 + Mar 2024` Sentinel-2 `g0*/g1*` (`0.0%` cloud, `missing before fill: 0.00%`) + `mahabodhi-temple.glb` (`4.0 MB`, CC0 1.0).
  - **17 built landmarks live + 18 `CITY.spots` + 677 deduplicated searchable places** (`data/places.json` + `data/shops.json`).
  - **Real Bodh Gaya Shopfronts (`WO-011`):** 48/16 Devanagari+English sign slots painted onto `tBoard` via `Noto Sans Devanagari`, `pickFrontWall()` highest-class-road orientation (7/7 tests), branchless retail dusk dimming.
  - **Falgu Sandbar (`WO-009`):** organic braided golden sand + meandering trickle at `east ~1430 m`; Muchalinda Lotus Pond stays mirror-reflective; `#fly` label fixed in `js/ui.js:317` (`"Fly the auto-rickshaw"`).
  - **`glb.js` PBR (`WO-010`):** screen-space `dFdx`/`dFdy` TBN normal mapping (`-nTex.y`) + ORM roughness/metalness decoding (`ro >= 0.12`, top-level `texture2D`).
  - **Build & GPU verification:** `npm run build` clean (`dist/js/main.js` `1.24 MB`); `tools/check.mjs --window` passed `good` on landing view (`8 s` desktop / `6 s` phone, flight OK, 18 data files read), Mahabodhi PBR, Falgu Sandbar, and street-level `420, 30` (0 errors).

## Visual QA Backlog (Captured During Tier 1 Review)
- Foreground 21 m synthetic paving grid outside Mahabodhi wall (`d < 320 m`) → **Tier 2 #1 priority: CC0 PBR ground blend (`ambientCG`/`Poly Haven`)**.
- Two Bangkok-style drink coolers outside a shop on `420, 30` → swap `OUTSIDE` wares in `js/mod/signs.js` to chai stalls / clay matkas / fruit crates in Tier 2.
- Tiny green hyacinth mats + 1 wooden pier along Falgu sandbar edge (`js/river.js`) → hide when `CITY.dryRiver` is active.
- Mahabodhi finial albedo is dark bronze/steel (not bright gold) → optional warm-gold metallic tint in `glb.js`.
- `pipeline/shops.py`: 46 high-conf non-Latin monastery names (`วัดป่ามุจลินท์`, etc.) dropped because `common.en` was empty → fall back to `local` name if non-empty.
- 4 unmapped OSM monasteries (Sri Lankan, Bangladesh, Cambodian, Metta Buddharam) + CC0 Pala Buddha Great Buddha test.

## Next Action (Start Here in a New Conversation)
1. Run quick **`retro`** on Tier 1 + **`improve-codebase-architecture`** scan (one pass before Tier 2 physics/PBR lands).
2. Run **`grill-with-docs` for Tier 2** (CC0 PBR ground blend, South Asian brick side-wall shader, `polygon-clipping` sidewalks + Indian street furniture, Rapier WASM colliders + Walk/Drive/Fly modes, Open-Meteo live weather, Spatial Web Audio, Dungeshwari horizon hills) — use **`wayfinder`** only if Rapier collider architecture needs multi-session fog clearing.
3. Slice into disjoint parallel Mistral tickets (`WO-013+`) on `rznies/bodh-gaya-3d`.

## Milestone log
- `2026-12-26`: Research, live coverage audit, ADRs, `AGENTS.md` + `docs/bodh-gaya/` created.
- `2026-12-26`–`2026-12-27`: `WO-001`–`WO-007` complete (`02f74a4`: 17 landmarks, 18 spots, CC0 Mahabodhi GLB).
- `2026-12-27`: `3cbd1bb` (V2 goals + `RESEARCH_FINDINGS.md`), `23cf291` (17 `mattpocock/skills` + `WORKFLOW.md` + `GLOSSARY.md`), `da3cad8` (role split in `HANDOFF.md`), `cdae5d1` (`--repo rznies/bodh-gaya-3d` safeguard).
- `2026-12-27`: **Tier 1 COMPLETE (Spec `#2`):** `WO-008` `e3a9229` (`#3`, 699 real Shops), `WO-012` `cc4b4e8` (`#7`, winter Feb–Mar tiles), `WO-010` `8074b06` (`#5`, `glb.js` PBR), `WO-009` `14f11a2` (`#4`, `#fly` label + braided Falgu Sandbar), `WO-011` (`#6`, real Devanagari+English Shopfronts + `pickFrontWall`).
