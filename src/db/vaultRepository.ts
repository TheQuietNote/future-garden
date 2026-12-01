import crypto from 'crypto';
import { and, asc, desc, eq, inArray, or, sql } from 'drizzle-orm';
import { db } from './index.ts';
import {
  countryPaymentConfigs,
  financialAuditLogs,
  follows,
  users,
  vaultCampaignBudgetItems,
  vaultCampaignReports,
  vaultCampaignRewards,
  vaultCampaignSaves,
  vaultCampaignStatusHistory,
  vaultCampaignTimelines,
  vaultCampaignUpdates,
  vaultCampaignViews,
  vaultCampaigns,
  vaultCategories,
  vaultContributionTransactions,
  vaultContributions,
  vaultDisbursementRequests,
  vaultFundingConfigs,
  vaultRefundsReversals,
  writerPayoutProfiles,
} from './schema.ts';
import {
  AppError,
  formatDateLabel,
  formatRelativeTime,
  getFollowCounts,
  mapUserRow,
  sanitizeSafeUrl,
  VALID_THEMES,
} from './shared.ts';
import { createNotificationIfAllowed } from './socialRepository.ts';
import {
  ensureMonetizationDefaults,
  getMarketByCurrencyOrCountry,
  getProviderStatusRecord,
  listMarkets,
  writeFinancialAuditLog,
} from './monetizationRepository.ts';
import { getPaymentProvider } from '../server/payments/paystackProvider.ts';
import { calculateFinancialBreakdown } from '../server/payments/provider.ts';
import type { ParsedWebhookEvent } from '../server/payments/provider.ts';
import { formatMoneyMinor, isAdminRole } from '../types/domain.ts';
import type {
  CoverTheme,
  ExternalLink,
  PaymentEnvironment,
  PaymentTransactionStatus,
  RefundStatus,
  UserProfile,
  VaultAdminCurrencyReport,
  VaultBudgetItem,
  VaultCampaignDetail,
  VaultCampaignFinancials,
  VaultCampaignStatus,
  VaultCampaignSummary,
  VaultCampaignUpdateItem,
  VaultCategoryItem,
  VaultDisbursementItem,
  VaultDisbursementStatus,
  VaultFundingConfigItem,
  VaultFundingModel,
  VaultPublicSupporterItem,
  VaultReaderContributionItem,
  VaultRefundItem,
  VaultReportItem,
  VaultReportStatus,
  VaultRewardOption,
  VaultRewardType,
  VaultTimelineItem,
  VaultUpdateType,
  VaultWriterCampaignAnalytics,
} from '../types/domain.ts';

let vaultDefaultsEnsured = false;

const DEFAULT_VAULT_CATEGORIES: {
  id: string;
  slug: string;
  name: string;
  description: string;
  sortOrder: number;
}[] = [
  {
    id: 'vcat-book-publishing',
    slug: 'book-publishing',
    name: 'Book Publishing',
    description: 'End-to-end independent publishing of fiction or nonfiction books.',
    sortOrder: 1,
  },
  {
    id: 'vcat-editing-proofreading',
    slug: 'editing-proofreading',
    name: 'Editing & Proofreading',
    description: 'Developmental editing, line editing, copyediting, and proofreading.',
    sortOrder: 2,
  },
  {
    id: 'vcat-cover-layout',
    slug: 'cover-design-layout',
    name: 'Cover Design & Layout',
    description: 'Book cover art, interior typesetting, and digital/print formatting.',
    sortOrder: 3,
  },
  {
    id: 'vcat-printing',
    slug: 'physical-printing',
    name: 'Physical Printing',
    description: 'Short-run or offset printing of paperback and hardcover editions.',
    sortOrder: 4,
  },
  {
    id: 'vcat-research-writing',
    slug: 'research-writing',
    name: 'Research & Writing',
    description: 'Archival research, fieldwork, interviews, and dedicated writing time.',
    sortOrder: 5,
  },
  {
    id: 'vcat-poetry-collection',
    slug: 'poetry-collection',
    name: 'Poetry Collection',
    description: 'Chapbooks, full-length poetry collections, and bilingual verse editions.',
    sortOrder: 6,
  },
  {
    id: 'vcat-serialized-story',
    slug: 'serialized-story',
    name: 'Serialized Story',
    description: 'Completing an ongoing serialized novel, novella, or multi-part essay series.',
    sortOrder: 7,
  },
  {
    id: 'vcat-literary-project',
    slug: 'literary-project',
    name: 'Literary & Publishing Project',
    description: 'Translation, anthologies, literary zines, and other publishing costs.',
    sortOrder: 8,
  },
];

const DEFAULT_SUGGESTED_AMOUNTS_BY_CURRENCY: Record<string, number[]> = {
  NGN: [250000, 500000, 1000000, 2500000], // ₦2,500, ₦5,000, ₦10,000, ₦25,000
  GHS: [2500, 5000, 10000, 25000], // GH₵25, GH₵50, GH₵100, GH₵250
  KES: [30000, 75000, 150000, 300000], // KES 300, 750, 1,500, 3,000
  RWF: [3000, 7500, 15000, 30000],
};

const VALID_TRAFFIC_SOURCES = new Set([
  'vault_discovery',
  'discover_feed',
  'explore',
  'search',
  'profile',
  'library',
  'direct_share',
  'notification',
  'direct',
]);

const VALID_FUNDING_MODELS = new Set<VaultFundingModel>([
  'flexible_review',
  'all_or_nothing',
  'milestone_review',
]);

const VALID_REWARD_TYPES = new Set<VaultRewardType>([
  'public_acknowledgement',
  'thank_you_message',
  'book_acknowledgement',
  'early_access',
  'other_non_financial',
]);

const VALID_UPDATE_TYPES = new Set<VaultUpdateType>([
  'progress',
  'milestone',
  'timeline_change',
  'delay',
  'completed_stage',
  'publishing_announcement',
]);

const VALID_CAMPAIGN_STATUSES = new Set<VaultCampaignStatus>([
  'draft',
  'submitted',
  'under_review',
  'approved',
  'published',
  'revision_requested',
  'paused',
  'completed',
  'cancelled',
  'rejected',
]);

function slugifyTitle(title: string): string {
  const base = title
    .toLowerCase()
    .replace(/[^a-z0-9\s-]/g, '')
    .trim()
    .replace(/\s+/g, '-')
    .replace(/-+/g, '-')
    .slice(0, 60);
  return base || 'book-vault-campaign';
}

function defaultSuggestedAmounts(currency: string): number[] {
  return DEFAULT_SUGGESTED_AMOUNTS_BY_CURRENCY[currency.toUpperCase()] ?? [250000, 500000, 1000000];
}

export async function ensureVaultDefaults(): Promise<void> {
  await ensureMonetizationDefaults();
  if (vaultDefaultsEnsured) return;

  for (const cat of DEFAULT_VAULT_CATEGORIES) {
    await db
      .insert(vaultCategories)
      .values({
        id: cat.id,
        slug: cat.slug,
        name: cat.name,
        description: cat.description,
        sortOrder: cat.sortOrder,
        isActive: true,
      })
      .onConflictDoNothing({ target: vaultCategories.id });
  }

  await db
    .insert(vaultFundingConfigs)
    .values({
      id: 'vault-cfg-default',
      name: 'Book Vault Standard Publishing Funding Rules',
      fundingModel: 'flexible_review',
      minFundingPercent: 0,
      platformCommissionBps: 500, // 5.00% platform commission
      minCampaignDays: 7,
      maxCampaignDays: 90,
      refundPolicySummary:
        'Supporters may request a refund for administrative review. If a campaign is cancelled or fails to meet its funding model criteria, administrators review and process reversals via Paystack or manual reconciliation.',
      disbursementPolicySummary:
        'Funds are reviewed and disbursed manually by platform administrators after campaign verification. Future Garden is not a bank, custodian, or escrow service, and automated Paystack transfers remain disabled pending business account and legal compliance review.',
      automatedDisbursementsEnabled: false,
      requireAdminApproval: true,
      isActive: true,
    })
    .onConflictDoNothing({ target: vaultFundingConfigs.id });

  vaultDefaultsEnsured = true;
}

export async function listVaultCategories(onlyActive = true): Promise<VaultCategoryItem[]> {
  await ensureVaultDefaults();
  const rows = await db
    .select()
    .from(vaultCategories)
    .where(onlyActive ? eq(vaultCategories.isActive, true) : undefined)
    .orderBy(asc(vaultCategories.sortOrder), asc(vaultCategories.name));

  return rows.map((r) => ({
    id: r.id,
    slug: r.slug,
    name: r.name,
    description: r.description,
    sortOrder: r.sortOrder,
    isActive: r.isActive,
  }));
}

export async function getActiveVaultFundingConfig(): Promise<VaultFundingConfigItem> {
  await ensureVaultDefaults();
  const rows = await db
    .select()
    .from(vaultFundingConfigs)
    .where(eq(vaultFundingConfigs.isActive, true))
    .orderBy(desc(vaultFundingConfigs.updatedAt))
    .limit(1);

  const r = rows[0];
  if (!r) {
    throw new AppError(500, 'Book Vault funding configuration not initialized.');
  }

  return {
    id: r.id,
    name: r.name,
    fundingModel: (VALID_FUNDING_MODELS.has(r.fundingModel as VaultFundingModel)
      ? r.fundingModel
      : 'flexible_review') as VaultFundingModel,
    minFundingPercent: r.minFundingPercent,
    platformCommissionBps: r.platformCommissionBps,
    minCampaignDays: r.minCampaignDays,
    maxCampaignDays: r.maxCampaignDays,
    refundPolicySummary: r.refundPolicySummary,
    disbursementPolicySummary: r.disbursementPolicySummary,
    automatedDisbursementsEnabled: r.automatedDisbursementsEnabled,
    requireAdminApproval: r.requireAdminApproval,
    isActive: r.isActive,
    updatedAt: formatDateLabel(r.updatedAt),
  };
}

export async function getPublicVaultConfig() {
  await ensureVaultDefaults();
  const [categories, fundingConfig, markets, provider] = await Promise.all([
    listVaultCategories(true),
    getActiveVaultFundingConfig(),
    listMarkets(false),
    getProviderStatusRecord('paystack'),
  ]);
  return {
    categories,
    fundingConfig,
    markets,
    provider,
  };
}

// ============================================================================
// REAL FINANCIAL AGGREGATION (ZERO FABRICATED PROGRESS OR SUPPORTERS)
// ============================================================================

async function computeCampaignFinancialsBatch(
  campaigns: { id: string; fundingTargetMinor: number }[],
): Promise<Map<string, VaultCampaignFinancials>> {
  const result = new Map<string, VaultCampaignFinancials>();
  if (campaigns.length === 0) return result;

  const ids = campaigns.map((c) => c.id);
  const targetMap = new Map(campaigns.map((c) => [c.id, c.fundingTargetMinor]));

  const [contribRows, pendingTxRows, disbRows] = await Promise.all([
    db
      .select({
        campaignId: vaultContributions.campaignId,
        contributorUid: vaultContributions.contributorUid,
        id: vaultContributions.id,
        amountMinor: vaultContributions.amountMinor,
        processingFeeMinor: vaultContributions.processingFeeMinor,
        platformCommissionMinor: vaultContributions.platformCommissionMinor,
        netAmountMinor: vaultContributions.netAmountMinor,
        status: vaultContributions.status,
      })
      .from(vaultContributions)
      .where(inArray(vaultContributions.campaignId, ids)),
    db
      .select({
        campaignId: vaultContributionTransactions.campaignId,
        grossAmountMinor: vaultContributionTransactions.grossAmountMinor,
      })
      .from(vaultContributionTransactions)
      .where(
        and(
          inArray(vaultContributionTransactions.campaignId, ids),
          inArray(vaultContributionTransactions.status, ['initiated', 'pending']),
        ),
      ),
    db
      .select({
        campaignId: vaultDisbursementRequests.campaignId,
        amountMinor: vaultDisbursementRequests.amountMinor,
        status: vaultDisbursementRequests.status,
      })
      .from(vaultDisbursementRequests)
      .where(inArray(vaultDisbursementRequests.campaignId, ids)),
  ]);

  const supporterSets = new Map<string, Set<string>>();
  const reservedDisb = new Map<string, number>();

  for (const id of ids) {
    supporterSets.set(id, new Set());
    reservedDisb.set(id, 0);
    result.set(id, {
      contributionsCount: 0,
      supportersCount: 0,
      grossRaisedMinor: 0,
      processingFeesMinor: 0,
      platformCommissionMinor: 0,
      refundedMinor: 0,
      netCampaignFundsMinor: 0,
      pendingFundsMinor: 0,
      disbursedMinor: 0,
      remainingDisbursableMinor: 0,
      percentFunded: 0,
    });
  }

  for (const c of contribRows) {
    const fin = result.get(c.campaignId);
    if (!fin) continue;
    if (c.status === 'completed') {
      fin.contributionsCount += 1;
      fin.grossRaisedMinor += c.amountMinor;
      fin.processingFeesMinor += c.processingFeeMinor;
      fin.platformCommissionMinor += c.platformCommissionMinor;
      fin.netCampaignFundsMinor += c.netAmountMinor;
      supporterSets.get(c.campaignId)!.add(c.contributorUid || c.id);
    } else if (c.status === 'refunded' || c.status === 'disputed') {
      fin.refundedMinor += c.amountMinor;
    }
  }

  for (const p of pendingTxRows) {
    const fin = result.get(p.campaignId);
    if (fin) {
      fin.pendingFundsMinor += p.grossAmountMinor;
    }
  }

  for (const d of disbRows) {
    const fin = result.get(d.campaignId);
    if (!fin) continue;
    if (d.status === 'disbursed') {
      fin.disbursedMinor += d.amountMinor;
    }
    if (
      d.status === 'requested' ||
      d.status === 'under_review' ||
      d.status === 'approved' ||
      d.status === 'disbursed'
    ) {
      reservedDisb.set(d.campaignId, (reservedDisb.get(d.campaignId) ?? 0) + d.amountMinor);
    }
  }

  for (const id of ids) {
    const fin = result.get(id)!;
    const target = targetMap.get(id) ?? 0;
    fin.supportersCount = supporterSets.get(id)?.size ?? 0;
    fin.remainingDisbursableMinor = Math.max(
      0,
      fin.netCampaignFundsMinor - (reservedDisb.get(id) ?? 0),
    );
    fin.percentFunded =
      target > 0 ? Math.min(999, Math.round((fin.grossRaisedMinor / target) * 100)) : 0;
  }

  return result;
}

