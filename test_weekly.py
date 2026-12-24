import polars as pl
import pytest

from weekly import slate


def test_scores_require_player_logs_and_keep_tied_leaders():
    schedule = pl.DataFrame(
        [
            dict(
                game_id=str(i),
                game_type="REG",
                week=i // 16 + 1,
                gameday="2026-09-10",
                gametime="13:00",
                home_team="A",
                away_team="B",
                location="Home",
                stadium="Field",
                roof=None,
                home_score=21,
                away_score=17,
                temp=0,
                wind=0,
            )
            for i in range(272)
        ]
    )
    players = pl.DataFrame(
        [
            dict(
                game_id="0",
                team=team,
                player_display_name=name,
                player_id=name,
                passing_yards=5,
                rushing_yards=0,
                receiving_yards=0,
                passing_tds=0,
            )
            for name, team in [("One", "A"), ("Two", "A"), ("Three", "B")]
        ]
    )
    completed, pending, *_ = slate(schedule, players)
    assert completed["scores"] == [17, 21]
    assert completed["temp"] == completed["wind"] == 0
    assert len(completed["leaders"]) == 3
    assert not {"scores", "temp", "wind", "leaders"}.intersection(pending)
    with pytest.raises(ValueError, match="Missing opponent"):
        slate(schedule, players.head(2))
    with pytest.raises(ValueError, match="Duplicate"):
        slate(pl.concat([schedule, schedule.head(1)]), players)
    with pytest.raises(ValueError, match="Incomplete"):
        slate(schedule.head(271), players)
