CREATE TABLE users (
  id TEXT PRIMARY KEY,
  email TEXT NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  password_salt TEXT NOT NULL
);

CREATE TABLE user_sessions (
  token_hash TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  expires INTEGER NOT NULL
);

CREATE INDEX user_sessions_by_expiration ON user_sessions(expires);

CREATE TABLE auth_attempts (
  key TEXT PRIMARY KEY,
  reset_at INTEGER NOT NULL,
  attempts INTEGER NOT NULL
);

CREATE INDEX auth_attempts_by_expiration ON auth_attempts(reset_at);
