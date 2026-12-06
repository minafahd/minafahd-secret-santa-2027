# First Super Admin Bootstrap

This project intentionally has no public endpoint that lets a participant promote themselves to an admin. The first Super Admin is created by the trusted project owner through Cloudflare D1.

## Prerequisites

- The Firebase project, Worker, and D1 database are configured for this installation.
- All migrations in the root `migrations/` directory are applied to the remote D1 database.
- The Worker is deployed and the website is published.
- The owner has completed a normal registration through the website.
- The operator is logged in to the correct Cloudflare account with Wrangler.

## Step 1: Register the owner normally

1. Open the deployed website.
2. Register the owner's account with a unique username and a strong password.
3. Complete all required profile details and submit the registration.
4. Keep the username. The account will initially have registration status `pending`.

Do not use a password included in source code, chat, screenshot, terminal history, or a GitHub issue.

## Step 2: Confirm the deployment settings

Check these values before running the script:

- `wrangler.toml → EVENT_ID`
- `firestore.rules → request.resource.data.eventId`
- `wrangler.toml → database_name` and `database_id`

The event ID in the Worker and Firestore rules must be identical. The D1 database must have the root migrations applied.

## Step 3: Run the one-time bootstrap script

From the repository root:

```bash
npx wrangler login
bash scripts/bootstrap-super-admin.sh
```

The script asks for:
- D1 database name
- Event ID
- The registered owner's username

It validates the input format, then executes a remote D1 SQL command. It does not ask for or access the account password.

The script performs the following actions:
1. Confirms the username belongs to an active identity in this event.
2. Records the initial approval in `participant_status_audit` and approves the owner in the private D1 participant index.
3. Creates the `super_admin` role with the owner UID as both target and granting actor.
4. Writes the initial grant to `admin_role_audit`.
5. Prints a final result row for verification.

The script deliberately creates the first Super Admin only when no active Super Admin exists for that event. If one already exists, the script does not create a second bootstrap administrator.

## Step 4: Verify login

The final SQL output should show:

| Field | Expected value |
|---|---|
| username | The owner username entered in the script |
| registration_status | `approved` |
| role | `super_admin` |
| is_active | `1` |

Sign out of the website and sign in again. The account should open the Admin Dashboard.

## After bootstrap: grant other roles

Use **Admin Dashboard → Admin Management** while signed in as Super Admin. Only approved participants can be granted a role.

| Role | Scope |
|---|---|
| `super_admin` | Full control; first role is created only through trusted D1 bootstrap |
| `event_admin` | Participant review, circles, draw, and chat |
| `registration_admin` | Registration review |
| `circle_admin` | Circles and draw management |
| `chat_moderator` | Read and reply to published participant chats |

The browser does not write role data and cannot request its own promotion. The Worker checks the caller's role on every admin endpoint.

## Troubleshooting

- **No final row:** the username may not have completed registration, may be misspelled, or may belong to a different event ID.
- **No admin dashboard after bootstrap:** verify that the final result shows `super_admin` and `is_active = 1`, then sign out and sign back in.
- **Migration error:** check that `wrangler.toml` points to the intended D1 database and that the root `migrations/` directory is configured.
- **An active Super Admin already exists:** use the existing Super Admin's Admin Management screen to grant additional roles. Do not rerun first-admin bootstrap to bypass role management.

## Security

- Do not add a public self-promotion endpoint.
- Do not place passwords, service-account JSON, Firebase ID tokens, or Cloudflare secrets in Git.
- D1 is private to the Worker. Do not grant browser access to `admin_roles` or the audit tables.
- Keep the owner password in a password manager and enable appropriate account security on the provider accounts.
