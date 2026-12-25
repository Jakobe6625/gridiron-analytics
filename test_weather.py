from datetime import UTC, datetime
import pytest
from kickoff_weather import build, kickoff, sample, FIELDS
from weather_history import exposure, precipitation


GAME = dict(
    date="2026-12-24",
    time="20:15",
    away="HOU",
    home="PHI",
    venue="Lincoln Financial Field",
    roof="outdoors",
)
NOW = datetime(2026, 12, 24, 18, tzinfo=UTC)


def response():
    return dict(
        latitude=39.90,
        longitude=-75.16,
        utc_offset_seconds=0,
        hourly=dict(
            time=["2026-12-25T01:00", "2026-12-25T02:00"],
            **dict(zip(FIELDS, [[32, 33], [7, 8], [11, 12], [21, 22], [0, 1]])),
        ),
    )


def test_hourly_alignment():
    start = kickoff(GAME)
    assert start == datetime(2026, 12, 25, 1, 15, tzinfo=UTC)
    assert kickoff(dict(GAME, date="2026-09-01")).hour == 0
    assert sample(response(), [39.9, -75.16], start) == dict(
        temp=32, wind=7, gust=12, precip=22, code=0
    )
    with pytest.raises(ValueError):
        sample(response(), [41.9, -87], start)


def test_forecast_gates_and_failed_refresh():
    cases = [
        dict(GAME, **change)
        for change in [
            dict(roof="closed"),
            dict(roof="dome"),
            dict(venue="Unknown"),
            dict(scores=[0, 0]),
            dict(time=None),
            dict(date="2026-12-23"),
            dict(date="2027-01-12"),
        ]
    ]
    assert build(cases, NOW, {}, lambda _: pytest.fail("unexpected fetch")) == {}
    fresh = build([GAME], NOW, {}, lambda _: [response()])
    assert len(fresh) == 1
    with pytest.raises(RuntimeError):
        build([GAME], NOW, fresh, lambda _: [])
    other = dict(GAME, away="BUF")
    partial = build([GAME, other], NOW, fresh, lambda _: [{}, response()])
    assert len(partial) == 2 and fresh.items() <= partial.items()
    assert build([dict(GAME, roof="closed")], NOW, fresh) == {}


def test_only_confirmed_conditions():
    assert exposure(2026, GAME) == "outdoor"
    assert exposure(2026, dict(GAME, roof="dome")) is None
    assert exposure(2025, dict(GAME, neutral=True, week=6)) is None
    assert (
        exposure(2026, dict(GAME, venue="Lucas Oil Stadium", roof="closed"))
        == "covered"
    )
    assert precipitation("Light Rain Temp: 46") == "rain"
    assert precipitation("Wintry Mix Temp: 30") == "snow"
    for note in ("More rain possible", "chance of snow", None, "Clear", "Temp: 60"):
        assert precipitation(note) is None
