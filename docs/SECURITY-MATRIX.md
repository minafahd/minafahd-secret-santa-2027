# Security Matrix

The Worker is the security boundary. Frontend visibility alone is not an authorization control.

| Capability | Participant | Support Admin | Registration Admin | Circle Admin | Chat Moderator | Event Admin | Super Admin |
|---|---|---|---|---|---|---|
| Read own profile | Yes | Yes | Yes | Yes | Yes | Yes | Yes |
| Review registrations | No | No | Yes | No | No | Yes | Yes |
| Approve/reject/suspend participants | No | No | Yes | No | No | Yes | Yes |
| Reset a participant password | No | Yes | Yes | No | No | Yes | Yes |
| Delete participants (subject to draw protections) | No | No | Yes | No | No | Yes | Yes |
| Manage circles and members | No | No | No | Yes | No | Yes | Yes |
| Generate, preview, and swap draw | No | No | No | Yes | No | Yes | Yes |
| Publish draw | No | No | No | Yes | No | Yes | Yes |
| Read own outgoing assignment after publication | Yes | No | No | No | No | No | No |
| Read/send in own published pair chat | Own pair only | No | No | No | Admin chat view | Admin chat view |
| Read published participant chats | No | No | No | No | Yes | Yes | Yes |
| Send a message as Santa | No | No | No | No | Yes | Yes | Yes |
| Grant/revoke admin roles | No | No | No | No | No | No | Yes |
| Read own notification inbox / manage own browser push | Yes | Yes | Yes | Yes | Yes | Yes | Yes |
| Send event-wide announcements | No | No | No | No | No | Yes | Yes |

## Important implementation notes

- The first Super Admin is created by the trusted owner with `npm run bootstrap:admin`; registration of reserved `superadmin` requires the private Worker setup secret. No public self-promotion endpoint exists.
- The starter credentials `superadmin` / `admin12345678` are public by design in this starter repo; change the password before inviting participants.
- Multiple Super Admins may exist. A Super Admin cannot revoke their own role, and the Worker blocks revoking the last active Super Admin.
- Support Admin can only search limited participant identifiers and reset participant passwords; it cannot reset administrator accounts or manage any other feature.
- Additional roles are granted from Admin Dashboard → Admin Management, by a Super Admin only.
- Circle Admin, Event Admin, and Super Admin can access the admin draw preview. Treat this as highly sensitive data.
- Participant result and chat APIs require a published circle. Participants only receive their own outgoing recipient.
- Chat Moderators, Event Admins, and Super Admins can read published pair chats. The UI informs participants that authorized administrators may review the conversations.
- Admin-assisted participant password reset generates a temporary password and invalidates app sessions. It requires the optional Firebase Admin service-account secret.
- The Worker validates the opaque application session using D1 and refreshes the encrypted Firebase token bundle when needed. Firebase tokens are not returned to the browser.
- Notification reads and read acknowledgements are scoped to the signed-in UID and event.
- Push subscriptions are tied to the authenticated UID; endpoint ownership is unique per event. Logging out removes the current browser endpoint from that account.
- VAPID private keys stay in Worker Secrets. The browser receives only the public application server key. Push subscriptions are accepted only over HTTPS from supported browser push services.
- Firestore rules restrict client profile access and deny access to other collections.
- Admin role grants/revocations and participant status changes are written to their respective audit tables.
- Never place service-account credentials, Firebase tokens, Cloudflare secrets, or private user passwords in browser code or Git. The documented starter password is a deliberate public exception and must be changed before participants use the site.
