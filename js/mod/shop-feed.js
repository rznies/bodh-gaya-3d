// Real Bodh Gaya shopfronts: maps data/shops.json (the 699 real Shops of WO-008) onto the 48 wide + 16 upright sign
// slots of js/mod/shopart.js — real English names with Devanagari category subtitles — and formats each Shop as a
// searchable place for js/spots.js. Pure module: no imports at all, so it cannot create an import cycle with
// shopart.js; the font strings below mirror its FONTS on purpose.

const TH = 'Kanit, Loma, sans-serif',
  FAT = '"Chonburi", Kanit, Loma, serif',
  SOFT = 'Mitr, Kanit, Loma, sans-serif',
  PEN = 'Sriracha, Kanit, Loma, cursive',
  DEV = '"Noto Sans Devanagari", Kanit, sans-serif';

// ---- Devanagari category subtitles ----
const LABEL = {
  hotel: 'होटल · GUEST HOUSE',
  resort: 'होटल · GUEST HOUSE',
  lodging: 'होटल · GUEST HOUSE',
  lodge: 'होटल · GUEST HOUSE',
  buddhist_place_of_worship: 'बौद्ध मठ · MONASTERY',
  religious_organization: 'बौद्ध मठ · MONASTERY',
  hindu_place_of_worship: 'मंदिर · TEMPLE',
  restaurant: 'भोजनालय · RESTAURANT',
  indian_restaurant: 'भोजनालय · RESTAURANT',
  thai_restaurant: 'भोजनालय · RESTAURANT',
  pizza_restaurant: 'भोजनालय · RESTAURANT',
  cafe: 'चाय और कॉफ़ी · CAFE',
  bank: 'बैंक · BANK',
  bank_or_credit_union: 'बैंक · BANK',
  atm: 'बैंक · BANK',
  travel_service: 'यात्रा सेवा · TRAVEL',
  tour_operator: 'यात्रा सेवा · TRAVEL',
  school: 'विद्यालय · SCHOOL',
  college_university: 'विद्यालय · SCHOOL',
  education: 'विद्यालय · SCHOOL',
  high_school: 'विद्यालय · SCHOOL',
  hospital: 'स्वास्थ्य · CLINIC',
  doctors_office: 'स्वास्थ्य · CLINIC',
  clinic: 'स्वास्थ्य · CLINIC',
  pharmacy: 'स्वास्थ्य · CLINIC',
  yoga_studio: 'योग व ध्यान · YOGA',
  spa: 'योग व ध्यान · YOGA',
};
// the long tail of categories falls through these substring rules, in order, into the labels above
const RULES = [
  [/hotel|resort|lodg|hostel|bed_and_breakfast|guest/, LABEL.hotel],
  [/monast|meditation/, LABEL.buddhist_place_of_worship],
  [/worship|temple|chapel/, LABEL.hindu_place_of_worship],
  [/restaurant|eatery|dhaba/, LABEL.restaurant],
  [/cafe|coffee|bakery|tea|smoothie|juice/, LABEL.cafe],
  [/bank|atm|credit|currency|financial|money/, LABEL.bank],
  [/travel|tour|taxi/, LABEL.travel_service],
  [/school|college|education|university|preschool|tutor|training|test_prep/, LABEL.school],
  [/yoga|gym|spa|fitness/, LABEL.yoga_studio],
  [/hospital|clinic|doctor|pharmacy|dental|health|laboratory|diagnostic|care|surgery/, LABEL.hospital],
];
export function devanagariLabel(category) {
  const c = String(category || '').toLowerCase();
  if (LABEL[c]) return LABEL[c];
  for (const [re, label] of RULES) if (re.test(c)) return label;
  return 'बोध गया · BODH GAYA';
}

