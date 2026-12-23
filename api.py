"""Read-only API with optional static dashboard integration."""

import json
from datetime import date
from typing import Annotated, Generic, Literal, TypeVar

import psycopg
from fastapi import Depends, FastAPI, HTTPException, Path, Query
from fastapi.middleware.cors import CORSMiddleware
from fastapi.middleware.gzip import GZipMiddleware
from fastapi.responses import JSONResponse, Response
from psycopg.rows import dict_row
from pydantic import BaseModel, ConfigDict, Field

import database
from api_projections import Projection, forecast
from ingest import DATA

app = FastAPI(
    title="Gridiron Analytics",
    version="2.0",
    description="NFL statistics. Season is the NFL season year. Use nflverse team codes and player IDs.",
    responses={
        503: {"description": "Database unavailable or schema missing"},
        404: {"description": "Unknown resource"},
    },
)


app.add_middleware(GZipMiddleware, minimum_size=1500)
app.add_middleware(
    CORSMiddleware,
    allow_origins=["https://jakobe6625.github.io"],
    allow_methods=["GET"],
)


@app.get("/healthz", include_in_schema=False)
def health():
    # Provider probes must not keep a sleeping database awake.
    return {"status": "ok"}


@app.get("/api/seasons/{season}", tags=["Imports"])
def summary(season: Annotated[int, Path(ge=1999, le=2100)]):
    try:
        return json.loads((DATA / str(season) / "summary.json").read_text())
    except FileNotFoundError:
        raise HTTPException(404, "Season not imported") from None


def connection():
    try:
        conn = database.connect()
    except (RuntimeError, ValueError, psycopg.Error):
        raise HTTPException(
            503, "Database unavailable. Check PostgreSQL configuration."
        ) from None
    with conn, conn.transaction():
        conn.execute("SET TRANSACTION ISOLATION LEVEL REPEATABLE READ, READ ONLY")
        conn.execute("SET LOCAL statement_timeout = '6s'")
        yield conn


@app.exception_handler(psycopg.Error)
async def db_error(request, exc):
    return JSONResponse(
        status_code=503,
        content={"detail": "Database query failed. Check connection and migrations."},
    )


DB = Annotated[psycopg.Connection, Depends(connection)]


@app.get("/api/dashboard/{season}", tags=["Dashboard"])
def dashboard(season: Annotated[int, Path(ge=2024, le=2026)], db: DB):
    """Serve a complete, committed season from PostgreSQL."""
    row = db.execute(
        "SELECT payload::text FROM dashboard_snapshots WHERE season=%s", (season,)
    ).fetchone()
    if not row:
        raise HTTPException(404, "Snapshot not imported")
    return Response(
        row[0],
        media_type="application/json",
        headers={"Cache-Control": "public, max-age=300"},
    )


Category = Literal["passing", "rushing", "receiving"]
Metric = Literal["yards", "pass", "rush", "epa", "success"]
PlayerKey = Annotated[
    str, Path(min_length=1, max_length=48, pattern=r"^[A-Za-z0-9_-]+$")
]


class Period(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)
    team: str | None = Field(None, pattern="^[A-Za-z]{2,3}$")
    season: int = Field(ge=1999, le=2100)
    week: int | None = Field(None, ge=1, le=22)


class Paging(Period):
    page: int = Field(1, ge=1, le=1000000)
    page_size: int = Field(25, ge=1, le=100)


class Filters(Paging):
    phase: Literal["REG", "POST"] | None = None


class Search(Filters):
    q: str | None = Field(None, min_length=1, max_length=80)
    season: int | None = Field(None, ge=1999, le=2100)


class Statistics(Period):
    phase: Literal["REG", "POST"] | None = None
    category: Category = "passing"


class Weekly(Statistics, Paging):
    player_id: str | None = Field(None, pattern=r"^[A-Za-z0-9_-]{1,48}$")


