# Gridiron Analytics

Explore NFL player performance and team efficiency. Phase 1 downloads weekly player and team stats and play-by-play from [nflverse](https://github.com/nflverse/nflverse-data) via nflreadpy.

## Run locally

Tested with Python 3.13 and Node 22 on Windows. From the repository root in PowerShell run

~~~powershell
python -m venv .venv
.\.venv\Scripts\python -m pip install -r requirements.txt
.\.venv\Scripts\python ingest.py 2024
.\.venv\Scripts\python -m pytest -q
.\.venv\Scripts\python -m uvicorn api:app
~~~

Open http://127.0.0.1:8000/api/seasons/2024 to see row counts. In another terminal from the same folder run

~~~powershell
cd frontend
npm ci
npm run dev
~~~

Open the printed Vite URL and click **Check import**. The development proxy forwards /api to FastAPI. Use npm run build to check compilation.

## Data flow

Replace 2024 with another available season to add it. Internet access is required for imports. The script validates the season and identifiers before replacing files in data/<year>/. Each run refreshes that season without appending duplicates. Parquet preserves the source columns for offline analysis. FastAPI reads a small JSON summary so checking an import requires no live downloads. Missing seasons return HTTP 404.

The 2024 sample covered 32 teams and 285 games including playoffs. Player and team counts in the UI are weekly records. Play-by-play includes administrative events. Filter those before calculating efficiency. Source corrections may change counts.

## Optional database for Phase 2

With Docker Compose installed, set POSTGRES_PASSWORD in an ignored local .env file and run docker compose up -d db. PostgreSQL listens on localhost port 5432 with database and user gridiron. Database loading and the analytics dashboard are planned for later phases.
