import { Router } from 'express';
import { z } from 'zod';
import { and, asc, desc, eq, gte, ilike, inArray, or, sql } from 'drizzle-orm';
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
  invitations,
  jobApplications,
  jobOpenings,
  leaveBalances,
  leaveRequests,
  leaveTypes,
  onboardingTasks,
  organizationMembers,
  organizations,
  performanceGoals,
  performanceReviews,
  profiles,
  roles,
  teams,
  workSchedules,
} from '../db/schema.ts';
import {
  hasPermission,
  isAdminOrHR,
  requireAuth,
  requireOrgMember,
  requirePermission,
  type AuthRequest,
} from '../middleware/auth.ts';
import {
  ALLOWED_DOC_MIMES,
  MAX_UPLOAD_BYTES,
  csvEscape,
  logAudit,
  notifyProfile,
  sanitizeFilename,
  todayISO,
  wouldCreateCircularManager,
} from './constants.ts';
import { bootstrapOrganization, seedSampleWorkspace } from './seed-org.ts';

export const coreRouter = Router();

// --- Public Health ---
coreRouter.get('/health', (_req, res) => {
  res.json({ status: 'ok', service: 'talenvia-api' });
});

// --- Public Careers Board (org-scoped, exposes only published open positions) ---
coreRouter.get('/public/careers/:slug', async (req, res) => {
  try {
    const slug = String(req.params.slug || '').trim().toLowerCase();
    const [org] = await db
      .select({ id: organizations.id, name: organizations.name, slug: organizations.slug, headquarters: organizations.headquarters, industry: organizations.industry })
      .from(organizations)
      .where(eq(organizations.slug, slug))
      .limit(1);

    if (!org) {
      res.status(404).json({ error: 'Organization careers board not found.' });
      return;
    }

    const jobs = await db
      .select({
        id: jobOpenings.id,
        title: jobOpenings.title,
        location: jobOpenings.location,
        employmentType: jobOpenings.employmentType,
        openingsCount: jobOpenings.openingsCount,
        salaryRange: jobOpenings.salaryRange,
        description: jobOpenings.description,
        requirements: jobOpenings.requirements,
        departmentName: departments.name,
        createdAt: jobOpenings.createdAt,
      })
      .from(jobOpenings)
      .leftJoin(departments, eq(jobOpenings.departmentId, departments.id))
      .where(and(eq(jobOpenings.organizationId, org.id), eq(jobOpenings.status, 'open')))
      .orderBy(desc(jobOpenings.createdAt));

    res.json({ organization: org, jobs });
  } catch (err) {
    console.error('Public careers error:', err);
    res.status(500).json({ error: 'Unable to load open positions.' });
  }
});

const publicApplySchema = z.object({
  jobOpeningId: z.string().uuid(),
  fullName: z.string().trim().min(2).max(120),
  email: z.string().trim().email().max(160),
  phone: z.string().trim().max(40).optional().default(''),
  portfolioUrl: z.string().trim().max(300).optional().default(''),
  coverNote: z.string().trim().max(2000).optional().default(''),
  resumeFileName: z.string().trim().max(120).optional().default(''),
  resumeMimeType: z.string().trim().max(120).optional().default(''),
  resumeDataBase64: z.string().optional(),
});

coreRouter.post('/public/careers/:slug/apply', async (req, res) => {
  try {
    const slug = String(req.params.slug || '').trim().toLowerCase();
    const parsed = publicApplySchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Please complete all required application fields.', details: parsed.error.flatten() });
      return;
    }

    const data = parsed.data;
    if (data.portfolioUrl && !/^https?:\/\//i.test(data.portfolioUrl)) {
      res.status(400).json({ error: 'Portfolio URL must start with http:// or https://.' });
      return;
    }

    if (data.resumeDataBase64) {
      if (!ALLOWED_DOC_MIMES.has(data.resumeMimeType)) {
        res.status(400).json({ error: 'Unsupported resume file type. Please upload PDF, DOCX, PNG, JPG, or TXT.' });
        return;
      }
      const bytes = Buffer.from(data.resumeDataBase64, 'base64').byteLength;
      if (bytes > MAX_UPLOAD_BYTES) {
        res.status(400).json({ error: 'Resume file exceeds the 2 MB limit.' });
        return;
      }
    }

    const [org] = await db
      .select({ id: organizations.id })
      .from(organizations)
      .where(eq(organizations.slug, slug))
      .limit(1);

    if (!org) {
      res.status(404).json({ error: 'Organization not found.' });
      return;
    }

    const [job] = await db
      .select({ id: jobOpenings.id, title: jobOpenings.title })
      .from(jobOpenings)
      .where(and(eq(jobOpenings.id, data.jobOpeningId), eq(jobOpenings.organizationId, org.id), eq(jobOpenings.status, 'open')))
      .limit(1);

    if (!job) {
      res.status(404).json({ error: 'This position is no longer accepting applications.' });
      return;
    }

    const [candidate] = await db
      .insert(candidates)
      .values({
        organizationId: org.id,
        fullName: data.fullName,
        email: data.email.toLowerCase(),
        phone: data.phone,
        portfolioUrl: data.portfolioUrl,
        resumeFileName: data.resumeFileName ? sanitizeFilename(data.resumeFileName) : '',
        resumeMimeType: data.resumeMimeType || '',
        resumeDataBase64: data.resumeDataBase64 || null,
        source: 'Careers Page',
      })
      .onConflictDoUpdate({
        target: [candidates.organizationId, candidates.email],
        set: { fullName: data.fullName, phone: data.phone },
      })
      .returning({ id: candidates.id });

    await db
      .insert(jobApplications)
      .values({
        organizationId: org.id,
        jobOpeningId: job.id,
        candidateId: candidate.id,
        stage: 'applied',
        coverNote: data.coverNote,
        stageHistory: [{ stage: 'applied', changedBy: 'Careers Portal', at: todayISO() }],
      })
      .onConflictDoNothing();

    res.status(201).json({ success: true, message: `Application received for ${job.title}.` });
  } catch (err) {
    console.error('Public application error:', err);
    res.status(500).json({ error: 'Could not submit application.' });
  }
});

// --- Authenticated Session & Memberships ---
coreRouter.get('/me', requireAuth, async (req: AuthRequest, res) => {
  try {
    const profile = req.profile!;
    const memberships = await db
      .select({
        organizationId: organizations.id,
        name: organizations.name,
        slug: organizations.slug,
        industry: organizations.industry,
        headquarters: organizations.headquarters,
        timezone: organizations.timezone,
        isDemo: organizations.isDemo,
        roleKey: roles.key,
        roleName: roles.name,
        permissionKeys: roles.permissionKeys,
        joinedAt: organizationMembers.joinedAt,
      })
      .from(organizationMembers)
      .innerJoin(organizations, eq(organizationMembers.organizationId, organizations.id))
      .innerJoin(roles, eq(organizationMembers.roleId, roles.id))
      .where(and(eq(organizationMembers.profileId, profile.id), eq(organizationMembers.status, 'active')))
      .orderBy(asc(organizationMembers.joinedAt));

    res.json({ profile, memberships });
  } catch (err) {
    console.error('Failed to fetch /me:', err);
    res.status(500).json({ error: 'Failed to load user session.' });
  }
});

