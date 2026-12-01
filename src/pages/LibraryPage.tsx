import { useCallback, useEffect, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  Bookmark,
  BookOpen,
  Edit3,
  ExternalLink,
  Globe,
  HandCoins,
  Layers,
  Lock,
  Plus,
  Receipt,
  RotateCcw,
  Share2,
  Trash2,
} from 'lucide-react';
import { AppShell } from '../components/AppShell';
import { Avatar } from '../components/Avatar';
import { PublicationCard } from '../components/PublicationCard';
import { usePlatform } from '../context/PlatformContext';
import { apiRequest } from '../lib/api';
import { shareEntity } from '../lib/share';
import {
  CuratedCollectionItem,
  formatMoneyMinor,
  Publication,
  ReaderPurchaseItem,
  ReadingList,
  ReadingProgress,
  TokenUnlockItem,
  UserProfile,
  VaultCampaignSummary,
  VaultReaderContributionItem,
} from '../types/domain';

type LibraryTab = 'continue' | 'saved' | 'purchases' | 'vault' | 'lists' | 'following' | 'history';

interface LibraryResponse {
  progress: ReadingProgress[];
  saved: Publication[];
  readingLists: ReadingList[];
  followedReadingLists?: ReadingList[];
  followedCollections?: CuratedCollectionItem[];
  followedWriters: UserProfile[];
  followingIds: string[];
}

