# System Architecture – Secret Santa 2027

## Approved stack
- React + TypeScript + Tailwind CSS (Arabic RTL PWA)
- Firebase Authentication (identity provider)
- Cloud Firestore (application data)
- Cloudflare Workers (trusted API / business logic)
- Firebase Hosting (static frontend hosting)
- GitHub (source control and CI/CD)

## Strict no-billing policy
Do not attach a payment card, enable a paid plan, Firebase Storage, Firebase Cloud Functions, or Cloudflare R2. Any feature requiring one remains disabled until the owner explicitly changes this policy.

## Request flow
1. Browser loads the React PWA from Firebase Hosting.
2. Sensitive application requests go to the Cloudflare Worker over HTTPS.
3. Worker validates Firebase ID token and checks current account status and role.
4. Worker performs narrowly scoped Firestore operations.
5. Browser-side Firestore access is denied in Phase 1.

## Username authentication
Firebase Email/Password does not natively provide username/password login. A Worker-mediated username-to-internal-auth mapping or Firebase Custom Authentication flow must be designed and security-tested before enabling registration. The Worker must never store plaintext passwords or expose synthetic login identifiers to the browser.

## Media constraints
No cloud image upload is enabled in Phase 1. Camera capture, frame composition, and collage preview can run locally with Canvas. A storage provider must be reviewed against the no-card requirement before uploads are enabled.

## Secret draw boundary
Complete matches are server-only. A Worker endpoint returns only the authenticated participant's outgoing assignment. No public query, notification, chat payload, or photo metadata may expose the incoming giver identity.