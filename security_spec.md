# Security Specification & Red-Team Invariants (Firebase Firestore)

## 1. Data Invariants
1. **Product Approval Gate**: Unauthenticated and non-staff users can only read `products` where `status == 'published'` and `variants` where `active == true && isPublished == true`.
2. **RBAC Admin Authority**: Admin access is strictly derived from `admins/{request.auth.uid}` (`active == true`) or the bootstrapped verified owner emails (`mhmdbdaltwabalsdawy7@gmail.com`, `mhmdbdaltwabalsdawyaljwkr@gmail.com` with `request.auth.token.email_verified == true`). Customers cannot write to `admins/{uid}`.
3. **Order Integrity**: Order creation enforces `status == 'new'`, `paymentStatus == 'unpaid'`, non-negative amounts, `total == subtotal - discount + shippingCost + codFee`, and `createdAt == request.time`. Signed-in orders must match `request.auth.uid`.
4. **PII & Enumeration Protection**: Customers can only read/list their own orders (`resource.data.userId == request.auth.uid`), profile (`users/{uid}/private/profile`), addresses (`users/{uid}/addresses/{id}`), and notifications (`users/{uid}/notifications/{id}`). `coupons` and `order_tracking` disallow `list` for non-admins to prevent scraping.
5. **Immutable Audit Trail**: `audit_logs` enforces `actorUid == request.auth.uid`, `createdAt == request.time`, and forbids client-side updates and deletes.
6. **Review Moderation**: Reviews created by signed-in users must have `approved == false`, `verifiedPurchase == false`, `userId == request.auth.uid`, and `rating` in `[1, 5]`. Only admins can approve or delete reviews.

## 2. Adversarial Scenarios Covered
- Unverified email claiming bootstrapped admin address -> `PERMISSION_DENIED`.
- Customer writing `/admins/{uid}` to self-escalate -> `PERMISSION_DENIED`.
- Guest reading draft/pending product -> `PERMISSION_DENIED`.
- Guest creating order with `paymentStatus: "paid"` or manipulated `total` -> `PERMISSION_DENIED`.
- Guest listing `/orders`, `/coupons`, `/order_tracking`, `/payments`, `/audit_logs` -> `PERMISSION_DENIED`.
- Customer reading or modifying another customer's profile, addresses, or notifications -> `PERMISSION_DENIED`.
- User updating unrelated fields on personal notifications (only `read` allowed) -> `PERMISSION_DENIED`.
- Admin deleting or editing `audit_logs` -> `PERMISSION_DENIED`.
- Path ID poisoning / invalid document IDs -> `PERMISSION_DENIED`.
- Unknown catch-all paths -> `PERMISSION_DENIED`.
