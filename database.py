"""Local PostgreSQL migrations and transactional loading of validated seasons."""

import hashlib
import json
import os
from pathlib import Path

import certifi
import polars as pl
import psycopg
from dotenv import load_dotenv
from psycopg import sql

ROOT = Path(__file__).resolve().parent
STATS = [
    "attempts",
    "completions",
    "passing_yards",
    "passing_tds",
    "passing_interceptions",
    "sacks_suffered",
    "carries",
    "rushing_yards",
    "rushing_tds",
    "targets",
    "receptions",
    "receiving_yards",
    "receiving_tds",
    "def_sacks",
    "def_interceptions",
]
GAME = [
    "game_id",
    "season",
    "season_type",
    "week",
    "game_date",
    "home_team",
    "away_team",
    "home_score",
    "away_score",
]
PLAY = [
    "game_id",
    "play_id",
    "qb_kneel",
    "qb_spike",
    "qtr",
    "down",
    "ydstogo",
    "posteam",
    "defteam",
    "play_type",
    "description",
    "yards_gained",
    "epa",
    "wpa",
    "passer_player_id",
    "rusher_player_id",
    "receiver_player_id",
]


def connect():
    load_dotenv(ROOT / ".env", interpolate=False)
    url = os.getenv("GRIDIRON_DATABASE_URL")
    if url:
        return psycopg.connect(
            url,
            sslmode="verify-full",
            sslrootcert=certifi.where(),
            connect_timeout=10,
            autocommit=True,
        )
    if not os.getenv("POSTGRES_PASSWORD"):
        raise RuntimeError("Set POSTGRES_PASSWORD in the environment or local .env")
    return psycopg.connect(
        host=os.getenv("POSTGRES_HOST", "127.0.0.1"),
        port=int(os.getenv("POSTGRES_PORT", "5432")),
        user=os.getenv("POSTGRES_USER", "gridiron"),
        password=os.environ["POSTGRES_PASSWORD"],
        dbname=os.getenv("POSTGRES_DB", "gridiron"),
        connect_timeout=8,
        autocommit=True,
    )


def migrate(conn, folder=ROOT / "migrations"):
    files = sorted(folder.glob("[0-9][0-9][0-9]_*.sql"))
    if not files or len({p.name[:3] for p in files}) != len(files):
        raise ValueError("Missing or duplicate migration versions")
    with conn.transaction():
        conn.execute("SELECT pg_advisory_xact_lock(728145, 0)")
        conn.execute("""CREATE TABLE IF NOT EXISTS schema_migrations (
            filename text PRIMARY KEY, checksum text NOT NULL,
            applied_at timestamptz NOT NULL DEFAULT now())""")
        applied = conn.execute(
            "SELECT filename, checksum FROM schema_migrations ORDER BY filename"
        ).fetchall()
        scripts = [(p.name, p.read_text(encoding="utf-8")) for p in files]
        versions = [
            (name, hashlib.sha256(body.encode()).hexdigest()) for name, body in scripts
        ]
        if applied != versions[: len(applied)]:
            raise ValueError(
                "Applied migration changed or missing. Append a new version."
            )
        for (name, digest), (_, body) in zip(
            versions[len(applied) :], scripts[len(applied) :]
        ):
            conn.execute(body)
            conn.execute(
                "INSERT INTO schema_migrations(filename,checksum) VALUES (%s,%s)",
                (name, digest),
            )
        return len(scripts) - len(applied)


