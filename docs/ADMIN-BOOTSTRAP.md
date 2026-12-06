# First Super Admin Bootstrap

## Security rule
There is no public endpoint that lets a user assign themselves an admin role. Admin roles are stored in Cloudflare D1 and are read by the Worker on the server.

## Owner onboarding
1. Open the deployed website and register the requested username through the normal registration form.
2. Do not use any password that has been pasted into a chat, source file, screenshot, or shared terminal. Choose a new unique password (prefer a password-manager-generated password of 16+ characters).
3. Complete the normal required profile fields. The account will initially be a participant with registration status `pending`.
4. A trusted project operator verifies the requested username in D1, obtains its Firebase UID, then manually inserts the `super_admin` role using the authenticated Cloudflare account and records an audit entry.
5. Verify the authenticated account's `GET /admin/access` response returns `super_admin`.

## Server-side role storage
- `admin_roles`: one role per UID and event, stored only in D1.
- `admin_role_audit`: records role grant/revocation, actor, reason, and timestamp.
- Worker `roleFor()` reads the role on the server.
- `GET /admin/access` returns 401 without a session, 403 for ordinary participants, or the server-derived role and permission set for an admin.
- Do not add client-write access to these tables.
- Do not trust role values sent by the browser.

## Current implementation boundary
The role schema and server-side role lookup are deployed. The full admin dashboard and management endpoints are not yet implemented. Granting the first Super Admin role does not mean participant management, draw, chat moderation, or photo administration screens are complete.
