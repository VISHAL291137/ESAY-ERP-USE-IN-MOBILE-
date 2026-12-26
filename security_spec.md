# Security Specification — BharatFlow ERP

## Data Invariants
1. Every document in operational collections (`workspaces`, `items`, `parties`, `purchaseDocs`, `salesDocs`, `gateEntries`, `workOrders`, `ledgerEntries`, `employees`, `projects`, `auditLogs`) must belong to an authenticated, email-verified user (`ownerId == request.auth.uid`), with admins verified strictly via `email_verified == true` and database lookup.
2. User profile documents (`users/{userId}`) contain PII (`email`) and are strictly isolated to `request.auth.uid == userId` or `isAdmin()`. Users cannot self-assign privileged admin flags.
3. All document IDs are validated via `isValidId()` (`^[a-zA-Z0-9_\-]+$`, max 128 chars).
4. All string fields enforce explicit `.size()` bounds; all numeric amounts and quantities enforce valid numeric types and non-negative constraints.
5. `ownerId` and `createdAt` are immutable on update; `createdAt` and `updatedAt` must equal `request.time`.
6. `auditLogs` are append-only for standard users (cannot be modified or deleted by non-admins).
7. Every `allow list` rule enforces `resource.data.ownerId == request.auth.uid || isAdmin()` at the database layer.

## Dirty Dozen Adversarial Payloads
1. **Identity Spoofing on Create**: `items/item1` with `ownerId: "victim-uid"` → Denied.
2. **Self-Elevated Role**: `users/me` with `role: "admin"` → Denied (not in enum).
3. **Shadow Field Injection**: `items/item1` with extra `isVerified: true` → Denied (`hasOnly`).
4. **Unverified Admin Email Spoof**: token with `email: "vishal291137@gmail.com", email_verified: false` → Denied.
5. **ID Poisoning**: `items/bad$id!...` or 200-char ID → Denied (`isValidId`).
6. **Denial of Wallet String**: `purchaseDocs/p1` with `notes` > 400 chars → Denied.
7. **Timestamp Forgery**: `ledgerEntries/l1` with client `createdAt` != `request.time` → Denied.
8. **Immutable Owner Tamper**: update `salesDocs/s1` changing `ownerId` → Denied.
9. **Audit Log Deletion**: delete `auditLogs/a1` as non-admin → Denied.
10. **PII Read Leak**: read `users/other-uid` as non-admin → Denied.
11. **Value Poisoning**: update `items/i1` setting `stockQty: "many"` → Denied (`is number`).
12. **Blanket List Query**: list `items` without `where('ownerId', '==', uid)` → Denied.
