import React, { useEffect, useState } from 'react';
import { useStore } from '../../context/StoreContext';
import { ActorContext, createRefundAdmin, getReadableErrorMessage } from '../../services/storeService';
import {
  PAYMENT_STATUS_LABELS,
  PaymentGatewayConfigStatus,
  PaymentRecord,
  RefundRecord,
} from '../../types/store';

export function AdminPayments({
  payments,
  refunds,
  actor,
  onReload,
}: {
  payments: PaymentRecord[];
  refunds: RefundRecord[];
  actor: ActorContext;
  onReload: () => Promise<void>;
}) {
  const { notify, hasPermission } = useStore();
  const canManage = hasPermission('payments.manage');
  const [filter, setFilter] = useState<'all' | 'paid' | 'pending' | 'failed' | 'refunded'>('all');
  const [gateways, setGateways] = useState<PaymentGatewayConfigStatus[]>([]);
  const [refundTarget, setRefundTarget] = useState<PaymentRecord | null>(null);
  const [refundReason, setRefundReason] = useState('');
  const [refundAmount, setRefundAmount] = useState(0);

  useEffect(() => {
    fetch('/api/payments/config')
      .then((r) => r.json())
      .then((d) => setGateways(d.gateways || []))
      .catch(() => setGateways([]));
  }, []);

  const filtered = payments.filter((p) => (filter === 'all' ? true : p.status === filter));

  const handleRequestRefund = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!refundTarget || refundAmount <= 0 || !refundReason.trim()) return;
    try {
      await createRefundAdmin(refundTarget, refundAmount, refundReason, actor);
      notify('تم تسجيل طلب الاسترداد بنجاح', 'success');
      setRefundTarget(null);
      setRefundReason('');
      await onReload();
    } catch (err) {
      notify(getReadableErrorMessage(err, 'تعذر تسجيل الاسترداد'), 'error');
    }
  };

  return (
    <div className="space-y-6">
      {/* Gateway Readiness Status */}
      <div className="bg-white border border-stone-200 rounded-xl p-5 space-y-3">
        <h2 className="text-base font-bold text-stone-900">حالة ربط بوابات الدفع الإلكتروني</h2>
        <p className="text-xs text-stone-600">
          لا يتم تفعيل الدفع الإلكتروني الفعلي إلا بعد إضافة مفاتيح API التجارية الحقيقية على الخادم والتحقق من توقيع Webhook.
        </p>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          {gateways.map((g) => (
            <div key={g.id} className="border border-stone-200 rounded-lg p-3 text-xs space-y-1">
              <div className="flex items-center justify-between">
                <strong className="text-stone-900">{g.name}</strong>
                <span className={g.configured ? 'text-emerald-700 font-semibold' : 'text-amber-700 font-semibold'}>
                  {g.configured ? 'مربوط ومهيأ' : 'غير مربوط'}
                </span>
              </div>
              {!g.configured && g.missingEnv.length > 0 && (
                <p className="text-[11px] text-stone-500 font-mono-num" dir="ltr">
                  Missing: {g.missingEnv.join(', ')}
                </p>
              )}
            </div>
          ))}
        </div>
      </div>

      {/* Payments Table */}
      <div className="bg-white border border-stone-200 rounded-xl overflow-hidden">
        <div className="p-4 border-b border-stone-200 flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-base font-bold text-stone-900">سجل المعاملات ({filtered.length})</h2>
          <div className="flex flex-wrap gap-1.5">
            {(['all', 'paid', 'pending', 'failed', 'refunded'] as const).map((st) => (
              <button
                key={st}
                type="button"
                onClick={() => setFilter(st)}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold ${
                  filter === st ? 'bg-stone-900 text-white' : 'bg-stone-100 text-stone-700'
                }`}
              >
                {st === 'all' ? 'الكل' : PAYMENT_STATUS_LABELS[st]}
              </button>
            ))}
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-xs text-right">
            <thead className="bg-stone-50 border-b border-stone-200 text-stone-500">
              <tr>
                <th className="p-3.5">رقم الطلب</th>
                <th className="p-3.5">الوسيلة / البوابة</th>
                <th className="p-3.5">المبلغ</th>
                <th className="p-3.5">الحالة</th>
                <th className="p-3.5">مرجع البوابة</th>
                <th className="p-3.5">استرداد</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-stone-100">
              {filtered.length === 0 ? (
                <tr>
                  <td colSpan={6} className="p-8 text-center text-stone-500">
                    لا توجد معاملات مالية مسجلة.
                  </td>
                </tr>
              ) : (
                filtered.map((p) => (
                  <tr key={p.id}>
                    <td className="p-3.5 font-mono-num font-bold text-stone-900">{p.orderNumber}</td>
                    <td className="p-3.5">
                      {p.method === 'cod' ? 'عند الاستلام' : `إلكتروني (${p.gateway})`}
                    </td>
                    <td className="p-3.5 font-mono-num font-bold">{p.amount} ج.م</td>
                    <td className="p-3.5 font-semibold">
                      {PAYMENT_STATUS_LABELS[p.status]}
                      {p.failureReason && <span className="block text-red-600">{p.failureReason}</span>}
                    </td>
                    <td className="p-3.5 font-mono-num text-stone-500">{p.gatewayTransactionId || '—'}</td>
                    <td className="p-3.5">
                      {canManage && p.status === 'paid' && (
                        <button
                          type="button"
                          onClick={() => {
                            setRefundTarget(p);
                            setRefundAmount(p.amount);
                          }}
                          className="px-2.5 py-1 border border-stone-300 rounded hover:bg-stone-50 font-semibold"
                        >
                          طلب استرداد
                        </button>
                      )}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Refunds History */}
      {refunds.length > 0 && (
        <div className="bg-white border border-stone-200 rounded-xl p-5 space-y-3">
          <h3 className="text-sm font-bold text-stone-900">سجل طلبات الاسترداد ({refunds.length})</h3>
          <div className="divide-y divide-stone-100 text-xs">
            {refunds.map((r) => (
              <div key={r.id} className="py-2.5 flex items-center justify-between gap-4">
                <div>
                  <span className="font-mono-num font-bold">{r.orderNumber}</span>
                  <span className="text-stone-600"> — {r.reason}</span>
                </div>
                <div className="font-mono-num font-bold text-stone-900">
                  {r.amount} ج.م · {r.status}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {refundTarget && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <form onSubmit={handleRequestRefund} className="bg-white rounded-2xl max-w-md w-full p-6 space-y-4">
            <h3 className="text-base font-bold text-stone-900">
              تسجيل استرداد للطلب {refundTarget.orderNumber}
            </h3>
            <div>
              <label className="block text-xs font-semibold mb-1">المبلغ (ج.م)</label>
              <input
                type="number"
                required
                min={1}
                max={refundTarget.amount}
                value={refundAmount}
                onChange={(e) => setRefundAmount(Number(e.target.value))}
                className="w-full border border-stone-300 rounded-lg px-3 py-2 text-sm font-mono-num"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold mb-1">سبب الاسترداد</label>
              <textarea
                required
                rows={3}
                value={refundReason}
                onChange={(e) => setRefundReason(e.target.value)}
                className="w-full border border-stone-300 rounded-lg px-3 py-2 text-sm"
              />
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setRefundTarget(null)}
                className="px-4 py-2 border border-stone-300 rounded-lg text-xs font-semibold"
              >
                إلغاء
              </button>
              <button
                type="submit"
                className="px-4 py-2 bg-stone-900 text-white rounded-lg text-xs font-semibold"
              >
                حفظ طلب الاسترداد
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
