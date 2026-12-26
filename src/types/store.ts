export type ProductStatus =
  | 'draft'
  | 'pending_review'
  | 'approved'
  | 'published'
  | 'rejected'
  | 'archived';

export type OrderStatus =
  | 'new'
  | 'pending_review'
  | 'confirmed'
  | 'preparing'
  | 'shipped'
  | 'delivered'
  | 'cancelled'
  | 'returned';

export type PaymentMethod = 'cod' | 'online';
export type PaymentStatus = 'unpaid' | 'pending' | 'paid' | 'failed' | 'refunded';
export type PaymentGatewayId = 'none' | 'paymob' | 'kashier' | 'fawry' | 'geidea';

export type AdminRole =
  | 'owner_admin'
  | 'product_manager'
  | 'order_manager'
  | 'inventory_manager'
  | 'support_agent';

export interface StoreSettings {
  id?: string;
  storeName: string;
  tagline: string;
  logoText: string;
  logoUrl: string;
  primaryColor: string;
  accentColor: string;
  currency: 'EGP';
  phone: string;
  whatsapp: string;
  email: string;
  address: string;
  facebookUrl: string;
  instagramUrl: string;
  tiktokUrl: string;
  codEnabled: boolean;
  codFee: number;
  onlinePaymentEnabled: boolean;
  activePaymentGateway: PaymentGatewayId;
  freeShippingThreshold: number;
  taxRate: number;
  notifyOnNewOrder: boolean;
  notifyOnLowStock: boolean;
  notifyOnReview: boolean;
  updatedAt?: unknown;
}

