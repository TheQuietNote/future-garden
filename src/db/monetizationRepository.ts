import crypto from 'crypto';
import { and, desc, eq, gte, inArray, or, sql } from 'drizzle-orm';
import { db } from './index.ts';
import {
  commissionSettings,
  contentEntitlements,
  countryPaymentConfigs,
  countryProviderAvailability,
  financialAuditLogs,
  notifications,
  paymentProviders,
  paymentTransactions,
  paymentWebhookEvents,
  payoutRequests,
  payoutTransactions,
  publications,
  purchases,
  refundsReversals,
  transactionVerifications,
  users,
  writerEarningsLedger,
  writerPayoutProfiles,
} from './schema.ts';
import { AppError, formatDateLabel } from './shared.ts';
import { getPaymentProvider, listRegisteredProviderCodes } from '../server/payments/paystackProvider.ts';
import {
  calculateFinancialBreakdown,
  encryptPayoutDestination,
} from '../server/payments/provider.ts';
import { formatMoneyMinor } from '../types/domain.ts';
import type {
  AdminTransactionItem,
  CommissionSettingItem,
  CountryPaymentConfigItem,
  CountryProviderAvailabilityItem,
  FinancialAuditLogItem,
  PaymentEnvironment,
  PaymentProviderConfigItem,
  PaymentTransactionStatus,
  PayoutRequestItem,
  PayoutRequestStatus,
  ProviderAvailabilityTier,
  PurchaseStatus,
  ReaderPurchaseItem,
  RefundReversalItem,
  RefundStatus,
  WebhookEventItem,
  WriterCurrencySummary,
  WriterEarningsDashboardData,
  WriterLedgerItem,
  WriterPayoutProfileView,
  WriterPublicationEarningRow,
} from '../types/domain.ts';

let defaultsEnsured = false;

export const DEFAULT_MARKETS: (typeof countryPaymentConfigs.$inferInsert)[] = [
  {
    countryCode: 'NG',
    countryName: 'Nigeria',
    currency: 'NGN',
    currencySymbol: '₦',
    minorUnits: 2,
    providerCode: 'paystack',
    providerAvailability: 'supported',
    availabilityReason:
      'Generally available on Paystack Nigeria with local NUBAN settlement, Cards, Bank Transfer, USSD, and Bank. Starter Business accounts carry an ₦8,000,000 lifetime cap and restricted automated Transfers.',
    enabled: true,
    paymentMethods: ['card', 'bank_transfer', 'ussd', 'bank'],
    payoutMethods: ['bank_transfer'],
    minTransactionMinor: 10000, // ₦100.00 (kobo)
    maxTransactionMinor: 50000000, // ₦500,000.00
    minPayoutMinor: 500000, // ₦5,000.00
    settlementSchedule: '7-day clearing hold · manual admin payout review',
    estimatedProcessingFeeBps: 150, // 1.5% Paystack Nigeria local rate
    processingFeeFixedMinor: 0,
    taxRateBps: 0,
    payoutsEnabled: true,
    walletFundingEnabled: true,
    tokenPurchasesEnabled: true,
    walletMaxBalanceMinor: 50000000,
    walletTopupPresetsMinor: [100000, 250000, 500000, 1000000],
    tokenUnitPriceMinor: 5000,
    customTokenPurchaseEnabled: true,
    minTokenPurchase: 5,
    maxTokenPurchase: 5000,
    notes: 'Nigeria local Cards, Bank Transfer, USSD, and Bank via Paystack.',
  },
  {
    countryCode: 'GH',
    countryName: 'Ghana',
    currency: 'GHS',
    currencySymbol: 'GH₵',
    minorUnits: 2,
    providerCode: 'paystack',
    providerAvailability: 'limited',
    availabilityReason:
      'Supported natively by Paystack (Cards + MTN/Telecel/AirtelTigo Mobile Money), but requires a separate Ghana-registered Paystack account and local GHS bank/MoMo settlement. Cannot settle under a Nigeria Paystack account.',
    enabled: true,
    paymentMethods: ['card', 'mobile_money'],
    payoutMethods: ['bank_transfer', 'mobile_money'],
    minTransactionMinor: 500, // GH₵5.00 (pesewas)
    maxTransactionMinor: 500000, // GH₵5,000.00
    minPayoutMinor: 5000, // GH₵50.00
    settlementSchedule: '7-day clearing hold · manual admin payout review',
    estimatedProcessingFeeBps: 195, // 1.95% Paystack Ghana local rate
    processingFeeFixedMinor: 0,
    taxRateBps: 0,
    payoutsEnabled: true,
    walletFundingEnabled: true,
    tokenPurchasesEnabled: true,
    walletMaxBalanceMinor: 500000,
    walletTopupPresetsMinor: [2000, 5000, 10000, 20000],
    tokenUnitPriceMinor: 80,
    customTokenPurchaseEnabled: true,
    minTokenPurchase: 5,
    maxTokenPurchase: 5000,
    notes: 'Ghana Cards and MTN/Telecel/AirtelTigo Mobile Money via Paystack (requires dedicated Ghana Paystack account for live settlement).',
  },
  {
    countryCode: 'KE',
    countryName: 'Kenya',
    currency: 'KES',
    currencySymbol: 'KES',
    minorUnits: 2,
    providerCode: 'paystack',
    providerAvailability: 'limited',
    availabilityReason:
      'Supported natively by Paystack (Cards + M-Pesa/Airtel Money), but requires a separate Kenya-registered Paystack account and local KES/M-Pesa settlement. Cannot settle under a Nigeria Paystack account.',
    enabled: true,
    paymentMethods: ['card', 'mobile_money'],
    payoutMethods: ['mobile_money', 'bank_transfer'],
    minTransactionMinor: 5000, // KES 50.00 (cents)
    maxTransactionMinor: 15000000, // KES 150,000.00
    minPayoutMinor: 100000, // KES 1,000.00
    settlementSchedule: '7-day clearing hold · manual admin payout review',
    estimatedProcessingFeeBps: 290, // 2.9% Paystack Kenya local rate
    processingFeeFixedMinor: 0,
    taxRateBps: 0,
    payoutsEnabled: true,
    walletFundingEnabled: true,
    tokenPurchasesEnabled: true,
    walletMaxBalanceMinor: 15000000,
    walletTopupPresetsMinor: [20000, 50000, 100000, 250000],
    tokenUnitPriceMinor: 650,
    customTokenPurchaseEnabled: true,
    minTokenPurchase: 5,
    maxTokenPurchase: 5000,
    notes: 'Kenya Cards and M-Pesa/Airtel Money via Paystack (requires dedicated Kenya Paystack account for live settlement).',
  },
  {
    countryCode: 'RW',
    countryName: 'Rwanda',
    currency: 'RWF',
    currencySymbol: 'RWF',
    minorUnits: 0, // Zero-decimal currency
    providerCode: 'unassigned',
    providerAvailability: 'requires_additional_provider',
    availabilityReason:
      'Paystack Rwanda is currently private beta / waitlist only and is not generally available for self-serve onboarding. RWF paid checkout and wallet funding remain disabled until an additional payment provider supporting Rwanda is integrated and assigned.',
    enabled: false,
    paymentMethods: [],
    payoutMethods: ['mobile_money', 'bank_transfer'],
    minTransactionMinor: 500, // RWF 500
    maxTransactionMinor: 1000000, // RWF 1,000,000
    minPayoutMinor: 10000, // RWF 10,000
    settlementSchedule: 'Pending additional provider onboarding',
    estimatedProcessingFeeBps: 300,
    processingFeeFixedMinor: 0,
    taxRateBps: 0,
    payoutsEnabled: false,
    walletFundingEnabled: false,
    tokenPurchasesEnabled: false,
    walletMaxBalanceMinor: 1000000,
    walletTopupPresetsMinor: [2000, 5000, 10000, 25000],
    tokenUnitPriceMinor: 60,
    customTokenPurchaseEnabled: false,
    minTokenPurchase: 5,
    maxTokenPurchase: 5000,
    notes: 'Rwanda (RWF) requires an additional payment provider; Paystack is not generally available in Rwanda.',
  },
];

export const DEFAULT_COUNTRY_PROVIDER_MATRIX: (typeof countryProviderAvailability.$inferInsert)[] = [
  {
    id: 'cpa-ng-paystack',
    countryCode: 'NG',
    providerCode: 'paystack',
    providerDisplayName: 'Paystack',
    availabilityStatus: 'supported',
    acceptsPayments: true,
    supportsSettlement: true,
    supportsRefunds: true,
    supportsAutomatedPayouts: false,
    supportedMethods: ['card', 'bank_transfer', 'ussd', 'bank'],
    accountRequirement: 'Nigeria Paystack account (Starter Business capped at ₦8M lifetime; Registered Business required for uncapped volume & Transfers).',
    notes: 'Primary verified launch market for Paystack.',
  },
  {
    id: 'cpa-gh-paystack',
    countryCode: 'GH',
    providerCode: 'paystack',
    providerDisplayName: 'Paystack',
    availabilityStatus: 'limited',
    acceptsPayments: true,
    supportsSettlement: false,
    supportsRefunds: true,
    supportsAutomatedPayouts: false,
    supportedMethods: ['card', 'mobile_money'],
    accountRequirement: 'Requires a separate Ghana-registered Paystack account and local GHS bank or Mobile Money settlement account (Starter Business capped at GHS 30,000).',
    notes: 'Functional in Paystack Test Mode; live GHS settlement cannot be routed through a Nigeria Paystack account.',
  },
  {
    id: 'cpa-ke-paystack',
    countryCode: 'KE',
    providerCode: 'paystack',
    providerDisplayName: 'Paystack',
    availabilityStatus: 'limited',
    acceptsPayments: true,
    supportsSettlement: false,
    supportsRefunds: true,
    supportsAutomatedPayouts: false,
    supportedMethods: ['card', 'mobile_money'],
    accountRequirement: 'Requires a separate Kenya-registered Paystack account and local KES/M-Pesa settlement account (Starter Business capped at KES 600,000).',
    notes: 'Functional in Paystack Test Mode; live KES settlement cannot be routed through a Nigeria Paystack account.',
  },
  {
    id: 'cpa-rw-paystack',
    countryCode: 'RW',
    providerCode: 'paystack',
    providerDisplayName: 'Paystack',
    availabilityStatus: 'requires_additional_provider',
    acceptsPayments: false,
    supportsSettlement: false,
    supportsRefunds: false,
    supportsAutomatedPayouts: false,
    supportedMethods: [],
    accountRequirement: 'Paystack Rwanda is private beta / waitlist only and not generally available.',
    notes: 'Checkout in RWF is intentionally disabled until a dedicated Rwanda-capable provider is integrated.',
  },
];

export async function ensureMonetizationDefaults(): Promise<void> {
  if (defaultsEnsured) return;

  // 1. Primary Payment Provider (Paystack — personal/Starter temporary account, test mode, live disabled)
  await db
    .insert(paymentProviders)
    .values({
      id: 'provider-paystack',
      code: 'paystack',
      displayName: 'Paystack',
      accountType: 'personal_temporary',
      environment: 'test',
      livePaymentsEnabled: false,
      liveEligibilityVerified: false,
      supportsSplitPayments: false,
      supportsAutomatedPayouts: false,
      enabled: true,
      configJson: {
        supportedCountries: ['NG'],
        limitedCountries: ['GH', 'KE'],
        unsupportedCountries: ['RW'],
        notes:
          'Temporary personal / Starter Business Paystack configuration. Keep Test Mode active until business registration, settlement terms, and Paystack merchant compliance are verified. Automated Transfers and marketplace splits remain disabled on temporary accounts.',
      },
    })
    .onConflictDoNothing({ target: paymentProviders.code });

  // 2. Country & Currency Market Configs
  for (const market of DEFAULT_MARKETS) {
    await db
      .insert(countryPaymentConfigs)
      .values(market)
      .onConflictDoNothing({ target: countryPaymentConfigs.countryCode });
  }

  // 3. Country-Specific Provider Availability Matrix
  for (const entry of DEFAULT_COUNTRY_PROVIDER_MATRIX) {
    await db
      .insert(countryProviderAvailability)
      .values(entry)
      .onConflictDoNothing({ target: countryProviderAvailability.id });
  }

  // 4. Default Commission Setting (15.00% platform commission, 0% tax, 7-day settlement hold)
  const existingCommission = await db
    .select({ id: commissionSettings.id })
    .from(commissionSettings)
    .where(eq(commissionSettings.isActive, true))
    .limit(1);

  if (existingCommission.length === 0) {
    await db
      .insert(commissionSettings)
      .values({
        id: 'comm-default-v1',
        name: 'Launch Standard Revenue Share',
        platformCommissionBps: 1500,
        taxRateBps: 0,
        settlementHoldDays: 7,
        isActive: true,
        notes: 'Default launch split: 15% platform commission, transparent processing fee deduction, 7-day hold before withdrawal eligibility.',
      })
      .onConflictDoNothing({ target: commissionSettings.id });
  }

  defaultsEnsured = true;
}

export async function writeFinancialAuditLog(params: {
  actorUid?: string | null;
  actorRole: 'user' | 'writer' | 'admin' | 'webhook' | 'system';
  action: string;
  entityType: string;
  entityId: string;
  environment?: PaymentEnvironment;
  details?: Record<string, unknown>;
}): Promise<void> {
  try {
    await db.insert(financialAuditLogs).values({
      id: `audit-${crypto.randomUUID()}`,
      actorUid: params.actorUid ?? null,
      actorRole: params.actorRole,
      action: params.action,
      entityType: params.entityType,
      entityId: params.entityId,
      environment: params.environment ?? 'test',
      details: params.details ?? {},
    });
  } catch (err) {
    console.error('Failed to write financial audit log:', err);
  }
}

function mapProviderAvailabilityRow(
  row: typeof countryProviderAvailability.$inferSelect,
): CountryProviderAvailabilityItem {
  const status: ProviderAvailabilityTier =
    row.availabilityStatus === 'limited' ||
    row.availabilityStatus === 'requires_additional_provider'
      ? row.availabilityStatus
      : 'supported';
  return {
    id: row.id,
    countryCode: row.countryCode,
    providerCode: row.providerCode,
    providerDisplayName: row.providerDisplayName,
    availabilityStatus: status,
    acceptsPayments: row.acceptsPayments,
    supportsSettlement: row.supportsSettlement,
    supportsRefunds: row.supportsRefunds,
    supportsAutomatedPayouts: row.supportsAutomatedPayouts,
    supportedMethods: row.supportedMethods ?? [],
    accountRequirement: row.accountRequirement,
    notes: row.notes,
  };
}

