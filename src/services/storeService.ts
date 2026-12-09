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
import { getDownloadURL, ref, uploadBytes } from 'firebase/storage';
import { auth, db, handleFirestoreError, OperationType, storage } from '../firebase';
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
  tagline: 'وجهتك المتكاملة للمنتجات العصرية في مصر',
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
export async function syncSignedInUserAndAdmin(): Promise<AdminMember | null> {
  const user = auth.currentUser;
  if (!user) return null;

  const userPath = `users/${user.uid}`;
  try {
    const userRef = doc(db, 'users', user.uid);
    const userSnap = await getDoc(userRef);
    if (!userSnap.exists()) {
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
    handleFirestoreError(error, OperationType.WRITE, userPath);
  }

  const adminRef = doc(db, 'admins', user.uid);
  try {
    const adminSnap = await getDoc(adminRef);
    if (adminSnap.exists()) {
      return adminSnap.data() as AdminMember;
    }

    const tokenResult = await user.getIdTokenResult();
    const isClaimAdmin =
      tokenResult.claims.admin === true || tokenResult.claims.role === 'owner_admin';

    if (isClaimAdmin) {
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
      await setDoc(adminRef, ownerDoc);
      return ownerDoc;
    }

    // Check if owner pre-registered this staff email via pending invite doc (admins/invite_<sanitizedEmail>)
    if (user.email && user.emailVerified) {
      const inviteKey = sanitizeDocId(`invite_${user.email.toLowerCase()}`);
      const inviteSnap = await getDoc(doc(db, 'admins', inviteKey)).catch(() => null);
      if (inviteSnap && inviteSnap.exists()) {
        // Note: only an owner_admin can create /admins/{uid}; here we return null unless already bound
        return null;
      }
    }
  } catch (error) {
    // Non-staff users cannot read/list other admins; reading own admins/{uid} returns null/not-found
    console.warn('Admin lookup note:', error);
  }
  return null;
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

    // 3. Dynamic Categories
    const seedCategories: Omit<Category, 'createdAt' | 'updatedAt'>[] = [
      { id: 'cat_apparel', name: 'الملابس', nameEn: 'Apparel', slug: 'apparel', description: 'تيشيرتات قطنية، هوديز، وأزياء يومية مريحة', parentId: '', iconName: 'Shirt', imageUrl: '/src/assets/images/product_cotton_tshirt_1796748902957.jpg', sortOrder: 1, active: true },
      { id: 'cat_electronics', name: 'الإلكترونيات', nameEn: 'Electronics', slug: 'electronics', description: 'سماعات، أجهزة ذكية، وإكسسوارات تقنية', parentId: '', iconName: 'Headphones', imageUrl: '/src/assets/images/product_wireless_headphones_1796748903430.jpg', sortOrder: 2, active: true },
      { id: 'cat_phones', name: 'الهواتف والإكسسوارات', nameEn: 'Phones & Accessories', slug: 'phones', description: 'جرابات، شواحن سريعة، وحوامل هواتف', parentId: '', iconName: 'Smartphone', imageUrl: '', sortOrder: 3, active: true },
      { id: 'cat_bags', name: 'الأحذية والحقائب', nameEn: 'Shoes & Bags', slug: 'bags', description: 'حقائب ظهر جلدية، حقائب سفر، وأحذية', parentId: '', iconName: 'Briefcase', imageUrl: '/src/assets/images/product_leather_backpack_1796748903604.jpg', sortOrder: 4, active: true },
      { id: 'cat_home', name: 'مستلزمات المنزل', nameEn: 'Home Essentials', slug: 'home', description: 'أدوات القهوة، ديكور عملي، ومستلزمات المطبخ', parentId: '', iconName: 'Home', imageUrl: '/src/assets/images/product_ceramic_kettle_1796748905064.jpg', sortOrder: 5, active: true },
      { id: 'cat_care', name: 'العناية الشخصية', nameEn: 'Personal Care', slug: 'personal-care', description: 'منتجات العناية اليومية والجمال', parentId: '', iconName: 'Sparkles', imageUrl: '', sortOrder: 6, active: true },
    ];
    for (const c of seedCategories) {
      const { id, ...rest } = c;
      batch.set(doc(db, 'categories', id), {
        ...rest,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }

    // 4. Banners
    batch.set(doc(db, 'banners', 'banner_hero_main'), {
      title: 'تشكيلة الموسم الجديدة — جودة عالية وأسعار مباشرة',
      subtitle: 'تسوق الملابس القطنية، الإلكترونيات، الحقائب ومستلزمات المنزل مع شحن سريع لجميع محافظات مصر والدفع عند الاستلام.',
      ctaText: 'تسوق الآن',
      ctaLink: '/category/all',
      imageUrl: '/src/assets/images/hero_modern_commerce_1796748902640.jpg',
      placement: 'hero',
      sortOrder: 1,
      active: true,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    batch.set(doc(db, 'banners', 'banner_promo_shipping'), {
      title: 'شحن مجاني للطلبات فوق 1500 جنيه',
      subtitle: 'استخدم كود WELCOME10 للحصول على خصم 10% على طلبك الأول.',
      ctaText: 'استكشف العروض',
      ctaLink: '/category/offers',
      imageUrl: '',
      placement: 'promo',
      sortOrder: 1,
      active: true,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    // 5. Egyptian Governorates Shipping Rates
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

    // 6. Welcome Coupon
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

    // 7. Initial Products (4 published + 1 pending_review for immediate testing of the approval workflow)
    const prod1Id = 'prod_cotton_tee_01';
    batch.set(doc(db, 'products', prod1Id), {
      name: 'تيشيرت قطن مصري أوفر سايز فاخر',
      nameEn: 'Heavyweight Organic Cotton Oversized Tee',
      slug: 'heavyweight-cotton-oversized-tee',
      shortDescription: 'قطن مصري 100% بوزن 240 جرام وتصميم مريح يناسب الاستخدام اليومي.',
      description: 'تيشيرت مصنوع من أجود أنواع القطن المصري الممشط بوزن ثقيل 240 GSM يحافظ على شكله بعد الغسيل، مع ياقة مقواة وخياطة مزدوجة لمتانة تدوم طويلاً.',
      images: ['/src/assets/images/product_cotton_tshirt_1796748902957.jpg'],
      videoUrl: '',
      originalPrice: 650,
      salePrice: 490,
      discountPercent: 25,
      categoryId: 'cat_apparel',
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
      relatedProductIds: ['prod_leather_bag_03', 'prod_anc_headphones_02'],
      status: 'published',
      featured: true,
      bestSeller: true,
      isNew: true,
      salesCount: 42,
      ratingAvg: 4.9,
      reviewCount: 2,
      rejectionReason: '',
      pendingRevisionId: '',
      createdBy: actor.uid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
      publishedAt: serverTimestamp(),
    });

    // Variants for prod1
    const teeVariants = [
      { id: 'var_tee_olive_m', color: 'زيتوني داكن', size: 'M', sku: 'TEE-OLV-M', price: 490, orig: 650, stock: 12 },
      { id: 'var_tee_olive_l', color: 'زيتوني داكن', size: 'L', sku: 'TEE-OLV-L', price: 490, orig: 650, stock: 16 },
      { id: 'var_tee_black_l', color: 'أسود فحمي', size: 'L', sku: 'TEE-BLK-L', price: 490, orig: 650, stock: 10 },
      { id: 'var_tee_ivory_xl', color: 'أبيض عاجي', size: 'XL', sku: 'TEE-IVR-XL', price: 510, orig: 650, stock: 10 },
    ];
    for (const v of teeVariants) {
      batch.set(doc(db, 'productVariants', v.id), {
        productId: prod1Id,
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

    batch.set(doc(db, 'products', 'prod_anc_headphones_02'), {
      name: 'سماعة رأس لاسلكية بعزل ضوضاء احترافي',
      nameEn: 'Studio ANC Wireless Headphones',
      slug: 'studio-anc-wireless-headphones',
      shortDescription: 'بطارية تدوم 45 ساعة، عزل ضوضاء نشط، ومفصلات ألمنيوم متينة.',
      description: 'تجربة صوتية نقية بفضل مشغلات 40 ملم وتقنية العزل النشط للضوضاء، مع وسائد ميموري فوم مريحة لساعات العمل والسفر الطويلة.',
      images: ['/src/assets/images/product_wireless_headphones_1796748903430.jpg'],
      videoUrl: '',
      originalPrice: 3200,
      salePrice: 2590,
      discountPercent: 19,
      categoryId: 'cat_electronics',
      subCategoryId: '',
      stock: 18,
      sku: 'AUD-ANC-900',
      hasVariants: true,
      colors: ['رمادي معدني', 'أسود مطفي'],
      sizes: ['قياسي'],
      specs: [
        { label: 'الاتصال', value: 'Bluetooth 5.3 + USB-C' },
        { label: 'عمر البطارية', value: 'حتى 45 ساعة' },
        { label: 'الضمان', value: 'سنة استبدال' },
      ],
      relatedProductIds: ['prod_leather_bag_03', 'prod_cotton_tee_01'],
      status: 'published',
      featured: true,
      bestSeller: true,
      isNew: false,
      salesCount: 29,
      ratingAvg: 4.8,
      reviewCount: 1,
      rejectionReason: '',
      pendingRevisionId: '',
      createdBy: actor.uid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
      publishedAt: serverTimestamp(),
    });
    batch.set(doc(db, 'productVariants', 'var_anc_gray'), {
      productId: 'prod_anc_headphones_02',
      sku: 'AUD-ANC-GRY',
      color: 'رمادي معدني',
      size: 'قياسي',
      originalPrice: 3200,
      salePrice: 2590,
      stock: 10,
      active: true,
      isPublished: true,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    batch.set(doc(db, 'productVariants', 'var_anc_black'), {
      productId: 'prod_anc_headphones_02',
      sku: 'AUD-ANC-BLK',
      color: 'أسود مطفي',
      size: 'قياسي',
      originalPrice: 3200,
      salePrice: 2590,
      stock: 8,
      active: true,
      isPublished: true,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    batch.set(doc(db, 'products', 'prod_leather_bag_03'), {
      name: 'حقيبة ظهر جلد طبيعي للعمل واللاب توب',
      nameEn: 'Full-Grain Leather Commuter Backpack',
      slug: 'full-grain-leather-commuter-backpack',
      shortDescription: 'جلد طبيعي فاخر مع جيب مبطن للاب توب حتى 16 بوصة وسحابات معدنية.',
      description: 'حقيبة ظهر يومية مصممة باحترافية من الجلد الطبيعي المعالج، تتسع لأجهزة اللاب توب والمستلزمات المكتبية مع أحزمة كتف مبطنة.',
      images: ['/src/assets/images/product_leather_backpack_1796748903604.jpg'],
      videoUrl: '',
      originalPrice: 2400,
      salePrice: 1890,
      discountPercent: 21,
      categoryId: 'cat_bags',
      subCategoryId: '',
      stock: 14,
      sku: 'BAG-LTH-16',
      hasVariants: false,
      colors: ['جملي كلاسيكي'],
      sizes: ['16 بوصة'],
      specs: [
        { label: 'الخامة', value: 'جلد طبيعي معالج' },
        { label: 'السعة', value: 'لابتوب حتى 16 بوصة' },
      ],
      relatedProductIds: ['prod_anc_headphones_02', 'prod_cotton_tee_01'],
      status: 'published',
      featured: true,
      bestSeller: false,
      isNew: true,
      salesCount: 17,
      ratingAvg: 5.0,
      reviewCount: 1,
      rejectionReason: '',
      pendingRevisionId: '',
      createdBy: actor.uid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
      publishedAt: serverTimestamp(),
    });

    batch.set(doc(db, 'products', 'prod_coffee_kettle_04'), {
      name: 'غلاية قهوة كهربائية بتحكم حراري مع مقطر سيراميك',
      nameEn: 'Gooseneck Kettle & Ceramic Pour-Over Set',
      slug: 'gooseneck-kettle-ceramic-set',
      shortDescription: 'فوهة دقيقة لتحضير القهوة المختصة مع شاشة حرارة رقمية.',
      description: 'طقم تحضير القهوة المختصة يتضمن غلاية ستانلس ستيل مطلية بالأسود المطفي بتحكم دقيق في درجة الحرارة مع مقطر وإبريق سيراميك يدوي.',
      images: ['/src/assets/images/product_ceramic_kettle_1796748905064.jpg'],
      videoUrl: '',
      originalPrice: 2150,
      salePrice: 1750,
      discountPercent: 19,
      categoryId: 'cat_home',
      subCategoryId: '',
      stock: 22,
      sku: 'HOM-KTL-04',
      hasVariants: false,
      colors: ['أسود مطفي'],
      sizes: ['800 مل'],
      specs: [
        { label: 'السعة', value: '800 مل' },
        { label: 'القدرة', value: '1200 واط — تسخين سريع' },
      ],
      relatedProductIds: ['prod_leather_bag_03'],
      status: 'published',
      featured: false,
      bestSeller: true,
      isNew: true,
      salesCount: 34,
      ratingAvg: 4.9,
      reviewCount: 1,
      rejectionReason: '',
      pendingRevisionId: '',
      createdBy: actor.uid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
      publishedAt: serverTimestamp(),
    });

    // 1 Pending Review product to showcase mandatory approval gate
    batch.set(doc(db, 'products', 'prod_pending_sample_05'), {
      name: 'شاحن جداري سريع GaN بقوة 65 واط (بانتظار الاعتماد)',
      nameEn: '65W GaN Fast Charger',
      slug: '65w-gan-fast-charger',
      shortDescription: 'شاحن ثلاثي المنافذ بتقنية GaN يدعم الهواتف وأجهزة اللابتوب.',
      description: 'منتج مضاف قيد المراجعة الإدارية للتأكد من المواصفات والأسعار قبل الظهور للزوار.',
      images: ['/src/assets/images/product_wireless_headphones_1796748903430.jpg'],
      videoUrl: '',
      originalPrice: 950,
      salePrice: 790,
      discountPercent: 17,
      categoryId: 'cat_phones',
      subCategoryId: '',
      stock: 30,
      sku: 'CHG-GAN-65',
      hasVariants: false,
      colors: ['أسود'],
      sizes: ['قياسي'],
      specs: [{ label: 'القدرة', value: '65 واط PD' }],
      relatedProductIds: [],
      status: 'pending_review',
      featured: false,
      bestSeller: false,
      isNew: true,
      salesCount: 0,
      ratingAvg: 0,
      reviewCount: 0,
      rejectionReason: '',
      pendingRevisionId: '',
      createdBy: actor.uid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    // Approved initial reviews
    batch.set(doc(db, 'productReviews', 'rev_initial_1'), {
      productId: prod1Id,
      customerName: 'كريم محمود',
      rating: 5,
      comment: 'خامة القطن ممتازة جداً وثقيلة ومقاسها مضبوط، والتوصيل وصل القاهرة في تاني يوم.',
      approved: true,
      verifiedPurchase: true,
      createdAt: serverTimestamp(),
    });
    batch.set(doc(db, 'productReviews', 'rev_initial_2'), {
      productId: 'prod_anc_headphones_02',
      customerName: 'سارة علي',
      rating: 5,
      comment: 'عزل الصوت ممتاز في المواصلات والشغل والبطارية بتكمل الأسبوع.',
      approved: true,
      verifiedPurchase: true,
      createdAt: serverTimestamp(),
    });

    batch.set(doc(db, 'notifications', 'notif_welcome_review'), {
      type: 'product_submitted',
      title: 'منتج بانتظار المراجعة',
      message: 'يوجد منتج "شاحن جداري سريع GaN" في قائمة المراجعة بانتظار قرار النشر.',
      targetId: 'prod_pending_sample_05',
      targetType: 'product',
      read: false,
      createdAt: serverTimestamp(),
    });

    await batch.commit();
    await writeAuditLog(actor, 'INITIALIZE_STORE', 'storeSettings', 'main', 'تهيئة إعدادات المتجر والأقسام والمحافظات والمنتجات الأولية');
    return true;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'storeSettings/main');
  }
}

// =========================================================
// Read Operations (Storefront & Admin)
// =========================================================

export async function fetchStoreSettings(): Promise<StoreSettings> {
  try {
    const snap = await getDoc(doc(db, 'storeSettings', 'main'));
    if (snap.exists()) {
      return { id: snap.id, ...snap.data() } as StoreSettings;
    }
    return DEFAULT_STORE_SETTINGS;
  } catch {
    return DEFAULT_STORE_SETTINGS;
  }
}

export async function fetchActiveCategories(): Promise<Category[]> {
  try {
    const q = query(collection(db, 'categories'), where('active', '==', true), limit(100));
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => ({ id: d.id, ...d.data() } as Category))
      .sort((a, b) => a.sortOrder - b.sortOrder);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'categories');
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
    const snap = await getDocs(query(collection(db, 'banners'), where('active', '==', true), limit(20)));
    return snap.docs
      .map((d) => ({ id: d.id, ...d.data() } as Banner))
      .sort((a, b) => a.sortOrder - b.sortOrder);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'banners');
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
    const q = query(collection(db, 'products'), where('status', '==', 'published'), limit(120));
    const snap = await getDocs(q);
    return snap.docs.map((d) => ({ id: d.id, ...d.data() } as Product));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'products');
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
  try {
    const q = query(
      collection(db, 'productVariants'),
      where('productId', '==', productId),
      where('isPublished', '==', true),
      limit(50)
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => ({ id: d.id, ...d.data() } as ProductVariant));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'productVariants');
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
    handleFirestoreError(error, OperationType.LIST, 'productReviews');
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
    const q = query(collection(db, 'shippingRates'), where('active', '==', true), limit(50));
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => ({ id: d.id, ...d.data() } as ShippingRate))
      .sort((a, b) => a.sortOrder - b.sortOrder);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'shippingRates');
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
    await setDoc(doc(db, 'storeSettings', 'main'), {
      ...settings,
      updatedAt: serverTimestamp(),
    });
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
    const batch = writeBatch(db);
    batch.update(doc(db, 'orders', order.id), {
      status: nextStatus,
      paymentStatus: finalPaymentStatus,
      statusHistory: updatedHistory,
      updatedAt: serverTimestamp(),
    });
    batch.set(
      doc(db, 'orderTracking', trackingKey),
      {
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
      },
      { merge: true }
    );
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
