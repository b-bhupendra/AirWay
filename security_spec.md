# TimeOut: Warthog — Firestore Security Specification

## Collections & Access Matrix

### 1. `/leaderboard/{scoreId}` (`PilotScore`)
- **Document ID**: Strictly `{uid}_{mode}` (`^[a-zA-Z0-9_-]+$`, max 128 chars).
- **PII Policy**: Contains ZERO PII (no email, phone, or real name). Only public pilot callsign and gameplay statistics.
- **Read (`get`)**: Allowed if `resource.data.isPublic == true` OR the requester is the authenticated owner (`resource.data.uid == request.auth.uid`).
- **List (`list`)**: Allowed only for documents where `resource.data.isPublic == true` (clients must pass `where('isPublic', '==', true)` and `limit(50)`).
- **Create**: Allowed only for verified authenticated users (`request.auth.token.email_verified == true`) where `scoreId == request.auth.uid + '_' + request.resource.data.mode`, `uid == request.auth.uid`, full schema & bounds pass, and `createdAt == request.time` & `updatedAt == request.time`.
- **Update**: Owner-only (`resource.data.uid == request.auth.uid`). Immutable fields (`uid`, `mode`, `createdAt`) cannot change. `updatedAt == request.time`. Allowed mutable keys strictly bounded via `affectedKeys().hasOnly(...)`.
- **Delete**: Owner-only (`resource.data.uid == request.auth.uid`).

### 2. `/pilotProfiles/{userId}` (`PilotProfile`)
- **Document ID**: Firebase Auth UID (`userId`).
- **Read (`get`)**: Strictly owner-only (`isOwner(userId)`).
- **List (`list`)**: Denied (`false`) — prevents enumerating player profiles.
- **Create**: Strictly owner-only, full schema validation, `uid == request.auth.uid`, `createdAt == request.time`, `updatedAt == request.time`.
- **Update**: Strictly owner-only, immutable `uid` & `createdAt`, `updatedAt == request.time`, strict `affectedKeys().hasOnly(...)`.
- **Delete**: Strictly owner-only.

### 3. Default Catch-All (`/{document=**}`)
- Explicitly denies all read and write access to any unlisted path (`allow read, write: if false;`).
