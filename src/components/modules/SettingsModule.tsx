import React, { useCallback, useEffect, useState } from 'react';
import { Copy, Plus, Trash2 } from 'lucide-react';
import { Button, Card, Field, Modal, PageHeader, StatusText, inputClass } from '../ui/Primitives.tsx';
import { authFetch } from '../../lib/firebase.ts';
import type { Department, OrgMembership, UserProfile } from '../../types.ts';

interface RoleRow {
  id: string;
  key: string;
  name: string;
  description: string;
  permissionKeys: string[];
}

interface PermRow {
  key: string;
  module: string;
  label: string;
  description: string;
}

interface InviteRow {
  id: string;
  email: string;
  roleName: string;
  departmentName: string | null;
  tokenCode: string;
  status: string;
  expiresAt: string;
}

interface AuditRow {
  id: string;
  actorEmail: string;
  action: string;
  entityType: string;
  createdAt: string;
}

export function SettingsModule({
  profile,
  activeOrg,
  onProfileUpdated,
  onOrgUpdated,
  onToast,
}: {
  profile: UserProfile;
  activeOrg: OrgMembership;
  onProfileUpdated: (p: UserProfile) => void;
  onOrgUpdated: () => void;
  onToast: (type: 'success' | 'error' | 'info', text: string) => void;
}) {
  const canManage =
    ['owner', 'admin'].includes(activeOrg.roleKey) ||
    activeOrg.permissionKeys.includes('settings.manage');

  const [tab, setTab] = useState<'profile' | 'organization' | 'roles' | 'invitations' | 'audit'>('profile');
  const [profForm, setProfForm] = useState({ fullName: profile.fullName, phone: profile.phone ?? '', jobTitle: profile.jobTitle ?? '' });
  const [orgForm, setOrgForm] = useState({ name: activeOrg.name, industry: activeOrg.industry ?? '', headquarters: activeOrg.headquarters ?? '', timezone: activeOrg.timezone, website: '' });

  const [roles, setRoles] = useState<RoleRow[]>([]);
  const [perms, setPerms] = useState<PermRow[]>([]);
  const [invites, setInvites] = useState<InviteRow[]>([]);
  const [logs, setLogs] = useState<AuditRow[]>([]);
  const [departments, setDepartments] = useState<Department[]>([]);
  const [inviteOpen, setInviteOpen] = useState(false);
  const [invForm, setInvForm] = useState({ email: '', roleId: '', departmentId: '' });

  const loadAdmin = useCallback(async () => {
    if (!canManage) return;
    const [rRes, iRes, aRes, dRes, oRes] = await Promise.all([
      authFetch('/api/settings/roles'),
      authFetch('/api/settings/invitations'),
      authFetch('/api/settings/audit-logs'),
      authFetch('/api/departments'),
      authFetch('/api/organization'),
    ]);
    if (rRes.ok) {
      const rd = await rRes.json();
      setRoles(rd.roles || []);
      setPerms(rd.permissions || []);
      if (!invForm.roleId && rd.roles?.length) {
        const empRole = rd.roles.find((r: RoleRow) => r.key === 'employee') ?? rd.roles[0];
        setInvForm((f) => ({ ...f, roleId: empRole.id }));
      }
    }
    if (iRes.ok) setInvites((await iRes.json()).invitations || []);
    if (aRes.ok) setLogs((await aRes.json()).logs || []);
    if (dRes.ok) setDepartments((await dRes.json()).departments || []);
    if (oRes.ok) {
      const o = (await oRes.json()).organization;
      if (o) setOrgForm({ name: o.name, industry: o.industry ?? '', headquarters: o.headquarters ?? '', timezone: o.timezone ?? 'UTC', website: o.website ?? '' });
    }
  }, [canManage]);

  useEffect(() => {
    loadAdmin();
  }, [loadAdmin]);

  const saveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await authFetch('/api/profile', { method: 'PUT', body: JSON.stringify(profForm) });
    const data = await res.json();
    if (!res.ok) {
      onToast('error', data.error || 'Could not save profile.');
      return;
    }
    onProfileUpdated(data.profile);
    onToast('success', 'Profile saved.');
  };

  const saveOrg = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await authFetch('/api/organization', { method: 'PATCH', body: JSON.stringify(orgForm) });
    const data = await res.json();
    if (!res.ok) {
      onToast('error', data.error || 'Could not update organization.');
      return;
    }
    onOrgUpdated();
    onToast('success', 'Organization settings updated.');
  };

  const togglePerm = async (role: RoleRow, permKey: string) => {
    if (role.key === 'owner') return;
    const exists = role.permissionKeys.includes(permKey);
    const next = exists ? role.permissionKeys.filter((k) => k !== permKey) : [...role.permissionKeys, permKey];
    const res = await authFetch(`/api/settings/roles/${role.id}`, {
      method: 'PATCH',
      body: JSON.stringify({ permissionKeys: next }),
    });
    if (res.ok) {
      setRoles((prev) => prev.map((r) => (r.id === role.id ? { ...r, permissionKeys: next } : r)));
      onToast('success', `Updated permissions for ${role.name}.`);
    }
  };

  const sendInvite = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await authFetch('/api/settings/invitations', {
      method: 'POST',
      body: JSON.stringify({ ...invForm, departmentId: invForm.departmentId || null }),
    });
    const data = await res.json();
    if (!res.ok) {
      onToast('error', data.error || 'Could not create invitation.');
      return;
    }
    onToast('success', 'Invitation code created. Share it securely with the employee.');
    setInviteOpen(false);
    setInvForm((f) => ({ ...f, email: '' }));
    loadAdmin();
  };

  const revokeInvite = async (id: string) => {
    await authFetch(`/api/settings/invitations/${id}`, { method: 'DELETE' });
    onToast('success', 'Invitation revoked.');
    loadAdmin();
  };

  const copyCode = (code: string) => {
    navigator.clipboard?.writeText(code);
    onToast('info', `Copied invitation code ${code}.`);
  };

  return (
    <div>
      <PageHeader
        title="Settings"
        subtitle="Manage your profile, workspace preferences, access roles, invitations, and audit trail"
        actions={
          canManage && tab === 'invitations' && (
            <Button size="sm" onClick={() => setInviteOpen(true)}>
              <Plus className="w-3.5 h-3.5" />
              Issue invitation
            </Button>
          )
        }
      />

      <div className="flex flex-wrap items-center gap-1 p-1 bg-white border border-[#E1E7E3] rounded-lg w-fit mb-6">
        <button onClick={() => setTab('profile')} className={`px-3 py-1.5 text-[12.5px] font-medium rounded-md cursor-pointer ${tab === 'profile' ? 'bg-[#DCE8DE] text-[#263C33]' : 'text-[#6B7971]'}`}>
          My profile
        </button>
        {canManage && (
          <>
            <button onClick={() => setTab('organization')} className={`px-3 py-1.5 text-[12.5px] font-medium rounded-md cursor-pointer ${tab === 'organization' ? 'bg-[#DCE8DE] text-[#263C33]' : 'text-[#6B7971]'}`}>
              Organization
            </button>
            <button onClick={() => setTab('roles')} className={`px-3 py-1.5 text-[12.5px] font-medium rounded-md cursor-pointer ${tab === 'roles' ? 'bg-[#DCE8DE] text-[#263C33]' : 'text-[#6B7971]'}`}>
              Roles & permissions
            </button>
            <button onClick={() => setTab('invitations')} className={`px-3 py-1.5 text-[12.5px] font-medium rounded-md cursor-pointer ${tab === 'invitations' ? 'bg-[#DCE8DE] text-[#263C33]' : 'text-[#6B7971]'}`}>
              Invitations
            </button>
            <button onClick={() => setTab('audit')} className={`px-3 py-1.5 text-[12.5px] font-medium rounded-md cursor-pointer ${tab === 'audit' ? 'bg-[#DCE8DE] text-[#263C33]' : 'text-[#6B7971]'}`}>
              Audit logs
            </button>
          </>
        )}
      </div>

      {tab === 'profile' && (
        <Card className="p-6 max-w-xl">
          <form onSubmit={saveProfile} className="space-y-4">
            <Field label="Email address">
              <input disabled className={inputClass} value={profile.email} />
            </Field>
            <Field label="Full name">
              <input required className={inputClass} value={profForm.fullName} onChange={(e) => setProfForm({ ...profForm, fullName: e.target.value })} />
            </Field>
            <div className="grid grid-cols-2 gap-4">
              <Field label="Phone">
                <input className={inputClass} value={profForm.phone} onChange={(e) => setProfForm({ ...profForm, phone: e.target.value })} />
              </Field>
              <Field label="Job title">
                <input className={inputClass} value={profForm.jobTitle} onChange={(e) => setProfForm({ ...profForm, jobTitle: e.target.value })} />
              </Field>
            </div>
            <Button type="submit">Save profile</Button>
          </form>
        </Card>
      )}

      {tab === 'organization' && canManage && (
        <Card className="p-6 max-w-xl">
          <form onSubmit={saveOrg} className="space-y-4">
            <Field label="Organization name">
              <input required className={inputClass} value={orgForm.name} onChange={(e) => setOrgForm({ ...orgForm, name: e.target.value })} />
            </Field>
            <div className="grid grid-cols-2 gap-4">
              <Field label="Industry">
                <input className={inputClass} value={orgForm.industry} onChange={(e) => setOrgForm({ ...orgForm, industry: e.target.value })} />
              </Field>
              <Field label="Headquarters">
                <input className={inputClass} value={orgForm.headquarters} onChange={(e) => setOrgForm({ ...orgForm, headquarters: e.target.value })} />
              </Field>
            </div>
            <div className="grid grid-cols-2 gap-4">
              <Field label="Time zone">
                <select className={inputClass} value={orgForm.timezone} onChange={(e) => setOrgForm({ ...orgForm, timezone: e.target.value })}>
                  <option>UTC</option>
                  <option>Asia/Singapore</option>
                  <option>Asia/Kolkata</option>
                  <option>Europe/London</option>
                  <option>America/New_York</option>
                  <option>America/Los_Angeles</option>
                </select>
              </Field>
              <Field label="Website">
                <input type="url" placeholder="https://" className={inputClass} value={orgForm.website} onChange={(e) => setOrgForm({ ...orgForm, website: e.target.value })} />
              </Field>
            </div>
            <Button type="submit">Save settings</Button>
          </form>
        </Card>
      )}

      {tab === 'roles' && canManage && (
        <Card className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-[#F6F8F7] border-b border-[#E1E7E3] text-[12px] font-medium text-[#6B7971]">
                <th className="py-3 px-5">Permission</th>
                {roles.map((r) => (
                  <th key={r.id} className="py-3 px-3 text-center whitespace-nowrap">{r.name}</th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E1E7E3] text-[12.5px]">
              {perms.map((p) => (
                <tr key={p.key}>
                  <td className="py-2.5 px-5">
                    <div className="font-medium text-[#263C33]">{p.label}</div>
                    <div className="text-[11.5px] text-[#6B7971]">{p.module}</div>
                  </td>
                  {roles.map((r) => (
                    <td key={r.id} className="py-2.5 px-3 text-center">
                      <input
                        type="checkbox"
                        checked={r.key === 'owner' || r.permissionKeys.includes(p.key)}
                        disabled={r.key === 'owner'}
                        onChange={() => togglePerm(r, p.key)}
                        className="accent-[#385E4D] cursor-pointer disabled:cursor-not-allowed"
                        aria-label={`${r.name} - ${p.label}`}
                      />
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </Card>
      )}

      {tab === 'invitations' && canManage && (
        <Card className="overflow-hidden">
          <div className="px-5 py-3.5 border-b border-[#E1E7E3] text-[12.5px] text-[#6B7971]">
            Share the generated invitation code directly with the invited user. Automated email dispatch is only enabled when an external email provider is configured.
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-[#F6F8F7] border-b border-[#E1E7E3] text-[12px] font-medium text-[#6B7971]">
                  <th className="py-2.5 px-5">Email</th>
                  <th className="py-2.5 px-4">Role</th>
                  <th className="py-2.5 px-4">Department</th>
                  <th className="py-2.5 px-4">Token code</th>
                  <th className="py-2.5 px-4">Status</th>
                  <th className="py-2.5 px-5 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E1E7E3] text-[13px]">
                {invites.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="py-8 text-center text-[#6B7971]">No invitations issued yet.</td>
                  </tr>
                ) : (
                  invites.map((inv) => (
                    <tr key={inv.id}>
                      <td className="py-3 px-5 font-medium">{inv.email}</td>
                      <td className="py-3 px-4 text-[#6B7971]">{inv.roleName}</td>
                      <td className="py-3 px-4 text-[#6B7971]">{inv.departmentName ?? '—'}</td>
                      <td className="py-3 px-4 font-mono text-[12px]">{inv.tokenCode}</td>
                      <td className="py-3 px-4"><StatusText status={inv.status} /></td>
                      <td className="py-3 px-5 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-2">
                          {inv.status === 'pending' && (
                            <>
                              <button onClick={() => copyCode(inv.tokenCode)} className="text-[#385E4D] hover:opacity-80 cursor-pointer" title="Copy code">
                                <Copy className="w-3.5 h-3.5" />
                              </button>
                              <button onClick={() => revokeInvite(inv.id)} className="text-[#B95656] hover:opacity-80 cursor-pointer" title="Revoke">
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </Card>
      )}

      {tab === 'audit' && canManage && (
        <Card className="overflow-hidden">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-[#F6F8F7] border-b border-[#E1E7E3] text-[12px] font-medium text-[#6B7971]">
                <th className="py-2.5 px-5">Timestamp</th>
                <th className="py-2.5 px-4">Actor</th>
                <th className="py-2.5 px-4">Action</th>
                <th className="py-2.5 px-5">Entity</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E1E7E3] text-[12.5px]">
              {logs.map((l) => (
                <tr key={l.id}>
                  <td className="py-2.5 px-5 font-mono text-[#6B7971] tabular-nums whitespace-nowrap">
                    {new Date(l.createdAt).toLocaleString()}
                  </td>
                  <td className="py-2.5 px-4 text-[#263C33]">{l.actorEmail}</td>
                  <td className="py-2.5 px-4 font-mono text-[12px] text-[#385E4D]">{l.action}</td>
                  <td className="py-2.5 px-5 text-[#6B7971]">{l.entityType}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>
      )}

      <Modal open={inviteOpen} onClose={() => setInviteOpen(false)} title="Issue employee invitation">
        <form onSubmit={sendInvite} className="space-y-4">
          <Field label="Work email">
            <input required type="email" className={inputClass} value={invForm.email} onChange={(e) => setInvForm({ ...invForm, email: e.target.value })} />
          </Field>
          <Field label="Application role">
            <select required className={inputClass} value={invForm.roleId} onChange={(e) => setInvForm({ ...invForm, roleId: e.target.value })}>
              {roles.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}
            </select>
          </Field>
          <Field label="Department (optional)">
            <select className={inputClass} value={invForm.departmentId} onChange={(e) => setInvForm({ ...invForm, departmentId: e.target.value })}>
              <option value="">Unassigned</option>
              {departments.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
            </select>
          </Field>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="secondary" onClick={() => setInviteOpen(false)}>Cancel</Button>
            <Button type="submit">Create invite code</Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
