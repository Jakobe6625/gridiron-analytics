"""Prospective QB experiment. Read-only access to the original three models."""

import json
import math
from datetime import UTC, datetime, timedelta
from statistics import mean

from forecast_archive import ARCHIVE, ROOT, select, utc
from kickoff_weather import VENUES, kickoff

PUBLIC = ROOT / "frontend/public"
OUTPUT = PUBLIC / "weather/v4.json"
VERSION = "wind-1"


def read(path):
    return json.loads(path.read_text(encoding="utf8"))


def fit(history, qb, rows):
    # Restrict calibration to prior seasons, independent of the 2026 trial.
    errors = {}
    for year in ("2024", "2025"):
        games = {}
        for g in history[year]:
            if (
                not g["reg"]
                or g["env"] != "outdoor"
                or g.get("wind") is None
                or g["wind"] < 15
            ):
                continue
            for pid, team, *_ in qb[year]["games"].get(g["game"], [None, []])[1]:
                opp = g["away"] if team == g["home"] else g["home"]
                games[g["week"], team, opp, pid] = g["game"]
        for p in rows[year]:
            gid = games.get((p["week"], p["team"], p["opp"], p["id"]))
            if gid and p["cat"] == "passing":
                errors.setdefault(gid, []).append(p["yards"][2] - p["actual"][0])
    n = len(errors)
    bias = mean(mean(e) for e in errors.values()) if n else 0
    return {
        "games": n,
        "appearances": sum(map(len, errors.values())),
        "bias": bias,
        "penalty": max(0, bias) * n / (n + 30),
    }


def fixture(g):
    return "|".join(g.get(k) or "" for k in ("date", "time", "away", "home", "venue"))


def adjustment(g, weather, now, model):
    lead = (kickoff(g) - now).total_seconds() / 3600
    if (
        g.get("roof") in ("closed", "dome")
        or VENUES.get(g.get("venue"), [None, None, None])[2] == "covered"
    ):
        return "Covered field", 0
    if g.get("roof") not in ("open", "outdoors"):
        return "Roof unconfirmed", 0
    if not weather or weather.get("wind") is None:
        return "No wind forecast", 0
    wind = weather["wind"]
    age = (now - utc(weather["fetched"])).total_seconds() / 3600
    if not (0 <= age < 12 and 0 <= wind <= 150 and 0 < lead <= 168):
        return "Outside forecast window", 0
    if wind <= 10:
        return "Wind at or below 10 mph", 0
    if not model["penalty"]:
        return "No calibration signal", 0
    # Conservative design weights, not estimated probabilities.
    weight = min(1, (wind - 10) / 10) * min(1, 24 / lead) * min(1, (12 - age) / 9)
    return "Wind adjustment", weight


def snapshot(g, lock, profiles, archive, now, model):
    start = kickoff(g)
    if (
        g.get("scores")
        or not lock
        or not start
        or not now < start <= now + timedelta(days=7)
        or utc(lock["saved"]) > now
        or not 4 <= g["week"] <= 18
    ):
        return None
    key = fixture(g)
    weather = select([r for r in archive if utc(r["kickoff"]) == start], key, now)
    reason, weight = adjustment(g, weather, now, model)
    players = []
    for p in lock["predictions"]:
        if (
            p["cat"] != "passing"
            or p["week"] != g["week"]
            or (p["team"], p["opp"])
            not in ((g["away"], g["home"]), (g["home"], g["away"]))
        ):
            continue
        if profiles.get(p["id"], {}).get("pos") != "QB":
            continue
        values = p["yards"]
        if len(values) != 3 or not all(map(math.isfinite, values)):
            raise ValueError("Invalid baselines")
        trend = values[2]
        reduction = min(max(0, trend) * 0.10, model["penalty"] * weight)
        players.append(
            {
                "id": p["id"],
                "team": p["team"],
                "name": p["name"],
                "yards": [*values, trend - reduction],
            }
        )
    if not players:
        return None
    return {
        "version": VERSION,
        "week": g["week"],
        "saved": now.isoformat(),
        "baseline": lock["saved"],
        "kickoff": start.isoformat(),
        "roof": g.get("roof"),
        "players": players,
        "reason": reason,
        "weight": weight,
        "forecast": {k: weather[k] for k in ("wind", "fetched", "available")}
        if weather
        else None,
    }


def evaluate(schedule, locks, history, profiles, now):
    observed = {(g["week"], g["away"], g["home"]): g for g in history}
    results = []
    for g in schedule:
        key = fixture(g)
        snap = locks.get(key)
        if not snap or not g.get("scores") or g["week"] != snap["week"]:
            continue
        start = kickoff(g)
        if (
            utc(snap["kickoff"]) != start
            or not utc(snap["baseline"]) <= utc(snap["saved"]) < start <= now
        ):
            continue
        actual = observed.get((g["week"], g["away"], g["home"]))
        wind = actual.get("wind") if actual and actual["env"] == "outdoor" else None
        for p in snap["players"]:
            opp = g["away"] if p["team"] == g["home"] else g["home"]
            logs = [
                l
                for l in profiles.get(p["id"], {}).get("logs", [])
                if l[:5] == [2026, g["week"], "REG", p["team"], opp]
            ]
            if len(logs) != 1 or len(logs[0]) <= 8 or not logs[0][8]:
                continue
            results.append(
                {
                    "fixture": key,
                    "id": p["id"],
                    "actual": logs[0][5],
                    "wind": wind,
                    "yards": p["yards"],
                }
            )
    return results


def update(previous, schedule, accuracy, profiles, history, archive, model, now):
    if previous and (previous["version"] != VERSION or previous["model"] != model):
        raise ValueError("Calibration changed. Start a separate trial.")
    locks = dict(previous.get("locks", {}))
    preview = {}
    for g in schedule:
        key = fixture(g)
        if key in locks:
            continue
        snap = snapshot(
            g, accuracy["locks"].get(str(g["week"])), profiles, archive, now, model
        )
        if snap:
            target = locks if kickoff(g) - now <= timedelta(hours=24) else preview
            target[key] = snap
    results = evaluate(schedule, locks, history, profiles, now)
    return {
        "version": VERSION,
        "model": model,
        "generated": now.isoformat(),
        "locks": locks,
        "preview": preview,
        "results": results,
    }


def main():
    history = read(PUBLIC / "weather-history.json")
    previous = read(OUTPUT) if OUTPUT.exists() else {}
    model = (
        previous["model"]
        if previous
        else fit(
            history,
            read(PUBLIC / "weather/QB.json"),
            {y: read(PUBLIC / f"accuracy/{y}.json")["rows"] for y in ("2024", "2025")},
        )
    )
    data = update(
        previous,
        read(ROOT / "frontend/seasons/games-2026.json"),
        read(PUBLIC / "accuracy/2026.json"),
        read(ROOT / "profiles/current.json"),
        history["2026"],
        list(map(json.loads, ARCHIVE.read_text().splitlines())),
        model,
        datetime.now(UTC),
    )
    if (
        data["locks"] != previous.get("locks")
        or data["preview"] != previous.get("preview")
        or data["results"] != previous.get("results")
    ):
        OUTPUT.write_text(
            json.dumps(data, allow_nan=False, separators=(",", ":")) + "\n",
            encoding="utf8",
        )
    print(
        model,
        len(data["preview"]),
        "previews",
        len(data["locks"]),
        "locks",
        len(data["results"]),
        "scored",
    )


if __name__ == "__main__":
    main()
