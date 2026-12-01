import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowUpRight,
  BookOpen,
  Camera,
  Check,
  Edit3,
  ExternalLink,
  ImagePlus,
  MessageSquare,
  MapPin,
  PenLine,
  Plus,
  Settings,
  Share2,
  Star,
  Trash2,
  User as UserIcon,
  Users,
  X,
} from 'lucide-react';
import { AppShell } from '../components/AppShell';
import { Avatar } from '../components/Avatar';
import { CommunityPostCard } from '../components/CommunityPostCard';
import { PublicationCard } from '../components/PublicationCard';
import { usePlatform } from '../context/PlatformContext';
import { apiRequest } from '../lib/api';
import { shareEntity } from '../lib/share';
import {
  CommunityPost,
  CoverTheme,
  ExternalLink as ProfileLink,
  GENRE_LIST,
  Publication,
  ReaderPublicExtras,
  ReadingList,
  UserProfile,
} from '../types/domain';

interface WriterProfilePageProps {
  handle?: string;
}

type ProfileTab =
  | 'all'
  | 'books'
  | 'essays'
  | 'poetry'
  | 'community'
  | 'lists'
  | 'reviews'
  | 'dashboard';
type FollowModalKind = 'followers' | 'following';

const BANNER_STYLES: Record<CoverTheme, string> = {
  teal: 'bg-[#183B35]',
  mint: 'bg-[#D6E7DF] dark:bg-[#1E4A40]',
  violet: 'bg-[#D8CCFF] dark:bg-[#2F2852]',
  apricot: 'bg-[#FFE0C2] dark:bg-[#4A321F]',
  forest: 'bg-[#355C52]',
};

const TONE_OPTIONS: { id: CoverTheme; label: string; swatch: string }[] = [
  { id: 'teal', label: 'Deep Teal', swatch: 'bg-[#183B35]' },
  { id: 'mint', label: 'Fresh Mint', swatch: 'bg-[#B8F0C8]' },
  { id: 'violet', label: 'Digital Violet', swatch: 'bg-[#A58AF2]' },
  { id: 'apricot', label: 'Apricot', swatch: 'bg-[#FFB45F]' },
  { id: 'forest', label: 'Forest Teal', swatch: 'bg-[#355C52]' },
];

