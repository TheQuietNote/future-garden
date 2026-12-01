import type { NextFunction, Request, Response } from 'express';
import type { DecodedIdToken } from 'firebase-admin/auth';
import { adminAuth } from '../lib/firebase-admin.ts';
import {
  isAdminRole,
  isSuperAdminRole,
  isWriterRole,
  normalizeUserRole,
} from '../types/domain.ts';
import type { UserRole } from '../types/domain.ts';

export interface AuthRequest extends Request {
  user?: DecodedIdToken;
  userRole?: UserRole;
}

function parseEmailList(raw?: string): string[] {
  return (raw ?? '')
    .split(',')
    .map((e) => e.trim().toLowerCase())
    .filter(Boolean);
}

export function isConfiguredSuperAdminEmail(email?: string | null): boolean {
  if (!email) return false;
  const normalized = email.trim().toLowerCase();
  return parseEmailList(process.env.SUPER_ADMIN_EMAILS).includes(normalized);
}

export function isConfiguredAdminEmail(email?: string | null): boolean {
  if (!email) return false;
  const normalized = email.trim().toLowerCase();
  return parseEmailList(process.env.ADMIN_EMAILS).includes(normalized);
}

export async function resolveAuthoritativeUserRole(decoded: DecodedIdToken): Promise<UserRole> {
  const { db } = await import('../db/index.ts');
  const { users } = await import('../db/schema.ts');
  const { eq } = await import('drizzle-orm');

  const rows = await db
    .select({ role: users.role, email: users.email, emailVerified: users.emailVerified })
    .from(users)
    .where(eq(users.uid, decoded.uid))
    .limit(1);

  const row = rows[0];
  const dbRole = normalizeUserRole(row?.role);

  if (dbRole === 'super_admin') return 'super_admin';

  // Server-side env bootstrap check (only trusts verified email tokens)
  const verifiedEmail = decoded.email_verified ? decoded.email : null;
  if (verifiedEmail && isConfiguredSuperAdminEmail(verifiedEmail)) {
    return 'super_admin';
  }
  if (dbRole === 'admin') return 'admin';
  if (verifiedEmail && isConfiguredAdminEmail(verifiedEmail)) {
    return 'admin';
  }
  return dbRole;
}

export const requireAuth = async (
  req: AuthRequest,
  res: Response,
  next: NextFunction,
) => {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return res.status(401).json({ error: 'Authentication required. Please sign in.' });
  }

  const token = authHeader.slice('Bearer '.length).trim();
  if (!token) {
    return res.status(401).json({ error: 'Authentication required. Missing bearer token.' });
  }

  try {
    const decoded = await adminAuth.verifyIdToken(token);
    req.user = decoded;
    return next();
  } catch (error) {
    console.error('Firebase token verification failed:', error);
    return res.status(401).json({ error: 'Invalid or expired session. Please sign in again.' });
  }
};

export const optionalAuth = async (
  req: AuthRequest,
  _res: Response,
  next: NextFunction,
) => {
  const authHeader = req.headers.authorization;
  if (authHeader && authHeader.startsWith('Bearer ')) {
    const token = authHeader.slice('Bearer '.length).trim();
    if (token) {
      try {
        req.user = await adminAuth.verifyIdToken(token);
      } catch {
        // Invalid optional token falls back to anonymous read
      }
    }
  }
  return next();
};

export const requireWriter = async (
  req: AuthRequest,
  res: Response,
  next: NextFunction,
) => {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return res.status(401).json({ error: 'Authentication required. Please sign in.' });
  }
  const token = authHeader.slice('Bearer '.length).trim();
  if (!token) {
    return res.status(401).json({ error: 'Missing bearer token.' });
  }

  try {
    const decoded = await adminAuth.verifyIdToken(token);
    req.user = decoded;
    const role = await resolveAuthoritativeUserRole(decoded);
    req.userRole = role;

    if (!isWriterRole(role)) {
      return res.status(403).json({
        error:
          'Writer privileges are required to access publishing tools, writer analytics, and earnings. Enable Writer access on your account to continue.',
      });
    }
    return next();
  } catch (error) {
    console.error('Writer verification failed:', error);
    return res.status(401).json({ error: 'Invalid or expired session.' });
  }
};

export const requireAdmin = async (
  req: AuthRequest,
  res: Response,
  next: NextFunction,
) => {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return res.status(401).json({ error: 'Administrator authentication required.' });
  }
  const token = authHeader.slice('Bearer '.length).trim();
  if (!token) {
    return res.status(401).json({ error: 'Missing bearer token.' });
  }

  try {
    const decoded = await adminAuth.verifyIdToken(token);
    req.user = decoded;
    const role = await resolveAuthoritativeUserRole(decoded);
    req.userRole = role;

    if (!isAdminRole(role)) {
      return res.status(403).json({
        error: 'Access denied. Administrator permissions are required for this action.',
      });
    }

    return next();
  } catch (error) {
    console.error('Admin verification failed:', error);
    return res.status(401).json({ error: 'Invalid or expired session.' });
  }
};

export const requireSuperAdmin = async (
  req: AuthRequest,
  res: Response,
  next: NextFunction,
) => {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return res.status(401).json({ error: 'Super Administrator authentication required.' });
  }
  const token = authHeader.slice('Bearer '.length).trim();
  if (!token) {
    return res.status(401).json({ error: 'Missing bearer token.' });
  }

  try {
    const decoded = await adminAuth.verifyIdToken(token);
    req.user = decoded;
    const role = await resolveAuthoritativeUserRole(decoded);
    req.userRole = role;

    if (!isSuperAdminRole(role)) {
      return res.status(403).json({
        error:
          'Access denied. Super Administrator authority is required to assign or revoke administrative roles.',
      });
    }

    return next();
  } catch (error) {
    console.error('Super Admin verification failed:', error);
    return res.status(401).json({ error: 'Invalid or expired session.' });
  }
};