class Ranking(Filters):
    phase: Literal["REG", "POST"] = "REG"
    metric: Metric = "yards"


class ForecastFilter(Paging):
    category: Category = "passing"
    player_id: str | None = Field(None, pattern=r"^[A-Za-z0-9_-]{1,48}$")
    week: int | None = Field(
        None, ge=1, le=18, description="Include completed games through this week"
    )


T = TypeVar("T")


class Page(BaseModel, Generic[T]):
    page: int
    page_size: int
    total: int
    items: list[T]


class Player(BaseModel):
    player_id: str
    display_name: str
    position: str | None


class Stat(BaseModel):
    player_id: str
    display_name: str
    category: Category
    yards: int
    touchdowns: int


class Totals(Stat):
    games: int
    teams: list[str]


class Week(Stat):
    game_id: str
    week: int
    team: str
    opponent: str
    season_type: str


class Game(BaseModel):
    game_id: str
    season: int
    season_type: str
    week: int
    game_date: date
    home_team: str
    away_team: str
    home_score: int | None
    away_score: int | None


class Offense(BaseModel):
    rank: int
    team: str
    name: str
    games: int
    yards: float
    pass_yards: float
    rush: float
    snaps: int
    epa: float | None
    success: float | None


def params(f):
    return {
        **f.model_dump(),
        "team": f.team.upper() if f.team else None,
        "limit": f.page_size,
        "offset": (f.page - 1) * f.page_size,
    }


def query(db, sql, args):
    with db.cursor(row_factory=dict_row) as cursor:
        return cursor.execute(sql, args).fetchall()


def paginate(db, f, statement, order):
    # Both SQL fragments are internal constants or selected from closed enums.
    args = params(f)
    records = query(
        db,
        f"""WITH results AS MATERIALIZED ({statement})
      SELECT (SELECT count(*) FROM results) AS total, batch.*
      FROM (VALUES(1)) placeholder(n) LEFT JOIN LATERAL
      (SELECT * FROM results ORDER BY {order} LIMIT %(limit)s OFFSET %(offset)s) batch ON true""",
        args,
    )
    count = records[0]["total"]
    return {
        "page": f.page,
        "page_size": f.page_size,
        "total": count,
        "items": records if args["offset"] < count else [],
    }


PERIOD = """g.season=%(season)s AND (%(week)s::int IS NULL OR g.week=%(week)s)
 AND (%(phase)s::text IS NULL OR g.season_type=%(phase)s)"""
CLUB = "(%(team)s::text IS NULL OR s.team=%(team)s)"
JOIN = (
    "player_weekly_stats s JOIN games g USING(game_id) JOIN players p USING(player_id)"
)


@app.get("/api/players", tags=["Players"])
def players(f: Annotated[Search, Query()], db: DB) -> Page[Player]:
    """Find players by literal, case-insensitive name or ID fragment."""
    period = PERIOD.replace(
        "g.season=%(season)s", "(%(season)s::int IS NULL OR g.season=%(season)s)"
    )
    return paginate(
        db,
        f,
        f"""SELECT DISTINCT p.player_id,p.display_name,p.position FROM {JOIN}
      WHERE {period} AND {CLUB} AND (%(q)s::text IS NULL OR
      strpos(lower(p.display_name),lower(%(q)s))>0 OR strpos(lower(p.player_id),lower(%(q)s))>0)""",
        "display_name,player_id",
    )


def check_player(db, key):
    if (
        key
        and not db.execute(
            "SELECT 1 FROM players WHERE player_id=%s", (key,)
        ).fetchone()
    ):
        raise HTTPException(404, "Player not found")


