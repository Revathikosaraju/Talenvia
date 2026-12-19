import { Router } from 'express';
import { z } from 'zod';
import { and, asc, desc, eq, gte, lte, sql } from 'drizzle-orm';
import { db } from '../db/index.ts';
import {
  announcements,
  attendanceCorrections,
  attendanceRecords,
  auditLogs,
  candidates,
  departments,
  designations,
  employeeDocuments,
  employees,
  interviews,
  invitations,
  jobApplications,
  jobOpenings,
  leaveBalances,
  leaveRequests,
  leaveTypes,
  notifications,
  offboardingTasks,
  onboardingTasks,
  organizationMembers,
  performanceGoals,
  performanceReviews,
  permissions,
  profiles,
  roles,
  workSchedules,
} from '../db/schema.ts';
import {
  hasPermission,
  isAdminOrHR,
  isManagerOrAbove,
  requireAuth,
  requireOrgMember,
  requirePermission,
  type AuthRequest,
} from '../middleware/auth.ts';
import {
  ALLOWED_DOC_MIMES,
  MAX_UPLOAD_BYTES,
  calcDaysInclusive,
  generateInviteToken,
  logAudit,
  notifyProfile,
  sanitizeFilename,
  todayISO,
} from './constants.ts';

export const modulesRouter = Router();

// --- ATTENDANCE ---
modulesRouter.get('/attendance', requireAuth, requireOrgMember, async (req: AuthRequest, res) => {
  try {
    const ctx = req.authCtx!;
    const orgId = ctx.organizationId;
    const month = typeof req.query.month === 'string' && /^\d{4}-\d{2}$/.test(req.query.month)
      ? req.query.month
      : todayISO().slice(0, 7);
    const startDate = `${month}-01`;
    const endDate = `${month}-31`;
    const today = todayISO();

    const canManage = isManagerOrAbove(ctx) || hasPermission(ctx, 'attendance.manage');

    const records = await db
      .select({
        id: attendanceRecords.id,
        employeeId: attendanceRecords.employeeId,
        employeeName: employees.fullName,
        employeeCode: employees.employeeCode,
        departmentName: departments.name,
        date: attendanceRecords.date,
        checkInAt: attendanceRecords.checkInAt,
        checkOutAt: attendanceRecords.checkOutAt,
        status: attendanceRecords.status,
        workMinutes: attendanceRecords.workMinutes,
        lateMinutes: attendanceRecords.lateMinutes,
        earlyDepartureMinutes: attendanceRecords.earlyDepartureMinutes,
        notes: attendanceRecords.notes,
      })
      .from(attendanceRecords)
      .innerJoin(employees, eq(attendanceRecords.employeeId, employees.id))
      .leftJoin(departments, eq(employees.departmentId, departments.id))
      .where(
        and(
          eq(attendanceRecords.organizationId, orgId),
          gte(attendanceRecords.date, startDate),
          lte(attendanceRecords.date, endDate),
          canManage ? undefined : ctx.employeeId ? eq(attendanceRecords.employeeId, ctx.employeeId) : sql`1=0`,
        ),
      )
      .orderBy(desc(attendanceRecords.date), asc(employees.fullName));

    const corrections = await db
      .select({
        id: attendanceCorrections.id,
        employeeId: attendanceCorrections.employeeId,
        employeeName: employees.fullName,
        date: attendanceCorrections.date,
        requestedCheckIn: attendanceCorrections.requestedCheckIn,
        requestedCheckOut: attendanceCorrections.requestedCheckOut,
        reason: attendanceCorrections.reason,
        status: attendanceCorrections.status,
        reviewComment: attendanceCorrections.reviewComment,
        createdAt: attendanceCorrections.createdAt,
      })
      .from(attendanceCorrections)
      .innerJoin(employees, eq(attendanceCorrections.employeeId, employees.id))
      .where(
        and(
          eq(attendanceCorrections.organizationId, orgId),
          canManage ? undefined : ctx.employeeId ? eq(attendanceCorrections.employeeId, ctx.employeeId) : sql`1=0`,
        ),
      )
      .orderBy(desc(attendanceCorrections.createdAt));

    const todayRecord = ctx.employeeId
      ? records.find((r) => r.employeeId === ctx.employeeId && r.date === today) ?? null
      : null;

    // Department attendance summary
    const deptStats = new Map<string, { department: string; present: number; late: number; leave: number; total: number }>();
    for (const r of records) {
      const name = r.departmentName ?? 'Unassigned';
      const cur = deptStats.get(name) ?? { department: name, present: 0, late: 0, leave: 0, total: 0 };
      cur.total += 1;
      if (r.status === 'present') cur.present += 1;
      if (r.status === 'late') cur.late += 1;
      if (r.status === 'on_leave') cur.leave += 1;
      deptStats.set(name, cur);
    }

    res.json({
      month,
      todayRecord,
      records,
      corrections,
      departmentSummary: Array.from(deptStats.values()),
    });
  } catch (err) {
    console.error('Attendance load error:', err);
    res.status(500).json({ error: 'Failed to load attendance data.' });
  }
});

// Server-authoritative Check-in (duplicate prevention)
modulesRouter.post('/attendance/check-in', requireAuth, requireOrgMember, async (req: AuthRequest, res) => {
  try {
    const ctx = req.authCtx!;
    if (!ctx.employeeId) {
      res.status(400).json({ error: 'No employee profile is linked to your account in this organization.' });
      return;
    }
    const now = new Date();
    const today = now.toISOString().slice(0, 10);

    const [existing] = await db
      .select()
      .from(attendanceRecords)
      .where(and(eq(attendanceRecords.organizationId, ctx.organizationId), eq(attendanceRecords.employeeId, ctx.employeeId), eq(attendanceRecords.date, today)))
      .limit(1);

    if (existing?.checkInAt) {
      res.status(409).json({ error: 'You have already checked in today.' });
      return;
    }

    // Calculate late minutes relative to schedule
    const [sched] = await db
      .select()
      .from(workSchedules)
      .where(eq(workSchedules.organizationId, ctx.organizationId))
      .limit(1);
    const [sh, sm] = (sched?.startTime ?? '09:00').split(':').map(Number);
    const grace = sched?.graceMinutes ?? 15;
    const schedMins = sh * 60 + sm + grace;
    const nowMins = now.getUTCHours() * 60 + now.getUTCMinutes();
    const lateMins = Math.max(0, nowMins - schedMins);

    const [record] = await db
      .insert(attendanceRecords)
      .values({
        organizationId: ctx.organizationId,
        employeeId: ctx.employeeId,
        date: today,
        checkInAt: now,
        status: lateMins > 0 ? 'late' : 'present',
        lateMinutes: lateMins,
      })
      .returning();

    res.status(201).json({ record });
  } catch (err) {
    console.error('Check-in error:', err);
    res.status(500).json({ error: 'Failed to record check-in.' });
  }
});

modulesRouter.post('/attendance/check-out', requireAuth, requireOrgMember, async (req: AuthRequest, res) => {
  try {
    const ctx = req.authCtx!;
    if (!ctx.employeeId) {
      res.status(400).json({ error: 'No employee profile is linked to your account.' });
      return;
    }
    const now = new Date();
    const today = now.toISOString().slice(0, 10);

    const [existing] = await db
      .select()
      .from(attendanceRecords)
      .where(and(eq(attendanceRecords.organizationId, ctx.organizationId), eq(attendanceRecords.employeeId, ctx.employeeId), eq(attendanceRecords.date, today)))
      .limit(1);

    if (!existing || !existing.checkInAt) {
      res.status(400).json({ error: 'Check in first before checking out.' });
      return;
    }
    if (existing.checkOutAt) {
      res.status(409).json({ error: 'You have already checked out today.' });
      return;
    }

    const workMinutes = Math.max(1, Math.round((now.getTime() - new Date(existing.checkInAt).getTime()) / 60000));
    const [updated] = await db
      .update(attendanceRecords)
      .set({ checkOutAt: now, workMinutes, updatedAt: now })
      .where(eq(attendanceRecords.id, existing.id))
      .returning();

    res.json({ record: updated });
  } catch (err) {
    console.error('Check-out error:', err);
    res.status(500).json({ error: 'Failed to record check-out.' });
  }
});

