import { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Coins,
  Download,
  Globe,
  Plus,
  RefreshCw,
  RotateCcw,
  Search,
  ShieldCheck,
  Sliders,
  Trash2,
  Wallet,
  Webhook,
} from 'lucide-react';
import { AdminGuard } from '../components/AdminGuard';
import { usePlatform } from '../context/PlatformContext';
import { apiRequest } from '../lib/api';
import { downloadCsv } from '../lib/csv';
import {
  AdminTransactionItem,
  AdminWalletFinanceData,
  CommissionSettingItem,
  CountryPaymentConfigItem,
  FinancialAuditLogItem,
  formatMoneyMinor,
  isAdminRole,
  PaymentProviderConfigItem,
  PayoutRequestItem,
  RefundReversalItem,
  TokenPackageItem,
  WalletStatus,
  WebhookEventItem,
} from '../types/domain';

type AdminTab =
  | 'overview'
  | 'wallets'
  | 'packages'
  | 'transactions'
  | 'payouts'
  | 'refunds'
  | 'markets'
  | 'audit';

interface AdminDashboardResponse {
  provider: PaymentProviderConfigItem;
  markets: CountryPaymentConfigItem[];
  activeCommission: CommissionSettingItem;
  commissionHistory: CommissionSettingItem[];
  revenueByCurrency: {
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
  }[];
  transactions: AdminTransactionItem[];
  verifications: {
    id: string;
    transactionId: string;
    txRef: string;
    verificationSource: string;
    verifiedStatus: string;
    amountMatched: boolean;
    currencyMatched: boolean;
    referenceMatched: boolean;
    providerChargedMinor: number;
    providerFeeMinor: number;
    providerCurrency: string;
    errorMessage: string | null;
    createdAt: string;
  }[];
  writerEarnings: {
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
  }[];
  payoutRequests: PayoutRequestItem[];
  refunds: RefundReversalItem[];
  webhooks: WebhookEventItem[];
  auditLogs: FinancialAuditLogItem[];
}

