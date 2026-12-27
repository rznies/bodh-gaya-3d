#!/usr/bin/env python3
"""Shops for the map (shops.json): real places from Overture theme=places, cleaned, classified and projected to map metres."""

import json
from collections import Counter

import numpy as np

from common import alone, grown, say

BUDDHIST_KEYWORDS = (
    "buddh", "vihara", "vihar", "monastery", "wat ", "stupa", "dharma", "dhamma", "monlam", "sangha",
    "rinpoche", "tibetan", "mahabodhi", "nyingma", "kagyu", "tergar", "daijokyo", "nipponji",
    "vipassana", "meditation",
)
SPAM_KEYWORDS = ("awpl", "jcb operator", "wedding planner")
# Countries whose places of worship in Bodh Gaya are Buddhist, whatever the tag says
BUDDHIST_HINTS = (
    "butanese", "bhutanese", "bhutan", "tibet", "vietnam", "cambod", "combod", "thai", "burm",
    "myanmar", "sri lank", "japanese", "chinese", "mongol",
)
# Hindu name parts that veto the hints above, so real Hindu temples keep their tag
HINDU_MARKERS = ("shiv", "ram", "hanuman", "kali", "durga", "vishnu", "mahadev", "ganesh", "mandir", "devi", "shaiv")
CLOSED = ("permanently_closed", "temporarily_closed")


def _buddhist_name(lowered):
    """True when the name itself reads Buddhist, whatever the category tag says."""
    if any(k in lowered for k in BUDDHIST_KEYWORDS):
        return True
    if any(h in lowered for h in HINDU_MARKERS):
        return False
    return "temple" in lowered or any(k in lowered for k in BUDDHIST_HINTS)


def normalize_category(name, basic_category, taxonomy):
    """One lowercase category: taxonomy primary, else basic_category, else empty.

    A name that reads Buddhist overrides a Hindu or empty tag ("The Royal Butanese
    Temple" is a Buddhist temple); Hindu name parts veto the "temple" hint, so real
    Hindu temples ("Shiv Mandir") keep their tag.
    """
    primary = taxonomy.get("primary") if isinstance(taxonomy, dict) else None
    if not isinstance(primary, str):
        primary = None
    category = str(primary or basic_category or "").strip().lower()
    if _buddhist_name((name or "").lower()) and ("hindu" in category or category in ("", "unknown")):
        return "buddhist_place_of_worship"
    return category


def extract_provenance(sources):
    """Verified when a human-mapped dataset (OpenStreetMap) stands behind the place, else estimated."""
    for s in sources or []:
        if isinstance(s, dict) and str(s.get("dataset") or "").strip().lower() == "openstreetmap":
            return "verified"
    return "estimated"


def is_kept_place(row, min_confidence=0.55):
    """True for a real, open, confidently mapped place with a usable name and category."""
    if str(row.get("operating_status") or "").strip().lower() in CLOSED:
        return False
    name = str(row.get("name") or "").strip()
    if not 3 <= len(name) <= 64:
        return False
    confidence = row.get("confidence")
    if confidence is None or confidence < min_confidence:
        return False
    if any(k in name.lower() for k in SPAM_KEYWORDS):
        return False
    category = normalize_category(name, row.get("basic_category"), row.get("taxonomy"))
    return category not in ("", "unknown")


def _source_names(sources):
    """Unique dataset names behind a place, in order of first appearance."""
    names = []
    for s in sources or []:
        if isinstance(s, dict):
            d = str(s.get("dataset") or "").strip()
            if d and d not in names:
                names.append(d)
    return names