modulesRouter.post('/attendance/corrections', requireAuth, requireOrgMember, async (req: AuthRequest, res) => {
  try {
    const ctx = req.authCtx!;
    if (!ctx.employeeId) {
      res.status(400).json({ error: 'No employee record linked to your account.' });
      return;
    }
    const parsed = z
      .object({
        date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
        requestedCheckIn: z.string().regex(/^\d{2}:\d{2}$/),
        requestedCheckOut: z.string().regex(/^\d{2}:\d{2}$/),
        reason: z.string().trim().min(5).max(500),
      })
      .safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Provide a valid date, times (HH:mm), and reason.' });
      return;
    }
    const [created] = await db
      .insert(attendanceCorrections)
      .values({
        organizationId: ctx.organizationId,
        employeeId: ctx.employeeId,
        ...parsed.data,
      })
      .returning();
    res.status(201).json({ correction: created });
  } catch (err) {
    console.error('Correction request error:', err);
    res.status(500).json({ error: 'Failed to submit correction request.' });
  }
});

modulesRouter.patch('/attendance/corrections/:id/review', requireAuth, requireOrgMember, requirePermission('attendance.manage'), async (req: AuthRequest, res) => {
  try {
    const ctx = req.authCtx!;
    const parsed = z.object({ decision: z.enum(['approved', 'rejected']), comment: z.string().trim().max(400).optional().default('') }).safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid review decision.' });
      return;
    }

    const updated = await db.transaction(async (tx) => {
      const [corr] = await tx
        .update(attendanceCorrections)
        .set({
          status: parsed.data.decision,
          reviewComment: parsed.data.comment,
          reviewedBy: ctx.profile.id,
          reviewedAt: new Date(),
        })
        .where(and(eq(attendanceCorrections.id, String(req.params.id)), eq(attendanceCorrections.organizationId, ctx.organizationId), eq(attendanceCorrections.status, 'pending')))
        .returning();
      if (!corr) return null;

      if (parsed.data.decision === 'approved') {
        const checkIn = new Date(`${corr.date}T${corr.requestedCheckIn}:00Z`);
        const checkOut = new Date(`${corr.date}T${corr.requestedCheckOut}:00Z`);
        const workMins = Math.max(0, Math.round((checkOut.getTime() - checkIn.getTime()) / 60000));
        await tx
          .insert(attendanceRecords)
          .values({
            organizationId: ctx.organizationId,
            employeeId: corr.employeeId,
            date: corr.date,
            checkInAt: checkIn,
            checkOutAt: checkOut,
            status: 'present',
            workMinutes: workMins,
            notes: `Adjusted via correction request`,
          })
          .onConflictDoUpdate({
            target: [attendanceRecords.organizationId, attendanceRecords.employeeId, attendanceRecords.date],
            set: { checkInAt: checkIn, checkOutAt: checkOut, workMinutes: workMins, status: 'present', updatedAt: new Date() },
          });
      }
      return corr;
    });

    if (!updated) {
      res.status(404).json({ error: 'Pending correction request not found.' });
      return;
    }

    await logAudit({
      organizationId: ctx.organizationId,
      actorProfileId: ctx.profile.id,
      actorEmail: ctx.profile.email,
      action: `attendance_correction.${parsed.data.decision}`,
      entityType: 'attendance_correction',
      entityId: updated.id,
    });

    res.json({ correction: updated });
  } catch (err) {
    console.error('Review correction error:', err);
    res.status(500).json({ error: 'Failed to process correction request.' });
  }
});

// --- TIME OFF & LEAVE ---
modulesRouter.get('/leave/types', requireAuth, requireOrgMember, async (req: AuthRequest, res) => {
  const rows = await db.select().from(leaveTypes).where(eq(leaveTypes.organizationId, req.authCtx!.organizationId)).orderBy(asc(leaveTypes.name));
  res.json({ leaveTypes: rows });
});

modulesRouter.post('/leave/types', requireAuth, requireOrgMember, requirePermission('leave.configure'), async (req: AuthRequest, res) => {
  try {
    const parsed = z
      .object({
        name: z.string().trim().min(2).max(60),
        code: z.string().trim().min(2).max(16).toUpperCase(),
        annualAllowance: z.number().min(0).max(120),
        isPaid: z.boolean().default(true),
        requiresDocument: z.boolean().default(false),
      })
      .safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid leave type details.' });
      return;
    }
    const [created] = await db
      .insert(leaveTypes)
      .values({
        organizationId: req.authCtx!.organizationId,
        name: parsed.data.name,
        code: parsed.data.code,
        annualAllowance: parsed.data.annualAllowance.toFixed(1),
        isPaid: parsed.data.isPaid,
        requiresDocument: parsed.data.requiresDocument,
      })
      .returning();
    res.status(201).json({ leaveType: created });
  } catch {
    res.status(409).json({ error: 'Leave type code already exists.' });
  }
});

modulesRouter.get('/leave/overview', requireAuth, requireOrgMember, async (req: AuthRequest, res) => {
  try {
    const ctx = req.authCtx!;
    const orgId = ctx.organizationId;
    const year = new Date().getUTCFullYear();
    const canApprove = isManagerOrAbove(ctx) || hasPermission(ctx, 'leave.approve');

    const types = await db.select().from(leaveTypes).where(eq(leaveTypes.organizationId, orgId)).orderBy(asc(leaveTypes.name));

    const balances = ctx.employeeId
      ? await db
          .select({
            id: leaveBalances.id,
            leaveTypeId: leaveBalances.leaveTypeId,
            leaveTypeName: leaveTypes.name,
            code: leaveTypes.code,
            isPaid: leaveTypes.isPaid,
            allocatedDays: leaveBalances.allocatedDays,
            usedDays: leaveBalances.usedDays,
          })
          .from(leaveBalances)
          .innerJoin(leaveTypes, eq(leaveBalances.leaveTypeId, leaveTypes.id))
          .where(and(eq(leaveBalances.organizationId, orgId), eq(leaveBalances.employeeId, ctx.employeeId), eq(leaveBalances.year, year)))
      : [];

    const requests = await db
      .select({
        id: leaveRequests.id,
        employeeId: leaveRequests.employeeId,
        employeeName: employees.fullName,
        departmentName: departments.name,
        leaveTypeId: leaveRequests.leaveTypeId,
        leaveTypeName: leaveTypes.name,
        startDate: leaveRequests.startDate,
        endDate: leaveRequests.endDate,
        daysCount: leaveRequests.daysCount,
        reason: leaveRequests.reason,
        status: leaveRequests.status,
        reviewComment: leaveRequests.reviewComment,
        reviewedAt: leaveRequests.reviewedAt,
        createdAt: leaveRequests.createdAt,
      })
      .from(leaveRequests)
      .innerJoin(employees, eq(leaveRequests.employeeId, employees.id))
      .innerJoin(leaveTypes, eq(leaveRequests.leaveTypeId, leaveTypes.id))
      .leftJoin(departments, eq(employees.departmentId, departments.id))
      .where(
        and(
          eq(leaveRequests.organizationId, orgId),
          canApprove ? undefined : ctx.employeeId ? eq(leaveRequests.employeeId, ctx.employeeId) : sql`1=0`,
        ),
      )
      .orderBy(desc(leaveRequests.createdAt));

    res.json({ leaveTypes: types, balances, requests });
  } catch (err) {
    console.error('Leave overview error:', err);
    res.status(500).json({ error: 'Failed to load leave overview.' });
  }
});