@app.get("/api/players/{player_id}/stats", tags=["Players"])
def stats(player_id: PlayerKey, f: Annotated[Statistics, Query()], db: DB) -> Totals:
    """Sum the selected category over matching recorded games."""
    rows = query(
        db,
        f"""SELECT p.player_id,p.display_name,%(category)s::text category,
     array_agg(DISTINCT s.team ORDER BY s.team) teams,count(*) games,
     sum(s.{f.category}_yards) yards,sum(s.{f.category}_tds) touchdowns FROM {JOIN}
     WHERE {PERIOD} AND {CLUB} AND s.player_id=%(id)s GROUP BY p.player_id""",
        {**f.model_dump(), "team": f.team.upper() if f.team else None, "id": player_id},
    )
    if not rows:
        raise HTTPException(404, "No player statistics for those filters")
    return rows[0]


@app.get("/api/weekly", tags=["Players"])
def weekly(f: Annotated[Weekly, Query()], db: DB) -> Page[Week]:
    """Player game logs, including recorded zeroes."""
    check_player(db, f.player_id)
    return paginate(
        db,
        f,
        f"""SELECT p.player_id,p.display_name,g.game_id,g.week,g.season_type,s.team,
    CASE WHEN s.team=g.home_team THEN g.away_team ELSE g.home_team END opponent,
    %(category)s::text category,s.{f.category}_yards yards,s.{f.category}_tds touchdowns
    FROM {JOIN} WHERE {PERIOD} AND {CLUB} AND
    (%(player_id)s::text IS NULL OR s.player_id=%(player_id)s)""",
        "week DESC,yards DESC,player_id,game_id",
    )


@app.get("/api/games", tags=["Games"])
def games(f: Annotated[Filters, Query()], db: DB) -> Page[Game]:
    """Historical scores. Team matches home or away."""
    return paginate(
        db,
        f,
        f"""SELECT g.* FROM games g WHERE {PERIOD}
       AND (%(team)s::text IS NULL OR %(team)s IN (g.home_team,g.away_team))""",
        "game_date DESC,game_id",
    )


class Efficiency(Ranking):
    metric: Metric = "epa"


@app.get(
    "/api/teams/efficiency",
    tags=["Teams"],
    responses={409: {"description": "Season needs backfill"}},
)
def efficiency(f: Annotated[Efficiency, Query()], db: DB) -> Page[Offense]:
    """Offense by EPA per play by default. Success is the percentage of eligible plays with positive EPA."""
    return rankings(f, db)


@app.get(
    "/api/teams/rankings",
    tags=["Teams"],
    responses={409: {"description": "Season needs backfill"}},
)
def rankings(f: Annotated[Ranking, Query()], db: DB) -> Page[Offense]:
    """League ranks before team filtering. Per-game yards, EPA per eligible snap and success percentage."""
    metric = "pass_yards" if f.metric == "pass" else f.metric
    result = paginate(
        db,
        f,
        f"""
    WITH eligible AS (SELECT * FROM games g WHERE {PERIOD}),
    production AS (
      SELECT team,count(*) games,avg(passing_yards+sack_yards_lost) pass_yards,
        avg(rushing_yards) rush,avg(passing_yards+sack_yards_lost+rushing_yards) yards,
        bool_or(sack_yards_lost IS NULL) missing
      FROM team_weekly_stats JOIN eligible USING(game_id) GROUP BY team),
    efficiency AS (
      SELECT posteam team,count(*) FILTER(WHERE qb_kneel=0 AND qb_spike=0) snaps,
        avg(epa) FILTER(WHERE qb_kneel=0 AND qb_spike=0) epa,

        100*avg((epa>0)::int) FILTER(WHERE qb_kneel=0 AND qb_spike=0) success
      FROM play_by_play JOIN eligible USING(game_id)
      WHERE play_type IN ('pass','run') AND epa BETWEEN '-1e308'::float8 AND '1e308'::float8
      GROUP BY posteam),
    ranked AS (SELECT p.*,bool_or(p.missing) OVER () needs_backfill,name,coalesce(snaps,0) snaps,epa,success,
      rank() OVER (ORDER BY {metric} DESC NULLS LAST) rank
      FROM production p JOIN teams USING(team) LEFT JOIN efficiency USING(team))
    SELECT * FROM ranked s WHERE {CLUB}""",
        "rank,team",
    )
    if any(row["needs_backfill"] for row in result["items"]):
        raise HTTPException(
            409, "Backfill season with ingest.py --postgres --from-cache"
        )
    return result


