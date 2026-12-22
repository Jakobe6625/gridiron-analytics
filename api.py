import json

from fastapi import FastAPI, HTTPException

from ingest import DATA

app = FastAPI(title="Gridiron Analytics")


@app.get("/api/seasons/{season}")
def summary(season: int):
    try:
        return json.loads((DATA / str(season) / "summary.json").read_text())
    except FileNotFoundError:
        raise HTTPException(404, "Season not imported")
