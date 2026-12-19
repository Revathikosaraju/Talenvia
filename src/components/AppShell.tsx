import React, { useEffect, useRef, useState } from 'react';
import {
  BarChart3,
  Bell,
  Briefcase,
  Building2,
  CalendarClock,
  CheckSquare,
  ChevronDown,
  Clock,
  FileText,
  LayoutDashboard,
  LogOut,
  Megaphone,
  Menu,
  PanelLeftClose,
  PanelLeftOpen,
  Plus,
  Search,
  Settings,
  TrendingUp,
  Users,
  X,
} from 'lucide-react';
import { Avatar, BrandMark } from './ui/Primitives.tsx';
import { authFetch } from '../lib/firebase.ts';
import type { ModuleKey, NotificationItem, OrgMembership, UserProfile } from '../types.ts';

interface NavItem {
  key: ModuleKey;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  requiredPermission?: string;
}

export const NAV_ITEMS: NavItem[] = [
  { key: 'overview', label: 'Overview', icon: LayoutDashboard },
  { key: 'people', label: 'People', icon: Users },
  { key: 'organization', label: 'Organization', icon: Building2 },
  { key: 'attendance', label: 'Attendance', icon: Clock },
  { key: 'timeoff', label: 'Time Off', icon: CalendarClock },
  { key: 'recruitment', label: 'Recruitment', icon: Briefcase, requiredPermission: 'recruitment.manage' },
  { key: 'onboarding', label: 'Onboarding', icon: CheckSquare },
  { key: 'performance', label: 'Performance', icon: TrendingUp },
  { key: 'documents', label: 'Documents', icon: FileText },
  { key: 'announcements', label: 'Announcements', icon: Megaphone },
  { key: 'reports', label: 'Reports', icon: BarChart3, requiredPermission: 'reports.view' },
  { key: 'settings', label: 'Settings', icon: Settings },
];

