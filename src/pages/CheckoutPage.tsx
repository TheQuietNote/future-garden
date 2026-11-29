import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  BookOpen,
  CheckCircle2,
  CreditCard,
  Loader2,
  Receipt,
  RefreshCw,
  ShieldCheck,
  XCircle,
} from 'lucide-react';
import { AppShell } from '../components/AppShell';
import { usePlatform } from '../context/PlatformContext';
import { apiRequest } from '../lib/api';
import { formatMoneyMinor, PaymentEnvironment, PaymentTransactionStatus } from '../types/domain';

interface CheckoutPageProps {
  txRef?: string;
}

interface TransactionSummary {
  transactionId: string;
  txRef: string;
  status: PaymentTransactionStatus;
  environment: PaymentEnvironment;
  isTest: boolean;
  currency: string;
  minorUnits: number;
  grossAmountMinor: number;
  countryCode: string;
  countryName: string;
  paymentMethods: string[];
  publicationId: string | null;
  publicationTitle: string;
  publicationSlug: string;
  publicationFormat: string;
  failureReason: string | null;
  verificationSource: string | null;
  verifiedAt: string | null;
  flutterwaveApiConfigured: boolean;
  checkoutUrl: string | null;
}

interface VerifyResponse {
  transactionId: string;
  txRef: string;
  status: PaymentTransactionStatus;
  unlocked: boolean;
  purchaseId: string | null;
  publicationSlug: string | null;
  failureReason: string | null;
  alreadyFinalized: boolean;
}

const METHOD_LABELS: Record<string, string> = {
  card: 'Debit / Credit Card',
  bank_transfer: 'Bank Transfer',
  ussd: 'USSD',
  account: 'Direct Bank Account',
  mobile_money_ghana: 'Ghana Mobile Money (MTN / Telecel / AT)',
  mpesa: 'M-Pesa',
  mobile_money_rwanda: 'Rwanda Mobile Money (MTN / Airtel)',
};

