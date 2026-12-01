import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Bell,
  BookMarked,
  BookOpen,
  CheckCheck,
  Coins,
  HandCoins,
  Heart,
  Layers,
  MessageCircle,
  MessageSquare,
  RotateCcw,
  Settings,
  Sparkles,
  Star,
  ThumbsUp,
  UserPlus,
  Wallet,
} from 'lucide-react';
import { AppShell } from '../components/AppShell';
import { Avatar } from '../components/Avatar';
import { usePlatform } from '../context/PlatformContext';
import { apiRequest } from '../lib/api';
import { NotificationItem, NotificationType } from '../types/domain';

type NotifFilter =
  | 'all'
  | 'unread'
  | 'reviews'
  | 'discovery'
  | 'book_vault'
  | 'earnings'
  | 'discussions'
  | 'community'
  | 'follows';

const TYPE_ICON: Record<NotificationType, React.ComponentType<{ className?: string }>> = {
  chapter: BookOpen,
  publication: BookOpen,
  comment: MessageCircle,
  reply: MessageCircle,
  community_comment: MessageSquare,
  community_reply: MessageSquare,
  community_reaction: Heart,
  follow: UserPlus,
  like: Heart,
  book_vault: HandCoins,
  purchase: Coins,
  payout: Wallet,
  refund: RotateCcw,
  review: Star,
  review_helpful: ThumbsUp,
  list_follow: BookMarked,
  genre_release: Sparkles,
  collection_update: Layers,
  recommendation: Sparkles,
};