const updateProfileSchema = z.object({
  fullName: z.string().trim().min(2).max(120),
  phone: z.string().trim().max(40).optional().default(''),
  jobTitle: z.string().trim().max(80).optional().default(''),
});

coreRouter.put('/profile', requireAuth, async (req: AuthRequest, res) => {
  try {
    const parsed = updateProfileSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid profile details.' });
      return;
    }
    const [updated] = await db
      .update(profiles)
      .set({
        fullName: parsed.data.fullName,
        phone: parsed.data.phone,
        jobTitle: parsed.data.jobTitle,
        updatedAt: new Date(),
      })
      .where(eq(profiles.id, req.profile!.id))
      .returning({
        id: profiles.id,
        uid: profiles.uid,
        email: profiles.email,
        fullName: profiles.fullName,
        avatarUrl: profiles.avatarUrl,
        phone: profiles.phone,
        jobTitle: profiles.jobTitle,
      });
    res.json({ profile: updated });
  } catch (err) {
    console.error('Update profile error:', err);
    res.status(500).json({ error: 'Failed to update profile.' });
  }
});

// --- Create New Organization ---
const createOrgSchema = z.object({
  name: z.string().trim().min(2).max(100),
  industry: z.string().trim().max(80).optional().default('Technology'),
  sizeBand: z.string().trim().max(40).optional().default('11-50'),
  headquarters: z.string().trim().max(100).optional().default('Singapore'),
  timezone: z.string().trim().max(60).optional().default('Asia/Singapore'),
});

coreRouter.post('/organizations', requireAuth, async (req: AuthRequest, res) => {
  try {
    const parsed = createOrgSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Please provide a valid organization name.' });
      return;
    }
    const p = req.profile!;
    const boot = await bootstrapOrganization({
      ...parsed.data,
      isDemo: false,
      ownerProfileId: p.id,
      ownerEmail: p.email,
      ownerFullName: p.fullName,
      ownerAvatarUrl: p.avatarUrl,
    });
    res.status(201).json({ organization: boot.organization });
  } catch (err) {
    console.error('Create organization failed:', err);
    res.status(500).json({ error: 'Failed to create organization.' });
  }
});

// --- Launch Isolated Sample Workspace (private to current user) ---
coreRouter.post('/organizations/demo', requireAuth, async (req: AuthRequest, res) => {
  try {
    const p = req.profile!;
    const org = await seedSampleWorkspace({
      ownerProfileId: p.id,
      ownerEmail: p.email,
      ownerFullName: p.fullName,
      ownerAvatarUrl: p.avatarUrl,
    });
    res.status(201).json({ organization: org });
  } catch (err) {
    console.error('Seed sample workspace failed:', err);
    res.status(500).json({ error: 'Failed to create sample workspace.' });
  }
});

// --- Accept Invitation Code ---
const acceptInviteSchema = z.object({
  tokenCode: z.string().trim().min(6).max(64),
});

coreRouter.post('/invitations/accept', requireAuth, async (req: AuthRequest, res) => {
  try {
    const parsed = acceptInviteSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Enter a valid invitation code.' });
      return;
    }
    const code = parsed.data.tokenCode.toUpperCase();
    const p = req.profile!;

    const result = await db.transaction(async (tx) => {
      const [invite] = await tx
        .select()
        .from(invitations)
        .where(and(eq(invitations.tokenCode, code), eq(invitations.status, 'pending')))
        .limit(1);

      if (!invite) return { error: 'Invitation code is invalid or already used.', status: 404 as const };
      if (invite.expiresAt < new Date()) return { error: 'This invitation has expired.', status: 410 as const };

      // Strict email match check when invitation targets a specific email
      if (invite.email.toLowerCase() !== p.email.toLowerCase()) {
        return { error: `This invitation was issued for ${invite.email}. Sign in with that account to accept.`, status: 403 as const };
      }

      // Role is strictly enforced from the invitation record — user cannot escalate role
      await tx
        .insert(organizationMembers)
        .values({
          organizationId: invite.organizationId,
          profileId: p.id,
          roleId: invite.roleId,
          status: 'active',
        })
        .onConflictDoNothing();

      // Link or create employee record
      const [existingEmp] = await tx
        .select({ id: employees.id })
        .from(employees)
        .where(and(eq(employees.organizationId, invite.organizationId), eq(employees.email, p.email.toLowerCase())))
        .limit(1);

      if (existingEmp) {
        await tx.update(employees).set({ profileId: p.id, status: 'active' }).where(eq(employees.id, existingEmp.id));
      } else {
        const [{ count }] = await tx
          .select({ count: sql<number>`count(*)::int` })
          .from(employees)
          .where(eq(employees.organizationId, invite.organizationId));
        const empCode = `TV-${String((count || 0) + 1001).padStart(4, '0')}`;
        const [newEmp] = await tx
          .insert(employees)
          .values({
            organizationId: invite.organizationId,
            profileId: p.id,
            employeeCode: empCode,
            fullName: p.fullName || p.email.split('@')[0],
            email: p.email.toLowerCase(),
            avatarUrl: p.avatarUrl,
            departmentId: invite.departmentId,
            designationId: invite.designationId,
            employmentType: 'Full-time',
            joiningDate: todayISO(),
            status: 'active',
            location: 'Headquarters',
          })
          .returning();

        const lTypes = await tx.select().from(leaveTypes).where(eq(leaveTypes.organizationId, invite.organizationId));
        const year = new Date().getUTCFullYear();
        if (lTypes.length > 0) {
          await tx.insert(leaveBalances).values(
            lTypes.map((lt) => ({
              organizationId: invite.organizationId,
              employeeId: newEmp.id,
              leaveTypeId: lt.id,
              year,
              allocatedDays: lt.annualAllowance,
              usedDays: '0.0',
            })),
          );
        }
      }

      await tx
        .update(invitations)
        .set({ status: 'accepted', acceptedAt: new Date() })
        .where(eq(invitations.id, invite.id));

      return { organizationId: invite.organizationId, status: 200 as const };
    });

    if ('error' in result) {
      res.status(result.status).json({ error: result.error });
      return;
    }

    await logAudit({
      organizationId: result.organizationId,
      actorProfileId: p.id,
      actorEmail: p.email,
      action: 'invitation.accepted',
      entityType: 'invitation',
      details: { email: p.email },
    });

    res.json({ success: true, organizationId: result.organizationId });
  } catch (err) {
    console.error('Accept invitation error:', err);
    res.status(500).json({ error: 'Failed to accept invitation.' });
  }
});

