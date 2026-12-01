import crypto from 'crypto';
import { and, asc, desc, eq, gte, inArray, ne, or, sql } from 'drizzle-orm';
import { db } from './index.ts';
import {
  bookmarks,
  collectionFollows,
  collectionPublications,
  comments,
  contentEntitlements,
  curatedCollections,
  discoveryEvents,
  discoveryRankingConfigs,
  follows,
  publicationLikes,
  publicationReviews,
  publications,
  purchases,
  readingListFollows,
  readingListItems,
  readingLists,
  readingProgress,
  reviewHelpfulVotes,
  reviewReports,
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
import { hydratePublications } from './repository.ts';
import { createNotificationIfAllowed } from './socialRepository.ts';
import { PUBLICATION_LANGUAGES } from '../types/domain.ts';
import type {
  AdminDiscoveryAnalyticsData,
  AdvancedSearchResponse,
  CoverTheme,
  CuratedCollectionDetail,
  CuratedCollectionItem,
  DiscoveryGenreSummary,
  DiscoveryRankingConfigItem,
  DiscoverySectionId,
  DiscoveryTopicSummary,
  NewVoiceItem,
  Publication,
  PublicationFormat,
  PublicationReviewItem,
  PublicationReviewsSummary,
  ReaderPublicExtras,
  ReadingList,
  ReadingRecommendationsBundle,
  ReviewReportItem,
  SimilarReaderItem,
  TrendingWindow,
  TrendingWriterItem,
  UserProfile,
} from '../types/domain.ts';

const DEFAULT_CONFIG_ID = 'disc-cfg-default';

const VALID_EVENT_TYPES = new Set([
  'impression',
  'open',
  'read_start',
  'read_complete',
  'search',
  'search_click',
  'rec_click',
  'collection_view',
  'list_view',
]);

const VALID_COLLECTION_STATUSES = new Set(['draft', 'scheduled', 'published', 'archived']);
const VALID_REVIEW_STATUSES = new Set(['published', 'hidden', 'removed']);
const VALID_REPORT_STATUSES = new Set(['open', 'reviewing', 'resolved', 'dismissed']);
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

function slugify(input: string): string {
  const base = input
    .toLowerCase()
    .replace(/[^a-z0-9\s-]/g, '')
    .trim()
    .replace(/\s+/g, '-')
    .replace(/-+/g, '-')
    .slice(0, 64);
  return base || `collection-${crypto.randomBytes(3).toString('hex')}`;
}

function getWindowStart(window: TrendingWindow): Date | null {
  const now = Date.now();
  switch (window) {
    case 'daily':
      return new Date(now - 24 * 60 * 60 * 1000);
    case 'weekly':
      return new Date(now - 7 * 24 * 60 * 60 * 1000);
    case 'monthly':
      return new Date(now - 30 * 24 * 60 * 60 * 1000);
    case 'all_time':
      return null;
  }
}

function hourlyBucket(date = new Date()): string {
  return `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, '0')}-${String(
    date.getUTCDate(),
  ).padStart(2, '0')}-${String(date.getUTCHours()).padStart(2, '0')}`;
}

function hashSessionKey(raw: string): string {
  return crypto.createHash('sha256').update(raw).digest('hex').slice(0, 24);
}

// ============================================================================
// 1. Default Ranking Config & Initialization
// ============================================================================

export async function ensureDiscoveryDefaults(): Promise<void> {
  try {
    const existing = await db
      .select({ id: discoveryRankingConfigs.id })
      .from(discoveryRankingConfigs)
      .where(eq(discoveryRankingConfigs.id, DEFAULT_CONFIG_ID))
      .limit(1);
    if (existing.length === 0) {
      await db
        .insert(discoveryRankingConfigs)
        .values({
          id: DEFAULT_CONFIG_ID,
          name: 'Default Discovery & Ranking Weights',
          recInterestWeight: 30,
          recFollowWeight: 22,
          recCoEngagementWeight: 20,
          recTrendingWeight: 18,
          recFreshnessWeight: 10,
          explorationRatioPct: 25,
          trendCompletionWeight: 35,
          trendEngagementWeight: 30,
          trendBookmarkWeight: 20,
          trendReviewWeight: 15,
          newVoiceMaxFollowers: 500,
          newVoiceWindowDays: 90,
          isActive: true,
        })
        .onConflictDoNothing();
    }

    // Seed initial Curated Editorial Collections when the table is empty
    const existingCols = await db
      .select({ id: curatedCollections.id })
      .from(curatedCollections)
      .limit(1);

    if (existingCols.length === 0) {
      const existingPubRows = await db
        .select({
          id: publications.id,
          authorUid: publications.authorUid,
        })
        .from(publications)
        .where(eq(publications.status, 'published'));
      const pubIds = new Set(existingPubRows.map((p) => p.id));

      const starterCollections = [
        {
          id: 'col-urban-memory',
          slug: 'architecture-and-urban-memory',
          title: 'Architecture & Urban Memory',
          description:
            'Essays and books examining how West African courtyards, coastal railways, and living neighborhoods hold climate, sound, and civic memory.',
          coverTheme: 'teal',
          themeTag: 'Cities & Place',
          genres: ['Architecture & Cities', 'Essays & Culture', 'Transit & Place'],
          isFeatured: true,
          sortOrder: 0,
          items: [
            {
              publicationId: 'pub-lagos-courtyards',
              curatorNote: 'An essential architectural portrait of breeze-blocks, shade, and acoustic refuge.',
            },
            {
              publicationId: 'pub-cities-book',
              curatorNote: 'A landmark book-length meditation on memory written into streets and transit lines.',
            },
            {
              publicationId: 'pub-sekondi-rail',
              curatorNote: 'Lyrical travelogue along the historic coastal rail corridor.',
            },
          ],
        },
        {
          id: 'col-serialized-and-verse',
          slug: 'coastal-fiction-and-new-verse',
          title: 'Coastal Fiction & Contemporary Verse',
          description:
            'Immersive literary fiction, maritime mysteries, and rain-soaked poetry collections from voices shaping contemporary literature.',
          coverTheme: 'moss',
          themeTag: 'Fiction & Poetry',
          genres: ['Literary Fiction', 'Poetry', 'Speculative Fiction'],
          isFeatured: true,
          sortOrder: 1,
          items: [
            {
              publicationId: 'pub-salt-meridian-book',
              curatorNote: 'Atmospheric maritime fiction unfolding chapter by chapter.',
            },
            {
              publicationId: 'pub-electric-rain',
              curatorNote: 'Tactile, rhythmic poetry anchored in monsoon weather and tin roofs.',
            },
          ],
        },
        {
          id: 'col-independent-letters',
          slug: 'the-independent-publishing-desk',
          title: 'The Independent Publishing Desk',
          description:
            'Field notes on small presses, slow literary ecosystems, and writing for attentive communities rather than feeds.',
          coverTheme: 'amber',
          themeTag: 'Craft & Publishing',
          genres: ['Independent Publishing', 'Personal Essays', 'Essays & Culture'],
          isFeatured: false,
          sortOrder: 2,
          items: [
            {
              publicationId: 'pub-small-presses',
              curatorNote: 'How resilient independent literary networks sustain readers and editors.',
            },
            {
              publicationId: 'pub-ten-readers',
              curatorNote: 'A manifesto for intimate, durable writing over viral metrics.',
            },
          ],
        },
      ];

      const now = new Date();
      for (const col of starterCollections) {
        await db
          .insert(curatedCollections)
          .values({
            id: col.id,
            slug: col.slug,
            title: col.title,
            description: col.description,
            coverTheme: col.coverTheme,
            themeTag: col.themeTag,
            genres: col.genres,
            status: 'published',
            isFeatured: col.isFeatured,
            publishAt: now,
            sortOrder: col.sortOrder,
            createdAt: now,
            updatedAt: now,
          })
          .onConflictDoNothing();

        let pos = 0;
        for (const item of col.items) {
          if (!pubIds.has(item.publicationId)) continue;
          await db
            .insert(collectionPublications)
            .values({
              collectionId: col.id,
              publicationId: item.publicationId,
              position: pos++,
              curatorNote: item.curatorNote,
              addedAt: now,
            })
            .onConflictDoNothing();
        }
      }

      // Mark 2 additional strong works as Editor's Picks if currently <= 1
      const currentPicks = await db
        .select({ id: publications.id })
        .from(publications)
        .where(eq(publications.isEditorPick, true));
      if (currentPicks.length <= 1) {
        const pickCandidates = ['pub-lagos-courtyards', 'pub-salt-meridian-book', 'pub-electric-rain'].filter(
          (id) => pubIds.has(id),
        );
        if (pickCandidates.length > 0) {
          await db
            .update(publications)
            .set({ isEditorPick: true })
            .where(inArray(publications.id, pickCandidates));
        }
      }
    }

    // Seed initial Reader Reviews when publication_reviews is empty
    const existingReviews = await db
      .select({ id: publicationReviews.id })
      .from(publicationReviews)
      .limit(1);
    if (existingReviews.length === 0) {
      const [pubRows, userRows] = await Promise.all([
        db
          .select({ id: publications.id, authorUid: publications.authorUid })
          .from(publications)
          .where(eq(publications.status, 'published')),
        db.select({ uid: users.uid }).from(users),
      ]);
      const pubAuthorMap = new Map(pubRows.map((p) => [p.id, p.authorUid]));
      const userSet = new Set(userRows.map((u) => u.uid));

      const starterReviews = [
        {
          id: 'rev-seed-lagos-amara',
          publicationId: 'pub-lagos-courtyards',
          reviewerUid: 'seed-amara',
          rating: 5,
          title: 'Made me notice the breeze-blocks on my own street',
          body: 'A wonderfully observant essay. The way it connects climate-responsive architecture to everyday acoustic quietness feels both deeply researched and immediately lived-in.',
          isVerifiedReader: true,
          verifiedVia: 'completion',
        },
        {
          id: 'rev-seed-salt-amara',
          publicationId: 'pub-salt-meridian-book',
          reviewerUid: 'seed-amara',
          rating: 5,
          title: 'Unforgettable coastal atmosphere',
          body: 'Every chapter smells of salt air and ledger ink. The pacing rewards slow, attentive reading and leaves you eager for the next installment.',
          isVerifiedReader: true,
          verifiedVia: 'completion',
        },
        {
          id: 'rev-seed-rain-kofi',
          publicationId: 'pub-electric-rain',
          reviewerUid: 'seed-kofi',
          rating: 5,
          title: 'Sound and cadence that linger for days',
          body: 'Reads best aloud on a quiet evening. The imagery of tin roofs and sudden downpours carries astonishing emotional precision without ever feeling ornamental.',
          isVerifiedReader: true,
          verifiedVia: 'completion',
        },
      ];

      const now = new Date();
      for (const rev of starterReviews) {
        const authorUid = pubAuthorMap.get(rev.publicationId);
        if (!authorUid || !userSet.has(rev.reviewerUid) || authorUid === rev.reviewerUid) {
          continue;
        }
        await db
          .insert(publicationReviews)
          .values({
            id: rev.id,
            publicationId: rev.publicationId,
            reviewerUid: rev.reviewerUid,
            rating: rev.rating,
            title: rev.title,
            body: rev.body,
            isVerifiedReader: rev.isVerifiedReader,
            verifiedVia: rev.verifiedVia,
            status: 'published',
            createdAt: now,
            updatedAt: now,
          })
          .onConflictDoNothing();
      }
    }
  } catch (error) {
    console.error('Error in ensureDiscoveryDefaults:', error);
  }
}

export async function getActiveRankingConfig(): Promise<DiscoveryRankingConfigItem> {
  const rows = await db
    .select()
    .from(discoveryRankingConfigs)
    .where(eq(discoveryRankingConfigs.isActive, true))
    .orderBy(desc(discoveryRankingConfigs.updatedAt))
    .limit(1);

  if (rows.length === 0) {
    await ensureDiscoveryDefaults();
    return {
      id: DEFAULT_CONFIG_ID,
      name: 'Default Discovery & Ranking Weights',
      recInterestWeight: 30,
      recFollowWeight: 22,
      recCoEngagementWeight: 20,
      recTrendingWeight: 18,
      recFreshnessWeight: 10,
      explorationRatioPct: 25,
      trendCompletionWeight: 35,
      trendEngagementWeight: 30,
      trendBookmarkWeight: 20,
      trendReviewWeight: 15,
      newVoiceMaxFollowers: 500,
      newVoiceWindowDays: 90,
      isActive: true,
      updatedAt: formatDateLabel(new Date()),
    };
  }

  const r = rows[0];
  return {
    id: r.id,
    name: r.name,
    recInterestWeight: r.recInterestWeight,
    recFollowWeight: r.recFollowWeight,
    recCoEngagementWeight: r.recCoEngagementWeight,
    recTrendingWeight: r.recTrendingWeight,
    recFreshnessWeight: r.recFreshnessWeight,
    explorationRatioPct: r.explorationRatioPct,
    trendCompletionWeight: r.trendCompletionWeight,
    trendEngagementWeight: r.trendEngagementWeight,
    trendBookmarkWeight: r.trendBookmarkWeight,
    trendReviewWeight: r.trendReviewWeight,
    newVoiceMaxFollowers: r.newVoiceMaxFollowers,
    newVoiceWindowDays: r.newVoiceWindowDays,
    isActive: r.isActive,
    updatedAt: formatDateLabel(r.updatedAt),
  };
}

// ============================================================================
// 2. Anti-Manipulation Discovery & Reading Analytics Event Recorder
// ============================================================================

export async function recordDiscoveryEvent(params: {
  eventType: string;
  actorUid?: string | null;
  fingerprint?: string | null;
  publicationId?: string | null;
  collectionId?: string | null;
  readingListId?: string | null;
  sourceSurface?: string;
  queryText?: string | null;
}): Promise<{ recorded: boolean; deduplicated: boolean }> {
  try {
    if (!VALID_EVENT_TYPES.has(params.eventType)) {
      throw new AppError(400, 'Unsupported discovery event type.');
    }

    const sessionKey = params.actorUid
      ? hashSessionKey(`u:${params.actorUid}`)
      : params.fingerprint
        ? hashSessionKey(`f:${params.fingerprint}`)
        : null;
    const bucket = hourlyBucket();
    const dedupeKey = sessionKey ? `${bucket}:${sessionKey}` : null;

    // Deduplicate high-frequency events per actor/session per hour to protect rankings from inflation
    const shouldDedupe =
      dedupeKey &&
      (params.eventType === 'impression' ||
        params.eventType === 'open' ||
        params.eventType === 'read_start' ||
        params.eventType === 'read_complete' ||
        params.eventType === 'collection_view' ||
        params.eventType === 'list_view');

    if (shouldDedupe) {
      const conditions = [
        eq(discoveryEvents.eventType, params.eventType),
        eq(discoveryEvents.dedupeBucket, dedupeKey),
      ];
      if (params.publicationId) {
        conditions.push(eq(discoveryEvents.publicationId, params.publicationId));
      } else if (params.collectionId) {
        conditions.push(eq(discoveryEvents.collectionId, params.collectionId));
      } else if (params.readingListId) {
        conditions.push(eq(discoveryEvents.readingListId, params.readingListId));
      }
      const existing = await db
        .select({ id: discoveryEvents.id })
        .from(discoveryEvents)
        .where(and(...conditions))
        .limit(1);
      if (existing.length > 0) {
        return { recorded: false, deduplicated: true };
      }
    }

    const queryText = params.queryText
      ? String(params.queryText).trim().toLowerCase().slice(0, 140)
      : null;

    await db.insert(discoveryEvents).values({
      id: `devt-${crypto.randomUUID()}`,
      eventType: params.eventType,
      actorUid: params.actorUid ?? null,
      sessionKey,
      publicationId: params.publicationId ?? null,
      collectionId: params.collectionId ?? null,
      readingListId: params.readingListId ?? null,
      sourceSurface: String(params.sourceSurface || 'discover').slice(0, 48),
      queryText,
      dedupeBucket: dedupeKey,
    });

    return { recorded: true, deduplicated: false };
  } catch (error) {
    if (error instanceof AppError) throw error;
    console.error('Database error in recordDiscoveryEvent:', error);
    return { recorded: false, deduplicated: false };
  }
}

const PUBLIC_DISCOVERY_FORMATS = new Set<PublicationFormat>([
  'essay',
  'article',
  'blog',
  'book',
  'poetry',
  'post',
]);

/**
 * Fetches publicly discoverable top-level publications:
 * - Published non-chapter works (books, essays, articles, blogs, poetry, posts)
 * - Draft books that have at least one published child chapter (never archived or hidden)
 * Chapters are never returned as independent top-level discovery cards; books appear once.
 */
async function fetchDiscoverableTopLevelPublications(
  limit = 220,
): Promise<(typeof publications.$inferSelect)[]> {
  const [publishedRows, publishedChapterParents] = await Promise.all([
    db
      .select()
      .from(publications)
      .where(
        and(
          eq(publications.status, 'published'),
          ne(publications.format, 'chapter'),
          eq(publications.discoveryHidden, false),
        ),
      )
      .orderBy(desc(publications.publishedAt), desc(publications.createdAt))
      .limit(limit),
    db
      .selectDistinct({ parentBookId: publications.parentBookId })
      .from(publications)
      .where(and(eq(publications.format, 'chapter'), eq(publications.status, 'published'))),
  ]);

  const seenIds = new Set(publishedRows.map((r) => r.id));
  const extraBookIds = publishedChapterParents
    .map((r) => r.parentBookId)
    .filter((id): id is string => Boolean(id) && !seenIds.has(id));

  if (extraBookIds.length === 0) {
    return publishedRows;
  }

  const extraBooks = await db
    .select()
    .from(publications)
    .where(
      and(
        inArray(publications.id, extraBookIds),
        eq(publications.status, 'draft'),
        eq(publications.discoveryHidden, false),
        or(eq(publications.format, 'book'), eq(publications.format, 'series')),
      ),
    );

  return [...publishedRows, ...extraBooks].slice(0, limit);
}

// ============================================================================
// 3. Trending & Popularity Engine (Multi-Signal, Time-Windowed, Anti-Spam)
// ============================================================================

export async function getTrendingRankings(params: {
  window?: TrendingWindow;
  viewerUid?: string;
  limit?: number;
}): Promise<{
  window: TrendingWindow;
  trendingPublications: Publication[];
  mostRead: Publication[];
  mostDiscussed: Publication[];
  mostSaved: Publication[];
  popularNewReleases: Publication[];
  trendingWriters: TrendingWriterItem[];
  fastGrowingWriters: TrendingWriterItem[];
}> {
  const window: TrendingWindow =
    params.window === 'daily' ||
    params.window === 'weekly' ||
    params.window === 'monthly' ||
    params.window === 'all_time'
      ? params.window
      : 'weekly';
  const limit = Math.max(4, Math.min(24, params.limit ?? 12));
  const since = getWindowStart(window);
  const config = await getActiveRankingConfig();

  const pubRows = await fetchDiscoverableTopLevelPublications(200);

  if (pubRows.length === 0) {
    return {
      window,
      trendingPublications: [],
      mostRead: [],
      mostDiscussed: [],
      mostSaved: [],
      popularNewReleases: [],
      trendingWriters: [],
      fastGrowingWriters: [],
    };
  }

  const pubIds = pubRows.map((p) => p.id);
  const authorUids = Array.from(new Set(pubRows.map((p) => p.authorUid)));

  const [
    hydrated,
    eventCounts,
    completionCounts,
    recentLikeCounts,
    recentCommentCounts,
    recentBookmarkCounts,
    recentReviewRows,
    recentFollowRows,
  ] = await Promise.all([
    hydratePublications(pubRows, params.viewerUid),
    db
      .select({
        pubId: discoveryEvents.publicationId,
        eventType: discoveryEvents.eventType,
        count: sql<number>`count(*)::int`,
      })
      .from(discoveryEvents)
      .where(
        and(
          inArray(discoveryEvents.publicationId, pubIds),
          since ? gte(discoveryEvents.createdAt, since) : undefined,
        ),
      )
      .groupBy(discoveryEvents.publicationId, discoveryEvents.eventType),
    db
      .select({
        pubId: readingProgress.publicationId,
        readers: sql<number>`count(*)::int`,
        completions: sql<number>`count(*) filter (where ${readingProgress.percent} >= 85)::int`,
      })
      .from(readingProgress)
      .where(
        and(
          inArray(readingProgress.publicationId, pubIds),
          since ? gte(readingProgress.lastReadAt, since) : undefined,
        ),
      )
      .groupBy(readingProgress.publicationId),
    db
      .select({ pubId: publicationLikes.publicationId, count: sql<number>`count(*)::int` })
      .from(publicationLikes)
      .where(
        and(
          inArray(publicationLikes.publicationId, pubIds),
          since ? gte(publicationLikes.createdAt, since) : undefined,
        ),
      )
      .groupBy(publicationLikes.publicationId),
    db
      .select({ pubId: comments.publicationId, count: sql<number>`count(*)::int` })
      .from(comments)
      .where(
        and(
          inArray(comments.publicationId, pubIds),
          since ? gte(comments.createdAt, since) : undefined,
        ),
      )
      .groupBy(comments.publicationId),
    db
      .select({ pubId: bookmarks.publicationId, count: sql<number>`count(*)::int` })
      .from(bookmarks)
      .where(
        and(
          inArray(bookmarks.publicationId, pubIds),
          since ? gte(bookmarks.createdAt, since) : undefined,
        ),
      )
      .groupBy(bookmarks.publicationId),
    db
      .select({
        pubId: publicationReviews.publicationId,
        count: sql<number>`count(*)::int`,
        avg: sql<number>`avg(${publicationReviews.rating})::float`,
      })
      .from(publicationReviews)
      .where(
        and(
          inArray(publicationReviews.publicationId, pubIds),
          eq(publicationReviews.status, 'published'),
          since ? gte(publicationReviews.createdAt, since) : undefined,
        ),
      )
      .groupBy(publicationReviews.publicationId),
    db
      .select({
        uid: follows.followingUid,
        count: sql<number>`count(*)::int`,
      })
      .from(follows)
      .where(
        and(
          inArray(follows.followingUid, authorUids),
          since ? gte(follows.createdAt, since) : undefined,
        ),
      )
      .groupBy(follows.followingUid),
  ]);

  const rawById = new Map(pubRows.map((r) => [r.id, r]));
  const openMap = new Map<string, number>();
  const readStartMap = new Map<string, number>();
  const readCompleteEventMap = new Map<string, number>();
  for (const e of eventCounts) {
    if (!e.pubId) continue;
    if (e.eventType === 'open') openMap.set(e.pubId, e.count);
    if (e.eventType === 'read_start') readStartMap.set(e.pubId, e.count);
    if (e.eventType === 'read_complete') readCompleteEventMap.set(e.pubId, e.count);
  }
  const progressMap = new Map(completionCounts.map((r) => [r.pubId, r]));
  const recentLikesMap = new Map(recentLikeCounts.map((r) => [r.pubId, r.count]));
  const recentCommentsMap = new Map(recentCommentCounts.map((r) => [r.pubId, r.count]));
  const recentBookmarksMap = new Map(recentBookmarkCounts.map((r) => [r.pubId, r.count]));
  const recentReviewsMap = new Map(recentReviewRows.map((r) => [r.pubId, r]));

  const nowMs = Date.now();

  type ScoredPub = {
    pub: Publication;
    trendScore: number;
    readActivity: number;
    discussionScore: number;
    saveScore: number;
    ageDays: number;
  };

  const scored: ScoredPub[] = hydrated.map((pub) => {
    const raw = rawById.get(pub.id);
    const pubDate = raw?.publishedAt ?? raw?.createdAt ?? new Date();
    const ageDays = Math.max(0.5, (nowMs - pubDate.getTime()) / (24 * 60 * 60 * 1000));

    const recentLikes = recentLikesMap.get(pub.id) ?? 0;
    const recentComments = recentCommentsMap.get(pub.id) ?? 0;
    const recentSaves = recentBookmarksMap.get(pub.id) ?? 0;
    const prog = progressMap.get(pub.id);
    const completions = (prog?.completions ?? 0) + (readCompleteEventMap.get(pub.id) ?? 0);
    const activeReaders =
      (prog?.readers ?? 0) + (readStartMap.get(pub.id) ?? 0) + (openMap.get(pub.id) ?? 0);
    const rev = recentReviewsMap.get(pub.id);
    const revQuality = rev && rev.count > 0 ? rev.count * ((rev.avg ?? 3) / 5) : 0;

    // Velocity decays gracefully for older pieces in non-all_time windows so recent trends stay distinct from lifetime totals
    const recencyMultiplier =
      window === 'all_time' ? 1 : 1 / Math.pow(1 + ageDays / (window === 'daily' ? 4 : window === 'weekly' ? 14 : 45), 0.45);

    // Multi-signal weighted trend score (deliberately down-weights raw views)
    const rawSignal =
      completions * (config.trendCompletionWeight / 10) +
      activeReaders * 0.9 +
      (recentLikes * 1.6 + recentComments * 2.4) * (config.trendEngagementWeight / 10) +
      recentSaves * 2.2 * (config.trendBookmarkWeight / 10) +
      revQuality * 3.0 * (config.trendReviewWeight / 10) +
      // Gentle baseline tie-breaker from verified total engagement (never raw views alone)
      (pub.likesCount * 0.25 + pub.bookmarksCount * 0.35 + pub.commentsCount * 0.4 + (pub.reviewsCount ?? 0) * 0.8);

    const trendScore = Number((rawSignal * recencyMultiplier).toFixed(2));
    const readActivity =
      completions * 4 + activeReaders * 2 + Math.min(pub.viewsCount * 0.15, 25);
    const discussionScore =
      recentComments * 5 + (rev?.count ?? 0) * 3 + pub.commentsCount * 1.2 + (pub.reviewsCount ?? 0) * 1.5;
    const saveScore = recentSaves * 5 + pub.bookmarksCount * 1.5;

    return { pub, trendScore, readActivity, discussionScore, saveScore, ageDays };
  });

  const trendingPublications = [...scored]
    .sort((a, b) => b.trendScore - a.trendScore)
    .slice(0, limit)
    .map((s) => s.pub);

  const mostRead = [...scored]
    .sort((a, b) => b.readActivity - a.readActivity || b.pub.viewsCount - a.pub.viewsCount)
    .slice(0, limit)
    .map((s) => s.pub);

  const mostDiscussed = [...scored]
    .sort((a, b) => b.discussionScore - a.discussionScore)
    .slice(0, limit)
    .map((s) => s.pub);

  const mostSaved = [...scored]
    .sort((a, b) => b.saveScore - a.saveScore)
    .slice(0, limit)
    .map((s) => s.pub);

  const popularNewReleases = [...scored]
    .filter((s) => s.ageDays <= 45)
    .sort((a, b) => b.trendScore - a.trendScore)
    .slice(0, limit)
    .map((s) => s.pub);

  // Trending & Fast-growing writers (computed from real publications & follows)
  const writerMap = new Map<
    string,
    {
      writer: UserProfile;
      totalScore: number;
      recentPubs: number;
      recentEngagement: number;
      bestPub: Publication | null;
      bestPubScore: number;
    }
  >();

  for (const s of scored) {
    const w = s.pub.author;
    if (!w) continue;
    const entry = writerMap.get(w.id) ?? {
      writer: w,
      totalScore: 0,
      recentPubs: 0,
      recentEngagement: 0,
      bestPub: null,
      bestPubScore: -1,
    };
    entry.totalScore += s.trendScore;
    if (s.ageDays <= 30) entry.recentPubs += 1;
    entry.recentEngagement +=
      (recentLikesMap.get(s.pub.id) ?? 0) +
      (recentCommentsMap.get(s.pub.id) ?? 0) +
      (recentBookmarksMap.get(s.pub.id) ?? 0);
    if (s.trendScore > entry.bestPubScore) {
      entry.bestPubScore = s.trendScore;
      entry.bestPub = s.pub;
    }
    writerMap.set(w.id, entry);
  }

  const recentFollowsMap = new Map(recentFollowRows.map((r) => [r.uid, r.count]));

  const writerItems: TrendingWriterItem[] = Array.from(writerMap.values()).map((entry) => {
    const gained = recentFollowsMap.get(entry.writer.id) ?? 0;
    return {
      writer: entry.writer,
      score: Number((entry.totalScore + gained * 4).toFixed(2)),
      recentPublicationsCount: entry.recentPubs,
      recentFollowersGained: gained,
      recentEngagement: entry.recentEngagement,
      standoutPublication: entry.bestPub,
      badgeLabel: entry.writer.isFeaturedWriter ? 'Featured Writer' : 'Trending Writer',
    };
  });

  const trendingWriters = [...writerItems].sort((a, b) => b.score - a.score).slice(0, 8);
  const fastGrowingWriters = [...writerItems]
    .sort((a, b) => {
      const ratioA =
        (a.recentFollowersGained * 5 + a.recentEngagement * 2 + a.recentPublicationsCount * 3) /
        Math.max(1, Math.sqrt(a.writer.followersCount + 2));
      const ratioB =
        (b.recentFollowersGained * 5 + b.recentEngagement * 2 + b.recentPublicationsCount * 3) /
        Math.max(1, Math.sqrt(b.writer.followersCount + 2));
      return ratioB - ratioA;
    })
    .slice(0, 8)
    .map((item) => ({ ...item, badgeLabel: 'Fast-Growing' }));

  return {
    window,
    trendingPublications,
    mostRead,
    mostDiscussed,
    mostSaved,
    popularNewReleases:
      popularNewReleases.length > 0 ? popularNewReleases : trendingPublications.slice(0, limit),
    trendingWriters,
    fastGrowingWriters,
  };
}

// ============================================================================
// 4. Personalized Multi-Signal Recommendation Engine (Transparent & Diverse)
// ============================================================================

export async function getPersonalizedRecommendations(params: {
  viewerUid?: string;
  limit?: number;
  excludeIds?: string[];
}): Promise<Publication[]> {
  const limit = Math.max(4, Math.min(30, params.limit ?? 12));
  const excludeSet = new Set(params.excludeIds ?? []);
  const config = await getActiveRankingConfig();

  const candidateRows = await fetchDiscoverableTopLevelPublications(180);

  if (candidateRows.length === 0) return [];
  const hydrated = await hydratePublications(candidateRows, params.viewerUid);
  const rawById = new Map(candidateRows.map((r) => [r.id, r]));

  const eligible = hydrated.filter(
    (p) => !excludeSet.has(p.id) && p.authorId !== params.viewerUid,
  );
  if (eligible.length === 0) return [];

  // Fallback for anonymous or brand-new readers: blend Editor's Picks, top-rated, fresh, and genre-diverse pieces
  if (!params.viewerUid) {
    return buildDiverseFallback(eligible, rawById, limit);
  }

  const viewerUid = params.viewerUid;
  const [
    meRows,
    followRows,
    likedRows,
    bookmarkRows,
    progressRows,
    commentedRows,
    listRows,
    searchEvents,
  ] = await Promise.all([
    db
      .select({
        readingInterests: users.readingInterests,
        followedTopics: users.followedTopics,
      })
      .from(users)
      .where(eq(users.uid, viewerUid))
      .limit(1),
    db
      .select({ followingUid: follows.followingUid })
      .from(follows)
      .where(eq(follows.followerUid, viewerUid)),
    db
      .select({ pubId: publicationLikes.publicationId })
      .from(publicationLikes)
      .where(eq(publicationLikes.userUid, viewerUid)),
    db
      .select({ pubId: bookmarks.publicationId })
      .from(bookmarks)
      .where(eq(bookmarks.userUid, viewerUid)),
    db
      .select({ pubId: readingProgress.publicationId, percent: readingProgress.percent })
      .from(readingProgress)
      .where(eq(readingProgress.userUid, viewerUid)),
    db
      .select({ pubId: comments.publicationId })
      .from(comments)
      .where(eq(comments.authorUid, viewerUid))
      .limit(50),
    db
      .select({ pubId: readingListItems.publicationId })
      .from(readingListItems)
      .innerJoin(readingLists, eq(readingLists.id, readingListItems.listId))
      .where(eq(readingLists.ownerUid, viewerUid))
      .limit(60),
    db
      .select({ queryText: discoveryEvents.queryText })
      .from(discoveryEvents)
      .where(
        and(eq(discoveryEvents.actorUid, viewerUid), eq(discoveryEvents.eventType, 'search')),
      )
      .orderBy(desc(discoveryEvents.createdAt))
      .limit(15),
  ]);

  const followedAuthors = new Set(followRows.map((f) => f.followingUid));
  const completedIds = new Set(progressRows.filter((r) => r.percent >= 85).map((r) => r.pubId));
  const interactedIds = Array.from(
    new Set([
      ...likedRows.map((r) => r.pubId),
      ...bookmarkRows.map((r) => r.pubId),
      ...progressRows.map((r) => r.pubId),
      ...commentedRows.map((r) => r.pubId),
      ...listRows.map((r) => r.pubId),
    ]),
  );

  // Extract preferred genres, tags, formats, and search keywords from reader's history
  const genreAffinity = new Map<string, number>();
  const tagAffinity = new Map<string, number>();
  const formatAffinity = new Map<string, number>();

  for (const g of meRows[0]?.readingInterests ?? []) {
    genreAffinity.set(g.toLowerCase(), (genreAffinity.get(g.toLowerCase()) ?? 0) + 3);
  }
  for (const t of meRows[0]?.followedTopics ?? []) {
    tagAffinity.set(t.toLowerCase(), (tagAffinity.get(t.toLowerCase()) ?? 0) + 3);
  }

  const pubById = new Map(hydrated.map((p) => [p.id, p]));
  for (const id of interactedIds) {
    const p = pubById.get(id);
    if (!p) continue;
    const weight = completedIds.has(id) ? 3 : 1.5;
    for (const g of p.genres) {
      genreAffinity.set(g.toLowerCase(), (genreAffinity.get(g.toLowerCase()) ?? 0) + weight);
    }
    for (const t of p.tags) {
      tagAffinity.set(t.toLowerCase(), (tagAffinity.get(t.toLowerCase()) ?? 0) + weight * 0.8);
    }
    formatAffinity.set(p.format, (formatAffinity.get(p.format) ?? 0) + 1);
  }

  const searchTerms = Array.from(
    new Set(
      searchEvents
        .map((e) => e.queryText ?? '')
        .flatMap((q) => q.split(/\s+/))
        .filter((w) => w.length >= 3),
    ),
  );

  // Collaborative co-engagement signal ("similar readers also liked/saved/completed")
  const coEngagementBoost = new Map<string, number>();
  if (interactedIds.length > 0) {
    const seedIds = interactedIds.slice(0, 20);
    const peerRows = await db
      .select({ userUid: publicationLikes.userUid })
      .from(publicationLikes)
      .where(inArray(publicationLikes.publicationId, seedIds))
      .limit(60);
    const peerUids = Array.from(new Set(peerRows.map((p) => p.userUid))).filter(
      (uid) => uid !== viewerUid,
    );
    if (peerUids.length > 0) {
      const [peerLikes, peerSaves] = await Promise.all([
        db
          .select({ pubId: publicationLikes.publicationId, count: sql<number>`count(*)::int` })
          .from(publicationLikes)
          .where(inArray(publicationLikes.userUid, peerUids))
          .groupBy(publicationLikes.publicationId),
        db
          .select({ pubId: bookmarks.publicationId, count: sql<number>`count(*)::int` })
          .from(bookmarks)
          .where(inArray(bookmarks.userUid, peerUids))
          .groupBy(bookmarks.publicationId),
      ]);
      for (const r of peerLikes) {
        coEngagementBoost.set(r.pubId, (coEngagementBoost.get(r.pubId) ?? 0) + r.count * 2);
      }
      for (const r of peerSaves) {
        coEngagementBoost.set(r.pubId, (coEngagementBoost.get(r.pubId) ?? 0) + r.count * 2.5);
      }
    }
  }

  // If the signed-in reader still has zero signals, return diverse fallback
  const hasPersonalSignals =
    genreAffinity.size > 0 ||
    tagAffinity.size > 0 ||
    followedAuthors.size > 0 ||
    interactedIds.length > 0 ||
    searchTerms.length > 0;

  if (!hasPersonalSignals) {
    return buildDiverseFallback(eligible, rawById, limit);
  }

  const nowMs = Date.now();
  type RecCandidate = {
    pub: Publication;
    score: number;
    isUnfamiliarWriter: boolean;
    reason: string;
  };

  const candidates: RecCandidate[] = eligible
    .filter((p) => !completedIds.has(p.id))
    .map((pub) => {
      const raw = rawById.get(pub.id);
      const pubDate = raw?.publishedAt ?? raw?.createdAt ?? new Date();
      const ageDays = Math.max(0.5, (nowMs - pubDate.getTime()) / (24 * 60 * 60 * 1000));

      let interestScore = 0;
      let matchedGenre: string | null = null;
      for (const g of pub.genres) {
        const aff = genreAffinity.get(g.toLowerCase()) ?? 0;
        if (aff > 0) {
          interestScore += Math.min(aff, 6);
          if (!matchedGenre) matchedGenre = g;
        }
      }
      let matchedTag: string | null = null;
      for (const t of pub.tags) {
        const aff = tagAffinity.get(t.toLowerCase()) ?? 0;
        if (aff > 0) {
          interestScore += Math.min(aff, 4) * 0.7;
          if (!matchedTag) matchedTag = t;
        }
      }
      if (searchTerms.length > 0) {
        const haystack = `${pub.title} ${pub.excerpt} ${pub.tags.join(' ')}`.toLowerCase();
        if (searchTerms.some((term) => haystack.includes(term))) {
          interestScore += 2.5;
        }
      }

      const isFollowed = followedAuthors.has(pub.authorId);
      const followScore = isFollowed ? 1 : 0;
      const coScore = Math.min(coEngagementBoost.get(pub.id) ?? 0, 10) / 10;
      const qualityScore =
        Math.min(
          pub.likesCount * 1.4 +
            pub.bookmarksCount * 2 +
            pub.commentsCount * 1.8 +
            (pub.reviewsCount ?? 0) * ((pub.averageRating ?? 4) / 2) +
            (pub.isEditorPick ? 8 : 0),
          40,
        ) / 40;
      const freshnessScore = Math.max(0, 1 - ageDays / 90);
      const formatBonus = formatAffinity.has(pub.format) ? 3 : 0;

      const total =
        Math.min(interestScore / 6, 1.5) * config.recInterestWeight +
        followScore * config.recFollowWeight +
        coScore * config.recCoEngagementWeight +
        qualityScore * config.recTrendingWeight +
        freshnessScore * config.recFreshnessWeight +
        formatBonus;

      let reason = 'Recommended for you';
      if (coScore >= 0.3 && !isFollowed) {
        reason = 'Popular with readers who share your tastes';
      } else if (matchedGenre && !isFollowed) {
        reason = `New voice in ${matchedGenre}`;
      } else if (matchedGenre) {
        reason = `Matches your interest in ${matchedGenre}`;
      } else if (matchedTag) {
        reason = `Matches topic #${matchedTag}`;
      } else if (isFollowed) {
        reason = `From ${pub.author?.displayName ?? 'a writer you follow'}`;
      } else if (pub.isEditorPick) {
        reason = "Editor's Pick";
      } else if (pub.author?.isEmergingVoice) {
        reason = 'Emerging voice to discover';
      }

      return {
        pub,
        score: total,
        isUnfamiliarWriter: !isFollowed,
        reason,
      };
    });

  // Enforce exploration ratio so recommendations ALWAYS surface unfamiliar writers & fresh perspectives
  const explorationTarget = Math.max(
    1,
    Math.round((limit * Math.max(15, Math.min(60, config.explorationRatioPct))) / 100),
  );
  const unfamiliarPool = candidates
    .filter((c) => c.isUnfamiliarWriter)
    .sort((a, b) => b.score - a.score);
  const allSorted = [...candidates].sort((a, b) => b.score - a.score);

  const selected: RecCandidate[] = [];
  const usedIds = new Set<string>();
  const authorCounts = new Map<string, number>();

  const tryAdd = (c: RecCandidate): boolean => {
    if (usedIds.has(c.pub.id)) return false;
    // Cap at 2 works per author in a single recommendation strip for variety
    if ((authorCounts.get(c.pub.authorId) ?? 0) >= 2) return false;
    usedIds.add(c.pub.id);
    authorCounts.set(c.pub.authorId, (authorCounts.get(c.pub.authorId) ?? 0) + 1);
    selected.push(c);
    return true;
  };

  // Reserve exploration slots for unfamiliar writers first, then interleave cleanly
  const explorationPicks: RecCandidate[] = [];
  for (const u of unfamiliarPool) {
    if (explorationPicks.length >= explorationTarget) break;
    explorationPicks.push(u);
  }

  let expIdx = 0;
  let allIdx = 0;
  while (selected.length < limit && (allIdx < allSorted.length || expIdx < explorationPicks.length)) {
    // Every 3rd slot prioritize an unfamiliar writer if exploration quota isn't filled
    if (selected.length % 3 === 1 && expIdx < explorationPicks.length) {
      tryAdd(explorationPicks[expIdx++]);
    } else if (allIdx < allSorted.length) {
      tryAdd(allSorted[allIdx++]);
    } else if (expIdx < explorationPicks.length) {
      tryAdd(explorationPicks[expIdx++]);
    }
  }

  return selected.map((s) => ({
    ...s.pub,
    recommendationReason: s.reason,
  }));
}

function buildDiverseFallback(
  eligible: Publication[],
  rawById: Map<string, typeof publications.$inferSelect>,
  limit: number,
): Publication[] {
  const nowMs = Date.now();
  const scored = eligible
    .map((p) => {
      const raw = rawById.get(p.id);
      const ageDays = Math.max(
        1,
        (nowMs - (raw?.publishedAt ?? raw?.createdAt ?? new Date()).getTime()) / (86400 * 1000),
      );
      const score =
        (p.isEditorPick ? 30 : 0) +
        (p.isLeadFeature ? 18 : 0) +
        p.likesCount * 2 +
        p.bookmarksCount * 2.5 +
        (p.reviewsCount ?? 0) * ((p.averageRating ?? 4) * 2) +
        Math.max(0, 20 - ageDays * 0.25);
      const reason = p.isEditorPick
        ? "Editor's Pick"
        : (p.averageRating ?? 0) >= 4.2 && (p.reviewsCount ?? 0) > 0
          ? 'Highly rated by readers'
          : p.author?.isEmergingVoice
            ? 'Emerging voice to discover'
            : p.genres[0]
              ? `Featured in ${p.genres[0]}`
              : 'Selected for new readers';
      return { p, score, reason };
    })
    .sort((a, b) => b.score - a.score);

  const out: Publication[] = [];
  const genreSeen = new Map<string, number>();
  const authorSeen = new Map<string, number>();

  for (const item of scored) {
    if (out.length >= limit) break;
    const primaryGenre = item.p.genres[0] ?? 'General';
    if ((authorSeen.get(item.p.authorId) ?? 0) >= 2) continue;
    if ((genreSeen.get(primaryGenre) ?? 0) >= 3 && scored.length > limit) continue;
    authorSeen.set(item.p.authorId, (authorSeen.get(item.p.authorId) ?? 0) + 1);
    genreSeen.set(primaryGenre, (genreSeen.get(primaryGenre) ?? 0) + 1);
    out.push({ ...item.p, recommendationReason: item.reason });
  }
  return out;
}

// ============================================================================
// 5. New Voices Discovery Engine (Emerging Writers Ranked by Quality, Not Follower Count)
// ============================================================================

export async function getNewVoices(params: {
  viewerUid?: string;
  limit?: number;
}): Promise<NewVoiceItem[]> {
  const limit = Math.max(4, Math.min(20, params.limit ?? 10));
  const config = await getActiveRankingConfig();
  const windowSince = new Date(Date.now() - config.newVoiceWindowDays * 24 * 60 * 60 * 1000);

  const pubRows = await fetchDiscoverableTopLevelPublications(200);

  if (pubRows.length === 0) return [];
  const hydratedPubs = await hydratePublications(pubRows, params.viewerUid);
  const rawPubMap = new Map(pubRows.map((r) => [r.id, r]));

  const authorUids = Array.from(new Set(hydratedPubs.map((p) => p.authorId)));
  const [userRows, completionRows] = await Promise.all([
    db.select().from(users).where(inArray(users.uid, authorUids)),
    db
      .select({
        pubId: readingProgress.publicationId,
        completions: sql<number>`count(*) filter (where ${readingProgress.percent} >= 85)::int`,
      })
      .from(readingProgress)
      .where(inArray(readingProgress.publicationId, pubRows.map((p) => p.id)))
      .groupBy(readingProgress.publicationId),
  ]);

  const userJoinMap = new Map(userRows.map((u) => [u.uid, u]));
  const completionMap = new Map(completionRows.map((r) => [r.pubId, r.completions]));

  const byWriter = new Map<string, Publication[]>();
  for (const p of hydratedPubs) {
    const arr = byWriter.get(p.authorId) ?? [];
    arr.push(p);
    byWriter.set(p.authorId, arr);
  }

  const items: NewVoiceItem[] = [];
  for (const [uid, pubs] of byWriter.entries()) {
    const userRow = userJoinMap.get(uid);
    const writer = pubs[0]?.author;
    if (!userRow || !writer) continue;

    const isNewAccount = userRow.createdAt >= windowSince;
    const isSmallAudience = writer.followersCount <= config.newVoiceMaxFollowers;
    const isEditorFlagged = userRow.isEmergingVoice;
    if (!isNewAccount && !isSmallAudience && !isEditorFlagged) continue;

    const recentPubs = pubs.filter((p) => {
      const raw = rawPubMap.get(p.id);
      return (raw?.publishedAt ?? raw?.createdAt ?? new Date(0)) >= windowSince;
    });

    const totalEngagement = pubs.reduce(
      (sum, p) =>
        sum +
        p.likesCount * 2 +
        p.bookmarksCount * 2.5 +
        p.commentsCount * 3 +
        (completionMap.get(p.id) ?? 0) * 4,
      0,
    );
    const engagementPerFollower = Number(
      (totalEngagement / Math.max(1, writer.followersCount)).toFixed(2),
    );

    const ratedPubs = pubs.filter((p) => (p.reviewsCount ?? 0) > 0 && p.averageRating);
    const avgRating =
      ratedPubs.length > 0
        ? Number(
            (
              ratedPubs.reduce((s, p) => s + (p.averageRating ?? 0), 0) / ratedPubs.length
            ).toFixed(2),
          )
        : null;

    const uniqueGenres = new Set(pubs.flatMap((p) => p.genres));
    const standout = [...pubs].sort(
      (a, b) =>
        b.likesCount * 2 +
        b.bookmarksCount * 2 +
        (b.reviewsCount ?? 0) * 3 -
        (a.likesCount * 2 + a.bookmarksCount * 2 + (a.reviewsCount ?? 0) * 3),
    )[0];

    // Deliberately avoids rewarding high follower counts — rewards engagement efficiency, recency, reviews & editorial curation
    const score =
      (isEditorFlagged ? 28 : 0) +
      Math.min(engagementPerFollower * 6, 32) +
      Math.min(recentPubs.length * 6, 18) +
      (avgRating ? avgRating * 4 : 0) +
      Math.min(uniqueGenres.size * 3, 9) +
      (isNewAccount ? 8 : 0);

    const reason = isEditorFlagged
      ? 'Editor-selected emerging voice'
      : avgRating && avgRating >= 4.2
        ? `Highly rated (${avgRating}★) new voice`
        : engagementPerFollower >= 2
          ? 'High reader engagement per follower'
          : recentPubs.length > 0
            ? `Active new publisher (${recentPubs.length} recent ${recentPubs.length === 1 ? 'work' : 'works'})`
            : 'Independent writer to discover';

    items.push({
      writer,
      score: Number(score.toFixed(2)),
      recentPublicationsCount: recentPubs.length,
      engagementPerFollower,
      averageRating: avgRating,
      standoutPublication: standout ?? null,
      isEditorFeatured: isEditorFlagged,
      reason,
    });
  }

  return items.sort((a, b) => b.score - a.score).slice(0, limit);
}

// ============================================================================
// 6. Advanced Discovery Hub (All 12 Distinct Sections)
// ============================================================================

export async function getDiscoverySectionData(params: {
  section: DiscoverySectionId;
  window?: TrendingWindow;
  genre?: string;
  topic?: string;
  format?: string;
  viewerUid?: string;
  limit?: number;
}): Promise<{
  section: DiscoverySectionId;
  publications: Publication[];
  newVoices?: NewVoiceItem[];
  trendingWriters?: TrendingWriterItem[];
  fastGrowingWriters?: TrendingWriterItem[];
  collections?: CuratedCollectionItem[];
  availableGenres: DiscoveryGenreSummary[];
  availableTopics: DiscoveryTopicSummary[];
}> {
  const limit = Math.max(4, Math.min(30, params.limit ?? 16));
  const allPublished = await fetchDiscoverableTopLevelPublications(200);

  // Aggregate real genres & topics from published works
  const genreCounts = new Map<string, number>();
  const topicCounts = new Map<string, number>();
  for (const row of allPublished) {
    for (const g of row.genres ?? []) {
      genreCounts.set(g, (genreCounts.get(g) ?? 0) + 1);
    }
    for (const t of row.tags ?? []) {
      const cleaned = t.trim().toLowerCase();
      if (cleaned) topicCounts.set(cleaned, (topicCounts.get(cleaned) ?? 0) + 1);
    }
  }
  const availableGenres: DiscoveryGenreSummary[] = Array.from(genreCounts.entries())
    .map(([genre, count]) => ({ genre, count }))
    .sort((a, b) => b.count - a.count);
  const availableTopics: DiscoveryTopicSummary[] = Array.from(topicCounts.entries())
    .map(([topic, count]) => ({ topic, count }))
    .sort((a, b) => b.count - a.count)
    .slice(0, 32);

  const normalizedFormat = params.format === 'series' ? 'book' : params.format;
  const applyFormat = (list: Publication[]) =>
    normalizedFormat &&
    normalizedFormat !== 'all' &&
    PUBLIC_DISCOVERY_FORMATS.has(normalizedFormat as PublicationFormat)
      ? list.filter((p) => p.format === normalizedFormat)
      : list;

  switch (params.section) {
    case 'for-you': {
      const recs = await getPersonalizedRecommendations({
        viewerUid: params.viewerUid,
        limit,
      });
      const collections = await listCuratedCollections({
        viewerUid: params.viewerUid,
        featuredOnly: true,
        limit: 4,
      });
      return {
        section: 'for-you',
        publications: applyFormat(recs),
        collections,
        availableGenres,
        availableTopics,
      };
    }
    case 'following': {
      if (!params.viewerUid) {
        return { section: 'following', publications: [], availableGenres, availableTopics };
      }
      const followRows = await db
        .select({ followingUid: follows.followingUid })
        .from(follows)
        .where(eq(follows.followerUid, params.viewerUid));
      const ids = followRows.map((f) => f.followingUid);
      if (ids.length === 0) {
        return { section: 'following', publications: [], availableGenres, availableTopics };
      }
      const followedSet = new Set(ids);
      const rows = allPublished.filter((p) => followedSet.has(p.authorUid)).slice(0, limit);
      const hydrated = await hydratePublications(rows, params.viewerUid);
      return {
        section: 'following',
        publications: applyFormat(hydrated),
        availableGenres,
        availableTopics,
      };
    }
    case 'trending': {
      const rankings = await getTrendingRankings({
        window: params.window ?? 'weekly',
        viewerUid: params.viewerUid,
        limit,
      });
      return {
        section: 'trending',
        publications: applyFormat(rankings.trendingPublications),
        trendingWriters: rankings.trendingWriters,
        fastGrowingWriters: rankings.fastGrowingWriters,
        availableGenres,
        availableTopics,
      };
    }
    case 'new-releases': {
      const hydrated = await hydratePublications(allPublished.slice(0, limit * 2), params.viewerUid);
      return {
        section: 'new-releases',
        publications: applyFormat(hydrated).slice(0, limit),
        availableGenres,
        availableTopics,
      };
    }
    case 'new-voices': {
      const voices = await getNewVoices({ viewerUid: params.viewerUid, limit: 12 });
      const pubs = voices
        .map((v) => v.standoutPublication)
        .filter((p): p is Publication => Boolean(p));
      return {
        section: 'new-voices',
        publications: applyFormat(pubs),
        newVoices: voices,
        availableGenres,
        availableTopics,
      };
    }
    case 'popular-week': {
      const rankings = await getTrendingRankings({
        window: 'weekly',
        viewerUid: params.viewerUid,
        limit,
      });
      return {
        section: 'popular-week',
        publications: applyFormat(rankings.mostRead),
        availableGenres,
        availableTopics,
      };
    }
    case 'most-discussed': {
      const rankings = await getTrendingRankings({
        window: params.window ?? 'monthly',
        viewerUid: params.viewerUid,
        limit,
      });
      return {
        section: 'most-discussed',
        publications: applyFormat(rankings.mostDiscussed),
        availableGenres,
        availableTopics,
      };
    }
    case 'editors-picks': {
      const pickRows = allPublished.filter((p) => p.isEditorPick || p.isLeadFeature);
      const hydrated = await hydratePublications(pickRows.slice(0, limit), params.viewerUid);
      return {
        section: 'editors-picks',
        publications: applyFormat(hydrated).map((p) => ({
          ...p,
          recommendationReason: p.isEditorPick ? "Editor's Pick" : 'Featured Release',
        })),
        availableGenres,
        availableTopics,
      };
    }
    case 'recommended': {
      const recs = await getPersonalizedRecommendations({
        viewerUid: params.viewerUid,
        limit,
      });
      return {
        section: 'recommended',
        publications: applyFormat(recs),
        availableGenres,
        availableTopics,
      };
    }
    case 'by-genre': {
      const selectedGenre = params.genre?.trim();
      const filtered = selectedGenre && selectedGenre !== 'All'
        ? allPublished.filter((p) =>
            (p.genres ?? []).some((g) => g.toLowerCase() === selectedGenre.toLowerCase()),
          )
        : allPublished;
      const hydrated = await hydratePublications(filtered.slice(0, limit * 2), params.viewerUid);
      return {
        section: 'by-genre',
        publications: applyFormat(hydrated).slice(0, limit),
        availableGenres,
        availableTopics,
      };
    }
    case 'by-topic': {
      const selectedTopic = params.topic?.trim().toLowerCase();
      const filtered = selectedTopic
        ? allPublished.filter((p) =>
            (p.tags ?? []).some((t) => t.toLowerCase() === selectedTopic),
          )
        : allPublished;
      const hydrated = await hydratePublications(filtered.slice(0, limit * 2), params.viewerUid);
      return {
        section: 'by-topic',
        publications: applyFormat(hydrated).slice(0, limit),
        availableGenres,
        availableTopics,
      };
    }
    case 'collections': {
      const collections = await listCuratedCollections({
        viewerUid: params.viewerUid,
        limit: 24,
      });
      return {
        section: 'collections',
        publications: [],
        collections,
        availableGenres,
        availableTopics,
      };
    }
  }
}

// ============================================================================
// 7. Advanced Search Engine (Publications, Writers, Collections, Public Lists)
// ============================================================================

export async function runAdvancedSearch(params: {
  q?: string;
  format?: string;
  genre?: string;
  topic?: string;
  access?: string;
  language?: string;
  sort?: 'relevance' | 'recent' | 'popular' | 'top_rated';
  viewerUid?: string;
  fingerprint?: string | null;
}): Promise<AdvancedSearchResponse> {
  const query = String(params.q ?? '').trim();
  const qLower = query.toLowerCase();
  const terms = qLower.split(/\s+/).filter((t) => t.length >= 2);
  const sort = params.sort ?? 'relevance';

  if (query.length >= 2) {
    recordDiscoveryEvent({
      eventType: 'search',
      actorUid: params.viewerUid,
      fingerprint: params.fingerprint,
      sourceSurface: 'explore',
      queryText: query,
    }).catch(() => {});
  }

  const [pubRows, publishedChapters, userRows, collections, publicListRows] = await Promise.all([
    fetchDiscoverableTopLevelPublications(220),
    db
      .select({
        id: publications.id,
        slug: publications.slug,
        title: publications.title,
        subtitle: publications.subtitle,
        excerpt: publications.excerpt,
        content: publications.content,
        tags: publications.tags,
        parentBookId: publications.parentBookId,
        chapterNumber: publications.chapterNumber,
      })
      .from(publications)
      .where(
        and(
          eq(publications.format, 'chapter'),
          eq(publications.status, 'published'),
          eq(publications.discoveryHidden, false),
        ),
      )
      .orderBy(asc(publications.chapterNumber), asc(publications.createdAt))
      .limit(400),
    db.select().from(users).orderBy(desc(users.createdAt)).limit(100),
    listCuratedCollections({ viewerUid: params.viewerUid, limit: 30 }),
    db
      .select()
      .from(readingLists)
      .where(and(eq(readingLists.isPublic, true), eq(readingLists.isHiddenByAdmin, false)))
      .orderBy(desc(readingLists.updatedAt))
      .limit(40),
  ]);

  const hydratedPubs = await hydratePublications(pubRows, params.viewerUid);
  const rawPubMap = new Map(pubRows.map((r) => [r.id, r]));

  // Index published chapters under their parent book for search rollup (never duplicating parent books)
  const chaptersByBookId = new Map<string, typeof publishedChapters>();
  for (const ch of publishedChapters) {
    if (!ch.parentBookId) continue;
    const list = chaptersByBookId.get(ch.parentBookId) ?? [];
    list.push(ch);
    chaptersByBookId.set(ch.parentBookId, list);
  }

  // Build dynamic suggestions from real data
  const genreFreq = new Map<string, number>();
  const topicFreq = new Map<string, number>();
  for (const p of hydratedPubs) {
    for (const g of p.genres) genreFreq.set(g, (genreFreq.get(g) ?? 0) + 1);
    for (const t of p.tags) topicFreq.set(t, (topicFreq.get(t) ?? 0) + 1);
  }
  const suggestions = {
    genres: Array.from(genreFreq.entries())
      .sort((a, b) => b[1] - a[1])
      .slice(0, 8)
      .map(([g]) => g),
    topics: Array.from(topicFreq.entries())
      .sort((a, b) => b[1] - a[1])
      .slice(0, 10)
      .map(([t]) => t),
    languages: PUBLICATION_LANGUAGES,
  };

  const normalizedFormatFilter =
    params.format === 'series' ? 'book' : params.format;

  // Filter publications (books appear ONCE; published chapter text rolls up to its parent book)
  const matchedChapterByBookId = new Map<
    string,
    { id: string; slug: string; title: string; chapterNumber: number | null; score: number }
  >();

  let matchedPubs = hydratedPubs.filter((p) => {
    if (p.format === 'chapter') return false;
    if (
      normalizedFormatFilter &&
      normalizedFormatFilter !== 'all' &&
      PUBLIC_DISCOVERY_FORMATS.has(normalizedFormatFilter as PublicationFormat) &&
      p.format !== normalizedFormatFilter
    ) {
      return false;
    }
    if (
      params.genre &&
      params.genre !== 'All' &&
      !p.genres.some((g) => g.toLowerCase() === params.genre!.toLowerCase())
    ) {
      return false;
    }
    if (
      params.topic &&
      params.topic !== 'All' &&
      !p.tags.some((t) => t.toLowerCase() === params.topic!.toLowerCase())
    ) {
      return false;
    }
    if (params.access === 'free' && p.accessTier !== 'free') return false;
    if (params.access === 'paid' && p.accessTier !== 'paid') return false;
    if (
      params.language &&
      params.language !== 'all' &&
      (p.language || 'en').toLowerCase() !== params.language.toLowerCase()
    ) {
      return false;
    }
    if (!qLower) return true;

    const raw = rawPubMap.get(p.id);
    const title = p.title.toLowerCase();
    const subtitle = (p.subtitle ?? '').toLowerCase();
    const excerpt = p.excerpt.toLowerCase();
    const bodyText = (raw?.content ?? '').slice(0, 4000).toLowerCase();
    const authorName = (p.author?.displayName ?? '').toLowerCase();
    const authorHandle = (p.author?.handle ?? '').toLowerCase();
    const genresStr = p.genres.join(' ').toLowerCase();
    const tagsStr = p.tags.join(' ').toLowerCase();
    const formatStr = p.format.toLowerCase();
    const combined = `${title} ${subtitle} ${excerpt} ${bodyText} ${authorName} ${authorHandle} ${genresStr} ${tagsStr} ${formatStr}`;

    const directMatch =
      combined.includes(qLower) || (terms.length > 0 && terms.every((t) => combined.includes(t)));

    // Check published chapters belonging to this book
    let bestChapterMatch: {
      id: string;
      slug: string;
      title: string;
      chapterNumber: number | null;
      score: number;
    } | null = null;

    if (p.format === 'book') {
      const bookChapters = chaptersByBookId.get(p.id) ?? [];
      for (const ch of bookChapters) {
        const chTitle = ch.title.toLowerCase();
        const chSub = (ch.subtitle ?? '').toLowerCase();
        const chEx = ch.excerpt.toLowerCase();
        const chBody = ch.content.slice(0, 3000).toLowerCase();
        const chTags = (ch.tags ?? []).join(' ').toLowerCase();
        const chCombined = `${chTitle} ${chSub} ${chEx} ${chBody} ${chTags}`;
        const chMatches =
          chCombined.includes(qLower) ||
          (terms.length > 0 && terms.every((t) => chCombined.includes(t)));
        if (chMatches) {
          const chScore =
            (chTitle.includes(qLower) ? 35 : 0) +
            (chSub.includes(qLower) ? 15 : 0) +
            (chEx.includes(qLower) || chBody.includes(qLower) ? 10 : 0);
          if (!bestChapterMatch || chScore > bestChapterMatch.score) {
            bestChapterMatch = {
              id: ch.id,
              slug: ch.slug,
              title: ch.title,
              chapterNumber: ch.chapterNumber,
              score: chScore,
            };
          }
        }
      }
      if (bestChapterMatch) {
        matchedChapterByBookId.set(p.id, bestChapterMatch);
      }
    }

    return directMatch || Boolean(bestChapterMatch);
  });

  // Attach matchedChapter metadata to matching books
  matchedPubs = matchedPubs.map((p) => {
    const ch = matchedChapterByBookId.get(p.id);
    if (!ch) return p;
    return {
      ...p,
      matchedChapter: {
        id: ch.id,
        slug: ch.slug,
        title: ch.title,
        chapterNumber: ch.chapterNumber,
      },
    };
  });

  // Score & sort publications
  const scoreRelevance = (p: Publication): number => {
    if (!qLower) {
      return (
        p.likesCount * 2 +
        p.bookmarksCount * 2.5 +
        p.commentsCount * 2 +
        (p.reviewsCount ?? 0) * ((p.averageRating ?? 3.5) * 2)
      );
    }
    let s = 0;
    const title = p.title.toLowerCase();
    if (title === qLower) s += 100;
    else if (title.startsWith(qLower)) s += 65;
    else if (title.includes(qLower)) s += 45;
    if ((p.subtitle ?? '').toLowerCase().includes(qLower)) s += 25;
    if (p.genres.some((g) => g.toLowerCase().includes(qLower))) s += 25;
    if (p.tags.some((t) => t.toLowerCase().includes(qLower))) s += 28;
    if ((p.author?.displayName ?? '').toLowerCase().includes(qLower)) s += 22;
    if ((p.author?.handle ?? '').toLowerCase().includes(qLower)) s += 22;
    if (p.excerpt.toLowerCase().includes(qLower)) s += 12;
    const chMatch = matchedChapterByBookId.get(p.id);
    if (chMatch) s += Math.max(15, chMatch.score);
    s += Math.min(p.likesCount + p.bookmarksCount * 2 + (p.reviewsCount ?? 0) * 3, 20);
    return s;
  };

  if (sort === 'recent') {
    matchedPubs = [...matchedPubs].sort((a, b) => {
      const da = rawPubMap.get(a.id)?.publishedAt ?? rawPubMap.get(a.id)?.createdAt ?? new Date(0);
      const dbDate =
        rawPubMap.get(b.id)?.publishedAt ?? rawPubMap.get(b.id)?.createdAt ?? new Date(0);
      return dbDate.getTime() - da.getTime();
    });
  } else if (sort === 'popular') {
    matchedPubs = [...matchedPubs].sort(
      (a, b) =>
        b.likesCount * 2 +
        b.bookmarksCount * 3 +
        b.commentsCount * 2 +
        b.viewsCount * 0.2 -
        (a.likesCount * 2 + a.bookmarksCount * 3 + a.commentsCount * 2 + a.viewsCount * 0.2),
    );
  } else if (sort === 'top_rated') {
    matchedPubs = [...matchedPubs].sort((a, b) => {
      const ra = (a.averageRating ?? 0) * 10 + Math.min(a.reviewsCount ?? 0, 10);
      const rb = (b.averageRating ?? 0) * 10 + Math.min(b.reviewsCount ?? 0, 10);
      return rb - ra;
    });
  } else {
    matchedPubs = [...matchedPubs].sort((a, b) => scoreRelevance(b) - scoreRelevance(a));
  }

  // Filter Writers (strictly respect profileVisibility; never expose member-only profiles to anonymous public search)
  const { followers, following } = await getFollowCounts(userRows.map((u) => u.uid));
  const matchedWriters = userRows
    .filter((u) => u.profileVisibility === 'public' || Boolean(params.viewerUid))
    .map((u) =>
      mapUserRow(u, params.viewerUid, followers.get(u.uid) ?? 0, following.get(u.uid) ?? 0),
    )
    .filter((w) => {
      if (params.genre && params.genre !== 'All') {
        if (!w.genres.some((g) => g.toLowerCase() === params.genre!.toLowerCase())) return false;
      }
      if (!qLower) return true;
      const hay = `${w.displayName} ${w.handle} ${w.bio} ${w.location} ${w.genres.join(' ')}`.toLowerCase();
      return hay.includes(qLower) || (terms.length > 0 && terms.every((t) => hay.includes(t)));
    })
    .slice(0, 18);

  // Filter Curated Collections (listCuratedCollections already restricts to published collections)
  const matchedCollections = collections.filter((c) => {
    if (params.genre && params.genre !== 'All') {
      if (!c.genres.some((g) => g.toLowerCase() === params.genre!.toLowerCase())) return false;
    }
    if (params.topic && params.topic !== 'All') {
      if (c.themeTag.toLowerCase() !== params.topic.toLowerCase()) return false;
    }
    if (!qLower) return true;
    const hay = `${c.title} ${c.description} ${c.themeTag} ${c.genres.join(' ')}`.toLowerCase();
    return hay.includes(qLower) || (terms.length > 0 && terms.every((t) => hay.includes(t)));
  });

  // Filter Public Reading Lists
  let matchedLists: ReadingList[] = [];
  if (publicListRows.length > 0) {
    const listIds = publicListRows.map((l) => l.id);
    const ownerUids = Array.from(new Set(publicListRows.map((l) => l.ownerUid)));
    const [listItems, listOwners, listFollows] = await Promise.all([
      db
        .select()
        .from(readingListItems)
        .where(inArray(readingListItems.listId, listIds))
        .orderBy(asc(readingListItems.position)),
      db.select().from(users).where(inArray(users.uid, ownerUids)),
      db
        .select({ listId: readingListFollows.listId, count: sql<number>`count(*)::int` })
        .from(readingListFollows)
        .where(inArray(readingListFollows.listId, listIds))
        .groupBy(readingListFollows.listId),
    ]);
    const ownerMap = new Map(listOwners.map((u) => [u.uid, mapUserRow(u, params.viewerUid, 0, 0)]));
    const followMap = new Map(listFollows.map((f) => [f.listId, f.count]));
    const pubById = new Map(hydratedPubs.map((p) => [p.id, p]));
    const itemsMap = new Map<string, string[]>();
    for (const item of listItems) {
      const arr = itemsMap.get(item.listId) ?? [];
      arr.push(item.publicationId);
      itemsMap.set(item.listId, arr);
    }

    matchedLists = publicListRows
      .map((l) => {
        const ids = itemsMap.get(l.id) ?? [];
        const pubs = ids.map((id) => pubById.get(id)).filter((p): p is Publication => Boolean(p));
        return {
          id: l.id,
          title: l.title,
          description: l.description,
          coverImage: l.coverImage,
          ownerId: l.ownerUid,
          owner: ownerMap.get(l.ownerUid),
          isPublic: l.isPublic,
          followersCount: followMap.get(l.id) ?? 0,
          publicationIds: ids,
          publications: pubs,
          updatedAt: formatDateLabel(l.updatedAt),
        } as ReadingList;
      })
      .filter((l) => {
        if (!qLower) return true;
        const pubTitles = (l.publications ?? []).map((p) => p.title).join(' ');
        const hay =
          `${l.title} ${l.description} ${l.owner?.displayName ?? ''} ${l.owner?.handle ?? ''} ${pubTitles}`.toLowerCase();
        return hay.includes(qLower) || (terms.length > 0 && terms.every((t) => hay.includes(t)));
      })
      .slice(0, 12);
  }

  return {
    query,
    publications: matchedPubs.slice(0, 48),
    writers: matchedWriters,
    collections: matchedCollections.slice(0, 12),
    readingLists: matchedLists,
    suggestions,
  };
}

// ============================================================================
// 8. Reader Reviews & Ratings (Verified Reader, No Duplicates, Anti-Manipulation)
// ============================================================================

async function checkVerifiedReaderStatus(
  viewerUid: string,
  publicationId: string,
  parentBookId: string | null,
): Promise<'purchase' | 'completion' | null> {
  const pubIdsToCheck = parentBookId ? [publicationId, parentBookId] : [publicationId];

  const [entitlementRows, purchaseRows, progressRows] = await Promise.all([
    db
      .select({ id: contentEntitlements.id })
      .from(contentEntitlements)
      .where(
        and(
          eq(contentEntitlements.buyerUid, viewerUid),
          inArray(contentEntitlements.publicationId, pubIdsToCheck),
          eq(contentEntitlements.status, 'active'),
        ),
      )
      .limit(1),
    db
      .select({ id: purchases.id })
      .from(purchases)
      .where(
        and(
          eq(purchases.buyerUid, viewerUid),
          inArray(purchases.publicationId, pubIdsToCheck),
          eq(purchases.status, 'completed'),
        ),
      )
      .limit(1),
    db
      .select({ percent: readingProgress.percent })
      .from(readingProgress)
      .where(
        and(
          eq(readingProgress.userUid, viewerUid),
          eq(readingProgress.publicationId, publicationId),
        ),
      )
      .limit(1),
  ]);

  if (entitlementRows.length > 0 || purchaseRows.length > 0) return 'purchase';
  if ((progressRows[0]?.percent ?? 0) >= 85) return 'completion';
  return null;
}

export async function listPublicationReviews(
  publicationId: string,
  viewerUid?: string,
  viewerRole?: string,
): Promise<PublicationReviewsSummary> {
  const pubRows = await db
    .select({
      id: publications.id,
      authorUid: publications.authorUid,
      parentBookId: publications.parentBookId,
      status: publications.status,
      title: publications.title,
      slug: publications.slug,
    })
    .from(publications)
    .where(or(eq(publications.id, publicationId), eq(publications.slug, publicationId)))
    .limit(1);
  if (pubRows.length === 0) throw new AppError(404, 'Publication not found.');
  const pub = pubRows[0];

  const isAdmin = viewerRole === 'admin' || viewerRole === 'super_admin';
  const reviewRows = await db
    .select()
    .from(publicationReviews)
    .where(
      isAdmin
        ? eq(publicationReviews.publicationId, pub.id)
        : and(
            eq(publicationReviews.publicationId, pub.id),
            eq(publicationReviews.status, 'published'),
          ),
    )
    .orderBy(desc(publicationReviews.createdAt));

  const reviewIds = reviewRows.map((r) => r.id);
  const reviewerUids = Array.from(new Set(reviewRows.map((r) => r.reviewerUid)));

  const [reviewerRows, helpfulCounts, viewerHelpfulRows, viewerVerifiedVia] = await Promise.all([
    reviewerUids.length > 0
      ? db.select().from(users).where(inArray(users.uid, reviewerUids))
      : Promise.resolve([]),
    reviewIds.length > 0
      ? db
          .select({ reviewId: reviewHelpfulVotes.reviewId, count: sql<number>`count(*)::int` })
          .from(reviewHelpfulVotes)
          .where(inArray(reviewHelpfulVotes.reviewId, reviewIds))
          .groupBy(reviewHelpfulVotes.reviewId)
      : Promise.resolve([]),
    viewerUid && reviewIds.length > 0
      ? db
          .select({ reviewId: reviewHelpfulVotes.reviewId })
          .from(reviewHelpfulVotes)
          .where(
            and(
              eq(reviewHelpfulVotes.userUid, viewerUid),
              inArray(reviewHelpfulVotes.reviewId, reviewIds),
            ),
          )
      : Promise.resolve([]),
    viewerUid && viewerUid !== pub.authorUid
      ? checkVerifiedReaderStatus(viewerUid, pub.id, pub.parentBookId)
      : Promise.resolve(null),
  ]);

  const reviewerMap = new Map(
    reviewerRows.map((u) => [u.uid, mapUserRow(u, viewerUid, 0, 0)]),
  );
  const helpfulMap = new Map(helpfulCounts.map((r) => [r.reviewId, r.count]));
  const viewerHelpfulSet = new Set(viewerHelpfulRows.map((r) => r.reviewId));

  const distribution: Record<1 | 2 | 3 | 4 | 5, number> = { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 };
  let ratingSum = 0;
  let publishedCount = 0;
  let verifiedCount = 0;

  const items: PublicationReviewItem[] = reviewRows.map((r) => {
    if (r.status === 'published') {
      const clamped = Math.max(1, Math.min(5, r.rating)) as 1 | 2 | 3 | 4 | 5;
      distribution[clamped] += 1;
      ratingSum += clamped;
      publishedCount += 1;
      if (r.isVerifiedReader) verifiedCount += 1;
    }
    const isAuthorOfReview = Boolean(viewerUid && viewerUid === r.reviewerUid);
    return {
      id: r.id,
      publicationId: r.publicationId,
      publicationTitle: pub.title,
      publicationSlug: pub.slug,
      reviewerId: r.reviewerUid,
      reviewer: reviewerMap.get(r.reviewerUid),
      rating: r.rating,
      title: r.title,
      body: r.body,
      isVerifiedReader: r.isVerifiedReader,
      verifiedVia:
        r.verifiedVia === 'purchase' || r.verifiedVia === 'completion' ? r.verifiedVia : null,
      status: (VALID_REVIEW_STATUSES.has(r.status) ? r.status : 'published') as
        | 'published'
        | 'hidden'
        | 'removed',
      moderationNote: isAdmin || isAuthorOfReview ? r.moderationNote : null,
      helpfulCount: helpfulMap.get(r.id) ?? 0,
      isHelpfulByViewer: viewerHelpfulSet.has(r.id),
      canEdit: isAuthorOfReview,
      // Writers CANNOT delete readers' reviews — only review author or platform admin
      canDelete: isAuthorOfReview || isAdmin,
      createdAt: formatRelativeTime(r.createdAt),
      updatedAt: formatRelativeTime(r.updatedAt),
      isEdited: r.updatedAt.getTime() > r.createdAt.getTime() + 1000,
    };
  });

  // Sort by helpful count desc, verified readers first, then recency
  items.sort((a, b) => {
    if (b.helpfulCount !== a.helpfulCount) return b.helpfulCount - a.helpfulCount;
    if (a.isVerifiedReader !== b.isVerifiedReader) return a.isVerifiedReader ? -1 : 1;
    return 0;
  });

  const viewerReview = viewerUid ? items.find((r) => r.reviewerId === viewerUid) ?? null : null;
  const viewerCanReview = Boolean(
    viewerUid && pub.status === 'published' && viewerUid !== pub.authorUid,
  );

  return {
    averageRating: publishedCount > 0 ? Number((ratingSum / publishedCount).toFixed(2)) : null,
    reviewsCount: publishedCount,
    verifiedReviewsCount: verifiedCount,
    distribution,
    reviews: items,
    viewerReview,
    viewerCanReview,
    viewerVerifiedVia,
  };
}

export async function createPublicationReviewRecord(
  reviewerUid: string,
  publicationId: string,
  input: { rating: number; title?: string; body: string },
): Promise<PublicationReviewItem> {
  const pubRows = await db
    .select()
    .from(publications)
    .where(or(eq(publications.id, publicationId), eq(publications.slug, publicationId)))
    .limit(1);
  if (pubRows.length === 0) throw new AppError(404, 'Publication not found.');
  const pub = pubRows[0];

  if (pub.status !== 'published') {
    throw new AppError(400, 'Only published works can be reviewed.');
  }
  if (pub.authorUid === reviewerUid) {
    throw new AppError(403, 'Writers cannot rate or review their own publications.');
  }

  const rating = Math.round(Number(input.rating));
  if (!Number.isFinite(rating) || rating < 1 || rating > 5) {
    throw new AppError(400, 'Please choose a star rating between 1 and 5.');
  }
  const title = String(input.title ?? '').trim().slice(0, 120);
  const body = String(input.body ?? '').trim().slice(0, 3000);
  if (body.length < 10) {
    throw new AppError(400, 'Please write a short review of at least 10 characters.');
  }

  // Strictly prevent duplicate reviews from the same reader
  const existing = await db
    .select({ id: publicationReviews.id })
    .from(publicationReviews)
    .where(
      and(
        eq(publicationReviews.publicationId, pub.id),
        eq(publicationReviews.reviewerUid, reviewerUid),
      ),
    )
    .limit(1);
  if (existing.length > 0) {
    throw new AppError(
      409,
      'You have already reviewed this publication. Edit your existing review instead.',
    );
  }

  const verifiedVia = await checkVerifiedReaderStatus(reviewerUid, pub.id, pub.parentBookId);
  const id = `rev-${crypto.randomUUID()}`;
  const now = new Date();

  const [inserted] = await db
    .insert(publicationReviews)
    .values({
      id,
      publicationId: pub.id,
      reviewerUid,
      rating,
      title,
      body,
      isVerifiedReader: Boolean(verifiedVia),
      verifiedVia,
      status: 'published',
      createdAt: now,
      updatedAt: now,
    })
    .returning();

  await createNotificationIfAllowed({
    recipientUid: pub.authorUid,
    actorUid: reviewerUid,
    type: 'review',
    publicationId: pub.id,
    reviewId: id,
    dedupeKey: `review:${pub.id}:${reviewerUid}`,
    message: `left a ${rating}-star review on "${pub.title}"`,
  });

  const reviewerRows = await db.select().from(users).where(eq(users.uid, reviewerUid)).limit(1);
  return {
    id: inserted.id,
    publicationId: pub.id,
    publicationTitle: pub.title,
    publicationSlug: pub.slug,
    reviewerId: reviewerUid,
    reviewer: reviewerRows[0] ? mapUserRow(reviewerRows[0], reviewerUid, 0, 0) : undefined,
    rating: inserted.rating,
    title: inserted.title,
    body: inserted.body,
    isVerifiedReader: inserted.isVerifiedReader,
    verifiedVia,
    status: 'published',
    helpfulCount: 0,
    isHelpfulByViewer: false,
    canEdit: true,
    canDelete: true,
    createdAt: 'Just now',
    updatedAt: 'Just now',
    isEdited: false,
  };
}

export async function updatePublicationReviewRecord(
  reviewerUid: string,
  reviewId: string,
  input: { rating?: number; title?: string; body?: string },
): Promise<PublicationReviewItem> {
  const existing = await db
    .select()
    .from(publicationReviews)
    .where(eq(publicationReviews.id, reviewId))
    .limit(1);
  if (existing.length === 0) throw new AppError(404, 'Review not found.');
  const rev = existing[0];
  if (rev.reviewerUid !== reviewerUid) {
    throw new AppError(403, 'You can only edit your own review.');
  }

  const rating =
    input.rating !== undefined ? Math.round(Number(input.rating)) : rev.rating;
  if (!Number.isFinite(rating) || rating < 1 || rating > 5) {
    throw new AppError(400, 'Star rating must be between 1 and 5.');
  }
  const title =
    input.title !== undefined ? String(input.title).trim().slice(0, 120) : rev.title;
  const body =
    input.body !== undefined ? String(input.body).trim().slice(0, 3000) : rev.body;
  if (body.length < 10) {
    throw new AppError(400, 'Review text must be at least 10 characters.');
  }

  const pubRows = await db
    .select({ id: publications.id, parentBookId: publications.parentBookId, title: publications.title, slug: publications.slug })
    .from(publications)
    .where(eq(publications.id, rev.publicationId))
    .limit(1);
  const verifiedVia = pubRows[0]
    ? await checkVerifiedReaderStatus(reviewerUid, pubRows[0].id, pubRows[0].parentBookId)
    : null;

  const updatedAt = new Date(Math.max(Date.now(), rev.createdAt.getTime() + 2000));
  const [updated] = await db
    .update(publicationReviews)
    .set({
      rating,
      title,
      body,
      isVerifiedReader: Boolean(verifiedVia) || rev.isVerifiedReader,
      verifiedVia: verifiedVia ?? rev.verifiedVia,
      updatedAt,
    })
    .where(and(eq(publicationReviews.id, reviewId), eq(publicationReviews.reviewerUid, reviewerUid)))
    .returning();

  const [reviewerRows, helpfulRow] = await Promise.all([
    db.select().from(users).where(eq(users.uid, reviewerUid)).limit(1),
    db
      .select({ count: sql<number>`count(*)::int` })
      .from(reviewHelpfulVotes)
      .where(eq(reviewHelpfulVotes.reviewId, reviewId)),
  ]);

  return {
    id: updated.id,
    publicationId: updated.publicationId,
    publicationTitle: pubRows[0]?.title,
    publicationSlug: pubRows[0]?.slug,
    reviewerId: reviewerUid,
    reviewer: reviewerRows[0] ? mapUserRow(reviewerRows[0], reviewerUid, 0, 0) : undefined,
    rating: updated.rating,
    title: updated.title,
    body: updated.body,
    isVerifiedReader: updated.isVerifiedReader,
    verifiedVia:
      updated.verifiedVia === 'purchase' || updated.verifiedVia === 'completion'
        ? updated.verifiedVia
        : null,
    status: updated.status as 'published' | 'hidden' | 'removed',
    helpfulCount: helpfulRow[0]?.count ?? 0,
    isHelpfulByViewer: false,
    canEdit: true,
    canDelete: true,
    createdAt: formatRelativeTime(updated.createdAt),
    updatedAt: 'Just now',
    isEdited: true,
  };
}

export async function deletePublicationReviewRecord(
  actorUid: string,
  actorRole: string,
  reviewId: string,
): Promise<void> {
  const existing = await db
    .select()
    .from(publicationReviews)
    .where(eq(publicationReviews.id, reviewId))
    .limit(1);
  if (existing.length === 0) throw new AppError(404, 'Review not found.');

  // Strictly enforce anti-manipulation: only the review author or an admin may delete a review.
  if (existing[0].reviewerUid !== actorUid && actorRole !== 'admin' && actorRole !== 'super_admin') {
    throw new AppError(
      403,
      'Writers cannot delete reader reviews. Report inappropriate reviews for admin moderation.',
    );
  }

  await db.delete(publicationReviews).where(eq(publicationReviews.id, reviewId));
}

export async function toggleReviewHelpfulRecord(
  userUid: string,
  reviewId: string,
): Promise<{ helpful: boolean; helpfulCount: number }> {
  const revRows = await db
    .select({
      id: publicationReviews.id,
      reviewerUid: publicationReviews.reviewerUid,
      publicationId: publicationReviews.publicationId,
      status: publicationReviews.status,
    })
    .from(publicationReviews)
    .where(eq(publicationReviews.id, reviewId))
    .limit(1);
  if (revRows.length === 0 || revRows[0].status !== 'published') {
    throw new AppError(404, 'Review not found.');
  }
  if (revRows[0].reviewerUid === userUid) {
    throw new AppError(400, 'You cannot mark your own review as helpful.');
  }

  const existing = await db
    .select()
    .from(reviewHelpfulVotes)
    .where(
      and(eq(reviewHelpfulVotes.reviewId, reviewId), eq(reviewHelpfulVotes.userUid, userUid)),
    )
    .limit(1);

  let helpful = false;
  if (existing.length > 0) {
    await db
      .delete(reviewHelpfulVotes)
      .where(
        and(eq(reviewHelpfulVotes.reviewId, reviewId), eq(reviewHelpfulVotes.userUid, userUid)),
      );
  } else {
    await db.insert(reviewHelpfulVotes).values({ reviewId, userUid });
    helpful = true;
    const pubRows = await db
      .select({ title: publications.title })
      .from(publications)
      .where(eq(publications.id, revRows[0].publicationId))
      .limit(1);
    await createNotificationIfAllowed({
      recipientUid: revRows[0].reviewerUid,
      actorUid: userUid,
      type: 'review_helpful',
      publicationId: revRows[0].publicationId,
      reviewId,
      dedupeKey: `revhelp:${reviewId}:${userUid}`,
      message: `found your review of "${pubRows[0]?.title ?? 'a publication'}" helpful`,
    });
  }

  const countRow = await db
    .select({ count: sql<number>`count(*)::int` })
    .from(reviewHelpfulVotes)
    .where(eq(reviewHelpfulVotes.reviewId, reviewId));

  return { helpful, helpfulCount: countRow[0]?.count ?? 0 };
}

export async function reportPublicationReviewRecord(
  reporterUid: string,
  reviewId: string,
  input: { reason: string; details?: string },
): Promise<{ id: string }> {
  const revRows = await db
    .select({ id: publicationReviews.id })
    .from(publicationReviews)
    .where(eq(publicationReviews.id, reviewId))
    .limit(1);
  if (revRows.length === 0) throw new AppError(404, 'Review not found.');

  const reason = String(input.reason ?? '').trim().slice(0, 120);
  if (!reason) throw new AppError(400, 'Please select a reason for reporting this review.');
  const details = String(input.details ?? '').trim().slice(0, 1200);

  const id = `rrep-${crypto.randomUUID()}`;
  await db.insert(reviewReports).values({
    id,
    reviewId,
    reporterUid,
    reason,
    details,
    status: 'open',
  });
  return { id };
}

// ============================================================================
// 9. Enhanced Reading Lists (Edit, Delete, Reorder Items, Follow Public Lists)
// ============================================================================

export async function updateReadingListRecord(
  ownerUid: string,
  listId: string,
  input: {
    title?: string;
    description?: string;
    coverImage?: string | null;
    isPublic?: boolean;
  },
): Promise<{ id: string; title: string; description: string; coverImage: string | null; isPublic: boolean }> {
  const existing = await db
    .select()
    .from(readingLists)
    .where(eq(readingLists.id, listId))
    .limit(1);
  if (existing.length === 0 || existing[0].ownerUid !== ownerUid) {
    throw new AppError(403, 'Reading list not found or access denied.');
  }

  const nextTitle =
    typeof input.title === 'string'
      ? input.title.trim().slice(0, 80)
      : existing[0].title;
  if (!nextTitle) throw new AppError(400, 'Reading list title cannot be empty.');
  const nextDescription =
    typeof input.description === 'string'
      ? input.description.trim().slice(0, 240)
      : existing[0].description;
  const nextCover =
    input.coverImage !== undefined
      ? input.coverImage
        ? sanitizeSafeUrl(input.coverImage)
        : null
      : existing[0].coverImage;
  const nextPublic =
    typeof input.isPublic === 'boolean' ? input.isPublic : existing[0].isPublic;

  await db
    .update(readingLists)
    .set({
      title: nextTitle,
      description: nextDescription,
      coverImage: nextCover,
      isPublic: nextPublic,
      updatedAt: new Date(),
    })
    .where(and(eq(readingLists.id, listId), eq(readingLists.ownerUid, ownerUid)));

  // If switched to private, remove non-owner followers so private lists cannot remain followed
  if (!nextPublic) {
    await db.delete(readingListFollows).where(eq(readingListFollows.listId, listId));
  }

  return {
    id: listId,
    title: nextTitle,
    description: nextDescription,
    coverImage: nextCover,
    isPublic: nextPublic,
  };
}

export async function deleteReadingListRecord(ownerUid: string, listId: string): Promise<void> {
  const deleted = await db
    .delete(readingLists)
    .where(and(eq(readingLists.id, listId), eq(readingLists.ownerUid, ownerUid)))
    .returning({ id: readingLists.id });
  if (deleted.length === 0) {
    throw new AppError(403, 'Reading list not found or access denied.');
  }
}

export async function reorderReadingListItemsRecord(
  ownerUid: string,
  listId: string,
  orderedPublicationIds: string[],
): Promise<{ publicationIds: string[] }> {
  const list = await db
    .select({ id: readingLists.id, ownerUid: readingLists.ownerUid })
    .from(readingLists)
    .where(eq(readingLists.id, listId))
    .limit(1);
  if (list.length === 0 || list[0].ownerUid !== ownerUid) {
    throw new AppError(403, 'Reading list not found or access denied.');
  }

  const uniqueIds = Array.from(new Set(orderedPublicationIds.filter(Boolean)));
  for (let i = 0; i < uniqueIds.length; i++) {
    await db
      .update(readingListItems)
      .set({ position: i })
      .where(
        and(
          eq(readingListItems.listId, listId),
          eq(readingListItems.publicationId, uniqueIds[i]),
        ),
      );
  }
  await db
    .update(readingLists)
    .set({ updatedAt: new Date() })
    .where(eq(readingLists.id, listId));

  return { publicationIds: uniqueIds };
}

export async function toggleFollowReadingListRecord(
  userUid: string,
  listId: string,
): Promise<{ following: boolean; followersCount: number }> {
  const listRows = await db
    .select()
    .from(readingLists)
    .where(eq(readingLists.id, listId))
    .limit(1);
  if (listRows.length === 0) throw new AppError(404, 'Reading list not found.');
  const list = listRows[0];
  if (!list.isPublic || list.isHiddenByAdmin) {
    throw new AppError(403, 'Private reading lists cannot be followed.');
  }
  if (list.ownerUid === userUid) {
    throw new AppError(400, 'You already own this reading list.');
  }

  const existing = await db
    .select()
    .from(readingListFollows)
    .where(
      and(eq(readingListFollows.listId, listId), eq(readingListFollows.userUid, userUid)),
    )
    .limit(1);

  let following = false;
  if (existing.length > 0) {
    await db
      .delete(readingListFollows)
      .where(
        and(eq(readingListFollows.listId, listId), eq(readingListFollows.userUid, userUid)),
      );
  } else {
    await db.insert(readingListFollows).values({ listId, userUid });
    following = true;
    await createNotificationIfAllowed({
      recipientUid: list.ownerUid,
      actorUid: userUid,
      type: 'list_follow',
      readingListId: list.id,
      dedupeKey: `listfollow:${list.id}:${userUid}`,
      message: `started following your reading list "${list.title}"`,
    });
  }

  const countRow = await db
    .select({ count: sql<number>`count(*)::int` })
    .from(readingListFollows)
    .where(eq(readingListFollows.listId, listId));

  return { following, followersCount: countRow[0]?.count ?? 0 };
}

// ============================================================================
// 10. Curated Editorial Collections (Public, Followable, Scheduled, Admin CRUD)
// ============================================================================

export async function listCuratedCollections(params: {
  viewerUid?: string;
  includeUnpublishedForAdmin?: boolean;
  featuredOnly?: boolean;
  genre?: string;
  limit?: number;
}): Promise<CuratedCollectionItem[]> {
  const now = new Date();
  const limit = Math.max(1, Math.min(50, params.limit ?? 24));
  const rows = await db
    .select()
    .from(curatedCollections)
    .orderBy(desc(curatedCollections.isFeatured), asc(curatedCollections.sortOrder), desc(curatedCollections.updatedAt))
    .limit(80);

  const filtered = rows
    .filter((c) => {
      if (!params.includeUnpublishedForAdmin) {
        const isLive =
          c.status === 'published' ||
          (c.status === 'scheduled' && c.publishAt !== null && c.publishAt <= now);
        if (!isLive) return false;
      }
      if (params.featuredOnly && !c.isFeatured) return false;
      if (
        params.genre &&
        params.genre !== 'All' &&
        !(c.genres ?? []).some((g) => g.toLowerCase() === params.genre!.toLowerCase())
      ) {
        return false;
      }
      return true;
    })
    .slice(0, limit);

  if (filtered.length === 0) return [];
  const colIds = filtered.map((c) => c.id);

  const [itemRows, followCounts, viewerFollows] = await Promise.all([
    db
      .select()
      .from(collectionPublications)
      .where(inArray(collectionPublications.collectionId, colIds))
      .orderBy(asc(collectionPublications.position), desc(collectionPublications.addedAt)),
    db
      .select({ collectionId: collectionFollows.collectionId, count: sql<number>`count(*)::int` })
      .from(collectionFollows)
      .where(inArray(collectionFollows.collectionId, colIds))
      .groupBy(collectionFollows.collectionId),
    params.viewerUid
      ? db
          .select({ collectionId: collectionFollows.collectionId })
          .from(collectionFollows)
          .where(
            and(
              eq(collectionFollows.userUid, params.viewerUid),
              inArray(collectionFollows.collectionId, colIds),
            ),
          )
      : Promise.resolve([]),
  ]);

  const previewPubIds = Array.from(new Set(itemRows.map((i) => i.publicationId))).slice(0, 60);
  const pubRows =
    previewPubIds.length > 0
      ? await db
          .select()
          .from(publications)
          .where(and(inArray(publications.id, previewPubIds), eq(publications.status, 'published')))
      : [];
  const hydratedPubs = await hydratePublications(pubRows, params.viewerUid);
  const pubMap = new Map(hydratedPubs.map((p) => [p.id, p]));

  const itemsByCol = new Map<string, string[]>();
  for (const item of itemRows) {
    if (!pubMap.has(item.publicationId)) continue;
    const arr = itemsByCol.get(item.collectionId) ?? [];
    arr.push(item.publicationId);
    itemsByCol.set(item.collectionId, arr);
  }
  const followMap = new Map(followCounts.map((r) => [r.collectionId, r.count]));
  const viewerFollowSet = new Set(viewerFollows.map((r) => r.collectionId));

  return filtered.map((c) => {
    const pubIds = itemsByCol.get(c.id) ?? [];
    return {
      id: c.id,
      slug: c.slug,
      title: c.title,
      description: c.description,
      coverImage: c.coverImage,
      coverTheme: (VALID_THEMES.has(c.coverTheme as CoverTheme)
        ? c.coverTheme
        : 'teal') as CoverTheme,
      themeTag: c.themeTag,
      genres: c.genres ?? [],
      status: (VALID_COLLECTION_STATUSES.has(c.status) ? c.status : 'draft') as
        | 'draft'
        | 'scheduled'
        | 'published'
        | 'archived',
      isFeatured: c.isFeatured,
      publishAt: c.publishAt ? c.publishAt.toISOString() : null,
      sortOrder: c.sortOrder,
      publicationsCount: pubIds.length,
      followersCount: followMap.get(c.id) ?? 0,
      isFollowing: viewerFollowSet.has(c.id),
      previewPublications: pubIds
        .slice(0, 3)
        .map((id) => pubMap.get(id))
        .filter((p): p is Publication => Boolean(p)),
      updatedAt: formatDateLabel(c.updatedAt),
    };
  });
}

export async function getCuratedCollectionDetail(
  slugOrId: string,
  viewerUid?: string,
  isAdmin = false,
): Promise<CuratedCollectionDetail | null> {
  const key = slugOrId.trim();
  const rows = await db
    .select()
    .from(curatedCollections)
    .where(or(eq(curatedCollections.slug, key), eq(curatedCollections.id, key)))
    .limit(1);
  if (rows.length === 0) return null;
  const col = rows[0];
  const now = new Date();
  const isLive =
    col.status === 'published' ||
    (col.status === 'scheduled' && col.publishAt !== null && col.publishAt <= now);

  if (!isLive && !isAdmin) {
    throw new AppError(404, 'Collection not found.');
  }

  const [itemRows, followCountRow, viewerFollowRow] = await Promise.all([
    db
      .select()
      .from(collectionPublications)
      .where(eq(collectionPublications.collectionId, col.id))
      .orderBy(asc(collectionPublications.position), desc(collectionPublications.addedAt)),
    db
      .select({ count: sql<number>`count(*)::int` })
      .from(collectionFollows)
      .where(eq(collectionFollows.collectionId, col.id)),
    viewerUid
      ? db
          .select({ collectionId: collectionFollows.collectionId })
          .from(collectionFollows)
          .where(
            and(
              eq(collectionFollows.collectionId, col.id),
              eq(collectionFollows.userUid, viewerUid),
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
  const hydratedPubs = await hydratePublications(pubRows, viewerUid);
  const pubMap = new Map(hydratedPubs.map((p) => [p.id, p]));

  const items = itemRows
    .map((item) => {
      const pub = pubMap.get(item.publicationId);
      if (!pub) return null;
      return {
        position: item.position,
        curatorNote: item.curatorNote,
        publication: pub,
      };
    })
    .filter((x): x is NonNullable<typeof x> => Boolean(x));

  return {
    id: col.id,
    slug: col.slug,
    title: col.title,
    description: col.description,
    coverImage: col.coverImage,
    coverTheme: (VALID_THEMES.has(col.coverTheme as CoverTheme)
      ? col.coverTheme
      : 'teal') as CoverTheme,
    themeTag: col.themeTag,
    genres: col.genres ?? [],
    status: col.status as 'draft' | 'scheduled' | 'published' | 'archived',
    isFeatured: col.isFeatured,
    publishAt: col.publishAt ? col.publishAt.toISOString() : null,
    sortOrder: col.sortOrder,
    publicationsCount: items.length,
    followersCount: followCountRow[0]?.count ?? 0,
    isFollowing: viewerFollowRow.length > 0,
    updatedAt: formatDateLabel(col.updatedAt),
    items,
  };
}

export async function toggleFollowCollectionRecord(
  userUid: string,
  collectionId: string,
): Promise<{ following: boolean; followersCount: number }> {
  const colRows = await db
    .select()
    .from(curatedCollections)
    .where(eq(curatedCollections.id, collectionId))
    .limit(1);
  if (colRows.length === 0) throw new AppError(404, 'Collection not found.');

  const existing = await db
    .select()
    .from(collectionFollows)
    .where(
      and(
        eq(collectionFollows.collectionId, collectionId),
        eq(collectionFollows.userUid, userUid),
      ),
    )
    .limit(1);

  let following = false;
  if (existing.length > 0) {
    await db
      .delete(collectionFollows)
      .where(
        and(
          eq(collectionFollows.collectionId, collectionId),
          eq(collectionFollows.userUid, userUid),
        ),
      );
  } else {
    await db.insert(collectionFollows).values({ collectionId, userUid });
    following = true;
  }

  const countRow = await db
    .select({ count: sql<number>`count(*)::int` })
    .from(collectionFollows)
    .where(eq(collectionFollows.collectionId, collectionId));
  return { following, followersCount: countRow[0]?.count ?? 0 };
}

// ============================================================================
// 11. Reading Page Recommendations Bundle
// ============================================================================

export async function getReadingRecommendations(
  publicationId: string,
  viewerUid?: string,
): Promise<ReadingRecommendationsBundle> {
  const pubRows = await db
    .select()
    .from(publications)
    .where(or(eq(publications.id, publicationId), eq(publications.slug, publicationId)))
    .limit(1);
  if (pubRows.length === 0) {
    return {
      recommendedNext: [],
      moreFromGenre: [],
      similarPublications: [],
      moreFromWriter: [],
    };
  }
  const current = pubRows[0];
  const currentGenres = new Set((current.genres ?? []).map((g) => g.toLowerCase()));
  const currentTags = new Set((current.tags ?? []).map((t) => t.toLowerCase()));

  const [recommendedNext, poolRows] = await Promise.all([
    getPersonalizedRecommendations({
      viewerUid,
      limit: 4,
      excludeIds: [current.id],
    }),
    db
      .select()
      .from(publications)
      .where(and(eq(publications.status, 'published'), eq(publications.discoveryHidden, false)))
      .orderBy(desc(publications.publishedAt))
      .limit(100),
  ]);

  const hydratedPool = await hydratePublications(
    poolRows.filter((r) => r.id !== current.id),
    viewerUid,
  );

  const moreFromWriter = hydratedPool
    .filter((p) => p.authorId === current.authorUid && p.format !== 'chapter')
    .slice(0, 4);

  const moreFromGenre = hydratedPool
    .filter(
      (p) =>
        p.authorId !== current.authorUid &&
        p.format !== 'chapter' &&
        p.genres.some((g) => currentGenres.has(g.toLowerCase())),
    )
    .slice(0, 4);

  const similarPublications = hydratedPool
    .filter((p) => p.format !== 'chapter')
    .map((p) => {
      let overlap = 0;
      for (const g of p.genres) if (currentGenres.has(g.toLowerCase())) overlap += 3;
      for (const t of p.tags) if (currentTags.has(t.toLowerCase())) overlap += 2;
      if (p.format === current.format) overlap += 1;
      if (p.authorId === current.authorUid) overlap -= 1; // keep similar works diverse
      return { p, overlap };
    })
    .filter((x) => x.overlap > 0)
    .sort((a, b) => b.overlap - a.overlap || b.p.likesCount - a.p.likesCount)
    .slice(0, 4)
    .map((x) => x.p);

  return {
    recommendedNext,
    moreFromGenre,
    similarPublications,
    moreFromWriter,
  };
}

// ============================================================================
// 12. Reader Profile Public Extras & Similar Readers (Strict Privacy Respect)
// ============================================================================

export async function getReaderPublicExtras(
  handleOrUid: string,
  viewerUid?: string,
): Promise<ReaderPublicExtras> {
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

  // 1. Public Reviews (strictly honors showPublicReviews)
  const canViewReviews = isOwner || target.showPublicReviews;
  let publicReviews: PublicationReviewItem[] = [];
  if (canViewReviews) {
    const revRows = await db
      .select()
      .from(publicationReviews)
      .where(
        and(
          eq(publicationReviews.reviewerUid, target.uid),
          eq(publicationReviews.status, 'published'),
        ),
      )
      .orderBy(desc(publicationReviews.createdAt))
      .limit(20);
    if (revRows.length > 0) {
      const pubIds = Array.from(new Set(revRows.map((r) => r.publicationId)));
      const revIds = revRows.map((r) => r.id);
      const [pubRows, helpfulCounts] = await Promise.all([
        db
          .select({ id: publications.id, title: publications.title, slug: publications.slug })
          .from(publications)
          .where(inArray(publications.id, pubIds)),
        db
          .select({ reviewId: reviewHelpfulVotes.reviewId, count: sql<number>`count(*)::int` })
          .from(reviewHelpfulVotes)
          .where(inArray(reviewHelpfulVotes.reviewId, revIds))
          .groupBy(reviewHelpfulVotes.reviewId),
      ]);
      const pubMap = new Map(pubRows.map((p) => [p.id, p]));
      const helpfulMap = new Map(helpfulCounts.map((h) => [h.reviewId, h.count]));
      const reviewerProfile = mapUserRow(target, viewerUid, 0, 0);
      publicReviews = revRows.map((r) => ({
        id: r.id,
        publicationId: r.publicationId,
        publicationTitle: pubMap.get(r.publicationId)?.title,
        publicationSlug: pubMap.get(r.publicationId)?.slug,
        reviewerId: r.reviewerUid,
        reviewer: reviewerProfile,
        rating: r.rating,
        title: r.title,
        body: r.body,
        isVerifiedReader: r.isVerifiedReader,
        verifiedVia:
          r.verifiedVia === 'purchase' || r.verifiedVia === 'completion' ? r.verifiedVia : null,
        status: 'published',
        helpfulCount: helpfulMap.get(r.id) ?? 0,
        isHelpfulByViewer: false,
        canEdit: isOwner,
        canDelete: isOwner,
        createdAt: formatRelativeTime(r.createdAt),
        updatedAt: formatRelativeTime(r.updatedAt),
        isEdited: r.updatedAt.getTime() > r.createdAt.getTime() + 1000,
      }));
    }
  }

  // 2. Public Reading Activity (strictly opt-in via showReadingActivity; NEVER expose private history if false)
  const canViewReadingActivity = isOwner || target.showReadingActivity;
  let publicReadingActivity: ReaderPublicExtras['publicReadingActivity'] = [];
  if (canViewReadingActivity) {
    const progRows = await db
      .select()
      .from(readingProgress)
      .where(eq(readingProgress.userUid, target.uid))
      .orderBy(desc(readingProgress.lastReadAt))
      .limit(8);
    if (progRows.length > 0) {
      const pubIds = progRows.map((p) => p.publicationId);
      const pubRows = await db
        .select()
        .from(publications)
        .where(and(inArray(publications.id, pubIds), eq(publications.status, 'published')));
      const hydrated = await hydratePublications(pubRows, viewerUid);
      const pubMap = new Map(hydrated.map((p) => [p.id, p]));
      publicReadingActivity = progRows
        .map((r) => {
          const pub = pubMap.get(r.publicationId);
          if (!pub) return null;
          return {
            publication: pub,
            percent: r.percent,
            lastReadAt: formatRelativeTime(r.lastReadAt),
          };
        })
        .filter((x): x is NonNullable<typeof x> => Boolean(x));
    }
  }

  // 3. Similar Readers (discover public readers who share reading interests)
  const targetInterests = new Set((target.readingInterests ?? []).map((i) => i.toLowerCase()));
  let similarReaders: SimilarReaderItem[] = [];
  if (targetInterests.size > 0) {
    const candidateUsers = await db
      .select()
      .from(users)
      .where(eq(users.profileVisibility, 'public'))
      .limit(80);
    const matched = candidateUsers
      .filter((u) => u.uid !== target.uid)
      .map((u) => {
        const shared = (u.readingInterests ?? []).filter((i) =>
          targetInterests.has(i.toLowerCase()),
        );
        return { u, shared };
      })
      .filter((x) => x.shared.length > 0)
      .sort((a, b) => b.shared.length - a.shared.length)
      .slice(0, 6);

    if (matched.length > 0) {
      const uids = matched.map((m) => m.u.uid);
      const [counts, listCounts, reviewCounts] = await Promise.all([
        getFollowCounts(uids),
        db
          .select({ ownerUid: readingLists.ownerUid, count: sql<number>`count(*)::int` })
          .from(readingLists)
          .where(
            and(
              inArray(readingLists.ownerUid, uids),
              eq(readingLists.isPublic, true),
              eq(readingLists.isHiddenByAdmin, false),
            ),
          )
          .groupBy(readingLists.ownerUid),
        db
          .select({ reviewerUid: publicationReviews.reviewerUid, count: sql<number>`count(*)::int` })
          .from(publicationReviews)
          .where(
            and(
              inArray(publicationReviews.reviewerUid, uids),
              eq(publicationReviews.status, 'published'),
            ),
          )
          .groupBy(publicationReviews.reviewerUid),
      ]);
      const listCountMap = new Map(listCounts.map((r) => [r.ownerUid, r.count]));
      const reviewCountMap = new Map(reviewCounts.map((r) => [r.reviewerUid, r.count]));
      similarReaders = matched.map((m) => ({
        reader: mapUserRow(
          m.u,
          viewerUid,
          counts.followers.get(m.u.uid) ?? 0,
          counts.following.get(m.u.uid) ?? 0,
        ),
        sharedInterests: m.shared,
        publicListsCount: listCountMap.get(m.u.uid) ?? 0,
        reviewsCount: reviewCountMap.get(m.u.uid) ?? 0,
      }));
    }
  }

  return {
    publicReviews,
    reviewsHiddenByPrivacy: !canViewReviews,
    publicReadingActivity,
    readingActivityHiddenByPrivacy: !canViewReadingActivity,
    similarReaders,
  };
}

// ============================================================================
// 13. Admin Discovery Analytics (Strictly Aggregated) & Editorial Controls
// ============================================================================

export async function getAdminDiscoveryDashboard(
  adminUid: string,
): Promise<AdminDiscoveryAnalyticsData> {
  const since7d = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000);

  const [
    eventAgg7d,
    saves7dRow,
    follows7dRow,
    reviewsTotalRow,
    reviews7dRow,
    listsTotalRow,
    lists7dRow,
    colFollowsTotalRow,
    topSearchRows,
    topSearchClickRows,
    colViews7dRows,
    rankingConfig,
    collections,
    trending,
    managedPubRows,
    managedUserRows,
    reportRows,
    recentReviewRows,
    publicListRows,
  ] = await Promise.all([
    db
      .select({ eventType: discoveryEvents.eventType, count: sql<number>`count(*)::int` })
      .from(discoveryEvents)
      .where(gte(discoveryEvents.createdAt, since7d))
      .groupBy(discoveryEvents.eventType),
    db
      .select({ count: sql<number>`count(*)::int` })
      .from(bookmarks)
      .where(gte(bookmarks.createdAt, since7d)),
    db
      .select({ count: sql<number>`count(*)::int` })
      .from(follows)
      .where(gte(follows.createdAt, since7d)),
    db
      .select({
        count: sql<number>`count(*)::int`,
        avg: sql<number>`round(avg(${publicationReviews.rating})::numeric, 2)::float`,
      })
      .from(publicationReviews)
      .where(eq(publicationReviews.status, 'published')),
    db
      .select({ count: sql<number>`count(*)::int` })
      .from(publicationReviews)
      .where(gte(publicationReviews.createdAt, since7d)),
    db
      .select({ count: sql<number>`count(*)::int` })
      .from(readingLists)
      .where(eq(readingLists.isPublic, true)),
    db
      .select({ count: sql<number>`count(*)::int` })
      .from(readingLists)
      .where(gte(readingLists.createdAt, since7d)),
    db.select({ count: sql<number>`count(*)::int` }).from(collectionFollows),
    db
      .select({
        query: discoveryEvents.queryText,
        count: sql<number>`count(*)::int`,
      })
      .from(discoveryEvents)
      .where(
        and(
          eq(discoveryEvents.eventType, 'search'),
          gte(discoveryEvents.createdAt, since7d),
        ),
      )
      .groupBy(discoveryEvents.queryText)
      .orderBy(desc(sql`count(*)`))
      .limit(12),
    db
      .select({
        query: discoveryEvents.queryText,
        count: sql<number>`count(*)::int`,
      })
      .from(discoveryEvents)
      .where(
        and(
          eq(discoveryEvents.eventType, 'search_click'),
          gte(discoveryEvents.createdAt, since7d),
        ),
      )
      .groupBy(discoveryEvents.queryText),
    db
      .select({
        collectionId: discoveryEvents.collectionId,
        count: sql<number>`count(*)::int`,
      })
      .from(discoveryEvents)
      .where(
        and(
          eq(discoveryEvents.eventType, 'collection_view'),
          gte(discoveryEvents.createdAt, since7d),
        ),
      )
      .groupBy(discoveryEvents.collectionId),
    getActiveRankingConfig(),
    listCuratedCollections({ viewerUid: adminUid, includeUnpublishedForAdmin: true, limit: 50 }),
    getTrendingRankings({ window: 'weekly', viewerUid: adminUid, limit: 8 }),
    db
      .select()
      .from(publications)
      .where(eq(publications.status, 'published'))
      .orderBy(desc(publications.isEditorPick), desc(publications.isLeadFeature), desc(publications.publishedAt))
      .limit(60),
    db.select().from(users).orderBy(desc(users.isFeaturedWriter), desc(users.isEmergingVoice), desc(users.createdAt)).limit(60),
    db.select().from(reviewReports).orderBy(desc(reviewReports.createdAt)).limit(40),
    db.select().from(publicationReviews).orderBy(desc(publicationReviews.createdAt)).limit(30),
    db
      .select()
      .from(readingLists)
      .where(eq(readingLists.isPublic, true))
      .orderBy(desc(readingLists.updatedAt))
      .limit(30),
  ]);

  const evtMap = new Map(eventAgg7d.map((r) => [r.eventType, r.count]));
  const searchClickMap = new Map(
    topSearchClickRows.filter((r) => r.query).map((r) => [r.query!, r.count]),
  );
  const colViewMap = new Map(
    colViews7dRows.filter((r) => r.collectionId).map((r) => [r.collectionId!, r.count]),
  );

  const managedPublications = await hydratePublications(managedPubRows, adminUid);
  const userCounts = await getFollowCounts(managedUserRows.map((u) => u.uid));
  const managedWriters = managedUserRows.map((u) =>
    mapUserRow(u, adminUid, userCounts.followers.get(u.uid) ?? 0, userCounts.following.get(u.uid) ?? 0),
  );

  // Hydrate review reports & recent reviews
  const involvedReviewIds = Array.from(
    new Set([...reportRows.map((r) => r.reviewId), ...recentReviewRows.map((r) => r.id)]),
  );
  const allReviewRows =
    involvedReviewIds.length > 0
      ? await db
          .select()
          .from(publicationReviews)
          .where(inArray(publicationReviews.id, involvedReviewIds))
      : [];
  const reviewMap = new Map(allReviewRows.map((r) => [r.id, r]));

  const involvedPubIds = Array.from(new Set(allReviewRows.map((r) => r.publicationId)));
  const involvedUserIds = Array.from(
    new Set([
      ...allReviewRows.map((r) => r.reviewerUid),
      ...reportRows.map((r) => r.reporterUid).filter((x): x is string => Boolean(x)),
      ...publicListRows.map((l) => l.ownerUid),
    ]),
  );

  const [involvedPubRows, involvedUserRows] = await Promise.all([
    involvedPubIds.length > 0
      ? db
          .select({ id: publications.id, title: publications.title, slug: publications.slug })
          .from(publications)
          .where(inArray(publications.id, involvedPubIds))
      : Promise.resolve([]),
    involvedUserIds.length > 0
      ? db.select().from(users).where(inArray(users.uid, involvedUserIds))
      : Promise.resolve([]),
  ]);
  const pubTitleMap = new Map(involvedPubRows.map((p) => [p.id, p]));
  const userLookup = new Map(involvedUserRows.map((u) => [u.uid, u]));

  const reviewReportsMapped: ReviewReportItem[] = reportRows.map((rep) => {
    const rev = reviewMap.get(rep.reviewId);
    const pub = rev ? pubTitleMap.get(rev.publicationId) : undefined;
    const reviewer = rev ? userLookup.get(rev.reviewerUid) : undefined;
    const reporter = rep.reporterUid ? userLookup.get(rep.reporterUid) : undefined;
    return {
      id: rep.id,
      reviewId: rep.reviewId,
      publicationId: rev?.publicationId ?? '',
      publicationTitle: pub?.title ?? 'Publication',
      publicationSlug: pub?.slug ?? '',
      reviewRating: rev?.rating ?? 0,
      reviewBody: rev?.body ?? '',
      reviewStatus: rev?.status ?? 'removed',
      reviewerHandle: reviewer?.handle ?? null,
      reporterHandle: reporter?.handle ?? null,
      reason: rep.reason,
      details: rep.details,
      status: (VALID_REPORT_STATUSES.has(rep.status) ? rep.status : 'open') as
        | 'open'
        | 'reviewing'
        | 'resolved'
        | 'dismissed',
      adminNote: rep.adminNote,
      createdAt: formatRelativeTime(rep.createdAt),
    };
  });

  const recentReviewsMapped: PublicationReviewItem[] = recentReviewRows.map((r) => {
    const pub = pubTitleMap.get(r.publicationId);
    const reviewer = userLookup.get(r.reviewerUid);
    return {
      id: r.id,
      publicationId: r.publicationId,
      publicationTitle: pub?.title ?? 'Publication',
      publicationSlug: pub?.slug ?? '',
      reviewerId: r.reviewerUid,
      reviewer: reviewer ? mapUserRow(reviewer, adminUid, 0, 0) : undefined,
      rating: r.rating,
      title: r.title,
      body: r.body,
      isVerifiedReader: r.isVerifiedReader,
      verifiedVia:
        r.verifiedVia === 'purchase' || r.verifiedVia === 'completion' ? r.verifiedVia : null,
      status: r.status as 'published' | 'hidden' | 'removed',
      moderationNote: r.moderationNote,
      helpfulCount: 0,
      isHelpfulByViewer: false,
      canEdit: false,
      canDelete: true,
      createdAt: formatRelativeTime(r.createdAt),
      updatedAt: formatRelativeTime(r.updatedAt),
      isEdited: r.updatedAt.getTime() > r.createdAt.getTime() + 1000,
    };
  });

  const publicReadingListsMapped: ReadingList[] = publicListRows.map((l) => {
    const owner = userLookup.get(l.ownerUid);
    return {
      id: l.id,
      title: l.title,
      description: l.description,
      coverImage: l.coverImage,
      ownerId: l.ownerUid,
      owner: owner ? mapUserRow(owner, adminUid, 0, 0) : undefined,
      isPublic: l.isPublic,
      isHiddenByAdmin: l.isHiddenByAdmin,
      publicationIds: [],
      updatedAt: formatDateLabel(l.updatedAt),
    };
  });

  return {
    kpis: {
      impressions7d: evtMap.get('impression') ?? 0,
      opens7d: evtMap.get('open') ?? 0,
      readStarts7d: evtMap.get('read_start') ?? 0,
      readCompletions7d: evtMap.get('read_complete') ?? 0,
      saves7d: saves7dRow[0]?.count ?? 0,
      follows7d: follows7dRow[0]?.count ?? 0,
      searches7d: evtMap.get('search') ?? 0,
      searchClicks7d: evtMap.get('search_click') ?? 0,
      recommendationClicks7d: evtMap.get('rec_click') ?? 0,
      reviewsTotal: reviewsTotalRow[0]?.count ?? 0,
      reviews7d: reviews7dRow[0]?.count ?? 0,
      averagePlatformRating:
        (reviewsTotalRow[0]?.count ?? 0) > 0 && reviewsTotalRow[0]?.avg
          ? Number(reviewsTotalRow[0].avg)
          : null,
      publicReadingListsTotal: listsTotalRow[0]?.count ?? 0,
      readingLists7d: lists7dRow[0]?.count ?? 0,
      collectionViews7d: evtMap.get('collection_view') ?? 0,
      collectionFollowsTotal: colFollowsTotalRow[0]?.count ?? 0,
    },
    topSearchQueries: topSearchRows
      .filter((r) => Boolean(r.query))
      .map((r) => ({
        query: r.query!,
        count: r.count,
        clicks: searchClickMap.get(r.query!) ?? 0,
      })),
    collectionPerformance: collections.map((c) => ({
      id: c.id,
      slug: c.slug,
      title: c.title,
      status: c.status,
      publicationsCount: c.publicationsCount,
      views7d: colViewMap.get(c.id) ?? 0,
      followersCount: c.followersCount,
    })),
    trendingSnapshot: trending.trendingPublications,
    rankingConfig,
    collections,
    managedPublications,
    managedWriters,
    reviewReports: reviewReportsMapped,
    recentReviews: recentReviewsMapped,
    publicReadingLists: publicReadingListsMapped,
  };
}

export async function adminSaveCuratedCollection(
  adminUid: string,
  input: {
    id?: string;
    title: string;
    description?: string;
    coverImage?: string | null;
    coverTheme?: CoverTheme;
    themeTag?: string;
    genres?: string[];
    status?: string;
    isFeatured?: boolean;
    publishAt?: string | null;
    sortOrder?: number;
  },
): Promise<CuratedCollectionItem> {
  const title = String(input.title ?? '').trim().slice(0, 120);
  if (!title) throw new AppError(400, 'Collection title is required.');
  const description = String(input.description ?? '').trim().slice(0, 600);
  const coverImage = input.coverImage ? sanitizeSafeUrl(input.coverImage) : null;
  const coverTheme: CoverTheme =
    input.coverTheme && VALID_THEMES.has(input.coverTheme) ? input.coverTheme : 'teal';
  const themeTag = String(input.themeTag ?? '').trim().slice(0, 60);
  const genres = Array.isArray(input.genres)
    ? input.genres.map((g) => String(g).trim().slice(0, 48)).filter(Boolean).slice(0, 5)
    : [];
  const status =
    input.status && VALID_COLLECTION_STATUSES.has(input.status) ? input.status : 'draft';
  const isFeatured = Boolean(input.isFeatured);
  const sortOrder = Number.isFinite(Number(input.sortOrder)) ? Math.floor(Number(input.sortOrder)) : 0;
  let publishAt: Date | null = null;
  if (input.publishAt) {
    const parsed = new Date(input.publishAt);
    if (!Number.isNaN(parsed.getTime())) publishAt = parsed;
  }

  const now = new Date();
  if (input.id) {
    const existing = await db
      .select()
      .from(curatedCollections)
      .where(eq(curatedCollections.id, input.id))
      .limit(1);
    if (existing.length === 0) throw new AppError(404, 'Collection not found.');
    await db
      .update(curatedCollections)
      .set({
        title,
        description,
        coverImage: input.coverImage !== undefined ? coverImage : existing[0].coverImage,
        coverTheme,
        themeTag,
        genres,
        status,
        isFeatured,
        publishAt,
        sortOrder,
        updatedAt: now,
      })
      .where(eq(curatedCollections.id, input.id));
    const list = await listCuratedCollections({
      viewerUid: adminUid,
      includeUnpublishedForAdmin: true,
      limit: 50,
    });
    const found = list.find((c) => c.id === input.id);
    if (!found) throw new AppError(404, 'Collection not found.');
    return found;
  }

  const id = `col-${crypto.randomUUID()}`;
  const baseSlug = slugify(title);
  const clash = await db
    .select({ id: curatedCollections.id })
    .from(curatedCollections)
    .where(eq(curatedCollections.slug, baseSlug))
    .limit(1);
  const slug = clash.length === 0 ? baseSlug : `${baseSlug}-${crypto.randomBytes(2).toString('hex')}`;

  await db.insert(curatedCollections).values({
    id,
    slug,
    title,
    description,
    coverImage,
    coverTheme,
    themeTag,
    genres,
    status,
    isFeatured,
    publishAt,
    sortOrder,
    createdByUid: adminUid,
    createdAt: now,
    updatedAt: now,
  });

  return {
    id,
    slug,
    title,
    description,
    coverImage,
    coverTheme,
    themeTag,
    genres,
    status: status as 'draft' | 'scheduled' | 'published' | 'archived',
    isFeatured,
    publishAt: publishAt ? publishAt.toISOString() : null,
    sortOrder,
    publicationsCount: 0,
    followersCount: 0,
    isFollowing: false,
    previewPublications: [],
    updatedAt: 'Just now',
  };
}

export async function adminUpdateCollectionItems(
  adminUid: string,
  collectionId: string,
  items: { publicationId: string; curatorNote?: string }[],
): Promise<CuratedCollectionDetail> {
  const colRows = await db
    .select()
    .from(curatedCollections)
    .where(eq(curatedCollections.id, collectionId))
    .limit(1);
  if (colRows.length === 0) throw new AppError(404, 'Collection not found.');
  const col = colRows[0];

  const existingItems = await db
    .select({ publicationId: collectionPublications.publicationId })
    .from(collectionPublications)
    .where(eq(collectionPublications.collectionId, collectionId));
  const previousIds = new Set(existingItems.map((e) => e.publicationId));

  const deduped: { publicationId: string; curatorNote: string }[] = [];
  const seen = new Set<string>();
  for (const item of items) {
    const pid = String(item.publicationId ?? '').trim();
    if (!pid || seen.has(pid)) continue;
    seen.add(pid);
    deduped.push({
      publicationId: pid,
      curatorNote: String(item.curatorNote ?? '').trim().slice(0, 280),
    });
  }

  await db
    .delete(collectionPublications)
    .where(eq(collectionPublications.collectionId, collectionId));

  if (deduped.length > 0) {
    await db.insert(collectionPublications).values(
      deduped.map((item, idx) => ({
        collectionId,
        publicationId: item.publicationId,
        position: idx,
        curatorNote: item.curatorNote,
      })),
    );
  }
  await db
    .update(curatedCollections)
    .set({ updatedAt: new Date() })
    .where(eq(curatedCollections.id, collectionId));

  // Notify collection followers if new publications were added to a published collection
  const addedPubIds = deduped.map((d) => d.publicationId).filter((id) => !previousIds.has(id));
  if (addedPubIds.length > 0 && col.status === 'published') {
    const followers = await db
      .select({ userUid: collectionFollows.userUid })
      .from(collectionFollows)
      .where(eq(collectionFollows.collectionId, collectionId))
      .limit(100);
    for (const f of followers) {
      await createNotificationIfAllowed({
        recipientUid: f.userUid,
        actorUid: adminUid,
        type: 'collection_update',
        collectionId: col.id,
        publicationId: addedPubIds[0],
        dedupeKey: `colupd:${col.id}:${addedPubIds[0]}:${f.userUid}`,
        message: `added ${addedPubIds.length === 1 ? 'a new work' : `${addedPubIds.length} new works`} to "${col.title}"`,
      });
    }
  }

  const detail = await getCuratedCollectionDetail(collectionId, adminUid, true);
  if (!detail) throw new AppError(404, 'Collection not found.');
  return detail;
}

export async function adminDeleteCuratedCollection(collectionId: string): Promise<void> {
  const deleted = await db
    .delete(curatedCollections)
    .where(eq(curatedCollections.id, collectionId))
    .returning({ id: curatedCollections.id });
  if (deleted.length === 0) throw new AppError(404, 'Collection not found.');
}

export async function adminUpdatePublicationDiscovery(
  publicationId: string,
  patch: {
    isLeadFeature?: boolean;
    isEditorPick?: boolean;
    discoveryHidden?: boolean;
  },
): Promise<{ id: string; isLeadFeature: boolean; isEditorPick: boolean; discoveryHidden: boolean }> {
  const existing = await db
    .select()
    .from(publications)
    .where(eq(publications.id, publicationId))
    .limit(1);
  if (existing.length === 0) throw new AppError(404, 'Publication not found.');

  const nextLead =
    typeof patch.isLeadFeature === 'boolean' ? patch.isLeadFeature : existing[0].isLeadFeature;
  const nextPick =
    typeof patch.isEditorPick === 'boolean' ? patch.isEditorPick : existing[0].isEditorPick;
  const nextHidden =
    typeof patch.discoveryHidden === 'boolean'
      ? patch.discoveryHidden
      : existing[0].discoveryHidden;

  await db
    .update(publications)
    .set({
      isLeadFeature: nextLead,
      isEditorPick: nextPick,
      discoveryHidden: nextHidden,
      updatedAt: new Date(),
    })
    .where(eq(publications.id, publicationId));

  return {
    id: publicationId,
    isLeadFeature: nextLead,
    isEditorPick: nextPick,
    discoveryHidden: nextHidden,
  };
}

export async function adminUpdateWriterDiscovery(
  targetUid: string,
  patch: { isEmergingVoice?: boolean; isFeaturedWriter?: boolean },
): Promise<{ uid: string; isEmergingVoice: boolean; isFeaturedWriter: boolean }> {
  const existing = await db.select().from(users).where(eq(users.uid, targetUid)).limit(1);
  if (existing.length === 0) throw new AppError(404, 'User not found.');

  const nextEmerging =
    typeof patch.isEmergingVoice === 'boolean'
      ? patch.isEmergingVoice
      : existing[0].isEmergingVoice;
  const nextFeatured =
    typeof patch.isFeaturedWriter === 'boolean'
      ? patch.isFeaturedWriter
      : existing[0].isFeaturedWriter;

  await db
    .update(users)
    .set({
      isEmergingVoice: nextEmerging,
      isFeaturedWriter: nextFeatured,
      updatedAt: new Date(),
    })
    .where(eq(users.uid, targetUid));

  return { uid: targetUid, isEmergingVoice: nextEmerging, isFeaturedWriter: nextFeatured };
}

export async function adminModerateReview(
  adminUid: string,
  reviewId: string,
  patch: { status: string; moderationNote?: string },
): Promise<{ id: string; status: string }> {
  if (!VALID_REVIEW_STATUSES.has(patch.status)) {
    throw new AppError(400, 'Invalid review moderation status.');
  }
  const existing = await db
    .select({ id: publicationReviews.id })
    .from(publicationReviews)
    .where(eq(publicationReviews.id, reviewId))
    .limit(1);
  if (existing.length === 0) throw new AppError(404, 'Review not found.');

  await db
    .update(publicationReviews)
    .set({
      status: patch.status,
      moderationNote: patch.moderationNote?.trim().slice(0, 500) ?? null,
      moderatedByUid: adminUid,
      updatedAt: new Date(),
    })
    .where(eq(publicationReviews.id, reviewId));

  return { id: reviewId, status: patch.status };
}

export async function adminReviewReviewReport(
  adminUid: string,
  reportId: string,
  patch: { status: string; adminNote?: string; reviewAction?: 'keep' | 'hide' | 'remove' },
): Promise<{ id: string; status: string }> {
  if (!VALID_REPORT_STATUSES.has(patch.status)) {
    throw new AppError(400, 'Invalid report status.');
  }
  const rows = await db
    .select()
    .from(reviewReports)
    .where(eq(reviewReports.id, reportId))
    .limit(1);
  if (rows.length === 0) throw new AppError(404, 'Review report not found.');

  await db
    .update(reviewReports)
    .set({
      status: patch.status,
      adminNote: patch.adminNote?.trim().slice(0, 500) ?? null,
      reviewedByUid: adminUid,
      updatedAt: new Date(),
    })
    .where(eq(reviewReports.id, reportId));

  if (patch.reviewAction === 'hide') {
    await adminModerateReview(adminUid, rows[0].reviewId, {
      status: 'hidden',
      moderationNote: patch.adminNote || 'Hidden following moderation review.',
    });
  } else if (patch.reviewAction === 'remove') {
    await adminModerateReview(adminUid, rows[0].reviewId, {
      status: 'removed',
      moderationNote: patch.adminNote || 'Removed following moderation review.',
    });
  } else if (patch.reviewAction === 'keep') {
    await adminModerateReview(adminUid, rows[0].reviewId, {
      status: 'published',
      moderationNote: patch.adminNote || 'Reviewed and kept published.',
    });
  }

  return { id: reportId, status: patch.status };
}

export async function adminModerateReadingList(
  listId: string,
  isHiddenByAdmin: boolean,
): Promise<{ id: string; isHiddenByAdmin: boolean }> {
  const rows = await db
    .select({ id: readingLists.id })
    .from(readingLists)
    .where(eq(readingLists.id, listId))
    .limit(1);
  if (rows.length === 0) throw new AppError(404, 'Reading list not found.');

  await db
    .update(readingLists)
    .set({ isHiddenByAdmin: Boolean(isHiddenByAdmin), updatedAt: new Date() })
    .where(eq(readingLists.id, listId));
  return { id: listId, isHiddenByAdmin: Boolean(isHiddenByAdmin) };
}

export async function adminUpdateDiscoveryRankingConfig(
  adminUid: string,
  patch: Partial<DiscoveryRankingConfigItem>,
): Promise<DiscoveryRankingConfigItem> {
  const current = await getActiveRankingConfig();
  const clamp = (val: unknown, fallback: number, min: number, max: number) => {
    const n = Number(val);
    return Number.isFinite(n) ? Math.max(min, Math.min(max, Math.round(n))) : fallback;
  };

  const next = {
    recInterestWeight: clamp(patch.recInterestWeight, current.recInterestWeight, 0, 100),
    recFollowWeight: clamp(patch.recFollowWeight, current.recFollowWeight, 0, 100),
    recCoEngagementWeight: clamp(patch.recCoEngagementWeight, current.recCoEngagementWeight, 0, 100),
    recTrendingWeight: clamp(patch.recTrendingWeight, current.recTrendingWeight, 0, 100),
    recFreshnessWeight: clamp(patch.recFreshnessWeight, current.recFreshnessWeight, 0, 100),
    explorationRatioPct: clamp(patch.explorationRatioPct, current.explorationRatioPct, 10, 60),
    trendCompletionWeight: clamp(patch.trendCompletionWeight, current.trendCompletionWeight, 0, 100),
    trendEngagementWeight: clamp(patch.trendEngagementWeight, current.trendEngagementWeight, 0, 100),
    trendBookmarkWeight: clamp(patch.trendBookmarkWeight, current.trendBookmarkWeight, 0, 100),
    trendReviewWeight: clamp(patch.trendReviewWeight, current.trendReviewWeight, 0, 100),
    newVoiceMaxFollowers: clamp(patch.newVoiceMaxFollowers, current.newVoiceMaxFollowers, 20, 10000),
    newVoiceWindowDays: clamp(patch.newVoiceWindowDays, current.newVoiceWindowDays, 14, 365),
  };

  await db
    .insert(discoveryRankingConfigs)
    .values({
      id: current.id,
      name: current.name,
      ...next,
      isActive: true,
      updatedByUid: adminUid,
      updatedAt: new Date(),
    })
    .onConflictDoUpdate({
      target: discoveryRankingConfigs.id,
      set: {
        ...next,
        updatedByUid: adminUid,
        updatedAt: new Date(),
      },
    });

  return getActiveRankingConfig();
}
