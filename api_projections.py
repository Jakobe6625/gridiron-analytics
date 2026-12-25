"""Project from PostgreSQL box scores. Only unplayed fixtures use the local schedule."""

import json
import math
from collections import defaultdict
from pathlib import Path

from fastapi import HTTPException
from psycopg.rows import dict_row
from pydantic import BaseModel

SEASONS = Path(__file__).parent / "frontend" / "seasons"


class Estimate(BaseModel):
    actual: int
    average: int
    matchup: int
    trend: int


class Projection(BaseModel):
    player_id: str
    display_name: str
    team: str
    category: str
    through_week: int
    games: int
    remaining: int
    yards: Estimate
    touchdowns: Estimate


def estimate(values, ratios):
    actual = sum(values)
    average = actual / len(values)
    recent = values[-3:]
    blend = (average + sum(recent) / len(recent)) / 2
    factors = [min(1.25, max(0.75, 1 + (ratio - 1) / 2)) for ratio in ratios]
    # Match Math.round in frontend/projection.mjs, including negative ties.
    return Estimate(
        actual=actual,
        average=math.floor(actual + average * len(factors) + 0.5),
        matchup=math.floor(actual + sum(average * f for f in factors) + 0.5),
        trend=math.floor(actual + sum(blend * f for f in factors) + 0.5),
    )


def fixtures(year):
    path = SEASONS / f"{year}.json"
    if not path.exists():
        return {}
    try:
        return json.loads(path.read_text())["REG"].get("remaining", {})
    except (OSError, KeyError, ValueError) as exc:
        raise HTTPException(409, "Invalid local schedule snapshot") from exc


def forecast(db, args):
    cat = args["category"]

    def fetch(statement):
        with db.cursor(row_factory=dict_row) as cur:
            return cur.execute(statement, args).fetchall()

    teams = fetch(f"""SELECT g.week,s.team,
      CASE WHEN s.team=g.home_team THEN g.away_team ELSE g.home_team END opponent,
      s.{cat}_yards yards,s.{cat}_tds tds
      FROM team_weekly_stats s JOIN games g USING(game_id)
      WHERE season=%(season)s AND season_type='REG' ORDER BY g.week,s.team""")
    if not teams:
        raise HTTPException(404, "Regular season not imported")
    week = args["week"] or teams[-1]["week"]
    if week > teams[-1]["week"]:
        raise HTTPException(404, "Week not imported")
    args["week"] = week
    played = defaultdict(int)
    remaining = defaultdict(dict)
    known = set()
    allowed = defaultdict(list)
    for game in teams:
        team = game["team"]
        known.add((team, game["week"]))
        if game["week"] <= week:
            played[team] += 1
            allowed[game["opponent"]].append(game)
        else:
            remaining[team][game["week"]] = game["opponent"]
    stored = db.execute(
        "SELECT payload->'REG'->'remaining' FROM dashboard_snapshots WHERE season=%s",
        (args["season"],),
    ).fetchone()
    schedule = stored[0] if stored and stored[0] else fixtures(args["season"])
    for team, games in schedule.items():
        for g in games:
            # The first final of a week does not close other teams' fixtures.
            pending = (
                g["week"] == week
                and (g["opponent"], week) not in known
                and any(
                    other["week"] == week and other["opponent"] == team
                    for other in schedule.get(g["opponent"], [])
                )
            )
            if (g["week"] > week or pending) and (team, g["week"]) not in known:
                remaining[team][g["week"]] = g["opponent"]

    def rates(key):
        league = sum(g[key] for rows in allowed.values() for g in rows) / sum(
            played.values()
        )
        return {
            t: round((sum(g[key] for g in rows) / len(rows)) / league, 6)
            if league
            else 1
            for t, rows in allowed.items()
        }

    defense = {k: rates(k) for k in ("yards", "tds")}
    players = fetch(f"""SELECT s.player_id,p.display_name,
        (array_agg(s.team ORDER BY week DESC))[1] team,
        array_agg(s.{cat}_yards ORDER BY week) yards,
        array_agg(s.{cat}_tds ORDER BY week) tds
        FROM player_weekly_stats s JOIN players p USING(player_id) JOIN games g USING(game_id)
        WHERE season=%(season)s AND season_type='REG' AND week<=%(week)s
        AND (%(player_id)s::text IS NULL OR s.player_id=%(player_id)s)
        GROUP BY s.player_id,p.display_name
        HAVING sum(s.{cat}_yards)<>0 OR sum(s.{cat}_tds)<>0""")
    items = []
    for p in players:
        team = p["team"]
        if args["team"] and team != args["team"]:
            continue
        opponents = [v for _, v in sorted(remaining[team].items())]
        if len(opponents) + played[team] != 17 or any(
            o not in allowed for o in opponents
        ):
            raise HTTPException(
                409, "Incomplete regular-season schedule or defense data"
            )

        predictions = {
            k: estimate(p[k], [defense[k][opp] for opp in opponents])
            for k in ("yards", "tds")
        }

        items.append(
            Projection(
                player_id=p["player_id"],
                display_name=p["display_name"],
                team=team,
                category=cat,
                through_week=week,
                games=len(p["yards"]),
                remaining=len(opponents),
                yards=predictions["yards"],
                touchdowns=predictions["tds"],
            )
        )
    items.sort(key=lambda x: (-x.yards.average, x.player_id))
    start = args["offset"]
    return {
        "page": args["page"],
        "page_size": args["limit"],
        "total": len(items),
        "items": items[start : start + args["limit"]],
    }
