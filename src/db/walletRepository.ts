import crypto from 'crypto';
import { and, asc, desc, eq, inArray, sql } from 'drizzle-orm';
import { db } from './index.ts';
import {
  commissionSettings,
  contentEntitlements,
  countryPaymentConfigs,
  notifications,
  promoTokenCampaigns,
  publications,
  readerWallets,
  tokenLedgerEntries,
  tokenPackages,
  tokenUnlocks,
  users,
  walletLedgerEntries,
  walletRefundRequests,
  walletTopupTransactions,
  writerEarningsLedger,
} from './schema.ts';
import { AppError, formatDateLabel } from './shared.ts';
import {
  ensureMonetizationDefaults,
  getActiveCommissionSetting,
  getBuyerEntitlementSet,
  getMarketByCurrencyOrCountry,
  getProviderStatusRecord,
  listMarkets,
  writeFinancialAuditLog,
} from './monetizationRepository.ts';
import { getPaymentProvider } from '../server/payments/paystackProvider.ts';
import type { ParsedWebhookEvent } from '../server/payments/provider.ts';
import { formatMoneyMinor } from '../types/domain.ts';
import type {
  AdminWalletFinanceData,
  CountryPaymentConfigItem,
  PaymentEnvironment,
  PaymentTransactionStatus,
  PromoTokenCampaignItem,
  ReaderWalletDashboardData,
  ReaderWalletSummary,
  RefundStatus,
  TokenLedgerEntryItem,
  TokenPackageItem,
  TokenUnlockItem,
  WalletLedgerEntryItem,
  WalletRefundRequestItem,
  WalletStatus,
  WalletTopupTransactionItem,
} from '../types/domain.ts';

let walletDefaultsEnsured = false;

interface MarketWalletDefaults {
  countryCode: string;
  currency: string;
  minorUnits: number;
  walletFundingEnabled: boolean;
  tokenPurchasesEnabled: boolean;
  walletMaxBalanceMinor: number;
  walletTopupPresetsMinor: number[];
  tokenUnitPriceMinor: number;
  customTokenPurchaseEnabled: boolean;
  minTokenPurchase: number;
  maxTokenPurchase: number;
}

export const MARKET_WALLET_DEFAULTS: Record<string, MarketWalletDefaults> = {
  NG: {
    countryCode: 'NG',
    currency: 'NGN',
    minorUnits: 2,
    walletFundingEnabled: true,
    tokenPurchasesEnabled: true,
    walletMaxBalanceMinor: 50000000, // ₦500,000 cap
    walletTopupPresetsMinor: [100000, 250000, 500000, 1000000], // ₦1,000, ₦2,500, ₦5,000, ₦10,000
    tokenUnitPriceMinor: 5000, // ₦50.00 per Book Token
    customTokenPurchaseEnabled: true,
    minTokenPurchase: 5,
    maxTokenPurchase: 5000,
  },
  GH: {
    countryCode: 'GH',
    currency: 'GHS',
    minorUnits: 2,
    walletFundingEnabled: true,
    tokenPurchasesEnabled: true,
    walletMaxBalanceMinor: 500000, // GH₵5,000 cap
    walletTopupPresetsMinor: [2000, 5000, 10000, 20000], // GH₵20, GH₵50, GH₵100, GH₵200
    tokenUnitPriceMinor: 80, // GH₵0.80 per Book Token
    customTokenPurchaseEnabled: true,
    minTokenPurchase: 5,
    maxTokenPurchase: 5000,
  },
  KE: {
    countryCode: 'KE',
    currency: 'KES',
    minorUnits: 2,
    walletFundingEnabled: true,
    tokenPurchasesEnabled: true,
    walletMaxBalanceMinor: 15000000, // KES 150,000 cap
    walletTopupPresetsMinor: [20000, 50000, 100000, 250000], // KES 200, 500, 1,000, 2,500
    tokenUnitPriceMinor: 650, // KES 6.50 per Book Token
    customTokenPurchaseEnabled: true,
    minTokenPurchase: 5,
    maxTokenPurchase: 5000,
  },
  RW: {
    countryCode: 'RW',
    currency: 'RWF',
    minorUnits: 0,
    walletFundingEnabled: false,
    tokenPurchasesEnabled: false,
    walletMaxBalanceMinor: 1000000, // RWF 1,000,000 cap once enabled
    walletTopupPresetsMinor: [2000, 5000, 10000, 25000],
    tokenUnitPriceMinor: 60, // RWF 60 per Book Token once enabled
    customTokenPurchaseEnabled: false,
    minTokenPurchase: 5,
    maxTokenPurchase: 5000,
  },
};

function buildDefaultPackagesForMarket(m: MarketWalletDefaults): (typeof tokenPackages.$inferInsert)[] {
  const tiers = [
    {
      slug: 'starter',
      name: 'Starter',
      description: 'Ideal for unlocking individual chapters, essays, or poems.',
      tokenQuantity: 20,
      bonusTokens: 0,
      isPromotional: false,
      sortOrder: 1,
    },
    {
      slug: 'reader',
      name: 'Reader',
      description: 'A balanced token pack for serialised stories and longer essays.',
      tokenQuantity: 50,
      bonusTokens: 0,
      isPromotional: false,
      sortOrder: 2,
    },
    {
      slug: 'enthusiast',
      name: 'Enthusiast',
      description: 'Built for frequent readers following multiple books and writers.',
      tokenQuantity: 120,
      bonusTokens: 10,
      isPromotional: true,
      sortOrder: 3,
    },
    {
      slug: 'collector',
      name: 'Collector',
      description: 'Full-shelf reading balance for unlocking complete books and archives.',
      tokenQuantity: 250,
      bonusTokens: 25,
      isPromotional: true,
      sortOrder: 4,
    },
  ];

  return tiers.map((t) => ({
    id: `pkg-${m.countryCode.toLowerCase()}-${t.slug}`,
    countryCode: m.countryCode,
    currency: m.currency,
    minorUnits: m.minorUnits,
    name: t.name,
    description: t.description,
    tokenQuantity: t.tokenQuantity,
    bonusTokens: t.bonusTokens,
    priceMinor: t.tokenQuantity * m.tokenUnitPriceMinor,
    isPromotional: t.isPromotional,
    promoCampaignId: null,
    enabled: m.tokenPurchasesEnabled,
    sortOrder: t.sortOrder,
  }));
}

export async function ensureWalletDefaults(): Promise<void> {
  if (walletDefaultsEnsured) return;
  await ensureMonetizationDefaults();

  // Backfill market-specific wallet & token settings if rows still have generic column defaults
  const existingMarkets = await db.select().from(countryPaymentConfigs);
  for (const row of existingMarkets) {
    const def = MARKET_WALLET_DEFAULTS[row.countryCode];
    if (!def) continue;
    const needsPresets = !Array.isArray(row.walletTopupPresetsMinor) || row.walletTopupPresetsMinor.length === 0;
    const needsUnitPriceFix =
      (row.countryCode !== 'NG' && row.tokenUnitPriceMinor === 5000) ||
      (row.countryCode === 'RW' && (row.walletFundingEnabled || row.tokenPurchasesEnabled));
    if (needsPresets || needsUnitPriceFix) {
      await db
        .update(countryPaymentConfigs)
        .set({
          walletFundingEnabled: def.walletFundingEnabled,
          tokenPurchasesEnabled: def.tokenPurchasesEnabled,
          walletMaxBalanceMinor: def.walletMaxBalanceMinor,
          walletTopupPresetsMinor: def.walletTopupPresetsMinor,
          tokenUnitPriceMinor: def.tokenUnitPriceMinor,
          customTokenPurchaseEnabled: def.customTokenPurchaseEnabled,
          minTokenPurchase: def.minTokenPurchase,
          maxTokenPurchase: def.maxTokenPurchase,
          updatedAt: new Date(),
        })
        .where(eq(countryPaymentConfigs.countryCode, row.countryCode));
    }
  }

  // Seed default market-specific token packages if none exist yet
  const existingPkgs = await db.select({ id: tokenPackages.id }).from(tokenPackages).limit(1);
  if (existingPkgs.length === 0) {
    const allDefaults = Object.values(MARKET_WALLET_DEFAULTS).flatMap(buildDefaultPackagesForMarket);
    for (const pkg of allDefaults) {
      await db
        .insert(tokenPackages)
        .values(pkg)
        .onConflictDoNothing({ target: tokenPackages.id });
    }
  }

  // Seed a default promotional token campaign (non-cash-earning by default)
  const existingPromos = await db
    .select({ id: promoTokenCampaigns.id })
    .from(promoTokenCampaigns)
    .limit(1);
  if (existingPromos.length === 0) {
    await db
      .insert(promoTokenCampaigns)
      .values({
        id: 'promo-welcome-10',
        code: 'WELCOME10',
        name: 'Welcome Reading Bonus',
        description:
          'Promotional starter tokens to sample paid chapters. Tracked separately from purchased tokens and does not generate cash earnings under default policy.',
        countryCode: null,
        bonusTokens: 10,
        maxRedemptions: 500,
        redemptionsCount: 0,
        earnsWriterCash: false,
        enabled: true,
      })
      .onConflictDoNothing({ target: promoTokenCampaigns.code });
  }

  walletDefaultsEnsured = true;
}

function mapTokenPackage(row: typeof tokenPackages.$inferSelect): TokenPackageItem {
  return {
    id: row.id,
    countryCode: row.countryCode,
    currency: row.currency,
    minorUnits: row.minorUnits,
    name: row.name,
    description: row.description,
    tokenQuantity: row.tokenQuantity,
    bonusTokens: row.bonusTokens,
    totalTokens: row.tokenQuantity + row.bonusTokens,
    priceMinor: row.priceMinor,
    isPromotional: row.isPromotional,
    promoCampaignId: row.promoCampaignId,
    enabled: row.enabled,
    sortOrder: row.sortOrder,
  };
}

function mapPromoCampaign(row: typeof promoTokenCampaigns.$inferSelect): PromoTokenCampaignItem {
  return {
    id: row.id,
    code: row.code,
    name: row.name,
    description: row.description,
    countryCode: row.countryCode,
    bonusTokens: row.bonusTokens,
    maxRedemptions: row.maxRedemptions,
    redemptionsCount: row.redemptionsCount,
    earnsWriterCash: row.earnsWriterCash,
    enabled: row.enabled,
    startsAt: row.startsAt ? row.startsAt.toISOString() : null,
    endsAt: row.endsAt ? row.endsAt.toISOString() : null,
    createdAt: formatDateLabel(row.createdAt),
  };
}

// ============================================================================
// WALLET LIFECYCLE & MARKET SELECTION
// ============================================================================

export async function ensureUserWallet(
  userUid: string,
  preferredCountryCode?: string,
): Promise<typeof readerWallets.$inferSelect> {
  await ensureWalletDefaults();

  const existing = await db
    .select()
    .from(readerWallets)
    .where(eq(readerWallets.userUid, userUid))
    .limit(1);
  if (existing[0]) return existing[0];

  const desiredCode = (preferredCountryCode || 'NG').trim().toUpperCase();
  const market =
    (await getMarketByCurrencyOrCountry(desiredCode)) ||
    (await getMarketByCurrencyOrCountry('NG'));
  const countryCode = market?.countryCode ?? 'NG';
  const currency = market?.currency ?? 'NGN';
  const minorUnits = market?.minorUnits ?? 2;

  const walletId = `wal-${crypto.randomUUID()}`;
  const now = new Date();

  const created = await db.transaction(async (trx) => {
    await trx
      .insert(readerWallets)
      .values({
        id: walletId,
        userUid,
        countryCode,
        currency,
        minorUnits,
        walletBalanceMinor: 0,
        purchasedTokensBalance: 0,
        promoTokensBalance: 0,
        purchasedTokenCostAvgMinor: market?.tokenUnitPriceMinor ?? 5000,
        status: 'active',
        createdAt: now,
        updatedAt: now,
      })
      .onConflictDoNothing({ target: readerWallets.userUid });

    const [row] = await trx
      .select()
      .from(readerWallets)
      .where(eq(readerWallets.userUid, userUid))
      .limit(1);

    if (row) {
      await trx
        .insert(walletLedgerEntries)
        .values({
          id: `wled-${crypto.randomUUID()}`,
          reference: `WCR-${countryCode}-${Date.now()}-${crypto.randomBytes(3).toString('hex').toUpperCase()}`,
          idempotencyKey: `wallet_created:${userUid}`,
          walletId: row.id,
          userUid,
          entryType: 'wallet_created',
          direction: 'none',
          amountMinor: 0,
          balanceAfterMinor: row.walletBalanceMinor,
          currency: row.currency,
          minorUnits: row.minorUnits,
          status: 'completed',
          actorUid: userUid,
          environment: 'test',
          isTest: true,
          description: `Reader wallet initialized in ${row.currency} (${row.countryCode}).`,
          metadata: { countryCode: row.countryCode },
          createdAt: now,
          completedAt: now,
        })
        .onConflictDoNothing({ target: walletLedgerEntries.idempotencyKey });
    }

    return row;
  });

  if (!created) throw new AppError(500, 'Could not initialize reader wallet.');
  return created;
}

export async function updateUserWalletMarket(
  userUid: string,
  countryCodeInput: string,
): Promise<ReaderWalletSummary> {
  await ensureWalletDefaults();
  const market = await getMarketByCurrencyOrCountry(countryCodeInput);
  if (!market) {
    throw new AppError(400, `Unsupported wallet country "${countryCodeInput}".`);
  }

  await ensureUserWallet(userUid, market.countryCode);

  await db.transaction(async (trx) => {
    const lockedRes = await trx.execute(
      sql`SELECT id, country_code, currency, wallet_balance_minor, purchased_tokens_balance FROM reader_wallets WHERE user_uid = ${userUid} FOR UPDATE`,
    );
    const locked = (lockedRes.rows?.[0] ?? null) as {
      id: string;
      country_code: string;
      currency: string;
      wallet_balance_minor: number;
      purchased_tokens_balance: number;
    } | null;

    if (!locked) throw new AppError(404, 'Wallet not found.');
    if (locked.country_code === market.countryCode) return;

    // Prevent mixing currencies or fabricating FX conversions when a monetary balance is held
    if (Number(locked.wallet_balance_minor) > 0) {
      throw new AppError(
        400,
        `Your wallet currently holds a ${locked.currency} monetary balance. Use or refund your existing ${locked.currency} balance before switching wallet currency to ${market.currency}.`,
      );
    }

    const pendingTopups = await trx
      .select({ id: walletTopupTransactions.id })
      .from(walletTopupTransactions)
      .where(
        and(
          eq(walletTopupTransactions.walletId, locked.id),
          inArray(walletTopupTransactions.status, ['initiated', 'pending']),
        ),
      )
      .limit(1);
    if (pendingTopups.length > 0) {
      throw new AppError(
        400,
        'Finish or cancel your pending wallet top-up before switching wallet market.',
      );
    }

    await trx
      .update(readerWallets)
      .set({
        countryCode: market.countryCode,
        currency: market.currency,
        minorUnits: market.minorUnits,
        purchasedTokenCostAvgMinor:
          Number(locked.purchased_tokens_balance) === 0
            ? market.tokenUnitPriceMinor
            : undefined,
        updatedAt: new Date(),
      })
      .where(eq(readerWallets.id, locked.id));
  });

  return getReaderWalletSummary(userUid);
}

export async function getReaderWalletSummary(userUid: string): Promise<ReaderWalletSummary> {
  const wallet = await ensureUserWallet(userUid);
  const [topupRows, tokenRows] = await Promise.all([
    db
      .select({
        status: walletTopupTransactions.status,
        amountMinor: walletTopupTransactions.amountMinor,
      })
      .from(walletTopupTransactions)
      .where(eq(walletTopupTransactions.walletId, wallet.id)),
    db
      .select({
        entryType: tokenLedgerEntries.entryType,
        purchasedTokensDelta: tokenLedgerEntries.purchasedTokensDelta,
        promoTokensDelta: tokenLedgerEntries.promoTokensDelta,
        totalTokensDelta: tokenLedgerEntries.totalTokensDelta,
      })
      .from(tokenLedgerEntries)
      .where(eq(tokenLedgerEntries.walletId, wallet.id)),
  ]);

  let pendingTopupsMinor = 0;
  let pendingTopupsCount = 0;
  let completedTopupsMinor = 0;
  for (const t of topupRows) {
    if (t.status === 'pending' || t.status === 'initiated') {
      pendingTopupsMinor += t.amountMinor;
      pendingTopupsCount += 1;
    } else if (t.status === 'successful') {
      completedTopupsMinor += t.amountMinor;
    }
  }

  let totalTokensPurchased = 0;
  let totalPromoTokensReceived = 0;
  let totalTokensSpent = 0;
  for (const r of tokenRows) {
    if (r.entryType === 'token_purchase_credit' && r.purchasedTokensDelta > 0) {
      totalTokensPurchased += r.purchasedTokensDelta;
    }
    if (r.entryType === 'promo_token_credit' && r.promoTokensDelta > 0) {
      totalPromoTokensReceived += r.promoTokensDelta;
    }
    if (r.entryType === 'content_unlock_debit' && r.totalTokensDelta < 0) {
      totalTokensSpent += Math.abs(r.totalTokensDelta);
    }
  }

  return {
    id: wallet.id,
    userUid: wallet.userUid,
    countryCode: wallet.countryCode,
    currency: wallet.currency,
    minorUnits: wallet.minorUnits,
    walletBalanceMinor: wallet.walletBalanceMinor,
    purchasedTokensBalance: wallet.purchasedTokensBalance,
    promoTokensBalance: wallet.promoTokensBalance,
    totalTokensBalance: wallet.purchasedTokensBalance + wallet.promoTokensBalance,
    purchasedTokenCostAvgMinor: wallet.purchasedTokenCostAvgMinor,
    pendingTopupsMinor,
    pendingTopupsCount,
    completedTopupsMinor,
    totalTokensPurchased,
    totalPromoTokensReceived,
    totalTokensSpent,
    status: (wallet.status === 'restricted' || wallet.status === 'frozen'
      ? wallet.status
      : 'active') as WalletStatus,
    createdAt: formatDateLabel(wallet.createdAt),
    updatedAt: formatDateLabel(wallet.updatedAt),
  };
}

