import crypto from 'crypto';
import express, { Express } from 'express';
import { getApp, getApps, initializeApp } from 'firebase-admin/app';
import { Auth, getAuth } from 'firebase-admin/auth';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

export interface FirestoreAppletConfig {
  projectId: string;
  firestoreDatabaseId: string;
  apiKey: string;
}

export function loadFirestoreConfig(): FirestoreAppletConfig {
  const currentDir = path.dirname(fileURLToPath(import.meta.url));
  const candidates = [
    path.resolve(process.cwd(), 'firebase-applet-config.json'),
    path.resolve(process.cwd(), '..', 'firebase-applet-config.json'),
    path.resolve(currentDir, '..', 'firebase-applet-config.json'),
    path.resolve(currentDir, '..', '..', 'firebase-applet-config.json'),
  ];
  for (const cfgPath of candidates) {
    try {
      if (!fs.existsSync(cfgPath)) continue;
      const raw = JSON.parse(fs.readFileSync(cfgPath, 'utf8')) as {
        projectId?: string;
        firestoreDatabaseId?: string;
        apiKey?: string;
      };
      return {
        projectId: String(raw?.projectId || '').trim(),
        firestoreDatabaseId: String(raw?.firestoreDatabaseId || '').trim(),
        apiKey: String(raw?.apiKey || '').trim(),
      };
    } catch {
      // try next candidate
    }
  }
  return { projectId: '', firestoreDatabaseId: '', apiKey: '' };
}

function getFirebaseAdminAuth(cfg: FirestoreAppletConfig): Auth | null {
  try {
    const projectId = cfg.projectId;
    if (!projectId || projectId === 'remixed-project-id') return null;
    const adminApp = getApps().length ? getApp() : initializeApp({ projectId });
    return getAuth(adminApp);
  } catch {
    return null;
  }
}

export function normalizePath(raw: string): string {
  const withoutQuery = String(raw || '').split('?')[0].trim();
  const stripped = withoutQuery.replace(/\/+$/, '') || '/';
  return stripped.startsWith('/') ? stripped : `/${stripped}`;
}

function timingSafeCompareDigest(a: string, b: string): boolean {
  const hashA = crypto.createHash('sha256').update(a, 'utf8').digest();
  const hashB = crypto.createHash('sha256').update(b, 'utf8').digest();
  return crypto.timingSafeEqual(hashA, hashB);
}

function timingSafeCompareHex(a: string, b: string): boolean {
  if (!a || !b || a.length !== b.length) return false;
  try {
    return crypto.timingSafeEqual(Buffer.from(a, 'utf8'), Buffer.from(b, 'utf8'));
  } catch {
    return false;
  }
}

const loginAttempts = new Map<string, { count: number; resetAt: number }>();

function checkAdminRateLimit(ip: string): boolean {
  const now = Date.now();
  const entry = loginAttempts.get(ip);
  if (!entry || entry.resetAt <= now) return true;
  return entry.count < 12;
}

function recordAdminFailure(ip: string): void {
  const now = Date.now();
  const entry = loginAttempts.get(ip);
  if (!entry || entry.resetAt <= now) {
    loginAttempts.set(ip, { count: 1, resetAt: now + 15 * 60 * 1000 });
    return;
  }
  entry.count += 1;
}

function clearAdminFailures(ip: string): void {
  loginAttempts.delete(ip);
}

interface GatewayStatus {
  id: 'paymob' | 'kashier' | 'fawry' | 'geidea';
  name: string;
  configured: boolean;
  missingEnv: string[];
}