export function WriterProfilePage({ handle }: WriterProfilePageProps) {
  const {
    currentUser,
    authLoading,
    followingIds,
    toggleFollow,
    openPublication,
    openWriter,
    navigate,
    updateCurrentUserProfile,
    uploadImage,
    showToast,
  } = usePlatform();

  const targetHandle = handle ?? currentUser?.handle ?? '';

  const [writer, setWriter] = useState<UserProfile | null>(null);
  const [writerWorks, setWriterWorks] = useState<Publication[]>([]);
  const [publicReadingLists, setPublicReadingLists] = useState<ReadingList[]>([]);
  const [communityPosts, setCommunityPosts] = useState<CommunityPost[]>([]);
  const [readerExtras, setReaderExtras] = useState<ReaderPublicExtras | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [activeTab, setActiveTab] = useState<ProfileTab>('all');
  const [copiedUrl, setCopiedUrl] = useState(false);

  // Followers / Following modal state
  const [followModal, setFollowModal] = useState<FollowModalKind | null>(null);
  const [followListUsers, setFollowListUsers] = useState<UserProfile[]>([]);
  const [followListHidden, setFollowListHidden] = useState(false);
  const [followListLoading, setFollowListLoading] = useState(false);
  const [followListError, setFollowListError] = useState<string | null>(null);

  // Edit profile form state
  const [isEditing, setIsEditing] = useState(false);
  const [savingProfile, setSavingProfile] = useState(false);
  const [uploadingAvatar, setUploadingAvatar] = useState(false);
  const [uploadingCover, setUploadingCover] = useState(false);
  const [editError, setEditError] = useState<string | null>(null);
  const [editName, setEditName] = useState('');
  const [editHandle, setEditHandle] = useState('');
  const [editLocation, setEditLocation] = useState('');
  const [editBio, setEditBio] = useState('');
  const [editAvatarUrl, setEditAvatarUrl] = useState<string | null>(null);
  const [editCoverImageUrl, setEditCoverImageUrl] = useState<string | null>(null);
  const [editBannerTone, setEditBannerTone] = useState<CoverTheme>('mint');
  const [editGenres, setEditGenres] = useState<string[]>([]);
  const [editReadingInterests, setEditReadingInterests] = useState<string[]>([]);
  const [editCreditsText, setEditCreditsText] = useState('');
  const [editLinks, setEditLinks] = useState<ProfileLink[]>([]);

  const avatarInputRef = useRef<HTMLInputElement | null>(null);
  const coverInputRef = useRef<HTMLInputElement | null>(null);

  const loadWriter = useCallback(async () => {
    if (!targetHandle) {
      setWriter(null);
      setWriterWorks([]);
      setPublicReadingLists([]);
      setCommunityPosts([]);
      setLoading(false);
      return;
    }
    setLoading(true);
    setError(null);
    setFollowModal(null);
    try {
      const data = await apiRequest<{
        profile: UserProfile;
        publications: Publication[];
        publicReadingLists?: ReadingList[];
        communityPosts?: CommunityPost[];
      }>(`/api/writers/${encodeURIComponent(targetHandle)}`);

      const works = data.publications ?? [];
      const lists = data.publicReadingLists ?? [];
      const posts = data.communityPosts ?? [];

      setWriter(data.profile);
      setWriterWorks(works);
      setPublicReadingLists(lists);
      setCommunityPosts(posts);

      apiRequest<ReaderPublicExtras>(
        `/api/writers/${encodeURIComponent(data.profile.handle)}/reader-activity`,
      )
        .then((extras) => setReaderExtras(extras))
        .catch(() => setReaderExtras(null));

      const publishedTop = works.filter((p) => p.status === 'published' && p.format !== 'chapter');
      if (publishedTop.length > 0) {
        setActiveTab('all');
      } else if (posts.length > 0) {
        setActiveTab('community');
      } else if (lists.length > 0) {
        setActiveTab('lists');
      } else {
        setActiveTab('community');
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load profile.');
      setWriter(null);
      setWriterWorks([]);
      setPublicReadingLists([]);
      setCommunityPosts([]);
      setReaderExtras(null);
    } finally {
      setLoading(false);
    }
  }, [targetHandle]);

  useEffect(() => {
    if (!authLoading) {
      loadWriter();
    }
  }, [authLoading, loadWriter]);

  const loadFollowList = useCallback(
    async (kind: FollowModalKind) => {
      if (!writer) return;
      setFollowModal(kind);
      setFollowListLoading(true);
      setFollowListError(null);
      setFollowListHidden(false);
      try {
        const data = await apiRequest<{ users: UserProfile[]; hiddenByPrivacy: boolean }>(
          `/api/writers/${encodeURIComponent(writer.handle)}/${kind}`,
        );
        setFollowListUsers(data.users ?? []);
        setFollowListHidden(Boolean(data.hiddenByPrivacy));
      } catch (err) {
        setFollowListError(err instanceof Error ? err.message : 'Unable to load connections.');
        setFollowListUsers([]);
      } finally {
        setFollowListLoading(false);
      }
    },
    [writer],
  );

  const isOwnProfile = Boolean(currentUser && writer && writer.id === currentUser.id);
  const isFollowing = Boolean(writer && followingIds.includes(writer.id));

  const publishedPublications = useMemo(
    () => writerWorks.filter((p) => p.status === 'published' && p.format !== 'chapter'),
    [writerWorks],
  );

  const featuredWorks = useMemo(() => {
    if (!writer) return [];
    return writer.featuredPublicationIds
      .map((id) => publishedPublications.find((p) => p.id === id))
      .filter((p): p is Publication => Boolean(p));
  }, [writer, publishedPublications]);

  const booksAndSeries = useMemo(
    () => publishedPublications.filter((p) => p.format === 'book' || p.format === 'series'),
    [publishedPublications],
  );

  const essaysAndPosts = useMemo(
    () =>
      publishedPublications.filter(
        (p) =>
          p.format === 'essay' ||
          p.format === 'article' ||
          p.format === 'blog' ||
          p.format === 'post',
      ),
    [publishedPublications],
  );

  const poetryWorks = useMemo(
    () => publishedPublications.filter((p) => p.format === 'poetry'),
    [publishedPublications],
  );

  const dashboardMetrics = useMemo(() => {
    const totalViews = writerWorks.reduce((sum, p) => sum + p.viewsCount, 0);
    const totalLikes = writerWorks.reduce((sum, p) => sum + p.likesCount, 0);
    const draftCount = writerWorks.filter((p) => p.status === 'draft').length;
    const publishedCount = writerWorks.filter((p) => p.status === 'published').length;
    return { totalViews, totalLikes, draftCount, publishedCount };
  }, [writerWorks]);

  const openEditor = () => {
    if (!writer) return;
    setEditName(writer.displayName);
    setEditHandle(writer.handle);
    setEditLocation(writer.location);
    setEditBio(writer.bio);
    setEditAvatarUrl(writer.avatarUrl ?? null);
    setEditCoverImageUrl(writer.coverImageUrl ?? null);
    setEditBannerTone(writer.bannerTone);
    setEditGenres(writer.genres.length > 0 ? writer.genres : []);
    setEditReadingInterests(writer.readingInterests.length > 0 ? writer.readingInterests : []);
    setEditCreditsText(writer.credits.join('\n'));
    setEditLinks(writer.externalLinks.length > 0 ? writer.externalLinks : []);
    setEditError(null);
    setIsEditing(true);
  };

  const handleAvatarUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadingAvatar(true);
    setEditError(null);
    try {
      const url = await uploadImage(file);
      setEditAvatarUrl(url);
      showToast('Profile photo uploaded');
    } catch (err) {
      setEditError(err instanceof Error ? err.message : 'Unable to upload image.');
    } finally {
      setUploadingAvatar(false);
      e.target.value = '';
    }
  };

  const handleCoverUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadingCover(true);
    setEditError(null);
    try {
      const url = await uploadImage(file);
      setEditCoverImageUrl(url);
      showToast('Cover image uploaded');
    } catch (err) {
      setEditError(err instanceof Error ? err.message : 'Unable to upload cover image.');
    } finally {
      setUploadingCover(false);
      e.target.value = '';
    }
  };

  const handleToggleEditGenre = (genre: string) => {
    setEditGenres((prev) =>
      prev.includes(genre) ? prev.filter((g) => g !== genre) : [...prev, genre].slice(0, 6),
    );
  };

  const handleToggleReadingInterest = (genre: string) => {
    setEditReadingInterests((prev) =>
      prev.includes(genre) ? prev.filter((g) => g !== genre) : [...prev, genre].slice(0, 8),
    );
  };

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!writer) return;
    setSavingProfile(true);
    setEditError(null);
    try {
      const credits = editCreditsText
        .split('\n')
        .map((c) => c.trim())
        .filter(Boolean);
      const validLinks = editLinks
        .map((l) => ({ label: l.label.trim(), url: l.url.trim() }))
        .filter((l) => l.label && l.url);

      const updated = await updateCurrentUserProfile({
        displayName: editName.trim(),
        handle: editHandle.trim(),
        location: editLocation.trim(),
        bio: editBio.trim(),
        avatarUrl: editAvatarUrl,
        coverImageUrl: editCoverImageUrl,
        bannerTone: editBannerTone,
        genres: editGenres,
        readingInterests: editReadingInterests,
        credits,
        externalLinks: validLinks,
      });

      setWriter(updated);
      setWriterWorks((prev) => prev.map((p) => ({ ...p, author: updated })));
      setCommunityPosts((prev) => prev.map((post) => ({ ...post, author: updated })));
      setIsEditing(false);
    } catch (err) {
      setEditError(err instanceof Error ? err.message : 'Unable to save profile.');
    } finally {
      setSavingProfile(false);
    }
  };

  const handleShareProfile = async () => {
    if (!writer) return;
    const res = await shareEntity({
      targetType: 'profile',
      targetId: writer.id,
      slugOrId: writer.handle,
      title: `${writer.displayName} (@${writer.handle}) on Future Garden`,
      text: writer.bio || `Follow ${writer.displayName} on Future Garden.`,
    });
    if (res.channel === 'copy_link') {
      setCopiedUrl(true);
      showToast('Profile link copied');
      window.setTimeout(() => setCopiedUrl(false), 2000);
    }
  };

  const handleFollowToggle = async () => {
    if (!writer) return;
    const result = await toggleFollow(writer.id);
    if (result) {
      setWriter((prev) => (prev ? { ...prev, followersCount: result.followersCount } : null));
    }
  };

  const handleModalFollowToggle = async (targetUser: UserProfile) => {
    const result = await toggleFollow(targetUser.id);
    if (!result) return;
    setFollowListUsers((prev) =>
      prev.map((u) => (u.id === targetUser.id ? { ...u, followersCount: result.followersCount } : u)),
    );
    if (isOwnProfile) {
      setWriter((prev) =>
        prev
          ? {
              ...prev,
              followingCount: result.following
                ? prev.followingCount + 1
                : Math.max(0, prev.followingCount - 1),
            }
          : null,
      );
    }
  };

  const handleShareList = async (list: ReadingList) => {
    const res = await shareEntity({
      targetType: 'reading_list',
      targetId: list.id,
      slugOrId: list.id,
      title: `${list.title} — Reading list by ${writer?.displayName ?? 'Reader'}`,
      text: list.description || undefined,
    });
    if (res.channel === 'copy_link') {
      showToast('Reading list link copied');
    }
  };

  if (!handle && !authLoading && !currentUser) {
    return (
      <AppShell>
        <section className="py-16 max-w-md mx-auto text-center space-y-4">
          <div className="w-11 h-11 rounded-full bg-elevated border border-hairline mx-auto flex items-center justify-center text-ink">
            <UserIcon className="w-5 h-5" />
          </div>
          <h1 className="font-serif text-2xl font-semibold text-ink">Your Reader &amp; Writer Profile</h1>
          <p className="text-sm text-secondary leading-relaxed">
            Sign in to claim your unique @handle, customize your profile, share reading lists, and join the community.
          </p>
          <button
            type="button"
            onClick={() => navigate('auth')}
            className="px-5 py-2.5 rounded-md bg-cta text-cta-fg text-sm font-semibold hover:opacity-90 transition-opacity cursor-pointer"
          >
            Sign in or create account
          </button>
        </section>
      </AppShell>
    );
  }

  if (loading || authLoading) {
    return (
      <AppShell>
        <div className="space-y-6">
          <div className="h-56 rounded-xl bg-elevated animate-pulse" />
          <div className="h-32 rounded-xl bg-elevated animate-pulse" />
        </div>
      </AppShell>
    );
  }

  if (error || !writer) {
    return (
      <AppShell>
        <section className="py-16 max-w-md mx-auto text-center space-y-4">
          <h1 className="font-serif text-2xl font-semibold text-ink">Profile unavailable</h1>
          <p className="text-sm text-secondary">{error ?? 'This profile could not be found.'}</p>
          <button
            type="button"
            onClick={() => navigate('discover')}
            className="px-4 py-2 rounded-md bg-cta text-cta-fg text-xs font-semibold cursor-pointer"
          >
            Return to Discover
          </button>
        </section>
      </AppShell>
    );
  }

  const activeCoverUrl = isEditing ? editCoverImageUrl : writer.coverImageUrl;
  const activeBannerTone = isEditing ? editBannerTone : writer.bannerTone;
  const hasPublishedWorks = publishedPublications.length > 0;

  const tabs: { id: ProfileTab; label: string; count?: number }[] = [
    ...(hasPublishedWorks || isOwnProfile
      ? [
          { id: 'all' as const, label: 'Publications', count: publishedPublications.length },
          ...(booksAndSeries.length > 0 || isOwnProfile
            ? [{ id: 'books' as const, label: 'Books & Series', count: booksAndSeries.length }]
            : []),
          ...(essaysAndPosts.length > 0 || isOwnProfile
            ? [{ id: 'essays' as const, label: 'Essays & Articles', count: essaysAndPosts.length }]
            : []),
          ...(poetryWorks.length > 0
            ? [{ id: 'poetry' as const, label: 'Poetry', count: poetryWorks.length }]
            : []),
        ]
      : []),
    { id: 'community', label: 'Community', count: communityPosts.length },
    { id: 'lists', label: 'Reading Lists', count: publicReadingLists.length },
    {
      id: 'reviews',
      label: 'Reviews',
      count: readerExtras ? readerExtras.publicReviews.length : undefined,
    },
    ...(isOwnProfile ? [{ id: 'dashboard' as const, label: 'Author Dashboard' }] : []),
  ];

  return (
    <AppShell>
      {/* Profile Banner & Header */}
      <section className="rounded-xl overflow-hidden border border-hairline bg-card mb-8">
        <div className={`h-32 sm:h-44 relative overflow-hidden ${BANNER_STYLES[activeBannerTone]}`}>
          {activeCoverUrl ? (
            <>
              <img
                src={activeCoverUrl}
                alt={`${writer.displayName} profile cover`}
                referrerPolicy="no-referrer"
                className="w-full h-full object-cover"
              />
              <div className="absolute inset-0 bg-gradient-to-t from-black/35 via-transparent to-transparent pointer-events-none" />
            </>
          ) : (
            <svg
              aria-hidden="true"
              viewBox="0 0 800 160"
              preserveAspectRatio="none"
              className="w-full h-full opacity-15"
            >
              <circle cx="700" cy="40" r="120" fill="none" stroke="currentColor" strokeWidth="1.5" />
              <circle cx="700" cy="40" r="70" fill="none" stroke="currentColor" strokeWidth="1.5" />
              <line x1="0" y1="120" x2="800" y2="120" stroke="currentColor" strokeWidth="1" />
            </svg>
          )}

          {isOwnProfile && isEditing && (
            <div className="absolute top-3 right-3 flex items-center gap-2 z-10">
              <button
                type="button"
                disabled={uploadingCover}
                onClick={() => coverInputRef.current?.click()}
                className="px-3 py-1.5 rounded-md bg-card/90 backdrop-blur-sm border border-hairline text-xs font-medium text-ink hover:bg-card inline-flex items-center gap-1.5 shadow-sm cursor-pointer disabled:opacity-60"
              >
                <ImagePlus className="w-3.5 h-3.5" />
                <span>{uploadingCover ? 'Uploading...' : activeCoverUrl ? 'Change cover' : 'Upload cover'}</span>
              </button>
              {activeCoverUrl && (
                <button
                  type="button"
                  onClick={() => setEditCoverImageUrl(null)}
                  className="px-2.5 py-1.5 rounded-md bg-card/90 backdrop-blur-sm border border-hairline text-xs font-medium text-secondary hover:text-ink cursor-pointer"
                >
                  Remove
                </button>
              )}
              <input
                ref={coverInputRef}
                type="file"
                accept="image/png,image/jpeg,image/webp,image/gif"
                onChange={handleCoverUpload}
                className="hidden"
              />
            </div>
          )}
        </div>

        <div className="px-6 pb-6">
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 -mt-10 relative z-10">
            <div className="relative inline-block self-start">
              <Avatar
                user={isEditing ? { ...writer, avatarUrl: editAvatarUrl } : writer}
                size="xl"
                className="ring-4 ring-card bg-card"
              />
              {isOwnProfile && isEditing && (
                <>
                  <button
                    type="button"
                    disabled={uploadingAvatar}
                    onClick={() => avatarInputRef.current?.click()}
                    title="Upload profile picture"
                    className="absolute bottom-0 right-0 w-8 h-8 rounded-full bg-cta text-cta-fg border-2 border-card flex items-center justify-center shadow-sm hover:opacity-90 cursor-pointer disabled:opacity-60"
                  >
                    <Camera className="w-3.5 h-3.5" />
                  </button>
                  <input
                    ref={avatarInputRef}
                    type="file"
                    accept="image/png,image/jpeg,image/webp,image/gif"
                    onChange={handleAvatarUpload}
                    className="hidden"
                  />
                </>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-2 pt-2 sm:pt-0">
              <button
                type="button"
                onClick={handleShareProfile}
                className="px-3.5 py-2 rounded-md border border-hairline bg-card text-xs font-medium text-secondary hover:text-ink hover:border-border-strong inline-flex items-center gap-1.5 transition-colors cursor-pointer"
              >
                {copiedUrl ? <Check className="w-3.5 h-3.5" /> : <Share2 className="w-3.5 h-3.5" />}
                <span>{copiedUrl ? 'Link copied' : 'Share profile'}</span>
              </button>

              {isOwnProfile ? (
                <>
                  <button
                    type="button"
                    onClick={() => (isEditing ? setIsEditing(false) : openEditor())}
                    className="px-3.5 py-2 rounded-md border border-hairline text-xs font-medium text-ink hover:bg-subtle inline-flex items-center gap-1.5 transition-colors cursor-pointer"
                  >
                    <Edit3 className="w-3.5 h-3.5" />
                    <span>{isEditing ? 'Close editor' : 'Edit profile'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => navigate('settings')}
                    className="px-3.5 py-2 rounded-md border border-hairline text-xs font-medium text-secondary hover:text-ink hover:bg-subtle inline-flex items-center gap-1.5 transition-colors cursor-pointer"
                  >
                    <Settings className="w-3.5 h-3.5" />
                    <span>Settings</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => navigate('write', 'new')}
                    className="px-4 py-2 rounded-md bg-cta text-cta-fg text-xs font-semibold inline-flex items-center gap-1.5 hover:opacity-90 transition-opacity cursor-pointer"
                  >
                    <PenLine className="w-3.5 h-3.5" />
                    <span>Write</span>
                  </button>
                </>
              ) : (
                <button
                  type="button"
                  onClick={handleFollowToggle}
                  className={`px-5 py-2 rounded-md text-xs font-semibold transition-colors cursor-pointer ${
                    isFollowing
                      ? 'bg-highlight text-ink border border-hairline'
                      : 'bg-cta text-cta-fg hover:opacity-90'
                  }`}
                >
                  {isFollowing ? 'Following' : 'Follow'}
                </button>
              )}
            </div>
          </div>

          {/* Inline Profile Editor for Own Account */}
          {isOwnProfile && isEditing ? (
            <form onSubmit={handleSaveProfile} className="mt-5 pt-5 border-t border-hairline space-y-5">
              {editError && (
                <div className="p-3 rounded-md bg-apricot/15 border border-apricot/40 text-xs text-ink">
                  {editError}
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div>
                  <label htmlFor="edit-display-name" className="block text-xs font-medium text-secondary mb-1">
                    Display name or pen name
                  </label>
                  <input
                    id="edit-display-name"
                    type="text"
                    required
                    value={editName}
                    onChange={(e) => setEditName(e.target.value)}
                    className="w-full px-3.5 py-2 rounded-md bg-canvas border border-hairline text-sm text-ink"
                  />
                </div>
                <div>
                  <label htmlFor="edit-handle" className="block text-xs font-medium text-secondary mb-1">
                    Unique username (@handle)
                  </label>
                  <input
                    id="edit-handle"
                    type="text"
                    required
                    value={editHandle}
                    onChange={(e) => setEditHandle(e.target.value.toLowerCase().replace(/[^a-z0-9_]/g, ''))}
                    className="w-full px-3.5 py-2 rounded-md bg-canvas border border-hairline text-sm font-mono text-ink"
                  />
                </div>
                <div>
                  <label htmlFor="edit-location" className="block text-xs font-medium text-secondary mb-1">
                    Location
                  </label>
                  <input
                    id="edit-location"
                    type="text"
                    value={editLocation}
                    onChange={(e) => setEditLocation(e.target.value)}
                    placeholder="City, Country"
                    className="w-full px-3.5 py-2 rounded-md bg-canvas border border-hairline text-sm text-ink"
                  />
                </div>
              </div>

              <div>
                <label htmlFor="edit-bio" className="block text-xs font-medium text-secondary mb-1">
                  Biography
                </label>
                <textarea
                  id="edit-bio"
                  rows={3}
                  value={editBio}
                  onChange={(e) => setEditBio(e.target.value)}
                  placeholder="Share what you love reading, thinking about, or writing..."
                  className="w-full px-3.5 py-2 rounded-md bg-canvas border border-hairline text-sm text-ink"
                />
              </div>

              <div className="flex flex-wrap items-center justify-between gap-4">
                <div>
                  <div className="text-xs font-medium text-secondary mb-1.5">Fallback banner tone</div>
                  <div className="flex items-center gap-2">
                    {TONE_OPTIONS.map((t) => (
                      <button
                        key={t.id}
                        type="button"
                        onClick={() => setEditBannerTone(t.id)}
                        title={t.label}
                        className={`w-6 h-6 rounded-full ${t.swatch} border cursor-pointer transition-transform ${
                          editBannerTone === t.id
                            ? 'ring-2 ring-digital-violet scale-110 border-card'
                            : 'border-hairline'
                        }`}
                      />
                    ))}
                  </div>
                </div>

                {editAvatarUrl && (
                  <button
                    type="button"
                    onClick={() => setEditAvatarUrl(null)}
                    className="text-xs text-secondary hover:text-ink underline underline-offset-4 cursor-pointer"
                  >
                    Remove uploaded profile photo
                  </button>
                )}
              </div>

              <div>
                <div className="text-xs font-medium text-secondary mb-2">Reading interests (up to 8)</div>
                <div className="flex flex-wrap gap-1.5">
                  {GENRE_LIST.map((genre) => {
                    const selected = editReadingInterests.includes(genre);
                    return (
                      <button
                        key={genre}
                        type="button"
                        onClick={() => handleToggleReadingInterest(genre)}
                        className={`px-2.5 py-1 rounded-md text-xs font-medium transition-colors cursor-pointer ${
                          selected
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

              <div>
                <div className="text-xs font-medium text-secondary mb-2">Writing topics (optional, up to 6)</div>
                <div className="flex flex-wrap gap-1.5">
                  {GENRE_LIST.map((genre) => {
                    const selected = editGenres.includes(genre);
                    return (
                      <button
                        key={genre}
                        type="button"
                        onClick={() => handleToggleEditGenre(genre)}
                        className={`px-2.5 py-1 rounded-md text-xs font-medium transition-colors cursor-pointer ${
                          selected
                            ? 'bg-cta text-cta-fg border border-transparent'
                            : 'bg-elevated text-secondary hover:text-ink border border-hairline'
                        }`}
                      >
                        {genre}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label htmlFor="edit-credits" className="block text-xs font-medium text-secondary mb-1">
                    Credits &amp; notable appearances (one per line)
                  </label>
                  <textarea
                    id="edit-credits"
                    rows={3}
                    value={editCreditsText}
                    onChange={(e) => setEditCreditsText(e.target.value)}
                    placeholder="Contributing editor, Literary Review&#10;Book club host"
                    className="w-full px-3.5 py-2 rounded-md bg-canvas border border-hairline text-xs text-ink"
                  />
                </div>

                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-medium text-secondary">External links</span>
                    {editLinks.length < 5 && (
                      <button
                        type="button"
                        onClick={() => setEditLinks((prev) => [...prev, { label: '', url: '' }])}
                        className="inline-flex items-center gap-1 text-xs font-medium text-ink hover:text-secondary cursor-pointer"
                      >
                        <Plus className="w-3.5 h-3.5" />
                        <span>Add link</span>
                      </button>
                    )}
                  </div>
                  {editLinks.map((link, idx) => (
                    <div key={idx} className="flex items-center gap-2">
                      <input
                        type="text"
                        placeholder="Label"
                        value={link.label}
                        onChange={(e) =>
                          setEditLinks((prev) =>
                            prev.map((item, i) => (i === idx ? { ...item, label: e.target.value } : item)),
                          )
                        }
                        className="w-1/3 px-2.5 py-1.5 rounded-md bg-canvas border border-hairline text-xs text-ink"
                      />
                      <input
                        type="url"
                        placeholder="https://..."
                        value={link.url}
                        onChange={(e) =>
                          setEditLinks((prev) =>
                            prev.map((item, i) => (i === idx ? { ...item, url: e.target.value } : item)),
                          )
                        }
                        className="flex-1 px-2.5 py-1.5 rounded-md bg-canvas border border-hairline text-xs text-ink"
                      />
                      <button
                        type="button"
                        onClick={() => setEditLinks((prev) => prev.filter((_, i) => i !== idx))}
                        aria-label="Remove link"
                        className="p-1.5 text-muted hover:text-ink cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  ))}
                </div>
              </div>

              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setIsEditing(false)}
                  className="px-4 py-2 text-xs font-medium text-secondary hover:text-ink cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={savingProfile || uploadingAvatar || uploadingCover}
                  className="px-5 py-2 rounded-md bg-cta text-cta-fg text-xs font-semibold cursor-pointer disabled:opacity-60"
                >
                  {savingProfile ? 'Saving...' : 'Save profile'}
                </button>
              </div>
            </form>
          ) : (
            <div className="mt-4">
              <div className="flex flex-wrap items-baseline gap-x-2.5 gap-y-1">
                <h1 className="font-serif text-2xl sm:text-3xl font-semibold text-ink tracking-tight">
                  {writer.displayName}
                </h1>
                <span className="text-xs font-mono text-muted">@{writer.handle}</span>
              </div>

              <div className="mt-1.5 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-muted">
                {writer.location && (
                  <>
                    <span className="inline-flex items-center gap-1">
                      <MapPin className="w-3.5 h-3.5" />
                      {writer.location}
                    </span>
                    <span aria-hidden="true">·</span>
                  </>
                )}
                <span>Joined {writer.joinedDate}</span>
                <span aria-hidden="true">·</span>
                <button
                  type="button"
                  onClick={() => loadFollowList('followers')}
                  className="text-ink font-medium hover:underline underline-offset-4 tabular-nums cursor-pointer"
                >
                  {writer.followersCount} {writer.followersCount === 1 ? 'follower' : 'followers'}
                </button>
                <span aria-hidden="true">·</span>
                <button
                  type="button"
                  onClick={() => loadFollowList('following')}
                  className="hover:text-ink hover:underline underline-offset-4 tabular-nums cursor-pointer"
                >
                  {writer.followingCount} following
                </button>
              </div>

              {writer.bio && (
                <p className="mt-4 text-[15px] leading-relaxed text-body max-w-2xl">
                  {writer.bio}
                </p>
              )}

              {/* Reading Interests, Writing Topics, Credits & Links */}
              {(writer.readingInterests.length > 0 ||
                writer.genres.length > 0 ||
                writer.credits.length > 0 ||
                writer.externalLinks.length > 0) && (
                <div className="mt-5 pt-4 border-t border-hairline flex flex-col sm:flex-row sm:items-start justify-between gap-4 text-xs">
                  <div className="space-y-1.5">
                    {writer.readingInterests.length > 0 && (
                      <div>
                        <span className="text-muted">Reading interests: </span>
                        <span className="text-ink font-medium">
                          {writer.readingInterests.join(' · ')}
                        </span>
                      </div>
                    )}
                    {writer.genres.length > 0 && (
                      <div>
                        <span className="text-muted">Writing in: </span>
                        <span className="text-ink font-medium">{writer.genres.join(' · ')}</span>
                      </div>
                    )}
                    {writer.credits.length > 0 && (
                      <div>
                        <span className="text-muted">Credits: </span>
                        <span className="text-secondary">{writer.credits.join(' · ')}</span>
                      </div>
                    )}
                  </div>

                  {writer.externalLinks.length > 0 && (
                    <div className="flex flex-wrap items-center gap-3 shrink-0">
                      {writer.externalLinks.map((link) => (
                        <a
                          key={`${link.label}-${link.url}`}
                          href={link.url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 text-secondary hover:text-ink underline underline-offset-4"
                        >
                          <span>{link.label}</span>
                          <ExternalLink className="w-3 h-3" />
                        </a>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>
          )}
        </div>
      </section>

      {/* Followers / Following Interactive Panel */}
      {followModal && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={followModal === 'followers' ? 'Followers list' : 'Following list'}
          className="fixed inset-0 z-50 bg-black/45 backdrop-blur-[2px] flex items-center justify-center p-4"
          onClick={() => setFollowModal(null)}
        >
          <div
            className="w-full max-w-lg rounded-xl bg-card border border-hairline shadow-xl overflow-hidden flex flex-col max-h-[80vh]"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-5 py-4 border-b border-hairline flex items-center justify-between gap-3">
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => loadFollowList('followers')}
                  className={`px-3 py-1.5 rounded-md text-xs font-medium cursor-pointer transition-colors ${
                    followModal === 'followers'
                      ? 'bg-cta text-cta-fg'
                      : 'text-secondary hover:text-ink hover:bg-subtle'
                  }`}
                >
                  Followers ({writer.followersCount})
                </button>
                <button
                  type="button"
                  onClick={() => loadFollowList('following')}
                  className={`px-3 py-1.5 rounded-md text-xs font-medium cursor-pointer transition-colors ${
                    followModal === 'following'
                      ? 'bg-cta text-cta-fg'
                      : 'text-secondary hover:text-ink hover:bg-subtle'
                  }`}
                >
                  Following ({writer.followingCount})
                </button>
              </div>
              <button
                type="button"
                onClick={() => setFollowModal(null)}
                aria-label="Close connections dialog"
                className="p-1.5 rounded-md text-muted hover:text-ink hover:bg-subtle cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 overflow-y-auto">
              {followListLoading ? (
                <div className="space-y-3">
                  <div className="h-12 rounded-lg bg-elevated animate-pulse" />
                  <div className="h-12 rounded-lg bg-elevated animate-pulse" />
                </div>
              ) : followListError ? (
                <p className="text-sm text-secondary text-center py-8">{followListError}</p>
              ) : followListHidden ? (
                <div className="py-10 text-center space-y-2">
                  <Users className="w-5 h-5 text-muted mx-auto" />
                  <p className="text-sm font-medium text-ink">Connections are private</p>
                  <p className="text-xs text-secondary max-w-xs mx-auto">
                    {writer.displayName} has chosen to keep their followers and following lists private.
                  </p>
                </div>
              ) : followListUsers.length === 0 ? (
                <div className="py-10 text-center space-y-2">
                  <Users className="w-5 h-5 text-muted mx-auto" />
                  <p className="text-sm text-secondary">
                    {followModal === 'followers'
                      ? `${writer.displayName} does not have any followers yet.`
                      : `${writer.displayName} is not following anyone yet.`}
                  </p>
                </div>
              ) : (
                <ul className="divide-y divide-hairline">
                  {followListUsers.map((person) => {
                    const isSelf = currentUser?.id === person.id;
                    const viewerFollows = followingIds.includes(person.id);
                    return (
                      <li
                        key={person.id}
                        className="py-3 first:pt-0 last:pb-0 flex items-center justify-between gap-3"
                      >
                        <button
                          type="button"
                          onClick={() => {
                            setFollowModal(null);
                            openWriter(person.handle);
                          }}
                          className="flex items-center gap-3 min-w-0 text-left flex-1 group cursor-pointer"
                        >
                          <Avatar user={person} size="sm" />
                          <div className="min-w-0">
                            <div className="text-sm font-semibold text-ink group-hover:text-secondary truncate">
                              {person.displayName}
                            </div>
                            <div className="text-xs text-muted truncate">
                              @{person.handle}
                              {person.bio ? ` · ${person.bio}` : ''}
                            </div>
                          </div>
                        </button>
                        {!isSelf && (
                          <button
                            type="button"
                            onClick={() => handleModalFollowToggle(person)}
                            className={`px-3 py-1.5 rounded-md text-xs font-medium shrink-0 cursor-pointer transition-colors ${
                              viewerFollows
                                ? 'bg-highlight text-ink border border-hairline'
                                : 'border border-border-strong text-ink hover:bg-subtle'
                            }`}
                          >
                            {viewerFollows ? 'Following' : 'Follow'}
                          </button>
                        )}
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Featured Works */}
      {activeTab === 'all' && featuredWorks.length > 0 && (
        <section aria-labelledby="featured-works-heading" className="mb-10">
          <h2 id="featured-works-heading" className="text-sm font-semibold text-ink mb-4">
            Featured by {writer.displayName}
          </h2>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            {featuredWorks.map((pub) => (
              <PublicationCard key={pub.id} publication={pub} variant="feature" />
            ))}
          </div>
        </section>
      )}

      {/* Profile Tabs */}
      <div
        role="tablist"
        aria-label="Profile sections"
        className="flex items-center gap-1.5 overflow-x-auto pb-2 border-b border-hairline"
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
              {typeof tab.count === 'number' && (
                <span className="font-mono text-[11px] opacity-80 tabular-nums">{tab.count}</span>
              )}
            </button>
          );
        })}
      </div>

      {/* Tab Content */}
      <div className="py-4">
        {activeTab === 'all' &&
          (publishedPublications.length === 0 ? (
            <div className="py-12 text-center space-y-3">
              <p className="text-sm text-secondary">No published works yet.</p>
              {isOwnProfile && (
                <button
                  type="button"
                  onClick={() => navigate('write', 'new')}
                  className="px-4 py-2 rounded-md bg-cta text-cta-fg text-xs font-semibold cursor-pointer"
                >
                  Publish your first piece
                </button>
              )}
            </div>
          ) : (
            publishedPublications.map((pub) => (
              <PublicationCard key={pub.id} publication={pub} variant="stream" />
            ))
          ))}

        {activeTab === 'books' &&
          (booksAndSeries.length === 0 ? (
            <p className="py-12 text-center text-sm text-secondary">No books or serialized works yet.</p>
          ) : (
            booksAndSeries.map((pub) => (
              <PublicationCard key={pub.id} publication={pub} variant="stream" />
            ))
          ))}

        {activeTab === 'essays' &&
          (essaysAndPosts.length === 0 ? (
            <p className="py-12 text-center text-sm text-secondary">No essays, articles, or blog posts yet.</p>
          ) : (
            essaysAndPosts.map((pub) => (
              <PublicationCard key={pub.id} publication={pub} variant="stream" />
            ))
          ))}

        {activeTab === 'poetry' &&
          (poetryWorks.length === 0 ? (
            <p className="py-12 text-center text-sm text-secondary">No poetry published yet.</p>
          ) : (
            poetryWorks.map((pub) => (
              <PublicationCard key={pub.id} publication={pub} variant="stream" />
            ))
          ))}

        {/* Public Community Activity Tab */}
        {activeTab === 'community' && (
          <div>
            {!writer.showCommunityActivity && !isOwnProfile ? (
              <div className="py-12 text-center space-y-2">
                <MessageSquare className="w-5 h-5 text-muted mx-auto" />
                <p className="text-sm font-medium text-ink">Community activity is private</p>
                <p className="text-xs text-secondary">
                  {writer.displayName} has hidden community posts on their profile.
                </p>
              </div>
            ) : communityPosts.length === 0 ? (
              <div className="py-12 text-center space-y-3">
                <p className="text-sm text-secondary">
                  {isOwnProfile
                    ? 'You have not shared any community notes yet.'
                    : `${writer.displayName} has not posted in the community yet.`}
                </p>
                {isOwnProfile && (
                  <button
                    type="button"
                    onClick={() => navigate('community')}
                    className="px-4 py-2 rounded-md bg-cta text-cta-fg text-xs font-semibold cursor-pointer"
                  >
                    Share a reading note in Community
                  </button>
                )}
              </div>
            ) : (
              communityPosts.map((post) => (
                <CommunityPostCard
                  key={post.id}
                  post={post}
                  onUpdated={(updated) =>
                    setCommunityPosts((prev) => prev.map((p) => (p.id === updated.id ? updated : p)))
                  }
                  onDeleted={(postId) =>
                    setCommunityPosts((prev) => prev.filter((p) => p.id !== postId))
                  }
                />
              ))
            )}
          </div>
        )}

        {/* Public Reading Lists Tab */}
        {activeTab === 'lists' && (
          <div className="py-2">
            {!writer.showReadingActivity && !isOwnProfile ? (
              <div className="py-12 text-center space-y-2">
                <BookOpen className="w-5 h-5 text-muted mx-auto" />
                <p className="text-sm font-medium text-ink">Reading lists are private</p>
                <p className="text-xs text-secondary">
                  {writer.displayName} keeps their public reading lists hidden.
                </p>
              </div>
            ) : publicReadingLists.length === 0 ? (
              <div className="py-12 text-center space-y-3">
                <p className="text-sm text-secondary">
                  {isOwnProfile
                    ? 'No public reading lists yet. Create one in your Library and mark it public.'
                    : `${writer.displayName} has no public reading lists yet.`}
                </p>
                {isOwnProfile && (
                  <button
                    type="button"
                    onClick={() => navigate('library')}
                    className="px-4 py-2 rounded-md bg-cta text-cta-fg text-xs font-semibold cursor-pointer"
                  >
                    Open Reader Library
                  </button>
                )}
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {publicReadingLists.map((list) => (
                  <article
                    key={list.id}
                    className="p-5 rounded-xl bg-card border border-hairline flex flex-col justify-between gap-4"
                  >
                    <div>
                      <div className="flex items-start justify-between gap-3">
                        <button
                          type="button"
                          onClick={() => navigate('list', list.id)}
                          className="text-left font-serif text-lg font-semibold text-ink hover:text-secondary leading-snug cursor-pointer"
                        >
                          {list.title}
                        </button>
                        <span className="font-mono text-xs text-muted tabular-nums shrink-0">
                          {list.publicationIds.length}{' '}
                          {list.publicationIds.length === 1 ? 'work' : 'works'}
                        </span>
                      </div>
                      {list.description && (
                        <p className="mt-1.5 text-xs text-secondary leading-relaxed">
                          {list.description}
                        </p>
                      )}
                      {list.publications && list.publications.length > 0 && (
                        <ul className="mt-3 pt-3 border-t border-hairline space-y-1.5">
                          {list.publications.slice(0, 3).map((pub) => (
                            <li key={pub.id}>
                              <button
                                type="button"
                                onClick={() => openPublication(pub.slug)}
                                className="text-xs text-ink hover:text-secondary truncate block w-full text-left cursor-pointer"
                              >
                                {pub.title}
                              </button>
                            </li>
                          ))}
                        </ul>
                      )}
                    </div>

                    <div className="flex items-center justify-between pt-2 border-t border-hairline">
                      <button
                        type="button"
                        onClick={() => navigate('list', list.id)}
                        className="inline-flex items-center gap-1 text-xs font-semibold text-ink hover:text-secondary cursor-pointer"
                      >
                        <span>View list</span>
                        <ArrowUpRight className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleShareList(list)}
                        className="inline-flex items-center gap-1 text-xs text-secondary hover:text-ink cursor-pointer"
                      >
                        <Share2 className="w-3.5 h-3.5" />
                        <span>Share</span>
                      </button>
                    </div>
                  </article>
                ))}
              </div>
            )}

            {/* Optional Recent Reading Activity (strictly honors showReadingActivity privacy) */}
            {readerExtras &&
              !readerExtras.readingActivityHiddenByPrivacy &&
              readerExtras.publicReadingActivity.length > 0 && (
                <div className="mt-8 pt-6 border-t border-hairline space-y-4">
                  <div>
                    <h3 className="text-sm font-semibold text-ink">Recent Reading Activity</h3>
                    <p className="text-xs text-muted">
                      Publicly shared reading highlights from {writer.displayName}.
                    </p>
                  </div>
                  <div className="divide-y divide-hairline border-y border-hairline">
                    {readerExtras.publicReadingActivity.map((item) => (
                      <button
                        key={item.publication.id}
                        type="button"
                        onClick={() => openPublication(item.publication.slug)}
                        className="w-full py-3 flex items-center justify-between gap-4 text-left hover:bg-subtle/40 px-2 -mx-2 rounded-md cursor-pointer"
                      >
                        <div className="min-w-0">
                          <div className="font-serif text-base font-medium text-ink truncate">
                            {item.publication.title}
                          </div>
                          <div className="text-xs text-muted">
                            {item.publication.author?.displayName ?? 'Writer'} · Last read{' '}
                            {item.lastReadAt}
                          </div>
                        </div>
                        <span className="font-mono text-xs text-secondary tabular-nums shrink-0">
                          {item.percent >= 100 ? 'Finished' : `${item.percent}%`}
                        </span>
                      </button>
                    ))}
                  </div>
                </div>
              )}
          </div>
        )}

        {/* Public Reader Reviews Tab */}
        {activeTab === 'reviews' && (
          <div className="py-4">
            {readerExtras?.reviewsHiddenByPrivacy && !isOwnProfile ? (
              <div className="py-12 text-center space-y-2">
                <Star className="w-5 h-5 text-muted mx-auto" />
                <p className="text-sm font-medium text-ink">Public reviews are hidden</p>
                <p className="text-xs text-secondary">
                  {writer.displayName} has chosen to keep their reviews private on their profile.
                </p>
              </div>
            ) : !readerExtras || readerExtras.publicReviews.length === 0 ? (
              <p className="py-12 text-center text-sm text-secondary">
                {isOwnProfile
                  ? 'You have not published any reader reviews yet.'
                  : `${writer.displayName} has not published any public reviews yet.`}
              </p>
            ) : (
              <div className="divide-y divide-hairline border-y border-hairline">
                {readerExtras.publicReviews.map((rev) => (
                  <article key={rev.id} className="py-4 space-y-2">
                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                      <button
                        type="button"
                        onClick={() => rev.publicationSlug && openPublication(rev.publicationSlug)}
                        className="font-serif text-base font-semibold text-ink hover:text-secondary cursor-pointer"
                      >
                        {rev.publicationTitle ?? 'Publication'}
                      </button>
                      <div className="inline-flex items-center gap-1.5 text-ink tabular-nums">
                        <Star className="w-3.5 h-3.5 text-apricot-ink" fill="currentColor" />
                        <span className="font-mono font-semibold">{rev.rating}/5</span>
                        <span className="text-muted">· {rev.createdAt}</span>
                      </div>
                    </div>
                    {rev.title && (
                      <div className="text-sm font-semibold text-ink">{rev.title}</div>
                    )}
                    {rev.body && (
                      <p className="text-sm text-body/90 leading-relaxed">{rev.body}</p>
                    )}
                  </article>
                ))}
              </div>
            )}
          </div>
        )}

        {/* Private Author Dashboard (Own Profile Only) */}
        {activeTab === 'dashboard' && isOwnProfile && (
          <section className="py-4 space-y-8">
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
              <div className="p-4 rounded-lg bg-card border border-hairline">
                <div className="text-xs text-muted">Publication Views</div>
                <div className="mt-1 font-mono text-2xl font-semibold text-ink tabular-nums">
                  {dashboardMetrics.totalViews.toLocaleString()}
                </div>
              </div>
              <div className="p-4 rounded-lg bg-card border border-hairline">
                <div className="text-xs text-muted">Appreciations</div>
                <div className="mt-1 font-mono text-2xl font-semibold text-ink tabular-nums">
                  {dashboardMetrics.totalLikes.toLocaleString()}
                </div>
              </div>
              <div className="p-4 rounded-lg bg-card border border-hairline">
                <div className="text-xs text-muted">Published Works</div>
                <div className="mt-1 font-mono text-2xl font-semibold text-ink tabular-nums">
                  {dashboardMetrics.publishedCount}
                </div>
              </div>
              <div className="p-4 rounded-lg bg-card border border-hairline">
                <div className="text-xs text-muted">Active Drafts</div>
                <div className="mt-1 font-mono text-2xl font-semibold text-ink tabular-nums">
                  {dashboardMetrics.draftCount}
                </div>
              </div>
            </div>

            <div>
              <div className="flex items-center justify-between mb-3">
                <h3 className="text-sm font-semibold text-ink">Manage Your Publications</h3>
                <button
                  type="button"
                  onClick={() => navigate('write', 'new')}
                  className="text-xs font-medium text-secondary hover:text-ink cursor-pointer"
                >
                  Open Publishing Workspace
                </button>
              </div>
              {writerWorks.length === 0 ? (
                <div className="py-10 text-center border-y border-hairline space-y-3">
                  <p className="text-sm text-secondary">You have not created any drafts or publications yet.</p>
                  <button
                    type="button"
                    onClick={() => navigate('write', 'new')}
                    className="px-4 py-2 rounded-md bg-cta text-cta-fg text-xs font-semibold cursor-pointer"
                  >
                    Start writing
                  </button>
                </div>
              ) : (
                <div className="divide-y divide-hairline border-y border-hairline">
                  {writerWorks.map((pub) => (
                    <div
                      key={pub.id}
                      className="py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                    >
                      <div className="min-w-0">
                        <div className="font-serif text-base font-semibold text-ink truncate">
                          {pub.title || 'Untitled Draft'}
                        </div>
                        <div className="text-xs text-muted flex flex-wrap items-center gap-2 mt-0.5 tabular-nums">
                          <span className="capitalize font-medium text-secondary">{pub.status}</span>
                          <span aria-hidden="true">·</span>
                          <span className="capitalize">{pub.format}</span>
                          <span aria-hidden="true">·</span>
                          <span>{pub.wordCount} words</span>
                          <span aria-hidden="true">·</span>
                          <span>{pub.viewsCount} views</span>
                          <span aria-hidden="true">·</span>
                          <span>Updated {pub.updatedAt}</span>
                        </div>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <button
                          type="button"
                          onClick={() => navigate('write', pub.id)}
                          className="px-3 py-1.5 rounded-md border border-hairline text-xs font-medium text-ink hover:bg-subtle cursor-pointer"
                        >
                          Edit
                        </button>
                        {(pub.status === 'published' || pub.status === 'unlisted') && (
                          <button
                            type="button"
                            onClick={() => openPublication(pub.slug)}
                            className="px-3 py-1.5 rounded-md text-xs font-medium text-secondary hover:text-ink cursor-pointer"
                          >
                            Read
                          </button>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </section>
        )}
      </div>

      {/* Social Discovery: Similar Readers */}
      {readerExtras && readerExtras.similarReaders.length > 0 && (
        <section
          aria-labelledby="similar-readers-heading"
          className="mt-10 pt-8 border-t border-hairline space-y-4"
        >
          <div>
            <h2 id="similar-readers-heading" className="text-base font-semibold text-ink">
              Readers with Similar Interests
            </h2>
            <p className="text-xs text-muted mt-0.5">
              Connect with readers exploring overlapping genres, reading lists, and reviews.
            </p>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {readerExtras.similarReaders.map((item) => {
              const viewerFollows = followingIds.includes(item.reader.id);
              const isSelf = currentUser?.id === item.reader.id;
              return (
                <div
                  key={item.reader.id}
                  className="p-4 rounded-lg bg-card border border-hairline flex flex-col justify-between gap-3"
                >
                  <div>
                    <button
                      type="button"
                      onClick={() => openWriter(item.reader.handle)}
                      className="flex items-center gap-2.5 text-left group cursor-pointer"
                    >
                      <Avatar user={item.reader} size="sm" />
                      <div className="min-w-0">
                        <div className="text-sm font-semibold text-ink group-hover:text-secondary truncate">
                          {item.reader.displayName}
                        </div>
                        <div className="text-xs text-muted truncate">@{item.reader.handle}</div>
                      </div>
                    </button>
                    {item.sharedInterests.length > 0 && (
                      <p className="mt-2 text-xs text-secondary line-clamp-1">
                        Shared: {item.sharedInterests.join(' · ')}
                      </p>
                    )}
                  </div>
                  <div className="pt-2 border-t border-hairline flex items-center justify-between gap-2 text-xs">
                    <span className="text-muted tabular-nums">
                      {item.publicListsCount} lists · {item.reviewsCount} reviews
                    </span>
                    {!isSelf && (
                      <button
                        type="button"
                        onClick={() => toggleFollow(item.reader.id)}
                        className={`px-2.5 py-1 rounded-md text-xs font-medium cursor-pointer ${
                          viewerFollows
                            ? 'bg-highlight text-ink border border-hairline'
                            : 'border border-border-strong text-ink hover:bg-subtle'
                        }`}
                      >
                        {viewerFollows ? 'Following' : 'Follow'}
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      )}
    </AppShell>
  );
}
