// Ground that belongs to the hand-made parts. The workers read this too: numbers only, no three.js, nothing from the page.
// Plots as [west, south, east, north], metres east and north of the origin, from docs/bodh-gaya/LANDMARKS.md.
const PLOTS = [
  [720, -305, 860, -170], // Mahabodhi Temple Complex, with the Bodhi Tree and the Vajrasana railing
  [-225, -860, -155, -790], // Great Buddha Statue
  [112, -458, 161, -406], // Royal Thai Monastery
  [286, -548, 331, -513], // Kvula Boonchum Thai Temple
  [-109, 510, -28, 592], // Tergar Monastery, widened west and south to clear the courtyard slab (WO-007)
  [-108, -730, -67, -692], // Karma Temple
  [28, -772, 72, -728], // Indosan Nippon Japanese Temple
  [-176, -790, -116, -728], // Daijokyo Buddhist House and school, south edge trimmed -792 -> -790 (WO-042: zero overlap with the Great Buddha plot)
  [65, -652, 97, -619], // Bhutanese Temple
  [347, -198, 389, -154], // Chinese Temple
  [380, 12, 444, 71], // Vien-Giak Vietnamese Temple, widened west, south and east (WO-005b)
  [1038, 350, 1073, 378], // Burmese Temple
  [1958, -77, 2053, 18], // Sujata Stupa, Bakraur, widened to ±47.5 m so the r = 46.2 m excavated lawn stays clear of stray trees/houses (WO-068)
  [365, -372, 414, -323], // Archaeological Museum (WO-006)
  [344, -95, 404, -26], // Shechen Tibetan Temple and Institute (WO-006)
  [-154, -665, -109, -619], // Mongolian Temple (WO-006)
  [691, 207, 730, 246], // Amitabha Foundation meditation rotunda (WO-006)
  [888, -223, 910, -206], // Kalachakra Mandala Pavilion (WO-006)
  [600, -148, 658, -94], // Sri Lankan Temple, Jaya Sri Maha Bodhi Viharaya (WO-023)
  [219, -422, 298, -356], // Bangladesh Buddhist Monastery (WO-023)
  [-140, -932, -70, -864], // Cambodian Buddhist Monastery (WO-023)
  [-315, 134, -240, 186], // Metta Buddharam Temple, Wat Mettabuddharam (WO-023)
  [863, -242.5, 950, -223.5], // East Approach Corridor, clears the auto-houses in the paving and behind the archway (WO-042, WO-048); stops 0.5 m south of Kalachakra
];
export const cleared = (x, y) => PLOTS.some(([w, s, e, n]) => x > w && x < e && y > s && y < n);