async function hydrateCampaignSummaries(
  rows: (typeof vaultCampaigns.$inferSelect)[],
  viewerUid?: string,
): Promise<VaultCampaignSummary[]> {
  if (rows.length === 0) return [];

  const campaignIds = rows.map((r) => r.id);
  const writerUids = Array.from(new Set(rows.map((r) => r.writerUid)));
  const categoryIds = Array.from(
    new Set(rows.map((r) => r.categoryId).filter((id): id is string => Boolean(id))),
  );

  const [writerRows, followCounts, catRows, financialsMap, updatesAgg, viewerSaves] =
    await Promise.all([
      db.select().from(users).where(inArray(users.uid, writerUids)),
      getFollowCounts(writerUids),
      categoryIds.length > 0
        ? db.select().from(vaultCategories).where(inArray(vaultCategories.id, categoryIds))
        : Promise.resolve([]),
      computeCampaignFinancialsBatch(
        rows.map((r) => ({ id: r.id, fundingTargetMinor: r.fundingTargetMinor })),
      ),
      db
        .select({
          campaignId: vaultCampaignUpdates.campaignId,
          count: sql<number>`count(*)::int`,
          latestAt: sql<Date | null>`max(${vaultCampaignUpdates.createdAt})`,
        })
        .from(vaultCampaignUpdates)
        .where(inArray(vaultCampaignUpdates.campaignId, campaignIds))
        .groupBy(vaultCampaignUpdates.campaignId),
      viewerUid
        ? db
            .select({ campaignId: vaultCampaignSaves.campaignId })
            .from(vaultCampaignSaves)
            .where(
              and(
                eq(vaultCampaignSaves.userUid, viewerUid),
                inArray(vaultCampaignSaves.campaignId, campaignIds),
              ),
            )
        : Promise.resolve([]),
    ]);

  const writerMap = new Map<string, UserProfile>(
    writerRows.map((u) => [
      u.uid,
      mapUserRow(
        u,
        viewerUid,
        followCounts.followers.get(u.uid) ?? 0,
        followCounts.following.get(u.uid) ?? 0,
      ),
    ]),
  );
  const catMap = new Map(catRows.map((c) => [c.id, c.name]));
  const updatesMap = new Map(
    updatesAgg.map((u) => [
      u.campaignId,
      { count: u.count, latestAt: u.latestAt ? new Date(u.latestAt) : null },
    ]),
  );
  const savedSet = new Set(viewerSaves.map((s) => s.campaignId));
  const nowMs = Date.now();

  return rows.map((r) => {
    const fin = financialsMap.get(r.id) ?? {
      contributionsCount: 0,
      supportersCount: 0,
      grossRaisedMinor: 0,
      processingFeesMinor: 0,
      platformCommissionMinor: 0,
      refundedMinor: 0,
      netCampaignFundsMinor: 0,
      pendingFundsMinor: 0,
      disbursedMinor: 0,
      remainingDisbursableMinor: 0,
      percentFunded: 0,
    };
    const deadlineMs = r.deadlineAt.getTime();
    const isPastDeadline = deadlineMs <= nowMs;
    const isAcceptingContributions = r.status === 'published' && !isPastDeadline;
    const daysRemaining = isPastDeadline
      ? 0
      : Math.max(1, Math.ceil((deadlineMs - nowMs) / 86400000));
    const upd = updatesMap.get(r.id);

    return {
      id: r.id,
      slug: r.slug,
      writerUid: r.writerUid,
      writer: writerMap.get(r.writerUid),
      title: r.title,
      coverImage: r.coverImage,
      coverTheme: (VALID_THEMES.has(r.coverTheme as CoverTheme)
        ? r.coverTheme
        : 'teal') as CoverTheme,
      shortSummary: r.shortSummary,
      categoryId: r.categoryId,
      categoryName: (r.categoryId && catMap.get(r.categoryId)) || 'Publishing Project',
      genre: r.genre,
      countryCode: r.countryCode,
      currency: r.currency,
      minorUnits: r.minorUnits,
      fundingTargetMinor: r.fundingTargetMinor,
      budgetTotalMinor: r.budgetTotalMinor,
      deadlineAt: r.deadlineAt.toISOString(),
      deadlineLabel: formatDateLabel(r.deadlineAt),
      daysRemaining,
      isAcceptingContributions,
      status: (VALID_CAMPAIGN_STATUSES.has(r.status as VaultCampaignStatus)
        ? r.status
        : 'draft') as VaultCampaignStatus,
      reviewFeedback: r.reviewFeedback,
      fundingModel: (VALID_FUNDING_MODELS.has(r.fundingModel as VaultFundingModel)
        ? r.fundingModel
        : 'flexible_review') as VaultFundingModel,
      supporterAckMode:
        r.supporterAckMode === 'anonymous_only' ? 'anonymous_only' : 'public_allowed',
      suggestedAmountsMinor:
        Array.isArray(r.suggestedAmountsMinor) && r.suggestedAmountsMinor.length > 0
          ? r.suggestedAmountsMinor
          : defaultSuggestedAmounts(r.currency),
      isFeatured: r.isFeatured,
      isFlaggedSuspicious: r.isFlaggedSuspicious,
      suspiciousReason: r.suspiciousReason,
      viewsCount: r.viewsCount,
      updatesCount: upd?.count ?? 0,
      latestUpdateAt: upd?.latestAt ? formatRelativeTime(upd.latestAt) : null,
      isSaved: savedSet.has(r.id),
      financials: fin,
      publishedAt: r.publishedAt ? formatDateLabel(r.publishedAt) : null,
      createdAt: formatDateLabel(r.createdAt),
      updatedAt: formatRelativeTime(r.updatedAt),
    };
  });
}

async function notifyAdminsForVault(params: {
  actorUid: string;
  campaignId: string;
  message: string;
  dedupeKey: string;
}): Promise<void> {
  const adminRows = await db
    .select({ uid: users.uid })
    .from(users)
    .where(inArray(users.role, ['admin', 'super_admin']));
  for (const admin of adminRows) {
    await createNotificationIfAllowed({
      recipientUid: admin.uid,
      actorUid: params.actorUid,
      type: 'book_vault',
      vaultCampaignId: params.campaignId,
      dedupeKey: `${params.dedupeKey}:${admin.uid}`,
      message: params.message,
      allowSelf: false,
    });
  }
}

// ============================================================================
// PUBLIC DISCOVERY, SEARCH & CAMPAIGN DETAIL
// ============================================================================

export async function listVaultCampaigns(params: {
  tab?:
    | 'all'
    | 'featured'
    | 'trending'
    | 'recent'
    | 'nearing_goal'
    | 'recently_updated'
    | 'recommended'
    | 'completed';
  category?: string;
  genre?: string;
  currency?: string;
  q?: string;
  writerUid?: string;
  viewerUid?: string;
  limit?: number;
}): Promise<VaultCampaignSummary[]> {
  await ensureVaultDefaults();
  const tab = params.tab ?? 'all';
  const limit = Math.max(1, Math.min(60, Math.floor(params.limit ?? 30)));

  const statusFilter =
    tab === 'completed'
      ? eq(vaultCampaigns.status, 'completed')
      : params.writerUid
        ? inArray(vaultCampaigns.status, ['published', 'completed'])
        : inArray(vaultCampaigns.status, ['published', 'completed']);

  const conditions = [statusFilter];
  if (params.writerUid) {
    conditions.push(eq(vaultCampaigns.writerUid, params.writerUid));
  }
  if (params.genre && params.genre !== 'all') {
    conditions.push(eq(vaultCampaigns.genre, params.genre));
  }
  if (params.currency && params.currency !== 'all') {
    conditions.push(eq(vaultCampaigns.currency, params.currency.toUpperCase()));
  }
  if (params.category && params.category !== 'all') {
    const catRow = await db
      .select({ id: vaultCategories.id })
      .from(vaultCategories)
      .where(
        or(eq(vaultCategories.slug, params.category), eq(vaultCategories.id, params.category)),
      )
      .limit(1);
    if (catRow[0]) {
      conditions.push(eq(vaultCampaigns.categoryId, catRow[0].id));
    } else {
      return [];
    }
  }

  const rawRows = await db
    .select()
    .from(vaultCampaigns)
    .where(and(...conditions))
    .orderBy(desc(vaultCampaigns.publishedAt), desc(vaultCampaigns.createdAt))
    .limit(120);

  let hydrated = await hydrateCampaignSummaries(rawRows, params.viewerUid);

  // Text search across title, summary, description, genre, category, writer name/handle
  const q = params.q?.trim().toLowerCase();
  if (q) {
    const rawDescMap = new Map(rawRows.map((r) => [r.id, r.description.toLowerCase()]));
    hydrated = hydrated.filter((c) => {
      const hay = [
        c.title,
        c.shortSummary,
        rawDescMap.get(c.id) ?? '',
        c.genre,
        c.categoryName,
        c.writer?.displayName ?? '',
        c.writer?.handle ?? '',
      ]
        .join(' ')
        .toLowerCase();
      return hay.includes(q);
    });
  }

  if (tab === 'featured') {
    const featured = hydrated.filter((c) => c.isFeatured && c.status === 'published');
    return featured.slice(0, limit);
  }

  if (tab === 'nearing_goal') {
    return hydrated
      .filter((c) => c.isAcceptingContributions && c.financials.percentFunded < 100)
      .sort((a, b) => {
        if (b.financials.percentFunded !== a.financials.percentFunded) {
          return b.financials.percentFunded - a.financials.percentFunded;
        }
        return (a.daysRemaining ?? 999) - (b.daysRemaining ?? 999);
      })
      .slice(0, limit);
  }

  if (tab === 'recently_updated') {
    const latestUpdateRows = await db
      .select({
        campaignId: vaultCampaignUpdates.campaignId,
        latestAt: sql<Date>`max(${vaultCampaignUpdates.createdAt})`,
      })
      .from(vaultCampaignUpdates)
      .groupBy(vaultCampaignUpdates.campaignId);
    const updateTs = new Map(
      latestUpdateRows.map((u) => [u.campaignId, new Date(u.latestAt).getTime()]),
    );
    return hydrated
      .filter((c) => updateTs.has(c.id))
      .sort((a, b) => (updateTs.get(b.id) ?? 0) - (updateTs.get(a.id) ?? 0))
      .slice(0, limit);
  }

  if (tab === 'trending') {
    return hydrated
      .filter((c) => c.status === 'published')
      .sort((a, b) => {
        const scoreA =
          a.financials.contributionsCount * 25 +
          a.financials.supportersCount * 15 +
          a.viewsCount * 2 +
          (a.isFeatured ? 10 : 0);
        const scoreB =
          b.financials.contributionsCount * 25 +
          b.financials.supportersCount * 15 +
          b.viewsCount * 2 +
          (b.isFeatured ? 10 : 0);
        return scoreB - scoreA;
      })
      .slice(0, limit);
  }

  if (tab === 'recommended' && params.viewerUid) {
    const [viewerRow, followRows] = await Promise.all([
      db
        .select({ readingInterests: users.readingInterests })
        .from(users)
        .where(eq(users.uid, params.viewerUid))
        .limit(1),
      db
        .select({ followingUid: follows.followingUid })
        .from(follows)
        .where(eq(follows.followerUid, params.viewerUid)),
    ]);
    const interests = new Set(
      (viewerRow[0]?.readingInterests ?? []).map((i) => i.toLowerCase()),
    );
    const followedSet = new Set(followRows.map((f) => f.followingUid));

    return hydrated
      .filter((c) => c.status === 'published')
      .sort((a, b) => {
        const score = (c: VaultCampaignSummary) =>
          (followedSet.has(c.writerUid) ? 50 : 0) +
          (interests.has(c.genre.toLowerCase()) ? 30 : 0) +
          (c.isFeatured ? 10 : 0) +
          c.financials.supportersCount * 3;
        return score(b) - score(a);
      })
      .slice(0, limit);
  }

  // 'all' or 'recent': prioritize published active campaigns first, then newest
  return hydrated
    .sort((a, b) => {
      if (tab === 'all' && a.isFeatured !== b.isFeatured) {
        return a.isFeatured ? -1 : 1;
      }
      if (a.isAcceptingContributions !== b.isAcceptingContributions) {
        return a.isAcceptingContributions ? -1 : 1;
      }
      return 0;
    })
    .slice(0, limit);
}

export async function getVaultCampaignDetail(params: {
  slugOrId: string;
  viewerUid?: string;
  viewerRole?: string;
  recordView?: boolean;
  trafficSource?: string;
}): Promise<VaultCampaignDetail> {
  await ensureVaultDefaults();
  const key = params.slugOrId.trim();
  const rows = await db
    .select()
    .from(vaultCampaigns)
    .where(or(eq(vaultCampaigns.slug, key), eq(vaultCampaigns.id, key)))
    .limit(1);

  const row = rows[0];
  if (!row) throw new AppError(404, 'Book Vault campaign not found.');

  const isOwner = Boolean(params.viewerUid && params.viewerUid === row.writerUid);
  const isAdmin = isAdminRole(params.viewerRole);
  const publiclyVisible =
    row.status === 'published' || row.status === 'completed' || row.status === 'paused';

  if (!publiclyVisible && !isOwner && !isAdmin) {
    throw new AppError(404, 'This Book Vault campaign is not publicly available.');
  }

  // Record real view analytics for non-owner public views
  if (params.recordView && publiclyVisible && !isOwner) {
    const cleanSource =
      params.trafficSource && VALID_TRAFFIC_SOURCES.has(params.trafficSource)
        ? params.trafficSource
        : 'direct';
    await Promise.all([
      db.insert(vaultCampaignViews).values({
        id: `vview-${crypto.randomUUID()}`,
        campaignId: row.id,
        viewerUid: params.viewerUid ?? null,
        trafficSource: cleanSource,
      }),
      db
        .update(vaultCampaigns)
        .set({ viewsCount: sql`${vaultCampaigns.viewsCount} + 1` })
        .where(eq(vaultCampaigns.id, row.id)),
    ]);
    row.viewsCount += 1;
  }

  const [summary] = await hydrateCampaignSummaries([row], params.viewerUid);

  const [budgetRows, timelineRows, rewardRows, updateRows, contribRows, historyRows] =
    await Promise.all([
      db
        .select()
        .from(vaultCampaignBudgetItems)
        .where(eq(vaultCampaignBudgetItems.campaignId, row.id))
        .orderBy(asc(vaultCampaignBudgetItems.sortOrder)),
      db
        .select()
        .from(vaultCampaignTimelines)
        .where(eq(vaultCampaignTimelines.campaignId, row.id))
        .orderBy(asc(vaultCampaignTimelines.sortOrder)),
      db
        .select()
        .from(vaultCampaignRewards)
        .where(eq(vaultCampaignRewards.campaignId, row.id))
        .orderBy(asc(vaultCampaignRewards.sortOrder)),
      db
        .select()
        .from(vaultCampaignUpdates)
        .where(eq(vaultCampaignUpdates.campaignId, row.id))
        .orderBy(desc(vaultCampaignUpdates.createdAt)),
      db
        .select()
        .from(vaultContributions)
        .where(
          and(
            eq(vaultContributions.campaignId, row.id),
            eq(vaultContributions.status, 'completed'),
          ),
        )
        .orderBy(desc(vaultContributions.contributedAt))
        .limit(30),
      isOwner || isAdmin
        ? db
            .select()
            .from(vaultCampaignStatusHistory)
            .where(eq(vaultCampaignStatusHistory.campaignId, row.id))
            .orderBy(desc(vaultCampaignStatusHistory.createdAt))
            .limit(20)
        : Promise.resolve([]),
    ]);

  const rewardTitleMap = new Map(rewardRows.map((r) => [r.id, r.title]));
  const forceAnonymous = row.supporterAckMode === 'anonymous_only';

  const recentSupporters: VaultPublicSupporterItem[] = contribRows.map((c) => {
    const anon = forceAnonymous || c.isAnonymous;
    return {
      id: c.id,
      displayName: anon ? 'Anonymous Supporter' : c.publicDisplayName || 'Community Supporter',
      isAnonymous: anon,
      amountMinor: c.amountMinor,
      currency: c.currency,
      minorUnits: c.minorUnits,
      supporterMessage: c.supporterMessage,
      rewardTitle: c.rewardId ? rewardTitleMap.get(c.rewardId) ?? null : null,
      contributedAt: formatRelativeTime(c.contributedAt),
    };
  });

  const viewerHasContributed = Boolean(
    params.viewerUid && contribRows.some((c) => c.contributorUid === params.viewerUid),
  );

  // Hydrate actor identity for review/status history (visible to campaign owner and admins)
  const historyActorUids = Array.from(
    new Set(historyRows.map((h) => h.actorUid).filter((u): u is string => Boolean(u))),
  );
  const [historyActorRows, writerEmailRows] = await Promise.all([
    historyActorUids.length > 0 && (isOwner || isAdmin)
      ? db
          .select({
            uid: users.uid,
            displayName: users.displayName,
            handle: users.handle,
            email: users.email,
          })
          .from(users)
          .where(inArray(users.uid, historyActorUids))
      : Promise.resolve([]),
    isAdmin || isOwner
      ? db
          .select({ email: users.email })
          .from(users)
          .where(eq(users.uid, row.writerUid))
          .limit(1)
      : Promise.resolve([]),
  ]);
  const historyActorMap = new Map(historyActorRows.map((a) => [a.uid, a]));

  const editableStatuses = new Set([
    'draft',
    'revision_requested',
    'rejected',
    'submitted',
    'published',
    'paused',
  ]);

  return {
    ...summary,
    writerEmail: isAdmin || isOwner ? writerEmailRows[0]?.email ?? null : undefined,
    description: row.description,
    whyNeeded: row.whyNeeded,
    expectedOutcome: row.expectedOutcome,
    sampleExcerpt: row.sampleExcerpt,
    supportingLinks: (row.supportingLinks ?? []) as ExternalLink[],
    budgetItems: budgetRows.map(
      (b): VaultBudgetItem => ({
        id: b.id,
        label: b.label,
        description: b.description,
        amountMinor: b.amountMinor,
        sortOrder: b.sortOrder,
      }),
    ),
    timelines: timelineRows.map(
      (t): VaultTimelineItem => ({
        id: t.id,
        stageTitle: t.stageTitle,
        description: t.description,
        targetDateLabel: t.targetDateLabel,
        status:
          t.status === 'completed' || t.status === 'in_progress' ? t.status : 'planned',
        sortOrder: t.sortOrder,
      }),
    ),
    rewards: rewardRows.map(
      (rw): VaultRewardOption => ({
        id: rw.id,
        title: rw.title,
        description: rw.description,
        rewardType: (VALID_REWARD_TYPES.has(rw.rewardType as VaultRewardType)
          ? rw.rewardType
          : 'public_acknowledgement') as VaultRewardType,
        minContributionMinor: rw.minContributionMinor,
        deliveryConditions: rw.deliveryConditions,
        sortOrder: rw.sortOrder,
      }),
    ),
    updates: updateRows.map(
      (u): VaultCampaignUpdateItem => ({
        id: u.id,
        campaignId: u.campaignId,
        writerUid: u.writerUid,
        writerName: summary.writer?.displayName,
        title: u.title,
        body: u.body,
        updateType: (VALID_UPDATE_TYPES.has(u.updateType as VaultUpdateType)
          ? u.updateType
          : 'progress') as VaultUpdateType,
        createdAt: formatRelativeTime(u.createdAt),
        createdAtIso: u.createdAt.toISOString(),
      }),
    ),
    recentSupporters,
    statusHistory:
      isOwner || isAdmin
        ? historyRows.map((h) => {
            const actor = h.actorUid ? historyActorMap.get(h.actorUid) : undefined;
            return {
              id: h.id,
              fromStatus: h.fromStatus,
              toStatus: h.toStatus,
              actorUid: h.actorUid,
              actorName: actor?.displayName ?? null,
              actorHandle: actor?.handle ?? null,
              actorEmail: isAdmin ? actor?.email ?? null : null,
              actorRole: h.actorRole,
              note: h.note,
              createdAt: formatRelativeTime(h.createdAt),
              createdAtIso: h.createdAt.toISOString(),
            };
          })
        : undefined,
    viewerCanEdit: isOwner && editableStatuses.has(row.status),
    viewerHasContributed,
  };
}

