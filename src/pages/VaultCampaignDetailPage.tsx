import { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  Bookmark,
  BookmarkCheck,
  Calendar,
  CheckCircle2,
  Clock,
  ExternalLink,
  Flag,
  Heart,
  Lock,
  Share2,
  ShieldAlert,
  Users,
} from 'lucide-react';
import { AppShell } from '../components/AppShell';
import { Avatar } from '../components/Avatar';
import { usePlatform } from '../context/PlatformContext';
import { apiRequest } from '../lib/api';
import { shareEntity } from '../lib/share';
import {
  CountryPaymentConfigItem,
  formatMoneyMinor,
  VaultCampaignDetail,
  VaultFundingConfigItem,
} from '../types/domain';

interface VaultCampaignDetailPageProps {
  slugOrId: string;
}

const REPORT_REASONS = [
  'Misleading or inaccurate project claims',
  'Duplicate or spam campaign',
  'Non-writing / prohibited fundraising use',
  'Copyright or authorship concern',
  'Suspicious activity or fraud concern',
];

export function VaultCampaignDetailPage({ slugOrId }: VaultCampaignDetailPageProps) {
  const {
    currentUser,
    followingIds,
    toggleFollow,
    openWriter,
    navigate,
    requireSignIn,
    showToast,
  } = usePlatform();

  const [campaign, setCampaign] = useState<VaultCampaignDetail | null>(null);
  const [fundingConfig, setFundingConfig] = useState<VaultFundingConfigItem | null>(null);
  const [market, setMarket] = useState<CountryPaymentConfigItem | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Support form state
  const [selectedRewardId, setSelectedRewardId] = useState<string | null>(null);
  const [amountMajorInput, setAmountMajorInput] = useState<string>('');
  const [isAnonymous, setIsAnonymous] = useState(false);
  const [publicDisplayName, setPublicDisplayName] = useState('');
  const [supporterMessage, setSupporterMessage] = useState('');
  const [consentShareEmail, setConsentShareEmail] = useState(false);
  const [submittingCheckout, setSubmittingCheckout] = useState(false);
  const [checkoutError, setCheckoutError] = useState<string | null>(null);

  // Report modal state
  const [showReportForm, setShowReportForm] = useState(false);
  const [reportReason, setReportReason] = useState(REPORT_REASONS[0]);
  const [reportDetails, setReportDetails] = useState('');
  const [submittingReport, setSubmittingReport] = useState(false);

  const loadCampaign = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [detailRes, cfgRes] = await Promise.all([
        apiRequest<{ campaign: VaultCampaignDetail }>(
          `/api/vault/campaigns/${encodeURIComponent(slugOrId)}?source=vault_discovery`,
        ),
        apiRequest<{
          fundingConfig: VaultFundingConfigItem;
          markets: CountryPaymentConfigItem[];
        }>('/api/vault/config'),
      ]);
      const c = detailRes.campaign;
      setCampaign(c);
      setFundingConfig(cfgRes.fundingConfig);
      const foundMarket =
        cfgRes.markets.find((m) => m.currency.toUpperCase() === c.currency.toUpperCase()) ?? null;
      setMarket(foundMarket);

      if (c.supporterAckMode === 'anonymous_only') {
        setIsAnonymous(true);
      }
      if (c.suggestedAmountsMinor.length > 0 && !amountMajorInput) {
        const div = Math.pow(10, c.minorUnits);
        setAmountMajorInput(String(c.suggestedAmountsMinor[0] / div));
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load Book Vault campaign.');
    } finally {
      setLoading(false);
    }
  }, [slugOrId]);

  useEffect(() => {
    loadCampaign();
  }, [loadCampaign]);

  useEffect(() => {
    if (currentUser && !publicDisplayName) {
      setPublicDisplayName(currentUser.displayName);
    }
  }, [currentUser, publicDisplayName]);

  const handleSelectReward = (rewardId: string | null, minMinor?: number) => {
    setSelectedRewardId(rewardId);
    if (campaign && typeof minMinor === 'number' && minMinor > 0) {
      const div = Math.pow(10, campaign.minorUnits);
      const currentMinor = Math.round((Number(amountMajorInput) || 0) * div);
      if (currentMinor < minMinor) {
        setAmountMajorInput(String(minMinor / div));
      }
    }
  };

  const handleToggleSave = async () => {
    if (!campaign) return;
    if (!requireSignIn({ section: 'vault', param: campaign.slug })) return;
    try {
      const res = await apiRequest<{ saved: boolean }>(
        `/api/vault/campaigns/${encodeURIComponent(campaign.id)}/save`,
        { method: 'POST', requireToken: true },
      );
      setCampaign((prev) => (prev ? { ...prev, isSaved: res.saved } : prev));
      showToast(res.saved ? 'Saved campaign & subscribed to updates' : 'Removed from saved campaigns');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not update saved state.');
    }
  };

  const handleShare = async () => {
    if (!campaign) return;
    const res = await shareEntity({
      targetType: 'vault_campaign',
      targetId: campaign.id,
      slugOrId: campaign.slug,
      title: campaign.title,
      text: campaign.shortSummary,
    });
    if (res.channel === 'copy_link') {
      showToast('Campaign URL copied to clipboard');
    }
  };

  const handleContribute = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!campaign) return;
    if (!requireSignIn({ section: 'vault', param: campaign.slug })) return;

    const div = Math.pow(10, campaign.minorUnits);
    const parsedMajor = Number(amountMajorInput);
    const amountMinor = Math.round(parsedMajor * div);
    if (!Number.isFinite(amountMinor) || amountMinor <= 0) {
      setCheckoutError('Please enter a valid contribution amount.');
      return;
    }

    setSubmittingCheckout(true);
    setCheckoutError(null);
    try {
      const res = await apiRequest<{
        txRef: string;
        checkoutUrl: string;
        mode: 'provider_hosted' | 'test_simulator';
      }>('/api/vault/checkout/initiate', {
        method: 'POST',
        requireToken: true,
        body: {
          campaignId: campaign.id,
          amountMinor,
          rewardId: selectedRewardId,
          isAnonymous: campaign.supporterAckMode === 'anonymous_only' ? true : isAnonymous,
          publicDisplayName: publicDisplayName.trim(),
          supporterMessage: supporterMessage.trim(),
          consentShareEmail: !isAnonymous && consentShareEmail,
        },
      });

      if (res.mode === 'provider_hosted' && res.checkoutUrl.startsWith('http')) {
        window.location.href = res.checkoutUrl;
      } else {
        navigate('vault-checkout', res.txRef);
      }
    } catch (err) {
      setCheckoutError(
        err instanceof Error ? err.message : 'Could not start Paystack contribution checkout.',
      );
    } finally {
      setSubmittingCheckout(false);
    }
  };

  const handleReportSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!campaign) return;
    if (!requireSignIn({ section: 'vault', param: campaign.slug })) return;
    setSubmittingReport(true);
    try {
      await apiRequest(`/api/vault/campaigns/${encodeURIComponent(campaign.id)}/report`, {
        method: 'POST',
        requireToken: true,
        body: { reason: reportReason, details: reportDetails.trim() },
      });
      setShowReportForm(false);
      setReportDetails('');
      showToast('Report submitted for administrative review');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not submit report.');
    } finally {
      setSubmittingReport(false);
    }
  };

  if (loading) {
    return (
      <AppShell>
        <div className="py-10 space-y-6" aria-busy="true">
          <div className="h-8 w-32 rounded bg-elevated animate-pulse" />
          <div className="h-72 rounded-xl bg-elevated animate-pulse" />
          <div className="h-48 rounded-xl bg-elevated animate-pulse" />
        </div>
      </AppShell>
    );
  }

  if (error || !campaign) {
    return (
      <AppShell>
        <div className="py-16 text-center space-y-4">
          <h1 className="font-serif text-2xl font-semibold text-ink">Campaign unavailable</h1>
          <p className="text-sm text-secondary">{error ?? 'This Book Vault campaign could not be found.'}</p>
          <button
            type="button"
            onClick={() => navigate('vault')}
            className="px-4 py-2 rounded-lg bg-cta text-cta-fg text-xs font-semibold cursor-pointer"
          >
            Back to Book Vault
          </button>
        </div>
      </AppShell>
    );
  }

  const isFollowingWriter = campaign.writer ? followingIds.includes(campaign.writer.id) : false;
  const barPct = Math.min(100, Math.max(0, campaign.financials.percentFunded));
  const divisor = Math.pow(10, campaign.minorUnits);

  return (
    <AppShell>
      {/* Top Breadcrumb & Actions */}
      <div className="flex flex-wrap items-center justify-between gap-3 pb-5 border-b border-hairline">
        <button
          type="button"
          onClick={() => navigate('vault')}
          className="inline-flex items-center gap-1.5 text-xs font-medium text-secondary hover:text-ink cursor-pointer"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>Back to Book Vault</span>
        </button>

        <div className="flex flex-wrap items-center gap-2">
          {campaign.viewerCanEdit && (
            <button
              type="button"
              onClick={() => navigate('writer-vault')}
              className="px-3 py-1.5 rounded-md border border-border-strong text-xs font-semibold text-ink hover:bg-subtle cursor-pointer"
            >
              Manage in Writer Studio
            </button>
          )}
          <button
            type="button"
            onClick={handleToggleSave}
            className={`px-3 py-1.5 rounded-md border text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer ${
              campaign.isSaved
                ? 'bg-highlight text-ink border-border-strong'
                : 'border-hairline text-secondary hover:text-ink'
            }`}
          >
            {campaign.isSaved ? (
              <BookmarkCheck className="w-3.5 h-3.5" />
            ) : (
              <Bookmark className="w-3.5 h-3.5" />
            )}
            <span>{campaign.isSaved ? 'Saved' : 'Save & Follow'}</span>
          </button>
          <button
            type="button"
            onClick={handleShare}
            className="px-3 py-1.5 rounded-md border border-hairline text-xs font-medium text-secondary hover:text-ink inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Share2 className="w-3.5 h-3.5" />
            <span>Share</span>
          </button>
          <button
            type="button"
            onClick={() => setShowReportForm((v) => !v)}
            className="px-3 py-1.5 rounded-md border border-hairline text-xs font-medium text-muted hover:text-ink inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Flag className="w-3.5 h-3.5" />
            <span>Report</span>
          </button>
        </div>
      </div>

      {/* Non-public status banner (visible to owner / admin or paused / completed) */}
      {campaign.status !== 'published' && (
        <div className="mt-5 p-4 rounded-lg bg-elevated border border-hairline flex items-start gap-3 text-xs text-secondary">
          <AlertTriangle className="w-4 h-4 text-apricot-ink shrink-0 mt-0.5" />
          <div>
            <strong className="text-ink uppercase font-mono">Status: {campaign.status.replace('_', ' ')}</strong>
            {campaign.reviewFeedback && <p className="mt-1">Review note: {campaign.reviewFeedback}</p>}
            {!campaign.isAcceptingContributions && (
              <p className="mt-1">Contributions are currently closed for this campaign.</p>
            )}
          </div>
        </div>
      )}

      {/* Report Campaign Drawer */}
      {showReportForm && (
        <form
          onSubmit={handleReportSubmit}
          className="mt-5 p-5 rounded-xl bg-card border border-border-strong space-y-3"
        >
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold text-ink inline-flex items-center gap-2">
              <ShieldAlert className="w-4 h-4 text-apricot-ink" />
              <span>Report Campaign to Administration</span>
            </h2>
            <button
              type="button"
              onClick={() => setShowReportForm(false)}
              className="text-xs text-muted hover:text-ink cursor-pointer"
            >
              Close
            </button>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-secondary mb-1">Reason</label>
              <select
                value={reportReason}
                onChange={(e) => setReportReason(e.target.value)}
                className="w-full px-3 py-2 rounded-md bg-canvas border border-hairline text-xs text-ink"
              >
                {REPORT_REASONS.map((r) => (
                  <option key={r} value={r}>
                    {r}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-secondary mb-1">
                Additional context (optional)
              </label>
              <input
                type="text"
                value={reportDetails}
                onChange={(e) => setReportDetails(e.target.value)}
                placeholder="Share specific details or links..."
                className="w-full px-3 py-2 rounded-md bg-canvas border border-hairline text-xs text-ink"
              />
            </div>
          </div>
          <div className="flex justify-end">
            <button
              type="submit"
              disabled={submittingReport}
              className="px-4 py-2 rounded-md bg-cta text-cta-fg text-xs font-semibold cursor-pointer disabled:opacity-60"
            >
              {submittingReport ? 'Submitting...' : 'Submit Report'}
            </button>
          </div>
        </form>
      )}

      {/* Campaign Header */}
      <header className="pt-6 pb-8 border-b border-hairline space-y-4">
        <div className="text-[11px] font-mono uppercase tracking-[0.14em] text-secondary">
          {campaign.categoryName} · {campaign.genre} · {campaign.currency} ({campaign.countryCode})
        </div>
        <h1 className="font-serif text-3xl sm:text-[42px] font-semibold tracking-tight text-ink leading-[1.12]">
          {campaign.title}
        </h1>
        <p className="text-base text-secondary leading-relaxed max-w-3xl">
          {campaign.shortSummary}
        </p>

        {campaign.writer && (
          <div className="pt-2 flex flex-wrap items-center justify-between gap-4">
            <button
              type="button"
              onClick={() => openWriter(campaign.writer!.handle)}
              className="flex items-center gap-3 text-left group cursor-pointer"
            >
              <Avatar user={campaign.writer} size="md" />
              <div>
                <div className="text-sm font-semibold text-ink group-hover:text-secondary">
                  {campaign.writer.displayName}
                </div>
                <div className="text-xs text-muted">
                  @{campaign.writer.handle}
                  {campaign.writer.location ? ` · ${campaign.writer.location}` : ''} ·{' '}
                  {campaign.writer.followersCount} followers
                </div>
              </div>
            </button>

            {currentUser?.id !== campaign.writer.id && (
              <button
                type="button"
                onClick={() => toggleFollow(campaign.writer!.id)}
                className={`px-3.5 py-2 rounded-md text-xs font-semibold cursor-pointer transition-colors ${
                  isFollowingWriter
                    ? 'bg-highlight text-ink border border-hairline'
                    : 'bg-cta text-cta-fg hover:opacity-90'
                }`}
              >
                {isFollowingWriter ? 'Following Writer' : 'Follow Writer'}
              </button>
            )}
          </div>
        )}
      </header>

      {/* Main 2-Column Editorial & Support Grid */}
      <div className="py-8 grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
        {/* Left 7 Columns: Editorial Narrative, Budget, Timeline, Updates, Supporters */}
        <div className="lg:col-span-7 space-y-10">
          {campaign.coverImage && (
            <div className="rounded-xl overflow-hidden border border-hairline bg-elevated">
              <img
                src={campaign.coverImage}
                alt={campaign.title}
                className="w-full max-h-[420px] object-cover"
              />
            </div>
          )}

          {/* About This Project */}
          <section className="space-y-4">
            <h2 className="font-serif text-2xl font-semibold text-ink">About This Project</h2>
            <div className="text-[15px] text-body leading-[1.8] whitespace-pre-line">
              {campaign.description}
            </div>
          </section>

          {/* Why Funding Is Needed & Expected Outcome */}
          <section className="grid grid-cols-1 sm:grid-cols-2 gap-5 pt-6 border-t border-hairline">
            <div className="p-5 rounded-xl bg-card border border-hairline space-y-2">
              <div className="text-[11px] font-mono uppercase tracking-wider text-secondary">
                Why Funding Is Needed
              </div>
              <p className="text-sm text-body leading-relaxed whitespace-pre-line">
                {campaign.whyNeeded}
              </p>
            </div>
            <div className="p-5 rounded-xl bg-card border border-hairline space-y-2">
              <div className="text-[11px] font-mono uppercase tracking-wider text-secondary">
                Expected Publishing Outcome
              </div>
              <p className="text-sm text-body leading-relaxed whitespace-pre-line">
                {campaign.expectedOutcome}
              </p>
            </div>
          </section>

          {/* Optional Excerpt */}
          {campaign.sampleExcerpt && (
            <section className="pt-6 border-t border-hairline space-y-3">
              <h2 className="font-serif text-2xl font-semibold text-ink">Sample Excerpt</h2>
              <blockquote className="p-6 rounded-xl bg-elevated/70 border border-hairline font-serif text-base text-body leading-[1.85] whitespace-pre-line">
                {campaign.sampleExcerpt}
              </blockquote>
            </section>
          )}

          {/* Supporting Links */}
          {campaign.supportingLinks.length > 0 && (
            <section className="pt-6 border-t border-hairline space-y-3">
              <h2 className="text-sm font-semibold text-ink">Supporting Links &amp; References</h2>
              <div className="flex flex-wrap gap-2">
                {campaign.supportingLinks.map((lnk, i) => (
                  <a
                    key={`${lnk.url}-${i}`}
                    href={lnk.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md border border-hairline bg-card text-xs font-medium text-ink hover:border-border-strong"
                  >
                    <span>{lnk.label}</span>
                    <ExternalLink className="w-3 h-3 text-muted" />
                  </a>
                ))}
              </div>
            </section>
          )}

          {/* Itemized Publishing Budget Breakdown */}
          <section className="pt-6 border-t border-hairline space-y-4">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <div>
                <h2 className="font-serif text-2xl font-semibold text-ink">
                  Publishing Budget Breakdown
                </h2>
                <p className="text-xs text-secondary mt-0.5">
                  The writer retains full independence to choose their own editors, designers,
                  printers, and publishing partners.
                </p>
              </div>
              <span className="font-mono text-xs text-muted tabular-nums">
                Itemized total:{' '}
                <strong className="text-ink">
                  {formatMoneyMinor(
                    campaign.budgetTotalMinor,
                    campaign.currency,
                    campaign.minorUnits,
                  )}
                </strong>
              </span>
            </div>

            {campaign.budgetItems.length === 0 ? (
              <p className="text-sm text-secondary">No itemized budget rows provided.</p>
            ) : (
              <div className="rounded-xl border border-hairline overflow-hidden bg-card">
                <table className="w-full text-left text-sm">
                  <thead className="bg-elevated/80 border-b border-hairline text-[11px] font-mono uppercase tracking-wider text-muted">
                    <tr>
                      <th className="px-4 py-3">Publishing Cost Item</th>
                      <th className="px-4 py-3 text-right">Allocation</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-hairline">
                    {campaign.budgetItems.map((item) => (
                      <tr key={item.id}>
                        <td className="px-4 py-3">
                          <div className="font-medium text-ink">{item.label}</div>
                          {item.description && (
                            <div className="text-xs text-secondary mt-0.5">{item.description}</div>
                          )}
                        </td>
                        <td className="px-4 py-3 text-right font-mono text-ink tabular-nums whitespace-nowrap">
                          {formatMoneyMinor(item.amountMinor, campaign.currency, campaign.minorUnits)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                  <tfoot className="bg-elevated/50 border-t border-hairline">
                    <tr>
                      <td className="px-4 py-3 text-xs font-semibold text-ink">
                        Total Itemized Budget (Funding Goal:{' '}
                        {formatMoneyMinor(
                          campaign.fundingTargetMinor,
                          campaign.currency,
                          campaign.minorUnits,
                        )}
                        )
                      </td>
                      <td className="px-4 py-3 text-right font-mono font-semibold text-ink tabular-nums">
                        {formatMoneyMinor(
                          campaign.budgetTotalMinor,
                          campaign.currency,
                          campaign.minorUnits,
                        )}
                      </td>
                    </tr>
                  </tfoot>
                </table>
              </div>
            )}
          </section>

          {/* Project Timeline */}
          <section className="pt-6 border-t border-hairline space-y-4">
            <h2 className="font-serif text-2xl font-semibold text-ink">Project Timeline</h2>
            {campaign.timelines.length === 0 ? (
              <p className="text-sm text-secondary">Timeline stages have not been listed yet.</p>
            ) : (
              <ol className="space-y-3">
                {campaign.timelines.map((stage, idx) => (
                  <li
                    key={stage.id}
                    className="p-4 rounded-xl bg-card border border-hairline flex items-start gap-3.5"
                  >
                    <div className="font-mono text-xs font-semibold text-muted pt-0.5 tabular-nums">
                      {String(idx + 1).padStart(2, '0')}
                    </div>
                    <div className="flex-1 min-w-0">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="text-sm font-semibold text-ink">{stage.stageTitle}</div>
                        <span className="font-mono text-[11px] text-secondary">
                          {stage.targetDateLabel || stage.status.replace('_', ' ')}
                        </span>
                      </div>
                      {stage.description && (
                        <p className="mt-1 text-xs text-body/90 leading-relaxed">
                          {stage.description}
                        </p>
                      )}
                    </div>
                  </li>
                ))}
              </ol>
            )}
          </section>

          {/* Chronological Campaign Updates */}
          <section className="pt-6 border-t border-hairline space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="font-serif text-2xl font-semibold text-ink">Campaign Updates</h2>
              <span className="font-mono text-xs text-muted tabular-nums">
                {campaign.updates.length} {campaign.updates.length === 1 ? 'update' : 'updates'}
              </span>
            </div>

            {campaign.updates.length === 0 ? (
              <p className="text-sm text-secondary py-4">
                No updates posted yet. Supporters and readers who save this campaign will be
                notified as soon as the writer shares progress.
              </p>
            ) : (
              <div className="space-y-4">
                {campaign.updates.map((upd) => (
                  <article
                    key={upd.id}
                    className="p-5 rounded-xl bg-card border border-hairline space-y-2"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono uppercase tracking-wider text-muted">
                      <span>{upd.updateType.replace(/_/g, ' ')}</span>
                      <span>{upd.createdAt}</span>
                    </div>
                    <h3 className="font-serif text-lg font-semibold text-ink">{upd.title}</h3>
                    <p className="text-sm text-body leading-relaxed whitespace-pre-line">
                      {upd.body}
                    </p>
                  </article>
                ))}
              </div>
            )}
          </section>

          {/* Verified Supporters Ledger */}
          <section className="pt-6 border-t border-hairline space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="font-serif text-2xl font-semibold text-ink">Verified Supporters</h2>
              <span className="font-mono text-xs text-muted tabular-nums">
                {campaign.financials.contributionsCount} verified{' '}
                {campaign.financials.contributionsCount === 1 ? 'contribution' : 'contributions'}
              </span>
            </div>

            {campaign.recentSupporters.length === 0 ? (
              <p className="text-sm text-secondary py-3">
                No verified contributions yet. Be the first supporter to help move this project
                forward.
              </p>
            ) : (
              <div className="divide-y divide-hairline border-y border-hairline">
                {campaign.recentSupporters.map((sup) => (
                  <div key={sup.id} className="py-3.5 flex items-start justify-between gap-4">
                    <div className="min-w-0">
                      <div className="text-sm font-semibold text-ink">{sup.displayName}</div>
                      {sup.supporterMessage && (
                        <p className="mt-1 text-xs text-body/90 leading-relaxed">
                          “{sup.supporterMessage}”
                        </p>
                      )}
                      <div className="mt-1 text-[11px] text-muted">
                        {sup.contributedAt}
                        {sup.rewardTitle ? ` · ${sup.rewardTitle}` : ''}
                      </div>
                    </div>
                    <div className="font-mono text-sm font-semibold text-ink tabular-nums shrink-0">
                      {formatMoneyMinor(sup.amountMinor, sup.currency, sup.minorUnits)}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>

        {/* Right 5 Columns: Sticky Funding Progress & Support Form */}
        <aside className="lg:col-span-5 lg:sticky lg:top-6 space-y-5">
          {/* Verified Funding Summary Card */}
          <div className="p-6 rounded-xl bg-card border border-hairline space-y-5">
            <div className="space-y-2">
              <div className="font-mono text-3xl font-semibold text-ink tabular-nums">
                {formatMoneyMinor(
                  campaign.financials.grossRaisedMinor,
                  campaign.currency,
                  campaign.minorUnits,
                )}
              </div>
              <div className="text-xs text-secondary tabular-nums">
                verified raised of{' '}
                <strong className="text-ink">
                  {formatMoneyMinor(
                    campaign.fundingTargetMinor,
                    campaign.currency,
                    campaign.minorUnits,
                  )}
                </strong>{' '}
                goal ({campaign.financials.percentFunded}%)
              </div>
              <div className="h-2 rounded-full bg-elevated overflow-hidden">
                <div
                  className="h-full rounded-full bg-deep-teal dark:bg-fresh-mint transition-all"
                  style={{ width: `${barPct}%` }}
                />
              </div>
            </div>

            <div className="grid grid-cols-3 gap-3 pt-3 border-t border-hairline text-center">
              <div>
                <div className="font-mono text-lg font-semibold text-ink tabular-nums">
                  {campaign.financials.supportersCount}
                </div>
                <div className="text-[11px] text-muted">Supporters</div>
              </div>
              <div>
                <div className="font-mono text-lg font-semibold text-ink tabular-nums">
                  {campaign.isAcceptingContributions ? `${campaign.daysRemaining}d` : '0d'}
                </div>
                <div className="text-[11px] text-muted">
                  {campaign.isAcceptingContributions ? 'Remaining' : 'Closed'}
                </div>
              </div>
              <div>
                <div className="font-mono text-lg font-semibold text-ink tabular-nums">
                  {campaign.currency}
                </div>
                <div className="text-[11px] text-muted">{campaign.countryCode} Market</div>
              </div>
            </div>

            <div className="text-xs text-muted flex items-center justify-between pt-3 border-t border-hairline">
              <span className="inline-flex items-center gap-1.5">
                <Calendar className="w-3.5 h-3.5" />
                Deadline: {campaign.deadlineLabel}
              </span>
              <span className="font-mono capitalize">
                {campaign.fundingModel.replace(/_/g, ' ')}
              </span>
            </div>

            {/* Support Form */}
            {!campaign.isAcceptingContributions ? (
              <div className="p-4 rounded-lg bg-elevated border border-hairline text-xs text-secondary flex items-start gap-2.5">
                <Lock className="w-4 h-4 text-muted shrink-0 mt-0.5" />
                <div>
                  <strong className="text-ink">Contributions Closed</strong>
                  <p className="mt-0.5">
                    This campaign is no longer accepting new contributions (status:{' '}
                    {campaign.status}, deadline: {campaign.deadlineLabel}).
                  </p>
                </div>
              </div>
            ) : (
              <form onSubmit={handleContribute} className="space-y-4 pt-3 border-t border-hairline">
                {/* Optional Non-Financial Recognition Options */}
                {campaign.rewards.length > 0 && (
                  <div className="space-y-2">
                    <div className="text-xs font-semibold text-ink">
                      Optional Supporter Recognition (Non-Financial)
                    </div>
                    <div className="space-y-2">
                      <button
                        type="button"
                        onClick={() => handleSelectReward(null)}
                        className={`w-full text-left p-3 rounded-lg border text-xs transition-colors cursor-pointer ${
                          selectedRewardId === null
                            ? 'bg-highlight/50 border-border-strong text-ink'
                            : 'bg-canvas border-hairline text-secondary hover:border-border-strong'
                        }`}
                      >
                        <div className="font-semibold text-ink">Direct Support (No perk tier)</div>
                        <div className="text-[11px] text-muted mt-0.5">
                          Contribute any amount toward the publishing goal.
                        </div>
                      </button>

                      {campaign.rewards.map((rw) => {
                        const active = selectedRewardId === rw.id;
                        return (
                          <button
                            key={rw.id}
                            type="button"
                            onClick={() => handleSelectReward(rw.id, rw.minContributionMinor)}
                            className={`w-full text-left p-3 rounded-lg border text-xs transition-colors cursor-pointer ${
                              active
                                ? 'bg-highlight/50 border-border-strong text-ink'
                                : 'bg-canvas border-hairline text-secondary hover:border-border-strong'
                            }`}
                          >
                            <div className="flex items-baseline justify-between gap-2">
                              <span className="font-semibold text-ink">{rw.title}</span>
                              <span className="font-mono text-[11px] font-semibold text-deep-teal dark:text-fresh-mint shrink-0">
                                {formatMoneyMinor(
                                  rw.minContributionMinor,
                                  campaign.currency,
                                  campaign.minorUnits,
                                )}
                                +
                              </span>
                            </div>
                            {rw.description && (
                              <p className="mt-1 text-[11px] text-body/85">{rw.description}</p>
                            )}
                            {rw.deliveryConditions && (
                              <p className="mt-1 text-[11px] text-muted">
                                Conditions: {rw.deliveryConditions}
                              </p>
                            )}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}

                {/* Suggested Amounts */}
                <div className="space-y-2">
                  <label className="block text-xs font-semibold text-ink">
                    Contribution Amount ({campaign.currency})
                  </label>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                    {campaign.suggestedAmountsMinor.map((amt) => {
                      const majorStr = String(amt / divisor);
                      const active = amountMajorInput === majorStr;
                      return (
                        <button
                          key={amt}
                          type="button"
                          onClick={() => setAmountMajorInput(majorStr)}
                          className={`py-2 px-2 rounded-md border font-mono text-xs font-semibold tabular-nums cursor-pointer transition-colors ${
                            active
                              ? 'bg-cta text-cta-fg border-transparent'
                              : 'bg-canvas border-hairline text-ink hover:border-border-strong'
                          }`}
                        >
                          {formatMoneyMinor(amt, campaign.currency, campaign.minorUnits)}
                        </button>
                      );
                    })}
                  </div>
                  <input
                    type="number"
                    min="1"
                    step={campaign.minorUnits === 0 ? '1' : '0.01'}
                    required
                    value={amountMajorInput}
                    onChange={(e) => setAmountMajorInput(e.target.value)}
                    placeholder={`Enter custom ${campaign.currency} amount`}
                    className="w-full px-3.5 py-2.5 rounded-lg bg-canvas border border-hairline font-mono text-sm text-ink"
                  />
                  {market && (
                    <div className="text-[11px] text-muted">
                      Limits:{' '}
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
                      )}{' '}
                      via Paystack ({market.paymentMethods.join(', ')})
                    </div>
                  )}
                </div>

                {/* Privacy & Supporter Message */}
                <div className="space-y-2.5 pt-2 border-t border-hairline">
                  <label className="flex items-center gap-2 text-xs text-ink cursor-pointer">
                    <input
                      type="checkbox"
                      checked={
                        campaign.supporterAckMode === 'anonymous_only' ? true : isAnonymous
                      }
                      disabled={campaign.supporterAckMode === 'anonymous_only'}
                      onChange={(e) => setIsAnonymous(e.target.checked)}
                    />
                    <span>
                      Contribute anonymously
                      {campaign.supporterAckMode === 'anonymous_only'
                        ? ' (enforced by this campaign)'
                        : ' (hides your name from public list and writer)'}
                    </span>
                  </label>

                  {!isAnonymous && campaign.supporterAckMode !== 'anonymous_only' && (
                    <>
                      <div>
                        <label className="block text-[11px] text-secondary mb-1">
                          Public acknowledgement name
                        </label>
                        <input
                          type="text"
                          value={publicDisplayName}
                          onChange={(e) => setPublicDisplayName(e.target.value)}
                          placeholder="Your name as listed on the supporter wall"
                          className="w-full px-3 py-2 rounded-md bg-canvas border border-hairline text-xs text-ink"
                        />
                      </div>
                      <label className="flex items-center gap-2 text-[11px] text-secondary cursor-pointer">
                        <input
                          type="checkbox"
                          checked={consentShareEmail}
                          onChange={(e) => setConsentShareEmail(e.target.checked)}
                        />
                        <span>Share my email with the writer for recognition follow-up</span>
                      </label>
                    </>
                  )}

                  <div>
                    <label className="block text-[11px] text-secondary mb-1">
                      Note of encouragement (optional)
                    </label>
                    <textarea
                      rows={2}
                      value={supporterMessage}
                      onChange={(e) => setSupporterMessage(e.target.value)}
                      placeholder="Leave an encouraging note for the writer..."
                      className="w-full px-3 py-2 rounded-md bg-canvas border border-hairline text-xs text-ink"
                    />
                  </div>
                </div>

                {checkoutError && (
                  <div className="p-3 rounded-lg bg-elevated border border-border-strong text-xs text-ink">
                    {checkoutError}
                  </div>
                )}

                <button
                  type="submit"
                  disabled={submittingCheckout}
                  className="w-full py-3 px-4 rounded-lg bg-cta text-cta-fg text-sm font-semibold inline-flex items-center justify-center gap-2 hover:opacity-90 transition-opacity cursor-pointer disabled:opacity-60"
                >
                  <Heart className="w-4 h-4" />
                  <span>
                    {submittingCheckout ? 'Preparing Paystack checkout...' : 'Support via Paystack'}
                  </span>
                </button>

                {/* Honest Non-Investment & Non-Custodial Disclaimer */}
                <div className="p-3 rounded-lg bg-elevated/70 border border-hairline text-[11px] text-secondary leading-relaxed space-y-1">
                  <p>
                    <strong className="text-ink">Non-investment disclosure:</strong> Book Vault
                    contributions support independent writing and publishing work. They do not
                    represent equity, loans, profit sharing, or guaranteed commercial returns.
                  </p>
                  {fundingConfig && (
                    <p className="text-muted">{fundingConfig.disbursementPolicySummary}</p>
                  )}
                </div>
              </form>
            )}
          </div>

          {campaign.viewerHasContributed && (
            <div className="p-4 rounded-xl bg-highlight/40 border border-border-strong text-xs text-ink flex items-center gap-2.5">
              <CheckCircle2 className="w-4 h-4 text-deep-teal dark:text-fresh-mint shrink-0" />
              <span>
                You have backed this project. Track your receipt and updates anytime in{' '}
                <button
                  type="button"
                  onClick={() => navigate('library')}
                  className="underline font-semibold cursor-pointer"
                >
                  Your Library
                </button>
                .
              </span>
            </div>
          )}

          {market && market.providerAvailability === 'limited' && (
            <div className="p-4 rounded-xl bg-elevated border border-hairline text-[11px] text-secondary leading-relaxed">
              <strong className="text-ink">Market Settlement Note ({market.countryName}):</strong>{' '}
              {market.availabilityReason}
            </div>
          )}
        </aside>
      </div>
    </AppShell>
  );
}
