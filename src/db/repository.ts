import crypto from 'crypto';
import { and, desc, eq, inArray, or, sql } from 'drizzle-orm';
import { DecodedIdToken } from 'firebase-admin/auth';
import { db } from './index.ts';
import {
  bookCompilations,
  bookmarks,
  comments,
  follows,
  mediaAssets,
  notifications,
  publicationLikes,
  publications,
  readingListItems,
  readingLists,
  readingProgress,
  users,
} from './schema.ts';
import {
  CoverTheme,
  CommunityPost,
  formatMoneyMinor,
  NotificationItem,
  Publication,
  PublicationComment,
  PublicationFormat,
  PublicationStatus,
  ReadingList,
  ReadingProgress,
  UserProfile,
} from '../types/domain.ts';
import {
  AppError,
  formatDateLabel,
  formatRelativeTime,
  getFollowCounts,
  mapUserRow,
  sanitizeSafeUrl,
} from './shared.ts';
import {
  createNotificationIfAllowed,
  listCommunityPostsRecord,
  listPublicationCommentsPaginated,
} from './socialRepository.ts';
import {
  getBuyerEntitlementSet,
  getMarketByCurrencyOrCountry,
} from './monetizationRepository.ts';

export { AppError };

function buildServerFreePreview(
  content: string,
  freePreviewPercent: number | null | undefined,
  freePreviewText: string | null | undefined,
): string {
  if (freePreviewText && freePreviewText.trim().length > 0) {
    return freePreviewText.trim();
  }
  const pct = Math.max(10, Math.min(60, Number(freePreviewPercent ?? 25) || 25));
  const trimmed = content.trim();
  if (!trimmed) return '';
  const blocks = trimmed.split(/\n{2,}/).filter((b) => b.trim().length > 0);
  if (blocks.length > 1) {
    const takeCount = Math.max(1, Math.min(blocks.length - 1, Math.ceil((blocks.length * pct) / 100)));
    return blocks.slice(0, takeCount).join('\n\n');
  }
  const charLimit = Math.max(220, Math.floor((trimmed.length * pct) / 100));
  if (trimmed.length <= charLimit) return trimmed;
  const slice = trimmed.slice(0, charLimit);
  const lastSpace = slice.lastIndexOf(' ');
  return `${(lastSpace > 120 ? slice.slice(0, lastSpace) : slice).trim()}…`;
}

const VALID_FORMATS = new Set<PublicationFormat>([
  'essay',
  'article',
  'blog',
  'book',
  'series',
  'chapter',
  'poetry',
  'post',
]);
const VALID_STATUSES = new Set<PublicationStatus>([
  'draft',
  'published',
  'archived',
  'unlisted',
]);
const VALID_THEMES = new Set<CoverTheme>(['teal', 'mint', 'violet', 'apricot', 'forest']);
const ALLOWED_MIME_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp', 'image/gif']);
const MAX_MEDIA_BYTES = 2 * 1024 * 1024; // 2 MB

// Formatting and URL helpers imported from ./shared.ts

function slugifyText(input: string): string {
  const base = input
    .toLowerCase()
    .replace(/[^a-z0-9\s-]/g, '')
    .trim()
    .replace(/\s+/g, '-')
    .replace(/-+/g, '-')
    .slice(0, 64);
  return base || `piece-${crypto.randomBytes(3).toString('hex')}`;
}

function generateBaseHandle(nameOrEmail: string): string {
  const prefix = nameOrEmail.includes('@') ? nameOrEmail.split('@')[0] : nameOrEmail;
  const cleaned = prefix
    .toLowerCase()
    .replace(/[^a-z0-9_]/g, '')
    .slice(0, 20);
  return cleaned.length >= 3 ? cleaned : `writer${crypto.randomBytes(2).toString('hex')}`;
}

function countWords(text: string): number {
  const trimmed = text.trim();
  if (!trimmed) return 0;
  return trimmed.split(/\s+/).length;
}

export async function hydratePublications(
  rows: (typeof publications.$inferSelect)[],
  viewerUid?: string,
): Promise<Publication[]> {
  if (rows.length === 0) return [];

  const pubIds = rows.map((r) => r.id);
  const authorUids = Array.from(new Set(rows.map((r) => r.authorUid)));

  const [
    authorRows,
    likeCountRows,
    commentCountRows,
    bookmarkCountRows,
    compilationRows,
    viewerLikes,
    viewerBookmarks,
    viewerProgress,
    viewerEntitlements,
  ] = await Promise.all([
    db.select().from(users).where(inArray(users.uid, authorUids)),
    db
      .select({ pubId: publicationLikes.publicationId, count: sql<number>`count(*)::int` })
      .from(publicationLikes)
      .where(inArray(publicationLikes.publicationId, pubIds))
      .groupBy(publicationLikes.publicationId),
    db
      .select({ pubId: comments.publicationId, count: sql<number>`count(*)::int` })
      .from(comments)
      .where(inArray(comments.publicationId, pubIds))
      .groupBy(comments.publicationId),
    db
      .select({ pubId: bookmarks.publicationId, count: sql<number>`count(*)::int` })
      .from(bookmarks)
      .where(inArray(bookmarks.publicationId, pubIds))
      .groupBy(bookmarks.publicationId),
    db
      .select()
      .from(bookCompilations)
      .where(inArray(bookCompilations.bookId, pubIds)),
    viewerUid
      ? db
          .select({ pubId: publicationLikes.publicationId })
          .from(publicationLikes)
          .where(
            and(
              eq(publicationLikes.userUid, viewerUid),
              inArray(publicationLikes.publicationId, pubIds),
            ),
          )
      : Promise.resolve([]),
    viewerUid
      ? db
          .select({ pubId: bookmarks.publicationId })
          .from(bookmarks)
          .where(
            and(
              eq(bookmarks.userUid, viewerUid),
              inArray(bookmarks.publicationId, pubIds),
            ),
          )
      : Promise.resolve([]),
    viewerUid
      ? db
          .select()
          .from(readingProgress)
          .where(
            and(
              eq(readingProgress.userUid, viewerUid),
              inArray(readingProgress.publicationId, pubIds),
            ),
          )
      : Promise.resolve([]),
    getBuyerEntitlementSet(
      viewerUid,
      rows.map((r) => ({ id: r.id, parentBookId: r.parentBookId })),
    ),
  ]);

  const { followers, following } = await getFollowCounts(authorUids);
  const authorMap = new Map<string, UserProfile>();
  for (const a of authorRows) {
    authorMap.set(
      a.uid,
      mapUserRow(a, viewerUid, followers.get(a.uid) ?? 0, following.get(a.uid) ?? 0),
    );
  }

  const likesMap = new Map(likeCountRows.map((r) => [r.pubId, r.count]));
  const commentsMap = new Map(commentCountRows.map((r) => [r.pubId, r.count]));
  const bookmarksMap = new Map(bookmarkCountRows.map((r) => [r.pubId, r.count]));

  const compiledMap = new Map<string, string[]>();
  compilationRows
    .sort((a, b) => a.position - b.position)
    .forEach((row) => {
      const list = compiledMap.get(row.bookId) ?? [];
      list.push(row.essayId);
      compiledMap.set(row.bookId, list);
    });

  const viewerLikeSet = new Set(viewerLikes.map((r) => r.pubId));
  const viewerBookmarkSet = new Set(viewerBookmarks.map((r) => r.pubId));
  const viewerProgressMap = new Map(viewerProgress.map((r) => [r.publicationId, r.percent]));

  return rows.map((r) => {
    const isPaid = r.accessTier === 'paid';
    const isAuthor = Boolean(viewerUid && viewerUid === r.authorUid);
    const purchasedAt = viewerEntitlements.get(r.id) ?? null;
    const hasAccess = !isPaid || isAuthor || Boolean(purchasedAt);
    const isLocked = isPaid && !hasAccess;
    const resolvedPriceLabel =
      isPaid && r.priceMinor && r.priceMinor > 0 && r.currency
        ? formatMoneyMinor(r.priceMinor, r.currency)
        : r.priceLabel;

    return {
      id: r.id,
      slug: r.slug,
      format: (VALID_FORMATS.has(r.format as PublicationFormat)
        ? r.format
        : 'essay') as PublicationFormat,
      status: (VALID_STATUSES.has(r.status as PublicationStatus)
        ? r.status
        : 'draft') as PublicationStatus,
      bookState:
        r.bookState === 'ongoing' || r.bookState === 'completed' ? r.bookState : null,
      accessTier: isPaid ? 'paid' : 'free',
      priceLabel: resolvedPriceLabel,
      priceMinor: isPaid ? r.priceMinor : null,
      currency: isPaid ? r.currency : null,
      freePreviewPercent: r.freePreviewPercent ?? 25,
      freePreviewText: isAuthor ? r.freePreviewText : null,
      hasAccess,
      isLocked,
      purchasedAt,
      title: r.title,
      subtitle: r.subtitle,
      excerpt: r.excerpt,
      content: isLocked
        ? buildServerFreePreview(r.content, r.freePreviewPercent, r.freePreviewText)
        : r.content,
      coverImage: r.coverImage,
      coverTheme: (VALID_THEMES.has(r.coverTheme as CoverTheme)
        ? r.coverTheme
        : 'teal') as CoverTheme,
      authorId: r.authorUid,
      author: authorMap.get(r.authorUid),
      parentBookId: r.parentBookId,
      chapterNumber: r.chapterNumber,
      compiledFromEssayIds: compiledMap.get(r.id) ?? [],
      genres: r.genres ?? [],
      tags: r.tags ?? [],
      readTimeMinutes: r.readTimeMinutes,
      wordCount: r.wordCount,
      publishedAt: r.status === 'published' ? formatDateLabel(r.publishedAt ?? r.createdAt) : 'Draft',
      updatedAt: formatDateLabel(r.updatedAt),
      likesCount: likesMap.get(r.id) ?? 0,
      commentsCount: commentsMap.get(r.id) ?? 0,
      bookmarksCount: bookmarksMap.get(r.id) ?? 0,
      viewsCount: r.viewsCount,
      isLeadFeature: r.isLeadFeature,
      isLiked: viewerLikeSet.has(r.id),
      isBookmarked: viewerBookmarkSet.has(r.id),
      readingProgressPercent: viewerProgressMap.get(r.id),
    };
  });
}

