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


EXTRA = [
    "completions",
    "passing_tds",
    "passing_interceptions",
    "sacks_suffered",
    "fumbles_total",
    "def_tackles_solo",
    "def_fumbles_forced",
]
ALIASES = {"SD": "LAC", "STL": "LA", "OAK": "LV"}


def readings(report, temperature, wind):
    # Only named values with explicit units qualify. Never infer calm from blank wind.
    text = report or ""
    out = {}
    for key, source, pattern, low, high in [
        ("temp", temperature, r"\bTemp:\s*(-?\d{1,3})\s*°?\s*F\b", -60, 140),
        ("wind", wind, r"\bWind:\s*(?:[a-z]+\s+)?(\d{1,3})\s*mph\b", 0, 150),
    ]:
        matches = re.findall(pattern, text, re.IGNORECASE)
        measured = (
            int(matches[0])
            if len(matches) == 1 and low <= int(matches[0]) <= high
            else None
        )
        if source is not None and not low <= source <= high:
            raise ValueError("Out-of-range weather observation")
        out[key] = source if source is not None else measured
        if source is None and measured is not None:
            out[key + "Source"] = "report"
        if source is not None and measured is not None and source != measured:
            out[key + "Conflict"] = [source, measured]
            out[key] = None
    return out


def historical_games(base):
    for r in (
        pl.read_parquet(base / "schedule.parquet")
        .sort("week", "game_id")
        .iter_rows(named=True)
    ):
        if r["home_score"] is None or r["away_score"] is None:
            continue
        home, away = r["home_team"], r["away_team"]
        yield {
            "week": r["week"],
            "home": ALIASES.get(home, home),
            "away": ALIASES.get(away, away),
            "neutral": r["location"] == "Neutral",
            "venue": r["stadium"],
            "roof": r["roof"],
            "temp": r["temp"],
            "wind": r["wind"],
            "scores": [r["away_score"], r["home_score"]],
            "game_id": r["game_id"],
            "reg": r["game_type"] == "REG",
        }


def collect(year, cached=False):
    base = ROOT / "data" / str(year)
    if cached or year < 2024:
        base = ROOT / "data" / "weather" / str(year)
        games = list(historical_games(base))
    else:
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
        base / "teams.parquet", columns=["team", "week", "game_id", *fields, *EXTRA]
    )
    teams = {(r["week"], r["team"]): r for r in rows.iter_rows(named=True)}
    result = []
    exclusions = []
    for g in games:
        if "scores" not in g:
            continue
        week = g["week"]
        away, home = g["away"], g["home"]
        a, h = teams[week, away], teams[week, home]
        if a["game_id"] != h["game_id"] or a["game_id"] not in notes:
            raise ValueError("Game coverage mismatch")
        gid = a["game_id"]
        if g.get("game_id", gid) != gid:
            raise ValueError("Schedule mismatch")
        env = exposure(year, g)
        if not env:
            exclusions.append({"game": gid, "venue": g["venue"], "roof": g["roof"]})
            continue
        item = {
            "year": year,
            "week": week,
            "away": away,
            "home": home,
            "env": env,
            "game": gid,
            "reg": g.get("reg", week <= 18),
            "extra": [[row[k] for k in EXTRA] for row in (a, h)],
        }
        if env == "outdoor":
            item.update(
                **readings(notes[gid], g["temp"], g["wind"]),
                wet=precipitation(notes[gid]),
            )

            label = (notes[gid] or "").split("Temp:")[0].strip().lower()
            item["clear"] = label in {
                "clear",
                "sunny",
                "fair",
                "mostly sunny",
                "mostly clear",
                "partly sunny",
                "clear and sunny",
            }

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
    if len({g["game"] for g in result}) != len(result):
        raise ValueError("Duplicate games")
    return result, exclusions


if __name__ == "__main__":
    path = ROOT / "frontend/public/weather-history.json"
    by_year = json.loads(path.read_text()) if path.exists() else {}
    excluded = ROOT / "research" / "excluded.json"
    excluded.parent.mkdir(exist_ok=True)
    skipped = json.loads(excluded.read_text()) if excluded.exists() else {}
    for y in sys.argv[1:]:
        if y == "--cached":
            continue
        by_year[y], skipped[y] = collect(int(y), "--cached" in sys.argv)
    excluded.write_text(json.dumps(skipped, indent=2) + "\n")
    path.write_text(
        json.dumps(
            dict(sorted(by_year.items())), allow_nan=False, separators=(",", ":")
        )
        + "\n"
    )