modulesRouter.post('/leave/requests', requireAuth, requireOrgMember, async (req: AuthRequest, res) => {
  try {
    const ctx = req.authCtx!;
    if (!ctx.employeeId) {
      res.status(400).json({ error: 'No employee profile linked to your account.' });
      return;
    }
    const parsed = z
      .object({
        leaveTypeId: z.string().uuid(),
        startDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
        endDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
        reason: z.string().trim().min(3).max(500),
      })
      .safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Provide valid dates and a brief reason.' });
      return;
    }
    const days = calcDaysInclusive(parsed.data.startDate, parsed.data.endDate);
    if (days <= 0) {
      res.status(400).json({ error: 'End date must be on or after the start date.' });
      return;
    }

    // Check overlap with existing pending/approved leave
    const overlapping = await db
      .select({ id: leaveRequests.id })
      .from(leaveRequests)
      .where(
        and(
          eq(leaveRequests.organizationId, ctx.organizationId),
          eq(leaveRequests.employeeId, ctx.employeeId),
          sql`${leaveRequests.status} IN ('pending', 'approved')`,
          sql`${leaveRequests.startDate} <= ${parsed.data.endDate} AND ${leaveRequests.endDate} >= ${parsed.data.startDate}`,
        ),
      )
      .limit(1);

    if (overlapping.length > 0) {
      res.status(409).json({ error: 'You already have a pending or approved leave request overlapping these dates.' });
      return;
    }

    // Check available leave balance
    const year = Number(parsed.data.startDate.slice(0, 4));
    const [bal] = await db
      .select()
      .from(leaveBalances)
      .where(
        and(
          eq(leaveBalances.organizationId, ctx.organizationId),
          eq(leaveBalances.employeeId, ctx.employeeId),
          eq(leaveBalances.leaveTypeId, parsed.data.leaveTypeId),
          eq(leaveBalances.year, year),
        ),
      )
      .limit(1);

    if (bal) {
      const remaining = Number(bal.allocatedDays) - Number(bal.usedDays);
      if (days > remaining) {
        res.status(400).json({ error: `Insufficient leave balance. Available: ${remaining.toFixed(1)} days, requested: ${days} days.` });
        return;
      }
    }

    const [created] = await db
      .insert(leaveRequests)
      .values({
        organizationId: ctx.organizationId,
        employeeId: ctx.employeeId,
        leaveTypeId: parsed.data.leaveTypeId,
        startDate: parsed.data.startDate,
        endDate: parsed.data.endDate,
        daysCount: days.toFixed(1),
        reason: parsed.data.reason,
        status: 'pending',
      })
      .returning();

    res.status(201).json({ request: created });
  } catch (err) {
    console.error('Create leave request error:', err);
    res.status(500).json({ error: 'Failed to submit leave request.' });
  }
});

// Transactional leave review & balance deduction
modulesRouter.patch('/leave/requests/:id/review', requireAuth, requireOrgMember, requirePermission('leave.approve'), async (req: AuthRequest, res) => {
  try {
    const ctx = req.authCtx!;
    const parsed = z.object({ decision: z.enum(['approved', 'rejected']), comment: z.string().trim().max(400).optional().default('') }).safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid decision.' });
      return;
    }

    const outcome = await db.transaction(async (tx) => {
      const [lr] = await tx
        .select()
        .from(leaveRequests)
        .where(and(eq(leaveRequests.id, String(req.params.id)), eq(leaveRequests.organizationId, ctx.organizationId)))
        .limit(1);
      if (!lr) return { error: 'Leave request not found.', status: 404 as const };
      if (lr.status !== 'pending') return { error: 'This request has already been processed.', status: 409 as const };

      if (parsed.data.decision === 'approved') {
        const year = Number(lr.startDate.slice(0, 4));
        const [bal] = await tx
          .select()
          .from(leaveBalances)
          .where(and(eq(leaveBalances.organizationId, ctx.organizationId), eq(leaveBalances.employeeId, lr.employeeId), eq(leaveBalances.leaveTypeId, lr.leaveTypeId), eq(leaveBalances.year, year)))
          .limit(1);

        if (bal) {
          const newUsed = Number(bal.usedDays) + Number(lr.daysCount);
          if (newUsed > Number(bal.allocatedDays)) {
            return { error: 'Insufficient balance to approve this leave request.', status: 400 as const };
          }
          await tx
            .update(leaveBalances)
            .set({ usedDays: newUsed.toFixed(1), updatedAt: new Date() })
            .where(eq(leaveBalances.id, bal.id));
        }
      }

      const [updated] = await tx
        .update(leaveRequests)
        .set({
          status: parsed.data.decision,
          reviewComment: parsed.data.comment,
          reviewedBy: ctx.profile.id,
          reviewedAt: new Date(),
          updatedAt: new Date(),
        })
        .where(eq(leaveRequests.id, lr.id))
        .returning();

      return { request: updated, status: 200 as const };
    });

    if ('error' in outcome) {
      res.status(outcome.status).json({ error: outcome.error });
      return;
    }

    const [emp] = await db
      .select({ profileId: employees.profileId })
      .from(employees)
      .where(eq(employees.id, outcome.request.employeeId))
      .limit(1);
    if (emp?.profileId) {
      await notifyProfile({
        organizationId: ctx.organizationId,
        recipientProfileId: emp.profileId,
        title: `Leave request ${parsed.data.decision}`,
        message: `Your leave request (${outcome.request.startDate} to ${outcome.request.endDate}) was ${parsed.data.decision}.`,
        category: 'leave',
        linkModule: 'timeoff',
      });
    }

    await logAudit({
      organizationId: ctx.organizationId,
      actorProfileId: ctx.profile.id,
      actorEmail: ctx.profile.email,
      action: `leave.${parsed.data.decision}`,
      entityType: 'leave_request',
      entityId: outcome.request.id,
      details: { daysCount: outcome.request.daysCount },
    });

    res.json({ request: outcome.request });
  } catch (err) {
    console.error('Leave review error:', err);
    res.status(500).json({ error: 'Failed to process leave review.' });
  }
});

modulesRouter.patch('/leave/requests/:id/cancel', requireAuth, requireOrgMember, async (req: AuthRequest, res) => {
  const ctx = req.authCtx!;
  const [updated] = await db
    .update(leaveRequests)
    .set({ status: 'cancelled', updatedAt: new Date() })
    .where(
      and(
        eq(leaveRequests.id, String(req.params.id)),
        eq(leaveRequests.organizationId, ctx.organizationId),
        eq(leaveRequests.status, 'pending'),
        isAdminOrHR(ctx) ? undefined : ctx.employeeId ? eq(leaveRequests.employeeId, ctx.employeeId) : sql`1=0`,
      ),
    )
    .returning();
  if (!updated) {
    res.status(404).json({ error: 'Pending leave request not found or not authorized.' });
    return;
  }
  res.json({ request: updated });
});

// --- RECRUITMENT ---
modulesRouter.get('/recruitment/overview', requireAuth, requireOrgMember, requirePermission('recruitment.manage'), async (req: AuthRequest, res) => {
  try {
    const orgId = req.authCtx!.organizationId;
    const [jobs, apps, ivs] = await Promise.all([
      db
        .select({
          id: jobOpenings.id,
          title: jobOpenings.title,
          departmentId: jobOpenings.departmentId,
          departmentName: departments.name,
          location: jobOpenings.location,
          employmentType: jobOpenings.employmentType,
          openingsCount: jobOpenings.openingsCount,
          salaryRange: jobOpenings.salaryRange,
          description: jobOpenings.description,
          requirements: jobOpenings.requirements,
          status: jobOpenings.status,
          createdAt: jobOpenings.createdAt,
        })
        .from(jobOpenings)
        .leftJoin(departments, eq(jobOpenings.departmentId, departments.id))
        .where(eq(jobOpenings.organizationId, orgId))
        .orderBy(desc(jobOpenings.createdAt)),
      db
        .select({
          id: jobApplications.id,
          jobOpeningId: jobApplications.jobOpeningId,
          jobTitle: jobOpenings.title,
          candidateId: candidates.id,
          candidateName: candidates.fullName,
          candidateEmail: candidates.email,
          candidatePhone: candidates.phone,
          source: candidates.source,
          resumeFileName: candidates.resumeFileName,
          stage: jobApplications.stage,
          rating: jobApplications.rating,
          coverNote: jobApplications.coverNote,
          stageHistory: jobApplications.stageHistory,
          convertedEmployeeId: jobApplications.convertedEmployeeId,
          appliedAt: jobApplications.appliedAt,
        })
        .from(jobApplications)
        .innerJoin(jobOpenings, eq(jobApplications.jobOpeningId, jobOpenings.id))
        .innerJoin(candidates, eq(jobApplications.candidateId, candidates.id))
        .where(eq(jobApplications.organizationId, orgId))
        .orderBy(desc(jobApplications.appliedAt)),
      db
        .select({
          id: interviews.id,
          applicationId: interviews.applicationId,
          candidateName: candidates.fullName,
          jobTitle: jobOpenings.title,
          interviewerName: employees.fullName,
          scheduledAt: interviews.scheduledAt,
          durationMinutes: interviews.durationMinutes,
          mode: interviews.mode,
          locationOrLink: interviews.locationOrLink,
          status: interviews.status,
          feedback: interviews.feedback,
          recommendation: interviews.recommendation,
        })
        .from(interviews)
        .innerJoin(jobApplications, eq(interviews.applicationId, jobApplications.id))
        .innerJoin(candidates, eq(jobApplications.candidateId, candidates.id))
        .innerJoin(jobOpenings, eq(jobApplications.jobOpeningId, jobOpenings.id))
        .leftJoin(employees, eq(interviews.interviewerEmployeeId, employees.id))
        .where(eq(interviews.organizationId, orgId))
        .orderBy(asc(interviews.scheduledAt)),
    ]);

    res.json({ jobs, applications: apps, interviews: ivs, careersSlug: req.authCtx!.organizationSlug });
  } catch (err) {
    console.error('Recruitment overview error:', err);
    res.status(500).json({ error: 'Failed to load recruitment data.' });
  }
});

