import React, { useCallback, useEffect, useState } from 'react';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { Calendar, Check, Clock, X } from 'lucide-react';
import { Avatar, Button, Card, PageHeader, StatusText } from '../ui/Primitives.tsx';
import { authFetch } from '../../lib/firebase.ts';
import type { ModuleKey, OrgMembership } from '../../types.ts';

interface DashboardPayload {
  metrics: {
    totalWorkforce: number;
    recentGrowth: number;
    attendanceRate: number;
    onLeaveToday: number;
    pendingApprovals: number;
    activeDepartments: number;
    openPositions: number;
  };
  departments: Array<{ id: string; name: string }>;
  workforceGrowth: Array<{ month: string; headcount: number }>;
  departmentDistribution: Array<{ name: string; count: number }>;
  attendanceTrends: Array<{ date: string; present: number; late: number; leave: number }>;
  recruitmentPipeline: Array<{ stage: string; count: number }>;
  pendingLeaves: Array<{ id: string; employeeName: string; leaveType: string; startDate: string; endDate: string; daysCount: string; reason: string }>;
  pendingCorrections: Array<{ id: string; employeeName: string; date: string; reason: string }>;
  recentJoiners: Array<{ id: string; fullName: string; avatarUrl: string | null; departmentName: string | null; designationTitle: string | null; joiningDate: string }>;
  upcomingHolidays: Array<{ id: string; name: string; date: string; location: string; isOptional: boolean }>;
  recentAnnouncements: Array<{ id: string; title: string; body: string; authorName: string; publishedAt: string }>;
  selfService: {
    todayAttendance: { checkInAt: string | null; checkOutAt: string | null; workMinutes: number; status: string } | null;
    leaveBalances: Array<{ id: string; leaveTypeName: string; allocatedDays: string; usedDays: string }>;
    onboardingTasks: Array<{ id: string; title: string; status: string; dueDate: string }>;
    goals: Array<{ id: string; title: string; progress: number; status: string }>;
  } | null;
}

