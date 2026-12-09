import React, { useEffect, useMemo, useState } from 'react';
import { Check, Minus, Plus, ShieldCheck, ShoppingBag, Star, Truck, Zap } from 'lucide-react';
import { useStore } from '../../context/StoreContext';
import {
  fetchApprovedReviews,
  fetchPublishedVariantsForProduct,
  submitCustomerReview,
} from '../../services/storeService';
import { ProductReview, ProductVariant } from '../../types/store';
import { ProductCard } from './ProductCard';

export function ProductDetailView({ slug }: { slug: string }) {
  const { products, categories, addToCart, navigate, notify } = useStore();

  const product = useMemo(
    () => products.find((p) => p.slug === slug || p.id === slug),
    [products, slug]
  );

  const [variants, setVariants] = useState<ProductVariant[]>([]);
  const [reviews, setReviews] = useState<ProductReview[]>([]);
  const [activeImageIdx, setActiveImageIdx] = useState(0);
  const [selectedColor, setSelectedColor] = useState('');
  const [selectedSize, setSelectedSize] = useState('');
  const [quantity, setQuantity] = useState(1);

  const [revName, setRevName] = useState('');
  const [revRating, setRevRating] = useState(5);
  const [revComment, setRevComment] = useState('');
  const [submittingReview, setSubmittingReview] = useState(false);

  useEffect(() => {
    if (!product) return;
    setActiveImageIdx(0);
    setQuantity(1);
    setSelectedColor(product.colors?.[0] || '');
    setSelectedSize(product.sizes?.[0] || '');

    fetchPublishedVariantsForProduct(product.id)
      .then((vars) => {
        const activeVars = vars.filter((v) => v.active);
        setVariants(activeVars);
        if (activeVars.length > 0) {
          setSelectedColor(activeVars[0].color);
          setSelectedSize(activeVars[0].size);
        }
      })
      .catch(() => setVariants([]));

    fetchApprovedReviews(product.id)
      .then(setReviews)
      .catch(() => setReviews([]));
  }, [product]);

  if (!product) {
    return (
      <div className="max-w-3xl mx-auto px-4 py-20 text-center">
        <h1 className="text-2xl font-bold text-stone-900 mb-3">المنتج غير موجود أو غير متاح حالياً</h1>
        <p className="text-sm text-stone-600 mb-6">
          قد يكون المنتج قيد المراجعة أو غير منشور في الوقت الحالي.
        </p>
        <button
          type="button"
          onClick={() => navigate('/category/all')}
          className="px-5 py-2.5 bg-stone-900 text-white text-sm font-semibold rounded-lg"
        >
          تصفح المنتجات المتاحة
        </button>
      </div>
    );
  }

  const category = categories.find((c) => c.id === product.categoryId);

  const matchedVariant = variants.find(
    (v) =>
      (!selectedColor || v.color === selectedColor) &&
      (!selectedSize || v.size === selectedSize)
  );

  const effectivePrice = matchedVariant ? matchedVariant.salePrice : product.salePrice;
  const effectiveOriginal = matchedVariant ? matchedVariant.originalPrice : product.originalPrice;
  const effectiveStock = matchedVariant ? matchedVariant.stock : product.stock;
  const effectiveSku = matchedVariant ? matchedVariant.sku : product.sku;

  const availableColors =
    variants.length > 0
      ? Array.from(new Set(variants.map((v) => v.color).filter(Boolean)))
      : product.colors || [];

  const availableSizes =
    variants.length > 0
      ? Array.from(
          new Set(
            variants
              .filter((v) => !selectedColor || v.color === selectedColor)
              .map((v) => v.size)
              .filter(Boolean)
          )
        )
      : product.sizes || [];

  const relatedProducts = products
    .filter((p) => p.id !== product.id && (product.relatedProductIds?.includes(p.id) || p.categoryId === product.categoryId))
    .slice(0, 4);

  const buildCartItem = () => ({
    key: `${product.id}__${matchedVariant?.id || selectedColor || 'def'}__${selectedSize || 'def'}`,
    productId: product.id,
    variantId: matchedVariant?.id || '',
    productName: product.name,
    slug: product.slug,
    sku: effectiveSku,
    color: selectedColor,
    size: selectedSize,
    unitPrice: effectivePrice,
    originalPrice: effectiveOriginal,
    quantity,
    maxStock: effectiveStock,
    imageUrl: product.images?.[0] || '',
    categoryId: product.categoryId,
  });

  const handleExpressBuy = () => {
    if (effectiveStock <= 0) return;
    addToCart(buildCartItem());
    navigate('/checkout');
  };

  const handleReviewSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!revName.trim() || !revComment.trim()) return;
    setSubmittingReview(true);
    try {
      await submitCustomerReview(product.id, revName, revRating, revComment);
      setRevName('');
      setRevComment('');
      notify('تم استلام تقييمك وسيظهر فور مراجعته من الإدارة.', 'success');
    } catch {
      notify('تعذر إرسال التقييم، يرجى المحاولة مجدداً.', 'error');
    } finally {
      setSubmittingReview(false);
    }
  };

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 py-8 space-y-14 pb-24 md:pb-12">
      {/* Breadcrumb */}
      <nav className="text-xs text-stone-500 flex items-center gap-2">
        <button type="button" onClick={() => navigate('/')} className="hover:text-stone-900">
          الرئيسية
        </button>
        <span>/</span>
        {category && (
          <>
            <button
              type="button"
              onClick={() => navigate(`/category/${category.slug}`)}
              className="hover:text-stone-900"
            >
              {category.name}
            </button>
            <span>/</span>
          </>
        )}
        <span className="text-stone-900 font-medium truncate">{product.name}</span>
      </nav>

      {/* Main Contiguous Purchase Module */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 items-start">
        {/* Gallery */}
        <div className="lg:col-span-7 space-y-4">
          <div className="aspect-[4/3] w-full bg-stone-100 rounded-2xl overflow-hidden border border-stone-200">
            {product.images?.[activeImageIdx] ? (
              <img
                src={product.images[activeImageIdx]}
                alt={product.name}
                referrerPolicy="no-referrer"
                className="w-full h-full object-cover"
              />
            ) : (
              <div className="w-full h-full flex items-center justify-center text-stone-400">
                لا توجد صورة
              </div>
            )}
          </div>

          {product.images && product.images.length > 1 && (
            <div className="flex items-center gap-3 overflow-x-auto">
              {product.images.map((img, idx) => (
                <button
                  key={idx}
                  type="button"
                  onClick={() => setActiveImageIdx(idx)}
                  className={`w-20 h-20 rounded-lg overflow-hidden border-2 shrink-0 ${
                    activeImageIdx === idx ? 'border-stone-900' : 'border-stone-200'
                  }`}
                >
                  <img src={img} alt="" referrerPolicy="no-referrer" className="w-full h-full object-cover" />
                </button>
              ))}
            </div>
          )}

          {product.videoUrl && (
            <div className="bg-stone-50 border border-stone-200 rounded-xl p-4">
              <p className="text-xs font-semibold text-stone-700 mb-2">فيديو توضيحي للمنتج</p>
              <a
                href={product.videoUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="text-sm font-semibold text-amber-800 underline"
              >
                مشاهدة الفيديو
              </a>
            </div>
          )}
        </div>

        {/* Purchase Controls */}
        <div className="lg:col-span-5 bg-white border border-stone-200 rounded-2xl p-6 sm:p-8 space-y-6 lg:sticky lg:top-24">
          <div>
            <div className="flex items-center gap-2 text-xs text-stone-500 mb-2">
              <span>{category?.name || 'متنوع'}</span>
              <span>·</span>
              <span className="font-mono-num">SKU: {effectiveSku}</span>
              <span>·</span>
              <span className={effectiveStock > 0 ? 'text-emerald-800 font-semibold' : 'text-red-700 font-semibold'}>
                {effectiveStock > 0 ? `متوفر (${effectiveStock})` : 'نفذ المخزون'}
              </span>
            </div>

            <h1 className="text-2xl sm:text-3xl font-bold text-stone-900 leading-snug font-display">
              {product.name}
            </h1>
            <p className="text-sm text-stone-600 mt-2 leading-relaxed">{product.shortDescription}</p>
          </div>

          {/* Pricing */}
          <div className="flex items-baseline gap-3 pb-4 border-b border-stone-100">
            <span className="text-3xl font-bold text-stone-900 font-mono-num">
              {effectivePrice.toLocaleString('en-US')} ج.م
            </span>
            {effectiveOriginal > effectivePrice && (
              <>
                <span className="text-base text-stone-400 line-through font-mono-num">
                  {effectiveOriginal.toLocaleString('en-US')} ج.م
                </span>
                <span className="text-xs font-semibold text-amber-800">
                  وفر {(effectiveOriginal - effectivePrice).toLocaleString('en-US')} ج.م
                </span>
              </>
            )}
          </div>

          {/* Color Selector */}
          {availableColors.length > 0 && (
            <div>
              <p className="text-xs font-semibold text-stone-700 mb-2">
                اللون: <span className="text-stone-900">{selectedColor}</span>
              </p>
              <div className="flex flex-wrap gap-2">
                {availableColors.map((col) => (
                  <button
                    key={col}
                    type="button"
                    onClick={() => {
                      setSelectedColor(col);
                      const firstSize = variants.find((v) => v.color === col)?.size;
                      if (firstSize) setSelectedSize(firstSize);
                    }}
                    className={`px-3.5 py-2 text-xs font-semibold rounded-lg border transition-colors ${
                      selectedColor === col
                        ? 'bg-stone-900 text-white border-stone-900'
                        : 'bg-white text-stone-700 border-stone-300 hover:border-stone-500'
                    }`}
                  >
                    {col}
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* Size Selector */}
          {availableSizes.length > 0 && (
            <div>
              <p className="text-xs font-semibold text-stone-700 mb-2">
                المقاس: <span className="text-stone-900">{selectedSize}</span>
              </p>
              <div className="flex flex-wrap gap-2">
                {availableSizes.map((sz) => (
                  <button
                    key={sz}
                    type="button"
                    onClick={() => setSelectedSize(sz)}
                    className={`px-3.5 py-2 text-xs font-semibold rounded-lg border transition-colors ${
                      selectedSize === sz
                        ? 'bg-stone-900 text-white border-stone-900'
                        : 'bg-white text-stone-700 border-stone-300 hover:border-stone-500'
                    }`}
                  >
                    {sz}
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* Quantity + Express Buy / Add to Cart */}
          <div className="space-y-3 pt-2">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-stone-700">الكمية</span>
              <div className="inline-flex items-center border border-stone-300 rounded-lg">
                <button
                  type="button"
                  onClick={() => setQuantity((q) => Math.max(1, q - 1))}
                  className="p-2 text-stone-700 hover:text-stone-900"
                >
                  <Minus className="w-4 h-4" />
                </button>
                <span className="px-4 text-sm font-bold font-mono-num">{quantity}</span>
                <button
                  type="button"
                  onClick={() => setQuantity((q) => Math.min(Math.max(1, effectiveStock), q + 1))}
                  className="p-2 text-stone-700 hover:text-stone-900"
                >
                  <Plus className="w-4 h-4" />
                </button>
              </div>
            </div>

            <button
              type="button"
              disabled={effectiveStock <= 0}
              onClick={handleExpressBuy}
              className="w-full py-3.5 bg-stone-900 text-white text-sm font-bold rounded-xl hover:bg-stone-800 disabled:bg-stone-200 disabled:text-stone-400 transition-colors flex items-center justify-center gap-2"
            >
              <Zap className="w-4 h-4" />
              <span>{effectiveStock > 0 ? 'اطلب الآن — شراء سريع' : 'غير متوفر حالياً'}</span>
            </button>

            <button
              type="button"
              disabled={effectiveStock <= 0}
              onClick={() => addToCart(buildCartItem())}
              className="w-full py-3 border border-stone-300 text-stone-900 text-sm font-semibold rounded-xl hover:bg-stone-50 disabled:opacity-50 transition-colors flex items-center justify-center gap-2"
            >
              <ShoppingBag className="w-4 h-4" />
              <span>أضف إلى السلة</span>
            </button>
          </div>

          <div className="pt-4 border-t border-stone-100 space-y-2 text-xs text-stone-600">
            <div className="flex items-center gap-2">
              <Truck className="w-4 h-4 text-stone-800" />
              <span>شحن سريع لجميع محافظات مصر</span>
            </div>
            <div className="flex items-center gap-2">
              <ShieldCheck className="w-4 h-4 text-stone-800" />
              <span>معاينة واستبدال خلال 14 يوماً</span>
            </div>
            <div className="flex items-center gap-2">
              <Check className="w-4 h-4 text-stone-800" />
              <span>الدفع عند الاستلام أو إلكترونياً بأمان</span>
            </div>
          </div>
        </div>
      </div>

      {/* Description & Technical Specs */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
        <div className="lg:col-span-7 bg-white border border-stone-200 rounded-2xl p-6 sm:p-8 space-y-4">
          <h2 className="text-xl font-bold text-stone-900 font-display">تفاصيل المنتج</h2>
          <p className="text-sm sm:text-base text-stone-700 leading-loose whitespace-pre-line">
            {product.description}
          </p>
        </div>

        <div className="lg:col-span-5 bg-white border border-stone-200 rounded-2xl p-6 sm:p-8 space-y-4">
          <h2 className="text-xl font-bold text-stone-900 font-display">المواصفات الفنية</h2>
          {product.specs && product.specs.length > 0 ? (
            <dl className="divide-y divide-stone-100 text-sm">
              {product.specs.map((spec, idx) => (
                <div key={idx} className="py-3 flex items-center justify-between gap-4">
                  <dt className="text-stone-500">{spec.label}</dt>
                  <dd className="font-semibold text-stone-900 text-left">{spec.value}</dd>
                </div>
              ))}
            </dl>
          ) : (
            <p className="text-sm text-stone-500">لا توجد مواصفات إضافية مسجلة.</p>
          )}
        </div>
      </div>

      {/* Customer Reviews */}
      <section className="bg-white border border-stone-200 rounded-2xl p-6 sm:p-8 grid grid-cols-1 lg:grid-cols-12 gap-8">
        <div className="lg:col-span-7 space-y-4">
          <h2 className="text-xl font-bold text-stone-900 font-display">تقييمات العملاء</h2>
          {reviews.length === 0 ? (
            <p className="text-sm text-stone-500">لا توجد تقييمات منشورة لهذا المنتج بعد. كن أول من يقيمه.</p>
          ) : (
            <div className="space-y-4">
              {reviews.map((r) => (
                <div key={r.id} className="border border-stone-100 bg-stone-50 rounded-xl p-4">
                  <div className="flex items-center justify-between mb-2">
                    <span className="text-sm font-bold text-stone-900">{r.customerName}</span>
                    <div className="flex items-center gap-0.5 text-amber-600">
                      {Array.from({ length: r.rating }).map((_, idx) => (
                        <Star key={idx} className="w-3.5 h-3.5 fill-current" />
                      ))}
                    </div>
                  </div>
                  <p className="text-sm text-stone-700">{r.comment}</p>
                </div>
              ))}
            </div>
          )}
        </div>

        <form onSubmit={handleReviewSubmit} className="lg:col-span-5 space-y-4 border-t lg:border-t-0 lg:border-r border-stone-200 pt-6 lg:pt-0 lg:pr-8">
          <h3 className="text-base font-bold text-stone-900">أضف تقييمك</h3>
          <div>
            <label className="block text-xs font-semibold text-stone-700 mb-1">الاسم</label>
            <input
              type="text"
              required
              value={revName}
              onChange={(e) => setRevName(e.target.value)}
              placeholder="اسمك الكريم"
              className="w-full border border-stone-300 rounded-lg px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-stone-700 mb-1">التقييم</label>
            <select
              value={revRating}
              onChange={(e) => setRevRating(Number(e.target.value))}
              className="w-full border border-stone-300 rounded-lg px-3 py-2 text-sm"
            >
              <option value={5}>5 نجوم — ممتاز</option>
              <option value={4}>4 نجوم — جيد جداً</option>
              <option value={3}>3 نجوم — جيد</option>
              <option value={2}>2 نجمتان — مقبول</option>
              <option value={1}>1 نجمة — ضعيف</option>
            </select>
          </div>
          <div>
            <label className="block text-xs font-semibold text-stone-700 mb-1">رأيك في المنتج</label>
            <textarea
              required
              rows={3}
              value={revComment}
              onChange={(e) => setRevComment(e.target.value)}
              placeholder="شارك تجربتك مع المنتج..."
              className="w-full border border-stone-300 rounded-lg px-3 py-2 text-sm"
            />
          </div>
          <button
            type="submit"
            disabled={submittingReview}
            className="px-5 py-2.5 bg-stone-900 text-white text-sm font-semibold rounded-lg hover:bg-stone-800 disabled:opacity-50"
          >
            {submittingReview ? 'جاري الإرسال...' : 'إرسال التقييم'}
          </button>
        </form>
      </section>

      {/* Related Products */}
      {relatedProducts.length > 0 && (
        <section className="space-y-6">
          <h2 className="text-xl font-bold text-stone-900 font-display">منتجات قد تعجبك أيضاً</h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6">
            {relatedProducts.map((rp) => (
              <ProductCard key={rp.id} product={rp} />
            ))}
          </div>
        </section>
      )}

      {/* Mobile Sticky Bottom Buy Bar (<= 15% viewport height) */}
      <div className="fixed bottom-0 inset-x-0 z-30 md:hidden bg-white border-t border-stone-200 px-4 py-2.5 flex items-center justify-between gap-3 no-print">
        <div>
          <p className="text-xs text-stone-500">الإجمالي</p>
          <p className="text-base font-bold text-stone-900 font-mono-num">
            {(effectivePrice * quantity).toLocaleString('en-US')} ج.م
          </p>
        </div>
        <button
          type="button"
          disabled={effectiveStock <= 0}
          onClick={handleExpressBuy}
          className="flex-1 max-w-[220px] py-2.5 bg-stone-900 text-white text-sm font-bold rounded-lg disabled:bg-stone-200 disabled:text-stone-400"
        >
          {effectiveStock > 0 ? 'اطلب الآن' : 'نفذ المخزون'}
        </button>
      </div>
    </div>
  );
}
