import React, { useCallback, useEffect, useState } from 'react';
import { CalendarClock, Check, Plus, X } from 'lucide-react';
import {
  Button,
  Card,
  EmptyState,
  Field,
  Modal,
  PageHeader,
  SkeletonRows,
  StatusText,
  inputClass,
} from '../ui/Primitives.tsx';
import { authFetch } from '../../lib/firebase.ts';
import type { OrgMembership } from '../../types.ts';

interface LeaveType {
  id: string;
  name: string;
  code: string;
  annualAllowance: string;
  isPaid: boolean;
  requiresDocument: boolean;
}

interface LeaveBalance {
  id: string;
  leaveTypeId: string;
  leaveTypeName: string;
  allocatedDays: string;
  usedDays: string;
}

interface LeaveRequest {
  id: string;
  employeeName: string;
  departmentName: string | null;
  leaveTypeName: string;
  startDate: string;
  endDate: string;
  daysCount: string;
  reason: string;
  status: string;
  reviewComment: string;
}

export function TimeOffModule({
  activeOrg,
  onToast,
}: {
  activeOrg: OrgMembership;
  onToast: (type: 'success' | 'error' | 'info', text: string) => void;
}) {
  const canApprove =
    ['owner', 'admin', 'hr_admin', 'manager'].includes(activeOrg.roleKey) ||
    activeOrg.permissionKeys.includes('leave.approve');
  const canConfigure =
    ['owner', 'admin', 'hr_admin'].includes(activeOrg.roleKey) ||
    activeOrg.permissionKeys.includes('leave.configure');

  const [leaveTypes, setLeaveTypes] = useState<LeaveType[]>([]);
  const [balances, setBalances] = useState<LeaveBalance[]>([]);
  const [requests, setRequests] = useState<LeaveRequest[]>([]);
  const [loading, setLoading] = useState(true);
  const [tab, setTab] = useState<'requests' | 'policies'>('requests');
  const [applyOpen, setApplyOpen] = useState(false);
  const [policyOpen, setPolicyOpen] = useState(false);
  const [reviewTarget, setReviewTarget] = useState<{ req: LeaveRequest; decision: 'approved' | 'rejected' } | null>(null);
  const [comment, setComment] = useState('');

  const [form, setForm] = useState({
    leaveTypeId: '',
    startDate: new Date().toISOString().slice(0, 10),
    endDate: new Date().toISOString().slice(0, 10),
    reason: '',
  });
  const [policyForm, setPolicyForm] = useState({ name: '', code: '', annualAllowance: '10', isPaid: true });

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await authFetch('/api/leave/overview');
      if (!res.ok) throw new Error('Unable to load leave records.');
      const data = await res.json();
      setLeaveTypes(data.leaveTypes || []);
      setBalances(data.balances || []);
      setRequests(data.requests || []);
      if (!form.leaveTypeId && data.leaveTypes?.length) {
        setForm((f) => ({ ...f, leaveTypeId: data.leaveTypes[0].id }));
      }
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Failed to load time off.');
    } finally {
      setLoading(false);
    }
  }, [onToast]);

  useEffect(() => {
    load();
  }, [load]);

  const submitLeave = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await authFetch('/api/leave/requests', {
      method: 'POST',
      body: JSON.stringify(form),
    });
    const data = await res.json();
    if (!res.ok) {
      onToast('error', data.error || 'Leave application failed.');
      return;
    }
    onToast('success', 'Leave request submitted.');
    setApplyOpen(false);
    setForm((f) => ({ ...f, reason: '' }));
    load();
  };

  const confirmReview = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!reviewTarget) return;
    const res = await authFetch(`/api/leave/requests/${reviewTarget.req.id}/review`, {
      method: 'PATCH',
      body: JSON.stringify({ decision: reviewTarget.decision, comment }),
    });
    const data = await res.json();
    if (!res.ok) {
      onToast('error', data.error || 'Review failed.');
      return;
    }
    onToast('success', `Leave request ${reviewTarget.decision}.`);
    setReviewTarget(null);
    setComment('');
    load();
  };

  const cancelLeave = async (id: string) => {
    const res = await authFetch(`/api/leave/requests/${id}/cancel`, { method: 'PATCH' });
    if (res.ok) {
      onToast('success', 'Request cancelled.');
      load();
    }
  };

  const submitPolicy = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await authFetch('/api/leave/types', {
      method: 'POST',
      body: JSON.stringify({ ...policyForm, annualAllowance: Number(policyForm.annualAllowance) }),
    });
    const data = await res.json();
    if (!res.ok) {
      onToast('error', data.error || 'Could not create leave type.');
      return;
    }
    onToast('success', 'Leave policy added.');
    setPolicyOpen(false);
    setPolicyForm({ name: '', code: '', annualAllowance: '10', isPaid: true });
    load();
  };

  return (
    <div>
      <PageHeader
        title="Time Off"
        subtitle="Leave balances, applications, and transactional approval workflows"
        actions={
          <>
            {canConfigure && tab === 'policies' && (
              <Button variant="secondary" size="sm" onClick={() => setPolicyOpen(true)}>
                <Plus className="w-3.5 h-3.5" />
                Add policy
              </Button>
            )}
            <Button size="sm" onClick={() => setApplyOpen(true)}>
              <Plus className="w-3.5 h-3.5" />
              Apply for leave
            </Button>
          </>
        }
      />

      {/* Balance Cards */}
      {balances.length > 0 && (
        <div className="grid grid-cols-2 lg:grid-cols-5 gap-4 mb-6">
          {balances.map((b) => {
            const avail = Number(b.allocatedDays) - Number(b.usedDays);
            return (
              <Card key={b.id} className="p-4">
                <div className="text-[12px] font-medium text-[#6B7971] truncate">{b.leaveTypeName}</div>
                <div className="text-[24px] font-semibold tracking-[-0.02em] text-[#263C33] mt-1 tabular-nums">
                  {avail.toFixed(1)}
                </div>
                <div className="text-[11.5px] text-[#6B7971] tabular-nums">
                  {b.usedDays} used of {b.allocatedDays} days
                </div>
              </Card>
            );
          })}
        </div>
      )}

      <div className="flex items-center gap-1 p-1 bg-white border border-[#E1E7E3] rounded-lg w-fit mb-5">
        <button
          onClick={() => setTab('requests')}
          className={`px-3 py-1.5 text-[12.5px] font-medium rounded-md cursor-pointer ${
            tab === 'requests' ? 'bg-[#DCE8DE] text-[#263C33]' : 'text-[#6B7971]'
          }`}
        >
          Leave requests ({requests.length})
        </button>
        <button
          onClick={() => setTab('policies')}
          className={`px-3 py-1.5 text-[12.5px] font-medium rounded-md cursor-pointer ${
            tab === 'policies' ? 'bg-[#DCE8DE] text-[#263C33]' : 'text-[#6B7971]'
          }`}
        >
          Leave policies ({leaveTypes.length})
        </button>
      </div>

      <Card className="overflow-hidden">
        {loading ? (
          <SkeletonRows rows={5} />
        ) : tab === 'requests' ? (
          requests.length === 0 ? (
            <EmptyState
              icon={<CalendarClock className="w-5 h-5" />}
              title="No leave requests yet"
              description="Submitted time-off requests will appear here for approval and tracking."
            />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="bg-[#F6F8F7] border-b border-[#E1E7E3] text-[12px] font-medium text-[#6B7971]">
                    <th className="py-2.5 px-5">Employee</th>
                    <th className="py-2.5 px-4">Type</th>
                    <th className="py-2.5 px-4">Dates</th>
                    <th className="py-2.5 px-4 text-right">Days</th>
                    <th className="py-2.5 px-4">Reason</th>
                    <th className="py-2.5 px-4">Status</th>
                    <th className="py-2.5 px-5 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E1E7E3] text-[13px]">
                  {requests.map((r) => (
                    <tr key={r.id} className="hover:bg-[#F9FBFA]">
                      <td className="py-3 px-5">
                        <div className="font-medium text-[#263C33]">{r.employeeName}</div>
                        <div className="text-[11.5px] text-[#6B7971]">{r.departmentName ?? '—'}</div>
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap">{r.leaveTypeName}</td>
                      <td className="py-3 px-4 font-mono text-[12px] text-[#6B7971] tabular-nums whitespace-nowrap">
                        {r.startDate} → {r.endDate}
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums">{r.daysCount}</td>
                      <td className="py-3 px-4 text-[#6B7971] max-w-[220px] truncate" title={r.reason}>{r.reason}</td>
                      <td className="py-3 px-4"><StatusText status={r.status} /></td>
                      <td className="py-3 px-5 text-right whitespace-nowrap">
                        {r.status === 'pending' && canApprove && (
                          <div className="inline-flex items-center gap-1.5">
                            <button
                              onClick={() => setReviewTarget({ req: r, decision: 'approved' })}
                              className="p-1.5 rounded border border-[#E1E7E3] text-[#43865F] hover:bg-[#EDF7F0] cursor-pointer"
                              aria-label="Approve"
                            >
                              <Check className="w-3.5 h-3.5" />
                            </button>
                            <button
                              onClick={() => setReviewTarget({ req: r, decision: 'rejected' })}
                              className="p-1.5 rounded border border-[#E1E7E3] text-[#B95656] hover:bg-[#FDF4F4] cursor-pointer"
                              aria-label="Reject"
                            >
                              <X className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        )}
                        {r.status === 'pending' && !canApprove && (
                          <button onClick={() => cancelLeave(r.id)} className="text-[12px] text-[#B95656] hover:underline cursor-pointer">
                            Cancel
                          </button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )
        ) : (
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-[#F6F8F7] border-b border-[#E1E7E3] text-[12px] font-medium text-[#6B7971]">
                <th className="py-2.5 px-5">Leave type</th>
                <th className="py-2.5 px-5">Code</th>
                <th className="py-2.5 px-5 text-right">Annual allowance</th>
                <th className="py-2.5 px-5">Compensation</th>
                <th className="py-2.5 px-5">Document required</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E1E7E3] text-[13px]">
              {leaveTypes.map((lt) => (
                <tr key={lt.id}>
                  <td className="py-3 px-5 font-medium text-[#263C33]">{lt.name}</td>
                  <td className="py-3 px-5 font-mono text-[12px] text-[#6B7971]">{lt.code}</td>
                  <td className="py-3 px-5 text-right font-mono tabular-nums">{lt.annualAllowance} days</td>
                  <td className="py-3 px-5 text-[#6B7971]">{lt.isPaid ? 'Paid' : 'Unpaid'}</td>
                  <td className="py-3 px-5 text-[#6B7971]">{lt.requiresDocument ? 'Yes' : 'No'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </Card>

      <Modal open={applyOpen} onClose={() => setApplyOpen(false)} title="Apply for time off" subtitle="Balances and overlapping dates are validated automatically.">
        <form onSubmit={submitLeave} className="space-y-4">
          <Field label="Leave type">
            <select required className={inputClass} value={form.leaveTypeId} onChange={(e) => setForm({ ...form, leaveTypeId: e.target.value })}>
              {leaveTypes.map((lt) => (
                <option key={lt.id} value={lt.id}>{lt.name}</option>
              ))}
            </select>
          </Field>
          <div className="grid grid-cols-2 gap-4">
            <Field label="Start date">
              <input required type="date" className={inputClass} value={form.startDate} onChange={(e) => setForm({ ...form, startDate: e.target.value })} />
            </Field>
            <Field label="End date">
              <input required type="date" className={inputClass} value={form.endDate} onChange={(e) => setForm({ ...form, endDate: e.target.value })} />
            </Field>
          </div>
          <Field label="Reason">
            <textarea required rows={3} className={inputClass} value={form.reason} onChange={(e) => setForm({ ...form, reason: e.target.value })} />
          </Field>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="secondary" onClick={() => setApplyOpen(false)}>Cancel</Button>
            <Button type="submit">Submit request</Button>
          </div>
        </form>
      </Modal>

      <Modal
        open={Boolean(reviewTarget)}
        onClose={() => setReviewTarget(null)}
        title={reviewTarget?.decision === 'approved' ? 'Approve leave request' : 'Reject leave request'}
        subtitle={reviewTarget ? `${reviewTarget.req.employeeName} · ${reviewTarget.req.daysCount} days` : ''}
      >
        <form onSubmit={confirmReview} className="space-y-4">
          <Field label="Reviewer comment (optional)">
            <textarea rows={3} className={inputClass} value={comment} onChange={(e) => setComment(e.target.value)} />
          </Field>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="secondary" onClick={() => setReviewTarget(null)}>Cancel</Button>
            <Button type="submit" variant={reviewTarget?.decision === 'rejected' ? 'danger' : 'primary'}>
              Confirm {reviewTarget?.decision}
            </Button>
          </div>
        </form>
      </Modal>

      <Modal open={policyOpen} onClose={() => setPolicyOpen(false)} title="Add leave policy">
        <form onSubmit={submitPolicy} className="space-y-4">
          <Field label="Name">
            <input required className={inputClass} value={policyForm.name} onChange={(e) => setPolicyForm({ ...policyForm, name: e.target.value })} />
          </Field>
          <div className="grid grid-cols-2 gap-4">
            <Field label="Code">
              <input required className={`${inputClass} uppercase font-mono`} value={policyForm.code} onChange={(e) => setPolicyForm({ ...policyForm, code: e.target.value })} />
            </Field>
            <Field label="Annual allowance (days)">
              <input required type="number" min={0} max={120} className={inputClass} value={policyForm.annualAllowance} onChange={(e) => setPolicyForm({ ...policyForm, annualAllowance: e.target.value })} />
            </Field>
          </div>
          <label className="inline-flex items-center gap-2 text-[13px]">
            <input type="checkbox" checked={policyForm.isPaid} onChange={(e) => setPolicyForm({ ...policyForm, isPaid: e.target.checked })} />
            Paid leave policy
          </label>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="secondary" onClick={() => setPolicyOpen(false)}>Cancel</Button>
            <Button type="submit">Save policy</Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
