"""Export compact nflverse profile logs. Archives are immutable between rebuilds."""
import argparse
import zlib
import json
from collections import defaultdict
from pathlib import Path

import polars as pl

BASE = Path(__file__).resolve().parent
OUTPUT = BASE / "profiles"
CURRENT = 2026
# Wire format used by frontend/profile.mjs. Trailing zeroes are omitted.
FIELDS = """
passing_yards passing_tds completions attempts passing_interceptions
rushing_yards rushing_tds carries
receiving_yards receiving_tds receptions targets
def_tackles_solo def_sacks def_interceptions def_pass_defended def_fumbles_forced
fg_made fg_att pat_made pat_att
pt_yards pt_att pt_inside_20
kickoff_return_yards kickoff_returns punt_return_yards punt_returns
""".split()


def collect(years):
    players = {}
    for year in years:
        path = BASE / "data" / str(year) / "players.parquet"
        if not path.exists():
            import nflreadpy as nfl
            path.parent.mkdir(parents=True, exist_ok=True)
            nfl.load_player_stats(year).write_parquet(path)
        data = pl.read_parquet(path)
        if data["season"].unique().to_list() != [year] or data.select(
            "player_id", "game_id"
        ).is_duplicated().any():
            raise ValueError(f"Invalid player games in {year}")
        rows = data.sort("week", "game_id").select(
            "player_id", "player_display_name", "position", "week",
            "season_type", "team", "opponent_team", *FIELDS
        )
        for pid, name, pos, week, phase, team, opponent, *values in rows.iter_rows():
            if not name or not pid or pid == "0":
                continue
            if phase not in ("REG", "POST"):
                raise ValueError(f"Incomplete game in {year}")
            team, opponent = team or "—", opponent or "—"
            player = players.setdefault(pid, {"first": year, "logs": []})
            player.update(name=name, pos=pos or player.get("pos", ""), team=team, last=year)
            # The compact archive encodes trailing zeroes implicitly. A missing
            # defensive credit cannot be represented by that encoding.
            if any(v is None for v in values[12:17]):
                raise ValueError(f"Missing defensive profile data in {year}")
            stats = [v or 0 for v in values]
            while stats and not stats[-1]:
                stats.pop()
            player["logs"].append([year, week, phase, team, opponent, *stats])
    return players


def write(name, data):
    (OUTPUT / name).write_text(json.dumps(data, separators=(",", ":")), encoding="utf8")


def export(archive):
    OUTPUT.mkdir(exist_ok=True)
    if archive:
        buckets = defaultdict(dict)
        index = {}
        for pid, player in collect(range(1999, CURRENT)).items():
            bucket = str(zlib.crc32(pid.encode()) % 97)
            buckets[bucket][pid] = player.pop("logs")
            index[pid] = dict(player, bucket=bucket)
        for bucket, rows in buckets.items():
            write(bucket + ".json", rows)
        write("index.json", index)
    current = collect([CURRENT])
    target = OUTPUT / "current.json"
    if target.exists():
        previous = json.loads(target.read_text())
        if any(len(current.get(pid, {}).get("logs", [])) < len(p["logs"])
               for pid, p in previous.items()):
            raise ValueError("Current profile export lost recorded games")
    write("current.json", current)


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--archive", action="store_true")
    export(parser.parse_args().archive)
