import { ArrowUpRight, Search } from 'lucide-react';
import { useState } from 'react';
import { usePlatform } from '../context/PlatformContext';
import { Avatar } from './Avatar';

export function DiscoverySidebar() {
  const {
    publications,
    writers,
    publicReadingLists,
    currentUser,
    followingIds,
    toggleFollow,
    openPublication,
    openWriter,
    navigate,
  } = usePlatform();

  const [quickQuery, setQuickQuery] = useState('');

  const trending = publications
    .filter((p) => p.status === 'published' && p.format !== 'chapter')
    .sort((a, b) => b.likesCount + b.viewsCount / 100 - (a.likesCount + a.viewsCount / 100))
    .slice(0, 4);

  const suggestedWriters = writers
    .filter((u) => u.id !== currentUser?.id)
    .slice(0, 4);

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    navigate('explore', quickQuery.trim() || undefined);
  };

  return (
    <div className="space-y-8">
      <form onSubmit={handleSearchSubmit}>
        <label htmlFor="sidebar-search" className="sr-only">
          Search publications and writers
        </label>
        <div className="relative">
          <Search className="w-4 h-4 text-muted absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            id="sidebar-search"
            type="search"
            value={quickQuery}
            onChange={(e) => setQuickQuery(e.target.value)}
            placeholder="Search titles, writers, genres..."
            className="w-full pl-9 pr-3 py-2.5 rounded-lg bg-elevated border border-hairline text-sm text-ink placeholder:text-muted focus:border-ink transition-colors"
          />
        </div>
      </form>

      {trending.length > 0 && (
        <section aria-labelledby="trending-heading">
          <div className="flex items-center justify-between mb-4">
            <h2 id="trending-heading" className="text-sm font-semibold text-ink tracking-tight">
              Trending on Future Garden
            </h2>
          </div>
          <ol className="space-y-4">
            {trending.map((pub, idx) => (
              <li key={pub.id} className="flex items-start gap-3">
                <span className="font-mono text-xs text-muted tabular-nums pt-0.5 w-5 shrink-0">
                  0{idx + 1}
                </span>
                <div className="min-w-0 flex-1">
                  <button
                    type="button"
                    onClick={() => openPublication(pub.slug)}
                    className="text-left font-serif text-[15px] font-semibold text-ink hover:text-secondary leading-snug line-clamp-2 cursor-pointer"
                  >
                    {pub.title}
                  </button>
                  <div className="mt-1 flex items-center gap-1.5 text-xs text-muted">
                    {pub.author && (
                      <button
                        type="button"
                        onClick={() => openWriter(pub.author!.handle)}
                        className="hover:text-ink transition-colors truncate cursor-pointer"
                      >
                        {pub.author.displayName}
                      </button>
                    )}
                    <span aria-hidden="true">·</span>
                    <span className="tabular-nums">{pub.readTimeMinutes} min</span>
                  </div>
                </div>
              </li>
            ))}
          </ol>
        </section>
      )}

      {suggestedWriters.length > 0 && (
        <section aria-labelledby="voices-heading" className="pt-6 border-t border-hairline">
          <div className="flex items-center justify-between mb-4">
            <h2 id="voices-heading" className="text-sm font-semibold text-ink tracking-tight">
              Writers to Follow
            </h2>
          </div>
          <ul className="space-y-4">
            {suggestedWriters.map((writer) => {
              const isFollowing = followingIds.includes(writer.id);
              return (
                <li key={writer.id} className="flex items-start justify-between gap-3">
                  <button
                    type="button"
                    onClick={() => openWriter(writer.handle)}
                    className="flex items-start gap-2.5 text-left min-w-0 flex-1 group cursor-pointer"
                  >
                    <Avatar user={writer} size="sm" className="mt-0.5" />
                    <div className="min-w-0">
                      <div className="text-sm font-medium text-ink group-hover:text-secondary truncate">
                        {writer.displayName}
                      </div>
                      <div className="text-xs text-muted line-clamp-1">
                        {writer.genres[0] ?? `@${writer.handle}`}
                      </div>
                    </div>
                  </button>
                  <button
                    type="button"
                    onClick={() => toggleFollow(writer.id)}
                    className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                      isFollowing
                        ? 'bg-highlight text-ink border border-hairline'
                        : 'border border-border-strong text-ink hover:bg-subtle'
                    }`}
                  >
                    {isFollowing ? 'Following' : 'Follow'}
                  </button>
                </li>
              );
            })}
          </ul>
        </section>
      )}

      {publicReadingLists.length > 0 && (
        <section aria-labelledby="lists-heading" className="pt-6 border-t border-hairline">
          <div className="flex items-center justify-between mb-4">
            <h2 id="lists-heading" className="text-sm font-semibold text-ink tracking-tight">
              Public Reading Lists
            </h2>
            <button
              type="button"
              onClick={() => navigate('library')}
              className="text-xs font-medium text-secondary hover:text-ink cursor-pointer"
            >
              Your library
            </button>
          </div>
          <ul className="space-y-3.5">
            {publicReadingLists.slice(0, 3).map((list) => {
              return (
                <li key={list.id} className="group">
                  <button
                    type="button"
                    onClick={() => navigate('list', list.id)}
                    className="w-full text-left cursor-pointer"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-sm font-medium text-ink group-hover:text-secondary truncate">
                        {list.title}
                      </span>
                      <ArrowUpRight className="w-3.5 h-3.5 text-muted shrink-0" />
                    </div>
                    <div className="mt-0.5 text-xs text-muted flex items-center gap-1.5">
                      <span>{list.owner?.displayName ?? 'Community'}</span>
                      <span aria-hidden="true">·</span>
                      <span className="tabular-nums">{list.publicationIds.length} works</span>
                    </div>
                  </button>
                </li>
              );
            })}
          </ul>
        </section>
      )}
    </div>
  );
}
