import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { auth, BOOTSTRAPPED_OWNER_EMAILS, db, handleFirestoreError, OperationType } from '../firebase';
import {
  AdminMember,
  AdminRole,
  AuditLog,
  Banner,
  CartItem,
  Category,
  Coupon,
  Customer,
  CustomerAddress,
  CustomerProfile,
  EGYPT_GOVERNORATES_SEED,
  NotificationItem,
  Order,
  OrderItemSummary,
  OrderStatus,
  OrderTracking,
  PaymentMethod,
  PaymentRecord,
  PaymentStatus,
  Product,
  ProductRevision,
  ProductReview,
  ProductVariant,
  RefundRecord,
  ShippingRate,
  StoreSettings,
  SYSTEM_PERMISSIONS,
} from '../types/store';

export function sanitizeDocId(raw: string): string {
  const cleaned = raw.replace(/[^a-zA-Z0-9_\-]/g, '_').replace(/_{2,}/g, '_').replace(/^_|_$/g, '');
  return (cleaned || `id_${Date.now()}`).slice(0, 120);
}

export function generateId(prefix: string): string {
  const rand = Math.random().toString(36).slice(2, 8);
  return sanitizeDocId(`${prefix}_${Date.now()}_${rand}`);
}

export function slugify(text: string): string {
  const base = text
    .trim()
    .toLowerCase()
    .replace(/\s+/g, '-')
    .replace(/[^\u0600-\u06FFa-z0-9\-]/g, '')
    .replace(/-+/g, '-');
  return base || `item-${Date.now()}`;
}

export function normalizePhone(phone: string): string {
  return phone.replace(/[^\d]/g, '');
}

function calcDiscountPercent(originalPrice: number, salePrice: number): number {
  if (originalPrice <= 0 || salePrice >= originalPrice) return 0;
  return Math.round(((originalPrice - salePrice) / originalPrice) * 100);
}

function requireSignedInUid(): string {
  const uid = auth.currentUser?.uid;
  if (!uid) {
    throw new Error('يرجى تسجيل الدخول أولاً.');
  }
  return uid;
}

export const DEFAULT_STORE_SETTINGS: StoreSettings = {
  storeName: 'دار التجارة',
  tagline: 'وجهتك المتكاملة للملابس العصرية في مصر',
  logoText: 'دار التجارة',
  logoUrl: '',
  primaryColor: '#0F172A',
  accentColor: '#B45309',
  currency: 'EGP',
  phone: '01000000000',
  whatsapp: '201000000000',
  email: 'support@dartijara.eg',
  address: 'القاهرة، مصر — التوصيل لجميع المحافظات',
  facebookUrl: 'https://facebook.com',
  instagramUrl: 'https://instagram.com',
  tiktokUrl: '',
  codEnabled: true,
  codFee: 15,
  onlinePaymentEnabled: false,
  activePaymentGateway: 'none',
  freeShippingThreshold: 1500,
  taxRate: 0,
  notifyOnNewOrder: true,
  notifyOnLowStock: true,
  notifyOnReview: true,
};

export interface ActorContext {
  uid: string;
  email: string;
  displayName: string;
}

export const LEGACY_NON_APPAREL_CATEGORY_IDS: string[] = [];
export const LEGACY_NON_APPAREL_PRODUCT_IDS: string[] = [];

const APPAREL_CATEGORIES_SEED: Omit<Category, 'createdAt' | 'updatedAt'>[] = [
  {
    id: 'cat_tshirts',
    name: 'تيشيرتات وبولو',
    nameEn: 'T-Shirts & Polos',
    slug: 'tshirts',
    description: 'تيشيرتات قطن مصري، أوفر سايز، وبولو يومي',
    parentId: '',
    iconName: 'Shirt',
    imageUrl: '/src/assets/images/product_cotton_tshirt_1796748902957.jpg',
    sortOrder: 1,
    active: true,
  },
  {
    id: 'cat_hoodies',
    name: 'هوديز وسويت شيرت',
    nameEn: 'Hoodies & Sweatshirts',
    slug: 'hoodies',
    description: 'هوديز قطن ثقيل مبطن وسويت شيرت عصري',
    parentId: '',
    iconName: 'Shirt',
    imageUrl: '/src/assets/images/product_hoodie_apparel_1797084653503.jpg',
    sortOrder: 2,
    active: true,
  },
  {
    id: 'cat_shirts',
    name: 'قمصان كاجوال وكلاسيك',
    nameEn: 'Shirts & Overshirts',
    slug: 'shirts',
    description: 'قمصان كتان وقطن بأكمام طويلة وقصيرة',
    parentId: '',
    iconName: 'Shirt',
    imageUrl: '/src/assets/images/product_linen_shirt_1797084652826.jpg',
    sortOrder: 3,
    active: true,
  },
  {
    id: 'cat_pants',
    name: 'بناطيل وتشينو',
    nameEn: 'Trousers & Chino',
    slug: 'trousers',
    description: 'بناطيل كارجو، تشينو، وجينز بقصات مريحة',
    parentId: '',
    iconName: 'Tag',
    imageUrl: '/src/assets/images/product_cargo_trousers_1797084652560.jpg',
    sortOrder: 4,
    active: true,
  },
  {
    id: 'cat_jackets',
    name: 'جاكيتات ومعاطف',
    nameEn: 'Jackets & Outerwear',
    slug: 'jackets',
    description: 'جاكيتات بومبر وأوفرشيرت شتوي وخريفي',
    parentId: '',
    iconName: 'Tag',
    imageUrl: '/src/assets/images/product_jacket_apparel_1797084665394.jpg',
    sortOrder: 5,
    active: true,
  },
  {
    id: 'cat_handmade_bags',
    name: 'شنط هاند ميد',
    nameEn: 'Handmade Bags',
    slug: 'handmade-bags',
    description: 'شنط هاند ميد مكرمية وكروشيه وجلد بتصاميم يدوية فاخرة',
    parentId: '',
    iconName: 'Tag',
    imageUrl: '/src/assets/images/category_handmade_bags_1797791668836.jpg',
    sortOrder: 6,
    active: true,
  },
];

// ---- Audit & Notifications ----
export async function writeAuditLog(
  actor: ActorContext,
  action: string,
  entityType: string,
  entityId: string,
  details: string
): Promise<void> {
  const uid = auth.currentUser?.uid || actor.uid;
  if (!uid) return;
  const id = generateId('audit');
  try {
    await setDoc(doc(db, 'audit_logs', id), {
      actorUid: uid,
      actorEmail: actor.email || auth.currentUser?.email || '',
      actorName: (actor.displayName || actor.email || 'admin').slice(0, 120),
      action: action.slice(0, 100),
      entityType: entityType.slice(0, 60),
      entityId: entityId.slice(0, 120),
      details: details.slice(0, 1000),
      createdAt: serverTimestamp(),
    });
  } catch {
    // Non-blocking audit log failure
  }
}

export async function createNotification(payload: Omit<NotificationItem, 'id' | 'createdAt'>): Promise<void> {
  const id = generateId('notif');
  try {
    await setDoc(doc(db, 'notifications', id), {
      type: payload.type,
      title: payload.title.slice(0, 200),
      message: payload.message.slice(0, 800),
      targetId: payload.targetId || '',
      targetType: payload.targetType || '',
      read: false,
      createdAt: serverTimestamp(),
    });
  } catch {
    // Non-blocking notification failure
  }
}