export async function listPublicTokenPackages(countryCode?: string): Promise<{
  markets: CountryPaymentConfigItem[];
  packages: TokenPackageItem[];
}> {
  await ensureWalletDefaults();
  const [markets, pkgRows] = await Promise.all([
    listMarkets(false),
    countryCode
      ? db
          .select()
          .from(tokenPackages)
          .where(
            and(
              eq(tokenPackages.countryCode, countryCode.trim().toUpperCase()),
              eq(tokenPackages.enabled, true),
            ),
          )
          .orderBy(asc(tokenPackages.sortOrder), asc(tokenPackages.priceMinor))
      : db
          .select()
          .from(tokenPackages)
          .where(eq(tokenPackages.enabled, true))
          .orderBy(asc(tokenPackages.countryCode), asc(tokenPackages.sortOrder)),
  ]);
  return {
    markets,
    packages: pkgRows.map(mapTokenPackage),
  };
}

export async function getReaderWalletDashboard(userUid: string): Promise<ReaderWalletDashboardData> {
  await ensureWalletDefaults();
  const summary = await getReaderWalletSummary(userUid);

  const [markets, provider, pkgRows, topupRows, wLedgerRows, tLedgerRows, unlockRows, refundRows] =
    await Promise.all([
      listMarkets(false),
      getProviderStatusRecord('paystack'),
      db
        .select()
        .from(tokenPackages)
        .where(
          and(
            eq(tokenPackages.countryCode, summary.countryCode),
            eq(tokenPackages.enabled, true),
          ),
        )
        .orderBy(asc(tokenPackages.sortOrder), asc(tokenPackages.priceMinor)),
      db
        .select()
        .from(walletTopupTransactions)
        .where(eq(walletTopupTransactions.walletId, summary.id))
        .orderBy(desc(walletTopupTransactions.createdAt))
        .limit(60),
      db
        .select()
        .from(walletLedgerEntries)
        .where(eq(walletLedgerEntries.walletId, summary.id))
        .orderBy(desc(walletLedgerEntries.createdAt))
        .limit(80),
      db
        .select()
        .from(tokenLedgerEntries)
        .where(eq(tokenLedgerEntries.walletId, summary.id))
        .orderBy(desc(tokenLedgerEntries.createdAt))
        .limit(80),
      db
        .select()
        .from(tokenUnlocks)
        .where(eq(tokenUnlocks.buyerUid, userUid))
        .orderBy(desc(tokenUnlocks.createdAt))
        .limit(60),
      db
        .select()
        .from(walletRefundRequests)
        .where(eq(walletRefundRequests.userUid, userUid))
        .orderBy(desc(walletRefundRequests.createdAt))
        .limit(40),
    ]);

  const market =
    markets.find((m) => m.countryCode === summary.countryCode) ??
    markets.find((m) => m.countryCode === 'NG') ??
    markets[0];

  const writerUids = Array.from(new Set(unlockRows.map((u) => u.writerUid)));
  const pubIds = Array.from(
    new Set(tLedgerRows.map((t) => t.publicationId).filter((id): id is string => Boolean(id))),
  );
  const [writerRows, pubRows] = await Promise.all([
    writerUids.length > 0
      ? db
          .select({ uid: users.uid, displayName: users.displayName, handle: users.handle })
          .from(users)
          .where(inArray(users.uid, writerUids))
      : Promise.resolve([]),
    pubIds.length > 0
      ? db
          .select({ id: publications.id, title: publications.title, slug: publications.slug })
          .from(publications)
          .where(inArray(publications.id, pubIds))
      : Promise.resolve([]),
  ]);
  const writerMap = new Map(writerRows.map((w) => [w.uid, w]));
  const pubMap = new Map(pubRows.map((p) => [p.id, p]));

  return {
    wallet: summary,
    market,
    markets,
    provider,
    packages: pkgRows.map(mapTokenPackage),
    topups: topupRows.map((t) => ({
      id: t.id,
      txRef: t.txRef,
      walletId: t.walletId,
      userUid: t.userUid,
      userEmail: t.userEmailSnapshot,
      providerCode: t.providerCode,
      providerDisplayName: provider.displayName,
      providerTransactionId: t.providerTransactionId,
      environment: t.environment === 'live' ? 'live' : 'test',
      isTest: t.isTest,
      countryCode: t.countryCode,
      countryName: markets.find((m) => m.countryCode === t.countryCode)?.countryName ?? t.countryCode,
      currency: t.currency,
      minorUnits: t.minorUnits,
      amountMinor: t.amountMinor,
      processingFeeMinor: t.processingFeeMinor,
      paymentMethod: t.paymentMethod,
      status: t.status as PaymentTransactionStatus,
      checkoutUrl: t.checkoutUrl,
      verificationSource: t.verificationSource,
      failureReason: t.failureReason,
      verifiedAt: t.verifiedAt ? formatDateLabel(t.verifiedAt) : null,
      createdAt: formatDateLabel(t.createdAt),
    })),
    walletLedger: wLedgerRows.map((e) => ({
      id: e.id,
      reference: e.reference,
      entryType: e.entryType,
      direction: (e.direction === 'credit' || e.direction === 'debit'
        ? e.direction
        : 'none') as WalletLedgerEntryItem['direction'],
      amountMinor: e.amountMinor,
      balanceAfterMinor: e.balanceAfterMinor,
      currency: e.currency,
      minorUnits: e.minorUnits,
      status: e.status,
      topupTransactionId: e.topupTransactionId,
      tokenPackageId: e.tokenPackageId,
      refundId: e.refundId,
      environment: e.environment === 'live' ? 'live' : 'test',
      isTest: e.isTest,
      description: e.description,
      createdAt: formatDateLabel(e.createdAt),
      completedAt: e.completedAt ? formatDateLabel(e.completedAt) : null,
    })),
    tokenLedger: tLedgerRows.map((e) => {
      const pub = e.publicationId ? pubMap.get(e.publicationId) : undefined;
      return {
        id: e.id,
        reference: e.reference,
        entryType: e.entryType,
        tokenPool: (e.tokenPool === 'promotional' || e.tokenPool === 'mixed'
          ? e.tokenPool
          : 'purchased') as TokenLedgerEntryItem['tokenPool'],
        purchasedTokensDelta: e.purchasedTokensDelta,
        promoTokensDelta: e.promoTokensDelta,
        totalTokensDelta: e.totalTokensDelta,
        purchasedBalanceAfter: e.purchasedBalanceAfter,
        promoBalanceAfter: e.promoBalanceAfter,
        monetaryValueMinor: e.monetaryValueMinor,
        currency: e.currency,
        minorUnits: e.minorUnits,
        status: e.status,
        publicationId: e.publicationId,
        publicationTitle: pub?.title ?? null,
        publicationSlug: pub?.slug ?? null,
        tokenPackageId: e.tokenPackageId,
        tokenUnlockId: e.tokenUnlockId,
        promoCampaignId: e.promoCampaignId,
        environment: e.environment === 'live' ? 'live' : 'test',
        isTest: e.isTest,
        description: e.description,
        createdAt: formatDateLabel(e.createdAt),
      };
    }),
    unlocks: unlockRows.map((u) => {
      const writer = writerMap.get(u.writerUid);
      return {
        id: u.id,
        reference: u.reference,
        buyerUid: u.buyerUid,
        writerUid: u.writerUid,
        writerName: writer?.displayName ?? 'Writer',
        writerHandle: writer?.handle ?? 'writer',
        publicationId: u.publicationId,
        publicationTitle: u.publicationTitleSnapshot,
        publicationSlug: u.publicationSlugSnapshot,
        publicationFormat: u.publicationFormatSnapshot,
        tokensCharged: u.tokensCharged,
        purchasedTokensUsed: u.purchasedTokensUsed,
        promoTokensUsed: u.promoTokensUsed,
        countryCode: u.countryCode,
        currency: u.currency,
        minorUnits: u.minorUnits,
        tokenUnitValueMinor: u.tokenUnitValueMinor,
        attributedGrossMinor: u.attributedGrossMinor,
        platformCommissionBps: u.platformCommissionBps,
        writerRevenueShareBps: u.writerRevenueShareBps,
        platformCommissionMinor: u.platformCommissionMinor,
        processingFeeMinor: u.processingFeeMinor,
        taxAmountMinor: u.taxAmountMinor,
        writerNetMinor: u.writerNetMinor,
        promoPolicyApplied: u.promoPolicyApplied,
        status: (u.status === 'refunded' || u.status === 'reversed'
          ? u.status
          : 'completed') as TokenUnlockItem['status'],
        environment: u.environment === 'live' ? 'live' : 'test',
        isTest: u.isTest,
        createdAt: formatDateLabel(u.createdAt),
      };
    }),
    refunds: refundRows.map((r) => ({
      id: r.id,
      reference: r.reference,
      refundScope: (r.refundScope === 'token_purchase' || r.refundScope === 'token_unlock'
        ? r.refundScope
        : 'wallet_topup') as WalletRefundRequestItem['refundScope'],
      userUid: r.userUid,
      currency: r.currency,
      minorUnits: r.minorUnits,
      amountMinor: r.amountMinor,
      purchasedTokensDelta: r.purchasedTokensDelta,
      promoTokensDelta: r.promoTokensDelta,
      tokensAlreadySpent: r.tokensAlreadySpent,
      policyApplied: r.policyApplied,
      reason: r.reason,
      status: r.status as RefundStatus,
      revokeAccess: r.revokeAccess,
      adminNote: r.adminNote,
      processedAt: r.processedAt ? formatDateLabel(r.processedAt) : null,
      createdAt: formatDateLabel(r.createdAt),
    })),
  };
}

// ============================================================================
// WALLET TOP-UP INITIATION & SERVER-SIDE PAYMENT VERIFICATION
// ============================================================================

export async function initiateWalletTopup(
  userUid: string,
  input: {
    amountMinor: number;
    countryCode?: string;
    paymentMethod?: string;
    appOrigin: string;
    idempotencyKey?: string;
  },
): Promise<{
  topupId: string;
  txRef: string;
  checkoutUrl: string;
  mode: 'provider_hosted' | 'test_simulator';
  providerCode: string;
  providerDisplayName: string;
  environment: PaymentEnvironment;
  currency: string;
  minorUnits: number;
  amountMinor: number;
  paymentMethods: string[];
}> {
  await ensureWalletDefaults();

  const [userRows, wallet] = await Promise.all([
    db.select().from(users).where(eq(users.uid, userUid)).limit(1),
    ensureUserWallet(userUid, input.countryCode),
  ]);
  const reader = userRows[0];
  if (!reader) throw new AppError(404, 'Reader account not found.');
  if (wallet.status !== 'active') {
    throw new AppError(403, `Wallet is currently ${wallet.status} and cannot accept top-ups.`);
  }

  const targetCountry = (input.countryCode || wallet.countryCode).trim().toUpperCase();
  if (targetCountry !== wallet.countryCode) {
    throw new AppError(
      400,
      `Your wallet is configured for ${wallet.countryCode} (${wallet.currency}). Switch your wallet market first if you have a zero balance.`,
    );
  }

  const market = await getMarketByCurrencyOrCountry(wallet.countryCode);
  if (!market) {
    throw new AppError(400, `Market configuration for ${wallet.countryCode} was not found.`);
  }
  if (
    !market.enabled ||
    !market.walletFundingEnabled ||
    market.providerAvailability === 'requires_additional_provider' ||
    market.providerCode === 'unassigned'
  ) {
    throw new AppError(
      400,
      `Wallet funding in ${market.countryName} (${market.currency}) is currently unavailable: ${
        market.availabilityReason || 'this market requires an additional payment provider.'
      }`,
    );
  }

  const provider = await getProviderStatusRecord(market.providerCode);
  if (!provider.enabled) {
    throw new AppError(503, `${provider.displayName} wallet funding is temporarily paused.`);
  }

  const amountMinor = Math.round(Number(input.amountMinor));
  if (!Number.isFinite(amountMinor) || amountMinor <= 0) {
    throw new AppError(400, 'Enter a positive top-up amount.');
  }
  if (amountMinor < market.minTransactionMinor) {
    throw new AppError(
      400,
      `Minimum wallet top-up for ${market.countryName} is ${formatMoneyMinor(
        market.minTransactionMinor,
        market.currency,
        market.minorUnits,
      )}.`,
    );
  }
  if (amountMinor > market.maxTransactionMinor) {
    throw new AppError(
      400,
      `Maximum single wallet top-up for ${market.countryName} is ${formatMoneyMinor(
        market.maxTransactionMinor,
        market.currency,
        market.minorUnits,
      )}.`,
    );
  }
  if (wallet.walletBalanceMinor + amountMinor > market.walletMaxBalanceMinor) {
    throw new AppError(
      400,
      `This top-up would exceed the maximum wallet balance cap of ${formatMoneyMinor(
        market.walletMaxBalanceMinor,
        market.currency,
        market.minorUnits,
      )} for ${market.countryName}.`,
    );
  }

  const cleanIdempotencyKey =
    input.idempotencyKey?.trim().slice(0, 120) || `wtop:${userUid}:${crypto.randomUUID()}`;

  // Return existing pending top-up if same idempotencyKey is retried
  const existingByKey = await db
    .select()
    .from(walletTopupTransactions)
    .where(eq(walletTopupTransactions.idempotencyKey, cleanIdempotencyKey))
    .limit(1);
  if (existingByKey[0]) {
    const prev = existingByKey[0];
    return {
      topupId: prev.id,
      txRef: prev.txRef,
      checkoutUrl: prev.checkoutUrl || `#/wallet-checkout/${encodeURIComponent(prev.txRef)}`,
      mode: prev.checkoutUrl?.startsWith('http') ? 'provider_hosted' : 'test_simulator',
      providerCode: prev.providerCode,
      providerDisplayName: provider.displayName,
      environment: prev.environment === 'live' ? 'live' : 'test',
      currency: prev.currency,
      minorUnits: prev.minorUnits,
      amountMinor: prev.amountMinor,
      paymentMethods: market.paymentMethods,
    };
  }

  const requestedMethod = input.paymentMethod?.trim().toLowerCase() || '';
  const chosenMethod =
    requestedMethod && market.paymentMethods.includes(requestedMethod)
      ? requestedMethod
      : market.paymentMethods[0] ?? 'card';
  const paystackChannels = requestedMethod && market.paymentMethods.includes(requestedMethod)
    ? [requestedMethod]
    : market.paymentMethods;

  const envPrefix = provider.environment === 'live' ? 'LIVE' : 'TEST';
  const topupId = `wtop-${crypto.randomUUID()}`;
  const txRef = `wtop-${envPrefix}-${market.countryCode}-${Date.now()}-${crypto
    .randomBytes(4)
    .toString('hex')
    .toUpperCase()}`;

  const redirectUrl = `${input.appOrigin.replace(/\/+$/, '')}/#/wallet-checkout/${encodeURIComponent(txRef)}`;
  const adapter = getPaymentProvider(provider.code);
  const initRes = await adapter.initializeCheckout({
    txRef,
    amountMinor,
    minorUnits: market.minorUnits,
    currency: market.currency,
    countryCode: market.countryCode,
    environment: provider.environment,
    paymentMethods: paystackChannels,
    customerEmail: reader.email,
    customerName: reader.displayName,
    publicationId: wallet.id,
    publicationTitle: `Wallet Top-Up (${formatMoneyMinor(amountMinor, market.currency, market.minorUnits)})`,
    publicationSlug: 'wallet',
    buyerUid: userUid,
    writerUid: userUid,
    redirectUrl,
    checkoutPathPrefix: 'wallet-checkout',
    itemKind: 'wallet_topup',
  });

  const estimatedFeeMinor =
    Math.round((amountMinor * market.estimatedProcessingFeeBps) / 10000) +
    market.processingFeeFixedMinor;
  const now = new Date();

  await db.transaction(async (trx) => {
    await trx.insert(walletTopupTransactions).values({
      id: topupId,
      txRef,
      idempotencyKey: cleanIdempotencyKey,
      walletId: wallet.id,
      userUid,
      userEmailSnapshot: reader.email,
      providerCode: provider.code,
      environment: provider.environment,
      isTest: provider.environment !== 'live',
      countryCode: market.countryCode,
      currency: market.currency,
      minorUnits: market.minorUnits,
      amountMinor,
      processingFeeMinor: estimatedFeeMinor,
      paymentMethod: chosenMethod,
      status: 'pending',
      checkoutUrl: initRes.checkoutUrl,
      createdAt: now,
      updatedAt: now,
    });

    await trx.insert(walletLedgerEntries).values({
      id: `wled-${crypto.randomUUID()}`,
      reference: `WINIT-${Date.now()}-${crypto.randomBytes(3).toString('hex').toUpperCase()}`,
      idempotencyKey: `topup_initiated:${topupId}`,
      walletId: wallet.id,
      userUid,
      entryType: 'topup_initiated',
      direction: 'none',
      amountMinor: 0,
      balanceAfterMinor: wallet.walletBalanceMinor,
      currency: market.currency,
      minorUnits: market.minorUnits,
      status: 'pending',
      topupTransactionId: topupId,
      actorUid: userUid,
      environment: provider.environment,
      isTest: provider.environment !== 'live',
      description: `Wallet top-up initiated for ${formatMoneyMinor(
        amountMinor,
        market.currency,
        market.minorUnits,
      )} via ${chosenMethod} (${txRef}).`,
      metadata: { txRef, paymentMethod: chosenMethod, requestedAmountMinor: amountMinor },
      createdAt: now,
    });
  });

  await writeFinancialAuditLog({
    actorUid: userUid,
    actorRole: 'user',
    action: 'wallet_topup_initiated',
    entityType: 'wallet_topup_transaction',
    entityId: topupId,
    environment: provider.environment,
    details: {
      txRef,
      walletId: wallet.id,
      countryCode: market.countryCode,
      currency: market.currency,
      amountMinor,
      paymentMethod: chosenMethod,
      mode: initRes.mode,
    },
  });

  return {
    topupId,
    txRef,
    checkoutUrl: initRes.checkoutUrl,
    mode: initRes.mode,
    providerCode: provider.code,
    providerDisplayName: provider.displayName,
    environment: provider.environment,
    currency: market.currency,
    minorUnits: market.minorUnits,
    amountMinor,
    paymentMethods: market.paymentMethods,
  };
}

