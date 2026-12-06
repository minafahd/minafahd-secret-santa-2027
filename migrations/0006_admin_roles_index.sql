-- Recreate the role lookup index after the admin_roles table rebuild in migration 0004.
CREATE INDEX IF NOT EXISTS idx_admin_roles_event_active
  ON admin_roles(event_id, is_active, role);
