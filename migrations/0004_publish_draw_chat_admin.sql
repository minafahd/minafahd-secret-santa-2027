-- Add a pre-publication phase for Secret Santa draws and pair-only chat.
ALTER TABLE circles ADD COLUMN published_at INTEGER;

-- Preserve already completed circles as published if this migration is applied after an older deployment.
UPDATE circles
SET published_at = drawn_at
WHERE status = 'drawn' AND drawn_at IS NOT NULL;

-- Add a role that can help with registrations, circles, and participant chat.
CREATE TABLE admin_roles_new (
  uid TEXT NOT NULL,
  event_id TEXT NOT NULL,
  role TEXT NOT NULL CHECK (role IN ('super_admin','event_admin','registration_admin','circle_admin','chat_moderator','photo_admin')),
  is_active INTEGER NOT NULL DEFAULT 1 CHECK (is_active IN (0,1)),
  granted_by TEXT NOT NULL,
  granted_at INTEGER NOT NULL,
  PRIMARY KEY (uid, event_id)
);

INSERT INTO admin_roles_new (uid,event_id,role,is_active,granted_by,granted_at)
SELECT uid,event_id,role,is_active,granted_by,granted_at FROM admin_roles;

DROP TABLE admin_roles;
ALTER TABLE admin_roles_new RENAME TO admin_roles;

CREATE TABLE IF NOT EXISTS secret_messages (
  id TEXT PRIMARY KEY NOT NULL,
  circle_id TEXT NOT NULL,
  event_id TEXT NOT NULL,
  giver_uid TEXT NOT NULL,
  receiver_uid TEXT NOT NULL,
  sender_uid TEXT NOT NULL,
  body TEXT NOT NULL CHECK (length(trim(body)) BETWEEN 1 AND 2000),
  created_at INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_secret_messages_thread
  ON secret_messages(event_id,circle_id,giver_uid,created_at,id);
