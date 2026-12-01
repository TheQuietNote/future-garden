import crypto from 'crypto';
import { and, asc, desc, eq, inArray, isNull, or, sql } from 'drizzle-orm';
import { db } from './index.ts';
import {
  commentLikes,
  comments,
  communityCommentLikes,
  communityPostComments,
  communityPostReactions,
  communityPosts,
  follows,
  notificationPreferences,
  notifications,
  publications,
  readingListFollows,
  readingListItems,
  readingLists,
  shareEvents,
  users,
} from './schema.ts';
import {
  AppError,
  formatDateLabel,
  formatRelativeTime,
  getFollowCounts,
  mapUserRow,
  sanitizeSafeUrl,
  VALID_THEMES,
} from './shared.ts';
import type {
  CommunityPost,
  CommunityPostCategory,
  CommunityPostComment,
  CommunityReactionType,
  CoverTheme,
  NotificationPreferences,
  NotificationType,
  Publication,
  PublicationComment,
  PublicationFormat,
  ReadingList,
  UserProfile,
} from '../types/domain.ts';

const VALID_POST_CATEGORIES = new Set<CommunityPostCategory>([
  'reading_update',
  'question',
  'recommendation',
  'writing_update',
  'announcement',
  'book_thought',
  'publication_announcement',
]);

const VALID_REACTIONS = new Set<CommunityReactionType>(['like', 'insightful', 'celebrate']);

const DEFAULT_NOTIFICATION_PREFS: NotificationPreferences = {
  notifyFollows: true,
  notifyPublicationLikes: true,
  notifyPublicationComments: true,
  notifyCommentReplies: true,
  notifyCommunityReactions: true,
  notifyCommunityReplies: true,
  notifyFollowedPublications: true,
  notifyBookVaultUpdates: true,
  notifyReviews: true,
  notifyReviewHelpful: true,
  notifyListFollows: true,
  notifyGenreReleases: false,
  notifyCollectionUpdates: true,
  notifyRecommendations: false,
};

const VALID_SHARE_TARGETS = new Set([
  'publication',
  'profile',
  'community_post',
  'reading_list',
  'vault_campaign',
  'collection',
]);

// ============================================================================
// Notification Preferences & Deduplicated Preference-Aware Creation
// ============================================================================

export async function getNotificationPreferencesRecord(
  userUid: string,
): Promise<NotificationPreferences> {
  try {
    const rows = await db
      .select()
      .from(notificationPreferences)
      .where(eq(notificationPreferences.userUid, userUid))
      .limit(1);
    if (rows.length === 0) return { ...DEFAULT_NOTIFICATION_PREFS };
    const r = rows[0];
    return {
      notifyFollows: r.notifyFollows,
      notifyPublicationLikes: r.notifyPublicationLikes,
      notifyPublicationComments: r.notifyPublicationComments,
      notifyCommentReplies: r.notifyCommentReplies,
      notifyCommunityReactions: r.notifyCommunityReactions,
      notifyCommunityReplies: r.notifyCommunityReplies,
      notifyFollowedPublications: r.notifyFollowedPublications,
      notifyBookVaultUpdates: r.notifyBookVaultUpdates,
      notifyReviews: r.notifyReviews,
      notifyReviewHelpful: r.notifyReviewHelpful,
      notifyListFollows: r.notifyListFollows,
      notifyGenreReleases: r.notifyGenreReleases,
      notifyCollectionUpdates: r.notifyCollectionUpdates,
      notifyRecommendations: r.notifyRecommendations,
    };
  } catch (error) {
    console.error('Database error in getNotificationPreferencesRecord:', error);
    throw new Error('Could not load notification preferences.', { cause: error });
  }
}

export async function updateNotificationPreferencesRecord(
  userUid: string,
  patch: Partial<NotificationPreferences>,
): Promise<NotificationPreferences> {
  try {
    const current = await getNotificationPreferencesRecord(userUid);
    const next: NotificationPreferences = {
      notifyFollows:
        typeof patch.notifyFollows === 'boolean' ? patch.notifyFollows : current.notifyFollows,
      notifyPublicationLikes:
        typeof patch.notifyPublicationLikes === 'boolean'
          ? patch.notifyPublicationLikes
          : current.notifyPublicationLikes,
      notifyPublicationComments:
        typeof patch.notifyPublicationComments === 'boolean'
          ? patch.notifyPublicationComments
          : current.notifyPublicationComments,
      notifyCommentReplies:
        typeof patch.notifyCommentReplies === 'boolean'
          ? patch.notifyCommentReplies
          : current.notifyCommentReplies,
      notifyCommunityReactions:
        typeof patch.notifyCommunityReactions === 'boolean'
          ? patch.notifyCommunityReactions
          : current.notifyCommunityReactions,
      notifyCommunityReplies:
        typeof patch.notifyCommunityReplies === 'boolean'
          ? patch.notifyCommunityReplies
          : current.notifyCommunityReplies,
      notifyFollowedPublications:
        typeof patch.notifyFollowedPublications === 'boolean'
          ? patch.notifyFollowedPublications
          : current.notifyFollowedPublications,
      notifyBookVaultUpdates:
        typeof patch.notifyBookVaultUpdates === 'boolean'
          ? patch.notifyBookVaultUpdates
          : current.notifyBookVaultUpdates,
      notifyReviews:
        typeof patch.notifyReviews === 'boolean' ? patch.notifyReviews : current.notifyReviews,
      notifyReviewHelpful:
        typeof patch.notifyReviewHelpful === 'boolean'
          ? patch.notifyReviewHelpful
          : current.notifyReviewHelpful,
      notifyListFollows:
        typeof patch.notifyListFollows === 'boolean'
          ? patch.notifyListFollows
          : current.notifyListFollows,
      notifyGenreReleases:
        typeof patch.notifyGenreReleases === 'boolean'
          ? patch.notifyGenreReleases
          : current.notifyGenreReleases,
      notifyCollectionUpdates:
        typeof patch.notifyCollectionUpdates === 'boolean'
          ? patch.notifyCollectionUpdates
          : current.notifyCollectionUpdates,
      notifyRecommendations:
        typeof patch.notifyRecommendations === 'boolean'
          ? patch.notifyRecommendations
          : current.notifyRecommendations,
    };

    await db
      .insert(notificationPreferences)
      .values({
        userUid,
        ...next,
        updatedAt: new Date(),
      })
      .onConflictDoUpdate({
        target: notificationPreferences.userUid,
        set: {
          ...next,
          updatedAt: new Date(),
        },
      });

    return next;
  } catch (error) {
    console.error('Database error in updateNotificationPreferencesRecord:', error);
    throw new Error('Could not save notification preferences.', { cause: error });
  }
}

