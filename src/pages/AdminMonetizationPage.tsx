import { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Globe,
  RefreshCw,
  RotateCcw,
  Search,
  ShieldAlert,
  ShieldCheck,
  Sliders,
  Webhook,
} from 'lucide-react';
import { AppShell } from '../components/AppShell';
import { usePlatform } from '../context/PlatformContext';
import { apiRequest } from '../lib/api';
import {
  AdminTransactionItem,
  CommissionSettingItem,
  CountryPaymentConfigItem,
  FinancialAuditLogItem,
  formatMoneyMinor,
  PaymentProviderConfigItem,
  PayoutRequestItem,
  RefundReversalItem,
  WebhookEventItem,
} from '../types/domain';

type AdminTab = 'overview' | 'transactions' | 'payouts' | 'refunds' | 'markets' | 'audit';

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
  const { currentUser, authLoading, navigate, showToast } = usePlatform();

  const [tab, setTab] = useState<AdminTab>('overview');
  const [data, setData] = useState<AdminDashboardResponse | null>(null);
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
  const [taxPercentInput, setTaxPercentInput] = useState('0');
  const [holdDaysInput, setHoldDaysInput] = useState('7');
  const [commNotes, setCommNotes] = useState('');

  // Quick Refund drawer state
  const [refundTxTarget, setRefundTxTarget] = useState<AdminTransactionItem | null>(null);
  const [refundKind, setRefundKind] = useState<'refund' | 'reversal' | 'dispute'>('refund');
  const [refundReason, setRefundReason] = useState('');
  const [refundRevokeAccess, setRefundRevokeAccess] = useState(true);

  const loadDashboard = useCallback(async () => {
    if (!currentUser || currentUser.role !== 'admin') {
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
      const res = await apiRequest<AdminDashboardResponse>(
        `/api/admin/monetization/dashboard?${qs.toString()}`,
        { requireToken: true },
      );
      setData(res);
      setCommPercentInput(String(res.activeCommission.platformCommissionBps / 100));
      setTaxPercentInput(String(res.activeCommission.taxRateBps / 100));
      setHoldDaysInput(String(res.activeCommission.settlementHoldDays));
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
          taxRateBps: Math.round(Number(taxPercentInput) * 100),
          settlementHoldDays: Math.round(Number(holdDaysInput)),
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

  if (!authLoading && (!currentUser || currentUser.role !== 'admin')) {
    return (
      <AppShell>
        <div className="max-w-md mx-auto py-16 text-center space-y-4">
          <div className="w-12 h-12 rounded-full bg-elevated border border-hairline mx-auto flex items-center justify-center text-apricot-ink">
            <ShieldAlert className="w-6 h-6" />
          </div>
          <h1 className="font-serif text-2xl font-semibold text-ink">
            Administrator Access Required
          </h1>
          <p className="text-sm text-secondary leading-relaxed">
            Monetization oversight, commission configuration, payout approvals, and payment provider
            controls are restricted to authorized platform administrators.
          </p>
          <button
            type="button"
            onClick={() => navigate('discover')}
            className="px-5 py-2.5 rounded-md bg-cta text-cta-fg text-xs font-semibold cursor-pointer"
          >
            Return to Discover
          </button>
        </div>
      </AppShell>
    );
  }

  return (
    <AppShell>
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
              <span>Monetization & Payment Infrastructure</span>
            </div>
            <h1 className="mt-1 font-serif text-3xl font-semibold tracking-tight text-ink">
              Payment Operations & Ledger
            </h1>
            <p className="mt-1 text-sm text-secondary">
              Per-currency financial reporting, Flutterwave verification, payouts, refunds, and
              African market controls.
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
              { id: 'transactions', label: `Transactions (${data?.transactions.length ?? 0})` },
              {
                id: 'payouts',
                label: `Payouts (${(data?.payoutRequests ?? []).filter((p) => ['requested', 'under_review', 'approved'].includes(p.status)).length})`,
              },
              {
                id: 'refunds',
                label: `Refunds & Disputes (${data?.refunds.length ?? 0})`,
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
                        verified live Flutterwave secret key, and business/merchant eligibility are
                        all confirmed.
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
                                        !data.provider.flutterwaveApiConfigured && tx.isTest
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
                    <h2 className="font-serif text-xl font-semibold text-ink">
                      Writer Payout Requests
                    </h2>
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
                <section className="space-y-3">
                  {data.refunds.length === 0 ? (
                    <div className="p-8 rounded-lg bg-card border border-hairline text-center text-xs text-secondary">
                      No refund requests or disputes recorded.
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
                                Process & Revoke Access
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
              )}

              {/* TAB 5: MARKETS & COMMISSION */}
              {tab === 'markets' && (
                <div className="space-y-8">
                  <section className="p-6 rounded-xl bg-card border border-hairline space-y-4">
                    <div className="flex items-center gap-2">
                      <Sliders className="w-4 h-4 text-deep-teal dark:text-fresh-mint" />
                      <h2 className="font-serif text-xl font-semibold text-ink">
                        Platform Commission & Settlement Hold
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
                          onChange={(e) => setCommPercentInput(e.target.value)}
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
                    <div className="flex items-center gap-2">
                      <Globe className="w-4 h-4 text-deep-teal dark:text-fresh-mint" />
                      <h2 className="font-serif text-xl font-semibold text-ink">
                        Supported African Markets
                      </h2>
                    </div>
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                      {data.markets.map((m) => (
                        <div
                          key={m.countryCode}
                          className="p-5 rounded-xl bg-card border border-hairline space-y-3 text-xs"
                        >
                          <div className="flex items-center justify-between">
                            <div>
                              <span className="font-serif text-lg font-semibold text-ink">
                                {m.countryName}
                              </span>
                              <span className="ml-2 font-mono text-secondary">
                                {m.countryCode} · {m.currency}
                              </span>
                            </div>
                            <span className="font-mono text-[11px] text-muted">
                              Est. fee {(m.estimatedProcessingFeeBps / 100).toFixed(1)}%
                            </span>
                          </div>
                          <div className="text-secondary">
                            Methods: {m.paymentMethods.join(', ')}
                          </div>
                          <div className="text-muted font-mono text-[11px]">
                            Tx: {formatMoneyMinor(m.minTransactionMinor, m.currency, m.minorUnits)} –{' '}
                            {formatMoneyMinor(m.maxTransactionMinor, m.currency, m.minorUnits)} · Min
                            payout: {formatMoneyMinor(m.minPayoutMinor, m.currency, m.minorUnits)}
                          </div>
                          <div className="pt-2 border-t border-hairline flex items-center gap-2">
                            <button
                              type="button"
                              disabled={busyId === m.countryCode}
                              onClick={() => handleToggleMarket(m, 'enabled')}
                              className={`px-3 py-1.5 rounded-md text-xs font-semibold cursor-pointer ${
                                m.enabled
                                  ? 'bg-highlight text-ink border border-border-strong'
                                  : 'bg-elevated text-muted border border-hairline'
                              }`}
                            >
                              Checkout: {m.enabled ? 'Enabled' : 'Paused'}
                            </button>
                            <button
                              type="button"
                              disabled={busyId === m.countryCode}
                              onClick={() => handleToggleMarket(m, 'payoutsEnabled')}
                              className={`px-3 py-1.5 rounded-md text-xs font-semibold cursor-pointer ${
                                m.payoutsEnabled
                                  ? 'bg-highlight text-ink border border-border-strong'
                                  : 'bg-elevated text-muted border border-hairline'
                              }`}
                            >
                              Payouts: {m.payoutsEnabled ? 'Enabled' : 'Paused'}
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  </section>
                </div>
              )}

              {/* TAB 6: PROVIDER, WEBHOOKS & AUDIT */}
              {tab === 'audit' && (
                <div className="space-y-8">
                  <section className="p-6 rounded-xl bg-card border border-hairline space-y-4">
                    <h2 className="font-serif text-xl font-semibold text-ink">
                      Flutterwave Account & Environment Readiness
                    </h2>
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
                      <div className="p-3.5 rounded-lg bg-elevated border border-hairline">
                        <div className="text-muted">API Secret Key</div>
                        <div className="mt-1 font-semibold text-ink">
                          {data.provider.flutterwaveApiConfigured
                            ? 'Configured in server env'
                            : 'Not set (Test Simulator active)'}
                        </div>
                      </div>
                      <div className="p-3.5 rounded-lg bg-elevated border border-hairline">
                        <div className="text-muted">Webhook Signature Hash</div>
                        <div className="mt-1 font-semibold text-ink">
                          {data.provider.webhookSecretConfigured
                            ? 'Configured (verif-hash active)'
                            : 'Not set in server env'}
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

                    <div className="flex flex-wrap items-center gap-3 pt-2">
                      <select
                        aria-label="Account transition stage"
                        value={data.provider.accountType}
                        onChange={(e) => handleUpdateProvider({ accountType: e.target.value })}
                        className="px-3 py-2 rounded-md bg-canvas border border-hairline text-xs text-ink"
                      >
                        <option value="personal_temporary">Temporary Personal Account</option>
                        <option value="business">Registered Business Account</option>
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
                        No Flutterwave webhook events received yet. Endpoint:{' '}
                        <code className="font-mono">/api/payments/webhooks/flutterwave</code>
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
    </AppShell>
  );
}
