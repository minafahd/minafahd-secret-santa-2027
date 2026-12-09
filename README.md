# Secret Santa Event Platform

An Arabic RTL, mobile-friendly Secret Santa event platform built with React, TypeScript, Firebase Authentication, Cloud Firestore, Cloudflare Workers, and Cloudflare D1.

This repository is configured as a reusable starting point. Each organization should connect its own Firebase project, Cloudflare account, D1 database, event ID, and hosting domain before deploying.

## Features

- Username-based registration and login. Firebase Authentication stores credentials; synthetic email aliases and provider tokens remain server-side.
- Registration review: approve, reject, suspend, search, filter, and remove participants.
- Separate participant circles for boys and girls.
- Secure draw generation, admin preview, pre-publication swaps, and explicit draw publication.
- Secret pair chats after publication, with an admin moderation view and messages sent as **Santa**.
- Role-based administration: multiple Super Admins, Event Admin, Registration Admin, Circle Admin, Chat Moderator, and a limited Support Admin.
- First-install Super Admin bootstrap with the default username `superadmin` and the public starter password documented below.
- Participant self-service password change and admin-assisted temporary password reset (the latter requires optional Firebase Admin credentials).
- Per-user in-app notification inbox for registration updates, published draws, new secret-chat messages, and admin announcements.
- Optional browser Push Notifications using standards-based Web Push; no Firebase Cloud Messaging or paid add-on required.
- Progressive Web App shell and responsive Arabic RTL UI.

## Technology

| Layer | Technology |
|---|---|
| Frontend | React 18, TypeScript, Vite, Tailwind CSS |
| Authentication | Firebase Authentication (Email/Password provider used internally) |
| Profile document | Cloud Firestore |
| Trusted backend | Cloudflare Worker |
| Private identity, roles, sessions, event data, notification inbox, announcements, push subscriptions | Cloudflare D1 |
| Static hosting | Firebase Hosting |
| CI | GitHub Actions |

## Guides

- [Arabic quick start and first Super Admin setup](docs/QUICK-START-AR.md)
- [First Super Admin bootstrap and default credentials](docs/ADMIN-BOOTSTRAP.md)
- [Architecture](docs/ARCHITECTURE.md)
- [Database schema](docs/DATABASE-SCHEMA.md)

## Before you begin