function isNotificationAllowed(
  prefs: NotificationPreferences,
  type: NotificationType,
): boolean {
  switch (type) {
    case 'follow':
      return prefs.notifyFollows;
    case 'like':
      return prefs.notifyPublicationLikes;
    case 'comment':
      return prefs.notifyPublicationComments;
    case 'reply':
      return prefs.notifyCommentReplies;
    case 'community_reaction':
      return prefs.notifyCommunityReactions;
    case 'community_comment':
    case 'community_reply':
      return prefs.notifyCommunityReplies;
    case 'chapter':
    case 'publication':
      return prefs.notifyFollowedPublications;
    case 'book_vault':
      return prefs.notifyBookVaultUpdates;
    case 'review':
      return prefs.notifyReviews;
    case 'review_helpful':
      return prefs.notifyReviewHelpful;
    case 'list_follow':
      return prefs.notifyListFollows;
    case 'genre_release':
      return prefs.notifyGenreReleases;
    case 'collection_update':
      return prefs.notifyCollectionUpdates;
    case 'recommendation':
      return prefs.notifyRecommendations;
    default:
      return true;
  }
}

export async function createNotificationIfAllowed(params: {
  recipientUid: string;
  actorUid: string;
  type: NotificationType;
  message: string;
  publicationId?: string | null;
  communityPostId?: string | null;
  vaultCampaignId?: string | null;
  readingListId?: string | null;
  collectionId?: string | null;
  reviewId?: string | null;
  commentId?: string | null;
  dedupeKey?: string;
  allowSelf?: boolean;
}): Promise<void> {
  if (!params.allowSelf && params.recipientUid === params.actorUid) return;

  const prefs = await getNotificationPreferencesRecord(params.recipientUid);
  if (!isNotificationAllowed(prefs, params.type)) return;

  // Deduplication: avoid noisy duplicate notifications for the same actor/action/target
  if (params.dedupeKey) {
    const existing = await db
      .select({ id: notifications.id })
      .from(notifications)
      .where(
        and(
          eq(notifications.recipientUid, params.recipientUid),
          eq(notifications.dedupeKey, params.dedupeKey),
        ),
      )
      .limit(1);
    if (existing.length > 0) {
      await db
        .update(notifications)
        .set({
          message: params.message,
          read: false,
          createdAt: new Date(),
        })
        .where(eq(notifications.id, existing[0].id));
      return;
    }
  }

  await db.insert(notifications).values({
    id: `not-${crypto.randomUUID()}`,
    recipientUid: params.recipientUid,
    actorUid: params.actorUid,
    type: params.type,
    publicationId: params.publicationId ?? null,
    communityPostId: params.communityPostId ?? null,
    vaultCampaignId: params.vaultCampaignId ?? null,
    readingListId: params.readingListId ?? null,
    collectionId: params.collectionId ?? null,
    reviewId: params.reviewId ?? null,
    commentId: params.commentId ?? null,
    dedupeKey: params.dedupeKey ?? null,
    message: params.message,
  });
}

// ============================================================================
// Followers & Following Lists
// ============================================================================

export async function getUserFollowList(
  handleOrUid: string,
  kind: 'followers' | 'following',
  viewerUid?: string,
): Promise<{ users: UserProfile[]; hiddenByPrivacy: boolean }> {
  try {
    const normalized = handleOrUid.trim().toLowerCase();
    const targetRows = await db
      .select()
      .from(users)
      .where(or(eq(users.handle, normalized), eq(users.uid, handleOrUid.trim())))
      .limit(1);
    if (targetRows.length === 0) throw new AppError(404, 'User not found.');

    const target = targetRows[0];
    const isOwner = viewerUid === target.uid;
    if (target.profileVisibility === 'members' && !viewerUid) {
      throw new AppError(403, 'Sign in to view this member-only profile.');
    }
    if (!target.showFollowersList && !isOwner) {
      return { users: [], hiddenByPrivacy: true };
    }

    const uids =
      kind === 'followers'
        ? (
            await db
              .select({ uid: follows.followerUid })
              .from(follows)
              .where(eq(follows.followingUid, target.uid))
              .orderBy(desc(follows.createdAt))
              .limit(100)
          ).map((r) => r.uid)
        : (
            await db
              .select({ uid: follows.followingUid })
              .from(follows)
              .where(eq(follows.followerUid, target.uid))
              .orderBy(desc(follows.createdAt))
              .limit(100)
          ).map((r) => r.uid);

    if (uids.length === 0) return { users: [], hiddenByPrivacy: false };

    const [userRows, counts] = await Promise.all([
      db.select().from(users).where(inArray(users.uid, uids)),
      getFollowCounts(uids),
    ]);
    const byUid = new Map(userRows.map((u) => [u.uid, u]));
    const mapped = uids
      .map((uid) => byUid.get(uid))
      .filter((u): u is typeof users.$inferSelect => Boolean(u))
      .map((u) =>
        mapUserRow(
          u,
          viewerUid,
          counts.followers.get(u.uid) ?? 0,
          counts.following.get(u.uid) ?? 0,
        ),
      );

    return { users: mapped, hiddenByPrivacy: false };
  } catch (error) {
    if (error instanceof AppError) throw error;
    console.error('Database error in getUserFollowList:', error);
    throw new Error('Could not load follow list.', { cause: error });
  }
}

// ============================================================================
// Threaded Publication Comments (Pagination, Replies, Edit, Delete, Moderation, Likes)
// ============================================================================