// ---- the 48 wide signs: three per kind of shop, in ROOMS order (js/mod/shopart.js) ----
// which real categories each triple of wide signs is drawn from
const TRIPLES = [
  ['restaurant', 'indian_restaurant', 'thai_restaurant', 'pizza_restaurant', 'vegetarian_restaurant', 'fast_food_restaurant', 'asian_fusion_restaurant', 'italian_restaurant', 'japanese_restaurant', 'theme_restaurant'], // 0 noodles -> restaurants
  ['pharmacy', 'hospital', 'doctors_office', 'clinic', 'dental_clinic', 'health_care', 'diagnostic_imaging', 'laboratory', 'b2b_clinical_lab', 'outpatient_care_facility', 'oral_and_maxillofacial_surgery'], // 1 pharmacy -> health
  ['bank', 'bank_or_credit_union', 'atm', 'credit_union', 'currency_exchange', 'financial_service', 'money_transfer_service'], // 2 gold -> banks
  ['clothing_store', 'clothing_company', 'uniform_store', 'hair_salon', 'beauty_salon', 'dry_cleaning'], // 3 tailor -> clothes and salons
  ['hardware_store', 'building_supply_store', 'building_or_construction_service', 'painting', 'windows_installation', 'electronic_parts_supplier'], // 4 hardware
  ['mobile_phone_store', 'computer_store', 'electronics_store', 'car_stereo_store', 'audio_visual_equipment_store', 'telecommunications_company'], // 5 phones -> electronics
  ['indian_grocery_store', 'organic_grocery_store', 'warehouse_club_store', 'delicatessen', 'grocery_or_supermarket'], // 6 grocery
  ['yoga_studio', 'gym', 'meditation_center', 'spa'], // 7 massage -> yoga and meditation
  ['hotel', 'resort', 'lodging', 'lodge', 'hostel', 'bed_and_breakfast', 'holiday_rental_home', 'apartment', 'retirement_home'], // 8 home -> hotels and guest houses
  ['auto_dealer', 'automotive_service', 'automotive_repair', 'tire_dealer_and_repair', 'auto_parts_store', 'motorcycle_dealer', 'truck_dealer', 'tractor_dealer', 'gas_station'], // 9 garage -> auto
  ['cafe', 'coffee_shop', 'tea_room', 'bakery', 'smoothie_juice_bar', 'internet_cafe'], // 10 cafe
  ['shopping', 'shopping_mall', 'flowers_and_gifts_store', 'jewelry_store', 'furniture_store', 'arts_crafts_and_hobby_store'], // 11 store -> gifts and retail
  ['buddhist_place_of_worship', 'hindu_place_of_worship', 'religious_organization', 'christian_place_of_worship', 'muslim_place_of_worship'], // 12 herbs -> monasteries and temples
  ['school', 'college_university', 'education', 'high_school', 'public_school', 'preschool', 'elementary_school', 'language_school', 'medical_school', 'nursing_school', 'specialty_school', 'tutoring_service', 'test_preparation', 'educational_service', 'educational_research_institute'], // 13 clothes -> schools
  ['travel_service', 'tour_operator', 'travel_agent', 'travel_company', 'bus_tour', 'taxi_service', 'travel_and_transportation'], // 14 karaoke -> travel
  ['non_governmental_association', 'social_or_community_service', 'charity_organization', 'government_office', 'post_office', 'real_estate_service', 'real_estate_agent', 'professional_service', 'legal_service', 'engineering_service', 'historic_site', 'cultural_center', 'library', 'history_museum', 'monument', 'party_and_event_planning', 'music_venue', 'arts_and_entertainment', 'wedding_chapel', 'property_management', 'manufacturer', 'agricultural_service', 'natural_gas_utility_provider'], // 15 clinic -> civic and services
];
// look, background, letters, second colour, icon, font — weathered Indian painted metal and flex: saffron and marigold,
// terracotta, royal blue, cream and crimson, deep green and gold, teal and white
const STYLE = [
  [['bar', '#f2b90f', '#7a0d10', '#fff4d6', 'bowl', FAT], ['light', '#fff4d6', '#b3161b', '#e58a2e', 'bowl', TH], ['bar', '#b5130f', '#ffe45c', '#7a0d10', '', SOFT]],
  [['icon', '#ffffff', '#0b7a3c', '#0b7a3c', 'cross', TH], ['icon', '#0f8a4a', '#ffffff', '#d8ffe4', 'cross', SOFT], ['light', '#e9f7ef', '#0b6b3c', '#0a7bb5', 'cross', TH]],
  [['bar', '#0c3f94', '#ffef5a', '#ffffff', '', FAT], ['light', '#0b2f6e', '#ffffff', '#ffd84a', '', TH], ['stripe', '#ffffff', '#0c3f94', '#f7a800', '', SOFT]],
  [['bar', '#1c5c34', '#fff1b8', '#ffd35a', 'coat', FAT], ['light', '#5a1f63', '#ffd9f2', '#f3b84a', '', PEN], ['serif', '#14203c', '#e9d8a6', '#e9d8a6', 'coat', FAT]],
  [['bar', '#f2b90f', '#0c2f7c', '#c4161c', 'tool', FAT], ['bar', '#0c3f94', '#ffef5a', '#ffffff', 'bolt', TH], ['light', '#f7f5ee', '#b3161b', '#0c2f7c', 'gear', TH]],
  [['grad', '#e0218a', '#ffffff', '#ffe95a', 'phone', SOFT], ['grad', '#ff6a00', '#ffffff', '#2a0d00', 'phone', TH], ['light', '#ffffff', '#0a58ca', '#e0218a', 'phone', TH]],
  [['bar', '#1c5c34', '#fff1b8', '#ffd35a', '', TH], ['stripe', '#ffffff', '#0b4ea2', '#f7a800', '', SOFT], ['light', '#eaf3ff', '#0b4ea2', '#c4161c', '', TH]],
  [['bar', '#f6c21c', '#7a0d10', '#ffffff', 'lotus', FAT], ['light', '#2b2018', '#f0d9ae', '#e58a2e', 'lotus', FAT], ['serif', '#e86a10', '#fff8e0', '#fff8e0', 'lotus', SOFT]],
  [['bar', '#0b2f6e', '#ffffff', '#ffd84a', '', FAT], ['light', '#fff4d6', '#b3161b', '#0b2f6e', '', TH], ['grad', '#14203c', '#e9d8a6', '#0b2f6e', '', FAT]],
  [['bar', '#111418', '#ffe21a', '#ff5a1f', 'gear', TH], ['bar', '#d8261c', '#ffffff', '#ffe45c', 'gear', FAT], ['light', '#f4f1e4', '#10316b', '#c4161c', 'tool', PEN]],
  [['serif', '#2a1810', '#f4e6cb', '#d8a25a', 'cup', FAT], ['bar', '#5b2f14', '#ffe2a0', '#ffe2a0', 'cup', PEN], ['light', '#fdf6ec', '#8a4b1f', '#e58a2e', 'cup', SOFT]],
  [['bar', '#0e6b78', '#ffffff', '#ffe27a', '', SOFT], ['light', '#ffffff', '#c4161c', '#111111', '', TH], ['stripe', '#19a0d8', '#fff36a', '#ffffff', '', SOFT]],
  [['bar', '#7a120e', '#ffd98a', '#ffd98a', 'lotus', FAT], ['light', '#f6c21c', '#7a120e', '#b5130f', 'lotus', TH], ['serif', '#b5130f', '#ffe9a6', '#ffe9a6', 'lotus', FAT]],
  [['bar', '#0f2f6e', '#ffffff', '#ffd84a', '', TH], ['light', '#ffffff', '#0b2f7c', '#c4161c', '', FAT], ['stripe', '#ffe21a', '#0b2f7c', '#c4161c', '', TH]],
  [['grad', '#0e6b78', '#ffffff', '#0a58ca', 'star', SOFT], ['bar', '#0a58ca', '#ffffff', '#ff7a2a', '', FAT], ['light', '#eaf3ff', '#0a58ca', '#e86a10', '', TH]],
  [['bar', '#f4f1e4', '#b3161b', '#1c5c34', '', TH], ['light', '#1c5c34', '#fff1b8', '#ffd35a', '', SOFT], ['serif', '#14203c', '#e9d8a6', '#e9d8a6', '', FAT]],
];
// when a triple has fewer than three real Shops, the slot falls back to the category's own board, in Devanagari
const FILLER = [
  ['भोजनालय', 'RESTAURANT · BODH GAYA'],
  ['स्वास्थ्य', 'CLINIC · BODH GAYA'],
  ['बैंक', 'BANK · BODH GAYA'],
  ['वस्त्रालय', 'CLOTHES · BODH GAYA'],
  ['हार्डवेयर', 'HARDWARE · BODH GAYA'],
  ['मोबाइल', 'MOBILES · BODH GAYA'],
  ['किराना', 'GROCERY · BODH GAYA'],
  ['योग केंद्र', 'YOGA · BODH GAYA'],
  ['अतिथि गृह', 'GUEST HOUSE · BODH GAYA'],
  ['ऑटो डीलर', 'AUTO DEALER · BODH GAYA'],
  ['चाय और कॉफ़ी', 'CAFE · BODH GAYA'],
  ['दुकान', 'STORE · BODH GAYA'],
  ['बौद्ध मठ', 'MONASTERY · BODH GAYA'],
  ['विद्यालय', 'SCHOOL · BODH GAYA'],
  ['यात्रा सेवा', 'TRAVEL · BODH GAYA'],
  ['बोध गया', 'BODH GAYA'],
];

