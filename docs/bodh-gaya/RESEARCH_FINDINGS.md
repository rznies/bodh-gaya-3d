# Technical Research & Implementation Findings (2026-12-27)

Permanent engineering reference distilled from: (1) local repo & screenshot audit, (2) live Firecrawl Alexandria probes over Bodh Gaya, and (3) Exa research across GitHub open-source 3D cities, engineering blogs, and LinkedIn posts. **Do not redo this research in future sessions** — pull concrete specs directly into `WO-008+` work orders.

> Transparency note: Exa returned **0 indexed hits** on `x.com`/`twitter.com` for these queries; all external patterns below come from verified GitHub repos, LinkedIn posts, and author engineering writeups.

---

## 1. Local Repo Bottlenecks (Why Current Build Looks Stylized)

Baseline visual inspection (`final_step_10.png` on `HEAD 02f74a4`) shows the lighting stack is **already strong**:
- `js/engine.js`: 3-cascade shadows (`tS0/tS1/tS2`), custom `COMMON + lit()` light model (zero `THREE.Light`s), `tLoc` lightmap, `uCloud`, `uWet`/`uRain`/`uFlash`.
- `js/shade/sky.js`: Rayleigh/Mie atmospheric scattering + 3D volumetric cloud noise LUT.
- `js/shade/post.js` & `js/mod/lens.js`: half-res horizon AO, TAA, DoF, motion blur, bloom, halation, streak, eye adaptation, film grain.

**6 exact bottlenecks** holding back photorealism & authenticity:
1. **Ground (`js/shade/ground.js`):** Stretches blurry 10 m Sentinel-2 pixels (`tGround`) + synthetic 21 m plot grids near camera (`d < 320.`).
2. **Shops & Names (`pipeline/fetch.py`, `pipeline/places.py`, `js/mod/shopart.js`, `js/city.js`):** `fetch.py` **never downloads Overture `theme=places`**. `data/places.json` has only **58** places total. All 48 wide + 16 tall shop signs are hardcoded English replacements of Bangkok Thai strings via `CITY.words`.
3. **GLB Shading (`js/extras/bodhgaya/glb.js`):** Uses `mat()` + `GLB_FS` without **normal maps** (no baked tangents) or **metallic/ORM** channel decoding — Mahabodhi gilded finials and carvings stay flat/diffuse.
4. **Roads (`js/shade/road.js`):** Flat ribbons (`y + 0.04`) with procedural kerb striping. No clipped junction curb returns, no raised sidewalks/drains, no unpaved dusty Bihari shoulders, no poles/wires.
5. **Geography & Water (`js/shade/water.js`, `js/city.js`):** Falgu/Lilājān still renders as a glossy wave shader (`CITY.water = [0.22, 0.18, 0.13]`) instead of a dry golden sandbar with a thin channel. Global `y = 0` misses river bank drop (~2–3 m) and NE Dungeshwari Hills horizon silhouette.
6. **Physics & Modes (`js/bird/flight.js`):** Stylized gliding auto-rickshaw using `solid.top()` height checks only. No rigid-body collision mesh, no street-level walk or ground drive mode.

---

## 2. Live Bodh Gaya Data Audit (Firecrawl Alexandria, 2026-12-27)

Probe cost: **10 credits total** (`overturemaps-org/places/places_in_bbox` + `openstreetmap-org/places/map_bbox`; discovery & virtual-bash slicing = 0 credits).

