"""Unit tests for pipeline/shops.py. Pure functions only: no network, no parquet files."""

import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))  # pipeline/ itself, so `import shops` works from the repo root too

import numpy as np

from shops import BUDDHIST_KEYWORDS, SPAM_KEYWORDS, clean_places, display_names, extract_provenance, is_kept_place, normalize_category


def row(**over):
    """One place row as clean_places receives it; override any field per test."""
    r = {
        "id": "ov-1",
        "name": "Hotel Star Bodh Gaya",
        "local_name": None,
        "lon": 84.9901,
        "lat": 24.6902,
        "confidence": 0.986,
        "basic_category": "hotel",
        "taxonomy": {"primary": "hotel"},
        "operating_status": "open",
        "sources": [{"dataset": "OpenStreetMap", "license": "ODbL", "confidence": 0.9}],
    }
    r.update(over)
    return r


def xy_stub(a):
    """Stand-in for city.xy: degrees to metres (x1000); also checks the call shape clean_places must use."""
    assert isinstance(a, np.ndarray) and a.shape == (1, 2), f"xy_fn received {type(a).__name__} {getattr(a, 'shape', '')}"
    return a * 1000


class KeywordTableTests(unittest.TestCase):
    def test_buddhist_keywords_match_the_spec(self):
        self.assertEqual(
            BUDDHIST_KEYWORDS,
            (
                "buddh", "vihara", "vihar", "monastery", "wat ", "stupa", "dharma", "dhamma", "monlam", "sangha",
                "rinpoche", "tibetan", "mahabodhi", "nyingma", "kagyu", "tergar", "daijokyo", "nipponji",
                "vipassana", "meditation",
            ),
        )

    def test_spam_keywords_match_the_spec(self):
        self.assertEqual(SPAM_KEYWORDS, ("awpl", "jcb operator", "wedding planner"))


class NormalizeCategoryTests(unittest.TestCase):
    def test_taxonomy_primary_wins_over_basic_category(self):
        self.assertEqual(normalize_category("X Hotel", "lodging", {"primary": "hotel"}), "hotel")

    def test_falls_back_to_basic_category_without_taxonomy(self):
        self.assertEqual(normalize_category("X Hotel", "hotel", None), "hotel")
        self.assertEqual(normalize_category("X Hotel", "hotel", {}), "hotel")

    def test_category_is_lowercased_and_stripped(self):
        self.assertEqual(normalize_category("X", "  HINDU_Place_Of_Worship ", None), "hindu_place_of_worship")

    def test_empty_when_there_is_no_category_at_all(self):
        self.assertEqual(normalize_category("X", None, None), "")
        self.assertEqual(normalize_category("X", "", {}), "")

    def test_buddhist_keyword_overrides_a_hindu_tag(self):
        self.assertEqual(
            normalize_category("Royal Bhutanese Buddhist Temple", "hindu_place_of_worship", None),
            "buddhist_place_of_worship",
        )

    def test_butanese_temple_overrides_a_hindu_tag(self):
        # "butanese" matches no BUDDHIST_KEYWORDS entry, so the region hint must catch it
        name = "The Royal Butanese Temple"
        self.assertFalse(any(k in name.lower() for k in BUDDHIST_KEYWORDS))
        self.assertEqual(
            normalize_category(name, "hindu_place_of_worship", {"primary": "hindu_place_of_worship"}),
            "buddhist_place_of_worship",
        )

    def test_temple_without_hindu_markers_overrides_a_hindu_tag(self):
        self.assertEqual(
            normalize_category("Nichiren Shu Tashozan Isshinji Temple", "hindu_place_of_worship", None),
            "buddhist_place_of_worship",
        )

    def test_hindu_temple_names_keep_their_hindu_tag(self):
        for name in ("Shiv Mandir", "Hanuman Temple", "Vishnupad Temple", "Kali Mandir", "Durga Devi Temple"):
            self.assertEqual(normalize_category(name, "hindu_place_of_worship", None), "hindu_place_of_worship", name)

    def test_buddhist_name_rescues_an_empty_or_unknown_category(self):
        self.assertEqual(normalize_category("Vietnam Buddha Vihara Bhumi", "", None), "buddhist_place_of_worship")
        self.assertEqual(normalize_category("Some Monastery", "unknown", None), "buddhist_place_of_worship")

    def test_other_categories_pass_through_untouched(self):
        self.assertEqual(normalize_category("HDFC Bank", "bank", None), "bank")
        self.assertEqual(normalize_category("Prajna Vihar School", "school", None), "school")
        self.assertEqual(normalize_category("Shiv Mandir", "", None), "")