export function AppShell({
  profile,
  memberships,
  activeOrg,
  activeModule,
  onSelectModule,
  onSwitchOrg,
  onNewWorkspace,
  onSignOut,
  children,
}: {
  profile: UserProfile;
  memberships: OrgMembership[];
  activeOrg: OrgMembership;
  activeModule: ModuleKey;
  onSelectModule: (mod: ModuleKey) => void;
  onSwitchOrg: (orgId: string) => void;
  onNewWorkspace: () => void;
  onSignOut: () => void;
  children: React.ReactNode;
}) {
  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [orgMenuOpen, setOrgMenuOpen] = useState(false);
  const [userMenuOpen, setUserMenuOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);

  const [searchQuery, setSearchQuery] = useState('');
  const [searchResults, setSearchResults] = useState<{
    employees: Array<{ id: string; fullName: string; employeeCode: string }>;
    departments: Array<{ id: string; name: string; code: string }>;
    jobs: Array<{ id: string; title: string; status: string }>;
    announcements: Array<{ id: string; title: string }>;
  } | null>(null);
  const searchRef = useRef<HTMLDivElement>(null);

  const canAccess = (item: NavItem) => {
    if (!item.requiredPermission) return true;
    if (activeOrg.roleKey === 'owner' || activeOrg.roleKey === 'admin') return true;
    return activeOrg.permissionKeys.includes(item.requiredPermission);
  };

  const visibleNav = NAV_ITEMS.filter(canAccess);
  const currentLabel = NAV_ITEMS.find((n) => n.key === activeModule)?.label ?? 'Overview';

  const loadNotifications = async () => {
    try {
      const res = await authFetch('/api/notifications');
      if (res.ok) {
        const data = await res.json();
        setNotifications(data.notifications || []);
        setUnreadCount(data.unreadCount || 0);
      }
    } catch {
      // silent
    }
  };

  useEffect(() => {
    loadNotifications();
  }, [activeOrg.organizationId, activeModule]);

  useEffect(() => {
    if (searchQuery.trim().length < 2) {
      setSearchResults(null);
      return;
    }
    const timer = setTimeout(async () => {
      try {
        const res = await authFetch(`/api/search?q=${encodeURIComponent(searchQuery.trim())}`);
        if (res.ok) {
          setSearchResults(await res.json());
        }
      } catch {
        setSearchResults(null);
      }
    }, 220);
    return () => clearTimeout(timer);
  }, [searchQuery]);

  useEffect(() => {
    const onDocClick = (e: MouseEvent) => {
      if (searchRef.current && !searchRef.current.contains(e.target as Node)) {
        setSearchResults(null);
      }
    };
    document.addEventListener('mousedown', onDocClick);
    return () => document.removeEventListener('mousedown', onDocClick);
  }, []);

  const markAllRead = async () => {
    await authFetch('/api/notifications/read-all', { method: 'POST' });
    setNotifications((prev) => prev.map((n) => ({ ...n, isRead: true })));
    setUnreadCount(0);
  };

  const markOneRead = async (n: NotificationItem) => {
    if (!n.isRead) {
      await authFetch(`/api/notifications/${n.id}/read`, { method: 'PATCH' });
      setNotifications((prev) => prev.map((x) => (x.id === n.id ? { ...x, isRead: true } : x)));
      setUnreadCount((c) => Math.max(0, c - 1));
    }
    setNotifOpen(false);
    if (n.linkModule && NAV_ITEMS.some((i) => i.key === n.linkModule)) {
      onSelectModule(n.linkModule as ModuleKey);
    }
  };

  const SidebarContent = (
    <div className="flex flex-col h-full bg-white border-r border-[#E1E7E3]">
      {/* Brand + Collapse */}
      <div className={`h-14 px-4 flex items-center ${collapsed ? 'justify-center' : 'justify-between'} border-b border-[#E1E7E3] shrink-0`}>
        <button
          onClick={() => onSelectModule('overview')}
          className="inline-flex items-center gap-2.5 min-w-0 cursor-pointer"
        >
          <BrandMark className="w-6 h-6 shrink-0" />
          {!collapsed && (
            <span className="text-[16px] font-semibold tracking-[-0.02em] text-[#263C33] truncate">
              Talenvia
            </span>
          )}
        </button>
        <button
          onClick={() => setCollapsed((c) => !c)}
          className="hidden lg:inline-flex p-1.5 rounded-md text-[#6B7971] hover:text-[#263C33] hover:bg-[#F6F8F7] cursor-pointer"
          aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
        >
          {collapsed ? <PanelLeftOpen className="w-4 h-4" /> : <PanelLeftClose className="w-4 h-4" />}
        </button>
        <button
          onClick={() => setMobileOpen(false)}
          className="lg:hidden p-1.5 rounded-md text-[#6B7971] hover:text-[#263C33] cursor-pointer"
          aria-label="Close navigation menu"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {/* Workspace Switcher */}
      {!collapsed && (
        <div className="px-3 pt-3 pb-2 relative">
          <button
            onClick={() => setOrgMenuOpen((o) => !o)}
            className="w-full flex items-center justify-between gap-2 px-2.5 py-2 rounded-lg border border-[#E1E7E3] bg-[#F6F8F7] hover:bg-[#EDF2EF] transition-colors text-left cursor-pointer"
          >
            <div className="min-w-0">
              <div className="text-[12.5px] font-semibold text-[#263C33] truncate">
                {activeOrg.name}
              </div>
              <div className="text-[11px] text-[#6B7971] truncate">{activeOrg.roleName}</div>
            </div>
            <ChevronDown className="w-3.5 h-3.5 text-[#6B7971] shrink-0" />
          </button>

          {orgMenuOpen && (
            <div className="absolute left-3 right-3 top-[66px] z-40 bg-white border border-[#E1E7E3] rounded-lg shadow-sm py-1">
              {memberships.map((m) => (
                <button
                  key={m.organizationId}
                  onClick={() => {
                    setOrgMenuOpen(false);
                    onSwitchOrg(m.organizationId);
                  }}
                  className={`w-full px-3 py-2 text-left text-[12.5px] hover:bg-[#F6F8F7] flex flex-col cursor-pointer ${
                    m.organizationId === activeOrg.organizationId ? 'bg-[#F6F8F7] font-semibold text-[#385E4D]' : 'text-[#263C33]'
                  }`}
                >
                  <span className="truncate">{m.name}</span>
                  <span className="text-[11px] text-[#6B7971] font-normal">{m.roleName}</span>
                </button>
              ))}
              <div className="border-t border-[#E1E7E3] mt-1 pt-1">
                <button
                  onClick={() => {
                    setOrgMenuOpen(false);
                    onNewWorkspace();
                  }}
                  className="w-full px-3 py-2 text-left text-[12.5px] text-[#385E4D] font-medium hover:bg-[#F6F8F7] flex items-center gap-1.5 cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  Add or join workspace
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Navigation Modules */}
      <nav className="flex-1 overflow-y-auto px-3 py-2 space-y-0.5" aria-label="Primary navigation">
        {visibleNav.map((item) => {
          const Icon = item.icon;
          const active = activeModule === item.key;
          return (
            <button
              key={item.key}
              onClick={() => {
                onSelectModule(item.key);
                setMobileOpen(false);
              }}
              title={collapsed ? item.label : undefined}
              className={`w-full flex items-center ${collapsed ? 'justify-center px-2' : 'px-2.5'} py-2 rounded-lg text-[13px] transition-colors whitespace-nowrap cursor-pointer ${
                active
                  ? 'bg-[#DCE8DE] text-[#263C33] font-semibold'
                  : 'text-[#6B7971] hover:bg-[#F6F8F7] hover:text-[#263C33] font-medium'
              }`}
            >
              <Icon className={`w-4 h-4 shrink-0 ${active ? 'text-[#385E4D]' : 'text-[#6B7971]'}`} />
              {!collapsed && <span className="ml-2.5 truncate">{item.label}</span>}
            </button>
          );
        })}
      </nav>

      {/* Bottom Profile Summary */}
      <div className="p-3 border-t border-[#E1E7E3]">
        <button
          onClick={() => {
            onSelectModule('settings');
            setMobileOpen(false);
          }}
          className={`w-full flex items-center ${collapsed ? 'justify-center' : 'gap-2.5'} p-1.5 rounded-lg hover:bg-[#F6F8F7] text-left cursor-pointer`}
        >
          <Avatar name={profile.fullName || profile.email} src={profile.avatarUrl} size="sm" />
          {!collapsed && (
            <div className="min-w-0 flex-1">
              <div className="text-[12.5px] font-medium text-[#263C33] truncate">
                {profile.fullName || 'Account'}
              </div>
              <div className="text-[11px] text-[#6B7971] truncate">{profile.email}</div>
            </div>
          )}
        </button>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen bg-[#F6F8F7] text-[#263C33] flex">
      {/* Desktop Sidebar */}
      <aside
        className={`hidden lg:block shrink-0 sticky top-0 h-screen transition-[width] duration-150 ${
          collapsed ? 'w-[68px]' : 'w-[240px]'
        }`}
      >
        {SidebarContent}
      </aside>

      {/* Mobile Drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div className="fixed inset-0 bg-[#263C33]/30" onClick={() => setMobileOpen(false)} />
          <div className="relative w-[248px] max-w-[82vw] h-full z-10">{SidebarContent}</div>
        </div>
      )}

      {/* Main Content Area */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* Compact Top Bar */}
        <header className="sticky top-0 z-30 h-14 bg-white border-b border-[#E1E7E3] px-4 lg:px-7 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              onClick={() => setMobileOpen(true)}
              className="lg:hidden p-1.5 rounded-md text-[#6B7971] hover:text-[#263C33] hover:bg-[#F6F8F7] cursor-pointer"
              aria-label="Open navigation menu"
            >
              <Menu className="w-5 h-5" />
            </button>
            <nav className="flex items-center gap-2 text-[13px] min-w-0" aria-label="Breadcrumb">
              <span className="text-[#6B7971] truncate hidden sm:inline">{activeOrg.name}</span>
              <span className="text-[#C8D3CC] hidden sm:inline">/</span>
              <span className="font-semibold text-[#263C33] truncate">{currentLabel}</span>
            </nav>
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            {/* Global Search */}
            <div className="relative hidden md:block" ref={searchRef}>
              <Search className="w-3.5 h-3.5 text-[#6B7971] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="search"
                placeholder="Search people, roles..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="w-56 lg:w-64 pl-8 pr-3 py-1.5 text-[12.5px] bg-[#F6F8F7] border border-[#E1E7E3] rounded-lg text-[#263C33] placeholder:text-[#6B7971] focus:bg-white focus:border-[#385E4D] focus:outline-none"
                aria-label="Global search"
              />
              {searchResults && (
                <div className="absolute right-0 mt-1.5 w-80 bg-white border border-[#E1E7E3] rounded-[10px] shadow-sm py-2 z-50">
                  {searchResults.employees.length === 0 &&
                  searchResults.departments.length === 0 &&
                  searchResults.jobs.length === 0 ? (
                    <div className="px-4 py-3 text-[12.5px] text-[#6B7971]">No matching records found.</div>
                  ) : (
                    <>
                      {searchResults.employees.length > 0 && (
                        <div className="px-2 pb-1">
                          <div className="px-2 py-1 text-[11px] font-medium text-[#6B7971]">People</div>
                          {searchResults.employees.map((e) => (
                            <button
                              key={e.id}
                              onClick={() => {
                                setSearchQuery('');
                                setSearchResults(null);
                                onSelectModule('people');
                              }}
                              className="w-full px-2 py-1.5 rounded text-left text-[12.5px] hover:bg-[#F6F8F7] flex justify-between cursor-pointer"
                            >
                              <span className="font-medium text-[#263C33]">{e.fullName}</span>
                              <span className="font-mono text-[11px] text-[#6B7971]">{e.employeeCode}</span>
                            </button>
                          ))}
                        </div>
                      )}
                      {searchResults.departments.length > 0 && (
                        <div className="px-2 pt-1 border-t border-[#E1E7E3]">
                          <div className="px-2 py-1 text-[11px] font-medium text-[#6B7971]">Departments</div>
                          {searchResults.departments.map((d) => (
                            <button
                              key={d.id}
                              onClick={() => {
                                setSearchQuery('');
                                setSearchResults(null);
                                onSelectModule('organization');
                              }}
                              className="w-full px-2 py-1.5 rounded text-left text-[12.5px] hover:bg-[#F6F8F7] cursor-pointer"
                            >
                              {d.name}
                            </button>
                          ))}
                        </div>
                      )}
                      {searchResults.jobs.length > 0 && (
                        <div className="px-2 pt-1 border-t border-[#E1E7E3]">
                          <div className="px-2 py-1 text-[11px] font-medium text-[#6B7971]">Open Roles</div>
                          {searchResults.jobs.map((j) => (
                            <button
                              key={j.id}
                              onClick={() => {
                                setSearchQuery('');
                                setSearchResults(null);
                                onSelectModule('recruitment');
                              }}
                              className="w-full px-2 py-1.5 rounded text-left text-[12.5px] hover:bg-[#F6F8F7] cursor-pointer"
                            >
                              {j.title}
                            </button>
                          ))}
                        </div>
                      )}
                    </>
                  )}
                </div>
              )}
            </div>

            {/* Notification Center */}
            <div className="relative">
              <button
                onClick={() => {
                  setNotifOpen((o) => !o);
                  setUserMenuOpen(false);
                }}
                className="relative p-2 rounded-lg text-[#6B7971] hover:text-[#263C33] hover:bg-[#F6F8F7] cursor-pointer"
                aria-label="Notifications"
              >
                <Bell className="w-4 h-4" />
                {unreadCount > 0 && (
                  <span className="absolute top-1 right-1 min-w-[16px] h-4 px-1 rounded-full bg-[#385E4D] text-white text-[10px] font-semibold flex items-center justify-center tabular-nums">
                    {unreadCount}
                  </span>
                )}
              </button>
              {notifOpen && (
                <div className="absolute right-0 mt-1.5 w-80 bg-white border border-[#E1E7E3] rounded-[10px] shadow-sm z-50 overflow-hidden">
                  <div className="px-4 py-3 border-b border-[#E1E7E3] flex items-center justify-between">
                    <span className="text-[13px] font-semibold text-[#263C33]">Notifications</span>
                    {unreadCount > 0 && (
                      <button onClick={markAllRead} className="text-[11.5px] text-[#385E4D] font-medium hover:underline cursor-pointer">
                        Mark all read
                      </button>
                    )}
                  </div>
                  <div className="max-h-72 overflow-y-auto divide-y divide-[#E1E7E3]">
                    {notifications.length === 0 ? (
                      <div className="px-4 py-6 text-center text-[12.5px] text-[#6B7971]">
                        You are all caught up.
                      </div>
                    ) : (
                      notifications.map((n) => (
                        <button
                          key={n.id}
                          onClick={() => markOneRead(n)}
                          className={`w-full px-4 py-3 text-left hover:bg-[#F6F8F7] cursor-pointer ${
                            !n.isRead ? 'bg-[#F3F7F4]' : ''
                          }`}
                        >
                          <div className="text-[12.5px] font-medium text-[#263C33]">{n.title}</div>
                          <div className="text-[12px] text-[#6B7971] mt-0.5 line-clamp-2">{n.message}</div>
                          <div className="text-[11px] text-[#6B7971] mt-1 tabular-nums">
                            {new Date(n.createdAt).toLocaleDateString()} · {n.isRead ? 'Read' : 'Unread'}
                          </div>
                        </button>
                      ))
                    )}
                  </div>
                </div>
              )}
            </div>

            {/* User Profile Dropdown */}
            <div className="relative">
              <button
                onClick={() => {
                  setUserMenuOpen((o) => !o);
                  setNotifOpen(false);
                }}
                className="flex items-center gap-2 p-1 rounded-lg hover:bg-[#F6F8F7] cursor-pointer"
                aria-label="User menu"
              >
                <Avatar name={profile.fullName || profile.email} src={profile.avatarUrl} size="sm" />
              </button>
              {userMenuOpen && (
                <div className="absolute right-0 mt-1.5 w-56 bg-white border border-[#E1E7E3] rounded-[10px] shadow-sm py-1.5 z-50">
                  <div className="px-3.5 py-2 border-b border-[#E1E7E3]">
                    <div className="text-[13px] font-semibold text-[#263C33] truncate">{profile.fullName}</div>
                    <div className="text-[11.5px] text-[#6B7971] truncate">{activeOrg.roleName}</div>
                  </div>
                  <button
                    onClick={() => {
                      setUserMenuOpen(false);
                      onSelectModule('settings');
                    }}
                    className="w-full px-3.5 py-2 text-left text-[12.5px] text-[#263C33] hover:bg-[#F6F8F7] cursor-pointer"
                  >
                    Account & Settings
                  </button>
                  <button
                    onClick={() => {
                      setUserMenuOpen(false);
                      onNewWorkspace();
                    }}
                    className="w-full px-3.5 py-2 text-left text-[12.5px] text-[#263C33] hover:bg-[#F6F8F7] cursor-pointer"
                  >
                    Add or join workspace
                  </button>
                  <button
                    onClick={() => {
                      setUserMenuOpen(false);
                      onSignOut();
                    }}
                    className="w-full px-3.5 py-2 text-left text-[12.5px] text-[#B95656] hover:bg-[#FDF4F4] flex items-center gap-2 cursor-pointer"
                  >
                    <LogOut className="w-3.5 h-3.5" />
                    Sign out
                  </button>
                </div>
              )}
            </div>
          </div>
        </header>

        {/* Workspace Viewport */}
        <main className="flex-1 p-5 lg:p-7 max-w-[1400px] w-full mx-auto">
          {children}
        </main>
      </div>
    </div>
  );
}