// --- Dashboard (Executive & Employee Self-Service, computed from live PostgreSQL) ---
coreRouter.get('/dashboard', requireAuth, requireOrgMember, async (req: AuthRequest, res) => {
  try {
    const ctx = req.authCtx!;
    const orgId = ctx.organizationId;
    const deptFilter = typeof req.query.departmentId === 'string' && req.query.departmentId ? req.query.departmentId : null;
    const rangeDays = Math.min(Math.max(Number(req.query.days) || 14, 7), 90);
    const sinceDate = new Date(Date.now() - rangeDays * 86400000).toISOString().slice(0, 10);
    const today = todayISO();

    const empWhere = deptFilter
      ? and(eq(employees.organizationId, orgId), eq(employees.departmentId, deptFilter))
      : eq(employees.organizationId, orgId);

    const allEmps = await db
      .select({
        id: employees.id,
        fullName: employees.fullName,
        email: employees.email,
        avatarUrl: employees.avatarUrl,
        status: employees.status,
        joiningDate: employees.joiningDate,
        departmentId: employees.departmentId,
        departmentName: departments.name,
        designationTitle: designations.title,
      })
      .from(employees)
      .leftJoin(departments, eq(employees.departmentId, departments.id))
      .leftJoin(designations, eq(employees.designationId, designations.id))
      .where(empWhere);

    const activeEmps = allEmps.filter((e) => e.status === 'active' || e.status === 'onboarding');
    const filteredEmpIds = activeEmps.map((e) => e.id);

    const deptRows = await db
      .select({ id: departments.id, name: departments.name, code: departments.code })
      .from(departments)
      .where(eq(departments.organizationId, orgId));

    const deptDistMap = new Map<string, number>();
    for (const d of deptRows) deptDistMap.set(d.name, 0);
    for (const e of activeEmps) {
      const name = e.departmentName ?? 'Unassigned';
      deptDistMap.set(name, (deptDistMap.get(name) ?? 0) + 1);
    }
    const departmentDistribution = Array.from(deptDistMap.entries())
      .map(([name, count]) => ({ name, count }))
      .filter((d) => d.count > 0)
      .sort((a, b) => b.count - a.count);

    // Attendance trend & rate
    const attRows =
      filteredEmpIds.length > 0
        ? await db
            .select()
            .from(attendanceRecords)
            .where(
              and(
                eq(attendanceRecords.organizationId, orgId),
                gte(attendanceRecords.date, sinceDate),
                inArray(attendanceRecords.employeeId, filteredEmpIds),
              ),
            )
            .orderBy(asc(attendanceRecords.date))
        : [];

    const presentOrLate = attRows.filter((a) => a.status === 'present' || a.status === 'late').length;
    const attendanceRate = attRows.length > 0 ? Math.round((presentOrLate / attRows.length) * 1000) / 10 : 100;

    const trendMap = new Map<string, { date: string; present: number; late: number; leave: number }>();
    for (const r of attRows) {
      const cur = trendMap.get(r.date) ?? { date: r.date.slice(5), present: 0, late: 0, leave: 0 };
      if (r.status === 'present') cur.present += 1;
      else if (r.status === 'late') cur.late += 1;
      else if (r.status === 'on_leave') cur.leave += 1;
      trendMap.set(r.date, cur);
    }
    const attendanceTrends = Array.from(trendMap.values()).slice(-10);

    // Headcount growth by joining month
    const monthCounts = new Map<string, number>();
    const sortedJoiners = [...activeEmps].sort((a, b) => a.joiningDate.localeCompare(b.joiningDate));
    let running = 0;
    for (const e of sortedJoiners) {
      running += 1;
      const ym = e.joiningDate.slice(0, 7);
      monthCounts.set(ym, running);
    }
    const workforceGrowth = Array.from(monthCounts.entries())
      .slice(-8)
      .map(([month, headcount]) => ({ month, headcount }));

    const pendingLeaves = await db
      .select({
        id: leaveRequests.id,
        employeeName: employees.fullName,
        leaveType: leaveTypes.name,
        startDate: leaveRequests.startDate,
        endDate: leaveRequests.endDate,
        daysCount: leaveRequests.daysCount,
        reason: leaveRequests.reason,
        createdAt: leaveRequests.createdAt,
      })
      .from(leaveRequests)
      .innerJoin(employees, eq(leaveRequests.employeeId, employees.id))
      .innerJoin(leaveTypes, eq(leaveRequests.leaveTypeId, leaveTypes.id))
      .where(and(eq(leaveRequests.organizationId, orgId), eq(leaveRequests.status, 'pending')))
      .orderBy(desc(leaveRequests.createdAt))
      .limit(6);

    const pendingCorrections = await db
      .select({
        id: attendanceCorrections.id,
        employeeName: employees.fullName,
        date: attendanceCorrections.date,
        reason: attendanceCorrections.reason,
      })
      .from(attendanceCorrections)
      .innerJoin(employees, eq(attendanceCorrections.employeeId, employees.id))
      .where(and(eq(attendanceCorrections.organizationId, orgId), eq(attendanceCorrections.status, 'pending')))
      .limit(5);

    const onLeaveToday = await db
      .select({ count: sql<number>`count(*)::int` })
      .from(leaveRequests)
      .where(
        and(
          eq(leaveRequests.organizationId, orgId),
          eq(leaveRequests.status, 'approved'),
          sql`${leaveRequests.startDate} <= ${today} AND ${leaveRequests.endDate} >= ${today}`,
        ),
      );

    const openJobsCount = await db
      .select({ count: sql<number>`count(*)::int` })
      .from(jobOpenings)
      .where(and(eq(jobOpenings.organizationId, orgId), eq(jobOpenings.status, 'open')));

    const stageRows = await db
      .select({ stage: jobApplications.stage, count: sql<number>`count(*)::int` })
      .from(jobApplications)
      .where(eq(jobApplications.organizationId, orgId))
      .groupBy(jobApplications.stage);

    const upcomingHolidays = await db
      .select()
      .from(holidays)
      .where(and(eq(holidays.organizationId, orgId), gte(holidays.date, today)))
      .orderBy(asc(holidays.date))
      .limit(5);

    const recentAnnouncements = await db
      .select()
      .from(announcements)
      .where(eq(announcements.organizationId, orgId))
      .orderBy(desc(announcements.publishedAt))
      .limit(4);

    const recentJoiners = [...activeEmps]
      .sort((a, b) => b.joiningDate.localeCompare(a.joiningDate))
      .slice(0, 5);

    const joinedLast90 = activeEmps.filter((e) => e.joiningDate >= new Date(Date.now() - 90 * 86400000).toISOString().slice(0, 10)).length;

    // Self-service data for current employee
    let selfService = null;
    if (ctx.employeeId) {
      const [todayAtt] = await db
        .select()
        .from(attendanceRecords)
        .where(
          and(
            eq(attendanceRecords.organizationId, orgId),
            eq(attendanceRecords.employeeId, ctx.employeeId),
            eq(attendanceRecords.date, today),
          ),
        )
        .limit(1);

      const year = new Date().getUTCFullYear();
      const myBalances = await db
        .select({
          id: leaveBalances.id,
          leaveTypeName: leaveTypes.name,
          allocatedDays: leaveBalances.allocatedDays,
          usedDays: leaveBalances.usedDays,
        })
        .from(leaveBalances)
        .innerJoin(leaveTypes, eq(leaveBalances.leaveTypeId, leaveTypes.id))
        .where(and(eq(leaveBalances.organizationId, orgId), eq(leaveBalances.employeeId, ctx.employeeId), eq(leaveBalances.year, year)));

      const myTasks = await db
        .select()
        .from(onboardingTasks)
        .where(and(eq(onboardingTasks.organizationId, orgId), eq(onboardingTasks.employeeId, ctx.employeeId)))
        .limit(5);

      const myGoals = await db
        .select()
        .from(performanceGoals)
        .where(and(eq(performanceGoals.organizationId, orgId), eq(performanceGoals.employeeId, ctx.employeeId)))
        .limit(5);

      selfService = { todayAttendance: todayAtt ?? null, leaveBalances: myBalances, onboardingTasks: myTasks, goals: myGoals };
    }

    res.json({
      metrics: {
        totalWorkforce: activeEmps.length,
        recentGrowth: joinedLast90,
        attendanceRate,
        onLeaveToday: onLeaveToday[0]?.count ?? 0,
        pendingApprovals: pendingLeaves.length + pendingCorrections.length,
        activeDepartments: deptRows.length,
        openPositions: openJobsCount[0]?.count ?? 0,
      },
      departments: deptRows,
      workforceGrowth,
      departmentDistribution,
      attendanceTrends,
      recruitmentPipeline: ['applied', 'screening', 'interview', 'offer', 'hired'].map((s) => ({
        stage: s,
        count: stageRows.find((r) => r.stage === s)?.count ?? 0,
      })),
      pendingLeaves,
      pendingCorrections,
      recentJoiners,
      upcomingHolidays,
      recentAnnouncements,
      selfService,
    });
  } catch (err) {
    console.error('Dashboard fetch error:', err);
    res.status(500).json({ error: 'Failed to load dashboard metrics.' });
  }
});