export async function ensureUserFromAuth(decoded: DecodedIdToken): Promise<UserProfile> {
  try {
    const uid = decoded.uid;
    const email = decoded.email ?? `${uid}@futuregarden.local`;
    const emailVerified = Boolean(decoded.email_verified);
    const displayName =
      (decoded.name && decoded.name.trim()) ||
      email.split('@')[0].replace(/[._-]+/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase()) ||
      'Reader';
    const avatarUrl = decoded.picture ? sanitizeSafeUrl(decoded.picture) : null;

    const existing = await db.select().from(users).where(eq(users.uid, uid)).limit(1);
    if (existing.length > 0) {
      const updated = await db
        .update(users)
        .set({
          email,
          emailVerified,
          updatedAt: new Date(),
        })
        .where(eq(users.uid, uid))
        .returning();
      const { followers, following } = await getFollowCounts([uid]);
      return mapUserRow(
        updated[0],
        uid,
        followers.get(uid) ?? 0,
        following.get(uid) ?? 0,
      );
    }

    // Generate a unique handle safely
    let candidateHandle = generateBaseHandle(decoded.name || email);
    const clash = await db
      .select({ uid: users.uid })
      .from(users)
      .where(eq(users.handle, candidateHandle))
      .limit(1);
    if (clash.length > 0) {
      candidateHandle = `${candidateHandle.slice(0, 18)}_${crypto.randomBytes(2).toString('hex')}`;
    }

    const inserted = await db
      .insert(users)
      .values({
        uid,
        email,
        emailVerified,
        handle: candidateHandle,
        displayName,
        avatarUrl,
        bio: '',
        genres: [],
        readingInterests: [],
        onboardingCompleted: false,
        onboardingStep: 1,
        onboardingIntent: null,
        preferredWorkspace: 'reader',
        lastWorkspace: 'reader',
      })
      .onConflictDoUpdate({
        target: users.uid,
        set: {
          email,
          emailVerified,
          updatedAt: new Date(),
        },
      })
      .returning();

    const { followers, following } = await getFollowCounts([uid]);
    return mapUserRow(
      inserted[0],
      uid,
      followers.get(uid) ?? 0,
      following.get(uid) ?? 0,
    );
  } catch (error) {
    console.error('Database error in ensureUserFromAuth:', error);
    throw new Error('Could not synchronize user account.', { cause: error });
  }
}

