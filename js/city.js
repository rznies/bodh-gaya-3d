// Written by pipeline/init.py, then hand-edited (WO-002); see pipeline/FORMAT.md.
// Places are metres from `origin`: [east, north]. In three.js x is east, y is up and z is minus north.
export const CITY = {
  id: 'bodh-gaya',
  name: 'Bodh Gaya',
  title: 'Bodh Gaya in 3D',
  utm: 45, // zone of the map projection
  south: false,
  origin: [296000, 2733000], // UTM metres, east and north, of the point 0, 0
  grid: { x: -5000, y: -5000, nx: 2, ny: 2 }, // west and south edge, and how many data files of 5 km there are across and up

  // The opening view: over the Mahabodhi Temple in the golden light of a winter afternoon, and the loop the bird flies by itself
  start: {
    at: [788, -233], d: 480, hour: 17.1, weather: 'haze',
    // the way it flies by itself, [east, north, height above the street]: Mahabodhi, the Lotus Pond, the Chinese, Thai,
    // Bhutanese and Japanese temples, the Great Buddha, and back north past Tergar; round and round
    flight: [
      [788, -233, 72], [786.5, -370.9, 58], [580, -260, 62], [368, -176, 66], [137, -433, 60], [81, -635, 56],
      [50, -750, 56], [-191, -824, 62], [-150, -150, 80], [-72, 552, 66], [350, 160, 78],
    ],
  },

  drive: 'left', // side of the road
  boats: [], // the Lilajan/Falgu is dry here: no tugs, barges or ferries
  bird: { plate: 'BR-02 BG', sub: 'बिहार · BIHAR', sign: 'बोध गया · BODH GAYA', noMark: true }, // the tuk-tuk's lettering
  monkShare: 0.14, // share of walking men who are monks; Bangkok default 0.012
  monkRobes: ['c8690f', 'bf5f10', '7a1f2b', '8c2832', '6b1c24'], // Theravada saffron + Tibetan maroon
  ground: [
    [-25000, -25000, 50000, 50000],
    [-8750, -8750, 17500, 17500],
  ],
  extras: 'bodhgaya', // hand-made parts, a folder in js/extras/, or null

  // ---- what the page says ----
  local: 'बोध गया', // the city's name in its own script, and the language of that
  lang: 'hi',
  timeZone: 'Asia/Kolkata', // for the Now button
  about:
    'A realistic 3D model of Bodh Gaya in Bihar, India, that you fly through in the browser: the Mahabodhi Temple and the Bodhi Tree where the Buddha attained enlightenment, the Great Buddha Statue, and the monasteries that Buddhist countries from Thailand to Bhutan have built here for pilgrims. Real building footprints, roads and trees from open map data, seen in the golden haze of a winter afternoon.',
  credit: '© OpenStreetMap contributors, Overture, Google Open Buildings (CC BY 4.0), Copernicus, Meta/WRI', // the line in the corner
  credits: [
    'Buildings, roads, water and place names: Overture Maps Foundation, © OpenStreetMap contributors (ODbL 1.0)',
    'Building heights: Google Open Buildings 2.5D Temporal (CC BY 4.0)',
    'Tree heights: Meta and World Resources Institute canopy height map (CC BY 4.0)',
    'City-wide colour: contains modified Copernicus Sentinel-2 data',
    'Hero sculptures: Mint.gg Mahabodhi Temple (CC0 1.0); Cleveland Museum of Art 1935.146 Pala Buddha (CC0 1.0)',
    'PBR ground textures: Poly Haven (CC0 1.0)',
    'Live weather data: Open-Meteo (CC BY 4.0)',
  ],

  // ---- the shop signs, in place of Bangkok's Thai ----
  words: {
    'ก๋วยเตี๋ยวเรือ ป้าแดง': 'LOTUS CHAI & MOMO',
    'เส้นเล็ก  เส้นหมี่  เย็นตาโฟ  ต้มยำ': 'momo  thukpa  chai  lassi',
    'บะหมี่เกี๊ยว ฮั้วเส็ง': 'BODHI BOOKSHOP',
    'บะหมี่ปู  หมูแดง  เกี๊ยวกุ้ง': 'books  maps  incense',
    'ข้าวมันไก่ เจ๊หมวย': 'DHAMMA GUESTHOUSE',
    'ไก่ต้ม  ไก่ทอด  ข้าวหมูกรอบ': 'rooms  beds  hot water',
    'ร้านยา สุขใจเภสัช': 'PILGRIM PHARMACY',
    'คลังยา ใกล้หมอ': 'CORNER CHEMIST',
    'เปิดทุกวัน 8.00 - 21.00 น.': 'open daily 6 - 21',
    'ผ้าไหม บ้านทอฝัน': 'SILK & SHAWLS',
    'THAI SILK  ผ้าฝ้าย  ผ้าซิ่น': 'silk  wool  cotton',
    'พาหุรัด ผ้าเมตร': 'SHAWLS BY THE YARD',
    'นวดแผนไทย สบายดี': 'MEDITATION MATS',
    'นวดเท้า  นวดน้ำมัน  ประคบสมุนไพร': 'mats  cushions  benches',
    'หอพัก สุขสันต์': 'PILGRIM LODGE',
    'ห้องว่าง  แอร์  พัดลม  รายเดือน': 'rooms  beds  blankets',
    'BAAN KAFE': 'BODHI CAFE',
    'กาแฟโบราณ ลุงชัย': 'MONASTERY KITCHEN',
    'ชา หอมไกล': 'TEA & CHAI',
    'รังนก ฟ้าใส': 'PRAYER BEADS',
    'รังนกแท้  ตุ๋นเย็น  ตุ๋นร้อน': 'mala  beads  bracelets',
    'ใบชา หอมหมื่นลี้': 'DHAMMA TEXTS',
    'ชาอู่หลง  ชาทิกวนอิม': 'sutras  commentaries',
    นวด: 'CHAI',
    ขายยา: 'MEDICINE',
    โรงแรม: 'LODGE',
    ห้องพัก: 'ROOMS',
    กาแฟ: 'CHAI',
    รังนก: 'BOOKS',
    ลูกชิ้นปิ้ง: 'MOMO',
    ก๋วยเตี๋ยวเรือ: 'THUKPA',
    น้ำส้มคั้นสด: 'SUGARCANE JUICE',
    ชานมเย็น: 'MASALA CHAI',
    ผัดไทย: 'CHOWMEIN',
    ข้าวมันไก่: 'THALI',
    'ส้มตำ ไก่ย่าง': 'VEG THALI',
    'หมูปิ้ง ข้าวเหนียว': 'SAMOSAS',
    'โรตี กล้วยหอม': 'PURI SABJI',
    สมูทตี้: 'LASSI',
    แลกเงิน: 'CURRENCY',
    แท็กซี่สายน้ำเพชร: 'PILGRIM TAXI',
    สหมิตรดาวเหนือ: 'BODHI CAB',
    ชุมชนรถเช่าร่มไทร: 'MONASTERY SHUTTLE',
    'อนุสาวรีย์ - สีลม': '7  TEMPLE ROAD',
    'บางกะปิ - สยาม': '12  MARKET SQUARE',
    'มีนบุรี - หัวลำโพง': '20  STATION',
    'รังสิต - จตุจักร': '31  GREAT BUDDHA',
    รถโดยสารปรับอากาศ: 'PILGRIM BUS',
    'รถเมล์ไฟฟ้า ไร้ควัน': 'ELECTRIC BUS',
    รุ่งฟ้าทัศนาจร: 'BODHI TOURS',
    'ลมใต้ ทัวร์': 'SILK ROAD COACHES',
    'น้ำแข็งหลอด ลุงชัย': 'POLAR ICE',
    'ตลาด - สถานี - วัด': 'MOVERS',
    'น้ำเต้าหู้ ร้อน': 'FRESH BREAD',
  },

  // ---- how it differs from other cities ----
  tuktuks: true, // auto-rickshaws on the streets too
  motorbikes: 0.7, // how many thread through the queues; 0.12 unless given
  taxiShare: 0.12, // a quarter of that unless given
  // their paint: [colour, tone]; tone 1 is yellow above — the black-and-yellow and green-and-yellow cabs of Indian towns
  taxis: [
    [[0.02, 0.02, 0.022], 1],
    [[0.02, 0.02, 0.022], 1],
    [[0.015, 0.2, 0.05], 1],
    [[0.015, 0.2, 0.05], 1],
    [[0.6, 0.38, 0.01], 0],
  ],
  climate: { latitude: 24.7, declination: -16, noon: 11.9 }, // the sun: declination of the season, clock time at which it is highest
  middle: [788, -233], // where the town lights the clouds most: the Mahabodhi Temple
  bare: [[788, -233, 65], [-191, -824, 38], [875, -233, 18], [900, -233, 18], [925, -233, 18], [156, -433, 18]], // no trees in these circles: the Mahabodhi precinct, the Great Buddha plaza, the East Approach Corridor (east 863..936) and the Royal Thai Monastery's east porch (WO-068)
  water: [0.22, 0.18, 0.13], // colour of wide water, linear: the dusty Lilajan
  // still water that keeps a clear mirror, and the dry-season bed of the Falgu: [middle east, middle north, half width, half height]
  ponds: [[786.5, -370.9, 44, 41]], // Muchalinda Lotus Pond, south of the Mahabodhi Temple — surveyed open water (bbox 746.0..827.3 east, -414.4..-325.8 north, 4614 m²); half height 41 (WO-042) puts the north water edge at scene z = 329.9 so the north-bank ghat (z 325.7..330.0) stays walkable
  dryRiver: [[2300, 0, 1250, 5200]], // the Lilajan/Falgu east of town reads as golden sand, full tile edge to edge

  // ---- the landmarks the page knows by name, how each looks best, and one fact ----
  // id, name, local name, east, north, look-at height, distance, turn, tilt, best hour, fact, height of the label, weather if not clear
  spots: [
    ['mahabodhi', 'Mahabodhi Temple', 'महाबोधि मंदिर', 787.8, -232.6, 26, 380, 40, 12, 17.1, 'The 52-metre brick shikhara over the spot where the Buddha found enlightenment; a UNESCO World Heritage Site since 2002.', 62, 'haze'],
    ['lotus-pond', 'Muchalinda Lotus Pond', 'मुचलिंद सरोवर', 786.5, -370.9, 3, 230, 15, 26, 7.4, 'The pond where the Buddha spent his sixth week after enlightenment, sheltered from the rain by the serpent king Muchalinda.', 16],
    ['great-buddha', 'Great Buddha Statue', 'विशाल बुद्ध प्रतिमा', -191.4, -823.6, 13, 300, 90, 9, 16.6, 'A 25-metre sandstone Buddha seated on a lotus in dhyana mudra, ringed by his ten principal disciples and inaugurated in 1989.', 32],
    ['royal-thai', 'Royal Thai Monastery', 'रॉयल थाई मठ', 137.0, -433.3, 13, 330, 155, 13, 9.0, 'Wat Thai Buddhagaya: a royal Thai monastery with tiered gilded roofs, built for Thai pilgrims in the 1950s.', 30],
    ['tegar', 'Tergar Monastery', 'तेरगर मठ', -71.7, 552.5, 11, 360, -55, 12, 9.8, 'The Indian seat of the Karmapa, with a gold-roofed prayer hall around a courtyard.', 26],
    ['karma', 'Karma Temple', 'कर्मा मंदिर', -87.4, -711.0, 9, 260, 115, 14, 10.5, 'A Karma Kagyu temple with white walls and a crimson frieze, a short walk from the Great Buddha Statue.', 22],
    ['indosan', 'Indosan Nippon Japanese Temple', 'इंडोसन निप्पॉन जापानी मंदिर', 50.3, -749.7, 9, 280, -100, 12, 8.4, 'A Japanese temple with a large bronze Buddha in its garden, built by Japanese Buddhists in the 1970s.', 22],
    ['daijokyo', 'Daijokyo Buddhist House', 'दाइजोक्यो बौद्ध भवन', -142.3, -745.6, 7, 250, 35, 16, 11.0, 'A Japanese Buddhist house and school beside the Great Buddha Statue.', 18],
    ['bhutanese', 'Bhutanese Temple', 'भूटानी मठ', 80.9, -635.2, 8, 240, -145, 14, 9.4, 'A Bhutanese monastery with a gilded roof and a broad crimson band, built for pilgrims from Bhutan.', 20],
    ['chinese', 'Chinese Temple', 'चीनी मंदिर', 368.1, -176.0, 9, 290, 25, 12, 16.9, 'A Chinese temple with upturned eaves, red pillars and lanterns.', 22],
    ['vietnamese', 'Vien-Giak Vietnamese Temple', 'वियन गिआक वियतनामी मंदिर', 408.7, 49.5, 10, 310, -115, 12, 8.1, 'The Vien-Giak temple, with a multi-storey tower and tiled roofs, built by Vietnamese Buddhists.', 24],
    ['sujata', 'Sujata Stupa', 'सुजाता स्तूप', 2005.5, -29.2, 7, 270, -65, 15, 16.7, 'A three-phase Pala-period brick stupa raised over earlier strata at Bakraur, marking where the village girl Sujata offered the Buddha kheer before his enlightenment; an ASI-protected monument.', 18],
    ['burmese', 'Burmese Temple', 'बर्मी मठ', 1055.4, 363.9, 10, 260, -145, 14, 16.5, 'Myanmar Vihar: a stepped Burmese monastery with tiered gilded spire overlooking the eastern lanes toward the Mahabodhi Temple.', 22],
    ['museum', 'Archaeological Museum', 'पुरातत्व संग्रहालय', 389.3, -348.2, 6, 220, 145, 18, 16.5, 'A colonial-era museum housing Pala-period sculptures, carved railings, and stone reliefs recovered from the Mahabodhi precinct.', 16],
    ['shechen', 'Shechen Tibetan Temple', 'शेचेन तिब्बती मठ', 379.8, -76.6, 8, 250, 145, 17, 16.5, 'A Nyingma Tibetan monastery founded by Dilgo Khyentse Rinpoche, with a crimson-friezed prayer hall and Institute wing.', 20],
    ['mongolian', 'Mongolian Temple', 'मंगोलियाई मठ', -131.6, -642.0, 9, 240, 145, 16, 16.5, 'A Mongolian Buddhist temple with tiered green roofs, upturned gold corners, and a crimson frieze.', 22],
    ['amitabha', 'Amitabha Foundation Rotunda', 'अमिताभ ध्यान मंडप', 710.4, 226.2, 8, 230, 145, 18, 16.5, 'A 20-sided circular meditation hall topped by a saffron-gold dome and slender stupa spire.', 19],
    ['kalachakra', 'Kalachakra Mandala Pavilion', 'कालचक्र मंडप', 898.6, -214.3, 4, 150, 145, 16, 16.5, 'An open six-pillar gilded pavilion sheltering a central mandala altar beside the Mahabodhi precinct.', 12],
    ['sri-lankan', 'Sri Lankan Temple', 'श्रीलंकाई बौद्ध विहार', 632.9, -120.9, 10, 260, 145, 14, 16.5, 'The Jaya Sri Maha Bodhi Viharaya of the Mahabodhi Society: a whitewashed Kandyan vihara hall and a gleaming white bell dagoba with a gold hti spire.', 24],
    ['bangladesh', 'Bangladesh Buddhist Monastery', 'बांग्लादेश बौद्ध मठ', 259.5, -384.5, 8, 240, 150, 15, 9.2, 'A Bengali Buddhist monastery with arched porticoes, a saffron-banded hall and a stepped golden mini-shikhara on its courtyard axis.', 20],
    ['cambodian', 'Cambodian Buddhist Monastery', 'कंबोडियाई बौद्ध मठ', -105.0, -896.0, 9, 260, 80, 13, 16.6, 'A Khmer ordination hall with steeply tiered saffron-gold roofs and chofah finials, and a lotus-crown prang spire, near the Great Buddha Statue.', 22],
    ['metta-buddharam', 'Metta Buddharam Temple', 'मेत्ता बुद्धधरम मंदिर', -262.1, 147.7, 9, 260, -60, 13, 9.6, 'Wat Mettabuddharam: a pure white modern temple with tiered silver roofs and gold spires, named for metta, the practice of loving-kindness.', 24],
  ],
  tour: ['mahabodhi', 'lotus-pond', 'chinese', 'royal-thai', 'bhutanese', 'indosan', 'great-buddha', 'tegar'],
};
