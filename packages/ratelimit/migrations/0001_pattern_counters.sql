CREATE TABLE IF NOT EXISTS pattern_counters (
  k TEXT PRIMARY KEY,
  n INTEGER NOT NULL,
  expires_at INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_pattern_counters_expires ON pattern_counters(expires_at);
