import React, { useMemo, useState } from 'react';
import { ORDER_STATUS_LABELS } from '../../types/store';
import { AdminDataBundle, AdminTab } from './AdminLayout';

function extractDate(ts: unknown): Date {
  if (ts && typeof ts === 'object' && 'toDate' in ts && typeof (ts as { toDate: () => Date }).toDate === 'function') {
    return (ts as { toDate: () => Date }).toDate();
  }
  return new Date();
}

export function AdminOverview({
  data,
  onNavigateTab,
}: {
  data: AdminDataBundle;
  onNavigateTab: (tab: AdminTab) => void;
}) {
  const [chartMode, setChartMode] = useState<'daily' | 'monthly'>('daily');

  const stats = useMemo(() => {
    const activeOrders = data.orders.filter((o) => o.status !== 'cancelled' && o.status !== 'returned');
    const totalSales = activeOrders.reduce((sum, o) => sum + (o.total || 0), 0);
    const collectedRevenue = data.orders
      .filter((o) => o.paymentStatus === 'paid' || o.status === 'delivered')
      .reduce((sum, o) => sum + (o.total || 0), 0);

    const newOrders = data.orders.filter((o) => o.status === 'new').length;
    const completedOrders = data.orders.filter((o) => o.status === 'delivered').length;
    const cancelledOrders = data.orders.filter((o) => o.status === 'cancelled').length;

    const uniquePhones = new Set(data.orders.map((o) => o.phone.replace(/[^\d]/g, '')).filter(Boolean));
    const publishedProducts = data.products.filter((p) => p.status === 'published').length;
    const pendingReviewCount =
      data.products.filter((p) => p.status === 'pending_review').length +
      data.revisions.filter((r) => r.status === 'pending_review').length;

    return {
      totalSales,
      collectedRevenue,
      totalOrders: data.orders.length,
      newOrders,
      completedOrders,
      cancelledOrders,
      customersCount: uniquePhones.size,
      publishedProducts,
      pendingReviewCount,
    };
  }, [data]);

  const chartSeries = useMemo(() => {
    const map = new Map<string, number>();
    const now = new Date();

    if (chartMode === 'daily') {
      for (let i = 13; i >= 0; i--) {
        const d = new Date(now);
        d.setDate(now.getDate() - i);
        const key = d.toISOString().slice(5, 10);
        map.set(key, 0);
      }
      data.orders
        .filter((o) => o.status !== 'cancelled')
        .forEach((o) => {
          const key = extractDate(o.createdAt).toISOString().slice(5, 10);
          if (map.has(key)) map.set(key, (map.get(key) || 0) + o.total);
        });
    } else {
      for (let i = 5; i >= 0; i--) {
        const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
        const key = d.toISOString().slice(0, 7);
        map.set(key, 0);
      }
      data.orders
        .filter((o) => o.status !== 'cancelled')
        .forEach((o) => {
          const key = extractDate(o.createdAt).toISOString().slice(0, 7);
          if (map.has(key)) map.set(key, (map.get(key) || 0) + o.total);
        });
    }

    const entries = Array.from(map.entries()).map(([label, value]) => ({ label, value }));
    const maxVal = Math.max(1, ...entries.map((e) => e.value));
    return { entries, maxVal };
  }, [data.orders, chartMode]);

  const kpis = [
    { label: 'إجمالي المبيعات', value: `${stats.totalSales.toLocaleString('en-US')} ج.م` },
    { label: 'الإيرادات المحصلة', value: `${stats.collectedRevenue.toLocaleString('en-US')} ج.م` },
    { label: 'إجمالي الطلبات', value: String(stats.totalOrders) },
    { label: 'الطلبات الجديدة', value: String(stats.newOrders) },
    { label: 'الطلبات المكتملة', value: String(stats.completedOrders) },
    { label: 'الطلبات الملغاة', value: String(stats.cancelledOrders) },
    { label: 'عدد العملاء', value: String(stats.customersCount) },
    { label: 'المنتجات المنشورة', value: String(stats.publishedProducts) },
    { label: 'معلقة للمراجعة', value: String(stats.pendingReviewCount) },
  ];

  return (
    <div className="space-y-6">
      {/* KPI Grid */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-4">
        {kpis.map((kpi) => (
          <div key={kpi.label} className="bg-white border border-stone-200 rounded-xl p-4">
            <p className="text-xs text-stone-500 mb-1.5">{kpi.label}</p>
            <p className="text-xl font-bold text-stone-900 font-mono-num">{kpi.value}</p>
          </div>
        ))}
      </div>

      {/* Pending Review Callout */}
      {stats.pendingReviewCount > 0 && (
        <div className="bg-amber-50 border border-amber-200 rounded-xl p-4 flex flex-wrap items-center justify-between gap-4">
          <div className="text-sm text-amber-950">
            <strong>تنبيه المراجعة:</strong> يوجد{' '}
            <span className="font-mono-num font-bold">{stats.pendingReviewCount}</span> منتج/تعديل بانتظار موافقتك قبل النشر.
          </div>
          <button
            type="button"
            onClick={() => onNavigateTab('products')}
            className="px-4 py-2 bg-stone-900 text-white text-xs font-semibold rounded-lg"
          >
            فتح طابور المراجعة
          </button>
        </div>
      )}

      {/* Sales Chart & Recent Orders */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-7 bg-white border border-stone-200 rounded-xl p-5 space-y-5">
          <div className="flex items-center justify-between">
            <h2 className="text-base font-bold text-stone-900">إحصائيات المبيعات</h2>
            <div className="inline-flex bg-stone-100 p-1 rounded-lg text-xs">
              <button
                type="button"
                onClick={() => setChartMode('daily')}
                className={`px-3 py-1 rounded-md font-semibold ${
                  chartMode === 'daily' ? 'bg-white text-stone-900 shadow-sm' : 'text-stone-600'
                }`}
              >
                يومي
              </button>
              <button
                type="button"
                onClick={() => setChartMode('monthly')}
                className={`px-3 py-1 rounded-md font-semibold ${
                  chartMode === 'monthly' ? 'bg-white text-stone-900 shadow-sm' : 'text-stone-600'
                }`}
              >
                شهري
              </button>
            </div>
          </div>

          <div className="h-52 flex items-end gap-2 pt-4 border-b border-stone-100">
            {chartSeries.entries.map((bar) => {
              const pct = Math.max(4, Math.round((bar.value / chartSeries.maxVal) * 100));
              return (
                <div key={bar.label} className="flex-1 flex flex-col items-center gap-1.5 h-full justify-end group">
                  <span className="text-[10px] font-mono-num text-stone-500 opacity-0 group-hover:opacity-100 transition-opacity">
                    {bar.value}
                  </span>
                  <div
                    style={{ height: `${bar.value > 0 ? pct : 3}%` }}
                    className={`w-full rounded-t ${bar.value > 0 ? 'bg-stone-900' : 'bg-stone-200'}`}
                    title={`${bar.label}: ${bar.value} ج.م`}
                  />
                  <span className="text-[10px] font-mono-num text-stone-500 truncate max-w-full">
                    {bar.label}
                  </span>
                </div>
              );
            })}
          </div>
        </div>

        <div className="lg:col-span-5 bg-white border border-stone-200 rounded-xl p-5 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-base font-bold text-stone-900">أحدث الطلبات</h2>
            <button
              type="button"
              onClick={() => onNavigateTab('orders')}
              className="text-xs font-semibold text-stone-600 hover:text-stone-900"
            >
              عرض الكل
            </button>
          </div>

          {data.orders.length === 0 ? (
            <p className="text-xs text-stone-500 py-8 text-center">لم تصل أي طلبات بعد.</p>
          ) : (
            <div className="divide-y divide-stone-100 text-sm">
              {data.orders.slice(0, 6).map((ord) => (
                <div key={ord.id} className="py-2.5 flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <p className="font-bold text-stone-900 font-mono-num text-xs">{ord.orderNumber}</p>
                    <p className="text-xs text-stone-500 truncate">
                      {ord.customerName} · {ord.governorateName}
                    </p>
                  </div>
                  <div className="text-left shrink-0">
                    <p className="font-bold text-stone-900 font-mono-num text-xs">
                      {ord.total.toLocaleString('en-US')} ج.م
                    </p>
                    <p className="text-[11px] text-amber-800">{ORDER_STATUS_LABELS[ord.status]}</p>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
