import type { Request, Response, NextFunction } from 'express';
import type { DecodedIdToken } from 'firebase-admin/auth';
import { and, eq } from 'drizzle-orm';
import { adminAuth } from '../lib/firebase-admin.ts';
import { db } from '../db/index.ts';
import { employees, organizationMembers, organizations, profiles, roles } from '../db/schema.ts';

export interface AuthContext {
  profile: {
    id: string;
    uid: string;
    email: string;
    fullName: string;
    avatarUrl: string | null;
  };
  organizationId: string;
  organizationName: string;
  organizationSlug: string;
  roleKey: string;
  roleName: string;
  permissionKeys: string[];
  employeeId: string | null;
}

export interface AuthRequest extends Request {
  user?: DecodedIdToken;
  profile?: AuthContext['profile'];
  authCtx?: AuthContext;
}

export const requireAuth = async (
  req: AuthRequest,
  res: Response,
  next: NextFunction,
): Promise<void> => {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Unauthorized: Missing authentication token.' });
    return;
  }

  const token = authHeader.slice('Bearer '.length).trim();
  if (!token) {
    res.status(401).json({ error: 'Unauthorized: Empty authentication token.' });
    return;
  }

  try {
    const decoded = await adminAuth.verifyIdToken(token);
    req.user = decoded;

    const email = (decoded.email ?? '').toLowerCase();
    const fullName = decoded.name ?? (email.split('@')[0] || 'User');
    const avatarUrl = decoded.picture ?? null;

    const [profile] = await db
      .insert(profiles)
      .values({
        uid: decoded.uid,
        email,
        fullName,
        avatarUrl,
      })
      .onConflictDoUpdate({
        target: profiles.uid,
        set: {
          email,
          updatedAt: new Date(),
        },
      })
      .returning({
        id: profiles.id,
        uid: profiles.uid,
        email: profiles.email,
        fullName: profiles.fullName,
        avatarUrl: profiles.avatarUrl,
      });

    req.profile = profile;
    next();
  } catch (error) {
    console.error('Auth verification error:', error);
    res.status(401).json({ error: 'Unauthorized: Invalid or expired token.' });
  }
};

export const requireOrgMember = async (
  req: AuthRequest,
  res: Response,
  next: NextFunction,
): Promise<void> => {
  if (!req.profile) {
    res.status(401).json({ error: 'Unauthorized.' });
    return;
  }

  const orgId = (req.headers['x-organization-id'] as string | undefined)?.trim();
  if (!orgId) {
    res.status(400).json({ error: 'Missing X-Organization-Id header.' });
    return;
  }

  const uuidRegex = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
  if (!uuidRegex.test(orgId)) {
    res.status(400).json({ error: 'Invalid organization identifier.' });
    return;
  }

  try {
    const rows = await db
      .select({
        membershipId: organizationMembers.id,
        memberStatus: organizationMembers.status,
        organizationId: organizations.id,
        organizationName: organizations.name,
        organizationSlug: organizations.slug,
        roleKey: roles.key,
        roleName: roles.name,
        permissionKeys: roles.permissionKeys,
      })
      .from(organizationMembers)
      .innerJoin(organizations, eq(organizationMembers.organizationId, organizations.id))
      .innerJoin(roles, eq(organizationMembers.roleId, roles.id))
      .where(
        and(
          eq(organizationMembers.organizationId, orgId),
          eq(organizationMembers.profileId, req.profile.id),
          eq(organizationMembers.status, 'active'),
        ),
      )
      .limit(1);

    if (rows.length === 0) {
      res.status(403).json({ error: 'Forbidden: You do not have access to this organization.' });
      return;
    }

    const m = rows[0];

    const [emp] = await db
      .select({ id: employees.id })
      .from(employees)
      .where(
        and(eq(employees.organizationId, orgId), eq(employees.profileId, req.profile.id)),
      )
      .limit(1);

    req.authCtx = {
      profile: req.profile,
      organizationId: m.organizationId,
      organizationName: m.organizationName,
      organizationSlug: m.organizationSlug,
      roleKey: m.roleKey,
      roleName: m.roleName,
      permissionKeys: Array.isArray(m.permissionKeys) ? m.permissionKeys : [],
      employeeId: emp?.id ?? null,
    };

    next();
  } catch (error) {
    console.error('Org membership check failed:', error);
    res.status(500).json({ error: 'Failed to verify organization access.' });
  }
};

export function hasPermission(ctx: AuthContext, permission: string): boolean {
  if (ctx.roleKey === 'owner' || ctx.roleKey === 'admin') return true;
  return ctx.permissionKeys.includes(permission) || ctx.permissionKeys.includes('*');
}

export const requirePermission = (permission: string) => {
  return (req: AuthRequest, res: Response, next: NextFunction): void => {
    if (!req.authCtx) {
      res.status(401).json({ error: 'Unauthorized.' });
      return;
    }
    if (!hasPermission(req.authCtx, permission)) {
      res.status(403).json({ error: 'Forbidden: Insufficient permissions for this action.' });
      return;
    }
    next();
  };
};

export const isAdminOrHR = (ctx: AuthContext): boolean => {
  return ['owner', 'admin', 'hr_admin'].includes(ctx.roleKey);
};

export const isManagerOrAbove = (ctx: AuthContext): boolean => {
  return ['owner', 'admin', 'hr_admin', 'manager'].includes(ctx.roleKey);
};
