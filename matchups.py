"""Regular-season schedules and opponent rates for the matchup model."""
from collections import Counter
import polars as pl


def matchups(weekly, schedule, stats):
    schedule = schedule.filter(pl.col("game_type") == "REG").sort("week")
    completed = set(weekly["game_id"])
    teams = sorted(set(weekly["team"]))
    played = Counter(weekly["team"])
    if (len(teams) != 32 or schedule["game_id"].n_unique() != 272
            or not completed.issubset(set(schedule["game_id"]))):
        raise ValueError("Schedule and results disagree")
    remaining = {team: [] for team in teams}
    for game in schedule.iter_rows(named=True):
        if game["game_id"] in completed:
            continue
        home, away = game["home_team"], game["away_team"]
        for team, opponent in [(home, away), (away, home)]:
            remaining[team].append(dict(week=game["week"], opponent=opponent,
                                        home=team == home))
    if any(played[t] + len(remaining[t]) != 17 for t in teams):
        raise ValueError("Expected 17 regular-season games per team")

    # Each offensive row measures what its opponent conceded.
    rates = weekly.group_by("opponent_team").agg(
        *[pl.col(k).mean().alias(k) for k in stats]
    ).sort("opponent_team")
    if set(rates["opponent_team"]) != set(teams):
        raise ValueError("Missing defense")
    defense = {team: {} for team in teams}
    for k in stats:
        league = weekly[k].mean()
        for row in rates.iter_rows(named=True):
            rate = row[k]
            rank = 1 + sum(other < rate for other in rates[k])
            defense[row["opponent_team"]][k] = dict(
                rank=rank, allowed=round(rate, 3),
                ratio=round(rate / league, 6) if league else 1)
    return dict(remaining=remaining, defense=defense)
