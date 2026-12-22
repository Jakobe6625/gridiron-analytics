ALTER TABLE team_weekly_stats ADD COLUMN sack_yards_lost integer;
ALTER TABLE play_by_play ADD COLUMN qb_kneel smallint;
ALTER TABLE play_by_play ADD COLUMN qb_spike smallint;
CREATE INDEX games_season_week ON games (season,week);
