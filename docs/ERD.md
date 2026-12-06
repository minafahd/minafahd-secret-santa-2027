# Logical ERD

```mermaid
erDiagram
  EVENTS ||--o{ PROFILES : includes
  EVENTS ||--o{ CIRCLES : defines
  PROFILES ||--o{ USER_CONSENTS : accepts
  PROFILES ||--o| WISHLISTS : owns
  WISHLISTS ||--o{ WISHLIST_ITEMS : contains
  CIRCLES ||--o{ CIRCLE_MEMBERS : contains
  PROFILES ||--o{ CIRCLE_MEMBERS : joins
  EVENTS ||--o{ DRAW_SESSIONS : schedules
  DRAW_SESSIONS ||--o{ MATCHES : contains
  PROFILES ||--o{ MATCHES : giver
  PROFILES ||--o{ MATCHES : receiver
  DRAW_SESSIONS ||--o{ CHATS : enables
  CHATS ||--o{ MESSAGES : contains
  PROFILES ||--o{ NOTIFICATIONS : receives
  EVENTS ||--o{ PHOTOS : collects
  EVENTS ||--o{ ANNOUNCEMENTS : publishes
  PROFILES ||--o{ AUDIT_LOGS : actor
```

Firestore is document-oriented: these are logical relationships, not SQL joins. Event-scoped documents include eventId. Avoid duplicating secret match relationships into participant-readable documents.