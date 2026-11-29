import { useEffect, useState } from 'react';
import { AppShell } from '../components/AppShell';
import { Avatar } from '../components/Avatar';
import { DiscoverySidebar } from '../components/DiscoverySidebar';
import { PublicationCard } from '../components/PublicationCard';
import { usePlatform } from '../context/PlatformContext';
import { apiRequest } from '../lib/api';
import { Publication } from '../types/domain';

export function FollowingPage() {
  const {
    currentUser,
    writers,
    followingIds,
    toggleFollow,
    openWriter,
    navigate,
  } = usePlatform();

  const [items, setItems] = useState<Publication[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const followedWriters = writers.filter((u) => followingIds.includes(u.id));
  const suggestedWriters = writers.filter(
    (u) => u.id !== currentUser?.id && !followingIds.includes(u.id),
  );

  useEffect(() => {
    if (!currentUser) {
      setItems([]);
      return;
    }
    let cancelled = false;
    setLoading(true);
    setError(null);
    apiRequest<{ publications: Publication[] }>('/api/publications?feed=following', {
      requireToken: true,
    })
      .then((res) => {
        if (!cancelled) setItems(res.publications);
      })
      .catch((err) => {
        if (!cancelled) setError(err instanceof Error ? err.message : 'Unable to load feed.');
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [currentUser, followingIds]);

  return (
    <AppShell rightSidebar={<DiscoverySidebar />}>
      <header className="pb-6 border-b border-hairline">
        <h1 className="font-serif text-3xl sm:text-[34px] font-semibold tracking-tight text-ink">
          Following
        </h1>
        <p className="mt-1.5 text-sm text-secondary">
          {currentUser
            ? `New essays, chapters, and poems from the ${followedWriters.length} ${
                followedWriters.length === 1 ? 'writer' : 'writers'
              } you follow.`
            : 'Sign in and follow writers to build a chronological feed of their latest work.'}
        </p>

        {followedWriters.length > 0 && (
          <div className="mt-5 flex items-center gap-4 overflow-x-auto pb-1">
            {followedWriters.map((writer) => (
              <button
                key={writer.id}
                type="button"
                onClick={() => openWriter(writer.handle)}
                className="flex items-center gap-2.5 pr-3 py-1.5 rounded-lg hover:bg-subtle/70 transition-colors shrink-0 cursor-pointer"
              >
                <Avatar user={writer} size="sm" />
                <div className="text-left">
                  <div className="text-xs font-semibold text-ink whitespace-nowrap">
                    {writer.displayName}
                  </div>
                  <div className="text-[11px] text-muted whitespace-nowrap">
                    @{writer.handle}
                  </div>
                </div>
              </button>
            ))}
          </div>
        )}
      </header>

      {!currentUser ? (
        <div className="py-14 space-y-4">
          <h2 className="font-serif text-xl font-semibold text-ink">
            Sign in to follow writers
          </h2>
          <p className="text-sm text-secondary max-w-md">
            Your followed authors and personal feed stay synced across devices once you sign in.
          </p>
          <button
            type="button"
            onClick={() => navigate('auth')}
            className="px-5 py-2.5 rounded-lg bg-cta text-cta-fg text-xs font-semibold cursor-pointer"
          >
            Sign in or create account
          </button>
        </div>
      ) : error ? (
        <div className="py-10 text-sm text-secondary">{error}</div>
      ) : loading ? (
        <div className="py-8 space-y-5" aria-busy="true">
          <div className="h-32 rounded-lg bg-elevated animate-pulse" />
          <div className="h-32 rounded-lg bg-elevated animate-pulse" />
        </div>
      ) : items.length === 0 ? (
        <div className="py-12 space-y-6">
          <div>
            <h2 className="font-serif text-xl font-semibold text-ink">
              Your following feed is quiet right now
            </h2>
            <p className="mt-2 text-sm text-secondary max-w-md">
              Follow writers below or from Discover to see their essays, books, and newly published
              chapters here.
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            {suggestedWriters.slice(0, 6).map((writer) => (
              <div
                key={writer.id}
                className="p-4 rounded-lg bg-card border border-hairline flex items-center justify-between gap-3"
              >
                <button
                  type="button"
                  onClick={() => openWriter(writer.handle)}
                  className="flex items-center gap-3 text-left min-w-0 cursor-pointer"
                >
                  <Avatar user={writer} size="md" />
                  <div className="min-w-0">
                    <div className="text-sm font-semibold text-ink truncate">
                      {writer.displayName}
                    </div>
                    <div className="text-xs text-muted truncate">
                      {writer.genres.join(' · ') || `@${writer.handle}`}
                    </div>
                  </div>
                </button>
                <button
                  type="button"
                  onClick={() => toggleFollow(writer.id)}
                  className="px-3.5 py-2 rounded-md bg-cta text-cta-fg text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer"
                >
                  Follow
                </button>
              </div>
            ))}
          </div>
        </div>
      ) : (
        <div>
          {items.map((pub) => (
            <PublicationCard key={pub.id} publication={pub} variant="stream" />
          ))}
        </div>
      )}
    </AppShell>
  );
}
