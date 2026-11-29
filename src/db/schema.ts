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
    allowComments: boolean('allow_comments').notNull().default(true),
    isEmergingVoice: boolean('is_emerging_voice').notNull().default(false),
    role: text('role').notNull().default('user'),
    onboardingCompleted: boolean('onboarding_completed').notNull().default(false),
    onboardingStep: integer('onboarding_step').notNull().default(1),
    onboardingIntent: text('onboarding_intent'),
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
    isLeadFeature: boolean('is_lead_feature').notNull().default(false),
    publishedAt: timestamp('published_at'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [
    index('publications_author_status_idx').on(table.authorUid, table.status),
    index('publications_status_published_idx').on(table.status, table.publishedAt),
    index('publications_parent_book_idx').on(table.parentBookId, table.chapterNumber),
    index('publications_format_idx').on(table.format),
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
    isPublic: boolean('is_public').notNull().default(true),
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
    code: text('code').notNull().unique(), // e.g., 'flutterwave'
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
    providerCode: text('provider_code').notNull().default('flutterwave'),
    enabled: boolean('enabled').notNull().default(true),
    paymentMethods: jsonb('payment_methods').$type<string[]>().notNull().default([]),
    payoutMethods: jsonb('payout_methods').$type<string[]>().notNull().default([]),
    minTransactionMinor: integer('min_transaction_minor').notNull().default(10000),
    maxTransactionMinor: integer('max_transaction_minor').notNull().default(50000000),
    minPayoutMinor: integer('min_payout_minor').notNull().default(500000),
    settlementSchedule: text('settlement_schedule').notNull().default('T+2 business days (manual writer review)'),
    estimatedProcessingFeeBps: integer('estimated_processing_fee_bps').notNull().default(140),
    processingFeeFixedMinor: integer('processing_fee_fixed_minor').notNull().default(0),
    taxRateBps: integer('tax_rate_bps').notNull().default(0),
    payoutsEnabled: boolean('payouts_enabled').notNull().default(true),
    notes: text('notes').notNull().default(''),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [index('country_payment_configs_currency_idx').on(table.currency)],
);

export const commissionSettings = pgTable(
  'commission_settings',
  {
    id: text('id').primaryKey(),
    name: text('name').notNull().default('Standard Writer Revenue Share'),
    platformCommissionBps: integer('platform_commission_bps').notNull().default(1500), // 15.00%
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
    providerCode: text('provider_code').notNull().default('flutterwave'),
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
    verificationSource: text('verification_source'), // 'flutterwave_api' | 'webhook' | 'test_simulator'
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
    providerCode: text('provider_code').notNull().default('flutterwave'),
    providerTransactionId: text('provider_transaction_id'),
    verificationSource: text('verification_source').notNull(), // 'flutterwave_api' | 'webhook' | 'test_simulator'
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
      .notNull()
      .unique()
      .references(() => purchases.id, { onDelete: 'restrict' }),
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
    publicationId: text('publication_id').references(() => publications.id, { onDelete: 'set null' }),
    payoutRequestId: text('payout_request_id'),
    refundId: text('refund_id'),
    entryType: text('entry_type').notNull(), // 'sale_credit' | 'refund_debit' | 'dispute_hold' | 'payout_debit' | 'adjustment'
    idempotencyKey: text('idempotency_key').notNull().unique(),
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
    providerCode: text('provider_code').notNull().default('flutterwave'),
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
