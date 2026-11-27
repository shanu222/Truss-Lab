-- TrussLab schema v1
CREATE TABLE IF NOT EXISTS players (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name        text NOT NULL CHECK (char_length(name) BETWEEN 2 AND 16),
  token_hash  text NOT NULL UNIQUE,
  created_at  timestamptz NOT NULL DEFAULT now(),
  last_seen   timestamptz NOT NULL DEFAULT now()
);

-- One verified best design per player per level (lowest cost wins).
CREATE TABLE IF NOT EXISTS scores (
  player_id   uuid NOT NULL REFERENCES players(id) ON DELETE CASCADE,
  level_id    text NOT NULL,
  cost        integer NOT NULL CHECK (cost > 0),
  stars       smallint NOT NULL CHECK (stars BETWEEN 1 AND 3),
  members     smallint NOT NULL,
  max_util    real NOT NULL,
  design      jsonb NOT NULL,
  created_at  timestamptz NOT NULL DEFAULT now(),
  updated_at  timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (player_id, level_id)
);
CREATE INDEX IF NOT EXISTS scores_level_rank ON scores (level_id, cost, updated_at);

-- Personal progress backup (stars, bests, achievements, calc) for cross-device restore.
CREATE TABLE IF NOT EXISTS progress (
  player_id   uuid PRIMARY KEY REFERENCES players(id) ON DELETE CASCADE,
  data        jsonb NOT NULL,
  updated_at  timestamptz NOT NULL DEFAULT now()
);