class DisplayNamesTests(unittest.TestCase):
    """run()'s display-name fallback, through the pure helper (no parquet/pyarrow)."""

    def test_english_plus_local_stays_en_local(self):
        self.assertEqual(
            display_names({"primary": "วัดไทยมคธพุทธวิปัสสนา", "common": {"en": "Wat Thai Magadha Buddhavipassana"}}),
            ("Wat Thai Magadha Buddhavipassana", "วัดไทยมคธพุทธวิปัสสนา"),
        )
        self.assertEqual(
            display_names({"primary": "महाबोधि विहार", "common": {"en": "Mahabodhi Vihara"}}),
            ("Mahabodhi Vihara", "महाबोधि विहार"),
        )
        # a Latin-script primary already is the English name, so local stays empty
        self.assertEqual(display_names({"primary": "HDFC Bank"}), ("HDFC Bank", ""))

    def test_non_latin_primary_without_common_en_falls_back_to_primary(self):
        for raw in (
            {"primary": "วัดป่ามุจลินท์"},
            {"primary": "วัดป่ามุจลินท์", "common": {}},
            {"primary": "วัดป่ามุจลินท์", "common": None},
            {"primary": "วัดป่ามุจลินท์", "common": {"en": "   "}},
            {"primary": "महाबोधि मंदिर"},
        ):
            self.assertEqual(display_names(raw), (raw["primary"], ""), raw)

    def test_empty_or_none_returns_empty_pair(self):
        for raw in (
            None,
            {},
            {"primary": ""},
            {"primary": "   "},
            {"primary": None, "common": None},
            {"common": {"en": ""}},
        ):
            self.assertEqual(display_names(raw), ("", ""), raw)


class IsKeptPlaceTests(unittest.TestCase):
    def test_keeps_the_verified_real_places(self):
        self.assertTrue(is_kept_place(row()))  # Hotel Star Bodh Gaya, 0.986, hotel
        self.assertTrue(is_kept_place(row(
            name="Vietnam Buddha Vihara Bhumi", confidence=0.935,
            basic_category="buddhist_place_of_worship", taxonomy={"primary": "buddhist_place_of_worship"},
        )))
        self.assertTrue(is_kept_place(row(
            name="The Royal Butanese Temple", confidence=0.789,
            basic_category="hindu_place_of_worship", taxonomy={"primary": "hindu_place_of_worship"},
        )))

    def test_drops_low_or_missing_confidence(self):
        self.assertFalse(is_kept_place(row(name="Kamal Gahlaut AWPL Official", confidence=0.17)))
        self.assertFalse(is_kept_place(row(name="Sanskar Wedding Planner", confidence=0.258)))
        self.assertFalse(is_kept_place(row(confidence=None)))
        self.assertFalse(is_kept_place(row(confidence=0.549)))
        self.assertTrue(is_kept_place(row(confidence=0.55)))  # exactly min_confidence still keeps

    def test_drops_spam_even_at_high_confidence(self):
        self.assertFalse(is_kept_place(row(
            name="JCB operator", confidence=0.761,
            basic_category="grocery_store", taxonomy={"primary": "grocery_store"},
        )))
        self.assertFalse(is_kept_place(row(name="AWPL Tours and Travels", confidence=0.9)))
        self.assertFalse(is_kept_place(row(name="Sanskar Wedding Planner", confidence=0.9)))

    def test_drops_closed_places(self):
        self.assertFalse(is_kept_place(row(operating_status="permanently_closed")))
        self.assertFalse(is_kept_place(row(operating_status="temporarily_closed")))
        self.assertTrue(is_kept_place(row(operating_status="open")))
        self.assertTrue(is_kept_place(row(operating_status=None)))

    def test_drops_missing_or_unusable_names(self):
        self.assertFalse(is_kept_place(row(name=None)))
        self.assertFalse(is_kept_place(row(name="")))
        self.assertFalse(is_kept_place(row(name="   ")))
        self.assertFalse(is_kept_place(row(name="Al")))  # under 3 chars
        self.assertFalse(is_kept_place(row(name="x" * 65)))  # over 64 chars
        self.assertTrue(is_kept_place(row(name="Abc")))  # exactly 3 chars
        self.assertTrue(is_kept_place(row(name="x" * 64)))  # exactly 64 chars

    def test_drops_empty_categories(self):
        self.assertFalse(is_kept_place(row(name="Mystery Spot", basic_category=None, taxonomy=None)))
        self.assertFalse(is_kept_place(row(name="Mystery Spot", basic_category="", taxonomy={})))
        self.assertFalse(is_kept_place(row(name="Mystery Spot", basic_category="unknown", taxonomy=None)))
        # a Buddhist name rescues an empty category through normalize_category
        self.assertTrue(is_kept_place(row(name="Daijokyo Buddhist Temple", basic_category=None, taxonomy=None)))


