import crypto from 'node:crypto';
import { eq } from 'drizzle-orm';
import { db } from '../db/index.ts';
import { auditLogs, employees, notifications } from '../db/schema.ts';

export const PERMISSION_CATALOG = [
  { key: 'dashboard.executive', module: 'Overview', label: 'Executive dashboard', description: 'View organization-wide workforce analytics.' },
  { key: 'employees.read', module: 'People', label: 'View employees', description: 'Browse employee directory and non-sensitive profiles.' },
  { key: 'employees.write', module: 'People', label: 'Manage employees', description: 'Create, edit, import, and archive employee records.' },
  { key: 'employees.sensitive', module: 'People', label: 'View sensitive fields', description: 'Access compensation bands and emergency contacts.' },
  { key: 'organization.manage', module: 'Organization', label: 'Manage org structure', description: 'Configure departments, teams, designations, and holidays.' },
  { key: 'attendance.manage', module: 'Attendance', label: 'Manage attendance', description: 'View all attendance records and approve corrections.' },
  { key: 'leave.approve', module: 'Time Off', label: 'Approve time off', description: 'Approve or reject employee leave requests.' },
  { key: 'leave.configure', module: 'Time Off', label: 'Configure leave policies', description: 'Create and update leave types and annual allowances.' },
  { key: 'recruitment.manage', module: 'Recruitment', label: 'Manage recruitment', description: 'Create jobs, manage candidates, schedule interviews, and hire.' },
  { key: 'onboarding.manage', module: 'Onboarding', label: 'Manage onboarding', description: 'Assign and manage onboarding and offboarding checklists.' },
  { key: 'performance.manage', module: 'Performance', label: 'Manage performance', description: 'Conduct reviews and view team performance evaluations.' },
  { key: 'documents.manage', module: 'Documents', label: 'Manage all documents', description: 'Upload, verify, and download any employee document.' },
  { key: 'announcements.manage', module: 'Announcements', label: 'Publish announcements', description: 'Post company and department announcements.' },
  { key: 'reports.view', module: 'Reports', label: 'View reports', description: 'Access and export workforce analytics reports.' },
  { key: 'settings.manage', module: 'Settings', label: 'Manage settings & roles', description: 'Configure workspace settings, invitations, roles, and audit logs.' },
] as const;

export const DEFAULT_ROLES = [
  {
    key: 'owner',
    name: 'Organization Owner',
    description: 'Full control over organization, billing settings, roles, and workforce data.',
    permissionKeys: PERMISSION_CATALOG.map((p) => p.key),
  },
  {
    key: 'admin',
    name: 'Administrator',
    description: 'Administrative control over people, policies, roles, and reporting.',
    permissionKeys: PERMISSION_CATALOG.map((p) => p.key),
  },
  {
    key: 'hr_admin',
    name: 'HR Administrator',
    description: 'Manages employees, attendance, leave policies, recruitment, onboarding, documents, and performance.',
    permissionKeys: [
      'dashboard.executive',
      'employees.read',
      'employees.write',
      'employees.sensitive',
      'organization.manage',
      'attendance.manage',
      'leave.approve',
      'leave.configure',
      'recruitment.manage',
      'onboarding.manage',
      'performance.manage',
      'documents.manage',
      'announcements.manage',
      'reports.view',
    ],
  },
  {
    key: 'manager',
    name: 'Manager',
    description: 'Oversees team members, attendance corrections, leave approvals, interviews, and reviews.',
    permissionKeys: [
      'dashboard.executive',
      'employees.read',
      'attendance.manage',
      'leave.approve',
      'recruitment.manage',
      'performance.manage',
      'announcements.manage',
      'reports.view',
    ],
  },
  {
    key: 'employee',
    name: 'Employee',
    description: 'Self-service access to profile, attendance, time off, goals, documents, and announcements.',
    permissionKeys: ['employees.read'],
  },
];

export const DEFAULT_DESIGNATIONS = [
  { title: 'CEO', level: 1, departmentHint: 'Executive' },
  { title: 'Managing Director', level: 2, departmentHint: 'Executive' },
  { title: 'HR Manager', level: 3, departmentHint: 'People & HR' },
  { title: 'HR Executive', level: 6, departmentHint: 'People & HR' },
  { title: 'Department Manager', level: 4, departmentHint: 'Operations' },
  { title: 'Team Lead', level: 5, departmentHint: 'Engineering' },
  { title: 'Senior Employee', level: 6, departmentHint: 'Engineering' },
  { title: 'Junior Employee', level: 7, departmentHint: 'Product' },
  { title: 'Trainee', level: 9, departmentHint: 'Operations' },
  { title: 'Intern', level: 10, departmentHint: 'Design' },
];

