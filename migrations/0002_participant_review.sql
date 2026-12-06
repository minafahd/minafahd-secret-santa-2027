-- Private server-side index for registration review.
-- Participant data is readable only through authenticated Worker admin endpoints.
CREATE TABLE IF NOT EXISTS participant_profiles (
  uid TEXT PRIMARY KEY NOT NULL,
  event_id TEXT NOT NULL,
  username TEXT NOT NULL,
  full_name TEXT NOT NULL,
  phone TEXT NOT NULL,
  birth_date TEXT NOT NULL,
  gender TEXT NOT NULL CHECK (gender IN ('male','female')),
  registration_status TEXT NOT NULL CHECK (registration_status IN ('pending','approved','rejected','suspended')),
  initial_wishlist TEXT NOT NULL,
  created_at TEXT NOT NULL,
  updated_at INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_participant_profiles_event_status
  ON participant_profiles(event_id, registration_status, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_participant_profiles_event_gender
  ON participant_profiles(event_id, gender, created_at DESC);

CREATE TABLE IF NOT EXISTS participant_status_audit (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  event_id TEXT NOT NULL,
  target_uid TEXT NOT NULL,
  old_status TEXT NOT NULL,
  new_status TEXT NOT NULL,
  actor_uid TEXT NOT NULL,
  reason TEXT NOT NULL,
  created_at INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_participant_status_audit_target
  ON participant_status_audit(event_id, target_uid, created_at DESC);
