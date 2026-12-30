import json
from datetime import timedelta

import pytest

from kickoff_weather import kickoff
from weather_review import PUBLIC, WINDOWS, kicks, matches, score


def test_unique_forecast_per_fixture_and_window():
    g = {
        "week": 1,
        "date": "2026-09-15",
        "time": "20:00",
        "home": "B",
        "away": "A",
        "venue": "V",
        "scores": [0, 3],
    }
    obs = dict(g, game="test", env="outdoor", wet=None, clear=False, temp=42, wind=0)
    start = kickoff(g)

    def row(lead, **kw):
        t = (start - timedelta(hours=lead)).isoformat()
        return dict(
            {
                "fixture": "2026-09-15|20:00|A|B|V",
                "kickoff": start.isoformat(),
                "fetched": t,
                "available": t,
                "wind": lead,
                "temp": None,
                "precip": 40,
            },
            **kw,
        )

    feed = [
        row(1, fixture="wrong"),
        row(1, kickoff=row(2)["fetched"]),
        row(1, available=start.isoformat()),
        row(0.9),
        row(1.5),
        row(2),
        row(31),
        row(72),
        row(168),
    ]
    results = list(matches([g], [obs], feed))
    assert [r["hours"] for r in results] == [168, 72, 1]
    assert results[-1]["wind"] == [1.5, 0]
    assert score(results, "precip") == score(results, "temp") == {"n": 0}
    assert not list(matches([g], [dict(obs, env="covered")], feed))
    assert not list(matches([dict(g, scores=None)], [obs], feed))
    wet = list(matches([g], [dict(obs, wet="rain")], feed))
    assert wet[0]["precip"] == [40, 1]


def test_errors_bias_and_precipitation():
    sample = [
        {"wind": [2, 0], "precip": [50, 1]},
        {"wind": [1, 5], "precip": [20, 0]},
        {"wind": [1, None], "precip": [None, 1]},
    ]
    assert score(sample, "wind") == {"n": 2, "bias": -1, "mae": 3, "rmse": 3.16}
    assert score(sample, "precip") == {"n": 2, "correct": 2, "wet": 1, "brier": 0.145}


def test_invalid_reports():
    with pytest.raises(ValueError):
        score([{"precip": [110, 1]}], "precip")
    assert kicks(["unknown", None, None, 1, 1]) is None


def test_kick_distances_and_blocks():
    assert kicks(["39;50", "40;49", "55", 5, 2]) == [1, 1, 0, 2, 1, 2]
    assert kicks(["39", None, None, 2, 1]) is None


@pytest.mark.parametrize("field", ["temp", "wind", "precip"])
def test_export_consistent(field):
    data = json.loads((PUBLIC / "weather/review.json").read_text())
    assert [r["hours"] for r in data["results"]] == list(WINDOWS)
    rows = data["matches"]
    assert len(rows) == len({(r["hours"], r["game"]) for r in rows})
    assert all(r["hours"] <= r["lead"] <= r["hours"] + 6 for r in rows)
    for result in data["results"]:
        assert (
            score([r for r in rows if r["hours"] == result["hours"]], field)
            == result[field]
        )
    assert len({r["n"] for r in data["paired"][field]}) == 1