export async function getWalletTopupSummary(
  txRef: string,
  viewerUid: string,
): Promise<WalletTopupTransactionItem> {
  await ensureWalletDefaults();
  const rows = await db
    .select()
    .from(walletTopupTransactions)
    .where(eq(walletTopupTransactions.txRef, txRef.trim()))
    .limit(1);
  const tx = rows[0];
  if (!tx) throw new AppError(404, 'Wallet top-up reference not found.');

  const viewerRows = await db
    .select({ role: users.role })
    .from(users)
    .where(eq(users.uid, viewerUid))
    .limit(1);
  const viewerRole = viewerRows[0]?.role;
  if (tx.userUid !== viewerUid && viewerRole !== 'admin' && viewerRole !== 'super_admin') {
    throw new AppError(403, 'You do not have permission to view this wallet top-up.');
  }

  const [market, provider] = await Promise.all([
    getMarketByCurrencyOrCountry(tx.countryCode),
    getProviderStatusRecord(tx.providerCode),
  ]);

  return {
    id: tx.id,
    txRef: tx.txRef,
    walletId: tx.walletId,
    userUid: tx.userUid,
    userEmail: tx.userEmailSnapshot,
    providerCode: tx.providerCode,
    providerDisplayName: provider.displayName,
    providerTransactionId: tx.providerTransactionId,
    environment: tx.environment === 'live' ? 'live' : 'test',
    isTest: tx.isTest,
    countryCode: tx.countryCode,
    countryName: market?.countryName ?? tx.countryCode,
    currency: tx.currency,
    minorUnits: tx.minorUnits,
    amountMinor: tx.amountMinor,
    processingFeeMinor: tx.processingFeeMinor,
    paymentMethod: tx.paymentMethod,
    paymentMethods: market?.paymentMethods ?? [],
    status: tx.status as PaymentTransactionStatus,
    checkoutUrl: tx.checkoutUrl,
    verificationSource: tx.verificationSource,
    failureReason: tx.failureReason,
    apiConfigured: provider.apiConfigured,
    verifiedAt: tx.verifiedAt ? formatDateLabel(tx.verifiedAt) : null,
    createdAt: formatDateLabel(tx.createdAt),
  };
}

export async function verifyAndFinalizeWalletTopup(input: {
  txRef: string;
  providerTransactionId?: string | null;
  actorUid?: string | null;
  actorRole: 'user' | 'admin' | 'webhook' | 'system';
  simulatedOutcome?: 'successful' | 'failed' | 'cancelled' | 'abandoned';
}): Promise<{
  topupId: string;
  txRef: string;
  status: PaymentTransactionStatus;
  credited: boolean;
  walletBalanceMinor: number;
  currency: string;
  minorUnits: number;
  failureReason: string | null;
  alreadyFinalized: boolean;
}> {
  await ensureWalletDefaults();

  const rows = await db
    .select()
    .from(walletTopupTransactions)
    .where(eq(walletTopupTransactions.txRef, input.txRef.trim()))
    .limit(1);
  const tx = rows[0];
  if (!tx) throw new AppError(404, 'Wallet top-up transaction not found.');

  if (input.actorRole === 'user' && input.actorUid && tx.userUid !== input.actorUid) {
    throw new AppError(403, 'You can only verify your own wallet top-ups.');
  }

  // Fast-path idempotency: already credited
  if (tx.status === 'successful') {
    const [wallet] = await db
      .select({ walletBalanceMinor: readerWallets.walletBalanceMinor })
      .from(readerWallets)
      .where(eq(readerWallets.id, tx.walletId))
      .limit(1);
    return {
      topupId: tx.id,
      txRef: tx.txRef,
      status: 'successful',
      credited: true,
      walletBalanceMinor: wallet?.walletBalanceMinor ?? 0,
      currency: tx.currency,
      minorUnits: tx.minorUnits,
      failureReason: null,
      alreadyFinalized: true,
    };
  }

  if (tx.status === 'refunded' || tx.status === 'disputed') {
    const [wallet] = await db
      .select({ walletBalanceMinor: readerWallets.walletBalanceMinor })
      .from(readerWallets)
      .where(eq(readerWallets.id, tx.walletId))
      .limit(1);
    return {
      topupId: tx.id,
      txRef: tx.txRef,
      status: tx.status as PaymentTransactionStatus,
      credited: false,
      walletBalanceMinor: wallet?.walletBalanceMinor ?? 0,
      currency: tx.currency,
      minorUnits: tx.minorUnits,
      failureReason: `Top-up is already ${tx.status}.`,
      alreadyFinalized: true,
    };
  }

  const market = await getMarketByCurrencyOrCountry(tx.countryCode);
  const adapter = getPaymentProvider(tx.providerCode);
  const simulatedFee = market
    ? Math.round((tx.amountMinor * market.estimatedProcessingFeeBps) / 10000) +
      market.processingFeeFixedMinor
    : tx.processingFeeMinor;

  const verified = await adapter.verifyTransaction({
    txRef: tx.txRef,
    providerTransactionId: input.providerTransactionId ?? tx.providerTransactionId,
    expectedAmountMinor: tx.amountMinor,
    minorUnits: tx.minorUnits,
    expectedCurrency: tx.currency,
    environment: tx.environment === 'live' ? 'live' : 'test',
    simulatedOutcome: input.simulatedOutcome,
    simulatedFeeMinor: simulatedFee,
  });

  const referenceMatched = verified.txRef === tx.txRef;
  const currencyMatched = verified.currency === tx.currency;
  const amountMatched = verified.chargedAmountMinor >= tx.amountMinor;
  const isVerifiedSuccess =
    verified.status === 'successful' && referenceMatched && currencyMatched && amountMatched;

  const finalStatus: PaymentTransactionStatus = isVerifiedSuccess
    ? 'successful'
    : verified.status === 'pending'
      ? 'pending'
      : verified.status === 'cancelled'
        ? 'cancelled'
        : verified.status === 'abandoned'
          ? 'abandoned'
          : 'failed';

  const mismatchReason =
    verified.status === 'successful' && !isVerifiedSuccess
      ? `Verification integrity check failed (ref=${referenceMatched}, currency=${currencyMatched}, amount=${amountMatched}).`
      : verified.failureReason ?? null;

  const now = new Date();

  if (!isVerifiedSuccess) {
    const walletBalanceAfter = await db.transaction(async (trx) => {
      const [w] = await trx
        .select({ walletBalanceMinor: readerWallets.walletBalanceMinor })
        .from(readerWallets)
        .where(eq(readerWallets.id, tx.walletId))
        .limit(1);

      await trx
        .update(walletTopupTransactions)
        .set({
          status: finalStatus,
          providerTransactionId: verified.providerTransactionId ?? tx.providerTransactionId,
          verificationSource: verified.verificationSource,
          failureReason: mismatchReason,
          rawVerificationPayload: verified.rawPayload,
          updatedAt: now,
        })
        .where(eq(walletTopupTransactions.id, tx.id));

      if (finalStatus !== 'pending') {
        await trx
          .insert(walletLedgerEntries)
          .values({
            id: `wled-${crypto.randomUUID()}`,
            reference: `WFAIL-${Date.now()}-${crypto.randomBytes(3).toString('hex').toUpperCase()}`,
            idempotencyKey: `topup_failed:${tx.id}:${finalStatus}`,
            walletId: tx.walletId,
            userUid: tx.userUid,
            entryType: 'topup_failed',
            direction: 'none',
            amountMinor: 0,
            balanceAfterMinor: w?.walletBalanceMinor ?? 0,
            currency: tx.currency,
            minorUnits: tx.minorUnits,
            status: 'failed',
            topupTransactionId: tx.id,
            actorUid: input.actorUid ?? null,
            environment: tx.environment,
            isTest: tx.isTest,
            description: `Wallet top-up ${finalStatus} (${tx.txRef}). No funds credited.`,
            metadata: { failureReason: mismatchReason, status: finalStatus },
            createdAt: now,
            completedAt: now,
          })
          .onConflictDoNothing({ target: walletLedgerEntries.idempotencyKey });
      }
      return w?.walletBalanceMinor ?? 0;
    });

    await writeFinancialAuditLog({
      actorUid: input.actorUid,
      actorRole: input.actorRole,
      action: `wallet_topup_${finalStatus}`,
      entityType: 'wallet_topup_transaction',
      entityId: tx.id,
      environment: tx.environment === 'live' ? 'live' : 'test',
      details: {
        txRef: tx.txRef,
        verificationSource: verified.verificationSource,
        failureReason: mismatchReason,
      },
    });

    return {
      topupId: tx.id,
      txRef: tx.txRef,
      status: finalStatus,
      credited: false,
      walletBalanceMinor: walletBalanceAfter,
      currency: tx.currency,
      minorUnits: tx.minorUnits,
      failureReason: mismatchReason,
      alreadyFinalized: false,
    };
  }

  // Atomic idempotent credit with row-level locks on top-up + wallet
  const finalized = await db.transaction(async (trx) => {
    const txLockRes = await trx.execute(
      sql`SELECT id, status FROM wallet_topup_transactions WHERE id = ${tx.id} FOR UPDATE`,
    );
    const lockedTx = (txLockRes.rows?.[0] ?? null) as { id: string; status: string } | null;

    const wLockRes = await trx.execute(
      sql`SELECT id, wallet_balance_minor FROM reader_wallets WHERE id = ${tx.walletId} FOR UPDATE`,
    );
    const lockedWallet = (wLockRes.rows?.[0] ?? null) as {
      id: string;
      wallet_balance_minor: number;
    } | null;
    if (!lockedWallet) throw new AppError(404, 'Reader wallet not found.');

    const currentBalance = Number(lockedWallet.wallet_balance_minor);
    if (lockedTx?.status === 'successful') {
      return { alreadyFinalized: true, newBalance: currentBalance };
    }

    const newBalance = currentBalance + tx.amountMinor;
    const actualFee =
      verified.processingFeeMinor > 0 ? verified.processingFeeMinor : tx.processingFeeMinor;

    await trx
      .update(walletTopupTransactions)
      .set({
        status: 'successful',
        providerTransactionId: verified.providerTransactionId ?? tx.providerTransactionId,
        processingFeeMinor: actualFee,
        verificationSource: verified.verificationSource,
        failureReason: null,
        rawVerificationPayload: verified.rawPayload,
        verifiedAt: now,
        updatedAt: now,
      })
      .where(eq(walletTopupTransactions.id, tx.id));

    await trx
      .update(readerWallets)
      .set({
        walletBalanceMinor: newBalance,
        updatedAt: now,
      })
      .where(eq(readerWallets.id, tx.walletId));

    await trx
      .insert(walletLedgerEntries)
      .values({
        id: `wled-${crypto.randomUUID()}`,
        reference: `WTOP-${Date.now()}-${crypto.randomBytes(3).toString('hex').toUpperCase()}`,
        idempotencyKey: `topup_credit:${tx.id}`,
        walletId: tx.walletId,
        userUid: tx.userUid,
        entryType: 'topup_credit',
        direction: 'credit',
        amountMinor: tx.amountMinor,
        balanceAfterMinor: newBalance,
        currency: tx.currency,
        minorUnits: tx.minorUnits,
        status: 'completed',
        topupTransactionId: tx.id,
        actorUid: input.actorUid ?? null,
        environment: tx.environment,
        isTest: tx.isTest,
        description: `Wallet top-up verified (${tx.txRef}) via ${verified.verificationSource}.`,
        metadata: {
          txRef: tx.txRef,
          providerTransactionId: verified.providerTransactionId,
          processingFeeMinor: actualFee,
        },
        createdAt: now,
        completedAt: now,
      })
      .onConflictDoNothing({ target: walletLedgerEntries.idempotencyKey });

    return { alreadyFinalized: false, newBalance };
  });

  if (!finalized.alreadyFinalized) {
    await writeFinancialAuditLog({
      actorUid: input.actorUid,
      actorRole: input.actorRole,
      action: 'wallet_topup_credited',
      entityType: 'wallet_topup_transaction',
      entityId: tx.id,
      environment: tx.environment === 'live' ? 'live' : 'test',
      details: {
        txRef: tx.txRef,
        walletId: tx.walletId,
        amountMinor: tx.amountMinor,
        currency: tx.currency,
        balanceAfterMinor: finalized.newBalance,
        verificationSource: verified.verificationSource,
      },
    });
  }

  return {
    topupId: tx.id,
    txRef: tx.txRef,
    status: 'successful',
    credited: true,
    walletBalanceMinor: finalized.newBalance,
    currency: tx.currency,
    minorUnits: tx.minorUnits,
    failureReason: null,
    alreadyFinalized: finalized.alreadyFinalized,
  };
}

export async function handleWalletPaystackWebhookEvent(
  parsed: ParsedWebhookEvent,
): Promise<{ handled: boolean; result: string }> {
  if (!parsed.txRef) return { handled: false, result: 'no_tx_ref' };
  const rows = await db
    .select()
    .from(walletTopupTransactions)
    .where(eq(walletTopupTransactions.txRef, parsed.txRef))
    .limit(1);
  const tx = rows[0];
  if (!tx) return { handled: false, result: 'not_wallet_topup' };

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

  const res = await verifyAndFinalizeWalletTopup({
    txRef: tx.txRef,
    providerTransactionId: parsed.providerTransactionId,
    actorRole: 'webhook',
    simulatedOutcome,
  });

  return {
    handled: true,
    result: res.alreadyFinalized ? `wallet_idempotent_${res.status}` : `wallet_verified_${res.status}`,
  };
}

// ============================================================================
// BOOK TOKEN PURCHASES & PROMOTIONAL CAMPAIGN REDEMPTION
// ============================================================================

