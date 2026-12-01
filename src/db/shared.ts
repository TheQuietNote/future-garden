import { inArray, sql } from 'drizzle-orm';
import { db } from './index.ts';
import { follows, users } from './schema.ts';
import { normalizeUserRole } from '../types/domain.ts';
import type { CoverTheme, UserProfile } from '../types/domain.ts';

export const VALID_THEMES = new Set<CoverTheme>(['teal', 'mint', 'violet', 'apricot', 'forest']);

export class AppError extends Error {
  statusCode: number;
  constructor(statusCode: number, message: string) {
    super(message);
    this.statusCode = statusCode;
  }
}

export function formatDateLabel(date: Date | string | null | undefined): string {
  if (!date) return 'Draft';
  const d = date instanceof Date ? date : new Date(date);
  if (Number.isNaN(d.getTime())) return 'Recent';
  return d.toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
}

export function formatRelativeTime(date: Date | string): string {
  const d = date instanceof Date ? date : new Date(date);
  const diffMs = Date.now() - d.getTime();
  const mins = Math.floor(diffMs / 60000);
  if (mins < 1) return 'Just now';
  if (mins < 60) return `${mins}m ago`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.floor(hours / 24);
  if (days < 7) return `${days}d ago`;
  return formatDateLabel(d);
}

export function sanitizeSafeUrl(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  if (trimmed.startsWith('/api/media/') || trimmed.startsWith('/src/assets/')) {
    return trimmed;
  }
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return parsed.toString();
    }
    return null;
  } catch {
    return null;
  }
}

export async function getFollowCounts(uids: string[]): Promise<{
  followers: Map<string, number>;
  following: Map<string, number>;
}> {
  const followers = new Map<string, number>();
  const following = new Map<string, number>();
  if (uids.length === 0) return { followers, following };

  const [followerRows, followingRows] = await Promise.all([
    db
      .select({
        uid: follows.followingUid,
        count: sql<number>`count(*)::int`,
      })
      .from(follows)
      .where(inArray(follows.followingUid, uids))
      .groupBy(follows.followingUid),
    db
      .select({
        uid: follows.followerUid,
        count: sql<number>`count(*)::int`,
      })
      .from(follows)
      .where(inArray(follows.followerUid, uids))
      .groupBy(follows.followerUid),
  ]);

  for (const r of followerRows) followers.set(r.uid, r.count);
  for (const r of followingRows) following.set(r.uid, r.count);
  return { followers, following };
}

export function mapUserRow(
  row: typeof users.$inferSelect,
  viewerUid: string | undefined,
  followersCount: number,
  followingCount: number,
): UserProfile {
  const isOwner = Boolean(viewerUid && viewerUid === row.uid);
  return {
    id: row.uid,
    handle: row.handle,
    displayName: row.displayName,
    ...(isOwner
      ? {
          email: row.email,
          emailVerified: row.emailVerified,
          profileVisibility: (row.profileVisibility === 'members' ? 'members' : 'public') as
            | 'public'
            | 'members',
          showReadingActivity: row.showReadingActivity,
          showCommunityActivity: row.showCommunityActivity,
          showFollowersList: row.showFollowersList,
          showPublicReviews: row.showPublicReviews,
          allowComments: row.allowComments,
          followedTopics: row.followedTopics ?? [],
          onboardingCompleted: row.onboardingCompleted,
          onboardingStep: row.onboardingStep,
          onboardingIntent:
            row.onboardingIntent === 'reading' ||
            row.onboardingIntent === 'writing' ||
            row.onboardingIntent === 'both'
              ? row.onboardingIntent
              : null,
          preferredWorkspace: (row.preferredWorkspace === 'writer' ? 'writer' : 'reader') as
            | 'reader'
            | 'writer',
          lastWorkspace: (row.lastWorkspace === 'writer' ? 'writer' : 'reader') as
            | 'reader'
            | 'writer',
          role: normalizeUserRole(row.role),
        }
      : {
          showReadingActivity: row.showReadingActivity,
          showCommunityActivity: row.showCommunityActivity,
          showFollowersList: row.showFollowersList,
          showPublicReviews: row.showPublicReviews,
          allowComments: row.allowComments,
        }),
    location: row.location,
    bio: row.bio,
    avatarUrl: row.avatarUrl,
    coverImageUrl: row.coverImageUrl,
    avatarTone: (VALID_THEMES.has(row.avatarTone as CoverTheme)
      ? row.avatarTone
      : 'teal') as CoverTheme,
    bannerTone: (VALID_THEMES.has(row.bannerTone as CoverTheme)
      ? row.bannerTone
      : 'mint') as CoverTheme,
    genres: row.genres ?? [],
    credits: row.credits ?? [],
    externalLinks: row.externalLinks ?? [],
    featuredPublicationIds: row.featuredPublicationIds ?? [],
    readingInterests: row.readingInterests ?? [],
    followersCount,
    followingCount,
    joinedDate: row.createdAt.toLocaleDateString('en-US', { month: 'long', year: 'numeric' }),
    isEmergingVoice: row.isEmergingVoice,
    isFeaturedWriter: row.isFeaturedWriter,
    isCurrentUser: isOwner,
  };
}
