export type PublicationFormat =
  | 'essay'
  | 'article'
  | 'blog'
  | 'book'
  | 'series'
  | 'chapter'
  | 'poetry'
  | 'post';

export type PublicationStatus = 'draft' | 'published' | 'archived' | 'unlisted';

export type BookState = 'ongoing' | 'completed';

export type AccessTier = 'free' | 'paid';

export type CoverTheme = 'teal' | 'mint' | 'violet' | 'apricot' | 'forest';

export type WorkspaceMode = 'reader' | 'writer';

export type OnboardingIntent = 'reading' | 'writing' | 'both';

export type UserRole = 'reader' | 'writer' | 'admin' | 'super_admin';

export const ROLE_LABELS: Record<UserRole, string> = {
  reader: 'Reader',
  writer: 'Writer',
  admin: 'Admin',
  super_admin: 'Super Admin',
};

export function normalizeUserRole(raw?: string | null): UserRole {
  if (raw === 'super_admin') return 'super_admin';
  if (raw === 'admin') return 'admin';
  if (raw === 'writer') return 'writer';
  return 'reader';
}

export function isAdminRole(role?: string | null): boolean {
  return role === 'admin' || role === 'super_admin';
}

export function isSuperAdminRole(role?: string | null): boolean {
  return role === 'super_admin';
}

export function isWriterRole(role?: string | null): boolean {
  return role === 'writer' || role === 'admin' || role === 'super_admin';
}

export type SupportedCurrency = 'NGN' | 'GHS' | 'KES' | 'RWF';

export type PaymentEnvironment = 'test' | 'live';

export type PaymentTransactionStatus =
  | 'initiated'
  | 'pending'
  | 'successful'
  | 'failed'
  | 'cancelled'
  | 'abandoned'
  | 'refunded'
  | 'disputed';

export type PurchaseStatus = 'completed' | 'refunded' | 'disputed' | 'revoked';

export type EntitlementStatus = 'active' | 'revoked' | 'suspended';

export type PayoutRequestStatus =
  | 'requested'
  | 'under_review'
  | 'approved'
  | 'processing'
  | 'paid'
  | 'rejected'
  | 'failed';

export type RefundStatus = 'requested' | 'under_review' | 'approved' | 'processed' | 'rejected';

export type CommunityPostCategory =
  | 'reading_update'
  | 'question'
  | 'recommendation'
  | 'writing_update'
  | 'announcement'
  | 'book_thought'
  | 'publication_announcement';

export type CommunityReactionType = 'like' | 'insightful' | 'celebrate';

export type NotificationType =
  | 'like'
  | 'comment'
  | 'reply'
  | 'follow'
  | 'chapter'
  | 'publication'
  | 'community_reaction'
  | 'community_comment'
  | 'community_reply'
  | 'book_vault'
  | 'purchase'
  | 'payout'
  | 'refund'
  | 'review'
  | 'review_helpful'
  | 'list_follow'
  | 'genre_release'
  | 'collection_update'
  | 'recommendation';

export interface ExternalLink {
  label: string;
  url: string;
}

export interface UserProfile {
  id: string; // matches PostgreSQL users.uid
  handle: string;
  displayName: string;
  email?: string; // only populated for the authenticated owner
  emailVerified?: boolean;
  location: string;
  bio: string;
  avatarUrl?: string | null;
  coverImageUrl?: string | null;
  avatarTone: CoverTheme;
  bannerTone: CoverTheme;
  genres: string[];
  credits: string[];
  externalLinks: ExternalLink[];
  featuredPublicationIds: string[];
  readingInterests: string[];
  profileVisibility?: 'public' | 'members';
  showReadingActivity?: boolean;
  showCommunityActivity?: boolean;
  showFollowersList?: boolean;
  showPublicReviews?: boolean;
  allowComments?: boolean;
  followedTopics?: string[];
  onboardingCompleted?: boolean;
  onboardingStep?: number;
  onboardingIntent?: OnboardingIntent | null;
  preferredWorkspace?: WorkspaceMode;
  lastWorkspace?: WorkspaceMode;
  role?: UserRole;
  followersCount: number;
  followingCount: number;
  joinedDate: string;
  isEmergingVoice?: boolean;
  isFeaturedWriter?: boolean;
  isCurrentUser?: boolean;
}

export interface Publication {
  id: string;
  slug: string;
  format: PublicationFormat;
  status: PublicationStatus;
  bookState?: BookState | null;
  accessTier: AccessTier;
  priceLabel?: string | null;
  priceMinor?: number | null;
  currency?: string | null;
  tokenPrice?: number | null;
  freePreviewPercent?: number;
  freePreviewText?: string | null;
  hasAccess?: boolean;
  isLocked?: boolean;
  purchasedAt?: string | null;
  title: string;
  subtitle?: string | null;
  excerpt: string;
  content: string;
  coverImage?: string | null;
  coverTheme: CoverTheme;
  authorId: string;
  author?: UserProfile;
  parentBookId?: string | null;
  parentBookTitle?: string | null;
  parentBookSlug?: string | null;
  chapterNumber?: number | null;
  publishedChaptersCount?: number;
  totalChaptersCount?: number;
  matchedChapter?: {
    id: string;
    slug: string;
    title: string;
    chapterNumber: number | null;
  } | null;
  compiledFromEssayIds?: string[];
  genres: string[];
  tags: string[];
  readTimeMinutes: number;
  wordCount: number;
  publishedAt: string;
  updatedAt: string;
  likesCount: number;
  commentsCount: number;
  bookmarksCount: number;
  viewsCount: number;
  averageRating?: number | null;
  reviewsCount?: number;
  language?: string;
  isLeadFeature?: boolean;
  isEditorPick?: boolean;
  discoveryHidden?: boolean;
  recommendationReason?: string | null;
  isLiked?: boolean;
  isBookmarked?: boolean;
  readingProgressPercent?: number;
}

