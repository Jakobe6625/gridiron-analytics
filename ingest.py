import argparse
import json
from pathlib import Path
from tempfile import TemporaryDirectory

import nflreadpy as nfl

DATA = Path(__file__).parent / "data"


def ingest(season, root=DATA, *, postgres=False):
    folder = root / str(season)
    folder.mkdir(parents=True, exist_ok=True)
    counts = {}
    sources = {
        "players": (nfl.load_player_stats, "player_id"),
        "teams": (nfl.load_team_stats, "team"),
        "plays": (nfl.load_pbp, "game_id"),
    }
    with TemporaryDirectory(dir=folder) as tmp:
        for name, (fetch, key) in sources.items():
            frame = fetch([season])
            if (
                frame.is_empty()
                or key not in frame.columns
                or frame[key].is_null().all()
                or frame["season"].unique().to_list() != [season]
            ):
                raise ValueError(f"Invalid {name} for {season}")
            counts[name] = frame.height
            print(name, frame.height, flush=True)
            frame.write_parquet(Path(tmp) / f"{name}.parquet")
        if postgres:
            from database import publish

            publish(Path(tmp), season)
        for file in Path(tmp).glob("*.parquet"):
            file.replace(folder / file.name)
        manifest = Path(tmp) / "summary.json"
        manifest.write_text(json.dumps({"season": season, "rows": counts}))
        manifest.replace(folder / manifest.name)
    return counts


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("season", type=int)
    parser.add_argument(
        "--postgres", action="store_true", help="Also load local PostgreSQL"
    )
    parser.add_argument(
        "--from-cache", action="store_true", help="Use existing Parquet files"
    )
    args = parser.parse_args()
    if args.from_cache:
        if not args.postgres:
            parser.error("--from-cache requires --postgres")
        from database import publish

        publish(DATA / str(args.season), args.season)
    else:
        ingest(args.season, postgres=args.postgres)
