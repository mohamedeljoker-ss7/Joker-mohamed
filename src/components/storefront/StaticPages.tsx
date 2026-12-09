import React, { useState } from 'react';
import { Mail, MapPin, Phone } from 'lucide-react';
import { useStore } from '../../context/StoreContext';

export function ContactView() {
  const { settings, notify } = useStore();
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [msg, setMsg] = useState('');

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    notify('تم استلام رسالتك بنجاح وسيتواصل معك فريق خدمة العملاء قريباً.', 'success');
    setName('');
    setPhone('');
    setMsg('');
  };

  return (
    <div className="max-w-5xl mx-auto px-4 sm:px-6 py-12 grid grid-cols-1 md:grid-cols-12 gap-8">
      <div className="md:col-span-5 bg-white border border-stone-200 rounded-2xl p-6 sm:p-8 space-y-6">
        <h1 className="text-2xl font-bold text-stone-900 font-display">تواصل معنا</h1>
        <p className="text-sm text-stone-600 leading-relaxed">
          فريق خدمة العملاء جاهز للرد على استفساراتكم بخصوص الطلبات والشحن والاستبدال يومياً.
        </p>
        <div className="space-y-4 text-sm text-stone-800">
          <div className="flex items-center gap-3">
            <Phone className="w-4 h-4 text-stone-600" />
            <span className="font-mono-num" dir="ltr">{settings.phone || '01000000000'}</span>
          </div>
          <div className="flex items-center gap-3">
            <Mail className="w-4 h-4 text-stone-600" />
            <span>{settings.email || 'support@store.eg'}</span>
          </div>
          <div className="flex items-center gap-3">
            <MapPin className="w-4 h-4 text-stone-600" />
            <span>{settings.address}</span>
          </div>
        </div>
      </div>

      <form
        onSubmit={handleSubmit}
        className="md:col-span-7 bg-white border border-stone-200 rounded-2xl p-6 sm:p-8 space-y-4"
      >
        <h2 className="text-lg font-bold text-stone-900">أرسل رسالة مباشرة</h2>
        <div>
          <label className="block text-xs font-semibold text-stone-700 mb-1">الاسم</label>
          <input
            type="text"
            required
            value={name}
            onChange={(e) => setName(e.target.value)}
            className="w-full border border-stone-300 rounded-lg px-3.5 py-2.5 text-sm"
          />
        </div>
        <div>
          <label className="block text-xs font-semibold text-stone-700 mb-1">رقم الهاتف</label>
          <input
            type="tel"
            required
            dir="ltr"
            value={phone}
            onChange={(e) => setPhone(e.target.value)}
            className="w-full border border-stone-300 rounded-lg px-3.5 py-2.5 text-sm text-right font-mono-num"
          />
        </div>
        <div>
          <label className="block text-xs font-semibold text-stone-700 mb-1">الرسالة</label>
          <textarea
            required
            rows={4}
            value={msg}
            onChange={(e) => setMsg(e.target.value)}
            className="w-full border border-stone-300 rounded-lg px-3.5 py-2.5 text-sm"
          />
        </div>
        <button
          type="submit"
          className="px-6 py-2.5 bg-stone-900 text-white text-sm font-semibold rounded-lg hover:bg-stone-800"
        >
          إرسال الرسالة
        </button>
      </form>
    </div>
  );
}

