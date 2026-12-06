CREATE TABLE IF NOT EXISTS pattern_requests (
  id TEXT PRIMARY KEY,
  poll_hash TEXT NOT NULL,
  name TEXT NOT NULL,
  days REAL NOT NULL,
  grants TEXT NOT NULL,
  status TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  expires_at INTEGER NOT NULL,
  approved_grants TEXT,
  approved_days REAL,
  approved_token TEXT,
  client_ip TEXT,
  user_agent TEXT
);

CREATE INDEX IF NOT EXISTS idx_pattern_requests_expires ON pattern_requests(expires_at);
