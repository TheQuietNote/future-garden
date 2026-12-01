import { Bookmark, Heart, MessageCircle, Star } from 'lucide-react';
import { usePlatform } from '../context/PlatformContext';
import { Publication, PublicationFormat } from '../types/domain';
import { Avatar } from './Avatar';
import { CoverVisual } from './CoverVisual';

const FORMAT_NAME: Record<PublicationFormat, string> = {
  essay: 'Essay',
  article: 'Article',
  blog: 'Blog',
  book: 'Book',
  series: 'Series',
  chapter: 'Chapter',
  poetry: 'Poetry',
  post: 'Post',
};

interface PublicationCardProps {
  publication: Publication;
  variant?: 'lead' | 'feature' | 'stream';
  progressPercent?: number;
  onUpdated?: () => void;
  onOpenPublication?: (pub: Publication) => void;
}

export function PublicationCard({
  publication,
  variant = 'stream',
  progressPercent,
  onUpdated,
  onOpenPublication,
}: PublicationCardProps) {
  const {
    writers,
    openPublication,
    openWriter,
    bookmarkedIds,
    toggleLike,
    toggleBookmark,
  } = usePlatform();

  const author =
    publication.author ?? writers.find((w) => w.id === publication.authorId);
  const isLiked = Boolean(publication.isLiked);
  const isBookmarked =
    Boolean(publication.isBookmarked) || bookmarkedIds.includes(publication.id);

  const handleOpen = () => {
    if (onOpenPublication) {
      onOpenPublication(publication);
    } else {
      openPublication(publication.slug);
    }
  };

  const handleLike = async () => {
    const res = await toggleLike(publication.id);
    if (res && onUpdated) onUpdated();
  };

  const handleBookmark = async () => {
    const res = await toggleBookmark(publication.id);
    if (res !== null && onUpdated) onUpdated();
  };

  const hasRating =
    typeof publication.averageRating === 'number' && (publication.reviewsCount ?? 0) > 0;

  const tokenLabel =
    publication.tokenPrice && publication.tokenPrice > 0
      ? `${publication.tokenPrice} Book ${publication.tokenPrice === 1 ? 'Token' : 'Tokens'}`
      : publication.priceLabel || 'Paid';

  const paidBadgeLabel =
    publication.accessTier === 'paid'
      ? publication.hasAccess && !publication.isLocked
        ? publication.purchasedAt
          ? 'Unlocked'
          : tokenLabel
        : tokenLabel
      : 'Free';

  const metaParts = [
    FORMAT_NAME[publication.format] ?? 'Essay',
    publication.bookState
      ? publication.bookState === 'ongoing'
        ? 'Ongoing series'
        : 'Completed edition'
      : publication.genres[0],
    `${publication.readTimeMinutes} min read`,
    paidBadgeLabel,
  ].filter(Boolean);

  if (variant === 'lead') {
    return (
      <article className="group grid grid-cols-1 lg:grid-cols-12 gap-6 lg:gap-8 items-stretch pb-8 border-b border-hairline">
        <div
          onClick={handleOpen}
          className="lg:col-span-7 cursor-pointer overflow-hidden rounded-lg border border-hairline"
        >
          <CoverVisual
            src={publication.coverImage}
            title={publication.title}
            authorName={author?.displayName}
            format={publication.format}
            theme={publication.coverTheme}
            aspect="wide"
            className="h-full w-full min-h-[220px]"
          />
        </div>

        <div className="lg:col-span-5 flex flex-col justify-between py-1">
          <div>
            <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs font-medium text-secondary">
              <span className="text-violet-ink">
                {publication.isEditorPick ? "Editor's Pick" : 'Featured'}
              </span>
              <span aria-hidden="true">·</span>
              {metaParts.map((part, idx) => (
                <span key={`${part}-${idx}`} className="inline-flex items-center gap-2">
                  <span>{part}</span>
                  {idx < metaParts.length - 1 && <span aria-hidden="true">·</span>}
                </span>
              ))}
              {hasRating && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="inline-flex items-center gap-1 text-ink tabular-nums">
                    <Star className="w-3 h-3 text-apricot-ink" fill="currentColor" />
                    <span>{publication.averageRating!.toFixed(1)}</span>
                    <span className="text-muted">({publication.reviewsCount})</span>
                  </span>
                </>
              )}
            </div>

            <button
              type="button"
              onClick={handleOpen}
              className="mt-3 text-left block w-full cursor-pointer"
            >
              <h2 className="font-serif text-2xl sm:text-[30px] font-semibold leading-[1.18] tracking-tight text-ink group-hover:text-secondary transition-colors">
                {publication.title}
              </h2>
            </button>

            <p className="mt-3 text-[15px] leading-relaxed text-body line-clamp-3">
              {publication.subtitle ?? publication.excerpt}
            </p>

            {publication.recommendationReason && (
              <p className="mt-2.5 text-xs text-muted">{publication.recommendationReason}</p>
            )}
          </div>

          <div className="mt-6 pt-4 border-t border-hairline flex items-center justify-between gap-4">
            {author && (
              <button
                type="button"
                onClick={() => openWriter(author.handle)}
                className="inline-flex items-center gap-2.5 text-left hover:opacity-80 transition-opacity cursor-pointer min-w-0"
              >
                <Avatar user={author} size="sm" />
                <div className="min-w-0">
                  <div className="text-sm font-medium text-ink truncate">
                    {author.displayName}
                  </div>
                  <div className="text-xs text-muted truncate">
                    {publication.publishedAt}
                  </div>
                </div>
              </button>
            )}

            <div className="flex items-center gap-1 shrink-0">
              <button
                type="button"
                onClick={handleOpen}
                className="px-4 py-2 rounded-md bg-cta text-cta-fg text-xs font-semibold hover:opacity-90 transition-opacity whitespace-nowrap shrink-0 cursor-pointer"
              >
                Read now
              </button>
              <button
                type="button"
                onClick={handleBookmark}
                aria-label={isBookmarked ? 'Remove bookmark' : 'Save to library'}
                className={`min-h-[38px] min-w-[38px] inline-flex items-center justify-center rounded-md border transition-colors cursor-pointer ${
                  isBookmarked
                    ? 'border-ink bg-highlight text-ink'
                    : 'border-hairline text-secondary hover:border-border-strong hover:text-ink'
                }`}
              >
                <Bookmark className="w-4 h-4" fill={isBookmarked ? 'currentColor' : 'none'} />
              </button>
            </div>
          </div>
        </div>
      </article>
    );
  }

  if (variant === 'feature') {
    return (
      <article className="group flex flex-col justify-between bg-card border border-hairline rounded-lg overflow-hidden transition-colors hover:border-border-strong">
        <div
          onClick={handleOpen}
          className="cursor-pointer overflow-hidden border-b border-hairline"
        >
          <CoverVisual
            src={publication.coverImage}
            title={publication.title}
            authorName={author?.displayName}
            format={publication.format}
            theme={publication.coverTheme}
            aspect={
              publication.format === 'book' ||
              publication.format === 'series' ||
              publication.format === 'poetry'
                ? 'portrait'
                : 'landscape'
            }
            className="w-full max-h-[250px]"
          />
        </div>

        <div className="p-5 flex-1 flex flex-col justify-between">
          <div>
            <div className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-xs text-muted">
              {publication.isEditorPick && (
                <>
                  <span className="font-medium text-violet-ink">Editor&apos;s Pick</span>
                  <span aria-hidden="true">·</span>
                </>
              )}
              <span className="font-medium text-secondary">
                {FORMAT_NAME[publication.format] ?? 'Essay'}
              </span>
              <span aria-hidden="true">·</span>
              <span>{publication.readTimeMinutes} min</span>
              {hasRating && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="inline-flex items-center gap-0.5 text-ink tabular-nums">
                    <Star className="w-3 h-3 text-apricot-ink" fill="currentColor" />
                    <span>{publication.averageRating!.toFixed(1)}</span>
                  </span>
                </>
              )}
              {publication.accessTier === 'paid' && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="text-apricot-ink font-semibold font-mono tabular-nums">
                    {paidBadgeLabel}
                  </span>
                </>
              )}
            </div>

            <button
              type="button"
              onClick={handleOpen}
              className="mt-2 text-left block w-full cursor-pointer"
            >
              <h3 className="font-serif text-lg font-semibold leading-snug text-ink group-hover:text-secondary transition-colors line-clamp-2">
                {publication.title}
              </h3>
            </button>

            <p className="mt-2 text-sm text-body/85 leading-relaxed line-clamp-2">
              {publication.excerpt}
            </p>

            {publication.recommendationReason && (
              <p className="mt-2 text-[11px] text-muted line-clamp-1">
                {publication.recommendationReason}
              </p>
            )}
          </div>

          <div className="mt-4 pt-3 border-t border-hairline flex items-center justify-between gap-2">
            {author && (
              <button
                type="button"
                onClick={() => openWriter(author.handle)}
                className="inline-flex items-center gap-2 text-xs font-medium text-secondary hover:text-ink transition-colors truncate cursor-pointer"
              >
                <Avatar user={author} size="xs" />
                <span className="truncate">{author.displayName}</span>
              </button>
            )}

            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={handleLike}
                aria-label="Appreciate publication"
                className={`inline-flex items-center gap-1 text-xs tabular-nums transition-colors cursor-pointer ${
                  isLiked ? 'text-violet-ink font-semibold' : 'text-muted hover:text-ink'
                }`}
              >
                <Heart className="w-3.5 h-3.5" fill={isLiked ? 'currentColor' : 'none'} />
                <span>{publication.likesCount}</span>
              </button>
              <button
                type="button"
                onClick={handleBookmark}
                aria-label="Save to library"
                className={`p-1 transition-colors cursor-pointer ${
                  isBookmarked ? 'text-ink' : 'text-muted hover:text-ink'
                }`}
              >
                <Bookmark className="w-3.5 h-3.5" fill={isBookmarked ? 'currentColor' : 'none'} />
              </button>
            </div>
          </div>
        </div>
      </article>
    );
  }

  return (
    <article className="group py-6 border-b border-hairline flex flex-col sm:flex-row gap-5 items-start justify-between">
      <div className="flex-1 min-w-0">
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted">
          {author && (
            <button
              type="button"
              onClick={() => openWriter(author.handle)}
              className="inline-flex items-center gap-2 font-medium text-ink hover:text-secondary transition-colors cursor-pointer"
            >
              <Avatar user={author} size="xs" />
              <span>{author.displayName}</span>
            </button>
          )}
          <span aria-hidden="true">·</span>
          <span>{publication.publishedAt}</span>
          <span aria-hidden="true">·</span>
          <span className="text-secondary font-medium">
            {FORMAT_NAME[publication.format] ?? 'Essay'}
          </span>
          {publication.genres[0] && (
            <>
              <span aria-hidden="true">·</span>
              <span>{publication.genres[0]}</span>
            </>
          )}
          {publication.isEditorPick && (
            <>
              <span aria-hidden="true">·</span>
              <span className="text-violet-ink font-medium">Editor&apos;s Pick</span>
            </>
          )}
          {publication.accessTier === 'paid' && (
            <>
              <span aria-hidden="true">·</span>
              <span className="text-apricot-ink font-semibold font-mono tabular-nums">
                {paidBadgeLabel}
              </span>
            </>
          )}
        </div>

        <button
          type="button"
          onClick={handleOpen}
          className="mt-2.5 text-left block w-full cursor-pointer"
        >
          <h3 className="font-serif text-xl font-semibold leading-snug text-ink group-hover:text-secondary transition-colors">
            {publication.title}
          </h3>
          <p className="mt-1.5 text-sm leading-relaxed text-body/90 line-clamp-2">
            {publication.subtitle ?? publication.excerpt}
          </p>
        </button>

        {publication.recommendationReason && (
          <p className="mt-2 text-xs text-muted">{publication.recommendationReason}</p>
        )}

        {typeof progressPercent === 'number' && (
          <div className="mt-3 max-w-xs">
            <div className="flex items-center justify-between text-xs text-muted mb-1 tabular-nums">
              <span>{progressPercent >= 100 ? 'Finished reading' : 'Reading progress'}</span>
              <span>{progressPercent}%</span>
            </div>
            <div className="h-1.5 w-full bg-subtle rounded-full overflow-hidden">
              <div
                className="h-full bg-deep-teal dark:bg-fresh-mint rounded-full transition-all"
                style={{ width: `${progressPercent}%` }}
              />
            </div>
          </div>
        )}

        <div className="mt-4 flex flex-wrap items-center gap-4 text-xs text-muted">
          <span className="tabular-nums">{publication.readTimeMinutes} min read</span>
          {hasRating && (
            <>
              <span aria-hidden="true">·</span>
              <button
                type="button"
                onClick={handleOpen}
                className="inline-flex items-center gap-1 text-ink tabular-nums hover:text-secondary cursor-pointer"
                aria-label={`Rated ${publication.averageRating!.toFixed(1)} out of 5 from ${publication.reviewsCount} reviews`}
              >
                <Star className="w-3.5 h-3.5 text-apricot-ink" fill="currentColor" />
                <span className="font-medium">{publication.averageRating!.toFixed(1)}</span>
                <span className="text-muted">({publication.reviewsCount})</span>
              </button>
            </>
          )}
          <span aria-hidden="true">·</span>
          <button
            type="button"
            onClick={handleLike}
            className={`inline-flex items-center gap-1.5 tabular-nums transition-colors cursor-pointer ${
              isLiked ? 'text-violet-ink font-semibold' : 'hover:text-ink'
            }`}
          >
            <Heart className="w-3.5 h-3.5" fill={isLiked ? 'currentColor' : 'none'} />
            <span>{publication.likesCount}</span>
          </button>
          <button
            type="button"
            onClick={handleOpen}
            className="inline-flex items-center gap-1.5 tabular-nums hover:text-ink transition-colors cursor-pointer"
          >
            <MessageCircle className="w-3.5 h-3.5" />
            <span>{publication.commentsCount}</span>
          </button>
          <button
            type="button"
            onClick={handleBookmark}
            className={`inline-flex items-center gap-1.5 transition-colors cursor-pointer ${
              isBookmarked ? 'text-ink font-medium' : 'hover:text-ink'
            }`}
          >
            <Bookmark className="w-3.5 h-3.5" fill={isBookmarked ? 'currentColor' : 'none'} />
            <span>{isBookmarked ? 'Saved' : 'Save'}</span>
          </button>
        </div>
      </div>

      <button
        type="button"
        onClick={handleOpen}
        className="w-full sm:w-36 md:w-40 shrink-0 overflow-hidden rounded-md border border-hairline cursor-pointer"
        aria-label={`Read ${publication.title}`}
      >
        <CoverVisual
          src={publication.coverImage}
          title={publication.title}
          authorName={author?.displayName}
          format={publication.format}
          theme={publication.coverTheme}
          aspect="landscape"
          className="w-full"
        />
      </button>
    </article>
  );
}