class ExtractProvenanceTests(unittest.TestCase):
    def test_openstreetmap_source_makes_the_place_verified(self):
        self.assertEqual(
            extract_provenance([{"dataset": "OpenStreetMap", "license": "ODbL", "confidence": 0.9}]),
            "verified",
        )

    def test_dataset_name_is_case_insensitive(self):
        self.assertEqual(extract_provenance([{"dataset": "openstreetmap"}]), "verified")
        self.assertEqual(extract_provenance([{"dataset": "OPENSTREETMAP"}]), "verified")

    def test_any_openstreetmap_source_verifies(self):
        self.assertEqual(extract_provenance([{"dataset": "meta"}, {"dataset": "OpenStreetMap"}]), "verified")

    def test_other_sources_are_estimated(self):
        self.assertEqual(extract_provenance([{"dataset": "meta"}]), "estimated")
        self.assertEqual(extract_provenance([{"dataset": "Microsoft"}]), "estimated")
        self.assertEqual(extract_provenance([]), "estimated")
        self.assertEqual(extract_provenance(None), "estimated")


class CleanPlacesTests(unittest.TestCase):
    def test_converts_lon_lat_to_map_points_through_xy_fn(self):
        out = clean_places([row(lon=84.5, lat=24.25)], xy_fn=xy_stub)
        self.assertEqual(len(out), 1)
        self.assertEqual(out[0]["east"], 84500.0)
        self.assertEqual(out[0]["north"], 24250.0)

    def test_rounds_map_points_to_one_decimal(self):
        out = clean_places([row()], xy_fn=lambda a: np.array([[123.46, 789.14]]))
        self.assertEqual(out[0]["east"], 123.5)
        self.assertEqual(out[0]["north"], 789.1)

    def test_drops_entries_outside_the_box(self):
        rows = [row(id="in", lon=84.5, lat=24.5), row(id="out", lon=86.5, lat=24.5)]
        out = clean_places(rows, xy_fn=lambda a: a, box=(84.0, 24.0, 85.0, 25.0))
        self.assertEqual([r["id"] for r in out], ["in"])

    def test_dedup_keeps_the_highest_confidence(self):
        rows = [
            row(id="low", name="Hotel Star", confidence=0.8, lon=84.99001, lat=24.69001),
            row(id="high", name="HOTEL STAR", confidence=0.9, lon=84.99004, lat=24.69004),
            row(id="other", name="Hotel Star", confidence=0.7, lon=84.991, lat=24.691),
        ]
        out = clean_places(rows, xy_fn=lambda a: a)
        by_id = {r["id"]: r for r in out}
        self.assertEqual(set(by_id), {"high", "other"})
        self.assertEqual(by_id["high"]["confidence"], 0.9)

    def test_sorts_by_confidence_then_name(self):
        rows = [
            row(id="c", name="Gamma Bank", confidence=0.7),
            row(id="b", name="Beta Cafe", confidence=0.9),
            row(id="a", name="Alpha Hotel", confidence=0.9),
        ]
        out = clean_places(rows, xy_fn=lambda a: a)
        self.assertEqual([r["id"] for r in out], ["a", "b", "c"])

    def test_output_schema_and_provenance(self):
        out = clean_places([row(
            id=123, local_name="होटल स्टार", confidence=0.9876,
            sources=[{"dataset": "OpenStreetMap"}, {"dataset": "OpenStreetMap"}, {"dataset": "meta"}],
        )], xy_fn=lambda a: a)
        self.assertEqual(len(out), 1)
        r = out[0]
        self.assertEqual(
            set(r), {"id", "name", "local", "east", "north", "category", "confidence", "provenance", "sources"}
        )
        self.assertEqual(r["id"], "123")
        self.assertEqual(r["name"], "Hotel Star Bodh Gaya")
        self.assertEqual(r["local"], "होटल स्टार")
        self.assertEqual(r["category"], "hotel")
        self.assertEqual(r["confidence"], 0.988)  # 3 decimal places
        self.assertEqual(r["provenance"], "verified")
        self.assertEqual(r["sources"], ["OpenStreetMap", "meta"])  # unique dataset names, order kept

    def test_local_is_empty_without_a_local_name(self):
        out = clean_places([row(local_name=None)], xy_fn=lambda a: a)
        self.assertEqual(out[0]["local"], "")
        self.assertEqual(out[0]["provenance"], "verified")

    def test_estimated_provenance_without_openstreetmap(self):
        out = clean_places([row(sources=[{"dataset": "meta"}])], xy_fn=lambda a: a)
        self.assertEqual(out[0]["provenance"], "estimated")
        self.assertEqual(out[0]["sources"], ["meta"])

    def test_min_confidence_parameter_is_passed_through(self):
        rows = [row(id="low", confidence=0.8), row(id="high", confidence=0.95)]
        out = clean_places(rows, xy_fn=lambda a: a, min_confidence=0.9)
        self.assertEqual([r["id"] for r in out], ["high"])

    def test_the_verified_bodh_gaya_rows(self):
        """The live-data examples of the work order: real places kept, spam/closed/junk dropped."""
        rows = [
            row(id="hotel", name="Hotel Star Bodh Gaya", confidence=0.986),
            row(id="vihara", name="Vietnam Buddha Vihara Bhumi", confidence=0.935,
                basic_category="buddhist_place_of_worship", taxonomy={"primary": "buddhist_place_of_worship"}),
            row(id="butanese", name="The Royal Butanese Temple", confidence=0.789,
                basic_category="hindu_place_of_worship", taxonomy={"primary": "hindu_place_of_worship"}),
            row(id="shiv", name="Shiv Mandir", confidence=0.9,
                basic_category="hindu_place_of_worship", taxonomy={"primary": "hindu_place_of_worship"}),
            row(id="awpl", name="Kamal Gahlaut AWPL Official", confidence=0.17),
            row(id="wedding", name="Sanskar Wedding Planner", confidence=0.258),
            row(id="jcb", name="JCB operator", confidence=0.761,
                basic_category="grocery_store", taxonomy={"primary": "grocery_store"}),
            row(id="closed", name="Old Cafe", confidence=0.9, operating_status="permanently_closed"),
            row(id="noname", name=None, confidence=0.9),
            row(id="nocat", name="Mystery Spot", confidence=0.9, basic_category=None, taxonomy=None),
        ]
        out = clean_places(rows, xy_fn=lambda a: a)
        by_id = {r["id"]: r for r in out}
        self.assertEqual(set(by_id), {"hotel", "vihara", "butanese", "shiv"})
        self.assertEqual(by_id["hotel"]["category"], "hotel")
        self.assertEqual(by_id["vihara"]["category"], "buddhist_place_of_worship")
        self.assertEqual(by_id["butanese"]["category"], "buddhist_place_of_worship")  # mis-tagged Hindu, overridden
        self.assertEqual(by_id["shiv"]["category"], "hindu_place_of_worship")  # real Hindu temple, not overridden


if __name__ == "__main__":
    unittest.main()
