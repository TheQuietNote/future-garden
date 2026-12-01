import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowUpRight,
  BarChart3,
  CheckCircle2,
  Coins,
  Image as ImageIcon,
  MessageSquarePlus,
  Plus,
  Send,
  Trash2,
  Wallet,
} from 'lucide-react';
import { AppShell } from '../components/AppShell';
import { usePlatform } from '../context/PlatformContext';
import { apiRequest } from '../lib/api';
import {
  CountryPaymentConfigItem,
  CoverTheme,
  formatMoneyMinor,
  GENRE_LIST,
  VaultCampaignDetail,
  VaultCampaignStatus,
  VaultCampaignSummary,
  VaultCategoryItem,
  VaultFundingConfigItem,
  VaultRewardType,
  VaultUpdateType,
  VaultWriterCampaignAnalytics,
} from '../types/domain';

type StudioView = 'list' | 'editor' | 'manage';
type ManageTab = 'updates' | 'analytics' | 'disbursements';

interface DraftBudgetRow {
  label: string;
  description: string;
  amountMajor: string;
}

interface DraftTimelineRow {
  stageTitle: string;
  description: string;
  targetDateLabel: string;
  status: 'planned' | 'in_progress' | 'completed';
}

interface DraftRewardRow {
  title: string;
  description: string;
  rewardType: VaultRewardType;
  minContributionMajor: string;
  deliveryConditions: string;
}

interface DraftLinkRow {
  label: string;
  url: string;
}

const STATUS_LABEL: Record<VaultCampaignStatus, string> = {
  draft: 'Draft',
  submitted: 'Submitted for Review',
  under_review: 'Under Admin Review',
  revision_requested: 'Changes Requested — Revision Needed',
  approved: 'Approved (Ready)',
  published: 'Published & Live',
  paused: 'Paused',
  completed: 'Completed',
  cancelled: 'Cancelled',
  rejected: 'Rejected — Needs Revision',
};

function defaultDeadlineIso(daysAhead = 30): string {
  const d = new Date(Date.now() + daysAhead * 86400000);
  return d.toISOString().slice(0, 10);
}