// --- Global Search ---
coreRouter.get('/search', requireAuth, requireOrgMember, async (req: AuthRequest, res) => {
  try {
    const q = String(req.query.q ?? '').trim();
    if (!q || q.length < 2) {
      res.json({ employees: [], departments: [], jobs: [], announcements: [] });
      return;
    }
    const orgId = req.authCtx!.organizationId;
    const pattern = `%${q}%`;

    const [empRes, deptRes, jobRes, annRes] = await Promise.all([
      db
        .select({ id: employees.id, fullName: employees.fullName, employeeCode: employees.employeeCode, email: employees.email })
        .from(employees)
        .where(and(eq(employees.organizationId, orgId), or(ilike(employees.fullName, pattern), ilike(employees.email, pattern), ilike(employees.employeeCode, pattern))))
        .limit(5),
      db
        .select({ id: departments.id, name: departments.name, code: departments.code })
        .from(departments)
        .where(and(eq(departments.organizationId, orgId), ilike(departments.name, pattern)))
        .limit(4),
      db
        .select({ id: jobOpenings.id, title: jobOpenings.title, status: jobOpenings.status })
        .from(jobOpenings)
        .where(and(eq(jobOpenings.organizationId, orgId), ilike(jobOpenings.title, pattern)))
        .limit(4),
      db
        .select({ id: announcements.id, title: announcements.title })
        .from(announcements)
        .where(and(eq(announcements.organizationId, orgId), ilike(announcements.title, pattern)))
        .limit(3),
    ]);

    res.json({ employees: empRes, departments: deptRes, jobs: jobRes, announcements: annRes });
  } catch (err) {
    console.error('Search error:', err);
    res.status(500).json({ error: 'Search failed.' });
  }
});

// --- Organization Settings ---
coreRouter.get('/organization', requireAuth, requireOrgMember, async (req: AuthRequest, res) => {
  try {
    const [org] = await db
      .select()
      .from(organizations)
      .where(eq(organizations.id, req.authCtx!.organizationId))
      .limit(1);
    res.json({ organization: org });
  } catch (err) {
    console.error('Get org error:', err);
    res.status(500).json({ error: 'Failed to load organization.' });
  }
});

const updateOrgSchema = z.object({
  name: z.string().trim().min(2).max(100),
  industry: z.string().trim().max(80).optional(),
  sizeBand: z.string().trim().max(40).optional(),
  website: z.string().trim().max(200).optional(),
  headquarters: z.string().trim().max(120).optional(),
  timezone: z.string().trim().max(60).optional(),
  officeLocations: z.array(z.string().trim().min(1).max(80)).optional(),
  workingDays: z.array(z.string()).optional(),
});

coreRouter.patch('/organization', requireAuth, requireOrgMember, requirePermission('organization.manage'), async (req: AuthRequest, res) => {
  try {
    const parsed = updateOrgSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid organization settings.' });
      return;
    }
    if (parsed.data.website && parsed.data.website.length > 0 && !/^https?:\/\//i.test(parsed.data.website)) {
      res.status(400).json({ error: 'Website URL must start with http:// or https://.' });
      return;
    }
    const [updated] = await db
      .update(organizations)
      .set({ ...parsed.data, updatedAt: new Date() })
      .where(eq(organizations.id, req.authCtx!.organizationId))
      .returning();

    await logAudit({
      organizationId: req.authCtx!.organizationId,
      actorProfileId: req.authCtx!.profile.id,
      actorEmail: req.authCtx!.profile.email,
      action: 'organization.updated',
      entityType: 'organization',
      entityId: updated.id,
      details: { name: updated.name },
    });

    res.json({ organization: updated });
  } catch (err) {
    console.error('Update org error:', err);
    res.status(500).json({ error: 'Failed to update organization settings.' });
  }
});