export async function syncSignedInUserAndAdmin(): Promise<AdminMember | null> {
  const current = auth.currentUser;
  if (!current) return null;

  const isOwner =
    current.emailVerified === true &&
    BOOTSTRAPPED_OWNER_EMAILS.includes((current.email || '').toLowerCase());

  try {
    const snap = await getDoc(doc(db, 'admins', current.uid));
    if (snap.exists()) {
      const data = snap.data() as Omit<AdminMember, 'uid'> & { uid?: string };
      if (data.active) {
        return {
          uid: current.uid,
          email: data.email || current.email || '',
          displayName: data.displayName || current.displayName || 'مدير النظام',
          role: data.role || 'support_agent',
          permissions: Array.isArray(data.permissions) ? data.permissions : [],
          active: true,
          createdAt: data.createdAt,
          updatedAt: data.updatedAt,
        };
      }
    }
  } catch {
    // Fall through to owner bootstrap check
  }

  if (isOwner) {
    return {
      uid: current.uid,
      email: current.email || BOOTSTRAPPED_OWNER_EMAILS[0],
      displayName: current.displayName || 'المدير الرئيسي',
      role: 'owner_admin',
      permissions: SYSTEM_PERMISSIONS.map((p) => p.key),
      active: true,
    };
  }

  return null;
}

// ---- Seed & Migration ----
export async function initializeStoreIfEmpty(_actor: ActorContext): Promise<boolean> {
  const catsSnap = await getDocs(query(collection(db, 'categories'), limit(1)));
  if (!catsSnap.empty) {
    return false;
  }

  const batch = writeBatch(db);

  batch.set(doc(db, 'store_settings', 'main'), {
    ...DEFAULT_STORE_SETTINGS,
    currency: 'EGP',
    updatedAt: serverTimestamp(),
  });

  for (const c of APPAREL_CATEGORIES_SEED) {
    batch.set(doc(db, 'categories', c.id), {
      ...c,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  }

  batch.set(doc(db, 'banners', 'banner_hero_main'), {
    id: 'banner_hero_main',
    title: 'تشكيلة ملابس الموسم — خامات قطنية فاخرة وتصاميم عصرية',
    subtitle: 'تسوق أحدث التيشيرتات القطنية، الهوديز، القمصان، البناطيل والشنط الهاند ميد مع شحن لجميع المحافظات.',
    ctaText: 'تسوق الملابس',
    ctaLink: '/category/all',
    imageUrl: '/src/assets/images/hero_apparel_fashion_1797084652256.jpg',
    placement: 'hero',
    sortOrder: 1,
    active: true,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  EGYPT_GOVERNORATES_SEED.forEach((g, idx) => {
    batch.set(doc(db, 'shipping_rates', g.id), {
      id: g.id,
      governorateName: g.governorateName,
      governorateNameEn: g.governorateNameEn,
      cost: g.cost,
      estimatedDays: g.estimatedDays,
      areas: g.areas,
      active: true,
      sortOrder: idx + 1,
      updatedAt: serverTimestamp(),
    });
  });

  batch.set(doc(db, 'coupons', 'WELCOME10'), {
    code: 'WELCOME10',
    discountType: 'percent',
    discountValue: 10,
    minOrderAmount: 300,
    maxUses: 500,
    usedCount: 0,
    startDate: '2026-01-01',
    endDate: '2028-12-31',
    applicableCategoryIds: [],
    applicableProductIds: [],
    active: true,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  try {
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, 'store_seed');
  }
  return true;
}

export async function migrateStoreToApparelOnly(_actor: ActorContext): Promise<boolean> {
  return false;
}

// ---- Public Storefront Reads ----
export interface StorefrontPublicBundle {
  settings: StoreSettings;
  categories: Category[];
  banners: Banner[];
  products: Product[];
  shippingRates: ShippingRate[];
  reviews: ProductReview[];
}

export async function fetchStorefrontBundle(): Promise<StorefrontPublicBundle> {
  const [settings, categories, banners, products, shippingRates, reviews] = await Promise.all([
    fetchStoreSettings().catch(() => DEFAULT_STORE_SETTINGS),
    fetchActiveCategories().catch(() => []),
    fetchActiveBanners().catch(() => []),
    fetchPublishedProducts().catch(() => []),
    fetchActiveShippingRates().catch(() => []),
    fetchApprovedReviews().catch(() => []),
  ]);

  return { settings, categories, banners, products, shippingRates, reviews };
}

export async function fetchStoreSettings(): Promise<StoreSettings> {
  const snap = await getDoc(doc(db, 'store_settings', 'main'));
  if (!snap.exists()) return DEFAULT_STORE_SETTINGS;
  return { ...DEFAULT_STORE_SETTINGS, ...(snap.data() as Partial<StoreSettings>), id: 'main' };
}

export async function fetchActiveCategories(): Promise<Category[]> {
  const q = query(collection(db, 'categories'), where('active', '==', true), limit(100));
  const snap = await getDocs(q);
  return snap.docs
    .map((d) => ({ ...(d.data() as Category), id: d.id }))
    .sort((a, b) => (a.sortOrder || 0) - (b.sortOrder || 0));
}

export async function fetchAllCategoriesAdmin(): Promise<Category[]> {
  try {
    const snap = await getDocs(query(collection(db, 'categories'), limit(200)));
    return snap.docs
      .map((d) => ({ ...(d.data() as Category), id: d.id }))
      .sort((a, b) => (a.sortOrder || 0) - (b.sortOrder || 0));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'categories');
  }
}

export async function fetchActiveBanners(): Promise<Banner[]> {
  const q = query(collection(db, 'banners'), where('active', '==', true), limit(30));
  const snap = await getDocs(q);
  return snap.docs
    .map((d) => ({ ...(d.data() as Banner), id: d.id }))
    .sort((a, b) => (a.sortOrder || 0) - (b.sortOrder || 0));
}

export async function fetchAllBannersAdmin(): Promise<Banner[]> {
  try {
    const snap = await getDocs(query(collection(db, 'banners'), limit(100)));
    return snap.docs
      .map((d) => ({ ...(d.data() as Banner), id: d.id }))
      .sort((a, b) => (a.sortOrder || 0) - (b.sortOrder || 0));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'banners');
  }
}

export async function fetchPublishedProducts(): Promise<Product[]> {
  const q = query(collection(db, 'products'), where('status', '==', 'published'), limit(120));
  const snap = await getDocs(q);
  return snap.docs.map((d) => ({ ...(d.data() as Product), id: d.id }));
}

export async function fetchAllProductsAdmin(): Promise<Product[]> {
  try {
    const snap = await getDocs(query(collection(db, 'products'), limit(300)));
    return snap.docs.map((d) => ({ ...(d.data() as Product), id: d.id }));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'products');
  }
}

export async function fetchPublishedVariantsForProduct(productId: string): Promise<ProductVariant[]> {
  const q = query(
    collection(db, 'products', productId, 'variants'),
    where('active', '==', true),
    where('isPublished', '==', true),
    limit(50)
  );
  const snap = await getDocs(q);
  return snap.docs.map((d) => ({ ...(d.data() as ProductVariant), id: d.id, productId }));
}

export async function fetchAllVariantsForProductAdmin(productId: string): Promise<ProductVariant[]> {
  try {
    const snap = await getDocs(query(collection(db, 'products', productId, 'variants'), limit(100)));
    return snap.docs.map((d) => ({ ...(d.data() as ProductVariant), id: d.id, productId }));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, `products/${productId}/variants`);
  }
}

export async function fetchProductRevisionsAdmin(): Promise<ProductRevision[]> {
  try {
    const snap = await getDocs(query(collection(db, 'product_revisions'), limit(150)));
    return snap.docs.map((d) => ({ ...(d.data() as ProductRevision), id: d.id }));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'product_revisions');
  }
}

export async function fetchApprovedReviews(productId?: string): Promise<ProductReview[]> {
  const constraints = [where('approved', '==', true), limit(60)];
  if (productId) {
    constraints.unshift(where('productId', '==', productId));
  }
  const snap = await getDocs(query(collection(db, 'reviews'), ...constraints));
  return snap.docs.map((d) => ({ ...(d.data() as ProductReview), id: d.id }));
}

