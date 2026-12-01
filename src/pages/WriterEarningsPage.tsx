import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ArrowUpRight,
  Building2,
  CheckCircle2,
  Coins,
  CreditCard,
  Download,
  Info,
  Landmark,
  ShieldCheck,
  Wallet,
} from 'lucide-react';
import { AppShell } from '../components/AppShell';
import { usePlatform } from '../context/PlatformContext';
import { apiRequest } from '../lib/api';
import { downloadCsv } from '../lib/csv';
import {
  formatMoneyMinor,
  WriterEarningsDashboardData,
} from '../types/domain';

type EarningsTab = 'overview' | 'ledger' | 'payouts';

export function WriterEarningsPage() {
  const { currentUser, authLoading, navigate, showToast } = usePlatform();

  const [tab, setTab] = useState<EarningsTab>('overview');
  const [dateRange, setDateRange] = useState<'all' | '30d' | '90d'>('all');
  const [publicationFilter, setPublicationFilter] = useState<string>('');
  const [data, setData] = useState<WriterEarningsDashboardData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Payout Profile form state
  const [editingProfile, setEditingProfile] = useState(false);
  const [profileCountry, setProfileCountry] = useState('NG');
  const [profileMethod, setProfileMethod] = useState<'bank_transfer' | 'mobile_money'>('bank_transfer');
  const [accountHolderName, setAccountHolderName] = useState('');
  const [bankOrProviderName, setBankOrProviderName] = useState('');
  const [bankCode, setBankCode] = useState('');
  const [mobileNetwork, setMobileNetwork] = useState('');
  const [accountNumber, setAccountNumber] = useState('');
  const [savingProfile, setSavingProfile] = useState(false);

  // Payout Request form state
  const [payoutAmountMajor, setPayoutAmountMajor] = useState('');
  const [payoutNote, setPayoutNote] = useState('');
  const [submittingPayout, setSubmittingPayout] = useState(false);

  const loadEarnings = useCallback(async () => {
    if (!currentUser) {
      setData(null);
      setLoading(false);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const qs = new URLSearchParams({ dateRange });
      if (publicationFilter) qs.set('publicationId', publicationFilter);
      const res = await apiRequest<WriterEarningsDashboardData>(
        `/api/writer/earnings?${qs.toString()}`,
        { requireToken: true },
      );
      setData(res);
      if (res.payoutProfile) {
        setProfileCountry(res.payoutProfile.countryCode);
        setProfileMethod(res.payoutProfile.payoutMethod);
        setAccountHolderName(res.payoutProfile.accountHolderName);
        setBankOrProviderName(res.payoutProfile.bankOrProviderName);
        setBankCode(res.payoutProfile.bankCode ?? '');
        setMobileNetwork(res.payoutProfile.mobileNetwork ?? '');
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load earnings dashboard.');
    } finally {
      setLoading(false);
    }
  }, [currentUser, dateRange, publicationFilter]);

  useEffect(() => {
    if (!authLoading) {
      loadEarnings();
    }
  }, [authLoading, loadEarnings]);

  const selectedPayoutMarket = useMemo(() => {
    return data?.markets.find((m) => m.countryCode === profileCountry) ?? data?.markets[0] ?? null;
  }, [data?.markets, profileCountry]);

  useEffect(() => {
    if (
      selectedPayoutMarket &&
      !selectedPayoutMarket.payoutMethods.includes(profileMethod)
    ) {
      const fallback = selectedPayoutMarket.payoutMethods[0];
      if (fallback === 'mobile_money' || fallback === 'bank_transfer') {
        setProfileMethod(fallback);
      }
    }
  }, [profileMethod, selectedPayoutMarket]);

  const handleSavePayoutProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingProfile(true);
    try {
      await apiRequest('/api/writer/payout-profile', {
        method: 'PUT',
        body: {
          countryCode: profileCountry,
          payoutMethod: profileMethod,
          accountHolderName,
          bankOrProviderName,
          bankCode: bankCode || undefined,
          mobileNetwork: mobileNetwork || undefined,
          accountNumber,
        },
        requireToken: true,
      });
      setAccountNumber('');
      setEditingProfile(false);
      showToast('Payout destination saved securely');
      await loadEarnings();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not save payout profile.');
    } finally {
      setSavingProfile(false);
    }
  };

  const handleRequestPayout = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!data?.payoutProfile) {
      showToast('Configure your payout profile first.');
      return;
    }
    const market = data.markets.find((m) => m.countryCode === data.payoutProfile!.countryCode);
    const minorUnits = market?.minorUnits ?? 2;
    const major = Number(payoutAmountMajor);
    if (!Number.isFinite(major) || major <= 0) {
      showToast('Enter a valid withdrawal amount.');
      return;
    }
    const amountMinor = Math.round(major * Math.pow(10, minorUnits));
    setSubmittingPayout(true);
    try {
      await apiRequest('/api/writer/payout-requests', {
        method: 'POST',
        body: {
          currency: data.payoutProfile.currency,
          amountMinor,
          writerNote: payoutNote.trim() || undefined,
        },
        requireToken: true,
      });
      setPayoutAmountMajor('');
      setPayoutNote('');
      showToast('Payout request submitted for admin review');
      await loadEarnings();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not submit payout request.');
    } finally {
      setSubmittingPayout(false);
    }
  };

  if (!authLoading && !currentUser) {
    return (
      <AppShell>
        <section className="py-16 max-w-md mx-auto text-center space-y-4">
          <div className="w-11 h-11 rounded-full bg-elevated border border-hairline mx-auto flex items-center justify-center text-ink">
            <Wallet className="w-5 h-5" />
          </div>
          <h1 className="font-serif text-2xl font-semibold text-ink">Writer Earnings & Payouts</h1>
          <p className="text-sm text-secondary leading-relaxed">
            Sign in to track verified sales, commission breakdowns, and local African payouts.
          </p>
          <button
            type="button"
            onClick={() => navigate('auth')}
            className="px-5 py-2.5 rounded-md bg-cta text-cta-fg text-sm font-semibold cursor-pointer"
          >
            Sign in
          </button>
        </section>
      </AppShell>
    );
  }

  const paidCatalogCount = (data?.publicationsCatalog ?? []).filter(
    (p) => p.accessTier === 'paid',
  ).length;

  const matchingCurrencyBalance = data?.payoutProfile
    ? data.byCurrency.find((c) => c.currency === data.payoutProfile!.currency)
    : undefined;
  const matchingMarket = data?.payoutProfile
    ? data.markets.find((m) => m.countryCode === data.payoutProfile!.countryCode)
    : undefined;

  return (
    <AppShell>
      <div className="space-y-8">
        {/* Header */}
        <header className="pb-6 border-b border-hairline flex flex-col sm:flex-row sm:items-end justify-between gap-4">
          <div>
            <div className="flex flex-wrap items-center gap-2 text-xs text-muted">
              <span>Writer Studio</span>
              <span aria-hidden="true">·</span>
              <span>Revenue & Settlements</span>
              {data?.provider.environment === 'test' && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="font-mono text-violet-ink font-medium">Test Mode</span>
                </>
              )}
            </div>
            <h1 className="mt-1 font-serif text-3xl sm:text-[34px] font-semibold tracking-tight text-ink">
              Earnings & Payouts
            </h1>
            <p className="mt-1.5 text-sm text-secondary">
              Transparent per-currency revenue tracking across Nigeria (NGN), Ghana (GHS), Kenya
              (KES), and Rwanda (RWF).
            </p>
          </div>

          <button
            type="button"
            onClick={() => navigate('write', 'new')}
            className="px-4 py-2 rounded-md bg-cta text-cta-fg text-xs font-semibold inline-flex items-center gap-1.5 hover:opacity-90 transition-opacity self-start sm:self-auto cursor-pointer whitespace-nowrap shrink-0"
          >
            <span>Publish paid work</span>
            <ArrowUpRight className="w-3.5 h-3.5" />
          </button>
        </header>

        {/* Tabs + Filters */}
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
          <div role="tablist" className="inline-flex items-center gap-1.5 flex-wrap">
            {(
              [
                { id: 'overview', label: 'Revenue Overview' },
                { id: 'ledger', label: `Ledger (${data?.ledger.length ?? 0})` },
                {
                  id: 'payouts',
                  label: `Payouts & Bank (${data?.payoutRequests.length ?? 0})`,
                },
              ] as { id: EarningsTab; label: string }[]
            ).map((item) => (
              <button
                key={item.id}
                role="tab"
                type="button"
                aria-selected={tab === item.id}
                onClick={() => setTab(item.id)}
                className={`px-3.5 py-2 rounded-md text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
                  tab === item.id
                    ? 'bg-cta text-cta-fg'
                    : 'text-secondary hover:text-ink hover:bg-subtle/70'
                }`}
              >
                {item.label}
              </button>
            ))}
          </div>

          {tab !== 'payouts' && (
            <div className="flex flex-wrap items-center gap-2">
              <select
                aria-label="Filter by date range"
                value={dateRange}
                onChange={(e) => setDateRange(e.target.value as 'all' | '30d' | '90d')}
                className="px-3 py-1.5 rounded-md bg-card border border-hairline text-xs text-ink"
              >
                <option value="all">All time</option>
                <option value="30d">Last 30 days</option>
                <option value="90d">Last 90 days</option>
              </select>
              <select
                aria-label="Filter by publication"
                value={publicationFilter}
                onChange={(e) => setPublicationFilter(e.target.value)}
                className="px-3 py-1.5 rounded-md bg-card border border-hairline text-xs text-ink max-w-[220px]"
              >
                <option value="">All publications</option>
                {(data?.publicationsCatalog ?? []).map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.title}
                  </option>
                ))}
              </select>
            </div>
          )}
        </div>

        {error && (
          <div className="p-4 rounded-lg bg-elevated border border-hairline text-xs text-secondary">
            {error}
          </div>
        )}

        {loading && !data ? (
          <div className="space-y-4" aria-busy="true">
            <div className="h-32 rounded-lg bg-elevated animate-pulse" />
            <div className="h-48 rounded-lg bg-elevated animate-pulse" />
          </div>
        ) : (
          data && (
            <>
              {/* Commission & Settlement Policy Notice */}
              <div className="p-4 rounded-lg bg-elevated/70 border border-hairline space-y-2 text-xs">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <div className="flex items-start gap-2.5 text-secondary">
                    <Info className="w-4 h-4 text-deep-teal dark:text-fresh-mint shrink-0 mt-0.5" />
                    <span>
                      Active revenue share:{' '}
                      <strong className="text-ink">
                        {(data.activeCommission.writerRevenueShareBps / 100).toFixed(1)}% writer share
                      </strong>{' '}
                      ·{' '}
                      <strong className="text-ink">
                        {(data.activeCommission.platformCommissionBps / 100).toFixed(1)}% platform
                        commission
                      </strong>{' '}
                      · Processing fee allocation:{' '}
                      <strong className="text-ink capitalize">
                        {data.activeCommission.processingFeeAllocation}
                      </strong>{' '}
                      ·{' '}
                      <strong className="text-ink">
                        {data.activeCommission.settlementHoldDays}-day clearing hold
                      </strong>
                      .
                    </span>
                  </div>
                  <span className="font-mono text-[11px] text-muted shrink-0">
                    {paidCatalogCount} paid {paidCatalogCount === 1 ? 'edition' : 'editions'} live
                  </span>
                </div>
                <p className="text-[11px] text-muted leading-relaxed pl-6">
                  Writers earn monetary currency (not Book Tokens) when readers unlock paid works
                  with eligible tokens. <strong>Pending</strong> earnings are within the clearing
                  window, <strong>Available</strong> earnings are eligible for withdrawal requests,
                  and <strong>Withdrawn</strong> reflects completed settlements. Ledger balances are
                  internal platform records and do not represent money already held in your personal
                  bank account.
                </p>
              </div>

              {/* TAB 1: REVENUE OVERVIEW */}
              {tab === 'overview' && (
                <div className="space-y-8">
                  {data.byCurrency.length === 0 ? (
                    <section className="p-8 rounded-xl bg-card border border-hairline text-center space-y-3">
                      <Coins className="w-7 h-7 mx-auto text-muted" />
                      <h2 className="font-serif text-xl font-semibold text-ink">
                        No verified sales recorded yet
                      </h2>
                      <p className="text-sm text-secondary max-w-md mx-auto leading-relaxed">
                        Set a price in NGN, GHS, KES, or RWF on any essay, poetry collection,
                        chapter, or book in your Publishing Workspace. Verified purchases appear
                        here immediately with exact commission and fee transparency.
                      </p>
                      <button
                        type="button"
                        onClick={() => navigate('write', 'new')}
                        className="px-4 py-2 rounded-md bg-cta text-cta-fg text-xs font-semibold cursor-pointer"
                      >
                        Open Publishing Workspace
                      </button>
                    </section>
                  ) : (
                    <div className="space-y-6">
                      {data.byCurrency.map((curr) => (
                        <section
                          key={curr.currency}
                          className="p-6 rounded-xl bg-card border border-hairline space-y-5"
                        >
                          <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-hairline">
                            <div className="flex items-center gap-2">
                              <span className="px-2.5 py-0.5 rounded bg-highlight text-ink font-mono text-xs font-semibold">
                                {curr.currency}
                              </span>
                              <span className="text-xs text-secondary tabular-nums">
                                {curr.salesCount} verified {curr.salesCount === 1 ? 'sale' : 'sales'}
                              </span>
                            </div>
                            <button
                              type="button"
                              onClick={() => setTab('payouts')}
                              className="text-xs font-semibold text-ink hover:text-secondary underline underline-offset-4 cursor-pointer"
                            >
                              Manage payouts
                            </button>
                          </div>

                          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
                            <div className="p-4 rounded-lg bg-elevated/60 border border-hairline">
                              <div className="text-[11px] font-medium text-muted">Gross sales</div>
                              <div className="mt-1 font-mono text-xl font-semibold text-ink tabular-nums">
                                {formatMoneyMinor(curr.grossRevenueMinor, curr.currency, curr.minorUnits)}
                              </div>
                            </div>
                            <div className="p-4 rounded-lg bg-elevated/60 border border-hairline">
                              <div className="text-[11px] font-medium text-muted">
                                Commission & fees
                              </div>
                              <div className="mt-1 font-mono text-xl font-semibold text-secondary tabular-nums">
                                −
                                {formatMoneyMinor(
                                  curr.platformCommissionMinor + curr.processingFeesMinor + curr.taxDeductedMinor,
                                  curr.currency,
                                  curr.minorUnits,
                                )}
                              </div>
                              <div className="mt-0.5 text-[10px] text-muted tabular-nums">
                                Comm{' '}
                                {formatMoneyMinor(curr.platformCommissionMinor, curr.currency, curr.minorUnits)}{' '}
                                · Fee{' '}
                                {formatMoneyMinor(curr.processingFeesMinor, curr.currency, curr.minorUnits)}
                              </div>
                            </div>
                            <div className="p-4 rounded-lg bg-highlight/50 border border-border-strong">
                              <div className="text-[11px] font-medium text-secondary">
                                Net writer earnings
                              </div>
                              <div className="mt-1 font-mono text-xl font-semibold text-ink tabular-nums">
                                {formatMoneyMinor(curr.netEarningsMinor, curr.currency, curr.minorUnits)}
                              </div>
                              {curr.refundedMinor > 0 && (
                                <div className="mt-0.5 text-[10px] text-apricot-ink tabular-nums">
                                  Incl. −
                                  {formatMoneyMinor(curr.refundedMinor, curr.currency, curr.minorUnits)}{' '}
                                  refunded
                                </div>
                              )}
                            </div>
                            <div className="p-4 rounded-lg bg-elevated/60 border border-hairline">
                              <div className="text-[11px] font-medium text-muted">
                                Available / Pending
                              </div>
                              <div className="mt-1 font-mono text-xl font-semibold text-deep-teal dark:text-fresh-mint tabular-nums">
                                {formatMoneyMinor(curr.availableEarningsMinor, curr.currency, curr.minorUnits)}
                              </div>
                              <div className="mt-0.5 text-[10px] text-muted tabular-nums">
                                Pending:{' '}
                                {formatMoneyMinor(curr.pendingEarningsMinor, curr.currency, curr.minorUnits)}{' '}
                                · Paid:{' '}
                                {formatMoneyMinor(curr.completedPayoutsMinor, curr.currency, curr.minorUnits)}
                              </div>
                            </div>
                          </div>
                        </section>
                      ))}
                    </div>
                  )}

                  {/* Per-publication earnings breakdown */}
                  {data.byPublication.length > 0 && (
                    <section className="space-y-3">
                      <h2 className="font-serif text-xl font-semibold text-ink">
                        Earnings by Publication
                      </h2>
                      <div className="overflow-x-auto rounded-lg border border-hairline bg-card">
                        <table className="w-full text-left text-xs">
                          <thead className="bg-elevated border-b border-hairline text-muted">
                            <tr>
                              <th className="py-3 px-4 font-semibold">Publication / Chapter</th>
                              <th className="py-3 px-3 font-semibold text-right">Unlocks</th>
                              <th className="py-3 px-3 font-semibold text-right">Tokens Spent</th>
                              <th className="py-3 px-3 font-semibold text-right">Gross</th>
                              <th className="py-3 px-3 font-semibold text-right">Commission</th>
                              <th className="py-3 px-3 font-semibold text-right">Fees</th>
                              <th className="py-3 px-4 font-semibold text-right">Writer Net</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-hairline">
                            {data.byPublication.map((row) => (
                              <tr key={`${row.publicationId ?? row.title}-${row.currency}`}>
                                <td className="py-3 px-4">
                                  <div className="font-serif text-sm font-semibold text-ink">
                                    {row.title}
                                  </div>
                                  <div className="text-[11px] text-muted capitalize">
                                    {row.format} · {row.currency}
                                  </div>
                                </td>
                                <td className="py-3 px-3 text-right font-mono tabular-nums text-ink">
                                  {row.salesCount}
                                </td>
                                <td className="py-3 px-3 text-right font-mono tabular-nums text-secondary">
                                  {row.tokensSpent > 0 ? `${row.tokensSpent}T` : '—'}
                                </td>
                                <td className="py-3 px-3 text-right font-mono tabular-nums text-secondary">
                                  {formatMoneyMinor(row.grossRevenueMinor, row.currency, row.minorUnits)}
                                </td>
                                <td className="py-3 px-3 text-right font-mono tabular-nums text-muted">
                                  −{formatMoneyMinor(row.platformCommissionMinor, row.currency, row.minorUnits)}
                                </td>
                                <td className="py-3 px-3 text-right font-mono tabular-nums text-muted">
                                  −{formatMoneyMinor(row.processingFeesMinor, row.currency, row.minorUnits)}
                                </td>
                                <td className="py-3 px-4 text-right font-mono font-semibold tabular-nums text-ink">
                                  {formatMoneyMinor(row.netEarningsMinor, row.currency, row.minorUnits)}
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    </section>
                  )}
                </div>
              )}

              {/* TAB 2: DETAILED FINANCIAL LEDGER */}
              {tab === 'ledger' && (
                <section className="space-y-4">
                  {data.ledger.length > 0 && (
                    <div className="flex items-center justify-between gap-3">
                      <p className="text-xs text-muted">
                        Showing {data.ledger.length} ledger{' '}
                        {data.ledger.length === 1 ? 'entry' : 'entries'} across your currencies.
                      </p>
                      <button
                        type="button"
                        onClick={() => {
                          downloadCsv(
                            `future-garden-writer-ledger-${dateRange}.csv`,
                            [
                              'Date',
                              'Entry Type',
                              'Publication',
                              'Tx Ref',
                              'Currency',
                              'Gross',
                              'Platform Commission',
                              'Processing Fee',
                              'Tax',
                              'Net Impact',
                              'Availability',
                              'Environment',
                            ],
                            data.ledger.map((item) => [
                              item.createdAt,
                              item.entryType,
                              item.publicationTitle,
                              item.txRef ?? '',
                              item.currency,
                              formatMoneyMinor(item.grossAmountMinor, item.currency, item.minorUnits),
                              formatMoneyMinor(item.platformCommissionMinor, item.currency, item.minorUnits),
                              formatMoneyMinor(item.processingFeeMinor, item.currency, item.minorUnits),
                              formatMoneyMinor(item.taxAmountMinor, item.currency, item.minorUnits),
                              formatMoneyMinor(item.netAmountMinor, item.currency, item.minorUnits),
                              item.availabilityStatus,
                              item.isTest ? 'test' : 'live',
                            ]),
                          );
                          showToast('Earnings ledger exported to CSV');
                        }}
                        className="px-3 py-1.5 rounded-md border border-hairline bg-card text-xs font-medium text-ink hover:bg-subtle inline-flex items-center gap-1.5 cursor-pointer shrink-0"
                      >
                        <Download className="w-3.5 h-3.5" />
                        <span>Export CSV</span>
                      </button>
                    </div>
                  )}
                  {data.ledger.length === 0 ? (
                    <div className="p-10 rounded-lg bg-card border border-hairline text-center text-sm text-secondary">
                      No financial ledger entries match the current filters.
                    </div>
                  ) : (
                    <div className="overflow-x-auto rounded-lg border border-hairline bg-card">
                      <table className="w-full text-left text-xs">
                        <thead className="bg-elevated border-b border-hairline text-muted">
                          <tr>
                            <th className="py-3 px-4 font-semibold">Date & Reference</th>
                            <th className="py-3 px-3 font-semibold">Type</th>
                            <th className="py-3 px-3 font-semibold text-right">Gross</th>
                            <th className="py-3 px-3 font-semibold text-right">Deductions</th>
                            <th className="py-3 px-3 font-semibold text-right">Net Impact</th>
                            <th className="py-3 px-4 font-semibold">Availability</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-hairline">
                          {data.ledger.map((item) => (
                            <tr key={item.id}>
                              <td className="py-3 px-4">
                                <div className="font-medium text-ink">{item.description}</div>
                                <div className="mt-0.5 text-[11px] text-muted flex flex-wrap items-center gap-1.5">
                                  <span>{item.createdAt}</span>
                                  {item.txRef && (
                                    <>
                                      <span>·</span>
                                      <span className="font-mono">{item.txRef}</span>
                                    </>
                                  )}
                                  {(item.tokensSpent ?? 0) > 0 && (
                                    <>
                                      <span>·</span>
                                      <span className="font-mono text-secondary">
                                        {item.tokensSpent}T ({item.purchasedTokensSpent ?? 0} purch
                                        {(item.promoTokensSpent ?? 0) > 0
                                          ? `, ${item.promoTokensSpent} promo`
                                          : ''}
                                        )
                                      </span>
                                    </>
                                  )}
                                  {item.isTest && (
                                    <span className="px-1.5 py-0.5 rounded bg-elevated font-mono text-[10px] text-violet-ink">
                                      test
                                    </span>
                                  )}
                                </div>
                              </td>
                              <td className="py-3 px-3 capitalize text-secondary whitespace-nowrap">
                                {item.entryType.replace(/_/g, ' ')}
                              </td>
                              <td className="py-3 px-3 text-right font-mono tabular-nums text-secondary whitespace-nowrap">
                                {formatMoneyMinor(item.grossAmountMinor, item.currency, item.minorUnits)}
                              </td>
                              <td className="py-3 px-3 text-right font-mono tabular-nums text-muted whitespace-nowrap">
                                {formatMoneyMinor(
                                  item.platformCommissionMinor + item.processingFeeMinor + item.taxAmountMinor,
                                  item.currency,
                                  item.minorUnits,
                                )}
                              </td>
                              <td
                                className={`py-3 px-3 text-right font-mono font-semibold tabular-nums whitespace-nowrap ${
                                  item.netAmountMinor >= 0 ? 'text-ink' : 'text-apricot-ink'
                                }`}
                              >
                                {item.netAmountMinor >= 0 ? '+' : ''}
                                {formatMoneyMinor(item.netAmountMinor, item.currency, item.minorUnits)}
                              </td>
                              <td className="py-3 px-4 whitespace-nowrap">
                                <span className="capitalize font-medium text-secondary">
                                  {item.availabilityStatus.replace('_', ' ')}
                                </span>
                                {item.availabilityStatus === 'pending' && item.availableAt && (
                                  <div className="text-[10px] text-muted">
                                    Clears {item.availableAt}
                                  </div>
                                )}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </section>
              )}

              {/* TAB 3: PAYOUT PROFILE & WITHDRAWAL REQUESTS */}
              {tab === 'payouts' && (
                <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
                  {/* Left: Payout Destination Profile */}
                  <section className="lg:col-span-6 p-6 rounded-xl bg-card border border-hairline space-y-5">
                    <div className="flex items-start justify-between gap-3">
                      <div>
                        <h2 className="font-serif text-xl font-semibold text-ink">
                          Payout Destination
                        </h2>
                        <p className="mt-1 text-xs text-secondary">
                          Account numbers are encrypted at rest and verified before settlement.
                        </p>
                      </div>
                      {data.payoutProfile && !editingProfile && (
                        <button
                          type="button"
                          onClick={() => setEditingProfile(true)}
                          className="px-3 py-1.5 rounded-md border border-hairline text-xs font-medium text-ink hover:bg-subtle cursor-pointer"
                        >
                          Update
                        </button>
                      )}
                    </div>

                    {data.payoutProfile && !editingProfile ? (
                      <div className="p-4 rounded-lg bg-elevated border border-hairline space-y-2.5 text-xs">
                        <div className="flex items-center justify-between">
                          <span className="inline-flex items-center gap-1.5 font-semibold text-ink">
                            <Landmark className="w-4 h-4 text-deep-teal dark:text-fresh-mint" />
                            <span>{data.payoutProfile.bankOrProviderName}</span>
                          </span>
                          <span className="px-2 py-0.5 rounded bg-canvas border border-hairline capitalize text-[11px] text-secondary">
                            {data.payoutProfile.verificationStatus.replace('_', ' ')}
                          </span>
                        </div>
                        <div className="text-secondary">
                          Holder: <strong className="text-ink">{data.payoutProfile.accountHolderName}</strong>
                        </div>
                        <div className="flex flex-wrap items-center gap-3 text-muted font-mono">
                          <span>•••• {data.payoutProfile.accountNumberLast4}</span>
                          <span>·</span>
                          <span>
                            {data.payoutProfile.countryCode} ({data.payoutProfile.currency})
                          </span>
                          <span>·</span>
                          <span className="capitalize">
                            {data.payoutProfile.payoutMethod.replace('_', ' ')}
                          </span>
                        </div>
                        <div className="pt-2 border-t border-hairline flex items-center gap-1.5 text-[11px] text-muted">
                          <ShieldCheck className="w-3.5 h-3.5" />
                          <span>Updated {data.payoutProfile.updatedAt}</span>
                        </div>
                      </div>
                    ) : (
                      <form onSubmit={handleSavePayoutProfile} className="space-y-3.5">
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                          <div>
                            <label className="block text-xs font-medium text-secondary mb-1">
                              Payout country & currency
                            </label>
                            <select
                              value={profileCountry}
                              onChange={(e) => setProfileCountry(e.target.value)}
                              className="w-full px-3 py-2 rounded-md bg-canvas border border-hairline text-xs text-ink"
                            >
                              {data.markets.map((m) => (
                                <option
                                  key={m.countryCode}
                                  value={m.countryCode}
                                  disabled={!m.payoutsEnabled}
                                >
                                  {m.countryName} ({m.currency})
                                  {!m.payoutsEnabled ? ' — Payouts pending provider' : ''}
                                </option>
                              ))}
                            </select>
                          </div>

                          <div>
                            <label className="block text-xs font-medium text-secondary mb-1">
                              Settlement method
                            </label>
                            <select
                              value={profileMethod}
                              onChange={(e) =>
                                setProfileMethod(e.target.value as 'bank_transfer' | 'mobile_money')
                              }
                              className="w-full px-3 py-2 rounded-md bg-canvas border border-hairline text-xs text-ink"
                            >
                              {(selectedPayoutMarket?.payoutMethods ?? ['bank_transfer']).map((pm) => (
                                <option key={pm} value={pm}>
                                  {pm === 'mobile_money' ? 'Mobile Money' : 'Bank Transfer'}
                                </option>
                              ))}
                            </select>
                          </div>
                        </div>

                        <div>
                          <label className="block text-xs font-medium text-secondary mb-1">
                            Account holder legal name
                          </label>
                          <input
                            type="text"
                            required
                            value={accountHolderName}
                            onChange={(e) => setAccountHolderName(e.target.value)}
                            placeholder="Full name matching bank or mobile money account"
                            className="w-full px-3 py-2 rounded-md bg-canvas border border-hairline text-xs text-ink"
                          />
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                          <div>
                            <label className="block text-xs font-medium text-secondary mb-1">
                              {profileMethod === 'mobile_money'
                                ? 'Mobile money provider'
                                : 'Bank name'}
                            </label>
                            <input
                              type="text"
                              required
                              value={bankOrProviderName}
                              onChange={(e) => setBankOrProviderName(e.target.value)}
                              placeholder={
                                profileMethod === 'mobile_money'
                                  ? 'e.g. M-Pesa, MTN MoMo'
                                  : 'e.g. GTBank, Access Bank, KCB'
                              }
                              className="w-full px-3 py-2 rounded-md bg-canvas border border-hairline text-xs text-ink"
                            />
                          </div>

                          <div>
                            <label className="block text-xs font-medium text-secondary mb-1">
                              {profileMethod === 'mobile_money'
                                ? 'Mobile wallet phone number'
                                : 'Bank account number'}
                            </label>
                            <input
                              type="text"
                              required
                              value={accountNumber}
                              onChange={(e) => setAccountNumber(e.target.value)}
                              placeholder={
                                profileMethod === 'mobile_money' ? 'e.g. 0712345678' : 'e.g. 0123456789'
                              }
                              className="w-full px-3 py-2 rounded-md bg-canvas border border-hairline text-xs font-mono text-ink"
                            />
                          </div>
                        </div>

                        {profileMethod === 'bank_transfer' ? (
                          <div>
                            <label className="block text-xs font-medium text-secondary mb-1">
                              Bank / Sort code (optional)
                            </label>
                            <input
                              type="text"
                              value={bankCode}
                              onChange={(e) => setBankCode(e.target.value)}
                              placeholder="e.g. 058"
                              className="w-full px-3 py-2 rounded-md bg-canvas border border-hairline text-xs font-mono text-ink"
                            />
                          </div>
                        ) : (
                          <div>
                            <label className="block text-xs font-medium text-secondary mb-1">
                              Network (optional)
                            </label>
                            <input
                              type="text"
                              value={mobileNetwork}
                              onChange={(e) => setMobileNetwork(e.target.value)}
                              placeholder="MTN / Safaricom / Airtel"
                              className="w-full px-3 py-2 rounded-md bg-canvas border border-hairline text-xs text-ink"
                            />
                          </div>
                        )}

                        <div className="flex items-center justify-end gap-2 pt-2">
                          {data.payoutProfile && (
                            <button
                              type="button"
                              onClick={() => setEditingProfile(false)}
                              className="px-3 py-2 text-xs text-secondary hover:text-ink cursor-pointer"
                            >
                              Cancel
                            </button>
                          )}
                          <button
                            type="submit"
                            disabled={savingProfile}
                            className="px-4 py-2 rounded-md bg-cta text-cta-fg text-xs font-semibold cursor-pointer disabled:opacity-60"
                          >
                            {savingProfile ? 'Saving...' : 'Save payout profile'}
                          </button>
                        </div>
                      </form>
                    )}
                  </section>

                  {/* Right: Request Withdrawal */}
                  <section className="lg:col-span-6 p-6 rounded-xl bg-card border border-hairline space-y-5">
                    <div>
                      <h2 className="font-serif text-xl font-semibold text-ink">
                        Request Withdrawal
                      </h2>
                      <p className="mt-1 text-xs text-secondary">
                        Payouts are currently settled via manual administrative review while the
                        platform completes its business merchant transition.
                      </p>
                    </div>

                    {data.payoutProfile && matchingMarket ? (
                      <form onSubmit={handleRequestPayout} className="space-y-4">
                        <div className="p-4 rounded-lg bg-elevated border border-hairline flex items-center justify-between gap-3">
                          <div>
                            <div className="text-[11px] text-muted">
                              Eligible available ({data.payoutProfile.currency})
                            </div>
                            <div className="mt-0.5 font-mono text-2xl font-semibold text-ink tabular-nums">
                              {formatMoneyMinor(
                                matchingCurrencyBalance?.availableEarningsMinor ?? 0,
                                data.payoutProfile.currency,
                                matchingMarket.minorUnits,
                              )}
                            </div>
                          </div>
                          <div className="text-right text-[11px] text-muted">
                            <div>Min payout</div>
                            <div className="font-mono font-medium text-secondary">
                              {formatMoneyMinor(
                                matchingMarket.minPayoutMinor,
                                matchingMarket.currency,
                                matchingMarket.minorUnits,
                              )}
                            </div>
                          </div>
                        </div>

                        <div>
                          <label className="block text-xs font-medium text-secondary mb-1">
                            Withdrawal amount ({data.payoutProfile.currency})
                          </label>
                          <input
                            type="number"
                            required
                            step={matchingMarket.minorUnits === 0 ? 100 : 1}
                            value={payoutAmountMajor}
                            onChange={(e) => setPayoutAmountMajor(e.target.value)}
                            placeholder="Enter amount"
                            className="w-full px-3 py-2 rounded-md bg-canvas border border-hairline text-xs font-mono text-ink tabular-nums"
                          />
                        </div>

                        <div>
                          <label className="block text-xs font-medium text-secondary mb-1">
                            Note for finance team (optional)
                          </label>
                          <input
                            type="text"
                            value={payoutNote}
                            onChange={(e) => setPayoutNote(e.target.value)}
                            placeholder="Optional reference or payout note"
                            className="w-full px-3 py-2 rounded-md bg-canvas border border-hairline text-xs text-ink"
                          />
                        </div>

                        <button
                          type="submit"
                          disabled={
                            submittingPayout ||
                            (matchingCurrencyBalance?.availableEarningsMinor ?? 0) <
                              matchingMarket.minPayoutMinor
                          }
                          className="w-full py-2.5 rounded-md bg-cta text-cta-fg text-xs font-semibold hover:opacity-90 cursor-pointer disabled:opacity-50"
                        >
                          {submittingPayout ? 'Submitting request...' : 'Submit payout request'}
                        </button>
                      </form>
                    ) : (
                      <div className="p-4 rounded-lg bg-elevated border border-hairline text-xs text-secondary flex items-start gap-2.5">
                        <Building2 className="w-4 h-4 shrink-0 mt-0.5 text-muted" />
                        <span>
                          Save your local bank or mobile money destination on the left before
                          requesting a withdrawal.
                        </span>
                      </div>
                    )}
                  </section>

                  {/* Full-width Payout History */}
                  <section className="lg:col-span-12 space-y-3">
                    <h2 className="font-serif text-xl font-semibold text-ink">Payout History</h2>
                    {data.payoutRequests.length === 0 ? (
                      <div className="p-8 rounded-lg bg-card border border-hairline text-center text-xs text-secondary">
                        No payout requests submitted yet.
                      </div>
                    ) : (
                      <div className="overflow-x-auto rounded-lg border border-hairline bg-card">
                        <table className="w-full text-left text-xs">
                          <thead className="bg-elevated border-b border-hairline text-muted">
                            <tr>
                              <th className="py-3 px-4 font-semibold">Requested</th>
                              <th className="py-3 px-3 font-semibold">Destination</th>
                              <th className="py-3 px-3 font-semibold text-right">Amount</th>
                              <th className="py-3 px-3 font-semibold">Status</th>
                              <th className="py-3 px-4 font-semibold">Notes</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-hairline">
                            {data.payoutRequests.map((req) => (
                              <tr key={req.id}>
                                <td className="py-3 px-4 text-secondary whitespace-nowrap">
                                  <div>{req.createdAt}</div>
                                  {req.paidAt && (
                                    <div className="text-[10px] text-muted">Paid {req.paidAt}</div>
                                  )}
                                </td>
                                <td className="py-3 px-3 text-ink">{req.destinationSummary}</td>
                                <td className="py-3 px-3 text-right font-mono font-semibold tabular-nums text-ink whitespace-nowrap">
                                  {formatMoneyMinor(req.amountMinor, req.currency, req.minorUnits)}
                                </td>
                                <td className="py-3 px-3 whitespace-nowrap">
                                  <span
                                    className={`inline-flex items-center gap-1 px-2 py-0.5 rounded capitalize font-medium ${
                                      req.status === 'paid'
                                        ? 'bg-highlight text-ink'
                                        : req.status === 'rejected' || req.status === 'failed'
                                          ? 'bg-elevated text-apricot-ink border border-hairline'
                                          : 'bg-elevated text-secondary border border-hairline'
                                    }`}
                                  >
                                    {req.status === 'paid' && <CheckCircle2 className="w-3 h-3" />}
                                    <span>{req.status.replace('_', ' ')}</span>
                                  </span>
                                </td>
                                <td className="py-3 px-4 text-muted">
                                  {req.failureReason || req.adminNote || req.writerNote || '—'}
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
            </>
          )
        )}
      </div>
    </AppShell>
  );
}
