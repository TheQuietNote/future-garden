import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Bookmark,
  Check,
  ChevronRight,
  Coins,
  Edit3,
  Heart,
  Link2,
  ListPlus,
  Lock,
  MessageCircle,
  RefreshCw,
  ShieldCheck,
  SlidersHorizontal,
  Star,
  Unlock,
  Wallet,
} from 'lucide-react';
import { AppShell } from '../components/AppShell';
import { Avatar } from '../components/Avatar';
import { CommentThread } from '../components/CommentThread';
import { CoverVisual } from '../components/CoverVisual';
import { MarkdownBody } from '../components/MarkdownBody';
import { PublicationCard } from '../components/PublicationCard';
import { ReviewsSection } from '../components/ReviewsSection';
import { usePlatform } from '../context/PlatformContext';
import { apiRequest } from '../lib/api';
import { shareEntity } from '../lib/share';
import {
  CountryPaymentConfigItem,
  formatMoneyMinor,
  PaymentProviderConfigItem,
  Publication,
  PublicationComment,
  ReadingList,
  ReadingRecommendationsBundle,
} from '../types/domain';

interface ReadingPageProps {
  slugOrId?: string;
}

interface PublicationDetailResponse {
  publication: Publication;
  parentBook: Publication | null;
  chapters: Publication[];
  compiledEssays: Publication[];
  comments: PublicationComment[];
  commentsHasMore?: boolean;
  commentsTotalCount?: number;
  similar: Publication[];
}

