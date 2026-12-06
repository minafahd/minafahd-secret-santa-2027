# System Architecture – Secret Santa 2027

## Approved stack
- React + TypeScript + Tailwind CSS (Arabic RTL PWA)
- Firebase Authentication (password credential provider; synthetic auth identifiers are generated and retained only on the server)
- Cloud Firestore (event profile and application documents)
- Cloudflare Workers (trusted API / business logic)
- Cloudflare D1 (private username/phone uniqueness index, sessions, and rate-limit counters)
- Firebase Hosting (static frontend hosting)
- GitHub (source control and CI/CD)

## Strict no-billing policy
The deployment uses Workers Free and D1 Free only. Do not attach a payment card, enable a paid plan, Firebase Storage, Firebase Cloud Functions, Cloudflare R2, or any other paid feature. If a later feature requires one, stop and ask the project owner.

## Request flow
1. Browser loads the React PWA from Firebase Hosting.
2. Browser sends auth and protected application requests to the Cloudflare Worker over HTTPS.
3. Worker resolves the submitted username through the private D1 identity registry.
4. Worker talks to Firebase Authentication over the official Identity Toolkit REST API using a server-generated synthetic email alias. The alias, Firebase ID token, and refresh token are never returned to the browser.
5. Worker stores a hash of a random opaque app session token and an AES-GCM encrypted Firebase token bundle in D1.
6. Authenticated Firestore profile reads and writes use the Firebase ID token held only by the Worker.
7. Firestore rules permit a participant to create and read only their own pending profile. All other collections remain deny-by-default until their feature-specific policies are implemented.

## Username authentication
Firebase Email/Password does not natively provide username/password login. The Worker creates a cryptographically random internal auth email alias at registration, stores the alias only in D1, and resolves usernames server-side for login. Passwords are sent over HTTPS to Firebase Authentication and are never stored by this application. The Worker never returns the synthetic email or Firebase tokens to the browser.

Phone ownership is not verified because OTP/SMS is prohibited. The phone number is therefore a contact field and uniqueness constraint, not proof of identity.

## D1 data
- `identity_map`: unique normalized username, keyed phone hash, private Firebase auth alias, and account availability.
- `app_sessions`: opaque session-token hash and encrypted Firebase token bundle.
- `auth_attempts`: coarse per-IP/per-username login and registration rate limits.

D1 is not the event database; Firestore remains the event data store. D1 is limited to identity lookup and session infrastructure.

## Media constraints
No cloud image upload is enabled. Camera capture, frame composition, and collage preview can run locally with Canvas. Storage must be reviewed against the no-card requirement before uploads are enabled.

## Secret draw boundary
Complete matches are server-only. Participants must never read the `matches` collection. A Worker endpoint will return only the authenticated participant's outgoing assignment. No public query, notification, chat payload, or photo metadata may expose the incoming giver identity.
