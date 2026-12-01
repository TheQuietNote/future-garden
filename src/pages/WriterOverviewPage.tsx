import { useCallback, useEffect, useState } from 'react';
import {
  ArrowUpRight,
  BarChart3,
  BookOpen,
  Coins,
  FileEdit,
  FileText,
  HandCoins,
  Heart,
  Library,
  MessageCircle,
  PenLine,
  UserPlus,
} from 'lucide-react';
import { AppShell } from '../components/AppShell';
import { Avatar } from '../components/Avatar';
import { usePlatform } from '../context/PlatformContext';
import { apiRequest } from '../lib/api';
import { WriterOverviewData } from '../types/domain';

export function WriterOverviewPage() {
  const { currentUser, authLoading, navigate, openPublication, openWriter } = usePlatform();
  const [data, setData] = useState<WriterOverviewData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadOverview = useCallback(async () => {
    if (!currentUser) {
      setData(null);
      setLoading(false);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const res = await apiRequest<WriterOverviewData>('/api/writer/overview', {
        requireToken: true,
      });
      setData(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load your writer overview.');
    } finally {
      setLoading(false);
    }
  }, [currentUser]);

  useEffect(() => {
    if (!authLoading) {
      loadOverview();
    }
  }, [authLoading, loadOverview]);

  if (!authLoading && !currentUser) {
    return (
      <AppShell>
        <section className="py-16 max-w-md mx-auto text-center space-y-4">
          <h1 className="font-serif text-2xl font-semibold text-ink">Writer Workspace</h1>
          <p className="text-sm text-secondary leading-relaxed">
            Sign in with your account to draft essays, manage books and chapters, and view reader
            engagement.
          </p>
          <button
            type="button"
            onClick={() => navigate('auth')}
            className="px-5 py-2.5 rounded-lg bg-cta text-cta-fg text-sm font-semibold cursor-pointer"
          >
            Sign in to write
          </button>
        </section>
      </AppShell>
    );
  }

  const summary = data?.summary;
  const maxTopViews = Math.max(
    1,
    ...(data?.topPublications.map((p) => p.viewsCount) ?? [1]),
  );

  return (
    <AppShell>
      {/* Editorial Studio Greeting */}
      <header className="pb-6 border-b border-hairline flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div className="space-y-1.5">
          <div className="text-xs font-mono text-secondary">Writer Workspace · Overview</div>
          <h1 className="font-serif text-3xl sm:text-[36px] font-semibold tracking-tight text-ink">
            Welcome to your desk, {currentUser?.displayName.split(' ')[0] ?? 'Writer'}
          </h1>
          <p className="text-sm text-secondary max-w-xl">
            Draft new work, shape books and chapters, and follow how readers respond to your
            writing.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => navigate('writer-vault')}
            className="px-3.5 py-2 rounded-lg border border-hairline bg-card text-xs font-medium text-ink hover:bg-subtle inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
          >
            <HandCoins className="w-3.5 h-3.5" />
            <span>Book Vault</span>
          </button>
          <button
            type="button"
            onClick={() => navigate('writer-earnings')}
            className="px-3.5 py-2 rounded-lg border border-hairline bg-card text-xs font-medium text-ink hover:bg-subtle inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
          >
            <Coins className="w-3.5 h-3.5" />
            <span>Earnings &amp; Payouts</span>
          </button>
          <button
            type="button"
            onClick={() => navigate('writer-books')}
            className="px-3.5 py-2 rounded-lg border border-hairline bg-card text-xs font-medium text-ink hover:bg-subtle inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
          >
            <Library className="w-3.5 h-3.5" />
            <span>Books &amp; Chapters</span>
          </button>
          <button
            type="button"
            onClick={() => navigate('write', 'new')}
            className="px-4 py-2 rounded-lg bg-cta text-cta-fg text-xs font-semibold inline-flex items-center gap-1.5 hover:opacity-90 cursor-pointer whitespace-nowrap"
          >
            <PenLine className="w-3.5 h-3.5" />
            <span>New Publication</span>
          </button>
        </div>
      </header>

      {loading || authLoading ? (
        <div className="py-8 space-y-6">
          <div className="grid grid-cols-2 lg:grid-cols-5 gap-4">
            {[1, 2, 3, 4, 5].map((i) => (
              <div key={i} className="h-24 rounded-xl bg-elevated animate-pulse" />
            ))}
          </div>
          <div className="h-64 rounded-xl bg-elevated animate-pulse" />
        </div>
      ) : error || !data || !summary ? (
        <div className="py-12 text-center space-y-3">
          <p className="text-sm text-secondary">{error ?? 'Could not load overview.'}</p>
          <button
            type="button"
            onClick={loadOverview}
            className="px-4 py-2 rounded-lg bg-cta text-cta-fg text-xs font-semibold cursor-pointer"
          >
            Retry
          </button>
        </div>
      ) : (
        <div className="py-7 space-y-10">
          {/* Core Readership & Catalogue Metrics */}
          <section aria-label="Writer metrics">
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3.5">
              <button
                type="button"
                onClick={() => navigate('writer-publications')}
                className="p-4 rounded-xl bg-card border border-hairline hover:border-border-strong text-left transition-colors cursor-pointer"
              >
                <div className="text-xs text-muted">Total Publications</div>
                <div className="mt-1.5 font-mono text-2xl font-semibold text-ink tabular-nums">
                  {summary.totalPublications}
                </div>
                <div className="mt-1 text-[11px] text-secondary tabular-nums">
                  {summary.totalWords.toLocaleString()} words written
                </div>
              </button>

              <button
                type="button"
                onClick={() => navigate('writer-publications')}
                className="p-4 rounded-xl bg-card border border-hairline hover:border-border-strong text-left transition-colors cursor-pointer"
              >
                <div className="text-xs text-muted">Published Works</div>
                <div className="mt-1.5 font-mono text-2xl font-semibold text-ink tabular-nums">
                  {summary.publishedCount}
                </div>
                <div className="mt-1 text-[11px] text-secondary tabular-nums">
                  {summary.booksCount} {summary.booksCount === 1 ? 'book' : 'books'}
                  {summary.paidCount > 0 ? ` · ${summary.paidCount} paid` : ''}
                </div>
              </button>

              <button
                type="button"
                onClick={() => navigate('writer-drafts')}
                className="p-4 rounded-xl bg-card border border-hairline hover:border-border-strong text-left transition-colors cursor-pointer"
              >
                <div className="text-xs text-muted">Active Drafts</div>
                <div className="mt-1.5 font-mono text-2xl font-semibold text-ink tabular-nums">
                  {summary.draftCount}
                </div>
                <div className="mt-1 text-[11px] text-secondary">
                  {summary.draftCount > 0 ? 'Ready to continue' : 'Start a new piece'}
                </div>
              </button>

              <button
                type="button"
                onClick={() => navigate('profile')}
                className="p-4 rounded-xl bg-card border border-hairline hover:border-border-strong text-left transition-colors cursor-pointer"
              >
                <div className="text-xs text-muted">Followers</div>
                <div className="mt-1.5 font-mono text-2xl font-semibold text-ink tabular-nums">
                  {summary.followersCount.toLocaleString()}
                </div>
                <div className="mt-1 text-[11px] text-secondary">Unified reader audience</div>
              </button>

              <button
                type="button"
                onClick={() => navigate('writer-analytics')}
                className="p-4 rounded-xl bg-card border border-hairline hover:border-border-strong text-left transition-colors cursor-pointer col-span-2 sm:col-span-1"
              >
                <div className="text-xs text-muted">Views &amp; Readership</div>
                <div className="mt-1.5 font-mono text-2xl font-semibold text-ink tabular-nums">
                  {summary.totalViews.toLocaleString()}
                </div>
                <div className="mt-1 text-[11px] text-secondary tabular-nums">
                  {summary.totalLikes} likes · {summary.totalComments} replies
                </div>
              </button>
            </div>
          </section>

          {/* Main 2-Column Studio Grid */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
            {/* Left Column: Recent Publication Activity & Performance */}
            <div className="lg:col-span-7 space-y-8">
              {/* Recent Publication Activity */}
              <section aria-labelledby="recent-work-heading" className="space-y-4">
                <div className="flex items-center justify-between">
                  <h2 id="recent-work-heading" className="text-sm font-semibold text-ink">
                    Recent Publication Activity
                  </h2>
                  <button
                    type="button"
                    onClick={() => navigate('writer-publications')}
                    className="text-xs font-medium text-secondary hover:text-ink inline-flex items-center gap-1 cursor-pointer"
                  >
                    <span>Manage all</span>
                    <ArrowUpRight className="w-3.5 h-3.5" />
                  </button>
                </div>

                {data.recentPublications.length === 0 ? (
                  <div className="p-8 rounded-xl bg-card border border-hairline text-center space-y-3">
                    <BookOpen className="w-5 h-5 text-muted mx-auto" />
                    <div className="font-serif text-lg font-semibold text-ink">
                      Your desk is ready for its first manuscript
                    </div>
                    <p className="text-xs text-secondary max-w-sm mx-auto leading-relaxed">
                      Write an essay, start a serialized book, or collect poems. Drafts autosave to
                      your account until you are ready to publish.
                    </p>
                    <button
                      type="button"
                      onClick={() => navigate('write', 'new')}
                      className="px-4 py-2 rounded-lg bg-cta text-cta-fg text-xs font-semibold cursor-pointer"
                    >
                      Create your first publication
                    </button>
                  </div>
                ) : (
                  <div className="divide-y divide-hairline border-y border-hairline">
                    {data.recentPublications.map((pub) => (
                      <div
                        key={pub.id}
                        className="py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                      >
                        <div className="min-w-0">
                          <button
                            type="button"
                            onClick={() => navigate('write', pub.id)}
                            className="text-left font-serif text-base font-semibold text-ink hover:text-secondary truncate block max-w-full cursor-pointer"
                          >
                            {pub.title || 'Untitled Draft'}
                          </button>
                          <div className="mt-0.5 text-xs text-muted flex flex-wrap items-center gap-x-2 gap-y-0.5 tabular-nums">
                            <span className="capitalize font-medium text-secondary">
                              {pub.status}
                            </span>
                            <span aria-hidden="true">·</span>
                            <span className="capitalize">{pub.format}</span>
                            <span aria-hidden="true">·</span>
                            <span>{pub.wordCount.toLocaleString()} words</span>
                            <span aria-hidden="true">·</span>
                            <span>{pub.viewsCount.toLocaleString()} views</span>
                            <span aria-hidden="true">·</span>
                            <span>Updated {pub.updatedAt}</span>
                          </div>
                        </div>
                        <div className="flex items-center gap-2 shrink-0">
                          <button
                            type="button"
                            onClick={() => navigate('write', pub.id)}
                            className="px-3 py-1.5 rounded-md border border-hairline text-xs font-medium text-ink hover:bg-subtle cursor-pointer"
                          >
                            Edit
                          </button>
                          {(pub.status === 'published' || pub.status === 'unlisted') && (
                            <button
                              type="button"
                              onClick={() => openPublication(pub.slug)}
                              className="px-2.5 py-1.5 rounded-md text-xs font-medium text-secondary hover:text-ink cursor-pointer"
                            >
                              Read
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => navigate('writer-analytics', pub.id)}
                            aria-label={`Analytics for ${pub.title}`}
                            className="p-1.5 rounded-md text-muted hover:text-ink hover:bg-subtle cursor-pointer"
                          >
                            <BarChart3 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </section>

              {/* Performance Overview */}
              <section aria-labelledby="performance-heading" className="space-y-4">
                <div className="flex items-center justify-between">
                  <h2 id="performance-heading" className="text-sm font-semibold text-ink">
                    Performance Overview
                  </h2>
                  <button
                    type="button"
                    onClick={() => navigate('writer-analytics')}
                    className="text-xs font-medium text-secondary hover:text-ink inline-flex items-center gap-1 cursor-pointer"
                  >
                    <span>Full analytics</span>
                    <ArrowUpRight className="w-3.5 h-3.5" />
                  </button>
                </div>

                {data.topPublications.length === 0 ? (
                  <p className="text-xs text-secondary py-6 border-y border-hairline">
                    Publish your first work to start seeing readership and engagement trends here.
                  </p>
                ) : (
                  <div className="p-5 rounded-xl bg-card border border-hairline space-y-4">
                    {data.topPublications.map((pub) => {
                      const pct = Math.max(6, Math.round((pub.viewsCount / maxTopViews) * 100));
                      return (
                        <div key={pub.id} className="space-y-1.5">
                          <div className="flex items-baseline justify-between gap-3 text-xs">
                            <button
                              type="button"
                              onClick={() => navigate('writer-analytics', pub.id)}
                              className="font-medium text-ink hover:text-secondary truncate text-left cursor-pointer"
                            >
                              {pub.title}
                            </button>
                            <span className="font-mono text-muted tabular-nums shrink-0">
                              {pub.viewsCount.toLocaleString()} views · {pub.likesCount} likes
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
                )}
              </section>
            </div>

            {/* Right Column: Recent Comments & Reader Interactions + Studio Shortcuts */}
            <div className="lg:col-span-5 space-y-8">
              <section aria-labelledby="interactions-heading" className="space-y-4">
                <div className="flex items-center justify-between">
                  <h2 id="interactions-heading" className="text-sm font-semibold text-ink">
                    Recent Comments &amp; Interactions
                  </h2>
                  <button
                    type="button"
                    onClick={() => navigate('notifications')}
                    className="text-xs font-medium text-secondary hover:text-ink cursor-pointer"
                  >
                    All activity
                  </button>
                </div>

                {data.recentInteractions.length === 0 ? (
                  <div className="p-6 rounded-xl bg-card border border-hairline text-center space-y-2">
                    <MessageCircle className="w-5 h-5 text-muted mx-auto" />
                    <p className="text-xs text-secondary leading-relaxed">
                      Reader comments, appreciations, and new followers will appear here as your
                      work reaches readers.
                    </p>
                  </div>
                ) : (
                  <div className="p-4 rounded-xl bg-card border border-hairline divide-y divide-hairline">
                    {data.recentInteractions.map((item) => (
                      <div key={item.id} className="py-3 first:pt-0 last:pb-0 flex items-start gap-3">
                        <button
                          type="button"
                          onClick={() => item.actor && openWriter(item.actor.handle)}
                          className="shrink-0 cursor-pointer"
                        >
                          <Avatar user={item.actor} size="xs" />
                        </button>
                        <div className="min-w-0 flex-1 text-xs">
                          <div className="flex items-center gap-1.5 text-muted">
                            {item.kind === 'comment' && <MessageCircle className="w-3 h-3 shrink-0" />}
                            {item.kind === 'like' && <Heart className="w-3 h-3 shrink-0" />}
                            {item.kind === 'follow' && <UserPlus className="w-3 h-3 shrink-0" />}
                            {item.kind === 'purchase' && (
                              <Coins className="w-3 h-3 shrink-0 text-deep-teal dark:text-fresh-mint" />
                            )}
                            <span className="font-semibold text-ink truncate">
                              {item.actor?.displayName ?? 'Reader'}
                            </span>
                            <span aria-hidden="true">·</span>
                            <span className="shrink-0">{item.createdAt}</span>
                          </div>
                          <p className="mt-1 text-body line-clamp-2 leading-relaxed">{item.body}</p>
                          {item.publicationSlug && item.publicationTitle && (
                            <button
                              type="button"
                              onClick={() => openPublication(item.publicationSlug!)}
                              className="mt-1 text-[11px] font-medium text-secondary hover:text-ink underline underline-offset-2 truncate max-w-full block cursor-pointer"
                            >
                              On {item.publicationTitle}
                            </button>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </section>

              {/* Studio Shortcuts */}
              <section aria-labelledby="shortcuts-heading" className="space-y-3">
                <h2 id="shortcuts-heading" className="text-sm font-semibold text-ink">
                  Workspace Shortcuts
                </h2>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-1 gap-2.5">
                  {[
                    {
                      label: 'Manage Drafts',
                      detail: `${summary.draftCount} saved drafts`,
                      icon: FileEdit,
                      section: 'writer-drafts' as const,
                    },
                    {
                      label: 'My Publications',
                      detail: 'Filter by format, status & visibility',
                      icon: FileText,
                      section: 'writer-publications' as const,
                    },
                    {
                      label: 'Books & Chapters',
                      detail: 'Structure, reorder & publish chapters',
                      icon: Library,
                      section: 'writer-books' as const,
                    },
                    {
                      label: 'Readership Analytics',
                      detail: 'Views, likes, bookmarks & engagement',
                      icon: BarChart3,
                      section: 'writer-analytics' as const,
                    },
                    {
                      label: 'Earnings & Payouts',
                      detail: 'NGN, GHS, KES & RWF sales ledger and withdrawals',
                      icon: Coins,
                      section: 'writer-earnings' as const,
                    },
                    {
                      label: 'Book Vault Campaigns',
                      detail: 'Raise funding for editing, covers, printing & books',
                      icon: HandCoins,
                      section: 'writer-vault' as const,
                    },
                  ].map((item) => {
                    const Icon = item.icon;
                    return (
                      <button
                        key={item.section}
                        type="button"
                        onClick={() => navigate(item.section)}
                        className="p-3.5 rounded-xl bg-card border border-hairline hover:border-border-strong flex items-center justify-between gap-3 text-left transition-colors cursor-pointer"
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          <Icon className="w-4 h-4 text-secondary shrink-0" />
                          <div className="min-w-0">
                            <div className="text-xs font-semibold text-ink">{item.label}</div>
                            <div className="text-[11px] text-muted truncate">{item.detail}</div>
                          </div>
                        </div>
                        <ArrowUpRight className="w-3.5 h-3.5 text-muted shrink-0" />
                      </button>
                    );
                  })}
                </div>
              </section>
            </div>
          </div>
        </div>
      )}
    </AppShell>
  );
}
