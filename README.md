# Gridiron Analytics

[Open the 2024-2026 NFL dashboard](https://jakobe6625.github.io/gridiron-analytics/)

Compare weekly offensive production, rank teams and search player leaders across the regular season and playoffs. The published app uses season snapshots of [nflverse](https://github.com/nflverse/nflverse-data) data and runs entirely in the browser.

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
.\.venv\Scripts\python export_season.py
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
