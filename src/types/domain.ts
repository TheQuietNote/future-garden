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

export type UserRole = 'user' | 'admin';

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
  | 'book_vault';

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
  allowComments?: boolean;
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
  chapterNumber?: number | null;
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
  isLeadFeature?: boolean;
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
  ownerId: string;
  owner?: UserProfile;
  isPublic: boolean;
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
  | 'checkout'
  | 'admin-monetization';

export interface RouteState {
  section: AppSection;
  param?: string;
}

export interface CountryPaymentConfigItem {
  countryCode: string;
  countryName: string;
  currency: string;
  currencySymbol: string;
  minorUnits: number;
  providerCode: string;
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
  notes: string;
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
  flutterwaveApiConfigured: boolean;
  webhookSecretConfigured: boolean;
  liveEnvGateEnabled: boolean;
}

export interface CommissionSettingItem {
  id: string;
  name: string;
  platformCommissionBps: number;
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
  grossRevenueMinor: number;
  platformCommissionMinor: number;
  processingFeesMinor: number;
  netEarningsMinor: number;
}

export interface WriterLedgerItem {
  id: string;
  entryType: string;
  txRef?: string | null;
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
  publicationsCatalog: { id: string; title: string; format: string; accessTier: AccessTier; currency?: string | null; priceMinor?: number | null }[];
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
  kind: 'comment' | 'like' | 'follow';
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
