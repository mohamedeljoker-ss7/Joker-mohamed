import React, { useEffect, useState } from 'react';
import { useStore } from '../../context/StoreContext';
import {
  ActorContext,
  getReadableErrorMessage,
  saveShippingRateAdmin,
  saveStoreSettingsAdmin,
  seedAllEgyptianGovernoratesAdmin,
} from '../../services/storeService';
import { ShippingRate } from '../../types/store';

export function AdminShipping({
  rates,
  actor,
  onReload,
}: {
  rates: ShippingRate[];
  actor: ActorContext;
  onReload: () => Promise<void>;
}) {
  const { settings, notify } = useStore();
  const [freeThreshold, setFreeThreshold] = useState(settings.freeShippingThreshold);
  const [editing, setEditing] = useState<ShippingRate | null>(null);
  const [govName, setGovName] = useState('');
  const [govNameEn, setGovNameEn] = useState('');
  const [cost, setCost] = useState(60);
  const [days, setDays] = useState('2 - 3 أيام عمل');
  const [active, setActive] = useState(true);
  const [areasText, setAreasText] = useState('');

  useEffect(() => {
    setFreeThreshold(settings.freeShippingThreshold);
  }, [settings.freeShippingThreshold]);

  const handleSaveThreshold = async () => {
    try {
      await saveStoreSettingsAdmin({ ...settings, freeShippingThreshold: Number(freeThreshold) }, actor);
      notify('تم تحديث الحد الأدنى للشحن المجاني', 'success');
      await onReload();
    } catch (err) {
      notify(getReadableErrorMessage(err, 'تعذر تحديث حد الشحن المجاني'), 'error');
    }
  };

  const handleEdit = (r: ShippingRate) => {
    setEditing(r);
    setGovName(r.governorateName);
    setGovNameEn(r.governorateNameEn || '');
    setCost(r.cost);
    setDays(r.estimatedDays);
    setActive(r.active);
    setAreasText((r.areas || []).map((a) => `${a.name}:${a.cost}`).join('\n'));
  };

  const handleSaveRate = async (e: React.FormEvent) => {
    e.preventDefault();
    const areas = areasText
      .split('\n')
      .map((line) => line.trim())
      .filter(Boolean)
      .map((line) => {
        const [name, c] = line.split(':');
        return { name: (name || '').trim(), cost: Number(c) || cost };
      });

    try {
      await saveShippingRateAdmin(
        {
          id: editing?.id || '',
          governorateName: govName,
          governorateNameEn: govNameEn || govName,
          cost: Number(cost),
          estimatedDays: days,
          areas,
          active,
          sortOrder: editing ? editing.sortOrder : rates.length + 1,
        },
        !editing,
        actor
      );
      notify('تم حفظ تكلفة الشحن بنجاح', 'success');
      setEditing(null);
      setGovName('');
      setGovNameEn('');
      setAreasText('');
      await onReload();
    } catch (err) {
      notify(getReadableErrorMessage(err, 'تعذر حفظ تكلفة الشحن'), 'error');
    }
  };

  return (
    <div className="space-y-6">
      {/* Free Shipping Threshold */}
      <div className="bg-white border border-stone-200 rounded-xl p-5 flex flex-wrap items-end justify-between gap-4">
        <div>
          <h2 className="text-base font-bold text-stone-900">إعدادات الشحن المجاني</h2>
          <p className="text-xs text-stone-500 mt-1">
            اجعل القيمة 0 لتعطيل الشحن المجاني، أو حدد الحد الأدنى لقيمة الطلب للحصول على شحن مجاني.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <input
            type="number"
            min={0}
            value={freeThreshold}
            onChange={(e) => setFreeThreshold(Number(e.target.value))}
            className="border border-stone-300 rounded-lg px-3 py-2 text-sm w-36 font-mono-num"
          />
          <button
            type="button"
            onClick={handleSaveThreshold}
            className="px-4 py-2 bg-stone-900 text-white text-xs font-semibold rounded-lg"
          >
            حفظ الحد
          </button>
          <button
            type="button"
            onClick={async () => {
              try {
                await seedAllEgyptianGovernoratesAdmin(actor);
                notify('تمت إضافة/تحديث جميع محافظات مصر (27 محافظة)', 'success');
                await onReload();
              } catch (err) {
                notify(getReadableErrorMessage(err, 'تعذر إضافة المحافظات'), 'error');
              }
            }}
            className="px-4 py-2 border border-stone-300 text-xs font-semibold rounded-lg hover:bg-stone-50"
          >
            إضافة جميع محافظات مصر (27)
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <form
          onSubmit={handleSaveRate}
          className="lg:col-span-4 bg-white border border-stone-200 rounded-xl p-5 space-y-4 text-sm"
        >
          <h3 className="text-base font-bold text-stone-900">
            {editing ? `تعديل ${editing.governorateName}` : 'إضافة محافظة / منطقة'}
          </h3>
          <div>
            <label className="block text-xs font-semibold mb-1">اسم المحافظة *</label>
            <input
              type="text"
              required
              value={govName}
              onChange={(e) => setGovName(e.target.value)}
              className="w-full border border-stone-300 rounded-lg px-3 py-2"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold mb-1">الاسم بالإنجليزية</label>
            <input
              type="text"
              dir="ltr"
              value={govNameEn}
              onChange={(e) => setGovNameEn(e.target.value)}
              className="w-full border border-stone-300 rounded-lg px-3 py-2"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold mb-1">تكلفة الشحن (ج.م)</label>
            <input
              type="number"
              min={0}
              required
              value={cost}
              onChange={(e) => setCost(Number(e.target.value))}
              className="w-full border border-stone-300 rounded-lg px-3 py-2 font-mono-num"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold mb-1">مدة التوصيل المتوقعة</label>
            <input
              type="text"
              required
              value={days}
              onChange={(e) => setDays(e.target.value)}
              className="w-full border border-stone-300 rounded-lg px-3 py-2"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold mb-1">
              رسوم المناطق الفرعية (اختياري: سطر لكل منطقة بصيغة المنطقة:السعر)
            </label>
            <textarea
              rows={3}
              value={areasText}
              onChange={(e) => setAreasText(e.target.value)}
              placeholder={'مدينة نصر:50\nالتجمع الخامس:65'}
              className="w-full border border-stone-300 rounded-lg px-3 py-2 text-xs"
            />
          </div>
          <label className="inline-flex items-center gap-2 text-xs font-semibold">
            <input type="checkbox" checked={active} onChange={(e) => setActive(e.target.checked)} />
            <span>الشحن متاح لهذه المحافظة</span>
          </label>
          <div className="flex gap-2">
            <button type="submit" className="flex-1 py-2.5 bg-stone-900 text-white text-xs font-semibold rounded-lg">
              حفظ
            </button>
            {editing && (
              <button
                type="button"
                onClick={() => {
                  setEditing(null);
                  setGovName('');
                }}
                className="px-4 py-2.5 border border-stone-300 text-xs rounded-lg"
              >
                إلغاء
              </button>
            )}
          </div>
        </form>

        <div className="lg:col-span-8 bg-white border border-stone-200 rounded-xl overflow-hidden">
          <table className="w-full text-xs text-right">
            <thead className="bg-stone-50 border-b border-stone-200 text-stone-500">
              <tr>
                <th className="p-3.5">المحافظة</th>
                <th className="p-3.5">التكلفة</th>
                <th className="p-3.5">المدة</th>
                <th className="p-3.5">الحالة</th>
                <th className="p-3.5">تعديل</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-stone-100">
              {rates.map((r) => (
                <tr key={r.id}>
                  <td className="p-3.5 font-semibold text-stone-900">{r.governorateName}</td>
                  <td className="p-3.5 font-mono-num font-bold">{r.cost} ج.م</td>
                  <td className="p-3.5 text-stone-600">{r.estimatedDays}</td>
                  <td className="p-3.5">
                    {r.active ? (
                      <span className="text-emerald-700 font-semibold">نشط</span>
                    ) : (
                      <span className="text-red-700 font-semibold">معطل</span>
                    )}
                  </td>
                  <td className="p-3.5">
                    <button
                      type="button"
                      onClick={() => handleEdit(r)}
                      className="px-3 py-1 border border-stone-300 rounded font-semibold"
                    >
                      تعديل
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
