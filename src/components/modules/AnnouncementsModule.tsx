import React, { useCallback, useEffect, useState } from 'react';
import { Megaphone, Plus } from 'lucide-react';
import { Button, Card, EmptyState, Field, Modal, PageHeader, inputClass } from '../ui/Primitives.tsx';
import { authFetch } from '../../lib/firebase.ts';
import type { Department, OrgMembership } from '../../types.ts';

interface AnnouncementRow {
  id: string;
  title: string;
  body: string;
  scope: string;
  priority: string;
  departmentName: string | null;
  authorName: string;
  publishedAt: string;
}

export function AnnouncementsModule({
  activeOrg,
  onToast,
}: {
  activeOrg: OrgMembership;
  onToast: (type: 'success' | 'error' | 'info', text: string) => void;
}) {
  const canPublish =
    ['owner', 'admin', 'hr_admin', 'manager'].includes(activeOrg.roleKey) ||
    activeOrg.permissionKeys.includes('announcements.manage');

  const [items, setItems] = useState<AnnouncementRow[]>([]);
  const [departments, setDepartments] = useState<Department[]>([]);
  const [loading, setLoading] = useState(true);
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState({ title: '', body: '', scope: 'company', departmentId: '', priority: 'normal' });

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [aRes, dRes] = await Promise.all([authFetch('/api/announcements'), authFetch('/api/departments')]);
      if (aRes.ok) setItems((await aRes.json()).announcements || []);
      if (dRes.ok) setDepartments((await dRes.json()).departments || []);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const publish = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await authFetch('/api/announcements', {
      method: 'POST',
      body: JSON.stringify({ ...form, departmentId: form.scope === 'department' ? form.departmentId || null : null }),
    });
    const data = await res.json();
    if (!res.ok) {
      onToast('error', data.error || 'Could not publish announcement.');
      return;
    }
    onToast('success', 'Announcement published and members notified in-app.');
    setOpen(false);
    setForm({ title: '', body: '', scope: 'company', departmentId: '', priority: 'normal' });
    load();
  };

  return (
    <div>
      <PageHeader
        title="Announcements"
        subtitle="Company-wide and department updates delivered to the in-app notification center"
        actions={
          canPublish && (
            <Button size="sm" onClick={() => setOpen(true)}>
              <Plus className="w-3.5 h-3.5" />
              New announcement
            </Button>
          )
        }
      />

      {loading ? (
        <div className="text-[13px] text-[#6B7971]">Loading announcements...</div>
      ) : items.length === 0 ? (
        <Card>
          <EmptyState icon={<Megaphone className="w-5 h-5" />} title="No announcements yet" description="Share holidays, policy updates, and company milestones with your team." />
        </Card>
      ) : (
        <div className="space-y-4">
          {items.map((a) => (
            <Card key={a.id} className="p-6">
              <div className="flex flex-wrap items-center justify-between gap-2 text-[12px] text-[#6B7971] mb-2">
                <span>
                  {a.scope === 'department' ? `${a.departmentName ?? 'Department'} update` : 'Company announcement'}
                  {a.priority === 'important' ? ' · Important' : ''}
                </span>
                <span className="font-mono tabular-nums">{new Date(a.publishedAt).toLocaleDateString()}</span>
              </div>
              <h2 className="text-[17px] font-semibold text-[#263C33]">{a.title}</h2>
              <p className="text-[13.5px] text-[#263C33]/90 leading-[1.65] mt-2 whitespace-pre-line">{a.body}</p>
              <div className="text-[12px] text-[#6B7971] mt-4 pt-3 border-t border-[#E1E7E3]">
                Posted by {a.authorName}
              </div>
            </Card>
          ))}
        </div>
      )}

      <Modal open={open} onClose={() => setOpen(false)} title="Publish announcement">
        <form onSubmit={publish} className="space-y-4">
          <Field label="Title">
            <input required className={inputClass} value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} />
          </Field>
          <div className="grid grid-cols-2 gap-4">
            <Field label="Audience">
              <select className={inputClass} value={form.scope} onChange={(e) => setForm({ ...form, scope: e.target.value })}>
                <option value="company">Entire organization</option>
                <option value="department">Specific department</option>
              </select>
            </Field>
            <Field label="Priority">
              <select className={inputClass} value={form.priority} onChange={(e) => setForm({ ...form, priority: e.target.value })}>
                <option value="normal">Normal</option>
                <option value="important">Important</option>
              </select>
            </Field>
          </div>
          {form.scope === 'department' && (
            <Field label="Department">
              <select required className={inputClass} value={form.departmentId} onChange={(e) => setForm({ ...form, departmentId: e.target.value })}>
                <option value="">Select department</option>
                {departments.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
              </select>
            </Field>
          )}
          <Field label="Message">
            <textarea required rows={4} className={inputClass} value={form.body} onChange={(e) => setForm({ ...form, body: e.target.value })} />
          </Field>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="secondary" onClick={() => setOpen(false)}>Cancel</Button>
            <Button type="submit">Publish</Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
