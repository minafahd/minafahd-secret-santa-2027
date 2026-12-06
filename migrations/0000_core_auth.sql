-- Core identity, login-session, and rate-limit tables.
-- This is the first migration for a new installation.
PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS identity_map (
  uid TEXT PRIMARY KEY NOT NULL,
  username_normalized TEXT NOT NULL UNIQUE,
  phone_hash TEXT NOT NULL UNIQUE,
  auth_email TEXT NOT NULL UNIQUE,
  registration_state TEXT NOT NULL CHECK (registration_state IN ('active','disabled','reserved')),
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS app_sessions (
  token_hash TEXT PRIMARY KEY NOT NULL,
  uid TEXT NOT NULL,
  encrypted_auth TEXT NOT NULL,
  expires_at INTEGER NOT NULL,
  created_at INTEGER NOT NULL,
  FOREIGN KEY(uid) REFERENCES identity_map(uid) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_app_sessions_uid ON app_sessions(uid);
CREATE INDEX IF NOT EXISTS idx_app_sessions_expiry ON app_sessions(expires_at);

CREATE TABLE IF NOT EXISTS auth_attempts (
  attempt_key TEXT PRIMARY KEY NOT NULL,
  window_started_at INTEGER NOT NULL,
  attempts INTEGER NOT NULL
);