function mapMarketRow(
  r: typeof countryPaymentConfigs.$inferSelect,
  providerMatrix?: CountryProviderAvailabilityItem[],
): CountryPaymentConfigItem {
  const availability: ProviderAvailabilityTier =
    r.providerAvailability === 'limited' ||
    r.providerAvailability === 'requires_additional_provider'
      ? r.providerAvailability
      : 'supported';
  return {
    countryCode: r.countryCode,
    countryName: r.countryName,
    currency: r.currency,
    currencySymbol: r.currencySymbol,
    minorUnits: r.minorUnits,
    providerCode: r.providerCode,
    providerAvailability: availability,
    availabilityReason: r.availabilityReason ?? '',
    enabled: r.enabled,
    paymentMethods: r.paymentMethods ?? [],
    payoutMethods: r.payoutMethods ?? [],
    minTransactionMinor: r.minTransactionMinor,
    maxTransactionMinor: r.maxTransactionMinor,
    minPayoutMinor: r.minPayoutMinor,
    settlementSchedule: r.settlementSchedule,
    estimatedProcessingFeeBps: r.estimatedProcessingFeeBps,
    processingFeeFixedMinor: r.processingFeeFixedMinor,
    taxRateBps: r.taxRateBps,
    payoutsEnabled: r.payoutsEnabled,
    walletFundingEnabled: r.walletFundingEnabled,
    tokenPurchasesEnabled: r.tokenPurchasesEnabled,
    walletMaxBalanceMinor: r.walletMaxBalanceMinor,
    walletTopupPresetsMinor: Array.isArray(r.walletTopupPresetsMinor) ? r.walletTopupPresetsMinor : [],
    tokenUnitPriceMinor: r.tokenUnitPriceMinor,
    customTokenPurchaseEnabled: r.customTokenPurchaseEnabled,
    minTokenPurchase: r.minTokenPurchase,
    maxTokenPurchase: r.maxTokenPurchase,
    notes: r.notes,
    providerMatrix,
  };
}

export async function listMarkets(onlyEnabled = false): Promise<CountryPaymentConfigItem[]> {
  await ensureMonetizationDefaults();
  const [rows, matrixRows] = await Promise.all([
    onlyEnabled
      ? db
          .select()
          .from(countryPaymentConfigs)
          .where(eq(countryPaymentConfigs.enabled, true))
          .orderBy(countryPaymentConfigs.countryName)
      : db
          .select()
          .from(countryPaymentConfigs)
          .orderBy(countryPaymentConfigs.countryName),
    db.select().from(countryProviderAvailability),
  ]);

  const byCountry = new Map<string, CountryProviderAvailabilityItem[]>();
  for (const entry of matrixRows) {
    const mapped = mapProviderAvailabilityRow(entry);
    const list = byCountry.get(entry.countryCode) ?? [];
    list.push(mapped);
    byCountry.set(entry.countryCode, list);
  }

  return rows.map((r) => mapMarketRow(r, byCountry.get(r.countryCode) ?? []));
}

export async function getMarketByCurrencyOrCountry(
  currencyOrCountry: string,
): Promise<CountryPaymentConfigItem | null> {
  await ensureMonetizationDefaults();
  const code = currencyOrCountry.trim().toUpperCase();
  const rows = await db
    .select()
    .from(countryPaymentConfigs)
    .where(
      or(
        eq(countryPaymentConfigs.countryCode, code),
        eq(countryPaymentConfigs.currency, code),
      ),
    )
    .limit(1);
  if (!rows[0]) return null;
  const matrixRows = await db
    .select()
    .from(countryProviderAvailability)
    .where(eq(countryProviderAvailability.countryCode, rows[0].countryCode));
  return mapMarketRow(rows[0], matrixRows.map(mapProviderAvailabilityRow));
}

export async function getActiveCommissionSetting(): Promise<CommissionSettingItem> {
  await ensureMonetizationDefaults();
  const rows = await db
    .select()
    .from(commissionSettings)
    .where(eq(commissionSettings.isActive, true))
    .orderBy(desc(commissionSettings.effectiveFrom))
    .limit(1);
  const r = rows[0];
  return {
    id: r.id,
    name: r.name,
    platformCommissionBps: r.platformCommissionBps,
    writerRevenueShareBps: r.writerRevenueShareBps ?? Math.max(0, 10000 - r.platformCommissionBps),
    processingFeeAllocation:
      r.processingFeeAllocation === 'writer' || r.processingFeeAllocation === 'shared'
        ? r.processingFeeAllocation
        : 'platform',
    promoTokenEarningsPolicy:
      r.promoTokenEarningsPolicy === 'subsidized_at_unit_rate'
        ? 'subsidized_at_unit_rate'
        : 'no_cash_attribution',
    taxRateBps: r.taxRateBps,
    settlementHoldDays: r.settlementHoldDays,
    isActive: r.isActive,
    effectiveFrom: formatDateLabel(r.effectiveFrom),
    notes: r.notes,
  };
}

export async function getProviderStatusRecord(
  providerCode = 'paystack',
): Promise<PaymentProviderConfigItem> {
  await ensureMonetizationDefaults();
  const rows = await db
    .select()
    .from(paymentProviders)
    .where(eq(paymentProviders.code, providerCode))
    .limit(1);
  const row = rows[0];
  if (!row) throw new AppError(404, `Payment provider "${providerCode}" not configured.`);
  const adapter = getPaymentProvider(row.code);
  const runtime = adapter.getRuntimeStatus();

  const effectiveEnv: PaymentEnvironment =
    row.environment === 'live' &&
    row.livePaymentsEnabled &&
    row.liveEligibilityVerified &&
    runtime.liveEnvGateEnabled &&
    runtime.apiConfigured &&
    !runtime.secretKeyIsTestKey
      ? 'live'
      : 'test';

  return {
    id: row.id,
    code: row.code,
    displayName: row.displayName,
    accountType: (row.accountType === 'business' || row.accountType === 'marketplace'
      ? row.accountType
      : 'personal_temporary') as PaymentProviderConfigItem['accountType'],
    environment: effectiveEnv,
    livePaymentsEnabled: row.livePaymentsEnabled,
    liveEligibilityVerified: row.liveEligibilityVerified,
    supportsSplitPayments: row.supportsSplitPayments,
    supportsAutomatedPayouts: row.supportsAutomatedPayouts,
    enabled: row.enabled,
    apiConfigured: runtime.apiConfigured,
    publicKeyConfigured: runtime.publicKeyConfigured,
    webhookSignatureReady: runtime.webhookSignatureReady,
    liveEnvGateEnabled: runtime.liveEnvGateEnabled,
  };
}

/**
 * Fast batch entitlement lookup for readers.
 * Grants access to a publication if the buyer has an active entitlement directly on the
 * publication OR on its parentBookId (buying a paid book unlocks its chapters).
 */
export async function getBuyerEntitlementSet(
  viewerUid: string | undefined,
  pubRows: { id: string; parentBookId: string | null }[],
): Promise<Map<string, string>> {
  const result = new Map<string, string>(); // publicationId -> grantedAt label
  if (!viewerUid || pubRows.length === 0) return result;

  const targetIds = Array.from(
    new Set(
      pubRows.flatMap((r) => (r.parentBookId ? [r.id, r.parentBookId] : [r.id])),
    ),
  );
  if (targetIds.length === 0) return result;

  const activeRows = await db
    .select({
      publicationId: contentEntitlements.publicationId,
      entitlementScope: contentEntitlements.entitlementScope,
      grantedAt: contentEntitlements.grantedAt,
    })
    .from(contentEntitlements)
    .where(
      and(
        eq(contentEntitlements.buyerUid, viewerUid),
        eq(contentEntitlements.status, 'active'),
        inArray(contentEntitlements.publicationId, targetIds),
      ),
    );

  const directGranted = new Map<string, string>();
  const bookScopeGranted = new Map<string, string>();
  for (const row of activeRows) {
    if (!row.publicationId) continue;
    const label = formatDateLabel(row.grantedAt);
    directGranted.set(row.publicationId, label);
    if (row.entitlementScope === 'book_all_chapters') {
      bookScopeGranted.set(row.publicationId, label);
    }
  }

  for (const p of pubRows) {
    if (directGranted.has(p.id)) {
      result.set(p.id, directGranted.get(p.id)!);
    } else if (p.parentBookId && bookScopeGranted.has(p.parentBookId)) {
      result.set(p.id, bookScopeGranted.get(p.parentBookId)!);
    }
  }

  return result;
}

// ============================================================================
// CHECKOUT CREATION & SERVER-SIDE PAYMENT VERIFICATION
// ============================================================================

export async function initiateCheckoutRecord(
  buyerUid: string,
  input: {
    publicationId: string;
    appOrigin: string;
  },
): Promise<{
  transactionId: string;
  txRef: string;
  checkoutUrl: string;
  mode: 'provider_hosted' | 'test_simulator';
  providerCode: string;
  providerDisplayName: string;
  environment: PaymentEnvironment;
  currency: string;
  minorUnits: number;
  amountMinor: number;
  publicationTitle: string;
  paymentMethods: string[];
}> {
  await ensureMonetizationDefaults();

  const [buyerRows, pubRows, commission] = await Promise.all([
    db.select().from(users).where(eq(users.uid, buyerUid)).limit(1),
    db.select().from(publications).where(eq(publications.id, input.publicationId)).limit(1),
    getActiveCommissionSetting(),
  ]);

  const buyer = buyerRows[0];
  if (!buyer) throw new AppError(404, 'Buyer account not found.');

  const pub = pubRows[0];
  if (!pub) throw new AppError(404, 'Publication not found.');
  if (pub.status !== 'published' && pub.status !== 'unlisted') {
    throw new AppError(400, 'This publication is not available for purchase.');
  }
  if (pub.authorUid === buyerUid) {
    throw new AppError(400, 'You already own full access to your own publication.');
  }
  if (pub.accessTier !== 'paid' || !pub.priceMinor || pub.priceMinor <= 0 || !pub.currency) {
    throw new AppError(400, 'This publication is free or does not have a valid price configured.');
  }

  // Check duplicate entitlement (direct or via parent book)
  const existingEntitlements = await getBuyerEntitlementSet(buyerUid, [
    { id: pub.id, parentBookId: pub.parentBookId },
  ]);
  if (existingEntitlements.has(pub.id)) {
    throw new AppError(409, 'You already have full access to this publication.');
  }

  const market = await getMarketByCurrencyOrCountry(pub.currency);
  if (!market) {
    throw new AppError(400, `Payments in ${pub.currency} are not configured.`);
  }
  if (
    !market.enabled ||
    market.providerAvailability === 'requires_additional_provider' ||
    market.providerCode === 'unassigned'
  ) {
    throw new AppError(
      400,
      `Payments in ${market.countryName} (${market.currency}) are currently unavailable: ${market.availabilityReason || 'this market requires an additional payment provider.'}`,
    );
  }

  const provider = await getProviderStatusRecord(market.providerCode);
  if (!provider.enabled) {
    throw new AppError(503, `${provider.displayName} checkout is currently paused by platform administration.`);
  }

  if (pub.priceMinor < market.minTransactionMinor) {
    throw new AppError(
      400,
      `Publication price is below the minimum transaction limit for ${market.countryName}.`,
    );
  }
  if (pub.priceMinor > market.maxTransactionMinor) {
    throw new AppError(
      400,
      `Publication price exceeds the maximum transaction limit for ${market.countryName}.`,
    );
  }

  const estimatedFeeMinor =
    Math.round((pub.priceMinor * market.estimatedProcessingFeeBps) / 10000) +
    market.processingFeeFixedMinor;
  const effectiveTaxBps = market.taxRateBps > 0 ? market.taxRateBps : commission.taxRateBps;
  const breakdown = calculateFinancialBreakdown({
    grossAmountMinor: pub.priceMinor,
    commissionBps: commission.platformCommissionBps,
    taxRateBps: effectiveTaxBps,
    processingFeeMinor: estimatedFeeMinor,
  });

  const envPrefix = provider.environment === 'live' ? 'LIVE' : 'TEST';
  const txId = `tx-${crypto.randomUUID()}`;
  const txRef = `FG-${envPrefix}-${market.countryCode}-${Date.now()}-${crypto
    .randomBytes(4)
    .toString('hex')
    .toUpperCase()}`;
  const idempotencyKey = `checkout:${buyerUid}:${pub.id}:${crypto.randomUUID()}`;

  const redirectUrl = `${input.appOrigin.replace(/\/+$/, '')}/#/checkout/${encodeURIComponent(txRef)}`;
  const adapter = getPaymentProvider(provider.code);
  const initRes = await adapter.initializeCheckout({
    txRef,
    amountMinor: pub.priceMinor,
    minorUnits: market.minorUnits,
    currency: market.currency,
    countryCode: market.countryCode,
    environment: provider.environment,
    paymentMethods: market.paymentMethods,
    customerEmail: buyer.email,
    customerName: buyer.displayName,
    publicationId: pub.id,
    publicationTitle: pub.title,
    publicationSlug: pub.slug,
    buyerUid,
    writerUid: pub.authorUid,
    redirectUrl,
  });

  await db.insert(paymentTransactions).values({
    id: txId,
    txRef,
    idempotencyKey,
    providerCode: provider.code,
    environment: provider.environment,
    isTest: provider.environment !== 'live',
    buyerUid,
    buyerEmailSnapshot: buyer.email,
    writerUid: pub.authorUid,
    publicationId: pub.id,
    publicationTitleSnapshot: pub.title,
    publicationFormatSnapshot: pub.format,
    countryCode: market.countryCode,
    currency: market.currency,
    minorUnits: market.minorUnits,
    grossAmountMinor: breakdown.grossAmountMinor,
    processingFeeMinor: breakdown.processingFeeMinor,
    platformCommissionMinor: breakdown.platformCommissionMinor,
    taxAmountMinor: breakdown.taxAmountMinor,
    writerNetMinor: breakdown.writerNetMinor,
    commissionBpsApplied: commission.platformCommissionBps,
    status: 'pending',
    checkoutUrl: initRes.checkoutUrl,
  });

  await writeFinancialAuditLog({
    actorUid: buyerUid,
    actorRole: 'user',
    action: 'checkout_initiated',
    entityType: 'payment_transaction',
    entityId: txId,
    environment: provider.environment,
    details: {
      txRef,
      providerCode: provider.code,
      publicationId: pub.id,
      currency: market.currency,
      grossAmountMinor: pub.priceMinor,
      mode: initRes.mode,
    },
  });

  return {
    transactionId: txId,
    txRef,
    checkoutUrl: initRes.checkoutUrl,
    mode: initRes.mode,
    providerCode: provider.code,
    providerDisplayName: provider.displayName,
    environment: provider.environment,
    currency: market.currency,
    minorUnits: market.minorUnits,
    amountMinor: pub.priceMinor,
    publicationTitle: pub.title,
    paymentMethods: market.paymentMethods,
  };
}

