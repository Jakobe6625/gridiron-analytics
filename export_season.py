"""Build one season from local nflverse files, retaining prior seasons."""
import argparse
import json
from pathlib import Path

import polars as pl
import nflreadpy as nfl
from matchups import matchups

root = Path(__file__).parent


def build(year):
    data = root / "data" / str(year)
    teams, players, plays = [pl.read_parquet(data / f"{name}.parquet")
                             for name in ("teams", "players", "plays")]
    games = set(teams["game_id"])
    if not games or games != set(players["game_id"]) or games != set(plays["game_id"]):
        raise ValueError("Game coverage differs across nflverse feeds")
    if teams.height != 2 * len(games) or teams.unique(["team", "week"]).height != teams.height:
        raise ValueError("Invalid team coverage")
    plays = plays.filter(pl.col("play_type").is_in(["pass", "run"]),
                         pl.col("qb_kneel") == 0, pl.col("qb_spike") == 0,
                         pl.col("epa").is_finite())
    stats = ["passing_yards", "rushing_yards", "receiving_yards",
             "passing_tds", "rushing_tds", "receiving_tds"]
    snapshot = {}
    for phase in ["REG", "POST"]:
        segment = pl.col("season_type") == phase
        weekly = teams.filter(segment).sort("week")
        if weekly.is_empty():
            continue
        efficiency = (plays.filter(segment).group_by("posteam", "week")
                      .agg(pl.col("epa").sum().round(6), pl.len().alias("snaps"),
                           (pl.col("epa") > 0).sum().alias("wins")))
        rows = weekly.join(efficiency, left_on=["team", "week"],
                           right_on=["posteam", "week"], how="left")
        if rows.height != weekly.height or rows["epa"].null_count():
            raise ValueError("Missing play data")
        team_rows = rows.select("team", "week", "opponent_team",
                                (pl.col("passing_yards") + pl.col("sack_yards_lost")).alias("pass"),
                                pl.col("rushing_yards").alias("rush"),
                                "epa", "snaps", "wins").sort("week", "team")
        if players.filter(segment).select("player_id","game_id").is_duplicated().any():
            raise ValueError("Duplicate player games")
        totals = (players.filter(segment).sort("week").group_by("player_id")
                  .agg(pl.col("player_display_name").last().alias("name"),
                       pl.col("game_id").n_unique().alias("games"),
                       pl.col("team").last().alias("latestTeam"),
                       pl.col("team").unique(maintain_order=True).str.join("/"),
                       pl.struct(["week", *stats]).tail(3).alias("recent"),
                       *[pl.col(k).sum() for k in stats])
                  .filter(pl.any_horizontal([pl.col(k) != 0 for k in stats]))
                  .sort("player_id").drop("player_id"))
        if totals.is_empty() or totals["passing_yards"].sum() != weekly["passing_yards"].sum():
            raise ValueError("Player and team passing yards disagree")
        snapshot[phase] = dict(teams=team_rows.to_dicts(), players=totals.to_dicts())
        if phase == "REG" and year == 2026:
            snapshot[phase].update(matchups(weekly, nfl.load_schedules([year]), stats))
        print(phase, rows.height, totals.height, totals.sort("passing_yards").tail(1).to_dicts())
    return snapshot


def export(year):
    path = root / "frontend" / "seasons" / f"{year}.json"
    snapshot = build(year)
    if path.exists():
        previous = json.loads(path.read_text())
        for phase, old in previous.items():
            def keys(part):
                return {(r["week"], r["team"]) for r in part["teams"]}
            if phase not in snapshot or not keys(old) <= keys(snapshot[phase]):
                raise ValueError("Refusing to drop previously published games")
    path.parent.mkdir(exist_ok=True)
    path.write_text(json.dumps(snapshot, allow_nan=False))


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("year", type=int)
    export(parser.parse_args().year)
