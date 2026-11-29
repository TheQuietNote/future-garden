import express from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import { createServer as createViteServer } from 'vite';
import {
  AppError,
  createReadingListRecord,
  deletePublicationRecord,
  ensureUserFromAuth,
  getMediaAssetRecord,
  getPublicationDetail,
  getUserLibrary,
  getUserNotifications,
  getWriterByHandleOrUid,
  listDiscoverFeed,
  listPublicReadingLists,
  listWriters,
  markNotificationReadRecord,
  saveMediaAssetRecord,
  savePublicationRecord,
  toggleFollowWriter,
  togglePublicationBookmark,
  togglePublicationLike,
  toggleReadingListItemRecord,
  updateUserProfile,
  upsertReadingProgress,
} from './src/db/repository.ts';
import {
  addCommunityPostCommentRecord,
  addPublicationCommentThreaded,
  createCommunityPostRecord,
  deleteCommunityPostCommentRecord,
  deleteCommunityPostRecord,
  deletePublicationCommentRecord,
  editCommunityPostCommentRecord,
  editPublicationCommentRecord,
  getCommunityPostDetailRecord,
  getNotificationPreferencesRecord,
  getReadingListDetailRecord,
  getUserFollowList,
  listCommunityPostCommentsRecord,
  listCommunityPostsRecord,
  listPublicationCommentsPaginated,
  recordShareEvent,
  toggleCommunityCommentLikeRecord,
  toggleCommunityPostReactionRecord,
  togglePublicationCommentLikeRecord,
  updateCommunityPostRecord,
  updateNotificationPreferencesRecord,
} from './src/db/socialRepository.ts';
import {
  checkUsernameAvailability,
  getOnboardingRecommendations,
  getWriterAnalyticsRecord,
  getWriterBooksRecord,
  getWriterOverviewRecord,
  quickUpdatePublicationRecord,
  reorderBookChaptersRecord,
  updateOnboardingStateRecord,
  updateWorkspacePreferenceRecord,
} from './src/db/writerRepository.ts';
import {
  adminProcessRefundOrDispute,
  adminReviewPayoutRequest,
  adminUpdateCommissionSetting,
  adminUpdateMarketConfig,
  adminUpdateProviderConfig,
  createWriterPayoutRequest,
  ensureMonetizationDefaults,
  getActiveCommissionSetting,
  getAdminMonetizationDashboard,
  getCheckoutTransactionSummary,
  getProviderStatusRecord,
  getWriterEarningsDashboard,
  initiateCheckoutRecord,
  listMarkets,
  listReaderPurchases,
  processFlutterwaveWebhook,
  requestReaderRefund,
  saveWriterPayoutProfile,
  verifyAndFinalizeTransaction,
} from './src/db/monetizationRepository.ts';
import { AuthRequest, optionalAuth, requireAdmin, requireAuth } from './src/middleware/auth.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const isProd = process.env.NODE_ENV === 'production';

function handleRouteError(res: express.Response, error: unknown, fallbackMessage: string) {
  if (error instanceof AppError) {
    return res.status(error.statusCode).json({ error: error.message });
  }
  console.error(fallbackMessage, error);
  return res.status(500).json({
    error: error instanceof Error ? error.message : fallbackMessage,
  });
}

