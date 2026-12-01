import { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  ExternalLink,
  FlaskConical,
  RefreshCw,
  ShieldCheck,
  XCircle,
} from 'lucide-react';
import { AppShell } from '../components/AppShell';
import { usePlatform } from '../context/PlatformContext';
import { apiRequest } from '../lib/api';
import {
  CountryPaymentConfigItem,
  formatMoneyMinor,
  PaymentEnvironment,
  PaymentProviderConfigItem,
  PaymentTransactionStatus,
} from '../types/domain';

interface VaultCheckoutPageProps {
  txRef?: string;
}

interface VaultCheckoutSummaryResponse {
  transaction: {
    id: string;
    txRef: string;
    campaignId: string;
    campaignSlug: string;
    campaignTitle: string;
    providerCode: string;
    environment: PaymentEnvironment;
    isTest: boolean;
    countryCode: string;
    currency: string;
    minorUnits: number;
    grossAmountMinor: number;
    processingFeeMinor: number;
    platformCommissionMinor: number;
    netCampaignMinor: number;
    isAnonymous: boolean;
    publicDisplayName: string;
    supporterMessage: string | null;
    rewardTitle: string | null;
    status: PaymentTransactionStatus;
    checkoutUrl: string | null;
    failureReason: string | null;
    verifiedAt: string | null;
    createdAt: string;
  };
  provider: PaymentProviderConfigItem;
  market: CountryPaymentConfigItem | null;
}

