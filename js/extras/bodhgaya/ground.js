// Ground that belongs to the hand-made parts. The workers read this too: numbers only, no three.js, nothing from the page.
// Plots as [west, south, east, north], metres east and north of the origin, from docs/bodh-gaya/LANDMARKS.md.
const PLOTS = [
  [720, -305, 860, -170], // Mahabodhi Temple Complex, with the Bodhi Tree and the Vajrasana railing
  [-225, -860, -155, -790], // Great Buddha Statue
  [112, -458, 161, -406], // Royal Thai Monastery
  [286, -548, 331, -513], // Kvula Boonchum Thai Temple
  [-106, 518, -28, 592], // Tergar Monastery
  [-108, -730, -67, -692], // Karma Temple
  [28, -772, 72, -728], // Indosan Nippon Japanese Temple
  [-176, -792, -116, -728], // Daijokyo Buddhist House and school
  [65, -652, 97, -619], // Bhutanese Temple
  [347, -198, 389, -154], // Chinese Temple
  [380, 12, 444, 71], // Vien-Giak Vietnamese Temple, widened west, south and east (WO-005b)
  [1038, 350, 1073, 378], // Burmese Temple
  [1966, -68, 2045, 10], // Sujata Stupa, Bakraur
  [365, -372, 414, -323], // Archaeological Museum (WO-006)
  [344, -95, 404, -26], // Shechen Tibetan Temple and Institute (WO-006)
  [-154, -665, -109, -619], // Mongolian Temple (WO-006)
  [691, 207, 730, 246], // Amitabha Foundation meditation rotunda (WO-006)
  [888, -223, 910, -206], // Kalachakra Mandala Pavilion (WO-006)
];
export const cleared = (x, y) => PLOTS.some(([w, s, e, n]) => x > w && x < e && y > s && y < n);