export async function listPublicationCommentsPaginated(params: {
  publicationId: string;
  viewerUid?: string;
  limit?: number;
  offset?: number;
}): Promise<{
  comments: PublicationComment[];
  totalTopLevel: number;
  totalCount: number;
  hasMore: boolean;
}> {
  try {
    const limit = Math.max(1, Math.min(50, Math.floor(params.limit ?? 12)));
    const offset = Math.max(0, Math.floor(params.offset ?? 0));

    const pubRows = await db
      .select({ id: publications.id, authorUid: publications.authorUid })
      .from(publications)
      .where(eq(publications.id, params.publicationId))
      .limit(1);
    if (pubRows.length === 0) throw new AppError(404, 'Publication not found.');
    const pubAuthorUid = pubRows[0].authorUid;

    const [totalTopRow, totalAllRow, topLevelRows] = await Promise.all([
      db
        .select({ count: sql<number>`count(*)::int` })
        .from(comments)
        .where(
          and(
            eq(comments.publicationId, params.publicationId),
            isNull(comments.parentCommentId),
          ),
        ),
      db
        .select({ count: sql<number>`count(*)::int` })
        .from(comments)
        .where(eq(comments.publicationId, params.publicationId)),
      db
        .select()
        .from(comments)
        .where(
          and(
            eq(comments.publicationId, params.publicationId),
            isNull(comments.parentCommentId),
          ),
        )
        .orderBy(desc(comments.createdAt))
        .limit(limit)
        .offset(offset),
    ]);

    const totalTopLevel = totalTopRow[0]?.count ?? 0;
    const totalCount = totalAllRow[0]?.count ?? 0;
    if (topLevelRows.length === 0) {
      return { comments: [], totalTopLevel, totalCount, hasMore: false };
    }

    const topIds = topLevelRows.map((c) => c.id);
    const level1Replies = await db
      .select()
      .from(comments)
      .where(inArray(comments.parentCommentId, topIds))
      .orderBy(asc(comments.createdAt));

    const level1Ids = level1Replies.map((r) => r.id);
    const level2Replies =
      level1Ids.length > 0
        ? await db
            .select()
            .from(comments)
            .where(inArray(comments.parentCommentId, level1Ids))
            .orderBy(asc(comments.createdAt))
        : [];

    const allRows = [...topLevelRows, ...level1Replies, ...level2Replies];
    const allIds = allRows.map((r) => r.id);
    const authorUids = Array.from(new Set(allRows.map((r) => r.authorUid)));

    const [authorRows, likeCounts, viewerLikes] = await Promise.all([
      db.select().from(users).where(inArray(users.uid, authorUids)),
      db
        .select({ commentId: commentLikes.commentId, count: sql<number>`count(*)::int` })
        .from(commentLikes)
        .where(inArray(commentLikes.commentId, allIds))
        .groupBy(commentLikes.commentId),
      params.viewerUid
        ? db
            .select({ commentId: commentLikes.commentId })
            .from(commentLikes)
            .where(
              and(
                eq(commentLikes.userUid, params.viewerUid),
                inArray(commentLikes.commentId, allIds),
              ),
            )
        : Promise.resolve([]),
    ]);

    const authorMap = new Map(
      authorRows.map((u) => [u.uid, mapUserRow(u, params.viewerUid, 0, 0)]),
    );
    const likeCountMap = new Map(likeCounts.map((r) => [r.commentId, r.count]));
    const viewerLikeSet = new Set(viewerLikes.map((r) => r.commentId));

    const toNode = (r: typeof comments.$inferSelect): PublicationComment => ({
      id: r.id,
      publicationId: r.publicationId,
      authorId: r.authorUid,
      author: authorMap.get(r.authorUid),
      parentCommentId: r.parentCommentId,
      body: r.body,
      createdAt: formatRelativeTime(r.createdAt),
      isEdited: Boolean(r.updatedAt),
      likesCount: likeCountMap.get(r.id) ?? 0,
      isLiked: viewerLikeSet.has(r.id),
      canEdit: Boolean(params.viewerUid && params.viewerUid === r.authorUid),
      canDelete: Boolean(
        params.viewerUid &&
          (params.viewerUid === r.authorUid || params.viewerUid === pubAuthorUid),
      ),
      replies: [],
    });

    const nodeMap = new Map<string, PublicationComment>();
    for (const r of allRows) nodeMap.set(r.id, toNode(r));

    for (const r of level2Replies) {
      if (r.parentCommentId && nodeMap.has(r.parentCommentId)) {
        nodeMap.get(r.parentCommentId)!.replies!.push(nodeMap.get(r.id)!);
      }
    }
    for (const r of level1Replies) {
      if (r.parentCommentId && nodeMap.has(r.parentCommentId)) {
        nodeMap.get(r.parentCommentId)!.replies!.push(nodeMap.get(r.id)!);
      }
    }

    const threaded = topLevelRows.map((r) => nodeMap.get(r.id)!);
    return {
      comments: threaded,
      totalTopLevel,
      totalCount,
      hasMore: offset + topLevelRows.length < totalTopLevel,
    };
  } catch (error) {
    if (error instanceof AppError) throw error;
    console.error('Database error in listPublicationCommentsPaginated:', error);
    throw new Error('Could not load comments.', { cause: error });
  }
}

export async function addPublicationCommentThreaded(
  userUid: string,
  publicationId: string,
  body: string,
  parentCommentId?: string | null,
): Promise<PublicationComment> {
  try {
    const trimmed = body.trim();
    if (!trimmed || trimmed.length > 2000) {
      throw new AppError(400, 'Comment must be between 1 and 2000 characters.');
    }

    const pubRows = await db
      .select({
        id: publications.id,
        authorUid: publications.authorUid,
        title: publications.title,
      })
      .from(publications)
      .where(eq(publications.id, publicationId))
      .limit(1);
    if (pubRows.length === 0) throw new AppError(404, 'Publication not found.');

    const pubAuthorRows = await db
      .select({ allowComments: users.allowComments })
      .from(users)
      .where(eq(users.uid, pubRows[0].authorUid))
      .limit(1);
    if (pubAuthorRows[0] && !pubAuthorRows[0].allowComments && pubRows[0].authorUid !== userUid) {
      throw new AppError(403, 'The author has turned off comments for their publications.');
    }

    // Enforce max nesting depth of 2 replies (root -> reply -> sub-reply)
    let resolvedParentId: string | null = null;
    let parentAuthorUid: string | null = null;
    if (parentCommentId) {
      const parentRows = await db
        .select()
        .from(comments)
        .where(and(eq(comments.id, parentCommentId), eq(comments.publicationId, publicationId)))
        .limit(1);
      if (parentRows.length === 0) {
        throw new AppError(404, 'Parent comment not found.');
      }
      parentAuthorUid = parentRows[0].authorUid;
      if (parentRows[0].parentCommentId) {
        const grandParentRows = await db
          .select({ id: comments.id, parentCommentId: comments.parentCommentId })
          .from(comments)
          .where(eq(comments.id, parentRows[0].parentCommentId))
          .limit(1);
        // If parent is already depth 2, attach to parent's parent so depth stays <= 2
        resolvedParentId = grandParentRows[0]?.parentCommentId
          ? grandParentRows[0].id
          : parentRows[0].id;
      } else {
        resolvedParentId = parentRows[0].id;
      }
    }

    const commentId = `com-${crypto.randomUUID()}`;
    const inserted = await db
      .insert(comments)
      .values({
        id: commentId,
        publicationId,
        authorUid: userUid,
        parentCommentId: resolvedParentId,
        body: trimmed,
      })
      .returning();

    // Notify parent comment author if this is a reply
    if (parentAuthorUid && parentAuthorUid !== userUid) {
      await createNotificationIfAllowed({
        recipientUid: parentAuthorUid,
        actorUid: userUid,
        type: 'reply',
        publicationId,
        commentId,
        message: `replied to your comment on "${pubRows[0].title}"`,
      });
    }

    // Notify publication author if different from actor and parent author
    if (pubRows[0].authorUid !== userUid && pubRows[0].authorUid !== parentAuthorUid) {
      await createNotificationIfAllowed({
        recipientUid: pubRows[0].authorUid,
        actorUid: userUid,
        type: 'comment',
        publicationId,
        commentId,
        message: `commented on "${pubRows[0].title}"`,
      });
    }

    const authorRows = await db.select().from(users).where(eq(users.uid, userUid)).limit(1);
    return {
      id: inserted[0].id,
      publicationId,
      authorId: userUid,
      author: authorRows[0] ? mapUserRow(authorRows[0], userUid, 0, 0) : undefined,
      parentCommentId: resolvedParentId,
      body: inserted[0].body,
      createdAt: 'Just now',
      isEdited: false,
      likesCount: 0,
      isLiked: false,
      canEdit: true,
      canDelete: true,
      replies: [],
    };
  } catch (error) {
    if (error instanceof AppError) throw error;
    console.error('Database error in addPublicationCommentThreaded:', error);
    throw new Error('Could not post comment.', { cause: error });
  }
}

