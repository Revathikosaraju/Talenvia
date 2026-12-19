import React, { useCallback, useEffect, useState } from 'react';
import {
  Archive,
  Download,
  LayoutGrid,
  List,
  Plus,
  RotateCcw,
  Search,
  Upload,
  Users,
} from 'lucide-react';
import {
  Avatar,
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
import type { Department, Designation, EmployeeRow, OrgMembership } from '../../types.ts';

export function PeopleModule({
  activeOrg,
  onToast,
}: {
  activeOrg: OrgMembership;
  onToast: (type: 'success' | 'error' | 'info', text: string) => void;
}) {
  const canWrite =
    ['owner', 'admin', 'hr_admin'].includes(activeOrg.roleKey) ||
    activeOrg.permissionKeys.includes('employees.write');

  const [employees, setEmployees] = useState<EmployeeRow[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [viewMode, setViewMode] = useState<'table' | 'cards'>('table');
  const [search, setSearch] = useState('');
  const [departmentFilter, setDepartmentFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [sortBy, setSortBy] = useState<'joiningDate' | 'fullName' | 'employeeCode'>('joiningDate');
  const [departments, setDepartments] = useState<Department[]>([]);
  const [designations, setDesignations] = useState<Designation[]>([]);

  const [createOpen, setCreateOpen] = useState(false);
  const [editTarget, setEditTarget] = useState<EmployeeRow | null>(null);
  const [detailId, setDetailId] = useState<string | null>(null);
  const [importOpen, setImportOpen] = useState(false);
  const [csvText, setCsvText] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const [form, setForm] = useState({
    fullName: '',
    email: '',
    phone: '',
    departmentId: '',
    designationId: '',
    managerId: '',
    employmentType: 'Full-time',
    joiningDate: new Date().toISOString().slice(0, 10),
    location: 'Singapore HQ',
    skills: '',
    compensationBand: '',
  });

  const loadMeta = useCallback(async () => {
    const [dRes, dgRes] = await Promise.all([authFetch('/api/departments'), authFetch('/api/designations')]);
    if (dRes.ok) setDepartments((await dRes.json()).departments || []);
    if (dgRes.ok) setDesignations((await dgRes.json()).designations || []);
  }, []);

  const loadEmployees = useCallback(async () => {
    setLoading(true);
    try {
      const qs = new URLSearchParams({
        page: String(page),
        pageSize: '12',
        sortBy,
        sortDir: sortBy === 'joiningDate' ? 'desc' : 'asc',
      });
      if (search.trim()) qs.set('search', search.trim());
      if (departmentFilter) qs.set('departmentId', departmentFilter);
      if (statusFilter) qs.set('status', statusFilter);

      const res = await authFetch(`/api/employees?${qs.toString()}`);
      if (!res.ok) throw new Error('Could not load employees.');
      const data = await res.json();
      setEmployees(data.employees || []);
      setTotal(data.total || 0);
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Failed to load directory.');
    } finally {
      setLoading(false);
    }
  }, [page, search, departmentFilter, statusFilter, sortBy, onToast]);

  useEffect(() => {
    loadMeta();
  }, [loadMeta]);

  useEffect(() => {
    loadEmployees();
  }, [loadEmployees]);

  const openCreate = () => {
    setEditTarget(null);
    setForm({
      fullName: '',
      email: '',
      phone: '',
      departmentId: '',
      designationId: '',
      managerId: '',
      employmentType: 'Full-time',
      joiningDate: new Date().toISOString().slice(0, 10),
      location: 'Singapore HQ',
      skills: '',
      compensationBand: '',
    });
    setCreateOpen(true);
  };

  const openEdit = (emp: EmployeeRow) => {
    setEditTarget(emp);
    setForm({
      fullName: emp.fullName,
      email: emp.email,
      phone: emp.phone ?? '',
      departmentId: emp.departmentId ?? '',
      designationId: emp.designationId ?? '',
      managerId: emp.managerId ?? '',
      employmentType: emp.employmentType,
      joiningDate: emp.joiningDate,
      location: emp.location,
      skills: (emp.skills || []).join(', '),
      compensationBand: emp.compensationBand ?? '',
    });
    setCreateOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      const payload = {
        fullName: form.fullName,
        email: form.email,
        phone: form.phone,
        departmentId: form.departmentId || null,
        designationId: form.designationId || null,
        managerId: form.managerId || null,
        employmentType: form.employmentType,
        joiningDate: form.joiningDate,
        location: form.location,
        skills: form.skills
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean),
        compensationBand: form.compensationBand,
      };
      const url = editTarget ? `/api/employees/${editTarget.id}` : '/api/employees';
      const method = editTarget ? 'PATCH' : 'POST';
      const res = await authFetch(url, { method, body: JSON.stringify(payload) });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Save failed.');
      onToast('success', editTarget ? 'Employee updated.' : 'Employee added.');
      setCreateOpen(false);
      loadEmployees();
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Failed to save employee.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleStatusChange = async (emp: EmployeeRow, status: 'active' | 'inactive' | 'archived') => {
    try {
      const res = await authFetch(`/api/employees/${emp.id}/status`, {
        method: 'PATCH',
        body: JSON.stringify({ status }),
      });
      if (!res.ok) throw new Error('Status update failed.');
      onToast('success', `${emp.fullName} marked as ${status}.`);
      loadEmployees();
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Status update failed.');
    }
  };

  const handleExport = async () => {
    try {
      const res = await authFetch('/api/employees/export-csv');
      if (!res.ok) throw new Error('Export failed.');
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'talenvia-employees.csv';
      a.click();
      URL.revokeObjectURL(url);
      onToast('success', 'Employee CSV downloaded.');
    } catch {
      onToast('error', 'Failed to export CSV.');
    }
  };

  const handleImportCsv = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      const lines = csvText.trim().split('\n').filter(Boolean);
      const rows = lines
        .slice(lines[0]?.toLowerCase().includes('email') ? 1 : 0)
        .map((line) => {
          const [fullName = '', email = '', departmentCode = '', designationTitle = '', location = 'Headquarters'] =
            line.split(',').map((c) => c.trim());
          return { fullName, email, departmentCode, designationTitle, location };
        })
        .filter((r) => r.fullName && r.email);

      const res = await authFetch('/api/employees/import-csv', {
        method: 'POST',
        body: JSON.stringify({ rows }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Import failed.');
      onToast('success', `Imported ${data.imported} employee(s), skipped ${data.skipped}.`);
      setImportOpen(false);
      setCsvText('');
      loadEmployees();
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'CSV import failed.');
    } finally {
      setSubmitting(false);
    }
  };

  const totalPages = Math.max(1, Math.ceil(total / 12));

  return (
    <div>
      <PageHeader
        title="People"
        subtitle={`${total} employee record${total === 1 ? '' : 's'} in directory`}
        actions={
          <>
            <Button variant="secondary" size="sm" onClick={handleExport}>
              <Download className="w-3.5 h-3.5" />
              Export CSV
            </Button>
            {canWrite && (
              <>
                <Button variant="secondary" size="sm" onClick={() => setImportOpen(true)}>
                  <Upload className="w-3.5 h-3.5" />
                  Import CSV
                </Button>
                <Button size="sm" onClick={openCreate}>
                  <Plus className="w-3.5 h-3.5" />
                  Add employee
                </Button>
              </>
            )}
          </>
        }
      />

      {/* Filter Toolbar */}
      <Card className="p-4 mb-5 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2.5 flex-1">
          <div className="relative flex-1 min-w-[200px] max-w-xs">
            <Search className="w-3.5 h-3.5 text-[#6B7971] absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="search"
              placeholder="Search name, email, ID..."
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setPage(1);
              }}
              className="w-full pl-8 pr-3 py-1.5 text-[12.5px] bg-[#F6F8F7] border border-[#E1E7E3] rounded-lg focus:bg-white focus:border-[#385E4D] focus:outline-none"
            />
          </div>
          <select
            value={departmentFilter}
            onChange={(e) => {
              setDepartmentFilter(e.target.value);
              setPage(1);
            }}
            className="px-3 py-1.5 text-[12.5px] bg-white border border-[#E1E7E3] rounded-lg"
          >
            <option value="">All departments</option>
            {departments.map((d) => (
              <option key={d.id} value={d.id}>{d.name}</option>
            ))}
          </select>
          <select
            value={statusFilter}
            onChange={(e) => {
              setStatusFilter(e.target.value);
              setPage(1);
            }}
            className="px-3 py-1.5 text-[12.5px] bg-white border border-[#E1E7E3] rounded-lg"
          >
            <option value="">Active & onboarding</option>
            <option value="active">Active</option>
            <option value="onboarding">Onboarding</option>
            <option value="inactive">Inactive</option>
            <option value="archived">Archived</option>
            <option value="all">All records</option>
          </select>
          <select
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value as 'joiningDate' | 'fullName' | 'employeeCode')}
            className="px-3 py-1.5 text-[12.5px] bg-white border border-[#E1E7E3] rounded-lg"
          >
            <option value="joiningDate">Sort: Newest joined</option>
            <option value="fullName">Sort: Name A–Z</option>
            <option value="employeeCode">Sort: Employee ID</option>
          </select>
        </div>

        <div className="flex items-center gap-1 p-1 bg-[#F6F8F7] border border-[#E1E7E3] rounded-lg self-start lg:self-auto">
          <button
            onClick={() => setViewMode('table')}
            className={`p-1.5 rounded-md cursor-pointer ${viewMode === 'table' ? 'bg-white text-[#263C33] border border-[#E1E7E3]' : 'text-[#6B7971]'}`}
            aria-label="Table view"
          >
            <List className="w-3.5 h-3.5" />
          </button>
          <button
            onClick={() => setViewMode('cards')}
            className={`p-1.5 rounded-md cursor-pointer ${viewMode === 'cards' ? 'bg-white text-[#263C33] border border-[#E1E7E3]' : 'text-[#6B7971]'}`}
            aria-label="Card view"
          >
            <LayoutGrid className="w-3.5 h-3.5" />
          </button>
        </div>
      </Card>

      {/* Directory Content */}
      <Card className="overflow-hidden">
        {loading ? (
          <SkeletonRows rows={6} />
        ) : employees.length === 0 ? (
          <EmptyState
            icon={<Users className="w-5 h-5" />}
            title="No employees match these filters"
            description="Try clearing your search criteria or add a new employee record."
            action={canWrite ? <Button size="sm" onClick={openCreate}>Add employee</Button> : undefined}
          />
        ) : viewMode === 'table' ? (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-[#E1E7E3] bg-[#F6F8F7] text-[12px] font-medium text-[#6B7971]">
                  <th className="py-2.5 px-5">Employee</th>
                  <th className="py-2.5 px-4">ID</th>
                  <th className="py-2.5 px-4">Department</th>
                  <th className="py-2.5 px-4">Designation</th>
                  <th className="py-2.5 px-4">Location</th>
                  <th className="py-2.5 px-4">Joined</th>
                  <th className="py-2.5 px-4">Status</th>
                  <th className="py-2.5 px-5 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E1E7E3] text-[13px]">
                {employees.map((emp) => (
                  <tr key={emp.id} className="hover:bg-[#F9FBFA] transition-colors">
                    <td className="py-3 px-5">
                      <button
                        onClick={() => setDetailId(emp.id)}
                        className="flex items-center gap-3 text-left cursor-pointer group"
                      >
                        <Avatar name={emp.fullName} src={emp.avatarUrl} size="sm" />
                        <div className="min-w-0">
                          <div className="font-medium text-[#263C33] group-hover:text-[#385E4D] group-hover:underline">
                            {emp.fullName}
                          </div>
                          <div className="text-[12px] text-[#6B7971] truncate">{emp.email}</div>
                        </div>
                      </button>
                    </td>
                    <td className="py-3 px-4 font-mono text-[12px] text-[#6B7971] tabular-nums whitespace-nowrap">
                      {emp.employeeCode}
                    </td>
                    <td className="py-3 px-4 text-[#263C33] whitespace-nowrap">{emp.departmentName ?? '—'}</td>
                    <td className="py-3 px-4 text-[#6B7971] whitespace-nowrap">{emp.designationTitle ?? '—'}</td>
                    <td className="py-3 px-4 text-[#6B7971] whitespace-nowrap">{emp.location}</td>
                    <td className="py-3 px-4 font-mono text-[12px] text-[#6B7971] tabular-nums whitespace-nowrap">
                      {emp.joiningDate}
                    </td>
                    <td className="py-3 px-4">
                      <StatusText status={emp.status} />
                    </td>
                    <td className="py-3 px-5 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-2">
                        <button
                          onClick={() => setDetailId(emp.id)}
                          className="text-[12px] font-medium text-[#385E4D] hover:underline cursor-pointer"
                        >
                          View
                        </button>
                        {canWrite && (
                          <>
                            <button
                              onClick={() => openEdit(emp)}
                              className="text-[12px] text-[#6B7971] hover:text-[#263C33] cursor-pointer"
                            >
                              Edit
                            </button>
                            {emp.status === 'active' ? (
                              <button
                                onClick={() => handleStatusChange(emp, 'inactive')}
                                className="text-[#B95656] hover:opacity-80 cursor-pointer"
                                title="Deactivate"
                                aria-label={`Deactivate ${emp.fullName}`}
                              >
                                <Archive className="w-3.5 h-3.5" />
                              </button>
                            ) : (
                              <button
                                onClick={() => handleStatusChange(emp, 'active')}
                                className="text-[#43865F] hover:opacity-80 cursor-pointer"
                                title="Reactivate"
                                aria-label={`Reactivate ${emp.fullName}`}
                              >
                                <RotateCcw className="w-3.5 h-3.5" />
                              </button>
                            )}
                          </>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 p-5">
            {employees.map((emp) => (
              <div key={emp.id} className="border border-[#E1E7E3] rounded-[10px] p-4 flex flex-col gap-3">
                <div className="flex items-start gap-3">
                  <Avatar name={emp.fullName} src={emp.avatarUrl} size="md" />
                  <div className="min-w-0 flex-1">
                    <button
                      onClick={() => setDetailId(emp.id)}
                      className="text-[14px] font-semibold text-[#263C33] hover:text-[#385E4D] hover:underline truncate block cursor-pointer"
                    >
                      {emp.fullName}
                    </button>
                    <div className="text-[12px] text-[#6B7971] truncate">{emp.designationTitle ?? 'Team member'}</div>
                    <div className="text-[11.5px] font-mono text-[#6B7971] mt-0.5 tabular-nums">{emp.employeeCode}</div>
                  </div>
                </div>
                <div className="text-[12px] text-[#6B7971] space-y-0.5 pt-2 border-t border-[#E1E7E3]">
                  <div>{emp.departmentName ?? 'Unassigned'} · {emp.location}</div>
                  <div className="truncate">{emp.email}</div>
                </div>
                <div className="flex items-center justify-between pt-1">
                  <StatusText status={emp.status} />
                  <button
                    onClick={() => setDetailId(emp.id)}
                    className="text-[12px] font-medium text-[#385E4D] hover:underline cursor-pointer"
                  >
                    Open profile
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}

        {/* Pagination */}
        {totalPages > 1 && (
          <div className="px-5 py-3 border-t border-[#E1E7E3] flex items-center justify-between text-[12.5px] text-[#6B7971]">
            <span className="tabular-nums">
              Page {page} of {totalPages} · {total} total
            </span>
            <div className="flex items-center gap-2">
              <Button size="sm" variant="secondary" disabled={page <= 1} onClick={() => setPage((p) => p - 1)}>
                Previous
              </Button>
              <Button size="sm" variant="secondary" disabled={page >= totalPages} onClick={() => setPage((p) => p + 1)}>
                Next
              </Button>
            </div>
          </div>
        )}
      </Card>

      {/* Add / Edit Employee Modal */}
      <Modal
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        title={editTarget ? `Edit ${editTarget.fullName}` : 'Add employee'}
        subtitle="Changes are persisted to PostgreSQL and recorded in the audit log."
        maxWidth="max-w-xl"
      >
        <form onSubmit={handleSave} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <Field label="Full name">
              <input required className={inputClass} value={form.fullName} onChange={(e) => setForm({ ...form, fullName: e.target.value })} />
            </Field>
            <Field label="Work email">
              <input required type="email" className={inputClass} value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} />
            </Field>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <Field label="Department">
              <select className={inputClass} value={form.departmentId} onChange={(e) => setForm({ ...form, departmentId: e.target.value })}>
                <option value="">Unassigned</option>
                {departments.map((d) => (
                  <option key={d.id} value={d.id}>{d.name}</option>
                ))}
              </select>
            </Field>
            <Field label="Designation">
              <select className={inputClass} value={form.designationId} onChange={(e) => setForm({ ...form, designationId: e.target.value })}>
                <option value="">Select title</option>
                {designations.map((d) => (
                  <option key={d.id} value={d.id}>{d.title}</option>
                ))}
              </select>
            </Field>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <Field label="Reporting manager">
              <select className={inputClass} value={form.managerId} onChange={(e) => setForm({ ...form, managerId: e.target.value })}>
                <option value="">None (top level)</option>
                {employees
                  .filter((x) => x.id !== editTarget?.id)
                  .map((e) => (
                    <option key={e.id} value={e.id}>{e.fullName} ({e.employeeCode})</option>
                  ))}
              </select>
            </Field>
            <Field label="Employment type">
              <select className={inputClass} value={form.employmentType} onChange={(e) => setForm({ ...form, employmentType: e.target.value })}>
                <option>Full-time</option>
                <option>Part-time</option>
                <option>Contract</option>
                <option>Intern</option>
              </select>
            </Field>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <Field label="Joining date">
              <input required type="date" className={inputClass} value={form.joiningDate} onChange={(e) => setForm({ ...form, joiningDate: e.target.value })} />
            </Field>
            <Field label="Location">
              <input className={inputClass} value={form.location} onChange={(e) => setForm({ ...form, location: e.target.value })} />
            </Field>
            <Field label="Phone">
              <input className={inputClass} value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} />
            </Field>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <Field label="Skills (comma separated)">
              <input placeholder="TypeScript, SQL, Design" className={inputClass} value={form.skills} onChange={(e) => setForm({ ...form, skills: e.target.value })} />
            </Field>
            <Field label="Compensation band (restricted)">
              <input placeholder="e.g., L5 — $95k–$110k" className={inputClass} value={form.compensationBand} onChange={(e) => setForm({ ...form, compensationBand: e.target.value })} />
            </Field>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="secondary" onClick={() => setCreateOpen(false)}>Cancel</Button>
            <Button type="submit" loading={submitting}>{editTarget ? 'Save changes' : 'Create employee'}</Button>
          </div>
        </form>
      </Modal>

      {/* CSV Import Modal */}
      <Modal
        open={importOpen}
        onClose={() => setImportOpen(false)}
        title="Import employees from CSV"
        subtitle="Paste rows with format: fullName, email, departmentCode, designationTitle, location"
      >
        <form onSubmit={handleImportCsv} className="space-y-4">
          <Field label="CSV content">
            <textarea
              rows={6}
              required
              placeholder={'fullName,email,departmentCode,designationTitle,location\nJordan Lee,jordan@company.com,ENG,Senior Employee,Singapore HQ'}
              className={`${inputClass} font-mono text-[12px]`}
              value={csvText}
              onChange={(e) => setCsvText(e.target.value)}
            />
          </Field>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="secondary" onClick={() => setImportOpen(false)}>Cancel</Button>
            <Button type="submit" loading={submitting}>Validate & import</Button>
          </div>
        </form>
      </Modal>

      {/* 6-Tab Employee Detail Modal */}
      {detailId && (
        <EmployeeDetailModal employeeId={detailId} onClose={() => setDetailId(null)} />
      )}
    </div>
  );
}

function EmployeeDetailModal({ employeeId, onClose }: { employeeId: string; onClose: () => void }) {
  const [tab, setTab] = useState<'overview' | 'employment' | 'attendance' | 'timeoff' | 'documents' | 'performance'>('overview');
  const [data, setData] = useState<{
    employee: EmployeeRow;
    attendance: Array<{ id: string; date: string; status: string; workMinutes: number }>;
    leaveBalances: Array<{ id: string; leaveTypeName: string; allocatedDays: string; usedDays: string }>;
    leaveRequests: Array<{ id: string; leaveTypeName: string; startDate: string; endDate: string; daysCount: string; status: string }>;
    documents: Array<{ id: string; title: string; category: string; fileName: string; verificationStatus: string }>;
    goals: Array<{ id: string; title: string; progress: number; status: string; targetDate: string }>;
    reviews: Array<{ id: string; cycle: string; overallRating: number; status: string; managerFeedback: string }>;
    canSeeSensitive: boolean;
  } | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    setLoading(true);
    authFetch(`/api/employees/${employeeId}`)
      .then((r) => r.json())
      .then(setData)
      .finally(() => setLoading(false));
  }, [employeeId]);

  const tabs = [
    { id: 'overview', label: 'Overview' },
    { id: 'employment', label: 'Employment' },
    { id: 'attendance', label: 'Attendance' },
    { id: 'timeoff', label: 'Time Off' },
    { id: 'documents', label: 'Documents' },
    { id: 'performance', label: 'Performance' },
  ] as const;

  return (
    <Modal open onClose={onClose} title={data?.employee?.fullName ?? 'Employee profile'} subtitle={data?.employee ? `${data.employee.employeeCode} · ${data.employee.designationTitle ?? 'Team Member'}` : undefined} maxWidth="max-w-2xl">
      {loading || !data ? (
        <div className="py-8 text-center text-[13px] text-[#6B7971]">Loading employee record...</div>
      ) : (
        <div>
          <div className="flex items-center gap-4 pb-5 border-b border-[#E1E7E3]">
            <Avatar name={data.employee.fullName} src={data.employee.avatarUrl} size="lg" />
            <div className="min-w-0 flex-1">
              <div className="text-[17px] font-semibold text-[#263C33]">{data.employee.fullName}</div>
              <div className="text-[13px] text-[#6B7971]">{data.employee.email}</div>
              <div className="flex items-center gap-2 text-[12px] text-[#6B7971] mt-1">
                <span>{data.employee.departmentName ?? 'Unassigned'}</span>
                <span>·</span>
                <span>{data.employee.location}</span>
                <span>·</span>
                <StatusText status={data.employee.status} />
              </div>
            </div>
          </div>

          <div className="flex items-center gap-1 border-b border-[#E1E7E3] mt-3 overflow-x-auto">
            {tabs.map((t) => (
              <button
                key={t.id}
                onClick={() => setTab(t.id)}
                className={`px-3 py-2 text-[12.5px] font-medium whitespace-nowrap border-b-2 transition-colors cursor-pointer ${
                  tab === t.id ? 'border-[#385E4D] text-[#263C33]' : 'border-transparent text-[#6B7971] hover:text-[#263C33]'
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>

          <div className="pt-4 text-[13px]">
            {tab === 'overview' && (
              <dl className="grid grid-cols-2 gap-4">
                <div><dt className="text-[#6B7971] text-[12px]">Employee ID</dt><dd className="font-mono mt-0.5">{data.employee.employeeCode}</dd></div>
                <div><dt className="text-[#6B7971] text-[12px]">Phone</dt><dd className="mt-0.5">{data.employee.phone || '—'}</dd></div>
                <div><dt className="text-[#6B7971] text-[12px]">Reporting Manager</dt><dd className="mt-0.5">{data.employee.managerName || '—'}</dd></div>
                <div><dt className="text-[#6B7971] text-[12px]">Team</dt><dd className="mt-0.5">{data.employee.teamName || '—'}</dd></div>
                <div className="col-span-2">
                  <dt className="text-[#6B7971] text-[12px]">Skills</dt>
                  <dd className="mt-1">{data.employee.skills?.length ? data.employee.skills.join(' · ') : 'No skills listed.'}</dd>
                </div>
              </dl>
            )}

            {tab === 'employment' && (
              <dl className="grid grid-cols-2 gap-4">
                <div><dt className="text-[#6B7971] text-[12px]">Employment Type</dt><dd className="mt-0.5">{data.employee.employmentType}</dd></div>
                <div><dt className="text-[#6B7971] text-[12px]">Joining Date</dt><dd className="font-mono mt-0.5">{data.employee.joiningDate}</dd></div>
                <div><dt className="text-[#6B7971] text-[12px]">Office Location</dt><dd className="mt-0.5">{data.employee.location}</dd></div>
                <div><dt className="text-[#6B7971] text-[12px]">Status</dt><dd className="mt-0.5"><StatusText status={data.employee.status} /></dd></div>
                {data.canSeeSensitive ? (
                  <>
                    <div><dt className="text-[#6B7971] text-[12px]">Compensation Band</dt><dd className="mt-0.5">{data.employee.compensationBand || '—'}</dd></div>
                    <div><dt className="text-[#6B7971] text-[12px]">Emergency Contact</dt><dd className="mt-0.5">{data.employee.emergencyContact || '—'}</dd></div>
                  </>
                ) : (
                  <div className="col-span-2 text-[12px] text-[#6B7971]">Sensitive compensation and emergency contact fields are restricted to HR and Administrators.</div>
                )}
              </dl>
            )}

            {tab === 'attendance' && (
              <div className="divide-y divide-[#E1E7E3]">
                {data.attendance.length === 0 ? (
                  <p className="text-[#6B7971]">No attendance records yet.</p>
                ) : (
                  data.attendance.map((a) => (
                    <div key={a.id} className="py-2.5 flex justify-between items-center">
                      <span className="font-mono text-[12.5px] tabular-nums">{a.date}</span>
                      <span className="text-[#6B7971] tabular-nums">{(a.workMinutes / 60).toFixed(1)}h</span>
                      <StatusText status={a.status} />
                    </div>
                  ))
                )}
              </div>
            )}

            {tab === 'timeoff' && (
              <div className="space-y-4">
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                  {data.leaveBalances.map((b) => (
                    <div key={b.id} className="p-3 bg-[#F6F8F7] border border-[#E1E7E3] rounded-lg">
                      <div className="text-[12px] text-[#6B7971]">{b.leaveTypeName}</div>
                      <div className="font-mono text-[15px] font-semibold mt-0.5 tabular-nums">
                        {(Number(b.allocatedDays) - Number(b.usedDays)).toFixed(1)} / {b.allocatedDays}
                      </div>
                    </div>
                  ))}
                </div>
                <div className="divide-y divide-[#E1E7E3]">
                  {data.leaveRequests.map((r) => (
                    <div key={r.id} className="py-2.5 flex justify-between items-center">
                      <span>{r.leaveTypeName} · <span className="font-mono text-[12px]">{r.startDate} → {r.endDate}</span></span>
                      <StatusText status={r.status} />
                    </div>
                  ))}
                </div>
              </div>
            )}

            {tab === 'documents' && (
              <div className="divide-y divide-[#E1E7E3]">
                {!data.canSeeSensitive ? (
                  <p className="text-[#6B7971]">Employee documents are private to the employee and authorized HR administrators.</p>
                ) : data.documents.length === 0 ? (
                  <p className="text-[#6B7971]">No documents uploaded.</p>
                ) : (
                  data.documents.map((d) => (
                    <div key={d.id} className="py-2.5 flex justify-between items-center">
                      <div>
                        <div className="font-medium text-[#263C33]">{d.title}</div>
                        <div className="text-[12px] text-[#6B7971]">{d.category} · {d.fileName}</div>
                      </div>
                      <StatusText status={d.verificationStatus} />
                    </div>
                  ))
                )}
              </div>
            )}

            {tab === 'performance' && (
              <div className="space-y-4">
                <div>
                  <div className="text-[12.5px] font-semibold text-[#263C33] mb-2">Goals</div>
                  {data.goals.length === 0 ? (
                    <p className="text-[#6B7971]">No goals assigned.</p>
                  ) : (
                    data.goals.map((g) => (
                      <div key={g.id} className="py-2 border-b border-[#E1E7E3]">
                        <div className="flex justify-between">
                          <span className="font-medium">{g.title}</span>
                          <span className="font-mono text-[12px] tabular-nums">{g.progress}%</span>
                        </div>
                        <div className="h-1.5 bg-[#EDF2EF] rounded mt-1.5 overflow-hidden">
                          <div className="h-full bg-[#385E4D]" style={{ width: `${g.progress}%` }} />
                        </div>
                      </div>
                    ))
                  )}
                </div>
                {data.reviews.length > 0 && (
                  <div>
                    <div className="text-[12.5px] font-semibold text-[#263C33] mb-2">Reviews (confidential)</div>
                    {data.reviews.map((r) => (
                      <div key={r.id} className="p-3 bg-[#F6F8F7] border border-[#E1E7E3] rounded-lg mb-2">
                        <div className="flex justify-between">
                          <span className="font-medium">{r.cycle}</span>
                          <StatusText status={r.status} />
                        </div>
                        {r.managerFeedback && <p className="text-[12.5px] text-[#6B7971] mt-1">{r.managerFeedback}</p>}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      )}
    </Modal>
  );
}
