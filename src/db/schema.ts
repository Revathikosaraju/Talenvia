import {
  boolean,
  index,
  integer,
  jsonb,
  numeric,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core';

// 1. User Profiles (synced with Firebase Auth UID)
export const profiles = pgTable(
  'profiles',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    uid: text('uid').notNull().unique(),
    email: text('email').notNull(),
    fullName: text('full_name').notNull().default(''),
    avatarUrl: text('avatar_url'),
    phone: text('phone'),
    jobTitle: text('job_title'),
    isActive: boolean('is_active').notNull().default(true),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [index('profiles_email_idx').on(t.email)],
);

// 2. Organizations (Multi-tenant boundary)
export const organizations = pgTable(
  'organizations',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    name: text('name').notNull(),
    slug: text('slug').notNull().unique(),
    industry: text('industry').default('Technology'),
    sizeBand: text('size_band').default('50-200'),
    website: text('website'),
    headquarters: text('headquarters').default('Singapore'),
    officeLocations: jsonb('office_locations').$type<string[]>().notNull().default(['Singapore HQ']),
    timezone: text('timezone').notNull().default('UTC'),
    workingDays: jsonb('working_days')
      .$type<string[]>()
      .notNull()
      .default(['Mon', 'Tue', 'Wed', 'Thu', 'Fri']),
    isDemo: boolean('is_demo').notNull().default(false),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [uniqueIndex('organizations_slug_idx').on(t.slug)],
);

// 3. Permissions Catalog
export const permissions = pgTable('permissions', {
  id: uuid('id').defaultRandom().primaryKey(),
  key: text('key').notNull().unique(),
  module: text('module').notNull(),
  label: text('label').notNull(),
  description: text('description').notNull(),
});

// 4. Roles (Organization-scoped application roles separated from job designations)
export const roles = pgTable(
  'roles',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    organizationId: uuid('organization_id')
      .references(() => organizations.id, { onDelete: 'cascade' })
      .notNull(),
    key: text('key').notNull(), // owner | admin | hr_admin | manager | employee
    name: text('name').notNull(),
    description: text('description').notNull().default(''),
    isSystem: boolean('is_system').notNull().default(true),
    permissionKeys: jsonb('permission_keys').$type<string[]>().notNull().default([]),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [uniqueIndex('roles_org_key_idx').on(t.organizationId, t.key)],
);

// 5. Organization Members (Strict multi-tenant authorization link)
export const organizationMembers = pgTable(
  'organization_members',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    organizationId: uuid('organization_id')
      .references(() => organizations.id, { onDelete: 'cascade' })
      .notNull(),
    profileId: uuid('profile_id')
      .references(() => profiles.id, { onDelete: 'cascade' })
      .notNull(),
    roleId: uuid('role_id')
      .references(() => roles.id, { onDelete: 'restrict' })
      .notNull(),
    status: text('status').notNull().default('active'), // active | invited | suspended
    joinedAt: timestamp('joined_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [
    uniqueIndex('org_members_unique_idx').on(t.organizationId, t.profileId),
    index('org_members_profile_idx').on(t.profileId),
  ],
);

// 6. Designations (Configurable job titles)
export const designations = pgTable(
  'designations',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    organizationId: uuid('organization_id')
      .references(() => organizations.id, { onDelete: 'cascade' })
      .notNull(),
    title: text('title').notNull(),
    level: integer('level').notNull().default(5), // 1 = CEO, 10 = Intern
    departmentHint: text('department_hint'),
    isActive: boolean('is_active').notNull().default(true),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [uniqueIndex('designations_org_title_idx').on(t.organizationId, t.title)],
);

// 7. Work Schedules
export const workSchedules = pgTable(
  'work_schedules',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    organizationId: uuid('organization_id')
      .references(() => organizations.id, { onDelete: 'cascade' })
      .notNull(),
    name: text('name').notNull(),
    startTime: text('start_time').notNull().default('09:00'),
    endTime: text('end_time').notNull().default('18:00'),
    graceMinutes: integer('grace_minutes').notNull().default(15),
    workingDays: jsonb('working_days')
      .$type<string[]>()
      .notNull()
      .default(['Mon', 'Tue', 'Wed', 'Thu', 'Fri']),
    isDefault: boolean('is_default').notNull().default(false),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [index('work_schedules_org_idx').on(t.organizationId)],
);

// 8. Departments
export const departments = pgTable(
  'departments',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    organizationId: uuid('organization_id')
      .references(() => organizations.id, { onDelete: 'cascade' })
      .notNull(),
    name: text('name').notNull(),
    code: text('code').notNull(),
    description: text('description').default(''),
    headEmployeeId: uuid('head_employee_id'),
    location: text('location').default('Singapore HQ'),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [uniqueIndex('departments_org_code_idx').on(t.organizationId, t.code)],
);

// 9. Teams
export const teams = pgTable(
  'teams',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    organizationId: uuid('organization_id')
      .references(() => organizations.id, { onDelete: 'cascade' })
      .notNull(),
    departmentId: uuid('department_id')
      .references(() => departments.id, { onDelete: 'cascade' })
      .notNull(),
    name: text('name').notNull(),
    description: text('description').default(''),
    leadEmployeeId: uuid('lead_employee_id'),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [index('teams_org_dept_idx').on(t.organizationId, t.departmentId)],
);

// 10. Employees
export const employees = pgTable(
  'employees',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    organizationId: uuid('organization_id')
      .references(() => organizations.id, { onDelete: 'cascade' })
      .notNull(),
    profileId: uuid('profile_id').references(() => profiles.id, { onDelete: 'set null' }),
    employeeCode: text('employee_code').notNull(),
    fullName: text('full_name').notNull(),
    email: text('email').notNull(),
    phone: text('phone').default(''),
    avatarUrl: text('avatar_url'),
    departmentId: uuid('department_id').references(() => departments.id, { onDelete: 'set null' }),
    teamId: uuid('team_id').references(() => teams.id, { onDelete: 'set null' }),
    designationId: uuid('designation_id').references(() => designations.id, { onDelete: 'set null' }),
    managerId: uuid('manager_id'),
    workScheduleId: uuid('work_schedule_id').references(() => workSchedules.id, {
      onDelete: 'set null',
    }),
    employmentType: text('employment_type').notNull().default('Full-time'), // Full-time | Part-time | Contract | Intern
    joiningDate: text('joining_date').notNull(), // YYYY-MM-DD
    exitDate: text('exit_date'),
    status: text('status').notNull().default('active'), // active | inactive | archived | onboarding
    location: text('location').notNull().default('Singapore HQ'),
    skills: jsonb('skills').$type<string[]>().notNull().default([]),
    bio: text('bio').default(''),
    emergencyContact: text('emergency_contact').default(''),
    compensationBand: text('compensation_band').default(''), // Protected confidential field
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [
    uniqueIndex('employees_org_code_idx').on(t.organizationId, t.employeeCode),
    uniqueIndex('employees_org_email_idx').on(t.organizationId, t.email),
    index('employees_org_dept_idx').on(t.organizationId, t.departmentId),
    index('employees_org_status_idx').on(t.organizationId, t.status),
  ],
);

// 11. Holidays
export const holidays = pgTable(
  'holidays',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    organizationId: uuid('organization_id')
      .references(() => organizations.id, { onDelete: 'cascade' })
      .notNull(),
    name: text('name').notNull(),
    date: text('date').notNull(), // YYYY-MM-DD
    location: text('location').notNull().default('All Offices'),
    isOptional: boolean('is_optional').notNull().default(false),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [index('holidays_org_date_idx').on(t.organizationId, t.date)],
);

// 12. Attendance Records
export const attendanceRecords = pgTable(
  'attendance_records',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    organizationId: uuid('organization_id')
      .references(() => organizations.id, { onDelete: 'cascade' })
      .notNull(),
    employeeId: uuid('employee_id')
      .references(() => employees.id, { onDelete: 'cascade' })
      .notNull(),
    date: text('date').notNull(), // YYYY-MM-DD
    checkInAt: timestamp('check_in_at', { withTimezone: true }),
    checkOutAt: timestamp('check_out_at', { withTimezone: true }),
    status: text('status').notNull().default('present'), // present | late | half_day | absent | on_leave
    workMinutes: integer('work_minutes').notNull().default(0),
    lateMinutes: integer('late_minutes').notNull().default(0),
    earlyDepartureMinutes: integer('early_departure_minutes').notNull().default(0),
    notes: text('notes').default(''),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [
    uniqueIndex('attendance_org_emp_date_idx').on(t.organizationId, t.employeeId, t.date),
    index('attendance_org_date_idx').on(t.organizationId, t.date),
  ],
);

// 13. Attendance Corrections
export const attendanceCorrections = pgTable(
  'attendance_corrections',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    organizationId: uuid('organization_id')
      .references(() => organizations.id, { onDelete: 'cascade' })
      .notNull(),
    attendanceRecordId: uuid('attendance_record_id').references(() => attendanceRecords.id, {
      onDelete: 'set null',
    }),
    employeeId: uuid('employee_id')
      .references(() => employees.id, { onDelete: 'cascade' })
      .notNull(),
    date: text('date').notNull(), // YYYY-MM-DD
    requestedCheckIn: text('requested_check_in').notNull(), // HH:mm
    requestedCheckOut: text('requested_check_out').notNull(), // HH:mm
    reason: text('reason').notNull(),
    status: text('status').notNull().default('pending'), // pending | approved | rejected
    reviewedBy: uuid('reviewed_by').references(() => profiles.id, { onDelete: 'set null' }),
    reviewComment: text('review_comment').default(''),
    reviewedAt: timestamp('reviewed_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [index('att_corr_org_status_idx').on(t.organizationId, t.status)],
);

// 14. Leave Types
export const leaveTypes = pgTable(
  'leave_types',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    organizationId: uuid('organization_id')
      .references(() => organizations.id, { onDelete: 'cascade' })
      .notNull(),
    name: text('name').notNull(),
    code: text('code').notNull(),
    annualAllowance: numeric('annual_allowance', { precision: 5, scale: 1 }).notNull().default('15'),
    isPaid: boolean('is_paid').notNull().default(true),
    requiresDocument: boolean('requires_document').notNull().default(false),
    requiresHrReview: boolean('requires_hr_review').notNull().default(false),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [uniqueIndex('leave_types_org_code_idx').on(t.organizationId, t.code)],
);

// 15. Leave Balances
export const leaveBalances = pgTable(
  'leave_balances',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    organizationId: uuid('organization_id')
      .references(() => organizations.id, { onDelete: 'cascade' })
      .notNull(),
    employeeId: uuid('employee_id')
      .references(() => employees.id, { onDelete: 'cascade' })
      .notNull(),
    leaveTypeId: uuid('leave_type_id')
      .references(() => leaveTypes.id, { onDelete: 'cascade' })
      .notNull(),
    year: integer('year').notNull(),
    allocatedDays: numeric('allocated_days', { precision: 5, scale: 1 }).notNull().default('0'),
    usedDays: numeric('used_days', { precision: 5, scale: 1 }).notNull().default('0'),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [
    uniqueIndex('leave_balances_unique_idx').on(
      t.organizationId,
      t.employeeId,
      t.leaveTypeId,
      t.year,
    ),
  ],
);

// 16. Leave Requests
export const leaveRequests = pgTable(
  'leave_requests',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    organizationId: uuid('organization_id')
      .references(() => organizations.id, { onDelete: 'cascade' })
      .notNull(),
    employeeId: uuid('employee_id')
      .references(() => employees.id, { onDelete: 'cascade' })
      .notNull(),
    leaveTypeId: uuid('leave_type_id')
      .references(() => leaveTypes.id, { onDelete: 'restrict' })
      .notNull(),
    startDate: text('start_date').notNull(), // YYYY-MM-DD
    endDate: text('end_date').notNull(), // YYYY-MM-DD
    daysCount: numeric('days_count', { precision: 5, scale: 1 }).notNull(),
    reason: text('reason').notNull(),
    attachmentName: text('attachment_name'),
    status: text('status').notNull().default('pending'), // pending | approved | rejected | cancelled
    reviewedBy: uuid('reviewed_by').references(() => profiles.id, { onDelete: 'set null' }),
    reviewComment: text('review_comment').default(''),
    reviewedAt: timestamp('reviewed_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [
    index('leave_requests_org_status_idx').on(t.organizationId, t.status),
    index('leave_requests_emp_dates_idx').on(t.employeeId, t.startDate, t.endDate),
  ],
);

// 17. Job Openings
export const jobOpenings = pgTable(
  'job_openings',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    organizationId: uuid('organization_id')
      .references(() => organizations.id, { onDelete: 'cascade' })
      .notNull(),
    departmentId: uuid('department_id').references(() => departments.id, { onDelete: 'set null' }),
    title: text('title').notNull(),
    location: text('location').notNull().default('Remote / Hybrid'),
    employmentType: text('employment_type').notNull().default('Full-time'),
    openingsCount: integer('openings_count').notNull().default(1),
    salaryRange: text('salary_range').default(''),
    description: text('description').notNull(),
    requirements: text('requirements').default(''),
    status: text('status').notNull().default('open'), // draft | open | paused | closed
    createdBy: uuid('created_by').references(() => profiles.id, { onDelete: 'set null' }),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [index('job_openings_org_status_idx').on(t.organizationId, t.status)],
);

// 18. Candidates
export const candidates = pgTable(
  'candidates',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    organizationId: uuid('organization_id')
      .references(() => organizations.id, { onDelete: 'cascade' })
      .notNull(),
    fullName: text('full_name').notNull(),
    email: text('email').notNull(),
    phone: text('phone').default(''),
    portfolioUrl: text('portfolio_url').default(''),
    resumeFileName: text('resume_file_name').default(''),
    resumeMimeType: text('resume_mime_type').default(''),
    resumeDataBase64: text('resume_data_base64'),
    source: text('source').default('Careers Page'),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [
    uniqueIndex('candidates_org_email_idx').on(t.organizationId, t.email),
    index('candidates_org_idx').on(t.organizationId),
  ],
);

// 19. Job Applications
export const jobApplications = pgTable(
  'job_applications',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    organizationId: uuid('organization_id')
      .references(() => organizations.id, { onDelete: 'cascade' })
      .notNull(),
    jobOpeningId: uuid('job_opening_id')
      .references(() => jobOpenings.id, { onDelete: 'cascade' })
      .notNull(),
    candidateId: uuid('candidate_id')
      .references(() => candidates.id, { onDelete: 'cascade' })
      .notNull(),
    stage: text('stage').notNull().default('applied'), // applied | screening | interview | offer | hired | rejected
    rating: integer('rating').default(0),
    coverNote: text('cover_note').default(''),
    stageHistory: jsonb('stage_history')
      .$type<Array<{ stage: string; changedBy: string; at: string; note?: string }>>()
      .notNull()
      .default([]),
    convertedEmployeeId: uuid('converted_employee_id').references(() => employees.id, {
      onDelete: 'set null',
    }),
    appliedAt: timestamp('applied_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [
    uniqueIndex('applications_job_candidate_idx').on(t.jobOpeningId, t.candidateId),
    index('applications_org_stage_idx').on(t.organizationId, t.stage),
  ],
);

// 20. Interviews
export const interviews = pgTable(
  'interviews',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    organizationId: uuid('organization_id')
      .references(() => organizations.id, { onDelete: 'cascade' })
      .notNull(),
    applicationId: uuid('application_id')
      .references(() => jobApplications.id, { onDelete: 'cascade' })
      .notNull(),
    interviewerEmployeeId: uuid('interviewer_employee_id').references(() => employees.id, {
      onDelete: 'set null',
    }),
    scheduledAt: timestamp('scheduled_at', { withTimezone: true }).notNull(),
    durationMinutes: integer('duration_minutes').notNull().default(45),
    mode: text('mode').notNull().default('Video'), // Video | In-person | Phone
    locationOrLink: text('location_or_link').default(''),
    status: text('status').notNull().default('scheduled'), // scheduled | completed | cancelled
    feedback: text('feedback').default(''),
    recommendation: text('recommendation').default(''), // strong_hire | hire | hold | no_hire
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [index('interviews_org_sched_idx').on(t.organizationId, t.scheduledAt)],
);

// 21. Onboarding Tasks
export const onboardingTasks = pgTable(
  'onboarding_tasks',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    organizationId: uuid('organization_id')
      .references(() => organizations.id, { onDelete: 'cascade' })
      .notNull(),
    employeeId: uuid('employee_id')
      .references(() => employees.id, { onDelete: 'cascade' })
      .notNull(),
    title: text('title').notNull(),
    category: text('category').notNull().default('Orientation'), // Documentation | Setup | Orientation | Training
    ownerEmployeeId: uuid('owner_employee_id').references(() => employees.id, {
      onDelete: 'set null',
    }),
    dueDate: text('due_date').notNull(), // YYYY-MM-DD
    status: text('status').notNull().default('pending'), // pending | in_progress | completed
    notes: text('notes').default(''),
    completedAt: timestamp('completed_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [index('onboarding_org_emp_idx').on(t.organizationId, t.employeeId)],
);

// 22. Offboarding Tasks
export const offboardingTasks = pgTable(
  'offboarding_tasks',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    organizationId: uuid('organization_id')
      .references(() => organizations.id, { onDelete: 'cascade' })
      .notNull(),
    employeeId: uuid('employee_id')
      .references(() => employees.id, { onDelete: 'cascade' })
      .notNull(),
    title: text('title').notNull(),
    category: text('category').notNull().default('Handover'), // Handover | Access Revocation | Assets | Exit Interview
    ownerEmployeeId: uuid('owner_employee_id').references(() => employees.id, {
      onDelete: 'set null',
    }),
    dueDate: text('due_date').notNull(), // YYYY-MM-DD
    status: text('status').notNull().default('pending'), // pending | in_progress | completed
    notes: text('notes').default(''),
    completedAt: timestamp('completed_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [index('offboarding_org_emp_idx').on(t.organizationId, t.employeeId)],
);

// 23. Employee Documents (Private Vault)
export const employeeDocuments = pgTable(
  'employee_documents',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    organizationId: uuid('organization_id')
      .references(() => organizations.id, { onDelete: 'cascade' })
      .notNull(),
    employeeId: uuid('employee_id')
      .references(() => employees.id, { onDelete: 'cascade' })
      .notNull(),
    category: text('category').notNull().default('Contract'), // Contract | Identity | Policy | Certification | Payroll
    title: text('title').notNull(),
    fileName: text('file_name').notNull(),
    mimeType: text('mime_type').notNull(),
    fileSizeBytes: integer('file_size_bytes').notNull().default(0),
    fileDataBase64: text('file_data_base64'),
    verificationStatus: text('verification_status').notNull().default('pending'), // pending | verified | rejected
    version: integer('version').notNull().default(1),
    uploadedBy: uuid('uploaded_by').references(() => profiles.id, { onDelete: 'set null' }),
    verifiedBy: uuid('verified_by').references(() => profiles.id, { onDelete: 'set null' }),
    verifiedAt: timestamp('verified_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [index('documents_org_emp_idx').on(t.organizationId, t.employeeId)],
);

// 24. Performance Goals
export const performanceGoals = pgTable(
  'performance_goals',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    organizationId: uuid('organization_id')
      .references(() => organizations.id, { onDelete: 'cascade' })
      .notNull(),
    employeeId: uuid('employee_id')
      .references(() => employees.id, { onDelete: 'cascade' })
      .notNull(),
    title: text('title').notNull(),
    description: text('description').default(''),
    cycle: text('cycle').notNull().default('2026 H2'),
    targetDate: text('target_date').notNull(),
    progress: integer('progress').notNull().default(0),
    status: text('status').notNull().default('on_track'), // on_track | at_risk | completed
    createdBy: uuid('created_by').references(() => profiles.id, { onDelete: 'set null' }),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [index('perf_goals_org_emp_idx').on(t.organizationId, t.employeeId)],
);

// 25. Performance Reviews (Confidential feedback)
export const performanceReviews = pgTable(
  'performance_reviews',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    organizationId: uuid('organization_id')
      .references(() => organizations.id, { onDelete: 'cascade' })
      .notNull(),
    employeeId: uuid('employee_id')
      .references(() => employees.id, { onDelete: 'cascade' })
      .notNull(),
    reviewerEmployeeId: uuid('reviewer_employee_id').references(() => employees.id, {
      onDelete: 'set null',
    }),
    cycle: text('cycle').notNull().default('2026 H2'),
    selfAssessment: text('self_assessment').default(''),
    managerFeedback: text('manager_feedback').default(''),
    trainingRecommendation: text('training_recommendation').default(''),
    overallRating: integer('overall_rating').default(0), // 1-5
    criteriaScores: jsonb('criteria_scores')
      .$type<Array<{ criterion: string; score: number }>>()
      .notNull()
      .default([]),
    status: text('status').notNull().default('draft'), // draft | self_submitted | completed
    submittedAt: timestamp('submitted_at', { withTimezone: true }),
    completedAt: timestamp('completed_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [index('perf_reviews_org_emp_idx').on(t.organizationId, t.employeeId)],
);

// 26. Announcements
export const announcements = pgTable(
  'announcements',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    organizationId: uuid('organization_id')
      .references(() => organizations.id, { onDelete: 'cascade' })
      .notNull(),
    departmentId: uuid('department_id').references(() => departments.id, { onDelete: 'set null' }),
    scope: text('scope').notNull().default('company'), // company | department
    title: text('title').notNull(),
    body: text('body').notNull(),
    priority: text('priority').notNull().default('normal'), // normal | important
    authorProfileId: uuid('author_profile_id').references(() => profiles.id, {
      onDelete: 'set null',
    }),
    authorName: text('author_name').notNull().default('HR Team'),
    publishedAt: timestamp('published_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [index('announcements_org_pub_idx').on(t.organizationId, t.publishedAt)],
);

// 27. Notifications
export const notifications = pgTable(
  'notifications',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    organizationId: uuid('organization_id')
      .references(() => organizations.id, { onDelete: 'cascade' })
      .notNull(),
    recipientProfileId: uuid('recipient_profile_id')
      .references(() => profiles.id, { onDelete: 'cascade' })
      .notNull(),
    title: text('title').notNull(),
    message: text('message').notNull(),
    category: text('category').notNull().default('general'), // leave | attendance | recruitment | onboarding | performance | announcement | invite
    linkModule: text('link_module').default('overview'),
    isRead: boolean('is_read').notNull().default(false),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [index('notifications_recipient_idx').on(t.organizationId, t.recipientProfileId, t.isRead)],
);

// 28. Invitations
export const invitations = pgTable(
  'invitations',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    organizationId: uuid('organization_id')
      .references(() => organizations.id, { onDelete: 'cascade' })
      .notNull(),
    email: text('email').notNull(),
    roleId: uuid('role_id')
      .references(() => roles.id, { onDelete: 'restrict' })
      .notNull(),
    departmentId: uuid('department_id').references(() => departments.id, { onDelete: 'set null' }),
    designationId: uuid('designation_id').references(() => designations.id, { onDelete: 'set null' }),
    tokenCode: text('token_code').notNull().unique(),
    status: text('status').notNull().default('pending'), // pending | accepted | revoked | expired
    invitedBy: uuid('invited_by').references(() => profiles.id, { onDelete: 'set null' }),
    expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
    acceptedAt: timestamp('accepted_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [
    uniqueIndex('invitations_token_idx').on(t.tokenCode),
    index('invitations_org_status_idx').on(t.organizationId, t.status),
  ],
);

// 29. Audit Logs
export const auditLogs = pgTable(
  'audit_logs',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    organizationId: uuid('organization_id')
      .references(() => organizations.id, { onDelete: 'cascade' })
      .notNull(),
    actorProfileId: uuid('actor_profile_id').references(() => profiles.id, {
      onDelete: 'set null',
    }),
    actorEmail: text('actor_email').notNull().default('system'),
    action: text('action').notNull(),
    entityType: text('entity_type').notNull(),
    entityId: text('entity_id').default(''),
    details: jsonb('details').$type<Record<string, unknown>>().notNull().default({}),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [index('audit_logs_org_created_idx').on(t.organizationId, t.createdAt)],
);
