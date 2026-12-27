# Agents

Playable 3D Bodh Gaya built on `flyaroundbkk` (`main` base commit `d8bcd56`). Role split: senior architect owns scope, ADRs, spatial truth, and screenshot review; scoped coding agent executes one active Work Order at a time.

## Start here (context pointers)

1. **State & active ticket:** Read [`docs/bodh-gaya/HANDOFF.md`](docs/bodh-gaya/HANDOFF.md) at the start of every session and update it before finishing a Work Order.
2. **Operating manual & skill routing:** Read [`docs/bodh-gaya/WORKFLOW.md`](docs/bodh-gaya/WORKFLOW.md) to know which skill runs when, who owns it (Architect vs Mistral Vibe CLI), and the mandatory verification gate.
3. **Scope & done criteria:** Read [`docs/bodh-gaya/GOALS.md`](docs/bodh-gaya/GOALS.md) when judging V1 vs V2 (`Tier 1`–`Tier 3`) vs out-of-scope work.
4. **Photorealism, physics & shop research:** Read [`docs/bodh-gaya/RESEARCH_FINDINGS.md`](docs/bodh-gaya/RESEARCH_FINDINGS.md) before planning or coding `WO-008+` (do not redo this research).
5. **Architecture choices:** Read [`docs/bodh-gaya/DECISIONS.md`](docs/bodh-gaya/DECISIONS.md) before changing tile size, terrain model, river treatment, asset loading, or licensing boundaries.
6. **Datasets, licenses & credits:** Read [`docs/bodh-gaya/SOURCES.md`](docs/bodh-gaya/SOURCES.md) before adding external data, imagery, 3D models, photos, or editing `CITY.credits`.
7. **Landmark coordinates & plots:** Read [`docs/bodh-gaya/LANDMARKS.md`](docs/bodh-gaya/LANDMARKS.md) before placing, clearing, or editing any landmark or monastery.
8. **Upstream engine workflows:** Read `.claude/skills/fly-around-city/SKILL.md` (and `references/landmarks.md`, `references/before-you-share.md`) when authoring landmarks, running visual checks, or preparing a public deploy.

## Agent skills

Project skills from `mattpocock/skills` (MIT) are installed under [`.agents/skills/`](.agents/skills/). Follow [`docs/bodh-gaya/WORKFLOW.md`](docs/bodh-gaya/WORKFLOW.md) for when to load each one.

### Issue tracker

GitHub Issues on `rznies/bodh-gaya-3d` (`origin`) via `gh` CLI. See [`docs/agents/issue-tracker.md`](docs/agents/issue-tracker.md).

### Domain docs

Single-context: `GLOSSARY.md` at repo root + ADRs in `docs/bodh-gaya/DECISIONS.md`. See [`docs/agents/domain.md`](docs/agents/domain.md).

## Unwritten repo gotchas

- **Coordinate flip:** `js/city.js`, `pipeline/lookup.py`, and `js/extras/<city>/page.js` use `[east, north]` metres from `CITY.origin`. Three.js and `tools/check.mjs --at` use `[x, z]` with **`z = -north`**. Verify every new placement with a `--at` screenshot.
- **Windows PowerShell:** Chain commands with `;` (never `&&`). Quote paths with spaces behind `&`.
- **Side-by-side workspace:** Iterate under `.work/bodh-gaya/try/` (`--js` and `--out`) and keep tracked Bangkok `data/` and `js/city.js` untouched until promotion.
- **Tile size rounding:** `pipeline/init.py` rounds `--size` up to 5 km multiples (`ceil(size / 5) * 5`). Use `--size 5` (1x1) or `--size 10` (2x2), never expect 6 km.
- **Pure-worker rule:** `js/extras/<city>/ground.js` runs inside Web Workers. Export plain numbers/functions only (zero `three.js` or DOM imports).
- **No bundled GLTF loader:** `lib/` ships `three.module.min.js` and `earcut.js` only. Procedural architecture uses `js/build.js`; importing `.glb` meshes requires vendoring matching `GLTFLoader` (and `DRACOLoader` if compressed).
- **Existing hooks before rewriting:** `js/words.js` accepts `CITY.words` overrides for Thai shop text; `js/traffic/wardrobe.js` already implements `monk(o, r)` (adjust spawn rate and robe hue rather than rebuilding monks from scratch).
- **Windows shader gate:** After editing any file under `js/shade/` or `js/lmshade.js`, run `npm run check:windows`. Keep `texture2D`/`dFdx` out of branches and loops (use `textureLod`), and keep each shader compile under 3 seconds.
- **License boundary:** Use open/approved sources from `docs/bodh-gaya/SOURCES.md` only. Never extract or cache imagery, tiles, or 3D geometry from Google Maps/Earth/Street View, Esri, Mapbox, Bing/Azure, Apple Maps, or Trimble 3D Warehouse.

## Working rules

- Execute strictly the active Work Order in `docs/bodh-gaya/HANDOFF.md`. When blocked, stop and report the exact error and output instead of improvising around the spec.
- Work on branch `bodh-gaya` so upstream `main` stays clean.
- Run the Work Order's verification gate and paste exact stdout plus `git status -s` back for review.
