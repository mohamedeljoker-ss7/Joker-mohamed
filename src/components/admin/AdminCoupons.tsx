import React, { useState } from 'react';
import { useStore } from '../../context/StoreContext';
import { ActorContext, getReadableErrorMessage, saveCouponAdmin } from '../../services/storeService';
import { Category, Coupon, Product } from '../../types/store';

export function AdminCoupons({
  coupons,
  categories,
  products,
  actor,
  onReload,
}: {
  coupons: Coupon[];
  categories: Category[];
  products: Product[];
  actor: ActorContext;
  onReload: () => Promise<void>;
}) {
  const { notify } = useStore();
  const [code, setCode] = useState('');
  const [discountType, setDiscountType] = useState<'percent' | 'fixed'>('percent');
  const [discountValue, setDiscountValue] = useState(10);
  const [minOrderAmount, setMinOrderAmount] = useState(200);
  const [maxUses, setMaxUses] = useState(100);
  const [startDate, setStartDate] = useState('2026-01-01');
  const [endDate, setEndDate] = useState('2027-12-31');
  const [selectedCats, setSelectedCats] = useState<string[]>([]);
  const [selectedProds, setSelectedProds] = useState<string[]>([]);
  const [active, setActive] = useState(true);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const existing = coupons.find((c) => c.code === code.trim().toUpperCase());
      await saveCouponAdmin(
        {
          code,
          discountType,
          discountValue,
          minOrderAmount,
          maxUses,
          startDate,
          endDate,
          applicableCategoryIds: selectedCats,
          applicableProductIds: selectedProds,
          active,
        },
        !existing,
        actor
      );
      notify('تم حفظ الكوبون بنجاح', 'success');
      setCode('');
      setSelectedCats([]);
      setSelectedProds([]);
      await onReload();
    } catch (err) {
      notify(getReadableErrorMessage(err, 'تعذر حفظ الكوبون'), 'error');
    }
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
      <form onSubmit={handleSave} className="lg:col-span-5 bg-white border border-stone-200 rounded-xl p-5 space-y-4 text-sm">
        <h2 className="text-base font-bold text-stone-900">إنشاء / تعديل كوبون خصم</h2>
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="block text-xs font-semibold mb-1">كود الكوبون *</label>
            <input
              type="text"
              required
              dir="ltr"
              value={code}
              onChange={(e) => setCode(e.target.value.toUpperCase())}
              placeholder="SAVE15"
              className="w-full border border-stone-300 rounded-lg px-3 py-2 font-mono-num uppercase"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold mb-1">نوع الخصم</label>
            <select
              value={discountType}
              onChange={(e) => setDiscountType(e.target.value as 'percent' | 'fixed')}
              className="w-full border border-stone-300 rounded-lg px-3 py-2 bg-white"
            >
              <option value="percent">نسبة مئوية (%)</option>
              <option value="fixed">مبلغ ثابت (ج.م)</option>
            </select>
          </div>
          <div>
            <label className="block text-xs font-semibold mb-1">قيمة الخصم</label>
            <input
              type="number"
              min={1}
              required
              value={discountValue}
              onChange={(e) => setDiscountValue(Number(e.target.value))}
              className="w-full border border-stone-300 rounded-lg px-3 py-2 font-mono-num"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold mb-1">الحد الأدنى للطلب (ج.م)</label>
            <input
              type="number"
              min={0}
              value={minOrderAmount}
              onChange={(e) => setMinOrderAmount(Number(e.target.value))}
              className="w-full border border-stone-300 rounded-lg px-3 py-2 font-mono-num"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold mb-1">عدد مرات الاستخدام (0 = مفتوح)</label>
            <input
              type="number"
              min={0}
              value={maxUses}
              onChange={(e) => setMaxUses(Number(e.target.value))}
              className="w-full border border-stone-300 rounded-lg px-3 py-2 font-mono-num"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold mb-1">تاريخ البداية</label>
            <input
              type="date"
              value={startDate}
              onChange={(e) => setStartDate(e.target.value)}
              className="w-full border border-stone-300 rounded-lg px-3 py-2 font-mono-num"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold mb-1">تاريخ النهاية</label>
            <input
              type="date"
              value={endDate}
              onChange={(e) => setEndDate(e.target.value)}
              className="w-full border border-stone-300 rounded-lg px-3 py-2 font-mono-num"
            />
          </div>
        </div>

        <div>
          <label className="block text-xs font-semibold mb-1">تخصيص الأقسام (اتركه فارغاً لكل الأقسام)</label>
          <div className="flex flex-wrap gap-2 max-h-24 overflow-y-auto border border-stone-200 rounded-lg p-2">
            {categories.map((c) => (
              <label key={c.id} className="inline-flex items-center gap-1.5 text-xs">
                <input
                  type="checkbox"
                  checked={selectedCats.includes(c.id)}
                  onChange={(e) =>
                    setSelectedCats((prev) =>
                      e.target.checked ? [...prev, c.id] : prev.filter((id) => id !== c.id)
                    )
                  }
                />
                <span>{c.name}</span>
              </label>
            ))}
          </div>
        </div>

        <div>
          <label className="block text-xs font-semibold mb-1">تخصيص المنتجات (اختياري)</label>
          <div className="flex flex-wrap gap-2 max-h-24 overflow-y-auto border border-stone-200 rounded-lg p-2">
            {products.slice(0, 20).map((p) => (
              <label key={p.id} className="inline-flex items-center gap-1.5 text-xs">
                <input
                  type="checkbox"
                  checked={selectedProds.includes(p.id)}
                  onChange={(e) =>
                    setSelectedProds((prev) =>
                      e.target.checked ? [...prev, p.id] : prev.filter((id) => id !== p.id)
                    )
                  }
                />
                <span className="truncate max-w-[140px]">{p.name}</span>
              </label>
            ))}
          </div>
        </div>

        <label className="inline-flex items-center gap-2 text-xs font-semibold">
          <input type="checkbox" checked={active} onChange={(e) => setActive(e.target.checked)} />
          <span>تفعيل الكوبون</span>
        </label>

        <button type="submit" className="w-full py-2.5 bg-stone-900 text-white text-xs font-semibold rounded-lg">
          حفظ الكوبون
        </button>
      </form>

      <div className="lg:col-span-7 bg-white border border-stone-200 rounded-xl overflow-hidden">
        <table className="w-full text-xs text-right">
          <thead className="bg-stone-50 border-b border-stone-200 text-stone-500">
            <tr>
              <th className="p-3.5">الكود</th>
              <th className="p-3.5">الخصم</th>
              <th className="p-3.5">الاستخدام</th>
              <th className="p-3.5">الصلاحية</th>
              <th className="p-3.5">الحالة</th>
              <th className="p-3.5">تبديل</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-stone-100">
            {coupons.map((cp) => (
              <tr key={cp.id}>
                <td className="p-3.5 font-mono-num font-bold text-stone-900">{cp.code}</td>
                <td className="p-3.5 font-mono-num">
                  {cp.discountType === 'percent' ? `${cp.discountValue}%` : `${cp.discountValue} ج.م`}
                </td>
                <td className="p-3.5 font-mono-num">
                  {cp.usedCount} / {cp.maxUses || '∞'}
                </td>
                <td className="p-3.5 font-mono-num text-stone-500">
                  {cp.startDate} ← {cp.endDate}
                </td>
                <td className="p-3.5">
                  {cp.active ? (
                    <span className="text-emerald-700 font-semibold">مفعل</span>
                  ) : (
                    <span className="text-red-700 font-semibold">موقوف</span>
                  )}
                </td>
                <td className="p-3.5">
                  <button
                    type="button"
                    onClick={async () => {
                      try {
                        await saveCouponAdmin({ ...cp, active: !cp.active }, false, actor);
                        await onReload();
                      } catch (err) {
                        notify(getReadableErrorMessage(err, 'تعذر تحديث حالة الكوبون'), 'error');
                      }
                    }}
                    className="px-2.5 py-1 border border-stone-300 rounded font-semibold"
                  >
                    {cp.active ? 'إيقاف' : 'تفعيل'}
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
