# Security Specification & Payload-First TDD

## 1. Data Invariants
1. **Default Deny:** Every path not explicitly matched is denied (`allow read, write: if false`).
2. **Admin-Only Catalog Mutations:** Only verified Admin users (`email_verified == true` and bootstrapped admin email or `/admins/{uid}` document) may create, edit, or delete `settings`, `movies`, `ads`, `sponsors`, `promo_videos`, `announcements`, `vip_passes`, `quota_metrics`, or `admins`.
3. **Zero-Login Visitor Counter Safety:** Unauthenticated channel visitors may ONLY increment `views` (on `movies`) or `clicks` (on `ads`, `sponsors`, `promo_videos`) by exactly `+1` (`incoming().views == existing().views + 1`) without mutating any other field.
4. **Zero-Login Payment Submission Integrity:** Unauthenticated visitors may ONLY create `vip_requests/{requestId}` with `status == 'pending'`, empty `vipCode == ''`, valid `deviceId`, bounded `receiptImage <= 450000`, and server timestamp `createdAt == request.time`. They can NEVER list all `vip_requests`, update status to `approved`, or delete requests.
5. **VIP Code Enumeration Protection:** Unauthenticated visitors may ONLY `get` a single `vip_passes/{vipCode}` by knowing the exact code, and can NEVER `list` `vip_passes` or mint/modify a pass.
6. **Temporal & Volumetric Bounds:** Every string has an explicit `.size()` cap, every array (`tags <= 15`, `episodes <= 100`) is strictly bounded, and `createdAt`/`updatedAt` must equal `request.time`.

## 2. The "Dirty Dozen" Adversarial Payloads (All Must Return PERMISSION_DENIED)
1. **Unauthenticated Movie Creation:** Anonymous user attempts `create` on `/movies/hack1` -> DENIED.
2. **Shadow Field Injection on Movie View Increment:** Anonymous user increments `views` by `+1` AND injects `isVipOnly: false` or ghost field `hacked: true` -> DENIED.
3. **View Counter Jump Attack:** Anonymous user updates `movies/{id}` setting `views: existing.views + 9999` -> DENIED.
4. **Self-Approved VIP Request:** Anonymous user creates `/vip_requests/req_evil` with `status: 'approved'` and `vipCode: 'VIP-9999-AA'` -> DENIED.
5. **VIP Request List Scraping:** Anonymous user runs `list` query on `/vip_requests` to steal receipts -> DENIED.
6. **VIP Request Status Tampering:** Anonymous user updates their own `/vip_requests/{id}` from `pending` to `approved` -> DENIED.
7. **VIP Pass Enumeration Attack:** Anonymous user runs `list` query on `/vip_passes` to harvest active VIP codes -> DENIED.
8. **VIP Pass Forgery:** Anonymous user attempts `create` on `/vip_passes/VIP-FREE-99` -> DENIED.
9. **Spoofed Unverified Admin Email:** Authenticated user with matching admin email but `email_verified: false` attempts to write `/settings/channel` -> DENIED.
10. **ID Poisoning Attack:** Attacker passes a 300-character junk document ID containing special symbols on `/vip_requests/{id}` -> DENIED by `isValidId()`.
11. **Denial-of-Wallet Oversized Receipt:** Anonymous user submits `/vip_requests/req_big` with `receiptImage` > 450,000 bytes -> DENIED.
12. **Client Timestamp Forgery:** User submits `/vip_requests/req_time` with backdated `createdAt` not equal to `request.time` -> DENIED.