export async function getCheckoutTransactionSummary(txRef: string, viewerUid: string) {
  await ensureMonetizationDefaults();
  const rows = await db
    .select()
    .from(paymentTransactions)
    .where(eq(paymentTransactions.txRef, txRef.trim()))
    .limit(1);
  const tx = rows[0];
  if (!tx) throw new AppError(404, 'Transaction reference not found.');

  // Only the buyer or an admin can inspect checkout details
  const viewerRows = await db
    .select({ role: users.role })
    .from(users)
    .where(eq(users.uid, viewerUid))
    .limit(1);
  const viewerRole = viewerRows[0]?.role;
  if (tx.buyerUid !== viewerUid && viewerRole !== 'admin' && viewerRole !== 'super_admin') {
    throw new AppError(403, 'You do not have permission to view this transaction.');
  }

  const [market, provider, pubRows] = await Promise.all([
    getMarketByCurrencyOrCountry(tx.countryCode),
    getProviderStatusRecord(tx.providerCode),
    tx.publicationId
      ? db
          .select({ slug: publications.slug, title: publications.title })
          .from(publications)
          .where(eq(publications.id, tx.publicationId))
          .limit(1)
      : Promise.resolve([]),
  ]);

  return {
    transactionId: tx.id,
    txRef: tx.txRef,
    providerCode: tx.providerCode,
    providerDisplayName: provider.displayName,
    status: tx.status as PaymentTransactionStatus,
    environment: tx.environment as PaymentEnvironment,
    isTest: tx.isTest,
    currency: tx.currency,
    minorUnits: tx.minorUnits,
    grossAmountMinor: tx.grossAmountMinor,
    countryCode: tx.countryCode,
    countryName: market?.countryName ?? tx.countryCode,
    paymentMethods: market?.paymentMethods ?? [],
    publicationId: tx.publicationId,
    publicationTitle: tx.publicationTitleSnapshot,
    publicationSlug: pubRows[0]?.slug ?? '',
    publicationFormat: tx.publicationFormatSnapshot,
    failureReason: tx.failureReason,
    verificationSource: tx.verificationSource,
    verifiedAt: tx.verifiedAt ? formatDateLabel(tx.verifiedAt) : null,
    apiConfigured: provider.apiConfigured,
    checkoutUrl: tx.checkoutUrl,
  };
}

/**
 * Idempotent, server-side payment verification & entitlement unlock.
 * Never unlocks content unless server-side verification confirms status === 'successful',
 * exact txRef, exact currency, and amount >= expectedAmountMinor.
 */
export async function verifyAndFinalizeTransaction(input: {
  txRef: string;
  providerTransactionId?: string | null;
  actorUid?: string | null;
  actorRole: 'user' | 'admin' | 'webhook' | 'system';
  simulatedOutcome?: 'successful' | 'failed' | 'cancelled' | 'abandoned';
}): Promise<{
  transactionId: string;
  txRef: string;
  status: PaymentTransactionStatus;
  unlocked: boolean;
  purchaseId: string | null;
  publicationSlug: string | null;
  failureReason: string | null;
  alreadyFinalized: boolean;
}> {
  await ensureMonetizationDefaults();

  const txRows = await db
    .select()
    .from(paymentTransactions)
    .where(eq(paymentTransactions.txRef, input.txRef.trim()))
    .limit(1);
  const tx = txRows[0];
  if (!tx) throw new AppError(404, 'Payment transaction not found.');

  // Verify caller permissions if invoked directly by a user
  if (input.actorRole === 'user' && input.actorUid && tx.buyerUid !== input.actorUid) {
    throw new AppError(403, 'You can only verify your own transactions.');
  }

  const pubRows = tx.publicationId
    ? await db.select().from(publications).where(eq(publications.id, tx.publicationId)).limit(1)
    : [];
  const pub = pubRows[0] ?? null;

  // Idempotency fast-path: already verified & settled
  if (tx.status === 'successful') {
    const existingPurchase = await db
      .select({ id: purchases.id })
      .from(purchases)
      .where(eq(purchases.transactionId, tx.id))
      .limit(1);
    return {
      transactionId: tx.id,
      txRef: tx.txRef,
      status: 'successful',
      unlocked: true,
      purchaseId: existingPurchase[0]?.id ?? null,
      publicationSlug: pub?.slug ?? null,
      failureReason: null,
      alreadyFinalized: true,
    };
  }

  if (tx.status === 'refunded' || tx.status === 'disputed') {
    return {
      transactionId: tx.id,
      txRef: tx.txRef,
      status: tx.status as PaymentTransactionStatus,
      unlocked: false,
      purchaseId: null,
      publicationSlug: pub?.slug ?? null,
      failureReason: `Transaction is already ${tx.status}.`,
      alreadyFinalized: true,
    };
  }

  const [market, commission] = await Promise.all([
    getMarketByCurrencyOrCountry(tx.countryCode),
    getActiveCommissionSetting(),
  ]);

  const adapter = getPaymentProvider(tx.providerCode);
  const simulatedFee =
    market
      ? Math.round((tx.grossAmountMinor * market.estimatedProcessingFeeBps) / 10000) +
        market.processingFeeFixedMinor
      : tx.processingFeeMinor;

  const verified = await adapter.verifyTransaction({
    txRef: tx.txRef,
    providerTransactionId: input.providerTransactionId ?? tx.providerTransactionId,
    expectedAmountMinor: tx.grossAmountMinor,
    minorUnits: tx.minorUnits,
    expectedCurrency: tx.currency,
    environment: tx.environment === 'live' ? 'live' : 'test',
    simulatedOutcome: input.simulatedOutcome,
    simulatedFeeMinor: simulatedFee,
  });

  const referenceMatched = verified.txRef === tx.txRef;
  const currencyMatched = verified.currency === tx.currency;
  const amountMatched = verified.chargedAmountMinor >= tx.grossAmountMinor;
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

  // Record verification attempt in audit trail
  await db.insert(transactionVerifications).values({
    id: `ver-${crypto.randomUUID()}`,
    transactionId: tx.id,
    txRef: tx.txRef,
    providerCode: tx.providerCode,
    providerTransactionId: verified.providerTransactionId,
    verificationSource: verified.verificationSource,
    verifiedStatus: finalStatus,
    amountMatched,
    currencyMatched,
    referenceMatched,
    providerChargedMinor: verified.chargedAmountMinor,
    providerFeeMinor: verified.processingFeeMinor,
    providerCurrency: verified.currency,
    rawPayload: verified.rawPayload,
    errorMessage: mismatchReason,
  });

  if (!isVerifiedSuccess) {
    await db
      .update(paymentTransactions)
      .set({
        status: finalStatus,
        providerTransactionId: verified.providerTransactionId ?? tx.providerTransactionId,
        verificationSource: verified.verificationSource,
        failureReason: mismatchReason,
        updatedAt: new Date(),
      })
      .where(eq(paymentTransactions.id, tx.id));

    await writeFinancialAuditLog({
      actorUid: input.actorUid,
      actorRole: input.actorRole,
      action: `payment_${finalStatus}`,
      entityType: 'payment_transaction',
      entityId: tx.id,
      environment: tx.environment === 'live' ? 'live' : 'test',
      details: {
        txRef: tx.txRef,
        verificationSource: verified.verificationSource,
        failureReason: mismatchReason,
      },
    });

    return {
      transactionId: tx.id,
      txRef: tx.txRef,
      status: finalStatus,
      unlocked: false,
      purchaseId: null,
      publicationSlug: pub?.slug ?? null,
      failureReason: mismatchReason,
      alreadyFinalized: false,
    };
  }

  // Finalize atomically & idempotently inside PostgreSQL transaction
  const actualFeeMinor =
    verified.processingFeeMinor > 0 ? verified.processingFeeMinor : tx.processingFeeMinor;
  const effectiveTaxBps =
    market && market.taxRateBps > 0 ? market.taxRateBps : commission.taxRateBps;
  const finalBreakdown = calculateFinancialBreakdown({
    grossAmountMinor: tx.grossAmountMinor,
    commissionBps: tx.commissionBpsApplied,
    taxRateBps: effectiveTaxBps,
    processingFeeMinor: actualFeeMinor,
  });

  const now = new Date();
  const availableAt = new Date(now.getTime() + commission.settlementHoldDays * 24 * 60 * 60 * 1000);

  const finalized = await db.transaction(async (trx) => {
    // Re-check inside transaction to guarantee idempotency under concurrent webhook + redirect verify
    const lockedRows = await trx
      .select()
      .from(paymentTransactions)
      .where(eq(paymentTransactions.id, tx.id))
      .limit(1);
    const current = lockedRows[0];
    if (current?.status === 'successful') {
      const existingP = await trx
        .select({ id: purchases.id })
        .from(purchases)
        .where(eq(purchases.transactionId, tx.id))
        .limit(1);
      return { purchaseId: existingP[0]?.id ?? null, alreadyFinalized: true };
    }

    await trx
      .update(paymentTransactions)
      .set({
        status: 'successful',
        providerTransactionId: verified.providerTransactionId ?? tx.providerTransactionId,
        processingFeeMinor: finalBreakdown.processingFeeMinor,
        platformCommissionMinor: finalBreakdown.platformCommissionMinor,
        taxAmountMinor: finalBreakdown.taxAmountMinor,
        writerNetMinor: finalBreakdown.writerNetMinor,
        verificationSource: verified.verificationSource,
        failureReason: null,
        verifiedAt: now,
        updatedAt: now,
      })
      .where(eq(paymentTransactions.id, tx.id));

    const purchaseId = `pur-${crypto.randomUUID()}`;
    await trx
      .insert(purchases)
      .values({
        id: purchaseId,
        transactionId: tx.id,
        txRef: tx.txRef,
        buyerUid: tx.buyerUid,
        writerUid: tx.writerUid,
        publicationId: tx.publicationId,
        publicationTitleSnapshot: tx.publicationTitleSnapshot,
        publicationSlugSnapshot: pub?.slug ?? tx.publicationId ?? tx.txRef,
        publicationFormatSnapshot: tx.publicationFormatSnapshot,
        currency: tx.currency,
        minorUnits: tx.minorUnits,
        amountPaidMinor: tx.grossAmountMinor,
        environment: tx.environment,
        isTest: tx.isTest,
        status: 'completed',
        purchasedAt: now,
        updatedAt: now,
      })
      .onConflictDoNothing({ target: purchases.transactionId });

    const persistedPurchase = await trx
      .select({ id: purchases.id })
      .from(purchases)
      .where(eq(purchases.transactionId, tx.id))
      .limit(1);
    const resolvedPurchaseId = persistedPurchase[0]?.id ?? purchaseId;

    if (tx.buyerUid) {
      const entitlementScope =
        tx.publicationFormatSnapshot === 'book' || tx.publicationFormatSnapshot === 'series'
          ? 'book_all_chapters'
          : 'publication';
      await trx
        .insert(contentEntitlements)
        .values({
          id: `ent-${crypto.randomUUID()}`,
          buyerUid: tx.buyerUid,
          publicationId: tx.publicationId,
          purchaseId: resolvedPurchaseId,
          entitlementScope,
          status: 'active',
          grantedAt: now,
        })
        .onConflictDoNothing({ target: contentEntitlements.purchaseId });
    }

    if (tx.writerUid) {
      await trx
        .insert(writerEarningsLedger)
        .values({
          id: `led-${crypto.randomUUID()}`,
          writerUid: tx.writerUid,
          transactionId: tx.id,
          purchaseId: resolvedPurchaseId,
          publicationId: tx.publicationId,
          entryType: 'sale_credit',
          idempotencyKey: `sale:${tx.id}`,
          currency: tx.currency,
          minorUnits: tx.minorUnits,
          grossAmountMinor: finalBreakdown.grossAmountMinor,
          processingFeeMinor: finalBreakdown.processingFeeMinor,
          platformCommissionMinor: finalBreakdown.platformCommissionMinor,
          taxAmountMinor: finalBreakdown.taxAmountMinor,
          netAmountMinor: finalBreakdown.writerNetMinor,
          availabilityStatus: commission.settlementHoldDays === 0 ? 'available' : 'pending',
          availableAt,
          environment: tx.environment,
          isTest: tx.isTest,
          description: `Sale of "${tx.publicationTitleSnapshot}" (${tx.txRef})`,
          createdAt: now,
        })
        .onConflictDoNothing({ target: writerEarningsLedger.idempotencyKey });
    }

    return { purchaseId: resolvedPurchaseId, alreadyFinalized: false };
  });

  if (!finalized.alreadyFinalized) {
    if (tx.writerUid && tx.buyerUid && tx.writerUid !== tx.buyerUid) {
      try {
        const grossLabel = formatMoneyMinor(finalBreakdown.grossAmountMinor, tx.currency, tx.minorUnits);
        const netLabel = formatMoneyMinor(finalBreakdown.writerNetMinor, tx.currency, tx.minorUnits);
        await db.insert(notifications).values({
          id: `notif-${crypto.randomUUID()}`,
          recipientUid: tx.writerUid,
          actorUid: tx.buyerUid,
          type: 'purchase',
          publicationId: tx.publicationId,
          dedupeKey: `purchase:${tx.id}`,
          message: `unlocked "${tx.publicationTitleSnapshot}" for ${grossLabel} (${netLabel} net credited${tx.isTest ? ' · Test Mode' : ''}).`,
          read: false,
        });
      } catch (notifErr) {
        console.error('Failed to insert sale notification:', notifErr);
      }
    }

    await writeFinancialAuditLog({
      actorUid: input.actorUid,
      actorRole: input.actorRole,
      action: 'payment_verified_and_unlocked',
      entityType: 'payment_transaction',
      entityId: tx.id,
      environment: tx.environment === 'live' ? 'live' : 'test',
      details: {
        txRef: tx.txRef,
        purchaseId: finalized.purchaseId,
        currency: tx.currency,
        grossAmountMinor: finalBreakdown.grossAmountMinor,
        processingFeeMinor: finalBreakdown.processingFeeMinor,
        platformCommissionMinor: finalBreakdown.platformCommissionMinor,
        writerNetMinor: finalBreakdown.writerNetMinor,
        verificationSource: verified.verificationSource,
      },
    });
  }

  return {
    transactionId: tx.id,
    txRef: tx.txRef,
    status: 'successful',
    unlocked: true,
    purchaseId: finalized.purchaseId,
    publicationSlug: pub?.slug ?? null,
    failureReason: null,
    alreadyFinalized: finalized.alreadyFinalized,
  };
}