function getGatewayStatuses(): GatewayStatus[] {
  const paymobMissing = [
    !process.env.PAYMOB_API_KEY ? 'PAYMOB_API_KEY' : '',
    !process.env.PAYMOB_INTEGRATION_ID ? 'PAYMOB_INTEGRATION_ID' : '',
    !process.env.PAYMOB_IFRAME_ID ? 'PAYMOB_IFRAME_ID' : '',
    !process.env.PAYMOB_HMAC_SECRET ? 'PAYMOB_HMAC_SECRET' : '',
  ].filter(Boolean);

  const kashierMissing = [
    !process.env.KASHIER_MERCHANT_ID ? 'KASHIER_MERCHANT_ID' : '',
    !process.env.KASHIER_API_KEY ? 'KASHIER_API_KEY' : '',
    !process.env.KASHIER_SECRET_KEY ? 'KASHIER_SECRET_KEY' : '',
  ].filter(Boolean);

  const fawryMissing = [
    !process.env.FAWRY_MERCHANT_CODE ? 'FAWRY_MERCHANT_CODE' : '',
    !process.env.FAWRY_SECURITY_KEY ? 'FAWRY_SECURITY_KEY' : '',
  ].filter(Boolean);

  return [
    {
      id: 'paymob',
      name: 'Paymob Egypt',
      configured: paymobMissing.length === 0,
      missingEnv: paymobMissing,
    },
    {
      id: 'kashier',
      name: 'Kashier',
      configured: kashierMissing.length === 0,
      missingEnv: kashierMissing,
    },
    {
      id: 'fawry',
      name: 'Fawry Pay',
      configured: fawryMissing.length === 0,
      missingEnv: fawryMissing,
    },
    {
      id: 'geidea',
      name: 'Geidea Egypt',
      configured: Boolean(process.env.GEIDEA_PUBLIC_KEY && process.env.GEIDEA_API_PASSWORD),
      missingEnv: ['GEIDEA_PUBLIC_KEY', 'GEIDEA_API_PASSWORD'].filter((k) => !process.env[k]),
    },
  ];
}

async function verifyPaymobHmac(
  payload: Record<string, unknown>,
  receivedHmac: string,
  secret: string
): Promise<boolean> {
  const obj = (payload.obj as Record<string, unknown>) || payload;
  const order = (obj.order as Record<string, unknown>) || {};
  const sourceData = (obj.source_data as Record<string, unknown>) || {};
  const fields = [
    obj.amount_cents,
    obj.created_at,
    obj.currency,
    obj.error_occured,
    obj.has_parent_transaction,
    obj.id,
    obj.integration_id,
    obj.is_3d_secure,
    obj.is_auth,
    obj.is_capture,
    obj.is_refunded,
    obj.is_standalone_payment,
    obj.is_voided,
    order.id,
    obj.owner,
    obj.pending,
    sourceData.pan,
    sourceData.sub_type,
    sourceData.type,
    obj.success,
  ];
  const concatenated = fields.map((v) => String(v ?? '')).join('');
  const calculated = crypto.createHmac('sha512', secret).update(concatenated).digest('hex');
  return timingSafeCompareHex(calculated.toLowerCase(), receivedHmac.toLowerCase());
}

function decodeFirestoreValue(val: Record<string, unknown> | undefined): unknown {
  if (!val || typeof val !== 'object') return null;
  if ('stringValue' in val) return String(val.stringValue ?? '');
  if ('booleanValue' in val) return Boolean(val.booleanValue);
  if ('integerValue' in val) return Number(val.integerValue);
  if ('doubleValue' in val) return Number(val.doubleValue);
  if ('timestampValue' in val) return String(val.timestampValue ?? '');
  if ('nullValue' in val) return null;
  if ('arrayValue' in val) {
    const arr = (val.arrayValue as { values?: Record<string, unknown>[] } | undefined)?.values || [];
    return arr.map((item) => decodeFirestoreValue(item));
  }
  if ('mapValue' in val) {
    const fields =
      (val.mapValue as { fields?: Record<string, Record<string, unknown>> } | undefined)?.fields || {};
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(fields)) {
      out[k] = decodeFirestoreValue(v);
    }
    return out;
  }
  return null;
}

function decodeFirestoreDoc(docObj: {
  name?: string;
  fields?: Record<string, Record<string, unknown>>;
}): Record<string, unknown> {
  const fullName = String(docObj.name || '');
  const id = fullName.split('/').pop() || '';
  const out: Record<string, unknown> = { id };
  if (docObj.fields) {
    for (const [k, v] of Object.entries(docObj.fields)) {
      out[k] = decodeFirestoreValue(v);
    }
  }
  return out;
}