// ============================================================================
// WRITER CAMPAIGN STUDIO (CREATE, EDIT, SUBMIT, UPDATES, ANALYTICS, DISBURSEMENT)
// ============================================================================

export async function listWriterVaultCampaigns(writerUid: string): Promise<VaultCampaignSummary[]> {
  await ensureVaultDefaults();
  const rows = await db
    .select()
    .from(vaultCampaigns)
    .where(eq(vaultCampaigns.writerUid, writerUid))
    .orderBy(desc(vaultCampaigns.updatedAt));

  return hydrateCampaignSummaries(rows, writerUid);
}

export interface SaveCampaignInput {
  id?: string;
  title: string;
  coverImage?: string | null;
  coverTheme?: CoverTheme;
  shortSummary: string;
  description: string;
  categoryId?: string | null;
  genre: string;
  currency: string;
  fundingTargetMinor: number;
  deadlineAt: string;
  whyNeeded: string;
  expectedOutcome: string;
  sampleExcerpt?: string | null;
  supportingLinks?: { label: string; url: string }[];
  supporterAckMode?: 'public_allowed' | 'anonymous_only';
  suggestedAmountsMinor?: number[];
  budgetItems?: { label: string; description?: string; amountMinor: number }[];
  timelines?: {
    stageTitle: string;
    description?: string;
    targetDateLabel?: string;
    status?: 'planned' | 'in_progress' | 'completed';
  }[];
  rewards?: {
    title: string;
    description?: string;
    rewardType?: VaultRewardType;
    minContributionMinor: number;
    deliveryConditions?: string;
  }[];
}

export async function saveWriterVaultCampaign(
  writerUid: string,
  input: SaveCampaignInput,
): Promise<VaultCampaignDetail> {
  await ensureVaultDefaults();
  const fundingConfig = await getActiveVaultFundingConfig();

  const title = String(input.title ?? '').trim().slice(0, 140);
  if (title.length < 3) {
    throw new AppError(400, 'Campaign title must be at least 3 characters.');
  }

  const currency = String(input.currency ?? 'NGN').trim().toUpperCase();
  const market = await getMarketByCurrencyOrCountry(currency);
  if (!market) {
    throw new AppError(400, `Unsupported currency "${currency}".`);
  }
  if (!market.enabled || market.providerAvailability === 'requires_additional_provider') {
    throw new AppError(
      400,
      `${market.countryName} (${market.currency}) is not currently available for Book Vault campaigns: ${market.availabilityReason}`,
    );
  }

  const targetMinor = Math.round(Number(input.fundingTargetMinor ?? 0));
  if (!Number.isFinite(targetMinor) || targetMinor < market.minTransactionMinor) {
    throw new AppError(
      400,
      `Funding target must be at least ${formatMoneyMinor(market.minTransactionMinor, market.currency, market.minorUnits)}.`,
    );
  }

  const deadlineDate = new Date(input.deadlineAt);
  if (Number.isNaN(deadlineDate.getTime())) {
    throw new AppError(400, 'Please provide a valid campaign deadline date.');
  }

  const coverImage = input.coverImage ? sanitizeSafeUrl(input.coverImage) : null;
  const coverTheme: CoverTheme =
    input.coverTheme && VALID_THEMES.has(input.coverTheme) ? input.coverTheme : 'teal';

  const cleanLinks: ExternalLink[] = [];
  if (Array.isArray(input.supportingLinks)) {
    for (const link of input.supportingLinks.slice(0, 6)) {
      const safe = sanitizeSafeUrl(String(link?.url ?? ''));
      const label = String(link?.label ?? '').trim().slice(0, 80);
      if (safe && label) {
        cleanLinks.push({ label, url: safe });
      }
    }
  }

  const cleanBudget = (Array.isArray(input.budgetItems) ? input.budgetItems : [])
    .slice(0, 20)
    .map((b, idx) => ({
      label: String(b.label ?? '').trim().slice(0, 120),
      description: String(b.description ?? '').trim().slice(0, 300),
      amountMinor: Math.max(0, Math.round(Number(b.amountMinor ?? 0))),
      sortOrder: idx,
    }))
    .filter((b) => b.label.length > 0 && b.amountMinor > 0);

  const budgetTotalMinor = cleanBudget.reduce((sum, b) => sum + b.amountMinor, 0);

  const cleanTimelines = (Array.isArray(input.timelines) ? input.timelines : [])
    .slice(0, 15)
    .map((t, idx) => ({
      stageTitle: String(t.stageTitle ?? '').trim().slice(0, 120),
      description: String(t.description ?? '').trim().slice(0, 400),
      targetDateLabel: String(t.targetDateLabel ?? '').trim().slice(0, 60),
      status:
        t.status === 'completed' || t.status === 'in_progress' ? t.status : ('planned' as const),
      sortOrder: idx,
    }))
    .filter((t) => t.stageTitle.length > 0);

  const cleanRewards = (Array.isArray(input.rewards) ? input.rewards : [])
    .slice(0, 10)
    .map((rw, idx) => ({
      title: String(rw.title ?? '').trim().slice(0, 120),
      description: String(rw.description ?? '').trim().slice(0, 500),
      rewardType: VALID_REWARD_TYPES.has(rw.rewardType as VaultRewardType)
        ? (rw.rewardType as VaultRewardType)
        : ('public_acknowledgement' as VaultRewardType),
      minContributionMinor: Math.max(
        market.minTransactionMinor,
        Math.round(Number(rw.minContributionMinor ?? market.minTransactionMinor)),
      ),
      deliveryConditions: String(rw.deliveryConditions ?? '').trim().slice(0, 300),
      sortOrder: idx,
    }))
    .filter((rw) => rw.title.length > 0);

  const cleanSuggested = (
    Array.isArray(input.suggestedAmountsMinor) && input.suggestedAmountsMinor.length > 0
      ? input.suggestedAmountsMinor
      : defaultSuggestedAmounts(market.currency)
  )
    .map((n) => Math.round(Number(n)))
    .filter(
      (n) =>
        Number.isFinite(n) && n >= market.minTransactionMinor && n <= market.maxTransactionMinor,
    )
    .slice(0, 5);

  let categoryId: string | null = null;
  if (input.categoryId) {
    const cat = await db
      .select({ id: vaultCategories.id })
      .from(vaultCategories)
      .where(
        and(
          or(eq(vaultCategories.id, input.categoryId), eq(vaultCategories.slug, input.categoryId)),
          eq(vaultCategories.isActive, true),
        ),
      )
      .limit(1);
    if (cat[0]) categoryId = cat[0].id;
  }

  let campaignId = input.id?.trim();

  if (campaignId) {
    const existingRows = await db
      .select()
      .from(vaultCampaigns)
      .where(eq(vaultCampaigns.id, campaignId))
      .limit(1);
    const existing = existingRows[0];
    if (!existing) throw new AppError(404, 'Campaign not found.');
    if (existing.writerUid !== writerUid) {
      throw new AppError(403, 'You can only edit your own Book Vault campaigns.');
    }
    if (
      existing.status === 'completed' ||
      existing.status === 'cancelled' ||
      existing.status === 'under_review'
    ) {
      throw new AppError(
        400,
        `Campaigns in "${existing.status}" status cannot be edited directly.`,
      );
    }

    // If campaign already has verified contributions, prevent changing currency or shrinking target below raised
    const finMap = await computeCampaignFinancialsBatch([
      { id: existing.id, fundingTargetMinor: existing.fundingTargetMinor },
    ]);
    const fin = finMap.get(existing.id);
    if (fin && fin.contributionsCount > 0) {
      if (existing.currency !== market.currency) {
        throw new AppError(
          400,
          'Currency cannot be changed after a campaign has received verified contributions.',
        );
      }
      if (targetMinor < fin.grossRaisedMinor) {
        throw new AppError(
          400,
          'Funding target cannot be lowered below the verified amount already raised.',
        );
      }
    }

    await db
      .update(vaultCampaigns)
      .set({
        title,
        coverImage,
        coverTheme,
        shortSummary: String(input.shortSummary ?? '').trim().slice(0, 320),
        description: String(input.description ?? '').trim().slice(0, 12000),
        categoryId,
        genre: String(input.genre ?? 'Literary Fiction').trim().slice(0, 80),
        countryCode: market.countryCode,
        currency: market.currency,
        minorUnits: market.minorUnits,
        fundingTargetMinor: targetMinor,
        budgetTotalMinor,
        deadlineAt: deadlineDate,
        whyNeeded: String(input.whyNeeded ?? '').trim().slice(0, 4000),
        expectedOutcome: String(input.expectedOutcome ?? '').trim().slice(0, 4000),
        sampleExcerpt: input.sampleExcerpt ? String(input.sampleExcerpt).trim().slice(0, 6000) : null,
        supportingLinks: cleanLinks,
        supporterAckMode:
          input.supporterAckMode === 'anonymous_only' ? 'anonymous_only' : 'public_allowed',
        suggestedAmountsMinor:
          cleanSuggested.length > 0 ? cleanSuggested : defaultSuggestedAmounts(market.currency),
        updatedAt: new Date(),
      })
      .where(and(eq(vaultCampaigns.id, campaignId), eq(vaultCampaigns.writerUid, writerUid)));
  } else {
    // Check duplicate active title for the same writer
    const dup = await db
      .select({ id: vaultCampaigns.id })
      .from(vaultCampaigns)
      .where(
        and(
          eq(vaultCampaigns.writerUid, writerUid),
          sql`lower(${vaultCampaigns.title}) = lower(${title})`,
          inArray(vaultCampaigns.status, ['draft', 'submitted', 'under_review', 'approved', 'published']),
        ),
      )
      .limit(1);
    if (dup.length > 0) {
      throw new AppError(
        409,
        'You already have an active or draft Book Vault campaign with this exact title.',
      );
    }

    campaignId = `vcmp-${crypto.randomUUID()}`;
    const baseSlug = slugifyTitle(title);
    const slug = `${baseSlug}-${crypto.randomBytes(3).toString('hex')}`;

    await db.insert(vaultCampaigns).values({
      id: campaignId,
      slug,
      writerUid,
      title,
      coverImage,
      coverTheme,
      shortSummary: String(input.shortSummary ?? '').trim().slice(0, 320),
      description: String(input.description ?? '').trim().slice(0, 12000),
      categoryId,
      genre: String(input.genre ?? 'Literary Fiction').trim().slice(0, 80),
      countryCode: market.countryCode,
      currency: market.currency,
      minorUnits: market.minorUnits,
      fundingTargetMinor: targetMinor,
      budgetTotalMinor,
      deadlineAt: deadlineDate,
      whyNeeded: String(input.whyNeeded ?? '').trim().slice(0, 4000),
      expectedOutcome: String(input.expectedOutcome ?? '').trim().slice(0, 4000),
      sampleExcerpt: input.sampleExcerpt ? String(input.sampleExcerpt).trim().slice(0, 6000) : null,
      supportingLinks: cleanLinks,
      status: 'draft',
      fundingModel: fundingConfig.fundingModel,
      supporterAckMode:
        input.supporterAckMode === 'anonymous_only' ? 'anonymous_only' : 'public_allowed',
      suggestedAmountsMinor:
        cleanSuggested.length > 0 ? cleanSuggested : defaultSuggestedAmounts(market.currency),
    });

    await db.insert(vaultCampaignStatusHistory).values({
      id: `vsh-${crypto.randomUUID()}`,
      campaignId,
      fromStatus: 'none',
      toStatus: 'draft',
      actorUid: writerUid,
      actorRole: 'writer',
      note: 'Campaign draft created',
    });
  }

  // Replace structured sub-records cleanly
  await Promise.all([
    db.delete(vaultCampaignBudgetItems).where(eq(vaultCampaignBudgetItems.campaignId, campaignId)),
    db.delete(vaultCampaignTimelines).where(eq(vaultCampaignTimelines.campaignId, campaignId)),
  ]);

  if (cleanBudget.length > 0) {
    await db.insert(vaultCampaignBudgetItems).values(
      cleanBudget.map((b) => ({
        id: `vbud-${crypto.randomUUID()}`,
        campaignId: campaignId!,
        ...b,
      })),
    );
  }

  if (cleanTimelines.length > 0) {
    await db.insert(vaultCampaignTimelines).values(
      cleanTimelines.map((t) => ({
        id: `vtl-${crypto.randomUUID()}`,
        campaignId: campaignId!,
        ...t,
      })),
    );
  }

  // Preserve rewards referenced by existing contributions if editing; otherwise replace
  const existingContribRewards = await db
    .select({ rewardId: vaultContributions.rewardId })
    .from(vaultContributions)
    .where(eq(vaultContributions.campaignId, campaignId));
  const hasRewardRefs = existingContribRewards.some((r) => Boolean(r.rewardId));
  if (!hasRewardRefs) {
    await db.delete(vaultCampaignRewards).where(eq(vaultCampaignRewards.campaignId, campaignId));
    if (cleanRewards.length > 0) {
      await db.insert(vaultCampaignRewards).values(
        cleanRewards.map((rw) => ({
          id: `vrw-${crypto.randomUUID()}`,
          campaignId: campaignId!,
          ...rw,
        })),
      );
    }
  }

  return getVaultCampaignDetail({
    slugOrId: campaignId,
    viewerUid: writerUid,
    recordView: false,
  });
}

export async function submitVaultCampaignForReview(
  writerUid: string,
  campaignId: string,
): Promise<VaultCampaignDetail> {
  await ensureVaultDefaults();
  const cfg = await getActiveVaultFundingConfig();

  const rows = await db
    .select()
    .from(vaultCampaigns)
    .where(eq(vaultCampaigns.id, campaignId))
    .limit(1);
  const campaign = rows[0];
  if (!campaign) throw new AppError(404, 'Campaign not found.');
  if (campaign.writerUid !== writerUid) {
    throw new AppError(403, 'You can only submit your own campaigns for review.');
  }
  if (
    campaign.status !== 'draft' &&
    campaign.status !== 'revision_requested' &&
    campaign.status !== 'rejected'
  ) {
    throw new AppError(
      400,
      `Only draft, revision-requested, or rejected campaigns can be submitted for review (current status: ${campaign.status}).`,
    );
  }

  // Re-validate market availability
  const market = await getMarketByCurrencyOrCountry(campaign.currency);
  if (!market || !market.enabled || market.providerAvailability === 'requires_additional_provider') {
    throw new AppError(
      400,
      `${campaign.currency} is currently unavailable for Book Vault submissions.`,
    );
  }

  // Enforce required publishing project completeness
  if (campaign.shortSummary.trim().length < 20) {
    throw new AppError(400, 'Short summary must be at least 20 characters before submission.');
  }
  if (campaign.description.trim().length < 40) {
    throw new AppError(400, 'Full project description must be at least 40 characters.');
  }
  if (campaign.whyNeeded.trim().length < 15) {
    throw new AppError(400, 'Please explain why funding is needed for this publishing project.');
  }
  if (campaign.expectedOutcome.trim().length < 15) {
    throw new AppError(400, 'Please describe the expected publishing outcome.');
  }
  if (!campaign.categoryId) {
    throw new AppError(400, 'Please choose a publishing project category.');
  }

  const daysUntilDeadline = Math.ceil((campaign.deadlineAt.getTime() - Date.now()) / 86400000);
  if (daysUntilDeadline < cfg.minCampaignDays || daysUntilDeadline > cfg.maxCampaignDays) {
    throw new AppError(
      400,
      `Campaign deadline must be between ${cfg.minCampaignDays} and ${cfg.maxCampaignDays} days from submission.`,
    );
  }

  const [budgetRows, timelineRows] = await Promise.all([
    db
      .select()
      .from(vaultCampaignBudgetItems)
      .where(eq(vaultCampaignBudgetItems.campaignId, campaignId)),
    db
      .select()
      .from(vaultCampaignTimelines)
      .where(eq(vaultCampaignTimelines.campaignId, campaignId)),
  ]);

  if (budgetRows.length === 0) {
    throw new AppError(
      400,
      'Add at least one itemized publishing budget line item before submitting for review.',
    );
  }
  if (timelineRows.length === 0) {
    throw new AppError(
      400,
      'Add at least one project timeline milestone before submitting for review.',
    );
  }

  const prevStatus = campaign.status;
  await db
    .update(vaultCampaigns)
    .set({
      status: 'submitted',
      submittedAt: new Date(),
      reviewFeedback: null,
      updatedAt: new Date(),
    })
    .where(eq(vaultCampaigns.id, campaignId));

  await db.insert(vaultCampaignStatusHistory).values({
    id: `vsh-${crypto.randomUUID()}`,
    campaignId,
    fromStatus: prevStatus,
    toStatus: 'submitted',
    actorUid: writerUid,
    actorRole: 'writer',
    note: 'Submitted for administrative review',
  });

  await writeFinancialAuditLog({
    actorUid: writerUid,
    actorRole: 'writer',
    action: 'vault_campaign_submitted',
    entityType: 'vault_campaign',
    entityId: campaignId,
    details: { title: campaign.title, currency: campaign.currency, targetMinor: campaign.fundingTargetMinor },
  });

  await notifyAdminsForVault({
    actorUid: writerUid,
    campaignId,
    dedupeKey: `vault-submit:${campaignId}`,
    message: `submitted Book Vault campaign "${campaign.title}" for review.`,
  });

  return getVaultCampaignDetail({
    slugOrId: campaignId,
    viewerUid: writerUid,
    recordView: false,
  });
}

