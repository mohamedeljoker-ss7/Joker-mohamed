import React, { useEffect, useState } from 'react';
import {
  AlertCircle,
  Bell,
  Eye,
  EyeOff,
  FolderTree,
  LayoutDashboard,
  Lock,
  LogOut,
  Mail,
  Menu,
  Package,
  Settings,
  Shield,
  ShoppingCart,
  Store,
  Tag,
  Truck,
  Users,
  Wallet,
  X,
} from 'lucide-react';
import { useStore } from '../../context/StoreContext';
import {
  fetchAllBannersAdmin,
  fetchAllCategoriesAdmin,
  fetchAllCouponsAdmin,
  fetchAllOrdersAdmin,
  fetchAllPaymentsAdmin,
  fetchAllProductsAdmin,
  fetchAllRefundsAdmin,
  fetchAllReviewsAdmin,
  fetchAllShippingRatesAdmin,
  fetchAdminsList,
  fetchAuditLogsAdmin,
  fetchNotificationsAdmin,
  fetchProductRevisionsAdmin,
  markNotificationReadAdmin,
  migrateStoreToApparelOnly,
} from '../../services/storeService';
import {
  AdminMember,
  AuditLog,
  Banner,
  Category,
  Coupon,
  NotificationItem,
  Order,
  PaymentRecord,
  Product,
  ProductRevision,
  ProductReview,
  RefundRecord,
  ROLE_LABELS,
  ShippingRate,
} from '../../types/store';
import { AdminCategories } from './AdminCategories';
import { AdminCoupons } from './AdminCoupons';
import { AdminCustomers } from './AdminCustomers';
import { AdminOrders } from './AdminOrders';
import { AdminOverview } from './AdminOverview';
import { AdminPayments } from './AdminPayments';
import { AdminProducts } from './AdminProducts';
import { AdminSettings } from './AdminSettings';
import { AdminShipping } from './AdminShipping';
import { AdminTeamSecurity } from './AdminTeamSecurity';

export type AdminTab =
  | 'overview'
  | 'products'
  | 'categories'
  | 'orders'
  | 'payments'
  | 'customers'
  | 'shipping'
  | 'coupons'
  | 'team'
  | 'settings';

export interface AdminDataBundle {
  products: Product[];
  revisions: ProductRevision[];
  reviews: ProductReview[];
  categories: Category[];
  orders: Order[];
  payments: PaymentRecord[];
  refunds: RefundRecord[];
  shippingRates: ShippingRate[];
  coupons: Coupon[];
  banners: Banner[];
  notifications: NotificationItem[];
  auditLogs: AuditLog[];
  admins: AdminMember[];
}

