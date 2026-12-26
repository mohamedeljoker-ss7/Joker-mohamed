import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import {
  createUserWithEmailAndPassword,
  onAuthStateChanged,
  sendEmailVerification,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
  updateProfile,
  User as FirebaseUser,
} from 'firebase/auth';
import { collection, limit, onSnapshot, query, where } from 'firebase/firestore';
import { auth, BOOTSTRAPPED_OWNER_EMAILS, db, googleProvider } from '../firebase';
import {
  DEFAULT_STORE_SETTINGS,
  fetchStorefrontBundle,
  initializeStoreIfEmpty,
  syncSignedInUserAndAdmin,
} from '../services/storeService';
import {
  AdminMember,
  Banner,
  CartItem,
  Category,
  Product,
  ProductReview,
  ShippingRate,
  StoreSettings,
} from '../types/store';

export interface AppUser {
  uid: string;
  email: string;
  displayName: string;
  emailVerified: boolean;
}

interface ToastMessage {
  id: number;
  text: string;
  type: 'success' | 'error' | 'info';
}

interface StoreContextValue {
  route: string;
  navigate: (to: string) => void;
  user: AppUser | null;
  authReady: boolean;
  adminMember: AdminMember | null;
  isOwnerAdmin: boolean;
  isStaff: boolean;
  hasAdminClaim: boolean;
  serverVerified: boolean;
  hasPermission: (perm: string) => boolean;
  signInWithGoogle: () => Promise<{ ok: boolean; error?: string }>;
  signInAdminGoogle: (secretPath: string) => Promise<boolean>;
  signInAdmin: (email: string, password: string, secretPath: string) => Promise<boolean>;
  signInCustomer: (email: string, password: string) => Promise<{ ok: boolean; error?: string }>;
  signUpCustomer: (fullName: string, email: string, password: string) => Promise<{ ok: boolean; error?: string; needsConfirmation?: boolean }>;
  requestPasswordReset: (email: string) => Promise<{ ok: boolean; error?: string }>;
  resendVerificationEmail: () => Promise<void>;
  verifyCurrentAdminSession: (secretPath: string) => Promise<boolean>;
  signingIn: boolean;
  authError: string | null;
  clearAuthError: () => void;
  logout: () => Promise<void>;
  unreadUserNotifications: number;
  setUnreadUserNotifications: (count: number) => void;
  settings: StoreSettings;
  categories: Category[];
  banners: Banner[];
  products: Product[];
  shippingRates: ShippingRate[];
  reviews: ProductReview[];
  loadingStore: boolean;
  refreshStorefront: () => Promise<void>;
  runInitialSeed: () => Promise<void>;
  cart: CartItem[];
  cartOpen: boolean;
  setCartOpen: (open: boolean) => void;
  addToCart: (item: CartItem) => void;
  updateCartQuantity: (key: string, qty: number) => void;
  removeFromCart: (key: string) => void;
  clearCart: () => void;
  cartSubtotal: number;
  cartCount: number;
  searchQuery: string;
  setSearchQuery: (q: string) => void;
  notify: (text: string, type?: 'success' | 'error' | 'info') => void;
}

const StoreContext = createContext<StoreContextValue | null>(null);
const CART_STORAGE_KEY = 'dar_tijara_cart_v1';

function toAppUser(raw: FirebaseUser | null): AppUser | null {
  if (!raw) return null;
  return {
    uid: raw.uid,
    email: raw.email || '',
    displayName: raw.displayName || raw.email?.split('@')[0] || 'مستخدم',
    emailVerified: Boolean(raw.emailVerified),
  };
}