export function NotificationsPage() {
  const {
    currentUser,
    authLoading,
    setUnreadNotificationsCount,
    openPublication,
    openWriter,
    navigate,
    showToast,
  } = usePlatform();

  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [filter, setFilter] = useState<NotifFilter>('all');

  const fetchNotifications = useCallback(async () => {
    if (!currentUser) {
      setNotifications([]);
      setLoading(false);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const data = await apiRequest<{ notifications: NotificationItem[] }>('/api/notifications', {
        requireToken: true,
      });
      setNotifications(data.notifications);
      setUnreadNotificationsCount(data.notifications.filter((n) => !n.read).length);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load notifications.');
    } finally {
      setLoading(false);
    }
  }, [currentUser, setUnreadNotificationsCount]);

  useEffect(() => {
    if (!authLoading) {
      fetchNotifications();
    }
  }, [authLoading, fetchNotifications]);

  const unreadCount = useMemo(
    () => notifications.filter((n) => !n.read).length,
    [notifications],
  );

  const filtered = useMemo(() => {
    if (filter === 'unread') return notifications.filter((n) => !n.read);
    if (filter === 'reviews') {
      return notifications.filter((n) => n.type === 'review' || n.type === 'review_helpful');
    }
    if (filter === 'discovery') {
      return notifications.filter(
        (n) =>
          n.type === 'genre_release' ||
          n.type === 'collection_update' ||
          n.type === 'list_follow' ||
          n.type === 'recommendation',
      );
    }
    if (filter === 'book_vault') return notifications.filter((n) => n.type === 'book_vault');
    if (filter === 'earnings') {
      return notifications.filter(
        (n) => n.type === 'purchase' || n.type === 'payout' || n.type === 'refund',
      );
    }
    if (filter === 'discussions') {
      return notifications.filter((n) => n.type === 'comment' || n.type === 'reply');
    }
    if (filter === 'community') {
      return notifications.filter(
        (n) =>
          n.type === 'community_comment' ||
          n.type === 'community_reply' ||
          n.type === 'community_reaction',
      );
    }
    if (filter === 'follows') return notifications.filter((n) => n.type === 'follow');
    return notifications;
  }, [filter, notifications]);

  const handleMarkAllRead = async () => {
    try {
      await apiRequest('/api/notifications/read', {
        method: 'POST',
        body: {},
        requireToken: true,
      });
      setNotifications((prev) => prev.map((n) => ({ ...n, read: true })));
      setUnreadNotificationsCount(0);
      showToast('All notifications marked read');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not update notifications.');
    }
  };

  const handleNotificationClick = async (item: NotificationItem) => {
    if (!item.read) {
      setNotifications((prev) =>
        prev.map((n) => (n.id === item.id ? { ...n, read: true } : n)),
      );
      setUnreadNotificationsCount(Math.max(0, unreadCount - 1));
      apiRequest('/api/notifications/read', {
        method: 'POST',
        body: { notificationId: item.id },
        requireToken: true,
      }).catch(() => {});
    }

    if (item.collectionSlug) {
      navigate('collection', item.collectionSlug);
    } else if (item.readingListId) {
      navigate('list', item.readingListId);
    } else if (item.type === 'book_vault' || item.vaultCampaignSlug || item.vaultCampaignId) {
      if (item.vaultCampaignSlug) {
        navigate('vault', item.vaultCampaignSlug);
      } else {
        navigate('writer-vault');
      }
    } else if (item.type === 'purchase' || item.type === 'payout') {
      navigate('writer-earnings');
    } else if (item.type === 'refund') {
      navigate('library');
    } else if (item.communityPostId) {
      navigate('community', item.communityPostId);
    } else if (item.publicationSlug) {
      openPublication(item.publicationSlug);
    } else if (item.publicationId) {
      openPublication(item.publicationId);
    } else if (item.actor?.handle) {
      openWriter(item.actor.handle);
    }
  };

  if (!authLoading && !currentUser) {
    return (
      <AppShell>
        <section className="py-16 max-w-md mx-auto text-center space-y-4">
          <div className="w-11 h-11 rounded-full bg-elevated border border-hairline mx-auto flex items-center justify-center text-ink">
            <Bell className="w-5 h-5" />
          </div>
          <h1 className="font-serif text-2xl font-semibold text-ink">Notifications</h1>
          <p className="text-sm text-secondary leading-relaxed">
            Sign in to see replies on your publications, community interactions, new followers, and new works from writers you follow.
          </p>
          <button
            type="button"
            onClick={() => navigate('auth')}
            className="px-5 py-2.5 rounded-md bg-cta text-cta-fg text-sm font-semibold hover:opacity-90 transition-opacity cursor-pointer"
          >
            Sign in
          </button>
        </section>
      </AppShell>
    );
  }

  return (
    <AppShell>
      <header className="pb-6 border-b border-hairline">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
          <div>
            <h1 className="font-serif text-3xl sm:text-[34px] font-semibold tracking-tight text-ink">
              Notifications
            </h1>
            <p className="mt-1.5 text-sm text-secondary">
              Replies, community reactions, new followers, and publications from writers you follow.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 self-start sm:self-auto">
            <button
              type="button"
              onClick={() => navigate('settings')}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-md border border-hairline text-xs font-medium text-secondary hover:text-ink hover:bg-subtle transition-colors cursor-pointer"
            >
              <Settings className="w-3.5 h-3.5" />
              <span>Preferences</span>
            </button>
            {unreadCount > 0 && (
              <button
                type="button"
                onClick={handleMarkAllRead}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-md border border-hairline text-xs font-medium text-ink hover:bg-subtle transition-colors cursor-pointer"
              >
                <CheckCheck className="w-4 h-4" />
                <span>Mark all read</span>
              </button>
            )}
          </div>
        </div>

        <div className="mt-5 flex items-center gap-1.5 overflow-x-auto pb-1">
          {(
            [
              { id: 'all', label: 'All' },
              { id: 'unread', label: `Unread (${unreadCount})` },
              { id: 'reviews', label: 'Reviews' },
              { id: 'discovery', label: 'Discovery & Lists' },
              { id: 'book_vault', label: 'Book Vault' },
              { id: 'earnings', label: 'Sales & Orders' },
              { id: 'discussions', label: 'Discussions' },
              { id: 'community', label: 'Community' },
              { id: 'follows', label: 'Follows' },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setFilter(tab.id)}
              className={`px-3.5 py-2 rounded-md text-xs font-medium whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                filter === tab.id
                  ? 'bg-cta text-cta-fg'
                  : 'text-secondary hover:text-ink hover:bg-subtle/70'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </header>

      <section className="divide-y divide-hairline">
        {loading ? (
          <div className="py-12 space-y-4">
            {[1, 2, 3].map((i) => (
              <div key={i} className="h-16 rounded-lg bg-elevated animate-pulse" />
            ))}
          </div>
        ) : error ? (
          <div className="py-14 text-center space-y-3">
            <p className="text-sm text-secondary">{error}</p>
            <button
              type="button"
              onClick={fetchNotifications}
              className="px-4 py-2 rounded-md border border-hairline text-xs font-medium text-ink hover:bg-subtle cursor-pointer"
            >
              Try again
            </button>
          </div>
        ) : filtered.length === 0 ? (
          <div className="py-14 text-center text-sm text-secondary">
            You’re all caught up here.
          </div>
        ) : (
          filtered.map((item) => {
            const Icon = TYPE_ICON[item.type] ?? Bell;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => handleNotificationClick(item)}
                className={`w-full py-4 px-3 -mx-3 rounded-lg text-left flex items-start gap-3.5 transition-colors hover:bg-subtle/50 cursor-pointer ${
                  !item.read ? 'bg-elevated/70' : ''
                }`}
              >
                <Avatar user={item.actor} size="md" />
                <div className="flex-1 min-w-0">
                  <p className="text-sm text-body leading-snug">
                    <strong className="font-semibold text-ink">
                      {item.actor?.displayName ?? 'Community Member'}
                    </strong>{' '}
                    {item.message}
                  </p>
                  <div className="mt-1.5 flex items-center gap-2 text-xs text-muted">
                    <Icon className="w-3.5 h-3.5" />
                    <span>{item.createdAt}</span>
                    {!item.read && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span className="font-medium text-violet-ink">Unread</span>
                      </>
                    )}
                  </div>
                </div>
              </button>
            );
          })
        )}
      </section>
    </AppShell>
  );
}
