CREATE TABLE teams (
    team text PRIMARY KEY CHECK (team <> ''),
    name text NOT NULL
);

CREATE TABLE players (
    player_id text PRIMARY KEY CHECK (player_id <> ''),
    display_name text NOT NULL,
    position text,
    last_game_date date NOT NULL
);

CREATE TABLE games (
    game_id text PRIMARY KEY CHECK (game_id <> ''),
    season smallint NOT NULL,
    season_type text NOT NULL CHECK (season_type IN ('REG','POST')),
    week smallint NOT NULL CHECK (week > 0),
    game_date date NOT NULL,
    home_team text NOT NULL REFERENCES teams,
    away_team text NOT NULL REFERENCES teams,
    home_score smallint CHECK (home_score >= 0),
    away_score smallint CHECK (away_score >= 0),
    CHECK (home_team <> away_team),
    UNIQUE (season, week, home_team, away_team)
);

CREATE TABLE team_weekly_stats (
    game_id text NOT NULL REFERENCES games,
    team text NOT NULL REFERENCES teams,
    attempts integer, completions integer, passing_yards integer,
    passing_tds integer, passing_interceptions integer, sacks_suffered integer,
    carries integer, rushing_yards integer, rushing_tds integer,
    targets integer, receptions integer, receiving_yards integer, receiving_tds integer,
    def_sacks numeric(5,1), def_interceptions integer,
    PRIMARY KEY (game_id, team)
);

CREATE TABLE player_weekly_stats (
    game_id text NOT NULL,
    player_id text NOT NULL REFERENCES players,
    team text NOT NULL,
    position text,
    attempts integer, completions integer, passing_yards integer,
    passing_tds integer, passing_interceptions integer, sacks_suffered integer,
    carries integer, rushing_yards integer, rushing_tds integer,
    targets integer, receptions integer, receiving_yards integer, receiving_tds integer,
    def_sacks numeric(5,1), def_interceptions integer,
    PRIMARY KEY (game_id, player_id),
    FOREIGN KEY (game_id, team) REFERENCES team_weekly_stats
);

CREATE TABLE play_by_play (
    game_id text NOT NULL REFERENCES games,
    play_id integer NOT NULL,
    qtr smallint,
    down smallint CHECK (down BETWEEN 1 AND 4),
    ydstogo integer,
    posteam text,
    defteam text,
    play_type text,
    description text,
    yards_gained integer,
    epa double precision,
    wpa double precision,
    passer_player_id text REFERENCES players,
    rusher_player_id text REFERENCES players,
    receiver_player_id text REFERENCES players,
    PRIMARY KEY (game_id, play_id),
    FOREIGN KEY (game_id, posteam) REFERENCES team_weekly_stats,
    FOREIGN KEY (game_id, defteam) REFERENCES team_weekly_stats
);
