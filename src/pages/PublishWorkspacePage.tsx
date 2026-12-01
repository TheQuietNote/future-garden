import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Bold,
  Check,
  ExternalLink,
  Eye,
  Heading2,
  Image as ImageIcon,
  ImagePlus,
  Italic,
  Link2,
  List,
  ListOrdered,
  Minus,
  PenLine,
  Plus,
  Quote,
  Trash2,
} from 'lucide-react';
import { AppShell } from '../components/AppShell';
import { CoverVisual } from '../components/CoverVisual';
import { MarkdownBody } from '../components/MarkdownBody';
import { usePlatform } from '../context/PlatformContext';
import { apiRequest } from '../lib/api';
import {
  AccessTier,
  BookState,
  CommissionSettingItem,
  CountryPaymentConfigItem,
  CoverTheme,
  CURATED_COVERS,
  formatMoneyMinor,
  GENRE_LIST,
  PUBLICATION_LANGUAGES,
  Publication,
  PublicationFormat,
  PublicationStatus,
} from '../types/domain';

interface PublishWorkspacePageProps {
  targetId?: string;
}

const FORMAT_OPTIONS: { id: PublicationFormat; label: string }[] = [
  { id: 'essay', label: 'Essay' },
  { id: 'article', label: 'Article' },
  { id: 'blog', label: 'Blog Post' },
  { id: 'book', label: 'Book' },
  { id: 'series', label: 'Serialized Story' },
  { id: 'chapter', label: 'Chapter' },
  { id: 'poetry', label: 'Poetry' },
  { id: 'post', label: 'Standalone Post' },
];

const STATUS_OPTIONS: { id: PublicationStatus; label: string }[] = [
  { id: 'draft', label: 'Draft' },
  { id: 'published', label: 'Published' },
  { id: 'unlisted', label: 'Unlisted' },
  { id: 'archived', label: 'Archived' },
];

const COVER_THEMES: { id: CoverTheme; label: string; swatch: string }[] = [
  { id: 'teal', label: 'Deep Teal', swatch: 'bg-[#183B35]' },
  { id: 'mint', label: 'Fresh Mint', swatch: 'bg-[#B8F0C8]' },
  { id: 'violet', label: 'Digital Violet', swatch: 'bg-[#A58AF2]' },
  { id: 'apricot', label: 'Apricot', swatch: 'bg-[#FFB45F]' },
  { id: 'forest', label: 'Forest Teal', swatch: 'bg-[#355C52]' },
];

const PRESET_COVERS = [
  { label: 'Typographic only', url: '' },
  { label: 'Courtyard Architecture', url: CURATED_COVERS.leadLagosArchitecture },
  { label: 'Salt Horizon Print', url: CURATED_COVERS.coverSaltMeridian },
  { label: 'Electric Rain Art', url: CURATED_COVERS.coverElectricRain },
  { label: 'Coastal Rail Window', url: CURATED_COVERS.coverTransitEssay },
];

function countWords(text: string): number {
  const trimmed = text.trim();
  if (!trimmed) return 0;
  return trimmed.split(/\s+/).length;
}