// ============================================================================
// SECURE, IDEMPOTENT PAYSTACK WEBHOOK PROCESSING (HMAC-SHA512 OVER RAW BODY)
// ============================================================================

export async function processPaystackWebhook(
  headers: Record<string, string | string[] | undefined>,
  rawBody: string | Buffer,
  body: unknown,
  options?: { allowTestSimulatorBypass?: boolean },
): Promise<{
  accepted: boolean;
  duplicate: boolean;
  signatureValid: boolean;
  result: string;
}> {
  await ensureMonetizationDefaults();
  const adapter = getPaymentProvider('paystack');
  const sig = adapter.verifyWebhookSignature(headers, rawBody);
  const parsed = adapter.parseWebhookPayload(body);

  const signatureValid = sig.valid || Boolean(options?.allowTestSimulatorBypass);

  // Deduplicate webhook delivery by unique providerEventId
  const inserted = await db
    .insert(paymentWebhookEvents)
    .values({
      id: `wh-${crypto.randomUUID()}`,
      providerCode: 'paystack',
      providerEventId: parsed.providerEventId,
      eventType: parsed.eventType,
      txRef: parsed.txRef,
      signatureValid,
      processed: false,
      processingResult: signatureValid ? 'received' : sig.reason ?? 'invalid_signature',
      payload: parsed.rawPayload,
    })
    .onConflictDoNothing({ target: paymentWebhookEvents.providerEventId })
    .returning({ id: paymentWebhookEvents.id });

  if (inserted.length === 0) {
    return {
      accepted: true,
      duplicate: true,
      signatureValid,
      result: 'duplicate_event_ignored',
    };
  }

  const eventRowId = inserted[0].id;

  if (!signatureValid) {
    await writeFinancialAuditLog({
      actorRole: 'webhook',
      action: 'webhook_signature_rejected',
      entityType: 'payment_webhook_event',
      entityId: eventRowId,
      details: {
        providerCode: 'paystack',
        providerEventId: parsed.providerEventId,
        reason: sig.reason,
      },
    });
    return {
      accepted: false,
      duplicate: false,
      signatureValid: false,
      result: sig.reason ?? 'invalid_signature',
    };
  }

  let processingResult = 'acknowledged_no_action';
  const evt = parsed.eventType.toLowerCase();

  if (parsed.txRef) {
    const txRows = await db
      .select()
      .from(paymentTransactions)
      .where(eq(paymentTransactions.txRef, parsed.txRef))
      .limit(1);
    const tx = txRows[0];

    if (!tx) {
      if (parsed.txRef.startsWith('wtop-')) {
        const { handleWalletPaystackWebhookEvent } = await import('./walletRepository.ts');
        const walletOutcome = await handleWalletPaystackWebhookEvent(parsed);
        processingResult = walletOutcome.handled ? walletOutcome.result : 'wallet_tx_ref_not_found';
      } else {
        const { handleVaultPaystackWebhookEvent } = await import('./vaultRepository.ts');
        const vaultOutcome = await handleVaultPaystackWebhookEvent(parsed);
        processingResult = vaultOutcome.handled ? vaultOutcome.result : 'tx_ref_not_found';
      }
    } else if (evt === 'refund.processed') {
      // Idempotently finalize refund & revoke access when Paystack confirms refund.processed
      const existingRefund = await db
        .select()
        .from(refundsReversals)
        .where(eq(refundsReversals.transactionId, tx.id))
        .limit(1);
      if (existingRefund[0]?.status === 'processed') {
        processingResult = 'idempotent_refund_processed';
      } else {
        await adminProcessRefundOrDispute('system-webhook', {
          refundId: existingRefund[0]?.id,
          transactionId: existingRefund[0] ? undefined : tx.id,
          kind: 'refund',
          reason: existingRefund[0]?.reason ?? 'Confirmed via Paystack refund.processed webhook',
          decision: 'processed',
          revokeAccess: true,
          adminNote: 'Synced from Paystack refund.processed webhook',
          providerRefundRef: parsed.providerTransactionId ?? undefined,
          skipProviderRefundApi: true,
        });
        processingResult = 'refund_processed_synced';
      }
    } else if (evt === 'refund.failed') {
      await writeFinancialAuditLog({
        actorRole: 'webhook',
        action: 'paystack_refund_failed_webhook',
        entityType: 'payment_transaction',
        entityId: tx.id,
        environment: tx.environment === 'live' ? 'live' : 'test',
        details: { txRef: tx.txRef, providerEventId: parsed.providerEventId },
      });
      processingResult = 'refund_failed_logged';
    } else if (evt === 'charge.dispute.create') {
      const existingDispute = await db
        .select()
        .from(refundsReversals)
        .where(
          and(
            eq(refundsReversals.transactionId, tx.id),
            eq(refundsReversals.kind, 'dispute'),
          ),
        )
        .limit(1);
      if (existingDispute.length === 0 && tx.status === 'successful') {
        await adminProcessRefundOrDispute('system-webhook', {
          transactionId: tx.id,
          kind: 'dispute',
          reason: 'Paystack charge.dispute.create webhook notification',
          decision: 'processed',
          revokeAccess: true,
          adminNote: 'Automatically placed on dispute hold from Paystack webhook',
          skipProviderRefundApi: true,
        });
        processingResult = 'dispute_hold_created';
      } else {
        processingResult = 'dispute_already_recorded';
      }
    } else if (evt === 'charge.dispute.resolve') {
      await writeFinancialAuditLog({
        actorRole: 'webhook',
        action: 'paystack_dispute_resolved_webhook',
        entityType: 'payment_transaction',
        entityId: tx.id,
        environment: tx.environment === 'live' ? 'live' : 'test',
        details: { txRef: tx.txRef, status: parsed.status },
      });
      processingResult = 'dispute_resolved_logged';
    } else {
      // Standard payment events: charge.success, charge.failed, etc.
      // Always re-verify server-side via verifyAndFinalizeTransaction before unlocking.
      const runtime = adapter.getRuntimeStatus();
      const simulatedOutcome =
        !runtime.apiConfigured && tx.isTest
          ? parsed.status === 'successful'
            ? 'successful'
            : parsed.status === 'cancelled'
              ? 'cancelled'
              : 'failed'
          : undefined;

      const verifyRes = await verifyAndFinalizeTransaction({
        txRef: parsed.txRef,
        providerTransactionId: parsed.providerTransactionId,
        actorRole: 'webhook',
        simulatedOutcome,
      });
      processingResult = verifyRes.alreadyFinalized
        ? `idempotent_${verifyRes.status}`
        : `verified_${verifyRes.status}`;
    }
  }

  await db
    .update(paymentWebhookEvents)
    .set({
      processed: true,
      processingResult,
      processedAt: new Date(),
    })
    .where(eq(paymentWebhookEvents.id, eventRowId));

  return {
    accepted: true,
    duplicate: false,
    signatureValid: true,
    result: processingResult,
  };
}

// ============================================================================
// READER PURCHASE HISTORY & REFUND REQUESTS
// ============================================================================

export async function listReaderPurchases(buyerUid: string): Promise<ReaderPurchaseItem[]> {
  await ensureMonetizationDefaults();
  const [purchaseRows, txRows] = await Promise.all([
    db
      .select()
      .from(purchases)
      .where(eq(purchases.buyerUid, buyerUid))
      .orderBy(desc(purchases.purchasedAt)),
    db
      .select()
      .from(paymentTransactions)
      .where(eq(paymentTransactions.buyerUid, buyerUid))
      .orderBy(desc(paymentTransactions.createdAt))
      .limit(60),
  ]);

  const purchaseIds = purchaseRows.map((p) => p.id);
  const writerUids = Array.from(
    new Set(
      [...purchaseRows.map((p) => p.writerUid), ...txRows.map((t) => t.writerUid)].filter(
        (id): id is string => Boolean(id),
      ),
    ),
  );

  const [entRows, refundRows, writerRows] = await Promise.all([
    purchaseIds.length > 0
      ? db
          .select()
          .from(contentEntitlements)
          .where(inArray(contentEntitlements.purchaseId, purchaseIds))
      : Promise.resolve([]),
    purchaseIds.length > 0
      ? db
          .select()
          .from(refundsReversals)
          .where(inArray(refundsReversals.purchaseId, purchaseIds))
          .orderBy(desc(refundsReversals.createdAt))
      : Promise.resolve([]),
    writerUids.length > 0
      ? db
          .select({ uid: users.uid, displayName: users.displayName, handle: users.handle })
          .from(users)
          .where(inArray(users.uid, writerUids))
      : Promise.resolve([]),
  ]);

  const entByPurchase = new Map(entRows.map((e) => [e.purchaseId, e.status]));
  const refundByPurchase = new Map<string, RefundStatus>();
  for (const r of refundRows) {
    if (r.purchaseId && !refundByPurchase.has(r.purchaseId)) {
      refundByPurchase.set(r.purchaseId, r.status as RefundStatus);
    }
  }
  const writerMap = new Map(writerRows.map((w) => [w.uid, w]));
  const txById = new Map(txRows.map((t) => [t.id, t]));
  const purchaseByTxId = new Set(purchaseRows.map((p) => p.transactionId));

  const items: ReaderPurchaseItem[] = purchaseRows.map((p) => {
    const tx = txById.get(p.transactionId);
    const writer = p.writerUid ? writerMap.get(p.writerUid) : undefined;
    return {
      id: p.id,
      transactionId: p.transactionId,
      txRef: p.txRef,
      publicationId: p.publicationId,
      publicationTitle: p.publicationTitleSnapshot,
      publicationSlug: p.publicationSlugSnapshot,
      publicationFormat: p.publicationFormatSnapshot,
      writerName: writer?.displayName ?? 'Writer',
      writerHandle: writer?.handle ?? 'writer',
      currency: p.currency,
      minorUnits: p.minorUnits,
      amountPaidMinor: p.amountPaidMinor,
      paymentStatus: (tx?.status ?? 'successful') as PaymentTransactionStatus,
      purchaseStatus: p.status as PurchaseStatus,
      accessStatus: (entByPurchase.get(p.id) ?? 'none') as ReaderPurchaseItem['accessStatus'],
      environment: p.environment === 'live' ? 'live' : 'test',
      isTest: p.isTest,
      purchasedAt: formatDateLabel(p.purchasedAt),
      refundStatus: refundByPurchase.get(p.id) ?? null,
    };
  });

  // Also include recent non-successful/pending transactions so reader sees transparent status
  for (const tx of txRows) {
    if (purchaseByTxId.has(tx.id)) continue;
    const writer = tx.writerUid ? writerMap.get(tx.writerUid) : undefined;
    items.push({
      id: `attempt-${tx.id}`,
      transactionId: tx.id,
      txRef: tx.txRef,
      publicationId: tx.publicationId,
      publicationTitle: tx.publicationTitleSnapshot,
      publicationSlug: '',
      publicationFormat: tx.publicationFormatSnapshot,
      writerName: writer?.displayName ?? 'Writer',
      writerHandle: writer?.handle ?? 'writer',
      currency: tx.currency,
      minorUnits: tx.minorUnits,
      amountPaidMinor: tx.grossAmountMinor,
      paymentStatus: tx.status as PaymentTransactionStatus,
      purchaseStatus: 'revoked',
      accessStatus: 'none',
      environment: tx.environment === 'live' ? 'live' : 'test',
      isTest: tx.isTest,
      purchasedAt: formatDateLabel(tx.createdAt),
      refundStatus: null,
    });
  }

  return items;
}

export async function requestReaderRefund(
  buyerUid: string,
  purchaseId: string,
  reason: string,
): Promise<RefundReversalItem> {
  const cleanReason = reason.trim().slice(0, 500);
  if (cleanReason.length < 5) {
    throw new AppError(400, 'Please provide a brief reason for your refund request.');
  }

  const pRows = await db.select().from(purchases).where(eq(purchases.id, purchaseId)).limit(1);
  const purchase = pRows[0];
  if (!purchase) throw new AppError(404, 'Purchase record not found.');
  if (purchase.buyerUid !== buyerUid) {
    throw new AppError(403, 'You can only request refunds for your own purchases.');
  }
  if (purchase.status !== 'completed') {
    throw new AppError(400, `Cannot request a refund for a purchase in "${purchase.status}" status.`);
  }

  const existing = await db
    .select()
    .from(refundsReversals)
    .where(
      and(
        eq(refundsReversals.purchaseId, purchase.id),
        inArray(refundsReversals.status, ['requested', 'under_review', 'approved', 'processed']),
      ),
    )
    .limit(1);
  if (existing.length > 0) {
    throw new AppError(409, 'A refund request already exists for this purchase.');
  }

  const refundId = `ref-${crypto.randomUUID()}`;
  const [created] = await db
    .insert(refundsReversals)
    .values({
      id: refundId,
      transactionId: purchase.transactionId,
      purchaseId: purchase.id,
      buyerUid,
      writerUid: purchase.writerUid,
      publicationId: purchase.publicationId,
      kind: 'refund',
      reason: cleanReason,
      currency: purchase.currency,
      minorUnits: purchase.minorUnits,
      amountMinor: purchase.amountPaidMinor,
      status: 'requested',
      revokeAccess: true,
      requestedByUid: buyerUid,
    })
    .returning();

  await writeFinancialAuditLog({
    actorUid: buyerUid,
    actorRole: 'user',
    action: 'refund_requested',
    entityType: 'refund_reversal',
    entityId: refundId,
    environment: purchase.environment === 'live' ? 'live' : 'test',
    details: {
      purchaseId: purchase.id,
      transactionId: purchase.transactionId,
      currency: purchase.currency,
      amountMinor: purchase.amountPaidMinor,
      reason: cleanReason,
    },
  });

  return {
    id: created.id,
    transactionId: created.transactionId,
    txRef: purchase.txRef,
    purchaseId: created.purchaseId,
    publicationTitle: purchase.publicationTitleSnapshot,
    kind: 'refund',
    reason: created.reason,
    currency: created.currency,
    minorUnits: created.minorUnits,
    amountMinor: created.amountMinor,
    status: created.status as RefundStatus,
    revokeAccess: created.revokeAccess,
    adminNote: created.adminNote,
    processedAt: null,
    createdAt: formatDateLabel(created.createdAt),
  };
}

// ============================================================================
// WRITER EARNINGS DASHBOARD, PAYOUT PROFILE & PAYOUT REQUESTS
// ============================================================================

