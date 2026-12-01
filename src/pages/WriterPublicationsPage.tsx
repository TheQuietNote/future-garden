import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  BarChart3,
  Coins,
  Eye,
  PenLine,
  Search,
  Trash2,
} from 'lucide-react';
import { AppShell } from '../components/AppShell';
import { usePlatform } from '../context/PlatformContext';
import { apiRequest } from '../lib/api';
import {
  AccessTier,
  Publication,
  PublicationFormat,
  PublicationStatus,
} from '../types/domain';

const FORMAT_FILTERS: { id: 'all' | PublicationFormat; label: string }[] = [
  { id: 'all', label: 'All formats' },
  { id: 'essay', label: 'Essay' },
  { id: 'article', label: 'Article' },
  { id: 'blog', label: 'Blog' },
  { id: 'book', label: 'Book' },
  { id: 'series', label: 'Series' },
  { id: 'chapter', label: 'Chapter' },
  { id: 'poetry', label: 'Poetry' },
  { id: 'post', label: 'Post' },
];

const STATUS_FILTERS: { id: 'all' | PublicationStatus; label: string }[] = [
  { id: 'all', label: 'All statuses' },
  { id: 'published', label: 'Published' },
  { id: 'draft', label: 'Draft' },
  { id: 'unlisted', label: 'Unlisted' },
  { id: 'archived', label: 'Archived' },
];

