import React, { useCallback, useEffect, useState } from 'react';
import { CheckSquare, Plus } from 'lucide-react';
import { Button, Card, EmptyState, Field, Modal, PageHeader, SkeletonRows, StatusText, inputClass } from '../ui/Primitives.tsx';
import { authFetch } from '../../lib/firebase.ts';
import type { EmployeeRow, OrgMembership } from '../../types.ts';

interface TaskRow {
  id: string;
  employeeId: string;
  employeeName: string;
  title: string;
  category: string;
  dueDate: string;
  status: string;
  notes: string;
}

export function OnboardingModule({
  activeOrg,
  onToast,
}: {
  activeOrg: OrgMembership;
  onToast: (type: 'success' | 'error' | 'info', text: string) => void;
}) {
  const canManage =
    ['owner', 'admin', 'hr_admin'].includes(activeOrg.roleKey) ||
    activeOrg.permissionKeys.includes('onboarding.manage');

  const [flow, setFlow] = useState<'onboarding' | 'offboarding'>('onboarding');
  const [onboard, setOnboard] = useState<TaskRow[]>([]);
  const [offboard, setOffboard] = useState<TaskRow[]>([]);
  const [employees, setEmployees] = useState<EmployeeRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState({ employeeId: '', title: '', category: 'Orientation', dueDate: new Date(Date.now() + 7 * 86400000).toISOString().slice(0, 10), notes: '' });

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [tRes, eRes] = await Promise.all([authFetch('/api/onboarding'), authFetch('/api/employees?pageSize=100')]);
      if (tRes.ok) {
        const d = await tRes.json();
        setOnboard(d.onboardingTasks || []);
        setOffboard(d.offboardingTasks || []);
      }
      if (eRes.ok) setEmployees((await eRes.json()).employees || []);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const tasks = flow === 'onboarding' ? onboard : offboard;
  const completedCount = tasks.filter((t) => t.status === 'completed').length;
  const pct = tasks.length > 0 ? Math.round((completedCount / tasks.length) * 100) : 0;

  const updateStatus = async (task: TaskRow, status: 'pending' | 'in_progress' | 'completed') => {
    const res = await authFetch(`/api/onboarding/${flow}/${task.id}`, {
      method: 'PATCH',
      body: JSON.stringify({ status }),
    });
    if (res.ok) {
      onToast('success', `Task marked ${status.replace('_', ' ')}.`);
      load();
    }
  };

  const createTask = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await authFetch('/api/onboarding', {
      method: 'POST',
      body: JSON.stringify({ flow, ...form }),
    });
    const data = await res.json();
    if (!res.ok) {
      onToast('error', data.error || 'Could not add task.');
      return;
    }
    onToast('success', 'Checklist task added.');
    setOpen(false);
    setForm({ ...form, title: '', notes: '' });
    load();
  };

  return (
    <div>
      <PageHeader
        title="Onboarding"
        subtitle="Structured onboarding and offboarding checklists with task ownership"
        actions={
          canManage && (
            <Button size="sm" onClick={() => setOpen(true)}>
              <Plus className="w-3.5 h-3.5" />
              Add {flow} task
            </Button>
          )
        }
      />

      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-5">
        <div className="flex items-center gap-1 p-1 bg-white border border-[#E1E7E3] rounded-lg w-fit">
          <button
            onClick={() => setFlow('onboarding')}
            className={`px-3 py-1.5 text-[12.5px] font-medium rounded-md cursor-pointer ${
              flow === 'onboarding' ? 'bg-[#DCE8DE] text-[#263C33]' : 'text-[#6B7971]'
            }`}
          >
            Onboarding ({onboard.length})
          </button>
          {canManage && (
            <button
              onClick={() => setFlow('offboarding')}
              className={`px-3 py-1.5 text-[12.5px] font-medium rounded-md cursor-pointer ${
                flow === 'offboarding' ? 'bg-[#DCE8DE] text-[#263C33]' : 'text-[#6B7971]'
              }`}
            >
              Offboarding ({offboard.length})
            </button>
          )}
        </div>

        <div className="flex items-center gap-3 min-w-[220px]">
          <div className="flex-1 h-2 bg-[#E1E7E3] rounded overflow-hidden">
            <div className="h-full bg-[#385E4D] transition-all" style={{ width: `${pct}%` }} />
          </div>
          <span className="font-mono text-[12px] text-[#263C33] tabular-nums whitespace-nowrap">{pct}% done</span>
        </div>
      </div>

      <Card className="overflow-hidden">
        {loading ? (
          <SkeletonRows rows={5} />
        ) : tasks.length === 0 ? (
          <EmptyState
            icon={<CheckSquare className="w-5 h-5" />}
            title={`No ${flow} tasks`}
            description="Assign checklist items for documentation, setup, orientation, or handover."
          />
        ) : (
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-[#F6F8F7] border-b border-[#E1E7E3] text-[12px] font-medium text-[#6B7971]">
                <th className="py-2.5 px-5">Task</th>
                <th className="py-2.5 px-4">Employee</th>
                <th className="py-2.5 px-4">Category</th>
                <th className="py-2.5 px-4">Due date</th>
                <th className="py-2.5 px-5 text-right">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E1E7E3] text-[13px]">
              {tasks.map((t) => (
                <tr key={t.id} className="hover:bg-[#F9FBFA]">
                  <td className="py-3 px-5">
                    <div className={`font-medium ${t.status === 'completed' ? 'line-through text-[#6B7971]' : 'text-[#263C33]'}`}>
                      {t.title}
                    </div>
                    {t.notes && <div className="text-[12px] text-[#6B7971]">{t.notes}</div>}
                  </td>
                  <td className="py-3 px-4 text-[#263C33] whitespace-nowrap">{t.employeeName}</td>
                  <td className="py-3 px-4 text-[#6B7971] whitespace-nowrap">{t.category}</td>
                  <td className="py-3 px-4 font-mono text-[12px] text-[#6B7971] tabular-nums whitespace-nowrap">{t.dueDate}</td>
                  <td className="py-3 px-5 text-right whitespace-nowrap">
                    <select
                      value={t.status}
                      onChange={(e) => updateStatus(t, e.target.value as 'pending' | 'in_progress' | 'completed')}
                      className="text-[12px] px-2 py-1 bg-white border border-[#E1E7E3] rounded-md cursor-pointer"
                      aria-label={`Update status for ${t.title}`}
                    >
                      <option value="pending">Pending</option>
                      <option value="in_progress">In progress</option>
                      <option value="completed">Completed</option>
                    </select>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </Card>

      <Modal open={open} onClose={() => setOpen(false)} title={`Add ${flow} task`}>
        <form onSubmit={createTask} className="space-y-4">
          <Field label="Employee">
            <select required className={inputClass} value={form.employeeId} onChange={(e) => setForm({ ...form, employeeId: e.target.value })}>
              <option value="">Select employee</option>
              {employees.map((e) => <option key={e.id} value={e.id}>{e.fullName}</option>)}
            </select>
          </Field>
          <Field label="Task title">
            <input required className={inputClass} value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} />
          </Field>
          <div className="grid grid-cols-2 gap-4">
            <Field label="Category">
              <select className={inputClass} value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value })}>
                {flow === 'onboarding' ? (
                  <><option>Documentation</option><option>Setup</option><option>Orientation</option><option>Training</option></>
                ) : (
                  <><option>Handover</option><option>Access Revocation</option><option>Assets</option><option>Exit Interview</option></>
                )}
              </select>
            </Field>
            <Field label="Due date">
              <input required type="date" className={inputClass} value={form.dueDate} onChange={(e) => setForm({ ...form, dueDate: e.target.value })} />
            </Field>
          </div>
          <Field label="Notes (optional)">
            <textarea rows={2} className={inputClass} value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} />
          </Field>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="secondary" onClick={() => setOpen(false)}>Cancel</Button>
            <Button type="submit">Add task</Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
void StatusText;
