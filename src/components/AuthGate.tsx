import React, { useState } from 'react';
import { ArrowLeft, Building2, KeyRound, Layers, ShieldCheck } from 'lucide-react';
import { BrandMark, Button, Card, Field, inputClass } from './ui/Primitives.tsx';
import { authFetch, signInWithGoogle } from '../lib/firebase.ts';
import type { UserProfile } from '../types.ts';

export function SignInView({
  onBack,
  initialMode = 'signin',
}: {
  onBack: () => void;
  initialMode?: 'signin' | 'register' | 'demo';
}) {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const handleGoogle = async () => {
    setLoading(true);
    setError('');
    try {
      await signInWithGoogle();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Sign-in was cancelled or failed.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#F6F8F7] flex flex-col justify-center items-center px-6 py-12">
      <div className="w-full max-w-[420px]">
        <button
          onClick={onBack}
          className="inline-flex items-center gap-1.5 text-[12.5px] font-medium text-[#6B7971] hover:text-[#263C33] mb-6 cursor-pointer"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          Back to overview
        </button>

        <Card className="p-8">
          <div className="inline-flex items-center gap-2.5 mb-6">
            <BrandMark className="w-7 h-7" />
            <span className="text-[18px] font-semibold tracking-[-0.02em] text-[#263C33]">
              Talenvia
            </span>
          </div>

          <h1 className="text-[22px] font-semibold tracking-[-0.02em] text-[#263C33]">
            {initialMode === 'register'
              ? 'Register your organization'
              : initialMode === 'demo'
                ? 'Launch sample workspace'
                : 'Sign in to Talenvia'}
          </h1>
          <p className="text-[13px] text-[#6B7971] mt-1.5 leading-[1.55]">
            {initialMode === 'demo'
              ? 'Sign in with Google to create an isolated Northstar Labs sample workspace backed by PostgreSQL.'
              : 'Authenticate securely with your Google account to access your organization or create a new workspace.'}
          </p>

          {error && (
            <div className="mt-4 p-3 rounded-lg bg-[#FDF4F4] border border-[#B95656]/30 text-[12.5px] text-[#B95656]">
              {error}
            </div>
          )}

          <div className="mt-6 space-y-3">
            <Button
              onClick={handleGoogle}
              loading={loading}
              className="w-full py-2.5"
            >
              <ShieldCheck className="w-4 h-4" />
              Continue with Google
            </Button>
          </div>

          <div className="mt-6 pt-5 border-t border-[#E1E7E3] text-[12px] text-[#6B7971] leading-[1.6]">
            Employees join existing organizations using an invitation code issued by an administrator. Public sign-ins never grant access to existing company records.
          </div>
        </Card>
      </div>
    </div>
  );
}

export function WorkspaceSetupView({
  profile,
  onCreated,
  onSignOut,
  initialTab = 'create',
}: {
  profile: UserProfile;
  onCreated: (orgId: string) => void;
  onSignOut: () => void;
  initialTab?: 'create' | 'invite' | 'demo';
}) {
  const [tab, setTab] = useState<'create' | 'invite' | 'demo'>(initialTab);
  const [orgForm, setOrgForm] = useState({
    name: '',
    industry: 'Technology',
    sizeBand: '11-50',
    headquarters: 'Singapore',
    timezone: 'Asia/Singapore',
  });
  const [inviteCode, setInviteCode] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const handleCreateOrg = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError('');
    try {
      const res = await authFetch('/api/organizations', {
        method: 'POST',
        body: JSON.stringify(orgForm),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Could not create organization.');
      onCreated(data.organization.id);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to create organization.');
    } finally {
      setLoading(false);
    }
  };

  const handleAcceptInvite = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError('');
    try {
      const res = await authFetch('/api/invitations/accept', {
        method: 'POST',
        body: JSON.stringify({ tokenCode: inviteCode.trim() }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Invalid invitation code.');
      onCreated(data.organizationId);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to accept invitation.');
    } finally {
      setLoading(false);
    }
  };

  const handleLaunchDemo = async () => {
    setLoading(true);
    setError('');
    try {
      const res = await authFetch('/api/organizations/demo', { method: 'POST' });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to seed sample workspace.');
      onCreated(data.organization.id);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not create sample workspace.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#F6F8F7] flex flex-col justify-center items-center px-6 py-12">
      <div className="w-full max-w-[560px]">
        <div className="flex items-center justify-between mb-6">
          <div className="inline-flex items-center gap-2.5">
            <BrandMark className="w-6 h-6" />
            <span className="text-[17px] font-semibold tracking-[-0.02em]">Talenvia</span>
          </div>
          <div className="flex items-center gap-3 text-[12.5px] text-[#6B7971]">
            <span className="truncate max-w-[200px]">{profile.email}</span>
            <button onClick={onSignOut} className="text-[#263C33] font-medium hover:underline cursor-pointer">
              Sign out
            </button>
          </div>
        </div>

        <Card className="overflow-hidden">
          <div className="px-7 pt-7 pb-5">
            <h1 className="text-[22px] font-semibold tracking-[-0.02em] text-[#263C33]">
              Set up your workspace
            </h1>
            <p className="text-[13px] text-[#6B7971] mt-1">
              Register a new company, join an existing team with an invitation code, or explore a private seeded workspace.
            </p>

            {/* Segmented Mode Tabs */}
            <div className="flex items-center gap-1 p-1 bg-[#F6F8F7] border border-[#E1E7E3] rounded-lg mt-5">
              {[
                { id: 'create' as const, label: 'Register organization', icon: Building2 },
                { id: 'invite' as const, label: 'Join via invite', icon: KeyRound },
                { id: 'demo' as const, label: 'Sample workspace', icon: Layers },
              ].map((item) => (
                <button
                  key={item.id}
                  onClick={() => {
                    setTab(item.id);
                    setError('');
                  }}
                  className={`flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-1.5 text-[12.5px] font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                    tab === item.id ? 'bg-white text-[#263C33] border border-[#E1E7E3]' : 'text-[#6B7971] hover:text-[#263C33]'
                  }`}
                >
                  <item.icon className="w-3.5 h-3.5" />
                  <span className="hidden sm:inline">{item.label}</span>
                  <span className="sm:hidden">{item.id === 'create' ? 'Create' : item.id === 'invite' ? 'Invite' : 'Sample'}</span>
                </button>
              ))}
            </div>
          </div>

          <div className="px-7 pb-7">
            {error && (
              <div className="mb-4 p-3 rounded-lg bg-[#FDF4F4] border border-[#B95656]/30 text-[12.5px] text-[#B95656]">
                {error}
              </div>
            )}

            {tab === 'create' && (
              <form onSubmit={handleCreateOrg} className="space-y-4">
                <Field label="Organization name">
                  <input
                    required
                    placeholder="e.g., Meridian Health Systems"
                    className={inputClass}
                    value={orgForm.name}
                    onChange={(e) => setOrgForm({ ...orgForm, name: e.target.value })}
                  />
                </Field>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <Field label="Industry">
                    <select className={inputClass} value={orgForm.industry} onChange={(e) => setOrgForm({ ...orgForm, industry: e.target.value })}>
                      <option>Technology</option>
                      <option>Healthcare</option>
                      <option>Financial Services</option>
                      <option>Manufacturing</option>
                      <option>Education</option>
                      <option>Retail & Commerce</option>
                      <option>Professional Services</option>
                    </select>
                  </Field>
                  <Field label="Company size">
                    <select className={inputClass} value={orgForm.sizeBand} onChange={(e) => setOrgForm({ ...orgForm, sizeBand: e.target.value })}>
                      <option>1-10</option>
                      <option>11-50</option>
                      <option>50-200</option>
                      <option>200-500</option>
                      <option>500+</option>
                    </select>
                  </Field>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <Field label="Headquarters">
                    <input className={inputClass} value={orgForm.headquarters} onChange={(e) => setOrgForm({ ...orgForm, headquarters: e.target.value })} />
                  </Field>
                  <Field label="Primary time zone">
                    <select className={inputClass} value={orgForm.timezone} onChange={(e) => setOrgForm({ ...orgForm, timezone: e.target.value })}>
                      <option>UTC</option>
                      <option>Asia/Singapore</option>
                      <option>Asia/Kolkata</option>
                      <option>Europe/London</option>
                      <option>America/New_York</option>
                      <option>America/Los_Angeles</option>
                    </select>
                  </Field>
                </div>
                <Button type="submit" loading={loading} className="w-full mt-2">
                  Create organization
                </Button>
              </form>
            )}

            {tab === 'invite' && (
              <form onSubmit={handleAcceptInvite} className="space-y-4">
                <Field
                  label="Invitation code"
                  hint="Enter the token code sent by your organization administrator. Your assigned role is enforced server-side."
                >
                  <input
                    required
                    placeholder="e.g., 4F82A1C9..."
                    className={`${inputClass} font-mono uppercase`}
                    value={inviteCode}
                    onChange={(e) => setInviteCode(e.target.value)}
                  />
                </Field>
                <Button type="submit" loading={loading} className="w-full">
                  Join organization
                </Button>
              </form>
            )}

            {tab === 'demo' && (
              <div className="space-y-4">
                <div className="p-4 rounded-lg bg-[#F6F8F7] border border-[#E1E7E3] text-[13px] text-[#263C33] leading-[1.6]">
                  This provisions a private, fully interactive copy of <strong>Northstar Labs</strong> inside PostgreSQL — complete with 12 fictional employees across 6 departments, attendance logs, pending leave approvals, active hiring roles, onboarding checklists, performance reviews, and sample documents. Only your account can access it.
                </div>
                <Button onClick={handleLaunchDemo} loading={loading} className="w-full">
                  Launch Northstar Labs sample workspace
                </Button>
              </div>
            )}
          </div>
        </Card>
      </div>
    </div>
  );
}
