import crypto from 'crypto';
import { desc, eq, inArray, sql } from 'drizzle-orm';
import { db } from './index.ts';
import {
  financialAuditLogs,
  payoutRequests,
  publications,
  readerWallets,
  roleAuditLogs,
  users,
  vaultCampaignReports,
  vaultCampaigns,
  vaultDisbursementRequests,
  walletRefundRequests,
} from './schema.ts';
import {
  AppError,
  formatDateLabel,
  getFollowCounts,
  mapUserRow,
} from './shared.ts';
import { createNotificationIfAllowed } from './socialRepository.ts';
import {
  isAdminRole,
  normalizeUserRole,
} from '../types/domain.ts';
import type {
  AdminOverviewData,
  AdminUserDirectoryItem,
  OnboardingIntent,
  RoleAuditLogItem,
  UserProfile,
  UserRole,
} from '../types/domain.ts';

const VALID_ASSIGNABLE_ROLES = new Set<UserRole>(['reader', 'writer', 'admin', 'super_admin']);

async function hydrateRoleAuditRows(
  rows: (typeof roleAuditLogs.$inferSelect)[],
): Promise<RoleAuditLogItem[]> {
  if (rows.length === 0) return [];
  const uids = Array.from(
    new Set(
      rows
        .flatMap((r) => [r.targetUid, r.actorUid])
        .filter((v): v is string => Boolean(v)),
    ),
  );
  const userRows =
    uids.length > 0
      ? await db
          .select({ uid: users.uid, displayName: users.displayName, handle: users.handle })
          .from(users)
          .where(inArray(users.uid, uids))
      : [];
  const userMap = new Map(userRows.map((u) => [u.uid, u]));

  return rows.map((r) => {
    const target = userMap.get(r.targetUid);
    const actor = r.actorUid ? userMap.get(r.actorUid) : undefined;
    return {
      id: r.id,
      targetUid: r.targetUid,
      targetName: target?.displayName ?? r.targetEmail,
      targetHandle: target?.handle ?? 'member',
      targetEmail: r.targetEmail,
      previousRole: normalizeUserRole(r.previousRole),
      newRole: normalizeUserRole(r.newRole),
      actorUid: r.actorUid,
      actorName: actor?.displayName ?? (r.actorRole === 'system' ? 'System Bootstrap' : r.actorEmail),
      actorEmail: r.actorEmail,
      actorRole: r.actorRole,
      reason: r.reason,
      createdAt: formatDateLabel(r.createdAt),
    };
  });
}

export async function getAdminOverviewStats(viewerRole: UserRole): Promise<AdminOverviewData> {
  const [
    userRows,
    campaignRows,
    reportRows,
    disbRows,
    walletRows,
    payoutRows,
    walletRefundRows,
    recentAuditRows,
  ] = await Promise.all([
    db.select({ role: users.role }).from(users),
    db.select({ status: vaultCampaigns.status }).from(vaultCampaigns),
    db.select({ status: vaultCampaignReports.status }).from(vaultCampaignReports),
    db.select({ status: vaultDisbursementRequests.status }).from(vaultDisbursementRequests),
    db
      .select({
        purchased: readerWallets.purchasedTokensBalance,
        promo: readerWallets.promoTokensBalance,
      })
      .from(readerWallets),
    db.select({ status: payoutRequests.status }).from(payoutRequests),
    db.select({ status: walletRefundRequests.status }).from(walletRefundRequests),
    db.select().from(roleAuditLogs).orderBy(desc(roleAuditLogs.createdAt)).limit(20),
  ]);

  const usersByRole = { reader: 0, writer: 0, admin: 0, super_admin: 0, total: userRows.length };
  for (const u of userRows) {
    const r = normalizeUserRole(u.role);
    usersByRole[r] += 1;
  }

  let totalTokensOutstanding = 0;
  for (const w of walletRows) {
    totalTokensOutstanding += (w.purchased ?? 0) + (w.promo ?? 0);
  }

  return {
    viewerRole,
    usersByRole,
    bookVault: {
      totalCampaigns: campaignRows.length,
      pendingReview: campaignRows.filter(
        (c) => c.status === 'submitted' || c.status === 'under_review',
      ).length,
      revisionRequested: campaignRows.filter((c) => c.status === 'revision_requested').length,
      published: campaignRows.filter((c) => c.status === 'published').length,
      rejected: campaignRows.filter((c) => c.status === 'rejected').length,
      openReports: reportRows.filter((r) => r.status === 'open' || r.status === 'reviewing').length,
      pendingDisbursements: disbRows.filter(
        (d) => d.status === 'requested' || d.status === 'under_review' || d.status === 'approved',
      ).length,
    },
    finance: {
      walletsCount: walletRows.length,
      totalTokensOutstanding,
      pendingPayouts: payoutRows.filter((p) =>
        ['requested', 'under_review', 'approved'].includes(p.status),
      ).length,
      pendingWalletRefunds: walletRefundRows.filter((r) =>
        ['requested', 'under_review', 'approved'].includes(r.status),
      ).length,
    },
    recentRoleChanges: await hydrateRoleAuditRows(recentAuditRows),
  };
}

