/**
 * Security Rules Reference Test Suite (Dirty Dozen Adversarial Cases)
 * Documents expected PERMISSION_DENIED outcomes against firestore.rules.
 */
export const DIRTY_DOZEN_CASES = [
  { id: 1, name: 'Unverified Admin Email Spoof', target: '/orders/ord_1', expected: 'PERMISSION_DENIED' },
  { id: 2, name: 'Self-Assigned Admin Escalation', target: '/admins/user_1', expected: 'PERMISSION_DENIED' },
  { id: 3, name: 'Unapproved Product Direct Publish', target: '/products/prod_1', expected: 'PERMISSION_DENIED' },
  { id: 4, name: 'Unapproved Product Read Leak', target: '/products/draft_1', expected: 'PERMISSION_DENIED' },
  { id: 5, name: 'Published Product Direct Tamper', target: '/products/pub_1', expected: 'PERMISSION_DENIED' },
  { id: 6, name: 'Browser Price Tampering on Order Item', target: '/orderItems/item_1', expected: 'PERMISSION_DENIED' },
  { id: 7, name: 'Spoofed Paid Order Creation', target: '/orders/ord_2', expected: 'PERMISSION_DENIED' },
  { id: 8, name: 'Customer PII Enumeration', target: '/customers', expected: 'PERMISSION_DENIED' },
  { id: 9, name: 'Tracking Enumeration', target: '/orderTracking', expected: 'PERMISSION_DENIED' },
  { id: 10, name: 'Shadow Field Injection', target: '/categories/cat_1', expected: 'PERMISSION_DENIED' },
  { id: 11, name: 'Path ID Poisoning', target: '/orders/invalid..id', expected: 'PERMISSION_DENIED' },
  { id: 12, name: 'Audit Log Deletion / Forgery', target: '/auditLogs/log_1', expected: 'PERMISSION_DENIED' },
] as const;
