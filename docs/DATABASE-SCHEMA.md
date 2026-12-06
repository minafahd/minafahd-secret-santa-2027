# Firestore Data Model (Phase 1 design)

All event-specific documents include eventId. Use Firebase Auth UID for profile IDs and server timestamps for audit-sensitive timestamps.

| Collection | Document ID | Main fields |
|---|---|---|
| events | eventId | name, year, status, createdAt |
| profiles | uid | eventId, username, usernameNormalized, fullName, phone, birthDate, gender, registrationStatus |
| usernameIndex | normalized username | uid, internalAuthRef; server-only |
| phoneIndex | keyed hash | uid; server-only |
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

## Trusted API constraints
- Unique normalized username per event.
- Unique normalized phone per event.
- One circle membership per participant per event.
- One outgoing and one incoming match per participant per draw.
- No self-match.
- Giver and receiver must belong to the same circle.
- Draw approval only after full permutation validation.
- No client read/write to match records.