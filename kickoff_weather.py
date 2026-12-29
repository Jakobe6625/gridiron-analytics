"""Cache hourly Open-Meteo data for confirmed kickoff slots. No user locations."""

import json
import math
from datetime import UTC, datetime, timedelta
from pathlib import Path
from urllib.parse import urlencode
from urllib.request import urlopen
from zoneinfo import ZoneInfo

ROOT = Path(__file__).parent
VENUES = json.loads((ROOT / "venues.json").read_text())
OUTPUT = ROOT / "frontend/public/kickoff.json"
FIELDS = [
    "temperature_2m",
    "wind_speed_10m",
    "wind_gusts_10m",
    "precipitation_probability",
    "weather_code",
]


def kickoff(game):
    if not game.get("date") or not game.get("time"):
        return None
    local = datetime.fromisoformat(game["date"] + "T" + game["time"])
    return local.replace(tzinfo=ZoneInfo("America/New_York")).astimezone(UTC)


def fetch(coords):
    query = urlencode(
        {
            "latitude": ",".join(str(p[0]) for p in coords),
            "longitude": ",".join(str(p[1]) for p in coords),
            "hourly": ",".join(FIELDS),
            "temperature_unit": "fahrenheit",
            "wind_speed_unit": "mph",
            "forecast_days": 16,
            "timezone": "GMT",
        }
    )
    with urlopen(
        "https://api.open-meteo.com/v1/forecast?" + query, timeout=35
    ) as response:
        data = json.load(response)
    return data if isinstance(data, list) else [data]


def sample(data, point, start):
    if data["utc_offset_seconds"] != 0 or any(
        abs(data[k] - v) > 0.5 for k, v in zip(("latitude", "longitude"), point)
    ):
        raise ValueError("Unexpected forecast location or timezone")
    h = data["hourly"]
    # Instant values use nearest hour. Gusts and precipitation summarize the preceding hour.
    nearest = (start + timedelta(minutes=30)).replace(minute=0, second=0)
    end = start.replace(minute=0, second=0) + timedelta(hours=1)

    def value(k, when):
        i = h["time"].index(when.strftime("%Y-%m-%dT%H:00"))
        n = h[k][i]
        if n is not None and not math.isfinite(n):
            raise ValueError("Invalid value")
        return n

    values = [value(k, end if i in (2, 3) else nearest) for i, k in enumerate(FIELDS)]
    if all(v is None for v in values):
        raise ValueError("Empty hourly forecast")
    return dict(zip(("temp", "wind", "gust", "precip", "code"), values))


def build(games, now, previous, request=fetch):
    result = {}
    targets = []
    for g in games:
        if g.get("scores") or g.get("roof") in ("dome", "closed"):
            continue
        point = VENUES.get(g["venue"])
        if not point or point[2] == "covered":
            continue
        start = kickoff(g)
        if not start or not now < start < now + timedelta(days=14):
            continue
        key = "|".join([g["date"], g["time"], g["away"], g["home"], g["venue"]])
        if key in previous:
            result[key] = previous[key]
        targets.append((key, point, start))
    success = 0
    for offset in range(0, len(targets), 8):
        batch = targets[offset : offset + 8]
        try:
            forecasts = request([t[1] for t in batch])
            if len(forecasts) != len(batch):
                raise ValueError("Incomplete forecast batch")
        except (OSError, ValueError) as error:
            print("Forecast request failed", error)
            continue
        for (key, point, start), data in zip(batch, forecasts):
            try:
                result[key] = dict(
                    sample(data, point, start),
                    kickoff=start.isoformat(),
                    fetched=now.isoformat(),
                )
                success += 1
            except (KeyError, IndexError, TypeError, ValueError) as error:
                print("Skipping", key, error)
    print(success, "updated of", len(targets), "eligible games")
    if targets and not success:
        raise RuntimeError("No forecasts available. Retaining last snapshot.")
    return result


if __name__ == "__main__":
    games = json.loads((ROOT / "frontend/seasons/games-2026.json").read_text())
    old = json.loads(OUTPUT.read_text()) if OUTPUT.exists() else {}
    data = build(games, datetime.now(UTC).replace(microsecond=0), old)
    from forecast_archive import append

    print("Archived", append(data, datetime.now(UTC), "Open-Meteo"), "new forecasts")
    OUTPUT.write_text(json.dumps(data, indent=2, allow_nan=False) + "\n")