class DefensiveRanking(Filters):
    phase: Literal["REG", "POST"] = "REG"
    metric: Literal["yards", "pass", "rush", "epa", "success", "sacks", "picks"] = "epa"


class DefensiveTeam(BaseModel):
    rank: int | None
    team: str
    name: str
    games: int
    snaps: int
    yards: float | None
    pass_yards: float | None
    rush: float | None
    epa: float | None
    success: float | None
    sacks: float | None
    picks: float | None


@app.get("/api/teams/defense", tags=["Teams"])
def defensive_rankings(
    f: Annotated[DefensiveRanking, Query()], db: DB
) -> Page[DefensiveTeam]:
    """League rank before team filtering. Yards allowed per game (lower is better).
    Sacks and interceptions per game, negative opponent EPA/play and percentage of
    eligible plays with opponent EPA <= 0 (higher is better). Missing metrics are null.
    """
    metric = "pass_yards" if f.metric == "pass" else f.metric
    direction = "ASC" if f.metric in ("yards", "pass", "rush") else "DESC"
    return paginate(
        db,
        f,
        f"""
        WITH eligible AS (SELECT * FROM games g WHERE {PERIOD}),
        plays AS (
          SELECT game_id, defteam team, count(*) snaps,
                 -round(sum(epa)::numeric, 6) points,
                 count(*) FILTER (WHERE epa <= 0) stops
          FROM play_by_play JOIN eligible USING(game_id)
          WHERE play_type IN ('pass','run') AND qb_spike=0 AND qb_kneel=0
            AND epa BETWEEN '-1e308'::float8 AND '1e308'::float8
          GROUP BY game_id, defteam
        ), weekly AS (
          SELECT d.team, d.def_sacks, d.def_interceptions,
                 o.passing_yards + o.sack_yards_lost net, o.rushing_yards rush,
                 p.snaps, p.points, p.stops
          FROM eligible g JOIN team_weekly_stats d USING(game_id)
          LEFT JOIN team_weekly_stats o ON o.game_id=g.game_id AND o.team<>d.team
          LEFT JOIN plays p ON p.game_id=g.game_id AND p.team=d.team
        ), totals AS (
          SELECT team, count(*) games, coalesce(sum(snaps),0) snaps,
            CASE WHEN count(net+rush)=count(*) THEN avg(net+rush) END yards,
            CASE WHEN count(net)=count(*) THEN avg(net) END pass_yards,
            CASE WHEN count(rush)=count(*) THEN avg(rush) END rush,
            CASE WHEN count(def_sacks)=count(*) THEN avg(def_sacks) END sacks,
            CASE WHEN count(def_interceptions)=count(*) THEN avg(def_interceptions) END picks,
            CASE WHEN count(snaps)=count(*) THEN sum(points)/sum(snaps) END epa,
            CASE WHEN count(snaps)=count(*) THEN 100.0*sum(stops)/sum(snaps) END success
          FROM weekly GROUP BY team
        ), ranked AS (
          SELECT totals.*, name, CASE WHEN {metric} IS NOT NULL THEN
            rank() OVER (ORDER BY {metric} {direction} NULLS LAST) END rank
          FROM totals JOIN teams USING(team)
        )
        SELECT * FROM ranked s WHERE {CLUB}""",
        "rank NULLS LAST, team",
    )


@app.get(
    "/api/projections",
    tags=["Projections"],
    responses={409: {"description": "Incomplete schedule"}},
)
def projections(f: Annotated[ForecastFilter, Query()], db: DB) -> Page[Projection]:
    """Regular-season Average, Matchup and Trend totals through the selected week."""
    check_player(db, f.player_id)
    return forecast(db, params(f))