export function WriterPublicationsPage() {
  const { currentUser, authLoading, navigate, openPublication, refreshDiscover, showToast } =
    usePlatform();

  const [works, setWorks] = useState<Publication[]>([]);
  const [loading, setLoading] = useState(true);
  const [formatFilter, setFormatFilter] = useState<'all' | PublicationFormat>('all');
  const [statusFilter, setStatusFilter] = useState<'all' | PublicationStatus>('all');
  const [accessFilter, setAccessFilter] = useState<'all' | AccessTier>('all');
  const [query, setQuery] = useState('');
  const [busyId, setBusyId] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const loadWorks = useCallback(async () => {
    if (!currentUser) {
      setWorks([]);
      setLoading(false);
      return;
    }
    setLoading(true);
    try {
      const data = await apiRequest<{ publications: Publication[] }>(
        '/api/publications?feed=mine',
        { requireToken: true },
      );
      setWorks(data.publications);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Unable to load publications.');
    } finally {
      setLoading(false);
    }
  }, [currentUser, showToast]);

  useEffect(() => {
    if (!authLoading) {
      loadWorks();
    }
  }, [authLoading, loadWorks]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return works.filter((pub) => {
      if (formatFilter !== 'all' && pub.format !== formatFilter) return false;
      if (statusFilter !== 'all' && pub.status !== statusFilter) return false;
      if (accessFilter !== 'all' && pub.accessTier !== accessFilter) return false;
      if (
        q &&
        !pub.title.toLowerCase().includes(q) &&
        !(pub.subtitle?.toLowerCase().includes(q) ?? false) &&
        !pub.genres.some((g) => g.toLowerCase().includes(q))
      ) {
        return false;
      }
      return true;
    });
  }, [works, formatFilter, statusFilter, accessFilter, query]);

  const handleStatusChange = async (pub: Publication, nextStatus: PublicationStatus) => {
    setBusyId(pub.id);
    try {
      const res = await apiRequest<{ publication: Publication }>(
        `/api/publications/${encodeURIComponent(pub.id)}/quick`,
        {
          method: 'PATCH',
          body: { status: nextStatus },
          requireToken: true,
        },
      );
      setWorks((prev) => prev.map((w) => (w.id === pub.id ? res.publication : w)));
      await refreshDiscover();
      showToast(`Visibility updated to ${nextStatus}`);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not update visibility.');
    } finally {
      setBusyId(null);
    }
  };

  const handleDelete = async (pubId: string) => {
    if (confirmDeleteId !== pubId) {
      setConfirmDeleteId(pubId);
      return;
    }
    setBusyId(pubId);
    try {
      await apiRequest(`/api/publications/${encodeURIComponent(pubId)}`, {
        method: 'DELETE',
        requireToken: true,
      });
      setWorks((prev) => prev.filter((w) => w.id !== pubId));
      setConfirmDeleteId(null);
      await refreshDiscover();
      showToast('Publication deleted');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not delete publication.');
    } finally {
      setBusyId(null);
    }
  };

  if (!authLoading && !currentUser) {
    return (
      <AppShell>
        <div className="py-16 text-center space-y-4">
          <h1 className="font-serif text-2xl font-semibold text-ink">My Publications</h1>
          <p className="text-sm text-secondary">Sign in to manage your published works and drafts.</p>
          <button
            type="button"
            onClick={() => navigate('auth')}
            className="px-5 py-2.5 rounded-lg bg-cta text-cta-fg text-sm font-semibold cursor-pointer"
          >
            Sign in
          </button>
        </div>
      </AppShell>
    );
  }

  return (
    <AppShell>
      <header className="pb-6 border-b border-hairline flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div className="space-y-1">
          <div className="text-xs font-mono text-secondary">Writer Workspace · Catalogue</div>
          <h1 className="font-serif text-3xl sm:text-[34px] font-semibold tracking-tight text-ink">
            My Publications
          </h1>
          <p className="text-sm text-secondary">
            Filter by format or status, update visibility, preview your reading layout, or open
            individual analytics.
          </p>
        </div>

        <button
          type="button"
          onClick={() => navigate('write', 'new')}
          className="px-4 py-2 rounded-lg bg-cta text-cta-fg text-xs font-semibold inline-flex items-center gap-1.5 hover:opacity-90 cursor-pointer self-start sm:self-auto whitespace-nowrap"
        >
          <PenLine className="w-3.5 h-3.5" />
          <span>New Publication</span>
        </button>
      </header>

      {/* Filter Bar */}
      <section className="py-5 border-b border-hairline space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          {/* Status segmented controls */}
          <div className="flex items-center gap-1 overflow-x-auto pb-1 sm:pb-0">
            {STATUS_FILTERS.map((s) => {
              const active = statusFilter === s.id;
              const count =
                s.id === 'all'
                  ? works.length
                  : works.filter((w) => w.status === s.id).length;
              return (
                <button
                  key={s.id}
                  type="button"
                  onClick={() => setStatusFilter(s.id)}
                  className={`px-3 py-1.5 rounded-md text-xs font-medium inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                    active
                      ? 'bg-cta text-cta-fg'
                      : 'text-secondary hover:text-ink hover:bg-subtle/70'
                  }`}
                >
                  <span>{s.label}</span>
                  <span className="font-mono text-[11px] opacity-80 tabular-nums">{count}</span>
                </button>
              );
            })}
          </div>

          {/* Search input */}
          <div className="relative w-full sm:w-64 shrink-0">
            <Search className="w-3.5 h-3.5 text-muted absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Filter by title or genre..."
              className="w-full pl-8 pr-3 py-2 rounded-lg bg-elevated border border-hairline text-xs text-ink placeholder:text-muted focus:border-ink"
            />
          </div>
        </div>

        {/* Format & Access filter row */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pt-1">
          <div className="flex items-center gap-1.5 overflow-x-auto">
            {FORMAT_FILTERS.map((f) => {
              const active = formatFilter === f.id;
              return (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => setFormatFilter(f.id)}
                  className={`px-2.5 py-1 rounded-md text-xs font-medium whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                    active
                      ? 'bg-highlight text-ink font-semibold'
                      : 'text-muted hover:text-ink hover:bg-subtle/70'
                  }`}
                >
                  {f.label}
                </button>
              );
            })}
          </div>

          <div className="flex items-center gap-1 shrink-0">
            {(
              [
                { id: 'all', label: 'All access' },
                { id: 'free', label: 'Free' },
                { id: 'paid', label: 'Paid' },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setAccessFilter(opt.id)}
                className={`px-2.5 py-1 rounded-md text-xs font-medium whitespace-nowrap cursor-pointer transition-colors ${
                  accessFilter === opt.id
                    ? 'bg-highlight text-ink font-semibold border border-border-strong'
                    : 'text-muted hover:text-ink hover:bg-subtle/70'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>
      </section>

      {/* Catalogue List */}
      <section className="py-4">
        {loading || authLoading ? (
          <div className="space-y-3 py-4">
            {[1, 2, 3].map((i) => (
              <div key={i} className="h-20 rounded-xl bg-elevated animate-pulse" />
            ))}
          </div>
        ) : filtered.length === 0 ? (
          <div className="py-14 text-center space-y-3">
            <p className="text-sm text-secondary">
              {works.length === 0
                ? 'You have not created any publications yet.'
                : 'No publications match your current filters.'}
            </p>
            {works.length === 0 ? (
              <button
                type="button"
                onClick={() => navigate('write', 'new')}
                className="px-4 py-2 rounded-lg bg-cta text-cta-fg text-xs font-semibold cursor-pointer"
              >
                Start writing
              </button>
            ) : (
              <button
                type="button"
                onClick={() => {
                  setFormatFilter('all');
                  setStatusFilter('all');
                  setAccessFilter('all');
                  setQuery('');
                }}
                className="text-xs font-medium text-ink underline underline-offset-4 cursor-pointer"
              >
                Clear filters
              </button>
            )}
          </div>
        ) : (
          <div className="divide-y divide-hairline">
            {filtered.map((pub) => (
              <article
                key={pub.id}
                className="py-4 flex flex-col lg:flex-row lg:items-center justify-between gap-4"
              >
                <div className="min-w-0 space-y-1">
                  <div className="flex items-baseline gap-2.5">
                    <button
                      type="button"
                      onClick={() => navigate('write', pub.id)}
                      className="text-left font-serif text-lg font-semibold text-ink hover:text-secondary truncate cursor-pointer"
                    >
                      {pub.title || 'Untitled Draft'}
                    </button>
                  </div>
                  <div className="text-xs text-muted flex flex-wrap items-center gap-x-2 gap-y-0.5 tabular-nums">
                    <span className="capitalize font-medium text-secondary">{pub.format}</span>
                    <span aria-hidden="true">·</span>
                    <span
                      className={
                        pub.accessTier === 'paid'
                          ? 'font-mono font-semibold text-apricot-ink'
                          : 'text-secondary'
                      }
                    >
                      {pub.accessTier === 'paid' ? pub.priceLabel || 'Paid' : 'Free'}
                    </span>
                    {pub.chapterNumber && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span>Chapter {pub.chapterNumber}</span>
                      </>
                    )}
                    <span aria-hidden="true">·</span>
                    <span>{pub.wordCount.toLocaleString()} words</span>
                    <span aria-hidden="true">·</span>
                    <span>{pub.viewsCount.toLocaleString()} views</span>
                    <span aria-hidden="true">·</span>
                    <span>{pub.likesCount} likes</span>
                    <span aria-hidden="true">·</span>
                    <span>Updated {pub.updatedAt}</span>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  {/* Inline Visibility / Status Control */}
                  <label className="sr-only" htmlFor={`status-${pub.id}`}>
                    Publication visibility
                  </label>
                  <select
                    id={`status-${pub.id}`}
                    disabled={busyId === pub.id}
                    value={pub.status}
                    onChange={(e) =>
                      handleStatusChange(pub, e.target.value as PublicationStatus)
                    }
                    className="px-2.5 py-1.5 rounded-md bg-elevated border border-hairline text-xs font-medium text-ink cursor-pointer"
                  >
                    <option value="draft">Draft</option>
                    <option value="published">Published</option>
                    <option value="unlisted">Unlisted</option>
                    <option value="archived">Archived</option>
                  </select>

                  <button
                    type="button"
                    onClick={() => navigate('write', pub.id)}
                    className="px-3 py-1.5 rounded-md border border-hairline text-xs font-medium text-ink hover:bg-subtle cursor-pointer"
                  >
                    Edit
                  </button>

                  <button
                    type="button"
                    onClick={() => openPublication(pub.slug)}
                    className="px-2.5 py-1.5 rounded-md text-xs font-medium text-secondary hover:text-ink hover:bg-subtle inline-flex items-center gap-1 cursor-pointer"
                  >
                    <Eye className="w-3.5 h-3.5" />
                    <span>Preview</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => navigate('writer-analytics', pub.id)}
                    className="px-2.5 py-1.5 rounded-md text-xs font-medium text-secondary hover:text-ink hover:bg-subtle inline-flex items-center gap-1 cursor-pointer"
                  >
                    <BarChart3 className="w-3.5 h-3.5" />
                    <span>Analytics</span>
                  </button>

                  {pub.accessTier === 'paid' && (
                    <button
                      type="button"
                      onClick={() => navigate('writer-earnings')}
                      className="px-2.5 py-1.5 rounded-md text-xs font-medium text-secondary hover:text-ink hover:bg-subtle inline-flex items-center gap-1 cursor-pointer"
                    >
                      <Coins className="w-3.5 h-3.5" />
                      <span>Earnings</span>
                    </button>
                  )}

                  <button
                    type="button"
                    disabled={busyId === pub.id}
                    onClick={() => handleDelete(pub.id)}
                    aria-label={`Delete ${pub.title}`}
                    className={`px-2 py-1.5 rounded-md text-xs inline-flex items-center gap-1 cursor-pointer ${
                      confirmDeleteId === pub.id
                        ? 'bg-apricot/25 text-ink font-semibold'
                        : 'text-muted hover:text-ink hover:bg-subtle'
                    }`}
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    {confirmDeleteId === pub.id && <span>Confirm</span>}
                  </button>
                </div>
              </article>
            ))}
          </div>
        )}
      </section>
    </AppShell>
  );
}
