import os

import pytest
from fastapi.testclient import TestClient

import api
import api_projections
import database
import ingest

integration = pytest.mark.skipif(
    os.getenv("RUN_POSTGRES_TESTS") != "1", reason="requires PostgreSQL"
)


def test_docs_and_missing_configuration(monkeypatch):
    with TestClient(api.app) as client:
        assert "SwaggerUIBundle" in client.get("/docs").text
        spec = client.get("/openapi.json").json()
        assert len(spec["paths"]) >= 8
        monkeypatch.setattr(
            database, "connect", lambda: (_ for _ in ()).throw(RuntimeError("secret"))
        )
        r = client.get("/api/players")
        assert r.status_code == 503 and "secret" not in r.text


@pytest.mark.parametrize(
    "path",
    [
        "teams/defense?season=2026&metric=unknown",
        "players?page=0",
        "games?season=abc",
        "weekly?season=2026&week=23",
        "projections?season=2026&category=unknown",
        "teams/rankings?season=2026&metric=invalid",
        "players?page_size=101",
        "players?unknown=1",
        "games?season=2026&team=123",
    ],
)
def test_invalid_inputs(path):
    api.app.dependency_overrides[api.connection] = lambda: None
    try:
        with TestClient(api.app) as client:
            assert client.get("/api/" + path).status_code == 422
    finally:
        api.app.dependency_overrides.clear()


@pytest.fixture
def client(db, feeds, tmp_path):
    database.migrate(db)
    ingest.ingest(2026, tmp_path)
    database.load_season(db, tmp_path / "2026", 2026)
    api.app.dependency_overrides[api.connection] = lambda: db
    try:
        with TestClient(api.app) as c:
            yield c
    finally:
        api.app.dependency_overrides.clear()


@integration
def test_player_search_stats_weekly_and_games(client):
    players = client.get("/api/players?q=TEST&team=cin").json()
    assert players["items"][0]["player_id"] == "p1"
    assert client.get("/api/players?q=%25").json()["total"] == 0
    empty = client.get("/api/players?page=2&page_size=1").json()
    assert empty["items"] == [] and empty["total"] == 1
    assert client.get("/api/players/p1/stats?season=2026").json()["yards"] == 200
    assert client.get("/api/players/bad/stats?season=2026").status_code == 404
    weekly = client.get(
        "/api/weekly?season=2026&week=1&player_id=p1&category=rushing"
    ).json()
    assert weekly["items"][0]["opponent"] == "BUF" and weekly["items"][0]["yards"] == 0
    assert client.get("/api/weekly?season=2026&week=2").json()["total"] == 0
    assert (
        client.get("/api/games?season=2026&team=BUF").json()["items"][0]["home_score"]
        == 21
    )
    assert client.get("/api/games?season=2026&phase=POST").json()["total"] == 0


@integration
def test_rank_filter_and_efficiency(client, db):
    db.execute("UPDATE team_weekly_stats SET passing_yards=400 WHERE team='BUF'")
    db.execute("""INSERT INTO play_by_play(game_id,play_id,play_type,posteam,epa,qb_kneel,qb_spike)
        SELECT game_id,2,'run','CIN',-5,1,0 FROM games""")
    row = client.get("/api/teams/rankings?season=2026&team=CIN").json()["items"][0]
    assert row["rank"] == 2 and row["yards"] == 190
    off = client.get("/api/teams/efficiency?season=2026").json()["items"][0]
    assert (
        off["team"] == "CIN"
        and off["epa"] == 1
        and off["success"] == 100
        and off["snaps"] == 1
    )


@integration
def test_projection_models(client, monkeypatch):
    games = [{"week": i, "opponent": "BUF"} for i in range(2, 18)]
    monkeypatch.setattr(api_projections, "fixtures", lambda year: {"CIN": games})
    url = "/api/projections?season=2026&week=1&player_id=p1"
    p = client.get(url).json()["items"][0]
    assert p["yards"] == {
        "actual": 200,
        "average": 3400,
        "matchup": 3400,
        "trend": 3400,
    }
    assert client.get(url + "&team=BUF").json()["total"] == 0
    assert client.get(url.replace("week=1", "week=2")).status_code == 404
    monkeypatch.setattr(api_projections, "fixtures", lambda year: {})
    assert client.get(url).status_code == 409


def test_rounding_and_form():
    assert api_projections.estimate([306, 217, 257, 220], [1.0]).trend == 1241
    assert api_projections.estimate([1, 0], [1.0]).average == 2


