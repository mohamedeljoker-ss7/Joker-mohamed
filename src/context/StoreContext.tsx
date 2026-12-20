import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import {
  getRedirectResult,
  onAuthStateChanged,
  signInWithEmailAndPassword,
  signInWithPopup,
  signInWithRedirect,
  signOut,
  User,
} from 'firebase/auth';
import { auth, googleProvider } from '../firebase';
import {
  DEFAULT_STORE_SETTINGS,
  fetchStorefrontBundle,
  initializeStoreIfEmpty,
  migrateStoreToApparelOnly,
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

export const OWNER_ADMIN_EMAIL = 'mhmdbdaltwabalsdawyaljwkr@gmail.com';

interface ToastMessage {
  id: number;
  text: string;
  type: 'success' | 'error' | 'info';
}

interface StoreContextValue {
  route: string;
  navigate: (to: string) => void;
  user: User | null;
  authReady: boolean;
  adminMember: AdminMember | null;
  isOwnerAdmin: boolean;
  isStaff: boolean;
  hasAdminClaim: boolean;
  serverVerified: boolean;
  hasPermission: (perm: string) => boolean;
  signInWithGoogle: (adminPath?: string) => Promise<boolean>;
  signInAdmin: (email: string, password: string, secretPath: string) => Promise<boolean>;
  verifyCurrentAdminSession: (secretPath: string) => Promise<boolean>;
  signingIn: boolean;
  authError: string | null;
  clearAuthError: () => void;
  logout: () => Promise<void>;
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

export function StoreProvider({ children }: { children: React.ReactNode }) {
  const [route, setRoute] = useState<string>(() => window.location.pathname || '/');
  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [adminMember, setAdminMember] = useState<AdminMember | null>(null);
  const [hasAdminClaim, setHasAdminClaim] = useState(false);
  const [serverVerified, setServerVerified] = useState(false);
  const [signingIn, setSigningIn] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const signingInFlowRef = useRef(false);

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
    refreshStorefront();
  }, [refreshStorefront]);

  useEffect(() => {
    getRedirectResult(auth)
      .then(async (result) => {
        if (!result?.user) return;
        const email = (result.user.email || '').trim().toLowerCase();
        const tokenResult = await result.user.getIdTokenResult(true);
        const claimAdmin =
          tokenResult.claims.admin === true || tokenResult.claims.role === 'owner_admin';
        const isPrimaryOwner =
          Boolean(result.user.emailVerified) && email === OWNER_ADMIN_EMAIL;
        if (!claimAdmin && !isPrimaryOwner) {
          await signOut(auth);
          setAuthError(
            `الحساب (${result.user.email || 'غير معروف'}) غير مصرح له. يرجى تسجيل الدخول بحساب المدير المصرح له.`
          );
        }
      })
      .catch(() => {
        // ignore empty/no-op redirect checks
      });

    const unsub = onAuthStateChanged(auth, async (firebaseUser) => {
      setUser(firebaseUser);
      if (!signingInFlowRef.current) {
        setServerVerified(false);
      }
      if (firebaseUser) {
        try {
          const tokenResult = await firebaseUser.getIdTokenResult();
          const claimAdmin =
            tokenResult.claims.admin === true || tokenResult.claims.role === 'owner_admin';
          const isPrimaryOwner =
            Boolean(firebaseUser.emailVerified) &&
            (firebaseUser.email || '').trim().toLowerCase() === OWNER_ADMIN_EMAIL;
          const authorizedAdmin = claimAdmin || isPrimaryOwner;
          setHasAdminClaim(authorizedAdmin);

          if (authorizedAdmin && !signingInFlowRef.current) {
            const member = await syncSignedInUserAndAdmin();
            setAdminMember(member);
            if (firebaseUser.email) {
              const actor = {
                uid: firebaseUser.uid,
                email: firebaseUser.email,
                displayName: firebaseUser.displayName || 'المدير الرئيسي',
              };
              const [seeded, migrated] = await Promise.all([
                initializeStoreIfEmpty(actor).catch(() => false),
                migrateStoreToApparelOnly(actor).catch(() => false),
              ]);
              if (seeded || migrated) {
                await refreshStorefront();
              }
            }
          } else if (!authorizedAdmin) {
            setAdminMember(null);
          }
        } catch {
          setHasAdminClaim(false);
          setAdminMember(null);
        }
      } else {
        setHasAdminClaim(false);
        setAdminMember(null);
      }
      setAuthReady(true);
    });
    return unsub;
  }, [refreshStorefront]);

  const isOwnerAdmin = Boolean(
    user &&
      (hasAdminClaim ||
        (user.emailVerified && adminMember?.active && adminMember.role === 'owner_admin'))
  );

  const isStaff = Boolean(isOwnerAdmin || (user && user.emailVerified && adminMember?.active));

  const hasPermission = useCallback(
    (perm: string) => {
      if (isOwnerAdmin) return true;
      if (!isStaff || !adminMember) return false;
      return adminMember.permissions.includes(perm);
    },
    [isOwnerAdmin, isStaff, adminMember]
  );

  const clearAuthError = useCallback(() => {
    setAuthError(null);
  }, []);

  const verifyCurrentAdminSession = useCallback(
    async (secretPath: string): Promise<boolean> => {
      if (signingInFlowRef.current) return false;
      const current = auth.currentUser;
      if (!current) {
        setServerVerified(false);
        return false;
      }
      try {
        const tokenResult = await current.getIdTokenResult(false);
        const claimAdmin =
          tokenResult.claims.admin === true || tokenResult.claims.role === 'owner_admin';
        const isPrimaryOwner =
          Boolean(current.emailVerified) &&
          (current.email || '').trim().toLowerCase() === OWNER_ADMIN_EMAIL;
        const authorizedAdmin = claimAdmin || isPrimaryOwner;
        setHasAdminClaim(authorizedAdmin);

        if (!authorizedAdmin) {
          setServerVerified(false);
          setAuthError(
            `الحساب الحالي (${current.email || 'غير معروف'}) غير مصرح له بدخول لوحة التحكم. الدخول مخصص لحساب المدير المصرح له.`
          );
          return false;
        }

        const res = await fetch('/api/admin/verify-session', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${tokenResult.token}`,
          },
          body: JSON.stringify({ path: secretPath }),
        });

        const payload = (await res.json().catch(() => ({}))) as {
          authorized?: boolean;
          error?: string;
        };

        if (!res.ok || !payload.authorized) {
          setServerVerified(false);
          setAuthError(
            payload.error || 'تعذر التحقق من صلاحية المدير على الخادم.'
          );
          return false;
        }

        setServerVerified(true);
        setAuthError(null);
        return true;
      } catch {
        setServerVerified(false);
        setAuthError('تعذر الاتصال بخادم التحقق من الجلسة الإدارية.');
        return false;
      }
    },
    []
  );

  const signInWithGoogle = useCallback(
    async (adminPath = '/admin'): Promise<boolean> => {
      if (signingIn) return false;
      signingInFlowRef.current = true;
      setSigningIn(true);
      setAuthError(null);

      try {
        const userCredential = await signInWithPopup(auth, googleProvider);
        const tokenResult = await userCredential.user.getIdTokenResult(false);
        const claimAdmin =
          tokenResult.claims.admin === true || tokenResult.claims.role === 'owner_admin';
        const isPrimaryOwner =
          Boolean(userCredential.user.emailVerified) &&
          (userCredential.user.email || '').trim().toLowerCase() === OWNER_ADMIN_EMAIL;

        if (!claimAdmin && !isPrimaryOwner) {
          await signOut(auth);
          setHasAdminClaim(false);
          setServerVerified(false);
          setAdminMember(null);
          const msg = `الحساب (${userCredential.user.email || 'غير معروف'}) غير مصرح له. يرجى تسجيل الدخول بحساب المدير المصرح له.`;
          setAuthError(msg);
          notify(msg, 'error');
          return false;
        }

        const sessionRes = await fetch('/api/admin/verify-session', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${tokenResult.token}`,
          },
          body: JSON.stringify({ path: adminPath }),
        });

        const sessionData = (await sessionRes.json().catch(() => ({}))) as {
          authorized?: boolean;
          error?: string;
        };

        if (!sessionRes.ok || !sessionData.authorized) {
          await signOut(auth);
          setHasAdminClaim(false);
          setServerVerified(false);
          setAdminMember(null);
          const msg = sessionData.error || 'فشل التحقق من جلسة المدير على الخادم.';
          setAuthError(msg);
          notify(msg, 'error');
          return false;
        }

        setHasAdminClaim(true);
        setServerVerified(true);

        const member = await syncSignedInUserAndAdmin();
        setAdminMember(member);

        if (userCredential.user.email) {
          const actor = {
            uid: userCredential.user.uid,
            email: userCredential.user.email,
            displayName: userCredential.user.displayName || 'المدير الرئيسي',
          };
          void Promise.all([
            initializeStoreIfEmpty(actor).catch(() => false),
            migrateStoreToApparelOnly(actor).catch(() => false),
          ])
            .then(([seeded, migrated]) => {
              if (seeded || migrated) {
                return refreshStorefront();
              }
              return undefined;
            })
            .catch(() => undefined);
        }

        notify('تم تسجيل دخول المدير بنجاح', 'success');
        return true;
      } catch (error) {
        const code =
          typeof error === 'object' && error !== null && 'code' in error
            ? String((error as { code?: unknown }).code || '')
            : '';
        console.warn('Google sign-in error:', code, error);

        const inIframe = typeof window !== 'undefined' && window.self !== window.top;
        if (
          !inIframe &&
          (code === 'auth/popup-blocked' ||
            code === 'auth/operation-not-supported-in-this-environment')
        ) {
          try {
            await signInWithRedirect(auth, googleProvider);
            return false;
          } catch {
            // fall through to message
          }
        }

        let message = code
          ? `تعذر إتمام تسجيل الدخول بحساب Google (${code}). يرجى المحاولة مرة أخرى.`
          : 'تعذر إتمام تسجيل الدخول بحساب Google. يرجى المحاولة مرة أخرى.';
        if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') {
          message = 'تم إغلاق نافذة تسجيل الدخول قبل إتمام العملية.';
        } else if (code === 'auth/popup-blocked') {
          message = inIframe
            ? 'قام المتصفح بحظر النافذة المنبثقة داخل المعاينة. اضغط على «فتح لوحة التحكم في نافذة جديدة» بالأسفل ثم سجل الدخول.'
            : 'قام المتصفح بحظر النافذة المنبثقة. يرجى السماح بالنوافذ المنبثقة والمحاولة مرة أخرى.';
        } else if (code === 'auth/unauthorized-domain') {
          message = 'هذا النطاق غير مضاف في Authorized domains داخل Firebase Authentication.';
        } else if (code === 'auth/network-request-failed') {
          message = 'تعذر الاتصال بخدمة تسجيل الدخول. تحقق من اتصالك بالإنترنت أو افتح لوحة التحكم في نافذة جديدة.';
        }

        setAuthError(message);
        notify(message, 'error');
        return false;
      } finally {
        signingInFlowRef.current = false;
        setSigningIn(false);
      }
    },
    [notify, refreshStorefront, signingIn]
  );

  const signInAdmin = useCallback(
    async (email: string, password: string, secretPath: string): Promise<boolean> => {
      if (signingIn) return false;
      const cleanEmail = email.trim();
      if (!cleanEmail || !password) {
        const msg = 'يرجى إدخال البريد الإلكتروني وكلمة المرور.';
        setAuthError(msg);
        return false;
      }

      signingInFlowRef.current = true;
      setSigningIn(true);
      setAuthError(null);

      try {
        const credCheckRes = await fetch('/api/admin/verify-credentials', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ email: cleanEmail, password, path: secretPath }),
        });

        const credCheckData = (await credCheckRes.json().catch(() => ({}))) as {
          ok?: boolean;
          error?: string;
        };

        if (!credCheckRes.ok || !credCheckData.ok) {
          const msg = credCheckData.error || 'بيانات الدخول غير صحيحة.';
          setAuthError(msg);
          notify(msg, 'error');
          return false;
        }

        const userCredential = await signInWithEmailAndPassword(auth, cleanEmail, password);
        const tokenResult = await userCredential.user.getIdTokenResult(true);
        const claimAdmin =
          tokenResult.claims.admin === true || tokenResult.claims.role === 'owner_admin';
        const isPrimaryOwner =
          Boolean(userCredential.user.emailVerified) &&
          (userCredential.user.email || '').trim().toLowerCase() === OWNER_ADMIN_EMAIL;

        if (!claimAdmin && !isPrimaryOwner) {
          await signOut(auth);
          setHasAdminClaim(false);
          setServerVerified(false);
          setAdminMember(null);
          const msg =
            'هذا الحساب لا يملك صلاحية المدير.';
          setAuthError(msg);
          notify(msg, 'error');
          return false;
        }

        const sessionRes = await fetch('/api/admin/verify-session', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${tokenResult.token}`,
          },
          body: JSON.stringify({ path: secretPath }),
        });

        const sessionData = (await sessionRes.json().catch(() => ({}))) as {
          authorized?: boolean;
          error?: string;
        };

        if (!sessionRes.ok || !sessionData.authorized) {
          await signOut(auth);
          setHasAdminClaim(false);
          setServerVerified(false);
          setAdminMember(null);
          const msg = sessionData.error || 'فشل التحقق من جلسة المدير.';
          setAuthError(msg);
          notify(msg, 'error');
          return false;
        }

        setHasAdminClaim(true);
        setServerVerified(true);

        const member = await syncSignedInUserAndAdmin();
        setAdminMember(member);

        if (userCredential.user.email) {
          const actor = {
            uid: userCredential.user.uid,
            email: userCredential.user.email,
            displayName: userCredential.user.displayName || 'المدير الرئيسي',
          };
          const [seeded, migrated] = await Promise.all([
            initializeStoreIfEmpty(actor).catch(() => false),
            migrateStoreToApparelOnly(actor).catch(() => false),
          ]);
          if (seeded || migrated) {
            await refreshStorefront();
          }
        }

        notify('تم تسجيل دخول المدير بنجاح', 'success');
        return true;
      } catch (error) {
        const code =
          typeof error === 'object' && error !== null && 'code' in error
            ? String((error as { code?: unknown }).code || '')
            : '';

        let message = 'تعذر إتمام تسجيل الدخول. يرجى التحقق من البيانات والمحاولة مرة أخرى.';
        if (
          code === 'auth/invalid-credential' ||
          code === 'auth/wrong-password' ||
          code === 'auth/user-not-found' ||
          code === 'auth/invalid-email'
        ) {
          message = 'البريد الإلكتروني أو كلمة المرور غير صحيحة في Firebase Authentication.';
        } else if (code === 'auth/user-disabled') {
          message = 'تم تعطيل هذا الحساب في Firebase Authentication.';
        } else if (code === 'auth/too-many-requests') {
          message = 'تم حظر المحاولات مؤقتاً لكثرة الطلبات الفاشلة. يرجى المحاولة لاحقاً.';
        } else if (code === 'auth/operation-not-allowed') {
          message =
            'تسجيل الدخول بالبريد الإلكتروني وكلمة المرور غير مفعل بعد في Firebase Console (Authentication → Sign-in method → Email/Password).';
        } else if (code === 'auth/network-request-failed') {
          message = 'تعذر الاتصال بخدمة Firebase Authentication. تحقق من اتصال الإنترنت.';
        }

        setAuthError(message);
        notify(message, 'error');
        return false;
      } finally {
        signingInFlowRef.current = false;
        setSigningIn(false);
      }
    },
    [notify, refreshStorefront, signingIn]
  );

  const logout = useCallback(async () => {
    try {
      await signOut(auth);
      setAdminMember(null);
      setHasAdminClaim(false);
      setServerVerified(false);
      setAuthError(null);
      notify('تم تسجيل الخروج بنجاح', 'info');
    } catch {
      notify('حدث خطأ أثناء تسجيل الخروج. يرجى المحاولة مرة أخرى.', 'error');
    }
  }, [notify]);

  const runInitialSeed = useCallback(async () => {
    if (!user || !user.email) return;
    const actor = {
      uid: user.uid,
      email: user.email,
      displayName: user.displayName || 'المدير الرئيسي',
    };
    const [seeded, migrated] = await Promise.all([
      initializeStoreIfEmpty(actor),
      migrateStoreToApparelOnly(actor),
    ]);
    if (seeded || migrated) {
      notify('تمت تهيئة وتحديث متجر الملابس والأقسام والمقاسات بنجاح', 'success');
      await refreshStorefront();
    } else {
      notify('بيانات متجر الملابس مهيأة بالفعل', 'info');
    }
  }, [user, notify, refreshStorefront]);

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
          const clamped = Math.max(0, Math.min(item.maxStock, qty));
          return { ...item, quantity: clamped };
        })
        .filter((item) => item.quantity > 0)
    );
  }, []);

  const removeFromCart = useCallback((key: string) => {
    setCart((prev) => prev.filter((item) => item.key !== key));
  }, []);

  const clearCart = useCallback(() => {
    setCart([]);
  }, []);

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
        signInAdmin,
        verifyCurrentAdminSession,
        signingIn,
        authError,
        clearAuthError,
        logout,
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
      {/* Clean floating toast alerts */}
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
