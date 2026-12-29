import json
from datetime import timedelta
from pathlib import Path

import pytest

from forecast_archive import ARCHIVE, append, select, utc
from weather_history import readings
from weather_study import audit, comparison, group, outcomes

ROOT = Path(__file__).parent


def test_readings_require_explicit_units_and_hold_disagreements():
    assert readings("Sunny Temp: -5° F, Wind: NW 0 mph", None, None) == {
        "temp": -5,
        "tempSource": "report",
        "wind": 0,
        "windSource": "report",
    }
    assert readings("Wind: mph", None, None) == {"temp": None, "wind": None}
    assert readings("Wind: NW 10-20 mph", 32, None)["wind"] is None
    assert readings("Wind: Variable 5 mph", None, 7) == {
        "temp": None,
        "wind": None,
        "windConflict": [7, 5],
    }
    assert readings("Temp: 60° F, Wind: W 5 mph", 60, 5) == {"temp": 60, "wind": 5}
    with pytest.raises(ValueError):
        readings("", None, -3)


def test_snapshot_cutoff_is_availability_not_initial_request(tmp_path):
    path = tmp_path / "test.jsonl"
    start = utc("2026-12-26T01:00:00Z")
    cutoff = start - timedelta(hours=1)
    key = "2026-12-25|20:00|A|B|Field"
    feed = {
        key: {
            "fetched": (cutoff - timedelta(minutes=10)).isoformat(),
            "kickoff": start.isoformat(),
            "wind": 0,
        }
    }
    assert append(feed, cutoff, "test", path) == 1
    assert append(feed, cutoff, "test", path) == 0
    feed[key].update(wind=20, fetched=(cutoff - timedelta(minutes=1)).isoformat())
    assert append(feed, cutoff + timedelta(minutes=1), "test", path) == 1
    feed[key]["fetched"] = start.isoformat()
    assert append(feed, start, "test", path) == 0
    rows = list(map(json.loads, path.read_text().splitlines()))
    assert select(rows, key, cutoff)["wind"] == 0
    assert select(rows, key, cutoff + timedelta(minutes=5))["wind"] == 20
    assert select(rows, key, start) is None
    assert select(rows, key + " rescheduled", cutoff) is None


def test_no_future_or_duplicate_archived_records():
    seen = set()
    for line in ARCHIVE.read_text().splitlines():
        row = json.loads(line)
        key = row["fixture"], row["fetched"]
        assert key not in seen
        seen.add(key)
        assert utc(row["fetched"]) <= utc(row["available"]) < utc(row["kickoff"])
    assert seen


def test_within_season_weighting_and_missing_attempts():
    def records(y, n, v, w):
        return [({"year": y, "wind": w}, {"v": v})] * n

    rows = (
        records(2024, 2, 10, 15)
        + records(2024, 5, 5, 10)
        + records(2025, 4, 20, 18)
        + records(2025, 2, 10, 3)
        + records(2025, 20, 99, None)
    )
    r = comparison(rows, "Wind ≥15 mph", "v")
    assert (r["n"], r["reference_n"], r["difference"]) == (6, 7, 8.333)
    assert group({"wet": None, "clear": False}, "Rain") is None
    assert group({"temp": 32}, "Below 32°F") is None
    line = {
        "extra": [[0] * 7] * 2,
        "stats": [[100, 50, 10, 0, 0, 0], [200, 100, 20, 0, 0, 0]],
    }
    assert outcomes(line)["Net pass yards"] == 150
    assert outcomes(line)["Field goals (%)"] is None


def test_all_seasons_reconcile_with_audit():
    public = ROOT / "frontend/public"
    data = json.loads((public / "weather-history.json").read_text())
    study = json.loads((public / "weather-study.json").read_text())
    excluded = json.loads((ROOT / "research/excluded.json").read_text())
    assert sorted(data) == list(map(str, range(2015, 2027)))
    for year, games in data.items():
        row = audit(year, games, excluded[year])
        assert row in study["coverage"]
        assert row["finals"] == row["covered"] + row["outdoor"] + row["excluded"]
        for field in ("wind", "temp"):
            assert (
                row[field + "_original"]
                + row[field + "_recovered"]
                - row[field + "_disputed"]
                == row[field + "_usable"]
            )
            assert (
                row[field + "_usable"]
                + row[field + "_disputed"]
                + row[field + "_unknown"]
                == row["outdoor"]
            )
        assert len(
            {(g["week"], g[t]) for g in games for t in ("home", "away")}
        ) == 2 * len(games)
        assert all(g["year"] == int(year) and len(g["extra"]) == 2 for g in games)
    assert all(r["lower"] <= r["difference"] <= r["upper"] for r in study["results"])
