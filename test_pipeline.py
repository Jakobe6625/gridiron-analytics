import polars as pl
import pytest
from fastapi.testclient import TestClient

import api
import ingest


def test_import(tmp_path, monkeypatch):
    monkeypatch.setattr(api, "DATA", tmp_path)
    client = TestClient(api.app)
    url = "/api/seasons/2024"
    assert client.get(url).status_code == 404
    sample = pl.DataFrame(dict(season=[2024], player_id=["p"], team=["ATL"], game_id=["g"]))
    for name in ("load_player_stats", "load_team_stats", "load_pbp"):
        monkeypatch.setattr(ingest.nfl, name, lambda years: sample)
    ingest.ingest(2024, tmp_path)
    assert client.get(url).json()["rows"] == dict(players=1, teams=1, plays=1)
    with pytest.raises(ValueError):
        ingest.ingest(2023, tmp_path)
    assert client.get("/api/seasons/2023").status_code == 404


@pytest.mark.parametrize(
    "bad_feed",
    [
        pl.DataFrame(),
        pl.DataFrame({"season": [2026], "team": ["BUF"]}),
        pl.DataFrame({"season": [2026], "game_id": [None]}),
        pl.DataFrame({"season": [2026, 2025], "game_id": ["one", "two"]}),
    ],
    ids=["empty", "missing-key", "null-key", "mixed-seasons"],
)
def test_invalid_final_feed_preserves_previous_import(
    tmp_path, feeds, monkeypatch, bad_feed
):
    ingest.ingest(2026, tmp_path)
    folder = tmp_path / "2026"

    def snapshot():
        return {file.name: file.read_bytes() for file in folder.iterdir()}

    previous = snapshot()
    feeds[0]["passing_yards"] = 999
    monkeypatch.setattr(ingest.nfl, "load_pbp", lambda _: bad_feed)
    with pytest.raises(ValueError, match="Invalid plays"):
        ingest.ingest(2026, tmp_path)
    assert snapshot() == previous
