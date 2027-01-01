from copy import deepcopy
from datetime import timedelta

import pytest

import wind_trial as w

GAME = {
    "date": "2027-01-03",
    "time": "13:00",
    "home": "B",
    "away": "A",
    "venue": "Field",
    "week": 17,
    "roof": "outdoors",
}
KEY = w.fixture(GAME)
START = w.kickoff(GAME)
NOW = START - timedelta(hours=20)
MODEL = {"penalty": 14}
QB = {
    "id": "1",
    "name": "Quarterback",
    "team": "A",
    "opp": "B",
    "cat": "passing",
    "week": 17,
    "yards": [220, 210, 200],
}
LOCK = {
    "saved": (START - timedelta(days=6)).isoformat(),
    "predictions": [QB, dict(QB, id="2"), dict(QB, cat="rushing"), dict(QB, opp="C")],
}
PROFILES = {"1": {"pos": "QB", "logs": []}, "2": {"pos": "WR", "logs": []}}


def weather(now=NOW, **kwargs):
    return {
        "fixture": KEY,
        "kickoff": START.isoformat(),
        "wind": 21,
        "available": now.isoformat(),
        "fetched": now.isoformat(),
        **kwargs,
    }


def run(previous=None, now=NOW, game=GAME, profiles=PROFILES, feed=None):
    return w.update(
        previous or {},
        [game],
        {"locks": {"17": LOCK}},
        profiles,
        [dict(GAME, env="outdoor", wind=16)],
        feed if feed is not None else [weather(now)],
        MODEL,
        now,
    )


def test_calibration_from_past_only():
    history = w.read(w.PUBLIC / "weather-history.json")
    qb = w.read(w.PUBLIC / "weather/QB.json")
    rows = {
        y: w.read(w.PUBLIC / f"accuracy/{y}.json")["rows"] for y in ("2024", "2025")
    }
    rows["2026"] = None
    model = w.fit(history, qb, rows)
    assert model == w.read(w.OUTPUT)["model"]
    assert model["games"] == 31 and model["appearances"] == 62
    assert 0 < model["penalty"] < model["bias"]


def test_precise_baselines_graduated_effect_and_cap():
    original = deepcopy(LOCK)
    for wind, expected in [(0, 200), (10, 200), (15, 193), (20, 186), (50, 186)]:
        players = run(feed=[weather(wind=wind)])["locks"][KEY]["players"]
        assert len(players) == 1
        assert players[0]["yards"] == [220, 210, 200, expected]
    assert LOCK == original
    assert (
        w.snapshot(GAME, LOCK, PROFILES, [weather()], NOW, {"penalty": 100})["players"][
            0
        ]["yards"][-1]
        == 180
    )
    early = START - timedelta(hours=48)
    assert run(now=early)["preview"][KEY]["weight"] == 0.5
    assert run(feed=[weather(NOW - timedelta(hours=9))])["locks"][KEY][
        "weight"
    ] == pytest.approx(1 / 3)


@pytest.mark.parametrize(
    "feed",
    [
        [],
        [weather(wind=None)],
        [weather(wind=-1)],
        [weather(NOW - timedelta(hours=12))],
        [weather(available=(NOW + timedelta(seconds=1)).isoformat())],
        [weather(fixture="other")],
        [weather(kickoff=NOW.isoformat())],
    ],
)
def test_fallback(feed):
    assert run(feed=feed)["locks"][KEY]["players"][0]["yards"][-1] == 200


@pytest.mark.parametrize("roof", ["closed", "dome", None])
def test_covered(roof):
    assert run(game=dict(GAME, roof=roof))["locks"][KEY]["weight"] == 0


def test_freeze_and_score_only_verified_participation():
    preview = run(now=START - timedelta(hours=40))
    assert not preview["locks"]
    saved = run(preview)
    assert not saved["preview"]
    assert (
        run(saved, now=NOW + timedelta(hours=2), feed=[weather(wind=0)])["locks"]
        == saved["locks"]
    )
    assert not run(now=START)["locks"]
    assert not run(now=START - timedelta(days=7))["preview"]
    final = dict(GAME, scores=[10, 20])
    late = START + timedelta(hours=4)
    assert not run(now=late, game=final)["locks"]
    assert not run(saved, late, final)["results"]
    log = [2026, 17, "REG", "A", "B", 180, 0, 15, 25]
    players = {"1": {"pos": "QB", "logs": [log]}}
    assert not run(saved, late, dict(final, time="14:00"), players)["results"]
    assert run(saved, late, final, players)["results"] == [
        {
            "fixture": KEY,
            "id": "1",
            "wind": 16,
            "actual": 180,
            "yards": [220, 210, 200, 186],
        }
    ]
    log[8] = 0
    assert not run(saved, late, final, players)["results"]