async function promoteMaturedPendingCredits(writerUid: string): Promise<void> {
  const now = new Date();
  await db
    .update(writerEarningsLedger)
    .set({ availabilityStatus: 'available' })
    .where(
      and(
        eq(writerEarningsLedger.writerUid, writerUid),
        inArray(writerEarningsLedger.entryType, ['sale_credit', 'token_unlock_credit']),
        eq(writerEarningsLedger.availabilityStatus, 'pending'),
        sql`${writerEarningsLedger.availableAt} <= ${now}`,
      ),
    );
}

export async function getWriterEarningsDashboard(
  writerUid: string,
  filters?: { dateRange?: 'all' | '30d' | '90d'; publicationId?: string },
): Promise<WriterEarningsDashboardData> {
  await ensureMonetizationDefaults();
  await promoteMaturedPendingCredits(writerUid);

  const [activeCommission, markets, provider, allLedgerRows, ownPubs, profileRows, payoutReqRows] =
    await Promise.all([
      getActiveCommissionSetting(),
      listMarkets(false),
      getProviderStatusRecord('paystack'),
      db
        .select()
        .from(writerEarningsLedger)
        .where(eq(writerEarningsLedger.writerUid, writerUid))
        .orderBy(desc(writerEarningsLedger.createdAt)),
      db
        .select({
          id: publications.id,
          title: publications.title,
          format: publications.format,
          accessTier: publications.accessTier,
          currency: publications.currency,
          priceMinor: publications.priceMinor,
          tokenPrice: publications.tokenPrice,
        })
        .from(publications)
        .where(eq(publications.authorUid, writerUid))
        .orderBy(desc(publications.updatedAt)),
      db
        .select()
        .from(writerPayoutProfiles)
        .where(eq(writerPayoutProfiles.writerUid, writerUid))
        .limit(1),
      db
        .select()
        .from(payoutRequests)
        .where(eq(payoutRequests.writerUid, writerUid))
        .orderBy(desc(payoutRequests.createdAt)),
    ]);

  const nowMs = Date.now();
  const cutoffMs =
    filters?.dateRange === '30d'
      ? nowMs - 30 * 24 * 60 * 60 * 1000
      : filters?.dateRange === '90d'
        ? nowMs - 90 * 24 * 60 * 60 * 1000
        : 0;

  const filteredLedger = allLedgerRows.filter((row) => {
    if (cutoffMs > 0 && row.createdAt.getTime() < cutoffMs) return false;
    if (filters?.publicationId && row.publicationId !== filters.publicationId) return false;
    return true;
  });

  const pubTitleMap = new Map(ownPubs.map((p) => [p.id, { title: p.title, format: p.format }]));

  // Look up txRef for ledger items
  const txIds = Array.from(
    new Set(filteredLedger.map((r) => r.transactionId).filter((id): id is string => Boolean(id))),
  );
  const txRefRows =
    txIds.length > 0
      ? await db
          .select({ id: paymentTransactions.id, txRef: paymentTransactions.txRef })
          .from(paymentTransactions)
          .where(inArray(paymentTransactions.id, txIds))
      : [];
  const txRefMap = new Map(txRefRows.map((r) => [r.id, r.txRef]));

  // Aggregate strictly per-currency (never mix NGN/GHS/KES/RWF)
  const currencyMap = new Map<string, WriterCurrencySummary>();
  const ensureCurr = (currency: string, minorUnits: number): WriterCurrencySummary => {
    let entry = currencyMap.get(currency);
    if (!entry) {
      entry = {
        currency,
        minorUnits,
        salesCount: 0,
        grossRevenueMinor: 0,
        platformCommissionMinor: 0,
        processingFeesMinor: 0,
        taxDeductedMinor: 0,
        netEarningsMinor: 0,
        pendingEarningsMinor: 0,
        availableEarningsMinor: 0,
        completedPayoutsMinor: 0,
        refundedMinor: 0,
      };
      currencyMap.set(currency, entry);
    }
    return entry;
  };

  // Compute true available/pending/paid_out from ALL ledger rows (unfiltered by date) for withdrawal accuracy,
  // while sales/gross/commission/fees reflect the selected date & publication filter.
  const availabilityByCurrency = new Map<
    string,
    { pending: number; available: number; completedPayouts: number }
  >();
  for (const row of allLedgerRows) {
    const slot = availabilityByCurrency.get(row.currency) ?? {
      pending: 0,
      available: 0,
      completedPayouts: 0,
    };
    if (row.entryType === 'sale_credit' || row.entryType === 'token_unlock_credit') {
      if (row.availabilityStatus === 'pending') slot.pending += row.netAmountMinor;
      else if (row.availabilityStatus === 'available') slot.available += row.netAmountMinor;
    } else if (row.entryType === 'refund_debit' || row.entryType === 'dispute_hold') {
      // Negative netAmountMinor reduces available (or pending if still in hold)
      if (row.availabilityStatus === 'pending') slot.pending += row.netAmountMinor;
      else slot.available += row.netAmountMinor;
    } else if (row.entryType === 'payout_debit') {
      slot.available += row.netAmountMinor; // netAmountMinor is negative
      slot.completedPayouts += Math.abs(row.netAmountMinor);
    } else if (row.entryType === 'adjustment') {
      slot.available += row.netAmountMinor;
    }
    availabilityByCurrency.set(row.currency, slot);
  }

  // Reserve active in-flight payout requests (requested/under_review/approved/processing)
  for (const req of payoutReqRows) {
    if (['requested', 'under_review', 'approved', 'processing'].includes(req.status)) {
      const slot = availabilityByCurrency.get(req.currency) ?? {
        pending: 0,
        available: 0,
        completedPayouts: 0,
      };
      slot.available = Math.max(0, slot.available - req.amountMinor);
      availabilityByCurrency.set(req.currency, slot);
    }
  }

  const pubEarningMap = new Map<string, WriterPublicationEarningRow>();

  for (const row of filteredLedger) {
    const agg = ensureCurr(row.currency, row.minorUnits);
    if (row.entryType === 'sale_credit' || row.entryType === 'token_unlock_credit') {
      agg.salesCount += 1;
      agg.grossRevenueMinor += row.grossAmountMinor;
      agg.platformCommissionMinor += row.platformCommissionMinor;
      agg.processingFeesMinor += row.processingFeeMinor;
      agg.taxDeductedMinor += row.taxAmountMinor;
      agg.netEarningsMinor += row.netAmountMinor;

      const pubKey = `${row.publicationId ?? 'deleted'}::${row.currency}`;
      const pubMeta = row.publicationId ? pubTitleMap.get(row.publicationId) : undefined;
      const pe = pubEarningMap.get(pubKey) ?? {
        publicationId: row.publicationId,
        title: pubMeta?.title ?? row.description.replace(/^Sale of "|" \(.*\)$/g, ''),
        format: pubMeta?.format ?? 'publication',
        currency: row.currency,
        minorUnits: row.minorUnits,
        salesCount: 0,
        tokensSpent: 0,
        grossRevenueMinor: 0,
        platformCommissionMinor: 0,
        processingFeesMinor: 0,
        netEarningsMinor: 0,
      };
      pe.salesCount += 1;
      pe.tokensSpent += row.tokensSpent ?? 0;
      pe.grossRevenueMinor += row.grossAmountMinor;
      pe.platformCommissionMinor += row.platformCommissionMinor;
      pe.processingFeesMinor += row.processingFeeMinor;
      pe.netEarningsMinor += row.netAmountMinor;
      pubEarningMap.set(pubKey, pe);
    } else if (row.entryType === 'refund_debit' || row.entryType === 'dispute_hold') {
      agg.refundedMinor += Math.abs(row.netAmountMinor);
      agg.netEarningsMinor += row.netAmountMinor;
    }
  }

  // Merge availability totals onto per-currency summaries
  for (const [curr, slot] of availabilityByCurrency.entries()) {
    const market = markets.find((m) => m.currency === curr);
    const agg = ensureCurr(curr, market?.minorUnits ?? 2);
    agg.pendingEarningsMinor = Math.max(0, slot.pending);
    agg.availableEarningsMinor = Math.max(0, slot.available);
    agg.completedPayoutsMinor = slot.completedPayouts;
  }

  const ledger: WriterLedgerItem[] = filteredLedger.slice(0, 80).map((row) => {
    const pubMeta = row.publicationId ? pubTitleMap.get(row.publicationId) : undefined;
    return {
      id: row.id,
      entryType: row.entryType,
      sourceType: row.sourceType,
      txRef: row.transactionId ? txRefMap.get(row.transactionId) ?? null : null,
      tokenUnlockId: row.tokenUnlockId ?? null,
      tokensSpent: row.tokensSpent ?? 0,
      purchasedTokensSpent: row.purchasedTokensSpent ?? 0,
      promoTokensSpent: row.promoTokensSpent ?? 0,
      publicationId: row.publicationId,
      publicationTitle: pubMeta?.title ?? row.description,
      currency: row.currency,
      minorUnits: row.minorUnits,
      grossAmountMinor: row.grossAmountMinor,
      processingFeeMinor: row.processingFeeMinor,
      platformCommissionMinor: row.platformCommissionMinor,
      taxAmountMinor: row.taxAmountMinor,
      netAmountMinor: row.netAmountMinor,
      availabilityStatus: row.availabilityStatus,
      availableAt: row.availableAt ? formatDateLabel(row.availableAt) : null,
      environment: row.environment === 'live' ? 'live' : 'test',
      isTest: row.isTest,
      description: row.description,
      createdAt: formatDateLabel(row.createdAt),
    };
  });

  const payoutProfile: WriterPayoutProfileView | null = profileRows[0]
    ? {
        id: profileRows[0].id,
        countryCode: profileRows[0].countryCode,
        currency: profileRows[0].currency,
        payoutMethod:
          profileRows[0].payoutMethod === 'mobile_money' ? 'mobile_money' : 'bank_transfer',
        accountHolderName: profileRows[0].accountHolderName,
        bankOrProviderName: profileRows[0].bankOrProviderName,
        bankCode: profileRows[0].bankCode,
        accountNumberLast4: profileRows[0].accountNumberLast4,
        mobileNetwork: profileRows[0].mobileNetwork,
        verificationStatus: profileRows[0].verificationStatus,
        updatedAt: formatDateLabel(profileRows[0].updatedAt),
      }
    : null;

  const mappedPayoutRequests: PayoutRequestItem[] = payoutReqRows.map((r) => ({
    id: r.id,
    writerUid: r.writerUid,
    countryCode: r.countryCode,
    currency: r.currency,
    minorUnits: r.minorUnits,
    amountMinor: r.amountMinor,
    payoutMethod: r.payoutMethod,
    destinationSummary: r.destinationSummary,
    status: r.status as PayoutRequestStatus,
    writerNote: r.writerNote,
    adminNote: r.adminNote,
    failureReason: r.failureReason,
    createdAt: formatDateLabel(r.createdAt),
    reviewedAt: r.reviewedAt ? formatDateLabel(r.reviewedAt) : null,
    paidAt: r.paidAt ? formatDateLabel(r.paidAt) : null,
  }));

  return {
    activeCommission,
    markets,
    provider,
    byCurrency: Array.from(currencyMap.values()),
    byPublication: Array.from(pubEarningMap.values()).sort(
      (a, b) => b.netEarningsMinor - a.netEarningsMinor,
    ),
    ledger,
    payoutProfile,
    payoutRequests: mappedPayoutRequests,
    publicationsCatalog: ownPubs.map((p) => ({
      id: p.id,
      title: p.title,
      format: p.format,
      accessTier: p.accessTier === 'paid' ? 'paid' : 'free',
      currency: p.currency,
      priceMinor: p.priceMinor,
      tokenPrice: p.tokenPrice ?? null,
    })),
  };
}

export async function saveWriterPayoutProfile(
  writerUid: string,
  input: {
    countryCode: string;
    payoutMethod: 'bank_transfer' | 'mobile_money';
    accountHolderName: string;
    bankOrProviderName: string;
    bankCode?: string;
    accountNumber: string;
    mobileNetwork?: string;
  },
): Promise<WriterPayoutProfileView> {
  await ensureMonetizationDefaults();
  const market = await getMarketByCurrencyOrCountry(input.countryCode);
  if (!market) throw new AppError(400, 'Selected payout country is not supported.');
  if (!market.payoutMethods.includes(input.payoutMethod)) {
    throw new AppError(
      400,
      `Payout method "${input.payoutMethod}" is not enabled for ${market.countryName}.`,
    );
  }

  const holder = input.accountHolderName.trim().slice(0, 100);
  const bankOrProvider = input.bankOrProviderName.trim().slice(0, 100);
  const rawNumber = input.accountNumber.replace(/\s+/g, '');
  if (holder.length < 2) throw new AppError(400, 'Enter the account holder name.');
  if (bankOrProvider.length < 2) throw new AppError(400, 'Enter the bank or mobile money provider.');
  if (rawNumber.length < 6 || rawNumber.length > 24) {
    throw new AppError(400, 'Enter a valid account or mobile money number (6–24 digits).');
  }

  const { encrypted, last4 } = encryptPayoutDestination(rawNumber);
  const now = new Date();
  const existing = await db
    .select({ id: writerPayoutProfiles.id })
    .from(writerPayoutProfiles)
    .where(eq(writerPayoutProfiles.writerUid, writerUid))
    .limit(1);

  let saved: typeof writerPayoutProfiles.$inferSelect;
  if (existing.length > 0) {
    const [u] = await db
      .update(writerPayoutProfiles)
      .set({
        countryCode: market.countryCode,
        currency: market.currency,
        payoutMethod: input.payoutMethod,
        accountHolderName: holder,
        bankOrProviderName: bankOrProvider,
        bankCode: input.bankCode?.trim().slice(0, 24) || null,
        accountNumberLast4: last4,
        accountNumberEncrypted: encrypted,
        mobileNetwork: input.mobileNetwork?.trim().slice(0, 40) || null,
        verificationStatus: 'pending_review',
        updatedAt: now,
      })
      .where(eq(writerPayoutProfiles.writerUid, writerUid))
      .returning();
    saved = u;
  } else {
    const [c] = await db
      .insert(writerPayoutProfiles)
      .values({
        id: `payprof-${crypto.randomUUID()}`,
        writerUid,
        countryCode: market.countryCode,
        currency: market.currency,
        payoutMethod: input.payoutMethod,
        accountHolderName: holder,
        bankOrProviderName: bankOrProvider,
        bankCode: input.bankCode?.trim().slice(0, 24) || null,
        accountNumberLast4: last4,
        accountNumberEncrypted: encrypted,
        mobileNetwork: input.mobileNetwork?.trim().slice(0, 40) || null,
        verificationStatus: 'pending_review',
        createdAt: now,
        updatedAt: now,
      })
      .returning();
    saved = c;
  }

  await writeFinancialAuditLog({
    actorUid: writerUid,
    actorRole: 'writer',
    action: 'payout_profile_saved',
    entityType: 'writer_payout_profile',
    entityId: saved.id,
    details: {
      countryCode: saved.countryCode,
      currency: saved.currency,
      payoutMethod: saved.payoutMethod,
      bankOrProviderName: saved.bankOrProviderName,
      accountNumberLast4: saved.accountNumberLast4,
    },
  });

  return {
    id: saved.id,
    countryCode: saved.countryCode,
    currency: saved.currency,
    payoutMethod: saved.payoutMethod === 'mobile_money' ? 'mobile_money' : 'bank_transfer',
    accountHolderName: saved.accountHolderName,
    bankOrProviderName: saved.bankOrProviderName,
    bankCode: saved.bankCode,
    accountNumberLast4: saved.accountNumberLast4,
    mobileNetwork: saved.mobileNetwork,
    verificationStatus: saved.verificationStatus,
    updatedAt: formatDateLabel(saved.updatedAt),
  };
}

