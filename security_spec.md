# Security Specification — Bhavik & Rashmi Room Allotment

## Data Invariants
1. All Firestore documents live under `/events/{eventId}` and are strictly private to the event `ownerId`, verified bootstrapped admin (`sagarnahar@gmail.com` with `email_verified == true`), or explicitly registered members in `/events/{eventId}/members/{uid}`.
2. Every document ID path variable must match `^[a-zA-Z0-9_\-]+$` and be at most 128 characters.
3. No unauthenticated or blanket `isSignedIn()` reads are permitted on any collection containing guest names or phone numbers (`rooms`).
4. Every write requires `request.auth != null` and `request.auth.token.email_verified == true`.
5. `ownerId` and `createdAt` are immutable after document creation. `createdAt == request.time` on create; `updatedAt == request.time` on create and update.
6. Every room's `guests` array is bounded to at most 20 entries and validated structurally on the first entry when non-empty.
7. Every string and numeric field has explicit type and boundary validation matching `firebase-blueprint.json`.

## The "Dirty Dozen" Attack Payloads
1. **Unauthenticated read of rooms**: GET `/events/bhavik-rashmi-2026/rooms/r1` without auth → `PERMISSION_DENIED`.
2. **Unverified email write**: CREATE room with `email_verified: false` matching admin email → `PERMISSION_DENIED`.
3. **Cross-tenant read**: Signed-in non-member tries LIST `/events/bhavik-rashmi-2026/rooms` → `PERMISSION_DENIED`.
4. **Shadow field injection**: CREATE room with extra field `{ isAdmin: true }` → `PERMISSION_DENIED`.
5. **Owner spoofing**: CREATE event with `ownerId: "victim-uid"` when caller is `"attacker-uid"` → `PERMISSION_DENIED`.
6. **Immutable owner mutation**: UPDATE room changing `ownerId` → `PERMISSION_DENIED`.
7. **Timestamp forgery**: CREATE room with client `createdAt` not equal to `request.time` → `PERMISSION_DENIED`.
8. **ID poisoning**: CREATE room with ID containing invalid chars or >128 chars → `PERMISSION_DENIED`.
9. **Viewer escalation**: Member with `role: "viewer"` tries UPDATE room → `PERMISSION_DENIED`.
10. **Self-promotion in members**: Coordinator tries to create/update `/events/{id}/members/{uid}` → `PERMISSION_DENIED`.
11. **Value poisoning on category/capacity**: UPDATE room with `category: "Presidential"` or `capacity: 999` → `PERMISSION_DENIED`.
12. **Array flooding**: UPDATE room with `guests` array containing > 20 items → `PERMISSION_DENIED`.
