# Bodh Gaya in 3D

An interactive, playable 3D browser model of **Bodh Gaya, Bihar, India** (`24.696°N, 84.986°E`), built from open geospatial data, CC0 sculptures & PBR materials, Rapier WASM physics, and custom Three.js shaders. Fly overhead, **Walk (`G`)** the UNESCO Mahabodhi precinct and East Approach Corridor, or **Drive (`V`)** a `BR-02 BG` auto-rickshaw across town collecting pilgrim fares and Golden Lotuses.

![East Approach Corridor to the Mahabodhi Temple at dusk](docs/screenshots/corridor-dusk.png)

## Highlights

- **Real-world 10 × 10 km town:** **31,677** building footprints (`21,084` with Google Open Buildings 2.5D heights), **498 km** of roads, **519,182** trees (Meta/WRI canopy height), **742** real Bodh Gaya shops and **74** Buddhist monasteries/temples (`Overture theme=places`), winter-season cloudless **Sentinel-2** ground color, the dry-season golden **Falgu / Lilajan River** sandbar, and the **Dungeshwari (Pragbodhi) Hills** northeast across the river.
- **Playable Street Modes (`Rapier WASM`, lazy-loaded):**
  - **Walk (`G`) & Sprint (`Shift`):** First-person capsule controller with head-bob, Rapier building/wall/ramp collision, safe driver-side exit from Drive, and 5-surface procedural Web Audio footsteps (`sand`, `stone`, `grass`, `road`, `dirt`).
  - **Drive (`V`):** Spring-suspended `BR-02 BG 1056` auto-rickshaw with spinning wheels, steering front fork, yellow Bihar plate, glowing brake lights, dusk headlight cone, ground contact-shadow AO, dust puffs, speed-pitched 2-stroke purr, horn (`H` / `Space`), and anti-ghost traffic yielding & bump recoil.
  - **Pilgrim Fare Shift (`U` Activities menu):** 8 real routes with waving waiting pilgrim NPCs dressed for each route, glowing golden drop-off beacon columns, comfort scoring, bonus promises, live Driver Stats, and a retina heading-up **Road + Falgu River + Pond Minimap**.
  - **Pilgrim Passport & 12 Golden Lotuses:** Persistent `localStorage` stamp book covering all **22** sacred landmarks and **12** floating Golden Lotuses with bronze temple bell chimes, celebratory toasts, Copy Link (`?at=`/`?hour=` deep-links), and PNG Photo capture.
- **UNESCO Mahabodhi Temple Complex (All 7 Sacred Weeks) & East Approach Corridor:**
  - CC0 sculpted **Mahabodhi Temple GLB** inside a stepped sunken sandstone precinct with split axial gate walls, 8-step grand East staircase, and a matching 7-step sandstone East Gate bridge ramp with flanking cheek walls.
  - All 7 Sacred Weeks shrines: Vajrasana gilded rail & butter-lamps, Animeshlochana Chaitya, exact `16.2 × 1.15 × 0.9 m` Jewel Walk with 18 carved lotuses, Ratnaghar Chaitya, Ajapala pillar, **Muchalinda Sarovar** Naga Buddha (with plinth, 8 ghat steps, and 18 lotuses flush on the rippled water plane), and Rajayatana tree shrine.
  - **East Approach Corridor:** Bilingual gold-on-maroon Devanagari/English archway (`महाबोधि मंदिर · MAHABODHI TEMPLE · UNESCO`), 14 pilgrim stalls, striped police barricades, parked e-rickshaws & bikes, 5 lantern & marigold festoon strings, warm dusk ground light pools, and drifting golden winter incense motes.
- **21 Built Landmarks & National Monasteries:**
  - **Great Buddha Statue** (`CC0` Cleveland Museum of Art `1935.146` Pala Buddha GLB in matte Chunar sandstone with balanced dusk uplight), **Sujata Stupa (Bakraur)**, **Archaeological Museum**, **Amitabha Rotunda**, **Kalachakra Mandala Pavilion**, Royal Thai, Tergar, Shechen, Mongolian, Karma, Indosan Nipponji, Daijokyo, Bhutanese, Chinese, Vien-Giak Vietnamese, Burmese, Sri Lankan, Bangladesh, Cambodian, and Metta Buddharam monasteries.
- **Photorealistic Bihar Atmosphere & Accessibility:**
  - Poly Haven **CC0 1K PBR** ground albedo, roughness, and OpenGL normal maps; **wet-asphalt rain sheen** reflecting streetlamps and corridor lanterns at dusk; wind-animated Tibetan prayer flags (`lungta`), concrete electric poles & sagging catenary wires, rooftop Sintex tanks, and weathered Bihar masonry.
  - Live **Open-Meteo** weather sync + procedural **Bodh Gaya Web Audio soundscape** (temple bells, dawn/day koel & birds, subtle chanting fifths drone, East Corridor market murmur, rain, wind, thunder — zero recordings).
  - **`⚙` Settings drawer** with `Low` / `Balanced` / `High` quality presets, Sound Volume slider, and **Mobile Touch Controls** (virtual thumbstick + Brake/Horn/Sprint).

