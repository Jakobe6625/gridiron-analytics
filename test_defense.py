import polars as pl
import pytest

from defense import FIELDS, build


def test_export_rejects_missing_or_unreconciled_defense():
    common = {"season": 2025, "game_id": "a", "week": 1, "season_type": "REG"}
    stats = dict.fromkeys(FIELDS, 0)
    stats["def_sacks"] = 0.5
    games = [
        {"team": a, "opponent_team": b, "week": 1}
        for a, b in [("MIN", "LA"), ("LA", "MIN")]
    ]
    teams = pl.DataFrame([{**common, **stats, **g} for g in games])
    players = teams.with_columns(
        pl.col("team").alias("player_id"),
        pl.lit("Name").alias("player_display_name"),
        pl.lit("DE").alias("position"),
    )

    def export(frame):
        return build(2025, teams, frame, {"REG": {"teams": games}})

    assert export(players)["REG"]["MIN"]["logs"][0][4] == 0.5
    with pytest.raises(ValueError, match="Missing"):
        export(players.with_columns(pl.lit(None).alias("def_sacks")))
    with pytest.raises(ValueError, match="disagree"):
        export(players.with_columns(pl.lit(1.0).alias("def_sacks")))
    with pytest.raises(ValueError, match="Duplicate"):
        export(pl.concat([players, players]))


def test_profile_rejects_missing_defense(tmp_path, monkeypatch):
    import profiles

    monkeypatch.setattr(profiles, "BASE", tmp_path)
    folder = tmp_path / "data" / "2025"
    folder.mkdir(parents=True)
    row = {
        **dict.fromkeys(profiles.FIELDS, 0),
        "season": 2025,
        "team": "MIN",
        "opponent_team": "LA",
        "week": 1,
        "game_id": "a",
        "player_id": "p",
        "player_display_name": "Player",
        "position": "DB",
        "season_type": "REG",
        "def_interceptions": None,
    }
    pl.DataFrame([row]).write_parquet(folder / "players.parquet")
    with pytest.raises(ValueError, match="Missing defensive profile"):
        profiles.collect([2025])