export function PublishWorkspacePage({ targetId }: PublishWorkspacePageProps) {
  const {
    currentUser,
    authLoading,
    publications: publicCatalogue,
    openPublication,
    navigate,
    readingPrefs,
    uploadImage,
    refreshDiscover,
    showToast,
  } = usePlatform();

  const [myPublications, setMyPublications] = useState<Publication[]>([]);
  const [loadingWorks, setLoadingWorks] = useState(true);

  // Active editor state (activeId === null means a brand-new unsaved draft)
  const [activeId, setActiveId] = useState<string | null>(null);
  const [activeSlug, setActiveSlug] = useState<string | null>(null);
  const [title, setTitle] = useState('');
  const [subtitle, setSubtitle] = useState('');
  const [content, setContent] = useState('');
  const [format, setFormat] = useState<PublicationFormat>('essay');
  const [status, setStatus] = useState<PublicationStatus>('draft');
  const [bookState, setBookState] = useState<BookState>('ongoing');
  const [parentBookId, setParentBookId] = useState('');
  const [chapterNumber, setChapterNumber] = useState<number>(1);
  const [compiledEssayIds, setCompiledEssayIds] = useState<string[]>([]);
  const [coverImage, setCoverImage] = useState('');
  const [coverTheme, setCoverTheme] = useState<CoverTheme>('teal');
  const [selectedGenres, setSelectedGenres] = useState<string[]>(['Essays & Culture']);
  const [tagsInput, setTagsInput] = useState('');
  const [language, setLanguage] = useState<string>('en');

  // Phase 5 Monetization & Book Token Pricing state
  const [accessTier, setAccessTier] = useState<AccessTier>('free');
  const [tokenPriceInput, setTokenPriceInput] = useState<string>('10');
  const [currency, setCurrency] = useState<string>('NGN');
  const [freePreviewPercent, setFreePreviewPercent] = useState<number>(25);
  const [freePreviewText, setFreePreviewText] = useState<string>('');
  const [markets, setMarkets] = useState<CountryPaymentConfigItem[]>([]);
  const [activeCommission, setActiveCommission] = useState<CommissionSettingItem | null>(null);

  const [isPreview, setIsPreview] = useState(false);
  const [autosaveStatus, setAutosaveStatus] = useState('Ready');
  const [isDirty, setIsDirty] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [uploadingMedia, setUploadingMedia] = useState(false);
  const [confirmingDelete, setConfirmingDelete] = useState(false);

  // Link insertion popover state
  const [showLinkBox, setShowLinkBox] = useState(false);
  const [linkLabel, setLinkLabel] = useState('');
  const [linkUrl, setLinkUrl] = useState('https://');

  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const coverInputRef = useRef<HTMLInputElement | null>(null);
  const inlineImageInputRef = useRef<HTMLInputElement | null>(null);
  const initializedRef = useRef(false);

  useEffect(() => {
    apiRequest<{
      markets: CountryPaymentConfigItem[];
      commission: CommissionSettingItem;
    }>('/api/monetization/config')
      .then((res) => {
        setMarkets(res.markets);
        setActiveCommission(res.commission);
      })
      .catch(() => {});
  }, []);

  const selectedMarket = useMemo(
    () =>
      markets.find((m) => m.currency === currency) ??
      markets.find((m) => m.enabled) ??
      markets[0] ?? {
        countryCode: 'NG',
        countryName: 'Nigeria',
        currency: 'NGN',
        currencySymbol: '₦',
        minorUnits: 2,
        providerCode: 'paystack',
        providerAvailability: 'supported' as const,
        availabilityReason: 'Generally available on Paystack Nigeria.',
        enabled: true,
        paymentMethods: ['card', 'bank_transfer', 'ussd', 'bank'],
        payoutMethods: ['bank_transfer'],
        minTransactionMinor: 10000,
        maxTransactionMinor: 50000000,
        minPayoutMinor: 500000,
        settlementSchedule: '7-day clearing hold · manual admin payout review',
        estimatedProcessingFeeBps: 150,
        processingFeeFixedMinor: 0,
        taxRateBps: 0,
        payoutsEnabled: true,
        walletFundingEnabled: true,
        tokenPurchasesEnabled: true,
        walletMaxBalanceMinor: 25000000,
        walletTopupPresetsMinor: [50000, 100000, 250000, 500000],
        tokenUnitPriceMinor: 5000,
        customTokenPurchaseEnabled: true,
        minTokenPurchase: 5,
        maxTokenPurchase: 2000,
        notes: '',
      },
    [currency, markets],
  );

  const parsedTokenPrice = useMemo(() => {
    if (accessTier !== 'paid') return null;
    const qty = Math.floor(Number(tokenPriceInput));
    if (!Number.isFinite(qty) || qty <= 0) return 0;
    return qty;
  }, [accessTier, tokenPriceInput]);

  const computedPriceMinor = useMemo(() => {
    if (accessTier !== 'paid' || !parsedTokenPrice || parsedTokenPrice <= 0) return null;
    return parsedTokenPrice * (selectedMarket.tokenUnitPriceMinor ?? 5000);
  }, [accessTier, parsedTokenPrice, selectedMarket.tokenUnitPriceMinor]);

  const resetToBlank = useCallback(() => {
    setActiveId(null);
    setActiveSlug(null);
    setTitle('');
    setSubtitle('');
    setContent('');
    setFormat('essay');
    setStatus('draft');
    setBookState('ongoing');
    setParentBookId('');
    setChapterNumber(1);
    setCompiledEssayIds([]);
    setCoverImage('');
    setCoverTheme('teal');
    setSelectedGenres(['Essays & Culture']);
    setTagsInput('');
    setLanguage('en');
    setAccessTier('free');
    setTokenPriceInput('10');
    setCurrency('NGN');
    setFreePreviewPercent(25);
    setFreePreviewText('');
    setIsPreview(false);
    setIsDirty(false);
    setConfirmingDelete(false);
    setAutosaveStatus('New draft');
  }, []);

  const loadIntoEditor = useCallback((pub: Publication) => {
    setActiveId(pub.id);
    setActiveSlug(pub.slug);
    setTitle(pub.title);
    setSubtitle(pub.subtitle ?? '');
    setContent(pub.content);
    setFormat(pub.format);
    setStatus(pub.status);
    setBookState(pub.bookState ?? 'ongoing');
    setParentBookId(pub.parentBookId ?? '');
    setChapterNumber(pub.chapterNumber ?? 1);
    setCompiledEssayIds(pub.compiledFromEssayIds ?? []);
    setCoverImage(pub.coverImage ?? '');
    setCoverTheme(pub.coverTheme);
    setSelectedGenres(pub.genres.length > 0 ? pub.genres : ['Essays & Culture']);
    setTagsInput(pub.tags.join(', '));
    setLanguage(pub.language || 'en');
    setAccessTier(pub.accessTier === 'paid' ? 'paid' : 'free');
    const pubCurr = (pub.currency || 'NGN').toUpperCase();
    setCurrency(pubCurr);
    if (pub.tokenPrice && pub.tokenPrice > 0) {
      setTokenPriceInput(String(pub.tokenPrice));
    } else if (pub.priceMinor && pub.priceMinor > 0) {
      const approxUnit = pubCurr === 'GHS' ? 80 : pubCurr === 'KES' ? 650 : pubCurr === 'RWF' ? 60 : 5000;
      setTokenPriceInput(String(Math.max(1, Math.round(pub.priceMinor / approxUnit))));
    } else {
      setTokenPriceInput(pub.format === 'book' || pub.format === 'series' ? '25' : '10');
    }
    setFreePreviewPercent(pub.freePreviewPercent ?? 25);
    setFreePreviewText(pub.freePreviewText ?? '');
    setIsPreview(false);
    setIsDirty(false);
    setConfirmingDelete(false);
    setAutosaveStatus(pub.status === 'published' ? 'Published' : 'Saved');
  }, []);

  const fetchMyWorks = useCallback(async () => {
    if (!currentUser) {
      setMyPublications([]);
      setLoadingWorks(false);
      return;
    }
    setLoadingWorks(true);
    try {
      const data = await apiRequest<{ publications: Publication[] }>(
        '/api/publications?feed=mine',
        { requireToken: true },
      );
      setMyPublications(data.publications);

      if (!initializedRef.current) {
        initializedRef.current = true;
        if (targetId === 'new') {
          resetToBlank();
        } else if (targetId) {
          const match = data.publications.find((p) => p.id === targetId || p.slug === targetId);
          if (match) loadIntoEditor(match);
          else resetToBlank();
        } else {
          const firstDraft =
            data.publications.find((p) => p.status === 'draft') ?? data.publications[0];
          if (firstDraft) loadIntoEditor(firstDraft);
          else resetToBlank();
        }
      }
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Unable to load your drafts.');
    } finally {
      setLoadingWorks(false);
    }
  }, [currentUser, loadIntoEditor, resetToBlank, showToast, targetId]);

  useEffect(() => {
    if (!authLoading) {
      fetchMyWorks();
    }
  }, [authLoading, fetchMyWorks]);

  useEffect(() => {
    if (!initializedRef.current) return;
    if (targetId === 'new') {
      resetToBlank();
    } else if (targetId) {
      const match = myPublications.find((p) => p.id === targetId || p.slug === targetId);
      if (match && match.id !== activeId) {
        loadIntoEditor(match);
      }
    }
  }, [targetId, myPublications, activeId, loadIntoEditor, resetToBlank]);

  const availableBooks = useMemo(
    () =>
      myPublications.filter(
        (p) => (p.format === 'book' || p.format === 'series') && p.id !== activeId,
      ),
    [activeId, myPublications],
  );

  const compilableEssays = useMemo(() => {
    const combined = [...myPublications, ...publicCatalogue];
    const seen = new Set<string>();
    return combined.filter((p) => {
      if (seen.has(p.id) || p.id === activeId) return false;
      seen.add(p.id);
      return (
        p.status === 'published' &&
        (p.format === 'essay' || p.format === 'article' || p.format === 'blog' || p.format === 'post')
      );
    });
  }, [activeId, myPublications, publicCatalogue]);

  const persistCurrent = useCallback(
    async (overrideStatus?: PublicationStatus, explicitToast?: string): Promise<Publication | null> => {
      if (!currentUser) return null;
      const nextStatus = overrideStatus ?? status;
      const parsedTags = tagsInput
        .split(',')
        .map((t) => t.trim().toLowerCase())
        .filter(Boolean);

      const payload = {
        title: title.trim() || 'Untitled Draft',
        subtitle: subtitle.trim() || undefined,
        content,
        format,
        status: nextStatus,
        bookState: format === 'book' || format === 'series' ? bookState : null,
        accessTier,
        tokenPrice: accessTier === 'paid' ? parsedTokenPrice : null,
        currency: accessTier === 'paid' ? currency : null,
        priceMinor: accessTier === 'paid' ? computedPriceMinor : null,
        freePreviewPercent,
        freePreviewText: accessTier === 'paid' && freePreviewText.trim() ? freePreviewText.trim() : null,
        coverImage: coverImage || null,
        coverTheme,
        parentBookId: format === 'chapter' && parentBookId ? parentBookId : null,
        chapterNumber: format === 'chapter' ? chapterNumber : null,
        compiledFromEssayIds:
          format === 'book' || format === 'series' ? compiledEssayIds : [],
        genres: selectedGenres.length > 0 ? selectedGenres : ['Essays & Culture'],
        tags: parsedTags,
        language,
      };

      setIsSaving(true);
      setAutosaveStatus(overrideStatus === 'published' ? 'Publishing...' : 'Saving...');
      try {
        const endpoint = activeId
          ? `/api/publications/${encodeURIComponent(activeId)}`
          : '/api/publications';
        const method = activeId ? 'PUT' : 'POST';

        const data = await apiRequest<{ publication: Publication }>(endpoint, {
          method,
          body: payload,
          requireToken: true,
        });

        const saved = data.publication;
        setActiveId(saved.id);
        setActiveSlug(saved.slug);
        setStatus(saved.status);
        setIsDirty(false);

        setMyPublications((prev) => {
          const exists = prev.some((p) => p.id === saved.id);
          if (exists) {
            return prev.map((p) => (p.id === saved.id ? saved : p));
          }
          return [saved, ...prev];
        });

        const timeStr = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
        setAutosaveStatus(
          saved.status === 'published' ? `Published · ${timeStr}` : `Autosaved ${timeStr}`,
        );

        if (explicitToast) {
          showToast(explicitToast);
        }
        if (saved.status === 'published' || overrideStatus) {
          refreshDiscover().catch(() => {});
        }
        return saved;
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Save failed.';
        setAutosaveStatus('Save error');
        showToast(msg);
        return null;
      } finally {
        setIsSaving(false);
      }
    },
    [
      accessTier,
      activeId,
      bookState,
      chapterNumber,
      compiledEssayIds,
      computedPriceMinor,
      content,
      coverImage,
      coverTheme,
      currency,
      currentUser,
      format,
      freePreviewPercent,
      freePreviewText,
      language,
      parentBookId,
      parsedTokenPrice,
      refreshDiscover,
      selectedGenres,
      showToast,
      status,
      subtitle,
      tagsInput,
      title,
    ],
  );

  // Debounced server autosave to PostgreSQL
  useEffect(() => {
    if (!currentUser || !isDirty || isSaving) return;
    if (!title.trim() && !content.trim()) return;

    setAutosaveStatus('Unsaved changes...');
    const timer = window.setTimeout(() => {
      persistCurrent();
    }, 1100);

    return () => window.clearTimeout(timer);
  }, [currentUser, isDirty, isSaving, title, content, persistCurrent]);

  const markDirty = () => setIsDirty(true);

  const insertFormatting = (prefix: string, suffix = '', placeholder = 'text') => {
    const el = textareaRef.current;
    if (!el) {
      setContent((prev) => `${prev}${prev ? '\n\n' : ''}${prefix}${placeholder}${suffix}`);
      markDirty();
      return;
    }
    const start = el.selectionStart;
    const end = el.selectionEnd;
    const selected = content.slice(start, end) || placeholder;
    const next = `${content.slice(0, start)}${prefix}${selected}${suffix}${content.slice(end)}`;
    setContent(next);
    markDirty();
    window.requestAnimationFrame(() => {
      el.focus();
      el.setSelectionRange(start + prefix.length, start + prefix.length + selected.length);
    });
  };

  const handleInsertLink = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanUrl = linkUrl.trim();
    if (!/^https?:\/\//i.test(cleanUrl)) {
      showToast('Links must begin with https:// or http://');
      return;
    }
    const label = linkLabel.trim() || cleanUrl;
    insertFormatting(`[${label}](`, ')', cleanUrl);
    setShowLinkBox(false);
    setLinkLabel('');
    setLinkUrl('https://');
  };

  const handleUploadCover = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadingMedia(true);
    try {
      const url = await uploadImage(file);
      setCoverImage(url);
      markDirty();
      showToast('Cover image uploaded');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Cover upload failed.');
    } finally {
      setUploadingMedia(false);
      e.target.value = '';
    }
  };

  const handleUploadInlineImage = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadingMedia(true);
    try {
      const url = await uploadImage(file);
      const caption = file.name.replace(/\.[^.]+$/, '').replace(/[-_]+/g, ' ');
      insertFormatting(`\n![${caption}](`, ')\n', url);
      showToast('Image inserted into draft');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Image upload failed.');
    } finally {
      setUploadingMedia(false);
      e.target.value = '';
    }
  };

  const handleToggleGenre = (genre: string) => {
    setSelectedGenres((prev) => {
      if (prev.includes(genre)) {
        return prev.length > 1 ? prev.filter((g) => g !== genre) : prev;
      }
      return [...prev, genre].slice(0, 3);
    });
    markDirty();
  };

  const handleToggleCompiledEssay = (essayId: string) => {
    setCompiledEssayIds((prev) =>
      prev.includes(essayId) ? prev.filter((id) => id !== essayId) : [...prev, essayId],
    );
    markDirty();
  };

  const handlePublish = async () => {
    if (!title.trim()) {
      showToast('Add a title before publishing');
      return;
    }
    if (!content.trim()) {
      showToast('Write some content before publishing');
      return;
    }
    if (accessTier === 'paid') {
      if (!parsedTokenPrice || parsedTokenPrice < 1) {
        showToast('Set a Book Token price of at least 1 token for paid content.');
        return;
      }
      if (parsedTokenPrice > 50000) {
        showToast('Book Token price cannot exceed 50,000 tokens.');
        return;
      }
    }
    await persistCurrent('published', `Published "${title.trim()}"`);
  };

  const handleSaveDraftExplicit = async () => {
    await persistCurrent('draft', 'Saved to Drafts');
  };

  const handleDeleteCurrent = async () => {
    if (!activeId) {
      resetToBlank();
      return;
    }
    if (!confirmingDelete) {
      setConfirmingDelete(true);
      return;
    }
    try {
      await apiRequest(`/api/publications/${encodeURIComponent(activeId)}`, {
        method: 'DELETE',
        requireToken: true,
      });
      const remaining = myPublications.filter((p) => p.id !== activeId);
      setMyPublications(remaining);
      showToast('Publication deleted');
      refreshDiscover().catch(() => {});
      if (remaining[0]) loadIntoEditor(remaining[0]);
      else resetToBlank();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Unable to delete publication.');
    }
  };

  if (!authLoading && !currentUser) {
    return (
      <AppShell>
        <section className="py-16 max-w-md mx-auto text-center space-y-4">
          <div className="w-11 h-11 rounded-full bg-elevated border border-hairline mx-auto flex items-center justify-center text-ink">
            <PenLine className="w-5 h-5" />
          </div>
          <h1 className="font-serif text-2xl font-semibold text-ink">Publishing Workspace</h1>
          <p className="text-sm text-secondary leading-relaxed">
            Sign in to write essays, books, chapters, poetry, and blog posts with persistent autosaved drafts.
          </p>
          <button
            type="button"
            onClick={() => navigate('auth')}
            className="px-5 py-2.5 rounded-md bg-cta text-cta-fg text-sm font-semibold hover:opacity-90 transition-opacity cursor-pointer"
          >
            Sign in to start writing
          </button>
        </section>
      </AppShell>
    );
  }

  const wordCount = countWords(content);

  return (
    <AppShell fullWidthContent>
      <div className="max-w-[1260px] mx-auto px-4 sm:px-6 lg:px-8 py-6">
        {/* Workspace Header */}
        <header className="pb-5 border-b border-hairline flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h1 className="font-serif text-2xl sm:text-3xl font-semibold text-ink tracking-tight">
              Publishing Workspace
            </h1>
            <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-muted tabular-nums">
              <span className="font-mono text-secondary">{autosaveStatus}</span>
              <span aria-hidden="true">·</span>
              <span>{wordCount} words</span>
              <span aria-hidden="true">·</span>
              <span>{Math.max(1, Math.ceil(wordCount / 200))} min read</span>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setIsPreview((prev) => !prev)}
              className={`px-3.5 py-2 rounded-md border text-xs font-medium inline-flex items-center gap-1.5 transition-colors cursor-pointer ${
                isPreview
                  ? 'border-ink bg-highlight text-ink'
                  : 'border-hairline text-secondary hover:text-ink hover:border-border-strong'
              }`}
            >
              {isPreview ? <PenLine className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
              <span>{isPreview ? 'Return to editor' : 'Preview'}</span>
            </button>

            <button
              type="button"
              disabled={isSaving}
              onClick={handleSaveDraftExplicit}
              className="px-3.5 py-2 rounded-md border border-hairline text-xs font-medium text-ink hover:bg-subtle transition-colors cursor-pointer disabled:opacity-60"
            >
              Save draft
            </button>

            <button
              type="button"
              disabled={isSaving}
              onClick={handlePublish}
              className="px-4 py-2 rounded-md bg-cta text-cta-fg text-xs font-semibold inline-flex items-center gap-1.5 hover:opacity-90 transition-opacity cursor-pointer disabled:opacity-60"
            >
              <Check className="w-3.5 h-3.5" />
              <span>{status === 'published' ? 'Update published' : 'Publish'}</span>
            </button>

            {activeSlug && (status === 'published' || status === 'unlisted') && (
              <button
                type="button"
                onClick={() => openPublication(activeSlug)}
                className="px-3 py-2 text-xs font-medium text-secondary hover:text-ink inline-flex items-center gap-1 underline underline-offset-4 cursor-pointer"
              >
                <span>Read live</span>
                <ExternalLink className="w-3 h-3" />
              </button>
            )}
          </div>
        </header>

        <div className="mt-6 grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
          {/* Left Column: Drafts & Works List */}
          <aside className="lg:col-span-3 space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-xs font-semibold text-secondary">Your Works ({myPublications.length})</h2>
              <button
                type="button"
                onClick={resetToBlank}
                className="inline-flex items-center gap-1 text-xs font-semibold text-ink hover:text-secondary cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>New</span>
              </button>
            </div>

            {loadingWorks ? (
              <div className="space-y-2">
                {[1, 2, 3].map((i) => (
                  <div key={i} className="h-16 rounded-lg bg-elevated animate-pulse" />
                ))}
              </div>
            ) : myPublications.length === 0 ? (
              <div className="p-4 rounded-lg bg-elevated border border-hairline text-xs text-secondary leading-relaxed">
                Start typing your first piece on the right. Your draft saves automatically to your account.
              </div>
            ) : (
              <div className="space-y-1.5 max-h-[300px] lg:max-h-[620px] overflow-y-auto pr-1">
                {myPublications.map((pub) => {
                  const selected = pub.id === activeId;
                  return (
                    <button
                      key={pub.id}
                      type="button"
                      onClick={() => loadIntoEditor(pub)}
                      className={`w-full p-3 rounded-lg text-left border transition-colors cursor-pointer ${
                        selected
                          ? 'bg-highlight border-border-strong'
                          : 'bg-card border-hairline hover:border-border-strong'
                      }`}
                    >
                      <div className="font-serif text-sm font-semibold text-ink truncate">
                        {pub.title || 'Untitled Draft'}
                      </div>
                      <div className="mt-1 text-[11px] text-muted flex items-center gap-1.5 tabular-nums">
                        <span className="capitalize text-secondary font-medium">{pub.status}</span>
                        <span aria-hidden="true">·</span>
                        <span className="capitalize">{pub.format}</span>
                        <span aria-hidden="true">·</span>
                        <span>{pub.wordCount}w</span>
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </aside>

          {/* Center Column: Editor or Live Reading Preview */}
          <section className="lg:col-span-6">
            {isPreview ? (
              <div className="p-6 sm:p-10 rounded-xl bg-reading border border-hairline">
                <div className="text-xs font-medium text-secondary mb-3">
                  Reader Preview · <span className="capitalize">{format}</span> ·{' '}
                  {selectedGenres.join(', ')}
                </div>
                <h2 className="font-serif text-3xl sm:text-4xl font-semibold text-ink leading-tight">
                  {title || 'Untitled Publication'}
                </h2>
                {subtitle && (
                  <p className="mt-3 text-base text-secondary leading-relaxed">{subtitle}</p>
                )}
                {(coverImage || title) && (
                  <div className="my-6 overflow-hidden rounded-lg border border-hairline">
                    <CoverVisual
                      src={coverImage || undefined}
                      title={title || 'Untitled Publication'}
                      authorName={currentUser?.displayName ?? 'Author'}
                      format={format}
                      theme={coverTheme}
                      aspect="wide"
                      className="max-h-[300px] w-full"
                    />
                  </div>
                )}
                <div className="mt-6">
                  <MarkdownBody
                    content={content || 'Start writing to preview your publication typography.'}
                    format={format}
                    prefs={readingPrefs}
                    useDropCap={format === 'essay' || format === 'article' || format === 'chapter'}
                  />
                </div>
              </div>
            ) : (
              <div className="rounded-xl bg-card border border-hairline overflow-hidden">
                {/* Rich-Text Formatting Toolbar */}
                <div className="px-4 py-2.5 bg-elevated border-b border-hairline flex flex-wrap items-center gap-1">
                  <button
                    type="button"
                    onClick={() => insertFormatting('\n## ', '\n', 'Section heading')}
                    title="Section heading"
                    className="p-2 rounded-md text-secondary hover:text-ink hover:bg-subtle transition-colors cursor-pointer"
                  >
                    <Heading2 className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => insertFormatting('**', '**', 'bold phrase')}
                    title="Bold"
                    className="p-2 rounded-md text-secondary hover:text-ink hover:bg-subtle transition-colors cursor-pointer"
                  >
                    <Bold className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => insertFormatting('*', '*', 'italic emphasis')}
                    title="Italic"
                    className="p-2 rounded-md text-secondary hover:text-ink hover:bg-subtle transition-colors cursor-pointer"
                  >
                    <Italic className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => insertFormatting('\n- ', '\n- Second item\n', 'First item')}
                    title="Bullet list"
                    className="p-2 rounded-md text-secondary hover:text-ink hover:bg-subtle transition-colors cursor-pointer"
                  >
                    <List className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => insertFormatting('\n1. ', '\n2. Second point\n', 'First point')}
                    title="Numbered list"
                    className="p-2 rounded-md text-secondary hover:text-ink hover:bg-subtle transition-colors cursor-pointer"
                  >
                    <ListOrdered className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setShowLinkBox((prev) => !prev)}
                    title="Insert link"
                    className={`p-2 rounded-md transition-colors cursor-pointer ${
                      showLinkBox
                        ? 'bg-highlight text-ink'
                        : 'text-secondary hover:text-ink hover:bg-subtle'
                    }`}
                  >
                    <Link2 className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => insertFormatting('\n> ', '\n', 'Pull quote or passage')}
                    title="Pull quote"
                    className="p-2 rounded-md text-secondary hover:text-ink hover:bg-subtle transition-colors cursor-pointer"
                  >
                    <Quote className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    disabled={uploadingMedia}
                    onClick={() => inlineImageInputRef.current?.click()}
                    title="Upload inline image"
                    className="p-2 rounded-md text-secondary hover:text-ink hover:bg-subtle transition-colors cursor-pointer disabled:opacity-50"
                  >
                    <ImageIcon className="w-4 h-4" />
                  </button>
                  <input
                    ref={inlineImageInputRef}
                    type="file"
                    accept="image/png,image/jpeg,image/webp,image/gif"
                    onChange={handleUploadInlineImage}
                    className="hidden"
                  />
                  <button
                    type="button"
                    onClick={() => insertFormatting('\n---\n', '', '')}
                    title="Section divider"
                    className="p-2 rounded-md text-secondary hover:text-ink hover:bg-subtle transition-colors cursor-pointer"
                  >
                    <Minus className="w-4 h-4" />
                  </button>
                  <span className="ml-auto text-[11px] text-muted hidden sm:inline">
                    {uploadingMedia
                      ? 'Uploading image...'
                      : format === 'poetry'
                        ? 'Line breaks preserved for stanzas'
                        : 'Headings, lists, links, quotes & images'}
                  </span>
                </div>

                {/* Inline Link Insertion Bar */}
                {showLinkBox && (
                  <form
                    onSubmit={handleInsertLink}
                    className="px-4 py-2.5 bg-canvas border-b border-hairline flex flex-wrap items-center gap-2"
                  >
                    <input
                      type="text"
                      value={linkLabel}
                      onChange={(e) => setLinkLabel(e.target.value)}
                      placeholder="Link text"
                      className="flex-1 min-w-[120px] px-2.5 py-1.5 rounded-md bg-card border border-hairline text-xs text-ink"
                    />
                    <input
                      type="url"
                      required
                      value={linkUrl}
                      onChange={(e) => setLinkUrl(e.target.value)}
                      placeholder="https://example.com"
                      className="flex-[2] min-w-[180px] px-2.5 py-1.5 rounded-md bg-card border border-hairline text-xs text-ink"
                    />
                    <button
                      type="submit"
                      className="px-3 py-1.5 rounded-md bg-cta text-cta-fg text-xs font-semibold cursor-pointer"
                    >
                      Insert
                    </button>
                  </form>
                )}

                {/* Title, Subtitle, Body */}
                <div className="p-5 sm:p-7 space-y-4">
                  <input
                    type="text"
                    value={title}
                    onChange={(e) => {
                      setTitle(e.target.value);
                      markDirty();
                    }}
                    placeholder={
                      format === 'poetry'
                        ? 'Poem or collection title...'
                        : format === 'chapter'
                          ? 'Chapter title...'
                          : 'Publication title...'
                    }
                    aria-label="Publication title"
                    className="w-full bg-transparent font-serif text-2xl sm:text-3xl font-semibold text-ink placeholder:text-muted/60 focus:outline-none"
                  />

                  <input
                    type="text"
                    value={subtitle}
                    onChange={(e) => {
                      setSubtitle(e.target.value);
                      markDirty();
                    }}
                    placeholder="Add a concise subtitle or deck (optional)..."
                    aria-label="Publication subtitle"
                    className="w-full bg-transparent text-base text-secondary placeholder:text-muted/60 pb-4 border-b border-hairline focus:outline-none"
                  />

                  <textarea
                    ref={textareaRef}
                    rows={16}
                    value={content}
                    onChange={(e) => {
                      setContent(e.target.value);
                      markDirty();
                    }}
                    placeholder="Begin writing here..."
                    aria-label="Publication body"
                    className="w-full bg-transparent font-serif text-[17px] leading-[1.8] text-body placeholder:text-muted/60 resize-y focus:outline-none min-h-[340px]"
                  />
                </div>
              </div>
            )}
          </section>

          {/* Right Column: Publication Settings & Metadata */}
          <aside className="lg:col-span-3 space-y-6">
            <div className="p-5 rounded-xl bg-card border border-hairline space-y-5">
              {/* Format */}
              <div>
                <label htmlFor="pub-format" className="block text-xs font-semibold text-ink mb-2">
                  Format
                </label>
                <select
                  id="pub-format"
                  value={format}
                  onChange={(e) => {
                    setFormat(e.target.value as PublicationFormat);
                    markDirty();
                  }}
                  className="w-full px-3 py-2 rounded-md bg-canvas border border-hairline text-xs font-medium text-ink"
                >
                  {FORMAT_OPTIONS.map((opt) => (
                    <option key={opt.id} value={opt.id}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </div>

              {/* Book / Series ongoing or completed + essay compiler */}
              {(format === 'book' || format === 'series') && (
                <div className="space-y-4 pt-3 border-t border-hairline">
                  <div>
                    <div className="text-xs font-semibold text-ink mb-2">Serialization state</div>
                    <div className="grid grid-cols-2 gap-1.5">
                      {(['ongoing', 'completed'] as const).map((st) => (
                        <button
                          key={st}
                          type="button"
                          onClick={() => {
                            setBookState(st);
                            markDirty();
                          }}
                          className={`py-1.5 rounded-md text-xs font-medium capitalize cursor-pointer ${
                            bookState === st
                              ? 'bg-cta text-cta-fg'
                              : 'bg-elevated text-secondary hover:text-ink'
                          }`}
                        >
                          {st}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div>
                    <div className="text-xs font-semibold text-ink mb-1">
                      Compile existing essays
                    </div>
                    <p className="text-[11px] text-muted mb-2">
                      Reference published essays in this book without duplicating their content.
                    </p>
                    <div className="space-y-1 max-h-36 overflow-y-auto">
                      {compilableEssays.slice(0, 8).map((essay) => {
                        const checked = compiledEssayIds.includes(essay.id);
                        return (
                          <label
                            key={essay.id}
                            className="flex items-start gap-2 text-xs text-body cursor-pointer py-1"
                          >
                            <input
                              type="checkbox"
                              checked={checked}
                              onChange={() => handleToggleCompiledEssay(essay.id)}
                              className="mt-0.5 accent-deep-teal"
                            />
                            <span className="line-clamp-1">{essay.title}</span>
                          </label>
                        );
                      })}
                    </div>
                  </div>
                </div>
              )}

              {/* Chapter Parent Book & Chapter Number */}
              {format === 'chapter' && (
                <div className="pt-3 border-t border-hairline space-y-3">
                  <div>
                    <label htmlFor="parent-book" className="block text-xs font-semibold text-ink mb-1.5">
                      Parent Book / Series
                    </label>
                    <select
                      id="parent-book"
                      value={parentBookId}
                      onChange={(e) => {
                        setParentBookId(e.target.value);
                        markDirty();
                      }}
                      className="w-full px-3 py-2 rounded-md bg-canvas border border-hairline text-xs text-ink"
                    >
                      <option value="">Standalone chapter</option>
                      {availableBooks.map((book) => (
                        <option key={book.id} value={book.id}>
                          {book.title}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label htmlFor="chapter-number" className="block text-xs font-semibold text-ink mb-1.5">
                      Chapter number
                    </label>
                    <input
                      id="chapter-number"
                      type="number"
                      min={1}
                      value={chapterNumber}
                      onChange={(e) => {
                        setChapterNumber(Math.max(1, Number(e.target.value) || 1));
                        markDirty();
                      }}
                      className="w-full px-3 py-2 rounded-md bg-canvas border border-hairline text-xs text-ink tabular-nums"
                    />
                  </div>
                </div>
              )}

              {/* Visibility Status */}
              <div className="pt-3 border-t border-hairline">
                <label htmlFor="pub-status" className="block text-xs font-semibold text-ink mb-1.5">
                  Publication status
                </label>
                <select
                  id="pub-status"
                  value={status}
                  onChange={(e) => {
                    setStatus(e.target.value as PublicationStatus);
                    markDirty();
                  }}
                  className="w-full px-3 py-2 rounded-md bg-canvas border border-hairline text-xs text-ink"
                >
                  {STATUS_OPTIONS.map((opt) => (
                    <option key={opt.id} value={opt.id}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </div>

              {/* Language */}
              <div className="pt-3 border-t border-hairline">
                <label htmlFor="pub-language" className="block text-xs font-semibold text-ink mb-1.5">
                  Language
                </label>
                <select
                  id="pub-language"
                  value={language}
                  onChange={(e) => {
                    setLanguage(e.target.value);
                    markDirty();
                  }}
                  className="w-full px-3 py-2 rounded-md bg-canvas border border-hairline text-xs text-ink"
                >
                  {PUBLICATION_LANGUAGES.map((opt) => (
                    <option key={opt.code} value={opt.code}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </div>

              {/* Monetization & Book Token Pricing */}
              <div className="pt-3 border-t border-hairline space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-ink">Access &amp; Book Tokens</span>
                  {accessTier === 'paid' && parsedTokenPrice && parsedTokenPrice > 0 ? (
                    <span className="font-mono text-xs font-semibold text-apricot-ink tabular-nums">
                      {parsedTokenPrice.toLocaleString()} {parsedTokenPrice === 1 ? 'Token' : 'Tokens'}
                    </span>
                  ) : (
                    <span className="text-[11px] text-muted">Free</span>
                  )}
                </div>

                <div className="grid grid-cols-2 gap-1.5">
                  {(['free', 'paid'] as AccessTier[]).map((tier) => (
                    <button
                      key={tier}
                      type="button"
                      onClick={() => {
                        setAccessTier(tier);
                        markDirty();
                      }}
                      className={`py-1.5 rounded-md text-xs font-medium cursor-pointer transition-colors ${
                        accessTier === tier
                          ? 'bg-cta text-cta-fg'
                          : 'bg-elevated text-secondary hover:text-ink border border-hairline'
                      }`}
                    >
                      {tier === 'free' ? 'Free to read' : 'Paid (Book Tokens)'}
                    </button>
                  ))}
                </div>

                {accessTier === 'paid' && (
                  <div className="space-y-3 p-3 rounded-lg bg-elevated/70 border border-hairline">
                    <div>
                      <label htmlFor="pub-token-price" className="block text-[11px] font-medium text-secondary mb-1">
                        Price in Book Tokens (integer ≥ 1)
                      </label>
                      <input
                        id="pub-token-price"
                        type="number"
                        min={1}
                        max={50000}
                        step={1}
                        value={tokenPriceInput}
                        onChange={(e) => {
                          setTokenPriceInput(e.target.value);
                          markDirty();
                        }}
                        className="w-full px-2.5 py-2 rounded-md bg-canvas border border-hairline text-xs font-mono text-ink tabular-nums"
                      />
                      <div className="mt-1 text-[10px] text-muted leading-relaxed">
                        Readers unlock this {format} using Book Tokens. You earn monetary currency in
                        your Writer Earnings ledger.
                      </div>
                    </div>

                    <div>
                      <label htmlFor="pub-currency" className="block text-[11px] font-medium text-secondary mb-1">
                        Preview earnings in market
                      </label>
                      <select
                        id="pub-currency"
                        value={currency}
                        onChange={(e) => {
                          setCurrency(e.target.value);
                          markDirty();
                        }}
                        className="w-full px-2.5 py-2 rounded-md bg-canvas border border-hairline text-xs text-ink"
                      >
                        {(markets.length > 0 ? markets : [selectedMarket]).map((m) => (
                          <option key={m.countryCode} value={m.currency}>
                            {m.countryName} ({m.currency}) ·{' '}
                            {formatMoneyMinor(m.tokenUnitPriceMinor, m.currency, m.minorUnits)}/token
                          </option>
                        ))}
                      </select>
                    </div>

                    {computedPriceMinor !== null && computedPriceMinor > 0 && (
                      <div className="p-2.5 rounded-md bg-canvas border border-hairline text-[11px] space-y-1">
                        {(() => {
                          const commBps = activeCommission?.platformCommissionBps ?? 1500;
                          const feeAlloc = activeCommission?.processingFeeAllocation ?? 'platform';
                          const fullFeeMinor = Math.round(
                            (computedPriceMinor * selectedMarket.estimatedProcessingFeeBps) / 10000,
                          );
                          const feeMinor =
                            feeAlloc === 'writer'
                              ? fullFeeMinor
                              : feeAlloc === 'shared'
                                ? Math.round(fullFeeMinor / 2)
                                : 0;
                          const commMinor = Math.round((computedPriceMinor * commBps) / 10000);
                          const netMinor = Math.max(0, computedPriceMinor - feeMinor - commMinor);
                          return (
                            <>
                              <div className="flex justify-between text-secondary">
                                <span>Est. gross attribution</span>
                                <span className="font-mono tabular-nums text-ink">
                                  {formatMoneyMinor(computedPriceMinor, selectedMarket.currency, selectedMarket.minorUnits)}
                                </span>
                              </div>
                              <div className="flex justify-between text-secondary">
                                <span>Platform commission ({(commBps / 100).toFixed(1)}%)</span>
                                <span className="font-mono tabular-nums">
                                  −{formatMoneyMinor(commMinor, selectedMarket.currency, selectedMarket.minorUnits)}
                                </span>
                              </div>
                              {feeMinor > 0 && (
                                <div className="flex justify-between text-secondary">
                                  <span>Processing fee ({feeAlloc})</span>
                                  <span className="font-mono tabular-nums">
                                    −{formatMoneyMinor(feeMinor, selectedMarket.currency, selectedMarket.minorUnits)}
                                  </span>
                                </div>
                              )}
                              <div className="pt-1 border-t border-hairline flex justify-between font-semibold text-ink">
                                <span>Est. writer net / unlock</span>
                                <span className="font-mono tabular-nums">
                                  {formatMoneyMinor(netMinor, selectedMarket.currency, selectedMarket.minorUnits)}
                                </span>
                              </div>
                            </>
                          );
                        })()}
                      </div>
                    )}

                    <div>
                      <div className="flex items-center justify-between text-[11px] font-medium text-secondary mb-1">
                        <label htmlFor="pub-preview-pct">Free reader preview</label>
                        <span className="font-mono tabular-nums text-ink">{freePreviewPercent}%</span>
                      </div>
                      <input
                        id="pub-preview-pct"
                        type="range"
                        min={10}
                        max={60}
                        step={5}
                        value={freePreviewPercent}
                        onChange={(e) => {
                          setFreePreviewPercent(Number(e.target.value));
                          markDirty();
                        }}
                        className="w-full accent-deep-teal"
                      />
                    </div>

                    <div>
                      <label htmlFor="pub-preview-text" className="block text-[11px] font-medium text-secondary mb-1">
                        Custom free preview excerpt (optional)
                      </label>
                      <textarea
                        id="pub-preview-text"
                        rows={3}
                        value={freePreviewText}
                        onChange={(e) => {
                          setFreePreviewText(e.target.value);
                          markDirty();
                        }}
                        placeholder="Leave blank to automatically preview the opening paragraphs..."
                        className="w-full px-2.5 py-1.5 rounded-md bg-canvas border border-hairline text-xs text-ink resize-y"
                      />
                    </div>

                    <p className="text-[10px] text-muted leading-relaxed">
                      Changing a publication&apos;s token price never revokes access for readers who
                      have already unlocked it.
                    </p>
                  </div>
                )}
              </div>

              {/* Cover Art & Theme */}
              <div className="pt-3 border-t border-hairline space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-ink">Cover presentation</span>
                  <button
                    type="button"
                    disabled={uploadingMedia}
                    onClick={() => coverInputRef.current?.click()}
                    className="inline-flex items-center gap-1 text-[11px] font-medium text-secondary hover:text-ink cursor-pointer disabled:opacity-50"
                  >
                    <ImagePlus className="w-3.5 h-3.5" />
                    <span>Upload</span>
                  </button>
                  <input
                    ref={coverInputRef}
                    type="file"
                    accept="image/png,image/jpeg,image/webp,image/gif"
                    onChange={handleUploadCover}
                    className="hidden"
                  />
                </div>

                <div className="rounded-md overflow-hidden border border-hairline">
                  <CoverVisual
                    src={coverImage || undefined}
                    title={title || 'Untitled Draft'}
                    authorName={currentUser?.displayName ?? 'Author'}
                    format={format}
                    theme={coverTheme}
                    aspect="landscape"
                  />
                </div>

                <select
                  aria-label="Select preset cover"
                  value={PRESET_COVERS.some((c) => c.url === coverImage) ? coverImage : ''}
                  onChange={(e) => {
                    setCoverImage(e.target.value);
                    markDirty();
                  }}
                  className="w-full px-2.5 py-2 rounded-md bg-canvas border border-hairline text-xs text-ink"
                >
                  {PRESET_COVERS.map((preset) => (
                    <option key={preset.label} value={preset.url}>
                      {preset.label}
                    </option>
                  ))}
                </select>

                <div className="flex items-center gap-2">
                  {COVER_THEMES.map((ct) => (
                    <button
                      key={ct.id}
                      type="button"
                      onClick={() => {
                        setCoverTheme(ct.id);
                        markDirty();
                      }}
                      title={ct.label}
                      aria-label={`Typographic cover color ${ct.label}`}
                      className={`w-6 h-6 rounded-full ${ct.swatch} border cursor-pointer transition-transform ${
                        coverTheme === ct.id
                          ? 'ring-2 ring-digital-violet scale-110 border-card'
                          : 'border-hairline'
                      }`}
                    />
                  ))}
                </div>
              </div>

              {/* Genres */}
              <div className="pt-3 border-t border-hairline">
                <div className="text-xs font-semibold text-ink mb-2">Genres (up to 3)</div>
                <div className="flex flex-wrap gap-1.5">
                  {GENRE_LIST.map((genre) => {
                    const active = selectedGenres.includes(genre);
                    return (
                      <button
                        key={genre}
                        type="button"
                        onClick={() => handleToggleGenre(genre)}
                        className={`px-2.5 py-1 rounded-md text-[11px] font-medium transition-colors cursor-pointer ${
                          active
                            ? 'bg-highlight text-ink border border-border-strong'
                            : 'bg-elevated text-secondary hover:text-ink border border-hairline'
                        }`}
                      >
                        {genre}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Tags */}
              <div className="pt-3 border-t border-hairline">
                <label htmlFor="pub-tags" className="block text-xs font-semibold text-ink mb-1.5">
                  Tags
                </label>
                <input
                  id="pub-tags"
                  type="text"
                  value={tagsInput}
                  onChange={(e) => {
                    setTagsInput(e.target.value);
                    markDirty();
                  }}
                  placeholder="lagos, essays, architecture"
                  className="w-full px-3 py-2 rounded-md bg-canvas border border-hairline text-xs text-ink"
                />
              </div>

              {/* Delete */}
              {activeId && (
                <div className="pt-3 border-t border-hairline space-y-2">
                  <button
                    type="button"
                    onClick={handleDeleteCurrent}
                    className={`w-full py-2 rounded-md border text-xs font-medium inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer ${
                      confirmingDelete
                        ? 'border-apricot bg-apricot/20 text-ink font-semibold'
                        : 'border-hairline text-secondary hover:text-ink hover:bg-subtle'
                    }`}
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>{confirmingDelete ? 'Confirm permanent delete' : 'Delete this piece'}</span>
                  </button>
                  {confirmingDelete && (
                    <button
                      type="button"
                      onClick={() => setConfirmingDelete(false)}
                      className="w-full py-1 text-[11px] text-muted hover:text-ink cursor-pointer"
                    >
                      Cancel
                    </button>
                  )}
                </div>
              )}
            </div>
          </aside>
        </div>
      </div>
    </AppShell>
  );
}
