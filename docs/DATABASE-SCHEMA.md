# Firestore and D1 Data Model

All event-specific Firestore documents include `eventId`. Firebase Auth UID is the participant identifier.

## Cloud Firestore
| Collection | Document ID | Main fields |
|---|---|---|
| events | eventId | name, year, status, createdAt |
| profiles | uid | eventId, uid, username, fullName, phone, birthDate, gender, registrationStatus, initialWishlist, consentAccepted, policyVersion, timestamps |
| userConsents | consentId | eventId, uid, policyVersion, acceptedAt |
| adminRoles | uid | eventId, role, permissions |
| wishlists | uid | eventId, uid, updatedAt |
| wishlistItems | itemId | eventId, uid, title, description, externalUrl, estimatedPrice |
| circles | circleId | eventId, name, gender, status |
| circleMembers | membershipId | eventId, circleId, uid, joinedAt |
| drawSessions | drawId | eventId, circleId, status, version, approvedAt |
| matches | matchId | eventId, drawId, giverUid, receiverUid; server-only |
| chats | chatId | eventId, drawId, participantUids, status |
| messages | messageId | chatId, senderUid, text, createdAt, readAt |
| notifications | notificationId | eventId, recipientUid, type, text, readAt |
| photos | photoId | eventId, uploaderUid, moderationStatus, futureStorageRef |
| photoFrames | frameId | eventId, title, frameConfig |
| collages | collageId | eventId, title, layout, selectedPhotoIds |
| announcements | announcementId | eventId, title, body, audience, publishedAt |
| auditLogs | logId | eventId, actorUid, action, targetType, targetId, createdAt |
| eventSettings | eventId | registrationOpen, drawLocked, galleryVisibility |

## Cloudflare D1 (private identity infrastructure)
| Table | Purpose |
|---|---|
| identity_map | Unique normalized username and keyed phone hash; stores the private synthetic Firebase Auth alias and account state |
| app_sessions | Hashed opaque app session token plus AES-GCM encrypted Firebase ID/refresh token bundle |
| auth_attempts | Rate-limit counters for registration and login |

D1 is private to the Worker and is not exposed to the browser. The full event application remains in Firestore.

## Trusted API constraints
- Unique normalized username and unique phone hash are enforced by D1 unique indexes.
- Firebase synthetic auth email aliases are random and never returned to the client.
- Passwords are never stored by this app.
- A session token is opaque; Firebase ID/refresh tokens remain encrypted and server-side.
- New Firestore profiles can only be created as pending and only for their own Firebase UID.
- No client read/write access to matches, chats, admin roles, or audit logs.
- One circle membership per participant per event.
- One outgoing and one incoming match per participant per draw.
- No self-match.
- Giver and receiver must belong to the same circle.
- Draw approval only after full permutation validation.
