"""Join finalized nflverse schedule, team and play-by-play data for descriptive splits."""

import json
import re
import sys
from pathlib import Path
import polars as pl

ROOT = Path(__file__).parent
VENUES = json.loads((ROOT / "venues.json").read_text())


def exposure(year, g):
    roof = g.get("roof")
    kind = VENUES.get(g["venue"], [None, None, None])[2]
    # Some neutral-site games list a domestic stadium or a conflicting enclosure.
    if year == 2025 and g.get("neutral") and g["week"] <= 18:
        return None
    if roof in ("dome", "closed") and kind != "outdoor":
        return "covered"
    if roof in ("open", "outdoors") and kind != "covered":
        return "outdoor"
    return None


def precipitation(weather):
    label = (weather or "").split("Temp:")[0].lower()
    if re.search(r"possible|chance|forecast|expected|\bno\b", label):
        return None
    if re.search(r"\b(snow\w*|flurries|wintry mix|sleet)\b", label):
        return "snow"
    if re.search(r"\b(rain\w*|drizzle|showers)\b", label):
        return "rain"
    return None


def collect(year):
    base = ROOT / "data" / str(year)
    games = json.loads((ROOT / f"frontend/seasons/games-{year}.json").read_text())
    descriptions = pl.read_parquet(
        base / "plays.parquet", columns=["game_id", "weather"]
    ).unique()
    if descriptions["game_id"].n_unique() != descriptions.height:
        raise ValueError("Ambiguous weather descriptions")
    notes = dict(descriptions.rows())
    fields = [
        "passing_yards",
        "sack_yards_lost",
        "rushing_yards",
        "carries",
        "attempts",
        "fg_made",
        "fg_att",
    ]
    rows = pl.read_parquet(
        base / "teams.parquet", columns=["team", "week", "game_id", *fields]
    )
    teams = {(r["week"], r["team"]): r for r in rows.iter_rows(named=True)}
    result = []
    for g in games:
        if "scores" not in g:
            continue
        week = g["week"]
        away, home = g["away"], g["home"]
        a, h = teams[week, away], teams[week, home]
        if a["game_id"] != h["game_id"] or a["game_id"] not in notes:
            raise ValueError("Game coverage mismatch")
        env = exposure(year, g)
        if not env:
            continue
        item = dict(year=year, week=week, away=away, home=home, env=env)
        if env == "outdoor":
            item.update(
                temp=g["temp"], wind=g["wind"], wet=precipitation(notes[a["game_id"]])
            )

        def line(r):
            p, s, rush, carries, attempts, fg, fga = [r[k] for k in fields]
            return [
                p + s if None not in (p, s) else None,
                rush,
                carries,
                attempts,
                fg,
                fga,
            ]

        item["stats"] = [line(a), line(h)]
        result.append(item)
    if (
        not result
        or len(teams) != rows.height
        or rows.height != 2 * sum("scores" in g for g in games)
    ):
        raise ValueError("Invalid weather history coverage")
    return result


if __name__ == "__main__":
    path = ROOT / "frontend/public/weather-history.json"
    by_year = json.loads(path.read_text()) if path.exists() else {}
    for y in sys.argv[1:]:
        by_year[y] = collect(int(y))
    path.write_text(json.dumps(by_year, allow_nan=False, separators=(",", ":")) + "\n")