export async function editPublicationCommentRecord(
  userUid: string,
  commentId: string,
  body: string,
): Promise<{ id: string; body: string; isEdited: boolean }> {
  try {
    const trimmed = body.trim();
    if (!trimmed || trimmed.length > 2000) {
      throw new AppError(400, 'Comment must be between 1 and 2000 characters.');
    }

    const existing = await db
      .select()
      .from(comments)
      .where(eq(comments.id, commentId))
      .limit(1);
    if (existing.length === 0) throw new AppError(404, 'Comment not found.');
    if (existing[0].authorUid !== userUid) {
      throw new AppError(403, 'You can only edit your own comments.');
    }

    await db
      .update(comments)
      .set({ body: trimmed, updatedAt: new Date() })
      .where(and(eq(comments.id, commentId), eq(comments.authorUid, userUid)));

    return { id: commentId, body: trimmed, isEdited: true };
  } catch (error) {
    if (error instanceof AppError) throw error;
    console.error('Database error in editPublicationCommentRecord:', error);
    throw new Error('Could not update comment.', { cause: error });
  }
}

export async function deletePublicationCommentRecord(
  userUid: string,
  commentId: string,
): Promise<{ deletedCount: number }> {
  try {
    const existing = await db
      .select()
      .from(comments)
      .where(eq(comments.id, commentId))
      .limit(1);
    if (existing.length === 0) throw new AppError(404, 'Comment not found.');

    const pubRows = await db
      .select({ authorUid: publications.authorUid })
      .from(publications)
      .where(eq(publications.id, existing[0].publicationId))
      .limit(1);
    const isPubAuthor = pubRows[0]?.authorUid === userUid;
    const isCommentAuthor = existing[0].authorUid === userUid;

    if (!isCommentAuthor && !isPubAuthor) {
      throw new AppError(403, 'You do not have permission to delete this comment.');
    }

    // Delete target comment and any nested replies cleanly
    const directChildren = await db
      .select({ id: comments.id })
      .from(comments)
      .where(eq(comments.parentCommentId, commentId));
    const childIds = directChildren.map((c) => c.id);
    const grandChildren =
      childIds.length > 0
        ? await db
            .select({ id: comments.id })
            .from(comments)
            .where(inArray(comments.parentCommentId, childIds))
        : [];
    const allIdsToDelete = [commentId, ...childIds, ...grandChildren.map((c) => c.id)];

    await db.delete(comments).where(inArray(comments.id, allIdsToDelete));
    return { deletedCount: allIdsToDelete.length };
  } catch (error) {
    if (error instanceof AppError) throw error;
    console.error('Database error in deletePublicationCommentRecord:', error);
    throw new Error('Could not delete comment.', { cause: error });
  }
}

export async function togglePublicationCommentLikeRecord(
  userUid: string,
  commentId: string,
): Promise<{ liked: boolean; likesCount: number }> {
  try {
    const existingComment = await db
      .select({ id: comments.id })
      .from(comments)
      .where(eq(comments.id, commentId))
      .limit(1);
    if (existingComment.length === 0) throw new AppError(404, 'Comment not found.');

    const existing = await db
      .select()
      .from(commentLikes)
      .where(and(eq(commentLikes.userUid, userUid), eq(commentLikes.commentId, commentId)))
      .limit(1);

    let liked = false;
    if (existing.length > 0) {
      await db
        .delete(commentLikes)
        .where(and(eq(commentLikes.userUid, userUid), eq(commentLikes.commentId, commentId)));
    } else {
      await db.insert(commentLikes).values({ userUid, commentId });
      liked = true;
    }

    const countRow = await db
      .select({ count: sql<number>`count(*)::int` })
      .from(commentLikes)
      .where(eq(commentLikes.commentId, commentId));

    return { liked, likesCount: countRow[0]?.count ?? 0 };
  } catch (error) {
    if (error instanceof AppError) throw error;
    console.error('Database error in togglePublicationCommentLikeRecord:', error);
    throw new Error('Could not update comment like.', { cause: error });
  }
}

// ============================================================================
// Community Feed Posts, Reactions & Threaded Discussions
// ============================================================================

async function hydrateCommunityPosts(
  rows: (typeof communityPosts.$inferSelect)[],
  viewerUid?: string,
): Promise<CommunityPost[]> {
  if (rows.length === 0) return [];
  const postIds = rows.map((r) => r.id);
  const authorUids = Array.from(new Set(rows.map((r) => r.authorUid)));
  const linkedPubIds = Array.from(
    new Set(rows.map((r) => r.linkedPublicationId).filter((id): id is string => Boolean(id))),
  );

  const [authorRows, reactionRows, commentCountRows, linkedPubRows, counts] = await Promise.all([
    db.select().from(users).where(inArray(users.uid, authorUids)),
    db
      .select()
      .from(communityPostReactions)
      .where(inArray(communityPostReactions.postId, postIds)),
    db
      .select({
        postId: communityPostComments.postId,
        count: sql<number>`count(*)::int`,
      })
      .from(communityPostComments)
      .where(inArray(communityPostComments.postId, postIds))
      .groupBy(communityPostComments.postId),
    linkedPubIds.length > 0
      ? db.select().from(publications).where(inArray(publications.id, linkedPubIds))
      : Promise.resolve([]),
    getFollowCounts(authorUids),
  ]);

  const linkedAuthorUids = Array.from(new Set(linkedPubRows.map((p) => p.authorUid)));
  const missingLinkedAuthorUids = linkedAuthorUids.filter(
    (uid) => !authorUids.includes(uid),
  );
  const extraAuthorRows =
    missingLinkedAuthorUids.length > 0
      ? await db.select().from(users).where(inArray(users.uid, missingLinkedAuthorUids))
      : [];

  const authorMap = new Map<string, UserProfile>();
  for (const u of [...authorRows, ...extraAuthorRows]) {
    authorMap.set(
      u.uid,
      mapUserRow(
        u,
        viewerUid,
        counts.followers.get(u.uid) ?? 0,
        counts.following.get(u.uid) ?? 0,
      ),
    );
  }

  const linkedPubMap = new Map<string, CommunityPost['linkedPublication']>();
  for (const p of linkedPubRows) {
    if (p.status === 'published' || p.authorUid === viewerUid) {
      linkedPubMap.set(p.id, {
        id: p.id,
        slug: p.slug,
        title: p.title,
        format: p.format as PublicationFormat,
        excerpt: p.excerpt,
        readTimeMinutes: p.readTimeMinutes,
        coverImage: p.coverImage,
        coverTheme: (VALID_THEMES.has(p.coverTheme as CoverTheme)
          ? p.coverTheme
          : 'teal') as CoverTheme,
        author: authorMap.get(p.authorUid),
      });
    }
  }

  const breakdownByPost = new Map<string, Record<CommunityReactionType, number>>();
  const viewerReactionByPost = new Map<string, CommunityReactionType>();
  for (const r of reactionRows) {
    const b = breakdownByPost.get(r.postId) ?? { like: 0, insightful: 0, celebrate: 0 };
    const rType: CommunityReactionType = VALID_REACTIONS.has(
      r.reactionType as CommunityReactionType,
    )
      ? (r.reactionType as CommunityReactionType)
      : 'like';
    b[rType] += 1;
    breakdownByPost.set(r.postId, b);
    if (viewerUid && r.userUid === viewerUid) {
      viewerReactionByPost.set(r.postId, rType);
    }
  }

  const commentsCountMap = new Map(commentCountRows.map((c) => [c.postId, c.count]));

  return rows.map((r) => {
    const breakdown = breakdownByPost.get(r.id) ?? { like: 0, insightful: 0, celebrate: 0 };
    const totalReactions = breakdown.like + breakdown.insightful + breakdown.celebrate;
    const isOwner = Boolean(viewerUid && viewerUid === r.authorUid);
    const isEdited = r.updatedAt.getTime() > r.createdAt.getTime();
    return {
      id: r.id,
      authorId: r.authorUid,
      author: authorMap.get(r.authorUid),
      category: VALID_POST_CATEGORIES.has(r.category as CommunityPostCategory)
        ? (r.category as CommunityPostCategory)
        : 'reading_update',
      body: r.body,
      imageUrl: r.imageUrl,
      linkedPublicationId: r.linkedPublicationId,
      linkedPublication: r.linkedPublicationId
        ? linkedPubMap.get(r.linkedPublicationId) ?? null
        : null,
      createdAt: formatRelativeTime(r.createdAt),
      isEdited,
      reactionsCount: totalReactions,
      reactionBreakdown: breakdown,
      viewerReaction: viewerReactionByPost.get(r.id) ?? null,
      commentsCount: commentsCountMap.get(r.id) ?? 0,
      canEdit: isOwner,
      canDelete: isOwner,
    };
  });
}

