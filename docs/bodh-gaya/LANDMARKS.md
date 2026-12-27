# Bodh Gaya Landmarks

Spatial ground truth for `js/extras/bodhgaya/page.js` and `js/extras/bodhgaya/ground.js`.

**Coordinate convention:** `east, north` are UTM Zone 45N metres relative to `CITY.origin` `[296000, 2733000]`, verified via `pipeline/lookup.py` on **2026-12-26** (Overture `2026-12-16.0`). Three.js and `tools/check.mjs --at` use **`z = -north`**.

## Hero & priority landmarks

| Landmark | Tier | East, North (m) | Footprint Extent / Height | Suggested `cleared()` `[w, s, e, n]` | Reference | Status |
| --- | --- | --- | --- | --- | --- | --- |
| Mahabodhi Temple Complex (incl. Bodhi Tree, Vajrasana, Ashokan railing, votive stupas, 5 m sunken terrace) | 1 (Blender GLB + `js/build.js`) | `787.8, -232.6` | Temple outline `36x30 m` (`[770.1..806.0, -247.6..-217.5]`); no mapped height; real 50-55 m | `[720, -305, 860, -170]` *(verify full precinct wall in WO-002)* | [UNESCO 1056](https://whc.unesco.org/en/list/1056/), Wikimedia `Category:Mahabodhi_Temple` | `located` |
| Mahabodhi Community Office | Context | `864.9, -260.8` | `[857.3..872.5, -268.7..-252.9]` | Keep outside or verify | `lookup.py` | `located` |
| Muchalinda Lotus Pond | 1 (`js/build.js` + water) | `~790, -330` *(verify via `water.parquet`)* | South of main temple enclosure | `TBD` | UNESCO 1056 | `todo` |
| Great Buddha Statue (Daijokyo) | 1 (Blender GLB) | `-191.4, -823.6` | Mapped `height 25` (`infrastructure, artwork` point); real 25 m / 80 ft | `[-225, -860, -155, -790]` | Wikimedia `Category:Great_Buddha_Statue,_Bodh_Gaya` | `located` |
| Royal Thai Monastery (Wat Thai Buddhagaya) | 2 (`js/build.js`) | `137.0, -433.3` | Cross plan `34x36 m` (`[119.6..153.5, -450.3..-413.9]`) | `[112, -458, 161, -406]` | Wikimedia `Category:Watthai_Buddhagaya` | `located` |
| Kvula Boonchum Thai Temple | 2 (Context) | `307.5, -531.8` | `[291.5..326.1, -542.8..-518.0]` | `[286, -548, 331, -513]` | `lookup.py` | `located` |
| Tergar Temple / Monastery | 2 (`js/build.js`) | `-71.7, 552.5` | `55x61 m` (`[-99.1..-44.0, 524.2..585.2]`) | `[-106, 518, -38, 592]` | Wikimedia `Category:Tibetan_Temples_in_Bodh_Gaya` | `located` |
| Karma Temple | 2 (`js/build.js`) | `-87.4, -711.0` | `30x27 m` (`[-102.6..-72.2, -724.3..-697.6]`) | `[-108, -730, -67, -692]` | Wikimedia `Category:Tibetan_Temples_in_Bodh_Gaya` | `located` |
| Indosan Nipponji Japanese Temple | 2 (`js/build.js`) | `50.3, -749.7` | `31x32 m` (`[34.6..66.0, -765.7..-733.8]`) | `[28, -772, 72, -728]` | Wikimedia `Category:Indosan_Nippon_Japanese_Temple,_Bodh_Gaya` | `located` |
| Daijokyo Buddhist House / School | 2 (`js/build.js`) | `-142.3, -745.6` / `-159.4, -777.5` | House `37x22 m`; school `20x14 m` | `[-176, -792, -116, -728]` | Wikimedia `Category:Daijokyo_India` | `located` |
| Bhutanese Temple | 2 (`js/build.js`) | `80.9, -635.2` | `21x21 m` (`[70.2..91.6, -645.8..-624.7]`) | `[65, -652, 97, -619]` | Wikimedia Commons | `located` |
| Chinese Temple | 2 (`js/build.js`) | `368.1, -176.0` | `30x31 m` (`[353.0..383.3, -191.6..-160.4]`) | `[347, -198, 389, -154]` | Wikimedia `Category:Chinese_Temple,_Bodh_Gaya` | `located` |
| Vien-Giak Vietnamese Temple | 2 (`js/build.js`) | `408.7, 49.5` | `38x32 m` (`[389.9..427.5, 33.6..65.5]`) | `[384, 28, 433, 71]` | Wikimedia Commons | `located` |
| Burmese Temple (Myanmar Vihar) | 2 (`js/build.js`) | `1055.4, 363.9` | `25x16 m` (`[1043.1..1067.8, 355.9..371.9]`) | `[1038, 350, 1073, 378]` | Wikimedia Commons | `located` |
| Sujata Stupa (Bakraur, east of Falgu) | 2 (`js/build.js`) | `2005.5, -29.2` | Circular mound `65x65 m` (`[1972.9..2038.0, -61.5..3.3]`) | `[1966, -68, 2045, 10]` | Wikimedia `Category:Sujata_Stupa_and_Temple` | `located` |
| Kalachakra Mandala | Clear + prop | `898.6, -214.3` | `12x8 m` (`[892.6..904.7, -218.2..-210.3]`) | `TBD` *(verify full Kalachakra Ground polygon)* | OSM / `lookup.py` | `located` |
| Ananda Buddha Vihar | 2 (Context) | `268.1, 131.3` | `[245.3..291.3, 119.8..142.9]` | Optional | `lookup.py` | `located` |
| Nagavanshi Buddha Statue | Prop | `492.2, -22.6` | `30x21 m` (`infrastructure, artwork`) | Optional | `lookup.py` | `located` |
