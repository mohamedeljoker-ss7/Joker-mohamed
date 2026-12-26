import React, { useCallback, useEffect, useState } from 'react';
import {
  Bell,
  CheckCheck,
  Eye,
  EyeOff,
  Lock,
  LogOut,
  Mail,
  MapPin,
  Package,
  Plus,
  Trash2,
  User,
} from 'lucide-react';
import { collection, limit, onSnapshot, query } from 'firebase/firestore';
import { useStore } from '../../context/StoreContext';
import { db } from '../../firebase';
import {
  deleteMyAddress,
  fetchMyAddresses,
  fetchMyNotifications,
  fetchMyOrders,
  fetchMyProfile,
  markAllMyNotificationsRead,
  markMyNotificationRead,
  saveMyAddress,
  updateMyProfile,
} from '../../services/storeService';
import {
  CustomerAddress,
  NotificationItem,
  Order,
  ORDER_STATUS_LABELS,
  PAYMENT_STATUS_LABELS,
} from '../../types/store';

type AccountTab = 'profile' | 'orders' | 'addresses' | 'notifications';
type AuthMode = 'login' | 'signup' | 'reset';

export function AccountView() {
  const {
    user,
    authReady,
    signInWithGoogle,
    signInCustomer,
    signUpCustomer,
    requestPasswordReset,
    signingIn,
    logout,
    shippingRates,
    notify,
    navigate,
    unreadUserNotifications,
    setUnreadUserNotifications,
  } = useStore();

  const [authMode, setAuthMode] = useState<AuthMode>('login');
  const [fullNameInput, setFullNameInput] = useState('');
  const [emailInput, setEmailInput] = useState('');
  const [passwordInput, setPasswordInput] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [authSubmitting, setAuthSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [formSuccess, setFormSuccess] = useState<string | null>(null);

  const [activeTab, setActiveTab] = useState<AccountTab>('profile');
  const [loadingTab, setLoadingTab] = useState(false);

  // Profile state
  const [profileName, setProfileName] = useState('');
  const [profilePhone, setProfilePhone] = useState('');
  const [profileAltPhone, setProfileAltPhone] = useState('');
  const [savingProfile, setSavingProfile] = useState(false);

  // Data lists
  const [orders, setOrders] = useState<Order[]>([]);
  const [addresses, setAddresses] = useState<CustomerAddress[]>([]);
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);

  // Address form
  const [addrFormOpen, setAddrFormOpen] = useState(false);
  const [addrLabel, setAddrLabel] = useState('المنزل');
  const [addrRecipient, setAddrRecipient] = useState('');
  const [addrPhone, setAddrPhone] = useState('');
  const [addrAltPhone, setAddrAltPhone] = useState('');
  const [addrGovId, setAddrGovId] = useState('');
  const [addrCity, setAddrCity] = useState('');
  const [addrStreet, setAddrStreet] = useState('');
  const [addrDefault, setAddrDefault] = useState(false);
  const [savingAddr, setSavingAddr] = useState(false);

  const loadAccountData = useCallback(async () => {
    if (!user) return;
    setLoadingTab(true);
    try {
      const [profile, myOrders, myAddresses, myNotifs] = await Promise.all([
        fetchMyProfile().catch(() => null),
        fetchMyOrders().catch(() => []),
        fetchMyAddresses().catch(() => []),
        fetchMyNotifications().catch(() => []),
      ]);
      if (profile) {
        setProfileName(profile.fullName);
        setProfilePhone(profile.phone);
        setProfileAltPhone(profile.altPhone);
      } else {
        setProfileName(user.displayName);
      }
      setOrders(myOrders);
      setAddresses(myAddresses);
      setNotifications(myNotifs);
      setUnreadUserNotifications(myNotifs.filter((n) => !n.read).length);
    } finally {
      setLoadingTab(false);
    }
  }, [user, setUnreadUserNotifications]);

  useEffect(() => {
    if (user) {
      void loadAccountData();
    }
  }, [user, loadAccountData]);

  // Firestore real-time refresh for user notifications while viewing /account
  useEffect(() => {
    if (!authReady || !user?.uid) return;
    const q = query(collection(db, 'users', user.uid, 'notifications'), limit(50));
    const unsub = onSnapshot(
      q,
      (snap) => {
        const list = snap.docs.map((d) => ({ ...(d.data() as NotificationItem), id: d.id }));
        setNotifications(list);
        setUnreadUserNotifications(list.filter((n) => !n.read).length);
      },
      () => {
        // Ignore transient permission errors
      }
    );
    return () => unsub();
  }, [authReady, user?.uid, setUnreadUserNotifications]);

  const handleGoogleLogin = async () => {
    setFormError(null);
    setFormSuccess(null);
    const res = await signInWithGoogle();
    if (!res.ok && res.error) setFormError(res.error);
  };

  const handleAuthSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    setFormSuccess(null);
    setAuthSubmitting(true);
    try {
      if (authMode === 'login') {
        const res = await signInCustomer(emailInput, passwordInput);
        if (!res.ok) setFormError(res.error || 'تعذر تسجيل الدخول.');
      } else if (authMode === 'signup') {
        const res = await signUpCustomer(fullNameInput, emailInput, passwordInput);
        if (!res.ok) {
          setFormError(res.error || 'تعذر إنشاء الحساب.');
        }
      } else {
        const res = await requestPasswordReset(emailInput);
        if (!res.ok) {
          setFormError(res.error || 'تعذر إرسال الرابط.');
        } else {
          setFormSuccess('تم إرسال رابط استعادة كلمة المرور إلى بريدك الإلكتروني.');
        }
      }
    } finally {
      setAuthSubmitting(false);
    }
  };

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingProfile(true);
    try {
      await updateMyProfile({
        fullName: profileName,
        phone: profilePhone,
        altPhone: profileAltPhone,
      });
      notify('تم تحديث بيانات حسابك بنجاح', 'success');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'تعذر حفظ التعديلات', 'error');
    } finally {
      setSavingProfile(false);
    }
  };

  const handleSaveAddress = async (e: React.FormEvent) => {
    e.preventDefault();
    const selectedGov = shippingRates.find((g) => g.id === addrGovId);
    setSavingAddr(true);
    try {
      await saveMyAddress({
        label: addrLabel,
        recipientName: addrRecipient || profileName,
        phone: addrPhone || profilePhone,
        altPhone: addrAltPhone,
        governorateId: addrGovId,
        governorateName: selectedGov?.governorateName || addrCity || 'مصر',
        city: addrCity,
        streetAddress: addrStreet,
        isDefault: addrDefault,
      });
      setAddrFormOpen(false);
      setAddrStreet('');
      setAddrCity('');
      notify('تم حفظ العنوان بنجاح', 'success');
      await loadAccountData();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'تعذر حفظ العنوان', 'error');
    } finally {
      setSavingAddr(false);
    }
  };

  const handleDeleteAddress = async (id: string) => {
    try {
      await deleteMyAddress(id);
      setAddresses((prev) => prev.filter((a) => a.id !== id));
      notify('تم حذف العنوان', 'info');
    } catch {
      notify('تعذر حذف العنوان', 'error');
    }
  };

  const handleMarkRead = async (notif: NotificationItem) => {
    if (notif.read) return;
    await markMyNotificationRead(notif.id);
    setNotifications((prev) => {
      const updated = prev.map((n) => (n.id === notif.id ? { ...n, read: true } : n));
      setUnreadUserNotifications(updated.filter((n) => !n.read).length);
      return updated;
    });
  };

  const handleMarkAllRead = async () => {
    await markAllMyNotificationsRead();
    setNotifications((prev) => prev.map((n) => ({ ...n, read: true })));
    setUnreadUserNotifications(0);
    notify('تم تحديد جميع الإشعارات كمقروءة', 'success');
  };

  if (!authReady) {
    return (
      <div className="min-h-[60vh] flex items-center justify-center">
        <div className="w-6 h-6 border-2 border-stone-300 border-t-stone-900 rounded-full animate-spin" />
      </div>
    );
  }

  if (!user) {
    return (
      <div className="max-w-md mx-auto px-4 py-12 sm:py-16" dir="rtl">
        <div className="bg-white border border-stone-200 rounded-2xl p-6 sm:p-8 shadow-sm space-y-6">
          <div className="text-center space-y-2">
            <div className="w-12 h-12 rounded-xl bg-stone-900 text-white flex items-center justify-center mx-auto">
              <User className="w-6 h-6" />
            </div>
            <h1 className="text-2xl font-bold text-stone-900 font-display">
              {authMode === 'login'
                ? 'تسجيل الدخول'
                : authMode === 'signup'
                  ? 'إنشاء حساب جديد'
                  : 'استعادة كلمة المرور'}
            </h1>
            <p className="text-xs text-stone-500">
              تابع طلباتك وعناوينك وإشعاراتك الفورية
            </p>
          </div>

          <button
            type="button"
            disabled={signingIn}
            onClick={handleGoogleLogin}
            className="w-full py-3 px-4 bg-white border border-stone-300 text-stone-900 text-sm font-semibold rounded-xl hover:bg-stone-50 disabled:opacity-60 transition-colors flex items-center justify-center gap-2.5"
          >
            <svg className="w-4 h-4" viewBox="0 0 24 24" aria-hidden="true">
              <path fill="#4285F4" d="M23.745 12.27c0-.79-.07-1.54-.19-2.27h-11.3v4.51h6.47c-.29 1.48-1.14 2.73-2.4 3.58v3h3.86c2.26-2.09 3.56-5.17 3.56-8.82z" />
              <path fill="#34A853" d="M12.255 24c3.24 0 5.95-1.08 7.93-2.91l-3.86-3c-1.08.72-2.45 1.16-4.07 1.16-3.13 0-5.78-2.11-6.73-4.96h-3.98v3.09C3.515 21.3 7.565 24 12.255 24z" />
              <path fill="#FBBC05" d="M5.525 14.29c-.25-.72-.38-1.49-.38-2.29s.14-1.57.38-2.29V6.62h-3.98a11.86 11.86 0 0 0 0 10.76l3.98-3.09z" />
              <path fill="#EA4335" d="M12.255 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C18.205 1.19 15.495 0 12.255 0c-4.69 0-8.74 2.7-10.71 6.62l3.98 3.09c.95-2.85 3.6-4.96 6.73-4.96z" />
            </svg>
            <span>{signingIn ? 'جاري تسجيل الدخول...' : 'المتابعة بحساب Google'}</span>
          </button>

          <div className="flex items-center gap-3 text-xs text-stone-400">
            <span className="flex-1 h-px bg-stone-200" />
            <span>أو بالبريد الإلكتروني</span>
            <span className="flex-1 h-px bg-stone-200" />
          </div>

          <div className="grid grid-cols-2 gap-2 bg-stone-100 p-1 rounded-xl text-xs font-semibold">
            <button
              type="button"
              onClick={() => {
                setAuthMode('login');
                setFormError(null);
                setFormSuccess(null);
              }}
              className={`py-2 rounded-lg transition-colors ${
                authMode === 'login' ? 'bg-white text-stone-900 shadow-sm' : 'text-stone-500'
              }`}
            >
              تسجيل الدخول
            </button>
            <button
              type="button"
              onClick={() => {
                setAuthMode('signup');
                setFormError(null);
                setFormSuccess(null);
              }}
              className={`py-2 rounded-lg transition-colors ${
                authMode === 'signup' ? 'bg-white text-stone-900 shadow-sm' : 'text-stone-500'
              }`}
            >
              حساب جديد
            </button>
          </div>

          {formError && (
            <div className="p-3 bg-red-50 border border-red-200 rounded-xl text-xs text-red-800">
              {formError}
            </div>
          )}
          {formSuccess && (
            <div className="p-3 bg-emerald-50 border border-emerald-200 rounded-xl text-xs text-emerald-900">
              {formSuccess}
            </div>
          )}

          <form onSubmit={handleAuthSubmit} className="space-y-4">
            {authMode === 'signup' && (
              <div>
                <label className="block text-xs font-semibold text-stone-700 mb-1.5">الاسم الكامل</label>
                <input
                  type="text"
                  required
                  value={fullNameInput}
                  onChange={(e) => setFullNameInput(e.target.value)}
                  placeholder="محمد أحمد"
                  className="w-full px-3.5 py-2.5 bg-stone-50 border border-stone-300 rounded-xl text-sm focus:outline-none focus:border-stone-900 focus:bg-white"
                />
              </div>
            )}

            <div>
              <label className="block text-xs font-semibold text-stone-700 mb-1.5">البريد الإلكتروني</label>
              <div className="relative">
                <Mail className="w-4 h-4 text-stone-400 absolute right-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="email"
                  required
                  dir="ltr"
                  value={emailInput}
                  onChange={(e) => setEmailInput(e.target.value)}
                  placeholder="you@example.com"
                  className="w-full pr-10 pl-3.5 py-2.5 bg-stone-50 border border-stone-300 rounded-xl text-sm focus:outline-none focus:border-stone-900 focus:bg-white"
                />
              </div>
            </div>

            {authMode !== 'reset' && (
              <div>
                <label className="block text-xs font-semibold text-stone-700 mb-1.5">كلمة المرور</label>
                <div className="relative">
                  <Lock className="w-4 h-4 text-stone-400 absolute right-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type={showPassword ? 'text' : 'password'}
                    required
                    minLength={6}
                    dir="ltr"
                    value={passwordInput}
                    onChange={(e) => setPasswordInput(e.target.value)}
                    placeholder="••••••••"
                    className="w-full pr-10 pl-10 py-2.5 bg-stone-50 border border-stone-300 rounded-xl text-sm focus:outline-none focus:border-stone-900 focus:bg-white"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((v) => !v)}
                    className="absolute left-3 top-1/2 -translate-y-1/2 text-stone-400 hover:text-stone-700"
                    aria-label="إظهار أو إخفاء كلمة المرور"
                  >
                    {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>
            )}

            <button
              type="submit"
              disabled={authSubmitting}
              className="w-full py-3 bg-stone-900 text-white text-sm font-semibold rounded-xl hover:bg-stone-800 disabled:opacity-60 transition-colors"
            >
              {authSubmitting
                ? 'جاري التنفيذ...'
                : authMode === 'login'
                  ? 'دخول'
                  : authMode === 'signup'
                    ? 'إنشاء الحساب'
                    : 'إرسال رابط الاستعادة'}
            </button>
          </form>

          {authMode === 'login' ? (
            <button
              type="button"
              onClick={() => {
                setAuthMode('reset');
                setFormError(null);
                setFormSuccess(null);
              }}
              className="w-full text-center text-xs font-semibold text-stone-500 hover:text-stone-900"
            >
              نسيت كلمة المرور؟
            </button>
          ) : authMode === 'reset' ? (
            <button
              type="button"
              onClick={() => {
                setAuthMode('login');
                setFormError(null);
                setFormSuccess(null);
              }}
              className="w-full text-center text-xs font-semibold text-stone-500 hover:text-stone-900"
            >
              العودة لتسجيل الدخول
            </button>
          ) : null}
        </div>
      </div>
    );
  }

  const tabs: { id: AccountTab; label: string; icon: React.ComponentType<{ className?: string }>; badge?: number }[] = [
    { id: 'profile', label: 'بياناتي', icon: User },
    { id: 'orders', label: 'طلباتي', icon: Package, badge: orders.length },
    { id: 'addresses', label: 'عناويني', icon: MapPin, badge: addresses.length },
    { id: 'notifications', label: 'الإشعارات', icon: Bell, badge: unreadUserNotifications },
  ];

  return (
    <div className="max-w-5xl mx-auto px-4 sm:px-6 py-8 sm:py-12 space-y-6" dir="rtl">
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-stone-200 pb-5">
        <div>
          <h1 className="text-2xl font-bold text-stone-900 font-display">أهلاً، {profileName || user.displayName}</h1>
          <p className="text-xs text-stone-500 mt-1" dir="ltr">{user.email}</p>
        </div>
        <button
          type="button"
          onClick={logout}
          className="inline-flex items-center gap-2 px-4 py-2 border border-red-200 bg-red-50 text-red-800 text-xs font-semibold rounded-lg hover:bg-red-100"
        >
          <LogOut className="w-4 h-4" />
          <span>تسجيل الخروج</span>
        </button>
      </div>

      <div className="flex flex-wrap gap-2">
        {tabs.map((tab) => {
          const Icon = tab.icon;
          const active = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id)}
              className={`inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-sm font-semibold border transition-colors ${
                active
                  ? 'bg-stone-900 text-white border-stone-900'
                  : 'bg-white text-stone-700 border-stone-200 hover:bg-stone-50'
              }`}
            >
              <Icon className="w-4 h-4" />
              <span>{tab.label}</span>
              {tab.badge !== undefined && tab.badge > 0 && (
                <span
                  className={`font-mono-num text-xs px-1.5 py-0.5 rounded ${
                    active ? 'bg-white/20 text-white' : tab.id === 'notifications' ? 'bg-red-600 text-white' : 'bg-stone-100 text-stone-700'
                  }`}
                >
                  {tab.badge}
                </span>
              )}
            </button>
          );
        })}
      </div>

      {loadingTab ? (
        <div className="bg-white border border-stone-200 rounded-2xl p-12 flex justify-center">
          <div className="w-6 h-6 border-2 border-stone-300 border-t-stone-900 rounded-full animate-spin" />
        </div>
      ) : activeTab === 'profile' ? (
        <form onSubmit={handleSaveProfile} className="bg-white border border-stone-200 rounded-2xl p-6 space-y-4 max-w-xl">
          <h2 className="text-lg font-bold text-stone-900 font-display">تحديث بيانات الحساب</h2>
          <div>
            <label className="block text-xs font-semibold text-stone-700 mb-1">الاسم الكامل</label>
            <input
              type="text"
              required
              value={profileName}
              onChange={(e) => setProfileName(e.target.value)}
              className="w-full px-3.5 py-2.5 border border-stone-300 rounded-xl text-sm"
            />
          </div>
          <div className="grid sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold text-stone-700 mb-1">رقم الهاتف</label>
              <input
                type="tel"
                dir="ltr"
                value={profilePhone}
                onChange={(e) => setProfilePhone(e.target.value)}
                placeholder="01xxxxxxxxx"
                className="w-full px-3.5 py-2.5 border border-stone-300 rounded-xl text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-stone-700 mb-1">هاتف إضافي (اختياري)</label>
              <input
                type="tel"
                dir="ltr"
                value={profileAltPhone}
                onChange={(e) => setProfileAltPhone(e.target.value)}
                placeholder="01xxxxxxxxx"
                className="w-full px-3.5 py-2.5 border border-stone-300 rounded-xl text-sm"
              />
            </div>
          </div>
          <button
            type="submit"
            disabled={savingProfile}
            className="px-6 py-2.5 bg-stone-900 text-white text-sm font-semibold rounded-xl hover:bg-stone-800 disabled:opacity-60"
          >
            {savingProfile ? 'جاري الحفظ...' : 'حفظ التغييرات'}
          </button>
        </form>
      ) : activeTab === 'orders' ? (
        <div className="space-y-4">
          {orders.length === 0 ? (
            <div className="bg-white border border-stone-200 rounded-2xl p-10 text-center space-y-3">
              <Package className="w-10 h-10 text-stone-300 mx-auto" />
              <p className="text-sm text-stone-600">لم تقم بإنشاء أي طلبات بحسابك بعد.</p>
              <button
                type="button"
                onClick={() => navigate('/category/all')}
                className="px-5 py-2 bg-stone-900 text-white text-sm font-semibold rounded-xl"
              >
                تصفح المنتجات
              </button>
            </div>
          ) : (
            orders.map((order) => (
              <div key={order.id} className="bg-white border border-stone-200 rounded-2xl p-5 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-stone-100 pb-3">
                  <div>
                    <p className="font-mono-num font-bold text-stone-900">{order.orderNumber}</p>
                    <p className="text-xs text-stone-500">
                      {order.governorateName} · {order.itemCount} قطعة
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2 text-xs font-semibold">
                    <span className="px-2.5 py-1 rounded-lg bg-stone-100 text-stone-800">
                      {ORDER_STATUS_LABELS[order.status] || order.status}
                    </span>
                    <span className="px-2.5 py-1 rounded-lg bg-amber-50 text-amber-900 border border-amber-200">
                      {PAYMENT_STATUS_LABELS[order.paymentStatus] || order.paymentStatus}
                    </span>
                    <span className="font-mono-num font-bold text-stone-900">{order.total} ج.م</span>
                  </div>
                </div>
                <div className="grid sm:grid-cols-2 gap-2">
                  {order.itemsSummary.map((item, idx) => (
                    <div key={`${order.id}_${idx}`} className="flex items-center gap-3 text-xs bg-stone-50 p-2.5 rounded-xl">
                      {item.imageUrl ? (
                        <img src={item.imageUrl} alt={item.productName} className="w-12 h-12 object-cover rounded-lg border border-stone-200" />
                      ) : (
                        <div className="w-12 h-12 bg-stone-200 rounded-lg" />
                      )}
                      <div className="min-w-0 flex-1">
                        <p className="font-semibold text-stone-900 truncate">{item.productName}</p>
                        <p className="text-stone-500">
                          {[item.color, item.size].filter(Boolean).join(' / ')} × {item.quantity}
                        </p>
                      </div>
                      <span className="font-mono-num font-semibold text-stone-900">{item.lineTotal} ج.م</span>
                    </div>
                  ))}
                </div>
              </div>
            ))
          )}
        </div>
      ) : activeTab === 'addresses' ? (
        <div className="space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-lg font-bold text-stone-900 font-display">العناوين المحفوظة</h2>
            <button
              type="button"
              onClick={() => setAddrFormOpen((v) => !v)}
              className="inline-flex items-center gap-1.5 px-4 py-2 bg-stone-900 text-white text-xs font-semibold rounded-xl"
            >
              <Plus className="w-4 h-4" />
              <span>إضافة عنوان</span>
            </button>
          </div>

          {addrFormOpen && (
            <form onSubmit={handleSaveAddress} className="bg-white border border-stone-200 rounded-2xl p-5 space-y-4">
              <div className="grid sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-stone-700 mb-1">اسم العنوان</label>
                  <input
                    type="text"
                    required
                    value={addrLabel}
                    onChange={(e) => setAddrLabel(e.target.value)}
                    placeholder="المنزل / العمل"
                    className="w-full px-3 py-2 border border-stone-300 rounded-xl text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-stone-700 mb-1">اسم المستلم</label>
                  <input
                    type="text"
                    required
                    value={addrRecipient}
                    onChange={(e) => setAddrRecipient(e.target.value)}
                    className="w-full px-3 py-2 border border-stone-300 rounded-xl text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-stone-700 mb-1">رقم الهاتف</label>
                  <input
                    type="tel"
                    required
                    dir="ltr"
                    value={addrPhone}
                    onChange={(e) => setAddrPhone(e.target.value)}
                    className="w-full px-3 py-2 border border-stone-300 rounded-xl text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-stone-700 mb-1">المحافظة</label>
                  <select
                    required
                    value={addrGovId}
                    onChange={(e) => setAddrGovId(e.target.value)}
                    className="w-full px-3 py-2 border border-stone-300 rounded-xl text-sm bg-white"
                  >
                    <option value="">اختر المحافظة</option>
                    {shippingRates.map((rate) => (
                      <option key={rate.id} value={rate.id}>
                        {rate.governorateName}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-stone-700 mb-1">المدينة / المنطقة</label>
                  <input
                    type="text"
                    value={addrCity}
                    onChange={(e) => setAddrCity(e.target.value)}
                    className="w-full px-3 py-2 border border-stone-300 rounded-xl text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-stone-700 mb-1">العنوان بالتفصيل</label>
                  <input
                    type="text"
                    required
                    value={addrStreet}
                    onChange={(e) => setAddrStreet(e.target.value)}
                    placeholder="الشارع، رقم العمارة، الشقة"
                    className="w-full px-3 py-2 border border-stone-300 rounded-xl text-sm"
                  />
                </div>
              </div>
              <label className="inline-flex items-center gap-2 text-xs text-stone-700">
                <input
                  type="checkbox"
                  checked={addrDefault}
                  onChange={(e) => setAddrDefault(e.target.checked)}
                />
                تعيين كعنوان افتراضي
              </label>
              <div className="flex gap-2">
                <button
                  type="submit"
                  disabled={savingAddr}
                  className="px-5 py-2 bg-stone-900 text-white text-xs font-semibold rounded-xl"
                >
                  {savingAddr ? 'جاري الحفظ...' : 'حفظ العنوان'}
                </button>
                <button
                  type="button"
                  onClick={() => setAddrFormOpen(false)}
                  className="px-5 py-2 border border-stone-300 text-stone-700 text-xs font-semibold rounded-xl"
                >
                  إلغاء
                </button>
              </div>
            </form>
          )}

          {addresses.length === 0 ? (
            <div className="bg-white border border-stone-200 rounded-2xl p-10 text-center text-sm text-stone-500">
              لا توجد عناوين محفوظة بعد.
            </div>
          ) : (
            <div className="grid sm:grid-cols-2 gap-4">
              {addresses.map((addr) => (
                <div key={addr.id} className="bg-white border border-stone-200 rounded-2xl p-4 space-y-2 relative">
                  <div className="flex items-center justify-between">
                    <span className="font-bold text-stone-900 text-sm">
                      {addr.label} {addr.isDefault && <span className="text-xs text-amber-700 font-medium">(افتراضي)</span>}
                    </span>
                    <button
                      type="button"
                      onClick={() => handleDeleteAddress(addr.id)}
                      className="text-stone-400 hover:text-red-700 p-1"
                      aria-label="حذف العنوان"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                  <p className="text-xs text-stone-700">{addr.recipientName}</p>
                  <p className="text-xs text-stone-500" dir="ltr">{addr.phone}</p>
                  <p className="text-xs text-stone-600">
                    {addr.governorateName} {addr.city ? `— ${addr.city}` : ''} — {addr.streetAddress}
                  </p>
                </div>
              ))}
            </div>
          )}
        </div>
      ) : (
        <div className="space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-lg font-bold text-stone-900 font-display">
              الإشعارات ({unreadUserNotifications} غير مقروء)
            </h2>
            {unreadUserNotifications > 0 && (
              <button
                type="button"
                onClick={handleMarkAllRead}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 border border-stone-300 text-stone-700 text-xs font-semibold rounded-xl hover:bg-stone-50"
              >
                <CheckCheck className="w-4 h-4" />
                <span>تحديد الكل كمقروء</span>
              </button>
            )}
          </div>
          {notifications.length === 0 ? (
            <div className="bg-white border border-stone-200 rounded-2xl p-10 text-center text-sm text-stone-500">
              لا توجد إشعارات حالياً.
            </div>
          ) : (
            <div className="space-y-2.5">
              {notifications.map((n) => (
                <button
                  key={n.id}
                  type="button"
                  onClick={() => handleMarkRead(n)}
                  className={`w-full text-right p-4 rounded-2xl border transition-colors ${
                    n.read
                      ? 'bg-white border-stone-200 text-stone-600'
                      : 'bg-amber-50/70 border-amber-200 text-stone-900'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <p className="font-bold text-sm">{n.title}</p>
                    {!n.read && <span className="w-2.5 h-2.5 rounded-full bg-amber-600 shrink-0" />}
                  </div>
                  <p className="text-xs mt-1 leading-relaxed">{n.message}</p>
                </button>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
