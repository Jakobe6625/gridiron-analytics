CREATE TABLE dashboard_snapshots (
    season smallint PRIMARY KEY,
    payload jsonb NOT NULL CHECK (payload ? 'REG'),
    imported_at timestamptz NOT NULL DEFAULT now()
);