modulesRouter.post('/recruitment/jobs', requireAuth, requireOrgMember, requirePermission('recruitment.manage'), async (req: AuthRequest, res) => {
  try {
    const parsed = z
      .object({
        title: z.string().trim().min(3).max(120),
        departmentId: z.string().uuid().nullable().optional(),
        location: z.string().trim().max(100).default('Hybrid'),
        employmentType: z.enum(['Full-time', 'Part-time', 'Contract', 'Intern']).default('Full-time'),
        openingsCount: z.number().int().min(1).max(50).default(1),
        salaryRange: z.string().trim().max(60).optional().default(''),
        description: z.string().trim().min(10).max(2000),
        requirements: z.string().trim().max(2000).optional().default(''),
        status: z.enum(['draft', 'open', 'paused', 'closed']).default('open'),
      })
      .safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Please complete the job vacancy details.' });
      return;
    }
    const [created] = await db
      .insert(jobOpenings)
      .values({ organizationId: req.authCtx!.organizationId, createdBy: req.authCtx!.profile.id, ...parsed.data })
      .returning();
    res.status(201).json({ job: created });
  } catch (err) {
    console.error('Create job error:', err);
    res.status(500).json({ error: 'Failed to create job vacancy.' });
  }
});

modulesRouter.patch('/recruitment/applications/:id/stage', requireAuth, requireOrgMember, requirePermission('recruitment.manage'), async (req: AuthRequest, res) => {
  try {
    const parsed = z
      .object({
        stage: z.enum(['applied', 'screening', 'interview', 'offer', 'hired', 'rejected']),
        note: z.string().trim().max(300).optional(),
      })
      .safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid pipeline stage.' });
      return;
    }
    const ctx = req.authCtx!;
    const [existing] = await db
      .select()
      .from(jobApplications)
      .where(and(eq(jobApplications.id, String(req.params.id)), eq(jobApplications.organizationId, ctx.organizationId)))
      .limit(1);
    if (!existing) {
      res.status(404).json({ error: 'Application not found.' });
      return;
    }

    const history = [
      ...(Array.isArray(existing.stageHistory) ? existing.stageHistory : []),
      { stage: parsed.data.stage, changedBy: ctx.profile.fullName || ctx.profile.email, at: todayISO(), note: parsed.data.note },
    ];

    const [updated] = await db
      .update(jobApplications)
      .set({ stage: parsed.data.stage, stageHistory: history, updatedAt: new Date() })
      .where(eq(jobApplications.id, existing.id))
      .returning();

    await logAudit({
      organizationId: ctx.organizationId,
      actorProfileId: ctx.profile.id,
      actorEmail: ctx.profile.email,
      action: 'application.stage_changed',
      entityType: 'job_application',
      entityId: existing.id,
      details: { from: existing.stage, to: parsed.data.stage },
    });

    res.json({ application: updated });
  } catch (err) {
    console.error('Stage update error:', err);
    res.status(500).json({ error: 'Failed to move application stage.' });
  }
});

// Candidate-to-employee conversion inside transaction
modulesRouter.post('/recruitment/applications/:id/convert', requireAuth, requireOrgMember, requirePermission('employees.write'), async (req: AuthRequest, res) => {
  try {
    const ctx = req.authCtx!;
    const result = await db.transaction(async (tx) => {
      const [app] = await tx
        .select({
          id: jobApplications.id,
          jobOpeningId: jobApplications.jobOpeningId,
          candidateId: jobApplications.candidateId,
          stageHistory: jobApplications.stageHistory,
          convertedEmployeeId: jobApplications.convertedEmployeeId,
          candidateName: candidates.fullName,
          candidateEmail: candidates.email,
          candidatePhone: candidates.phone,
          departmentId: jobOpenings.departmentId,
          location: jobOpenings.location,
          employmentType: jobOpenings.employmentType,
        })
        .from(jobApplications)
        .innerJoin(candidates, eq(jobApplications.candidateId, candidates.id))
        .innerJoin(jobOpenings, eq(jobApplications.jobOpeningId, jobOpenings.id))
        .where(and(eq(jobApplications.id, String(req.params.id)), eq(jobApplications.organizationId, ctx.organizationId)))
        .limit(1);

      if (!app) return { error: 'Application not found.', status: 404 as const };
      if (app.convertedEmployeeId) return { error: 'Candidate has already been converted to an employee.', status: 409 as const };

      const [{ count }] = await tx.select({ count: sql<number>`count(*)::int` }).from(employees).where(eq(employees.organizationId, ctx.organizationId));
      const code = `TV-${String((count || 0) + 1001).padStart(4, '0')}`;

      const [newEmp] = await tx
        .insert(employees)
        .values({
          organizationId: ctx.organizationId,
          employeeCode: code,
          fullName: app.candidateName,
          email: app.candidateEmail,
          phone: app.candidatePhone ?? '',
          departmentId: app.departmentId,
          employmentType: app.employmentType,
          joiningDate: todayISO(),
          status: 'onboarding',
          location: app.location,
        })
        .returning();

      const due = new Date(Date.now() + 7 * 86400000).toISOString().slice(0, 10);
      await tx.insert(onboardingTasks).values([
        { organizationId: ctx.organizationId, employeeId: newEmp.id, title: 'Collect signed offer & ID documents', category: 'Documentation', dueDate: due, status: 'pending' },
        { organizationId: ctx.organizationId, employeeId: newEmp.id, title: 'Provision workspace & email account', category: 'Setup', dueDate: due, status: 'pending' },
        { organizationId: ctx.organizationId, employeeId: newEmp.id, title: 'Complete team orientation session', category: 'Orientation', dueDate: due, status: 'pending' },
      ]);

      await tx
        .update(jobApplications)
        .set({
          stage: 'hired',
          convertedEmployeeId: newEmp.id,
          stageHistory: [...(Array.isArray(app.stageHistory) ? app.stageHistory : []), { stage: 'hired', changedBy: ctx.profile.fullName || ctx.profile.email, at: todayISO(), note: 'Converted to employee' }],
          updatedAt: new Date(),
        })
        .where(eq(jobApplications.id, app.id));

      return { employee: newEmp, status: 201 as const };
    });

    if ('error' in result) {
      res.status(result.status).json({ error: result.error });
      return;
    }

    await logAudit({
      organizationId: ctx.organizationId,
      actorProfileId: ctx.profile.id,
      actorEmail: ctx.profile.email,
      action: 'candidate.converted_to_employee',
      entityType: 'employee',
      entityId: result.employee.id,
      details: { fullName: result.employee.fullName },
    });

    res.status(201).json({ employee: result.employee });
  } catch (err) {
    console.error('Convert candidate error:', err);
    res.status(500).json({ error: 'Could not convert candidate to employee.' });
  }
});