| Source | Area Probed | Verified Live Count | Notes |
| --- | --- | --- | --- |
| `overturemaps-org/places/places_in_bbox` (`release: 2026-12-16.0`) | `24.685–24.705°N, 84.975–85.002°E` (~2.2×2.7 km core) | **100 real POIs on page 1 alone** (`ov_has_more: true`) | `hotel` (15), `buddhist_place_of_worship` (11), `religious_organization` (8), `restaurant` (5), `travel_service` (4), `hindu_place_of_worship` (4), `non_governmental_association` (3), `lodging`/`spa`/`resort`/`hospital`/`school`/`lodge`/`tour_operator`/`cafe` (2 each) |
| `openstreetmap-org/places/map_bbox` | Mahabodhi block `84.994–85.001, 24.692–24.699` | **46 elements total** | `name: 8`, `amenity: 4`, `tourism: 2`, `building: 6`, `surface: 1`, **`shop: 0`, `height: 0`, `levels: 0`, `lanes: 0`, `width: 0`, `opening_hours: 0`** |

**Verified Overture Places data dirt (must sanitize in pipeline):**
- **Good hits:** `Vietnam Buddha Vihara Bhumi` (`0.94`), `Hotel Star Bodh Gaya` (`0.99`), `Daijokyo Buddhist Temple` (`0.93`), `HDFC Bank` (`0.97`), `Dr Lal PathLabs` (`0.85`), `OYO 16395 Hotel G K Palace` (`0.85`), `Prajna Vihar School, Bodh Gaya` (`0.98`), `An Việt Nam Phật Quốc Tự` (`0.57`), `Nichiren Shu Tashozan Isshinji Temple` (`0.71`), `Combodian Buddhist Monastery` (`0.71`, typo in source).
- **Bad/misclassified hits:** `The Royal Butanese Temple` tagged `hindu_place_of_worship`; `JCB operator` tagged `grocery_store`; `Kamal Gahlaut AWPL Official` (`confidence: 0.17`); `Sanskar Wedding Planner ` (`0.26`).
- **Pipeline rule:** Filter `min_confidence >= 0.55`, add keyword override (`buddh`/`vihara`/`monastery`/`temple`/`wat`/`stupa` → Buddhist worship when mis-tagged Hindu), add spam blocklist, snap POIs to nearest street-facing building wall (never float orphaned signs), and pull `theme=places` directly from the anonymous S3 bucket `overturemaps-us-west-2` in `pipeline/fetch.py` (**$0 cost**).

**Alexandria asset providers ready for coding WOs (0 credits to discover):**
- `ambientcg-com` & `polyhaven-com` — CC0 1K–4K PBR textures (dust, worn asphalt, concrete pavers, weathered red brick, sandstone, bark) + HDRIs.
- `sketchfab-com` — CC0/CC BY model metadata & ready attribution lines.
- `bigsoundbank-com` — CC0/free ambient audio (bells, wind, birds, distant traffic).
- `open-meteo-com` — live Bodh Gaya weather/clouds/wind/temperature (key-free).
- `firecrawl-maps/businesses/search` — live cross-check only (check ToS before baking proprietary listings into public repo; ship **Overture Places** under open licenses).

---

## 3. Proven Open-Source & Builder Patterns to Reuse

