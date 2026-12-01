import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowDownLeft,
  ArrowUpRight,
  BookOpen,
  CheckCircle2,
  Coins,
  CreditCard,
  Gift,
  History,
  Info,
  Loader2,
  RefreshCw,
  RotateCcw,
  ShieldCheck,
  Sparkles,
  Wallet as WalletIcon,
} from 'lucide-react';
import { AppShell } from '../components/AppShell';
import { usePlatform } from '../context/PlatformContext';
import { apiRequest } from '../lib/api';
import {
  formatMoneyMinor,
  ReaderWalletDashboardData,
  TokenPackageItem,
} from '../types/domain';

type WalletTab = 'topup' | 'tokens' | 'activity';
type ActivityFilter = 'all' | 'topups' | 'wallet' | 'tokens' | 'unlocks' | 'refunds';

const METHOD_LABELS: Record<string, string> = {
  card: 'Card (Visa / Mastercard / Verve)',
  bank_transfer: 'Bank Transfer',
  ussd: 'USSD',
  bank: 'Pay with Bank',
  qr: 'QR Code',
  mobile_money: 'Mobile Money',
  eft: 'EFT',
};

export function WalletPage() {
  const {
    currentUser,
    authLoading,
    navigate,
    openPublication,
    refreshWalletSummary,
    showToast,
  } = usePlatform();

  const [tab, setTab] = useState<WalletTab>('topup');
  const [activityFilter, setActivityFilter] = useState<ActivityFilter>('all');
  const [data, setData] = useState<ReaderWalletDashboardData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Top-Up form state
  const [selectedPresetMinor, setSelectedPresetMinor] = useState<number | null>(null);
  const [customAmountMajor, setCustomAmountMajor] = useState('');
  const [selectedMethod, setSelectedMethod] = useState('card');
  const [startingTopup, setStartingTopup] = useState(false);

  // Market switcher state
  const [switchingMarket, setSwitchingMarket] = useState(false);

  // Token purchase & confirmation state
  const [confirmTarget, setConfirmTarget] = useState<
    | { kind: 'package'; pkg: TokenPackageItem }
    | { kind: 'custom'; quantity: number; priceMinor: number }
    | null
  >(null);
  const [customTokenQty, setCustomTokenQty] = useState('20');
  const [buyingTokens, setBuyingTokens] = useState(false);

  // Promo redemption state
  const [promoCode, setPromoCode] = useState('');
  const [redeemingPromo, setRedeemingPromo] = useState(false);

  // Refund request state
  const [refundDraft, setRefundDraft] = useState<{
    scope: 'wallet_topup' | 'token_purchase' | 'token_unlock';
    targetId: string;
    label: string;
  } | null>(null);
  const [refundReason, setRefundReason] = useState('');
  const [submittingRefund, setSubmittingRefund] = useState(false);

  const loadWallet = useCallback(async () => {
    if (!currentUser) {
      setData(null);
      setLoading(false);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const res = await apiRequest<ReaderWalletDashboardData>('/api/wallet', {
        requireToken: true,
      });
      setData(res);
      if (res.market.walletTopupPresetsMinor.length > 0 && selectedPresetMinor === null) {
        setSelectedPresetMinor(res.market.walletTopupPresetsMinor[1] ?? res.market.walletTopupPresetsMinor[0]);
      }
      if (res.market.paymentMethods.length > 0 && !res.market.paymentMethods.includes(selectedMethod)) {
        setSelectedMethod(res.market.paymentMethods[0]);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load your reader wallet.');
    } finally {
      setLoading(false);
    }
  }, [currentUser, selectedMethod, selectedPresetMinor]);

  useEffect(() => {
    if (!authLoading) {
      loadWallet();
    }
  }, [authLoading, loadWallet]);

  const effectiveTopupAmountMinor = useMemo(() => {
    if (!data) return 0;
    if (customAmountMajor.trim() !== '') {
      const num = Number(customAmountMajor);
      if (!Number.isFinite(num) || num <= 0) return 0;
      return Math.round(num * Math.pow(10, data.market.minorUnits));
    }
    return selectedPresetMinor ?? 0;
  }, [customAmountMajor, data, selectedPresetMinor]);

  const customTokenParsed = useMemo(() => {
    const qty = Math.floor(Number(customTokenQty));
    if (!Number.isFinite(qty) || qty <= 0) return 0;
    return qty;
  }, [customTokenQty]);

  const customTokenPriceMinor = useMemo(() => {
    if (!data || customTokenParsed <= 0) return 0;
    return customTokenParsed * data.market.tokenUnitPriceMinor;
  }, [customTokenParsed, data]);

  const handleSwitchMarket = async (countryCode: string) => {
    setSwitchingMarket(true);
    try {
      await apiRequest('/api/wallet/market', {
        method: 'PATCH',
        body: { countryCode },
        requireToken: true,
      });
      setSelectedPresetMinor(null);
      setCustomAmountMajor('');
      showToast(`Wallet market switched to ${countryCode}`);
      await Promise.all([loadWallet(), refreshWalletSummary()]);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Unable to switch wallet market.');
    } finally {
      setSwitchingMarket(false);
    }
  };

  const handleStartTopup = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!data) return;
    if (!data.market.walletFundingEnabled) {
      showToast('Wallet top-ups are not currently enabled for this market.');
      return;
    }
    if (effectiveTopupAmountMinor <= 0) {
      showToast('Choose a preset amount or enter a valid top-up amount.');
      return;
    }
    setStartingTopup(true);
    try {
      const res = await apiRequest<{
        topupId: string;
        txRef: string;
        checkoutUrl: string;
        mode: 'provider_hosted' | 'test_simulator';
      }>('/api/wallet/topups', {
        method: 'POST',
        body: {
          amountMinor: effectiveTopupAmountMinor,
          countryCode: data.wallet.countryCode,
          paymentMethod: selectedMethod,
          idempotencyKey: `topup-${data.wallet.userUid}-${Date.now()}`,
        },
        requireToken: true,
      });

      if (res.mode === 'provider_hosted' && /^https?:\/\//i.test(res.checkoutUrl)) {
        window.location.assign(res.checkoutUrl);
      } else {
        navigate('wallet-checkout', res.txRef);
      }
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not initialize wallet top-up.');
    } finally {
      setStartingTopup(false);
    }
  };

  const handleConfirmTokenPurchase = async () => {
    if (!confirmTarget || !data) return;
    setBuyingTokens(true);
    try {
      const body =
        confirmTarget.kind === 'package'
          ? {
              packageId: confirmTarget.pkg.id,
              idempotencyKey: `tokpkg-${confirmTarget.pkg.id}-${Date.now()}`,
            }
          : {
              customTokenQuantity: confirmTarget.quantity,
              idempotencyKey: `tokcust-${confirmTarget.quantity}-${Date.now()}`,
            };

      const res = await apiRequest<{
        purchasedTokensAdded: number;
        bonusTokensAdded: number;
        totalTokensAdded: number;
      }>('/api/wallet/tokens/purchase', {
        method: 'POST',
        body,
        requireToken: true,
      });
      setConfirmTarget(null);
      showToast(
        res.bonusTokensAdded > 0
          ? `Added ${res.purchasedTokensAdded} purchased + ${res.bonusTokensAdded} bonus Book Tokens`
          : `Purchased ${res.purchasedTokensAdded} Book Tokens`,
      );
      await Promise.all([loadWallet(), refreshWalletSummary()]);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not complete Book Token purchase.');
    } finally {
      setBuyingTokens(false);
    }
  };

  const handleRedeemPromo = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!promoCode.trim()) return;
    setRedeemingPromo(true);
    try {
      const res = await apiRequest<{
        campaignName: string;
        bonusTokensAdded: number;
      }>('/api/wallet/tokens/redeem-promo', {
        method: 'POST',
        body: { code: promoCode.trim() },
        requireToken: true,
      });
      setPromoCode('');
      showToast(`Redeemed "${res.campaignName}" (+${res.bonusTokensAdded} promotional Book Tokens)`);
      await Promise.all([loadWallet(), refreshWalletSummary()]);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not redeem promotional code.');
    } finally {
      setRedeemingPromo(false);
    }
  };

  const handleSubmitRefund = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!refundDraft) return;
    if (refundReason.trim().length < 5) {
      showToast('Please provide a brief reason for your refund request.');
      return;
    }
    setSubmittingRefund(true);
    try {
      await apiRequest('/api/wallet/refunds', {
        method: 'POST',
        body: {
          refundScope: refundDraft.scope,
          targetId: refundDraft.targetId,
          reason: refundReason.trim(),
        },
        requireToken: true,
      });
      setRefundDraft(null);
      setRefundReason('');
      showToast('Refund request submitted for administrative review');
      await loadWallet();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not submit refund request.');
    } finally {
      setSubmittingRefund(false);
    }
  };

  if (!authLoading && !currentUser) {
    return (
      <AppShell>
        <section className="py-16 max-w-md mx-auto text-center space-y-4">
          <div className="w-12 h-12 rounded-full bg-elevated border border-hairline mx-auto flex items-center justify-center text-ink">
            <WalletIcon className="w-5 h-5" />
          </div>
          <h1 className="font-serif text-3xl font-semibold text-ink">Reader Wallet & Book Tokens</h1>
          <p className="text-sm text-secondary leading-relaxed">
            Sign in to view your prepaid reading wallet, purchase Book Tokens, and unlock paid
            chapters, essays, poetry, and books without repeated payment redirects.
          </p>
          <button
            type="button"
            onClick={() => navigate('auth')}
            className="px-5 py-2.5 rounded-lg bg-cta text-cta-fg text-sm font-semibold hover:opacity-90 cursor-pointer"
          >
            Sign in or register
          </button>
        </section>
      </AppShell>
    );
  }

  const wallet = data?.wallet;
  const market = data?.market;
  const provider = data?.provider;
  const canSwitchMarket = Boolean(
    wallet && wallet.walletBalanceMinor === 0 && wallet.pendingTopupsCount === 0,
  );

  return (
    <AppShell>
      <div className="space-y-8">
        {/* Page Header */}
        <header className="pb-6 border-b border-hairline flex flex-col sm:flex-row sm:items-end justify-between gap-4">
          <div>
            <div className="flex flex-wrap items-center gap-2 text-xs text-muted">
              <span>Reader Workspace</span>
              <span aria-hidden="true">·</span>
              <span>Prepaid Reading Wallet</span>
              {provider?.environment === 'test' && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="font-mono text-violet-ink font-medium">
                    Test Mode · {provider.displayName} Sandbox
                  </span>
                </>
              )}
            </div>
            <h1 className="mt-1 font-serif text-3xl sm:text-[34px] font-semibold tracking-tight text-ink">
              Wallet & Book Tokens
            </h1>
            <p className="mt-1.5 text-sm text-secondary max-w-2xl">
              Add funds once, purchase Book Tokens in your local currency, and unlock chapters,
              books, essays, and poetry seamlessly across the platform.
            </p>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {data && (
              <div className="flex items-center gap-2">
                <label htmlFor="wallet-market-select" className="sr-only">
                  Wallet country and currency
                </label>
                <select
                  id="wallet-market-select"
                  value={data.wallet.countryCode}
                  disabled={switchingMarket || !canSwitchMarket}
                  onChange={(e) => handleSwitchMarket(e.target.value)}
                  title={
                    canSwitchMarket
                      ? 'Select your local wallet market'
                      : 'Market currency can only be switched when monetary balance is 0 and no top-ups are pending'
                  }
                  className="px-3 py-2 rounded-md bg-card border border-hairline text-xs font-medium text-ink disabled:opacity-60"
                >
                  {data.markets.map((m) => (
                    <option key={m.countryCode} value={m.countryCode}>
                      {m.countryName} ({m.currency})
                      {!m.walletFundingEnabled ? ' — Funding unavailable' : ''}
                    </option>
                  ))}
                </select>
              </div>
            )}
            <button
              type="button"
              onClick={() => {
                loadWallet();
                refreshWalletSummary();
              }}
              disabled={loading}
              className="px-3 py-2 rounded-md border border-hairline text-xs font-medium text-secondary hover:text-ink hover:bg-subtle inline-flex items-center gap-1.5 cursor-pointer"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
              <span className="hidden sm:inline">Refresh</span>
            </button>
          </div>
        </header>

        {error && (
          <div className="p-4 rounded-lg bg-elevated border border-apricot/60 text-xs text-ink">
            {error}
          </div>
        )}

        {loading && !data ? (
          <div className="space-y-4" aria-busy="true">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="h-40 rounded-xl bg-elevated animate-pulse" />
              <div className="h-40 rounded-xl bg-elevated animate-pulse" />
            </div>
            <div className="h-64 rounded-xl bg-elevated animate-pulse" />
          </div>
        ) : (
          wallet &&
          market && (
            <>
              {/* Dual-Balance Overview (Monetary Wallet vs Book Tokens) */}
              <section
                aria-label="Wallet balances"
                className="grid grid-cols-1 md:grid-cols-12 gap-4"
              >
                {/* Monetary Wallet Balance */}
                <div className="md:col-span-6 p-6 rounded-xl bg-card border border-border-strong flex flex-col justify-between gap-4">
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <div className="text-xs font-semibold text-secondary">
                        Available Monetary Balance
                      </div>
                      <div className="mt-1.5 font-mono text-3xl sm:text-4xl font-semibold text-ink tabular-nums tracking-tight">
                        {formatMoneyMinor(
                          wallet.walletBalanceMinor,
                          wallet.currency,
                          wallet.minorUnits,
                        )}
                      </div>
                      <div className="mt-1 text-xs text-muted">
                        {market.countryName} · {wallet.currency} prepaid reading wallet
                      </div>
                    </div>
                    <span className="font-mono text-[11px] font-semibold text-deep-teal dark:text-fresh-mint uppercase">
                      {wallet.status}
                    </span>
                  </div>

                  <div className="pt-3 border-t border-hairline grid grid-cols-2 gap-3 text-xs">
                    <div>
                      <div className="text-muted">Pending top-ups</div>
                      <div className="mt-0.5 font-mono font-semibold text-apricot-ink tabular-nums">
                        {formatMoneyMinor(
                          wallet.pendingTopupsMinor,
                          wallet.currency,
                          wallet.minorUnits,
                        )}{' '}
                        <span className="text-[11px] font-normal text-muted">
                          ({wallet.pendingTopupsCount})
                        </span>
                      </div>
                    </div>
                    <div>
                      <div className="text-muted">Completed top-ups</div>
                      <div className="mt-0.5 font-mono font-semibold text-ink tabular-nums">
                        {formatMoneyMinor(
                          wallet.completedTopupsMinor,
                          wallet.currency,
                          wallet.minorUnits,
                        )}
                      </div>
                    </div>
                  </div>
                </div>

                {/* Book Token Balance */}
                <div className="md:col-span-6 p-6 rounded-xl bg-card border border-hairline flex flex-col justify-between gap-4">
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <div className="text-xs font-semibold text-secondary">
                        Available Book Tokens
                      </div>
                      <div className="mt-1.5 font-mono text-3xl sm:text-4xl font-semibold text-deep-teal dark:text-fresh-mint tabular-nums tracking-tight">
                        {wallet.totalTokensBalance.toLocaleString()}{' '}
                        <span className="text-base font-sans font-medium text-secondary">
                          Tokens
                        </span>
                      </div>
                      <div className="mt-1 text-xs text-muted">
                        Spend inside the platform to unlock books, chapters, essays &amp; poetry
                      </div>
                    </div>
                    <Coins className="w-5 h-5 text-apricot-ink shrink-0" />
                  </div>

                  <div className="pt-3 border-t border-hairline grid grid-cols-3 gap-2 text-xs">
                    <div>
                      <div className="text-muted">Purchased</div>
                      <div className="mt-0.5 font-mono font-semibold text-ink tabular-nums">
                        {wallet.purchasedTokensBalance.toLocaleString()}
                      </div>
                    </div>
                    <div>
                      <div className="text-muted">Promotional</div>
                      <div className="mt-0.5 font-mono font-semibold text-violet-ink tabular-nums">
                        {wallet.promoTokensBalance.toLocaleString()}
                      </div>
                    </div>
                    <div>
                      <div className="text-muted">Total spent</div>
                      <div className="mt-0.5 font-mono font-semibold text-secondary tabular-nums">
                        {wallet.totalTokensSpent.toLocaleString()}
                      </div>
                    </div>
                  </div>
                </div>
              </section>

              {/* Guided 3-step reading economy cue */}
              <div className="p-4 rounded-lg bg-elevated/70 border border-hairline flex flex-wrap items-center justify-between gap-3 text-xs text-secondary">
                <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                  <span className="font-semibold text-ink">How it works:</span>
                  <span>1. Add money to your wallet</span>
                  <span aria-hidden="true">→</span>
                  <span>2. Buy Book Tokens</span>
                  <span aria-hidden="true">→</span>
                  <span>3. Unlock paid chapters &amp; books instantly</span>
                </div>
                <span className="font-mono text-[11px] text-muted tabular-nums">
                  {market.countryName} base rate:{' '}
                  {formatMoneyMinor(market.tokenUnitPriceMinor, market.currency, market.minorUnits)}{' '}
                  / token
                </span>
              </div>

              {/* Navigation Tabs */}
              <div
                role="tablist"
                aria-label="Wallet sections"
                className="flex items-center gap-1.5 border-b border-hairline pb-3 overflow-x-auto"
              >
                {(
                  [
                    { id: 'topup', label: 'Add Money (Top-Up)', icon: CreditCard },
                    { id: 'tokens', label: 'Buy Book Tokens', icon: Coins },
                    {
                      id: 'activity',
                      label: `History & Refunds (${data.walletLedger.length + data.tokenLedger.length})`,
                      icon: History,
                    },
                  ] as { id: WalletTab; label: string; icon: React.ComponentType<{ className?: string }> }[]
                ).map((t) => {
                  const Icon = t.icon;
                  const active = tab === t.id;
                  return (
                    <button
                      key={t.id}
                      role="tab"
                      type="button"
                      aria-selected={active}
                      onClick={() => setTab(t.id)}
                      className={`px-4 py-2 rounded-md text-xs font-semibold inline-flex items-center gap-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                        active
                          ? 'bg-cta text-cta-fg'
                          : 'text-secondary hover:text-ink hover:bg-subtle/70'
                      }`}
                    >
                      <Icon className="w-3.5 h-3.5" />
                      <span>{t.label}</span>
                    </button>
                  );
                })}
              </div>

              {/* TAB 1: ADD MONEY (WALLET TOP-UP) */}
              {tab === 'topup' && (
                <section className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
                  <div className="lg:col-span-7 p-6 rounded-xl bg-card border border-hairline space-y-5">
                    <div>
                      <h2 className="font-serif text-xl font-semibold text-ink">
                        Add Money to Your Wallet
                      </h2>
                      <p className="mt-1 text-xs text-secondary leading-relaxed">
                        Funds are credited only after server-side payment verification with{' '}
                        {provider?.displayName ?? 'Paystack'}.
                      </p>
                    </div>

                    {!market.walletFundingEnabled ? (
                      <div className="p-5 rounded-lg bg-elevated border border-apricot/60 space-y-2.5 text-xs">
                        <div className="flex items-center gap-2 font-semibold text-ink">
                          <AlertTriangle className="w-4 h-4 text-apricot-ink shrink-0" />
                          <span>
                            Wallet top-ups are not yet available in {market.countryName} (
                            {market.currency})
                          </span>
                        </div>
                        <p className="text-secondary leading-relaxed">
                          {market.availabilityReason ||
                            'This market requires an additional local payment provider before wallet funding can be enabled.'}
                        </p>
                        {canSwitchMarket && (
                          <p className="text-muted">
                            Other supported launch markets (Nigeria, Ghana, and Kenya) remain
                            available using the market selector above.
                          </p>
                        )}
                      </div>
                    ) : (
                      <form onSubmit={handleStartTopup} className="space-y-5">
                        {/* Preset Top-Up Amounts */}
                        <div>
                          <div className="text-xs font-semibold text-ink mb-2">
                            Choose a top-up amount ({market.currency})
                          </div>
                          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                            {market.walletTopupPresetsMinor.map((preset) => {
                              const active =
                                customAmountMajor.trim() === '' && selectedPresetMinor === preset;
                              return (
                                <button
                                  key={preset}
                                  type="button"
                                  onClick={() => {
                                    setSelectedPresetMinor(preset);
                                    setCustomAmountMajor('');
                                  }}
                                  className={`py-2.5 px-3 rounded-lg border font-mono text-xs font-semibold tabular-nums transition-colors cursor-pointer ${
                                    active
                                      ? 'border-ink bg-highlight text-ink'
                                      : 'border-hairline bg-canvas text-secondary hover:text-ink hover:border-border-strong'
                                  }`}
                                >
                                  {formatMoneyMinor(preset, market.currency, market.minorUnits)}
                                </button>
                              );
                            })}
                          </div>
                        </div>

                        {/* Custom Amount */}
                        <div>
                          <label
                            htmlFor="wallet-custom-topup"
                            className="block text-xs font-semibold text-ink mb-1.5"
                          >
                            Or enter a custom amount ({market.currency})
                          </label>
                          <input
                            id="wallet-custom-topup"
                            type="number"
                            min={market.minTransactionMinor / Math.pow(10, market.minorUnits)}
                            max={market.maxTransactionMinor / Math.pow(10, market.minorUnits)}
                            step={market.minorUnits === 0 ? 100 : 1}
                            value={customAmountMajor}
                            onChange={(e) => setCustomAmountMajor(e.target.value)}
                            placeholder={`Between ${formatMoneyMinor(market.minTransactionMinor, market.currency, market.minorUnits)} and ${formatMoneyMinor(market.maxTransactionMinor, market.currency, market.minorUnits)}`}
                            className="w-full px-3.5 py-2.5 rounded-lg bg-canvas border border-hairline text-sm font-mono text-ink tabular-nums"
                          />
                          <div className="mt-1.5 flex flex-wrap items-center justify-between gap-2 text-[11px] text-muted tabular-nums">
                            <span>
                              Limit:{' '}
                              {formatMoneyMinor(
                                market.minTransactionMinor,
                                market.currency,
                                market.minorUnits,
                              )}{' '}
                              –{' '}
                              {formatMoneyMinor(
                                market.maxTransactionMinor,
                                market.currency,
                                market.minorUnits,
                              )}
                            </span>
                            <span>
                              Max wallet balance:{' '}
                              {formatMoneyMinor(
                                market.walletMaxBalanceMinor,
                                market.currency,
                                market.minorUnits,
                              )}
                            </span>
                          </div>
                        </div>

                        {/* Payment Method Selector */}
                        {market.paymentMethods.length > 0 && (
                          <div>
                            <div className="text-xs font-semibold text-ink mb-2">
                              Payment method ({market.countryName})
                            </div>
                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                              {market.paymentMethods.map((method) => (
                                <button
                                  key={method}
                                  type="button"
                                  onClick={() => setSelectedMethod(method)}
                                  className={`px-3.5 py-2.5 rounded-lg border text-left text-xs font-medium transition-colors cursor-pointer ${
                                    selectedMethod === method
                                      ? 'border-ink bg-highlight text-ink font-semibold'
                                      : 'border-hairline bg-canvas text-secondary hover:text-ink'
                                  }`}
                                >
                                  {METHOD_LABELS[method] ?? method}
                                </button>
                              ))}
                            </div>
                          </div>
                        )}

                        <div className="pt-3 border-t border-hairline flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                          <div>
                            <div className="text-[11px] text-muted">Amount to add</div>
                            <div className="font-mono text-xl font-semibold text-ink tabular-nums">
                              {formatMoneyMinor(
                                effectiveTopupAmountMinor,
                                market.currency,
                                market.minorUnits,
                              )}
                            </div>
                          </div>
                          <button
                            type="submit"
                            disabled={startingTopup || effectiveTopupAmountMinor <= 0}
                            className="px-5 py-3 rounded-lg bg-cta text-cta-fg text-sm font-semibold inline-flex items-center justify-center gap-2 hover:opacity-90 transition-opacity cursor-pointer disabled:opacity-50"
                          >
                            {startingTopup ? (
                              <Loader2 className="w-4 h-4 animate-spin" />
                            ) : (
                              <ArrowUpRight className="w-4 h-4" />
                            )}
                            <span>
                              {startingTopup
                                ? 'Initializing...'
                                : `Continue with ${provider?.displayName ?? 'Paystack'}`}
                            </span>
                          </button>
                        </div>
                      </form>
                    )}
                  </div>

                  {/* Right Sidebar: Pending Top-Ups & Market Disclosure */}
                  <aside className="lg:col-span-5 space-y-4">
                    <div className="p-5 rounded-xl bg-card border border-hairline space-y-3">
                      <h3 className="text-sm font-semibold text-ink">Recent Top-Ups</h3>
                      {data.topups.length === 0 ? (
                        <p className="text-xs text-secondary leading-relaxed">
                          No wallet top-ups yet. Completed and pending funding attempts appear here
                          with verification status.
                        </p>
                      ) : (
                        <div className="divide-y divide-hairline">
                          {data.topups.slice(0, 5).map((tx) => (
                            <div
                              key={tx.id}
                              className="py-2.5 flex items-center justify-between gap-3 text-xs"
                            >
                              <div className="min-w-0">
                                <div className="font-mono font-semibold text-ink tabular-nums">
                                  {formatMoneyMinor(tx.amountMinor, tx.currency, tx.minorUnits)}
                                </div>
                                <div className="text-[11px] text-muted truncate font-mono">
                                  {tx.txRef}
                                </div>
                              </div>
                              <div className="flex items-center gap-2 shrink-0">
                                <span
                                  className={`capitalize font-medium text-[11px] ${
                                    tx.status === 'successful'
                                      ? 'text-deep-teal dark:text-fresh-mint'
                                      : tx.status === 'pending'
                                        ? 'text-apricot-ink'
                                        : 'text-muted'
                                  }`}
                                >
                                  {tx.status}
                                </span>
                                {tx.status === 'pending' && (
                                  <button
                                    type="button"
                                    onClick={() => navigate('wallet-checkout', tx.txRef)}
                                    className="px-2.5 py-1 rounded border border-border-strong text-[11px] font-semibold text-ink hover:bg-subtle cursor-pointer"
                                  >
                                    Verify
                                  </button>
                                )}
                              </div>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>

                    <div className="p-5 rounded-xl bg-elevated/60 border border-hairline space-y-2 text-xs text-secondary leading-relaxed">
                      <div className="flex items-center gap-1.5 font-semibold text-ink">
                        <ShieldCheck className="w-4 h-4 text-deep-teal dark:text-fresh-mint" />
                        <span>Server-Verified Funding</span>
                      </div>
                      <p>
                        Your wallet balance is only credited after our server verifies the exact
                        reference, currency, and amount with Paystack. Duplicate callbacks or
                        webhooks never double-credit your account.
                      </p>
                      {market.availabilityReason && (
                        <p className="pt-2 border-t border-hairline text-[11px] text-muted">
                          {market.countryName}: {market.availabilityReason}
                        </p>
                      )}
                    </div>
                  </aside>
                </section>
              )}

              {/* TAB 2: BUY BOOK TOKENS */}
              {tab === 'tokens' && (
                <section className="space-y-6">
                  {!market.tokenPurchasesEnabled ? (
                    <div className="p-6 rounded-xl bg-card border border-apricot/60 text-xs text-secondary space-y-2">
                      <div className="font-semibold text-ink text-sm">
                        Book Token purchases are currently unavailable in {market.countryName} (
                        {market.currency})
                      </div>
                      <p>{market.availabilityReason}</p>
                    </div>
                  ) : (
                    <>
                      {/* Configurable Market Packages */}
                      <div className="space-y-3">
                        <div className="flex flex-wrap items-end justify-between gap-2">
                          <div>
                            <h2 className="font-serif text-xl font-semibold text-ink">
                              Book Token Packages ({market.countryName} · {market.currency})
                            </h2>
                            <p className="mt-0.5 text-xs text-secondary">
                              Purchased using your available monetary wallet balance (
                              <span className="font-mono font-semibold text-ink tabular-nums">
                                {formatMoneyMinor(
                                  wallet.walletBalanceMinor,
                                  wallet.currency,
                                  wallet.minorUnits,
                                )}
                              </span>
                              ).
                            </p>
                          </div>
                          {wallet.walletBalanceMinor === 0 && (
                            <button
                              type="button"
                              onClick={() => setTab('topup')}
                              className="text-xs font-semibold text-ink underline underline-offset-4 hover:text-secondary cursor-pointer"
                            >
                              Add money to wallet first
                            </button>
                          )}
                        </div>

                        {data.packages.length === 0 ? (
                          <div className="p-8 rounded-xl bg-card border border-hairline text-center text-xs text-secondary">
                            No token packages are currently enabled for {market.countryName}.
                          </div>
                        ) : (
                          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                            {data.packages.map((pkg) => {
                              const affordable = wallet.walletBalanceMinor >= pkg.priceMinor;
                              return (
                                <div
                                  key={pkg.id}
                                  className="p-5 rounded-xl bg-card border border-hairline flex flex-col justify-between gap-4 hover:border-border-strong transition-colors"
                                >
                                  <div className="space-y-2">
                                    <div className="flex items-center justify-between gap-2">
                                      <h3 className="font-serif text-lg font-semibold text-ink">
                                        {pkg.name}
                                      </h3>
                                      <span className="font-mono text-[11px] text-muted">
                                        {pkg.currency}
                                      </span>
                                    </div>
                                    <div className="font-mono text-2xl font-semibold text-deep-teal dark:text-fresh-mint tabular-nums">
                                      {pkg.totalTokens.toLocaleString()}{' '}
                                      <span className="text-xs font-sans font-medium text-secondary">
                                        Book Tokens
                                      </span>
                                    </div>
                                    <div className="text-[11px] text-secondary space-y-0.5 tabular-nums">
                                      <div>
                                        Purchased tokens:{' '}
                                        <strong className="text-ink font-mono">
                                          {pkg.tokenQuantity.toLocaleString()}
                                        </strong>
                                      </div>
                                      {pkg.bonusTokens > 0 && (
                                        <div className="text-violet-ink">
                                          Promotional bonus:{' '}
                                          <strong className="font-mono">
                                            +{pkg.bonusTokens.toLocaleString()}
                                          </strong>
                                        </div>
                                      )}
                                    </div>
                                    {pkg.description && (
                                      <p className="text-xs text-muted leading-relaxed pt-1">
                                        {pkg.description}
                                      </p>
                                    )}
                                  </div>

                                  <div className="pt-3 border-t border-hairline space-y-2.5">
                                    <div className="flex items-baseline justify-between">
                                      <span className="text-[11px] text-muted">Package price</span>
                                      <span className="font-mono text-base font-semibold text-ink tabular-nums">
                                        {formatMoneyMinor(pkg.priceMinor, pkg.currency, pkg.minorUnits)}
                                      </span>
                                    </div>
                                    <button
                                      type="button"
                                      disabled={!affordable || buyingTokens}
                                      onClick={() => setConfirmTarget({ kind: 'package', pkg })}
                                      className={`w-full py-2.5 rounded-lg text-xs font-semibold transition-opacity cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed ${
                                        affordable
                                          ? 'bg-cta text-cta-fg hover:opacity-90'
                                          : 'bg-elevated text-secondary border border-hairline'
                                      }`}
                                    >
                                      {affordable ? 'Select package' : 'Insufficient wallet balance'}
                                    </button>
                                  </div>
                                </div>
                              );
                            })}
                          </div>
                        )}
                      </div>

                      {/* Custom Token Purchase + Promo Code Redemption */}
                      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                        {market.customTokenPurchaseEnabled && (
                          <div className="p-6 rounded-xl bg-card border border-hairline space-y-4">
                            <div>
                              <h3 className="font-serif text-lg font-semibold text-ink">
                                Custom Token Quantity
                              </h3>
                              <p className="mt-1 text-xs text-secondary">
                                Choose between {market.minTokenPurchase} and{' '}
                                {market.maxTokenPurchase} Book Tokens at{' '}
                                <span className="font-mono text-ink">
                                  {formatMoneyMinor(
                                    market.tokenUnitPriceMinor,
                                    market.currency,
                                    market.minorUnits,
                                  )}
                                </span>{' '}
                                per token.
                              </p>
                            </div>
                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 items-end">
                              <div>
                                <label
                                  htmlFor="custom-token-qty"
                                  className="block text-xs font-medium text-secondary mb-1"
                                >
                                  Token quantity
                                </label>
                                <input
                                  id="custom-token-qty"
                                  type="number"
                                  min={market.minTokenPurchase}
                                  max={market.maxTokenPurchase}
                                  value={customTokenQty}
                                  onChange={(e) => setCustomTokenQty(e.target.value)}
                                  className="w-full px-3 py-2 rounded-md bg-canvas border border-hairline text-sm font-mono text-ink tabular-nums"
                                />
                              </div>
                              <div className="p-2.5 rounded-md bg-elevated border border-hairline text-xs">
                                <div className="text-[11px] text-muted">Total price</div>
                                <div className="font-mono text-base font-semibold text-ink tabular-nums">
                                  {formatMoneyMinor(
                                    customTokenPriceMinor,
                                    market.currency,
                                    market.minorUnits,
                                  )}
                                </div>
                              </div>
                            </div>
                            <button
                              type="button"
                              disabled={
                                buyingTokens ||
                                customTokenParsed < market.minTokenPurchase ||
                                customTokenParsed > market.maxTokenPurchase ||
                                wallet.walletBalanceMinor < customTokenPriceMinor
                              }
                              onClick={() =>
                                setConfirmTarget({
                                  kind: 'custom',
                                  quantity: customTokenParsed,
                                  priceMinor: customTokenPriceMinor,
                                })
                              }
                              className="px-4 py-2.5 rounded-lg bg-cta text-cta-fg text-xs font-semibold hover:opacity-90 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
                            >
                              Review custom purchase
                            </button>
                          </div>
                        )}

                        {/* Promotional Campaign Code Redemption */}
                        <form
                          onSubmit={handleRedeemPromo}
                          className="p-6 rounded-xl bg-card border border-hairline space-y-4"
                        >
                          <div className="flex items-start gap-2.5">
                            <Gift className="w-4 h-4 text-violet-ink shrink-0 mt-0.5" />
                            <div>
                              <h3 className="font-serif text-lg font-semibold text-ink">
                                Redeem Promotional Code
                              </h3>
                              <p className="mt-1 text-xs text-secondary leading-relaxed">
                                Promotional Book Tokens are tracked separately from purchased tokens
                                and cannot be transferred or cashed out.
                              </p>
                            </div>
                          </div>
                          <div className="flex items-center gap-2">
                            <input
                              type="text"
                              value={promoCode}
                              onChange={(e) => setPromoCode(e.target.value.toUpperCase())}
                              placeholder="Enter code (e.g. WELCOME10)"
                              aria-label="Promotional token code"
                              className="flex-1 px-3 py-2 rounded-md bg-canvas border border-hairline text-xs font-mono text-ink uppercase"
                            />
                            <button
                              type="submit"
                              disabled={redeemingPromo || !promoCode.trim()}
                              className="px-4 py-2 rounded-md border border-border-strong text-xs font-semibold text-ink hover:bg-subtle cursor-pointer disabled:opacity-50"
                            >
                              {redeemingPromo ? 'Applying...' : 'Redeem'}
                            </button>
                          </div>
                        </form>
                      </div>
                    </>
                  )}
                </section>
              )}

              {/* TAB 3: ACTIVITY, LEDGERS & REFUNDS */}
              {tab === 'activity' && (
                <section className="space-y-5">
                  <div className="flex flex-wrap items-center gap-1.5">
                    {(
                      [
                        { id: 'all', label: 'All Activity' },
                        { id: 'topups', label: `Top-Ups (${data.topups.length})` },
                        { id: 'wallet', label: `Wallet Ledger (${data.walletLedger.length})` },
                        { id: 'tokens', label: `Token Ledger (${data.tokenLedger.length})` },
                        { id: 'unlocks', label: `Content Unlocks (${data.unlocks.length})` },
                        { id: 'refunds', label: `Refunds (${data.refunds.length})` },
                      ] as { id: ActivityFilter; label: string }[]
                    ).map((f) => (
                      <button
                        key={f.id}
                        type="button"
                        onClick={() => setActivityFilter(f.id)}
                        className={`px-3 py-1.5 rounded-md text-xs font-medium cursor-pointer transition-colors ${
                          activityFilter === f.id
                            ? 'bg-highlight text-ink font-semibold border border-border-strong'
                            : 'text-secondary hover:text-ink border border-hairline'
                        }`}
                      >
                        {f.label}
                      </button>
                    ))}
                  </div>

                  {/* Inline Refund Request Drawer */}
                  {refundDraft && (
                    <form
                      onSubmit={handleSubmitRefund}
                      className="p-5 rounded-xl bg-card border border-border-strong space-y-3"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <h3 className="text-sm font-semibold text-ink">
                          Request Refund: {refundDraft.label}
                        </h3>
                        <button
                          type="button"
                          onClick={() => setRefundDraft(null)}
                          className="text-xs text-muted hover:text-ink cursor-pointer"
                        >
                          Cancel
                        </button>
                      </div>
                      <p className="text-xs text-secondary">
                        All refund requests are reviewed by platform administration. If tokens from
                        a package have already been spent, the platform&apos;s refund policy will be
                        applied and recorded in the audit ledger.
                      </p>
                      <textarea
                        rows={2}
                        required
                        value={refundReason}
                        onChange={(e) => setRefundReason(e.target.value)}
                        placeholder="Describe why you are requesting this refund..."
                        className="w-full px-3 py-2 rounded-md bg-canvas border border-hairline text-xs text-ink"
                      />
                      <div className="flex justify-end gap-2">
                        <button
                          type="submit"
                          disabled={submittingRefund}
                          className="px-4 py-2 rounded-md bg-cta text-cta-fg text-xs font-semibold cursor-pointer disabled:opacity-60"
                        >
                          {submittingRefund ? 'Submitting...' : 'Submit refund request'}
                        </button>
                      </div>
                    </form>
                  )}

                  {/* Top-Ups Table */}
                  {(activityFilter === 'all' || activityFilter === 'topups') && (
                    <div className="space-y-2.5">
                      <h3 className="font-serif text-lg font-semibold text-ink">
                        Wallet Top-Up History
                      </h3>
                      {data.topups.length === 0 ? (
                        <div className="p-6 rounded-lg bg-card border border-hairline text-xs text-secondary">
                          No wallet top-ups recorded yet.
                        </div>
                      ) : (
                        <div className="overflow-x-auto rounded-lg border border-hairline bg-card">
                          <table className="w-full text-left text-xs">
                            <thead className="bg-elevated border-b border-hairline text-muted">
                              <tr>
                                <th className="py-2.5 px-4 font-semibold">Reference &amp; Date</th>
                                <th className="py-2.5 px-3 font-semibold">Method</th>
                                <th className="py-2.5 px-3 font-semibold">Status</th>
                                <th className="py-2.5 px-3 font-semibold text-right">Amount</th>
                                <th className="py-2.5 px-4 font-semibold text-right">Action</th>
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-hairline">
                              {data.topups.map((tx) => (
                                <tr key={tx.id}>
                                  <td className="py-3 px-4">
                                    <div className="font-mono text-[11px] font-medium text-ink">
                                      {tx.txRef}
                                    </div>
                                    <div className="text-[11px] text-muted">
                                      {tx.createdAt} · {tx.isTest ? 'Test mode' : 'Live'}
                                    </div>
                                  </td>
                                  <td className="py-3 px-3 capitalize text-secondary">
                                    {tx.paymentMethod.replace('_', ' ')}
                                  </td>
                                  <td className="py-3 px-3 capitalize">
                                    <span
                                      className={
                                        tx.status === 'successful'
                                          ? 'font-medium text-deep-teal dark:text-fresh-mint'
                                          : tx.status === 'pending'
                                            ? 'font-medium text-apricot-ink'
                                            : 'text-muted'
                                      }
                                    >
                                      {tx.status}
                                    </span>
                                  </td>
                                  <td className="py-3 px-3 text-right font-mono font-semibold text-ink tabular-nums">
                                    {formatMoneyMinor(tx.amountMinor, tx.currency, tx.minorUnits)}
                                  </td>
                                  <td className="py-3 px-4 text-right whitespace-nowrap">
                                    {tx.status === 'pending' && (
                                      <button
                                        type="button"
                                        onClick={() => navigate('wallet-checkout', tx.txRef)}
                                        className="px-2.5 py-1 rounded border border-border-strong text-[11px] font-semibold text-ink hover:bg-subtle cursor-pointer"
                                      >
                                        Resume / Verify
                                      </button>
                                    )}
                                    {tx.status === 'successful' && (
                                      <button
                                        type="button"
                                        onClick={() => {
                                          setRefundDraft({
                                            scope: 'wallet_topup',
                                            targetId: tx.id,
                                            label: `Wallet top-up ${tx.txRef}`,
                                          });
                                          setRefundReason('');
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

                  {/* Content Unlocks */}
                  {(activityFilter === 'all' || activityFilter === 'unlocks') && (
                    <div className="space-y-2.5">
                      <h3 className="font-serif text-lg font-semibold text-ink">
                        Content Unlocked with Book Tokens
                      </h3>
                      {data.unlocks.length === 0 ? (
                        <div className="p-6 rounded-lg bg-card border border-hairline text-xs text-secondary">
                          Paid chapters, books, essays, and poetry you unlock with Book Tokens will
                          appear here.
                        </div>
                      ) : (
                        <div className="space-y-2.5">
                          {data.unlocks.map((unlk) => (
                            <div
                              key={unlk.id}
                              className="p-4 rounded-lg bg-card border border-hairline flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                            >
                              <div className="min-w-0 space-y-1">
                                <div className="font-serif text-base font-semibold text-ink truncate">
                                  {unlk.publicationTitle}
                                </div>
                                <div className="text-xs text-muted flex flex-wrap items-center gap-2">
                                  <span className="capitalize">{unlk.publicationFormat}</span>
                                  {unlk.writerName && (
                                    <>
                                      <span aria-hidden="true">·</span>
                                      <span>by {unlk.writerName}</span>
                                    </>
                                  )}
                                  <span aria-hidden="true">·</span>
                                  <span>{unlk.createdAt}</span>
                                  <span aria-hidden="true">·</span>
                                  <span className="font-mono text-[11px]">{unlk.reference}</span>
                                </div>
                              </div>
                              <div className="flex items-center gap-2.5 shrink-0">
                                <div className="text-right">
                                  <div className="font-mono text-sm font-semibold text-ink tabular-nums">
                                    −{unlk.tokensCharged} Tokens
                                  </div>
                                  <div className="text-[10px] text-muted tabular-nums">
                                    {unlk.purchasedTokensUsed} purchased
                                    {unlk.promoTokensUsed > 0
                                      ? ` · ${unlk.promoTokensUsed} promo`
                                      : ''}
                                  </div>
                                </div>
                                {unlk.status === 'completed' && unlk.publicationSlug && (
                                  <button
                                    type="button"
                                    onClick={() => openPublication(unlk.publicationSlug)}
                                    className="px-3 py-1.5 rounded-md bg-cta text-cta-fg text-xs font-semibold inline-flex items-center gap-1 cursor-pointer"
                                  >
                                    <BookOpen className="w-3.5 h-3.5" />
                                    <span>Read</span>
                                  </button>
                                )}
                                {unlk.status === 'completed' && (
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setRefundDraft({
                                        scope: 'token_unlock',
                                        targetId: unlk.id,
                                        label: `Unlock of "${unlk.publicationTitle}" (${unlk.tokensCharged} Tokens)`,
                                      });
                                      setRefundReason('');
                                    }}
                                    className="px-2.5 py-1.5 rounded-md border border-hairline text-xs text-secondary hover:text-ink cursor-pointer"
                                  >
                                    Refund
                                  </button>
                                )}
                              </div>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  )}

                  {/* Monetary Wallet Ledger */}
                  {(activityFilter === 'all' || activityFilter === 'wallet') && (
                    <div className="space-y-2.5">
                      <h3 className="font-serif text-lg font-semibold text-ink">
                        Monetary Wallet Ledger
                      </h3>
                      <div className="overflow-x-auto rounded-lg border border-hairline bg-card">
                        <table className="w-full text-left text-xs">
                          <thead className="bg-elevated border-b border-hairline text-muted">
                            <tr>
                              <th className="py-2.5 px-4 font-semibold">Event &amp; Reference</th>
                              <th className="py-2.5 px-3 font-semibold">Type</th>
                              <th className="py-2.5 px-3 font-semibold text-right">Amount</th>
                              <th className="py-2.5 px-4 font-semibold text-right">
                                Balance After
                              </th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-hairline">
                            {data.walletLedger.map((entry) => (
                              <tr key={entry.id}>
                                <td className="py-3 px-4">
                                  <div className="font-medium text-ink">{entry.description}</div>
                                  <div className="mt-0.5 text-[11px] text-muted font-mono">
                                    {entry.reference} · {entry.createdAt}
                                  </div>
                                </td>
                                <td className="py-3 px-3 capitalize text-secondary whitespace-nowrap">
                                  {entry.entryType.replace(/_/g, ' ')}
                                </td>
                                <td
                                  className={`py-3 px-3 text-right font-mono font-semibold tabular-nums whitespace-nowrap ${
                                    entry.direction === 'credit'
                                      ? 'text-deep-teal dark:text-fresh-mint'
                                      : entry.direction === 'debit'
                                        ? 'text-apricot-ink'
                                        : 'text-muted'
                                  }`}
                                >
                                  {entry.direction === 'credit'
                                    ? '+'
                                    : entry.direction === 'debit'
                                      ? '−'
                                      : ''}
                                  {formatMoneyMinor(entry.amountMinor, entry.currency, entry.minorUnits)}
                                </td>
                                <td className="py-3 px-4 text-right font-mono tabular-nums text-ink whitespace-nowrap">
                                  {formatMoneyMinor(
                                    entry.balanceAfterMinor,
                                    entry.currency,
                                    entry.minorUnits,
                                  )}
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    </div>
                  )}

                  {/* Book Token Ledger */}
                  {(activityFilter === 'all' || activityFilter === 'tokens') && (
                    <div className="space-y-2.5">
                      <h3 className="font-serif text-lg font-semibold text-ink">
                        Book Token Ledger
                      </h3>
                      {data.tokenLedger.length === 0 ? (
                        <div className="p-6 rounded-lg bg-card border border-hairline text-xs text-secondary">
                          No Book Token movements yet.
                        </div>
                      ) : (
                        <div className="overflow-x-auto rounded-lg border border-hairline bg-card">
                          <table className="w-full text-left text-xs">
                            <thead className="bg-elevated border-b border-hairline text-muted">
                              <tr>
                                <th className="py-2.5 px-4 font-semibold">Event &amp; Reference</th>
                                <th className="py-2.5 px-3 font-semibold">Pool</th>
                                <th className="py-2.5 px-3 font-semibold text-right">Delta</th>
                                <th className="py-2.5 px-4 font-semibold text-right">
                                  Action / Balance
                                </th>
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-hairline">
                              {data.tokenLedger.map((entry) => (
                                <tr key={entry.id}>
                                  <td className="py-3 px-4">
                                    <div className="font-medium text-ink">{entry.description}</div>
                                    <div className="mt-0.5 text-[11px] text-muted font-mono">
                                      {entry.reference} · {entry.createdAt}
                                    </div>
                                  </td>
                                  <td className="py-3 px-3 capitalize text-secondary whitespace-nowrap">
                                    {entry.tokenPool}
                                  </td>
                                  <td
                                    className={`py-3 px-3 text-right font-mono font-semibold tabular-nums whitespace-nowrap ${
                                      entry.totalTokensDelta >= 0
                                        ? 'text-deep-teal dark:text-fresh-mint'
                                        : 'text-apricot-ink'
                                    }`}
                                  >
                                    {entry.totalTokensDelta >= 0 ? '+' : ''}
                                    {entry.totalTokensDelta}
                                  </td>
                                  <td className="py-3 px-4 text-right whitespace-nowrap">
                                    <div className="font-mono text-ink tabular-nums">
                                      {entry.purchasedBalanceAfter + entry.promoBalanceAfter} total
                                    </div>
                                    <div className="text-[10px] text-muted tabular-nums">
                                      {entry.purchasedBalanceAfter} purch · {entry.promoBalanceAfter}{' '}
                                      promo
                                    </div>
                                    {entry.entryType === 'token_purchase_credit' && (
                                      <button
                                        type="button"
                                        onClick={() => {
                                          setRefundDraft({
                                            scope: 'token_purchase',
                                            targetId: entry.id,
                                            label: `Token purchase ${entry.reference} (+${entry.purchasedTokensDelta} Tokens)`,
                                          });
                                          setRefundReason('');
                                        }}
                                        className="mt-1 text-[11px] text-secondary hover:text-ink underline underline-offset-2 cursor-pointer"
                                      >
                                        Request refund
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

                  {/* Refund Records */}
                  {(activityFilter === 'all' || activityFilter === 'refunds') && (
                    <div className="space-y-2.5">
                      <h3 className="font-serif text-lg font-semibold text-ink">
                        Refund &amp; Reversal Requests
                      </h3>
                      {data.refunds.length === 0 ? (
                        <div className="p-6 rounded-lg bg-card border border-hairline text-xs text-secondary">
                          No wallet or token refund requests submitted.
                        </div>
                      ) : (
                        <div className="space-y-2.5">
                          {data.refunds.map((ref) => (
                            <div
                              key={ref.id}
                              className="p-4 rounded-lg bg-card border border-hairline flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs"
                            >
                              <div className="space-y-1">
                                <div className="flex flex-wrap items-center gap-2">
                                  <span className="font-mono font-semibold text-ink">
                                    {ref.reference}
                                  </span>
                                  <span className="capitalize text-secondary">
                                    {ref.refundScope.replace('_', ' ')}
                                  </span>
                                  <span aria-hidden="true">·</span>
                                  <span className="capitalize font-semibold text-violet-ink">
                                    {ref.status.replace('_', ' ')}
                                  </span>
                                </div>
                                <div className="text-secondary">{ref.reason}</div>
                                <div className="text-[11px] text-muted">
                                  Policy: {ref.policyApplied}
                                  {ref.tokensAlreadySpent > 0
                                    ? ` · ${ref.tokensAlreadySpent} tokens already spent`
                                    : ''}
                                  {ref.adminNote ? ` · Admin: ${ref.adminNote}` : ''}
                                </div>
                              </div>
                              <div className="font-mono font-semibold text-ink tabular-nums shrink-0">
                                {ref.amountMinor > 0
                                  ? formatMoneyMinor(ref.amountMinor, ref.currency, ref.minorUnits)
                                  : `${Math.abs(ref.purchasedTokensDelta + ref.promoTokensDelta)} Tokens`}
                              </div>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  )}
                </section>
              )}

              {/* Non-deposit / Platform Terms Disclosure */}
              <footer className="p-4 rounded-lg bg-elevated/50 border border-hairline flex items-start gap-2.5 text-[11px] text-muted leading-relaxed">
                <Info className="w-4 h-4 shrink-0 mt-0.5 text-secondary" />
                <p>
                  Your Reader Wallet and Book Tokens are prepaid in-platform reading instruments for
                  unlocking publications on Future Garden. They are not bank deposits, savings
                  accounts, securities, or transferable peer-to-peer currencies, and Book Tokens
                  cannot be cashed out or sent to other accounts.
                </p>
              </footer>
            </>
          )
        )}
      </div>

      {/* Purchase Confirmation Modal */}
      {confirmTarget && wallet && market && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="confirm-token-purchase-title"
          className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4"
        >
          <div className="w-full max-w-md rounded-xl bg-card border border-border-strong p-6 space-y-5 shadow-xl">
            <div className="space-y-1">
              <div className="flex items-center gap-2 text-xs font-semibold text-deep-teal dark:text-fresh-mint">
                <Sparkles className="w-4 h-4" />
                <span>Confirm Book Token Purchase</span>
              </div>
              <h2
                id="confirm-token-purchase-title"
                className="font-serif text-xl font-semibold text-ink"
              >
                {confirmTarget.kind === 'package'
                  ? `${confirmTarget.pkg.name} Package`
                  : `${confirmTarget.quantity.toLocaleString()} Custom Book Tokens`}
              </h2>
            </div>

            <div className="p-4 rounded-lg bg-elevated border border-hairline space-y-2 text-xs">
              <div className="flex justify-between">
                <span className="text-secondary">Purchased tokens</span>
                <span className="font-mono font-semibold text-ink tabular-nums">
                  {confirmTarget.kind === 'package'
                    ? confirmTarget.pkg.tokenQuantity.toLocaleString()
                    : confirmTarget.quantity.toLocaleString()}
                </span>
              </div>
              {confirmTarget.kind === 'package' && confirmTarget.pkg.bonusTokens > 0 && (
                <div className="flex justify-between">
                  <span className="text-secondary">Promotional bonus tokens</span>
                  <span className="font-mono font-semibold text-violet-ink tabular-nums">
                    +{confirmTarget.pkg.bonusTokens.toLocaleString()}
                  </span>
                </div>
              )}
              <div className="flex justify-between pt-2 border-t border-hairline">
                <span className="text-secondary">Deducted from wallet</span>
                <span className="font-mono font-semibold text-ink tabular-nums">
                  {formatMoneyMinor(
                    confirmTarget.kind === 'package'
                      ? confirmTarget.pkg.priceMinor
                      : confirmTarget.priceMinor,
                    market.currency,
                    market.minorUnits,
                  )}
                </span>
              </div>
              <div className="flex justify-between text-[11px] text-muted">
                <span>Remaining monetary balance</span>
                <span className="font-mono tabular-nums">
                  {formatMoneyMinor(
                    Math.max(
                      0,
                      wallet.walletBalanceMinor -
                        (confirmTarget.kind === 'package'
                          ? confirmTarget.pkg.priceMinor
                          : confirmTarget.priceMinor),
                    ),
                    market.currency,
                    market.minorUnits,
                  )}
                </span>
              </div>
            </div>

            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                disabled={buyingTokens}
                onClick={() => setConfirmTarget(null)}
                className="px-4 py-2 rounded-md border border-hairline text-xs font-medium text-secondary hover:text-ink cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={buyingTokens}
                onClick={handleConfirmTokenPurchase}
                className="px-4 py-2 rounded-md bg-cta text-cta-fg text-xs font-semibold inline-flex items-center gap-1.5 hover:opacity-90 cursor-pointer disabled:opacity-60"
              >
                {buyingTokens ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <CheckCircle2 className="w-3.5 h-3.5" />
                )}
                <span>{buyingTokens ? 'Processing...' : 'Confirm purchase'}</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </AppShell>
  );
}
