# Goals: 3D Bodh Gaya

Personal, non-commercial playable 3D browser model of **Bodh Gaya, Bihar, India** (`24.696°N, 84.986°E`), built on `flyaroundbkk`.

## Quality bar

The experience must **feel like Bodh Gaya**, not Bangkok with swapped footprints: real road layout, recognizable sacred silhouettes (Mahabodhi Temple complex, Bodhi Tree, Great Buddha Statue, national monasteries), dry-season Falgu/Niranjana riverbed mood, Indian left-hand traffic and auto-rickshaws, winter Bihar light, and pilgrim-town signage. Generic or Thai-leaking defaults are a failure state.

## Milestones

### MVP (tracer bullet)
- [ ] Playable 10x10 km Bodh Gaya running locally from `.work/bodh-gaya/try/` with zero console/WebGL errors.
- [ ] Verified Overture footprint count, Google 2.5D height split, Falgu River shape, and `lookup.py` coordinates recorded in `HANDOFF.md` and `LANDMARKS.md`.
- [ ] Baseline desktop and mobile screenshots saved in `check/`.

### V1 (recognizable Bodh Gaya)
- [ ] `js/city.js` tuned for winter pilgrimage season (`Asia/Kolkata`, `drive: left`, `spots`, `tour`, opening flight loop, `credits`).
- [ ] Zero visible Bangkok leakage: Gaya/Bihar flying auto-rickshaw (`js/bird/skin.js`), Hindi/English/pilgrim `CITY.words` overrides and street signs (`js/mod/signsheet.js`), peepal/mango/tamarind tree bias (`js/species.js`), boosted maroon/saffron monk ratio (`js/traffic/wardrobe.js`).
- [ ] Ground/water look credible: Bihar dusty-ochre tone tuning (`pipeline/satellite.py`), procedural ground detail (`js/shade/ground.js`), sandy Falgu riverbed treatment.
- [ ] **Hero landmarks modeled on cleared plots:**
  - Mahabodhi Temple Complex (50-55 m shikhara, 4 corner towers, sunken courtyard walls, Ashokan railing, Bodhi Tree, Vajrasana, votive stupas, Muchalinda Lotus Pond).
  - Great Buddha Statue (25 m / 80 ft seated Buddha on lotus pedestal + courtyard).
  - 8-12 distinct national monasteries (Thai, Japanese/Indosan Nipponji, Daijokyo, Tergar/Karma, Bhutanese, Chinese, Vietnamese, Cambodian, Burmese, Sri Lankan, Bangladesh) + Sujata Stupa.
- [ ] Desktop, mobile, and `npm run check:windows` pass with zero errors; static `dist/` builds cleanly with full attribution.

### Stretch
- [ ] Optional paid 30-50 cm archive imagery overlay (`p*.webp`) only if license permits web display and procedural ground feels insufficient.
- [ ] Ambient pilgrim soundscape (CC0/CC BY bells, wind, distant chants) in `js/mod/sound.js`.
- [ ] Expand to include Gaya Airport flight corridor or Dungeshwari Hills terrain experiment.

## Non-goals

- Commercial monetization, ads, or proprietary brand logos (invent all shop names and signs).
- Full-map DEM terrain mesh rewrite inside the core worker pipeline (overall town relief is 12 m).
- Scraping, caching, or extracting proprietary map imagery/3D tiles.
- Real-time multiplayer or interior walkthroughs of every monastery.