### Pattern A: South Asian Street-Level Craft (Highest ROI)
- **[Tiny Kathmandu](https://bimsina.dev/blog/tiny-kathmandu/)** ([overview](https://bimsina.dev/projects/tinyktm/)) — Closest architectural twin to Bodh Gaya:
  - 36,096 real shop signs from OSM + Overture Places.
  - Zero-texture procedural wall shader: painted street-facing fronts vs. bare brick side/rear walls + grey RCC floor bands + monsoon rain streaks.
  - Ribbed rolling shutters on ground floors; rooftop Sintex-style water tanks, rebar stubs, corrugated tin sheds; sagging black utility wires.
  - Devanagari pixel-font vehicle plates (`BR-02` equivalent without font atlas bloat).
  - Single shared wind uniform driving prayer flags (`lungta`), trees, and smoke.
  - **Automated orientation gate:** build check fails if a shopfront/entrance faces a lane when a bigger road runs past another side of the building.
- **[hellofaizan/kashmir](https://github.com/hellofaizan/kashmir)** (Srinagar, India) — Splits long merged Overture blocks into shop-sized strips; adds 3D signboards, tin awnings, blade signs, electric poles with sagging wires, zebra crossings; bakes lamp + shopfront pools into one lightmap; 400 m streaming tiles with edge skirts.
- **[kartikxisk/delhiverse-3d](https://github.com/kartikxisk/delhiverse-3d)** (Delhi, India) — Separates **Verified / Estimated / Procedural** provenance classes from Python/DuckDB all the way to the UI badge.

### Pattern B: Realistic Roads, Places, Physics & Atmosphere
- **[capostoli/worlddrive](https://github.com/capostoli/worlddrive)** — Mitred PBR asphalt ribbons + **raised sidewalk strips clipped with `polygon-clipping`** against neighboring road corridors (clean curb returns, concrete curb faces, zebra crossings, stop bars).
- **[emaxsaun/real-world-new-york-city](https://github.com/emaxsaun/real-world-new-york-city)** — Enriches OSM footprints with pinned offline **Overture Places** (category/subtype/brand); gates shutters & interior lighting by real opening hours; perspective-rectified Wikimedia Commons photo fronts; live Open-Meteo weather; opt-in WebGPU gloss.
- **[DiogoSalvador09/vilagta](https://github.com/DiogoSalvador09/vilagta)** — **Three.js + Rapier** physics; Mapillary street photos → real wall colour lookup (`facades.json`); Poly Haven CC0 PBR ground/skies; real star catalogue.
- **[ericrius1/SanFrancisco](https://github.com/ericrius1/SanFrancisco)** — **Box3D WASM** physics using a "moving carpet" of static ground/building colliders around the player (whole city stays cheap); WebGPU + TSL ocean/grass; spatial AudioEngine buses.
- **[karminski/VibeCity](https://github.com/karminski/VibeCity)** & **[CaDs/madrid](https://github.com/CaDs/madrid)** — WebGPU + TSL reference for Tier 3: parallax interior window atlases, half-res raymarched volumetric clouds, wet-road puddle SSR, GTAO, scanned CC0 ground textures.
- **[takram-design-engineering/three-geospatial](https://github.com/takram-design-engineering/three-geospatial/)** — MIT `@takram/three-atmosphere` + `@takram/three-clouds` (Beer shadow maps, light shafts, haze) for Tier 3.
- **[brad-richardson/overture-flight](https://github.com/brad-richardson/overture-flight)** — Dual WebGL/WebGPU renderer, Overture PMTiles, AWS Terrarium terrain, worker pool, building picking.

### Pattern C: Hybrid 3D Gaussian Splatting (Tier 3 Hero Precincts Only)
- **Two-layer standard** across [Cesium 3DGS Tiles](https://cesium.com/blog/2026/04/27/3d-gaussian-splats-lod/), [bertt's Three.js + 3DTilesRendererJS + Spark guide](https://bertt.wordpress.com/2026/05/19/from-phone-to-3d-map-creating-and-visualising-gaussian-splat-3d-tiles/), [Venkatkumar R (LinkedIn)](https://www.linkedin.com/posts/venkatkumarvk_gaussiansplatting-spatialintelligence-3dgs-activity-7527041505631293443-BN6w), [François Heusdens (LinkedIn)](https://www.linkedin.com/posts/frans-heusdens_gaussiansplatting-cesium-google3dtiles-activity-7492260745083088896-4oDY), and [Martin Valigursky / PlayCanvas (LinkedIn)](https://www.linkedin.com/posts/martin-valigursky_the-biggest-real-world-scene-weve-streamed-activity-7470439696184270850-XFDX):
  - **Render layer:** `.spz` compressed splats (`KHR_gaussian_splatting` + `KHR_gaussian_splatting_compression_spz`) rendered inside Three.js WebGL2 via **[sparkjsdev/spark](https://github.com/sparkjsdev/spark/)** (MIT, World Labs). Host large binaries on Cloudflare R2 (zero egress).
  - **Physics layer:** Invisible **Rapier** collision mesh generated via `splat-transform` (or 15 cm occupancy grid + heightmap as in [Gaussian Oxford Street](https://ktoya.me/gaussian-oxford-street/how/)).
  - **Key gotcha (Sébastien Goubier, LinkedIn):** Watch WebGL `flipY` mismatch between geospatial tiles and Spark splat tiles; verify explicit scale + coordinate transform at the loader boundary.

---

## 4. Coding Implementation Notes for Upcoming Work Orders (`WO-008+`)

- **Overture Places (`fetch.py`):** Add `("places", "place")` to `THEMES` in `pipeline/fetch.py` (check exact column schema from `overturemaps-us-west-2`; keep `names`, `categories`, `confidence`, `addresses`, `websites`, `operating_status`, `geometry`). Export cleaned `data/shops.json` snapped to building walls facing the highest-class nearby road.
- **Shopfront rendering (`js/mod/shopart.js`):** Replace `WIDE`/`TALL` Bangkok placeholders with dynamic canvas-painted Indian metal/flex boards using real Bodh Gaya names (Devanagari + English; Tibetan/Thai/Japanese/Burmese/Vietnamese scripts on respective monastery gates). Keep `Kanit` font link in `index.html` (referenced by `style.css:22`) or refactor both together.
- **GLB PBR upgrade (`js/extras/bodhgaya/glb.js`):** Keep `texture2D` outside all branches/loops (Windows Direct3D/ANGLE constraint). Add `dFdx`/`dFdy` screen-space TBN for `normalMap` (when present) and read `metalnessMap` (`b` channel) + `roughnessMap` (`g` channel) from glTF ORM textures without manual `pow(2.2)` (r170 decodes `SRGB8_ALPHA8` in hardware).
- **Falgu dry sandbar (`js/shade/water.js`):** Keep `CITY.ponds` / Muchalinda Lotus Pond reflective; mask the Lilājān/Falgu polygon to a dusty golden PBR sandbar with subtle ripple shading and a narrow meandering low-water channel.
- **CC0 PBR ground (`js/shade/ground.js`):** Replace the `d < 320.` synthetic 21 m plot grid with tiled/stochastic CC0 PBR textures (packed dust, worn asphalt, brick/sandstone pavers) tinted by low-frequency Sentinel-2 colour.
- **India road surfaces:** Cross-reference [HeiGIT India Road Surfaces](https://yashveeeeeeer.github.io/india-geodata/) (`ODbL 1.0`, paved vs. unpaved) when styling secondary/service lanes.

---

## 5. Verified Dead Ends & Do-Not-Repeat Traps

1. **Google Photorealistic 3D Tiles as core engine:** [Map Tiles API Policies §3.2.3](https://developers.google.com/maps/documentation/tile/policies) bans offline caching, tracing/digitizing, and deriving 3D/terrain models. [India Pricing](https://developers.google.com/maps/billing-and-pricing/pricing-india) caps Enterprise free tier at **7,000 events/month**, then **`$3.30 / 1,000`**, and photogrammetry in smaller Bihar towns is uneven.
2. **Single-pass drone/YouTube video → 3DGS for whole town:** [dpolzer's spike](https://dpolzer.pages.dev/blog/gaussian-splat-flyover/) confirmed off-path renders smear at `+30°` and shatter at `-45°`/rear views. Only capture multi-angle ground coverage for hero precincts.
3. **Full WebGPU/TSL rewrite right now:** Migrating 2,300+ lines of custom GLSL (`engine.js`, `lmshade.js`, `shade/*`) would stall shipping for weeks. Exhaust Tier 1 + Tier 2 inside WebGL2 first.
4. **Relying on `tools/check.mjs` without `--window` on Windows:** Headless SwiftShader hangs >5 min; native `--window --timeout 120` renders in 4–22 s/shot.
