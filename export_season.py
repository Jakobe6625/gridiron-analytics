"""Build the public dashboard snapshot from the local 2024 import."""
import json
from pathlib import Path

import polars as pl

root = Path(__file__).parent
data = root / "data" / "2024"
teams, players, plays = [pl.read_parquet(data / f"{name}.parquet")
                         for name in ("teams", "players", "plays")]
plays = plays.filter(pl.col("play_type").is_in(["pass", "run"]),
                     pl.col("qb_kneel") == 0, pl.col("qb_spike") == 0,
                     pl.col("epa").is_finite())
stats = ["passing_yards", "rushing_yards", "receiving_yards",
         "passing_tds", "rushing_tds", "receiving_tds"]
snapshot = {}
for phase in ["REG", "POST"]:
    segment = pl.col("season_type") == phase
    weekly = teams.filter(segment).sort("week")
    efficiency = (plays.filter(segment).group_by("posteam", "week")
                  .agg(pl.col("epa").sum(), pl.len().alias("snaps"),
                       (pl.col("epa") > 0).sum().alias("wins")))
    rows = weekly.join(efficiency, left_on=["team", "week"],
                       right_on=["posteam", "week"], how="left")
    assert rows.height == weekly.height and not rows["epa"].null_count()
    team_rows = rows.select("team", "week", "opponent_team",
                            (pl.col("passing_yards") + pl.col("sack_yards_lost")).alias("pass"),
                            pl.col("rushing_yards").alias("rush"),
                            "epa", "snaps", "wins").sort("week", "team")
    totals = (players.filter(segment).sort("week").group_by("player_id")
              .agg(pl.col("player_display_name").last().alias("name"),
                   pl.col("team").unique(maintain_order=True).str.join("/"),
                   *[pl.col(k).sum() for k in stats])
              .filter(pl.any_horizontal([pl.col(k) != 0 for k in stats]))
              .sort("player_id").drop("player_id"))
    snapshot[phase] = dict(teams=team_rows.to_dicts(), players=totals.to_dicts())
    print(phase, rows.height, totals.height, totals.sort("passing_yards").tail(1).to_dicts())
(root / "frontend" / "season.json").write_text(json.dumps(snapshot, allow_nan=False))