// --- Departments, Teams, Designations, Holidays, Work Schedules ---
coreRouter.get('/departments', requireAuth, requireOrgMember, async (req: AuthRequest, res) => {
  try {
    const orgId = req.authCtx!.organizationId;
    const deptRows = await db.select().from(departments).where(eq(departments.organizationId, orgId)).orderBy(asc(departments.name));
    const teamRows = await db.select().from(teams).where(eq(teams.organizationId, orgId)).orderBy(asc(teams.name));
    const empRows = await db
      .select({ id: employees.id, fullName: employees.fullName, departmentId: employees.departmentId, status: employees.status })
      .from(employees)
      .where(eq(employees.organizationId, orgId));
    const empById = new Map(empRows.map((e) => [e.id, e]));

    const enriched = deptRows.map((d) => ({
      ...d,
      headName: d.headEmployeeId ? empById.get(d.headEmployeeId)?.fullName ?? null : null,
      memberCount: empRows.filter((e) => e.departmentId === d.id && e.status !== 'archived').length,
      teams: teamRows
        .filter((t) => t.departmentId === d.id)
        .map((t) => ({ ...t, leadName: t.leadEmployeeId ? empById.get(t.leadEmployeeId)?.fullName ?? null : null })),
    }));

    res.json({ departments: enriched });
  } catch (err) {
    console.error('Departments list error:', err);
    res.status(500).json({ error: 'Failed to load departments.' });
  }
});

const deptSchema = z.object({
  name: z.string().trim().min(2).max(80),
  code: z.string().trim().min(2).max(12).toUpperCase(),
  description: z.string().trim().max(300).optional().default(''),
  headEmployeeId: z.string().uuid().nullable().optional(),
  location: z.string().trim().max(80).optional().default('Headquarters'),
});

coreRouter.post('/departments', requireAuth, requireOrgMember, requirePermission('organization.manage'), async (req: AuthRequest, res) => {
  try {
    const parsed = deptSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Provide a valid department name and code.' });
      return;
    }
    const [created] = await db
      .insert(departments)
      .values({ organizationId: req.authCtx!.organizationId, ...parsed.data })
      .returning();

    await logAudit({
      organizationId: req.authCtx!.organizationId,
      actorProfileId: req.authCtx!.profile.id,
      actorEmail: req.authCtx!.profile.email,
      action: 'department.created',
      entityType: 'department',
      entityId: created.id,
      details: { name: created.name, code: created.code },
    });

    res.status(201).json({ department: created });
  } catch (err) {
    console.error('Create department error:', err);
    res.status(409).json({ error: 'A department with that code already exists.' });
  }
});

coreRouter.patch('/departments/:id', requireAuth, requireOrgMember, requirePermission('organization.manage'), async (req: AuthRequest, res) => {
  try {
    const parsed = deptSchema.partial().safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid department details.' });
      return;
    }
    const [updated] = await db
      .update(departments)
      .set(parsed.data)
      .where(and(eq(departments.id, String(req.params.id)), eq(departments.organizationId, req.authCtx!.organizationId)))
      .returning();
    if (!updated) {
      res.status(404).json({ error: 'Department not found.' });
      return;
    }
    res.json({ department: updated });
  } catch (err) {
    console.error('Update department error:', err);
    res.status(500).json({ error: 'Failed to update department.' });
  }
});

const teamSchema = z.object({
  departmentId: z.string().uuid(),
  name: z.string().trim().min(2).max(80),
  description: z.string().trim().max(300).optional().default(''),
  leadEmployeeId: z.string().uuid().nullable().optional(),
});

coreRouter.post('/teams', requireAuth, requireOrgMember, requirePermission('organization.manage'), async (req: AuthRequest, res) => {
  try {
    const parsed = teamSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid team details.' });
      return;
    }
    const [created] = await db
      .insert(teams)
      .values({ organizationId: req.authCtx!.organizationId, ...parsed.data })
      .returning();
    res.status(201).json({ team: created });
  } catch (err) {
    console.error('Create team error:', err);
    res.status(500).json({ error: 'Failed to create team.' });
  }
});

coreRouter.get('/designations', requireAuth, requireOrgMember, async (req: AuthRequest, res) => {
  const rows = await db
    .select()
    .from(designations)
    .where(eq(designations.organizationId, req.authCtx!.organizationId))
    .orderBy(asc(designations.level), asc(designations.title));
  res.json({ designations: rows });
});

coreRouter.post('/designations', requireAuth, requireOrgMember, requirePermission('organization.manage'), async (req: AuthRequest, res) => {
  try {
    const parsed = z.object({ title: z.string().trim().min(2).max(80), level: z.number().int().min(1).max(15).default(5) }).safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid designation details.' });
      return;
    }
    const [created] = await db
      .insert(designations)
      .values({ organizationId: req.authCtx!.organizationId, ...parsed.data })
      .returning();
    res.status(201).json({ designation: created });
  } catch {
    res.status(409).json({ error: 'Designation already exists.' });
  }
});

coreRouter.get('/holidays', requireAuth, requireOrgMember, async (req: AuthRequest, res) => {
  const rows = await db
    .select()
    .from(holidays)
    .where(eq(holidays.organizationId, req.authCtx!.organizationId))
    .orderBy(asc(holidays.date));
  res.json({ holidays: rows });
});

coreRouter.post('/holidays', requireAuth, requireOrgMember, requirePermission('organization.manage'), async (req: AuthRequest, res) => {
  try {
    const parsed = z
      .object({
        name: z.string().trim().min(2).max(100),
        date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
        location: z.string().trim().max(80).default('All Offices'),
        isOptional: z.boolean().default(false),
      })
      .safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Provide a valid holiday name and YYYY-MM-DD date.' });
      return;
    }
    const [created] = await db
      .insert(holidays)
      .values({ organizationId: req.authCtx!.organizationId, ...parsed.data })
      .returning();
    res.status(201).json({ holiday: created });
  } catch {
    res.status(500).json({ error: 'Failed to create holiday.' });
  }
});

coreRouter.delete('/holidays/:id', requireAuth, requireOrgMember, requirePermission('organization.manage'), async (req: AuthRequest, res) => {
  await db
    .delete(holidays)
    .where(and(eq(holidays.id, String(req.params.id)), eq(holidays.organizationId, req.authCtx!.organizationId)));
  res.json({ success: true });
});

coreRouter.get('/work-schedules', requireAuth, requireOrgMember, async (req: AuthRequest, res) => {
  const rows = await db
    .select()
    .from(workSchedules)
    .where(eq(workSchedules.organizationId, req.authCtx!.organizationId));
  res.json({ schedules: rows });
});

