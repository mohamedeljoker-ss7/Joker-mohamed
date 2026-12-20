import React, { useState } from 'react';
import { useStore } from '../../context/StoreContext';
import { ActorContext, getReadableErrorMessage, saveAdminMember } from '../../services/storeService';
import {
  AdminMember,
  AdminRole,
  AuditLog,
  DEFAULT_ROLE_TEMPLATES,
  ROLE_LABELS,
  SYSTEM_PERMISSIONS,
} from '../../types/store';

export function AdminTeamSecurity({
  admins,
  auditLogs,
  actor,
  onReload,
}: {
  admins: AdminMember[];
  auditLogs: AuditLog[];
  actor: ActorContext;
  onReload: () => Promise<void>;
}) {
  const { isOwnerAdmin, notify } = useStore();
  const [uid, setUid] = useState('');
  const [email, setEmail] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [role, setRole] = useState<AdminRole>('product_manager');
  const [permissions, setPermissions] = useState<string[]>(
    DEFAULT_ROLE_TEMPLATES.find((r) => r.name === 'product_manager')?.permissions || []
  );
  const [active, setActive] = useState(true);

  const handleRoleChange = (nextRole: AdminRole) => {
    setRole(nextRole);
    const tpl = DEFAULT_ROLE_TEMPLATES.find((t) => t.name === nextRole);
    if (tpl) setPermissions(tpl.permissions);
  };

  const handleSaveMember = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isOwnerAdmin) return;
    try {
      const existing = admins.some((a) => a.uid === uid.trim());
      await saveAdminMember({ uid, email, displayName, role, permissions, active }, !existing, actor);
      notify('تم حفظ صلاحيات الموظف بنجاح', 'success');
      setUid('');
      setEmail('');
      setDisplayName('');
      await onReload();
    } catch (err) {
      notify(getReadableErrorMessage(err, 'تعذر حفظ العضو'), 'error');
    }
  };

  return (
    <div className="space-y-8">
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {isOwnerAdmin && (
          <form
            onSubmit={handleSaveMember}
            className="lg:col-span-5 bg-white border border-stone-200 rounded-xl p-5 space-y-4 text-sm"
          >
            <h2 className="text-base font-bold text-stone-900">إضافة أو تعديل موظف بصلاحيات مخصصة</h2>
            <p className="text-xs text-stone-500">
              يسجل الموظف دخوله أولاً فيظهر له معرف UID لكي تمنحه الدور والصلاحيات هنا.
            </p>
            <div>
              <label className="block text-xs font-semibold mb-1">معرف المستخدم Firebase UID *</label>
              <input
                type="text"
                required
                dir="ltr"
                value={uid}
                onChange={(e) => setUid(e.target.value)}
                className="w-full border border-stone-300 rounded-lg px-3 py-2 font-mono-num text-xs"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold mb-1">البريد الإلكتروني *</label>
              <input
                type="email"
                required
                dir="ltr"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="w-full border border-stone-300 rounded-lg px-3 py-2 text-xs"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold mb-1">اسم الموظف *</label>
              <input
                type="text"
                required
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                className="w-full border border-stone-300 rounded-lg px-3 py-2 text-xs"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold mb-1">الدور الوظيفي</label>
              <select
                value={role}
                onChange={(e) => handleRoleChange(e.target.value as AdminRole)}
                className="w-full border border-stone-300 rounded-lg px-3 py-2 bg-white text-xs"
              >
                {(Object.keys(ROLE_LABELS) as AdminRole[]).map((r) => (
                  <option key={r} value={r}>
                    {ROLE_LABELS[r]}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold mb-2">الصلاحيات التفصيلية</label>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 max-h-48 overflow-y-auto border border-stone-200 rounded-lg p-3">
                {SYSTEM_PERMISSIONS.map((perm) => (
                  <label key={perm.key} className="inline-flex items-center gap-2 text-xs">
                    <input
                      type="checkbox"
                      checked={permissions.includes(perm.key)}
                      onChange={(e) =>
                        setPermissions((prev) =>
                          e.target.checked ? [...prev, perm.key] : prev.filter((p) => p !== perm.key)
                        )
                      }
                    />
                    <span>{perm.labelAr}</span>
                  </label>
                ))}
              </div>
            </div>

            <label className="inline-flex items-center gap-2 text-xs font-semibold">
              <input type="checkbox" checked={active} onChange={(e) => setActive(e.target.checked)} />
              <span>حساب الموظف نشط</span>
            </label>

            <button type="submit" className="w-full py-2.5 bg-stone-900 text-white text-xs font-semibold rounded-lg">
              حفظ الصلاحيات
            </button>
          </form>
        )}

        <div className={`${isOwnerAdmin ? 'lg:col-span-7' : 'lg:col-span-12'} bg-white border border-stone-200 rounded-xl overflow-hidden`}>
          <div className="p-4 border-b border-stone-200">
            <h2 className="text-base font-bold text-stone-900">فريق الإدارة ({admins.length})</h2>
          </div>
          <div className="divide-y divide-stone-100 text-xs">
            {admins.map((m) => (
              <div key={m.uid} className="p-4 flex flex-wrap items-center justify-between gap-3">
                <div>
                  <p className="font-bold text-stone-900">{m.displayName}</p>
                  <p className="text-stone-500" dir="ltr">
                    {m.email}
                  </p>
                  <p className="text-stone-600 mt-1">
                    الدور: <strong>{ROLE_LABELS[m.role]}</strong> · الصلاحيات: {m.permissions.length}
                  </p>
                </div>
                {isOwnerAdmin && (
                  <button
                    type="button"
                    onClick={() => {
                      setUid(m.uid);
                      setEmail(m.email);
                      setDisplayName(m.displayName);
                      setRole(m.role);
                      setPermissions(m.permissions);
                      setActive(m.active);
                    }}
                    className="px-3 py-1.5 border border-stone-300 rounded font-semibold"
                  >
                    تعديل
                  </button>
                )}
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Immutable Audit Logs */}
      <div className="bg-white border border-stone-200 rounded-xl overflow-hidden">
        <div className="p-4 border-b border-stone-200">
          <h2 className="text-base font-bold text-stone-900">سجل العمليات الإدارية (Audit Logs)</h2>
        </div>
        <div className="overflow-x-auto max-h-96">
          <table className="w-full text-xs text-right">
            <thead className="bg-stone-50 border-b border-stone-200 text-stone-500">
              <tr>
                <th className="p-3">المسؤول</th>
                <th className="p-3">الإجراء</th>
                <th className="p-3">العنصر</th>
                <th className="p-3">التفاصيل</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-stone-100">
              {auditLogs.map((log) => (
                <tr key={log.id}>
                  <td className="p-3 font-semibold text-stone-900">{log.actorName}</td>
                  <td className="p-3 font-mono-num text-stone-700">{log.action}</td>
                  <td className="p-3 font-mono-num text-stone-500">
                    {log.entityType}/{log.entityId}
                  </td>
                  <td className="p-3 text-stone-700">{log.details}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