export async function publishVaultCampaignUpdate(
  writerUid: string,
  campaignId: string,
  input: { title: string; body: string; updateType?: VaultUpdateType },
): Promise<VaultCampaignUpdateItem> {
  const rows = await db
    .select()
    .from(vaultCampaigns)
    .where(eq(vaultCampaigns.id, campaignId))
    .limit(1);
  const campaign = rows[0];
  if (!campaign) throw new AppError(404, 'Campaign not found.');
  if (campaign.writerUid !== writerUid) {
    throw new AppError(403, 'Only the campaign writer can publish updates.');
  }
  if (!['published', 'paused', 'completed'].includes(campaign.status)) {
    throw new AppError(400, 'Campaign updates can only be published after the campaign goes live.');
  }

  const title = String(input.title ?? '').trim().slice(0, 140);
  const body = String(input.body ?? '').trim().slice(0, 6000);
  if (title.length < 3 || body.length < 10) {
    throw new AppError(400, 'Update title (3+ chars) and message (10+ chars) are required.');
  }
  const updateType: VaultUpdateType = VALID_UPDATE_TYPES.has(input.updateType as VaultUpdateType)
    ? (input.updateType as VaultUpdateType)
    : 'progress';

  const updateId = `vupd-${crypto.randomUUID()}`;
  const [inserted] = await db
    .insert(vaultCampaignUpdates)
    .values({
      id: updateId,
      campaignId,
      writerUid,
      title,
      body,
      updateType,
    })
    .returning();

  await db
    .update(vaultCampaigns)
    .set({ updatedAt: new Date() })
    .where(eq(vaultCampaigns.id, campaignId));

  // Notify all unique verified supporters AND followers who saved the campaign
  const [supporterRows, saverRows] = await Promise.all([
    db
      .select({ uid: vaultContributions.contributorUid })
      .from(vaultContributions)
      .where(
        and(
          eq(vaultContributions.campaignId, campaignId),
          eq(vaultContributions.status, 'completed'),
        ),
      ),
    db
      .select({ uid: vaultCampaignSaves.userUid })
      .from(vaultCampaignSaves)
      .where(
        and(
          eq(vaultCampaignSaves.campaignId, campaignId),
          eq(vaultCampaignSaves.followUpdates, true),
        ),
      ),
  ]);

  const recipients = Array.from(
    new Set(
      [...supporterRows.map((r) => r.uid), ...saverRows.map((r) => r.uid)].filter(
        (uid): uid is string => Boolean(uid) && uid !== writerUid,
      ),
    ),
  );

  for (const recipientUid of recipients) {
    await createNotificationIfAllowed({
      recipientUid,
      actorUid: writerUid,
      type: 'book_vault',
      vaultCampaignId: campaignId,
      dedupeKey: `vault-update:${updateId}:${recipientUid}`,
      message: `posted an update on "${campaign.title}": ${title}`,
    });
  }

  return {
    id: inserted.id,
    campaignId: inserted.campaignId,
    writerUid: inserted.writerUid,
    title: inserted.title,
    body: inserted.body,
    updateType,
    createdAt: 'Just now',
    createdAtIso: inserted.createdAt.toISOString(),
  };
}

export async function getWriterVaultCampaignAnalytics(
  writerUid: string,
  campaignId: string,
): Promise<VaultWriterCampaignAnalytics> {
  const rows = await db
    .select()
    .from(vaultCampaigns)
    .where(eq(vaultCampaigns.id, campaignId))
    .limit(1);
  const campaign = rows[0];
  if (!campaign) throw new AppError(404, 'Campaign not found.');
  if (campaign.writerUid !== writerUid) {
    throw new AppError(403, 'You can only view analytics for your own campaigns.');
  }

  const [finMap, trafficRows, contribRows, rewardRows, txRows, disbRows, refundRows] =
    await Promise.all([
      computeCampaignFinancialsBatch([
        { id: campaign.id, fundingTargetMinor: campaign.fundingTargetMinor },
      ]),
      db
        .select({
          source: vaultCampaignViews.trafficSource,
          count: sql<number>`count(*)::int`,
        })
        .from(vaultCampaignViews)
        .where(eq(vaultCampaignViews.campaignId, campaignId))
        .groupBy(vaultCampaignViews.trafficSource)
        .orderBy(desc(sql`count(*)`)),
      db
        .select()
        .from(vaultContributions)
        .where(eq(vaultContributions.campaignId, campaignId))
        .orderBy(desc(vaultContributions.contributedAt)),
      db
        .select()
        .from(vaultCampaignRewards)
        .where(eq(vaultCampaignRewards.campaignId, campaignId)),
      db
        .select({
          id: vaultContributionTransactions.id,
          contributorEmailSnapshot: vaultContributionTransactions.contributorEmailSnapshot,
        })
        .from(vaultContributionTransactions)
        .where(eq(vaultContributionTransactions.campaignId, campaignId)),
      db
        .select()
        .from(vaultDisbursementRequests)
        .where(eq(vaultDisbursementRequests.campaignId, campaignId))
        .orderBy(desc(vaultDisbursementRequests.createdAt)),
      db
        .select()
        .from(vaultRefundsReversals)
        .where(eq(vaultRefundsReversals.campaignId, campaignId))
        .orderBy(desc(vaultRefundsReversals.createdAt)),
    ]);

  const financials = finMap.get(campaign.id)!;
  const rewardMap = new Map(rewardRows.map((r) => [r.id, r.title]));
  const txEmailMap = new Map(txRows.map((t) => [t.id, t.contributorEmailSnapshot]));
  const forceAnonymous = campaign.supporterAckMode === 'anonymous_only';

  const contributions: VaultPublicSupporterItem[] = contribRows.map((c) => {
    const anon = forceAnonymous || c.isAnonymous;
    return {
      id: c.id,
      displayName: anon ? 'Anonymous Supporter' : c.publicDisplayName || 'Community Supporter',
      isAnonymous: anon,
      amountMinor: c.amountMinor,
      currency: c.currency,
      minorUnits: c.minorUnits,
      supporterMessage: c.supporterMessage,
      rewardTitle: c.rewardId ? rewardMap.get(c.rewardId) ?? null : null,
      contributedAt: formatDateLabel(c.contributedAt),
      // Strictly respect privacy: never reveal email for anonymous supporters or without consent
      contributorEmail: !anon && c.consentShareEmail ? txEmailMap.get(c.transactionId) ?? null : null,
      status: c.status,
      txRef: c.txRef,
    };
  });

  const conversionRatePercent =
    campaign.viewsCount > 0
      ? Number(((financials.contributionsCount / campaign.viewsCount) * 100).toFixed(2))
      : 0;

  return {
    campaignId: campaign.id,
    viewsCount: campaign.viewsCount,
    contributionsCount: financials.contributionsCount,
    supportersCount: financials.supportersCount,
    conversionRatePercent,
    financials,
    trafficSources: trafficRows.map((r) => ({ source: r.source, count: r.count })),
    contributions,
    disbursements: disbRows.map((d) => ({
      id: d.id,
      campaignId: d.campaignId,
      campaignTitle: campaign.title,
      campaignSlug: campaign.slug,
      writerUid: d.writerUid,
      countryCode: d.countryCode,
      currency: d.currency,
      minorUnits: d.minorUnits,
      amountMinor: d.amountMinor,
      destinationSummary: d.destinationSummary,
      status: d.status as VaultDisbursementStatus,
      executionMode: d.executionMode,
      providerReference: d.providerReference,
      writerNote: d.writerNote,
      adminNote: d.adminNote,
      failureReason: d.failureReason,
      createdAt: formatDateLabel(d.createdAt),
      reviewedAt: d.reviewedAt ? formatDateLabel(d.reviewedAt) : null,
      disbursedAt: d.disbursedAt ? formatDateLabel(d.disbursedAt) : null,
    })),
    refunds: refundRows.map((rf) => ({
      id: rf.id,
      transactionId: rf.transactionId,
      contributionId: rf.contributionId,
      campaignId: rf.campaignId,
      campaignTitle: campaign.title,
      kind: rf.kind as 'refund' | 'reversal' | 'dispute',
      reason: rf.reason,
      currency: rf.currency,
      minorUnits: rf.minorUnits,
      amountMinor: rf.amountMinor,
      status: rf.status as RefundStatus,
      providerRefundRef: rf.providerRefundRef,
      adminNote: rf.adminNote,
      processedAt: rf.processedAt ? formatDateLabel(rf.processedAt) : null,
      createdAt: formatDateLabel(rf.createdAt),
    })),
  };
}

export async function requestVaultDisbursement(
  writerUid: string,
  campaignId: string,
  input: { amountMinor: number; writerNote?: string },
): Promise<VaultDisbursementItem> {
  await ensureVaultDefaults();
  const cfg = await getActiveVaultFundingConfig();

  const rows = await db
    .select()
    .from(vaultCampaigns)
    .where(eq(vaultCampaigns.id, campaignId))
    .limit(1);
  const campaign = rows[0];
  if (!campaign) throw new AppError(404, 'Campaign not found.');
  if (campaign.writerUid !== writerUid) {
    throw new AppError(403, 'You can only request disbursements for your own campaigns.');
  }
  if (campaign.status !== 'published' && campaign.status !== 'completed') {
    throw new AppError(
      400,
      'Disbursements can only be requested for published or completed campaigns.',
    );
  }

  const finMap = await computeCampaignFinancialsBatch([
    { id: campaign.id, fundingTargetMinor: campaign.fundingTargetMinor },
  ]);
  const fin = finMap.get(campaign.id)!;

  if (campaign.fundingModel === 'all_or_nothing' && fin.percentFunded < 100) {
    throw new AppError(
      400,
      'All-or-nothing campaigns must reach 100% of their funding target before disbursement eligibility.',
    );
  }
  if (cfg.minFundingPercent > 0 && fin.percentFunded < cfg.minFundingPercent) {
    throw new AppError(
      400,
      `Campaign must reach at least ${cfg.minFundingPercent}% of its funding target before requesting disbursement.`,
    );
  }

  const amountMinor = Math.round(Number(input.amountMinor ?? 0));
  if (!Number.isFinite(amountMinor) || amountMinor <= 0) {
    throw new AppError(400, 'Disbursement amount must be greater than zero.');
  }
  if (amountMinor > fin.remainingDisbursableMinor) {
    throw new AppError(
      400,
      `Requested disbursement exceeds net verified available campaign funds (${formatMoneyMinor(fin.remainingDisbursableMinor, campaign.currency, campaign.minorUnits)}). Pending contributions cannot be disbursed.`,
    );
  }

  const profileRows = await db
    .select()
    .from(writerPayoutProfiles)
    .where(eq(writerPayoutProfiles.writerUid, writerUid))
    .limit(1);
  const profile = profileRows[0];
  if (!profile) {
    throw new AppError(
      400,
      'Please configure your payout destination in Writer Earnings & Payouts before requesting a Book Vault disbursement.',
    );
  }
  if (profile.currency !== campaign.currency) {
    throw new AppError(
      400,
      `Your saved payout profile is set to ${profile.currency}, but this campaign raised ${campaign.currency}. Update your payout profile currency or contact administration.`,
    );
  }

  const destinationSummary = `${profile.bankOrProviderName} ·•••${profile.accountNumberLast4} (${profile.accountHolderName})`;
  const disbId = `vdisb-${crypto.randomUUID()}`;
  const [created] = await db
    .insert(vaultDisbursementRequests)
    .values({
      id: disbId,
      campaignId: campaign.id,
      writerUid,
      payoutProfileId: profile.id,
      countryCode: campaign.countryCode,
      currency: campaign.currency,
      minorUnits: campaign.minorUnits,
      amountMinor,
      destinationSummary,
      status: 'requested',
      executionMode: 'manual_admin_review',
      writerNote: input.writerNote?.trim().slice(0, 500) || null,
    })
    .returning();

  await writeFinancialAuditLog({
    actorUid: writerUid,
    actorRole: 'writer',
    action: 'vault_disbursement_requested',
    entityType: 'vault_disbursement_request',
    entityId: disbId,
    details: {
      campaignId: campaign.id,
      currency: campaign.currency,
      amountMinor,
      executionMode: 'manual_admin_review',
    },
  });

  await notifyAdminsForVault({
    actorUid: writerUid,
    campaignId: campaign.id,
    dedupeKey: `vault-disb-req:${disbId}`,
    message: `requested a ${formatMoneyMinor(amountMinor, campaign.currency, campaign.minorUnits)} disbursement for "${campaign.title}".`,
  });

  return {
    id: created.id,
    campaignId: created.campaignId,
    campaignTitle: campaign.title,
    campaignSlug: campaign.slug,
    writerUid: created.writerUid,
    countryCode: created.countryCode,
    currency: created.currency,
    minorUnits: created.minorUnits,
    amountMinor: created.amountMinor,
    destinationSummary: created.destinationSummary,
    status: created.status as VaultDisbursementStatus,
    executionMode: created.executionMode,
    providerReference: created.providerReference,
    writerNote: created.writerNote,
    adminNote: created.adminNote,
    failureReason: created.failureReason,
    createdAt: formatDateLabel(created.createdAt),
    reviewedAt: null,
    disbursedAt: null,
  };
}

// ============================================================================
// READER ENGAGEMENT, REPORTS & PAYSTACK CONTRIBUTION FLOW (PHASE 5 REUSE)
// ============================================================================

export async function toggleVaultCampaignSave(
  userUid: string,
  campaignId: string,
): Promise<{ saved: boolean }> {
  const exists = await db
    .select({ id: vaultCampaigns.id })
    .from(vaultCampaigns)
    .where(eq(vaultCampaigns.id, campaignId))
    .limit(1);
  if (!exists[0]) throw new AppError(404, 'Campaign not found.');

  const existing = await db
    .select()
    .from(vaultCampaignSaves)
    .where(
      and(
        eq(vaultCampaignSaves.userUid, userUid),
        eq(vaultCampaignSaves.campaignId, campaignId),
      ),
    )
    .limit(1);

  if (existing.length > 0) {
    await db
      .delete(vaultCampaignSaves)
      .where(
        and(
          eq(vaultCampaignSaves.userUid, userUid),
          eq(vaultCampaignSaves.campaignId, campaignId),
        ),
      );
    return { saved: false };
  }

  await db.insert(vaultCampaignSaves).values({
    userUid,
    campaignId,
    followUpdates: true,
  });
  return { saved: true };
}

