# Per-Installation Readiness Checklist

Use this checklist for each new organization or event deployment. A checked item means the feature/code exists in the repository; it does not mean it has already been deployed in your own Firebase or Cloudflare accounts.

## Implemented in this repository

- [x] React + TypeScript + Arabic RTL responsive frontend
- [x] Username registration and login through Firebase Authentication REST API in the Worker
- [x] Private identity/session registry and rate limiting in D1
- [x] Firestore owner-scoped profile rules
- [x] Registration review and participant status management
- [x] Server-managed admin roles and role audit
- [x] Separate circles for boys and girls
- [x] Secure draw generation, preview, pre-publication swap, and publication
- [x] Participant-only outgoing result visibility after publication
- [x] Pair chat after publication
- [x] Admin chat review and messages displayed as Santa
- [x] Participant removal with published-draw safety checks
- [x] Participant self-service password change
- [x] Optional admin-assisted temporary password reset via Firebase Admin service account
- [x] Root D1 migration set and first Super Admin bootstrap script
- [x] GitHub Actions typecheck, Worker syntax check, and frontend build

## Required for each new installation

- [ ] Create a new Firebase project and Web App
- [ ] Enable Firebase Authentication Email/Password provider
- [ ] Create the default Firestore database
- [ ] Set Firebase Web App values in the Vite environment file
- [ ] Create a Cloudflare Worker and D1 database
- [ ] Set `FIREBASE_PROJECT_ID`, `EVENT_ID`, `APP_ORIGINS`, and the D1 UUID in `wrangler.toml`
- [ ] Set Worker secrets: `FIREBASE_API_KEY`, `INDEX_PEPPER`, and `SESSION_ENCRYPTION_KEY`
- [ ] Apply the root D1 migrations to the intended remote database
- [ ] Deploy the Worker and confirm `GET /health`
- [ ] Configure the production frontend API URL
- [ ] Deploy Firestore rules and Firebase Hosting
- [ ] Register the owner account and run `bash scripts/bootstrap-super-admin.sh`
- [ ] Confirm the first account shows `approved`, `super_admin`, and `is_active = 1`
- [ ] Test registration, login/logout, registration approval, circle creation, draw, publication, participant view, and both chat roles
- [ ] Test the site on mobile and desktop
- [ ] Configure an appropriate backup and recovery process for D1
- [ ] Review provider quotas, privacy notice, consent text, and event rules

## Billing and security

- Do not enable Firebase Storage, Firebase Cloud Functions, or Cloudflare R2 just to run the core app.
- Review current provider quotas and plan requirements before deployment.
- Never commit `.env.local`, `.env.production`, `.dev.vars`, service-account JSON, private keys, passwords, or Worker secrets.
- Do not expose the full draw or add public role/self-promotion endpoints.
