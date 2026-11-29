import { useCallback, useEffect, useRef, useState } from 'react';
import { ArrowLeft, BookOpen, ImagePlus, MessageSquare, Send, X } from 'lucide-react';
import { AppShell } from '../components/AppShell';
import { Avatar } from '../components/Avatar';
import { CommunityPostCard } from '../components/CommunityPostCard';
import { DiscoverySidebar } from '../components/DiscoverySidebar';
import { usePlatform } from '../context/PlatformContext';
import { apiRequest } from '../lib/api';
import {
  COMMUNITY_POST_CATEGORIES,
  CommunityPost,
  CommunityPostCategory,
  CommunityPostComment,
} from '../types/domain';

interface CommunityPageProps {
  postId?: string;
}

type FeedScope = 'all' | 'following';

export function CommunityPage({ postId }: CommunityPageProps) {
  const {
    currentUser,
    publications,
    navigate,
    uploadImage,
    showToast,
  } = usePlatform();

  // Single post permalink mode (#/community/:postId)
  const [singlePost, setSinglePost] = useState<CommunityPost | null>(null);
  const [singleComments, setSingleComments] = useState<CommunityPostComment[]>([]);
  const [singleLoading, setSingleLoading] = useState(Boolean(postId));
  const [singleError, setSingleError] = useState<string | null>(null);

  // Feed mode state
  const [scope, setScope] = useState<FeedScope>('all');
  const [categoryFilter, setCategoryFilter] = useState<string>('all');
  const [posts, setPosts] = useState<CommunityPost[]>([]);
  const [hasMore, setHasMore] = useState(false);
  const [loading, setLoading] = useState(!postId);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Post composer state
  const [composerCategory, setComposerCategory] =
    useState<CommunityPostCategory>('reading_update');
  const [composerBody, setComposerBody] = useState('');
  const [composerImageUrl, setComposerImageUrl] = useState<string | null>(null);
  const [composerLinkedPubId, setComposerLinkedPubId] = useState('');
  const [uploadingImg, setUploadingImg] = useState(false);
  const [publishingPost, setPublishingPost] = useState(false);

  const imageInputRef = useRef<HTMLInputElement | null>(null);

  const loadSinglePost = useCallback(async (id: string) => {
    setSingleLoading(true);
    setSingleError(null);
    try {
      const data = await apiRequest<{ post: CommunityPost; comments: CommunityPostComment[] }>(
        `/api/community/posts/${encodeURIComponent(id)}`,
      );
      setSinglePost(data.post);
      setSingleComments(data.comments);
    } catch (err) {
      setSingleError(err instanceof Error ? err.message : 'Community post not found.');
      setSinglePost(null);
    } finally {
      setSingleLoading(false);
    }
  }, []);

  const loadFeed = useCallback(
    async (offset = 0, append = false) => {
      if (append) setLoadingMore(true);
      else setLoading(true);
      setError(null);
      try {
        const params = new URLSearchParams();
        if (scope === 'following') params.set('feed', 'following');
        if (categoryFilter !== 'all') params.set('category', categoryFilter);
        params.set('limit', '15');
        params.set('offset', String(offset));

        const data = await apiRequest<{ posts: CommunityPost[]; hasMore: boolean }>(
          `/api/community/posts?${params.toString()}`,
        );
        setPosts((prev) => (append ? [...prev, ...data.posts] : data.posts));
        setHasMore(data.hasMore);
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Unable to load community feed.');
      } finally {
        setLoading(false);
        setLoadingMore(false);
      }
    },
    [categoryFilter, scope],
  );

  useEffect(() => {
    if (postId) {
      loadSinglePost(postId);
    } else {
      loadFeed(0, false);
    }
  }, [postId, loadSinglePost, loadFeed]);

  const handleUploadPostImage = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadingImg(true);
    try {
      const url = await uploadImage(file);
      setComposerImageUrl(url);
      showToast('Image attached');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Unable to upload image.');
    } finally {
      setUploadingImg(false);
      e.target.value = '';
    }
  };

  const handleCreatePost = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!composerBody.trim()) return;
    setPublishingPost(true);
    try {
      const data = await apiRequest<{ post: CommunityPost }>('/api/community/posts', {
        method: 'POST',
        body: {
          category: composerCategory,
          body: composerBody.trim(),
          imageUrl: composerImageUrl,
          linkedPublicationId: composerLinkedPubId || null,
        },
        requireToken: true,
      });
      setPosts((prev) => [data.post, ...prev]);
      setComposerBody('');
      setComposerImageUrl(null);
      setComposerLinkedPubId('');
      showToast('Shared with the community');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Unable to publish post.');
    } finally {
      setPublishingPost(false);
    }
  };

  const activePrompt =
    COMMUNITY_POST_CATEGORIES.find((c) => c.id === composerCategory)?.prompt ??
    'Share a reading note, question, or writing update...';

  // Permalink view for a shared community post (#/community/:postId)
  if (postId) {
    return (
      <AppShell rightSidebar={<DiscoverySidebar />}>
        <div className="pb-4 border-b border-hairline">
          <button
            type="button"
            onClick={() => navigate('community')}
            className="inline-flex items-center gap-1.5 text-xs font-medium text-secondary hover:text-ink cursor-pointer"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>Back to Community</span>
          </button>
        </div>

        {singleLoading ? (
          <div className="py-10 space-y-4">
            <div className="h-32 rounded-lg bg-elevated animate-pulse" />
          </div>
        ) : singleError || !singlePost ? (
          <div className="py-16 text-center space-y-3">
            <h1 className="font-serif text-2xl font-semibold text-ink">Post unavailable</h1>
            <p className="text-sm text-secondary">{singleError ?? 'This conversation could not be found.'}</p>
            <button
              type="button"
              onClick={() => navigate('community')}
              className="px-4 py-2 rounded-md bg-cta text-cta-fg text-xs font-semibold cursor-pointer"
            >
              Browse Community
            </button>
          </div>
        ) : (
          <CommunityPostCard
            post={singlePost}
            defaultOpenComments
            initialComments={singleComments}
            onUpdated={(updated) => setSinglePost(updated)}
            onDeleted={() => navigate('community')}
          />
        )}
      </AppShell>
    );
  }

  return (
    <AppShell rightSidebar={<DiscoverySidebar />}>
      {/* Page Header */}
      <header className="pb-6 border-b border-hairline">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
          <div>
            <h1 className="font-serif text-3xl sm:text-[34px] font-semibold tracking-tight text-ink">
              Community
            </h1>
            <p className="mt-1.5 text-sm text-secondary max-w-xl">
              Reading notes, questions, recommendations, and dispatches from writers and readers across Future Garden.
            </p>
          </div>

          <div className="inline-flex items-center gap-1 p-1 rounded-lg bg-elevated border border-hairline self-start sm:self-auto shrink-0">
            <button
              type="button"
              onClick={() => setScope('all')}
              className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
                scope === 'all' ? 'bg-cta text-cta-fg' : 'text-secondary hover:text-ink'
              }`}
            >
              Everyone
            </button>
            <button
              type="button"
              onClick={() => setScope('following')}
              className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
                scope === 'following' ? 'bg-cta text-cta-fg' : 'text-secondary hover:text-ink'
              }`}
            >
              Following
            </button>
          </div>
        </div>

        {/* Category Filter Bar */}
        <div className="mt-5 flex items-center gap-1.5 overflow-x-auto pb-1">
          <button
            type="button"
            onClick={() => setCategoryFilter('all')}
            className={`px-3 py-1.5 rounded-md text-xs font-medium whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
              categoryFilter === 'all'
                ? 'bg-highlight text-ink border border-border-strong'
                : 'text-secondary hover:text-ink hover:bg-subtle/70'
            }`}
          >
            All topics
          </button>
          {COMMUNITY_POST_CATEGORIES.map((cat) => (
            <button
              key={cat.id}
              type="button"
              onClick={() => setCategoryFilter(cat.id)}
              className={`px-3 py-1.5 rounded-md text-xs font-medium whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                categoryFilter === cat.id
                  ? 'bg-highlight text-ink border border-border-strong'
                  : 'text-secondary hover:text-ink hover:bg-subtle/70'
              }`}
            >
              {cat.label}
            </button>
          ))}
        </div>
      </header>

      {/* Post Composer */}
      <section aria-label="Create a community post" className="py-6 border-b border-hairline">
        {currentUser ? (
          <form
            onSubmit={handleCreatePost}
            className="p-5 rounded-xl bg-card border border-hairline space-y-4"
          >
            <div className="flex items-start gap-3">
              <Avatar user={currentUser} size="md" />
              <div className="flex-1 min-w-0 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-ink">
                    {currentUser.displayName}
                  </span>
                  <select
                    aria-label="Post type"
                    value={composerCategory}
                    onChange={(e) => setComposerCategory(e.target.value as CommunityPostCategory)}
                    className="px-2.5 py-1.5 rounded-md bg-canvas border border-hairline text-xs text-ink"
                  >
                    {COMMUNITY_POST_CATEGORIES.map((cat) => (
                      <option key={cat.id} value={cat.id}>
                        {cat.label}
                      </option>
                    ))}
                  </select>
                </div>

                <textarea
                  rows={3}
                  value={composerBody}
                  onChange={(e) => setComposerBody(e.target.value)}
                  placeholder={activePrompt}
                  className="w-full bg-transparent text-sm leading-relaxed text-ink placeholder:text-muted resize-y focus:outline-none"
                />

                {composerImageUrl && (
                  <div className="relative inline-block overflow-hidden rounded-lg border border-hairline max-w-sm">
                    <img
                      src={composerImageUrl}
                      alt="Uploaded post preview"
                      referrerPolicy="no-referrer"
                      className="max-h-48 object-cover"
                    />
                    <button
                      type="button"
                      onClick={() => setComposerImageUrl(null)}
                      aria-label="Remove image"
                      className="absolute top-2 right-2 w-7 h-7 rounded-full bg-deep-teal/85 text-cloud flex items-center justify-center cursor-pointer"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                )}

                <div className="pt-3 border-t border-hairline flex flex-wrap items-center justify-between gap-3">
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      disabled={uploadingImg}
                      onClick={() => imageInputRef.current?.click()}
                      className="px-2.5 py-1.5 rounded-md border border-hairline text-xs font-medium text-secondary hover:text-ink hover:bg-subtle inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                    >
                      <ImagePlus className="w-3.5 h-3.5" />
                      <span>{uploadingImg ? 'Uploading...' : 'Add image'}</span>
                    </button>
                    <input
                      ref={imageInputRef}
                      type="file"
                      accept="image/png,image/jpeg,image/webp,image/gif"
                      onChange={handleUploadPostImage}
                      className="hidden"
                    />

                    <div className="inline-flex items-center gap-1.5">
                      <BookOpen className="w-3.5 h-3.5 text-muted shrink-0" />
                      <select
                        aria-label="Attach a publication"
                        value={composerLinkedPubId}
                        onChange={(e) => setComposerLinkedPubId(e.target.value)}
                        className="max-w-[200px] px-2.5 py-1.5 rounded-md bg-canvas border border-hairline text-xs text-secondary truncate"
                      >
                        <option value="">Attach publication (optional)</option>
                        {publications
                          .filter((p) => p.status === 'published')
                          .slice(0, 16)
                          .map((pub) => (
                            <option key={pub.id} value={pub.id}>
                              {pub.title}
                            </option>
                          ))}
                      </select>
                    </div>
                  </div>

                  <button
                    type="submit"
                    disabled={!composerBody.trim() || publishingPost || uploadingImg}
                    className="px-4 py-2 rounded-md bg-cta text-cta-fg text-xs font-semibold inline-flex items-center gap-1.5 hover:opacity-90 disabled:opacity-40 cursor-pointer"
                  >
                    <Send className="w-3.5 h-3.5" />
                    <span>{publishingPost ? 'Posting...' : 'Post'}</span>
                  </button>
                </div>
              </div>
            </div>
          </form>
        ) : (
          <div className="p-5 rounded-xl bg-card border border-hairline flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="flex items-start gap-3">
              <MessageSquare className="w-5 h-5 text-secondary shrink-0 mt-0.5" />
              <div>
                <div className="text-sm font-semibold text-ink">Join the reading room conversation</div>
                <p className="mt-0.5 text-xs text-secondary">
                  Sign in to post reading updates, ask questions, share recommendations, and reply to writers.
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => navigate('auth')}
              className="px-4 py-2 rounded-md bg-cta text-cta-fg text-xs font-semibold whitespace-nowrap self-start sm:self-auto cursor-pointer"
            >
              Sign in
            </button>
          </div>
        )}
      </section>

      {/* Community Feed Stream */}
      <section aria-label="Community conversations">
        {loading ? (
          <div className="py-8 space-y-5">
            {[1, 2, 3].map((i) => (
              <div key={i} className="h-36 rounded-lg bg-elevated animate-pulse" />
            ))}
          </div>
        ) : error ? (
          <div className="py-12 text-center space-y-3">
            <p className="text-sm text-secondary">{error}</p>
            <button
              type="button"
              onClick={() => loadFeed(0, false)}
              className="px-4 py-2 rounded-md border border-hairline text-xs font-medium text-ink hover:bg-subtle cursor-pointer"
            >
              Retry
            </button>
          </div>
        ) : posts.length === 0 ? (
          <div className="py-16 text-center space-y-3">
            <p className="text-sm text-secondary">
              {scope === 'following'
                ? currentUser
                  ? 'No community posts yet from people you follow.'
                  : 'Sign in to see posts from writers and readers you follow.'
                : 'No community posts in this category yet. Start the first conversation above.'}
            </p>
            {scope === 'following' && (
              <button
                type="button"
                onClick={() => setScope('all')}
                className="px-4 py-2 rounded-md border border-hairline text-xs font-medium text-ink hover:bg-subtle cursor-pointer"
              >
                View everyone
              </button>
            )}
          </div>
        ) : (
          <>
            <div>
              {posts.map((post) => (
                <CommunityPostCard
                  key={post.id}
                  post={post}
                  onUpdated={(updated) =>
                    setPosts((prev) => prev.map((p) => (p.id === updated.id ? updated : p)))
                  }
                  onDeleted={(deletedId) =>
                    setPosts((prev) => prev.filter((p) => p.id !== deletedId))
                  }
                />
              ))}
            </div>

            {hasMore && (
              <div className="py-6 text-center">
                <button
                  type="button"
                  disabled={loadingMore}
                  onClick={() => loadFeed(posts.length, true)}
                  className="px-5 py-2 rounded-md border border-hairline text-xs font-medium text-ink hover:bg-subtle disabled:opacity-50 cursor-pointer"
                >
                  {loadingMore ? 'Loading...' : 'Load older posts'}
                </button>
              </div>
            )}
          </>
        )}
      </section>
    </AppShell>
  );
}
