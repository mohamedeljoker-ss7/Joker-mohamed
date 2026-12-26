import React, { useEffect, useState } from 'react';
import { ErrorBoundary } from './components/ErrorBoundary';
import { AdminLayout } from './components/admin/AdminLayout';
import { AccountView } from './components/storefront/AccountView';
import { CartDrawer } from './components/storefront/CartDrawer';
import { CategoryCatalogView } from './components/storefront/CategoryCatalogView';
import { CheckoutView } from './components/storefront/CheckoutView';
import { Footer } from './components/storefront/Footer';
import { HomeView } from './components/storefront/HomeView';
import { Navbar } from './components/storefront/Navbar';
import { OrderSuccessView } from './components/storefront/OrderSuccessView';
import { OrderTrackingView } from './components/storefront/OrderTrackingView';
import { ProductDetailView } from './components/storefront/ProductDetailView';
import {
  ContactView,
  NotFoundView,
  PaymentReturnView,
  PolicyView,
} from './components/storefront/StaticPages';
import { StoreProvider, useStore } from './context/StoreContext';

function isKnownStorefrontPath(path: string): boolean {
  return (
    path === '/' ||
    path.startsWith('/category/') ||
    path.startsWith('/product/') ||
    path === '/checkout' ||
    path.startsWith('/order-success/') ||
    path === '/track' ||
    path === '/account' ||
    path === '/contact' ||
    path === '/policies/returns' ||
    path === '/policies/privacy' ||
    path === '/policies/terms' ||
    path === '/payment-return'
  );
}

function AppRouter() {
  const { route } = useStore();
  const path = route.split('?')[0].replace(/\/+$/, '') || '/';
  const knownStorefront = isKnownStorefrontPath(path);

  const isDirectAdminRoute = path === '/admin';
  const skipAdminProbe = knownStorefront || isDirectAdminRoute;

  const [adminRouteCheckedPath, setAdminRouteCheckedPath] = useState<string | null>(null);
  const [isSecretAdminRoute, setIsSecretAdminRoute] = useState(false);

  useEffect(() => {
    if (skipAdminProbe) {
      setIsSecretAdminRoute(false);
      setAdminRouteCheckedPath(path);
      return;
    }

    let cancelled = false;
    setAdminRouteCheckedPath(null);
    fetch(`/api/admin/route-access?path=${encodeURIComponent(path)}`)
      .then((res) => res.json())
      .then((data: { authorizedPath?: boolean }) => {
        if (!cancelled) {
          setIsSecretAdminRoute(Boolean(data?.authorizedPath));
          setAdminRouteCheckedPath(path);
        }
      })
      .catch(() => {
        if (!cancelled) {
          setIsSecretAdminRoute(false);
          setAdminRouteCheckedPath(path);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [path, skipAdminProbe]);

  if (!skipAdminProbe && adminRouteCheckedPath !== path) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#FAFAF9]" dir="rtl">
        <div className="w-6 h-6 border-2 border-stone-300 border-t-stone-900 rounded-full animate-spin" />
      </div>
    );
  }

  if (isDirectAdminRoute || (!knownStorefront && isSecretAdminRoute)) {
    return <AdminLayout secretPath={path} />;
  }

  let content: React.ReactNode;
  if (path === '/') {
    content = <HomeView />;
  } else if (path.startsWith('/category/')) {
    const slug = decodeURIComponent(path.replace('/category/', ''));
    content = <CategoryCatalogView slug={slug} />;
  } else if (path.startsWith('/product/')) {
    const slug = decodeURIComponent(path.replace('/product/', ''));
    content = <ProductDetailView slug={slug} />;
  } else if (path === '/checkout') {
    content = <CheckoutView />;
  } else if (path.startsWith('/order-success/')) {
    const orderNumber = decodeURIComponent(path.replace('/order-success/', ''));
    content = <OrderSuccessView orderNumber={orderNumber} />;
  } else if (path === '/track') {
    content = <OrderTrackingView />;
  } else if (path === '/account') {
    content = <AccountView />;
  } else if (path === '/contact') {
    content = <ContactView />;
  } else if (path === '/policies/returns') {
    content = <PolicyView type="returns" />;
  } else if (path === '/policies/privacy') {
    content = <PolicyView type="privacy" />;
  } else if (path === '/policies/terms') {
    content = <PolicyView type="terms" />;
  } else if (path === '/payment-return') {
    content = <PaymentReturnView />;
  } else {
    content = <NotFoundView />;
  }

  return (
    <div className="min-h-screen flex flex-col bg-[#FAFAF9]">
      <Navbar />
      <main className="flex-1">{content}</main>
      <Footer />
      <CartDrawer />
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <StoreProvider>
        <AppRouter />
      </StoreProvider>
    </ErrorBoundary>
  );
}
