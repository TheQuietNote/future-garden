import { useCallback, useEffect, useState } from 'react';
import {
  Award,
  BookOpen,
  Check,
  Edit3,
  Heart,
  Lightbulb,
  MessageCircle,
  Share2,
  Trash2,
} from 'lucide-react';
import { usePlatform } from '../context/PlatformContext';
import { apiRequest } from '../lib/api';
import { shareEntity } from '../lib/share';
import {
  COMMUNITY_POST_CATEGORIES,
  CommunityPost,
  CommunityPostCategory,
  CommunityPostComment,
  CommunityReactionType,
} from '../types/domain';
import { Avatar } from './Avatar';
import { CommentThread } from './CommentThread';

interface CommunityPostCardProps {
  post: CommunityPost;
  defaultOpenComments?: boolean;
  initialComments?: CommunityPostComment[];
  onUpdated?: (updated: CommunityPost) => void;
  onDeleted?: (postId: string) => void;
}

const CATEGORY_LABEL = new Map(COMMUNITY_POST_CATEGORIES.map((c) => [c.id, c.label]));

const REACTIONS: {
  id: CommunityReactionType;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}[] = [
  { id: 'like', label: 'Like', icon: Heart },
  { id: 'insightful', label: 'Insightful', icon: Lightbulb },
  { id: 'celebrate', label: 'Celebrate', icon: Award },
];

