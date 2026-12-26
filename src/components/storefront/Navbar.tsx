import React, { useState } from 'react';
import { Menu, Search, Shield, ShoppingBag, User, X } from 'lucide-react';
import { useStore } from '../../context/StoreContext';

export function Navbar() {
  const {
    route,
    navigate,
    settings,
    categories,
    banners,
    cartCount,
    setCartOpen,
    searchQuery,
    setSearchQuery,
    user,
    unreadUserNotifications,
  } = useStore();

  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [promoDismissed, setPromoDismissed] = useState(false);

  const promoBanner = banners.find((b) => b.placement === 'promo' && b.active);
  const rootCategories = categories.filter((c) => !c.parentId);

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setSearchOpen(false);
    navigate('/category/all');
  };

  return (
    <div className="sticky top-0 z-40 no-print">
      {promoBanner && !promoDismissed && (
        <div className="bg-stone-900 text-stone-100 text-xs py-2 px-4 flex items-center justify-between gap-4">
          <div className="flex-1 text-center truncate">
            <span className="font-semibold">{promoBanner.title}</span>
            {promoBanner.subtitle && (
              <span className="hidden sm:inline text-stone-300"> — {promoBanner.subtitle}</span>
            )}
          </div>
          <button
            type="button"
            onClick={() => setPromoDismissed(true)}
            aria-label="إغلاق الشريط الترويجي"
            className="text-stone-400 hover:text-white shrink-0"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      <header className="bg-white/95 backdrop-blur border-b border-stone-200">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-4 md:gap-8">
          {/* Zone 1: Single-element Brand Wordmark + Mobile Menu Trigger */}
          <div className="flex items-center gap-3 shrink-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="فتح القائمة الجانبية"
              className="p-2 -mr-2 text-stone-700 hover:text-stone-900 rounded-lg hover:bg-stone-100 transition-colors"
            >
              <Menu className="w-5 h-5" />
            </button>
            <button
              type="button"
              onClick={() => navigate('/')}
              className="text-xl font-bold tracking-tight text-stone-900 whitespace-nowrap shrink-0 font-display"
            >
              {settings.storeName}
            </button>
          </div>

          {/* Zone 2: Clean Single-Line Nav Links */}
          <nav className="hidden md:flex items-center gap-6 text-sm font-medium text-stone-600">
            <button
              type="button"
              onClick={() => navigate('/')}
              className={`whitespace-nowrap shrink-0 hover:text-stone-900 transition-colors ${
                route === '/' ? 'text-stone-900 font-semibold' : ''
              }`}
            >
              الرئيسية
            </button>
            <button
              type="button"
              onClick={() => {
                setSearchQuery('');
                navigate('/category/all');
              }}
              className={`whitespace-nowrap shrink-0 hover:text-stone-900 transition-colors ${
                route.startsWith('/category') ? 'text-stone-900 font-semibold' : ''
              }`}
            >
              المنتجات
            </button>
            <button
              type="button"
              onClick={() => navigate('/track')}
              className={`whitespace-nowrap shrink-0 hover:text-stone-900 transition-colors ${
                route === '/track' ? 'text-stone-900 font-semibold' : ''
              }`}
            >
              تتبع طلبك
            </button>
            <button
              type="button"
              onClick={() => navigate('/contact')}
              className={`whitespace-nowrap shrink-0 hover:text-stone-900 transition-colors ${
                route === '/contact' ? 'text-stone-900 font-semibold' : ''
              }`}
            >
              تواصل معنا
            </button>
          </nav>

          {/* Zone 3: Search Trigger + Primary Cart Action */}
          <div className="flex items-center gap-3 shrink-0">
            <button
              type="button"
              onClick={() => setSearchOpen((v) => !v)}
              aria-label="بحث سريع"
              className="p-2 text-stone-600 hover:text-stone-900 transition-colors"
            >
              <Search className="w-5 h-5" />
            </button>

            <button
              type="button"
              onClick={() => navigate('/account')}
              aria-label={user ? 'حسابي' : 'تسجيل الدخول'}
              className="relative p-2 text-stone-600 hover:text-stone-900 transition-colors"
            >
              <User className="w-5 h-5" />
              {unreadUserNotifications > 0 && (
                <span className="absolute top-0.5 right-0.5 w-4 h-4 rounded-full bg-red-600 text-white text-[10px] font-bold flex items-center justify-center font-mono-num">
                  {unreadUserNotifications > 9 ? '9+' : unreadUserNotifications}
                </span>
              )}
            </button>

            <button
              type="button"
              onClick={() => setCartOpen(true)}
              className="inline-flex items-center gap-2 px-4 py-2 bg-stone-900 text-white text-sm font-semibold rounded-lg hover:bg-stone-800 transition-colors whitespace-nowrap shrink-0"
            >
              <ShoppingBag className="w-4 h-4" />
              <span>السلة</span>
              <span className="font-mono-num text-xs bg-white/15 px-1.5 py-0.5 rounded">
                {cartCount}
              </span>
            </button>
          </div>
        </div>

        {/* Fast Search Bar Expandable */}
        {searchOpen && (
          <div className="border-t border-stone-100 bg-stone-50 px-4 sm:px-6 py-3">
            <form onSubmit={handleSearchSubmit} className="max-w-3xl mx-auto flex items-center gap-2">
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="ابحث باسم القطعة أو الخامة أو المقاس أو رمز SKU..."
                autoFocus
                className="flex-1 bg-white border border-stone-300 rounded-lg px-4 py-2 text-sm text-stone-900 focus:outline-none focus:border-stone-900"
              />
              <button
                type="submit"
                className="px-5 py-2 bg-stone-900 text-white text-sm font-semibold rounded-lg hover:bg-stone-800 whitespace-nowrap shrink-0"
              >
                بحث
              </button>
              <button
                type="button"
                onClick={() => setSearchOpen(false)}
                className="p-2 text-stone-500 hover:text-stone-900"
                aria-label="إغلاق البحث"
              >
                <X className="w-4 h-4" />
              </button>
            </form>
          </div>
        )}
      </header>

      {/* Side Navigation Drawer */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 flex">
          <div
            className="fixed inset-0 bg-black/40"
            onClick={() => setMobileMenuOpen(false)}
          />
          <aside className="relative w-72 max-w-[85vw] bg-white h-full p-6 overflow-y-auto flex flex-col gap-6 shadow-2xl">
            <div className="flex items-center justify-between border-b border-stone-200 pb-4">
              <span className="font-bold text-lg font-display text-stone-900">
                {settings.storeName}
              </span>
              <button
                type="button"
                onClick={() => setMobileMenuOpen(false)}
                className="p-1 text-stone-500 hover:text-stone-900"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="flex flex-col gap-3 text-sm font-medium text-stone-800">
              <button
                type="button"
                onClick={() => {
                  navigate('/');
                  setMobileMenuOpen(false);
                }}
                className="text-right py-1.5 hover:text-stone-950"
              >
                الرئيسية
              </button>
              <button
                type="button"
                onClick={() => {
                  setSearchQuery('');
                  navigate('/category/all');
                  setMobileMenuOpen(false);
                }}
                className="text-right py-1.5 hover:text-stone-950"
              >
                جميع المنتجات
              </button>
              <button
                type="button"
                onClick={() => {
                  navigate('/track');
                  setMobileMenuOpen(false);
                }}
                className="text-right py-1.5 hover:text-stone-950"
              >
                تتبع طلبك
              </button>
              <button
                type="button"
                onClick={() => {
                  navigate('/account');
                  setMobileMenuOpen(false);
                }}
                className="text-right py-1.5 hover:text-stone-950 flex items-center justify-between"
              >
                <span>{user ? 'حسابي وطلباتي' : 'تسجيل الدخول / حساب جديد'}</span>
                {unreadUserNotifications > 0 && (
                  <span className="font-mono-num text-xs px-1.5 py-0.5 rounded bg-red-600 text-white">
                    {unreadUserNotifications}
                  </span>
                )}
              </button>
              <button
                type="button"
                onClick={() => {
                  navigate('/contact');
                  setMobileMenuOpen(false);
                }}
                className="text-right py-1.5 hover:text-stone-950"
              >
                تواصل معنا
              </button>
            </div>

            {rootCategories.length > 0 && (
              <div className="border-t border-stone-200 pt-4">
                <p className="text-xs font-semibold text-stone-500 mb-3">الأقسام</p>
                <div className="flex flex-col gap-2.5 text-sm text-stone-700">
                  {rootCategories.map((cat) => (
                    <button
                      key={cat.id}
                      type="button"
                      onClick={() => {
                        navigate(`/category/${cat.slug}`);
                        setMobileMenuOpen(false);
                      }}
                      className="text-right py-1 hover:text-stone-950"
                    >
                      {cat.name}
                    </button>
                  ))}
                </div>
              </div>
            )}

            <div className="mt-auto border-t border-stone-200 pt-4">
              <button
                type="button"
                onClick={() => {
                  navigate('/admin');
                  setMobileMenuOpen(false);
                }}
                className="w-full flex items-center gap-2.5 px-3.5 py-2.5 rounded-lg bg-stone-900 text-white text-sm font-semibold hover:bg-stone-800 transition-colors"
              >
                <Shield className="w-4 h-4 shrink-0" />
                <span>لوحة التحكم</span>
              </button>
            </div>
          </aside>
        </div>
      )}
    </div>
  );
}
