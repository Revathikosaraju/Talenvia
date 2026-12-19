import React, { useCallback, useEffect, useState } from 'react';
import { Building2, Calendar, GitBranch, Plus, Trash2 } from 'lucide-react';
import { Avatar, Button, Card, EmptyState, Field, Modal, PageHeader, inputClass } from '../ui/Primitives.tsx';
import { authFetch } from '../../lib/firebase.ts';
import type { Department, Designation, OrgMembership } from '../../types.ts';

interface OrgNode {
  id: string;
  fullName: string;
  employeeCode: string;
  managerId: string | null;
  avatarUrl: string | null;
  departmentName: string | null;
  designationTitle: string | null;
}

export function OrganizationModule({
  activeOrg,
  onToast,
}: {
  activeOrg: OrgMembership;
  onToast: (type: 'success' | 'error' | 'info', text: string) => void;
}) {
  const canManage =
    ['owner', 'admin', 'hr_admin'].includes(activeOrg.roleKey) ||
    activeOrg.permissionKeys.includes('organization.manage');

  const [tab, setTab] = useState<'departments' | 'hierarchy' | 'designations' | 'holidays'>('departments');
  const [departments, setDepartments] = useState<Department[]>([]);
  const [designations, setDesignations] = useState<Designation[]>([]);
  const [holidays, setHolidays] = useState<Array<{ id: string; name: string; date: string; location: string; isOptional: boolean }>>([]);
  const [nodes, setNodes] = useState<OrgNode[]>([]);
  const [loading, setLoading] = useState(true);

  const [deptOpen, setDeptOpen] = useState(false);
  const [deptForm, setDeptForm] = useState({ name: '', code: '', description: '', location: 'Singapore HQ' });
  const [teamOpen, setTeamOpen] = useState<string | null>(null);
  const [teamForm, setTeamForm] = useState({ name: '', description: '' });
  const [desigOpen, setDesigOpen] = useState(false);
  const [desigForm, setDesigForm] = useState({ title: '', level: '5' });
  const [holOpen, setHolOpen] = useState(false);
  const [holForm, setHolForm] = useState({ name: '', date: '', location: 'All Offices', isOptional: false });

  const loadAll = useCallback(async () => {
    setLoading(true);
    try {
      const [dRes, dgRes, hRes, nRes] = await Promise.all([
        authFetch('/api/departments'),
        authFetch('/api/designations'),
        authFetch('/api/holidays'),
        authFetch('/api/org-hierarchy'),
      ]);
      if (dRes.ok) setDepartments((await dRes.json()).departments || []);
      if (dgRes.ok) setDesignations((await dgRes.json()).designations || []);
      if (hRes.ok) setHolidays((await hRes.json()).holidays || []);
      if (nRes.ok) setNodes((await nRes.json()).nodes || []);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  const submitDept = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await authFetch('/api/departments', { method: 'POST', body: JSON.stringify(deptForm) });
    const data = await res.json();
    if (!res.ok) {
      onToast('error', data.error || 'Could not create department.');
      return;
    }
    onToast('success', 'Department created.');
    setDeptOpen(false);
    setDeptForm({ name: '', code: '', description: '', location: 'Singapore HQ' });
    loadAll();
  };

  const submitTeam = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!teamOpen) return;
    const res = await authFetch('/api/teams', {
      method: 'POST',
      body: JSON.stringify({ ...teamForm, departmentId: teamOpen }),
    });
    if (!res.ok) {
      onToast('error', 'Could not create team.');
      return;
    }
    onToast('success', 'Team added.');
    setTeamOpen(null);
    setTeamForm({ name: '', description: '' });
    loadAll();
  };

  const submitDesig = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await authFetch('/api/designations', {
      method: 'POST',
      body: JSON.stringify({ title: desigForm.title, level: Number(desigForm.level) }),
    });
    const data = await res.json();
    if (!res.ok) {
      onToast('error', data.error || 'Failed to add designation.');
      return;
    }
    onToast('success', 'Designation added.');
    setDesigOpen(false);
    setDesigForm({ title: '', level: '5' });
    loadAll();
  };

  const submitHoliday = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await authFetch('/api/holidays', { method: 'POST', body: JSON.stringify(holForm) });
    if (!res.ok) {
      onToast('error', 'Failed to add holiday.');
      return;
    }
    onToast('success', 'Holiday added.');
    setHolOpen(false);
    setHolForm({ name: '', date: '', location: 'All Offices', isOptional: false });
    loadAll();
  };

  const deleteHoliday = async (id: string) => {
    await authFetch(`/api/holidays/${id}`, { method: 'DELETE' });
    onToast('success', 'Holiday removed.');
    loadAll();
  };

  const renderTree = (parentId: string | null, depth = 0): React.ReactNode => {
    const children = nodes.filter((n) => (n.managerId ?? null) === parentId);
    if (children.length === 0) return null;
    return (
      <div className={depth > 0 ? 'ml-6 pl-4 border-l border-[#E1E7E3] space-y-2 mt-2' : 'space-y-3'}>
        {children.map((node) => (
          <div key={node.id}>
            <div className="inline-flex items-center gap-3 px-4 py-2.5 bg-white border border-[#E1E7E3] rounded-lg min-w-[260px]">
              <Avatar name={node.fullName} src={node.avatarUrl} size="sm" />
              <div>
                <div className="text-[13px] font-semibold text-[#263C33]">{node.fullName}</div>
                <div className="text-[11.5px] text-[#6B7971]">
                  {node.designationTitle ?? 'Team Member'} · {node.departmentName ?? 'General'}
                </div>
              </div>
            </div>
            {renderTree(node.id, depth + 1)}
          </div>
        ))}
      </div>
    );
  };

  return (
    <div>
      <PageHeader
        title="Organization"
        subtitle="Structure departments, reporting hierarchy, designations, and holiday calendars"
        actions={
          canManage && (
            <>
              {tab === 'departments' && (
                <Button size="sm" onClick={() => setDeptOpen(true)}>
                  <Plus className="w-3.5 h-3.5" />
                  New department
                </Button>
              )}
              {tab === 'designations' && (
                <Button size="sm" onClick={() => setDesigOpen(true)}>
                  <Plus className="w-3.5 h-3.5" />
                  Add designation
                </Button>
              )}
              {tab === 'holidays' && (
                <Button size="sm" onClick={() => setHolOpen(true)}>
                  <Plus className="w-3.5 h-3.5" />
                  Add holiday
                </Button>
              )}
            </>
          )
        }
      />

      <div className="flex items-center gap-1 p-1 bg-white border border-[#E1E7E3] rounded-lg w-fit mb-6 overflow-x-auto">
        {[
          { id: 'departments', label: 'Departments & teams' },
          { id: 'hierarchy', label: 'Reporting hierarchy' },
          { id: 'designations', label: 'Designations' },
          { id: 'holidays', label: 'Holiday calendar' },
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

      {loading ? (
        <div className="text-[13px] text-[#6B7971]">Loading organization structure...</div>
      ) : tab === 'departments' ? (
        departments.length === 0 ? (
          <Card>
            <EmptyState
              icon={<Building2 className="w-5 h-5" />}
              title="No departments yet"
              description="Create your first department to organize teams and headcount."
              action={canManage ? <Button size="sm" onClick={() => setDeptOpen(true)}>New department</Button> : undefined}
            />
          </Card>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
            {departments.map((d) => (
              <Card key={d.id} className="p-5">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <div className="text-[16px] font-semibold text-[#263C33]">{d.name}</div>
                    <div className="text-[12px] text-[#6B7971] mt-0.5">
                      <span className="font-mono">{d.code}</span> · {d.location} · {d.memberCount ?? 0} people
                    </div>
                  </div>
                  {canManage && (
                    <Button size="sm" variant="secondary" onClick={() => setTeamOpen(d.id)}>
                      + Team
                    </Button>
                  )}
                </div>
                {d.description && <p className="text-[13px] text-[#6B7971] mt-2">{d.description}</p>}
                <div className="text-[12px] text-[#263C33] mt-3 pt-3 border-t border-[#E1E7E3]">
                  Department head: <span className="font-medium">{d.headName ?? 'Unassigned'}</span>
                </div>
                {d.teams && d.teams.length > 0 && (
                  <div className="mt-3 space-y-1.5">
                    <div className="text-[11.5px] font-medium text-[#6B7971]">Teams</div>
                    {d.teams.map((t) => (
                      <div key={t.id} className="flex items-center justify-between text-[12.5px] py-1 px-2.5 bg-[#F6F8F7] rounded-md">
                        <span className="text-[#263C33] font-medium">{t.name}</span>
                        <span className="text-[#6B7971] text-[12px]">{t.description || 'Team unit'}</span>
                      </div>
                    ))}
                  </div>
                )}
              </Card>
            ))}
          </div>
        )
      ) : tab === 'hierarchy' ? (
        <Card className="p-6 overflow-x-auto">
          {nodes.length === 0 ? (
            <EmptyState icon={<GitBranch className="w-5 h-5" />} title="No hierarchy records" description="Add employees and assign managers to visualize the org chart." />
          ) : (
            renderTree(null)
          )}
        </Card>
      ) : tab === 'designations' ? (
        <Card className="overflow-hidden">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-[#F6F8F7] border-b border-[#E1E7E3] text-[12px] font-medium text-[#6B7971]">
                <th className="py-2.5 px-5">Designation title</th>
                <th className="py-2.5 px-5">Hierarchy level</th>
                <th className="py-2.5 px-5">Typical function</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E1E7E3] text-[13px]">
              {designations.map((d) => (
                <tr key={d.id}>
                  <td className="py-3 px-5 font-medium text-[#263C33]">{d.title}</td>
                  <td className="py-3 px-5 font-mono text-[12px] text-[#6B7971] tabular-nums">Level {d.level}</td>
                  <td className="py-3 px-5 text-[#6B7971]">{d.departmentHint ?? 'Organization-wide'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>
      ) : (
        <Card className="overflow-hidden">
          {holidays.length === 0 ? (
            <EmptyState icon={<Calendar className="w-5 h-5" />} title="No holidays configured" description="Add public or company holidays for your office locations." />
          ) : (
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-[#F6F8F7] border-b border-[#E1E7E3] text-[12px] font-medium text-[#6B7971]">
                  <th className="py-2.5 px-5">Holiday</th>
                  <th className="py-2.5 px-5">Date</th>
                  <th className="py-2.5 px-5">Location</th>
                  <th className="py-2.5 px-5">Type</th>
                  {canManage && <th className="py-2.5 px-5 text-right">Action</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E1E7E3] text-[13px]">
                {holidays.map((h) => (
                  <tr key={h.id}>
                    <td className="py-3 px-5 font-medium text-[#263C33]">{h.name}</td>
                    <td className="py-3 px-5 font-mono text-[12px] text-[#6B7971] tabular-nums">{h.date}</td>
                    <td className="py-3 px-5 text-[#6B7971]">{h.location}</td>
                    <td className="py-3 px-5 text-[#6B7971]">{h.isOptional ? 'Optional' : 'Observed'}</td>
                    {canManage && (
                      <td className="py-3 px-5 text-right">
                        <button onClick={() => deleteHoliday(h.id)} className="text-[#B95656] hover:opacity-80 cursor-pointer" aria-label={`Remove ${h.name}`}>
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </Card>
      )}

      {/* Modals */}
      <Modal open={deptOpen} onClose={() => setDeptOpen(false)} title="Create department">
        <form onSubmit={submitDept} className="space-y-4">
          <Field label="Department name">
            <input required className={inputClass} value={deptForm.name} onChange={(e) => setDeptForm({ ...deptForm, name: e.target.value })} />
          </Field>
          <div className="grid grid-cols-2 gap-4">
            <Field label="Code (e.g., ENG)">
              <input required className={`${inputClass} uppercase font-mono`} value={deptForm.code} onChange={(e) => setDeptForm({ ...deptForm, code: e.target.value })} />
            </Field>
            <Field label="Location">
              <input className={inputClass} value={deptForm.location} onChange={(e) => setDeptForm({ ...deptForm, location: e.target.value })} />
            </Field>
          </div>
          <Field label="Description">
            <textarea rows={2} className={inputClass} value={deptForm.description} onChange={(e) => setDeptForm({ ...deptForm, description: e.target.value })} />
          </Field>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="secondary" onClick={() => setDeptOpen(false)}>Cancel</Button>
            <Button type="submit">Create</Button>
          </div>
        </form>
      </Modal>

      <Modal open={Boolean(teamOpen)} onClose={() => setTeamOpen(null)} title="Add team">
        <form onSubmit={submitTeam} className="space-y-4">
          <Field label="Team name">
            <input required className={inputClass} value={teamForm.name} onChange={(e) => setTeamForm({ ...teamForm, name: e.target.value })} />
          </Field>
          <Field label="Description">
            <input className={inputClass} value={teamForm.description} onChange={(e) => setTeamForm({ ...teamForm, description: e.target.value })} />
          </Field>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="secondary" onClick={() => setTeamOpen(null)}>Cancel</Button>
            <Button type="submit">Add team</Button>
          </div>
        </form>
      </Modal>

      <Modal open={desigOpen} onClose={() => setDesigOpen(false)} title="Add designation">
        <form onSubmit={submitDesig} className="space-y-4">
          <Field label="Title">
            <input required className={inputClass} value={desigForm.title} onChange={(e) => setDesigForm({ ...desigForm, title: e.target.value })} />
          </Field>
          <Field label="Hierarchy level (1 = Executive, 10 = Intern)">
            <input required type="number" min={1} max={15} className={inputClass} value={desigForm.level} onChange={(e) => setDesigForm({ ...desigForm, level: e.target.value })} />
          </Field>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="secondary" onClick={() => setDesigOpen(false)}>Cancel</Button>
            <Button type="submit">Add</Button>
          </div>
        </form>
      </Modal>

      <Modal open={holOpen} onClose={() => setHolOpen(false)} title="Add holiday">
        <form onSubmit={submitHoliday} className="space-y-4">
          <Field label="Holiday name">
            <input required className={inputClass} value={holForm.name} onChange={(e) => setHolForm({ ...holForm, name: e.target.value })} />
          </Field>
          <div className="grid grid-cols-2 gap-4">
            <Field label="Date">
              <input required type="date" className={inputClass} value={holForm.date} onChange={(e) => setHolForm({ ...holForm, date: e.target.value })} />
            </Field>
            <Field label="Location">
              <input className={inputClass} value={holForm.location} onChange={(e) => setHolForm({ ...holForm, location: e.target.value })} />
            </Field>
          </div>
          <label className="inline-flex items-center gap-2 text-[13px] text-[#263C33]">
            <input type="checkbox" checked={holForm.isOptional} onChange={(e) => setHolForm({ ...holForm, isOptional: e.target.checked })} />
            Optional wellness holiday
          </label>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="secondary" onClick={() => setHolOpen(false)}>Cancel</Button>
            <Button type="submit">Save holiday</Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
