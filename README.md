# Talenvia — HR & Workforce Management System

Talenvia is a multi-tenant B2B HR and workforce management platform built with **TypeScript**, **React 19**, **Vite**, **Tailwind CSS v4**, **Express**, **Drizzle ORM**, **PostgreSQL (Cloud SQL)**, and **Firebase Authentication**.

> **Environment Note:** This workspace runs the live full-stack application on **React + Express + Cloud SQL for PostgreSQL + Firebase Authentication**. All 29 relational domain tables, multi-tenant authorization checks, server-authoritative attendance logic, transactional leave approvals, private document vault, and public careers portal run directly against PostgreSQL.

## Modules

1. **Overview** — Executive analytics (headcount, growth, attendance trends, department distribution, recruitment pipeline, pending approvals, upcoming holidays) and employee self-service check-in bar.
2. **People** — Employee directory (table & card views), search/filters/sorting/pagination, create/edit/deactivate/reactivate workflows, CSV import & export, and 6-tab employee detail view.
3. **Organization** — Departments, teams, designations, holiday calendar, and interactive reporting hierarchy tree with server-side circular-reporting prevention.
4. **Attendance** — Server-timestamped check-in/out (duplicate-protected), monthly records, department summaries, and correction requests with manager approvals.
5. **Time Off** — Leave types & balances, overlap- and balance-validated requests, transactional approvals/rejections, and request cancellation.
6. **Recruitment** — Job openings, public careers page (`?careers=<org-slug>`), Kanban pipeline with stage history, interviews & feedback, and candidate-to-employee conversion.
7. **Onboarding** — Onboarding and offboarding task checklists with progress tracking and status transitions.
8. **Performance** — Goals progress tracking and confidential self-assessments & manager evaluations.
9. **Documents** — Private vault with MIME allowlist & 2 MB upload limit, verification workflow, authorized downloads, and deletion.
10. **Announcements** — Company/department announcements connected to persistent in-app notifications.
11. **Reports** — Live database-backed Headcount, Attendance, Leave, Recruitment, Onboarding, and Performance reports with CSV export and print-friendly layout.
12. **Settings** — User profile, organization preferences, RBAC permissions matrix, invitation token generation & revocation, and audit log viewer.

## Architecture

```
Browser (React SPA + Firebase Auth ID Tokens)
   │  Authorization: Bearer <idToken>
   │  X-Organization-Id: <orgUuid>
   ▼
Express API Server (server.ts)
   ├── requireAuth (Firebase Admin cryptographic verification + profile upsert)
   ├── requireOrgMember (strict tenant membership lookup)
   ├── requirePermission (RBAC check separated from job designations)
   └── Drizzle ORM (parameterized queries + transactions)
          ▼
     PostgreSQL (29 normalized tenant-scoped tables)
```

## Database Schema (29 Tables)

Defined in `src/db/schema.ts`:
`profiles`, `organizations`, `permissions`, `roles`, `organization_members`, `designations`, `work_schedules`, `departments`, `teams`, `employees`, `holidays`, `attendance_records`, `attendance_corrections`, `leave_types`, `leave_balances`, `leave_requests`, `job_openings`, `candidates`, `job_applications`, `interviews`, `onboarding_tasks`, `offboarding_tasks`, `employee_documents`, `performance_goals`, `performance_reviews`, `announcements`, `notifications`, `invitations`, `audit_logs`.

## Local Setup

1. Copy `.env.example` to `.env` and populate PostgreSQL connection parameters (`SQL_HOST`, `SQL_DB_NAME`, `SQL_USER`, `SQL_PASSWORD`, `SQL_ADMIN_USER`, `SQL_ADMIN_PASSWORD`).
2. Ensure `firebase-applet-config.json` points to your Firebase project with Google Sign-In enabled.
3. Install dependencies: `bun install --frozen-lockfile`
4. Push schema: `bunx drizzle-kit push --config=src/db/drizzle.config.ts`
5. Start development server: `bun run dev`
6. Run type check: `bun run lint`
7. Build production bundle: `bun run build`

## Safe Sample Workspace

Sign in with Google and select **Sample workspace** to provision an isolated copy of **Northstar Labs** (12 fictional employees, 6 departments, attendance logs, leave requests, hiring pipeline, onboarding tasks, goals, reviews, and sample documents). No real organization data is ever exposed to public or demo users.

## License

Apache-2.0
