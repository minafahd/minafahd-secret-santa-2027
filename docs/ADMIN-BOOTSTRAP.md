# First Super Admin Bootstrap

## Starter account

A fresh installation can create its first administrator with the guided script:

| Field | Starter value |
|---|---|
| Username | `superadmin` |
| Password | `admin12345678` |

The credentials are intentionally fixed and committed to this public repository at the user's request. Anyone who can read the repository can know them. This is a convenience bootstrap, not a secure long-term password. Change it before sharing the new website with participants.

## Before running the bootstrap

Complete the normal deployment for a **new, separate installation**:

- Create a new Firebase project and Web App.
- Enable Firebase Authentication Email/Password and create Firestore.
- Create a new Cloudflare D1 database and configure the new Worker in `wrangler.toml`.
- Set `EVENT_ID`, `FIREBASE_PROJECT_ID`, `APP_ORIGINS`, and the D1 database name/ID for this installation.
- Apply all migrations to the new D1 database.
- Deploy the Worker and Hosting site.
- Set the new Worker URL in `.env.production` as `VITE_API_BASE_URL`.

Never point this setup script at the existing live event's Firebase project, Worker, or D1 database. Use separate resources for the new website.

## Add the one-time setup secret

Generate a private setup key and add it to this installation's Worker:

```bash
openssl rand -hex 32
npx wrangler secret put INITIAL_ADMIN_SETUP_KEY
```

Copy the generated value into Wrangler's prompt and keep it private. It is not the user's login password; it only authorizes the initial creation request for the reserved `superadmin` username. Do not put it into GitHub or source files.

## Create and promote the account

From Cloud Shell, in the project root:

```bash
npm run bootstrap:admin
```

The script prompts for:
- the private `INITIAL_ADMIN_SETUP_KEY`;
- administrator full name, Egyptian mobile number, date of birth, and gender;
- a short profile note and explicit consent confirmation.

It then:
1. calls the new Worker registration endpoint with the reserved username `superadmin` and the published starter password;
2. creates the Firebase Authentication account and its initial Firestore profile;
3. starts `scripts/bootstrap-super-admin.sh`;
4. promotes the new account to approved + `super_admin` in the new D1 database and writes an audit record.

When the second script prompts, enter:
- the D1 database name from the new `wrangler.toml`;
- the exact `EVENT_ID` from that file;
- the username `superadmin`.

Verify the last SQL result shows:

| Field | Expected |
|---|---|
| username | `superadmin` |
| registration_status | `approved` |
| role | `super_admin` |
| is_active | `1` |

If account creation succeeds but the D1 promotion step fails, rerun `bash scripts/bootstrap-super-admin.sh` and complete that step. Do not rerun the registration command because the username is already reserved and created.

## Important safeguards

- Normal public registration cannot claim the reserved username `superadmin`; the one-time setup key is required.
- The Worker refuses to create the starter account if an active Super Admin already exists for the event.
- The setup key is private and never stored in the repository.
- The starter login itself is public by design; change the password before the website is open to participants.
- The script does not modify any other Firebase project, Worker, or D1 database. Confirm your deployment target carefully.

## Existing installation

For an existing installation where an owner account is already registered, use:

```bash
bash scripts/bootstrap-super-admin.sh
```

This lower-level script only promotes the specified already-registered account. It does not create a Firebase Authentication account.

## After setup: administrators

A Super Admin can use **Admin Dashboard → إدارة المشرفين** to assign roles to approved participants:

| Role | Access |
|---|---|
| `super_admin` | Full control; multiple Super Admins are allowed |
| `event_admin` | Participant review, circles, draws, and chats |
| `registration_admin` | Registration review and password resets |
| `circle_admin` | Circles and draw management |
| `chat_moderator` | Published participant chats |
| `support_admin` | Search basic participant details and reset participant passwords only |

A Super Admin can revoke another Super Admin only when at least one other active Super Admin remains. An account cannot revoke its own role from the panel.

## Password reset setup

Participant password reset requires a Google Cloud service account with Firebase Authentication Admin permissions. Configure its JSON as the Worker secret `FIREBASE_SERVICE_ACCOUNT_JSON`. Never commit the service-account JSON. Support Admin can reset participant accounts only; it cannot reset administrator accounts or change roles.
