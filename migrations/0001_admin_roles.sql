-- Server-side role assignment. There is intentionally no public self-promotion endpoint.
CREATE TABLE IF NOT EXISTS admin_roles (
  uid TEXT NOT NULL,
  event_id TEXT NOT NULL,
  role TEXT NOT NULL CHECK (role IN (
    'super_admin','event_admin','registration_admin','circle_admin','chat_moderator','photo_admin'
  )),
  is_active INTEGER NOT NULL DEFAULT 1 CHECK (is_active IN (0,1)),
  granted_by TEXT NOT NULL,
  granted_at INTEGER NOT NULL,
  PRIMARY KEY (uid, event_id)
);

CREATE INDEX IF NOT EXISTS idx_admin_roles_event_active
  ON admin_roles(event_id, is_active, role);

CREATE TABLE IF NOT EXISTS admin_role_audit (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  event_id TEXT NOT NULL,
  target_uid TEXT NOT NULL,
  role TEXT NOT NULL,
  action TEXT NOT NULL CHECK (action IN ('granted','revoked')),
  actor TEXT NOT NULL,
  reason TEXT NOT NULL,
  created_at INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_admin_role_audit_event_created
  ON admin_role_audit(event_id, created_at);