export function WriterBookVaultPage() {
  const { currentUser, authLoading, navigate, uploadImage, showToast } = usePlatform();

  const [view, setView] = useState<StudioView>('list');
  const [campaigns, setCampaigns] = useState<VaultCampaignSummary[]>([]);
  const [categories, setCategories] = useState<VaultCategoryItem[]>([]);
  const [markets, setMarkets] = useState<CountryPaymentConfigItem[]>([]);
  const [fundingConfig, setFundingConfig] = useState<VaultFundingConfigItem | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Editor state
  const [editingId, setEditingId] = useState<string | null>(null);
  const [title, setTitle] = useState('');
  const [shortSummary, setShortSummary] = useState('');
  const [description, setDescription] = useState('');
  const [categoryId, setCategoryId] = useState('');
  const [genre, setGenre] = useState<string>(GENRE_LIST[0]);
  const [currency, setCurrency] = useState('NGN');
  const [fundingTargetMajor, setFundingTargetMajor] = useState('250000');
  const [deadlineDate, setDeadlineDate] = useState(defaultDeadlineIso(30));
  const [whyNeeded, setWhyNeeded] = useState('');
  const [expectedOutcome, setExpectedOutcome] = useState('');
  const [sampleExcerpt, setSampleExcerpt] = useState('');
  const [coverImage, setCoverImage] = useState<string | null>(null);
  const [coverTheme, setCoverTheme] = useState<CoverTheme>('teal');
  const [supporterAckMode, setSupporterAckMode] = useState<'public_allowed' | 'anonymous_only'>(
    'public_allowed',
  );
  const [links, setLinks] = useState<DraftLinkRow[]>([]);
  const [budgetRows, setBudgetRows] = useState<DraftBudgetRow[]>([
    { label: 'Developmental & Copy Editing', description: '', amountMajor: '120000' },
    { label: 'Cover Design & Interior Layout', description: '', amountMajor: '80000' },
    { label: 'Initial Print Run / ISBN', description: '', amountMajor: '50000' },
  ]);
  const [timelineRows, setTimelineRows] = useState<DraftTimelineRow[]>([
    {
      stageTitle: 'Manuscript Editing & Proofreading',
      description: 'Complete copyediting with chosen independent editor.',
      targetDateLabel: 'Month 1',
      status: 'planned',
    },
    {
      stageTitle: 'Cover Art & Typesetting',
      description: 'Finalize print-ready layout and digital edition.',
      targetDateLabel: 'Month 2',
      status: 'planned',
    },
  ]);
  const [rewardRows, setRewardRows] = useState<DraftRewardRow[]>([
    {
      title: 'Supporter Acknowledgement',
      description: 'Your name (or pen name) thanked in the published book acknowledgements.',
      rewardType: 'book_acknowledgement',
      minContributionMajor: '5000',
      deliveryConditions: 'Included in digital & print editions upon publication.',
    },
  ]);
  const [uploadingCover, setUploadingCover] = useState(false);
  const [saving, setSaving] = useState(false);
  const [submittingReview, setSubmittingReview] = useState(false);
  const [editingFeedback, setEditingFeedback] = useState<string | null>(null);
  const [editingStatus, setEditingStatus] = useState<VaultCampaignStatus | null>(null);

  // Manage campaign state
  const [managedCampaign, setManagedCampaign] = useState<VaultCampaignDetail | null>(null);
  const [manageTab, setManageTab] = useState<ManageTab>('updates');
  const [analytics, setAnalytics] = useState<VaultWriterCampaignAnalytics | null>(null);
  const [loadingManage, setLoadingManage] = useState(false);

  // Update composer state
  const [updateTitle, setUpdateTitle] = useState('');
  const [updateBody, setUpdateBody] = useState('');
  const [updateType, setUpdateType] = useState<VaultUpdateType>('progress');
  const [postingUpdate, setPostingUpdate] = useState(false);

  // Disbursement form state
  const [disbAmountMajor, setDisbAmountMajor] = useState('');
  const [disbNote, setDisbNote] = useState('');
  const [submittingDisb, setSubmittingDisb] = useState(false);

  const loadData = useCallback(async () => {
    if (!currentUser) {
      setCampaigns([]);
      setLoading(false);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const [cfgRes, cmpRes] = await Promise.all([
        apiRequest<{
          categories: VaultCategoryItem[];
          fundingConfig: VaultFundingConfigItem;
          markets: CountryPaymentConfigItem[];
        }>('/api/vault/config'),
        apiRequest<{ campaigns: VaultCampaignSummary[] }>('/api/writer/vault/campaigns', {
          requireToken: true,
        }),
      ]);
      setCategories(cfgRes.categories);
      setFundingConfig(cfgRes.fundingConfig);
      setMarkets(cfgRes.markets);
      setCampaigns(cmpRes.campaigns);
      if (cfgRes.categories.length > 0 && !categoryId) {
        setCategoryId(cfgRes.categories[0].id);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load Book Vault studio.');
    } finally {
      setLoading(false);
    }
  }, [currentUser]);

  useEffect(() => {
    if (!authLoading) {
      loadData();
    }
  }, [authLoading, loadData]);

  const selectedMarket = useMemo(
    () => markets.find((m) => m.currency === currency) ?? markets[0] ?? null,
    [markets, currency],
  );
  const minorUnits = selectedMarket?.minorUnits ?? 2;
  const divisor = Math.pow(10, minorUnits);

  const computedBudgetMajor = useMemo(
    () => budgetRows.reduce((sum, r) => sum + (Number(r.amountMajor) || 0), 0),
    [budgetRows],
  );

  const resetEditorForNew = () => {
    setEditingId(null);
    setEditingFeedback(null);
    setEditingStatus(null);
    setTitle('');
    setShortSummary('');
    setDescription('');
    setCategoryId(categories[0]?.id ?? '');
    setGenre(GENRE_LIST[0]);
    setCurrency('NGN');
    setFundingTargetMajor('250000');
    setDeadlineDate(defaultDeadlineIso(30));
    setWhyNeeded('');
    setExpectedOutcome('');
    setSampleExcerpt('');
    setCoverImage(null);
    setCoverTheme('teal');
    setSupporterAckMode('public_allowed');
    setLinks([]);
    setBudgetRows([
      { label: 'Editing & Proofreading', description: '', amountMajor: '120000' },
      { label: 'Cover Design & Layout', description: '', amountMajor: '80000' },
      { label: 'Printing & Publishing Fees', description: '', amountMajor: '50000' },
    ]);
    setTimelineRows([
      {
        stageTitle: 'Editing & Manuscript Review',
        description: '',
        targetDateLabel: 'Month 1',
        status: 'planned',
      },
      {
        stageTitle: 'Design, Layout & Publication',
        description: '',
        targetDateLabel: 'Month 2',
        status: 'planned',
      },
    ]);
    setRewardRows([
      {
        title: 'Name in Book Acknowledgements',
        description: 'Public thank-you in the published edition.',
        rewardType: 'book_acknowledgement',
        minContributionMajor: '5000',
        deliveryConditions: 'Credited upon publication.',
      },
    ]);
    setView('editor');
  };

  const openEditorForCampaign = async (campaignId: string) => {
    try {
      const res = await apiRequest<{ campaign: VaultCampaignDetail }>(
        `/api/vault/campaigns/${encodeURIComponent(campaignId)}?recordView=false`,
        { requireToken: true },
      );
      const c = res.campaign;
      const div = Math.pow(10, c.minorUnits);
      setEditingId(c.id);
      setEditingFeedback(c.reviewFeedback);
      setEditingStatus(c.status);
      setTitle(c.title);
      setShortSummary(c.shortSummary);
      setDescription(c.description);
      setCategoryId(c.categoryId ?? categories[0]?.id ?? '');
      setGenre(c.genre);
      setCurrency(c.currency);
      setFundingTargetMajor(String(c.fundingTargetMinor / div));
      setDeadlineDate(c.deadlineAt.slice(0, 10));
      setWhyNeeded(c.whyNeeded);
      setExpectedOutcome(c.expectedOutcome);
      setSampleExcerpt(c.sampleExcerpt ?? '');
      setCoverImage(c.coverImage);
      setCoverTheme(c.coverTheme);
      setSupporterAckMode(c.supporterAckMode);
      setLinks(c.supportingLinks.map((l) => ({ label: l.label, url: l.url })));
      setBudgetRows(
        c.budgetItems.length > 0
          ? c.budgetItems.map((b) => ({
              label: b.label,
              description: b.description,
              amountMajor: String(b.amountMinor / div),
            }))
          : [{ label: '', description: '', amountMajor: '' }],
      );
      setTimelineRows(
        c.timelines.length > 0
          ? c.timelines.map((t) => ({
              stageTitle: t.stageTitle,
              description: t.description,
              targetDateLabel: t.targetDateLabel,
              status: t.status,
            }))
          : [{ stageTitle: '', description: '', targetDateLabel: '', status: 'planned' }],
      );
      setRewardRows(
        c.rewards.map((rw) => ({
          title: rw.title,
          description: rw.description,
          rewardType: rw.rewardType,
          minContributionMajor: String(rw.minContributionMinor / div),
          deliveryConditions: rw.deliveryConditions,
        })),
      );
      setView('editor');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not load campaign.');
    }
  };

  const openManageCampaign = async (campaignId: string, initialTab: ManageTab = 'updates') => {
    setLoadingManage(true);
    setManageTab(initialTab);
    setView('manage');
    try {
      const [detailRes, analyticsRes] = await Promise.all([
        apiRequest<{ campaign: VaultCampaignDetail }>(
          `/api/vault/campaigns/${encodeURIComponent(campaignId)}?recordView=false`,
          { requireToken: true },
        ),
        apiRequest<VaultWriterCampaignAnalytics>(
          `/api/writer/vault/campaigns/${encodeURIComponent(campaignId)}/analytics`,
          { requireToken: true },
        ),
      ]);
      setManagedCampaign(detailRes.campaign);
      setAnalytics(analyticsRes);
      const div = Math.pow(10, detailRes.campaign.minorUnits);
      const avail = analyticsRes.financials.remainingDisbursableMinor;
      setDisbAmountMajor(avail > 0 ? String(avail / div) : '');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not load campaign management view.');
      setView('list');
    } finally {
      setLoadingManage(false);
    }
  };

  const handleCoverUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadingCover(true);
    try {
      const url = await uploadImage(file);
      if (url) {
        setCoverImage(url);
        showToast('Campaign cover uploaded');
      }
    } finally {
      setUploadingCover(false);
    }
  };

  const handleSaveCampaign = async (submitAfterSave = false) => {
    setSaving(true);
    if (submitAfterSave) setSubmittingReview(true);
    try {
      const payload = {
        title: title.trim(),
        shortSummary: shortSummary.trim(),
        description: description.trim(),
        categoryId: categoryId || null,
        genre,
        currency,
        fundingTargetMinor: Math.round((Number(fundingTargetMajor) || 0) * divisor),
        deadlineAt: new Date(`${deadlineDate}T23:59:59.000Z`).toISOString(),
        whyNeeded: whyNeeded.trim(),
        expectedOutcome: expectedOutcome.trim(),
        sampleExcerpt: sampleExcerpt.trim() || null,
        coverImage,
        coverTheme,
        supporterAckMode,
        supportingLinks: links.filter((l) => l.label.trim() && l.url.trim()),
        budgetItems: budgetRows
          .filter((b) => b.label.trim() && Number(b.amountMajor) > 0)
          .map((b) => ({
            label: b.label.trim(),
            description: b.description.trim(),
            amountMinor: Math.round(Number(b.amountMajor) * divisor),
          })),
        timelines: timelineRows
          .filter((t) => t.stageTitle.trim())
          .map((t) => ({
            stageTitle: t.stageTitle.trim(),
            description: t.description.trim(),
            targetDateLabel: t.targetDateLabel.trim(),
            status: t.status,
          })),
        rewards: rewardRows
          .filter((rw) => rw.title.trim())
          .map((rw) => ({
            title: rw.title.trim(),
            description: rw.description.trim(),
            rewardType: rw.rewardType,
            minContributionMinor: Math.round((Number(rw.minContributionMajor) || 0) * divisor),
            deliveryConditions: rw.deliveryConditions.trim(),
          })),
      };

      const saved = editingId
        ? await apiRequest<{ campaign: VaultCampaignDetail }>(
            `/api/writer/vault/campaigns/${encodeURIComponent(editingId)}`,
            { method: 'PUT', body: payload, requireToken: true },
          )
        : await apiRequest<{ campaign: VaultCampaignDetail }>('/api/writer/vault/campaigns', {
            method: 'POST',
            body: payload,
            requireToken: true,
          });

      setEditingId(saved.campaign.id);

      if (submitAfterSave) {
        await apiRequest(`/api/writer/vault/campaigns/${encodeURIComponent(saved.campaign.id)}/submit`, {
          method: 'POST',
          requireToken: true,
        });
        showToast('Campaign submitted for administrative review');
        await loadData();
        setView('list');
      } else {
        showToast('Campaign draft saved');
        await loadData();
      }
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not save campaign.');
    } finally {
      setSaving(false);
      setSubmittingReview(false);
    }
  };

  const handleQuickSubmit = async (campaignId: string) => {
    try {
      await apiRequest(`/api/writer/vault/campaigns/${encodeURIComponent(campaignId)}/submit`, {
        method: 'POST',
        requireToken: true,
      });
      showToast('Campaign submitted for administrative review');
      await loadData();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not submit campaign.');
    }
  };

  const handlePostUpdate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!managedCampaign) return;
    setPostingUpdate(true);
    try {
      await apiRequest(
        `/api/writer/vault/campaigns/${encodeURIComponent(managedCampaign.id)}/updates`,
        {
          method: 'POST',
          requireToken: true,
          body: {
            title: updateTitle.trim(),
            body: updateBody.trim(),
            updateType,
          },
        },
      );
      setUpdateTitle('');
      setUpdateBody('');
      showToast('Update published & supporters notified');
      await openManageCampaign(managedCampaign.id, 'updates');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not publish update.');
    } finally {
      setPostingUpdate(false);
    }
  };

  const handleRequestDisbursement = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!managedCampaign) return;
    const div = Math.pow(10, managedCampaign.minorUnits);
    const amountMinor = Math.round((Number(disbAmountMajor) || 0) * div);
    setSubmittingDisb(true);
    try {
      await apiRequest(
        `/api/writer/vault/campaigns/${encodeURIComponent(managedCampaign.id)}/disbursements`,
        {
          method: 'POST',
          requireToken: true,
          body: { amountMinor, writerNote: disbNote.trim() },
        },
      );
      setDisbNote('');
      showToast('Disbursement request submitted for manual admin review');
      await openManageCampaign(managedCampaign.id, 'disbursements');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not submit disbursement request.');
    } finally {
      setSubmittingDisb(false);
    }
  };

  if (!authLoading && !currentUser) {
    return (
      <AppShell>
        <div className="py-16 text-center space-y-4">
          <h1 className="font-serif text-2xl font-semibold text-ink">Writer Book Vault</h1>
          <p className="text-sm text-secondary max-w-md mx-auto">
            Sign in to create and manage Book Vault funding campaigns for your publishing projects.
          </p>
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
      {/* Header */}
      <header className="pb-6 border-b border-hairline flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div className="space-y-1">
          <div className="text-[11px] font-mono uppercase tracking-[0.14em] text-secondary">
            Writer Workspace · Book Vault
          </div>
          <h1 className="font-serif text-3xl sm:text-[34px] font-semibold tracking-tight text-ink">
            Publishing Funding Campaigns
          </h1>
          <p className="text-sm text-secondary max-w-2xl">
            Raise reader support for editing, cover design, layout, printing, or research while
            retaining full freedom to hire your own editors, designers, and printers.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {view !== 'list' ? (
            <button
              type="button"
              onClick={() => setView('list')}
              className="px-3.5 py-2 rounded-lg border border-hairline text-xs font-semibold text-ink hover:bg-subtle cursor-pointer"
            >
              Back to My Campaigns
            </button>
          ) : (
            <button
              type="button"
              onClick={resetEditorForNew}
              className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-lg bg-cta text-cta-fg text-xs font-semibold hover:opacity-90 cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              <span>New Campaign</span>
            </button>
          )}
        </div>
      </header>

      {error && <div className="py-6 text-sm text-secondary">{error}</div>}

      {/* VIEW 1: CAMPAIGN LIST */}
      {view === 'list' && (
        <section className="py-6 space-y-5">
          {fundingConfig && (
            <div className="p-4 rounded-xl bg-elevated/70 border border-hairline text-xs text-secondary flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div>
                <strong className="text-ink">Approval &amp; Disbursement Policy:</strong> Campaigns
                require admin approval before going live. Platform commission:{' '}
                <span className="font-mono text-ink">
                  {(fundingConfig.platformCommissionBps / 100).toFixed(2)}%
                </span>
                . Disbursements are manually reviewed before settlement.
              </div>
              <button
                type="button"
                onClick={() => navigate('writer-earnings')}
                className="text-xs font-semibold text-ink underline underline-offset-2 shrink-0 cursor-pointer"
              >
                Payout Profile
              </button>
            </div>
          )}

          {loading ? (
            <div className="space-y-4">
              <div className="h-32 rounded-xl bg-elevated animate-pulse" />
              <div className="h-32 rounded-xl bg-elevated animate-pulse" />
            </div>
          ) : campaigns.length === 0 ? (
            <div className="py-16 px-6 text-center rounded-xl bg-card border border-hairline space-y-3">
              <Coins className="w-7 h-7 mx-auto text-muted" />
              <h2 className="font-serif text-2xl font-semibold text-ink">
                No Book Vault campaigns yet
              </h2>
              <p className="text-sm text-secondary max-w-md mx-auto">
                Create a draft campaign with your itemized publishing budget and project timeline,
                then submit it for administrative review.
              </p>
              <button
                type="button"
                onClick={resetEditorForNew}
                className="px-4 py-2.5 rounded-lg bg-cta text-cta-fg text-xs font-semibold cursor-pointer"
              >
                Create your first campaign
              </button>
            </div>
          ) : (
            <div className="space-y-4">
              {campaigns.map((c) => {
                const canEdit = [
                  'draft',
                  'revision_requested',
                  'rejected',
                  'submitted',
                  'published',
                  'paused',
                ].includes(c.status);
                const canSubmit =
                  c.status === 'draft' ||
                  c.status === 'revision_requested' ||
                  c.status === 'rejected';
                const canManage = ['published', 'paused', 'completed'].includes(c.status);
                const isRevisionOrRejected =
                  c.status === 'revision_requested' || c.status === 'rejected';
                return (
                  <div
                    key={c.id}
                    className="p-5 rounded-xl bg-card border border-hairline space-y-4"
                  >
                    <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4">
                      <div className="space-y-1.5 min-w-0">
                        <div className="flex flex-wrap items-center gap-2 text-[11px] font-mono">
                          <span
                            className={`px-2 py-0.5 rounded font-semibold ${
                              c.status === 'published'
                                ? 'bg-highlight text-ink'
                                : c.status === 'rejected' ||
                                    c.status === 'cancelled' ||
                                    c.status === 'revision_requested'
                                  ? 'bg-elevated text-apricot-ink border border-hairline'
                                  : 'bg-elevated text-secondary border border-hairline'
                            }`}
                          >
                            {STATUS_LABEL[c.status]}
                          </span>
                          <span className="text-muted">
                            {c.categoryName} · {c.genre} · {c.currency}
                          </span>
                        </div>
                        <h2 className="font-serif text-xl font-semibold text-ink">{c.title}</h2>
                        <p className="text-xs text-secondary line-clamp-2">{c.shortSummary}</p>
                      </div>

                      <div className="text-left sm:text-right shrink-0 space-y-0.5">
                        <div className="font-mono text-base font-semibold text-ink tabular-nums">
                          {formatMoneyMinor(c.financials.grossRaisedMinor, c.currency, c.minorUnits)}{' '}
                          <span className="text-xs font-normal text-muted">
                            / {formatMoneyMinor(c.fundingTargetMinor, c.currency, c.minorUnits)}
                          </span>
                        </div>
                        <div className="text-xs text-muted tabular-nums">
                          {c.financials.percentFunded}% funded · {c.financials.supportersCount}{' '}
                          supporters · {c.viewsCount} views
                        </div>
                      </div>
                    </div>

                    {c.reviewFeedback && (
                      <div className="p-3 rounded-lg bg-elevated border border-apricot/40 text-xs text-secondary flex items-start gap-2">
                        <AlertTriangle className="w-4 h-4 text-apricot-ink shrink-0 mt-0.5" />
                        <div>
                          <strong className="text-ink">
                            {c.status === 'revision_requested'
                              ? 'Administrator Requested Changes:'
                              : c.status === 'rejected'
                                ? 'Administrator Rejection Feedback:'
                                : 'Admin Review Feedback:'}
                          </strong>{' '}
                          {c.reviewFeedback}
                        </div>
                      </div>
                    )}

                    <div className="pt-3 border-t border-hairline flex flex-wrap items-center justify-between gap-2">
                      <div className="text-xs text-muted">
                        Deadline: {c.deadlineLabel} · Updated {c.updatedAt}
                      </div>
                      <div className="flex flex-wrap items-center gap-2">
                        {canEdit && (
                          <button
                            type="button"
                            onClick={() => openEditorForCampaign(c.id)}
                            className="px-3 py-1.5 rounded-md border border-hairline text-xs font-medium text-ink hover:bg-subtle cursor-pointer"
                          >
                            {isRevisionOrRejected ? 'Revise Campaign' : 'Edit Details'}
                          </button>
                        )}
                        {canSubmit && (
                          <button
                            type="button"
                            onClick={() => handleQuickSubmit(c.id)}
                            className="px-3 py-1.5 rounded-md bg-cta text-cta-fg text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                          >
                            <Send className="w-3.5 h-3.5" />
                            <span>
                              {isRevisionOrRejected ? 'Resubmit for Review' : 'Submit for Review'}
                            </span>
                          </button>
                        )}
                        {canManage && (
                          <>
                            <button
                              type="button"
                              onClick={() => openManageCampaign(c.id, 'updates')}
                              className="px-3 py-1.5 rounded-md border border-border-strong text-xs font-semibold text-ink hover:bg-subtle cursor-pointer"
                            >
                              Updates &amp; Analytics
                            </button>
                            <button
                              type="button"
                              onClick={() => openManageCampaign(c.id, 'disbursements')}
                              className="px-3 py-1.5 rounded-md bg-highlight text-ink text-xs font-semibold cursor-pointer"
                            >
                              Funds &amp; Disbursements
                            </button>
                          </>
                        )}
                        <button
                          type="button"
                          onClick={() => navigate('vault', c.slug)}
                          className="px-2.5 py-1.5 rounded-md text-xs font-medium text-secondary hover:text-ink inline-flex items-center gap-1 cursor-pointer"
                        >
                          <span>Preview</span>
                          <ArrowUpRight className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      )}

      {/* VIEW 2: CAMPAIGN CREATOR & EDITOR */}
      {view === 'editor' && (
        <section className="py-6 space-y-8">
          {editingFeedback && (
            <div className="p-4 rounded-xl bg-elevated border border-apricot/40 text-xs text-secondary flex items-start gap-2.5">
              <AlertTriangle className="w-4 h-4 text-apricot-ink shrink-0 mt-0.5" />
              <div className="space-y-0.5">
                <div className="font-semibold text-ink">
                  {editingStatus === 'revision_requested'
                    ? 'Administrator Requested Changes Before Approval'
                    : 'Administrator Review Feedback'}
                </div>
                <p>{editingFeedback}</p>
              </div>
            </div>
          )}
          {/* Core Identity & Market */}
          <div className="p-6 rounded-xl bg-card border border-hairline space-y-5">
            <h2 className="font-serif text-xl font-semibold text-ink">
              1. Publishing Project Overview
            </h2>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="md:col-span-2">
                <label className="block text-xs font-medium text-secondary mb-1">
                  Campaign Title *
                </label>
                <input
                  type="text"
                  required
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="e.g. Print & Editorial Edition of The Salt Meridian"
                  className="w-full px-3.5 py-2.5 rounded-lg bg-canvas border border-hairline text-sm text-ink"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-secondary mb-1">
                  Project Category *
                </label>
                <select
                  value={categoryId}
                  onChange={(e) => setCategoryId(e.target.value)}
                  className="w-full px-3 py-2.5 rounded-lg bg-canvas border border-hairline text-sm text-ink"
                >
                  {categories.map((cat) => (
                    <option key={cat.id} value={cat.id}>
                      {cat.name}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-medium text-secondary mb-1">
                  Literary Genre *
                </label>
                <select
                  value={genre}
                  onChange={(e) => setGenre(e.target.value)}
                  className="w-full px-3 py-2.5 rounded-lg bg-canvas border border-hairline text-sm text-ink"
                >
                  {GENRE_LIST.map((g) => (
                    <option key={g} value={g}>
                      {g}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-medium text-secondary mb-1">
                  Market &amp; Currency (Paystack Availability) *
                </label>
                <select
                  value={currency}
                  onChange={(e) => setCurrency(e.target.value)}
                  className="w-full px-3 py-2.5 rounded-lg bg-canvas border border-hairline text-sm text-ink"
                >
                  {markets.map((m) => (
                    <option
                      key={m.countryCode}
                      value={m.currency}
                      disabled={!m.enabled || m.providerAvailability === 'requires_additional_provider'}
                    >
                      {m.countryName} ({m.currency}) —{' '}
                      {m.providerAvailability === 'supported'
                        ? 'Supported'
                        : m.providerAvailability === 'limited'
                          ? 'Limited (Separate Country Account)'
                          : 'Unavailable (Requires Additional Provider)'}
                    </option>
                  ))}
                </select>
                {selectedMarket && (
                  <p className="mt-1 text-[11px] text-muted">{selectedMarket.availabilityReason}</p>
                )}
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-secondary mb-1">
                    Funding Target ({currency}) *
                  </label>
                  <input
                    type="number"
                    min="1"
                    step={minorUnits === 0 ? '1' : '0.01'}
                    value={fundingTargetMajor}
                    onChange={(e) => setFundingTargetMajor(e.target.value)}
                    className="w-full px-3 py-2.5 rounded-lg bg-canvas border border-hairline font-mono text-sm text-ink"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-secondary mb-1">
                    Campaign Deadline *
                  </label>
                  <input
                    type="date"
                    value={deadlineDate}
                    onChange={(e) => setDeadlineDate(e.target.value)}
                    className="w-full px-3 py-2.5 rounded-lg bg-canvas border border-hairline text-sm text-ink"
                  />
                </div>
              </div>

              <div className="md:col-span-2">
                <label className="block text-xs font-medium text-secondary mb-1">
                  Short Summary (1–2 sentences shown on discovery cards) *
                </label>
                <textarea
                  rows={2}
                  value={shortSummary}
                  onChange={(e) => setShortSummary(e.target.value)}
                  placeholder="Summarize what you are creating and what reader support will unlock..."
                  className="w-full px-3.5 py-2.5 rounded-lg bg-canvas border border-hairline text-sm text-ink"
                />
              </div>

              <div className="md:col-span-2">
                <label className="block text-xs font-medium text-secondary mb-1">
                  Full Project Story &amp; Publishing Plan *
                </label>
                <textarea
                  rows={5}
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="Tell readers about the manuscript, creative vision, and publishing roadmap..."
                  className="w-full px-3.5 py-2.5 rounded-lg bg-canvas border border-hairline text-sm text-ink"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-secondary mb-1">
                  Why Funding Is Needed *
                </label>
                <textarea
                  rows={3}
                  value={whyNeeded}
                  onChange={(e) => setWhyNeeded(e.target.value)}
                  placeholder="Explain the specific publishing bottlenecks funding solves..."
                  className="w-full px-3 py-2 rounded-lg bg-canvas border border-hairline text-sm text-ink"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-secondary mb-1">
                  Expected Publishing Outcome *
                </label>
                <textarea
                  rows={3}
                  value={expectedOutcome}
                  onChange={(e) => setExpectedOutcome(e.target.value)}
                  placeholder="Describe the finished work readers can expect once complete..."
                  className="w-full px-3 py-2 rounded-lg bg-canvas border border-hairline text-sm text-ink"
                />
              </div>

              {/* Cover Upload & Theme */}
              <div className="md:col-span-2 pt-2 border-t border-hairline flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div className="space-y-1">
                  <div className="text-xs font-medium text-secondary">Campaign Cover Image</div>
                  <div className="flex items-center gap-2">
                    <label className="inline-flex items-center gap-1.5 px-3 py-2 rounded-md border border-hairline bg-elevated text-xs font-medium text-ink hover:bg-subtle cursor-pointer">
                      <ImageIcon className="w-3.5 h-3.5" />
                      <span>{uploadingCover ? 'Uploading...' : 'Upload cover'}</span>
                      <input
                        type="file"
                        accept="image/*"
                        onChange={handleCoverUpload}
                        className="hidden"
                      />
                    </label>
                    {coverImage && (
                      <button
                        type="button"
                        onClick={() => setCoverImage(null)}
                        className="text-xs text-muted hover:text-ink cursor-pointer"
                      >
                        Remove
                      </button>
                    )}
                  </div>
                </div>
                <div className="flex items-center gap-2 text-xs">
                  <span className="text-secondary">Fallback cover tone:</span>
                  {(['teal', 'mint', 'violet', 'apricot', 'forest'] as CoverTheme[]).map((t) => (
                    <button
                      key={t}
                      type="button"
                      onClick={() => setCoverTheme(t)}
                      className={`px-2.5 py-1 rounded capitalize cursor-pointer ${
                        coverTheme === t
                          ? 'bg-cta text-cta-fg font-semibold'
                          : 'border border-hairline text-secondary'
                      }`}
                    >
                      {t}
                    </button>
                  ))}
                </div>
              </div>

              <div className="md:col-span-2">
                <label className="block text-xs font-medium text-secondary mb-1">
                  Optional Writing Excerpt or Sample Passage
                </label>
                <textarea
                  rows={3}
                  value={sampleExcerpt}
                  onChange={(e) => setSampleExcerpt(e.target.value)}
                  placeholder="Share an opening passage or poem from the work in progress..."
                  className="w-full px-3.5 py-2.5 rounded-lg bg-canvas border border-hairline font-serif text-sm text-ink"
                />
              </div>
            </div>
          </div>

          {/* 2. Itemized Publishing Budget */}
          <div className="p-6 rounded-xl bg-card border border-hairline space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="font-serif text-xl font-semibold text-ink">
                  2. Itemized Publishing Budget
                </h2>
                <p className="text-xs text-secondary">
                  Show readers transparently how funds will be allocated. You remain free to choose
                  your own independent vendors.
                </p>
              </div>
              <div className="font-mono text-xs text-ink tabular-nums">
                Itemized sum:{' '}
                <strong>
                  {formatMoneyMinor(Math.round(computedBudgetMajor * divisor), currency, minorUnits)}
                </strong>{' '}
                vs Target:{' '}
                <strong>
                  {formatMoneyMinor(
                    Math.round((Number(fundingTargetMajor) || 0) * divisor),
                    currency,
                    minorUnits,
                  )}
                </strong>
              </div>
            </div>

            <div className="space-y-2.5">
              {budgetRows.map((row, idx) => (
                <div key={idx} className="grid grid-cols-1 sm:grid-cols-12 gap-2 items-start">
                  <input
                    type="text"
                    value={row.label}
                    onChange={(e) =>
                      setBudgetRows((prev) =>
                        prev.map((r, i) => (i === idx ? { ...r, label: e.target.value } : r)),
                      )
                    }
                    placeholder="Expense item (e.g. Copyediting)"
                    className="sm:col-span-4 px-3 py-2 rounded-md bg-canvas border border-hairline text-xs text-ink"
                  />
                  <input
                    type="text"
                    value={row.description}
                    onChange={(e) =>
                      setBudgetRows((prev) =>
                        prev.map((r, i) =>
                          i === idx ? { ...r, description: e.target.value } : r,
                        ),
                      )
                    }
                    placeholder="Brief note (optional)"
                    className="sm:col-span-5 px-3 py-2 rounded-md bg-canvas border border-hairline text-xs text-ink"
                  />
                  <div className="sm:col-span-3 flex items-center gap-1.5">
                    <input
                      type="number"
                      min="1"
                      value={row.amountMajor}
                      onChange={(e) =>
                        setBudgetRows((prev) =>
                          prev.map((r, i) =>
                            i === idx ? { ...r, amountMajor: e.target.value } : r,
                          ),
                        )
                      }
                      placeholder={currency}
                      className="w-full px-3 py-2 rounded-md bg-canvas border border-hairline font-mono text-xs text-ink"
                    />
                    <button
                      type="button"
                      onClick={() =>
                        setBudgetRows((prev) => prev.filter((_, i) => i !== idx))
                      }
                      aria-label="Remove budget item"
                      className="p-2 text-muted hover:text-ink cursor-pointer"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
            <button
              type="button"
              onClick={() =>
                setBudgetRows((prev) => [...prev, { label: '', description: '', amountMajor: '' }])
              }
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-ink hover:text-secondary cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Add budget line item</span>
            </button>
          </div>

          {/* 3. Project Timeline */}
          <div className="p-6 rounded-xl bg-card border border-hairline space-y-4">
            <h2 className="font-serif text-xl font-semibold text-ink">3. Project Timeline</h2>
            <div className="space-y-2.5">
              {timelineRows.map((row, idx) => (
                <div key={idx} className="grid grid-cols-1 sm:grid-cols-12 gap-2 items-start">
                  <input
                    type="text"
                    value={row.stageTitle}
                    onChange={(e) =>
                      setTimelineRows((prev) =>
                        prev.map((r, i) =>
                          i === idx ? { ...r, stageTitle: e.target.value } : r,
                        ),
                      )
                    }
                    placeholder="Milestone title"
                    className="sm:col-span-4 px-3 py-2 rounded-md bg-canvas border border-hairline text-xs text-ink"
                  />
                  <input
                    type="text"
                    value={row.targetDateLabel}
                    onChange={(e) =>
                      setTimelineRows((prev) =>
                        prev.map((r, i) =>
                          i === idx ? { ...r, targetDateLabel: e.target.value } : r,
                        ),
                      )
                    }
                    placeholder="Target window (e.g. Q3 2026)"
                    className="sm:col-span-3 px-3 py-2 rounded-md bg-canvas border border-hairline text-xs text-ink"
                  />
                  <div className="sm:col-span-5 flex items-center gap-1.5">
                    <input
                      type="text"
                      value={row.description}
                      onChange={(e) =>
                        setTimelineRows((prev) =>
                          prev.map((r, i) =>
                            i === idx ? { ...r, description: e.target.value } : r,
                          ),
                        )
                      }
                      placeholder="What happens in this stage?"
                      className="w-full px-3 py-2 rounded-md bg-canvas border border-hairline text-xs text-ink"
                    />
                    <button
                      type="button"
                      onClick={() =>
                        setTimelineRows((prev) => prev.filter((_, i) => i !== idx))
                      }
                      aria-label="Remove timeline stage"
                      className="p-2 text-muted hover:text-ink cursor-pointer"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
            <button
              type="button"
              onClick={() =>
                setTimelineRows((prev) => [
                  ...prev,
                  { stageTitle: '', description: '', targetDateLabel: '', status: 'planned' },
                ])
              }
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-ink hover:text-secondary cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Add timeline stage</span>
            </button>
          </div>

          {/* 4. Optional Non-Financial Supporter Recognition & Privacy */}
          <div className="p-6 rounded-xl bg-card border border-hairline space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="font-serif text-xl font-semibold text-ink">
                  4. Supporter Recognition &amp; Privacy
                </h2>
                <p className="text-xs text-secondary">
                  Optional non-financial acknowledgements (thank-you notes, book credits, early
                  digital access). Do not promise equity, profit share, or platform-managed physical
                  shipping.
                </p>
              </div>
              <select
                value={supporterAckMode}
                onChange={(e) =>
                  setSupporterAckMode(
                    e.target.value === 'anonymous_only' ? 'anonymous_only' : 'public_allowed',
                  )
                }
                className="px-3 py-1.5 rounded-md bg-canvas border border-hairline text-xs text-ink"
              >
                <option value="public_allowed">Supporters choose public or anonymous</option>
                <option value="anonymous_only">Anonymous supporters only</option>
              </select>
            </div>

            <div className="space-y-3">
              {rewardRows.map((rw, idx) => (
                <div
                  key={idx}
                  className="p-4 rounded-lg bg-canvas border border-hairline space-y-2.5"
                >
                  <div className="grid grid-cols-1 sm:grid-cols-12 gap-2">
                    <input
                      type="text"
                      value={rw.title}
                      onChange={(e) =>
                        setRewardRows((prev) =>
                          prev.map((r, i) => (i === idx ? { ...r, title: e.target.value } : r)),
                        )
                      }
                      placeholder="Recognition title"
                      className="sm:col-span-5 px-3 py-2 rounded-md bg-card border border-hairline text-xs text-ink"
                    />
                    <select
                      value={rw.rewardType}
                      onChange={(e) =>
                        setRewardRows((prev) =>
                          prev.map((r, i) =>
                            i === idx
                              ? { ...r, rewardType: e.target.value as VaultRewardType }
                              : r,
                          ),
                        )
                      }
                      className="sm:col-span-4 px-3 py-2 rounded-md bg-card border border-hairline text-xs text-ink"
                    >
                      <option value="book_acknowledgement">Book acknowledgement</option>
                      <option value="public_acknowledgement">Public supporter wall credit</option>
                      <option value="thank_you_message">Personal thank-you note</option>
                      <option value="early_access">Early digital chapter access</option>
                      <option value="other_non_financial">Other non-financial recognition</option>
                    </select>
                    <div className="sm:col-span-3 flex items-center gap-1.5">
                      <input
                        type="number"
                        min="1"
                        value={rw.minContributionMajor}
                        onChange={(e) =>
                          setRewardRows((prev) =>
                            prev.map((r, i) =>
                              i === idx ? { ...r, minContributionMajor: e.target.value } : r,
                            ),
                          )
                        }
                        placeholder={`Min ${currency}`}
                        className="w-full px-3 py-2 rounded-md bg-card border border-hairline font-mono text-xs text-ink"
                      />
                      <button
                        type="button"
                        onClick={() => setRewardRows((prev) => prev.filter((_, i) => i !== idx))}
                        className="p-2 text-muted hover:text-ink cursor-pointer"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    <input
                      type="text"
                      value={rw.description}
                      onChange={(e) =>
                        setRewardRows((prev) =>
                          prev.map((r, i) =>
                            i === idx ? { ...r, description: e.target.value } : r,
                          ),
                        )
                      }
                      placeholder="Recognition description"
                      className="px-3 py-2 rounded-md bg-card border border-hairline text-xs text-ink"
                    />
                    <input
                      type="text"
                      value={rw.deliveryConditions}
                      onChange={(e) =>
                        setRewardRows((prev) =>
                          prev.map((r, i) =>
                            i === idx ? { ...r, deliveryConditions: e.target.value } : r,
                          ),
                        )
                      }
                      placeholder="Clear terms & conditions"
                      className="px-3 py-2 rounded-md bg-card border border-hairline text-xs text-ink"
                    />
                  </div>
                </div>
              ))}
            </div>
            <button
              type="button"
              onClick={() =>
                setRewardRows((prev) => [
                  ...prev,
                  {
                    title: '',
                    description: '',
                    rewardType: 'public_acknowledgement',
                    minContributionMajor: '5000',
                    deliveryConditions: '',
                  },
                ])
              }
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-ink hover:text-secondary cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Add recognition option</span>
            </button>
          </div>

          {/* Optional Supporting Links */}
          <div className="p-6 rounded-xl bg-card border border-hairline space-y-3">
            <h2 className="text-sm font-semibold text-ink">
              5. Optional Supporting Links (portfolio, publisher, sample chapter)
            </h2>
            {links.map((lnk, idx) => (
              <div key={idx} className="grid grid-cols-1 sm:grid-cols-12 gap-2">
                <input
                  type="text"
                  value={lnk.label}
                  onChange={(e) =>
                    setLinks((prev) =>
                      prev.map((l, i) => (i === idx ? { ...l, label: e.target.value } : l)),
                    )
                  }
                  placeholder="Label"
                  className="sm:col-span-4 px-3 py-2 rounded-md bg-canvas border border-hairline text-xs text-ink"
                />
                <div className="sm:col-span-8 flex items-center gap-1.5">
                  <input
                    type="url"
                    value={lnk.url}
                    onChange={(e) =>
                      setLinks((prev) =>
                        prev.map((l, i) => (i === idx ? { ...l, url: e.target.value } : l)),
                      )
                    }
                    placeholder="https://..."
                    className="w-full px-3 py-2 rounded-md bg-canvas border border-hairline text-xs text-ink"
                  />
                  <button
                    type="button"
                    onClick={() => setLinks((prev) => prev.filter((_, i) => i !== idx))}
                    className="p-2 text-muted hover:text-ink cursor-pointer"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>
            ))}
            <button
              type="button"
              onClick={() => setLinks((prev) => [...prev, { label: '', url: '' }])}
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-ink hover:text-secondary cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Add supporting link</span>
            </button>
          </div>

          {/* Save & Submit Footer */}
          <div className="flex flex-wrap items-center justify-end gap-3 pt-2">
            <button
              type="button"
              onClick={() => setView('list')}
              className="px-4 py-2.5 rounded-lg border border-hairline text-xs font-medium text-secondary hover:text-ink cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={saving}
              onClick={() => handleSaveCampaign(false)}
              className="px-4 py-2.5 rounded-lg border border-border-strong bg-card text-xs font-semibold text-ink hover:bg-subtle cursor-pointer disabled:opacity-60"
            >
              {saving && !submittingReview ? 'Saving...' : 'Save Draft'}
            </button>
            <button
              type="button"
              disabled={saving}
              onClick={() => handleSaveCampaign(true)}
              className="px-5 py-2.5 rounded-lg bg-cta text-cta-fg text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
            >
              <Send className="w-3.5 h-3.5" />
              <span>{submittingReview ? 'Submitting...' : 'Save & Submit for Review'}</span>
            </button>
          </div>
        </section>
      )}

      {/* VIEW 3: MANAGE LIVE CAMPAIGN (UPDATES, ANALYTICS, DISBURSEMENTS) */}
      {view === 'manage' && (
        <section className="py-6 space-y-6">
          {loadingManage || !managedCampaign || !analytics ? (
            <div className="h-64 rounded-xl bg-elevated animate-pulse" />
          ) : (
            <>
              <div className="p-5 rounded-xl bg-card border border-hairline flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div>
                  <div className="text-[11px] font-mono uppercase tracking-wider text-muted">
                    {STATUS_LABEL[managedCampaign.status]} · {managedCampaign.currency}
                  </div>
                  <h2 className="font-serif text-2xl font-semibold text-ink">
                    {managedCampaign.title}
                  </h2>
                </div>
                <button
                  type="button"
                  onClick={() => navigate('vault', managedCampaign.slug)}
                  className="px-3.5 py-2 rounded-md border border-hairline text-xs font-semibold text-ink hover:bg-subtle inline-flex items-center gap-1.5 self-start cursor-pointer"
                >
                  <span>View Public Page</span>
                  <ArrowUpRight className="w-3.5 h-3.5" />
                </button>
              </div>

              {/* Manage Sub-Tabs */}
              <div className="flex items-center gap-2 border-b border-hairline pb-2">
                {(
                  [
                    { id: 'updates', label: 'Campaign Updates', icon: MessageSquarePlus },
                    { id: 'analytics', label: 'Analytics & Supporters', icon: BarChart3 },
                    { id: 'disbursements', label: 'Funds & Disbursements', icon: Wallet },
                  ] as const
                ).map((t) => {
                  const Icon = t.icon;
                  return (
                    <button
                      key={t.id}
                      type="button"
                      onClick={() => setManageTab(t.id)}
                      className={`px-3.5 py-2 rounded-md text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer ${
                        manageTab === t.id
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

              {/* Tab: Campaign Updates */}
              {manageTab === 'updates' && (
                <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
                  <form
                    onSubmit={handlePostUpdate}
                    className="lg:col-span-5 p-5 rounded-xl bg-card border border-hairline space-y-3 h-fit"
                  >
                    <h3 className="text-sm font-semibold text-ink">Publish a Progress Update</h3>
                    <p className="text-xs text-secondary">
                      Supporters and readers who saved this campaign will automatically be notified.
                    </p>
                    <div>
                      <label className="block text-xs text-secondary mb-1">Update type</label>
                      <select
                        value={updateType}
                        onChange={(e) => setUpdateType(e.target.value as VaultUpdateType)}
                        className="w-full px-3 py-2 rounded-md bg-canvas border border-hairline text-xs text-ink"
                      >
                        <option value="progress">Progress update</option>
                        <option value="milestone">Milestone reached</option>
                        <option value="completed_stage">Completed project stage</option>
                        <option value="timeline_change">Timeline adjustment</option>
                        <option value="delay">Delay notice</option>
                        <option value="publishing_announcement">Publishing announcement</option>
                      </select>
                    </div>
                    <div>
                      <label className="block text-xs text-secondary mb-1">Headline</label>
                      <input
                        type="text"
                        required
                        value={updateTitle}
                        onChange={(e) => setUpdateTitle(e.target.value)}
                        placeholder="e.g. Copyediting draft completed!"
                        className="w-full px-3 py-2 rounded-md bg-canvas border border-hairline text-xs text-ink"
                      />
                    </div>
                    <div>
                      <label className="block text-xs text-secondary mb-1">Message</label>
                      <textarea
                        rows={4}
                        required
                        value={updateBody}
                        onChange={(e) => setUpdateBody(e.target.value)}
                        placeholder="Share what changed, what comes next, or thank your supporters..."
                        className="w-full px-3 py-2 rounded-md bg-canvas border border-hairline text-xs text-ink"
                      />
                    </div>
                    <button
                      type="submit"
                      disabled={postingUpdate}
                      className="w-full py-2.5 rounded-lg bg-cta text-cta-fg text-xs font-semibold cursor-pointer disabled:opacity-60"
                    >
                      {postingUpdate ? 'Publishing...' : 'Publish Update & Notify Supporters'}
                    </button>
                  </form>

                  <div className="lg:col-span-7 space-y-3">
                    <h3 className="text-sm font-semibold text-ink">
                      Published Updates ({managedCampaign.updates.length})
                    </h3>
                    {managedCampaign.updates.length === 0 ? (
                      <p className="text-xs text-secondary py-6">No updates published yet.</p>
                    ) : (
                      managedCampaign.updates.map((u) => (
                        <div
                          key={u.id}
                          className="p-4 rounded-xl bg-card border border-hairline space-y-1.5"
                        >
                          <div className="flex justify-between text-[11px] font-mono text-muted">
                            <span className="uppercase">{u.updateType.replace(/_/g, ' ')}</span>
                            <span>{u.createdAt}</span>
                          </div>
                          <div className="font-serif text-base font-semibold text-ink">
                            {u.title}
                          </div>
                          <p className="text-xs text-body whitespace-pre-line">{u.body}</p>
                        </div>
                      ))
                    )}
                  </div>
                </div>
              )}

              {/* Tab: Real Analytics & Supporters */}
              {manageTab === 'analytics' && (
                <div className="space-y-6">
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-3.5">
                    <div className="p-4 rounded-xl bg-card border border-hairline">
                      <div className="text-xs text-muted">Campaign Views</div>
                      <div className="mt-1 font-mono text-2xl font-semibold text-ink tabular-nums">
                        {analytics.viewsCount}
                      </div>
                    </div>
                    <div className="p-4 rounded-xl bg-card border border-hairline">
                      <div className="text-xs text-muted">Verified Contributions</div>
                      <div className="mt-1 font-mono text-2xl font-semibold text-ink tabular-nums">
                        {analytics.contributionsCount}
                      </div>
                    </div>
                    <div className="p-4 rounded-xl bg-card border border-hairline">
                      <div className="text-xs text-muted">Conversion Rate</div>
                      <div className="mt-1 font-mono text-2xl font-semibold text-ink tabular-nums">
                        {analytics.conversionRatePercent}%
                      </div>
                    </div>
                    <div className="p-4 rounded-xl bg-card border border-hairline">
                      <div className="text-xs text-muted">Percent Funded</div>
                      <div className="mt-1 font-mono text-2xl font-semibold text-deep-teal dark:text-fresh-mint tabular-nums">
                        {analytics.financials.percentFunded}%
                      </div>
                    </div>
                  </div>

                  {/* Traffic Sources */}
                  <div className="p-5 rounded-xl bg-card border border-hairline space-y-3">
                    <h3 className="text-sm font-semibold text-ink">Traffic Sources</h3>
                    {analytics.trafficSources.length === 0 ? (
                      <p className="text-xs text-secondary">No recorded public visits yet.</p>
                    ) : (
                      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                        {analytics.trafficSources.map((src) => (
                          <div
                            key={src.source}
                            className="p-3 rounded-lg bg-canvas border border-hairline"
                          >
                            <div className="text-[11px] font-mono text-muted capitalize">
                              {src.source.replace(/_/g, ' ')}
                            </div>
                            <div className="font-mono text-lg font-semibold text-ink tabular-nums">
                              {src.count}
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>

                  {/* Contributions Ledger (Respecting Anonymity & Privacy) */}
                  <div className="p-5 rounded-xl bg-card border border-hairline space-y-3">
                    <h3 className="text-sm font-semibold text-ink">
                      Verified Contributions ({analytics.contributions.length})
                    </h3>
                    {analytics.contributions.length === 0 ? (
                      <p className="text-xs text-secondary">No verified contributions yet.</p>
                    ) : (
                      <div className="overflow-x-auto">
                        <table className="w-full text-left text-xs">
                          <thead className="border-b border-hairline text-[11px] font-mono uppercase text-muted">
                            <tr>
                              <th className="py-2 pr-3">Supporter</th>
                              <th className="py-2 pr-3">Recognition / Note</th>
                              <th className="py-2 pr-3">Status</th>
                              <th className="py-2 text-right">Amount</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-hairline">
                            {analytics.contributions.map((c) => (
                              <tr key={c.id}>
                                <td className="py-3 pr-3">
                                  <div className="font-semibold text-ink">{c.displayName}</div>
                                  {c.contributorEmail && (
                                    <div className="text-[11px] text-muted">
                                      {c.contributorEmail}
                                    </div>
                                  )}
                                  <div className="text-[11px] text-muted">{c.contributedAt}</div>
                                </td>
                                <td className="py-3 pr-3 text-secondary">
                                  {c.rewardTitle && (
                                    <div className="font-medium text-ink">{c.rewardTitle}</div>
                                  )}
                                  {c.supporterMessage && <div>“{c.supporterMessage}”</div>}
                                </td>
                                <td className="py-3 pr-3 font-mono capitalize text-secondary">
                                  {c.status}
                                </td>
                                <td className="py-3 text-right font-mono font-semibold text-ink tabular-nums">
                                  {formatMoneyMinor(c.amountMinor, c.currency, c.minorUnits)}
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    )}
                  </div>
                </div>
              )}

              {/* Tab: Separate Financial Metrics & Manual Disbursement Requests */}
              {manageTab === 'disbursements' && (
                <div className="space-y-6">
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-3.5">
                    {[
                      { label: 'Gross Verified Raised', val: analytics.financials.grossRaisedMinor },
                      { label: 'Paystack Processing Fees', val: analytics.financials.processingFeesMinor },
                      { label: 'Platform Commission', val: analytics.financials.platformCommissionMinor },
                      { label: 'Refunds / Reversals', val: analytics.financials.refundedMinor },
                      { label: 'Net Campaign Funds', val: analytics.financials.netCampaignFundsMinor },
                      { label: 'Pending (Unverified)', val: analytics.financials.pendingFundsMinor },
                      { label: 'Disbursed to Date', val: analytics.financials.disbursedMinor },
                      {
                        label: 'Remaining Eligible',
                        val: analytics.financials.remainingDisbursableMinor,
                      },
                    ].map((m) => (
                      <div key={m.label} className="p-4 rounded-xl bg-card border border-hairline">
                        <div className="text-[11px] text-muted">{m.label}</div>
                        <div className="mt-1 font-mono text-lg font-semibold text-ink tabular-nums">
                          {formatMoneyMinor(
                            m.val,
                            managedCampaign.currency,
                            managedCampaign.minorUnits,
                          )}
                        </div>
                      </div>
                    ))}
                  </div>

                  <form
                    onSubmit={handleRequestDisbursement}
                    className="p-5 rounded-xl bg-card border border-hairline space-y-4"
                  >
                    <div>
                      <h3 className="text-sm font-semibold text-ink">
                        Request Manual Disbursement Review
                      </h3>
                      <p className="text-xs text-secondary mt-1">
                        Pending contributions are excluded. All Book Vault disbursements are
                        reviewed and settled manually by platform administration using your payout
                        profile from Writer Earnings &amp; Payouts.
                      </p>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <label className="block text-xs text-secondary mb-1">
                          Amount ({managedCampaign.currency})
                        </label>
                        <input
                          type="number"
                          min="1"
                          step={managedCampaign.minorUnits === 0 ? '1' : '0.01'}
                          required
                          value={disbAmountMajor}
                          onChange={(e) => setDisbAmountMajor(e.target.value)}
                          className="w-full px-3 py-2 rounded-md bg-canvas border border-hairline font-mono text-sm text-ink"
                        />
                      </div>
                      <div>
                        <label className="block text-xs text-secondary mb-1">
                          Publishing milestone note (optional)
                        </label>
                        <input
                          type="text"
                          value={disbNote}
                          onChange={(e) => setDisbNote(e.target.value)}
                          placeholder="e.g. Editor invoice & cover design deposit"
                          className="w-full px-3 py-2 rounded-md bg-canvas border border-hairline text-xs text-ink"
                        />
                      </div>
                    </div>
                    <button
                      type="submit"
                      disabled={
                        submittingDisb || analytics.financials.remainingDisbursableMinor <= 0
                      }
                      className="px-4 py-2.5 rounded-lg bg-cta text-cta-fg text-xs font-semibold cursor-pointer disabled:opacity-50"
                    >
                      {submittingDisb ? 'Submitting...' : 'Submit Disbursement Request'}
                    </button>
                  </form>

                  {analytics.disbursements.length > 0 && (
                    <div className="p-5 rounded-xl bg-card border border-hairline space-y-3">
                      <h3 className="text-sm font-semibold text-ink">Disbursement History</h3>
                      <div className="divide-y divide-hairline">
                        {analytics.disbursements.map((d) => (
                          <div
                            key={d.id}
                            className="py-3 flex flex-wrap items-center justify-between gap-3 text-xs"
                          >
                            <div>
                              <div className="font-semibold text-ink capitalize">
                                {d.status.replace(/_/g, ' ')} · {d.destinationSummary}
                              </div>
                              <div className="text-muted">
                                Requested {d.createdAt}
                                {d.disbursedAt ? ` · Disbursed ${d.disbursedAt}` : ''}
                                {d.providerReference ? ` · Ref: ${d.providerReference}` : ''}
                              </div>
                              {d.adminNote && (
                                <div className="text-secondary mt-0.5">Admin: {d.adminNote}</div>
                              )}
                            </div>
                            <div className="font-mono font-semibold text-ink tabular-nums">
                              {formatMoneyMinor(d.amountMinor, d.currency, d.minorUnits)}
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              )}
            </>
          )}
        </section>
      )}
    </AppShell>
  );
}