export function AdminLayout({ secretPath }: { secretPath: string }) {
  const {
    user,
    authReady,
    isStaff,
    isOwnerAdmin,
    hasAdminClaim,
    serverVerified,
    adminMember,
    hasPermission,
    signInAdminGoogle,
    signInAdmin,
    resendVerificationEmail,
    verifyCurrentAdminSession,
    signingIn,
    authError,
    clearAuthError,
    logout,
    navigate,
    settings,
    runInitialSeed,
    refreshStorefront,
  } = useStore();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [verifyingSession, setVerifyingSession] = useState(false);

  const [activeTab, setActiveTab] = useState<AdminTab>('overview');
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [data, setData] = useState<AdminDataBundle>({
    products: [],
    revisions: [],
    reviews: [],
    categories: [],
    orders: [],
    payments: [],
    refunds: [],
    shippingRates: [],
    coupons: [],
    banners: [],
    notifications: [],
    auditLogs: [],
    admins: [],
  });

  useEffect(() => {
    if (!authReady || !user || serverVerified || signingIn) return;
    let active = true;
    setVerifyingSession(true);
    verifyCurrentAdminSession(secretPath).finally(() => {
      if (active) setVerifyingSession(false);
    });
    return () => {
      active = false;
    };
  }, [authReady, user, serverVerified, signingIn, secretPath, verifyCurrentAdminSession]);

  const loadAdminData = async () => {
    if (!isStaff || !hasAdminClaim || !serverVerified) return;
    setLoading(true);
    try {
      const [
        products,
        revisions,
        reviews,
        categories,
        orders,
        payments,
        refunds,
        shippingRates,
        coupons,
        banners,
        notifications,
        auditLogs,
        admins,
      ] = await Promise.all([
        fetchAllProductsAdmin().catch(() => []),
        fetchProductRevisionsAdmin().catch(() => []),
        fetchAllReviewsAdmin().catch(() => []),
        fetchAllCategoriesAdmin().catch(() => []),
        fetchAllOrdersAdmin().catch(() => []),
        fetchAllPaymentsAdmin().catch(() => []),
        fetchAllRefundsAdmin().catch(() => []),
        fetchAllShippingRatesAdmin().catch(() => []),
        fetchAllCouponsAdmin().catch(() => []),
        fetchAllBannersAdmin().catch(() => []),
        fetchNotificationsAdmin().catch(() => []),
        isOwnerAdmin || hasPermission('audit.view') ? fetchAuditLogsAdmin().catch(() => []) : Promise.resolve([]),
        fetchAdminsList().catch(() => []),
      ]);
      const hasSportswear = categories.some((c) => {
        const name = c.name.trim();
        return (
          c.id === 'cat_sportswear' ||
          name === 'ملابس رياضية وكاجوال' ||
          name === 'ملابس رياضيه كاجول'
        );
      });
      let finalCategories = categories;
      if (hasSportswear && isOwnerAdmin && user) {
        const migrated = await migrateStoreToApparelOnly({
          uid: user.uid,
          email: user.email || '',
          displayName: user.displayName || adminMember?.displayName || 'مدير النظام',
        }).catch(() => false);
        if (migrated) {
          finalCategories = await fetchAllCategoriesAdmin().catch(() => categories);
        }
      }

      setData({
        products,
        revisions,
        reviews,
        categories: finalCategories,
        orders,
        payments,
        refunds,
        shippingRates,
        coupons,
        banners,
        notifications,
        auditLogs,
        admins,
      });
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (authReady && user && serverVerified && hasAdminClaim && isStaff) {
      loadAdminData();
    }
  }, [authReady, user, serverVerified, hasAdminClaim, isStaff]);

  const reloadAll = async () => {
    await Promise.all([loadAdminData(), refreshStorefront()]);
  };

  const handleLoginSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const ok = await signInAdmin(email, password, secretPath);
    if (ok) {
      setPassword('');
    }
  };

  if (!authReady || (user && verifyingSession)) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center gap-3 bg-stone-100" dir="rtl">
        <div className="w-7 h-7 border-2 border-stone-300 border-t-stone-900 rounded-full animate-spin" />
        <p className="text-sm text-stone-600">جاري التحقق من صلاحيات المدير...</p>
      </div>
    );
  }

  if (!user) {
    return (
      <div className="min-h-screen flex items-start sm:items-center justify-center bg-stone-950 p-4 sm:p-6 overflow-y-auto" dir="rtl">
        <div className="max-w-md w-full my-auto bg-white border border-stone-200 rounded-2xl p-6 sm:p-8 shadow-2xl space-y-6">
          <div className="text-center space-y-3">
            <div className="w-12 h-12 rounded-xl bg-stone-900 text-white flex items-center justify-center mx-auto">
              <Shield className="w-6 h-6" />
            </div>
            <div>
              <h1 className="text-xl font-bold text-stone-900 font-display">
                تسجيل دخول المدير
              </h1>
              <p className="text-xs text-stone-500 mt-1 leading-relaxed">
                سجّل دخولك بحساب Google مباشرة لإدارة المتجر
              </p>
            </div>
          </div>

          {authError && (
            <div className="bg-red-50 border border-red-200 rounded-xl p-3.5 text-right space-y-2">
              <div className="flex items-start gap-2.5">
                <AlertCircle className="w-4 h-4 text-red-700 shrink-0 mt-0.5" />
                <p className="text-xs text-red-900 leading-relaxed flex-1">{authError}</p>
                <button
                  type="button"
                  onClick={clearAuthError}
                  className="text-red-600 hover:text-red-900 p-0.5"
                  aria-label="إغلاق التنبيه"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
              {authError.includes('غير مفعّل') && (
                <a
                  href="https://console.firebase.google.com/project/joker-store-a9ff9/authentication/providers"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-block text-xs font-bold text-red-900 underline underline-offset-4 mr-6"
                >
                  افتح إعدادات تفعيل البريد في Firebase Console
                </a>
              )}
            </div>
          )}

          <button
            type="button"
            disabled={signingIn}
            onClick={() => void signInAdminGoogle(secretPath)}
            className="w-full py-3 px-4 bg-white border border-stone-300 text-stone-900 text-sm font-semibold rounded-xl hover:bg-stone-50 disabled:opacity-60 transition-colors flex items-center justify-center gap-2.5"
          >
            <svg className="w-4 h-4" viewBox="0 0 24 24" aria-hidden="true">
              <path fill="#4285F4" d="M23.745 12.27c0-.79-.07-1.54-.19-2.27h-11.3v4.51h6.47c-.29 1.48-1.14 2.73-2.4 3.58v3h3.86c2.26-2.09 3.56-5.17 3.56-8.82z" />
              <path fill="#34A853" d="M12.255 24c3.24 0 5.95-1.08 7.93-2.91l-3.86-3c-1.08.72-2.45 1.16-4.07 1.16-3.13 0-5.78-2.11-6.73-4.96h-3.98v3.09C3.515 21.3 7.565 24 12.255 24z" />
              <path fill="#FBBC05" d="M5.525 14.29c-.25-.72-.38-1.49-.38-2.29s.14-1.57.38-2.29V6.62h-3.98a11.86 11.86 0 0 0 0 10.76l3.98-3.09z" />
              <path fill="#EA4335" d="M12.255 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C18.205 1.19 15.495 0 12.255 0c-4.69 0-8.74 2.7-10.71 6.62l3.98 3.09c.95-2.85 3.6-4.96 6.73-4.96z" />
            </svg>
            <span>{signingIn ? 'جاري التحقق والدخول...' : 'دخول المدير بحساب Google'}</span>
          </button>

          <div className="flex items-center gap-3 text-xs text-stone-400">
            <span className="flex-1 h-px bg-stone-200" />
            <span>أو بالبريد وكلمة المرور</span>
            <span className="flex-1 h-px bg-stone-200" />
          </div>

          <form onSubmit={handleLoginSubmit} className="space-y-4 text-right">
            <div>
              <label className="block text-xs font-semibold text-stone-700 mb-1.5">
                البريد الإلكتروني للمدير
              </label>
              <div className="relative">
                <Mail className="w-4 h-4 text-stone-400 absolute right-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="email"
                  required
                  dir="ltr"
                  autoComplete="username"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="admin@example.com"
                  className="w-full pr-10 pl-3.5 py-2.5 bg-stone-50 border border-stone-300 rounded-xl text-sm text-stone-900 focus:outline-none focus:border-stone-900 focus:bg-white transition-colors"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-stone-700 mb-1.5">
                كلمة المرور
              </label>
              <div className="relative">
                <Lock className="w-4 h-4 text-stone-400 absolute right-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type={showPassword ? 'text' : 'password'}
                  required
                  dir="ltr"
                  autoComplete="current-password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="••••••••••••"
                  className="w-full pr-10 pl-10 py-2.5 bg-stone-50 border border-stone-300 rounded-xl text-sm text-stone-900 focus:outline-none focus:border-stone-900 focus:bg-white transition-colors"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((v) => !v)}
                  className="absolute left-3 top-1/2 -translate-y-1/2 text-stone-400 hover:text-stone-700"
                  aria-label={showPassword ? 'إخفاء كلمة المرور' : 'إظهار كلمة المرور'}
                >
                  {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            <button
              type="submit"
              disabled={signingIn}
              className="w-full py-3 bg-stone-900 text-white text-sm font-semibold rounded-xl hover:bg-stone-800 disabled:opacity-60 disabled:cursor-not-allowed transition-colors"
            >
              {signingIn ? 'جاري التحقق والدخول...' : 'تسجيل الدخول'}
            </button>
          </form>

          <div className="pt-2 border-t border-stone-100 flex items-center justify-between gap-4">
            <button
              type="button"
              onClick={() => navigate('/')}
              className="text-xs font-semibold text-stone-500 hover:text-stone-900"
            >
              العودة إلى المتجر
            </button>
            <a
              href={secretPath}
              target="_blank"
              rel="noopener noreferrer"
              className="text-xs font-semibold text-stone-700 hover:text-stone-950 underline underline-offset-4"
            >
              فتح في نافذة جديدة
            </a>
          </div>
        </div>
      </div>
    );
  }

  if (!hasAdminClaim || !serverVerified || !isStaff) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-stone-950 p-6" dir="rtl">
        <div className="max-w-lg w-full bg-white border border-stone-200 rounded-2xl p-8 space-y-5 text-right shadow-2xl">
          <h1 className="text-xl font-bold text-red-800 font-display">
            غير مصرح لهذا الحساب بدخول لوحة التحكم
          </h1>
          <p className="text-sm text-stone-600 leading-relaxed">
            الحساب المسجل حالياً هو <strong dir="ltr">{user.email}</strong>، غير مصرح له بدخول لوحة التحكم. يرجى تسجيل الدخول بحساب المدير المصرح له.
          </p>
          {authError && (
            <div className="bg-red-50 border border-red-200 rounded-xl p-3.5 text-xs text-red-900 leading-relaxed">
              {authError}
            </div>
          )}
          <div className="bg-stone-50 border border-stone-200 rounded-xl p-4 text-xs space-y-1">
            <p className="text-stone-500">معرف المستخدم (UID):</p>
            <p className="font-mono-num font-bold text-stone-900 select-all" dir="ltr">
              {user.uid}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            {!user.emailVerified && (
              <button
                type="button"
                onClick={resendVerificationEmail}
                className="px-5 py-2.5 bg-stone-900 hover:bg-stone-800 text-white text-sm font-semibold rounded-lg"
              >
                إعادة إرسال رابط التفعيل
              </button>
            )}
            <button
              type="button"
              onClick={logout}
              className="px-5 py-2.5 bg-red-700 hover:bg-red-800 text-white text-sm font-semibold rounded-lg"
            >
              تسجيل الخروج
            </button>
            <button
              type="button"
              onClick={() => navigate('/')}
              className="px-5 py-2.5 border border-stone-300 text-stone-700 text-sm font-semibold rounded-lg hover:bg-stone-50"
            >
              العودة للمتجر
            </button>
          </div>
        </div>
      </div>
    );
  }

  const pendingProductsCount =
    data.products.filter((p) => p.status === 'pending_review').length +
    data.revisions.filter((r) => r.status === 'pending_review').length;
  const unreadNotifs = data.notifications.filter((n) => !n.read).length;

  const navItems: { id: AdminTab; label: string; icon: React.ComponentType<{ className?: string }>; allowed: boolean; badge?: number }[] = [
    { id: 'overview', label: 'لوحة المؤشرات', icon: LayoutDashboard, allowed: true },
    {
      id: 'products',
      label: 'المنتجات والمراجعة',
      icon: Package,
      allowed: hasPermission('products.create') || hasPermission('products.edit') || hasPermission('products.approve') || hasPermission('inventory.manage'),
      badge: pendingProductsCount,
    },
    { id: 'categories', label: 'الأقسام والتصنيفات', icon: FolderTree, allowed: hasPermission('categories.manage') },
    { id: 'orders', label: 'إدارة الطلبات', icon: ShoppingCart, allowed: hasPermission('orders.manage') },
    { id: 'payments', label: 'المدفوعات والاسترداد', icon: Wallet, allowed: hasPermission('payments.view') || hasPermission('payments.manage') },
    { id: 'customers', label: 'العملاء', icon: Users, allowed: hasPermission('customers.view') },
    { id: 'shipping', label: 'الشحن والمحافظات', icon: Truck, allowed: hasPermission('shipping.manage') },
    { id: 'coupons', label: 'الكوبونات والخصومات', icon: Tag, allowed: hasPermission('coupons.manage') },
    { id: 'team', label: 'الصلاحيات والتدقيق', icon: Shield, allowed: isOwnerAdmin || hasPermission('audit.view') },
    { id: 'settings', label: 'إعدادات المتجر والبنرات', icon: Settings, allowed: hasPermission('settings.manage') },
  ];

  const actor = {
    uid: user.uid,
    email: user.email || '',
    displayName: user.displayName || adminMember?.displayName || 'مدير النظام',
  };

  const activeNavLabel = navItems.find((n) => n.id === activeTab)?.label || 'لوحة التحكم';

  return (
    <div className="min-h-screen bg-stone-50 flex" dir="rtl">
      {/* Mobile Sidebar Overlay */}
      {sidebarOpen && (
        <div className="fixed inset-0 z-40 lg:hidden bg-black/40" onClick={() => setSidebarOpen(false)} />
      )}

      {/* Sidebar */}
      <aside
        className={`fixed lg:sticky top-0 right-0 z-50 h-screen w-64 bg-stone-950 text-stone-200 flex flex-col shrink-0 transition-transform duration-200 no-print ${
          sidebarOpen ? 'translate-x-0' : 'translate-x-full lg:translate-x-0'
        }`}
      >
        <div className="h-16 px-5 border-b border-stone-800 flex items-center justify-between">
          <span className="font-bold text-white text-base font-display truncate">
            {settings.storeName} · الإدارة
          </span>
          <button type="button" onClick={() => setSidebarOpen(false)} className="lg:hidden text-stone-400">
            <X className="w-5 h-5" />
          </button>
        </div>

        <nav className="flex-1 overflow-y-auto p-3 space-y-1">
          {navItems
            .filter((item) => item.allowed)
            .map((item) => {
              const Icon = item.icon;
              const isActive = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    setActiveTab(item.id);
                    setSidebarOpen(false);
                  }}
                  className={`w-full flex items-center justify-between px-3.5 py-2.5 rounded-lg text-sm font-medium transition-colors ${
                    isActive
                      ? 'bg-white text-stone-950 font-semibold'
                      : 'text-stone-300 hover:bg-stone-900 hover:text-white'
                  }`}
                >
                  <span className="flex items-center gap-2.5">
                    <Icon className="w-4 h-4 shrink-0" />
                    <span className="truncate">{item.label}</span>
                  </span>
                  {item.badge !== undefined && item.badge > 0 && (
                    <span className="font-mono-num text-xs px-1.5 py-0.5 rounded bg-amber-600 text-white">
                      {item.badge}
                    </span>
                  )}
                </button>
              );
            })}
        </nav>

        <div className="p-4 border-t border-stone-800 space-y-3 text-xs">
          <div>
            <p className="font-semibold text-white truncate">{actor.displayName}</p>
            <p className="text-stone-400 truncate">
              {isOwnerAdmin ? 'المدير الرئيسي' : ROLE_LABELS[adminMember?.role || 'support_agent']}
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => navigate('/')}
              className="flex-1 py-2 px-2.5 rounded-lg bg-stone-900 hover:bg-stone-800 text-stone-200 flex items-center justify-center gap-1.5"
            >
              <Store className="w-3.5 h-3.5" />
              <span>المتجر</span>
            </button>
            <button
              type="button"
              onClick={logout}
              className="py-2 px-2.5 rounded-lg bg-stone-900 hover:bg-red-950 text-stone-300 hover:text-red-200 flex items-center justify-center"
              title="تسجيل الخروج"
            >
              <LogOut className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="flex-1 min-w-0 flex flex-col">
        <header className="h-16 bg-white border-b border-stone-200 px-4 sm:px-6 flex items-center justify-between gap-4 sticky top-0 z-30 no-print">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setSidebarOpen(true)}
              className="lg:hidden p-2 -mr-2 text-stone-700"
            >
              <Menu className="w-5 h-5" />
            </button>
            <p className="text-sm font-semibold text-stone-900">
              لوحة التحكم / <span className="text-stone-500">{activeNavLabel}</span>
            </p>
          </div>

          <div className="flex items-center gap-3 relative">
            {data.categories.length === 0 && isOwnerAdmin && (
              <button
                type="button"
                onClick={async () => {
                  await runInitialSeed();
                  await reloadAll();
                }}
                className="px-3.5 py-1.5 bg-amber-700 text-white text-xs font-semibold rounded-lg hover:bg-amber-800"
              >
                تهيئة بيانات المتجر
              </button>
            )}

            <button
              type="button"
              onClick={reloadAll}
              className="px-3 py-1.5 border border-stone-300 text-xs font-semibold text-stone-700 rounded-lg hover:bg-stone-50"
            >
              {loading ? 'جاري التحديث...' : 'تحديث'}
            </button>

            <button
              type="button"
              onClick={logout}
              className="px-3 py-1.5 border border-red-200 bg-red-50 text-red-800 text-xs font-semibold rounded-lg hover:bg-red-100 inline-flex items-center gap-1.5"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">تسجيل خروج</span>
            </button>

            <button
              type="button"
              onClick={() => setNotifOpen((v) => !v)}
              className="relative p-2 border border-stone-200 rounded-lg text-stone-700 hover:bg-stone-50"
              aria-label="الإشعارات"
            >
              <Bell className="w-4 h-4" />
              {unreadNotifs > 0 && (
                <span className="absolute -top-1 -left-1 w-4 h-4 rounded-full bg-red-600 text-white text-[10px] font-bold flex items-center justify-center font-mono-num">
                  {unreadNotifs}
                </span>
              )}
            </button>

            {notifOpen && (
              <div className="absolute left-0 top-12 w-80 max-w-[90vw] bg-white border border-stone-200 rounded-xl shadow-xl p-4 z-50 space-y-3">
                <div className="flex items-center justify-between border-b border-stone-100 pb-2">
                  <span className="text-sm font-bold text-stone-900">التنبيهات ({unreadNotifs})</span>
                  <button
                    type="button"
                    onClick={() => setNotifOpen(false)}
                    className="text-xs text-stone-500"
                  >
                    إغلاق
                  </button>
                </div>
                <div className="max-h-72 overflow-y-auto space-y-2">
                  {data.notifications.length === 0 ? (
                    <p className="text-xs text-stone-500 py-4 text-center">لا توجد إشعارات</p>
                  ) : (
                    data.notifications.slice(0, 15).map((n) => (
                      <div
                        key={n.id}
                        onClick={async () => {
                          if (!n.read) {
                            await markNotificationReadAdmin(n.id);
                            await loadAdminData();
                          }
                          if (n.targetType === 'order') setActiveTab('orders');
                          if (n.targetType === 'product' || n.targetType === 'revision') setActiveTab('products');
                          setNotifOpen(false);
                        }}
                        className={`p-3 rounded-lg border text-xs cursor-pointer transition-colors ${
                          n.read
                            ? 'bg-white border-stone-100 text-stone-600'
                            : 'bg-amber-50/60 border-amber-200 text-stone-900'
                        }`}
                      >
                        <p className="font-bold">{n.title}</p>
                        <p className="mt-0.5 text-stone-600">{n.message}</p>
                      </div>
                    ))
                  )}
                </div>
              </div>
            )}
          </div>
        </header>

        <main className="p-4 sm:p-6 flex-1">
          {activeTab === 'overview' && (
            <AdminOverview data={data} onNavigateTab={setActiveTab} />
          )}
          {activeTab === 'products' && (
            <AdminProducts data={data} actor={actor} onReload={reloadAll} />
          )}
          {activeTab === 'categories' && (
            <AdminCategories categories={data.categories} actor={actor} onReload={reloadAll} />
          )}
          {activeTab === 'orders' && (
            <AdminOrders orders={data.orders} actor={actor} onReload={reloadAll} />
          )}
          {activeTab === 'payments' && (
            <AdminPayments
              payments={data.payments}
              refunds={data.refunds}
              actor={actor}
              onReload={reloadAll}
            />
          )}
          {activeTab === 'customers' && <AdminCustomers orders={data.orders} />}
          {activeTab === 'shipping' && (
            <AdminShipping rates={data.shippingRates} actor={actor} onReload={reloadAll} />
          )}
          {activeTab === 'coupons' && (
            <AdminCoupons
              coupons={data.coupons}
              categories={data.categories}
              products={data.products}
              actor={actor}
              onReload={reloadAll}
            />
          )}
          {activeTab === 'team' && (
            <AdminTeamSecurity
              admins={data.admins}
              auditLogs={data.auditLogs}
              actor={actor}
              onReload={reloadAll}
            />
          )}
          {activeTab === 'settings' && (
            <AdminSettings banners={data.banners} actor={actor} onReload={reloadAll} />
          )}
        </main>
      </div>
    </div>
  );
}