export function ReadingPage({ slugOrId }: ReadingPageProps) {
  const {
    currentUser,
    followingIds,
    bookmarkedIds,
    toggleLike,
    toggleBookmark,
    toggleFollow,
    openPublication,
    openWriter,
    navigate,
    requireSignIn,
    readingPrefs,
    setReadingPrefs,
    walletSummary,
    refreshWalletSummary,
    showToast,
  } = usePlatform();

  const [detail, setDetail] = useState<PublicationDetailResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [scrollPercent, setScrollPercent] = useState(0);
  const [showTypePanel, setShowTypePanel] = useState(false);
  const [showListPicker, setShowListPicker] = useState(false);
  const [myLists, setMyLists] = useState<ReadingList[]>([]);
  const [commentText, setCommentText] = useState('');
  const [postingComment, setPostingComment] = useState(false);
  const [loadingMoreComments, setLoadingMoreComments] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);
  const [markets, setMarkets] = useState<CountryPaymentConfigItem[]>([]);
  const [providerStatus, setProviderStatus] = useState<PaymentProviderConfigItem | null>(null);
  const [unlockingId, setUnlockingId] = useState<string | null>(null);
  const [startingCheckoutId, setStartingCheckoutId] = useState<string | null>(null);
  const [recs, setRecs] = useState<ReadingRecommendationsBundle | null>(null);

  const lastSavedPercentRef = useRef<number>(0);
  const trackedStartRef = useRef<string | null>(null);
  const trackedCompleteRef = useRef<string | null>(null);

  const loadDetail = useCallback(async () => {
    if (!slugOrId) return;
    setLoading(true);
    setError(null);
    try {
      const res = await apiRequest<PublicationDetailResponse>(
        `/api/publications/${encodeURIComponent(slugOrId)}`,
      );
      setDetail(res);
      lastSavedPercentRef.current = res.publication.readingProgressPercent ?? 0;
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load publication.');
    } finally {
      setLoading(false);
    }
  }, [slugOrId]);

  useEffect(() => {
    loadDetail();
  }, [loadDetail]);

  useEffect(() => {
    apiRequest<{
      markets: CountryPaymentConfigItem[];
      provider: PaymentProviderConfigItem;
    }>('/api/monetization/config')
      .then((res) => {
        setMarkets(res.markets);
        setProviderStatus(res.provider);
      })
      .catch(() => {});
  }, []);

  const handleUnlockWithTokens = async (publicationId: string) => {
    if (!requireSignIn({ section: 'read', param: slugOrId })) return;
    if (unlockingId) return;
    setUnlockingId(publicationId);
    try {
      const res = await apiRequest<{
        unlockId: string;
        tokensCharged: number;
        alreadyUnlocked: boolean;
        remainingTotalTokens: number;
      }>(`/api/publications/${encodeURIComponent(publicationId)}/unlock`, {
        method: 'POST',
        body: {
          idempotencyKey: `unlock:${currentUser?.id ?? 'reader'}:${publicationId}`,
        },
        requireToken: true,
      });
      await Promise.all([loadDetail(), refreshWalletSummary()]);
      showToast(
        res.alreadyUnlocked
          ? 'You already unlocked this publication — full access restored.'
          : `Unlocked for ${res.tokensCharged} Book Tokens (${res.remainingTotalTokens} remaining)`,
      );
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Unable to unlock publication.');
    } finally {
      setUnlockingId(null);
    }
  };

  const handleStartCheckout = async (publicationId: string) => {
    if (!requireSignIn({ section: 'read', param: slugOrId })) return;
    setStartingCheckoutId(publicationId);
    try {
      const checkout = await apiRequest<{
        txRef: string;
        checkoutUrl: string;
        mode: 'provider_hosted' | 'test_simulator';
      }>('/api/payments/checkout', {
        method: 'POST',
        body: { publicationId },
        requireToken: true,
      });

      if (checkout.mode === 'provider_hosted' && /^https?:\/\//i.test(checkout.checkoutUrl)) {
        window.location.assign(checkout.checkoutUrl);
      } else {
        navigate('checkout', checkout.txRef);
      }
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not start checkout.');
    } finally {
      setStartingCheckoutId(null);
    }
  };

  // Persist reading progress to PostgreSQL when signed in
  const saveProgressToServer = useCallback(
    (pubId: string, pct: number) => {
      if (!currentUser) return;
      const rounded = Math.max(0, Math.min(100, Math.round(pct)));
      if (rounded <= lastSavedPercentRef.current) return;
      if (rounded - lastSavedPercentRef.current < 10 && rounded < 95) return;
      lastSavedPercentRef.current = rounded;
      apiRequest(`/api/publications/${encodeURIComponent(pubId)}/progress`, {
        method: 'POST',
        body: { percent: rounded },
        requireToken: true,
      }).catch(() => {});
    },
    [currentUser],
  );

  useEffect(() => {
    if (!detail?.publication) return;
    const pubId = detail.publication.id;
    let active = true;

    // Fetch below-article recommendation shelves
    apiRequest<ReadingRecommendationsBundle>(
      `/api/publications/${encodeURIComponent(pubId)}/recommendations`,
    )
      .then((bundle) => {
        if (active) setRecs(bundle);
      })
      .catch(() => {
        if (active) setRecs(null);
      });

    // Record open event
    void apiRequest('/api/discovery/events', {
      method: 'POST',
      body: { eventType: 'open', publicationId: pubId, sourceSurface: 'reading' },
    }).catch(() => {});

    saveProgressToServer(pubId, 15);

    const handleScroll = () => {
      const doc = document.documentElement;
      const total = Math.max(1, doc.scrollHeight - window.innerHeight);
      const pct = Math.min(100, Math.max(0, Math.round((window.scrollY / total) * 100)));
      setScrollPercent(pct);
      saveProgressToServer(pubId, pct);

      if (pct >= 15 && trackedStartRef.current !== pubId) {
        trackedStartRef.current = pubId;
        void apiRequest('/api/discovery/events', {
          method: 'POST',
          body: { eventType: 'read_start', publicationId: pubId, sourceSurface: 'reading' },
        }).catch(() => {});
      }
      if (pct >= 85 && trackedCompleteRef.current !== pubId) {
        trackedCompleteRef.current = pubId;
        void apiRequest('/api/discovery/events', {
          method: 'POST',
          body: { eventType: 'read_complete', publicationId: pubId, sourceSurface: 'reading' },
        }).catch(() => {});
      }
    };

    window.addEventListener('scroll', handleScroll, { passive: true });
    return () => {
      active = false;
      window.removeEventListener('scroll', handleScroll);
    };
  }, [detail?.publication, saveProgressToServer]);

  const handleOpenListPicker = async () => {
    if (!requireSignIn()) return;
    const next = !showListPicker;
    setShowListPicker(next);
    setShowTypePanel(false);
    if (next) {
      try {
        const lib = await apiRequest<{ readingLists: ReadingList[] }>('/api/library', {
          requireToken: true,
        });
        setMyLists(lib.readingLists);
      } catch {
        showToast('Could not load reading lists');
      }
    }
  };

  const handleToggleListItem = async (listId: string) => {
    if (!detail) return;
    try {
      const res = await apiRequest<{ included: boolean }>(
        `/api/reading-lists/${encodeURIComponent(listId)}/items`,
        {
          method: 'POST',
          body: { publicationId: detail.publication.id },
          requireToken: true,
        },
      );
      setMyLists((prev) =>
        prev.map((l) =>
          l.id === listId
            ? {
                ...l,
                publicationIds: res.included
                  ? [...l.publicationIds, detail.publication.id]
                  : l.publicationIds.filter((id) => id !== detail.publication.id),
              }
            : l,
        ),
      );
      showToast(res.included ? 'Added to reading list' : 'Removed from reading list');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not update list');
    }
  };

  const handleLikeClick = async () => {
    if (!detail) return;
    const res = await toggleLike(detail.publication.id);
    if (res) {
      setDetail((prev) =>
        prev
          ? {
              ...prev,
              publication: {
                ...prev.publication,
                isLiked: res.liked,
                likesCount: res.likesCount,
              },
            }
          : null,
      );
    }
  };

  const handleBookmarkClick = async () => {
    if (!detail) return;
    const res = await toggleBookmark(detail.publication.id);
    if (res !== null) {
      setDetail((prev) =>
        prev
          ? {
              ...prev,
              publication: {
                ...prev.publication,
                isBookmarked: res,
              },
            }
          : null,
      );
    }
  };

  const handleFollowClick = async () => {
    if (!detail?.publication.author) return;
    const res = await toggleFollow(detail.publication.author.id);
    if (res) {
      setDetail((prev) =>
        prev && prev.publication.author
          ? {
              ...prev,
              publication: {
                ...prev.publication,
                author: {
                  ...prev.publication.author,
                  followersCount: res.followersCount,
                },
              },
            }
          : prev,
      );
    }
  };

  const refreshCommentsPage = useCallback(
    async (limit = 10, offset = 0, append = false) => {
      if (!detail) return;
      const data = await apiRequest<{
        comments: PublicationComment[];
        hasMore: boolean;
        totalCount: number;
      }>(
        `/api/publications/${encodeURIComponent(detail.publication.id)}/comments?limit=${limit}&offset=${offset}`,
      );
      setDetail((prev) =>
        prev
          ? {
              ...prev,
              comments: append ? [...prev.comments, ...data.comments] : data.comments,
              commentsHasMore: data.hasMore,
              commentsTotalCount: data.totalCount,
              publication: {
                ...prev.publication,
                commentsCount: data.totalCount,
              },
            }
          : null,
      );
    },
    [detail],
  );

  const handleLoadMoreComments = async () => {
    if (!detail || loadingMoreComments) return;
    setLoadingMoreComments(true);
    try {
      await refreshCommentsPage(10, detail.comments.length, true);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not load more comments.');
    } finally {
      setLoadingMoreComments(false);
    }
  };

  const handleCommentSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!detail || !commentText.trim()) return;
    if (!requireSignIn()) return;
    setPostingComment(true);
    try {
      await apiRequest<{ comment: PublicationComment }>(
        `/api/publications/${encodeURIComponent(detail.publication.id)}/comments`,
        {
          method: 'POST',
          body: { body: commentText.trim() },
          requireToken: true,
        },
      );
      setCommentText('');
      await refreshCommentsPage(Math.max(10, detail.comments.length + 1), 0, false);
      showToast('Response posted');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not post comment');
    } finally {
      setPostingComment(false);
    }
  };

  const handleReplyComment = async (parentCommentId: string, body: string) => {
    if (!detail) return;
    await apiRequest(`/api/publications/${encodeURIComponent(detail.publication.id)}/comments`, {
      method: 'POST',
      body: { body, parentCommentId },
      requireToken: true,
    });
    await refreshCommentsPage(Math.max(10, detail.comments.length), 0, false);
    showToast('Reply posted');
  };

  const handleEditComment = async (commentId: string, body: string) => {
    if (!detail) return;
    await apiRequest(`/api/comments/${encodeURIComponent(commentId)}`, {
      method: 'PATCH',
      body: { body },
      requireToken: true,
    });
    await refreshCommentsPage(Math.max(10, detail.comments.length), 0, false);
    showToast('Comment updated');
  };

  const handleDeleteComment = async (commentId: string) => {
    if (!detail) return;
    await apiRequest(`/api/comments/${encodeURIComponent(commentId)}`, {
      method: 'DELETE',
      requireToken: true,
    });
    await refreshCommentsPage(Math.max(10, detail.comments.length), 0, false);
    showToast('Comment removed');
  };

  const handleToggleCommentLike = async (commentId: string) => {
    if (!detail) return;
    await apiRequest(`/api/comments/${encodeURIComponent(commentId)}/like`, {
      method: 'POST',
      requireToken: true,
    });
    await refreshCommentsPage(Math.max(10, detail.comments.length), 0, false);
  };

  if (loading) {
    return (
      <AppShell>
        <div className="max-w-[700px] mx-auto py-12 space-y-6" aria-busy="true">
          <div className="h-10 w-3/4 rounded-lg bg-elevated animate-pulse" />
          <div className="h-64 rounded-lg bg-elevated animate-pulse" />
          <div className="h-40 rounded-lg bg-elevated animate-pulse" />
        </div>
      </AppShell>
    );
  }

  if (error || !detail) {
    return (
      <AppShell>
        <div className="py-16 text-center space-y-4">
          <h1 className="font-serif text-2xl font-semibold text-ink">
            {error || 'Publication not found'}
          </h1>
          <button
            type="button"
            onClick={() => navigate('discover')}
            className="px-4 py-2 rounded-md bg-cta text-cta-fg text-sm font-medium cursor-pointer"
          >
            Back to Discover
          </button>
        </div>
      </AppShell>
    );
  }

  const { publication, parentBook, chapters, compiledEssays, comments, similar } = detail;
  const author = publication.author;
  const isOwner = Boolean(currentUser && currentUser.id === publication.authorId);
  const isLiked = Boolean(publication.isLiked);
  const isBookmarked =
    Boolean(publication.isBookmarked) || bookmarkedIds.includes(publication.id);
  const isFollowingAuthor = author ? followingIds.includes(author.id) : false;

  const currentChapterIndex =
    publication.format === 'chapter'
      ? chapters.findIndex((c) => c.id === publication.id)
      : -1;
  const prevChapter = currentChapterIndex > 0 ? chapters[currentChapterIndex - 1] : null;
  const nextChapter =
    currentChapterIndex >= 0 && currentChapterIndex < chapters.length - 1
      ? chapters[currentChapterIndex + 1]
      : null;

  const totalCommentsCount = detail.commentsTotalCount ?? publication.commentsCount ?? comments.length;
  const commentsHasMore = Boolean(detail.commentsHasMore);

  const handleCopyShareUrl = async () => {
    const res = await shareEntity({
      targetType: 'publication',
      targetId: publication.id,
      slugOrId: publication.slug,
      title: publication.title,
      text: publication.subtitle ?? publication.excerpt,
    });
    if (res.channel === 'copy_link') {
      setCopiedLink(true);
      showToast('Direct publication URL copied');
      window.setTimeout(() => setCopiedLink(false), 2000);
    }
  };

  return (
    <AppShell fullWidthContent>
      <div
        aria-hidden="true"
        className="fixed top-[52px] md:top-0 left-0 md:left-[76px] lg:left-[238px] right-0 h-[3px] bg-transparent z-40 pointer-events-none"
      >
        <div
          className="h-full bg-deep-teal dark:bg-fresh-mint transition-[width] duration-150"
          style={{ width: `${scrollPercent}%` }}
        />
      </div>

      {/* Reading Toolbar */}
      <div className="sticky top-[52px] md:top-0 z-20 bg-reading/95 backdrop-blur-md border-b border-hairline">
        <div className="max-w-[780px] mx-auto px-4 sm:px-6 h-13 flex items-center justify-between gap-4">
          <div className="flex items-center gap-2 min-w-0">
            <button
              type="button"
              onClick={() =>
                parentBook ? openPublication(parentBook.slug) : navigate('discover')
              }
              className="inline-flex items-center gap-1.5 text-xs font-medium text-secondary hover:text-ink transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <ArrowLeft className="w-4 h-4" />
              <span className="truncate max-w-[180px]">
                {parentBook ? parentBook.title : 'Discover'}
              </span>
            </button>
          </div>

          <div className="flex items-center gap-1.5 shrink-0 relative">
            {isOwner && (
              <button
                type="button"
                onClick={() => navigate('write', publication.id)}
                className="min-h-[36px] px-2.5 rounded-md inline-flex items-center gap-1.5 text-xs font-medium text-ink bg-highlight hover:opacity-85 transition-opacity cursor-pointer"
              >
                <Edit3 className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Edit</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => {
                setShowTypePanel((prev) => !prev);
                setShowListPicker(false);
              }}
              aria-expanded={showTypePanel}
              aria-label="Reading typography settings"
              className={`min-h-[36px] px-2.5 rounded-md inline-flex items-center gap-1.5 text-xs font-medium transition-colors cursor-pointer ${
                showTypePanel
                  ? 'bg-highlight text-ink'
                  : 'text-secondary hover:text-ink hover:bg-subtle/70'
              }`}
            >
              <SlidersHorizontal className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Text</span>
            </button>

            <button
              type="button"
              onClick={handleOpenListPicker}
              aria-expanded={showListPicker}
              aria-label="Add to reading list"
              className="min-h-[36px] px-2.5 rounded-md inline-flex items-center gap-1.5 text-xs font-medium text-secondary hover:text-ink hover:bg-subtle/70 transition-colors cursor-pointer"
            >
              <ListPlus className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">List</span>
            </button>

            <button
              type="button"
              onClick={handleBookmarkClick}
              aria-label={isBookmarked ? 'Remove bookmark' : 'Save publication'}
              className={`min-h-[36px] min-w-[36px] rounded-md inline-flex items-center justify-center transition-colors cursor-pointer ${
                isBookmarked
                  ? 'text-ink bg-highlight'
                  : 'text-secondary hover:text-ink hover:bg-subtle/70'
              }`}
            >
              <Bookmark className="w-4 h-4" fill={isBookmarked ? 'currentColor' : 'none'} />
            </button>

            <button
              type="button"
              onClick={handleCopyShareUrl}
              aria-label="Copy shareable link"
              className="min-h-[36px] px-2.5 rounded-md inline-flex items-center gap-1.5 text-xs font-medium text-secondary hover:text-ink hover:bg-subtle/70 transition-colors cursor-pointer"
            >
              {copiedLink ? <Check className="w-3.5 h-3.5" /> : <Link2 className="w-3.5 h-3.5" />}
              <span className="hidden sm:inline">{copiedLink ? 'Copied' : 'Share'}</span>
            </button>

            {showTypePanel && (
              <div className="absolute right-0 top-11 w-64 p-4 rounded-lg bg-card border border-hairline shadow-lg space-y-4 z-30">
                <div>
                  <div className="text-xs font-semibold text-ink mb-2">Typeface</div>
                  <div className="grid grid-cols-2 gap-1.5">
                    {(['serif', 'sans'] as const).map((ff) => (
                      <button
                        key={ff}
                        type="button"
                        onClick={() => setReadingPrefs({ fontFamily: ff })}
                        className={`py-1.5 px-2 rounded-md text-xs font-medium cursor-pointer ${
                          readingPrefs.fontFamily === ff
                            ? 'bg-cta text-cta-fg'
                            : 'bg-elevated text-secondary hover:text-ink'
                        }`}
                      >
                        {ff === 'serif' ? 'Editorial Serif' : 'Clean Sans'}
                      </button>
                    ))}
                  </div>
                </div>
                <div>
                  <div className="text-xs font-semibold text-ink mb-2">Text size</div>
                  <div className="grid grid-cols-4 gap-1.5">
                    {(
                      [
                        { id: 'sm', label: 'S' },
                        { id: 'md', label: 'M' },
                        { id: 'lg', label: 'L' },
                        { id: 'xl', label: 'XL' },
                      ] as const
                    ).map((size) => (
                      <button
                        key={size.id}
                        type="button"
                        onClick={() => setReadingPrefs({ fontSize: size.id })}
                        className={`py-1.5 rounded-md text-xs font-medium cursor-pointer ${
                          readingPrefs.fontSize === size.id
                            ? 'bg-cta text-cta-fg'
                            : 'bg-elevated text-secondary hover:text-ink'
                        }`}
                      >
                        {size.label}
                      </button>
                    ))}
                  </div>
                </div>
                <div>
                  <div className="text-xs font-semibold text-ink mb-2">Line spacing</div>
                  <div className="grid grid-cols-3 gap-1.5">
                    {(
                      [
                        { id: 'snug', label: 'Compact' },
                        { id: 'relaxed', label: 'Comfort' },
                        { id: 'loose', label: 'Airy' },
                      ] as const
                    ).map((lh) => (
                      <button
                        key={lh.id}
                        type="button"
                        onClick={() => setReadingPrefs({ lineHeight: lh.id })}
                        className={`py-1.5 rounded-md text-xs font-medium cursor-pointer ${
                          readingPrefs.lineHeight === lh.id
                            ? 'bg-cta text-cta-fg'
                            : 'bg-elevated text-secondary hover:text-ink'
                        }`}
                      >
                        {lh.label}
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            )}

            {showListPicker && (
              <div className="absolute right-0 top-11 w-64 p-4 rounded-lg bg-card border border-hairline shadow-lg space-y-2.5 z-30">
                <div className="text-xs font-semibold text-ink">Save to Reading List</div>
                {myLists.length === 0 ? (
                  <p className="text-xs text-muted">No reading lists yet.</p>
                ) : (
                  myLists.map((list) => {
                    const included = list.publicationIds.includes(publication.id);
                    return (
                      <button
                        key={list.id}
                        type="button"
                        onClick={() => handleToggleListItem(list.id)}
                        className="w-full px-2.5 py-2 rounded-md text-left text-xs flex items-center justify-between gap-2 hover:bg-subtle/70 transition-colors cursor-pointer"
                      >
                        <span className="text-ink truncate">{list.title}</span>
                        <span className="text-secondary font-medium shrink-0">
                          {included ? 'Added' : 'Add'}
                        </span>
                      </button>
                    );
                  })
                )}
                <button
                  type="button"
                  onClick={() => navigate('library')}
                  className="w-full pt-2 border-t border-hairline text-left text-xs font-medium text-secondary hover:text-ink cursor-pointer"
                >
                  Manage lists in Library
                </button>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Main Reading Surface */}
      <div className="bg-reading min-h-screen">
        <article className="max-w-[700px] mx-auto px-4 sm:px-6 pt-10 pb-16">
          <header className="pb-8 border-b border-hairline">
            <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs font-medium text-secondary">
              <span className="capitalize">{publication.format}</span>
              {publication.status !== 'published' && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="capitalize text-violet-ink">{publication.status}</span>
                </>
              )}
              {publication.genres.map((genre) => (
                <span key={genre} className="inline-flex items-center gap-2">
                  <span aria-hidden="true">·</span>
                  <span>{genre}</span>
                </span>
              ))}
              <span aria-hidden="true">·</span>
              <span className="tabular-nums">{publication.readTimeMinutes} min read</span>
              <span aria-hidden="true">·</span>
              <span
                className={
                  publication.accessTier === 'paid'
                    ? publication.isLocked
                      ? 'text-apricot-ink font-semibold font-mono tabular-nums'
                      : 'text-deep-teal dark:text-fresh-mint font-semibold'
                    : 'text-secondary'
                }
              >
                {publication.accessTier === 'paid'
                  ? publication.isLocked
                    ? publication.priceLabel || 'Paid edition'
                    : publication.purchasedAt
                      ? `Unlocked · ${publication.purchasedAt}`
                      : `Paid edition · ${publication.priceLabel ?? ''}`
                  : 'Free access'}
              </span>
              {typeof publication.averageRating === 'number' &&
                (publication.reviewsCount ?? 0) > 0 && (
                  <>
                    <span aria-hidden="true">·</span>
                    <a
                      href="#reviews"
                      className="inline-flex items-center gap-1 text-ink hover:text-secondary tabular-nums"
                    >
                      <Star className="w-3.5 h-3.5 text-apricot-ink" fill="currentColor" />
                      <span>{publication.averageRating.toFixed(1)}</span>
                      <span className="text-muted">({publication.reviewsCount})</span>
                    </a>
                  </>
                )}
            </div>

            <h1 className="mt-4 font-serif text-3xl sm:text-[42px] font-semibold leading-[1.15] tracking-tight text-ink">
              {publication.title}
            </h1>

            {publication.subtitle && (
              <p className="mt-4 text-lg leading-relaxed text-secondary">
                {publication.subtitle}
              </p>
            )}

            {author && (
              <div className="mt-6 flex items-center justify-between gap-4 flex-wrap">
                <button
                  type="button"
                  onClick={() => openWriter(author.handle)}
                  className="inline-flex items-center gap-3 text-left group cursor-pointer"
                >
                  <Avatar user={author} size="md" />
                  <div>
                    <div className="text-sm font-semibold text-ink group-hover:text-secondary">
                      {author.displayName}
                    </div>
                    <div className="text-xs text-muted">
                      @{author.handle} · {publication.publishedAt}
                    </div>
                  </div>
                </button>

                {!isOwner && (
                  <button
                    type="button"
                    onClick={handleFollowClick}
                    className={`px-4 py-2 rounded-md text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                      isFollowingAuthor
                        ? 'bg-highlight text-ink border border-hairline'
                        : 'bg-cta text-cta-fg hover:opacity-90'
                    }`}
                  >
                    {isFollowingAuthor ? 'Following' : 'Follow writer'}
                  </button>
                )}
              </div>
            )}
          </header>

          {publication.coverImage && (
            <figure className="my-8">
              <div className="overflow-hidden rounded-lg border border-hairline">
                <CoverVisual
                  src={publication.coverImage}
                  title={publication.title}
                  authorName={author?.displayName}
                  format={publication.format}
                  theme={publication.coverTheme}
                  aspect={
                    publication.format === 'book' || publication.format === 'poetry'
                      ? 'landscape'
                      : 'wide'
                  }
                  className="max-h-[420px] w-full"
                />
              </div>
            </figure>
          )}

          <div className="mt-8 relative">
            <MarkdownBody
              content={publication.content}
              format={publication.format}
              prefs={readingPrefs}
              useDropCap={
                publication.format === 'essay' ||
                publication.format === 'article' ||
                publication.format === 'chapter'
              }
            />

            {/* Paid Content Paywall Gate (content beyond preview is withheld by the server) */}
            {publication.isLocked && (
              <div className="relative -mt-12 pt-16">
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-x-0 top-0 h-20 bg-gradient-to-b from-transparent to-reading"
                />
                <div className="relative p-6 sm:p-8 rounded-xl bg-card border border-border-strong shadow-xs space-y-5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-apricot-ink">
                      <Lock className="w-3.5 h-3.5" />
                      <span>
                        Free preview ({publication.freePreviewPercent ?? 25}%) · Unlock full{' '}
                        {publication.format}
                      </span>
                    </span>
                    {providerStatus?.environment === 'test' && (
                      <span className="px-2.5 py-0.5 rounded-md bg-elevated border border-hairline font-mono text-[11px] font-medium text-violet-ink">
                        Test Mode · {providerStatus.displayName} Sandbox
                      </span>
                    )}
                  </div>

                  <div>
                    <h2 className="font-serif text-2xl font-semibold text-ink leading-snug">
                      Continue reading “{publication.title}”
                    </h2>
                    <p className="mt-2 text-sm text-secondary leading-relaxed">
                      {publication.format === 'book' || publication.format === 'series'
                        ? 'Unlocking this edition grants permanent access to the full text and every paid chapter in your account library.'
                        : 'Support the writer directly and unlock permanent reading access across all your devices.'}
                    </p>
                  </div>

                  {(() => {
                    const userMarket =
                      markets.find((m) => m.countryCode === walletSummary?.countryCode) ??
                      markets.find((m) => m.currency === publication.currency) ??
                      markets[0];
                    const unitPriceMinor = userMarket?.tokenUnitPriceMinor ?? 5000;
                    const tokenCost =
                      publication.tokenPrice && publication.tokenPrice > 0
                        ? publication.tokenPrice
                        : publication.priceMinor && publication.priceMinor > 0
                          ? Math.max(1, Math.round(publication.priceMinor / unitPriceMinor))
                          : 0;
                    const userTokens = walletSummary?.totalTokensBalance ?? 0;
                    const hasEnoughTokens = currentUser !== null && tokenCost > 0 && userTokens >= tokenCost;
                    const shortfall = Math.max(0, tokenCost - userTokens);
                    const parentTokenCost =
                      parentBook && parentBook.accessTier === 'paid' && parentBook.isLocked
                        ? parentBook.tokenPrice && parentBook.tokenPrice > 0
                          ? parentBook.tokenPrice
                          : parentBook.priceMinor && parentBook.priceMinor > 0
                            ? Math.max(1, Math.round(parentBook.priceMinor / unitPriceMinor))
                            : 0
                        : 0;

                    return (
                      <div className="space-y-4">
                        <div className="p-4 rounded-lg bg-elevated border border-hairline flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                          <div>
                            <div className="text-[11px] font-medium text-muted">
                              Unlock with Book Tokens
                            </div>
                            <div className="mt-0.5 font-mono text-2xl font-semibold text-ink tabular-nums inline-flex items-center gap-2">
                              <Coins className="w-5 h-5 text-apricot-ink shrink-0" />
                              <span>
                                {tokenCost > 0
                                  ? `${tokenCost.toLocaleString()} Book ${tokenCost === 1 ? 'Token' : 'Tokens'}`
                                  : publication.priceLabel || 'Paid edition'}
                              </span>
                            </div>
                            <div className="mt-1 text-xs text-secondary tabular-nums">
                              {currentUser && walletSummary ? (
                                <>
                                  Your balance:{' '}
                                  <strong className="font-mono text-ink">
                                    {walletSummary.totalTokensBalance.toLocaleString()} Tokens
                                  </strong>{' '}
                                  <span className="text-muted">
                                    ({walletSummary.purchasedTokensBalance} purchased
                                    {walletSummary.promoTokensBalance > 0
                                      ? ` · ${walletSummary.promoTokensBalance} promo`
                                      : ''}
                                    )
                                  </span>
                                </>
                              ) : (
                                'Instant in-app unlock · No bank or card redirect per chapter'
                              )}
                            </div>
                          </div>

                          {tokenCost > 0 ? (
                            !currentUser ? (
                              <button
                                type="button"
                                onClick={() => requireSignIn({ section: 'read', param: slugOrId })}
                                className="px-5 py-3 rounded-lg bg-cta text-cta-fg text-sm font-semibold inline-flex items-center justify-center gap-2 hover:opacity-90 transition-opacity cursor-pointer whitespace-nowrap shrink-0"
                              >
                                <Unlock className="w-4 h-4" />
                                <span>Sign in to unlock · {tokenCost} Tokens</span>
                              </button>
                            ) : hasEnoughTokens ? (
                              <button
                                type="button"
                                disabled={unlockingId !== null}
                                onClick={() => handleUnlockWithTokens(publication.id)}
                                className="px-5 py-3 rounded-lg bg-cta text-cta-fg text-sm font-semibold inline-flex items-center justify-center gap-2 hover:opacity-90 transition-opacity cursor-pointer disabled:opacity-50 whitespace-nowrap shrink-0"
                              >
                                <Unlock className="w-4 h-4" />
                                <span>
                                  {unlockingId === publication.id
                                    ? 'Unlocking...'
                                    : `Unlock for ${tokenCost} Book ${tokenCost === 1 ? 'Token' : 'Tokens'}`}
                                </span>
                              </button>
                            ) : (
                              <button
                                type="button"
                                onClick={() => navigate('wallet')}
                                className="px-5 py-3 rounded-lg bg-cta text-cta-fg text-sm font-semibold inline-flex items-center justify-center gap-2 hover:opacity-90 transition-opacity cursor-pointer whitespace-nowrap shrink-0"
                              >
                                <Wallet className="w-4 h-4" />
                                <span>
                                  Add {shortfall} more {shortfall === 1 ? 'Token' : 'Tokens'} in
                                  Wallet
                                </span>
                              </button>
                            )
                          ) : (
                            <button
                              type="button"
                              disabled={startingCheckoutId !== null}
                              onClick={() => handleStartCheckout(publication.id)}
                              className="px-5 py-3 rounded-lg bg-cta text-cta-fg text-sm font-semibold inline-flex items-center justify-center gap-2 hover:opacity-90 transition-opacity cursor-pointer disabled:opacity-50 whitespace-nowrap shrink-0"
                            >
                              <Unlock className="w-4 h-4" />
                              <span>
                                {startingCheckoutId === publication.id
                                  ? 'Preparing checkout...'
                                  : `Unlock · ${publication.priceLabel || 'Paid'}`}
                              </span>
                            </button>
                          )}
                        </div>

                        {currentUser && tokenCost > 0 && !hasEnoughTokens && (
                          <div className="p-3.5 rounded-lg bg-canvas border border-hairline flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs text-secondary">
                            <span>
                              You need{' '}
                              <strong className="font-mono text-ink">
                                {shortfall.toLocaleString()} more Book{' '}
                                {shortfall === 1 ? 'Token' : 'Tokens'}
                              </strong>{' '}
                              to unlock this {publication.format}. Top up your Reader Wallet once
                              and purchase a token package to keep reading uninterrupted.
                            </span>
                            <button
                              type="button"
                              onClick={() => navigate('wallet')}
                              className="font-semibold text-ink underline underline-offset-4 hover:text-secondary whitespace-nowrap shrink-0 cursor-pointer"
                            >
                              Open Wallet
                            </button>
                          </div>
                        )}

                        {publication.format === 'chapter' &&
                          parentBook &&
                          parentBook.accessTier === 'paid' &&
                          parentBook.isLocked &&
                          parentTokenCost > 0 && (
                            <div className="p-4 rounded-lg bg-canvas border border-hairline flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                              <div className="text-xs text-secondary">
                                <span className="font-semibold text-ink">
                                  Or unlock the complete book “{parentBook.title}”
                                </span>{' '}
                                (<span className="font-mono">{parentTokenCost} Book Tokens</span>)
                                to unlock every chapter together.
                              </div>
                              <button
                                type="button"
                                disabled={unlockingId !== null}
                                onClick={() =>
                                  userTokens >= parentTokenCost
                                    ? handleUnlockWithTokens(parentBook.id)
                                    : navigate('wallet')
                                }
                                className="px-3.5 py-2 rounded-md border border-border-strong text-xs font-semibold text-ink hover:bg-subtle transition-colors cursor-pointer whitespace-nowrap shrink-0"
                              >
                                {userTokens >= parentTokenCost
                                  ? `Unlock full book (${parentTokenCost} Tokens)`
                                  : `Need ${parentTokenCost} Tokens`}
                              </button>
                            </div>
                          )}

                        <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-hairline text-xs text-muted">
                          <span className="inline-flex items-center gap-1.5">
                            <ShieldCheck className="w-3.5 h-3.5 text-deep-teal dark:text-fresh-mint" />
                            <span>
                              Instant server-verified Book Token unlock · Permanent library access ·
                              Writer earns monetary revenue
                            </span>
                          </span>
                          <button
                            type="button"
                            onClick={() => {
                              loadDetail();
                              refreshWalletSummary();
                            }}
                            className="inline-flex items-center gap-1 text-secondary hover:text-ink underline underline-offset-4 cursor-pointer"
                          >
                            <RefreshCw className="w-3 h-3" />
                            <span>Refresh access</span>
                          </button>
                        </div>
                      </div>
                    );
                  })()}
                </div>
              </div>
            )}
          </div>

          {/* Chapters List (for Book / Series) */}
          {(publication.format === 'book' || publication.format === 'series') &&
            chapters.length > 0 && (
              <section
                aria-labelledby="chapters-toc"
                className="mt-10 pt-8 border-t border-hairline"
              >
                <div className="flex items-center justify-between mb-4">
                  <h2 id="chapters-toc" className="font-serif text-2xl font-semibold text-ink">
                    Chapters
                  </h2>
                  <span className="text-xs text-muted tabular-nums">
                    {chapters.length} published ·{' '}
                    {publication.bookState === 'completed' ? 'Completed' : 'Ongoing'}
                  </span>
                </div>
                <div className="divide-y divide-hairline border-y border-hairline">
                  {chapters.map((chapter) => (
                    <button
                      key={chapter.id}
                      type="button"
                      onClick={() => openPublication(chapter.slug)}
                      className="w-full py-4 text-left flex items-center justify-between gap-4 hover:bg-subtle/40 px-2 -mx-2 rounded-md transition-colors cursor-pointer"
                    >
                      <div className="min-w-0">
                        <div className="font-serif text-base font-semibold text-ink">
                          {chapter.title}
                        </div>
                        <div className="mt-1 text-xs text-muted flex items-center gap-2">
                          <span>{chapter.publishedAt}</span>
                          <span aria-hidden="true">·</span>
                          <span className="tabular-nums">{chapter.readTimeMinutes} min</span>
                          <span aria-hidden="true">·</span>
                          {chapter.accessTier === 'paid' ? (
                            chapter.isLocked ? (
                              <span className="inline-flex items-center gap-1 text-apricot-ink font-medium font-mono tabular-nums">
                                <Lock className="w-3 h-3" />
                                {chapter.priceLabel || 'Paid'}
                              </span>
                            ) : (
                              <span className="inline-flex items-center gap-1 text-deep-teal dark:text-fresh-mint font-medium">
                                <Unlock className="w-3 h-3" />
                                Unlocked
                              </span>
                            )
                          ) : (
                            <span>Free</span>
                          )}
                        </div>
                      </div>
                      <ChevronRight className="w-4 h-4 text-muted shrink-0" />
                    </button>
                  ))}
                </div>
              </section>
            )}

          {/* Compiled Essays by Reference */}
          {compiledEssays.length > 0 && (
            <section
              aria-labelledby="compiled-essays-heading"
              className="mt-10 pt-8 border-t border-hairline"
            >
              <div className="mb-4">
                <h2
                  id="compiled-essays-heading"
                  className="font-serif text-2xl font-semibold text-ink"
                >
                  Included Essays in This Edition
                </h2>
                <p className="mt-1 text-xs text-secondary">
                  Linked directly from their canonical essay records without duplicating content.
                </p>
              </div>
              <div className="divide-y divide-hairline border-y border-hairline">
                {compiledEssays.map((essay, idx) => (
                  <button
                    key={essay.id}
                    type="button"
                    onClick={() => openPublication(essay.slug)}
                    className="w-full py-4 text-left flex items-start justify-between gap-4 hover:bg-subtle/40 px-2 -mx-2 rounded-md transition-colors cursor-pointer"
                  >
                    <div className="flex items-start gap-3 min-w-0">
                      <span className="font-mono text-xs text-muted pt-1 tabular-nums">
                        0{idx + 1}
                      </span>
                      <div className="min-w-0">
                        <div className="font-serif text-base font-semibold text-ink">
                          {essay.title}
                        </div>
                        <div className="mt-1 text-xs text-muted">
                          {essay.author?.displayName} · {essay.readTimeMinutes} min read
                        </div>
                      </div>
                    </div>
                    <ChevronRight className="w-4 h-4 text-muted shrink-0 mt-1" />
                  </button>
                ))}
              </div>
            </section>
          )}

          {/* Chapter Navigation */}
          {publication.format === 'chapter' && (prevChapter || nextChapter) && (
            <nav
              aria-label="Chapter navigation"
              className="mt-12 pt-6 border-t border-hairline grid grid-cols-1 sm:grid-cols-2 gap-4"
            >
              <div>
                {prevChapter && (
                  <button
                    type="button"
                    onClick={() => openPublication(prevChapter.slug)}
                    className="w-full p-4 rounded-lg border border-hairline hover:border-border-strong text-left transition-colors cursor-pointer"
                  >
                    <div className="text-xs text-muted inline-flex items-center gap-1">
                      <ArrowLeft className="w-3.5 h-3.5" />
                      <span>Previous chapter</span>
                    </div>
                    <div className="mt-1 font-serif text-sm font-semibold text-ink truncate">
                      {prevChapter.title}
                    </div>
                  </button>
                )}
              </div>
              <div>
                {nextChapter && (
                  <button
                    type="button"
                    onClick={() => openPublication(nextChapter.slug)}
                    className="w-full p-4 rounded-lg border border-hairline hover:border-border-strong text-left sm:text-right transition-colors cursor-pointer"
                  >
                    <div className="text-xs text-muted inline-flex items-center gap-1 sm:justify-end w-full">
                      <span>Next chapter</span>
                      <ArrowRight className="w-3.5 h-3.5" />
                    </div>
                    <div className="mt-1 font-serif text-sm font-semibold text-ink truncate">
                      {nextChapter.title}
                    </div>
                  </button>
                )}
              </div>
            </nav>
          )}

          {/* Engagement Bar */}
          <div className="mt-12 pt-6 border-t border-hairline flex flex-wrap items-center justify-between gap-4">
            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={handleLikeClick}
                className={`px-3.5 py-2 rounded-md border text-xs font-semibold inline-flex items-center gap-2 transition-colors tabular-nums cursor-pointer ${
                  isLiked
                    ? 'border-violet-ink bg-highlight text-ink'
                    : 'border-hairline text-secondary hover:border-border-strong hover:text-ink'
                }`}
              >
                <Heart className="w-4 h-4" fill={isLiked ? 'currentColor' : 'none'} />
                <span>{publication.likesCount}</span>
              </button>

              <a
                href="#discussion"
                className="px-3.5 py-2 rounded-md border border-hairline text-xs font-medium text-secondary hover:border-border-strong hover:text-ink inline-flex items-center gap-2 tabular-nums transition-colors"
              >
                <MessageCircle className="w-4 h-4" />
                <span>{totalCommentsCount} comments</span>
              </a>

              <button
                type="button"
                onClick={handleBookmarkClick}
                className={`px-3.5 py-2 rounded-md border text-xs font-medium inline-flex items-center gap-2 transition-colors cursor-pointer ${
                  isBookmarked
                    ? 'border-ink bg-highlight text-ink'
                    : 'border-hairline text-secondary hover:border-border-strong hover:text-ink'
                }`}
              >
                <Bookmark className="w-4 h-4" fill={isBookmarked ? 'currentColor' : 'none'} />
                <span>{isBookmarked ? 'Saved' : 'Save'}</span>
              </button>
            </div>

            {publication.tags.length > 0 && (
              <div className="text-xs text-muted flex flex-wrap items-center gap-x-2 gap-y-1">
                {publication.tags.map((tag, idx) => (
                  <span key={tag} className="inline-flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => navigate('explore', tag)}
                      className="hover:text-ink transition-colors cursor-pointer"
                    >
                      {tag}
                    </button>
                    {idx < publication.tags.length - 1 && <span aria-hidden="true">·</span>}
                  </span>
                ))}
              </div>
            )}
          </div>

          {/* Author Spotlight */}
          {author && (
            <section
              aria-label="About the writer"
              className="mt-10 p-6 rounded-lg bg-card border border-hairline flex flex-col sm:flex-row sm:items-center justify-between gap-5"
            >
              <div className="flex items-start gap-4 min-w-0">
                <button
                  type="button"
                  onClick={() => openWriter(author.handle)}
                  className="shrink-0 cursor-pointer"
                >
                  <Avatar user={author} size="lg" />
                </button>
                <div className="min-w-0">
                  <div className="text-xs text-muted">Written by</div>
                  <button
                    type="button"
                    onClick={() => openWriter(author.handle)}
                    className="font-serif text-xl font-semibold text-ink hover:text-secondary transition-colors cursor-pointer"
                  >
                    {author.displayName}
                  </button>
                  <p className="mt-1.5 text-sm text-body/90 leading-relaxed">{author.bio}</p>
                  <div className="mt-2 text-xs text-muted tabular-nums">
                    {author.location ? `${author.location} · ` : ''}
                    {author.followersCount} followers
                  </div>
                </div>
              </div>
              <div className="flex sm:flex-col gap-2 shrink-0">
                {!isOwner && (
                  <button
                    type="button"
                    onClick={handleFollowClick}
                    className={`px-4 py-2 rounded-md text-xs font-semibold whitespace-nowrap cursor-pointer ${
                      isFollowingAuthor
                        ? 'bg-highlight text-ink border border-hairline'
                        : 'bg-cta text-cta-fg hover:opacity-90'
                    }`}
                  >
                    {isFollowingAuthor ? 'Following' : 'Follow'}
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => openWriter(author.handle)}
                  className="px-4 py-2 rounded-md border border-hairline text-xs font-medium text-secondary hover:text-ink hover:border-border-strong whitespace-nowrap cursor-pointer"
                >
                  View profile
                </button>
              </div>
            </section>
          )}

          {/* Reader Reviews & Ratings */}
          {publication.status === 'published' && (
            <ReviewsSection
              publicationId={publication.id}
              authorId={publication.authorId}
              onSummaryChanged={(avg, count) => {
                setDetail((prev) =>
                  prev
                    ? {
                        ...prev,
                        publication: {
                          ...prev.publication,
                          averageRating: avg,
                          reviewsCount: count,
                        },
                      }
                    : prev,
                );
              }}
            />
          )}

          {/* Threaded Reader Discussion */}
          <section
            id="discussion"
            aria-labelledby="discussion-heading"
            className="mt-12 pt-8 border-t border-hairline"
          >
            <div className="flex items-baseline justify-between gap-3">
              <h2 id="discussion-heading" className="font-serif text-2xl font-semibold text-ink">
                Reader Discussion ({totalCommentsCount})
              </h2>
              {isOwner && (
                <span className="text-xs text-muted">Author moderation enabled</span>
              )}
            </div>

            {author?.allowComments === false && !isOwner ? (
              <div className="mt-5 p-4 rounded-lg bg-card border border-hairline text-xs text-secondary">
                The author has turned off new comments on their publications.
              </div>
            ) : currentUser ? (
              <form onSubmit={handleCommentSubmit} className="mt-5 space-y-3">
                <label htmlFor="comment-input" className="sr-only">
                  Add a response
                </label>
                <textarea
                  id="comment-input"
                  rows={3}
                  value={commentText}
                  onChange={(e) => setCommentText(e.target.value)}
                  placeholder="Share a reflection, question, or passage that stayed with you..."
                  className="w-full p-4 rounded-lg bg-card border border-hairline text-sm text-ink placeholder:text-muted focus:border-ink transition-colors resize-y"
                />
                <div className="flex items-center justify-between gap-3">
                  <span className="text-xs text-muted">
                    Posting as {currentUser.displayName} (@{currentUser.handle})
                  </span>
                  <button
                    type="submit"
                    disabled={!commentText.trim() || postingComment}
                    className="px-4 py-2 rounded-md bg-cta text-cta-fg text-xs font-semibold disabled:opacity-40 hover:opacity-90 transition-opacity cursor-pointer"
                  >
                    {postingComment ? 'Posting...' : 'Post response'}
                  </button>
                </div>
              </form>
            ) : (
              <div className="mt-5 p-5 rounded-lg bg-card border border-hairline flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <p className="text-sm text-secondary">Sign in to join the reader discussion.</p>
                <button
                  type="button"
                  onClick={() => requireSignIn()}
                  className="px-4 py-2 rounded-md bg-cta text-cta-fg text-xs font-semibold self-start sm:self-auto cursor-pointer"
                >
                  Sign in
                </button>
              </div>
            )}

            <div className="mt-8">
              {comments.length === 0 ? (
                <p className="py-6 text-sm text-muted">
                  No responses yet. Start the conversation above.
                </p>
              ) : (
                <>
                  <CommentThread
                    comments={comments}
                    contentAuthorId={publication.authorId}
                    onReply={handleReplyComment}
                    onEdit={handleEditComment}
                    onDelete={handleDeleteComment}
                    onToggleLike={handleToggleCommentLike}
                    maxReplyDepth={2}
                  />

                  {commentsHasMore && (
                    <div className="pt-4 text-center">
                      <button
                        type="button"
                        disabled={loadingMoreComments}
                        onClick={handleLoadMoreComments}
                        className="px-4 py-2 rounded-md border border-hairline text-xs font-medium text-ink hover:bg-subtle disabled:opacity-50 cursor-pointer"
                      >
                        {loadingMoreComments ? 'Loading comments...' : 'Load more comments'}
                      </button>
                    </div>
                  )}
                </>
              )}
            </div>
          </section>

          {/* Structured Below-Article Discovery Shelves */}
          {(() => {
            const handleRecOpen = (pub: Publication, surface: string) => {
              void apiRequest('/api/discovery/events', {
                method: 'POST',
                body: {
                  eventType: 'rec_click',
                  publicationId: pub.id,
                  sourceSurface: surface,
                },
              }).catch(() => {});
              openPublication(pub.slug);
            };

            const shelves: { id: string; title: string; items: Publication[]; surface: string }[] = [
              {
                id: 'rec-next',
                title: 'Recommended Next',
                items: recs?.recommendedNext ?? [],
                surface: 'reading:recommended_next',
              },
              {
                id: 'rec-genre',
                title: publication.genres[0]
                  ? `More From ${publication.genres[0]}`
                  : 'More From This Genre',
                items: recs?.moreFromGenre ?? [],
                surface: 'reading:more_from_genre',
              },
              {
                id: 'rec-similar',
                title: 'Similar Publications',
                items:
                  (recs?.similarPublications?.length ?? 0) > 0
                    ? recs!.similarPublications
                    : similar,
                surface: 'reading:similar',
              },
              {
                id: 'rec-writer',
                title: author ? `More From ${author.displayName}` : 'More From This Writer',
                items: recs?.moreFromWriter ?? [],
                surface: 'reading:more_from_writer',
              },
            ].filter((s) => s.items.length > 0);

            if (shelves.length === 0) return null;

            return (
              <div className="mt-12 space-y-10">
                {shelves.map((shelf) => (
                  <section
                    key={shelf.id}
                    aria-labelledby={shelf.id}
                    className="pt-8 border-t border-hairline"
                  >
                    <h2 id={shelf.id} className="font-serif text-2xl font-semibold text-ink mb-2">
                      {shelf.title}
                    </h2>
                    <div>
                      {shelf.items.map((item) => (
                        <PublicationCard
                          key={item.id}
                          publication={item}
                          variant="stream"
                          onOpenPublication={(p) => handleRecOpen(p, shelf.surface)}
                        />
                      ))}
                    </div>
                  </section>
                ))}
              </div>
            );
          })()}
        </article>
      </div>
    </AppShell>
  );
}