export async function purchaseBookTokens(
  userUid: string,
  input: {
    packageId?: string;
    customTokenQuantity?: number;
    idempotencyKey?: string;
  },
): Promise<{
  walletLedgerEntryId: string;
  tokenLedgerEntryId: string;
  purchasedTokensAdded: number;
  bonusTokensAdded: number;
  totalTokensAdded: number;
  priceMinor: number;
  currency: string;
  minorUnits: number;
  walletBalanceAfterMinor: number;
  purchasedTokensBalanceAfter: number;
  promoTokensBalanceAfter: number;
  alreadyProcessed: boolean;
}> {
  await ensureWalletDefaults();
  const walletInit = await ensureUserWallet(userUid);
  const market = await getMarketByCurrencyOrCountry(walletInit.countryCode);
  if (!market || !market.tokenPurchasesEnabled) {
    throw new AppError(
      400,
      `Book Token purchases are currently unavailable for ${market?.countryName ?? walletInit.countryCode}.`,
    );
  }

  let pkg: typeof tokenPackages.$inferSelect | null = null;
  let purchasedTokensQty = 0;
  let bonusTokensQty = 0;
  let priceMinor = 0;
  let purchaseLabel = '';

  if (input.packageId) {
    const pkgRows = await db
      .select()
      .from(tokenPackages)
      .where(eq(tokenPackages.id, input.packageId.trim()))
      .limit(1);
    pkg = pkgRows[0] ?? null;
    if (!pkg || !pkg.enabled) {
      throw new AppError(404, 'Selected Book Token package is not available.');
    }
    if (pkg.countryCode !== walletInit.countryCode || pkg.currency !== walletInit.currency) {
      throw new AppError(
        400,
        `This token package is priced in ${pkg.currency} (${pkg.countryCode}) and does not match your ${walletInit.currency} wallet.`,
      );
    }
    purchasedTokensQty = pkg.tokenQuantity;
    bonusTokensQty = pkg.bonusTokens;
    priceMinor = pkg.priceMinor;
    purchaseLabel = `${pkg.name} Package (${pkg.tokenQuantity} Book Tokens${
      pkg.bonusTokens > 0 ? ` + ${pkg.bonusTokens} promotional bonus` : ''
    })`;
  } else if (typeof input.customTokenQuantity === 'number') {
    if (!market.customTokenPurchaseEnabled) {
      throw new AppError(400, 'Custom Book Token quantities are disabled for your market.');
    }
    const qty = Math.floor(Number(input.customTokenQuantity));
    if (!Number.isFinite(qty) || qty < market.minTokenPurchase || qty > market.maxTokenPurchase) {
      throw new AppError(
        400,
        `Custom token quantity must be between ${market.minTokenPurchase} and ${market.maxTokenPurchase} tokens.`,
      );
    }
    purchasedTokensQty = qty;
    bonusTokensQty = 0;
    priceMinor = qty * market.tokenUnitPriceMinor;
    purchaseLabel = `Custom Book Token purchase (${qty} tokens)`;
  } else {
    throw new AppError(400, 'Select a Book Token package or enter a custom token quantity.');
  }

  if (purchasedTokensQty <= 0 || priceMinor <= 0) {
    throw new AppError(400, 'Invalid token package configuration.');
  }

  const cleanIdempotencyKey =
    input.idempotencyKey?.trim().slice(0, 120) || `tokbuy:${userUid}:${crypto.randomUUID()}`;
  const provider = await getProviderStatusRecord('paystack');
  const env: PaymentEnvironment = provider.environment;
  const now = new Date();

  const result = await db.transaction(async (trx) => {
    // Idempotency check
    const existingWalletEntry = await trx
      .select()
      .from(walletLedgerEntries)
      .where(eq(walletLedgerEntries.idempotencyKey, `tokbuy_wallet:${cleanIdempotencyKey}`))
      .limit(1);

    const wLockRes = await trx.execute(
      sql`SELECT id, status, wallet_balance_minor, purchased_tokens_balance, promo_tokens_balance, purchased_token_cost_avg_minor FROM reader_wallets WHERE user_uid = ${userUid} FOR UPDATE`,
    );
    const locked = (wLockRes.rows?.[0] ?? null) as {
      id: string;
      status: string;
      wallet_balance_minor: number;
      purchased_tokens_balance: number;
      promo_tokens_balance: number;
      purchased_token_cost_avg_minor: number;
    } | null;
    if (!locked) throw new AppError(404, 'Reader wallet not found.');

    if (existingWalletEntry[0]) {
      const existingTokenEntry = await trx
        .select()
        .from(tokenLedgerEntries)
        .where(eq(tokenLedgerEntries.idempotencyKey, `tokbuy_purchased:${cleanIdempotencyKey}`))
        .limit(1);
      return {
        walletLedgerEntryId: existingWalletEntry[0].id,
        tokenLedgerEntryId: existingTokenEntry[0]?.id ?? '',
        purchasedTokensAdded: existingTokenEntry[0]?.purchasedTokensDelta ?? purchasedTokensQty,
        bonusTokensAdded: bonusTokensQty,
        totalTokensAdded:
          (existingTokenEntry[0]?.purchasedTokensDelta ?? purchasedTokensQty) + bonusTokensQty,
        priceMinor: Math.abs(existingWalletEntry[0].amountMinor),
        currency: walletInit.currency,
        minorUnits: walletInit.minorUnits,
        walletBalanceAfterMinor: Number(locked.wallet_balance_minor),
        purchasedTokensBalanceAfter: Number(locked.purchased_tokens_balance),
        promoTokensBalanceAfter: Number(locked.promo_tokens_balance),
        alreadyProcessed: true,
      };
    }

    if (locked.status !== 'active') {
      throw new AppError(403, `Your wallet is currently ${locked.status}.`);
    }

    const currWalletMinor = Number(locked.wallet_balance_minor);
    const currPurchasedTokens = Number(locked.purchased_tokens_balance);
    const currPromoTokens = Number(locked.promo_tokens_balance);
    const currAvgCost = Number(locked.purchased_token_cost_avg_minor) || market.tokenUnitPriceMinor;

    if (currWalletMinor < priceMinor) {
      throw new AppError(
        400,
        `Insufficient wallet balance. You need ${formatMoneyMinor(
          priceMinor,
          walletInit.currency,
          walletInit.minorUnits,
        )} but have ${formatMoneyMinor(currWalletMinor, walletInit.currency, walletInit.minorUnits)} available.`,
      );
    }

    const nextWalletMinor = currWalletMinor - priceMinor;
    const nextPurchasedTokens = currPurchasedTokens + purchasedTokensQty;
    const nextPromoTokens = currPromoTokens + bonusTokensQty;

    // Weighted average cost basis per purchased token (strictly excluding promotional bonus tokens)
    const nextAvgCostMinor =
      nextPurchasedTokens > 0
        ? Math.max(
            1,
            Math.round((currPurchasedTokens * currAvgCost + priceMinor) / nextPurchasedTokens),
          )
        : market.tokenUnitPriceMinor;

    await trx
      .update(readerWallets)
      .set({
        walletBalanceMinor: nextWalletMinor,
        purchasedTokensBalance: nextPurchasedTokens,
        promoTokensBalance: nextPromoTokens,
        purchasedTokenCostAvgMinor: nextAvgCostMinor,
        updatedAt: now,
      })
      .where(eq(readerWallets.id, locked.id));

    const walletLedgerId = `wled-${crypto.randomUUID()}`;
    await trx.insert(walletLedgerEntries).values({
      id: walletLedgerId,
      reference: `WBUY-${Date.now()}-${crypto.randomBytes(3).toString('hex').toUpperCase()}`,
      idempotencyKey: `tokbuy_wallet:${cleanIdempotencyKey}`,
      walletId: locked.id,
      userUid,
      entryType: 'token_purchase_debit',
      direction: 'debit',
      amountMinor: -priceMinor,
      balanceAfterMinor: nextWalletMinor,
      currency: walletInit.currency,
      minorUnits: walletInit.minorUnits,
      status: 'completed',
      tokenPackageId: pkg?.id ?? null,
      actorUid: userUid,
      environment: env,
      isTest: env !== 'live',
      description: `Purchased ${purchaseLabel}`,
      metadata: {
        packageId: pkg?.id ?? null,
        purchasedTokensQty,
        bonusTokensQty,
        unitPriceMinor: Math.round(priceMinor / purchasedTokensQty),
      },
      createdAt: now,
      completedAt: now,
    });

    const tokenLedgerId = `tled-${crypto.randomUUID()}`;
    await trx.insert(tokenLedgerEntries).values({
      id: tokenLedgerId,
      reference: `TBUY-${Date.now()}-${crypto.randomBytes(3).toString('hex').toUpperCase()}`,
      idempotencyKey: `tokbuy_purchased:${cleanIdempotencyKey}`,
      walletId: locked.id,
      userUid,
      entryType: 'token_purchase_credit',
      tokenPool: 'purchased',
      purchasedTokensDelta: purchasedTokensQty,
      promoTokensDelta: 0,
      totalTokensDelta: purchasedTokensQty,
      purchasedBalanceAfter: nextPurchasedTokens,
      promoBalanceAfter: currPromoTokens,
      monetaryValueMinor: priceMinor,
      currency: walletInit.currency,
      minorUnits: walletInit.minorUnits,
      status: 'completed',
      tokenPackageId: pkg?.id ?? null,
      walletLedgerEntryId: walletLedgerId,
      actorUid: userUid,
      environment: env,
      isTest: env !== 'live',
      description: `Credited ${purchasedTokensQty} purchased Book Tokens (${purchaseLabel}).`,
      metadata: { packageId: pkg?.id ?? null },
      createdAt: now,
    });

    if (bonusTokensQty > 0) {
      await trx.insert(tokenLedgerEntries).values({
        id: `tled-${crypto.randomUUID()}`,
        reference: `TPRO-${Date.now()}-${crypto.randomBytes(3).toString('hex').toUpperCase()}`,
        idempotencyKey: `tokbuy_promo:${cleanIdempotencyKey}`,
        walletId: locked.id,
        userUid,
        entryType: 'promo_token_credit',
        tokenPool: 'promotional',
        purchasedTokensDelta: 0,
        promoTokensDelta: bonusTokensQty,
        totalTokensDelta: bonusTokensQty,
        purchasedBalanceAfter: nextPurchasedTokens,
        promoBalanceAfter: nextPromoTokens,
        monetaryValueMinor: 0,
        currency: walletInit.currency,
        minorUnits: walletInit.minorUnits,
        status: 'completed',
        tokenPackageId: pkg?.id ?? null,
        promoCampaignId: pkg?.promoCampaignId ?? null,
        walletLedgerEntryId: walletLedgerId,
        actorUid: userUid,
        environment: env,
        isTest: env !== 'live',
        description: `Credited ${bonusTokensQty} promotional bonus tokens from ${pkg?.name ?? 'package'} (tracked separately from purchased tokens).`,
        metadata: { packageId: pkg?.id ?? null, promotionalBonus: true },
        createdAt: now,
      });
    }

    return {
      walletLedgerEntryId: walletLedgerId,
      tokenLedgerEntryId: tokenLedgerId,
      purchasedTokensAdded: purchasedTokensQty,
      bonusTokensAdded: bonusTokensQty,
      totalTokensAdded: purchasedTokensQty + bonusTokensQty,
      priceMinor,
      currency: walletInit.currency,
      minorUnits: walletInit.minorUnits,
      walletBalanceAfterMinor: nextWalletMinor,
      purchasedTokensBalanceAfter: nextPurchasedTokens,
      promoTokensBalanceAfter: nextPromoTokens,
      alreadyProcessed: false,
    };
  });

  if (!result.alreadyProcessed) {
    await writeFinancialAuditLog({
      actorUid: userUid,
      actorRole: 'user',
      action: 'book_tokens_purchased',
      entityType: 'reader_wallet',
      entityId: walletInit.id,
      environment: env,
      details: {
        packageId: pkg?.id ?? 'custom',
        purchasedTokensAdded: result.purchasedTokensAdded,
        bonusTokensAdded: result.bonusTokensAdded,
        priceMinor: result.priceMinor,
        currency: result.currency,
        walletBalanceAfterMinor: result.walletBalanceAfterMinor,
      },
    });
  }

  return result;
}

export async function redeemPromoTokenCampaign(
  userUid: string,
  codeInput: string,
): Promise<{
  campaignName: string;
  bonusTokensAdded: number;
  promoTokensBalanceAfter: number;
  purchasedTokensBalanceAfter: number;
}> {
  await ensureWalletDefaults();
  const code = codeInput.trim().toUpperCase();
  if (!code) throw new AppError(400, 'Enter a promotional campaign code.');

  const walletInit = await ensureUserWallet(userUid);
  const now = new Date();

  const out = await db.transaction(async (trx) => {
    const [campaign] = await trx
      .select()
      .from(promoTokenCampaigns)
      .where(eq(promoTokenCampaigns.code, code))
      .limit(1);
    if (!campaign || !campaign.enabled) {
      throw new AppError(404, 'Promotional campaign code not found or no longer active.');
    }
    if (campaign.countryCode && campaign.countryCode !== walletInit.countryCode) {
      throw new AppError(
        400,
        `This promotional code is only valid for ${campaign.countryCode} wallets.`,
      );
    }
    if (campaign.startsAt && campaign.startsAt > now) {
      throw new AppError(400, 'This promotional campaign has not started yet.');
    }
    if (campaign.endsAt && campaign.endsAt < now) {
      throw new AppError(400, 'This promotional campaign has expired.');
    }
    if (campaign.maxRedemptions != null && campaign.redemptionsCount >= campaign.maxRedemptions) {
      throw new AppError(400, 'This promotional campaign has reached its redemption limit.');
    }

    const redeemKey = `promo_redeem:${campaign.id}:${userUid}`;
    const alreadyRedeemed = await trx
      .select({ id: tokenLedgerEntries.id })
      .from(tokenLedgerEntries)
      .where(eq(tokenLedgerEntries.idempotencyKey, redeemKey))
      .limit(1);
    if (alreadyRedeemed.length > 0) {
      throw new AppError(409, 'You have already redeemed this promotional campaign code.');
    }

    const wLockRes = await trx.execute(
      sql`SELECT id, status, purchased_tokens_balance, promo_tokens_balance FROM reader_wallets WHERE user_uid = ${userUid} FOR UPDATE`,
    );
    const locked = (wLockRes.rows?.[0] ?? null) as {
      id: string;
      status: string;
      purchased_tokens_balance: number;
      promo_tokens_balance: number;
    } | null;
    if (!locked) throw new AppError(404, 'Reader wallet not found.');
    if (locked.status !== 'active') {
      throw new AppError(403, `Your wallet is currently ${locked.status}.`);
    }

    const nextPromo = Number(locked.promo_tokens_balance) + campaign.bonusTokens;
    const currPurchased = Number(locked.purchased_tokens_balance);

    await trx
      .update(readerWallets)
      .set({
        promoTokensBalance: nextPromo,
        updatedAt: now,
      })
      .where(eq(readerWallets.id, locked.id));

    await trx
      .update(promoTokenCampaigns)
      .set({
        redemptionsCount: sql`${promoTokenCampaigns.redemptionsCount} + 1`,
        updatedAt: now,
      })
      .where(eq(promoTokenCampaigns.id, campaign.id));

    await trx.insert(tokenLedgerEntries).values({
      id: `tled-${crypto.randomUUID()}`,
      reference: `PROMO-${Date.now()}-${crypto.randomBytes(3).toString('hex').toUpperCase()}`,
      idempotencyKey: redeemKey,
      walletId: locked.id,
      userUid,
      entryType: 'promo_token_credit',
      tokenPool: 'promotional',
      purchasedTokensDelta: 0,
      promoTokensDelta: campaign.bonusTokens,
      totalTokensDelta: campaign.bonusTokens,
      purchasedBalanceAfter: currPurchased,
      promoBalanceAfter: nextPromo,
      monetaryValueMinor: 0,
      currency: walletInit.currency,
      minorUnits: walletInit.minorUnits,
      status: 'completed',
      promoCampaignId: campaign.id,
      actorUid: userUid,
      environment: 'test',
      isTest: true,
      description: `Redeemed promotional code "${campaign.code}" (${campaign.name}) for ${campaign.bonusTokens} promotional tokens.`,
      metadata: { code: campaign.code, earnsWriterCash: campaign.earnsWriterCash },
      createdAt: now,
    });

    return {
      campaignId: campaign.id,
      campaignName: campaign.name,
      bonusTokensAdded: campaign.bonusTokens,
      promoTokensBalanceAfter: nextPromo,
      purchasedTokensBalanceAfter: currPurchased,
    };
  });

  await writeFinancialAuditLog({
    actorUid: userUid,
    actorRole: 'user',
    action: 'promo_tokens_redeemed',
    entityType: 'promo_token_campaign',
    entityId: out.campaignId,
    details: { code, bonusTokensAdded: out.bonusTokensAdded },
  });

  return {
    campaignName: out.campaignName,
    bonusTokensAdded: out.bonusTokensAdded,
    promoTokensBalanceAfter: out.promoTokensBalanceAfter,
    purchasedTokensBalanceAfter: out.purchasedTokensBalanceAfter,
  };
}

// ============================================================================
// CONTENT UNLOCK WITH BOOK TOKENS & WRITER MONETARY EARNINGS ATTRIBUTION
// ============================================================================