export async function reportVaultCampaign(
  reporterUid: string,
  campaignId: string,
  reason: string,
  details?: string,
): Promise<{ id: string; status: VaultReportStatus }> {
  const cleanReason = String(reason ?? '').trim().slice(0, 120);
  const cleanDetails = String(details ?? '').trim().slice(0, 1500);
  if (cleanReason.length < 3) {
    throw new AppError(400, 'Please select or enter a report reason.');
  }

  const campaignRows = await db
    .select({ id: vaultCampaigns.id, title: vaultCampaigns.title })
    .from(vaultCampaigns)
    .where(eq(vaultCampaigns.id, campaignId))
    .limit(1);
  if (!campaignRows[0]) throw new AppError(404, 'Campaign not found.');

  const existingOpen = await db
    .select({ id: vaultCampaignReports.id })
    .from(vaultCampaignReports)
    .where(
      and(
        eq(vaultCampaignReports.campaignId, campaignId),
        eq(vaultCampaignReports.reporterUid, reporterUid),
        inArray(vaultCampaignReports.status, ['open', 'reviewing']),
      ),
    )
    .limit(1);
  if (existingOpen.length > 0) {
    throw new AppError(409, 'You already have an open report for this campaign.');
  }

  const id = `vrep-${crypto.randomUUID()}`;
  await db.insert(vaultCampaignReports).values({
    id,
    campaignId,
    reporterUid,
    reason: cleanReason,
    details: cleanDetails,
    status: 'open',
  });

  await writeFinancialAuditLog({
    actorUid: reporterUid,
    actorRole: 'user',
    action: 'vault_campaign_reported',
    entityType: 'vault_campaign_report',
    entityId: id,
    details: { campaignId, reason: cleanReason },
  });

  await notifyAdminsForVault({
    actorUid: reporterUid,
    campaignId,
    dedupeKey: `vault-report:${id}`,
    message: `reported Book Vault campaign "${campaignRows[0].title}" (${cleanReason}).`,
  });

  return { id, status: 'open' };
}

export async function initiateVaultContributionCheckout(input: {
  contributorUid: string;
  campaignId: string;
  amountMinor: number;
  rewardId?: string | null;
  isAnonymous?: boolean;
  publicDisplayName?: string;
  supporterMessage?: string;
  consentShareEmail?: boolean;
  originUrl: string;
  idempotencyKey?: string;
}): Promise<{
  txRef: string;
  checkoutUrl: string;
  mode: 'provider_hosted' | 'test_simulator';
  environment: PaymentEnvironment;
  currency: string;
  amountMinor: number;
  minorUnits: number;
}> {
  await ensureVaultDefaults();
  const [fundingConfig, contributorRows, campaignRows] = await Promise.all([
    getActiveVaultFundingConfig(),
    db.select().from(users).where(eq(users.uid, input.contributorUid)).limit(1),
    db.select().from(vaultCampaigns).where(eq(vaultCampaigns.id, input.campaignId)).limit(1),
  ]);

  const contributor = contributorRows[0];
  if (!contributor) throw new AppError(404, 'Contributor account not found.');

  const campaign = campaignRows[0];
  if (!campaign) throw new AppError(404, 'Book Vault campaign not found.');

  // Strictly enforce campaign acceptance rules: only published + before deadline
  if (campaign.status !== 'published') {
    throw new AppError(
      400,
      `This campaign is currently "${campaign.status}" and is not accepting contributions.`,
    );
  }
  if (campaign.deadlineAt.getTime() <= Date.now()) {
    throw new AppError(
      400,
      'This campaign deadline has passed and it is no longer accepting contributions.',
    );
  }

  // Enforce Phase 5 Paystack market & country availability rules
  const market = await getMarketByCurrencyOrCountry(campaign.currency);
  if (!market || !market.enabled || market.providerAvailability === 'requires_additional_provider') {
    throw new AppError(
      400,
      `${campaign.currency} contributions are currently unavailable: ${market?.availabilityReason ?? 'Market disabled.'}`,
    );
  }

  const amountMinor = Math.round(Number(input.amountMinor ?? 0));
  if (
    !Number.isFinite(amountMinor) ||
    amountMinor < market.minTransactionMinor ||
    amountMinor > market.maxTransactionMinor
  ) {
    throw new AppError(
      400,
      `Contribution must be between ${formatMoneyMinor(market.minTransactionMinor, market.currency, market.minorUnits)} and ${formatMoneyMinor(market.maxTransactionMinor, market.currency, market.minorUnits)}.`,
    );
  }

  let validatedRewardId: string | null = null;
  if (input.rewardId) {
    const rwRows = await db
      .select()
      .from(vaultCampaignRewards)
      .where(
        and(
          eq(vaultCampaignRewards.id, input.rewardId),
          eq(vaultCampaignRewards.campaignId, campaign.id),
        ),
      )
      .limit(1);
    if (!rwRows[0]) throw new AppError(404, 'Selected supporter recognition option not found.');
    if (amountMinor < rwRows[0].minContributionMinor) {
      throw new AppError(
        400,
        `Minimum contribution for "${rwRows[0].title}" is ${formatMoneyMinor(rwRows[0].minContributionMinor, market.currency, market.minorUnits)}.`,
      );
    }
    validatedRewardId = rwRows[0].id;
  }

  const providerConfig = await getProviderStatusRecord(market.providerCode);
  const environment: PaymentEnvironment =
    providerConfig.environment === 'live' &&
    providerConfig.livePaymentsEnabled &&
    providerConfig.liveEligibilityVerified &&
    providerConfig.liveEnvGateEnabled
      ? 'live'
      : 'test';

  const idempotencyKey =
    input.idempotencyKey?.trim().slice(0, 120) ||
    `vc-${input.contributorUid}-${campaign.id}-${Date.now()}-${crypto.randomBytes(4).toString('hex')}`;

  // Return existing pending session if idempotencyKey matches
  const existingTx = await db
    .select()
    .from(vaultContributionTransactions)
    .where(eq(vaultContributionTransactions.idempotencyKey, idempotencyKey))
    .limit(1);
  if (existingTx[0]) {
    return {
      txRef: existingTx[0].txRef,
      checkoutUrl:
        existingTx[0].checkoutUrl || `#/vault-checkout/${encodeURIComponent(existingTx[0].txRef)}`,
      mode: existingTx[0].checkoutUrl?.startsWith('http') ? 'provider_hosted' : 'test_simulator',
      environment: existingTx[0].environment === 'live' ? 'live' : 'test',
      currency: existingTx[0].currency,
      amountMinor: existingTx[0].grossAmountMinor,
      minorUnits: existingTx[0].minorUnits,
    };
  }

  const estimatedProcessingFeeMinor =
    Math.round((amountMinor * market.estimatedProcessingFeeBps) / 10000) +
    market.processingFeeFixedMinor;

  const breakdown = calculateFinancialBreakdown({
    grossAmountMinor: amountMinor,
    commissionBps: fundingConfig.platformCommissionBps,
    taxRateBps: market.taxRateBps,
    processingFeeMinor: estimatedProcessingFeeMinor,
  });

  const envTag = environment === 'live' ? 'LIVE' : 'TEST';
  const txRef = `FGV-${envTag}-${market.countryCode}-${Date.now()}-${crypto
    .randomBytes(4)
    .toString('hex')
    .toUpperCase()}`;

  const baseOrigin = (input.originUrl || 'http://localhost:3000').replace(/\/$/, '');
  const redirectUrl = `${baseOrigin}/#/vault-checkout/${encodeURIComponent(txRef)}`;
  const adapter = getPaymentProvider(market.providerCode);
  const initRes = await adapter.initializeCheckout({
    txRef,
    amountMinor,
    minorUnits: market.minorUnits,
    currency: market.currency,
    countryCode: market.countryCode,
    environment,
    paymentMethods: market.paymentMethods,
    customerEmail: contributor.email,
    customerName: contributor.displayName,
    publicationId: campaign.id,
    publicationTitle: campaign.title,
    publicationSlug: campaign.slug,
    buyerUid: contributor.uid,
    writerUid: campaign.writerUid,
    redirectUrl,
    checkoutPathPrefix: 'vault-checkout',
    itemKind: 'vault_campaign',
  });

  const isAnonymous =
    campaign.supporterAckMode === 'anonymous_only' ? true : Boolean(input.isAnonymous);
  const publicDisplayName = isAnonymous
    ? 'Anonymous Supporter'
    : (input.publicDisplayName?.trim().slice(0, 80) || contributor.displayName);

  const txId = `vtx-${crypto.randomUUID()}`;
  await db.insert(vaultContributionTransactions).values({
    id: txId,
    txRef,
    idempotencyKey,
    campaignId: campaign.id,
    contributorUid: contributor.uid,
    contributorEmailSnapshot: contributor.email,
    writerUid: campaign.writerUid,
    rewardId: validatedRewardId,
    providerCode: market.providerCode,
    providerTransactionId: initRes.providerReference ?? null,
    environment,
    isTest: environment !== 'live',
    countryCode: market.countryCode,
    currency: market.currency,
    minorUnits: market.minorUnits,
    grossAmountMinor: breakdown.grossAmountMinor,
    processingFeeMinor: breakdown.processingFeeMinor,
    platformCommissionMinor: breakdown.platformCommissionMinor,
    taxAmountMinor: breakdown.taxAmountMinor,
    netCampaignMinor: breakdown.writerNetMinor,
    commissionBpsApplied: fundingConfig.platformCommissionBps,
    isAnonymous,
    publicDisplayName,
    supporterMessage: input.supporterMessage?.trim().slice(0, 400) || null,
    consentShareEmail: !isAnonymous && Boolean(input.consentShareEmail),
    status: 'pending',
    checkoutUrl: initRes.checkoutUrl,
  });

  await writeFinancialAuditLog({
    actorUid: contributor.uid,
    actorRole: 'user',
    action: 'vault_contribution_checkout_initiated',
    entityType: 'vault_contribution_transaction',
    entityId: txId,
    environment,
    details: {
      txRef,
      campaignId: campaign.id,
      currency: market.currency,
      amountMinor,
      providerCode: market.providerCode,
      mode: initRes.mode,
    },
  });

  return {
    txRef,
    checkoutUrl: initRes.checkoutUrl,
    mode: initRes.mode,
    environment,
    currency: market.currency,
    amountMinor,
    minorUnits: market.minorUnits,
  };
}

export async function getVaultCheckoutSummary(txRef: string, viewerUid: string, viewerRole?: string) {
  const rows = await db
    .select()
    .from(vaultContributionTransactions)
    .where(eq(vaultContributionTransactions.txRef, txRef))
    .limit(1);
  const tx = rows[0];
  if (!tx) throw new AppError(404, 'Book Vault contribution transaction not found.');
  if (tx.contributorUid !== viewerUid && !isAdminRole(viewerRole)) {
    throw new AppError(403, 'You do not have permission to view this checkout session.');
  }

  const [campaignRows, provider, market, rewardRows] = await Promise.all([
    db.select().from(vaultCampaigns).where(eq(vaultCampaigns.id, tx.campaignId)).limit(1),
    getProviderStatusRecord(tx.providerCode),
    getMarketByCurrencyOrCountry(tx.currency),
    tx.rewardId
      ? db.select().from(vaultCampaignRewards).where(eq(vaultCampaignRewards.id, tx.rewardId)).limit(1)
      : Promise.resolve([]),
  ]);

  const campaign = campaignRows[0];
  return {
    transaction: {
      id: tx.id,
      txRef: tx.txRef,
      campaignId: tx.campaignId,
      campaignSlug: campaign?.slug ?? '',
      campaignTitle: campaign?.title ?? 'Book Vault Campaign',
      providerCode: tx.providerCode,
      environment: (tx.environment === 'live' ? 'live' : 'test') as PaymentEnvironment,
      isTest: tx.isTest,
      countryCode: tx.countryCode,
      currency: tx.currency,
      minorUnits: tx.minorUnits,
      grossAmountMinor: tx.grossAmountMinor,
      processingFeeMinor: tx.processingFeeMinor,
      platformCommissionMinor: tx.platformCommissionMinor,
      netCampaignMinor: tx.netCampaignMinor,
      isAnonymous: tx.isAnonymous,
      publicDisplayName: tx.publicDisplayName,
      supporterMessage: tx.supporterMessage,
      rewardTitle: rewardRows[0]?.title ?? null,
      status: tx.status as PaymentTransactionStatus,
      checkoutUrl: tx.checkoutUrl,
      failureReason: tx.failureReason,
      verifiedAt: tx.verifiedAt ? formatDateLabel(tx.verifiedAt) : null,
      createdAt: formatDateLabel(tx.createdAt),
    },
    provider,
    market,
  };
}

export async function verifyAndFinalizeVaultContribution(input: {
  txRef: string;
  providerTransactionId?: string | null;
  actorUid?: string | null;
  actorRole: 'user' | 'admin' | 'webhook';
  simulatedOutcome?: 'successful' | 'failed' | 'cancelled' | 'abandoned';
}): Promise<{
  status: PaymentTransactionStatus;
  alreadyFinalized: boolean;
  contributionId: string | null;
  campaignSlug: string;
  failureReason: string | null;
}> {
  const txRows = await db
    .select()
    .from(vaultContributionTransactions)
    .where(eq(vaultContributionTransactions.txRef, input.txRef))
    .limit(1);
  const tx = txRows[0];
  if (!tx) throw new AppError(404, 'Contribution transaction not found.');

  if (input.actorRole === 'user' && input.actorUid && tx.contributorUid !== input.actorUid) {
    throw new AppError(403, 'You can only verify your own contribution.');
  }

  const campaignRows = await db
    .select()
    .from(vaultCampaigns)
    .where(eq(vaultCampaigns.id, tx.campaignId))
    .limit(1);
  const campaign = campaignRows[0];
  if (!campaign) throw new AppError(404, 'Campaign not found.');

  // Idempotent short-circuit if already verified and finalized
  if (tx.status === 'successful') {
    const existingContrib = await db
      .select({ id: vaultContributions.id })
      .from(vaultContributions)
      .where(eq(vaultContributions.transactionId, tx.id))
      .limit(1);
    return {
      status: 'successful',
      alreadyFinalized: true,
      contributionId: existingContrib[0]?.id ?? null,
      campaignSlug: campaign.slug,
      failureReason: null,
    };
  }

  if (tx.status === 'refunded' || tx.status === 'disputed') {
    return {
      status: tx.status as PaymentTransactionStatus,
      alreadyFinalized: true,
      contributionId: null,
      campaignSlug: campaign.slug,
      failureReason: tx.failureReason,
    };
  }

  // Server-side verification via Paystack adapter
  const adapter = getPaymentProvider(tx.providerCode);
  const verified = await adapter.verifyTransaction({
    txRef: tx.txRef,
    providerTransactionId: input.providerTransactionId ?? tx.providerTransactionId,
    expectedAmountMinor: tx.grossAmountMinor,
    minorUnits: tx.minorUnits,
    expectedCurrency: tx.currency,
    environment: tx.environment === 'live' ? 'live' : 'test',
    simulatedOutcome: input.simulatedOutcome,
    simulatedFeeMinor: tx.processingFeeMinor,
  });

  const amountMatched = verified.chargedAmountMinor >= tx.grossAmountMinor;
  const currencyMatched = verified.currency.toUpperCase() === tx.currency.toUpperCase();
  const referenceMatched = verified.txRef === tx.txRef;

  if (verified.status === 'successful' && (!amountMatched || !currencyMatched || !referenceMatched)) {
    const mismatchReason = 'Verified Paystack amount, currency, or reference mismatch.';
    await db
      .update(vaultContributionTransactions)
      .set({
        status: 'failed',
        verificationSource: verified.verificationSource,
        failureReason: mismatchReason,
        rawVerificationPayload: verified.rawPayload,
        updatedAt: new Date(),
      })
      .where(eq(vaultContributionTransactions.id, tx.id));
    await writeFinancialAuditLog({
      actorUid: input.actorUid ?? null,
      actorRole: input.actorRole,
      action: 'vault_contribution_verification_mismatch',
      entityType: 'vault_contribution_transaction',
      entityId: tx.id,
      environment: tx.environment === 'live' ? 'live' : 'test',
      details: {
        txRef: tx.txRef,
        expectedAmountMinor: tx.grossAmountMinor,
        chargedAmountMinor: verified.chargedAmountMinor,
        expectedCurrency: tx.currency,
        verifiedCurrency: verified.currency,
      },
    });
    return {
      status: 'failed',
      alreadyFinalized: false,
      contributionId: null,
      campaignSlug: campaign.slug,
      failureReason: mismatchReason,
    };
  }

  if (verified.status !== 'successful') {
    await db
      .update(vaultContributionTransactions)
      .set({
        status: verified.status,
        providerTransactionId: verified.providerTransactionId ?? tx.providerTransactionId,
        verificationSource: verified.verificationSource,
        failureReason: verified.failureReason ?? null,
        rawVerificationPayload: verified.rawPayload,
        updatedAt: new Date(),
      })
      .where(eq(vaultContributionTransactions.id, tx.id));
    return {
      status: verified.status,
      alreadyFinalized: false,
      contributionId: null,
      campaignSlug: campaign.slug,
      failureReason: verified.failureReason ?? null,
    };
  }

  // Recompute breakdown using actual provider processing fee if returned
  const finalBreakdown = calculateFinancialBreakdown({
    grossAmountMinor: tx.grossAmountMinor,
    commissionBps: tx.commissionBpsApplied,
    taxRateBps: 0,
    processingFeeMinor: verified.processingFeeMinor || tx.processingFeeMinor,
  });

  // Compute pre-contribution percent funded for milestone crossing detection
  const beforeFinMap = await computeCampaignFinancialsBatch([
    { id: campaign.id, fundingTargetMinor: campaign.fundingTargetMinor },
  ]);
  const beforePct = beforeFinMap.get(campaign.id)?.percentFunded ?? 0;

  const contribId = `vcon-${crypto.randomUUID()}`;
  const now = new Date();

  await db.transaction(async (trx) => {
    await trx
      .update(vaultContributionTransactions)
      .set({
        status: 'successful',
        providerTransactionId: verified.providerTransactionId ?? tx.providerTransactionId,
        processingFeeMinor: finalBreakdown.processingFeeMinor,
        platformCommissionMinor: finalBreakdown.platformCommissionMinor,
        netCampaignMinor: finalBreakdown.writerNetMinor,
        verificationSource: verified.verificationSource,
        failureReason: null,
        verifiedAt: now,
        rawVerificationPayload: verified.rawPayload,
        updatedAt: now,
      })
      .where(eq(vaultContributionTransactions.id, tx.id));

    await trx
      .insert(vaultContributions)
      .values({
        id: contribId,
        transactionId: tx.id,
        txRef: tx.txRef,
        campaignId: tx.campaignId,
        contributorUid: tx.contributorUid,
        writerUid: tx.writerUid,
        rewardId: tx.rewardId,
        currency: tx.currency,
        minorUnits: tx.minorUnits,
        amountMinor: finalBreakdown.grossAmountMinor,
        processingFeeMinor: finalBreakdown.processingFeeMinor,
        platformCommissionMinor: finalBreakdown.platformCommissionMinor,
        netAmountMinor: finalBreakdown.writerNetMinor,
        isAnonymous: tx.isAnonymous,
        publicDisplayName: tx.publicDisplayName,
        supporterMessage: tx.supporterMessage,
        consentShareEmail: tx.consentShareEmail,
        status: 'completed',
        environment: tx.environment,
        isTest: tx.isTest,
        contributedAt: now,
        updatedAt: now,
      })
      .onConflictDoNothing({ target: vaultContributions.transactionId });
  });

  await writeFinancialAuditLog({
    actorUid: input.actorUid ?? tx.contributorUid ?? null,
    actorRole: input.actorRole,
    action: 'vault_contribution_verified',
    entityType: 'vault_contribution',
    entityId: contribId,
    environment: tx.environment === 'live' ? 'live' : 'test',
    details: {
      txRef: tx.txRef,
      campaignId: campaign.id,
      grossAmountMinor: finalBreakdown.grossAmountMinor,
      processingFeeMinor: finalBreakdown.processingFeeMinor,
      platformCommissionMinor: finalBreakdown.platformCommissionMinor,
      netCampaignMinor: finalBreakdown.writerNetMinor,
      verificationSource: verified.verificationSource,
    },
  });

  // Notify writer of verified contribution (respecting anonymity)
  const validActorUid = tx.contributorUid || campaign.writerUid;
  const amountLabel = formatMoneyMinor(finalBreakdown.grossAmountMinor, tx.currency, tx.minorUnits);
  const supporterLabel = tx.isAnonymous ? 'An anonymous supporter' : tx.publicDisplayName;

  if (campaign.writerUid) {
    await createNotificationIfAllowed({
      recipientUid: campaign.writerUid,
      actorUid: validActorUid,
      type: 'book_vault',
      vaultCampaignId: campaign.id,
      dedupeKey: `vault-contrib:${tx.txRef}`,
      message: `${supporterLabel} contributed ${amountLabel} to "${campaign.title}".`,
      allowSelf: tx.contributorUid === campaign.writerUid,
    });

    // Check funding milestones: 25%, 50%, 75%, 100%
    const afterFinMap = await computeCampaignFinancialsBatch([
      { id: campaign.id, fundingTargetMinor: campaign.fundingTargetMinor },
    ]);
    const afterPct = afterFinMap.get(campaign.id)?.percentFunded ?? beforePct;
    for (const milestone of [25, 50, 75, 100]) {
      if (beforePct < milestone && afterPct >= milestone) {
        await createNotificationIfAllowed({
          recipientUid: campaign.writerUid,
          actorUid: validActorUid,
          type: 'book_vault',
          vaultCampaignId: campaign.id,
          dedupeKey: `vault-milestone:${campaign.id}:${milestone}`,
          message: `Milestone reached! "${campaign.title}" is now ${afterPct}% funded (${milestone}% milestone crossed).`,
          allowSelf: true,
        });
      }
    }
  }

  return {
    status: 'successful',
    alreadyFinalized: false,
    contributionId: contribId,
    campaignSlug: campaign.slug,
    failureReason: null,
  };
}

