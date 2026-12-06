-- Circles and private Secret Santa assignments.
CREATE TABLE IF NOT EXISTS circles (
  id TEXT PRIMARY KEY NOT NULL,
  event_id TEXT NOT NULL,
  name TEXT NOT NULL,
  gender TEXT NOT NULL CHECK (gender IN ('male','female')),
  is_test INTEGER NOT NULL DEFAULT 1 CHECK (is_test IN (0,1)),
  status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open','drawing','drawn','cancelled')),
  created_by TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  drawn_at INTEGER
);

CREATE INDEX IF NOT EXISTS idx_circles_event_status
  ON circles(event_id, status, created_at DESC);

CREATE TABLE IF NOT EXISTS circle_members (
  circle_id TEXT NOT NULL,
  event_id TEXT NOT NULL,
  uid TEXT NOT NULL,
  is_test INTEGER NOT NULL CHECK (is_test IN (0,1)),
  added_by TEXT NOT NULL,
  added_at INTEGER NOT NULL,
  PRIMARY KEY(circle_id, uid)
);

CREATE INDEX IF NOT EXISTS idx_circle_members_event_uid
  ON circle_members(event_id, uid);

CREATE UNIQUE INDEX IF NOT EXISTS idx_circle_members_unique_official
  ON circle_members(event_id, uid) WHERE is_test = 0;

CREATE TABLE IF NOT EXISTS secret_assignments (
  circle_id TEXT NOT NULL,
  event_id TEXT NOT NULL,
  giver_uid TEXT NOT NULL,
  receiver_uid TEXT NOT NULL,
  drawn_at INTEGER NOT NULL,
  PRIMARY KEY(circle_id, giver_uid),
  UNIQUE(circle_id, receiver_uid),
  CHECK (giver_uid <> receiver_uid)
);

CREATE INDEX IF NOT EXISTS idx_secret_assignments_giver
  ON secret_assignments(event_id, giver_uid);

CREATE TABLE IF NOT EXISTS circle_audit (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  event_id TEXT NOT NULL,
  circle_id TEXT NOT NULL,
  actor_uid TEXT NOT NULL,
  action TEXT NOT NULL,
  details TEXT NOT NULL,
  created_at INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_circle_audit_circle
  ON circle_audit(event_id, circle_id, created_at DESC);
