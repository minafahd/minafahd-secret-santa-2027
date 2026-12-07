#!/usr/bin/env python3
"""Smoke-test the support-admin role migration against SQLite."""
from pathlib import Path
import sqlite3

root = Path(__file__).resolve().parents[1]
migration = (root / "migrations" / "0007_support_admin.sql").read_text(encoding="utf-8")

db = sqlite3.connect(":memory:")
db.execute("""
CREATE TABLE admin_roles (
  uid TEXT NOT NULL,
  event_id TEXT NOT NULL,
  role TEXT NOT NULL CHECK (role IN (
    'super_admin','event_admin','registration_admin','circle_admin','chat_moderator','photo_admin'
  )),
  is_active INTEGER NOT NULL DEFAULT 1 CHECK (is_active IN (0,1)),
  granted_by TEXT NOT NULL,
  granted_at INTEGER NOT NULL,
  PRIMARY KEY (uid, event_id)
)
""")
db.execute("CREATE INDEX idx_admin_roles_event_active ON admin_roles(event_id,is_active,role)")
db.execute(
    "INSERT INTO admin_roles(uid,event_id,role,is_active,granted_by,granted_at) VALUES(?,?,?,?,?,?)",
    ("owner-uid", "demo-event", "super_admin", 1, "owner-uid", 1),
)
db.executescript(migration)

owner = db.execute(
    "SELECT role,is_active FROM admin_roles WHERE uid='owner-uid' AND event_id='demo-event'"
).fetchone()
assert owner == ("super_admin", 1), f"Existing role was not preserved: {owner}"

db.execute(
    "INSERT INTO admin_roles(uid,event_id,role,is_active,granted_by,granted_at) VALUES(?,?,?,?,?,?)",
    ("support-uid", "demo-event", "support_admin", 1, "owner-uid", 2),
)
support = db.execute(
    "SELECT role,is_active FROM admin_roles WHERE uid='support-uid' AND event_id='demo-event'"
).fetchone()
assert support == ("support_admin", 1), f"Support role insert failed: {support}"

index = db.execute(
    "SELECT name FROM sqlite_master WHERE type='index' AND name='idx_admin_roles_event_active'"
).fetchone()
assert index == ("idx_admin_roles_event_active",), "Admin role lookup index is missing"

try:
    db.execute(
        "INSERT INTO admin_roles(uid,event_id,role,is_active,granted_by,granted_at) VALUES(?,?,?,?,?,?)",
        ("bad-uid", "demo-event", "unknown_role", 1, "owner-uid", 3),
    )
except sqlite3.IntegrityError:
    pass
else:
    raise AssertionError("Migration unexpectedly accepted an unknown role")

print("Migration 0007 passed: existing roles preserved, support_admin accepted, index restored, invalid roles rejected.")