/**
 * Shared Paystack Webhook Handler Hook for Book Vault contributions.
 * Invoked by processPaystackWebhook() in monetizationRepository.ts whenever a verified
 * HMAC-SHA512 Paystack webhook event references a vault_contribution_transactions txRef.
 */
export async function handleVaultPaystackWebhookEvent(
  parsed: ParsedWebhookEvent,
): Promise<{ handled: boolean; result: string }> {
  if (!parsed.txRef) return { handled: false, result: 'no_tx_ref' };

  const txRows = await db
    .select()
    .from(vaultContributionTransactions)
    .where(eq(vaultContributionTransactions.txRef, parsed.txRef))
    .limit(1);
  const tx = txRows[0];
  if (!tx) return { handled: false, result: 'tx_ref_not_found' };

  const evt = parsed.eventType.toLowerCase();

  if (evt === 'refund.processed') {
    const existingRefund = await db
      .select()
      .from(vaultRefundsReversals)
      .where(eq(vaultRefundsReversals.transactionId, tx.id))
      .limit(1);
    if (existingRefund[0]?.status === 'processed') {
      return { handled: true, result: 'vault_idempotent_refund_processed' };
    }
    await adminProcessVaultRefund('system-webhook', {
      refundId: existingRefund[0]?.id,
      transactionId: existingRefund[0] ? undefined : tx.id,
      kind: 'refund',
      reason: existingRefund[0]?.reason ?? 'Confirmed via Paystack refund.processed webhook',
      decision: 'processed',
      adminNote: 'Synced from Paystack refund.processed webhook',
      providerRefundRef: parsed.providerTransactionId ?? undefined,
      skipProviderRefundApi: true,
    });
    return { handled: true, result: 'vault_refund_processed_synced' };
  }

  if (evt === 'charge.dispute.create') {
    const existingDispute = await db
      .select()
      .from(vaultRefundsReversals)
      .where(
        and(
          eq(vaultRefundsReversals.transactionId, tx.id),
          eq(vaultRefundsReversals.kind, 'dispute'),
        ),
      )
      .limit(1);
    if (existingDispute.length === 0 && tx.status === 'successful') {
      await adminProcessVaultRefund('system-webhook', {
        transactionId: tx.id,
        kind: 'dispute',
        reason: 'Paystack charge.dispute.create webhook notification',
        decision: 'processed',
        adminNote: 'Automatically placed on dispute reversal from Paystack webhook',
        skipProviderRefundApi: true,
      });
      return { handled: true, result: 'vault_dispute_recorded' };
    }
    return { handled: true, result: 'vault_dispute_already_recorded' };
  }

  // Standard charge.success / charge.failed -> server-side re-verify idempotently
  const adapter = getPaymentProvider(tx.providerCode);
  const runtime = adapter.getRuntimeStatus();
  const simulatedOutcome =
    !runtime.apiConfigured && tx.isTest
      ? parsed.status === 'successful'
        ? 'successful'
        : parsed.status === 'cancelled'
          ? 'cancelled'
          : 'failed'
      : undefined;

  const verifyRes = await verifyAndFinalizeVaultContribution({
    txRef: parsed.txRef,
    providerTransactionId: parsed.providerTransactionId,
    actorRole: 'webhook',
    simulatedOutcome,
  });

  return {
    handled: true,
    result: verifyRes.alreadyFinalized
      ? `vault_idempotent_${verifyRes.status}`
      : `vault_verified_${verifyRes.status}`,
  };
}

export async function listReaderVaultActivity(userUid: string): Promise<{
  savedCampaigns: VaultCampaignSummary[];
  contributions: VaultReaderContributionItem[];
}> {
  await ensureVaultDefaults();

  const [saveRows, contribRows, txRows] = await Promise.all([
    db
      .select({ campaignId: vaultCampaignSaves.campaignId })
      .from(vaultCampaignSaves)
      .where(eq(vaultCampaignSaves.userUid, userUid))
      .orderBy(desc(vaultCampaignSaves.createdAt)),
    db
      .select()
      .from(vaultContributions)
      .where(eq(vaultContributions.contributorUid, userUid))
      .orderBy(desc(vaultContributions.contributedAt)),
    db
      .select()
      .from(vaultContributionTransactions)
      .where(eq(vaultContributionTransactions.contributorUid, userUid))
      .orderBy(desc(vaultContributionTransactions.createdAt))
      .limit(60),
  ]);

  const savedCampaignIds = saveRows.map((s) => s.campaignId);
  const allCampaignIds = Array.from(
    new Set([
      ...savedCampaignIds,
      ...contribRows.map((c) => c.campaignId),
      ...txRows.map((t) => t.campaignId),
    ]),
  );

  const [campaignRows, rewardRows, refundRows] = await Promise.all([
    allCampaignIds.length > 0
      ? db.select().from(vaultCampaigns).where(inArray(vaultCampaigns.id, allCampaignIds))
      : Promise.resolve([]),
    contribRows.some((c) => c.rewardId)
      ? db
          .select()
          .from(vaultCampaignRewards)
          .where(
            inArray(
              vaultCampaignRewards.id,
              contribRows.map((c) => c.rewardId).filter((id): id is string => Boolean(id)),
            ),
          )
      : Promise.resolve([]),
    contribRows.length > 0
      ? db
          .select()
          .from(vaultRefundsReversals)
          .where(
            inArray(
              vaultRefundsReversals.contributionId,
              contribRows.map((c) => c.id),
            ),
          )
          .orderBy(desc(vaultRefundsReversals.createdAt))
      : Promise.resolve([]),
  ]);

  const writerUids = Array.from(new Set(campaignRows.map((c) => c.writerUid)));
  const writerRows =
    writerUids.length > 0
      ? await db
          .select({ uid: users.uid, displayName: users.displayName, handle: users.handle })
          .from(users)
          .where(inArray(users.uid, writerUids))
      : [];
  const writerMap = new Map(writerRows.map((w) => [w.uid, w]));
  const campaignMap = new Map(campaignRows.map((c) => [c.id, c]));
  const rewardMap = new Map(rewardRows.map((r) => [r.id, r.title]));
  const refundByContrib = new Map<string, RefundStatus>();
  for (const r of refundRows) {
    if (r.contributionId && !refundByContrib.has(r.contributionId)) {
      refundByContrib.set(r.contributionId, r.status as RefundStatus);
    }
  }

  const savedRowsOrdered = savedCampaignIds
    .map((id) => campaignMap.get(id))
    .filter((c): c is typeof vaultCampaigns.$inferSelect => Boolean(c));
  const savedCampaigns = await hydrateCampaignSummaries(savedRowsOrdered, userUid);

  const txById = new Map(txRows.map((t) => [t.id, t]));
  const contribByTxId = new Set(contribRows.map((c) => c.transactionId));

  const contributions: VaultReaderContributionItem[] = contribRows.map((c) => {
    const cmp = campaignMap.get(c.campaignId);
    const writer = cmp ? writerMap.get(cmp.writerUid) : undefined;
    const tx = txById.get(c.transactionId);
    return {
      id: c.id,
      transactionId: c.transactionId,
      txRef: c.txRef,
      campaignId: c.campaignId,
      campaignSlug: cmp?.slug ?? '',
      campaignTitle: cmp?.title ?? 'Book Vault Campaign',
      campaignStatus: (cmp?.status ?? 'published') as VaultCampaignStatus,
      writerName: writer?.displayName ?? 'Writer',
      writerHandle: writer?.handle ?? 'writer',
      currency: c.currency,
      minorUnits: c.minorUnits,
      amountMinor: c.amountMinor,
      isAnonymous: c.isAnonymous,
      supporterMessage: c.supporterMessage,
      rewardTitle: c.rewardId ? rewardMap.get(c.rewardId) ?? null : null,
      paymentStatus: (tx?.status ?? 'successful') as PaymentTransactionStatus,
      contributionStatus: c.status as 'completed' | 'refunded' | 'disputed',
      refundStatus: refundByContrib.get(c.id) ?? null,
      environment: c.environment === 'live' ? 'live' : 'test',
      isTest: c.isTest,
      contributedAt: formatDateLabel(c.contributedAt),
    };
  });

  // Include unverified/pending/failed attempts separately with contributionStatus = 'none'
  for (const tx of txRows) {
    if (contribByTxId.has(tx.id)) continue;
    const cmp = campaignMap.get(tx.campaignId);
    const writer = cmp ? writerMap.get(cmp.writerUid) : undefined;
    contributions.push({
      id: `attempt-${tx.id}`,
      transactionId: tx.id,
      txRef: tx.txRef,
      campaignId: tx.campaignId,
      campaignSlug: cmp?.slug ?? '',
      campaignTitle: cmp?.title ?? 'Book Vault Campaign',
      campaignStatus: (cmp?.status ?? 'published') as VaultCampaignStatus,
      writerName: writer?.displayName ?? 'Writer',
      writerHandle: writer?.handle ?? 'writer',
      currency: tx.currency,
      minorUnits: tx.minorUnits,
      amountMinor: tx.grossAmountMinor,
      isAnonymous: tx.isAnonymous,
      supporterMessage: tx.supporterMessage,
      rewardTitle: null,
      paymentStatus: tx.status as PaymentTransactionStatus,
      contributionStatus: 'none',
      refundStatus: null,
      environment: tx.environment === 'live' ? 'live' : 'test',
      isTest: tx.isTest,
      contributedAt: formatDateLabel(tx.createdAt),
    });
  }

  return { savedCampaigns, contributions };
}

export async function requestVaultContributionRefund(
  contributorUid: string,
  contributionId: string,
  reason: string,
): Promise<VaultRefundItem> {
  const cleanReason = reason.trim().slice(0, 500);
  if (cleanReason.length < 5) {
    throw new AppError(400, 'Please provide a brief reason for your refund request.');
  }

  const rows = await db
    .select()
    .from(vaultContributions)
    .where(eq(vaultContributions.id, contributionId))
    .limit(1);
  const contrib = rows[0];
  if (!contrib) throw new AppError(404, 'Contribution record not found.');
  if (contrib.contributorUid !== contributorUid) {
    throw new AppError(403, 'You can only request refunds for your own contributions.');
  }
  if (contrib.status !== 'completed') {
    throw new AppError(400, `Cannot request a refund for a contribution in "${contrib.status}" status.`);
  }

  const existing = await db
    .select({ id: vaultRefundsReversals.id })
    .from(vaultRefundsReversals)
    .where(
      and(
        eq(vaultRefundsReversals.contributionId, contrib.id),
        inArray(vaultRefundsReversals.status, ['requested', 'under_review', 'approved', 'processed']),
      ),
    )
    .limit(1);
  if (existing.length > 0) {
    throw new AppError(409, 'A refund request already exists for this contribution.');
  }

  const refundId = `vref-${crypto.randomUUID()}`;
  const [created] = await db
    .insert(vaultRefundsReversals)
    .values({
      id: refundId,
      transactionId: contrib.transactionId,
      contributionId: contrib.id,
      campaignId: contrib.campaignId,
      contributorUid,
      writerUid: contrib.writerUid,
      kind: 'refund',
      reason: cleanReason,
      currency: contrib.currency,
      minorUnits: contrib.minorUnits,
      amountMinor: contrib.amountMinor,
      status: 'requested',
      requestedByUid: contributorUid,
    })
    .returning();

  await writeFinancialAuditLog({
    actorUid: contributorUid,
    actorRole: 'user',
    action: 'vault_refund_requested',
    entityType: 'vault_refund_reversal',
    entityId: refundId,
    environment: contrib.environment === 'live' ? 'live' : 'test',
    details: {
      contributionId: contrib.id,
      campaignId: contrib.campaignId,
      currency: contrib.currency,
      amountMinor: contrib.amountMinor,
      reason: cleanReason,
    },
  });

  return {
    id: created.id,
    transactionId: created.transactionId,
    txRef: contrib.txRef,
    contributionId: created.contributionId,
    campaignId: created.campaignId,
    kind: 'refund',
    reason: created.reason,
    currency: created.currency,
    minorUnits: created.minorUnits,
    amountMinor: created.amountMinor,
    status: created.status as RefundStatus,
    providerRefundRef: created.providerRefundRef,
    adminNote: created.adminNote,
    processedAt: null,
    createdAt: formatDateLabel(created.createdAt),
  };
}

// ============================================================================
// ADMIN BOOK VAULT MANAGEMENT & FINANCIAL REPORTING (requireAdmin)
// ============================================================================

