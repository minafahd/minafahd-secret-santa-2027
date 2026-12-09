# Database Schema

This is the current implementation schema. Cloud Firestore contains participant profile documents. Cloudflare D1 is the private operational database used by the Worker for identity, roles, registration review, circles, draws, and chats.

## Cloud Firestore

| Path | Purpose | Client access |
|---|---|---|
| `profiles/{uid}` | Participant profile, registration details, consent and initial wishlist | Owner may create a constrained pending profile and read their own profile. Update, list, and delete are denied. |
| All other collections | Reserved for future functionality or server-controlled features | Deny all |

The Firestore rules in this repository must be customized to the same event ID configured in `wrangler.toml`.

## Cloudflare D1

| Table | Purpose |
|---|---|
| `identity_map` | Unique normalized username, keyed phone hash, synthetic Firebase Auth email alias, and account state |
| `app_sessions` | Hash of the opaque app session token and AES-GCM encrypted Firebase token bundle |
| `auth_attempts` | Rate-limit counters for authentication attempts |
| `admin_roles` | Server-managed role per UID and event |
| `admin_role_audit` | Admin role grant/revoke history |
| `participant_profiles` | Private index used by the admin registration dashboard |
| `participant_status_audit` | Participant approval, rejection, and suspension history |
| `circles` | Gender-specific Secret Santa circles, draw status, and publication timestamp |
| `circle_members` | Members assigned to circles |
| `secret_assignments` | Private giver-to-receiver assignment rows |
| `circle_audit` | Circle creation, draw, swap, publication, and deletion audit |
| `secret_messages` | Messages belonging to one giver/receiver assignment thread |
| `d1_migrations` | Wrangler D1 migration history |

## Important relationships and constraints

- Firebase Auth UID is the participant identifier shared by Firestore and D1.
- `identity_map.uid` corresponds to `participant_profiles.uid`.
- `app_sessions.uid` references `identity_map.uid`; deleting an identity removes its sessions through the foreign key.
- `admin_roles` is keyed by `(uid,event_id)`; one account has at most one role per event.
- A participant cannot be added to more than one active circle in the same event.
- `secret_assignments` has one row per giver and a unique receiver per circle; self-assignment is prohibited.
- The `published_at` timestamp is the security boundary for participant-visible results and pair chat.
- A message is associated with its circle and giver key; the receiver UID is also stored for access checks.
- Every administrative role grant/revoke is recorded with actor, target, reason, and timestamp.

## Migration layout

The canonical migrations directory is the repository-root `migrations/` folder configured in `wrangler.toml`:
- `0000_core_auth.sql`
- `0001_admin_roles.sql`
- `0002_participant_review.sql`
- `0003_circles_and_draw.sql`
- `0004_publish_draw_chat_admin.sql`
- `0005_single_circle_and_delete.sql`
- `0006_admin_roles_index.sql`

Apply with:

```bash
npx wrangler d1 migrations apply YOUR_D1_DATABASE_NAME --remote
```

Do not manually apply the same SQL a second time after Wrangler has recorded its migration.


## Migration 0008: notifications and push

- `event_announcements`: administrator-authored announcements for one event.
- `notifications`: per-user inbox rows, including type, title, body, creation time, and read time. Notification access is scoped to the owner by the Worker.
- `push_subscriptions`: browser push endpoint and encryption keys associated with one account. The endpoint is unique within an event, and expired endpoints are removed after push provider 404/410 responses.
- Migration 0008 retires the unused `photo_admin` role while preserving other roles and the `admin_role_audit` history.