modulesRouter.post('/recruitment/interviews', requireAuth, requireOrgMember, requirePermission('recruitment.manage'), async (req: AuthRequest, res) => {
  try {
    const parsed = z
      .object({
        applicationId: z.string().uuid(),
        interviewerEmployeeId: z.string().uuid().nullable().optional(),
        scheduledAt: z.string().min(10),
        durationMinutes: z.number().int().min(15).max(180).default(45),
        mode: z.enum(['Video', 'In-person', 'Phone']).default('Video'),
        locationOrLink: z.string().trim().max(300).optional().default(''),
      })
      .safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid interview details.' });
      return;
    }
    const [created] = await db
      .insert(interviews)
      .values({
        organizationId: req.authCtx!.organizationId,
        applicationId: parsed.data.applicationId,
        interviewerEmployeeId: parsed.data.interviewerEmployeeId ?? null,
        scheduledAt: new Date(parsed.data.scheduledAt),
        durationMinutes: parsed.data.durationMinutes,
        mode: parsed.data.mode,
        locationOrLink: parsed.data.locationOrLink,
      })
      .returning();
    res.status(201).json({ interview: created });
  } catch (err) {
    console.error('Schedule interview error:', err);
    res.status(500).json({ error: 'Failed to schedule interview.' });
  }
});

modulesRouter.patch('/recruitment/interviews/:id/feedback', requireAuth, requireOrgMember, requirePermission('recruitment.manage'), async (req: AuthRequest, res) => {
  const parsed = z
    .object({
      feedback: z.string().trim().min(3).max(2000),
      recommendation: z.enum(['strong_hire', 'hire', 'hold', 'no_hire']),
    })
    .safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Provide interview feedback and recommendation.' });
    return;
  }
  const [updated] = await db
    .update(interviews)
    .set({ ...parsed.data, status: 'completed' })
    .where(and(eq(interviews.id, String(req.params.id)), eq(interviews.organizationId, req.authCtx!.organizationId)))
    .returning();
  if (!updated) {
    res.status(404).json({ error: 'Interview not found.' });
    return;
  }
  res.json({ interview: updated });
});

// --- ONBOARDING & OFFBOARDING ---
modulesRouter.get('/onboarding', requireAuth, requireOrgMember, async (req: AuthRequest, res) => {
  try {
    const ctx = req.authCtx!;
    const orgId = ctx.organizationId;
    const canManage = isAdminOrHR(ctx) || hasPermission(ctx, 'onboarding.manage');

    const [onboard, offboard] = await Promise.all([
      db
        .select({
          id: onboardingTasks.id,
          employeeId: onboardingTasks.employeeId,
          employeeName: employees.fullName,
          title: onboardingTasks.title,
          category: onboardingTasks.category,
          dueDate: onboardingTasks.dueDate,
          status: onboardingTasks.status,
          notes: onboardingTasks.notes,
          completedAt: onboardingTasks.completedAt,
        })
        .from(onboardingTasks)
        .innerJoin(employees, eq(onboardingTasks.employeeId, employees.id))
        .where(
          and(
            eq(onboardingTasks.organizationId, orgId),
            canManage ? undefined : ctx.employeeId ? eq(onboardingTasks.employeeId, ctx.employeeId) : sql`1=0`,
          ),
        )
        .orderBy(asc(onboardingTasks.dueDate)),
      canManage
        ? db
            .select({
              id: offboardingTasks.id,
              employeeId: offboardingTasks.employeeId,
              employeeName: employees.fullName,
              title: offboardingTasks.title,
              category: offboardingTasks.category,
              dueDate: offboardingTasks.dueDate,
              status: offboardingTasks.status,
              notes: offboardingTasks.notes,
              completedAt: offboardingTasks.completedAt,
            })
            .from(offboardingTasks)
            .innerJoin(employees, eq(offboardingTasks.employeeId, employees.id))
            .where(eq(offboardingTasks.organizationId, orgId))
            .orderBy(asc(offboardingTasks.dueDate))
        : Promise.resolve([]),
    ]);

    res.json({ onboardingTasks: onboard, offboardingTasks: offboard });
  } catch (err) {
    console.error('Onboarding load error:', err);
    res.status(500).json({ error: 'Failed to load onboarding checklists.' });
  }
});

modulesRouter.post('/onboarding', requireAuth, requireOrgMember, requirePermission('onboarding.manage'), async (req: AuthRequest, res) => {
  const parsed = z
    .object({
      flow: z.enum(['onboarding', 'offboarding']).default('onboarding'),
      employeeId: z.string().uuid(),
      title: z.string().trim().min(3).max(160),
      category: z.string().trim().min(2).max(40),
      dueDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
      notes: z.string().trim().max(400).optional().default(''),
    })
    .safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid checklist task details.' });
    return;
  }
  const table = parsed.data.flow === 'offboarding' ? offboardingTasks : onboardingTasks;
  const [created] = await db
    .insert(table)
    .values({
      organizationId: req.authCtx!.organizationId,
      employeeId: parsed.data.employeeId,
      title: parsed.data.title,
      category: parsed.data.category,
      dueDate: parsed.data.dueDate,
      notes: parsed.data.notes,
    })
    .returning();
  res.status(201).json({ task: created });
});

modulesRouter.patch('/onboarding/:flow/:id', requireAuth, requireOrgMember, async (req: AuthRequest, res) => {
  const flow = req.params.flow === 'offboarding' ? 'offboarding' : 'onboarding';
  const parsed = z.object({ status: z.enum(['pending', 'in_progress', 'completed']) }).safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid status.' });
    return;
  }
  const ctx = req.authCtx!;
  const canManage = isAdminOrHR(ctx) || hasPermission(ctx, 'onboarding.manage');
  const table = flow === 'offboarding' ? offboardingTasks : onboardingTasks;
  if (!canManage && flow === 'offboarding') {
    res.status(403).json({ error: 'Forbidden: Only authorized HR administrators can update offboarding tasks.' });
    return;
  }
  const [updated] = await db
    .update(table)
    .set({
      status: parsed.data.status,
      completedAt: parsed.data.status === 'completed' ? new Date() : null,
    })
    .where(
      and(
        eq(table.id, String(req.params.id)),
        eq(table.organizationId, ctx.organizationId),
        canManage ? undefined : ctx.employeeId ? eq(table.employeeId, ctx.employeeId) : sql`1=0`,
      ),
    )
    .returning();
  if (!updated) {
    res.status(404).json({ error: 'Task not found.' });
    return;
  }
  res.json({ task: updated });
});

// --- PERFORMANCE ---
modulesRouter.get('/performance', requireAuth, requireOrgMember, async (req: AuthRequest, res) => {
  try {
    const ctx = req.authCtx!;
    const orgId = ctx.organizationId;
    const canManage = isManagerOrAbove(ctx) || hasPermission(ctx, 'performance.manage');

    const [goals, reviews] = await Promise.all([
      db
        .select({
          id: performanceGoals.id,
          employeeId: performanceGoals.employeeId,
          employeeName: employees.fullName,
          title: performanceGoals.title,
          description: performanceGoals.description,
          cycle: performanceGoals.cycle,
          targetDate: performanceGoals.targetDate,
          progress: performanceGoals.progress,
          status: performanceGoals.status,
        })
        .from(performanceGoals)
        .innerJoin(employees, eq(performanceGoals.employeeId, employees.id))
        .where(
          and(
            eq(performanceGoals.organizationId, orgId),
            canManage ? undefined : ctx.employeeId ? eq(performanceGoals.employeeId, ctx.employeeId) : sql`1=0`,
          ),
        )
        .orderBy(asc(performanceGoals.targetDate)),
      db
        .select({
          id: performanceReviews.id,
          employeeId: performanceReviews.employeeId,
          employeeName: employees.fullName,
          cycle: performanceReviews.cycle,
          selfAssessment: performanceReviews.selfAssessment,
          managerFeedback: performanceReviews.managerFeedback,
          trainingRecommendation: performanceReviews.trainingRecommendation,
          overallRating: performanceReviews.overallRating,
          criteriaScores: performanceReviews.criteriaScores,
          status: performanceReviews.status,
          submittedAt: performanceReviews.submittedAt,
          completedAt: performanceReviews.completedAt,
        })
        .from(performanceReviews)
        .innerJoin(employees, eq(performanceReviews.employeeId, employees.id))
        .where(
          and(
            eq(performanceReviews.organizationId, orgId),
            // Confidential: visible only to subject employee, manager/HR/Admin
            canManage ? undefined : ctx.employeeId ? eq(performanceReviews.employeeId, ctx.employeeId) : sql`1=0`,
          ),
        )
        .orderBy(desc(performanceReviews.updatedAt)),
    ]);

    res.json({ goals, reviews });
  } catch (err) {
    console.error('Performance load error:', err);
    res.status(500).json({ error: 'Failed to load performance data.' });
  }
});

