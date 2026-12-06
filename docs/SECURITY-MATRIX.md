# Security Matrix

| Capability | Participant | Registration Admin | Circle Admin | Chat Moderator | Photo Admin | Super Admin |
|---|---|---|---|---|---|---|
| Read own profile | Yes | Scoped | Scoped | Scoped | Scoped | Yes |
| Approve registrations | No | Yes | No | No | No | Yes |
| Manage circles | No | No | Yes | No | No | Yes |
| Read full draw | No | No | Pre-approval only if granted | No | No | Audited break-glass |
| Read own outgoing assignment | Yes | No | No | No | No | Audited support only |
| Moderate chat | No | No | No | Yes | No | Yes |
| Moderate photos | Own permitted uploads | No | No | No | Yes | Yes |
| Manage admin roles | No | No | No | No | No | Yes |

## Enforcement
- UI checks are not security controls.
- Worker validates Firebase ID token on every protected request.
- Worker reads current role/status from trusted server-side data.
- Firestore client rules default-deny in Phase 1.
- Never expose service account credentials or Admin SDK secrets to the browser.
- Match records are server-only; no participant-readable mirror of the full draw.
- Audit logs record actor, action, target, event, timestamp, and outcome.
- Chat moderator access is disclosed to participants and audited.