export async function getAdminVaultDashboard(filters?: {
  status?: string;
  flaggedOnly?: boolean;
  q?: string;
}) {
  await ensureVaultDefaults();

  const [
    allCampaignRows,
    reportRows,
    txRows,
    refundRows,
    disbRows,
    categories,
    fundingConfig,
    auditRows,
    allContribs,
  ] = await Promise.all([
    db.select().from(vaultCampaigns).orderBy(desc(vaultCampaigns.updatedAt)).limit(200),
    db.select().from(vaultCampaignReports).orderBy(desc(vaultCampaignReports.createdAt)).limit(100),
    db
      .select()
      .from(vaultContributionTransactions)
      .orderBy(desc(vaultContributionTransactions.createdAt))
      .limit(120),
    db
      .select()
      .from(vaultRefundsReversals)
      .orderBy(desc(vaultRefundsReversals.createdAt))
      .limit(100),
    db
      .select()
      .from(vaultDisbursementRequests)
      .orderBy(desc(vaultDisbursementRequests.createdAt))
      .limit(100),
    listVaultCategories(false),
    getActiveVaultFundingConfig(),
    db
      .select()
      .from(financialAuditLogs)
      .where(sql`${financialAuditLogs.entityType} LIKE 'vault_%'`)
      .orderBy(desc(financialAuditLogs.createdAt))
      .limit(80),
    db.select().from(vaultContributions),
  ]);

  const hydratedCampaigns = await hydrateCampaignSummaries(allCampaignRows);
  const campaignById = new Map(hydratedCampaigns.map((c) => [c.id, c]));

  // Detect duplicate normalized titles across campaigns for admin review safety
  const titleCounts = new Map<string, number>();
  for (const c of hydratedCampaigns) {
    const key = c.title.trim().toLowerCase();
    titleCounts.set(key, (titleCounts.get(key) ?? 0) + 1);
  }

  let filteredCampaigns = hydratedCampaigns.map((c) => ({
    ...c,
    hasDuplicateTitleWarning: (titleCounts.get(c.title.trim().toLowerCase()) ?? 0) > 1,
  }));

  if (filters?.status && filters.status !== 'all') {
    if (filters.status === 'pending_review') {
      filteredCampaigns = filteredCampaigns.filter(
        (c) => c.status === 'submitted' || c.status === 'under_review',
      );
    } else {
      filteredCampaigns = filteredCampaigns.filter((c) => c.status === filters.status);
    }
  }
  if (filters?.flaggedOnly) {
    filteredCampaigns = filteredCampaigns.filter((c) => c.isFlaggedSuspicious);
  }
  if (filters?.q?.trim()) {
    const q = filters.q.trim().toLowerCase();
    filteredCampaigns = filteredCampaigns.filter(
      (c) =>
        c.title.toLowerCase().includes(q) ||
        c.slug.toLowerCase().includes(q) ||
        (c.writer?.displayName ?? '').toLowerCase().includes(q),
    );
  }

  // Per-currency financial reports (strictly separate per currency — no invented FX totals)
  const currencyReportMap = new Map<string, VaultAdminCurrencyReport>();
  const ensureCurrencyBucket = (currency: string, minorUnits: number) => {
    const curr = currency.toUpperCase();
    if (!currencyReportMap.has(curr)) {
      currencyReportMap.set(curr, {
        currency: curr,
        minorUnits,
        campaignsCount: 0,
        contributionsCount: 0,
        grossRaisedMinor: 0,
        processingFeesMinor: 0,
        platformCommissionMinor: 0,
        refundedMinor: 0,
        netCampaignFundsMinor: 0,
        pendingFundsMinor: 0,
        disbursedMinor: 0,
      });
    }
    return currencyReportMap.get(curr)!;
  };

  for (const c of hydratedCampaigns) {
    const b = ensureCurrencyBucket(c.currency, c.minorUnits);
    b.campaignsCount += 1;
    b.pendingFundsMinor += c.financials.pendingFundsMinor;
    b.disbursedMinor += c.financials.disbursedMinor;
  }

  for (const con of allContribs) {
    const b = ensureCurrencyBucket(con.currency, con.minorUnits);
    if (con.status === 'completed') {
      b.contributionsCount += 1;
      b.grossRaisedMinor += con.amountMinor;
      b.processingFeesMinor += con.processingFeeMinor;
      b.platformCommissionMinor += con.platformCommissionMinor;
      b.netCampaignFundsMinor += con.netAmountMinor;
    } else if (con.status === 'refunded' || con.status === 'disputed') {
      b.refundedMinor += con.amountMinor;
    }
  }

  const userUids = Array.from(
    new Set(
      [
        ...reportRows.map((r) => r.reporterUid),
        ...disbRows.map((d) => d.writerUid),
      ].filter((id): id is string => Boolean(id)),
    ),
  );
  const userRows =
    userUids.length > 0
      ? await db
          .select({ uid: users.uid, displayName: users.displayName, handle: users.handle })
          .from(users)
          .where(inArray(users.uid, userUids))
      : [];
  const userMap = new Map(userRows.map((u) => [u.uid, u]));
  const txMap = new Map(txRows.map((t) => [t.id, t]));

  const reports: VaultReportItem[] = reportRows.map((r) => {
    const cmp = campaignById.get(r.campaignId);
    const rep = r.reporterUid ? userMap.get(r.reporterUid) : undefined;
    return {
      id: r.id,
      campaignId: r.campaignId,
      campaignTitle: cmp?.title ?? 'Unknown Campaign',
      campaignSlug: cmp?.slug ?? '',
      campaignStatus: (cmp?.status ?? 'draft') as VaultCampaignStatus,
      reporterHandle: rep?.handle ?? null,
      reason: r.reason,
      details: r.details,
      status: r.status as VaultReportStatus,
      adminNote: r.adminNote,
      createdAt: formatDateLabel(r.createdAt),
    };
  });

  const transactions = txRows.map((t) => {
    const cmp = campaignById.get(t.campaignId);
    return {
      id: t.id,
      txRef: t.txRef,
      campaignId: t.campaignId,
      campaignTitle: cmp?.title ?? 'Unknown Campaign',
      campaignSlug: cmp?.slug ?? '',
      contributorEmail: t.contributorEmailSnapshot,
      publicDisplayName: t.isAnonymous ? 'Anonymous Supporter' : t.publicDisplayName,
      isAnonymous: t.isAnonymous,
      providerCode: t.providerCode,
      providerTransactionId: t.providerTransactionId,
      environment: (t.environment === 'live' ? 'live' : 'test') as PaymentEnvironment,
      isTest: t.isTest,
      countryCode: t.countryCode,
      currency: t.currency,
      minorUnits: t.minorUnits,
      grossAmountMinor: t.grossAmountMinor,
      processingFeeMinor: t.processingFeeMinor,
      platformCommissionMinor: t.platformCommissionMinor,
      netCampaignMinor: t.netCampaignMinor,
      status: t.status as PaymentTransactionStatus,
      verificationSource: t.verificationSource,
      failureReason: t.failureReason,
      verifiedAt: t.verifiedAt ? formatDateLabel(t.verifiedAt) : null,
      createdAt: formatDateLabel(t.createdAt),
    };
  });

  const refunds: VaultRefundItem[] = refundRows.map((r) => {
    const cmp = campaignById.get(r.campaignId);
    const tx = txMap.get(r.transactionId);
    return {
      id: r.id,
      transactionId: r.transactionId,
      txRef: tx?.txRef,
      contributionId: r.contributionId,
      campaignId: r.campaignId,
      campaignTitle: cmp?.title ?? 'Unknown Campaign',
      contributorEmail: tx?.contributorEmailSnapshot,
      kind: r.kind as 'refund' | 'reversal' | 'dispute',
      reason: r.reason,
      currency: r.currency,
      minorUnits: r.minorUnits,
      amountMinor: r.amountMinor,
      status: r.status as RefundStatus,
      providerRefundRef: r.providerRefundRef,
      adminNote: r.adminNote,
      processedAt: r.processedAt ? formatDateLabel(r.processedAt) : null,
      createdAt: formatDateLabel(r.createdAt),
    };
  });

  const disbursements: VaultDisbursementItem[] = disbRows.map((d) => {
    const cmp = campaignById.get(d.campaignId);
    const wr = d.writerUid ? userMap.get(d.writerUid) : undefined;
    return {
      id: d.id,
      campaignId: d.campaignId,
      campaignTitle: cmp?.title ?? 'Unknown Campaign',
      campaignSlug: cmp?.slug ?? '',
      writerUid: d.writerUid,
      writerName: wr?.displayName ?? cmp?.writer?.displayName ?? 'Writer',
      writerHandle: wr?.handle ?? cmp?.writer?.handle ?? 'writer',
      countryCode: d.countryCode,
      currency: d.currency,
      minorUnits: d.minorUnits,
      amountMinor: d.amountMinor,
      destinationSummary: d.destinationSummary,
      status: d.status as VaultDisbursementStatus,
      executionMode: d.executionMode,
      providerReference: d.providerReference,
      writerNote: d.writerNote,
      adminNote: d.adminNote,
      failureReason: d.failureReason,
      createdAt: formatDateLabel(d.createdAt),
      reviewedAt: d.reviewedAt ? formatDateLabel(d.reviewedAt) : null,
      disbursedAt: d.disbursedAt ? formatDateLabel(d.disbursedAt) : null,
    };
  });

  return {
    campaigns: filteredCampaigns,
    allCampaignCounts: {
      total: hydratedCampaigns.length,
      pendingReview: hydratedCampaigns.filter(
        (c) => c.status === 'submitted' || c.status === 'under_review',
      ).length,
      revisionRequested: hydratedCampaigns.filter((c) => c.status === 'revision_requested').length,
      approved: hydratedCampaigns.filter((c) => c.status === 'approved').length,
      published: hydratedCampaigns.filter((c) => c.status === 'published').length,
      rejected: hydratedCampaigns.filter((c) => c.status === 'rejected').length,
      flagged: hydratedCampaigns.filter((c) => c.isFlaggedSuspicious).length,
      openReports: reports.filter((r) => r.status === 'open' || r.status === 'reviewing').length,
      pendingDisbursements: disbursements.filter(
        (d) => d.status === 'requested' || d.status === 'under_review' || d.status === 'approved',
      ).length,
      pendingRefunds: refunds.filter(
        (r) => r.status === 'requested' || r.status === 'under_review' || r.status === 'approved',
      ).length,
    },
    currencyReports: Array.from(currencyReportMap.values()),
    reports,
    transactions,
    refunds,
    disbursements,
    categories,
    fundingConfig,
    auditLogs: auditRows.map((a) => ({
      id: a.id,
      actorUid: a.actorUid,
      actorRole: a.actorRole,
      action: a.action,
      entityType: a.entityType,
      entityId: a.entityId,
      environment: a.environment,
      details: a.details,
      createdAt: formatDateLabel(a.createdAt),
    })),
  };
}

export async function getAdminVaultCampaignDetail(campaignId: string): Promise<VaultCampaignDetail> {
  return getVaultCampaignDetail({
    slugOrId: campaignId,
    viewerRole: 'admin',
    recordView: false,
  });
}

export async function adminReviewVaultCampaign(
  adminUid: string,
  campaignId: string,
  input: {
    status?: VaultCampaignStatus;
    reviewFeedback?: string;
    isFeatured?: boolean;
    isFlaggedSuspicious?: boolean;
    suspiciousReason?: string | null;
    actorRole?: 'admin' | 'super_admin';
  },
): Promise<VaultCampaignDetail> {
  const rows = await db
    .select()
    .from(vaultCampaigns)
    .where(eq(vaultCampaigns.id, campaignId))
    .limit(1);
  const campaign = rows[0];
  if (!campaign) throw new AppError(404, 'Campaign not found.');

  const now = new Date();
  const effectiveActorRole = input.actorRole === 'super_admin' ? 'super_admin' : 'admin';
  const nextStatus: VaultCampaignStatus =
    input.status && VALID_CAMPAIGN_STATUSES.has(input.status)
      ? input.status
      : (campaign.status as VaultCampaignStatus);

  const feedback =
    typeof input.reviewFeedback === 'string'
      ? input.reviewFeedback.trim().slice(0, 1500)
      : campaign.reviewFeedback;

  if (
    (nextStatus === 'rejected' || nextStatus === 'revision_requested' || nextStatus === 'draft') &&
    input.status &&
    !feedback
  ) {
    throw new AppError(
      400,
      'Please provide a clear review reason or requested changes before rejecting or requesting revisions.',
    );
  }

  const patch: Partial<typeof vaultCampaigns.$inferInsert> = {
    status: nextStatus,
    reviewFeedback: feedback ?? null,
    updatedAt: now,
  };

  if (typeof input.isFeatured === 'boolean') {
    patch.isFeatured = input.isFeatured;
  }
  if (typeof input.isFlaggedSuspicious === 'boolean') {
    patch.isFlaggedSuspicious = input.isFlaggedSuspicious;
    patch.suspiciousReason = input.isFlaggedSuspicious
      ? String(input.suspiciousReason ?? '').trim().slice(0, 500) || 'Flagged by administrator'
      : null;
  }

  if (nextStatus === 'approved' && !campaign.approvedAt) {
    patch.approvedAt = now;
  }
  if (nextStatus === 'published') {
    if (!campaign.approvedAt) patch.approvedAt = now;
    if (!campaign.publishedAt) patch.publishedAt = now;
  }
  if (nextStatus === 'completed' && !campaign.completedAt) {
    patch.completedAt = now;
  }
  if (nextStatus === 'cancelled' && !campaign.cancelledAt) {
    patch.cancelledAt = now;
  }

  await db.update(vaultCampaigns).set(patch).where(eq(vaultCampaigns.id, campaignId));

  if (nextStatus !== campaign.status || feedback) {
    await db.insert(vaultCampaignStatusHistory).values({
      id: `vsh-${crypto.randomUUID()}`,
      campaignId,
      fromStatus: campaign.status,
      toStatus: nextStatus,
      actorUid: adminUid,
      actorRole: effectiveActorRole,
      note: feedback || `Status changed to ${nextStatus}`,
    });
  }

  await writeFinancialAuditLog({
    actorUid: adminUid,
    actorRole: 'admin',
    action: 'vault_campaign_admin_reviewed',
    entityType: 'vault_campaign',
    entityId: campaignId,
    details: {
      fromStatus: campaign.status,
      toStatus: nextStatus,
      actorRole: effectiveActorRole,
      isFeatured: patch.isFeatured,
      isFlaggedSuspicious: patch.isFlaggedSuspicious,
      feedback,
    },
  });

  // Notify writer of review outcome
  if (nextStatus !== campaign.status) {
    const statusLabelMap: Record<VaultCampaignStatus, string> = {
      draft: 'returned your Book Vault campaign to draft',
      submitted: 'marked as submitted',
      under_review: 'placed your Book Vault campaign under review',
      approved: 'approved your Book Vault campaign',
      published: 'approved and published your Book Vault campaign',
      revision_requested: 'requested changes on your Book Vault campaign',
      paused: 'paused your Book Vault campaign',
      completed: 'marked your Book Vault campaign as completed',
      cancelled: 'cancelled your Book Vault campaign',
      rejected: 'rejected your Book Vault campaign',
    };
    const msg = `${statusLabelMap[nextStatus]} "${campaign.title}"${feedback ? ` — ${feedback}` : ''}.`;
    await createNotificationIfAllowed({
      recipientUid: campaign.writerUid,
      actorUid: adminUid,
      type: 'book_vault',
      vaultCampaignId: campaignId,
      dedupeKey: `vault-status:${campaignId}:${nextStatus}:${now.getTime()}`,
      message: msg,
      allowSelf: true,
    });

    // Notify supporters if campaign is completed or cancelled
    if (nextStatus === 'cancelled' || nextStatus === 'completed') {
      const supRows = await db
        .select({ uid: vaultContributions.contributorUid })
        .from(vaultContributions)
        .where(eq(vaultContributions.campaignId, campaignId));
      const uniqueSups = Array.from(
        new Set(supRows.map((s) => s.uid).filter((u): u is string => Boolean(u) && u !== campaign.writerUid)),
      );
      for (const uid of uniqueSups) {
        await createNotificationIfAllowed({
          recipientUid: uid,
          actorUid: adminUid,
          type: 'book_vault',
          vaultCampaignId: campaignId,
          dedupeKey: `vault-sup-status:${campaignId}:${nextStatus}:${uid}`,
          message:
            nextStatus === 'cancelled'
              ? `Campaign "${campaign.title}" has been cancelled. Review your Library for refund eligibility.`
              : `Campaign "${campaign.title}" has completed its funding period.`,
          allowSelf: true,
        });
      }
    }
  }

  return getVaultCampaignDetail({
    slugOrId: campaignId,
    viewerUid: adminUid,
    viewerRole: 'admin',
    recordView: false,
  });
}