export async function updateUserProfile(
  uid: string,
  payload: {
    displayName?: string;
    handle?: string;
    location?: string;
    bio?: string;
    avatarUrl?: string | null;
    coverImageUrl?: string | null;
    avatarTone?: CoverTheme;
    bannerTone?: CoverTheme;
    genres?: string[];
    credits?: string[];
    externalLinks?: { label: string; url: string }[];
    readingInterests?: string[];
    featuredPublicationIds?: string[];
    profileVisibility?: 'public' | 'members';
    showReadingActivity?: boolean;
    showCommunityActivity?: boolean;
    showFollowersList?: boolean;
    allowComments?: boolean;
    preferredWorkspace?: 'reader' | 'writer';
    lastWorkspace?: 'reader' | 'writer';
  },
): Promise<UserProfile> {
  try {
    const updateSet: Record<string, unknown> = { updatedAt: new Date() };

    if (typeof payload.displayName === 'string') {
      const cleaned = payload.displayName.trim().slice(0, 80);
      if (cleaned.length < 2) {
        throw new AppError(400, 'Display name must be at least 2 characters.');
      }
      updateSet.displayName = cleaned;
    }

    if (typeof payload.handle === 'string') {
      const normalized = payload.handle.trim().toLowerCase().replace(/^@/, '');
      if (!/^[a-z0-9_]{3,28}$/.test(normalized)) {
        throw new AppError(
          400,
          'Username must be 3–28 characters using only lowercase letters, numbers, or underscores.',
        );
      }
      const existing = await db
        .select({ uid: users.uid })
        .from(users)
        .where(eq(users.handle, normalized))
        .limit(1);
      if (existing.length > 0 && existing[0].uid !== uid) {
        throw new AppError(409, 'That username is already taken.');
      }
      updateSet.handle = normalized;
    }

    if (typeof payload.location === 'string') {
      updateSet.location = payload.location.trim().slice(0, 80);
    }
    if (typeof payload.bio === 'string') {
      updateSet.bio = payload.bio.trim().slice(0, 500);
    }
    if (payload.avatarUrl !== undefined) {
      updateSet.avatarUrl = payload.avatarUrl ? sanitizeSafeUrl(payload.avatarUrl) : null;
    }
    if (payload.coverImageUrl !== undefined) {
      updateSet.coverImageUrl = payload.coverImageUrl
        ? sanitizeSafeUrl(payload.coverImageUrl)
        : null;
    }
    if (payload.avatarTone && VALID_THEMES.has(payload.avatarTone)) {
      updateSet.avatarTone = payload.avatarTone;
    }
    if (payload.bannerTone && VALID_THEMES.has(payload.bannerTone)) {
      updateSet.bannerTone = payload.bannerTone;
    }
    if (Array.isArray(payload.genres)) {
      updateSet.genres = payload.genres
        .map((g) => String(g).trim().slice(0, 48))
        .filter(Boolean)
        .slice(0, 6);
    }
    if (Array.isArray(payload.credits)) {
      updateSet.credits = payload.credits
        .map((c) => String(c).trim().slice(0, 120))
        .filter(Boolean)
        .slice(0, 8);
    }
    if (Array.isArray(payload.externalLinks)) {
      updateSet.externalLinks = payload.externalLinks
        .map((link) => {
          const safe = sanitizeSafeUrl(String(link.url ?? ''));
          const label = String(link.label ?? '').trim().slice(0, 48);
          return safe && label ? { label, url: safe } : null;
        })
        .filter((item): item is { label: string; url: string } => Boolean(item))
        .slice(0, 5);
    }
    if (Array.isArray(payload.readingInterests)) {
      updateSet.readingInterests = payload.readingInterests
        .map((g) => String(g).trim().slice(0, 48))
        .filter(Boolean)
        .slice(0, 8);
    }
    if (Array.isArray(payload.featuredPublicationIds)) {
      updateSet.featuredPublicationIds = payload.featuredPublicationIds
        .map((id) => String(id).trim())
        .filter(Boolean)
        .slice(0, 4);
    }
    if (payload.profileVisibility === 'public' || payload.profileVisibility === 'members') {
      updateSet.profileVisibility = payload.profileVisibility;
    }
    if (typeof payload.showReadingActivity === 'boolean') {
      updateSet.showReadingActivity = payload.showReadingActivity;
    }
    if (typeof payload.showCommunityActivity === 'boolean') {
      updateSet.showCommunityActivity = payload.showCommunityActivity;
    }
    if (typeof payload.showFollowersList === 'boolean') {
      updateSet.showFollowersList = payload.showFollowersList;
    }
    if (typeof payload.allowComments === 'boolean') {
      updateSet.allowComments = payload.allowComments;
    }
    if (payload.preferredWorkspace === 'reader' || payload.preferredWorkspace === 'writer') {
      updateSet.preferredWorkspace = payload.preferredWorkspace;
    }
    if (payload.lastWorkspace === 'reader' || payload.lastWorkspace === 'writer') {
      updateSet.lastWorkspace = payload.lastWorkspace;
    }

    const updated = await db
      .update(users)
      .set(updateSet)
      .where(eq(users.uid, uid))
      .returning();

    if (updated.length === 0) {
      throw new AppError(404, 'Account profile not found.');
    }

    const { followers, following } = await getFollowCounts([uid]);
    return mapUserRow(updated[0], uid, followers.get(uid) ?? 0, following.get(uid) ?? 0);
  } catch (error) {
    if (error instanceof AppError) throw error;
    console.error('Database error in updateUserProfile:', error);
    throw new Error('Could not update profile.', { cause: error });
  }
}

export async function getWriterByHandleOrUid(
  handleOrUid: string,
  viewerUid?: string,
): Promise<{
  profile: UserProfile;
  publications: Publication[];
  publicReadingLists: ReadingList[];
  communityPosts: CommunityPost[];
} | null> {
  try {
    const normalized = handleOrUid.trim().toLowerCase();
    const rows = await db
      .select()
      .from(users)
      .where(or(eq(users.handle, normalized), eq(users.uid, handleOrUid.trim())))
      .limit(1);

    if (rows.length === 0) return null;
    const row = rows[0];
    if (row.profileVisibility === 'members' && !viewerUid) {
      throw new AppError(403, 'Sign in to view this member-only profile.');
    }

    const isOwner = viewerUid === row.uid;
    const { followers, following } = await getFollowCounts([row.uid]);
    const profile = mapUserRow(
      row,
      viewerUid,
      followers.get(row.uid) ?? 0,
      following.get(row.uid) ?? 0,
    );

    const [pubRows, listRows, communityFeed] = await Promise.all([
      db
        .select()
        .from(publications)
        .where(
          isOwner
            ? eq(publications.authorUid, row.uid)
            : and(eq(publications.authorUid, row.uid), eq(publications.status, 'published')),
        )
        .orderBy(desc(publications.publishedAt), desc(publications.updatedAt)),
      isOwner || row.showReadingActivity
        ? db
            .select()
            .from(readingLists)
            .where(
              isOwner
                ? eq(readingLists.ownerUid, row.uid)
                : and(eq(readingLists.ownerUid, row.uid), eq(readingLists.isPublic, true)),
            )
            .orderBy(desc(readingLists.updatedAt))
            .limit(12)
        : Promise.resolve([]),
      isOwner || row.showCommunityActivity
        ? listCommunityPostsRecord({ authorUid: row.uid, viewerUid, limit: 15 })
        : Promise.resolve({ posts: [], hasMore: false }),
    ]);

    const hydrated = await hydratePublications(pubRows, viewerUid);

    let publicReadingLists: ReadingList[] = [];
    if (listRows.length > 0) {
      const listIds = listRows.map((l) => l.id);
      const itemRows = await db
        .select()
        .from(readingListItems)
        .where(inArray(readingListItems.listId, listIds));
      const itemPubIds = Array.from(new Set(itemRows.map((i) => i.publicationId)));
      const itemPubRows =
        itemPubIds.length > 0
          ? await db
              .select()
              .from(publications)
              .where(and(inArray(publications.id, itemPubIds), eq(publications.status, 'published')))
          : [];
      const hydratedListPubs = await hydratePublications(itemPubRows, viewerUid);
      const pubMap = new Map(hydratedListPubs.map((p) => [p.id, p]));
      const itemsByList = new Map<string, string[]>();
      for (const item of itemRows) {
        const arr = itemsByList.get(item.listId) ?? [];
        arr.push(item.publicationId);
        itemsByList.set(item.listId, arr);
      }
      publicReadingLists = listRows.map((l) => {
        const ids = itemsByList.get(l.id) ?? [];
        return {
          id: l.id,
          title: l.title,
          description: l.description,
          ownerId: l.ownerUid,
          owner: profile,
          isPublic: l.isPublic,
          publicationIds: ids,
          publications: ids.map((id) => pubMap.get(id)).filter((p): p is Publication => Boolean(p)),
          updatedAt: formatDateLabel(l.updatedAt),
        };
      });
    }

    return {
      profile,
      publications: hydrated,
      publicReadingLists,
      communityPosts: communityFeed.posts,
    };
  } catch (error) {
    if (error instanceof AppError) throw error;
    console.error('Database error in getWriterByHandleOrUid:', error);
    throw new Error('Could not load writer profile.', { cause: error });
  }
}

