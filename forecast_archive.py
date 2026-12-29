"""Preserve pre-kickoff snapshots. Never infer old forecasts from observations."""

import json
import subprocess
from datetime import UTC, datetime
from pathlib import Path

ROOT = Path(__file__).parent
CACHE = "frontend/public/kickoff.json"
ARCHIVE = ROOT / "research" / "forecasts" / "2026.jsonl"


def utc(text):
    t = datetime.fromisoformat(text)
    if not t.tzinfo:
        raise ValueError("Expected timezone")
    return t.astimezone(UTC)


def append(feed, available, source, path=ARCHIVE):
    path.parent.mkdir(parents=True, exist_ok=True)
    old = path.read_text().splitlines() if path.exists() else []
    seen = {(r["fixture"], r["fetched"]) for r in map(json.loads, old)}
    rows = []
    for fixture, values in feed.items():
        fetched, start = utc(values["fetched"]), utc(values["kickoff"])
        identity = (fixture, values["fetched"])
        if identity in seen or not fetched <= available < start:
            continue
        rows.append(
            dict(
                fixture=fixture,
                **values,
                available=available.isoformat(),
                source=source,
            )
        )
        seen.add(identity)
    if rows:
        with path.open("a", encoding="utf8", newline="\n") as f:
            for r in rows:
                f.write(json.dumps(r, separators=(",", ":"), allow_nan=False) + "\n")
    return len(rows)


def select(rows, fixture, cutoff):
    # A rescheduled game has a different fixture key.
    eligible = [
        r
        for r in rows
        if r["fixture"] == fixture
        and utc(r["fetched"]) <= utc(r["available"]) <= cutoff < utc(r["kickoff"])
    ]
    return max(eligible, key=lambda r: utc(r["available"]), default=None)


def recover():
    def git(*args):
        return subprocess.check_output(["git", *args], cwd=ROOT, text=True)

    count = 0
    for line in git(
        "log", "--reverse", "--format=%H %cI", "HEAD", "--", CACHE
    ).splitlines():
        sha, stamp = line.split()
        count += append(json.loads(git("show", sha + ":" + CACHE)), utc(stamp), sha)
    return count


if __name__ == "__main__":
    print("Recovered", recover(), "pregame forecast records")
