import { useCallback, useEffect, useMemo, useState } from 'react';
import { ArrowLeft, ArrowRight, Bookmark, Check, Layers, Share2 } from 'lucide-react';
import { AppShell } from '../components/AppShell';
import { CoverVisual } from '../components/CoverVisual';
import { DiscoverySidebar } from '../components/DiscoverySidebar';
import { PublicationCard } from '../components/PublicationCard';
import { usePlatform } from '../context/PlatformContext';
import { apiRequest } from '../lib/api';
import { shareEntity } from '../lib/share';
import { CuratedCollectionDetail, CuratedCollectionItem, Publication } from '../types/domain';

interface CollectionsPageProps {
  slug?: string;
}

export function CollectionsPage({ slug }: CollectionsPageProps) {
  const { currentUser, openPublication, navigate, showToast } = usePlatform();

  const [collections, setCollections] = useState<CuratedCollectionItem[]>([]);
  const [detail, setDetail] = useState<CuratedCollectionDetail | null>(null);
  const [selectedGenre, setSelectedGenre] = useState<string>('All');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [followBusyId, setFollowBusyId] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      if (slug) {
        const res = await apiRequest<{ collection: CuratedCollectionDetail }>(
          `/api/collections/${encodeURIComponent(slug)}`,
        );
        setDetail(res.collection);
      } else {
        const res = await apiRequest<{ collections: CuratedCollectionItem[] }>('/api/collections');
        setCollections(res.collections);
        setDetail(null);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load curated collections.');
      setDetail(null);
    } finally {
      setLoading(false);
    }
  }, [slug]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const handleToggleFollow = async (collectionId: string) => {
    if (!currentUser) {
      showToast('Sign in to follow curated collections.');
      navigate('auth');
      return;
    }
    setFollowBusyId(collectionId);
    try {
      const res = await apiRequest<{ following: boolean; followersCount: number }>(
        `/api/collections/${encodeURIComponent(collectionId)}/follow`,
        { method: 'POST', requireToken: true },
      );
      if (detail && detail.id === collectionId) {
        setDetail((prev) =>
          prev
            ? { ...prev, isFollowing: res.following, followersCount: res.followersCount }
            : prev,
        );
      }
      setCollections((prev) =>
        prev.map((c) =>
          c.id === collectionId
            ? { ...c, isFollowing: res.following, followersCount: res.followersCount }
            : c,
        ),
      );
      showToast(res.following ? 'Collection saved to your Library' : 'Unfollowed collection');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not update collection follow.');
    } finally {
      setFollowBusyId(null);
    }
  };

  const handleShareDetail = async () => {
    if (!detail) return;
    const res = await shareEntity({
      targetType: 'collection',
      targetId: detail.id,
      slugOrId: detail.slug,
      title: detail.title,
      text: detail.description,
    });
    if (res.channel === 'copy_link') {
      setCopied(true);
      showToast('Collection link copied');
      window.setTimeout(() => setCopied(false), 2000);
    }
  };

  const handleOpenTracked = (pub: Publication) => {
    void apiRequest('/api/discovery/events', {
      method: 'POST',
      body: {
        eventType: 'open',
        publicationId: pub.id,
        collectionId: detail?.id,
        sourceSurface: detail ? `collection:${detail.slug}` : 'collections:directory',
      },
    }).catch(() => {});
    openPublication(pub.slug);
  };

  const allGenres = useMemo(() => {
    const set = new Set<string>();
    for (const c of collections) {
      for (const g of c.genres) set.add(g);
    }
    return ['All', ...Array.from(set).sort()];
  }, [collections]);

  const filteredCollections = useMemo(() => {
    if (selectedGenre === 'All') return collections;
    return collections.filter((c) => c.genres.includes(selectedGenre));
  }, [collections, selectedGenre]);

  // DETAIL VIEW
  if (slug) {
    if (loading) {
      return (
        <AppShell>
          <div className="py-10 space-y-5" aria-busy="true">
            <div className="h-56 rounded-xl bg-elevated animate-pulse" />
            <div className="h-32 rounded-lg bg-elevated animate-pulse" />
          </div>
        </AppShell>
      );
    }

    if (error || !detail) {
      return (
        <AppShell>
          <section className="py-16 text-center space-y-4">
            <Layers className="w-8 h-8 text-muted mx-auto" />
            <h1 className="font-serif text-2xl font-semibold text-ink">Collection unavailable</h1>
            <p className="text-sm text-secondary">
              {error ?? 'This curated collection could not be found.'}
            </p>
            <button
              type="button"
              onClick={() => navigate('collections')}
              className="px-4 py-2 rounded-md bg-cta text-cta-fg text-xs font-semibold cursor-pointer"
            >
              Browse all collections
            </button>
          </section>
        </AppShell>
      );
    }

    return (
      <AppShell rightSidebar={<DiscoverySidebar />}>
        <div className="pb-4">
          <button
            type="button"
            onClick={() => navigate('collections')}
            className="inline-flex items-center gap-1.5 text-xs font-medium text-secondary hover:text-ink cursor-pointer"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>All curated collections</span>
          </button>
        </div>

        <header className="rounded-xl overflow-hidden bg-card border border-hairline mb-8">
          <CoverVisual
            src={detail.coverImage}
            title={detail.title}
            format="series"
            theme={detail.coverTheme}
            aspect="wide"
            className="w-full max-h-[260px] border-b border-hairline"
          />
          <div className="p-6 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted">
                <span className="font-medium text-violet-ink">
                  {detail.themeTag || 'Editorial Collection'}
                </span>
                <span aria-hidden="true">·</span>
                <span className="tabular-nums">
                  {detail.items.length}{' '}
                  {detail.items.length === 1 ? 'publication' : 'publications'}
                </span>
                <span aria-hidden="true">·</span>
                <span className="tabular-nums">
                  {detail.followersCount}{' '}
                  {detail.followersCount === 1 ? 'follower' : 'followers'}
                </span>
                {detail.genres.length > 0 && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span>{detail.genres.join(', ')}</span>
                  </>
                )}
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={followBusyId === detail.id}
                  onClick={() => handleToggleFollow(detail.id)}
                  className={`px-3.5 py-2 rounded-md text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer transition-colors ${
                    detail.isFollowing
                      ? 'bg-highlight text-ink border border-hairline'
                      : 'bg-cta text-cta-fg hover:opacity-90'
                  }`}
                >
                  <Bookmark
                    className="w-3.5 h-3.5"
                    fill={detail.isFollowing ? 'currentColor' : 'none'}
                  />
                  <span>{detail.isFollowing ? 'Following' : 'Follow collection'}</span>
                </button>
                <button
                  type="button"
                  onClick={handleShareDetail}
                  className="px-3.5 py-2 rounded-md border border-hairline text-xs font-medium text-ink hover:bg-subtle inline-flex items-center gap-1.5 cursor-pointer"
                >
                  {copied ? <Check className="w-3.5 h-3.5" /> : <Share2 className="w-3.5 h-3.5" />}
                  <span>{copied ? 'Link copied' : 'Share'}</span>
                </button>
              </div>
            </div>

            <h1 className="font-serif text-3xl sm:text-[36px] font-semibold tracking-tight text-ink leading-tight">
              {detail.title}
            </h1>
            {detail.description && (
              <p className="text-base text-secondary leading-relaxed max-w-2xl">
                {detail.description}
              </p>
            )}
          </div>
        </header>

        <section aria-labelledby="collection-items-heading">
          <div className="flex items-center justify-between pb-3 border-b border-hairline">
            <h2 id="collection-items-heading" className="text-base font-semibold text-ink">
              Curated Reading Order
            </h2>
            <span className="text-xs text-muted tabular-nums">
              {detail.items.length} selected works
            </span>
          </div>

          {detail.items.length === 0 ? (
            <p className="py-12 text-center text-sm text-secondary">
              No published works have been added to this collection yet.
            </p>
          ) : (
            <div>
              {detail.items.map((item, idx) => (
                <div key={item.publication.id} className="pt-4">
                  <div className="flex items-baseline gap-2.5 text-xs">
                    <span className="font-mono text-muted tabular-nums">
                      {String(idx + 1).padStart(2, '0')}
                    </span>
                    {item.curatorNote && (
                      <p className="text-secondary italic">
                        Curator&apos;s note: {item.curatorNote}
                      </p>
                    )}
                  </div>
                  <PublicationCard
                    publication={item.publication}
                    variant="stream"
                    onOpenPublication={handleOpenTracked}
                  />
                </div>
              ))}
            </div>
          )}
        </section>
      </AppShell>
    );
  }

  // DIRECTORY VIEW
  return (
    <AppShell rightSidebar={<DiscoverySidebar />}>
      <header className="pb-6 border-b border-hairline">
        <div className="inline-flex items-center gap-1.5 text-xs font-mono text-violet-ink">
          <Layers className="w-3.5 h-3.5" />
          <span>Editorial Curations</span>
        </div>
        <h1 className="mt-1 font-serif text-3xl sm:text-[34px] font-semibold tracking-tight text-ink">
          Curated Collections
        </h1>
        <p className="mt-1.5 text-sm text-secondary max-w-2xl">
          Thematic collections bringing together essays, books, poetry, and serialized stories from
          established and emerging writers across the platform.
        </p>

        {allGenres.length > 1 && (
          <div className="mt-5 flex items-center gap-1.5 overflow-x-auto pb-1">
            {allGenres.map((genre) => (
              <button
                key={genre}
                type="button"
                onClick={() => setSelectedGenre(genre)}
                className={`px-3 py-1.5 rounded-md text-xs font-medium whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                  selectedGenre === genre
                    ? 'bg-highlight text-ink font-semibold border border-border-strong'
                    : 'text-secondary hover:text-ink hover:bg-subtle/60'
                }`}
              >
                {genre}
              </button>
            ))}
          </div>
        )}
      </header>

      {error ? (
        <div className="py-10 text-sm text-secondary">{error}</div>
      ) : loading ? (
        <div className="py-8 grid grid-cols-1 md:grid-cols-2 gap-6" aria-busy="true">
          <div className="h-72 rounded-lg bg-elevated animate-pulse" />
          <div className="h-72 rounded-lg bg-elevated animate-pulse" />
        </div>
      ) : filteredCollections.length === 0 ? (
        <div className="py-16 text-center space-y-3">
          <Layers className="w-7 h-7 text-muted mx-auto" />
          <p className="text-sm text-secondary">No curated collections published yet.</p>
          <button
            type="button"
            onClick={() => navigate('discover')}
            className="px-4 py-2 rounded-md bg-cta text-cta-fg text-xs font-semibold cursor-pointer"
          >
            Back to Discover
          </button>
        </div>
      ) : (
        <section className="py-6 grid grid-cols-1 md:grid-cols-2 gap-6">
          {filteredCollections.map((col) => (
            <article
              key={col.id}
              className="rounded-xl bg-card border border-hairline overflow-hidden flex flex-col justify-between"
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
                      {col.publicationsCount === 1 ? 'work' : 'works'}
                    </div>
                    <h2 className="mt-1.5 font-serif text-xl font-semibold text-ink group-hover:text-secondary">
                      {col.title}
                    </h2>
                    <p className="mt-1.5 text-sm text-secondary line-clamp-2">{col.description}</p>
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

              <div className="px-5 py-3 bg-elevated/60 border-t border-hairline flex items-center justify-between gap-3">
                <button
                  type="button"
                  disabled={followBusyId === col.id}
                  onClick={() => handleToggleFollow(col.id)}
                  className={`px-3 py-1.5 rounded-md text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer ${
                    col.isFollowing
                      ? 'bg-highlight text-ink border border-hairline'
                      : 'border border-border-strong text-ink hover:bg-subtle'
                  }`}
                >
                  <Bookmark
                    className="w-3 h-3"
                    fill={col.isFollowing ? 'currentColor' : 'none'}
                  />
                  <span>
                    {col.isFollowing ? 'Following' : 'Follow'} ({col.followersCount})
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => navigate('collection', col.slug)}
                  className="inline-flex items-center gap-1 text-xs font-semibold text-ink hover:text-secondary cursor-pointer"
                >
                  <span>Open collection</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              </div>
            </article>
          ))}
        </section>
      )}
    </AppShell>
  );
}