export interface Category {
  id: string;
  name: string;
  nameEn: string;
  slug: string;
  description: string;
  parentId: string;
  iconName: string;
  imageUrl: string;
  sortOrder: number;
  active: boolean;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface Banner {
  id: string;
  title: string;
  subtitle: string;
  ctaText: string;
  ctaLink: string;
  imageUrl: string;
  placement: 'hero' | 'promo' | 'mid';
  sortOrder: number;
  active: boolean;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface ProductSpec {
  label: string;
  value: string;
}

export interface Product {
  id: string;
  name: string;
  nameEn?: string;
  slug: string;
  shortDescription: string;
  description: string;
  images: string[];
  videoUrl?: string;
  originalPrice: number;
  salePrice: number;
  discountPercent: number;
  categoryId: string;
  subCategoryId?: string;
  stock: number;
  sku: string;
  hasVariants: boolean;
  colors: string[];
  sizes: string[];
  specs: ProductSpec[];
  relatedProductIds: string[];
  status: ProductStatus;
  featured: boolean;
  bestSeller: boolean;
  isNew: boolean;
  salesCount: number;
  ratingAvg: number;
  reviewCount: number;
  rejectionReason?: string;
  pendingRevisionId?: string;
  createdBy: string;
  createdAt?: unknown;
  updatedAt?: unknown;
  publishedAt?: unknown;
}

export interface ProductVariant {
  id: string;
  productId: string;
  sku: string;
  color: string;
  size: string;
  originalPrice: number;
  salePrice: number;
  stock: number;
  active: boolean;
  isPublished: boolean;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface ProductRevision {
  id: string;
  productId: string;
  productName: string;
  changeSummary: string;
  proposedData: Partial<Product>;
  changedFields: string[];
  status: 'pending_review' | 'approved' | 'rejected';
  submittedBy: string;
  submittedByName: string;
  submittedAt?: unknown;
  reviewedBy?: string;
  reviewedByName?: string;
  reviewedAt?: unknown;
  rejectionReason?: string;
}

export interface ProductReview {
  id: string;
  productId: string;
  customerName: string;
  rating: number;
  comment: string;
  approved: boolean;
  verifiedPurchase: boolean;
  userId?: string;
  createdAt?: unknown;
}

export interface ShippingArea {
  name: string;
  cost: number;
}

export interface ShippingRate {
  id: string;
  governorateName: string;
  governorateNameEn: string;
  cost: number;
  estimatedDays: string;
  areas: ShippingArea[];
  active: boolean;
  sortOrder: number;
  updatedAt?: unknown;
}

export interface Coupon {
  id: string;
  code: string;
  discountType: 'percent' | 'fixed';
  discountValue: number;
  minOrderAmount: number;
  maxUses: number;
  usedCount: number;
  startDate: string;
  endDate: string;
  applicableCategoryIds: string[];
  applicableProductIds: string[];
  active: boolean;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface OrderItemSummary {
  productId: string;
  variantId: string;
  productName: string;
  sku: string;
  color: string;
  size: string;
  quantity: number;
  unitPrice: number;
  lineTotal: number;
  imageUrl: string;
}

export interface OrderStatusHistoryEntry {
  status: OrderStatus;
  note: string;
  atIso: string;
  by: string;
}

export interface Order {
  id: string;
  orderNumber: string;
  idempotencyKey: string;
  userId: string;
  customerName: string;
  phone: string;
  altPhone?: string;
  governorateId: string;
  governorateName: string;
  city: string;
  address: string;
  notes?: string;
  paymentMethod: PaymentMethod;
  paymentGateway: string;
  paymentStatus: PaymentStatus;
  status: OrderStatus;
  couponCode?: string;
  subtotal: number;
  discount: number;
  shippingCost: number;
  codFee: number;
  total: number;
  itemCount: number;
  itemsSummary: OrderItemSummary[];
  statusHistory: OrderStatusHistoryEntry[];
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface OrderTracking {
  id: string;
  orderId: string;
  orderNumber: string;
  status: OrderStatus;
  paymentStatus: PaymentStatus;
  paymentMethod: PaymentMethod;
  governorateName: string;
  itemCount: number;
  total: number;
  statusHistory: OrderStatusHistoryEntry[];
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface Customer {
  id: string;
  fullName: string;
  phone: string;
  altPhone?: string;
  email?: string;
  governorateName: string;
  city: string;
  lastAddress: string;
  ordersCount: number;
  totalSpent: number;
  lastOrderId: string;
  lastOrderAt?: unknown;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface PaymentRecord {
  id: string;
  orderId: string;
  orderNumber: string;
  amount: number;
  currency: 'EGP';
  method: PaymentMethod;
  gateway: string;
  status: 'pending' | 'paid' | 'failed' | 'refunded';
  gatewayTransactionId?: string;
  failureReason?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface RefundRecord {
  id: string;
  paymentId: string;
  orderId: string;
  orderNumber: string;
  amount: number;
  reason: string;
  status: 'requested' | 'approved' | 'processed' | 'rejected';
  processedBy: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface CustomerProfile {
  id: string;
  email: string;
  fullName: string;
  phone: string;
  altPhone: string;
  avatarUrl: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface CustomerAddress {
  id: string;
  userId: string;
  label: string;
  recipientName: string;
  phone: string;
  altPhone: string;
  governorateId: string;
  governorateName: string;
  city: string;
  streetAddress: string;
  isDefault: boolean;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface NotificationItem {
  id: string;
  type:
    | 'new_order'
    | 'order_confirmed'
    | 'order_preparing'
    | 'order_shipped'
    | 'order_delivered'
    | 'product_submitted'
    | 'product_edited'
    | 'low_stock'
    | 'payment_success'
    | 'payment_failed'
    | 'order_cancelled'
    | 'promotion';
  title: string;
  message: string;
  targetId: string;
  targetType: string;
  read: boolean;
  createdAt?: unknown;
}

export interface AuditLog {
  id: string;
  actorUid: string;
  actorEmail: string;
  actorName: string;
  action: string;
  entityType: string;
  entityId: string;
  details: string;
  createdAt?: unknown;
}

export interface AdminMember {
  uid: string;
  email: string;
  displayName: string;
  role: AdminRole;
  permissions: string[];
  active: boolean;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface RoleTemplate {
  id: string;
  name: AdminRole;
  labelAr: string;
  permissions: string[];
  updatedAt?: unknown;
}

export interface CartItem {
  key: string;
  productId: string;
  variantId: string;
  productName: string;
  slug: string;
  sku: string;
  color: string;
  size: string;
  unitPrice: number;
  originalPrice: number;
  quantity: number;
  maxStock: number;
  imageUrl: string;
  categoryId: string;
}

export interface PaymentGatewayConfigStatus {
  id: PaymentGatewayId;
  name: string;
  configured: boolean;
  missingEnv: string[];
}

export const PRODUCT_STATUS_LABELS: Record<ProductStatus, string> = {
  draft: 'مسودة',
  pending_review: 'قيد المراجعة',
  approved: 'تمت الموافقة',
  published: 'منشور',
  rejected: 'مرفوض',
  archived: 'مؤرشف',
};

export const ORDER_STATUS_LABELS: Record<OrderStatus, string> = {
  new: 'جديد',
  pending_review: 'قيد المراجعة',
  confirmed: 'تم التأكيد',
  preparing: 'قيد التجهيز',
  shipped: 'تم الشحن',
  delivered: 'تم التسليم',
  cancelled: 'ملغي',
  returned: 'مرتجع',
};

export const PAYMENT_STATUS_LABELS: Record<PaymentStatus, string> = {
  unpaid: 'غير مدفوع',
  pending: 'بانتظار التأكيد',
  paid: 'مدفوع',
  failed: 'فشلت العملية',
  refunded: 'مسترد',
};

export const ROLE_LABELS: Record<AdminRole, string> = {
  owner_admin: 'المدير الرئيسي',
  product_manager: 'مدير المنتجات',
  order_manager: 'مسؤول الطلبات',
  inventory_manager: 'مسؤول المخزون',
  support_agent: 'مسؤول خدمة العملاء',
};

export const SYSTEM_PERMISSIONS: { key: string; labelAr: string; group: string }[] = [
  { key: 'products.create', labelAr: 'إضافة منتجات (مسودة/مراجعة)', group: 'المنتجات' },
  { key: 'products.edit', labelAr: 'تعديل منتجات (وإرسال مراجعة)', group: 'المنتجات' },
  { key: 'products.approve', labelAr: 'اعتماد ونشر ورفض المنتجات', group: 'المنتجات' },
  { key: 'products.delete', labelAr: 'حذف وأرشفة المنتجات', group: 'المنتجات' },
  { key: 'categories.manage', labelAr: 'إدارة الأقسام والتصنيفات', group: 'الأقسام' },
  { key: 'inventory.manage', labelAr: 'تعديل المخزون والكميات', group: 'المخزون' },
  { key: 'orders.manage', labelAr: 'إدارة وتحديث حالات الطلبات', group: 'الطلبات' },
  { key: 'payments.view', labelAr: 'عرض المدفوعات والمعاملات', group: 'المدفوعات' },
  { key: 'payments.manage', labelAr: 'إدارة المدفوعات والاسترداد', group: 'المدفوعات' },
  { key: 'customers.view', labelAr: 'عرض بيانات العملاء', group: 'العملاء' },
  { key: 'customers.manage', labelAr: 'تعديل بيانات العملاء', group: 'العملاء' },
  { key: 'shipping.manage', labelAr: 'إدارة أسعار الشحن والمحافظات', group: 'الشحن' },
  { key: 'coupons.manage', labelAr: 'إدارة كوبونات الخصم', group: 'التسويق' },
  { key: 'settings.manage', labelAr: 'إدارة إعدادات المتجر والبنرات', group: 'الإعدادات' },
  { key: 'support.manage', labelAr: 'مراجعة تقييمات العملاء', group: 'الدعم' },
  { key: 'audit.view', labelAr: 'الاطلاع على سجل التدقيق', group: 'الأمان' },
];

export const DEFAULT_ROLE_TEMPLATES: { name: AdminRole; labelAr: string; permissions: string[] }[] = [
  {
    name: 'owner_admin',
    labelAr: 'المدير الرئيسي',
    permissions: SYSTEM_PERMISSIONS.map((p) => p.key),
  },
  {
    name: 'product_manager',
    labelAr: 'مدير المنتجات',
    permissions: ['products.create', 'products.edit', 'categories.manage', 'inventory.manage'],
  },
  {
    name: 'order_manager',
    labelAr: 'مسؤول الطلبات',
    permissions: ['orders.manage', 'customers.view', 'payments.view', 'shipping.manage'],
  },
  {
    name: 'inventory_manager',
    labelAr: 'مسؤول المخزون',
    permissions: ['inventory.manage', 'products.edit'],
  },
  {
    name: 'support_agent',
    labelAr: 'مسؤول خدمة العملاء',
    permissions: ['orders.manage', 'customers.view', 'support.manage'],
  },
];

export const EGYPT_GOVERNORATES_SEED: {
  id: string;
  governorateName: string;
  governorateNameEn: string;
  cost: number;
  estimatedDays: string;
  areas: ShippingArea[];
}[] = [
  {
    id: 'cairo',
    governorateName: 'القاهرة',
    governorateNameEn: 'Cairo',
    cost: 55,
    estimatedDays: '1 - 2 يوم عمل',
    areas: [
      { name: 'مدينة نصر', cost: 50 },
      { name: 'مصر الجديدة', cost: 50 },
      { name: 'المعادي', cost: 55 },
      { name: 'التجمع الخامس', cost: 60 },
      { name: 'وسط البلد', cost: 50 },
    ],
  },
  {
    id: 'giza',
    governorateName: 'الجيزة',
    governorateNameEn: 'Giza',
    cost: 55,
    estimatedDays: '1 - 2 يوم عمل',
    areas: [
      { name: 'الدقي والمهندسين', cost: 50 },
      { name: 'الشيخ زايد', cost: 65 },
      { name: '6 أكتوبر', cost: 65 },
      { name: 'الهرم وفيصل', cost: 55 },
    ],
  },
  {
    id: 'alexandria',
    governorateName: 'الإسكندرية',
    governorateNameEn: 'Alexandria',
    cost: 70,
    estimatedDays: '2 - 3 أيام عمل',
    areas: [
      { name: 'سموحة', cost: 70 },
      { name: 'سيدي جابر', cost: 70 },
      { name: 'المنتزه', cost: 75 },
    ],
  },
  { id: 'qalyubia', governorateName: 'القليوبية', governorateNameEn: 'Qalyubia', cost: 65, estimatedDays: '2 - 3 أيام عمل', areas: [] },
  { id: 'dakahlia', governorateName: 'الدقهلية', governorateNameEn: 'Dakahlia', cost: 75, estimatedDays: '2 - 3 أيام عمل', areas: [] },
  { id: 'sharqia', governorateName: 'الشرقية', governorateNameEn: 'Sharqia', cost: 75, estimatedDays: '2 - 3 أيام عمل', areas: [] },
  { id: 'gharbia', governorateName: 'الغربية', governorateNameEn: 'Gharbia', cost: 75, estimatedDays: '2 - 3 أيام عمل', areas: [] },
  { id: 'monufia', governorateName: 'المنوفية', governorateNameEn: 'Monufia', cost: 75, estimatedDays: '2 - 3 أيام عمل', areas: [] },
  { id: 'beheira', governorateName: 'البحيرة', governorateNameEn: 'Beheira', cost: 80, estimatedDays: '2 - 4 أيام عمل', areas: [] },
  { id: 'kafr-el-sheikh', governorateName: 'كفر الشيخ', governorateNameEn: 'Kafr El Sheikh', cost: 80, estimatedDays: '3 - 4 أيام عمل', areas: [] },
  { id: 'damietta', governorateName: 'دمياط', governorateNameEn: 'Damietta', cost: 80, estimatedDays: '3 - 4 أيام عمل', areas: [] },
  { id: 'port-said', governorateName: 'بورسعيد', governorateNameEn: 'Port Said', cost: 80, estimatedDays: '2 - 3 أيام عمل', areas: [] },
  { id: 'ismailia', governorateName: 'الإسماعيلية', governorateNameEn: 'Ismailia', cost: 75, estimatedDays: '2 - 3 أيام عمل', areas: [] },
  { id: 'suez', governorateName: 'السويس', governorateNameEn: 'Suez', cost: 75, estimatedDays: '2 - 3 أيام عمل', areas: [] },
  { id: 'fayoum', governorateName: 'الفيوم', governorateNameEn: 'Fayoum', cost: 80, estimatedDays: '3 - 4 أيام عمل', areas: [] },
  { id: 'beni-suef', governorateName: 'بني سويف', governorateNameEn: 'Beni Suef', cost: 85, estimatedDays: '3 - 4 أيام عمل', areas: [] },
  { id: 'minya', governorateName: 'المنيا', governorateNameEn: 'Minya', cost: 90, estimatedDays: '3 - 4 أيام عمل', areas: [] },
  { id: 'asyut', governorateName: 'أسيوط', governorateNameEn: 'Asyut', cost: 95, estimatedDays: '3 - 5 أيام عمل', areas: [] },
  { id: 'sohag', governorateName: 'سوهاج', governorateNameEn: 'Sohag', cost: 95, estimatedDays: '3 - 5 أيام عمل', areas: [] },
  { id: 'qena', governorateName: 'قنا', governorateNameEn: 'Qena', cost: 100, estimatedDays: '4 - 5 أيام عمل', areas: [] },
  { id: 'luxor', governorateName: 'الأقصر', governorateNameEn: 'Luxor', cost: 105, estimatedDays: '4 - 5 أيام عمل', areas: [] },
  { id: 'aswan', governorateName: 'أسوان', governorateNameEn: 'Aswan', cost: 110, estimatedDays: '4 - 6 أيام عمل', areas: [] },
  { id: 'red-sea', governorateName: 'البحر الأحمر', governorateNameEn: 'Red Sea', cost: 115, estimatedDays: '4 - 6 أيام عمل', areas: [] },
  { id: 'matrouh', governorateName: 'مطروح', governorateNameEn: 'Matrouh', cost: 110, estimatedDays: '4 - 6 أيام عمل', areas: [] },
  { id: 'new-valley', governorateName: 'الوادي الجديد', governorateNameEn: 'New Valley', cost: 125, estimatedDays: '5 - 7 أيام عمل', areas: [] },
  { id: 'north-sinai', governorateName: 'شمال سيناء', governorateNameEn: 'North Sinai', cost: 120, estimatedDays: '4 - 6 أيام عمل', areas: [] },
  { id: 'south-sinai', governorateName: 'جنوب سيناء', governorateNameEn: 'South Sinai', cost: 120, estimatedDays: '4 - 6 أيام عمل', areas: [] },
];
