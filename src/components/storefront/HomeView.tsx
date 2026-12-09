import React, { useEffect, useState } from 'react';
import { ArrowLeft, ShieldCheck, Star, Truck, RefreshCw, CreditCard } from 'lucide-react';
import { useStore } from '../../context/StoreContext';
import { fetchApprovedReviews } from '../../services/storeService';
import { ProductReview } from '../../types/store';
import { ProductCard } from './ProductCard';

export function HomeView() {
  const { navigate, banners, categories, products, loadingStore } = useStore();
  const [activeTab, setActiveTab] = useState<'best' | 'new' | 'featured' | 'offers'>('best');
  const [reviews, setReviews] = useState<ProductReview[]>([]);

  useEffect(() => {
    fetchApprovedReviews().then(setReviews).catch(() => setReviews([]));
  }, []);

  const heroBanner = banners.find((b) => b.placement === 'hero' && b.active);
  const rootCategories = categories.filter((c) => !c.parentId);

  const filteredProducts = products
    .filter((p) => {
      if (activeTab === 'best') return p.bestSeller || p.salesCount > 0;
      if (activeTab === 'new') return p.isNew;
      if (activeTab === 'featured') return p.featured;
      if (activeTab === 'offers') return p.discountPercent > 0;
      return true;
    })
    .slice(0, 8);

  const displayProducts = filteredProducts.length > 0 ? filteredProducts : products.slice(0, 8);

  return (
    <div className="space-y-16">
      {/* 1. Editorial Split Storefront Hero */}
      <section className="max-w-7xl mx-auto px-4 sm:px-6 pt-6 sm:pt-10">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch bg-white border border-stone-200 rounded-2xl overflow-hidden">
          <div className="lg:col-span-5 p-8 sm:p-10 flex flex-col justify-center gap-6">
            <div>
              <p className="text-xs font-semibold text-amber-800 mb-3">
                متجر متكامل · شحن لجميع المحافظات
              </p>
              <h1 className="text-3xl sm:text-4xl font-bold text-stone-900 leading-tight text-balance font-display">
                {heroBanner?.title || 'تشكيلة مختارة بعناية — جودة عالية وتجربة شراء سريعة'}
              </h1>
            </div>
            <p className="text-sm sm:text-base text-stone-600 leading-relaxed">
              {heroBanner?.subtitle ||
                'تسوق الملابس القطنية والإلكترونيات والحقائب ومستلزمات المنزل بأسعار واضحة مع الدفع عند الاستلام أو الإلكتروني.'}
            </p>
            <div className="flex flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={() => navigate(heroBanner?.ctaLink || '/category/all')}
                className="inline-flex items-center gap-2 px-6 py-3 bg-stone-900 text-white text-sm font-semibold rounded-lg hover:bg-stone-800 transition-colors"
              >
                <span>{heroBanner?.ctaText || 'تسوق المنتجات'}</span>
                <ArrowLeft className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => navigate('/track')}
                className="px-5 py-3 border border-stone-300 text-stone-800 text-sm font-semibold rounded-lg hover:bg-stone-50 transition-colors"
              >
                تتبع طلبك
              </button>
            </div>
          </div>

          <div className="lg:col-span-7 min-h-[260px] lg:min-h-[420px] bg-stone-100">
            <img
              src={heroBanner?.imageUrl || '/src/assets/images/hero_modern_commerce_1796748902640.jpg'}
              alt={heroBanner?.title || 'واجهة المتجر'}
              referrerPolicy="no-referrer"
              className="w-full h-full object-cover"
            />
          </div>
        </div>

        {/* Full-width 4-column Trust Strip below Hero */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 mt-6">
          <div className="bg-white border border-stone-200 rounded-xl p-4 flex items-center gap-3">
            <Truck className="w-5 h-5 text-stone-800 shrink-0" />
            <div>
              <p className="text-sm font-semibold text-stone-900">شحن لجميع المحافظات</p>
              <p className="text-xs text-stone-500">توصيل سريع خلال 1–5 أيام</p>
            </div>
          </div>
          <div className="bg-white border border-stone-200 rounded-xl p-4 flex items-center gap-3">
            <CreditCard className="w-5 h-5 text-stone-800 shrink-0" />
            <div>
              <p className="text-sm font-semibold text-stone-900">الدفع عند الاستلام</p>
              <p className="text-xs text-stone-500">مع خيار الدفع الإلكتروني</p>
            </div>
          </div>
          <div className="bg-white border border-stone-200 rounded-xl p-4 flex items-center gap-3">
            <RefreshCw className="w-5 h-5 text-stone-800 shrink-0" />
            <div>
              <p className="text-sm font-semibold text-stone-900">استبدال واسترجاع مرن</p>
              <p className="text-xs text-stone-500">خلال 14 يوماً وفق السياسة</p>
            </div>
          </div>
          <div className="bg-white border border-stone-200 rounded-xl p-4 flex items-center gap-3">
            <ShieldCheck className="w-5 h-5 text-stone-800 shrink-0" />
            <div>
              <p className="text-sm font-semibold text-stone-900">منتجات مراجعة ومعتمدة</p>
              <p className="text-xs text-stone-500">فحص جودة قبل النشر</p>
            </div>
          </div>
        </div>
      </section>

      {/* 2. Dynamic Categories Grid */}
      {rootCategories.length > 0 && (
        <section className="max-w-7xl mx-auto px-4 sm:px-6">
          <div className="flex items-center justify-between mb-6">
            <h2 className="text-2xl font-bold text-stone-900 font-display">تصفح حسب القسم</h2>
            <button
              type="button"
              onClick={() => navigate('/category/all')}
              className="text-sm font-semibold text-stone-700 hover:text-stone-950"
            >
              عرض كل الأقسام
            </button>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-4">
            {rootCategories.map((cat) => (
              <button
                key={cat.id}
                type="button"
                onClick={() => navigate(`/category/${cat.slug}`)}
                className="group text-right bg-white border border-stone-200 rounded-xl p-4 hover:border-stone-400 transition-colors flex flex-col gap-3"
              >
                <div className="aspect-[4/3] w-full rounded-lg bg-stone-100 overflow-hidden">
                  {cat.imageUrl ? (
                    <img
                      src={cat.imageUrl}
                      alt={cat.name}
                      loading="lazy"
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                    />
                  ) : (
                    <div className="w-full h-full flex items-center justify-center bg-gradient-to-br from-stone-100 to-stone-200 text-stone-700 font-bold text-lg font-display">
                      {cat.name.slice(0, 2)}
                    </div>
                  )}
                </div>
                <div>
                  <p className="text-sm font-bold text-stone-900 truncate">{cat.name}</p>
                  {cat.description && (
                    <p className="text-xs text-stone-500 line-clamp-1 mt-0.5">{cat.description}</p>
                  )}
                </div>
              </button>
            ))}
          </div>
        </section>
      )}

      {/* 3. Curated Products Tabs */}
      <section className="max-w-7xl mx-auto px-4 sm:px-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-6">
          <h2 className="text-2xl font-bold text-stone-900 font-display">المنتجات المختارة</h2>

          <div className="inline-flex items-center gap-1 p-1 bg-stone-100 rounded-lg overflow-x-auto">
            {[
              { id: 'best', label: 'الأكثر مبيعاً' },
              { id: 'new', label: 'أحدث المنتجات' },
              { id: 'featured', label: 'المنتجات المميزة' },
              { id: 'offers', label: 'عروض وخصومات' },
            ].map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id as typeof activeTab)}
                className={`px-3.5 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 ${
                  activeTab === tab.id
                    ? 'bg-white text-stone-900 shadow-sm'
                    : 'text-stone-600 hover:text-stone-900'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>

        {loadingStore ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6">
            {[1, 2, 3, 4].map((i) => (
              <div key={i} className="bg-white border border-stone-200 rounded-xl h-80 animate-pulse" />
            ))}
          </div>
        ) : displayProducts.length === 0 ? (
          <div className="bg-white border border-stone-200 rounded-xl p-10 text-center">
            <h3 className="text-lg font-bold text-stone-900 mb-2">لا توجد منتجات منشورة حالياً</h3>
            <p className="text-sm text-stone-600 max-w-md mx-auto mb-6">
              يظهر في المتجر فقط المنتجات المعتمدة والمنشورة من لوحة تحكم المدير.
            </p>
            <div className="flex items-center justify-center gap-3">
              <button
                type="button"
                onClick={() => navigate('/category/all')}
                className="px-5 py-2.5 bg-stone-900 text-white text-sm font-semibold rounded-lg hover:bg-stone-800"
              >
                تصفح الأقسام
              </button>
            </div>
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6">
            {displayProducts.map((product) => (
              <ProductCard key={product.id} product={product} />
            ))}
          </div>
        )}
      </section>

      {/* 4. Verified Customer Reviews */}
      {reviews.length > 0 && (
        <section className="max-w-7xl mx-auto px-4 sm:px-6">
          <div className="bg-white border border-stone-200 rounded-2xl p-8">
            <h2 className="text-xl font-bold text-stone-900 mb-6 font-display">آراء عملائنا</h2>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
              {reviews.slice(0, 3).map((rev) => (
                <div key={rev.id} className="border border-stone-100 bg-stone-50 rounded-xl p-5">
                  <div className="flex items-center gap-1 text-amber-600 mb-3">
                    {Array.from({ length: rev.rating }).map((_, idx) => (
                      <Star key={idx} className="w-4 h-4 fill-current" />
                    ))}
                  </div>
                  <p className="text-sm text-stone-700 leading-relaxed mb-4">{rev.comment}</p>
                  <p className="text-xs font-semibold text-stone-900">{rev.customerName}</p>
                </div>
              ))}
            </div>
          </div>
        </section>
      )}
    </div>
  );
}
