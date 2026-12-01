import { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  Coins,
  ExternalLink,
  Eye,
  Flag,
  RefreshCw,
  RotateCcw,
  Settings,
  ShieldAlert,
  Sparkles,
  UserCheck,
  Wallet,
  X,
} from 'lucide-react';
import { AdminGuard } from '../components/AdminGuard';
import { usePlatform } from '../context/PlatformContext';
import { apiRequest } from '../lib/api';
import {
  FinancialAuditLogItem,
  formatMoneyMinor,
  isAdminRole,
  ROLE_LABELS,
  VaultAdminCurrencyReport,
  VaultCampaignDetail,
  VaultCampaignStatus,
  VaultCampaignSummary,
  VaultCategoryItem,
  VaultDisbursementItem,
  VaultFundingConfigItem,
  VaultFundingModel,
  VaultRefundItem,
  VaultReportItem,
} from '../types/domain';

type AdminVaultTab = 'campaigns' | 'reports' | 'transactions' | 'disbursements' | 'settings';

interface AdminVaultCampaignRow extends VaultCampaignSummary {
  hasDuplicateTitleWarning?: boolean;
}

interface AdminVaultDashboardResponse {
  campaigns: AdminVaultCampaignRow[];
  allCampaignCounts: {
    total: number;
    pendingReview: number;
    revisionRequested: number;
    approved: number;
    published: number;
    rejected: number;
    flagged: number;
    openReports: number;
    pendingDisbursements: number;
    pendingRefunds: number;
  };
  currencyReports: VaultAdminCurrencyReport[];
  reports: VaultReportItem[];
  transactions: {
    id: string;
    txRef: string;
    campaignId: string;
    campaignTitle: string;
    campaignSlug: string;
    contributorEmail: string;
    publicDisplayName: string;
    isAnonymous: boolean;
    providerCode: string;
    environment: string;
    isTest: boolean;
    currency: string;
    minorUnits: number;
    grossAmountMinor: number;
    processingFeeMinor: number;
    platformCommissionMinor: number;
    netCampaignMinor: number;
    status: string;
    verificationSource: string | null;
    createdAt: string;
  }[];
  refunds: VaultRefundItem[];
  disbursements: VaultDisbursementItem[];
  categories: VaultCategoryItem[];
  fundingConfig: VaultFundingConfigItem;
  auditLogs: FinancialAuditLogItem[];
}