export interface PublicationComment {
  id: string;
  publicationId: string;
  authorId: string;
  author?: UserProfile;
  parentCommentId?: string | null;
  body: string;
  createdAt: string;
  isEdited?: boolean;
  likesCount: number;
  isLiked?: boolean;
  canEdit?: boolean;
  canDelete?: boolean;
  replies?: PublicationComment[];
}

export interface CommunityPostComment {
  id: string;
  postId: string;
  authorId: string;
  author?: UserProfile;
  parentCommentId?: string | null;
  body: string;
  createdAt: string;
  isEdited?: boolean;
  likesCount: number;
  isLiked?: boolean;
  canEdit?: boolean;
  canDelete?: boolean;
  replies?: CommunityPostComment[];
}

export interface CommunityPost {
  id: string;
  authorId: string;
  author?: UserProfile;
  category: CommunityPostCategory;
  body: string;
  imageUrl?: string | null;
  linkedPublicationId?: string | null;
  linkedPublication?: Pick<
    Publication,
    'id' | 'slug' | 'title' | 'format' | 'excerpt' | 'readTimeMinutes' | 'coverImage' | 'coverTheme' | 'author'
  > | null;
  createdAt: string;
  isEdited?: boolean;
  reactionsCount: number;
  reactionBreakdown: Record<CommunityReactionType, number>;
  viewerReaction?: CommunityReactionType | null;
  commentsCount: number;
  canEdit?: boolean;
  canDelete?: boolean;
}

export interface ReadingProgress {
  publicationId: string;
  percent: number;
  lastReadAt: string;
  publication?: Publication;
}

export interface ReadingList {
  id: string;
  title: string;
  description: string;
  coverImage?: string | null;
  ownerId: string;
  owner?: UserProfile;
  isPublic: boolean;
  isHiddenByAdmin?: boolean;
  followersCount?: number;
  isFollowing?: boolean;
  publicationIds: string[];
  publications?: Publication[];
  updatedAt: string;
}

export interface NotificationItem {
  id: string;
  type: NotificationType;
  actorId: string;
  actor?: UserProfile;
  publicationId?: string | null;
  publicationSlug?: string | null;
  communityPostId?: string | null;
  vaultCampaignId?: string | null;
  vaultCampaignSlug?: string | null;
  readingListId?: string | null;
  collectionId?: string | null;
  collectionSlug?: string | null;
  reviewId?: string | null;
  commentId?: string | null;
  message: string;
  createdAt: string;
  read: boolean;
}

export interface NotificationPreferences {
  notifyFollows: boolean;
  notifyPublicationLikes: boolean;
  notifyPublicationComments: boolean;
  notifyCommentReplies: boolean;
  notifyCommunityReactions: boolean;
  notifyCommunityReplies: boolean;
  notifyFollowedPublications: boolean;
  notifyBookVaultUpdates: boolean;
  notifyReviews: boolean;
  notifyReviewHelpful: boolean;
  notifyListFollows: boolean;
  notifyGenreReleases: boolean;
  notifyCollectionUpdates: boolean;
  notifyRecommendations: boolean;
}

export interface ReadingPreferences {
  fontSize: 'sm' | 'md' | 'lg' | 'xl';
  lineHeight: 'snug' | 'relaxed' | 'loose';
  fontFamily: 'serif' | 'sans';
}

export type AppSection =
  | 'discover'
  | 'following'
  | 'community'
  | 'explore'
  | 'search'
  | 'library'
  | 'write'
  | 'notifications'
  | 'profile'
  | 'read'
  | 'writer'
  | 'list'
  | 'auth'
  | 'onboarding'
  | 'settings'
  | 'writer-overview'
  | 'writer-publications'
  | 'writer-drafts'
  | 'writer-books'
  | 'writer-analytics'
  | 'writer-earnings'
  | 'writer-vault'
  | 'vault'
  | 'vault-checkout'
  | 'checkout'
  | 'wallet'
  | 'wallet-checkout'
  | 'collections'
  | 'collection'
  | 'admin'
  | 'admin-users'
  | 'admin-monetization'
  | 'admin-vault'
  | 'admin-discovery';

export interface RouteState {
  section: AppSection;
  param?: string;
}

export type ProviderAvailabilityTier =
  | 'supported'
  | 'limited'
  | 'requires_additional_provider';

export interface CountryProviderAvailabilityItem {
  id: string;
  countryCode: string;
  providerCode: string;
  providerDisplayName: string;
  availabilityStatus: ProviderAvailabilityTier | 'unavailable';
  acceptsPayments: boolean;
  supportsSettlement: boolean;
  supportsRefunds: boolean;
  supportsAutomatedPayouts: boolean;
  supportedMethods: string[];
  accountRequirement: string;
  notes: string;
}

export interface CountryPaymentConfigItem {
  countryCode: string;
  countryName: string;
  currency: string;
  currencySymbol: string;
  minorUnits: number;
  providerCode: string;
  providerAvailability: ProviderAvailabilityTier;
  availabilityReason: string;
  enabled: boolean;
  paymentMethods: string[];
  payoutMethods: string[];
  minTransactionMinor: number;
  maxTransactionMinor: number;
  minPayoutMinor: number;
  settlementSchedule: string;
  estimatedProcessingFeeBps: number;
  processingFeeFixedMinor: number;
  taxRateBps: number;
  payoutsEnabled: boolean;
  walletFundingEnabled: boolean;
  tokenPurchasesEnabled: boolean;
  walletMaxBalanceMinor: number;
  walletTopupPresetsMinor: number[];
  tokenUnitPriceMinor: number;
  customTokenPurchaseEnabled: boolean;
  minTokenPurchase: number;
  maxTokenPurchase: number;
  notes: string;
  providerMatrix?: CountryProviderAvailabilityItem[];
}

export interface PaymentProviderConfigItem {
  id: string;
  code: string;
  displayName: string;
  accountType: 'personal_temporary' | 'business' | 'marketplace';
  environment: PaymentEnvironment;
  livePaymentsEnabled: boolean;
  liveEligibilityVerified: boolean;
  supportsSplitPayments: boolean;
  supportsAutomatedPayouts: boolean;
  enabled: boolean;
  apiConfigured: boolean;
  publicKeyConfigured: boolean;
  webhookSignatureReady: boolean;
  liveEnvGateEnabled: boolean;
}

