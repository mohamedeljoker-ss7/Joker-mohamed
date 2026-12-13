import React from 'react';
import { ErrorBoundary } from './components/ErrorBoundary';
import { AdminLayout } from './components/admin/AdminLayout';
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

function AppRouter() {
  const { route } = useStore();
  const path = route.split('?')[0].replace(/\/+$/, '') || '/';

  if (path === '/admin/login') {
    return <AdminLayout mode="login" secretPath="/admin/login" />;
  }

  if (path === '/admin') {
    return <AdminLayout mode="dashboard" secretPath="/admin" />;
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
