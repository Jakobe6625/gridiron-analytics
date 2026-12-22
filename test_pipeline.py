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
