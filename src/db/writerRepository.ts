import { and, asc, desc, eq, inArray } from 'drizzle-orm';
import { db } from './index.ts';
import {
  comments,
  notifications,
  publications,
  users,
} from './schema.ts';
import {
  AppError,
  formatRelativeTime,
  getFollowCounts,
  mapUserRow,
} from './shared.ts';
import { hydratePublications, listWriters, updateUserProfile } from './repository.ts';
import { formatMoneyMinor, normalizeUserRole } from '../types/domain.ts';
import type {
  BookState,
  OnboardingIntent,
  Publication,
  PublicationFormat,
  PublicationStatus,
  UserProfile,
  WorkspaceMode,
  WriterAnalyticsData,
  WriterBookWithChapters,
  WriterOverviewData,
  WriterOverviewInteraction,
} from '../types/domain.ts';
import { getMarketByCurrencyOrCountry } from './monetizationRepository.ts';

function tokenizeInterests(items: string[]): { exact: Set<string>; tokens: Set<string> } {
  const exact = new Set(items.map((i) => i.trim().toLowerCase()).filter(Boolean));
  const tokens = new Set<string>();
  for (const item of items) {
    for (const part of item.toLowerCase().split(/[^a-z0-9]+/)) {
      if (part.length >= 3 && part !== 'and') {
        tokens.add(part);
      }
    }
  }
  return { exact, tokens };
}

function scoreOverlap(candidates: string[], exact: Set<string>, tokens: Set<string>): number {
  let score = 0;
  for (const c of candidates) {
    const lower = c.toLowerCase();
    if (exact.has(lower)) {
      score += 3;
    } else {
      const parts = lower.split(/[^a-z0-9]+/).filter((t) => t.length >= 3);
      if (parts.some((p) => tokens.has(p))) {
        score += 1.5;
      }
    }
  }
  return score;
}

export async function checkUsernameAvailability(
  rawHandle: string,
  viewerUid?: string,
): Promise<{
  available: boolean;
  normalized: string;
  reason?: string;
}> {
  const normalized = rawHandle.trim().toLowerCase().replace(/^@/, '');
  if (!normalized) {
    return { available: false, normalized, reason: 'Please enter a username.' };
  }
  if (normalized.length < 3 || normalized.length > 28) {
    return {
      available: false,
      normalized,
      reason: 'Username must be between 3 and 28 characters.',
    };
  }
  if (!/^[a-z0-9_]+$/.test(normalized)) {
    return {
      available: false,
      normalized,
      reason: 'Use only lowercase letters, numbers, and underscores.',
    };
  }
  const reserved = new Set([
    'admin',
    'api',
    'auth',
    'community',
    'discover',
    'explore',
    'following',
    'library',
    'list',
    'notifications',
    'onboarding',
    'profile',
    'read',
    'search',
    'settings',
    'write',
    'writer',
  ]);
  if (reserved.has(normalized)) {
    return { available: false, normalized, reason: 'That username is reserved.' };
  }

  const existing = await db
    .select({ uid: users.uid })
    .from(users)
    .where(eq(users.handle, normalized))
    .limit(1);

  if (existing.length > 0 && existing[0].uid !== viewerUid) {
    return { available: false, normalized, reason: 'That username is already taken.' };
  }
  return { available: true, normalized };
}