async function firestoreRestGetDoc(
  cfg: FirestoreAppletConfig,
  collectionPath: string,
  docId: string,
  bearerToken?: string
): Promise<Record<string, unknown> | null> {
  if (!cfg.projectId || !cfg.firestoreDatabaseId || cfg.projectId === 'remixed-project-id') return null;
  const keyParam = cfg.apiKey ? `?key=${encodeURIComponent(cfg.apiKey)}` : '';
  const url = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(cfg.projectId)}/databases/${encodeURIComponent(cfg.firestoreDatabaseId)}/documents/${collectionPath}/${encodeURIComponent(docId)}${keyParam}`;
  const headers: Record<string, string> = {};
  if (bearerToken) {
    headers.Authorization = `Bearer ${bearerToken}`;
  }
  const resp = await fetch(url, { method: 'GET', headers });
  if (!resp.ok) return null;
  const json = (await resp.json()) as {
    name?: string;
    fields?: Record<string, Record<string, unknown>>;
  };
  if (!json?.fields) return null;
  return decodeFirestoreDoc(json);
}

async function firestoreRestRunQuery(
  cfg: FirestoreAppletConfig,
  structuredQuery: Record<string, unknown>
): Promise<Record<string, unknown>[]> {
  if (!cfg.projectId || !cfg.firestoreDatabaseId || cfg.projectId === 'remixed-project-id') return [];
  const keyParam = cfg.apiKey ? `?key=${encodeURIComponent(cfg.apiKey)}` : '';
  const url = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(cfg.projectId)}/databases/${encodeURIComponent(cfg.firestoreDatabaseId)}/documents:runQuery${keyParam}`;
  const resp = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ structuredQuery }),
  });
  if (!resp.ok) return [];
  const rows = (await resp.json()) as Array<{
    document?: { name?: string; fields?: Record<string, Record<string, unknown>> };
  }>;
  if (!Array.isArray(rows)) return [];
  return rows.filter((r) => Boolean(r.document?.fields)).map((r) => decodeFirestoreDoc(r.document!));
}

const LEGACY_NON_APPAREL_CAT_IDS = new Set([
  'cat_apparel',
  'cat_electronics',
  'cat_phones',
  'cat_bags',
  'cat_home',
  'cat_care',
]);

const LEGACY_NON_APPAREL_PROD_IDS = new Set([
  'prod_anc_headphones_02',
  'prod_leather_bag_03',
  'prod_coffee_kettle_04',
  'prod_pending_sample_05',
]);

const APPAREL_CATEGORIES_PUBLIC: Record<string, unknown>[] = [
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

const APPAREL_PRODUCTS_PUBLIC: Record<string, unknown>[] = [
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
  },
];

const APPAREL_VARIANTS_PUBLIC: Record<string, Record<string, unknown>[]> = {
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

const OWNER_PERMISSION_KEYS = [
  'products.create',
  'products.edit',
  'products.approve',
  'products.delete',
  'categories.manage',
  'inventory.manage',
  'orders.manage',
  'payments.view',
  'payments.manage',
  'customers.view',
  'customers.manage',
  'shipping.manage',
  'coupons.manage',
  'settings.manage',
  'support.manage',
  'audit.view',
];

async function firestoreRestBootstrapOwnerAdmin(
  cfg: FirestoreAppletConfig,
  decoded: { uid: string; email?: string; name?: string },
  idToken: string
): Promise<boolean> {
  if (!cfg.projectId || !cfg.firestoreDatabaseId || cfg.projectId === 'remixed-project-id') {
    return false;
  }
  const keyParam = cfg.apiKey ? `?key=${encodeURIComponent(cfg.apiKey)}` : '';
  const url = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(cfg.projectId)}/databases/${encodeURIComponent(cfg.firestoreDatabaseId)}/documents:commit${keyParam}`;
  const docName = `projects/${cfg.projectId}/databases/${cfg.firestoreDatabaseId}/documents/admins/${decoded.uid}`;

  const resp = await fetch(url, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${idToken}`,
    },
    body: JSON.stringify({
      writes: [
        {
          update: {
            name: docName,
            fields: {
              uid: { stringValue: decoded.uid },
              email: { stringValue: String(decoded.email || '').slice(0, 150) },
              displayName: {
                stringValue: String(decoded.name || decoded.email || 'المدير الرئيسي').slice(0, 100),
              },
              role: { stringValue: 'owner_admin' },
              permissions: {
                arrayValue: {
                  values: OWNER_PERMISSION_KEYS.map((k) => ({ stringValue: k })),
                },
              },
              active: { booleanValue: true },
            },
          },
          currentDocument: { exists: false },
          updateTransforms: [
            { fieldPath: 'createdAt', setToServerValue: 'REQUEST_TIME' },
            { fieldPath: 'updatedAt', setToServerValue: 'REQUEST_TIME' },
          ],
        },
      ],
    }),
  });

  if (!resp.ok) {
    const errText = await resp.text().catch(() => '');
    console.warn('firestoreRestBootstrapOwnerAdmin failed:', resp.status, errText.slice(0, 300));
    return false;
  }
  return true;
}

