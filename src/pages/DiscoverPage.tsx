import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ArrowRight,
  BookOpen,
  Compass,
  HandCoins,
  Layers,
  RefreshCw,
  Sparkles,
  Star,
  TrendingUp,
} from 'lucide-react';
import { AppShell } from '../components/AppShell';
import { Avatar } from '../components/Avatar';
import { CoverVisual } from '../components/CoverVisual';
import { DiscoverySidebar } from '../components/DiscoverySidebar';
import { PublicationCard } from '../components/PublicationCard';
import { usePlatform } from '../context/PlatformContext';
import { apiRequest } from '../lib/api';
import {
  CuratedCollectionItem,
  DiscoveryGenreSummary,
  DiscoverySectionId,
  DiscoveryTopicSummary,
  formatMoneyMinor,
  NewVoiceItem,
  Publication,
  TrendingWindow,
  TrendingWriterItem,
  VaultCampaignSummary,
} from '../types/domain';

const DISCOVER_STATE_KEY = 'fg_discover_state_v1';

const SECTION_TABS: { id: DiscoverySectionId; label: string }[] = [
  { id: 'for-you', label: 'For You' },
  { id: 'following', label: 'Following' },
  { id: 'trending', label: 'Trending' },
  { id: 'new-releases', label: 'New Releases' },
  { id: 'new-voices', label: 'New Voices' },
  { id: 'popular-week', label: 'Popular This Week' },
  { id: 'most-discussed', label: 'Most Discussed' },
  { id: 'editors-picks', label: "Editor's Picks" },
  { id: 'recommended', label: 'Recommended for You' },
  { id: 'by-genre', label: 'By Genre' },
  { id: 'by-topic', label: 'By Topic' },
  { id: 'collections', label: 'Collections' },
];

const TRENDING_WINDOWS: { id: TrendingWindow; label: string }[] = [
  { id: 'daily', label: 'Daily' },
  { id: 'weekly', label: 'Weekly' },
  { id: 'monthly', label: 'Monthly' },
  { id: 'all_time', label: 'All time' },
];

interface DiscoverySectionResponse {
  section: DiscoverySectionId;
  publications: Publication[];
  newVoices?: NewVoiceItem[];
  trendingWriters?: TrendingWriterItem[];
  fastGrowingWriters?: TrendingWriterItem[];
  collections?: CuratedCollectionItem[];
  availableGenres: DiscoveryGenreSummary[];
  availableTopics: DiscoveryTopicSummary[];
}

function readStoredState(): {
  section: DiscoverySectionId;
  window: TrendingWindow;
  genre: string;
  topic: string;
} {
  try {
    const raw = window.sessionStorage.getItem(DISCOVER_STATE_KEY);
    if (!raw) return { section: 'for-you', window: 'weekly', genre: '', topic: '' };
    const parsed = JSON.parse(raw) as Partial<{
      section: DiscoverySectionId;
      window: TrendingWindow;
      genre: string;
      topic: string;
    }>;
    const validSection = SECTION_TABS.some((t) => t.id === parsed.section)
      ? (parsed.section as DiscoverySectionId)
      : 'for-you';
    const validWindow = TRENDING_WINDOWS.some((w) => w.id === parsed.window)
      ? (parsed.window as TrendingWindow)
      : 'weekly';
    return {
      section: validSection,
      window: validWindow,
      genre: typeof parsed.genre === 'string' ? parsed.genre : '',
      topic: typeof parsed.topic === 'string' ? parsed.topic : '',
    };
  } catch {
    return { section: 'for-you', window: 'weekly', genre: '', topic: '' };
  }
}

