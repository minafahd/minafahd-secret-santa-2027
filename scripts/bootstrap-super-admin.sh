#!/usr/bin/env bash
set -euo pipefail

echo "First Super Admin bootstrap"
echo "Run this only after the Worker is deployed, D1 migrations are applied, and the owner has registered through the website."
echo

read -r -p "D1 database name (as shown in wrangler.toml): " DB_NAME
read -r -p "Event ID (must match EVENT_ID in wrangler.toml and firestore.rules): " EVENT_ID
read -r -p "Registered username to promote: " ADMIN_USERNAME
ADMIN_USERNAME="$(printf '%s' "$ADMIN_USERNAME" | tr '[:upper:]' '[:lower:]')"

if [[ ! "$DB_NAME" =~ ^[A-Za-z0-9_-]{1,64}$ ]]; then
  echo "Invalid D1 database name." >&2
  exit 1
fi
if [[ ! "$EVENT_ID" =~ ^[A-Za-z0-9_-]{3,64}$ ]]; then
  echo "Invalid event ID." >&2
  exit 1
fi
if [[ ! "$ADMIN_USERNAME" =~ ^[a-z0-9][a-z0-9._-]{2,23}$ ]]; then
  echo "Invalid username. It must match the app's 3-24 character username rule." >&2
  exit 1
fi

SQL=$(cat <<SQL
-- Approve the bootstrap owner in the private registration index.
INSERT INTO participant_status_audit
  (event_id,target_uid,old_status,new_status,actor_uid,reason,created_at)
SELECT p.event_id,p.uid,p.registration_status,'approved',p.uid,
       'Initial Super Admin bootstrap',unixepoch()
FROM participant_profiles p
JOIN identity_map i ON i.uid=p.uid AND i.registration_state='active'
WHERE p.event_id='${EVENT_ID}'
  AND lower(p.username)='${ADMIN_USERNAME}'
  AND p.registration_status<>'approved'
  AND NOT EXISTS (
    SELECT 1 FROM admin_roles a
    WHERE a.event_id='${EVENT_ID}' AND a.role='super_admin' AND a.is_active=1
  );

UPDATE participant_profiles
SET registration_status='approved', updated_at=unixepoch()
WHERE event_id='${EVENT_ID}'
  AND lower(username)='${ADMIN_USERNAME}'
  AND EXISTS (
    SELECT 1 FROM identity_map i
    WHERE i.uid=participant_profiles.uid AND i.registration_state='active'
  )
  AND NOT EXISTS (
    SELECT 1 FROM admin_roles a
    WHERE a.event_id='${EVENT_ID}' AND a.role='super_admin' AND a.is_active=1
  );

-- Create the first Super Admin only when this event does not already have one.
INSERT INTO admin_roles (uid,event_id,role,is_active,granted_by,granted_at)
SELECT p.uid,'${EVENT_ID}','super_admin',1,p.uid,unixepoch()
FROM participant_profiles p
JOIN identity_map i ON i.uid=p.uid AND i.registration_state='active'
WHERE p.event_id='${EVENT_ID}'
  AND lower(p.username)='${ADMIN_USERNAME}'
  AND p.registration_status='approved'
  AND NOT EXISTS (
    SELECT 1 FROM admin_roles a
    WHERE a.event_id='${EVENT_ID}' AND a.role='super_admin' AND a.is_active=1
  )
ON CONFLICT(uid,event_id) DO UPDATE SET
  role=excluded.role,
  is_active=1,
  granted_by=excluded.granted_by,
  granted_at=excluded.granted_at;

INSERT INTO admin_role_audit (event_id,target_uid,role,action,actor,reason,created_at)
SELECT '${EVENT_ID}',p.uid,'super_admin','granted',p.uid,
       'Initial Super Admin bootstrap',unixepoch()
FROM participant_profiles p
JOIN admin_roles a ON a.uid=p.uid AND a.event_id=p.event_id
WHERE p.event_id='${EVENT_ID}'
  AND lower(p.username)='${ADMIN_USERNAME}'
  AND a.role='super_admin'
  AND a.is_active=1
  AND NOT EXISTS (
    SELECT 1 FROM admin_role_audit h
    WHERE h.event_id='${EVENT_ID}' AND h.target_uid=p.uid
      AND h.role='super_admin' AND h.reason='Initial Super Admin bootstrap'
  );

SELECT p.username,p.registration_status,a.role,a.is_active
FROM participant_profiles p
LEFT JOIN admin_roles a ON a.uid=p.uid AND a.event_id=p.event_id
WHERE p.event_id='${EVENT_ID}' AND lower(p.username)='${ADMIN_USERNAME}';
SQL
)

echo
echo "Applying one-time bootstrap SQL to remote D1 database: $DB_NAME"
npx wrangler d1 execute "$DB_NAME" --remote --command "$SQL"
echo
echo "Check the final SELECT result. It must show your username, approved, super_admin, and is_active = 1."
echo "If another active Super Admin already exists, this script deliberately will not create a second one."