export async function createWriterPayoutRequest(
  writerUid: string,
  input: { currency: string; amountMinor: number; writerNote?: string },
): Promise<PayoutRequestItem> {
  await ensureMonetizationDefaults();
  const dashboard = await getWriterEarningsDashboard(writerUid);
  const profile = dashboard.payoutProfile;
  if (!profile) {
    throw new AppError(400, 'Save your payout destination profile before requesting a withdrawal.');
  }

  const currency = input.currency.trim().toUpperCase();
  if (profile.currency !== currency) {
    throw new AppError(
      400,
      `Your payout profile is configured for ${profile.currency}. Update your payout profile to match ${currency} before requesting withdrawal.`,
    );
  }

  const market = await getMarketByCurrencyOrCountry(profile.countryCode);
  if (!market || !market.payoutsEnabled) {
    throw new AppError(400, `Payout requests are currently disabled for ${profile.countryCode}.`);
  }

  const amountMinor = Math.round(Number(input.amountMinor));
  if (!Number.isFinite(amountMinor) || amountMinor <= 0) {
    throw new AppError(400, 'Enter a valid payout amount.');
  }
  if (amountMinor < market.minPayoutMinor) {
    throw new AppError(
      400,
      `Minimum withdrawal threshold for ${market.countryName} is ${formatMoneyMinor(market.minPayoutMinor, market.currency, market.minorUnits)}.`,
    );
  }

  const currSummary = dashboard.byCurrency.find((c) => c.currency === currency);
  const available = currSummary?.availableEarningsMinor ?? 0;
  if (amountMinor > available) {
    throw new AppError(
      400,
      `Requested amount exceeds your eligible available balance (${formatMoneyMinor(available, currency, market.minorUnits)}). Pending earnings become eligible after the clearing hold period.`,
    );
  }

  const destinationSummary = `${profile.bankOrProviderName} · •••• ${profile.accountNumberLast4}`;
  const reqId = `preq-${crypto.randomUUID()}`;
  const [created] = await db
    .insert(payoutRequests)
    .values({
      id: reqId,
      writerUid,
      payoutProfileId: profile.id,
      countryCode: profile.countryCode,
      currency,
      minorUnits: market.minorUnits,
      amountMinor,
      payoutMethod: profile.payoutMethod,
      destinationSummary,
      status: 'requested',
      writerNote: input.writerNote?.trim().slice(0, 300) || null,
    })
    .returning();

  await writeFinancialAuditLog({
    actorUid: writerUid,
    actorRole: 'writer',
    action: 'payout_requested',
    entityType: 'payout_request',
    entityId: reqId,
    details: {
      currency,
      amountMinor,
      destinationSummary,
    },
  });

  return {
    id: created.id,
    writerUid: created.writerUid,
    countryCode: created.countryCode,
    currency: created.currency,
    minorUnits: created.minorUnits,
    amountMinor: created.amountMinor,
    payoutMethod: created.payoutMethod,
    destinationSummary: created.destinationSummary,
    status: created.status as PayoutRequestStatus,
    writerNote: created.writerNote,
    adminNote: created.adminNote,
    failureReason: created.failureReason,
    createdAt: formatDateLabel(created.createdAt),
    reviewedAt: null,
    paidAt: null,
  };
}

// ============================================================================
// ADMINISTRATIVE MONETIZATION & PAYMENTS CONTROLS (RBAC GATED)
// ============================================================================

export async function getAdminMonetizationDashboard(filters?: {
  txRef?: string;
  status?: string;
  country?: string;
  currency?: string;
  dateRange?: 'all' | '7d' | '30d' | '90d';
}) {
  await ensureMonetizationDefaults();

  const [
    provider,
    markets,
    activeCommission,
    commissionHistory,
    allTxs,
    verifications,
    allPayoutReqs,
    allRefunds,
    allWebhooks,
    auditLogs,
    allLedger,
  ] = await Promise.all([
    getProviderStatusRecord('paystack'),
    listMarkets(false),
    getActiveCommissionSetting(),
    db.select().from(commissionSettings).orderBy(desc(commissionSettings.effectiveFrom)).limit(10),
    db.select().from(paymentTransactions).orderBy(desc(paymentTransactions.createdAt)).limit(200),
    db
      .select()
      .from(transactionVerifications)
      .orderBy(desc(transactionVerifications.createdAt))
      .limit(100),
    db.select().from(payoutRequests).orderBy(desc(payoutRequests.createdAt)).limit(100),
    db.select().from(refundsReversals).orderBy(desc(refundsReversals.createdAt)).limit(100),
    db.select().from(paymentWebhookEvents).orderBy(desc(paymentWebhookEvents.receivedAt)).limit(80),
    db.select().from(financialAuditLogs).orderBy(desc(financialAuditLogs.createdAt)).limit(120),
    db.select().from(writerEarningsLedger).orderBy(desc(writerEarningsLedger.createdAt)).limit(300),
  ]);

  const userUids = Array.from(
    new Set(
      [
        ...allTxs.flatMap((t) => [t.buyerUid, t.writerUid]),
        ...allPayoutReqs.map((p) => p.writerUid),
        ...allLedger.map((l) => l.writerUid),
      ].filter((id): id is string => Boolean(id)),
    ),
  );
  const userRows =
    userUids.length > 0
      ? await db
          .select({ uid: users.uid, displayName: users.displayName, handle: users.handle, email: users.email })
          .from(users)
          .where(inArray(users.uid, userUids))
      : [];
  const userMap = new Map(userRows.map((u) => [u.uid, u]));

  const nowMs = Date.now();
  const cutoffMs =
    filters?.dateRange === '7d'
      ? nowMs - 7 * 24 * 60 * 60 * 1000
      : filters?.dateRange === '30d'
        ? nowMs - 30 * 24 * 60 * 60 * 1000
        : filters?.dateRange === '90d'
          ? nowMs - 90 * 24 * 60 * 60 * 1000
          : 0;
  const searchRef = filters?.txRef?.trim().toLowerCase() ?? '';

  const filteredTxs = allTxs.filter((tx) => {
    if (searchRef && !tx.txRef.toLowerCase().includes(searchRef)) return false;
    if (filters?.status && filters.status !== 'all' && tx.status !== filters.status) return false;
    if (filters?.country && filters.country !== 'all' && tx.countryCode !== filters.country) return false;
    if (filters?.currency && filters.currency !== 'all' && tx.currency !== filters.currency) return false;
    if (cutoffMs > 0 && tx.createdAt.getTime() < cutoffMs) return false;
    return true;
  });

  // Per-currency platform revenue reports (never mix currencies)
  const revenueByCurrencyMap = new Map<
    string,
    {
      currency: string;
      minorUnits: number;
      successfulCount: number;
      failedCount: number;
      refundedCount: number;
      grossVolumeMinor: number;
      platformCommissionMinor: number;
      processingFeesMinor: number;
      taxAmountMinor: number;
      writerNetPayableMinor: number;
      refundedVolumeMinor: number;
    }
  >();

  for (const tx of allTxs) {
    const slot = revenueByCurrencyMap.get(tx.currency) ?? {
      currency: tx.currency,
      minorUnits: tx.minorUnits,
      successfulCount: 0,
      failedCount: 0,
      refundedCount: 0,
      grossVolumeMinor: 0,
      platformCommissionMinor: 0,
      processingFeesMinor: 0,
      taxAmountMinor: 0,
      writerNetPayableMinor: 0,
      refundedVolumeMinor: 0,
    };
    if (tx.status === 'successful') {
      slot.successfulCount += 1;
      slot.grossVolumeMinor += tx.grossAmountMinor;
      slot.platformCommissionMinor += tx.platformCommissionMinor;
      slot.processingFeesMinor += tx.processingFeeMinor;
      slot.taxAmountMinor += tx.taxAmountMinor;
      slot.writerNetPayableMinor += tx.writerNetMinor;
    } else if (tx.status === 'failed' || tx.status === 'cancelled' || tx.status === 'abandoned') {
      slot.failedCount += 1;
    } else if (tx.status === 'refunded' || tx.status === 'disputed') {
      slot.refundedCount += 1;
      slot.refundedVolumeMinor += tx.grossAmountMinor;
    }
    revenueByCurrencyMap.set(tx.currency, slot);
  }

  // Writer earnings rollup per writer + currency
  const writerEarningsMap = new Map<
    string,
    {
      writerUid: string;
      writerName: string;
      writerHandle: string;
      currency: string;
      minorUnits: number;
      salesCount: number;
      grossMinor: number;
      commissionMinor: number;
      netMinor: number;
      paidOutMinor: number;
    }
  >();
  for (const row of allLedger) {
    if (!row.writerUid) continue;
    const key = `${row.writerUid}::${row.currency}`;
    const u = userMap.get(row.writerUid);
    const slot = writerEarningsMap.get(key) ?? {
      writerUid: row.writerUid,
      writerName: u?.displayName ?? 'Writer',
      writerHandle: u?.handle ?? 'writer',
      currency: row.currency,
      minorUnits: row.minorUnits,
      salesCount: 0,
      grossMinor: 0,
      commissionMinor: 0,
      netMinor: 0,
      paidOutMinor: 0,
    };
    if (row.entryType === 'sale_credit' || row.entryType === 'token_unlock_credit') {
      slot.salesCount += 1;
      slot.grossMinor += row.grossAmountMinor;
      slot.commissionMinor += row.platformCommissionMinor;
      slot.netMinor += row.netAmountMinor;
    } else if (row.entryType === 'refund_debit' || row.entryType === 'dispute_hold') {
      slot.netMinor += row.netAmountMinor;
    } else if (row.entryType === 'payout_debit') {
      slot.paidOutMinor += Math.abs(row.netAmountMinor);
    }
    writerEarningsMap.set(key, slot);
  }

  const txMap = new Map(allTxs.map((t) => [t.id, t]));

  const transactions: AdminTransactionItem[] = filteredTxs.map((tx) => {
    const buyer = tx.buyerUid ? userMap.get(tx.buyerUid) : undefined;
    const writer = tx.writerUid ? userMap.get(tx.writerUid) : undefined;
    return {
      id: tx.id,
      txRef: tx.txRef,
      providerCode: tx.providerCode,
      providerTransactionId: tx.providerTransactionId,
      environment: tx.environment === 'live' ? 'live' : 'test',
      isTest: tx.isTest,
      buyerEmail: tx.buyerEmailSnapshot,
      buyerHandle: buyer?.handle ?? null,
      writerName: writer?.displayName ?? null,
      writerHandle: writer?.handle ?? null,
      publicationId: tx.publicationId,
      publicationTitle: tx.publicationTitleSnapshot,
      publicationFormat: tx.publicationFormatSnapshot,
      countryCode: tx.countryCode,
      currency: tx.currency,
      minorUnits: tx.minorUnits,
      grossAmountMinor: tx.grossAmountMinor,
      processingFeeMinor: tx.processingFeeMinor,
      platformCommissionMinor: tx.platformCommissionMinor,
      taxAmountMinor: tx.taxAmountMinor,
      writerNetMinor: tx.writerNetMinor,
      commissionBpsApplied: tx.commissionBpsApplied,
      status: tx.status as PaymentTransactionStatus,
      verificationSource: tx.verificationSource,
      failureReason: tx.failureReason,
      verifiedAt: tx.verifiedAt ? formatDateLabel(tx.verifiedAt) : null,
      createdAt: formatDateLabel(tx.createdAt),
    };
  });

  const payoutRequestsMapped: PayoutRequestItem[] = allPayoutReqs.map((r) => {
    const w = r.writerUid ? userMap.get(r.writerUid) : undefined;
    return {
      id: r.id,
      writerUid: r.writerUid,
      writerName: w?.displayName ?? 'Writer',
      writerHandle: w?.handle ?? 'writer',
      countryCode: r.countryCode,
      currency: r.currency,
      minorUnits: r.minorUnits,
      amountMinor: r.amountMinor,
      payoutMethod: r.payoutMethod,
      destinationSummary: r.destinationSummary,
      status: r.status as PayoutRequestStatus,
      writerNote: r.writerNote,
      adminNote: r.adminNote,
      failureReason: r.failureReason,
      createdAt: formatDateLabel(r.createdAt),
      reviewedAt: r.reviewedAt ? formatDateLabel(r.reviewedAt) : null,
      paidAt: r.paidAt ? formatDateLabel(r.paidAt) : null,
    };
  });

  const refundsMapped: RefundReversalItem[] = allRefunds.map((r) => {
    const tx = txMap.get(r.transactionId);
    return {
      id: r.id,
      transactionId: r.transactionId,
      txRef: tx?.txRef,
      purchaseId: r.purchaseId,
      buyerEmail: tx?.buyerEmailSnapshot,
      publicationTitle: tx?.publicationTitleSnapshot,
      kind: (r.kind === 'reversal' || r.kind === 'dispute' ? r.kind : 'refund') as RefundReversalItem['kind'],
      reason: r.reason,
      currency: r.currency,
      minorUnits: r.minorUnits,
      amountMinor: r.amountMinor,
      status: r.status as RefundStatus,
      revokeAccess: r.revokeAccess,
      adminNote: r.adminNote,
      processedAt: r.processedAt ? formatDateLabel(r.processedAt) : null,
      createdAt: formatDateLabel(r.createdAt),
    };
  });

  const webhooksMapped: WebhookEventItem[] = allWebhooks.map((w) => ({
    id: w.id,
    providerCode: w.providerCode,
    providerEventId: w.providerEventId,
    eventType: w.eventType,
    txRef: w.txRef,
    signatureValid: w.signatureValid,
    processed: w.processed,
    processingResult: w.processingResult,
    receivedAt: formatDateLabel(w.receivedAt),
    processedAt: w.processedAt ? formatDateLabel(w.processedAt) : null,
  }));

  const auditLogsMapped: FinancialAuditLogItem[] = auditLogs.map((a) => ({
    id: a.id,
    actorUid: a.actorUid,
    actorRole: a.actorRole,
    action: a.action,
    entityType: a.entityType,
    entityId: a.entityId,
    environment: a.environment,
    details: a.details ?? {},
    createdAt: formatDateLabel(a.createdAt),
  }));

  return {
    provider,
    markets,
    activeCommission,
    commissionHistory: commissionHistory.map((c) => ({
      id: c.id,
      name: c.name,
      platformCommissionBps: c.platformCommissionBps,
      writerRevenueShareBps: c.writerRevenueShareBps ?? Math.max(0, 10000 - c.platformCommissionBps),
      processingFeeAllocation:
        c.processingFeeAllocation === 'writer' || c.processingFeeAllocation === 'shared'
          ? c.processingFeeAllocation
          : 'platform',
      promoTokenEarningsPolicy:
        c.promoTokenEarningsPolicy === 'subsidized_at_unit_rate'
          ? 'subsidized_at_unit_rate'
          : 'no_cash_attribution',
      taxRateBps: c.taxRateBps,
      settlementHoldDays: c.settlementHoldDays,
      isActive: c.isActive,
      effectiveFrom: formatDateLabel(c.effectiveFrom),
      notes: c.notes,
    })),
    revenueByCurrency: Array.from(revenueByCurrencyMap.values()),
    transactions,
    verifications: verifications.slice(0, 60).map((v) => ({
      id: v.id,
      transactionId: v.transactionId,
      txRef: v.txRef,
      verificationSource: v.verificationSource,
      verifiedStatus: v.verifiedStatus,
      amountMatched: v.amountMatched,
      currencyMatched: v.currencyMatched,
      referenceMatched: v.referenceMatched,
      providerChargedMinor: v.providerChargedMinor,
      providerFeeMinor: v.providerFeeMinor,
      providerCurrency: v.providerCurrency,
      errorMessage: v.errorMessage,
      createdAt: formatDateLabel(v.createdAt),
    })),
    writerEarnings: Array.from(writerEarningsMap.values()),
    payoutRequests: payoutRequestsMapped,
    refunds: refundsMapped,
    webhooks: webhooksMapped,
    auditLogs: auditLogsMapped,
  };
}

