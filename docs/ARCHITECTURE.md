# System Architecture

## Components

- **Frontend:** React + TypeScript + Vite + Tailwind CSS, Arabic RTL and mobile-friendly.
- **Authentication:** Firebase Authentication Email/Password provider accessed through the Worker. Participants enter a username; the Worker resolves it to an internal synthetic email alias.
- **Profile document:** Cloud Firestore stores the participant profile document at `profiles/{uid}`.
- **Trusted backend:** Cloudflare Worker validates sessions and performs every privileged operation.
- **Private database:** Cloudflare D1 stores the username/phone identity index, encrypted sessions, rate limits, admin roles, registration review, circles, assignments, audit records, secret chat messages, in-app notifications, announcement history, and browser push subscriptions.
- **Hosting:** Firebase Hosting serves the built frontend.
- **Notifications:** D1-backed in-app inbox, admin announcements, and opt-in browser Web Push through the existing Service Worker and Worker Web Crypto (VAPID + aes128gcm).
- **CI:** GitHub Actions runs TypeScript checks, Worker syntax checks, notification migration/Web Push tests, and the Vite production build.

## Request flow

1. Browser loads the static React app from Firebase Hosting.
2. Browser sends login, registration, and protected requests to the configured Worker URL.
3. The Worker resolves a participant username through the private D1 `identity_map`.
4. The Worker uses Firebase Authentication's REST API with a synthetic email alias. Passwords are sent to Firebase over HTTPS and are not stored by this application.
5. The Worker stores a hash of a random opaque application session token and an AES-GCM encrypted Firebase ID/refresh-token bundle in D1.
6. Firestore profile reads/writes and all privileged data operations are handled by the Worker.
7. The Worker derives roles from `admin_roles`; it never trusts a role value supplied by the browser.
8. Notifications are stored in D1 and returned only to their owner. Registration status changes, non-test draw publication, new private chat messages, and admin announcements create targeted inbox notifications.
9. Browser push subscriptions are stored against one account. The Worker encrypts push payloads using Web Push and signs VAPID requests; the Service Worker displays and opens them.

## Data boundaries

- Firestore browser rules permit a participant to create and read only their own constrained profile document. Profile listing, updating, deletion, all admin data, draw data, chats, and audit data are denied to browser clients.
- D1 is bound to the Worker as `AUTH_DB`. It is not queried directly by the browser.
- Complete draw assignments are private. A participant API response exposes only that participant's outgoing assignment after publication.
- Each participant can belong to only one active circle in the event. Draw generation enforces a no-self-match permutation.
- Participant chat access is restricted to the two participants in that assignment and is only enabled after the circle is published. Authorized chat admins have a separate read/send API.

## Configuration

Each deployment must set its own:
- Firebase project ID and Web App configuration.
- Cloudflare account, Worker name, D1 database name and UUID.
- Worker `EVENT_ID`.
- Allowed website origins in `APP_ORIGINS`.
- Firebase Web API key, `INDEX_PEPPER`, and `SESSION_ENCRYPTION_KEY` as Worker secrets.

The event ID in `wrangler.toml` must match the event ID condition in `firestore.rules`. Frontend API and Firebase Web App values are supplied using Vite environment variables. For browser push, generate a VAPID pair with `npm run vapid:generate`, set the public key as `VAPID_PUBLIC_KEY` in Worker vars and `VITE_VAPID_PUBLIC_KEY` in the frontend build, and store the private key only as the Worker secret `VAPID_PRIVATE_KEY`. Push requires HTTPS and explicit browser permission.

## Admin trust model

- The first Super Admin is created by `npm run bootstrap:admin`: the reserved `superadmin` registration requires the private `INITIAL_ADMIN_SETUP_KEY`, then the trusted owner promotes it through remote D1.
- The public starter password is `admin12345678`; it is intentionally common and must be changed before inviting participants.
- Super Admin and Event Admin can send event announcements. Participants see announcements and automatic registration/draw updates in their own inbox.
- Browser push is opt-in per device. Logging out removes that device subscription from the current account.
- Additional Super Admins and scoped roles are assigned through the Admin Dashboard by a Super Admin. The last active Super Admin cannot be revoked.
- `support_admin` can search a limited participant identity list and reset participant passwords only; it cannot manage registration decisions, circles, chats, or roles.
- There is no public self-promotion endpoint.
- Role changes are recorded in `admin_role_audit`.

## External services and cost boundaries

The app does not initialize Firebase Storage, Firebase Cloud Functions, or Cloudflare R2. Hosting, Authentication, Firestore, Workers, and D1 quotas and terms are controlled by the providers and should be checked before each event.