export interface CommissionSettingItem {
  id: string;
  name: string;
  platformCommissionBps: number;
  writerRevenueShareBps: number;
  processingFeeAllocation: 'platform' | 'writer' | 'shared';
  promoTokenEarningsPolicy: 'no_cash_attribution' | 'subsidized_at_unit_rate';
  taxRateBps: number;
  settlementHoldDays: number;
  isActive: boolean;
  effectiveFrom: string;
  notes: string;
}

export interface ReaderPurchaseItem {
  id: string;
  transactionId: string;
  txRef: string;
  publicationId: string | null;
  publicationTitle: string;
  publicationSlug: string;
  publicationFormat: string;
  writerName: string;
  writerHandle: string;
  currency: string;
  minorUnits: number;
  amountPaidMinor: number;
  paymentStatus: PaymentTransactionStatus;
  purchaseStatus: PurchaseStatus;
  accessStatus: EntitlementStatus | 'none';
  environment: PaymentEnvironment;
  isTest: boolean;
  purchasedAt: string;
  refundStatus?: RefundStatus | null;
}

export interface WriterCurrencySummary {
  currency: string;
  minorUnits: number;
  salesCount: number;
  grossRevenueMinor: number;
  platformCommissionMinor: number;
  processingFeesMinor: number;
  taxDeductedMinor: number;
  netEarningsMinor: number;
  pendingEarningsMinor: number;
  availableEarningsMinor: number;
  completedPayoutsMinor: number;
  refundedMinor: number;
}

export interface WriterPublicationEarningRow {
  publicationId: string | null;
  title: string;
  format: string;
  currency: string;
  minorUnits: number;
  salesCount: number;
  tokensSpent: number;
  grossRevenueMinor: number;
  platformCommissionMinor: number;
  processingFeesMinor: number;
  netEarningsMinor: number;
}

export interface WriterLedgerItem {
  id: string;
  entryType: string;
  sourceType?: string;
  txRef?: string | null;
  tokenUnlockId?: string | null;
  tokensSpent?: number;
  purchasedTokensSpent?: number;
  promoTokensSpent?: number;
  publicationId?: string | null;
  publicationTitle: string;
  currency: string;
  minorUnits: number;
  grossAmountMinor: number;
  processingFeeMinor: number;
  platformCommissionMinor: number;
  taxAmountMinor: number;
  netAmountMinor: number;
  availabilityStatus: string;
  availableAt?: string | null;
  environment: PaymentEnvironment;
  isTest: boolean;
  description: string;
  createdAt: string;
}

export interface WriterPayoutProfileView {
  id: string;
  countryCode: string;
  currency: string;
  payoutMethod: 'bank_transfer' | 'mobile_money';
  accountHolderName: string;
  bankOrProviderName: string;
  bankCode?: string | null;
  accountNumberLast4: string;
  mobileNetwork?: string | null;
  verificationStatus: string;
  updatedAt: string;
}

export interface PayoutRequestItem {
  id: string;
  writerUid: string | null;
  writerName?: string;
  writerHandle?: string;
  countryCode: string;
  currency: string;
  minorUnits: number;
  amountMinor: number;
  payoutMethod: string;
  destinationSummary: string;
  status: PayoutRequestStatus;
  writerNote?: string | null;
  adminNote?: string | null;
  failureReason?: string | null;
  createdAt: string;
  reviewedAt?: string | null;
  paidAt?: string | null;
}

export interface WriterEarningsDashboardData {
  activeCommission: CommissionSettingItem;
  markets: CountryPaymentConfigItem[];
  provider: PaymentProviderConfigItem;
  byCurrency: WriterCurrencySummary[];
  byPublication: WriterPublicationEarningRow[];
  ledger: WriterLedgerItem[];
  payoutProfile: WriterPayoutProfileView | null;
  payoutRequests: PayoutRequestItem[];
  publicationsCatalog: {
    id: string;
    title: string;
    format: string;
    accessTier: AccessTier;
    currency?: string | null;
    priceMinor?: number | null;
    tokenPrice?: number | null;
  }[];
}

export interface AdminTransactionItem {
  id: string;
  txRef: string;
  providerCode: string;
  providerTransactionId: string | null;
  environment: PaymentEnvironment;
  isTest: boolean;
  buyerEmail: string;
  buyerHandle?: string | null;
  writerName?: string | null;
  writerHandle?: string | null;
  publicationId: string | null;
  publicationTitle: string;
  publicationFormat: string;
  countryCode: string;
  currency: string;
  minorUnits: number;
  grossAmountMinor: number;
  processingFeeMinor: number;
  platformCommissionMinor: number;
  taxAmountMinor: number;
  writerNetMinor: number;
  commissionBpsApplied: number;
  status: PaymentTransactionStatus;
  verificationSource: string | null;
  failureReason: string | null;
  verifiedAt: string | null;
  createdAt: string;
}

export interface RefundReversalItem {
  id: string;
  transactionId: string;
  txRef?: string;
  purchaseId: string | null;
  buyerEmail?: string;
  publicationTitle?: string;
  kind: 'refund' | 'reversal' | 'dispute';
  reason: string;
  currency: string;
  minorUnits: number;
  amountMinor: number;
  status: RefundStatus;
  revokeAccess: boolean;
  adminNote: string | null;
  processedAt: string | null;
  createdAt: string;
}

export interface WebhookEventItem {
  id: string;
  providerCode: string;
  providerEventId: string;
  eventType: string;
  txRef: string | null;
  signatureValid: boolean;
  processed: boolean;
  processingResult: string | null;
  receivedAt: string;
  processedAt: string | null;
}