export async function listWriters(viewerUid?: string): Promise<UserProfile[]> {
  try {
    const rows = await db.select().from(users).orderBy(desc(users.createdAt)).limit(40);
    const uids = rows.map((r) => r.uid);
    const { followers, following } = await getFollowCounts(uids);
    return rows
      .filter((r) => r.profileVisibility === 'public' || Boolean(viewerUid))
      .map((r) => mapUserRow(r, viewerUid, followers.get(r.uid) ?? 0, following.get(r.uid) ?? 0))
      .sort((a, b) => b.followersCount - a.followersCount);
  } catch (error) {
    console.error('Database error in listWriters:', error);
    throw new Error('Could not load writers.', { cause: error });
  }
}

export async function listDiscoverFeed(params: {
  feed?: 'for-you' | 'following' | 'explore' | 'mine';
  format?: string;
  genre?: string;
  q?: string;
  viewerUid?: string;
}): Promise<{ publications: Publication[]; writers: UserProfile[] }> {
  try {
    const { feed = 'for-you', format, genre, q, viewerUid } = params;

    if (feed === 'mine') {
      if (!viewerUid) throw new AppError(401, 'Sign in to view your publications.');
      const ownRows = await db
        .select()
        .from(publications)
        .where(eq(publications.authorUid, viewerUid))
        .orderBy(desc(publications.updatedAt));
      return { publications: await hydratePublications(ownRows, viewerUid), writers: [] };
    }

    let followedSet = new Set<string>();
    let userInterests: string[] = [];

    if (viewerUid) {
      const [followRows, meRows] = await Promise.all([
        db
          .select({ followingUid: follows.followingUid })
          .from(follows)
          .where(eq(follows.followerUid, viewerUid)),
        db
          .select({ readingInterests: users.readingInterests })
          .from(users)
          .where(eq(users.uid, viewerUid))
          .limit(1),
      ]);
      followedSet = new Set(followRows.map((f) => f.followingUid));
      userInterests = meRows[0]?.readingInterests ?? [];
    }

    if (feed === 'following') {
      if (!viewerUid) return { publications: [], writers: [] };
      if (followedSet.size === 0) return { publications: [], writers: [] };
      const rows = await db
        .select()
        .from(publications)
        .where(
          and(
            eq(publications.status, 'published'),
            inArray(publications.authorUid, Array.from(followedSet)),
          ),
        )
        .orderBy(desc(publications.publishedAt), desc(publications.createdAt))
        .limit(60);
      return { publications: await hydratePublications(rows, viewerUid), writers: [] };
    }

    const rows = await db
      .select()
      .from(publications)
      .where(eq(publications.status, 'published'))
      .orderBy(desc(publications.publishedAt), desc(publications.createdAt))
      .limit(120);

    let hydrated = await hydratePublications(rows, viewerUid);

    if (format && format !== 'all' && VALID_FORMATS.has(format as PublicationFormat)) {
      hydrated = hydrated.filter((p) => p.format === format);
    }

    if (genre && genre !== 'All') {
      hydrated = hydrated.filter((p) => p.genres.includes(genre));
    }

    let matchingWriters: UserProfile[] = [];
    const search = q?.trim().toLowerCase() ?? '';
    if (search) {
      hydrated = hydrated.filter(
        (p) =>
          p.title.toLowerCase().includes(search) ||
          (p.subtitle?.toLowerCase().includes(search) ?? false) ||
          p.excerpt.toLowerCase().includes(search) ||
          p.genres.some((g) => g.toLowerCase().includes(search)) ||
          p.tags.some((t) => t.toLowerCase().includes(search)) ||
          (p.author?.displayName.toLowerCase().includes(search) ?? false) ||
          (p.author?.handle.toLowerCase().includes(search) ?? false),
      );
      const allWriters = await listWriters(viewerUid);
      matchingWriters = allWriters.filter(
        (w) =>
          w.displayName.toLowerCase().includes(search) ||
          w.handle.toLowerCase().includes(search) ||
          w.bio.toLowerCase().includes(search) ||
          w.genres.some((g) => g.toLowerCase().includes(search)),
      );
    } else if (feed === 'for-you') {
      // Transparent ranking: exact + topic-token overlap with reading interests, followed authors, engagement
      const interestTokens = new Set(
        userInterests
          .flatMap((i) => i.toLowerCase().split(/[^a-z0-9]+/))
          .filter((t) => t.length >= 3 && t !== 'and'),
      );
      const exactInterests = new Set(userInterests.map((i) => i.toLowerCase()));
      hydrated = [...hydrated].sort((a, b) => {
        if (a.isLeadFeature && !b.isLeadFeature) return -1;
        if (!a.isLeadFeature && b.isLeadFeature) return 1;
        const score = (pub: Publication) => {
          let interestBoost = 0;
          for (const g of pub.genres) {
            const lower = g.toLowerCase();
            if (exactInterests.has(lower)) {
              interestBoost += 30;
            } else {
              const tokens = lower.split(/[^a-z0-9]+/).filter((t) => t.length >= 3);
              if (tokens.some((t) => interestTokens.has(t))) {
                interestBoost += 16;
              }
            }
          }
          const followBoost = followedSet.has(pub.authorId) ? 30 : 0;
          const engagement =
            pub.likesCount * 2 + pub.commentsCount * 3 + Math.min(pub.viewsCount / 50, 40);
          return interestBoost + followBoost + engagement;
        };
        return score(b) - score(a);
      });
    }

    return { publications: hydrated, writers: matchingWriters };
  } catch (error) {
    if (error instanceof AppError) throw error;
    console.error('Database error in listDiscoverFeed:', error);
    throw new Error('Could not load publications.', { cause: error });
  }
}