export async function fetchAllReviewsAdmin(): Promise<ProductReview[]> {
  try {
    const snap = await getDocs(query(collection(db, 'reviews'), limit(200)));
    return snap.docs.map((d) => ({ ...(d.data() as ProductReview), id: d.id }));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'reviews');
  }
}

export async function submitCustomerReview(
  productId: string,
  customerName: string,
  rating: number,
  comment: string
): Promise<void> {
  const userId = requireSignedInUid();
  const id = generateId('rev');
  try {
    await setDoc(doc(db, 'reviews', id), {
      productId,
      userId,
      customerName: customerName.trim().slice(0, 120),
      rating: Math.max(1, Math.min(5, Math.round(rating))),
      comment: comment.trim().slice(0, 1000),
      approved: false,
      verifiedPurchase: false,
      createdAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `reviews/${id}`);
  }
}

export async function fetchActiveShippingRates(): Promise<ShippingRate[]> {
  const q = query(collection(db, 'shipping_rates'), where('active', '==', true), limit(60));
  const snap = await getDocs(q);
  return snap.docs
    .map((d) => ({ ...(d.data() as ShippingRate), id: d.id }))
    .sort((a, b) => (a.sortOrder || 0) - (b.sortOrder || 0));
}

export async function fetchAllShippingRatesAdmin(): Promise<ShippingRate[]> {
  try {
    const snap = await getDocs(query(collection(db, 'shipping_rates'), limit(100)));
    return snap.docs
      .map((d) => ({ ...(d.data() as ShippingRate), id: d.id }))
      .sort((a, b) => (a.sortOrder || 0) - (b.sortOrder || 0));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'shipping_rates');
  }
}

// ---- Admin Product Management ----
export interface ProductFormPayload {
  name: string;
  nameEn: string;
  slug: string;
  shortDescription: string;
  description: string;
  images: string[];
  videoUrl: string;
  originalPrice: number;
  salePrice: number;
  categoryId: string;
  subCategoryId: string;
  stock: number;
  sku: string;
  hasVariants: boolean;
  colors: string[];
  sizes: string[];
  specs: { label: string; value: string }[];
  relatedProductIds: string[];
  featured: boolean;
  bestSeller: boolean;
  isNew: boolean;
}

export type VariantDraftInput = Omit<ProductVariant, 'productId' | 'isPublished' | 'createdAt' | 'updatedAt'>;

