import { useEffect, useRef, useState } from 'react';
import { Search, X } from 'lucide-react';
import { AppShell } from '../components/AppShell';
import { Avatar } from '../components/Avatar';
import { DiscoverySidebar } from '../components/DiscoverySidebar';
import { PublicationCard } from '../components/PublicationCard';
import { usePlatform } from '../context/PlatformContext';
import { apiRequest } from '../lib/api';
import { GENRE_LIST, Publication, PublicationFormat, UserProfile } from '../types/domain';

interface ExplorePageProps {
  initialQuery?: string;
  focusSearch?: boolean;
}

export function ExplorePage({ initialQuery = '', focusSearch = false }: ExplorePageProps) {
  const {
    currentUser,
    publicReadingLists,
    openPublication,
    openWriter,
    followingIds,
    toggleFollow,
  } = usePlatform();

  const [query, setQuery] = useState(initialQuery);
  const [selectedGenre, setSelectedGenre] = useState<string>('All');
  const [selectedFormat, setSelectedFormat] = useState<PublicationFormat | 'all'>('all');
  const [results, setResults] = useState<Publication[]>([]);
  const [matchingWriters, setMatchingWriters] = useState<UserProfile[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const searchInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    setQuery(initialQuery);
  }, [initialQuery]);

  useEffect(() => {
    if (focusSearch) {
      searchInputRef.current?.focus();
    }
  }, [focusSearch]);

  useEffect(() => {
    let cancelled = false;
    const timer = window.setTimeout(() => {
      setLoading(true);
      setError(null);
      const params = new URLSearchParams({ feed: 'explore' });
      if (query.trim()) params.set('q', query.trim());
      if (selectedFormat !== 'all') params.set('format', selectedFormat);
      if (selectedGenre !== 'All') params.set('genre', selectedGenre);

      apiRequest<{ publications: Publication[]; writers: UserProfile[] }>(
        `/api/publications?${params.toString()}`,
      )
        .then((res) => {
          if (cancelled) return;
          const filteredPubs =
            selectedFormat === 'chapter' || query.trim()
              ? res.publications
              : res.publications.filter((p) => p.format !== 'chapter');
          setResults(filteredPubs);
          setMatchingWriters(res.writers);
        })
        .catch((err) => {
          if (!cancelled) {
            setError(err instanceof Error ? err.message : 'Search failed.');
          }
        })
        .finally(() => {
          if (!cancelled) setLoading(false);
        });
    }, 180);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [query, selectedFormat, selectedGenre]);

  return (
    <AppShell rightSidebar={<DiscoverySidebar />}>
      <header className="pb-6 border-b border-hairline">
        <h1 className="font-serif text-3xl sm:text-[34px] font-semibold tracking-tight text-ink">
          {focusSearch ? 'Search' : 'Explore'}
        </h1>
        <p className="mt-1.5 text-sm text-secondary">
          {focusSearch
            ? 'Find writers, books, essays, serialized chapters, poetry, and topics across the platform.'
            : 'Search across essays, articles, blogs, books, serialized stories, chapters, and poetry.'}
        </p>

        <div className="mt-5 relative">
          <Search className="w-4 h-4 text-muted absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            ref={searchInputRef}
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search by title, writer, genre, topic, or keyword..."
            aria-label="Search publications and writers"
            className="w-full pl-10 pr-10 py-3 rounded-lg bg-card border border-hairline text-sm text-ink placeholder:text-muted focus:border-ink transition-colors"
          />
          {query && (
            <button
              type="button"
              onClick={() => setQuery('')}
              aria-label="Clear search"
              className="absolute right-3 top-1/2 -translate-y-1/2 p-1 text-muted hover:text-ink cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>

        <div className="mt-4 flex flex-wrap items-center gap-2">
          {(
            [
              { id: 'all', label: 'All formats' },
              { id: 'essay', label: 'Essays' },
              { id: 'article', label: 'Articles' },
              { id: 'blog', label: 'Blogs' },
              { id: 'book', label: 'Books' },
              { id: 'series', label: 'Series' },
              { id: 'chapter', label: 'Chapters' },
              { id: 'poetry', label: 'Poetry' },
              { id: 'post', label: 'Posts' },
            ] as const
          ).map((fmt) => (
            <button
              key={fmt.id}
              type="button"
              onClick={() => setSelectedFormat(fmt.id)}
              className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                selectedFormat === fmt.id
                  ? 'bg-cta text-cta-fg'
                  : 'bg-elevated text-secondary hover:text-ink border border-hairline'
              }`}
            >
              {fmt.label}
            </button>
          ))}
        </div>

        <div className="mt-3 flex items-center gap-2 overflow-x-auto pb-1">
          {['All', ...GENRE_LIST].map((genre) => (
            <button
              key={genre}
              type="button"
              onClick={() => setSelectedGenre(genre)}
              className={`px-3 py-1.5 rounded-md text-xs transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                selectedGenre === genre
                  ? 'bg-highlight text-ink font-semibold border border-border-strong'
                  : 'text-secondary hover:text-ink hover:bg-subtle/60'
              }`}
            >
              {genre}
            </button>
          ))}
        </div>
      </header>

      {matchingWriters.length > 0 && (
        <section aria-labelledby="writers-results" className="py-6 border-b border-hairline">
          <h2 id="writers-results" className="text-sm font-semibold text-ink mb-4">
            Writers matching “{query}”
          </h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            {matchingWriters.map((writer) => {
              const isFollowing = followingIds.includes(writer.id);
              return (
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
                        @{writer.handle}
                        {writer.location ? ` · ${writer.location}` : ''}
                      </div>
                    </div>
                  </button>
                  {writer.id !== currentUser?.id && (
                    <button
                      type="button"
                      onClick={() => toggleFollow(writer.id)}
                      className={`px-3 py-1.5 rounded-md text-xs font-medium whitespace-nowrap shrink-0 cursor-pointer ${
                        isFollowing
                          ? 'bg-highlight text-ink border border-hairline'
                          : 'border border-border-strong text-ink hover:bg-subtle'
                      }`}
                    >
                      {isFollowing ? 'Following' : 'Follow'}
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        </section>
      )}

      <section aria-labelledby="pub-results" className="py-6">
        <div className="flex items-center justify-between pb-3 border-b border-hairline">
          <h2 id="pub-results" className="text-base font-semibold text-ink">
            {query
              ? `Publications for “${query}”`
              : selectedGenre !== 'All'
                ? selectedGenre
                : 'Published Catalogue'}
          </h2>
          <span className="text-xs text-muted tabular-nums">
            {loading ? 'Searching...' : `${results.length} ${results.length === 1 ? 'result' : 'results'}`}
          </span>
        </div>

        {error ? (
          <div className="py-10 text-sm text-secondary">{error}</div>
        ) : loading ? (
          <div className="py-8 space-y-5" aria-busy="true">
            <div className="h-28 rounded-lg bg-elevated animate-pulse" />
            <div className="h-28 rounded-lg bg-elevated animate-pulse" />
          </div>
        ) : results.length === 0 ? (
          <div className="py-12 text-center space-y-3">
            <p className="text-sm text-secondary">
              No publications matched your current search and filters.
            </p>
            <button
              type="button"
              onClick={() => {
                setQuery('');
                setSelectedGenre('All');
                setSelectedFormat('all');
              }}
              className="px-4 py-2 rounded-md border border-border-strong text-xs font-medium text-ink hover:bg-subtle cursor-pointer"
            >
              Reset filters
            </button>
          </div>
        ) : (
          <div>
            {results.map((pub) => (
              <PublicationCard key={pub.id} publication={pub} variant="stream" />
            ))}
          </div>
        )}
      </section>

      {!query && selectedGenre === 'All' && publicReadingLists.length > 0 && (
        <section aria-labelledby="explore-curated" className="pt-6 border-t border-hairline space-y-6">
          <h2 id="explore-curated" className="text-base font-semibold text-ink">
            Public Reading Lists
          </h2>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
            {publicReadingLists.map((list) => (
              <div key={list.id} className="p-5 rounded-lg bg-card border border-hairline">
                <div className="text-xs text-muted">
                  Curated by {list.owner?.displayName ?? 'Reader'} · {list.publicationIds.length}{' '}
                  works
                </div>
                <h3 className="mt-1 font-serif text-lg font-semibold text-ink">{list.title}</h3>
                <p className="mt-1.5 text-xs text-body/85 leading-relaxed">{list.description}</p>
                <div className="mt-3 pt-3 border-t border-hairline space-y-1.5">
                  {(list.publications ?? []).map((p) => (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() => openPublication(p.slug)}
                      className="block text-left text-sm font-serif text-ink hover:text-secondary truncate w-full cursor-pointer"
                    >
                      {p.title}
                    </button>
                  ))}
                </div>
              </div>
            ))}
          </div>
        </section>
      )}
    </AppShell>
  );
}