export const DEFAULT_LEAVE_TYPES = [
  { name: 'Annual Leave', code: 'ANNUAL', annualAllowance: '18.0', isPaid: true, requiresDocument: false, requiresHrReview: false },
  { name: 'Sick Leave', code: 'SICK', annualAllowance: '12.0', isPaid: true, requiresDocument: true, requiresHrReview: false },
  { name: 'Casual Leave', code: 'CASUAL', annualAllowance: '6.0', isPaid: true, requiresDocument: false, requiresHrReview: false },
  { name: 'Parental Leave', code: 'PARENTAL', annualAllowance: '60.0', isPaid: true, requiresDocument: true, requiresHrReview: true },
  { name: 'Unpaid Leave', code: 'UNPAID', annualAllowance: '30.0', isPaid: false, requiresDocument: false, requiresHrReview: true },
];

export const ALLOWED_DOC_MIMES = new Set([
  'application/pdf',
  'image/png',
  'image/jpeg',
  'image/webp',
  'text/plain',
  'text/csv',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/msword',
]);

export const MAX_UPLOAD_BYTES = 2 * 1024 * 1024; // 2 MB

export function slugify(text: string): string {
  const base = text
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40);
  const suffix = crypto.randomBytes(2).toString('hex');
  return `${base || 'org'}-${suffix}`;
}

export function sanitizeFilename(name: string): string {
  return name.replace(/[^a-zA-Z0-9._-]/g, '_').slice(0, 120) || 'document';
}

export function generateInviteToken(): string {
  return crypto.randomBytes(16).toString('hex').toUpperCase();
}

export function calcDaysInclusive(startDate: string, endDate: string): number {
  const s = new Date(`${startDate}T00:00:00Z`);
  const e = new Date(`${endDate}T00:00:00Z`);
  if (Number.isNaN(s.getTime()) || Number.isNaN(e.getTime()) || e < s) return 0;
  const diffDays = Math.floor((e.getTime() - s.getTime()) / (1000 * 60 * 60 * 24)) + 1;
  // Count weekdays when range > 2 days, else actual days
  let count = 0;
  for (let i = 0; i < diffDays; i++) {
    const d = new Date(s.getTime() + i * 86400000);
    const day = d.getUTCDay();
    if (day !== 0 && day !== 6) count += 1;
  }
  return count > 0 ? count : diffDays;
}

export function todayISO(): string {
  return new Date().toISOString().slice(0, 10);
}

export function csvEscape(value: unknown): string {
  const str = String(value ?? '');
  if (str.includes(',') || str.includes('"') || str.includes('\n')) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export async function logAudit(params: {
  organizationId: string;
  actorProfileId?: string | null;
  actorEmail?: string;
  action: string;
  entityType: string;
  entityId?: string;
  details?: Record<string, unknown>;
}) {
  try {
    await db.insert(auditLogs).values({
      organizationId: params.organizationId,
      actorProfileId: params.actorProfileId ?? null,
      actorEmail: params.actorEmail ?? 'system',
      action: params.action,
      entityType: params.entityType,
      entityId: params.entityId ?? '',
      details: params.details ?? {},
    });
  } catch (err) {
    console.error('Audit log insert failed:', err);
  }
}

export async function notifyProfile(params: {
  organizationId: string;
  recipientProfileId: string;
  title: string;
  message: string;
  category: string;
  linkModule?: string;
}) {
  try {
    await db.insert(notifications).values({
      organizationId: params.organizationId,
      recipientProfileId: params.recipientProfileId,
      title: params.title,
      message: params.message,
      category: params.category,
      linkModule: params.linkModule ?? 'overview',
    });
  } catch (err) {
    console.error('Notification insert failed:', err);
  }
}

export async function wouldCreateCircularManager(
  organizationId: string,
  employeeId: string,
  proposedManagerId: string | null | undefined,
): Promise<boolean> {
  if (!proposedManagerId) return false;
  if (proposedManagerId === employeeId) return true;

  const rows = await db
    .select({ id: employees.id, managerId: employees.managerId })
    .from(employees)
    .where(eq(employees.organizationId, organizationId));

  const managerMap = new Map<string, string | null>();
  for (const r of rows) managerMap.set(r.id, r.managerId);

  let current: string | null | undefined = proposedManagerId;
  const visited = new Set<string>();
  while (current) {
    if (current === employeeId) return true;
    if (visited.has(current)) return true;
    visited.add(current);
    current = managerMap.get(current);
  }
  return false;
}