export async function createProductWithWorkflow(
  payload: ProductFormPayload,
  variants: VariantDraftInput[],
  submitForReview: boolean,
  actor: ActorContext
): Promise<string> {
  const id = generateId('prod');
  const status = submitForReview ? 'pending_review' : 'draft';
  const salePrice = Number(payload.salePrice);
  const originalPrice = Number(payload.originalPrice);

  try {
    const batch = writeBatch(db);
    batch.set(doc(db, 'products', id), {
      name: payload.name.trim(),
      nameEn: payload.nameEn.trim(),
      slug: sanitizeDocId(payload.slug || slugify(payload.name)),
      shortDescription: payload.shortDescription.trim(),
      description: payload.description.trim(),
      images: payload.images.map((u) => u.trim()).filter(Boolean),
      videoUrl: payload.videoUrl.trim(),
      originalPrice,
      salePrice,
      discountPercent: calcDiscountPercent(originalPrice, salePrice),
      categoryId: payload.categoryId,
      subCategoryId: payload.subCategoryId || '',
      stock: Number(payload.stock),
      sku: payload.sku.trim(),
      hasVariants: Boolean(payload.hasVariants && variants.length > 0),
      colors: payload.colors,
      sizes: payload.sizes,
      specs: payload.specs,
      relatedProductIds: payload.relatedProductIds,
      status,
      featured: payload.featured,
      bestSeller: payload.bestSeller,
      isNew: payload.isNew,
      salesCount: 0,
      ratingAvg: 0,
      reviewCount: 0,
      rejectionReason: '',
      createdBy: actor.uid || '',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    if (payload.hasVariants && variants.length > 0) {
      for (const v of variants) {
        const vid = sanitizeDocId(v.id || generateId('var'));
        batch.set(doc(db, 'products', id, 'variants', vid), {
          id: vid,
          productId: id,
          sku: v.sku || '',
          color: v.color || '',
          size: v.size || '',
          originalPrice: Number(v.originalPrice),
          salePrice: Number(v.salePrice),
          stock: Number(v.stock),
          active: v.active,
          isPublished: false,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
    }

    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `products/${id}`);
  }

  if (submitForReview) {
    await createNotification({
      type: 'product_submitted',
      title: `منتج جديد بانتظار المراجعة: ${payload.name}`,
      message: `تم إرسال المنتج بواسطة ${actor.displayName} لاعتماده قبل النشر.`,
      targetId: id,
      targetType: 'product',
      read: false,
    });
  }
  await writeAuditLog(actor, 'product.created', 'product', id, payload.name);
  return id;
}

export async function updateNonPublishedProduct(
  product: Product,
  payload: ProductFormPayload,
  variants: VariantDraftInput[],
  submitForReview: boolean,
  _actor: ActorContext
): Promise<void> {
  const salePrice = Number(payload.salePrice);
  const originalPrice = Number(payload.originalPrice);

  try {
    const existingVars = await getDocs(collection(db, 'products', product.id, 'variants'));
    const batch = writeBatch(db);

    batch.update(doc(db, 'products', product.id), {
      name: payload.name.trim(),
      nameEn: payload.nameEn.trim(),
      slug: sanitizeDocId(payload.slug || slugify(payload.name)),
      shortDescription: payload.shortDescription.trim(),
      description: payload.description.trim(),
      images: payload.images.map((u) => u.trim()).filter(Boolean),
      videoUrl: payload.videoUrl.trim(),
      originalPrice,
      salePrice,
      discountPercent: calcDiscountPercent(originalPrice, salePrice),
      categoryId: payload.categoryId,
      subCategoryId: payload.subCategoryId || '',
      stock: Number(payload.stock),
      sku: payload.sku.trim(),
      hasVariants: Boolean(payload.hasVariants && variants.length > 0),
      colors: payload.colors,
      sizes: payload.sizes,
      specs: payload.specs,
      relatedProductIds: payload.relatedProductIds,
      featured: payload.featured,
      bestSeller: payload.bestSeller,
      isNew: payload.isNew,
      status: submitForReview ? 'pending_review' : product.status,
      updatedAt: serverTimestamp(),
    });

    for (const d of existingVars.docs) {
      batch.delete(d.ref);
    }
    if (payload.hasVariants && variants.length > 0) {
      for (const v of variants) {
        const vid = sanitizeDocId(v.id || generateId('var'));
        batch.set(doc(db, 'products', product.id, 'variants', vid), {
          id: vid,
          productId: product.id,
          sku: v.sku || '',
          color: v.color || '',
          size: v.size || '',
          originalPrice: Number(v.originalPrice),
          salePrice: Number(v.salePrice),
          stock: Number(v.stock),
          active: v.active,
          isPublished: false,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
    }

    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `products/${product.id}`);
  }
}

export async function submitPublishedProductRevision(
  product: Product,
  payload: ProductFormPayload,
  changeSummary: string,
  actor: ActorContext
): Promise<string> {
  const id = generateId('rev');
  try {
    await setDoc(doc(db, 'product_revisions', id), {
      productId: product.id,
      productName: product.name,
      changeSummary: changeSummary.trim() || 'تعديل بيانات المنتج المنشور',
      proposedData: payload,
      changedFields: Object.keys(payload),
      status: 'pending_review',
      submittedBy: auth.currentUser?.uid || actor.uid,
      submittedByName: actor.displayName,
      submittedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `product_revisions/${id}`);
  }
  await createNotification({
    type: 'product_edited',
    title: `طلب تعديل منتج: ${product.name}`,
    message: changeSummary,
    targetId: id,
    targetType: 'revision',
    read: false,
  });
  return id;
}

export async function approveAndPublishProduct(product: Product, actor: ActorContext): Promise<void> {
  try {
    const varsSnap = await getDocs(collection(db, 'products', product.id, 'variants'));
    const batch = writeBatch(db);
    batch.update(doc(db, 'products', product.id), {
      status: 'published',
      rejectionReason: '',
      publishedAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    for (const v of varsSnap.docs) {
      batch.update(v.ref, { isPublished: true, updatedAt: serverTimestamp() });
    }
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `products/${product.id}`);
  }
  await writeAuditLog(actor, 'product.published', 'product', product.id, product.name);
}

export async function rejectProductReview(product: Product, reason: string, actor: ActorContext): Promise<void> {
  try {
    await updateDoc(doc(db, 'products', product.id), {
      status: 'rejected',
      rejectionReason: reason.trim(),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `products/${product.id}`);
  }
  await writeAuditLog(actor, 'product.rejected', 'product', product.id, reason.trim());
}

export async function setProductLifecycleStatus(
  product: Product,
  nextStatus: 'draft' | 'archived' | 'published',
  actor: ActorContext
): Promise<void> {
  try {
    await updateDoc(doc(db, 'products', product.id), {
      status: nextStatus,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `products/${product.id}`);
  }
  await writeAuditLog(actor, `product.${nextStatus}`, 'product', product.id, product.name);
}

export async function approveProductRevision(revision: ProductRevision, actor: ActorContext): Promise<void> {
  const p = revision.proposedData;
  const updateFields: Record<string, unknown> = { updatedAt: serverTimestamp() };
  if (p.name !== undefined) updateFields.name = String(p.name).trim();
  if (p.nameEn !== undefined) updateFields.nameEn = String(p.nameEn).trim();
  if (p.slug !== undefined && String(p.slug).trim()) updateFields.slug = sanitizeDocId(String(p.slug));
  if (p.shortDescription !== undefined) updateFields.shortDescription = String(p.shortDescription).trim();
  if (p.description !== undefined) updateFields.description = String(p.description).trim();
  if (p.videoUrl !== undefined) updateFields.videoUrl = String(p.videoUrl).trim();
  if (p.categoryId) updateFields.categoryId = p.categoryId;
  if (p.subCategoryId !== undefined) updateFields.subCategoryId = p.subCategoryId || '';
  if (p.sku !== undefined) updateFields.sku = String(p.sku).trim();
  if (p.stock !== undefined) updateFields.stock = Number(p.stock);
  if (Array.isArray(p.images)) updateFields.images = p.images.map((u) => String(u).trim()).filter(Boolean);
  if (Array.isArray(p.colors)) updateFields.colors = p.colors;
  if (Array.isArray(p.sizes)) updateFields.sizes = p.sizes;
  if (Array.isArray(p.specs)) updateFields.specs = p.specs;
  if (Array.isArray(p.relatedProductIds)) updateFields.relatedProductIds = p.relatedProductIds;
  if (p.featured !== undefined) updateFields.featured = Boolean(p.featured);
  if (p.bestSeller !== undefined) updateFields.bestSeller = Boolean(p.bestSeller);
  if (p.isNew !== undefined) updateFields.isNew = Boolean(p.isNew);
  if (p.originalPrice !== undefined || p.salePrice !== undefined) {
    const salePrice = Number(p.salePrice ?? p.originalPrice ?? 0);
    const originalPrice = Number(p.originalPrice ?? salePrice);
    updateFields.originalPrice = originalPrice;
    updateFields.salePrice = salePrice;
    updateFields.discountPercent = calcDiscountPercent(originalPrice, salePrice);
  }

  try {
    const batch = writeBatch(db);
    batch.update(doc(db, 'products', revision.productId), updateFields);
    batch.update(doc(db, 'product_revisions', revision.id), {
      status: 'approved',
      reviewedBy: auth.currentUser?.uid || actor.uid,
      reviewedByName: actor.displayName,
      reviewedAt: serverTimestamp(),
    });
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `product_revisions/${revision.id}`);
  }
  await writeAuditLog(actor, 'product.revision_approved', 'product', revision.productId, revision.changeSummary);
}

export async function rejectProductRevision(
  revision: ProductRevision,
  reason: string,
  actor: ActorContext
): Promise<void> {
  try {
    await updateDoc(doc(db, 'product_revisions', revision.id), {
      status: 'rejected',
      rejectionReason: reason.trim(),
      reviewedBy: auth.currentUser?.uid || actor.uid,
      reviewedByName: actor.displayName,
      reviewedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `product_revisions/${revision.id}`);
  }
  await writeAuditLog(actor, 'product.revision_rejected', 'product', revision.productId, reason.trim());
}

export async function deleteProductAdmin(product: Product, actor: ActorContext): Promise<void> {
  try {
    const varsSnap = await getDocs(collection(db, 'products', product.id, 'variants'));
    const batch = writeBatch(db);
    for (const v of varsSnap.docs) batch.delete(v.ref);
    batch.delete(doc(db, 'products', product.id));
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `products/${product.id}`);
  }
  await writeAuditLog(actor, 'product.deleted', 'product', product.id, product.name);
}

// ---- Categories, Banners, Shipping, Coupons, Settings ----
export async function saveCategoryAdmin(
  category: Omit<Category, 'createdAt' | 'updatedAt'>,
  isNew: boolean,
  _actor: ActorContext
): Promise<void> {
  const id = isNew ? generateId('cat') : sanitizeDocId(category.id);
  try {
    await setDoc(
      doc(db, 'categories', id),
      {
        id,
        name: category.name.trim(),
        nameEn: category.nameEn.trim(),
        slug: sanitizeDocId(category.slug || slugify(category.name)),
        description: category.description.trim(),
        parentId: category.parentId || '',
        iconName: category.iconName || 'Tag',
        imageUrl: category.imageUrl || '',
        sortOrder: Number(category.sortOrder),
        active: category.active,
        ...(isNew ? { createdAt: serverTimestamp() } : {}),
        updatedAt: serverTimestamp(),
      },
      { merge: true }
    );
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `categories/${id}`);
  }
}

export async function deleteCategoryAdmin(categoryId: string, _name: string, _actor: ActorContext): Promise<void> {
  try {
    await deleteDoc(doc(db, 'categories', categoryId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `categories/${categoryId}`);
  }
}

export async function swapCategoryOrderAdmin(catA: Category, catB: Category, _actor: ActorContext): Promise<void> {
  try {
    const batch = writeBatch(db);
    batch.update(doc(db, 'categories', catA.id), { sortOrder: catB.sortOrder, updatedAt: serverTimestamp() });
    batch.update(doc(db, 'categories', catB.id), { sortOrder: catA.sortOrder, updatedAt: serverTimestamp() });
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, 'categories');
  }
}

export async function saveBannerAdmin(
  banner: Omit<Banner, 'createdAt' | 'updatedAt'>,
  isNew: boolean,
  _actor: ActorContext
): Promise<void> {
  const id = isNew ? generateId('banner') : sanitizeDocId(banner.id);
  try {
    await setDoc(
      doc(db, 'banners', id),
      {
        id,
        title: banner.title.trim(),
        subtitle: banner.subtitle.trim(),
        ctaText: banner.ctaText.trim(),
        ctaLink: banner.ctaLink.trim(),
        imageUrl: banner.imageUrl.trim(),
        placement: banner.placement,
        sortOrder: Number(banner.sortOrder),
        active: banner.active,
        ...(isNew ? { createdAt: serverTimestamp() } : {}),
        updatedAt: serverTimestamp(),
      },
      { merge: true }
    );
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `banners/${id}`);
  }
}

export async function deleteBannerAdmin(id: string, _actor: ActorContext): Promise<void> {
  try {
    await deleteDoc(doc(db, 'banners', id));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `banners/${id}`);
  }
}

export async function saveShippingRateAdmin(
  rate: Omit<ShippingRate, 'updatedAt'>,
  isNew: boolean,
  _actor: ActorContext
): Promise<void> {
  const id = isNew ? sanitizeDocId(rate.governorateNameEn || generateId('gov')) : sanitizeDocId(rate.id);
  try {
    await setDoc(
      doc(db, 'shipping_rates', id),
      {
        id,
        governorateName: rate.governorateName.trim(),
        governorateNameEn: rate.governorateNameEn.trim(),
        cost: Number(rate.cost),
        estimatedDays: rate.estimatedDays.trim(),
        areas: rate.areas.slice(0, 40),
        active: rate.active,
        sortOrder: Number(rate.sortOrder),
        updatedAt: serverTimestamp(),
      },
      { merge: true }
    );
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `shipping_rates/${id}`);
  }
}

export async function seedAllEgyptianGovernoratesAdmin(_actor: ActorContext): Promise<void> {
  try {
    const batch = writeBatch(db);
    EGYPT_GOVERNORATES_SEED.forEach((gov, idx) => {
      batch.set(doc(db, 'shipping_rates', gov.id), {
        id: gov.id,
        governorateName: gov.governorateName,
        governorateNameEn: gov.governorateNameEn,
        cost: gov.cost,
        estimatedDays: gov.estimatedDays,
        areas: gov.areas,
        active: true,
        sortOrder: idx + 1,
        updatedAt: serverTimestamp(),
      });
    });
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, 'shipping_rates');
  }
}

export async function saveCouponAdmin(
  coupon: Omit<Coupon, 'id' | 'usedCount' | 'createdAt' | 'updatedAt'> & { usedCount?: number },
  isNew: boolean,
  _actor: ActorContext
): Promise<void> {
  const code = coupon.code.trim().toUpperCase().replace(/[^A-Z0-9_\-]/g, '');
  if (code.length < 2) throw new Error('كود الكوبون يجب أن يتكون من أحرف أو أرقام إنجليزية.');
  try {
    await setDoc(
      doc(db, 'coupons', code),
      {
        code,
        discountType: coupon.discountType,
        discountValue: Number(coupon.discountValue),
        minOrderAmount: Number(coupon.minOrderAmount),
        maxUses: Number(coupon.maxUses),
        usedCount: Number(coupon.usedCount || 0),
        startDate: coupon.startDate || '',
        endDate: coupon.endDate || '',
        applicableCategoryIds: coupon.applicableCategoryIds || [],
        applicableProductIds: coupon.applicableProductIds || [],
        active: coupon.active,
        ...(isNew ? { createdAt: serverTimestamp() } : {}),
        updatedAt: serverTimestamp(),
      },
      { merge: true }
    );
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `coupons/${code}`);
  }
}

export async function fetchAllCouponsAdmin(): Promise<Coupon[]> {
  try {
    const snap = await getDocs(query(collection(db, 'coupons'), limit(150)));
    return snap.docs.map((d) => ({ ...(d.data() as Coupon), id: d.id, code: d.id }));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'coupons');
  }
}

export async function validateCouponForCart(
  rawCode: string,
  _cart: CartItem[],
  subtotal: number
): Promise<{ coupon: Coupon; discountAmount: number }> {
  const code = rawCode.trim().toUpperCase().replace(/[^A-Z0-9_\-]/g, '');
  if (!code) throw new Error('يرجى إدخال كود الخصم.');
  const snap = await getDoc(doc(db, 'coupons', code)).catch(() => null);
  if (!snap || !snap.exists()) {
    throw new Error('كود الخصم غير موجود أو غير مفعل.');
  }
  const coupon = { ...(snap.data() as Coupon), id: snap.id, code: snap.id };
  if (!coupon.active) throw new Error('كود الخصم غير مفعل.');

  const today = new Date().toISOString().slice(0, 10);
  if (coupon.startDate && today < coupon.startDate) throw new Error('كود الخصم لم يبدأ بعد.');
  if (coupon.endDate && today > coupon.endDate) throw new Error('انتهت صلاحية كود الخصم.');
  if (coupon.maxUses > 0 && coupon.usedCount >= coupon.maxUses) {
    throw new Error('تم استنفاد الحد الأقصى لاستخدام الكوبون.');
  }
  if (subtotal < (coupon.minOrderAmount || 0)) {
    throw new Error(`الحد الأدنى للطلب لاستخدام الكوبون هو ${coupon.minOrderAmount} ج.م.`);
  }

  const rawDiscount =
    coupon.discountType === 'percent'
      ? Math.round((subtotal * Number(coupon.discountValue)) / 100)
      : Number(coupon.discountValue);
  const discountAmount = Math.min(subtotal, Math.max(0, rawDiscount));
  return { coupon, discountAmount };
}

export async function saveStoreSettingsAdmin(settings: StoreSettings, _actor: ActorContext): Promise<void> {
  try {
    await setDoc(
      doc(db, 'store_settings', 'main'),
      {
        ...settings,
        id: 'main',
        currency: 'EGP',
        codFee: Number(settings.codFee),
        freeShippingThreshold: Number(settings.freeShippingThreshold),
        taxRate: Number(settings.taxRate),
        updatedAt: serverTimestamp(),
      },
      { merge: true }
    );
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, 'store_settings/main');
  }
}

// ---- Checkout, Tracking & Orders ----
export interface CheckoutInput {
  idempotencyKey: string;
  customerName: string;
  phone: string;
  altPhone: string;
  governorateId: string;
  city: string;
  address: string;
  notes: string;
  paymentMethod: PaymentMethod;
  couponCode: string;
  cart: CartItem[];
}

export async function placeOrderAtomic(input: CheckoutInput): Promise<{
  orderId: string;
  orderNumber: string;
  trackingKey: string;
  total: number;
  paymentRedirectUrl?: string;
  paymentNotice?: string;
}> {
  if (input.cart.length === 0) throw new Error('سلة المشتريات فارغة.');
  const phoneDigits = normalizePhone(input.phone);
  if (phoneDigits.length < 10) throw new Error('يرجى إدخال رقم هاتف مصري صحيح.');
  if (!input.customerName.trim() || !input.governorateId || !input.address.trim()) {
    throw new Error('يرجى استكمال الاسم والمحافظة والعنوان بالتفصيل.');
  }

  // Fetch authoritative prices, shipping rate, and settings from Firestore
  const [settings, govSnap] = await Promise.all([
    fetchStoreSettings().catch(() => DEFAULT_STORE_SETTINGS),
    getDoc(doc(db, 'shipping_rates', input.governorateId)),
  ]);
  if (!govSnap.exists()) {
    throw new Error('المحافظة المختارة غير متاحة للشحن حالياً.');
  }
  const gov = govSnap.data() as ShippingRate;

  const itemsSummary: OrderItemSummary[] = [];
  let subtotal = 0;
  let itemCount = 0;

  for (const cartItem of input.cart) {
    const prodSnap = await getDoc(doc(db, 'products', cartItem.productId));
    if (!prodSnap.exists()) throw new Error(`المنتج "${cartItem.productName}" لم يعد متاحاً.`);
    const prod = prodSnap.data() as Product;
    if (prod.status !== 'published') throw new Error(`المنتج "${prod.name}" غير متاح للطلب حالياً.`);

    let unitPrice = Number(prod.salePrice || prod.originalPrice || 0);
    let availableStock = Number(prod.stock || 0);

    if (cartItem.variantId) {
      const varSnap = await getDoc(doc(db, 'products', cartItem.productId, 'variants', cartItem.variantId));
      if (varSnap.exists()) {
        const variant = varSnap.data() as ProductVariant;
        unitPrice = Number(variant.salePrice || variant.originalPrice || unitPrice);
        availableStock = Number(variant.stock || 0);
      }
    }

    const qty = Math.max(1, Math.floor(Number(cartItem.quantity || 1)));
    if (availableStock < qty) {
      throw new Error(`المخزون المتاح من "${prod.name}" هو ${availableStock} فقط.`);
    }

    const lineTotal = unitPrice * qty;
    subtotal += lineTotal;
    itemCount += qty;
    itemsSummary.push({
      productId: cartItem.productId,
      variantId: cartItem.variantId || '',
      productName: prod.name,
      sku: cartItem.sku || prod.sku || '',
      color: cartItem.color || '',
      size: cartItem.size || '',
      quantity: qty,
      unitPrice,
      lineTotal,
      imageUrl: (prod.images && prod.images[0]) || cartItem.imageUrl || '',
    });
  }

  let discount = 0;
  let appliedCoupon = '';
  if (input.couponCode.trim()) {
    const { coupon, discountAmount } = await validateCouponForCart(input.couponCode, input.cart, subtotal);
    discount = discountAmount;
    appliedCoupon = coupon.code;
  }

  const freeThreshold = Number(settings.freeShippingThreshold || 0);
  const shippingCost = freeThreshold > 0 && subtotal - discount >= freeThreshold ? 0 : Number(gov.cost || 0);
  const codFee = input.paymentMethod === 'cod' && settings.codEnabled ? Number(settings.codFee || 0) : 0;
  const total = Math.max(0, subtotal - discount + shippingCost + codFee);

  const orderId = sanitizeDocId(input.idempotencyKey || generateId('ord'));
  const orderNumber = `DT-${String(Date.now()).slice(-6)}${Math.floor(10 + Math.random() * 89)}`;
  const trackingKey = sanitizeDocId(`${orderNumber}_${phoneDigits}`);
  const paymentId = generateId('pay');
  const notifId = generateId('notif');
  const initialHistory = [
    {
      status: 'new' as OrderStatus,
      note: 'تم استلام الطلب بنجاح',
      atIso: new Date().toISOString(),
      by: input.customerName.trim(),
    },
  ];
  const uid = auth.currentUser?.uid || '';

  const batch = writeBatch(db);
  batch.set(doc(db, 'orders', orderId), {
    orderNumber,
    idempotencyKey: input.idempotencyKey,
    userId: uid,
    customerName: input.customerName.trim().slice(0, 120),
    phone: input.phone.trim().slice(0, 30),
    altPhone: input.altPhone.trim().slice(0, 30),
    governorateId: input.governorateId,
    governorateName: gov.governorateName || '',
    city: input.city.trim().slice(0, 100),
    address: input.address.trim().slice(0, 400),
    notes: input.notes.trim().slice(0, 500),
    paymentMethod: input.paymentMethod,
    paymentGateway: input.paymentMethod === 'online' ? 'paymob' : 'cod',
    paymentStatus: 'unpaid',
    status: 'new',
    couponCode: appliedCoupon,
    subtotal,
    discount,
    shippingCost,
    codFee,
    total,
    itemCount,
    itemsSummary,
    statusHistory: initialHistory,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  batch.set(doc(db, 'order_tracking', trackingKey), {
    orderId,
    orderNumber,
    status: 'new',
    paymentStatus: 'unpaid',
    paymentMethod: input.paymentMethod,
    governorateName: gov.governorateName || '',
    itemCount,
    total,
    statusHistory: initialHistory,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  batch.set(doc(db, 'payments', paymentId), {
    orderId,
    orderNumber,
    amount: total,
    currency: 'EGP',
    method: input.paymentMethod,
    gateway: input.paymentMethod === 'online' ? 'paymob' : 'cod',
    status: 'pending',
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  batch.set(doc(db, 'notifications', notifId), {
    type: 'new_order',
    title: `طلب جديد ${orderNumber}`,
    message: `طلب بقيمة ${total} ج.م من ${input.customerName.trim()} (${gov.governorateName || ''})`,
    targetId: orderId,
    targetType: 'order',
    read: false,
    createdAt: serverTimestamp(),
  });

  try {
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `orders/${orderId}`);
  }

  let paymentRedirectUrl: string | undefined;
  let paymentNotice: string | undefined;

  if (input.paymentMethod === 'online') {
    paymentNotice =
      'تم تسجيل طلبك بنجاح. تفعيل الدفع الإلكتروني المباشر يتطلب ربط مفاتيح Paymob على الخادم قبل تحصيل المبلغ.';
  }

  return {
    orderId,
    orderNumber,
    trackingKey,
    total,
    paymentRedirectUrl,
    paymentNotice,
  };
}

export async function lookupOrderTracking(orderNumber: string, phone: string): Promise<OrderTracking | null> {
  const cleanNum = orderNumber.trim().toUpperCase();
  const phoneDigits = normalizePhone(phone);
  if (!cleanNum || phoneDigits.length < 8) return null;
  const trackingKey = sanitizeDocId(`${cleanNum}_${phoneDigits}`);
  const snap = await getDoc(doc(db, 'order_tracking', trackingKey)).catch(() => null);
  if (!snap || !snap.exists()) return null;
  return { ...(snap.data() as OrderTracking), id: snap.id };
}

export async function fetchAllOrdersAdmin(): Promise<Order[]> {
  try {
    const snap = await getDocs(query(collection(db, 'orders'), orderBy('createdAt', 'desc'), limit(200)));
    return snap.docs.map((d) => ({ ...(d.data() as Order), id: d.id }));
  } catch {
    const snap = await getDocs(query(collection(db, 'orders'), limit(200)));
    return snap.docs.map((d) => ({ ...(d.data() as Order), id: d.id }));
  }
}

export async function updateOrderStatusAdmin(
  order: Order,
  nextStatus: OrderStatus,
  note: string,
  actor: ActorContext,
  nextPaymentStatus?: PaymentStatus
): Promise<void> {
  const history = [
    ...(Array.isArray(order.statusHistory) ? order.statusHistory : []),
    {
      status: nextStatus,
      note: note.trim() || `تحديث حالة الطلب إلى ${nextStatus}`,
      atIso: new Date().toISOString(),
      by: actor.displayName,
    },
  ];
  const updatePayload: Record<string, unknown> = {
    status: nextStatus,
    statusHistory: history,
    updatedAt: serverTimestamp(),
  };
  if (nextPaymentStatus) updatePayload.paymentStatus = nextPaymentStatus;

  const phoneDigits = normalizePhone(order.phone || '');
  const trackingKey = phoneDigits ? sanitizeDocId(`${order.orderNumber}_${phoneDigits}`) : '';

  try {
    const batch = writeBatch(db);
    batch.update(doc(db, 'orders', order.id), updatePayload);
    if (trackingKey) {
      batch.set(
        doc(db, 'order_tracking', trackingKey),
        {
          orderId: order.id,
          orderNumber: order.orderNumber,
          status: nextStatus,
          paymentStatus: nextPaymentStatus || order.paymentStatus,
          statusHistory: history,
          updatedAt: serverTimestamp(),
        },
        { merge: true }
      );
    }

    // Safely decrement stock when order transitions from new/pending_review to confirmed
    if ((order.status === 'new' || order.status === 'pending_review') && nextStatus === 'confirmed') {
      for (const item of order.itemsSummary || []) {
        const prodRef = doc(db, 'products', item.productId);
        const prodSnap = await getDoc(prodRef);
        if (prodSnap.exists()) {
          const pData = prodSnap.data() as Product;
          batch.update(prodRef, {
            stock: Math.max(0, Number(pData.stock || 0) - Number(item.quantity || 0)),
            salesCount: Number(pData.salesCount || 0) + Number(item.quantity || 0),
            updatedAt: serverTimestamp(),
          });
        }
      }
    }

    if (order.userId) {
      const typeMap: Partial<Record<OrderStatus, NotificationItem['type']>> = {
        confirmed: 'order_confirmed',
        preparing: 'order_preparing',
        shipped: 'order_shipped',
        delivered: 'order_delivered',
        cancelled: 'order_cancelled',
      };
      const labelMap: Partial<Record<OrderStatus, string>> = {
        confirmed: 'تم تأكيد طلبك',
        preparing: 'جاري تجهيز طلبك',
        shipped: 'تم شحن طلبك',
        delivered: 'تم تسليم طلبك',
        cancelled: 'تم إلغاء طلبك',
      };
      const notifId = generateId('notif');
      batch.set(doc(db, 'users', order.userId, 'notifications', notifId), {
        type: typeMap[nextStatus] || 'new_order',
        title: `${labelMap[nextStatus] || 'تحديث حالة الطلب'} ${order.orderNumber}`,
        message: note.trim() || `أصبحت حالة طلبك: ${labelMap[nextStatus] || nextStatus}`,
        targetId: order.id,
        targetType: 'order',
        read: false,
        createdAt: serverTimestamp(),
      });
    }

    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `orders/${order.id}`);
  }
  await writeAuditLog(actor, 'order.status_updated', 'order', order.id, `${order.orderNumber} -> ${nextStatus}`);
}

export async function fetchAllPaymentsAdmin(): Promise<PaymentRecord[]> {
  try {
    const snap = await getDocs(query(collection(db, 'payments'), limit(200)));
    return snap.docs.map((d) => ({ ...(d.data() as PaymentRecord), id: d.id }));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'payments');
  }
}

export async function fetchAllRefundsAdmin(): Promise<RefundRecord[]> {
  try {
    const snap = await getDocs(query(collection(db, 'refunds'), limit(150)));
    return snap.docs.map((d) => ({ ...(d.data() as RefundRecord), id: d.id }));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'refunds');
  }
}

export async function createRefundAdmin(
  payment: PaymentRecord,
  amount: number,
  reason: string,
  actor: ActorContext
): Promise<void> {
  const id = generateId('ref');
  try {
    await setDoc(doc(db, 'refunds', id), {
      paymentId: payment.id,
      orderId: payment.orderId,
      orderNumber: payment.orderNumber,
      amount: Number(amount),
      reason: reason.trim(),
      status: 'requested',
      processedBy: auth.currentUser?.uid || actor.uid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `refunds/${id}`);
  }
}

export async function fetchAllCustomersAdmin(): Promise<Customer[]> {
  const orders = await fetchAllOrdersAdmin();
  const map = new Map<string, Customer>();
  for (const o of orders) {
    const key = o.userId || normalizePhone(o.phone) || o.id;
    const prev = map.get(key);
    const spent = o.status !== 'cancelled' && o.status !== 'returned' ? Number(o.total || 0) : 0;
    if (prev) {
      prev.ordersCount += 1;
      prev.totalSpent += spent;
    } else {
      map.set(key, {
        id: key,
        fullName: o.customerName,
        phone: o.phone,
        altPhone: o.altPhone,
        governorateName: o.governorateName,
        city: o.city,
        lastAddress: o.address,
        ordersCount: 1,
        totalSpent: spent,
        lastOrderId: o.id,
        lastOrderAt: o.createdAt,
        createdAt: o.createdAt,
        updatedAt: o.updatedAt,
      });
    }
  }
  return Array.from(map.values());
}

export async function fetchNotificationsAdmin(): Promise<NotificationItem[]> {
  try {
    const snap = await getDocs(query(collection(db, 'notifications'), orderBy('createdAt', 'desc'), limit(50)));
    return snap.docs.map((d) => ({ ...(d.data() as NotificationItem), id: d.id }));
  } catch {
    const snap = await getDocs(query(collection(db, 'notifications'), limit(50)));
    return snap.docs.map((d) => ({ ...(d.data() as NotificationItem), id: d.id }));
  }
}

export async function markNotificationReadAdmin(id: string): Promise<void> {
  try {
    await updateDoc(doc(db, 'notifications', id), { read: true });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `notifications/${id}`);
  }
}

export async function fetchAuditLogsAdmin(): Promise<AuditLog[]> {
  try {
    const snap = await getDocs(query(collection(db, 'audit_logs'), orderBy('createdAt', 'desc'), limit(100)));
    return snap.docs.map((d) => ({ ...(d.data() as AuditLog), id: d.id }));
  } catch {
    const snap = await getDocs(query(collection(db, 'audit_logs'), limit(100)));
    return snap.docs.map((d) => ({ ...(d.data() as AuditLog), id: d.id }));
  }
}

export async function fetchAdminsList(): Promise<AdminMember[]> {
  try {
    const snap = await getDocs(query(collection(db, 'admins'), limit(100)));
    return snap.docs.map((d) => ({ ...(d.data() as AdminMember), uid: d.id }));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'admins');
  }
}

export async function saveAdminMember(
  member: { uid: string; email: string; displayName: string; role: AdminRole; permissions: string[]; active: boolean },
  isNew: boolean,
  actor: ActorContext
): Promise<void> {
  const uid = member.uid.trim();
  if (!uid) throw new Error('معرف المستخدم (UID) مطلوب.');
  try {
    await setDoc(
      doc(db, 'admins', uid),
      {
        uid,
        email: member.email.trim().toLowerCase(),
        displayName: member.displayName.trim(),
        role: member.role,
        permissions: member.role === 'owner_admin' ? SYSTEM_PERMISSIONS.map((p) => p.key) : member.permissions,
        active: member.active,
        ...(isNew ? { createdAt: serverTimestamp() } : {}),
        updatedAt: serverTimestamp(),
      },
      { merge: true }
    );
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `admins/${uid}`);
  }
  await writeAuditLog(actor, 'admin.role_updated', 'admin', uid, `${member.email} -> ${member.role}`);
}

export async function approveOrDeleteReviewAdmin(
  reviewId: string,
  action: 'approve' | 'delete',
  _actor: ActorContext
): Promise<void> {
  try {
    if (action === 'approve') {
      await updateDoc(doc(db, 'reviews', reviewId), { approved: true });
    } else {
      await deleteDoc(doc(db, 'reviews', reviewId));
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `reviews/${reviewId}`);
  }
}

// ---- Customer Account, Addresses, Orders & Personal Notifications ----
export async function fetchMyProfile(): Promise<CustomerProfile | null> {
  const uid = auth.currentUser?.uid;
  if (!uid) return null;
  const snap = await getDoc(doc(db, 'users', uid, 'private', 'profile'));
  if (!snap.exists()) return null;
  return { ...(snap.data() as CustomerProfile), id: uid };
}

export async function updateMyProfile(payload: {
  fullName: string;
  phone: string;
  altPhone: string;
}): Promise<void> {
  const uid = requireSignedInUid();
  try {
    await setDoc(
      doc(db, 'users', uid, 'private', 'profile'),
      {
        email: auth.currentUser?.email || '',
        fullName: payload.fullName.trim().slice(0, 120),
        phone: payload.phone.trim().slice(0, 30),
        altPhone: payload.altPhone.trim().slice(0, 30),
        avatarUrl: auth.currentUser?.photoURL || '',
        updatedAt: serverTimestamp(),
      },
      { merge: true }
    );
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `users/${uid}/private/profile`);
  }
}

