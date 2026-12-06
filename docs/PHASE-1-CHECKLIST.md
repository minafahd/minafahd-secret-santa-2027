# Phase 1 and Phase 2 Checklist

- [x] Vite + React + TypeScript scaffold
- [x] Tailwind CSS and Arabic RTL layout
- [x] Firebase Web App configuration
- [x] Firebase Hosting deployment
- [x] Firestore created in Production Mode
- [x] Firestore security rules published/configured
- [x] Cloudflare Workers subdomain created
- [x] Cloudflare D1 identity database created
- [x] D1 identity/session schema applied
- [x] Username authentication Worker source added
- [x] Firestore pending-profile rules added to repository
- [ ] Deploy Worker and set runtime secrets
- [ ] Publish updated Firestore rules
- [ ] Configure frontend API URL and authentication screens
- [ ] Test registration, duplicate username/phone, login, logout, and session refresh
- [ ] Verify pending accounts cannot access event features

## Billing
Workers Free and D1 Free only. No payment method, paid plan, Firebase Storage, Firebase Cloud Functions, or Cloudflare R2.

## Security
Registration and authentication must not be considered production-ready until Worker secrets are configured, Firestore rules are published, CI passes, and live tests pass.
