import { useMemo, useState } from 'react';
import { ArrowRight, RefreshCw } from 'lucide-react';
import { AppShell } from '../components/AppShell';
import { Avatar } from '../components/Avatar';
import { DiscoverySidebar } from '../components/DiscoverySidebar';
import { PublicationCard } from '../components/PublicationCard';
import { usePlatform } from '../context/PlatformContext';

type DiscoverFilter = 'for-you' | 'essays' | 'books' | 'poetry' | 'posts' | 'emerging';

const FILTER_TABS: { id: DiscoverFilter; label: string }[] = [
  { id: 'for-you', label: 'For You' },
  { id: 'essays', label: 'Essays & Articles' },
  { id: 'books', label: 'Books & Series' },
  { id: 'poetry', label: 'Poetry' },
  { id: 'posts', label: 'Blogs & Posts' },
  { id: 'emerging', label: 'New Voices' },
];

export function DiscoverPage() {
  const {
    publications,
    writers,
    publicReadingLists,
    currentUser,
    feedLoading,
    feedError,
    refreshDiscover,
    followingIds,
    toggleFollow,
    openPublication,
    openWriter,
    navigate,
  } = usePlatform();

  const [activeFilter, setActiveFilter] = useState<DiscoverFilter>('for-you');

  const publishedTopLevel = useMemo(
    () =>
      publications.filter(
        (p) => p.status === 'published' && p.format !== 'chapter',
      ),
    [publications],
  );

  const leadPublication = useMemo(
    () =>
      publishedTopLevel.find((p) => p.isLeadFeature) ?? publishedTopLevel[0],
    [publishedTopLevel],
  );

  const filteredPublications = useMemo(() => {
    if (activeFilter === 'for-you') {
      return publishedTopLevel.filter((p) => p.id !== leadPublication?.id);
    }
    if (activeFilter === 'essays') {
      return publishedTopLevel.filter(
        (p) => p.format === 'essay' || p.format === 'article',
      );
    }
    if (activeFilter === 'books') {
      return publishedTopLevel.filter(
        (p) => p.format === 'book' || p.format === 'series',
      );
    }
    if (activeFilter === 'poetry') {
      return publishedTopLevel.filter((p) => p.format === 'poetry');
    }
    if (activeFilter === 'posts') {
      return publishedTopLevel.filter(
        (p) => p.format === 'blog' || p.format === 'post',
      );
    }
    if (activeFilter === 'emerging') {
      const emergingIds = new Set(
        writers.filter((u) => u.isEmergingVoice).map((u) => u.id),
      );
      return publishedTopLevel.filter((p) => emergingIds.has(p.authorId));
    }
    return publishedTopLevel;
  }, [activeFilter, leadPublication?.id, publishedTopLevel, writers]);

  const secondaryFeatures = useMemo(
    () => (activeFilter === 'for-you' ? filteredPublications.slice(0, 3) : []),
    [activeFilter, filteredPublications],
  );

  const streamPublications = useMemo(
    () =>
      activeFilter === 'for-you'
        ? filteredPublications.slice(3)
        : filteredPublications,
    [activeFilter, filteredPublications],
  );

  const continueItem = useMemo(
    () =>
      publications.find(
        (p) =>
          typeof p.readingProgressPercent === 'number' &&
          p.readingProgressPercent > 0 &&
          p.readingProgressPercent < 100,
      ) ?? null,
    [publications],
  );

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
                ? `Ranked around your interests (${currentUser.readingInterests.slice(0, 3).join(', ')}) and followed writers.`
                : 'Essays, serialized books, poetry, and dispatches published across the community.'}
            </p>
          </div>

          {continueItem ? (
            <button
              type="button"
              onClick={() => openPublication(continueItem.slug)}
              className="inline-flex items-center gap-2 text-xs font-medium text-ink bg-elevated border border-hairline hover:border-border-strong px-3.5 py-2 rounded-lg transition-colors self-start sm:self-auto cursor-pointer"
            >
              <span className="text-muted">Continue:</span>
              <span className="truncate max-w-[180px] font-semibold">
                {continueItem.title}
              </span>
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
                Sign in to publish & save
              </button>
            )
          )}
        </div>

        <div
          role="tablist"
          aria-label="Filter discovery feed"
          className="mt-6 flex items-center gap-1.5 overflow-x-auto pb-2 border-b border-hairline"
        >
          {FILTER_TABS.map((tab) => {
            const active = activeFilter === tab.id;
            return (
              <button
                key={tab.id}
                role="tab"
                type="button"
                aria-selected={active}
                onClick={() => setActiveFilter(tab.id)}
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
      </div>

      {feedError && (
        <div className="mb-8 p-5 rounded-lg bg-elevated border border-hairline flex items-center justify-between gap-4">
          <p className="text-sm text-secondary">{feedError}</p>
          <button
            type="button"
            onClick={refreshDiscover}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-md border border-border-strong text-xs font-semibold text-ink hover:bg-subtle cursor-pointer shrink-0"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            <span>Retry</span>
          </button>
        </div>
      )}

      {feedLoading && publications.length === 0 ? (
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
          {activeFilter === 'for-you' && leadPublication && (
            <section aria-label="Featured publication" className="mb-10">
              <PublicationCard publication={leadPublication} variant="lead" />
            </section>
          )}

          {secondaryFeatures.length > 0 && (
            <section aria-labelledby="editor-picks-heading" className="mb-12">
              <div className="flex items-center justify-between mb-5">
                <h2
                  id="editor-picks-heading"
                  className="text-base font-semibold text-ink tracking-tight"
                >
                  Editors’ Picks & Ongoing Works
                </h2>
                <button
                  type="button"
                  onClick={() => navigate('explore')}
                  className="inline-flex items-center gap-1 text-xs font-medium text-secondary hover:text-ink transition-colors cursor-pointer"
                >
                  <span>Browse all genres</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
                {secondaryFeatures.map((pub) => (
                  <PublicationCard key={pub.id} publication={pub} variant="feature" />
                ))}
              </div>
            </section>
          )}

          {activeFilter === 'emerging' && (
            <section
              aria-labelledby="emerging-voices-grid"
              className="mb-10 pb-8 border-b border-hairline"
            >
              <h2 id="emerging-voices-grid" className="text-base font-semibold text-ink mb-4">
                New & Emerging Writers
              </h2>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-5">
                {writers
                  .filter((u) => u.isEmergingVoice)
                  .map((writer) => {
                    const isFollowing = followingIds.includes(writer.id);
                    return (
                      <div
                        key={writer.id}
                        className="p-5 rounded-lg bg-card border border-hairline flex flex-col justify-between gap-4"
                      >
                        <div>
                          <button
                            type="button"
                            onClick={() => openWriter(writer.handle)}
                            className="flex items-center gap-3 text-left group cursor-pointer"
                          >
                            <Avatar user={writer} size="md" />
                            <div className="min-w-0">
                              <div className="text-sm font-semibold text-ink group-hover:text-secondary truncate">
                                {writer.displayName}
                              </div>
                              <div className="text-xs text-muted truncate">{writer.location}</div>
                            </div>
                          </button>
                          <p className="mt-3 text-xs leading-relaxed text-body/85 line-clamp-3">
                            {writer.bio}
                          </p>
                        </div>
                        <div className="flex items-center justify-between pt-3 border-t border-hairline">
                          <span className="text-xs text-muted tabular-nums">
                            {writer.followersCount} followers
                          </span>
                          <button
                            type="button"
                            onClick={() => toggleFollow(writer.id)}
                            className={`px-3 py-1.5 rounded-md text-xs font-medium cursor-pointer transition-colors ${
                              isFollowing
                                ? 'bg-highlight text-ink border border-hairline'
                                : 'bg-cta text-cta-fg hover:opacity-90'
                            }`}
                          >
                            {isFollowing ? 'Following' : 'Follow'}
                          </button>
                        </div>
                      </div>
                    );
                  })}
              </div>
            </section>
          )}

          <section aria-labelledby="stream-heading" className="mb-12">
            <div className="flex items-center justify-between pb-3 border-b border-hairline">
              <h2 id="stream-heading" className="text-base font-semibold text-ink tracking-tight">
                {activeFilter === 'for-you'
                  ? 'Recent & Notable Reading'
                  : FILTER_TABS.find((t) => t.id === activeFilter)?.label}
              </h2>
              <span className="text-xs text-muted tabular-nums">
                {streamPublications.length}{' '}
                {streamPublications.length === 1 ? 'publication' : 'publications'}
              </span>
            </div>

            {streamPublications.length === 0 ? (
              <div className="py-12 text-center">
                <p className="text-sm text-secondary">
                  No published works match this filter yet.
                </p>
                <button
                  type="button"
                  onClick={() => navigate('write', 'new')}
                  className="mt-4 px-4 py-2 rounded-md bg-cta text-cta-fg text-xs font-semibold cursor-pointer"
                >
                  Publish the first piece
                </button>
              </div>
            ) : (
              <div>
                {streamPublications.map((pub) => (
                  <PublicationCard key={pub.id} publication={pub} variant="stream" />
                ))}
              </div>
            )}
          </section>

          {activeFilter === 'for-you' && publicReadingLists.length > 0 && (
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
                      <div className="text-xs font-medium text-secondary">
                        Public List by {list.owner?.displayName ?? 'Community'} ·{' '}
                        {list.publicationIds.length} works
                      </div>
                      <h3 className="mt-2 font-serif text-xl font-semibold text-ink">
                        {list.title}
                      </h3>
                      <p className="mt-2 text-sm text-body/90 leading-relaxed">
                        {list.description}
                      </p>
                    </div>

                    <div className="pt-3 border-t border-hairline space-y-2">
                      {(list.publications ?? []).slice(0, 4).map((pub) => (
                        <button
                          key={pub.id}
                          type="button"
                          onClick={() => openPublication(pub.slug)}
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
