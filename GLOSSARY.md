# Bodh Gaya 3D

A playable, non-commercial 3D browser model of Bodh Gaya, Bihar, India built from open geospatial data, custom landmarks, and authentic street-level detail.

## Language

### Spatial Coordinates

**Map Point**:
A position expressed as `[east, north]` metres from `CITY.origin` (`296000, 2733000`, UTM Zone 45N). Used in `js/city.js`, `pipeline/lookup.py`, `ground.js`, and `page.js`.
_Avoid_: World point, scene coordinate

**Scene Point**:
A Three.js position expressed as `[x, y, z]` metres where `x = east`, `y = up`, and `z = -north`. Used inside render code and `tools/check.mjs --at`.
_Avoid_: Map point, lat/lon

**Plot**:
A cleared rectangular ground boundary in **Map Points** reserved for a **Landmark** so generated footprints do not overlap it.
_Avoid_: Pad, lot, zone, bounding box

### World Elements

**Landmark**:
A bespoke sacred, civic, or monastery structure placed on a cleared **Plot** (either procedural geometry or a loaded GLB hero mesh).
_Avoid_: Hero building (when referring to generic buildings), monument (unless historical)

**Spot**:
A named camera preset listed in `CITY.spots` that the UI can jump to and search (includes **Landmarks** and natural sites such as **Muchalinda Lotus Pond**).
_Avoid_: Waypoint, marker, pin

**Shop**:
A verified real-world business or service POI (hotel, cafe, restaurant, pharmacy, bank, monastery office, travel agency) anchored to a real building edge along a street.
_Avoid_: Placeholder sign, fake business, generic storefront

**Shopfront**:
The ground-floor street-facing wall of a building that carries a **Shop** signboard, awning, or rolling shutter—always oriented toward the highest-class adjacent road.
_Avoid_: Facade (when specifically referring to ground-floor retail frontage)

**Falgu Sandbar**:
The wide dry-season golden sandy riverbed of the Lilājān/Falgu River on the east side of town, carrying only a thin meandering water channel.
_Avoid_: River mirror, floodwater channel

**Muchalinda Lotus Pond**:
The sacred still-water pond immediately south of the Mahabodhi Temple that retains reflective mirror water.
_Avoid_: Lake, canal, pool

**Dungeshwari Hills**:
The Pragbodhi hills visible northeast of Bodh Gaya across the **Falgu Sandbar** that form the horizon backdrop.
_Avoid_: Mountains, background ridge

### Data Provenance

**Verified**:
Geometry, heights, or **Shop** names mapped directly by people or curated with a cited source URL (e.g., OSM geometry, verified monastery facts, high-confidence curated overrides).
_Avoid_: Real (when ambiguous), ground truth

**Estimated**:
Values inferred from satellite imagery or ML datasets (e.g., Google Open Buildings footprints/2.5D heights, Meta/WRI canopy height, SRTM/ALOS elevation).
_Avoid_: Measured (unless instrument-surveyed)

**Procedural**:
Visual detail synthesized in code or shaders for authenticity without claiming literal real-world measurement (e.g., brick side walls, shutter textures, rooftop tanks, generic traffic, scattered ambient trees).
_Avoid_: Fake, AI-hallucinated