// the sixteen upright lightboxes. Slots 1, 2, 4, 6, 8 and 11 are the warm ones — lodgings, monasteries, temples, the
// pharmacy and the clinic — which KIT_FS in js/mod/signs.js keeps glowing at night; the rest dim to shuttered retail.
const TALL = [
  ['भोजन', 'FOOD', '#f6c21c', '#7a0d10'],
  ['होटल', 'HOTEL', '#0b2f6e', '#ffffff'],
  ['मठ', 'MONASTERY', '#7a120e', '#ffd98a'],
  ['चाय', 'CHAI', '#5b2f14', '#ffe2a0'],
  ['दवा', 'PHARMACY', '#ffffff', '#0b7a3c'],
  ['बैंक', 'BANK', '#0c3f94', '#ffef5a'],
  ['मंदिर', 'TEMPLE', '#b5130f', '#ffe9a6'],
  ['यात्रा', 'TRAVEL', '#0e6b78', '#ffffff'],
  ['अतिथि', 'GUEST HOUSE', '#14203c', '#e9d8a6'],
  ['योग', 'YOGA', '#e86a10', '#fff8e0'],
  ['विद्यालय', 'SCHOOL', '#0f2f6e', '#ffffff'],
  ['स्वास्थ्य', 'CLINIC', '#e9f7ef', '#0b6b3c'],
  ['ऑटो', 'AUTO', '#111418', '#ffe21a'],
  ['दुकान', 'STORE', '#1c5c34', '#fff1b8'],
  ['मोबाइल', 'MOBILE', '#0a58ca', '#ffe95a'],
  ['बोधगया', 'BODH GAYA', '#f4f1e4', '#b3161b'],
];

