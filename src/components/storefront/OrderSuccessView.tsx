import React from 'react';
import { CheckCircle2, Printer } from 'lucide-react';
import { useStore } from '../../context/StoreContext';

export function OrderSuccessView({ orderNumber }: { orderNumber: string }) {
  const { navigate } = useStore();
  let receipt: {
    orderNumber: string;
    total: number;
    paymentMethod: string;
    paymentNotice?: string;
    customerName?: string;
    phone?: string;
    governorateName?: string;
  } | null = null;

  try {
    const raw = sessionStorage.getItem('last_order_receipt');
    if (raw) receipt = JSON.parse(raw);
  } catch {
    // ignore
  }

  return (
    <div className="max-w-2xl mx-auto px-4 py-12">
      <div className="bg-white border border-stone-200 rounded-2xl p-8 text-center space-y-6">
        <div className="w-14 h-14 rounded-full bg-emerald-50 text-emerald-700 flex items-center justify-center mx-auto">
          <CheckCircle2 className="w-8 h-8" />
        </div>

        <div>
          <h1 className="text-2xl font-bold text-stone-900 font-display mb-2">
            تم استلام طلبك بنجاح
          </h1>
          <p className="text-sm text-stone-600">
            شكراً لتسوقك معنا{receipt?.customerName ? ` يا ${receipt.customerName}` : ''}. رقم طلبك الفريد هو:
          </p>
          <p className="text-2xl font-bold text-stone-900 font-mono-num mt-3 tracking-wide">
            {orderNumber}
          </p>
        </div>

        {receipt?.paymentNotice && (
          <div className="bg-amber-50 border border-amber-200 text-amber-900 rounded-xl p-4 text-xs text-right leading-relaxed">
            {receipt.paymentNotice}
          </div>
        )}

        {receipt && (
          <dl className="bg-stone-50 border border-stone-200 rounded-xl p-5 grid grid-cols-2 gap-4 text-right text-sm">
            <div>
              <dt className="text-xs text-stone-500">الإجمالي</dt>
              <dd className="font-bold text-stone-900 font-mono-num">
                {receipt.total.toLocaleString('en-US')} ج.م
              </dd>
            </div>
            <div>
              <dt className="text-xs text-stone-500">طريقة الدفع</dt>
              <dd className="font-semibold text-stone-900">
                {receipt.paymentMethod === 'cod' ? 'الدفع عند الاستلام' : 'دفع إلكتروني'}
              </dd>
            </div>
            {receipt.governorateName && (
              <div>
                <dt className="text-xs text-stone-500">المحافظة</dt>
                <dd className="font-semibold text-stone-900">{receipt.governorateName}</dd>
              </div>
            )}
            {receipt.phone && (
              <div>
                <dt className="text-xs text-stone-500">هاتف التتبع</dt>
                <dd className="font-semibold text-stone-900 font-mono-num" dir="ltr">
                  {receipt.phone}
                </dd>
              </div>
            )}
          </dl>
        )}

        <div className="flex flex-wrap items-center justify-center gap-3 pt-2 no-print">
          <button
            type="button"
            onClick={() => navigate('/track')}
            className="px-5 py-2.5 bg-stone-900 text-white text-sm font-semibold rounded-lg hover:bg-stone-800"
          >
            تتبع حالة الطلب
          </button>
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-2 px-5 py-2.5 border border-stone-300 text-stone-800 text-sm font-semibold rounded-lg hover:bg-stone-50"
          >
            <Printer className="w-4 h-4" />
            <span>طباعة الإيصال</span>
          </button>
          <button
            type="button"
            onClick={() => navigate('/')}
            className="px-5 py-2.5 text-sm font-semibold text-stone-600 hover:text-stone-900"
          >
            متابعة التسوق
          </button>
        </div>
      </div>
    </div>
  );
}