export async function adminReviewVaultReport(
  adminUid: string,
  reportId: string,
  input: { status: VaultReportStatus; adminNote?: string },
) {
  const allowed = new Set<VaultReportStatus>(['open', 'reviewing', 'resolved', 'dismissed']);
  if (!allowed.has(input.status)) {
    throw new AppError(400, 'Invalid report status.');
  }

  const rows = await db
    .select()
    .from(vaultCampaignReports)
    .where(eq(vaultCampaignReports.id, reportId))
    .limit(1);
  if (!rows[0]) throw new AppError(404, 'Campaign report not found.');

  await db
    .update(vaultCampaignReports)
    .set({
      status: input.status,
      reviewedByUid: adminUid,
      adminNote: input.adminNote?.trim().slice(0, 1000) || rows[0].adminNote,
      updatedAt: new Date(),
    })
    .where(eq(vaultCampaignReports.id, reportId));

  await writeFinancialAuditLog({
    actorUid: adminUid,
    actorRole: 'admin',
    action: 'vault_report_reviewed',
    entityType: 'vault_campaign_report',
    entityId: reportId,
    details: { status: input.status, adminNote: input.adminNote },
  });

  return { id: reportId, status: input.status };
}

export async function adminProcessVaultRefund(
  adminUid: string,
  input: {
    refundId?: string;
    transactionId?: string;
    kind?: 'refund' | 'reversal' | 'dispute';
    reason?: string;
    decision: 'under_review' | 'approved' | 'processed' | 'rejected';
    adminNote?: string;
    providerRefundRef?: string;
    skipProviderRefundApi?: boolean;
  },
): Promise<VaultRefundItem> {
  let refundRow: typeof vaultRefundsReversals.$inferSelect | undefined;

  if (input.refundId) {
    const r = await db
      .select()
      .from(vaultRefundsReversals)
      .where(eq(vaultRefundsReversals.id, input.refundId))
      .limit(1);
    refundRow = r[0];
    if (!refundRow) throw new AppError(404, 'Vault refund request not found.');
  } else if (input.transactionId) {
    const txRows = await db
      .select()
      .from(vaultContributionTransactions)
      .where(eq(vaultContributionTransactions.id, input.transactionId))
      .limit(1);
    const tx = txRows[0];
    if (!tx) throw new AppError(404, 'Contribution transaction not found.');
    const contribRows = await db
      .select()
      .from(vaultContributions)
      .where(eq(vaultContributions.transactionId, tx.id))
      .limit(1);
    const contrib = contribRows[0];
    const newId = `vref-${crypto.randomUUID()}`;
    const [inserted] = await db
      .insert(vaultRefundsReversals)
      .values({
        id: newId,
        transactionId: tx.id,
        contributionId: contrib?.id ?? null,
        campaignId: tx.campaignId,
        contributorUid: tx.contributorUid,
        writerUid: tx.writerUid,
        kind: input.kind ?? 'refund',
        reason: input.reason?.trim() || 'Admin-initiated refund/reversal',
        currency: tx.currency,
        minorUnits: tx.minorUnits,
        amountMinor: tx.grossAmountMinor,
        status: 'under_review',
        requestedByUid: adminUid === 'system-webhook' ? null : adminUid,
      })
      .returning();
    refundRow = inserted;
  } else {
    throw new AppError(400, 'Either refundId or transactionId is required.');
  }

  if (refundRow.status === 'processed') {
    return {
      id: refundRow.id,
      transactionId: refundRow.transactionId,
      contributionId: refundRow.contributionId,
      campaignId: refundRow.campaignId,
      kind: refundRow.kind as 'refund' | 'reversal' | 'dispute',
      reason: refundRow.reason,
      currency: refundRow.currency,
      minorUnits: refundRow.minorUnits,
      amountMinor: refundRow.amountMinor,
      status: 'processed',
      providerRefundRef: refundRow.providerRefundRef,
      adminNote: refundRow.adminNote,
      processedAt: refundRow.processedAt ? formatDateLabel(refundRow.processedAt) : null,
      createdAt: formatDateLabel(refundRow.createdAt),
    };
  }

  const txRows = await db
    .select()
    .from(vaultContributionTransactions)
    .where(eq(vaultContributionTransactions.id, refundRow.transactionId))
    .limit(1);
  const tx = txRows[0];

  let providerRefundRef = input.providerRefundRef?.trim() || refundRow.providerRefundRef || null;
  let adminNote = input.adminNote?.trim().slice(0, 1000) || refundRow.adminNote || null;

  // Optionally invoke Paystack Refund API when processing a real API transaction
  if (input.decision === 'processed' && tx && !input.skipProviderRefundApi) {
    const adapter = getPaymentProvider(tx.providerCode);
    if (adapter.initiateRefund && tx.verificationSource === 'paystack_api') {
      const apiRes = await adapter.initiateRefund({
        txRef: tx.txRef,
        providerTransactionId: tx.providerTransactionId,
        amountMinor: refundRow.amountMinor,
        currency: refundRow.currency,
        reason: refundRow.reason,
        environment: tx.environment === 'live' ? 'live' : 'test',
      });
      if (apiRes.providerRefundRef) {
        providerRefundRef = apiRes.providerRefundRef;
      }
      adminNote = [adminNote, apiRes.message].filter(Boolean).join(' · ').slice(0, 1000);
    }
  }

  const now = new Date();
  const isWebhookActor = adminUid === 'system-webhook';
  const nextTxStatus = refundRow.kind === 'dispute' ? 'disputed' : 'refunded';

  await db.transaction(async (trx) => {
    await trx
      .update(vaultRefundsReversals)
      .set({
        status: input.decision,
        providerRefundRef,
        adminNote,
        reviewedByUid: isWebhookActor ? null : adminUid,
        processedAt: input.decision === 'processed' ? now : refundRow!.processedAt,
        updatedAt: now,
      })
      .where(eq(vaultRefundsReversals.id, refundRow!.id));

    if (input.decision === 'processed') {
      await trx
        .update(vaultContributionTransactions)
        .set({ status: nextTxStatus, updatedAt: now })
        .where(eq(vaultContributionTransactions.id, refundRow!.transactionId));

      if (refundRow!.contributionId) {
        await trx
          .update(vaultContributions)
          .set({ status: nextTxStatus, updatedAt: now })
          .where(eq(vaultContributions.id, refundRow!.contributionId));
      } else {
        await trx
          .update(vaultContributions)
          .set({ status: nextTxStatus, updatedAt: now })
          .where(eq(vaultContributions.transactionId, refundRow!.transactionId));
      }
    }
  });

  await writeFinancialAuditLog({
    actorUid: isWebhookActor ? null : adminUid,
    actorRole: isWebhookActor ? 'webhook' : 'admin',
    action: `vault_refund_${input.decision}`,
    entityType: 'vault_refund_reversal',
    entityId: refundRow.id,
    environment: tx?.environment === 'live' ? 'live' : 'test',
    details: {
      campaignId: refundRow.campaignId,
      transactionId: refundRow.transactionId,
      kind: refundRow.kind,
      amountMinor: refundRow.amountMinor,
      currency: refundRow.currency,
      providerRefundRef,
    },
  });

  // Notify contributor & writer with valid non-null actorUid
  const amountLabel = formatMoneyMinor(refundRow.amountMinor, refundRow.currency, refundRow.minorUnits);
  const validActorUid = isWebhookActor
    ? refundRow.writerUid || refundRow.contributorUid || ''
    : adminUid;

  if (validActorUid && refundRow.contributorUid) {
    await createNotificationIfAllowed({
      recipientUid: refundRow.contributorUid,
      actorUid: validActorUid,
      type: 'book_vault',
      vaultCampaignId: refundRow.campaignId,
      dedupeKey: `vault-refund-sup:${refundRow.id}:${input.decision}`,
      message: `Your Book Vault contribution ${refundRow.kind} (${amountLabel}) is now ${input.decision.replace('_', ' ')}.`,
      allowSelf: true,
    });
  }
  if (validActorUid && refundRow.writerUid && input.decision === 'processed') {
    await createNotificationIfAllowed({
      recipientUid: refundRow.writerUid,
      actorUid: validActorUid,
      type: 'book_vault',
      vaultCampaignId: refundRow.campaignId,
      dedupeKey: `vault-refund-wri:${refundRow.id}`,
      message: `A Book Vault contribution ${refundRow.kind} of ${amountLabel} was processed and deducted from campaign funds.`,
      allowSelf: true,
    });
  }

  return {
    id: refundRow.id,
    transactionId: refundRow.transactionId,
    txRef: tx?.txRef,
    contributionId: refundRow.contributionId,
    campaignId: refundRow.campaignId,
    kind: refundRow.kind as 'refund' | 'reversal' | 'dispute',
    reason: refundRow.reason,
    currency: refundRow.currency,
    minorUnits: refundRow.minorUnits,
    amountMinor: refundRow.amountMinor,
    status: input.decision,
    providerRefundRef,
    adminNote,
    processedAt: input.decision === 'processed' ? formatDateLabel(now) : null,
    createdAt: formatDateLabel(refundRow.createdAt),
  };
}

export async function adminReviewVaultDisbursement(
  adminUid: string,
  requestId: string,
  input: {
    status: 'under_review' | 'approved' | 'disbursed' | 'rejected' | 'failed';
    adminNote?: string;
    providerReference?: string;
    failureReason?: string;
  },
): Promise<VaultDisbursementItem> {
  const rows = await db
    .select()
    .from(vaultDisbursementRequests)
    .where(eq(vaultDisbursementRequests.id, requestId))
    .limit(1);
  const reqRow = rows[0];
  if (!reqRow) throw new AppError(404, 'Disbursement request not found.');

  if (reqRow.status === 'disbursed') {
    throw new AppError(400, 'This disbursement has already been marked disbursed.');
  }

  const now = new Date();
  await db
    .update(vaultDisbursementRequests)
    .set({
      status: input.status,
      adminNote: input.adminNote?.trim().slice(0, 1000) || reqRow.adminNote,
      providerReference: input.providerReference?.trim().slice(0, 120) || reqRow.providerReference,
      failureReason: input.failureReason?.trim().slice(0, 500) || reqRow.failureReason,
      reviewedByUid: adminUid,
      reviewedAt: now,
      disbursedAt: input.status === 'disbursed' ? now : reqRow.disbursedAt,
      updatedAt: now,
    })
    .where(eq(vaultDisbursementRequests.id, requestId));

  await writeFinancialAuditLog({
    actorUid: adminUid,
    actorRole: 'admin',
    action: `vault_disbursement_${input.status}`,
    entityType: 'vault_disbursement_request',
    entityId: requestId,
    details: {
      campaignId: reqRow.campaignId,
      currency: reqRow.currency,
      amountMinor: reqRow.amountMinor,
      providerReference: input.providerReference,
      adminNote: input.adminNote,
    },
  });

  if (reqRow.writerUid) {
    const amt = formatMoneyMinor(reqRow.amountMinor, reqRow.currency, reqRow.minorUnits);
    await createNotificationIfAllowed({
      recipientUid: reqRow.writerUid,
      actorUid: adminUid,
      type: 'book_vault',
      vaultCampaignId: reqRow.campaignId,
      dedupeKey: `vault-disb:${requestId}:${input.status}`,
      message: `Book Vault disbursement request (${amt}) updated to "${input.status.replace('_', ' ')}".`,
      allowSelf: true,
    });
  }

  return {
    id: reqRow.id,
    campaignId: reqRow.campaignId,
    writerUid: reqRow.writerUid,
    countryCode: reqRow.countryCode,
    currency: reqRow.currency,
    minorUnits: reqRow.minorUnits,
    amountMinor: reqRow.amountMinor,
    destinationSummary: reqRow.destinationSummary,
    status: input.status,
    executionMode: reqRow.executionMode,
    providerReference: input.providerReference?.trim() || reqRow.providerReference,
    writerNote: reqRow.writerNote,
    adminNote: input.adminNote?.trim() || reqRow.adminNote,
    failureReason: input.failureReason?.trim() || reqRow.failureReason,
    createdAt: formatDateLabel(reqRow.createdAt),
    reviewedAt: formatDateLabel(now),
    disbursedAt: input.status === 'disbursed' ? formatDateLabel(now) : null,
  };
}

export async function adminSaveVaultCategory(
  adminUid: string,
  input: {
    id?: string;
    name: string;
    description?: string;
    sortOrder?: number;
    isActive?: boolean;
  },
): Promise<VaultCategoryItem> {
  await ensureVaultDefaults();
  const name = String(input.name ?? '').trim().slice(0, 80);
  if (name.length < 2) throw new AppError(400, 'Category name must be at least 2 characters.');
  const description = String(input.description ?? '').trim().slice(0, 300);
  const sortOrder = Number.isFinite(Number(input.sortOrder)) ? Math.round(Number(input.sortOrder)) : 10;
  const isActive = typeof input.isActive === 'boolean' ? input.isActive : true;

  if (input.id) {
    const [updated] = await db
      .update(vaultCategories)
      .set({ name, description, sortOrder, isActive, updatedAt: new Date() })
      .where(eq(vaultCategories.id, input.id))
      .returning();
    if (!updated) throw new AppError(404, 'Category not found.');
    await writeFinancialAuditLog({
      actorUid: adminUid,
      actorRole: 'admin',
      action: 'vault_category_updated',
      entityType: 'vault_category',
      entityId: updated.id,
      details: { name, isActive },
    });
    return {
      id: updated.id,
      slug: updated.slug,
      name: updated.name,
      description: updated.description,
      sortOrder: updated.sortOrder,
      isActive: updated.isActive,
    };
  }

  const slug = slugifyTitle(name);
  const id = `vcat-${slug}-${crypto.randomBytes(2).toString('hex')}`;
  const [inserted] = await db
    .insert(vaultCategories)
    .values({ id, slug, name, description, sortOrder, isActive })
    .returning();

  await writeFinancialAuditLog({
    actorUid: adminUid,
    actorRole: 'admin',
    action: 'vault_category_created',
    entityType: 'vault_category',
    entityId: inserted.id,
    details: { name, slug },
  });

  return {
    id: inserted.id,
    slug: inserted.slug,
    name: inserted.name,
    description: inserted.description,
    sortOrder: inserted.sortOrder,
    isActive: inserted.isActive,
  };
}

export async function adminUpdateVaultFundingConfig(
  adminUid: string,
  input: {
    name?: string;
    fundingModel?: VaultFundingModel;
    minFundingPercent?: number;
    platformCommissionBps?: number;
    minCampaignDays?: number;
    maxCampaignDays?: number;
    refundPolicySummary?: string;
    disbursementPolicySummary?: string;
    requireAdminApproval?: boolean;
  },
): Promise<VaultFundingConfigItem> {
  const current = await getActiveVaultFundingConfig();

  const fundingModel: VaultFundingModel =
    input.fundingModel && VALID_FUNDING_MODELS.has(input.fundingModel)
      ? input.fundingModel
      : current.fundingModel;

  const minFundingPercent =
    input.minFundingPercent !== undefined
      ? Math.max(0, Math.min(100, Math.round(Number(input.minFundingPercent))))
      : current.minFundingPercent;

  const platformCommissionBps =
    input.platformCommissionBps !== undefined
      ? Math.max(0, Math.min(3000, Math.round(Number(input.platformCommissionBps))))
      : current.platformCommissionBps;

  const minCampaignDays =
    input.minCampaignDays !== undefined
      ? Math.max(1, Math.min(60, Math.round(Number(input.minCampaignDays))))
      : current.minCampaignDays;

  const maxCampaignDays =
    input.maxCampaignDays !== undefined
      ? Math.max(minCampaignDays, Math.min(180, Math.round(Number(input.maxCampaignDays))))
      : current.maxCampaignDays;

  const now = new Date();
  await db
    .update(vaultFundingConfigs)
    .set({
      name: input.name?.trim().slice(0, 120) || current.name,
      fundingModel,
      minFundingPercent,
      platformCommissionBps,
      minCampaignDays,
      maxCampaignDays,
      refundPolicySummary:
        input.refundPolicySummary?.trim().slice(0, 1000) || current.refundPolicySummary,
      disbursementPolicySummary:
        input.disbursementPolicySummary?.trim().slice(0, 1000) ||
        current.disbursementPolicySummary,
      // Automated disbursements stay strictly disabled pending legal & Paystack business compliance
      automatedDisbursementsEnabled: false,
      requireAdminApproval:
        typeof input.requireAdminApproval === 'boolean'
          ? input.requireAdminApproval
          : current.requireAdminApproval,
      updatedByUid: adminUid,
      updatedAt: now,
    })
    .where(eq(vaultFundingConfigs.id, current.id));

  await writeFinancialAuditLog({
    actorUid: adminUid,
    actorRole: 'admin',
    action: 'vault_funding_config_updated',
    entityType: 'vault_funding_config',
    entityId: current.id,
    details: {
      fundingModel,
      minFundingPercent,
      platformCommissionBps,
      minCampaignDays,
      maxCampaignDays,
      automatedDisbursementsEnabled: false,
    },
  });

  return getActiveVaultFundingConfig();
}