export async function updateOnboardingStateRecord(
  uid: string,
  payload: {
    step?: number;
    completed?: boolean;
    intent?: OnboardingIntent | null;
    preferredWorkspace?: WorkspaceMode;
    lastWorkspace?: WorkspaceMode;
    displayName?: string;
    handle?: string;
    bio?: string;
    location?: string;
    avatarUrl?: string | null;
    externalLinks?: { label: string; url: string }[];
    readingInterests?: string[];
    genres?: string[];
  },
): Promise<UserProfile> {
  try {
    // First apply any profile fields through the validated profile updater
    const hasProfileFields =
      payload.displayName !== undefined ||
      payload.handle !== undefined ||
      payload.bio !== undefined ||
      payload.location !== undefined ||
      payload.avatarUrl !== undefined ||
      payload.externalLinks !== undefined ||
      payload.readingInterests !== undefined ||
      payload.genres !== undefined;

    if (hasProfileFields) {
      await updateUserProfile(uid, {
        displayName: payload.displayName,
        handle: payload.handle,
        bio: payload.bio,
        location: payload.location,
        avatarUrl: payload.avatarUrl,
        externalLinks: payload.externalLinks,
        readingInterests: payload.readingInterests,
        genres: payload.genres,
      });
    }

    const updateSet: Record<string, unknown> = { updatedAt: new Date() };

    if (typeof payload.step === 'number' && Number.isFinite(payload.step)) {
      updateSet.onboardingStep = Math.max(1, Math.min(6, Math.floor(payload.step)));
    }

    if (
      payload.intent === 'reading' ||
      payload.intent === 'writing' ||
      payload.intent === 'both'
    ) {
      updateSet.onboardingIntent = payload.intent;
      if (!payload.preferredWorkspace) {
        updateSet.preferredWorkspace = payload.intent === 'writing' ? 'writer' : 'reader';
      }
      if (!payload.lastWorkspace) {
        updateSet.lastWorkspace = payload.intent === 'writing' ? 'writer' : 'reader';
      }
      // Safely promote ordinary 'reader' accounts to 'writer' when writing intent is selected; never touch admin/super_admin.
      if (payload.intent === 'writing' || payload.intent === 'both') {
        const currentRows = await db
          .select({ role: users.role })
          .from(users)
          .where(eq(users.uid, uid))
          .limit(1);
        if (currentRows[0] && normalizeUserRole(currentRows[0].role) === 'reader') {
          updateSet.role = 'writer';
        }
      }
    }

    if (payload.preferredWorkspace === 'reader' || payload.preferredWorkspace === 'writer') {
      updateSet.preferredWorkspace = payload.preferredWorkspace;
    }

    if (payload.lastWorkspace === 'reader' || payload.lastWorkspace === 'writer') {
      updateSet.lastWorkspace = payload.lastWorkspace;
    }

    if (typeof payload.completed === 'boolean') {
      updateSet.onboardingCompleted = payload.completed;
      if (payload.completed) {
        updateSet.onboardingStep = 6;
      }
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
    console.error('Database error in updateOnboardingStateRecord:', error);
    throw new Error('Could not save onboarding progress.', { cause: error });
  }
}

export async function updateWorkspacePreferenceRecord(
  uid: string,
  payload: {
    lastWorkspace?: WorkspaceMode;
    preferredWorkspace?: WorkspaceMode;
  },
): Promise<UserProfile> {
  const updateSet: Record<string, unknown> = { updatedAt: new Date() };
  if (payload.lastWorkspace === 'reader' || payload.lastWorkspace === 'writer') {
    updateSet.lastWorkspace = payload.lastWorkspace;
  }
  if (payload.preferredWorkspace === 'reader' || payload.preferredWorkspace === 'writer') {
    updateSet.preferredWorkspace = payload.preferredWorkspace;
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
}

export async function getOnboardingRecommendations(params: {
  interests: string[];
  viewerUid?: string;
  offset?: number;
  limit?: number;
}): Promise<{
  writers: UserProfile[];
  publications: Publication[];
  hasMoreWriters: boolean;
  hasMorePublications: boolean;
}> {
  try {
    const offset = Math.max(0, Math.floor(params.offset ?? 0));
    const limit = Math.max(2, Math.min(12, Math.floor(params.limit ?? 4)));
    const { exact, tokens } = tokenizeInterests(params.interests);

    const [allWriters, pubRows] = await Promise.all([
      listWriters(params.viewerUid),
      db
        .select()
        .from(publications)
        .where(eq(publications.status, 'published'))
        .orderBy(desc(publications.publishedAt), desc(publications.createdAt))
        .limit(80),
    ]);

    const candidateWriters = allWriters.filter((w) => w.id !== params.viewerUid);
    const rankedWriters = [...candidateWriters].sort((a, b) => {
      const scoreA =
        scoreOverlap([...a.genres, ...a.readingInterests], exact, tokens) * 10 +
        Math.min(a.followersCount, 20);
      const scoreB =
        scoreOverlap([...b.genres, ...b.readingInterests], exact, tokens) * 10 +
        Math.min(b.followersCount, 20);
      return scoreB - scoreA;
    });

    const hydratedPubs = (await hydratePublications(pubRows, params.viewerUid)).filter(
      (p) => p.format !== 'chapter' && p.authorId !== params.viewerUid,
    );
    const rankedPubs = [...hydratedPubs].sort((a, b) => {
      const scoreA =
        scoreOverlap([...a.genres, ...a.tags, a.format], exact, tokens) * 12 +
        a.likesCount * 2 +
        Math.min(a.viewsCount / 50, 15);
      const scoreB =
        scoreOverlap([...b.genres, ...b.tags, b.format], exact, tokens) * 12 +
        b.likesCount * 2 +
        Math.min(b.viewsCount / 50, 15);
      return scoreB - scoreA;
    });

    const writersSlice = rankedWriters.slice(offset, offset + limit);
    const pubsSlice = rankedPubs.slice(offset, offset + limit);

    return {
      writers: writersSlice,
      publications: pubsSlice,
      hasMoreWriters: offset + limit < rankedWriters.length,
      hasMorePublications: offset + limit < rankedPubs.length,
    };
  } catch (error) {
    console.error('Database error in getOnboardingRecommendations:', error);
    throw new Error('Could not load recommendations.', { cause: error });
  }
}

export async function getWriterOverviewRecord(authorUid: string): Promise<WriterOverviewData> {
  try {
    const [ownPubRows, followCounts, recentNotifRows] = await Promise.all([
      db
        .select()
        .from(publications)
        .where(eq(publications.authorUid, authorUid))
        .orderBy(desc(publications.updatedAt)),
      getFollowCounts([authorUid]),
      db
        .select()
        .from(notifications)
        .where(eq(notifications.recipientUid, authorUid))
        .orderBy(desc(notifications.createdAt))
        .limit(12),
    ]);

    const hydrated = await hydratePublications(ownPubRows, authorUid);
    const pubIds = hydrated.map((p) => p.id);
    const pubMap = new Map(hydrated.map((p) => [p.id, p]));

    const recentCommentRows =
      pubIds.length > 0
        ? await db
            .select()
            .from(comments)
            .where(inArray(comments.publicationId, pubIds))
            .orderBy(desc(comments.createdAt))
            .limit(8)
        : [];

    const actorUids = Array.from(
      new Set([
        ...recentCommentRows.map((c) => c.authorUid),
        ...recentNotifRows.map((n) => n.actorUid),
      ]),
    );

    const actorRows =
      actorUids.length > 0
        ? await db.select().from(users).where(inArray(users.uid, actorUids))
        : [];
    const actorCounts = await getFollowCounts(actorUids);
    const actorMap = new Map(
      actorRows.map((u) => [
        u.uid,
        mapUserRow(
          u,
          authorUid,
          actorCounts.followers.get(u.uid) ?? 0,
          actorCounts.following.get(u.uid) ?? 0,
        ),
      ]),
    );

    const interactions: (WriterOverviewInteraction & { sortTs: number })[] = [];

    for (const c of recentCommentRows) {
      if (c.authorUid === authorUid) continue;
      const pub = pubMap.get(c.publicationId);
      interactions.push({
        id: `comment-${c.id}`,
        kind: 'comment',
        actor: actorMap.get(c.authorUid),
        publicationId: c.publicationId,
        publicationTitle: pub?.title ?? null,
        publicationSlug: pub?.slug ?? null,
        body: c.body,
        createdAt: formatRelativeTime(c.createdAt),
        sortTs: c.createdAt.getTime(),
      });
    }

    for (const n of recentNotifRows) {
      if (n.type !== 'like' && n.type !== 'follow' && n.type !== 'purchase') continue;
      const pub = n.publicationId ? pubMap.get(n.publicationId) : undefined;
      interactions.push({
        id: `notif-${n.id}`,
        kind: n.type === 'like' ? 'like' : n.type === 'purchase' ? 'purchase' : 'follow',
        actor: actorMap.get(n.actorUid),
        publicationId: n.publicationId,
        publicationTitle: pub?.title ?? null,
        publicationSlug: pub?.slug ?? null,
        body: n.message,
        createdAt: formatRelativeTime(n.createdAt),
        sortTs: n.createdAt.getTime(),
      });
    }

    interactions.sort((a, b) => b.sortTs - a.sortTs);

    const topLevelWorks = hydrated.filter((p) => p.format !== 'chapter');
    const summary = {
      totalPublications: topLevelWorks.length,
      publishedCount: topLevelWorks.filter(
        (p) => p.status === 'published' || (p.format === 'book' && (p.publishedChaptersCount ?? 0) > 0),
      ).length,
      paidCount: hydrated.filter((p) => p.accessTier === 'paid').length,
      draftCount: hydrated.filter((p) => p.status === 'draft').length,
      archivedCount: hydrated.filter((p) => p.status === 'archived').length,
      unlistedCount: hydrated.filter((p) => p.status === 'unlisted').length,
      booksCount: topLevelWorks.filter((p) => p.format === 'book').length,
      followersCount: followCounts.followers.get(authorUid) ?? 0,
      totalViews: hydrated.reduce((sum, p) => sum + p.viewsCount, 0),
      totalLikes: hydrated.reduce((sum, p) => sum + p.likesCount, 0),
      totalComments: hydrated.reduce((sum, p) => sum + p.commentsCount, 0),
      totalBookmarks: hydrated.reduce((sum, p) => sum + p.bookmarksCount, 0),
      totalWords: hydrated.reduce((sum, p) => sum + p.wordCount, 0),
    };

    const topPublications = [...topLevelWorks]
      .filter(
        (p) => p.status === 'published' || (p.format === 'book' && (p.publishedChaptersCount ?? 0) > 0),
      )
      .sort((a, b) => b.viewsCount + b.likesCount * 8 - (a.viewsCount + a.likesCount * 8))
      .slice(0, 5);

    return {
      summary,
      recentPublications: topLevelWorks.slice(0, 6),
      topPublications,
      recentInteractions: interactions.slice(0, 8).map(({ sortTs: _s, ...rest }) => rest),
    };
  } catch (error) {
    console.error('Database error in getWriterOverviewRecord:', error);
    throw new Error('Could not load writer overview.', { cause: error });
  }
}

export async function getWriterBooksRecord(authorUid: string): Promise<WriterBookWithChapters[]> {
  try {
    const ownRows = await db
      .select()
      .from(publications)
      .where(eq(publications.authorUid, authorUid))
      .orderBy(asc(publications.chapterNumber), asc(publications.createdAt));

    const updatedMsById = new Map(ownRows.map((r) => [r.id, r.updatedAt.getTime()]));
    const createdMsById = new Map(ownRows.map((r) => [r.id, r.createdAt.getTime()]));
    const hydrated = await hydratePublications(ownRows, authorUid);

    const books = hydrated
      .filter((p) => p.format === 'book' || p.format === 'series')
      .sort((a, b) => (updatedMsById.get(b.id) ?? 0) - (updatedMsById.get(a.id) ?? 0));

    const chaptersByBook = new Map<string, Publication[]>();
    for (const p of hydrated) {
      if (p.format === 'chapter' && p.parentBookId) {
        const list = chaptersByBook.get(p.parentBookId) ?? [];
        list.push(p);
        chaptersByBook.set(p.parentBookId, list);
      }
    }

    return books.map((book) => ({
      book,
      chapters: (chaptersByBook.get(book.id) ?? []).sort(
        (a, b) =>
          (a.chapterNumber ?? 999) - (b.chapterNumber ?? 999) ||
          (createdMsById.get(a.id) ?? 0) - (createdMsById.get(b.id) ?? 0),
      ),
    }));
  } catch (error) {
    console.error('Database error in getWriterBooksRecord:', error);
    throw new Error('Could not load books and chapters.', { cause: error });
  }
}

export async function reorderBookChaptersRecord(
  authorUid: string,
  bookId: string,
  orderedChapterIds: string[],
): Promise<Publication[]> {
  try {
    const bookRows = await db
      .select({ id: publications.id, authorUid: publications.authorUid })
      .from(publications)
      .where(eq(publications.id, bookId))
      .limit(1);

    if (bookRows.length === 0) throw new AppError(404, 'Book not found.');
    if (bookRows[0].authorUid !== authorUid) {
      throw new AppError(403, 'You can only reorder chapters for your own books.');
    }

    const existingChapters = await db
      .select()
      .from(publications)
      .where(
        and(eq(publications.parentBookId, bookId), eq(publications.authorUid, authorUid)),
      );

    const existingIds = new Set(existingChapters.map((c) => c.id));
    const uniqueOrder = orderedChapterIds.filter((id) => existingIds.has(id));
    for (const c of existingChapters) {
      if (!uniqueOrder.includes(c.id)) uniqueOrder.push(c.id);
    }

    await Promise.all(
      uniqueOrder.map((chapterId, idx) =>
        db
          .update(publications)
          .set({ chapterNumber: idx + 1, updatedAt: new Date() })
          .where(
            and(
              eq(publications.id, chapterId),
              eq(publications.authorUid, authorUid),
              eq(publications.parentBookId, bookId),
            ),
          ),
      ),
    );

    const updatedChapters = await db
      .select()
      .from(publications)
      .where(
        and(eq(publications.parentBookId, bookId), eq(publications.authorUid, authorUid)),
      )
      .orderBy(asc(publications.chapterNumber));

    return hydratePublications(updatedChapters, authorUid);
  } catch (error) {
    if (error instanceof AppError) throw error;
    console.error('Database error in reorderBookChaptersRecord:', error);
    throw new Error('Could not reorder chapters.', { cause: error });
  }
}

export async function quickUpdatePublicationRecord(
  authorUid: string,
  publicationId: string,
  patch: {
    status?: PublicationStatus;
    accessTier?: 'free' | 'paid';
    priceMinor?: number | null;
    currency?: string | null;
    freePreviewPercent?: number;
    bookState?: BookState | null;
    chapterNumber?: number | null;
  },
): Promise<Publication> {
  try {
    const existing = await db
      .select()
      .from(publications)
      .where(eq(publications.id, publicationId))
      .limit(1);
    if (existing.length === 0) throw new AppError(404, 'Publication not found.');
    if (existing[0].authorUid !== authorUid) {
      throw new AppError(403, 'You can only modify your own publications.');
    }

    const validStatuses = new Set<PublicationStatus>([
      'draft',
      'published',
      'archived',
      'unlisted',
    ]);
    const updateSet: Record<string, unknown> = { updatedAt: new Date() };

    if (patch.status && validStatuses.has(patch.status)) {
      updateSet.status = patch.status;
      if (patch.status === 'published' && !existing[0].publishedAt) {
        updateSet.publishedAt = new Date();
      }
    }
    if (patch.accessTier === 'free') {
      updateSet.accessTier = 'free';
      updateSet.priceMinor = null;
      updateSet.currency = null;
      updateSet.priceLabel = null;
    } else if (patch.accessTier === 'paid' || patch.priceMinor !== undefined || patch.currency !== undefined) {
      const targetTier = patch.accessTier ?? existing[0].accessTier;
      if (targetTier === 'paid') {
        const curr = String(patch.currency ?? existing[0].currency ?? 'NGN').trim().toUpperCase();
        const market = await getMarketByCurrencyOrCountry(curr);
        if (!market) {
          throw new AppError(400, `Unsupported currency "${curr}".`);
        }
        if (!market.enabled || market.providerAvailability === 'requires_additional_provider' || market.providerCode === 'unassigned') {
          throw new AppError(
            400,
            `Paid pricing in ${market.countryName} (${market.currency}) is unavailable until an additional payment provider is configured.`,
          );
        }
        const price =
          patch.priceMinor !== undefined && patch.priceMinor !== null
            ? Math.round(Number(patch.priceMinor))
            : existing[0].priceMinor ?? market.minTransactionMinor;
        if (price < market.minTransactionMinor || price > market.maxTransactionMinor) {
          throw new AppError(
            400,
            `Price for ${market.countryName} must be between ${formatMoneyMinor(market.minTransactionMinor, market.currency, market.minorUnits)} and ${formatMoneyMinor(market.maxTransactionMinor, market.currency, market.minorUnits)}.`,
          );
        }
        updateSet.accessTier = 'paid';
        updateSet.currency = market.currency;
        updateSet.priceMinor = price;
        updateSet.priceLabel = formatMoneyMinor(price, market.currency, market.minorUnits);
      }
    }
    if (typeof patch.freePreviewPercent === 'number' && Number.isFinite(patch.freePreviewPercent)) {
      updateSet.freePreviewPercent = Math.max(10, Math.min(60, Math.round(patch.freePreviewPercent)));
    }
    if (
      (patch.bookState === 'ongoing' || patch.bookState === 'completed') &&
      (existing[0].format === 'book' || existing[0].format === 'series')
    ) {
      updateSet.bookState = patch.bookState;
    }
    if (
      typeof patch.chapterNumber === 'number' &&
      Number.isFinite(patch.chapterNumber) &&
      existing[0].format === 'chapter'
    ) {
      updateSet.chapterNumber = Math.max(1, Math.floor(patch.chapterNumber));
    }

    const updated = await db
      .update(publications)
      .set(updateSet)
      .where(and(eq(publications.id, publicationId), eq(publications.authorUid, authorUid)))
      .returning();

    const [hydrated] = await hydratePublications(updated, authorUid);
    return hydrated;
  } catch (error) {
    if (error instanceof AppError) throw error;
    console.error('Database error in quickUpdatePublicationRecord:', error);
    throw new Error('Could not update publication.', { cause: error });
  }
}

export async function getWriterAnalyticsRecord(
  authorUid: string,
  focusPublicationId?: string,
): Promise<WriterAnalyticsData> {
  try {
    const [ownRows, followCounts] = await Promise.all([
      db
        .select()
        .from(publications)
        .where(eq(publications.authorUid, authorUid))
        .orderBy(desc(publications.viewsCount), desc(publications.updatedAt)),
      getFollowCounts([authorUid]),
    ]);

    const hydrated = await hydratePublications(ownRows, authorUid);

    const totalViews = hydrated.reduce((s, p) => s + p.viewsCount, 0);
    const totalLikes = hydrated.reduce((s, p) => s + p.likesCount, 0);
    const totalComments = hydrated.reduce((s, p) => s + p.commentsCount, 0);
    const totalBookmarks = hydrated.reduce((s, p) => s + p.bookmarksCount, 0);
    const publishedCount = hydrated.filter((p) => p.status === 'published').length;
    const engagementRate =
      totalViews > 0
        ? Math.round(((totalLikes + totalComments + totalBookmarks) / totalViews) * 1000) / 10
        : 0;

    const formatMap = new Map<
      PublicationFormat,
      { format: PublicationFormat; count: number; views: number; likes: number }
    >();
    for (const p of hydrated) {
      const bucketFormat: PublicationFormat = p.format === 'chapter' ? 'book' : p.format;
      const entry = formatMap.get(bucketFormat) ?? {
        format: bucketFormat,
        count: 0,
        views: 0,
        likes: 0,
      };
      if (p.format !== 'chapter') {
        entry.count += 1;
      }
      entry.views += p.viewsCount;
      entry.likes += p.likesCount;
      formatMap.set(bucketFormat, entry);
    }

    const focusedPublication = focusPublicationId
      ? hydrated.find((p) => p.id === focusPublicationId || p.slug === focusPublicationId) ?? null
      : null;

    return {
      summary: {
        totalViews,
        totalLikes,
        totalComments,
        totalBookmarks,
        followersCount: followCounts.followers.get(authorUid) ?? 0,
        publishedCount,
        engagementRate,
      },
      byFormat: Array.from(formatMap.values()).sort((a, b) => b.views - a.views),
      publications: hydrated,
      focusedPublication,
    };
  } catch (error) {
    console.error('Database error in getWriterAnalyticsRecord:', error);
    throw new Error('Could not load writer analytics.', { cause: error });
  }
}
