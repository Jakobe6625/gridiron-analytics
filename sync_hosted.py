"""Publish one validated snapshot and its relational source rows atomically."""

import argparse
from pathlib import Path

from psycopg.types.json import Jsonb

import database
from export_season import build


def sync(year):
    payload = build(year)
    folder = Path(__file__).resolve().parent / "data" / str(year)
    with database.connect() as db:
        database.migrate(db)
        with db.transaction():
            changed = database.load_season(db, folder, year)
            games = db.execute(
                "SELECT count(*) FROM games WHERE season=%s", (year,)
            ).fetchone()[0]
            if games * 2 != sum(len(p["teams"]) for p in payload.values()):
                raise ValueError("Game coverage differs from database")
            db.execute(
                """INSERT INTO dashboard_snapshots AS old (season,payload)
                VALUES (%s,%s) ON CONFLICT (season) DO UPDATE
                SET payload=excluded.payload, imported_at=now()
                WHERE old.payload IS DISTINCT FROM excluded.payload""",
                (year, Jsonb(payload)),
            )
    print(year, changed)


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("year", type=int, nargs="+")
    for season in parser.parse_args().year:
        sync(season)