export async function fetchMyAddresses(): Promise<CustomerAddress[]> {
  const uid = auth.currentUser?.uid;
  if (!uid) return [];
  const snap = await getDocs(query(collection(db, 'users', uid, 'addresses'), limit(30)));
  return snap.docs.map((d) => ({ ...(d.data() as CustomerAddress), id: d.id, userId: uid }));
}

export async function saveMyAddress(
  addr: Omit<CustomerAddress, 'id' | 'userId' | 'createdAt' | 'updatedAt'> & { id?: string }
): Promise<void> {
  const uid = requireSignedInUid();
  const id = addr.id ? sanitizeDocId(addr.id) : generateId('addr');
  try {
    if (addr.isDefault) {
      const existing = await getDocs(collection(db, 'users', uid, 'addresses'));
      const batch = writeBatch(db);
      for (const d of existing.docs) {
        if (d.id !== id && d.data().isDefault) {
          batch.update(d.ref, { isDefault: false });
        }
      }
      batch.set(
        doc(db, 'users', uid, 'addresses', id),
        {
          label: addr.label.trim() || 'المنزل',
          recipientName: addr.recipientName.trim(),
          phone: addr.phone.trim(),
          altPhone: addr.altPhone.trim(),
          governorateId: addr.governorateId || '',
          governorateName: addr.governorateName.trim(),
          city: addr.city.trim(),
          streetAddress: addr.streetAddress.trim(),
          isDefault: true,
          updatedAt: serverTimestamp(),
        },
        { merge: true }
      );
      await batch.commit();
      return;
    }

    await setDoc(
      doc(db, 'users', uid, 'addresses', id),
      {
        label: addr.label.trim() || 'المنزل',
        recipientName: addr.recipientName.trim(),
        phone: addr.phone.trim(),
        altPhone: addr.altPhone.trim(),
        governorateId: addr.governorateId || '',
        governorateName: addr.governorateName.trim(),
        city: addr.city.trim(),
        streetAddress: addr.streetAddress.trim(),
        isDefault: addr.isDefault,
        updatedAt: serverTimestamp(),
      },
      { merge: true }
    );
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `users/${uid}/addresses/${id}`);
  }
}

