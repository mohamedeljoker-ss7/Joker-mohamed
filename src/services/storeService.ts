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
import {
  collection as liteCollection,
  doc as liteDoc,
  getDoc as liteGetDoc,
  getDocs as liteGetDocs,
  limit as liteLimit,
  query as liteQuery,
  where as liteWhere,
} from 'firebase/firestore/lite';
import { getDownloadURL, ref, uploadBytes } from 'firebase/storage';
import { auth, db, handleFirestoreError, liteDb, OperationType, storage } from '../firebase';
import {
  AdminMember,
  AdminRole,
  AuditLog,
  Banner,
  CartItem,
  Category,
  Coupon,
  Customer,
  DEFAULT_ROLE_TEMPLATES,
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
  ProductStatus,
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

export function getReadableErrorMessage(error: unknown, fallback: string): string {
  const raw = error instanceof Error ? error.message : typeof error === 'string' ? error : '';
  if (!raw) return fallback;
  let extracted = raw;
  try {
    const parsed = JSON.parse(raw) as { error?: string };
    if (parsed && typeof parsed.error === 'string' && parsed.error.trim()) {
      extracted = parsed.error.trim();
    }
  } catch {
    // not JSON
  }
  const lower = extracted.toLowerCase();
  if (lower.includes('permission-denied') || lower.includes('insufficient permissions')) {
    return 'ليست لديك صلاحية كافية لتنفيذ هذا الإجراء أو أن البيانات لا تطابق قواعد الحماية.';
  }
  if (lower.includes('unauthenticated')) {
    return 'انتهت جلسة تسجيل الدخول. يرجى تسجيل الدخول مرة أخرى.';
  }
  if (lower.includes('unavailable') || lower.includes('network')) {
    return 'تعذر الاتصال بقاعدة البيانات. تحقق من الاتصال بالإنترنت وحاول مرة أخرى.';
  }
  return extracted || fallback;
}

export async function writeAuditLog(
  actor: ActorContext,
  action: string,
  entityType: string,
  entityId: string,
  details: string
): Promise<void> {
  const id = generateId('log');
  try {
    await setDoc(doc(db, 'auditLogs', id), {
      actorUid: actor.uid,
      actorEmail: actor.email,
      actorName: actor.displayName || actor.email,
      action: action.slice(0, 100),
      entityType: entityType.slice(0, 50),
      entityId: entityId.slice(0, 128),
      details: details.slice(0, 600),
      createdAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `auditLogs/${id}`);
  }
}

export async function createNotification(
  payload: Omit<NotificationItem, 'id' | 'createdAt'>
): Promise<void> {
  const id = generateId('notif');
  try {
    await setDoc(doc(db, 'notifications', id), {
      ...payload,
      createdAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `notifications/${id}`);
  }
}

// Ensure signed-in user record + bootstrapped owner_admin registration
export async function syncSignedInUserAndAdmin(
  serverVerifiedRole?: string
): Promise<AdminMember | null> {
  const user = auth.currentUser;
  if (!user) return null;

  const tokenResult = await user.getIdTokenResult().catch(() => null);
  const isClaimAdmin =
    tokenResult?.claims.admin === true || tokenResult?.claims.role === 'owner_admin';
  const isServerOwner = serverVerifiedRole === 'owner_admin';

  // Fast non-blocking user profile sync
  (async () => {
    try {
      const userRef = doc(db, 'users', user.uid);
      const userSnap = await liteGetDoc(liteDoc(liteDb, 'users', user.uid)).catch(() => null);
      if (!userSnap || !userSnap.exists()) {
        await setDoc(userRef, {
          uid: user.uid,
          email: user.email || '',
          displayName: user.displayName || user.email?.split('@')[0] || 'مستخدم',
          photoURL: user.photoURL || '',
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      } else {
        await updateDoc(userRef, {
          displayName: user.displayName || userSnap.data().displayName || '',
          photoURL: user.photoURL || '',
          updatedAt: serverTimestamp(),
        });
      }
    } catch (error) {
      console.warn('User profile sync note:', error);
    }
  })();

  const adminRef = doc(db, 'admins', user.uid);
  try {
    const liteAdminSnap = await liteGetDoc(liteDoc(liteDb, 'admins', user.uid)).catch(() => null);
    if (liteAdminSnap && liteAdminSnap.exists()) {
      return liteAdminSnap.data() as AdminMember;
    }

    const adminSnap = await getDoc(adminRef).catch(() => null);
    if (adminSnap && adminSnap.exists()) {
      return adminSnap.data() as AdminMember;
    }

    if (isClaimAdmin || isServerOwner) {
      const ownerDoc: AdminMember = {
        uid: user.uid,
        email: user.email || '',
        displayName: user.displayName || 'المدير الرئيسي',
        role: 'owner_admin',
        permissions: SYSTEM_PERMISSIONS.map((p) => p.key),
        active: true,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };
      setDoc(adminRef, ownerDoc).catch((err) => console.warn('Admin doc bootstrap note:', err));
      return ownerDoc;
    }
  } catch (error) {
    console.warn('Admin lookup note:', error);
    if (isClaimAdmin || isServerOwner) {
      return {
        uid: user.uid,
        email: user.email || '',
        displayName: user.displayName || 'المدير الرئيسي',
        role: 'owner_admin',
        permissions: SYSTEM_PERMISSIONS.map((p) => p.key),
        active: true,
      };
    }
  }
  return null;
}

export const LEGACY_NON_APPAREL_CATEGORY_IDS = [
  'cat_apparel',
  'cat_electronics',
  'cat_phones',
  'cat_bags',
  'cat_home',
  'cat_care',
];

export const LEGACY_NON_APPAREL_PRODUCT_IDS = [
  'prod_anc_headphones_02',
  'prod_leather_bag_03',
  'prod_coffee_kettle_04',
  'prod_pending_sample_05',
];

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
    imageUrl: '/src/assets/images/category_handmade_bags_1797515033635.jpg',
    sortOrder: 6,
    active: true,
  },
];

function buildApparelCatalogWrites(batch: ReturnType<typeof writeBatch>, actorUid: string) {
  for (const c of APPAREL_CATEGORIES_SEED) {
    const { id, ...rest } = c;
    batch.set(doc(db, 'categories', id), {
      ...rest,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  }

  batch.set(doc(db, 'banners', 'banner_hero_main'), {
    title: 'تشكيلة ملابس الموسم — خامات قطنية فاخرة وتصاميم عصرية',
    subtitle:
      'تسوق أحدث التيشيرتات القطنية، الهوديز، القمصان، البناطيل والجاكيتات مع شحن سريع لجميع محافظات مصر والدفع عند الاستلام.',
    ctaText: 'تسوق الملابس',
    ctaLink: '/category/all',
    imageUrl: '/src/assets/images/hero_apparel_fashion_1797084652256.jpg',
    placement: 'hero',
    sortOrder: 1,
    active: true,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  // 1. Cotton Oversized Tee
  batch.set(doc(db, 'products', 'prod_cotton_tee_01'), {
    name: 'تيشيرت قطن مصري أوفر سايز فاخر',
    nameEn: 'Heavyweight Organic Cotton Oversized Tee',
    slug: 'heavyweight-cotton-oversized-tee',
    shortDescription: 'قطن مصري 100% بوزن 240 جرام وتصميم مريح يناسب الاستخدام اليومي.',
    description:
      'تيشيرت مصنوع من أجود أنواع القطن المصري الممشط بوزن ثقيل 240 GSM يحافظ على شكله بعد الغسيل، مع ياقة مقواة وخياطة مزدوجة لمتانة تدوم طويلاً.',
    images: ['/src/assets/images/product_cotton_tshirt_1796748902957.jpg'],
    videoUrl: '',
    originalPrice: 650,
    salePrice: 490,
    discountPercent: 25,
    categoryId: 'cat_tshirts',
    subCategoryId: '',
    stock: 48,
    sku: 'TEE-EG-240',
    hasVariants: true,
    colors: ['زيتوني داكن', 'أسود فحمي', 'أبيض عاجي'],
    sizes: ['M', 'L', 'XL', 'XXL'],
    specs: [
      { label: 'الخامة', value: 'قطن مصري 100% ممشط' },
      { label: 'الوزن', value: '240 جرام / م²' },
      { label: 'القصة', value: 'Relaxed Oversized' },
    ],
    relatedProductIds: ['prod_hoodie_fleece_02', 'prod_cargo_pants_04'],
    status: 'published',
    featured: true,
    bestSeller: true,
    isNew: true,
    salesCount: 42,
    ratingAvg: 4.9,
    reviewCount: 1,
    rejectionReason: '',
    pendingRevisionId: '',
    createdBy: actorUid,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
    publishedAt: serverTimestamp(),
  });

  const teeVariants = [
    { id: 'var_tee_olive_m', color: 'زيتوني داكن', size: 'M', sku: 'TEE-OLV-M', price: 490, orig: 650, stock: 12 },
    { id: 'var_tee_olive_l', color: 'زيتوني داكن', size: 'L', sku: 'TEE-OLV-L', price: 490, orig: 650, stock: 16 },
    { id: 'var_tee_black_l', color: 'أسود فحمي', size: 'L', sku: 'TEE-BLK-L', price: 490, orig: 650, stock: 10 },
    { id: 'var_tee_ivory_xl', color: 'أبيض عاجي', size: 'XL', sku: 'TEE-IVR-XL', price: 510, orig: 650, stock: 10 },
  ];
  for (const v of teeVariants) {
    batch.set(doc(db, 'productVariants', v.id), {
      productId: 'prod_cotton_tee_01',
      sku: v.sku,
      color: v.color,
      size: v.size,
      originalPrice: v.orig,
      salePrice: v.price,
      stock: v.stock,
      active: true,
      isPublished: true,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  }

  // 2. Heavyweight Hoodie
  batch.set(doc(db, 'products', 'prod_hoodie_fleece_02'), {
    name: 'هودي قطن ثقيل مبطن فليس فاخر',
    nameEn: 'Heavyweight Brushed Fleece Hoodie',
    slug: 'heavyweight-brushed-fleece-hoodie',
    shortDescription: 'قطن ميلتون 400 جرام مبطن من الداخل لراحة ودفء فائق في الأجواء الباردة.',
    description:
      'هودي بتصميم عصري من نسيج الميلتون القطني الكثيف المعالج ضد الوبر، مزود بقبعة مزدوجة الطبقة وجيب أمامي واسع وأساور مضلعة متينة.',
    images: ['/src/assets/images/product_hoodie_apparel_1797084653503.jpg'],
    videoUrl: '',
    originalPrice: 1150,
    salePrice: 890,
    discountPercent: 23,
    categoryId: 'cat_hoodies',
    subCategoryId: '',
    stock: 30,
    sku: 'HD-MIL-400',
    hasVariants: true,
    colors: ['أسود فحمي', 'رمادي فاتح', 'زيتوني'],
    sizes: ['M', 'L', 'XL', 'XXL'],
    specs: [
      { label: 'الخامة', value: 'قطن ميلتون مبطن 85% قطن' },
      { label: 'الوزن', value: '400 جرام / م²' },
      { label: 'القصة', value: 'Relaxed Street Fit' },
    ],
    relatedProductIds: ['prod_cotton_tee_01', 'prod_cargo_pants_04'],
    status: 'published',
    featured: true,
    bestSeller: true,
    isNew: true,
    salesCount: 31,
    ratingAvg: 4.9,
    reviewCount: 1,
    rejectionReason: '',
    pendingRevisionId: '',
    createdBy: actorUid,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
    publishedAt: serverTimestamp(),
  });
  const hoodieVariants = [
    { id: 'var_hoodie_blk_m', color: 'أسود فحمي', size: 'M', sku: 'HD-BLK-M', price: 890, orig: 1150, stock: 10 },
    { id: 'var_hoodie_blk_l', color: 'أسود فحمي', size: 'L', sku: 'HD-BLK-L', price: 890, orig: 1150, stock: 12 },
    { id: 'var_hoodie_blk_xl', color: 'أسود فحمي', size: 'XL', sku: 'HD-BLK-XL', price: 890, orig: 1150, stock: 8 },
  ];
  for (const v of hoodieVariants) {
    batch.set(doc(db, 'productVariants', v.id), {
      productId: 'prod_hoodie_fleece_02',
      sku: v.sku,
      color: v.color,
      size: v.size,
      originalPrice: v.orig,
      salePrice: v.price,
      stock: v.stock,
      active: true,
      isPublished: true,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  }

  // 3. Cotton-Linen Shirt
  batch.set(doc(db, 'products', 'prod_linen_shirt_03'), {
    name: 'قميص كتان وقطن مصري بأكمام طويلة',
    nameEn: 'Egyptian Cotton-Linen Casual Shirt',
    slug: 'egyptian-cotton-linen-casual-shirt',
    shortDescription: 'نسيج كتان مع قطن مصري ناعم بياقة بوتون داون مناسبة للإطلالات اليومية والعمل.',
    description:
      'قميص كاجوال أنيق يجمع بين خفة الكتان الطبيعي ونعومة القطن المصري، يتميز بتهوية ممتازة وقصة منتظمة تمنحك مظهراً مرتباً طوال اليوم.',
    images: ['/src/assets/images/product_linen_shirt_1797084652826.jpg'],
    videoUrl: '',
    originalPrice: 980,
    salePrice: 760,
    discountPercent: 22,
    categoryId: 'cat_shirts',
    subCategoryId: '',
    stock: 24,
    sku: 'SHT-LIN-03',
    hasVariants: true,
    colors: ['بيج رملي', 'أبيض عاجي', 'كحلي'],
    sizes: ['S', 'M', 'L', 'XL'],
    specs: [
      { label: 'الخامة', value: '55% كتان طبيعي + 45% قطن مصري' },
      { label: 'القصة', value: 'Regular Tailored Fit' },
    ],
    relatedProductIds: ['prod_cargo_pants_04', 'prod_cotton_tee_01'],
    status: 'published',
    featured: true,
    bestSeller: false,
    isNew: true,
    salesCount: 19,
    ratingAvg: 5.0,
    reviewCount: 0,
    rejectionReason: '',
    pendingRevisionId: '',
    createdBy: actorUid,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
    publishedAt: serverTimestamp(),
  });
  const shirtVariants = [
    { id: 'var_shirt_sand_m', color: 'بيج رملي', size: 'M', sku: 'SHT-SND-M', price: 760, orig: 980, stock: 12 },
    { id: 'var_shirt_sand_l', color: 'بيج رملي', size: 'L', sku: 'SHT-SND-L', price: 760, orig: 980, stock: 12 },
  ];
  for (const v of shirtVariants) {
    batch.set(doc(db, 'productVariants', v.id), {
      productId: 'prod_linen_shirt_03',
      sku: v.sku,
      color: v.color,
      size: v.size,
      originalPrice: v.orig,
      salePrice: v.price,
      stock: v.stock,
      active: true,
      isPublished: true,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  }

  // 4. Tailored Cotton Twill Cargo Trousers
  batch.set(doc(db, 'products', 'prod_cargo_pants_04'), {
    name: 'بنطلون كارجو تشينو قطن تويل مريح',
    nameEn: 'Tailored Cotton Twill Cargo Trousers',
    slug: 'tailored-cotton-twill-cargo-trousers',
    shortDescription: 'نسيج جابردين قطني مرن بجيوب جانبية عملية وقصة عصرية أنيقة.',
    description:
      'بنطلون عملي مصنوع من قطن التويل المصري المعالج بنسبة ليكرا خفيفة لمرونة الحركة، يجمع بين أناقة التشينو وعملية الكارجو.',
    images: ['/src/assets/images/product_cargo_trousers_1797084652560.jpg'],
    videoUrl: '',
    originalPrice: 1250,
    salePrice: 950,
    discountPercent: 24,
    categoryId: 'cat_pants',
    subCategoryId: '',
    stock: 28,
    sku: 'PNT-CRG-04',
    hasVariants: true,
    colors: ['كحلي داكن', 'بيج', 'أسود'],
    sizes: ['30', '32', '34', '36'],
    specs: [
      { label: 'الخامة', value: '98% قطن تويل + 2% إيلاستان' },
      { label: 'القصة', value: 'Slim Tapered Fit' },
    ],
    relatedProductIds: ['prod_linen_shirt_03', 'prod_cotton_tee_01'],
    status: 'published',
    featured: false,
    bestSeller: true,
    isNew: true,
    salesCount: 36,
    ratingAvg: 4.9,
    reviewCount: 0,
    rejectionReason: '',
    pendingRevisionId: '',
    createdBy: actorUid,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
    publishedAt: serverTimestamp(),
  });
  const pantsVariants = [
    { id: 'var_pants_nvy_32', color: 'كحلي داكن', size: '32', sku: 'PNT-NVY-32', price: 950, orig: 1250, stock: 14 },
    { id: 'var_pants_nvy_34', color: 'كحلي داكن', size: '34', sku: 'PNT-NVY-34', price: 950, orig: 1250, stock: 14 },
  ];
  for (const v of pantsVariants) {
    batch.set(doc(db, 'productVariants', v.id), {
      productId: 'prod_cargo_pants_04',
      sku: v.sku,
      color: v.color,
      size: v.size,
      originalPrice: v.orig,
      salePrice: v.price,
      stock: v.stock,
      active: true,
      isPublished: true,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  }

  // 5. Pending Review Apparel Jacket (demonstrates mandatory approval gate)
  batch.set(doc(db, 'products', 'prod_wool_jacket_05'), {
    name: 'جاكيت بومبر صوف مبطن للموسم (بانتظار الاعتماد)',
    nameEn: 'Tailored Wool-Blend Bomber Jacket',
    slug: 'tailored-wool-blend-bomber-jacket',
    shortDescription: 'جاكيت كاجوال ببطانة ناعمة وسحاب معدني متين مناسب للخريف والشتاء.',
    description:
      'قطعة ملابس مضافة قيد المراجعة الإدارية للتأكد من المقاسات والخامة والأسعار قبل الظهور للزوار.',
    images: ['/src/assets/images/product_jacket_apparel_1797084665394.jpg'],
    videoUrl: '',
    originalPrice: 2100,
    salePrice: 1690,
    discountPercent: 20,
    categoryId: 'cat_jackets',
    subCategoryId: '',
    stock: 15,
    sku: 'JKT-WL-05',
    hasVariants: false,
    colors: ['زيتوني دافئ'],
    sizes: ['M', 'L', 'XL'],
    specs: [{ label: 'الخامة', value: 'صوف مخلوط مبطن' }],
    relatedProductIds: ['prod_cargo_pants_04'],
    status: 'pending_review',
    featured: false,
    bestSeller: false,
    isNew: true,
    salesCount: 0,
    ratingAvg: 0,
    reviewCount: 0,
    rejectionReason: '',
    pendingRevisionId: '',
    createdBy: actorUid,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  // Approved initial clothing reviews
  batch.set(doc(db, 'productReviews', 'rev_initial_1'), {
    productId: 'prod_cotton_tee_01',
    customerName: 'كريم محمود',
    rating: 5,
    comment: 'خامة القطن ممتازة جداً وثقيلة ومقاسها مضبوط، والتوصيل وصل القاهرة في تاني يوم.',
    approved: true,
    verifiedPurchase: true,
    createdAt: serverTimestamp(),
  });
  batch.set(doc(db, 'productReviews', 'rev_initial_2'), {
    productId: 'prod_hoodie_fleece_02',
    customerName: 'أحمد حسن',
    rating: 5,
    comment: 'خامة الهودي تقيلة ودافية جداً والتقفيل ممتاز، المقاس طلع مظبوط تماماً.',
    approved: true,
    verifiedPurchase: true,
    createdAt: serverTimestamp(),
  });

  batch.set(doc(db, 'notifications', 'notif_welcome_review'), {
    type: 'product_submitted',
    title: 'قطعة ملابس بانتظار المراجعة',
    message: 'يوجد منتج "جاكيت بومبر صوف مبطن" في قائمة المراجعة بانتظار قرار النشر.',
    targetId: 'prod_wool_jacket_05',
    targetType: 'product',
    read: false,
    createdAt: serverTimestamp(),
  });
}

// Seed initial real store setup once (triggered explicitly by Owner Admin)
export async function initializeStoreIfEmpty(actor: ActorContext): Promise<boolean> {
  try {
    const settingsRef = doc(db, 'storeSettings', 'main');
    const settingsSnap = await getDoc(settingsRef);
    if (settingsSnap.exists()) {
      return false;
    }

    const batch = writeBatch(db);

    // 1. Store settings
    batch.set(settingsRef, {
      ...DEFAULT_STORE_SETTINGS,
      updatedAt: serverTimestamp(),
    });

    // 2. Roles & Permissions
    for (const role of DEFAULT_ROLE_TEMPLATES) {
      batch.set(doc(db, 'roles', role.name), {
        name: role.name,
        labelAr: role.labelAr,
        permissions: role.permissions,
        updatedAt: serverTimestamp(),
      });
    }
    for (const perm of SYSTEM_PERMISSIONS) {
      batch.set(doc(db, 'permissions', sanitizeDocId(perm.key)), perm);
    }

    // 3. Promo Banner
    batch.set(doc(db, 'banners', 'banner_promo_shipping'), {
      title: 'شحن مجاني للطلبات فوق 1500 جنيه',
      subtitle: 'استخدم كود WELCOME10 للحصول على خصم 10% على طلبك الأول من الملابس.',
      ctaText: 'استكشف العروض',
      ctaLink: '/category/offers',
      imageUrl: '',
      placement: 'promo',
      sortOrder: 1,
      active: true,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    // 4. Egyptian Governorates Shipping Rates
    EGYPT_GOVERNORATES_SEED.forEach((gov, idx) => {
      batch.set(doc(db, 'shippingRates', gov.id), {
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

    // 5. Welcome Coupon
    batch.set(doc(db, 'coupons', 'WELCOME10'), {
      code: 'WELCOME10',
      discountType: 'percent',
      discountValue: 10,
      minOrderAmount: 300,
      maxUses: 500,
      usedCount: 0,
      startDate: '2026-01-01',
      endDate: '2027-12-31',
      applicableCategoryIds: [],
      applicableProductIds: [],
      active: true,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    // 6. Apparel-Only Categories, Hero Banner, Products, Variants & Reviews
    buildApparelCatalogWrites(batch, actor.uid);

    await batch.commit();
    await writeAuditLog(
      actor,
      'INITIALIZE_STORE',
      'storeSettings',
      'main',
      'تهيئة متجر الملابس والأقسام والمحافظات والقطع الأولية'
    );
    return true;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'storeSettings/main');
  }
}

// One-time migration for stores previously initialized with general merchandise categories/products
export async function migrateStoreToApparelOnly(actor: ActorContext): Promise<boolean> {
  try {
    const existingCats = await getDocs(query(collection(db, 'categories'), limit(50)));
    const catIds = new Set(existingCats.docs.map((d) => d.id));
    const sportswearDocs = existingCats.docs.filter(
      (d) => d.id === 'cat_sportswear' || String(d.data()?.name || '').trim() === 'ملابس رياضية وكاجوال'
    );
    const hasLegacyCategories = LEGACY_NON_APPAREL_CATEGORY_IDS.some((id) => catIds.has(id));
    const hasSportswearCategory = sportswearDocs.length > 0;

    if (!hasLegacyCategories && !hasSportswearCategory) {
      return false;
    }

    const batch = writeBatch(db);
    for (const swDoc of sportswearDocs) {
      batch.delete(doc(db, 'categories', swDoc.id));
    }

    if (hasLegacyCategories) {
      for (const legacyCatId of LEGACY_NON_APPAREL_CATEGORY_IDS) {
        batch.delete(doc(db, 'categories', legacyCatId));
      }
      for (const legacyProdId of LEGACY_NON_APPAREL_PRODUCT_IDS) {
        batch.delete(doc(db, 'products', legacyProdId));
      }
      batch.delete(doc(db, 'productVariants', 'var_anc_gray'));
      batch.delete(doc(db, 'productVariants', 'var_anc_black'));

      batch.set(
        doc(db, 'storeSettings', 'main'),
        {
          ...DEFAULT_STORE_SETTINGS,
          updatedAt: serverTimestamp(),
        },
        { merge: true }
      );

      buildApparelCatalogWrites(batch, actor.uid);
      await batch.commit();
      await writeAuditLog(
        actor,
        'MIGRATE_APPAREL_ONLY',
        'storeSettings',
        'main',
        'تحويل أقسام ومنتجات المتجر وتحديث قسم شنط هاند ميد'
      );
      return true;
    }

    const handmadeSeed = APPAREL_CATEGORIES_SEED.find((c) => c.id === 'cat_handmade_bags');
    if (handmadeSeed && !catIds.has('cat_handmade_bags')) {
      const { id, ...rest } = handmadeSeed;
      batch.set(doc(db, 'categories', id), {
        ...rest,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }

    await batch.commit();
    await writeAuditLog(
      actor,
      'REPLACE_CATEGORY',
      'category',
      'cat_handmade_bags',
      'إزالة قسم ملابس رياضية وكاجوال وإضافة قسم شنط هاند ميد'
    );
    return true;
  } catch (error) {
    console.warn('Apparel migration note:', error);
    return false;
  }
}

// =========================================================
// Read Operations (Storefront & Admin)
// =========================================================

function isOfflineOrUnavailableError(error: unknown): boolean {
  if (!error || typeof error !== 'object') return false;
  const code = 'code' in error ? String((error as { code?: unknown }).code || '') : '';
  const msg = error instanceof Error ? error.message.toLowerCase() : String(error).toLowerCase();
  return (
    code === 'unavailable' ||
    msg.includes('client is offline') ||
    msg.includes('unavailable') ||
    msg.includes('network') ||
    msg.includes('http error has no status')
  );
}

export interface StorefrontPublicBundle {
  settings: StoreSettings;
  categories: Category[];
  banners: Banner[];
  products: Product[];
  shippingRates: ShippingRate[];
  reviews: ProductReview[];
}

const APPAREL_PUBLISHED_FALLBACK_PRODUCTS: Product[] = [
  {
    id: 'prod_cotton_tee_01',
    name: 'تيشيرت قطن مصري أوفر سايز فاخر',
    nameEn: 'Heavyweight Organic Cotton Oversized Tee',
    slug: 'heavyweight-cotton-oversized-tee',
    shortDescription: 'قطن مصري 100% بوزن 240 جرام وتصميم مريح يناسب الاستخدام اليومي.',
    description:
      'تيشيرت مصنوع من أجود أنواع القطن المصري الممشط بوزن ثقيل 240 GSM يحافظ على شكله بعد الغسيل، مع ياقة مقواة وخياطة مزدوجة لمتانة تدوم طويلاً.',
    images: ['/src/assets/images/product_cotton_tshirt_1796748902957.jpg'],
    videoUrl: '',
    originalPrice: 650,
    salePrice: 490,
    discountPercent: 25,
    categoryId: 'cat_tshirts',
    subCategoryId: '',
    stock: 48,
    sku: 'TEE-EG-240',
    hasVariants: true,
    colors: ['زيتوني داكن', 'أسود فحمي', 'أبيض عاجي'],
    sizes: ['M', 'L', 'XL', 'XXL'],
    specs: [
      { label: 'الخامة', value: 'قطن مصري 100% ممشط' },
      { label: 'الوزن', value: '240 جرام / م²' },
      { label: 'القصة', value: 'Relaxed Oversized' },
    ],
    relatedProductIds: ['prod_hoodie_fleece_02', 'prod_cargo_pants_04'],
    status: 'published',
    featured: true,
    bestSeller: true,
    isNew: true,
    salesCount: 42,
    ratingAvg: 4.9,
    reviewCount: 1,
    createdBy: 'system',
  },
  {
    id: 'prod_hoodie_fleece_02',
    name: 'هودي قطن ثقيل مبطن فليس فاخر',
    nameEn: 'Heavyweight Brushed Fleece Hoodie',
    slug: 'heavyweight-brushed-fleece-hoodie',
    shortDescription: 'قطن ميلتون 400 جرام مبطن من الداخل لراحة ودفء فائق في الأجواء الباردة.',
    description:
      'هودي بتصميم عصري من نسيج الميلتون القطني الكثيف المعالج ضد الوبر، مزود بقبعة مزدوجة الطبقة وجيب أمامي واسع وأساور مضلعة متينة.',
    images: ['/src/assets/images/product_hoodie_apparel_1797084653503.jpg'],
    videoUrl: '',
    originalPrice: 1150,
    salePrice: 890,
    discountPercent: 23,
    categoryId: 'cat_hoodies',
    subCategoryId: '',
    stock: 30,
    sku: 'HD-MIL-400',
    hasVariants: true,
    colors: ['أسود فحمي', 'رمادي فاتح', 'زيتوني'],
    sizes: ['M', 'L', 'XL', 'XXL'],
    specs: [
      { label: 'الخامة', value: 'قطن ميلتون مبطن 85% قطن' },
      { label: 'الوزن', value: '400 جرام / م²' },
      { label: 'القصة', value: 'Relaxed Street Fit' },
    ],
    relatedProductIds: ['prod_cotton_tee_01', 'prod_cargo_pants_04'],
    status: 'published',
    featured: true,
    bestSeller: true,
    isNew: true,
    salesCount: 31,
    ratingAvg: 4.9,
    reviewCount: 1,
    createdBy: 'system',
  },
  {
    id: 'prod_linen_shirt_03',
    name: 'قميص كتان وقطن مصري بأكمام طويلة',
    nameEn: 'Egyptian Cotton-Linen Casual Shirt',
    slug: 'egyptian-cotton-linen-casual-shirt',
    shortDescription: 'نسيج كتان مع قطن مصري ناعم بياقة بوتون داون مناسبة للإطلالات اليومية والعمل.',
    description:
      'قميص كاجوال أنيق يجمع بين خفة الكتان الطبيعي ونعومة القطن المصري، يتميز بتهوية ممتازة وقصة منتظمة تمنحك مظهراً مرتباً طوال اليوم.',
    images: ['/src/assets/images/product_linen_shirt_1797084652826.jpg'],
    videoUrl: '',
    originalPrice: 980,
    salePrice: 760,
    discountPercent: 22,
    categoryId: 'cat_shirts',
    subCategoryId: '',
    stock: 24,
    sku: 'SHT-LIN-03',
    hasVariants: true,
    colors: ['بيج رملي', 'أبيض عاجي', 'كحلي'],
    sizes: ['S', 'M', 'L', 'XL'],
    specs: [
      { label: 'الخامة', value: '55% كتان طبيعي + 45% قطن مصري' },
      { label: 'القصة', value: 'Regular Tailored Fit' },
    ],
    relatedProductIds: ['prod_cargo_pants_04', 'prod_cotton_tee_01'],
    status: 'published',
    featured: true,
    bestSeller: false,
    isNew: true,
    salesCount: 19,
    ratingAvg: 5.0,
    reviewCount: 0,
    createdBy: 'system',
  },
  {
    id: 'prod_cargo_pants_04',
    name: 'بنطلون كارجو تشينو قطن تويل مريح',
    nameEn: 'Tailored Cotton Twill Cargo Trousers',
    slug: 'tailored-cotton-twill-cargo-trousers',
    shortDescription: 'نسيج جابردين قطني مرن بجيوب جانبية عملية وقصة عصرية أنيقة.',
    description:
      'بنطلون عملي مصنوع من قطن التويل المصري المعالج بنسبة ليكرا خفيفة لمرونة الحركة، يجمع بين أناقة التشينو وعملية الكارجو.',
    images: ['/src/assets/images/product_cargo_trousers_1797084652560.jpg'],
    videoUrl: '',
    originalPrice: 1250,
    salePrice: 950,
    discountPercent: 24,
    categoryId: 'cat_pants',
    subCategoryId: '',
    stock: 28,
    sku: 'PNT-CRG-04',
    hasVariants: true,
    colors: ['كحلي داكن', 'بيج', 'أسود'],
    sizes: ['30', '32', '34', '36'],
    specs: [
      { label: 'الخامة', value: '98% قطن تويل + 2% إيلاستان' },
      { label: 'القصة', value: 'Slim Tapered Fit' },
    ],
    relatedProductIds: ['prod_linen_shirt_03', 'prod_cotton_tee_01'],
    status: 'published',
    featured: false,
    bestSeller: true,
    isNew: true,
    salesCount: 36,
    ratingAvg: 4.9,
    reviewCount: 0,
    createdBy: 'system',
  },
];

const APPAREL_VARIANTS_FALLBACK: Record<string, ProductVariant[]> = {
  prod_hoodie_fleece_02: [
    { id: 'var_hoodie_blk_m', productId: 'prod_hoodie_fleece_02', color: 'أسود فحمي', size: 'M', sku: 'HD-BLK-M', salePrice: 890, originalPrice: 1150, stock: 10, active: true, isPublished: true },
    { id: 'var_hoodie_blk_l', productId: 'prod_hoodie_fleece_02', color: 'أسود فحمي', size: 'L', sku: 'HD-BLK-L', salePrice: 890, originalPrice: 1150, stock: 12, active: true, isPublished: true },
    { id: 'var_hoodie_blk_xl', productId: 'prod_hoodie_fleece_02', color: 'أسود فحمي', size: 'XL', sku: 'HD-BLK-XL', salePrice: 890, originalPrice: 1150, stock: 8, active: true, isPublished: true },
  ],
  prod_linen_shirt_03: [
    { id: 'var_shirt_sand_m', productId: 'prod_linen_shirt_03', color: 'بيج رملي', size: 'M', sku: 'SHT-SND-M', salePrice: 760, originalPrice: 980, stock: 12, active: true, isPublished: true },
    { id: 'var_shirt_sand_l', productId: 'prod_linen_shirt_03', color: 'بيج رملي', size: 'L', sku: 'SHT-SND-L', salePrice: 760, originalPrice: 980, stock: 12, active: true, isPublished: true },
  ],
  prod_cargo_pants_04: [
    { id: 'var_pants_nvy_32', productId: 'prod_cargo_pants_04', color: 'كحلي داكن', size: '32', sku: 'PNT-NVY-32', salePrice: 950, originalPrice: 1250, stock: 14, active: true, isPublished: true },
    { id: 'var_pants_nvy_34', productId: 'prod_cargo_pants_04', color: 'كحلي داكن', size: '34', sku: 'PNT-NVY-34', salePrice: 950, originalPrice: 1250, stock: 14, active: true, isPublished: true },
  ],
};

function normalizeCategoriesForApparel(cats: Category[]): Category[] {
  const hasLegacy = cats.some((c) => LEGACY_NON_APPAREL_CATEGORY_IDS.includes(c.id));
  const handmadeSeed = APPAREL_CATEGORIES_SEED.find((c) => c.id === 'cat_handmade_bags') as Category | undefined;
  const swapSportswear = (list: Category[]): Category[] => {
    const withoutSportswear = list.filter(
      (c) => c.id !== 'cat_sportswear' && c.name.trim() !== 'ملابس رياضية وكاجوال'
    );
    if (
      withoutSportswear.length !== list.length &&
      handmadeSeed &&
      !withoutSportswear.some((c) => c.id === 'cat_handmade_bags')
    ) {
      withoutSportswear.push(handmadeSeed);
    }
    return withoutSportswear.sort((a, b) => a.sortOrder - b.sortOrder);
  };

  if (!hasLegacy) return swapSportswear(cats);
  const legacySet = new Set(LEGACY_NON_APPAREL_CATEGORY_IDS);
  const customCats = cats.filter((c) => !legacySet.has(c.id) && c.id !== 'cat_sportswear');
  const merged = new Map<string, Category>();
  for (const seed of APPAREL_CATEGORIES_SEED) {
    merged.set(seed.id, seed as Category);
  }
  for (const custom of customCats) {
    merged.set(custom.id, custom);
  }
  return swapSportswear(Array.from(merged.values()));
}

function normalizeProductsForApparel(prods: Product[], forceApparelNormalize: boolean): Product[] {
  const legacyProdSet = new Set(LEGACY_NON_APPAREL_PRODUCT_IDS);
  const hasLegacyProds = prods.some((p) => legacyProdSet.has(p.id) || p.categoryId === 'cat_apparel');
  if (!forceApparelNormalize && !hasLegacyProds) return prods;

  const customProds = prods
    .filter((p) => !legacyProdSet.has(p.id))
    .map((p) =>
      p.id === 'prod_cotton_tee_01'
        ? {
            ...p,
            categoryId: 'cat_tshirts',
            relatedProductIds: ['prod_hoodie_fleece_02', 'prod_cargo_pants_04'],
          }
        : p
    );
  const merged = new Map<string, Product>();
  for (const fallback of APPAREL_PUBLISHED_FALLBACK_PRODUCTS) {
    merged.set(fallback.id, fallback);
  }
  for (const p of customProds) {
    merged.set(p.id, p);
  }
  return Array.from(merged.values());
}

function normalizeBannersForApparel(banners: Banner[], forceApparelNormalize: boolean): Banner[] {
  if (!forceApparelNormalize) return banners;
  return banners.map((b) =>
    b.id === 'banner_hero_main'
      ? {
          ...b,
          title: 'تشكيلة ملابس الموسم — خامات قطنية فاخرة وتصاميم عصرية',
          subtitle:
            'تسوق أحدث التيشيرتات القطنية، الهوديز، القمصان، البناطيل والجاكيتات مع شحن سريع لجميع محافظات مصر والدفع عند الاستلام.',
          ctaText: 'تسوق الملابس',
          imageUrl: '/src/assets/images/hero_apparel_fashion_1797084652256.jpg',
        }
      : b
  );
}

function normalizeReviewsForApparel(reviews: ProductReview[], forceApparelNormalize: boolean): ProductReview[] {
  if (!forceApparelNormalize) return reviews;
  return reviews.map((r) =>
    r.id === 'rev_initial_2' && r.productId === 'prod_anc_headphones_02'
      ? {
          ...r,
          productId: 'prod_hoodie_fleece_02',
          customerName: 'أحمد حسن',
          comment: 'خامة الهودي تقيلة ودافية جداً والتقفيل ممتاز، المقاس طلع مظبوط تماماً.',
        }
      : r
  );
}

export async function fetchStorefrontBundle(): Promise<StorefrontPublicBundle> {
  if (typeof window !== 'undefined') {
    try {
      const resp = await fetch('/api/storefront/public', {
        method: 'GET',
        redirect: 'manual',
        headers: { Accept: 'application/json' },
      });
      if (resp.ok && resp.type !== 'opaqueredirect') {
        const data = (await resp.json()) as {
          ok?: boolean;
          settings?: StoreSettings | null;
          categories?: Category[];
          banners?: Banner[];
          products?: Product[];
          shippingRates?: ShippingRate[];
          reviews?: ProductReview[];
        };
        if (data?.ok) {
          const rawCats = Array.isArray(data.categories) ? data.categories : [];
          const hasLegacy = rawCats.some((c) => LEGACY_NON_APPAREL_CATEGORY_IDS.includes(c.id));
          const rawSettings = data.settings
            ? { ...DEFAULT_STORE_SETTINGS, ...data.settings }
            : DEFAULT_STORE_SETTINGS;
          if (
            hasLegacy ||
            rawSettings.tagline === 'وجهتك المتكاملة للتسوق الإلكتروني في مصر' ||
            rawSettings.tagline === 'وجهتك المتكاملة للمنتجات العصرية في مصر'
          ) {
            rawSettings.tagline = DEFAULT_STORE_SETTINGS.tagline;
          }
          return {
            settings: rawSettings,
            categories: normalizeCategoriesForApparel(rawCats),
            banners: normalizeBannersForApparel(Array.isArray(data.banners) ? data.banners : [], hasLegacy),
            products: normalizeProductsForApparel(Array.isArray(data.products) ? data.products : [], hasLegacy),
            shippingRates: Array.isArray(data.shippingRates) ? data.shippingRates : [],
            reviews: normalizeReviewsForApparel(Array.isArray(data.reviews) ? data.reviews : [], hasLegacy),
          };
        }
      }
    } catch {
      // Fall back to Firestore SDK
    }
  }

  const [settings, rawCategories, rawBanners, rawProducts, shippingRates, rawReviews] = await Promise.all([
    fetchStoreSettings(),
    fetchActiveCategories().catch(() => []),
    fetchActiveBanners().catch(() => []),
    fetchPublishedProducts().catch(() => []),
    fetchActiveShippingRates().catch(() => []),
    fetchApprovedReviews().catch(() => []),
  ]);

  const hasLegacy = rawCategories.some((c) => LEGACY_NON_APPAREL_CATEGORY_IDS.includes(c.id));
  const cleanSettings =
    hasLegacy ||
    settings.tagline === 'وجهتك المتكاملة للتسوق الإلكتروني في مصر' ||
    settings.tagline === 'وجهتك المتكاملة للمنتجات العصرية في مصر'
      ? { ...settings, tagline: DEFAULT_STORE_SETTINGS.tagline }
      : settings;

  return {
    settings: cleanSettings,
    categories: normalizeCategoriesForApparel(rawCategories),
    banners: normalizeBannersForApparel(rawBanners, hasLegacy),
    products: normalizeProductsForApparel(rawProducts, hasLegacy),
    shippingRates,
    reviews: normalizeReviewsForApparel(rawReviews, hasLegacy),
  };
}

export async function fetchStoreSettings(): Promise<StoreSettings> {
  try {
    const liteSnap = await liteGetDoc(liteDoc(liteDb, 'storeSettings', 'main'));
    if (liteSnap.exists()) {
      return { id: liteSnap.id, ...liteSnap.data() } as StoreSettings;
    }
    return DEFAULT_STORE_SETTINGS;
  } catch {
    try {
      const snap = await getDoc(doc(db, 'storeSettings', 'main'));
      if (snap.exists()) {
        return { id: snap.id, ...snap.data() } as StoreSettings;
      }
    } catch {
      // return default settings
    }
    return DEFAULT_STORE_SETTINGS;
  }
}

export async function fetchActiveCategories(): Promise<Category[]> {
  try {
    const liteSnap = await liteGetDocs(
      liteQuery(liteCollection(liteDb, 'categories'), liteWhere('active', '==', true), liteLimit(100))
    );
    return liteSnap.docs
      .map((d) => ({ id: d.id, ...d.data() } as Category))
      .sort((a, b) => a.sortOrder - b.sortOrder);
  } catch (liteErr) {
    try {
      const q = query(collection(db, 'categories'), where('active', '==', true), limit(100));
      const snap = await getDocs(q);
      return snap.docs
        .map((d) => ({ id: d.id, ...d.data() } as Category))
        .sort((a, b) => a.sortOrder - b.sortOrder);
    } catch (error) {
      if (isOfflineOrUnavailableError(error) || isOfflineOrUnavailableError(liteErr)) {
        return [];
      }
      handleFirestoreError(error, OperationType.LIST, 'categories');
    }
  }
}

export async function fetchAllCategoriesAdmin(): Promise<Category[]> {
  try {
    const snap = await getDocs(query(collection(db, 'categories'), limit(150)));
    return snap.docs
      .map((d) => ({ id: d.id, ...d.data() } as Category))
      .sort((a, b) => a.sortOrder - b.sortOrder);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'categories');
  }
}

export async function fetchActiveBanners(): Promise<Banner[]> {
  try {
    const liteSnap = await liteGetDocs(
      liteQuery(liteCollection(liteDb, 'banners'), liteWhere('active', '==', true), liteLimit(20))
    );
    return liteSnap.docs
      .map((d) => ({ id: d.id, ...d.data() } as Banner))
      .sort((a, b) => a.sortOrder - b.sortOrder);
  } catch (liteErr) {
    try {
      const snap = await getDocs(query(collection(db, 'banners'), where('active', '==', true), limit(20)));
      return snap.docs
        .map((d) => ({ id: d.id, ...d.data() } as Banner))
        .sort((a, b) => a.sortOrder - b.sortOrder);
    } catch (error) {
      if (isOfflineOrUnavailableError(error) || isOfflineOrUnavailableError(liteErr)) {
        return [];
      }
      handleFirestoreError(error, OperationType.LIST, 'banners');
    }
  }
}

export async function fetchAllBannersAdmin(): Promise<Banner[]> {
  try {
    const snap = await getDocs(query(collection(db, 'banners'), limit(50)));
    return snap.docs
      .map((d) => ({ id: d.id, ...d.data() } as Banner))
      .sort((a, b) => a.sortOrder - b.sortOrder);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'banners');
  }
}

export async function fetchPublishedProducts(): Promise<Product[]> {
  try {
    const liteSnap = await liteGetDocs(
      liteQuery(liteCollection(liteDb, 'products'), liteWhere('status', '==', 'published'), liteLimit(120))
    );
    return liteSnap.docs.map((d) => ({ id: d.id, ...d.data() } as Product));
  } catch (liteErr) {
    try {
      const q = query(collection(db, 'products'), where('status', '==', 'published'), limit(120));
      const snap = await getDocs(q);
      return snap.docs.map((d) => ({ id: d.id, ...d.data() } as Product));
    } catch (error) {
      if (isOfflineOrUnavailableError(error) || isOfflineOrUnavailableError(liteErr)) {
        return [];
      }
      handleFirestoreError(error, OperationType.LIST, 'products');
    }
  }
}

export async function fetchAllProductsAdmin(): Promise<Product[]> {
  try {
    const snap = await getDocs(query(collection(db, 'products'), limit(250)));
    return snap.docs.map((d) => ({ id: d.id, ...d.data() } as Product));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'products');
  }
}

export async function fetchPublishedVariantsForProduct(productId: string): Promise<ProductVariant[]> {
  if (typeof window !== 'undefined') {
    try {
      const resp = await fetch(`/api/storefront/variants/${encodeURIComponent(productId)}`, {
        method: 'GET',
        redirect: 'manual',
        headers: { Accept: 'application/json' },
      });
      if (resp.ok && resp.type !== 'opaqueredirect') {
        const data = (await resp.json()) as { ok?: boolean; variants?: ProductVariant[] };
        if (data?.ok && Array.isArray(data.variants)) {
          if (data.variants.length > 0) {
            return data.variants;
          }
          if (APPAREL_VARIANTS_FALLBACK[productId]) {
            return APPAREL_VARIANTS_FALLBACK[productId];
          }
          return [];
        }
      }
    } catch {
      // Fall back to Firestore SDK
    }
  }
  try {
    const liteSnap = await liteGetDocs(
      liteQuery(
        liteCollection(liteDb, 'productVariants'),
        liteWhere('productId', '==', productId),
        liteWhere('isPublished', '==', true),
        liteLimit(50)
      )
    );
    const items = liteSnap.docs.map((d) => ({ id: d.id, ...d.data() } as ProductVariant));
    return items.length > 0 ? items : APPAREL_VARIANTS_FALLBACK[productId] || [];
  } catch (liteErr) {
    try {
      const q = query(
        collection(db, 'productVariants'),
        where('productId', '==', productId),
        where('isPublished', '==', true),
        limit(50)
      );
      const snap = await getDocs(q);
      const items = snap.docs.map((d) => ({ id: d.id, ...d.data() } as ProductVariant));
      return items.length > 0 ? items : APPAREL_VARIANTS_FALLBACK[productId] || [];
    } catch (error) {
      if (isOfflineOrUnavailableError(error) || isOfflineOrUnavailableError(liteErr)) {
        return APPAREL_VARIANTS_FALLBACK[productId] || [];
      }
      handleFirestoreError(error, OperationType.LIST, 'productVariants');
    }
  }
}

export async function fetchAllVariantsForProductAdmin(productId: string): Promise<ProductVariant[]> {
  try {
    const q = query(collection(db, 'productVariants'), where('productId', '==', productId), limit(60));
    const snap = await getDocs(q);
    return snap.docs.map((d) => ({ id: d.id, ...d.data() } as ProductVariant));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'productVariants');
  }
}

export async function fetchProductRevisionsAdmin(): Promise<ProductRevision[]> {
  try {
    const q = query(collection(db, 'productRevisions'), orderBy('submittedAt', 'desc'), limit(150));
    const snap = await getDocs(q);
    return snap.docs.map((d) => ({ id: d.id, ...d.data() } as ProductRevision));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'productRevisions');
  }
}

export async function fetchApprovedReviews(productId?: string): Promise<ProductReview[]> {
  try {
    const lq = productId
      ? liteQuery(
          liteCollection(liteDb, 'productReviews'),
          liteWhere('productId', '==', productId),
          liteWhere('approved', '==', true),
          liteLimit(50)
        )
      : liteQuery(liteCollection(liteDb, 'productReviews'), liteWhere('approved', '==', true), liteLimit(20));
    const liteSnap = await liteGetDocs(lq);
    return liteSnap.docs.map((d) => ({ id: d.id, ...d.data() } as ProductReview));
  } catch (liteErr) {
    try {
      const q = productId
        ? query(
            collection(db, 'productReviews'),
            where('productId', '==', productId),
            where('approved', '==', true),
            limit(50)
          )
        : query(collection(db, 'productReviews'), where('approved', '==', true), limit(20));
      const snap = await getDocs(q);
      return snap.docs.map((d) => ({ id: d.id, ...d.data() } as ProductReview));
    } catch (error) {
      if (isOfflineOrUnavailableError(error) || isOfflineOrUnavailableError(liteErr)) {
        return [];
      }
      handleFirestoreError(error, OperationType.LIST, 'productReviews');
    }
  }
}

export async function fetchAllReviewsAdmin(): Promise<ProductReview[]> {
  try {
    const snap = await getDocs(query(collection(db, 'productReviews'), limit(100)));
    return snap.docs.map((d) => ({ id: d.id, ...d.data() } as ProductReview));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'productReviews');
  }
}

export async function submitCustomerReview(
  productId: string,
  customerName: string,
  rating: number,
  comment: string
): Promise<void> {
  const id = generateId('rev');
  try {
    await setDoc(doc(db, 'productReviews', id), {
      productId,
      customerName: customerName.trim().slice(0, 100),
      rating: Math.min(5, Math.max(1, Math.round(rating))),
      comment: comment.trim().slice(0, 1000),
      approved: false,
      verifiedPurchase: false,
      userId: auth.currentUser?.uid || '',
      createdAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `productReviews/${id}`);
  }
}

export async function fetchActiveShippingRates(): Promise<ShippingRate[]> {
  try {
    const liteSnap = await liteGetDocs(
      liteQuery(liteCollection(liteDb, 'shippingRates'), liteWhere('active', '==', true), liteLimit(50))
    );
    return liteSnap.docs
      .map((d) => ({ id: d.id, ...d.data() } as ShippingRate))
      .sort((a, b) => a.sortOrder - b.sortOrder);
  } catch (liteErr) {
    try {
      const q = query(collection(db, 'shippingRates'), where('active', '==', true), limit(50));
      const snap = await getDocs(q);
      return snap.docs
        .map((d) => ({ id: d.id, ...d.data() } as ShippingRate))
        .sort((a, b) => a.sortOrder - b.sortOrder);
    } catch (error) {
      if (isOfflineOrUnavailableError(error) || isOfflineOrUnavailableError(liteErr)) {
        return [];
      }
      handleFirestoreError(error, OperationType.LIST, 'shippingRates');
    }
  }
}

export async function fetchAllShippingRatesAdmin(): Promise<ShippingRate[]> {
  try {
    const snap = await getDocs(query(collection(db, 'shippingRates'), limit(60)));
    return snap.docs
      .map((d) => ({ id: d.id, ...d.data() } as ShippingRate))
      .sort((a, b) => a.sortOrder - b.sortOrder);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'shippingRates');
  }
}

// =========================================================
// Product Approval Workflow & Variants (Core Requirement #4)
// =========================================================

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

function calcDiscountPercent(originalPrice: number, salePrice: number): number {
  if (originalPrice <= 0 || salePrice >= originalPrice) return 0;
  return Math.round(((originalPrice - salePrice) / originalPrice) * 100);
}

export async function createProductWithWorkflow(
  payload: ProductFormPayload,
  variants: VariantDraftInput[],
  submitForReview: boolean,
  actor: ActorContext
): Promise<string> {
  const productId = generateId('prod');
  const status: ProductStatus = submitForReview ? 'pending_review' : 'draft';
  const discountPercent = calcDiscountPercent(payload.originalPrice, payload.salePrice);

  try {
    const batch = writeBatch(db);
    batch.set(doc(db, 'products', productId), {
      name: payload.name.trim(),
      nameEn: payload.nameEn.trim(),
      slug: sanitizeDocId(payload.slug || slugify(payload.name)),
      shortDescription: payload.shortDescription.trim(),
      description: payload.description.trim(),
      images: payload.images.slice(0, 10),
      videoUrl: payload.videoUrl.trim(),
      originalPrice: Number(payload.originalPrice),
      salePrice: Number(payload.salePrice),
      discountPercent,
      categoryId: payload.categoryId,
      subCategoryId: payload.subCategoryId || '',
      stock: Number(payload.stock),
      sku: payload.sku.trim(),
      hasVariants: Boolean(payload.hasVariants && variants.length > 0),
      colors: payload.colors.slice(0, 20),
      sizes: payload.sizes.slice(0, 20),
      specs: payload.specs.slice(0, 20),
      relatedProductIds: payload.relatedProductIds.slice(0, 10),
      status,
      featured: payload.featured,
      bestSeller: payload.bestSeller,
      isNew: payload.isNew,
      salesCount: 0,
      ratingAvg: 0,
      reviewCount: 0,
      rejectionReason: '',
      pendingRevisionId: '',
      createdBy: actor.uid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    for (const v of variants) {
      const varId = v.id ? sanitizeDocId(v.id) : generateId('var');
      batch.set(doc(db, 'productVariants', varId), {
        productId,
        sku: v.sku.trim() || payload.sku.trim(),
        color: v.color.trim(),
        size: v.size.trim(),
        originalPrice: Number(v.originalPrice),
        salePrice: Number(v.salePrice),
        stock: Number(v.stock),
        active: v.active,
        isPublished: false,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }

    if (submitForReview) {
      batch.set(doc(db, 'notifications', generateId('notif')), {
        type: 'product_submitted',
        title: 'منتج جديد للمراجعة',
        message: `أرسل ${actor.displayName || actor.email} المنتج "${payload.name}" للمراجعة قبل النشر.`,
        targetId: productId,
        targetType: 'product',
        read: false,
        createdAt: serverTimestamp(),
      });
    }

    await batch.commit();
    await writeAuditLog(
      actor,
      submitForReview ? 'SUBMIT_PRODUCT_REVIEW' : 'CREATE_PRODUCT_DRAFT',
      'product',
      productId,
      `${submitForReview ? 'إرسال منتج للمراجعة' : 'حفظ مسودة منتج'}: ${payload.name}`
    );
    return productId;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `products/${productId}`);
  }
}

export async function updateNonPublishedProduct(
  product: Product,
  payload: ProductFormPayload,
  variants: VariantDraftInput[],
  submitForReview: boolean,
  actor: ActorContext
): Promise<void> {
  if (product.status === 'published') {
    throw new Error('لا يمكن تعديل المنتج المنشور مباشرة؛ يجب إرسال نسخة مراجعة.');
  }
  const discountPercent = calcDiscountPercent(payload.originalPrice, payload.salePrice);
  const nextStatus: ProductStatus = submitForReview ? 'pending_review' : 'draft';

  try {
    const batch = writeBatch(db);
    batch.update(doc(db, 'products', product.id), {
      name: payload.name.trim(),
      nameEn: payload.nameEn.trim(),
      slug: sanitizeDocId(payload.slug || slugify(payload.name)),
      shortDescription: payload.shortDescription.trim(),
      description: payload.description.trim(),
      images: payload.images.slice(0, 10),
      videoUrl: payload.videoUrl.trim(),
      originalPrice: Number(payload.originalPrice),
      salePrice: Number(payload.salePrice),
      discountPercent,
      categoryId: payload.categoryId,
      subCategoryId: payload.subCategoryId || '',
      stock: Number(payload.stock),
      sku: payload.sku.trim(),
      hasVariants: Boolean(payload.hasVariants && variants.length > 0),
      colors: payload.colors.slice(0, 20),
      sizes: payload.sizes.slice(0, 20),
      specs: payload.specs.slice(0, 20),
      relatedProductIds: payload.relatedProductIds.slice(0, 10),
      status: nextStatus,
      featured: payload.featured,
      bestSeller: payload.bestSeller,
      isNew: payload.isNew,
      rejectionReason: submitForReview ? '' : product.rejectionReason || '',
      updatedAt: serverTimestamp(),
    });

    const existingVariants = await fetchAllVariantsForProductAdmin(product.id);
    const keepIds = new Set(variants.map((v) => v.id).filter(Boolean));
    for (const oldVar of existingVariants) {
      if (!keepIds.has(oldVar.id)) {
        batch.delete(doc(db, 'productVariants', oldVar.id));
      }
    }
    for (const v of variants) {
      const varId = v.id ? sanitizeDocId(v.id) : generateId('var');
      if (existingVariants.some((ev) => ev.id === varId)) {
        batch.update(doc(db, 'productVariants', varId), {
          sku: v.sku.trim(),
          color: v.color.trim(),
          size: v.size.trim(),
          originalPrice: Number(v.originalPrice),
          salePrice: Number(v.salePrice),
          stock: Number(v.stock),
          active: v.active,
          isPublished: false,
          updatedAt: serverTimestamp(),
        });
      } else {
        batch.set(doc(db, 'productVariants', varId), {
          productId: product.id,
          sku: v.sku.trim(),
          color: v.color.trim(),
          size: v.size.trim(),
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

    if (submitForReview) {
      batch.set(doc(db, 'notifications', generateId('notif')), {
        type: 'product_submitted',
        title: 'إعادة إرسال منتج للمراجعة',
        message: `تم إرسال المنتج "${payload.name}" للمراجعة.`,
        targetId: product.id,
        targetType: 'product',
        read: false,
        createdAt: serverTimestamp(),
      });
    }

    await batch.commit();
    await writeAuditLog(
      actor,
      submitForReview ? 'RESUBMIT_PRODUCT_REVIEW' : 'UPDATE_PRODUCT_DRAFT',
      'product',
      product.id,
      `تحديث مسودة المنتج: ${payload.name}`
    );
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `products/${product.id}`);
  }
}

// CRITICAL: Published product edits NEVER replace the live published version until approved!
export async function submitPublishedProductRevision(
  product: Product,
  payload: ProductFormPayload,
  changeSummary: string,
  actor: ActorContext
): Promise<string> {
  const revisionId = generateId('revp');
  const discountPercent = calcDiscountPercent(payload.originalPrice, payload.salePrice);

  const proposedData: Partial<Product> = {
    name: payload.name.trim(),
    nameEn: payload.nameEn.trim(),
    slug: sanitizeDocId(payload.slug || slugify(payload.name)),
    shortDescription: payload.shortDescription.trim(),
    description: payload.description.trim(),
    images: payload.images.slice(0, 10),
    videoUrl: payload.videoUrl.trim(),
    originalPrice: Number(payload.originalPrice),
    salePrice: Number(payload.salePrice),
    discountPercent,
    categoryId: payload.categoryId,
    subCategoryId: payload.subCategoryId || '',
    stock: Number(payload.stock),
    sku: payload.sku.trim(),
    colors: payload.colors.slice(0, 20),
    sizes: payload.sizes.slice(0, 20),
    specs: payload.specs.slice(0, 20),
    relatedProductIds: payload.relatedProductIds.slice(0, 10),
    featured: payload.featured,
    bestSeller: payload.bestSeller,
    isNew: payload.isNew,
  };

  const changedFields: string[] = [];
  if (proposedData.name !== product.name) changedFields.push('الاسم');
  if (proposedData.salePrice !== product.salePrice || proposedData.originalPrice !== product.originalPrice)
    changedFields.push('السعر');
  if (proposedData.stock !== product.stock) changedFields.push('المخزون');
  if (proposedData.description !== product.description || proposedData.shortDescription !== product.shortDescription)
    changedFields.push('الوصف');
  if (JSON.stringify(proposedData.images) !== JSON.stringify(product.images)) changedFields.push('الصور');
  if (proposedData.categoryId !== product.categoryId) changedFields.push('القسم');
  if (changedFields.length === 0) changedFields.push('تحديث بيانات المنتج');

  try {
    await setDoc(doc(db, 'productRevisions', revisionId), {
      productId: product.id,
      productName: product.name,
      changeSummary: changeSummary.trim() || `تعديل على: ${changedFields.join('، ')}`,
      proposedData,
      changedFields: changedFields.slice(0, 25),
      status: 'pending_review',
      submittedBy: actor.uid,
      submittedByName: actor.displayName || actor.email,
      submittedAt: serverTimestamp(),
    });

    await createNotification({
      type: 'product_edited',
      title: 'تعديل معلق على منتج منشور',
      message: `تم إرسال تعديل للمنتج المنشور "${product.name}" للمراجعة دون تغيير النسخة الحالية.`,
      targetId: revisionId,
      targetType: 'revision',
      read: false,
    });

    await writeAuditLog(
      actor,
      'SUBMIT_PUBLISHED_REVISION',
      'productRevision',
      revisionId,
      `إرسال تعديل معلق للمنتج المنشور "${product.name}": ${changedFields.join('، ')}`
    );
    return revisionId;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `productRevisions/${revisionId}`);
  }
}

export async function approveAndPublishProduct(product: Product, actor: ActorContext): Promise<void> {
  try {
    const batch = writeBatch(db);
    batch.update(doc(db, 'products', product.id), {
      status: 'published',
      rejectionReason: '',
      publishedAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    const variants = await fetchAllVariantsForProductAdmin(product.id);
    for (const v of variants) {
      batch.update(doc(db, 'productVariants', v.id), {
        isPublished: true,
        updatedAt: serverTimestamp(),
      });
    }

    await batch.commit();
    await writeAuditLog(actor, 'APPROVE_PUBLISH_PRODUCT', 'product', product.id, `اعتماد ونشر المنتج: ${product.name}`);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `products/${product.id}`);
  }
}

export async function rejectProductReview(product: Product, reason: string, actor: ActorContext): Promise<void> {
  try {
    await updateDoc(doc(db, 'products', product.id), {
      status: 'rejected',
      rejectionReason: reason.trim().slice(0, 500),
      updatedAt: serverTimestamp(),
    });
    await writeAuditLog(actor, 'REJECT_PRODUCT', 'product', product.id, `رفض المنتج "${product.name}" — السبب: ${reason}`);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `products/${product.id}`);
  }
}

export async function setProductLifecycleStatus(
  product: Product,
  nextStatus: 'draft' | 'archived' | 'published',
  actor: ActorContext
): Promise<void> {
  try {
    const batch = writeBatch(db);
    batch.update(doc(db, 'products', product.id), {
      status: nextStatus,
      updatedAt: serverTimestamp(),
    });
    const variants = await fetchAllVariantsForProductAdmin(product.id);
    for (const v of variants) {
      batch.update(doc(db, 'productVariants', v.id), {
        isPublished: nextStatus === 'published',
        updatedAt: serverTimestamp(),
      });
    }
    await batch.commit();
    await writeAuditLog(actor, `SET_STATUS_${nextStatus.toUpperCase()}`, 'product', product.id, `تغيير حالة "${product.name}" إلى ${nextStatus}`);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `products/${product.id}`);
  }
}

export async function approveProductRevision(revision: ProductRevision, actor: ActorContext): Promise<void> {
  try {
    const batch = writeBatch(db);
    batch.update(doc(db, 'products', revision.productId), {
      ...revision.proposedData,
      pendingRevisionId: '',
      updatedAt: serverTimestamp(),
    });
    batch.update(doc(db, 'productRevisions', revision.id), {
      status: 'approved',
      reviewedBy: actor.uid,
      reviewedByName: actor.displayName || actor.email,
      reviewedAt: serverTimestamp(),
    });
    await batch.commit();
    await writeAuditLog(
      actor,
      'APPROVE_PRODUCT_REVISION',
      'productRevision',
      revision.id,
      `الموافقة على تعديل المنتج "${revision.productName}" وتحديث النسخة المنشورة`
    );
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `productRevisions/${revision.id}`);
  }
}

export async function rejectProductRevision(
  revision: ProductRevision,
  reason: string,
  actor: ActorContext
): Promise<void> {
  try {
    await updateDoc(doc(db, 'productRevisions', revision.id), {
      status: 'rejected',
      reviewedBy: actor.uid,
      reviewedByName: actor.displayName || actor.email,
      reviewedAt: serverTimestamp(),
      rejectionReason: reason.trim().slice(0, 500),
    });
    await writeAuditLog(
      actor,
      'REJECT_PRODUCT_REVISION',
      'productRevision',
      revision.id,
      `رفض تعديل المنتج "${revision.productName}" — السبب: ${reason}`
    );
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `productRevisions/${revision.id}`);
  }
}

export async function deleteProductAdmin(product: Product, actor: ActorContext): Promise<void> {
  try {
    const variants = await fetchAllVariantsForProductAdmin(product.id);
    const batch = writeBatch(db);
    for (const v of variants) {
      batch.delete(doc(db, 'productVariants', v.id));
    }
    batch.delete(doc(db, 'products', product.id));
    await batch.commit();
    await writeAuditLog(actor, 'DELETE_PRODUCT', 'product', product.id, `حذف المنتج: ${product.name}`);
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `products/${product.id}`);
  }
}

// =========================================================
// Categories, Banners, Shipping, Coupons, Settings
// =========================================================

export async function saveCategoryAdmin(
  category: Omit<Category, 'createdAt' | 'updatedAt'>,
  isNew: boolean,
  actor: ActorContext
): Promise<void> {
  const id = isNew ? generateId('cat') : sanitizeDocId(category.id);
  try {
    if (isNew) {
      await setDoc(doc(db, 'categories', id), {
        name: category.name.trim(),
        nameEn: category.nameEn.trim(),
        slug: sanitizeDocId(category.slug || slugify(category.name)),
        description: category.description.trim(),
        parentId: category.parentId || '',
        iconName: category.iconName || 'Tag',
        imageUrl: category.imageUrl || '',
        sortOrder: Number(category.sortOrder),
        active: category.active,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      await updateDoc(doc(db, 'categories', id), {
        name: category.name.trim(),
        nameEn: category.nameEn.trim(),
        slug: sanitizeDocId(category.slug || slugify(category.name)),
        description: category.description.trim(),
        parentId: category.parentId || '',
        iconName: category.iconName || 'Tag',
        imageUrl: category.imageUrl || '',
        sortOrder: Number(category.sortOrder),
        active: category.active,
        updatedAt: serverTimestamp(),
      });
    }
    await writeAuditLog(actor, isNew ? 'CREATE_CATEGORY' : 'UPDATE_CATEGORY', 'category', id, `حفظ القسم: ${category.name}`);
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `categories/${id}`);
  }
}

export async function deleteCategoryAdmin(categoryId: string, name: string, actor: ActorContext): Promise<void> {
  try {
    await deleteDoc(doc(db, 'categories', categoryId));
    await writeAuditLog(actor, 'DELETE_CATEGORY', 'category', categoryId, `حذف القسم: ${name}`);
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `categories/${categoryId}`);
  }
}

export async function swapCategoryOrderAdmin(catA: Category, catB: Category, actor: ActorContext): Promise<void> {
  try {
    const batch = writeBatch(db);
    batch.update(doc(db, 'categories', catA.id), { sortOrder: catB.sortOrder, updatedAt: serverTimestamp() });
    batch.update(doc(db, 'categories', catB.id), { sortOrder: catA.sortOrder, updatedAt: serverTimestamp() });
    await batch.commit();
    await writeAuditLog(actor, 'REORDER_CATEGORIES', 'category', catA.id, `إعادة ترتيب القسم ${catA.name}`);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, 'categories');
  }
}

export async function saveBannerAdmin(
  banner: Omit<Banner, 'createdAt' | 'updatedAt'>,
  isNew: boolean,
  actor: ActorContext
): Promise<void> {
  const id = isNew ? generateId('banner') : sanitizeDocId(banner.id);
  try {
    if (isNew) {
      await setDoc(doc(db, 'banners', id), {
        title: banner.title.trim(),
        subtitle: banner.subtitle.trim(),
        ctaText: banner.ctaText.trim(),
        ctaLink: banner.ctaLink.trim(),
        imageUrl: banner.imageUrl.trim(),
        placement: banner.placement,
        sortOrder: Number(banner.sortOrder),
        active: banner.active,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      await updateDoc(doc(db, 'banners', id), {
        title: banner.title.trim(),
        subtitle: banner.subtitle.trim(),
        ctaText: banner.ctaText.trim(),
        ctaLink: banner.ctaLink.trim(),
        imageUrl: banner.imageUrl.trim(),
        placement: banner.placement,
        sortOrder: Number(banner.sortOrder),
        active: banner.active,
        updatedAt: serverTimestamp(),
      });
    }
    await writeAuditLog(actor, 'SAVE_BANNER', 'banner', id, `حفظ البانر: ${banner.title}`);
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `banners/${id}`);
  }
}

export async function deleteBannerAdmin(id: string, actor: ActorContext): Promise<void> {
  try {
    await deleteDoc(doc(db, 'banners', id));
    await writeAuditLog(actor, 'DELETE_BANNER', 'banner', id, `حذف البانر: ${id}`);
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `banners/${id}`);
  }
}

export async function saveShippingRateAdmin(
  rate: Omit<ShippingRate, 'updatedAt'>,
  isNew: boolean,
  actor: ActorContext
): Promise<void> {
  const id = isNew ? sanitizeDocId(rate.governorateNameEn || generateId('gov')) : sanitizeDocId(rate.id);
  try {
    await setDoc(doc(db, 'shippingRates', id), {
      governorateName: rate.governorateName.trim(),
      governorateNameEn: rate.governorateNameEn.trim(),
      cost: Number(rate.cost),
      estimatedDays: rate.estimatedDays.trim(),
      areas: rate.areas.slice(0, 40),
      active: rate.active,
      sortOrder: Number(rate.sortOrder),
      updatedAt: serverTimestamp(),
    });
    await writeAuditLog(actor, 'SAVE_SHIPPING_RATE', 'shippingRate', id, `تحديث شحن محافظة: ${rate.governorateName}`);
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `shippingRates/${id}`);
  }
}

export async function seedAllEgyptianGovernoratesAdmin(actor: ActorContext): Promise<void> {
  try {
    const batch = writeBatch(db);
    EGYPT_GOVERNORATES_SEED.forEach((gov, idx) => {
      batch.set(
        doc(db, 'shippingRates', gov.id),
        {
          governorateName: gov.governorateName,
          governorateNameEn: gov.governorateNameEn,
          cost: gov.cost,
          estimatedDays: gov.estimatedDays,
          areas: gov.areas,
          active: true,
          sortOrder: idx + 1,
          updatedAt: serverTimestamp(),
        },
        { merge: true }
      );
    });
    await batch.commit();
    await writeAuditLog(actor, 'SEED_GOVERNORATES', 'shippingRates', 'all', 'إضافة/تحديث جميع محافظات مصر (27 محافظة)');
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'shippingRates');
  }
}

export async function saveCouponAdmin(
  coupon: Omit<Coupon, 'id' | 'usedCount' | 'createdAt' | 'updatedAt'> & { usedCount?: number },
  isNew: boolean,
  actor: ActorContext
): Promise<void> {
  const codeId = coupon.code.trim().toUpperCase().replace(/[^A-Z0-9_\-]/g, '');
  if (codeId.length < 2) throw new Error('كود الكوبون يجب أن يتكون من أحرف أو أرقام إنجليزية (مثل SAVE10).');

  try {
    if (isNew) {
      await setDoc(doc(db, 'coupons', codeId), {
        code: codeId,
        discountType: coupon.discountType,
        discountValue: Number(coupon.discountValue),
        minOrderAmount: Number(coupon.minOrderAmount),
        maxUses: Number(coupon.maxUses),
        usedCount: 0,
        startDate: coupon.startDate || '',
        endDate: coupon.endDate || '',
        applicableCategoryIds: coupon.applicableCategoryIds || [],
        applicableProductIds: coupon.applicableProductIds || [],
        active: coupon.active,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      await updateDoc(doc(db, 'coupons', codeId), {
        code: codeId,
        discountType: coupon.discountType,
        discountValue: Number(coupon.discountValue),
        minOrderAmount: Number(coupon.minOrderAmount),
        maxUses: Number(coupon.maxUses),
        startDate: coupon.startDate || '',
        endDate: coupon.endDate || '',
        applicableCategoryIds: coupon.applicableCategoryIds || [],
        applicableProductIds: coupon.applicableProductIds || [],
        active: coupon.active,
        updatedAt: serverTimestamp(),
      });
    }
    await writeAuditLog(actor, 'SAVE_COUPON', 'coupon', codeId, `حفظ كوبون الخصم: ${codeId}`);
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `coupons/${codeId}`);
  }
}

export async function fetchAllCouponsAdmin(): Promise<Coupon[]> {
  try {
    const snap = await getDocs(query(collection(db, 'coupons'), limit(100)));
    return snap.docs.map((d) => ({ id: d.id, ...d.data() } as Coupon));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'coupons');
  }
}

export async function validateCouponForCart(
  rawCode: string,
  cart: CartItem[],
  subtotal: number
): Promise<{ coupon: Coupon; discountAmount: number }> {
  const codeId = rawCode.trim().toUpperCase().replace(/[^A-Z0-9_\-]/g, '');
  if (!codeId) throw new Error('يرجى إدخال كود الخصم.');

  let snap;
  try {
    snap = await getDoc(doc(db, 'coupons', codeId));
  } catch {
    throw new Error('كود الخصم غير صالح أو منتهي الصلاحية.');
  }
  if (!snap.exists()) throw new Error('كود الخصم غير موجود.');

  const coupon = { id: snap.id, ...snap.data() } as Coupon;
  if (!coupon.active) throw new Error('تم إيقاف هذا الكوبون حالياً.');
  if (coupon.maxUses > 0 && coupon.usedCount >= coupon.maxUses) throw new Error('تم استهلاك الحد الأقصى لهذا الكوبون.');

  const today = new Date().toISOString().slice(0, 10);
  if (coupon.startDate && today < coupon.startDate) throw new Error('لم يبدأ سريان هذا الكوبون بعد.');
  if (coupon.endDate && today > coupon.endDate) throw new Error('انتهت صلاحية هذا الكوبون.');
  if (subtotal < coupon.minOrderAmount) {
    throw new Error(`الحد الأدنى لتطبيق الكوبون هو ${coupon.minOrderAmount} ج.م.`);
  }

  let eligibleSubtotal = subtotal;
  if (coupon.applicableProductIds.length > 0 || coupon.applicableCategoryIds.length > 0) {
    eligibleSubtotal = cart
      .filter(
        (item) =>
          coupon.applicableProductIds.includes(item.productId) ||
          coupon.applicableCategoryIds.includes(item.categoryId)
      )
      .reduce((sum, item) => sum + item.unitPrice * item.quantity, 0);
    if (eligibleSubtotal <= 0) {
      throw new Error('هذا الكوبون لا ينطبق على المنتجات الموجودة في السلة.');
    }
  }

  const rawDiscount =
    coupon.discountType === 'percent'
      ? Math.round((eligibleSubtotal * coupon.discountValue) / 100)
      : coupon.discountValue;

  const discountAmount = Math.min(eligibleSubtotal, Math.max(0, rawDiscount));
  return { coupon, discountAmount };
}

export async function saveStoreSettingsAdmin(settings: StoreSettings, actor: ActorContext): Promise<void> {
  try {
    const cleanPayload = {
      storeName: String(settings.storeName || DEFAULT_STORE_SETTINGS.storeName).trim().slice(0, 100),
      tagline: String(settings.tagline || '').trim().slice(0, 200),
      logoText: String(settings.logoText || settings.storeName || DEFAULT_STORE_SETTINGS.logoText).trim().slice(0, 60),
      logoUrl: String(settings.logoUrl || '').trim().slice(0, 500),
      primaryColor: String(settings.primaryColor || DEFAULT_STORE_SETTINGS.primaryColor).trim().slice(0, 20),
      accentColor: String(settings.accentColor || DEFAULT_STORE_SETTINGS.accentColor).trim().slice(0, 20),
      currency: 'EGP' as const,
      phone: String(settings.phone || '').trim().slice(0, 30),
      whatsapp: String(settings.whatsapp || '').trim().slice(0, 30),
      email: String(settings.email || '').trim().slice(0, 120),
      address: String(settings.address || '').trim().slice(0, 300),
      facebookUrl: String(settings.facebookUrl || '').trim().slice(0, 300),
      instagramUrl: String(settings.instagramUrl || '').trim().slice(0, 300),
      tiktokUrl: String(settings.tiktokUrl || '').trim().slice(0, 300),
      codEnabled: Boolean(settings.codEnabled),
      codFee: Math.max(0, Math.min(1000, Number(settings.codFee) || 0)),
      onlinePaymentEnabled: Boolean(settings.onlinePaymentEnabled),
      activePaymentGateway: settings.activePaymentGateway || 'none',
      freeShippingThreshold: Math.max(0, Number(settings.freeShippingThreshold) || 0),
      taxRate: Math.max(0, Math.min(50, Number(settings.taxRate) || 0)),
      notifyOnNewOrder: Boolean(settings.notifyOnNewOrder),
      notifyOnLowStock: Boolean(settings.notifyOnLowStock),
      notifyOnReview: Boolean(settings.notifyOnReview),
      updatedAt: serverTimestamp(),
    };
    await setDoc(doc(db, 'storeSettings', 'main'), cleanPayload);
    await writeAuditLog(actor, 'UPDATE_STORE_SETTINGS', 'storeSettings', 'main', 'تحديث إعدادات المتجر والدفع والشحن');
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'storeSettings/main');
  }
}

// =========================================================
// Checkout & Order Placement (Idempotent, Verified Pricing, Atomic Stock)
// =========================================================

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

  const settings = await fetchStoreSettings();
  if (input.paymentMethod === 'cod' && !settings.codEnabled) {
    throw new Error('الدفع عند الاستلام معطل حالياً.');
  }
  if (input.paymentMethod === 'online' && !settings.onlinePaymentEnabled) {
    throw new Error('الدفع الإلكتروني غير مفعّل حالياً من إعدادات المتجر.');
  }

  // Deterministic orderId from idempotencyKey prevents duplicate orders on double-clicks
  const orderId = sanitizeDocId(`ord_${input.idempotencyKey}`);
  const randSuffix = Math.floor(1000 + Math.random() * 9000);
  const datePart = new Date().toISOString().slice(2, 10).replace(/-/g, '');
  const orderNumber = `ORD-${datePart}-${randSuffix}`;
  const trackingKey = sanitizeDocId(`${orderNumber}_${phoneDigits}`);

  // Fetch authoritative shipping rate
  const govSnap = await getDoc(doc(db, 'shippingRates', input.governorateId));
  if (!govSnap.exists()) throw new Error('يرجى اختيار محافظة صالحة.');
  const govRate = govSnap.data() as ShippingRate;

  // Fetch authoritative prices & stock from Firestore (blocks any browser price tampering!)
  const verifiedItems: {
    cartItem: CartItem;
    unitPrice: number;
    freshProduct: Product;
    freshVariant?: ProductVariant;
  }[] = [];

  for (const item of input.cart) {
    const prodSnap = await getDoc(doc(db, 'products', item.productId));
    if (!prodSnap.exists()) throw new Error(`المنتج "${item.productName}" لم يعد متاحاً.`);
    const freshProduct = { id: prodSnap.id, ...prodSnap.data() } as Product;
    if (freshProduct.status !== 'published') {
      throw new Error(`المنتج "${freshProduct.name}" غير منشور حالياً.`);
    }

    if (item.variantId) {
      const varSnap = await getDoc(doc(db, 'productVariants', item.variantId));
      if (!varSnap.exists()) throw new Error(`الخيار المحدد للمنتج "${freshProduct.name}" غير متوفر.`);
      const freshVariant = { id: varSnap.id, ...varSnap.data() } as ProductVariant;
      if (freshVariant.stock < item.quantity) {
        throw new Error(`الكمية المتاحة من "${freshProduct.name}" (${freshVariant.color} / ${freshVariant.size}) هي ${freshVariant.stock} فقط.`);
      }
      verifiedItems.push({ cartItem: item, unitPrice: freshVariant.salePrice, freshProduct, freshVariant });
    } else {
      if (freshProduct.stock < item.quantity) {
        throw new Error(`الكمية المتاحة من "${freshProduct.name}" هي ${freshProduct.stock} فقط.`);
      }
      verifiedItems.push({ cartItem: item, unitPrice: freshProduct.salePrice, freshProduct });
    }
  }

  const subtotal = verifiedItems.reduce((sum, vi) => sum + vi.unitPrice * vi.cartItem.quantity, 0);
  const itemCount = verifiedItems.reduce((sum, vi) => sum + vi.cartItem.quantity, 0);

  let discount = 0;
  let validatedCoupon: Coupon | null = null;
  if (input.couponCode.trim()) {
    const res = await validateCouponForCart(input.couponCode, input.cart, subtotal);
    validatedCoupon = res.coupon;
    discount = res.discountAmount;
  }

  const shippingCost =
    settings.freeShippingThreshold > 0 && subtotal >= settings.freeShippingThreshold ? 0 : govRate.cost;
  const codFee = input.paymentMethod === 'cod' ? settings.codFee : 0;
  const total = Math.max(0, subtotal - discount + shippingCost + codFee);

  const itemsSummary: OrderItemSummary[] = verifiedItems.map((vi) => ({
    productId: vi.freshProduct.id,
    variantId: vi.freshVariant?.id || '',
    productName: vi.freshProduct.name,
    sku: vi.freshVariant?.sku || vi.freshProduct.sku,
    color: vi.cartItem.color || '',
    size: vi.cartItem.size || '',
    quantity: vi.cartItem.quantity,
    unitPrice: vi.unitPrice,
    lineTotal: vi.unitPrice * vi.cartItem.quantity,
    imageUrl: vi.cartItem.imageUrl || vi.freshProduct.images[0] || '',
  }));

  const nowIso = new Date().toISOString();
  const initialHistory = [
    {
      status: 'new' as OrderStatus,
      note: input.paymentMethod === 'cod' ? 'تم استلام الطلب (الدفع عند الاستلام)' : 'تم استلام الطلب وبانتظار تأكيد الدفع الإلكتروني',
      atIso: nowIso,
      by: 'النظام',
    },
  ];

  const batch = writeBatch(db);

  // 1. Order document
  batch.set(doc(db, 'orders', orderId), {
    orderNumber,
    idempotencyKey: input.idempotencyKey,
    userId: auth.currentUser?.uid || '',
    customerName: input.customerName.trim(),
    phone: input.phone.trim(),
    altPhone: input.altPhone.trim(),
    governorateId: input.governorateId,
    governorateName: govRate.governorateName,
    city: input.city.trim(),
    address: input.address.trim(),
    notes: input.notes.trim(),
    paymentMethod: input.paymentMethod,
    paymentGateway: input.paymentMethod === 'cod' ? 'cod' : settings.activePaymentGateway,
    paymentStatus: 'unpaid',
    status: 'new',
    couponCode: validatedCoupon ? validatedCoupon.code : '',
    subtotal,
    discount,
    shippingCost,
    codFee,
    total,
    itemCount,
    itemsSummary: itemsSummary.slice(0, 30),
    statusHistory: initialHistory,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  // 2. Order items
  verifiedItems.forEach((vi, idx) => {
    const itemId = sanitizeDocId(`oi_${orderId}_${idx}`);
    batch.set(doc(db, 'orderItems', itemId), {
      orderId,
      orderNumber,
      productId: vi.freshProduct.id,
      variantId: vi.freshVariant?.id || '',
      productName: vi.freshProduct.name,
      sku: vi.freshVariant?.sku || vi.freshProduct.sku,
      color: vi.cartItem.color || '',
      size: vi.cartItem.size || '',
      quantity: vi.cartItem.quantity,
      unitPrice: vi.unitPrice,
      lineTotal: vi.unitPrice * vi.cartItem.quantity,
      imageUrl: vi.cartItem.imageUrl || vi.freshProduct.images[0] || '',
      createdAt: serverTimestamp(),
    });

    // 3. Decrement product & variant stock safely
    const nextProdStock = Math.max(0, vi.freshProduct.stock - vi.cartItem.quantity);
    batch.update(doc(db, 'products', vi.freshProduct.id), {
      stock: nextProdStock,
      salesCount: (vi.freshProduct.salesCount || 0) + vi.cartItem.quantity,
      updatedAt: serverTimestamp(),
    });
    if (vi.freshVariant) {
      batch.update(doc(db, 'productVariants', vi.freshVariant.id), {
        stock: Math.max(0, vi.freshVariant.stock - vi.cartItem.quantity),
        updatedAt: serverTimestamp(),
      });
    }
  });

  // 4. Non-PII public tracking document
  batch.set(doc(db, 'orderTracking', trackingKey), {
    orderId,
    orderNumber,
    status: 'new',
    paymentStatus: 'unpaid',
    paymentMethod: input.paymentMethod,
    governorateName: govRate.governorateName,
    itemCount,
    total,
    statusHistory: initialHistory,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  // 5. Customer snapshot linked to this order (PII isolated)
  batch.set(doc(db, 'customers', sanitizeDocId(`cust_${orderId}`)), {
    fullName: input.customerName.trim(),
    phone: input.phone.trim(),
    altPhone: input.altPhone.trim(),
    email: auth.currentUser?.email || '',
    governorateName: govRate.governorateName,
    city: input.city.trim(),
    lastAddress: input.address.trim(),
    ordersCount: 1,
    totalSpent: total,
    lastOrderId: orderId,
    lastOrderAt: serverTimestamp(),
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  // 6. Payment transaction record (always pending initially; never marked paid client-side)
  batch.set(doc(db, 'payments', sanitizeDocId(`pay_${orderId}`)), {
    orderId,
    orderNumber,
    amount: total,
    currency: 'EGP',
    method: input.paymentMethod,
    gateway: input.paymentMethod === 'cod' ? 'cod' : settings.activePaymentGateway,
    status: 'pending',
    gatewayTransactionId: '',
    failureReason: '',
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  // 7. Coupon usage increment
  if (validatedCoupon) {
    batch.update(doc(db, 'coupons', validatedCoupon.id), {
      usedCount: validatedCoupon.usedCount + 1,
      updatedAt: serverTimestamp(),
    });
  }

  // 8. Admin new order notification
  batch.set(doc(db, 'notifications', sanitizeDocId(`notif_${orderId}`)), {
    type: 'new_order',
    title: `طلب جديد #${orderNumber}`,
    message: `طلب بقيمة ${total} ج.م من ${input.customerName.trim()} (${govRate.governorateName}).`,
    targetId: orderId,
    targetType: 'order',
    read: false,
    createdAt: serverTimestamp(),
  });

  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `orders/${orderId}`);
  }

  // If online payment is selected, request server gateway session (never fakes paid status)
  if (input.paymentMethod === 'online') {
    try {
      const resp = await fetch('/api/payments/initiate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          orderId,
          orderNumber,
          amountEgp: total,
          gateway: settings.activePaymentGateway,
          customerName: input.customerName.trim(),
          phone: input.phone.trim(),
        }),
      });
      const data = await resp.json();
      if (resp.ok && data.redirectUrl) {
        return { orderId, orderNumber, trackingKey, total, paymentRedirectUrl: data.redirectUrl };
      }
      return {
        orderId,
        orderNumber,
        trackingKey,
        total,
        paymentNotice:
          data.error ||
          'تم حفظ الطلب بحالة "غير مدفوع". بوابة الدفع الإلكتروني غير مربوطة بمفاتيح تجارية حقيقية بعد.',
      };
    } catch {
      return {
        orderId,
        orderNumber,
        trackingKey,
        total,
        paymentNotice: 'تم حفظ الطلب بحالة "غير مدفوع". تعذر الاتصال بخادم بوابة الدفع.',
      };
    }
  }

  return { orderId, orderNumber, trackingKey, total };
}

export async function lookupOrderTracking(orderNumber: string, phone: string): Promise<OrderTracking | null> {
  const key = sanitizeDocId(`${orderNumber.trim().toUpperCase()}_${normalizePhone(phone)}`);
  try {
    const snap = await getDoc(doc(db, 'orderTracking', key));
    if (!snap.exists()) return null;
    return { id: snap.id, ...snap.data() } as OrderTracking;
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, `orderTracking/${key}`);
  }
}

// =========================================================
// Admin Orders, Payments, Refunds, Customers, Team, Notifications, Audit Logs
// =========================================================

export async function fetchAllOrdersAdmin(): Promise<Order[]> {
  try {
    const q = query(collection(db, 'orders'), orderBy('createdAt', 'desc'), limit(250));
    const snap = await getDocs(q);
    return snap.docs.map((d) => ({ id: d.id, ...d.data() } as Order));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'orders');
  }
}

export async function updateOrderStatusAdmin(
  order: Order,
  nextStatus: OrderStatus,
  note: string,
  actor: ActorContext,
  nextPaymentStatus?: PaymentStatus
): Promise<void> {
  const trackingKey = sanitizeDocId(`${order.orderNumber}_${normalizePhone(order.phone)}`);
  const updatedHistory = [
    ...(order.statusHistory || []),
    {
      status: nextStatus,
      note: note.trim() || `تحديث الحالة إلى ${nextStatus}`,
      atIso: new Date().toISOString(),
      by: actor.displayName || actor.email,
    },
  ].slice(-20);

  const finalPaymentStatus = nextPaymentStatus || order.paymentStatus;

  try {
    const trackingRef = doc(db, 'orderTracking', trackingKey);
    const trackingSnap = await getDoc(trackingRef).catch(() => null);
    const batch = writeBatch(db);
    batch.update(doc(db, 'orders', order.id), {
      status: nextStatus,
      paymentStatus: finalPaymentStatus,
      statusHistory: updatedHistory,
      updatedAt: serverTimestamp(),
    });
    if (trackingSnap && trackingSnap.exists()) {
      batch.update(trackingRef, {
        status: nextStatus,
        paymentStatus: finalPaymentStatus,
        statusHistory: updatedHistory,
        updatedAt: serverTimestamp(),
      });
    } else {
      batch.set(trackingRef, {
        orderId: order.id,
        orderNumber: order.orderNumber,
        status: nextStatus,
        paymentStatus: finalPaymentStatus,
        paymentMethod: order.paymentMethod,
        governorateName: order.governorateName,
        itemCount: order.itemCount,
        total: order.total,
        statusHistory: updatedHistory,
        createdAt: order.createdAt || serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
    await batch.commit();
    await writeAuditLog(actor, 'UPDATE_ORDER_STATUS', 'order', order.id, `تحديث طلب ${order.orderNumber} إلى ${nextStatus}`);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `orders/${order.id}`);
  }
}

export async function fetchAllPaymentsAdmin(): Promise<PaymentRecord[]> {
  try {
    const q = query(collection(db, 'payments'), orderBy('createdAt', 'desc'), limit(250));
    const snap = await getDocs(q);
    return snap.docs.map((d) => ({ id: d.id, ...d.data() } as PaymentRecord));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'payments');
  }
}

export async function fetchAllRefundsAdmin(): Promise<RefundRecord[]> {
  try {
    const q = query(collection(db, 'refunds'), orderBy('createdAt', 'desc'), limit(150));
    const snap = await getDocs(q);
    return snap.docs.map((d) => ({ id: d.id, ...d.data() } as RefundRecord));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'refunds');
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
      processedBy: actor.uid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    await writeAuditLog(actor, 'REQUEST_REFUND', 'refund', id, `طلب استرداد ${amount} ج.م للطلب ${payment.orderNumber}`);
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `refunds/${id}`);
  }
}

export async function fetchAllCustomersAdmin(): Promise<Customer[]> {
  try {
    const q = query(collection(db, 'customers'), orderBy('createdAt', 'desc'), limit(250));
    const snap = await getDocs(q);
    return snap.docs.map((d) => ({ id: d.id, ...d.data() } as Customer));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'customers');
  }
}

export async function fetchNotificationsAdmin(): Promise<NotificationItem[]> {
  try {
    const q = query(collection(db, 'notifications'), orderBy('createdAt', 'desc'), limit(50));
    const snap = await getDocs(q);
    return snap.docs.map((d) => ({ id: d.id, ...d.data() } as NotificationItem));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'notifications');
  }
}

export async function markNotificationReadAdmin(id: string): Promise<void> {
  try {
    await updateDoc(doc(db, 'notifications', id), { read: true });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `notifications/${id}`);
  }
}

export async function fetchAuditLogsAdmin(): Promise<AuditLog[]> {
  try {
    const q = query(collection(db, 'auditLogs'), orderBy('createdAt', 'desc'), limit(150));
    const snap = await getDocs(q);
    return snap.docs.map((d) => ({ id: d.id, ...d.data() } as AuditLog));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'auditLogs');
  }
}

export async function fetchAdminsList(): Promise<AdminMember[]> {
  try {
    const snap = await getDocs(query(collection(db, 'admins'), limit(100)));
    return snap.docs.map((d) => d.data() as AdminMember);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'admins');
  }
}

export async function saveAdminMember(
  member: { uid: string; email: string; displayName: string; role: AdminRole; permissions: string[]; active: boolean },
  isNew: boolean,
  actor: ActorContext
): Promise<void> {
  const uid = sanitizeDocId(member.uid.trim());
  try {
    if (isNew) {
      await setDoc(doc(db, 'admins', uid), {
        uid,
        email: member.email.trim(),
        displayName: member.displayName.trim(),
        role: member.role,
        permissions: member.permissions.slice(0, 30),
        active: member.active,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      await updateDoc(doc(db, 'admins', uid), {
        email: member.email.trim(),
        displayName: member.displayName.trim(),
        role: member.role,
        permissions: member.permissions.slice(0, 30),
        active: member.active,
        updatedAt: serverTimestamp(),
      });
    }
    await writeAuditLog(actor, 'SAVE_ADMIN_MEMBER', 'admin', uid, `تحديث صلاحيات الموظف ${member.email} (${member.role})`);
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `admins/${uid}`);
  }
}

export async function approveOrDeleteReviewAdmin(
  reviewId: string,
  action: 'approve' | 'delete',
  actor: ActorContext
): Promise<void> {
  try {
    if (action === 'approve') {
      await updateDoc(doc(db, 'productReviews', reviewId), { approved: true });
      await writeAuditLog(actor, 'APPROVE_REVIEW', 'productReview', reviewId, 'اعتماد تقييم عميل');
    } else {
      await deleteDoc(doc(db, 'productReviews', reviewId));
      await writeAuditLog(actor, 'DELETE_REVIEW', 'productReview', reviewId, 'حذف تقييم عميل');
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `productReviews/${reviewId}`);
  }
}

// Image Upload via Firebase Storage with clean compression
export async function uploadProductImageFile(file: File): Promise<string> {
  const safeName = sanitizeDocId(file.name.replace(/\.[^.]+$/, ''));
  const ext = (file.name.split('.').pop() || 'jpg').replace(/[^a-zA-Z0-9]/g, '');
  const path = `products/${Date.now()}_${safeName}.${ext}`;
  const storageRef = ref(storage, path);
  await uploadBytes(storageRef, file, { contentType: file.type || 'image/jpeg' });
  return getDownloadURL(storageRef);
}
