import React, { useState } from 'react';
import { Check, Eye, Plus, Trash2, Upload, X } from 'lucide-react';
import { useStore } from '../../context/StoreContext';
import {
  ActorContext,
  approveAndPublishProduct,
  approveOrDeleteReviewAdmin,
  approveProductRevision,
  createProductWithWorkflow,
  deleteProductAdmin,
  fetchAllVariantsForProductAdmin,
  getReadableErrorMessage,
  ProductFormPayload,
  rejectProductReview,
  rejectProductRevision,
  setProductLifecycleStatus,
  slugify,
  submitPublishedProductRevision,
  updateNonPublishedProduct,
  uploadProductImageFile,
  VariantDraftInput,
} from '../../services/storeService';
import {
  PRODUCT_STATUS_LABELS,
  Product,
  ProductRevision,
  ProductStatus,
} from '../../types/store';
import { AdminDataBundle } from './AdminLayout';

const EMPTY_FORM: ProductFormPayload = {
  name: '',
  nameEn: '',
  slug: '',
  shortDescription: '',
  description: '',
  images: [],
  videoUrl: '',
  originalPrice: 0,
  salePrice: 0,
  categoryId: '',
  subCategoryId: '',
  stock: 10,
  sku: '',
  hasVariants: false,
  colors: [],
  sizes: [],
  specs: [],
  relatedProductIds: [],
  featured: false,
  bestSeller: false,
  isNew: true,
};