interface VerifiedAdminResult {
  authorized: boolean;
  status: number;
  uid?: string;
  email?: string;
  role?: string;
  isAdminClaim?: boolean;
  code?: string;
  error?: string;
}

async function verifyAdminBearerToken(
  authHeader: string,
  firestoreCfg: FirestoreAppletConfig
): Promise<VerifiedAdminResult> {
  if (!authHeader.startsWith('Bearer ')) {
    return { authorized: false, status: 401, error: 'رمز التحقق غير موجود.' };
  }

  const idToken = authHeader.slice(7).trim();
  const adminAuth = getFirebaseAdminAuth(firestoreCfg);
  if (!adminAuth) {
    return {
      authorized: false,
      status: 503,
      error: 'خدمة التحقق من Firebase غير مهيأة على الخادم.',
    };
  }

  try {
    const decoded = await adminAuth.verifyIdToken(idToken);
    const decodedEmail = String(decoded.email || '').trim().toLowerCase();
    const envOwnerEmail = String(process.env.ADMIN_EMAIL || '').trim().toLowerCase();

    // 1. Firebase Custom Claims (primary authoritative check)
    const isAdminClaim = decoded.admin === true || decoded.role === 'owner_admin';
    const isStaffClaim = decoded.staff === true;

    // 2. Server-only environment ADMIN_EMAIL override (if configured in env / Vercel)
    const isEnvOwner = Boolean(
      envOwnerEmail && decoded.email_verified && decodedEmail === envOwnerEmail
    );

    if (isAdminClaim || isEnvOwner) {
      return {
        authorized: true,
        status: 200,
        uid: decoded.uid,
        email: decoded.email || '',
        role: 'owner_admin',
        isAdminClaim: true,
      };
    }

    if (isStaffClaim) {
      return {
        authorized: true,
        status: 200,
        uid: decoded.uid,
        email: decoded.email || '',
        role: String(decoded.role || 'product_manager'),
        isAdminClaim: true,
      };
    }

    // 3. Trusted Firestore /admins/{uid} doc check using the caller's own verified ID Token
    // (Protected by firestore.rules: regular users can never write or self-escalate /admins/{uid})
    const adminDoc = await firestoreRestGetDoc(
      firestoreCfg,
      'admins',
      decoded.uid,
      idToken
    ).catch(() => null);

    if (
      adminDoc &&
      adminDoc.active === true &&
      typeof adminDoc.role === 'string' &&
      [
        'owner_admin',
        'product_manager',
        'order_manager',
        'inventory_manager',
        'support_agent',
      ].includes(adminDoc.role)
    ) {
      return {
        authorized: true,
        status: 200,
        uid: decoded.uid,
        email: decoded.email || '',
        role: adminDoc.role,
        isAdminClaim: adminDoc.role === 'owner_admin',
      };
    }

    // 4. First-time owner bootstrap governed by Firestore Security Rules (isOwnerEmail / isOwnerAdmin)
    if (!adminDoc && decoded.email_verified) {
      const bootstrapped = await firestoreRestBootstrapOwnerAdmin(
        firestoreCfg,
        {
          uid: decoded.uid,
          email: decoded.email,
          name: typeof decoded.name === 'string' ? decoded.name : undefined,
        },
        idToken
      ).catch(() => false);

      if (bootstrapped) {
        return {
          authorized: true,
          status: 200,
          uid: decoded.uid,
          email: decoded.email || '',
          role: 'owner_admin',
          isAdminClaim: true,
        };
      }
    }

    return {
      authorized: false,
      status: 403,
      code: 'UNAUTHORIZED_ADMIN',
      error: 'هذا الحساب لا يملك صلاحية الدخول إلى لوحة الإدارة.',
    };
  } catch (err) {
    console.warn('verifyIdToken failed:', err instanceof Error ? err.message : String(err));
    return {
      authorized: false,
      status: 401,
      error: 'جلسة المصادقة غير صالحة أو منتهية الصلاحية.',
    };
  }
}