export async function getPublicationDetail(
  slugOrId: string,
  viewerUid?: string,
): Promise<{
  publication: Publication;
  parentBook: Publication | null;
  chapters: Publication[];
  compiledEssays: Publication[];
  comments: PublicationComment[];
  commentsHasMore: boolean;
  commentsTotalCount: number;
  similar: Publication[];
} | null> {
  try {
    const key = slugOrId.trim();
    const rows = await db
      .select()
      .from(publications)
      .where(or(eq(publications.slug, key), eq(publications.id, key)))
      .limit(1);

    if (rows.length === 0) return null;
    const row = rows[0];

    const isOwner = viewerUid === row.authorUid;
    if ((row.status === 'draft' || row.status === 'archived') && !isOwner) {
      throw new AppError(403, 'This publication is private.');
    }

    // Increment view counter for published/unlisted reads
    if (row.status === 'published' || row.status === 'unlisted') {
      await db
        .update(publications)
        .set({ viewsCount: sql`${publications.viewsCount} + 1` })
        .where(eq(publications.id, row.id));
      row.viewsCount += 1;
    }

    const [publication] = await hydratePublications([row], viewerUid);

    // Parent book & chapter sequence
    const bookRootId =
      row.format === 'book' || row.format === 'series'
        ? row.id
        : row.parentBookId ?? null;

    let parentBook: Publication | null = null;
    let chapters: Publication[] = [];

    if (row.parentBookId) {
      const parentRows = await db
        .select()
        .from(publications)
        .where(eq(publications.id, row.parentBookId))
        .limit(1);
      if (parentRows.length > 0) {
        [parentBook] = await hydratePublications(parentRows, viewerUid);
      }
    }

    if (bookRootId) {
      const chapterRows = await db
        .select()
        .from(publications)
        .where(
          and(
            eq(publications.parentBookId, bookRootId),
            isOwner
              ? sql`${publications.status} != 'archived'`
              : eq(publications.status, 'published'),
          ),
        )
        .orderBy(publications.chapterNumber, publications.createdAt);
      chapters = await hydratePublications(chapterRows, viewerUid);
    }

    // Compiled essays referenced without content duplication
    let compiledEssays: Publication[] = [];
    if (publication.compiledFromEssayIds && publication.compiledFromEssayIds.length > 0) {
      const essayRows = await db
        .select()
        .from(publications)
        .where(
          and(
            inArray(publications.id, publication.compiledFromEssayIds),
            eq(publications.status, 'published'),
          ),
        );
      const hydratedEssays = await hydratePublications(essayRows, viewerUid);
      const byId = new Map(hydratedEssays.map((e) => [e.id, e]));
      compiledEssays = publication.compiledFromEssayIds
        .map((id) => byId.get(id))
        .filter((e): e is Publication => Boolean(e));
    }

    // Threaded, paginated comments with author profiles, likes & moderation permissions
    const commentPage = await listPublicationCommentsPaginated({
      publicationId: row.id,
      viewerUid,
      limit: 10,
      offset: 0,
    });

    // Similar published works (matching genres or same author)
    const candidateRows = await db
      .select()
      .from(publications)
      .where(eq(publications.status, 'published'))
      .orderBy(desc(publications.publishedAt))
      .limit(24);
    const hydratedCandidates = await hydratePublications(candidateRows, viewerUid);
    const similar = hydratedCandidates
      .filter(
        (p) =>
          p.id !== row.id &&
          p.format !== 'chapter' &&
          (p.genres.some((g) => publication.genres.includes(g)) ||
            p.authorId === publication.authorId),
      )
      .slice(0, 3);

    return {
      publication,
      parentBook,
      chapters,
      compiledEssays,
      comments: commentPage.comments,
      commentsHasMore: commentPage.hasMore,
      commentsTotalCount: commentPage.totalCount,
      similar,
    };
  } catch (error) {
    if (error instanceof AppError) throw error;
    console.error('Database error in getPublicationDetail:', error);
    throw new Error('Could not load publication.', { cause: error });
  }
}

export async function savePublicationRecord(
  authorUid: string,
  input: {
    id?: string;
    title: string;
    subtitle?: string;
    content: string;
    format: PublicationFormat;
    status: PublicationStatus;
    bookState?: 'ongoing' | 'completed' | null;
    accessTier?: 'free' | 'paid';
    priceMinor?: number | null;
    currency?: string | null;
    freePreviewPercent?: number | null;
    freePreviewText?: string | null;
    coverImage?: string | null;
    coverTheme?: CoverTheme;
    parentBookId?: string | null;
    chapterNumber?: number | null;
    compiledFromEssayIds?: string[];
    genres?: string[];
    tags?: string[];
  },
): Promise<Publication> {
  try {
    const title = String(input.title ?? '').trim().slice(0, 180) || 'Untitled Draft';
    const subtitle = input.subtitle ? String(input.subtitle).trim().slice(0, 320) : null;
    const content = String(input.content ?? '');
    const format: PublicationFormat = VALID_FORMATS.has(input.format) ? input.format : 'essay';
    const status: PublicationStatus = VALID_STATUSES.has(input.status) ? input.status : 'draft';
    const coverTheme: CoverTheme =
      input.coverTheme && VALID_THEMES.has(input.coverTheme) ? input.coverTheme : 'teal';
    const coverImage = input.coverImage ? sanitizeSafeUrl(input.coverImage) : null;
    const genres = Array.isArray(input.genres)
      ? input.genres
          .map((g) => String(g).trim().slice(0, 48))
          .filter(Boolean)
          .slice(0, 3)
      : ['Essays & Culture'];
    const tags = Array.isArray(input.tags)
      ? input.tags
          .map((t) => String(t).trim().toLowerCase().slice(0, 32))
          .filter(Boolean)
          .slice(0, 8)
      : [];

    const wordCount = countWords(content);
    const readTimeMinutes = Math.max(1, Math.ceil(wordCount / 200));
    const excerpt =
      subtitle ||
      content
        .replace(/!\[[^\]]*\]\([^)]*\)/g, '')
        .replace(/[#>*_`-]/g, '')
        .split(/\n+/)
        .find((line) => line.trim().length > 0)
        ?.trim()
        .slice(0, 200) ||
      'Draft in progress.';

    // Verify parentBook ownership if chapter belongs to a book
    let parentBookId: string | null = null;
    if (format === 'chapter' && input.parentBookId) {
      const parent = await db
        .select({ id: publications.id, authorUid: publications.authorUid })
        .from(publications)
        .where(eq(publications.id, input.parentBookId))
        .limit(1);
      if (parent.length === 0 || parent[0].authorUid !== authorUid) {
        throw new AppError(403, 'Selected book does not belong to your account.');
      }
      parentBookId = parent[0].id;
    }

    const existing = input.id
      ? await db.select().from(publications).where(eq(publications.id, input.id)).limit(1)
      : [];

    if (existing.length > 0 && existing[0].authorUid !== authorUid) {
      throw new AppError(403, 'You can only edit your own publications.');
    }

    // Validate monetization & pricing settings
    const isPaid = input.accessTier === 'paid';
    let priceMinor: number | null = null;
    let currency: string | null = null;
    let priceLabel: string | null = null;
    const freePreviewPercent = Math.max(
      10,
      Math.min(60, Math.round(Number(input.freePreviewPercent ?? existing[0]?.freePreviewPercent ?? 25) || 25)),
    );
    const freePreviewText =
      typeof input.freePreviewText === 'string' && input.freePreviewText.trim().length > 0
        ? input.freePreviewText.trim().slice(0, 3000)
        : null;

    if (isPaid) {
      const resolvedCurrency = String(
        input.currency ?? existing[0]?.currency ?? 'NGN',
      )
        .trim()
        .toUpperCase();
      const market = await getMarketByCurrencyOrCountry(resolvedCurrency);
      if (!market) {
        throw new AppError(
          400,
          `Currency "${resolvedCurrency}" is not supported. Choose NGN, GHS, KES, or RWF.`,
        );
      }
      const rawPrice =
        input.priceMinor !== undefined && input.priceMinor !== null
          ? Math.round(Number(input.priceMinor))
          : existing[0]?.priceMinor ?? 0;

      if (status === 'published') {
        if (!Number.isFinite(rawPrice) || rawPrice < market.minTransactionMinor) {
          throw new AppError(
            400,
            `Paid publications in ${market.currency} must be priced at least ${formatMoneyMinor(market.minTransactionMinor, market.currency, market.minorUnits)}.`,
          );
        }
        if (rawPrice > market.maxTransactionMinor) {
          throw new AppError(
            400,
            `Price exceeds the maximum limit (${formatMoneyMinor(market.maxTransactionMinor, market.currency, market.minorUnits)}) for ${market.countryName}.`,
          );
        }
      }
      priceMinor = Number.isFinite(rawPrice) && rawPrice > 0 ? rawPrice : null;
      currency = market.currency;
      priceLabel =
        priceMinor && priceMinor > 0
          ? formatMoneyMinor(priceMinor, market.currency, market.minorUnits)
          : `Paid (${market.currency})`;
    }

    const pubId = existing.length > 0 ? existing[0].id : `pub-${crypto.randomUUID()}`;
    const wasPublished = existing.length > 0 && existing[0].status === 'published';
    const now = new Date();

    let slug = existing.length > 0 ? existing[0].slug : slugifyText(title);
    if (existing.length === 0 || (!wasPublished && status === 'published')) {
      const baseSlug = slugifyText(title);
      const clash = await db
        .select({ id: publications.id })
        .from(publications)
        .where(eq(publications.slug, baseSlug))
        .limit(1);
      slug =
        clash.length === 0 || clash[0].id === pubId
          ? baseSlug
          : `${baseSlug}-${crypto.randomBytes(2).toString('hex')}`;
    }

    const publishedAt =
      status === 'published'
        ? existing[0]?.publishedAt ?? now
        : existing[0]?.publishedAt ?? null;

    const chapterNumber =
      format === 'chapter'
        ? typeof input.chapterNumber === 'number' && input.chapterNumber > 0
          ? Math.floor(input.chapterNumber)
          : existing[0]?.chapterNumber ?? 1
        : null;

    if (existing.length > 0) {
      await db
        .update(publications)
        .set({
          slug,
          format,
          status,
          bookState: format === 'book' || format === 'series' ? input.bookState ?? 'ongoing' : null,
          accessTier: isPaid ? 'paid' : 'free',
          priceLabel,
          priceMinor,
          currency,
          freePreviewPercent,
          freePreviewText,
          title,
          subtitle,
          excerpt,
          content,
          coverImage,
          coverTheme,
          parentBookId,
          chapterNumber,
          genres,
          tags,
          readTimeMinutes,
          wordCount,
          publishedAt,
          updatedAt: now,
        })
        .where(and(eq(publications.id, pubId), eq(publications.authorUid, authorUid)));
    } else {
      await db.insert(publications).values({
        id: pubId,
        slug,
        authorUid,
        format,
        status,
        bookState: format === 'book' || format === 'series' ? input.bookState ?? 'ongoing' : null,
        accessTier: isPaid ? 'paid' : 'free',
        priceLabel,
        priceMinor,
        currency,
        freePreviewPercent,
        freePreviewText,
        title,
        subtitle,
        excerpt,
        content,
        coverImage,
        coverTheme,
        parentBookId,
        chapterNumber,
        genres,
        tags,
        readTimeMinutes,
        wordCount,
        publishedAt,
        createdAt: now,
        updatedAt: now,
      });
    }

    // Sync compiled essay references if book/series
    if (format === 'book' || format === 'series') {
      await db.delete(bookCompilations).where(eq(bookCompilations.bookId, pubId));
      const essayIds = Array.isArray(input.compiledFromEssayIds)
        ? Array.from(new Set(input.compiledFromEssayIds.filter((id) => id !== pubId)))
        : [];
      if (essayIds.length > 0) {
        await db.insert(bookCompilations).values(
          essayIds.map((essayId, idx) => ({
            bookId: pubId,
            essayId,
            position: idx,
          })),
        );
      }
    }

    // Notify followers on first transition to published (honoring notification preferences & deduplication)
    if (!wasPublished && status === 'published') {
      const followerRows = await db
        .select({ followerUid: follows.followerUid })
        .from(follows)
        .where(eq(follows.followingUid, authorUid));
      for (const f of followerRows) {
        await createNotificationIfAllowed({
          recipientUid: f.followerUid,
          actorUid: authorUid,
          type: format === 'chapter' ? 'chapter' : 'publication',
          publicationId: pubId,
          dedupeKey: `pub:${pubId}`,
          message: `published "${title}"`,
        });
      }
    }

    const updated = await db
      .select()
      .from(publications)
      .where(eq(publications.id, pubId))
      .limit(1);
    const [hydrated] = await hydratePublications(updated, authorUid);
    return hydrated;
  } catch (error) {
    if (error instanceof AppError) throw error;
    console.error('Database error in savePublicationRecord:', error);
    throw new Error('Could not save publication.', { cause: error });
  }
}

