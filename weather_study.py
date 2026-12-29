"""Reproducible, descriptive comparisons. No player projection inputs or outputs."""

import csv
import json
import math
from pathlib import Path
from statistics import mean, variance

ROOT = Path(__file__).parent
PUBLIC = ROOT / "frontend/public"
REPORT = ROOT / "research"


def csv_file(name, rows):
    with (REPORT / name).open("w", newline="", encoding="utf8") as f:
        writer = csv.DictWriter(f, fieldnames=list(rows[0]), lineterminator="\n")
        writer.writeheader()
        writer.writerows(rows)


def audit(year, games, excluded):
    out = [g for g in games if g["env"] == "outdoor"]
    row = {
        "season": year,
        "finals": len(games) + len(excluded),
        "excluded": len(excluded),
        "covered": len(games) - len(out),
        "outdoor": len(out),
    }
    for field in ("wind", "temp"):
        recovered = sum(g.get(field + "Source") == "report" for g in out)
        conflicts = sum(field + "Conflict" in g for g in out)
        usable = sum(g[field] is not None for g in out)
        row.update(
            {
                field + "_original": usable - recovered + conflicts,
                field + "_recovered": recovered,
                field + "_disputed": conflicts,
                field + "_unknown": len(out) - usable - conflicts,
                field + "_usable": usable,
            }
        )
    return row


# Each independent record is one game. Both teams share the same weather.
def outcomes(g):
    def total(i):
        a, b = g["stats"] if i < 6 else g["extra"]
        j = i if i < 6 else i - 6
        return None if a[j] is None or b[j] is None else a[j] + b[j]

    def rate(i, j, combined=False):
        a, b = total(i), total(j)
        if a is None or b is None:
            return None
        n = b + a if combined else b
        return 100 * a / n if n else None

    metrics = {
        name: total(i) / 2 if total(i) is not None else None
        for name, i in [
            ("Net pass yards", 0),
            ("Rush yards", 1),
            ("Pass attempts", 3),
            ("Passing TD", 7),
            ("Interceptions", 8),
            ("Sacks", 9),
            ("Fumbles", 10),
            ("Solo tackles", 11),
            ("Forced fumbles", 12),
        ]
    }
    metrics.update(
        {
            "Rush share (%)": rate(2, 3, True),
            "Completion (%)": rate(6, 3),
            "Field goals (%)": rate(4, 5),
        }
    )
    return metrics


def group(g, kind):
    if kind in ("Rain", "Snow / mix"):
        if g["wet"] == ("rain" if kind == "Rain" else "snow"):
            return True
        return False if g["clear"] else None
    if kind == "Wind ≥15 mph":
        return None if g["wind"] is None else g["wind"] >= 15
    if g["temp"] is None:
        return None
    if 50 <= g["temp"] < 80:
        return False
    if kind == "Below 32°F" and g["temp"] < 32:
        return True
    if kind == "Heat ≥85°F" and g["temp"] >= 85:
        return True
    return None


CONTRASTS = {
    "Wind ≥15 mph": "Under 15 mph",
    "Below 32°F": "50–79°F",
    "Heat ≥85°F": "50–79°F",
    "Rain": "Clear / fair",
    "Snow / mix": "Clear / fair",
}


def comparison(records, kind, metric):
    groups = {}
    for g, m in records:
        side = group(g, kind)
        if side is None or m[metric] is None:
            continue
        groups.setdefault(g["year"], [[], []])[int(side)].append(m[metric])
    # Weight within-season contrasts by the number of exposed games.
    pairs = [(x, y) for y, x in groups.values() if len(x) >= 2 and len(y) >= 2]
    n = sum(len(x) for x, y in pairs)
    if not n:
        return None
    a = sum(sum(x) for x, y in pairs) / n
    b = sum(len(x) * mean(y) for x, y in pairs) / n
    se = math.sqrt(
        sum(
            (len(x) / n) ** 2 * (variance(x) / len(x) + variance(y) / len(y))
            for x, y in pairs
        )
    )
    return {
        "metric": metric,
        "n": n,
        "reference_n": sum(len(y) for x, y in pairs),
        "seasons": len(pairs),
        "exposed": round(a, 3),
        "reference": round(b, 3),
        "difference": round(a - b, 3),
        "lower": round(a - b - 1.96 * se, 3),
        "upper": round(a - b + 1.96 * se, 3),
    }


def build():
    data = json.loads((PUBLIC / "weather-history.json").read_text())
    skipped = json.loads((REPORT / "excluded.json").read_text())
    coverage = [audit(y, data[y], skipped[y]) for y in sorted(data)]
    csv_file("coverage.csv", coverage)
    rows = [
        (g, outcomes(g))
        for year in data.values()
        for g in year
        if g["reg"] and g["env"] == "outdoor"
    ]
    results = []
    for period, subset in [
        ("2015–2026", rows),
        ("2015–2023", [r for r in rows if r[0]["year"] < 2024]),
        ("2024–2026", [r for r in rows if r[0]["year"] >= 2024]),
    ]:
        for kind, control in CONTRASTS.items():
            for metric in rows[0][1]:
                result = comparison(subset, kind, metric)
                if result:
                    results.append(
                        dict(period=period, condition=kind, control=control, **result)
                    )
    csv_file("associations.csv", results)
    (PUBLIC / "weather-study.json").write_text(
        json.dumps(
            {"coverage": coverage, "results": results},
            allow_nan=False,
            separators=(",", ":"),
        )
        + "\n"
    )


if __name__ == "__main__":
    build()
