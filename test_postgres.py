"""Opt in with RUN_POSTGRES_TESTS=1. Every test rolls back its own schema."""

import os

import polars as pl
import psycopg
import pytest

import database
import ingest

pytestmark = pytest.mark.skipif(
    os.getenv("RUN_POSTGRES_TESTS") != "1", reason="requires a PostgreSQL test instance"
)


def test_migrations_and_drift(db, tmp_path):
    assert database.migrate(db) == 4
    assert database.migrate(db) == 0
    for f in (database.ROOT / "migrations").glob("*.sql"):
        (tmp_path / f.name).write_text(f.read_text())
    (tmp_path / "005_failure.sql").write_text("CREATE TABLE attempt(i int); SELECT 1/0")
    with pytest.raises(psycopg.errors.DivisionByZero):
        database.migrate(db, tmp_path)
    assert db.execute("SELECT to_regclass('attempt')").fetchone() == (None,)
    (tmp_path / "001_core.sql").write_text("SELECT 1")
    with pytest.raises(ValueError, match="migration changed"):
        database.migrate(db, tmp_path)


def test_pipeline_idempotency_corrections_and_rollback(
    db, tmp_path, feeds, monkeypatch
):
    from contextlib import nullcontext

    monkeypatch.setattr(database, "connect", lambda: nullcontext(db))
    player, play = feeds
    ingest.ingest(2026, tmp_path, postgres=True)
    folder = tmp_path / "2026"
    assert not any(database.load_season(db, folder, 2026).values())
    player["passing_yards"] = 210
    play["yards_gained"] = 20
    ingest.ingest(2026, tmp_path, postgres=True)
    assert db.execute(
        "SELECT passing_yards,def_sacks FROM player_weekly_stats"
    ).fetchall() == [(210, 0.5)]
    assert db.execute("SELECT yards_gained FROM play_by_play").fetchall() == [(20,)]
    assert db.execute("SELECT count(*) FROM team_weekly_stats").fetchone() == (2,)
    previous = (folder / "players.parquet").read_bytes()
    player["passing_yards"] = 999
    play["passer_player_id"] = "missing"
    with pytest.raises(psycopg.errors.ForeignKeyViolation):
        ingest.ingest(2026, tmp_path, postgres=True)
    assert db.execute("SELECT passing_yards FROM player_weekly_stats").fetchall() == [
        (210,)
    ]
    assert (folder / "players.parquet").read_bytes() == previous
    assert (folder / "summary.json").exists()


def test_reject_duplicates_and_cross_game_teams(db, tmp_path, feeds):
    database.migrate(db)
    ingest.ingest(2026, tmp_path)
    folder = tmp_path / "2026"
    file = folder / "plays.parquet"
    plays = pl.read_parquet(file)
    pl.concat([plays, plays]).write_parquet(file)
    with pytest.raises(ValueError, match="duplicate play_id"):
        database.load_season(db, folder, 2026)
    plays.with_columns(pl.lit("DAL").alias("posteam")).write_parquet(file)
    with pytest.raises(psycopg.errors.ForeignKeyViolation):
        database.load_season(db, folder, 2026)
    assert db.execute("SELECT count(*) FROM games").fetchone() == (0,)