modulesRouter.post('/performance/goals', requireAuth, requireOrgMember, async (req: AuthRequest, res) => {
  const ctx = req.authCtx!;
  const parsed = z
    .object({
      employeeId: z.string().uuid().optional(),
      title: z.string().trim().min(3).max(160),
      description: z.string().trim().max(500).optional().default(''),
      cycle: z.string().trim().max(24).default('2026 H2'),
      targetDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    })
    .safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid goal details.' });
    return;
  }
  const targetEmployeeId = isManagerOrAbove(ctx) && parsed.data.employeeId ? parsed.data.employeeId : ctx.employeeId;
  if (!targetEmployeeId) {
    res.status(400).json({ error: 'Select an employee for this goal.' });
    return;
  }
  const [created] = await db
    .insert(performanceGoals)
    .values({
      organizationId: ctx.organizationId,
      employeeId: targetEmployeeId,
      title: parsed.data.title,
      description: parsed.data.description,
      cycle: parsed.data.cycle,
      targetDate: parsed.data.targetDate,
      createdBy: ctx.profile.id,
    })
    .returning();
  res.status(201).json({ goal: created });
});

modulesRouter.patch('/performance/goals/:id', requireAuth, requireOrgMember, async (req: AuthRequest, res) => {
  const parsed = z.object({ progress: z.number().int().min(0).max(100), status: z.enum(['on_track', 'at_risk', 'completed']).optional() }).safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Progress must be between 0 and 100.' });
    return;
  }
  const ctx = req.authCtx!;
  const canManage = isManagerOrAbove(ctx) || hasPermission(ctx, 'performance.manage');
  const status = parsed.data.progress >= 100 ? 'completed' : parsed.data.status ?? 'on_track';
  const [updated] = await db
    .update(performanceGoals)
    .set({ progress: parsed.data.progress, status, updatedAt: new Date() })
    .where(
      and(
        eq(performanceGoals.id, String(req.params.id)),
        eq(performanceGoals.organizationId, ctx.organizationId),
        canManage ? undefined : ctx.employeeId ? eq(performanceGoals.employeeId, ctx.employeeId) : sql`1=0`,
      ),
    )
    .returning();
  if (!updated) {
    res.status(404).json({ error: 'Goal not found.' });
    return;
  }
  res.json({ goal: updated });
});

modulesRouter.post('/performance/reviews', requireAuth, requireOrgMember, async (req: AuthRequest, res) => {
  const ctx = req.authCtx!;
  const parsed = z
    .object({
      employeeId: z.string().uuid().optional(),
      cycle: z.string().trim().max(24).default('2026 H2'),
      selfAssessment: z.string().trim().min(5).max(2000),
    })
    .safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Provide a self-assessment.' });
    return;
  }
  const targetEmployeeId = isManagerOrAbove(ctx) && parsed.data.employeeId ? parsed.data.employeeId : ctx.employeeId;
  if (!targetEmployeeId) {
    res.status(400).json({ error: 'No employee linked to this account.' });
    return;
  }
  const [created] = await db
    .insert(performanceReviews)
    .values({
      organizationId: ctx.organizationId,
      employeeId: targetEmployeeId,
      cycle: parsed.data.cycle,
      selfAssessment: parsed.data.selfAssessment,
      status: 'self_submitted',
      submittedAt: new Date(),
    })
    .returning();
  res.status(201).json({ review: created });
});

modulesRouter.patch('/performance/reviews/:id/evaluate', requireAuth, requireOrgMember, requirePermission('performance.manage'), async (req: AuthRequest, res) => {
  const parsed = z
    .object({
      managerFeedback: z.string().trim().min(5).max(2000),
      trainingRecommendation: z.string().trim().max(500).optional().default(''),
      overallRating: z.number().int().min(1).max(5),
    })
    .safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Provide manager feedback and a rating from 1 to 5.' });
    return;
  }
  const [updated] = await db
    .update(performanceReviews)
    .set({
      ...parsed.data,
      reviewerEmployeeId: req.authCtx!.employeeId,
      status: 'completed',
      completedAt: new Date(),
      updatedAt: new Date(),
    })
    .where(and(eq(performanceReviews.id, String(req.params.id)), eq(performanceReviews.organizationId, req.authCtx!.organizationId)))
    .returning();
  if (!updated) {
    res.status(404).json({ error: 'Review not found.' });
    return;
  }
  res.json({ review: updated });
});

// --- DOCUMENTS (Private Vault with authorized download) ---
modulesRouter.get('/documents', requireAuth, requireOrgMember, async (req: AuthRequest, res) => {
  const ctx = req.authCtx!;
  const canManage = isAdminOrHR(ctx) || hasPermission(ctx, 'documents.manage');
  const rows = await db
    .select({
      id: employeeDocuments.id,
      employeeId: employeeDocuments.employeeId,
      employeeName: employees.fullName,
      category: employeeDocuments.category,
      title: employeeDocuments.title,
      fileName: employeeDocuments.fileName,
      mimeType: employeeDocuments.mimeType,
      fileSizeBytes: employeeDocuments.fileSizeBytes,
      verificationStatus: employeeDocuments.verificationStatus,
      version: employeeDocuments.version,
      createdAt: employeeDocuments.createdAt,
    })
    .from(employeeDocuments)
    .innerJoin(employees, eq(employeeDocuments.employeeId, employees.id))
    .where(
      and(
        eq(employeeDocuments.organizationId, ctx.organizationId),
        canManage ? undefined : ctx.employeeId ? eq(employeeDocuments.employeeId, ctx.employeeId) : sql`1=0`,
      ),
    )
    .orderBy(desc(employeeDocuments.createdAt));
  res.json({ documents: rows });
});

modulesRouter.post('/documents', requireAuth, requireOrgMember, async (req: AuthRequest, res) => {
  try {
    const ctx = req.authCtx!;
    const parsed = z
      .object({
        employeeId: z.string().uuid().optional(),
        category: z.enum(['Contract', 'Identity', 'Policy', 'Certification', 'Payroll']).default('Contract'),
        title: z.string().trim().min(2).max(120),
        fileName: z.string().trim().min(1).max(120),
        mimeType: z.string().trim().min(3).max(120),
        fileDataBase64: z.string().min(4),
      })
      .safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid document payload.' });
      return;
    }
    if (!ALLOWED_DOC_MIMES.has(parsed.data.mimeType)) {
      res.status(400).json({ error: 'File type not permitted. Allowed: PDF, DOCX, PNG, JPG, WEBP, TXT, CSV.' });
      return;
    }
    const buf = Buffer.from(parsed.data.fileDataBase64, 'base64');
    if (buf.byteLength > MAX_UPLOAD_BYTES) {
      res.status(400).json({ error: 'File size exceeds the 2 MB limit.' });
      return;
    }
    const canManage = isAdminOrHR(ctx) || hasPermission(ctx, 'documents.manage');
    const empId = canManage && parsed.data.employeeId ? parsed.data.employeeId : ctx.employeeId;
    if (!empId) {
      res.status(400).json({ error: 'Select an employee for this document.' });
      return;
    }

    const [created] = await db
      .insert(employeeDocuments)
      .values({
        organizationId: ctx.organizationId,
        employeeId: empId,
        category: parsed.data.category,
        title: parsed.data.title,
        fileName: sanitizeFilename(parsed.data.fileName),
        mimeType: parsed.data.mimeType,
        fileSizeBytes: buf.byteLength,
        fileDataBase64: parsed.data.fileDataBase64,
        uploadedBy: ctx.profile.id,
      })
      .returning({
        id: employeeDocuments.id,
        title: employeeDocuments.title,
        fileName: employeeDocuments.fileName,
        category: employeeDocuments.category,
        verificationStatus: employeeDocuments.verificationStatus,
      });

    await logAudit({
      organizationId: ctx.organizationId,
      actorProfileId: ctx.profile.id,
      actorEmail: ctx.profile.email,
      action: 'document.uploaded',
      entityType: 'document',
      entityId: created.id,
      details: { title: created.title, category: created.category },
    });

    res.status(201).json({ document: created });
  } catch (err) {
    console.error('Document upload error:', err);
    res.status(500).json({ error: 'Failed to upload document.' });
  }
});