export interface FinancialAuditLogItem {
  id: string;
  actorUid: string | null;
  actorRole: string;
  action: string;
  entityType: string;
  entityId: string;
  environment: string;
  details: Record<string, unknown>;
  createdAt: string;
}

export function formatMoneyMinor(
  amountMinor: number | null | undefined,
  currency: string | null | undefined,
  minorUnitsOverride?: number,
): string {
  const curr = (currency || 'NGN').toUpperCase();
  const minorUnits =
    typeof minorUnitsOverride === 'number'
      ? minorUnitsOverride
      : curr === 'RWF'
        ? 0
        : 2;
  const raw = typeof amountMinor === 'number' && Number.isFinite(amountMinor) ? amountMinor : 0;
  const divisor = Math.pow(10, minorUnits);
  const major = raw / divisor;
  const symbolMap: Record<string, string> = {
    NGN: '₦',
    GHS: 'GH₵',
    KES: 'KES ',
    RWF: 'RWF ',
  };
  const prefix = symbolMap[curr] ?? `${curr} `;
  const formatted = major.toLocaleString('en-US', {
    minimumFractionDigits: minorUnits === 0 ? 0 : major % 1 === 0 ? 0 : minorUnits,
    maximumFractionDigits: minorUnits,
  });
  return `${prefix}${formatted}`;
}

export interface WriterOverviewInteraction {
  id: string;
  kind: 'comment' | 'like' | 'follow' | 'purchase';
  actor?: UserProfile;
  publicationId?: string | null;
  publicationTitle?: string | null;
  publicationSlug?: string | null;
  body: string;
  createdAt: string;
}

export interface WriterOverviewData {
  summary: {
    totalPublications: number;
    publishedCount: number;
    paidCount: number;
    draftCount: number;
    archivedCount: number;
    unlistedCount: number;
    booksCount: number;
    followersCount: number;
    totalViews: number;
    totalLikes: number;
    totalComments: number;
    totalBookmarks: number;
    totalWords: number;
  };
  recentPublications: Publication[];
  topPublications: Publication[];
  recentInteractions: WriterOverviewInteraction[];
}

export interface WriterBookWithChapters {
  book: Publication;
  chapters: Publication[];
}

export interface WriterAnalyticsData {
  summary: {
    totalViews: number;
    totalLikes: number;
    totalComments: number;
    totalBookmarks: number;
    followersCount: number;
    publishedCount: number;
    engagementRate: number;
  };
  byFormat: {
    format: PublicationFormat;
    count: number;
    views: number;
    likes: number;
  }[];
  publications: Publication[];
  focusedPublication?: Publication | null;
}

// ============================================================================
// PHASE 6: BOOK VAULT DOMAIN TYPES
// ============================================================================

export type VaultCampaignStatus =
  | 'draft'
  | 'submitted'
  | 'under_review'
  | 'approved'
  | 'published'
  | 'revision_requested'
  | 'paused'
  | 'completed'
  | 'cancelled'
  | 'rejected';

export type VaultFundingModel = 'flexible_review' | 'all_or_nothing' | 'milestone_review';

export type VaultRewardType =
  | 'public_acknowledgement'
  | 'thank_you_message'
  | 'book_acknowledgement'
  | 'early_access'
  | 'other_non_financial';

export type VaultUpdateType =
  | 'progress'
  | 'milestone'
  | 'timeline_change'
  | 'delay'
  | 'completed_stage'
  | 'publishing_announcement';

export type VaultDisbursementStatus =
  | 'requested'
  | 'under_review'
  | 'approved'
  | 'disbursed'
  | 'rejected'
  | 'failed';

export type VaultReportStatus = 'open' | 'reviewing' | 'resolved' | 'dismissed';

export interface VaultCategoryItem {
  id: string;
  slug: string;
  name: string;
  description: string;
  sortOrder: number;
  isActive: boolean;
}

export interface VaultFundingConfigItem {
  id: string;
  name: string;
  fundingModel: VaultFundingModel;
  minFundingPercent: number;
  platformCommissionBps: number;
  minCampaignDays: number;
  maxCampaignDays: number;
  refundPolicySummary: string;
  disbursementPolicySummary: string;
  automatedDisbursementsEnabled: boolean;
  requireAdminApproval: boolean;
  isActive: boolean;
  updatedAt: string;
}

export interface VaultBudgetItem {
  id: string;
  label: string;
  description: string;
  amountMinor: number;
  sortOrder: number;
}

export interface VaultTimelineItem {
  id: string;
  stageTitle: string;
  description: string;
  targetDateLabel: string;
  status: 'planned' | 'in_progress' | 'completed';
  sortOrder: number;
}

export interface VaultRewardOption {
  id: string;
  title: string;
  description: string;
  rewardType: VaultRewardType;
  minContributionMinor: number;
  deliveryConditions: string;
  sortOrder: number;
}

export interface VaultCampaignUpdateItem {
  id: string;
  campaignId: string;
  writerUid: string;
  writerName?: string;
  title: string;
  body: string;
  updateType: VaultUpdateType;
  createdAt: string;
  createdAtIso: string;
}

export interface VaultCampaignFinancials {
  contributionsCount: number;
  supportersCount: number;
  grossRaisedMinor: number;
  processingFeesMinor: number;
  platformCommissionMinor: number;
  refundedMinor: number;
  netCampaignFundsMinor: number;
  pendingFundsMinor: number;
  disbursedMinor: number;
  remainingDisbursableMinor: number;
  percentFunded: number;
}

export interface VaultPublicSupporterItem {
  id: string;
  displayName: string;
  isAnonymous: boolean;
  amountMinor: number;
  currency: string;
  minorUnits: number;
  supporterMessage: string | null;
  rewardTitle?: string | null;
  contributedAt: string;
  contributorEmail?: string | null;
  status?: string;
  txRef?: string;
}

