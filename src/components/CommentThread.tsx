import { useState } from 'react';
import { CornerDownRight, Edit3, Heart, ShieldAlert, Trash2 } from 'lucide-react';
import { usePlatform } from '../context/PlatformContext';
import { Avatar } from './Avatar';
import { CommunityPostComment, PublicationComment } from '../types/domain';

type ThreadComment = PublicationComment | CommunityPostComment;

interface CommentThreadProps {
  comments: ThreadComment[];
  contentAuthorId?: string;
  onReply: (parentCommentId: string, body: string) => Promise<void>;
  onEdit: (commentId: string, body: string) => Promise<void>;
  onDelete: (commentId: string) => Promise<void>;
  onToggleLike: (commentId: string) => Promise<void>;
  depth?: number;
  maxReplyDepth?: number;
}

export function CommentThread({
  comments,
  contentAuthorId,
  onReply,
  onEdit,
  onDelete,
  onToggleLike,
  depth = 0,
  maxReplyDepth = 2,
}: CommentThreadProps) {
  return (
    <div className={depth === 0 ? 'divide-y divide-hairline' : 'mt-3 pl-4 sm:pl-6 border-l border-hairline space-y-3'}>
      {comments.map((comment) => (
        <CommentRow
          key={comment.id}
          comment={comment}
          contentAuthorId={contentAuthorId}
          onReply={onReply}
          onEdit={onEdit}
          onDelete={onDelete}
          onToggleLike={onToggleLike}
          depth={depth}
          maxReplyDepth={maxReplyDepth}
        />
      ))}
    </div>
  );
}

interface CommentRowProps {
  comment: ThreadComment;
  contentAuthorId?: string;
  onReply: (parentCommentId: string, body: string) => Promise<void>;
  onEdit: (commentId: string, body: string) => Promise<void>;
  onDelete: (commentId: string) => Promise<void>;
  onToggleLike: (commentId: string) => Promise<void>;
  depth: number;
  maxReplyDepth: number;
}

