CREATE TABLE IF NOT EXISTS pattern_dpop_jti (
  jti TEXT PRIMARY KEY,
  expires_at INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_pattern_dpop_jti_expires ON pattern_dpop_jti(expires_at);