export async function deletePublicationRecord(
  authorUid: string,
  publicationId: string,
): Promise<void> {
  try {
    const deleted = await db
      .delete(publications)
      .where(and(eq(publications.id, publicationId), eq(publications.authorUid, authorUid)))
      .returning({ id: publications.id });
    if (deleted.length === 0) {
      throw new AppError(404, 'Publication not found or not owned by your account.');
    }
  } catch (error) {
    if (error instanceof AppError) throw error;
    console.error('Database error in deletePublicationRecord:', error);
    throw new Error('Could not delete publication.', { cause: error });
  }
}

export async function togglePublicationLike(
  userUid: string,
  publicationId: string,
): Promise<{ liked: boolean; likesCount: number }> {
  try {
    const pub = await db
      .select({ id: publications.id, authorUid: publications.authorUid, title: publications.title })
      .from(publications)
      .where(eq(publications.id, publicationId))
      .limit(1);
    if (pub.length === 0) throw new AppError(404, 'Publication not found.');

    const existing = await db
      .select()
      .from(publicationLikes)
      .where(
        and(
          eq(publicationLikes.userUid, userUid),
          eq(publicationLikes.publicationId, publicationId),
        ),
      )
      .limit(1);

    let liked = false;
    if (existing.length > 0) {
      await db
        .delete(publicationLikes)
        .where(
          and(
            eq(publicationLikes.userUid, userUid),
            eq(publicationLikes.publicationId, publicationId),
          ),
        );
    } else {
      await db.insert(publicationLikes).values({ userUid, publicationId });
      liked = true;
      await createNotificationIfAllowed({
        recipientUid: pub[0].authorUid,
        actorUid: userUid,
        type: 'like',
        publicationId,
        dedupeKey: `publike:${publicationId}:${userUid}`,
        message: `appreciated "${pub[0].title}"`,
      });
    }

    const countRow = await db
      .select({ count: sql<number>`count(*)::int` })
      .from(publicationLikes)
      .where(eq(publicationLikes.publicationId, publicationId));

    return { liked, likesCount: countRow[0]?.count ?? 0 };
  } catch (error) {
    if (error instanceof AppError) throw error;
    console.error('Database error in togglePublicationLike:', error);
    throw new Error('Could not update appreciation.', { cause: error });
  }
}

export async function togglePublicationBookmark(
  userUid: string,
  publicationId: string,
): Promise<{ bookmarked: boolean }> {
  try {
    const existing = await db
      .select()
      .from(bookmarks)
      .where(and(eq(bookmarks.userUid, userUid), eq(bookmarks.publicationId, publicationId)))
      .limit(1);

    if (existing.length > 0) {
      await db
        .delete(bookmarks)
        .where(and(eq(bookmarks.userUid, userUid), eq(bookmarks.publicationId, publicationId)));
      return { bookmarked: false };
    }

    await db.insert(bookmarks).values({ userUid, publicationId });
    return { bookmarked: true };
  } catch (error) {
    console.error('Database error in togglePublicationBookmark:', error);
    throw new Error('Could not update bookmark.', { cause: error });
  }
}

