/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */
import { useCallback, useEffect, useState } from 'react';
import { onAuthStateChanged, type User } from 'firebase/auth';
import { auth, authFetch, logOut, setActiveOrganizationId } from './lib/firebase.ts';
import { LandingPage } from './components/LandingPage.tsx';
import { SignInView, WorkspaceSetupView } from './components/AuthGate.tsx';
import { AppShell } from './components/AppShell.tsx';
import { ToastStack } from './components/ui/Primitives.tsx';
import { OverviewModule } from './components/modules/OverviewModule.tsx';
import { PeopleModule } from './components/modules/PeopleModule.tsx';
import { OrganizationModule } from './components/modules/OrganizationModule.tsx';
import { AttendanceModule } from './components/modules/AttendanceModule.tsx';
import { TimeOffModule } from './components/modules/TimeOffModule.tsx';
import { RecruitmentModule } from './components/modules/RecruitmentModule.tsx';
import { OnboardingModule } from './components/modules/OnboardingModule.tsx';
import { PerformanceModule } from './components/modules/PerformanceModule.tsx';
import { DocumentsModule } from './components/modules/DocumentsModule.tsx';
import { AnnouncementsModule } from './components/modules/AnnouncementsModule.tsx';
import { ReportsModule } from './components/modules/ReportsModule.tsx';
import { SettingsModule } from './components/modules/SettingsModule.tsx';
import type { ModuleKey, OrgMembership, ToastMessage, UserProfile } from './types.ts';

