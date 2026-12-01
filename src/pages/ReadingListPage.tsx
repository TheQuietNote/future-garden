import { useCallback, useEffect, useState } from 'react';
import { ArrowLeft, Bookmark, BookMarked, Check, Settings2, Share2 } from 'lucide-react';
import { AppShell } from '../components/AppShell';
import { Avatar } from '../components/Avatar';
import { PublicationCard } from '../components/PublicationCard';
import { usePlatform } from '../context/PlatformContext';
import { apiRequest } from '../lib/api';
import { shareEntity } from '../lib/share';
import { ReadingList } from '../types/domain';

interface ReadingListPageProps {
  listId?: string;
}

export function ReadingListPage({ listId }: ReadingListPageProps) {
  const { currentUser, followingIds, toggleFollow, openWriter, navigate, showToast } =
    usePlatform();

  const [list, setList] = useState<ReadingList | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [followBusy, setFollowBusy] = useState(false);

  const loadList = useCallback(async () => {
    if (!listId) {
      setError('Reading list not found.');
      setLoading(false);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const data = await apiRequest<{ readingList: ReadingList }>(
        `/api/reading-lists/${encodeURIComponent(listId)}`,
      );
      setList(data.readingList);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load reading list.');
      setList(null);
    } finally {
      setLoading(false);
    }
  }, [listId]);

  useEffect(() => {
    loadList();
  }, [loadList]);

  const handleToggleFollowList = async () => {
    if (!list) return;
    if (!currentUser) {
      showToast('Sign in to follow reading lists.');
      navigate('auth');
      return;
    }
    setFollowBusy(true);
    try {
      const res = await apiRequest<{ following: boolean; followersCount: number }>(
        `/api/reading-lists/${encodeURIComponent(list.id)}/follow`,
        { method: 'POST' },
      );
      setList((prev) =>
        prev ? { ...prev, isFollowing: res.following, followersCount: res.followersCount } : prev,
      );
      showToast(res.following ? 'Saved reading list to your Library' : 'Removed from followed lists');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not update list follow status.');
    } finally {
      setFollowBusy(false);
    }
  };

  const handleShare = async () => {
    if (!list) return;
    const res = await shareEntity({
      targetType: 'reading_list',
      targetId: list.id,
      slugOrId: list.id,
      title: list.title,
      text: list.description || `Reading list curated by ${list.owner?.displayName ?? 'a reader'}`,
    });
    if (res.channel === 'copy_link') {
      setCopied(true);
      showToast('Reading list link copied');
      window.setTimeout(() => setCopied(false), 2000);
    }
  };

  if (loading) {
    return (
      <AppShell>
        <div className="py-10 space-y-5">
          <div className="h-24 rounded-lg bg-elevated animate-pulse" />
          <div className="h-32 rounded-lg bg-elevated animate-pulse" />
        </div>
      </AppShell>
    );
  }

  if (error || !list) {
    return (
      <AppShell>
        <section className="py-16 text-center space-y-4">
          <BookMarked className="w-8 h-8 text-muted mx-auto" />
          <h1 className="font-serif text-2xl font-semibold text-ink">Reading list unavailable</h1>
          <p className="text-sm text-secondary">{error ?? 'This reading list could not be found.'}</p>
          <button
            type="button"
            onClick={() => navigate('discover')}
            className="px-4 py-2 rounded-md bg-cta text-cta-fg text-xs font-semibold cursor-pointer"
          >
            Back to Discover
          </button>
        </section>
      </AppShell>
    );
  }

  const owner = list.owner;
  const isOwner = Boolean(currentUser && currentUser.id === list.ownerId);
  const isFollowingOwner = Boolean(owner && followingIds.includes(owner.id));

  return (
    <AppShell>
      <div className="pb-4">
        <button
          type="button"
          onClick={() => (owner ? openWriter(owner.handle) : navigate('discover'))}
          className="inline-flex items-center gap-1.5 text-xs font-medium text-secondary hover:text-ink cursor-pointer"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>{owner ? `Back to ${owner.displayName}` : 'Back to Discover'}</span>
        </button>
      </div>

      <header className="pb-6 border-b border-hairline space-y-4">
        {list.coverImage && (
          <div className="overflow-hidden rounded-lg border border-hairline max-h-60">
            <img
              src={list.coverImage}
              alt={list.title}
              className="w-full h-56 object-cover"
            />
          </div>
        )}

        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="text-xs text-muted flex flex-wrap items-center gap-2">
            <span>{list.isPublic ? 'Public reading list' : 'Private reading list'}</span>
            <span aria-hidden="true">·</span>
            <span className="tabular-nums">{list.publications?.length ?? 0} works</span>
            {list.isPublic && (
              <>
                <span aria-hidden="true">·</span>
                <span className="tabular-nums">
                  {list.followersCount ?? 0}{' '}
                  {(list.followersCount ?? 0) === 1 ? 'follower' : 'followers'}
                </span>
              </>
            )}
            <span aria-hidden="true">·</span>
            <span>Updated {list.updatedAt}</span>
          </div>

          <div className="flex items-center gap-2">
            {isOwner ? (
              <button
                type="button"
                onClick={() => navigate('library')}
                className="px-3.5 py-2 rounded-md border border-hairline text-xs font-medium text-ink hover:bg-subtle inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Settings2 className="w-3.5 h-3.5" />
                <span>Manage in Library</span>
              </button>
            ) : (
              list.isPublic && (
                <button
                  type="button"
                  disabled={followBusy}
                  onClick={handleToggleFollowList}
                  className={`px-3.5 py-2 rounded-md text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer transition-colors ${
                    list.isFollowing
                      ? 'bg-highlight text-ink border border-hairline'
                      : 'bg-cta text-cta-fg hover:opacity-90'
                  }`}
                >
                  <Bookmark
                    className="w-3.5 h-3.5"
                    fill={list.isFollowing ? 'currentColor' : 'none'}
                  />
                  <span>{list.isFollowing ? 'Saved to Library' : 'Follow list'}</span>
                </button>
              )
            )}

            <button
              type="button"
              onClick={handleShare}
              className="px-3.5 py-2 rounded-md border border-hairline text-xs font-medium text-ink hover:bg-subtle inline-flex items-center gap-1.5 cursor-pointer"
            >
              {copied ? <Check className="w-3.5 h-3.5" /> : <Share2 className="w-3.5 h-3.5" />}
              <span>{copied ? 'Link copied' : 'Share'}</span>
            </button>
          </div>
        </div>

        <h1 className="font-serif text-3xl sm:text-[36px] font-semibold tracking-tight text-ink">
          {list.title}
        </h1>
        {list.description && (
          <p className="text-base text-secondary leading-relaxed max-w-2xl">{list.description}</p>
        )}

        {owner && (
          <div className="pt-2 flex items-center justify-between gap-4 flex-wrap">
            <button
              type="button"
              onClick={() => openWriter(owner.handle)}
              className="inline-flex items-center gap-3 text-left group cursor-pointer"
            >
              <Avatar user={owner} size="sm" />
              <div>
                <div className="text-sm font-semibold text-ink group-hover:text-secondary">
                  Curated by {owner.displayName}
                </div>
                <div className="text-xs text-muted">@{owner.handle}</div>
              </div>
            </button>

            {!isOwner && (
              <button
                type="button"
                onClick={() => toggleFollow(owner.id)}
                className={`px-4 py-2 rounded-md text-xs font-semibold cursor-pointer ${
                  isFollowingOwner
                    ? 'bg-highlight text-ink border border-hairline'
                    : 'border border-border-strong text-ink hover:bg-subtle'
                }`}
              >
                {isFollowingOwner ? 'Following curator' : 'Follow curator'}
              </button>
            )}
          </div>
        )}
      </header>

      <section className="py-4">
        {!list.publications || list.publications.length === 0 ? (
          <p className="py-12 text-center text-sm text-secondary">
            No published works have been added to this list yet.
          </p>
        ) : (
          list.publications.map((pub) => (
            <PublicationCard key={pub.id} publication={pub} variant="stream" />
          ))
        )}
      </section>
    </AppShell>
  );
}
