"""Prepare strictly pre-week inputs for the same JS models used in the dashboard."""

import json
import sys
from pathlib import Path

import nflreadpy as nfl
import polars as pl

from matchups import matchups


def prepare(year):
    folder = Path(__file__).parent / "data" / str(year)
    stats = [
        f"{cat}_{metric}"
        for cat in ("passing", "rushing", "receiving")
        for metric in ("yards", "tds")
    ]
    regular = pl.col("season_type") == "REG"
    players = pl.read_parquet(folder / "players.parquet").filter(regular)
    teams = pl.read_parquet(folder / "teams.parquet").filter(regular)
    schedule = (
        nfl.load_schedules([year])
        .filter(pl.col("game_type") == "REG")
        .select("game_id", "week", "gameday", "game_type", "home_team", "away_team")
    )
    complete = (
        schedule.height == 272
        and teams.height == 544
        and set(teams["game_id"]) == set(schedule["game_id"])
    )
    if set(teams["game_id"]) != set(players["game_id"]):
        raise ValueError("Game coverage mismatch")
    if players.select("player_id", "week").is_duplicated().any():
        raise ValueError("Multiple player records for a week")
    weeks = []
    for week in range(1, min(18, teams["week"].max() + 1) + 1):
        prior = teams.filter(pl.col("week") < week)
        scheduled = schedule.filter(pl.col("week") < week)
        if set(prior["game_id"]) != set(scheduled["game_id"]):
            break
        current = players.filter(pl.col("week") == week).sort("player_id")
        item = dict(
            week=week,
            actual=current.select(
                "player_id", "team", "player_display_name", *stats
            ).to_dicts(),
        )
        if week == 18:
            item["complete"] = complete
        if week >= 4:
            kickoff = schedule.filter(pl.col("week") == week)["gameday"].min()
            if not kickoff or scheduled["gameday"].max() >= kickoff:
                raise ValueError("Overlapping weeks: cannot guarantee pregame inputs")
            item.update(matchups(prior, schedule, stats))
            item["firstDate"] = str(kickoff)
        weeks.append(item)
    (folder / "history.json").write_text(json.dumps(weeks, allow_nan=False))


if __name__ == "__main__":
    for value in sys.argv[1:]:
        prepare(int(value))
