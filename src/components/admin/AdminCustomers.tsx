import React, { useMemo, useState } from 'react';
import { Bell, Send } from 'lucide-react';
import { useStore } from '../../context/StoreContext';
import { sendNotificationAdmin } from '../../services/storeService';
import { Order, ORDER_STATUS_LABELS } from '../../types/store';

export function AdminCustomers({ orders }: { orders: Order[] }) {
  const { notify } = useStore();
  const [search, setSearch] = useState('');
  const [selectedPhone, setSelectedPhone] = useState<string | null>(null);
  const [notifTitle, setNotifTitle] = useState('');
  const [notifMessage, setNotifMessage] = useState('');
  const [notifTarget, setNotifTarget] = useState<'all_customers' | 'selected'>('all_customers');
  const [sendingNotif, setSendingNotif] = useState(false);

  const customers = useMemo(() => {
    const map = new Map<
      string,
      {
        phone: string;
        name: string;
        governorate: string;
        city: string;
        ordersCount: number;
        totalSpent: number;
        orders: Order[];
      }
    >();

    orders.forEach((o) => {
      const key = o.phone.replace(/[^\d]/g, '') || o.phone;
      const existing = map.get(key);
      const validSpend = o.status !== 'cancelled' && o.status !== 'returned' ? o.total : 0;
      if (existing) {
        existing.ordersCount += 1;
        existing.totalSpent += validSpend;
        existing.orders.push(o);
      } else {
        map.set(key, {
          phone: o.phone,
          name: o.customerName,
          governorate: o.governorateName,
          city: o.city,
          ordersCount: 1,
          totalSpent: validSpend,
          orders: [o],
        });
      }
    });

    return Array.from(map.values()).filter((c) => {
      if (!search.trim()) return true;
      const q = search.toLowerCase();
      return c.name.toLowerCase().includes(q) || c.phone.includes(q) || c.governorate.toLowerCase().includes(q);
    });
  }, [orders, search]);

  const activeCustomer = customers.find((c) => c.phone === selectedPhone);
  const activeCustomerUserId = activeCustomer?.orders.find((o) => Boolean(o.userId))?.userId || '';

  const handleSendNotification = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!notifTitle.trim() || !notifMessage.trim()) return;
    if (notifTarget === 'selected' && !activeCustomerUserId) {
      notify('هذا العميل ليس لديه حساب مسجل لاستلام إشعارات فورية.', 'error');
      return;
    }
    setSendingNotif(true);
    try {
      const res = await sendNotificationAdmin({
        audience: notifTarget === 'selected' ? 'user' : 'all_customers',
        userId: notifTarget === 'selected' ? activeCustomerUserId : undefined,
        type: 'promotion',
        title: notifTitle.trim(),
        message: notifMessage.trim(),
      });
      setNotifTitle('');
      setNotifMessage('');
      notify(`تم إرسال الإشعار بنجاح (${res.sentCount} مستلم)`, 'success');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'تعذر إرسال الإشعار.', 'error');
    } finally {
      setSendingNotif(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="bg-white border border-stone-200 rounded-xl p-4 flex flex-wrap items-center justify-between gap-4">
        <h2 className="text-base font-bold text-stone-900">قاعدة بيانات العملاء ({customers.length})</h2>
        <input
          type="search"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="ابحث باسم العميل أو رقم الهاتف..."
          className="border border-stone-300 rounded-lg px-3 py-2 text-sm w-64"
        />
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <div className="lg:col-span-7 bg-white border border-stone-200 rounded-xl overflow-hidden">
          <table className="w-full text-xs text-right">
            <thead className="bg-stone-50 border-b border-stone-200 text-stone-500">
              <tr>
                <th className="p-3.5">العميل</th>
                <th className="p-3.5">الهاتف</th>
                <th className="p-3.5">المحافظة</th>
                <th className="p-3.5">الطلبات</th>
                <th className="p-3.5">إجمالي المشتريات</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-stone-100">
              {customers.length === 0 ? (
                <tr>
                  <td colSpan={5} className="p-8 text-center text-stone-500">
                    لا يوجد عملاء مسجلون بعد.
                  </td>
                </tr>
              ) : (
                customers.map((c) => (
                  <tr
                    key={c.phone}
                    onClick={() => setSelectedPhone(c.phone)}
                    className={`cursor-pointer hover:bg-stone-50 ${
                      selectedPhone === c.phone ? 'bg-stone-50' : ''
                    }`}
                  >
                    <td className="p-3.5 font-semibold text-stone-900">{c.name}</td>
                    <td className="p-3.5 font-mono-num" dir="ltr">
                      {c.phone}
                    </td>
                    <td className="p-3.5 text-stone-600">
                      {c.governorate} - {c.city}
                    </td>
                    <td className="p-3.5 font-mono-num font-bold">{c.ordersCount}</td>
                    <td className="p-3.5 font-mono-num font-bold text-stone-900">
                      {c.totalSpent.toLocaleString('en-US')} ج.م
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        <div className="lg:col-span-5 space-y-6">
          <div className="bg-white border border-stone-200 rounded-xl p-5 space-y-4">
            <h3 className="text-sm font-bold text-stone-900">سجل طلبات العميل</h3>
            {!activeCustomer ? (
              <p className="text-xs text-stone-500 py-8 text-center">
                اضغط على أي عميل من الجدول لعرض سجل طلباته.
              </p>
            ) : (
              <div className="space-y-3">
                <div className="border-b border-stone-100 pb-3 text-xs">
                  <p className="font-bold text-stone-900 text-sm">{activeCustomer.name}</p>
                  <p className="text-stone-500 font-mono-num mt-0.5" dir="ltr">
                    {activeCustomer.phone}
                  </p>
                </div>
                <div className="space-y-2 max-h-80 overflow-y-auto">
                  {activeCustomer.orders.map((ord) => (
                    <div key={ord.id} className="bg-stone-50 rounded-lg p-3 text-xs flex justify-between">
                      <div>
                        <p className="font-mono-num font-bold text-stone-900">{ord.orderNumber}</p>
                        <p className="text-stone-500 mt-0.5">{ORDER_STATUS_LABELS[ord.status]}</p>
                      </div>
                      <span className="font-mono-num font-bold">{ord.total} ج.م</span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>

          <form onSubmit={handleSendNotification} className="bg-white border border-stone-200 rounded-xl p-5 space-y-3">
            <div className="flex items-center gap-2 text-sm font-bold text-stone-900">
              <Bell className="w-4 h-4 text-amber-700" />
              <span>إرسال إشعار فوري للعملاء</span>
            </div>
            <div className="grid grid-cols-2 gap-2 text-xs font-semibold">
              <button
                type="button"
                onClick={() => setNotifTarget('all_customers')}
                className={`py-2 rounded-lg border ${
                  notifTarget === 'all_customers'
                    ? 'bg-stone-900 text-white border-stone-900'
                    : 'bg-stone-50 text-stone-700 border-stone-200'
                }`}
              >
                جميع الحسابات
              </button>
              <button
                type="button"
                onClick={() => setNotifTarget('selected')}
                disabled={!activeCustomerUserId}
                className={`py-2 rounded-lg border disabled:opacity-40 ${
                  notifTarget === 'selected'
                    ? 'bg-stone-900 text-white border-stone-900'
                    : 'bg-stone-50 text-stone-700 border-stone-200'
                }`}
              >
                العميل المحدد
              </button>
            </div>
            <input
              type="text"
              required
              value={notifTitle}
              onChange={(e) => setNotifTitle(e.target.value)}
              placeholder="عنوان الإشعار (مثال: خصم 20% على شنط هاند ميد)"
              className="w-full border border-stone-300 rounded-lg px-3 py-2 text-xs"
            />
            <textarea
              required
              rows={3}
              value={notifMessage}
              onChange={(e) => setNotifMessage(e.target.value)}
              placeholder="اكتب نص العرض أو التحديث..."
              className="w-full border border-stone-300 rounded-lg px-3 py-2 text-xs resize-none"
            />
            <button
              type="submit"
              disabled={sendingNotif}
              className="w-full inline-flex items-center justify-center gap-2 py-2.5 bg-stone-900 text-white text-xs font-semibold rounded-lg hover:bg-stone-800 disabled:opacity-60"
            >
              <Send className="w-3.5 h-3.5" />
              <span>{sendingNotif ? 'جاري الإرسال...' : 'إرسال الإشعار الآن'}</span>
            </button>
          </form>
        </div>
      </div>
    </div>
  );
}
