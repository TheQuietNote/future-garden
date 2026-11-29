import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  BarChart3,
  Bookmark,
  Eye,
  Heart,
  MessageCircle,
  PenLine,
  Users,
} from 'lucide-react';
import { AppShell } from '../components/AppShell';
import { usePlatform } from '../context/PlatformContext';
import { apiRequest } from '../lib/api';
import { WriterAnalyticsData } from '../types/domain';

interface WriterAnalyticsPageProps {
  publicationId?: string;
}

type SortMetric = 'views' | 'likes' | 'comments' | 'bookmarks';

export function WriterAnalyticsPage({ publicationId }: WriterAnalyticsPageProps) {
  const { currentUser, authLoading, navigate, openPublication } = usePlatform();

  const [selectedPubId, setSelectedPubId] = useState<string>(publicationId ?? '');
  const [sortBy, setSortBy] = useState<SortMetric>('views');
  const [data, setData] = useState<WriterAnalyticsData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setSelectedPubId(publicationId ?? '');
  }, [publicationId]);

  const loadAnalytics = useCallback(async () => {
    if (!currentUser) {
      setData(null);
      setLoading(false);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const qs = selectedPubId
        ? `?publicationId=${encodeURIComponent(selectedPubId)}`
        : '';
      const res = await apiRequest<WriterAnalyticsData>(`/api/writer/analytics${qs}`, {
        requireToken: true,
      });
      setData(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load writer analytics.');
    } finally {
      setLoading(false);
    }
  }, [currentUser, selectedPubId]);

  useEffect(() => {
    if (!authLoading) {
      loadAnalytics();
    }
  }, [authLoading, loadAnalytics]);

  const sortedPublications = useMemo(() => {
    const list = [...(data?.publications ?? [])];
    list.sort((a, b) => {
      if (sortBy === 'likes') return b.likesCount - a.likesCount;
      if (sortBy === 'comments') return b.commentsCount - a.commentsCount;
      if (sortBy === 'bookmarks') return b.bookmarksCount - a.bookmarksCount;
      return b.viewsCount - a.viewsCount;
    });
    return list;
  }, [data?.publications, sortBy]);

  const focusedPub = useMemo(() => {
    if (!data) return null;
    if (data.focusedPublication) return data.focusedPublication;
    if (selectedPubId) {
      return data.publications.find((p) => p.id === selectedPubId) ?? null;
    }
    return data.publications[0] ?? null;
  }, [data, selectedPubId]);

  if (!authLoading && !currentUser) {
    return (
      <AppShell>
        <section className="py-16 max-w-md mx-auto text-center space-y-4">
          <h1 className="font-serif text-2xl font-semibold text-ink">Writer Analytics</h1>
          <p className="text-sm text-secondary">
            Sign in to view readership, appreciations, bookmarks, and per-publication engagement.
          </p>
          <button
            type="button"
            onClick={() => navigate('auth')}
            className="px-5 py-2.5 rounded-lg bg-cta text-cta-fg text-sm font-semibold cursor-pointer"
          >
            Sign in
          </button>
        </section>
      </AppShell>
    );
  }

  const maxFormatViews = Math.max(1, ...(data?.byFormat.map((f) => f.views) ?? [1]));

  return (
    <AppShell>
      <header className="pb-6 border-b border-hairline flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div className="space-y-1.5">
          <div className="text-xs font-mono text-secondary">Writer Workspace · Analytics</div>
          <h1 className="font-serif text-3xl sm:text-[34px] font-semibold tracking-tight text-ink">
            Readership &amp; Engagement
          </h1>
          <p className="text-sm text-secondary">
            Real readership metrics aggregated from your publications, reader reactions, comments,
            and saves.
          </p>
        </div>
        <button
          type="button"
          onClick={() => navigate('writer-publications')}
          className="px-3.5 py-2 rounded-lg border border-hairline bg-card text-xs font-medium text-ink hover:bg-subtle cursor-pointer shrink-0 whitespace-nowrap"
        >
          Manage Publications
        </button>
      </header>

      {loading || authLoading ? (
        <div className="py-8 space-y-6">
          <div className="grid grid-cols-2 lg:grid-cols-6 gap-3.5">
            {[1, 2, 3, 4, 5, 6].map((i) => (
              <div key={i} className="h-24 rounded-xl bg-elevated animate-pulse" />
            ))}
          </div>
          <div className="h-64 rounded-xl bg-elevated animate-pulse" />
        </div>
      ) : error || !data ? (
        <div className="py-12 text-center space-y-3">
          <p className="text-sm text-secondary">{error ?? 'Could not load analytics.'}</p>
          <button
            type="button"
            onClick={loadAnalytics}
            className="px-4 py-2 rounded-lg bg-cta text-cta-fg text-xs font-semibold cursor-pointer"
          >
            Retry
          </button>
        </div>
      ) : (
        <div className="py-7 space-y-9">
          {/* Summary KPI Strip */}
          <section aria-label="Account readership totals">
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3.5">
              <div className="p-4 rounded-xl bg-card border border-hairline">
                <div className="flex items-center justify-between text-xs text-muted">
                  <span>Views</span>
                  <Eye className="w-3.5 h-3.5" />
                </div>
                <div className="mt-1.5 font-mono text-2xl font-semibold text-ink tabular-nums">
                  {data.summary.totalViews.toLocaleString()}
                </div>
              </div>

              <div className="p-4 rounded-xl bg-card border border-hairline">
                <div className="flex items-center justify-between text-xs text-muted">
                  <span>Appreciations</span>
                  <Heart className="w-3.5 h-3.5" />
                </div>
                <div className="mt-1.5 font-mono text-2xl font-semibold text-ink tabular-nums">
                  {data.summary.totalLikes.toLocaleString()}
                </div>
              </div>

              <div className="p-4 rounded-xl bg-card border border-hairline">
                <div className="flex items-center justify-between text-xs text-muted">
                  <span>Comments</span>
                  <MessageCircle className="w-3.5 h-3.5" />
                </div>
                <div className="mt-1.5 font-mono text-2xl font-semibold text-ink tabular-nums">
                  {data.summary.totalComments.toLocaleString()}
                </div>
              </div>

              <div className="p-4 rounded-xl bg-card border border-hairline">
                <div className="flex items-center justify-between text-xs text-muted">
                  <span>Saves</span>
                  <Bookmark className="w-3.5 h-3.5" />
                </div>
                <div className="mt-1.5 font-mono text-2xl font-semibold text-ink tabular-nums">
                  {data.summary.totalBookmarks.toLocaleString()}
                </div>
              </div>

              <div className="p-4 rounded-xl bg-card border border-hairline">
                <div className="flex items-center justify-between text-xs text-muted">
                  <span>Followers</span>
                  <Users className="w-3.5 h-3.5" />
                </div>
                <div className="mt-1.5 font-mono text-2xl font-semibold text-ink tabular-nums">
                  {data.summary.followersCount.toLocaleString()}
                </div>
              </div>

              <div className="p-4 rounded-xl bg-card border border-hairline">
                <div className="flex items-center justify-between text-xs text-muted">
                  <span>Engagement</span>
                  <BarChart3 className="w-3.5 h-3.5" />
                </div>
                <div className="mt-1.5 font-mono text-2xl font-semibold text-ink tabular-nums">
                  {data.summary.engagementRate}%
                </div>
              </div>
            </div>
          </section>

          {data.publications.length === 0 ? (
            <div className="p-10 rounded-xl bg-card border border-hairline text-center space-y-3">
              <BarChart3 className="w-6 h-6 text-muted mx-auto" />
              <h2 className="font-serif text-xl font-semibold text-ink">
                No publication metrics yet
              </h2>
              <p className="text-xs text-secondary max-w-md mx-auto leading-relaxed">
                Once you publish an essay, story, book, or poem, its views, appreciations, comments,
                and reader saves will appear here automatically.
              </p>
              <button
                type="button"
                onClick={() => navigate('write', 'new')}
                className="px-4 py-2 rounded-lg bg-cta text-cta-fg text-xs font-semibold cursor-pointer"
              >
                Start writing
              </button>
            </div>
          ) : (
            <>
              {/* Format Breakdown & Single-Publication Spotlight */}
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-7">
                {/* Format Breakdown */}
                <section className="lg:col-span-5 p-5 rounded-xl bg-card border border-hairline space-y-4">
                  <div>
                    <h2 className="text-sm font-semibold text-ink">Performance by Format</h2>
                    <p className="text-xs text-muted mt-0.5">
                      Total views and appreciations grouped by writing format.
                    </p>
                  </div>
                  <div className="space-y-3.5">
                    {data.byFormat.map((row) => {
                      const pct = Math.max(8, Math.round((row.views / maxFormatViews) * 100));
                      return (
                        <div key={row.format} className="space-y-1">
                          <div className="flex items-baseline justify-between text-xs">
                            <span className="font-medium text-ink capitalize">
                              {row.format}{' '}
                              <span className="text-muted font-normal">({row.count})</span>
                            </span>
                            <span className="font-mono text-muted tabular-nums">
                              {row.views.toLocaleString()} views · {row.likes} likes
                            </span>
                          </div>
                          <div className="h-1.5 rounded-full bg-elevated overflow-hidden">
                            <div
                              className="h-full rounded-full bg-deep-teal dark:bg-fresh-mint"
                              style={{ width: `${pct}%` }}
                            />
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </section>

                {/* Individual Publication Drilldown */}
                <section className="lg:col-span-7 p-5 rounded-xl bg-card border border-hairline space-y-4">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div>
                      <h2 className="text-sm font-semibold text-ink">Publication Breakdown</h2>
                      <p className="text-xs text-muted mt-0.5">
                        Inspect detailed readership for an individual work.
                      </p>
                    </div>
                    <select
                      aria-label="Select publication for detailed analytics"
                      value={focusedPub?.id ?? ''}
                      onChange={(e) => setSelectedPubId(e.target.value)}
                      className="px-3 py-1.5 rounded-md bg-canvas border border-hairline text-xs text-ink max-w-xs"
                    >
                      {data.publications.map((pub) => (
                        <option key={pub.id} value={pub.id}>
                          {pub.title || 'Untitled Draft'}
                        </option>
                      ))}
                    </select>
                  </div>

                  {focusedPub && (
                    <div className="pt-3 border-t border-hairline space-y-4">
                      <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                        <div className="min-w-0">
                          <div className="font-serif text-xl font-semibold text-ink">
                            {focusedPub.title || 'Untitled Draft'}
                          </div>
                          <div className="mt-1 text-xs text-muted flex flex-wrap items-center gap-x-2 tabular-nums">
                            <span className="capitalize font-medium text-secondary">
                              {focusedPub.status}
                            </span>
                            <span aria-hidden="true">·</span>
                            <span className="capitalize">{focusedPub.format}</span>
                            <span aria-hidden="true">·</span>
                            <span>{focusedPub.wordCount.toLocaleString()} words</span>
                            <span aria-hidden="true">·</span>
                            <span>{focusedPub.readTimeMinutes} min read</span>
                          </div>
                        </div>
                        <div className="flex items-center gap-2 shrink-0">
                          <button
                            type="button"
                            onClick={() => navigate('write', focusedPub.id)}
                            className="px-3 py-1.5 rounded-md border border-hairline text-xs font-medium text-ink hover:bg-subtle inline-flex items-center gap-1 cursor-pointer"
                          >
                            <PenLine className="w-3.5 h-3.5" />
                            <span>Edit</span>
                          </button>
                          {(focusedPub.status === 'published' || focusedPub.status === 'unlisted') && (
                            <button
                              type="button"
                              onClick={() => openPublication(focusedPub.slug)}
                              className="px-3 py-1.5 rounded-md bg-cta text-cta-fg text-xs font-semibold cursor-pointer"
                            >
                              Open
                            </button>
                          )}
                        </div>
                      </div>

                      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                        <div className="p-3 rounded-lg bg-canvas border border-hairline">
                          <div className="text-[11px] text-muted">Views</div>
                          <div className="mt-0.5 font-mono text-lg font-semibold text-ink tabular-nums">
                            {focusedPub.viewsCount.toLocaleString()}
                          </div>
                        </div>
                        <div className="p-3 rounded-lg bg-canvas border border-hairline">
                          <div className="text-[11px] text-muted">Appreciations</div>
                          <div className="mt-0.5 font-mono text-lg font-semibold text-ink tabular-nums">
                            {focusedPub.likesCount.toLocaleString()}
                          </div>
                        </div>
                        <div className="p-3 rounded-lg bg-canvas border border-hairline">
                          <div className="text-[11px] text-muted">Comments</div>
                          <div className="mt-0.5 font-mono text-lg font-semibold text-ink tabular-nums">
                            {focusedPub.commentsCount.toLocaleString()}
                          </div>
                        </div>
                        <div className="p-3 rounded-lg bg-canvas border border-hairline">
                          <div className="text-[11px] text-muted">Bookmarks</div>
                          <div className="mt-0.5 font-mono text-lg font-semibold text-ink tabular-nums">
                            {focusedPub.bookmarksCount.toLocaleString()}
                          </div>
                        </div>
                      </div>
                    </div>
                  )}
                </section>
              </div>

              {/* All Publications Performance Table */}
              <section aria-labelledby="all-pubs-metrics" className="space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <h2 id="all-pubs-metrics" className="text-sm font-semibold text-ink">
                    All Works Performance
                  </h2>
                  <div className="flex items-center gap-1.5 text-xs">
                    <span className="text-muted">Sort by:</span>
                    {(
                      [
                        { id: 'views', label: 'Views' },
                        { id: 'likes', label: 'Likes' },
                        { id: 'comments', label: 'Comments' },
                        { id: 'bookmarks', label: 'Saves' },
                      ] as const
                    ).map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => setSortBy(opt.id)}
                        className={`px-2.5 py-1 rounded-md font-medium cursor-pointer ${
                          sortBy === opt.id
                            ? 'bg-highlight text-ink border border-border-strong'
                            : 'text-secondary hover:text-ink hover:bg-subtle'
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="overflow-x-auto rounded-xl border border-hairline bg-card">
                  <table className="w-full text-left border-collapse text-xs">
                    <thead>
                      <tr className="border-b border-hairline text-muted font-medium">
                        <th className="py-3 px-4">Publication</th>
                        <th className="py-3 px-3">Format</th>
                        <th className="py-3 px-3">Status</th>
                        <th className="py-3 px-3 text-right">Views</th>
                        <th className="py-3 px-3 text-right">Likes</th>
                        <th className="py-3 px-3 text-right">Comments</th>
                        <th className="py-3 px-4 text-right">Saves</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-hairline">
                      {sortedPublications.map((pub) => {
                        const isSelected = focusedPub?.id === pub.id;
                        return (
                          <tr
                            key={pub.id}
                            onClick={() => setSelectedPubId(pub.id)}
                            className={`transition-colors cursor-pointer ${
                              isSelected ? 'bg-highlight/35' : 'hover:bg-subtle/50'
                            }`}
                          >
                            <td className="py-3 px-4 font-serif text-sm font-medium text-ink max-w-[260px] truncate">
                              {pub.title || 'Untitled Draft'}
                            </td>
                            <td className="py-3 px-3 capitalize text-secondary">{pub.format}</td>
                            <td className="py-3 px-3 capitalize text-secondary">{pub.status}</td>
                            <td className="py-3 px-3 text-right font-mono tabular-nums text-ink">
                              {pub.viewsCount.toLocaleString()}
                            </td>
                            <td className="py-3 px-3 text-right font-mono tabular-nums text-ink">
                              {pub.likesCount.toLocaleString()}
                            </td>
                            <td className="py-3 px-3 text-right font-mono tabular-nums text-ink">
                              {pub.commentsCount.toLocaleString()}
                            </td>
                            <td className="py-3 px-4 text-right font-mono tabular-nums text-ink">
                              {pub.bookmarksCount.toLocaleString()}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </section>
            </>
          )}
        </div>
      )}
    </AppShell>
  );
}