export async function listCommunityPostsRecord(params: {
  category?: string;
  authorUid?: string;
  followingOnly?: boolean;
  viewerUid?: string;
  limit?: number;
  offset?: number;
}): Promise<{ posts: CommunityPost[]; hasMore: boolean }> {
  try {
    const limit = Math.max(1, Math.min(40, Math.floor(params.limit ?? 20)));
    const offset = Math.max(0, Math.floor(params.offset ?? 0));

    const conditions = [];
    if (params.category && VALID_POST_CATEGORIES.has(params.category as CommunityPostCategory)) {
      conditions.push(eq(communityPosts.category, params.category));
    }
    if (params.authorUid) {
      conditions.push(eq(communityPosts.authorUid, params.authorUid));
    }
    if (params.followingOnly) {
      if (!params.viewerUid) return { posts: [], hasMore: false };
      const followRows = await db
        .select({ followingUid: follows.followingUid })
        .from(follows)
        .where(eq(follows.followerUid, params.viewerUid));
      const allowedUids = [params.viewerUid, ...followRows.map((f) => f.followingUid)];
      conditions.push(inArray(communityPosts.authorUid, allowedUids));
    }

    const rows = await db
      .select()
      .from(communityPosts)
      .where(conditions.length > 0 ? and(...conditions) : undefined)
      .orderBy(desc(communityPosts.createdAt))
      .limit(limit + 1)
      .offset(offset);

    const hasMore = rows.length > limit;
    const sliced = hasMore ? rows.slice(0, limit) : rows;
    const hydrated = await hydrateCommunityPosts(sliced, params.viewerUid);
    return { posts: hydrated, hasMore };
  } catch (error) {
    console.error('Database error in listCommunityPostsRecord:', error);
    throw new Error('Could not load community feed.', { cause: error });
  }
}

export async function getCommunityPostDetailRecord(
  postId: string,
  viewerUid?: string,
): Promise<{ post: CommunityPost; comments: CommunityPostComment[] } | null> {
  try {
    const rows = await db
      .select()
      .from(communityPosts)
      .where(eq(communityPosts.id, postId))
      .limit(1);
    if (rows.length === 0) return null;

    const [post] = await hydrateCommunityPosts(rows, viewerUid);
    const postComments = await listCommunityPostCommentsRecord(postId, viewerUid);
    return { post, comments: postComments };
  } catch (error) {
    console.error('Database error in getCommunityPostDetailRecord:', error);
    throw new Error('Could not load community post.', { cause: error });
  }
}

export async function createCommunityPostRecord(
  authorUid: string,
  input: {
    category?: string;
    body: string;
    imageUrl?: string | null;
    linkedPublicationId?: string | null;
  },
): Promise<CommunityPost> {
  try {
    const trimmed = String(input.body ?? '').trim();
    if (!trimmed || trimmed.length > 2500) {
      throw new AppError(400, 'Post text must be between 1 and 2,500 characters.');
    }

    const category: CommunityPostCategory = VALID_POST_CATEGORIES.has(
      input.category as CommunityPostCategory,
    )
      ? (input.category as CommunityPostCategory)
      : 'reading_update';

    const imageUrl = input.imageUrl ? sanitizeSafeUrl(input.imageUrl) : null;

    let linkedPublicationId: string | null = null;
    if (input.linkedPublicationId) {
      const pub = await db
        .select({ id: publications.id, status: publications.status, authorUid: publications.authorUid })
        .from(publications)
        .where(eq(publications.id, input.linkedPublicationId))
        .limit(1);
      if (pub.length > 0 && (pub[0].status === 'published' || pub[0].authorUid === authorUid)) {
        linkedPublicationId = pub[0].id;
      }
    }

    const id = `cpost-${crypto.randomUUID()}`;
    const now = new Date();
    const inserted = await db
      .insert(communityPosts)
      .values({
        id,
        authorUid,
        category,
        body: trimmed,
        imageUrl,
        linkedPublicationId,
        createdAt: now,
        updatedAt: now,
      })
      .returning();

    const [hydrated] = await hydrateCommunityPosts(inserted, authorUid);
    return hydrated;
  } catch (error) {
    if (error instanceof AppError) throw error;
    console.error('Database error in createCommunityPostRecord:', error);
    throw new Error('Could not publish community post.', { cause: error });
  }
}