export async function unlockPublicationWithTokens(
  buyerUid: string,
  publicationId: string,
  idempotencyKeyInput?: string,
): Promise<{
  unlockId: string;
  reference: string;
  publicationId: string;
  publicationSlug: string;
  publicationTitle: string;
  tokensCharged: number;
  purchasedTokensUsed: number;
  promoTokensUsed: number;
  remainingTotalTokens: number;
  remainingPurchasedTokens: number;
  remainingPromoTokens: number;
  alreadyUnlocked: boolean;
  attributedGrossMinor: number;
  writerNetMinor: number;
  platformCommissionMinor: number;
  currency: string;
}> {
  await ensureWalletDefaults();

  const [pubRows, commission, provider] = await Promise.all([
    db.select().from(publications).where(eq(publications.id, publicationId)).limit(1),
    getActiveCommissionSetting(),
    getProviderStatusRecord('paystack'),
  ]);
  const pub = pubRows[0];
  if (!pub) throw new AppError(404, 'Publication not found.');
  if (pub.status !== 'published' && pub.status !== 'unlisted') {
    throw new AppError(400, 'This publication is not currently available to unlock.');
  }
  if (pub.authorUid === buyerUid) {
    throw new AppError(400, 'You already have full access to your own publication.');
  }
  if (pub.accessTier !== 'paid') {
    throw new AppError(400, 'This publication is free and does not require Book Tokens.');
  }

  const walletInit = await ensureUserWallet(buyerUid);
  const market = await getMarketByCurrencyOrCountry(walletInit.countryCode);
  const marketUnitPriceMinor = market?.tokenUnitPriceMinor ?? 5000;

  // Determine token cost: explicit tokenPrice on publication, or cleanly derived fallback for legacy paid rows
  const tokenCost =
    pub.tokenPrice && pub.tokenPrice > 0
      ? pub.tokenPrice
      : pub.priceMinor && pub.priceMinor > 0
        ? Math.max(1, Math.round(pub.priceMinor / marketUnitPriceMinor))
        : 0;
  if (tokenCost <= 0) {
    throw new AppError(400, 'This paid publication does not have a valid Book Token price configured.');
  }

  // Deterministic idempotency key per buyer + publication if none supplied, preventing double-deduct on rapid retries
  const cleanIdemKey =
    idempotencyKeyInput?.trim().slice(0, 120) || `unlock:${buyerUid}:${pub.id}`;

  const env: PaymentEnvironment = provider.environment;
  const now = new Date();
  const availableAt = new Date(now.getTime() + commission.settlementHoldDays * 24 * 60 * 60 * 1000);

  const txResult = await db.transaction(async (trx) => {
    // 1. Lock reader wallet FIRST to serialize all concurrent unlock attempts by this user
    const wLockRes = await trx.execute(
      sql`SELECT id, status, country_code, currency, minor_units, purchased_tokens_balance, promo_tokens_balance, purchased_token_cost_avg_minor FROM reader_wallets WHERE user_uid = ${buyerUid} FOR UPDATE`,
    );
    const lockedWallet = (wLockRes.rows?.[0] ?? null) as {
      id: string;
      status: string;
      country_code: string;
      currency: string;
      minor_units: number;
      purchased_tokens_balance: number;
      promo_tokens_balance: number;
      purchased_token_cost_avg_minor: number;
    } | null;
    if (!lockedWallet) throw new AppError(404, 'Reader wallet not found.');

    const currPurchased = Number(lockedWallet.purchased_tokens_balance);
    const currPromo = Number(lockedWallet.promo_tokens_balance);

    // 2. Check idempotency key (retried unlock request returns existing unlock without double-charging)
    const existingByIdem = await trx
      .select()
      .from(tokenUnlocks)
      .where(eq(tokenUnlocks.idempotencyKey, cleanIdemKey))
      .limit(1);
    if (existingByIdem[0]) {
      const prev = existingByIdem[0];
      return {
        unlockId: prev.id,
        reference: prev.reference,
        publicationId: pub.id,
        publicationSlug: pub.slug,
        publicationTitle: pub.title,
        tokensCharged: prev.tokensCharged,
        purchasedTokensUsed: prev.purchasedTokensUsed,
        promoTokensUsed: prev.promoTokensUsed,
        remainingTotalTokens: currPurchased + currPromo,
        remainingPurchasedTokens: currPurchased,
        remainingPromoTokens: currPromo,
        alreadyUnlocked: true,
        attributedGrossMinor: prev.attributedGrossMinor,
        writerNetMinor: prev.writerNetMinor,
        platformCommissionMinor: prev.platformCommissionMinor,
        currency: prev.currency,
        minorUnits: prev.minorUnits,
      };
    }

    // 3. Check existing active entitlement (direct OR parent book_all_chapters) so reader is NEVER charged twice
    const targetEntPubIds = pub.parentBookId ? [pub.id, pub.parentBookId] : [pub.id];
    const activeEnts = await trx
      .select()
      .from(contentEntitlements)
      .where(
        and(
          eq(contentEntitlements.buyerUid, buyerUid),
          eq(contentEntitlements.status, 'active'),
          inArray(contentEntitlements.publicationId, targetEntPubIds),
        ),
      );
    const hasExistingAccess = activeEnts.some(
      (e) =>
        e.publicationId === pub.id ||
        (pub.parentBookId &&
          e.publicationId === pub.parentBookId &&
          e.entitlementScope === 'book_all_chapters'),
    );
    if (hasExistingAccess) {
      const priorUnlock = await trx
        .select()
        .from(tokenUnlocks)
        .where(
          and(
            eq(tokenUnlocks.buyerUid, buyerUid),
            inArray(tokenUnlocks.publicationId, targetEntPubIds),
            eq(tokenUnlocks.status, 'completed'),
          ),
        )
        .orderBy(desc(tokenUnlocks.createdAt))
        .limit(1);
      return {
        unlockId: priorUnlock[0]?.id ?? activeEnts[0].id,
        reference: priorUnlock[0]?.reference ?? activeEnts[0].id,
        publicationId: pub.id,
        publicationSlug: pub.slug,
        publicationTitle: pub.title,
        tokensCharged: 0,
        purchasedTokensUsed: 0,
        promoTokensUsed: 0,
        remainingTotalTokens: currPurchased + currPromo,
        remainingPurchasedTokens: currPurchased,
        remainingPromoTokens: currPromo,
        alreadyUnlocked: true,
        attributedGrossMinor: 0,
        writerNetMinor: 0,
        platformCommissionMinor: 0,
        currency: lockedWallet.currency,
        minorUnits: Number(lockedWallet.minor_units),
      };
    }

    if (lockedWallet.status !== 'active') {
      throw new AppError(403, `Your wallet is currently ${lockedWallet.status} and cannot unlock content.`);
    }

    // 4. Verify sufficient total tokens (strictly prevent negative balances)
    const totalAvailable = currPurchased + currPromo;
    if (totalAvailable < tokenCost) {
      const shortfall = tokenCost - totalAvailable;
      throw new AppError(
        400,
        `Insufficient Book Tokens. You need ${tokenCost} Book Tokens (${shortfall} more) to unlock "${pub.title}". Top up your wallet and purchase Book Tokens to continue.`,
      );
    }

    // 5. Deterministic spend order: purchased tokens first, promotional tokens second
    const purchasedUsed = Math.min(currPurchased, tokenCost);
    const promoUsed = tokenCost - purchasedUsed;
    const nextPurchased = currPurchased - purchasedUsed;
    const nextPromo = currPromo - promoUsed;
    if (nextPurchased < 0 || nextPromo < 0) {
      throw new AppError(500, 'Token balance invariant violated.');
    }

    // 6. Monetary writer earnings attribution (strictly monetary, separated commission & deductions)
    const unitValueMinor =
      Number(lockedWallet.purchased_token_cost_avg_minor) > 0
        ? Number(lockedWallet.purchased_token_cost_avg_minor)
        : marketUnitPriceMinor;

    const promoPolicy = commission.promoTokenEarningsPolicy;
    const billableTokens =
      promoPolicy === 'subsidized_at_unit_rate' ? tokenCost : purchasedUsed;
    const attributedGrossMinor = billableTokens * unitValueMinor;

    const platformCommissionMinor = Math.max(
      0,
      Math.round((attributedGrossMinor * commission.platformCommissionBps) / 10000),
    );
    const effectiveTaxBps =
      market && market.taxRateBps > 0 ? market.taxRateBps : commission.taxRateBps;
    const taxAmountMinor = Math.max(
      0,
      Math.round((attributedGrossMinor * effectiveTaxBps) / 10000),
    );

    const estProcessingFeeFull = market
      ? Math.round((attributedGrossMinor * market.estimatedProcessingFeeBps) / 10000)
      : 0;
    const processingFeeMinor =
      commission.processingFeeAllocation === 'writer'
        ? estProcessingFeeFull
        : commission.processingFeeAllocation === 'shared'
          ? Math.round(estProcessingFeeFull / 2)
          : 0; // 'platform' absorbs payment processing fees

    const writerNetMinor = Math.max(
      0,
      attributedGrossMinor - platformCommissionMinor - processingFeeMinor - taxAmountMinor,
    );

    const unlockId = `unlk-${crypto.randomUUID()}`;
    const unlockRef = `UNLK-${lockedWallet.country_code}-${Date.now()}-${crypto
      .randomBytes(3)
      .toString('hex')
      .toUpperCase()}`;

    await trx
      .update(readerWallets)
      .set({
        purchasedTokensBalance: nextPurchased,
        promoTokensBalance: nextPromo,
        updatedAt: now,
      })
      .where(eq(readerWallets.id, lockedWallet.id));

    await trx.insert(tokenUnlocks).values({
      id: unlockId,
      reference: unlockRef,
      idempotencyKey: cleanIdemKey,
      buyerUid,
      writerUid: pub.authorUid,
      publicationId: pub.id,
      parentBookId: pub.parentBookId,
      publicationTitleSnapshot: pub.title,
      publicationSlugSnapshot: pub.slug,
      publicationFormatSnapshot: pub.format,
      tokensCharged: tokenCost,
      purchasedTokensUsed: purchasedUsed,
      promoTokensUsed: promoUsed,
      countryCode: lockedWallet.country_code,
      currency: lockedWallet.currency,
      minorUnits: Number(lockedWallet.minor_units),
      tokenUnitValueMinor: unitValueMinor,
      attributedGrossMinor,
      platformCommissionBps: commission.platformCommissionBps,
      writerRevenueShareBps: commission.writerRevenueShareBps,
      platformCommissionMinor,
      processingFeeMinor,
      taxRateBps: effectiveTaxBps,
      taxAmountMinor,
      writerNetMinor,
      promoPolicyApplied: promoPolicy,
      status: 'completed',
      environment: env,
      isTest: env !== 'live',
      createdAt: now,
      updatedAt: now,
    });

    const tokenPool: 'purchased' | 'promotional' | 'mixed' =
      purchasedUsed > 0 && promoUsed > 0
        ? 'mixed'
        : promoUsed > 0
          ? 'promotional'
          : 'purchased';

    await trx.insert(tokenLedgerEntries).values({
      id: `tled-${crypto.randomUUID()}`,
      reference: `TDEBIT-${Date.now()}-${crypto.randomBytes(3).toString('hex').toUpperCase()}`,
      idempotencyKey: `unlock_debit:${unlockId}`,
      walletId: lockedWallet.id,
      userUid: buyerUid,
      entryType: 'content_unlock_debit',
      tokenPool,
      purchasedTokensDelta: -purchasedUsed,
      promoTokensDelta: -promoUsed,
      totalTokensDelta: -tokenCost,
      purchasedBalanceAfter: nextPurchased,
      promoBalanceAfter: nextPromo,
      monetaryValueMinor: attributedGrossMinor,
      currency: lockedWallet.currency,
      minorUnits: Number(lockedWallet.minor_units),
      status: 'completed',
      publicationId: pub.id,
      tokenUnlockId: unlockId,
      actorUid: buyerUid,
      environment: env,
      isTest: env !== 'live',
      description: `Unlocked "${pub.title}" for ${tokenCost} Book Tokens (${purchasedUsed} purchased${
        promoUsed > 0 ? `, ${promoUsed} promotional` : ''
      }).`,
      metadata: {
        unlockRef,
        publicationSlug: pub.slug,
        publicationFormat: pub.format,
        promoPolicyApplied: promoPolicy,
      },
      createdAt: now,
    });

    const entitlementScope =
      pub.format === 'book' || pub.format === 'series' ? 'book_all_chapters' : 'publication';

    await trx
      .insert(contentEntitlements)
      .values({
        id: `ent-${crypto.randomUUID()}`,
        buyerUid,
        publicationId: pub.id,
        purchaseId: null,
        tokenUnlockId: unlockId,
        unlockSource: 'book_tokens',
        entitlementScope,
        status: 'active',
        grantedAt: now,
      })
      .onConflictDoNothing({ target: contentEntitlements.tokenUnlockId });

    // Record writer monetary earnings attribution (even if 0 cash on 100% promo unlock so writer sees transparent unlock record!)
    await trx
      .insert(writerEarningsLedger)
      .values({
        id: `led-${crypto.randomUUID()}`,
        writerUid: pub.authorUid,
        transactionId: null,
        purchaseId: null,
        tokenUnlockId: unlockId,
        publicationId: pub.id,
        entryType: 'token_unlock_credit',
        sourceType: 'token_unlock',
        idempotencyKey: `token_unlock:${unlockId}`,
        tokensSpent: tokenCost,
        purchasedTokensSpent: purchasedUsed,
        promoTokensSpent: promoUsed,
        currency: lockedWallet.currency,
        minorUnits: Number(lockedWallet.minor_units),
        grossAmountMinor: attributedGrossMinor,
        processingFeeMinor,
        platformCommissionMinor,
        taxAmountMinor,
        netAmountMinor: writerNetMinor,
        availabilityStatus: commission.settlementHoldDays === 0 ? 'available' : 'pending',
        availableAt,
        environment: env,
        isTest: env !== 'live',
        description:
          promoUsed > 0 && purchasedUsed === 0 && promoPolicy === 'no_cash_attribution'
            ? `Reader unlocked "${pub.title}" with ${promoUsed} promotional Book Tokens (non-cash promo policy)`
            : `Reader unlocked "${pub.title}" (${tokenCost} Book Tokens · ${unlockRef})`,
        createdAt: now,
      })
      .onConflictDoNothing({ target: writerEarningsLedger.idempotencyKey });

    return {
      unlockId,
      reference: unlockRef,
      publicationId: pub.id,
      publicationSlug: pub.slug,
      publicationTitle: pub.title,
      tokensCharged: tokenCost,
      purchasedTokensUsed: purchasedUsed,
      promoTokensUsed: promoUsed,
      remainingTotalTokens: nextPurchased + nextPromo,
      remainingPurchasedTokens: nextPurchased,
      remainingPromoTokens: nextPromo,
      alreadyUnlocked: false,
      attributedGrossMinor,
      writerNetMinor,
      platformCommissionMinor,
      currency: lockedWallet.currency,
      minorUnits: Number(lockedWallet.minor_units),
    };
  });

  if (!txResult.alreadyUnlocked) {
    try {
      const netLabel = formatMoneyMinor(txResult.writerNetMinor, txResult.currency, txResult.minorUnits);
      await db.insert(notifications).values({
        id: `notif-${crypto.randomUUID()}`,
        recipientUid: pub.authorUid,
        actorUid: buyerUid,
        type: 'purchase',
        publicationId: pub.id,
        dedupeKey: `token_unlock:${txResult.unlockId}`,
        message:
          txResult.writerNetMinor > 0
            ? `unlocked "${pub.title}" with ${txResult.tokensCharged} Book Tokens (${netLabel} net attributed to your earnings).`
            : `unlocked "${pub.title}" using ${txResult.tokensCharged} promotional Book Tokens.`,
        read: false,
      });
    } catch (notifErr) {
      console.error('Failed to insert token unlock notification:', notifErr);
    }

    await writeFinancialAuditLog({
      actorUid: buyerUid,
      actorRole: 'user',
      action: 'publication_unlocked_with_tokens',
      entityType: 'token_unlock',
      entityId: txResult.unlockId,
      environment: env,
      details: {
        reference: txResult.reference,
        publicationId: pub.id,
        writerUid: pub.authorUid,
        tokensCharged: txResult.tokensCharged,
        purchasedTokensUsed: txResult.purchasedTokensUsed,
        promoTokensUsed: txResult.promoTokensUsed,
        attributedGrossMinor: txResult.attributedGrossMinor,
        platformCommissionMinor: txResult.platformCommissionMinor,
        writerNetMinor: txResult.writerNetMinor,
        currency: txResult.currency,
      },
    });
  }

  return {
    unlockId: txResult.unlockId,
    reference: txResult.reference,
    publicationId: txResult.publicationId,
    publicationSlug: txResult.publicationSlug,
    publicationTitle: txResult.publicationTitle,
    tokensCharged: txResult.tokensCharged,
    purchasedTokensUsed: txResult.purchasedTokensUsed,
    promoTokensUsed: txResult.promoTokensUsed,
    remainingTotalTokens: txResult.remainingTotalTokens,
    remainingPurchasedTokens: txResult.remainingPurchasedTokens,
    remainingPromoTokens: txResult.remainingPromoTokens,
    alreadyUnlocked: txResult.alreadyUnlocked,
    attributedGrossMinor: txResult.attributedGrossMinor,
    writerNetMinor: txResult.writerNetMinor,
    platformCommissionMinor: txResult.platformCommissionMinor,
    currency: txResult.currency,
  };
}

// ============================================================================
// WALLET, TOKEN PURCHASE & CONTENT UNLOCK REFUNDS / REVERSALS
// ============================================================================

