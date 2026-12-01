import express from 'express';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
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
  repairLegacyBookChapterData,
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
  processPaystackWebhook,
  requestReaderRefund,
  saveWriterPayoutProfile,
  verifyAndFinalizeTransaction,
} from './src/db/monetizationRepository.ts';
import {
  adminAdjustUserWallet,
  adminDeleteTokenPackage,
  adminReorderTokenPackages,
  adminReviewWalletRefund,
  adminSavePromoCampaign,
  adminSaveTokenPackage,
  adminUpdateMarketWalletConfig,
  getAdminWalletFinanceDashboard,
  getReaderWalletDashboard,
  getReaderWalletSummary,
  getWalletTopupSummary,
  initiateWalletTopup,
  listPublicTokenPackages,
  listReaderTokenUnlocks,
  purchaseBookTokens,
  redeemPromoTokenCampaign,
  requestWalletRefund,
  unlockPublicationWithTokens,
  updateUserWalletMarket,
  verifyAndFinalizeWalletTopup,
} from './src/db/walletRepository.ts';
import {
  adminProcessVaultRefund,
  adminReviewVaultCampaign,
  adminReviewVaultDisbursement,
  adminReviewVaultReport,
  adminSaveVaultCategory,
  adminUpdateVaultFundingConfig,
  getAdminVaultCampaignDetail,
  getAdminVaultDashboard,
  getPublicVaultConfig,
  getVaultCampaignDetail,
  getVaultCheckoutSummary,
  getWriterVaultCampaignAnalytics,
  initiateVaultContributionCheckout,
  listReaderVaultActivity,
  listVaultCampaigns,
  listWriterVaultCampaigns,
  publishVaultCampaignUpdate,
  reportVaultCampaign,
  requestVaultContributionRefund,
  requestVaultDisbursement,
  saveWriterVaultCampaign,
  submitVaultCampaignForReview,
  toggleVaultCampaignSave,
  verifyAndFinalizeVaultContribution,
} from './src/db/vaultRepository.ts';
import {
  activateWriterRoleForReader,
  getAdminOverviewStats,
  listAdminUsersDirectory,
  superAdminUpdateUserRole,
} from './src/db/adminRoleRepository.ts';
import {
  adminDeleteCuratedCollection,
  adminModerateReadingList,
  adminModerateReview,
  adminReviewReviewReport,
  adminSaveCuratedCollection,
  adminUpdateCollectionItems,
  adminUpdateDiscoveryRankingConfig,
  adminUpdatePublicationDiscovery,
  adminUpdateWriterDiscovery,
  createPublicationReviewRecord,
  deletePublicationReviewRecord,
  deleteReadingListRecord,
  getAdminDiscoveryDashboard,
  getCuratedCollectionDetail,
  getDiscoverySectionData,
  getNewVoices,
  getPersonalizedRecommendations,
  getReaderPublicExtras,
  getReadingRecommendations,
  getTrendingRankings,
  listCuratedCollections,
  listPublicationReviews,
  recordDiscoveryEvent,
  reorderReadingListItemsRecord,
  reportPublicationReviewRecord,
  runAdvancedSearch,
  toggleFollowCollectionRecord,
  toggleFollowReadingListRecord,
  toggleReviewHelpfulRecord,
  updatePublicationReviewRecord,
  updateReadingListRecord,
} from './src/db/discoveryRepository.ts';
import {
  optionalAuth,
  requireAdmin,
  requireAuth,
  requireSuperAdmin,
  requireWriter,
} from './src/middleware/auth.ts';
import type { AuthRequest } from './src/middleware/auth.ts';
import { isAdminRole } from './src/types/domain.ts';
import type { DiscoverySectionId, TrendingWindow, UserRole } from './src/types/domain.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const distDir = path.resolve(__dirname, 'dist');
const isProd =
  process.env.NODE_ENV === 'production' ||
  (process.env.NODE_ENV !== 'development' && fs.existsSync(path.join(distDir, 'index.html')));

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
  app.get('/api/health', (_req, res) => {
    res.status(200).json({ ok: true });
  });
  // Preserve raw request body Buffer for Paystack HMAC-SHA512 webhook signature verification
  app.use(
    express.json({
      limit: '4mb',
      verify: (req, _res, buf) => {
        (req as express.Request & { rawBody?: Buffer }).rawBody = buf;
      },
    }),
  );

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

  // Safe self-service upgrade ONLY from 'reader' -> 'writer' (never grants admin or super_admin)
  app.post('/api/me/become-writer', requireAuth, async (req: AuthRequest, res) => {
    try {
      await ensureUserFromAuth(req.user!);
      const profile = await activateWriterRoleForReader(req.user!.uid);
      res.json({ profile });
    } catch (error) {
      handleRouteError(res, error, 'Failed to activate Writer account');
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

  app.post('/api/publications', requireWriter, async (req: AuthRequest, res) => {
    try {
      await ensureUserFromAuth(req.user!);
      const saved = await savePublicationRecord(req.user!.uid, req.body ?? {});
      res.status(201).json({ publication: saved });
    } catch (error) {
      handleRouteError(res, error, 'Failed to save publication');
    }
  });

  app.put('/api/publications/:id', requireWriter, async (req: AuthRequest, res) => {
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

  app.delete('/api/publications/:id', requireWriter, async (req: AuthRequest, res) => {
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
        typeof req.body?.coverImage === 'string' ? req.body.coverImage : null,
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

  // --- Writer Workspace Studio Routes (strict RBAC via requireWriter) ---
  app.get('/api/writer/overview', requireWriter, async (req: AuthRequest, res) => {
    try {
      await ensureUserFromAuth(req.user!);
      const overview = await getWriterOverviewRecord(req.user!.uid);
      res.json(overview);
    } catch (error) {
      handleRouteError(res, error, 'Failed to load writer overview');
    }
  });

  app.get('/api/writer/books', requireWriter, async (req: AuthRequest, res) => {
    try {
      await ensureUserFromAuth(req.user!);
      const books = await getWriterBooksRecord(req.user!.uid);
      res.json({ books });
    } catch (error) {
      handleRouteError(res, error, 'Failed to load books and chapters');
    }
  });

  app.put('/api/writer/books/:bookId/chapters/reorder', requireWriter, async (req: AuthRequest, res) => {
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

  app.get('/api/writer/analytics', requireWriter, async (req: AuthRequest, res) => {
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

  app.patch('/api/publications/:id/quick', requireWriter, async (req: AuthRequest, res) => {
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
        getProviderStatusRecord('paystack'),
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

  // Secure Paystack Webhook Endpoint (HMAC-SHA512 x-paystack-signature over raw body + idempotent deduplication + server re-verify)
  app.post('/api/payments/webhooks/paystack', async (req, res) => {
    try {
      const rawBody =
        (req as express.Request & { rawBody?: Buffer }).rawBody ??
        JSON.stringify(req.body ?? {});
      const outcome = await processPaystackWebhook(
        req.headers as Record<string, string | string[] | undefined>,
        rawBody,
        req.body,
      );
      if (!outcome.signatureValid) {
        return res.status(401).json({ error: 'Invalid Paystack webhook signature', result: outcome.result });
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

  // Writer earnings dashboard, payout profile & payout requests (strict RBAC via requireWriter)
  app.get('/api/writer/earnings', requireWriter, async (req: AuthRequest, res) => {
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

  app.put('/api/writer/payout-profile', requireWriter, async (req: AuthRequest, res) => {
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

  app.post('/api/writer/payout-requests', requireWriter, async (req: AuthRequest, res) => {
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
        writerRevenueShareBps:
          req.body?.writerRevenueShareBps !== undefined
            ? Number(req.body.writerRevenueShareBps)
            : undefined,
        processingFeeAllocation:
          req.body?.processingFeeAllocation === 'writer' ||
          req.body?.processingFeeAllocation === 'shared'
            ? req.body.processingFeeAllocation
            : 'platform',
        promoTokenEarningsPolicy:
          req.body?.promoTokenEarningsPolicy === 'subsidized_at_unit_rate'
            ? 'subsidized_at_unit_rate'
            : 'no_cash_attribution',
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

  // ============================================================================
  // PHASE 6: BOOK VAULT — WRITER FUNDING & PUBLISHING CAMPAIGNS
  // ============================================================================

  // Public Book Vault configuration (categories, funding rules, markets, Paystack status)
  app.get('/api/vault/config', async (_req, res) => {
    try {
      const config = await getPublicVaultConfig();
      res.json(config);
    } catch (error) {
      handleRouteError(res, error, 'Failed to load Book Vault configuration');
    }
  });

  // Public Book Vault discovery & search
  app.get('/api/vault/campaigns', optionalAuth, async (req: AuthRequest, res) => {
    try {
      const rawTab = typeof req.query.tab === 'string' ? req.query.tab : 'all';
      const validTabs = new Set([
        'all',
        'featured',
        'trending',
        'recent',
        'nearing_goal',
        'recently_updated',
        'recommended',
        'completed',
      ]);
      const tab = (validTabs.has(rawTab) ? rawTab : 'all') as Parameters<
        typeof listVaultCampaigns
      >[0]['tab'];

      const campaigns = await listVaultCampaigns({
        tab,
        category: typeof req.query.category === 'string' ? req.query.category : undefined,
        genre: typeof req.query.genre === 'string' ? req.query.genre : undefined,
        currency: typeof req.query.currency === 'string' ? req.query.currency : undefined,
        q: typeof req.query.q === 'string' ? req.query.q : undefined,
        writerUid: typeof req.query.writerUid === 'string' ? req.query.writerUid : undefined,
        viewerUid: req.user?.uid,
        limit: req.query.limit ? Number(req.query.limit) : undefined,
      });
      res.json({ campaigns });
    } catch (error) {
      handleRouteError(res, error, 'Failed to load Book Vault campaigns');
    }
  });

  // Public (or owner/admin) campaign detail
  app.get('/api/vault/campaigns/:slugOrId', optionalAuth, async (req: AuthRequest, res) => {
    try {
      let viewerRole: string | undefined;
      if (req.user) {
        const userRow = await ensureUserFromAuth(req.user);
        viewerRole = userRow.role;
      }
      const recordView = req.query.recordView !== 'false';
      const trafficSource =
        typeof req.query.source === 'string' ? req.query.source : 'direct';
      const campaign = await getVaultCampaignDetail({
        slugOrId: req.params.slugOrId,
        viewerUid: req.user?.uid,
        viewerRole,
        recordView,
        trafficSource,
      });
      res.json({ campaign });
    } catch (error) {
      handleRouteError(res, error, 'Failed to load Book Vault campaign');
    }
  });

  // Reader save/follow & report campaign
  app.post('/api/vault/campaigns/:id/save', requireAuth, async (req: AuthRequest, res) => {
    try {
      await ensureUserFromAuth(req.user!);
      const result = await toggleVaultCampaignSave(req.user!.uid, req.params.id);
      res.json(result);
    } catch (error) {
      handleRouteError(res, error, 'Failed to update saved campaign');
    }
  });

  app.post('/api/vault/campaigns/:id/report', requireAuth, async (req: AuthRequest, res) => {
    try {
      await ensureUserFromAuth(req.user!);
      const report = await reportVaultCampaign(
        req.user!.uid,
        req.params.id,
        String(req.body?.reason ?? ''),
        typeof req.body?.details === 'string' ? req.body.details : undefined,
      );
      res.status(201).json({ report });
    } catch (error) {
      handleRouteError(res, error, 'Failed to submit campaign report');
    }
  });

  // Book Vault contribution checkout & verification (reusing Phase 5 Paystack provider)
  app.post('/api/vault/checkout/initiate', requireAuth, async (req: AuthRequest, res) => {
    try {
      await ensureUserFromAuth(req.user!);
      const originUrl =
        (req.headers.origin as string | undefined) ||
        `${req.protocol}://${req.get('host')}`;
      const result = await initiateVaultContributionCheckout({
        contributorUid: req.user!.uid,
        campaignId: String(req.body?.campaignId ?? ''),
        amountMinor: Number(req.body?.amountMinor ?? 0),
        rewardId: typeof req.body?.rewardId === 'string' ? req.body.rewardId : null,
        isAnonymous: Boolean(req.body?.isAnonymous),
        publicDisplayName:
          typeof req.body?.publicDisplayName === 'string' ? req.body.publicDisplayName : undefined,
        supporterMessage:
          typeof req.body?.supporterMessage === 'string' ? req.body.supporterMessage : undefined,
        consentShareEmail: Boolean(req.body?.consentShareEmail),
        originUrl,
        idempotencyKey:
          typeof req.body?.idempotencyKey === 'string' ? req.body.idempotencyKey : undefined,
      });
      res.status(201).json(result);
    } catch (error) {
      handleRouteError(res, error, 'Failed to initiate Book Vault contribution checkout');
    }
  });

  app.get('/api/vault/checkout/:txRef', requireAuth, async (req: AuthRequest, res) => {
    try {
      const u = await ensureUserFromAuth(req.user!);
      const summary = await getVaultCheckoutSummary(req.params.txRef, req.user!.uid, u.role);
      res.json(summary);
    } catch (error) {
      handleRouteError(res, error, 'Failed to load contribution checkout summary');
    }
  });

  app.post('/api/vault/checkout/verify', requireAuth, async (req: AuthRequest, res) => {
    try {
      await ensureUserFromAuth(req.user!);
      const txRef = typeof req.body?.txRef === 'string' ? req.body.txRef : '';
      if (!txRef) return res.status(400).json({ error: 'txRef is required.' });
      const rawSim = req.body?.simulatedOutcome;
      const simulatedOutcome =
        rawSim === 'successful' ||
        rawSim === 'failed' ||
        rawSim === 'cancelled' ||
        rawSim === 'abandoned'
          ? rawSim
          : undefined;
      const result = await verifyAndFinalizeVaultContribution({
        txRef,
        providerTransactionId:
          typeof req.body?.providerTransactionId === 'string'
            ? req.body.providerTransactionId
            : undefined,
        actorUid: req.user!.uid,
        actorRole: 'user',
        simulatedOutcome,
      });
      res.json(result);
    } catch (error) {
      handleRouteError(res, error, 'Failed to verify Book Vault contribution');
    }
  });

  // Reader Book Vault library activity (saved campaigns + contributions + refund requests)
  app.get('/api/reader/vault', requireAuth, async (req: AuthRequest, res) => {
    try {
      await ensureUserFromAuth(req.user!);
      const data = await listReaderVaultActivity(req.user!.uid);
      res.json(data);
    } catch (error) {
      handleRouteError(res, error, 'Failed to load Book Vault reader activity');
    }
  });

  app.post(
    '/api/reader/vault/contributions/:contributionId/refund',
    requireAuth,
    async (req: AuthRequest, res) => {
      try {
        await ensureUserFromAuth(req.user!);
        const refund = await requestVaultContributionRefund(
          req.user!.uid,
          req.params.contributionId,
          String(req.body?.reason ?? ''),
        );
        res.status(201).json({ refund });
      } catch (error) {
        handleRouteError(res, error, 'Failed to request contribution refund');
      }
    },
  );

  // Writer Book Vault Studio routes (strict RBAC via requireWriter)
  app.get('/api/writer/vault/campaigns', requireWriter, async (req: AuthRequest, res) => {
    try {
      await ensureUserFromAuth(req.user!);
      const campaigns = await listWriterVaultCampaigns(req.user!.uid);
      res.json({ campaigns });
    } catch (error) {
      handleRouteError(res, error, 'Failed to load writer Book Vault campaigns');
    }
  });

  app.post('/api/writer/vault/campaigns', requireWriter, async (req: AuthRequest, res) => {
    try {
      await ensureUserFromAuth(req.user!);
      const campaign = await saveWriterVaultCampaign(req.user!.uid, req.body ?? {});
      res.status(201).json({ campaign });
    } catch (error) {
      handleRouteError(res, error, 'Failed to save Book Vault campaign');
    }
  });

  app.put('/api/writer/vault/campaigns/:id', requireWriter, async (req: AuthRequest, res) => {
    try {
      await ensureUserFromAuth(req.user!);
      const campaign = await saveWriterVaultCampaign(req.user!.uid, {
        ...(req.body ?? {}),
        id: req.params.id,
      });
      res.json({ campaign });
    } catch (error) {
      handleRouteError(res, error, 'Failed to update Book Vault campaign');
    }
  });

  app.post('/api/writer/vault/campaigns/:id/submit', requireWriter, async (req: AuthRequest, res) => {
    try {
      await ensureUserFromAuth(req.user!);
      const campaign = await submitVaultCampaignForReview(req.user!.uid, req.params.id);
      res.json({ campaign });
    } catch (error) {
      handleRouteError(res, error, 'Failed to submit campaign for review');
    }
  });

  app.post('/api/writer/vault/campaigns/:id/updates', requireWriter, async (req: AuthRequest, res) => {
    try {
      await ensureUserFromAuth(req.user!);
      const update = await publishVaultCampaignUpdate(req.user!.uid, req.params.id, {
        title: String(req.body?.title ?? ''),
        body: String(req.body?.body ?? ''),
        updateType: req.body?.updateType,
      });
      res.status(201).json({ update });
    } catch (error) {
      handleRouteError(res, error, 'Failed to publish campaign update');
    }
  });

  app.get(
    '/api/writer/vault/campaigns/:id/analytics',
    requireWriter,
    async (req: AuthRequest, res) => {
      try {
        await ensureUserFromAuth(req.user!);
        const analytics = await getWriterVaultCampaignAnalytics(req.user!.uid, req.params.id);
        res.json(analytics);
      } catch (error) {
        handleRouteError(res, error, 'Failed to load campaign analytics');
      }
    },
  );

  app.post(
    '/api/writer/vault/campaigns/:id/disbursements',
    requireWriter,
    async (req: AuthRequest, res) => {
      try {
        await ensureUserFromAuth(req.user!);
        const disbursement = await requestVaultDisbursement(req.user!.uid, req.params.id, {
          amountMinor: Number(req.body?.amountMinor ?? 0),
          writerNote: typeof req.body?.writerNote === 'string' ? req.body.writerNote : undefined,
        });
        res.status(201).json({ disbursement });
      } catch (error) {
        handleRouteError(res, error, 'Failed to submit disbursement request');
      }
    },
  );

  // Admin Book Vault Operations (strict RBAC via requireAdmin)
  app.get('/api/admin/vault/dashboard', requireAdmin, async (req: AuthRequest, res) => {
    try {
      const dashboard = await getAdminVaultDashboard({
        status: typeof req.query.status === 'string' ? req.query.status : undefined,
        flaggedOnly: req.query.flaggedOnly === 'true',
        q: typeof req.query.q === 'string' ? req.query.q : undefined,
      });
      res.json(dashboard);
    } catch (error) {
      handleRouteError(res, error, 'Failed to load admin Book Vault dashboard');
    }
  });

  app.get('/api/admin/vault/campaigns/:id', requireAdmin, async (req: AuthRequest, res) => {
    try {
      const campaign = await getAdminVaultCampaignDetail(req.params.id);
      res.json({ campaign });
    } catch (error) {
      handleRouteError(res, error, 'Failed to inspect Book Vault campaign');
    }
  });

  app.patch('/api/admin/vault/campaigns/:id/review', requireAdmin, async (req: AuthRequest, res) => {
    try {
      const campaign = await adminReviewVaultCampaign(req.user!.uid, req.params.id, {
        status: req.body?.status,
        reviewFeedback:
          typeof req.body?.reviewFeedback === 'string' ? req.body.reviewFeedback : undefined,
        isFeatured: typeof req.body?.isFeatured === 'boolean' ? req.body.isFeatured : undefined,
        isFlaggedSuspicious:
          typeof req.body?.isFlaggedSuspicious === 'boolean'
            ? req.body.isFlaggedSuspicious
            : undefined,
        suspiciousReason:
          typeof req.body?.suspiciousReason === 'string' ? req.body.suspiciousReason : undefined,
        actorRole: req.userRole === 'super_admin' ? 'super_admin' : 'admin',
      });
      res.json({ campaign });
    } catch (error) {
      handleRouteError(res, error, 'Failed to review Book Vault campaign');
    }
  });

  app.patch('/api/admin/vault/reports/:id', requireAdmin, async (req: AuthRequest, res) => {
    try {
      const report = await adminReviewVaultReport(req.user!.uid, req.params.id, {
        status: req.body?.status,
        adminNote: typeof req.body?.adminNote === 'string' ? req.body.adminNote : undefined,
      });
      res.json({ report });
    } catch (error) {
      handleRouteError(res, error, 'Failed to update campaign report');
    }
  });

  app.post('/api/admin/vault/refunds', requireAdmin, async (req: AuthRequest, res) => {
    try {
      const allowed = new Set(['under_review', 'approved', 'processed', 'rejected']);
      const decision = String(req.body?.decision ?? '');
      if (!allowed.has(decision)) {
        return res.status(400).json({ error: 'Invalid refund decision.' });
      }
      const refund = await adminProcessVaultRefund(req.user!.uid, {
        refundId: typeof req.body?.refundId === 'string' ? req.body.refundId : undefined,
        transactionId:
          typeof req.body?.transactionId === 'string' ? req.body.transactionId : undefined,
        kind:
          req.body?.kind === 'reversal' || req.body?.kind === 'dispute' ? req.body.kind : 'refund',
        reason: typeof req.body?.reason === 'string' ? req.body.reason : undefined,
        decision: decision as 'under_review' | 'approved' | 'processed' | 'rejected',
        adminNote: typeof req.body?.adminNote === 'string' ? req.body.adminNote : undefined,
        providerRefundRef:
          typeof req.body?.providerRefundRef === 'string'
            ? req.body.providerRefundRef
            : undefined,
      });
      res.json({ refund });
    } catch (error) {
      handleRouteError(res, error, 'Failed to process Book Vault refund');
    }
  });

  app.patch('/api/admin/vault/disbursements/:id', requireAdmin, async (req: AuthRequest, res) => {
    try {
      const allowed = new Set(['under_review', 'approved', 'disbursed', 'rejected', 'failed']);
      const status = String(req.body?.status ?? '');
      if (!allowed.has(status)) {
        return res.status(400).json({ error: 'Invalid disbursement status.' });
      }
      const disbursement = await adminReviewVaultDisbursement(req.user!.uid, req.params.id, {
        status: status as 'under_review' | 'approved' | 'disbursed' | 'rejected' | 'failed',
        adminNote: typeof req.body?.adminNote === 'string' ? req.body.adminNote : undefined,
        providerReference:
          typeof req.body?.providerReference === 'string'
            ? req.body.providerReference
            : undefined,
        failureReason:
          typeof req.body?.failureReason === 'string' ? req.body.failureReason : undefined,
      });
      res.json({ disbursement });
    } catch (error) {
      handleRouteError(res, error, 'Failed to update disbursement request');
    }
  });

  app.post('/api/admin/vault/categories', requireAdmin, async (req: AuthRequest, res) => {
    try {
      const category = await adminSaveVaultCategory(req.user!.uid, {
        id: typeof req.body?.id === 'string' ? req.body.id : undefined,
        name: String(req.body?.name ?? ''),
        description: typeof req.body?.description === 'string' ? req.body.description : undefined,
        sortOrder: req.body?.sortOrder !== undefined ? Number(req.body.sortOrder) : undefined,
        isActive: typeof req.body?.isActive === 'boolean' ? req.body.isActive : undefined,
      });
      res.status(201).json({ category });
    } catch (error) {
      handleRouteError(res, error, 'Failed to save Book Vault category');
    }
  });

  app.patch('/api/admin/vault/funding-config', requireAdmin, async (req: AuthRequest, res) => {
    try {
      const fundingConfig = await adminUpdateVaultFundingConfig(req.user!.uid, req.body ?? {});
      res.json({ fundingConfig });
    } catch (error) {
      handleRouteError(res, error, 'Failed to update Book Vault funding configuration');
    }
  });

  // Book Vault defaults are initialized lazily on first Vault request.

  // ============================================================================
  // PHASE 7: ADVANCED DISCOVERY, RECOMMENDATIONS, REVIEWS & CURATED COLLECTIONS
  // ============================================================================

  const getRequestFingerprint = (req: express.Request) =>
    `${req.ip || 'unknown'}|${String(req.headers['user-agent'] || '').slice(0, 80)}`;

  // Unified Discover Hub (all 12 sections)
  app.get('/api/discovery', optionalAuth, async (req: AuthRequest, res) => {
    try {
      const validSections = new Set<DiscoverySectionId>([
        'for-you',
        'following',
        'trending',
        'new-releases',
        'new-voices',
        'popular-week',
        'most-discussed',
        'editors-picks',
        'recommended',
        'by-genre',
        'by-topic',
        'collections',
      ]);
      const rawSection = typeof req.query.section === 'string' ? req.query.section : 'for-you';
      const section: DiscoverySectionId = validSections.has(rawSection as DiscoverySectionId)
        ? (rawSection as DiscoverySectionId)
        : 'for-you';
      const rawWindow = typeof req.query.window === 'string' ? req.query.window : 'weekly';
      const window: TrendingWindow =
        rawWindow === 'daily' ||
        rawWindow === 'weekly' ||
        rawWindow === 'monthly' ||
        rawWindow === 'all_time'
          ? rawWindow
          : 'weekly';

      const data = await getDiscoverySectionData({
        section,
        window,
        genre: typeof req.query.genre === 'string' ? req.query.genre : undefined,
        topic: typeof req.query.topic === 'string' ? req.query.topic : undefined,
        format: typeof req.query.format === 'string' ? req.query.format : undefined,
        viewerUid: req.user?.uid,
        limit: req.query.limit ? Number(req.query.limit) : undefined,
      });
      res.json(data);
    } catch (error) {
      handleRouteError(res, error, 'Failed to load discovery section');
    }
  });

  // Trending & Popularity rankings with time windows
  app.get('/api/discovery/trending', optionalAuth, async (req: AuthRequest, res) => {
    try {
      const rawWindow = typeof req.query.window === 'string' ? req.query.window : 'weekly';
      const window: TrendingWindow =
        rawWindow === 'daily' ||
        rawWindow === 'weekly' ||
        rawWindow === 'monthly' ||
        rawWindow === 'all_time'
          ? rawWindow
          : 'weekly';
      const data = await getTrendingRankings({
        window,
        viewerUid: req.user?.uid,
        limit: req.query.limit ? Number(req.query.limit) : undefined,
      });
      res.json(data);
    } catch (error) {
      handleRouteError(res, error, 'Failed to load trending rankings');
    }
  });

  // Emerging / New Voices discovery
  app.get('/api/discovery/new-voices', optionalAuth, async (req: AuthRequest, res) => {
    try {
      const voices = await getNewVoices({
        viewerUid: req.user?.uid,
        limit: req.query.limit ? Number(req.query.limit) : undefined,
      });
      res.json({ newVoices: voices });
    } catch (error) {
      handleRouteError(res, error, 'Failed to load New Voices');
    }
  });

  // Personalized Recommendations
  app.get('/api/discovery/recommendations', optionalAuth, async (req: AuthRequest, res) => {
    try {
      const excludeIds =
        typeof req.query.exclude === 'string'
          ? req.query.exclude.split(',').filter(Boolean)
          : [];
      const publicationsList = await getPersonalizedRecommendations({
        viewerUid: req.user?.uid,
        limit: req.query.limit ? Number(req.query.limit) : 12,
        excludeIds,
      });
      res.json({ publications: publicationsList });
    } catch (error) {
      handleRouteError(res, error, 'Failed to load recommendations');
    }
  });

  // Advanced Multi-Entity Search
  app.get('/api/search', optionalAuth, async (req: AuthRequest, res) => {
    try {
      const rawSort = typeof req.query.sort === 'string' ? req.query.sort : 'relevance';
      const sort =
        rawSort === 'recent' || rawSort === 'popular' || rawSort === 'top_rated'
          ? rawSort
          : 'relevance';
      const data = await runAdvancedSearch({
        q: typeof req.query.q === 'string' ? req.query.q : '',
        format: typeof req.query.format === 'string' ? req.query.format : undefined,
        genre: typeof req.query.genre === 'string' ? req.query.genre : undefined,
        topic: typeof req.query.topic === 'string' ? req.query.topic : undefined,
        access: typeof req.query.access === 'string' ? req.query.access : undefined,
        language: typeof req.query.language === 'string' ? req.query.language : undefined,
        sort,
        viewerUid: req.user?.uid,
        fingerprint: getRequestFingerprint(req),
      });
      res.json(data);
    } catch (error) {
      handleRouteError(res, error, 'Failed to execute search');
    }
  });

  // Anti-manipulation discovery & reading analytics event collector
  app.post('/api/discovery/events', optionalAuth, async (req: AuthRequest, res) => {
    try {
      const result = await recordDiscoveryEvent({
        eventType: String(req.body?.eventType ?? ''),
        actorUid: req.user?.uid ?? null,
        fingerprint: getRequestFingerprint(req),
        publicationId:
          typeof req.body?.publicationId === 'string' ? req.body.publicationId : null,
        collectionId:
          typeof req.body?.collectionId === 'string' ? req.body.collectionId : null,
        readingListId:
          typeof req.body?.readingListId === 'string' ? req.body.readingListId : null,
        sourceSurface:
          typeof req.body?.sourceSurface === 'string' ? req.body.sourceSurface : 'discover',
        queryText: typeof req.body?.queryText === 'string' ? req.body.queryText : null,
      });
      res.json(result);
    } catch (error) {
      handleRouteError(res, error, 'Failed to record discovery event');
    }
  });

  // Reading Page Recommendations Bundle
  app.get('/api/publications/:id/recommendations', optionalAuth, async (req: AuthRequest, res) => {
    try {
      const bundle = await getReadingRecommendations(req.params.id, req.user?.uid);
      res.json(bundle);
    } catch (error) {
      handleRouteError(res, error, 'Failed to load reading recommendations');
    }
  });

  // Reader Reviews & Ratings
  app.get('/api/publications/:id/reviews', optionalAuth, async (req: AuthRequest, res) => {
    try {
      let viewerRole: string | undefined;
      if (req.user) {
        const u = await ensureUserFromAuth(req.user);
        viewerRole = u.role;
      }
      const summary = await listPublicationReviews(req.params.id, req.user?.uid, viewerRole);
      res.json(summary);
    } catch (error) {
      handleRouteError(res, error, 'Failed to load reviews');
    }
  });

  app.post('/api/publications/:id/reviews', requireAuth, async (req: AuthRequest, res) => {
    try {
      await ensureUserFromAuth(req.user!);
      const review = await createPublicationReviewRecord(req.user!.uid, req.params.id, {
        rating: Number(req.body?.rating),
        title: typeof req.body?.title === 'string' ? req.body.title : '',
        body: String(req.body?.body ?? ''),
      });
      res.status(201).json({ review });
    } catch (error) {
      handleRouteError(res, error, 'Failed to submit review');
    }
  });

  app.patch('/api/reviews/:id', requireAuth, async (req: AuthRequest, res) => {
    try {
      await ensureUserFromAuth(req.user!);
      const review = await updatePublicationReviewRecord(req.user!.uid, req.params.id, {
        rating: req.body?.rating !== undefined ? Number(req.body.rating) : undefined,
        title: typeof req.body?.title === 'string' ? req.body.title : undefined,
        body: typeof req.body?.body === 'string' ? req.body.body : undefined,
      });
      res.json({ review });
    } catch (error) {
      handleRouteError(res, error, 'Failed to update review');
    }
  });

  app.delete('/api/reviews/:id', requireAuth, async (req: AuthRequest, res) => {
    try {
      const u = await ensureUserFromAuth(req.user!);
      await deletePublicationReviewRecord(req.user!.uid, u.role ?? 'user', req.params.id);
      res.json({ ok: true });
    } catch (error) {
      handleRouteError(res, error, 'Failed to delete review');
    }
  });

  app.post('/api/reviews/:id/helpful', requireAuth, async (req: AuthRequest, res) => {
    try {
      await ensureUserFromAuth(req.user!);
      const result = await toggleReviewHelpfulRecord(req.user!.uid, req.params.id);
      res.json(result);
    } catch (error) {
      handleRouteError(res, error, 'Failed to update helpful vote');
    }
  });

  app.post('/api/reviews/:id/report', requireAuth, async (req: AuthRequest, res) => {
    try {
      await ensureUserFromAuth(req.user!);
      const report = await reportPublicationReviewRecord(req.user!.uid, req.params.id, {
        reason: String(req.body?.reason ?? ''),
        details: typeof req.body?.details === 'string' ? req.body.details : '',
      });
      res.status(201).json({ report });
    } catch (error) {
      handleRouteError(res, error, 'Failed to report review');
    }
  });

  // Enhanced Reading Lists (edit, delete, reorder, follow)
  app.patch('/api/reading-lists/:id', requireAuth, async (req: AuthRequest, res) => {
    try {
      await ensureUserFromAuth(req.user!);
      const list = await updateReadingListRecord(req.user!.uid, req.params.id, {
        title: typeof req.body?.title === 'string' ? req.body.title : undefined,
        description:
          typeof req.body?.description === 'string' ? req.body.description : undefined,
        coverImage: req.body?.coverImage !== undefined ? req.body.coverImage : undefined,
        isPublic: typeof req.body?.isPublic === 'boolean' ? req.body.isPublic : undefined,
      });
      res.json({ readingList: list });
    } catch (error) {
      handleRouteError(res, error, 'Failed to update reading list');
    }
  });

  app.delete('/api/reading-lists/:id', requireAuth, async (req: AuthRequest, res) => {
    try {
      await ensureUserFromAuth(req.user!);
      await deleteReadingListRecord(req.user!.uid, req.params.id);
      res.json({ ok: true });
    } catch (error) {
      handleRouteError(res, error, 'Failed to delete reading list');
    }
  });

  app.put('/api/reading-lists/:id/order', requireAuth, async (req: AuthRequest, res) => {
    try {
      await ensureUserFromAuth(req.user!);
      const orderedIds = Array.isArray(req.body?.publicationIds)
        ? req.body.publicationIds.map(String)
        : [];
      const result = await reorderReadingListItemsRecord(
        req.user!.uid,
        req.params.id,
        orderedIds,
      );
      res.json(result);
    } catch (error) {
      handleRouteError(res, error, 'Failed to reorder reading list');
    }
  });

  app.post('/api/reading-lists/:id/follow', requireAuth, async (req: AuthRequest, res) => {
    try {
      await ensureUserFromAuth(req.user!);
      const result = await toggleFollowReadingListRecord(req.user!.uid, req.params.id);
      res.json(result);
    } catch (error) {
      handleRouteError(res, error, 'Failed to follow reading list');
    }
  });

  // Curated Editorial Collections
  app.get('/api/collections', optionalAuth, async (req: AuthRequest, res) => {
    try {
      const collections = await listCuratedCollections({
        viewerUid: req.user?.uid,
        featuredOnly: req.query.featured === 'true',
        genre: typeof req.query.genre === 'string' ? req.query.genre : undefined,
        limit: req.query.limit ? Number(req.query.limit) : undefined,
      });
      res.json({ collections });
    } catch (error) {
      handleRouteError(res, error, 'Failed to load curated collections');
    }
  });

  app.get('/api/collections/:slugOrId', optionalAuth, async (req: AuthRequest, res) => {
    try {
      let isAdmin = false;
      if (req.user) {
        const u = await ensureUserFromAuth(req.user);
        isAdmin = isAdminRole(u.role);
      }
      const collection = await getCuratedCollectionDetail(
        req.params.slugOrId,
        req.user?.uid,
        isAdmin,
      );
      if (!collection) {
        return res.status(404).json({ error: 'Collection not found.' });
      }
      recordDiscoveryEvent({
        eventType: 'collection_view',
        actorUid: req.user?.uid ?? null,
        fingerprint: getRequestFingerprint(req),
        collectionId: collection.id,
        sourceSurface: 'collection_detail',
      }).catch(() => {});
      return res.json({ collection });
    } catch (error) {
      return handleRouteError(res, error, 'Failed to load collection');
    }
  });

  app.post('/api/collections/:id/follow', requireAuth, async (req: AuthRequest, res) => {
    try {
      await ensureUserFromAuth(req.user!);
      const result = await toggleFollowCollectionRecord(req.user!.uid, req.params.id);
      res.json(result);
    } catch (error) {
      handleRouteError(res, error, 'Failed to update collection follow');
    }
  });

  // Reader Public Extras (reviews, optional reading activity, similar readers)
  app.get('/api/writers/:handle/reader-activity', optionalAuth, async (req: AuthRequest, res) => {
    try {
      const extras = await getReaderPublicExtras(req.params.handle, req.user?.uid);
      res.json(extras);
    } catch (error) {
      handleRouteError(res, error, 'Failed to load reader discovery details');
    }
  });

  // Admin Discovery Analytics & Editorial Controls (strict RBAC via requireAdmin)
  app.get('/api/admin/discovery/dashboard', requireAdmin, async (req: AuthRequest, res) => {
    try {
      const data = await getAdminDiscoveryDashboard(req.user!.uid);
      res.json(data);
    } catch (error) {
      handleRouteError(res, error, 'Failed to load admin discovery dashboard');
    }
  });

  app.post('/api/admin/discovery/collections', requireAdmin, async (req: AuthRequest, res) => {
    try {
      const collection = await adminSaveCuratedCollection(req.user!.uid, req.body ?? {});
      res.status(201).json({ collection });
    } catch (error) {
      handleRouteError(res, error, 'Failed to create curated collection');
    }
  });

  app.put('/api/admin/discovery/collections/:id', requireAdmin, async (req: AuthRequest, res) => {
    try {
      const collection = await adminSaveCuratedCollection(req.user!.uid, {
        ...(req.body ?? {}),
        id: req.params.id,
      });
      res.json({ collection });
    } catch (error) {
      handleRouteError(res, error, 'Failed to update curated collection');
    }
  });

  app.put(
    '/api/admin/discovery/collections/:id/items',
    requireAdmin,
    async (req: AuthRequest, res) => {
      try {
        const items = Array.isArray(req.body?.items) ? req.body.items : [];
        const collection = await adminUpdateCollectionItems(req.user!.uid, req.params.id, items);
        res.json({ collection });
      } catch (error) {
        handleRouteError(res, error, 'Failed to update collection publications');
      }
    },
  );

  app.delete('/api/admin/discovery/collections/:id', requireAdmin, async (req: AuthRequest, res) => {
    try {
      await adminDeleteCuratedCollection(req.params.id);
      res.json({ ok: true });
    } catch (error) {
      handleRouteError(res, error, 'Failed to delete curated collection');
    }
  });

  app.patch('/api/admin/discovery/publications/:id', requireAdmin, async (req: AuthRequest, res) => {
    try {
      const result = await adminUpdatePublicationDiscovery(req.params.id, {
        isLeadFeature:
          typeof req.body?.isLeadFeature === 'boolean' ? req.body.isLeadFeature : undefined,
        isEditorPick:
          typeof req.body?.isEditorPick === 'boolean' ? req.body.isEditorPick : undefined,
        discoveryHidden:
          typeof req.body?.discoveryHidden === 'boolean' ? req.body.discoveryHidden : undefined,
      });
      res.json(result);
    } catch (error) {
      handleRouteError(res, error, 'Failed to update publication discovery settings');
    }
  });

  app.patch('/api/admin/discovery/writers/:uid', requireAdmin, async (req: AuthRequest, res) => {
    try {
      const result = await adminUpdateWriterDiscovery(req.params.uid, {
        isEmergingVoice:
          typeof req.body?.isEmergingVoice === 'boolean' ? req.body.isEmergingVoice : undefined,
        isFeaturedWriter:
          typeof req.body?.isFeaturedWriter === 'boolean' ? req.body.isFeaturedWriter : undefined,
      });
      res.json(result);
    } catch (error) {
      handleRouteError(res, error, 'Failed to update writer discovery settings');
    }
  });

  app.patch('/api/admin/discovery/reviews/:id', requireAdmin, async (req: AuthRequest, res) => {
    try {
      const result = await adminModerateReview(req.user!.uid, req.params.id, {
        status: String(req.body?.status ?? ''),
        moderationNote:
          typeof req.body?.moderationNote === 'string' ? req.body.moderationNote : undefined,
      });
      res.json(result);
    } catch (error) {
      handleRouteError(res, error, 'Failed to moderate review');
    }
  });

  app.patch(
    '/api/admin/discovery/review-reports/:id',
    requireAdmin,
    async (req: AuthRequest, res) => {
      try {
        const result = await adminReviewReviewReport(req.user!.uid, req.params.id, {
          status: String(req.body?.status ?? ''),
          adminNote: typeof req.body?.adminNote === 'string' ? req.body.adminNote : undefined,
          reviewAction:
            req.body?.reviewAction === 'keep' ||
            req.body?.reviewAction === 'hide' ||
            req.body?.reviewAction === 'remove'
              ? req.body.reviewAction
              : undefined,
        });
        res.json(result);
      } catch (error) {
        handleRouteError(res, error, 'Failed to resolve review report');
      }
    },
  );

  app.patch(
    '/api/admin/discovery/reading-lists/:id',
    requireAdmin,
    async (req: AuthRequest, res) => {
      try {
        const result = await adminModerateReadingList(
          req.params.id,
          Boolean(req.body?.isHiddenByAdmin),
        );
        res.json(result);
      } catch (error) {
        handleRouteError(res, error, 'Failed to moderate reading list');
      }
    },
  );

  app.patch('/api/admin/discovery/ranking-config', requireAdmin, async (req: AuthRequest, res) => {
    try {
      const rankingConfig = await adminUpdateDiscoveryRankingConfig(req.user!.uid, req.body ?? {});
      res.json({ rankingConfig });
    } catch (error) {
      handleRouteError(res, error, 'Failed to update discovery ranking configuration');
    }
  });

  // Phase 7 discovery defaults are initialized lazily on first Discovery request.

  // ============================================================================
  // PHASE 5B: READER WALLETS, BOOK TOKENS, CONTENT UNLOCKS & ADMIN FINANCE
  // ============================================================================

  // Public market & token package catalog (for paywalls and pricing previews)
  app.get('/api/tokens/packages', optionalAuth, async (req: AuthRequest, res) => {
    try {
      const country =
        typeof req.query.country === 'string' && req.query.country.trim()
          ? req.query.country.trim()
          : undefined;
      const data = await listPublicTokenPackages(country);
      res.json(data);
    } catch (error) {
      handleRouteError(res, error, 'Failed to load Book Token packages');
    }
  });

  // Authenticated Reader Wallet Dashboard & Lightweight Summary
  app.get('/api/wallet', requireAuth, async (req: AuthRequest, res) => {
    try {
      await ensureUserFromAuth(req.user!);
      const data = await getReaderWalletDashboard(req.user!.uid);
      res.json(data);
    } catch (error) {
      handleRouteError(res, error, 'Failed to load reader wallet');
    }
  });

  app.get('/api/wallet/summary', requireAuth, async (req: AuthRequest, res) => {
    try {
      await ensureUserFromAuth(req.user!);
      const wallet = await getReaderWalletSummary(req.user!.uid);
      res.json({ wallet });
    } catch (error) {
      handleRouteError(res, error, 'Failed to load wallet summary');
    }
  });

  app.patch('/api/wallet/market', requireAuth, async (req: AuthRequest, res) => {
    try {
      await ensureUserFromAuth(req.user!);
      const countryCode = String(req.body?.countryCode ?? '');
      const wallet = await updateUserWalletMarket(req.user!.uid, countryCode);
      res.json({ wallet });
    } catch (error) {
      handleRouteError(res, error, 'Failed to switch wallet country');
    }
  });

  // Wallet Top-Up Initiation & Server-Side Verification
  app.post('/api/wallet/topups', requireAuth, async (req: AuthRequest, res) => {
    try {
      await ensureUserFromAuth(req.user!);
      const proto = (req.headers['x-forwarded-proto'] as string) || req.protocol || 'https';
      const host = req.headers['x-forwarded-host'] || req.headers.host || `localhost:${PORT}`;
      const appOrigin =
        process.env.APP_URL && process.env.APP_URL !== 'MY_APP_URL'
          ? process.env.APP_URL
          : `${proto}://${host}`;
      const result = await initiateWalletTopup(req.user!.uid, {
        amountMinor: Number(req.body?.amountMinor ?? 0),
        countryCode: typeof req.body?.countryCode === 'string' ? req.body.countryCode : undefined,
        paymentMethod:
          typeof req.body?.paymentMethod === 'string' ? req.body.paymentMethod : undefined,
        appOrigin,
        idempotencyKey:
          typeof req.body?.idempotencyKey === 'string' ? req.body.idempotencyKey : undefined,
      });
      res.status(201).json(result);
    } catch (error) {
      handleRouteError(res, error, 'Failed to initiate wallet top-up');
    }
  });

  app.get('/api/wallet/topups/:txRef', requireAuth, async (req: AuthRequest, res) => {
    try {
      await ensureUserFromAuth(req.user!);
      const topup = await getWalletTopupSummary(req.params.txRef, req.user!.uid);
      res.json({ topup });
    } catch (error) {
      handleRouteError(res, error, 'Failed to load wallet top-up details');
    }
  });

  app.post('/api/wallet/topups/verify', requireAuth, async (req: AuthRequest, res) => {
    try {
      await ensureUserFromAuth(req.user!);
      const txRef = typeof req.body?.txRef === 'string' ? req.body.txRef : '';
      if (!txRef) return res.status(400).json({ error: 'txRef is required.' });
      const rawSim = req.body?.simulatedOutcome;
      const simulatedOutcome =
        rawSim === 'successful' ||
        rawSim === 'failed' ||
        rawSim === 'cancelled' ||
        rawSim === 'abandoned'
          ? rawSim
          : undefined;
      const result = await verifyAndFinalizeWalletTopup({
        txRef,
        providerTransactionId:
          typeof req.body?.providerTransactionId === 'string'
            ? req.body.providerTransactionId
            : undefined,
        actorUid: req.user!.uid,
        actorRole: 'user',
        simulatedOutcome,
      });
      res.json(result);
    } catch (error) {
      handleRouteError(res, error, 'Failed to verify wallet top-up');
    }
  });

  // Purchase Book Tokens using Wallet Balance + Redeem Promotional Campaign
  app.post('/api/wallet/tokens/purchase', requireAuth, async (req: AuthRequest, res) => {
    try {
      await ensureUserFromAuth(req.user!);
      const result = await purchaseBookTokens(req.user!.uid, {
        packageId: typeof req.body?.packageId === 'string' ? req.body.packageId : undefined,
        customTokenQuantity:
          req.body?.customTokenQuantity !== undefined
            ? Number(req.body.customTokenQuantity)
            : undefined,
        idempotencyKey:
          typeof req.body?.idempotencyKey === 'string' ? req.body.idempotencyKey : undefined,
      });
      res.status(201).json(result);
    } catch (error) {
      handleRouteError(res, error, 'Failed to purchase Book Tokens');
    }
  });

  app.post('/api/wallet/tokens/redeem-promo', requireAuth, async (req: AuthRequest, res) => {
    try {
      await ensureUserFromAuth(req.user!);
      const result = await redeemPromoTokenCampaign(req.user!.uid, String(req.body?.code ?? ''));
      res.status(201).json(result);
    } catch (error) {
      handleRouteError(res, error, 'Failed to redeem promotional token code');
    }
  });

  // Unlock Paid Publication / Chapter with Book Tokens
  app.post('/api/publications/:id/unlock', requireAuth, async (req: AuthRequest, res) => {
    try {
      await ensureUserFromAuth(req.user!);
      const result = await unlockPublicationWithTokens(
        req.user!.uid,
        req.params.id,
        typeof req.body?.idempotencyKey === 'string' ? req.body.idempotencyKey : undefined,
      );
      res.status(201).json(result);
    } catch (error) {
      handleRouteError(res, error, 'Failed to unlock publication with Book Tokens');
    }
  });

  app.get('/api/reader/unlocks', requireAuth, async (req: AuthRequest, res) => {
    try {
      await ensureUserFromAuth(req.user!);
      const unlocks = await listReaderTokenUnlocks(req.user!.uid);
      res.json({ unlocks });
    } catch (error) {
      handleRouteError(res, error, 'Failed to load unlocked publications');
    }
  });

  // Reader Wallet / Token / Unlock Refund Request
  app.post('/api/wallet/refunds', requireAuth, async (req: AuthRequest, res) => {
    try {
      await ensureUserFromAuth(req.user!);
      const scope = String(req.body?.refundScope ?? '');
      if (scope !== 'wallet_topup' && scope !== 'token_purchase' && scope !== 'token_unlock') {
        return res.status(400).json({ error: 'Invalid refundScope.' });
      }
      const refund = await requestWalletRefund(req.user!.uid, {
        refundScope: scope,
        targetId: String(req.body?.targetId ?? ''),
        reason: String(req.body?.reason ?? ''),
      });
      res.status(201).json({ refund });
    } catch (error) {
      handleRouteError(res, error, 'Failed to submit wallet refund request');
    }
  });

  // --- Admin Wallet & Book Token Finance Controls (strict RBAC via requireAdmin) ---
  app.get('/api/admin/finance/wallets', requireAdmin, async (req: AuthRequest, res) => {
    try {
      const rawRange = req.query.dateRange;
      const dateRange =
        rawRange === '7d' || rawRange === '30d' || rawRange === '90d' || rawRange === 'all'
          ? rawRange
          : 'all';
      const data = await getAdminWalletFinanceDashboard({
        country: typeof req.query.country === 'string' ? req.query.country : undefined,
        currency: typeof req.query.currency === 'string' ? req.query.currency : undefined,
        userQuery: typeof req.query.userQuery === 'string' ? req.query.userQuery : undefined,
        dateRange,
      });
      res.json(data);
    } catch (error) {
      handleRouteError(res, error, 'Failed to load admin wallet finance dashboard');
    }
  });

  app.post('/api/admin/finance/packages', requireAdmin, async (req: AuthRequest, res) => {
    try {
      const pkg = await adminSaveTokenPackage(req.user!.uid, {
        countryCode: String(req.body?.countryCode ?? 'NG'),
        name: String(req.body?.name ?? ''),
        description: typeof req.body?.description === 'string' ? req.body.description : '',
        tokenQuantity: Number(req.body?.tokenQuantity ?? 0),
        bonusTokens: req.body?.bonusTokens !== undefined ? Number(req.body.bonusTokens) : 0,
        priceMinor: Number(req.body?.priceMinor ?? 0),
        isPromotional: Boolean(req.body?.isPromotional),
        enabled: typeof req.body?.enabled === 'boolean' ? req.body.enabled : true,
        sortOrder: req.body?.sortOrder !== undefined ? Number(req.body.sortOrder) : 10,
      });
      res.status(201).json({ package: pkg });
    } catch (error) {
      handleRouteError(res, error, 'Failed to create token package');
    }
  });

  app.put('/api/admin/finance/packages/reorder', requireAdmin, async (req: AuthRequest, res) => {
    try {
      const orderedIds = Array.isArray(req.body?.orderedIds)
        ? req.body.orderedIds.map((id: unknown) => String(id))
        : [];
      await adminReorderTokenPackages(req.user!.uid, orderedIds);
      res.json({ ok: true });
    } catch (error) {
      handleRouteError(res, error, 'Failed to reorder token packages');
    }
  });

  app.put('/api/admin/finance/packages/:id', requireAdmin, async (req: AuthRequest, res) => {
    try {
      const pkg = await adminSaveTokenPackage(req.user!.uid, {
        id: req.params.id,
        countryCode: String(req.body?.countryCode ?? 'NG'),
        name: String(req.body?.name ?? ''),
        description: typeof req.body?.description === 'string' ? req.body.description : '',
        tokenQuantity: Number(req.body?.tokenQuantity ?? 0),
        bonusTokens: req.body?.bonusTokens !== undefined ? Number(req.body.bonusTokens) : 0,
        priceMinor: Number(req.body?.priceMinor ?? 0),
        isPromotional: Boolean(req.body?.isPromotional),
        enabled: typeof req.body?.enabled === 'boolean' ? req.body.enabled : true,
        sortOrder: req.body?.sortOrder !== undefined ? Number(req.body.sortOrder) : 0,
      });
      res.json({ package: pkg });
    } catch (error) {
      handleRouteError(res, error, 'Failed to update token package');
    }
  });

  app.delete('/api/admin/finance/packages/:id', requireAdmin, async (req: AuthRequest, res) => {
    try {
      await adminDeleteTokenPackage(req.user!.uid, req.params.id);
      res.json({ ok: true });
    } catch (error) {
      handleRouteError(res, error, 'Failed to delete token package');
    }
  });

  app.post('/api/admin/finance/promo-campaigns', requireAdmin, async (req: AuthRequest, res) => {
    try {
      const campaign = await adminSavePromoCampaign(req.user!.uid, {
        id: typeof req.body?.id === 'string' ? req.body.id : undefined,
        code: String(req.body?.code ?? ''),
        name: String(req.body?.name ?? ''),
        description: typeof req.body?.description === 'string' ? req.body.description : '',
        countryCode: typeof req.body?.countryCode === 'string' ? req.body.countryCode : null,
        bonusTokens: Number(req.body?.bonusTokens ?? 0),
        maxRedemptions:
          req.body?.maxRedemptions !== undefined && req.body?.maxRedemptions !== null
            ? Number(req.body.maxRedemptions)
            : null,
        earnsWriterCash: Boolean(req.body?.earnsWriterCash),
        enabled: typeof req.body?.enabled === 'boolean' ? req.body.enabled : true,
      });
      res.status(201).json({ campaign });
    } catch (error) {
      handleRouteError(res, error, 'Failed to save promo token campaign');
    }
  });

  app.post('/api/admin/finance/adjustments', requireAdmin, async (req: AuthRequest, res) => {
    try {
      const kind = String(req.body?.adjustmentKind ?? '');
      if (kind !== 'wallet_monetary' && kind !== 'promo_tokens' && kind !== 'purchased_tokens') {
        return res.status(400).json({ error: 'Invalid adjustmentKind.' });
      }
      const wallet = await adminAdjustUserWallet(req.user!.uid, {
        targetUid: String(req.body?.targetUid ?? ''),
        adjustmentKind: kind,
        delta: Number(req.body?.delta ?? 0),
        reason: String(req.body?.reason ?? ''),
        walletStatus:
          req.body?.walletStatus === 'active' ||
          req.body?.walletStatus === 'restricted' ||
          req.body?.walletStatus === 'frozen'
            ? req.body.walletStatus
            : undefined,
      });
      res.json({ wallet });
    } catch (error) {
      handleRouteError(res, error, 'Failed to apply wallet adjustment');
    }
  });

  app.post('/api/admin/finance/wallet-refunds', requireAdmin, async (req: AuthRequest, res) => {
    try {
      const allowedDecisions = new Set(['under_review', 'approved', 'processed', 'rejected']);
      const decision = String(req.body?.decision ?? '');
      if (!allowedDecisions.has(decision)) {
        return res.status(400).json({ error: 'Invalid wallet refund decision.' });
      }
      const refund = await adminReviewWalletRefund(req.user!.uid, {
        refundId: typeof req.body?.refundId === 'string' ? req.body.refundId : undefined,
        refundScope:
          req.body?.refundScope === 'wallet_topup' ||
          req.body?.refundScope === 'token_purchase' ||
          req.body?.refundScope === 'token_unlock'
            ? req.body.refundScope
            : undefined,
        targetId: typeof req.body?.targetId === 'string' ? req.body.targetId : undefined,
        reason: typeof req.body?.reason === 'string' ? req.body.reason : undefined,
        decision: decision as 'under_review' | 'approved' | 'processed' | 'rejected',
        revokeAccess:
          typeof req.body?.revokeAccess === 'boolean' ? req.body.revokeAccess : undefined,
        adminNote: typeof req.body?.adminNote === 'string' ? req.body.adminNote : undefined,
      });
      res.json({ refund });
    } catch (error) {
      handleRouteError(res, error, 'Failed to review wallet refund');
    }
  });

  app.patch(
    '/api/admin/finance/markets/:countryCode/wallet',
    requireAdmin,
    async (req: AuthRequest, res) => {
      try {
        const market = await adminUpdateMarketWalletConfig(
          req.user!.uid,
          req.params.countryCode,
          req.body ?? {},
        );
        res.json({ market });
      } catch (error) {
        handleRouteError(res, error, 'Failed to update market wallet settings');
      }
    },
  );

  // --- Admin Dashboard Overview & Super Admin Role Management (strict RBAC) ---
  app.get('/api/admin/overview', requireAdmin, async (req: AuthRequest, res) => {
    try {
      const overview = await getAdminOverviewStats(req.userRole ?? 'admin');
      res.json(overview);
    } catch (error) {
      handleRouteError(res, error, 'Failed to load admin overview');
    }
  });

  app.get('/api/admin/users', requireAdmin, async (req: AuthRequest, res) => {
    try {
      const directory = await listAdminUsersDirectory({
        q: typeof req.query.q === 'string' ? req.query.q : undefined,
        role: typeof req.query.role === 'string' ? req.query.role : undefined,
      });
      res.json(directory);
    } catch (error) {
      handleRouteError(res, error, 'Failed to load user role directory');
    }
  });

  app.patch('/api/admin/users/:uid/role', requireSuperAdmin, async (req: AuthRequest, res) => {
    try {
      const newRole = String(req.body?.role ?? '') as UserRole;
      const reason = String(req.body?.reason ?? '');
      const result = await superAdminUpdateUserRole({
        actorUid: req.user!.uid,
        actorEmail: req.user!.email ?? 'super_admin',
        targetUid: req.params.uid,
        newRole,
        reason,
      });
      res.json(result);
    } catch (error) {
      handleRouteError(res, error, 'Failed to update user role');
    }
  });

  // --- Vite Middleware (Dev) or Static Dist (Prod) ---
  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  try {
    const repair = await repairLegacyBookChapterData();
    if (repair.seriesConverted > 0 || repair.orphanedChaptersAttached > 0) {
      console.log('Legacy book/chapter repair applied:', repair.repairedDetails);
    }
  } catch (repairErr) {
    console.error('Non-fatal error during legacy book/chapter repair:', repairErr);
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Mypagewright server listening on http://0.0.0.0:${PORT} (prod=${isProd})`);
  });
}

startServer().catch((err) => {
  console.error('Fatal server startup error:', err);
  process.exit(1);
});
