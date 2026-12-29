"""Cache only the nflverse inputs used for weather analysis, outside production ingestion."""

import sys
from pathlib import Path

import nflreadpy as nfl
import polars as pl

CACHE = Path(__file__).parent / "data" / "weather"
FIELDS = [
    "team",
    "week",
    "game_id",
    "passing_yards",
    "sack_yards_lost",
    "rushing_yards",
    "carries",
    "attempts",
    "fg_made",
    "fg_att",
    "completions",
    "passing_tds",
    "passing_interceptions",
    "sacks_suffered",
    "fumbles_total",
    "def_tackles_solo",
    "def_fumbles_forced",
]


def download(years):
    CACHE.mkdir(parents=True, exist_ok=True)
    schedule = nfl.load_schedules(years)
    for year in years:
        folder = CACHE / str(year)
        folder.mkdir(exist_ok=True)
        schedule.filter(pl.col("season") == year).write_parquet(
            folder / "schedule.parquet"
        )
        for kind, loader, cols in [
            ("teams", nfl.load_team_stats, FIELDS),
            ("plays", nfl.load_pbp, ["game_id", "weather"]),
        ]:
            target = folder / f"{kind}.parquet"
            if (
                target.exists()
                and year < 2026
                and set(cols) <= set(pl.read_parquet_schema(target))
            ):
                continue
            print(year, kind, flush=True)
            frame = loader([year]).select(cols)
            if kind == "plays":
                frame = frame.unique()
            frame.write_parquet(target)


if __name__ == "__main__":
    download([int(y) for y in sys.argv[1:]] or list(range(2015, 2027)))
