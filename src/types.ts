export type ModuleKey =
  | 'overview'
  | 'people'
  | 'organization'
  | 'attendance'
  | 'timeoff'
  | 'recruitment'
  | 'onboarding'
  | 'performance'
  | 'documents'
  | 'announcements'
  | 'reports'
  | 'settings';

export interface UserProfile {
  id: string;
  uid: string;
  email: string;
  fullName: string;
  avatarUrl: string | null;
  phone?: string | null;
  jobTitle?: string | null;
}

export interface OrgMembership {
  organizationId: string;
  name: string;
  slug: string;
  industry: string | null;
  headquarters: string | null;
  timezone: string;
  isDemo: boolean;
  roleKey: string;
  roleName: string;
  permissionKeys: string[];
  joinedAt: string;
}

export interface Department {
  id: string;
  name: string;
  code: string;
  description?: string | null;
  headEmployeeId?: string | null;
  headName?: string | null;
  location?: string | null;
  memberCount?: number;
  teams?: Array<{ id: string; departmentId: string; name: string; description?: string | null; leadName?: string | null }>;
}

export interface Designation {
  id: string;
  title: string;
  level: number;
  departmentHint?: string | null;
}

export interface EmployeeRow {
  id: string;
  employeeCode: string;
  fullName: string;
  email: string;
  phone?: string | null;
  avatarUrl?: string | null;
  departmentId?: string | null;
  departmentName?: string | null;
  teamId?: string | null;
  teamName?: string | null;
  designationId?: string | null;
  designationTitle?: string | null;
  managerId?: string | null;
  managerName?: string | null;
  employmentType: string;
  joiningDate: string;
  status: string;
  location: string;
  skills: string[];
  bio?: string | null;
  compensationBand?: string;
  emergencyContact?: string;
}

export interface ToastMessage {
  id: string;
  type: 'success' | 'error' | 'info';
  text: string;
}

export interface NotificationItem {
  id: string;
  title: string;
  message: string;
  category: string;
  linkModule: string | null;
  isRead: boolean;
  createdAt: string;
}