export async function adminUpdateCommissionSetting(
  adminUid: string,
  input: {
    name?: string;
    platformCommissionBps: number;
    writerRevenueShareBps?: number;
    processingFeeAllocation?: 'platform' | 'writer' | 'shared';
    promoTokenEarningsPolicy?: 'no_cash_attribution' | 'subsidized_at_unit_rate';
    taxRateBps?: number;
    settlementHoldDays?: number;
    notes?: string;
  },
): Promise<CommissionSettingItem> {
  const bps = Math.round(Number(input.platformCommissionBps));
  if (!Number.isFinite(bps) || bps < 0 || bps > 5000) {
    throw new AppError(400, 'Platform commission must be between 0% and 50% (0–5000 bps).');
  }
  const writerShareBps =
    typeof input.writerRevenueShareBps === 'number' && Number.isFinite(input.writerRevenueShareBps)
      ? Math.max(0, Math.min(10000, Math.round(input.writerRevenueShareBps)))
      : 10000 - bps;
  const feeAlloc =
    input.processingFeeAllocation === 'writer' || input.processingFeeAllocation === 'shared'
      ? input.processingFeeAllocation
      : 'platform';
  const promoPolicy =
    input.promoTokenEarningsPolicy === 'subsidized_at_unit_rate'
      ? 'subsidized_at_unit_rate'
      : 'no_cash_attribution';
  const taxBps = Math.max(0, Math.min(3000, Math.round(Number(input.taxRateBps ?? 0))));
  const holdDays = Math.max(0, Math.min(30, Math.round(Number(input.settlementHoldDays ?? 7))));

  const newId = `comm-${crypto.randomUUID()}`;
  const now = new Date();

  await db.transaction(async (trx) => {
    await trx
      .update(commissionSettings)
      .set({ isActive: false })
      .where(eq(commissionSettings.isActive, true));

    await trx.insert(commissionSettings).values({
      id: newId,
      name: input.name?.trim().slice(0, 80) || 'Updated Revenue Share',
      platformCommissionBps: bps,
      writerRevenueShareBps: writerShareBps,
      processingFeeAllocation: feeAlloc,
      promoTokenEarningsPolicy: promoPolicy,
      taxRateBps: taxBps,
      settlementHoldDays: holdDays,
      isActive: true,
      effectiveFrom: now,
      updatedByUid: adminUid,
      notes: input.notes?.trim().slice(0, 300) || '',
      createdAt: now,
    });
  });

  await writeFinancialAuditLog({
    actorUid: adminUid,
    actorRole: 'admin',
    action: 'commission_settings_updated',
    entityType: 'commission_setting',
    entityId: newId,
    details: {
      platformCommissionBps: bps,
      writerRevenueShareBps: writerShareBps,
      processingFeeAllocation: feeAlloc,
      promoTokenEarningsPolicy: promoPolicy,
      taxRateBps: taxBps,
      settlementHoldDays: holdDays,
    },
  });

  return getActiveCommissionSetting();
}

export async function adminUpdateMarketConfig(
  adminUid: string,
  countryCode: string,
  patch: {
    enabled?: boolean;
    payoutsEnabled?: boolean;
    providerCode?: string;
    paymentMethods?: string[];
    payoutMethods?: string[];
    minTransactionMinor?: number;
    maxTransactionMinor?: number;
    minPayoutMinor?: number;
    estimatedProcessingFeeBps?: number;
    taxRateBps?: number;
    settlementSchedule?: string;
  },
): Promise<CountryPaymentConfigItem> {
  const code = countryCode.trim().toUpperCase();
  const existing = await db
    .select()
    .from(countryPaymentConfigs)
    .where(eq(countryPaymentConfigs.countryCode, code))
    .limit(1);
  if (existing.length === 0) throw new AppError(404, `Market "${code}" not found.`);
  const current = existing[0];

  const nextProviderCode =
    typeof patch.providerCode === 'string' && patch.providerCode.trim()
      ? patch.providerCode.trim().toLowerCase()
      : current.providerCode;

  if (patch.enabled === true) {
    if (
      current.providerAvailability === 'requires_additional_provider' ||
      nextProviderCode === 'unassigned' ||
      !listRegisteredProviderCodes().includes(nextProviderCode)
    ) {
      throw new AppError(
        400,
        `${current.countryName} (${current.currency}) cannot be enabled until a supported payment provider is integrated and assigned for this country.`,
      );
    }
  }

  const updateSet: Partial<typeof countryPaymentConfigs.$inferInsert> = {
    updatedAt: new Date(),
  };
  if (typeof patch.providerCode === 'string' && patch.providerCode.trim()) {
    updateSet.providerCode = nextProviderCode;
  }
  if (typeof patch.enabled === 'boolean') updateSet.enabled = patch.enabled;
  if (typeof patch.payoutsEnabled === 'boolean') updateSet.payoutsEnabled = patch.payoutsEnabled;
  if (Array.isArray(patch.paymentMethods)) {
    updateSet.paymentMethods = patch.paymentMethods.map((m) => String(m).trim()).filter(Boolean);
  }
  if (Array.isArray(patch.payoutMethods)) {
    updateSet.payoutMethods = patch.payoutMethods.map((m) => String(m).trim()).filter(Boolean);
  }
  if (typeof patch.minTransactionMinor === 'number' && patch.minTransactionMinor > 0) {
    updateSet.minTransactionMinor = Math.round(patch.minTransactionMinor);
  }
  if (typeof patch.maxTransactionMinor === 'number' && patch.maxTransactionMinor > 0) {
    updateSet.maxTransactionMinor = Math.round(patch.maxTransactionMinor);
  }
  if (typeof patch.minPayoutMinor === 'number' && patch.minPayoutMinor > 0) {
    updateSet.minPayoutMinor = Math.round(patch.minPayoutMinor);
  }
  if (typeof patch.estimatedProcessingFeeBps === 'number' && patch.estimatedProcessingFeeBps >= 0) {
    updateSet.estimatedProcessingFeeBps = Math.min(1500, Math.round(patch.estimatedProcessingFeeBps));
  }
  if (typeof patch.taxRateBps === 'number' && patch.taxRateBps >= 0) {
    updateSet.taxRateBps = Math.min(3000, Math.round(patch.taxRateBps));
  }
  if (typeof patch.settlementSchedule === 'string' && patch.settlementSchedule.trim()) {
    updateSet.settlementSchedule = patch.settlementSchedule.trim().slice(0, 140);
  }

  const [updated] = await db
    .update(countryPaymentConfigs)
    .set(updateSet)
    .where(eq(countryPaymentConfigs.countryCode, code))
    .returning();

  await writeFinancialAuditLog({
    actorUid: adminUid,
    actorRole: 'admin',
    action: 'market_config_updated',
    entityType: 'country_payment_config',
    entityId: code,
    details: patch as Record<string, unknown>,
  });

  const matrixRows = await db
    .select()
    .from(countryProviderAvailability)
    .where(eq(countryProviderAvailability.countryCode, code));
  return mapMarketRow(updated, matrixRows.map(mapProviderAvailabilityRow));
}

export async function adminUpdateProviderConfig(
  adminUid: string,
  patch: {
    providerCode?: string;
    accountType?: 'personal_temporary' | 'business' | 'marketplace';
    environment?: PaymentEnvironment;
    livePaymentsEnabled?: boolean;
    liveEligibilityVerified?: boolean;
    supportsSplitPayments?: boolean;
    supportsAutomatedPayouts?: boolean;
    enabled?: boolean;
  },
): Promise<PaymentProviderConfigItem> {
  await ensureMonetizationDefaults();
  const providerCode = (patch.providerCode ?? 'paystack').trim().toLowerCase();
  const rows = await db
    .select()
    .from(paymentProviders)
    .where(eq(paymentProviders.code, providerCode))
    .limit(1);
  const current = rows[0];
  if (!current) throw new AppError(404, `Payment provider "${providerCode}" configuration not found.`);

  const adapter = getPaymentProvider(providerCode);
  const runtime = adapter.getRuntimeStatus();

  const nextEligibility =
    typeof patch.liveEligibilityVerified === 'boolean'
      ? patch.liveEligibilityVerified
      : current.liveEligibilityVerified;
  const wantsLive = patch.environment === 'live' || patch.livePaymentsEnabled === true;

  if (wantsLive) {
    if (!runtime.liveEnvGateEnabled) {
      throw new AppError(
        400,
        'Live payments remain locked on the server (ALLOW_LIVE_PAYMENTS is not set to "true").',
      );
    }
    if (!runtime.apiConfigured || runtime.secretKeyIsTestKey) {
      throw new AppError(
        400,
        'Configure a verified live PAYSTACK_SECRET_KEY (sk_live_...) in server secrets before enabling live mode.',
      );
    }
    if (!nextEligibility) {
      throw new AppError(
        400,
        'Confirm Paystack account eligibility, business compliance, and settlement verification before enabling live payments.',
      );
    }
  }

  const updateSet: Partial<typeof paymentProviders.$inferInsert> = {
    updatedByUid: adminUid,
    updatedAt: new Date(),
  };
  if (
    patch.accountType === 'personal_temporary' ||
    patch.accountType === 'business' ||
    patch.accountType === 'marketplace'
  ) {
    updateSet.accountType = patch.accountType;
  }
  if (typeof patch.enabled === 'boolean') updateSet.enabled = patch.enabled;
  if (typeof patch.liveEligibilityVerified === 'boolean') {
    updateSet.liveEligibilityVerified = patch.liveEligibilityVerified;
  }
  if (typeof patch.supportsSplitPayments === 'boolean') {
    updateSet.supportsSplitPayments = patch.supportsSplitPayments;
  }
  if (typeof patch.supportsAutomatedPayouts === 'boolean') {
    updateSet.supportsAutomatedPayouts = patch.supportsAutomatedPayouts;
  }
  if (patch.environment === 'test' || patch.environment === 'live') {
    updateSet.environment = patch.environment;
    updateSet.livePaymentsEnabled = patch.environment === 'live';
  } else if (typeof patch.livePaymentsEnabled === 'boolean') {
    updateSet.livePaymentsEnabled = patch.livePaymentsEnabled;
    if (!patch.livePaymentsEnabled) updateSet.environment = 'test';
  }

  await db
    .update(paymentProviders)
    .set(updateSet)
    .where(eq(paymentProviders.code, providerCode));

  await writeFinancialAuditLog({
    actorUid: adminUid,
    actorRole: 'admin',
    action: 'provider_config_updated',
    entityType: 'payment_provider',
    entityId: providerCode,
    environment: updateSet.environment === 'live' ? 'live' : 'test',
    details: patch as Record<string, unknown>,
  });

  return getProviderStatusRecord(providerCode);
}