modulesRouter.get('/documents/:id/download', requireAuth, requireOrgMember, async (req: AuthRequest, res) => {
  const ctx = req.authCtx!;
  const [doc] = await db
    .select()
    .from(employeeDocuments)
    .where(and(eq(employeeDocuments.id, String(req.params.id)), eq(employeeDocuments.organizationId, ctx.organizationId)))
    .limit(1);
  if (!doc) {
    res.status(404).json({ error: 'Document not found.' });
    return;
  }
  const canAccess = isAdminOrHR(ctx) || hasPermission(ctx, 'documents.manage') || doc.employeeId === ctx.employeeId;
  if (!canAccess) {
    res.status(403).json({ error: 'Forbidden: You do not have permission to download this document.' });
    return;
  }
  const bytes = Buffer.from(doc.fileDataBase64 ?? '', 'base64');
  res.setHeader('Content-Type', doc.mimeType);
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Content-Disposition', `attachment; filename="${sanitizeFilename(doc.fileName)}"`);
  res.send(bytes);
});

modulesRouter.patch('/documents/:id/verify', requireAuth, requireOrgMember, requirePermission('documents.manage'), async (req: AuthRequest, res) => {
  const parsed = z.object({ status: z.enum(['verified', 'rejected']) }).safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid verification status.' });
    return;
  }
  const [updated] = await db
    .update(employeeDocuments)
    .set({ verificationStatus: parsed.data.status, verifiedBy: req.authCtx!.profile.id, verifiedAt: new Date() })
    .where(and(eq(employeeDocuments.id, String(req.params.id)), eq(employeeDocuments.organizationId, req.authCtx!.organizationId)))
    .returning();
  if (!updated) {
    res.status(404).json({ error: 'Document not found.' });
    return;
  }
  res.json({ document: updated });
});

modulesRouter.delete('/documents/:id', requireAuth, requireOrgMember, requirePermission('documents.manage'), async (req: AuthRequest, res) => {
  await db
    .delete(employeeDocuments)
    .where(and(eq(employeeDocuments.id, String(req.params.id)), eq(employeeDocuments.organizationId, req.authCtx!.organizationId)));
  res.json({ success: true });
});

// --- ANNOUNCEMENTS & NOTIFICATIONS ---
modulesRouter.get('/announcements', requireAuth, requireOrgMember, async (req: AuthRequest, res) => {
  const rows = await db
    .select({
      id: announcements.id,
      title: announcements.title,
      body: announcements.body,
      scope: announcements.scope,
      priority: announcements.priority,
      departmentName: departments.name,
      authorName: announcements.authorName,
      publishedAt: announcements.publishedAt,
    })
    .from(announcements)
    .leftJoin(departments, eq(announcements.departmentId, departments.id))
    .where(eq(announcements.organizationId, req.authCtx!.organizationId))
    .orderBy(desc(announcements.publishedAt));
  res.json({ announcements: rows });
});

modulesRouter.post('/announcements', requireAuth, requireOrgMember, requirePermission('announcements.manage'), async (req: AuthRequest, res) => {
  const parsed = z
    .object({
      title: z.string().trim().min(3).max(160),
      body: z.string().trim().min(5).max(3000),
      scope: z.enum(['company', 'department']).default('company'),
      departmentId: z.string().uuid().nullable().optional(),
      priority: z.enum(['normal', 'important']).default('normal'),
    })
    .safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Provide a title and announcement message.' });
    return;
  }
  const ctx = req.authCtx!;
  const [created] = await db
    .insert(announcements)
    .values({
      organizationId: ctx.organizationId,
      title: parsed.data.title,
      body: parsed.data.body,
      scope: parsed.data.scope,
      departmentId: parsed.data.scope === 'department' ? (parsed.data.departmentId ?? null) : null,
      priority: parsed.data.priority,
      authorProfileId: ctx.profile.id,
      authorName: ctx.profile.fullName || ctx.profile.email,
    })
    .returning();

  // Persist notifications for all active members
  const members = await db
    .select({ profileId: organizationMembers.profileId })
    .from(organizationMembers)
    .where(and(eq(organizationMembers.organizationId, ctx.organizationId), eq(organizationMembers.status, 'active')));
  for (const m of members) {
    if (m.profileId !== ctx.profile.id) {
      await notifyProfile({
        organizationId: ctx.organizationId,
        recipientProfileId: m.profileId,
        title: `Announcement: ${created.title}`,
        message: created.body.slice(0, 120),
        category: 'announcement',
        linkModule: 'announcements',
      });
    }
  }

  res.status(201).json({ announcement: created });
});

modulesRouter.get('/notifications', requireAuth, requireOrgMember, async (req: AuthRequest, res) => {
  const ctx = req.authCtx!;
  const rows = await db
    .select()
    .from(notifications)
    .where(and(eq(notifications.organizationId, ctx.organizationId), eq(notifications.recipientProfileId, ctx.profile.id)))
    .orderBy(desc(notifications.createdAt))
    .limit(30);
  res.json({ notifications: rows, unreadCount: rows.filter((n) => !n.isRead).length });
});

modulesRouter.patch('/notifications/:id/read', requireAuth, requireOrgMember, async (req: AuthRequest, res) => {
  const ctx = req.authCtx!;
  await db
    .update(notifications)
    .set({ isRead: true })
    .where(
      and(
        eq(notifications.id, String(req.params.id)),
        eq(notifications.organizationId, ctx.organizationId),
        eq(notifications.recipientProfileId, ctx.profile.id),
      ),
    );
  res.json({ success: true });
});

modulesRouter.post('/notifications/read-all', requireAuth, requireOrgMember, async (req: AuthRequest, res) => {
  const ctx = req.authCtx!;
  await db
    .update(notifications)
    .set({ isRead: true })
    .where(and(eq(notifications.organizationId, ctx.organizationId), eq(notifications.recipientProfileId, ctx.profile.id)));
  res.json({ success: true });
});

