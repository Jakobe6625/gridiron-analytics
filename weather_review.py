"""Grade archived forecasts and export observed position logs. No model inputs."""

import argparse
import json
from collections import defaultdict
from datetime import timedelta
from pathlib import Path
from statistics import mean

import polars as pl

from forecast_archive import ARCHIVE, select, utc
from kickoff_weather import kickoff
from weather_study import CONTRASTS, PUBLIC, ROOT, group

WINDOWS = (168, 72, 24, 6, 1)
ROLES = {
    "QB": ["passing_yards", "completions", "attempts", "passing_interceptions"],
    "RB": ["carries", "rushing_yards", "targets", "receptions", "receiving_yards"],
    "WR": ["targets", "receptions", "receiving_yards"],
    "TE": ["targets", "receptions", "receiving_yards"],
    "Defense": [
        "def_tackles_solo",
        "def_sacks",
        "def_interceptions",
        "def_fumbles_forced",
    ],
    "K": ["fg_made_list", "fg_missed_list", "fg_blocked_list", "fg_att", "fg_made"],
}
DEFENSE = {
    "DE",
    "DT",
    "NT",
    "DL",
    "LB",
    "MLB",
    "OLB",
    "ILB",
    "CB",
    "DB",
    "FS",
    "SS",
    "S",
    "SAF",
    "EDGE",
}


def matches(games, history, archive):
    observed = {
        (g["week"], g["away"], g["home"]): g for g in history if g["env"] == "outdoor"
    }
    by_fixture = defaultdict(list)
    for row in archive:
        by_fixture[row["fixture"]].append(row)
    for g in games:
        actual = observed.get((g["week"], g["away"], g["home"]))
        if (
            not actual
            or not g.get("venue")
            or not g.get("scores")
            or not (start := kickoff(g))
        ):
            continue
        key = "|".join(g[f] for f in ("date", "time", "away", "home", "venue"))
        eligible = [r for r in by_fixture[key] if utc(r["kickoff"]) == start]
        for hours in WINDOWS:
            cutoff = start - timedelta(hours=hours)
            r = select(eligible, key, cutoff)
            # Two scheduled refresh intervals. Do not grade stale carryovers.
            if not r or cutoff - utc(r["fetched"]) > timedelta(hours=6):
                continue
            wet = 1 if actual["wet"] else 0 if actual["clear"] else None
            yield {
                "hours": hours,
                "game": actual["game"],
                "lead": round((start - utc(r["fetched"])).total_seconds() / 3600, 2),
                "temp": [r["temp"], actual["temp"]],
                "wind": [r["wind"], actual["wind"]],
                "precip": [r["precip"], wet],
            }


def score(rows, field):
    pairs = [
        (a, b) for a, b in (r[field] for r in rows) if a is not None and b is not None
    ]
    if not pairs:
        return {"n": 0}
    if field == "precip":
        if any(not 0 <= a <= 100 or b not in (0, 1) for a, b in pairs):
            raise ValueError("Invalid precipitation probability or report")
        return {
            "n": len(pairs),
            "wet": sum(b for a, b in pairs),
            "brier": round(mean((a / 100 - b) ** 2 for a, b in pairs), 4),
            "correct": sum((a >= 50) == bool(b) for a, b in pairs),
        }
    errors = [a - b for a, b in pairs]
    return {
        "n": len(errors),
        "mae": round(mean(map(abs, errors)), 2),
        "rmse": round(mean(x * x for x in errors) ** 0.5, 2),
        "bias": round(mean(errors), 2),
    }


def kicks(values):
    *lists, attempts, made = values
    buckets = [0] * 6
    for i, raw in enumerate(lists):
        if not raw:
            continue
        for distance in raw.split(";"):
            if not distance.isdigit() or int(distance) == 0:
                return None
            d = int(distance)
            j = 0 if d < 40 else 2 if d < 50 else 4
            buckets[j] += int(i == 0)
            buckets[j + 1] += 1
    if sum(buckets[1::2]) != attempts or sum(buckets[::2]) != made:
        return None
    return buckets


def season(path, history):
    games = {g["game"]: g for g in history if g["reg"] and g["env"] == "outdoor"}
    columns = ["game_id", "position", "team", "player_id", "player_display_name"]
    df = pl.read_parquet(path, columns=columns + sorted(set().union(*ROLES.values())))
    if (
        not games.keys() <= set(df["game_id"])
        or df.select("game_id", "player_id").is_duplicated().any()
    ):
        raise ValueError("Missing games or duplicate player appearances")
    output = {role: {"players": {}, "games": {}} for role in ROLES}
    for row in df.sort("game_id", "player_id").iter_rows(named=True):
        gid, role, team, pid, name = (row[k] for k in columns)
        if role in DEFENSE:
            role = "Defense"
        if gid not in games or role not in ROLES or not name or not pid or pid == "0":
            continue
        g = games[gid]
        if team not in (g["away"], g["home"]):
            raise ValueError(gid)
        values = [row[f] for f in ROLES[role]]
        if role == "K":
            values = kicks(values)
            if not values or not any(values):
                continue
        if role == "QB" and not row["attempts"]:
            continue
        data = output[role]
        data["players"][pid] = name
        if gid not in data["games"]:
            data["games"][gid] = [[group(g, c) for c in CONTRASTS], []]
        data["games"][gid][1].append([pid, team, *values])
    return output


def write(name, data):
    path = PUBLIC / name
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(
        json.dumps(data, separators=(",", ":"), allow_nan=False) + "\n", encoding="utf8"
    )


def build(full=False, current=None):
    history = json.loads((PUBLIC / "weather-history.json").read_text())
    schedule = json.loads((ROOT / "frontend/seasons/games-2026.json").read_text())
    rows = list(
        matches(
            schedule, history["2026"], map(json.loads, ARCHIVE.read_text().splitlines())
        )
    )
    results = []
    for h in WINDOWS:
        sample = [r for r in rows if r["hours"] == h]
        results.append(
            {"hours": h, **{k: score(sample, k) for k in ("temp", "wind", "precip")}}
        )
    paired = {}
    for field in ("temp", "wind", "precip"):
        common = set.intersection(
            *[
                {r["game"] for r in rows if r["hours"] == h and None not in r[field]}
                for h in (24, 6, 1)
            ]
        )
        paired[field] = [
            score([r for r in rows if r["hours"] == h and r["game"] in common], field)
            for h in (24, 6, 1)
        ]
    contrasts = list(CONTRASTS.items())
    if full:
        past = {role: {} for role in ROLES}
        for y in range(2015, 2026):
            for role, data in season(
                ROOT / f"data/{y}/players.parquet", history[str(y)]
            ).items():
                past[role][str(y)] = data
        for role, data in past.items():
            write(f"weather/{role}.json", data)
    latest = season(current or ROOT / "data/2026/players.parquet", history["2026"])
    write(
        "weather/review.json",
        {
            "through": max(g["week"] for g in history["2026"]),
            "paired": paired,
            "results": results,
            "matches": rows,
            "contrasts": contrasts,
            "current": latest,
        },
    )


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--full", action="store_true")
    parser.add_argument("--current", type=Path)
    args = parser.parse_args()
    build(args.full, args.current)