export interface VaultCampaignSummary {
  id: string;
  slug: string;
  writerUid: string;
  writer?: UserProfile;
  title: string;
  coverImage: string | null;
  coverTheme: CoverTheme;
  shortSummary: string;
  categoryId: string | null;
  categoryName: string;
  genre: string;
  countryCode: string;
  currency: string;
  minorUnits: number;
  fundingTargetMinor: number;
  budgetTotalMinor: number;
  deadlineAt: string;
  deadlineLabel: string;
  daysRemaining: number | null;
  isAcceptingContributions: boolean;
  status: VaultCampaignStatus;
  reviewFeedback: string | null;
  fundingModel: VaultFundingModel;
  supporterAckMode: 'public_allowed' | 'anonymous_only';
  suggestedAmountsMinor: number[];
  isFeatured: boolean;
  isFlaggedSuspicious: boolean;
  suspiciousReason: string | null;
  viewsCount: number;
  updatesCount: number;
  latestUpdateAt: string | null;
  isSaved?: boolean;
  financials: VaultCampaignFinancials;
  publishedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface VaultCampaignDetail extends VaultCampaignSummary {
  description: string;
  whyNeeded: string;
  expectedOutcome: string;
  sampleExcerpt: string | null;
  supportingLinks: ExternalLink[];
  budgetItems: VaultBudgetItem[];
  timelines: VaultTimelineItem[];
  rewards: VaultRewardOption[];
  updates: VaultCampaignUpdateItem[];
  recentSupporters: VaultPublicSupporterItem[];
  writerEmail?: string | null;
  statusHistory?: {
    id: string;
    fromStatus: string;
    toStatus: string;
    actorUid: string | null;
    actorName: string | null;
    actorHandle: string | null;
    actorEmail: string | null;
    actorRole: string;
    note: string | null;
    createdAt: string;
    createdAtIso: string;
  }[];
  viewerCanEdit: boolean;
  viewerHasContributed: boolean;
}

export interface AdminUserDirectoryItem {
  uid: string;
  email: string;
  emailVerified: boolean;
  displayName: string;
  handle: string;
  role: UserRole;
  onboardingCompleted: boolean;
  onboardingIntent: OnboardingIntent | null;
  publicationsCount: number;
  campaignsCount: number;
  createdAt: string;
}

export interface RoleAuditLogItem {
  id: string;
  targetUid: string;
  targetName: string;
  targetHandle: string;
  targetEmail: string;
  previousRole: string;
  newRole: string;
  actorUid: string | null;
  actorName: string;
  actorEmail: string;
  actorRole: string;
  reason: string;
  createdAt: string;
}

export interface AdminOverviewData {
  viewerRole: UserRole;
  usersByRole: {
    reader: number;
    writer: number;
    admin: number;
    super_admin: number;
    total: number;
  };
  bookVault: {
    totalCampaigns: number;
    pendingReview: number;
    revisionRequested: number;
    published: number;
    rejected: number;
    openReports: number;
    pendingDisbursements: number;
  };
  finance: {
    walletsCount: number;
    totalTokensOutstanding: number;
    pendingPayouts: number;
    pendingWalletRefunds: number;
  };
  recentRoleChanges: RoleAuditLogItem[];
}

export interface VaultWriterCampaignAnalytics {
  campaignId: string;
  viewsCount: number;
  contributionsCount: number;
  supportersCount: number;
  conversionRatePercent: number;
  financials: VaultCampaignFinancials;
  trafficSources: { source: string; count: number }[];
  contributions: VaultPublicSupporterItem[];
  disbursements: VaultDisbursementItem[];
  refunds: VaultRefundItem[];
}

export interface VaultReaderContributionItem {
  id: string;
  transactionId: string;
  txRef: string;
  campaignId: string;
  campaignSlug: string;
  campaignTitle: string;
  campaignStatus: VaultCampaignStatus;
  writerName: string;
  writerHandle: string;
  currency: string;
  minorUnits: number;
  amountMinor: number;
  isAnonymous: boolean;
  supporterMessage: string | null;
  rewardTitle: string | null;
  paymentStatus: PaymentTransactionStatus;
  contributionStatus: 'completed' | 'refunded' | 'disputed' | 'none';
  refundStatus: RefundStatus | null;
  environment: PaymentEnvironment;
  isTest: boolean;
  contributedAt: string;
}

export interface VaultDisbursementItem {
  id: string;
  campaignId: string;
  campaignTitle?: string;
  campaignSlug?: string;
  writerUid: string | null;
  writerName?: string;
  writerHandle?: string;
  countryCode: string;
  currency: string;
  minorUnits: number;
  amountMinor: number;
  destinationSummary: string;
  status: VaultDisbursementStatus;
  executionMode: string;
  providerReference: string | null;
  writerNote: string | null;
  adminNote: string | null;
  failureReason: string | null;
  createdAt: string;
  reviewedAt: string | null;
  disbursedAt: string | null;
}

export interface VaultRefundItem {
  id: string;
  transactionId: string;
  txRef?: string;
  contributionId: string | null;
  campaignId: string;
  campaignTitle?: string;
  contributorEmail?: string;
  kind: 'refund' | 'reversal' | 'dispute';
  reason: string;
  currency: string;
  minorUnits: number;
  amountMinor: number;
  status: RefundStatus;
  providerRefundRef: string | null;
  adminNote: string | null;
  processedAt: string | null;
  createdAt: string;
}

export interface VaultReportItem {
  id: string;
  campaignId: string;
  campaignTitle: string;
  campaignSlug: string;
  campaignStatus: VaultCampaignStatus;
  reporterHandle: string | null;
  reason: string;
  details: string;
  status: VaultReportStatus;
  adminNote: string | null;
  createdAt: string;
}

export interface VaultAdminCurrencyReport {
  currency: string;
  minorUnits: number;
  campaignsCount: number;
  contributionsCount: number;
  grossRaisedMinor: number;
  processingFeesMinor: number;
  platformCommissionMinor: number;
  refundedMinor: number;
  netCampaignFundsMinor: number;
  pendingFundsMinor: number;
  disbursedMinor: number;
}

// ============================================================================
// PHASE 7: ADVANCED DISCOVERY, RECOMMENDATIONS, REVIEWS & CURATED COLLECTIONS
// ============================================================================

export type TrendingWindow = 'daily' | 'weekly' | 'monthly' | 'all_time';

export type DiscoverySectionId =
  | 'for-you'
  | 'following'
  | 'trending'
  | 'new-releases'
  | 'new-voices'
  | 'popular-week'
  | 'most-discussed'
  | 'editors-picks'
  | 'recommended'
  | 'by-genre'
  | 'by-topic'
  | 'collections';

export interface PublicationReviewItem {
  id: string;
  publicationId: string;
  publicationTitle?: string;
  publicationSlug?: string;
  reviewerId: string;
  reviewer?: UserProfile;
  rating: number;
  title: string;
  body: string;
  isVerifiedReader: boolean;
  verifiedVia: 'purchase' | 'completion' | null;
  status: 'published' | 'hidden' | 'removed';
  moderationNote?: string | null;
  helpfulCount: number;
  isHelpfulByViewer: boolean;
  canEdit: boolean;
  canDelete: boolean;
  createdAt: string;
  updatedAt: string;
  isEdited: boolean;
}

export interface PublicationReviewsSummary {
  averageRating: number | null;
  reviewsCount: number;
  verifiedReviewsCount: number;
  distribution: Record<1 | 2 | 3 | 4 | 5, number>;
  reviews: PublicationReviewItem[];
  viewerReview: PublicationReviewItem | null;
  viewerCanReview: boolean;
  viewerVerifiedVia: 'purchase' | 'completion' | null;
}

export interface CuratedCollectionItem {
  id: string;
  slug: string;
  title: string;
  description: string;
  coverImage: string | null;
  coverTheme: CoverTheme;
  themeTag: string;
  genres: string[];
  status: 'draft' | 'scheduled' | 'published' | 'archived';
  isFeatured: boolean;
  publishAt: string | null;
  sortOrder: number;
  publicationsCount: number;
  followersCount: number;
  isFollowing?: boolean;
  previewPublications?: Publication[];
  updatedAt: string;
}

export interface CuratedCollectionDetail extends CuratedCollectionItem {
  items: {
    position: number;
    curatorNote: string;
    publication: Publication;
  }[];
}

export interface TrendingWriterItem {
  writer: UserProfile;
  score: number;
  recentPublicationsCount: number;
  recentFollowersGained: number;
  recentEngagement: number;
  standoutPublication: Publication | null;
  badgeLabel: string;
}

export interface NewVoiceItem {
  writer: UserProfile;
  score: number;
  recentPublicationsCount: number;
  engagementPerFollower: number;
  averageRating: number | null;
  standoutPublication: Publication | null;
  isEditorFeatured: boolean;
  reason: string;
}

export interface DiscoveryTopicSummary {
  topic: string;
  count: number;
}

export interface DiscoveryGenreSummary {
  genre: string;
  count: number;
}

export interface AdvancedSearchResponse {
  query: string;
  publications: Publication[];
  writers: UserProfile[];
  collections: CuratedCollectionItem[];
  readingLists: ReadingList[];
  suggestions: {
    genres: string[];
    topics: string[];
    languages: { code: string; label: string }[];
  };
}

export interface ReadingRecommendationsBundle {
  recommendedNext: Publication[];
  moreFromGenre: Publication[];
  similarPublications: Publication[];
  moreFromWriter: Publication[];
}

export interface SimilarReaderItem {
  reader: UserProfile;
  sharedInterests: string[];
  publicListsCount: number;
  reviewsCount: number;
}

export interface ReaderPublicExtras {
  publicReviews: PublicationReviewItem[];
  reviewsHiddenByPrivacy: boolean;
  publicReadingActivity: {
    publication: Publication;
    percent: number;
    lastReadAt: string;
  }[];
  readingActivityHiddenByPrivacy: boolean;
  similarReaders: SimilarReaderItem[];
}

export interface DiscoveryRankingConfigItem {
  id: string;
  name: string;
  recInterestWeight: number;
  recFollowWeight: number;
  recCoEngagementWeight: number;
  recTrendingWeight: number;
  recFreshnessWeight: number;
  explorationRatioPct: number;
  trendCompletionWeight: number;
  trendEngagementWeight: number;
  trendBookmarkWeight: number;
  trendReviewWeight: number;
  newVoiceMaxFollowers: number;
  newVoiceWindowDays: number;
  isActive: boolean;
  updatedAt: string;
}

export interface ReviewReportItem {
  id: string;
  reviewId: string;
  publicationId: string;
  publicationTitle: string;
  publicationSlug: string;
  reviewRating: number;
  reviewBody: string;
  reviewStatus: string;
  reviewerHandle: string | null;
  reporterHandle: string | null;
  reason: string;
  details: string;
  status: 'open' | 'reviewing' | 'resolved' | 'dismissed';
  adminNote: string | null;
  createdAt: string;
}

export interface AdminDiscoveryAnalyticsData {
  kpis: {
    impressions7d: number;
    opens7d: number;
    readStarts7d: number;
    readCompletions7d: number;
    saves7d: number;
    follows7d: number;
    searches7d: number;
    searchClicks7d: number;
    recommendationClicks7d: number;
    reviewsTotal: number;
    reviews7d: number;
    averagePlatformRating: number | null;
    publicReadingListsTotal: number;
    readingLists7d: number;
    collectionViews7d: number;
    collectionFollowsTotal: number;
  };
  topSearchQueries: { query: string; count: number; clicks: number }[];
  collectionPerformance: {
    id: string;
    slug: string;
    title: string;
    status: string;
    publicationsCount: number;
    views7d: number;
    followersCount: number;
  }[];
  trendingSnapshot: Publication[];
  rankingConfig: DiscoveryRankingConfigItem;
  collections: CuratedCollectionItem[];
  managedPublications: Publication[];
  managedWriters: UserProfile[];
  reviewReports: ReviewReportItem[];
  recentReviews: PublicationReviewItem[];
  publicReadingLists: ReadingList[];
}

// ============================================================================
// PHASE 5B: READER WALLET & BOOK TOKEN DOMAIN TYPES
// ============================================================================

export type WalletStatus = 'active' | 'restricted' | 'frozen';

export interface ReaderWalletSummary {
  id: string;
  userUid: string;
  countryCode: string;
  currency: string;
  minorUnits: number;
  walletBalanceMinor: number;
  purchasedTokensBalance: number;
  promoTokensBalance: number;
  totalTokensBalance: number;
  purchasedTokenCostAvgMinor: number;
  pendingTopupsMinor: number;
  pendingTopupsCount: number;
  completedTopupsMinor: number;
  totalTokensPurchased: number;
  totalPromoTokensReceived: number;
  totalTokensSpent: number;
  status: WalletStatus;
  createdAt: string;
  updatedAt: string;
}

export interface TokenPackageItem {
  id: string;
  countryCode: string;
  currency: string;
  minorUnits: number;
  name: string;
  description: string;
  tokenQuantity: number;
  bonusTokens: number;
  totalTokens: number;
  priceMinor: number;
  isPromotional: boolean;
  promoCampaignId: string | null;
  enabled: boolean;
  sortOrder: number;
}

export interface PromoTokenCampaignItem {
  id: string;
  code: string;
  name: string;
  description: string;
  countryCode: string | null;
  bonusTokens: number;
  maxRedemptions: number | null;
  redemptionsCount: number;
  earnsWriterCash: boolean;
  enabled: boolean;
  startsAt: string | null;
  endsAt: string | null;
  createdAt: string;
}

export interface WalletTopupTransactionItem {
  id: string;
  txRef: string;
  walletId: string;
  userUid: string;
  userEmail?: string;
  userHandle?: string | null;
  providerCode: string;
  providerDisplayName?: string;
  providerTransactionId: string | null;
  environment: PaymentEnvironment;
  isTest: boolean;
  countryCode: string;
  countryName?: string;
  currency: string;
  minorUnits: number;
  amountMinor: number;
  processingFeeMinor: number;
  paymentMethod: string;
  paymentMethods?: string[];
  status: PaymentTransactionStatus;
  checkoutUrl: string | null;
  verificationSource: string | null;
  failureReason: string | null;
  apiConfigured?: boolean;
  verifiedAt: string | null;
  createdAt: string;
}

export interface WalletLedgerEntryItem {
  id: string;
  reference: string;
  entryType: string;
  direction: 'credit' | 'debit' | 'none';
  amountMinor: number;
  balanceAfterMinor: number;
  currency: string;
  minorUnits: number;
  status: string;
  topupTransactionId: string | null;
  tokenPackageId: string | null;
  refundId: string | null;
  environment: PaymentEnvironment;
  isTest: boolean;
  description: string;
  createdAt: string;
  completedAt: string | null;
}

export interface TokenLedgerEntryItem {
  id: string;
  reference: string;
  entryType: string;
  tokenPool: 'purchased' | 'promotional' | 'mixed';
  purchasedTokensDelta: number;
  promoTokensDelta: number;
  totalTokensDelta: number;
  purchasedBalanceAfter: number;
  promoBalanceAfter: number;
  monetaryValueMinor: number;
  currency: string;
  minorUnits: number;
  status: string;
  publicationId: string | null;
  publicationTitle?: string | null;
  publicationSlug?: string | null;
  tokenPackageId: string | null;
  tokenUnlockId: string | null;
  promoCampaignId: string | null;
  environment: PaymentEnvironment;
  isTest: boolean;
  description: string;
  createdAt: string;
}

export interface TokenUnlockItem {
  id: string;
  reference: string;
  buyerUid: string;
  buyerHandle?: string | null;
  buyerEmail?: string | null;
  writerUid: string;
  writerName?: string | null;
  writerHandle?: string | null;
  publicationId: string;
  publicationTitle: string;
  publicationSlug: string;
  publicationFormat: string;
  tokensCharged: number;
  purchasedTokensUsed: number;
  promoTokensUsed: number;
  countryCode: string;
  currency: string;
  minorUnits: number;
  tokenUnitValueMinor: number;
  attributedGrossMinor: number;
  platformCommissionBps: number;
  writerRevenueShareBps: number;
  platformCommissionMinor: number;
  processingFeeMinor: number;
  taxAmountMinor: number;
  writerNetMinor: number;
  promoPolicyApplied: string;
  status: 'completed' | 'refunded' | 'reversed';
  environment: PaymentEnvironment;
  isTest: boolean;
  createdAt: string;
}

export interface WalletRefundRequestItem {
  id: string;
  reference: string;
  refundScope: 'wallet_topup' | 'token_purchase' | 'token_unlock';
  userUid: string;
  userHandle?: string | null;
  userEmail?: string | null;
  currency: string;
  minorUnits: number;
  amountMinor: number;
  purchasedTokensDelta: number;
  promoTokensDelta: number;
  tokensAlreadySpent: number;
  policyApplied: string;
  reason: string;
  status: RefundStatus;
  revokeAccess: boolean;
  adminNote: string | null;
  processedAt: string | null;
  createdAt: string;
}

export interface ReaderWalletDashboardData {
  wallet: ReaderWalletSummary;
  market: CountryPaymentConfigItem;
  markets: CountryPaymentConfigItem[];
  provider: PaymentProviderConfigItem;
  packages: TokenPackageItem[];
  topups: WalletTopupTransactionItem[];
  walletLedger: WalletLedgerEntryItem[];
  tokenLedger: TokenLedgerEntryItem[];
  unlocks: TokenUnlockItem[];
  refunds: WalletRefundRequestItem[];
}

export interface AdminWalletFinanceData {
  summaryByCurrency: {
    currency: string;
    minorUnits: number;
    walletsCount: number;
    totalWalletBalanceMinor: number;
    totalTopupsMinor: number;
    successfulTopupsCount: number;
    failedTopupsCount: number;
    unlocksCount: number;
    attributedGrossMinor: number;
    platformCommissionMinor: number;
    writerNetMinor: number;
    refundedMinor: number;
  }[];
  tokenTotals: {
    totalTokensIssued: number;
    purchasedTokensIssued: number;
    promoTokensIssued: number;
    tokensSpent: number;
    purchasedTokensOutstanding: number;
    promoTokensOutstanding: number;
    unlocksCount: number;
  };
  revenueByCountry: {
    countryCode: string;
    countryName: string;
    currency: string;
    minorUnits: number;
    topupsMinor: number;
    unlocksCount: number;
    attributedGrossMinor: number;
    platformCommissionMinor: number;
    writerNetMinor: number;
  }[];
  revenueByPublication: {
    publicationId: string;
    title: string;
    format: string;
    writerName: string;
    currency: string;
    minorUnits: number;
    unlocksCount: number;
    tokensSpent: number;
    attributedGrossMinor: number;
    platformCommissionMinor: number;
    writerNetMinor: number;
  }[];
  packages: TokenPackageItem[];
  promoCampaigns: PromoTokenCampaignItem[];
  topups: WalletTopupTransactionItem[];
  unlocks: TokenUnlockItem[];
  walletRefunds: WalletRefundRequestItem[];
  wallets: {
    id: string;
    userUid: string;
    userHandle: string;
    userEmail: string;
    countryCode: string;
    currency: string;
    minorUnits: number;
    walletBalanceMinor: number;
    purchasedTokensBalance: number;
    promoTokensBalance: number;
    status: WalletStatus;
  }[];
}

export const PUBLICATION_LANGUAGES: { code: string; label: string }[] = [
  { code: 'en', label: 'English' },
  { code: 'fr', label: 'French' },
  { code: 'sw', label: 'Swahili' },
  { code: 'yo', label: 'Yoruba' },
  { code: 'ha', label: 'Hausa' },
  { code: 'ig', label: 'Igbo' },
  { code: 'rw', label: 'Kinyarwanda' },
  { code: 'tw', label: 'Twi / Akan' },
  { code: 'pcm', label: 'Pidgin' },
  { code: 'other', label: 'Other' },
];

export const COMMUNITY_POST_CATEGORIES: {
  id: CommunityPostCategory;
  label: string;
  prompt: string;
}[] = [
  { id: 'reading_update', label: 'Reading update', prompt: 'What are you reading right now?' },
  { id: 'question', label: 'Question & discussion', prompt: 'Ask the community a question...' },
  { id: 'recommendation', label: 'Recommendation', prompt: 'Share a story, essay, or book worth reading...' },
  { id: 'writing_update', label: 'Writing update', prompt: 'Share a note from your desk or current draft...' },
  { id: 'book_thought', label: 'Book & story thought', prompt: 'Share a passage or reflection that stayed with you...' },
  { id: 'publication_announcement', label: 'Publication announcement', prompt: 'Announce a newly published piece or chapter...' },
  { id: 'announcement', label: 'Announcement', prompt: 'Share news or an open call with readers...' },
];

export const GENRE_LIST = [
  'Fiction',
  'Romance',
  'Fantasy',
  'Literary Fiction',
  'Mystery & Thriller',
  'Science Fiction',
  'Poetry',
  'Nonfiction',
  'Personal Essays',
  'History',
  'Business & Entrepreneurship',
  'Psychology',
  'Self-Development',
  'Culture & Society',
  'Technology',
  'Education',
  'Architecture & Cities',
  'Essays & Culture',
  'Transit & Place',
  'Speculative Fiction',
  'Independent Publishing',
  'History & Memory',
] as const;

export const ONBOARDING_INTEREST_OPTIONS: {
  id: string;
  label: string;
  group: 'Fiction & Poetry' | 'Essays & Ideas' | 'Society & Practice';
}[] = [
  { id: 'Fiction', label: 'Fiction', group: 'Fiction & Poetry' },
  { id: 'Romance', label: 'Romance', group: 'Fiction & Poetry' },
  { id: 'Fantasy', label: 'Fantasy', group: 'Fiction & Poetry' },
  { id: 'Literary Fiction', label: 'Literary fiction', group: 'Fiction & Poetry' },
  { id: 'Mystery & Thriller', label: 'Mystery and thriller', group: 'Fiction & Poetry' },
  { id: 'Science Fiction', label: 'Science fiction', group: 'Fiction & Poetry' },
  { id: 'Poetry', label: 'Poetry', group: 'Fiction & Poetry' },
  { id: 'Nonfiction', label: 'Nonfiction', group: 'Essays & Ideas' },
  { id: 'Personal Essays', label: 'Personal essays', group: 'Essays & Ideas' },
  { id: 'History', label: 'History', group: 'Essays & Ideas' },
  { id: 'Psychology', label: 'Psychology', group: 'Essays & Ideas' },
  { id: 'Culture & Society', label: 'Culture and society', group: 'Essays & Ideas' },
  { id: 'Architecture & Cities', label: 'Architecture & cities', group: 'Essays & Ideas' },
  { id: 'Business & Entrepreneurship', label: 'Business and entrepreneurship', group: 'Society & Practice' },
  { id: 'Self-Development', label: 'Self-development', group: 'Society & Practice' },
  { id: 'Technology', label: 'Technology', group: 'Society & Practice' },
  { id: 'Education', label: 'Education', group: 'Society & Practice' },
];

export const CURATED_COVERS = {
  leadLagosArchitecture: '/src/assets/images/lead_lagos_architecture_1795881454973.jpg',
  coverSaltMeridian: '/src/assets/images/cover_salt_meridian_1795881456222.jpg',
  coverElectricRain: '/src/assets/images/cover_electric_rain_1795881456770.jpg',
  coverTransitEssay: '/src/assets/images/cover_transit_essay_1795881457840.jpg',
  avatarAdaeze: '/src/assets/images/avatar_adaeze_1795881459812.jpg',
  avatarKofi: '/src/assets/images/avatar_kofi_1795881458791.jpg',
} as const;