@integration
def test_cutoff_does_not_use_future_performance(client, db, monkeypatch):
    db.execute("""INSERT INTO games
        SELECT 'future',season,season_type,2,game_date+7,away_team,home_team,0,0 FROM games""")
    db.execute("""INSERT INTO team_weekly_stats(game_id,team,passing_yards,passing_tds)
        VALUES ('future','CIN',900,8),('future','BUF',10,0)""")
    db.execute("""INSERT INTO player_weekly_stats(game_id,team,player_id,passing_yards,passing_tds)
        VALUES ('future','CIN','p1',900,8)""")
    monkeypatch.setattr(
        api_projections,
        "fixtures",
        lambda _: {"CIN": [{"week": i, "opponent": "BUF"} for i in range(3, 18)]},
    )
    r = client.get("/api/projections?season=2026&week=1").json()["items"][0]
    assert r["yards"]["trend"] == 3400
    assert r["yards"]["actual"] == 200
    assert (
        client.get("/api/projections?season=2026").json()["items"][0]["yards"]["actual"]
        == 1100
    )
    db.execute("UPDATE team_weekly_stats SET sack_yards_lost=NULL")
    assert client.get("/api/teams/rankings?season=2026").status_code == 409


@integration
def test_dashboard_feed(client, db):
    assert client.get("/api/dashboard/2026").status_code == 404
    db.execute(
        "INSERT INTO dashboard_snapshots(season,payload) VALUES (2026,%s)",
        ('{"REG":{"teams":[]}}',),
    )
    r = client.get(
        "/api/dashboard/2026", headers={"Origin": "https://jakobe6625.github.io"}
    )
    assert r.json() == {"REG": {"teams": []}}
    assert r.headers["access-control-allow-origin"] == "https://jakobe6625.github.io"
    assert (
        "access-control-allow-origin"
        not in client.get(
            "/api/dashboard/2026", headers={"Origin": "https://example.org"}
        ).headers
    )
    assert client.get("/healthz").status_code == 200


@integration
def test_profile_forecast_uses_hosted_schedule(client, db, monkeypatch):
    from psycopg.types.json import Jsonb

    remaining = {"CIN": [{"week": w, "opponent": "BUF"} for w in range(2, 18)]}
    db.execute(
        "INSERT INTO dashboard_snapshots(season,payload) VALUES (2026,%s)",
        (Jsonb({"REG": {"remaining": remaining}}),),
    )
    monkeypatch.setattr(
        api_projections, "fixtures", lambda _: pytest.fail("Used stale local fixtures")
    )
    url = "/api/projections?season=2026&player_id=p1&category=passing"
    response = client.get(url)
    assert response.status_code == 200
    item = response.json()["items"][0]
    assert item["through_week"] == 1 and item["remaining"] == 16
    assert item["touchdowns"] == dict(actual=0, average=0, matchup=0, trend=0)
    assert client.get(url.replace("passing", "receiving")).json()["items"] == []


def test_three_models_match_browser_regression():
    # Same four-game profile as the JS test. One game remains.
    result = api_projections.estimate([0, 100, 200, 500], [1.2])
    assert result.model_dump() == dict(
        actual=800, average=1000, matchup=1020, trend=1057
    )


@integration
def test_defensive_rankings(client, db):
    db.execute("UPDATE team_weekly_stats SET passing_yards=400 WHERE team='BUF'")
    db.execute("""INSERT INTO play_by_play(game_id,play_id,play_type,posteam,defteam,epa,qb_kneel,qb_spike)
        SELECT game_id,2,'run','CIN','BUF',0,0,0 FROM games UNION ALL
        SELECT game_id,3,'run','CIN','BUF',-8,1,0 FROM games""")
    url = "/api/teams/defense?season=2026&week=1"
    data = client.get(url).json()
    buf, cin = data["items"]
    assert buf["team"] == "BUF" and buf["snaps"] == 2
    assert buf["epa"] == -0.5 and buf["success"] == 50
    assert buf["yards"] == 190 and buf["sacks"] == 0.5
    assert cin["rank"] is None and cin["success"] is None
    filtered = client.get(url + "&metric=yards&team=cin").json()
    assert filtered["items"][0]["rank"] == 2
    assert client.get(url + "&phase=POST").json()["total"] == 0


def test_partial_week_keeps_unplayed_profile_fixture():
    from unittest.mock import MagicMock

    db = MagicMock()
    teams = [
        dict(week=w, team=t, opponent=o, yards=200, tds=1)
        for w, t, o in [(1, "CIN", "BUF"), (1, "BUF", "CIN"),
                        (2, "HOU", "PHI"), (2, "PHI", "HOU")]
    ]
    player = dict(player_id="p1", display_name="Test", team="CIN", yards=[200], tds=[1])
    schedule = {
        "CIN": [dict(week=w, opponent="BUF") for w in range(2, 18)],
        "BUF": [dict(week=2, opponent="CIN")],
    }
    db.execute.return_value.fetchone.return_value = (schedule,)
    cursor = db.cursor.return_value.__enter__.return_value
    cursor.execute.return_value.fetchall.side_effect = [teams, [player], teams, [player]]
    args = dict(category="passing", season=2026, week=None, team=None, offset=0, page=1, limit=10)
    item = api_projections.forecast(db, args)["items"][0]
    assert item.through_week == 2 and item.remaining == 16
    schedule["BUF"].clear()
    with pytest.raises(api_projections.HTTPException) as exc:
        api_projections.forecast(db, args)
    assert exc.value.status_code == 409