// --- Employees Directory, Detail, Import/Export ---
coreRouter.get('/employees', requireAuth, requireOrgMember, async (req: AuthRequest, res) => {
  try {
    const ctx = req.authCtx!;
    const orgId = ctx.organizationId;
    const canSeeSensitive = hasPermission(ctx, 'employees.sensitive') || isAdminOrHR(ctx);

    const search = String(req.query.search ?? '').trim();
    const departmentId = String(req.query.departmentId ?? '').trim();
    const status = String(req.query.status ?? '').trim();
    const page = Math.max(Number(req.query.page) || 1, 1);
    const pageSize = Math.min(Math.max(Number(req.query.pageSize) || 20, 5), 100);
    const sortBy = String(req.query.sortBy ?? 'joiningDate');
    const sortDir = req.query.sortDir === 'asc' ? asc : desc;

    const conditions = [eq(employees.organizationId, orgId)];
    if (search) {
      const p = `%${search}%`;
      conditions.push(or(ilike(employees.fullName, p), ilike(employees.email, p), ilike(employees.employeeCode, p))!);
    }
    if (departmentId) conditions.push(eq(employees.departmentId, departmentId));
    if (status && status !== 'all') conditions.push(eq(employees.status, status));
    else if (!status) conditions.push(sql`${employees.status} != 'archived'`);

    const orderExpr =
      sortBy === 'fullName'
        ? sortDir(employees.fullName)
        : sortBy === 'employeeCode'
          ? sortDir(employees.employeeCode)
          : sortDir(employees.joiningDate);

    const rows = await db
      .select({
        id: employees.id,
        employeeCode: employees.employeeCode,
        fullName: employees.fullName,
        email: employees.email,
        phone: employees.phone,
        avatarUrl: employees.avatarUrl,
        departmentId: employees.departmentId,
        departmentName: departments.name,
        teamId: employees.teamId,
        teamName: teams.name,
        designationId: employees.designationId,
        designationTitle: designations.title,
        managerId: employees.managerId,
        workScheduleId: employees.workScheduleId,
        employmentType: employees.employmentType,
        joiningDate: employees.joiningDate,
        status: employees.status,
        location: employees.location,
        skills: employees.skills,
        compensationBand: employees.compensationBand,
        emergencyContact: employees.emergencyContact,
      })
      .from(employees)
      .leftJoin(departments, eq(employees.departmentId, departments.id))
      .leftJoin(teams, eq(employees.teamId, teams.id))
      .leftJoin(designations, eq(employees.designationId, designations.id))
      .where(and(...conditions))
      .orderBy(orderExpr);

    const mgrMap = new Map(rows.map((r) => [r.id, r.fullName]));
    // Load all names in org so manager lookup works even across filters
    const allNames = await db
      .select({ id: employees.id, fullName: employees.fullName })
      .from(employees)
      .where(eq(employees.organizationId, orgId));
    for (const n of allNames) mgrMap.set(n.id, n.fullName);

    const total = rows.length;
    const paged = rows.slice((page - 1) * pageSize, page * pageSize).map((e) => ({
      ...e,
      managerName: e.managerId ? mgrMap.get(e.managerId) ?? null : null,
      compensationBand: canSeeSensitive || e.id === ctx.employeeId ? e.compensationBand : undefined,
      emergencyContact: canSeeSensitive || e.id === ctx.employeeId ? e.emergencyContact : undefined,
    }));

    res.json({ employees: paged, total, page, pageSize });
  } catch (err) {
    console.error('List employees error:', err);
    res.status(500).json({ error: 'Failed to load employees.' });
  }
});

const employeeCreateSchema = z.object({
  fullName: z.string().trim().min(2).max(120),
  email: z.string().trim().email().max(160),
  phone: z.string().trim().max(40).optional().default(''),
  employeeCode: z.string().trim().max(24).optional(),
  departmentId: z.string().uuid().nullable().optional(),
  teamId: z.string().uuid().nullable().optional(),
  designationId: z.string().uuid().nullable().optional(),
  managerId: z.string().uuid().nullable().optional(),
  employmentType: z.enum(['Full-time', 'Part-time', 'Contract', 'Intern']).default('Full-time'),
  joiningDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  status: z.enum(['active', 'onboarding', 'inactive', 'archived']).default('active'),
  location: z.string().trim().max(80).default('Singapore HQ'),
  skills: z.array(z.string().trim().min(1).max(40)).optional().default([]),
  compensationBand: z.string().trim().max(80).optional().default(''),
  emergencyContact: z.string().trim().max(120).optional().default(''),
  bio: z.string().trim().max(600).optional().default(''),
});

coreRouter.post('/employees', requireAuth, requireOrgMember, requirePermission('employees.write'), async (req: AuthRequest, res) => {
  try {
    const parsed = employeeCreateSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Please verify all employee fields.', details: parsed.error.flatten() });
      return;
    }
    const ctx = req.authCtx!;
    const orgId = ctx.organizationId;

    const [{ count }] = await db
      .select({ count: sql<number>`count(*)::int` })
      .from(employees)
      .where(eq(employees.organizationId, orgId));
    const code = parsed.data.employeeCode?.trim() || `TV-${String((count || 0) + 1001).padStart(4, '0')}`;

    const [defaultSched] = await db
      .select({ id: workSchedules.id })
      .from(workSchedules)
      .where(eq(workSchedules.organizationId, orgId))
      .limit(1);

    const [created] = await db
      .insert(employees)
      .values({
        organizationId: orgId,
        employeeCode: code,
        fullName: parsed.data.fullName,
        email: parsed.data.email.toLowerCase(),
        phone: parsed.data.phone,
        departmentId: parsed.data.departmentId ?? null,
        teamId: parsed.data.teamId ?? null,
        designationId: parsed.data.designationId ?? null,
        managerId: parsed.data.managerId ?? null,
        workScheduleId: defaultSched?.id ?? null,
        employmentType: parsed.data.employmentType,
        joiningDate: parsed.data.joiningDate,
        status: parsed.data.status,
        location: parsed.data.location,
        skills: parsed.data.skills,
        compensationBand: parsed.data.compensationBand,
        emergencyContact: parsed.data.emergencyContact,
        bio: parsed.data.bio,
      })
      .returning();

    // Auto-provision annual leave balances
    const lTypes = await db.select().from(leaveTypes).where(eq(leaveTypes.organizationId, orgId));
    const year = new Date().getUTCFullYear();
    if (lTypes.length > 0) {
      await db.insert(leaveBalances).values(
        lTypes.map((lt) => ({
          organizationId: orgId,
          employeeId: created.id,
          leaveTypeId: lt.id,
          year,
          allocatedDays: lt.annualAllowance,
          usedDays: '0.0',
        })),
      );
    }

    await logAudit({
      organizationId: orgId,
      actorProfileId: ctx.profile.id,
      actorEmail: ctx.profile.email,
      action: 'employee.created',
      entityType: 'employee',
      entityId: created.id,
      details: { fullName: created.fullName, code: created.employeeCode },
    });

    res.status(201).json({ employee: created });
  } catch (err) {
    console.error('Create employee error:', err);
    res.status(409).json({ error: 'Employee email or ID already exists in this organization.' });
  }
});