export function mountApiRoutes(app: Express, firestoreCfg: FirestoreAppletConfig): void {
  const isAuthorizedAdminPath = (candidatePath: string): boolean => {
    const normalized = normalizePath(candidatePath);
    const configuredPath = process.env.ADMIN_DASHBOARD_PATH
      ? normalizePath(process.env.ADMIN_DASHBOARD_PATH)
      : '';
    return (
      timingSafeCompareDigest(normalized, '/admin') ||
      timingSafeCompareDigest(normalized, '/admin/login') ||
      (Boolean(configuredPath) && timingSafeCompareDigest(normalized, configuredPath))
    );
  };

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, timestamp: new Date().toISOString() });
  });

  // Public Storefront Read Bundle
  app.get('/api/storefront/public', async (_req, res) => {
    try {
      const [settingsDoc, categories, banners, products, shippingRates, reviews] = await Promise.all([
        firestoreRestGetDoc(firestoreCfg, 'storeSettings', 'main').catch(() => null),
        firestoreRestRunQuery(firestoreCfg, {
          from: [{ collectionId: 'categories' }],
          where: {
            fieldFilter: { field: { fieldPath: 'active' }, op: 'EQUAL', value: { booleanValue: true } },
          },
          limit: 100,
        }).catch(() => []),
        firestoreRestRunQuery(firestoreCfg, {
          from: [{ collectionId: 'banners' }],
          where: {
            fieldFilter: { field: { fieldPath: 'active' }, op: 'EQUAL', value: { booleanValue: true } },
          },
          limit: 20,
        }).catch(() => []),
        firestoreRestRunQuery(firestoreCfg, {
          from: [{ collectionId: 'products' }],
          where: {
            fieldFilter: { field: { fieldPath: 'status' }, op: 'EQUAL', value: { stringValue: 'published' } },
          },
          limit: 120,
        }).catch(() => []),
        firestoreRestRunQuery(firestoreCfg, {
          from: [{ collectionId: 'shippingRates' }],
          where: {
            fieldFilter: { field: { fieldPath: 'active' }, op: 'EQUAL', value: { booleanValue: true } },
          },
          limit: 60,
        }).catch(() => []),
        firestoreRestRunQuery(firestoreCfg, {
          from: [{ collectionId: 'productReviews' }],
          where: {
            fieldFilter: { field: { fieldPath: 'approved' }, op: 'EQUAL', value: { booleanValue: true } },
          },
          limit: 20,
        }).catch(() => []),
      ]);

      const hasLegacyCats = categories.some((c) => LEGACY_NON_APPAREL_CAT_IDS.has(String(c.id || '')));

      let finalCategories = categories;
      let finalBanners = banners;
      let finalProducts = products;
      let finalReviews = reviews;
      const finalSettings = settingsDoc ? { ...settingsDoc } : null;

      if (hasLegacyCats) {
        if (
          finalSettings &&
          (!finalSettings.tagline ||
            finalSettings.tagline === 'وجهتك المتكاملة للتسوق الإلكتروني في مصر' ||
            finalSettings.tagline === 'وجهتك المتكاملة للمنتجات العصرية في مصر')
        ) {
          finalSettings.tagline = 'وجهتك المتكاملة للملابس العصرية في مصر';
        }
        const customCategories = categories.filter(
          (c) => !LEGACY_NON_APPAREL_CAT_IDS.has(String(c.id || ''))
        );
        const catMap = new Map<string, Record<string, unknown>>();
        for (const seed of APPAREL_CATEGORIES_PUBLIC) {
          catMap.set(String(seed.id), seed);
        }
        for (const c of customCategories) {
          catMap.set(String(c.id), c);
        }
        finalCategories = Array.from(catMap.values());

        finalBanners = banners.map((b) =>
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

        const customProducts = products
          .filter((p) => !LEGACY_NON_APPAREL_PROD_IDS.has(String(p.id || '')))
          .map((p) =>
            p.id === 'prod_cotton_tee_01'
              ? {
                  ...p,
                  categoryId: 'cat_tshirts',
                  relatedProductIds: ['prod_hoodie_fleece_02', 'prod_cargo_pants_04'],
                }
              : p
          );
        const prodMap = new Map<string, Record<string, unknown>>();
        for (const ap of APPAREL_PRODUCTS_PUBLIC) {
          prodMap.set(String(ap.id), ap);
        }
        for (const p of customProducts) {
          prodMap.set(String(p.id), p);
        }
        finalProducts = Array.from(prodMap.values());

        finalReviews = reviews.map((r) =>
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

      const filteredCategories = finalCategories.filter(
        (c) => String(c.id || '') !== 'cat_sportswear' && String(c.name || '').trim() !== 'ملابس رياضية وكاجوال'
      );
      if (
        filteredCategories.length !== finalCategories.length &&
        !filteredCategories.some((c) => String(c.id || '') === 'cat_handmade_bags')
      ) {
        const handmadeCat = APPAREL_CATEGORIES_PUBLIC.find((c) => c.id === 'cat_handmade_bags');
        if (handmadeCat) {
          filteredCategories.push(handmadeCat);
        }
      }
      finalCategories = filteredCategories;

      res.json({
        ok: true,
        settings: finalSettings,
        categories: finalCategories.sort((a, b) => Number(a.sortOrder || 0) - Number(b.sortOrder || 0)),
        banners: finalBanners.sort((a, b) => Number(a.sortOrder || 0) - Number(b.sortOrder || 0)),
        products: finalProducts,
        shippingRates: shippingRates.sort((a, b) => Number(a.sortOrder || 0) - Number(b.sortOrder || 0)),
        reviews: finalReviews,
      });
    } catch {
      res.status(502).json({ ok: false, error: 'Unable to load storefront catalog.' });
    }
  });

  app.get('/api/storefront/variants/:productId', async (req, res) => {
    const productId = String(req.params.productId || '').trim();
    if (!productId || !/^[a-zA-Z0-9_-]{1,128}$/.test(productId)) {
      res.status(400).json({ ok: false, variants: [] });
      return;
    }
    try {
      const variants = await firestoreRestRunQuery(firestoreCfg, {
        from: [{ collectionId: 'productVariants' }],
        where: {
          compositeFilter: {
            op: 'AND',
            filters: [
              { fieldFilter: { field: { fieldPath: 'productId' }, op: 'EQUAL', value: { stringValue: productId } } },
              { fieldFilter: { field: { fieldPath: 'isPublished' }, op: 'EQUAL', value: { booleanValue: true } } },
            ],
          },
        },
        limit: 50,
      });
      const finalVariants = variants.length > 0 ? variants : APPAREL_VARIANTS_PUBLIC[productId] || [];
      res.json({ ok: true, variants: finalVariants });
    } catch {
      res.status(502).json({ ok: false, variants: [] });
    }
  });

  app.get('/api/admin/route-access', (req, res) => {
    const requestedPath = normalizePath(String(req.query.path || '/'));
    res.json({ authorizedPath: isAuthorizedAdminPath(requestedPath) });
  });

  app.post('/api/admin/verify-credentials', (req, res) => {
    const ip = req.ip || req.socket?.remoteAddress || 'unknown';
    if (!checkAdminRateLimit(ip)) {
      res.status(429).json({
        ok: false,
        error: 'تم تجاوز الحد الأقصى لمحاولات تسجيل الدخول. يرجى الانتظار 15 دقيقة.',
      });
      return;
    }

    const { email, password, path: clientPath } = req.body ?? {};
    if (typeof clientPath !== 'string' || !isAuthorizedAdminPath(clientPath)) {
      res.status(403).json({ ok: false, error: 'مسار الدخول غير مصرح به.' });
      return;
    }

    if (
      typeof email !== 'string' ||
      typeof password !== 'string' ||
      !email.trim() ||
      !password ||
      email.length > 150 ||
      password.length > 200
    ) {
      res.status(400).json({ ok: false, error: 'يرجى إدخال البريد الإلكتروني وكلمة المرور بشكل صحيح.' });
      return;
    }

    const envEmail = (process.env.ADMIN_EMAIL || '').trim();
    const envPassword = process.env.ADMIN_PASSWORD || '';

    if (envEmail && !timingSafeCompareDigest(email.trim().toLowerCase(), envEmail.toLowerCase())) {
      recordAdminFailure(ip);
      res.status(401).json({ ok: false, error: 'بيانات الدخول غير صحيحة أو غير مصرح لها.' });
      return;
    }

    if (envPassword && !timingSafeCompareDigest(password, envPassword)) {
      recordAdminFailure(ip);
      res.status(401).json({ ok: false, error: 'بيانات الدخول غير صحيحة أو غير مصرح لها.' });
      return;
    }

    clearAdminFailures(ip);
    res.json({
      ok: true,
      envConfigured: Boolean(envEmail && envPassword),
    });
  });

  app.post('/api/admin/verify-session', async (req, res) => {
    const { path: clientPath } = req.body ?? {};
    if (typeof clientPath !== 'string' || !isAuthorizedAdminPath(clientPath)) {
      res.status(403).json({ authorized: false, error: 'مسار غير مصرح به.' });
      return;
    }

    const result = await verifyAdminBearerToken(req.headers.authorization || '', firestoreCfg);
    if (!result.authorized) {
      res.status(result.status).json({
        authorized: false,
        code: result.code,
        error: result.error,
      });
      return;
    }

    res.json({
      authorized: true,
      uid: result.uid,
      email: result.email || '',
      role: result.role || 'owner_admin',
      isAdminClaim: Boolean(result.isAdminClaim),
    });
  });

  app.get('/api/payments/config', (_req, res) => {
    const gateways = getGatewayStatuses();
    res.json({
      currency: 'EGP',
      anyConfigured: gateways.some((g) => g.configured),
      gateways,
    });
  });

  app.post('/api/payments/initiate', async (req, res) => {
    const { orderId, orderNumber, amountEgp, gateway, customerName, phone } = req.body ?? {};

    if (
      typeof orderId !== 'string' ||
      typeof orderNumber !== 'string' ||
      typeof amountEgp !== 'number' ||
      !Number.isFinite(amountEgp) ||
      amountEgp <= 0 ||
      typeof gateway !== 'string'
    ) {
      res.status(400).json({ error: 'بيانات عملية الدفع غير صالحة.' });
      return;
    }

    const statuses = getGatewayStatuses();
    const target = statuses.find((g) => g.id === gateway);
    if (!target || !target.configured) {
      res.status(503).json({
        code: 'GATEWAY_NOT_CONFIGURED',
        error:
          'بوابة الدفع الإلكتروني غير مفعّلة بعد: يجب ربط مفاتيح API التجارية الحقيقية على الخادم والتحقق من Webhook قبل قبول أي مدفوعات إلكترونية.',
        missingEnv: target?.missingEnv ?? [],
      });
      return;
    }

    try {
      if (gateway === 'paymob') {
        const authRes = await fetch('https://accept.paymob.com/api/auth/tokens', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ api_key: process.env.PAYMOB_API_KEY }),
        });
        if (!authRes.ok) throw new Error('تعذر المصادقة مع بوابة Paymob.');
        const authData = (await authRes.json()) as { token: string };
        const amountCents = Math.round(amountEgp * 100);

        const orderRes = await fetch('https://accept.paymob.com/api/ecommerce/orders', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            auth_token: authData.token,
            delivery_needed: 'false',
            amount_cents: amountCents,
            currency: 'EGP',
            merchant_order_id: orderNumber,
            items: [],
          }),
        });
        if (!orderRes.ok) throw new Error('تعذر إنشاء طلب الدفع لدى Paymob.');
        const paymobOrder = (await orderRes.json()) as { id: number };

        const nameParts = String(customerName || 'Customer').trim().split(/\s+/);
        const keyRes = await fetch('https://accept.paymob.com/api/acceptance/payment_keys', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            auth_token: authData.token,
            amount_cents: amountCents,
            expiration: 3600,
            order_id: paymobOrder.id,
            currency: 'EGP',
            integration_id: Number(process.env.PAYMOB_INTEGRATION_ID),
            billing_data: {
              first_name: nameParts[0] || 'Customer',
              last_name: nameParts.slice(1).join(' ') || 'Guest',
              phone_number: String(phone || '+201000000000'),
              email: 'customer@store.local',
              apartment: 'NA',
              floor: 'NA',
              street: 'NA',
              building: 'NA',
              shipping_method: 'NA',
              postal_code: 'NA',
              city: 'Cairo',
              country: 'EG',
              state: 'Cairo',
            },
          }),
        });
        if (!keyRes.ok) throw new Error('تعذر إصدار مفتاح الدفع من Paymob.');
        const keyData = (await keyRes.json()) as { token: string };
        const iframeUrl = `https://accept.paymob.com/api/acceptance/iframes/${process.env.PAYMOB_IFRAME_ID}?payment_token=${encodeURIComponent(keyData.token)}`;

        res.json({
          gateway: 'paymob',
          gatewayOrderId: String(paymobOrder.id),
          redirectUrl: iframeUrl,
        });
        return;
      }

      if (gateway === 'kashier') {
        const merchantId = process.env.KASHIER_MERCHANT_ID!;
        const apiKey = process.env.KASHIER_API_KEY!;
        const amountStr = amountEgp.toFixed(2);
        const hashPath = `/?payment=${merchantId}.${orderNumber}.${amountStr}.EGP`;
        const hash = crypto.createHmac('sha256', apiKey).update(hashPath).digest('hex');
        const appUrl = process.env.APP_URL || '';
        const redirectUrl = `https://checkout.kashier.io/?merchantId=${encodeURIComponent(merchantId)}&orderId=${encodeURIComponent(orderNumber)}&amount=${encodeURIComponent(amountStr)}&currency=EGP&hash=${hash}&mode=live&merchantRedirect=${encodeURIComponent(`${appUrl}/payment-return`)}`;

        res.json({
          gateway: 'kashier',
          gatewayOrderId: orderNumber,
          redirectUrl,
        });
        return;
      }

      res.status(503).json({
        code: 'GATEWAY_ADAPTER_PENDING',
        error: `تم التحقق من مفاتيح ${target.name}، يرجى إتمام ربط Webhook الإنتاج في الخادم.`,
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'خطأ في الاتصال ببوابة الدفع';
      res.status(502).json({ error: msg });
    }
  });

  app.post('/api/payments/webhook', async (req, res) => {
    const gateway = String(req.query.gateway || req.headers['x-payment-gateway'] || 'paymob');

    if (gateway === 'paymob') {
      const secret = process.env.PAYMOB_HMAC_SECRET;
      const receivedHmac = String(req.query.hmac || req.headers['x-paymob-hmac'] || '');
      if (!secret || !receivedHmac) {
        res.status(401).json({ verified: false, error: 'Missing HMAC secret or signature.' });
        return;
      }
      const valid = await verifyPaymobHmac(req.body ?? {}, receivedHmac, secret);
      if (!valid) {
        res.status(401).json({ verified: false, error: 'Invalid HMAC signature.' });
        return;
      }
      const obj = (req.body?.obj as Record<string, unknown>) || req.body || {};
      res.json({
        verified: true,
        gateway: 'paymob',
        success: obj.success === true,
        transactionId: String(obj.id || ''),
      });
      return;
    }

    if (gateway === 'kashier') {
      const secret = process.env.KASHIER_SECRET_KEY;
      const sig = String(req.headers['x-kashier-signature'] || req.body?.signature || '');
      if (!secret || !sig) {
        res.status(401).json({ verified: false, error: 'Missing Kashier signature.' });
        return;
      }
      const dataStr = JSON.stringify(req.body?.data || {});
      const calculated = crypto.createHmac('sha256', secret).update(dataStr).digest('hex');
      if (!timingSafeCompareHex(calculated, sig)) {
        res.status(401).json({ verified: false, error: 'Invalid Kashier signature.' });
        return;
      }
      res.json({
        verified: true,
        gateway: 'kashier',
        success: req.body?.data?.status === 'SUCCESS',
      });
      return;
    }

    res.status(400).json({ verified: false, error: 'Unsupported gateway webhook.' });
  });

  app.post('/api/payments/refund', async (req, res) => {
    const authResult = await verifyAdminBearerToken(req.headers.authorization || '', firestoreCfg);
    if (!authResult.authorized) {
      res.status(authResult.status).json({ error: authResult.error || 'هذا الإجراء متاح فقط للمدير المصرح له.' });
      return;
    }

    const { gateway, transactionId, amountEgp } = req.body ?? {};
    if (!gateway || !transactionId || typeof amountEgp !== 'number' || amountEgp <= 0) {
      res.status(400).json({ error: 'بيانات الاسترداد غير مكتملة.' });
      return;
    }
    const statuses = getGatewayStatuses();
    const target = statuses.find((g) => g.id === gateway);
    if (!target || !target.configured) {
      res.status(503).json({
        error: 'لا يمكن تنفيذ استرداد إلكتروني آلي قبل ربط مفاتيح بوابة الدفع التجارية على الخادم.',
      });
      return;
    }
    if (gateway === 'paymob') {
      try {
        const authRes = await fetch('https://accept.paymob.com/api/auth/tokens', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ api_key: process.env.PAYMOB_API_KEY }),
        });
        const authData = (await authRes.json()) as { token: string };
        const refundRes = await fetch('https://accept.paymob.com/api/acceptance/void_refund/refund', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            auth_token: authData.token,
            transaction_id: transactionId,
            amount_cents: Math.round(amountEgp * 100),
          }),
        });
        const refundData = await refundRes.json();
        if (!refundRes.ok) {
          res.status(502).json({ error: 'رفضت بوابة Paymob عملية الاسترداد.', details: refundData });
          return;
        }
        res.json({ ok: true, refund: refundData });
        return;
      } catch (err) {
        res.status(502).json({ error: err instanceof Error ? err.message : 'خطأ أثناء الاسترداد' });
        return;
      }
    }
    res.status(501).json({ error: 'الاسترداد المباشر لهذه البوابة يتطلب استكمال الربط التجاري.' });
  });
}