## Gallery

| Bilingual Archway (Day) | East Gate 7-Step Bridge Ramp |
| :---: | :---: |
| ![Bilingual Mahabodhi Temple archway by day](docs/screenshots/archway-day.png) | ![East Gate stepped sandstone bridge ramp with prayer flags](docs/screenshots/east-gate-ramp.png) |

| Great Buddha Statue (Dusk) | Muchalinda Sarovar Lotus Pond |
| :---: | :---: |
| ![Great Buddha Statue at dusk](docs/screenshots/great-buddha-dusk.png) | ![Muchalinda Sarovar lotus pond and Naga Buddha](docs/screenshots/muchalinda-pond.png) |

| Royal Thai Monastery | Tergar Monastery |
| :---: | :---: |
| ![Royal Thai Monastery](docs/screenshots/royal-thai.png) | ![Tergar Monastery](docs/screenshots/tergar-monastery.png) |

| Sujata Stupa | Bhutanese Temple |
| :---: | :---: |
| ![Sujata Stupa](docs/screenshots/sujata-stupa.png) | ![Bhutanese Temple](docs/screenshots/bhutanese.png) |

| Archaeological Museum | Shechen Tibetan Temple & Institute |
| :---: | :---: |
| ![Archaeological Museum](docs/screenshots/archaeological-museum.png) | ![Shechen Tibetan Temple and Institute](docs/screenshots/shechen-temple.png) |

| Mongolian Temple | Kalachakra Mandala Pavilion |
| :---: | :---: |
| ![Mongolian Temple](docs/screenshots/mongolian-temple.png) | ![Kalachakra Mandala Pavilion](docs/screenshots/kalachakra-pavilion.png) |

## Run Locally

Requires **Node.js 20.11+**. No build step or API keys required:

```bash
git clone --depth 1 https://github.com/rznies/bodh-gaya-3d.git
cd bodh-gaya-3d
npm start
```

Open `http://localhost:8000` — or jump straight to the lantern-lit East Approach Corridor at dusk:

`http://localhost:8000/?at=898,232.6,44,90,12,4&hour=19.3`

### Controls

| Action | Key / Control |
| --- | --- |
| Walk / Sprint | `G` · `WASD` / Arrows · `Shift` |
| Drive Auto-Rickshaw / Horn | `V` · `WASD` / Arrows · `H` / `Space` |
| Fly Mode | `F` · Mouse / Touch |
| Activities & Pilgrim Fares | `U` |
| Pilgrim Passport | Bottom-left pill |
| Settings (Quality, Volume, Touch) | `⚙` |
| Exit back to Map | `Esc` |

## Rebuild City Data (Optional)

Requires **Python 3.12+**:

```bash
pip install -r pipeline/requirements.txt
python pipeline/init.py "Bodh Gaya" --lat 24.696 --lon 84.986 --size 10 --drive left --time-zone Asia/Kolkata
python pipeline/build.py --replace
```

## Build & Verify

```bash
npm install
npm run build                                       # static bundle in dist/
node --test js/extras/bodhgaya/*.test.mjs           # unit + Rapier WASM tests
npm run check                                       # Playwright desktop + phone smoke check
```

## Tech Stack

- **Renderer:** Vanilla ES Modules + Three.js (`MIT`) + Earcut (`ISC`) + custom GLSL shaders + Web Workers.
- **Physics:** `@dimforge/rapier3d-compat` WASM (`Apache-2.0`, lazy-loaded on Walk/Drive only).
- **Data Pipeline:** Python (`numpy`, `scipy`, `shapely`, `pyproj`, `pyarrow`, `rasterio`, `opencv-python-headless`, `Pillow`, `mapbox_earcut`).
- **Verification:** `esbuild` bundling + Node test runner + Playwright Chromium checks.

## License & Data Credits

- **Code:** MIT License (see [`LICENSE`](LICENSE)).
- **Data & Assets:** Complete file-by-file ledger in [`DATA.md`](DATA.md):
  - Buildings, roads, water, places & POIs: Overture Maps Foundation, © OpenStreetMap contributors (`ODbL 1.0` / `CDLA-Permissive-2.0`).
  - Building heights: Google Open Buildings 2.5D Temporal (`CC BY 4.0`).
  - Tree heights: Meta and World Resources Institute canopy height map (`CC BY 4.0`).
  - Ground imagery: Modified Copernicus Sentinel-2 L2A data.
  - Hero sculptures & PBR ground maps: Mint.gg Mahabodhi Temple (`CC0`), Cleveland Museum of Art `1935.146` Pala Buddha (`CC0`), Poly Haven (`CC0`).
  - Live weather: Open-Meteo (`CC BY 4.0`).
