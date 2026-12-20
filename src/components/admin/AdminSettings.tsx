import React, { useEffect, useState } from 'react';
import { Trash2 } from 'lucide-react';
import { useStore } from '../../context/StoreContext';
import {
  ActorContext,
  deleteBannerAdmin,
  getReadableErrorMessage,
  saveBannerAdmin,
  saveStoreSettingsAdmin,
} from '../../services/storeService';
import { Banner, PaymentGatewayId, StoreSettings } from '../../types/store';

export function AdminSettings({
  banners,
  actor,
  onReload,
}: {
  banners: Banner[];
  actor: ActorContext;
  onReload: () => Promise<void>;
}) {
  const { settings, notify } = useStore();
  const [form, setForm] = useState<StoreSettings>(settings);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    setForm(settings);
  }, [settings]);

  const [bTitle, setBTitle] = useState('');
  const [bSubtitle, setBSubtitle] = useState('');
  const [bCta, setBCta] = useState('تسوق الآن');
  const [bLink, setBLink] = useState('/category/all');
  const [bImage, setBImage] = useState('');
  const [bPlacement, setBPlacement] = useState<'hero' | 'promo' | 'mid'>('hero');

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      await saveStoreSettingsAdmin(form, actor);
      notify('تم حفظ إعدادات المتجر بنجاح', 'success');
      await onReload();
    } catch (err) {
      notify(getReadableErrorMessage(err, 'تعذر حفظ الإعدادات'), 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleAddBanner = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!bTitle.trim()) return;
    try {
      await saveBannerAdmin(
        {
          id: '',
          title: bTitle,
          subtitle: bSubtitle,
          ctaText: bCta,
          ctaLink: bLink,
          imageUrl: bImage,
          placement: bPlacement,
          sortOrder: banners.length + 1,
          active: true,
        },
        true,
        actor
      );
      notify('تمت إضافة البانر الإعلاني', 'success');
      setBTitle('');
      setBSubtitle('');
      setBImage('');
      await onReload();
    } catch (err) {
      notify(getReadableErrorMessage(err, 'تعذر إضافة البانر الإعلاني'), 'error');
    }
  };

  return (
    <div className="space-y-8">
      <form onSubmit={handleSaveSettings} className="bg-white border border-stone-200 rounded-xl p-6 space-y-6 text-sm">
        <h2 className="text-base font-bold text-stone-900 border-b border-stone-100 pb-3">
          إعدادات المتجر العامة والدفع والضرائب
        </h2>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          <div>
            <label className="block text-xs font-semibold mb-1">اسم المتجر</label>
            <input
              type="text"
              required
              value={form.storeName}
              onChange={(e) => setForm({ ...form, storeName: e.target.value })}
              className="w-full border border-stone-300 rounded-lg px-3 py-2"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold mb-1">الوصف المختصر (Tagline)</label>
            <input
              type="text"
              value={form.tagline}
              onChange={(e) => setForm({ ...form, tagline: e.target.value })}
              className="w-full border border-stone-300 rounded-lg px-3 py-2"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold mb-1">رابط الشعار (اختياري)</label>
            <input
              type="text"
              dir="ltr"
              value={form.logoUrl}
              onChange={(e) => setForm({ ...form, logoUrl: e.target.value })}
              className="w-full border border-stone-300 rounded-lg px-3 py-2"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold mb-1">هاتف المتجر</label>
            <input
              type="text"
              dir="ltr"
              value={form.phone}
              onChange={(e) => setForm({ ...form, phone: e.target.value })}
              className="w-full border border-stone-300 rounded-lg px-3 py-2 font-mono-num"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold mb-1">البريد الإلكتروني</label>
            <input
              type="email"
              dir="ltr"
              value={form.email}
              onChange={(e) => setForm({ ...form, email: e.target.value })}
              className="w-full border border-stone-300 rounded-lg px-3 py-2"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold mb-1">العنوان</label>
            <input
              type="text"
              value={form.address}
              onChange={(e) => setForm({ ...form, address: e.target.value })}
              className="w-full border border-stone-300 rounded-lg px-3 py-2"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold mb-1">رابط فيسبوك</label>
            <input
              type="url"
              dir="ltr"
              value={form.facebookUrl}
              onChange={(e) => setForm({ ...form, facebookUrl: e.target.value })}
              className="w-full border border-stone-300 rounded-lg px-3 py-2"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold mb-1">رابط إنستغرام</label>
            <input
              type="url"
              dir="ltr"
              value={form.instagramUrl}
              onChange={(e) => setForm({ ...form, instagramUrl: e.target.value })}
              className="w-full border border-stone-300 rounded-lg px-3 py-2"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold mb-1">نسبة الضريبة (%)</label>
            <input
              type="number"
              min={0}
              max={50}
              value={form.taxRate}
              onChange={(e) => setForm({ ...form, taxRate: Number(e.target.value) })}
              className="w-full border border-stone-300 rounded-lg px-3 py-2 font-mono-num"
            />
          </div>
        </div>

        <div className="border-t border-stone-100 pt-4 grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div className="space-y-2">
            <label className="inline-flex items-center gap-2 text-xs font-semibold">
              <input
                type="checkbox"
                checked={form.codEnabled}
                onChange={(e) => setForm({ ...form, codEnabled: e.target.checked })}
              />
              <span>تفعيل الدفع عند الاستلام (COD)</span>
            </label>
            <div>
              <label className="block text-xs text-stone-500 mb-1">رسوم التحصيل (ج.م)</label>
              <input
                type="number"
                min={0}
                value={form.codFee}
                onChange={(e) => setForm({ ...form, codFee: Number(e.target.value) })}
                className="w-full border border-stone-300 rounded-lg px-3 py-2 font-mono-num"
              />
            </div>
          </div>

          <div className="space-y-2">
            <label className="inline-flex items-center gap-2 text-xs font-semibold">
              <input
                type="checkbox"
                checked={form.onlinePaymentEnabled}
                onChange={(e) => setForm({ ...form, onlinePaymentEnabled: e.target.checked })}
              />
              <span>إتاحة الدفع الإلكتروني (يتطلب مفاتيح الخادم)</span>
            </label>
            <div>
              <label className="block text-xs text-stone-500 mb-1">بوابة الدفع النشطة</label>
              <select
                value={form.activePaymentGateway}
                onChange={(e) =>
                  setForm({ ...form, activePaymentGateway: e.target.value as PaymentGatewayId })
                }
                className="w-full border border-stone-300 rounded-lg px-3 py-2 bg-white"
              >
                <option value="none">بدون بوابة</option>
                <option value="paymob">Paymob Egypt</option>
                <option value="kashier">Kashier</option>
                <option value="fawry">Fawry Pay</option>
                <option value="geidea">Geidea Egypt</option>
              </select>
            </div>
          </div>

          <div className="space-y-2 text-xs font-semibold pt-1">
            <label className="flex items-center gap-2">
              <input
                type="checkbox"
                checked={form.notifyOnNewOrder}
                onChange={(e) => setForm({ ...form, notifyOnNewOrder: e.target.checked })}
              />
              <span>إشعار عند وصول طلب جديد</span>
            </label>
            <label className="flex items-center gap-2">
              <input
                type="checkbox"
                checked={form.notifyOnLowStock}
                onChange={(e) => setForm({ ...form, notifyOnLowStock: e.target.checked })}
              />
              <span>إشعار عند انخفاض/نفاد المخزون</span>
            </label>
          </div>
        </div>

        <button
          type="submit"
          disabled={saving}
          className="px-6 py-2.5 bg-stone-900 text-white text-xs font-semibold rounded-lg hover:bg-stone-800"
        >
          {saving ? 'جاري الحفظ...' : 'حفظ إعدادات المتجر'}
        </button>
      </form>

      {/* Banners Manager */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <form onSubmit={handleAddBanner} className="lg:col-span-4 bg-white border border-stone-200 rounded-xl p-5 space-y-3 text-sm">
          <h3 className="text-base font-bold text-stone-900">إضافة بانر إعلاني</h3>
          <input
            required
            placeholder="عنوان البانر"
            value={bTitle}
            onChange={(e) => setBTitle(e.target.value)}
            className="w-full border border-stone-300 rounded-lg px-3 py-2"
          />
          <input
            placeholder="النص الفرعي"
            value={bSubtitle}
            onChange={(e) => setBSubtitle(e.target.value)}
            className="w-full border border-stone-300 rounded-lg px-3 py-2"
          />
          <input
            placeholder="نص الزر"
            value={bCta}
            onChange={(e) => setBCta(e.target.value)}
            className="w-full border border-stone-300 rounded-lg px-3 py-2"
          />
          <input
            dir="ltr"
            placeholder="الرابط (/category/all)"
            value={bLink}
            onChange={(e) => setBLink(e.target.value)}
            className="w-full border border-stone-300 rounded-lg px-3 py-2"
          />
          <input
            dir="ltr"
            placeholder="رابط الصورة"
            value={bImage}
            onChange={(e) => setBImage(e.target.value)}
            className="w-full border border-stone-300 rounded-lg px-3 py-2"
          />
          <select
            value={bPlacement}
            onChange={(e) => setBPlacement(e.target.value as 'hero' | 'promo' | 'mid')}
            className="w-full border border-stone-300 rounded-lg px-3 py-2 bg-white"
          >
            <option value="hero">البانر الرئيسي (Hero)</option>
            <option value="promo">الشريط الترويجي العلوي</option>
            <option value="mid">بانر وسطي</option>
          </select>
          <button type="submit" className="w-full py-2.5 bg-stone-900 text-white text-xs font-semibold rounded-lg">
            إضافة البانر
          </button>
        </form>

        <div className="lg:col-span-8 bg-white border border-stone-200 rounded-xl p-5 space-y-3">
          <h3 className="text-base font-bold text-stone-900">البانرات الإعلانية ({banners.length})</h3>
          <div className="divide-y divide-stone-100 text-xs">
            {banners.map((b) => (
              <div key={b.id} className="py-3 flex items-center justify-between gap-4">
                <div>
                  <p className="font-bold text-stone-900">{b.title}</p>
                  <p className="text-stone-500">
                    الموضع: {b.placement} · {b.active ? 'نشط' : 'معطل'}
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={async () => {
                      try {
                        await saveBannerAdmin({ ...b, active: !b.active }, false, actor);
                        await onReload();
                      } catch (err) {
                        notify(getReadableErrorMessage(err, 'تعذر تحديث حالة البانر'), 'error');
                      }
                    }}
                    className="px-3 py-1 border border-stone-300 rounded font-semibold"
                  >
                    {b.active ? 'تعطيل' : 'تفعيل'}
                  </button>
                  <button
                    type="button"
                    onClick={async () => {
                      try {
                        await deleteBannerAdmin(b.id, actor);
                        notify('تم حذف البانر', 'info');
                        await onReload();
                      } catch (err) {
                        notify(getReadableErrorMessage(err, 'تعذر حذف البانر'), 'error');
                      }
                    }}
                    className="p-1 text-red-600"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
