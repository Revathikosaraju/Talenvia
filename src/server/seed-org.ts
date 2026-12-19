import { eq } from 'drizzle-orm';
import { db } from '../db/index.ts';
import {
  announcements,
  attendanceCorrections,
  attendanceRecords,
  candidates,
  departments,
  designations,
  employeeDocuments,
  employees,
  holidays,
  interviews,
  jobApplications,
  jobOpenings,
  leaveBalances,
  leaveRequests,
  leaveTypes,
  notifications,
  offboardingTasks,
  onboardingTasks,
  organizationMembers,
  organizations,
  performanceGoals,
  performanceReviews,
  permissions,
  roles,
  teams,
  workSchedules,
} from '../db/schema.ts';
import {
  DEFAULT_DESIGNATIONS,
  DEFAULT_LEAVE_TYPES,
  DEFAULT_ROLES,
  PERMISSION_CATALOG,
  logAudit,
  slugify,
} from './constants.ts';

export async function ensurePermissionsCatalog() {
  for (const p of PERMISSION_CATALOG) {
    await db
      .insert(permissions)
      .values({
        key: p.key,
        module: p.module,
        label: p.label,
        description: p.description,
      })
      .onConflictDoNothing({ target: permissions.key });
  }
}

export async function bootstrapOrganization(params: {
  name: string;
  industry?: string;
  sizeBand?: string;
  headquarters?: string;
  timezone?: string;
  isDemo?: boolean;
  ownerProfileId: string;
  ownerEmail: string;
  ownerFullName: string;
  ownerAvatarUrl?: string | null;
}) {
  await ensurePermissionsCatalog();

  const [org] = await db
    .insert(organizations)
    .values({
      name: params.name.trim(),
      slug: slugify(params.name),
      industry: params.industry ?? 'Technology',
      sizeBand: params.sizeBand ?? '50-200',
      headquarters: params.headquarters ?? 'Singapore',
      officeLocations: [params.headquarters ?? 'Singapore HQ'],
      timezone: params.timezone ?? 'Asia/Singapore',
      workingDays: ['Mon', 'Tue', 'Wed', 'Thu', 'Fri'],
      isDemo: Boolean(params.isDemo),
    })
    .returning();

  const insertedRoles = await db
    .insert(roles)
    .values(
      DEFAULT_ROLES.map((r) => ({
        organizationId: org.id,
        key: r.key,
        name: r.name,
        description: r.description,
        isSystem: true,
        permissionKeys: [...r.permissionKeys],
      })),
    )
    .returning();

  const ownerRole = insertedRoles.find((r) => r.key === 'owner')!;

  await db.insert(organizationMembers).values({
    organizationId: org.id,
    profileId: params.ownerProfileId,
    roleId: ownerRole.id,
    status: 'active',
  });

  const insertedDesignations = await db
    .insert(designations)
    .values(
      DEFAULT_DESIGNATIONS.map((d) => ({
        organizationId: org.id,
        title: d.title,
        level: d.level,
        departmentHint: d.departmentHint,
      })),
    )
    .returning();

  const [defaultSchedule] = await db
    .insert(workSchedules)
    .values({
      organizationId: org.id,
      name: 'Standard Office Hours',
      startTime: '09:00',
      endTime: '18:00',
      graceMinutes: 15,
      workingDays: ['Mon', 'Tue', 'Wed', 'Thu', 'Fri'],
      isDefault: true,
    })
    .returning();

  const insertedLeaveTypes = await db
    .insert(leaveTypes)
    .values(
      DEFAULT_LEAVE_TYPES.map((lt) => ({
        organizationId: org.id,
        ...lt,
      })),
    )
    .returning();

  if (!params.isDemo) {
    // Minimal clean starting department + owner employee record
    const [execDept] = await db
      .insert(departments)
      .values({
        organizationId: org.id,
        name: 'Executive',
        code: 'EXEC',
        description: 'Leadership and organizational strategy.',
        location: org.headquarters ?? 'Headquarters',
      })
      .returning();

    const ceoDesig = insertedDesignations.find((d) => d.title === 'CEO');
    const [ownerEmp] = await db
      .insert(employees)
      .values({
        organizationId: org.id,
        profileId: params.ownerProfileId,
        employeeCode: 'TV-0001',
        fullName: params.ownerFullName || params.ownerEmail.split('@')[0],
        email: params.ownerEmail,
        avatarUrl: params.ownerAvatarUrl ?? null,
        departmentId: execDept.id,
        designationId: ceoDesig?.id ?? null,
        workScheduleId: defaultSchedule.id,
        employmentType: 'Full-time',
        joiningDate: new Date().toISOString().slice(0, 10),
        status: 'active',
        location: org.headquarters ?? 'Headquarters',
        skills: ['Leadership', 'Strategy'],
      })
      .returning();

    await db
      .update(departments)
      .set({ headEmployeeId: ownerEmp.id })
      .where(eq(departments.id, execDept.id));

    const year = new Date().getUTCFullYear();
    await db.insert(leaveBalances).values(
      insertedLeaveTypes.map((lt) => ({
        organizationId: org.id,
        employeeId: ownerEmp.id,
        leaveTypeId: lt.id,
        year,
        allocatedDays: lt.annualAllowance,
        usedDays: '0.0',
      })),
    );

    await logAudit({
      organizationId: org.id,
      actorProfileId: params.ownerProfileId,
      actorEmail: params.ownerEmail,
      action: 'organization.created',
      entityType: 'organization',
      entityId: org.id,
      details: { name: org.name },
    });
  }

  return {
    organization: org,
    roles: insertedRoles,
    designations: insertedDesignations,
    defaultSchedule,
    leaveTypes: insertedLeaveTypes,
  };
}