function CommentRow({
  comment,
  contentAuthorId,
  onReply,
  onEdit,
  onDelete,
  onToggleLike,
  depth,
  maxReplyDepth,
}: CommentRowProps) {
  const { currentUser, openWriter, requireSignIn } = usePlatform();

  const [isReplying, setIsReplying] = useState(false);
  const [replyText, setReplyText] = useState('');
  const [submittingReply, setSubmittingReply] = useState(false);

  const [isEditing, setIsEditing] = useState(false);
  const [editText, setEditText] = useState(comment.body);
  const [submittingEdit, setSubmittingEdit] = useState(false);

  const [confirmDelete, setConfirmDelete] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [liking, setLiking] = useState(false);

  const isAuthorModeration = Boolean(
    comment.canDelete && !comment.canEdit && currentUser?.id === contentAuthorId,
  );
  const isContentAuthorComment = Boolean(contentAuthorId && comment.authorId === contentAuthorId);

  const handleReplySubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!replyText.trim()) return;
    if (!requireSignIn()) return;
    setSubmittingReply(true);
    try {
      await onReply(comment.id, replyText.trim());
      setReplyText('');
      setIsReplying(false);
    } finally {
      setSubmittingReply(false);
    }
  };

  const handleEditSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editText.trim()) return;
    setSubmittingEdit(true);
    try {
      await onEdit(comment.id, editText.trim());
      setIsEditing(false);
    } finally {
      setSubmittingEdit(false);
    }
  };

  const handleDeleteClick = async () => {
    if (!confirmDelete) {
      setConfirmDelete(true);
      return;
    }
    setDeleting(true);
    try {
      await onDelete(comment.id);
    } finally {
      setDeleting(false);
      setConfirmDelete(false);
    }
  };

  const handleLikeClick = async () => {
    if (!requireSignIn() || liking) return;
    setLiking(true);
    try {
      await onToggleLike(comment.id);
    } finally {
      setLiking(false);
    }
  };

  return (
    <div className={depth === 0 ? 'py-5' : 'pt-2'}>
      <div className="flex items-start gap-3">
        <button
          type="button"
          onClick={() => comment.author && openWriter(comment.author.handle)}
          className="shrink-0 cursor-pointer mt-0.5"
        >
          <Avatar user={comment.author} size={depth === 0 ? 'sm' : 'xs'} />
        </button>

        <div className="flex-1 min-w-0">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs">
            <button
              type="button"
              onClick={() => comment.author && openWriter(comment.author.handle)}
              className="font-semibold text-ink hover:text-secondary cursor-pointer"
            >
              {comment.author?.displayName ?? 'Community Member'}
            </button>
            {comment.author?.handle && (
              <span className="text-muted">@{comment.author.handle}</span>
            )}
            {isContentAuthorComment && (
              <>
                <span aria-hidden="true" className="text-muted">·</span>
                <span className="font-medium text-violet-ink">Author</span>
              </>
            )}
            <span aria-hidden="true" className="text-muted">·</span>
            <span className="text-muted">{comment.createdAt}</span>
            {comment.isEdited && (
              <>
                <span aria-hidden="true" className="text-muted">·</span>
                <span className="text-muted italic">edited</span>
              </>
            )}
          </div>

          {isEditing ? (
            <form onSubmit={handleEditSubmit} className="mt-2 space-y-2">
              <textarea
                rows={2}
                value={editText}
                onChange={(e) => setEditText(e.target.value)}
                className="w-full p-2.5 rounded-md bg-canvas border border-hairline text-sm text-ink resize-y focus:border-ink"
              />
              <div className="flex items-center gap-2 justify-end">
                <button
                  type="button"
                  onClick={() => {
                    setEditText(comment.body);
                    setIsEditing(false);
                  }}
                  className="px-2.5 py-1 text-xs text-secondary hover:text-ink cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={!editText.trim() || submittingEdit}
                  className="px-3 py-1 rounded-md bg-cta text-cta-fg text-xs font-semibold disabled:opacity-50 cursor-pointer"
                >
                  {submittingEdit ? 'Saving...' : 'Save'}
                </button>
              </div>
            </form>
          ) : (
            <p className="mt-1.5 text-sm leading-relaxed text-body whitespace-pre-wrap break-words">
              {comment.body}
            </p>
          )}

          {/* Action Row */}
          {!isEditing && (
            <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted">
              <button
                type="button"
                onClick={handleLikeClick}
                className={`inline-flex items-center gap-1 transition-colors tabular-nums cursor-pointer ${
                  comment.isLiked ? 'text-violet-ink font-semibold' : 'hover:text-ink'
                }`}
              >
                <Heart className="w-3.5 h-3.5" fill={comment.isLiked ? 'currentColor' : 'none'} />
                <span>{comment.likesCount > 0 ? comment.likesCount : 'Like'}</span>
              </button>

              {depth < maxReplyDepth && (
                <button
                  type="button"
                  onClick={() => {
                    if (!requireSignIn()) return;
                    setIsReplying((prev) => !prev);
                  }}
                  className="inline-flex items-center gap-1 hover:text-ink transition-colors cursor-pointer"
                >
                  <CornerDownRight className="w-3.5 h-3.5" />
                  <span>Reply</span>
                </button>
              )}

              {comment.canEdit && (
                <button
                  type="button"
                  onClick={() => {
                    setEditText(comment.body);
                    setIsEditing(true);
                  }}
                  className="inline-flex items-center gap-1 hover:text-ink transition-colors cursor-pointer"
                >
                  <Edit3 className="w-3 h-3" />
                  <span>Edit</span>
                </button>
              )}

              {comment.canDelete && (
                <button
                  type="button"
                  disabled={deleting}
                  onClick={handleDeleteClick}
                  className={`inline-flex items-center gap-1 transition-colors cursor-pointer ${
                    confirmDelete
                      ? 'text-apricot-ink font-semibold'
                      : 'hover:text-ink'
                  }`}
                >
                  {isAuthorModeration ? (
                    <ShieldAlert className="w-3 h-3" />
                  ) : (
                    <Trash2 className="w-3 h-3" />
                  )}
                  <span>
                    {deleting
                      ? 'Removing...'
                      : confirmDelete
                        ? 'Confirm remove'
                        : isAuthorModeration
                          ? 'Moderate'
                          : 'Delete'}
                  </span>
                </button>
              )}

              {confirmDelete && !deleting && (
                <button
                  type="button"
                  onClick={() => setConfirmDelete(false)}
                  className="hover:text-ink cursor-pointer"
                >
                  Cancel
                </button>
              )}
            </div>
          )}

          {/* Inline Reply Form */}
          {isReplying && (
            <form onSubmit={handleReplySubmit} className="mt-3 space-y-2">
              <textarea
                rows={2}
                value={replyText}
                onChange={(e) => setReplyText(e.target.value)}
                placeholder={`Reply to ${comment.author?.displayName ?? 'this comment'}...`}
                className="w-full p-2.5 rounded-md bg-canvas border border-hairline text-sm text-ink placeholder:text-muted resize-y focus:border-ink"
              />
              <div className="flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setReplyText('');
                    setIsReplying(false);
                  }}
                  className="px-2.5 py-1 text-xs text-secondary hover:text-ink cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={!replyText.trim() || submittingReply}
                  className="px-3.5 py-1.5 rounded-md bg-cta text-cta-fg text-xs font-semibold disabled:opacity-50 cursor-pointer"
                >
                  {submittingReply ? 'Replying...' : 'Post reply'}
                </button>
              </div>
            </form>
          )}

          {/* Nested Replies */}
          {comment.replies && comment.replies.length > 0 && (
            <CommentThread
              comments={comment.replies}
              contentAuthorId={contentAuthorId}
              onReply={onReply}
              onEdit={onEdit}
              onDelete={onDelete}
              onToggleLike={onToggleLike}
              depth={depth + 1}
              maxReplyDepth={maxReplyDepth}
            />
          )}
        </div>
      </div>
    </div>
  );
}
