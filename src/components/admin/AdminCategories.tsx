import React, { useState } from 'react';
import { ArrowDown, ArrowUp, Plus, Trash2 } from 'lucide-react';
import { useStore } from '../../context/StoreContext';
import {
  ActorContext,
  deleteCategoryAdmin,
  getReadableErrorMessage,
  saveCategoryAdmin,
  slugify,
  swapCategoryOrderAdmin,
} from '../../services/storeService';
import { Category } from '../../types/store';

export function AdminCategories({
  categories,
  actor,
  onReload,
}: {
  categories: Category[];
  actor: ActorContext;
  onReload: () => Promise<void>;
}) {
  const { notify } = useStore();
  const [editingId, setEditingId] = useState<string | null>(null);
  const [name, setName] = useState('');
  const [nameEn, setNameEn] = useState('');
  const [slug, setSlug] = useState('');
  const [parentId, setParentId] = useState('');
  const [description, setDescription] = useState('');
  const [imageUrl, setImageUrl] = useState('');
  const [active, setActive] = useState(true);
  const [saving, setSaving] = useState(false);

  const resetForm = () => {
    setEditingId(null);
    setName('');
    setNameEn('');
    setSlug('');
    setParentId('');
    setDescription('');
    setImageUrl('');
    setActive(true);
  };

  const handleEdit = (cat: Category) => {
    setEditingId(cat.id);
    setName(cat.name);
    setNameEn(cat.nameEn || '');
    setSlug(cat.slug);
    setParentId(cat.parentId || '');
    setDescription(cat.description || '');
    setImageUrl(cat.imageUrl || '');
    setActive(cat.active);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    setSaving(true);
    try {
      const existing = categories.find((c) => c.id === editingId);
      await saveCategoryAdmin(
        {
          id: editingId || '',
          name,
          nameEn,
          slug: slug || slugify(name),
          description,
          parentId,
          iconName: 'Tag',
          imageUrl,
          sortOrder: existing ? existing.sortOrder : categories.length + 1,
          active,
        },
        !editingId,
        actor
      );
      notify(editingId ? 'تم تحديث القسم' : 'تمت إضافة القسم بنجاح', 'success');
      resetForm();
      await onReload();
    } catch (err) {
      notify(getReadableErrorMessage(err, 'تعذر حفظ القسم'), 'error');
    } finally {
      setSaving(false);
    }
  };

  const rootCategories = categories.filter((c) => !c.parentId);

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
      <form
        onSubmit={handleSubmit}
        className="lg:col-span-4 bg-white border border-stone-200 rounded-xl p-5 space-y-4 text-sm"
      >
        <h2 className="text-base font-bold text-stone-900">
          {editingId ? 'تعديل القسم' : 'إضافة قسم جديد'}
        </h2>
        <div>
          <label className="block text-xs font-semibold mb-1">اسم القسم *</label>
          <input
            type="text"
            required
            value={name}
            onChange={(e) => {
              setName(e.target.value);
              if (!editingId) setSlug(slugify(e.target.value));
            }}
            className="w-full border border-stone-300 rounded-lg px-3 py-2"
          />
        </div>
        <div>
          <label className="block text-xs font-semibold mb-1">الاسم بالإنجليزية</label>
          <input
            type="text"
            dir="ltr"
            value={nameEn}
            onChange={(e) => setNameEn(e.target.value)}
            className="w-full border border-stone-300 rounded-lg px-3 py-2"
          />
        </div>
        <div>
          <label className="block text-xs font-semibold mb-1">الرابط (Slug)</label>
          <input
            type="text"
            dir="ltr"
            value={slug}
            onChange={(e) => setSlug(e.target.value)}
            className="w-full border border-stone-300 rounded-lg px-3 py-2 font-mono-num"
          />
        </div>
        <div>
          <label className="block text-xs font-semibold mb-1">القسم الأب (اختياري)</label>
          <select
            value={parentId}
            onChange={(e) => setParentId(e.target.value)}
            className="w-full border border-stone-300 rounded-lg px-3 py-2 bg-white"
          >
            <option value="">قسم رئيسي</option>
            {rootCategories
              .filter((c) => c.id !== editingId)
              .map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
          </select>
        </div>
        <div>
          <label className="block text-xs font-semibold mb-1">الوصف</label>
          <input
            type="text"
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            className="w-full border border-stone-300 rounded-lg px-3 py-2"
          />
        </div>
        <div>
          <label className="block text-xs font-semibold mb-1">رابط صورة القسم</label>
          <input
            type="text"
            dir="ltr"
            value={imageUrl}
            onChange={(e) => setImageUrl(e.target.value)}
            className="w-full border border-stone-300 rounded-lg px-3 py-2"
          />
        </div>
        <label className="inline-flex items-center gap-2 text-xs font-semibold">
          <input type="checkbox" checked={active} onChange={(e) => setActive(e.target.checked)} />
          <span>القسم نشط ويظهر في المتجر</span>
        </label>

        <div className="flex gap-2 pt-2">
          <button
            type="submit"
            disabled={saving}
            className="flex-1 py-2.5 bg-stone-900 text-white text-xs font-semibold rounded-lg inline-flex items-center justify-center gap-1.5"
          >
            <Plus className="w-4 h-4" />
            <span>{saving ? 'جاري الحفظ...' : editingId ? 'حفظ التعديل' : 'إضافة القسم'}</span>
          </button>
          {editingId && (
            <button
              type="button"
              onClick={resetForm}
              className="px-4 py-2.5 border border-stone-300 text-xs font-semibold rounded-lg"
            >
              إلغاء
            </button>
          )}
        </div>
      </form>

      <div className="lg:col-span-8 bg-white border border-stone-200 rounded-xl overflow-hidden">
        <div className="p-4 border-b border-stone-200 flex items-center justify-between">
          <h2 className="text-base font-bold text-stone-900">الأقسام الحالية ({categories.length})</h2>
        </div>
        <div className="divide-y divide-stone-100">
          {categories.map((cat, idx) => {
            const parent = categories.find((p) => p.id === cat.parentId);
            return (
              <div key={cat.id} className="p-4 flex flex-wrap items-center justify-between gap-4 text-sm">
                <div>
                  <p className="font-bold text-stone-900">
                    {cat.name}{' '}
                    {!cat.active && <span className="text-xs text-red-600">(معطل)</span>}
                  </p>
                  <p className="text-xs text-stone-500">
                    /{cat.slug} {parent ? `· فرعي من: ${parent.name}` : '· قسم رئيسي'}
                  </p>
                </div>

                <div className="flex items-center gap-2 text-xs">
                  <button
                    type="button"
                    disabled={idx === 0}
                    onClick={async () => {
                      try {
                        await swapCategoryOrderAdmin(cat, categories[idx - 1], actor);
                        await onReload();
                      } catch (err) {
                        notify(getReadableErrorMessage(err, 'تعذر تغيير ترتيب القسم'), 'error');
                      }
                    }}
                    className="p-1.5 border border-stone-200 rounded disabled:opacity-30"
                    aria-label="تحريك لأعلى"
                  >
                    <ArrowUp className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    disabled={idx === categories.length - 1}
                    onClick={async () => {
                      try {
                        await swapCategoryOrderAdmin(cat, categories[idx + 1], actor);
                        await onReload();
                      } catch (err) {
                        notify(getReadableErrorMessage(err, 'تعذر تغيير ترتيب القسم'), 'error');
                      }
                    }}
                    className="p-1.5 border border-stone-200 rounded disabled:opacity-30"
                    aria-label="تحريك لأسفل"
                  >
                    <ArrowDown className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => handleEdit(cat)}
                    className="px-3 py-1.5 border border-stone-300 rounded font-semibold"
                  >
                    تعديل
                  </button>
                  <button
                    type="button"
                    onClick={async () => {
                      try {
                        await deleteCategoryAdmin(cat.id, cat.name, actor);
                        notify('تم حذف القسم', 'info');
                        await onReload();
                      } catch (err) {
                        notify(getReadableErrorMessage(err, 'تعذر حذف القسم'), 'error');
                      }
                    }}
                    className="p-1.5 text-red-600 hover:text-red-800"
                    aria-label="حذف"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
