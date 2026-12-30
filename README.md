# Gridiron Analytics

[Open the 2024-2026 NFL dashboard](https://jakobe6625.github.io/gridiron-analytics/)

Compare weekly offensive production, rank teams and search player leaders across the regular season and playoffs. The published app uses season snapshots of [nflverse](https://github.com/nflverse/nflverse-data) data and runs entirely in the browser.

[Set up optional local PostgreSQL](#local-postgresql-17)

## Player profiles

Open **Profiles** to search by name, last recorded team abbreviation or nflverse player ID. Select a name in **Players** to open that season and category. Choose regular season or playoffs, then a year to change the weekly log. The three model cards use the live /api/projections endpoint for regular-season passing, rushing and receiving in 2024–2026. The default cutoff is the latest available week for 2026 and typically Week 9 for completed seasons. Change the cutoff to replay earlier forecasts.

Profiles sum nflverse weekly stat lines from 1999 onward. A career that started earlier has partial coverage. GP counts recorded games, including zeroes in the selected category. Weekly data can differ from official totals. For example, Tom Brady’s nflverse passing yards sum to 89,216 versus 89,214 on [NFL.com](https://www.nfl.com/players/tom-brady/stats/career). The profile retains the weekly values.

Run python profiles.py --archive to rebuild the directory and historical logs from cached player Parquet files or nflreadpy. Keep profiles/ at the Pages root. The browser loads only the selected history shard. The regular refresh runs python profiles.py to update just profiles/current.json after ingestion. It reads from main with the Pages copy as a fallback. Run node --test frontend/profile.test.mjs to verify totals and identity handling.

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

## Continuous integration and local tests

[Gridiron CI](https://github.com/Jakobe6625/gridiron-analytics/actions/workflows/ci.yml) checks every branch push and pull request. The two jobs run in parallel. Python covers ingestion, migrations, rollback, FastAPI and projections. Node checks forecasts, accuracy, profiles and the saved datasets, then builds React and verifies the Pages files.

Use Python 3.13, Node 22.12 or later in the 22 series, and Docker Compose v2 with Linux containers. From the repository root, create a virtual environment and install dependencies. Skip the first command if the environment already exists.

~~~powershell
python -m venv .venv
.\.venv\Scripts\Activate.ps1
python -m pip install -r requirements.txt
npm --prefix frontend ci
~~~

On macOS or Linux, activate with `source .venv/bin/activate`. Run the same checks as CI from the root.

~~~sh
python check_postgres.py
node --test
npm --prefix frontend run build:pages
~~~

The Python runner starts a separate PostgreSQL 17 Compose project on loopback port 55487, creates fresh credentials, runs the full pytest suite and removes only its own project and volume. Set TEST_POSTGRES_PORT to an unused port if necessary. The runner ignores the hosted connection URL and local .env file. For a quick check without Docker, run `python -m pytest -q` with RUN_POSTGRES_TESTS unset. The database tests will be skipped. See the native PostgreSQL option below for full coverage without Docker.

Dependency installation and the first image pull require network access. The tests use synthetic nflverse frames, local FastAPI TestClient requests and committed JSON. No live downloads, imports, hosting credentials or running API are needed. A failed import must leave the previous snapshot intact. The two language suites also share expected forecasts for a four-game sample.

## Publish

GitHub Pages uses GitHub Actions as its publishing source. For a push to main or a manual run on main, the deployment job waits for both checks and publishes the exact tested frontend/dist artifact. Pull requests and other branches cannot run that job. A failed check leaves the previous site in place. Commit source changes, including any new static inputs, without copying generated bundles to the repository root. The build:pages command includes the profile archives, accuracy files, fallback page and icons.

This gate covers the Pages build. The existing scheduled data and news feeds and the Render service have independent update paths. The CI workflow does not call or redeploy the API.

## Automatic refresh

The Refresh NFL data workflow runs at 05:23, 11:23, 17:23 and 23:23 UTC, or manually from Actions. It checks 2026 only and commits changed summaries when game coverage matches and previous games are retained. Each refresh also syncs Neon. The dashboard shows bundled data immediately and requests the selected season from Render. If that request fails, it checks main for the latest 2026 summary or retains the bundled archive. The 2024 and 2025 seasons are archived. To add a future year, update the workflow and frontend season list and rebuild.

Team logos load from the ESPN image CDN with an abbreviation fallback. Inter and Barlow Condensed are served locally under the included font licenses.

## Trends and NFL news

Trend combines each player's last three recorded games with the season average at equal weight, then applies the matchup factors. Use node --test frontend/projection.test.mjs to run the model checks.

The NFL headlines workflow checks ESPN every 15 minutes and commits changed headline metadata only. The News tab checks that snapshot on open, every five minutes and on manual refresh. Story times are local to the visitor. The last bundled snapshot is available if the feed cannot load.

## Projection accuracy

Open **Accuracy** and select a season, forecast horizon, category and stat. Each model cell below shows **MAE / RMSE** in yards or touchdowns. MAE is the mean absolute miss. RMSE is the square root of the mean squared miss and gives extra weight to large errors. Lower wins on the same sample. Winner labels use unrounded scores, so small differences can disappear in the printed values. The figures are descriptive and do not establish statistical significance.

**Single game.** N counts player-game-category records. From Week 4 onward, forecast one appearance using previous weeks only. Keep recorded zeroes, skip missing appearances and mismatched teams or opponents. Frozen pregame picks take precedence over reconstructed picks. The pending 800 Week 16 picks do not contribute to scores.

**Full season.** N counts players in a category once per season. Before Week 10, use Weeks 1–9 to predict the final regular-season total, including yards or TDs already earned. This tests a midseason forecast, not a preseason forecast. Include players on bye, players who change teams and players who never appear again. Forecasts use the last known team and the original models' rounded season totals. Score only after all 272 games. The incomplete 2026 season has no final score.

Both horizons require three prior recorded games and nonzero prior yardage or TDs in the category. The models share the same eligible observations. Forecast inputs use prior box scores and defensive rates plus opponent pairings. Future outcomes are excluded. Historical replays use the available corrected records and schedule, which may differ from what was published at the time. These are not archived live predictions. Player categories can overlap. Avoid pooling yard and TD errors or treating an appearance as an independent player.

**Findings at the Week 15, 2026 snapshot.** The 18,388 game observations and 1,279 season observations show no consistent winner across all tasks. Trend had the lowest single-game passing-yard MAE and RMSE in all three seasons. In 2025 its MAE lead over Matchup was only 0.04 yards. Matchup led full-season receiving-yard MAE in both completed seasons. For 2025 season passing yards, Average minimized MAE while Trend minimized RMSE. The small passing samples (54 and 47 players for season totals) warrant caution.

### Reproduction

From the project root, after importing all three seasons, run the following. The Python step checks schedule boundaries and needs access to nflverse. Keep the existing frontend/public/accuracy JSON files so recorded pregame locks are preserved. The scheduled 2026 workflow runs only the first two steps and tests for the current season. README tables record the snapshot above.

~~~powershell
python accuracy.py 2024 2025 2026
node accuracy.mjs 2024 2025 2026
node --test accuracy.test.mjs frontend/projection.test.mjs
node report.mjs
~~~

### Single-game forecasts

| Season | Category | Stat | N | Average | Matchup | Trend | Best MAE | Best RMSE |
|---|---|---|---:|---:|---:|---:|---|---|
| 2024 | passing | yards | 561 | 55.94 / 79.42 | 56.50 / 79.60 | 55.43 / 78.15 | Trend | Trend |
| 2024 | passing | tds | 561 | 0.7679 / 1.0844 | 0.7850 / 1.1008 | 0.7794 / 1.1005 | Average | Average |
| 2024 | rushing | yards | 2388 | 13.29 / 21.61 | 13.25 / 21.51 | 13.20 / 21.47 | Trend | Trend |
| 2024 | rushing | tds | 2388 | 0.2158 / 0.4185 | 0.2158 / 0.4201 | 0.2136 / 0.4217 | Trend | Average |
| 2024 | receiving | yards | 3687 | 17.43 / 25.16 | 17.41 / 25.14 | 17.64 / 25.45 | Matchup | Matchup |
| 2024 | receiving | tds | 3687 | 0.2469 / 0.4273 | 0.2467 / 0.4288 | 0.2489 / 0.4372 | Matchup | Average |
| 2025 | passing | yards | 492 | 60.36 / 82.73 | 59.11 / 81.80 | 59.07 / 80.96 | Trend | Trend |
| 2025 | passing | tds | 492 | 0.8937 / 1.1545 | 0.8851 / 1.1500 | 0.9027 / 1.1725 | Matchup | Matchup |
| 2025 | rushing | yards | 2493 | 12.31 / 21.74 | 12.36 / 21.72 | 12.50 / 21.98 | Average | Matchup |
| 2025 | rushing | tds | 2493 | 0.2237 / 0.4411 | 0.2229 / 0.4414 | 0.2274 / 0.4521 | Matchup | Average |
| 2025 | receiving | yards | 3702 | 17.26 / 24.75 | 17.23 / 24.76 | 17.36 / 24.97 | Matchup | Average |
| 2025 | receiving | tds | 3702 | 0.2564 / 0.4351 | 0.2563 / 0.4363 | 0.2547 / 0.4420 | Trend | Average |
| 2026 | passing | yards | 375 | 60.84 / 80.13 | 61.26 / 80.97 | 60.28 / 79.89 | Trend | Trend |
| 2026 | passing | tds | 375 | 0.8735 / 1.1413 | 0.8601 / 1.1421 | 0.8640 / 1.1430 | Matchup | Average |
| 2026 | rushing | yards | 1818 | 12.54 / 21.25 | 12.45 / 21.13 | 12.51 / 21.14 | Matchup | Matchup |
| 2026 | rushing | tds | 1818 | 0.2232 / 0.4418 | 0.2232 / 0.4418 | 0.2251 / 0.4472 | Average | Average |
| 2026 | receiving | yards | 2872 | 17.87 / 25.85 | 17.88 / 25.84 | 18.24 / 26.36 | Average | Matchup |
| 2026 | receiving | tds | 2872 | 0.2564 / 0.4341 | 0.2551 / 0.4338 | 0.2557 / 0.4408 | Matchup | Matchup |

### Final season totals projected before Week 10

| Season | Category | Stat | N | Average | Matchup | Trend | Best MAE | Best RMSE |
|---|---|---|---:|---:|---:|---:|---|---|
| 2024 | passing | yards | 54 | 534.31 / 746.36 | 530.72 / 744.05 | 511.52 / 722.01 | Trend | Trend |
| 2024 | passing | tds | 54 | 3.5926 / 5.2175 | 3.6481 / 5.2898 | 3.4259 / 5.0607 | Trend | Trend |
| 2024 | rushing | yards | 228 | 70.79 / 117.43 | 69.85 / 115.53 | 73.88 / 116.98 | Matchup | Matchup |
| 2024 | rushing | tds | 228 | 0.9561 / 1.7967 | 0.9386 / 1.7770 | 0.9518 / 1.9229 | Matchup | Matchup |
| 2024 | receiving | yards | 364 | 96.32 / 141.92 | 96.11 / 141.54 | 101.53 / 148.50 | Matchup | Matchup |
| 2024 | receiving | tds | 364 | 1.0549 / 1.6690 | 1.0385 / 1.6458 | 1.1841 / 1.8450 | Matchup | Matchup |
| 2025 | passing | yards | 47 | 670.96 / 901.57 | 672.15 / 904.07 | 675.53 / 900.34 | Average | Trend |
| 2025 | passing | tds | 47 | 5.5532 / 6.9021 | 5.6596 / 7.0771 | 5.7872 / 7.4148 | Average | Average |
| 2025 | rushing | yards | 230 | 74.33 / 117.75 | 73.99 / 117.11 | 73.82 / 117.67 | Trend | Matchup |
| 2025 | rushing | tds | 230 | 0.9391 / 1.6524 | 0.9304 / 1.6498 | 0.9217 / 1.6863 | Trend | Matchup |
| 2025 | receiving | yards | 356 | 102.83 / 149.59 | 102.62 / 149.59 | 107.99 / 156.90 | Matchup | Average |
| 2025 | receiving | tds | 356 | 1.2556 / 1.9681 | 1.2163 / 1.9146 | 1.2725 / 1.9937 | Matchup | Matchup |

## Hosting evaluation

The [dashboard](https://jakobe6625.github.io/gridiron-analytics/) is served by GitHub Pages and reads season snapshots from [FastAPI on Render](https://gridiron-analytics-api.onrender.com/docs) backed by Neon. A local PostgreSQL 17 database with three seasons occupied about 100 MB including indexes. Provider measurements and future growth may differ. Check the linked plans before signup.

- [Render Free web service](https://render.com/docs/free) plus [Neon Free PostgreSQL](https://neon.com/pricing) is the active deployment. Render supports [FastAPI](https://render.com/docs/deploy-fastapi) and sleeps after 15 idle minutes. Allow roughly a minute for a cold start. Neon lists 1 GB storage, 100 CU-hours and 5 GB network transfer per project per month. Monitor both compute and egress. Render's own free Postgres database expires after 30 days.
- [Supabase Free](https://supabase.com/pricing) offers a 500 MB database with inactivity pausing. [Vercel FastAPI](https://vercel.com/docs/frameworks/backend/fastapi) is another backend candidate, subject to [Hobby plan terms](https://vercel.com/docs/plans/hobby) and testing of the Python deployment bundle.

Before enabling a public API, provision a database and web service in nearby regions. Configure TLS, a restricted API read role, separate import credentials, and server-side secrets. Run migrations and backfill, then arrange recurring database imports separately from the existing static refresh. The current file-based summary and future schedule inputs also need a refresh plan. Limit browser origins to the Pages site, add request limits and verify cold starts and model parity. Keep JSON as a fallback during rollout. No hosted resources are provisioned by these instructions.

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

For native PostgreSQL 17, create a dedicated empty local database and a role with CREATE access, then set POSTGRES_HOST to 127.0.0.1 and set POSTGRES_PORT, POSTGRES_DB, POSTGRES_USER and POSTGRES_PASSWORD in your shell. Use test credentials only. Each integration test creates a random schema inside a transaction and rolls it back. The tests ignore .env and GRIDIRON_DATABASE_URL.

~~~powershell
$env:RUN_POSTGRES_TESTS = '1'
try { python -m pytest -q } finally { Remove-Item Env:RUN_POSTGRES_TESTS }
~~~

## Local FastAPI backend

The API is read-only. Local development can use the bundled snapshots. No API server or database credentials are deployed to the frontend. The database routes use a read-only transaction per request. The original /api/seasons/{season} file summary also works without PostgreSQL.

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

## Hosted dashboard feed

The Render Blueprint in render.yaml uses a free Ohio web service and /healthz for probes. Supply GRIDIRON_DATABASE_URL only in the server environment with a Neon read-only login. TLS certificate and host verification are enforced. Never expose a database URL as a Vite variable. The API returns the latest transactionally committed season from /api/dashboard/{year}. CORS allows the existing GitHub Pages origin.

For automated updates, configure NEON_IMPORT_URL as a GitHub Actions repository secret using a separate migration-capable direct connection. The scheduled refresh writes 2026 to PostgreSQL after static publication. The manual seed option also imports 2024 and 2025. With no secret, the static job still works. Run python sync_hosted.py 2024 2025 2026 locally with GRIDIRON_DATABASE_URL set to the importer connection and cached Parquet files to seed manually.

Production builds use the public HTTPS origin in frontend/.env.production. Verify /healthz and /api/dashboard/2026 before changing it. The footer shows “Live API · PostgreSQL” when the selected season loads from Render. The app shows bundled data while the API responds and falls back to the current-season JSON feed if unavailable. News and accuracy continue to use their existing feeds. Build with npm --prefix frontend run build -- --mode offline to use JSON only, with VITE_API_ORIGIN unset in the shell.


## Defensive analytics

Use **Defense** on Overview, Teams or Players for the 2024–2026 dashboard seasons.
Select a season and regular season or playoffs, then a week and club. The chart
keeps the full phase visible, marks a selected week and pins a filtered club.
Manually selected comparison teams carry across units. Team ranks are league-wide
before club filtering. For players, team, position and week filter records before
summing, so trades and changing position labels do not transfer credits. Search
preserves rank. Exact ties share rank and skip subsequent places. Displayed decimals
are rounded after sorting. A bye has no row.

| Team metric | Calculation | Better |
| --- | --- | --- |
| Defensive EPA/play | Negative of the opponent's summed expected points added divided by eligible plays | Higher |
| Defensive success (Stop %) | Percentage of opponent plays with EPA at or below zero | Higher |
| Pass, rush, total yards allowed per game | Opponent passing yards plus signed sack losses, rushing yards, or both, divided by games | Lower |
| Sacks and interceptions per game | Credited team total divided by games | Higher |

EPA and success use finite-EPA runs and passes, excluding kneels and spikes.
Rates weight each eligible play equally. Zero EPA counts as a defensive success.
This is an EPA-based stop measure, independent of down-and-distance conventions.
The dashboard reverses the existing opponent game lines and uses their eligible
play counts. The API groups the same plays by `defteam`. Both use game EPA sums
rounded to six decimals.

### Data audit and limitations

- Existing nflverse team and player weekly files and play-by-play suffice. The
  PostgreSQL weekly tables already store sacks and interceptions, and the play
  table has the defending team, EPA, play type, kneel and spike flags. The existing
  offensive API and projection models are unchanged. No new provider or migration.
- `GET /api/teams/defense?season=2025&phase=REG&week=4&metric=epa&team=BUF`
  supports `yards`, `pass`, `rush`, `epa` (default), `success`, `sacks` and
  `picks`, plus existing pagination. Unavailable rates and their ranks are null.
  The Pages app still works from snapshots without a backend.
- The individual table uses a separate, on-demand export because the relational
  tables omit six of its eight counts. Solo tackles, sacks (including halves),
  interceptions, passes defended and forced fumbles also appear in the existing
  career archive starting in 1999. Tackles for loss, QB hits and tackle assists
  are shown for verified 2024–2026 seasons only. Older files show incomplete
  coverage, including effectively absent tackles for loss in 2003–2011 and QB
  hits in 2003–2005. No estimates are added to career totals.
- Credits are nflverse counts, not snap-based grades. More credits do not by
  themselves establish player quality. Solo and assist counts stay separate.
  GP counts weekly player records, not roster appearances. Any position with a
  positive selected credit can rank, including players with special teams work.
  Positions are weekly source labels. Missing positions display a dash.
  There are no inferred pressures or coverage assignments.
- Current-season exports follow the existing refresh schedule. The client checks
  the current published feed and falls back to the bundled file. Coverage
  mismatches suppress rankings, and unmatched profile logs suppress extra fields.

### Rebuild and verify

After ingestion and season export, run `python defense.py 2024 2025 2026`
(or just `python defense.py 2026` for a refresh). This checks every team-week
against the dashboard and reconciles all eight player totals with team credits.
Files live under `frontend/public/defense/`. Each phase maps player IDs to names
and logs ordered by week. Log columns are week, team, position and the eight
fields listed in `defense.py`. Reject incomplete credits instead of filling gaps.

Run `node --test`, `npm --prefix frontend run build:pages` and
`python check_postgres.py` from the repository root. The isolated database
tests cover rank direction, zero EPA, kneels, team filtering and absent plays.
The export and leaderboard tests use local fixtures and checked-in data.


## Live rankings and player forecasts

Open **Players → Regular season → Projections** and switch between **Offense**
and **Defense**. The current season defaults to the latest available results.
Completed seasons default to a replay through Week 9. Change the cutoff to
recompute estimates through another published week. Replays are retrospective
calculations, not saved pregame forecasts. Playoff games are excluded.

- The overview and team tables request `/api/teams/defense` for the selected
  season, phase, metric and optional week. The app checks the returned teams,
  game counts, eligible plays and seven metrics against nflverse. A status line
  distinguishes live PostgreSQL rankings from local results during cold starts,
  outages or partial refreshes. The weekly chart uses game-level snapshots.
- Offensive forecasts retain the original yards and TD models. Historical
  leaderboard requests page through `/api/projections` using the cutoff.
- Defensive projections use the eight verified weekly credits in the browser.
  Average adds the player's per-game pace for each remaining fixture. Matchup
  compares the selected credit allowed per game by each upcoming opponent
  against the league rate. The adjustment is half the relative difference,
  capped at ±25%. Trend applies that adjustment to an equal blend of season
  pace and the last three recorded games. Only opponent identities from later
  games are used. Totals use full precision and display two decimals.
- Players with positive selected defensive credits use their last recorded team
  and position at the cutoff. Traded players retain their prior totals.
  The model assumes full participation, ignores injuries and does not account
  for role changes. Open **Accuracy → Defense → All seasons** for
  per-stat MAE and RMSE rankings. Choose a stat for model comparisons,
  signed bias, week and player/team filters and individual forecasts.
- The separate **Verify public Render routes** workflow compares the published
  OpenAPI paths to FastAPI GET routes after backend changes on main. If it
  fails, compare the live Render commit against main and check deployment
  events before redeploying. This check is independent of Pages publication.

### Defensive backtests

[See the model scores and samples by season](defense-results.md).
Through Week 15 of 2026, Matchup had the lowest MAE and RMSE for six
of eight single-game stats. Average led solo tackles. For forced fumbles,
Trend minimized MAE and Average minimized RMSE. The Week 9 season-total
replay covers 2024 and 2025 only. Matchup led five categories and Average
led solo tackles, tackles for loss and assists. Some leads are tiny.
Matchup beat Average by only 0.000025 MAE on weekly assists.

Run `node defense-report.mjs` or `node defense-report.mjs --csv` from
the repository root with Node 22. The report and dashboard share the
same replay and scoring code. Both use regular-season weekly credits and
team schedules. The command uses only local snapshots. The dashboard runs
the replay on demand in a worker and can use refreshed weekly data.

### Weekly matchup center

Choose **Matchups** or open the site with `#matchups`. The default is
the first unscored week or the latest completed round. Choose another
season, week or game to review the schedule, kickoff in Eastern time,
venue, records and prior meetings since 2024. Times can change, especially
in Week 18. Finals require both teams' player logs. The site does not
provide live scores.

- Team comparisons use earlier regular-season weeks only. Net passing
  includes sack losses. EPA and positive-play rate are weighted by eligible
  plays. Defense shows opponent production allowed, so lower is better.
  Rank gaps describe strengths and weaknesses without predicting the score.
- Upcoming regular-season games reuse Average, Matchup and Trend with the
  selected opponent. Estimates use the latest available stats and assume
  players participate for their last recorded team. Season leaders are
  not a confirmed lineup. Select yards, touchdowns or any of eight defensive
  stats. Completed games show actual offensive yardage leaders and ties.
- Stadium, roof and recorded temperature and wind come from nflverse where
  available. Average, Matchup and Trend remain unchanged. A historical observation
  cannot substitute for the forecast available at prediction time.

After local ingestion, `python weekly.py 2024 2025 2026` combines nflverse
schedules with local player logs. The NFL refresh workflow regenerates
2026 alongside the other exports. The browser checks the latest published
2026 schedule and falls back to the bundled archive. For offline regression
tests, run `python -m pytest test_weekly.py` and
`node --test frontend/weekly.test.mjs`.

### Weather in Matchups and Profiles

Open Matchups and choose a scheduled game. The forecast shows temperature,
wind, gusts, precipitation probability and the forecast condition near
kickoff. Open a player name to compare recorded performances by weather.
The three original projection models and their accuracy tracker receive no
weather inputs. The separate [V4 Wind experiment](research/wind-trial.md)
shows single-game quarterback passing yards for 2026 regular-season games.
Open the V4 scorecard below player projections for prospective comparisons.

#### Forecast feed

- Run `python kickoff_weather.py` with Python 3.13 and the project requirements.
  The independent Refresh kickoff forecasts action runs every three hours on
  main. It only publishes `frontend/public/kickoff.json`. The browser loads
  that snapshot and checks the latest main copy every 15 minutes.
- [Open-Meteo](https://open-meteo.com/en/docs) provides the weather data
  under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/).
  Values are selected by hour, converted to US units and rounded for display.
  The [free API](https://open-meteo.com/en/pricing) requires no key for
  noncommercial use. Review licensing before commercial deployment.
- The venue dictionary uses approximate field coordinates and roof type.
  Match by venue name to accommodate neutral sites. Update `venues.json`
  for new stadiums or name changes. Outdoor conditions for a retractable roof
  with no status are labeled separately. Covered games skip the request.
- The schedule uses Eastern time. Convert to UTC with daylight-saving rules,
  then use the nearest forecast hour for temperature, wind and weather code.
  Gusts and precipitation probability use the hour containing kickoff.
  Scheduled games within 14 days qualify. The game key includes both teams,
  date, time and venue. A change invalidates the old forecast. Suppress
  forecasts over 12 hours old and at kickoff. Preserve matching cached
  records during partial outages. A total outage fails the action without
  overwriting the cache. Weather watch thresholds are descriptive UI rules.

#### League weather study

In Matchups, choose **League study** below player projections to compare
12 statistics across wind, cold, heat, rain and snow. Read the
[findings, coverage audit and reproduction instructions](research/README.md).
Choose **Forecast accuracy** to audit pregame forecasts or **Sensitivity**
to compare each player with their own same-season performance. See
[forecast grading, player matching and limitations](research/weather-review.md).
The pregame archive is separate from observed conditions and projections.

#### Historical splits

- Run `python weather_history.py 2024 2025 2026` after ingestion and the
  weekly schedule export. The regular NFL refresh rebuilds 2026. This uses
  nflverse game reports, team logs and play-by-play weather descriptions,
  independently of the forecast feed. No archived forecast is reconstructed.
- Team splits include earlier regular-season and playoff games through the
  selected matchup's previous week. Player splits use recorded appearances
  in the selected phase across 2015–2026 or a single selected season.
  Percentages use summed attempts. Rush share uses carries divided by
  carries plus pass attempts. Net passing includes sack losses.
- Covered includes dome and closed roof records. Outdoor includes open roofs.
  The export excludes conflicting roof records and 2025 regular-season
  neutral games with unreliable venue labels. Missing weather observations
  do not qualify for condition-specific rows. Rain and snow use explicit
  reports only, so these are incomplete samples. Snow includes flurries,
  sleet and wintry mix. Groups overlap and samples below five are flagged.
  Differences can reflect opponent strength, playing time and other factors.
- Run `python -m pytest test_weather.py test_weather_research.py` and
  `node --test frontend/weather.test.mjs` offline.
