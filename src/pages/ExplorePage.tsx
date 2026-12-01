import { useCallback, useEffect, useRef, useState } from 'react';
import { ArrowRight, BookMarked, Layers, Search, X } from 'lucide-react';
import { AppShell } from '../components/AppShell';
import { Avatar } from '../components/Avatar';
import { CoverVisual } from '../components/CoverVisual';
import { DiscoverySidebar } from '../components/DiscoverySidebar';
import { PublicationCard } from '../components/PublicationCard';
import { usePlatform } from '../context/PlatformContext';
import { apiRequest } from '../lib/api';
import {
  AdvancedSearchResponse,
  GENRE_LIST,
  PUBLICATION_LANGUAGES,
  Publication,
  PublicationFormat,
} from '../types/domain';

interface ExplorePageProps {
  initialQuery?: string;
  focusSearch?: boolean;
}

type SearchResultTab = 'all' | 'publications' | 'writers' | 'collections' | 'lists';
type SearchSort = 'relevance' | 'recent' | 'popular' | 'top_rated';

export function ExplorePage({ initialQuery = '', focusSearch = false }: ExplorePageProps) {
  const {
    currentUser,
    openPublication,
    openWriter,
    followingIds,
    toggleFollow,
    navigate,
  } = usePlatform();

  const [query, setQuery] = useState(initialQuery);
  const [selectedGenre, setSelectedGenre] = useState<string>('All');
  const [selectedTopic, setSelectedTopic] = useState<string>('');
  const [selectedFormat, setSelectedFormat] = useState<PublicationFormat | 'all'>('all');
  const [selectedAccess, setSelectedAccess] = useState<'all' | 'free' | 'paid'>('all');
  const [selectedLanguage, setSelectedLanguage] = useState<string>('all');
  const [selectedSort, setSelectedSort] = useState<SearchSort>('relevance');
  const [resultTab, setResultTab] = useState<SearchResultTab>('all');

  const [data, setData] = useState<AdvancedSearchResponse | null>(null);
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
      const params = new URLSearchParams();
      if (query.trim()) params.set('q', query.trim());
      if (selectedFormat !== 'all') params.set('format', selectedFormat);
      if (selectedGenre !== 'All') params.set('genre', selectedGenre);
      if (selectedTopic.trim()) params.set('topic', selectedTopic.trim());
      if (selectedAccess !== 'all') params.set('access', selectedAccess);
      if (selectedLanguage !== 'all') params.set('language', selectedLanguage);
      params.set('sort', selectedSort);

      apiRequest<AdvancedSearchResponse>(`/api/search?${params.toString()}`)
        .then((res) => {
          if (!cancelled) setData(res);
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
  }, [
    query,
    selectedFormat,
    selectedGenre,
    selectedTopic,
    selectedAccess,
    selectedLanguage,
    selectedSort,
  ]);

  const handleOpenPublication = useCallback(
    (pub: Publication) => {
      void apiRequest('/api/discovery/events', {
        method: 'POST',
        body: {
          eventType: 'search_click',
          publicationId: pub.id,
          sourceSurface: focusSearch ? 'search' : 'explore',
          queryText: query.trim() || undefined,
        },
      }).catch(() => {});
      openPublication(pub.slug);
    },
    [focusSearch, openPublication, query],
  );

  const resetFilters = () => {
    setQuery('');
    setSelectedGenre('All');
    setSelectedTopic('');
    setSelectedFormat('all');
    setSelectedAccess('all');
    setSelectedLanguage('all');
    setSelectedSort('relevance');
    setResultTab('all');
  };

  const publications = data?.publications ?? [];
  const writers = data?.writers ?? [];
  const collections = data?.collections ?? [];
  const readingLists = data?.readingLists ?? [];
  const suggestions = data?.suggestions;

  const totalCount =
    publications.length + writers.length + collections.length + readingLists.length;

  return (
    <AppShell rightSidebar={<DiscoverySidebar />}>
      <header className="pb-6 border-b border-hairline">
        <h1 className="font-serif text-3xl sm:text-[34px] font-semibold tracking-tight text-ink">
          {focusSearch ? 'Search' : 'Explore'}
        </h1>
        <p className="mt-1.5 text-sm text-secondary">
          Search publications, individual chapters, writers, curated collections, and public reading
          lists.
        </p>

        <div className="mt-5 relative">
          <Search className="w-4 h-4 text-muted absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            ref={searchInputRef}
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search by title, writer, genre, topic, collection, or keyword..."
            aria-label="Search publications, writers, collections, and reading lists"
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

        {/* Format filters */}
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

        {/* Genre strip */}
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

        {/* Secondary filter bar: Access, Topic, Language, Sort */}
        <div className="mt-3 pt-3 border-t border-hairline flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <select
              aria-label="Filter by pricing"
              value={selectedAccess}
              onChange={(e) => setSelectedAccess(e.target.value as 'all' | 'free' | 'paid')}
              className="px-2.5 py-1.5 rounded-md bg-card border border-hairline text-xs text-ink"
            >
              <option value="all">All pricing (Free &amp; Paid)</option>
              <option value="free">Free to read</option>
              <option value="paid">Paid editions</option>
            </select>

            <select
              aria-label="Filter by language"
              value={selectedLanguage}
              onChange={(e) => setSelectedLanguage(e.target.value)}
              className="px-2.5 py-1.5 rounded-md bg-card border border-hairline text-xs text-ink"
            >
              <option value="all">All languages</option>
              {PUBLICATION_LANGUAGES.map((lang) => (
                <option key={lang.code} value={lang.code}>
                  {lang.label}
                </option>
              ))}
            </select>

            <select
              aria-label="Filter by topic"
              value={selectedTopic}
              onChange={(e) => setSelectedTopic(e.target.value)}
              className="px-2.5 py-1.5 rounded-md bg-card border border-hairline text-xs text-ink"
            >
              <option value="">All topics</option>
              {(suggestions?.topics ?? []).map((t) => (
                <option key={t} value={t}>
                  #{t}
                </option>
              ))}
            </select>
          </div>

          <div className="flex items-center gap-2">
            <label htmlFor="search-sort" className="text-xs text-muted">
              Sort:
            </label>
            <select
              id="search-sort"
              value={selectedSort}
              onChange={(e) => setSelectedSort(e.target.value as SearchSort)}
              className="px-2.5 py-1.5 rounded-md bg-card border border-hairline text-xs font-medium text-ink"
            >
              <option value="relevance">Relevance</option>
              <option value="recent">Recently published</option>
              <option value="popular">Most popular</option>
              <option value="top_rated">Top rated</option>
            </select>
          </div>
        </div>

        {/* Entity result tabs */}
        <div
          role="tablist"
          aria-label="Search result types"
          className="mt-4 flex items-center gap-1.5 overflow-x-auto"
        >
          {(
            [
              { id: 'all', label: `All (${totalCount})` },
              { id: 'publications', label: `Publications (${publications.length})` },
              { id: 'writers', label: `Writers (${writers.length})` },
              { id: 'collections', label: `Collections (${collections.length})` },
              { id: 'lists', label: `Reading Lists (${readingLists.length})` },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={resultTab === tab.id}
              onClick={() => setResultTab(tab.id)}
              className={`px-3 py-1.5 rounded-md text-xs font-medium whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                resultTab === tab.id
                  ? 'bg-highlight text-ink font-semibold border border-border-strong'
                  : 'text-secondary hover:text-ink hover:bg-subtle/60'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </header>

      {error ? (
        <div className="py-10 text-sm text-secondary">{error}</div>
      ) : loading ? (
        <div className="py-8 space-y-5" aria-busy="true">
          <div className="h-28 rounded-lg bg-elevated animate-pulse" />
          <div className="h-28 rounded-lg bg-elevated animate-pulse" />
        </div>
      ) : (
        <>
          {/* Writers */}
          {(resultTab === 'all' || resultTab === 'writers') && writers.length > 0 && (
            <section aria-labelledby="writers-results" className="py-6 border-b border-hairline">
              <h2 id="writers-results" className="text-sm font-semibold text-ink mb-4">
                {query ? `Writers matching “${query}”` : 'Writers'}
              </h2>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                {writers.map((writer) => {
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

          {/* Publications */}
          {(resultTab === 'all' || resultTab === 'publications') && (
            <section aria-labelledby="pub-results" className="py-6">
              <div className="flex items-center justify-between pb-3 border-b border-hairline">
                <h2 id="pub-results" className="text-base font-semibold text-ink">
                  {query
                    ? `Publications for “${query}”`
                    : selectedTopic
                      ? `Topic: #${selectedTopic}`
                      : selectedGenre !== 'All'
                        ? selectedGenre
                        : 'Published Catalogue'}
                </h2>
                <span className="text-xs text-muted tabular-nums">
                  {publications.length} {publications.length === 1 ? 'result' : 'results'}
                </span>
              </div>

              {publications.length === 0 ? (
                <div className="py-12 text-center space-y-4">
                  <p className="text-sm text-secondary">
                    No publications matched your current search and filters.
                  </p>
                  {suggestions && suggestions.genres.length > 0 && (
                    <div className="space-y-2">
                      <p className="text-xs text-muted">Try exploring one of these active genres or topics:</p>
                      <div className="flex flex-wrap items-center justify-center gap-2">
                        {suggestions.genres.slice(0, 5).map((g) => (
                          <button
                            key={g}
                            type="button"
                            onClick={() => {
                              setQuery('');
                              setSelectedTopic('');
                              setSelectedGenre(g);
                            }}
                            className="px-3 py-1.5 rounded-md bg-card border border-hairline text-xs text-ink hover:border-border-strong cursor-pointer"
                          >
                            {g}
                          </button>
                        ))}
                        {suggestions.topics.slice(0, 4).map((t) => (
                          <button
                            key={t}
                            type="button"
                            onClick={() => {
                              setQuery('');
                              setSelectedGenre('All');
                              setSelectedTopic(t);
                            }}
                            className="px-3 py-1.5 rounded-md bg-card border border-hairline text-xs text-secondary hover:text-ink hover:border-border-strong cursor-pointer"
                          >
                            #{t}
                          </button>
                        ))}
                      </div>
                    </div>
                  )}
                  <button
                    type="button"
                    onClick={resetFilters}
                    className="px-4 py-2 rounded-md border border-border-strong text-xs font-medium text-ink hover:bg-subtle cursor-pointer"
                  >
                    Reset all filters
                  </button>
                </div>
              ) : (
                <div>
                  {publications.map((pub) => (
                    <PublicationCard
                      key={pub.id}
                      publication={pub}
                      variant="stream"
                      onOpenPublication={handleOpenPublication}
                    />
                  ))}
                </div>
              )}
            </section>
          )}

          {/* Curated Collections */}
          {(resultTab === 'all' || resultTab === 'collections') && collections.length > 0 && (
            <section
              aria-labelledby="search-collections"
              className="py-6 border-t border-hairline space-y-4"
            >
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <Layers className="w-4 h-4 text-violet-ink" />
                  <h2 id="search-collections" className="text-base font-semibold text-ink">
                    Curated Collections
                  </h2>
                </div>
                <button
                  type="button"
                  onClick={() => navigate('collections')}
                  className="inline-flex items-center gap-1 text-xs font-medium text-secondary hover:text-ink cursor-pointer"
                >
                  <span>View all</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {collections.map((col) => (
                  <button
                    key={col.id}
                    type="button"
                    onClick={() => navigate('collection', col.slug)}
                    className="group text-left rounded-lg bg-card border border-hairline hover:border-border-strong overflow-hidden flex gap-4 p-4 transition-colors cursor-pointer"
                  >
                    <div className="w-24 shrink-0 overflow-hidden rounded-md border border-hairline">
                      <CoverVisual
                        src={col.coverImage}
                        title={col.title}
                        format="series"
                        theme={col.coverTheme}
                        aspect="portrait"
                        className="w-full h-full"
                      />
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="text-[11px] font-medium text-violet-ink">
                        {col.themeTag || 'Editorial Collection'} · {col.publicationsCount} works
                      </div>
                      <h3 className="mt-1 font-serif text-base font-semibold text-ink group-hover:text-secondary line-clamp-1">
                        {col.title}
                      </h3>
                      <p className="mt-1 text-xs text-secondary line-clamp-2">{col.description}</p>
                      <div className="mt-2 text-[11px] text-muted tabular-nums">
                        {col.followersCount} followers
                      </div>
                    </div>
                  </button>
                ))}
              </div>
            </section>
          )}

          {/* Public Reading Lists */}
          {(resultTab === 'all' || resultTab === 'lists') && readingLists.length > 0 && (
            <section
              aria-labelledby="explore-curated"
              className="py-6 border-t border-hairline space-y-5"
            >
              <div className="flex items-center gap-2">
                <BookMarked className="w-4 h-4 text-secondary" />
                <h2 id="explore-curated" className="text-base font-semibold text-ink">
                  Public Reading Lists
                </h2>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
                {readingLists.map((list) => (
                  <div
                    key={list.id}
                    className="p-5 rounded-lg bg-card border border-hairline flex flex-col justify-between gap-3"
                  >
                    <div>
                      <div className="flex items-center justify-between gap-2 text-xs text-muted">
                        <span>
                          Curated by {list.owner?.displayName ?? 'Reader'} ·{' '}
                          {list.publicationIds.length} works
                        </span>
                        <span className="tabular-nums">{list.followersCount ?? 0} followers</span>
                      </div>
                      <button
                        type="button"
                        onClick={() => navigate('list', list.id)}
                        className="mt-1 text-left block w-full cursor-pointer group"
                      >
                        <h3 className="font-serif text-lg font-semibold text-ink group-hover:text-secondary">
                          {list.title}
                        </h3>
                      </button>
                      <p className="mt-1.5 text-xs text-body/85 leading-relaxed line-clamp-2">
                        {list.description}
                      </p>
                    </div>
                    {(list.publications ?? []).length > 0 && (
                      <div className="pt-3 border-t border-hairline space-y-1.5">
                        {(list.publications ?? []).slice(0, 3).map((p) => (
                          <button
                            key={p.id}
                            type="button"
                            onClick={() => handleOpenPublication(p)}
                            className="block text-left text-sm font-serif text-ink hover:text-secondary truncate w-full cursor-pointer"
                          >
                            {p.title}
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            </section>
          )}

          {resultTab !== 'all' &&
            ((resultTab === 'writers' && writers.length === 0) ||
              (resultTab === 'collections' && collections.length === 0) ||
              (resultTab === 'lists' && readingLists.length === 0)) && (
              <div className="py-12 text-center space-y-3">
                <p className="text-sm text-secondary">
                  No {resultTab} matched your search.
                </p>
                <button
                  type="button"
                  onClick={resetFilters}
                  className="px-4 py-2 rounded-md border border-border-strong text-xs font-medium text-ink hover:bg-subtle cursor-pointer"
                >
                  Reset filters
                </button>
              </div>
            )}
        </>
      )}
    </AppShell>
  );
}
