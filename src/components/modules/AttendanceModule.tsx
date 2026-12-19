import React, { useCallback, useEffect, useState } from 'react';
import { Check, Clock, Plus, X } from 'lucide-react';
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

interface AttRecord {
  id: string;
  employeeName: string;
  employeeCode: string;
  departmentName: string | null;
  date: string;
  checkInAt: string | null;
  checkOutAt: string | null;
  status: string;
  workMinutes: number;
  lateMinutes: number;
}

interface AttCorrection {
  id: string;
  employeeName: string;
  date: string;
  requestedCheckIn: string;
  requestedCheckOut: string;
  reason: string;
  status: string;
}

export function AttendanceModule({
  activeOrg,
  onToast,
}: {
  activeOrg: OrgMembership;
  onToast: (type: 'success' | 'error' | 'info', text: string) => void;
}) {
  const canManage =
    ['owner', 'admin', 'hr_admin', 'manager'].includes(activeOrg.roleKey) ||
    activeOrg.permissionKeys.includes('attendance.manage');

  const [month, setMonth] = useState(() => new Date().toISOString().slice(0, 7));
  const [records, setRecords] = useState<AttRecord[]>([]);
  const [corrections, setCorrections] = useState<AttCorrection[]>([]);
  const [todayRecord, setTodayRecord] = useState<AttRecord | null>(null);
  const [deptSummary, setDeptSummary] = useState<Array<{ department: string; present: number; late: number; leave: number; total: number }>>([]);
  const [loading, setLoading] = useState(true);
  const [tab, setTab] = useState<'records' | 'corrections' | 'departments'>('records');
  const [clockBusy, setClockBusy] = useState(false);

  const [corrOpen, setCorrOpen] = useState(false);
  const [corrForm, setCorrForm] = useState({
    date: new Date().toISOString().slice(0, 10),
    requestedCheckIn: '09:00',
    requestedCheckOut: '18:00',
    reason: '',
  });

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await authFetch(`/api/attendance?month=${month}`);
      if (!res.ok) throw new Error('Unable to load attendance.');
      const data = await res.json();
      setRecords(data.records || []);
      setCorrections(data.corrections || []);
      setTodayRecord(data.todayRecord || null);
      setDeptSummary(data.departmentSummary || []);
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Failed to load attendance.');
    } finally {
      setLoading(false);
    }
  }, [month, onToast]);

  useEffect(() => {
    load();
  }, [load]);

  const handleClock = async (action: 'check-in' | 'check-out') => {
    setClockBusy(true);
    try {
      const res = await authFetch(`/api/attendance/${action}`, { method: 'POST' });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Action failed.');
      onToast('success', action === 'check-in' ? 'Checked in (server timestamp recorded).' : 'Checked out successfully.');
      load();
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Failed to record attendance.');
    } finally {
      setClockBusy(false);
    }
  };

  const submitCorrection = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await authFetch('/api/attendance/corrections', {
      method: 'POST',
      body: JSON.stringify(corrForm),
    });
    const data = await res.json();
    if (!res.ok) {
      onToast('error', data.error || 'Could not submit request.');
      return;
    }
    onToast('success', 'Correction request submitted.');
    setCorrOpen(false);
    setCorrForm({ ...corrForm, reason: '' });
    load();
  };

  const reviewCorrection = async (id: string, decision: 'approved' | 'rejected') => {
    const res = await authFetch(`/api/attendance/corrections/${id}/review`, {
      method: 'PATCH',
      body: JSON.stringify({ decision, comment: '' }),
    });
    if (!res.ok) {
      onToast('error', 'Could not update correction.');
      return;
    }
    onToast('success', `Correction ${decision}.`);
    load();
  };

  return (
    <div>
      <PageHeader
        title="Attendance"
        subtitle="Server-authoritative daily check-ins, work duration, and correction workflows"
        actions={
          <>
            <input
              type="month"
              value={month}
              onChange={(e) => setMonth(e.target.value)}
              className="px-3 py-1.5 text-[12.5px] bg-white border border-[#E1E7E3] rounded-lg font-mono"
              aria-label="Filter month"
            />
            <Button variant="secondary" size="sm" onClick={() => setCorrOpen(true)}>
              <Plus className="w-3.5 h-3.5" />
              Request correction
            </Button>
          </>
        }
      />

      {/* Check-in / Check-out Panel */}
      <Card className="p-5 mb-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-center gap-3.5">
          <div className="w-10 h-10 rounded-lg bg-[#DCE8DE] text-[#385E4D] flex items-center justify-center shrink-0">
            <Clock className="w-5 h-5" />
          </div>
          <div>
            <div className="text-[14px] font-semibold text-[#263C33]">Daily check-in</div>
            <div className="text-[12.5px] text-[#6B7971] tabular-nums mt-0.5">
              {todayRecord?.checkInAt
                ? `In: ${new Date(todayRecord.checkInAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}${
                    todayRecord.checkOutAt
                      ? ` · Out: ${new Date(todayRecord.checkOutAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })} · Duration ${(todayRecord.workMinutes / 60).toFixed(2)}h`
                      : ' · Currently checked in'
                  }`
                : 'Ready to begin your shift. Timestamps are recorded by the server.'}
            </div>
          </div>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          {!todayRecord?.checkInAt && (
            <Button loading={clockBusy} onClick={() => handleClock('check-in')}>
              Check in
            </Button>
          )}
          {todayRecord?.checkInAt && !todayRecord.checkOutAt && (
            <Button variant="secondary" loading={clockBusy} onClick={() => handleClock('check-out')}>
              Check out
            </Button>
          )}
          {todayRecord?.checkOutAt && <StatusText status="completed" />}
        </div>
      </Card>

      {/* Tabs */}
      <div className="flex items-center gap-1 p-1 bg-white border border-[#E1E7E3] rounded-lg w-fit mb-5">
        {[
          { id: 'records', label: `Monthly logs (${records.length})` },
          { id: 'corrections', label: `Corrections (${corrections.filter((c) => c.status === 'pending').length})` },
          { id: 'departments', label: 'Department summary' },
        ].map((t) => (
          <button
            key={t.id}
            onClick={() => setTab(t.id as typeof tab)}
            className={`px-3 py-1.5 text-[12.5px] font-medium rounded-md whitespace-nowrap cursor-pointer ${
              tab === t.id ? 'bg-[#DCE8DE] text-[#263C33]' : 'text-[#6B7971] hover:text-[#263C33]'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      <Card className="overflow-hidden">
        {loading ? (
          <SkeletonRows rows={6} />
        ) : tab === 'records' ? (
          records.length === 0 ? (
            <EmptyState icon={<Clock className="w-5 h-5" />} title="No attendance records" description="Check in above or switch months to inspect prior attendance logs." />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="bg-[#F6F8F7] border-b border-[#E1E7E3] text-[12px] font-medium text-[#6B7971]">
                    <th className="py-2.5 px-5">Date</th>
                    <th className="py-2.5 px-4">Employee</th>
                    <th className="py-2.5 px-4">Department</th>
                    <th className="py-2.5 px-4">Check in</th>
                    <th className="py-2.5 px-4">Check out</th>
                    <th className="py-2.5 px-4 text-right">Hours</th>
                    <th className="py-2.5 px-5">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E1E7E3] text-[13px]">
                  {records.slice(0, 60).map((r) => (
                    <tr key={r.id} className="hover:bg-[#F9FBFA]">
                      <td className="py-2.5 px-5 font-mono text-[12px] tabular-nums whitespace-nowrap">{r.date}</td>
                      <td className="py-2.5 px-4 font-medium text-[#263C33] whitespace-nowrap">{r.employeeName}</td>
                      <td className="py-2.5 px-4 text-[#6B7971] whitespace-nowrap">{r.departmentName ?? '—'}</td>
                      <td className="py-2.5 px-4 font-mono text-[12px] text-[#6B7971] tabular-nums">
                        {r.checkInAt ? new Date(r.checkInAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : '—'}
                      </td>
                      <td className="py-2.5 px-4 font-mono text-[12px] text-[#6B7971] tabular-nums">
                        {r.checkOutAt ? new Date(r.checkOutAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : '—'}
                      </td>
                      <td className="py-2.5 px-4 text-right font-mono text-[12px] tabular-nums">
                        {r.workMinutes > 0 ? (r.workMinutes / 60).toFixed(1) : '—'}
                      </td>
                      <td className="py-2.5 px-5"><StatusText status={r.status} /></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )
        ) : tab === 'corrections' ? (
          corrections.length === 0 ? (
            <EmptyState icon={<Clock className="w-5 h-5" />} title="No correction requests" description="Submit a correction if you missed a check-in or check-out." />
          ) : (
            <div className="divide-y divide-[#E1E7E3]">
              {corrections.map((c) => (
                <div key={c.id} className="p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                  <div>
                    <div className="text-[13.5px] font-semibold text-[#263C33]">
                      {c.employeeName} · <span className="font-mono text-[12.5px] font-normal">{c.date}</span>
                    </div>
                    <div className="text-[12.5px] text-[#6B7971] mt-0.5 tabular-nums">
                      Requested: {c.requestedCheckIn} – {c.requestedCheckOut}
                    </div>
                    <p className="text-[13px] text-[#263C33] mt-1">{c.reason}</p>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <StatusText status={c.status} />
                    {canManage && c.status === 'pending' && (
                      <>
                        <Button size="sm" variant="secondary" onClick={() => reviewCorrection(c.id, 'approved')}>
                          <Check className="w-3.5 h-3.5 text-[#43865F]" />
                          Approve
                        </Button>
                        <Button size="sm" variant="secondary" onClick={() => reviewCorrection(c.id, 'rejected')}>
                          <X className="w-3.5 h-3.5 text-[#B95656]" />
                          Reject
                        </Button>
                      </>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )
        ) : (
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-[#F6F8F7] border-b border-[#E1E7E3] text-[12px] font-medium text-[#6B7971]">
                <th className="py-2.5 px-5">Department</th>
                <th className="py-2.5 px-5 text-right">Present</th>
                <th className="py-2.5 px-5 text-right">Late</th>
                <th className="py-2.5 px-5 text-right">On leave</th>
                <th className="py-2.5 px-5 text-right">On-time rate</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E1E7E3] text-[13px]">
              {deptSummary.map((d) => (
                <tr key={d.department}>
                  <td className="py-3 px-5 font-medium text-[#263C33]">{d.department}</td>
                  <td className="py-3 px-5 text-right font-mono tabular-nums">{d.present}</td>
                  <td className="py-3 px-5 text-right font-mono tabular-nums">{d.late}</td>
                  <td className="py-3 px-5 text-right font-mono tabular-nums">{d.leave}</td>
                  <td className="py-3 px-5 text-right font-mono tabular-nums">
                    {d.total > 0 ? `${Math.round((d.present / d.total) * 100)}%` : '—'}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </Card>

      <Modal open={corrOpen} onClose={() => setCorrOpen(false)} title="Request attendance correction" subtitle="Submitted corrections are reviewed by your manager.">
        <form onSubmit={submitCorrection} className="space-y-4">
          <Field label="Date">
            <input required type="date" className={inputClass} value={corrForm.date} onChange={(e) => setCorrForm({ ...corrForm, date: e.target.value })} />
          </Field>
          <div className="grid grid-cols-2 gap-4">
            <Field label="Check-in time">
              <input required type="time" className={inputClass} value={corrForm.requestedCheckIn} onChange={(e) => setCorrForm({ ...corrForm, requestedCheckIn: e.target.value })} />
            </Field>
            <Field label="Check-out time">
              <input required type="time" className={inputClass} value={corrForm.requestedCheckOut} onChange={(e) => setCorrForm({ ...corrForm, requestedCheckOut: e.target.value })} />
            </Field>
          </div>
          <Field label="Reason for adjustment">
            <textarea required rows={3} className={inputClass} value={corrForm.reason} onChange={(e) => setCorrForm({ ...corrForm, reason: e.target.value })} />
          </Field>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="secondary" onClick={() => setCorrOpen(false)}>Cancel</Button>
            <Button type="submit">Submit request</Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
