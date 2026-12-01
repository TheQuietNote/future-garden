import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  BookOpen,
  Eye,
  Library,
  PenLine,
  Plus,
  X,
} from 'lucide-react';
import { AppShell } from '../components/AppShell';
import { usePlatform } from '../context/PlatformContext';
import { apiRequest } from '../lib/api';
import {
  AccessTier,
  BookState,
  CountryPaymentConfigItem,
  CoverTheme,
  formatMoneyMinor,
  GENRE_LIST,
  Publication,
  PublicationStatus,
  WriterBookWithChapters,
} from '../types/domain';

const COVER_THEMES: CoverTheme[] = ['teal', 'mint', 'violet', 'apricot', 'forest'];

function toMinorUnits(majorStr: string, minorUnits: number): number {
  const num = Number(majorStr);
  if (!Number.isFinite(num) || num <= 0) return 0;
  return minorUnits === 0 ? Math.round(num) : Math.round(num * 10 ** minorUnits);
}

function toMajorString(priceMinor: number | null | undefined, minorUnits: number): string {
  if (!priceMinor || priceMinor <= 0) return '';
  return minorUnits === 0 ? String(priceMinor) : String(priceMinor / 10 ** minorUnits);
}

export function WriterBooksPage() {
  const { currentUser, authLoading, navigate, openPublication, refreshDiscover, showToast } =
    usePlatform();

  const [books, setBooks] = useState<WriterBookWithChapters[]>([]);
  const [selectedBookId, setSelectedBookId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  const [markets, setMarkets] = useState<CountryPaymentConfigItem[]>([]);

  // Create new book modal/drawer inline panel
  const [showCreateBook, setShowCreateBook] = useState(false);
  const [newTitle, setNewTitle] = useState('');
  const [newSubtitle, setNewSubtitle] = useState('');
  const [newFormat, setNewFormat] = useState<'book' | 'series'>('book');
  const [newGenre, setNewGenre] = useState<string>('Fiction');
  const [newAccessTier, setNewAccessTier] = useState<AccessTier>('free');
  const [newCurrency, setNewCurrency] = useState<string>('NGN');
  const [newPriceMajor, setNewPriceMajor] = useState<string>('2500');
  const [newCoverTheme, setNewCoverTheme] = useState<CoverTheme>('teal');
  const [creatingBook, setCreatingBook] = useState(false);

  // Add new chapter inline form
  const [showAddChapter, setShowAddChapter] = useState(false);
  const [chapterTitle, setChapterTitle] = useState('');
  const [chapterAccessTier, setChapterAccessTier] = useState<AccessTier>('free');
  const [chapterCurrency, setChapterCurrency] = useState<string>('NGN');
  const [chapterPriceMajor, setChapterPriceMajor] = useState<string>('500');
  const [creatingChapter, setCreatingChapter] = useState(false);

  // Inline quick price editor for selected book
  const [bookCurrencyInput, setBookCurrencyInput] = useState<string>('NGN');
  const [bookPriceMajorInput, setBookPriceMajorInput] = useState<string>('');

  const loadBooks = useCallback(async () => {
    if (!currentUser) {
      setBooks([]);
      setLoading(false);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const res = await apiRequest<{ books: WriterBookWithChapters[] }>('/api/writer/books', {
        requireToken: true,
      });
      setBooks(res.books);
      setSelectedBookId((prev) => {
        if (prev && res.books.some((item) => item.book.id === prev)) return prev;
        return res.books[0]?.book.id ?? null;
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load books and chapters.');
    } finally {
      setLoading(false);
    }
  }, [currentUser]);

  useEffect(() => {
    apiRequest<{ markets: CountryPaymentConfigItem[] }>('/api/monetization/config')
      .then((res) => setMarkets(res.markets))
      .catch(() => {});
  }, []);

  useEffect(() => {
    if (!authLoading) {
      loadBooks();
    }
  }, [authLoading, loadBooks]);

  const activeEntry = useMemo(
    () => books.find((item) => item.book.id === selectedBookId) ?? books[0] ?? null,
    [books, selectedBookId],
  );

  useEffect(() => {
    if (!activeEntry) return;
    const curr = activeEntry.book.currency ?? 'NGN';
    const market = markets.find((m) => m.currency === curr);
    const minorUnits = market?.minorUnits ?? (curr === 'RWF' ? 0 : 2);
    setBookCurrencyInput(curr);
    setBookPriceMajorInput(
      toMajorString(activeEntry.book.priceMinor, minorUnits) ||
        toMajorString(market?.minTransactionMinor ?? 10000, minorUnits),
    );
  }, [activeEntry, markets]);

  const handleCreateBook = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newTitle.trim()) {
      showToast('Enter a title for your book or series.');
      return;
    }
    const selectedMarket = markets.find((m) => m.currency === newCurrency);
    const minorUnits = selectedMarket?.minorUnits ?? (newCurrency === 'RWF' ? 0 : 2);
    const priceMinor =
      newAccessTier === 'paid' ? toMinorUnits(newPriceMajor, minorUnits) : null;
    if (newAccessTier === 'paid' && (!priceMinor || priceMinor <= 0)) {
      showToast('Enter a valid price for your paid book.');
      return;
    }

    setCreatingBook(true);
    try {
      const res = await apiRequest<{ publication: Publication }>('/api/publications', {
        method: 'POST',
        requireToken: true,
        body: {
          title: newTitle.trim(),
          subtitle: newSubtitle.trim() || null,
          format: newFormat,
          status: 'draft',
          bookState: 'ongoing',
          accessTier: newAccessTier,
          currency: newAccessTier === 'paid' ? newCurrency : null,
          priceMinor: newAccessTier === 'paid' ? priceMinor : null,
          freePreviewPercent: 25,
          genres: [newGenre],
          tags: [],
          coverTheme: newCoverTheme,
          excerpt: newSubtitle.trim() || `A new ${newFormat} in progress.`,
          content: newSubtitle.trim()
            ? `${newSubtitle.trim()}\n\nIntroduce your book or serialized work here.`
            : 'Introduce your book or serialized work here.',
        },
      });
      setNewTitle('');
      setNewSubtitle('');
      setShowCreateBook(false);
      await loadBooks();
      setSelectedBookId(res.publication.id);
      await refreshDiscover();
      showToast(`${newFormat === 'book' ? 'Book' : 'Series'} created as draft`);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not create book.');
    } finally {
      setCreatingBook(false);
    }
  };

  const handleCreateChapter = async (e: React.FormEvent, openEditorAfter: boolean) => {
    e.preventDefault();
    if (!activeEntry) return;
    const nextNumber = activeEntry.chapters.length + 1;
    const resolvedTitle = chapterTitle.trim() || `Chapter ${nextNumber}`;

    const selectedMarket = markets.find((m) => m.currency === chapterCurrency);
    const minorUnits = selectedMarket?.minorUnits ?? (chapterCurrency === 'RWF' ? 0 : 2);
    const priceMinor =
      chapterAccessTier === 'paid' ? toMinorUnits(chapterPriceMajor, minorUnits) : null;
    if (chapterAccessTier === 'paid' && (!priceMinor || priceMinor <= 0)) {
      showToast('Enter a valid price for this paid chapter.');
      return;
    }

    setCreatingChapter(true);
    try {
      const res = await apiRequest<{ publication: Publication }>('/api/publications', {
        method: 'POST',
        requireToken: true,
        body: {
          title: resolvedTitle,
          format: 'chapter',
          status: 'draft',
          parentBookId: activeEntry.book.id,
          chapterNumber: nextNumber,
          accessTier: chapterAccessTier,
          currency: chapterAccessTier === 'paid' ? chapterCurrency : null,
          priceMinor: chapterAccessTier === 'paid' ? priceMinor : null,
          freePreviewPercent: 25,
          genres: activeEntry.book.genres.length > 0 ? activeEntry.book.genres : ['Fiction'],
          tags: activeEntry.book.tags ?? [],
          coverTheme: activeEntry.book.coverTheme,
          excerpt: `Chapter ${nextNumber} of ${activeEntry.book.title}.`,
          content: `Chapter ${nextNumber}\n\nBegin writing here.`,
        },
      });
      setChapterTitle('');
      setShowAddChapter(false);
      await loadBooks();
      showToast(`Chapter ${nextNumber} added`);
      if (openEditorAfter) {
        navigate('write', res.publication.id);
      }
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not create chapter.');
    } finally {
      setCreatingChapter(false);
    }
  };

  const handleQuickPatch = async (
    pubId: string,
    patch: {
      status?: PublicationStatus;
      accessTier?: AccessTier;
      priceMinor?: number | null;
      currency?: string | null;
      bookState?: BookState | null;
    },
    successMsg: string,
  ) => {
    setBusyId(pubId);
    try {
      const res = await apiRequest<{ publication: Publication }>(
        `/api/publications/${encodeURIComponent(pubId)}/quick`,
        {
          method: 'PATCH',
          requireToken: true,
          body: patch,
        },
      );
      setBooks((prev) =>
        prev.map((entry) => {
          if (entry.book.id === pubId) {
            return { ...entry, book: res.publication };
          }
          return {
            ...entry,
            chapters: entry.chapters.map((ch) => (ch.id === pubId ? res.publication : ch)),
          };
        }),
      );
      await refreshDiscover();
      showToast(successMsg);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not save setting.');
    } finally {
      setBusyId(null);
    }
  };

  const handleMoveChapter = async (chapterIndex: number, direction: -1 | 1) => {
    if (!activeEntry) return;
    const nextIndex = chapterIndex + direction;
    if (nextIndex < 0 || nextIndex >= activeEntry.chapters.length) return;

    const reordered = [...activeEntry.chapters];
    const [moved] = reordered.splice(chapterIndex, 1);
    reordered.splice(nextIndex, 0, moved);

    const chapterIds = reordered.map((ch) => ch.id);
    setBusyId(moved.id);
    try {
      const res = await apiRequest<{ chapters: Publication[] }>(
        `/api/writer/books/${encodeURIComponent(activeEntry.book.id)}/chapters/reorder`,
        {
          method: 'PUT',
          requireToken: true,
          body: { chapterIds },
        },
      );
      setBooks((prev) =>
        prev.map((entry) =>
          entry.book.id === activeEntry.book.id
            ? { ...entry, chapters: res.chapters }
            : entry,
        ),
      );
      showToast('Chapter order updated');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not reorder chapters.');
    } finally {
      setBusyId(null);
    }
  };

  if (!authLoading && !currentUser) {
    return (
      <AppShell>
        <section className="py-16 max-w-md mx-auto text-center space-y-4">
          <h1 className="font-serif text-2xl font-semibold text-ink">Books &amp; Chapters</h1>
          <p className="text-sm text-secondary">
            Sign in to organize books, serialized stories, and ordered chapters.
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

  return (
    <AppShell>
      <header className="pb-6 border-b border-hairline flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div className="space-y-1.5">
          <div className="text-xs font-mono text-secondary">Writer Workspace · Books &amp; Chapters</div>
          <h1 className="font-serif text-3xl sm:text-[34px] font-semibold tracking-tight text-ink">
            Books &amp; Serialized Stories
          </h1>
          <p className="text-sm text-secondary">
            Structure multi-chapter books and ongoing series, reorder chapters, and control chapter
            visibility and access settings.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setShowCreateBook((v) => !v)}
          className="px-4 py-2 rounded-lg bg-cta text-cta-fg text-xs font-semibold inline-flex items-center gap-1.5 hover:opacity-90 cursor-pointer shrink-0 whitespace-nowrap"
        >
          {showCreateBook ? <X className="w-3.5 h-3.5" /> : <Plus className="w-3.5 h-3.5" />}
          <span>{showCreateBook ? 'Close form' : 'New Book or Series'}</span>
        </button>
      </header>

      {/* Inline New Book / Series Creator */}
      {showCreateBook && (
        <form
          onSubmit={handleCreateBook}
          className="mt-6 p-5 rounded-xl bg-card border border-border-strong space-y-4"
        >
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold text-ink">Create a new book or serialized story</h2>
            <span className="text-xs text-muted">Saved as draft until published</span>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-ink mb-1">Title</label>
              <input
                type="text"
                value={newTitle}
                onChange={(e) => setNewTitle(e.target.value)}
                placeholder="e.g., Letters from the Lagoon"
                required
                className="w-full px-3 py-2 rounded-lg bg-canvas border border-hairline text-sm text-ink focus:border-ink"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-ink mb-1">
                Subtitle or premise <span className="text-muted font-normal">(optional)</span>
              </label>
              <input
                type="text"
                value={newSubtitle}
                onChange={(e) => setNewSubtitle(e.target.value)}
                placeholder="A brief note introducing the work"
                className="w-full px-3 py-2 rounded-lg bg-canvas border border-hairline text-sm text-ink focus:border-ink"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div>
              <label className="block text-xs font-medium text-ink mb-1">Format</label>
              <select
                value={newFormat}
                onChange={(e) => setNewFormat(e.target.value === 'series' ? 'series' : 'book')}
                className="w-full px-3 py-2 rounded-lg bg-canvas border border-hairline text-xs text-ink"
              >
                <option value="book">Book</option>
                <option value="series">Serialized Story</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-ink mb-1">Primary genre</label>
              <select
                value={newGenre}
                onChange={(e) => setNewGenre(e.target.value)}
                className="w-full px-3 py-2 rounded-lg bg-canvas border border-hairline text-xs text-ink"
              >
                {GENRE_LIST.map((g) => (
                  <option key={g} value={g}>
                    {g}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-ink mb-1">Access &amp; pricing</label>
              <select
                value={newAccessTier}
                onChange={(e) => setNewAccessTier(e.target.value === 'paid' ? 'paid' : 'free')}
                className="w-full px-3 py-2 rounded-lg bg-canvas border border-hairline text-xs text-ink"
              >
                <option value="free">Free to read</option>
                <option value="paid">Paid edition</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-ink mb-1">Cover tone</label>
              <select
                value={newCoverTheme}
                onChange={(e) => setNewCoverTheme(e.target.value as CoverTheme)}
                className="w-full px-3 py-2 rounded-lg bg-canvas border border-hairline text-xs text-ink capitalize"
              >
                {COVER_THEMES.map((t) => (
                  <option key={t} value={t}>
                    {t}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {newAccessTier === 'paid' && (
            <div className="p-3.5 rounded-lg bg-elevated border border-hairline grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-ink mb-1">Market currency</label>
                <select
                  value={newCurrency}
                  onChange={(e) => {
                    const curr = e.target.value;
                    setNewCurrency(curr);
                    const m = markets.find((item) => item.currency === curr);
                    if (m) {
                      setNewPriceMajor(
                        toMajorString(Math.max(m.minTransactionMinor * 5, m.minTransactionMinor), m.minorUnits),
                      );
                    }
                  }}
                  className="w-full px-3 py-2 rounded-lg bg-canvas border border-hairline text-xs text-ink"
                >
                  {(markets.length > 0
                    ? markets
                    : [
                        { countryCode: 'NG', countryName: 'Nigeria', currency: 'NGN', minorUnits: 2, enabled: true, providerAvailability: 'supported' as const },
                        { countryCode: 'GH', countryName: 'Ghana', currency: 'GHS', minorUnits: 2, enabled: true, providerAvailability: 'limited' as const },
                        { countryCode: 'KE', countryName: 'Kenya', currency: 'KES', minorUnits: 2, enabled: true, providerAvailability: 'limited' as const },
                        { countryCode: 'RW', countryName: 'Rwanda', currency: 'RWF', minorUnits: 0, enabled: false, providerAvailability: 'requires_additional_provider' as const },
                      ]
                  ).map((m) => {
                    const unavailable = !m.enabled || m.providerAvailability === 'requires_additional_provider';
                    return (
                      <option key={m.currency} value={m.currency} disabled={unavailable}>
                        {m.countryName} ({m.currency})
                        {unavailable ? ' — Requires additional provider' : ''}
                      </option>
                    );
                  })}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-ink mb-1">
                  One-time unlock price ({newCurrency})
                </label>
                <input
                  type="number"
                  min={1}
                  step={newCurrency === 'RWF' ? '1' : '0.01'}
                  value={newPriceMajor}
                  onChange={(e) => setNewPriceMajor(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg bg-canvas border border-hairline text-xs font-mono text-ink"
                />
                <p className="mt-1 text-[11px] text-muted">
                  Buying the book unlocks all chapters automatically.
                </p>
              </div>
            </div>
          )}

          <div className="flex items-center justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={() => setShowCreateBook(false)}
              className="px-3.5 py-2 rounded-lg border border-hairline text-xs font-medium text-secondary hover:text-ink cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={creatingBook}
              className="px-4 py-2 rounded-lg bg-cta text-cta-fg text-xs font-semibold hover:opacity-90 disabled:opacity-50 cursor-pointer"
            >
              {creatingBook ? 'Creating...' : 'Create draft'}
            </button>
          </div>
        </form>
      )}

      {loading || authLoading ? (
        <div className="py-8 grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-4 h-64 rounded-xl bg-elevated animate-pulse" />
          <div className="lg:col-span-8 h-80 rounded-xl bg-elevated animate-pulse" />
        </div>
      ) : error ? (
        <div className="py-12 text-center space-y-3">
          <p className="text-sm text-secondary">{error}</p>
          <button
            type="button"
            onClick={loadBooks}
            className="px-4 py-2 rounded-lg bg-cta text-cta-fg text-xs font-semibold cursor-pointer"
          >
            Retry
          </button>
        </div>
      ) : books.length === 0 ? (
        <div className="my-8 p-10 rounded-xl bg-card border border-hairline text-center space-y-3">
          <Library className="w-6 h-6 text-muted mx-auto" />
          <h2 className="font-serif text-xl font-semibold text-ink">
            No books or serialized stories yet
          </h2>
          <p className="text-xs text-secondary max-w-md mx-auto leading-relaxed">
            Create a book or ongoing serialized story to organize chapters, manage chapter order,
            and preview how readers experience your manuscript.
          </p>
          <div className="pt-1 flex items-center justify-center gap-2.5">
            <button
              type="button"
              onClick={() => setShowCreateBook(true)}
              className="px-4 py-2 rounded-lg bg-cta text-cta-fg text-xs font-semibold cursor-pointer"
            >
              Create your first book
            </button>
            <button
              type="button"
              onClick={() => navigate('write', 'new')}
              className="px-4 py-2 rounded-lg border border-hairline text-xs font-medium text-ink hover:bg-subtle cursor-pointer"
            >
              Open Publishing Workspace
            </button>
          </div>
        </div>
      ) : (
        <div className="py-7 grid grid-cols-1 lg:grid-cols-12 gap-7">
          {/* Books & Series List */}
          <aside className="lg:col-span-4 space-y-2.5" aria-label="Your books and series">
            <div className="text-xs font-medium text-muted pb-1">
              {books.length} {books.length === 1 ? 'Work' : 'Works'}
            </div>
            {books.map(({ book, chapters }) => {
              const active = activeEntry?.book.id === book.id;
              const totalChapterWords = chapters.reduce((acc, c) => acc + c.wordCount, 0);
              return (
                <button
                  key={book.id}
                  type="button"
                  onClick={() => {
                    setSelectedBookId(book.id);
                    setShowAddChapter(false);
                  }}
                  className={`w-full text-left p-4 rounded-xl border transition-colors cursor-pointer ${
                    active
                      ? 'bg-highlight/50 border-border-strong'
                      : 'bg-card border-hairline hover:border-border-strong'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2 text-[11px] font-mono text-muted">
                    <span className="capitalize">{book.format}</span>
                    <span className="capitalize">{book.status}</span>
                  </div>
                  <div className="mt-1 font-serif text-base font-semibold text-ink line-clamp-2">
                    {book.title}
                  </div>
                  <div className="mt-1.5 text-xs text-secondary tabular-nums flex flex-wrap items-center gap-x-2">
                    <span>
                      {chapters.length} {chapters.length === 1 ? 'chapter' : 'chapters'}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span>{(book.wordCount + totalChapterWords).toLocaleString()} words</span>
                    <span aria-hidden="true">·</span>
                    <span
                      className={
                        book.accessTier === 'paid'
                          ? 'font-mono font-semibold text-apricot-ink'
                          : 'text-muted'
                      }
                    >
                      {book.accessTier === 'paid' ? book.priceLabel || 'Paid' : 'Free'}
                    </span>
                  </div>
                </button>
              );
            })}
          </aside>

          {/* Selected Book Details & Chapter Management */}
          {activeEntry && (
            <section className="lg:col-span-8 space-y-6">
              {/* Book Header Card */}
              <div className="p-5 sm:p-6 rounded-xl bg-card border border-hairline space-y-4">
                <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4">
                  <div className="space-y-1 min-w-0">
                    <div className="text-xs font-mono text-secondary flex items-center gap-2">
                      <span className="capitalize">{activeEntry.book.format}</span>
                      <span aria-hidden="true">·</span>
                      <span>Updated {activeEntry.book.updatedAt}</span>
                    </div>
                    <h2 className="font-serif text-2xl font-semibold text-ink">
                      {activeEntry.book.title}
                    </h2>
                    {activeEntry.book.subtitle && (
                      <p className="text-sm text-secondary">{activeEntry.book.subtitle}</p>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => openPublication(activeEntry.book.slug)}
                      className="px-3 py-1.5 rounded-md border border-hairline text-xs font-medium text-ink hover:bg-subtle inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      <Eye className="w-3.5 h-3.5" />
                      <span>Preview reading</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => navigate('write', activeEntry.book.id)}
                      className="px-3 py-1.5 rounded-md bg-cta text-cta-fg text-xs font-semibold inline-flex items-center gap-1.5 hover:opacity-90 cursor-pointer"
                    >
                      <PenLine className="w-3.5 h-3.5" />
                      <span>Edit book details</span>
                    </button>
                  </div>
                </div>

                {/* Book Status, Progression & Access Controls */}
                <div className="pt-4 border-t border-hairline grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
                  <div>
                    <label className="block text-[11px] text-muted mb-1">Visibility status</label>
                    <select
                      aria-label="Book visibility status"
                      disabled={busyId === activeEntry.book.id}
                      value={activeEntry.book.status}
                      onChange={(e) =>
                        handleQuickPatch(
                          activeEntry.book.id,
                          { status: e.target.value as PublicationStatus },
                          'Book visibility updated',
                        )
                      }
                      className="w-full px-3 py-2 rounded-md bg-canvas border border-hairline text-ink"
                    >
                      <option value="draft">Draft</option>
                      <option value="published">Published</option>
                      <option value="unlisted">Unlisted</option>
                      <option value="archived">Archived</option>
                    </select>
                  </div>

                  <div>
                    <label className="block text-[11px] text-muted mb-1">Book progress</label>
                    <select
                      aria-label="Book progression state"
                      disabled={busyId === activeEntry.book.id}
                      value={activeEntry.book.bookState ?? 'ongoing'}
                      onChange={(e) =>
                        handleQuickPatch(
                          activeEntry.book.id,
                          { bookState: e.target.value === 'completed' ? 'completed' : 'ongoing' },
                          'Book progression updated',
                        )
                      }
                      className="w-full px-3 py-2 rounded-md bg-canvas border border-hairline text-ink"
                    >
                      <option value="ongoing">Ongoing</option>
                      <option value="completed">Completed</option>
                    </select>
                  </div>

                  <div>
                    <label className="block text-[11px] text-muted mb-1">Access &amp; pricing</label>
                    <select
                      aria-label="Book access setting"
                      disabled={busyId === activeEntry.book.id}
                      value={activeEntry.book.accessTier}
                      onChange={(e) => {
                        const nextTier = e.target.value === 'paid' ? 'paid' : 'free';
                        if (nextTier === 'free') {
                          handleQuickPatch(
                            activeEntry.book.id,
                            { accessTier: 'free' },
                            'Book set to free access',
                          );
                        } else {
                          const market = markets.find((m) => m.currency === bookCurrencyInput);
                          const minorUnits = market?.minorUnits ?? (bookCurrencyInput === 'RWF' ? 0 : 2);
                          const priceMinor =
                            activeEntry.book.priceMinor ??
                            (toMinorUnits(bookPriceMajorInput, minorUnits) ||
                              market?.minTransactionMinor ||
                              10000);
                          handleQuickPatch(
                            activeEntry.book.id,
                            {
                              accessTier: 'paid',
                              currency: bookCurrencyInput,
                              priceMinor,
                            },
                            'Book set to paid edition',
                          );
                        }
                      }}
                      className="w-full px-3 py-2 rounded-md bg-canvas border border-hairline text-ink"
                    >
                      <option value="free">Free to read</option>
                      <option value="paid">
                        Paid edition
                        {activeEntry.book.priceLabel ? ` (${activeEntry.book.priceLabel})` : ''}
                      </option>
                    </select>
                  </div>
                </div>

                {activeEntry.book.accessTier === 'paid' && (
                  <div className="pt-3 border-t border-hairline flex flex-col sm:flex-row sm:items-end justify-between gap-3 text-xs">
                    <div className="flex flex-wrap items-end gap-2.5">
                      <div>
                        <label className="block text-[11px] text-muted mb-1">Currency</label>
                        <select
                          value={bookCurrencyInput}
                          onChange={(e) => setBookCurrencyInput(e.target.value)}
                          className="px-2.5 py-1.5 rounded-md bg-canvas border border-hairline text-ink"
                        >
                          {(markets.length > 0
                            ? markets
                            : [
                                { currency: 'NGN', countryName: 'Nigeria', enabled: true, providerAvailability: 'supported' as const },
                                { currency: 'GHS', countryName: 'Ghana', enabled: true, providerAvailability: 'limited' as const },
                                { currency: 'KES', countryName: 'Kenya', enabled: true, providerAvailability: 'limited' as const },
                                { currency: 'RWF', countryName: 'Rwanda', enabled: false, providerAvailability: 'requires_additional_provider' as const },
                              ]
                          ).map((m) => {
                            const unavailable = !m.enabled || m.providerAvailability === 'requires_additional_provider';
                            return (
                              <option key={m.currency} value={m.currency} disabled={unavailable}>
                                {m.currency}{unavailable ? ' (Unavailable)' : ''}
                              </option>
                            );
                          })}
                        </select>
                      </div>
                      <div>
                        <label className="block text-[11px] text-muted mb-1">
                          Book unlock price ({bookCurrencyInput})
                        </label>
                        <input
                          type="number"
                          min={1}
                          step={bookCurrencyInput === 'RWF' ? '1' : '0.01'}
                          value={bookPriceMajorInput}
                          onChange={(e) => setBookPriceMajorInput(e.target.value)}
                          className="w-36 px-2.5 py-1.5 rounded-md bg-canvas border border-hairline font-mono text-ink"
                        />
                      </div>
                      <button
                        type="button"
                        disabled={busyId === activeEntry.book.id}
                        onClick={() => {
                          const market = markets.find((m) => m.currency === bookCurrencyInput);
                          const minorUnits = market?.minorUnits ?? (bookCurrencyInput === 'RWF' ? 0 : 2);
                          const priceMinor = toMinorUnits(bookPriceMajorInput, minorUnits);
                          if (priceMinor <= 0) {
                            showToast('Enter a valid price.');
                            return;
                          }
                          handleQuickPatch(
                            activeEntry.book.id,
                            {
                              accessTier: 'paid',
                              currency: bookCurrencyInput,
                              priceMinor,
                            },
                            `Book price updated to ${formatMoneyMinor(priceMinor, bookCurrencyInput, minorUnits)}`,
                          );
                        }}
                        className="px-3 py-1.5 rounded-md bg-cta text-cta-fg font-semibold hover:opacity-90 disabled:opacity-50 cursor-pointer"
                      >
                        Save price
                      </button>
                    </div>
                    <p className="text-[11px] text-muted">
                      Purchasing this book grants permanent access to all chapters.
                    </p>
                  </div>
                )}
              </div>

              {/* Chapters List & Reordering */}
              <div className="space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h3 className="text-sm font-semibold text-ink">
                      Chapters ({activeEntry.chapters.length})
                    </h3>
                    <p className="text-xs text-muted">
                      Reorder chapters with the arrow controls, edit content, or manage individual
                      chapter status and access.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setChapterTitle(`Chapter ${activeEntry.chapters.length + 1}: `);
                      setChapterAccessTier(activeEntry.book.accessTier);
                      const inheritedCurrency = activeEntry.book.currency ?? 'NGN';
                      setChapterCurrency(inheritedCurrency);
                      const m = markets.find((item) => item.currency === inheritedCurrency);
                      if (m) {
                        setChapterPriceMajor(toMajorString(m.minTransactionMinor * 2, m.minorUnits));
                      }
                      setShowAddChapter((v) => !v);
                    }}
                    className="px-3.5 py-2 rounded-lg border border-border-strong text-xs font-semibold text-ink hover:bg-subtle inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Add Chapter</span>
                  </button>
                </div>

                {showAddChapter && (
                  <form
                    onSubmit={(e) => handleCreateChapter(e, true)}
                    className="p-4 rounded-xl bg-card border border-border-strong space-y-3"
                  >
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                      <div className="sm:col-span-2">
                        <label className="block text-xs font-medium text-ink mb-1">
                          Chapter {activeEntry.chapters.length + 1} title
                        </label>
                        <input
                          type="text"
                          value={chapterTitle}
                          onChange={(e) => setChapterTitle(e.target.value)}
                          placeholder={`Chapter ${activeEntry.chapters.length + 1}`}
                          className="w-full px-3 py-2 rounded-lg bg-canvas border border-hairline text-sm text-ink focus:border-ink"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-medium text-ink mb-1">
                          Chapter access
                        </label>
                        <select
                          value={chapterAccessTier}
                          onChange={(e) =>
                            setChapterAccessTier(e.target.value === 'paid' ? 'paid' : 'free')
                          }
                          className="w-full px-3 py-2 rounded-lg bg-canvas border border-hairline text-xs text-ink"
                        >
                          <option value="free">Free</option>
                          <option value="paid">Paid chapter</option>
                        </select>
                      </div>
                    </div>

                    {chapterAccessTier === 'paid' && (
                      <div className="p-3 rounded-lg bg-elevated border border-hairline grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                        <div>
                          <label className="block text-[11px] font-medium text-ink mb-1">
                            Currency
                          </label>
                          <select
                            value={chapterCurrency}
                            onChange={(e) => setChapterCurrency(e.target.value)}
                            className="w-full px-2.5 py-1.5 rounded-md bg-canvas border border-hairline text-ink"
                          >
                            {(markets.length > 0
                              ? markets
                              : [
                                  { currency: 'NGN', countryName: 'Nigeria', enabled: true, providerAvailability: 'supported' as const },
                                  { currency: 'GHS', countryName: 'Ghana', enabled: true, providerAvailability: 'limited' as const },
                                  { currency: 'KES', countryName: 'Kenya', enabled: true, providerAvailability: 'limited' as const },
                                  { currency: 'RWF', countryName: 'Rwanda', enabled: false, providerAvailability: 'requires_additional_provider' as const },
                                ]
                            ).map((m) => {
                              const unavailable = !m.enabled || m.providerAvailability === 'requires_additional_provider';
                              return (
                                <option key={m.currency} value={m.currency} disabled={unavailable}>
                                  {m.countryName} ({m.currency})
                                  {unavailable ? ' — Requires additional provider' : ''}
                                </option>
                              );
                            })}
                          </select>
                        </div>
                        <div>
                          <label className="block text-[11px] font-medium text-ink mb-1">
                            Chapter price ({chapterCurrency})
                          </label>
                          <input
                            type="number"
                            min={1}
                            step={chapterCurrency === 'RWF' ? '1' : '0.01'}
                            value={chapterPriceMajor}
                            onChange={(e) => setChapterPriceMajor(e.target.value)}
                            className="w-full px-2.5 py-1.5 rounded-md bg-canvas border border-hairline font-mono text-ink"
                          />
                        </div>
                      </div>
                    )}
                    <div className="flex flex-wrap items-center justify-end gap-2">
                      <button
                        type="button"
                        onClick={() => setShowAddChapter(false)}
                        className="px-3 py-1.5 rounded-md text-xs text-secondary hover:text-ink cursor-pointer"
                      >
                        Cancel
                      </button>
                      <button
                        type="button"
                        disabled={creatingChapter}
                        onClick={(e) => handleCreateChapter(e, false)}
                        className="px-3.5 py-1.5 rounded-md border border-hairline text-xs font-medium text-ink hover:bg-subtle disabled:opacity-50 cursor-pointer"
                      >
                        Save draft here
                      </button>
                      <button
                        type="submit"
                        disabled={creatingChapter}
                        className="px-3.5 py-1.5 rounded-md bg-cta text-cta-fg text-xs font-semibold hover:opacity-90 disabled:opacity-50 cursor-pointer"
                      >
                        {creatingChapter ? 'Adding...' : 'Create & open editor'}
                      </button>
                    </div>
                  </form>
                )}

                {activeEntry.chapters.length === 0 ? (
                  <div className="p-8 rounded-xl bg-card border border-hairline text-center space-y-2.5">
                    <BookOpen className="w-5 h-5 text-muted mx-auto" />
                    <div className="text-sm font-medium text-ink">No chapters added yet</div>
                    <p className="text-xs text-secondary max-w-sm mx-auto">
                      Add your first chapter to start building the table of contents for{' '}
                      {activeEntry.book.title}.
                    </p>
                  </div>
                ) : (
                  <div className="divide-y divide-hairline border-y border-hairline">
                    {activeEntry.chapters.map((chapter, idx) => {
                      const isBusy = busyId === chapter.id;
                      return (
                        <div
                          key={chapter.id}
                          className="py-4 flex flex-col md:flex-row md:items-center justify-between gap-4"
                        >
                          <div className="flex items-start gap-3 min-w-0">
                            <div className="flex flex-col items-center gap-0.5 pt-0.5 shrink-0">
                              <button
                                type="button"
                                disabled={idx === 0 || isBusy}
                                onClick={() => handleMoveChapter(idx, -1)}
                                aria-label={`Move ${chapter.title} up`}
                                className="p-1 rounded text-muted hover:text-ink hover:bg-subtle disabled:opacity-30 cursor-pointer"
                              >
                                <ArrowUp className="w-3.5 h-3.5" />
                              </button>
                              <span className="font-mono text-[11px] font-semibold text-secondary tabular-nums">
                                {chapter.chapterNumber ?? idx + 1}
                              </span>
                              <button
                                type="button"
                                disabled={idx === activeEntry.chapters.length - 1 || isBusy}
                                onClick={() => handleMoveChapter(idx, 1)}
                                aria-label={`Move ${chapter.title} down`}
                                className="p-1 rounded text-muted hover:text-ink hover:bg-subtle disabled:opacity-30 cursor-pointer"
                              >
                                <ArrowDown className="w-3.5 h-3.5" />
                              </button>
                            </div>

                            <div className="min-w-0">
                              <button
                                type="button"
                                onClick={() => navigate('write', chapter.id)}
                                className="text-left font-serif text-base font-semibold text-ink hover:text-secondary cursor-pointer block truncate max-w-full"
                              >
                                {chapter.title}
                              </button>
                              <div className="mt-1 text-xs text-muted flex flex-wrap items-center gap-x-2 tabular-nums">
                                <span>{chapter.wordCount.toLocaleString()} words</span>
                                <span aria-hidden="true">·</span>
                                <span>{chapter.readTimeMinutes} min read</span>
                                <span aria-hidden="true">·</span>
                                <span>{chapter.viewsCount.toLocaleString()} views</span>
                                <span aria-hidden="true">·</span>
                                <span
                                  className={
                                    chapter.accessTier === 'paid'
                                      ? 'font-mono font-semibold text-apricot-ink'
                                      : ''
                                  }
                                >
                                  {chapter.accessTier === 'paid'
                                    ? chapter.priceLabel || 'Paid'
                                    : 'Free'}
                                </span>
                                <span aria-hidden="true">·</span>
                                <span>Updated {chapter.updatedAt}</span>
                              </div>
                            </div>
                          </div>

                          <div className="flex flex-wrap items-center gap-2 shrink-0">
                            <select
                              aria-label={`Status for ${chapter.title}`}
                              disabled={isBusy}
                              value={chapter.status}
                              onChange={(e) =>
                                handleQuickPatch(
                                  chapter.id,
                                  { status: e.target.value as PublicationStatus },
                                  `Chapter status set to ${e.target.value}`,
                                )
                              }
                              className="px-2.5 py-1.5 rounded-md bg-canvas border border-hairline text-xs text-ink"
                            >
                              <option value="draft">Draft</option>
                              <option value="published">Published</option>
                              <option value="unlisted">Unlisted</option>
                              <option value="archived">Archived</option>
                            </select>

                            <select
                              aria-label={`Access for ${chapter.title}`}
                              disabled={isBusy}
                              value={chapter.accessTier}
                              onChange={(e) => {
                                const nextTier = e.target.value === 'paid' ? 'paid' : 'free';
                                if (nextTier === 'free') {
                                  handleQuickPatch(
                                    chapter.id,
                                    { accessTier: 'free' },
                                    'Chapter set to free',
                                  );
                                } else {
                                  const curr = chapter.currency ?? activeEntry.book.currency ?? 'NGN';
                                  const m = markets.find((item) => item.currency === curr);
                                  handleQuickPatch(
                                    chapter.id,
                                    {
                                      accessTier: 'paid',
                                      currency: curr,
                                      priceMinor: chapter.priceMinor ?? m?.minTransactionMinor ?? 10000,
                                    },
                                    'Chapter set to paid — adjust price in editor anytime',
                                  );
                                }
                              }}
                              className="px-2.5 py-1.5 rounded-md bg-canvas border border-hairline text-xs text-ink"
                            >
                              <option value="free">Free</option>
                              <option value="paid">
                                Paid{chapter.priceLabel ? ` (${chapter.priceLabel})` : ''}
                              </option>
                            </select>

                            <button
                              type="button"
                              onClick={() => navigate('write', chapter.id)}
                              className="px-3 py-1.5 rounded-md border border-hairline text-xs font-medium text-ink hover:bg-subtle cursor-pointer"
                            >
                              Edit
                            </button>

                            <button
                              type="button"
                              onClick={() => openPublication(chapter.slug)}
                              aria-label={`Preview ${chapter.title}`}
                              className="p-1.5 rounded-md text-secondary hover:text-ink hover:bg-subtle cursor-pointer"
                            >
                              <Eye className="w-4 h-4" />
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </section>
          )}
        </div>
      )}
    </AppShell>
  );
}