export async function updateCommunityPostRecord(
  authorUid: string,
  postId: string,
  input: {
    category?: string;
    body?: string;
    imageUrl?: string | null;
  },
): Promise<CommunityPost> {
  try {
    const existing = await db
      .select()
      .from(communityPosts)
      .where(eq(communityPosts.id, postId))
      .limit(1);
    if (existing.length === 0) throw new AppError(404, 'Community post not found.');
    if (existing[0].authorUid !== authorUid) {
      throw new AppError(403, 'You can only edit your own community posts.');
    }

    const trimmed =
      typeof input.body === 'string' ? input.body.trim() : existing[0].body;
    if (!trimmed || trimmed.length > 2500) {
      throw new AppError(400, 'Post text must be between 1 and 2,500 characters.');
    }

    const category: CommunityPostCategory =
      input.category && VALID_POST_CATEGORIES.has(input.category as CommunityPostCategory)
        ? (input.category as CommunityPostCategory)
        : (existing[0].category as CommunityPostCategory);

    const imageUrl =
      input.imageUrl !== undefined
        ? input.imageUrl
          ? sanitizeSafeUrl(input.imageUrl)
          : null
        : existing[0].imageUrl;

    const updated = await db
      .update(communityPosts)
      .set({
        category,
        body: trimmed,
        imageUrl,
        updatedAt: new Date(Math.max(Date.now(), existing[0].createdAt.getTime() + 1)),
      })
      .where(and(eq(communityPosts.id, postId), eq(communityPosts.authorUid, authorUid)))
      .returning();

    const [hydrated] = await hydrateCommunityPosts(updated, authorUid);
    return hydrated;
  } catch (error) {
    if (error instanceof AppError) throw error;
    console.error('Database error in updateCommunityPostRecord:', error);
    throw new Error('Could not update community post.', { cause: error });
  }
}

export async function deleteCommunityPostRecord(
  authorUid: string,
  postId: string,
): Promise<void> {
  try {
    const deleted = await db
      .delete(communityPosts)
      .where(and(eq(communityPosts.id, postId), eq(communityPosts.authorUid, authorUid)))
      .returning({ id: communityPosts.id });
    if (deleted.length === 0) {
      throw new AppError(403, 'Community post not found or not owned by your account.');
    }
  } catch (error) {
    if (error instanceof AppError) throw error;
    console.error('Database error in deleteCommunityPostRecord:', error);
    throw new Error('Could not delete community post.', { cause: error });
  }
}

export async function toggleCommunityPostReactionRecord(
  userUid: string,
  postId: string,
  reactionTypeRaw?: string,
): Promise<{
  viewerReaction: CommunityReactionType | null;
  reactionsCount: number;
  reactionBreakdown: Record<CommunityReactionType, number>;
}> {
  try {
    const reactionType: CommunityReactionType = VALID_REACTIONS.has(
      reactionTypeRaw as CommunityReactionType,
    )
      ? (reactionTypeRaw as CommunityReactionType)
      : 'like';

    const postRows = await db
      .select({ id: communityPosts.id, authorUid: communityPosts.authorUid, body: communityPosts.body })
      .from(communityPosts)
      .where(eq(communityPosts.id, postId))
      .limit(1);
    if (postRows.length === 0) throw new AppError(404, 'Community post not found.');

    const existing = await db
      .select()
      .from(communityPostReactions)
      .where(
        and(
          eq(communityPostReactions.userUid, userUid),
          eq(communityPostReactions.postId, postId),
        ),
      )
      .limit(1);

    let viewerReaction: CommunityReactionType | null = null;
    if (existing.length > 0 && existing[0].reactionType === reactionType) {
      await db
        .delete(communityPostReactions)
        .where(
          and(
            eq(communityPostReactions.userUid, userUid),
            eq(communityPostReactions.postId, postId),
          ),
        );
      viewerReaction = null;
    } else if (existing.length > 0) {
      await db
        .update(communityPostReactions)
        .set({ reactionType, createdAt: new Date() })
        .where(
          and(
            eq(communityPostReactions.userUid, userUid),
            eq(communityPostReactions.postId, postId),
          ),
        );
      viewerReaction = reactionType;
    } else {
      await db.insert(communityPostReactions).values({ userUid, postId, reactionType });
      viewerReaction = reactionType;
      const snippet = postRows[0].body.slice(0, 64);
      const verb =
        reactionType === 'insightful'
          ? 'found your post insightful'
          : reactionType === 'celebrate'
            ? 'celebrated your post'
            : 'liked your community post';
      await createNotificationIfAllowed({
        recipientUid: postRows[0].authorUid,
        actorUid: userUid,
        type: 'community_reaction',
        communityPostId: postId,
        dedupeKey: `creact:${postId}:${userUid}`,
        message: `${verb}: "${snippet}${postRows[0].body.length > 64 ? '…' : ''}"`,
      });
    }

    const allReactions = await db
      .select({ reactionType: communityPostReactions.reactionType })
      .from(communityPostReactions)
      .where(eq(communityPostReactions.postId, postId));

    const breakdown: Record<CommunityReactionType, number> = {
      like: 0,
      insightful: 0,
      celebrate: 0,
    };
    for (const r of allReactions) {
      const k = VALID_REACTIONS.has(r.reactionType as CommunityReactionType)
        ? (r.reactionType as CommunityReactionType)
        : 'like';
      breakdown[k] += 1;
    }
    const reactionsCount = breakdown.like + breakdown.insightful + breakdown.celebrate;

    return { viewerReaction, reactionsCount, reactionBreakdown: breakdown };
  } catch (error) {
    if (error instanceof AppError) throw error;
    console.error('Database error in toggleCommunityPostReactionRecord:', error);
    throw new Error('Could not update post reaction.', { cause: error });
  }
}

export async function listCommunityPostCommentsRecord(
  postId: string,
  viewerUid?: string,
): Promise<CommunityPostComment[]> {
  try {
    const postRows = await db
      .select({ id: communityPosts.id, authorUid: communityPosts.authorUid })
      .from(communityPosts)
      .where(eq(communityPosts.id, postId))
      .limit(1);
    if (postRows.length === 0) throw new AppError(404, 'Community post not found.');
    const postAuthorUid = postRows[0].authorUid;

    const allRows = await db
      .select()
      .from(communityPostComments)
      .where(eq(communityPostComments.postId, postId))
      .orderBy(asc(communityPostComments.createdAt));

    if (allRows.length === 0) return [];
    const ids = allRows.map((r) => r.id);
    const authorUids = Array.from(new Set(allRows.map((r) => r.authorUid)));

    const [authorRows, likeCounts, viewerLikes] = await Promise.all([
      db.select().from(users).where(inArray(users.uid, authorUids)),
      db
        .select({
          commentId: communityCommentLikes.commentId,
          count: sql<number>`count(*)::int`,
        })
        .from(communityCommentLikes)
        .where(inArray(communityCommentLikes.commentId, ids))
        .groupBy(communityCommentLikes.commentId),
      viewerUid
        ? db
            .select({ commentId: communityCommentLikes.commentId })
            .from(communityCommentLikes)
            .where(
              and(
                eq(communityCommentLikes.userUid, viewerUid),
                inArray(communityCommentLikes.commentId, ids),
              ),
            )
        : Promise.resolve([]),
    ]);

    const authorMap = new Map(authorRows.map((u) => [u.uid, mapUserRow(u, viewerUid, 0, 0)]));
    const likeMap = new Map(likeCounts.map((r) => [r.commentId, r.count]));
    const viewerLikeSet = new Set(viewerLikes.map((r) => r.commentId));

    const nodeMap = new Map<string, CommunityPostComment>();
    for (const r of allRows) {
      nodeMap.set(r.id, {
        id: r.id,
        postId: r.postId,
        authorId: r.authorUid,
        author: authorMap.get(r.authorUid),
        parentCommentId: r.parentCommentId,
        body: r.body,
        createdAt: formatRelativeTime(r.createdAt),
        isEdited: Boolean(r.updatedAt),
        likesCount: likeMap.get(r.id) ?? 0,
        isLiked: viewerLikeSet.has(r.id),
        canEdit: Boolean(viewerUid && viewerUid === r.authorUid),
        canDelete: Boolean(
          viewerUid && (viewerUid === r.authorUid || viewerUid === postAuthorUid),
        ),
        replies: [],
      });
    }

    const roots: CommunityPostComment[] = [];
    for (const r of allRows) {
      const node = nodeMap.get(r.id)!;
      if (r.parentCommentId && nodeMap.has(r.parentCommentId)) {
        nodeMap.get(r.parentCommentId)!.replies!.push(node);
      } else {
        roots.push(node);
      }
    }
    return roots;
  } catch (error) {
    if (error instanceof AppError) throw error;
    console.error('Database error in listCommunityPostCommentsRecord:', error);
    throw new Error('Could not load discussion.', { cause: error });
  }
}