async function startServer() {
  const app = express();
  app.disable('x-powered-by');
  app.use(express.json({ limit: '4mb' }));

  // --- Auth & Account Profile Routes ---
  app.get('/api/me', requireAuth, async (req: AuthRequest, res) => {
    try {
      const profile = await ensureUserFromAuth(req.user!);
      const [library, notifications] = await Promise.all([
        getUserLibrary(profile.id),
        getUserNotifications(profile.id),
      ]);
      res.json({
        profile,
        followingIds: library.followingIds,
        bookmarkedIds: library.saved.map((p) => p.id),
        unreadNotificationsCount: notifications.filter((n) => !n.read).length,
      });
    } catch (error) {
      handleRouteError(res, error, 'Failed to load account profile');
    }
  });

  app.patch('/api/me', requireAuth, async (req: AuthRequest, res) => {
    try {
      await ensureUserFromAuth(req.user!);
      const updated = await updateUserProfile(req.user!.uid, req.body ?? {});
      res.json({ profile: updated });
    } catch (error) {
      handleRouteError(res, error, 'Failed to update profile');
    }
  });

  // --- Persistent Media Upload & Serving ---
  app.post('/api/media', requireAuth, async (req: AuthRequest, res) => {
    try {
      await ensureUserFromAuth(req.user!);
      const dataUrl = typeof req.body?.dataUrl === 'string' ? req.body.dataUrl : '';
      const asset = await saveMediaAssetRecord(req.user!.uid, dataUrl);
      res.status(201).json(asset);
    } catch (error) {
      handleRouteError(res, error, 'Failed to upload image');
    }
  });

  app.get('/api/media/:id', async (req, res) => {
    try {
      const asset = await getMediaAssetRecord(req.params.id);
      if (!asset) {
        return res.status(404).json({ error: 'Image not found' });
      }
      res.setHeader('Content-Type', asset.mimeType);
      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.setHeader('Content-Security-Policy', "default-src 'none'");
      res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
      return res.send(asset.buffer);
    } catch (error) {
      return handleRouteError(res, error, 'Failed to serve image');
    }
  });

  // --- Discovery, Search & Publications ---
  app.get('/api/publications', optionalAuth, async (req: AuthRequest, res) => {
    try {
      const feedParam = String(req.query.feed ?? 'for-you');
      const feed =
        feedParam === 'following' || feedParam === 'explore' || feedParam === 'mine'
          ? feedParam
          : 'for-you';
      const result = await listDiscoverFeed({
        feed,
        format: typeof req.query.format === 'string' ? req.query.format : undefined,
        genre: typeof req.query.genre === 'string' ? req.query.genre : undefined,
        q: typeof req.query.q === 'string' ? req.query.q : undefined,
        viewerUid: req.user?.uid,
      });
      res.json(result);
    } catch (error) {
      handleRouteError(res, error, 'Failed to load publications');
    }
  });

  app.get('/api/publications/:slugOrId', optionalAuth, async (req: AuthRequest, res) => {
    try {
      const detail = await getPublicationDetail(req.params.slugOrId, req.user?.uid);
      if (!detail) {
        return res.status(404).json({ error: 'Publication not found' });
      }
      return res.json(detail);
    } catch (error) {
      return handleRouteError(res, error, 'Failed to load publication');
    }
  });

  app.post('/api/publications', requireAuth, async (req: AuthRequest, res) => {
    try {
      await ensureUserFromAuth(req.user!);
      const saved = await savePublicationRecord(req.user!.uid, req.body ?? {});
      res.status(201).json({ publication: saved });
    } catch (error) {
      handleRouteError(res, error, 'Failed to save publication');
    }
  });

  app.put('/api/publications/:id', requireAuth, async (req: AuthRequest, res) => {
    try {
      await ensureUserFromAuth(req.user!);
      const saved = await savePublicationRecord(req.user!.uid, {
        ...(req.body ?? {}),
        id: req.params.id,
      });
      res.json({ publication: saved });
    } catch (error) {
      handleRouteError(res, error, 'Failed to update publication');
    }
  });

  app.delete('/api/publications/:id', requireAuth, async (req: AuthRequest, res) => {
    try {
      await deletePublicationRecord(req.user!.uid, req.params.id);
      res.json({ ok: true });
    } catch (error) {
      handleRouteError(res, error, 'Failed to delete publication');
    }
  });

  // --- Publication Engagement, Progress & Threaded Comments ---
  app.post('/api/publications/:id/like', requireAuth, async (req: AuthRequest, res) => {
    try {
      await ensureUserFromAuth(req.user!);
      const result = await togglePublicationLike(req.user!.uid, req.params.id);
      res.json(result);
    } catch (error) {
      handleRouteError(res, error, 'Failed to toggle appreciation');
    }
  });

  app.post('/api/publications/:id/bookmark', requireAuth, async (req: AuthRequest, res) => {
    try {
      await ensureUserFromAuth(req.user!);
      const result = await togglePublicationBookmark(req.user!.uid, req.params.id);
      res.json(result);
    } catch (error) {
      handleRouteError(res, error, 'Failed to update bookmark');
    }
  });

  app.post('/api/publications/:id/progress', requireAuth, async (req: AuthRequest, res) => {
    try {
      await ensureUserFromAuth(req.user!);
      const percent = Number(req.body?.percent ?? 0);
      const result = await upsertReadingProgress(req.user!.uid, req.params.id, percent);
      res.json(result);
    } catch (error) {
      handleRouteError(res, error, 'Failed to save reading progress');
    }
  });

  app.get('/api/publications/:id/comments', optionalAuth, async (req: AuthRequest, res) => {
    try {
      const limit = Number(req.query.limit ?? 10);
      const offset = Number(req.query.offset ?? 0);
      const result = await listPublicationCommentsPaginated({
        publicationId: req.params.id,
        viewerUid: req.user?.uid,
        limit,
        offset,
      });
      res.json(result);
    } catch (error) {
      handleRouteError(res, error, 'Failed to load comments');
    }
  });

  app.post('/api/publications/:id/comments', requireAuth, async (req: AuthRequest, res) => {
    try {
      await ensureUserFromAuth(req.user!);
      const comment = await addPublicationCommentThreaded(
        req.user!.uid,
        req.params.id,
        String(req.body?.body ?? ''),
        typeof req.body?.parentCommentId === 'string' ? req.body.parentCommentId : null,
      );
      res.status(201).json({ comment });
    } catch (error) {
      handleRouteError(res, error, 'Failed to post comment');
    }
  });

  app.patch('/api/comments/:id', requireAuth, async (req: AuthRequest, res) => {
    try {
      await ensureUserFromAuth(req.user!);
      const updated = await editPublicationCommentRecord(
        req.user!.uid,
        req.params.id,
        String(req.body?.body ?? ''),
      );
      res.json(updated);
    } catch (error) {
      handleRouteError(res, error, 'Failed to edit comment');
    }
  });

  app.delete('/api/comments/:id', requireAuth, async (req: AuthRequest, res) => {
    try {
      await ensureUserFromAuth(req.user!);
      const result = await deletePublicationCommentRecord(req.user!.uid, req.params.id);
      res.json({ ok: true, ...result });
    } catch (error) {
      handleRouteError(res, error, 'Failed to delete comment');
    }
  });

  app.post('/api/comments/:id/like', requireAuth, async (req: AuthRequest, res) => {
    try {
      await ensureUserFromAuth(req.user!);
      const result = await togglePublicationCommentLikeRecord(req.user!.uid, req.params.id);
      res.json(result);
    } catch (error) {
      handleRouteError(res, error, 'Failed to like comment');
    }
  });

  // --- Writers, Reader Profiles & Follow Graphs ---
  app.get('/api/writers', optionalAuth, async (req: AuthRequest, res) => {
    try {
      const writers = await listWriters(req.user?.uid);
      res.json({ writers });
    } catch (error) {
      handleRouteError(res, error, 'Failed to load writers');
    }
  });

  app.get('/api/writers/:handle', optionalAuth, async (req: AuthRequest, res) => {
    try {
      const data = await getWriterByHandleOrUid(req.params.handle, req.user?.uid);
      if (!data) {
        return res.status(404).json({ error: 'Profile not found' });
      }
      return res.json(data);
    } catch (error) {
      return handleRouteError(res, error, 'Failed to load profile');
    }
  });

  app.get('/api/writers/:handle/followers', optionalAuth, async (req: AuthRequest, res) => {
    try {
      const data = await getUserFollowList(req.params.handle, 'followers', req.user?.uid);
      res.json(data);
    } catch (error) {
      handleRouteError(res, error, 'Failed to load followers');
    }
  });

  app.get('/api/writers/:handle/following', optionalAuth, async (req: AuthRequest, res) => {
    try {
      const data = await getUserFollowList(req.params.handle, 'following', req.user?.uid);
      res.json(data);
    } catch (error) {
      handleRouteError(res, error, 'Failed to load following list');
    }
  });

  app.post('/api/writers/:uid/follow', requireAuth, async (req: AuthRequest, res) => {
    try {
      await ensureUserFromAuth(req.user!);
      const result = await toggleFollowWriter(req.user!.uid, req.params.uid);
      res.json(result);
    } catch (error) {
      handleRouteError(res, error, 'Failed to update follow status');
    }
  });

  // --- Community Feed, Reactions & Threaded Discussions ---
  app.get('/api/community/posts', optionalAuth, async (req: AuthRequest, res) => {
    try {
      const result = await listCommunityPostsRecord({
        category: typeof req.query.category === 'string' ? req.query.category : undefined,
        authorUid: typeof req.query.authorUid === 'string' ? req.query.authorUid : undefined,
        followingOnly: req.query.feed === 'following',
        viewerUid: req.user?.uid,
        limit: req.query.limit ? Number(req.query.limit) : 20,
        offset: req.query.offset ? Number(req.query.offset) : 0,
      });
      res.json(result);
    } catch (error) {
      handleRouteError(res, error, 'Failed to load community feed');
    }
  });

  app.get('/api/community/posts/:id', optionalAuth, async (req: AuthRequest, res) => {
    try {
      const detail = await getCommunityPostDetailRecord(req.params.id, req.user?.uid);
      if (!detail) {
        return res.status(404).json({ error: 'Community post not found' });
      }
      return res.json(detail);
    } catch (error) {
      return handleRouteError(res, error, 'Failed to load community post');
    }
  });

  app.post('/api/community/posts', requireAuth, async (req: AuthRequest, res) => {
    try {
      await ensureUserFromAuth(req.user!);
      const post = await createCommunityPostRecord(req.user!.uid, req.body ?? {});
      res.status(201).json({ post });
    } catch (error) {
      handleRouteError(res, error, 'Failed to publish community post');
    }
  });

  app.patch('/api/community/posts/:id', requireAuth, async (req: AuthRequest, res) => {
    try {
      await ensureUserFromAuth(req.user!);
      const post = await updateCommunityPostRecord(req.user!.uid, req.params.id, req.body ?? {});
      res.json({ post });
    } catch (error) {
      handleRouteError(res, error, 'Failed to update community post');
    }
  });

  app.delete('/api/community/posts/:id', requireAuth, async (req: AuthRequest, res) => {
    try {
      await ensureUserFromAuth(req.user!);
      await deleteCommunityPostRecord(req.user!.uid, req.params.id);
      res.json({ ok: true });
    } catch (error) {
      handleRouteError(res, error, 'Failed to delete community post');
    }
  });

  app.post('/api/community/posts/:id/react', requireAuth, async (req: AuthRequest, res) => {
    try {
      await ensureUserFromAuth(req.user!);
      const result = await toggleCommunityPostReactionRecord(
        req.user!.uid,
        req.params.id,
        typeof req.body?.reactionType === 'string' ? req.body.reactionType : 'like',
      );
      res.json(result);
    } catch (error) {
      handleRouteError(res, error, 'Failed to update reaction');
    }
  });

  app.get('/api/community/posts/:id/comments', optionalAuth, async (req: AuthRequest, res) => {
    try {
      const items = await listCommunityPostCommentsRecord(req.params.id, req.user?.uid);
      res.json({ comments: items });
    } catch (error) {
      handleRouteError(res, error, 'Failed to load post replies');
    }
  });

  app.post('/api/community/posts/:id/comments', requireAuth, async (req: AuthRequest, res) => {
    try {
      await ensureUserFromAuth(req.user!);
      const comment = await addCommunityPostCommentRecord(
        req.user!.uid,
        req.params.id,
        String(req.body?.body ?? ''),
        typeof req.body?.parentCommentId === 'string' ? req.body.parentCommentId : null,
      );
      res.status(201).json({ comment });
    } catch (error) {
      handleRouteError(res, error, 'Failed to post reply');
    }
  });

  app.patch('/api/community/comments/:id', requireAuth, async (req: AuthRequest, res) => {
    try {
      await ensureUserFromAuth(req.user!);
      const updated = await editCommunityPostCommentRecord(
        req.user!.uid,
        req.params.id,
        String(req.body?.body ?? ''),
      );
      res.json(updated);
    } catch (error) {
      handleRouteError(res, error, 'Failed to update reply');
    }
  });

  app.delete('/api/community/comments/:id', requireAuth, async (req: AuthRequest, res) => {
    try {
      await ensureUserFromAuth(req.user!);
      await deleteCommunityPostCommentRecord(req.user!.uid, req.params.id);
      res.json({ ok: true });
    } catch (error) {
      handleRouteError(res, error, 'Failed to delete reply');
    }
  });

  app.post('/api/community/comments/:id/like', requireAuth, async (req: AuthRequest, res) => {
    try {
      await ensureUserFromAuth(req.user!);
      const result = await toggleCommunityCommentLikeRecord(req.user!.uid, req.params.id);
      res.json(result);
    } catch (error) {
      handleRouteError(res, error, 'Failed to update reply like');
    }
  });

  // --- Reader Library & Shareable Reading Lists ---
  app.get('/api/library', requireAuth, async (req: AuthRequest, res) => {
    try {
      await ensureUserFromAuth(req.user!);
      const data = await getUserLibrary(req.user!.uid);
      res.json(data);
    } catch (error) {
      handleRouteError(res, error, 'Failed to load library');
    }
  });

  app.get('/api/reading-lists/public', optionalAuth, async (req: AuthRequest, res) => {
    try {
      const lists = await listPublicReadingLists(req.user?.uid);
      res.json({ readingLists: lists });
    } catch (error) {
      handleRouteError(res, error, 'Failed to load public reading lists');
    }
  });

  app.get('/api/reading-lists/:id', optionalAuth, async (req: AuthRequest, res) => {
    try {
      const list = await getReadingListDetailRecord(req.params.id, req.user?.uid);
      if (!list) {
        return res.status(404).json({ error: 'Reading list not found' });
      }
      return res.json({ readingList: list });
    } catch (error) {
      return handleRouteError(res, error, 'Failed to load reading list');
    }
  });

  app.post('/api/reading-lists', requireAuth, async (req: AuthRequest, res) => {
    try {
      await ensureUserFromAuth(req.user!);
      const list = await createReadingListRecord(
        req.user!.uid,
        String(req.body?.title ?? ''),
        String(req.body?.description ?? ''),
        Boolean(req.body?.isPublic ?? true),
      );
      res.status(201).json({ readingList: list });
    } catch (error) {
      handleRouteError(res, error, 'Failed to create reading list');
    }
  });

  app.post('/api/reading-lists/:listId/items', requireAuth, async (req: AuthRequest, res) => {
    try {
      await ensureUserFromAuth(req.user!);
      const publicationId = String(req.body?.publicationId ?? '');
      const result = await toggleReadingListItemRecord(
        req.user!.uid,
        req.params.listId,
        publicationId,
      );
      res.json(result);
    } catch (error) {
      handleRouteError(res, error, 'Failed to update reading list');
    }
  });

  // --- Notifications & Notification Preferences ---
  app.get('/api/notifications', requireAuth, async (req: AuthRequest, res) => {
    try {
      await ensureUserFromAuth(req.user!);
      const items = await getUserNotifications(req.user!.uid);
      res.json({ notifications: items });
    } catch (error) {
      handleRouteError(res, error, 'Failed to load notifications');
    }
  });

  app.post('/api/notifications/read', requireAuth, async (req: AuthRequest, res) => {
    try {
      await markNotificationReadRecord(
        req.user!.uid,
        typeof req.body?.notificationId === 'string' ? req.body.notificationId : undefined,
      );
      res.json({ ok: true });
    } catch (error) {
      handleRouteError(res, error, 'Failed to mark notifications read');
    }
  });

  app.get('/api/notifications/preferences', requireAuth, async (req: AuthRequest, res) => {
    try {
      await ensureUserFromAuth(req.user!);
      const preferences = await getNotificationPreferencesRecord(req.user!.uid);
      res.json({ preferences });
    } catch (error) {
      handleRouteError(res, error, 'Failed to load notification preferences');
    }
  });

  app.patch('/api/notifications/preferences', requireAuth, async (req: AuthRequest, res) => {
    try {
      await ensureUserFromAuth(req.user!);
      const preferences = await updateNotificationPreferencesRecord(req.user!.uid, req.body ?? {});
      res.json({ preferences });
    } catch (error) {
      handleRouteError(res, error, 'Failed to update notification preferences');
    }
  });

  // --- Share Event Tracking ---
  app.post('/api/shares', optionalAuth, async (req: AuthRequest, res) => {
    try {
      const result = await recordShareEvent({
        targetType: String(req.body?.targetType ?? ''),
        targetId: String(req.body?.targetId ?? ''),
        sharerUid: req.user?.uid,
        channel: typeof req.body?.channel === 'string' ? req.body.channel : 'copy_link',
      });
      res.status(201).json(result);
    } catch (error) {
      handleRouteError(res, error, 'Failed to record share');
    }
  });

  // --- Onboarding & Dual-Workspace Routes ---
  app.get('/api/username-availability', optionalAuth, async (req: AuthRequest, res) => {
    try {
      const raw = typeof req.query.handle === 'string' ? req.query.handle : '';
      const result = await checkUsernameAvailability(raw, req.user?.uid);
      res.json(result);
    } catch (error) {
      handleRouteError(res, error, 'Failed to validate username');
    }
  });

  app.get('/api/onboarding/recommendations', optionalAuth, async (req: AuthRequest, res) => {
    try {
      const interestsParam = typeof req.query.interests === 'string' ? req.query.interests : '';
      const interests = interestsParam
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean)
        .slice(0, 12);
      const offset = Number(req.query.offset ?? 0);
      const limit = Number(req.query.limit ?? 4);
      const data = await getOnboardingRecommendations({
        interests,
        viewerUid: req.user?.uid,
        offset,
        limit,
      });
      res.json(data);
    } catch (error) {
      handleRouteError(res, error, 'Failed to load recommendations');
    }
  });

  app.patch('/api/me/onboarding', requireAuth, async (req: AuthRequest, res) => {
    try {
      await ensureUserFromAuth(req.user!);
      const profile = await updateOnboardingStateRecord(req.user!.uid, req.body ?? {});
      res.json({ profile });
    } catch (error) {
      handleRouteError(res, error, 'Failed to save onboarding progress');
    }
  });

  app.patch('/api/me/workspace', requireAuth, async (req: AuthRequest, res) => {
    try {
      await ensureUserFromAuth(req.user!);
      const profile = await updateWorkspacePreferenceRecord(req.user!.uid, req.body ?? {});
      res.json({ profile });
    } catch (error) {
      handleRouteError(res, error, 'Failed to update workspace preference');
    }
  });

  // --- Writer Workspace Studio Routes ---
  app.get('/api/writer/overview', requireAuth, async (req: AuthRequest, res) => {
    try {
      await ensureUserFromAuth(req.user!);
      const overview = await getWriterOverviewRecord(req.user!.uid);
      res.json(overview);
    } catch (error) {
      handleRouteError(res, error, 'Failed to load writer overview');
    }
  });

  app.get('/api/writer/books', requireAuth, async (req: AuthRequest, res) => {
    try {
      await ensureUserFromAuth(req.user!);
      const books = await getWriterBooksRecord(req.user!.uid);
      res.json({ books });
    } catch (error) {
      handleRouteError(res, error, 'Failed to load books and chapters');
    }
  });

  app.put('/api/writer/books/:bookId/chapters/reorder', requireAuth, async (req: AuthRequest, res) => {
    try {
      await ensureUserFromAuth(req.user!);
      const orderedIds = Array.isArray(req.body?.chapterIds)
        ? req.body.chapterIds.map((id: unknown) => String(id))
        : [];
      const chapters = await reorderBookChaptersRecord(req.user!.uid, req.params.bookId, orderedIds);
      res.json({ chapters });
    } catch (error) {
      handleRouteError(res, error, 'Failed to reorder chapters');
    }
  });

  app.get('/api/writer/analytics', requireAuth, async (req: AuthRequest, res) => {
    try {
      await ensureUserFromAuth(req.user!);
      const publicationId =
        typeof req.query.publicationId === 'string' ? req.query.publicationId : undefined;
      const analytics = await getWriterAnalyticsRecord(req.user!.uid, publicationId);
      res.json(analytics);
    } catch (error) {
      handleRouteError(res, error, 'Failed to load writer analytics');
    }
  });

  app.patch('/api/publications/:id/quick', requireAuth, async (req: AuthRequest, res) => {
    try {
      await ensureUserFromAuth(req.user!);
      const publication = await quickUpdatePublicationRecord(
        req.user!.uid,
        req.params.id,
        req.body ?? {},
      );
      res.json({ publication });
    } catch (error) {
      handleRouteError(res, error, 'Failed to update publication settings');
    }
  });

  // --- Phase 5: Monetization, Payments, Purchases, Writer Earnings & Admin ---

  // Public market & commission configuration (never exposes secrets)
  app.get('/api/monetization/config', async (_req, res) => {
    try {
      await ensureMonetizationDefaults();
      const [markets, commission, provider] = await Promise.all([
        listMarkets(false),
        getActiveCommissionSetting(),
        getProviderStatusRecord('flutterwave'),
      ]);
      res.json({ markets, commission, provider });
    } catch (error) {
      handleRouteError(res, error, 'Failed to load monetization configuration');
    }
  });

  // Reader Checkout Initiation (server validates price, currency, limits & ownership)
  app.post('/api/payments/checkout', requireAuth, async (req: AuthRequest, res) => {
    try {
      await ensureUserFromAuth(req.user!);
      const publicationId = typeof req.body?.publicationId === 'string' ? req.body.publicationId : '';
      if (!publicationId) {
        return res.status(400).json({ error: 'publicationId is required.' });
      }
      const proto = (req.headers['x-forwarded-proto'] as string) || req.protocol || 'https';
      const host = req.headers['x-forwarded-host'] || req.headers.host || `localhost:${PORT}`;
      const appOrigin = (process.env.APP_URL && process.env.APP_URL !== 'MY_APP_URL'
        ? process.env.APP_URL
        : `${proto}://${host}`);
      const checkout = await initiateCheckoutRecord(req.user!.uid, {
        publicationId,
        appOrigin,
      });
      res.status(201).json(checkout);
    } catch (error) {
      handleRouteError(res, error, 'Failed to initialize payment checkout');
    }
  });

  // Get checkout status/summary (buyer or admin only)
  app.get('/api/payments/transactions/:txRef', requireAuth, async (req: AuthRequest, res) => {
    try {
      await ensureUserFromAuth(req.user!);
      const transaction = await getCheckoutTransactionSummary(req.params.txRef, req.user!.uid);
      res.json({ transaction });
    } catch (error) {
      handleRouteError(res, error, 'Failed to load transaction details');
    }
  });

  // Server-side transaction verification & atomic entitlement unlock
  app.post('/api/payments/verify', requireAuth, async (req: AuthRequest, res) => {
    try {
      await ensureUserFromAuth(req.user!);
      const txRef = typeof req.body?.txRef === 'string' ? req.body.txRef : '';
      if (!txRef) {
        return res.status(400).json({ error: 'txRef is required.' });
      }
      const providerTransactionId =
        typeof req.body?.providerTransactionId === 'string'
          ? req.body.providerTransactionId
          : undefined;
      const rawSim = req.body?.simulatedOutcome;
      const simulatedOutcome =
        rawSim === 'successful' ||
        rawSim === 'failed' ||
        rawSim === 'cancelled' ||
        rawSim === 'abandoned'
          ? rawSim
          : undefined;

      const result = await verifyAndFinalizeTransaction({
        txRef,
        providerTransactionId,
        actorUid: req.user!.uid,
        actorRole: 'user',
        simulatedOutcome,
      });
      res.json(result);
    } catch (error) {
      handleRouteError(res, error, 'Failed to verify payment');
    }
  });

  // Secure Flutterwave Webhook Endpoint (verif-hash signature + idempotent deduplication + server re-verify)
  app.post('/api/payments/webhooks/flutterwave', async (req, res) => {
    try {
      const outcome = await processFlutterwaveWebhook(
        req.headers as Record<string, string | string[] | undefined>,
        req.body,
      );
      if (!outcome.signatureValid) {
        return res.status(401).json({ error: 'Invalid webhook signature', result: outcome.result });
      }
      res.status(200).json(outcome);
    } catch (error) {
      handleRouteError(res, error, 'Webhook processing failed');
    }
  });

  // Reader purchase history & refund request
  app.get('/api/reader/purchases', requireAuth, async (req: AuthRequest, res) => {
    try {
      await ensureUserFromAuth(req.user!);
      const purchases = await listReaderPurchases(req.user!.uid);
      res.json({ purchases });
    } catch (error) {
      handleRouteError(res, error, 'Failed to load purchase history');
    }
  });

  app.post('/api/reader/purchases/:purchaseId/refund', requireAuth, async (req: AuthRequest, res) => {
    try {
      await ensureUserFromAuth(req.user!);
      const reason = typeof req.body?.reason === 'string' ? req.body.reason : '';
      const refund = await requestReaderRefund(req.user!.uid, req.params.purchaseId, reason);
      res.status(201).json({ refund });
    } catch (error) {
      handleRouteError(res, error, 'Failed to submit refund request');
    }
  });

  // Writer earnings dashboard, payout profile & payout requests
  app.get('/api/writer/earnings', requireAuth, async (req: AuthRequest, res) => {
    try {
      await ensureUserFromAuth(req.user!);
      const rawRange = req.query.dateRange;
      const dateRange =
        rawRange === '30d' || rawRange === '90d' || rawRange === 'all' ? rawRange : 'all';
      const publicationId =
        typeof req.query.publicationId === 'string' && req.query.publicationId.trim()
          ? req.query.publicationId.trim()
          : undefined;
      const dashboard = await getWriterEarningsDashboard(req.user!.uid, {
        dateRange,
        publicationId,
      });
      res.json(dashboard);
    } catch (error) {
      handleRouteError(res, error, 'Failed to load writer earnings');
    }
  });

  app.put('/api/writer/payout-profile', requireAuth, async (req: AuthRequest, res) => {
    try {
      await ensureUserFromAuth(req.user!);
      const payoutProfile = await saveWriterPayoutProfile(req.user!.uid, {
        countryCode: String(req.body?.countryCode ?? ''),
        payoutMethod: req.body?.payoutMethod === 'mobile_money' ? 'mobile_money' : 'bank_transfer',
        accountHolderName: String(req.body?.accountHolderName ?? ''),
        bankOrProviderName: String(req.body?.bankOrProviderName ?? ''),
        bankCode: typeof req.body?.bankCode === 'string' ? req.body.bankCode : undefined,
        accountNumber: String(req.body?.accountNumber ?? ''),
        mobileNetwork:
          typeof req.body?.mobileNetwork === 'string' ? req.body.mobileNetwork : undefined,
      });
      res.json({ payoutProfile });
    } catch (error) {
      handleRouteError(res, error, 'Failed to save payout profile');
    }
  });

  app.post('/api/writer/payout-requests', requireAuth, async (req: AuthRequest, res) => {
    try {
      await ensureUserFromAuth(req.user!);
      const payoutRequest = await createWriterPayoutRequest(req.user!.uid, {
        currency: String(req.body?.currency ?? ''),
        amountMinor: Number(req.body?.amountMinor ?? 0),
        writerNote: typeof req.body?.writerNote === 'string' ? req.body.writerNote : undefined,
      });
      res.status(201).json({ payoutRequest });
    } catch (error) {
      handleRouteError(res, error, 'Failed to submit payout request');
    }
  });

  // --- Admin Monetization & Payment Operations (strict RBAC via requireAdmin) ---
  app.get('/api/admin/monetization/dashboard', requireAdmin, async (req: AuthRequest, res) => {
    try {
      const rawRange = req.query.dateRange;
      const dateRange =
        rawRange === '7d' || rawRange === '30d' || rawRange === '90d' || rawRange === 'all'
          ? rawRange
          : 'all';
      const data = await getAdminMonetizationDashboard({
        txRef: typeof req.query.txRef === 'string' ? req.query.txRef : undefined,
        status: typeof req.query.status === 'string' ? req.query.status : undefined,
        country: typeof req.query.country === 'string' ? req.query.country : undefined,
        currency: typeof req.query.currency === 'string' ? req.query.currency : undefined,
        dateRange,
      });
      res.json(data);
    } catch (error) {
      handleRouteError(res, error, 'Failed to load admin monetization dashboard');
    }
  });

  app.post(
    '/api/admin/monetization/transactions/:txRef/reverify',
    requireAdmin,
    async (req: AuthRequest, res) => {
      try {
        const rawSim = req.body?.simulatedOutcome;
        const simulatedOutcome =
          rawSim === 'successful' ||
          rawSim === 'failed' ||
          rawSim === 'cancelled' ||
          rawSim === 'abandoned'
            ? rawSim
            : undefined;
        const result = await verifyAndFinalizeTransaction({
          txRef: req.params.txRef,
          providerTransactionId:
            typeof req.body?.providerTransactionId === 'string'
              ? req.body.providerTransactionId
              : undefined,
          actorUid: req.user!.uid,
          actorRole: 'admin',
          simulatedOutcome,
        });
        res.json(result);
      } catch (error) {
        handleRouteError(res, error, 'Failed to reverify transaction');
      }
    },
  );

  app.patch('/api/admin/monetization/commission', requireAdmin, async (req: AuthRequest, res) => {
    try {
      const commission = await adminUpdateCommissionSetting(req.user!.uid, {
        name: typeof req.body?.name === 'string' ? req.body.name : undefined,
        platformCommissionBps: Number(req.body?.platformCommissionBps),
        taxRateBps: req.body?.taxRateBps !== undefined ? Number(req.body.taxRateBps) : 0,
        settlementHoldDays:
          req.body?.settlementHoldDays !== undefined ? Number(req.body.settlementHoldDays) : 7,
        notes: typeof req.body?.notes === 'string' ? req.body.notes : undefined,
      });
      res.json({ commission });
    } catch (error) {
      handleRouteError(res, error, 'Failed to update commission settings');
    }
  });

  app.patch(
    '/api/admin/monetization/markets/:countryCode',
    requireAdmin,
    async (req: AuthRequest, res) => {
      try {
        const market = await adminUpdateMarketConfig(
          req.user!.uid,
          req.params.countryCode,
          req.body ?? {},
        );
        res.json({ market });
      } catch (error) {
        handleRouteError(res, error, 'Failed to update market configuration');
      }
    },
  );

  app.patch('/api/admin/monetization/provider', requireAdmin, async (req: AuthRequest, res) => {
    try {
      const provider = await adminUpdateProviderConfig(req.user!.uid, req.body ?? {});
      res.json({ provider });
    } catch (error) {
      handleRouteError(res, error, 'Failed to update payment provider configuration');
    }
  });

  app.patch(
    '/api/admin/monetization/payouts/:requestId',
    requireAdmin,
    async (req: AuthRequest, res) => {
      try {
        const allowed = new Set(['under_review', 'approved', 'paid', 'rejected', 'failed']);
        const status = String(req.body?.status ?? '');
        if (!allowed.has(status)) {
          return res.status(400).json({ error: 'Invalid payout review status.' });
        }
        const payoutRequest = await adminReviewPayoutRequest(req.user!.uid, req.params.requestId, {
          status: status as 'under_review' | 'approved' | 'paid' | 'rejected' | 'failed',
          adminNote: typeof req.body?.adminNote === 'string' ? req.body.adminNote : undefined,
          providerReference:
            typeof req.body?.providerReference === 'string'
              ? req.body.providerReference
              : undefined,
          failureReason:
            typeof req.body?.failureReason === 'string' ? req.body.failureReason : undefined,
        });
        res.json({ payoutRequest });
      } catch (error) {
        handleRouteError(res, error, 'Failed to review payout request');
      }
    },
  );

  app.post('/api/admin/monetization/refunds', requireAdmin, async (req: AuthRequest, res) => {
    try {
      const allowedDecisions = new Set(['under_review', 'approved', 'processed', 'rejected']);
      const decision = String(req.body?.decision ?? '');
      if (!allowedDecisions.has(decision)) {
        return res.status(400).json({ error: 'Invalid refund decision.' });
      }
      const refund = await adminProcessRefundOrDispute(req.user!.uid, {
        refundId: typeof req.body?.refundId === 'string' ? req.body.refundId : undefined,
        transactionId:
          typeof req.body?.transactionId === 'string' ? req.body.transactionId : undefined,
        kind:
          req.body?.kind === 'reversal' || req.body?.kind === 'dispute' ? req.body.kind : 'refund',
        reason: typeof req.body?.reason === 'string' ? req.body.reason : undefined,
        decision: decision as 'under_review' | 'approved' | 'processed' | 'rejected',
        revokeAccess:
          typeof req.body?.revokeAccess === 'boolean' ? req.body.revokeAccess : undefined,
        adminNote: typeof req.body?.adminNote === 'string' ? req.body.adminNote : undefined,
        providerRefundRef:
          typeof req.body?.providerRefundRef === 'string'
            ? req.body.providerRefundRef
            : undefined,
      });
      res.json({ refund });
    } catch (error) {
      handleRouteError(res, error, 'Failed to process refund or dispute');
    }
  });

  // --- Vite Middleware (Dev) or Static Dist (Prod) ---
  if (!isProd) {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Future Garden server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer();
