import React, { useState } from 'react';
import { PackageSearch } from 'lucide-react';
import { lookupOrderTracking } from '../../services/storeService';
import { ORDER_STATUS_LABELS, OrderTracking, PAYMENT_STATUS_LABELS } from '../../types/store';

export function OrderTrackingView() {
  const [orderNumber, setOrderNumber] = useState('');
  const [phone, setPhone] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [tracking, setTracking] = useState<OrderTracking | null>(null);

  const handleLookup = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setTracking(null);
    setLoading(true);
    try {
      const res = await lookupOrderTracking(orderNumber, phone);
      if (!res) {
        setError('لم يتم العثور على طلب مطابق لرقم الطلب ورقم الهاتف المدخلين.');
      } else {
        setTracking(res);
      }
    } catch {
      setError('حدث خطأ أثناء البحث عن الطلب.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="max-w-2xl mx-auto px-4 py-12 space-y-8">
      <div className="bg-white border border-stone-200 rounded-2xl p-6 sm:p-8 space-y-6">
        <div className="flex items-center gap-3">
          <PackageSearch className="w-6 h-6 text-stone-900" />
          <div>
            <h1 className="text-2xl font-bold text-stone-900 font-display">تتبع طلبك</h1>
            <p className="text-xs text-stone-500">أدخل رقم الطلب ورقم الهاتف المسجل لعرض حالة الشحنة</p>
          </div>
        </div>

        <form onSubmit={handleLookup} className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-semibold text-stone-700 mb-1.5">رقم الطلب</label>
            <input
              type="text"
              required
              dir="ltr"
              value={orderNumber}
              onChange={(e) => setOrderNumber(e.target.value)}
              placeholder="ORD-261208-1234"
              className="w-full border border-stone-300 rounded-lg px-3.5 py-2.5 text-sm text-right font-mono-num"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-stone-700 mb-1.5">رقم الهاتف</label>
            <input
              type="tel"
              required
              dir="ltr"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              placeholder="01012345678"
              className="w-full border border-stone-300 rounded-lg px-3.5 py-2.5 text-sm text-right font-mono-num"
            />
          </div>
          <div className="sm:col-span-2">
            <button
              type="submit"
              disabled={loading}
              className="w-full py-3 bg-stone-900 text-white text-sm font-semibold rounded-lg hover:bg-stone-800 disabled:opacity-50"
            >
              {loading ? 'جاري البحث...' : 'عرض حالة الطلب'}
            </button>
          </div>
        </form>

        {error && <p className="text-sm text-red-700 bg-red-50 border border-red-200 rounded-lg p-3">{error}</p>}
      </div>

      {tracking && (
        <div className="bg-white border border-stone-200 rounded-2xl p-6 sm:p-8 space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-4 border-b border-stone-100 pb-4">
            <div>
              <p className="text-xs text-stone-500">رقم الطلب</p>
              <p className="text-lg font-bold text-stone-900 font-mono-num">{tracking.orderNumber}</p>
            </div>
            <div className="text-left">
              <p className="text-xs text-stone-500">الحالة الحالية</p>
              <p className="text-base font-bold text-amber-800">
                {ORDER_STATUS_LABELS[tracking.status]}
              </p>
            </div>
          </div>

          <dl className="grid grid-cols-2 sm:grid-cols-4 gap-4 text-sm">
            <div>
              <dt className="text-xs text-stone-500">حالة الدفع</dt>
              <dd className="font-semibold text-stone-900">
                {PAYMENT_STATUS_LABELS[tracking.paymentStatus]}
              </dd>
            </div>
            <div>
              <dt className="text-xs text-stone-500">الطريقة</dt>
              <dd className="font-semibold text-stone-900">
                {tracking.paymentMethod === 'cod' ? 'عند الاستلام' : 'دفع إلكتروني'}
              </dd>
            </div>
            <div>
              <dt className="text-xs text-stone-500">المحافظة</dt>
              <dd className="font-semibold text-stone-900">{tracking.governorateName}</dd>
            </div>
            <div>
              <dt className="text-xs text-stone-500">الإجمالي</dt>
              <dd className="font-bold text-stone-900 font-mono-num">
                {tracking.total.toLocaleString('en-US')} ج.م
              </dd>
            </div>
          </dl>

          <div className="space-y-3 pt-4 border-t border-stone-100">
            <h2 className="text-sm font-bold text-stone-900">سجل تحديثات الطلب</h2>
            <div className="space-y-3">
              {tracking.statusHistory.map((h, i) => (
                <div key={i} className="flex items-start justify-between gap-4 text-xs bg-stone-50 rounded-lg p-3">
                  <div>
                    <p className="font-bold text-stone-900">{ORDER_STATUS_LABELS[h.status]}</p>
                    <p className="text-stone-600 mt-0.5">{h.note}</p>
                  </div>
                  <span className="text-stone-400 font-mono-num shrink-0">
                    {new Date(h.atIso).toLocaleDateString('ar-EG')}
                  </span>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
