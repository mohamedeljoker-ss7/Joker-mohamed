import React, { useState } from 'react';
import { Package } from 'lucide-react';
import { useStore } from '../../context/StoreContext';
import { Product } from '../../types/store';

export function ProductCard({ product }: { product: Product }) {
  const { navigate, categories, addToCart } = useStore();
  const [imgError, setImgError] = useState(false);

  const category = categories.find((c) => c.id === product.categoryId);
  const imageUrl = product.images?.[0] || '';
  const inStock = product.stock > 0;

  const handleQuickAdd = (e: React.MouseEvent) => {
    e.stopPropagation();
    if (!inStock) return;
    if (product.hasVariants) {
      navigate(`/product/${product.slug}`);
      return;
    }
    addToCart({
      key: `${product.id}__default`,
      productId: product.id,
      variantId: '',
      productName: product.name,
      slug: product.slug,
      sku: product.sku,
      color: product.colors?.[0] || '',
      size: product.sizes?.[0] || '',
      unitPrice: product.salePrice,
      originalPrice: product.originalPrice,
      quantity: 1,
      maxStock: product.stock,
      imageUrl,
      categoryId: product.categoryId,
    });
  };

  return (
    <article
      onClick={() => navigate(`/product/${product.slug}`)}
      className="group cursor-pointer bg-white border border-stone-200 rounded-xl overflow-hidden flex flex-col transition-transform duration-200 hover:-translate-y-0.5 hover:shadow-md"
    >
      <div className="aspect-[4/3] w-full bg-stone-100 overflow-hidden relative">
        {imageUrl && !imgError ? (
          <img
            src={imageUrl}
            alt={product.name}
            loading="lazy"
            referrerPolicy="no-referrer"
            onError={() => setImgError(true)}
            className="w-full h-full object-cover transition-transform duration-300 group-hover:scale-[1.03]"
          />
        ) : (
          <div className="w-full h-full flex flex-col items-center justify-center bg-gradient-to-br from-stone-100 to-stone-200 text-stone-400 p-4">
            <Package className="w-8 h-8 mb-2" />
            <span className="text-xs text-center text-stone-500 line-clamp-1">{product.name}</span>
          </div>
        )}
      </div>

      <div className="p-4 flex flex-col flex-1 justify-between gap-3">
        <div>
          <div className="flex items-center gap-1.5 text-xs text-stone-500 mb-1.5">
            <span>{category?.name || 'متنوع'}</span>
            {product.discountPercent > 0 && (
              <>
                <span aria-hidden="true">·</span>
                <span className="text-amber-800 font-semibold">خصم {product.discountPercent}%</span>
              </>
            )}
            {!inStock && (
              <>
                <span aria-hidden="true">·</span>
                <span className="text-red-700 font-semibold">نفذ المخزون</span>
              </>
            )}
          </div>

          <h3 className="text-base font-semibold text-stone-900 line-clamp-2 leading-snug">
            {product.name}
          </h3>
        </div>

        <div className="flex items-center justify-between gap-3 pt-2 border-t border-stone-100">
          <div className="flex items-baseline gap-2">
            <span className="text-base font-bold text-stone-900 font-mono-num">
              {product.salePrice.toLocaleString('en-US')} ج.م
            </span>
            {product.originalPrice > product.salePrice && (
              <span className="text-xs text-stone-400 line-through font-mono-num">
                {product.originalPrice.toLocaleString('en-US')}
              </span>
            )}
          </div>

          <button
            type="button"
            disabled={!inStock}
            onClick={handleQuickAdd}
            className="px-3.5 py-1.5 text-xs font-semibold rounded-lg bg-stone-900 text-white hover:bg-stone-800 disabled:bg-stone-200 disabled:text-stone-400 transition-colors whitespace-nowrap shrink-0"
          >
            {product.hasVariants ? 'اختر الخيار' : inStock ? 'أضف للسلة' : 'غير متوفر'}
          </button>
        </div>
      </div>
    </article>
  );
}
