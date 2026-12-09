import React, { useEffect, useState } from 'react';
import { AlertCircle, CheckCircle2, CreditCard, Lock, ShieldCheck, Truck } from 'lucide-react';
import { useStore } from '../../context/StoreContext';
import { placeOrderAtomic, validateCouponForCart } from '../../services/storeService';
import { PaymentGatewayConfigStatus, PaymentMethod } from '../../types/store';

export function CheckoutView() {
  const { cart, cartSubtotal, clearCart, shippingRates, settings, navigate, notify, refreshStorefront } =
    useStore();

  const [idempotencyKey] = useState(() => `ck_${Date.now()}_${Math.random().toString(36).slice(2, 9)}`);
  const [customerName, setCustomerName] = useState('');
  const [phone, setPhone] = useState('');
  const [altPhone, setAltPhone] = useState('');
  const [governorateId, setGovernorateId] = useState('');
  const [city, setCity] = useState('');
  const [address, setAddress] = useState('');
  const [notes, setNotes] = useState('');
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>(
    settings.codEnabled ? 'cod' : 'online'
  );

  const [couponInput, setCouponInput] = useState('');
  const [appliedCoupon, setAppliedCoupon] = useState<{ code: string; discount: number } | null>(null);
  const [couponError, setCouponError] = useState('');

  const [gatewayConfigs, setGatewayConfigs] = useState<PaymentGatewayConfigStatus[]>([]);
  const [reviewStep, setReviewStep] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState('');

  useEffect(() => {
    if (!governorateId && shippingRates.length > 0) {
      setGovernorateId(shippingRates[0].id);
    }
  }, [shippingRates, governorateId]);

  useEffect(() => {
    fetch('/api/payments/config')
      .then((r) => r.json())
      .then((d) => setGatewayConfigs(d.gateways || []))
      .catch(() => setGatewayConfigs([]));
  }, []);

  if (cart.length === 0) {
    return (
      <div className="max-w-2xl mx-auto px-4 py-16 text-center">
        <h1 className="text-2xl font-bold text-stone-900 mb-3">السلة فارغة</h1>
        <p className="text-sm text-stone-600 mb-6">أضف منتجات إلى سلة المشتريات أولاً للمتابعة إلى الدفع.</p>
        <button
          type="button"
          onClick={() => navigate('/category/all')}
          className="px-6 py-3 bg-stone-900 text-white text-sm font-semibold rounded-lg"
        >
          تصفح المنتجات
        </button>
      </div>
    );
  }

  const selectedGov = shippingRates.find((g) => g.id === governorateId);
  const isFreeShipping =
    settings.freeShippingThreshold > 0 && cartSubtotal >= settings.freeShippingThreshold;
  const shippingCost = isFreeShipping ? 0 : selectedGov?.cost ?? 0;
  const codFee = paymentMethod === 'cod' ? settings.codFee : 0;
  const discount = appliedCoupon?.discount ?? 0;
  const finalTotal = Math.max(0, cartSubtotal - discount + shippingCost + codFee);

  const activeGatewayStatus = gatewayConfigs.find((g) => g.id === settings.activePaymentGateway);

  const handleApplyCoupon = async () => {
    setCouponError('');
    try {
      const res = await validateCouponForCart(couponInput, cart, cartSubtotal);
      setAppliedCoupon({ code: res.coupon.code, discount: res.discountAmount });
      notify(`تم تطبيق الكوبون ${res.coupon.code} بنجاح`, 'success');
    } catch (err) {
      setAppliedCoupon(null);
      setCouponError(err instanceof Error ? err.message : 'تعذر تطبيق الكوبون');
    }
  };

  const handleReviewSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitError('');
    if (!customerName.trim() || !phone.trim() || !governorateId || !city.trim() || !address.trim()) {
      setSubmitError('يرجى استكمال كافة الحقول المطلوبة بدقة.');
      return;
    }
    setReviewStep(true);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleConfirmOrder = async () => {
    if (submitting) return;
    setSubmitting(true);
    setSubmitError('');
    try {
      const result = await placeOrderAtomic({
        idempotencyKey,
        customerName,
        phone,
        altPhone,
        governorateId,
        city,
        address,
        notes,
        paymentMethod,
        couponCode: appliedCoupon?.code || '',
        cart,
      });

      clearCart();
      await refreshStorefront();

      if (result.paymentRedirectUrl) {
        window.location.href = result.paymentRedirectUrl;
        return;
      }

      sessionStorage.setItem(
        'last_order_receipt',
        JSON.stringify({
          orderNumber: result.orderNumber,
          trackingKey: result.trackingKey,
          total: result.total,
          paymentMethod,
          paymentNotice: result.paymentNotice || '',
          customerName,
          phone,
          governorateName: selectedGov?.governorateName || '',
        })
      );

      navigate(`/order-success/${result.orderNumber}`);
    } catch (err) {
      setSubmitError(err instanceof Error ? err.message : 'حدث خطأ أثناء تأكيد الطلب.');
      setSubmitting(false);
    }
  };

  return (
    <div className="max-w-6xl mx-auto px-4 sm:px-6 py-8">
      <h1 className="text-2xl sm:text-3xl font-bold text-stone-900 mb-2 font-display">
        {reviewStep ? 'مراجعة الطلب قبل التأكيد النهائي' : 'إتمام الطلب السريع'}
      </h1>
      <p className="text-sm text-stone-600 mb-8">
        شراء فوري بدون إنشاء حساب — تأكد من صحة بيانات التوصيل قبل الإرسال.
      </p>

      {submitError && (
        <div className="mb-6 bg-red-50 border border-red-200 text-red-900 rounded-xl p-4 flex items-start gap-3 text-sm">
          <AlertCircle className="w-5 h-5 shrink-0 mt-0.5" />
          <span>{submitError}</span>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
        {/* Left / Main Form or Review */}
        <div className="lg:col-span-7">
          {!reviewStep ? (
            <form
              onSubmit={handleReviewSubmit}
              className="bg-white border border-stone-200 rounded-2xl p-6 sm:p-8 space-y-6"
            >
              <h2 className="text-lg font-bold text-stone-900 border-b border-stone-100 pb-3">
                بيانات العميل والعنوان
              </h2>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="sm:col-span-2">
                  <label className="block text-xs font-semibold text-stone-700 mb-1.5">
                    الاسم بالكامل *
                  </label>
                  <input
                    type="text"
                    required
                    value={customerName}
                    onChange={(e) => setCustomerName(e.target.value)}
                    placeholder="مثال: أحمد محمد عبد الله"
                    className="w-full border border-stone-300 rounded-lg px-3.5 py-2.5 text-sm focus:outline-none focus:border-stone-900"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-stone-700 mb-1.5">
                    رقم الهاتف *
                  </label>
                  <input
                    type="tel"
                    required
                    dir="ltr"
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    placeholder="01012345678"
                    className="w-full border border-stone-300 rounded-lg px-3.5 py-2.5 text-sm text-right font-mono-num focus:outline-none focus:border-stone-900"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-stone-700 mb-1.5">
                    رقم هاتف إضافي (اختياري)
                  </label>
                  <input
                    type="tel"
                    dir="ltr"
                    value={altPhone}
                    onChange={(e) => setAltPhone(e.target.value)}
                    placeholder="011..."
                    className="w-full border border-stone-300 rounded-lg px-3.5 py-2.5 text-sm text-right font-mono-num focus:outline-none focus:border-stone-900"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-stone-700 mb-1.5">
                    المحافظة *
                  </label>
                  <select
                    required
                    value={governorateId}
                    onChange={(e) => setGovernorateId(e.target.value)}
                    className="w-full border border-stone-300 rounded-lg px-3.5 py-2.5 text-sm bg-white focus:outline-none focus:border-stone-900"
                  >
                    {shippingRates.length === 0 && <option value="">لم يتم إعداد المحافظات بعد</option>}
                    {shippingRates.map((gov) => (
                      <option key={gov.id} value={gov.id}>
                        {gov.governorateName} ({gov.cost} ج.م · {gov.estimatedDays})
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-stone-700 mb-1.5">
                    المدينة أو المنطقة *
                  </label>
                  <input
                    type="text"
                    required
                    list="gov-areas-list"
                    value={city}
                    onChange={(e) => setCity(e.target.value)}
                    placeholder="مثال: مدينة نصر / سموحة"
                    className="w-full border border-stone-300 rounded-lg px-3.5 py-2.5 text-sm focus:outline-none focus:border-stone-900"
                  />
                  {selectedGov?.areas && selectedGov.areas.length > 0 && (
                    <datalist id="gov-areas-list">
                      {selectedGov.areas.map((a) => (
                        <option key={a.name} value={a.name} />
                      ))}
                    </datalist>
                  )}
                </div>

                <div className="sm:col-span-2">
                  <label className="block text-xs font-semibold text-stone-700 mb-1.5">
                    العنوان بالتفصيل *
                  </label>
                  <textarea
                    required
                    rows={2}
                    value={address}
                    onChange={(e) => setAddress(e.target.value)}
                    placeholder="اسم الشارع، رقم العمارة، الدور، علامة مميزة..."
                    className="w-full border border-stone-300 rounded-lg px-3.5 py-2.5 text-sm focus:outline-none focus:border-stone-900"
                  />
                </div>

                <div className="sm:col-span-2">
                  <label className="block text-xs font-semibold text-stone-700 mb-1.5">
                    ملاحظات الطلب (اختياري)
                  </label>
                  <input
                    type="text"
                    value={notes}
                    onChange={(e) => setNotes(e.target.value)}
                    placeholder="مواعيد التوصيل المفضلة أو أي تعليمات للمندوب"
                    className="w-full border border-stone-300 rounded-lg px-3.5 py-2.5 text-sm focus:outline-none focus:border-stone-900"
                  />
                </div>
              </div>

              <div className="pt-4 border-t border-stone-100 space-y-3">
                <h2 className="text-lg font-bold text-stone-900">طريقة الدفع</h2>

                {settings.codEnabled && (
                  <label
                    className={`flex items-start gap-3 p-4 rounded-xl border cursor-pointer transition-colors ${
                      paymentMethod === 'cod'
                        ? 'border-stone-900 bg-stone-50'
                        : 'border-stone-200 hover:border-stone-300'
                    }`}
                  >
                    <input
                      type="radio"
                      name="paymentMethod"
                      checked={paymentMethod === 'cod'}
                      onChange={() => setPaymentMethod('cod')}
                      className="mt-1"
                    />
                    <div className="flex-1">
                      <div className="flex items-center justify-between">
                        <span className="text-sm font-bold text-stone-900">الدفع عند الاستلام (COD)</span>
                        <span className="text-xs font-mono-num text-stone-600">
                          {settings.codFee > 0 ? `+${settings.codFee} ج.م رسوم تحصيل` : 'بدون رسوم إضافية'}
                        </span>
                      </div>
                      <p className="text-xs text-stone-500 mt-1">
                        ادفع نقداً لمندوب الشحن عند استلام ومعاينة طلبك.
                      </p>
                    </div>
                  </label>
                )}

                {settings.onlinePaymentEnabled && (
                  <label
                    className={`flex items-start gap-3 p-4 rounded-xl border cursor-pointer transition-colors ${
                      paymentMethod === 'online'
                        ? 'border-stone-900 bg-stone-50'
                        : 'border-stone-200 hover:border-stone-300'
                    }`}
                  >
                    <input
                      type="radio"
                      name="paymentMethod"
                      checked={paymentMethod === 'online'}
                      onChange={() => setPaymentMethod('online')}
                      className="mt-1"
                    />
                    <div className="flex-1">
                      <div className="flex items-center justify-between">
                        <span className="text-sm font-bold text-stone-900 flex items-center gap-1.5">
                          <CreditCard className="w-4 h-4" />
                          <span>الدفع الإلكتروني ({settings.activePaymentGateway.toUpperCase()})</span>
                        </span>
                        <span className="text-xs text-stone-600">
                          {activeGatewayStatus?.configured ? 'بوابة جاهزة' : 'بانتظار الربط التجاري'}
                        </span>
                      </div>
                      <p className="text-xs text-stone-500 mt-1">
                        لا يتم حفظ أي بيانات بطاقة بنكية داخل المتجر؛ يتم الدفع عبر صفحة البوابة المشفرة والتحقق عبر Webhook.
                      </p>
                    </div>
                  </label>
                )}
              </div>

              <button
                type="submit"
                className="w-full py-3.5 bg-stone-900 text-white text-sm font-bold rounded-xl hover:bg-stone-800 transition-colors"
              >
                مراجعة الطلب قبل التأكيد
              </button>
            </form>
          ) : (
            <div className="bg-white border border-stone-200 rounded-2xl p-6 sm:p-8 space-y-6">
              <div className="flex items-center justify-between border-b border-stone-100 pb-4">
                <h2 className="text-lg font-bold text-stone-900">تأكيد بيانات التوصيل والدفع</h2>
                <button
                  type="button"
                  onClick={() => setReviewStep(false)}
                  className="text-xs font-semibold text-stone-700 underline"
                >
                  تعديل البيانات
                </button>
              </div>

              <dl className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-sm">
                <div>
                  <dt className="text-xs text-stone-500">الاسم</dt>
                  <dd className="font-semibold text-stone-900">{customerName}</dd>
                </div>
                <div>
                  <dt className="text-xs text-stone-500">الهاتف</dt>
                  <dd className="font-semibold text-stone-900 font-mono-num" dir="ltr">
                    {phone} {altPhone ? `/ ${altPhone}` : ''}
                  </dd>
                </div>
                <div>
                  <dt className="text-xs text-stone-500">المحافظة والمنطقة</dt>
                  <dd className="font-semibold text-stone-900">
                    {selectedGov?.governorateName} — {city}
                  </dd>
                </div>
                <div>
                  <dt className="text-xs text-stone-500">طريقة الدفع</dt>
                  <dd className="font-semibold text-stone-900">
                    {paymentMethod === 'cod' ? 'الدفع عند الاستلام' : `الدفع الإلكتروني (${settings.activePaymentGateway})`}
                  </dd>
                </div>
                <div className="sm:col-span-2">
                  <dt className="text-xs text-stone-500">العنوان بالتفصيل</dt>
                  <dd className="font-semibold text-stone-900">{address}</dd>
                </div>
                {notes && (
                  <div className="sm:col-span-2">
                    <dt className="text-xs text-stone-500">ملاحظات</dt>
                    <dd className="text-stone-700">{notes}</dd>
                  </div>
                )}
              </dl>

              <div className="pt-4 border-t border-stone-100 flex flex-col sm:flex-row gap-3">
                <button
                  type="button"
                  disabled={submitting}
                  onClick={handleConfirmOrder}
                  className="flex-1 py-3.5 bg-stone-900 text-white text-sm font-bold rounded-xl hover:bg-stone-800 disabled:opacity-50 transition-colors flex items-center justify-center gap-2"
                >
                  <CheckCircle2 className="w-4 h-4" />
                  <span>{submitting ? 'جاري تسجيل الطلب...' : `تأكيد الشراء النهائي (${finalTotal.toLocaleString('en-US')} ج.م)`}</span>
                </button>
                <button
                  type="button"
                  disabled={submitting}
                  onClick={() => setReviewStep(false)}
                  className="px-6 py-3.5 border border-stone-300 text-stone-700 text-sm font-semibold rounded-xl hover:bg-stone-50"
                >
                  رجوع للتعديل
                </button>
              </div>
            </div>
          )}
        </div>

        {/* Right / Order Summary + Coupon */}
        <aside className="lg:col-span-5 bg-white border border-stone-200 rounded-2xl p-6 space-y-5 lg:sticky lg:top-24">
          <h2 className="text-lg font-bold text-stone-900">ملخص الطلب ({cart.length})</h2>

          <div className="space-y-3 max-h-72 overflow-y-auto divide-y divide-stone-100">
            {cart.map((item) => (
              <div key={item.key} className="pt-3 first:pt-0 flex items-center justify-between gap-3">
                <div className="flex items-center gap-3 min-w-0">
                  <div className="w-12 h-12 rounded-lg bg-stone-100 overflow-hidden shrink-0">
                    {item.imageUrl && (
                      <img src={item.imageUrl} alt="" referrerPolicy="no-referrer" className="w-full h-full object-cover" />
                    )}
                  </div>
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-stone-900 truncate">{item.productName}</p>
                    <p className="text-xs text-stone-500">
                      الكمية: <span className="font-mono-num">{item.quantity}</span>
                      {item.color || item.size ? ` · ${[item.color, item.size].filter(Boolean).join(' / ')}` : ''}
                    </p>
                  </div>
                </div>
                <span className="text-sm font-bold text-stone-900 font-mono-num shrink-0">
                  {(item.unitPrice * item.quantity).toLocaleString('en-US')} ج.م
                </span>
              </div>
            ))}
          </div>

          {/* Coupon Input */}
          <div className="pt-4 border-t border-stone-100 space-y-2">
            <label className="block text-xs font-semibold text-stone-700">هل لديك كوبون خصم؟</label>
            <div className="flex gap-2">
              <input
                type="text"
                value={couponInput}
                onChange={(e) => setCouponInput(e.target.value)}
                placeholder="مثال: WELCOME10"
                className="flex-1 border border-stone-300 rounded-lg px-3 py-2 text-sm uppercase font-mono-num"
              />
              <button
                type="button"
                onClick={handleApplyCoupon}
                className="px-4 py-2 bg-stone-900 text-white text-xs font-semibold rounded-lg hover:bg-stone-800"
              >
                تطبيق
              </button>
            </div>
            {couponError && <p className="text-xs text-red-700">{couponError}</p>}
            {appliedCoupon && (
              <p className="text-xs text-emerald-800 font-semibold">
                تم تطبيق الكوبون {appliedCoupon.code} (خصم {appliedCoupon.discount} ج.م)
              </p>
            )}
          </div>

          {/* Totals */}
          <dl className="pt-4 border-t border-stone-200 space-y-2.5 text-sm">
            <div className="flex justify-between">
              <dt className="text-stone-600">الإجمالي الفرعي</dt>
              <dd className="font-semibold font-mono-num">{cartSubtotal.toLocaleString('en-US')} ج.م</dd>
            </div>
            {discount > 0 && (
              <div className="flex justify-between text-emerald-800">
                <dt>الخصم</dt>
                <dd className="font-semibold font-mono-num">-{discount.toLocaleString('en-US')} ج.م</dd>
              </div>
            )}
            <div className="flex justify-between">
              <dt className="text-stone-600 flex items-center gap-1.5">
                <Truck className="w-4 h-4" />
                <span>الشحن ({selectedGov?.governorateName || '—'})</span>
              </dt>
              <dd className="font-semibold font-mono-num">
                {isFreeShipping ? 'مجاني' : `${shippingCost.toLocaleString('en-US')} ج.م`}
              </dd>
            </div>
            {codFee > 0 && (
              <div className="flex justify-between">
                <dt className="text-stone-600">رسوم الدفع عند الاستلام</dt>
                <dd className="font-semibold font-mono-num">{codFee.toLocaleString('en-US')} ج.م</dd>
              </div>
            )}
            <div className="flex justify-between pt-3 border-t border-stone-200 text-base font-bold text-stone-900">
              <dt>الإجمالي النهائي</dt>
              <dd className="font-mono-num">{finalTotal.toLocaleString('en-US')} ج.م</dd>
            </div>
          </dl>

          <div className="flex items-center gap-2 text-xs text-stone-500 pt-2">
            <Lock className="w-3.5 h-3.5" />
            <span>الأسعار والخصومات يتم التحقق منها تلقائياً على قاعدة البيانات لمنع التلاعب.</span>
          </div>
          <div className="flex items-center gap-2 text-xs text-stone-500">
            <ShieldCheck className="w-3.5 h-3.5" />
            <span>منع تكرار الطلبات التلقائي مفعل.</span>
          </div>
        </aside>
      </div>
    </div>
  );
}