export function AdminBookVaultPage() {
  const { currentUser, authLoading, navigate, showToast } = usePlatform();

  const [tab, setTab] = useState<AdminVaultTab>('campaigns');
  const [statusFilter, setStatusFilter] = useState<string>('pending_review');
  const [data, setData] = useState<AdminVaultDashboardResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [reviewFeedbackMap, setReviewFeedbackMap] = useState<Record<string, string>>({});
  const [disbRefMap, setDisbRefMap] = useState<Record<string, string>>({});
  const [disbNoteMap, setDisbNoteMap] = useState<Record<string, string>>({});
  const [busyId, setBusyId] = useState<string | null>(null);

  // Full campaign inspection modal state
  const [inspectedCampaign, setInspectedCampaign] = useState<VaultCampaignDetail | null>(null);
  const [inspectLoading, setInspectLoading] = useState(false);

  // Settings form state
  const [cfgModel, setCfgModel] = useState<VaultFundingModel>('flexible_review');
  const [cfgMinPct, setCfgMinPct] = useState('0');
  const [cfgCommBps, setCfgCommBps] = useState('500');
  const [cfgMinDays, setCfgMinDays] = useState('7');
  const [cfgMaxDays, setCfgMaxDays] = useState('90');
  const [cfgRefundCopy, setCfgRefundCopy] = useState('');
  const [cfgDisbCopy, setCfgDisbCopy] = useState('');
  const [newCatName, setNewCatName] = useState('');
  const [newCatDesc, setNewCatDesc] = useState('');

  const loadDashboard = useCallback(async () => {
    if (!currentUser || !isAdminRole(currentUser.role)) {
      setLoading(false);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const qs = statusFilter !== 'all' ? `?status=${encodeURIComponent(statusFilter)}` : '';
      const res = await apiRequest<AdminVaultDashboardResponse>(
        `/api/admin/vault/dashboard${qs}`,
        { requireToken: true },
      );
      setData(res);
      setCfgModel(res.fundingConfig.fundingModel);
      setCfgMinPct(String(res.fundingConfig.minFundingPercent));
      setCfgCommBps(String(res.fundingConfig.platformCommissionBps));
      setCfgMinDays(String(res.fundingConfig.minCampaignDays));
      setCfgMaxDays(String(res.fundingConfig.maxCampaignDays));
      setCfgRefundCopy(res.fundingConfig.refundPolicySummary);
      setCfgDisbCopy(res.fundingConfig.disbursementPolicySummary);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load Admin Book Vault.');
    } finally {
      setLoading(false);
    }
  }, [currentUser, statusFilter]);

  useEffect(() => {
    if (!authLoading) {
      loadDashboard();
    }
  }, [authLoading, loadDashboard]);

  const openInspectCampaign = async (campaignId: string) => {
    setInspectLoading(true);
    try {
      const res = await apiRequest<{ campaign: VaultCampaignDetail }>(
        `/api/admin/vault/campaigns/${encodeURIComponent(campaignId)}`,
        { requireToken: true },
      );
      setInspectedCampaign(res.campaign);
      if (res.campaign.reviewFeedback && !reviewFeedbackMap[campaignId]) {
        setReviewFeedbackMap((prev) => ({
          ...prev,
          [campaignId]: res.campaign.reviewFeedback ?? '',
        }));
      }
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not load full campaign details.');
    } finally {
      setInspectLoading(false);
    }
  };

  const handleReviewCampaign = async (
    campaignId: string,
    patch: {
      status?: VaultCampaignStatus;
      isFeatured?: boolean;
      isFlaggedSuspicious?: boolean;
      suspiciousReason?: string;
    },
  ) => {
    const feedback = (reviewFeedbackMap[campaignId] ?? '').trim();
    if (
      (patch.status === 'rejected' || patch.status === 'revision_requested') &&
      feedback.length < 5
    ) {
      showToast(
        patch.status === 'rejected'
          ? 'Please enter a clear rejection reason (at least 5 characters) before rejecting.'
          : 'Please describe the requested changes (at least 5 characters) before returning to the creator.',
      );
      return;
    }
    setBusyId(campaignId);
    try {
      const res = await apiRequest<{ campaign: VaultCampaignDetail }>(
        `/api/admin/vault/campaigns/${encodeURIComponent(campaignId)}/review`,
        {
          method: 'PATCH',
          requireToken: true,
          body: {
            ...patch,
            reviewFeedback: feedback || undefined,
          },
        },
      );
      const statusToast =
        patch.status === 'published'
          ? 'Campaign approved & published'
          : patch.status === 'revision_requested'
            ? 'Changes requested — returned to creator with feedback'
            : patch.status === 'rejected'
              ? 'Campaign rejected with feedback'
              : patch.status === 'under_review'
                ? 'Campaign marked under review'
                : 'Campaign updated';
      showToast(statusToast);
      if (inspectedCampaign && inspectedCampaign.id === campaignId) {
        setInspectedCampaign(res.campaign);
      }
      await loadDashboard();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Review action failed.');
    } finally {
      setBusyId(null);
    }
  };

  const handleReportStatus = async (
    reportId: string,
    status: 'reviewing' | 'resolved' | 'dismissed',
  ) => {
    setBusyId(reportId);
    try {
      await apiRequest(`/api/admin/vault/reports/${encodeURIComponent(reportId)}`, {
        method: 'PATCH',
        requireToken: true,
        body: { status },
      });
      showToast(`Report marked ${status}`);
      await loadDashboard();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to update report.');
    } finally {
      setBusyId(null);
    }
  };

  const handleRefundDecision = async (
    payload: { refundId?: string; transactionId?: string; decision: 'approved' | 'processed' | 'rejected' },
  ) => {
    const key = payload.refundId || payload.transactionId || 'refund';
    setBusyId(key);
    try {
      await apiRequest('/api/admin/vault/refunds', {
        method: 'POST',
        requireToken: true,
        body: {
          ...payload,
          reason: payload.transactionId ? 'Admin-initiated campaign contribution refund' : undefined,
        },
      });
      showToast(`Refund ${payload.decision}`);
      await loadDashboard();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Refund action failed.');
    } finally {
      setBusyId(null);
    }
  };

  const handleDisbursementAction = async (
    requestId: string,
    status: 'under_review' | 'approved' | 'disbursed' | 'rejected' | 'failed',
  ) => {
    setBusyId(requestId);
    try {
      await apiRequest(`/api/admin/vault/disbursements/${encodeURIComponent(requestId)}`, {
        method: 'PATCH',
        requireToken: true,
        body: {
          status,
          providerReference: disbRefMap[requestId] || undefined,
          adminNote: disbNoteMap[requestId] || undefined,
        },
      });
      showToast(`Disbursement marked ${status.replace('_', ' ')}`);
      await loadDashboard();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Disbursement update failed.');
    } finally {
      setBusyId(null);
    }
  };

  const handleSaveFundingConfig = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusyId('funding-cfg');
    try {
      await apiRequest('/api/admin/vault/funding-config', {
        method: 'PATCH',
        requireToken: true,
        body: {
          fundingModel: cfgModel,
          minFundingPercent: Number(cfgMinPct),
          platformCommissionBps: Number(cfgCommBps),
          minCampaignDays: Number(cfgMinDays),
          maxCampaignDays: Number(cfgMaxDays),
          refundPolicySummary: cfgRefundCopy,
          disbursementPolicySummary: cfgDisbCopy,
        },
      });
      showToast('Book Vault funding rules updated');
      await loadDashboard();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not update funding rules.');
    } finally {
      setBusyId(null);
    }
  };

  const handleAddCategory = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newCatName.trim()) return;
    setBusyId('new-cat');
    try {
      await apiRequest('/api/admin/vault/categories', {
        method: 'POST',
        requireToken: true,
        body: { name: newCatName.trim(), description: newCatDesc.trim() },
      });
      setNewCatName('');
      setNewCatDesc('');
      showToast('Category created');
      await loadDashboard();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not create category.');
    } finally {
      setBusyId(null);
    }
  };

  if (!authLoading && (!currentUser || !isAdminRole(currentUser.role))) {
    return <AdminGuard activeSection="admin-vault">{null}</AdminGuard>;
  }

  return (
    <AdminGuard activeSection="admin-vault">
      <header className="pb-6 border-b border-hairline flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div className="space-y-1">
          <div className="text-[11px] font-mono uppercase tracking-[0.14em] text-violet-ink">
            Admin Dashboard · Book Vault · Pending Review &amp; Governance
          </div>
          <h1 className="font-serif text-3xl font-semibold tracking-tight text-ink">
            Book Vault Review Queue
          </h1>
          <p className="text-sm text-secondary">
            Inspect full campaign details, approve or request revisions, reject non-compliant
            submissions with feedback, track review history, and manage disbursements.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={loadDashboard}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-hairline text-xs font-medium text-ink hover:bg-subtle cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            <span>Refresh queue</span>
          </button>
        </div>
      </header>

      {error && <div className="py-6 text-sm text-secondary">{error}</div>}

      {loading || !data ? (
        <div className="py-8 space-y-4">
          <div className="h-24 rounded-xl bg-elevated animate-pulse" />
          <div className="h-64 rounded-xl bg-elevated animate-pulse" />
        </div>
      ) : (
        <div className="py-6 space-y-6">
          {/* Summary KPI Strip */}
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
            {[
              {
                label: 'Pending Review',
                val: data.allCampaignCounts.pendingReview,
                action: () => {
                  setTab('campaigns');
                  setStatusFilter('pending_review');
                },
                accent: data.allCampaignCounts.pendingReview > 0,
              },
              {
                label: 'Revision Requested',
                val: data.allCampaignCounts.revisionRequested,
                action: () => {
                  setTab('campaigns');
                  setStatusFilter('revision_requested');
                },
                accent: false,
              },
              {
                label: 'Approved / Live',
                val: data.allCampaignCounts.published,
                action: () => {
                  setTab('campaigns');
                  setStatusFilter('published');
                },
                accent: false,
              },
              {
                label: 'Rejected',
                val: data.allCampaignCounts.rejected,
                action: () => {
                  setTab('campaigns');
                  setStatusFilter('rejected');
                },
                accent: false,
              },
              {
                label: 'Open Reports',
                val: data.allCampaignCounts.openReports,
                action: () => setTab('reports'),
                accent: data.allCampaignCounts.openReports > 0,
              },
              {
                label: 'Pending Disbursements',
                val: data.allCampaignCounts.pendingDisbursements,
                action: () => setTab('disbursements'),
                accent: false,
              },
            ].map((k) => (
              <button
                key={k.label}
                type="button"
                onClick={k.action}
                className={`p-3.5 rounded-xl bg-card border text-left transition-colors cursor-pointer ${
                  k.accent
                    ? 'border-apricot/60 hover:bg-elevated'
                    : 'border-hairline hover:bg-subtle/60'
                }`}
              >
                <div className="text-[11px] text-muted">{k.label}</div>
                <div className="mt-1 font-mono text-2xl font-semibold text-ink tabular-nums">
                  {k.val}
                </div>
              </button>
            ))}
          </div>

          {/* Per-Currency Financial Reports (Strictly Separate Currencies) */}
          {data.currencyReports.length > 0 && (
            <div className="rounded-xl bg-card border border-hairline overflow-x-auto">
              <div className="px-4 py-3 border-b border-hairline text-xs font-semibold text-ink">
                Book Vault Financial Ledger by Currency (No Invented Cross-Currency FX Totals)
              </div>
              <table className="w-full text-left text-xs">
                <thead className="bg-elevated/70 border-b border-hairline font-mono text-[11px] uppercase text-muted">
                  <tr>
                    <th className="px-4 py-2.5">Currency</th>
                    <th className="px-4 py-2.5 text-right">Campaigns</th>
                    <th className="px-4 py-2.5 text-right">Gross Raised</th>
                    <th className="px-4 py-2.5 text-right">Paystack Fees</th>
                    <th className="px-4 py-2.5 text-right">Commission</th>
                    <th className="px-4 py-2.5 text-right">Refunded</th>
                    <th className="px-4 py-2.5 text-right">Net Funds</th>
                    <th className="px-4 py-2.5 text-right">Pending</th>
                    <th className="px-4 py-2.5 text-right">Disbursed</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-hairline font-mono tabular-nums">
                  {data.currencyReports.map((r) => (
                    <tr key={r.currency}>
                      <td className="px-4 py-2.5 font-semibold text-ink">{r.currency}</td>
                      <td className="px-4 py-2.5 text-right">{r.campaignsCount}</td>
                      <td className="px-4 py-2.5 text-right">
                        {formatMoneyMinor(r.grossRaisedMinor, r.currency, r.minorUnits)}
                      </td>
                      <td className="px-4 py-2.5 text-right text-muted">
                        {formatMoneyMinor(r.processingFeesMinor, r.currency, r.minorUnits)}
                      </td>
                      <td className="px-4 py-2.5 text-right">
                        {formatMoneyMinor(r.platformCommissionMinor, r.currency, r.minorUnits)}
                      </td>
                      <td className="px-4 py-2.5 text-right text-apricot-ink">
                        {formatMoneyMinor(r.refundedMinor, r.currency, r.minorUnits)}
                      </td>
                      <td className="px-4 py-2.5 text-right font-semibold text-ink">
                        {formatMoneyMinor(r.netCampaignFundsMinor, r.currency, r.minorUnits)}
                      </td>
                      <td className="px-4 py-2.5 text-right text-muted">
                        {formatMoneyMinor(r.pendingFundsMinor, r.currency, r.minorUnits)}
                      </td>
                      <td className="px-4 py-2.5 text-right text-deep-teal dark:text-fresh-mint">
                        {formatMoneyMinor(r.disbursedMinor, r.currency, r.minorUnits)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {/* Admin Section Tabs */}
          <div className="flex items-center gap-1.5 overflow-x-auto pb-2 border-b border-hairline">
            {(
              [
                { id: 'campaigns', label: `Campaigns (${data.allCampaignCounts.total})`, icon: CheckCircle2 },
                { id: 'reports', label: `Reports (${data.allCampaignCounts.openReports})`, icon: Flag },
                { id: 'transactions', label: 'Contributions & Refunds', icon: Coins },
                { id: 'disbursements', label: 'Disbursements', icon: Wallet },
                { id: 'settings', label: 'Categories, Rules & Audit', icon: Settings },
              ] as const
            ).map((t) => {
              const Icon = t.icon;
              return (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setTab(t.id)}
                  className={`px-3.5 py-2 rounded-md text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer ${
                    tab === t.id
                      ? 'bg-cta text-cta-fg'
                      : 'text-secondary hover:text-ink hover:bg-subtle'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5" />
                  <span>{t.label}</span>
                </button>
              );
            })}
          </div>

          {/* TAB 1: CAMPAIGNS REVIEW QUEUE */}
          {tab === 'campaigns' && (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center gap-2">
                {(
                  [
                    {
                      id: 'pending_review',
                      label: `Pending Review (${data.allCampaignCounts.pendingReview})`,
                    },
                    {
                      id: 'revision_requested',
                      label: `Revision Requested (${data.allCampaignCounts.revisionRequested})`,
                    },
                    {
                      id: 'published',
                      label: `Approved / Live (${data.allCampaignCounts.published})`,
                    },
                    {
                      id: 'rejected',
                      label: `Rejected (${data.allCampaignCounts.rejected})`,
                    },
                    {
                      id: 'all',
                      label: `All Campaigns (${data.allCampaignCounts.total})`,
                    },
                    { id: 'submitted', label: 'Submitted' },
                    { id: 'under_review', label: 'Under Review' },
                    { id: 'paused', label: 'Paused' },
                    { id: 'completed', label: 'Completed' },
                    { id: 'cancelled', label: 'Cancelled' },
                    { id: 'draft', label: 'Drafts' },
                  ] as const
                ).map((st) => (
                  <button
                    key={st.id}
                    type="button"
                    onClick={() => setStatusFilter(st.id)}
                    className={`px-3 py-1.5 rounded-md text-xs transition-colors cursor-pointer ${
                      statusFilter === st.id
                        ? 'bg-highlight text-ink font-semibold border border-border-strong'
                        : 'border border-hairline text-secondary hover:text-ink'
                    }`}
                  >
                    {st.label}
                  </button>
                ))}
              </div>

              {data.campaigns.length === 0 ? (
                <div className="p-10 rounded-xl bg-card border border-hairline text-center space-y-2">
                  <p className="text-sm font-medium text-ink">
                    {statusFilter === 'pending_review'
                      ? 'No Book Vault campaigns are currently pending review.'
                      : 'No campaigns match this filter.'}
                  </p>
                  <p className="text-xs text-secondary">
                    When a writer submits a campaign in Writer Workspace → Book Vault, it will
                    appear here immediately for inspection and approval.
                  </p>
                  {statusFilter !== 'all' && (
                    <button
                      type="button"
                      onClick={() => setStatusFilter('all')}
                      className="mt-2 px-3 py-1.5 rounded-md border border-hairline text-xs font-medium text-ink hover:bg-subtle cursor-pointer"
                    >
                      View all campaigns
                    </button>
                  )}
                </div>
              ) : (
                data.campaigns.map((c) => (
                  <div
                    key={c.id}
                    className="p-5 rounded-xl bg-card border border-hairline space-y-4"
                  >
                    <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                      <div className="space-y-1">
                        <div className="flex flex-wrap items-center gap-2 text-[11px] font-mono">
                          <span className="px-2 py-0.5 rounded bg-elevated border border-hairline font-semibold uppercase text-ink">
                            {c.status.replace(/_/g, ' ')}
                          </span>
                          {c.isFeatured && (
                            <span className="inline-flex items-center gap-1 text-violet-ink font-semibold">
                              <Sparkles className="w-3 h-3" /> Featured
                            </span>
                          )}
                          {c.isFlaggedSuspicious && (
                            <span className="inline-flex items-center gap-1 text-apricot-ink font-semibold">
                              <ShieldAlert className="w-3 h-3" /> Suspicious Flag
                            </span>
                          )}
                          {c.hasDuplicateTitleWarning && (
                            <span className="inline-flex items-center gap-1 text-apricot-ink font-semibold">
                              <AlertTriangle className="w-3 h-3" /> Duplicate Title Match
                            </span>
                          )}
                        </div>
                        <button
                          type="button"
                          onClick={() => openInspectCampaign(c.id)}
                          className="font-serif text-lg font-semibold text-ink hover:underline text-left cursor-pointer"
                        >
                          {c.title}
                        </button>
                        <p className="text-xs text-secondary line-clamp-2">{c.shortSummary}</p>
                        <div className="text-xs text-muted">
                          Writer: {c.writer?.displayName ?? c.writerUid} (@{c.writer?.handle}) ·{' '}
                          {c.categoryName} · {c.genre} · {c.currency} ({c.countryCode}) · Deadline:{' '}
                          {c.deadlineLabel}
                        </div>
                      </div>
                      <div className="font-mono text-xs text-right tabular-nums shrink-0 space-y-1.5">
                        <div className="font-semibold text-ink">
                          {formatMoneyMinor(c.financials.grossRaisedMinor, c.currency, c.minorUnits)}{' '}
                          / {formatMoneyMinor(c.fundingTargetMinor, c.currency, c.minorUnits)}
                        </div>
                        <div className="text-muted">
                          {c.financials.percentFunded}% · {c.financials.supportersCount} supporters
                        </div>
                        <button
                          type="button"
                          onClick={() => openInspectCampaign(c.id)}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-highlight border border-border-strong text-xs font-semibold text-ink hover:opacity-90 cursor-pointer"
                        >
                          <Eye className="w-3.5 h-3.5" />
                          <span>Inspect Full Campaign</span>
                        </button>
                      </div>
                    </div>

                    <div className="flex flex-col sm:flex-row gap-2">
                      <input
                        type="text"
                        value={reviewFeedbackMap[c.id] ?? c.reviewFeedback ?? ''}
                        onChange={(e) =>
                          setReviewFeedbackMap((prev) => ({ ...prev, [c.id]: e.target.value }))
                        }
                        placeholder="Admin feedback / reason (required for Request Changes or Reject)"
                        className="flex-1 px-3 py-2 rounded-md bg-canvas border border-hairline text-xs text-ink"
                      />
                    </div>

                    <div className="flex flex-wrap items-center gap-2 pt-1">
                      <button
                        type="button"
                        disabled={busyId === c.id}
                        onClick={() => handleReviewCampaign(c.id, { status: 'published' })}
                        className="px-3 py-1.5 rounded-md bg-cta text-cta-fg text-xs font-semibold cursor-pointer"
                      >
                        Approve &amp; Publish
                      </button>
                      <button
                        type="button"
                        disabled={busyId === c.id}
                        onClick={() => handleReviewCampaign(c.id, { status: 'under_review' })}
                        className="px-3 py-1.5 rounded-md border border-hairline text-xs font-medium text-ink hover:bg-subtle cursor-pointer"
                      >
                        Mark Under Review
                      </button>
                      <button
                        type="button"
                        disabled={busyId === c.id}
                        onClick={() => handleReviewCampaign(c.id, { status: 'revision_requested' })}
                        className="px-3 py-1.5 rounded-md border border-border-strong text-xs font-medium text-ink hover:bg-subtle cursor-pointer"
                      >
                        Request Changes
                      </button>
                      <button
                        type="button"
                        disabled={busyId === c.id}
                        onClick={() => handleReviewCampaign(c.id, { status: 'rejected' })}
                        className="px-3 py-1.5 rounded-md border border-hairline text-xs font-medium text-apricot-ink hover:bg-subtle cursor-pointer"
                      >
                        Reject
                      </button>
                      <button
                        type="button"
                        disabled={busyId === c.id}
                        onClick={() => handleReviewCampaign(c.id, { status: 'paused' })}
                        className="px-3 py-1.5 rounded-md border border-hairline text-xs text-secondary hover:text-ink cursor-pointer"
                      >
                        Pause
                      </button>
                      <button
                        type="button"
                        disabled={busyId === c.id}
                        onClick={() => handleReviewCampaign(c.id, { status: 'completed' })}
                        className="px-3 py-1.5 rounded-md border border-hairline text-xs text-secondary hover:text-ink cursor-pointer"
                      >
                        Complete
                      </button>
                      <button
                        type="button"
                        disabled={busyId === c.id}
                        onClick={() => handleReviewCampaign(c.id, { status: 'cancelled' })}
                        className="px-3 py-1.5 rounded-md border border-hairline text-xs text-secondary hover:text-ink cursor-pointer"
                      >
                        Cancel
                      </button>
                      <button
                        type="button"
                        disabled={busyId === c.id}
                        onClick={() => handleReviewCampaign(c.id, { isFeatured: !c.isFeatured })}
                        className="px-3 py-1.5 rounded-md border border-hairline text-xs text-violet-ink hover:bg-subtle cursor-pointer"
                      >
                        {c.isFeatured ? 'Unfeature' : 'Feature'}
                      </button>
                      <button
                        type="button"
                        disabled={busyId === c.id}
                        onClick={() =>
                          handleReviewCampaign(c.id, {
                            isFlaggedSuspicious: !c.isFlaggedSuspicious,
                            suspiciousReason: reviewFeedbackMap[c.id] || 'Flagged in review',
                          })
                        }
                        className="px-3 py-1.5 rounded-md border border-hairline text-xs text-apricot-ink hover:bg-subtle cursor-pointer"
                      >
                        {c.isFlaggedSuspicious ? 'Clear Flag' : 'Flag Suspicious'}
                      </button>
                    </div>
                  </div>
                ))
              )}
            </div>
          )}

          {/* TAB 2: CAMPAIGN REPORTS */}
          {tab === 'reports' && (
            <div className="space-y-3">
              {data.reports.length === 0 ? (
                <p className="text-sm text-secondary py-8 text-center">No campaign reports filed.</p>
              ) : (
                data.reports.map((rep) => (
                  <div
                    key={rep.id}
                    className="p-5 rounded-xl bg-card border border-hairline flex flex-col sm:flex-row sm:items-center justify-between gap-4"
                  >
                    <div className="space-y-1">
                      <div className="text-xs font-mono uppercase text-muted">
                        {rep.status} · Reported {rep.createdAt}
                        {rep.reporterHandle ? ` by @${rep.reporterHandle}` : ''}
                      </div>
                      <button
                        type="button"
                        onClick={() => navigate('vault', rep.campaignSlug)}
                        className="font-serif text-base font-semibold text-ink hover:underline cursor-pointer"
                      >
                        {rep.campaignTitle}
                      </button>
                      <div className="text-xs font-medium text-ink">{rep.reason}</div>
                      {rep.details && <p className="text-xs text-secondary">{rep.details}</p>}
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        disabled={busyId === rep.id}
                        onClick={() => handleReportStatus(rep.id, 'reviewing')}
                        className="px-3 py-1.5 rounded-md border border-hairline text-xs cursor-pointer"
                      >
                        Reviewing
                      </button>
                      <button
                        type="button"
                        disabled={busyId === rep.id}
                        onClick={() => handleReportStatus(rep.id, 'resolved')}
                        className="px-3 py-1.5 rounded-md bg-cta text-cta-fg text-xs font-semibold cursor-pointer"
                      >
                        Resolve
                      </button>
                      <button
                        type="button"
                        disabled={busyId === rep.id}
                        onClick={() => handleReportStatus(rep.id, 'dismissed')}
                        className="px-3 py-1.5 rounded-md border border-hairline text-xs text-muted cursor-pointer"
                      >
                        Dismiss
                      </button>
                    </div>
                  </div>
                ))
              )}
            </div>
          )}

          {/* TAB 3: CONTRIBUTIONS & REFUNDS */}
          {tab === 'transactions' && (
            <div className="space-y-6">
              {/* Refund Queue */}
              <div className="space-y-3">
                <h2 className="text-sm font-semibold text-ink">
                  Contribution Refund &amp; Reversal Requests ({data.refunds.length})
                </h2>
                {data.refunds.length === 0 ? (
                  <p className="text-xs text-secondary">No refund requests.</p>
                ) : (
                  data.refunds.map((rf) => (
                    <div
                      key={rf.id}
                      className="p-4 rounded-xl bg-card border border-hairline flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs"
                    >
                      <div>
                        <div className="font-semibold text-ink">
                          {rf.campaignTitle} ·{' '}
                          {formatMoneyMinor(rf.amountMinor, rf.currency, rf.minorUnits)}
                        </div>
                        <div className="text-muted">
                          {rf.kind.toUpperCase()} · Status: {rf.status} · {rf.txRef} · {rf.reason}
                        </div>
                      </div>
                      {rf.status !== 'processed' && rf.status !== 'rejected' && (
                        <div className="flex items-center gap-2 shrink-0">
                          <button
                            type="button"
                            disabled={busyId === rf.id}
                            onClick={() =>
                              handleRefundDecision({ refundId: rf.id, decision: 'processed' })
                            }
                            className="px-3 py-1.5 rounded-md bg-cta text-cta-fg font-semibold cursor-pointer"
                          >
                            Process Refund
                          </button>
                          <button
                            type="button"
                            disabled={busyId === rf.id}
                            onClick={() =>
                              handleRefundDecision({ refundId: rf.id, decision: 'rejected' })
                            }
                            className="px-3 py-1.5 rounded-md border border-hairline text-secondary cursor-pointer"
                          >
                            Reject
                          </button>
                        </div>
                      )}
                    </div>
                  ))
                )}
              </div>

              {/* All Contribution Transactions */}
              <div className="rounded-xl bg-card border border-hairline overflow-x-auto">
                <div className="px-4 py-3 border-b border-hairline text-xs font-semibold text-ink">
                  Recent Book Vault Contribution Transactions ({data.transactions.length})
                </div>
                <table className="w-full text-left text-xs">
                  <thead className="bg-elevated/70 border-b border-hairline font-mono text-[11px] uppercase text-muted">
                    <tr>
                      <th className="px-4 py-2.5">Ref / Date</th>
                      <th className="px-4 py-2.5">Campaign</th>
                      <th className="px-4 py-2.5">Status</th>
                      <th className="px-4 py-2.5 text-right">Gross / Net</th>
                      <th className="px-4 py-2.5 text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-hairline">
                    {data.transactions.map((t) => (
                      <tr key={t.id}>
                        <td className="px-4 py-3 font-mono text-[11px]">
                          <div className="text-ink">{t.txRef}</div>
                          <div className="text-muted">
                            {t.createdAt} · {t.isTest ? 'TEST' : 'LIVE'}
                          </div>
                        </td>
                        <td className="px-4 py-3">
                          <div className="font-medium text-ink">{t.campaignTitle}</div>
                          <div className="text-muted">
                            {t.publicDisplayName} ({t.contributorEmail})
                          </div>
                        </td>
                        <td className="px-4 py-3 font-mono capitalize">{t.status}</td>
                        <td className="px-4 py-3 text-right font-mono tabular-nums">
                          <div className="font-semibold text-ink">
                            {formatMoneyMinor(t.grossAmountMinor, t.currency, t.minorUnits)}
                          </div>
                          <div className="text-[11px] text-muted">
                            Net: {formatMoneyMinor(t.netCampaignMinor, t.currency, t.minorUnits)}
                          </div>
                        </td>
                        <td className="px-4 py-3 text-right">
                          {t.status === 'successful' && (
                            <button
                              type="button"
                              disabled={busyId === t.id}
                              onClick={() =>
                                handleRefundDecision({
                                  transactionId: t.id,
                                  decision: 'processed',
                                })
                              }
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
            </div>
          )}

          {/* TAB 4: MANUAL DISBURSEMENT REVIEW */}
          {tab === 'disbursements' && (
            <div className="space-y-4">
              <div className="p-4 rounded-xl bg-elevated border border-hairline text-xs text-secondary">
                <strong className="text-ink">Manual Settlement Only:</strong> Automated Paystack
                transfers are disabled pending legal and Paystack business account verification.
                Review each writer request, settle manually, and record the transfer reference
                before marking a disbursement as <strong>Disbursed</strong>.
              </div>

              {data.disbursements.length === 0 ? (
                <p className="text-sm text-secondary py-8 text-center">
                  No disbursement requests submitted yet.
                </p>
              ) : (
                data.disbursements.map((d) => (
                  <div
                    key={d.id}
                    className="p-5 rounded-xl bg-card border border-hairline space-y-3 text-xs"
                  >
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div>
                        <div className="font-mono uppercase text-muted">
                          {d.status.replace('_', ' ')} · {d.executionMode} · Requested {d.createdAt}
                        </div>
                        <div className="font-serif text-lg font-semibold text-ink mt-0.5">
                          {d.campaignTitle}
                        </div>
                        <div className="text-secondary">
                          Writer: {d.writerName} (@{d.writerHandle}) · Destination:{' '}
                          <strong className="text-ink">{d.destinationSummary}</strong>
                        </div>
                        {d.writerNote && <div className="text-muted mt-1">Writer note: {d.writerNote}</div>}
                      </div>
                      <div className="font-mono text-lg font-semibold text-ink tabular-nums">
                        {formatMoneyMinor(d.amountMinor, d.currency, d.minorUnits)}
                      </div>
                    </div>

                    {d.status !== 'disbursed' && (
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-2 border-t border-hairline">
                        <input
                          type="text"
                          value={disbRefMap[d.id] ?? d.providerReference ?? ''}
                          onChange={(e) =>
                            setDisbRefMap((prev) => ({ ...prev, [d.id]: e.target.value }))
                          }
                          placeholder="Manual bank / Paystack transfer reference"
                          className="px-3 py-2 rounded-md bg-canvas border border-hairline text-xs text-ink"
                        />
                        <input
                          type="text"
                          value={disbNoteMap[d.id] ?? d.adminNote ?? ''}
                          onChange={(e) =>
                            setDisbNoteMap((prev) => ({ ...prev, [d.id]: e.target.value }))
                          }
                          placeholder="Admin review note"
                          className="px-3 py-2 rounded-md bg-canvas border border-hairline text-xs text-ink"
                        />
                      </div>
                    )}

                    {d.status !== 'disbursed' && (
                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          disabled={busyId === d.id}
                          onClick={() => handleDisbursementAction(d.id, 'approved')}
                          className="px-3 py-1.5 rounded-md border border-border-strong font-semibold text-ink cursor-pointer"
                        >
                          Approve
                        </button>
                        <button
                          type="button"
                          disabled={busyId === d.id}
                          onClick={() => handleDisbursementAction(d.id, 'disbursed')}
                          className="px-3 py-1.5 rounded-md bg-cta text-cta-fg font-semibold cursor-pointer"
                        >
                          Mark Disbursed (Manual)
                        </button>
                        <button
                          type="button"
                          disabled={busyId === d.id}
                          onClick={() => handleDisbursementAction(d.id, 'rejected')}
                          className="px-3 py-1.5 rounded-md border border-hairline text-apricot-ink cursor-pointer"
                        >
                          Reject
                        </button>
                      </div>
                    )}
                  </div>
                ))
              )}
            </div>
          )}

          {/* TAB 5: CATEGORIES, FUNDING RULES & AUDIT LOG */}
          {tab === 'settings' && (
            <div className="space-y-6">
              <form
                onSubmit={handleSaveFundingConfig}
                className="p-5 rounded-xl bg-card border border-hairline space-y-4"
              >
                <div className="flex items-center justify-between">
                  <h2 className="text-sm font-semibold text-ink">
                    Configurable Book Vault Funding Rules
                  </h2>
                  <span className="font-mono text-[11px] text-muted">
                    Automated Disbursements: DISABLED (Manual Review Locked)
                  </span>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
                  <div>
                    <label className="block text-secondary mb-1">Funding Model</label>
                    <select
                      value={cfgModel}
                      onChange={(e) => setCfgModel(e.target.value as VaultFundingModel)}
                      className="w-full px-3 py-2 rounded-md bg-canvas border border-hairline text-ink"
                    >
                      <option value="flexible_review">Flexible with Admin Review</option>
                      <option value="all_or_nothing">All-or-Nothing Goal</option>
                      <option value="milestone_review">Milestone-Based Admin Review</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-secondary mb-1">Min Funding % for Disbursement</label>
                    <input
                      type="number"
                      min="0"
                      max="100"
                      value={cfgMinPct}
                      onChange={(e) => setCfgMinPct(e.target.value)}
                      className="w-full px-3 py-2 rounded-md bg-canvas border border-hairline font-mono text-ink"
                    />
                  </div>
                  <div>
                    <label className="block text-secondary mb-1">Platform Commission (bps, 500 = 5%)</label>
                    <input
                      type="number"
                      min="0"
                      max="3000"
                      value={cfgCommBps}
                      onChange={(e) => setCfgCommBps(e.target.value)}
                      className="w-full px-3 py-2 rounded-md bg-canvas border border-hairline font-mono text-ink"
                    />
                  </div>
                  <div>
                    <label className="block text-secondary mb-1">Min Campaign Days</label>
                    <input
                      type="number"
                      min="1"
                      max="60"
                      value={cfgMinDays}
                      onChange={(e) => setCfgMinDays(e.target.value)}
                      className="w-full px-3 py-2 rounded-md bg-canvas border border-hairline font-mono text-ink"
                    />
                  </div>
                  <div>
                    <label className="block text-secondary mb-1">Max Campaign Days</label>
                    <input
                      type="number"
                      min="7"
                      max="180"
                      value={cfgMaxDays}
                      onChange={(e) => setCfgMaxDays(e.target.value)}
                      className="w-full px-3 py-2 rounded-md bg-canvas border border-hairline font-mono text-ink"
                    />
                  </div>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                  <div>
                    <label className="block text-secondary mb-1">Refund Policy Copy</label>
                    <textarea
                      rows={2}
                      value={cfgRefundCopy}
                      onChange={(e) => setCfgRefundCopy(e.target.value)}
                      className="w-full px-3 py-2 rounded-md bg-canvas border border-hairline text-ink"
                    />
                  </div>
                  <div>
                    <label className="block text-secondary mb-1">Disbursement Policy Copy</label>
                    <textarea
                      rows={2}
                      value={cfgDisbCopy}
                      onChange={(e) => setCfgDisbCopy(e.target.value)}
                      className="w-full px-3 py-2 rounded-md bg-canvas border border-hairline text-ink"
                    />
                  </div>
                </div>
                <button
                  type="submit"
                  disabled={busyId === 'funding-cfg'}
                  className="px-4 py-2 rounded-lg bg-cta text-cta-fg text-xs font-semibold cursor-pointer"
                >
                  Save Funding Rules
                </button>
              </form>

              {/* Categories Manager */}
              <div className="p-5 rounded-xl bg-card border border-hairline space-y-4">
                <h2 className="text-sm font-semibold text-ink">
                  Campaign Categories ({data.categories.length})
                </h2>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
                  {data.categories.map((cat) => (
                    <div
                      key={cat.id}
                      className="p-3 rounded-lg bg-canvas border border-hairline flex justify-between items-center"
                    >
                      <div>
                        <div className="font-semibold text-ink">{cat.name}</div>
                        <div className="text-[11px] text-muted">{cat.description}</div>
                      </div>
                      <span className="font-mono text-[10px] text-muted">
                        {cat.isActive ? 'ACTIVE' : 'OFF'}
                      </span>
                    </div>
                  ))}
                </div>
                <form onSubmit={handleAddCategory} className="grid grid-cols-1 sm:grid-cols-12 gap-2 pt-2">
                  <input
                    type="text"
                    value={newCatName}
                    onChange={(e) => setNewCatName(e.target.value)}
                    placeholder="New category name"
                    className="sm:col-span-4 px-3 py-2 rounded-md bg-canvas border border-hairline text-xs text-ink"
                  />
                  <input
                    type="text"
                    value={newCatDesc}
                    onChange={(e) => setNewCatDesc(e.target.value)}
                    placeholder="Short description"
                    className="sm:col-span-6 px-3 py-2 rounded-md bg-canvas border border-hairline text-xs text-ink"
                  />
                  <button
                    type="submit"
                    disabled={busyId === 'new-cat'}
                    className="sm:col-span-2 px-3 py-2 rounded-md bg-cta text-cta-fg text-xs font-semibold cursor-pointer"
                  >
                    Add
                  </button>
                </form>
              </div>

              {/* Financial Audit Log */}
              <div className="p-5 rounded-xl bg-card border border-hairline space-y-3">
                <h2 className="text-sm font-semibold text-ink">
                  Book Vault Financial &amp; Governance Audit Log
                </h2>
                <div className="divide-y divide-hairline text-xs max-h-80 overflow-y-auto">
                  {data.auditLogs.map((a) => (
                    <div key={a.id} className="py-2.5 flex items-baseline justify-between gap-4">
                      <div>
                        <span className="font-mono font-semibold text-ink">{a.action}</span>{' '}
                        <span className="text-muted">
                          ({a.entityType} · {a.actorRole})
                        </span>
                      </div>
                      <span className="font-mono text-[11px] text-muted shrink-0">
                        {a.createdAt}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      {/* FULL CAMPAIGN INSPECTION MODAL */}
      {(inspectLoading || inspectedCampaign) && (
        <div
          className="fixed inset-0 z-50 bg-ink/50 backdrop-blur-[2px] flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Inspect Book Vault Campaign"
        >
          <div className="w-full max-w-4xl max-h-[90vh] overflow-y-auto rounded-2xl bg-card border border-border-strong shadow-2xl">
            <div className="sticky top-0 z-10 px-6 py-4 bg-card/95 backdrop-blur border-b border-hairline flex items-start justify-between gap-4">
              <div>
                <div className="text-[11px] font-mono uppercase tracking-[0.14em] text-violet-ink">
                  Book Vault Campaign Inspection
                </div>
                <h2 className="font-serif text-2xl font-semibold text-ink">
                  {inspectLoading ? 'Loading campaign details...' : inspectedCampaign?.title}
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setInspectedCampaign(null)}
                className="p-1.5 rounded-md border border-hairline text-secondary hover:text-ink cursor-pointer"
                aria-label="Close inspection dialog"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {inspectLoading || !inspectedCampaign ? (
              <div className="p-8 space-y-4">
                <div className="h-24 rounded-lg bg-elevated animate-pulse" />
                <div className="h-48 rounded-lg bg-elevated animate-pulse" />
              </div>
            ) : (
              <div className="p-6 space-y-6 text-xs">
                {/* Metadata & Creator Details */}
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                  <div className="p-3 rounded-lg bg-elevated border border-hairline">
                    <div className="text-[11px] text-muted">Status</div>
                    <div className="mt-0.5 font-mono font-semibold uppercase text-ink">
                      {inspectedCampaign.status.replace(/_/g, ' ')}
                    </div>
                  </div>
                  <div className="p-3 rounded-lg bg-elevated border border-hairline">
                    <div className="text-[11px] text-muted">Funding Target</div>
                    <div className="mt-0.5 font-mono font-semibold text-ink tabular-nums">
                      {formatMoneyMinor(
                        inspectedCampaign.fundingTargetMinor,
                        inspectedCampaign.currency,
                        inspectedCampaign.minorUnits,
                      )}
                    </div>
                  </div>
                  <div className="p-3 rounded-lg bg-elevated border border-hairline">
                    <div className="text-[11px] text-muted">Category &amp; Genre</div>
                    <div className="mt-0.5 font-semibold text-ink">
                      {inspectedCampaign.categoryName} · {inspectedCampaign.genre}
                    </div>
                  </div>
                  <div className="p-3 rounded-lg bg-elevated border border-hairline">
                    <div className="text-[11px] text-muted">Deadline</div>
                    <div className="mt-0.5 font-semibold text-ink">
                      {inspectedCampaign.deadlineLabel}
                    </div>
                  </div>
                </div>

                {/* Writer Identity */}
                <div className="p-4 rounded-xl bg-elevated/70 border border-hairline flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <div className="text-[11px] font-mono uppercase text-muted">Creator Account</div>
                    <div className="mt-0.5 text-sm font-semibold text-ink">
                      {inspectedCampaign.writer?.displayName ?? inspectedCampaign.writerUid}{' '}
                      {inspectedCampaign.writer?.handle && (
                        <span className="font-mono text-xs text-muted">
                          @{inspectedCampaign.writer.handle}
                        </span>
                      )}
                    </div>
                    {inspectedCampaign.writerEmail && (
                      <div className="text-secondary mt-0.5">{inspectedCampaign.writerEmail}</div>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      const slug = inspectedCampaign.slug;
                      setInspectedCampaign(null);
                      navigate('vault', slug);
                    }}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md border border-hairline bg-card text-xs font-medium text-ink hover:bg-subtle cursor-pointer"
                  >
                    <span>Open Campaign Page</span>
                    <ExternalLink className="w-3.5 h-3.5" />
                  </button>
                </div>

                {/* Story, Why Needed, Outcome & Sample Excerpt */}
                <div className="space-y-4">
                  <div>
                    <h3 className="text-xs font-semibold uppercase tracking-wider text-muted mb-1">
                      Short Summary
                    </h3>
                    <p className="text-sm text-ink">{inspectedCampaign.shortSummary}</p>
                  </div>
                  <div>
                    <h3 className="text-xs font-semibold uppercase tracking-wider text-muted mb-1">
                      Full Project Story &amp; Publishing Plan
                    </h3>
                    <p className="text-sm text-body whitespace-pre-line leading-relaxed">
                      {inspectedCampaign.description}
                    </p>
                  </div>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <div className="p-4 rounded-xl bg-canvas border border-hairline">
                      <h3 className="text-xs font-semibold uppercase tracking-wider text-muted mb-1">
                        Why Funding Is Needed
                      </h3>
                      <p className="text-xs text-body whitespace-pre-line leading-relaxed">
                        {inspectedCampaign.whyNeeded}
                      </p>
                    </div>
                    <div className="p-4 rounded-xl bg-canvas border border-hairline">
                      <h3 className="text-xs font-semibold uppercase tracking-wider text-muted mb-1">
                        Expected Publishing Outcome
                      </h3>
                      <p className="text-xs text-body whitespace-pre-line leading-relaxed">
                        {inspectedCampaign.expectedOutcome}
                      </p>
                    </div>
                  </div>
                  {inspectedCampaign.sampleExcerpt && (
                    <div className="p-4 rounded-xl bg-canvas border border-hairline">
                      <h3 className="text-xs font-semibold uppercase tracking-wider text-muted mb-1.5">
                        Sample Excerpt
                      </h3>
                      <blockquote className="font-serif text-sm text-body whitespace-pre-line italic">
                        {inspectedCampaign.sampleExcerpt}
                      </blockquote>
                    </div>
                  )}
                </div>

                {/* Itemized Budget */}
                <div className="space-y-2">
                  <h3 className="text-xs font-semibold uppercase tracking-wider text-muted">
                    Itemized Publishing Budget ({inspectedCampaign.budgetItems.length} items)
                  </h3>
                  <div className="rounded-lg border border-hairline overflow-hidden">
                    <table className="w-full text-left text-xs">
                      <thead className="bg-elevated border-b border-hairline text-muted">
                        <tr>
                          <th className="py-2 px-3">Expense Item</th>
                          <th className="py-2 px-3">Notes</th>
                          <th className="py-2 px-3 text-right">Amount</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-hairline">
                        {inspectedCampaign.budgetItems.map((b) => (
                          <tr key={b.id}>
                            <td className="py-2 px-3 font-medium text-ink">{b.label}</td>
                            <td className="py-2 px-3 text-secondary">{b.description || '—'}</td>
                            <td className="py-2 px-3 text-right font-mono font-semibold text-ink tabular-nums">
                              {formatMoneyMinor(
                                b.amountMinor,
                                inspectedCampaign.currency,
                                inspectedCampaign.minorUnits,
                              )}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>

                {/* Timeline & Rewards */}
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div className="p-4 rounded-xl bg-canvas border border-hairline space-y-2">
                    <h3 className="text-xs font-semibold uppercase tracking-wider text-muted">
                      Project Timeline ({inspectedCampaign.timelines.length})
                    </h3>
                    {inspectedCampaign.timelines.length === 0 ? (
                      <p className="text-muted">No milestones provided.</p>
                    ) : (
                      inspectedCampaign.timelines.map((t) => (
                        <div key={t.id} className="pt-2 first:pt-0 border-t first:border-t-0 border-hairline">
                          <div className="font-semibold text-ink">
                            {t.stageTitle}{' '}
                            <span className="font-mono text-[11px] text-muted">
                              · {t.targetDateLabel}
                            </span>
                          </div>
                          {t.description && <div className="text-secondary">{t.description}</div>}
                        </div>
                      ))
                    )}
                  </div>

                  <div className="p-4 rounded-xl bg-canvas border border-hairline space-y-2">
                    <h3 className="text-xs font-semibold uppercase tracking-wider text-muted">
                      Non-Financial Supporter Recognition ({inspectedCampaign.rewards.length})
                    </h3>
                    {inspectedCampaign.rewards.length === 0 ? (
                      <p className="text-muted">No recognition tiers configured.</p>
                    ) : (
                      inspectedCampaign.rewards.map((rw) => (
                        <div key={rw.id} className="pt-2 first:pt-0 border-t first:border-t-0 border-hairline">
                          <div className="font-semibold text-ink">
                            {rw.title} (min{' '}
                            {formatMoneyMinor(
                              rw.minContributionMinor,
                              inspectedCampaign.currency,
                              inspectedCampaign.minorUnits,
                            )}
                            )
                          </div>
                          {rw.description && <div className="text-secondary">{rw.description}</div>}
                          {rw.deliveryConditions && (
                            <div className="text-[11px] text-muted">
                              Terms: {rw.deliveryConditions}
                            </div>
                          )}
                        </div>
                      ))
                    )}
                  </div>
                </div>

                {/* Supporting Links */}
                {inspectedCampaign.supportingLinks.length > 0 && (
                  <div className="space-y-1.5">
                    <h3 className="text-xs font-semibold uppercase tracking-wider text-muted">
                      Supporting Links
                    </h3>
                    <div className="flex flex-wrap gap-2">
                      {inspectedCampaign.supportingLinks.map((lnk, idx) => (
                        <a
                          key={idx}
                          href={lnk.url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-elevated border border-hairline text-xs font-medium text-ink hover:underline"
                        >
                          <span>{lnk.label}</span>
                          <ExternalLink className="w-3 h-3 text-muted" />
                        </a>
                      ))}
                    </div>
                  </div>
                )}

                {/* Administrative Review Decision Box */}
                <div className="p-5 rounded-xl bg-elevated border border-border-strong space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="text-sm font-semibold text-ink">Administrative Review Decision</h3>
                    <span className="text-[11px] text-muted">
                      Recorded with your administrator account &amp; reflected immediately in the
                      creator&apos;s Book Vault.
                    </span>
                  </div>
                  <textarea
                    rows={3}
                    value={
                      reviewFeedbackMap[inspectedCampaign.id] ??
                      inspectedCampaign.reviewFeedback ??
                      ''
                    }
                    onChange={(e) =>
                      setReviewFeedbackMap((prev) => ({
                        ...prev,
                        [inspectedCampaign.id]: e.target.value,
                      }))
                    }
                    placeholder="Enter review notes, requested changes, or rejection feedback (required for Request Changes or Reject)..."
                    className="w-full px-3 py-2 rounded-md bg-canvas border border-hairline text-xs text-ink"
                  />
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      disabled={busyId === inspectedCampaign.id}
                      onClick={() =>
                        handleReviewCampaign(inspectedCampaign.id, { status: 'published' })
                      }
                      className="px-4 py-2 rounded-md bg-cta text-cta-fg text-xs font-semibold cursor-pointer disabled:opacity-50"
                    >
                      Approve &amp; Publish
                    </button>
                    <button
                      type="button"
                      disabled={busyId === inspectedCampaign.id}
                      onClick={() =>
                        handleReviewCampaign(inspectedCampaign.id, { status: 'under_review' })
                      }
                      className="px-3.5 py-2 rounded-md border border-hairline bg-card text-xs font-medium text-ink hover:bg-subtle cursor-pointer"
                    >
                      Mark Under Review
                    </button>
                    <button
                      type="button"
                      disabled={busyId === inspectedCampaign.id}
                      onClick={() =>
                        handleReviewCampaign(inspectedCampaign.id, { status: 'revision_requested' })
                      }
                      className="px-3.5 py-2 rounded-md border border-border-strong bg-card text-xs font-semibold text-ink hover:bg-subtle cursor-pointer"
                    >
                      Request Changes
                    </button>
                    <button
                      type="button"
                      disabled={busyId === inspectedCampaign.id}
                      onClick={() =>
                        handleReviewCampaign(inspectedCampaign.id, { status: 'rejected' })
                      }
                      className="px-3.5 py-2 rounded-md border border-apricot/50 bg-card text-xs font-semibold text-apricot-ink hover:bg-subtle cursor-pointer"
                    >
                      Reject Campaign
                    </button>
                  </div>
                </div>

                {/* Complete Review & Status History with Administrator Identity */}
                <div className="space-y-2.5">
                  <div className="flex items-center gap-1.5">
                    <Clock className="w-3.5 h-3.5 text-muted" />
                    <h3 className="text-xs font-semibold uppercase tracking-wider text-muted">
                      Review &amp; Status History ({(inspectedCampaign.statusHistory ?? []).length})
                    </h3>
                  </div>
                  {(inspectedCampaign.statusHistory ?? []).length === 0 ? (
                    <p className="text-secondary">No status transitions recorded yet.</p>
                  ) : (
                    <div className="divide-y divide-hairline rounded-xl border border-hairline bg-canvas">
                      {(inspectedCampaign.statusHistory ?? []).map((h) => (
                        <div key={h.id} className="p-3.5 space-y-1">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div className="flex flex-wrap items-center gap-1.5 font-mono text-[11px]">
                              <span className="text-muted uppercase">
                                {(h.fromStatus ?? 'created').replace(/_/g, ' ')}
                              </span>
                              <span className="text-muted">→</span>
                              <span className="font-semibold uppercase text-ink">
                                {h.toStatus.replace(/_/g, ' ')}
                              </span>
                            </div>
                            <span className="font-mono text-[11px] text-muted">{h.createdAt}</span>
                          </div>
                          <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-secondary">
                            <UserCheck className="w-3.5 h-3.5 text-violet-ink shrink-0" />
                            <span className="font-semibold text-ink">
                              {h.actorName ?? h.actorUid ?? 'System'}
                            </span>
                            {h.actorHandle && (
                              <span className="font-mono text-muted">@{h.actorHandle}</span>
                            )}
                            {h.actorEmail && <span className="text-muted">({h.actorEmail})</span>}
                            <span className="px-1.5 py-0.5 rounded bg-elevated border border-hairline font-mono text-[10px] uppercase">
                              {h.actorRole in ROLE_LABELS
                                ? ROLE_LABELS[h.actorRole as keyof typeof ROLE_LABELS]
                                : h.actorRole}
                            </span>
                          </div>
                          {h.note && <p className="text-xs text-body pt-0.5">“{h.note}”</p>}
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </AdminGuard>
  );
}