export function VaultCheckoutPage({ txRef }: VaultCheckoutPageProps) {
  const { currentUser, authLoading, navigate, showToast } = usePlatform();

  const [data, setData] = useState<VaultCheckoutSummaryResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [verifying, setVerifying] = useState(false);

  const loadSummary = useCallback(async () => {
    if (!txRef) {
      setError('Missing contribution reference.');
      setLoading(false);
      return;
    }
    if (!currentUser) {
      setLoading(false);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const res = await apiRequest<VaultCheckoutSummaryResponse>(
        `/api/vault/checkout/${encodeURIComponent(txRef)}`,
        { requireToken: true },
      );
      setData(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load contribution checkout.');
    } finally {
      setLoading(false);
    }
  }, [txRef, currentUser]);

  useEffect(() => {
    if (!authLoading) {
      loadSummary();
    }
  }, [authLoading, loadSummary]);

  const handleVerify = async (
    simulatedOutcome?: 'successful' | 'failed' | 'cancelled' | 'abandoned',
  ) => {
    if (!txRef) return;
    setVerifying(true);
    setError(null);
    try {
      const res = await apiRequest<{
        status: PaymentTransactionStatus;
        alreadyFinalized: boolean;
        campaignSlug: string;
        failureReason: string | null;
      }>('/api/vault/checkout/verify', {
        method: 'POST',
        requireToken: true,
        body: { txRef, simulatedOutcome },
      });

      await loadSummary();
      if (res.status === 'successful') {
        showToast('Contribution verified and added to campaign totals');
      } else {
        showToast(res.failureReason || `Payment status: ${res.status}`);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Verification failed.');
    } finally {
      setVerifying(false);
    }
  };

  if (!authLoading && !currentUser) {
    return (
      <AppShell>
        <div className="py-16 text-center space-y-4">
          <h1 className="font-serif text-2xl font-semibold text-ink">Sign in to complete support</h1>
          <button
            type="button"
            onClick={() => navigate('auth')}
            className="px-5 py-2.5 rounded-lg bg-cta text-cta-fg text-sm font-semibold cursor-pointer"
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
        <button
          type="button"
          onClick={() =>
            data?.transaction.campaignSlug
              ? navigate('vault', data.transaction.campaignSlug)
              : navigate('vault')
          }
          className="inline-flex items-center gap-1.5 text-xs font-medium text-secondary hover:text-ink cursor-pointer"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>Back to campaign</span>
        </button>

        {loading ? (
          <div className="h-64 rounded-xl bg-elevated animate-pulse" />
        ) : error && !data ? (
          <div className="p-6 rounded-xl bg-card border border-hairline text-center space-y-3">
            <p className="text-sm text-secondary">{error}</p>
            <button
              type="button"
              onClick={() => navigate('vault')}
              className="px-4 py-2 rounded-lg bg-cta text-cta-fg text-xs font-semibold cursor-pointer"
            >
              Return to Book Vault
            </button>
          </div>
        ) : data ? (
          <div className="rounded-xl bg-card border border-hairline overflow-hidden">
            {/* Environment Header */}
            <div className="px-6 py-4 bg-elevated/80 border-b border-hairline flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-xs font-semibold text-ink">
                {data.transaction.isTest ? (
                  <>
                    <FlaskConical className="w-4 h-4 text-violet-ink" />
                    <span>Paystack Test Mode · Book Vault Contribution</span>
                  </>
                ) : (
                  <>
                    <ShieldCheck className="w-4 h-4 text-deep-teal dark:text-fresh-mint" />
                    <span>Paystack Live Checkout · Book Vault Contribution</span>
                  </>
                )}
              </div>
              <span className="font-mono text-[11px] text-muted">{data.transaction.txRef}</span>
            </div>

            <div className="p-6 space-y-6">
              <div>
                <div className="text-[11px] font-mono uppercase tracking-wider text-muted">
                  Supporting Publishing Campaign
                </div>
                <h1 className="mt-1 font-serif text-2xl font-semibold text-ink">
                  {data.transaction.campaignTitle}
                </h1>
                <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-secondary">
                  <span>
                    Acknowledgement:{' '}
                    <strong className="text-ink">
                      {data.transaction.isAnonymous
                        ? 'Anonymous Supporter'
                        : data.transaction.publicDisplayName}
                    </strong>
                  </span>
                  {data.transaction.rewardTitle && (
                    <span>· Recognition: {data.transaction.rewardTitle}</span>
                  )}
                </div>
              </div>

              {/* Transparent Financial Breakdown */}
              <div className="p-4 rounded-lg bg-canvas border border-hairline space-y-2 text-xs">
                <div className="flex justify-between">
                  <span className="text-secondary">Your Contribution</span>
                  <span className="font-mono text-base font-semibold text-ink tabular-nums">
                    {formatMoneyMinor(
                      data.transaction.grossAmountMinor,
                      data.transaction.currency,
                      data.transaction.minorUnits,
                    )}
                  </span>
                </div>
                <div className="flex justify-between text-muted">
                  <span>Estimated Paystack Processing Fee</span>
                  <span className="font-mono tabular-nums">
                    {formatMoneyMinor(
                      data.transaction.processingFeeMinor,
                      data.transaction.currency,
                      data.transaction.minorUnits,
                    )}
                  </span>
                </div>
                <div className="flex justify-between text-muted">
                  <span>Platform Commission</span>
                  <span className="font-mono tabular-nums">
                    {formatMoneyMinor(
                      data.transaction.platformCommissionMinor,
                      data.transaction.currency,
                      data.transaction.minorUnits,
                    )}
                  </span>
                </div>
                <div className="pt-2 border-t border-hairline flex justify-between font-medium text-ink">
                  <span>Estimated Net Campaign Funds</span>
                  <span className="font-mono tabular-nums">
                    {formatMoneyMinor(
                      data.transaction.netCampaignMinor,
                      data.transaction.currency,
                      data.transaction.minorUnits,
                    )}
                  </span>
                </div>
              </div>

              {error && (
                <div className="p-3 rounded-lg bg-elevated border border-border-strong text-xs text-ink">
                  {error}
                </div>
              )}

              {/* Current Status Panel */}
              {data.transaction.status === 'successful' ? (
                <div className="p-5 rounded-xl bg-highlight/40 border border-border-strong space-y-4">
                  <div className="flex items-start gap-3">
                    <CheckCircle2 className="w-5 h-5 text-deep-teal dark:text-fresh-mint shrink-0 mt-0.5" />
                    <div>
                      <h2 className="text-sm font-semibold text-ink">
                        Contribution Verified &amp; Recorded
                      </h2>
                      <p className="mt-1 text-xs text-secondary leading-relaxed">
                        Your verified contribution has been added to the campaign’s funding total
                        and logged in your Library.
                      </p>
                    </div>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={() => navigate('vault', data.transaction.campaignSlug)}
                      className="px-4 py-2 rounded-lg bg-cta text-cta-fg text-xs font-semibold cursor-pointer"
                    >
                      View Campaign Progress
                    </button>
                    <button
                      type="button"
                      onClick={() => navigate('library')}
                      className="px-4 py-2 rounded-lg border border-hairline bg-card text-xs font-semibold text-ink hover:bg-subtle cursor-pointer"
                    >
                      View in Your Library
                    </button>
                  </div>
                </div>
              ) : data.transaction.status === 'failed' ||
                data.transaction.status === 'cancelled' ||
                data.transaction.status === 'abandoned' ? (
                <div className="p-5 rounded-xl bg-elevated border border-hairline space-y-3">
                  <div className="flex items-start gap-3">
                    <XCircle className="w-5 h-5 text-apricot-ink shrink-0 mt-0.5" />
                    <div>
                      <h2 className="text-sm font-semibold text-ink capitalize">
                        Contribution {data.transaction.status}
                      </h2>
                      <p className="mt-1 text-xs text-secondary">
                        {data.transaction.failureReason ||
                          'No contribution was counted toward the campaign.'}
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => navigate('vault', data.transaction.campaignSlug)}
                    className="px-4 py-2 rounded-lg bg-cta text-cta-fg text-xs font-semibold cursor-pointer"
                  >
                    Return to Campaign
                  </button>
                </div>
              ) : (
                <div className="space-y-4">
                  {data.provider.apiConfigured &&
                  data.transaction.checkoutUrl?.startsWith('http') ? (
                    <div className="space-y-3">
                      <a
                        href={data.transaction.checkoutUrl}
                        className="w-full py-3 px-4 rounded-lg bg-cta text-cta-fg text-sm font-semibold inline-flex items-center justify-center gap-2 hover:opacity-90"
                      >
                        <span>Continue to Paystack Hosted Checkout</span>
                        <ExternalLink className="w-4 h-4" />
                      </a>
                      <button
                        type="button"
                        disabled={verifying}
                        onClick={() => handleVerify()}
                        className="w-full py-2.5 px-4 rounded-lg border border-border-strong text-xs font-semibold text-ink hover:bg-subtle inline-flex items-center justify-center gap-2 cursor-pointer"
                      >
                        <RefreshCw className={`w-3.5 h-3.5 ${verifying ? 'animate-spin' : ''}`} />
                        <span>
                          {verifying
                            ? 'Verifying with Paystack...'
                            : 'I completed payment — Verify with Paystack'}
                        </span>
                      </button>
                    </div>
                  ) : (
                    <div className="p-5 rounded-xl bg-elevated border border-hairline space-y-4">
                      <div className="flex items-start gap-2.5 text-xs text-secondary">
                        <AlertTriangle className="w-4 h-4 text-violet-ink shrink-0 mt-0.5" />
                        <div>
                          <strong className="text-ink">Paystack Test-Mode Simulator</strong>
                          <p className="mt-0.5">
                            No real money is charged in Test Mode. Simulate a verified Paystack
                            callback outcome below to test end-to-end Book Vault accounting and
                            notifications.
                          </p>
                        </div>
                      </div>
                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                        <button
                          type="button"
                          disabled={verifying}
                          onClick={() => handleVerify('successful')}
                          className="py-2.5 px-3 rounded-lg bg-cta text-cta-fg text-xs font-semibold cursor-pointer disabled:opacity-60"
                        >
                          {verifying ? 'Verifying...' : 'Simulate Success'}
                        </button>
                        <button
                          type="button"
                          disabled={verifying}
                          onClick={() => handleVerify('failed')}
                          className="py-2.5 px-3 rounded-lg border border-hairline bg-card text-xs font-semibold text-ink hover:bg-subtle cursor-pointer disabled:opacity-60"
                        >
                          Simulate Decline
                        </button>
                        <button
                          type="button"
                          disabled={verifying}
                          onClick={() => handleVerify('cancelled')}
                          className="py-2.5 px-3 rounded-lg border border-hairline bg-card text-xs font-medium text-secondary hover:text-ink cursor-pointer disabled:opacity-60"
                        >
                          Cancel Checkout
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              )}

              <p className="text-[11px] text-muted leading-relaxed pt-2 border-t border-hairline">
                Contributions are verified server-side before being counted toward campaign totals.
                Book Vault contributions support publishing projects and are not equity, loans, or
                stored-value wallets.
              </p>
            </div>
          </div>
        ) : null}
      </div>
    </AppShell>
  );
}