def prepare(folder, season):
    plays, teams, players = [
        pl.read_parquet(folder / f"{table}.parquet")
        for table in ("plays", "teams", "players")
    ]
    for data in (plays, teams, players):
        if data.is_empty() or data["season"].unique().to_list() != [season]:
            raise ValueError("Missing or mismatched season")
    games = plays.select(GAME).unique()
    if games["game_id"].n_unique() != games.height:
        raise ValueError("Inconsistent game metadata")
    keys = ["game_id", "week", "season_type", "team", "opponent_team"]
    participants = pl.concat(
        [
            games.select(
                "game_id",
                "week",
                "season_type",
                pl.col(a).alias("team"),
                pl.col(b).alias("opponent_team"),
            )
            for a, b in (("home_team", "away_team"), ("away_team", "home_team"))
        ]
    )
    if (
        teams.height != participants.height
        or participants.join(teams, on=keys, how="anti").height
        or players.join(participants, on=keys, how="anti").height
        or players["game_id"].n_unique() != games.height
    ):
        raise ValueError("Team, player and game coverage disagree")
    for frame, key in ((players, "player_id"), (plays, "play_id")):
        if (
            frame[key].null_count()
            or frame.select("game_id", key).is_duplicated().any()
        ):
            raise ValueError(f"Invalid or duplicate {key}")
    names = json.loads((ROOT / "team_names.json").read_text())
    codes = sorted(teams["team"].unique())
    clubs = pl.DataFrame({"team": codes, "name": [names.get(t, t) for t in codes]})
    people = (
        players.join(games.select("game_id", "game_date"), on="game_id")
        .sort(["game_date", "game_id"])
        .unique("player_id", keep="last")
        .select(
            "player_id",
            pl.col("player_display_name").alias("display_name"),
            "position",
            pl.col("game_date").alias("last_game_date"),
        )
    )
    events = plays.rename({"desc": "description"}).select(PLAY)
    integers = [
        "qb_kneel",
        "qb_spike",
        "play_id",
        "down",
        "qtr",
        "ydstogo",
        "yards_gained",
    ]
    if events.filter(
        pl.any_horizontal([pl.col(k) != pl.col(k).floor() for k in integers])
    ).height:
        raise ValueError("Non-integral play field")
    events = events.with_columns(pl.col(integers).cast(pl.Int32))
    return [
        ("teams", clubs, 1),
        ("players", people, 1),
        ("games", games, 1),
        (
            "team_weekly_stats",
            teams.select("game_id", "team", "sack_yards_lost", *STATS),
            2,
        ),
        (
            "player_weekly_stats",
            players.select("game_id", "player_id", "team", "position", *STATS),
            2,
        ),
        ("play_by_play", events, 2),
    ]


def merge(conn, table, frame, key_count):
    # Identifiers originate in the projections above. Values travel via COPY.
    dest, stage = sql.Identifier(table), sql.Identifier("stage_" + table)
    conn.execute(
        sql.SQL("CREATE TEMP TABLE {} (LIKE {}) ON COMMIT DROP").format(stage, dest)
    )
    keys, values = frame.columns[:key_count], frame.columns[key_count:]

    def columns(names, alias=None):
        return sql.SQL(", ").join(
            sql.Identifier(alias, c) if alias else sql.Identifier(c) for c in names
        )

    fields = columns(frame.columns)
    with (
        conn.cursor() as cur,
        cur.copy(sql.SQL("COPY {} ({}) FROM STDIN").format(stage, fields)) as stream,
    ):
        for row in frame.iter_rows():
            stream.write_row(row)
    condition = sql.SQL("")
    if table == "players":
        condition = sql.SQL("AND excluded.last_game_date >= target.last_game_date")
    if table == "games":
        conflict = conn.execute("""SELECT 1 FROM stage_games s JOIN games g USING(game_id)
            WHERE (s.season,s.home_team,s.away_team) IS DISTINCT FROM
                  (g.season,g.home_team,g.away_team) LIMIT 1""").fetchone()
        if conflict:
            raise ValueError("Game identity changed")
    changed = conn.execute(
        sql.SQL("""
        INSERT INTO {} AS target ({}) SELECT {} FROM {}
        ON CONFLICT ({}) DO UPDATE SET ({}) = ROW({})
        WHERE ROW({}) IS DISTINCT FROM ROW({}) {}
    """).format(
            dest,
            fields,
            fields,
            stage,
            columns(keys),
            columns(values),
            columns(values, "excluded"),
            columns(values, "target"),
            columns(values, "excluded"),
            condition,
        )
    ).rowcount
    # A caller may wrap several seasons in an outer transaction.
    conn.execute(sql.SQL("DROP TABLE pg_temp.{}").format(stage))
    return changed


def load_season(conn, folder, season):
    frames = prepare(folder, season)
    with conn.transaction():
        # Seasons share player identities. Serialize imports, including backfills.
        conn.execute("SELECT pg_advisory_xact_lock(728145, 1)")
        return {table: merge(conn, table, frame, n) for table, frame, n in frames}


def publish(folder, season):
    with connect() as conn:
        migrate(conn)
        print("Inserted or updated:", load_season(conn, folder, season))


if __name__ == "__main__":
    with connect() as connection:
        print("Migrations applied:", migrate(connection))