export function AdminMonetizationPage() {
  const { currentUser, authLoading, showToast } = usePlatform();

  const [tab, setTab] = useState<AdminTab>('overview');
  const [data, setData] = useState<AdminDashboardResponse | null>(null);
  const [walletFinance, setWalletFinance] = useState<AdminWalletFinanceData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  // Transaction filters
  const [txRefQuery, setTxRefQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [countryFilter, setCountryFilter] = useState('all');
  const [dateRange, setDateRange] = useState<'all' | '7d' | '30d' | '90d'>('all');

  // Commission form state
  const [commPercentInput, setCommPercentInput] = useState('15');
  const [writerShareInput, setWriterShareInput] = useState('85');
  const [taxPercentInput, setTaxPercentInput] = useState('0');
  const [holdDaysInput, setHoldDaysInput] = useState('7');
  const [feeAllocationInput, setFeeAllocationInput] =
    useState<CommissionSettingItem['processingFeeAllocation']>('platform');
  const [promoPolicyInput, setPromoPolicyInput] =
    useState<CommissionSettingItem['promoTokenEarningsPolicy']>('no_cash_attribution');
  const [commNotes, setCommNotes] = useState('');

  // Quick Refund drawer state
  const [refundTxTarget, setRefundTxTarget] = useState<AdminTransactionItem | null>(null);
  const [refundKind, setRefundKind] = useState<'refund' | 'reversal' | 'dispute'>('refund');
  const [refundReason, setRefundReason] = useState('');
  const [refundRevokeAccess, setRefundRevokeAccess] = useState(true);

  // Admin Wallet Adjustment form state
  const [adjUid, setAdjUid] = useState('');
  const [adjKind, setAdjKind] = useState<'wallet_monetary' | 'promo_tokens' | 'purchased_tokens'>(
    'promo_tokens',
  );
  const [adjDelta, setAdjDelta] = useState('0');
  const [adjStatus, setAdjStatus] = useState<'' | WalletStatus>('');
  const [adjReason, setAdjReason] = useState('');

  // Token Package creator state
  const [pkgCountry, setPkgCountry] = useState('NG');
  const [pkgName, setPkgName] = useState('');
  const [pkgDesc, setPkgDesc] = useState('');
  const [pkgTokens, setPkgTokens] = useState('50');
  const [pkgBonus, setPkgBonus] = useState('0');
  const [pkgPriceMajor, setPkgPriceMajor] = useState('2500');
  const [pkgPromo, setPkgPromo] = useState(false);

  // Promo Campaign creator state
  const [promoCode, setPromoCode] = useState('');
  const [promoName, setPromoName] = useState('');
  const [promoTokens, setPromoTokens] = useState('10');
  const [promoMaxRedemptions, setPromoMaxRedemptions] = useState('100');

  const loadDashboard = useCallback(async () => {
    if (!currentUser || !isAdminRole(currentUser.role)) {
      setLoading(false);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const qs = new URLSearchParams({
        status: statusFilter,
        country: countryFilter,
        dateRange,
      });
      if (txRefQuery.trim()) qs.set('txRef', txRefQuery.trim());
      const walletQs = new URLSearchParams({ dateRange });
      if (countryFilter !== 'all') walletQs.set('country', countryFilter);

      const [res, wfRes] = await Promise.all([
        apiRequest<AdminDashboardResponse>(
          `/api/admin/monetization/dashboard?${qs.toString()}`,
          { requireToken: true },
        ),
        apiRequest<AdminWalletFinanceData>(
          `/api/admin/finance/wallets?${walletQs.toString()}`,
          { requireToken: true },
        ).catch(() => null),
      ]);
      setData(res);
      setWalletFinance(wfRes);
      setCommPercentInput(String(res.activeCommission.platformCommissionBps / 100));
      setWriterShareInput(
        String((res.activeCommission.writerRevenueShareBps ?? 10000 - res.activeCommission.platformCommissionBps) / 100),
      );
      setTaxPercentInput(String(res.activeCommission.taxRateBps / 100));
      setHoldDaysInput(String(res.activeCommission.settlementHoldDays));
      setFeeAllocationInput(res.activeCommission.processingFeeAllocation ?? 'platform');
      setPromoPolicyInput(res.activeCommission.promoTokenEarningsPolicy ?? 'no_cash_attribution');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load admin monetization controls.');
    } finally {
      setLoading(false);
    }
  }, [countryFilter, currentUser, dateRange, statusFilter, txRefQuery]);

  useEffect(() => {
    if (!authLoading) {
      loadDashboard();
    }
  }, [authLoading, loadDashboard]);

  const handleReverify = async (tx: AdminTransactionItem, simulatedOutcome?: 'successful' | 'failed') => {
    setBusyId(tx.id);
    try {
      const res = await apiRequest<{ status: string; unlocked: boolean }>(
        `/api/admin/monetization/transactions/${encodeURIComponent(tx.txRef)}/reverify`,
        {
          method: 'POST',
          body: simulatedOutcome ? { simulatedOutcome } : {},
          requireToken: true,
        },
      );
      showToast(`Re-verification complete: ${res.status}`);
      await loadDashboard();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Re-verification failed.');
    } finally {
      setBusyId(null);
    }
  };

  const handlePayoutDecision = async (
    requestId: string,
    status: 'under_review' | 'approved' | 'paid' | 'rejected' | 'failed',
  ) => {
    setBusyId(requestId);
    try {
      await apiRequest(`/api/admin/monetization/payouts/${encodeURIComponent(requestId)}`, {
        method: 'PATCH',
        body: {
          status,
          adminNote: `Marked ${status.replace('_', ' ')} via Admin Finance`,
          providerReference: status === 'paid' ? `SETTLED-${Date.now()}` : undefined,
        },
        requireToken: true,
      });
      showToast(`Payout marked ${status.replace('_', ' ')}`);
      await loadDashboard();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not update payout status.');
    } finally {
      setBusyId(null);
    }
  };

  const handleRefundDecision = async (
    refundId: string,
    decision: 'under_review' | 'approved' | 'processed' | 'rejected',
    revokeAccess: boolean,
  ) => {
    setBusyId(refundId);
    try {
      await apiRequest('/api/admin/monetization/refunds', {
        method: 'POST',
        body: { refundId, decision, revokeAccess },
        requireToken: true,
      });
      showToast(`Refund ${decision}`);
      await loadDashboard();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not update refund.');
    } finally {
      setBusyId(null);
    }
  };

  const handleInitiateAdminRefund = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!refundTxTarget) return;
    setBusyId(refundTxTarget.id);
    try {
      await apiRequest('/api/admin/monetization/refunds', {
        method: 'POST',
        body: {
          transactionId: refundTxTarget.id,
          kind: refundKind,
          reason: refundReason.trim() || `Admin ${refundKind}`,
          decision: 'processed',
          revokeAccess: refundRevokeAccess,
        },
        requireToken: true,
      });
      setRefundTxTarget(null);
      setRefundReason('');
      showToast(`${refundKind} processed and ledger adjusted`);
      await loadDashboard();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not process refund.');
    } finally {
      setBusyId(null);
    }
  };

  const handleSaveCommission = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusyId('commission');
    try {
      await apiRequest('/api/admin/monetization/commission', {
        method: 'PATCH',
        body: {
          platformCommissionBps: Math.round(Number(commPercentInput) * 100),
          writerRevenueShareBps: Math.round(Number(writerShareInput) * 100),
          taxRateBps: Math.round(Number(taxPercentInput) * 100),
          settlementHoldDays: Math.round(Number(holdDaysInput)),
          processingFeeAllocation: feeAllocationInput,
          promoTokenEarningsPolicy: promoPolicyInput,
          notes: commNotes.trim() || 'Updated via Admin Finance console',
        },
        requireToken: true,
      });
      setCommNotes('');
      showToast('Commission settings updated and audit-logged');
      await loadDashboard();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not update commission settings.');
    } finally {
      setBusyId(null);
    }
  };

  const handleWalletAdjustment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!adjUid || !adjReason.trim()) {
      showToast('Select a reader wallet and provide an audit reason.');
      return;
    }
    setBusyId('wallet-adj');
    try {
      await apiRequest('/api/admin/finance/adjustments', {
        method: 'POST',
        requireToken: true,
        body: {
          targetUid: adjUid,
          adjustmentKind: adjKind,
          delta: Number(adjDelta) || 0,
          reason: adjReason.trim(),
          walletStatus: adjStatus || undefined,
        },
      });
      setAdjDelta('0');
      setAdjReason('');
      setAdjStatus('');
      showToast('Wallet adjustment recorded in immutable ledger');
      await loadDashboard();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Wallet adjustment failed.');
    } finally {
      setBusyId(null);
    }
  };

  const handleCreateTokenPackage = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!pkgName.trim()) return;
    const market = data?.markets.find((m) => m.countryCode === pkgCountry);
    const minorUnits = market?.minorUnits ?? 2;
    const priceMinor = Math.round((Number(pkgPriceMajor) || 0) * Math.pow(10, minorUnits));
    setBusyId('new-pkg');
    try {
      await apiRequest('/api/admin/finance/packages', {
        method: 'POST',
        requireToken: true,
        body: {
          countryCode: pkgCountry,
          name: pkgName.trim(),
          description: pkgDesc.trim(),
          tokenQuantity: Number(pkgTokens) || 0,
          bonusTokens: Number(pkgBonus) || 0,
          priceMinor,
          isPromotional: pkgPromo,
          enabled: true,
        },
      });
      setPkgName('');
      setPkgDesc('');
      showToast('Token package created');
      await loadDashboard();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not create token package.');
    } finally {
      setBusyId(null);
    }
  };

  const handleToggleTokenPackage = async (pkg: TokenPackageItem) => {
    setBusyId(pkg.id);
    try {
      await apiRequest(`/api/admin/finance/packages/${encodeURIComponent(pkg.id)}`, {
        method: 'PUT',
        requireToken: true,
        body: {
          countryCode: pkg.countryCode,
          name: pkg.name,
          description: pkg.description,
          tokenQuantity: pkg.tokenQuantity,
          bonusTokens: pkg.bonusTokens,
          priceMinor: pkg.priceMinor,
          isPromotional: pkg.isPromotional,
          enabled: !pkg.enabled,
          sortOrder: pkg.sortOrder,
        },
      });
      showToast(`Token package ${pkg.enabled ? 'disabled' : 'enabled'}`);
      await loadDashboard();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not update token package.');
    } finally {
      setBusyId(null);
    }
  };

  const handleDeleteTokenPackage = async (pkgId: string) => {
    setBusyId(pkgId);
    try {
      await apiRequest(`/api/admin/finance/packages/${encodeURIComponent(pkgId)}`, {
        method: 'DELETE',
        requireToken: true,
      });
      showToast('Token package removed');
      await loadDashboard();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not delete token package.');
    } finally {
      setBusyId(null);
    }
  };

  const handleCreatePromoCampaign = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!promoCode.trim() || !promoName.trim()) return;
    setBusyId('new-promo');
    try {
      await apiRequest('/api/admin/finance/promo-campaigns', {
        method: 'POST',
        requireToken: true,
        body: {
          code: promoCode.trim().toUpperCase(),
          name: promoName.trim(),
          bonusTokens: Number(promoTokens) || 10,
          maxRedemptions: promoMaxRedemptions ? Number(promoMaxRedemptions) : null,
          earnsWriterCash: false,
          enabled: true,
        },
      });
      setPromoCode('');
      setPromoName('');
      showToast('Promo token campaign created');
      await loadDashboard();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not save promo campaign.');
    } finally {
      setBusyId(null);
    }
  };

  const handleWalletRefundDecision = async (
    refundId: string,
    decision: 'approved' | 'processed' | 'rejected',
    revokeAccess: boolean,
  ) => {
    setBusyId(refundId);
    try {
      await apiRequest('/api/admin/finance/wallet-refunds', {
        method: 'POST',
        requireToken: true,
        body: { refundId, decision, revokeAccess },
      });
      showToast(`Wallet refund ${decision}`);
      await loadDashboard();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Wallet refund action failed.');
    } finally {
      setBusyId(null);
    }
  };

  const handleToggleMarket = async (
    market: CountryPaymentConfigItem,
    field: 'enabled' | 'payoutsEnabled',
  ) => {
    setBusyId(market.countryCode);
    try {
      await apiRequest(`/api/admin/monetization/markets/${encodeURIComponent(market.countryCode)}`, {
        method: 'PATCH',
        body: { [field]: !market[field] },
        requireToken: true,
      });
      showToast(`Updated ${market.countryName} market configuration`);
      await loadDashboard();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Market update failed.');
    } finally {
      setBusyId(null);
    }
  };

  const handleUpdateProvider = async (patch: Record<string, unknown>) => {
    setBusyId('provider');
    try {
      await apiRequest('/api/admin/monetization/provider', {
        method: 'PATCH',
        body: patch,
        requireToken: true,
      });
      showToast('Payment provider configuration updated');
      await loadDashboard();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Provider update blocked.');
    } finally {
      setBusyId(null);
    }
  };

  if (!authLoading && (!currentUser || !isAdminRole(currentUser.role))) {
    return <AdminGuard activeSection="admin-monetization">{null}</AdminGuard>;
  }

  return (
    <AdminGuard activeSection="admin-monetization">
      <div className="space-y-7">
        {/* Header */}
        <header className="pb-6 border-b border-hairline flex flex-col sm:flex-row sm:items-end justify-between gap-4">
          <div>
            <div className="flex flex-wrap items-center gap-2 text-xs text-muted">
              <span className="inline-flex items-center gap-1 text-violet-ink font-semibold">
                <ShieldCheck className="w-3.5 h-3.5" />
                <span>Admin Finance</span>
              </span>
              <span aria-hidden="true">·</span>
              <span>Wallets, Book Tokens &amp; Payment Infrastructure</span>
            </div>
            <h1 className="mt-1 font-serif text-3xl font-semibold tracking-tight text-ink">
              Payment Operations &amp; Ledger
            </h1>
            <p className="mt-1 text-sm text-secondary">
              Per-currency financial reporting, reader wallets, book token packages, Paystack
              verification, payouts, refunds, and country payment controls.
            </p>
          </div>

          <button
            type="button"
            onClick={loadDashboard}
            disabled={loading}
            className="px-3.5 py-2 rounded-md border border-border-strong text-xs font-semibold text-ink hover:bg-subtle inline-flex items-center gap-1.5 self-start sm:self-auto cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            <span>Refresh ledger</span>
          </button>
        </header>

        {/* Tabs */}
        <div role="tablist" className="flex items-center gap-1.5 overflow-x-auto pb-1">
          {(
            [
              { id: 'overview', label: 'Overview & Reports' },
              {
                id: 'wallets',
                label: `Wallets & Tokens (${walletFinance?.wallets.length ?? 0})`,
              },
              {
                id: 'packages',
                label: `Token Packages (${walletFinance?.packages.length ?? 0})`,
              },
              { id: 'transactions', label: `Transactions (${data?.transactions.length ?? 0})` },
              {
                id: 'payouts',
                label: `Payouts (${(data?.payoutRequests ?? []).filter((p) => ['requested', 'under_review', 'approved'].includes(p.status)).length})`,
              },
              {
                id: 'refunds',
                label: `Refunds & Disputes (${(data?.refunds.length ?? 0) + (walletFinance?.walletRefunds.length ?? 0)})`,
              },
              { id: 'markets', label: 'Markets & Commission' },
              { id: 'audit', label: 'Provider, Webhooks & Audit' },
            ] as { id: AdminTab; label: string }[]
          ).map((item) => (
            <button
              key={item.id}
              role="tab"
              type="button"
              aria-selected={tab === item.id}
              onClick={() => setTab(item.id)}
              className={`px-3.5 py-2 rounded-md text-xs font-medium whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                tab === item.id
                  ? 'bg-cta text-cta-fg'
                  : 'text-secondary hover:text-ink hover:bg-subtle/70'
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>

        {error && (
          <div className="p-4 rounded-lg bg-elevated border border-apricot/60 text-xs text-ink">
            {error}
          </div>
        )}

        {loading && !data ? (
          <div className="space-y-4">
            <div className="h-32 rounded-lg bg-elevated animate-pulse" />
            <div className="h-64 rounded-lg bg-elevated animate-pulse" />
          </div>
        ) : (
          data && (
            <>
              {/* TAB 1: OVERVIEW & REPORTS */}
              {tab === 'overview' && (
                <div className="space-y-6">
                  {/* Provider & Safety Guard Banner */}
                  <section className="p-5 rounded-xl bg-card border border-hairline flex flex-col md:flex-row md:items-center justify-between gap-4">
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-semibold text-sm text-ink">
                          Provider: {data.provider.displayName}
                        </span>
                        <span className="px-2 py-0.5 rounded bg-elevated border border-hairline font-mono text-[11px] text-violet-ink uppercase">
                          {data.provider.environment} mode
                        </span>
                        <span className="px-2 py-0.5 rounded bg-elevated border border-hairline text-[11px] text-secondary capitalize">
                          {data.provider.accountType.replace('_', ' ')} account
                        </span>
                      </div>
                      <p className="text-xs text-secondary leading-relaxed">
                        Live payments remain gated until{' '}
                        <code className="font-mono text-[11px]">ALLOW_LIVE_PAYMENTS=true</code>, a
                        verified live Paystack secret key (<code className="font-mono text-[11px]">sk_live_...</code>),
                        and business/settlement eligibility are all confirmed.
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => setTab('audit')}
                      className="px-3.5 py-2 rounded-md border border-border-strong text-xs font-semibold text-ink hover:bg-subtle whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      Provider settings
                    </button>
                  </section>

                  {/* Per-Currency Revenue Reports */}
                  <section className="space-y-3">
                    <h2 className="font-serif text-xl font-semibold text-ink">
                      Financial Summary by Currency
                    </h2>
                    {data.revenueByCurrency.length === 0 ? (
                      <div className="p-8 rounded-lg bg-card border border-hairline text-center text-xs text-secondary">
                        No transactions recorded yet. Test purchases in NGN, GHS, KES, or RWF will
                        populate per-currency reports here.
                      </div>
                    ) : (
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                        {data.revenueByCurrency.map((r) => (
                          <div
                            key={r.currency}
                            className="p-5 rounded-xl bg-card border border-hairline space-y-4"
                          >
                            <div className="flex items-center justify-between pb-2 border-b border-hairline">
                              <span className="px-2.5 py-0.5 rounded bg-highlight font-mono text-xs font-semibold text-ink">
                                {r.currency}
                              </span>
                              <span className="text-[11px] text-muted tabular-nums">
                                {r.successfulCount} ok · {r.failedCount} failed · {r.refundedCount}{' '}
                                refunded
                              </span>
                            </div>
                            <div className="grid grid-cols-2 gap-3 text-xs">
                              <div>
                                <div className="text-muted">Gross volume</div>
                                <div className="mt-0.5 font-mono text-base font-semibold text-ink tabular-nums">
                                  {formatMoneyMinor(r.grossVolumeMinor, r.currency, r.minorUnits)}
                                </div>
                              </div>
                              <div>
                                <div className="text-muted">Platform commission</div>
                                <div className="mt-0.5 font-mono text-base font-semibold text-deep-teal dark:text-fresh-mint tabular-nums">
                                  {formatMoneyMinor(r.platformCommissionMinor, r.currency, r.minorUnits)}
                                </div>
                              </div>
                              <div>
                                <div className="text-muted">Writer net payable</div>
                                <div className="mt-0.5 font-mono text-sm font-semibold text-ink tabular-nums">
                                  {formatMoneyMinor(r.writerNetPayableMinor, r.currency, r.minorUnits)}
                                </div>
                              </div>
                              <div>
                                <div className="text-muted">Processor fees / Refunds</div>
                                <div className="mt-0.5 font-mono text-sm text-secondary tabular-nums">
                                  {formatMoneyMinor(r.processingFeesMinor, r.currency, r.minorUnits)} /{' '}
                                  {formatMoneyMinor(r.refundedVolumeMinor, r.currency, r.minorUnits)}
                                </div>
                              </div>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </section>
                </div>
              )}

              {/* TAB: READER WALLETS & BOOK TOKENS */}
              {tab === 'wallets' && walletFinance && (
                <div className="space-y-6">
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-3.5">
                    {[
                      {
                        label: 'Purchased Tokens Issued',
                        val: walletFinance.tokenTotals.purchasedTokensIssued.toLocaleString(),
                      },
                      {
                        label: 'Promo Tokens Issued',
                        val: walletFinance.tokenTotals.promoTokensIssued.toLocaleString(),
                      },
                      {
                        label: 'Tokens Spent on Unlocks',
                        val: walletFinance.tokenTotals.tokensSpent.toLocaleString(),
                      },
                      {
                        label: 'Outstanding Tokens',
                        val: (
                          walletFinance.tokenTotals.purchasedTokensOutstanding +
                          walletFinance.tokenTotals.promoTokensOutstanding
                        ).toLocaleString(),
                      },
                    ].map((card) => (
                      <div key={card.label} className="p-4 rounded-xl bg-card border border-hairline">
                        <div className="text-[11px] text-muted">{card.label}</div>
                        <div className="mt-1 font-mono text-2xl font-semibold text-ink tabular-nums">
                          {card.val}
                        </div>
                      </div>
                    ))}
                  </div>

                  {walletFinance.summaryByCurrency.length > 0 && (
                    <section className="rounded-xl bg-card border border-hairline overflow-x-auto">
                      <div className="px-4 py-3 border-b border-hairline text-xs font-semibold text-ink">
                        Wallet &amp; Token Economy Summary by Currency
                      </div>
                      <table className="w-full text-left text-xs">
                        <thead className="bg-elevated border-b border-hairline text-muted font-mono text-[11px]">
                          <tr>
                            <th className="py-2.5 px-4">Currency</th>
                            <th className="py-2.5 px-3 text-right">Wallets</th>
                            <th className="py-2.5 px-3 text-right">Wallet Liability</th>
                            <th className="py-2.5 px-3 text-right">Top-Ups</th>
                            <th className="py-2.5 px-3 text-right">Attributed Gross</th>
                            <th className="py-2.5 px-3 text-right">Commission</th>
                            <th className="py-2.5 px-4 text-right">Writer Net</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-hairline font-mono tabular-nums">
                          {walletFinance.summaryByCurrency.map((s) => (
                            <tr key={s.currency}>
                              <td className="py-2.5 px-4 font-semibold text-ink">{s.currency}</td>
                              <td className="py-2.5 px-3 text-right">{s.walletsCount}</td>
                              <td className="py-2.5 px-3 text-right">
                                {formatMoneyMinor(s.totalWalletBalanceMinor, s.currency, s.minorUnits)}
                              </td>
                              <td className="py-2.5 px-3 text-right">
                                {formatMoneyMinor(s.totalTopupsMinor, s.currency, s.minorUnits)}
                              </td>
                              <td className="py-2.5 px-3 text-right">
                                {formatMoneyMinor(s.attributedGrossMinor, s.currency, s.minorUnits)}
                              </td>
                              <td className="py-2.5 px-3 text-right text-deep-teal dark:text-fresh-mint">
                                {formatMoneyMinor(s.platformCommissionMinor, s.currency, s.minorUnits)}
                              </td>
                              <td className="py-2.5 px-4 text-right font-semibold text-ink">
                                {formatMoneyMinor(s.writerNetMinor, s.currency, s.minorUnits)}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </section>
                  )}

                  {/* Audited Admin Wallet / Token Adjustment */}
                  <form
                    onSubmit={handleWalletAdjustment}
                    className="p-5 rounded-xl bg-card border border-hairline space-y-4 text-xs"
                  >
                    <div className="flex items-center gap-2">
                      <Wallet className="w-4 h-4 text-deep-teal dark:text-fresh-mint" />
                      <h2 className="font-serif text-lg font-semibold text-ink">
                        Audited Wallet &amp; Token Adjustment
                      </h2>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                      <div>
                        <label className="block text-secondary mb-1">Reader Wallet</label>
                        <select
                          required
                          value={adjUid}
                          onChange={(e) => setAdjUid(e.target.value)}
                          className="w-full px-3 py-2 rounded-md bg-canvas border border-hairline text-ink"
                        >
                          <option value="">Select reader...</option>
                          {walletFinance.wallets.map((w) => (
                            <option key={w.id} value={w.userUid}>
                              @{w.userHandle} ({w.currency}) — {w.purchasedTokensBalance}p /{' '}
                              {w.promoTokensBalance}b
                            </option>
                          ))}
                        </select>
                      </div>
                      <div>
                        <label className="block text-secondary mb-1">Adjustment Kind</label>
                        <select
                          value={adjKind}
                          onChange={(e) =>
                            setAdjKind(
                              e.target.value as
                                | 'wallet_monetary'
                                | 'promo_tokens'
                                | 'purchased_tokens',
                            )
                          }
                          className="w-full px-3 py-2 rounded-md bg-canvas border border-hairline text-ink"
                        >
                          <option value="promo_tokens">Promo Tokens (count)</option>
                          <option value="purchased_tokens">Purchased Tokens (count)</option>
                          <option value="wallet_monetary">Wallet Balance (minor units)</option>
                        </select>
                      </div>
                      <div>
                        <label className="block text-secondary mb-1">Delta (+/-)</label>
                        <input
                          type="number"
                          value={adjDelta}
                          onChange={(e) => setAdjDelta(e.target.value)}
                          className="w-full px-3 py-2 rounded-md bg-canvas border border-hairline font-mono text-ink"
                        />
                      </div>
                      <div>
                        <label className="block text-secondary mb-1">Wallet Status (optional)</label>
                        <select
                          value={adjStatus}
                          onChange={(e) => setAdjStatus(e.target.value as '' | WalletStatus)}
                          className="w-full px-3 py-2 rounded-md bg-canvas border border-hairline text-ink"
                        >
                          <option value="">No status change</option>
                          <option value="active">Active</option>
                          <option value="restricted">Restricted</option>
                          <option value="frozen">Frozen</option>
                        </select>
                      </div>
                    </div>
                    <div className="flex flex-col sm:flex-row gap-2">
                      <input
                        type="text"
                        required
                        value={adjReason}
                        onChange={(e) => setAdjReason(e.target.value)}
                        placeholder="Mandatory audit reason for adjustment..."
                        className="flex-1 px-3 py-2 rounded-md bg-canvas border border-hairline text-ink"
                      />
                      <button
                        type="submit"
                        disabled={busyId === 'wallet-adj'}
                        className="px-4 py-2 rounded-md bg-cta text-cta-fg font-semibold cursor-pointer disabled:opacity-50"
                      >
                        Apply Adjustment
                      </button>
                    </div>
                  </form>

                  {/* Reader Wallets Table */}
                  <section className="rounded-xl bg-card border border-hairline overflow-x-auto">
                    <div className="px-4 py-3 border-b border-hairline text-xs font-semibold text-ink">
                      Active Reader Wallets ({walletFinance.wallets.length})
                    </div>
                    {walletFinance.wallets.length === 0 ? (
                      <div className="p-6 text-center text-xs text-secondary">
                        No reader wallets initialized yet.
                      </div>
                    ) : (
                      <table className="w-full text-left text-xs">
                        <thead className="bg-elevated border-b border-hairline text-muted">
                          <tr>
                            <th className="py-2.5 px-4">Reader</th>
                            <th className="py-2.5 px-3">Market</th>
                            <th className="py-2.5 px-3 text-right">Cash Balance</th>
                            <th className="py-2.5 px-3 text-right">Purchased / Promo Tokens</th>
                            <th className="py-2.5 px-4 text-right">Status</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-hairline">
                          {walletFinance.wallets.map((w) => (
                            <tr key={w.id}>
                              <td className="py-2.5 px-4">
                                <div className="font-medium text-ink">@{w.userHandle}</div>
                                <div className="text-[11px] text-muted">{w.userEmail}</div>
                              </td>
                              <td className="py-2.5 px-3 font-mono text-secondary">
                                {w.countryCode} · {w.currency}
                              </td>
                              <td className="py-2.5 px-3 text-right font-mono font-semibold text-ink tabular-nums">
                                {formatMoneyMinor(w.walletBalanceMinor, w.currency, w.minorUnits)}
                              </td>
                              <td className="py-2.5 px-3 text-right font-mono tabular-nums">
                                {w.purchasedTokensBalance} / {w.promoTokensBalance}
                              </td>
                              <td className="py-2.5 px-4 text-right font-mono uppercase text-[11px]">
                                {w.status}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    )}
                  </section>
                </div>
              )}

              {/* TAB: TOKEN PACKAGES & PROMO CAMPAIGNS */}
              {tab === 'packages' && walletFinance && (
                <div className="space-y-6">
                  <form
                    onSubmit={handleCreateTokenPackage}
                    className="p-5 rounded-xl bg-card border border-hairline space-y-4 text-xs"
                  >
                    <div className="flex items-center gap-2">
                      <Coins className="w-4 h-4 text-deep-teal dark:text-fresh-mint" />
                      <h2 className="font-serif text-lg font-semibold text-ink">
                        Create Country Token Package
                      </h2>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-3 lg:grid-cols-6 gap-3">
                      <div>
                        <label className="block text-secondary mb-1">Market</label>
                        <select
                          value={pkgCountry}
                          onChange={(e) => setPkgCountry(e.target.value)}
                          className="w-full px-3 py-2 rounded-md bg-canvas border border-hairline text-ink"
                        >
                          {data.markets
                            .filter((m) => m.providerAvailability !== 'requires_additional_provider')
                            .map((m) => (
                              <option key={m.countryCode} value={m.countryCode}>
                                {m.countryCode} ({m.currency})
                              </option>
                            ))}
                        </select>
                      </div>
                      <div className="sm:col-span-2">
                        <label className="block text-secondary mb-1">Package Name</label>
                        <input
                          type="text"
                          required
                          value={pkgName}
                          onChange={(e) => setPkgName(e.target.value)}
                          placeholder="e.g. Reader Bundle"
                          className="w-full px-3 py-2 rounded-md bg-canvas border border-hairline text-ink"
                        />
                      </div>
                      <div>
                        <label className="block text-secondary mb-1">Tokens</label>
                        <input
                          type="number"
                          min={1}
                          required
                          value={pkgTokens}
                          onChange={(e) => setPkgTokens(e.target.value)}
                          className="w-full px-3 py-2 rounded-md bg-canvas border border-hairline font-mono text-ink"
                        />
                      </div>
                      <div>
                        <label className="block text-secondary mb-1">Bonus</label>
                        <input
                          type="number"
                          min={0}
                          value={pkgBonus}
                          onChange={(e) => setPkgBonus(e.target.value)}
                          className="w-full px-3 py-2 rounded-md bg-canvas border border-hairline font-mono text-ink"
                        />
                      </div>
                      <div>
                        <label className="block text-secondary mb-1">Price (major)</label>
                        <input
                          type="number"
                          min={1}
                          required
                          value={pkgPriceMajor}
                          onChange={(e) => setPkgPriceMajor(e.target.value)}
                          className="w-full px-3 py-2 rounded-md bg-canvas border border-hairline font-mono text-ink"
                        />
                      </div>
                    </div>
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <input
                        type="text"
                        value={pkgDesc}
                        onChange={(e) => setPkgDesc(e.target.value)}
                        placeholder="Short description shown in Reader Wallet..."
                        className="flex-1 min-w-[200px] px-3 py-2 rounded-md bg-canvas border border-hairline text-ink"
                      />
                      <label className="inline-flex items-center gap-2 text-ink cursor-pointer">
                        <input
                          type="checkbox"
                          checked={pkgPromo}
                          onChange={(e) => setPkgPromo(e.target.checked)}
                          className="accent-deep-teal"
                        />
                        <span>Promotional badge</span>
                      </label>
                      <button
                        type="submit"
                        disabled={busyId === 'new-pkg'}
                        className="inline-flex items-center gap-1.5 px-4 py-2 rounded-md bg-cta text-cta-fg font-semibold cursor-pointer"
                      >
                        <Plus className="w-3.5 h-3.5" />
                        <span>Add Package</span>
                      </button>
                    </div>
                  </form>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                    {walletFinance.packages.map((pkg) => (
                      <div
                        key={pkg.id}
                        className="p-4 rounded-xl bg-card border border-hairline flex items-center justify-between gap-3 text-xs"
                      >
                        <div>
                          <div className="font-mono text-[11px] text-muted">
                            {pkg.countryCode} · {pkg.currency}{' '}
                            {pkg.isPromotional ? '· PROMO' : ''}
                          </div>
                          <div className="font-semibold text-sm text-ink">{pkg.name}</div>
                          <div className="text-secondary">
                            {pkg.tokenQuantity} tokens
                            {pkg.bonusTokens > 0 ? ` + ${pkg.bonusTokens} bonus` : ''} ·{' '}
                            <strong className="font-mono text-ink">
                              {formatMoneyMinor(pkg.priceMinor, pkg.currency, pkg.minorUnits)}
                            </strong>
                          </div>
                        </div>
                        <div className="flex items-center gap-2 shrink-0">
                          <button
                            type="button"
                            disabled={busyId === pkg.id}
                            onClick={() => handleToggleTokenPackage(pkg)}
                            className={`px-2.5 py-1 rounded border text-[11px] font-semibold cursor-pointer ${
                              pkg.enabled
                                ? 'bg-highlight border-border-strong text-ink'
                                : 'bg-elevated border-hairline text-muted'
                            }`}
                          >
                            {pkg.enabled ? 'Enabled' : 'Disabled'}
                          </button>
                          <button
                            type="button"
                            disabled={busyId === pkg.id}
                            onClick={() => handleDeleteTokenPackage(pkg.id)}
                            className="p-1.5 rounded border border-hairline text-muted hover:text-ink cursor-pointer"
                            aria-label={`Delete ${pkg.name}`}
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>

                  {/* Promo Token Campaigns */}
                  <form
                    onSubmit={handleCreatePromoCampaign}
                    className="p-5 rounded-xl bg-card border border-hairline space-y-3 text-xs"
                  >
                    <h2 className="font-serif text-lg font-semibold text-ink">
                      Promotional Token Campaigns ({walletFinance.promoCampaigns.length})
                    </h2>
                    <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
                      <input
                        type="text"
                        required
                        value={promoCode}
                        onChange={(e) => setPromoCode(e.target.value)}
                        placeholder="Code (e.g. WELCOME10)"
                        className="px-3 py-2 rounded-md bg-canvas border border-hairline font-mono uppercase text-ink"
                      />
                      <input
                        type="text"
                        required
                        value={promoName}
                        onChange={(e) => setPromoName(e.target.value)}
                        placeholder="Campaign name"
                        className="px-3 py-2 rounded-md bg-canvas border border-hairline text-ink"
                      />
                      <input
                        type="number"
                        min={1}
                        required
                        value={promoTokens}
                        onChange={(e) => setPromoTokens(e.target.value)}
                        placeholder="Bonus tokens"
                        className="px-3 py-2 rounded-md bg-canvas border border-hairline font-mono text-ink"
                      />
                      <div className="flex gap-2">
                        <input
                          type="number"
                          min={1}
                          value={promoMaxRedemptions}
                          onChange={(e) => setPromoMaxRedemptions(e.target.value)}
                          placeholder="Max uses"
                          className="w-24 px-3 py-2 rounded-md bg-canvas border border-hairline font-mono text-ink"
                        />
                        <button
                          type="submit"
                          disabled={busyId === 'new-promo'}
                          className="flex-1 px-3 py-2 rounded-md bg-cta text-cta-fg font-semibold cursor-pointer"
                        >
                          Save Promo
                        </button>
                      </div>
                    </div>
                    {walletFinance.promoCampaigns.length > 0 && (
                      <div className="divide-y divide-hairline pt-2">
                        {walletFinance.promoCampaigns.map((pc) => (
                          <div
                            key={pc.id}
                            className="py-2 flex items-center justify-between gap-3"
                          >
                            <div>
                              <span className="font-mono font-semibold text-ink">{pc.code}</span>{' '}
                              <span className="text-secondary">— {pc.name}</span>
                            </div>
                            <div className="font-mono text-muted">
                              +{pc.bonusTokens} tokens · {pc.redemptionsCount}
                              {pc.maxRedemptions ? `/${pc.maxRedemptions}` : ''} used
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </form>
                </div>
              )}

              {/* TAB 2: TRANSACTIONS */}
              {tab === 'transactions' && (
                <div className="space-y-4">
                  <div className="flex flex-wrap items-center gap-2">
                    <div className="relative flex-1 min-w-[200px]">
                      <Search className="w-3.5 h-3.5 text-muted absolute left-3 top-1/2 -translate-y-1/2" />
                      <input
                        type="text"
                        value={txRefQuery}
                        onChange={(e) => setTxRefQuery(e.target.value)}
                        placeholder="Search by tx_ref..."
                        className="w-full pl-8 pr-3 py-2 rounded-md bg-card border border-hairline text-xs text-ink"
                      />
                    </div>
                    <select
                      value={statusFilter}
                      onChange={(e) => setStatusFilter(e.target.value)}
                      className="px-3 py-2 rounded-md bg-card border border-hairline text-xs text-ink"
                    >
                      <option value="all">All statuses</option>
                      <option value="pending">Pending</option>
                      <option value="successful">Successful</option>
                      <option value="failed">Failed</option>
                      <option value="cancelled">Cancelled</option>
                      <option value="abandoned">Abandoned</option>
                      <option value="refunded">Refunded</option>
                      <option value="disputed">Disputed</option>
                    </select>
                    <select
                      value={countryFilter}
                      onChange={(e) => setCountryFilter(e.target.value)}
                      className="px-3 py-2 rounded-md bg-card border border-hairline text-xs text-ink"
                    >
                      <option value="all">All countries</option>
                      {data.markets.map((m) => (
                        <option key={m.countryCode} value={m.countryCode}>
                          {m.countryName} ({m.currency})
                        </option>
                      ))}
                    </select>
                    <select
                      value={dateRange}
                      onChange={(e) => setDateRange(e.target.value as 'all' | '7d' | '30d' | '90d')}
                      className="px-3 py-2 rounded-md bg-card border border-hairline text-xs text-ink"
                    >
                      <option value="all">All time</option>
                      <option value="7d">7 days</option>
                      <option value="30d">30 days</option>
                      <option value="90d">90 days</option>
                    </select>
                    <button
                      type="button"
                      disabled={data.transactions.length === 0}
                      onClick={() => {
                        downloadCsv(
                          `future-garden-transactions-${countryFilter}-${dateRange}.csv`,
                          [
                            'Created At',
                            'Tx Ref',
                            'Provider',
                            'Environment',
                            'Status',
                            'Country',
                            'Currency',
                            'Gross',
                            'Platform Commission',
                            'Processing Fee',
                            'Tax',
                            'Writer Net',
                            'Buyer Email',
                            'Writer Handle',
                            'Publication',
                          ],
                          data.transactions.map((tx) => [
                            tx.createdAt,
                            tx.txRef,
                            tx.providerCode,
                            tx.isTest ? 'test' : 'live',
                            tx.status,
                            tx.countryCode,
                            tx.currency,
                            formatMoneyMinor(tx.grossAmountMinor, tx.currency, tx.minorUnits),
                            formatMoneyMinor(tx.platformCommissionMinor, tx.currency, tx.minorUnits),
                            formatMoneyMinor(tx.processingFeeMinor, tx.currency, tx.minorUnits),
                            formatMoneyMinor(tx.taxAmountMinor, tx.currency, tx.minorUnits),
                            formatMoneyMinor(tx.writerNetMinor, tx.currency, tx.minorUnits),
                            tx.buyerEmail,
                            tx.writerHandle ?? '',
                            tx.publicationTitle,
                          ]),
                        );
                        showToast('Transactions exported to CSV');
                      }}
                      className="px-3 py-2 rounded-md border border-hairline bg-card text-xs font-medium text-ink hover:bg-subtle disabled:opacity-50 inline-flex items-center gap-1.5 cursor-pointer shrink-0"
                    >
                      <Download className="w-3.5 h-3.5" />
                      <span>Export CSV</span>
                    </button>
                  </div>

                  {refundTxTarget && (
                    <form
                      onSubmit={handleInitiateAdminRefund}
                      className="p-5 rounded-xl bg-card border border-border-strong space-y-3"
                    >
                      <div className="flex items-center justify-between">
                        <h3 className="text-sm font-semibold text-ink">
                          Process Refund / Dispute for {refundTxTarget.txRef}
                        </h3>
                        <button
                          type="button"
                          onClick={() => setRefundTxTarget(null)}
                          className="text-xs text-muted hover:text-ink cursor-pointer"
                        >
                          Close
                        </button>
                      </div>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <select
                          value={refundKind}
                          onChange={(e) =>
                            setRefundKind(e.target.value as 'refund' | 'reversal' | 'dispute')
                          }
                          className="px-3 py-2 rounded-md bg-canvas border border-hairline text-xs text-ink"
                        >
                          <option value="refund">Refund</option>
                          <option value="reversal">Reversal</option>
                          <option value="dispute">Dispute / Chargeback</option>
                        </select>
                        <label className="inline-flex items-center gap-2 text-xs text-ink">
                          <input
                            type="checkbox"
                            checked={refundRevokeAccess}
                            onChange={(e) => setRefundRevokeAccess(e.target.checked)}
                            className="accent-deep-teal"
                          />
                          <span>Revoke reader content entitlement</span>
                        </label>
                      </div>
                      <input
                        type="text"
                        required
                        value={refundReason}
                        onChange={(e) => setRefundReason(e.target.value)}
                        placeholder="Reason for refund, reversal, or dispute..."
                        className="w-full px-3 py-2 rounded-md bg-canvas border border-hairline text-xs text-ink"
                      />
                      <div className="flex justify-end gap-2">
                        <button
                          type="submit"
                          disabled={busyId === refundTxTarget.id}
                          className="px-4 py-2 rounded-md bg-cta text-cta-fg text-xs font-semibold cursor-pointer"
                        >
                          Process & adjust writer ledger
                        </button>
                      </div>
                    </form>
                  )}

                  {data.transactions.length === 0 ? (
                    <div className="p-8 rounded-lg bg-card border border-hairline text-center text-xs text-secondary">
                      No transactions match these filters.
                    </div>
                  ) : (
                    <div className="overflow-x-auto rounded-lg border border-hairline bg-card">
                      <table className="w-full text-left text-xs">
                        <thead className="bg-elevated border-b border-hairline text-muted">
                          <tr>
                            <th className="py-3 px-4 font-semibold">Reference & Item</th>
                            <th className="py-3 px-3 font-semibold">Buyer / Writer</th>
                            <th className="py-3 px-3 font-semibold text-right">Gross / Net</th>
                            <th className="py-3 px-3 font-semibold">Status</th>
                            <th className="py-3 px-4 font-semibold text-right">Actions</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-hairline">
                          {data.transactions.map((tx) => (
                            <tr key={tx.id}>
                              <td className="py-3 px-4">
                                <div className="font-medium text-ink">{tx.publicationTitle}</div>
                                <div className="mt-0.5 font-mono text-[11px] text-muted flex items-center gap-1.5">
                                  <span>{tx.txRef}</span>
                                  {tx.isTest && (
                                    <span className="px-1 py-0.2 rounded bg-elevated text-violet-ink text-[10px]">
                                      test
                                    </span>
                                  )}
                                </div>
                                <div className="text-[10px] text-muted">
                                  {tx.createdAt} · {tx.countryCode}
                                </div>
                              </td>
                              <td className="py-3 px-3 text-secondary">
                                <div className="truncate max-w-[160px]">{tx.buyerEmail}</div>
                                <div className="text-[11px] text-muted">
                                  Writer: {tx.writerName ?? '—'}
                                </div>
                              </td>
                              <td className="py-3 px-3 text-right font-mono tabular-nums whitespace-nowrap">
                                <div className="font-semibold text-ink">
                                  {formatMoneyMinor(tx.grossAmountMinor, tx.currency, tx.minorUnits)}
                                </div>
                                <div className="text-[10px] text-muted">
                                  Net {formatMoneyMinor(tx.writerNetMinor, tx.currency, tx.minorUnits)} ·
                                  Comm{' '}
                                  {formatMoneyMinor(
                                    tx.platformCommissionMinor,
                                    tx.currency,
                                    tx.minorUnits,
                                  )}
                                </div>
                              </td>
                              <td className="py-3 px-3 whitespace-nowrap">
                                <span className="px-2 py-0.5 rounded bg-elevated border border-hairline capitalize font-medium text-ink">
                                  {tx.status}
                                </span>
                                {tx.failureReason && (
                                  <div className="mt-1 text-[10px] text-apricot-ink max-w-[160px] truncate">
                                    {tx.failureReason}
                                  </div>
                                )}
                              </td>
                              <td className="py-3 px-4 text-right whitespace-nowrap space-x-1.5">
                                {(tx.status === 'pending' || tx.status === 'failed') && (
                                  <button
                                    type="button"
                                    disabled={busyId === tx.id}
                                    onClick={() =>
                                      handleReverify(
                                        tx,
                                        !data.provider.apiConfigured && tx.isTest
                                          ? 'successful'
                                          : undefined,
                                      )
                                    }
                                    className="px-2.5 py-1 rounded border border-border-strong text-[11px] font-semibold text-ink hover:bg-subtle cursor-pointer"
                                  >
                                    Re-verify
                                  </button>
                                )}
                                {tx.status === 'successful' && (
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setRefundTxTarget(tx);
                                      setRefundKind('refund');
                                      setRefundReason('');
                                      setRefundRevokeAccess(true);
                                    }}
                                    className="px-2.5 py-1 rounded border border-hairline text-[11px] text-secondary hover:text-ink inline-flex items-center gap-1 cursor-pointer"
                                  >
                                    <RotateCcw className="w-3 h-3" />
                                    <span>Refund</span>
                                  </button>
                                )}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              )}

              {/* TAB 3: PAYOUTS */}
              {tab === 'payouts' && (
                <div className="space-y-6">
                  <section className="space-y-3">
                    <div className="flex items-center justify-between gap-3">
                      <h2 className="font-serif text-xl font-semibold text-ink">
                        Writer Payout Requests
                      </h2>
                      {data.payoutRequests.length > 0 && (
                        <button
                          type="button"
                          onClick={() => {
                            downloadCsv(
                              'future-garden-payout-requests.csv',
                              [
                                'Requested At',
                                'Request ID',
                                'Writer',
                                'Handle',
                                'Country',
                                'Currency',
                                'Amount',
                                'Method',
                                'Destination',
                                'Status',
                                'Reviewed At',
                                'Paid At',
                              ],
                              data.payoutRequests.map((req) => [
                                req.createdAt,
                                req.id,
                                req.writerName ?? '',
                                req.writerHandle ?? '',
                                req.countryCode,
                                req.currency,
                                formatMoneyMinor(req.amountMinor, req.currency, req.minorUnits),
                                req.payoutMethod,
                                req.destinationSummary,
                                req.status,
                                req.reviewedAt ?? '',
                                req.paidAt ?? '',
                              ]),
                            );
                            showToast('Payout queue exported to CSV');
                          }}
                          className="px-3 py-1.5 rounded-md border border-hairline bg-card text-xs font-medium text-ink hover:bg-subtle inline-flex items-center gap-1.5 cursor-pointer shrink-0"
                        >
                          <Download className="w-3.5 h-3.5" />
                          <span>Export CSV</span>
                        </button>
                      )}
                    </div>
                    {data.payoutRequests.length === 0 ? (
                      <div className="p-8 rounded-lg bg-card border border-hairline text-center text-xs text-secondary">
                        No payout requests in the queue.
                      </div>
                    ) : (
                      <div className="space-y-3">
                        {data.payoutRequests.map((req) => (
                          <div
                            key={req.id}
                            className="p-5 rounded-xl bg-card border border-hairline flex flex-col md:flex-row md:items-center justify-between gap-4"
                          >
                            <div className="space-y-1 text-xs">
                              <div className="flex flex-wrap items-center gap-2">
                                <span className="font-semibold text-sm text-ink">
                                  {req.writerName} (@{req.writerHandle})
                                </span>
                                <span className="px-2 py-0.5 rounded bg-elevated border border-hairline capitalize font-medium text-secondary">
                                  {req.status.replace('_', ' ')}
                                </span>
                              </div>
                              <div className="text-secondary">
                                {req.destinationSummary} · {req.countryCode} ({req.currency})
                              </div>
                              <div className="text-[11px] text-muted">
                                Requested {req.createdAt}
                                {req.writerNote ? ` · Note: ${req.writerNote}` : ''}
                              </div>
                            </div>

                            <div className="flex flex-wrap items-center gap-2 shrink-0">
                              <span className="font-mono text-base font-semibold text-ink tabular-nums mr-2">
                                {formatMoneyMinor(req.amountMinor, req.currency, req.minorUnits)}
                              </span>
                              {req.status !== 'paid' && req.status !== 'rejected' && (
                                <>
                                  <button
                                    type="button"
                                    disabled={busyId === req.id}
                                    onClick={() => handlePayoutDecision(req.id, 'approved')}
                                    className="px-2.5 py-1.5 rounded border border-hairline text-xs text-ink hover:bg-subtle cursor-pointer"
                                  >
                                    Approve
                                  </button>
                                  <button
                                    type="button"
                                    disabled={busyId === req.id}
                                    onClick={() => handlePayoutDecision(req.id, 'paid')}
                                    className="px-3 py-1.5 rounded bg-cta text-cta-fg text-xs font-semibold cursor-pointer"
                                  >
                                    Mark Paid
                                  </button>
                                  <button
                                    type="button"
                                    disabled={busyId === req.id}
                                    onClick={() => handlePayoutDecision(req.id, 'rejected')}
                                    className="px-2.5 py-1.5 rounded border border-hairline text-xs text-apricot-ink hover:bg-subtle cursor-pointer"
                                  >
                                    Reject
                                  </button>
                                </>
                              )}
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </section>

                  <section className="space-y-3">
                    <h2 className="font-serif text-xl font-semibold text-ink">
                      Writer Earnings Summary
                    </h2>
                    {data.writerEarnings.length === 0 ? (
                      <div className="p-6 rounded-lg bg-card border border-hairline text-xs text-secondary">
                        No writer ledger balances yet.
                      </div>
                    ) : (
                      <div className="overflow-x-auto rounded-lg border border-hairline bg-card">
                        <table className="w-full text-left text-xs">
                          <thead className="bg-elevated border-b border-hairline text-muted">
                            <tr>
                              <th className="py-3 px-4 font-semibold">Writer</th>
                              <th className="py-3 px-3 font-semibold text-right">Sales</th>
                              <th className="py-3 px-3 font-semibold text-right">Gross</th>
                              <th className="py-3 px-3 font-semibold text-right">Net Earned</th>
                              <th className="py-3 px-4 font-semibold text-right">Paid Out</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-hairline">
                            {data.writerEarnings.map((w) => (
                              <tr key={`${w.writerUid}-${w.currency}`}>
                                <td className="py-3 px-4">
                                  <div className="font-medium text-ink">{w.writerName}</div>
                                  <div className="text-[11px] text-muted">
                                    @{w.writerHandle} · {w.currency}
                                  </div>
                                </td>
                                <td className="py-3 px-3 text-right font-mono tabular-nums">
                                  {w.salesCount}
                                </td>
                                <td className="py-3 px-3 text-right font-mono tabular-nums">
                                  {formatMoneyMinor(w.grossMinor, w.currency, w.minorUnits)}
                                </td>
                                <td className="py-3 px-3 text-right font-mono font-semibold tabular-nums">
                                  {formatMoneyMinor(w.netMinor, w.currency, w.minorUnits)}
                                </td>
                                <td className="py-3 px-4 text-right font-mono tabular-nums text-secondary">
                                  {formatMoneyMinor(w.paidOutMinor, w.currency, w.minorUnits)}
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    )}
                  </section>
                </div>
              )}

              {/* TAB 4: REFUNDS & DISPUTES */}
              {tab === 'refunds' && (
                <div className="space-y-6">
                  {walletFinance && walletFinance.walletRefunds.length > 0 && (
                    <section className="space-y-3">
                      <h2 className="font-serif text-xl font-semibold text-ink">
                        Wallet &amp; Token Refund Requests ({walletFinance.walletRefunds.length})
                      </h2>
                      {walletFinance.walletRefunds.map((wr) => (
                        <div
                          key={wr.id}
                          className="p-5 rounded-xl bg-card border border-hairline flex flex-col md:flex-row md:items-center justify-between gap-4 text-xs"
                        >
                          <div className="space-y-1">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="font-semibold text-sm text-ink capitalize">
                                {wr.refundScope.replace('_', ' ')}
                              </span>
                              <span className="px-2 py-0.5 rounded bg-highlight capitalize font-medium text-ink">
                                {wr.status.replace('_', ' ')}
                              </span>
                            </div>
                            <div className="text-secondary">{wr.reason}</div>
                            <div className="text-[11px] text-muted font-mono">
                              Ref: {wr.reference}
                              {wr.userHandle ? ` · @${wr.userHandle}` : ''} · {wr.createdAt}
                            </div>
                          </div>
                          <div className="flex flex-wrap items-center gap-2 shrink-0">
                            <span className="font-mono text-sm font-semibold text-ink mr-2">
                              {Math.abs(wr.purchasedTokensDelta) + Math.abs(wr.promoTokensDelta) > 0 &&
                              wr.amountMinor === 0
                                ? `${Math.abs(wr.purchasedTokensDelta) + Math.abs(wr.promoTokensDelta)} tokens`
                                : formatMoneyMinor(wr.amountMinor, wr.currency, wr.minorUnits)}
                            </span>
                            {wr.status !== 'processed' && wr.status !== 'rejected' && (
                              <>
                                <button
                                  type="button"
                                  disabled={busyId === wr.id}
                                  onClick={() =>
                                    handleWalletRefundDecision(wr.id, 'processed', true)
                                  }
                                  className="px-3 py-1.5 rounded bg-cta text-cta-fg text-xs font-semibold cursor-pointer"
                                >
                                  Process &amp; Reverse
                                </button>
                                <button
                                  type="button"
                                  disabled={busyId === wr.id}
                                  onClick={() =>
                                    handleWalletRefundDecision(wr.id, 'rejected', false)
                                  }
                                  className="px-2.5 py-1.5 rounded border border-hairline text-xs text-secondary hover:text-ink cursor-pointer"
                                >
                                  Reject
                                </button>
                              </>
                            )}
                          </div>
                        </div>
                      ))}
                    </section>
                  )}

                  <section className="space-y-3">
                    <h2 className="font-serif text-xl font-semibold text-ink">
                      Direct Checkout Refunds &amp; Disputes ({data.refunds.length})
                    </h2>
                    {data.refunds.length === 0 ? (
                      <div className="p-8 rounded-lg bg-card border border-hairline text-center text-xs text-secondary">
                        No direct checkout refund requests or disputes recorded.
                      </div>
                    ) : (
                      data.refunds.map((ref) => (
                        <div
                          key={ref.id}
                          className="p-5 rounded-xl bg-card border border-hairline flex flex-col md:flex-row md:items-center justify-between gap-4"
                        >
                          <div className="space-y-1 text-xs">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="font-semibold text-sm text-ink">
                                {ref.publicationTitle || 'Transaction'}
                              </span>
                              <span className="px-2 py-0.5 rounded bg-elevated border border-hairline capitalize">
                                {ref.kind}
                              </span>
                              <span className="px-2 py-0.5 rounded bg-highlight capitalize font-medium text-ink">
                                {ref.status.replace('_', ' ')}
                              </span>
                            </div>
                            <div className="text-secondary">{ref.reason}</div>
                            <div className="text-[11px] text-muted font-mono">
                              {ref.txRef ?? ref.transactionId} · {ref.buyerEmail ?? ''} ·{' '}
                              {ref.createdAt}
                            </div>
                          </div>
                          <div className="flex flex-wrap items-center gap-2 shrink-0">
                            <span className="font-mono text-sm font-semibold text-ink mr-2">
                              {formatMoneyMinor(ref.amountMinor, ref.currency, ref.minorUnits)}
                            </span>
                            {ref.status !== 'processed' && ref.status !== 'rejected' && (
                              <>
                                <button
                                  type="button"
                                  disabled={busyId === ref.id}
                                  onClick={() => handleRefundDecision(ref.id, 'processed', true)}
                                  className="px-3 py-1.5 rounded bg-cta text-cta-fg text-xs font-semibold cursor-pointer"
                                >
                                  Process &amp; Revoke Access
                                </button>
                                <button
                                  type="button"
                                  disabled={busyId === ref.id}
                                  onClick={() => handleRefundDecision(ref.id, 'rejected', false)}
                                  className="px-2.5 py-1.5 rounded border border-hairline text-xs text-secondary hover:text-ink cursor-pointer"
                                >
                                  Reject
                                </button>
                              </>
                            )}
                          </div>
                        </div>
                      ))
                    )}
                  </section>
                </div>
              )}

              {/* TAB 5: MARKETS & COMMISSION */}
              {tab === 'markets' && (
                <div className="space-y-8">
                  <section className="p-6 rounded-xl bg-card border border-hairline space-y-4">
                    <div className="flex items-center gap-2">
                      <Sliders className="w-4 h-4 text-deep-teal dark:text-fresh-mint" />
                      <h2 className="font-serif text-xl font-semibold text-ink">
                        Platform Commission, Revenue Share &amp; Settlement Rules
                      </h2>
                    </div>

                    <form onSubmit={handleSaveCommission} className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                      <div>
                        <label className="block text-xs font-medium text-secondary mb-1">
                          Platform commission (%)
                        </label>
                        <input
                          type="number"
                          min={0}
                          max={50}
                          step={0.5}
                          value={commPercentInput}
                          onChange={(e) => {
                            setCommPercentInput(e.target.value);
                            const v = Number(e.target.value);
                            if (Number.isFinite(v) && v >= 0 && v <= 50) {
                              setWriterShareInput(String(100 - v));
                            }
                          }}
                          className="w-full px-3 py-2 rounded-md bg-canvas border border-hairline text-xs font-mono text-ink"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-medium text-secondary mb-1">
                          Writer revenue share (%)
                        </label>
                        <input
                          type="number"
                          min={50}
                          max={100}
                          step={0.5}
                          value={writerShareInput}
                          onChange={(e) => setWriterShareInput(e.target.value)}
                          className="w-full px-3 py-2 rounded-md bg-canvas border border-hairline text-xs font-mono text-ink"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-medium text-secondary mb-1">
                          Default tax withholding (%)
                        </label>
                        <input
                          type="number"
                          min={0}
                          max={30}
                          step={0.5}
                          value={taxPercentInput}
                          onChange={(e) => setTaxPercentInput(e.target.value)}
                          className="w-full px-3 py-2 rounded-md bg-canvas border border-hairline text-xs font-mono text-ink"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-medium text-secondary mb-1">
                          Settlement clearing hold (days)
                        </label>
                        <input
                          type="number"
                          min={0}
                          max={30}
                          value={holdDaysInput}
                          onChange={(e) => setHoldDaysInput(e.target.value)}
                          className="w-full px-3 py-2 rounded-md bg-canvas border border-hairline text-xs font-mono text-ink"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-medium text-secondary mb-1">
                          Processing fee allocation
                        </label>
                        <select
                          value={feeAllocationInput}
                          onChange={(e) =>
                            setFeeAllocationInput(
                              e.target.value as CommissionSettingItem['processingFeeAllocation'],
                            )
                          }
                          className="w-full px-3 py-2 rounded-md bg-canvas border border-hairline text-xs text-ink"
                        >
                          <option value="platform">Platform absorbs processor fees</option>
                          <option value="writer">Deducted from writer share</option>
                          <option value="shared">Shared between platform &amp; writer</option>
                        </select>
                      </div>
                      <div>
                        <label className="block text-xs font-medium text-secondary mb-1">
                          Promo token earnings policy
                        </label>
                        <select
                          value={promoPolicyInput}
                          onChange={(e) =>
                            setPromoPolicyInput(
                              e.target.value as CommissionSettingItem['promoTokenEarningsPolicy'],
                            )
                          }
                          className="w-full px-3 py-2 rounded-md bg-canvas border border-hairline text-xs text-ink"
                        >
                          <option value="no_cash_attribution">
                            Non-cash promo (no writer cash payout)
                          </option>
                          <option value="subsidized_at_unit_rate">
                            Platform-subsidized at unit token rate
                          </option>
                        </select>
                      </div>
                      <div className="sm:col-span-2">
                        <input
                          type="text"
                          value={commNotes}
                          onChange={(e) => setCommNotes(e.target.value)}
                          placeholder="Audit reason for commission adjustment..."
                          className="w-full px-3 py-2 rounded-md bg-canvas border border-hairline text-xs text-ink"
                        />
                      </div>
                      <div>
                        <button
                          type="submit"
                          disabled={busyId === 'commission'}
                          className="w-full py-2 rounded-md bg-cta text-cta-fg text-xs font-semibold cursor-pointer"
                        >
                          Save commission policy
                        </button>
                      </div>
                    </form>
                  </section>

                  <section className="space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <Globe className="w-4 h-4 text-deep-teal dark:text-fresh-mint" />
                        <h2 className="font-serif text-xl font-semibold text-ink">
                          African Markets & Provider Availability Matrix
                        </h2>
                      </div>
                      <span className="text-[11px] text-muted">
                        Multi-provider routing per country · Never claims unsupported coverage
                      </span>
                    </div>
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                      {data.markets.map((m) => {
                        const isBlocked =
                          m.providerAvailability === 'requires_additional_provider' ||
                          m.providerCode === 'unassigned';
                        const statusLabel =
                          m.providerAvailability === 'supported'
                            ? 'Paystack Supported'
                            : m.providerAvailability === 'limited'
                              ? 'Limited · Separate Country Account'
                              : 'Requires Additional Provider';
                        const badgeClass =
                          m.providerAvailability === 'supported'
                            ? 'bg-highlight text-ink border-border-strong'
                            : m.providerAvailability === 'limited'
                              ? 'bg-elevated text-violet-ink border-violet-ink/30'
                              : 'bg-elevated text-apricot-ink border-apricot/60';
                        return (
                          <div
                            key={m.countryCode}
                            className="p-5 rounded-xl bg-card border border-hairline space-y-3 text-xs"
                          >
                            <div className="flex flex-wrap items-start justify-between gap-2">
                              <div>
                                <span className="font-serif text-lg font-semibold text-ink">
                                  {m.countryName}
                                </span>
                                <span className="ml-2 font-mono text-secondary">
                                  {m.countryCode} · {m.currency}
                                </span>
                              </div>
                              <span className={`px-2 py-0.5 rounded border text-[10px] font-semibold ${badgeClass}`}>
                                {statusLabel}
                              </span>
                            </div>

                            <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-secondary">
                              <span>
                                Assigned provider:{' '}
                                <strong className="text-ink capitalize">
                                  {m.providerCode === 'unassigned' ? 'None (unassigned)' : m.providerCode}
                                </strong>
                              </span>
                              <span className="font-mono text-muted">
                                Est. fee {(m.estimatedProcessingFeeBps / 100).toFixed(2)}%
                              </span>
                            </div>

                            {m.availabilityReason && (
                              <p className="text-[11px] text-secondary leading-relaxed p-2.5 rounded-md bg-elevated/70 border border-hairline">
                                {m.availabilityReason}
                              </p>
                            )}

                            <div className="text-secondary">
                              Payment channels:{' '}
                              {m.paymentMethods.length > 0 ? m.paymentMethods.join(', ') : 'None enabled'}
                            </div>
                            <div className="text-muted font-mono text-[11px]">
                              Tx: {formatMoneyMinor(m.minTransactionMinor, m.currency, m.minorUnits)} –{' '}
                              {formatMoneyMinor(m.maxTransactionMinor, m.currency, m.minorUnits)} · Min
                              payout: {formatMoneyMinor(m.minPayoutMinor, m.currency, m.minorUnits)}
                            </div>

                            {m.providerMatrix && m.providerMatrix.length > 0 && (
                              <div className="pt-2 border-t border-hairline space-y-1">
                                <div className="text-[10px] font-semibold uppercase tracking-wide text-muted">
                                  Provider Capability Check
                                </div>
                                {m.providerMatrix.map((pm) => (
                                  <div
                                    key={pm.id}
                                    className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-secondary"
                                  >
                                    <span className="font-medium text-ink">{pm.providerDisplayName}</span>
                                    <span className="font-mono text-[10px]">
                                      Pay: {pm.acceptsPayments ? 'Yes' : 'No'} · Settle:{' '}
                                      {pm.supportsSettlement ? 'Local' : 'Separate/No'} · Refunds:{' '}
                                      {pm.supportsRefunds ? 'API' : 'No'}
                                    </span>
                                  </div>
                                ))}
                              </div>
                            )}

                            <div className="pt-2 border-t border-hairline flex flex-wrap items-center gap-2">
                              <button
                                type="button"
                                disabled={busyId === m.countryCode || isBlocked}
                                onClick={() => handleToggleMarket(m, 'enabled')}
                                className={`px-3 py-1.5 rounded-md text-xs font-semibold cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed ${
                                  m.enabled
                                    ? 'bg-highlight text-ink border border-border-strong'
                                    : 'bg-elevated text-muted border border-hairline'
                                }`}
                              >
                                Checkout: {isBlocked ? 'Locked (No Provider)' : m.enabled ? 'Enabled' : 'Paused'}
                              </button>
                              <button
                                type="button"
                                disabled={busyId === m.countryCode || isBlocked}
                                onClick={() => handleToggleMarket(m, 'payoutsEnabled')}
                                className={`px-3 py-1.5 rounded-md text-xs font-semibold cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed ${
                                  m.payoutsEnabled
                                    ? 'bg-highlight text-ink border border-border-strong'
                                    : 'bg-elevated text-muted border border-hairline'
                                }`}
                              >
                                Payouts: {m.payoutsEnabled ? 'Enabled' : 'Paused'}
                              </button>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </section>
                </div>
              )}

              {/* TAB 6: PROVIDER, WEBHOOKS & AUDIT */}
              {tab === 'audit' && (
                <div className="space-y-8">
                  <section className="p-6 rounded-xl bg-card border border-hairline space-y-4">
                    <h2 className="font-serif text-xl font-semibold text-ink">
                      Paystack Account & Environment Readiness
                    </h2>
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
                      <div className="p-3.5 rounded-lg bg-elevated border border-hairline">
                        <div className="text-muted">Paystack Secret Key</div>
                        <div className="mt-1 font-semibold text-ink">
                          {data.provider.apiConfigured
                            ? 'Configured in server env'
                            : 'Not set (Test Simulator active)'}
                        </div>
                      </div>
                      <div className="p-3.5 rounded-lg bg-elevated border border-hairline">
                        <div className="text-muted">Webhook Signature (HMAC-SHA512)</div>
                        <div className="mt-1 font-semibold text-ink">
                          {data.provider.webhookSignatureReady
                            ? 'Ready (x-paystack-signature via PAYSTACK_SECRET_KEY)'
                            : 'Waiting for PAYSTACK_SECRET_KEY'}
                        </div>
                      </div>
                      <div className="p-3.5 rounded-lg bg-elevated border border-hairline">
                        <div className="text-muted">Server Live Gate</div>
                        <div className="mt-1 font-semibold text-ink">
                          {data.provider.liveEnvGateEnabled
                            ? 'ALLOW_LIVE_PAYMENTS=true'
                            : 'Locked (ALLOW_LIVE_PAYMENTS=false)'}
                        </div>
                      </div>
                    </div>

                    <div className="p-3.5 rounded-lg bg-elevated/60 border border-hairline text-xs text-secondary leading-relaxed">
                      <strong className="text-ink">Account Transition & Compliance Guardrails:</strong>{' '}
                      Starter Business / temporary personal Paystack accounts carry lifetime
                      collection caps (₦8M NG / GHS 30k / KES 600k), settle only to a personal bank
                      account, and restrict automated Transfers and marketplace splits. Writer
                      earnings remain recorded in the internal ledger for manual admin payout review
                      until a verified Registered Business Paystack account is active.
                    </div>

                    <div className="flex flex-wrap items-center gap-3 pt-2">
                      <select
                        aria-label="Account transition stage"
                        value={data.provider.accountType}
                        onChange={(e) => handleUpdateProvider({ accountType: e.target.value })}
                        className="px-3 py-2 rounded-md bg-canvas border border-hairline text-xs text-ink"
                      >
                        <option value="personal_temporary">Temporary Personal / Starter Business Account</option>
                        <option value="business">Registered Business Paystack Account</option>
                        <option value="marketplace">Marketplace / Split-Enabled Account</option>
                      </select>

                      <button
                        type="button"
                        disabled={busyId === 'provider'}
                        onClick={() =>
                          handleUpdateProvider({
                            liveEligibilityVerified: !data.provider.liveEligibilityVerified,
                          })
                        }
                        className={`px-3 py-2 rounded-md border text-xs font-semibold cursor-pointer ${
                          data.provider.liveEligibilityVerified
                            ? 'bg-highlight border-border-strong text-ink'
                            : 'bg-elevated border-hairline text-secondary'
                        }`}
                      >
                        Eligibility verified:{' '}
                        {data.provider.liveEligibilityVerified ? 'Yes' : 'Not yet'}
                      </button>

                      <button
                        type="button"
                        disabled={busyId === 'provider'}
                        onClick={() =>
                          handleUpdateProvider({
                            environment: data.provider.environment === 'live' ? 'test' : 'live',
                          })
                        }
                        className="px-3.5 py-2 rounded-md bg-cta text-cta-fg text-xs font-semibold cursor-pointer"
                      >
                        {data.provider.environment === 'live'
                          ? 'Switch back to Test Mode'
                          : 'Enable Live Mode (requires env gate)'}
                      </button>
                    </div>
                  </section>

                  <section className="space-y-3">
                    <div className="flex items-center gap-2">
                      <Webhook className="w-4 h-4 text-deep-teal dark:text-fresh-mint" />
                      <h2 className="font-serif text-xl font-semibold text-ink">
                        Recent Webhook Deliveries
                      </h2>
                    </div>
                    {data.webhooks.length === 0 ? (
                      <div className="p-6 rounded-lg bg-card border border-hairline text-xs text-secondary">
                        No Paystack webhook events received yet. Endpoint:{' '}
                        <code className="font-mono">/api/payments/webhooks/paystack</code>
                      </div>
                    ) : (
                      <div className="overflow-x-auto rounded-lg border border-hairline bg-card">
                        <table className="w-full text-left text-xs">
                          <thead className="bg-elevated border-b border-hairline text-muted">
                            <tr>
                              <th className="py-2.5 px-4 font-semibold">Event ID</th>
                              <th className="py-2.5 px-3 font-semibold">Type / txRef</th>
                              <th className="py-2.5 px-3 font-semibold">Signature</th>
                              <th className="py-2.5 px-4 font-semibold">Result</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-hairline">
                            {data.webhooks.map((wh) => (
                              <tr key={wh.id}>
                                <td className="py-2.5 px-4 font-mono text-[11px]">
                                  {wh.providerEventId}
                                </td>
                                <td className="py-2.5 px-3">
                                  <div className="font-medium text-ink">{wh.eventType}</div>
                                  <div className="font-mono text-[10px] text-muted">
                                    {wh.txRef ?? '—'}
                                  </div>
                                </td>
                                <td className="py-2.5 px-3">
                                  {wh.signatureValid ? (
                                    <span className="inline-flex items-center gap-1 text-deep-teal dark:text-fresh-mint font-medium">
                                      <CheckCircle2 className="w-3.5 h-3.5" />
                                      Valid
                                    </span>
                                  ) : (
                                    <span className="inline-flex items-center gap-1 text-apricot-ink font-medium">
                                      <AlertTriangle className="w-3.5 h-3.5" />
                                      Rejected
                                    </span>
                                  )}
                                </td>
                                <td className="py-2.5 px-4 text-secondary">
                                  {wh.processingResult ?? '—'}
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    )}
                  </section>

                  <section className="space-y-3">
                    <h2 className="font-serif text-xl font-semibold text-ink">
                      Financial Audit Trail
                    </h2>
                    <div className="overflow-x-auto rounded-lg border border-hairline bg-card">
                      <table className="w-full text-left text-xs">
                        <thead className="bg-elevated border-b border-hairline text-muted">
                          <tr>
                            <th className="py-2.5 px-4 font-semibold">Action</th>
                            <th className="py-2.5 px-3 font-semibold">Actor</th>
                            <th className="py-2.5 px-3 font-semibold">Entity</th>
                            <th className="py-2.5 px-4 font-semibold">Date</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-hairline">
                          {data.auditLogs.slice(0, 40).map((log) => (
                            <tr key={log.id}>
                              <td className="py-2.5 px-4 font-mono text-[11px] font-medium text-ink">
                                {log.action}
                              </td>
                              <td className="py-2.5 px-3 capitalize text-secondary">
                                {log.actorRole}
                              </td>
                              <td className="py-2.5 px-3 font-mono text-[11px] text-muted">
                                {log.entityType}:{log.entityId.slice(0, 18)}
                              </td>
                              <td className="py-2.5 px-4 text-muted">{log.createdAt}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </section>
                </div>
              )}
            </>
          )
        )}
      </div>
    </AdminGuard>
  );
}
