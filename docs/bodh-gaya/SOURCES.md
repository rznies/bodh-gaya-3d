# Sources, Licenses & Credits

Single source of truth for external data, imagery, 3D assets, and attribution strings (`CITY.credits`). Verified live on **2026-12-26** for Bodh Gaya (`24.696°N, 84.986°E`, UTM `45N` / `EPSG:32645`).

## Active free stack (`$0`)

| Layer | Source | License | Clauses / Flags | Bodh Gaya Coverage (Verified) | Access / Live ID |
| --- | --- | --- | --- | --- | --- |
| Buildings, roads, water, places | [Overture Maps Foundation](https://docs.overturemaps.org/attribution/) (OSM + Google + Microsoft footprints) | ODbL 1.0 (buildings/transport/base); CDLA/CC0/Apache (places) | Attribution + SA on modified DB (`data/` kept distinct from MIT code) | Expected denser than raw OSM (verify row count in WO-001) | `pipeline/fetch.py` (`s3://overturemaps-us-west-2/release/`) |
| Raw vector audit / upstream edits | [OpenStreetMap](https://www.openstreetmap.org/copyright) | ODbL 1.0 | `© OpenStreetMap contributors` | 4x4 km check: 339 buildings (0 `height`, 1 `building:levels`, 0 `roof:shape`), 841 highways, 15 waterways, 32 water polys, 110 `place_of_worship` | Overpass API / iD / JOSM (trace legally with [Esri OSM permission](https://wiki.openstreetmap.org/wiki/Esri)) |
| Building heights (primary) | [Google Open Buildings 2.5D Temporal](https://sites.research.google/gr/open-buildings/temporal) | CC BY 4.0 | Attribution required | **Hit:** `v1/manifests/39_EPSG_32645_2023_06_30.json`, `3b_EPSG_32645_2023_06_30.json` | `pipeline/heights.py` → `f34_2023_06_30/tile_gYbZ-EIy3fo.tif` |
| Building heights (cross-check) | [GlobalBuildingAtlas](https://essd.copernicus.org/articles/17/6647/2025/) (`GBA.Height` / `GBA.LoD1`) | **CC BY-NC 4.0** (heights/LoD1); ODbL (polygons) | **NC unlock**, cite Zhu et al. (2025) | Global 3 m PlanetScope ML coverage incl. India | Manual reference check (HuggingFace / mediaTUM) |
| Canopy / tree heights | [Meta / WRI Canopy Height Map](https://registry.opendata.aws/dataforgood-fb-forests/) | CC BY 4.0 | Attribution required | **Hit:** HTTP 200, 255 MB GeoTIFF | `pipeline/trees.py` → quadkey `123133022` (`chm/123133022.tif`) |
| Base satellite ground | [Copernicus Sentinel-2 L2A COGs](https://registry.opendata.aws/sentinel-2-l2a-cogs/) | Copernicus Open Licence | `Contains modified Copernicus Sentinel data` | **Hit:** 347 scenes `<3%` cloud (2024-2026), e.g. `S2B_44RRN_20261215_0_L2A` (0.002% cloud) | `pipeline/satellite.py` (Earth Search STAC) |
| Elevation reference (DEM) | [Copernicus DEM GLO-30](https://registry.opendata.aws/copernicus-dem/) | Copernicus Open Licence | Attribution required | **Hit:** HTTP 200, 43.4 MB COG (`N24_00_E084_00`); town relief 118-130 m | `s3://copernicus-dem-30m/...N24_00_E084_00_DEM.tif` |
| Bare-earth DTM (reserve) | [FABDEM V1-2](https://data.bris.ac.uk/data/dataset/s5hqmjcdj8yo2ibzi9b4ew3sn) | **CC BY-NC-SA 4.0** | **NC unlock**, SA (keep separate from CC BY-SA assets) | Global tile `N20E080-N30E090` | Bristol Data Repository (only if testing hills) |
| Reference photos & textures | [Wikimedia Commons](https://commons.wikimedia.org/wiki/Category:Buddhist_monasteries_and_temples_in_Bodh_Gaya) | Per-file (mostly CC BY 4.0 / CC BY-SA 4.0 / CC0) | Author + license; baked CC BY-SA textures inherit SA | Verified rich: Mahabodhi (201), Great Buddha (179), Museum (306), Wat Thai (97), Bodh Gaya (60), Chinese (23), Indosan (21), Sujata (21), Daijokyo (14), Tibetan (8 subcats) | MediaWiki API / browser (prefer painting original PBR from photo ref) |
| Hero prop: sanctum Buddha | [Cleveland Museum of Art 1935.146](https://www.clevelandart.org/art/1935.146) — *Buddha Calling on Earth to Witness*, 800s Bihar Pala period, chloritic schist | **CC0** | Public domain (credit carried in `CITY.credits`) | **NOW LIVE:** `data/models/pala-buddha.glb` (1.14 MB, simplified 24.3k tris / 13.2k verts, 3 embedded 1K JPEG PBR maps, Draco stripped) | Sourced from `https://3d.clevelandart.org/1935.146/mobile/1935.146.glb`; stands on the Great Buddha Statue lotus pedestal via `mods.greatBuddhaGlb`, tinted toward Chunar sandstone; procedural figure is the fallback |
| Blockout ref: Mahabodhi | [Mint.gg Mahabodhi Temple](https://mint.gg/free-3d-models/mahabodhi-temple) | **CC0** | Public domain (verify silhouette accuracy visually before using) | 18.9k tris, 4 MB GLB (live in `data/models/mahabodhi-temple.glb`) | Active hero mesh via `js/extras/bodhgaya/glb.js` |
| Real shop/business POIs | [Overture Maps `theme=places`](https://docs.overturemaps.org/attribution/) (`release 2026-12-16.0`) | CDLA-Permissive-2.0 / Apache-2.0 / CC0 (per record) | Retain source attribution; filter `confidence >= 0.55` + fix mis-tags | **Live probe (2026-12-27):** **100+ POIs on page 1 alone** in 2.2×2.7 km core (`hotel`, `buddhist_place_of_worship`, `restaurant`, `cafe`, `bank`, etc.) | `s3://overturemaps-us-west-2/release/` (add to `pipeline/fetch.py`) or Alexandria `overturemaps-org/places/places_in_bbox` |
| Road surfaces (paved vs unpaved) | [India Geodata — HeiGIT Road Surfaces](https://yashveeeeeeer.github.io/india-geodata/) | ODbL 1.0 | `HeiGIT and © OpenStreetMap contributors, ODbL 1.0` | National GeoParquet (1.25M classified India road features, Nov 2024) | Download/filter to Bodh Gaya bbox |
| CC0 PBR textures & HDRIs | [ambientCG](https://ambientcg.com/) / [Poly Haven](https://polyhaven.com/) | **CC0 1.0** | No attribution required | Global PBR kits (dusty earth, asphalt, pavers, brick, sandstone) | **Live in `data/pbr/`:** Poly Haven `sandy_gravel_02` (`dirt_col/rgh.jpg`) + `concrete_pavers` (`paver_col/rgh.jpg`), 1K JPG |
| CC0 ambient audio | [BigSoundBank](https://bigsoundbank.com/) | **CC0 / Free** | Verify per-file license before bundling | Temple bells, wind, birds, distant traffic | Alexandria `bigsoundbank-com` |
| Live weather / clouds / wind | [Open-Meteo](https://open-meteo.com/) | CC BY 4.0 (non-commercial free API) | Attribution required | Live Bodh Gaya forecast & historical climate | Key-free REST or Alexandria `open-meteo-com` |
| Elevation cross-check (30 m DSM) | [ALOS AW3D30](https://yashveeeeeeer.github.io/india-geodata/) / AWS Terrarium | JAXA-Free / Open | Attribution required | Global 30 m DSM | Optional for Dungeshwari horizon hills & riverbed drop |

## Checked and unavailable / low-utility

- **Maxar / Vantor Open Data** (`CC BY-NC 4.0`): All 55 STAC events checked, **0 Bodh Gaya hits** (closest: `Nepal-Floods-Sept-2024` at `26.35°N`; `India-Floods-Oct-2023` is Sikkim/Teesta).
- **OpenAerialMap:** **0 hits** across ~18x18 km bbox (`84.90,24.60,85.07,24.77`).
- **Panoramax:** **0 hits** around Bodh Gaya.
- **KartaView 2.0:** API returned HTTP 400 `"Restricted access!"` (unverified).
- **Mapillary** (`CC BY-SA 4.0`): Requires OAuth token to query street coverage (unverified).
- **Planet NICFI Asia:** Public monitoring basemaps ended January 2025 and carry tropical-forest purpose limits.
- **Open Heritage 3D / CyArk:** No Mahabodhi or Bodh Gaya monastery scans indexed.
- **False positive warning:** Sketchfab [`Mahabodhi Temple in Chobhar`](https://sketchfab.com/3d-models/mahabodhi-temple-in-chobhar-a31deb9005b043d1937258c74801999c) is in **Nepal**, not Bodh Gaya.
- **Thai replica warning:** Sketchfab [`Réplique du stupa de Bodhagaya`](https://sketchfab.com/3d-models/replique-du-stupa-de-bodhagaya-thaillande-863c833632dc4c208af9aede462a7b40) is tagged **`NoAI`** and shows a replica in Chon Buri, Thailand (reference only).
- **Optional paid upgrade:** [SkyFi](https://skyfi.com/en/pricing) archive / Vantor Vivid mosaic (30-50 cm; verify web-display redistribution rights before ordering).

## Strictly prohibited sources

- **Google Maps / Earth / Street View / Photorealistic 3D Tiles:** [ToS §3.2.3](https://cloud.google.com/maps-platform/terms), [Map Tiles Policies](https://developers.google.com/maps/documentation/tile/policies), and [Geo Guidelines](https://about.google/brand-resource-center/products-and-services/geo-guidelines/) ban scraping, offline caching, and 3D model reconstruction.
- **Esri World Imagery (offline baking):** [Master Agreement §3.2](https://www.esri.com/content/dam/esrisites/en-us/media/legal/ma-translations/english.pdf) bans scraping/offline extraction. Tracing into OSM **is** permitted.
- **Mapbox Satellite / Bing & Azure Maps / Apple Maps:** Proprietary ToS prohibit offline tile extraction and derivative 3D texturing.
- **Trimble 3D Warehouse downloads:** [Aug 2026 FAQ](https://help.sketchup.com/en/3d-warehouse/3d-warehouse-terms-use-faq) prohibits bundling models into published web apps as "impermissible aggregation" without per-uploader permission.
- **CC BY-NC-ND / `ND` meshes:** Do not decimate, retopologize, or bake derivatives.
- **Unauthorized drone flights:** Bodh Gaya / Mahabodhi is a high-security UNESCO/ASI/DGCA zone.

## Attribution draft for `CITY.credits`

- `Buildings, roads, water and place names: Overture Maps Foundation, © OpenStreetMap contributors (ODbL 1.0)`
- `Building heights: Google Open Buildings 2.5D Temporal (CC BY 4.0)`
- `Tree heights: Meta and World Resources Institute canopy height map (CC BY 4.0)`
- `City-wide colour: contains modified Copernicus Sentinel-2 data`
- *(Append GlobalBuildingAtlas, Wikimedia Commons creators, or CMA CC0 only if actually included in shipped assets.)*
