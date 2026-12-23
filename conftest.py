"""Opt in with RUN_POSTGRES_TESTS=1. Every test rolls back its own schema."""

from uuid import uuid4

import polars as pl
import pytest
from psycopg import sql

import database
import ingest


@pytest.fixture
def db(offline_tests):
    import os

    if os.getenv("POSTGRES_HOST", "127.0.0.1") not in ("127.0.0.1", "::1", "localhost"):
        pytest.fail("Use a dedicated local PostgreSQL test database")
    schema = sql.Identifier("gridiron_test_" + uuid4().hex)
    with database.connect() as conn, conn.transaction(force_rollback=True):
        conn.execute(sql.SQL("CREATE SCHEMA {}").format(schema))
        conn.execute(sql.SQL("SET LOCAL search_path TO {}").format(schema))
        yield conn


@pytest.fixture
def feeds(monkeypatch):
    game = {
        "season": 2026,
        "season_type": "REG",
        "week": 1,
        "game_id": "2026_01_BUF_CIN",
    }
    stats = {k: 0 for k in database.STATS}
    stats.update(sack_yards_lost=-10, passing_yards=200, def_sacks=0.5)
    home = dict(**game, **stats, team="CIN", opponent_team="BUF")
    away = dict(**game, **stats, team="BUF", opponent_team="CIN")
    player = dict(
        **home, player_id="p1", player_display_name="Test Player", position="QB"
    )
    play = dict(
        **game,
        game_date="2026-09-13",
        home_team="CIN",
        away_team="BUF",
        home_score=21,
        away_score=14,
        play_id=1.0,
        qtr=1,
        down=1,
        qb_kneel=0,
        qb_spike=0,
        ydstogo=10,
        posteam="CIN",
        defteam="BUF",
        play_type="pass",
        desc="Test pass",
        yards_gained=10,
        epa=1.0,
        wpa=0.02,
        passer_player_id="p1",
        rusher_player_id=None,
        receiver_player_id=None,
    )
    monkeypatch.setattr(
        ingest.nfl, "load_player_stats", lambda _: pl.DataFrame([player])
    )
    monkeypatch.setattr(
        ingest.nfl, "load_team_stats", lambda _: pl.DataFrame([home, away])
    )
    monkeypatch.setattr(ingest.nfl, "load_pbp", lambda _: pl.DataFrame([play]))
    return player, play


@pytest.fixture(autouse=True)
def offline_tests(monkeypatch):
    """Tests use the local ASGI transport, fixture frames and loopback PostgreSQL."""
    import socket

    monkeypatch.setenv("GRIDIRON_DATABASE_URL", "")
    monkeypatch.setenv("PYTHON_DOTENV_DISABLED", "1")
    original = socket.socket.connect

    def local_only(sock, address):
        if sock.family in (socket.AF_INET, socket.AF_INET6):
            if address[0] not in {"127.0.0.1", "::1"}:
                pytest.fail("Unexpected external connection in offline tests")
        return original(sock, address)

    monkeypatch.setattr(socket.socket, "connect", local_only)