export function PolicyView({ type }: { type: 'returns' | 'privacy' | 'terms' }) {
  const { settings } = useStore();

  const content = {
    returns: {
      title: 'سياسة الاستبدال والاسترجاع',
      sections: [
        'يحق للعميل طلب الاستبدال أو الاسترجاع خلال 14 يوماً من تاريخ الاستلام في حال وجود عيب صناعة أو عدم مطابقة المنتج للمواصفات المعلنة.',
        'يشترط أن يكون المنتج في حالته الأصلية غير مستخدم وبكامل ملحقاته وتغليفه الأصلي.',
        'يتم فحص الطلب فور استلام المرتجع، وفي حال الاسترجاع النقدي يتم رد المبلغ بنفس وسيلة الدفع أو التحويل البنكي/المحفظة الإلكترونية خلال 3 إلى 7 أيام عمل.',
      ],
    },
    privacy: {
      title: 'سياسة الخصوصية وحماية البيانات',
      sections: [
        `يلتزم متجر ${settings.storeName} بحماية خصوصية بيانات العملاء (الاسم، الهاتف، العنوان) واستخدامها حصراً لإتمام الشحن والتواصل بشأن الطلبات.`,
        'لا نقوم بتخزين بيانات البطاقات البنكية أو الأرقام السرية على قواعد بيانات المتجر نهائياً، وتتم جميع المدفوعات الإلكترونية عبر بوابات دفع مرخصة ومشفرة.',
        'بيانات الطلبات محمية بصلاحيات وصول صارمة ولا يمكن لأي زائر أو عميل الاطلاع على بيانات عملاء آخرين.',
      ],
    },
    terms: {
      title: 'شروط الاستخدام',
      sections: [
        'باستخدامك لهذا المتجر وإتمام أي طلب، فإنك توافق على تقديم بيانات اتصال وعنوان صحيحة لضمان نجاح التوصيل.',
        'جميع الأسعار المعلنة شاملة للجنيه المصري (EGP)، وتحتسب مصاريف الشحن حسب المحافظة المختارة.',
        'تخضع جميع المنتجات المنشورة لمراجعة واعتماد الإدارة قبل العرض، ويحتفظ المتجر بحق إلغاء أي طلب في حال نفاد المخزون أو وجود خطأ تقني.',
      ],
    },
  }[type];

  return (
    <div className="max-w-3xl mx-auto px-4 py-12">
      <div className="bg-white border border-stone-200 rounded-2xl p-8 space-y-6">
        <h1 className="text-2xl font-bold text-stone-900 font-display">{content.title}</h1>
        <div className="space-y-4 text-sm sm:text-base text-stone-700 leading-loose">
          {content.sections.map((s, idx) => (
            <p key={idx}>{s}</p>
          ))}
        </div>
      </div>
    </div>
  );
}

export function PaymentReturnView() {
  const { navigate } = useStore();
  return (
    <div className="max-w-xl mx-auto px-4 py-16">
      <div className="bg-white border border-stone-200 rounded-2xl p-8 text-center space-y-4">
        <h1 className="text-xl font-bold text-stone-900 font-display">
          تمت العودة من بوابة الدفع
        </h1>
        <p className="text-sm text-stone-600 leading-relaxed">
          لأمان معاملاتك، لا يتم تأكيد حالة الدفع كـ «مدفوع» بمجرد العودة من صفحة البوابة؛ يتم التحقق التلقائي من التوقيع الرقمي (HMAC Webhook) بين الخادم وبوابة الدفع.
        </p>
        <div className="flex justify-center gap-3 pt-2">
          <button
            type="button"
            onClick={() => navigate('/track')}
            className="px-5 py-2.5 bg-stone-900 text-white text-sm font-semibold rounded-lg"
          >
            تتبع حالة الدفع والطلب
          </button>
          <button
            type="button"
            onClick={() => navigate('/')}
            className="px-5 py-2.5 border border-stone-300 text-stone-700 text-sm font-semibold rounded-lg"
          >
            الرئيسية
          </button>
        </div>
      </div>
    </div>
  );
}

export function NotFoundView() {
  const { navigate } = useStore();
  return (
    <div className="max-w-xl mx-auto px-4 py-20 text-center space-y-4">
      <p className="text-5xl font-bold text-stone-300 font-mono-num">404</p>
      <h1 className="text-2xl font-bold text-stone-900 font-display">الصفحة غير موجودة</h1>
      <p className="text-sm text-stone-600">الرابط الذي تحاول الوصول إليه غير متاح أو تم نقله.</p>
      <button
        type="button"
        onClick={() => navigate('/')}
        className="px-6 py-2.5 bg-stone-900 text-white text-sm font-semibold rounded-lg"
      >
        العودة إلى المتجر
      </button>
    </div>
  );
}