export async function toggleFollowWriter(
  followerUid: string,
  targetUid: string,
): Promise<{ following: boolean; followersCount: number }> {
  try {
    if (followerUid === targetUid) {
      throw new AppError(400, 'You cannot follow your own account.');
    }

    const target = await db
      .select({ uid: users.uid })
      .from(users)
      .where(eq(users.uid, targetUid))
      .limit(1);
    if (target.length === 0) throw new AppError(404, 'Writer not found.');

    const existing = await db
      .select()
      .from(follows)
      .where(and(eq(follows.followerUid, followerUid), eq(follows.followingUid, targetUid)))
      .limit(1);

    let following = false;
    if (existing.length > 0) {
      await db
        .delete(follows)
        .where(and(eq(follows.followerUid, followerUid), eq(follows.followingUid, targetUid)));
    } else {
      await db.insert(follows).values({ followerUid, followingUid: targetUid });
      following = true;
      await createNotificationIfAllowed({
        recipientUid: targetUid,
        actorUid: followerUid,
        type: 'follow',
        dedupeKey: `follow:${targetUid}:${followerUid}`,
        message: 'started following your profile',
      });
    }

    const countRow = await db
      .select({ count: sql<number>`count(*)::int` })
      .from(follows)
      .where(eq(follows.followingUid, targetUid));

    return { following, followersCount: countRow[0]?.count ?? 0 };
  } catch (error) {
    if (error instanceof AppError) throw error;
    console.error('Database error in toggleFollowWriter:', error);
    throw new Error('Could not update follow status.', { cause: error });
  }
}

export async function upsertReadingProgress(
  userUid: string,
  publicationId: string,
  percent: number,
): Promise<{ percent: number }> {
  try {
    const clamped = Math.max(0, Math.min(100, Math.round(percent)));
    const existing = await db
      .select()
      .from(readingProgress)
      .where(
        and(
          eq(readingProgress.userUid, userUid),
          eq(readingProgress.publicationId, publicationId),
        ),
      )
      .limit(1);

    const nextPercent = Math.max(existing[0]?.percent ?? 0, clamped);
    await db
      .insert(readingProgress)
      .values({
        userUid,
        publicationId,
        percent: nextPercent,
        lastReadAt: new Date(),
      })
      .onConflictDoUpdate({
        target: [readingProgress.userUid, readingProgress.publicationId],
        set: {
          percent: nextPercent,
          lastReadAt: new Date(),
        },
      });

    return { percent: nextPercent };
  } catch (error) {
    console.error('Database error in upsertReadingProgress:', error);
    throw new Error('Could not save reading progress.', { cause: error });
  }
}

// Threaded publication comments live in ./socialRepository.ts

export async function getUserLibrary(userUid: string): Promise<{
  progress: ReadingProgress[];
  saved: Publication[];
  readingLists: ReadingList[];
  followedWriters: UserProfile[];
  followingIds: string[];
}> {
  try {
    const [progressRows, bookmarkRows, listRows, followRows] = await Promise.all([
      db
        .select()
        .from(readingProgress)
        .where(eq(readingProgress.userUid, userUid))
        .orderBy(desc(readingProgress.lastReadAt)),
      db
        .select()
        .from(bookmarks)
        .where(eq(bookmarks.userUid, userUid))
        .orderBy(desc(bookmarks.createdAt)),
      db
        .select()
        .from(readingLists)
        .where(eq(readingLists.ownerUid, userUid))
        .orderBy(desc(readingLists.updatedAt)),
      db
        .select({ followingUid: follows.followingUid })
        .from(follows)
        .where(eq(follows.followerUid, userUid)),
    ]);

    const listIds = listRows.map((l) => l.id);
    const listItemRows =
      listIds.length > 0
        ? await db
            .select()
            .from(readingListItems)
            .where(inArray(readingListItems.listId, listIds))
        : [];

    const allPubIds = Array.from(
      new Set([
        ...progressRows.map((r) => r.publicationId),
        ...bookmarkRows.map((r) => r.publicationId),
        ...listItemRows.map((r) => r.publicationId),
      ]),
    );

    const pubRows =
      allPubIds.length > 0
        ? await db.select().from(publications).where(inArray(publications.id, allPubIds))
        : [];
    const hydratedPubs = await hydratePublications(pubRows, userUid);
    const pubMap = new Map(hydratedPubs.map((p) => [p.id, p]));

    const progress: ReadingProgress[] = progressRows
      .map((r) => ({
        publicationId: r.publicationId,
        percent: r.percent,
        lastReadAt: formatRelativeTime(r.lastReadAt),
        publication: pubMap.get(r.publicationId),
      }))
      .filter((item) => Boolean(item.publication));

    const saved = bookmarkRows
      .map((b) => pubMap.get(b.publicationId))
      .filter((p): p is Publication => Boolean(p));

    const itemsByList = new Map<string, string[]>();
    for (const item of listItemRows) {
      const arr = itemsByList.get(item.listId) ?? [];
      arr.push(item.publicationId);
      itemsByList.set(item.listId, arr);
    }

    const hydratedLists: ReadingList[] = listRows.map((l) => {
      const ids = itemsByList.get(l.id) ?? [];
      return {
        id: l.id,
        title: l.title,
        description: l.description,
        ownerId: l.ownerUid,
        isPublic: l.isPublic,
        publicationIds: ids,
        publications: ids.map((id) => pubMap.get(id)).filter((p): p is Publication => Boolean(p)),
        updatedAt: formatDateLabel(l.updatedAt),
      };
    });

    const followingIds = followRows.map((f) => f.followingUid);
    const followedUserRows =
      followingIds.length > 0
        ? await db.select().from(users).where(inArray(users.uid, followingIds))
        : [];
    const { followers, following } = await getFollowCounts(followingIds);
    const followedWriters = followedUserRows.map((u) =>
      mapUserRow(u, userUid, followers.get(u.uid) ?? 0, following.get(u.uid) ?? 0),
    );

    return {
      progress,
      saved,
      readingLists: hydratedLists,
      followedWriters,
      followingIds,
    };
  } catch (error) {
    console.error('Database error in getUserLibrary:', error);
    throw new Error('Could not load library.', { cause: error });
  }
}

export async function listPublicReadingLists(viewerUid?: string): Promise<ReadingList[]> {
  try {
    const listRows = await db
      .select()
      .from(readingLists)
      .where(eq(readingLists.isPublic, true))
      .orderBy(desc(readingLists.updatedAt))
      .limit(12);

    if (listRows.length === 0) return [];
    const listIds = listRows.map((l) => l.id);
    const ownerUids = Array.from(new Set(listRows.map((l) => l.ownerUid)));

    const [itemRows, ownerRows] = await Promise.all([
      db.select().from(readingListItems).where(inArray(readingListItems.listId, listIds)),
      db.select().from(users).where(inArray(users.uid, ownerUids)),
    ]);

    const pubIds = Array.from(new Set(itemRows.map((i) => i.publicationId)));
    const pubRows =
      pubIds.length > 0
        ? await db.select().from(publications).where(inArray(publications.id, pubIds))
        : [];
    const hydratedPubs = await hydratePublications(pubRows, viewerUid);
    const pubMap = new Map(hydratedPubs.map((p) => [p.id, p]));
    const ownerMap = new Map(ownerRows.map((u) => [u.uid, mapUserRow(u, viewerUid, 0, 0)]));

    const itemsByList = new Map<string, string[]>();
    for (const item of itemRows) {
      const arr = itemsByList.get(item.listId) ?? [];
      arr.push(item.publicationId);
      itemsByList.set(item.listId, arr);
    }

    return listRows.map((l) => {
      const ids = itemsByList.get(l.id) ?? [];
      return {
        id: l.id,
        title: l.title,
        description: l.description,
        ownerId: l.ownerUid,
        owner: ownerMap.get(l.ownerUid),
        isPublic: l.isPublic,
        publicationIds: ids,
        publications: ids.map((id) => pubMap.get(id)).filter((p): p is Publication => Boolean(p)),
        updatedAt: formatDateLabel(l.updatedAt),
      };
    });
  } catch (error) {
    console.error('Database error in listPublicReadingLists:', error);
    throw new Error('Could not load reading lists.', { cause: error });
  }
}