export async function deleteMyAddress(addressId: string): Promise<void> {
  const uid = requireSignedInUid();
  try {
    await deleteDoc(doc(db, 'users', uid, 'addresses', addressId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `users/${uid}/addresses/${addressId}`);
  }
}

export async function fetchMyOrders(): Promise<Order[]> {
  const uid = auth.currentUser?.uid;
  if (!uid) return [];
  const snap = await getDocs(query(collection(db, 'orders'), where('userId', '==', uid), limit(100)));
  return snap.docs.map((d) => ({ ...(d.data() as Order), id: d.id }));
}

export async function fetchMyNotifications(): Promise<NotificationItem[]> {
  const uid = auth.currentUser?.uid;
  if (!uid) return [];
  const snap = await getDocs(query(collection(db, 'users', uid, 'notifications'), limit(50)));
  return snap.docs.map((d) => ({ ...(d.data() as NotificationItem), id: d.id }));
}

export async function markMyNotificationRead(notificationId: string): Promise<void> {
  const uid = auth.currentUser?.uid;
  if (!uid) return;
  try {
    await updateDoc(doc(db, 'users', uid, 'notifications', notificationId), { read: true });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `users/${uid}/notifications/${notificationId}`);
  }
}

export async function markAllMyNotificationsRead(): Promise<void> {
  const uid = auth.currentUser?.uid;
  if (!uid) return;
  const snap = await getDocs(
    query(collection(db, 'users', uid, 'notifications'), where('read', '==', false), limit(50))
  );
  if (snap.empty) return;
  const batch = writeBatch(db);
  for (const d of snap.docs) {
    batch.update(d.ref, { read: true });
  }
  await batch.commit();
}