export async function addCommunityPostCommentRecord(
  userUid: string,
  postId: string,
  body: string,
  parentCommentId?: string | null,
): Promise<CommunityPostComment> {
  try {
    const trimmed = body.trim();
    if (!trimmed || trimmed.length > 1500) {
      throw new AppError(400, 'Reply must be between 1 and 1,500 characters.');
    }

    const postRows = await db
      .select({ id: communityPosts.id, authorUid: communityPosts.authorUid, body: communityPosts.body })
      .from(communityPosts)
      .where(eq(communityPosts.id, postId))
      .limit(1);
    if (postRows.length === 0) throw new AppError(404, 'Community post not found.');

    let resolvedParentId: string | null = null;
    let parentAuthorUid: string | null = null;
    if (parentCommentId) {
      const parentRows = await db
        .select()
        .from(communityPostComments)
        .where(
          and(
            eq(communityPostComments.id, parentCommentId),
            eq(communityPostComments.postId, postId),
          ),
        )
        .limit(1);
      if (parentRows.length === 0) throw new AppError(404, 'Parent reply not found.');
      parentAuthorUid = parentRows[0].authorUid;
      // Keep community comment threads cleanly max 2 levels deep
      resolvedParentId = parentRows[0].parentCommentId ?? parentRows[0].id;
    }

    const id = `cpcom-${crypto.randomUUID()}`;
    const inserted = await db
      .insert(communityPostComments)
      .values({
        id,
        postId,
        authorUid: userUid,
        parentCommentId: resolvedParentId,
        body: trimmed,
      })
      .returning();

    const snippet = postRows[0].body.slice(0, 56);
    if (parentAuthorUid && parentAuthorUid !== userUid) {
      await createNotificationIfAllowed({
        recipientUid: parentAuthorUid,
        actorUid: userUid,
        type: 'community_reply',
        communityPostId: postId,
        commentId: id,
        message: `replied to your comment in "${snippet}${postRows[0].body.length > 56 ? '…' : ''}"`,
      });
    }
    if (postRows[0].authorUid !== userUid && postRows[0].authorUid !== parentAuthorUid) {
      await createNotificationIfAllowed({
        recipientUid: postRows[0].authorUid,
        actorUid: userUid,
        type: 'community_comment',
        communityPostId: postId,
        commentId: id,
        message: `replied to your post: "${snippet}${postRows[0].body.length > 56 ? '…' : ''}"`,
      });
    }

    const authorRows = await db.select().from(users).where(eq(users.uid, userUid)).limit(1);
    return {
      id: inserted[0].id,
      postId,
      authorId: userUid,
      author: authorRows[0] ? mapUserRow(authorRows[0], userUid, 0, 0) : undefined,
      parentCommentId: resolvedParentId,
      body: inserted[0].body,
      createdAt: 'Just now',
      isEdited: false,
      likesCount: 0,
      isLiked: false,
      canEdit: true,
      canDelete: true,
      replies: [],
    };
  } catch (error) {
    if (error instanceof AppError) throw error;
    console.error('Database error in addCommunityPostCommentRecord:', error);
    throw new Error('Could not post reply.', { cause: error });
  }
}

export async function editCommunityPostCommentRecord(
  userUid: string,
  commentId: string,
  body: string,
): Promise<{ id: string; body: string; isEdited: boolean }> {
  try {
    const trimmed = body.trim();
    if (!trimmed || trimmed.length > 1500) {
      throw new AppError(400, 'Reply must be between 1 and 1,500 characters.');
    }
    const existing = await db
      .select()
      .from(communityPostComments)
      .where(eq(communityPostComments.id, commentId))
      .limit(1);
    if (existing.length === 0) throw new AppError(404, 'Reply not found.');
    if (existing[0].authorUid !== userUid) {
      throw new AppError(403, 'You can only edit your own replies.');
    }
    await db
      .update(communityPostComments)
      .set({ body: trimmed, updatedAt: new Date() })
      .where(
        and(eq(communityPostComments.id, commentId), eq(communityPostComments.authorUid, userUid)),
      );
    return { id: commentId, body: trimmed, isEdited: true };
  } catch (error) {
    if (error instanceof AppError) throw error;
    console.error('Database error in editCommunityPostCommentRecord:', error);
    throw new Error('Could not update reply.', { cause: error });
  }
}

export async function deleteCommunityPostCommentRecord(
  userUid: string,
  commentId: string,
): Promise<void> {
  try {
    const existing = await db
      .select()
      .from(communityPostComments)
      .where(eq(communityPostComments.id, commentId))
      .limit(1);
    if (existing.length === 0) throw new AppError(404, 'Reply not found.');

    const postRows = await db
      .select({ authorUid: communityPosts.authorUid })
      .from(communityPosts)
      .where(eq(communityPosts.id, existing[0].postId))
      .limit(1);

    const isOwner = existing[0].authorUid === userUid;
    const isPostAuthor = postRows[0]?.authorUid === userUid;
    if (!isOwner && !isPostAuthor) {
      throw new AppError(403, 'You do not have permission to delete this reply.');
    }

    await db
      .delete(communityPostComments)
      .where(
        or(
          eq(communityPostComments.id, commentId),
          eq(communityPostComments.parentCommentId, commentId),
        ),
      );
  } catch (error) {
    if (error instanceof AppError) throw error;
    console.error('Database error in deleteCommunityPostCommentRecord:', error);
    throw new Error('Could not delete reply.', { cause: error });
  }
}