export async function createReadingListRecord(
  ownerUid: string,
  title: string,
  description: string,
  isPublic: boolean,
): Promise<ReadingList> {
  try {
    const cleanedTitle = title.trim().slice(0, 80);
    if (!cleanedTitle) throw new AppError(400, 'Reading list title is required.');
    const id = `list-${crypto.randomUUID()}`;
    const inserted = await db
      .insert(readingLists)
      .values({
        id,
        ownerUid,
        title: cleanedTitle,
        description: description.trim().slice(0, 240),
        isPublic,
      })
      .returning();

    return {
      id: inserted[0].id,
      title: inserted[0].title,
      description: inserted[0].description,
      ownerId: ownerUid,
      isPublic: inserted[0].isPublic,
      publicationIds: [],
      publications: [],
      updatedAt: 'Just now',
    };
  } catch (error) {
    if (error instanceof AppError) throw error;
    console.error('Database error in createReadingListRecord:', error);
    throw new Error('Could not create reading list.', { cause: error });
  }
}

export async function toggleReadingListItemRecord(
  ownerUid: string,
  listId: string,
  publicationId: string,
): Promise<{ included: boolean }> {
  try {
    const list = await db
      .select({ id: readingLists.id, ownerUid: readingLists.ownerUid })
      .from(readingLists)
      .where(eq(readingLists.id, listId))
      .limit(1);
    if (list.length === 0 || list[0].ownerUid !== ownerUid) {
      throw new AppError(403, 'Reading list not found or access denied.');
    }

    const existing = await db
      .select()
      .from(readingListItems)
      .where(
        and(
          eq(readingListItems.listId, listId),
          eq(readingListItems.publicationId, publicationId),
        ),
      )
      .limit(1);

    if (existing.length > 0) {
      await db
        .delete(readingListItems)
        .where(
          and(
            eq(readingListItems.listId, listId),
            eq(readingListItems.publicationId, publicationId),
          ),
        );
      await db
        .update(readingLists)
        .set({ updatedAt: new Date() })
        .where(eq(readingLists.id, listId));
      return { included: false };
    }

    await db.insert(readingListItems).values({ listId, publicationId });
    await db
      .update(readingLists)
      .set({ updatedAt: new Date() })
      .where(eq(readingLists.id, listId));
    return { included: true };
  } catch (error) {
    if (error instanceof AppError) throw error;
    console.error('Database error in toggleReadingListItemRecord:', error);
    throw new Error('Could not update reading list.', { cause: error });
  }
}

export async function getUserNotifications(recipientUid: string): Promise<NotificationItem[]> {
  try {
    const rows = await db
      .select()
      .from(notifications)
      .where(eq(notifications.recipientUid, recipientUid))
      .orderBy(desc(notifications.createdAt))
      .limit(40);

    if (rows.length === 0) return [];
    const actorUids = Array.from(new Set(rows.map((r) => r.actorUid)));
    const pubIds = Array.from(
      new Set(rows.map((r) => r.publicationId).filter((id): id is string => Boolean(id))),
    );

    const [actorRows, pubRows] = await Promise.all([
      db.select().from(users).where(inArray(users.uid, actorUids)),
      pubIds.length > 0
        ? db
            .select({ id: publications.id, slug: publications.slug })
            .from(publications)
            .where(inArray(publications.id, pubIds))
        : Promise.resolve([]),
    ]);

    const actorMap = new Map(actorRows.map((u) => [u.uid, mapUserRow(u, recipientUid, 0, 0)]));
    const slugMap = new Map(pubRows.map((p) => [p.id, p.slug]));

    return rows.map((r) => ({
      id: r.id,
      type: (r.type as NotificationItem['type']) || 'like',
      actorId: r.actorUid,
      actor: actorMap.get(r.actorUid),
      publicationId: r.publicationId,
      publicationSlug: r.publicationId ? slugMap.get(r.publicationId) ?? null : null,
      communityPostId: r.communityPostId,
      commentId: r.commentId,
      message: r.message,
      createdAt: formatRelativeTime(r.createdAt),
      read: r.read,
    }));
  } catch (error) {
    console.error('Database error in getUserNotifications:', error);
    throw new Error('Could not load notifications.', { cause: error });
  }
}

export async function markNotificationReadRecord(
  recipientUid: string,
  notificationId?: string,
): Promise<void> {
  try {
    if (notificationId) {
      await db
        .update(notifications)
        .set({ read: true })
        .where(
          and(
            eq(notifications.id, notificationId),
            eq(notifications.recipientUid, recipientUid),
          ),
        );
    } else {
      await db
        .update(notifications)
        .set({ read: true })
        .where(eq(notifications.recipientUid, recipientUid));
    }
  } catch (error) {
    console.error('Database error in markNotificationReadRecord:', error);
    throw new Error('Could not update notification.', { cause: error });
  }
}

export async function saveMediaAssetRecord(
  ownerUid: string,
  dataUrl: string,
): Promise<{ id: string; url: string }> {
  try {
    const match = /^data:(image\/(?:jpeg|png|webp|gif));base64,([A-Za-z0-9+/=]+)$/.exec(
      dataUrl.trim(),
    );
    if (!match) {
      throw new AppError(400, 'Please upload a valid JPEG, PNG, WebP, or GIF image.');
    }
    const mimeType = match[1];
    const dataBase64 = match[2];
    if (!ALLOWED_MIME_TYPES.has(mimeType)) {
      throw new AppError(400, 'Unsupported image format.');
    }

    const byteSize = Buffer.byteLength(dataBase64, 'base64');
    if (byteSize === 0 || byteSize > MAX_MEDIA_BYTES) {
      throw new AppError(413, 'Image must be smaller than 2 MB.');
    }

    const id = `img-${crypto.randomUUID()}`;
    await db.insert(mediaAssets).values({
      id,
      ownerUid,
      mimeType,
      byteSize,
      dataBase64,
    });

    return { id, url: `/api/media/${id}` };
  } catch (error) {
    if (error instanceof AppError) throw error;
    console.error('Database error in saveMediaAssetRecord:', error);
    throw new Error('Could not store uploaded image.', { cause: error });
  }
}

export async function getMediaAssetRecord(
  id: string,
): Promise<{ mimeType: string; buffer: Buffer } | null> {
  try {
    const rows = await db
      .select()
      .from(mediaAssets)
      .where(eq(mediaAssets.id, id))
      .limit(1);
    if (rows.length === 0) return null;
    return {
      mimeType: rows[0].mimeType,
      buffer: Buffer.from(rows[0].dataBase64, 'base64'),
    };
  } catch (error) {
    console.error('Database error in getMediaAssetRecord:', error);
    throw new Error('Could not read media asset.', { cause: error });
  }
}