export async function listAdminUsersDirectory(filters?: {
  q?: string;
  role?: string;
}): Promise<{
  users: AdminUserDirectoryItem[];
  roleAuditLogs: RoleAuditLogItem[];
}> {
  const [allUsers, pubCounts, campCounts, auditRows] = await Promise.all([
    db.select().from(users).orderBy(desc(users.createdAt)).limit(300),
    db
      .select({ authorUid: publications.authorUid, count: sql<number>`count(*)::int` })
      .from(publications)
      .groupBy(publications.authorUid),
    db
      .select({ writerUid: vaultCampaigns.writerUid, count: sql<number>`count(*)::int` })
      .from(vaultCampaigns)
      .groupBy(vaultCampaigns.writerUid),
    db.select().from(roleAuditLogs).orderBy(desc(roleAuditLogs.createdAt)).limit(50),
  ]);

  const pubMap = new Map(pubCounts.map((p) => [p.authorUid, p.count]));
  const campMap = new Map(campCounts.map((c) => [c.writerUid, c.count]));

  let mapped: AdminUserDirectoryItem[] = allUsers.map((u) => ({
    uid: u.uid,
    email: u.email,
    emailVerified: u.emailVerified,
    displayName: u.displayName,
    handle: u.handle,
    role: normalizeUserRole(u.role),
    onboardingCompleted: u.onboardingCompleted,
    onboardingIntent:
      u.onboardingIntent === 'reading' ||
      u.onboardingIntent === 'writing' ||
      u.onboardingIntent === 'both'
        ? (u.onboardingIntent as OnboardingIntent)
        : null,
    publicationsCount: pubMap.get(u.uid) ?? 0,
    campaignsCount: campMap.get(u.uid) ?? 0,
    createdAt: formatDateLabel(u.createdAt),
  }));

  if (filters?.role && filters.role !== 'all') {
    mapped = mapped.filter((u) => u.role === filters.role);
  }
  if (filters?.q?.trim()) {
    const q = filters.q.trim().toLowerCase();
    mapped = mapped.filter(
      (u) =>
        u.displayName.toLowerCase().includes(q) ||
        u.handle.toLowerCase().includes(q) ||
        u.email.toLowerCase().includes(q),
    );
  }

  return {
    users: mapped,
    roleAuditLogs: await hydrateRoleAuditRows(auditRows),
  };
}

