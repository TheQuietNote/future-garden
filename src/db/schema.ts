import { relations } from 'drizzle-orm';
import {
  boolean,
  index,
  integer,
  jsonb,
  pgTable,
  primaryKey,
  text,
  timestamp,
  uniqueIndex,
} from 'drizzle-orm/pg-core';

export const users = pgTable(
  'users',
  {
    uid: text('uid').primaryKey(),
    email: text('email').notNull(),
    emailVerified: boolean('email_verified').notNull().default(false),
    handle: text('handle').notNull().unique(),
    displayName: text('display_name').notNull(),
    location: text('location').notNull().default(''),
    bio: text('bio').notNull().default(''),
    avatarUrl: text('avatar_url'),
    coverImageUrl: text('cover_image_url'),
    avatarTone: text('avatar_tone').notNull().default('teal'),
    bannerTone: text('banner_tone').notNull().default('mint'),
    genres: jsonb('genres').$type<string[]>().notNull().default([]),
    credits: jsonb('credits').$type<string[]>().notNull().default([]),
    externalLinks: jsonb('external_links')
      .$type<{ label: string; url: string }[]>()
      .notNull()
      .default([]),
    featuredPublicationIds: jsonb('featured_publication_ids')
      .$type<string[]>()
      .notNull()
      .default([]),
    readingInterests: jsonb('reading_interests').$type<string[]>().notNull().default([]),
    profileVisibility: text('profile_visibility').notNull().default('public'),
    showReadingActivity: boolean('show_reading_activity').notNull().default(true),
    showCommunityActivity: boolean('show_community_activity').notNull().default(true),
    showFollowersList: boolean('show_followers_list').notNull().default(true),
    showPublicReviews: boolean('show_public_reviews').notNull().default(true),
    allowComments: boolean('allow_comments').notNull().default(true),
    isEmergingVoice: boolean('is_emerging_voice').notNull().default(false),
    isFeaturedWriter: boolean('is_featured_writer').notNull().default(false),
    followedTopics: jsonb('followed_topics').$type<string[]>().notNull().default([]),
    role: text('role').notNull().default('reader'), // 'reader' | 'writer' | 'admin' | 'super_admin'
    onboardingCompleted: boolean('onboarding_completed').notNull().default(false),
    onboardingStep: integer('onboarding_step').notNull().default(1),
    onboardingIntent: text('onboarding_intent'),
    countryCode: text('country_code'), // 'NG' | 'GH' | 'KE' | 'RW' | null
    preferredCurrency: text('preferred_currency'), // 'NGN' | 'GHS' | 'KES' | 'RWF' | null
    preferredWorkspace: text('preferred_workspace').notNull().default('reader'),
    lastWorkspace: text('last_workspace').notNull().default('reader'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [index('users_handle_idx').on(table.handle)],
);

export const publications = pgTable(
  'publications',
  {
    id: text('id').primaryKey(),
    slug: text('slug').notNull().unique(),
    authorUid: text('author_uid')
      .notNull()
      .references(() => users.uid, { onDelete: 'cascade' }),
    format: text('format').notNull().default('essay'),
    status: text('status').notNull().default('draft'),
    bookState: text('book_state'),
    accessTier: text('access_tier').notNull().default('free'),
    priceLabel: text('price_label'),
    priceMinor: integer('price_minor'),
    currency: text('currency'),
    tokenPrice: integer('token_price'),
    freePreviewPercent: integer('free_preview_percent').notNull().default(25),
    freePreviewText: text('free_preview_text'),
    title: text('title').notNull(),
    subtitle: text('subtitle'),
    excerpt: text('excerpt').notNull().default(''),
    content: text('content').notNull().default(''),
    coverImage: text('cover_image'),
    coverTheme: text('cover_theme').notNull().default('teal'),
    parentBookId: text('parent_book_id'),
    chapterNumber: integer('chapter_number'),
    genres: jsonb('genres').$type<string[]>().notNull().default([]),
    tags: jsonb('tags').$type<string[]>().notNull().default([]),
    readTimeMinutes: integer('read_time_minutes').notNull().default(1),
    wordCount: integer('word_count').notNull().default(0),
    viewsCount: integer('views_count').notNull().default(0),
    language: text('language').notNull().default('en'),
    isLeadFeature: boolean('is_lead_feature').notNull().default(false),
    isEditorPick: boolean('is_editor_pick').notNull().default(false),
    discoveryHidden: boolean('discovery_hidden').notNull().default(false),
    publishedAt: timestamp('published_at'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [
    index('publications_author_status_idx').on(table.authorUid, table.status),
    index('publications_status_published_idx').on(table.status, table.publishedAt),
    index('publications_parent_book_idx').on(table.parentBookId, table.chapterNumber),
    index('publications_format_idx').on(table.format),
    index('publications_language_idx').on(table.language),
  ],
);

export const bookCompilations = pgTable(
  'book_compilations',
  {
    bookId: text('book_id')
      .notNull()
      .references(() => publications.id, { onDelete: 'cascade' }),
    essayId: text('essay_id')
      .notNull()
      .references(() => publications.id, { onDelete: 'cascade' }),
    position: integer('position').notNull().default(0),
  },
  (table) => [primaryKey({ columns: [table.bookId, table.essayId] })],
);

export const follows = pgTable(
  'follows',
  {
    followerUid: text('follower_uid')
      .notNull()
      .references(() => users.uid, { onDelete: 'cascade' }),
    followingUid: text('following_uid')
      .notNull()
      .references(() => users.uid, { onDelete: 'cascade' }),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [
    primaryKey({ columns: [table.followerUid, table.followingUid] }),
    index('follows_following_idx').on(table.followingUid),
  ],
);

export const publicationLikes = pgTable(
  'publication_likes',
  {
    userUid: text('user_uid')
      .notNull()
      .references(() => users.uid, { onDelete: 'cascade' }),
    publicationId: text('publication_id')
      .notNull()
      .references(() => publications.id, { onDelete: 'cascade' }),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [
    primaryKey({ columns: [table.userUid, table.publicationId] }),
    index('publication_likes_pub_idx').on(table.publicationId),
  ],
);

export const bookmarks = pgTable(
  'bookmarks',
  {
    userUid: text('user_uid')
      .notNull()
      .references(() => users.uid, { onDelete: 'cascade' }),
    publicationId: text('publication_id')
      .notNull()
      .references(() => publications.id, { onDelete: 'cascade' }),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [
    primaryKey({ columns: [table.userUid, table.publicationId] }),
    index('bookmarks_user_idx').on(table.userUid),
  ],
);

export const readingProgress = pgTable(
  'reading_progress',
  {
    userUid: text('user_uid')
      .notNull()
      .references(() => users.uid, { onDelete: 'cascade' }),
    publicationId: text('publication_id')
      .notNull()
      .references(() => publications.id, { onDelete: 'cascade' }),
    percent: integer('percent').notNull().default(0),
    lastReadAt: timestamp('last_read_at').defaultNow().notNull(),
  },
  (table) => [
    primaryKey({ columns: [table.userUid, table.publicationId] }),
    index('reading_progress_user_idx').on(table.userUid, table.lastReadAt),
  ],
);

export const readingLists = pgTable(
  'reading_lists',
  {
    id: text('id').primaryKey(),
    ownerUid: text('owner_uid')
      .notNull()
      .references(() => users.uid, { onDelete: 'cascade' }),
    title: text('title').notNull(),
    description: text('description').notNull().default(''),
    coverImage: text('cover_image'),
    isPublic: boolean('is_public').notNull().default(true),
    isHiddenByAdmin: boolean('is_hidden_by_admin').notNull().default(false),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [index('reading_lists_owner_idx').on(table.ownerUid)],
);

export const readingListItems = pgTable(
  'reading_list_items',
  {
    listId: text('list_id')
      .notNull()
      .references(() => readingLists.id, { onDelete: 'cascade' }),
    publicationId: text('publication_id')
      .notNull()
      .references(() => publications.id, { onDelete: 'cascade' }),
    position: integer('position').notNull().default(0),
    addedAt: timestamp('added_at').defaultNow().notNull(),
  },
  (table) => [primaryKey({ columns: [table.listId, table.publicationId] })],
);

export const comments = pgTable(
  'comments',
  {
    id: text('id').primaryKey(),
    publicationId: text('publication_id')
      .notNull()
      .references(() => publications.id, { onDelete: 'cascade' }),
    authorUid: text('author_uid')
      .notNull()
      .references(() => users.uid, { onDelete: 'cascade' }),
    parentCommentId: text('parent_comment_id'),
    body: text('body').notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at'),
  },
  (table) => [
    index('comments_pub_created_idx').on(table.publicationId, table.createdAt),
    index('comments_parent_idx').on(table.parentCommentId),
  ],
);

export const commentLikes = pgTable(
  'comment_likes',
  {
    userUid: text('user_uid')
      .notNull()
      .references(() => users.uid, { onDelete: 'cascade' }),
    commentId: text('comment_id')
      .notNull()
      .references(() => comments.id, { onDelete: 'cascade' }),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [
    primaryKey({ columns: [table.userUid, table.commentId] }),
    index('comment_likes_comment_idx').on(table.commentId),
  ],
);

export const communityPosts = pgTable(
  'community_posts',
  {
    id: text('id').primaryKey(),
    authorUid: text('author_uid')
      .notNull()
      .references(() => users.uid, { onDelete: 'cascade' }),
    category: text('category').notNull().default('reading_update'),
    body: text('body').notNull(),
    imageUrl: text('image_url'),
    linkedPublicationId: text('linked_publication_id').references(() => publications.id, {
      onDelete: 'set null',
    }),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [
    index('community_posts_created_idx').on(table.createdAt),
    index('community_posts_author_idx').on(table.authorUid, table.createdAt),
    index('community_posts_category_idx').on(table.category, table.createdAt),
  ],
);

export const communityPostReactions = pgTable(
  'community_post_reactions',
  {
    userUid: text('user_uid')
      .notNull()
      .references(() => users.uid, { onDelete: 'cascade' }),
    postId: text('post_id')
      .notNull()
      .references(() => communityPosts.id, { onDelete: 'cascade' }),
    reactionType: text('reaction_type').notNull().default('like'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [
    primaryKey({ columns: [table.userUid, table.postId] }),
    index('community_post_reactions_post_idx').on(table.postId),
  ],
);

export const communityPostComments = pgTable(
  'community_post_comments',
  {
    id: text('id').primaryKey(),
    postId: text('post_id')
      .notNull()
      .references(() => communityPosts.id, { onDelete: 'cascade' }),
    authorUid: text('author_uid')
      .notNull()
      .references(() => users.uid, { onDelete: 'cascade' }),
    parentCommentId: text('parent_comment_id'),
    body: text('body').notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at'),
  },
  (table) => [
    index('community_post_comments_post_idx').on(table.postId, table.createdAt),
    index('community_post_comments_parent_idx').on(table.parentCommentId),
  ],
);

export const communityCommentLikes = pgTable(
  'community_comment_likes',
  {
    userUid: text('user_uid')
      .notNull()
      .references(() => users.uid, { onDelete: 'cascade' }),
    commentId: text('comment_id')
      .notNull()
      .references(() => communityPostComments.id, { onDelete: 'cascade' }),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [
    primaryKey({ columns: [table.userUid, table.commentId] }),
    index('community_comment_likes_comment_idx').on(table.commentId),
  ],
);

export const notifications = pgTable(
  'notifications',
  {
    id: text('id').primaryKey(),
    recipientUid: text('recipient_uid')
      .notNull()
      .references(() => users.uid, { onDelete: 'cascade' }),
    actorUid: text('actor_uid')
      .notNull()
      .references(() => users.uid, { onDelete: 'cascade' }),
    type: text('type').notNull(),
    publicationId: text('publication_id').references(() => publications.id, {
      onDelete: 'cascade',
    }),
    communityPostId: text('community_post_id').references(() => communityPosts.id, {
      onDelete: 'cascade',
    }),
    vaultCampaignId: text('vault_campaign_id'),
    readingListId: text('reading_list_id'),
    collectionId: text('collection_id'),
    reviewId: text('review_id'),
    commentId: text('comment_id'),
    dedupeKey: text('dedupe_key'),
    message: text('message').notNull(),
    read: boolean('read').notNull().default(false),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [
    index('notifications_recipient_idx').on(table.recipientUid, table.createdAt),
    index('notifications_dedupe_idx').on(table.recipientUid, table.dedupeKey),
  ],
);

export const notificationPreferences = pgTable('notification_preferences', {
  userUid: text('user_uid')
    .primaryKey()
    .references(() => users.uid, { onDelete: 'cascade' }),
  notifyFollows: boolean('notify_follows').notNull().default(true),
  notifyPublicationLikes: boolean('notify_publication_likes').notNull().default(true),
  notifyPublicationComments: boolean('notify_publication_comments').notNull().default(true),
  notifyCommentReplies: boolean('notify_comment_replies').notNull().default(true),
  notifyCommunityReactions: boolean('notify_community_reactions').notNull().default(true),
  notifyCommunityReplies: boolean('notify_community_replies').notNull().default(true),
  notifyFollowedPublications: boolean('notify_followed_publications').notNull().default(true),
  notifyBookVaultUpdates: boolean('notify_book_vault_updates').notNull().default(true),
  notifyReviews: boolean('notify_reviews').notNull().default(true),
  notifyReviewHelpful: boolean('notify_review_helpful').notNull().default(true),
  notifyListFollows: boolean('notify_list_follows').notNull().default(true),
  notifyGenreReleases: boolean('notify_genre_releases').notNull().default(false),
  notifyCollectionUpdates: boolean('notify_collection_updates').notNull().default(true),
  notifyRecommendations: boolean('notify_recommendations').notNull().default(false),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const shareEvents = pgTable(
  'share_events',
  {
    id: text('id').primaryKey(),
    targetType: text('target_type').notNull(),
    targetId: text('target_id').notNull(),
    sharerUid: text('sharer_uid').references(() => users.uid, { onDelete: 'set null' }),
    channel: text('channel').notNull().default('copy_link'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [index('share_events_target_idx').on(table.targetType, table.targetId)],
);

export const mediaAssets = pgTable(
  'media_assets',
  {
    id: text('id').primaryKey(),
    ownerUid: text('owner_uid')
      .notNull()
      .references(() => users.uid, { onDelete: 'cascade' }),
    mimeType: text('mime_type').notNull(),
    byteSize: integer('byte_size').notNull(),
    dataBase64: text('data_base64').notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [index('media_assets_owner_idx').on(table.ownerUid)],
);

// ============================================================================
// PHASE 5: MONETIZATION, PAYMENT INFRASTRUCTURE, LEDGER, PAYOUTS & AUDIT LOGS
// ============================================================================

export const paymentProviders = pgTable(
  'payment_providers',
  {
    id: text('id').primaryKey(),
    code: text('code').notNull().unique(), // e.g., 'paystack'
    displayName: text('display_name').notNull(),
    accountType: text('account_type').notNull().default('personal_temporary'), // 'personal_temporary' | 'business' | 'marketplace'
    environment: text('environment').notNull().default('test'), // 'test' | 'live'
    livePaymentsEnabled: boolean('live_payments_enabled').notNull().default(false),
    liveEligibilityVerified: boolean('live_eligibility_verified').notNull().default(false),
    supportsSplitPayments: boolean('supports_split_payments').notNull().default(false),
    supportsAutomatedPayouts: boolean('supports_automated_payouts').notNull().default(false),
    enabled: boolean('enabled').notNull().default(true),
    configJson: jsonb('config_json').$type<Record<string, unknown>>().notNull().default({}),
    updatedByUid: text('updated_by_uid').references(() => users.uid, { onDelete: 'set null' }),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [uniqueIndex('payment_providers_code_idx').on(table.code)],
);

export const countryPaymentConfigs = pgTable(
  'country_payment_configs',
  {
    countryCode: text('country_code').primaryKey(), // 'NG', 'GH', 'KE', 'RW', extensible
    countryName: text('country_name').notNull(),
    currency: text('currency').notNull(), // 'NGN', 'GHS', 'KES', 'RWF'
    currencySymbol: text('currency_symbol').notNull(),
    minorUnits: integer('minor_units').notNull().default(2), // 2 for NGN/GHS/KES, 0 for RWF
    providerCode: text('provider_code').notNull().default('paystack'),
    providerAvailability: text('provider_availability').notNull().default('supported'), // 'supported' | 'limited' | 'requires_additional_provider'
    availabilityReason: text('availability_reason').notNull().default(''),
    enabled: boolean('enabled').notNull().default(true),
    paymentMethods: jsonb('payment_methods').$type<string[]>().notNull().default([]),
    payoutMethods: jsonb('payout_methods').$type<string[]>().notNull().default([]),
    minTransactionMinor: integer('min_transaction_minor').notNull().default(10000),
    maxTransactionMinor: integer('max_transaction_minor').notNull().default(50000000),
    minPayoutMinor: integer('min_payout_minor').notNull().default(500000),
    settlementSchedule: text('settlement_schedule').notNull().default('7-day clearing hold · manual admin payout review'),
    estimatedProcessingFeeBps: integer('estimated_processing_fee_bps').notNull().default(150),
    processingFeeFixedMinor: integer('processing_fee_fixed_minor').notNull().default(0),
    taxRateBps: integer('tax_rate_bps').notNull().default(0),
    payoutsEnabled: boolean('payouts_enabled').notNull().default(true),
    walletFundingEnabled: boolean('wallet_funding_enabled').notNull().default(true),
    tokenPurchasesEnabled: boolean('token_purchases_enabled').notNull().default(true),
    walletMaxBalanceMinor: integer('wallet_max_balance_minor').notNull().default(100000000),
    walletTopupPresetsMinor: jsonb('wallet_topup_presets_minor')
      .$type<number[]>()
      .notNull()
      .default([]),
    tokenUnitPriceMinor: integer('token_unit_price_minor').notNull().default(5000),
    customTokenPurchaseEnabled: boolean('custom_token_purchase_enabled').notNull().default(true),
    minTokenPurchase: integer('min_token_purchase').notNull().default(5),
    maxTokenPurchase: integer('max_token_purchase').notNull().default(5000),
    notes: text('notes').notNull().default(''),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [index('country_payment_configs_currency_idx').on(table.currency)],
);

export const countryProviderAvailability = pgTable(
  'country_provider_availability',
  {
    id: text('id').primaryKey(),
    countryCode: text('country_code')
      .notNull()
      .references(() => countryPaymentConfigs.countryCode, { onDelete: 'cascade' }),
    providerCode: text('provider_code').notNull(), // 'paystack' | future provider codes
    providerDisplayName: text('provider_display_name').notNull(),
    availabilityStatus: text('availability_status').notNull().default('supported'), // 'supported' | 'limited' | 'requires_additional_provider' | 'unavailable'
    acceptsPayments: boolean('accepts_payments').notNull().default(false),
    supportsSettlement: boolean('supports_settlement').notNull().default(false),
    supportsRefunds: boolean('supports_refunds').notNull().default(false),
    supportsAutomatedPayouts: boolean('supports_automated_payouts').notNull().default(false),
    supportedMethods: jsonb('supported_methods').$type<string[]>().notNull().default([]),
    accountRequirement: text('account_requirement').notNull().default(''),
    notes: text('notes').notNull().default(''),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('country_provider_availability_pair_idx').on(table.countryCode, table.providerCode),
    index('country_provider_availability_country_idx').on(table.countryCode),
  ],
);

export const commissionSettings = pgTable(
  'commission_settings',
  {
    id: text('id').primaryKey(),
    name: text('name').notNull().default('Standard Writer Revenue Share'),
    platformCommissionBps: integer('platform_commission_bps').notNull().default(1500), // 15.00%
    writerRevenueShareBps: integer('writer_revenue_share_bps').notNull().default(8500), // 85.00%
    processingFeeAllocation: text('processing_fee_allocation').notNull().default('platform'), // 'platform' | 'writer' | 'shared'
    promoTokenEarningsPolicy: text('promo_token_earnings_policy')
      .notNull()
      .default('no_cash_attribution'), // 'no_cash_attribution' | 'subsidized_at_unit_rate'
    taxRateBps: integer('tax_rate_bps').notNull().default(0), // 0.00% unless configured
    settlementHoldDays: integer('settlement_hold_days').notNull().default(7),
    isActive: boolean('is_active').notNull().default(true),
    effectiveFrom: timestamp('effective_from').defaultNow().notNull(),
    updatedByUid: text('updated_by_uid').references(() => users.uid, { onDelete: 'set null' }),
    notes: text('notes').notNull().default(''),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [index('commission_settings_active_idx').on(table.isActive, table.effectiveFrom)],
);

export const paymentTransactions = pgTable(
  'payment_transactions',
  {
    id: text('id').primaryKey(),
    txRef: text('tx_ref').notNull().unique(),
    idempotencyKey: text('idempotency_key').notNull().unique(),
    providerCode: text('provider_code').notNull().default('paystack'),
    providerTransactionId: text('provider_transaction_id'),
    environment: text('environment').notNull().default('test'), // 'test' | 'live'
    isTest: boolean('is_test').notNull().default(true),
    buyerUid: text('buyer_uid').references(() => users.uid, { onDelete: 'set null' }),
    buyerEmailSnapshot: text('buyer_email_snapshot').notNull(),
    writerUid: text('writer_uid').references(() => users.uid, { onDelete: 'set null' }),
    publicationId: text('publication_id').references(() => publications.id, { onDelete: 'set null' }),
    publicationTitleSnapshot: text('publication_title_snapshot').notNull(),
    publicationFormatSnapshot: text('publication_format_snapshot').notNull(),
    countryCode: text('country_code').notNull(),
    currency: text('currency').notNull(),
    minorUnits: integer('minor_units').notNull().default(2),
    grossAmountMinor: integer('gross_amount_minor').notNull(),
    processingFeeMinor: integer('processing_fee_minor').notNull().default(0),
    platformCommissionMinor: integer('platform_commission_minor').notNull().default(0),
    taxAmountMinor: integer('tax_amount_minor').notNull().default(0),
    writerNetMinor: integer('writer_net_minor').notNull().default(0),
    commissionBpsApplied: integer('commission_bps_applied').notNull().default(1500),
    // Optional future FX fields (never populated with invented rates)
    fxRate: text('fx_rate'),
    convertedAmountMinor: integer('converted_amount_minor'),
    convertedCurrency: text('converted_currency'),
    fxSource: text('fx_source'),
    fxConvertedAt: timestamp('fx_converted_at'),
    status: text('status').notNull().default('initiated'), // 'initiated' | 'pending' | 'successful' | 'failed' | 'cancelled' | 'abandoned' | 'refunded' | 'disputed'
    checkoutUrl: text('checkout_url'),
    failureReason: text('failure_reason'),
    verificationSource: text('verification_source'), // 'paystack_api' | 'webhook' | 'test_simulator'
    verifiedAt: timestamp('verified_at'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('payment_transactions_tx_ref_idx').on(table.txRef),
    index('payment_transactions_buyer_idx').on(table.buyerUid, table.createdAt),
    index('payment_transactions_writer_idx').on(table.writerUid, table.createdAt),
    index('payment_transactions_pub_idx').on(table.publicationId, table.status),
    index('payment_transactions_status_idx').on(table.status, table.currency, table.createdAt),
  ],
);

export const transactionVerifications = pgTable(
  'transaction_verifications',
  {
    id: text('id').primaryKey(),
    transactionId: text('transaction_id')
      .notNull()
      .references(() => paymentTransactions.id, { onDelete: 'cascade' }),
    txRef: text('tx_ref').notNull(),
    providerCode: text('provider_code').notNull().default('paystack'),
    providerTransactionId: text('provider_transaction_id'),
    verificationSource: text('verification_source').notNull(), // 'paystack_api' | 'webhook' | 'test_simulator'
    verifiedStatus: text('verified_status').notNull(),
    amountMatched: boolean('amount_matched').notNull().default(false),
    currencyMatched: boolean('currency_matched').notNull().default(false),
    referenceMatched: boolean('reference_matched').notNull().default(false),
    providerChargedMinor: integer('provider_charged_minor'),
    providerFeeMinor: integer('provider_fee_minor'),
    providerCurrency: text('provider_currency'),
    rawPayload: jsonb('raw_payload').$type<Record<string, unknown>>().notNull().default({}),
    errorMessage: text('error_message'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [
    index('transaction_verifications_tx_idx').on(table.transactionId, table.createdAt),
    index('transaction_verifications_ref_idx').on(table.txRef),
  ],
);

export const purchases = pgTable(
  'purchases',
  {
    id: text('id').primaryKey(),
    transactionId: text('transaction_id')
      .notNull()
      .unique()
      .references(() => paymentTransactions.id, { onDelete: 'restrict' }),
    txRef: text('tx_ref').notNull().unique(),
    buyerUid: text('buyer_uid').references(() => users.uid, { onDelete: 'set null' }),
    writerUid: text('writer_uid').references(() => users.uid, { onDelete: 'set null' }),
    publicationId: text('publication_id').references(() => publications.id, { onDelete: 'set null' }),
    publicationTitleSnapshot: text('publication_title_snapshot').notNull(),
    publicationSlugSnapshot: text('publication_slug_snapshot').notNull(),
    publicationFormatSnapshot: text('publication_format_snapshot').notNull(),
    currency: text('currency').notNull(),
    minorUnits: integer('minor_units').notNull().default(2),
    amountPaidMinor: integer('amount_paid_minor').notNull(),
    environment: text('environment').notNull().default('test'),
    isTest: boolean('is_test').notNull().default(true),
    status: text('status').notNull().default('completed'), // 'completed' | 'refunded' | 'disputed' | 'revoked'
    purchasedAt: timestamp('purchased_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [
    index('purchases_buyer_idx').on(table.buyerUid, table.purchasedAt),
    index('purchases_writer_idx').on(table.writerUid, table.purchasedAt),
    index('purchases_pub_idx').on(table.publicationId),
  ],
);

export const contentEntitlements = pgTable(
  'content_entitlements',
  {
    id: text('id').primaryKey(),
    buyerUid: text('buyer_uid')
      .notNull()
      .references(() => users.uid, { onDelete: 'cascade' }),
    publicationId: text('publication_id').references(() => publications.id, { onDelete: 'set null' }),
    purchaseId: text('purchase_id')
      .unique()
      .references(() => purchases.id, { onDelete: 'restrict' }),
    tokenUnlockId: text('token_unlock_id').unique(),
    unlockSource: text('unlock_source').notNull().default('direct_payment'), // 'direct_payment' | 'book_tokens'
    entitlementScope: text('entitlement_scope').notNull().default('publication'), // 'publication' | 'book_all_chapters'
    status: text('status').notNull().default('active'), // 'active' | 'revoked' | 'suspended'
    grantedAt: timestamp('granted_at').defaultNow().notNull(),
    revokedAt: timestamp('revoked_at'),
    revokeReason: text('revoke_reason'),
  },
  (table) => [
    index('content_entitlements_buyer_pub_idx').on(table.buyerUid, table.publicationId, table.status),
  ],
);

export const writerEarningsLedger = pgTable(
  'writer_earnings_ledger',
  {
    id: text('id').primaryKey(),
    writerUid: text('writer_uid').references(() => users.uid, { onDelete: 'set null' }),
    transactionId: text('transaction_id').references(() => paymentTransactions.id, {
      onDelete: 'set null',
    }),
    purchaseId: text('purchase_id').references(() => purchases.id, { onDelete: 'set null' }),
    tokenUnlockId: text('token_unlock_id'),
    publicationId: text('publication_id').references(() => publications.id, { onDelete: 'set null' }),
    payoutRequestId: text('payout_request_id'),
    refundId: text('refund_id'),
    entryType: text('entry_type').notNull(), // 'sale_credit' | 'token_unlock_credit' | 'refund_debit' | 'dispute_hold' | 'payout_debit' | 'adjustment'
    sourceType: text('source_type').notNull().default('direct_payment'), // 'direct_payment' | 'token_unlock' | 'book_vault' | 'payout' | 'refund' | 'adjustment'
    idempotencyKey: text('idempotency_key').notNull().unique(),
    tokensSpent: integer('tokens_spent').notNull().default(0),
    purchasedTokensSpent: integer('purchased_tokens_spent').notNull().default(0),
    promoTokensSpent: integer('promo_tokens_spent').notNull().default(0),
    currency: text('currency').notNull(),
    minorUnits: integer('minor_units').notNull().default(2),
    grossAmountMinor: integer('gross_amount_minor').notNull().default(0),
    processingFeeMinor: integer('processing_fee_minor').notNull().default(0),
    platformCommissionMinor: integer('platform_commission_minor').notNull().default(0),
    taxAmountMinor: integer('tax_amount_minor').notNull().default(0),
    netAmountMinor: integer('net_amount_minor').notNull(), // signed minor units
    availabilityStatus: text('availability_status').notNull().default('pending'), // 'pending' | 'available' | 'paid_out' | 'reversed'
    availableAt: timestamp('available_at'),
    environment: text('environment').notNull().default('test'),
    isTest: boolean('is_test').notNull().default(true),
    description: text('description').notNull().default(''),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [
    index('writer_earnings_writer_currency_idx').on(table.writerUid, table.currency, table.createdAt),
    index('writer_earnings_pub_idx').on(table.publicationId),
    index('writer_earnings_tx_idx').on(table.transactionId),
    index('writer_earnings_unlock_idx').on(table.tokenUnlockId),
  ],
);

export const writerPayoutProfiles = pgTable(
  'writer_payout_profiles',
  {
    id: text('id').primaryKey(),
    writerUid: text('writer_uid')
      .notNull()
      .unique()
      .references(() => users.uid, { onDelete: 'cascade' }),
    countryCode: text('country_code').notNull(),
    currency: text('currency').notNull(),
    payoutMethod: text('payout_method').notNull(), // 'bank_transfer' | 'mobile_money'
    accountHolderName: text('account_holder_name').notNull(),
    bankOrProviderName: text('bank_or_provider_name').notNull(),
    bankCode: text('bank_code'),
    accountNumberLast4: text('account_number_last4').notNull(),
    accountNumberEncrypted: text('account_number_encrypted').notNull(),
    mobileNetwork: text('mobile_network'),
    verificationStatus: text('verification_status').notNull().default('pending_review'), // 'pending_review' | 'verified' | 'rejected'
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [uniqueIndex('writer_payout_profiles_writer_idx').on(table.writerUid)],
);

export const payoutRequests = pgTable(
  'payout_requests',
  {
    id: text('id').primaryKey(),
    writerUid: text('writer_uid').references(() => users.uid, { onDelete: 'set null' }),
    payoutProfileId: text('payout_profile_id').references(() => writerPayoutProfiles.id, {
      onDelete: 'set null',
    }),
    countryCode: text('country_code').notNull(),
    currency: text('currency').notNull(),
    minorUnits: integer('minor_units').notNull().default(2),
    amountMinor: integer('amount_minor').notNull(),
    payoutMethod: text('payout_method').notNull(),
    destinationSummary: text('destination_summary').notNull(),
    status: text('status').notNull().default('requested'), // 'requested' | 'under_review' | 'approved' | 'processing' | 'paid' | 'rejected' | 'failed'
    writerNote: text('writer_note'),
    adminNote: text('admin_note'),
    reviewedByUid: text('reviewed_by_uid').references(() => users.uid, { onDelete: 'set null' }),
    reviewedAt: timestamp('reviewed_at'),
    paidAt: timestamp('paid_at'),
    failureReason: text('failure_reason'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [
    index('payout_requests_writer_idx').on(table.writerUid, table.createdAt),
    index('payout_requests_status_idx').on(table.status, table.currency, table.createdAt),
  ],
);

export const payoutTransactions = pgTable(
  'payout_transactions',
  {
    id: text('id').primaryKey(),
    payoutRequestId: text('payout_request_id')
      .notNull()
      .references(() => payoutRequests.id, { onDelete: 'cascade' }),
    writerUid: text('writer_uid').references(() => users.uid, { onDelete: 'set null' }),
    providerCode: text('provider_code').notNull().default('manual_settlement'),
    providerReference: text('provider_reference'),
    currency: text('currency').notNull(),
    minorUnits: integer('minor_units').notNull().default(2),
    amountMinor: integer('amount_minor').notNull(),
    feeMinor: integer('fee_minor').notNull().default(0),
    status: text('status').notNull().default('completed'), // 'initiated' | 'completed' | 'failed'
    executionMode: text('execution_mode').notNull().default('manual_settlement'), // 'manual_settlement' | 'provider_transfer'
    failureReason: text('failure_reason'),
    rawPayload: jsonb('raw_payload').$type<Record<string, unknown>>().notNull().default({}),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [index('payout_transactions_request_idx').on(table.payoutRequestId)],
);

export const refundsReversals = pgTable(
  'refunds_reversals',
  {
    id: text('id').primaryKey(),
    transactionId: text('transaction_id')
      .notNull()
      .references(() => paymentTransactions.id, { onDelete: 'restrict' }),
    purchaseId: text('purchase_id').references(() => purchases.id, { onDelete: 'set null' }),
    buyerUid: text('buyer_uid').references(() => users.uid, { onDelete: 'set null' }),
    writerUid: text('writer_uid').references(() => users.uid, { onDelete: 'set null' }),
    publicationId: text('publication_id').references(() => publications.id, { onDelete: 'set null' }),
    kind: text('kind').notNull().default('refund'), // 'refund' | 'reversal' | 'dispute'
    reason: text('reason').notNull(),
    currency: text('currency').notNull(),
    minorUnits: integer('minor_units').notNull().default(2),
    amountMinor: integer('amount_minor').notNull(),
    status: text('status').notNull().default('requested'), // 'requested' | 'under_review' | 'approved' | 'processed' | 'rejected'
    revokeAccess: boolean('revoke_access').notNull().default(true),
    providerRefundRef: text('provider_refund_ref'),
    requestedByUid: text('requested_by_uid').references(() => users.uid, { onDelete: 'set null' }),
    reviewedByUid: text('reviewed_by_uid').references(() => users.uid, { onDelete: 'set null' }),
    adminNote: text('admin_note'),
    processedAt: timestamp('processed_at'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [
    index('refunds_reversals_tx_idx').on(table.transactionId),
    index('refunds_reversals_status_idx').on(table.status, table.createdAt),
  ],
);

export const paymentWebhookEvents = pgTable(
  'payment_webhook_events',
  {
    id: text('id').primaryKey(),
    providerCode: text('provider_code').notNull().default('paystack'),
    providerEventId: text('provider_event_id').notNull().unique(),
    eventType: text('event_type').notNull(),
    txRef: text('tx_ref'),
    signatureValid: boolean('signature_valid').notNull().default(false),
    processed: boolean('processed').notNull().default(false),
    processingResult: text('processing_result'),
    payload: jsonb('payload').$type<Record<string, unknown>>().notNull().default({}),
    receivedAt: timestamp('received_at').defaultNow().notNull(),
    processedAt: timestamp('processed_at'),
  },
  (table) => [
    uniqueIndex('payment_webhook_events_provider_event_idx').on(table.providerEventId),
    index('payment_webhook_events_tx_ref_idx').on(table.txRef),
  ],
);

export const financialAuditLogs = pgTable(
  'financial_audit_logs',
  {
    id: text('id').primaryKey(),
    actorUid: text('actor_uid').references(() => users.uid, { onDelete: 'set null' }),
    actorRole: text('actor_role').notNull().default('system'),
    action: text('action').notNull(),
    entityType: text('entity_type').notNull(),
    entityId: text('entity_id').notNull(),
    environment: text('environment').notNull().default('test'),
    details: jsonb('details').$type<Record<string, unknown>>().notNull().default({}),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [
    index('financial_audit_logs_entity_idx').on(table.entityType, table.entityId),
    index('financial_audit_logs_created_idx').on(table.createdAt),
  ],
);

// ============================================================================
// PHASE 6: BOOK VAULT — WRITER FUNDING & PUBLISHING CAMPAIGNS
// ============================================================================

export const vaultCategories = pgTable(
  'vault_categories',
  {
    id: text('id').primaryKey(),
    slug: text('slug').notNull().unique(),
    name: text('name').notNull(),
    description: text('description').notNull().default(''),
    sortOrder: integer('sort_order').notNull().default(0),
    isActive: boolean('is_active').notNull().default(true),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [uniqueIndex('vault_categories_slug_idx').on(table.slug)],
);

export const vaultFundingConfigs = pgTable(
  'vault_funding_configs',
  {
    id: text('id').primaryKey(),
    name: text('name').notNull().default('Book Vault Default Funding Rules'),
    fundingModel: text('funding_model').notNull().default('flexible_review'), // 'flexible_review' | 'all_or_nothing' | 'milestone_review'
    minFundingPercent: integer('min_funding_percent').notNull().default(0),
    platformCommissionBps: integer('platform_commission_bps').notNull().default(500), // 5.00%
    minCampaignDays: integer('min_campaign_days').notNull().default(7),
    maxCampaignDays: integer('max_campaign_days').notNull().default(90),
    refundPolicySummary: text('refund_policy_summary')
      .notNull()
      .default(
        'Supporters may request a refund for admin review. Cancelled or unfulfilled campaigns are eligible for admin-processed reversals.',
      ),
    disbursementPolicySummary: text('disbursement_policy_summary')
      .notNull()
      .default(
        'Manual admin review and manual settlement required before disbursement. Automated disbursements remain disabled pending legal and Paystack business compliance verification.',
      ),
    automatedDisbursementsEnabled: boolean('automated_disbursements_enabled')
      .notNull()
      .default(false),
    requireAdminApproval: boolean('require_admin_approval').notNull().default(true),
    isActive: boolean('is_active').notNull().default(true),
    updatedByUid: text('updated_by_uid').references(() => users.uid, { onDelete: 'set null' }),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [index('vault_funding_configs_active_idx').on(table.isActive)],
);

export const vaultCampaigns = pgTable(
  'vault_campaigns',
  {
    id: text('id').primaryKey(),
    slug: text('slug').notNull().unique(),
    writerUid: text('writer_uid')
      .notNull()
      .references(() => users.uid, { onDelete: 'cascade' }),
    title: text('title').notNull(),
    coverImage: text('cover_image'),
    coverTheme: text('cover_theme').notNull().default('teal'),
    shortSummary: text('short_summary').notNull().default(''),
    description: text('description').notNull().default(''),
    categoryId: text('category_id').references(() => vaultCategories.id, {
      onDelete: 'set null',
    }),
    genre: text('genre').notNull().default('Literary Fiction'),
    countryCode: text('country_code').notNull().default('NG'),
    currency: text('currency').notNull().default('NGN'),
    minorUnits: integer('minor_units').notNull().default(2),
    fundingTargetMinor: integer('funding_target_minor').notNull().default(0),
    budgetTotalMinor: integer('budget_total_minor').notNull().default(0),
    deadlineAt: timestamp('deadline_at').notNull(),
    whyNeeded: text('why_needed').notNull().default(''),
    expectedOutcome: text('expected_outcome').notNull().default(''),
    sampleExcerpt: text('sample_excerpt'),
    supportingLinks: jsonb('supporting_links')
      .$type<{ label: string; url: string }[]>()
      .notNull()
      .default([]),
    status: text('status').notNull().default('draft'), // 'draft' | 'submitted' | 'under_review' | 'approved' | 'published' | 'paused' | 'completed' | 'cancelled' | 'rejected'
    reviewFeedback: text('review_feedback'),
    fundingModel: text('funding_model').notNull().default('flexible_review'),
    supporterAckMode: text('supporter_ack_mode').notNull().default('public_allowed'), // 'public_allowed' | 'anonymous_only'
    suggestedAmountsMinor: jsonb('suggested_amounts_minor')
      .$type<number[]>()
      .notNull()
      .default([]),
    isFeatured: boolean('is_featured').notNull().default(false),
    isFlaggedSuspicious: boolean('is_flagged_suspicious').notNull().default(false),
    suspiciousReason: text('suspicious_reason'),
    viewsCount: integer('views_count').notNull().default(0),
    submittedAt: timestamp('submitted_at'),
    approvedAt: timestamp('approved_at'),
    publishedAt: timestamp('published_at'),
    completedAt: timestamp('completed_at'),
    cancelledAt: timestamp('cancelled_at'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('vault_campaigns_slug_idx').on(table.slug),
    index('vault_campaigns_writer_status_idx').on(table.writerUid, table.status),
    index('vault_campaigns_status_pub_idx').on(table.status, table.publishedAt),
    index('vault_campaigns_category_idx').on(table.categoryId),
    index('vault_campaigns_deadline_idx').on(table.deadlineAt),
  ],
);

export const vaultCampaignBudgetItems = pgTable(
  'vault_campaign_budget_items',
  {
    id: text('id').primaryKey(),
    campaignId: text('campaign_id')
      .notNull()
      .references(() => vaultCampaigns.id, { onDelete: 'cascade' }),
    label: text('label').notNull(),
    description: text('description').notNull().default(''),
    amountMinor: integer('amount_minor').notNull().default(0),
    sortOrder: integer('sort_order').notNull().default(0),
  },
  (table) => [index('vault_budget_campaign_idx').on(table.campaignId, table.sortOrder)],
);

export const vaultCampaignTimelines = pgTable(
  'vault_campaign_timelines',
  {
    id: text('id').primaryKey(),
    campaignId: text('campaign_id')
      .notNull()
      .references(() => vaultCampaigns.id, { onDelete: 'cascade' }),
    stageTitle: text('stage_title').notNull(),
    description: text('description').notNull().default(''),
    targetDateLabel: text('target_date_label').notNull().default(''),
    status: text('status').notNull().default('planned'), // 'planned' | 'in_progress' | 'completed'
    sortOrder: integer('sort_order').notNull().default(0),
  },
  (table) => [index('vault_timeline_campaign_idx').on(table.campaignId, table.sortOrder)],
);

export const vaultCampaignRewards = pgTable(
  'vault_campaign_rewards',
  {
    id: text('id').primaryKey(),
    campaignId: text('campaign_id')
      .notNull()
      .references(() => vaultCampaigns.id, { onDelete: 'cascade' }),
    title: text('title').notNull(),
    description: text('description').notNull().default(''),
    rewardType: text('reward_type').notNull().default('public_acknowledgement'), // 'public_acknowledgement' | 'thank_you_message' | 'book_acknowledgement' | 'early_access' | 'other_non_financial'
    minContributionMinor: integer('min_contribution_minor').notNull().default(0),
    deliveryConditions: text('delivery_conditions').notNull().default(''),
    sortOrder: integer('sort_order').notNull().default(0),
  },
  (table) => [index('vault_rewards_campaign_idx').on(table.campaignId, table.sortOrder)],
);

export const vaultCampaignUpdates = pgTable(
  'vault_campaign_updates',
  {
    id: text('id').primaryKey(),
    campaignId: text('campaign_id')
      .notNull()
      .references(() => vaultCampaigns.id, { onDelete: 'cascade' }),
    writerUid: text('writer_uid')
      .notNull()
      .references(() => users.uid, { onDelete: 'cascade' }),
    title: text('title').notNull(),
    body: text('body').notNull(),
    updateType: text('update_type').notNull().default('progress'), // 'progress' | 'milestone' | 'timeline_change' | 'delay' | 'completed_stage' | 'publishing_announcement'
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [index('vault_updates_campaign_idx').on(table.campaignId, table.createdAt)],
);

export const vaultContributionTransactions = pgTable(
  'vault_contribution_transactions',
  {
    id: text('id').primaryKey(),
    txRef: text('tx_ref').notNull().unique(),
    idempotencyKey: text('idempotency_key').notNull().unique(),
    campaignId: text('campaign_id')
      .notNull()
      .references(() => vaultCampaigns.id, { onDelete: 'restrict' }),
    contributorUid: text('contributor_uid').references(() => users.uid, { onDelete: 'set null' }),
    contributorEmailSnapshot: text('contributor_email_snapshot').notNull(),
    writerUid: text('writer_uid').references(() => users.uid, { onDelete: 'set null' }),
    rewardId: text('reward_id').references(() => vaultCampaignRewards.id, {
      onDelete: 'set null',
    }),
    providerCode: text('provider_code').notNull().default('paystack'),
    providerTransactionId: text('provider_transaction_id'),
    environment: text('environment').notNull().default('test'),
    isTest: boolean('is_test').notNull().default(true),
    countryCode: text('country_code').notNull(),
    currency: text('currency').notNull(),
    minorUnits: integer('minor_units').notNull().default(2),
    grossAmountMinor: integer('gross_amount_minor').notNull(),
    processingFeeMinor: integer('processing_fee_minor').notNull().default(0),
    platformCommissionMinor: integer('platform_commission_minor').notNull().default(0),
    taxAmountMinor: integer('tax_amount_minor').notNull().default(0),
    netCampaignMinor: integer('net_campaign_minor').notNull().default(0),
    commissionBpsApplied: integer('commission_bps_applied').notNull().default(500),
    isAnonymous: boolean('is_anonymous').notNull().default(false),
    publicDisplayName: text('public_display_name').notNull().default('Supporter'),
    supporterMessage: text('supporter_message'),
    consentShareEmail: boolean('consent_share_email').notNull().default(false),
    status: text('status').notNull().default('pending'), // 'initiated' | 'pending' | 'successful' | 'failed' | 'cancelled' | 'abandoned' | 'refunded' | 'disputed'
    checkoutUrl: text('checkout_url'),
    verificationSource: text('verification_source'),
    failureReason: text('failure_reason'),
    verifiedAt: timestamp('verified_at'),
    rawVerificationPayload: jsonb('raw_verification_payload')
      .$type<Record<string, unknown>>()
      .notNull()
      .default({}),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('vault_contrib_tx_ref_idx').on(table.txRef),
    index('vault_contrib_tx_campaign_idx').on(table.campaignId, table.status),
    index('vault_contrib_tx_contributor_idx').on(table.contributorUid, table.createdAt),
    index('vault_contrib_tx_writer_idx').on(table.writerUid, table.createdAt),
  ],
);

export const vaultContributions = pgTable(
  'vault_contributions',
  {
    id: text('id').primaryKey(),
    transactionId: text('transaction_id')
      .notNull()
      .unique()
      .references(() => vaultContributionTransactions.id, { onDelete: 'restrict' }),
    txRef: text('tx_ref').notNull().unique(),
    campaignId: text('campaign_id')
      .notNull()
      .references(() => vaultCampaigns.id, { onDelete: 'restrict' }),
    contributorUid: text('contributor_uid').references(() => users.uid, { onDelete: 'set null' }),
    writerUid: text('writer_uid').references(() => users.uid, { onDelete: 'set null' }),
    rewardId: text('reward_id').references(() => vaultCampaignRewards.id, {
      onDelete: 'set null',
    }),
    currency: text('currency').notNull(),
    minorUnits: integer('minor_units').notNull().default(2),
    amountMinor: integer('amount_minor').notNull(),
    processingFeeMinor: integer('processing_fee_minor').notNull().default(0),
    platformCommissionMinor: integer('platform_commission_minor').notNull().default(0),
    netAmountMinor: integer('net_amount_minor').notNull().default(0),
    isAnonymous: boolean('is_anonymous').notNull().default(false),
    publicDisplayName: text('public_display_name').notNull().default('Supporter'),
    supporterMessage: text('supporter_message'),
    consentShareEmail: boolean('consent_share_email').notNull().default(false),
    status: text('status').notNull().default('completed'), // 'completed' | 'refunded' | 'disputed'
    environment: text('environment').notNull().default('test'),
    isTest: boolean('is_test').notNull().default(true),
    contributedAt: timestamp('contributed_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [
    index('vault_contributions_campaign_idx').on(table.campaignId, table.status),
    index('vault_contributions_contributor_idx').on(table.contributorUid, table.contributedAt),
    index('vault_contributions_writer_idx').on(table.writerUid, table.contributedAt),
  ],
);

export const vaultCampaignSaves = pgTable(
  'vault_campaign_saves',
  {
    userUid: text('user_uid')
      .notNull()
      .references(() => users.uid, { onDelete: 'cascade' }),
    campaignId: text('campaign_id')
      .notNull()
      .references(() => vaultCampaigns.id, { onDelete: 'cascade' }),
    followUpdates: boolean('follow_updates').notNull().default(true),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [
    primaryKey({ columns: [table.userUid, table.campaignId] }),
    index('vault_saves_campaign_idx').on(table.campaignId),
  ],
);

export const vaultCampaignViews = pgTable(
  'vault_campaign_views',
  {
    id: text('id').primaryKey(),
    campaignId: text('campaign_id')
      .notNull()
      .references(() => vaultCampaigns.id, { onDelete: 'cascade' }),
    viewerUid: text('viewer_uid'),
    trafficSource: text('traffic_source').notNull().default('direct'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [index('vault_views_campaign_idx').on(table.campaignId, table.createdAt)],
);

export const vaultCampaignReports = pgTable(
  'vault_campaign_reports',
  {
    id: text('id').primaryKey(),
    campaignId: text('campaign_id')
      .notNull()
      .references(() => vaultCampaigns.id, { onDelete: 'cascade' }),
    reporterUid: text('reporter_uid').references(() => users.uid, { onDelete: 'set null' }),
    reason: text('reason').notNull(),
    details: text('details').notNull().default(''),
    status: text('status').notNull().default('open'), // 'open' | 'reviewing' | 'resolved' | 'dismissed'
    reviewedByUid: text('reviewed_by_uid').references(() => users.uid, { onDelete: 'set null' }),
    adminNote: text('admin_note'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [
    index('vault_reports_campaign_idx').on(table.campaignId),
    index('vault_reports_status_idx').on(table.status, table.createdAt),
  ],
);

export const vaultCampaignStatusHistory = pgTable(
  'vault_campaign_status_history',
  {
    id: text('id').primaryKey(),
    campaignId: text('campaign_id')
      .notNull()
      .references(() => vaultCampaigns.id, { onDelete: 'cascade' }),
    fromStatus: text('from_status').notNull(),
    toStatus: text('to_status').notNull(),
    actorUid: text('actor_uid').references(() => users.uid, { onDelete: 'set null' }),
    actorRole: text('actor_role').notNull().default('writer'),
    note: text('note'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [index('vault_status_history_campaign_idx').on(table.campaignId, table.createdAt)],
);

export const vaultRefundsReversals = pgTable(
  'vault_refunds_reversals',
  {
    id: text('id').primaryKey(),
    transactionId: text('transaction_id')
      .notNull()
      .references(() => vaultContributionTransactions.id, { onDelete: 'restrict' }),
    contributionId: text('contribution_id').references(() => vaultContributions.id, {
      onDelete: 'set null',
    }),
    campaignId: text('campaign_id')
      .notNull()
      .references(() => vaultCampaigns.id, { onDelete: 'restrict' }),
    contributorUid: text('contributor_uid').references(() => users.uid, { onDelete: 'set null' }),
    writerUid: text('writer_uid').references(() => users.uid, { onDelete: 'set null' }),
    kind: text('kind').notNull().default('refund'), // 'refund' | 'reversal' | 'dispute'
    reason: text('reason').notNull(),
    currency: text('currency').notNull(),
    minorUnits: integer('minor_units').notNull().default(2),
    amountMinor: integer('amount_minor').notNull(),
    status: text('status').notNull().default('requested'), // 'requested' | 'under_review' | 'approved' | 'processed' | 'rejected'
    providerRefundRef: text('provider_refund_ref'),
    requestedByUid: text('requested_by_uid').references(() => users.uid, { onDelete: 'set null' }),
    reviewedByUid: text('reviewed_by_uid').references(() => users.uid, { onDelete: 'set null' }),
    adminNote: text('admin_note'),
    processedAt: timestamp('processed_at'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [
    index('vault_refunds_tx_idx').on(table.transactionId),
    index('vault_refunds_campaign_idx').on(table.campaignId),
    index('vault_refunds_status_idx').on(table.status, table.createdAt),
  ],
);

export const vaultDisbursementRequests = pgTable(
  'vault_disbursement_requests',
  {
    id: text('id').primaryKey(),
    campaignId: text('campaign_id')
      .notNull()
      .references(() => vaultCampaigns.id, { onDelete: 'restrict' }),
    writerUid: text('writer_uid').references(() => users.uid, { onDelete: 'set null' }),
    payoutProfileId: text('payout_profile_id').references(() => writerPayoutProfiles.id, {
      onDelete: 'set null',
    }),
    countryCode: text('country_code').notNull(),
    currency: text('currency').notNull(),
    minorUnits: integer('minor_units').notNull().default(2),
    amountMinor: integer('amount_minor').notNull(),
    destinationSummary: text('destination_summary').notNull(),
    status: text('status').notNull().default('requested'), // 'requested' | 'under_review' | 'approved' | 'disbursed' | 'rejected' | 'failed'
    executionMode: text('execution_mode').notNull().default('manual_admin_review'),
    providerReference: text('provider_reference'),
    writerNote: text('writer_note'),
    adminNote: text('admin_note'),
    failureReason: text('failure_reason'),
    reviewedByUid: text('reviewed_by_uid').references(() => users.uid, { onDelete: 'set null' }),
    reviewedAt: timestamp('reviewed_at'),
    disbursedAt: timestamp('disbursed_at'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [
    index('vault_disbursements_campaign_idx').on(table.campaignId, table.createdAt),
    index('vault_disbursements_writer_idx').on(table.writerUid, table.createdAt),
    index('vault_disbursements_status_idx').on(table.status, table.createdAt),
  ],
);

// ============================================================================
// PHASE 7: ADVANCED DISCOVERY, RECOMMENDATIONS, REVIEWS & CURATED COLLECTIONS
// ============================================================================

export const publicationReviews = pgTable(
  'publication_reviews',
  {
    id: text('id').primaryKey(),
    publicationId: text('publication_id')
      .notNull()
      .references(() => publications.id, { onDelete: 'cascade' }),
    reviewerUid: text('reviewer_uid')
      .notNull()
      .references(() => users.uid, { onDelete: 'cascade' }),
    rating: integer('rating').notNull(), // 1-5
    title: text('title').notNull().default(''),
    body: text('body').notNull().default(''),
    isVerifiedReader: boolean('is_verified_reader').notNull().default(false),
    verifiedVia: text('verified_via'), // 'purchase' | 'completion' | null
    status: text('status').notNull().default('published'), // 'published' | 'hidden' | 'removed'
    moderationNote: text('moderation_note'),
    moderatedByUid: text('moderated_by_uid').references(() => users.uid, { onDelete: 'set null' }),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('publication_reviews_pub_reviewer_uidx').on(table.publicationId, table.reviewerUid),
    index('publication_reviews_pub_status_idx').on(table.publicationId, table.status, table.createdAt),
    index('publication_reviews_reviewer_idx').on(table.reviewerUid, table.createdAt),
  ],
);

export const reviewHelpfulVotes = pgTable(
  'review_helpful_votes',
  {
    reviewId: text('review_id')
      .notNull()
      .references(() => publicationReviews.id, { onDelete: 'cascade' }),
    userUid: text('user_uid')
      .notNull()
      .references(() => users.uid, { onDelete: 'cascade' }),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [
    primaryKey({ columns: [table.reviewId, table.userUid] }),
    index('review_helpful_votes_review_idx').on(table.reviewId),
  ],
);

export const reviewReports = pgTable(
  'review_reports',
  {
    id: text('id').primaryKey(),
    reviewId: text('review_id')
      .notNull()
      .references(() => publicationReviews.id, { onDelete: 'cascade' }),
    reporterUid: text('reporter_uid').references(() => users.uid, { onDelete: 'set null' }),
    reason: text('reason').notNull(),
    details: text('details').notNull().default(''),
    status: text('status').notNull().default('open'), // 'open' | 'reviewing' | 'resolved' | 'dismissed'
    adminNote: text('admin_note'),
    reviewedByUid: text('reviewed_by_uid').references(() => users.uid, { onDelete: 'set null' }),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [
    index('review_reports_review_idx').on(table.reviewId),
    index('review_reports_status_idx').on(table.status, table.createdAt),
  ],
);

export const readingListFollows = pgTable(
  'reading_list_follows',
  {
    listId: text('list_id')
      .notNull()
      .references(() => readingLists.id, { onDelete: 'cascade' }),
    userUid: text('user_uid')
      .notNull()
      .references(() => users.uid, { onDelete: 'cascade' }),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [
    primaryKey({ columns: [table.listId, table.userUid] }),
    index('reading_list_follows_user_idx').on(table.userUid),
  ],
);

export const curatedCollections = pgTable(
  'curated_collections',
  {
    id: text('id').primaryKey(),
    slug: text('slug').notNull().unique(),
    title: text('title').notNull(),
    description: text('description').notNull().default(''),
    coverImage: text('cover_image'),
    coverTheme: text('cover_theme').notNull().default('teal'),
    themeTag: text('theme_tag').notNull().default(''),
    genres: jsonb('genres').$type<string[]>().notNull().default([]),
    status: text('status').notNull().default('draft'), // 'draft' | 'scheduled' | 'published' | 'archived'
    isFeatured: boolean('is_featured').notNull().default(false),
    publishAt: timestamp('publish_at'),
    sortOrder: integer('sort_order').notNull().default(0),
    createdByUid: text('created_by_uid').references(() => users.uid, { onDelete: 'set null' }),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [
    index('curated_collections_status_idx').on(table.status, table.isFeatured, table.sortOrder),
  ],
);

export const collectionPublications = pgTable(
  'collection_publications',
  {
    collectionId: text('collection_id')
      .notNull()
      .references(() => curatedCollections.id, { onDelete: 'cascade' }),
    publicationId: text('publication_id')
      .notNull()
      .references(() => publications.id, { onDelete: 'cascade' }),
    position: integer('position').notNull().default(0),
    curatorNote: text('curator_note').notNull().default(''),
    addedAt: timestamp('added_at').defaultNow().notNull(),
  },
  (table) => [
    primaryKey({ columns: [table.collectionId, table.publicationId] }),
    index('collection_publications_col_pos_idx').on(table.collectionId, table.position),
  ],
);

export const collectionFollows = pgTable(
  'collection_follows',
  {
    collectionId: text('collection_id')
      .notNull()
      .references(() => curatedCollections.id, { onDelete: 'cascade' }),
    userUid: text('user_uid')
      .notNull()
      .references(() => users.uid, { onDelete: 'cascade' }),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [
    primaryKey({ columns: [table.collectionId, table.userUid] }),
    index('collection_follows_user_idx').on(table.userUid),
  ],
);

export const discoveryEvents = pgTable(
  'discovery_events',
  {
    id: text('id').primaryKey(),
    eventType: text('event_type').notNull(), // 'impression' | 'open' | 'read_start' | 'read_complete' | 'search' | 'search_click' | 'rec_click' | 'collection_view' | 'list_view'
    actorUid: text('actor_uid').references(() => users.uid, { onDelete: 'set null' }),
    sessionKey: text('session_key'),
    publicationId: text('publication_id').references(() => publications.id, {
      onDelete: 'cascade',
    }),
    collectionId: text('collection_id').references(() => curatedCollections.id, {
      onDelete: 'cascade',
    }),
    readingListId: text('reading_list_id').references(() => readingLists.id, {
      onDelete: 'cascade',
    }),
    sourceSurface: text('source_surface').notNull().default('discover'),
    queryText: text('query_text'),
    dedupeBucket: text('dedupe_bucket'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [
    index('discovery_events_type_created_idx').on(table.eventType, table.createdAt),
    index('discovery_events_pub_type_idx').on(table.publicationId, table.eventType, table.createdAt),
    index('discovery_events_actor_created_idx').on(table.actorUid, table.createdAt),
    index('discovery_events_dedupe_idx').on(table.dedupeBucket, table.eventType, table.publicationId),
  ],
);

export const discoveryRankingConfigs = pgTable(
  'discovery_ranking_configs',
  {
    id: text('id').primaryKey(),
    name: text('name').notNull().default('Default Discovery & Ranking Weights'),
    recInterestWeight: integer('rec_interest_weight').notNull().default(30),
    recFollowWeight: integer('rec_follow_weight').notNull().default(22),
    recCoEngagementWeight: integer('rec_co_engagement_weight').notNull().default(20),
    recTrendingWeight: integer('rec_trending_weight').notNull().default(18),
    recFreshnessWeight: integer('rec_freshness_weight').notNull().default(10),
    explorationRatioPct: integer('exploration_ratio_pct').notNull().default(25),
    trendCompletionWeight: integer('trend_completion_weight').notNull().default(35),
    trendEngagementWeight: integer('trend_engagement_weight').notNull().default(30),
    trendBookmarkWeight: integer('trend_bookmark_weight').notNull().default(20),
    trendReviewWeight: integer('trend_review_weight').notNull().default(15),
    newVoiceMaxFollowers: integer('new_voice_max_followers').notNull().default(500),
    newVoiceWindowDays: integer('new_voice_window_days').notNull().default(90),
    isActive: boolean('is_active').notNull().default(true),
    updatedByUid: text('updated_by_uid').references(() => users.uid, { onDelete: 'set null' }),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
);

// ============================================================================
// PHASE 5B: READER WALLETS, BOOK TOKENS & IMMUTABLE FINANCIAL LEDGERS
// ============================================================================

export const readerWallets = pgTable(
  'reader_wallets',
  {
    id: text('id').primaryKey(),
    userUid: text('user_uid')
      .notNull()
      .unique()
      .references(() => users.uid, { onDelete: 'cascade' }),
    countryCode: text('country_code').notNull().default('NG'),
    currency: text('currency').notNull().default('NGN'),
    minorUnits: integer('minor_units').notNull().default(2),
    // Materialized balances updated ONLY atomically inside db.transaction with row lock + ledger row
    walletBalanceMinor: integer('wallet_balance_minor').notNull().default(0),
    purchasedTokensBalance: integer('purchased_tokens_balance').notNull().default(0),
    promoTokensBalance: integer('promo_tokens_balance').notNull().default(0),
    purchasedTokenCostAvgMinor: integer('purchased_token_cost_avg_minor').notNull().default(0),
    status: text('status').notNull().default('active'), // 'active' | 'restricted' | 'frozen'
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('reader_wallets_user_uidx').on(table.userUid),
    index('reader_wallets_country_idx').on(table.countryCode, table.currency),
  ],
);

export const walletTopupTransactions = pgTable(
  'wallet_topup_transactions',
  {
    id: text('id').primaryKey(),
    txRef: text('tx_ref').notNull().unique(),
    idempotencyKey: text('idempotency_key').notNull().unique(),
    walletId: text('wallet_id')
      .notNull()
      .references(() => readerWallets.id, { onDelete: 'restrict' }),
    userUid: text('user_uid')
      .notNull()
      .references(() => users.uid, { onDelete: 'restrict' }),
    userEmailSnapshot: text('user_email_snapshot').notNull(),
    providerCode: text('provider_code').notNull().default('paystack'),
    providerTransactionId: text('provider_transaction_id'),
    environment: text('environment').notNull().default('test'),
    isTest: boolean('is_test').notNull().default(true),
    countryCode: text('country_code').notNull(),
    currency: text('currency').notNull(),
    minorUnits: integer('minor_units').notNull().default(2),
    amountMinor: integer('amount_minor').notNull(),
    processingFeeMinor: integer('processing_fee_minor').notNull().default(0),
    paymentMethod: text('payment_method').notNull().default('card'),
    status: text('status').notNull().default('pending'), // 'initiated' | 'pending' | 'successful' | 'failed' | 'cancelled' | 'abandoned' | 'refunded' | 'disputed'
    checkoutUrl: text('checkout_url'),
    verificationSource: text('verification_source'), // 'paystack_api' | 'webhook' | 'test_simulator'
    failureReason: text('failure_reason'),
    rawVerificationPayload: jsonb('raw_verification_payload')
      .$type<Record<string, unknown>>()
      .notNull()
      .default({}),
    verifiedAt: timestamp('verified_at'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('wallet_topups_tx_ref_idx').on(table.txRef),
    index('wallet_topups_user_idx').on(table.userUid, table.createdAt),
    index('wallet_topups_status_idx').on(table.status, table.currency, table.createdAt),
  ],
);

export const walletLedgerEntries = pgTable(
  'wallet_ledger_entries',
  {
    id: text('id').primaryKey(),
    reference: text('reference').notNull().unique(),
    idempotencyKey: text('idempotency_key').notNull().unique(),
    walletId: text('wallet_id')
      .notNull()
      .references(() => readerWallets.id, { onDelete: 'restrict' }),
    userUid: text('user_uid')
      .notNull()
      .references(() => users.uid, { onDelete: 'restrict' }),
    entryType: text('entry_type').notNull(), // 'wallet_created' | 'topup_initiated' | 'topup_credit' | 'topup_failed' | 'token_purchase_debit' | 'token_purchase_refund_credit' | 'topup_reversal_debit' | 'admin_adjustment' | 'book_vault_contribution'
    direction: text('direction').notNull().default('none'), // 'credit' | 'debit' | 'none'
    amountMinor: integer('amount_minor').notNull().default(0), // signed delta
    balanceAfterMinor: integer('balance_after_minor').notNull().default(0),
    currency: text('currency').notNull(),
    minorUnits: integer('minor_units').notNull().default(2),
    status: text('status').notNull().default('completed'), // 'pending' | 'completed' | 'failed' | 'reversed'
    topupTransactionId: text('topup_transaction_id').references(() => walletTopupTransactions.id, {
      onDelete: 'set null',
    }),
    tokenPackageId: text('token_package_id'),
    refundId: text('refund_id'),
    actorUid: text('actor_uid').references(() => users.uid, { onDelete: 'set null' }),
    environment: text('environment').notNull().default('test'),
    isTest: boolean('is_test').notNull().default(true),
    description: text('description').notNull().default(''),
    metadata: jsonb('metadata').$type<Record<string, unknown>>().notNull().default({}),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    completedAt: timestamp('completed_at'),
  },
  (table) => [
    index('wallet_ledger_wallet_idx').on(table.walletId, table.createdAt),
    index('wallet_ledger_user_idx').on(table.userUid, table.createdAt),
    index('wallet_ledger_type_idx').on(table.entryType, table.status, table.createdAt),
  ],
);

export const promoTokenCampaigns = pgTable(
  'promo_token_campaigns',
  {
    id: text('id').primaryKey(),
    code: text('code').notNull().unique(),
    name: text('name').notNull(),
    description: text('description').notNull().default(''),
    countryCode: text('country_code'), // nullable => available across all enabled markets
    bonusTokens: integer('bonus_tokens').notNull().default(0),
    maxRedemptions: integer('max_redemptions'),
    redemptionsCount: integer('redemptions_count').notNull().default(0),
    earnsWriterCash: boolean('earns_writer_cash').notNull().default(false),
    enabled: boolean('enabled').notNull().default(true),
    startsAt: timestamp('starts_at'),
    endsAt: timestamp('ends_at'),
    createdByUid: text('created_by_uid').references(() => users.uid, { onDelete: 'set null' }),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('promo_token_campaigns_code_idx').on(table.code),
    index('promo_token_campaigns_enabled_idx').on(table.enabled, table.countryCode),
  ],
);

export const tokenPackages = pgTable(
  'token_packages',
  {
    id: text('id').primaryKey(),
    countryCode: text('country_code')
      .notNull()
      .references(() => countryPaymentConfigs.countryCode, { onDelete: 'cascade' }),
    currency: text('currency').notNull(),
    minorUnits: integer('minor_units').notNull().default(2),
    name: text('name').notNull(), // e.g., Starter, Reader, Enthusiast, Collector
    description: text('description').notNull().default(''),
    tokenQuantity: integer('token_quantity').notNull(),
    bonusTokens: integer('bonus_tokens').notNull().default(0),
    priceMinor: integer('price_minor').notNull(),
    isPromotional: boolean('is_promotional').notNull().default(false),
    promoCampaignId: text('promo_campaign_id').references(() => promoTokenCampaigns.id, {
      onDelete: 'set null',
    }),
    enabled: boolean('enabled').notNull().default(true),
    sortOrder: integer('sort_order').notNull().default(0),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [
    index('token_packages_country_idx').on(table.countryCode, table.enabled, table.sortOrder),
  ],
);

export const tokenUnlocks = pgTable(
  'token_unlocks',
  {
    id: text('id').primaryKey(),
    reference: text('reference').notNull().unique(),
    idempotencyKey: text('idempotency_key').notNull().unique(),
    buyerUid: text('buyer_uid')
      .notNull()
      .references(() => users.uid, { onDelete: 'restrict' }),
    writerUid: text('writer_uid')
      .notNull()
      .references(() => users.uid, { onDelete: 'restrict' }),
    publicationId: text('publication_id')
      .notNull()
      .references(() => publications.id, { onDelete: 'restrict' }),
    parentBookId: text('parent_book_id'),
    publicationTitleSnapshot: text('publication_title_snapshot').notNull(),
    publicationSlugSnapshot: text('publication_slug_snapshot').notNull(),
    publicationFormatSnapshot: text('publication_format_snapshot').notNull(),
    tokensCharged: integer('tokens_charged').notNull(),
    purchasedTokensUsed: integer('purchased_tokens_used').notNull().default(0),
    promoTokensUsed: integer('promo_tokens_used').notNull().default(0),
    countryCode: text('country_code').notNull(),
    currency: text('currency').notNull(),
    minorUnits: integer('minor_units').notNull().default(2),
    tokenUnitValueMinor: integer('token_unit_value_minor').notNull().default(0),
    attributedGrossMinor: integer('attributed_gross_minor').notNull().default(0),
    platformCommissionBps: integer('platform_commission_bps').notNull().default(1500),
    writerRevenueShareBps: integer('writer_revenue_share_bps').notNull().default(8500),
    platformCommissionMinor: integer('platform_commission_minor').notNull().default(0),
    processingFeeMinor: integer('processing_fee_minor').notNull().default(0),
    taxRateBps: integer('tax_rate_bps').notNull().default(0),
    taxAmountMinor: integer('tax_amount_minor').notNull().default(0),
    writerNetMinor: integer('writer_net_minor').notNull().default(0),
    promoPolicyApplied: text('promo_policy_applied').notNull().default('no_cash_attribution'),
    status: text('status').notNull().default('completed'), // 'completed' | 'refunded' | 'reversed'
    environment: text('environment').notNull().default('test'),
    isTest: boolean('is_test').notNull().default(true),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [
    index('token_unlocks_buyer_idx').on(table.buyerUid, table.createdAt),
    index('token_unlocks_writer_idx').on(table.writerUid, table.createdAt),
    index('token_unlocks_pub_idx').on(table.publicationId, table.status),
  ],
);

export const tokenLedgerEntries = pgTable(
  'token_ledger_entries',
  {
    id: text('id').primaryKey(),
    reference: text('reference').notNull().unique(),
    idempotencyKey: text('idempotency_key').notNull().unique(),
    walletId: text('wallet_id')
      .notNull()
      .references(() => readerWallets.id, { onDelete: 'restrict' }),
    userUid: text('user_uid')
      .notNull()
      .references(() => users.uid, { onDelete: 'restrict' }),
    entryType: text('entry_type').notNull(), // 'token_purchase_credit' | 'promo_token_credit' | 'content_unlock_debit' | 'token_refund_credit' | 'token_reversal_debit' | 'admin_adjustment'
    tokenPool: text('token_pool').notNull().default('purchased'), // 'purchased' | 'promotional' | 'mixed'
    purchasedTokensDelta: integer('purchased_tokens_delta').notNull().default(0),
    promoTokensDelta: integer('promo_tokens_delta').notNull().default(0),
    totalTokensDelta: integer('total_tokens_delta').notNull().default(0),
    purchasedBalanceAfter: integer('purchased_balance_after').notNull().default(0),
    promoBalanceAfter: integer('promo_balance_after').notNull().default(0),
    monetaryValueMinor: integer('monetary_value_minor').notNull().default(0),
    currency: text('currency').notNull(),
    minorUnits: integer('minor_units').notNull().default(2),
    status: text('status').notNull().default('completed'), // 'completed' | 'reversed'
    publicationId: text('publication_id').references(() => publications.id, { onDelete: 'set null' }),
    tokenPackageId: text('token_package_id').references(() => tokenPackages.id, {
      onDelete: 'set null',
    }),
    tokenUnlockId: text('token_unlock_id').references(() => tokenUnlocks.id, {
      onDelete: 'set null',
    }),
    promoCampaignId: text('promo_campaign_id').references(() => promoTokenCampaigns.id, {
      onDelete: 'set null',
    }),
    walletLedgerEntryId: text('wallet_ledger_entry_id').references(() => walletLedgerEntries.id, {
      onDelete: 'set null',
    }),
    refundId: text('refund_id'),
    actorUid: text('actor_uid').references(() => users.uid, { onDelete: 'set null' }),
    environment: text('environment').notNull().default('test'),
    isTest: boolean('is_test').notNull().default(true),
    description: text('description').notNull().default(''),
    metadata: jsonb('metadata').$type<Record<string, unknown>>().notNull().default({}),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [
    index('token_ledger_wallet_idx').on(table.walletId, table.createdAt),
    index('token_ledger_user_idx').on(table.userUid, table.createdAt),
    index('token_ledger_type_idx').on(table.entryType, table.createdAt),
  ],
);

export const walletRefundRequests = pgTable(
  'wallet_refund_requests',
  {
    id: text('id').primaryKey(),
    reference: text('reference').notNull().unique(),
    refundScope: text('refund_scope').notNull(), // 'wallet_topup' | 'token_purchase' | 'token_unlock'
    userUid: text('user_uid')
      .notNull()
      .references(() => users.uid, { onDelete: 'restrict' }),
    walletId: text('wallet_id')
      .notNull()
      .references(() => readerWallets.id, { onDelete: 'restrict' }),
    writerUid: text('writer_uid').references(() => users.uid, { onDelete: 'set null' }),
    topupTransactionId: text('topup_transaction_id').references(() => walletTopupTransactions.id, {
      onDelete: 'set null',
    }),
    tokenLedgerEntryId: text('token_ledger_entry_id').references(() => tokenLedgerEntries.id, {
      onDelete: 'set null',
    }),
    tokenUnlockId: text('token_unlock_id').references(() => tokenUnlocks.id, {
      onDelete: 'set null',
    }),
    currency: text('currency').notNull(),
    minorUnits: integer('minor_units').notNull().default(2),
    amountMinor: integer('amount_minor').notNull().default(0),
    purchasedTokensDelta: integer('purchased_tokens_delta').notNull().default(0),
    promoTokensDelta: integer('promo_tokens_delta').notNull().default(0),
    tokensAlreadySpent: integer('tokens_already_spent').notNull().default(0),
    policyApplied: text('policy_applied').notNull().default('standard_review'),
    reason: text('reason').notNull(),
    status: text('status').notNull().default('requested'), // 'requested' | 'under_review' | 'approved' | 'processed' | 'rejected'
    revokeAccess: boolean('revoke_access').notNull().default(true),
    providerRefundRef: text('provider_refund_ref'),
    requestedByUid: text('requested_by_uid').references(() => users.uid, { onDelete: 'set null' }),
    reviewedByUid: text('reviewed_by_uid').references(() => users.uid, { onDelete: 'set null' }),
    adminNote: text('admin_note'),
    processedAt: timestamp('processed_at'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [
    index('wallet_refunds_user_idx').on(table.userUid, table.createdAt),
    index('wallet_refunds_status_idx').on(table.status, table.createdAt),
  ],
);

// ============================================================================
// RBAC: IMMUTABLE ROLE ASSIGNMENT & ADMINISTRATIVE PERMISSION AUDIT LOG
// ============================================================================

export const roleAuditLogs = pgTable(
  'role_audit_logs',
  {
    id: text('id').primaryKey(),
    targetUid: text('target_uid')
      .notNull()
      .references(() => users.uid, { onDelete: 'cascade' }),
    targetEmail: text('target_email').notNull(),
    previousRole: text('previous_role').notNull(),
    newRole: text('new_role').notNull(),
    actorUid: text('actor_uid').references(() => users.uid, { onDelete: 'set null' }),
    actorEmail: text('actor_email').notNull().default('system'),
    actorRole: text('actor_role').notNull().default('system'),
    reason: text('reason').notNull().default(''),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [
    index('role_audit_target_idx').on(table.targetUid, table.createdAt),
    index('role_audit_created_idx').on(table.createdAt),
  ],
);

// Drizzle ORM Relations
export const usersRelations = relations(users, ({ many, one }) => ({
  publications: many(publications),
  readingLists: many(readingLists),
  comments: many(comments),
  communityPosts: many(communityPosts),
  notificationPreferences: one(notificationPreferences, {
    fields: [users.uid],
    references: [notificationPreferences.userUid],
  }),
}));

export const publicationsRelations = relations(publications, ({ one, many }) => ({
  author: one(users, {
    fields: [publications.authorUid],
    references: [users.uid],
  }),
  comments: many(comments),
}));

export const commentsRelations = relations(comments, ({ one }) => ({
  publication: one(publications, {
    fields: [comments.publicationId],
    references: [publications.id],
  }),
  author: one(users, {
    fields: [comments.authorUid],
    references: [users.uid],
  }),
}));

export const communityPostsRelations = relations(communityPosts, ({ one, many }) => ({
  author: one(users, {
    fields: [communityPosts.authorUid],
    references: [users.uid],
  }),
  linkedPublication: one(publications, {
    fields: [communityPosts.linkedPublicationId],
    references: [publications.id],
  }),
  comments: many(communityPostComments),
}));
