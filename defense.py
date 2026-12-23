"""Validate and publish weekly defensive credits from the existing nflverse cache."""

import argparse
import json
from pathlib import Path

import polars as pl

ROOT = Path(__file__).parent
# Wire order shared with frontend/defense.mjs and the first five Defense profile fields.
FIELDS = [
    "def_tackles_solo",
    "def_sacks",
    "def_interceptions",
    "def_pass_defended",
    "def_fumbles_forced",
    "def_tackles_for_loss",
    "def_qb_hits",
    "def_tackle_assists",
]


def build(year, teams, players, season):
    keys = ["season_type", "week", "team"]
    for frame in (teams, players):
        if frame["season"].unique().to_list() != [year] or any(
            frame[k].null_count() for k in keys + FIELDS + ["game_id", "opponent_team"]
        ):
            raise ValueError("Missing season or defensive credits")
        for field in FIELDS:
            values = frame[field]
            if not values.is_finite().all() or values.min() < 0:
                raise ValueError(f"Invalid {field}")
    if (
        teams.select(keys).is_duplicated().any()
        or players.select(*keys[:2], "player_id").is_duplicated().any()
    ):
        raise ValueError("Duplicate team or player week")
    if any(not x or x == "0" for x in players["player_id"]) or not all(
        players["player_display_name"]
    ):
        raise ValueError("Missing player identity")
    join = keys + ["game_id", "opponent_team"]
    totals = players.group_by(join).agg(pl.col(FIELDS).sum())
    if (
        totals.height != teams.height
        or teams.join(totals, on=join + FIELDS, how="anti").height
    ):
        raise ValueError("Player and team defensive credits disagree")
    expected = {
        (phase, g["week"], g["team"], g["opponent_team"])
        for phase, part in season.items()
        for g in part["teams"]
    }
    if set(teams.select(*keys, "opponent_team").iter_rows()) != expected:
        raise ValueError("Dashboard coverage differs from defense")
    result = {}
    for phase in season:
        part = players.filter(pl.col("season_type") == phase).sort("week", "player_id")
        people = {}
        for pid, name, week, team, pos, *values in part.select(
            "player_id", "player_display_name", "week", "team", "position", *FIELDS
        ).iter_rows():
            entry = people.setdefault(pid, {"name": name, "logs": []})
            entry["name"] = name
            entry["logs"].append([week, team, pos, *values])
        result[phase] = people
    return result


def export(year):
    data = ROOT / "data" / str(year)
    target = ROOT / "frontend" / "public" / "defense"
    season = json.loads((ROOT / "frontend" / "seasons" / f"{year}.json").read_text())
    result = build(
        year,
        pl.read_parquet(data / "teams.parquet"),
        pl.read_parquet(data / "players.parquet"),
        season,
    )
    target.mkdir(parents=True, exist_ok=True)
    (target / f"{year}.json").write_text(
        json.dumps(result, separators=(",", ":"), allow_nan=False), encoding="utf8"
    )


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("years", nargs="+", type=int, choices=[2024, 2025, 2026])
    for year in parser.parse_args().years:
        export(year)