export async function seedSampleWorkspace(params: {
  ownerProfileId: string;
  ownerEmail: string;
  ownerFullName: string;
  ownerAvatarUrl?: string | null;
}) {
  const boot = await bootstrapOrganization({
    name: 'Northstar Labs',
    industry: 'B2B Software',
    sizeBand: '50-200',
    headquarters: 'Singapore HQ',
    timezone: 'Asia/Singapore',
    isDemo: true,
    ownerProfileId: params.ownerProfileId,
    ownerEmail: params.ownerEmail,
    ownerFullName: params.ownerFullName,
    ownerAvatarUrl: params.ownerAvatarUrl,
  });

  const orgId = boot.organization.id;
  await db
    .update(organizations)
    .set({
      website: 'https://northstarlabs.example',
      officeLocations: ['Singapore HQ', 'Bengaluru Studio', 'London Remote'],
    })
    .where(eq(organizations.id, orgId));

  // Departments
  const deptRows = await db
    .insert(departments)
    .values([
      { organizationId: orgId, name: 'Executive', code: 'EXEC', description: 'Company leadership and governance.', location: 'Singapore HQ' },
      { organizationId: orgId, name: 'Engineering', code: 'ENG', description: 'Platform, web, and infrastructure engineering.', location: 'Singapore HQ' },
      { organizationId: orgId, name: 'Product & Design', code: 'PROD', description: 'Product management, UX research, and design systems.', location: 'Singapore HQ' },
      { organizationId: orgId, name: 'People & HR', code: 'HR', description: 'Talent acquisition, onboarding, and employee experience.', location: 'Singapore HQ' },
      { organizationId: orgId, name: 'Operations', code: 'OPS', description: 'Workplace operations, compliance, and customer success.', location: 'Bengaluru Studio' },
      { organizationId: orgId, name: 'Finance', code: 'FIN', description: 'Financial planning, payroll coordination, and accounting.', location: 'London Remote' },
    ])
    .returning();

  const dMap = new Map(deptRows.map((d) => [d.code, d.id]));
  const desigMap = new Map(boot.designations.map((d) => [d.title, d.id]));

  // Teams
  const teamRows = await db
    .insert(teams)
    .values([
      { organizationId: orgId, departmentId: dMap.get('ENG')!, name: 'Core Platform', description: 'APIs, PostgreSQL, and security architecture.' },
      { organizationId: orgId, departmentId: dMap.get('ENG')!, name: 'Frontend Experience', description: 'Web application UI and accessibility.' },
      { organizationId: orgId, departmentId: dMap.get('PROD')!, name: 'Design Systems', description: 'Component tokens and interaction patterns.' },
      { organizationId: orgId, departmentId: dMap.get('HR')!, name: 'Talent & Culture', description: 'Recruiting, onboarding, and reviews.' },
      { organizationId: orgId, departmentId: dMap.get('OPS')!, name: 'Client Operations', description: 'Implementation and support workflows.' },
    ])
    .returning();
  const tMap = new Map(teamRows.map((t) => [t.name, t.id]));

  // Fictional employees (owner linked to current signed-in user!)
  const samplePeople = [
    {
      code: 'NS-1001',
      name: params.ownerFullName || 'Aarav Mehta',
      email: params.ownerEmail,
      dept: 'EXEC',
      team: null,
      desig: 'CEO',
      avatar: params.ownerAvatarUrl ?? '/src/assets/images/avatar_hr_director_1797676228462.jpg',
      type: 'Full-time',
      join: '2023-03-01',
      status: 'active',
      loc: 'Singapore HQ',
      skills: ['Strategy', 'People Leadership', 'Fundraising'],
      comp: 'Executive Band A',
      linkProfile: true,
    },
    {
      code: 'NS-1002',
      name: 'Priya Nair',
      email: 'priya.nair@northstarlabs.example',
      dept: 'HR',
      team: 'Talent & Culture',
      desig: 'HR Manager',
      avatar: '/src/assets/images/avatar_hr_director_1797676228462.jpg',
      type: 'Full-time',
      join: '2023-06-15',
      status: 'active',
      loc: 'Singapore HQ',
      skills: ['People Ops', 'Compensation', 'Employee Relations'],
      comp: 'L6 — $112k–$128k',
      linkProfile: false,
    },
    {
      code: 'NS-1003',
      name: 'Kenji Sato',
      email: 'kenji.sato@northstarlabs.example',
      dept: 'ENG',
      team: 'Core Platform',
      desig: 'Department Manager',
      avatar: '/src/assets/images/avatar_eng_lead_1797676228426.jpg',
      type: 'Full-time',
      join: '2023-08-01',
      status: 'active',
      loc: 'Singapore HQ',
      skills: ['TypeScript', 'PostgreSQL', 'Distributed Systems'],
      comp: 'L7 — $145k–$165k',
      linkProfile: false,
    },
    {
      code: 'NS-1004',
      name: 'Hannah Lindqvist',
      email: 'hannah.l@northstarlabs.example',
      dept: 'OPS',
      team: 'Client Operations',
      desig: 'Department Manager',
      avatar: '/src/assets/images/avatar_ops_manager_1797676227287.jpg',
      type: 'Full-time',
      join: '2024-01-10',
      status: 'active',
      loc: 'London Remote',
      skills: ['Operations', 'Process Design', 'Vendor Management'],
      comp: 'L6 — $108k–$122k',
      linkProfile: false,
    },
    {
      code: 'NS-1005',
      name: 'Rohan Kulkarni',
      email: 'rohan.k@northstarlabs.example',
      dept: 'ENG',
      team: 'Core Platform',
      desig: 'Team Lead',
      avatar: null,
      type: 'Full-time',
      join: '2024-03-18',
      status: 'active',
      loc: 'Bengaluru Studio',
      skills: ['Node.js', 'SQL', 'Security'],
      comp: 'L5 — $92k–$105k',
      linkProfile: false,
    },
    {
      code: 'NS-1006',
      name: 'Maya Patel',
      email: 'maya.patel@northstarlabs.example',
      dept: 'PROD',
      team: 'Design Systems',
      desig: 'Team Lead',
      avatar: null,
      type: 'Full-time',
      join: '2024-04-22',
      status: 'active',
      loc: 'Singapore HQ',
      skills: ['Figma', 'Accessibility', 'Design Systems'],
      comp: 'L5 — $98k–$112k',
      linkProfile: false,
    },
    {
      code: 'NS-1007',
      name: 'Daniel Brooks',
      email: 'daniel.b@northstarlabs.example',
      dept: 'FIN',
      team: null,
      desig: 'Senior Employee',
      avatar: null,
      type: 'Full-time',
      join: '2024-07-08',
      status: 'active',
      loc: 'London Remote',
      skills: ['FP&A', 'Audit Compliance', 'Excel Modeling'],
      comp: 'L5 — $96k–$110k',
      linkProfile: false,
    },
    {
      code: 'NS-1008',
      name: 'Mei Lin Tan',
      email: 'meilin.tan@northstarlabs.example',
      dept: 'ENG',
      team: 'Frontend Experience',
      desig: 'Senior Employee',
      avatar: null,
      type: 'Full-time',
      join: '2024-09-02',
      status: 'active',
      loc: 'Singapore HQ',
      skills: ['TypeScript', 'CSS Architecture', 'Testing'],
      comp: 'L5 — $104k–$118k',
      linkProfile: false,
    },
    {
      code: 'NS-1009',
      name: 'Arjun Reddy',
      email: 'arjun.reddy@northstarlabs.example',
      dept: 'HR',
      team: 'Talent & Culture',
      desig: 'HR Executive',
      avatar: null,
      type: 'Full-time',
      join: '2025-02-10',
      status: 'active',
      loc: 'Bengaluru Studio',
      skills: ['Recruiting', 'Interview Coordination', 'Onboarding'],
      comp: 'L3 — $54k–$64k',
      linkProfile: false,
    },
    {
      code: 'NS-1010',
      name: 'Claire Moreau',
      email: 'claire.m@northstarlabs.example',
      dept: 'PROD',
      team: 'Design Systems',
      desig: 'Junior Employee',
      avatar: null,
      type: 'Full-time',
      join: '2025-06-16',
      status: 'active',
      loc: 'London Remote',
      skills: ['User Research', 'Prototyping', 'Wireframing'],
      comp: 'L3 — $66k–$74k',
      linkProfile: false,
    },
    {
      code: 'NS-1011',
      name: 'Nikhil Rao',
      email: 'nikhil.rao@northstarlabs.example',
      dept: 'OPS',
      team: 'Client Operations',
      desig: 'Trainee',
      avatar: null,
      type: 'Contract',
      join: '2026-10-05',
      status: 'onboarding',
      loc: 'Bengaluru Studio',
      skills: ['Customer Onboarding', 'SQL Basics', 'Documentation'],
      comp: 'L2 — $42k–$48k',
      linkProfile: false,
    },
    {
      code: 'NS-1012',
      name: 'Sofia Chen',
      email: 'sofia.chen@northstarlabs.example',
      dept: 'ENG',
      team: 'Frontend Experience',
      desig: 'Intern',
      avatar: null,
      type: 'Intern',
      join: '2026-11-16',
      status: 'onboarding',
      loc: 'Singapore HQ',
      skills: ['HTML5', 'TypeScript', 'Playwright'],
      comp: 'Internship Stipend',
      linkProfile: false,
    },
  ];

  const insertedEmps = await db
    .insert(employees)
    .values(
      samplePeople.map((p) => ({
        organizationId: orgId,
        profileId: p.linkProfile ? params.ownerProfileId : null,
        employeeCode: p.code,
        fullName: p.name,
        email: p.email,
        phone: '+65 6123 48' + p.code.slice(-2),
        avatarUrl: p.avatar,
        departmentId: dMap.get(p.dept) ?? null,
        teamId: p.team ? (tMap.get(p.team) ?? null) : null,
        designationId: desigMap.get(p.desig) ?? null,
        workScheduleId: boot.defaultSchedule.id,
        employmentType: p.type,
        joiningDate: p.join,
        status: p.status,
        location: p.loc,
        skills: p.skills,
        compensationBand: p.comp,
        emergencyContact: 'Primary Contact (+65 9800 01' + p.code.slice(-2) + ')',
      })),
    )
    .returning();

  const eByCode = new Map(insertedEmps.map((e) => [e.employeeCode, e]));
  const ceo = eByCode.get('NS-1001')!;
  const priya = eByCode.get('NS-1002')!;
  const kenji = eByCode.get('NS-1003')!;
  const hannah = eByCode.get('NS-1004')!;
  const rohan = eByCode.get('NS-1005')!;
  const maya = eByCode.get('NS-1006')!;
  const nikhil = eByCode.get('NS-1011')!;
  const sofia = eByCode.get('NS-1012')!;

  // Set reporting lines (strictly acyclic hierarchy)
  const reportingPairs: Array<[string, string]> = [
    ['NS-1002', 'NS-1001'],
    ['NS-1003', 'NS-1001'],
    ['NS-1004', 'NS-1001'],
    ['NS-1007', 'NS-1001'],
    ['NS-1006', 'NS-1001'],
    ['NS-1005', 'NS-1003'],
    ['NS-1008', 'NS-1003'],
    ['NS-1012', 'NS-1008'],
    ['NS-1009', 'NS-1002'],
    ['NS-1010', 'NS-1006'],
    ['NS-1011', 'NS-1004'],
  ];
  for (const [childCode, mgrCode] of reportingPairs) {
    await db
      .update(employees)
      .set({ managerId: eByCode.get(mgrCode)!.id })
      .where(eq(employees.id, eByCode.get(childCode)!.id));
  }

  // Set department heads
  await db.update(departments).set({ headEmployeeId: ceo.id }).where(eq(departments.id, dMap.get('EXEC')!));
  await db.update(departments).set({ headEmployeeId: kenji.id }).where(eq(departments.id, dMap.get('ENG')!));
  await db.update(departments).set({ headEmployeeId: maya.id }).where(eq(departments.id, dMap.get('PROD')!));
  await db.update(departments).set({ headEmployeeId: priya.id }).where(eq(departments.id, dMap.get('HR')!));
  await db.update(departments).set({ headEmployeeId: hannah.id }).where(eq(departments.id, dMap.get('OPS')!));
  await db.update(departments).set({ headEmployeeId: eByCode.get('NS-1007')!.id }).where(eq(departments.id, dMap.get('FIN')!));

  // Holidays
  const year = new Date().getUTCFullYear();
  await db.insert(holidays).values([
    { organizationId: orgId, name: 'New Year Day', date: `${year + 1}-01-01`, location: 'All Offices', isOptional: false },
    { organizationId: orgId, name: 'Lunar New Year', date: `${year + 1}-02-06`, location: 'Singapore HQ', isOptional: false },
    { organizationId: orgId, name: 'Year-End Company Break', date: `${year}-12-25`, location: 'All Offices', isOptional: false },
    { organizationId: orgId, name: 'Winter Solstice Wellness Day', date: `${year}-12-21`, location: 'All Offices', isOptional: true },
  ]);

  // Leave balances for all employees
  const ltMap = new Map(boot.leaveTypes.map((l) => [l.code, l]));
  const balanceInserts = [];
  for (const emp of insertedEmps) {
    for (const lt of boot.leaveTypes) {
      const used = lt.code === 'ANNUAL' ? (emp.employeeCode.endsWith('3') ? '6.0' : emp.employeeCode.endsWith('5') ? '4.0' : '2.0')
        : lt.code === 'SICK' ? (emp.employeeCode.endsWith('4') ? '2.0' : '1.0')
        : '0.0';
      balanceInserts.push({
        organizationId: orgId,
        employeeId: emp.id,
        leaveTypeId: lt.id,
        year,
        allocatedDays: lt.annualAllowance,
        usedDays: used,
      });
    }
  }
  await db.insert(leaveBalances).values(balanceInserts);

  // Attendance records across last 10 weekdays
  const now = new Date();
  const attRows = [];
  let addedDays = 0;
  for (let offset = 1; addedDays < 10; offset++) {
    const d = new Date(now.getTime() - offset * 86400000);
    const day = d.getUTCDay();
    if (day === 0 || day === 6) continue;
    const dateStr = d.toISOString().slice(0, 10);
    for (const [idx, emp] of insertedEmps.entries()) {
      const isLate = (idx + offset) % 7 === 0;
      const isLeave = idx === 6 && offset === 1;
      if (isLeave) {
        attRows.push({
          organizationId: orgId,
          employeeId: emp.id,
          date: dateStr,
          status: 'on_leave',
          workMinutes: 0,
          lateMinutes: 0,
          earlyDepartureMinutes: 0,
          notes: 'Approved annual leave',
        });
      } else {
        const inHour = isLate ? 9 : 8;
        const inMin = isLate ? 32 : 48 + (idx % 10);
        const checkIn = new Date(`${dateStr}T${String(inHour).padStart(2, '0')}:${String(inMin).padStart(2, '0')}:00Z`);
        const checkOut = new Date(`${dateStr}T17:${String(45 + (idx % 14)).padStart(2, '0')}:00Z`);
        const workMins = Math.round((checkOut.getTime() - checkIn.getTime()) / 60000);
        attRows.push({
          organizationId: orgId,
          employeeId: emp.id,
          date: dateStr,
          checkInAt: checkIn,
          checkOutAt: checkOut,
          status: isLate ? 'late' : 'present',
          workMinutes: workMins,
          lateMinutes: isLate ? 17 : 0,
          earlyDepartureMinutes: 0,
          notes: '',
        });
      }
    }
    addedDays++;
  }
  await db.insert(attendanceRecords).values(attRows);

  // Pending attendance correction
  await db.insert(attendanceCorrections).values({
    organizationId: orgId,
    employeeId: rohan.id,
    date: new Date(now.getTime() - 2 * 86400000).toISOString().slice(0, 10),
    requestedCheckIn: '09:00',
    requestedCheckOut: '18:10',
    reason: 'Badge reader offline at Bengaluru entrance during morning check-in.',
    status: 'pending',
  });

  // Leave requests
  const fmt = (daysAhead: number) => new Date(now.getTime() + daysAhead * 86400000).toISOString().slice(0, 10);
  await db.insert(leaveRequests).values([
    {
      organizationId: orgId,
      employeeId: eByCode.get('NS-1008')!.id,
      leaveTypeId: ltMap.get('ANNUAL')!.id,
      startDate: fmt(5),
      endDate: fmt(7),
      daysCount: '3.0',
      reason: 'Family trip planned for year-end break.',
      status: 'pending',
    },
    {
      organizationId: orgId,
      employeeId: eByCode.get('NS-1010')!.id,
      leaveTypeId: ltMap.get('CASUAL')!.id,
      startDate: fmt(3),
      endDate: fmt(3),
      daysCount: '1.0',
      reason: 'Personal administrative appointment.',
      status: 'pending',
    },
    {
      organizationId: orgId,
      employeeId: eByCode.get('NS-1007')!.id,
      leaveTypeId: ltMap.get('ANNUAL')!.id,
      startDate: fmt(-1),
      endDate: fmt(1),
      daysCount: '3.0',
      reason: 'Scheduled winter holiday.',
      status: 'approved',
      reviewedBy: params.ownerProfileId,
      reviewComment: 'Approved — coverage arranged with Finance.',
      reviewedAt: new Date(),
    },
  ]);

  // Recruitment Jobs
  const jobRows = await db
    .insert(jobOpenings)
    .values([
      {
        organizationId: orgId,
        departmentId: dMap.get('ENG')!,
        title: 'Senior Backend Engineer (PostgreSQL)',
        location: 'Singapore HQ / Hybrid',
        employmentType: 'Full-time',
        openingsCount: 2,
        salaryRange: '$130k–$155k',
        description: 'Design resilient multi-tenant PostgreSQL schemas, transactional APIs, and security boundaries for our SaaS workforce platform.',
        requirements: '5+ years Node.js/TypeScript, deep PostgreSQL indexing & RLS experience, automated testing discipline.',
        status: 'open',
        createdBy: params.ownerProfileId,
      },
      {
        organizationId: orgId,
        departmentId: dMap.get('PROD')!,
        title: 'Staff Product Designer',
        location: 'London Remote',
        employmentType: 'Full-time',
        openingsCount: 1,
        salaryRange: '$125k–$145k',
        description: 'Shape calm, high-density enterprise workflows, design systems, and WCAG 2.2 AA accessible patterns.',
        requirements: 'Strong B2B SaaS portfolio, Figma systems expertise, research-driven iteration.',
        status: 'open',
        createdBy: params.ownerProfileId,
      },
      {
        organizationId: orgId,
        departmentId: dMap.get('OPS')!,
        title: 'People Operations Specialist',
        location: 'Bengaluru Studio',
        employmentType: 'Full-time',
        openingsCount: 1,
        salaryRange: '$58k–$72k',
        description: 'Coordinate onboarding programs, compliance documentation, and employee lifecycle operations.',
        requirements: '3+ years HR operations experience, detail orientation, excellent communication.',
        status: 'open',
        createdBy: params.ownerProfileId,
      },
    ])
    .returning();

  // Candidates & Applications
  const candRows = await db
    .insert(candidates)
    .values([
      { organizationId: orgId, fullName: 'Elena Rostova', email: 'elena.rostova@example.org', phone: '+44 7700 900112', source: 'Careers Page', resumeFileName: 'Elena_Rostova_CV.pdf' },
      { organizationId: orgId, fullName: 'Marcus Tan', email: 'marcus.tan@example.org', phone: '+65 9122 3344', source: 'Referral', resumeFileName: 'Marcus_Tan_Resume.pdf' },
      { organizationId: orgId, fullName: 'Kavya Sharma', email: 'kavya.sharma@example.org', phone: '+91 98450 22311', source: 'LinkedIn', resumeFileName: 'Kavya_Sharma_Profile.pdf' },
      { organizationId: orgId, fullName: 'Liam O’Connor', email: 'liam.oconnor@example.org', phone: '+44 7700 900881', source: 'Careers Page', resumeFileName: 'Liam_OConnor_Portfolio.pdf' },
      { organizationId: orgId, fullName: 'Zara Ibrahim', email: 'zara.ibrahim@example.org', phone: '+65 9811 4521', source: 'Referral', resumeFileName: 'Zara_Ibrahim_CV.pdf' },
    ])
    .returning();

  const appRows = await db
    .insert(jobApplications)
    .values([
      {
        organizationId: orgId,
        jobOpeningId: jobRows[0].id,
        candidateId: candRows[1].id,
        stage: 'offer',
        rating: 5,
        coverNote: 'Deep PostgreSQL partitioning and security engineering background.',
        stageHistory: [{ stage: 'applied', changedBy: 'System', at: fmt(-14) }, { stage: 'interview', changedBy: 'Kenji Sato', at: fmt(-7) }, { stage: 'offer', changedBy: 'Priya Nair', at: fmt(-2) }],
      },
      {
        organizationId: orgId,
        jobOpeningId: jobRows[0].id,
        candidateId: candRows[4].id,
        stage: 'interview',
        rating: 4,
        coverNote: 'Built multi-tenant billing and RBAC pipelines in TypeScript.',
        stageHistory: [{ stage: 'applied', changedBy: 'System', at: fmt(-9) }, { stage: 'interview', changedBy: 'Kenji Sato', at: fmt(-3) }],
      },
      {
        organizationId: orgId,
        jobOpeningId: jobRows[1].id,
        candidateId: candRows[0].id,
        stage: 'screening',
        rating: 4,
        coverNote: 'Led design systems for a 200-person fintech SaaS suite.',
        stageHistory: [{ stage: 'applied', changedBy: 'System', at: fmt(-5) }, { stage: 'screening', changedBy: 'Maya Patel', at: fmt(-2) }],
      },
      {
        organizationId: orgId,
        jobOpeningId: jobRows[2].id,
        candidateId: candRows[2].id,
        stage: 'applied',
        rating: 0,
        coverNote: 'Four years coordinating hiring and onboarding across distributed teams.',
        stageHistory: [{ stage: 'applied', changedBy: 'System', at: fmt(-1) }],
      },
      {
        organizationId: orgId,
        jobOpeningId: jobRows[1].id,
        candidateId: candRows[3].id,
        stage: 'interview',
        rating: 4,
        coverNote: 'Specialized in enterprise data tables and accessibility compliance.',
        stageHistory: [{ stage: 'applied', changedBy: 'System', at: fmt(-10) }, { stage: 'interview', changedBy: 'Maya Patel', at: fmt(-4) }],
      },
    ])
    .returning();

  await db.insert(interviews).values([
    {
      organizationId: orgId,
      applicationId: appRows[1].id,
      interviewerEmployeeId: kenji.id,
      scheduledAt: new Date(now.getTime() + 2 * 86400000),
      durationMinutes: 60,
      mode: 'Video',
      locationOrLink: 'https://meet.example/talenvia-eng-panel',
      status: 'scheduled',
    },
    {
      organizationId: orgId,
      applicationId: appRows[4].id,
      interviewerEmployeeId: maya.id,
      scheduledAt: new Date(now.getTime() + 4 * 86400000),
      durationMinutes: 45,
      mode: 'Video',
      locationOrLink: 'https://meet.example/talenvia-design-review',
      status: 'scheduled',
    },
  ]);

  // Onboarding & Offboarding
  await db.insert(onboardingTasks).values([
    { organizationId: orgId, employeeId: nikhil.id, title: 'Submit signed employment agreement', category: 'Documentation', ownerEmployeeId: priya.id, dueDate: fmt(-2), status: 'completed', completedAt: new Date() },
    { organizationId: orgId, employeeId: nikhil.id, title: 'Provision SSO and workspace access', category: 'Setup', ownerEmployeeId: rohan.id, dueDate: fmt(1), status: 'in_progress' },
    { organizationId: orgId, employeeId: nikhil.id, title: 'Complete client operations shadowing', category: 'Training', ownerEmployeeId: hannah.id, dueDate: fmt(7), status: 'pending' },
    { organizationId: orgId, employeeId: sofia.id, title: 'Verify identity & tax documentation', category: 'Documentation', ownerEmployeeId: priya.id, dueDate: fmt(0), status: 'completed', completedAt: new Date() },
    { organizationId: orgId, employeeId: sofia.id, title: 'Frontend architecture orientation', category: 'Orientation', ownerEmployeeId: kenji.id, dueDate: fmt(4), status: 'pending' },
  ]);

  await db.insert(offboardingTasks).values([
    { organizationId: orgId, employeeId: eByCode.get('NS-1009')!.id, title: 'Template: Knowledge transfer checklist', category: 'Handover', ownerEmployeeId: priya.id, dueDate: fmt(30), status: 'pending', notes: 'Prepared sample checklist for role transition review.' },
  ]);

  // Sample Documents (fictional metadata + lightweight text payload)
  const samplePayload = Buffer.from('Fictional Talenvia sample employment summary document for demonstration purposes.').toString('base64');
  await db.insert(employeeDocuments).values([
    { organizationId: orgId, employeeId: priya.id, category: 'Contract', title: 'Employment Agreement — 2023', fileName: 'priya_nair_agreement_2023.txt', mimeType: 'text/plain', fileSizeBytes: 82, fileDataBase64: samplePayload, verificationStatus: 'verified', uploadedBy: params.ownerProfileId, verifiedBy: params.ownerProfileId, verifiedAt: new Date() },
    { organizationId: orgId, employeeId: kenji.id, category: 'Certification', title: 'PostgreSQL Security Certification', fileName: 'kenji_sato_postgres_cert.txt', mimeType: 'text/plain', fileSizeBytes: 82, fileDataBase64: samplePayload, verificationStatus: 'verified', uploadedBy: params.ownerProfileId, verifiedBy: params.ownerProfileId, verifiedAt: new Date() },
    { organizationId: orgId, employeeId: nikhil.id, category: 'Identity', title: 'ID Verification Packet', fileName: 'nikhil_rao_id_packet.txt', mimeType: 'text/plain', fileSizeBytes: 82, fileDataBase64: samplePayload, verificationStatus: 'pending', uploadedBy: params.ownerProfileId },
  ]);

  // Performance Goals & Reviews
  await db.insert(performanceGoals).values([
    { organizationId: orgId, employeeId: kenji.id, title: 'Achieve 99.95% API uptime across Q4 migrations', description: 'Zero unplanned downtime during PostgreSQL schema upgrades.', cycle: '2026 H2', targetDate: fmt(14), progress: 86, status: 'on_track', createdBy: params.ownerProfileId },
    { organizationId: orgId, employeeId: priya.id, title: 'Reduce time-to-hire below 28 days', description: 'Streamline structured interview scheduling and feedback SLAs.', cycle: '2026 H2', targetDate: fmt(20), progress: 72, status: 'on_track', createdBy: params.ownerProfileId },
    { organizationId: orgId, employeeId: maya.id, title: 'Ship WCAG 2.2 AA audit for core modules', description: 'Verify contrast, focus management, and keyboard shortcuts.', cycle: '2026 H2', targetDate: fmt(10), progress: 100, status: 'completed', createdBy: params.ownerProfileId },
    { organizationId: orgId, employeeId: rohan.id, title: 'Automate integration test coverage for RBAC routes', description: 'Add multi-tenant isolation assertions across all protected endpoints.', cycle: '2026 H2', targetDate: fmt(18), progress: 54, status: 'at_risk', createdBy: params.ownerProfileId },
  ]);

  await db.insert(performanceReviews).values([
    {
      organizationId: orgId,
      employeeId: kenji.id,
      reviewerEmployeeId: ceo.id,
      cycle: '2026 H2',
      selfAssessment: 'Delivered multi-tenant schema isolation and mentored two engineers into senior roles.',
      managerFeedback: 'Consistent technical judgment and reliable cross-team execution.',
      trainingRecommendation: 'Executive architecture communication workshop.',
      overallRating: 5,
      criteriaScores: [
        { criterion: 'Execution & Quality', score: 5 },
        { criterion: 'Collaboration', score: 4 },
        { criterion: 'Ownership', score: 5 },
      ],
      status: 'completed',
      submittedAt: new Date(now.getTime() - 6 * 86400000),
      completedAt: new Date(now.getTime() - 2 * 86400000),
    },
    {
      organizationId: orgId,
      employeeId: priya.id,
      reviewerEmployeeId: ceo.id,
      cycle: '2026 H2',
      selfAssessment: 'Standardized onboarding checklists across Singapore, Bengaluru, and London.',
      managerFeedback: '',
      trainingRecommendation: '',
      overallRating: 0,
      criteriaScores: [],
      status: 'self_submitted',
      submittedAt: new Date(now.getTime() - 1 * 86400000),
    },
  ]);

  // Announcements
  await db.insert(announcements).values([
    {
      organizationId: orgId,
      scope: 'company',
      title: '2026 Year-End Holiday Schedule & Office Closure',
      body: 'Offices across Singapore, Bengaluru, and London will observe the annual holiday closure from December 25 through December 27. Please coordinate any pending approvals with your manager before December 22.',
      priority: 'important',
      authorProfileId: params.ownerProfileId,
      authorName: params.ownerFullName || 'People Team',
    },
    {
      organizationId: orgId,
      departmentId: dMap.get('ENG')!,
      scope: 'department',
      title: 'Q1 Engineering Planning Kickoff',
      body: 'Engineering leads will review platform scalability priorities and hiring targets on Tuesday at 10:00 SGT.',
      priority: 'normal',
      authorProfileId: params.ownerProfileId,
      authorName: 'Kenji Sato',
    },
  ]);

  // Notifications
  await db.insert(notifications).values([
    {
      organizationId: orgId,
      recipientProfileId: params.ownerProfileId,
      title: '2 pending leave requests awaiting review',
      message: 'Mei Lin Tan and Claire Moreau submitted time-off requests requiring manager approval.',
      category: 'leave',
      linkModule: 'timeoff',
      isRead: false,
    },
    {
      organizationId: orgId,
      recipientProfileId: params.ownerProfileId,
      title: 'Attendance correction submitted',
      message: 'Rohan Kulkarni requested a check-in adjustment for Bengaluru Studio.',
      category: 'attendance',
      linkModule: 'attendance',
      isRead: false,
    },
    {
      organizationId: orgId,
      recipientProfileId: params.ownerProfileId,
      title: 'Performance self-assessment ready',
      message: 'Priya Nair submitted her 2026 H2 self-assessment for review.',
      category: 'performance',
      linkModule: 'performance',
      isRead: false,
    },
  ]);

  await logAudit({
    organizationId: orgId,
    actorProfileId: params.ownerProfileId,
    actorEmail: params.ownerEmail,
    action: 'workspace.demo_seeded',
    entityType: 'organization',
    entityId: orgId,
    details: { employeeCount: insertedEmps.length, departmentCount: deptRows.length },
  });

  return boot.organization;
}
