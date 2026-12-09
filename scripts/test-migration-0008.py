#!/usr/bin/env python3
"""Smoke-test migration 0008 notifications and removal of the retired Photo Booth role."""
from pathlib import Path
import sqlite3

root = Path(__file__).resolve().parents[1]
migration = (root / "migrations" / "0008_notifications.sql").read_text(encoding="utf-8")

db = sqlite3.connect(":memory:")
db.execute("PRAGMA foreign_keys = ON")
db.execute("""
CREATE TABLE identity_map (
  uid TEXT PRIMARY KEY NOT NULL,
  username_normalized TEXT NOT NULL UNIQUE,
  phone_hash TEXT NOT NULL UNIQUE,
  auth_email TEXT NOT NULL UNIQUE,
  registration_state TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
)
""")
db.execute("""
CREATE TABLE admin_roles (
  uid TEXT NOT NULL,
  event_id TEXT NOT NULL,
  role TEXT NOT NULL CHECK (role IN (
    'super_admin','event_admin','registration_admin','circle_admin','chat_moderator','photo_admin','support_admin'
  )),
  is_active INTEGER NOT NULL DEFAULT 1 CHECK (is_active IN (0,1)),
  granted_by TEXT NOT NULL,
  granted_at INTEGER NOT NULL,
  PRIMARY KEY (uid,event_id)
)
""")
db.execute("CREATE INDEX idx_admin_roles_event_active ON admin_roles(event_id,is_active,role)")
db.execute("""
CREATE TABLE admin_role_audit (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  event_id TEXT NOT NULL,
  target_uid TEXT NOT NULL,
  role TEXT NOT NULL,
  action TEXT NOT NULL,
  actor TEXT NOT NULL,
  reason TEXT NOT NULL,
  created_at INTEGER NOT NULL
)
""")
db.executemany(
    "INSERT INTO admin_roles(uid,event_id,role,is_active,granted_by,granted_at) VALUES(?,?,?,?,?,?)",
    [
        ("owner", "demo", "super_admin", 1, "owner", 1),
        ("support", "demo", "support_admin", 1, "owner", 2),
        ("old-photo-admin", "demo", "photo_admin", 1, "owner", 3),
    ],
)
db.execute(
    "INSERT INTO admin_role_audit(event_id,target_uid,role,action,actor,reason,created_at) VALUES(?,?,?,?,?,?,?)",
    ("demo", "old-photo-admin", "photo_admin", "granted", "owner", "legacy audit remains", 3),
)
db.executescript(migration)

assert db.execute("SELECT role,is_active FROM admin_roles WHERE uid='owner'").fetchone() == ("super_admin", 1)
assert db.execute("SELECT role,is_active FROM admin_roles WHERE uid='support'").fetchone() == ("support_admin", 1)
assert db.execute("SELECT COUNT(*) FROM admin_roles WHERE role='photo_admin'").fetchone()[0] == 0
assert db.execute("SELECT COUNT(*) FROM admin_role_audit WHERE role='photo_admin'").fetchone()[0] == 1

try:
    db.execute(
        "INSERT INTO admin_roles(uid,event_id,role,is_active,granted_by,granted_at) VALUES(?,?,?,?,?,?)",
        ("bad", "demo", "photo_admin", 1, "owner", 4),
    )
except sqlite3.IntegrityError:
    pass
else:
    raise AssertionError("The retired photo_admin role is still accepted")

db.execute(
    "INSERT INTO identity_map(uid,username_normalized,phone_hash,auth_email,registration_state,created_at,updated_at) VALUES(?,?,?,?,?,?,?)",
    ("participant", "participant", "phone-hash", "participant@example.test", "active", 1, 1),
)
db.execute(
    "INSERT INTO event_announcements(id,event_id,author_uid,title,body,created_at) VALUES(?,?,?,?,?,?)",
    ("announcement-1", "demo", "owner", "Welcome", "Event information", 10),
)
db.executemany(
    "INSERT INTO notifications(id,event_id,uid,announcement_id,type,title,body,href,created_at) VALUES(?,?,?,?,?,?,?,?,?)",
    [
        ("notice-1", "demo", "participant", "announcement-1", "announcement", "Welcome", "Event information", "/", 10),
        ("notice-2", "demo", "participant", None, "chat_message", "Chat", "New message", "/", 11),
    ],
)
db.execute(
    "INSERT INTO push_subscriptions(id,event_id,uid,endpoint,p256dh,auth,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?)",
    ("push-1", "demo", "participant", "https://fcm.googleapis.com/fcm/send/test", "A" * 87, "B" * 22, 10, 10),
)
assert db.execute("SELECT COUNT(*) FROM notifications WHERE uid='participant'").fetchone()[0] == 2
assert db.execute("SELECT COUNT(*) FROM push_subscriptions WHERE uid='participant'").fetchone()[0] == 1

try:
    db.execute(
        "INSERT INTO push_subscriptions(id,event_id,uid,endpoint,p256dh,auth,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?)",
        ("push-duplicate", "demo", "participant", "https://fcm.googleapis.com/fcm/send/test", "A" * 87, "B" * 22, 11, 11),
    )
except sqlite3.IntegrityError:
    pass
else:
    raise AssertionError("Duplicate push endpoint was accepted")

try:
    db.execute(
        "INSERT INTO notifications(id,event_id,uid,announcement_id,type,title,body,href,created_at) VALUES(?,?,?,?,?,?,?,?,?)",
        ("orphan", "demo", "missing-user", None, "announcement", "x", "y", "/", 12),
    )
except sqlite3.IntegrityError:
    pass
else:
    raise AssertionError("Notification accepted an unknown participant")

print("Migration 0008 passed: notification tables, push subscriptions, constraints, existing roles preserved, Photo Booth role removed.")
