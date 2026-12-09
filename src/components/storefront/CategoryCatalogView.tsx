import React, { useMemo, useState } from 'react';
import { Search } from 'lucide-react';
import { useStore } from '../../context/StoreContext';
import { ProductCard } from './ProductCard';

export function CategoryCatalogView({ slug }: { slug: string }) {
  const { products, categories, searchQuery, setSearchQuery, navigate } = useStore();
  const [sortBy, setSortBy] = useState<'newest' | 'best' | 'price_asc' | 'price_desc'>('best');
  const [onlyDiscounted, setOnlyDiscounted] = useState(slug === 'offers');

  const activeCategory = categories.find((c) => c.slug === slug);
  const rootCategories = categories.filter((c) => !c.parentId);
  const subCategories = activeCategory
    ? categories.filter((c) => c.parentId === activeCategory.id)
    : [];

  const filtered = useMemo(() => {
    let list = [...products];

    if (slug !== 'all' && slug !== 'offers' && activeCategory) {
      const childIds = categories
        .filter((c) => c.parentId === activeCategory.id)
        .map((c) => c.id);
      list = list.filter(
        (p) =>
          p.categoryId === activeCategory.id ||
          p.subCategoryId === activeCategory.id ||
          childIds.includes(p.categoryId)
      );
    }

    if (onlyDiscounted) {
      list = list.filter((p) => p.discountPercent > 0);
    }

    const q = searchQuery.trim().toLowerCase();
    if (q) {
      list = list.filter(
        (p) =>
          p.name.toLowerCase().includes(q) ||
          (p.nameEn || '').toLowerCase().includes(q) ||
          p.shortDescription.toLowerCase().includes(q) ||
          p.sku.toLowerCase().includes(q)
      );
    }

    if (sortBy === 'best') list.sort((a, b) => (b.salesCount || 0) - (a.salesCount || 0));
    if (sortBy === 'price_asc') list.sort((a, b) => a.salePrice - b.salePrice);
    if (sortBy === 'price_desc') list.sort((a, b) => b.salePrice - a.salePrice);
    if (sortBy === 'newest') list.sort((a, b) => Number(b.isNew) - Number(a.isNew));

    return list;
  }, [products, categories, slug, activeCategory, onlyDiscounted, searchQuery, sortBy]);

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 py-8 space-y-8">
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 border-b border-stone-200 pb-6">
        <div>
          <p className="text-xs text-stone-500 mb-1">
            المتجر · {activeCategory ? activeCategory.name : slug === 'offers' ? 'العروض والخصومات' : 'جميع المنتجات'}
          </p>
          <h1 className="text-2xl sm:text-3xl font-bold text-stone-900 font-display">
            {activeCategory ? activeCategory.name : slug === 'offers' ? 'العروض والخصومات' : 'كل المنتجات'}
          </h1>
          {activeCategory?.description && (
            <p className="text-sm text-stone-600 mt-1">{activeCategory.description}</p>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <div className="relative">
            <Search className="w-4 h-4 text-stone-400 absolute right-3 top-1/2 -translate-y-1/2" />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="ابحث داخل المنتجات..."
              className="bg-white border border-stone-300 rounded-lg pr-9 pl-3 py-2 text-sm text-stone-900 w-56 focus:outline-none focus:border-stone-900"
            />
          </div>

          <select
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value as typeof sortBy)}
            className="bg-white border border-stone-300 rounded-lg px-3 py-2 text-sm text-stone-800 focus:outline-none focus:border-stone-900"
          >
            <option value="best">الأكثر مبيعاً</option>
            <option value="newest">الأحدث</option>
            <option value="price_asc">السعر: من الأقل للأعلى</option>
            <option value="price_desc">السعر: من الأعلى للأقل</option>
          </select>

          <button
            type="button"
            onClick={() => setOnlyDiscounted((v) => !v)}
            className={`px-3.5 py-2 rounded-lg text-xs font-semibold border transition-colors ${
              onlyDiscounted
                ? 'bg-stone-900 text-white border-stone-900'
                : 'bg-white text-stone-700 border-stone-300 hover:bg-stone-50'
            }`}
          >
            العروض فقط
          </button>
        </div>
      </div>

      {/* Category Filter Bar */}
      <div className="flex items-center gap-2 overflow-x-auto pb-1">
        <button
          type="button"
          onClick={() => navigate('/category/all')}
          className={`px-4 py-2 rounded-lg text-xs font-semibold whitespace-nowrap shrink-0 transition-colors ${
            slug === 'all'
              ? 'bg-stone-900 text-white'
              : 'bg-white border border-stone-200 text-stone-700 hover:bg-stone-50'
          }`}
        >
          الكل
        </button>
        {rootCategories.map((c) => (
          <button
            key={c.id}
            type="button"
            onClick={() => navigate(`/category/${c.slug}`)}
            className={`px-4 py-2 rounded-lg text-xs font-semibold whitespace-nowrap shrink-0 transition-colors ${
              slug === c.slug
                ? 'bg-stone-900 text-white'
                : 'bg-white border border-stone-200 text-stone-700 hover:bg-stone-50'
            }`}
          >
            {c.name}
          </button>
        ))}
      </div>

      {/* Subcategories if any */}
      {subCategories.length > 0 && (
        <div className="flex items-center gap-2 overflow-x-auto">
          <span className="text-xs text-stone-500 shrink-0">الأقسام الفرعية:</span>
          {subCategories.map((sub) => (
            <button
              key={sub.id}
              type="button"
              onClick={() => navigate(`/category/${sub.slug}`)}
              className="px-3 py-1.5 rounded-md bg-stone-100 text-xs font-medium text-stone-800 hover:bg-stone-200 whitespace-nowrap shrink-0"
            >
              {sub.name}
            </button>
          ))}
        </div>
      )}

      {filtered.length === 0 ? (
        <div className="bg-white border border-stone-200 rounded-xl p-12 text-center">
          <p className="text-base font-bold text-stone-900 mb-2">لا توجد منتجات مطابقة لبحثك</p>
          <p className="text-sm text-stone-500 mb-6">جرب تغيير كلمات البحث أو استعراض جميع الأقسام.</p>
          <button
            type="button"
            onClick={() => {
              setSearchQuery('');
              setOnlyDiscounted(false);
              navigate('/category/all');
            }}
            className="px-5 py-2.5 bg-stone-900 text-white text-sm font-semibold rounded-lg"
          >
            عرض جميع المنتجات
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6">
          {filtered.map((product) => (
            <ProductCard key={product.id} product={product} />
          ))}
        </div>
      )}
    </div>
  );
}
