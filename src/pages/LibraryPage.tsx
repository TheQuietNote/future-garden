import { useCallback, useEffect, useState } from 'react';
import { BookOpen, ExternalLink, Globe, Lock, Plus, Receipt, RotateCcw, Share2, Trash2 } from 'lucide-react';
import { AppShell } from '../components/AppShell';
import { Avatar } from '../components/Avatar';
import { PublicationCard } from '../components/PublicationCard';
import { usePlatform } from '../context/PlatformContext';
import { apiRequest } from '../lib/api';
import { shareEntity } from '../lib/share';
import {
  formatMoneyMinor,
  Publication,
  ReaderPurchaseItem,
  ReadingList,
  ReadingProgress,
  UserProfile,
} from '../types/domain';

type LibraryTab = 'continue' | 'saved' | 'purchases' | 'lists' | 'following' | 'history';

interface LibraryResponse {
  progress: ReadingProgress[];
  saved: Publication[];
  readingLists: ReadingList[];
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
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [refundTargetId, setRefundTargetId] = useState<string | null>(null);
  const [refundReason, setRefundReason] = useState('');
  const [submittingRefund, setSubmittingRefund] = useState(false);

  const [showNewListForm, setShowNewListForm] = useState(false);
  const [newListTitle, setNewListTitle] = useState('');
  const [newListDesc, setNewListDesc] = useState('');
  const [newListPublic, setNewListPublic] = useState(true);
  const [creatingList, setCreatingList] = useState(false);

  const loadLibrary = useCallback(async () => {
    if (!currentUser) {
      setData(null);
      setPurchases([]);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const [libRes, purRes] = await Promise.all([
        apiRequest<LibraryResponse>('/api/library', { requireToken: true }),
        apiRequest<{ purchases: ReaderPurchaseItem[] }>('/api/reader/purchases', {
          requireToken: true,
        }).catch(() => ({ purchases: [] })),
      ]);
      setData(libRes);
      setPurchases(purRes.purchases);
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
  const followedWriters = data?.followedWriters ?? [];

  const tabs: { id: LibraryTab; label: string; count: number }[] = [
    { id: 'continue', label: 'Continue Reading', count: continueItems.length },
    { id: 'saved', label: 'Saved', count: savedPublications.length },
    {
      id: 'purchases',
      label: 'Purchases',
      count: purchases.filter((p) => p.accessStatus === 'active').length,
    },
    { id: 'lists', label: 'Reading Lists', count: personalLists.length },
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
            <section className="py-6 space-y-4">
              {purchases.length === 0 ? (
                <div className="py-14 text-center space-y-3 bg-card border border-hairline rounded-lg px-6">
                  <Receipt className="w-7 h-7 mx-auto text-muted" />
                  <h2 className="font-serif text-xl font-semibold text-ink">No purchases yet</h2>
                  <p className="text-sm text-secondary max-w-md mx-auto">
                    Paid essays, poetry collections, and books you unlock appear here with permanent
                    reading access and verified receipts.
                  </p>
                  <button
                    type="button"
                    onClick={() => navigate('explore')}
                    className="px-4 py-2 rounded-md bg-cta text-cta-fg text-xs font-semibold cursor-pointer"
                  >
                    Explore publications
                  </button>
                </div>
              ) : (
                <div className="space-y-3">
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
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="text-xs text-muted flex items-center gap-2">
                          <span>{list.isPublic ? 'Public reading list' : 'Private reading list'}</span>
                          <span aria-hidden="true">·</span>
                          <span className="tabular-nums">{list.publicationIds.length} works</span>
                          <span aria-hidden="true">·</span>
                          <span>Updated {list.updatedAt}</span>
                        </div>
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => navigate('list', list.id)}
                            className="px-2.5 py-1 rounded-md border border-hairline text-xs text-secondary hover:text-ink inline-flex items-center gap-1 cursor-pointer"
                          >
                            <ExternalLink className="w-3 h-3" />
                            <span>View</span>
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
                        </div>
                      </div>
                      <h2 className="mt-1 font-serif text-xl font-semibold text-ink">
                        {list.title}
                      </h2>
                      {list.description && (
                        <p className="mt-1 text-sm text-secondary">{list.description}</p>
                      )}

                      {!list.publications || list.publications.length === 0 ? (
                        <p className="mt-4 pt-4 border-t border-hairline text-xs text-muted">
                          No works added yet. Open any publication and select “List” in the reading
                          toolbar to add it here.
                        </p>
                      ) : (
                        <ul className="mt-4 pt-4 border-t border-hairline divide-y divide-hairline">
                          {list.publications.map((pub) => (
                            <li
                              key={pub.id}
                              className="py-3 flex items-center justify-between gap-4"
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
                              <button
                                type="button"
                                onClick={() => handleRemoveFromList(list.id, pub.id)}
                                aria-label={`Remove ${pub.title} from ${list.title}`}
                                className="p-2 text-muted hover:text-ink transition-colors cursor-pointer"
                              >
                                <Trash2 className="w-4 h-4" />
                              </button>
                            </li>
                          ))}
                        </ul>
                      )}
                    </div>
                  ))}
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
