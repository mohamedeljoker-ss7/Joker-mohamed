# Security Specification & Red-Team Invariants

## 1. Data Invariants
1. **Product Approval Gate**: No product with `status != 'published'` is readable by unauthenticated visitors or non-staff users. Staff without `products.approve` permission can only create/edit products into `draft` or `pending_review`.
2. **Published Product Revision Isolation**: A `published` product cannot be edited in-place by non-approving staff. Pending edits must be written to `productRevisions` (`status: 'pending_review'`) and only merge into `products` upon explicit approval by an Owner Admin or `products.approve` holder.
3. **Price & Total Integrity**: `orderItems` creation validates `unitPrice` directly against `products/{productId}.salePrice` or `productVariants/{variantId}.salePrice` in Firestore rules, and `orders` creation enforces `status == 'new'`, `paymentStatus == 'unpaid'`, and `total == subtotal - discount + shippingCost + codFee`.
4. **PII Isolation**: `orders`, `customers`, `payments`, `refunds`, and `auditLogs` cannot be listed or read by unauthenticated visitors or unrelated users. Guest order tracking uses a dedicated non-PII `orderTracking/{orderNumber_phoneDigits}` projection with `allow list: if false`.
5. **Privilege Escalation Prevention**: Regular users cannot create or modify `/admins/{uid}`, `/roles/{roleId}`, or `/permissions/{permId}`. Only `owner_admin` (verified via Firebase Custom Claim `request.auth.token.admin == true`) can manage staff roles.
6. **Immutable Audit Trail**: `auditLogs` enforces `actorUid == request.auth.uid`, `createdAt == request.time`, and forbids client-side updates or deletes.

## 2. The "Dirty Dozen" Adversarial Payloads
1. **Unverified / Non-Claim Admin Spoof**: Auth token without `admin: true` Custom Claim attempting to read `/orders` or write `/products`. -> `PERMISSION_DENIED`.
2. **Self-Assigned Admin Escalation**: Authenticated regular user writing `/admins/{uid}` with `role: "owner_admin"`. -> `PERMISSION_DENIED`.
3. **Unapproved Product Direct Publish**: Staff member without `products.approve` creating `/products/p1` with `status: "published"`. -> `PERMISSION_DENIED`.
4. **Unapproved Product Read Leak**: Anonymous visitor attempting `get` or `list` on `/products` where `status == "draft"` or `"pending_review"`. -> `PERMISSION_DENIED`.
5. **Published Product Direct Tamper**: Staff member without `products.approve` updating a `published` product directly instead of creating a `productRevision`. -> `PERMISSION_DENIED`.
6. **Browser Price Tampering on Order Item**: Guest submitting `/orderItems/i1` with `unitPrice: 1` when `products/p1.salePrice == 650`. -> `PERMISSION_DENIED`.
7. **Spoofed Paid Order Creation**: Guest creating `/orders/o1` with `paymentStatus: "paid"` or `status: "delivered"`. -> `PERMISSION_DENIED`.
8. **Customer PII Enumeration**: Anonymous or non-staff user calling `list` on `/customers` or `/orders`. -> `PERMISSION_DENIED`.
9. **Tracking Enumeration**: Anonymous user calling `list` on `/orderTracking`. -> `PERMISSION_DENIED`.
10. **Shadow Field Injection**: Writing `/categories/c1` with an extra unknown field `isBackdoor: true`. -> `PERMISSION_DENIED`.
11. **Path ID Poisoning**: Creating `/orders/../../etc/passwd` or a 500-char document ID. -> `PERMISSION_DENIED`.
12. **Audit Log Deletion / Forgery**: Staff member attempting to delete `/auditLogs/log1` or forge `actorUid` of another admin. -> `PERMISSION_DENIED`.