function mapFirebaseAuthError(err: unknown): string {
  const code = typeof err === 'object' && err && 'code' in err ? String((err as { code?: unknown }).code) : '';
  if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') {
    return 'تم إغلاق نافذة تسجيل الدخول قبل إتمام العملية.';
  }
  if (code === 'auth/popup-blocked') {
    return 'قام المتصفح بحظر نافذة تسجيل الدخول. استخدم زر "فتح في نافذة جديدة" أو اسمح بالنوافذ المنبثقة.';
  }
  if (code === 'auth/unauthorized-domain') {
    return 'هذا النطاق غير مضاف بعد ضمن النطاقات المصرح بها في إعدادات Firebase Authentication.';
  }
  if (code === 'auth/operation-not-allowed') {
    return 'تسجيل الدخول بالبريد وكلمة المرور غير مفعّل في Firebase حالياً. يمكنك استخدام الدخول بحساب Google مباشرة.';
  }
  if (code === 'auth/invalid-credential' || code === 'auth/wrong-password' || code === 'auth/user-not-found') {
    return 'البريد الإلكتروني أو كلمة المرور غير صحيحة.';
  }
  if (code === 'auth/email-already-in-use') {
    return 'هذا البريد الإلكتروني مسجل بالفعل.';
  }
  if (code === 'auth/weak-password') {
    return 'كلمة المرور يجب أن لا تقل عن 6 أحرف.';
  }
  if (code === 'auth/too-many-requests') {
    return 'محاولات دخول كثيرة جداً. يرجى الانتظار قليلاً ثم المحاولة مرة أخرى.';
  }
  if (code === 'auth/network-request-failed') {
    return 'تعذر الاتصال بخادم Firebase. تحقق من اتصال الإنترنت.';
  }
  if (code === 'auth/user-disabled') {
    return 'هذا الحساب معطل داخل Firebase Authentication.';
  }
  return code
    ? `تعذر إتمام تسجيل الدخول (${code}). يرجى المحاولة مرة أخرى.`
    : 'تعذر إتمام تسجيل الدخول. يرجى المحاولة مرة أخرى.';
}