export function LibraryPage() {
  const {
    currentUser,
    toggleFollow,
    openPublication,
    openWriter,
    navigate,
    showToast,
  } = usePlatform();

  const [activeTab, setActiveTab] = useState<LibraryTab>('continue');
  const [data, setData] = useState<LibraryResponse | null>(null);
  const [purchases, setPurchases] = useState<ReaderPurchaseItem[]>([]);
  const [tokenUnlocks, setTokenUnlocks] = useState<TokenUnlockItem[]>([]);
  const [vaultSaved, setVaultSaved] = useState<VaultCampaignSummary[]>([]);
  const [vaultContributions, setVaultContributions] = useState<VaultReaderContributionItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [refundTargetId, setRefundTargetId] = useState<string | null>(null);
  const [refundReason, setRefundReason] = useState('');
  const [submittingRefund, setSubmittingRefund] = useState(false);
  const [unlockRefundTargetId, setUnlockRefundTargetId] = useState<string | null>(null);
  const [unlockRefundReason, setUnlockRefundReason] = useState('');
  const [submittingUnlockRefund, setSubmittingUnlockRefund] = useState(false);

  const [vaultRefundTargetId, setVaultRefundTargetId] = useState<string | null>(null);
  const [vaultRefundReason, setVaultRefundReason] = useState('');
  const [submittingVaultRefund, setSubmittingVaultRefund] = useState(false);

  const [showNewListForm, setShowNewListForm] = useState(false);
  const [newListTitle, setNewListTitle] = useState('');
  const [newListDesc, setNewListDesc] = useState('');
  const [newListPublic, setNewListPublic] = useState(true);
  const [creatingList, setCreatingList] = useState(false);

  const [editingListId, setEditingListId] = useState<string | null>(null);
  const [editListTitle, setEditListTitle] = useState('');
  const [editListDesc, setEditListDesc] = useState('');
  const [editListPublic, setEditListPublic] = useState(true);
  const [savingListEdit, setSavingListEdit] = useState(false);

  const loadLibrary = useCallback(async () => {
    if (!currentUser) {
      setData(null);
      setPurchases([]);
      setTokenUnlocks([]);
      setVaultSaved([]);
      setVaultContributions([]);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const [libRes, purRes, unlockRes, vaultRes] = await Promise.all([
        apiRequest<LibraryResponse>('/api/library', { requireToken: true }),
        apiRequest<{ purchases: ReaderPurchaseItem[] }>('/api/reader/purchases', {
          requireToken: true,
        }).catch(() => ({ purchases: [] })),
        apiRequest<{ unlocks: TokenUnlockItem[] }>('/api/reader/unlocks', {
          requireToken: true,
        }).catch(() => ({ unlocks: [] })),
        apiRequest<{
          savedCampaigns: VaultCampaignSummary[];
          contributions: VaultReaderContributionItem[];
        }>('/api/reader/vault', { requireToken: true }).catch(() => ({
          savedCampaigns: [],
          contributions: [],
        })),
      ]);
      setData(libRes);
      setPurchases(purRes.purchases);
      setTokenUnlocks(unlockRes.unlocks);
      setVaultSaved(vaultRes.savedCampaigns);
      setVaultContributions(vaultRes.contributions);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load library.');
    } finally {
      setLoading(false);
    }
  }, [currentUser]);

  useEffect(() => {
    loadLibrary();
  }, [loadLibrary]);

  const handleSubmitRefund = async (e: React.FormEvent, purchaseId: string) => {
    e.preventDefault();
    if (refundReason.trim().length < 5) {
      showToast('Please briefly explain your refund request.');
      return;
    }
    setSubmittingRefund(true);
    try {
      await apiRequest(`/api/reader/purchases/${encodeURIComponent(purchaseId)}/refund`, {
        method: 'POST',
        body: { reason: refundReason.trim() },
        requireToken: true,
      });
      setRefundTargetId(null);
      setRefundReason('');
      showToast('Refund request submitted for admin review');
      await loadLibrary();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not submit refund request.');
    } finally {
      setSubmittingRefund(false);
    }
  };

  const handleSubmitUnlockRefund = async (e: React.FormEvent, unlockId: string) => {
    e.preventDefault();
    if (unlockRefundReason.trim().length < 5) {
      showToast('Please briefly explain your unlock refund request.');
      return;
    }
    setSubmittingUnlockRefund(true);
    try {
      await apiRequest('/api/wallet/refunds', {
        method: 'POST',
        body: {
          refundScope: 'token_unlock',
          targetId: unlockId,
          reason: unlockRefundReason.trim(),
        },
        requireToken: true,
      });
      setUnlockRefundTargetId(null);
      setUnlockRefundReason('');
      showToast('Token unlock refund request submitted for admin review');
      await loadLibrary();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not submit refund request.');
    } finally {
      setSubmittingUnlockRefund(false);
    }
  };

  const handleUnsaveCampaign = async (campaignId: string) => {
    try {
      await apiRequest(`/api/vault/campaigns/${encodeURIComponent(campaignId)}/save`, {
        method: 'POST',
        requireToken: true,
      });
      showToast('Removed campaign from saved list');
      await loadLibrary();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not update saved campaigns.');
    }
  };

  const handleSubmitVaultRefund = async (e: React.FormEvent, contributionId: string) => {
    e.preventDefault();
    if (vaultRefundReason.trim().length < 5) {
      showToast('Please briefly explain your contribution refund request.');
      return;
    }
    setSubmittingVaultRefund(true);
    try {
      await apiRequest(
        `/api/reader/vault/contributions/${encodeURIComponent(contributionId)}/refund`,
        {
          method: 'POST',
          body: { reason: vaultRefundReason.trim() },
          requireToken: true,
        },
      );
      setVaultRefundTargetId(null);
      setVaultRefundReason('');
      showToast('Book Vault refund request submitted for admin review');
      await loadLibrary();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not submit refund request.');
    } finally {
      setSubmittingVaultRefund(false);
    }
  };

  const handleCreateList = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newListTitle.trim()) return;
    setCreatingList(true);
    try {
      await apiRequest('/api/reading-lists', {
        method: 'POST',
        body: {
          title: newListTitle.trim(),
          description: newListDesc.trim(),
          isPublic: newListPublic,
        },
        requireToken: true,
      });
      setNewListTitle('');
      setNewListDesc('');
      setShowNewListForm(false);
      showToast('Reading list created');
      await loadLibrary();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not create list');
    } finally {
      setCreatingList(false);
    }
  };

  const handleRemoveFromList = async (listId: string, publicationId: string) => {
    try {
      await apiRequest(`/api/reading-lists/${encodeURIComponent(listId)}/items`, {
        method: 'POST',
        body: { publicationId },
        requireToken: true,
      });
      showToast('Removed from reading list');
      await loadLibrary();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not update list');
    }
  };

  const handleStartEditList = (list: ReadingList) => {
    setEditingListId(list.id);
    setEditListTitle(list.title);
    setEditListDesc(list.description ?? '');
    setEditListPublic(list.isPublic);
  };

  const handleSaveEditList = async (e: React.FormEvent, listId: string) => {
    e.preventDefault();
    if (!editListTitle.trim()) return;
    setSavingListEdit(true);
    try {
      await apiRequest(`/api/reading-lists/${encodeURIComponent(listId)}`, {
        method: 'PATCH',
        body: {
          title: editListTitle.trim(),
          description: editListDesc.trim(),
          isPublic: editListPublic,
        },
        requireToken: true,
      });
      setEditingListId(null);
      showToast('Reading list updated');
      await loadLibrary();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not update reading list.');
    } finally {
      setSavingListEdit(false);
    }
  };

  const handleDeleteList = async (listId: string) => {
    try {
      await apiRequest(`/api/reading-lists/${encodeURIComponent(listId)}`, {
        method: 'DELETE',
        requireToken: true,
      });
      showToast('Reading list deleted');
      await loadLibrary();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not delete reading list.');
    }
  };

  const handleReorderList = async (list: ReadingList, index: number, direction: -1 | 1) => {
    const pubs = list.publications ?? [];
    const targetIdx = index + direction;
    if (targetIdx < 0 || targetIdx >= pubs.length) return;
    const nextOrder = pubs.map((p) => p.id);
    [nextOrder[index], nextOrder[targetIdx]] = [nextOrder[targetIdx], nextOrder[index]];
    try {
      await apiRequest(`/api/reading-lists/${encodeURIComponent(list.id)}/order`, {
        method: 'PUT',
        body: { publicationIds: nextOrder },
        requireToken: true,
      });
      await loadLibrary();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not reorder items.');
    }
  };

  const handleUnfollowReadingList = async (listId: string) => {
    try {
      await apiRequest(`/api/reading-lists/${encodeURIComponent(listId)}/follow`, {
        method: 'POST',
        requireToken: true,
      });
      showToast('Removed from followed lists');
      await loadLibrary();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not update followed list.');
    }
  };

  const handleUnfollowCollection = async (collectionId: string) => {
    try {
      await apiRequest(`/api/collections/${encodeURIComponent(collectionId)}/follow`, {
        method: 'POST',
        requireToken: true,
      });
      showToast('Unfollowed collection');
      await loadLibrary();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not update collection.');
    }
  };

  const handleUnfollow = async (writerId: string) => {
    await toggleFollow(writerId);
    await loadLibrary();
  };

  if (!currentUser) {
    return (
      <AppShell>
        <div className="py-16 text-center space-y-4">
          <h1 className="font-serif text-3xl font-semibold text-ink">Your Reading Library</h1>
          <p className="text-sm text-secondary max-w-md mx-auto">
            Sign in to sync your reading progress, bookmarks, reading lists, and followed writers
            across devices.
          </p>
          <button
            type="button"
            onClick={() => navigate('auth')}
            className="px-5 py-2.5 rounded-lg bg-cta text-cta-fg text-sm font-semibold cursor-pointer"
          >
            Sign in or register
          </button>
        </div>
      </AppShell>
    );
  }

  const continueItems = (data?.progress ?? []).filter((r) => r.percent < 100 && r.publication);
  const historyItems = (data?.progress ?? []).filter((r) => r.publication);
  const savedPublications = data?.saved ?? [];
  const personalLists = data?.readingLists ?? [];
  const followedReadingLists = data?.followedReadingLists ?? [];
  const followedCollections = data?.followedCollections ?? [];
  const followedWriters = data?.followedWriters ?? [];

  const tabs: { id: LibraryTab; label: string; count: number }[] = [
    { id: 'continue', label: 'Continue Reading', count: continueItems.length },
    { id: 'saved', label: 'Saved', count: savedPublications.length },
    {
      id: 'purchases',
      label: 'Unlocked & Purchases',
      count:
        tokenUnlocks.filter((u) => u.status === 'completed').length +
        purchases.filter((p) => p.accessStatus === 'active').length,
    },
    {
      id: 'vault',
      label: 'Book Vault',
      count:
        vaultSaved.length +
        vaultContributions.filter((c) => c.contributionStatus === 'completed').length,
    },
    {
      id: 'lists',
      label: 'Lists & Collections',
      count: personalLists.length + followedReadingLists.length + followedCollections.length,
    },
    { id: 'following', label: 'Followed Writers', count: followedWriters.length },
    { id: 'history', label: 'History', count: historyItems.length },
  ];

  return (
    <AppShell>
      <header className="pb-6 border-b border-hairline">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
          <div>
            <h1 className="font-serif text-3xl sm:text-[34px] font-semibold tracking-tight text-ink">
              Your Library
            </h1>
            <p className="mt-1.5 text-sm text-secondary">
              Reading progress, saved essays, personal lists, and writers you follow.
            </p>
          </div>
          <button
            type="button"
            onClick={() => {
              setActiveTab('lists');
              setShowNewListForm(true);
            }}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-md bg-cta text-cta-fg text-xs font-semibold hover:opacity-90 transition-opacity self-start sm:self-auto whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span>New reading list</span>
          </button>
        </div>

        <div
          role="tablist"
          aria-label="Library sections"
          className="mt-6 flex items-center gap-1.5 overflow-x-auto pb-1"
        >
          {tabs.map((tab) => {
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                role="tab"
                type="button"
                aria-selected={active}
                onClick={() => setActiveTab(tab.id)}
                className={`px-3.5 py-2 rounded-md text-xs font-medium inline-flex items-center gap-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  active
                    ? 'bg-cta text-cta-fg'
                    : 'text-secondary hover:text-ink hover:bg-subtle/70'
                }`}
              >
                <span>{tab.label}</span>
                <span className="font-mono text-[11px] opacity-80 tabular-nums">{tab.count}</span>
              </button>
            );
          })}
        </div>
      </header>

      {error && <div className="py-8 text-sm text-secondary">{error}</div>}
      {loading && !data ? (
        <div className="py-8 space-y-5" aria-busy="true">
          <div className="h-28 rounded-lg bg-elevated animate-pulse" />
          <div className="h-28 rounded-lg bg-elevated animate-pulse" />
        </div>
      ) : (
        <>
          {activeTab === 'continue' && (
            <section className="py-4">
              {continueItems.length === 0 ? (
                <div className="py-14 text-center space-y-3">
                  <p className="text-sm text-secondary">No unfinished publications in progress.</p>
                  <button
                    type="button"
                    onClick={() => navigate('discover')}
                    className="px-4 py-2 rounded-md bg-cta text-cta-fg text-xs font-semibold cursor-pointer"
                  >
                    Explore Discover
                  </button>
                </div>
              ) : (
                continueItems.map((item) => (
                  <PublicationCard
                    key={item.publicationId}
                    publication={item.publication!}
                    variant="stream"
                    progressPercent={item.percent}
                    onUpdated={loadLibrary}
                  />
                ))
              )}
            </section>
          )}

          {activeTab === 'saved' && (
            <section className="py-4">
              {savedPublications.length === 0 ? (
                <div className="py-14 text-center space-y-3">
                  <p className="text-sm text-secondary">
                    Bookmark any essay, poem, or book to keep it ready here.
                  </p>
                  <button
                    type="button"
                    onClick={() => navigate('discover')}
                    className="px-4 py-2 rounded-md bg-cta text-cta-fg text-xs font-semibold cursor-pointer"
                  >
                    Browse publications
                  </button>
                </div>
              ) : (
                savedPublications.map((pub) => (
                  <PublicationCard
                    key={pub.id}
                    publication={pub}
                    variant="stream"
                    onUpdated={loadLibrary}
                  />
                ))
              )}
            </section>
          )}

          {activeTab === 'purchases' && (
            <section className="py-6 space-y-6">
              {tokenUnlocks.length === 0 && purchases.length === 0 ? (
                <div className="py-14 text-center space-y-3 bg-card border border-hairline rounded-lg px-6">
                  <Receipt className="w-7 h-7 mx-auto text-muted" />
                  <h2 className="font-serif text-xl font-semibold text-ink">
                    No unlocked editions yet
                  </h2>
                  <p className="text-sm text-secondary max-w-md mx-auto">
                    Paid essays, poetry collections, chapters, and books you unlock with Book
                    Tokens appear here with permanent reading access.
                  </p>
                  <div className="flex items-center justify-center gap-2 pt-1">
                    <button
                      type="button"
                      onClick={() => navigate('wallet')}
                      className="px-4 py-2 rounded-md bg-cta text-cta-fg text-xs font-semibold cursor-pointer"
                    >
                      Open Wallet &amp; Book Tokens
                    </button>
                    <button
                      type="button"
                      onClick={() => navigate('explore')}
                      className="px-4 py-2 rounded-md border border-hairline text-xs font-medium text-ink hover:bg-subtle cursor-pointer"
                    >
                      Explore publications
                    </button>
                  </div>
                </div>
              ) : (
                <>
                  {tokenUnlocks.length > 0 && (
                    <div className="space-y-3">
                      <div className="flex items-center justify-between gap-2">
                        <h2 className="text-sm font-semibold text-ink">
                          Unlocked with Book Tokens ({tokenUnlocks.length})
                        </h2>
                        <button
                          type="button"
                          onClick={() => navigate('wallet')}
                          className="text-xs font-medium text-secondary hover:text-ink cursor-pointer"
                        >
                          View Wallet history
                        </button>
                      </div>
                      {tokenUnlocks.map((u) => (
                        <div
                          key={u.id}
                          className="p-5 rounded-lg bg-card border border-hairline space-y-3"
                        >
                          <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                            <div className="min-w-0 space-y-1">
                              <div className="flex flex-wrap items-center gap-2 text-[11px] text-muted">
                                <span
                                  className={`font-semibold capitalize ${
                                    u.status === 'completed'
                                      ? 'text-deep-teal dark:text-fresh-mint'
                                      : 'text-apricot-ink'
                                  }`}
                                >
                                  {u.status === 'completed' ? 'Unlocked' : u.status}
                                </span>
                                <span aria-hidden="true">·</span>
                                <span className="capitalize">{u.publicationFormat}</span>
                                <span aria-hidden="true">·</span>
                                <span>Book Tokens</span>
                                {u.isTest && (
                                  <>
                                    <span aria-hidden="true">·</span>
                                    <span className="font-mono text-violet-ink">Test mode</span>
                                  </>
                                )}
                              </div>
                              <h3 className="font-serif text-lg font-semibold text-ink">
                                {u.publicationTitle}
                              </h3>
                              <div className="text-xs text-muted flex flex-wrap items-center gap-2">
                                {u.writerName && <span>by {u.writerName}</span>}
                                <span aria-hidden="true">·</span>
                                <span>{u.createdAt}</span>
                                <span aria-hidden="true">·</span>
                                <span className="font-mono text-[11px]">{u.reference}</span>
                              </div>
                            </div>

                            <div className="flex sm:flex-col items-center sm:items-end justify-between gap-2 shrink-0">
                              <div className="font-mono text-sm font-semibold text-ink tabular-nums">
                                {u.tokensCharged} Book Tokens
                              </div>
                              <div className="flex items-center gap-2">
                                {u.status === 'completed' && u.publicationSlug && (
                                  <button
                                    type="button"
                                    onClick={() => openPublication(u.publicationSlug)}
                                    className="px-3 py-1.5 rounded-md bg-cta text-cta-fg text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                                  >
                                    <BookOpen className="w-3.5 h-3.5" />
                                    <span>Read now</span>
                                  </button>
                                )}
                                {u.status === 'completed' && (
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setUnlockRefundTargetId(
                                        unlockRefundTargetId === u.id ? null : u.id,
                                      );
                                      setUnlockRefundReason('');
                                    }}
                                    className="px-2.5 py-1.5 rounded-md border border-hairline text-xs text-secondary hover:text-ink inline-flex items-center gap-1 cursor-pointer"
                                  >
                                    <RotateCcw className="w-3 h-3" />
                                    <span>Refund</span>
                                  </button>
                                )}
                              </div>
                            </div>
                          </div>

                          {unlockRefundTargetId === u.id && (
                            <form
                              onSubmit={(e) => handleSubmitUnlockRefund(e, u.id)}
                              className="pt-3 border-t border-hairline space-y-2.5"
                            >
                              <label className="block text-xs font-medium text-secondary">
                                Reason for Book Token unlock refund request (reviewed by platform
                                administration)
                              </label>
                              <textarea
                                rows={2}
                                required
                                value={unlockRefundReason}
                                onChange={(e) => setUnlockRefundReason(e.target.value)}
                                placeholder="Describe why you are requesting a token refund..."
                                className="w-full px-3 py-2 rounded-md bg-canvas border border-hairline text-xs text-ink"
                              />
                              <div className="flex items-center justify-end gap-2">
                                <button
                                  type="button"
                                  onClick={() => setUnlockRefundTargetId(null)}
                                  className="px-3 py-1.5 text-xs text-secondary hover:text-ink cursor-pointer"
                                >
                                  Cancel
                                </button>
                                <button
                                  type="submit"
                                  disabled={submittingUnlockRefund}
                                  className="px-3.5 py-1.5 rounded-md bg-cta text-cta-fg text-xs font-semibold cursor-pointer disabled:opacity-60"
                                >
                                  {submittingUnlockRefund
                                    ? 'Submitting...'
                                    : 'Submit refund request'}
                                </button>
                              </div>
                            </form>
                          )}
                        </div>
                      ))}
                    </div>
                  )}

                  {purchases.length > 0 && (
                    <div className="space-y-3">
                      <h2 className="text-sm font-semibold text-ink">
                        Direct Checkout Purchases ({purchases.length})
                      </h2>
                  {purchases.map((item) => {
                    const isUnlocked = item.accessStatus === 'active';
                    const isPendingAttempt = item.paymentStatus === 'pending' && item.id.startsWith('attempt-');
                    const canRequestRefund =
                      !item.id.startsWith('attempt-') &&
                      item.purchaseStatus === 'completed' &&
                      !item.refundStatus;

                    return (
                      <div
                        key={item.id}
                        className="p-5 rounded-lg bg-card border border-hairline space-y-3"
                      >
                        <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                          <div className="min-w-0 space-y-1">
                            <div className="flex flex-wrap items-center gap-2 text-[11px]">
                              <span
                                className={`px-2 py-0.5 rounded font-medium capitalize ${
                                  item.paymentStatus === 'successful'
                                    ? 'bg-highlight text-ink'
                                    : item.paymentStatus === 'pending'
                                      ? 'bg-elevated text-apricot-ink border border-hairline'
                                      : 'bg-elevated text-secondary border border-hairline'
                                }`}
                              >
                                Payment: {item.paymentStatus}
                              </span>
                              <span
                                className={`px-2 py-0.5 rounded font-medium capitalize ${
                                  isUnlocked
                                    ? 'bg-elevated text-deep-teal dark:text-fresh-mint border border-hairline'
                                    : 'bg-elevated text-muted border border-hairline'
                                }`}
                              >
                                Access: {isUnlocked ? 'Unlocked' : item.accessStatus}
                              </span>
                              {item.isTest && (
                                <span className="px-2 py-0.5 rounded bg-elevated font-mono text-violet-ink border border-hairline">
                                  Test mode
                                </span>
                              )}
                              {item.refundStatus && (
                                <span className="px-2 py-0.5 rounded bg-elevated text-apricot-ink border border-hairline capitalize">
                                  Refund: {item.refundStatus.replace('_', ' ')}
                                </span>
                              )}
                            </div>

                            <h3 className="font-serif text-lg font-semibold text-ink">
                              {item.publicationTitle}
                            </h3>
                            <div className="text-xs text-muted flex flex-wrap items-center gap-2">
                              <span>by {item.writerName}</span>
                              <span aria-hidden="true">·</span>
                              <span className="capitalize">{item.publicationFormat}</span>
                              <span aria-hidden="true">·</span>
                              <span>{item.purchasedAt}</span>
                              <span aria-hidden="true">·</span>
                              <span className="font-mono text-[11px]">{item.txRef}</span>
                            </div>
                          </div>

                          <div className="flex sm:flex-col items-center sm:items-end justify-between gap-2 shrink-0">
                            <div className="font-mono text-base font-semibold text-ink tabular-nums">
                              {formatMoneyMinor(item.amountPaidMinor, item.currency, item.minorUnits)}
                            </div>
                            <div className="flex items-center gap-2">
                              {isUnlocked && item.publicationSlug && (
                                <button
                                  type="button"
                                  onClick={() => openPublication(item.publicationSlug)}
                                  className="px-3 py-1.5 rounded-md bg-cta text-cta-fg text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                                >
                                  <BookOpen className="w-3.5 h-3.5" />
                                  <span>Read now</span>
                                </button>
                              )}
                              {isPendingAttempt && (
                                <button
                                  type="button"
                                  onClick={() => navigate('checkout', item.txRef)}
                                  className="px-3 py-1.5 rounded-md border border-border-strong text-xs font-semibold text-ink hover:bg-subtle cursor-pointer"
                                >
                                  Resume / Verify
                                </button>
                              )}
                              {canRequestRefund && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    setRefundTargetId(refundTargetId === item.id ? null : item.id);
                                    setRefundReason('');
                                  }}
                                  className="px-2.5 py-1.5 rounded-md border border-hairline text-xs text-secondary hover:text-ink inline-flex items-center gap-1 cursor-pointer"
                                >
                                  <RotateCcw className="w-3 h-3" />
                                  <span>Refund</span>
                                </button>
                              )}
                            </div>
                          </div>
                        </div>

                        {refundTargetId === item.id && (
                          <form
                            onSubmit={(e) => handleSubmitRefund(e, item.id)}
                            className="pt-3 border-t border-hairline space-y-2.5"
                          >
                            <label className="block text-xs font-medium text-secondary">
                              Reason for refund request (reviewed by platform administration; approved refunds revoke access)
                            </label>
                            <textarea
                              rows={2}
                              required
                              value={refundReason}
                              onChange={(e) => setRefundReason(e.target.value)}
                              placeholder="Describe why you are requesting a refund..."
                              className="w-full px-3 py-2 rounded-md bg-canvas border border-hairline text-xs text-ink"
                            />
                            <div className="flex items-center justify-end gap-2">
                              <button
                                type="button"
                                onClick={() => setRefundTargetId(null)}
                                className="px-3 py-1.5 text-xs text-secondary hover:text-ink cursor-pointer"
                              >
                                Cancel
                              </button>
                              <button
                                type="submit"
                                disabled={submittingRefund}
                                className="px-3.5 py-1.5 rounded-md bg-cta text-cta-fg text-xs font-semibold cursor-pointer disabled:opacity-60"
                              >
                                {submittingRefund ? 'Submitting...' : 'Submit refund request'}
                              </button>
                            </div>
                          </form>
                        )}
                      </div>
                    );
                  })}
                    </div>
                  )}
                </>
              )}
            </section>
          )}

          {activeTab === 'vault' && (
            <section className="py-6 space-y-8">
              {/* Saved Campaigns */}
              <div className="space-y-4">
                <div className="flex items-center justify-between gap-2">
                  <h2 className="text-sm font-semibold text-ink">
                    Saved Book Vault Campaigns ({vaultSaved.length})
                  </h2>
                  <button
                    type="button"
                    onClick={() => navigate('vault')}
                    className="text-xs font-medium text-secondary hover:text-ink cursor-pointer"
                  >
                    Explore Book Vault
                  </button>
                </div>

                {vaultSaved.length === 0 ? (
                  <div className="py-10 text-center space-y-3 bg-card border border-hairline rounded-lg px-6">
                    <Bookmark className="w-6 h-6 mx-auto text-muted" />
                    <p className="text-sm text-secondary">
                      Save campaigns you want to follow for writer progress updates and milestones.
                    </p>
                    <button
                      type="button"
                      onClick={() => navigate('vault')}
                      className="px-4 py-2 rounded-md bg-cta text-cta-fg text-xs font-semibold cursor-pointer"
                    >
                      Browse Book Vault
                    </button>
                  </div>
                ) : (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    {vaultSaved.map((camp) => (
                      <div
                        key={camp.id}
                        className="p-5 rounded-lg bg-card border border-hairline flex flex-col justify-between gap-4"
                      >
                        <div className="space-y-2">
                          <div className="flex items-center justify-between gap-2 text-[11px] text-muted">
                            <span className="truncate">{camp.categoryName}</span>
                            <span className="capitalize font-medium text-secondary">
                              {camp.status.replace('_', ' ')}
                            </span>
                          </div>
                          <button
                            type="button"
                            onClick={() => navigate('vault', camp.slug)}
                            className="text-left font-serif text-lg font-semibold text-ink hover:text-secondary cursor-pointer block"
                          >
                            {camp.title}
                          </button>
                          <p className="text-xs text-secondary line-clamp-2">{camp.shortSummary}</p>
                        </div>

                        <div className="space-y-2 pt-3 border-t border-hairline">
                          <div className="h-1.5 rounded-full bg-elevated overflow-hidden">
                            <div
                              className="h-full rounded-full bg-deep-teal dark:bg-fresh-mint"
                              style={{
                                width: `${Math.min(100, Math.max(0, camp.financials.percentFunded))}%`,
                              }}
                            />
                          </div>
                          <div className="flex items-center justify-between text-xs tabular-nums">
                            <span className="font-mono font-semibold text-ink">
                              {formatMoneyMinor(
                                camp.financials.grossRaisedMinor,
                                camp.currency,
                                camp.minorUnits,
                              )}
                            </span>
                            <span className="text-muted">
                              {camp.financials.percentFunded}% of{' '}
                              {formatMoneyMinor(
                                camp.fundingTargetMinor,
                                camp.currency,
                                camp.minorUnits,
                              )}
                            </span>
                          </div>
                          <div className="flex items-center justify-between pt-1">
                            <button
                              type="button"
                              onClick={() => navigate('vault', camp.slug)}
                              className="text-xs font-semibold text-ink hover:text-secondary cursor-pointer"
                            >
                              View campaign
                            </button>
                            <button
                              type="button"
                              onClick={() => handleUnsaveCampaign(camp.id)}
                              className="text-xs text-muted hover:text-ink cursor-pointer"
                            >
                              Remove
                            </button>
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Contribution History */}
              <div className="space-y-4">
                <h2 className="text-sm font-semibold text-ink">
                  My Contributions &amp; Receipts ({vaultContributions.length})
                </h2>

                {vaultContributions.length === 0 ? (
                  <div className="py-10 text-center space-y-3 bg-card border border-hairline rounded-lg px-6">
                    <HandCoins className="w-6 h-6 mx-auto text-muted" />
                    <p className="text-sm text-secondary max-w-md mx-auto">
                      Verified contributions you make to writers’ publishing campaigns appear here
                      with receipts and refund review options.
                    </p>
                  </div>
                ) : (
                  <div className="space-y-3">
                    {vaultContributions.map((item) => {
                      const isPendingAttempt =
                        item.paymentStatus === 'pending' && item.id.startsWith('attempt-');
                      const canRequestRefund =
                        !item.id.startsWith('attempt-') &&
                        item.contributionStatus === 'completed' &&
                        !item.refundStatus;

                      return (
                        <div
                          key={item.id}
                          className="p-5 rounded-lg bg-card border border-hairline space-y-3"
                        >
                          <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                            <div className="min-w-0 space-y-1">
                              <div className="flex flex-wrap items-center gap-2 text-[11px]">
                                <span
                                  className={`px-2 py-0.5 rounded font-medium capitalize ${
                                    item.paymentStatus === 'successful'
                                      ? 'bg-highlight text-ink'
                                      : item.paymentStatus === 'pending'
                                        ? 'bg-elevated text-apricot-ink border border-hairline'
                                        : 'bg-elevated text-secondary border border-hairline'
                                  }`}
                                >
                                  Payment: {item.paymentStatus}
                                </span>
                                {item.isAnonymous && (
                                  <span className="px-2 py-0.5 rounded bg-elevated text-secondary border border-hairline">
                                    Anonymous supporter
                                  </span>
                                )}
                                {item.isTest && (
                                  <span className="px-2 py-0.5 rounded bg-elevated font-mono text-violet-ink border border-hairline">
                                    Test mode
                                  </span>
                                )}
                                {item.refundStatus && (
                                  <span className="px-2 py-0.5 rounded bg-elevated text-apricot-ink border border-hairline capitalize">
                                    Refund: {item.refundStatus.replace('_', ' ')}
                                  </span>
                                )}
                              </div>

                              <button
                                type="button"
                                onClick={() => navigate('vault', item.campaignSlug)}
                                className="text-left font-serif text-lg font-semibold text-ink hover:text-secondary cursor-pointer block"
                              >
                                {item.campaignTitle}
                              </button>
                              <div className="text-xs text-muted flex flex-wrap items-center gap-2">
                                <span>by {item.writerName}</span>
                                <span aria-hidden="true">·</span>
                                <span>{item.contributedAt}</span>
                                <span aria-hidden="true">·</span>
                                <span className="font-mono text-[11px]">{item.txRef}</span>
                              </div>
                              {item.rewardTitle && (
                                <div className="text-xs text-secondary">
                                  Recognition: {item.rewardTitle}
                                </div>
                              )}
                              {item.supporterMessage && (
                                <p className="text-xs text-body/90 italic pt-0.5">
                                  “{item.supporterMessage}”
                                </p>
                              )}
                            </div>

                            <div className="flex sm:flex-col items-center sm:items-end justify-between gap-2 shrink-0">
                              <div className="font-mono text-base font-semibold text-ink tabular-nums">
                                {formatMoneyMinor(item.amountMinor, item.currency, item.minorUnits)}
                              </div>
                              <div className="flex items-center gap-2">
                                <button
                                  type="button"
                                  onClick={() => navigate('vault', item.campaignSlug)}
                                  className="px-3 py-1.5 rounded-md border border-hairline text-xs font-medium text-ink hover:bg-subtle cursor-pointer"
                                >
                                  Open campaign
                                </button>
                                {isPendingAttempt && (
                                  <button
                                    type="button"
                                    onClick={() => navigate('vault-checkout', item.txRef)}
                                    className="px-3 py-1.5 rounded-md bg-cta text-cta-fg text-xs font-semibold cursor-pointer"
                                  >
                                    Resume / Verify
                                  </button>
                                )}
                                {canRequestRefund && (
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setVaultRefundTargetId(
                                        vaultRefundTargetId === item.id ? null : item.id,
                                      );
                                      setVaultRefundReason('');
                                    }}
                                    className="px-2.5 py-1.5 rounded-md border border-hairline text-xs text-secondary hover:text-ink inline-flex items-center gap-1 cursor-pointer"
                                  >
                                    <RotateCcw className="w-3 h-3" />
                                    <span>Refund</span>
                                  </button>
                                )}
                              </div>
                            </div>
                          </div>

                          {vaultRefundTargetId === item.id && (
                            <form
                              onSubmit={(e) => handleSubmitVaultRefund(e, item.id)}
                              className="pt-3 border-t border-hairline space-y-2.5"
                            >
                              <label className="block text-xs font-medium text-secondary">
                                Reason for Book Vault contribution refund request (reviewed by
                                platform administration)
                              </label>
                              <textarea
                                rows={2}
                                required
                                value={vaultRefundReason}
                                onChange={(e) => setVaultRefundReason(e.target.value)}
                                placeholder="Explain why you are requesting a refund for this contribution..."
                                className="w-full px-3 py-2 rounded-md bg-canvas border border-hairline text-xs text-ink"
                              />
                              <div className="flex items-center justify-end gap-2">
                                <button
                                  type="button"
                                  onClick={() => setVaultRefundTargetId(null)}
                                  className="px-3 py-1.5 text-xs text-secondary hover:text-ink cursor-pointer"
                                >
                                  Cancel
                                </button>
                                <button
                                  type="submit"
                                  disabled={submittingVaultRefund}
                                  className="px-3.5 py-1.5 rounded-md bg-cta text-cta-fg text-xs font-semibold cursor-pointer disabled:opacity-60"
                                >
                                  {submittingVaultRefund
                                    ? 'Submitting...'
                                    : 'Submit refund request'}
                                </button>
                              </div>
                            </form>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </section>
          )}

          {activeTab === 'lists' && (
            <section className="py-6 space-y-6">
              {showNewListForm && (
                <form
                  onSubmit={handleCreateList}
                  className="p-6 rounded-lg bg-card border border-hairline space-y-4"
                >
                  <h2 className="text-base font-semibold text-ink">Create a Reading List</h2>
                  <div className="space-y-3">
                    <div>
                      <label htmlFor="list-title" className="block text-xs font-medium text-secondary mb-1">
                        List title
                      </label>
                      <input
                        id="list-title"
                        type="text"
                        required
                        value={newListTitle}
                        onChange={(e) => setNewListTitle(e.target.value)}
                        placeholder="e.g. West African Urbanism"
                        className="w-full px-3.5 py-2.5 rounded-md bg-canvas border border-hairline text-sm text-ink"
                      />
                    </div>
                    <div>
                      <label htmlFor="list-desc" className="block text-xs font-medium text-secondary mb-1">
                        Description
                      </label>
                      <input
                        id="list-desc"
                        type="text"
                        value={newListDesc}
                        onChange={(e) => setNewListDesc(e.target.value)}
                        placeholder="What brings these pieces together?"
                        className="w-full px-3.5 py-2.5 rounded-md bg-canvas border border-hairline text-sm text-ink"
                      />
                    </div>
                    <div className="flex items-center gap-4 pt-1">
                      <button
                        type="button"
                        onClick={() => setNewListPublic(true)}
                        className={`px-3 py-1.5 rounded-md text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer ${
                          newListPublic
                            ? 'bg-highlight text-ink border border-border-strong'
                            : 'text-secondary border border-hairline'
                        }`}
                      >
                        <Globe className="w-3.5 h-3.5" />
                        <span>Public list</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setNewListPublic(false)}
                        className={`px-3 py-1.5 rounded-md text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer ${
                          !newListPublic
                            ? 'bg-highlight text-ink border border-border-strong'
                            : 'text-secondary border border-hairline'
                        }`}
                      >
                        <Lock className="w-3.5 h-3.5" />
                        <span>Private list</span>
                      </button>
                    </div>
                  </div>
                  <div className="flex items-center justify-end gap-2 pt-2">
                    <button
                      type="button"
                      onClick={() => setShowNewListForm(false)}
                      className="px-4 py-2 rounded-md text-xs font-medium text-secondary hover:text-ink cursor-pointer"
                    >
                      Cancel
                    </button>
                    <button
                      type="submit"
                      disabled={creatingList}
                      className="px-4 py-2 rounded-md bg-cta text-cta-fg text-xs font-semibold cursor-pointer"
                    >
                      {creatingList ? 'Creating...' : 'Create list'}
                    </button>
                  </div>
                </form>
              )}

              {personalLists.length === 0 ? (
                <p className="py-10 text-center text-sm text-secondary">
                  Create your first reading list above to organize essays, books, and poems.
                </p>
              ) : (
                <div className="space-y-5">
                  {personalLists.map((list) => (
                    <div key={list.id} className="p-6 rounded-lg bg-card border border-hairline">
                      {editingListId === list.id ? (
                        <form
                          onSubmit={(e) => handleSaveEditList(e, list.id)}
                          className="space-y-3"
                        >
                          <div className="text-xs font-semibold text-ink">Edit Reading List</div>
                          <input
                            type="text"
                            required
                            value={editListTitle}
                            onChange={(e) => setEditListTitle(e.target.value)}
                            className="w-full px-3 py-2 rounded-md bg-canvas border border-hairline text-sm text-ink"
                          />
                          <input
                            type="text"
                            value={editListDesc}
                            onChange={(e) => setEditListDesc(e.target.value)}
                            placeholder="Description..."
                            className="w-full px-3 py-2 rounded-md bg-canvas border border-hairline text-xs text-ink"
                          />
                          <div className="flex items-center gap-3">
                            <button
                              type="button"
                              onClick={() => setEditListPublic(true)}
                              className={`px-3 py-1.5 rounded-md text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer ${
                                editListPublic
                                  ? 'bg-highlight text-ink border border-border-strong'
                                  : 'text-secondary border border-hairline'
                              }`}
                            >
                              <Globe className="w-3.5 h-3.5" />
                              <span>Public</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => setEditListPublic(false)}
                              className={`px-3 py-1.5 rounded-md text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer ${
                                !editListPublic
                                  ? 'bg-highlight text-ink border border-border-strong'
                                  : 'text-secondary border border-hairline'
                              }`}
                            >
                              <Lock className="w-3.5 h-3.5" />
                              <span>Private</span>
                            </button>
                          </div>
                          <div className="flex justify-end gap-2">
                            <button
                              type="button"
                              onClick={() => setEditingListId(null)}
                              className="px-3 py-1.5 text-xs text-secondary hover:text-ink cursor-pointer"
                            >
                              Cancel
                            </button>
                            <button
                              type="submit"
                              disabled={savingListEdit}
                              className="px-3.5 py-1.5 rounded-md bg-cta text-cta-fg text-xs font-semibold cursor-pointer disabled:opacity-50"
                            >
                              {savingListEdit ? 'Saving...' : 'Save changes'}
                            </button>
                          </div>
                        </form>
                      ) : (
                        <>
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div className="text-xs text-muted flex flex-wrap items-center gap-2">
                              <span>
                                {list.isPublic ? 'Public reading list' : 'Private reading list'}
                              </span>
                              <span aria-hidden="true">·</span>
                              <span className="tabular-nums">
                                {list.publicationIds.length} works
                              </span>
                              {list.isPublic && (
                                <>
                                  <span aria-hidden="true">·</span>
                                  <span className="tabular-nums">
                                    {list.followersCount ?? 0} followers
                                  </span>
                                </>
                              )}
                              <span aria-hidden="true">·</span>
                              <span>Updated {list.updatedAt}</span>
                            </div>
                            <div className="flex flex-wrap items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => navigate('list', list.id)}
                                className="px-2.5 py-1 rounded-md border border-hairline text-xs text-secondary hover:text-ink inline-flex items-center gap-1 cursor-pointer"
                              >
                                <ExternalLink className="w-3 h-3" />
                                <span>View</span>
                              </button>
                              <button
                                type="button"
                                onClick={() => handleStartEditList(list)}
                                className="px-2.5 py-1 rounded-md border border-hairline text-xs text-secondary hover:text-ink inline-flex items-center gap-1 cursor-pointer"
                              >
                                <Edit3 className="w-3 h-3" />
                                <span>Edit</span>
                              </button>
                              {list.isPublic && (
                                <button
                                  type="button"
                                  onClick={async () => {
                                    const res = await shareEntity({
                                      targetType: 'reading_list',
                                      targetId: list.id,
                                      slugOrId: list.id,
                                      title: list.title,
                                      text: list.description || list.title,
                                    });
                                    if (res.channel === 'copy_link') {
                                      showToast('Reading list link copied');
                                    }
                                  }}
                                  className="px-2.5 py-1 rounded-md border border-hairline text-xs text-secondary hover:text-ink inline-flex items-center gap-1 cursor-pointer"
                                >
                                  <Share2 className="w-3 h-3" />
                                  <span>Share</span>
                                </button>
                              )}
                              <button
                                type="button"
                                onClick={() => handleDeleteList(list.id)}
                                aria-label={`Delete ${list.title}`}
                                className="p-1.5 rounded-md border border-hairline text-muted hover:text-ink cursor-pointer"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </div>
                          <h2 className="mt-1 font-serif text-xl font-semibold text-ink">
                            {list.title}
                          </h2>
                          {list.description && (
                            <p className="mt-1 text-sm text-secondary">{list.description}</p>
                          )}
                        </>
                      )}

                      {!list.publications || list.publications.length === 0 ? (
                        <p className="mt-4 pt-4 border-t border-hairline text-xs text-muted">
                          No works added yet. Open any publication and select “List” in the reading
                          toolbar to add it here.
                        </p>
                      ) : (
                        <ul className="mt-4 pt-4 border-t border-hairline divide-y divide-hairline">
                          {list.publications.map((pub, idx) => (
                            <li
                              key={pub.id}
                              className="py-3 flex items-center justify-between gap-3"
                            >
                              <button
                                type="button"
                                onClick={() => openPublication(pub.slug)}
                                className="text-left min-w-0 flex-1 group cursor-pointer"
                              >
                                <div className="font-serif text-base font-medium text-ink group-hover:text-secondary truncate">
                                  {pub.title}
                                </div>
                                <div className="text-xs text-muted tabular-nums">
                                  {pub.format} · {pub.readTimeMinutes} min read
                                </div>
                              </button>
                              <div className="flex items-center gap-1 shrink-0">
                                {list.publications!.length > 1 && (
                                  <>
                                    <button
                                      type="button"
                                      disabled={idx === 0}
                                      onClick={() => handleReorderList(list, idx, -1)}
                                      aria-label={`Move ${pub.title} up`}
                                      className="p-1.5 text-muted hover:text-ink disabled:opacity-30 cursor-pointer"
                                    >
                                      <ArrowUp className="w-3.5 h-3.5" />
                                    </button>
                                    <button
                                      type="button"
                                      disabled={idx === list.publications!.length - 1}
                                      onClick={() => handleReorderList(list, idx, 1)}
                                      aria-label={`Move ${pub.title} down`}
                                      className="p-1.5 text-muted hover:text-ink disabled:opacity-30 cursor-pointer"
                                    >
                                      <ArrowDown className="w-3.5 h-3.5" />
                                    </button>
                                  </>
                                )}
                                <button
                                  type="button"
                                  onClick={() => handleRemoveFromList(list.id, pub.id)}
                                  aria-label={`Remove ${pub.title} from ${list.title}`}
                                  className="p-1.5 text-muted hover:text-ink transition-colors cursor-pointer"
                                >
                                  <Trash2 className="w-4 h-4" />
                                </button>
                              </div>
                            </li>
                          ))}
                        </ul>
                      )}
                    </div>
                  ))}
                </div>
              )}

              {/* Followed Public Reading Lists */}
              {followedReadingLists.length > 0 && (
                <div className="pt-6 border-t border-hairline space-y-4">
                  <h2 className="text-sm font-semibold text-ink">
                    Followed Community Reading Lists ({followedReadingLists.length})
                  </h2>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    {followedReadingLists.map((list) => (
                      <div
                        key={list.id}
                        className="p-5 rounded-lg bg-card border border-hairline flex flex-col justify-between gap-3"
                      >
                        <div>
                          <div className="text-xs text-muted">
                            by {list.owner?.displayName ?? 'Reader'} · {list.publicationIds.length}{' '}
                            works
                          </div>
                          <button
                            type="button"
                            onClick={() => navigate('list', list.id)}
                            className="mt-1 font-serif text-lg font-semibold text-ink hover:text-secondary text-left cursor-pointer"
                          >
                            {list.title}
                          </button>
                          {list.description && (
                            <p className="mt-1 text-xs text-secondary line-clamp-2">
                              {list.description}
                            </p>
                          )}
                        </div>
                        <div className="flex items-center justify-between pt-2 border-t border-hairline text-xs">
                          <button
                            type="button"
                            onClick={() => navigate('list', list.id)}
                            className="font-semibold text-ink hover:text-secondary cursor-pointer"
                          >
                            Open list
                          </button>
                          <button
                            type="button"
                            onClick={() => handleUnfollowReadingList(list.id)}
                            className="text-muted hover:text-ink cursor-pointer"
                          >
                            Unfollow
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Followed Curated Editorial Collections */}
              {followedCollections.length > 0 && (
                <div className="pt-6 border-t border-hairline space-y-4">
                  <div className="flex items-center gap-2">
                    <Layers className="w-4 h-4 text-violet-ink" />
                    <h2 className="text-sm font-semibold text-ink">
                      Followed Curated Collections ({followedCollections.length})
                    </h2>
                  </div>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    {followedCollections.map((col) => (
                      <div
                        key={col.id}
                        className="p-5 rounded-lg bg-card border border-hairline flex flex-col justify-between gap-3"
                      >
                        <div>
                          <div className="text-xs text-violet-ink font-medium">
                            {col.themeTag || 'Editorial Collection'} · {col.publicationsCount} works
                          </div>
                          <button
                            type="button"
                            onClick={() => navigate('collection', col.slug)}
                            className="mt-1 font-serif text-lg font-semibold text-ink hover:text-secondary text-left cursor-pointer"
                          >
                            {col.title}
                          </button>
                          <p className="mt-1 text-xs text-secondary line-clamp-2">
                            {col.description}
                          </p>
                        </div>
                        <div className="flex items-center justify-between pt-2 border-t border-hairline text-xs">
                          <button
                            type="button"
                            onClick={() => navigate('collection', col.slug)}
                            className="font-semibold text-ink hover:text-secondary cursor-pointer"
                          >
                            Open collection
                          </button>
                          <button
                            type="button"
                            onClick={() => handleUnfollowCollection(col.id)}
                            className="text-muted hover:text-ink cursor-pointer"
                          >
                            Unfollow
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </section>
          )}

          {activeTab === 'following' && (
            <section className="py-6">
              {followedWriters.length === 0 ? (
                <p className="py-12 text-center text-sm text-secondary">
                  You are not following any writers yet.
                </p>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
                  {followedWriters.map((writer) => (
                    <div
                      key={writer.id}
                      className="p-5 rounded-lg bg-card border border-hairline flex flex-col justify-between gap-4"
                    >
                      <button
                        type="button"
                        onClick={() => openWriter(writer.handle)}
                        className="flex items-start gap-3.5 text-left group cursor-pointer"
                      >
                        <Avatar user={writer} size="md" />
                        <div className="min-w-0">
                          <div className="text-sm font-semibold text-ink group-hover:text-secondary">
                            {writer.displayName}
                          </div>
                          <div className="text-xs text-muted">
                            @{writer.handle}
                            {writer.location ? ` · ${writer.location}` : ''}
                          </div>
                          <p className="mt-2 text-xs text-body/85 leading-relaxed line-clamp-2">
                            {writer.bio}
                          </p>
                        </div>
                      </button>
                      <div className="pt-3 border-t border-hairline flex items-center justify-between">
                        <span className="text-xs text-muted tabular-nums">
                          {writer.followersCount} followers
                        </span>
                        <button
                          type="button"
                          onClick={() => handleUnfollow(writer.id)}
                          className="px-3 py-1.5 rounded-md bg-highlight text-ink border border-hairline text-xs font-medium cursor-pointer"
                        >
                          Following
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </section>
          )}

          {activeTab === 'history' && (
            <section className="py-4">
              {historyItems.length === 0 ? (
                <p className="py-12 text-center text-sm text-secondary">No reading history yet.</p>
              ) : (
                historyItems.map((item) => (
                  <PublicationCard
                    key={item.publicationId}
                    publication={item.publication!}
                    variant="stream"
                    progressPercent={item.percent}
                    onUpdated={loadLibrary}
                  />
                ))
              )}
            </section>
          )}
        </>
      )}
    </AppShell>
  );
}
