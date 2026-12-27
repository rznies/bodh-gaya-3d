// Bodh Gaya's hand-made parts: tracer-bullet blockouts of the Mahabodhi Temple and the monasteries, at the surveyed
// positions in docs/bodh-gaya/LANDMARKS.md (metres east and north of the origin; z is minus north). Proportions and
// colours first, detail later: each is well under 10k triangles.
import { M, square, temple, thaiRoof } from '../../build.js';
import { loadLitGlb } from './glb.js';

// WO-005: the sculpted Mahabodhi GLB stands in place of the procedural tower in f(b) below. main.js awaits initMods()
// before the first picture and before ?still screenshots, so the GLB is in the scene whenever the city is seen; if the
// load fails, glbReady stays false and f(b) builds the procedural tower as the fallback.
let glbReady = false;

export const mods = {
  heroGlb: {
    async init(ctx) {
      try {
        await loadLitGlb('data/models/mahabodhi-temple.glb', {
          east: 787.8, // metres east of the origin, survey in docs/bodh-gaya/LANDMARKS.md
          north: -232.6, // metres north of it; Three.js z is minus north
          footY: 0.12, // bottom flush just above the plaza slab (its top lies at 0.08)
          targetHeight: 49.0, // the GLB brings its own railing, shrines and finial, up to ~49 m
          onReady: () => (glbReady = true),
        });
      } catch (e) {
        console.error('heroGlb: keeping the procedural Mahabodhi tower:', e.message || e);
      }
    },
  },
};

// a unit rectangle, counter-clockwise seen from above like `square` in js/build.js; r is depth over length
const rect = (r) => [
  [1, r],
  [1, -r],
  [-1, -r],
  [-1, r],
];

// a dark recessed opening with a rounded arch head, on a wall whose normal is the x or z axis
const archWindow = (b, x, y, z, w, h, d) => {
  b.ink(0x1a1210, M.plain).box(x, y, z, d === 'x' ? 0.14 : w, h, d === 'x' ? w : 0.14);
  b.push().move(x, y + h, z);
  if (d === 'x') b.size(0.16, 1, 1);
  else b.size(1, 1, 0.16);
  b.loft(
    [
      [w / 2, 0],
      [(w / 2) * 0.92, w * 0.2],
      [(w / 2) * 0.55, w * 0.38],
      [0, w * 0.48],
    ],
    8,
  );
  b.pop();
};

const BRICK = 0xb86b43,
  PALE = 0xcfc4ae,
  GOLD = 0xc9a24a,
  CRIMSON = 0x7a1f2b,
  WHITE = 0xe8e4da,
  TILE = 0x3f4448;

// a Tibetan monastery hall: white walls, a crimson frieze under the eaves, a gilded hipped roof and its finial
const tibetan = (b, L, W, wall, frieze, rise) => {
  const y = wall + frieze;
  b.ink(WHITE, M.white).box(0, 0, 0, L, wall, W);
  b.ink(CRIMSON, M.plain).box(0, wall, 0, L + 0.6, frieze, W + 0.6);
  b.ink(GOLD, M.gold).loft(
    [
      [L / 2 + 0.9, y],
      [L / 2 + 0.9, y + 1.1],
      [L * 0.16, y + rise],
      [L * 0.16, y + rise + 0.5],
      [0, y + rise + 1.1],
    ],
    rect(W / L),
  );
  b.ink(GOLD, M.gold).rod([0, y + rise + 1.1, 0], [0, y + rise + 2.3, 0], 0.22, 0.04, 6);
};