export function DiscoverPage() {
  const {
    publications: globalPublications,
    publicReadingLists,
    currentUser,
    followingIds,
    toggleFollow,
    openPublication,
    openWriter,
    navigate,
  } = usePlatform();

  const initial = useMemo(() => readStoredState(), []);
  const [activeSection, setActiveSection] = useState<DiscoverySectionId>(initial.section);
  const [trendingWindow, setTrendingWindow] = useState<TrendingWindow>(initial.window);
  const [selectedGenre, setSelectedGenre] = useState<string>(initial.genre);
  const [selectedTopic, setSelectedTopic] = useState<string>(initial.topic);

  const [sectionData, setSectionData] = useState<DiscoverySectionResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [vaultCampaigns, setVaultCampaigns] = useState<VaultCampaignSummary[]>([]);

  useEffect(() => {
    try {
      window.sessionStorage.setItem(
        DISCOVER_STATE_KEY,
        JSON.stringify({
          section: activeSection,
          window: trendingWindow,
          genre: selectedGenre,
          topic: selectedTopic,
        }),
      );
    } catch {
      // ignore sessionStorage quota errors
    }
  }, [activeSection, trendingWindow, selectedGenre, selectedTopic]);

  const loadSection = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams({
        section: activeSection,
        window: trendingWindow,
        limit: '24',
      });
      if (activeSection === 'by-genre' && selectedGenre) {
        params.set('genre', selectedGenre);
      }
      if (activeSection === 'by-topic' && selectedTopic) {
        params.set('topic', selectedTopic);
      }
      const data = await apiRequest<DiscoverySectionResponse>(
        `/api/discovery?${params.toString()}`,
      );
      setSectionData(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load discovery feed.');
    } finally {
      setLoading(false);
    }
  }, [activeSection, trendingWindow, selectedGenre, selectedTopic]);

  useEffect(() => {
    loadSection();
  }, [loadSection]);

  useEffect(() => {
    let active = true;
    apiRequest<{ campaigns: VaultCampaignSummary[] }>('/api/vault/campaigns?tab=all&limit=3')
      .then((res) => {
        if (active) setVaultCampaigns(res.campaigns);
      })
      .catch(() => {
        if (active) setVaultCampaigns([]);
      });
    return () => {
      active = false;
    };
  }, []);

  const handleOpenTracked = useCallback(
    (pub: Publication) => {
      const isRecSurface = activeSection === 'for-you' || activeSection === 'recommended';
      void apiRequest('/api/discovery/events', {
        method: 'POST',
        body: {
          eventType: isRecSurface ? 'rec_click' : 'open',
          publicationId: pub.id,
          sourceSurface: `discover:${activeSection}`,
        },
      }).catch(() => {});
      openPublication(pub.slug);
    },
    [activeSection, openPublication],
  );

  const items = sectionData?.publications ?? [];

  const leadPublication = useMemo(() => {
    if (activeSection !== 'for-you' || items.length === 0) return null;
    return items.find((p) => p.isLeadFeature) ?? items[0];
  }, [activeSection, items]);

  const secondaryFeatures = useMemo(() => {
    if (activeSection !== 'for-you') return [];
    return items.filter((p) => p.id !== leadPublication?.id).slice(0, 3);
  }, [activeSection, items, leadPublication?.id]);

  const streamPublications = useMemo(() => {
    if (activeSection !== 'for-you') return items;
    const excludedIds = new Set([
      ...(leadPublication ? [leadPublication.id] : []),
      ...secondaryFeatures.map((p) => p.id),
    ]);
    return items.filter((p) => !excludedIds.has(p.id));
  }, [activeSection, items, leadPublication, secondaryFeatures]);

  const continueItem = useMemo(
    () =>
      globalPublications.find(
        (p) =>
          typeof p.readingProgressPercent === 'number' &&
          p.readingProgressPercent > 0 &&
          p.readingProgressPercent < 100,
      ) ?? null,
    [globalPublications],
  );

  const showWindowControls = activeSection === 'trending' || activeSection === 'most-discussed';

  return (
    <AppShell rightSidebar={<DiscoverySidebar />}>
      <div className="mb-8">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
          <div>
            <h1 className="font-serif text-3xl sm:text-[34px] font-semibold tracking-tight text-ink leading-tight">
              Discover
            </h1>
            <p className="mt-1.5 text-sm text-secondary">
              {currentUser?.readingInterests?.length
                ? `Personalized around ${currentUser.readingInterests.slice(0, 3).join(', ')}, reading activity, and new voices beyond your follows.`
                : 'Essays, books, serialized chapters, poetry, and curated collections across the community.'}
            </p>
          </div>

          {continueItem ? (
            <button
              type="button"
              onClick={() => openPublication(continueItem.slug)}
              className="inline-flex items-center gap-2 text-xs font-medium text-ink bg-elevated border border-hairline hover:border-border-strong px-3.5 py-2 rounded-lg transition-colors self-start sm:self-auto cursor-pointer"
            >
              <span className="text-muted">Continue:</span>
              <span className="truncate max-w-[180px] font-semibold">{continueItem.title}</span>
              <span className="font-mono tabular-nums text-secondary">
                {continueItem.readingProgressPercent}%
              </span>
            </button>
          ) : (
            !currentUser && (
              <button
                type="button"
                onClick={() => navigate('auth')}
                className="px-4 py-2 rounded-lg bg-cta text-cta-fg text-xs font-semibold hover:opacity-90 transition-opacity self-start sm:self-auto cursor-pointer whitespace-nowrap"
              >
                Sign in to personalize
              </button>
            )
          )}
        </div>

        <div
          role="tablist"
          aria-label="Discovery sections"
          className="mt-6 flex items-center gap-1.5 overflow-x-auto pb-2.5 border-b border-hairline"
        >
          {SECTION_TABS.map((tab) => {
            const active = activeSection === tab.id;
            return (
              <button
                key={tab.id}
                role="tab"
                type="button"
                aria-selected={active}
                onClick={() => setActiveSection(tab.id)}
                className={`px-3.5 py-2 rounded-md text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  active
                    ? 'bg-cta text-cta-fg'
                    : 'text-secondary hover:text-ink hover:bg-subtle/70'
                }`}
              >
                {tab.label}
              </button>
            );
          })}
        </div>

        {showWindowControls && (
          <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
            <p className="text-xs text-muted">
              {activeSection === 'trending'
                ? 'Ranked by active reading, completions, saves, reviews, and community velocity — not raw views alone.'
                : 'Publications sparking the richest reader conversations and reviews.'}
            </p>
            <div className="flex items-center gap-1" role="group" aria-label="Time window">
              {TRENDING_WINDOWS.map((win) => (
                <button
                  key={win.id}
                  type="button"
                  onClick={() => setTrendingWindow(win.id)}
                  className={`px-3 py-1.5 rounded-md text-xs font-medium cursor-pointer transition-colors ${
                    trendingWindow === win.id
                      ? 'bg-highlight text-ink font-semibold border border-border-strong'
                      : 'text-secondary hover:text-ink hover:bg-subtle/60'
                  }`}
                >
                  {win.label}
                </button>
              ))}
            </div>
          </div>
        )}

        {activeSection === 'by-genre' && sectionData && (
          <div className="mt-4 space-y-2">
            <div className="text-xs text-muted">
              Browse individual publications by genre — no author profile visit required.
            </div>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => setSelectedGenre('')}
                className={`px-3 py-1.5 rounded-md text-xs font-medium cursor-pointer transition-colors ${
                  selectedGenre === ''
                    ? 'bg-highlight text-ink font-semibold border border-border-strong'
                    : 'bg-card border border-hairline text-secondary hover:text-ink'
                }`}
              >
                All genres
              </button>
              {sectionData.availableGenres.map((g) => (
                <button
                  key={g.genre}
                  type="button"
                  onClick={() => setSelectedGenre(g.genre)}
                  className={`px-3 py-1.5 rounded-md text-xs font-medium cursor-pointer transition-colors ${
                    selectedGenre === g.genre
                      ? 'bg-highlight text-ink font-semibold border border-border-strong'
                      : 'bg-card border border-hairline text-secondary hover:text-ink'
                  }`}
                >
                  {g.genre}{' '}
                  <span className="text-muted tabular-nums ml-1">({g.count})</span>
                </button>
              ))}
            </div>
          </div>
        )}

        {activeSection === 'by-topic' && sectionData && (
          <div className="mt-4 space-y-2">
            <div className="text-xs text-muted">
              Explore live topics tagged across essays, books, poetry, and serialized stories.
            </div>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => setSelectedTopic('')}
                className={`px-3 py-1.5 rounded-md text-xs font-medium cursor-pointer transition-colors ${
                  selectedTopic === ''
                    ? 'bg-highlight text-ink font-semibold border border-border-strong'
                    : 'bg-card border border-hairline text-secondary hover:text-ink'
                }`}
              >
                All topics
              </button>
              {sectionData.availableTopics.map((t) => (
                <button
                  key={t.topic}
                  type="button"
                  onClick={() => setSelectedTopic(t.topic)}
                  className={`px-3 py-1.5 rounded-md text-xs font-medium cursor-pointer transition-colors ${
                    selectedTopic === t.topic
                      ? 'bg-highlight text-ink font-semibold border border-border-strong'
                      : 'bg-card border border-hairline text-secondary hover:text-ink'
                  }`}
                >
                  #{t.topic}{' '}
                  <span className="text-muted tabular-nums ml-1">({t.count})</span>
                </button>
              ))}
            </div>
          </div>
        )}
      </div>

      {error && (
        <div className="mb-8 p-5 rounded-lg bg-elevated border border-hairline flex items-center justify-between gap-4">
          <p className="text-sm text-secondary">{error}</p>
          <button
            type="button"
            onClick={loadSection}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-md border border-border-strong text-xs font-semibold text-ink hover:bg-subtle cursor-pointer shrink-0"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            <span>Retry</span>
          </button>
        </div>
      )}

      {loading && !sectionData ? (
        <div className="space-y-6 py-4" aria-busy="true">
          <div className="h-64 rounded-lg bg-elevated animate-pulse" />
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-6">
            <div className="h-56 rounded-lg bg-elevated animate-pulse" />
            <div className="h-56 rounded-lg bg-elevated animate-pulse" />
            <div className="h-56 rounded-lg bg-elevated animate-pulse" />
          </div>
        </div>
      ) : (
        <>
          {/* FOR YOU: Lead + Secondary Feature Cards */}
          {activeSection === 'for-you' && leadPublication && (
            <section aria-label="Featured publication" className="mb-10">
              <PublicationCard
                publication={leadPublication}
                variant="lead"
                onOpenPublication={handleOpenTracked}
              />
            </section>
          )}

          {secondaryFeatures.length > 0 && (
            <section aria-labelledby="for-you-highlights" className="mb-12">
              <div className="flex items-center justify-between mb-5">
                <h2
                  id="for-you-highlights"
                  className="text-base font-semibold text-ink tracking-tight"
                >
                  Selected for Your Reading Desk
                </h2>
                <button
                  type="button"
                  onClick={() => setActiveSection('recommended')}
                  className="inline-flex items-center gap-1 text-xs font-medium text-secondary hover:text-ink transition-colors cursor-pointer"
                >
                  <span>More recommendations</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
                {secondaryFeatures.map((pub) => (
                  <PublicationCard
                    key={pub.id}
                    publication={pub}
                    variant="feature"
                    onOpenPublication={handleOpenTracked}
                  />
                ))}
              </div>
            </section>
          )}

          {/* FOR YOU: Curated Editorial Collections Strip */}
          {activeSection === 'for-you' &&
            sectionData?.collections &&
            sectionData.collections.length > 0 && (
              <section aria-labelledby="discover-collections-strip" className="mb-12">
                <div className="flex items-center justify-between mb-4">
                  <div>
                    <div className="inline-flex items-center gap-1.5 text-xs font-mono text-secondary">
                      <Layers className="w-3.5 h-3.5" />
                      <span>Editorial Curations</span>
                    </div>
                    <h2
                      id="discover-collections-strip"
                      className="mt-0.5 text-base font-semibold text-ink tracking-tight"
                    >
                      Curated Reading Collections
                    </h2>
                  </div>
                  <button
                    type="button"
                    onClick={() => navigate('collections')}
                    className="inline-flex items-center gap-1 text-xs font-medium text-secondary hover:text-ink cursor-pointer"
                  >
                    <span>All collections</span>
                    <ArrowRight className="w-3.5 h-3.5" />
                  </button>
                </div>
                <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
                  {sectionData.collections.slice(0, 3).map((col) => (
                    <button
                      key={col.id}
                      type="button"
                      onClick={() => navigate('collection', col.slug)}
                      className="group text-left rounded-lg bg-card border border-hairline hover:border-border-strong overflow-hidden flex flex-col justify-between transition-colors cursor-pointer"
                    >
                      <CoverVisual
                        src={col.coverImage}
                        title={col.title}
                        format="series"
                        theme={col.coverTheme}
                        aspect="landscape"
                        className="w-full max-h-[150px] border-b border-hairline"
                      />
                      <div className="p-4 flex-1 flex flex-col justify-between gap-2">
                        <div>
                          <div className="text-[11px] font-medium text-violet-ink">
                            {col.themeTag || 'Editorial Collection'} · {col.publicationsCount}{' '}
                            {col.publicationsCount === 1 ? 'work' : 'works'}
                          </div>
                          <h3 className="mt-1 font-serif text-base font-semibold text-ink group-hover:text-secondary line-clamp-2">
                            {col.title}
                          </h3>
                          <p className="mt-1 text-xs text-secondary line-clamp-2">
                            {col.description}
                          </p>
                        </div>
                        <div className="pt-2 border-t border-hairline flex items-center justify-between text-[11px] text-muted tabular-nums">
                          <span>{col.followersCount} followers</span>
                          <span className="text-ink font-medium inline-flex items-center gap-1">
                            Open <ArrowRight className="w-3 h-3" />
                          </span>
                        </div>
                      </div>
                    </button>
                  ))}
                </div>
              </section>
            )}

          {/* TRENDING: Trending Writers & Fast-Growing Writers */}
          {activeSection === 'trending' &&
            ((sectionData?.trendingWriters?.length ?? 0) > 0 ||
              (sectionData?.fastGrowingWriters?.length ?? 0) > 0) && (
              <section aria-labelledby="trending-writers-heading" className="mb-10 pb-8 border-b border-hairline space-y-6">
                {sectionData?.trendingWriters && sectionData.trendingWriters.length > 0 && (
                  <div>
                    <div className="flex items-center gap-2 mb-4">
                      <TrendingUp className="w-4 h-4 text-violet-ink" />
                      <h2 id="trending-writers-heading" className="text-base font-semibold text-ink">
                        Trending &amp; Fast-Growing Writers
                      </h2>
                    </div>
                    <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                      {sectionData.trendingWriters.slice(0, 6).map((item) => {
                        const isFollowing = followingIds.includes(item.writer.id);
                        return (
                          <div
                            key={item.writer.id}
                            className="p-4 rounded-lg bg-card border border-hairline flex flex-col justify-between gap-3"
                          >
                            <div>
                              <div className="flex items-center justify-between gap-2">
                                <button
                                  type="button"
                                  onClick={() => openWriter(item.writer.handle)}
                                  className="flex items-center gap-2.5 text-left min-w-0 cursor-pointer group"
                                >
                                  <Avatar user={item.writer} size="sm" />
                                  <div className="min-w-0">
                                    <div className="text-sm font-semibold text-ink group-hover:text-secondary truncate">
                                      {item.writer.displayName}
                                    </div>
                                    <div className="text-[11px] text-violet-ink truncate">
                                      {item.badgeLabel}
                                    </div>
                                  </div>
                                </button>
                                {item.writer.id !== currentUser?.id && (
                                  <button
                                    type="button"
                                    onClick={() => toggleFollow(item.writer.id)}
                                    className={`px-2.5 py-1 rounded-md text-xs font-medium cursor-pointer shrink-0 ${
                                      isFollowing
                                        ? 'bg-highlight text-ink border border-hairline'
                                        : 'border border-border-strong text-ink hover:bg-subtle'
                                    }`}
                                  >
                                    {isFollowing ? 'Following' : 'Follow'}
                                  </button>
                                )}
                              </div>
                              {item.standoutPublication && (
                                <button
                                  type="button"
                                  onClick={() => handleOpenTracked(item.standoutPublication!)}
                                  className="mt-3 pt-2.5 border-t border-hairline block w-full text-left cursor-pointer group"
                                >
                                  <div className="text-[11px] text-muted">Standout work</div>
                                  <div className="font-serif text-sm font-semibold text-ink group-hover:text-secondary line-clamp-1">
                                    {item.standoutPublication.title}
                                  </div>
                                </button>
                              )}
                            </div>
                            <div className="text-[11px] text-muted tabular-nums flex items-center justify-between">
                              <span>{item.writer.followersCount} followers</span>
                              <span>{item.recentEngagement} recent interactions</span>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}
              </section>
            )}

          {/* NEW VOICES: Emerging Writers + Standout Works */}
          {activeSection === 'new-voices' && (
            <section
              aria-labelledby="emerging-voices-grid"
              className="mb-10 pb-8 border-b border-hairline"
            >
              <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-2 mb-5">
                <div>
                  <div className="inline-flex items-center gap-1.5 text-xs font-mono text-violet-ink">
                    <Sparkles className="w-3.5 h-3.5" />
                    <span>Beyond Follower Counts</span>
                  </div>
                  <h2 id="emerging-voices-grid" className="mt-0.5 text-base font-semibold text-ink">
                    New &amp; Emerging Voices
                  </h2>
                </div>
                <p className="text-xs text-muted max-w-md">
                  Surfaced by reading completions, engagement-per-follower, reader ratings, and
                  editorial curation — giving newer writers genuine discovery.
                </p>
              </div>

              {sectionData?.newVoices && sectionData.newVoices.length > 0 ? (
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
                  {sectionData.newVoices.map((nv) => {
                    const isFollowing = followingIds.includes(nv.writer.id);
                    return (
                      <div
                        key={nv.writer.id}
                        className="p-5 rounded-lg bg-card border border-hairline flex flex-col justify-between gap-4"
                      >
                        <div>
                          <div className="flex items-start justify-between gap-3">
                            <button
                              type="button"
                              onClick={() => openWriter(nv.writer.handle)}
                              className="flex items-center gap-3 text-left group cursor-pointer min-w-0"
                            >
                              <Avatar user={nv.writer} size="md" />
                              <div className="min-w-0">
                                <div className="text-sm font-semibold text-ink group-hover:text-secondary truncate">
                                  {nv.writer.displayName}
                                </div>
                                <div className="text-xs text-muted truncate">
                                  @{nv.writer.handle}
                                  {nv.writer.location ? ` · ${nv.writer.location}` : ''}
                                </div>
                              </div>
                            </button>
                          </div>

                          <p className="mt-2.5 text-xs text-violet-ink font-medium">{nv.reason}</p>
                          <p className="mt-1.5 text-xs leading-relaxed text-body/85 line-clamp-2">
                            {nv.writer.bio || 'Independent writer publishing on the platform.'}
                          </p>

                          {nv.standoutPublication && (
                            <button
                              type="button"
                              onClick={() => handleOpenTracked(nv.standoutPublication!)}
                              className="mt-3 p-3 rounded-md bg-canvas border border-hairline hover:border-border-strong w-full text-left transition-colors cursor-pointer"
                            >
                              <div className="text-[11px] text-muted flex items-center justify-between gap-2">
                                <span>Read their work</span>
                                {nv.averageRating !== null && (
                                  <span className="inline-flex items-center gap-0.5 text-ink tabular-nums">
                                    <Star className="w-3 h-3 text-apricot-ink" fill="currentColor" />
                                    {nv.averageRating.toFixed(1)}
                                  </span>
                                )}
                              </div>
                              <div className="mt-0.5 font-serif text-sm font-semibold text-ink line-clamp-1">
                                {nv.standoutPublication.title}
                              </div>
                            </button>
                          )}
                        </div>

                        <div className="flex items-center justify-between pt-3 border-t border-hairline">
                          <span className="text-xs text-muted tabular-nums">
                            {nv.writer.followersCount} followers · {nv.recentPublicationsCount}{' '}
                            {nv.recentPublicationsCount === 1 ? 'work' : 'works'}
                          </span>
                          {nv.writer.id !== currentUser?.id && (
                            <button
                              type="button"
                              onClick={() => toggleFollow(nv.writer.id)}
                              className={`px-3 py-1.5 rounded-md text-xs font-medium cursor-pointer transition-colors ${
                                isFollowing
                                  ? 'bg-highlight text-ink border border-hairline'
                                  : 'bg-cta text-cta-fg hover:opacity-90'
                              }`}
                            >
                              {isFollowing ? 'Following' : 'Follow'}
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              ) : (
                <p className="text-sm text-secondary">
                  Emerging writers will appear here as new voices publish across the community.
                </p>
              )}
            </section>
          )}

          {/* COLLECTIONS TAB */}
          {activeSection === 'collections' && (
            <section aria-labelledby="discover-collections-tab" className="mb-12">
              <div className="flex items-center justify-between pb-3 border-b border-hairline mb-6">
                <div>
                  <h2 id="discover-collections-tab" className="text-base font-semibold text-ink">
                    Curated Editorial Collections
                  </h2>
                  <p className="text-xs text-muted mt-0.5">
                    Thematic selections of individual publications across writers and genres.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => navigate('collections')}
                  className="text-xs font-medium text-secondary hover:text-ink cursor-pointer"
                >
                  Open full directory
                </button>
              </div>

              {sectionData?.collections && sectionData.collections.length > 0 ? (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                  {sectionData.collections.map((col) => (
                    <article
                      key={col.id}
                      className="rounded-lg bg-card border border-hairline overflow-hidden flex flex-col justify-between"
                    >
                      <div>
                        <button
                          type="button"
                          onClick={() => navigate('collection', col.slug)}
                          className="block w-full text-left cursor-pointer group"
                        >
                          <CoverVisual
                            src={col.coverImage}
                            title={col.title}
                            format="series"
                            theme={col.coverTheme}
                            aspect="wide"
                            className="w-full max-h-[180px] border-b border-hairline"
                          />
                          <div className="p-5 pb-3">
                            <div className="text-xs font-medium text-violet-ink">
                              {col.themeTag || 'Curated Collection'} · {col.publicationsCount}{' '}
                              {col.publicationsCount === 1 ? 'publication' : 'publications'} ·{' '}
                              {col.followersCount} followers
                            </div>
                            <h3 className="mt-1.5 font-serif text-xl font-semibold text-ink group-hover:text-secondary">
                              {col.title}
                            </h3>
                            <p className="mt-1.5 text-sm text-secondary line-clamp-2">
                              {col.description}
                            </p>
                          </div>
                        </button>

                        {col.previewPublications && col.previewPublications.length > 0 && (
                          <div className="px-5 pb-4 pt-2 border-t border-hairline space-y-1.5">
                            {col.previewPublications.slice(0, 3).map((pub) => (
                              <button
                                key={pub.id}
                                type="button"
                                onClick={() => handleOpenTracked(pub)}
                                className="w-full text-left flex items-center justify-between gap-3 py-1 text-sm text-ink hover:text-secondary cursor-pointer"
                              >
                                <span className="font-serif font-medium truncate">{pub.title}</span>
                                <span className="text-xs text-muted whitespace-nowrap shrink-0">
                                  {pub.author?.displayName ?? 'Writer'}
                                </span>
                              </button>
                            ))}
                          </div>
                        )}
                      </div>

                      <div className="px-5 py-3 bg-elevated/60 border-t border-hairline flex items-center justify-between">
                        <span className="text-xs text-muted">
                          {col.genres.slice(0, 2).join(' · ') || 'Multi-genre'}
                        </span>
                        <button
                          type="button"
                          onClick={() => navigate('collection', col.slug)}
                          className="inline-flex items-center gap-1 text-xs font-semibold text-ink hover:text-secondary cursor-pointer"
                        >
                          <span>Explore collection</span>
                          <ArrowRight className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </article>
                  ))}
                </div>
              ) : (
                <div className="py-12 text-center text-sm text-secondary">
                  No curated collections are published yet.
                </div>
              )}
            </section>
          )}

          {/* FOR YOU: Book Vault Strip (Preserved from Phase 6) */}
          {activeSection === 'for-you' && (
            <section
              aria-labelledby="discover-vault-heading"
              className="mb-12 p-6 rounded-xl bg-card border border-hairline space-y-5"
            >
              <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
                <div>
                  <div className="inline-flex items-center gap-1.5 text-xs font-mono text-secondary">
                    <HandCoins className="w-3.5 h-3.5" />
                    <span>Book Vault · Writer Publishing Campaigns</span>
                  </div>
                  <h2
                    id="discover-vault-heading"
                    className="mt-1 font-serif text-xl font-semibold text-ink"
                  >
                    Back independent books &amp; literary projects
                  </h2>
                </div>
                <button
                  type="button"
                  onClick={() => navigate('vault')}
                  className="inline-flex items-center gap-1 text-xs font-semibold text-ink hover:text-secondary cursor-pointer self-start sm:self-auto"
                >
                  <span>Explore Book Vault</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              </div>

              {vaultCampaigns.length === 0 ? (
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pt-3 border-t border-hairline">
                  <p className="text-sm text-secondary max-w-xl leading-relaxed">
                    Writers can raise transparent project funding for editing, cover design,
                    printing, and research directly from readers.
                  </p>
                  <button
                    type="button"
                    onClick={() => navigate(currentUser ? 'writer-vault' : 'vault')}
                    className="px-4 py-2 rounded-md bg-cta text-cta-fg text-xs font-semibold hover:opacity-90 cursor-pointer whitespace-nowrap self-start sm:self-auto"
                  >
                    {currentUser ? 'Launch a campaign' : 'Learn how it works'}
                  </button>
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 pt-1">
                  {vaultCampaigns.map((camp) => (
                    <button
                      key={camp.id}
                      type="button"
                      onClick={() => navigate('vault', camp.slug)}
                      className="p-4 rounded-lg bg-canvas border border-hairline hover:border-border-strong text-left flex flex-col justify-between gap-3 transition-colors cursor-pointer"
                    >
                      <div className="space-y-1.5">
                        <div className="text-[11px] text-muted truncate">
                          {camp.categoryName} · {camp.writer?.displayName ?? 'Writer'}
                        </div>
                        <h3 className="font-serif text-base font-semibold text-ink line-clamp-2">
                          {camp.title}
                        </h3>
                        <p className="text-xs text-secondary line-clamp-2">{camp.shortSummary}</p>
                      </div>
                      <div className="space-y-1.5 pt-2 border-t border-hairline">
                        <div className="h-1.5 rounded-full bg-elevated overflow-hidden">
                          <div
                            className="h-full rounded-full bg-deep-teal dark:bg-fresh-mint"
                            style={{
                              width: `${Math.min(100, Math.max(0, camp.financials.percentFunded))}%`,
                            }}
                          />
                        </div>
                        <div className="flex items-baseline justify-between gap-2 text-xs tabular-nums">
                          <span className="font-mono font-semibold text-ink">
                            {formatMoneyMinor(
                              camp.financials.grossRaisedMinor,
                              camp.currency,
                              camp.minorUnits,
                            )}
                          </span>
                          <span className="text-[11px] text-muted">
                            {camp.financials.percentFunded}% · {camp.financials.supportersCount}{' '}
                            {camp.financials.supportersCount === 1 ? 'supporter' : 'supporters'}
                          </span>
                        </div>
                      </div>
                    </button>
                  ))}
                </div>
              )}
            </section>
          )}

          {/* MAIN PUBLICATION STREAM (for all publication-bearing sections) */}
          {activeSection !== 'collections' && (
            <section aria-labelledby="stream-heading" className="mb-12">
              <div className="flex items-center justify-between pb-3 border-b border-hairline">
                <h2 id="stream-heading" className="text-base font-semibold text-ink tracking-tight">
                  {activeSection === 'for-you'
                    ? 'More Recommended & Notable Reading'
                    : activeSection === 'by-genre' && selectedGenre
                      ? `${selectedGenre} Publications`
                      : activeSection === 'by-topic' && selectedTopic
                        ? `#${selectedTopic}`
                        : SECTION_TABS.find((t) => t.id === activeSection)?.label}
                </h2>
                <span className="text-xs text-muted tabular-nums">
                  {loading
                    ? 'Updating...'
                    : `${streamPublications.length} ${streamPublications.length === 1 ? 'publication' : 'publications'}`}
                </span>
              </div>

              {loading && streamPublications.length === 0 ? (
                <div className="py-8 space-y-5" aria-busy="true">
                  <div className="h-28 rounded-lg bg-elevated animate-pulse" />
                  <div className="h-28 rounded-lg bg-elevated animate-pulse" />
                </div>
              ) : streamPublications.length === 0 ? (
                <div className="py-12 text-center space-y-3">
                  <Compass className="w-7 h-7 text-muted mx-auto" />
                  <p className="text-sm text-secondary max-w-md mx-auto">
                    {activeSection === 'following'
                      ? 'Follow writers to see their newest publications here, or explore New Voices and Trending.'
                      : 'No published works match this section yet.'}
                  </p>
                  <div className="flex items-center justify-center gap-2 pt-1">
                    {activeSection === 'following' ? (
                      <button
                        type="button"
                        onClick={() => setActiveSection('new-voices')}
                        className="px-4 py-2 rounded-md bg-cta text-cta-fg text-xs font-semibold cursor-pointer"
                      >
                        Discover New Voices
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => navigate('explore')}
                        className="px-4 py-2 rounded-md border border-border-strong text-xs font-medium text-ink hover:bg-subtle cursor-pointer"
                      >
                        Search full catalogue
                      </button>
                    )}
                  </div>
                </div>
              ) : (
                <div>
                  {streamPublications.map((pub) => (
                    <PublicationCard
                      key={pub.id}
                      publication={pub}
                      variant="stream"
                      onOpenPublication={handleOpenTracked}
                    />
                  ))}
                </div>
              )}
            </section>
          )}

          {/* FOR YOU: Community Reading Lists (Preserved & enhanced with link to list page) */}
          {activeSection === 'for-you' && publicReadingLists.length > 0 && (
            <section aria-labelledby="collections-heading" className="pt-2">
              <div className="flex items-center justify-between mb-5">
                <h2
                  id="collections-heading"
                  className="text-base font-semibold text-ink tracking-tight"
                >
                  Community Reading Lists
                </h2>
                <button
                  type="button"
                  onClick={() => navigate('explore')}
                  className="text-xs font-medium text-secondary hover:text-ink cursor-pointer"
                >
                  Explore all
                </button>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                {publicReadingLists.slice(0, 2).map((list) => (
                  <div
                    key={list.id}
                    className="p-6 rounded-lg bg-elevated border border-hairline flex flex-col justify-between gap-4"
                  >
                    <div>
                      <div className="text-xs font-medium text-secondary flex items-center justify-between gap-2">
                        <span>
                          Public List by {list.owner?.displayName ?? 'Community'} ·{' '}
                          {list.publicationIds.length} works
                        </span>
                        <button
                          type="button"
                          onClick={() => navigate('list', list.id)}
                          className="inline-flex items-center gap-1 text-ink hover:text-secondary cursor-pointer"
                        >
                          <BookOpen className="w-3.5 h-3.5" />
                          <span>Open</span>
                        </button>
                      </div>
                      <button
                        type="button"
                        onClick={() => navigate('list', list.id)}
                        className="mt-2 text-left block w-full cursor-pointer group"
                      >
                        <h3 className="font-serif text-xl font-semibold text-ink group-hover:text-secondary">
                          {list.title}
                        </h3>
                      </button>
                      <p className="mt-2 text-sm text-body/90 leading-relaxed line-clamp-2">
                        {list.description}
                      </p>
                    </div>

                    <div className="pt-3 border-t border-hairline space-y-2">
                      {(list.publications ?? []).slice(0, 4).map((pub) => (
                        <button
                          key={pub.id}
                          type="button"
                          onClick={() => handleOpenTracked(pub)}
                          className="w-full text-left flex items-center justify-between gap-3 py-1 text-sm text-ink hover:text-secondary transition-colors cursor-pointer"
                        >
                          <span className="font-serif font-medium truncate">{pub.title}</span>
                          <span className="text-xs text-muted whitespace-nowrap shrink-0 tabular-nums">
                            {pub.readTimeMinutes} min
                          </span>
                        </button>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            </section>
          )}
        </>
      )}
    </AppShell>
  );
}
