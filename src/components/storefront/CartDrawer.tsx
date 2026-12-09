import React from 'react';
import { Minus, Plus, ShoppingBag, Trash2, X } from 'lucide-react';
import { useStore } from '../../context/StoreContext';

export function CartDrawer() {
  const {
    cart,
    cartOpen,
    setCartOpen,
    cartSubtotal,
    updateCartQuantity,
    removeFromCart,
    settings,
    navigate,
  } = useStore();

  if (!cartOpen) return null;

  const remainingForFreeShipping =
    settings.freeShippingThreshold > 0
      ? Math.max(0, settings.freeShippingThreshold - cartSubtotal)
      : 0;

  return (
    <div className="fixed inset-0 z-50 flex justify-end no-print" dir="rtl">
      <div className="fixed inset-0 bg-black/40" onClick={() => setCartOpen(false)} />

      <aside className="relative w-full max-w-md bg-white h-full flex flex-col shadow-2xl">
        <div className="px-5 py-4 border-b border-stone-200 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <ShoppingBag className="w-5 h-5 text-stone-900" />
            <h2 className="text-base font-bold text-stone-900">سلة المشتريات</h2>
          </div>
          <button
            type="button"
            onClick={() => setCartOpen(false)}
            className="p-1.5 text-stone-500 hover:text-stone-900"
            aria-label="إغلاق السلة"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {settings.freeShippingThreshold > 0 && cart.length > 0 && (
          <div className="px-5 py-2.5 bg-stone-50 border-b border-stone-200 text-xs text-stone-700">
            {remainingForFreeShipping > 0 ? (
              <span>
                أضف منتجات بقيمة{' '}
                <strong className="font-mono-num">{remainingForFreeShipping.toLocaleString('en-US')} ج.م</strong>{' '}
                للحصول على شحن مجاني
              </span>
            ) : (
              <span className="text-emerald-800 font-semibold">
                مبروك! طلبك مؤهل للشحن المجاني.
              </span>
            )}
          </div>
        )}

        <div className="flex-1 overflow-y-auto p-5 space-y-4">
          {cart.length === 0 ? (
            <div className="text-center py-16">
              <ShoppingBag className="w-10 h-10 text-stone-300 mx-auto mb-3" />
              <p className="text-sm font-medium text-stone-700 mb-2">سلة المشتريات فارغة</p>
              <p className="text-xs text-stone-500 mb-6">تصفح الأقسام وأضف المنتجات التي تناسبك</p>
              <button
                type="button"
                onClick={() => {
                  setCartOpen(false);
                  navigate('/category/all');
                }}
                className="px-5 py-2.5 bg-stone-900 text-white text-sm font-semibold rounded-lg hover:bg-stone-800"
              >
                استعراض المنتجات
              </button>
            </div>
          ) : (
            cart.map((item) => (
              <div
                key={item.key}
                className="flex gap-3 pb-4 border-b border-stone-100 last:border-b-0"
              >
                <div className="w-20 h-20 rounded-lg bg-stone-100 overflow-hidden shrink-0">
                  {item.imageUrl ? (
                    <img
                      src={item.imageUrl}
                      alt={item.productName}
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    <div className="w-full h-full bg-stone-200" />
                  )}
                </div>

                <div className="flex-1 min-w-0 flex flex-col justify-between">
                  <div>
                    <h3 className="text-sm font-semibold text-stone-900 truncate">
                      {item.productName}
                    </h3>
                    {(item.color || item.size) && (
                      <p className="text-xs text-stone-500 mt-0.5">
                        {[item.color, item.size].filter(Boolean).join(' · ')}
                      </p>
                    )}
                  </div>

                  <div className="flex items-center justify-between mt-2">
                    <div className="inline-flex items-center border border-stone-200 rounded-lg">
                      <button
                        type="button"
                        onClick={() => updateCartQuantity(item.key, item.quantity - 1)}
                        className="p-1.5 text-stone-600 hover:text-stone-900"
                        aria-label="إنقاص الكمية"
                      >
                        <Minus className="w-3.5 h-3.5" />
                      </button>
                      <span className="px-2.5 text-xs font-semibold font-mono-num">
                        {item.quantity}
                      </span>
                      <button
                        type="button"
                        onClick={() => updateCartQuantity(item.key, item.quantity + 1)}
                        className="p-1.5 text-stone-600 hover:text-stone-900"
                        aria-label="زيادة الكمية"
                      >
                        <Plus className="w-3.5 h-3.5" />
                      </button>
                    </div>

                    <div className="flex items-center gap-3">
                      <span className="text-sm font-bold text-stone-900 font-mono-num">
                        {(item.unitPrice * item.quantity).toLocaleString('en-US')} ج.م
                      </span>
                      <button
                        type="button"
                        onClick={() => removeFromCart(item.key)}
                        className="text-stone-400 hover:text-red-700"
                        aria-label="حذف المنتج"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            ))
          )}
        </div>

        {cart.length > 0 && (
          <div className="p-5 border-t border-stone-200 bg-stone-50 space-y-3">
            <div className="flex items-center justify-between text-sm">
              <span className="text-stone-600">الإجمالي الفرعي</span>
              <span className="text-base font-bold text-stone-900 font-mono-num">
                {cartSubtotal.toLocaleString('en-US')} ج.م
              </span>
            </div>
            <p className="text-xs text-stone-500">
              يُحسب الشحن والكوبون بدقة عند إتمام الطلب حسب محافظتك.
            </p>
            <button
              type="button"
              onClick={() => {
                setCartOpen(false);
                navigate('/checkout');
              }}
              className="w-full py-3 bg-stone-900 text-white text-sm font-semibold rounded-lg hover:bg-stone-800 transition-colors"
            >
              إتمام الطلب الآن
            </button>
          </div>
        )}
      </aside>
    </div>
  );
}