export function CommunityPostCard({
  post,
  defaultOpenComments = false,
  initialComments,
  onUpdated,
  onDeleted,
}: CommunityPostCardProps) {
  const {
    currentUser,
    followingIds,
    toggleFollow,
    openWriter,
    openPublication,
    navigate,
    requireSignIn,
    showToast,
  } = usePlatform();

  const [localPost, setLocalPost] = useState<CommunityPost>(post);
  const [commentsOpen, setCommentsOpen] = useState(defaultOpenComments);
  const [comments, setComments] = useState<CommunityPostComment[]>(initialComments ?? []);
  const [loadingComments, setLoadingComments] = useState(false);
  const [commentsLoaded, setCommentsLoaded] = useState(Boolean(initialComments));
  const [newReplyText, setNewReplyText] = useState('');
  const [postingReply, setPostingReply] = useState(false);

  const [isEditing, setIsEditing] = useState(false);
  const [editBody, setEditBody] = useState(post.body);
  const [editCategory, setEditCategory] = useState<CommunityPostCategory>(post.category);
  const [savingEdit, setSavingEdit] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [copiedShare, setCopiedShare] = useState(false);

  useEffect(() => {
    setLocalPost(post);
  }, [post]);

  const loadComments = useCallback(async () => {
    setLoadingComments(true);
    try {
      const data = await apiRequest<{ comments: CommunityPostComment[] }>(
        `/api/community/posts/${encodeURIComponent(localPost.id)}/comments`,
      );
      setComments(data.comments);
      setCommentsLoaded(true);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Unable to load replies.');
    } finally {
      setLoadingComments(false);
    }
  }, [localPost.id, showToast]);

  useEffect(() => {
    if (commentsOpen && !commentsLoaded) {
      loadComments();
    }
  }, [commentsOpen, commentsLoaded, loadComments]);

  const author = localPost.author;
  const isOwner = Boolean(currentUser && currentUser.id === localPost.authorId);
  const isFollowingAuthor = Boolean(author && followingIds.includes(author.id));

  const handleReact = async (reactionType: CommunityReactionType) => {
    if (!requireSignIn()) return;
    try {
      const res = await apiRequest<{
        viewerReaction: CommunityReactionType | null;
        reactionsCount: number;
        reactionBreakdown: Record<CommunityReactionType, number>;
      }>(`/api/community/posts/${encodeURIComponent(localPost.id)}/react`, {
        method: 'POST',
        body: { reactionType },
        requireToken: true,
      });
      const updated: CommunityPost = {
        ...localPost,
        viewerReaction: res.viewerReaction,
        reactionsCount: res.reactionsCount,
        reactionBreakdown: res.reactionBreakdown,
      };
      setLocalPost(updated);
      onUpdated?.(updated);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not update reaction.');
    }
  };

  const handleSaveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editBody.trim()) return;
    setSavingEdit(true);
    try {
      const data = await apiRequest<{ post: CommunityPost }>(
        `/api/community/posts/${encodeURIComponent(localPost.id)}`,
        {
          method: 'PATCH',
          body: { body: editBody.trim(), category: editCategory },
          requireToken: true,
        },
      );
      setLocalPost(data.post);
      onUpdated?.(data.post);
      setIsEditing(false);
      showToast('Post updated');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not update post.');
    } finally {
      setSavingEdit(false);
    }
  };

  const handleDeletePost = async () => {
    if (!confirmDelete) {
      setConfirmDelete(true);
      return;
    }
    try {
      await apiRequest(`/api/community/posts/${encodeURIComponent(localPost.id)}`, {
        method: 'DELETE',
        requireToken: true,
      });
      showToast('Post deleted');
      onDeleted?.(localPost.id);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not delete post.');
    }
  };

  const handleShare = async () => {
    const res = await shareEntity({
      targetType: 'community_post',
      targetId: localPost.id,
      slugOrId: localPost.id,
      title: `${author?.displayName ?? 'Reader'} on Future Garden`,
      text: localPost.body.slice(0, 120),
    });
    if (res.channel === 'copy_link') {
      setCopiedShare(true);
      showToast('Post link copied');
      window.setTimeout(() => setCopiedShare(false), 2000);
    }
  };

  const handleTopReplySubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newReplyText.trim()) return;
    if (!requireSignIn()) return;
    setPostingReply(true);
    try {
      await apiRequest(`/api/community/posts/${encodeURIComponent(localPost.id)}/comments`, {
        method: 'POST',
        body: { body: newReplyText.trim() },
        requireToken: true,
      });
      setNewReplyText('');
      await loadComments();
      const updated = { ...localPost, commentsCount: localPost.commentsCount + 1 };
      setLocalPost(updated);
      onUpdated?.(updated);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not post reply.');
    } finally {
      setPostingReply(false);
    }
  };

  const handleNestedReply = async (parentCommentId: string, body: string) => {
    await apiRequest(`/api/community/posts/${encodeURIComponent(localPost.id)}/comments`, {
      method: 'POST',
      body: { body, parentCommentId },
      requireToken: true,
    });
    await loadComments();
    const updated = { ...localPost, commentsCount: localPost.commentsCount + 1 };
    setLocalPost(updated);
    onUpdated?.(updated);
  };

  const handleEditComment = async (commentId: string, body: string) => {
    await apiRequest(`/api/community/comments/${encodeURIComponent(commentId)}`, {
      method: 'PATCH',
      body: { body },
      requireToken: true,
    });
    await loadComments();
    showToast('Reply updated');
  };

  const handleDeleteComment = async (commentId: string) => {
    await apiRequest(`/api/community/comments/${encodeURIComponent(commentId)}`, {
      method: 'DELETE',
      requireToken: true,
    });
    await loadComments();
    const updated = { ...localPost, commentsCount: Math.max(0, localPost.commentsCount - 1) };
    setLocalPost(updated);
    onUpdated?.(updated);
    showToast('Reply removed');
  };

  const handleToggleCommentLike = async (commentId: string) => {
    await apiRequest(`/api/community/comments/${encodeURIComponent(commentId)}/like`, {
      method: 'POST',
      requireToken: true,
    });
    await loadComments();
  };

  return (
    <article className="py-6 border-b border-hairline">
      {/* Header: Author + Category Kicker + Follow / Owner Actions */}
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-start gap-3 min-w-0">
          <button
            type="button"
            onClick={() => author && openWriter(author.handle)}
            className="shrink-0 cursor-pointer"
          >
            <Avatar user={author} size="md" />
          </button>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-sm">
              <button
                type="button"
                onClick={() => author && openWriter(author.handle)}
                className="font-semibold text-ink hover:text-secondary cursor-pointer truncate"
              >
                {author?.displayName ?? 'Community Member'}
              </button>
              {author?.handle && (
                <span className="text-xs text-muted">@{author.handle}</span>
              )}
              {!isOwner && author && !isFollowingAuthor && (
                <>
                  <span aria-hidden="true" className="text-muted text-xs">·</span>
                  <button
                    type="button"
                    onClick={() => toggleFollow(author.id)}
                    className="text-xs font-semibold text-violet-ink hover:underline cursor-pointer"
                  >
                    Follow
                  </button>
                </>
              )}
            </div>
            <div className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-muted">
              <span className="text-secondary font-medium">
                {CATEGORY_LABEL.get(localPost.category) ?? 'Community note'}
              </span>
              <span aria-hidden="true">·</span>
              <button
                type="button"
                onClick={() => navigate('community', localPost.id)}
                className="hover:text-ink cursor-pointer"
              >
                {localPost.createdAt}
              </button>
              {localPost.isEdited && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="italic">edited</span>
                </>
              )}
            </div>
          </div>
        </div>

        {isOwner && !isEditing && (
          <div className="flex items-center gap-1 shrink-0">
            <button
              type="button"
              onClick={() => {
                setEditBody(localPost.body);
                setEditCategory(localPost.category);
                setIsEditing(true);
              }}
              aria-label="Edit post"
              className="p-1.5 rounded-md text-muted hover:text-ink hover:bg-subtle transition-colors cursor-pointer"
            >
              <Edit3 className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={handleDeletePost}
              aria-label="Delete post"
              className={`px-2 py-1.5 rounded-md text-xs inline-flex items-center gap-1 transition-colors cursor-pointer ${
                confirmDelete
                  ? 'bg-apricot/20 text-ink font-semibold'
                  : 'text-muted hover:text-ink hover:bg-subtle'
              }`}
            >
              <Trash2 className="w-3.5 h-3.5" />
              {confirmDelete && <span>Confirm</span>}
            </button>
          </div>
        )}
      </div>

      {/* Body or Inline Editor */}
      <div className="mt-3 sm:pl-[52px]">
        {isEditing ? (
          <form onSubmit={handleSaveEdit} className="space-y-3">
            <select
              value={editCategory}
              onChange={(e) => setEditCategory(e.target.value as CommunityPostCategory)}
              className="px-3 py-1.5 rounded-md bg-canvas border border-hairline text-xs text-ink"
            >
              {COMMUNITY_POST_CATEGORIES.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.label}
                </option>
              ))}
            </select>
            <textarea
              rows={3}
              value={editBody}
              onChange={(e) => setEditBody(e.target.value)}
              className="w-full p-3 rounded-lg bg-canvas border border-hairline text-sm text-ink resize-y"
            />
            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setIsEditing(false)}
                className="px-3 py-1.5 text-xs text-secondary hover:text-ink cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={!editBody.trim() || savingEdit}
                className="px-4 py-1.5 rounded-md bg-cta text-cta-fg text-xs font-semibold disabled:opacity-50 cursor-pointer"
              >
                {savingEdit ? 'Saving...' : 'Save changes'}
              </button>
            </div>
          </form>
        ) : (
          <p className="text-[15px] leading-[1.65] text-body whitespace-pre-wrap break-words">
            {localPost.body}
          </p>
        )}

        {/* Attached Image */}
        {localPost.imageUrl && (
          <div className="mt-3.5 overflow-hidden rounded-lg border border-hairline bg-elevated max-h-[380px]">
            <img
              src={localPost.imageUrl}
              alt={`Attachment by ${author?.displayName ?? 'community member'}`}
              referrerPolicy="no-referrer"
              className="w-full max-h-[380px] object-cover"
            />
          </div>
        )}

        {/* Attached Publication Reference */}
        {localPost.linkedPublication && (
          <button
            type="button"
            onClick={() => openPublication(localPost.linkedPublication!.slug)}
            className="mt-3.5 w-full p-4 rounded-lg bg-card border border-hairline hover:border-border-strong text-left flex items-start justify-between gap-4 transition-colors cursor-pointer group"
          >
            <div className="min-w-0">
              <div className="text-[11px] font-medium text-secondary flex items-center gap-1.5">
                <BookOpen className="w-3.5 h-3.5" />
                <span className="capitalize">{localPost.linkedPublication.format}</span>
                {localPost.linkedPublication.author && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span>{localPost.linkedPublication.author.displayName}</span>
                  </>
                )}
                <span aria-hidden="true">·</span>
                <span className="tabular-nums">{localPost.linkedPublication.readTimeMinutes} min read</span>
              </div>
              <div className="mt-1 font-serif text-base font-semibold text-ink group-hover:text-secondary transition-colors">
                {localPost.linkedPublication.title}
              </div>
              {localPost.linkedPublication.excerpt && (
                <p className="mt-1 text-xs text-secondary line-clamp-2 leading-relaxed">
                  {localPost.linkedPublication.excerpt}
                </p>
              )}
            </div>
          </button>
        )}

        {/* Reactions, Discussion Toggle & Share */}
        <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-1.5">
            {REACTIONS.map((r) => {
              const Icon = r.icon;
              const active = localPost.viewerReaction === r.id;
              const count = localPost.reactionBreakdown[r.id] ?? 0;
              return (
                <button
                  key={r.id}
                  type="button"
                  onClick={() => handleReact(r.id)}
                  className={`px-2.5 py-1.5 rounded-md text-xs inline-flex items-center gap-1.5 transition-colors tabular-nums cursor-pointer ${
                    active
                      ? 'bg-highlight text-ink font-semibold border border-border-strong'
                      : 'text-secondary hover:text-ink hover:bg-subtle/70 border border-transparent'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5" />
                  <span>{r.label}</span>
                  {count > 0 && <span className="font-mono text-[11px]">{count}</span>}
                </button>
              );
            })}

            <button
              type="button"
              onClick={() => setCommentsOpen((prev) => !prev)}
              className={`px-2.5 py-1.5 rounded-md text-xs inline-flex items-center gap-1.5 transition-colors tabular-nums cursor-pointer ${
                commentsOpen
                  ? 'bg-elevated text-ink font-medium'
                  : 'text-secondary hover:text-ink hover:bg-subtle/70'
              }`}
            >
              <MessageCircle className="w-3.5 h-3.5" />
              <span>
                {localPost.commentsCount > 0 ? `${localPost.commentsCount} replies` : 'Reply'}
              </span>
            </button>
          </div>

          <button
            type="button"
            onClick={handleShare}
            className="px-2.5 py-1.5 rounded-md text-xs text-secondary hover:text-ink hover:bg-subtle/70 inline-flex items-center gap-1.5 transition-colors cursor-pointer"
          >
            {copiedShare ? <Check className="w-3.5 h-3.5" /> : <Share2 className="w-3.5 h-3.5" />}
            <span>{copiedShare ? 'Copied' : 'Share'}</span>
          </button>
        </div>

        {/* Threaded Replies Drawer */}
        {commentsOpen && (
          <div className="mt-4 pt-4 border-t border-hairline">
            {currentUser ? (
              <form onSubmit={handleTopReplySubmit} className="flex items-start gap-2.5 mb-3">
                <Avatar user={currentUser} size="xs" className="mt-1.5" />
                <div className="flex-1 flex flex-col sm:flex-row gap-2">
                  <input
                    type="text"
                    value={newReplyText}
                    onChange={(e) => setNewReplyText(e.target.value)}
                    placeholder="Add a reply to this conversation..."
                    className="flex-1 px-3 py-2 rounded-md bg-canvas border border-hairline text-xs text-ink placeholder:text-muted focus:border-ink"
                  />
                  <button
                    type="submit"
                    disabled={!newReplyText.trim() || postingReply}
                    className="px-3.5 py-2 rounded-md bg-cta text-cta-fg text-xs font-semibold disabled:opacity-50 whitespace-nowrap cursor-pointer"
                  >
                    {postingReply ? 'Posting...' : 'Reply'}
                  </button>
                </div>
              </form>
            ) : (
              <div className="mb-3 flex items-center justify-between gap-2 text-xs text-secondary">
                <span>Sign in to join this conversation.</span>
                <button
                  type="button"
                  onClick={() => requireSignIn()}
                  className="font-semibold text-ink underline underline-offset-4 cursor-pointer"
                >
                  Sign in
                </button>
              </div>
            )}

            {loadingComments ? (
              <div className="py-4 text-xs text-muted">Loading replies...</div>
            ) : comments.length === 0 ? (
              <div className="py-2 text-xs text-muted">No replies yet. Start the thread above.</div>
            ) : (
              <CommentThread
                comments={comments}
                contentAuthorId={localPost.authorId}
                onReply={handleNestedReply}
                onEdit={handleEditComment}
                onDelete={handleDeleteComment}
                onToggleLike={handleToggleCommentLike}
                maxReplyDepth={1}
              />
            )}
          </div>
        )}
      </div>
    </article>
  );
}