// --- REPORTS ---
modulesRouter.get('/reports/:type', requireAuth, requireOrgMember, requirePermission('reports.view'), async (req: AuthRequest, res) => {
  try {
    const orgId = req.authCtx!.organizationId;
    const type = String(req.params.type);

    if (type === 'headcount') {
      const rows = await db
        .select({
          code: employees.employeeCode,
          name: employees.fullName,
          department: departments.name,
          designation: designations.title,
          type: employees.employmentType,
          location: employees.location,
          joiningDate: employees.joiningDate,
          status: employees.status,
        })
        .from(employees)
        .leftJoin(departments, eq(employees.departmentId, departments.id))
        .leftJoin(designations, eq(employees.designationId, designations.id))
        .where(eq(employees.organizationId, orgId))
        .orderBy(asc(employees.employeeCode));
      res.json({ title: 'Headcount Report', columns: ['Code', 'Name', 'Department', 'Designation', 'Type', 'Location', 'Joining Date', 'Status'], rows: rows.map((r) => [r.code, r.name, r.department ?? '—', r.designation ?? '—', r.type, r.location, r.joiningDate, r.status]) });
      return;
    }

    if (type === 'attendance') {
      const rows = await db
        .select({
          date: attendanceRecords.date,
          employee: employees.fullName,
          department: departments.name,
          status: attendanceRecords.status,
          workMinutes: attendanceRecords.workMinutes,
          lateMinutes: attendanceRecords.lateMinutes,
        })
        .from(attendanceRecords)
        .innerJoin(employees, eq(attendanceRecords.employeeId, employees.id))
        .leftJoin(departments, eq(employees.departmentId, departments.id))
        .where(eq(attendanceRecords.organizationId, orgId))
        .orderBy(desc(attendanceRecords.date))
        .limit(200);
      res.json({ title: 'Attendance Report', columns: ['Date', 'Employee', 'Department', 'Status', 'Hours', 'Late (min)'], rows: rows.map((r) => [r.date, r.employee, r.department ?? '—', r.status, (r.workMinutes / 60).toFixed(1), String(r.lateMinutes)]) });
      return;
    }

    if (type === 'leave') {
      const rows = await db
        .select({
          employee: employees.fullName,
          type: leaveTypes.name,
          start: leaveRequests.startDate,
          end: leaveRequests.endDate,
          days: leaveRequests.daysCount,
          status: leaveRequests.status,
        })
        .from(leaveRequests)
        .innerJoin(employees, eq(leaveRequests.employeeId, employees.id))
        .innerJoin(leaveTypes, eq(leaveRequests.leaveTypeId, leaveTypes.id))
        .where(eq(leaveRequests.organizationId, orgId))
        .orderBy(desc(leaveRequests.createdAt));
      res.json({ title: 'Leave Utilization Report', columns: ['Employee', 'Leave Type', 'Start Date', 'End Date', 'Days', 'Status'], rows: rows.map((r) => [r.employee, r.type, r.start, r.end, r.days, r.status]) });
      return;
    }

    if (type === 'recruitment') {
      const rows = await db
        .select({
          candidate: candidates.fullName,
          job: jobOpenings.title,
          source: candidates.source,
          stage: jobApplications.stage,
          rating: jobApplications.rating,
        })
        .from(jobApplications)
        .innerJoin(candidates, eq(jobApplications.candidateId, candidates.id))
        .innerJoin(jobOpenings, eq(jobApplications.jobOpeningId, jobOpenings.id))
        .where(eq(jobApplications.organizationId, orgId));
      res.json({ title: 'Recruitment Funnel Report', columns: ['Candidate', 'Position', 'Source', 'Stage', 'Rating'], rows: rows.map((r) => [r.candidate, r.job, r.source ?? '—', r.stage, r.rating ? `${r.rating}/5` : '—']) });
      return;
    }

    if (type === 'onboarding') {
      const rows = await db
        .select({
          employee: employees.fullName,
          title: onboardingTasks.title,
          category: onboardingTasks.category,
          dueDate: onboardingTasks.dueDate,
          status: onboardingTasks.status,
        })
        .from(onboardingTasks)
        .innerJoin(employees, eq(onboardingTasks.employeeId, employees.id))
        .where(eq(onboardingTasks.organizationId, orgId));
      res.json({ title: 'Onboarding Completion Report', columns: ['Employee', 'Task', 'Category', 'Due Date', 'Status'], rows: rows.map((r) => [r.employee, r.title, r.category, r.dueDate, r.status]) });
      return;
    }

    if (type === 'performance') {
      const rows = await db
        .select({
          employee: employees.fullName,
          cycle: performanceReviews.cycle,
          rating: performanceReviews.overallRating,
          status: performanceReviews.status,
        })
        .from(performanceReviews)
        .innerJoin(employees, eq(performanceReviews.employeeId, employees.id))
        .where(eq(performanceReviews.organizationId, orgId));
      res.json({ title: 'Performance Reviews Report', columns: ['Employee', 'Cycle', 'Rating', 'Status'], rows: rows.map((r) => [r.employee, r.cycle, r.rating ? `${r.rating}/5` : 'Pending', r.status]) });
      return;
    }

    res.status(400).json({ error: 'Unknown report type.' });
  } catch (err) {
    console.error('Report generation error:', err);
    res.status(500).json({ error: 'Failed to generate report.' });
  }
});

// --- SETTINGS: ROLES, INVITATIONS, AUDIT LOGS ---
modulesRouter.get('/settings/roles', requireAuth, requireOrgMember, requirePermission('settings.manage'), async (req: AuthRequest, res) => {
  const orgId = req.authCtx!.organizationId;
  const [roleRows, permRows, members] = await Promise.all([
    db.select().from(roles).where(eq(roles.organizationId, orgId)).orderBy(asc(roles.name)),
    db.select().from(permissions).orderBy(asc(permissions.module)),
    db
      .select({
        id: organizationMembers.id,
        email: profiles.email,
        fullName: profiles.fullName,
        roleName: roles.name,
        roleKey: roles.key,
        status: organizationMembers.status,
        joinedAt: organizationMembers.joinedAt,
      })
      .from(organizationMembers)
      .innerJoin(profiles, eq(organizationMembers.profileId, profiles.id))
      .innerJoin(roles, eq(organizationMembers.roleId, roles.id))
      .where(eq(organizationMembers.organizationId, orgId)),
  ]);
  res.json({ roles: roleRows, permissions: permRows, members });
});

modulesRouter.patch('/settings/roles/:id', requireAuth, requireOrgMember, requirePermission('settings.manage'), async (req: AuthRequest, res) => {
  const parsed = z.object({ permissionKeys: z.array(z.string()) }).safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid permissions list.' });
    return;
  }
  const [existing] = await db
    .select()
    .from(roles)
    .where(and(eq(roles.id, String(req.params.id)), eq(roles.organizationId, req.authCtx!.organizationId)))
    .limit(1);
  if (!existing) {
    res.status(404).json({ error: 'Role not found.' });
    return;
  }
  if (existing.key === 'owner') {
    res.status(400).json({ error: 'Owner role permissions cannot be restricted.' });
    return;
  }
  const [updated] = await db
    .update(roles)
    .set({ permissionKeys: parsed.data.permissionKeys })
    .where(eq(roles.id, existing.id))
    .returning();

  await logAudit({
    organizationId: req.authCtx!.organizationId,
    actorProfileId: req.authCtx!.profile.id,
    actorEmail: req.authCtx!.profile.email,
    action: 'role.permissions_updated',
    entityType: 'role',
    entityId: updated.id,
    details: { role: updated.key, count: updated.permissionKeys.length },
  });

  res.json({ role: updated });
});

modulesRouter.get('/settings/invitations', requireAuth, requireOrgMember, requirePermission('settings.manage'), async (req: AuthRequest, res) => {
  const rows = await db
    .select({
      id: invitations.id,
      email: invitations.email,
      roleName: roles.name,
      departmentName: departments.name,
      tokenCode: invitations.tokenCode,
      status: invitations.status,
      expiresAt: invitations.expiresAt,
      createdAt: invitations.createdAt,
    })
    .from(invitations)
    .innerJoin(roles, eq(invitations.roleId, roles.id))
    .leftJoin(departments, eq(invitations.departmentId, departments.id))
    .where(eq(invitations.organizationId, req.authCtx!.organizationId))
    .orderBy(desc(invitations.createdAt));
  res.json({ invitations: rows });
});

modulesRouter.post('/settings/invitations', requireAuth, requireOrgMember, requirePermission('settings.manage'), async (req: AuthRequest, res) => {
  const parsed = z
    .object({
      email: z.string().trim().email(),
      roleId: z.string().uuid(),
      departmentId: z.string().uuid().nullable().optional(),
      designationId: z.string().uuid().nullable().optional(),
    })
    .safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Provide a valid email and role.' });
    return;
  }
  const ctx = req.authCtx!;
  const [role] = await db
    .select()
    .from(roles)
    .where(and(eq(roles.id, parsed.data.roleId), eq(roles.organizationId, ctx.organizationId)))
    .limit(1);
  if (!role) {
    res.status(404).json({ error: 'Role not found.' });
    return;
  }
  const [created] = await db
    .insert(invitations)
    .values({
      organizationId: ctx.organizationId,
      email: parsed.data.email.toLowerCase(),
      roleId: role.id,
      departmentId: parsed.data.departmentId ?? null,
      designationId: parsed.data.designationId ?? null,
      tokenCode: generateInviteToken(),
      invitedBy: ctx.profile.id,
      expiresAt: new Date(Date.now() + 14 * 86400000),
    })
    .returning();

  await logAudit({
    organizationId: ctx.organizationId,
    actorProfileId: ctx.profile.id,
    actorEmail: ctx.profile.email,
    action: 'invitation.created',
    entityType: 'invitation',
    entityId: created.id,
    details: { email: created.email, role: role.key },
  });

  res.status(201).json({ invitation: created });
});

modulesRouter.delete('/settings/invitations/:id', requireAuth, requireOrgMember, requirePermission('settings.manage'), async (req: AuthRequest, res) => {
  await db
    .update(invitations)
    .set({ status: 'revoked' })
    .where(and(eq(invitations.id, String(req.params.id)), eq(invitations.organizationId, req.authCtx!.organizationId)));
  res.json({ success: true });
});

modulesRouter.get('/settings/audit-logs', requireAuth, requireOrgMember, requirePermission('settings.manage'), async (req: AuthRequest, res) => {
  const rows = await db
    .select()
    .from(auditLogs)
    .where(eq(auditLogs.organizationId, req.authCtx!.organizationId))
    .orderBy(desc(auditLogs.createdAt))
    .limit(100);
  res.json({ logs: rows });
});