export async function adminReviewPayoutRequest(
  adminUid: string,
  requestId: string,
  input: {
    status: 'under_review' | 'approved' | 'paid' | 'rejected' | 'failed';
    adminNote?: string;
    providerReference?: string;
    failureReason?: string;
  },
): Promise<PayoutRequestItem> {
  const rows = await db
    .select()
    .from(payoutRequests)
    .where(eq(payoutRequests.id, requestId))
    .limit(1);
  const req = rows[0];
  if (!req) throw new AppError(404, 'Payout request not found.');

  if (req.status === 'paid' && input.status !== 'paid') {
    throw new AppError(400, 'Completed payouts cannot be reverted directly; create an adjustment instead.');
  }

  const now = new Date();
  const updated = await db.transaction(async (trx) => {
    const [u] = await trx
      .update(payoutRequests)
      .set({
        status: input.status,
        adminNote: input.adminNote?.trim().slice(0, 400) || req.adminNote,
        failureReason:
          input.status === 'failed' || input.status === 'rejected'
            ? input.failureReason?.trim().slice(0, 300) || input.adminNote?.trim() || null
            : null,
        reviewedByUid: adminUid,
        reviewedAt: now,
        paidAt: input.status === 'paid' ? now : req.paidAt,
        updatedAt: now,
      })
      .where(eq(payoutRequests.id, requestId))
      .returning();

    if (input.status === 'paid') {
      const ptxId = `ptx-${crypto.randomUUID()}`;
      await trx.insert(payoutTransactions).values({
        id: ptxId,
        payoutRequestId: req.id,
        writerUid: req.writerUid,
        providerCode: 'manual_settlement',
        providerReference: input.providerReference?.trim() || `MANUAL-${Date.now()}`,
        currency: req.currency,
        minorUnits: req.minorUnits,
        amountMinor: req.amountMinor,
        feeMinor: 0,
        status: 'completed',
        executionMode: 'manual_settlement',
        rawPayload: { reviewedByUid: adminUid, note: input.adminNote ?? '' },
        createdAt: now,
        updatedAt: now,
      });

      if (req.writerUid) {
        await trx
          .insert(writerEarningsLedger)
          .values({
            id: `led-${crypto.randomUUID()}`,
            writerUid: req.writerUid,
            payoutRequestId: req.id,
            entryType: 'payout_debit',
            idempotencyKey: `payout:${req.id}`,
            currency: req.currency,
            minorUnits: req.minorUnits,
            grossAmountMinor: 0,
            processingFeeMinor: 0,
            platformCommissionMinor: 0,
            taxAmountMinor: 0,
            netAmountMinor: -req.amountMinor,
            availabilityStatus: 'paid_out',
            environment: 'test',
            isTest: true,
            description: `Payout settled (${req.destinationSummary})`,
            createdAt: now,
          })
          .onConflictDoNothing({ target: writerEarningsLedger.idempotencyKey });
      }
    } else if (input.status === 'failed') {
      await trx.insert(payoutTransactions).values({
        id: `ptx-${crypto.randomUUID()}`,
        payoutRequestId: req.id,
        writerUid: req.writerUid,
        providerCode: 'manual_settlement',
        providerReference: input.providerReference?.trim() || null,
        currency: req.currency,
        minorUnits: req.minorUnits,
        amountMinor: req.amountMinor,
        feeMinor: 0,
        status: 'failed',
        executionMode: 'manual_settlement',
        failureReason: input.failureReason?.trim() || 'Payout failed during settlement',
        rawPayload: { reviewedByUid: adminUid },
        createdAt: now,
        updatedAt: now,
      });
    }

    return u;
  });

  await writeFinancialAuditLog({
    actorUid: adminUid,
    actorRole: 'admin',
    action: `payout_request_${input.status}`,
    entityType: 'payout_request',
    entityId: req.id,
    details: {
      writerUid: req.writerUid,
      currency: req.currency,
      amountMinor: req.amountMinor,
      adminNote: input.adminNote ?? null,
    },
  });

  if (req.writerUid && (input.status === 'approved' || input.status === 'paid' || input.status === 'rejected' || input.status === 'failed')) {
    try {
      const amountLabel = formatMoneyMinor(req.amountMinor, req.currency, req.minorUnits);
      const statusCopy: Record<string, string> = {
        approved: `approved your payout request of ${amountLabel}. Settlement is being prepared.`,
        paid: `settled your payout of ${amountLabel} to ${req.destinationSummary}.`,
        rejected: `declined your payout request of ${amountLabel}.${input.adminNote ? ` Note: ${input.adminNote}` : ''}`,
        failed: `marked your payout of ${amountLabel} as failed.${input.failureReason ? ` Reason: ${input.failureReason}` : ''}`,
      };
      await db.insert(notifications).values({
        id: `notif-${crypto.randomUUID()}`,
        recipientUid: req.writerUid,
        actorUid: adminUid,
        type: 'payout',
        dedupeKey: `payout:${req.id}:${input.status}`,
        message: statusCopy[input.status] ?? `updated your payout request of ${amountLabel}.`,
        read: false,
      });
    } catch (notifErr) {
      console.error('Failed to insert payout notification:', notifErr);
    }
  }

  return {
    id: updated.id,
    writerUid: updated.writerUid,
    countryCode: updated.countryCode,
    currency: updated.currency,
    minorUnits: updated.minorUnits,
    amountMinor: updated.amountMinor,
    payoutMethod: updated.payoutMethod,
    destinationSummary: updated.destinationSummary,
    status: updated.status as PayoutRequestStatus,
    writerNote: updated.writerNote,
    adminNote: updated.adminNote,
    failureReason: updated.failureReason,
    createdAt: formatDateLabel(updated.createdAt),
    reviewedAt: updated.reviewedAt ? formatDateLabel(updated.reviewedAt) : null,
    paidAt: updated.paidAt ? formatDateLabel(updated.paidAt) : null,
  };
}

export async function adminProcessRefundOrDispute(
  adminUid: string,
  input: {
    refundId?: string;
    transactionId?: string;
    kind?: 'refund' | 'reversal' | 'dispute';
    reason?: string;
    decision: 'under_review' | 'approved' | 'processed' | 'rejected';
    revokeAccess?: boolean;
    adminNote?: string;
    providerRefundRef?: string;
    skipProviderRefundApi?: boolean;
  },
): Promise<RefundReversalItem> {
  const now = new Date();
  let refundRow: typeof refundsReversals.$inferSelect | null = null;

  if (input.refundId) {
    const rows = await db
      .select()
      .from(refundsReversals)
      .where(eq(refundsReversals.id, input.refundId))
      .limit(1);
    refundRow = rows[0] ?? null;
    if (!refundRow) throw new AppError(404, 'Refund record not found.');
  } else if (input.transactionId) {
    const txRows = await db
      .select()
      .from(paymentTransactions)
      .where(eq(paymentTransactions.id, input.transactionId))
      .limit(1);
    const tx = txRows[0];
    if (!tx) throw new AppError(404, 'Transaction not found.');
    if (tx.status !== 'successful') {
      throw new AppError(400, `Cannot refund or dispute a transaction in "${tx.status}" status.`);
    }
    const pRows = await db
      .select()
      .from(purchases)
      .where(eq(purchases.transactionId, tx.id))
      .limit(1);
    const pur = pRows[0] ?? null;
    const newId = `ref-${crypto.randomUUID()}`;
    const [inserted] = await db
      .insert(refundsReversals)
      .values({
        id: newId,
        transactionId: tx.id,
        purchaseId: pur?.id ?? null,
        buyerUid: tx.buyerUid,
        writerUid: tx.writerUid,
        publicationId: tx.publicationId,
        kind: input.kind ?? 'refund',
        reason: input.reason?.trim().slice(0, 500) || 'Administrative refund / reversal',
        currency: tx.currency,
        minorUnits: tx.minorUnits,
        amountMinor: tx.grossAmountMinor,
        status: 'requested',
        revokeAccess: input.revokeAccess !== false,
        requestedByUid: adminUid === 'system-webhook' ? null : adminUid,
      })
      .returning();
    refundRow = inserted;
  } else {
    throw new AppError(400, 'Specify either refundId or transactionId.');
  }

  const target = refundRow;
  const shouldRevoke =
    typeof input.revokeAccess === 'boolean' ? input.revokeAccess : target.revokeAccess;

  // Execute Paystack Refund API when processing a refund for a real Paystack API transaction
  let resolvedProviderRefundRef = input.providerRefundRef?.trim() || target.providerRefundRef;
  if (
    input.decision === 'processed' &&
    target.kind === 'refund' &&
    !input.skipProviderRefundApi &&
    !resolvedProviderRefundRef
  ) {
    const txLookup = await db
      .select()
      .from(paymentTransactions)
      .where(eq(paymentTransactions.id, target.transactionId))
      .limit(1);
    const origTx = txLookup[0];
    if (origTx && origTx.verificationSource === 'paystack_api') {
      const adapter = getPaymentProvider(origTx.providerCode);
      if (adapter.initiateRefund && adapter.getRuntimeStatus().apiConfigured) {
        const apiRefund = await adapter.initiateRefund({
          txRef: origTx.txRef,
          providerTransactionId: origTx.providerTransactionId,
          amountMinor: target.amountMinor,
          currency: target.currency,
          reason: target.reason,
          environment: origTx.environment === 'live' ? 'live' : 'test',
        });
        if (apiRefund.providerRefundRef) {
          resolvedProviderRefundRef = apiRefund.providerRefundRef;
        }
      }
    }
  }

  const updated = await db.transaction(async (trx) => {
    const [u] = await trx
      .update(refundsReversals)
      .set({
        status: input.decision,
        revokeAccess: shouldRevoke,
        adminNote: input.adminNote?.trim().slice(0, 400) || target.adminNote,
        providerRefundRef: resolvedProviderRefundRef,
        reviewedByUid: adminUid === 'system-webhook' ? target.reviewedByUid : adminUid,
        processedAt: input.decision === 'processed' ? now : target.processedAt,
        updatedAt: now,
      })
      .where(eq(refundsReversals.id, target.id))
      .returning();

    if (input.decision === 'processed') {
      const nextTxStatus = target.kind === 'dispute' ? 'disputed' : 'refunded';
      const txRows = await trx
        .select()
        .from(paymentTransactions)
        .where(eq(paymentTransactions.id, target.transactionId))
        .limit(1);
      const tx = txRows[0];

      await trx
        .update(paymentTransactions)
        .set({ status: nextTxStatus, updatedAt: now })
        .where(eq(paymentTransactions.id, target.transactionId));

      if (target.purchaseId) {
        await trx
          .update(purchases)
          .set({ status: nextTxStatus, updatedAt: now })
          .where(eq(purchases.id, target.purchaseId));

        if (shouldRevoke) {
          await trx
            .update(contentEntitlements)
            .set({
              status: 'revoked',
              revokedAt: now,
              revokeReason: `${target.kind}: ${target.reason}`,
            })
            .where(eq(contentEntitlements.purchaseId, target.purchaseId));
        }
      }

      // Reflect refund/reversal accurately in writer's financial ledger (idempotent)
      if (tx && tx.writerUid) {
        // Check if original sale credit was still pending or already available
        const origCredit = await trx
          .select({ availabilityStatus: writerEarningsLedger.availabilityStatus })
          .from(writerEarningsLedger)
          .where(eq(writerEarningsLedger.idempotencyKey, `sale:${tx.id}`))
          .limit(1);
        const origStatus = origCredit[0]?.availabilityStatus === 'pending' ? 'pending' : 'available';

        await trx
          .insert(writerEarningsLedger)
          .values({
            id: `led-${crypto.randomUUID()}`,
            writerUid: tx.writerUid,
            transactionId: tx.id,
            purchaseId: target.purchaseId,
            publicationId: tx.publicationId,
            refundId: target.id,
            entryType: target.kind === 'dispute' ? 'dispute_hold' : 'refund_debit',
            idempotencyKey: `refund:${target.id}`,
            currency: tx.currency,
            minorUnits: tx.minorUnits,
            grossAmountMinor: -tx.grossAmountMinor,
            processingFeeMinor: 0,
            platformCommissionMinor: -tx.platformCommissionMinor,
            taxAmountMinor: -tx.taxAmountMinor,
            netAmountMinor: -tx.writerNetMinor,
            availabilityStatus: origStatus,
            environment: tx.environment,
            isTest: tx.isTest,
            description: `${target.kind === 'dispute' ? 'Dispute hold' : 'Refund reversal'} for "${tx.publicationTitleSnapshot}" (${tx.txRef})`,
            createdAt: now,
          })
          .onConflictDoNothing({ target: writerEarningsLedger.idempotencyKey });
      }
    }

    return u;
  });

  const isWebhookActor = adminUid === 'system-webhook';
  const resolvedActorUid = isWebhookActor ? null : adminUid;

  await writeFinancialAuditLog({
    actorUid: resolvedActorUid,
    actorRole: isWebhookActor ? 'webhook' : 'admin',
    action: `refund_${input.decision}`,
    entityType: 'refund_reversal',
    entityId: updated.id,
    details: {
      transactionId: updated.transactionId,
      kind: updated.kind,
      currency: updated.currency,
      amountMinor: updated.amountMinor,
      revokeAccess: updated.revokeAccess,
      adminNote: input.adminNote ?? null,
    },
  });

  if (input.decision === 'processed' || input.decision === 'rejected') {
    const amountLabel = formatMoneyMinor(updated.amountMinor, updated.currency, updated.minorUnits);
    const buyerNotifActor = resolvedActorUid ?? updated.writerUid ?? updated.buyerUid;
    if (updated.buyerUid && buyerNotifActor) {
      try {
        await db.insert(notifications).values({
          id: `notif-${crypto.randomUUID()}`,
          recipientUid: updated.buyerUid,
          actorUid: buyerNotifActor,
          type: 'refund',
          publicationId: updated.publicationId,
          dedupeKey: `refund:buyer:${updated.id}:${input.decision}`,
          message:
            input.decision === 'processed'
              ? `processed your ${updated.kind} of ${amountLabel}.${updated.revokeAccess ? ' Reading access was revoked.' : ''}`
              : `reviewed and declined your ${updated.kind} request of ${amountLabel}.${input.adminNote ? ` Note: ${input.adminNote}` : ''}`,
          read: false,
        });
      } catch (notifErr) {
        console.error('Failed to insert buyer refund notification:', notifErr);
      }
    }
    const writerNotifActor = resolvedActorUid ?? updated.buyerUid ?? updated.writerUid;
    if (input.decision === 'processed' && updated.writerUid && writerNotifActor) {
      try {
        await db.insert(notifications).values({
          id: `notif-${crypto.randomUUID()}`,
          recipientUid: updated.writerUid,
          actorUid: writerNotifActor,
          type: 'refund',
          publicationId: updated.publicationId,
          dedupeKey: `refund:writer:${updated.id}:${input.decision}`,
          message: `processed a ${updated.kind} of ${amountLabel}. Your earnings ledger has been adjusted accordingly.`,
          read: false,
        });
      } catch (notifErr) {
        console.error('Failed to insert writer refund notification:', notifErr);
      }
    }
  }

  return {
    id: updated.id,
    transactionId: updated.transactionId,
    purchaseId: updated.purchaseId,
    kind: (updated.kind === 'reversal' || updated.kind === 'dispute'
      ? updated.kind
      : 'refund') as RefundReversalItem['kind'],
    reason: updated.reason,
    currency: updated.currency,
    minorUnits: updated.minorUnits,
    amountMinor: updated.amountMinor,
    status: updated.status as RefundStatus,
    revokeAccess: updated.revokeAccess,
    adminNote: updated.adminNote,
    processedAt: updated.processedAt ? formatDateLabel(updated.processedAt) : null,
    createdAt: formatDateLabel(updated.createdAt),
  };
}
