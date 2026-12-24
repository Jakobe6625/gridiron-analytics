"""Publish a compact schedule, verified scores and game leaders for Matchups."""

import json
import sys
from pathlib import Path

import nflreadpy as nfl
import polars as pl

ROOT = Path(__file__).parent


def slate(schedule, players):
    if schedule["game_id"].n_unique() != schedule.height:
        raise ValueError("Duplicate games")
    regular = schedule.filter(pl.col("game_type") == "REG")
    if regular.height != 272:
        raise ValueError("Incomplete regular season")
    games = players.partition_by("game_id", "team", as_dict=True)
    if not set(players["game_id"]) <= set(schedule["game_id"]):
        raise ValueError("Missing scheduled game")
    result = []
    for g in schedule.sort("week", "gameday", "gametime", "game_id").iter_rows(
        named=True
    ):
        away, home = g["away_team"], g["home_team"]
        if not away or not home:
            continue  # Postseason placeholders
        item = dict(
            week=g["week"],
            date=g["gameday"],
            time=g["gametime"],
            away=away,
            home=home,
            neutral=g["location"] == "Neutral",
            venue=g["stadium"],
            roof=g["roof"],
        )
        # A schedule may carry in-progress scores before game logs are ready.
        if (g["game_id"], away) in games or (g["game_id"], home) in games:
            scores = [g["away_score"], g["home_score"]]
            if None in scores:
                raise ValueError("Missing final score")
            leaders = []
            for team in (away, home):
                rows = games.get((g["game_id"], team))
                if rows is None:
                    raise ValueError("Missing opponent logs")
                for category in ("passing", "rushing", "receiving"):
                    key = category + "_yards"
                    best = rows[key].max()
                    if best is None or best <= 0:
                        continue
                    for p in rows.filter(pl.col(key) == best).iter_rows(named=True):
                        leaders.append(
                            [
                                team,
                                category,
                                p["player_display_name"],
                                best,
                                p[category + "_tds"],
                                p["player_id"],
                            ]
                        )
            item.update(scores=scores, leaders=leaders, temp=g["temp"], wind=g["wind"])
        result.append(item)
    return result


def publish(year, schedule):
    players = pl.read_parquet(ROOT / "data" / str(year) / "players.parquet")
    games = slate(schedule, players)
    path = ROOT / "frontend" / "seasons" / f"games-{year}.json"
    if path.exists():

        def finals(rows):
            return {(g["week"], g["home"], g["away"]) for g in rows if "scores" in g}

        if not finals(json.loads(path.read_text())) <= finals(games):
            raise ValueError("Refusing to drop published results")
    path.write_text(
        json.dumps(games, allow_nan=False, separators=(",", ":"), default=str)
    )


if __name__ == "__main__":
    for arg in sys.argv[1:]:
        publish(int(arg), nfl.load_schedules([int(arg)]))
