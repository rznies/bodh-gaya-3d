# Architecture Decision Records

Each ADR logs one settled decision so new sessions do not re-litigate it.

## ADR-001: Stay non-commercial with strict license separation (2026-12-26)
- **Decision:** Treat the project as personal, non-commercial. Accept CC BY-NC / CC BY-NC-SA sources where helpful, keep every asset's attribution in `SOURCES.md` and `CITY.credits`, and separate code (`MIT`) from `data/` (`ODbL 1.0` + CC datasets).
- **Why:** Unlocks GlobalBuildingAtlas heights and FABDEM without paying for commercial licenses, while keeping public hosting (GitHub Pages/Vercel) legally clean.
- **Rejected:** Mixing CC BY-SA 4.0 and CC BY-NC-SA 4.0 inside a single combined texture/file (share-alike conflict). Keep DEM, textures, and vector tiles as distinct layers.

## ADR-002: Generate 10x10 km (`--size 10`) on UTM Zone 45N (2026-12-26)
- **Decision:** Run `pipeline/init.py` with `--lat 24.696 --lon 84.986 --size 10 --drive left --time-zone Asia/Kolkata` (`EPSG:32645`).
- **Why:** `init.py` rounds `--size` up to 5 km multiples (`ceil(size / 5) * 5`). A 2x2 tile grid (10x10 km) fits Mahabodhi Temple, Great Buddha, all monasteries, Magadh University, Falgu River bend, and Sujata Stupa with room for clean flight loops.
- **Rejected:** `--size 6` (silently rounds up to 10 km anyway); `--size 5` (crops outskirts and Sujata Stupa approach); `--size 25` (untested memory footprint).

## ADR-003: Keep flat `y = 0` engine; fake the 5 m sunken Mahabodhi courtyard locally (2026-12-26)
- **Decision:** Leave `flyaroundbkk`'s flat-ground pipeline unchanged. Represent the Mahabodhi Temple Complex's UNESCO-documented ~5 m sunken level with retaining walls, descending stairs, and terraced circumambulation inside the hero landmark geometry.
- **Why:** Verified Copernicus GLO-90 relief over the 4x4 km town core is only **12 m** (118-130 m). Rewriting workers, traffic, shadows, and water for global DEM elevation is high risk for minimal visual gain.
- **Rejected:** Global terrain mesh ingestion before V1. Revisit only if expanding NE to Dungeshwari Hills.

## ADR-004: Skip `pipeline/build.py --photos` (Maxar Open Data) (2026-12-26)
- **Decision:** Build base ground textures from Copernicus Sentinel-2 L2A (10 m), then add procedural dust/brick/sandbar detail in `js/shade/ground.js` and tight paved plazas around hero precincts.
- **Why:** Programmatic check of all 55 Maxar Open Data events returned **0 Bodh Gaya hits** (closest: `Nepal-Floods-Sept-2024` stopping at `26.35°N`, ~185 km north). OpenAerialMap also returned **0 hits**.
- **Rejected:** Scraping Esri/Google/Mapbox/Bing satellite tiles (prohibited by ToS). Optional SkyFi purchase remains deferred to Stretch.

## ADR-005: Hybrid landmark pipeline: `js/build.js` + Blender/GLB only for hero sculptures (2026-12-26)
- **Decision:** Build the 8-12 national monasteries, Sujata Stupa, chortens, railings, and votive stupas procedurally with `js/build.js` (`box`, `loft`, `rod`). Use Blender + Draco-compressed `.glb` (via vendored matching `GLTFLoader` + `DRACOLoader`) for Mahabodhi Temple hero ornament/Bodhi Tree and the 25 m Great Buddha Statue if `js/build.js` cannot hit visual bar.
- **Why:** Procedural JS stays tiny, integrates natively with `lmshade.js` night lighting and shadow maps, and compiles fast on Windows. Organic Buddha sculpture and multi-branch Bodhi Tree are far faster and sharper in Blender.
- **Rejected:** Bundling Trimble 3D Warehouse downloads (prohibited as "impermissible aggregation"), AI-hallucinated 1.7M-tri Meshy scans as final heroes, or hand-sculpting 12 monasteries in Blender before V1.

## ADR-006: Treat Falgu/Niranjana River as dry-season sandbar, not Bangkok floodwater (2026-12-26)
- **Decision:** Inspect `water.png` after Phase 1. Override water tint/roughness/mirror behavior (or layer a sandy riverbed mesh) so Falgu reads as a wide golden sandbar with a thin channel rather than a dark mirror river. Keep reflective still water strictly for Muchalinda Lotus Pond.
- **Why:** `water.py` flattens all mapped rivers to reflective `y = 0` water tuned for Bangkok's Chao Phraya, which breaks realism for Bodh Gaya.

## ADR-007: Use Esri World Imagery legally via OSM tracing to fix missing footprints (2026-12-26)
- **Decision:** When Phase 1 reveals missing monastery/temple footprints or heights, trace them upstream in OpenStreetMap (iD/JOSM) using the permitted Esri World Imagery layer, then re-run `pipeline/fetch.py`.
- **Why:** Raw OSM has only 339 buildings in the 4x4 km core (0 `height`, 1 `building:levels`). Tracing into OSM keeps the project clean under ODbL without baking proprietary tiles or maintaining a derivative local GIS database.

## ADR-008: Re-skin Bangkok hooks instead of rewriting core modules (2026-12-26)
- **Decision:** Override shop text via `CITY.words` (`js/words.js`), tune existing `monk(o, r)` spawn/hue in `js/traffic/wardrobe.js`, re-skin `js/bird/skin.js` to a Gaya `BR-02` auto-rickshaw, and isolate custom geometry under `js/extras/bodhgaya/`.
- **Why:** Minimizes merge risk against upstream `flyaroundbkk` and avoids re-implementing systems the engine already ships.

## ADR-009: Rapier WASM moving-carpet physics, lazy-loaded for Walk & Drive (2026-12-27)
- **Decision:** Vendor `@dimforge/rapier3d-compat@0.21.0` (`Apache-2.0`, single base64-WASM ES module) at `lib/rapier/rapier.mjs`, mapped as `"rapier"` in `index.html` and kept `external` in `tools/build.mjs`. Load it lazily on first `Walk` or `Drive` entry (zero startup cost for map/fly users). Stream static oriented cuboid building colliders in a moving radius around the player from `hooks.cell` (`D.a`/`D.b`).
- **Why:** Delivers true Rust/WASM rigid-body collisions, capsule walking, and spring-damped vehicle suspension against all 31,677 Bodh Gaya buildings without rewriting the WebGL2 renderer or slowing initial load.
- **Rejected:** Loading 31k static colliders globally at boot (wasted RAM/CPU); bundling Rapier directly into `main.js` (adds ~2.5 MB to initial page parse).