export function CheckoutPage({ txRef }: CheckoutPageProps) {
  const { currentUser, authLoading, navigate, openPublication, refreshDiscover, showToast } =
    usePlatform();

  const [tx, setTx] = useState<TransactionSummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [verifying, setVerifying] = useState(false);
  const [selectedMethod, setSelectedMethod] = useState<string>('card');
  const [autoVerifiedOnce, setAutoVerifiedOnce] = useState(false);

  // Extract optional Flutterwave redirect params from hash or search string
  const redirectParams = useMemo(() => {
    const hashQuery = window.location.hash.includes('?')
      ? window.location.hash.slice(window.location.hash.indexOf('?'))
      : '';
    const params = new URLSearchParams(hashQuery || window.location.search);
    return {
      status: params.get('status'),
      transactionId: params.get('transaction_id'),
    };
  }, []);

  const loadTransaction = useCallback(async () => {
    if (!txRef || !currentUser) return;
    setLoading(true);
    setError(null);
    try {
      const res = await apiRequest<{ transaction: TransactionSummary }>(
        `/api/payments/transactions/${encodeURIComponent(txRef)}`,
        { requireToken: true },
      );
      setTx(res.transaction);
      if (res.transaction.paymentMethods.length > 0) {
        setSelectedMethod(res.transaction.paymentMethods[0]);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load checkout session.');
    } finally {
      setLoading(false);
    }
  }, [currentUser, txRef]);

  useEffect(() => {
    if (!authLoading && currentUser && txRef) {
      loadTransaction();
    } else if (!authLoading && !currentUser) {
      setLoading(false);
    }
  }, [authLoading, currentUser, loadTransaction, txRef]);

  const runServerVerify = useCallback(
    async (opts?: {
      providerTransactionId?: string | null;
      simulatedOutcome?: 'successful' | 'failed' | 'cancelled' | 'abandoned';
    }) => {
      if (!txRef) return;
      setVerifying(true);
      setError(null);
      try {
        const res = await apiRequest<VerifyResponse>('/api/payments/verify', {
          method: 'POST',
          body: {
            txRef,
            providerTransactionId: opts?.providerTransactionId ?? undefined,
            simulatedOutcome: opts?.simulatedOutcome,
          },
          requireToken: true,
        });
        await loadTransaction();
        if (res.unlocked) {
          showToast('Payment verified and publication unlocked');
          refreshDiscover().catch(() => {});
        } else {
          showToast(res.failureReason || `Payment status: ${res.status}`);
        }
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Payment verification failed.';
        setError(msg);
        showToast(msg);
      } finally {
        setVerifying(false);
      }
    },
    [loadTransaction, refreshDiscover, showToast, txRef],
  );

  // Auto-verify upon returning from Flutterwave hosted checkout with transaction_id
  useEffect(() => {
    if (
      !autoVerifiedOnce &&
      tx &&
      tx.status === 'pending' &&
      tx.flutterwaveApiConfigured &&
      (redirectParams.transactionId || redirectParams.status)
    ) {
      setAutoVerifiedOnce(true);
      runServerVerify({ providerTransactionId: redirectParams.transactionId });
    }
  }, [autoVerifiedOnce, redirectParams.status, redirectParams.transactionId, runServerVerify, tx]);

  const handleRetryCheckout = async () => {
    if (!tx?.publicationId) {
      navigate('discover');
      return;
    }
    setVerifying(true);
    try {
      const next = await apiRequest<{
        txRef: string;
        checkoutUrl: string;
        mode: 'flutterwave_hosted' | 'test_simulator';
      }>('/api/payments/checkout', {
        method: 'POST',
        body: { publicationId: tx.publicationId },
        requireToken: true,
      });
      if (next.mode === 'flutterwave_hosted' && /^https?:\/\//i.test(next.checkoutUrl)) {
        window.location.assign(next.checkoutUrl);
      } else {
        navigate('checkout', next.txRef);
      }
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not start a new checkout session.');
    } finally {
      setVerifying(false);
    }
  };

  if (!authLoading && !currentUser) {
    return (
      <AppShell>
        <div className="max-w-lg mx-auto py-16 text-center space-y-4">
          <h1 className="font-serif text-2xl font-semibold text-ink">Sign in to view checkout</h1>
          <p className="text-sm text-secondary">
            Payment sessions and unlocked content are tied to your reader account.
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
        <div className="flex items-center justify-between">
          <button
            type="button"
            onClick={() =>
              tx?.publicationSlug ? openPublication(tx.publicationSlug) : navigate('discover')
            }
            className="inline-flex items-center gap-1.5 text-xs font-medium text-secondary hover:text-ink cursor-pointer"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>Back to publication</span>
          </button>

          {tx && (
            <span className="px-2.5 py-1 rounded-md bg-elevated border border-hairline font-mono text-[11px] font-medium text-violet-ink">
              {tx.isTest ? 'Test Mode · Sandbox' : 'Live Payment'}
            </span>
          )}
        </div>

        {loading ? (
          <div className="p-10 rounded-xl bg-card border border-hairline flex flex-col items-center justify-center gap-3">
            <Loader2 className="w-6 h-6 animate-spin text-secondary" />
            <p className="text-sm text-secondary">Loading checkout session...</p>
          </div>
        ) : error && !tx ? (
          <div className="p-8 rounded-xl bg-card border border-hairline text-center space-y-4">
            <XCircle className="w-8 h-8 mx-auto text-apricot-ink" />
            <h1 className="font-serif text-xl font-semibold text-ink">Checkout unavailable</h1>
            <p className="text-sm text-secondary">{error}</p>
            <button
              type="button"
              onClick={() => navigate('discover')}
              className="px-4 py-2 rounded-md bg-cta text-cta-fg text-xs font-semibold cursor-pointer"
            >
              Return to Discover
            </button>
          </div>
        ) : (
          tx && (
            <div className="rounded-xl bg-card border border-border-strong overflow-hidden">
              {/* Header */}
              <div className="p-6 sm:p-8 border-b border-hairline bg-elevated/60 space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted">
                  <span className="inline-flex items-center gap-1.5 font-medium text-secondary">
                    <CreditCard className="w-3.5 h-3.5" />
                    <span>Flutterwave Checkout · {tx.countryName}</span>
                  </span>
                  <span className="font-mono text-[11px]">{tx.txRef}</span>
                </div>
                <h1 className="font-serif text-2xl sm:text-3xl font-semibold text-ink">
                  {tx.publicationTitle}
                </h1>
                <div className="pt-2 flex flex-wrap items-baseline justify-between gap-2">
                  <div className="font-mono text-2xl font-semibold text-ink tabular-nums">
                    {formatMoneyMinor(tx.grossAmountMinor, tx.currency, tx.minorUnits)}
                  </div>
                  <div className="text-xs text-secondary capitalize">
                    One-time unlock · {tx.publicationFormat}
                  </div>
                </div>
              </div>

              {/* Body by transaction status */}
              <div className="p-6 sm:p-8 space-y-6">
                {error && (
                  <div className="p-3.5 rounded-lg bg-elevated border border-apricot/60 text-xs text-ink">
                    {error}
                  </div>
                )}

                {tx.status === 'successful' && (
                  <div className="space-y-5">
                    <div className="p-5 rounded-lg bg-highlight/60 border border-border-strong flex items-start gap-3.5">
                      <CheckCircle2 className="w-6 h-6 text-deep-teal dark:text-fresh-mint shrink-0 mt-0.5" />
                      <div className="space-y-1">
                        <h2 className="text-base font-semibold text-ink">
                          Payment Verified & Full Access Unlocked
                        </h2>
                        <p className="text-sm text-secondary leading-relaxed">
                          Your transaction was verified server-side and recorded in your account
                          library. Full reading access is now permanently active.
                        </p>
                        {tx.verifiedAt && (
                          <div className="text-xs text-muted pt-1">
                            Verified {tx.verifiedAt} · Source: {tx.verificationSource ?? 'server'}
                          </div>
                        )}
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-3">
                      {tx.publicationSlug && (
                        <button
                          type="button"
                          onClick={() => openPublication(tx.publicationSlug)}
                          className="px-5 py-2.5 rounded-lg bg-cta text-cta-fg text-sm font-semibold inline-flex items-center gap-2 hover:opacity-90 cursor-pointer"
                        >
                          <BookOpen className="w-4 h-4" />
                          <span>Start reading now</span>
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => navigate('library')}
                        className="px-4 py-2.5 rounded-lg border border-border-strong text-sm font-medium text-ink hover:bg-subtle inline-flex items-center gap-2 cursor-pointer"
                      >
                        <Receipt className="w-4 h-4" />
                        <span>View purchase receipt</span>
                      </button>
                    </div>
                  </div>
                )}

                {tx.status === 'pending' && (
                  <div className="space-y-6">
                    {tx.isTest && (
                      <div className="p-4 rounded-lg bg-elevated border border-hairline flex items-start gap-3 text-xs text-secondary leading-relaxed">
                        <AlertTriangle className="w-4 h-4 text-violet-ink shrink-0 mt-0.5" />
                        <div>
                          <span className="font-semibold text-ink">Test Mode Active:</span> No real
                          money is charged.{' '}
                          {tx.flutterwaveApiConfigured
                            ? 'Complete checkout in Flutterwave Sandbox and return here for server-side verification.'
                            : 'Flutterwave API keys are not yet configured in environment secrets, so you can exercise every real server-side verification path below.'}
                        </div>
                      </div>
                    )}

                    {/* Payment method selector */}
                    <div className="space-y-2.5">
                      <div className="text-xs font-semibold text-ink">
                        Local payment methods ({tx.countryName})
                      </div>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                        {tx.paymentMethods.map((method) => (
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

                    {tx.flutterwaveApiConfigured ? (
                      <div className="space-y-3 pt-2 border-t border-hairline">
                        {tx.checkoutUrl && /^https?:\/\//i.test(tx.checkoutUrl) && (
                          <button
                            type="button"
                            onClick={() => window.location.assign(tx.checkoutUrl!)}
                            className="w-full py-3 rounded-lg bg-cta text-cta-fg text-sm font-semibold hover:opacity-90 transition-opacity cursor-pointer"
                          >
                            Continue to Flutterwave Checkout
                          </button>
                        )}
                        <button
                          type="button"
                          disabled={verifying}
                          onClick={() =>
                            runServerVerify({ providerTransactionId: redirectParams.transactionId })
                          }
                          className="w-full py-2.5 rounded-lg border border-border-strong text-xs font-semibold text-ink hover:bg-subtle inline-flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60"
                        >
                          <RefreshCw className={`w-3.5 h-3.5 ${verifying ? 'animate-spin' : ''}`} />
                          <span>
                            {verifying
                              ? 'Verifying with Flutterwave...'
                              : 'Already paid? Verify transaction server-side'}
                          </span>
                        </button>
                      </div>
                    ) : (
                      <div className="space-y-3 pt-2 border-t border-hairline">
                        <div className="text-xs font-semibold text-ink">
                          Flutterwave Sandbox Verification Actions
                        </div>
                        <button
                          type="button"
                          disabled={verifying}
                          onClick={() => runServerVerify({ simulatedOutcome: 'successful' })}
                          className="w-full py-3 rounded-lg bg-cta text-cta-fg text-sm font-semibold inline-flex items-center justify-center gap-2 hover:opacity-90 transition-opacity cursor-pointer disabled:opacity-60"
                        >
                          {verifying ? (
                            <Loader2 className="w-4 h-4 animate-spin" />
                          ) : (
                            <ShieldCheck className="w-4 h-4" />
                          )}
                          <span>
                            Complete Test Payment ·{' '}
                            {formatMoneyMinor(tx.grossAmountMinor, tx.currency, tx.minorUnits)}
                          </span>
                        </button>

                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                          <button
                            type="button"
                            disabled={verifying}
                            onClick={() => runServerVerify({ simulatedOutcome: 'failed' })}
                            className="py-2 px-3 rounded-md border border-hairline text-xs font-medium text-secondary hover:text-ink hover:bg-subtle cursor-pointer disabled:opacity-60"
                          >
                            Simulate Failed
                          </button>
                          <button
                            type="button"
                            disabled={verifying}
                            onClick={() => runServerVerify({ simulatedOutcome: 'cancelled' })}
                            className="py-2 px-3 rounded-md border border-hairline text-xs font-medium text-secondary hover:text-ink hover:bg-subtle cursor-pointer disabled:opacity-60"
                          >
                            Cancel Payment
                          </button>
                          <button
                            type="button"
                            disabled={verifying}
                            onClick={() => runServerVerify({ simulatedOutcome: 'abandoned' })}
                            className="py-2 px-3 rounded-md border border-hairline text-xs font-medium text-secondary hover:text-ink hover:bg-subtle cursor-pointer disabled:opacity-60"
                          >
                            Simulate Abandoned
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                )}

                {(tx.status === 'failed' ||
                  tx.status === 'cancelled' ||
                  tx.status === 'abandoned' ||
                  tx.status === 'refunded' ||
                  tx.status === 'disputed') && (
                  <div className="space-y-5">
                    <div className="p-5 rounded-lg bg-elevated border border-hairline flex items-start gap-3.5">
                      <XCircle className="w-6 h-6 text-apricot-ink shrink-0 mt-0.5" />
                      <div className="space-y-1">
                        <h2 className="text-base font-semibold text-ink capitalize">
                          Payment {tx.status}
                        </h2>
                        <p className="text-sm text-secondary leading-relaxed">
                          {tx.failureReason ||
                            'This payment was not completed, so full access remains locked.'}
                        </p>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-3">
                      <button
                        type="button"
                        disabled={verifying}
                        onClick={handleRetryCheckout}
                        className="px-5 py-2.5 rounded-lg bg-cta text-cta-fg text-sm font-semibold hover:opacity-90 cursor-pointer disabled:opacity-60"
                      >
                        Try payment again
                      </button>
                      {tx.publicationSlug && (
                        <button
                          type="button"
                          onClick={() => openPublication(tx.publicationSlug)}
                          className="px-4 py-2.5 rounded-lg border border-border-strong text-sm font-medium text-ink hover:bg-subtle cursor-pointer"
                        >
                          Back to free preview
                        </button>
                      )}
                    </div>
                  </div>
                )}

                <div className="pt-4 border-t border-hairline flex items-center gap-2 text-[11px] text-muted">
                  <ShieldCheck className="w-3.5 h-3.5 shrink-0" />
                  <span>
                    Content is unlocked exclusively after server-side verification confirms exact
                    reference, currency, and amount.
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