// ---- name hygiene: the feed carries a little data dirt ----
const clean = (name) => {
  const t = String(name || '').replace(/\s+/g, ' ').trim();
  if (t.length < 3) return '';
  if (/land of enlightenment/i.test(t)) return '';
  if (/^bodh\s?gaya[,\s-]*india$/i.test(t)) return '';
  return t;
};
// sign boards are narrow: shorten long names at a word boundary, never mid-word when a space is near the cut
const short = (name, max = 28) => {
  if (name.length <= max) return name;
  const cut = name.slice(0, max - 1),
    sp = cut.lastIndexOf(' ');
  return (sp > max / 2 ? cut.slice(0, sp) : cut).replace(/[\s,;&\-–]+$/, '') + '…';
};

// { wide, tall }: exactly 48 wide tuples [look, mainLine, smallLine, bg, fg, accent, icon, font] and 16 tall tuples
// [topLine, subLine, bg, fg], matching the WIDE and TALL shapes of js/mod/shopart.js
export function buildSignSlots(shops) {
  const list = Array.isArray(shops) ? shops : [],
    best = new Map(); // lowercase name -> the entry that represents it: verified first, then confidence
  for (const s of list) {
    const name = clean(s && s.name);
    if (!name) continue;
    const key = name.toLowerCase(),
      cur = best.get(key),
      verified = s.provenance === 'verified' ? 1 : 0,
      confidence = s.confidence || 0;
    if (!cur || verified > cur.verified || (verified === cur.verified && confidence > cur.confidence))
      best.set(key, { name, category: s.category, verified, confidence });
  }
  const pools = TRIPLES.map(() => []);
  for (const e of best.values()) {
    const t = TRIPLES.findIndex((cats) => cats.includes(e.category));
    if (t >= 0) pools[t].push(e);
  }
  const wide = [];
  for (let t = 0; t < 16; t++) {
    const pool = pools[t].sort((a, b) => b.verified - a.verified || b.confidence - a.confidence);
    for (let i = 0; i < 3; i++) {
      const [look, bg, ink, two, ic, font] = STYLE[t][i],
        s = pool[i];
      if (s) wide.push([look, short(s.name), devanagariLabel(s.category), bg, ink, two, ic, font]);
      else wide.push([look, FILLER[t][0], FILLER[t][1], bg, ink, two, ic, DEV]);
    }
  }
  return { wide, tall: TALL };
}

// A Shop as a searchable place: [name, local name, east, north, distance to see it from, kind]. Monasteries, temples
// and lodgings are seen from further off than an ordinary shop.
const FAR = /hotel|resort|lodg|guest|hostel|bed_and_breakfast|worship|temple|monast|religious|meditation/i;
export const shopListEntry = (s) => [s.name, s.local || '', s.east, s.north, FAR.test(String(s.category || '')) ? 220 : 160, 'b'];
