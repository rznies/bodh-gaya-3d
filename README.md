# Bodh Gaya in 3D

An interactive, playable 3D browser model of **Bodh Gaya, Bihar, India** (`24.696°N, 84.986°E`), built from open geospatial data and custom procedural Three.js landmarks. Fly over the Mahabodhi Temple complex, the Great Buddha Statue, Sujata Stupa, the national monasteries, and the sandy bend of the Lilajan / Falgu River in golden winter light.

![Mahabodhi Temple complex in golden-hour light](docs/screenshots/mahabodhi.png)

## Highlights

- **Real-world city layout (10 × 10 km):** **31,677** building footprints (21,084 with satellite-derived heights from Google Open Buildings 2.5D), **498 km** of roads, **519,182** trees from Meta/WRI canopy data, and the Lilajan/Falgu River confluence — packed into just **~9.3 MB** of streamed data tiles + hero GLB.
- **Hand-crafted & sculpted landmarks:**
  - **Mahabodhi Temple Complex:** CC0 2048×2048 sculpted brick-and-stone GLB (18,932 tris, custom sun/haze/night-uplight shader & real shadow casting) set inside our sandstone courtyard, capped perimeter wall, four axial walkways, four sandstone-curbed corner lawn beds with rounded trees and 14 dusk lanterns, 27 votive stupas, Vajrasana throne, and organic multi-lobe Bodhi Tree.
  - **Great Buddha Statue (Daijokyo):** 25 m seated statue on a lotus pedestal inside a red-sandstone circular plaza with 10 flanking plinths.
  - **Sujata Stupa (Bakraur):** Weathered brick dome mound across the river on its circular earth apron.
  - **Civic & Sacred Precinct:** **Archaeological Museum** (cream colonial block with pillared portico), **Amitabha Foundation Rotunda** (20-sided meditation drum + saffron-gold dome), and **Kalachakra Mandala Pavilion** (open six-pillar gilded shelter).
  - **International Monasteries:** Royal Thai Monastery (twin ponds + gilded stepped roofs), Tergar Monastery (Tibetan windows, crimson awnings, east porch, Dharma wheel, prayer flags), Shechen Tibetan Temple + Institute, Mongolian Temple (tiered green roof + upturned corners), Karma Temple, Indosan Nipponji, Daijokyo, Bhutanese Temple, Chinese Temple, Vien-Giak Vietnamese Pagoda, and Burmese Monastery.
- **Local atmosphere:** Left-hand Indian traffic, Gaya `BR-02 BG` flying auto-rickshaw (`बोध गया · BODH GAYA`), boosted saffron and Tibetan-maroon monk crowds, muted pilgrim-town signage, winter sun angle (`Asia/Kolkata`), and river barges disabled for the dry-season riverbed.

| Mahabodhi Temple at Dusk | Aerial Overview at Dawn |
| :---: | :---: |
| ![Mahabodhi Temple at dusk](docs/screenshots/mahabodhi-dusk.png) | ![Aerial overview of Bodh Gaya at dawn](docs/screenshots/overview.png) |

| Royal Thai Monastery | Tergar Monastery |
| :---: | :---: |
| ![Royal Thai Monastery](docs/screenshots/royal-thai.png) | ![Tergar Monastery](docs/screenshots/tergar-monastery.png) |

| Great Buddha Statue | Sujata Stupa |
| :---: | :---: |
| ![Great Buddha Statue](docs/screenshots/great-buddha.png) | ![Sujata Stupa](docs/screenshots/sujata-stupa.png) |

| Burmese Monastery (with Mahabodhi in distance) | Bhutanese Temple |
| :---: | :---: |
| ![Burmese Monastery](docs/screenshots/burmese.png) | ![Bhutanese Temple](docs/screenshots/bhutanese.png) |

| Indosan Nipponji Japanese Temple | Chinese Temple |
| :---: | :---: |
| ![Indosan Nipponji Japanese Temple](docs/screenshots/indosan-nipponji.png) | ![Chinese Temple](docs/screenshots/chinese.png) |

| Archaeological Museum | Shechen Tibetan Temple & Institute |
| :---: | :---: |
| ![Archaeological Museum](docs/screenshots/archaeological-museum.png) | ![Shechen Tibetan Temple and Institute](docs/screenshots/shechen-temple.png) |

| Mongolian Temple | Amitabha Foundation Rotunda |
| :---: | :---: |
| ![Mongolian Temple](docs/screenshots/mongolian-temple.png) | ![Amitabha Foundation Rotunda](docs/screenshots/amitabha-rotunda.png) |

| Kalachakra Mandala Pavilion | Vien-Giak Vietnamese Pagoda |
| :---: | :---: |
| ![Kalachakra Mandala Pavilion](docs/screenshots/kalachakra-pavilion.png) | ![Vien-Giak Vietnamese Pagoda](docs/screenshots/vien-giak.png) |

## Run Locally

Requires **Node.js 20.11+**. No build step or API keys required:

```bash
git clone --depth 1 https://github.com/rznies/bodh-gaya-3d.git
cd bodh-gaya-3d
npm start
```

Open `http://localhost:8000` in your browser. Click to fly, `Esc` for the map and landmark tour, and use the time-of-day slider to explore dawn, golden hour, and dusk.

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
npm run build            # produces static dist/
npm run check            # Playwright desktop + phone smoke check
npm run check:windows    # Direct3D shader compile gate on Windows
```

## Tech Stack

- **Renderer:** Vanilla ES Modules + Three.js (`lib/three.module.min.js`, MIT) + Earcut (`lib/earcut.js`, ISC) + custom GLSL shaders + Web Workers.
- **Data Pipeline:** Python (`numpy`, `scipy`, `shapely`, `pyproj`, `pyarrow`, `rasterio`, `opencv-python-headless`, `Pillow`, `mapbox_earcut`).
- **Verification:** `esbuild` static bundling + Playwright Chromium checks.

## Roadmap

- Rebuild Sentinel-2 ground tile for the remaining middle swath to a matching winter-season Orbit B scene for uniform greenery.
- Upgrade Great Buddha Statue with a sculpted Blender `.glb` hero asset via the existing GLB loader seam.
- Trace and add Sri Lankan, Bangladesh, Cambodian, and Metta Buddharam monasteries from OSM (currently unnamed in Overture building tags).
- Clean remaining metadata defaults in `index.html`, minor plot overhangs on Sujata/Tergar, and add optional CC0/CC BY ambient pilgrim soundscape.

## License & Data Credits

- **Code:** MIT License (see [`LICENSE`](LICENSE)).
- **Data:** Generated city data in `data/` carries upstream open-data licenses — see [`DATA.md`](DATA.md) for the complete file-by-file ledger and required attribution.
  - Buildings, roads, water, and place names: Overture Maps Foundation, © OpenStreetMap contributors (`ODbL 1.0`).
  - Building heights: Google Open Buildings 2.5D Temporal (`CC BY 4.0`).
  - Tree heights: Meta and World Resources Institute canopy height map (`CC BY 4.0`).
  - Ground color: contains modified Copernicus Sentinel-2 data.
- Personal, non-commercial project. All storefront names are invented.