You need:
- Node.js 20 or newer and npm
- A GitHub account
- A Firebase project
- A Cloudflare account
- Firebase CLI and Wrangler (Wrangler is already included in this repository's dependencies)

The setup below is written for a fresh deployment. Do not reuse the repository owner's Firebase project, Cloudflare account ID, Worker URL, or D1 database. This repository intentionally uses placeholders.

## 1. Get your own copy

Fork the repository or clone it directly:

```bash
git clone https://github.com/minafahd/minafahd-secret-santa-2027.git my-secret-santa
cd my-secret-santa
npm install
```

If you want to publish your own derivative, keep the MIT license notice.

## 2. Create and configure Firebase

1. Create a new Firebase project.
2. Register a **Web App** in Project settings and copy its public web configuration.
3. In **Authentication → Sign-in method**, enable **Email/Password**. The app uses this provider through the Worker; participants still sign in with the username shown in the website.
4. Create the default Cloud Firestore database in Native mode.
5. Keep the project on the plan you intend to use. This project does not require Firebase Storage or Firebase Cloud Functions.

Create a local/production frontend environment file from the example:

```bash
cp .env.example .env.local
```

Fill these values from your Firebase Web App:
- `VITE_FIREBASE_API_KEY`
- `VITE_FIREBASE_AUTH_DOMAIN`
- `VITE_FIREBASE_PROJECT_ID`
- `VITE_FIREBASE_MESSAGING_SENDER_ID`
- `VITE_FIREBASE_APP_ID`

Also set `VITE_APP_TITLE`, `VITE_ORGANIZATION_NAME`, and `VITE_EVENT_YEAR` for your event.

These `VITE_FIREBASE_*` values are public browser configuration, **not** service-account credentials. Never put a service-account JSON key in a Vite environment variable.

## 3. Configure the event ID and Firestore rules

Choose a short event identifier using only letters, numbers, hyphens, and underscores. For example: `youth-secret-santa-2027`.

Set the exact same value in both places:
- `EVENT_ID` in `wrangler.toml`
- `request.resource.data.eventId` in `firestore.rules`

Do not leave `change-this-event-id` in a real deployment. The Worker and Firestore rules must use the same event ID.

The registration policy version is currently `2027-v1` in the Worker and Firestore rules. Keep those values aligned if you customize them.

## 4. Create your Cloudflare D1 database

Login to Cloudflare:

```bash
npx wrangler login
npx wrangler d1 create secret-santa-auth
```

Wrangler prints the new database UUID. Copy it into `wrangler.toml`:
- `database_name`: the database name you created
- `database_id`: the UUID returned by Wrangler
- `binding` must remain `AUTH_DB`
- `migrations_dir` must remain `migrations`

You may uncomment `account_id` if Wrangler cannot determine your account automatically.

The root `migrations/` folder is the canonical migration directory. Apply the complete schema to your new remote database:

```bash
npx wrangler d1 migrations apply secret-santa-auth --remote
```

Replace `secret-santa-auth` with your database name if you chose a different one. The migrations create the identity registry, sessions, admin roles, participant review, circles, draws, chat, and safety constraints.

## 5. Configure and deploy the Worker

Edit `wrangler.toml`:
- `FIREBASE_PROJECT_ID`: your Firebase Project ID
- `EVENT_ID`: the same event ID used in Firestore rules
- `APP_ORIGINS`: comma-separated exact browser origins, normally `https://YOUR_PROJECT_ID.web.app,https://YOUR_PROJECT_ID.firebaseapp.com`
- D1 name and ID as described above

Deploy the Worker once:

```bash
npm run worker:deploy
```

Wrangler prints the Worker URL. Set that URL in `.env.production` (create it from `.env.example`):

```bash
VITE_API_BASE_URL=https://YOUR-WORKER.YOUR-SUBDOMAIN.workers.dev
```

Now add the Worker secrets. Each `wrangler secret put` creates and deploys a new Worker version, so the Worker must exist first. Wrangler prompts for each value:

```bash
npx wrangler secret put FIREBASE_API_KEY
openssl rand -base64 32
npx wrangler secret put INDEX_PEPPER
openssl rand -base64 32
npx wrangler secret put SESSION_ENCRYPTION_KEY

# Generate a private one-time setup key and keep a copy for the admin bootstrap command.
openssl rand -hex 32
npx wrangler secret put INITIAL_ADMIN_SETUP_KEY
```

Use values from your own Firebase project. Keep the two encryption/index keys different and store all generated secrets securely. Losing either key can prevent the Worker from reading its private D1 identity/session data. The setup key must be kept privately so you can enter it once when creating the first Super Admin.

The Worker URL and `APP_ORIGINS` must match your deployment. If you add a custom domain, add its exact origin to `APP_ORIGINS` and redeploy the Worker.



## 6. Deploy Firestore rules and the website

Login to Firebase CLI and deploy the rules:

```bash
npx firebase-tools login
npx firebase-tools deploy --only firestore:rules --project YOUR_FIREBASE_PROJECT_ID
npm run build
npx firebase-tools deploy --only hosting --project YOUR_FIREBASE_PROJECT_ID
```

Replace `YOUR_FIREBASE_PROJECT_ID` with your own Firebase project ID. The repository's `.firebaserc` is a placeholder and must be edited or bypassed with the explicit `--project` option as above.

Open the Firebase Hosting URL and verify that the landing page loads. Test registration and login before inviting participants.

## 7. Create the first Super Admin

Every fresh installation can create the same starter administrator through the guided setup command. This is a one-time owner action, not a public self-promotion API.

**Published starter login:**
- Username: `superadmin`
- Password: `admin12345678`

These credentials are intentionally common and visible in this public repository because this starter project requests a fixed default. Anyone who can read the repository can know them. Change the password before sharing the deployed website with participants. Do not use this default on an internet-facing event without changing it.

1. Confirm that `INITIAL_ADMIN_SETUP_KEY` was added in Step 5 and keep its value privately for this one-time setup command. Never commit the setup key.
2. Complete the Worker and Hosting deployment steps above. Set the **new installation's** Worker URL in `.env.production` as `VITE_API_BASE_URL`.
3. From Cloud Shell at the repository root, run:

   ```bash
   npm run bootstrap:admin
   ```

4. Enter the setup key and the first administrator's profile details when prompted. The command creates the Firebase Authentication account and profile using the documented starter login.
5. The command then starts `scripts/bootstrap-super-admin.sh`. Enter the new D1 database name, the same event ID configured in `wrangler.toml`, and `superadmin`.
6. Confirm that the final D1 result shows `approved`, `super_admin`, and `is_active = 1`.
7. Sign in with the starter login. You may keep the password or change it from **تغيير كلمة المرور**. Strongly recommended: change it before publishing the site link publicly.

The Worker reserves the `superadmin` username for the setup script. The setup key is required to create it, and the Worker refuses to bootstrap it if an active Super Admin already exists. The D1 promotion step writes an audit record. Run this flow only against a new installation with its own Firebase project, Worker, and D1 database.

For an existing installation with an already registered owner, the lower-level `bash scripts/bootstrap-super-admin.sh` command remains available. See [docs/ADMIN-BOOTSTRAP.md](docs/ADMIN-BOOTSTRAP.md).

## 8. Manage additional administrators

After signing in as Super Admin, open **Admin Dashboard → Admin Management** and assign roles to approved participants.

| Role | Main responsibility |
|---|---|
| Super Admin | Full control, including management of other admin roles |
| Event Admin | Registration review, circles, draw, and chat |
| Registration Admin | Participant registration review |
| Circle Admin | Circles and draw preparation |
| Chat Moderator | Read and respond to published Secret Santa chats |
| Support Admin | Search basic participant identity details and reset participant passwords only |

Do not promote someone unless they are trusted to access the data allowed by their role. Chat Moderators and Event Admins can read the participant conversations after a draw is published.

## Optional: admin-assisted password reset

Participants can change their own password after entering their current password. To let an administrator generate a temporary password for another participant, configure a Google Cloud service account with the Firebase Authentication Admin role and store its complete JSON as the Cloudflare Worker secret `FIREBASE_SERVICE_ACCOUNT_JSON`.

Never commit that JSON file. This optional integration is not required for registration, login, draw, or chat.

## Notifications and browser push

The app stores in-app notifications in D1 for registration decisions, published draws, and admin announcements. Super Admin and Event Admin can send an announcement to pending and approved participants. Participants use the bell icon to view recent notifications and mark them as read.

Browser push is optional and requires HTTPS, explicit permission from each participant, and VAPID keys. Generate a key pair with `npm run vapid:generate`. Set the public key as `VAPID_PUBLIC_KEY` in `wrangler.toml` and as `VITE_VAPID_PUBLIC_KEY` in the frontend build environment. Set the private key only with `npx wrangler secret put VAPID_PRIVATE_KEY`; never commit it. The Service Worker displays push messages and opens the site when clicked. If VAPID is not configured, the in-app inbox and automatic notification records still work.

## Local development

1. Copy `.env.example` to `.env.local` and set Firebase Web App values.
2. Copy `.dev.vars.example` to `.dev.vars` and set the Worker secrets for local development.
3. Make sure `wrangler.toml` contains your Firebase project, event ID, and D1 binding.
4. Apply migrations locally and start the Worker:

```bash
npx wrangler d1 migrations apply secret-santa-auth --local
npm run worker:dev
```

5. In a second terminal, keep `VITE_API_BASE_URL=http://127.0.0.1:8787` in `.env.local` and run:

```bash
npm run dev
```

The app uses Firebase's hosted Authentication and Firestore APIs; a local D1 database does not emulate Firebase.

## Security and operations

- All privileged application operations are checked by the Worker. Do not trust a role sent from the browser.
- Firestore rules keep profiles owner-scoped and deny browser access to private collections.
- Firebase provider tokens are held encrypted in D1; browser sessions are opaque random tokens.
- Keep `.env.local`, `.env.production`, `.dev.vars`, service-account JSON, private keys, and random Worker secrets out of Git.
- Back up D1 and review Worker/Firebase quotas before a large event.
- Do not expose the full draw result or export it to participants. Participants should only see their own recipient after publication.

## Cost notes

This codebase avoids Firebase Storage, Firebase Cloud Functions, Firebase Cloud Messaging, and Cloudflare R2. Browser push uses the standard Web Push protocol through the existing Cloudflare Worker and Service Worker. Firebase Hosting, Firebase Authentication, Firestore, Cloudflare Workers, and D1 still have provider quotas and plan terms that can change. Review current limits for your own accounts; do not enable billing or paid features unless you explicitly decide to.

## License

MIT. See [LICENSE](LICENSE).