// CSV Export
coreRouter.get('/employees/export-csv', requireAuth, requireOrgMember, async (req: AuthRequest, res) => {
  try {
    const orgId = req.authCtx!.organizationId;
    const rows = await db
      .select({
        code: employees.employeeCode,
        fullName: employees.fullName,
        email: employees.email,
        phone: employees.phone,
        department: departments.name,
        designation: designations.title,
        employmentType: employees.employmentType,
        joiningDate: employees.joiningDate,
        status: employees.status,
        location: employees.location,
      })
      .from(employees)
      .leftJoin(departments, eq(employees.departmentId, departments.id))
      .leftJoin(designations, eq(employees.designationId, designations.id))
      .where(eq(employees.organizationId, orgId))
      .orderBy(asc(employees.employeeCode));

    const header = ['Employee ID', 'Full Name', 'Email', 'Phone', 'Department', 'Designation', 'Employment Type', 'Joining Date', 'Status', 'Location'].join(',');
    const lines = rows.map((r) =>
      [r.code, r.fullName, r.email, r.phone, r.department ?? '', r.designation ?? '', r.employmentType, r.joiningDate, r.status, r.location]
        .map(csvEscape)
        .join(','),
    );
    const csv = [header, ...lines].join('\n');
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', 'attachment; filename="talenvia-employees.csv"');
    res.send(csv);
  } catch (err) {
    console.error('CSV export error:', err);
    res.status(500).json({ error: 'Failed to export CSV.' });
  }
});

// CSV Import with row validation
coreRouter.post('/employees/import-csv', requireAuth, requireOrgMember, requirePermission('employees.write'), async (req: AuthRequest, res) => {
  try {
    const rowsSchema = z.object({
      rows: z.array(
        z.object({
          fullName: z.string().trim().min(2),
          email: z.string().trim().email(),
          departmentCode: z.string().trim().optional(),
          designationTitle: z.string().trim().optional(),
          employmentType: z.string().trim().optional(),
          joiningDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
          location: z.string().trim().optional(),
        }),
      ).min(1).max(200),
    });

    const parsed = rowsSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'CSV rows failed validation. Ensure each row has a valid fullName and email.' });
      return;
    }

    const ctx = req.authCtx!;
    const orgId = ctx.organizationId;
    const deptRows = await db.select().from(departments).where(eq(departments.organizationId, orgId));
    const desigRows = await db.select().from(designations).where(eq(designations.organizationId, orgId));
    const deptMap = new Map(deptRows.map((d) => [d.code.toUpperCase(), d.id]));
    const desigMap = new Map(desigRows.map((d) => [d.title.toLowerCase(), d.id]));

    const [{ count }] = await db
      .select({ count: sql<number>`count(*)::int` })
      .from(employees)
      .where(eq(employees.organizationId, orgId));

    let imported = 0;
    let skipped = 0;
    for (let i = 0; i < parsed.data.rows.length; i++) {
      const r = parsed.data.rows[i];
      const code = `TV-${String((count || 0) + 1001 + i).padStart(4, '0')}`;
      try {
        await db.insert(employees).values({
          organizationId: orgId,
          employeeCode: code,
          fullName: r.fullName,
          email: r.email.toLowerCase(),
          departmentId: r.departmentCode ? (deptMap.get(r.departmentCode.toUpperCase()) ?? null) : null,
          designationId: r.designationTitle ? (desigMap.get(r.designationTitle.toLowerCase()) ?? null) : null,
          employmentType: ['Full-time', 'Part-time', 'Contract', 'Intern'].includes(r.employmentType ?? '') ? r.employmentType! : 'Full-time',
          joiningDate: r.joiningDate ?? todayISO(),
          status: 'active',
          location: r.location || 'Headquarters',
        });
        imported++;
      } catch {
        skipped++;
      }
    }

    await logAudit({
      organizationId: orgId,
      actorProfileId: ctx.profile.id,
      actorEmail: ctx.profile.email,
      action: 'employee.csv_imported',
      entityType: 'employee',
      details: { imported, skipped },
    });

    res.json({ imported, skipped });
  } catch (err) {
    console.error('CSV import error:', err);
    res.status(500).json({ error: 'CSV import failed.' });
  }
});