export function StoreProvider({ children }: { children: React.ReactNode }) {
  const [route, setRoute] = useState<string>(() => window.location.pathname || '/');
  const [user, setUser] = useState<AppUser | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [adminMember, setAdminMember] = useState<AdminMember | null>(null);
  const [hasAdminClaim, setHasAdminClaim] = useState(false);
  const [serverVerified, setServerVerified] = useState(false);
  const [signingIn, setSigningIn] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const signingInFlowRef = useRef(false);
  const popupLockRef = useRef(false);

  const [settings, setSettings] = useState<StoreSettings>(DEFAULT_STORE_SETTINGS);
  const [categories, setCategories] = useState<Category[]>([]);
  const [banners, setBanners] = useState<Banner[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [shippingRates, setShippingRates] = useState<ShippingRate[]>([]);
  const [reviews, setReviews] = useState<ProductReview[]>([]);
  const [loadingStore, setLoadingStore] = useState(true);

  const [cart, setCart] = useState<CartItem[]>(() => {
    try {
      const saved = localStorage.getItem(CART_STORAGE_KEY);
      return saved ? (JSON.parse(saved) as CartItem[]) : [];
    } catch {
      return [];
    }
  });
  const [cartOpen, setCartOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [unreadUserNotifications, setUnreadUserNotifications] = useState(0);
  const [toasts, setToasts] = useState<ToastMessage[]>([]);

  const notify = useCallback((text: string, type: 'success' | 'error' | 'info' = 'info') => {
    const id = Date.now() + Math.random();
    setToasts((prev) => [...prev, { id, text, type }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 4200);
  }, []);

  const navigate = useCallback((to: string) => {
    if (to !== window.location.pathname) {
      window.history.pushState({}, '', to);
    }
    setRoute(to);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, []);

  useEffect(() => {
    const onPop = () => setRoute(window.location.pathname || '/');
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, []);

  useEffect(() => {
    try {
      localStorage.setItem(CART_STORAGE_KEY, JSON.stringify(cart));
    } catch {
      // ignore storage quota errors
    }
  }, [cart]);

  const refreshStorefront = useCallback(async () => {
    setLoadingStore(true);
    try {
      const bundle = await fetchStorefrontBundle();
      setSettings(bundle.settings);
      setCategories(bundle.categories);
      setBanners(bundle.banners);
      setProducts(bundle.products);
      setShippingRates(bundle.shippingRates);
      setReviews(bundle.reviews);
    } finally {
      setLoadingStore(false);
    }
  }, []);

  useEffect(() => {
    void refreshStorefront();
  }, [refreshStorefront]);

  // Firebase Auth state listener
  useEffect(() => {
    let mounted = true;
    const unsubscribe = onAuthStateChanged(auth, async (fbUser) => {
      if (!mounted) return;
      const appUser = toAppUser(fbUser);
      setUser(appUser);
      if (!signingInFlowRef.current) setServerVerified(false);
      if (fbUser) {
        const member = await syncSignedInUserAndAdmin().catch(() => null);
        if (!mounted) return;
        setAdminMember(member);
        setHasAdminClaim(Boolean(member?.active));
        setServerVerified(Boolean(member?.active));
      } else {
        setAdminMember(null);
        setHasAdminClaim(false);
        setServerVerified(false);
      }
      setAuthReady(true);
    });
    return () => {
      mounted = false;
      unsubscribe();
    };
  }, []);

  // Firestore real-time admin notification listener (gated on authReady && admin)
  useEffect(() => {
    if (!authReady || !adminMember?.active) return;
    let firstSnapshot = true;
    const q = query(collection(db, 'notifications'), where('read', '==', false), limit(30));
    const unsub = onSnapshot(
      q,
      (snap) => {
        if (firstSnapshot) {
          firstSnapshot = false;
          return;
        }
        snap.docChanges().forEach((change) => {
          if (change.type === 'added') {
            const title = String(change.doc.data()?.title || 'إشعار جديد');
            notify(title, 'info');
          }
        });
      },
      () => {
        // Ignore transient permission errors during sign-out
      }
    );
    return () => unsub();
  }, [authReady, adminMember?.active, notify]);

  // Firestore real-time user notification counter & live toast
  useEffect(() => {
    if (!authReady || !user?.uid) {
      setUnreadUserNotifications(0);
      return;
    }
    let firstSnapshot = true;
    const q = query(collection(db, 'users', user.uid, 'notifications'), where('read', '==', false), limit(50));
    const unsub = onSnapshot(
      q,
      (snap) => {
        setUnreadUserNotifications(snap.size);
        if (firstSnapshot) {
          firstSnapshot = false;
          return;
        }
        snap.docChanges().forEach((change) => {
          if (change.type === 'added') {
            const title = String(change.doc.data()?.title || 'إشعار جديد');
            notify(title, 'info');
          }
        });
      },
      () => {
        setUnreadUserNotifications(0);
      }
    );
    return () => unsub();
  }, [authReady, user?.uid, notify]);

  const isOwnerAdmin = Boolean(user && adminMember?.active && adminMember.role === 'owner_admin');
  const isStaff = Boolean(user && adminMember?.active);

  const hasPermission = useCallback(
    (perm: string) => {
      if (isOwnerAdmin) return true;
      if (!isStaff || !adminMember) return false;
      return adminMember.permissions.includes(perm);
    },
    [isOwnerAdmin, isStaff, adminMember]
  );

  const clearAuthError = useCallback(() => setAuthError(null), []);

  const resendVerificationEmail = useCallback(async () => {
    if (!auth.currentUser) return;
    try {
      await sendEmailVerification(auth.currentUser);
      notify('تم إرسال رابط تفعيل البريد الإلكتروني.', 'success');
    } catch {
      notify('تعذر إعادة إرسال رابط التفعيل الآن.', 'error');
    }
  }, [notify]);

  const verifyCurrentAdminSession = useCallback(async (_secretPath: string): Promise<boolean> => {
    if (signingInFlowRef.current) return false;
    if (!auth.currentUser) {
      setServerVerified(false);
      return false;
    }
    const member = await syncSignedInUserAndAdmin().catch(() => null);
    if (!member?.active) {
      setAdminMember(null);
      setHasAdminClaim(false);
      setServerVerified(false);
      const emailLower = (auth.currentUser.email || '').toLowerCase();
      if (BOOTSTRAPPED_OWNER_EMAILS.includes(emailLower) && !auth.currentUser.emailVerified) {
        setAuthError(
          'تم التحقق من كلمة المرور بنجاح، ولكن يجب تفعيل البريد الإلكتروني أولاً لدخول لوحة التحكم. اضغط "إعادة إرسال رابط التفعيل" ثم افتح الرابط من بريدك (أو استخدم دخول Google).'
        );
      } else {
        setAuthError('هذا الحساب لا يملك صلاحية الإدارة.');
      }
      return false;
    }
    setAdminMember(member);
    setHasAdminClaim(true);
    setServerVerified(true);
    setAuthError(null);
    return true;
  }, []);

  const signInWithGoogle = useCallback(async () => {
    if (popupLockRef.current) {
      return { ok: false, error: 'عملية تسجيل الدخول قيد التنفيذ بالفعل.' };
    }
    popupLockRef.current = true;
    setSigningIn(true);
    setAuthError(null);
    try {
      await signInWithPopup(auth, googleProvider);
      notify('تم تسجيل الدخول بحساب Google بنجاح', 'success');
      return { ok: true };
    } catch (err) {
      const msg = mapFirebaseAuthError(err);
      setAuthError(msg);
      return { ok: false, error: msg };
    } finally {
      popupLockRef.current = false;
      setSigningIn(false);
    }
  }, [notify]);

  const signInAdminGoogle = useCallback(
    async (_secretPath: string): Promise<boolean> => {
      if (popupLockRef.current) return false;
      popupLockRef.current = true;
      signingInFlowRef.current = true;
      setSigningIn(true);
      setAuthError(null);
      try {
        const cred = await signInWithPopup(auth, googleProvider);
        const member = await syncSignedInUserAndAdmin();
        if (!member?.active) {
          setAdminMember(null);
          setHasAdminClaim(false);
          setServerVerified(false);
          const msg = `الحساب (${cred.user.email || ''}) غير مصرح له بدخول لوحة التحكم.`;
          setAuthError(msg);
          notify(msg, 'error');
          return false;
        }
        setUser(toAppUser(cred.user));
        setAdminMember(member);
        setHasAdminClaim(true);
        setServerVerified(true);
        notify('تم تسجيل دخول المدير بنجاح', 'success');
        return true;
      } catch (err) {
        const msg = mapFirebaseAuthError(err);
        setAuthError(msg);
        notify(msg, 'error');
        return false;
      } finally {
        popupLockRef.current = false;
        signingInFlowRef.current = false;
        setSigningIn(false);
      }
    },
    [notify]
  );

  const signInAdmin = useCallback(
    async (email: string, password: string, _secretPath: string): Promise<boolean> => {
      if (signingIn || popupLockRef.current) return false;
      signingInFlowRef.current = true;
      setSigningIn(true);
      setAuthError(null);
      try {
        const cred = await signInWithEmailAndPassword(auth, email.trim(), password);
        const member = await syncSignedInUserAndAdmin();
        if (!member?.active) {
          const emailLower = (cred.user.email || '').toLowerCase();
          if (BOOTSTRAPPED_OWNER_EMAILS.includes(emailLower) && !cred.user.emailVerified) {
            setUser(toAppUser(cred.user));
            setAdminMember(null);
            setHasAdminClaim(false);
            setServerVerified(false);
            const msg =
              'بريد المدير غير مفعّل بعد داخل Firebase. اضغط "إعادة إرسال رابط التفعيل" وافتح الرابط من بريدك ثم أعد الدخول، أو استخدم زر دخول Google.';
            setAuthError(msg);
            notify(msg, 'info');
            return false;
          }
          await signOut(auth);
          setAdminMember(null);
          setHasAdminClaim(false);
          setServerVerified(false);
          const msg = 'هذا الحساب غير مصرح له بدخول لوحة التحكم.';
          setAuthError(msg);
          notify(msg, 'error');
          return false;
        }
        setUser(toAppUser(cred.user));
        setAdminMember(member);
        setHasAdminClaim(true);
        setServerVerified(true);
        notify('تم تسجيل دخول المدير بنجاح', 'success');
        return true;
      } catch (err) {
        const msg = mapFirebaseAuthError(err);
        setAuthError(msg);
        notify(msg, 'error');
        return false;
      } finally {
        signingInFlowRef.current = false;
        setSigningIn(false);
      }
    },
    [notify, signingIn]
  );

  const signInCustomer = useCallback(
    async (email: string, password: string) => {
      try {
        await signInWithEmailAndPassword(auth, email.trim(), password);
        notify('تم تسجيل الدخول بنجاح', 'success');
        return { ok: true };
      } catch (err) {
        return { ok: false, error: mapFirebaseAuthError(err) };
      }
    },
    [notify]
  );

  const signUpCustomer = useCallback(
    async (fullName: string, email: string, password: string) => {
      if (password.length < 6) {
        return { ok: false, error: 'كلمة المرور يجب أن لا تقل عن 6 أحرف.' };
      }
      try {
        const cred = await createUserWithEmailAndPassword(auth, email.trim(), password);
        if (fullName.trim()) {
          await updateProfile(cred.user, { displayName: fullName.trim() }).catch(() => {});
        }
        notify('تم إنشاء حسابك وتسجيل الدخول بنجاح', 'success');
        return { ok: true, needsConfirmation: false };
      } catch (err) {
        return { ok: false, error: mapFirebaseAuthError(err) };
      }
    },
    [notify]
  );

  const requestPasswordReset = useCallback(
    async (email: string) => {
      try {
        await sendPasswordResetEmail(auth, email.trim());
        notify('تم إرسال رابط إعادة تعيين كلمة المرور إلى بريدك الإلكتروني.', 'success');
        return { ok: true };
      } catch (err) {
        return { ok: false, error: mapFirebaseAuthError(err) };
      }
    },
    [notify]
  );

  const logout = useCallback(async () => {
    await signOut(auth);
    setUser(null);
    setAdminMember(null);
    setHasAdminClaim(false);
    setServerVerified(false);
    setAuthError(null);
    setUnreadUserNotifications(0);
    notify('تم تسجيل الخروج بنجاح', 'info');
  }, [notify]);

  const runInitialSeed = useCallback(async () => {
    if (!user) return;
    const seeded = await initializeStoreIfEmpty({
      uid: user.uid,
      email: user.email,
      displayName: user.displayName,
    });
    if (seeded) {
      notify('تمت تهيئة بيانات المتجر والأقسام (بما فيها شنط هاند ميد) بنجاح', 'success');
      await refreshStorefront();
    } else {
      notify('بيانات المتجر مهيأة بالفعل', 'info');
    }
  }, [notify, refreshStorefront, user]);

  const addToCart = useCallback(
    (newItem: CartItem) => {
      setCart((prev) => {
        const existingIdx = prev.findIndex((i) => i.key === newItem.key);
        if (existingIdx >= 0) {
          const updated = [...prev];
          const nextQty = Math.min(newItem.maxStock, updated[existingIdx].quantity + newItem.quantity);
          updated[existingIdx] = { ...updated[existingIdx], quantity: nextQty };
          return updated;
        }
        return [...prev, newItem];
      });
      setCartOpen(true);
      notify(`تمت إضافة "${newItem.productName}" إلى السلة`, 'success');
    },
    [notify]
  );

  const updateCartQuantity = useCallback((key: string, qty: number) => {
    setCart((prev) =>
      prev
        .map((item) => {
          if (item.key !== key) return item;
          return { ...item, quantity: Math.max(0, Math.min(item.maxStock, qty)) };
        })
        .filter((item) => item.quantity > 0)
    );
  }, []);

  const removeFromCart = useCallback((key: string) => {
    setCart((prev) => prev.filter((item) => item.key !== key));
  }, []);

  const clearCart = useCallback(() => setCart([]), []);

  const cartSubtotal = cart.reduce((sum, item) => sum + item.unitPrice * item.quantity, 0);
  const cartCount = cart.reduce((sum, item) => sum + item.quantity, 0);

  return (
    <StoreContext.Provider
      value={{
        route,
        navigate,
        user,
        authReady,
        adminMember,
        isOwnerAdmin,
        isStaff,
        hasAdminClaim,
        serverVerified,
        hasPermission,
        signInWithGoogle,
        signInAdminGoogle,
        signInAdmin,
        signInCustomer,
        signUpCustomer,
        requestPasswordReset,
        resendVerificationEmail,
        verifyCurrentAdminSession,
        signingIn,
        authError,
        clearAuthError,
        logout,
        unreadUserNotifications,
        setUnreadUserNotifications,
        settings,
        categories,
        banners,
        products,
        shippingRates,
        reviews,
        loadingStore,
        refreshStorefront,
        runInitialSeed,
        cart,
        cartOpen,
        setCartOpen,
        addToCart,
        updateCartQuantity,
        removeFromCart,
        clearCart,
        cartSubtotal,
        cartCount,
        searchQuery,
        setSearchQuery,
        notify,
      }}
    >
      {children}
      {toasts.length > 0 && (
        <div className="fixed bottom-5 left-5 z-50 flex flex-col gap-2 max-w-sm no-print" dir="rtl">
          {toasts.map((t) => (
            <div
              key={t.id}
              className={`px-4 py-3 rounded-lg border text-sm font-medium shadow-lg transition-all ${
                t.type === 'success'
                  ? 'bg-emerald-950 text-emerald-50 border-emerald-800'
                  : t.type === 'error'
                    ? 'bg-red-950 text-red-50 border-red-800'
                    : 'bg-stone-900 text-stone-50 border-stone-700'
              }`}
            >
              {t.text}
            </div>
          ))}
        </div>
      )}
    </StoreContext.Provider>
  );
}

export function useStore() {
  const ctx = useContext(StoreContext);
  if (!ctx) throw new Error('useStore must be used within StoreProvider');
  return ctx;
}
