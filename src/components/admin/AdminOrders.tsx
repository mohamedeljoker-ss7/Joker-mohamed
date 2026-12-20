import React, { useMemo, useState } from 'react';
import { Download, Printer, X } from 'lucide-react';
import * as XLSX from 'xlsx';
import { useStore } from '../../context/StoreContext';
import { ActorContext, getReadableErrorMessage, updateOrderStatusAdmin } from '../../services/storeService';
import {
  Order,
  ORDER_STATUS_LABELS,
  OrderStatus,
  PAYMENT_STATUS_LABELS,
  PaymentStatus,
} from '../../types/store';

export function AdminOrders({
  orders,
  actor,
  onReload,
}: {
  orders: Order[];
  actor: ActorContext;
  onReload: () => Promise<void>;
}) {
  const { notify } = useStore();
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | OrderStatus>('all');
  const [selectedOrder, setSelectedOrder] = useState<Order | null>(null);
  const [nextStatus, setNextStatus] = useState<OrderStatus>('new');
  const [nextPaymentStatus, setNextPaymentStatus] = useState<PaymentStatus>('unpaid');
  const [statusNote, setStatusNote] = useState('');
  const [updating, setUpdating] = useState(false);

  const filtered = useMemo(() => {
    return orders.filter((o) => {
      if (statusFilter !== 'all' && o.status !== statusFilter) return false;
      if (search.trim()) {
        const q = search.toLowerCase();
        return (
          o.orderNumber.toLowerCase().includes(q) ||
          o.customerName.toLowerCase().includes(q) ||
          o.phone.includes(q)
        );
      }
      return true;
    });
  }, [orders, statusFilter, search]);

  const handleExportExcel = () => {
    const rows = filtered.map((o) => ({
      'رقم الطلب': o.orderNumber,
      'اسم العميل': o.customerName,
      'رقم الهاتف': o.phone,
      المحافظة: o.governorateName,
      المدينة: o.city,
      العنوان: o.address,
      'عدد القطع': o.itemCount,
      المنتجات: o.itemsSummary.map((i) => `${i.productName} (${i.quantity})`).join(' | '),
      'طريقة الدفع': o.paymentMethod === 'cod' ? 'عند الاستلام' : 'دفع إلكتروني',
      'حالة الدفع': PAYMENT_STATUS_LABELS[o.paymentStatus],
      'حالة الطلب': ORDER_STATUS_LABELS[o.status],
      'الإجمالي (ج.م)': o.total,
    }));
    const sheet = XLSX.utils.json_to_sheet(rows);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, sheet, 'Orders');
    XLSX.writeFile(wb, `orders-${new Date().toISOString().slice(0, 10)}.xlsx`);
  };

  const openOrderModal = (o: Order) => {
    setSelectedOrder(o);
    setNextStatus(o.status);
    setNextPaymentStatus(o.paymentStatus);
    setStatusNote('');
  };

  const handleUpdateStatus = async () => {
    if (!selectedOrder) return;
    setUpdating(true);
    try {
      await updateOrderStatusAdmin(selectedOrder, nextStatus, statusNote, actor, nextPaymentStatus);
      notify(`تم تحديث حالة الطلب ${selectedOrder.orderNumber}`, 'success');
      setSelectedOrder(null);
      await onReload();
    } catch (err) {
      notify(getReadableErrorMessage(err, 'تعذر تحديث الطلب'), 'error');
    } finally {
      setUpdating(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="bg-white border border-stone-200 rounded-xl p-4 flex flex-wrap items-center justify-between gap-4 no-print">
        <div className="flex flex-wrap items-center gap-3">
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="بحث برقم الطلب، الاسم، أو الهاتف..."
            className="border border-stone-300 rounded-lg px-3 py-2 text-sm w-64"
          />
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as typeof statusFilter)}
            className="border border-stone-300 rounded-lg px-3 py-2 text-sm bg-white"
          >
            <option value="all">كل الحالات</option>
            {(Object.keys(ORDER_STATUS_LABELS) as OrderStatus[]).map((st) => (
              <option key={st} value={st}>
                {ORDER_STATUS_LABELS[st]}
              </option>
            ))}
          </select>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 border border-stone-300 rounded-lg text-xs font-semibold hover:bg-stone-50"
          >
            <Printer className="w-4 h-4" />
            <span>طباعة</span>
          </button>
          <button
            type="button"
            onClick={handleExportExcel}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-stone-900 text-white rounded-lg text-xs font-semibold hover:bg-stone-800"
          >
            <Download className="w-4 h-4" />
            <span>تصدير Excel</span>
          </button>
        </div>
      </div>

      <div className="bg-white border border-stone-200 rounded-xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm text-right">
            <thead className="bg-stone-50 border-b border-stone-200 text-xs text-stone-500">
              <tr>
                <th className="p-3.5">رقم الطلب</th>
                <th className="p-3.5">العميل</th>
                <th className="p-3.5">الهاتف</th>
                <th className="p-3.5">العنوان</th>
                <th className="p-3.5">الدفع</th>
                <th className="p-3.5">حالة الطلب</th>
                <th className="p-3.5">الإجمالي</th>
                <th className="p-3.5 no-print">إدارة</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-stone-100 text-xs">
              {filtered.length === 0 ? (
                <tr>
                  <td colSpan={8} className="p-8 text-center text-stone-500">
                    لا توجد طلبات مطابقة.
                  </td>
                </tr>
              ) : (
                filtered.map((o) => (
                  <tr key={o.id} className="hover:bg-stone-50/60">
                    <td className="p-3.5 font-mono-num font-bold text-stone-900">{o.orderNumber}</td>
                    <td className="p-3.5 font-semibold text-stone-900">{o.customerName}</td>
                    <td className="p-3.5 font-mono-num" dir="ltr">
                      {o.phone}
                    </td>
                    <td className="p-3.5 text-stone-600 max-w-[200px] truncate">
                      {o.governorateName} - {o.city}
                    </td>
                    <td className="p-3.5">
                      <span className="block">{o.paymentMethod === 'cod' ? 'عند الاستلام' : 'إلكتروني'}</span>
                      <span className="text-[11px] text-stone-500">
                        {PAYMENT_STATUS_LABELS[o.paymentStatus]}
                      </span>
                    </td>
                    <td className="p-3.5 font-semibold text-amber-800">
                      {ORDER_STATUS_LABELS[o.status]}
                    </td>
                    <td className="p-3.5 font-mono-num font-bold text-stone-900">
                      {o.total.toLocaleString('en-US')} ج.م
                    </td>
                    <td className="p-3.5 no-print">
                      <button
                        type="button"
                        onClick={() => openOrderModal(o)}
                        className="px-3 py-1.5 border border-stone-300 rounded-lg font-semibold hover:bg-stone-50"
                      >
                        تفاصيل وتحديث
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Order Details & Status Modal */}
      {selectedOrder && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-2xl w-full max-h-[90vh] overflow-y-auto p-6 space-y-5">
            <div className="flex items-center justify-between border-b border-stone-200 pb-3">
              <h3 className="text-base font-bold text-stone-900 font-mono-num">
                فاتورة الطلب {selectedOrder.orderNumber}
              </h3>
              <button type="button" onClick={() => setSelectedOrder(null)}>
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="grid grid-cols-2 gap-3 text-xs bg-stone-50 p-4 rounded-xl">
              <div>
                <span className="text-stone-500 block">العميل</span>
                <strong className="text-stone-900">{selectedOrder.customerName}</strong>
              </div>
              <div>
                <span className="text-stone-500 block">الهاتف</span>
                <strong className="font-mono-num" dir="ltr">
                  {selectedOrder.phone} {selectedOrder.altPhone ? `/ ${selectedOrder.altPhone}` : ''}
                </strong>
              </div>
              <div className="col-span-2">
                <span className="text-stone-500 block">العنوان بالتفصيل</span>
                <strong>
                  {selectedOrder.governorateName} — {selectedOrder.city} — {selectedOrder.address}
                </strong>
              </div>
              {selectedOrder.notes && (
                <div className="col-span-2">
                  <span className="text-stone-500 block">ملاحظات</span>
                  <span>{selectedOrder.notes}</span>
                </div>
              )}
            </div>

            <div className="space-y-2">
              <h4 className="text-xs font-bold text-stone-700">المنتجات</h4>
              <div className="divide-y divide-stone-100 border border-stone-200 rounded-xl p-3 text-xs">
                {selectedOrder.itemsSummary.map((item, i) => (
                  <div key={i} className="py-2 flex items-center justify-between gap-2">
                    <div>
                      <p className="font-semibold text-stone-900">{item.productName}</p>
                      <p className="text-stone-500">
                        الكمية: {item.quantity} × {item.unitPrice} ج.م{' '}
                        {item.color || item.size ? `(${[item.color, item.size].filter(Boolean).join('/')})` : ''}
                      </p>
                    </div>
                    <span className="font-mono-num font-bold">{item.lineTotal} ج.م</span>
                  </div>
                ))}
              </div>
              <div className="text-xs space-y-1 pt-2 font-mono-num">
                <p>المجموع الفرعي: {selectedOrder.subtotal} ج.م</p>
                <p>الخصم: -{selectedOrder.discount} ج.م</p>
                <p>الشحن: {selectedOrder.shippingCost} ج.م</p>
                <p>رسوم التحصيل: {selectedOrder.codFee} ج.م</p>
                <p className="text-sm font-bold text-stone-900">الإجمالي: {selectedOrder.total} ج.م</p>
              </div>
            </div>

            <div className="border-t border-stone-200 pt-4 space-y-3 text-xs no-print">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold mb-1">تحديث حالة الطلب</label>
                  <select
                    value={nextStatus}
                    onChange={(e) => setNextStatus(e.target.value as OrderStatus)}
                    className="w-full border border-stone-300 rounded-lg px-3 py-2 bg-white"
                  >
                    {(Object.keys(ORDER_STATUS_LABELS) as OrderStatus[]).map((st) => (
                      <option key={st} value={st}>
                        {ORDER_STATUS_LABELS[st]}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block font-semibold mb-1">حالة الدفع</label>
                  <select
                    value={nextPaymentStatus}
                    onChange={(e) => setNextPaymentStatus(e.target.value as PaymentStatus)}
                    className="w-full border border-stone-300 rounded-lg px-3 py-2 bg-white"
                  >
                    {(Object.keys(PAYMENT_STATUS_LABELS) as PaymentStatus[]).map((pst) => (
                      <option key={pst} value={pst}>
                        {PAYMENT_STATUS_LABELS[pst]}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
              <div>
                <label className="block font-semibold mb-1">ملاحظة التحديث (تظهر في تتبع العميل)</label>
                <input
                  type="text"
                  value={statusNote}
                  onChange={(e) => setStatusNote(e.target.value)}
                  placeholder="مثال: تم تسليم الشحنة لشركة الشحن"
                  className="w-full border border-stone-300 rounded-lg px-3 py-2"
                />
              </div>
              <div className="flex justify-between items-center pt-2">
                <button
                  type="button"
                  onClick={() => window.print()}
                  className="inline-flex items-center gap-1.5 px-4 py-2 border border-stone-300 rounded-lg font-semibold"
                >
                  <Printer className="w-4 h-4" />
                  <span>طباعة الفاتورة</span>
                </button>
                <button
                  type="button"
                  disabled={updating}
                  onClick={handleUpdateStatus}
                  className="px-5 py-2 bg-stone-900 text-white rounded-lg font-semibold"
                >
                  {updating ? 'جاري الحفظ...' : 'حفظ التحديث'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
