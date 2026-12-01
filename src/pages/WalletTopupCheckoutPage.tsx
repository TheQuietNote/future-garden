import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  Coins,
  CreditCard,
  Loader2,
  RefreshCw,
  ShieldCheck,
  Wallet as WalletIcon,
  XCircle,
} from 'lucide-react';
import { AppShell } from '../components/AppShell';
import { usePlatform } from '../context/PlatformContext';
import { apiRequest } from '../lib/api';
import { formatMoneyMinor, WalletTopupTransactionItem } from '../types/domain';

interface WalletTopupCheckoutPageProps {
  txRef?: string;
}

interface TopupVerifyResponse {
  topupId: string;
  txRef: string;
  status: string;
  credited: boolean;
  walletBalanceMinor: number;
  currency: string;
  minorUnits: number;
  failureReason: string | null;
  alreadyFinalized: boolean;
}

export function WalletTopupCheckoutPage({ txRef }: WalletTopupCheckoutPageProps) {
  const { currentUser, authLoading, navigate, refreshWalletSummary, showToast } = usePlatform();

  const [topup, setTopup] = useState<WalletTopupTransactionItem | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [verifying, setVerifying] = useState(false);
  const [autoVerifiedOnce, setAutoVerifiedOnce] = useState(false);

  const redirectParams = useMemo(() => {
    const hashQuery = window.location.hash.includes('?')
      ? window.location.hash.slice(window.location.hash.indexOf('?'))
      : '';
    const params = new URLSearchParams(hashQuery || window.location.search);
    return {
      reference: params.get('reference') || params.get('trxref'),
      status: params.get('status'),
    };
  }, []);

  const loadTopup = useCallback(async () => {
    if (!txRef || !currentUser) return;
    setLoading(true);
    setError(null);
    try {
      const res = await apiRequest<{ topup: WalletTopupTransactionItem }>(
        `/api/wallet/topups/${encodeURIComponent(txRef)}`,
        { requireToken: true },
      );
      setTopup(res.topup);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load wallet top-up session.');
    } finally {
      setLoading(false);
    }
  }, [currentUser, txRef]);

  useEffect(() => {
    if (!authLoading && currentUser && txRef) {
      loadTopup();
    } else if (!authLoading && !currentUser) {
      setLoading(false);
    }
  }, [authLoading, currentUser, loadTopup, txRef]);

  const runVerify = useCallback(
    async (simulatedOutcome?: 'successful' | 'failed' | 'cancelled' | 'abandoned') => {
      if (!txRef) return;
      setVerifying(true);
      setError(null);
      try {
        const res = await apiRequest<TopupVerifyResponse>('/api/wallet/topups/verify', {
          method: 'POST',
          body: {
            txRef,
            simulatedOutcome,
          },
          requireToken: true,
        });
        await Promise.all([loadTopup(), refreshWalletSummary()]);
        if (res.credited) {
          showToast(
            res.alreadyFinalized
              ? 'Wallet top-up already verified and credited'
              : 'Wallet top-up verified and credited',
          );
        } else {
          showToast(res.failureReason || `Top-up status: ${res.status}`);
        }
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Wallet top-up verification failed.';
        setError(msg);
        showToast(msg);
      } finally {
        setVerifying(false);
      }
    },
    [loadTopup, refreshWalletSummary, showToast, txRef],
  );

  // Auto-verify upon returning from Paystack hosted checkout with reference/trxref
  useEffect(() => {
    if (
      !autoVerifiedOnce &&
      topup &&
      topup.status === 'pending' &&
      topup.apiConfigured &&
      (redirectParams.reference || redirectParams.status)
    ) {
      setAutoVerifiedOnce(true);
      runVerify();
    }
  }, [autoVerifiedOnce, redirectParams.reference, redirectParams.status, runVerify, topup]);

  if (!authLoading && !currentUser) {
    return (
      <AppShell>
        <div className="max-w-lg mx-auto py-16 text-center space-y-4">
          <h1 className="font-serif text-2xl font-semibold text-ink">
            Sign in to verify wallet top-up
          </h1>
          <p className="text-sm text-secondary">
            Wallet funding sessions are tied to your reader account.
          </p>
          <button
            type="button"
            onClick={() => navigate('auth')}
            className="px-5 py-2.5 rounded-md bg-cta text-cta-fg text-sm font-semibold cursor-pointer"
          >
            Sign in
          </button>
        </div>
      </AppShell>
    );
  }

  return (
    <AppShell>
      <div className="max-w-2xl mx-auto py-4 space-y-6">
        <div className="flex items-center justify-between gap-3">
          <button
            type="button"
            onClick={() => navigate('wallet')}
            className="inline-flex items-center gap-1.5 text-xs font-medium text-secondary hover:text-ink cursor-pointer"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>Back to Wallet</span>
          </button>

          {topup && (
            <span className="font-mono text-[11px] font-medium text-violet-ink">
              {topup.isTest ? 'Test Mode · Paystack Sandbox' : 'Live Payment'}
            </span>
          )}
        </div>

        {loading ? (
          <div className="p-10 rounded-xl bg-card border border-hairline flex flex-col items-center justify-center gap-3">
            <Loader2 className="w-6 h-6 animate-spin text-secondary" />
            <p className="text-sm text-secondary">Loading wallet top-up session...</p>
          </div>
        ) : error && !topup ? (
          <div className="p-8 rounded-xl bg-card border border-hairline text-center space-y-4">
            <XCircle className="w-8 h-8 mx-auto text-apricot-ink" />
            <h1 className="font-serif text-xl font-semibold text-ink">Top-up session unavailable</h1>
            <p className="text-sm text-secondary">{error}</p>
            <button
              type="button"
              onClick={() => navigate('wallet')}
              className="px-4 py-2 rounded-md bg-cta text-cta-fg text-xs font-semibold cursor-pointer"
            >
              Return to Wallet
            </button>
          </div>
        ) : (
          topup && (
            <div className="rounded-xl bg-card border border-border-strong overflow-hidden">
              {/* Header */}
              <div className="p-6 sm:p-8 border-b border-hairline bg-elevated/60 space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted">
                  <span className="inline-flex items-center gap-1.5 font-medium text-secondary">
                    <CreditCard className="w-3.5 h-3.5" />
                    <span>
                      {topup.providerDisplayName || 'Paystack'} Wallet Top-Up ·{' '}
                      {topup.countryName || topup.countryCode}
                    </span>
                  </span>
                  <span className="font-mono text-[11px]">{topup.txRef}</span>
                </div>
                <h1 className="font-serif text-2xl sm:text-3xl font-semibold text-ink">
                  Add Funds to Reader Wallet
                </h1>
                <div className="pt-2 flex flex-wrap items-baseline justify-between gap-2">
                  <div className="font-mono text-2xl font-semibold text-ink tabular-nums">
                    {formatMoneyMinor(topup.amountMinor, topup.currency, topup.minorUnits)}
                  </div>
                  <div className="text-xs text-secondary capitalize">
                    Method: {topup.paymentMethod.replace('_', ' ')}
                  </div>
                </div>
              </div>

              {/* Body */}
              <div className="p-6 sm:p-8 space-y-6">
                {error && (
                  <div className="p-3.5 rounded-lg bg-elevated border border-apricot/60 text-xs text-ink">
                    {error}
                  </div>
                )}

                {topup.status === 'successful' && (
                  <div className="space-y-5">
                    <div className="p-5 rounded-lg bg-highlight/60 border border-border-strong flex items-start gap-3.5">
                      <CheckCircle2 className="w-6 h-6 text-deep-teal dark:text-fresh-mint shrink-0 mt-0.5" />
                      <div className="space-y-1">
                        <h2 className="text-base font-semibold text-ink">
                          Wallet Top-Up Verified &amp; Credited
                        </h2>
                        <p className="text-sm text-secondary leading-relaxed">
                          Your payment was verified server-side and{' '}
                          <strong className="text-ink font-mono">
                            {formatMoneyMinor(topup.amountMinor, topup.currency, topup.minorUnits)}
                          </strong>{' '}
                          has been added to your monetary wallet balance. You can now buy Book
                          Tokens to unlock chapters and books.
                        </p>
                        {topup.verifiedAt && (
                          <div className="text-xs text-muted pt-1">
                            Verified {topup.verifiedAt} · Source:{' '}
                            {topup.verificationSource ?? 'server'}
                          </div>
                        )}
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-3">
                      <button
                        type="button"
                        onClick={() => navigate('wallet')}
                        className="px-5 py-2.5 rounded-lg bg-cta text-cta-fg text-sm font-semibold inline-flex items-center gap-2 hover:opacity-90 cursor-pointer"
                      >
                        <Coins className="w-4 h-4" />
                        <span>Go to Wallet &amp; Buy Book Tokens</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => navigate('discover')}
                        className="px-4 py-2.5 rounded-lg border border-border-strong text-sm font-medium text-ink hover:bg-subtle cursor-pointer"
                      >
                        Browse publications
                      </button>
                    </div>
                  </div>
                )}

                {topup.status === 'pending' && (
                  <div className="space-y-6">
                    {topup.isTest && (
                      <div className="p-4 rounded-lg bg-elevated border border-hairline flex items-start gap-3 text-xs text-secondary leading-relaxed">
                        <AlertTriangle className="w-4 h-4 text-violet-ink shrink-0 mt-0.5" />
                        <div>
                          <span className="font-semibold text-ink">Test Mode Active:</span> No real
                          money is charged.{' '}
                          {topup.apiConfigured
                            ? `Complete payment on ${topup.providerDisplayName || 'Paystack'} Test Mode and return here for server-side verification.`
                            : 'PAYSTACK_SECRET_KEY is not configured in server secrets, so you can exercise every real server-side verification path below.'}
                        </div>
                      </div>
                    )}

                    {topup.apiConfigured ? (
                      <div className="space-y-3">
                        {topup.checkoutUrl && /^https?:\/\//i.test(topup.checkoutUrl) && (
                          <button
                            type="button"
                            onClick={() => window.location.assign(topup.checkoutUrl!)}
                            className="w-full py-3 rounded-lg bg-cta text-cta-fg text-sm font-semibold hover:opacity-90 cursor-pointer"
                          >
                            Continue to {topup.providerDisplayName || 'Paystack'} Payment
                          </button>
                        )}
                        <button
                          type="button"
                          disabled={verifying}
                          onClick={() => runVerify()}
                          className="w-full py-2.5 rounded-lg border border-border-strong text-xs font-semibold text-ink hover:bg-subtle inline-flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60"
                        >
                          <RefreshCw className={`w-3.5 h-3.5 ${verifying ? 'animate-spin' : ''}`} />
                          <span>
                            {verifying
                              ? 'Verifying with Paystack...'
                              : 'Already paid? Verify wallet top-up server-side'}
                          </span>
                        </button>
                      </div>
                    ) : (
                      <div className="space-y-3">
                        <div className="text-xs font-semibold text-ink">
                          Paystack Test-Mode Verification Actions
                        </div>
                        <button
                          type="button"
                          disabled={verifying}
                          onClick={() => runVerify('successful')}
                          className="w-full py-3 rounded-lg bg-cta text-cta-fg text-sm font-semibold inline-flex items-center justify-center gap-2 hover:opacity-90 cursor-pointer disabled:opacity-60"
                        >
                          {verifying ? (
                            <Loader2 className="w-4 h-4 animate-spin" />
                          ) : (
                            <ShieldCheck className="w-4 h-4" />
                          )}
                          <span>
                            Complete Test Top-Up ·{' '}
                            {formatMoneyMinor(topup.amountMinor, topup.currency, topup.minorUnits)}
                          </span>
                        </button>

                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                          <button
                            type="button"
                            disabled={verifying}
                            onClick={() => runVerify('failed')}
                            className="py-2 px-3 rounded-md border border-hairline text-xs font-medium text-secondary hover:text-ink hover:bg-subtle cursor-pointer disabled:opacity-60"
                          >
                            Simulate Failed Payment
                          </button>
                          <button
                            type="button"
                            disabled={verifying}
                            onClick={() => runVerify('cancelled')}
                            className="py-2 px-3 rounded-md border border-hairline text-xs font-medium text-secondary hover:text-ink hover:bg-subtle cursor-pointer disabled:opacity-60"
                          >
                            Cancel Top-Up
                          </button>
                          <button
                            type="button"
                            disabled={verifying}
                            onClick={() => runVerify('abandoned')}
                            className="py-2 px-3 rounded-md border border-hairline text-xs font-medium text-secondary hover:text-ink hover:bg-subtle cursor-pointer disabled:opacity-60"
                          >
                            Simulate Abandoned
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                )}

                {(topup.status === 'failed' ||
                  topup.status === 'cancelled' ||
                  topup.status === 'abandoned' ||
                  topup.status === 'refunded' ||
                  topup.status === 'disputed') && (
                  <div className="space-y-5">
                    <div className="p-5 rounded-lg bg-elevated border border-hairline flex items-start gap-3.5">
                      <XCircle className="w-6 h-6 text-apricot-ink shrink-0 mt-0.5" />
                      <div className="space-y-1">
                        <h2 className="text-base font-semibold text-ink capitalize">
                          Wallet Top-Up {topup.status}
                        </h2>
                        <p className="text-sm text-secondary leading-relaxed">
                          {topup.failureReason ||
                            'This payment was not completed, so no funds were credited to your wallet.'}
                        </p>
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={() => navigate('wallet')}
                      className="px-5 py-2.5 rounded-lg bg-cta text-cta-fg text-sm font-semibold inline-flex items-center gap-2 hover:opacity-90 cursor-pointer"
                    >
                      <WalletIcon className="w-4 h-4" />
                      <span>Return to Wallet to try again</span>
                    </button>
                  </div>
                )}

                <div className="pt-4 border-t border-hairline flex items-center gap-2 text-[11px] text-muted">
                  <ShieldCheck className="w-3.5 h-3.5 shrink-0" />
                  <span>
                    Wallet balances are credited exclusively after server-side payment verification
                    confirms exact reference, currency, and amount.
                  </span>
                </div>
              </div>
            </div>
          )
        )}
      </div>
    </AppShell>
  );
}