// Employee Detail (6 Tabs)
coreRouter.get('/employees/:id', requireAuth, requireOrgMember, async (req: AuthRequest, res) => {
  try {
    const ctx = req.authCtx!;
    const orgId = ctx.organizationId;
    const empId = String(req.params.id);

    const [emp] = await db
      .select({
        id: employees.id,
        profileId: employees.profileId,
        employeeCode: employees.employeeCode,
        fullName: employees.fullName,
        email: employees.email,
        phone: employees.phone,
        avatarUrl: employees.avatarUrl,
        departmentId: employees.departmentId,
        departmentName: departments.name,
        teamId: employees.teamId,
        teamName: teams.name,
        designationId: employees.designationId,
        designationTitle: designations.title,
        managerId: employees.managerId,
        workScheduleId: employees.workScheduleId,
        scheduleName: workSchedules.name,
        employmentType: employees.employmentType,
        joiningDate: employees.joiningDate,
        exitDate: employees.exitDate,
        status: employees.status,
        location: employees.location,
        skills: employees.skills,
        bio: employees.bio,
        compensationBand: employees.compensationBand,
        emergencyContact: employees.emergencyContact,
      })
      .from(employees)
      .leftJoin(departments, eq(employees.departmentId, departments.id))
      .leftJoin(teams, eq(employees.teamId, teams.id))
      .leftJoin(designations, eq(employees.designationId, designations.id))
      .leftJoin(workSchedules, eq(employees.workScheduleId, workSchedules.id))
      .where(and(eq(employees.id, empId), eq(employees.organizationId, orgId)))
      .limit(1);

    if (!emp) {
      res.status(404).json({ error: 'Employee not found.' });
      return;
    }

    const canSeeSensitive = isAdminOrHR(ctx) || ctx.employeeId === emp.id;

    let managerName: string | null = null;
    if (emp.managerId) {
      const [mgr] = await db
        .select({ fullName: employees.fullName })
        .from(employees)
        .where(and(eq(employees.id, emp.managerId), eq(employees.organizationId, orgId)))
        .limit(1);
      managerName = mgr?.fullName ?? null;
    }

    const year = new Date().getUTCFullYear();
    const [att, lBal, lReq, docs, goals, reviews] = await Promise.all([
      db
        .select()
        .from(attendanceRecords)
        .where(and(eq(attendanceRecords.organizationId, orgId), eq(attendanceRecords.employeeId, empId)))
        .orderBy(desc(attendanceRecords.date))
        .limit(20),
      db
        .select({
          id: leaveBalances.id,
          leaveTypeName: leaveTypes.name,
          allocatedDays: leaveBalances.allocatedDays,
          usedDays: leaveBalances.usedDays,
        })
        .from(leaveBalances)
        .innerJoin(leaveTypes, eq(leaveBalances.leaveTypeId, leaveTypes.id))
        .where(and(eq(leaveBalances.organizationId, orgId), eq(leaveBalances.employeeId, empId), eq(leaveBalances.year, year))),
      db
        .select({
          id: leaveRequests.id,
          leaveTypeName: leaveTypes.name,
          startDate: leaveRequests.startDate,
          endDate: leaveRequests.endDate,
          daysCount: leaveRequests.daysCount,
          status: leaveRequests.status,
          reason: leaveRequests.reason,
        })
        .from(leaveRequests)
        .innerJoin(leaveTypes, eq(leaveRequests.leaveTypeId, leaveTypes.id))
        .where(and(eq(leaveRequests.organizationId, orgId), eq(leaveRequests.employeeId, empId)))
        .orderBy(desc(leaveRequests.createdAt)),
      canSeeSensitive
        ? db
            .select({
              id: employeeDocuments.id,
              title: employeeDocuments.title,
              category: employeeDocuments.category,
              fileName: employeeDocuments.fileName,
              verificationStatus: employeeDocuments.verificationStatus,
              fileSizeBytes: employeeDocuments.fileSizeBytes,
              createdAt: employeeDocuments.createdAt,
            })
            .from(employeeDocuments)
            .where(and(eq(employeeDocuments.organizationId, orgId), eq(employeeDocuments.employeeId, empId)))
            .orderBy(desc(employeeDocuments.createdAt))
        : Promise.resolve([]),
      db
        .select()
        .from(performanceGoals)
        .where(and(eq(performanceGoals.organizationId, orgId), eq(performanceGoals.employeeId, empId))),
      isAdminOrHR(ctx) || ctx.employeeId === emp.id
        ? db
            .select()
            .from(performanceReviews)
            .where(and(eq(performanceReviews.organizationId, orgId), eq(performanceReviews.employeeId, empId)))
        : Promise.resolve([]),
    ]);

    res.json({
      employee: {
        ...emp,
        managerName,
        compensationBand: canSeeSensitive ? emp.compensationBand : undefined,
        emergencyContact: canSeeSensitive ? emp.emergencyContact : undefined,
      },
      attendance: att,
      leaveBalances: lBal,
      leaveRequests: lReq,
      documents: docs,
      goals,
      reviews,
      canSeeSensitive,
    });
  } catch (err) {
    console.error('Employee detail error:', err);
    res.status(500).json({ error: 'Failed to load employee profile.' });
  }
});

coreRouter.patch('/employees/:id', requireAuth, requireOrgMember, requirePermission('employees.write'), async (req: AuthRequest, res) => {
  try {
    const ctx = req.authCtx!;
    const empId = String(req.params.id);
    const parsed = employeeCreateSchema.partial().safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid employee update fields.' });
      return;
    }

    if (parsed.data.managerId !== undefined) {
      const circular = await wouldCreateCircularManager(ctx.organizationId, empId, parsed.data.managerId);
      if (circular) {
        res.status(400).json({ error: 'Invalid reporting line: this change would create a circular hierarchy.' });
        return;
      }
    }

    const [updated] = await db
      .update(employees)
      .set({ ...parsed.data, updatedAt: new Date() })
      .where(and(eq(employees.id, empId), eq(employees.organizationId, ctx.organizationId)))
      .returning();

    if (!updated) {
      res.status(404).json({ error: 'Employee not found.' });
      return;
    }

    await logAudit({
      organizationId: ctx.organizationId,
      actorProfileId: ctx.profile.id,
      actorEmail: ctx.profile.email,
      action: 'employee.updated',
      entityType: 'employee',
      entityId: empId,
      details: { fullName: updated.fullName },
    });

    res.json({ employee: updated });
  } catch (err) {
    console.error('Update employee error:', err);
    res.status(500).json({ error: 'Failed to update employee.' });
  }
});

coreRouter.patch('/employees/:id/status', requireAuth, requireOrgMember, requirePermission('employees.write'), async (req: AuthRequest, res) => {
  try {
    const parsed = z.object({ status: z.enum(['active', 'inactive', 'archived', 'onboarding']) }).safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid status value.' });
      return;
    }
    const ctx = req.authCtx!;
    const [updated] = await db
      .update(employees)
      .set({
        status: parsed.data.status,
        exitDate: parsed.data.status === 'inactive' || parsed.data.status === 'archived' ? todayISO() : null,
        updatedAt: new Date(),
      })
      .where(and(eq(employees.id, String(req.params.id)), eq(employees.organizationId, ctx.organizationId)))
      .returning();

    if (!updated) {
      res.status(404).json({ error: 'Employee not found.' });
      return;
    }

    if (updated.profileId) {
      await notifyProfile({
        organizationId: ctx.organizationId,
        recipientProfileId: updated.profileId,
        title: `Employment status updated`,
        message: `Your employment status was changed to ${parsed.data.status}.`,
        category: 'general',
      });
    }

    await logAudit({
      organizationId: ctx.organizationId,
      actorProfileId: ctx.profile.id,
      actorEmail: ctx.profile.email,
      action: `employee.status_${parsed.data.status}`,
      entityType: 'employee',
      entityId: updated.id,
      details: { fullName: updated.fullName },
    });

    res.json({ employee: updated });
  } catch (err) {
    console.error('Employee status update error:', err);
    res.status(500).json({ error: 'Failed to update employee status.' });
  }
});

// --- Org Hierarchy Tree Data ---
coreRouter.get('/org-hierarchy', requireAuth, requireOrgMember, async (req: AuthRequest, res) => {
  const orgId = req.authCtx!.organizationId;
  const rows = await db
    .select({
      id: employees.id,
      fullName: employees.fullName,
      employeeCode: employees.employeeCode,
      managerId: employees.managerId,
      avatarUrl: employees.avatarUrl,
      departmentName: departments.name,
      designationTitle: designations.title,
      status: employees.status,
    })
    .from(employees)
    .leftJoin(departments, eq(employees.departmentId, departments.id))
    .leftJoin(designations, eq(employees.designationId, designations.id))
    .where(and(eq(employees.organizationId, orgId), sql`${employees.status} != 'archived'`))
    .orderBy(asc(employees.fullName));
  res.json({ nodes: rows });
});

// Unused import suppression guard for interviews reference
void interviews;