export const landmarks = [
  {
    name: 'Mahabodhi Temple',
    x: 787.8, // metres east of the origin in js/city.js
    y: -232.6, // metres north of it
    f(b) {
      b.at(787.8, -232.6, 0);
      // the sandstone courtyard plaza, hiding the blurry 10 m ground pixels
      b.ink(0xcbb89d, M.stone).box(0, 0, 0, 124, 0.08, 96);
      // the low outer perimeter brick wall round the precinct, with a sandstone coping cap
      b.ink(0xb4774c, M.plain);
      for (const s of [1, -1]) {
        b.box(0, 0.08, s * 47, 124, 1.8, 0.6);
        b.box(s * 61, 0.08, 0, 0.6, 1.8, 96);
      }
      b.ink(0xcfc1ab, M.stone);
      for (const s of [1, -1]) {
        b.box(0, 1.88, s * 47, 124.5, 0.16, 1.1);
        b.box(s * 61, 1.88, 0, 1.1, 0.16, 96.5);
      }
      // four axial sandstone walkways from the outer walls to the central plinth; the west one
      // stops at the Bodhi Tree railing and resumes between the railing and the plinth
      b.ink(0xdcd0bc, M.stone);
      b.box(39.5, 0.08, 0, 43, 0.03, 3); // east
      b.box(0, 0.08, -31, 3, 0.03, 32); // north
      b.box(0, 0.08, 31, 3, 0.03, 32); // south
      b.box(-47.75, 0.08, 0, 26.5, 0.03, 3); // west, wall to the tree railing
      b.box(-18.75, 0.08, 0, 1.5, 0.03, 3); // west, railing to the plinth
      // WO-005: when the sculpted GLB stands here (mods.heroGlb above), the procedural tower is left out — the GLB
      // brings its own base, railing, corner and side shrines and finial. If the load failed, all of this is built as
      // the fallback. SAND and TERRA stay outside the guard: the votive stupas below use them either way.
      const SAND = 0xd2a673,
        TERRA = 0xb06a3e;
      if (!glbReady) {
        // the square base platform, the mapped outline of the complex
        b.ink(PALE, M.stone).box(0, 0.08, 0, 36, 1.2, 30);
        // the inner carved stone Ashokan railing around the tower
        b.ink(PALE, M.stone);
        const AR = 13;
        for (const s of [1, -1]) {
          b.box(0, 0.08, s * AR, 2 * AR, 1.0, 0.3);
          b.box(s * AR, 0.08, 0, 0.3, 1.0, 2 * AR);
        }
        for (const sx of [1, -1]) for (const sz of [1, -1]) b.box(sx * AR, 0.08, sz * AR, 0.6, 1.5, 0.6);
        for (let i = -2; i <= 2; i++) {
          if (!i) continue;
          b.box((i * AR) / 2.5, 0.08, AR, 0.4, 1.3, 0.4);
          b.box((i * AR) / 2.5, 0.08, -AR, 0.4, 1.3, 0.4);
          b.box(AR, 0.08, (i * AR) / 2.5, 0.4, 1.3, 0.4);
          b.box(-AR, 0.08, (i * AR) / 2.5, 0.4, 1.3, 0.4);
        }
        // the sanctum hall
        b.ink(BRICK, M.plain).box(0, 1.28, 0, 19, 7.8, 19);
        // the 52 m shikhara: 20 fine stepped courses alternating carved sandstone and deep terracotta,
        // each with a projecting cornice ledge at its top
        const NC = 20,
          SHIKHARA = [0xc99c6d, 0xb88255, 0xa66d43]; // warm weathered sandstone, not zebra stripes
        let pr = 7.2,
          ph = 9.08;
        for (let i = 0; i < NC; i++) {
          const taper = 0.38 * (1 - (i / NC) * 0.45),
            nr = pr - taper,
            nh = ph + 1.9;
          b.ink(SHIKHARA[i % 3], M.plain);
          b.loft(
            [
              [pr, ph],
              [nr, nh],
              [nr + 0.15, nh],
            ],
            square,
          );
          pr = nr + 0.15;
          ph = nh;
        }
        // dark blind-arch niche accents on all four faces of the shikhara
        b.ink(0x2d1e15, M.plain);
        for (const [dx, dz] of [
          [1, 0],
          [-1, 0],
          [0, 1],
          [0, -1],
        ])
          for (const h of [18, 27, 36]) {
            const t = (h - 9.08) / 38,
              r = 7.2 - 3.9 * Math.pow(t, 1.22);
            b.box(dx * (r + 0.02), h, dz * (r + 0.02), dx ? 0.15 : 1.1, 1.8, dz ? 0.15 : 1.1);
          }
        // the recessed dark-arched east portal doorway, flanked by carved pillars
        b.ink(0x2d1e15, M.plain).box(9.3, 1.28, 0, 0.4, 5.2, 3.0);
        b.ink(SAND, M.plain);
        b.box(9.8, 1.28, 2.1, 0.6, 5.8, 0.6);
        b.box(9.8, 1.28, -2.1, 0.6, 5.8, 0.6);
        b.box(9.8, 7.08, 0, 0.6, 0.5, 4.8);
        // the circular fluted lotus-amalaka (16 sides) and the tapered gold kalasha, to 52 m
        b.ink(GOLD, M.gold).loft(
          [
            [3.5, 47.08],
            [3.5, 47.7],
            [3.15, 48.1],
            [3.15, 48.6],
            [2.3, 48.6],
            [2.3, 49.1],
            [0, 49.1],
          ],
          16,
        );
        b.ink(GOLD, M.gold).loft(
          [
            [1.2, 49.1],
            [1.4, 49.5],
            [1.1, 50.1],
            [0.7, 50.7],
            [0.45, 51.3],
            [0.2, 51.7],
            [0, 52],
          ],
          8,
        );
        // four corner miniature spires with cream/ochre alternating tiers and circular gold finials
        for (const sx of [1, -1])
          for (const sz of [1, -1]) {
            let cr = 1.5,
              ch = 9.08;
            for (let i = 0; i < 7; i++) {
              const nr2 = cr - 0.13,
                nh2 = ch + 1.9;
              b.ink(SHIKHARA[i % 3], M.plain);
              b.loft(
                [
                  [cr, ch],
                  [nr2, nh2],
                  [nr2 + 0.08, nh2],
                ],
                square,
                sx * 7.9,
                0,
                sz * 7.9,
              );
              cr = nr2 + 0.08;
              ch = nh2;
            }
            b.ink(GOLD, M.gold).loft([[0.55, ch], [0.55, ch + 0.5], [0.3, ch + 0.9], [0, ch + 1.4]], 10, sx * 7.9, 0, sz * 7.9);
          }
        // the entrance hall on the east front
        b.ink(BRICK, M.plain).box(13.5, 1.28, 0, 9, 7, 15);
        b.ink(PALE, M.stone).box(13.5, 8.28, 0, 9.6, 0.6, 15.6);
      }
      // 27 miniature votive stupas in tight clusters round the north, south and west sides of the
      // plinth, clear of the east porch walkway and the Bodhi Tree railing
      const STUPAS = [
        [-13.5, -17.5], [-9.2, -17.5], [-4.8, -17.5], [4.6, -17.5], [9.0, -17.5], [13.4, -17.5],
        [-11.2, -20.8], [-6.4, -20.8], [6.2, -20.8], [11.0, -20.8],
        [-13.5, 17.5], [-9.2, 17.5], [-4.8, 17.5], [4.6, 17.5], [9.0, 17.5], [13.4, 17.5],
        [-11.2, 20.8], [-6.4, 20.8], [6.2, 20.8], [11.0, 20.8],
        [-21.2, -12.8], [-23.6, -10.4], [-20.9, -8.4],
        [-22.9, 8.4], [-20.7, 10.4], [-23.3, 12.8], [-21.5, 13.8],
      ];
      for (let i = 0; i < STUPAS.length; i++) {
        const [px, pz] = STUPAS[i];
        const h = 1.2 + ((i * 7) % 5) * 0.65,
          r = h * 0.3;
        b.ink(i % 2 ? SAND : TERRA, M.plain);
        b.loft(
          [
            [r * 1.4, 0.08],
            [r * 1.4, h * 0.12],
            [r, h * 0.12],
            [r, h * 0.5],
            [r * 0.75, h * 0.68],
            [r * 0.35, h * 0.84],
            [0, h],
          ],
          8,
          px,
          0,
          pz,
        );
      }
      // the pale stone railing round the Bodhi Tree and the Vajrasana, west of the tower
      const RX = -27,
        RZ = 0,
        RW = 7.5,
        RD = 6;
      b.ink(PALE, M.stone);
      for (const s of [1, -1]) {
        b.box(RX, 0.08, RZ + s * RD, 2 * RW, 1.1, 0.35); // the north and south rails
        b.box(RX + s * RW, 0.08, RZ, 0.35, 1.1, 2 * RD); // the east and west rails
      }
      for (const sx of [1, -1]) for (const sz of [1, -1]) b.box(RX + sx * RW, 0.08, RZ + sz * RD, 0.7, 1.7, 0.7);
      // the gilded Vajrasana throne slab under the Bodhi Tree
      b.ink(0xc9a24a, M.gold).box(RX, 0.08, RZ, 9, 0.5, 7);
      // the Bodhi Tree: a thick gnarled trunk with root buttresses
      b.ink(0x5a3d28, M.plain);
      b.rod([RX, 0.58, RZ], [RX, 6.5, RZ], 1.1, 0.7, 8);
      for (const [dx, dz] of [
        [1.5, 0],
        [-1.5, 0],
        [0, 1.5],
        [0, -1.5],
        [1.1, 1.1],
        [-1.1, -1.1],
      ])
        b.rod([RX + dx * 1.8, 0.08, RZ + dz * 1.8], [RX + dx * 0.3, 2.5, RZ + dz * 0.3], 0.35, 0.5, 6);
      // four subtle angled root buttresses round the trunk
      for (const [dx, dz] of [
        [1, 1],
        [1, -1],
        [-1, 1],
        [-1, -1],
      ])
        b.rod([RX + dx * 2.1, 0.08, RZ + dz * 2.1], [RX + dx * 0.45, 3.4, RZ + dz * 0.45], 0.45, 0.22, 6);
      // the crown: 14 overlapping rounded lobes in three natural greens
      const GREENS = [0x2b5126, 0x38632e, 0x467236],
        LOBES = [
          [0, 8.5, 0, 5.5],
          [3.5, 8, 1.5, 4.2],
          [-3.5, 8, -1.5, 4.2],
          [1.5, 8, -3.5, 4.0],
          [-1.5, 8, 3.5, 4.0],
          [4.5, 9.5, -1, 3.5],
          [-4.5, 9.5, 1, 3.5],
          [1, 10, 4.5, 3.5],
          [-1, 10, -4.5, 3.5],
          [2.5, 11, 2.5, 3.0],
          [-2.5, 11, -2.5, 3.0],
          [0, 12, 0, 3.8],
          [3, 10.5, -3, 2.8],
          [-3, 10.5, 3, 2.8],
        ];
      for (let i = 0; i < LOBES.length; i++) {
        const [dx, dy, dz, r] = LOBES[i];
        b.ink(GREENS[i % 3], M.leaf);
        b.loft(
          [
            [r, dy - r * 0.6],
            [r * 1.05, dy],
            [r * 0.7, dy + r * 0.5],
            [0, dy + r * 0.8],
          ],
          10,
          RX + dx,
          0,
          RZ + dz,
        );
      }
    },
  },
  {
    name: 'Great Buddha Statue',
    x: -191.4,
    y: -823.6,
    f(b) {
      b.at(-191.4, -823.6, 0);
      // the red-sandstone circular plaza with a low perimeter railing
      b.ink(0xa67a63, M.stone).loft(
        [
          [24, 0],
          [24, 0.08],
        ],
        32,
      );
      b.ink(PALE, M.stone);
      for (let i = 0; i < 24; i++) {
        const a = (i / 24) * Math.PI * 2;
        b.box(Math.cos(a) * 23.5, 0.08, Math.sin(a) * 23.5, 0.3, 0.9, 0.3);
      }
      b.loft(
        [
          [23.8, 0.08],
          [23.8, 0.95],
        ],
        32,
      );
      // the wide lotus-petal base
      b.ink(0xc98a5b, M.plain).loft(
        [
          [8.5, 0.08],
          [8.5, 1.0],
          [7.8, 1.0],
          [7.8, 2.2],
          [6.8, 2.2],
          [6.8, 3.4],
          [5.8, 3.4],
          [5.8, 4.5],
        ],
        16,
      );
      // the carved lotus-petal rim round the pedestal base
      b.ink(0xd49a68, M.plain);
      for (let i = 0; i < 16; i++) {
        const a = (i / 16) * Math.PI * 2;
        b.loft(
          [
            [0.62, 0.08],
            [0.78, 0.42],
            [0.6, 0.78],
            [0, 0.95],
          ],
          8,
          Math.cos(a) * 8.05,
          0,
          Math.sin(a) * 8.05,
        );
      }
      // the seated sandstone figure, facing east: 25 m in all, smooth 16-sided curves
      b.ink(0xb9a894, M.stone);
      // the crossed legs: a wide rounded base with knee lobes
      b.loft(
        [
          [5.5, 4.5],
          [5.8, 5.5],
          [5.5, 7.0],
          [4.8, 8.2],
          [3.8, 9.0],
        ],
        16,
      );
      for (const s of [1, -1]) b.loft([[1.8, 5.0], [2.0, 6.0], [1.5, 7.2], [0, 7.8]], 10, 0.5, 0, s * 3.8);
      // the tapered meditating waist and broad rounded shoulders
      b.loft(
        [
          [3.2, 9.0],
          [3.0, 11.0],
          [3.3, 13.5],
          [3.8, 15.5],
          [4.05, 16.9],
          [3.95, 17.9],
          [3.45, 18.7],
          [2.5, 19.15],
          [1.4, 19.4],
        ],
        16,
      );
      // the curved draping robe ridge across the torso
      b.ink(0xae9c88, M.stone).loft(
        [
          [3.95, 12.0],
          [4.15, 13.5],
          [3.85, 15.2],
        ],
        16,
      );
      b.ink(0xb9a894, M.stone);
      // the smooth rounded arms: right hand reaching down over the knee (bhumisparsha), left resting in the lap (dhyana)
      b.rod([1.5, 17.5, 3.2], [4.2, 8.5, 4.2], 0.65, 0.5, 8);
      b.loft([[0.8, 7.8], [0.9, 8.3], [0.5, 8.8], [0, 9.0]], 8, 4.3, 0, 4.3);
      b.rod([-1.5, 17.5, -3.2], [0.8, 11.5, -1.8], 0.65, 0.5, 8);
      b.loft([[0.9, 10.8], [1.0, 11.3], [0.6, 11.8], [0, 12.0]], 8, 1.0, 0, -1.5);
      // the serene rounded head with elongated ears and the curled ushnisha
      b.loft(
        [
          [1.3, 19.4],
          [1.6, 20.2],
          [1.7, 21.5],
          [1.5, 22.8],
          [1.0, 23.8],
          [0.5, 24.4],
          [0.3, 24.7],
          [0, 25],
        ],
        16,
      );
      for (const s of [1, -1]) b.rod([s * 1.5, 22.5, 0], [s * 1.7, 20.0, 0], 0.22, 0.18, 6);
      // the weathered dark hair cap and curled ushnisha, distinct from the sandstone face
      b.ink(0x4a4138, M.plain).loft(
        [
          [1.78, 21.3],
          [1.72, 22.6],
          [1.35, 23.6],
          [0.88, 24.25],
          [0.5, 24.7],
          [0, 25.02],
        ],
        16,
      );
      b.ink(0x4a4138, M.plain).loft(
        [
          [0.48, 24.6],
          [0.55, 24.95],
          [0.35, 25.25],
          [0, 25.4],
        ],
        10,
      );
      // 10 small flanking pedestal plinths with seated statues, 5 north and 5 south
      for (const s of [1, -1])
        for (let i = 0; i < 5; i++) {
          const px = -8 + i * 4,
            pz = s * 14;
          b.ink(0xa67a63, M.stone).box(px, 0.08, pz, 2.0, 1.2, 2.0);
          b.ink(0xb9a894, M.stone);
          b.loft(
            [
              [0.7, 1.28],
              [0.8, 1.8],
              [0.6, 2.4],
              [0.35, 2.9],
              [0, 3.2],
            ],
            8,
            px,
            0,
            pz,
          );
        }
    },
  },
  {
    name: 'Sujata Stupa',
    x: 2005.5,
    y: -29.2,
    f(b) {
      b.at(2005.5, -29.2, 0);
      // the subtle brick/earth apron round the mound
      b.ink(0xa58d72, M.plain).loft(
        [
          [40, 0],
          [40, 0.06],
        ],
        32,
      );
      // the smooth 18-point curved weathered brick dome, rising to ~14 m
      b.ink(0x9e5a3c, M.plain).loft(
        [
          [32, 0.06],
          [31.5, 1.5],
          [30, 3.5],
          [27.5, 5.5],
          [24, 7.5],
          [20, 9.3],
          [15.5, 10.8],
          [11, 12.0],
          [7, 13.0],
          [4, 13.6],
          [2.5, 14.0],
        ],
        18,
      );
      // a lighter weathered band round the middle of the dome
      b.ink(0xb06c4c, M.plain).loft(
        [
          [24.2, 7.4],
          [23.8, 7.8],
          [20.2, 9.2],
        ],
        18,
      );
      // the low ruined brick drum crowning the dome
      b.ink(0x9e5a3c, M.plain).loft(
        [
          [2.8, 14.0],
          [2.8, 15.2],
          [2.2, 15.2],
          [2.2, 16.0],
          [1.2, 16.0],
          [1.2, 16.5],
          [0, 16.8],
        ],
        18,
      );
    },
  },
  {
    name: 'Royal Thai Monastery',
    x: 137.0,
    y: -433.3,
    f(b) {
      b.at(137.0, -433.3, 0);
      // the ordination hall: white walls under a stepped red roof with gilded rim, gables and chofa
      temple(b, 30, 26, 25, { rim: GOLD });
      // the lower entrance porch on the east front
      b.ink(0xe9e4d8, M.white).box(18.5, 0, 0, 7, 5.5, 12);
      b.push().move(18.5, 0, 0);
      thaiRoof(b, 7, 12, 5.5, 3.5, { segs: 2, rim: GOLD });
      b.pop();
    },
  },
  {
    name: 'Tergar Monastery',
    x: -71.7,
    y: 552.5,
    f(b) {
      b.at(-71.7, 552.5, 0);
      // the courtyard paving slab
      b.ink(0xc4b8a5, M.stone).box(0, 0, 4, 72, 0.07, 74);
      tibetan(b, 40, 28, 11, 2.4, 4.5); // the gold-roofed prayer hall
      // a lower wing of monk cells along the south side, white with a crimson band and a flat roof
      b.ink(WHITE, M.white).box(0, 0, 20, 46, 7.5, 12);
      b.ink(CRIMSON, M.plain).box(0, 7.5, 20, 46.6, 1.6, 12.6);
      b.ink(PALE, M.stone).box(0, 9.1, 20, 46.8, 0.4, 12.8);
      // two rows of dark recessed Tibetan windows with crimson/saffron lintel awnings
      // across all four walls of the main hall
      const WIN = 0x1a1210,
        AWN1 = 0x8c1f2b,
        AWN2 = 0xc8690f;
      for (const row of [0, 1]) {
        const wy = 3.5 + row * 3.5;
        // east and west walls of the main hall (40 long, 28 wide, 11 tall)
        for (let i = -3; i <= 3; i++) {
          for (const s of [1, -1]) {
            b.ink(WIN, M.plain).box(s * 20.05, wy, i * 3.5, 0.15, 1.6, 1.1);
            b.ink(i % 2 ? AWN1 : AWN2, M.plain).box(s * 20.1, wy + 1.7, i * 3.5, 0.3, 0.25, 1.5);
          }
        }
        // north and south walls of the main hall
        for (let i = -2; i <= 2; i++) {
          for (const s of [1, -1]) {
            b.ink(WIN, M.plain).box(i * 5.0, wy, s * 14.05, 1.1, 1.6, 0.15);
            b.ink(i % 2 ? AWN2 : AWN1, M.plain).box(i * 5.0, wy + 1.7, s * 14.1, 1.5, 0.25, 0.3);
          }
        }
        // the south monk wing (46 long, 12 deep, at z=20)
        for (let i = -4; i <= 4; i++) {
          b.ink(WIN, M.plain).box(i * 4.5, wy, 26.05, 1.0, 1.4, 0.15);
          b.ink(i % 2 ? AWN1 : AWN2, M.plain).box(i * 4.5, wy + 1.5, 26.1, 1.4, 0.22, 0.3);
          b.ink(WIN, M.plain).box(i * 4.5, wy, 13.95, 1.0, 1.4, 0.15);
          b.ink(i % 2 ? AWN2 : AWN1, M.plain).box(i * 4.5, wy + 1.5, 13.9, 1.4, 0.22, 0.3);
        }
      }
      // the columned east entrance porch: crimson pillars, gilded lintel, gold Dharma wheel above the door
      b.ink(0x8c1f2b, M.plain);
      for (const s of [1, -1]) b.rod([22, 0.07, s * 3.5], [22, 6.5, s * 3.5], 0.4, 0.35, 8);
      b.ink(GOLD, M.gold).box(22, 6.5, 0, 1.2, 0.6, 8.5);
      b.ink(GOLD, M.gold).loft(
        [
          [1.5, 7.1],
          [1.5, 7.5],
          [1.2, 7.8],
          [1.2, 8.3],
          [0, 8.3],
        ],
        16,
        22,
        0,
        0,
      );
      // prayer-flag strings: rod poles with tiny multi-colour boxes in blue/white/red/green/yellow
      const FLAGS = [0x2b3f8f, 0xe8e4da, 0xb03030, 0x2f7a3f, 0xd4a017];
      for (const [px, pz, tx, tz] of [
        [24, -12, 24, 30],
        [-24, -12, -24, 30],
        [24, 30, -24, 30],
      ]) {
        b.ink(0x5a4a3a, M.plain).rod([px, 0.07, pz], [px, 8.5, pz], 0.12, 0.08, 6);
        b.rod([tx, 0.07, tz], [tx, 8.5, tz], 0.12, 0.08, 6);
        const n = 12;
        for (let i = 0; i <= n; i++) {
          const t = i / n,
            fx = px + (tx - px) * t,
            fz = pz + (tz - pz) * t,
            fy = 8.5 - Math.sin(t * Math.PI) * 1.2;
          b.ink(FLAGS[i % 5], M.plain).box(fx, fy - 0.4, fz, 0.5, 0.7, 0.06);
        }
      }
    },
  },
  {
    name: 'Karma Temple',
    x: -87.4,
    y: -711.0,
    f(b) {
      b.at(-87.4, -711.0, 0);
      tibetan(b, 24, 20, 8.5, 2, 3.5);
      // the entrance porch on the east front
      b.ink(WHITE, M.white).box(14.5, 0, 0, 6, 6, 10);
      b.ink(CRIMSON, M.plain).box(14.5, 6, 0, 6.6, 1.2, 10.6);
      b.ink(PALE, M.stone).box(14.5, 7.2, 0, 6.8, 0.3, 10.8);
    },
  },
  {
    name: 'Indosan Nippon Japanese Temple',
    x: 50.3,
    y: -749.7,
    f(b) {
      b.at(50.3, -749.7, 0);
      // the gravel courtyard slab, sized to sit strictly inside the cleared plot
      b.ink(0xd6cfc0, M.stone).box(-0.3, 0, 0.3, 43.4, 0.07, 43.4);
      // a Japanese hall: cream walls under a broad, low hipped roof of dark grey tile with deep eaves
      b.ink(PALE, M.stone).box(0, 0, 0, 34, 0.8, 30); // the stone plinth
      b.ink(0xeee9dd, M.white).box(0, 0.8, 0, 26, 6.5, 20); // the hall
      b.ink(TILE, M.plain).loft(
        [[15.5, 7.3], [15.5, 8.3], [10, 9.3], [4.5, 12.2], [4.5, 12.7], [0, 13.3]], // prettier-ignore
        rect(20 / 26),
      );
      // vermilion columns along the east front
      b.ink(0xb5441c, M.plain);
      for (let i = -2; i <= 2; i++) b.rod([13.2, 0.8, i * 4.4], [13.2, 7.3, i * 4.4], 0.32, 0.32, 6);
      // dark timber vertical lattice over shoji window bands on all four walls
      const SHOJI = 0xdfd8c8, TIMBER = 0x2a2018;
      b.ink(SHOJI, M.plain);
      b.box(13.05, 2.2, 0, 0.12, 3.6, 17);
      b.box(-13.05, 2.2, 0, 0.12, 3.6, 17);
      b.box(0, 2.2, -10.05, 23, 3.6, 0.12);
      b.box(0, 2.2, 10.05, 23, 3.6, 0.12);
      b.ink(TIMBER, M.plain);
      for (const s of [1, -1]) {
        b.box(s * 13.14, 2.2, 0, 0.1, 0.2, 17);
        b.box(s * 13.14, 5.6, 0, 0.1, 0.2, 17);
        b.box(0, 2.2, s * 10.14, 23, 0.2, 0.1);
        b.box(0, 5.6, s * 10.14, 23, 0.2, 0.1);
        for (const i of [-7.7, -5.5, -3.3, -1.1, 1.1, 3.3, 5.5, 7.7]) b.box(s * 13.14, 2.38, i, 0.1, 3.24, 0.14);
        for (const i of [-10, -7.5, -5, -2.5, 0, 2.5, 5, 7.5, 10]) b.box(i, 2.38, s * 10.14, 0.14, 3.24, 0.1);
      }
      // gold caps on the four ends of the roof's top ridge
      b.ink(GOLD, M.gold);
      for (const sx of [1, -1]) for (const sz of [1, -1]) b.box(sx * 4.5, 12.45, sz * 3.46, 0.8, 0.5, 0.8);
      // the vermilion torii-style front gate on the east side
      b.ink(0xb5441c, M.plain);
      for (const s of [1, -1]) b.rod([19.5, 0.07, s * 2.4], [19.5, 5.0, s * 2.4], 0.3, 0.26, 8);
      b.box(19.5, 4.1, 0, 0.45, 0.28, 5.4);
      b.box(19.5, 5.0, 0, 0.8, 0.3, 6.8);
    },
  },
  {
    name: 'Daijokyo Buddhist House',
    x: -142.3,
    y: -745.6,
    f(b) {
      b.at(-142.3, -745.6, 0);
      // the walkway apron: round the house, along to the school, and round the school
      b.ink(0xc4b8a5, M.stone);
      b.box(0, 0, 0, 34, 0.07, 22);
      b.box(-17.1, 0, 18, 4, 0.07, 16);
      b.box(-17.1, 0, 31.9, 24, 0.07, 18);
      // the house: two storeys of cream wall under a hipped roof of dark tile
      b.ink(0xe6ddc8, M.plain).box(0, 0, 0, 30, 8, 18);
      b.ink(0x5a4a3a, M.plain).box(0, 3.9, 0, 30.3, 0.35, 18.3); // the band between the storeys
      b.ink(TILE, M.plain).loft([[16.5, 8], [16.5, 8.8], [5, 11.6], [5, 12.1], [0, 12.7]], rect(18 / 30));
      // recessed dark window rows on both floors of the house
      b.ink(0x1a1210, M.plain);
      for (const y of [1.2, 4.9]) {
        for (const i of [-6, -2, 2, 6]) {
          b.box(15.06, y, i, 0.12, 1.6, 1.2);
          b.box(-15.06, y, i, 0.12, 1.6, 1.2);
        }
        for (const i of [-10, -5, 0, 5, 10]) {
          b.box(i, y, -9.06, 1.2, 1.6, 0.12);
          b.box(i, y, 9.06, 1.2, 1.6, 0.12);
        }
      }
      // the school, southwest of the house at its mapped place
      b.push().move(-17.1, 0, 31.9);
      b.ink(0xe6ddc8, M.plain).box(0, 0, 0, 20, 6, 14);
      b.ink(TILE, M.plain).loft([[11.5, 6], [11.5, 6.7], [3.5, 8.8], [3.5, 9.2], [0, 9.7]], rect(14 / 20));
      // recessed dark window rows on the school
      b.ink(0x1a1210, M.plain);
      for (const y of [1.3, 3.5]) {
        for (const i of [-4.5, -1.5, 1.5, 4.5]) {
          b.box(10.06, y, i, 0.12, 1.3, 1.1);
          b.box(-10.06, y, i, 0.12, 1.3, 1.1);
        }
        for (const i of [-6, 0, 6]) {
          b.box(i, y, -7.06, 1.1, 1.3, 0.12);
          b.box(i, y, 7.06, 1.1, 1.3, 0.12);
        }
      }
      b.pop();
      // the small entry porch canopy on the east front of the house
      b.ink(0x1a1210, M.plain).box(15.06, 0, 0, 0.12, 2.4, 1.7);
      b.ink(0x5a4a3a, M.plain);
      for (const s of [1, -1]) b.rod([16.4, 0.07, s * 1.3], [16.4, 2.7, s * 1.3], 0.12, 0.1, 6);
      b.ink(TILE, M.plain).box(16.1, 2.7, 0, 2.4, 0.16, 3.6);
    },
  },
  {
    name: 'Bhutanese Temple',
    x: 80.9,
    y: -635.2,
    f(b) {
      b.at(80.9, -635.2, 0);
      // the paved courtyard slab, sized to sit strictly inside the cleared plot
      b.ink(0xc9bfae, M.stone).box(0.1, 0, 0.3, 31.4, 0.07, 32.4);
      // whitewashed walls under a broad crimson band and a gilded roof, with a central tower (utse) above it
      b.ink(0xefe9dc, M.white).box(0, 0, 0, 18, 7, 18);
      b.ink(CRIMSON, M.plain).box(0, 7, 0, 18.6, 2.6, 18.6);
      b.ink(GOLD, M.gold).loft([[10.2, 9.6], [10.2, 10.4], [0, 14]], square);
      b.ink(0xefe9dc, M.white).box(0, 9.6, 0, 6, 5.4, 6); // the utse rising through the roof
      b.ink(CRIMSON, M.plain).box(0, 15, 0, 6.5, 1.3, 6.5);
      b.ink(GOLD, M.gold).loft([[3.6, 16.3], [3.6, 16.9], [0, 18.6]], square);
      // dark recessed Bhutanese windows with small crimson lintels on the hall and the utse
      b.ink(0x1a1210, M.plain);
      for (const i of [-5, 0, 5]) {
        b.box(-9.06, 3.0, i, 0.14, 2.0, 1.3);
        b.box(i, 3.0, -9.06, 1.3, 2.0, 0.14);
        b.box(i, 3.0, 9.06, 1.3, 2.0, 0.14);
      }
      for (const i of [-5, 5]) b.box(9.06, 3.0, i, 0.14, 2.0, 1.3);
      for (const [x, z] of [
        [-3.06, 0],
        [3.06, 0],
        [0, -3.06],
        [0, 3.06],
      ])
        b.box(x, 13.2, z, x ? 0.14 : 1.0, 1.4, x ? 1.0 : 0.14);
      b.ink(CRIMSON, M.plain);
      for (const i of [-5, 0, 5]) {
        b.box(-9.16, 5.05, i, 0.32, 0.22, 1.7);
        b.box(i, 5.05, -9.16, 1.7, 0.22, 0.32);
        b.box(i, 5.05, 9.16, 1.7, 0.22, 0.32);
      }
      for (const i of [-5, 5]) b.box(9.16, 5.05, i, 0.32, 0.22, 1.7);
      for (const [x, z] of [
        [-3.16, 0],
        [3.16, 0],
        [0, -3.16],
        [0, 3.16],
      ])
        b.box(x, 14.65, z, x ? 0.32 : 1.4, 0.2, x ? 1.4 : 0.32);
      // the front door and steps on the east front
      b.ink(0x1a1210, M.plain).box(9.06, 0.45, 0, 0.14, 2.2, 1.7);
      b.ink(0xcfc4ae, M.stone);
      b.box(10.1, 0.07, 0, 2.2, 0.38, 3.2);
      b.box(11.8, 0.07, 0, 1.2, 0.26, 3.2);
      b.box(12.9, 0.07, 0, 1.0, 0.13, 3.2);
      // two prayer-flag poles flanking the front, with a string of flags between them
      const FLAGS = [0x2b3f8f, 0xe8e4da, 0xb03030, 0x2f7a3f, 0xd4a017];
      b.ink(0x5a4a3a, M.plain);
      b.rod([13.0, 0.07, -6.0], [13.0, 7.0, -6.0], 0.1, 0.08, 6);
      b.rod([13.0, 0.07, 6.0], [13.0, 7.0, 6.0], 0.1, 0.08, 6);
      for (let i = 0; i <= 10; i++) {
        const t = i / 10,
          fz = -6.0 + 12.0 * t,
          fy = 7.0 - Math.sin(t * Math.PI) * 1.0;
        b.ink(FLAGS[i % 5], M.plain).box(13.0, fy - 0.35, fz, 0.06, 0.6, 0.5);
      }
    },
  },
  {
    name: 'Chinese Temple',
    x: 368.1,
    y: -176.0,
    f(b) {
      b.at(368.1, -176.0, 0);
      // the paved courtyard slab, sized to sit strictly inside the cleared plot
      b.ink(0xbfb7a6, M.stone).box(-0.1, 0, 0, 41.4, 0.07, 43.4);
      // red pillars and cream walls under a green glazed roof with upturned eaves
      b.ink(PALE, M.stone).box(0, 0, 0, 32, 1, 30); // the stone terrace
      b.ink(0xe8e0d0, M.plain).box(0, 1, 0, 24, 6, 22); // the hall
      b.ink(0x8a2f2a, M.plain).box(0, 1, 0, 24.5, 1.1, 22.5); // the red base band
      b.ink(0x2f4f3e, M.plain).loft(
        [[13.8, 7], [14.6, 7.7], [11.5, 8.8], [11.5, 9.4], [3.5, 12.6], [3.5, 13.1], [0, 13.6]], // prettier-ignore
        rect(22 / 24),
      );
      // the row of red pillars along the east front, and the lanterns under the eaves
      b.ink(0x8a2f2a, M.plain);
      for (let i = -2; i <= 2; i++) b.rod([12.4, 1, i * 4.6], [12.4, 7, i * 4.6], 0.34, 0.34, 6);
      b.ink(0xc0392b, M.lamp);
      for (let i = -2; i <= 2; i++) b.box(13.4, 6.1, i * 4.6, 0.7, 0.9, 0.7);
      // dark windows on the north, south and west walls of the hall
      b.ink(0x1a1210, M.plain);
      for (const i of [-8, -4, 0, 4, 8]) {
        b.box(i, 3.2, -11.05, 1.4, 1.8, 0.15);
        b.box(i, 3.2, 11.05, 1.4, 1.8, 0.15);
      }
      for (const i of [-7.5, -2.5, 2.5, 7.5]) b.box(-12.05, 3.2, i, 0.15, 1.8, 1.4);
      // the gold finial on the roof ridge
      b.ink(GOLD, M.gold).rod([0, 13.5, 0], [0, 14.8, 0], 0.25, 0.06, 8);
      b.ink(GOLD, M.gold).loft([[0.45, 14.7], [0.5, 15.0], [0.3, 15.3], [0, 15.5]], 8);
      // the low red courtyard wall with a green cap, open at the east gate
      b.ink(0x8a2f2a, M.plain);
      b.box(-0.1, 0.07, -21.2, 40.4, 1.3, 0.5);
      b.box(-0.1, 0.07, 21.2, 40.4, 1.3, 0.5);
      b.box(-20.3, 0.07, 0, 0.5, 1.3, 42.4);
      b.box(20.1, 0.07, -12.2, 0.5, 1.3, 18.0);
      b.box(20.1, 0.07, 12.2, 0.5, 1.3, 18.0);
      b.ink(0x2f4f3e, M.plain);
      b.box(-0.1, 1.37, -21.2, 40.8, 0.15, 0.7);
      b.box(-0.1, 1.37, 21.2, 40.8, 0.15, 0.7);
      b.box(-20.3, 1.37, 0, 0.7, 0.15, 42.8);
      b.box(20.1, 1.37, -12.2, 0.7, 0.15, 18.4);
      b.box(20.1, 1.37, 12.2, 0.7, 0.15, 18.4);
      // the paifang archway gate on the east edge
      b.ink(0x8a2f2a, M.plain);
      for (const s of [1, -1]) b.rod([20.0, 0.07, s * 2.6], [20.0, 5.2, s * 2.6], 0.35, 0.3, 8);
      b.box(20.0, 4.1, 0, 0.4, 0.3, 5.6);
      b.box(20.0, 5.2, 0, 0.55, 0.45, 6.6);
      b.ink(0x2f4f3e, M.plain);
      b.box(20.0, 5.65, 0, 1.5, 0.2, 7.2);
      b.box(20.0, 5.85, 0, 1.1, 0.16, 6.4);
      b.ink(GOLD, M.gold).loft([[0.28, 0], [0.32, 0.22], [0.16, 0.4], [0, 0.52]], 8, 20.0, 6.01, 0);
    },
  },
  {
    name: 'Vien-Giak Vietnamese Temple',
    x: 408.7,
    y: 49.5,
    f(b) {
      b.at(408.7, 49.5, 0);
      // the courtyard slab, sized to sit strictly inside the cleared plot
      b.ink(0xc9b8a3, M.stone).box(-0.2, 0, 0, 48.4, 0.07, 42.4);
      // the hall: dark red walls under a grey-green tiled roof with gently upturned eaves
      b.ink(0x7a3b2e, M.plain).box(0, 0, 0, 26, 7, 20);
      b.ink(0x455a4c, M.plain).loft(
        [[14.5, 7], [15.2, 7.7], [11, 8.9], [11, 9.5], [3.5, 12.4], [3.5, 12.9], [0, 13.4]], // prettier-ignore
        rect(20 / 26),
      );
      // dark arched windows on the hall, and the arched east doorway
      archWindow(b, 13.07, 0, 0, 1.9, 3.0, 'x');
      for (const i of [-6.5, 6.5]) archWindow(b, 13.07, 2.2, i, 1.3, 2.2, 'x');
      for (const i of [-6, 6]) archWindow(b, -13.07, 2.2, i, 1.3, 2.2, 'x');
      for (const i of [-9, -3, 3, 9]) {
        archWindow(b, i, 2.2, -10.07, 1.3, 2.2, 'z');
        archWindow(b, i, 2.2, 10.07, 1.3, 2.2, 'z');
      }
      // the gold crest on the hall roof ridge
      b.ink(GOLD, M.gold);
      for (const sx of [1, -1]) for (const sz of [1, -1]) b.box(sx * 3.5, 12.75, sz * 2.69, 0.7, 0.4, 0.7);
      b.ink(GOLD, M.gold).loft([[0.45, 13.3], [0.5, 13.6], [0.28, 13.9], [0, 14.1]], 8);
      // the multi-storey tower on the west side, each roof a deck round the storey above
      b.push().move(-15.5, 0, 0);
      b.ink(0x7a3b2e, M.plain).box(0, 0, 0, 8, 9, 8);
      b.ink(0x455a4c, M.plain).loft([[5.6, 9], [5.6, 9.7], [3.4, 11.3], [3.4, 11.6]], square);
      // dark arched windows on all three tower tiers
      archWindow(b, -4.07, 3.0, 0, 1.2, 2.0, 'x');
      archWindow(b, 0, 3.0, -4.07, 1.2, 2.0, 'z');
      archWindow(b, 0, 3.0, 4.07, 1.2, 2.0, 'z');
      b.ink(0x7a3b2e, M.plain).box(0, 11.6, 0, 6, 4.5, 6);
      b.ink(0x455a4c, M.plain).loft([[4.4, 16.1], [4.4, 16.8], [2.6, 18.1], [2.6, 18.4]], square);
      for (const [x, z] of [
        [-3.07, 0],
        [3.07, 0],
        [0, -3.07],
        [0, 3.07],
      ])
        archWindow(b, x, 13.0, z, 1.0, 1.6, x ? 'x' : 'z');
      b.ink(0x7a3b2e, M.plain).box(0, 18.4, 0, 4, 3.2, 4);
      b.ink(0x455a4c, M.plain).loft([[3.1, 21.6], [3.1, 22.2], [0, 23.8]], square);
      for (const [x, z] of [
        [-2.07, 0],
        [2.07, 0],
        [0, -2.07],
        [0, 2.07],
      ])
        archWindow(b, x, 19.4, z, 0.9, 1.2, x ? 'x' : 'z');
      b.ink(GOLD, M.gold).rod([0, 23.8, 0], [0, 25.4, 0], 0.18, 0.03, 6);
      b.pop();
      // the twin entry gate pillars on the east edge of the courtyard
      b.ink(0x7a3b2e, M.plain);
      for (const s of [1, -1]) b.box(22.0, 0.07, s * 2.8, 0.7, 3.9, 0.7);
      b.ink(GOLD, M.gold);
      for (const s of [1, -1]) {
        b.box(22.0, 3.97, s * 2.8, 0.95, 0.22, 0.95);
        b.loft([[0.32, 0], [0.36, 0.22], [0.2, 0.42], [0, 0.55]], 8, 22.0, 4.19, s * 2.8);
      }
    },
  },
  {
    name: 'Burmese Temple',
    x: 1055.4,
    y: 363.9,
    f(b) {
      b.at(1055.4, 363.9, 0);
      // the courtyard slab
      b.ink(0xd8cbb8, M.stone).box(0, 0, 0, 34, 0.07, 26);
      // white walls under a tiered pyatthat roof: receding gilded tiers and a spire
      b.ink(0xefe9dc, M.white).box(0, 0, 0, 22, 7, 14);
      b.ink(GOLD, M.gold).loft([[12.5, 7], [12.5, 7.8], [8.5, 9.6], [8.5, 10]], rect(14 / 22));
      b.ink(0xefe9dc, M.white).box(0, 10, 0, 13, 2.8, 10);
      b.ink(GOLD, M.gold).loft([[7, 12.8], [7, 13.5], [4, 15], [4, 15.4]], rect(10 / 13));
      b.ink(0xefe9dc, M.white).box(0, 15.4, 0, 6, 2.4, 5);
      b.ink(GOLD, M.gold).loft([[3.6, 17.8], [3.6, 18.4], [0, 19.8]], rect(5 / 6));
      b.ink(GOLD, M.gold).rod([0, 19.8, 0], [0, 21.8, 0], 0.2, 0.03, 6);
      // the dark arched doorway and window row on the white base
      archWindow(b, 11.07, 0, 0, 2.0, 3.0, 'x');
      for (const i of [-4.5, 4.5]) archWindow(b, 11.07, 2.4, i, 1.2, 1.8, 'x');
      for (const i of [-4, 0, 4]) archWindow(b, -11.07, 2.4, i, 1.2, 1.8, 'x');
      for (const i of [-6, 0, 6]) {
        archWindow(b, i, 2.4, -7.07, 1.2, 1.8, 'z');
        archWindow(b, i, 2.4, 7.07, 1.2, 1.8, 'z');
      }
      // the stepped gold hti rings on the spire
      b.ink(GOLD, M.gold);
      for (const [r, y] of [
        [0.5, 20.1],
        [0.42, 20.5],
        [0.34, 20.9],
        [0.26, 21.3],
      ])
        b.loft(
          [
            [r, 0],
            [r * 1.04, 0.06],
            [r * 0.6, 0.14],
          ],
          10,
          0,
          y,
          0,
        );
      // four small white and gold corner stupas
      for (const sx of [1, -1])
        for (const sz of [1, -1]) {
          b.ink(0xefe9dc, M.white).box(sx * 13.5, 0.07, sz * 9.5, 1.7, 0.6, 1.7);
          b.ink(GOLD, M.gold).loft(
            [
              [0.75, 0.67],
              [0.8, 1.0],
              [0.6, 1.6],
              [0.35, 2.0],
              [0.15, 2.2],
              [0, 2.35],
            ],
            8,
            sx * 13.5,
            0,
            sz * 9.5,
          );
          b.ink(GOLD, M.gold).rod([sx * 13.5, 2.35, sz * 9.5], [sx * 13.5, 2.75, sz * 9.5], 0.06, 0.02, 6);
        }
    },
  },
];