def clean_places(rows, xy_fn=None, box=None, min_confidence=0.55):
    """Filter, classify, deduplicate and project place rows into shops.json entries.

    rows are dicts with id, name, local_name, lon, lat, confidence, basic_category,
    taxonomy, operating_status and sources. xy_fn maps an (n, 2) lon/lat numpy array
    to metres from the city origin (None lets lon/lat through, handy in tests); box,
    when given, is (west, south, east, north) in those metres and outside rows drop.
    """
    best = {}
    for r in rows:
        if not is_kept_place(r, min_confidence):
            continue
        name = str(r.get("name") or "").strip()
        key = (name.lower(), round(float(r["lon"]), 4), round(float(r["lat"]), 4))
        if key not in best or r["confidence"] > best[key]["confidence"]:
            best[key] = r
    out = []
    for r in best.values():
        name = str(r.get("name") or "").strip()
        if xy_fn is None:
            east, north = float(r["lon"]), float(r["lat"])
        else:
            east, north = xy_fn(np.array([[float(r["lon"]), float(r["lat"])]]))[0]
        east, north = round(float(east), 1), round(float(north), 1)
        if box is not None:
            w, s, e, n = box
            if not (w <= east <= e and s <= north <= n):
                continue
        sources = r.get("sources")
        out.append({
            "id": "" if r.get("id") is None else str(r["id"]),
            "name": name,
            "local": str(r.get("local_name") or ""),
            "east": east,
            "north": north,
            "category": normalize_category(name, r.get("basic_category"), r.get("taxonomy")),
            "confidence": round(float(r["confidence"]), 3),
            "provenance": extract_provenance(sources),
            "sources": _source_names(sources),
        })
    return sorted(out, key=lambda r: (-r["confidence"], r["name"]))


def display_names(raw_names):
    """(name, local_name) for one raw Overture ``names`` value; pure, so tests need no parquet/pyarrow.

    Mirrors places.names(): English from common.en, else the primary when it is Latin script,
    and local is the primary when it differs. Fallback: when no English or Latin name exists
    but a non-Latin primary does (Thai, Devanagari, Burmese monasteries), the primary becomes
    the display name and local stays empty, so the place is kept instead of dropped for a
    blank name.
    """
    n = raw_names or {}
    main, common = (n.get("primary") or "").strip(), dict(n.get("common") or {})
    latin = main if main.isascii() or all(ord(c) < 0x250 for c in main) else ""
    en = (common.get("en") or latin).strip()
    local = main if main != en else ""
    if not en and local:
        en, local = local, ""
    return en, local


def run(city):
    # heavy readers stay out of the module import, so the pure functions above test without them
    import pyarrow.parquet as pq
    import shapely

    t = pq.read_table(city.work / "place.parquet")
    points = shapely.from_wkb(t["geometry"].to_numpy(zero_copy_only=False))
    lonlat = shapely.get_coordinates(shapely.centroid(points))
    cols = {c: t[c].to_pylist() for c in ("id", "names", "confidence", "basic_category", "taxonomy", "operating_status", "sources")}
    rows = []
    for i in range(t.num_rows):
        name, local = display_names(cols["names"][i])
        rows.append({
            "id": cols["id"][i],
            "name": name,
            "local_name": local,
            "lon": float(lonlat[i, 0]),
            "lat": float(lonlat[i, 1]),
            "confidence": cols["confidence"][i],
            "basic_category": cols["basic_category"][i],
            "taxonomy": cols["taxonomy"][i],
            "operating_status": cols["operating_status"][i],
            "sources": cols["sources"][i],
        })
    cleaned = clean_places(rows, xy_fn=city.xy, box=grown(city.box, 500))
    lines = ",\n".join(json.dumps(r, ensure_ascii=False, separators=(",", ":")) for r in cleaned)
    (city.out / "shops.json").write_text(f"[\n{lines}\n]" if cleaned else "[]", encoding="utf-8")
    verified = sum(1 for r in cleaned if r["provenance"] == "verified")
    say(f"shops: {len(cleaned):,} kept, {verified:,} verified and {len(cleaned) - verified:,} estimated")
    top = Counter(r["category"] for r in cleaned).most_common(8)
    if top:
        say("top categories:", ", ".join(f"{c} {n:,}" for c, n in top))


if __name__ == "__main__":
    alone(run, __doc__)
