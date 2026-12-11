# Security Specification (`security_spec.md`)

## 1. Data Invariants
1. **Strict Ownership Isolation**: Every `UserProfile` document at `/users/{userId}` and every `SavedAnalysis` document at `/analyses/{analysisId}` belongs strictly to the authenticated, email-verified user matching `request.auth.uid`.
2. **No Cross-User Queries or PII Leakage**: Listing `/users` is strictly denied (`allow list: if false`). Listing `/analyses` is enforced rule-side (`resource.data.ownerId == request.auth.uid`) so unauthenticated or cross-tenant queries are always rejected.
3. **Immutable Identity & Audit Timestamps**: `uid`, `id`, `ownerId`, and `createdAt` cannot be modified after creation; `createdAt` and `updatedAt` must equal `request.time`.
4. **Strict Payload Bounding**: All document IDs match `^[a-zA-Z0-9_\-]+$` (<= 128 chars), and all string fields enforce exact `maxLength` limits matching `firebase-blueprint.json`. No shadow keys are permitted (`hasAll` + `hasOnly` on create; `affectedKeys().hasOnly(...)` on update).

## 2. The "Dirty Dozen" Adversarial Payloads
1. **Unauthenticated Read/Write**: Any operation on `/users/{uid}` or `/analyses/{id}` with `request.auth == null` -> `PERMISSION_DENIED`.
2. **Unverified Email Spoof**: Signed-in user with `email_verified: false` attempting to create/read/update `/users/{uid}` or `/analyses/{id}` -> `PERMISSION_DENIED`.
3. **Cross-User Profile Snooping**: Verified user `userB` calling `get` on `/users/userA` -> `PERMISSION_DENIED`.
4. **Users Collection Enumeration**: Any user calling `list` on `/users` -> `PERMISSION_DENIED`.
5. **OwnerId Spoofing on Create**: Verified `userA` creating `/analyses/a1` with `ownerId: "userB"` -> `PERMISSION_DENIED`.
6. **Shadow / Ghost Field Injection on Create**: Creating `/analyses/a1` with valid fields plus extra key `isAdmin: true` -> `PERMISSION_DENIED`.
7. **Shadow / Ghost Field Injection on Update**: Updating `/analyses/a1` with `title: "Updated"` and extra key `extraHack: 1` -> `PERMISSION_DENIED`.
8. **Immutable Field Tampering**: Updating `/analyses/a1` to change `ownerId` or `createdAt` -> `PERMISSION_DENIED`.
9. **Client-Forged Timestamp**: Creating `/analyses/a1` with a hardcoded past `createdAt` instead of `serverTimestamp()` (`request.time`) -> `PERMISSION_DENIED`.
10. **Path ID Poisoning**: Creating `/analyses/bad$id..with.dots` or a 200-char document ID -> `PERMISSION_DENIED`.
11. **Oversized Field / Denial-of-Wallet**: Creating `/analyses/a1` with `businessQuestion` length > 1000 chars or `title` > 200 chars -> `PERMISSION_DENIED`.
12. **Unscoped List Query**: Verified `userA` calling `list` on `/analyses` without `where('ownerId', '==', 'userA')` -> `PERMISSION_DENIED`.
