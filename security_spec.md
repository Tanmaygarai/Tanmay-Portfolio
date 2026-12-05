# Security Specification for Portfolio & Admin Panel

## 1. Data Invariants
1. Public visitors can only read the single public portfolio profile document (`/portfolio/main`), never list collections or read `/admins`.
2. Only verified Google-authenticated admins (`email_verified == true` and email matching owner allowlist or UID present in `/admins/{uid}`) may create, update, or delete `/portfolio/main`.
3. Every write to `/portfolio/main` must include `updatedBy == request.auth.uid`, `updatedAt == request.time`, exact allowlisted keys (`hasAll` + `hasOnly`), bounded string sizes, and bounded list lengths.
4. No arbitrary client-supplied role escalation: users cannot create or modify `/admins/{uid}` unless already verified as an admin.

## 2. Adversarial Test Payloads ("Dirty Dozen")
1. **Unauthenticated Write**: `{ name: "Hacked" }` without `request.auth` -> `PERMISSION_DENIED`.
2. **Unverified Admin Email Spoof**: Auth email matches admin with `email_verified: false` -> `PERMISSION_DENIED`.
3. **Non-Admin Signed-In User**: Authenticated user with random email writes to `/portfolio/main` -> `PERMISSION_DENIED`.
4. **Shadow / Ghost Field Injection**: Valid admin sends `{ ..., isAdmin: true }` extra key -> `PERMISSION_DENIED`.
5. **Identity Spoofing**: Admin writes `updatedBy: "other-uid"` -> `PERMISSION_DENIED`.
6. **Timestamp Forgery**: Admin writes client-supplied `updatedAt` instead of `request.time` -> `PERMISSION_DENIED`.
7. **Oversized String ("Denial of Wallet")**: Admin sends 10,000-char `intro` -> `PERMISSION_DENIED`.
8. **Unbounded Array Injection**: Admin sends 25 items in `projects` array (max 12) -> `PERMISSION_DENIED`.
9. **Path ID Poisoning**: Write to `/portfolio/bad$id/extra` or 200-char doc ID -> `PERMISSION_DENIED`.
10. **Collection Enumeration (`list`)**: Unauthenticated visitor runs `getDocs(collection(db, 'portfolio'))` -> `PERMISSION_DENIED`.
11. **Self-Admin Escalation**: Random signed-in user writes `/admins/{theirUid}` -> `PERMISSION_DENIED`.
12. **Admin Registry Read Leak**: Random signed-in user reads `/admins/{uid}` of another user -> `PERMISSION_DENIED`.
