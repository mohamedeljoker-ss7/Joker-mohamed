import React from 'react';
import { useStore } from '../../context/StoreContext';

export function Footer() {
  const { navigate, settings, categories } = useStore();
  const rootCategories = categories.filter((c) => !c.parentId).slice(0, 6);

  return (
    <footer className="bg-stone-950 text-stone-300 border-t border-stone-800 mt-16 no-print">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 py-12 grid grid-cols-1 md:grid-cols-4 gap-10">
        <div>
          <h3 className="text-lg font-bold text-white mb-3 font-display">{settings.storeName}</h3>
          <p className="text-sm text-stone-400 leading-relaxed mb-4">{settings.tagline}</p>
          <p className="text-xs text-stone-400">{settings.address}</p>
          {settings.phone && (
            <p className="text-xs text-stone-400 mt-1 font-mono-num" dir="ltr">
              {settings.phone}
            </p>
          )}
        </div>

        <div>
          <h4 className="text-sm font-semibold text-white mb-4">الأقسام</h4>
          <ul className="space-y-2 text-sm">
            <li>
              <button
                type="button"
                onClick={() => navigate('/category/all')}
                className="hover:text-white transition-colors"
              >
                جميع المنتجات
              </button>
            </li>
            {rootCategories.map((cat) => (
              <li key={cat.id}>
                <button
                  type="button"
                  onClick={() => navigate(`/category/${cat.slug}`)}
                  className="hover:text-white transition-colors"
                >
                  {cat.name}
                </button>
              </li>
            ))}
          </ul>
        </div>

        <div>
          <h4 className="text-sm font-semibold text-white mb-4">خدمة العملاء</h4>
          <ul className="space-y-2 text-sm">
            <li>
              <button
                type="button"
                onClick={() => navigate('/track')}
                className="hover:text-white transition-colors"
              >
                تتبع الطلب
              </button>
            </li>
            <li>
              <button
                type="button"
                onClick={() => navigate('/contact')}
                className="hover:text-white transition-colors"
              >
                تواصل معنا
              </button>
            </li>
            <li>
              <button
                type="button"
                onClick={() => navigate('/policies/returns')}
                className="hover:text-white transition-colors"
              >
                سياسة الاستبدال والاسترجاع
              </button>
            </li>
            <li>
              <button
                type="button"
                onClick={() => navigate('/policies/privacy')}
                className="hover:text-white transition-colors"
              >
                سياسة الخصوصية
              </button>
            </li>
            <li>
              <button
                type="button"
                onClick={() => navigate('/policies/terms')}
                className="hover:text-white transition-colors"
              >
                شروط الاستخدام
              </button>
            </li>
          </ul>
        </div>

        <div>
          <h4 className="text-sm font-semibold text-white mb-4">روابط سريعة</h4>
          <div className="flex flex-col items-start gap-2 text-sm">
            {settings.facebookUrl && (
              <a
                href={settings.facebookUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="hover:text-white transition-colors"
              >
                فيسبوك
              </a>
            )}
            {settings.instagramUrl && (
              <a
                href={settings.instagramUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="hover:text-white transition-colors"
              >
                إنستغرام
              </a>
            )}
          </div>
        </div>
      </div>

      <div className="border-t border-stone-800">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 py-4 flex flex-col sm:flex-row items-center justify-between gap-3 text-xs text-stone-400">
          <span>
            © {new Date().getFullYear()} {settings.storeName}. جميع الحقوق محفوظة.
          </span>
          <span>الأسعار بالجنيه المصري (EGP) · الدفع عند الاستلام والدفع الإلكتروني</span>
        </div>
      </div>
    </footer>
  );
}
