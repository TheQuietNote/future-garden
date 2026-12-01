import { useCallback, useEffect, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  BarChart3,
  Check,
  Eye,
  EyeOff,
  Flag,
  Layers,
  Plus,
  RefreshCw,
  ShieldCheck,
  Sliders,
  Sparkles,
  Star,
  Trash2,
} from 'lucide-react';
import { AdminGuard } from '../components/AdminGuard';
import { usePlatform } from '../context/PlatformContext';
import { apiRequest } from '../lib/api';
import {
  AdminDiscoveryAnalyticsData,
  CoverTheme,
  CuratedCollectionDetail,
  CuratedCollectionItem,
  DiscoveryRankingConfigItem,
  GENRE_LIST,
  isAdminRole,
} from '../types/domain';

type AdminDiscoveryTab = 'analytics' | 'collections' | 'featured' | 'moderation' | 'weights';

const COVER_THEMES: CoverTheme[] = ['teal', 'mint', 'violet', 'apricot', 'forest'];

export function AdminDiscoveryPage() {
  const { currentUser, navigate, openPublication, openWriter, showToast } = usePlatform();

  const [activeTab, setActiveTab] = useState<AdminDiscoveryTab>('analytics');
  const [data, setData] = useState<AdminDiscoveryAnalyticsData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Collection editor state
  const [editingColId, setEditingColId] = useState<string | null>(null);
  const [colTitle, setColTitle] = useState('');
  const [colDescription, setColDescription] = useState('');
  const [colThemeTag, setColThemeTag] = useState('');
  const [colCoverTheme, setColCoverTheme] = useState<CoverTheme>('teal');
  const [colCoverImage, setColCoverImage] = useState('');
  const [colGenres, setColGenres] = useState<string[]>([]);
  const [colStatus, setColStatus] = useState<'draft' | 'scheduled' | 'published' | 'archived'>(
    'published',
  );
  const [colPublishAt, setColPublishAt] = useState('');
  const [colFeatured, setColFeatured] = useState(false);
  const [savingCol, setSavingCol] = useState(false);

  // Collection items curator state
  const [managingItemsCol, setManagingItemsCol] = useState<CuratedCollectionDetail | null>(null);
  const [itemEntries, setItemEntries] = useState<
    { publicationId: string; title: string; curatorNote: string }[]
  >([]);
  const [addPubId, setAddPubId] = useState('');
  const [savingItems, setSavingItems] = useState(false);

  // Ranking config state
  const [weightsDraft, setWeightsDraft] = useState<DiscoveryRankingConfigItem | null>(null);
  const [savingWeights, setSavingWeights] = useState(false);

  const loadDashboard = useCallback(async () => {
    if (!currentUser || !isAdminRole(currentUser.role)) {
      setLoading(false);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const res = await apiRequest<AdminDiscoveryAnalyticsData>('/api/admin/discovery/dashboard', {
        requireToken: true,
      });
      setData(res);
      setWeightsDraft(res.rankingConfig);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load discovery administration.');
    } finally {
      setLoading(false);
    }
  }, [currentUser]);

  useEffect(() => {
    loadDashboard();
  }, [loadDashboard]);

  if (!currentUser || !isAdminRole(currentUser.role)) {
    return <AdminGuard activeSection="admin-discovery">{null}</AdminGuard>;
  }

  const resetCollectionForm = () => {
    setEditingColId(null);
    setColTitle('');
    setColDescription('');
    setColThemeTag('');
    setColCoverTheme('teal');
    setColCoverImage('');
    setColGenres([]);
    setColStatus('published');
    setColPublishAt('');
    setColFeatured(false);
  };

  const loadCollectionIntoEditor = (col: CuratedCollectionItem) => {
    setEditingColId(col.id);
    setColTitle(col.title);
    setColDescription(col.description);
    setColThemeTag(col.themeTag);
    setColCoverTheme(col.coverTheme);
    setColCoverImage(col.coverImage ?? '');
    setColGenres(col.genres);
    setColStatus(col.status);
    setColPublishAt(col.publishAt ? col.publishAt.slice(0, 16) : '');
    setColFeatured(col.isFeatured);
  };

  const handleSaveCollection = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!colTitle.trim()) return;
    setSavingCol(true);
    try {
      const payload = {
        title: colTitle.trim(),
        description: colDescription.trim(),
        themeTag: colThemeTag.trim(),
        coverTheme: colCoverTheme,
        coverImage: colCoverImage.trim() || null,
        genres: colGenres,
        status: colStatus,
        publishAt: colPublishAt ? new Date(colPublishAt).toISOString() : null,
        isFeatured: colFeatured,
      };
      if (editingColId) {
        await apiRequest(`/api/admin/discovery/collections/${encodeURIComponent(editingColId)}`, {
          method: 'PUT',
          body: payload,
          requireToken: true,
        });
        showToast('Curated collection updated');
      } else {
        await apiRequest('/api/admin/discovery/collections', {
          method: 'POST',
          body: payload,
          requireToken: true,
        });
        showToast('Curated collection created');
      }
      resetCollectionForm();
      await loadDashboard();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not save collection.');
    } finally {
      setSavingCol(false);
    }
  };

  const handleDeleteCollection = async (collectionId: string) => {
    try {
      await apiRequest(`/api/admin/discovery/collections/${encodeURIComponent(collectionId)}`, {
        method: 'DELETE',
        requireToken: true,
      });
      if (managingItemsCol?.id === collectionId) setManagingItemsCol(null);
      showToast('Collection deleted');
      await loadDashboard();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not delete collection.');
    }
  };

  const openManageItems = async (col: CuratedCollectionItem) => {
    try {
      const res = await apiRequest<{ collection: CuratedCollectionDetail }>(
        `/api/collections/${encodeURIComponent(col.slug)}`,
        { requireToken: true },
      );
      setManagingItemsCol(res.collection);
      setItemEntries(
        res.collection.items.map((it) => ({
          publicationId: it.publication.id,
          title: it.publication.title,
          curatorNote: it.curatorNote,
        })),
      );
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not load collection items.');
    }
  };

  const handleSaveCollectionItems = async () => {
    if (!managingItemsCol) return;
    setSavingItems(true);
    try {
      await apiRequest(
        `/api/admin/discovery/collections/${encodeURIComponent(managingItemsCol.id)}/items`,
        {
          method: 'PUT',
          body: {
            items: itemEntries.map((e) => ({
              publicationId: e.publicationId,
              curatorNote: e.curatorNote,
            })),
          },
          requireToken: true,
        },
      );
      showToast('Collection publications updated');
      setManagingItemsCol(null);
      await loadDashboard();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not save collection items.');
    } finally {
      setSavingItems(false);
    }
  };

  const handleTogglePublicationFlag = async (
    pubId: string,
    patch: { isLeadFeature?: boolean; isEditorPick?: boolean; discoveryHidden?: boolean },
  ) => {
    try {
      await apiRequest(`/api/admin/discovery/publications/${encodeURIComponent(pubId)}`, {
        method: 'PATCH',
        body: patch,
        requireToken: true,
      });
      showToast('Publication discovery flags updated');
      await loadDashboard();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Update failed.');
    }
  };

  const handleToggleWriterFlag = async (
    uid: string,
    patch: { isEmergingVoice?: boolean; isFeaturedWriter?: boolean },
  ) => {
    try {
      await apiRequest(`/api/admin/discovery/writers/${encodeURIComponent(uid)}`, {
        method: 'PATCH',
        body: patch,
        requireToken: true,
      });
      showToast('Writer discovery flags updated');
      await loadDashboard();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Update failed.');
    }
  };

  const handleReviewReportAction = async (
    reportId: string,
    status: 'resolved' | 'dismissed',
    reviewAction: 'keep' | 'hide' | 'remove',
  ) => {
    try {
      await apiRequest(`/api/admin/discovery/review-reports/${encodeURIComponent(reportId)}`, {
        method: 'PATCH',
        body: { status, reviewAction },
        requireToken: true,
      });
      showToast('Report moderated');
      await loadDashboard();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Moderation failed.');
    }
  };

  const handleModerateReview = async (
    reviewId: string,
    status: 'published' | 'hidden' | 'removed',
  ) => {
    try {
      await apiRequest(`/api/admin/discovery/reviews/${encodeURIComponent(reviewId)}`, {
        method: 'PATCH',
        body: { status },
        requireToken: true,
      });
      showToast(`Review marked ${status}`);
      await loadDashboard();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Moderation failed.');
    }
  };

  const handleModerateList = async (listId: string, isHiddenByAdmin: boolean) => {
    try {
      await apiRequest(`/api/admin/discovery/reading-lists/${encodeURIComponent(listId)}`, {
        method: 'PATCH',
        body: { isHiddenByAdmin },
        requireToken: true,
      });
      showToast(isHiddenByAdmin ? 'Reading list hidden from discovery' : 'Reading list restored');
      await loadDashboard();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Moderation failed.');
    }
  };

  const handleSaveWeights = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!weightsDraft) return;
    setSavingWeights(true);
    try {
      await apiRequest('/api/admin/discovery/ranking-config', {
        method: 'PATCH',
        body: {
          recInterestWeight: weightsDraft.recInterestWeight,
          recFollowWeight: weightsDraft.recFollowWeight,
          recCoEngagementWeight: weightsDraft.recCoEngagementWeight,
          recTrendingWeight: weightsDraft.recTrendingWeight,
          recFreshnessWeight: weightsDraft.recFreshnessWeight,
          explorationRatioPct: weightsDraft.explorationRatioPct,
          trendCompletionWeight: weightsDraft.trendCompletionWeight,
          trendEngagementWeight: weightsDraft.trendEngagementWeight,
          trendBookmarkWeight: weightsDraft.trendBookmarkWeight,
          trendReviewWeight: weightsDraft.trendReviewWeight,
          newVoiceMaxFollowers: weightsDraft.newVoiceMaxFollowers,
          newVoiceWindowDays: weightsDraft.newVoiceWindowDays,
        },
        requireToken: true,
      });
      showToast('Recommendation & trending ranking weights saved');
      await loadDashboard();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not save ranking configuration.');
    } finally {
      setSavingWeights(false);
    }
  };

  const tabs: { id: AdminDiscoveryTab; label: string; icon: React.ComponentType<{ className?: string }> }[] = [
    { id: 'analytics', label: 'Analytics', icon: BarChart3 },
    { id: 'collections', label: 'Curated Collections', icon: Layers },
    { id: 'featured', label: 'Featured & Visibility', icon: Sparkles },
    { id: 'moderation', label: 'Reviews & Lists', icon: Flag },
    { id: 'weights', label: 'Ranking Weights', icon: Sliders },
  ];

  return (
    <AdminGuard activeSection="admin-discovery">
      <header className="pb-6 border-b border-hairline">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <div className="inline-flex items-center gap-1.5 text-xs font-mono text-violet-ink">
              <ShieldCheck className="w-3.5 h-3.5" />
              <span>Admin Governance · Discovery &amp; Editorial</span>
            </div>
            <h1 className="mt-1 font-serif text-3xl font-semibold tracking-tight text-ink">
              Discovery &amp; Curation Control
            </h1>
            <p className="mt-1 text-sm text-secondary">
              Aggregated discovery analytics, editorial collections, featured selections, review
              moderation, and configurable ranking weights.
            </p>
          </div>
          <button
            type="button"
            onClick={loadDashboard}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-md border border-hairline text-xs font-medium text-ink hover:bg-subtle cursor-pointer"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            <span>Refresh</span>
          </button>
        </div>

        <div className="mt-5 flex items-center gap-1.5 overflow-x-auto pb-1">
          {tabs.map((tab) => {
            const Icon = tab.icon;
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                className={`px-3.5 py-2 rounded-md text-xs font-medium inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer ${
                  active
                    ? 'bg-cta text-cta-fg'
                    : 'text-secondary hover:text-ink hover:bg-subtle/70'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                <span>{tab.label}</span>
              </button>
            );
          })}
        </div>
      </header>

      {error && <div className="py-8 text-sm text-secondary">{error}</div>}
      {loading && !data ? (
        <div className="py-8 space-y-4">
          <div className="h-32 rounded-lg bg-elevated animate-pulse" />
          <div className="h-48 rounded-lg bg-elevated animate-pulse" />
        </div>
      ) : data ? (
        <div className="py-6 space-y-8">
          {/* TAB 1: ANALYTICS */}
          {activeTab === 'analytics' && (
            <div className="space-y-8">
              <div className="p-4 rounded-lg bg-elevated border border-hairline text-xs text-secondary">
                Privacy safeguard: All metrics below are platform-wide aggregates only. Individual
                private reading histories and private reading lists are never exposed.
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
                {[
                  { label: 'Opens (7d)', value: data.kpis.opens7d },
                  { label: 'Read Starts (7d)', value: data.kpis.readStarts7d },
                  { label: 'Read Completions (7d)', value: data.kpis.readCompletions7d },
                  { label: 'Rec Clicks (7d)', value: data.kpis.recommendationClicks7d },
                  { label: 'Searches (7d)', value: data.kpis.searches7d },
                  { label: 'Search Clicks (7d)', value: data.kpis.searchClicks7d },
                  { label: 'Saves / Bookmarks (7d)', value: data.kpis.saves7d },
                  { label: 'Follows (7d)', value: data.kpis.follows7d },
                  { label: 'Reviews Total', value: data.kpis.reviewsTotal },
                  {
                    label: 'Avg Rating',
                    value:
                      data.kpis.averagePlatformRating !== null
                        ? `${data.kpis.averagePlatformRating.toFixed(2)} / 5`
                        : '—',
                  },
                  { label: 'Public Reading Lists', value: data.kpis.publicReadingListsTotal },
                  { label: 'Collection Follows', value: data.kpis.collectionFollowsTotal },
                ].map((stat) => (
                  <div key={stat.label} className="p-4 rounded-lg bg-card border border-hairline">
                    <div className="text-xs text-muted">{stat.label}</div>
                    <div className="mt-1 font-mono text-2xl font-semibold text-ink tabular-nums">
                      {typeof stat.value === 'number' ? stat.value.toLocaleString() : stat.value}
                    </div>
                  </div>
                ))}
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                <section className="p-5 rounded-lg bg-card border border-hairline space-y-3">
                  <h2 className="text-sm font-semibold text-ink">Top Search Queries (7d)</h2>
                  {data.topSearchQueries.length === 0 ? (
                    <p className="text-xs text-muted">No search queries logged in the last 7 days.</p>
                  ) : (
                    <div className="divide-y divide-hairline text-xs">
                      {data.topSearchQueries.map((row) => (
                        <div key={row.query} className="py-2 flex items-center justify-between">
                          <span className="font-medium text-ink truncate">{row.query}</span>
                          <span className="font-mono text-muted tabular-nums shrink-0">
                            {row.count} searches · {row.clicks} clicks
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </section>

                <section className="p-5 rounded-lg bg-card border border-hairline space-y-3">
                  <h2 className="text-sm font-semibold text-ink">Curated Collection Performance</h2>
                  {data.collectionPerformance.length === 0 ? (
                    <p className="text-xs text-muted">No curated collections yet.</p>
                  ) : (
                    <div className="divide-y divide-hairline text-xs">
                      {data.collectionPerformance.map((col) => (
                        <div key={col.id} className="py-2 flex items-center justify-between gap-3">
                          <div className="min-w-0">
                            <button
                              type="button"
                              onClick={() => navigate('collection', col.slug)}
                              className="font-medium text-ink hover:text-secondary truncate block cursor-pointer"
                            >
                              {col.title}
                            </button>
                            <div className="text-[11px] text-muted capitalize">
                              {col.status} · {col.publicationsCount} works
                            </div>
                          </div>
                          <span className="font-mono text-muted tabular-nums shrink-0">
                            {col.views7d} views · {col.followersCount} followers
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </section>
              </div>
            </div>
          )}

          {/* TAB 2: CURATED COLLECTIONS */}
          {activeTab === 'collections' && (
            <div className="space-y-8">
              <form
                onSubmit={handleSaveCollection}
                className="p-6 rounded-xl bg-card border border-hairline space-y-4"
              >
                <div className="flex items-center justify-between">
                  <h2 className="text-sm font-semibold text-ink">
                    {editingColId ? 'Edit Curated Collection' : 'Create Curated Collection'}
                  </h2>
                  {editingColId && (
                    <button
                      type="button"
                      onClick={resetCollectionForm}
                      className="text-xs text-secondary hover:text-ink cursor-pointer"
                    >
                      Cancel edit
                    </button>
                  )}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-medium text-secondary mb-1">Title</label>
                    <input
                      type="text"
                      required
                      value={colTitle}
                      onChange={(e) => setColTitle(e.target.value)}
                      placeholder="e.g. Lagos Architecture & Urban Memory"
                      className="w-full px-3 py-2 rounded-md bg-canvas border border-hairline text-sm text-ink"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-secondary mb-1">
                      Theme tag
                    </label>
                    <input
                      type="text"
                      value={colThemeTag}
                      onChange={(e) => setColThemeTag(e.target.value)}
                      placeholder="e.g. Editor's Spotlight"
                      className="w-full px-3 py-2 rounded-md bg-canvas border border-hairline text-sm text-ink"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-medium text-secondary mb-1">
                    Curatorial description
                  </label>
                  <textarea
                    rows={2}
                    value={colDescription}
                    onChange={(e) => setColDescription(e.target.value)}
                    placeholder="Explain what unites the publications in this collection..."
                    className="w-full px-3 py-2 rounded-md bg-canvas border border-hairline text-sm text-ink"
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                  <div>
                    <label className="block text-xs font-medium text-secondary mb-1">Status</label>
                    <select
                      value={colStatus}
                      onChange={(e) =>
                        setColStatus(
                          e.target.value as 'draft' | 'scheduled' | 'published' | 'archived',
                        )
                      }
                      className="w-full px-3 py-2 rounded-md bg-canvas border border-hairline text-xs text-ink"
                    >
                      <option value="published">Published (Live)</option>
                      <option value="scheduled">Scheduled</option>
                      <option value="draft">Draft</option>
                      <option value="archived">Archived</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-secondary mb-1">
                      Publish schedule (optional)
                    </label>
                    <input
                      type="datetime-local"
                      value={colPublishAt}
                      onChange={(e) => setColPublishAt(e.target.value)}
                      className="w-full px-3 py-2 rounded-md bg-canvas border border-hairline text-xs text-ink"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-secondary mb-1">
                      Cover theme
                    </label>
                    <select
                      value={colCoverTheme}
                      onChange={(e) => setColCoverTheme(e.target.value as CoverTheme)}
                      className="w-full px-3 py-2 rounded-md bg-canvas border border-hairline text-xs text-ink capitalize"
                    >
                      {COVER_THEMES.map((t) => (
                        <option key={t} value={t}>
                          {t}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <div>
                  <div className="text-xs font-medium text-secondary mb-1.5">Genres</div>
                  <div className="flex flex-wrap gap-1.5">
                    {GENRE_LIST.slice(0, 14).map((g) => {
                      const active = colGenres.includes(g);
                      return (
                        <button
                          key={g}
                          type="button"
                          onClick={() =>
                            setColGenres((prev) =>
                              prev.includes(g) ? prev.filter((x) => x !== g) : [...prev, g],
                            )
                          }
                          className={`px-2.5 py-1 rounded-md text-xs cursor-pointer ${
                            active
                              ? 'bg-highlight text-ink font-semibold border border-border-strong'
                              : 'bg-elevated text-secondary border border-hairline'
                          }`}
                        >
                          {g}
                        </button>
                      );
                    })}
                  </div>
                </div>

                <label className="inline-flex items-center gap-2 text-xs text-ink cursor-pointer">
                  <input
                    type="checkbox"
                    checked={colFeatured}
                    onChange={(e) => setColFeatured(e.target.checked)}
                    className="accent-deep-teal"
                  />
                  <span>Feature on Discover landing strip</span>
                </label>

                <div className="flex justify-end">
                  <button
                    type="submit"
                    disabled={savingCol}
                    className="px-4 py-2 rounded-md bg-cta text-cta-fg text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>
                      {savingCol
                        ? 'Saving...'
                        : editingColId
                          ? 'Save collection'
                          : 'Create collection'}
                    </span>
                  </button>
                </div>
              </form>

              {/* Manage Items Panel */}
              {managingItemsCol && (
                <div className="p-6 rounded-xl bg-elevated border border-border-strong space-y-4">
                  <div className="flex items-center justify-between">
                    <h3 className="text-sm font-semibold text-ink">
                      Curate publications in “{managingItemsCol.title}”
                    </h3>
                    <button
                      type="button"
                      onClick={() => setManagingItemsCol(null)}
                      className="text-xs text-secondary hover:text-ink cursor-pointer"
                    >
                      Close
                    </button>
                  </div>

                  <div className="flex gap-2">
                    <select
                      value={addPubId}
                      onChange={(e) => setAddPubId(e.target.value)}
                      className="flex-1 px-3 py-2 rounded-md bg-canvas border border-hairline text-xs text-ink"
                    >
                      <option value="">Select a published work to add...</option>
                      {data.managedPublications
                        .filter((p) => !itemEntries.some((e) => e.publicationId === p.id))
                        .map((p) => (
                          <option key={p.id} value={p.id}>
                            {p.title} — {p.author?.displayName ?? 'Writer'} ({p.format})
                          </option>
                        ))}
                    </select>
                    <button
                      type="button"
                      onClick={() => {
                        if (!addPubId) return;
                        const pub = data.managedPublications.find((p) => p.id === addPubId);
                        if (!pub) return;
                        setItemEntries((prev) => [
                          ...prev,
                          { publicationId: pub.id, title: pub.title, curatorNote: '' },
                        ]);
                        setAddPubId('');
                      }}
                      className="px-3.5 py-2 rounded-md bg-cta text-cta-fg text-xs font-semibold cursor-pointer"
                    >
                      Add
                    </button>
                  </div>

                  <div className="space-y-2.5">
                    {itemEntries.map((entry, idx) => (
                      <div
                        key={entry.publicationId}
                        className="p-3 rounded-lg bg-card border border-hairline flex flex-col sm:flex-row sm:items-center gap-3"
                      >
                        <div className="flex-1 min-w-0 space-y-1.5">
                          <div className="text-xs font-semibold text-ink truncate">
                            {idx + 1}. {entry.title}
                          </div>
                          <input
                            type="text"
                            value={entry.curatorNote}
                            onChange={(e) =>
                              setItemEntries((prev) =>
                                prev.map((it, i) =>
                                  i === idx ? { ...it, curatorNote: e.target.value } : it,
                                ),
                              )
                            }
                            placeholder="Optional curator note..."
                            className="w-full px-2.5 py-1.5 rounded-md bg-canvas border border-hairline text-xs text-ink"
                          />
                        </div>
                        <div className="flex items-center gap-1 shrink-0">
                          <button
                            type="button"
                            disabled={idx === 0}
                            onClick={() =>
                              setItemEntries((prev) => {
                                const next = [...prev];
                                [next[idx - 1], next[idx]] = [next[idx], next[idx - 1]];
                                return next;
                              })
                            }
                            className="p-1.5 rounded border border-hairline text-secondary hover:text-ink disabled:opacity-30 cursor-pointer"
                          >
                            <ArrowUp className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            disabled={idx === itemEntries.length - 1}
                            onClick={() =>
                              setItemEntries((prev) => {
                                const next = [...prev];
                                [next[idx], next[idx + 1]] = [next[idx + 1], next[idx]];
                                return next;
                              })
                            }
                            className="p-1.5 rounded border border-hairline text-secondary hover:text-ink disabled:opacity-30 cursor-pointer"
                          >
                            <ArrowDown className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              setItemEntries((prev) => prev.filter((_, i) => i !== idx))
                            }
                            className="p-1.5 rounded border border-hairline text-secondary hover:text-ink cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>

                  <div className="flex justify-end">
                    <button
                      type="button"
                      disabled={savingItems}
                      onClick={handleSaveCollectionItems}
                      className="px-4 py-2 rounded-md bg-cta text-cta-fg text-xs font-semibold cursor-pointer disabled:opacity-50"
                    >
                      {savingItems ? 'Saving order...' : 'Save collection publications'}
                    </button>
                  </div>
                </div>
              )}

              {/* Collections List */}
              <div className="space-y-3">
                {data.collections.map((col) => (
                  <div
                    key={col.id}
                    className="p-4 rounded-lg bg-card border border-hairline flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                  >
                    <div className="min-w-0">
                      <div className="text-xs text-muted flex flex-wrap items-center gap-2">
                        <span className="capitalize font-medium text-violet-ink">{col.status}</span>
                        {col.isFeatured && <span>· Featured</span>}
                        <span>· {col.publicationsCount} works</span>
                        <span>· {col.followersCount} followers</span>
                      </div>
                      <button
                        type="button"
                        onClick={() => navigate('collection', col.slug)}
                        className="mt-0.5 font-serif text-base font-semibold text-ink hover:text-secondary text-left cursor-pointer"
                      >
                        {col.title}
                      </button>
                    </div>
                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() => openManageItems(col)}
                        className="px-3 py-1.5 rounded-md bg-highlight text-ink text-xs font-medium cursor-pointer"
                      >
                        Curate items
                      </button>
                      <button
                        type="button"
                        onClick={() => loadCollectionIntoEditor(col)}
                        className="px-3 py-1.5 rounded-md border border-hairline text-xs text-ink hover:bg-subtle cursor-pointer"
                      >
                        Edit
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDeleteCollection(col.id)}
                        className="p-1.5 rounded-md border border-hairline text-muted hover:text-ink cursor-pointer"
                        aria-label={`Delete ${col.title}`}
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* TAB 3: FEATURED & VISIBILITY */}
          {activeTab === 'featured' && (
            <div className="space-y-8">
              <section className="space-y-3">
                <h2 className="text-sm font-semibold text-ink">
                  Publication Featured &amp; Discovery Controls
                </h2>
                <div className="divide-y divide-hairline border-y border-hairline">
                  {data.managedPublications.map((pub) => (
                    <div
                      key={pub.id}
                      className="py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                    >
                      <div className="min-w-0">
                        <button
                          type="button"
                          onClick={() => openPublication(pub.slug)}
                          className="font-serif text-base font-semibold text-ink hover:text-secondary truncate block text-left cursor-pointer"
                        >
                          {pub.title}
                        </button>
                        <div className="text-xs text-muted">
                          {pub.author?.displayName ?? 'Writer'} · {pub.format} ·{' '}
                          {pub.likesCount} likes · {pub.reviewsCount ?? 0} reviews
                        </div>
                      </div>
                      <div className="flex flex-wrap items-center gap-2 shrink-0">
                        <button
                          type="button"
                          onClick={() =>
                            handleTogglePublicationFlag(pub.id, {
                              isLeadFeature: !pub.isLeadFeature,
                            })
                          }
                          className={`px-2.5 py-1.5 rounded-md text-xs font-medium cursor-pointer ${
                            pub.isLeadFeature
                              ? 'bg-cta text-cta-fg'
                              : 'border border-hairline text-secondary hover:text-ink'
                          }`}
                        >
                          Lead
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            handleTogglePublicationFlag(pub.id, {
                              isEditorPick: !pub.isEditorPick,
                            })
                          }
                          className={`px-2.5 py-1.5 rounded-md text-xs font-medium cursor-pointer ${
                            pub.isEditorPick
                              ? 'bg-highlight text-ink border border-border-strong'
                              : 'border border-hairline text-secondary hover:text-ink'
                          }`}
                        >
                          Editor&apos;s Pick
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            handleTogglePublicationFlag(pub.id, {
                              discoveryHidden: !pub.discoveryHidden,
                            })
                          }
                          className={`px-2.5 py-1.5 rounded-md text-xs font-medium inline-flex items-center gap-1 cursor-pointer ${
                            pub.discoveryHidden
                              ? 'bg-apricot/25 text-ink border border-border-strong'
                              : 'border border-hairline text-secondary hover:text-ink'
                          }`}
                        >
                          {pub.discoveryHidden ? (
                            <>
                              <EyeOff className="w-3 h-3" />
                              <span>Hidden</span>
                            </>
                          ) : (
                            <>
                              <Eye className="w-3 h-3" />
                              <span>Visible</span>
                            </>
                          )}
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              </section>

              <section className="space-y-3">
                <h2 className="text-sm font-semibold text-ink">
                  Writer New Voices &amp; Featured Flags
                </h2>
                <div className="divide-y divide-hairline border-y border-hairline">
                  {data.managedWriters.map((w) => (
                    <div
                      key={w.id}
                      className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                    >
                      <button
                        type="button"
                        onClick={() => openWriter(w.handle)}
                        className="text-left min-w-0 cursor-pointer"
                      >
                        <div className="text-sm font-semibold text-ink hover:text-secondary">
                          {w.displayName}{' '}
                          <span className="font-mono text-xs text-muted">@{w.handle}</span>
                        </div>
                        <div className="text-xs text-muted tabular-nums">
                          {w.followersCount} followers
                        </div>
                      </button>
                      <div className="flex items-center gap-2 shrink-0">
                        <button
                          type="button"
                          onClick={() =>
                            handleToggleWriterFlag(w.id, {
                              isEmergingVoice: !w.isEmergingVoice,
                            })
                          }
                          className={`px-3 py-1.5 rounded-md text-xs font-medium cursor-pointer ${
                            w.isEmergingVoice
                              ? 'bg-highlight text-ink border border-border-strong'
                              : 'border border-hairline text-secondary hover:text-ink'
                          }`}
                        >
                          Emerging Voice
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            handleToggleWriterFlag(w.id, {
                              isFeaturedWriter: !w.isFeaturedWriter,
                            })
                          }
                          className={`px-3 py-1.5 rounded-md text-xs font-medium cursor-pointer ${
                            w.isFeaturedWriter
                              ? 'bg-cta text-cta-fg'
                              : 'border border-hairline text-secondary hover:text-ink'
                          }`}
                        >
                          Featured Writer
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              </section>
            </div>
          )}

          {/* TAB 4: MODERATION */}
          {activeTab === 'moderation' && (
            <div className="space-y-8">
              <section className="space-y-3">
                <h2 className="text-sm font-semibold text-ink">
                  Reported Reviews ({data.reviewReports.length})
                </h2>
                {data.reviewReports.length === 0 ? (
                  <p className="text-xs text-muted">No review reports in queue.</p>
                ) : (
                  <div className="space-y-3">
                    {data.reviewReports.map((rep) => (
                      <div
                        key={rep.id}
                        className="p-4 rounded-lg bg-card border border-hairline space-y-2.5"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                          <span className="font-semibold text-ink">
                            {rep.publicationTitle} · {rep.reviewRating}/5 by @
                            {rep.reviewerHandle ?? 'reader'}
                          </span>
                          <span className="capitalize text-violet-ink font-medium">
                            {rep.status} · Review: {rep.reviewStatus}
                          </span>
                        </div>
                        <p className="text-xs text-body">{rep.reviewBody || '(Rating only)'}</p>
                        <div className="text-xs text-muted">
                          Reported by @{rep.reporterHandle ?? 'user'}: {rep.reason}
                          {rep.details ? ` — ${rep.details}` : ''}
                        </div>
                        {rep.status === 'open' && (
                          <div className="flex flex-wrap gap-2 pt-1">
                            <button
                              type="button"
                              onClick={() => handleReviewReportAction(rep.id, 'dismissed', 'keep')}
                              className="px-3 py-1.5 rounded-md border border-hairline text-xs text-ink hover:bg-subtle cursor-pointer"
                            >
                              Dismiss report
                            </button>
                            <button
                              type="button"
                              onClick={() => handleReviewReportAction(rep.id, 'resolved', 'hide')}
                              className="px-3 py-1.5 rounded-md bg-highlight text-ink text-xs font-medium cursor-pointer"
                            >
                              Hide review
                            </button>
                            <button
                              type="button"
                              onClick={() => handleReviewReportAction(rep.id, 'resolved', 'remove')}
                              className="px-3 py-1.5 rounded-md bg-cta text-cta-fg text-xs font-semibold cursor-pointer"
                            >
                              Remove review
                            </button>
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </section>

              <section className="space-y-3">
                <h2 className="text-sm font-semibold text-ink">Recent Reader Reviews</h2>
                <div className="divide-y divide-hairline border-y border-hairline">
                  {data.recentReviews.map((rev) => (
                    <div
                      key={rev.id}
                      className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                    >
                      <div className="min-w-0">
                        <div className="text-xs text-muted flex items-center gap-2">
                          <span className="inline-flex items-center gap-0.5 text-ink font-mono">
                            <Star className="w-3 h-3 text-apricot-ink" fill="currentColor" />
                            {rev.rating}
                          </span>
                          <span>by @{rev.reviewer?.handle ?? 'reader'}</span>
                          <span>on {rev.publicationTitle ?? 'Publication'}</span>
                          <span className="capitalize text-violet-ink">({rev.status})</span>
                        </div>
                        <p className="mt-1 text-xs text-body line-clamp-2">
                          {rev.title ? `${rev.title} — ` : ''}
                          {rev.body || '(Rating only)'}
                        </p>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        {(['published', 'hidden', 'removed'] as const).map((st) => (
                          <button
                            key={st}
                            type="button"
                            onClick={() => handleModerateReview(rev.id, st)}
                            className={`px-2.5 py-1 rounded text-xs capitalize cursor-pointer ${
                              rev.status === st
                                ? 'bg-highlight text-ink font-semibold border border-border-strong'
                                : 'border border-hairline text-secondary hover:text-ink'
                            }`}
                          >
                            {st}
                          </button>
                        ))}
                      </div>
                    </div>
                  ))}
                </div>
              </section>

              <section className="space-y-3">
                <h2 className="text-sm font-semibold text-ink">Public Reading Lists Moderation</h2>
                <div className="divide-y divide-hairline border-y border-hairline">
                  {data.publicReadingLists.map((list) => (
                    <div
                      key={list.id}
                      className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                    >
                      <div className="min-w-0">
                        <div className="text-sm font-semibold text-ink">{list.title}</div>
                        <div className="text-xs text-muted">
                          by @{list.owner?.handle ?? 'reader'} · {list.publicationIds.length} works
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => handleModerateList(list.id, !list.isHiddenByAdmin)}
                        className={`px-3 py-1.5 rounded-md text-xs font-medium cursor-pointer shrink-0 ${
                          list.isHiddenByAdmin
                            ? 'bg-apricot/25 text-ink border border-border-strong'
                            : 'border border-hairline text-secondary hover:text-ink'
                        }`}
                      >
                        {list.isHiddenByAdmin ? 'Hidden (Restore)' : 'Hide from discovery'}
                      </button>
                    </div>
                  ))}
                </div>
              </section>
            </div>
          )}

          {/* TAB 5: RANKING WEIGHTS */}
          {activeTab === 'weights' && weightsDraft && (
            <form
              onSubmit={handleSaveWeights}
              className="p-6 rounded-xl bg-card border border-hairline space-y-6 max-w-2xl"
            >
              <div>
                <h2 className="text-sm font-semibold text-ink">
                  Configurable Recommendation, Trending &amp; New Voices Weights
                </h2>
                <p className="mt-1 text-xs text-secondary">
                  Tune how interest affinity, followed writers, co-engagement, freshness, and
                  exploration ratio balance across discovery feeds.
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                {(
                  [
                    { key: 'recInterestWeight', label: 'Rec: Genre & topic interest weight' },
                    { key: 'recFollowWeight', label: 'Rec: Followed writer weight' },
                    { key: 'recCoEngagementWeight', label: 'Rec: Collaborative co-engagement weight' },
                    { key: 'recTrendingWeight', label: 'Rec: Platform quality & trending weight' },
                    { key: 'recFreshnessWeight', label: 'Rec: Publication freshness weight' },
                    {
                      key: 'explorationRatioPct',
                      label: 'Exploration ratio % (unfamiliar writers)',
                    },
                    { key: 'trendCompletionWeight', label: 'Trending: Read completion weight' },
                    { key: 'trendEngagementWeight', label: 'Trending: Likes & comments weight' },
                    { key: 'trendBookmarkWeight', label: 'Trending: Saves & bookmarks weight' },
                    { key: 'trendReviewWeight', label: 'Trending: Verified review weight' },
                    { key: 'newVoiceMaxFollowers', label: 'New Voices: Max followers threshold' },
                    { key: 'newVoiceWindowDays', label: 'New Voices: Activity window (days)' },
                  ] as const
                ).map((field) => (
                  <div key={field.key}>
                    <label className="block text-xs font-medium text-secondary mb-1">
                      {field.label}
                    </label>
                    <input
                      type="number"
                      min={0}
                      max={field.key === 'explorationRatioPct' ? 80 : 10000}
                      value={weightsDraft[field.key]}
                      onChange={(e) =>
                        setWeightsDraft((prev) =>
                          prev ? { ...prev, [field.key]: Number(e.target.value) || 0 } : prev,
                        )
                      }
                      className="w-full px-3 py-2 rounded-md bg-canvas border border-hairline text-sm font-mono text-ink"
                    />
                  </div>
                ))}
              </div>

              <div className="flex justify-end">
                <button
                  type="submit"
                  disabled={savingWeights}
                  className="px-4 py-2 rounded-md bg-cta text-cta-fg text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                >
                  <Check className="w-3.5 h-3.5" />
                  <span>{savingWeights ? 'Saving...' : 'Save ranking configuration'}</span>
                </button>
              </div>
            </form>
          )}
        </div>
      ) : null}
    </AdminGuard>
  );
}