export async function sendNotificationAdmin(payload: {
  audience: 'user' | 'all_customers' | 'admin';
  userId?: string;
  type: NotificationItem['type'];
  title: string;
  message: string;
  targetId?: string;
  targetType?: string;
}): Promise<{ ok: boolean; sentCount: number }> {
  const cleanTitle = payload.title.trim().slice(0, 200);
  const cleanMessage = payload.message.trim().slice(0, 800);
  if (!cleanTitle || !cleanMessage) {
    throw new Error('عنوان الإشعار ونصه مطلوبان.');
  }

  if (payload.audience === 'admin') {
    await createNotification({
      type: payload.type,
      title: cleanTitle,
      message: cleanMessage,
      targetId: payload.targetId || '',
      targetType: payload.targetType || '',
      read: false,
    });
    return { ok: true, sentCount: 1 };
  }

  if (payload.audience === 'user') {
    if (!payload.userId) throw new Error('يرجى تحديد معرف العميل.');
    const id = generateId('notif');
    await setDoc(doc(db, 'users', payload.userId, 'notifications', id), {
      type: payload.type,
      title: cleanTitle,
      message: cleanMessage,
      targetId: payload.targetId || '',
      targetType: payload.targetType || 'promotion',
      read: false,
      createdAt: serverTimestamp(),
    });
    return { ok: true, sentCount: 1 };
  }

  // Broadcast to unique signed-in customers found in orders
  const orders = await fetchAllOrdersAdmin();
  const uniqueUids = Array.from(new Set(orders.map((o) => o.userId).filter(Boolean))).slice(0, 200);
  const batch = writeBatch(db);
  for (const uid of uniqueUids) {
    const id = generateId('notif');
    batch.set(doc(db, 'users', uid, 'notifications', id), {
      type: payload.type,
      title: cleanTitle,
      message: cleanMessage,
      targetId: payload.targetId || '',
      targetType: payload.targetType || 'promotion',
      read: false,
      createdAt: serverTimestamp(),
    });
  }
  if (uniqueUids.length > 0) await batch.commit();
  return { ok: true, sentCount: uniqueUids.length };
}

