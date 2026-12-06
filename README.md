# Secret Santa 2027

Arabic RTL PWA foundation for St. Mina Church – Shebin El Kom.

## Technology
React, TypeScript, Tailwind CSS, Firebase Authentication, Cloud Firestore, Cloudflare Workers + D1, Firebase Hosting, GitHub.

## Strict no-billing policy
Do not attach a payment card or enable a paid plan, Firebase Storage, Firebase Cloud Functions, or Cloudflare R2. Workers Free and D1 Free are used only within their included quotas. Stop and ask the project owner if any future step requires billing.

## Requirements
- Node.js 20+
- npm
- Firebase CLI for Hosting and Firestore Rules
- Wrangler CLI (included in dev dependencies)

## Local frontend
1. Copy `.env.example` to `.env.local`.
2. Add Firebase Web App client configuration to `.env.local`. These client values are not service-account credentials.
3. Run `npm install`.
4. Run `npm run dev`.
5. Run `npm run build`.

Username registration and login are being implemented through the Cloudflare Worker. The Worker keeps Firebase synthetic auth aliases and provider tokens server-side; the browser receives only an opaque application session token.

## Cloudflare Worker
1. Set `API_ALLOWED_ORIGIN` in `wrangler.toml` to the exact website origin.
2. Run `npm run worker:dev`.
3. Test `GET /health`.
4. Deploy only after confirming the Workers Free plan and no payment method requirement.

## Firebase
1. Create a Firebase project on Spark.
2. Register a Web App. The public client configuration for this app is already recorded in `src/lib/firebase.ts`.
3. Create Firestore in Native mode.
4. Pull the latest repository rules and deploy them: `git pull` then `firebase deploy --only firestore:rules --project secret-santa-2027-badf8`.
5. Build and deploy Hosting: `npm run build` then `firebase deploy --only hosting`.

Do not enable Firebase Storage or Firebase Cloud Functions under the strict no-card policy.

## First Super Admin
See `docs/ADMIN-BOOTSTRAP.md`. Admin roles are server-managed in Cloudflare D1; there is no public self-promotion endpoint. The role schema and `/admin/access` check are implemented, but the full admin dashboard and management endpoints are still pending.

## Security status
Firestore rules deny all client reads/writes in Phase 1. No service-account key is included. Do not loosen rules merely to make the UI work. Implement and test narrow policies feature by feature.

## Current limitations
- Registration should not be tested until the updated Firestore rules are published.
- No cloud image uploads.
- No complete admin dashboard.
- No draw/chat APIs.
- PWA shell is present; production installation and offline behavior need device testing.
