# Gridiron Analytics

[Open the 2024-2026 NFL dashboard](https://jakobe6625.github.io/gridiron-analytics/)

Compare weekly offensive production, rank teams and search player leaders across the regular season and playoffs. The published app uses season snapshots of [nflverse](https://github.com/nflverse/nflverse-data) data and runs entirely in the browser.

[Set up optional local PostgreSQL](#local-postgresql-17)

## Local development

Use Node 22. From the repository root run

~~~powershell
cd frontend
npm ci
npm run dev
~~~

## Refresh a snapshot

With Python 3.13, from the repository root run

~~~powershell
python -m venv .venv
.\.venv\Scripts\python -m pip install -r requirements.txt
.\.venv\Scripts\python ingest.py 2026
.\.venv\Scripts\python export_season.py 2026
.\.venv\Scripts\python -m pytest -q
~~~

The importer saves weekly and play-level Parquet files locally. Only aggregate data goes into frontend/seasons/<year>.json. The optional FastAPI import summary is available at /api/seasons/2026 with uvicorn api:app. The dashboard runs independently of that service and PostgreSQL.

## Publish

Run npm --prefix frontend run build after installing the frontend dependencies. Copy all files from frontend/dist (including 404.html, favicon and font licenses) to the repository root, replacing the previous build. Commit the source and built files to main. GitHub Pages serves the root of main.

## Automatic refresh

The Refresh NFL data workflow runs at 05:23, 11:23, 17:23 and 23:23 UTC, or manually from Actions. It checks 2026 only and commits changed summaries when game coverage matches and previous games are retained. The browser loads the latest 2026 summary from main on page load, falling back to the bundled data on failure. The 2024 and 2025 seasons are archived. To add a future year, update the workflow and frontend season list and rebuild.

Team logos load from the ESPN image CDN with an abbreviation fallback. Inter and Barlow Condensed are served locally under the included font licenses.

## Trends and NFL news

Trend combines each player's last three recorded games with the season average at equal weight, then applies the matchup factors. Use node --test frontend/projection.test.mjs to run the model checks.

The NFL headlines workflow checks ESPN every 15 minutes and commits changed headline metadata only. The News tab checks that snapshot on open, every five minutes and on manual refresh. Story times are local to the visitor. The last bundled snapshot is available if the feed cannot load.

## Projection accuracy

From the root run python accuracy.py 2026 and then node accuracy.mjs 2026 after ingest. Use node --test accuracy.test.mjs frontend/projection.test.mjs to verify the results. Historical years require their corresponding local player and team Parquet files.

The tracker compares single-game yards and TDs for regular-season appearances after three prior recorded games. The current game never enters training. Each game uses the same compare function as the projections page. Historical tests use today's corrected source data and earlier weeks only. The upcoming week is frozen in the locks field of frontend/public/accuracy/2026.json after all earlier weeks are complete and before its first scheduled calendar date in UTC. Keep that file when refreshing to preserve pregame forecasts. Missing appearances and mismatched team or opponent records are excluded. Lower mean absolute error is better. The tracker is not a test of projected full-season totals.

## Local PostgreSQL 17

The database is optional. The published site, news, accuracy tracker, scheduled JSON refresh and FastAPI summary work without a database connection. No paid hosting is needed. The database holds a local copy of the games in your imports. The public refresh job does not connect to your computer.

### First run

Use Python 3.13 and Docker Compose v2 with Linux containers. Run these commands in PowerShell at the repository root. Skip environment creation if you have already installed the Python requirements.

~~~powershell
python -m venv .venv
.\.venv\Scripts\python -m pip install -r requirements.txt
~~~

For a new local database, create a private .env file from the template with a randomly generated password. This command refuses to overwrite an existing file.

~~~powershell
.\.venv\Scripts\python -c "from pathlib import Path; import secrets; template=Path('.env.example').read_text(); Path('.env').open('x').write(template.replace('POSTGRES_PASSWORD=', 'POSTGRES_PASSWORD='+secrets.token_hex(32)))"
docker compose up -d --wait db
.\.venv\Scripts\python database.py
.\.venv\Scripts\python ingest.py 2026 --postgres
~~~

Compose keeps the original gridiron volume, listens only on 127.0.0.1 and checks readiness with pg_isready. If another PostgreSQL service uses 5432, change POSTGRES_PORT in .env to an unused port such as 55487 before startup. Stop with docker compose stop db. Restart with docker compose up -d --wait db. Keep the volume for persistent data. Changing POSTGRES_PASSWORD in .env does not change the credentials of a previously initialized volume.

An existing local PostgreSQL 17 instance works too. Skip Compose, select a dedicated database, and set POSTGRES_HOST, POSTGRES_PORT, POSTGRES_DB, POSTGRES_USER and POSTGRES_PASSWORD in the shell or .env. The role needs permission to connect, create tables in the target schema and use temporary tables. Process variables override .env. Only .env.example belongs in source control. Keep .env outside frontend and all public asset folders.

### Imports and migrations

~~~powershell
# Use already downloaded data without contacting nflverse
.\.venv\Scripts\python ingest.py 2026 --postgres --from-cache
# Backfill another season, including the playoffs
.\.venv\Scripts\python ingest.py 2025 --postgres
# Run the original file-only import
.\.venv\Scripts\python ingest.py 2026
~~~

The cache path reads data/<season>/{players,teams,plays}.parquet. A fresh --postgres run downloads all three feeds and validates their identities and coverage. Database errors leave existing cached files unchanged. The database commit and file replacements are separate operations. Rerun after a filesystem failure. A file-only import never connects to PostgreSQL.

The migration runner applies numbered SQL files in order under a transaction lock and records their names and SHA-256 checksums in schema_migrations. The database import runs migrations automatically. To extend the schema, append a file such as migrations/003_new_metric.sql and rerun python database.py. Applied files must remain unchanged. Missing, modified or reordered versions stop the migration. A failed migration batch rolls back. Use a new forward migration for corrections.

### Data model

| Table | Primary key | Purpose |
| --- | --- | --- |
| teams | team | nflverse abbreviation and club name. Unknown historical codes use the code as a label. |
| players | player_id | Stable source identifier with the latest recorded name, position and game date. |
| games | game_id | Season, regular season or postseason, week, date, two teams and score. Derived from play data for played games. |
| team_weekly_stats | game_id, team | One row per participating team and game. |
| player_weekly_stats | game_id, player_id | Team and position at game time, preserving trades across weeks. |
| play_by_play | game_id, play_id | Game events, possession, down, yardage, EPA, WPA and passer, rusher and receiver identifiers. Administrative events may lack teams or players. |

Weekly tables join games for season and week. Foreign keys connect games to teams, players to their weekly records, and player and play rows to the teams in that game. Indexes cover season/week, team and player history, game rosters, offensive and defensive queries, and non-null play participants. The relational columns cover common analysis fields. Full source columns remain in Parquet.

Each season load is one transaction. COPY streams into temporary tables, then keyed upserts insert new records and update changed values. Identical rows are skipped. Older imports cannot replace newer player metadata. A transaction lock serializes overlapping imports. Duplicate keys within a feed or conflicting game identities fail validation. The importer does not delete records absent from a later feed. Review explicit source removals separately.

To inspect the database, run docker compose exec db psql -U gridiron -d gridiron with the default settings and try this query.

~~~sql
SELECT g.season, p.display_name, SUM(s.passing_yards) AS passing_yards
FROM player_weekly_stats s
JOIN games g USING (game_id)
JOIN players p USING (player_id)
WHERE g.season = 2026 AND g.season_type = 'REG'
GROUP BY g.season, p.player_id, p.display_name
ORDER BY passing_yards DESC NULLS LAST
LIMIT 10;
~~~

### Database integration tests

Use the isolated local database above or a dedicated test database. The test role also needs CREATE on that database. Each integration test creates a randomly named schema inside a transaction and rolls it back. No live downloads are required for test fixtures. The normal pytest run skips database tests unless explicitly enabled.

~~~powershell
$env:RUN_POSTGRES_TESTS = '1'
.\.venv\Scripts\python -m pytest -q
Remove-Item Env:RUN_POSTGRES_TESTS
~~~

The PostgreSQL integration workflow starts a disposable Compose database on GitHub-hosted runners for database changes. It generates a temporary password per run without using repository secrets.
## Local FastAPI backend

The API is local and read-only. GitHub Pages still reads its JSON snapshots directly. No API server or database credentials are deployed to the frontend. The database routes use a read-only transaction per request. The original /api/seasons/{season} file summary also works without PostgreSQL.

Complete the [PostgreSQL setup](#local-postgresql-17) first. Existing installations need migration 003 and a one-time reimport of each stored season to populate sack yardage, kneels and spikes. The following PowerShell commands use cached Parquet files. For a season without cached data, omit --from-cache to download it.

~~~powershell
.\.venv\Scripts\python database.py
foreach ($year in 2024,2025,2026) {
    .\.venv\Scripts\python ingest.py $year --postgres --from-cache
}
.\.venv\Scripts\python -m uvicorn api:app --host 127.0.0.1 --port 8000
~~~

Open [Swagger UI](http://127.0.0.1:8000/docs), select a route and choose **Try it out**. The [OpenAPI schema](http://127.0.0.1:8000/openapi.json) includes response models and query constraints. Keep this unauthenticated development service on loopback.

### Example requests

Run from another terminal. Search first to find the nflverse player ID.

~~~powershell
$api = 'http://127.0.0.1:8000/api'
Invoke-RestMethod "$api/players?q=burrow&season=2026&team=CIN"
Invoke-RestMethod "$api/players/00-0036442/stats?season=2026&phase=REG&category=passing"
Invoke-RestMethod "$api/weekly?season=2026&week=15&category=passing&player_id=00-0036442"
Invoke-RestMethod "$api/games?season=2025&phase=POST&week=22"
Invoke-RestMethod "$api/teams/rankings?season=2026&metric=rush&page=1&page_size=10"
Invoke-RestMethod "$api/teams/efficiency?season=2026&team=BUF&metric=epa"
Invoke-RestMethod "$api/projections?season=2026&week=15&player_id=00-0036442&category=passing"
Invoke-RestMethod "$api/seasons/2026"
~~~

- Collections return page, page_size, total and items. Pages start at 1, default to 25 records and allow up to 100. Empty or out-of-range pages return an empty items list. Player search accepts a literal case-insensitive name or ID fragment.
- Season refers to the NFL year and is optional only for player search. Week selects one week (1-22), except for projections where it means through that regular-season week (1-18). Team accepts a two- or three-letter nflverse code such as LA, WAS or CIN. Games match either side. Player stats and logs use the team at game time.
- Category is passing (default), rushing or receiving. Player totals and weekly logs include recorded zeroes. Phase is REG or POST. Omitting phase includes both for player search, stats, weekly logs and games.
- Both team routes default to REG and compute league rank before filtering to a team. Metrics are yards (rankings default), pass, rush, epa (efficiency default) and success. Yardage is per game, with sack losses included in net passing. EPA is per eligible play. Success is the percentage of eligible plays with positive EPA. Run and pass plays with finite EPA count, excluding spikes and kneels.
- Projections use PostgreSQL regular-season stats through the cutoff and the most recently recorded team. Later game results never enter the averages. Future opponents come from later game pairings in PostgreSQL and the remaining fixtures in frontend/seasons/{year}.json. The local snapshot must cover outstanding games. The 17-game models return actual, average, matchup and trend for yards and touchdowns, ordered by average-based yardage. Completed seasons return final totals. Refresh the local data and schedule with ingest.py and export_season.py when needed.
- Invalid filters return 422. Missing player records or unimported projection periods return 404. Incomplete schedules or missing efficiency backfills return 409. Database connectivity or schema failures return 503. Check the JSON detail field for the reason.

Run python -m pytest -q for offline tests. Set RUN_POSTGRES_TESTS=1 as described above to exercise the database endpoints in isolated schemas. Keep the JavaScript projection tests passing when changing model logic.