export async function toggleCommunityCommentLikeRecord(
  userUid: string,
  commentId: string,
): Promise<{ liked: boolean; likesCount: number }> {
  try {
    const existingComment = await db
      .select({ id: communityPostComments.id })
      .from(communityPostComments)
      .where(eq(communityPostComments.id, commentId))
      .limit(1);
    if (existingComment.length === 0) throw new AppError(404, 'Reply not found.');

    const existing = await db
      .select()
      .from(communityCommentLikes)
      .where(
        and(
          eq(communityCommentLikes.userUid, userUid),
          eq(communityCommentLikes.commentId, commentId),
        ),
      )
      .limit(1);

    let liked = false;
    if (existing.length > 0) {
      await db
        .delete(communityCommentLikes)
        .where(
          and(
            eq(communityCommentLikes.userUid, userUid),
            eq(communityCommentLikes.commentId, commentId),
          ),
        );
    } else {
      await db.insert(communityCommentLikes).values({ userUid, commentId });
      liked = true;
    }

    const countRow = await db
      .select({ count: sql<number>`count(*)::int` })
      .from(communityCommentLikes)
      .where(eq(communityCommentLikes.commentId, commentId));
    return { liked, likesCount: countRow[0]?.count ?? 0 };
  } catch (error) {
    if (error instanceof AppError) throw error;
    console.error('Database error in toggleCommunityCommentLikeRecord:', error);
    throw new Error('Could not update reply like.', { cause: error });
  }
}

// ============================================================================
// Shareable Public Reading List Detail & Share Event Recording
// ============================================================================

export async function getReadingListDetailRecord(
  listId: string,
  viewerUid?: string,
): Promise<ReadingList | null> {
  try {
    const rows = await db
      .select()
      .from(readingLists)
      .where(eq(readingLists.id, listId))
      .limit(1);
    if (rows.length === 0) return null;
    const list = rows[0];
    if ((!list.isPublic || list.isHiddenByAdmin) && list.ownerUid !== viewerUid) {
      throw new AppError(403, 'This reading list is private.');
    }

    const [ownerRows, itemRows, counts, followCountRow, viewerFollowRow] = await Promise.all([
      db.select().from(users).where(eq(users.uid, list.ownerUid)).limit(1),
      db
        .select()
        .from(readingListItems)
        .where(eq(readingListItems.listId, listId))
        .orderBy(asc(readingListItems.position), desc(readingListItems.addedAt)),
      getFollowCounts([list.ownerUid]),
      db
        .select({ count: sql<number>`count(*)::int` })
        .from(readingListFollows)
        .where(eq(readingListFollows.listId, listId)),
      viewerUid
        ? db
            .select({ listId: readingListFollows.listId })
            .from(readingListFollows)
            .where(
              and(
                eq(readingListFollows.listId, listId),
                eq(readingListFollows.userUid, viewerUid),
              ),
            )
            .limit(1)
        : Promise.resolve([]),
    ]);

    const pubIds = itemRows.map((i) => i.publicationId);
    const pubRows =
      pubIds.length > 0
        ? await db
            .select()
            .from(publications)
            .where(and(inArray(publications.id, pubIds), eq(publications.status, 'published')))
        : [];
    const pubAuthorUids = Array.from(new Set(pubRows.map((p) => p.authorUid)));
    const pubAuthorRows =
      pubAuthorUids.length > 0
        ? await db.select().from(users).where(inArray(users.uid, pubAuthorUids))
        : [];
    const pubAuthorMap = new Map(
      pubAuthorRows.map((u) => [u.uid, mapUserRow(u, viewerUid, 0, 0)]),
    );

    const pubMap = new Map<string, Publication>();
    for (const r of pubRows) {
      pubMap.set(r.id, {
        id: r.id,
        slug: r.slug,
        format: r.format as PublicationFormat,
        status: 'published',
        bookState: r.bookState === 'ongoing' || r.bookState === 'completed' ? r.bookState : null,
        accessTier: r.accessTier === 'paid' ? 'paid' : 'free',
        priceLabel: r.priceLabel,
        title: r.title,
        subtitle: r.subtitle,
        excerpt: r.excerpt,
        content: r.content,
        coverImage: r.coverImage,
        coverTheme: (VALID_THEMES.has(r.coverTheme as CoverTheme)
          ? r.coverTheme
          : 'teal') as CoverTheme,
        authorId: r.authorUid,
        author: pubAuthorMap.get(r.authorUid),
        genres: r.genres ?? [],
        tags: r.tags ?? [],
        readTimeMinutes: r.readTimeMinutes,
        wordCount: r.wordCount,
        publishedAt: formatDateLabel(r.publishedAt ?? r.createdAt),
        updatedAt: formatDateLabel(r.updatedAt),
        likesCount: 0,
        commentsCount: 0,
        bookmarksCount: 0,
        viewsCount: r.viewsCount,
        language: r.language,
        isEditorPick: r.isEditorPick,
      });
    }

    const owner = ownerRows[0]
      ? mapUserRow(
          ownerRows[0],
          viewerUid,
          counts.followers.get(list.ownerUid) ?? 0,
          counts.following.get(list.ownerUid) ?? 0,
        )
      : undefined;

    return {
      id: list.id,
      title: list.title,
      description: list.description,
      coverImage: list.coverImage,
      ownerId: list.ownerUid,
      owner,
      isPublic: list.isPublic,
      isHiddenByAdmin: list.isHiddenByAdmin,
      followersCount: followCountRow[0]?.count ?? 0,
      isFollowing: viewerFollowRow.length > 0,
      publicationIds: pubIds,
      publications: pubIds.map((id) => pubMap.get(id)).filter((p): p is Publication => Boolean(p)),
      updatedAt: formatDateLabel(list.updatedAt),
    };
  } catch (error) {
    if (error instanceof AppError) throw error;
    console.error('Database error in getReadingListDetailRecord:', error);
    throw new Error('Could not load reading list.', { cause: error });
  }
}

export async function recordShareEvent(params: {
  targetType: string;
  targetId: string;
  sharerUid?: string;
  channel?: string;
}): Promise<{ ok: true }> {
  try {
    if (!VALID_SHARE_TARGETS.has(params.targetType)) {
      throw new AppError(400, 'Invalid share target type.');
    }
    const targetId = String(params.targetId ?? '').trim().slice(0, 128);
    if (!targetId) throw new AppError(400, 'Share target ID is required.');

    const channel = params.channel === 'native_share' ? 'native_share' : 'copy_link';
    await db.insert(shareEvents).values({
      id: `shr-${crypto.randomUUID()}`,
      targetType: params.targetType,
      targetId,
      sharerUid: params.sharerUid ?? null,
      channel,
    });
    return { ok: true };
  } catch (error) {
    if (error instanceof AppError) throw error;
    console.error('Database error in recordShareEvent:', error);
    throw new Error('Could not record share.', { cause: error });
  }
}