// ---- Image Validation & Optimization (returns compact WebP data URL or use direct HTTPS URL) ----
export async function deleteStorageImagesByUrls(_urls: string[]): Promise<void> {
  // No external storage deletion required when using direct URLs or embedded optimized WebP thumbnails.
}

export async function uploadProductImageFile(file: File): Promise<string> {
  const allowedTypes = new Set(['image/jpeg', 'image/png', 'image/webp', 'image/avif']);
  if (!allowedTypes.has(file.type)) {
    throw new Error('نوع الملف غير مدعوم. يسمح فقط بصور JPG, PNG, WebP, AVIF.');
  }
  if (file.size > 5 * 1024 * 1024) {
    throw new Error('حجم الصورة يجب ألا يتجاوز 5 ميجابايت.');
  }

  return new Promise((resolve, reject) => {
    const img = new Image();
    const objectUrl = URL.createObjectURL(file);
    img.onload = () => {
      URL.revokeObjectURL(objectUrl);
      const maxDim = 900;
      let { width, height } = img;
      if (width > maxDim || height > maxDim) {
        if (width >= height) {
          height = Math.round((height * maxDim) / width);
          width = maxDim;
        } else {
          width = Math.round((width * maxDim) / height);
          height = maxDim;
        }
      }
      const canvas = document.createElement('canvas');
      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        reject(new Error('تعذر معالجة الصورة في المتصفح.'));
        return;
      }
      ctx.drawImage(img, 0, 0, width, height);
      const dataUrl = canvas.toDataURL('image/webp', 0.72);
      if (dataUrl.length > 420_000) {
        reject(new Error('حجم الصورة بعد الضغط كبير. يرجى استخدام رابط صورة خارجي أو صورة أصغر.'));
        return;
      }
      resolve(dataUrl);
    };
    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      reject(new Error('تعذر قراءة ملف الصورة.'));
    };
    img.src = objectUrl;
  });
}