export default function App() {
  const [authReady, setAuthReady] = useState(false);
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [memberships, setMemberships] = useState<OrgMembership[]>([]);
  const [activeOrgId, setActiveOrgId] = useState<string | null>(null);
  const [sessionLoading, setSessionLoading] = useState(false);

  const [viewMode, setViewMode] = useState<'landing' | 'auth' | 'setup'>('landing');
  const [authIntent, setAuthIntent] = useState<'signin' | 'register' | 'demo'>('signin');
  const [activeModule, setActiveModule] = useState<ModuleKey>('overview');
  const [careersSlug, setCareersSlug] = useState<string | null>(() => {
    const params = new URLSearchParams(window.location.search);
    return params.get('careers');
  });
  const [toasts, setToasts] = useState<ToastMessage[]>([]);

  const addToast = useCallback((type: 'success' | 'error' | 'info', text: string) => {
    const id = `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    setToasts((prev) => [...prev, { id, type, text }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 4500);
  }, []);

  const loadSession = useCallback(async (preferredOrgId?: string) => {
    setSessionLoading(true);
    try {
      const res = await authFetch('/api/me');
      if (!res.ok) throw new Error('Unable to load user session.');
      const data = await res.json();
      setProfile(data.profile);
      const list: OrgMembership[] = data.memberships || [];
      setMemberships(list);
      if (list.length > 0) {
        const chosen =
          (preferredOrgId && list.find((m) => m.organizationId === preferredOrgId)?.organizationId) ||
          (activeOrgId && list.find((m) => m.organizationId === activeOrgId)?.organizationId) ||
          list[0].organizationId;
        setActiveOrgId(chosen);
        setActiveOrganizationId(chosen);
        setViewMode('landing');
      } else {
        setActiveOrgId(null);
        setActiveOrganizationId(null);
        setViewMode('setup');
      }
    } catch (err) {
      addToast('error', err instanceof Error ? err.message : 'Session error.');
    } finally {
      setSessionLoading(false);
    }
  }, [activeOrgId, addToast]);

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (user) => {
      setFirebaseUser(user);
      setAuthReady(true);
      if (user) {
        loadSession();
      } else {
        setProfile(null);
        setMemberships([]);
        setActiveOrgId(null);
        setActiveOrganizationId(null);
      }
    });
    return () => unsub();
  }, []);

  const handleSignOut = async () => {
    await logOut();
    setViewMode('landing');
    setActiveModule('overview');
  };

  const handleSwitchOrg = (orgId: string) => {
    setActiveOrgId(orgId);
    setActiveOrganizationId(orgId);
    setActiveModule('overview');
    addToast('info', 'Switched organization workspace.');
  };

  const handleOpenCareers = (slug: string) => {
    setCareersSlug(slug);
    const url = new URL(window.location.href);
    url.searchParams.set('careers', slug);
    window.history.replaceState({}, '', url.toString());
  };

  const handleClearCareers = () => {
    setCareersSlug(null);
    const url = new URL(window.location.href);
    url.searchParams.delete('careers');
    window.history.replaceState({}, '', url.toString());
  };

  const activeOrg = memberships.find((m) => m.organizationId === activeOrgId) ?? null;

  // Public Careers view overrides even when signed in so recruiters can preview live page
  if (careersSlug) {
    return (
      <>
        <LandingPage
          onEnterAuth={() => handleClearCareers()}
          careersSlug={careersSlug}
          onClearCareers={handleClearCareers}
        />
        <ToastStack toasts={toasts} onDismiss={(id) => setToasts((p) => p.filter((t) => t.id !== id))} />
      </>
    );
  }

  if (!authReady || (firebaseUser && sessionLoading && !profile)) {
    return (
      <div className="min-h-screen bg-[#F6F8F7] flex items-center justify-center text-[13px] text-[#6B7971]">
        Loading Talenvia...
      </div>
    );
  }

  if (!firebaseUser) {
    if (viewMode === 'auth') {
      return (
        <>
          <SignInView initialMode={authIntent} onBack={() => setViewMode('landing')} />
          <ToastStack toasts={toasts} onDismiss={(id) => setToasts((p) => p.filter((t) => t.id !== id))} />
        </>
      );
    }
    return (
      <>
        <LandingPage
          onEnterAuth={(mode = 'signin') => {
            setAuthIntent(mode);
            setViewMode('auth');
          }}
        />
        <ToastStack toasts={toasts} onDismiss={(id) => setToasts((p) => p.filter((t) => t.id !== id))} />
      </>
    );
  }

  if (!profile || !activeOrg || viewMode === 'setup') {
    return (
      <>
        <WorkspaceSetupView
          profile={profile ?? { id: '', uid: firebaseUser.uid, email: firebaseUser.email ?? '', fullName: firebaseUser.displayName ?? '', avatarUrl: firebaseUser.photoURL }}
          initialTab={authIntent === 'demo' ? 'demo' : 'create'}
          onCreated={(newOrgId) => {
            setActiveOrganizationId(newOrgId);
            setActiveOrgId(newOrgId);
            setViewMode('landing');
            setActiveModule('overview');
            loadSession(newOrgId);
          }}
          onSignOut={handleSignOut}
        />
        <ToastStack toasts={toasts} onDismiss={(id) => setToasts((p) => p.filter((t) => t.id !== id))} />
      </>
    );
  }

  return (
    <>
      <AppShell
        profile={profile}
        memberships={memberships}
        activeOrg={activeOrg}
        activeModule={activeModule}
        onSelectModule={setActiveModule}
        onSwitchOrg={handleSwitchOrg}
        onNewWorkspace={() => setViewMode('setup')}
        onSignOut={handleSignOut}
      >
        {activeModule === 'overview' && (
          <OverviewModule activeOrg={activeOrg} onNavigate={setActiveModule} onToast={addToast} />
        )}
        {activeModule === 'people' && (
          <PeopleModule activeOrg={activeOrg} onToast={addToast} />
        )}
        {activeModule === 'organization' && (
          <OrganizationModule activeOrg={activeOrg} onToast={addToast} />
        )}
        {activeModule === 'attendance' && (
          <AttendanceModule activeOrg={activeOrg} onToast={addToast} />
        )}
        {activeModule === 'timeoff' && (
          <TimeOffModule activeOrg={activeOrg} onToast={addToast} />
        )}
        {activeModule === 'recruitment' && (
          <RecruitmentModule activeOrg={activeOrg} onToast={addToast} onOpenCareers={handleOpenCareers} />
        )}
        {activeModule === 'onboarding' && (
          <OnboardingModule activeOrg={activeOrg} onToast={addToast} />
        )}
        {activeModule === 'performance' && (
          <PerformanceModule activeOrg={activeOrg} onToast={addToast} />
        )}
        {activeModule === 'documents' && (
          <DocumentsModule activeOrg={activeOrg} onToast={addToast} />
        )}
        {activeModule === 'announcements' && (
          <AnnouncementsModule activeOrg={activeOrg} onToast={addToast} />
        )}
        {activeModule === 'reports' && (
          <ReportsModule onToast={addToast} />
        )}
        {activeModule === 'settings' && (
          <SettingsModule
            profile={profile}
            activeOrg={activeOrg}
            onProfileUpdated={setProfile}
            onOrgUpdated={() => loadSession(activeOrg.organizationId)}
            onToast={addToast}
          />
        )}
      </AppShell>
      <ToastStack toasts={toasts} onDismiss={(id) => setToasts((p) => p.filter((t) => t.id !== id))} />
    </>
  );
}