export async function requestWalletRefund(
  userUid: string,
  input: {
    refundScope: 'wallet_topup' | 'token_purchase' | 'token_unlock';
    targetId: string;
    reason: string;
  },
): Promise<WalletRefundRequestItem> {
  await ensureWalletDefaults();
  const reason = input.reason.trim().slice(0, 500);
  if (reason.length < 5) {
    throw new AppError(400, 'Please provide a brief reason for your refund request (at least 5 characters).');
  }

  const wallet = await ensureUserWallet(userUid);
  const now = new Date();
  let topupTransactionId: string | null = null;
  let tokenLedgerEntryId: string | null = null;
  let tokenUnlockId: string | null = null;
  let writerUid: string | null = null;
  let amountMinor = 0;
  let purchasedTokensDelta = 0;
  let promoTokensDelta = 0;
  let tokensAlreadySpent = 0;
  let policyApplied = 'admin_review_required';
  let currency = wallet.currency;
  let minorUnits = wallet.minorUnits;

  if (input.refundScope === 'wallet_topup') {
    const [topup] = await db
      .select()
      .from(walletTopupTransactions)
      .where(eq(walletTopupTransactions.id, input.targetId.trim()))
      .limit(1);
    if (!topup) throw new AppError(404, 'Wallet top-up transaction not found.');
    if (topup.userUid !== userUid) throw new AppError(403, 'You can only request refunds on your own wallet top-ups.');
    if (topup.status !== 'successful') {
      throw new AppError(400, `Cannot request a refund for a top-up in "${topup.status}" status.`);
    }
    const dup = await db
      .select({ id: walletRefundRequests.id })
      .from(walletRefundRequests)
      .where(
        and(
          eq(walletRefundRequests.topupTransactionId, topup.id),
          inArray(walletRefundRequests.status, ['requested', 'under_review', 'approved', 'processed']),
        ),
      )
      .limit(1);
    if (dup.length > 0) throw new AppError(409, 'A refund request already exists for this wallet top-up.');

    topupTransactionId = topup.id;
    currency = topup.currency;
    minorUnits = topup.minorUnits;
    amountMinor = Math.min(topup.amountMinor, wallet.walletBalanceMinor);
    if (amountMinor < topup.amountMinor) {
      policyApplied = 'partial_unspent_wallet_balance_only';
    } else {
      policyApplied = 'full_unspent_topup_eligible';
    }
  } else if (input.refundScope === 'token_purchase') {
    const [tEntry] = await db
      .select()
      .from(tokenLedgerEntries)
      .where(eq(tokenLedgerEntries.id, input.targetId.trim()))
      .limit(1);
    if (!tEntry || tEntry.entryType !== 'token_purchase_credit') {
      throw new AppError(404, 'Book Token purchase entry not found.');
    }
    if (tEntry.userUid !== userUid) {
      throw new AppError(403, 'You can only request refunds for your own token purchases.');
    }
    const dup = await db
      .select({ id: walletRefundRequests.id })
      .from(walletRefundRequests)
      .where(
        and(
          eq(walletRefundRequests.tokenLedgerEntryId, tEntry.id),
          inArray(walletRefundRequests.status, ['requested', 'under_review', 'approved', 'processed']),
        ),
      )
      .limit(1);
    if (dup.length > 0) throw new AppError(409, 'A refund request already exists for this token purchase.');

    tokenLedgerEntryId = tEntry.id;
    currency = tEntry.currency;
    minorUnits = tEntry.minorUnits;
    const origTokens = Math.max(0, tEntry.purchasedTokensDelta);
    const refundableTokens = Math.min(origTokens, wallet.purchasedTokensBalance);
    tokensAlreadySpent = Math.max(0, origTokens - refundableTokens);
    purchasedTokensDelta = -refundableTokens;
    amountMinor =
      origTokens > 0 ? Math.round((tEntry.monetaryValueMinor * refundableTokens) / origTokens) : 0;
    policyApplied =
      tokensAlreadySpent > 0
        ? 'partial_unspent_tokens_only'
        : 'full_unspent_token_pack_reversal';
  } else if (input.refundScope === 'token_unlock') {
    const [unlock] = await db
      .select()
      .from(tokenUnlocks)
      .where(eq(tokenUnlocks.id, input.targetId.trim()))
      .limit(1);
    if (!unlock) throw new AppError(404, 'Content unlock record not found.');
    if (unlock.buyerUid !== userUid) {
      throw new AppError(403, 'You can only request refunds for your own content unlocks.');
    }
    if (unlock.status !== 'completed') {
      throw new AppError(400, `This unlock is already in "${unlock.status}" status.`);
    }
    const dup = await db
      .select({ id: walletRefundRequests.id })
      .from(walletRefundRequests)
      .where(
        and(
          eq(walletRefundRequests.tokenUnlockId, unlock.id),
          inArray(walletRefundRequests.status, ['requested', 'under_review', 'approved', 'processed']),
        ),
      )
      .limit(1);
    if (dup.length > 0) throw new AppError(409, 'A refund request already exists for this content unlock.');

    tokenUnlockId = unlock.id;
    writerUid = unlock.writerUid;
    currency = unlock.currency;
    minorUnits = unlock.minorUnits;
    amountMinor = unlock.attributedGrossMinor;
    purchasedTokensDelta = unlock.purchasedTokensUsed;
    promoTokensDelta = unlock.promoTokensUsed;
    policyApplied = 'token_unlock_reversal_and_access_revocation';
  } else {
    throw new AppError(400, 'Invalid refund scope.');
  }

  const refId = `wref-${crypto.randomUUID()}`;
  const reference = `WREF-${Date.now()}-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;

  const [created] = await db
    .insert(walletRefundRequests)
    .values({
      id: refId,
      reference,
      refundScope: input.refundScope,
      userUid,
      walletId: wallet.id,
      writerUid,
      topupTransactionId,
      tokenLedgerEntryId,
      tokenUnlockId,
      currency,
      minorUnits,
      amountMinor,
      purchasedTokensDelta,
      promoTokensDelta,
      tokensAlreadySpent,
      policyApplied,
      reason,
      status: 'requested',
      revokeAccess: input.refundScope === 'token_unlock',
      requestedByUid: userUid,
      createdAt: now,
      updatedAt: now,
    })
    .returning();

  await writeFinancialAuditLog({
    actorUid: userUid,
    actorRole: 'user',
    action: 'wallet_refund_requested',
    entityType: 'wallet_refund_request',
    entityId: created.id,
    details: {
      refundScope: created.refundScope,
      reference: created.reference,
      amountMinor: created.amountMinor,
      purchasedTokensDelta: created.purchasedTokensDelta,
      promoTokensDelta: created.promoTokensDelta,
      tokensAlreadySpent: created.tokensAlreadySpent,
      policyApplied: created.policyApplied,
    },
  });

  return {
    id: created.id,
    reference: created.reference,
    refundScope: created.refundScope as WalletRefundRequestItem['refundScope'],
    userUid: created.userUid,
    currency: created.currency,
    minorUnits: created.minorUnits,
    amountMinor: created.amountMinor,
    purchasedTokensDelta: created.purchasedTokensDelta,
    promoTokensDelta: created.promoTokensDelta,
    tokensAlreadySpent: created.tokensAlreadySpent,
    policyApplied: created.policyApplied,
    reason: created.reason,
    status: created.status as RefundStatus,
    revokeAccess: created.revokeAccess,
    adminNote: created.adminNote,
    processedAt: null,
    createdAt: formatDateLabel(created.createdAt),
  };
}

export async function adminReviewWalletRefund(
  adminUid: string,
  input: {
    refundId?: string;
    refundScope?: 'wallet_topup' | 'token_purchase' | 'token_unlock';
    targetId?: string;
    reason?: string;
    decision: 'under_review' | 'approved' | 'processed' | 'rejected';
    revokeAccess?: boolean;
    adminNote?: string;
  },
): Promise<WalletRefundRequestItem> {
  await ensureWalletDefaults();
  let targetRow: typeof walletRefundRequests.$inferSelect | null = null;

  if (input.refundId) {
    const rows = await db
      .select()
      .from(walletRefundRequests)
      .where(eq(walletRefundRequests.id, input.refundId))
      .limit(1);
    targetRow = rows[0] ?? null;
    if (!targetRow) throw new AppError(404, 'Wallet refund request not found.');
  } else if (input.refundScope && input.targetId) {
    // Allow admin to initiate and process directly
    let ownerUid = '';
    if (input.refundScope === 'wallet_topup') {
      const [t] = await db
        .select({ userUid: walletTopupTransactions.userUid })
        .from(walletTopupTransactions)
        .where(eq(walletTopupTransactions.id, input.targetId))
        .limit(1);
      if (!t) throw new AppError(404, 'Wallet top-up not found.');
      ownerUid = t.userUid;
    } else if (input.refundScope === 'token_purchase') {
      const [e] = await db
        .select({ userUid: tokenLedgerEntries.userUid })
        .from(tokenLedgerEntries)
        .where(eq(tokenLedgerEntries.id, input.targetId))
        .limit(1);
      if (!e) throw new AppError(404, 'Token purchase entry not found.');
      ownerUid = e.userUid;
    } else {
      const [u] = await db
        .select({ buyerUid: tokenUnlocks.buyerUid })
        .from(tokenUnlocks)
        .where(eq(tokenUnlocks.id, input.targetId))
        .limit(1);
      if (!u) throw new AppError(404, 'Token unlock not found.');
      ownerUid = u.buyerUid;
    }
    const created = await requestWalletRefund(ownerUid, {
      refundScope: input.refundScope,
      targetId: input.targetId,
      reason: input.reason?.trim() || 'Administrative reversal',
    });
    const [fetched] = await db
      .select()
      .from(walletRefundRequests)
      .where(eq(walletRefundRequests.id, created.id))
      .limit(1);
    targetRow = fetched ?? null;
  }

  if (!targetRow) throw new AppError(400, 'Specify refundId or (refundScope + targetId).');
  if (targetRow.status === 'processed' && input.decision !== 'processed') {
    throw new AppError(400, 'Processed wallet refunds cannot be reverted.');
  }

  const target = targetRow;
  const shouldRevoke =
    typeof input.revokeAccess === 'boolean' ? input.revokeAccess : target.revokeAccess;
  const now = new Date();

  const updated = await db.transaction(async (trx) => {
    const wLockRes = await trx.execute(
      sql`SELECT id, wallet_balance_minor, purchased_tokens_balance, promo_tokens_balance FROM reader_wallets WHERE id = ${target.walletId} FOR UPDATE`,
    );
    const lockedWallet = (wLockRes.rows?.[0] ?? null) as {
      id: string;
      wallet_balance_minor: number;
      purchased_tokens_balance: number;
      promo_tokens_balance: number;
    } | null;
    if (!lockedWallet) throw new AppError(404, 'Reader wallet not found.');

    let finalAmountMinor = target.amountMinor;
    let finalPurchasedDelta = target.purchasedTokensDelta;
    let finalPromoDelta = target.promoTokensDelta;
    let finalTokensSpent = target.tokensAlreadySpent;
    let finalPolicy = target.policyApplied;

    if (input.decision === 'processed' && target.status !== 'processed') {
      const currCash = Number(lockedWallet.wallet_balance_minor);
      const currPurchased = Number(lockedWallet.purchased_tokens_balance);
      const currPromo = Number(lockedWallet.promo_tokens_balance);

      if (target.refundScope === 'wallet_topup' && target.topupTransactionId) {
        const [topup] = await trx
          .select()
          .from(walletTopupTransactions)
          .where(eq(walletTopupTransactions.id, target.topupTransactionId))
          .limit(1);
        if (!topup) throw new AppError(404, 'Original top-up transaction missing.');

        const reversibleCash = Math.min(topup.amountMinor, currCash);
        finalAmountMinor = reversibleCash;
        if (reversibleCash <= 0) {
          throw new AppError(
            400,
            'Cannot reverse top-up because wallet monetary balance has already been spent on tokens. Reverse unspent tokens first.',
          );
        }
        finalPolicy =
          reversibleCash < topup.amountMinor
            ? 'partial_unspent_wallet_balance_reversed'
            : 'full_topup_reversed';

        const nextCash = currCash - reversibleCash;
        await trx
          .update(readerWallets)
          .set({ walletBalanceMinor: nextCash, updatedAt: now })
          .where(eq(readerWallets.id, lockedWallet.id));

        await trx
          .update(walletTopupTransactions)
          .set({ status: 'refunded', updatedAt: now })
          .where(eq(walletTopupTransactions.id, topup.id));

        await trx
          .insert(walletLedgerEntries)
          .values({
            id: `wled-${crypto.randomUUID()}`,
            reference: `WREV-${Date.now()}-${crypto.randomBytes(3).toString('hex').toUpperCase()}`,
            idempotencyKey: `wallet_refund:${target.id}`,
            walletId: lockedWallet.id,
            userUid: target.userUid,
            entryType: 'topup_reversal_debit',
            direction: 'debit',
            amountMinor: -reversibleCash,
            balanceAfterMinor: nextCash,
            currency: target.currency,
            minorUnits: target.minorUnits,
            status: 'completed',
            topupTransactionId: topup.id,
            refundId: target.id,
            actorUid: adminUid,
            environment: topup.environment,
            isTest: topup.isTest,
            description: `Wallet top-up reversal (${topup.txRef}): ${target.reason}`,
            metadata: { policyApplied: finalPolicy },
            createdAt: now,
            completedAt: now,
          })
          .onConflictDoNothing({ target: walletLedgerEntries.idempotencyKey });
      } else if (target.refundScope === 'token_purchase' && target.tokenLedgerEntryId) {
        const [origEntry] = await trx
          .select()
          .from(tokenLedgerEntries)
          .where(eq(tokenLedgerEntries.id, target.tokenLedgerEntryId))
          .limit(1);
        if (!origEntry) throw new AppError(404, 'Original token purchase entry missing.');

        const origQty = Math.max(0, origEntry.purchasedTokensDelta);
        const reversibleQty = Math.min(origQty, currPurchased);
        finalTokensSpent = Math.max(0, origQty - reversibleQty);
        if (reversibleQty <= 0) {
          throw new AppError(
            400,
            'All purchased tokens from this pack have already been spent. Reverse the individual content unlocks first if eligible.',
          );
        }

        const refundCashMinor =
          origQty > 0 ? Math.round((origEntry.monetaryValueMinor * reversibleQty) / origQty) : 0;
        finalAmountMinor = refundCashMinor;
        finalPurchasedDelta = -reversibleQty;
        finalPolicy =
          finalTokensSpent > 0
            ? 'partial_unspent_tokens_reversed_to_wallet'
            : 'full_token_pack_reversed_to_wallet';

        const nextCash = currCash + refundCashMinor;
        const nextPurchased = currPurchased - reversibleQty;

        await trx
          .update(readerWallets)
          .set({
            walletBalanceMinor: nextCash,
            purchasedTokensBalance: nextPurchased,
            updatedAt: now,
          })
          .where(eq(readerWallets.id, lockedWallet.id));

        const wLedId = `wled-${crypto.randomUUID()}`;
        await trx
          .insert(walletLedgerEntries)
          .values({
            id: wLedId,
            reference: `WTREF-${Date.now()}-${crypto.randomBytes(3).toString('hex').toUpperCase()}`,
            idempotencyKey: `wallet_refund:${target.id}`,
            walletId: lockedWallet.id,
            userUid: target.userUid,
            entryType: 'token_purchase_refund_credit',
            direction: 'credit',
            amountMinor: refundCashMinor,
            balanceAfterMinor: nextCash,
            currency: target.currency,
            minorUnits: target.minorUnits,
            status: 'completed',
            refundId: target.id,
            actorUid: adminUid,
            environment: origEntry.environment,
            isTest: origEntry.isTest,
            description: `Refunded ${reversibleQty} unspent purchased Book Tokens back to wallet (${finalTokensSpent} already spent).`,
            metadata: { tokensAlreadySpent: finalTokensSpent, policyApplied: finalPolicy },
            createdAt: now,
            completedAt: now,
          })
          .onConflictDoNothing({ target: walletLedgerEntries.idempotencyKey });

        await trx
          .insert(tokenLedgerEntries)
          .values({
            id: `tled-${crypto.randomUUID()}`,
            reference: `TREV-${Date.now()}-${crypto.randomBytes(3).toString('hex').toUpperCase()}`,
            idempotencyKey: `token_refund:${target.id}`,
            walletId: lockedWallet.id,
            userUid: target.userUid,
            entryType: 'token_reversal_debit',
            tokenPool: 'purchased',
            purchasedTokensDelta: -reversibleQty,
            promoTokensDelta: 0,
            totalTokensDelta: -reversibleQty,
            purchasedBalanceAfter: nextPurchased,
            promoBalanceAfter: currPromo,
            monetaryValueMinor: refundCashMinor,
            currency: target.currency,
            minorUnits: target.minorUnits,
            status: 'completed',
            walletLedgerEntryId: wLedId,
            refundId: target.id,
            actorUid: adminUid,
            environment: origEntry.environment,
            isTest: origEntry.isTest,
            description: `Reversed ${reversibleQty} unspent Book Tokens (${target.reason}).`,
            metadata: { tokensAlreadySpent: finalTokensSpent },
            createdAt: now,
          })
          .onConflictDoNothing({ target: tokenLedgerEntries.idempotencyKey });
      } else if (target.refundScope === 'token_unlock' && target.tokenUnlockId) {
        const [unlock] = await trx
          .select()
          .from(tokenUnlocks)
          .where(eq(tokenUnlocks.id, target.tokenUnlockId))
          .limit(1);
        if (!unlock) throw new AppError(404, 'Original token unlock not found.');

        const nextPurchased = currPurchased + unlock.purchasedTokensUsed;
        const nextPromo = currPromo + unlock.promoTokensUsed;
        finalPurchasedDelta = unlock.purchasedTokensUsed;
        finalPromoDelta = unlock.promoTokensUsed;
        finalAmountMinor = unlock.attributedGrossMinor;
        finalPolicy = shouldRevoke
          ? 'tokens_returned_writer_reversed_access_revoked'
          : 'tokens_returned_writer_reversed_access_kept';

        await trx
          .update(readerWallets)
          .set({
            purchasedTokensBalance: nextPurchased,
            promoTokensBalance: nextPromo,
            updatedAt: now,
          })
          .where(eq(readerWallets.id, lockedWallet.id));

        await trx
          .update(tokenUnlocks)
          .set({ status: 'refunded', updatedAt: now })
          .where(eq(tokenUnlocks.id, unlock.id));

        if (shouldRevoke) {
          await trx
            .update(contentEntitlements)
            .set({
              status: 'revoked',
              revokedAt: now,
              revokeReason: `token_unlock_refund: ${target.reason}`,
            })
            .where(eq(contentEntitlements.tokenUnlockId, unlock.id));
        }

        const pool: 'purchased' | 'promotional' | 'mixed' =
          unlock.purchasedTokensUsed > 0 && unlock.promoTokensUsed > 0
            ? 'mixed'
            : unlock.promoTokensUsed > 0
              ? 'promotional'
              : 'purchased';

        await trx
          .insert(tokenLedgerEntries)
          .values({
            id: `tled-${crypto.randomUUID()}`,
            reference: `TCREF-${Date.now()}-${crypto.randomBytes(3).toString('hex').toUpperCase()}`,
            idempotencyKey: `token_unlock_refund:${target.id}`,
            walletId: lockedWallet.id,
            userUid: target.userUid,
            entryType: 'token_refund_credit',
            tokenPool: pool,
            purchasedTokensDelta: unlock.purchasedTokensUsed,
            promoTokensDelta: unlock.promoTokensUsed,
            totalTokensDelta: unlock.tokensCharged,
            purchasedBalanceAfter: nextPurchased,
            promoBalanceAfter: nextPromo,
            monetaryValueMinor: unlock.attributedGrossMinor,
            currency: unlock.currency,
            minorUnits: unlock.minorUnits,
            status: 'completed',
            publicationId: unlock.publicationId,
            tokenUnlockId: unlock.id,
            refundId: target.id,
            actorUid: adminUid,
            environment: unlock.environment,
            isTest: unlock.isTest,
            description: `Returned ${unlock.tokensCharged} Book Tokens for refunded unlock of "${unlock.publicationTitleSnapshot}".`,
            metadata: { revokeAccess: shouldRevoke },
            createdAt: now,
          })
          .onConflictDoNothing({ target: tokenLedgerEntries.idempotencyKey });

        // Reverse writer monetary earnings ledger entry (matching original pending/available bucket)
        const [origCredit] = await trx
          .select({ availabilityStatus: writerEarningsLedger.availabilityStatus })
          .from(writerEarningsLedger)
          .where(eq(writerEarningsLedger.idempotencyKey, `token_unlock:${unlock.id}`))
          .limit(1);
        const origStatus = origCredit?.availabilityStatus === 'pending' ? 'pending' : 'available';

        await trx
          .insert(writerEarningsLedger)
          .values({
            id: `led-${crypto.randomUUID()}`,
            writerUid: unlock.writerUid,
            tokenUnlockId: unlock.id,
            publicationId: unlock.publicationId,
            refundId: target.id,
            entryType: 'refund_debit',
            sourceType: 'refund',
            idempotencyKey: `wallet_refund_writer:${target.id}`,
            tokensSpent: -unlock.tokensCharged,
            purchasedTokensSpent: -unlock.purchasedTokensUsed,
            promoTokensSpent: -unlock.promoTokensUsed,
            currency: unlock.currency,
            minorUnits: unlock.minorUnits,
            grossAmountMinor: -unlock.attributedGrossMinor,
            processingFeeMinor: 0,
            platformCommissionMinor: -unlock.platformCommissionMinor,
            taxAmountMinor: -unlock.taxAmountMinor,
            netAmountMinor: -unlock.writerNetMinor,
            availabilityStatus: origStatus,
            environment: unlock.environment,
            isTest: unlock.isTest,
            description: `Token unlock refund reversal for "${unlock.publicationTitleSnapshot}" (${unlock.reference})`,
            createdAt: now,
          })
          .onConflictDoNothing({ target: writerEarningsLedger.idempotencyKey });
      }
    }

    const [u] = await trx
      .update(walletRefundRequests)
      .set({
        status: input.decision,
        revokeAccess: shouldRevoke,
        amountMinor: finalAmountMinor,
        purchasedTokensDelta: finalPurchasedDelta,
        promoTokensDelta: finalPromoDelta,
        tokensAlreadySpent: finalTokensSpent,
        policyApplied: finalPolicy,
        adminNote: input.adminNote?.trim().slice(0, 400) || target.adminNote,
        reviewedByUid: adminUid,
        processedAt: input.decision === 'processed' ? now : target.processedAt,
        updatedAt: now,
      })
      .where(eq(walletRefundRequests.id, target.id))
      .returning();

    return u;
  });

  await writeFinancialAuditLog({
    actorUid: adminUid,
    actorRole: 'admin',
    action: `wallet_refund_${input.decision}`,
    entityType: 'wallet_refund_request',
    entityId: updated.id,
    details: {
      refundScope: updated.refundScope,
      amountMinor: updated.amountMinor,
      purchasedTokensDelta: updated.purchasedTokensDelta,
      promoTokensDelta: updated.promoTokensDelta,
      tokensAlreadySpent: updated.tokensAlreadySpent,
      policyApplied: updated.policyApplied,
      revokeAccess: updated.revokeAccess,
    },
  });

  return {
    id: updated.id,
    reference: updated.reference,
    refundScope: updated.refundScope as WalletRefundRequestItem['refundScope'],
    userUid: updated.userUid,
    currency: updated.currency,
    minorUnits: updated.minorUnits,
    amountMinor: updated.amountMinor,
    purchasedTokensDelta: updated.purchasedTokensDelta,
    promoTokensDelta: updated.promoTokensDelta,
    tokensAlreadySpent: updated.tokensAlreadySpent,
    policyApplied: updated.policyApplied,
    reason: updated.reason,
    status: updated.status as RefundStatus,
    revokeAccess: updated.revokeAccess,
    adminNote: updated.adminNote,
    processedAt: updated.processedAt ? formatDateLabel(updated.processedAt) : null,
    createdAt: formatDateLabel(updated.createdAt),
  };
}

// ============================================================================
// ADMIN WALLET, TOKEN PACKAGE, PROMO CAMPAIGN & ADJUSTMENT CONTROLS
// ============================================================================

export async function getAdminWalletFinanceDashboard(filters?: {
  country?: string;
  currency?: string;
  dateRange?: 'all' | '7d' | '30d' | '90d';
  userQuery?: string;
}): Promise<AdminWalletFinanceData> {
  await ensureWalletDefaults();

  const [markets, allWallets, allTopups, allUnlocks, allTokenLedgers, allPackages, allPromos, allRefunds] =
    await Promise.all([
      listMarkets(false),
      db.select().from(readerWallets).orderBy(desc(readerWallets.updatedAt)).limit(250),
      db.select().from(walletTopupTransactions).orderBy(desc(walletTopupTransactions.createdAt)).limit(250),
      db.select().from(tokenUnlocks).orderBy(desc(tokenUnlocks.createdAt)).limit(250),
      db.select().from(tokenLedgerEntries).orderBy(desc(tokenLedgerEntries.createdAt)).limit(500),
      db
        .select()
        .from(tokenPackages)
        .orderBy(asc(tokenPackages.countryCode), asc(tokenPackages.sortOrder)),
      db.select().from(promoTokenCampaigns).orderBy(desc(promoTokenCampaigns.createdAt)),
      db.select().from(walletRefundRequests).orderBy(desc(walletRefundRequests.createdAt)).limit(120),
    ]);

  const userUids = Array.from(
    new Set([
      ...allWallets.map((w) => w.userUid),
      ...allTopups.map((t) => t.userUid),
      ...allUnlocks.flatMap((u) => [u.buyerUid, u.writerUid]),
      ...allRefunds.map((r) => r.userUid),
    ]),
  );
  const userRows =
    userUids.length > 0
      ? await db
          .select({ uid: users.uid, displayName: users.displayName, handle: users.handle, email: users.email })
          .from(users)
          .where(inArray(users.uid, userUids))
      : [];
  const userMap = new Map(userRows.map((u) => [u.uid, u]));
  const marketMap = new Map(markets.map((m) => [m.countryCode, m]));

  const nowMs = Date.now();
  const cutoffMs =
    filters?.dateRange === '7d'
      ? nowMs - 7 * 24 * 60 * 60 * 1000
      : filters?.dateRange === '30d'
        ? nowMs - 30 * 24 * 60 * 60 * 1000
        : filters?.dateRange === '90d'
          ? nowMs - 90 * 24 * 60 * 60 * 1000
          : 0;
  const query = filters?.userQuery?.trim().toLowerCase() ?? '';

  const matchUser = (uid: string, emailFallback?: string) => {
    if (!query) return true;
    const u = userMap.get(uid);
    return (
      uid.toLowerCase().includes(query) ||
      (u?.handle ?? '').toLowerCase().includes(query) ||
      (u?.email ?? emailFallback ?? '').toLowerCase().includes(query) ||
      (u?.displayName ?? '').toLowerCase().includes(query)
    );
  };

  const filteredTopups = allTopups.filter((t) => {
    if (filters?.country && filters.country !== 'all' && t.countryCode !== filters.country) return false;
    if (filters?.currency && filters.currency !== 'all' && t.currency !== filters.currency) return false;
    if (cutoffMs > 0 && t.createdAt.getTime() < cutoffMs) return false;
    if (query && !t.txRef.toLowerCase().includes(query) && !matchUser(t.userUid, t.userEmailSnapshot)) {
      return false;
    }
    return true;
  });

  const filteredUnlocks = allUnlocks.filter((u) => {
    if (filters?.country && filters.country !== 'all' && u.countryCode !== filters.country) return false;
    if (filters?.currency && filters.currency !== 'all' && u.currency !== filters.currency) return false;
    if (cutoffMs > 0 && u.createdAt.getTime() < cutoffMs) return false;
    if (
      query &&
      !u.reference.toLowerCase().includes(query) &&
      !u.publicationTitleSnapshot.toLowerCase().includes(query) &&
      !matchUser(u.buyerUid) &&
      !matchUser(u.writerUid)
    ) {
      return false;
    }
    return true;
  });

  // Per-currency aggregation (strictly separated)
  const currMap = new Map<
    string,
    AdminWalletFinanceData['summaryByCurrency'][number]
  >();
  const ensureCurr = (currency: string, minorUnits: number) => {
    let slot = currMap.get(currency);
    if (!slot) {
      slot = {
        currency,
        minorUnits,
        walletsCount: 0,
        totalWalletBalanceMinor: 0,
        totalTopupsMinor: 0,
        successfulTopupsCount: 0,
        failedTopupsCount: 0,
        unlocksCount: 0,
        attributedGrossMinor: 0,
        platformCommissionMinor: 0,
        writerNetMinor: 0,
        refundedMinor: 0,
      };
      currMap.set(currency, slot);
    }
    return slot;
  };

  let purchasedTokensOutstanding = 0;
  let promoTokensOutstanding = 0;
  for (const w of allWallets) {
    const slot = ensureCurr(w.currency, w.minorUnits);
    slot.walletsCount += 1;
    slot.totalWalletBalanceMinor += w.walletBalanceMinor;
    purchasedTokensOutstanding += w.purchasedTokensBalance;
    promoTokensOutstanding += w.promoTokensBalance;
  }

  const countryMap = new Map<string, AdminWalletFinanceData['revenueByCountry'][number]>();
  const ensureCountry = (countryCode: string, currency: string, minorUnits: number) => {
    let slot = countryMap.get(countryCode);
    if (!slot) {
      slot = {
        countryCode,
        countryName: marketMap.get(countryCode)?.countryName ?? countryCode,
        currency,
        minorUnits,
        topupsMinor: 0,
        unlocksCount: 0,
        attributedGrossMinor: 0,
        platformCommissionMinor: 0,
        writerNetMinor: 0,
      };
      countryMap.set(countryCode, slot);
    }
    return slot;
  };

  for (const t of filteredTopups) {
    const cSlot = ensureCurr(t.currency, t.minorUnits);
    const mSlot = ensureCountry(t.countryCode, t.currency, t.minorUnits);
    if (t.status === 'successful') {
      cSlot.successfulTopupsCount += 1;
      cSlot.totalTopupsMinor += t.amountMinor;
      mSlot.topupsMinor += t.amountMinor;
    } else if (t.status === 'failed' || t.status === 'cancelled' || t.status === 'abandoned') {
      cSlot.failedTopupsCount += 1;
    } else if (t.status === 'refunded') {
      cSlot.refundedMinor += t.amountMinor;
    }
  }

  const pubRevMap = new Map<string, AdminWalletFinanceData['revenueByPublication'][number]>();
  for (const u of filteredUnlocks) {
    if (u.status !== 'completed') continue;
    const cSlot = ensureCurr(u.currency, u.minorUnits);
    const mSlot = ensureCountry(u.countryCode, u.currency, u.minorUnits);
    cSlot.unlocksCount += 1;
    cSlot.attributedGrossMinor += u.attributedGrossMinor;
    cSlot.platformCommissionMinor += u.platformCommissionMinor;
    cSlot.writerNetMinor += u.writerNetMinor;

    mSlot.unlocksCount += 1;
    mSlot.attributedGrossMinor += u.attributedGrossMinor;
    mSlot.platformCommissionMinor += u.platformCommissionMinor;
    mSlot.writerNetMinor += u.writerNetMinor;

    const pKey = `${u.publicationId}::${u.currency}`;
    const writer = userMap.get(u.writerUid);
    const pSlot = pubRevMap.get(pKey) ?? {
      publicationId: u.publicationId,
      title: u.publicationTitleSnapshot,
      format: u.publicationFormatSnapshot,
      writerName: writer?.displayName ?? 'Writer',
      currency: u.currency,
      minorUnits: u.minorUnits,
      unlocksCount: 0,
      tokensSpent: 0,
      attributedGrossMinor: 0,
      platformCommissionMinor: 0,
      writerNetMinor: 0,
    };
    pSlot.unlocksCount += 1;
    pSlot.tokensSpent += u.tokensCharged;
    pSlot.attributedGrossMinor += u.attributedGrossMinor;
    pSlot.platformCommissionMinor += u.platformCommissionMinor;
    pSlot.writerNetMinor += u.writerNetMinor;
    pubRevMap.set(pKey, pSlot);
  }

  let purchasedTokensIssued = 0;
  let promoTokensIssued = 0;
  let tokensSpent = 0;
  for (const e of allTokenLedgers) {
    if (e.entryType === 'token_purchase_credit' && e.purchasedTokensDelta > 0) {
      purchasedTokensIssued += e.purchasedTokensDelta;
    }
    if (e.entryType === 'promo_token_credit' && e.promoTokensDelta > 0) {
      promoTokensIssued += e.promoTokensDelta;
    }
    if (e.entryType === 'content_unlock_debit' && e.totalTokensDelta < 0) {
      tokensSpent += Math.abs(e.totalTokensDelta);
    }
  }

  return {
    summaryByCurrency: Array.from(currMap.values()),
    tokenTotals: {
      totalTokensIssued: purchasedTokensIssued + promoTokensIssued,
      purchasedTokensIssued,
      promoTokensIssued,
      tokensSpent,
      purchasedTokensOutstanding,
      promoTokensOutstanding,
      unlocksCount: filteredUnlocks.filter((u) => u.status === 'completed').length,
    },
    revenueByCountry: Array.from(countryMap.values()),
    revenueByPublication: Array.from(pubRevMap.values()).sort(
      (a, b) => b.attributedGrossMinor - a.attributedGrossMinor,
    ),
    packages: allPackages.map(mapTokenPackage),
    promoCampaigns: allPromos.map(mapPromoCampaign),
    topups: filteredTopups.slice(0, 120).map((t) => {
      const u = userMap.get(t.userUid);
      return {
        id: t.id,
        txRef: t.txRef,
        walletId: t.walletId,
        userUid: t.userUid,
        userEmail: t.userEmailSnapshot,
        userHandle: u?.handle ?? null,
        providerCode: t.providerCode,
        providerTransactionId: t.providerTransactionId,
        environment: t.environment === 'live' ? 'live' : 'test',
        isTest: t.isTest,
        countryCode: t.countryCode,
        countryName: marketMap.get(t.countryCode)?.countryName ?? t.countryCode,
        currency: t.currency,
        minorUnits: t.minorUnits,
        amountMinor: t.amountMinor,
        processingFeeMinor: t.processingFeeMinor,
        paymentMethod: t.paymentMethod,
        status: t.status as PaymentTransactionStatus,
        checkoutUrl: t.checkoutUrl,
        verificationSource: t.verificationSource,
        failureReason: t.failureReason,
        verifiedAt: t.verifiedAt ? formatDateLabel(t.verifiedAt) : null,
        createdAt: formatDateLabel(t.createdAt),
      };
    }),
    unlocks: filteredUnlocks.slice(0, 120).map((u) => {
      const buyer = userMap.get(u.buyerUid);
      const writer = userMap.get(u.writerUid);
      return {
        id: u.id,
        reference: u.reference,
        buyerUid: u.buyerUid,
        buyerHandle: buyer?.handle ?? null,
        buyerEmail: buyer?.email ?? null,
        writerUid: u.writerUid,
        writerName: writer?.displayName ?? 'Writer',
        writerHandle: writer?.handle ?? 'writer',
        publicationId: u.publicationId,
        publicationTitle: u.publicationTitleSnapshot,
        publicationSlug: u.publicationSlugSnapshot,
        publicationFormat: u.publicationFormatSnapshot,
        tokensCharged: u.tokensCharged,
        purchasedTokensUsed: u.purchasedTokensUsed,
        promoTokensUsed: u.promoTokensUsed,
        countryCode: u.countryCode,
        currency: u.currency,
        minorUnits: u.minorUnits,
        tokenUnitValueMinor: u.tokenUnitValueMinor,
        attributedGrossMinor: u.attributedGrossMinor,
        platformCommissionBps: u.platformCommissionBps,
        writerRevenueShareBps: u.writerRevenueShareBps,
        platformCommissionMinor: u.platformCommissionMinor,
        processingFeeMinor: u.processingFeeMinor,
        taxAmountMinor: u.taxAmountMinor,
        writerNetMinor: u.writerNetMinor,
        promoPolicyApplied: u.promoPolicyApplied,
        status: (u.status === 'refunded' || u.status === 'reversed'
          ? u.status
          : 'completed') as TokenUnlockItem['status'],
        environment: u.environment === 'live' ? 'live' : 'test',
        isTest: u.isTest,
        createdAt: formatDateLabel(u.createdAt),
      };
    }),
    walletRefunds: allRefunds.map((r) => {
      const u = userMap.get(r.userUid);
      return {
        id: r.id,
        reference: r.reference,
        refundScope: (r.refundScope === 'token_purchase' || r.refundScope === 'token_unlock'
          ? r.refundScope
          : 'wallet_topup') as WalletRefundRequestItem['refundScope'],
        userUid: r.userUid,
        userHandle: u?.handle ?? null,
        userEmail: u?.email ?? null,
        currency: r.currency,
        minorUnits: r.minorUnits,
        amountMinor: r.amountMinor,
        purchasedTokensDelta: r.purchasedTokensDelta,
        promoTokensDelta: r.promoTokensDelta,
        tokensAlreadySpent: r.tokensAlreadySpent,
        policyApplied: r.policyApplied,
        reason: r.reason,
        status: r.status as RefundStatus,
        revokeAccess: r.revokeAccess,
        adminNote: r.adminNote,
        processedAt: r.processedAt ? formatDateLabel(r.processedAt) : null,
        createdAt: formatDateLabel(r.createdAt),
      };
    }),
    wallets: allWallets
      .filter((w) => matchUser(w.userUid))
      .slice(0, 120)
      .map((w) => {
        const u = userMap.get(w.userUid);
        return {
          id: w.id,
          userUid: w.userUid,
          userHandle: u?.handle ?? 'reader',
          userEmail: u?.email ?? '',
          countryCode: w.countryCode,
          currency: w.currency,
          minorUnits: w.minorUnits,
          walletBalanceMinor: w.walletBalanceMinor,
          purchasedTokensBalance: w.purchasedTokensBalance,
          promoTokensBalance: w.promoTokensBalance,
          status: (w.status === 'restricted' || w.status === 'frozen'
            ? w.status
            : 'active') as WalletStatus,
        };
      }),
  };
}

export async function adminSaveTokenPackage(
  adminUid: string,
  input: {
    id?: string;
    countryCode: string;
    name: string;
    description?: string;
    tokenQuantity: number;
    bonusTokens?: number;
    priceMinor: number;
    isPromotional?: boolean;
    enabled?: boolean;
    sortOrder?: number;
  },
): Promise<TokenPackageItem> {
  await ensureWalletDefaults();
  const market = await getMarketByCurrencyOrCountry(input.countryCode);
  if (!market) throw new AppError(400, `Market "${input.countryCode}" not found.`);

  const name = input.name.trim().slice(0, 60);
  if (name.length < 2) throw new AppError(400, 'Enter a package name.');
  const tokenQuantity = Math.floor(Number(input.tokenQuantity));
  const bonusTokens = Math.max(0, Math.floor(Number(input.bonusTokens ?? 0)));
  const priceMinor = Math.round(Number(input.priceMinor));
  if (!Number.isFinite(tokenQuantity) || tokenQuantity <= 0) {
    throw new AppError(400, 'Token quantity must be a positive integer.');
  }
  if (!Number.isFinite(priceMinor) || priceMinor <= 0) {
    throw new AppError(400, 'Package price must be positive.');
  }

  const now = new Date();
  let saved: typeof tokenPackages.$inferSelect;
  if (input.id) {
    const [updated] = await db
      .update(tokenPackages)
      .set({
        countryCode: market.countryCode,
        currency: market.currency,
        minorUnits: market.minorUnits,
        name,
        description: (input.description ?? '').trim().slice(0, 240),
        tokenQuantity,
        bonusTokens,
        priceMinor,
        isPromotional: Boolean(input.isPromotional || bonusTokens > 0),
        enabled: typeof input.enabled === 'boolean' ? input.enabled : true,
        sortOrder: typeof input.sortOrder === 'number' ? Math.round(input.sortOrder) : 0,
        updatedAt: now,
      })
      .where(eq(tokenPackages.id, input.id))
      .returning();
    if (!updated) throw new AppError(404, 'Token package not found.');
    saved = updated;
  } else {
    const pkgId = `pkg-${market.countryCode.toLowerCase()}-${crypto.randomBytes(4).toString('hex')}`;
    const [created] = await db
      .insert(tokenPackages)
      .values({
        id: pkgId,
        countryCode: market.countryCode,
        currency: market.currency,
        minorUnits: market.minorUnits,
        name,
        description: (input.description ?? '').trim().slice(0, 240),
        tokenQuantity,
        bonusTokens,
        priceMinor,
        isPromotional: Boolean(input.isPromotional || bonusTokens > 0),
        enabled: typeof input.enabled === 'boolean' ? input.enabled : true,
        sortOrder: typeof input.sortOrder === 'number' ? Math.round(input.sortOrder) : 10,
        createdAt: now,
        updatedAt: now,
      })
      .returning();
    saved = created;
  }

  await writeFinancialAuditLog({
    actorUid: adminUid,
    actorRole: 'admin',
    action: input.id ? 'token_package_updated' : 'token_package_created',
    entityType: 'token_package',
    entityId: saved.id,
    details: {
      countryCode: saved.countryCode,
      name: saved.name,
      tokenQuantity: saved.tokenQuantity,
      bonusTokens: saved.bonusTokens,
      priceMinor: saved.priceMinor,
      enabled: saved.enabled,
    },
  });

  return mapTokenPackage(saved);
}

export async function adminDeleteTokenPackage(adminUid: string, packageId: string): Promise<void> {
  await ensureWalletDefaults();
  // Soft-disable if referenced by ledger entries to preserve immutable audit trails; delete otherwise
  const refs = await db
    .select({ id: tokenLedgerEntries.id })
    .from(tokenLedgerEntries)
    .where(eq(tokenLedgerEntries.tokenPackageId, packageId))
    .limit(1);

  if (refs.length > 0) {
    await db
      .update(tokenPackages)
      .set({ enabled: false, updatedAt: new Date() })
      .where(eq(tokenPackages.id, packageId));
  } else {
    await db.delete(tokenPackages).where(eq(tokenPackages.id, packageId));
  }

  await writeFinancialAuditLog({
    actorUid: adminUid,
    actorRole: 'admin',
    action: refs.length > 0 ? 'token_package_disabled' : 'token_package_deleted',
    entityType: 'token_package',
    entityId: packageId,
    details: { hadLedgerReferences: refs.length > 0 },
  });
}

export async function adminReorderTokenPackages(
  adminUid: string,
  orderedIds: string[],
): Promise<void> {
  await db.transaction(async (trx) => {
    for (let i = 0; i < orderedIds.length; i += 1) {
      await trx
        .update(tokenPackages)
        .set({ sortOrder: i + 1, updatedAt: new Date() })
        .where(eq(tokenPackages.id, orderedIds[i]));
    }
  });
  await writeFinancialAuditLog({
    actorUid: adminUid,
    actorRole: 'admin',
    action: 'token_packages_reordered',
    entityType: 'token_package',
    entityId: 'batch',
    details: { orderedIds },
  });
}

export async function adminSavePromoCampaign(
  adminUid: string,
  input: {
    id?: string;
    code: string;
    name: string;
    description?: string;
    countryCode?: string | null;
    bonusTokens: number;
    maxRedemptions?: number | null;
    earnsWriterCash?: boolean;
    enabled?: boolean;
  },
): Promise<PromoTokenCampaignItem> {
  await ensureWalletDefaults();
  const code = input.code.trim().toUpperCase().replace(/[^A-Z0-9_-]/g, '').slice(0, 32);
  if (code.length < 3) throw new AppError(400, 'Promo code must be at least 3 alphanumeric characters.');
  const name = input.name.trim().slice(0, 80);
  if (name.length < 2) throw new AppError(400, 'Enter a campaign name.');
  const bonusTokens = Math.floor(Number(input.bonusTokens));
  if (!Number.isFinite(bonusTokens) || bonusTokens <= 0 || bonusTokens > 10000) {
    throw new AppError(400, 'Bonus tokens must be between 1 and 10,000.');
  }

  const now = new Date();
  let saved: typeof promoTokenCampaigns.$inferSelect;
  if (input.id) {
    const [u] = await db
      .update(promoTokenCampaigns)
      .set({
        code,
        name,
        description: (input.description ?? '').trim().slice(0, 300),
        countryCode: input.countryCode ? input.countryCode.trim().toUpperCase() : null,
        bonusTokens,
        maxRedemptions:
          typeof input.maxRedemptions === 'number' && input.maxRedemptions > 0
            ? Math.floor(input.maxRedemptions)
            : null,
        earnsWriterCash: Boolean(input.earnsWriterCash),
        enabled: typeof input.enabled === 'boolean' ? input.enabled : true,
        updatedAt: now,
      })
      .where(eq(promoTokenCampaigns.id, input.id))
      .returning();
    if (!u) throw new AppError(404, 'Promo campaign not found.');
    saved = u;
  } else {
    const [c] = await db
      .insert(promoTokenCampaigns)
      .values({
        id: `promo-${crypto.randomBytes(4).toString('hex')}`,
        code,
        name,
        description: (input.description ?? '').trim().slice(0, 300),
        countryCode: input.countryCode ? input.countryCode.trim().toUpperCase() : null,
        bonusTokens,
        maxRedemptions:
          typeof input.maxRedemptions === 'number' && input.maxRedemptions > 0
            ? Math.floor(input.maxRedemptions)
            : null,
        earnsWriterCash: Boolean(input.earnsWriterCash),
        enabled: typeof input.enabled === 'boolean' ? input.enabled : true,
        createdByUid: adminUid,
        createdAt: now,
        updatedAt: now,
      })
      .returning();
    saved = c;
  }

  await writeFinancialAuditLog({
    actorUid: adminUid,
    actorRole: 'admin',
    action: input.id ? 'promo_campaign_updated' : 'promo_campaign_created',
    entityType: 'promo_token_campaign',
    entityId: saved.id,
    details: { code: saved.code, bonusTokens: saved.bonusTokens, enabled: saved.enabled },
  });

  return mapPromoCampaign(saved);
}

export async function adminAdjustUserWallet(
  adminUid: string,
  input: {
    targetUid: string;
    adjustmentKind: 'wallet_monetary' | 'promo_tokens' | 'purchased_tokens';
    delta: number;
    reason: string;
    walletStatus?: WalletStatus;
  },
): Promise<ReaderWalletSummary> {
  await ensureWalletDefaults();
  const reason = input.reason.trim().slice(0, 300);
  if (reason.length < 4) throw new AppError(400, 'Provide a clear audit reason for this adjustment.');
  const delta = Math.round(Number(input.delta));
  if (!Number.isFinite(delta) || (delta === 0 && !input.walletStatus)) {
    throw new AppError(400, 'Specify a non-zero adjustment delta or a wallet status change.');
  }

  const walletInit = await ensureUserWallet(input.targetUid);
  const now = new Date();
  const idemKey = `admin_adj:${adminUid}:${input.targetUid}:${crypto.randomUUID()}`;

  await db.transaction(async (trx) => {
    const wLockRes = await trx.execute(
      sql`SELECT id, status, wallet_balance_minor, purchased_tokens_balance, promo_tokens_balance FROM reader_wallets WHERE id = ${walletInit.id} FOR UPDATE`,
    );
    const locked = (wLockRes.rows?.[0] ?? null) as {
      id: string;
      status: string;
      wallet_balance_minor: number;
      purchased_tokens_balance: number;
      promo_tokens_balance: number;
    } | null;
    if (!locked) throw new AppError(404, 'Wallet not found.');

    let nextCash = Number(locked.wallet_balance_minor);
    let nextPurchased = Number(locked.purchased_tokens_balance);
    let nextPromo = Number(locked.promo_tokens_balance);

    if (input.adjustmentKind === 'wallet_monetary') {
      nextCash += delta;
      if (nextCash < 0) throw new AppError(400, 'Adjustment would result in a negative wallet balance.');
    } else if (input.adjustmentKind === 'promo_tokens') {
      nextPromo += delta;
      if (nextPromo < 0) throw new AppError(400, 'Adjustment would result in a negative promotional token balance.');
    } else {
      nextPurchased += delta;
      if (nextPurchased < 0) throw new AppError(400, 'Adjustment would result in a negative purchased token balance.');
    }

    await trx
      .update(readerWallets)
      .set({
        walletBalanceMinor: nextCash,
        purchasedTokensBalance: nextPurchased,
        promoTokensBalance: nextPromo,
        status: input.walletStatus ?? locked.status,
        updatedAt: now,
      })
      .where(eq(readerWallets.id, locked.id));

    if (delta !== 0 && input.adjustmentKind === 'wallet_monetary') {
      await trx.insert(walletLedgerEntries).values({
        id: `wled-${crypto.randomUUID()}`,
        reference: `WADJ-${Date.now()}-${crypto.randomBytes(3).toString('hex').toUpperCase()}`,
        idempotencyKey: idemKey,
        walletId: locked.id,
        userUid: input.targetUid,
        entryType: 'admin_adjustment',
        direction: delta > 0 ? 'credit' : 'debit',
        amountMinor: delta,
        balanceAfterMinor: nextCash,
        currency: walletInit.currency,
        minorUnits: walletInit.minorUnits,
        status: 'completed',
        actorUid: adminUid,
        environment: 'test',
        isTest: true,
        description: `Admin adjustment: ${reason}`,
        metadata: { reason, delta },
        createdAt: now,
        completedAt: now,
      });
    } else if (delta !== 0) {
      const isPromo = input.adjustmentKind === 'promo_tokens';
      await trx.insert(tokenLedgerEntries).values({
        id: `tled-${crypto.randomUUID()}`,
        reference: `TADJ-${Date.now()}-${crypto.randomBytes(3).toString('hex').toUpperCase()}`,
        idempotencyKey: idemKey,
        walletId: locked.id,
        userUid: input.targetUid,
        entryType: isPromo && delta > 0 ? 'promo_token_credit' : 'admin_adjustment',
        tokenPool: isPromo ? 'promotional' : 'purchased',
        purchasedTokensDelta: isPromo ? 0 : delta,
        promoTokensDelta: isPromo ? delta : 0,
        totalTokensDelta: delta,
        purchasedBalanceAfter: nextPurchased,
        promoBalanceAfter: nextPromo,
        monetaryValueMinor: 0,
        currency: walletInit.currency,
        minorUnits: walletInit.minorUnits,
        status: 'completed',
        actorUid: adminUid,
        environment: 'test',
        isTest: true,
        description: `Admin ${isPromo ? 'promotional' : 'purchased'} token adjustment: ${reason}`,
        metadata: { reason, delta },
        createdAt: now,
      });
    }
  });

  await writeFinancialAuditLog({
    actorUid: adminUid,
    actorRole: 'admin',
    action: 'admin_wallet_adjustment',
    entityType: 'reader_wallet',
    entityId: walletInit.id,
    details: {
      targetUid: input.targetUid,
      adjustmentKind: input.adjustmentKind,
      delta,
      walletStatus: input.walletStatus ?? null,
      reason,
    },
  });

  return getReaderWalletSummary(input.targetUid);
}

export async function adminUpdateMarketWalletConfig(
  adminUid: string,
  countryCode: string,
  patch: {
    walletFundingEnabled?: boolean;
    tokenPurchasesEnabled?: boolean;
    walletMaxBalanceMinor?: number;
    walletTopupPresetsMinor?: number[];
    tokenUnitPriceMinor?: number;
    customTokenPurchaseEnabled?: boolean;
    minTokenPurchase?: number;
    maxTokenPurchase?: number;
  },
): Promise<CountryPaymentConfigItem> {
  await ensureWalletDefaults();
  const code = countryCode.trim().toUpperCase();
  const existing = await getMarketByCurrencyOrCountry(code);
  if (!existing) throw new AppError(404, `Market "${code}" not found.`);

  if (
    (patch.walletFundingEnabled === true || patch.tokenPurchasesEnabled === true) &&
    (existing.providerAvailability === 'requires_additional_provider' ||
      existing.providerCode === 'unassigned')
  ) {
    throw new AppError(
      400,
      `Wallet funding cannot be enabled for ${existing.countryName} (${existing.currency}) until a supported payment provider is integrated.`,
    );
  }

  const updateSet: Partial<typeof countryPaymentConfigs.$inferInsert> = {
    updatedAt: new Date(),
  };
  if (typeof patch.walletFundingEnabled === 'boolean') {
    updateSet.walletFundingEnabled = patch.walletFundingEnabled;
  }
  if (typeof patch.tokenPurchasesEnabled === 'boolean') {
    updateSet.tokenPurchasesEnabled = patch.tokenPurchasesEnabled;
  }
  if (typeof patch.walletMaxBalanceMinor === 'number' && patch.walletMaxBalanceMinor > 0) {
    updateSet.walletMaxBalanceMinor = Math.round(patch.walletMaxBalanceMinor);
  }
  if (Array.isArray(patch.walletTopupPresetsMinor)) {
    updateSet.walletTopupPresetsMinor = patch.walletTopupPresetsMinor
      .map((n) => Math.round(Number(n)))
      .filter((n) => Number.isFinite(n) && n > 0)
      .slice(0, 6);
  }
  if (typeof patch.tokenUnitPriceMinor === 'number' && patch.tokenUnitPriceMinor > 0) {
    updateSet.tokenUnitPriceMinor = Math.round(patch.tokenUnitPriceMinor);
  }
  if (typeof patch.customTokenPurchaseEnabled === 'boolean') {
    updateSet.customTokenPurchaseEnabled = patch.customTokenPurchaseEnabled;
  }
  if (typeof patch.minTokenPurchase === 'number' && patch.minTokenPurchase >= 1) {
    updateSet.minTokenPurchase = Math.floor(patch.minTokenPurchase);
  }
  if (typeof patch.maxTokenPurchase === 'number' && patch.maxTokenPurchase >= 1) {
    updateSet.maxTokenPurchase = Math.floor(patch.maxTokenPurchase);
  }

  await db
    .update(countryPaymentConfigs)
    .set(updateSet)
    .where(eq(countryPaymentConfigs.countryCode, code));

  await writeFinancialAuditLog({
    actorUid: adminUid,
    actorRole: 'admin',
    action: 'market_wallet_config_updated',
    entityType: 'country_payment_config',
    entityId: code,
    details: patch as Record<string, unknown>,
  });

  const refreshed = await getMarketByCurrencyOrCountry(code);
  if (!refreshed) throw new AppError(404, `Market "${code}" not found.`);
  return refreshed;
}

export async function listReaderTokenUnlocks(userUid: string): Promise<TokenUnlockItem[]> {
  await ensureWalletDefaults();
  const rows = await db
    .select()
    .from(tokenUnlocks)
    .where(eq(tokenUnlocks.buyerUid, userUid))
    .orderBy(desc(tokenUnlocks.createdAt))
    .limit(80);
  const writerUids = Array.from(new Set(rows.map((r) => r.writerUid)));
  const writerRows =
    writerUids.length > 0
      ? await db
          .select({ uid: users.uid, displayName: users.displayName, handle: users.handle })
          .from(users)
          .where(inArray(users.uid, writerUids))
      : [];
  const writerMap = new Map(writerRows.map((w) => [w.uid, w]));

  return rows.map((u) => {
    const w = writerMap.get(u.writerUid);
    return {
      id: u.id,
      reference: u.reference,
      buyerUid: u.buyerUid,
      writerUid: u.writerUid,
      writerName: w?.displayName ?? 'Writer',
      writerHandle: w?.handle ?? 'writer',
      publicationId: u.publicationId,
      publicationTitle: u.publicationTitleSnapshot,
      publicationSlug: u.publicationSlugSnapshot,
      publicationFormat: u.publicationFormatSnapshot,
      tokensCharged: u.tokensCharged,
      purchasedTokensUsed: u.purchasedTokensUsed,
      promoTokensUsed: u.promoTokensUsed,
      countryCode: u.countryCode,
      currency: u.currency,
      minorUnits: u.minorUnits,
      tokenUnitValueMinor: u.tokenUnitValueMinor,
      attributedGrossMinor: u.attributedGrossMinor,
      platformCommissionBps: u.platformCommissionBps,
      writerRevenueShareBps: u.writerRevenueShareBps,
      platformCommissionMinor: u.platformCommissionMinor,
      processingFeeMinor: u.processingFeeMinor,
      taxAmountMinor: u.taxAmountMinor,
      writerNetMinor: u.writerNetMinor,
      promoPolicyApplied: u.promoPolicyApplied,
      status: (u.status === 'refunded' || u.status === 'reversed'
        ? u.status
        : 'completed') as TokenUnlockItem['status'],
      environment: u.environment === 'live' ? 'live' : 'test',
      isTest: u.isTest,
      createdAt: formatDateLabel(u.createdAt),
    };
  });
}

// Keep unused imports clean — re-export helper if needed
export { getBuyerEntitlementSet, commissionSettings };