export function OverviewModule({
  activeOrg,
  onNavigate,
  onToast,
}: {
  activeOrg: OrgMembership;
  onNavigate: (mod: ModuleKey) => void;
  onToast: (type: 'success' | 'error' | 'info', text: string) => void;
}) {
  const [data, setData] = useState<DashboardPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [departmentId, setDepartmentId] = useState('');
  const [days, setDays] = useState('14');
  const [clockBusy, setClockBusy] = useState(false);

  const canApprove =
    ['owner', 'admin', 'hr_admin', 'manager'].includes(activeOrg.roleKey) ||
    activeOrg.permissionKeys.includes('leave.approve');

  const fetchDashboard = useCallback(async () => {
    setLoading(true);
    try {
      const qs = new URLSearchParams({ days });
      if (departmentId) qs.set('departmentId', departmentId);
      const res = await authFetch(`/api/dashboard?${qs.toString()}`);
      if (!res.ok) throw new Error('Unable to load dashboard.');
      setData(await res.json());
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Dashboard failed to load.');
    } finally {
      setLoading(false);
    }
  }, [days, departmentId, onToast]);

  useEffect(() => {
    fetchDashboard();
  }, [fetchDashboard]);

  const handleClock = async (action: 'check-in' | 'check-out') => {
    setClockBusy(true);
    try {
      const res = await authFetch(`/api/attendance/${action}`, { method: 'POST' });
      const body = await res.json();
      if (!res.ok) throw new Error(body.error || 'Action failed.');
      onToast('success', action === 'check-in' ? 'Checked in successfully.' : 'Checked out successfully.');
      fetchDashboard();
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Attendance action failed.');
    } finally {
      setClockBusy(false);
    }
  };

  const reviewLeave = async (id: string, decision: 'approved' | 'rejected') => {
    try {
      const res = await authFetch(`/api/leave/requests/${id}/review`, {
        method: 'PATCH',
        body: JSON.stringify({ decision, comment: `Reviewed from dashboard` }),
      });
      const body = await res.json();
      if (!res.ok) throw new Error(body.error || 'Review failed.');
      onToast('success', `Leave request ${decision}.`);
      fetchDashboard();
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Could not review leave request.');
    }
  };

  if (loading && !data) {
    return (
      <div className="space-y-6 animate-pulse">
        <div className="h-10 w-64 rounded bg-[#E1E7E3]" />
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          {Array.from({ length: 4 }).map((_, i) => (
            <div key={i} className="h-24 rounded-[10px] bg-white border border-[#E1E7E3]" />
          ))}
        </div>
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          <div className="h-64 rounded-[10px] bg-white border border-[#E1E7E3]" />
          <div className="h-64 rounded-[10px] bg-white border border-[#E1E7E3]" />
        </div>
      </div>
    );
  }

  if (!data) return null;
  const { metrics } = data;
  const todayAtt = data.selfService?.todayAttendance;

  return (
    <div>
      <PageHeader
        title="Overview"
        subtitle={`Live workforce summary for ${activeOrg.name}`}
        actions={
          <>
            <select
              value={departmentId}
              onChange={(e) => setDepartmentId(e.target.value)}
              className="px-3 py-1.5 text-[12.5px] bg-white border border-[#E1E7E3] rounded-lg text-[#263C33]"
              aria-label="Filter by department"
            >
              <option value="">All departments</option>
              {data.departments.map((d) => (
                <option key={d.id} value={d.id}>{d.name}</option>
              ))}
            </select>
            <select
              value={days}
              onChange={(e) => setDays(e.target.value)}
              className="px-3 py-1.5 text-[12.5px] bg-white border border-[#E1E7E3] rounded-lg text-[#263C33]"
              aria-label="Select date range"
            >
              <option value="7">Last 7 days</option>
              <option value="14">Last 14 days</option>
              <option value="30">Last 30 days</option>
              <option value="90">Last 90 days</option>
            </select>
          </>
        }
      />

      {/* Self-service quick attendance bar */}
      {data.selfService && (
        <Card className="p-4 mb-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-lg bg-[#DCE8DE] text-[#385E4D] flex items-center justify-center shrink-0">
              <Clock className="w-4 h-4" />
            </div>
            <div>
              <div className="text-[13.5px] font-semibold text-[#263C33]">Today’s attendance</div>
              <div className="text-[12.5px] text-[#6B7971] tabular-nums">
                {todayAtt?.checkInAt
                  ? `Checked in ${new Date(todayAtt.checkInAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}${
                      todayAtt.checkOutAt
                        ? ` · Out ${new Date(todayAtt.checkOutAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })} (${(todayAtt.workMinutes / 60).toFixed(1)}h)`
                        : ' · Shift active'
                    }`
                  : 'You have not checked in yet today.'}
              </div>
            </div>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            {!todayAtt?.checkInAt && (
              <Button size="sm" loading={clockBusy} onClick={() => handleClock('check-in')}>
                Check in
              </Button>
            )}
            {todayAtt?.checkInAt && !todayAtt.checkOutAt && (
              <Button size="sm" variant="secondary" loading={clockBusy} onClick={() => handleClock('check-out')}>
                Check out
              </Button>
            )}
            <Button size="sm" variant="ghost" onClick={() => onNavigate('timeoff')}>
              Request time off
            </Button>
          </div>
        </Card>
      )}

      {/* Primary KPI Grid */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 mb-6">
        {[
          { label: 'Total workforce', value: metrics.totalWorkforce, note: `+${metrics.recentGrowth} in last 90 days`, onClick: () => onNavigate('people') },
          { label: 'Attendance rate', value: `${metrics.attendanceRate}%`, note: `${days}-day window`, onClick: () => onNavigate('attendance') },
          { label: 'Pending approvals', value: metrics.pendingApprovals, note: `${metrics.onLeaveToday} on leave today`, onClick: () => onNavigate('timeoff') },
          { label: 'Open positions', value: metrics.openPositions, note: `${metrics.activeDepartments} active departments`, onClick: () => onNavigate('recruitment') },
        ].map((kpi) => (
          <button
            key={kpi.label}
            onClick={kpi.onClick}
            className="text-left bg-white border border-[#E1E7E3] rounded-[10px] p-5 hover:border-[#719980] transition-colors cursor-pointer"
          >
            <div className="text-[12.5px] font-medium text-[#6B7971]">{kpi.label}</div>
            <div className="text-[28px] leading-tight font-semibold tracking-[-0.02em] text-[#263C33] mt-1.5 tabular-nums">
              {kpi.value}
            </div>
            <div className="text-[12px] text-[#6B7971] mt-1">{kpi.note}</div>
          </button>
        ))}
      </div>

      {/* Charts Row */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 mb-6">
        <Card className="p-5 lg:col-span-7">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h2 className="text-[15.5px] font-semibold text-[#263C33]">Attendance trends</h2>
              <p className="text-[12px] text-[#6B7971]">Daily present, late, and leave counts</p>
            </div>
          </div>
          <div className="h-[240px] w-full">
            {data.attendanceTrends.length > 0 ? (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={data.attendanceTrends} barSize={18}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#E1E7E3" vertical={false} />
                  <XAxis dataKey="date" tick={{ fill: '#6B7971', fontSize: 11 }} axisLine={false} tickLine={false} />
                  <YAxis tick={{ fill: '#6B7971', fontSize: 11 }} axisLine={false} tickLine={false} allowDecimals={false} />
                  <Tooltip contentStyle={{ borderRadius: 8, border: '1px solid #E1E7E3', fontSize: 12 }} />
                  <Bar dataKey="present" name="Present" stackId="a" fill="#385E4D" radius={[0, 0, 0, 0]} />
                  <Bar dataKey="late" name="Late" stackId="a" fill="#B9873C" />
                  <Bar dataKey="leave" name="On leave" stackId="a" fill="#DCE8DE" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            ) : (
              <div className="h-full flex items-center justify-center text-[13px] text-[#6B7971]">
                No attendance logs recorded in this period yet.
              </div>
            )}
          </div>
        </Card>

        <Card className="p-5 lg:col-span-5">
          <div className="mb-4">
            <h2 className="text-[15.5px] font-semibold text-[#263C33]">Department distribution</h2>
            <p className="text-[12px] text-[#6B7971]">Active employees by department</p>
          </div>
          <div className="h-[240px] w-full">
            {data.departmentDistribution.length > 0 ? (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={data.departmentDistribution} layout="vertical" barSize={16} margin={{ left: 10 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#E1E7E3" horizontal={false} />
                  <XAxis type="number" tick={{ fill: '#6B7971', fontSize: 11 }} axisLine={false} tickLine={false} allowDecimals={false} />
                  <YAxis type="category" dataKey="name" width={105} tick={{ fill: '#263C33', fontSize: 12 }} axisLine={false} tickLine={false} />
                  <Tooltip contentStyle={{ borderRadius: 8, border: '1px solid #E1E7E3', fontSize: 12 }} />
                  <Bar dataKey="count" name="Employees" fill="#719980" radius={[0, 4, 4, 0]} />
                </BarChart>
              </ResponsiveContainer>
            ) : (
              <div className="h-full flex items-center justify-center text-[13px] text-[#6B7971]">
                Add departments and employees to view distribution.
              </div>
            )}
          </div>
        </Card>
      </div>

      {/* Workforce Growth + Recruitment Pipeline */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 mb-6">
        <Card className="p-5 lg:col-span-7">
          <div className="mb-4">
            <h2 className="text-[15.5px] font-semibold text-[#263C33]">Workforce growth</h2>
            <p className="text-[12px] text-[#6B7971]">Cumulative headcount by joining month</p>
          </div>
          <div className="h-[210px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={data.workforceGrowth}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E1E7E3" vertical={false} />
                <XAxis dataKey="month" tick={{ fill: '#6B7971', fontSize: 11 }} axisLine={false} tickLine={false} />
                <YAxis tick={{ fill: '#6B7971', fontSize: 11 }} axisLine={false} tickLine={false} allowDecimals={false} />
                <Tooltip contentStyle={{ borderRadius: 8, border: '1px solid #E1E7E3', fontSize: 12 }} />
                <Area type="monotone" dataKey="headcount" name="Headcount" stroke="#385E4D" strokeWidth={2} fill="#DCE8DE" fillOpacity={0.65} />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </Card>

        <Card className="p-5 lg:col-span-5">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h2 className="text-[15.5px] font-semibold text-[#263C33]">Recruitment pipeline</h2>
              <p className="text-[12px] text-[#6B7971]">Candidates by active hiring stage</p>
            </div>
            {canApprove && (
              <button onClick={() => onNavigate('recruitment')} className="text-[12px] font-medium text-[#385E4D] hover:underline cursor-pointer">
                View board
              </button>
            )}
          </div>
          <div className="space-y-3.5 pt-1">
            {(() => {
              const max = Math.max(1, ...data.recruitmentPipeline.map((p) => p.count));
              return data.recruitmentPipeline.map((p) => (
                <div key={p.stage} className="space-y-1">
                  <div className="flex justify-between text-[12.5px]">
                    <span className="capitalize text-[#263C33] font-medium">{p.stage}</span>
                    <span className="font-mono text-[#6B7971] tabular-nums">{p.count}</span>
                  </div>
                  <div className="h-2 w-full rounded bg-[#EDF2EF] overflow-hidden">
                    <div
                      className="h-full bg-[#385E4D] rounded transition-all"
                      style={{ width: `${Math.round((p.count / max) * 100)}%` }}
                    />
                  </div>
                </div>
              ));
            })()}
          </div>
        </Card>
      </div>

      {/* Bottom Operational Lists */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* Pending Approvals */}
        <Card className="lg:col-span-5 overflow-hidden">
          <div className="px-5 py-4 border-b border-[#E1E7E3] flex items-center justify-between">
            <h2 className="text-[15.5px] font-semibold text-[#263C33]">Pending approvals</h2>
            <span className="text-[12px] text-[#6B7971] tabular-nums">
              {data.pendingLeaves.length + data.pendingCorrections.length} open
            </span>
          </div>
          <div className="divide-y divide-[#E1E7E3]">
            {data.pendingLeaves.length === 0 && data.pendingCorrections.length === 0 ? (
              <div className="px-5 py-8 text-center text-[13px] text-[#6B7971]">No pending approvals right now.</div>
            ) : (
              <>
                {data.pendingLeaves.map((lr) => (
                  <div key={lr.id} className="px-5 py-3.5 flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <div className="text-[13px] font-medium text-[#263C33]">{lr.employeeName}</div>
                      <div className="text-[12px] text-[#6B7971] tabular-nums">
                        {lr.leaveType} · {lr.startDate} to {lr.endDate} ({lr.daysCount}d)
                      </div>
                    </div>
                    {canApprove && (
                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          onClick={() => reviewLeave(lr.id, 'approved')}
                          className="p-1.5 rounded-md border border-[#E1E7E3] text-[#43865F] hover:bg-[#EDF7F0] cursor-pointer"
                          title="Approve leave"
                          aria-label={`Approve ${lr.employeeName}`}
                        >
                          <Check className="w-3.5 h-3.5" />
                        </button>
                        <button
                          onClick={() => reviewLeave(lr.id, 'rejected')}
                          className="p-1.5 rounded-md border border-[#E1E7E3] text-[#B95656] hover:bg-[#FDF4F4] cursor-pointer"
                          title="Reject leave"
                          aria-label={`Reject ${lr.employeeName}`}
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    )}
                  </div>
                ))}
                {data.pendingCorrections.map((c) => (
                  <div key={c.id} className="px-5 py-3.5 flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <div className="text-[13px] font-medium text-[#263C33]">{c.employeeName}</div>
                      <div className="text-[12px] text-[#6B7971] tabular-nums">Attendance correction · {c.date}</div>
                    </div>
                    <button
                      onClick={() => onNavigate('attendance')}
                      className="text-[12px] font-medium text-[#385E4D] hover:underline shrink-0 cursor-pointer"
                    >
                      Review
                    </button>
                  </div>
                ))}
              </>
            )}
          </div>
        </Card>

        {/* Recent Joiners */}
        <Card className="lg:col-span-4 overflow-hidden">
          <div className="px-5 py-4 border-b border-[#E1E7E3] flex items-center justify-between">
            <h2 className="text-[15.5px] font-semibold text-[#263C33]">Recent joiners</h2>
            <button onClick={() => onNavigate('people')} className="text-[12px] font-medium text-[#385E4D] hover:underline cursor-pointer">
              Directory
            </button>
          </div>
          <div className="divide-y divide-[#E1E7E3]">
            {data.recentJoiners.map((emp) => (
              <div key={emp.id} className="px-5 py-3 flex items-center gap-3">
                <Avatar name={emp.fullName} src={emp.avatarUrl} size="sm" />
                <div className="min-w-0 flex-1">
                  <div className="text-[13px] font-medium text-[#263C33] truncate">{emp.fullName}</div>
                  <div className="text-[12px] text-[#6B7971] truncate">
                    {emp.designationTitle ?? 'Team Member'} · {emp.departmentName ?? 'General'}
                  </div>
                </div>
                <span className="text-[11.5px] text-[#6B7971] font-mono tabular-nums shrink-0">{emp.joiningDate}</span>
              </div>
            ))}
          </div>
        </Card>

        {/* Upcoming Holidays & Announcements */}
        <Card className="lg:col-span-3 overflow-hidden">
          <div className="px-5 py-4 border-b border-[#E1E7E3]">
            <h2 className="text-[15.5px] font-semibold text-[#263C33]">Upcoming holidays</h2>
          </div>
          <div className="divide-y divide-[#E1E7E3]">
            {data.upcomingHolidays.length === 0 ? (
              <div className="px-5 py-6 text-[12.5px] text-[#6B7971]">No upcoming holidays scheduled.</div>
            ) : (
              data.upcomingHolidays.map((h) => (
                <div key={h.id} className="px-5 py-3 flex items-start gap-2.5">
                  <Calendar className="w-3.5 h-3.5 text-[#385E4D] mt-0.5 shrink-0" />
                  <div className="min-w-0">
                    <div className="text-[13px] font-medium text-[#263C33]">{h.name}</div>
                    <div className="text-[11.5px] text-[#6B7971] tabular-nums">
                      {h.date} · {h.location}
                    </div>
                  </div>
                </div>
              ))
            )}
          </div>
          {data.selfService && data.selfService.leaveBalances.length > 0 && (
            <div className="px-5 py-3.5 border-t border-[#E1E7E3] bg-[#F6F8F7]">
              <div className="text-[12px] font-semibold text-[#263C33] mb-2">Your leave balances</div>
              <div className="space-y-1 text-[12px]">
                {data.selfService.leaveBalances.slice(0, 3).map((b) => (
                  <div key={b.id} className="flex justify-between">
                    <span className="text-[#6B7971]">{b.leaveTypeName}</span>
                    <span className="font-mono text-[#263C33] tabular-nums">
                      {(Number(b.allocatedDays) - Number(b.usedDays)).toFixed(1)} left
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </Card>
      </div>
    </div>
  );
}
void StatusText;
