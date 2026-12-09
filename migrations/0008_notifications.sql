-- Add durable in-app notifications, event announcements, and browser push subscriptions.
-- Photo Booth has been removed; discard any legacy photo_admin grants while keeping the audit history.
PRAGMA foreign_keys = OFF;

CREATE TABLE admin_roles_without_photo (
  uid TEXT NOT NULL,
  event_id TEXT NOT NULL,
  role TEXT NOT NULL CHECK (role IN (
    'super_admin','event_admin','registration_admin','circle_admin','chat_moderator','support_admin'
  )),
  is_active INTEGER NOT NULL DEFAULT 1 CHECK (is_active IN (0,1)),
  granted_by TEXT NOT NULL,
  granted_at INTEGER NOT NULL,
  PRIMARY KEY (uid, event_id)
);

INSERT INTO admin_roles_without_photo (uid,event_id,role,is_active,granted_by,granted_at)
SELECT uid,event_id,role,is_active,granted_by,granted_at
FROM admin_roles
WHERE role <> 'photo_admin';

DROP TABLE admin_roles;
ALTER TABLE admin_roles_without_photo RENAME TO admin_roles;

CREATE INDEX IF NOT EXISTS idx_admin_roles_event_active
  ON admin_roles(event_id, is_active, role);

PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS event_announcements (
  id TEXT PRIMARY KEY NOT NULL,
  event_id TEXT NOT NULL,
  author_uid TEXT NOT NULL,
  title TEXT NOT NULL,
  body TEXT NOT NULL,
  created_at INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_event_announcements_event_created
  ON event_announcements(event_id, created_at DESC);

CREATE TABLE IF NOT EXISTS notifications (
  id TEXT PRIMARY KEY NOT NULL,
  event_id TEXT NOT NULL,
  uid TEXT NOT NULL,
  announcement_id TEXT,
  type TEXT NOT NULL CHECK (type IN (
    'registration_approved','registration_rejected','registration_suspended',
    'registration_pending','draw_published','announcement','chat_message'
  )),
  title TEXT NOT NULL,
  body TEXT NOT NULL,
  href TEXT NOT NULL DEFAULT '/',
  created_at INTEGER NOT NULL,
  read_at INTEGER,
  FOREIGN KEY (uid) REFERENCES identity_map(uid) ON DELETE CASCADE,
  FOREIGN KEY (announcement_id) REFERENCES event_announcements(id) ON DELETE SET NULL
);

CREATE INDEX IF NOT EXISTS idx_notifications_user_unread
  ON notifications(event_id, uid, read_at, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_notifications_announcement
  ON notifications(announcement_id);

CREATE TABLE IF NOT EXISTS push_subscriptions (
  id TEXT PRIMARY KEY NOT NULL,
  event_id TEXT NOT NULL,
  uid TEXT NOT NULL,
  endpoint TEXT NOT NULL,
  p256dh TEXT NOT NULL,
  auth TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  UNIQUE (event_id, endpoint),
  FOREIGN KEY (uid) REFERENCES identity_map(uid) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_push_subscriptions_user
  ON push_subscriptions(event_id, uid);
