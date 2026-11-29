import { NextFunction, Request, Response } from 'express';
import { DecodedIdToken } from 'firebase-admin/auth';
import { adminAuth } from '../lib/firebase-admin.ts';

export interface AuthRequest extends Request {
  user?: DecodedIdToken;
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

export function isConfiguredAdminEmail(email?: string | null): boolean {
  if (!email) return false;
  const normalized = email.trim().toLowerCase();
  const configured = (process.env.ADMIN_EMAILS ?? '')
    .split(',')
    .map((e) => e.trim().toLowerCase())
    .filter(Boolean);
  return configured.includes(normalized);
}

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

    // Lazy dynamic import to avoid circular dependency during bootstrap
    const { db } = await import('../db/index.ts');
    const { users } = await import('../db/schema.ts');
    const { eq } = await import('drizzle-orm');

    const rows = await db
      .select({ role: users.role, email: users.email })
      .from(users)
      .where(eq(users.uid, decoded.uid))
      .limit(1);

    const dbRole = rows[0]?.role;
    const isAdmin =
      dbRole === 'admin' ||
      isConfiguredAdminEmail(decoded.email) ||
      isConfiguredAdminEmail(rows[0]?.email);

    if (!isAdmin) {
      return res.status(403).json({
        error: 'Administrator permissions are required to access monetization controls.',
      });
    }

    return next();
  } catch (error) {
    console.error('Admin verification failed:', error);
    return res.status(401).json({ error: 'Invalid or expired session.' });
  }
};