export function AdminProducts({
  data,
  actor,
  onReload,
}: {
  data: AdminDataBundle;
  actor: ActorContext;
  onReload: () => Promise<void>;
}) {
  const { hasPermission, isOwnerAdmin, notify } = useStore();
  const canApprove = hasPermission('products.approve');
  const canCreate = hasPermission('products.create');
  const canEdit = hasPermission('products.edit');
  const canDelete = isOwnerAdmin || hasPermission('products.delete');

  const [subTab, setSubTab] = useState<'list' | 'queue' | 'history' | 'reviews'>('list');
  const [statusFilter, setStatusFilter] = useState<'all' | ProductStatus>('all');
  const [search, setSearch] = useState('');

  // Modal state for Create / Edit
  const [editingProduct, setEditingProduct] = useState<Product | null>(null);
  const [formOpen, setFormOpen] = useState(false);
  const [form, setForm] = useState<ProductFormPayload>(EMPTY_FORM);
  const [variants, setVariants] = useState<VariantDraftInput[]>([]);
  const [newImageUrl, setNewImageUrl] = useState('');
  const [changeSummary, setChangeSummary] = useState('');
  const [saving, setSaving] = useState(false);
  const [uploadingImg, setUploadingImg] = useState(false);

  // Preview / Reject Modal
  const [previewProduct, setPreviewProduct] = useState<Product | null>(null);
  const [rejectTarget, setRejectTarget] = useState<{ type: 'product' | 'revision'; item: Product | ProductRevision } | null>(null);
  const [rejectReason, setRejectReason] = useState('');

  const pendingProducts = data.products.filter((p) => p.status === 'pending_review');
  const pendingRevisions = data.revisions.filter((r) => r.status === 'pending_review');

  const filteredProducts = data.products.filter((p) => {
    if (statusFilter !== 'all' && p.status !== statusFilter) return false;
    if (search.trim()) {
      const q = search.toLowerCase();
      return p.name.toLowerCase().includes(q) || p.sku.toLowerCase().includes(q);
    }
    return true;
  });

  const openNewProductForm = () => {
    setEditingProduct(null);
    setForm({
      ...EMPTY_FORM,
      categoryId: data.categories.find((c) => !c.parentId)?.id || '',
    });
    setVariants([]);
    setChangeSummary('');
    setFormOpen(true);
  };

  const openEditProductForm = async (prod: Product) => {
    setEditingProduct(prod);
    setForm({
      name: prod.name,
      nameEn: prod.nameEn || '',
      slug: prod.slug,
      shortDescription: prod.shortDescription,
      description: prod.description,
      images: prod.images || [],
      videoUrl: prod.videoUrl || '',
      originalPrice: prod.originalPrice,
      salePrice: prod.salePrice,
      categoryId: prod.categoryId,
      subCategoryId: prod.subCategoryId || '',
      stock: prod.stock,
      sku: prod.sku,
      hasVariants: prod.hasVariants,
      colors: prod.colors || [],
      sizes: prod.sizes || [],
      specs: prod.specs || [],
      relatedProductIds: prod.relatedProductIds || [],
      featured: prod.featured,
      bestSeller: prod.bestSeller,
      isNew: prod.isNew,
    });
    setChangeSummary('');
    const vars = await fetchAllVariantsForProductAdmin(prod.id).catch(() => []);
    setVariants(
      vars.map((v) => ({
        id: v.id,
        sku: v.sku,
        color: v.color,
        size: v.size,
        originalPrice: v.originalPrice,
        salePrice: v.salePrice,
        stock: v.stock,
        active: v.active,
      }))
    );
    setFormOpen(true);
  };

  const handleImageFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadingImg(true);
    try {
      const url = await uploadProductImageFile(file);
      setForm((f) => ({ ...f, images: [...f.images, url] }));
      notify('تم رفع الصورة بنجاح', 'success');
    } catch {
      notify('تعذر الرفع إلى Storage؛ يمكنك لصق رابط الصورة مباشرة.', 'error');
    } finally {
      setUploadingImg(false);
    }
  };

  const handleSaveProduct = async (submitForReview: boolean) => {
    if (!form.name.trim() || !form.categoryId || form.salePrice <= 0 || !form.sku.trim()) {
      notify('يرجى إدخال اسم المنتج، القسم، SKU، وسعر البيع.', 'error');
      return;
    }
    setSaving(true);
    try {
      if (!editingProduct) {
        await createProductWithWorkflow(form, variants, submitForReview, actor);
        notify(submitForReview ? 'تم حفظ المنتج وإرساله للمراجعة' : 'تم حفظ المنتج كمسودة', 'success');
      } else if (editingProduct.status === 'published') {
        // CRITICAL: Never replace live published product directly! Stage revision for approval.
        await submitPublishedProductRevision(editingProduct, form, changeSummary, actor);
        notify(
          'تم إرسال التعديلات للمراجعة وحفظها كنسخة معلقة دون تغيير المنتج المنشور حالياً.',
          'success'
        );
      } else {
        await updateNonPublishedProduct(editingProduct, form, variants, submitForReview, actor);
        notify(submitForReview ? 'تم إرسال المنتج للمراجعة' : 'تم تحديث المسودة', 'success');
      }
      setFormOpen(false);
      await onReload();
    } catch (err) {
      notify(getReadableErrorMessage(err, 'تعذر حفظ المنتج'), 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleRejectConfirm = async () => {
    if (!rejectTarget || !rejectReason.trim()) {
      notify('يرجى كتابة سبب الرفض', 'error');
      return;
    }
    try {
      if (rejectTarget.type === 'product') {
        await rejectProductReview(rejectTarget.item as Product, rejectReason, actor);
        notify('تم رفض المنتج وتسجيل السبب', 'info');
      } else {
        await rejectProductRevision(rejectTarget.item as ProductRevision, rejectReason, actor);
        notify('تم رفض التعديل مع إبقاء النسخة المنشورة كما هي', 'info');
      }
      setRejectTarget(null);
      setRejectReason('');
      await onReload();
    } catch (err) {
      notify(getReadableErrorMessage(err, 'خطأ أثناء الرفض'), 'error');
    }
  };

  const rootCats = data.categories.filter((c) => !c.parentId);
  const subCats = data.categories.filter((c) => c.parentId === form.categoryId);

  return (
    <div className="space-y-6">
      {/* Header + Sub-tabs */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="inline-flex bg-white border border-stone-200 p-1 rounded-xl gap-1">
          <button
            type="button"
            onClick={() => setSubTab('list')}
            className={`px-4 py-2 text-xs font-semibold rounded-lg ${
              subTab === 'list' ? 'bg-stone-900 text-white' : 'text-stone-600 hover:text-stone-900'
            }`}
          >
            المنتجات ({data.products.length})
          </button>
          <button
            type="button"
            onClick={() => setSubTab('queue')}
            className={`px-4 py-2 text-xs font-semibold rounded-lg ${
              subTab === 'queue' ? 'bg-stone-900 text-white' : 'text-stone-600 hover:text-stone-900'
            }`}
          >
            طابور المراجعة ({pendingProducts.length + pendingRevisions.length})
          </button>
          <button
            type="button"
            onClick={() => setSubTab('history')}
            className={`px-4 py-2 text-xs font-semibold rounded-lg ${
              subTab === 'history' ? 'bg-stone-900 text-white' : 'text-stone-600 hover:text-stone-900'
            }`}
          >
            سجل المراجعات ({data.revisions.length})
          </button>
          <button
            type="button"
            onClick={() => setSubTab('reviews')}
            className={`px-4 py-2 text-xs font-semibold rounded-lg ${
              subTab === 'reviews' ? 'bg-stone-900 text-white' : 'text-stone-600 hover:text-stone-900'
            }`}
          >
            تقييمات العملاء ({data.reviews.filter((r) => !r.approved).length})
          </button>
        </div>

        {canCreate && (
          <button
            type="button"
            onClick={openNewProductForm}
            className="inline-flex items-center gap-2 px-4 py-2.5 bg-stone-900 text-white text-xs font-semibold rounded-lg hover:bg-stone-800"
          >
            <Plus className="w-4 h-4" />
            <span>إضافة منتج جديد</span>
          </button>
        )}
      </div>

      {/* 1. All Products List */}
      {subTab === 'list' && (
        <div className="bg-white border border-stone-200 rounded-xl overflow-hidden">
          <div className="p-4 border-b border-stone-200 flex flex-wrap items-center justify-between gap-3">
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="بحث بالاسم أو SKU..."
              className="border border-stone-300 rounded-lg px-3 py-2 text-sm w-64"
            />
            <div className="flex flex-wrap gap-1.5">
              {(['all', 'published', 'pending_review', 'draft', 'rejected', 'archived'] as const).map(
                (st) => (
                  <button
                    key={st}
                    type="button"
                    onClick={() => setStatusFilter(st)}
                    className={`px-3 py-1.5 rounded-lg text-xs font-semibold ${
                      statusFilter === st
                        ? 'bg-stone-900 text-white'
                        : 'bg-stone-100 text-stone-700 hover:bg-stone-200'
                    }`}
                  >
                    {st === 'all' ? 'الكل' : PRODUCT_STATUS_LABELS[st]}
                  </button>
                )
              )}
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-sm text-right">
              <thead className="bg-stone-50 border-b border-stone-200 text-xs text-stone-500">
                <tr>
                  <th className="p-3.5 font-semibold">المنتج</th>
                  <th className="p-3.5 font-semibold">القسم</th>
                  <th className="p-3.5 font-semibold">السعر</th>
                  <th className="p-3.5 font-semibold">المخزون</th>
                  <th className="p-3.5 font-semibold">الحالة</th>
                  <th className="p-3.5 font-semibold">إجراءات</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-stone-100">
                {filteredProducts.map((p) => {
                  const cat = data.categories.find((c) => c.id === p.categoryId);
                  return (
                    <tr key={p.id} className="hover:bg-stone-50/60">
                      <td className="p-3.5">
                        <div className="flex items-center gap-3">
                          <div className="w-10 h-10 rounded-lg bg-stone-100 overflow-hidden shrink-0">
                            {p.images?.[0] && (
                              <img src={p.images[0]} alt="" className="w-full h-full object-cover" />
                            )}
                          </div>
                          <div>
                            <p className="font-semibold text-stone-900">{p.name}</p>
                            <p className="text-xs text-stone-400 font-mono-num">{p.sku}</p>
                          </div>
                        </div>
                      </td>
                      <td className="p-3.5 text-stone-600">{cat?.name || '—'}</td>
                      <td className="p-3.5 font-mono-num font-bold text-stone-900">
                        {p.salePrice.toLocaleString('en-US')} ج.م
                      </td>
                      <td className="p-3.5 font-mono-num">{p.stock}</td>
                      <td className="p-3.5">
                        <span
                          className={`text-xs font-semibold ${
                            p.status === 'published'
                              ? 'text-emerald-700'
                              : p.status === 'rejected'
                                ? 'text-red-700'
                                : p.status === 'pending_review'
                                  ? 'text-amber-700'
                                  : 'text-stone-500'
                          }`}
                        >
                          {PRODUCT_STATUS_LABELS[p.status]}
                        </span>
                        {p.status === 'rejected' && p.rejectionReason && (
                          <p className="text-[11px] text-red-600 mt-0.5 max-w-[180px] truncate">
                            {p.rejectionReason}
                          </p>
                        )}
                      </td>
                      <td className="p-3.5">
                        <div className="flex flex-wrap items-center gap-2 text-xs">
                          <button
                            type="button"
                            onClick={() => setPreviewProduct(p)}
                            className="px-2.5 py-1 border border-stone-300 rounded hover:bg-stone-50"
                          >
                            معاينة
                          </button>
                          {(canEdit || canApprove) && (
                            <button
                              type="button"
                              onClick={() => openEditProductForm(p)}
                              className="px-2.5 py-1 border border-stone-300 rounded hover:bg-stone-50"
                            >
                              {p.status === 'published' ? 'تعديل (بمراجعة)' : 'تعديل'}
                            </button>
                          )}
                          {canApprove && p.status === 'published' && (
                            <button
                              type="button"
                              onClick={async () => {
                                try {
                                  await setProductLifecycleStatus(p, 'archived', actor);
                                  notify('تم إيقاف/أرشفة المنتج', 'info');
                                  await onReload();
                                } catch (err) {
                                  notify(getReadableErrorMessage(err, 'تعذر أرشفة المنتج'), 'error');
                                }
                              }}
                              className="px-2.5 py-1 border border-stone-300 text-stone-700 rounded hover:bg-stone-50"
                            >
                              أرشفة
                            </button>
                          )}
                          {canApprove && p.status === 'archived' && (
                            <button
                              type="button"
                              onClick={async () => {
                                try {
                                  await setProductLifecycleStatus(p, 'published', actor);
                                  notify('تمت إعادة نشر المنتج', 'success');
                                  await onReload();
                                } catch (err) {
                                  notify(getReadableErrorMessage(err, 'تعذر إعادة نشر المنتج'), 'error');
                                }
                              }}
                              className="px-2.5 py-1 bg-stone-900 text-white rounded"
                            >
                              إعادة نشر
                            </button>
                          )}
                          {canDelete && (
                            <button
                              type="button"
                              onClick={async () => {
                                try {
                                  await deleteProductAdmin(p, actor);
                                  notify('تم حذف المنتج', 'info');
                                  await onReload();
                                } catch (err) {
                                  notify(getReadableErrorMessage(err, 'تعذر حذف المنتج'), 'error');
                                }
                              }}
                              className="p-1 text-red-600 hover:text-red-800"
                              aria-label="حذف"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* 2. Approval Queue (New Pending Products + Pending Revisions on Published Products) */}
      {subTab === 'queue' && (
        <div className="space-y-6">
          <div className="bg-white border border-stone-200 rounded-xl p-6 space-y-4">
            <h2 className="text-base font-bold text-stone-900">
              منتجات جديدة بانتظار الموافقة ({pendingProducts.length})
            </h2>
            {pendingProducts.length === 0 ? (
              <p className="text-xs text-stone-500">لا توجد منتجات جديدة في طابور المراجعة.</p>
            ) : (
              <div className="divide-y divide-stone-100">
                {pendingProducts.map((p) => (
                  <div key={p.id} className="py-4 flex flex-wrap items-center justify-between gap-4">
                    <div className="flex items-center gap-3">
                      <div className="w-14 h-14 rounded-lg bg-stone-100 overflow-hidden shrink-0">
                        {p.images?.[0] && (
                          <img src={p.images[0]} alt="" className="w-full h-full object-cover" />
                        )}
                      </div>
                      <div>
                        <p className="font-bold text-stone-900 text-sm">{p.name}</p>
                        <p className="text-xs text-stone-500 font-mono-num">
                          السعر: {p.salePrice} ج.م · المخزون: {p.stock} · SKU: {p.sku}
                        </p>
                      </div>
                    </div>

                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => setPreviewProduct(p)}
                        className="inline-flex items-center gap-1.5 px-3 py-2 border border-stone-300 rounded-lg text-xs font-semibold"
                      >
                        <Eye className="w-3.5 h-3.5" />
                        <span>معاينة كاملة</span>
                      </button>
                      {canApprove && (
                        <>
                          <button
                            type="button"
                            onClick={async () => {
                              try {
                                await approveAndPublishProduct(p, actor);
                                notify(`تمت الموافقة ونشر "${p.name}"`, 'success');
                                await onReload();
                              } catch (err) {
                                notify(getReadableErrorMessage(err, 'تعذر نشر المنتج'), 'error');
                              }
                            }}
                            className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-emerald-700 text-white rounded-lg text-xs font-semibold hover:bg-emerald-800"
                          >
                            <Check className="w-3.5 h-3.5" />
                            <span>موافقة ونشر</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setRejectTarget({ type: 'product', item: p });
                              setRejectReason('');
                            }}
                            className="px-3.5 py-2 bg-red-50 text-red-700 border border-red-200 rounded-lg text-xs font-semibold hover:bg-red-100"
                          >
                            رفض / إعادة للتعديل
                          </button>
                        </>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Pending Revisions of Published Products */}
          <div className="bg-white border border-stone-200 rounded-xl p-6 space-y-4">
            <h2 className="text-base font-bold text-stone-900">
              تعديلات معلقة على منتجات منشورة ({pendingRevisions.length})
            </h2>
            <p className="text-xs text-stone-500">
              النسخة المنشورة الحالية تظل ظاهرة للزوار كما هي حتى تتم الموافقة على التعديل المقترح أدناه.
            </p>
            {pendingRevisions.length === 0 ? (
              <p className="text-xs text-stone-500">لا توجد تعديلات معلقة.</p>
            ) : (
              <div className="space-y-4">
                {pendingRevisions.map((rev) => {
                  const liveProd = data.products.find((p) => p.id === rev.productId);
                  return (
                    <div key={rev.id} className="border border-stone-200 rounded-xl p-4 space-y-3">
                      <div className="flex flex-wrap items-center justify-between gap-3">
                        <div>
                          <p className="font-bold text-stone-900 text-sm">{rev.productName}</p>
                          <p className="text-xs text-stone-500">
                            المرسل: {rev.submittedByName} · التغييرات: {rev.changedFields.join('، ')}
                          </p>
                          <p className="text-xs text-stone-700 mt-1">{rev.changeSummary}</p>
                        </div>
                        {canApprove && (
                          <div className="flex items-center gap-2">
                            <button
                              type="button"
                              onClick={async () => {
                                try {
                                  await approveProductRevision(rev, actor);
                                  notify('تم اعتماد التعديل وتحديث المنتج المنشور', 'success');
                                  await onReload();
                                } catch (err) {
                                  notify(getReadableErrorMessage(err, 'تعذر اعتماد التعديل'), 'error');
                                }
                              }}
                              className="px-3.5 py-2 bg-emerald-700 text-white text-xs font-semibold rounded-lg"
                            >
                              موافقة وتطبيق التعديل
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setRejectTarget({ type: 'revision', item: rev });
                                setRejectReason('');
                              }}
                              className="px-3.5 py-2 bg-red-50 text-red-700 border border-red-200 text-xs font-semibold rounded-lg"
                            >
                              رفض التعديل
                            </button>
                          </div>
                        )}
                      </div>

                      {liveProd && (
                        <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs bg-stone-50 p-3 rounded-lg">
                          <div>
                            <p className="font-bold text-stone-600 mb-1">النسخة المنشورة الحالية:</p>
                            <p>الاسم: {liveProd.name}</p>
                            <p className="font-mono-num">السعر: {liveProd.salePrice} ج.م · المخزون: {liveProd.stock}</p>
                          </div>
                          <div>
                            <p className="font-bold text-amber-800 mb-1">التعديل المقترح:</p>
                            <p>الاسم: {rev.proposedData.name}</p>
                            <p className="font-mono-num">
                              السعر: {rev.proposedData.salePrice} ج.م · المخزون: {rev.proposedData.stock}
                            </p>
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}

      {/* 3. Review History Log */}
      {subTab === 'history' && (
        <div className="bg-white border border-stone-200 rounded-xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-sm text-right">
              <thead className="bg-stone-50 border-b border-stone-200 text-xs text-stone-500">
                <tr>
                  <th className="p-3.5">المنتج</th>
                  <th className="p-3.5">مرسل التعديل</th>
                  <th className="p-3.5">التغييرات</th>
                  <th className="p-3.5">القرار</th>
                  <th className="p-3.5">المراجع</th>
                  <th className="p-3.5">السبب / الملاحظة</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-stone-100 text-xs">
                {data.revisions.map((r) => (
                  <tr key={r.id}>
                    <td className="p-3.5 font-semibold text-stone-900">{r.productName}</td>
                    <td className="p-3.5">{r.submittedByName}</td>
                    <td className="p-3.5">{r.changedFields.join('، ')}</td>
                    <td className="p-3.5 font-semibold">
                      {r.status === 'approved' ? (
                        <span className="text-emerald-700">معتمد</span>
                      ) : r.status === 'rejected' ? (
                        <span className="text-red-700">مرفوض</span>
                      ) : (
                        <span className="text-amber-700">قيد المراجعة</span>
                      )}
                    </td>
                    <td className="p-3.5">{r.reviewedByName || '—'}</td>
                    <td className="p-3.5 text-stone-600">{r.rejectionReason || r.changeSummary}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* 4. Customer Reviews Moderation */}
      {subTab === 'reviews' && (
        <div className="bg-white border border-stone-200 rounded-xl p-6 space-y-4">
          <h2 className="text-base font-bold text-stone-900">مراجعة تقييمات العملاء</h2>
          {data.reviews.length === 0 ? (
            <p className="text-xs text-stone-500">لا توجد تقييمات.</p>
          ) : (
            <div className="divide-y divide-stone-100">
              {data.reviews.map((rev) => (
                <div key={rev.id} className="py-3 flex flex-wrap items-center justify-between gap-4 text-sm">
                  <div>
                    <p className="font-bold text-stone-900">
                      {rev.customerName} · <span className="font-mono-num">{rev.rating}/5</span> ·{' '}
                      <span className={rev.approved ? 'text-emerald-700 text-xs' : 'text-amber-700 text-xs'}>
                        {rev.approved ? 'منشور' : 'بانتظار الموافقة'}
                      </span>
                    </p>
                    <p className="text-xs text-stone-600 mt-1">{rev.comment}</p>
                  </div>
                  <div className="flex items-center gap-2 text-xs">
                    {!rev.approved && (
                      <button
                        type="button"
                        onClick={async () => {
                          try {
                            await approveOrDeleteReviewAdmin(rev.id, 'approve', actor);
                            notify('تم نشر التقييم بنجاح', 'success');
                            await onReload();
                          } catch (err) {
                            notify(getReadableErrorMessage(err, 'تعذر نشر التقييم'), 'error');
                          }
                        }}
                        className="px-3 py-1.5 bg-emerald-700 text-white rounded-lg font-semibold"
                      >
                        نشر
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={async () => {
                        try {
                          await approveOrDeleteReviewAdmin(rev.id, 'delete', actor);
                          notify('تم حذف التقييم', 'info');
                          await onReload();
                        } catch (err) {
                          notify(getReadableErrorMessage(err, 'تعذر حذف التقييم'), 'error');
                        }
                      }}
                      className="px-3 py-1.5 border border-red-200 text-red-700 rounded-lg font-semibold"
                    >
                      حذف
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Product Create / Edit Modal */}
      {formOpen && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-4xl w-full max-h-[90vh] overflow-y-auto p-6 space-y-6">
            <div className="flex items-center justify-between border-b border-stone-200 pb-4">
              <div>
                <h2 className="text-lg font-bold text-stone-900">
                  {editingProduct
                    ? editingProduct.status === 'published'
                      ? `إرسال تعديل للمراجعة: ${editingProduct.name}`
                      : `تعديل منتج: ${editingProduct.name}`
                    : 'إضافة منتج جديد'}
                </h2>
                {editingProduct?.status === 'published' && (
                  <p className="text-xs text-amber-800 mt-1">
                    تنبيه: تعديل المنتج المنشور يتم حفظه كنسخة مراجعة معلقة ولا يستبدل المنتج الظاهر للعملاء قبل موافقة المدير.
                  </p>
                )}
              </div>
              <button type="button" onClick={() => setFormOpen(false)} className="text-stone-500">
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-sm">
              <div>
                <label className="block text-xs font-semibold mb-1">اسم المنتج *</label>
                <input
                  type="text"
                  value={form.name}
                  onChange={(e) =>
                    setForm((f) => ({ ...f, name: e.target.value, slug: f.slug || slugify(e.target.value) }))
                  }
                  className="w-full border border-stone-300 rounded-lg px-3 py-2"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1">الاسم بالإنجليزية (اختياري)</label>
                <input
                  type="text"
                  dir="ltr"
                  value={form.nameEn}
                  onChange={(e) => setForm((f) => ({ ...f, nameEn: e.target.value }))}
                  className="w-full border border-stone-300 rounded-lg px-3 py-2"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1">رقم SKU *</label>
                <input
                  type="text"
                  dir="ltr"
                  value={form.sku}
                  onChange={(e) => setForm((f) => ({ ...f, sku: e.target.value }))}
                  className="w-full border border-stone-300 rounded-lg px-3 py-2 font-mono-num"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1">رابط المنتج (Slug)</label>
                <input
                  type="text"
                  dir="ltr"
                  value={form.slug}
                  onChange={(e) => setForm((f) => ({ ...f, slug: e.target.value }))}
                  className="w-full border border-stone-300 rounded-lg px-3 py-2 font-mono-num"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold mb-1">القسم الرئيسي *</label>
                <select
                  value={form.categoryId}
                  onChange={(e) => setForm((f) => ({ ...f, categoryId: e.target.value, subCategoryId: '' }))}
                  className="w-full border border-stone-300 rounded-lg px-3 py-2 bg-white"
                >
                  <option value="">اختر القسم</option>
                  {rootCats.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1">القسم الفرعي</label>
                <select
                  value={form.subCategoryId}
                  onChange={(e) => setForm((f) => ({ ...f, subCategoryId: e.target.value }))}
                  className="w-full border border-stone-300 rounded-lg px-3 py-2 bg-white"
                >
                  <option value="">بدون قسم فرعي</option>
                  {subCats.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold mb-1">السعر الأصلي (ج.م)</label>
                <input
                  type="number"
                  min={0}
                  value={form.originalPrice}
                  onChange={(e) => setForm((f) => ({ ...f, originalPrice: Number(e.target.value) }))}
                  className="w-full border border-stone-300 rounded-lg px-3 py-2 font-mono-num"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1">سعر البيع (ج.م) *</label>
                <input
                  type="number"
                  min={0}
                  value={form.salePrice}
                  onChange={(e) => setForm((f) => ({ ...f, salePrice: Number(e.target.value) }))}
                  className="w-full border border-stone-300 rounded-lg px-3 py-2 font-mono-num"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold mb-1">الكمية المتوفرة بالمخزون *</label>
                <input
                  type="number"
                  min={0}
                  value={form.stock}
                  onChange={(e) => setForm((f) => ({ ...f, stock: Number(e.target.value) }))}
                  className="w-full border border-stone-300 rounded-lg px-3 py-2 font-mono-num"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1">رابط فيديو اختياري</label>
                <input
                  type="url"
                  dir="ltr"
                  value={form.videoUrl}
                  onChange={(e) => setForm((f) => ({ ...f, videoUrl: e.target.value }))}
                  className="w-full border border-stone-300 rounded-lg px-3 py-2"
                />
              </div>

              <div className="sm:col-span-2">
                <label className="block text-xs font-semibold mb-1">وصف مختصر</label>
                <input
                  type="text"
                  value={form.shortDescription}
                  onChange={(e) => setForm((f) => ({ ...f, shortDescription: e.target.value }))}
                  className="w-full border border-stone-300 rounded-lg px-3 py-2"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="block text-xs font-semibold mb-1">الوصف التفصيلي</label>
                <textarea
                  rows={3}
                  value={form.description}
                  onChange={(e) => setForm((f) => ({ ...f, description: e.target.value }))}
                  className="w-full border border-stone-300 rounded-lg px-3 py-2"
                />
              </div>

              {/* Images */}
              <div className="sm:col-span-2 space-y-2 border-t border-stone-100 pt-3">
                <label className="block text-xs font-semibold">صور المنتج</label>
                <div className="flex flex-wrap gap-2">
                  <label className="inline-flex items-center gap-2 px-3 py-2 border border-stone-300 rounded-lg text-xs font-semibold cursor-pointer hover:bg-stone-50">
                    <Upload className="w-4 h-4" />
                    <span>{uploadingImg ? 'جاري الرفع...' : 'رفع صورة من جهازك'}</span>
                    <input type="file" accept="image/*" className="hidden" onChange={handleImageFileUpload} />
                  </label>
                  <input
                    type="text"
                    dir="ltr"
                    value={newImageUrl}
                    onChange={(e) => setNewImageUrl(e.target.value)}
                    placeholder="أو الصق رابط الصورة..."
                    className="flex-1 min-w-[200px] border border-stone-300 rounded-lg px-3 py-2 text-xs"
                  />
                  <button
                    type="button"
                    onClick={() => {
                      if (!newImageUrl.trim()) return;
                      setForm((f) => ({ ...f, images: [...f.images, newImageUrl.trim()] }));
                      setNewImageUrl('');
                    }}
                    className="px-3 py-2 bg-stone-900 text-white text-xs font-semibold rounded-lg"
                  >
                    إضافة رابط
                  </button>
                </div>
                <div className="flex flex-wrap gap-2 pt-2">
                  {form.images.map((img, i) => (
                    <div key={i} className="relative w-16 h-16 rounded-lg border border-stone-200 overflow-hidden">
                      <img src={img} alt="" className="w-full h-full object-cover" />
                      <button
                        type="button"
                        onClick={() =>
                          setForm((f) => ({ ...f, images: f.images.filter((_, idx) => idx !== i) }))
                        }
                        className="absolute top-0.5 right-0.5 bg-black/70 text-white rounded p-0.5"
                      >
                        <X className="w-3 h-3" />
                      </button>
                    </div>
                  ))}
                </div>
              </div>

              {/* Variants Manager */}
              {(!editingProduct || editingProduct.status !== 'published') && (
                <div className="sm:col-span-2 space-y-3 border-t border-stone-100 pt-3">
                  <div className="flex items-center justify-between">
                    <label className="inline-flex items-center gap-2 text-xs font-semibold">
                      <input
                        type="checkbox"
                        checked={form.hasVariants}
                        onChange={(e) => setForm((f) => ({ ...f, hasVariants: e.target.checked }))}
                      />
                      <span>تفعيل خيارات اللون والمقاس (مخزون وسعر مستقل لكل خيار)</span>
                    </label>
                    {form.hasVariants && (
                      <button
                        type="button"
                        onClick={() =>
                          setVariants((v) => [
                            ...v,
                            {
                              id: '',
                              sku: `${form.sku || 'SKU'}-${v.length + 1}`,
                              color: '',
                              size: '',
                              originalPrice: form.originalPrice,
                              salePrice: form.salePrice,
                              stock: 10,
                              active: true,
                            },
                          ])
                        }
                        className="px-3 py-1 bg-stone-100 rounded text-xs font-semibold"
                      >
                        + إضافة خيار
                      </button>
                    )}
                  </div>

                  {form.hasVariants && variants.length > 0 && (
                    <div className="space-y-2">
                      {variants.map((v, idx) => (
                        <div key={idx} className="grid grid-cols-6 gap-2 items-center bg-stone-50 p-2 rounded-lg text-xs">
                          <input
                            placeholder="اللون"
                            value={v.color}
                            onChange={(e) =>
                              setVariants((arr) =>
                                arr.map((x, i) => (i === idx ? { ...x, color: e.target.value } : x))
                              )
                            }
                            className="border border-stone-300 rounded px-2 py-1.5"
                          />
                          <input
                            placeholder="المقاس"
                            value={v.size}
                            onChange={(e) =>
                              setVariants((arr) =>
                                arr.map((x, i) => (i === idx ? { ...x, size: e.target.value } : x))
                              )
                            }
                            className="border border-stone-300 rounded px-2 py-1.5"
                          />
                          <input
                            placeholder="SKU"
                            value={v.sku}
                            onChange={(e) =>
                              setVariants((arr) =>
                                arr.map((x, i) => (i === idx ? { ...x, sku: e.target.value } : x))
                              )
                            }
                            className="border border-stone-300 rounded px-2 py-1.5 font-mono-num"
                          />
                          <input
                            type="number"
                            placeholder="السعر"
                            value={v.salePrice}
                            onChange={(e) =>
                              setVariants((arr) =>
                                arr.map((x, i) => (i === idx ? { ...x, salePrice: Number(e.target.value) } : x))
                              )
                            }
                            className="border border-stone-300 rounded px-2 py-1.5 font-mono-num"
                          />
                          <input
                            type="number"
                            placeholder="المخزون"
                            value={v.stock}
                            onChange={(e) =>
                              setVariants((arr) =>
                                arr.map((x, i) => (i === idx ? { ...x, stock: Number(e.target.value) } : x))
                              )
                            }
                            className="border border-stone-300 rounded px-2 py-1.5 font-mono-num"
                          />
                          <button
                            type="button"
                            onClick={() => setVariants((arr) => arr.filter((_, i) => i !== idx))}
                            className="text-red-600 text-xs font-semibold"
                          >
                            حذف
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}

              {/* Flags */}
              <div className="sm:col-span-2 flex flex-wrap gap-5 pt-2 text-xs font-semibold">
                <label className="inline-flex items-center gap-2">
                  <input
                    type="checkbox"
                    checked={form.featured}
                    onChange={(e) => setForm((f) => ({ ...f, featured: e.target.checked }))}
                  />
                  <span>منتج مميز</span>
                </label>
                <label className="inline-flex items-center gap-2">
                  <input
                    type="checkbox"
                    checked={form.bestSeller}
                    onChange={(e) => setForm((f) => ({ ...f, bestSeller: e.target.checked }))}
                  />
                  <span>الأكثر مبيعاً</span>
                </label>
                <label className="inline-flex items-center gap-2">
                  <input
                    type="checkbox"
                    checked={form.isNew}
                    onChange={(e) => setForm((f) => ({ ...f, isNew: e.target.checked }))}
                  />
                  <span>وصل حديثاً</span>
                </label>
              </div>

              {editingProduct?.status === 'published' && (
                <div className="sm:col-span-2">
                  <label className="block text-xs font-semibold mb-1">ملخص التعديلات للمراجع</label>
                  <input
                    type="text"
                    value={changeSummary}
                    onChange={(e) => setChangeSummary(e.target.value)}
                    placeholder="مثال: تحديث السعر بعد العرض الجديد وإضافة صور أوضح"
                    className="w-full border border-stone-300 rounded-lg px-3 py-2"
                  />
                </div>
              )}
            </div>

            <div className="flex flex-wrap items-center justify-end gap-3 border-t border-stone-200 pt-4">
              <button
                type="button"
                onClick={() => setFormOpen(false)}
                className="px-4 py-2 border border-stone-300 rounded-lg text-xs font-semibold"
              >
                إلغاء
              </button>
              {(!editingProduct || editingProduct.status !== 'published') && (
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => handleSaveProduct(false)}
                  className="px-4 py-2 border border-stone-900 text-stone-900 rounded-lg text-xs font-semibold"
                >
                  حفظ كمسودة
                </button>
              )}
              <button
                type="button"
                disabled={saving}
                onClick={() => handleSaveProduct(true)}
                className="px-5 py-2 bg-stone-900 text-white rounded-lg text-xs font-semibold"
              >
                {saving
                  ? 'جاري الحفظ...'
                  : editingProduct?.status === 'published'
                    ? 'إرسال التعديل للمراجعة'
                    : 'إرسال للمراجعة'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Full Preview Modal */}
      {previewProduct && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-2xl w-full max-h-[85vh] overflow-y-auto p-6 space-y-4">
            <div className="flex items-center justify-between border-b border-stone-200 pb-3">
              <h3 className="text-base font-bold text-stone-900">معاينة المنتج قبل النشر</h3>
              <button type="button" onClick={() => setPreviewProduct(null)}>
                <X className="w-5 h-5" />
              </button>
            </div>
            {previewProduct.images?.[0] && (
              <img
                src={previewProduct.images[0]}
                alt=""
                className="w-full h-56 object-cover rounded-xl bg-stone-100"
              />
            )}
            <h4 className="text-lg font-bold text-stone-900">{previewProduct.name}</h4>
            <p className="text-sm text-stone-600">{previewProduct.shortDescription}</p>
            <p className="text-sm text-stone-700 leading-relaxed whitespace-pre-line">
              {previewProduct.description}
            </p>
            <div className="grid grid-cols-3 gap-3 bg-stone-50 p-3 rounded-xl text-xs font-mono-num">
              <div>السعر: {previewProduct.salePrice} ج.م</div>
              <div>الأصلي: {previewProduct.originalPrice} ج.م</div>
              <div>المخزون: {previewProduct.stock}</div>
            </div>
            {canApprove && previewProduct.status === 'pending_review' && (
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={async () => {
                    try {
                      await approveAndPublishProduct(previewProduct, actor);
                      notify(`تمت الموافقة ونشر "${previewProduct.name}"`, 'success');
                      setPreviewProduct(null);
                      await onReload();
                    } catch (err) {
                      notify(getReadableErrorMessage(err, 'تعذر نشر المنتج'), 'error');
                    }
                  }}
                  className="px-4 py-2 bg-emerald-700 text-white text-xs font-semibold rounded-lg"
                >
                  موافقة ونشر الآن
                </button>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Reject Reason Modal */}
      {rejectTarget && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-md w-full p-6 space-y-4">
            <h3 className="text-base font-bold text-stone-900">تأكيد الرفض وتسجيل السبب</h3>
            <textarea
              rows={3}
              value={rejectReason}
              onChange={(e) => setRejectReason(e.target.value)}
              placeholder="اكتب سبب الرفض أو التعديلات المطلوبة..."
              className="w-full border border-stone-300 rounded-lg px-3 py-2 text-sm"
            />
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setRejectTarget(null)}
                className="px-4 py-2 border border-stone-300 rounded-lg text-xs font-semibold"
              >
                إلغاء
              </button>
              <button
                type="button"
                onClick={handleRejectConfirm}
                className="px-4 py-2 bg-red-700 text-white rounded-lg text-xs font-semibold"
              >
                تأكيد الرفض
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