export async function superAdminUpdateUserRole(params: {
  actorUid: string;
  actorEmail: string;
  targetUid: string;
  newRole: UserRole;
  reason: string;
}): Promise<{ user: AdminUserDirectoryItem; auditLog: RoleAuditLogItem }> {
  const { actorUid, actorEmail, targetUid, newRole } = params;
  const reason = params.reason.trim().slice(0, 500);

  if (!VALID_ASSIGNABLE_ROLES.has(newRole)) {
    throw new AppError(400, 'Invalid role. Allowed roles: reader, writer, admin, super_admin.');
  }
  if (reason.length < 4) {
    throw new AppError(400, 'Please provide a clear audit reason (at least 4 characters) for this role change.');
  }

  // Defense-in-depth: re-verify actor is a super_admin inside PostgreSQL
  const [actorRows, targetRows] = await Promise.all([
    db.select().from(users).where(eq(users.uid, actorUid)).limit(1),
    db.select().from(users).where(eq(users.uid, targetUid)).limit(1),
  ]);

  const actor = actorRows[0];
  const target = targetRows[0];
  if (!actor || normalizeUserRole(actor.role) !== 'super_admin') {
    throw new AppError(403, 'Only a verified Super Admin can assign or revoke roles.');
  }
  if (!target) {
    throw new AppError(404, 'Target user account not found.');
  }

  const previousRole = normalizeUserRole(target.role);
  if (previousRole === newRole) {
    throw new AppError(400, `This user already has the ${newRole.replace('_', ' ')} role.`);
  }

  // Prevent locking the platform out by removing the last remaining super_admin
  if (previousRole === 'super_admin' && newRole !== 'super_admin') {
    const superAdmins = await db
      .select({ uid: users.uid })
      .from(users)
      .where(eq(users.role, 'super_admin'));
    if (superAdmins.length <= 1) {
      throw new AppError(
        400,
        'Cannot remove the last remaining Super Admin. Assign another Super Admin first to avoid locking out platform governance.',
      );
    }
  }

  const auditId = `ral-${crypto.randomUUID()}`;
  const now = new Date();

  await db.transaction(async (tx) => {
    await tx
      .update(users)
      .set({ role: newRole, updatedAt: now })
      .where(eq(users.uid, targetUid));

    await tx.insert(roleAuditLogs).values({
      id: auditId,
      targetUid,
      targetEmail: target.email,
      previousRole,
      newRole,
      actorUid,
      actorEmail: actorEmail || actor.email,
      actorRole: 'super_admin',
      reason,
      createdAt: now,
    });

    await tx.insert(financialAuditLogs).values({
      id: `faud-${crypto.randomUUID()}`,
      actorUid,
      actorRole: 'super_admin',
      action: 'user_role_changed',
      entityType: 'user_role',
      entityId: targetUid,
      environment: 'production',
      details: {
        targetEmail: target.email,
        previousRole,
        newRole,
        reason,
      },
      createdAt: now,
    });
  });

  // Notify target user when administrative privileges change
  if (isAdminRole(newRole) || isAdminRole(previousRole)) {
    const msg = isAdminRole(newRole)
      ? `Your account role was updated to ${newRole === 'super_admin' ? 'Super Admin' : 'Admin'} by a platform Super Admin.`
      : `Your administrative role was changed to ${newRole === 'writer' ? 'Writer' : 'Reader'} by a platform Super Admin.`;
    await createNotificationIfAllowed({
      recipientUid: targetUid,
      actorUid,
      type: 'publication',
      dedupeKey: `role-change:${auditId}`,
      message: msg,
      allowSelf: false,
    }).catch(() => {});
  }

  const [pubCountRow, campCountRow] = await Promise.all([
    db
      .select({ count: sql<number>`count(*)::int` })
      .from(publications)
      .where(eq(publications.authorUid, targetUid)),
    db
      .select({ count: sql<number>`count(*)::int` })
      .from(vaultCampaigns)
      .where(eq(vaultCampaigns.writerUid, targetUid)),
  ]);

  return {
    user: {
      uid: target.uid,
      email: target.email,
      emailVerified: target.emailVerified,
      displayName: target.displayName,
      handle: target.handle,
      role: newRole,
      onboardingCompleted: target.onboardingCompleted,
      onboardingIntent:
        target.onboardingIntent === 'reading' ||
        target.onboardingIntent === 'writing' ||
        target.onboardingIntent === 'both'
          ? (target.onboardingIntent as OnboardingIntent)
          : null,
      publicationsCount: pubCountRow[0]?.count ?? 0,
      campaignsCount: campCountRow[0]?.count ?? 0,
      createdAt: formatDateLabel(target.createdAt),
    },
    auditLog: {
      id: auditId,
      targetUid,
      targetName: target.displayName,
      targetHandle: target.handle,
      targetEmail: target.email,
      previousRole,
      newRole,
      actorUid,
      actorName: actor.displayName,
      actorEmail: actorEmail || actor.email,
      actorRole: 'super_admin',
      reason,
      createdAt: formatDateLabel(now),
    },
  };
}

/**
 * Safe self-service upgrade ONLY from 'reader' -> 'writer'.
 * Never grants 'admin' or 'super_admin' and never overwrites an existing admin/super_admin role.
 */
export async function activateWriterRoleForReader(uid: string): Promise<UserProfile> {
  const rows = await db.select().from(users).where(eq(users.uid, uid)).limit(1);
  const existing = rows[0];
  if (!existing) {
    throw new AppError(404, 'Account not found.');
  }
  const currentRole = normalizeUserRole(existing.role);

  if (currentRole === 'reader') {
    const updated = await db
      .update(users)
      .set({
        role: 'writer',
        lastWorkspace: 'writer',
        updatedAt: new Date(),
      })
      .where(eq(users.uid, uid))
      .returning();
    const { followers, following } = await getFollowCounts([uid]);
    return mapUserRow(updated[0], uid, followers.get(uid) ?? 0, following.get(uid) ?? 0);
  }

  // Already writer, admin, or super_admin — preserve existing role strictly
  const { followers, following } = await getFollowCounts([uid]);
  return mapUserRow(existing, uid, followers.get(uid) ?? 0, following.get(uid) ?? 0);
}
