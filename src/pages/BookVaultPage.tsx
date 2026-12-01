import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ArrowRight,
  Bookmark,
  BookmarkCheck,
  Calendar,
  Compass,
  PenLine,
  Search,
  Share2,
  Sparkles,
  Users,
} from 'lucide-react';
import { AppShell } from '../components/AppShell';
import { Avatar } from '../components/Avatar';
import { usePlatform } from '../context/PlatformContext';
import { apiRequest } from '../lib/api';
import { shareEntity } from '../lib/share';
import {
  formatMoneyMinor,
  GENRE_LIST,
  VaultCampaignSummary,
  VaultCategoryItem,
  VaultFundingConfigItem,
} from '../types/domain';

type DiscoveryTab =
  | 'all'
  | 'featured'
  | 'trending'
  | 'recent'
  | 'nearing_goal'
  | 'recently_updated'
  | 'recommended'
  | 'completed';

const COVER_THEME_CLASSES: Record<string, string> = {
  teal: 'bg-deep-teal text-cloud',
  mint: 'bg-fresh-mint text-deep-teal',
  violet: 'bg-digital-violet/25 text-ink',
  apricot: 'bg-apricot/30 text-ink',
  forest: 'bg-forest text-cloud',
};

export function BookVaultPage() {
  const { currentUser, navigate, openWriter, requireSignIn, showToast } = usePlatform();

  const [tab, setTab] = useState<DiscoveryTab>('all');
  const [category, setCategory] = useState<string>('all');
  const [genre, setGenre] = useState<string>('all');
  const [currency, setCurrency] = useState<string>('all');
  const [searchInput, setSearchInput] = useState('');
  const [searchQuery, setSearchQuery] = useState('');

  const [categories, setCategories] = useState<VaultCategoryItem[]>([]);
  const [fundingConfig, setFundingConfig] = useState<VaultFundingConfigItem | null>(null);
  const [campaigns, setCampaigns] = useState<VaultCampaignSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    apiRequest<{ categories: VaultCategoryItem[]; fundingConfig: VaultFundingConfigItem }>(
      '/api/vault/config',
    )
      .then((res) => {
        setCategories(res.categories);
        setFundingConfig(res.fundingConfig);
      })
      .catch(() => {});
  }, []);

  const fetchCampaigns = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams();
      params.set('tab', tab);
      if (category !== 'all') params.set('category', category);
      if (genre !== 'all') params.set('genre', genre);
      if (currency !== 'all') params.set('currency', currency);
      if (searchQuery.trim()) params.set('q', searchQuery.trim());
      const res = await apiRequest<{ campaigns: VaultCampaignSummary[] }>(
        `/api/vault/campaigns?${params.toString()}`,
      );
      setCampaigns(res.campaigns);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load Book Vault campaigns.');
    } finally {
      setLoading(false);
    }
  }, [tab, category, genre, currency, searchQuery]);

  useEffect(() => {
    fetchCampaigns();
  }, [fetchCampaigns]);

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setSearchQuery(searchInput.trim());
  };

  const handleToggleSave = async (campaign: VaultCampaignSummary) => {
    if (!requireSignIn({ section: 'vault' })) return;
    try {
      const res = await apiRequest<{ saved: boolean }>(
        `/api/vault/campaigns/${encodeURIComponent(campaign.id)}/save`,
        { method: 'POST', requireToken: true },
      );
      setCampaigns((prev) =>
        prev.map((c) => (c.id === campaign.id ? { ...c, isSaved: res.saved } : c)),
      );
      showToast(res.saved ? 'Campaign saved to your Library' : 'Removed from saved campaigns');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not update saved state.');
    }
  };

  const handleShare = async (campaign: VaultCampaignSummary) => {
    const res = await shareEntity({
      targetType: 'vault_campaign',
      targetId: campaign.id,
      slugOrId: campaign.slug,
      title: campaign.title,
      text: campaign.shortSummary || campaign.title,
    });
    if (res.channel === 'copy_link') {
      showToast('Campaign link copied to clipboard');
    }
  };

  const tabs: { id: DiscoveryTab; label: string }[] = useMemo(() => {
    const base: { id: DiscoveryTab; label: string }[] = [
      { id: 'all', label: 'All Campaigns' },
      { id: 'featured', label: 'Featured' },
      { id: 'trending', label: 'Trending' },
      { id: 'recent', label: 'Recently Launched' },
      { id: 'nearing_goal', label: 'Nearing Goal' },
      { id: 'recently_updated', label: 'Recently Updated' },
    ];
    if (currentUser) {
      base.push({ id: 'recommended', label: 'For You' });
    }
    base.push({ id: 'completed', label: 'Completed' });
    return base;
  }, [currentUser]);

  return (
    <AppShell>
      {/* Editorial Masthead */}
      <header className="pb-6 border-b border-hairline">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
          <div className="space-y-1.5 max-w-2xl">
            <div className="text-[11px] font-mono uppercase tracking-[0.14em] text-secondary">
              Book Vault · Reader-Backed Publishing Campaigns
            </div>
            <h1 className="font-serif text-3xl sm:text-[38px] font-semibold tracking-tight text-ink leading-tight">
              Support Independent Books &amp; Literary Work
            </h1>
            <p className="text-sm text-secondary leading-relaxed">
              Back writers raising transparent funds for editing, cover design, layout, printing,
              and research. Writers keep full creative independence over who they hire and how they
              publish.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => navigate('writer-vault')}
              className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-lg bg-cta text-cta-fg text-xs font-semibold hover:opacity-90 transition-opacity cursor-pointer whitespace-nowrap"
            >
              <PenLine className="w-3.5 h-3.5" />
              <span>Start a Campaign</span>
            </button>
          </div>
        </div>

        {/* Search & Filter Controls */}
        <div className="mt-6 flex flex-col lg:flex-row gap-3">
          <form onSubmit={handleSearchSubmit} className="flex-1 flex items-center gap-2">
            <div className="relative flex-1">
              <Search className="w-4 h-4 text-muted absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="search"
                value={searchInput}
                onChange={(e) => setSearchInput(e.target.value)}
                placeholder="Search campaigns by title, writer, genre, or keywords..."
                className="w-full pl-9 pr-3 py-2 rounded-lg bg-card border border-hairline text-sm text-ink placeholder:text-muted focus:outline-none focus:border-border-strong"
              />
            </div>
            <button
              type="submit"
              className="px-3.5 py-2 rounded-lg border border-hairline bg-elevated text-xs font-semibold text-ink hover:bg-subtle cursor-pointer"
            >
              Search
            </button>
          </form>

          <div className="flex flex-wrap items-center gap-2">
            <select
              aria-label="Filter by project category"
              value={category}
              onChange={(e) => setCategory(e.target.value)}
              className="px-3 py-2 rounded-lg bg-card border border-hairline text-xs text-ink"
            >
              <option value="all">All Categories</option>
              {categories.map((c) => (
                <option key={c.id} value={c.slug}>
                  {c.name}
                </option>
              ))}
            </select>

            <select
              aria-label="Filter by genre"
              value={genre}
              onChange={(e) => setGenre(e.target.value)}
              className="px-3 py-2 rounded-lg bg-card border border-hairline text-xs text-ink"
            >
              <option value="all">All Genres</option>
              {GENRE_LIST.map((g) => (
                <option key={g} value={g}>
                  {g}
                </option>
              ))}
            </select>

            <select
              aria-label="Filter by currency"
              value={currency}
              onChange={(e) => setCurrency(e.target.value)}
              className="px-3 py-2 rounded-lg bg-card border border-hairline text-xs text-ink"
            >
              <option value="all">All Currencies</option>
              <option value="NGN">NGN (₦)</option>
              <option value="GHS">GHS (GH₵)</option>
              <option value="KES">KES</option>
            </select>
          </div>
        </div>

        {/* Discovery Tabs */}
        <div
          role="tablist"
          aria-label="Book Vault discovery views"
          className="mt-5 flex items-center gap-1.5 overflow-x-auto pb-1"
        >
          {tabs.map((t) => {
            const active = tab === t.id;
            return (
              <button
                key={t.id}
                role="tab"
                type="button"
                aria-selected={active}
                onClick={() => setTab(t.id)}
                className={`px-3.5 py-2 rounded-md text-xs font-medium whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                  active
                    ? 'bg-cta text-cta-fg'
                    : 'text-secondary hover:text-ink hover:bg-subtle/70'
                }`}
              >
                {t.label}
              </button>
            );
          })}
        </div>
      </header>

      {/* Transparent Policy Strip */}
      {fundingConfig && (
        <div className="mt-5 p-3.5 rounded-lg bg-elevated/70 border border-hairline flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs text-secondary">
          <div>
            <strong className="text-ink font-semibold">Reviewed Campaigns ·</strong> Every Book
            Vault campaign is reviewed before going live. Contributions support publishing work
            directly and are not investments, loans, or equity.
          </div>
          <span className="font-mono text-[11px] text-muted shrink-0">
            Model: {fundingConfig.fundingModel.replace(/_/g, ' ')}
          </span>
        </div>
      )}

      {/* Results Grid */}
      <section className="py-6">
        {error && (
          <div className="p-5 rounded-lg bg-elevated border border-hairline text-sm text-secondary mb-6">
            {error}
          </div>
        )}

        {loading ? (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6" aria-busy="true">
            {[1, 2, 3, 4].map((i) => (
              <div key={i} className="h-80 rounded-xl bg-elevated animate-pulse" />
            ))}
          </div>
        ) : campaigns.length === 0 ? (
          <div className="py-16 px-6 text-center rounded-xl bg-card border border-hairline space-y-3">
            <Compass className="w-7 h-7 mx-auto text-muted" />
            <h2 className="font-serif text-2xl font-semibold text-ink">
              No Book Vault campaigns match this view yet
            </h2>
            <p className="text-sm text-secondary max-w-md mx-auto leading-relaxed">
              {searchQuery || category !== 'all' || genre !== 'all' || currency !== 'all'
                ? 'Try clearing your search or category filters to explore other literary funding projects.'
                : 'Writers can create a campaign in the Writer Workspace to fund editing, cover design, layout, printing, or research.'}
            </p>
            <div className="pt-2 flex items-center justify-center gap-3">
              {(searchQuery || category !== 'all' || genre !== 'all' || currency !== 'all' || tab !== 'all') && (
                <button
                  type="button"
                  onClick={() => {
                    setTab('all');
                    setCategory('all');
                    setGenre('all');
                    setCurrency('all');
                    setSearchInput('');
                    setSearchQuery('');
                  }}
                  className="px-4 py-2 rounded-lg border border-hairline text-xs font-semibold text-ink hover:bg-subtle cursor-pointer"
                >
                  Reset filters
                </button>
              )}
              <button
                type="button"
                onClick={() => navigate('writer-vault')}
                className="px-4 py-2 rounded-lg bg-cta text-cta-fg text-xs font-semibold cursor-pointer"
              >
                Launch a Campaign
              </button>
            </div>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            {campaigns.map((campaign) => {
              const barPct = Math.min(100, Math.max(0, campaign.financials.percentFunded));
              return (
                <article
                  key={campaign.id}
                  className="rounded-xl bg-card border border-hairline hover:border-border-strong transition-colors overflow-hidden flex flex-col justify-between"
                >
                  <div>
                    {/* Campaign Cover */}
                    <button
                      type="button"
                      onClick={() => navigate('vault', campaign.slug)}
                      className="w-full block text-left relative aspect-[16/9] overflow-hidden border-b border-hairline cursor-pointer group"
                    >
                      {campaign.coverImage ? (
                        <img
                          src={campaign.coverImage}
                          alt={campaign.title}
                          className="w-full h-full object-cover group-hover:scale-[1.02] transition-transform duration-300"
                        />
                      ) : (
                        <div
                          className={`w-full h-full p-6 flex flex-col justify-between ${
                            COVER_THEME_CLASSES[campaign.coverTheme] ?? COVER_THEME_CLASSES.teal
                          }`}
                        >
                          <div className="text-[11px] font-mono uppercase tracking-[0.14em] opacity-80">
                            {campaign.categoryName} · {campaign.genre}
                          </div>
                          <div className="font-serif text-2xl font-semibold leading-snug line-clamp-2">
                            {campaign.title}
                          </div>
                        </div>
                      )}
                    </button>

                    {/* Editorial Copy */}
                    <div className="p-5 space-y-3">
                      <div className="flex items-center justify-between gap-2 text-[11px] font-mono uppercase tracking-wider text-muted">
                        <span className="truncate">
                          {campaign.categoryName} · {campaign.genre}
                        </span>
                        {campaign.isFeatured && (
                          <span className="inline-flex items-center gap-1 text-violet-ink font-semibold shrink-0">
                            <Sparkles className="w-3 h-3" />
                            Featured
                          </span>
                        )}
                      </div>

                      <button
                        type="button"
                        onClick={() => navigate('vault', campaign.slug)}
                        className="text-left block w-full group cursor-pointer"
                      >
                        <h2 className="font-serif text-xl font-semibold text-ink group-hover:text-secondary leading-snug">
                          {campaign.title}
                        </h2>
                      </button>

                      <p className="text-sm text-body/90 leading-relaxed line-clamp-2">
                        {campaign.shortSummary}
                      </p>

                      {campaign.writer && (
                        <button
                          type="button"
                          onClick={() => openWriter(campaign.writer!.handle)}
                          className="inline-flex items-center gap-2 text-xs text-secondary hover:text-ink cursor-pointer"
                        >
                          <Avatar user={campaign.writer} size="xs" />
                          <span className="font-medium text-ink">{campaign.writer.displayName}</span>
                          <span className="text-muted">@{campaign.writer.handle}</span>
                        </button>
                      )}
                    </div>
                  </div>

                  {/* Verified Funding Progress & Actions */}
                  <div className="px-5 pb-5 pt-3 border-t border-hairline space-y-3.5">
                    <div className="space-y-1.5">
                      <div className="flex items-baseline justify-between gap-2">
                        <div className="font-mono text-sm font-semibold text-ink tabular-nums">
                          {formatMoneyMinor(
                            campaign.financials.grossRaisedMinor,
                            campaign.currency,
                            campaign.minorUnits,
                          )}{' '}
                          <span className="text-xs font-normal text-muted">
                            of{' '}
                            {formatMoneyMinor(
                              campaign.fundingTargetMinor,
                              campaign.currency,
                              campaign.minorUnits,
                            )}
                          </span>
                        </div>
                        <span className="font-mono text-xs font-semibold text-deep-teal dark:text-fresh-mint tabular-nums">
                          {campaign.financials.percentFunded}%
                        </span>
                      </div>
                      <div className="h-1.5 rounded-full bg-elevated overflow-hidden">
                        <div
                          className="h-full rounded-full bg-deep-teal dark:bg-fresh-mint transition-all"
                          style={{ width: `${barPct}%` }}
                        />
                      </div>
                      <div className="flex items-center justify-between text-xs text-muted tabular-nums">
                        <span className="inline-flex items-center gap-1">
                          <Users className="w-3.5 h-3.5" />
                          {campaign.financials.supportersCount}{' '}
                          {campaign.financials.supportersCount === 1 ? 'supporter' : 'supporters'}
                        </span>
                        <span className="inline-flex items-center gap-1">
                          <Calendar className="w-3.5 h-3.5" />
                          {campaign.isAcceptingContributions
                            ? `${campaign.daysRemaining}d left`
                            : campaign.status === 'completed'
                              ? 'Completed'
                              : 'Closed'}
                        </span>
                      </div>
                    </div>

                    <div className="flex items-center justify-between gap-2 pt-1">
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => handleToggleSave(campaign)}
                          aria-label={campaign.isSaved ? 'Unsave campaign' : 'Save campaign'}
                          className={`p-2 rounded-md border text-xs transition-colors cursor-pointer ${
                            campaign.isSaved
                              ? 'bg-highlight text-ink border-border-strong'
                              : 'border-hairline text-secondary hover:text-ink hover:bg-subtle'
                          }`}
                        >
                          {campaign.isSaved ? (
                            <BookmarkCheck className="w-4 h-4" />
                          ) : (
                            <Bookmark className="w-4 h-4" />
                          )}
                        </button>
                        <button
                          type="button"
                          onClick={() => handleShare(campaign)}
                          aria-label="Share campaign"
                          className="p-2 rounded-md border border-hairline text-secondary hover:text-ink hover:bg-subtle cursor-pointer"
                        >
                          <Share2 className="w-4 h-4" />
                        </button>
                      </div>

                      <button
                        type="button"
                        onClick={() => navigate('vault', campaign.slug)}
                        className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-md bg-cta text-cta-fg text-xs font-semibold hover:opacity-90 cursor-pointer"
                      >
                        <span>
                          {campaign.isAcceptingContributions ? 'View & Support' : 'View Campaign'}
                        </span>
                        <ArrowRight className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </section>
    </AppShell>
  );
}
