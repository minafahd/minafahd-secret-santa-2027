-- Add a narrow support role for participant password assistance.
-- Existing role rows and audit history are preserved.
PRAGMA foreign_keys = OFF;

CREATE TABLE admin_roles_new (
  uid TEXT NOT NULL,
  event_id TEXT NOT NULL,
  role TEXT NOT NULL CHECK (role IN (
    'super_admin','event_admin','registration_admin','circle_admin','chat_moderator','photo_admin','support_admin'
  )),
  is_active INTEGER NOT NULL DEFAULT 1 CHECK (is_active IN (0,1)),
  granted_by TEXT NOT NULL,
  granted_at INTEGER NOT NULL,
  PRIMARY KEY (uid, event_id)
);

INSERT INTO admin_roles_new (uid,event_id,role,is_active,granted_by,granted_at)
SELECT uid,event_id,role,is_active,granted_by,granted_at FROM admin_roles;

DROP TABLE admin_roles;
ALTER TABLE admin_roles_new RENAME TO admin_roles;

CREATE INDEX IF NOT EXISTS idx_admin_roles_event_active
  ON admin_roles(event_id, is_active, role);

PRAGMA foreign_keys = ON;
