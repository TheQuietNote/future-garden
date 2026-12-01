import { useCallback, useEffect, useState } from 'react';
import {
  CheckCircle2,
  Edit3,
  Flag,
  Star,
  ThumbsUp,
  Trash2,
} from 'lucide-react';
import { usePlatform } from '../context/PlatformContext';
import { apiRequest } from '../lib/api';
import { PublicationReviewItem, PublicationReviewsSummary } from '../types/domain';
import { Avatar } from './Avatar';

interface ReviewsSectionProps {
  publicationId: string;
  authorId: string;
  onSummaryChanged?: (averageRating: number | null, reviewsCount: number) => void;
}

const REPORT_REASONS = [
  'Spam or promotional content',
  'Harassment or personal attack',
  'Off-topic or not a genuine review',
  'Spoiler without context or abusive language',
];

function StarRow({
  value,
  interactive = false,
  onChange,
  size = 'sm',
}: {
  value: number;
  interactive?: boolean;
  onChange?: (rating: number) => void;
  size?: 'sm' | 'md';
}) {
  const iconCls = size === 'md' ? 'w-5 h-5' : 'w-3.5 h-3.5';
  return (
    <div className="inline-flex items-center gap-0.5" aria-label={`${value} out of 5 stars`}>
      {[1, 2, 3, 4, 5].map((star) => {
        const filled = star <= value;
        if (!interactive) {
          return (
            <Star
              key={star}
              className={`${iconCls} ${filled ? 'text-apricot-ink' : 'text-border-strong'}`}
              fill={filled ? 'currentColor' : 'none'}
            />
          );
        }
        return (
          <button
            key={star}
            type="button"
            onClick={() => onChange?.(star)}
            aria-label={`Rate ${star} ${star === 1 ? 'star' : 'stars'}`}
            className="p-0.5 cursor-pointer hover:scale-105 transition-transform"
          >
            <Star
              className={`${iconCls} ${filled ? 'text-apricot-ink' : 'text-border-strong'}`}
              fill={filled ? 'currentColor' : 'none'}
            />
          </button>
        );
      })}
    </div>
  );
}

export function ReviewsSection({
  publicationId,
  authorId,
  onSummaryChanged,
}: ReviewsSectionProps) {
  const { currentUser, openWriter, requireSignIn, showToast } = usePlatform();

  const [summary, setSummary] = useState<PublicationReviewsSummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Composer / edit state
  const [isEditingExisting, setIsEditingExisting] = useState(false);
  const [rating, setRating] = useState<number>(5);
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [submitting, setSubmitting] = useState(false);

  // Report state
  const [reportingId, setReportingId] = useState<string | null>(null);
  const [reportReason, setReportReason] = useState(REPORT_REASONS[0]);
  const [reportDetails, setReportDetails] = useState('');
  const [submittingReport, setSubmittingReport] = useState(false);

  const loadReviews = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await apiRequest<PublicationReviewsSummary>(
        `/api/publications/${encodeURIComponent(publicationId)}/reviews`,
      );
      setSummary(data);
      onSummaryChanged?.(data.averageRating, data.reviewsCount);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load reviews.');
    } finally {
      setLoading(false);
    }
  }, [publicationId, onSummaryChanged]);

  useEffect(() => {
    loadReviews();
  }, [loadReviews]);

  const startEditingReview = (review: PublicationReviewItem) => {
    setRating(review.rating);
    setTitle(review.title);
    setBody(review.body);
    setIsEditingExisting(true);
  };

  const handleSubmitReview = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!requireSignIn()) return;
    if (!summary) return;
    setSubmitting(true);
    try {
      if (isEditingExisting && summary.viewerReview) {
        await apiRequest(`/api/reviews/${encodeURIComponent(summary.viewerReview.id)}`, {
          method: 'PATCH',
          body: { rating, title: title.trim(), body: body.trim() },
          requireToken: true,
        });
        setIsEditingExisting(false);
        showToast('Your review was updated');
      } else {
        await apiRequest(`/api/publications/${encodeURIComponent(publicationId)}/reviews`, {
          method: 'POST',
          body: { rating, title: title.trim(), body: body.trim() },
          requireToken: true,
        });
        setTitle('');
        setBody('');
        setRating(5);
        showToast('Review published');
      }
      await loadReviews();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not save review.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleDeleteReview = async (reviewId: string) => {
    try {
      await apiRequest(`/api/reviews/${encodeURIComponent(reviewId)}`, {
        method: 'DELETE',
        requireToken: true,
      });
      setIsEditingExisting(false);
      showToast('Review deleted');
      await loadReviews();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not delete review.');
    }
  };

  const handleToggleHelpful = async (reviewId: string) => {
    if (!requireSignIn()) return;
    try {
      const res = await apiRequest<{ helpful: boolean; helpfulCount: number }>(
        `/api/reviews/${encodeURIComponent(reviewId)}/helpful`,
        { method: 'POST', requireToken: true },
      );
      setSummary((prev) =>
        prev
          ? {
              ...prev,
              reviews: prev.reviews.map((r) =>
                r.id === reviewId
                  ? { ...r, isHelpfulByViewer: res.helpful, helpfulCount: res.helpfulCount }
                  : r,
              ),
            }
          : null,
      );
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not update vote.');
    }
  };

  const handleReportSubmit = async (e: React.FormEvent, reviewId: string) => {
    e.preventDefault();
    if (!requireSignIn()) return;
    setSubmittingReport(true);
    try {
      await apiRequest(`/api/reviews/${encodeURIComponent(reviewId)}/report`, {
        method: 'POST',
        body: { reason: reportReason, details: reportDetails.trim() },
        requireToken: true,
      });
      setReportingId(null);
      setReportDetails('');
      showToast('Review reported for moderation');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not submit report.');
    } finally {
      setSubmittingReport(false);
    }
  };

  const isAuthor = Boolean(currentUser && currentUser.id === authorId);

  return (
    <section
      id="reviews"
      aria-labelledby="reviews-heading"
      className="mt-12 pt-8 border-t border-hairline"
    >
      <div className="flex flex-wrap items-baseline justify-between gap-3">
        <div>
          <h2 id="reviews-heading" className="font-serif text-2xl font-semibold text-ink">
            Reader Reviews &amp; Ratings
          </h2>
          <p className="mt-1 text-xs text-secondary">
            Honest impressions from readers. Ratings are weighted alongside reading completions.
          </p>
        </div>
        {summary && summary.reviewsCount > 0 && (
          <div className="flex items-center gap-2 text-xs text-muted tabular-nums">
            <StarRow value={Math.round(summary.averageRating ?? 0)} />
            <span className="font-mono font-semibold text-ink text-sm">
              {(summary.averageRating ?? 0).toFixed(1)}
            </span>
            <span>
              ({summary.reviewsCount} {summary.reviewsCount === 1 ? 'review' : 'reviews'})
            </span>
          </div>
        )}
      </div>

      {loading && !summary ? (
        <div className="mt-5 h-28 rounded-lg bg-elevated animate-pulse" />
      ) : error ? (
        <p className="mt-4 text-sm text-secondary">{error}</p>
      ) : summary ? (
        <div className="mt-6 space-y-6">
          {/* Rating Distribution Summary */}
          {summary.reviewsCount > 0 && (
            <div className="p-5 rounded-lg bg-card border border-hairline grid grid-cols-1 sm:grid-cols-12 gap-6 items-center">
              <div className="sm:col-span-4 text-center sm:text-left sm:border-r sm:border-hairline sm:pr-5">
                <div className="font-mono text-4xl font-semibold text-ink tabular-nums">
                  {(summary.averageRating ?? 0).toFixed(1)}
                </div>
                <div className="mt-1.5 flex justify-center sm:justify-start">
                  <StarRow value={Math.round(summary.averageRating ?? 0)} />
                </div>
                <div className="mt-2 text-xs text-muted tabular-nums">
                  {summary.reviewsCount} {summary.reviewsCount === 1 ? 'rating' : 'ratings'} ·{' '}
                  {summary.verifiedReviewsCount} verified
                </div>
              </div>
              <div className="sm:col-span-8 space-y-1.5">
                {([5, 4, 3, 2, 1] as const).map((star) => {
                  const count = summary.distribution[star] ?? 0;
                  const pct =
                    summary.reviewsCount > 0
                      ? Math.round((count / summary.reviewsCount) * 100)
                      : 0;
                  return (
                    <div key={star} className="flex items-center gap-3 text-xs tabular-nums">
                      <span className="w-10 text-secondary shrink-0">{star} star</span>
                      <div className="flex-1 h-2 rounded-full bg-elevated overflow-hidden">
                        <div
                          className="h-full bg-apricot-ink/85 rounded-full"
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                      <span className="w-8 text-right text-muted shrink-0">{count}</span>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* Review Composer or Author Notice */}
          {isAuthor ? (
            <div className="p-4 rounded-lg bg-elevated border border-hairline text-xs text-secondary">
              As the writer of this publication, you cannot rate or review your own work or remove
              reader reviews. If a review violates community standards, you may report it for
              moderation.
            </div>
          ) : !currentUser ? (
            <div className="p-5 rounded-lg bg-card border border-hairline flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <p className="text-sm text-secondary">
                Sign in to rate this publication and share a reader review.
              </p>
              <button
                type="button"
                onClick={() => requireSignIn()}
                className="px-4 py-2 rounded-md bg-cta text-cta-fg text-xs font-semibold self-start sm:self-auto cursor-pointer"
              >
                Sign in to review
              </button>
            </div>
          ) : summary.viewerReview && !isEditingExisting ? (
            <div className="p-4 rounded-lg bg-highlight/45 border border-border-strong flex flex-wrap items-center justify-between gap-3">
              <div className="text-xs text-ink">
                You rated this publication{' '}
                <strong className="font-mono">{summary.viewerReview.rating}/5</strong>. You can
                update or remove your review anytime.
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => startEditingReview(summary.viewerReview!)}
                  className="px-3 py-1.5 rounded-md border border-border-strong text-xs font-medium text-ink hover:bg-subtle inline-flex items-center gap-1 cursor-pointer"
                >
                  <Edit3 className="w-3.5 h-3.5" />
                  <span>Edit review</span>
                </button>
                <button
                  type="button"
                  onClick={() => handleDeleteReview(summary.viewerReview!.id)}
                  className="px-3 py-1.5 rounded-md border border-hairline text-xs font-medium text-secondary hover:text-ink inline-flex items-center gap-1 cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>Delete</span>
                </button>
              </div>
            </div>
          ) : (
            <form
              onSubmit={handleSubmitReview}
              className="p-5 rounded-lg bg-card border border-hairline space-y-4"
            >
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="space-y-1">
                  <div className="text-sm font-semibold text-ink">
                    {isEditingExisting ? 'Update your review' : 'Rate & review this publication'}
                  </div>
                  {summary.viewerVerifiedVia && (
                    <div className="inline-flex items-center gap-1 text-xs text-deep-teal dark:text-fresh-mint font-medium">
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      <span>
                        {summary.viewerVerifiedVia === 'purchase'
                          ? 'Verified purchase — your review will carry a Verified Reader badge'
                          : 'Verified reader — you have read through this piece'}
                      </span>
                    </div>
                  )}
                </div>
                <div className="flex items-center gap-2">
                  <StarRow value={rating} interactive onChange={setRating} size="md" />
                  <span className="font-mono text-xs text-secondary tabular-nums">{rating}/5</span>
                </div>
              </div>

              <div>
                <label htmlFor="review-title" className="block text-xs font-medium text-secondary mb-1">
                  Headline (optional)
                </label>
                <input
                  id="review-title"
                  type="text"
                  maxLength={120}
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="Sum up your impression in a line..."
                  className="w-full px-3.5 py-2 rounded-md bg-canvas border border-hairline text-sm text-ink"
                />
              </div>

              <div>
                <label htmlFor="review-body" className="block text-xs font-medium text-secondary mb-1">
                  Written review (optional)
                </label>
                <textarea
                  id="review-body"
                  rows={3}
                  maxLength={2500}
                  value={body}
                  onChange={(e) => setBody(e.target.value)}
                  placeholder="What stood out to you — craft, pacing, ideas, or who should read this?"
                  className="w-full px-3.5 py-2.5 rounded-md bg-canvas border border-hairline text-sm text-ink resize-y"
                />
              </div>

              <div className="flex items-center justify-end gap-2">
                {isEditingExisting && (
                  <button
                    type="button"
                    onClick={() => setIsEditingExisting(false)}
                    className="px-3.5 py-2 text-xs font-medium text-secondary hover:text-ink cursor-pointer"
                  >
                    Cancel
                  </button>
                )}
                <button
                  type="submit"
                  disabled={submitting}
                  className="px-4 py-2 rounded-md bg-cta text-cta-fg text-xs font-semibold hover:opacity-90 disabled:opacity-50 cursor-pointer"
                >
                  {submitting
                    ? 'Saving...'
                    : isEditingExisting
                      ? 'Save changes'
                      : 'Publish review'}
                </button>
              </div>
            </form>
          )}

          {/* Reviews List */}
          {summary.reviews.length === 0 ? (
            <p className="py-4 text-sm text-muted">
              No reader reviews yet. Be the first to share a rating or thoughtful review.
            </p>
          ) : (
            <div className="divide-y divide-hairline border-t border-hairline">
              {summary.reviews.map((rev) => (
                <article key={rev.id} className="py-5 space-y-2.5">
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <button
                        type="button"
                        onClick={() => rev.reviewer && openWriter(rev.reviewer.handle)}
                        className="shrink-0 cursor-pointer"
                      >
                        <Avatar user={rev.reviewer} size="sm" />
                      </button>
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs">
                          <button
                            type="button"
                            onClick={() => rev.reviewer && openWriter(rev.reviewer.handle)}
                            className="font-semibold text-ink hover:text-secondary cursor-pointer"
                          >
                            {rev.reviewer?.displayName ?? 'Reader'}
                          </button>
                          {rev.isVerifiedReader && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span className="inline-flex items-center gap-1 text-deep-teal dark:text-fresh-mint font-medium">
                                <CheckCircle2 className="w-3 h-3" />
                                <span>
                                  {rev.verifiedVia === 'purchase'
                                    ? 'Verified purchase'
                                    : 'Verified reader'}
                                </span>
                              </span>
                            </>
                          )}
                          <span aria-hidden="true">·</span>
                          <span className="text-muted">
                            {rev.createdAt}
                            {rev.isEdited ? ' (edited)' : ''}
                          </span>
                        </div>
                        <div className="mt-1">
                          <StarRow value={rev.rating} />
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                      {rev.canEdit && (
                        <button
                          type="button"
                          onClick={() => startEditingReview(rev)}
                          className="p-1.5 text-muted hover:text-ink cursor-pointer"
                          aria-label="Edit your review"
                        >
                          <Edit3 className="w-3.5 h-3.5" />
                        </button>
                      )}
                      {rev.canDelete && (
                        <button
                          type="button"
                          onClick={() => handleDeleteReview(rev.id)}
                          className="p-1.5 text-muted hover:text-ink cursor-pointer"
                          aria-label="Delete review"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  </div>

                  {rev.title && (
                    <h3 className="font-serif text-base font-semibold text-ink">{rev.title}</h3>
                  )}
                  {rev.body && (
                    <p className="text-sm leading-relaxed text-body whitespace-pre-line">
                      {rev.body}
                    </p>
                  )}

                  <div className="pt-1 flex flex-wrap items-center gap-4 text-xs text-muted">
                    <button
                      type="button"
                      onClick={() => handleToggleHelpful(rev.id)}
                      className={`inline-flex items-center gap-1.5 transition-colors cursor-pointer tabular-nums ${
                        rev.isHelpfulByViewer ? 'text-violet-ink font-semibold' : 'hover:text-ink'
                      }`}
                    >
                      <ThumbsUp
                        className="w-3.5 h-3.5"
                        fill={rev.isHelpfulByViewer ? 'currentColor' : 'none'}
                      />
                      <span>Helpful ({rev.helpfulCount})</span>
                    </button>

                    {currentUser && currentUser.id !== rev.reviewerId && (
                      <button
                        type="button"
                        onClick={() => {
                          setReportingId(reportingId === rev.id ? null : rev.id);
                          setReportReason(REPORT_REASONS[0]);
                          setReportDetails('');
                        }}
                        className="inline-flex items-center gap-1 hover:text-ink cursor-pointer"
                      >
                        <Flag className="w-3 h-3" />
                        <span>Report</span>
                      </button>
                    )}
                  </div>

                  {reportingId === rev.id && (
                    <form
                      onSubmit={(e) => handleReportSubmit(e, rev.id)}
                      className="mt-3 p-4 rounded-lg bg-elevated border border-hairline space-y-3"
                    >
                      <div className="text-xs font-semibold text-ink">Report this review</div>
                      <select
                        value={reportReason}
                        onChange={(e) => setReportReason(e.target.value)}
                        className="w-full px-3 py-2 rounded-md bg-canvas border border-hairline text-xs text-ink"
                      >
                        {REPORT_REASONS.map((r) => (
                          <option key={r} value={r}>
                            {r}
                          </option>
                        ))}
                      </select>
                      <textarea
                        rows={2}
                        value={reportDetails}
                        onChange={(e) => setReportDetails(e.target.value)}
                        placeholder="Optional details for platform moderators..."
                        className="w-full px-3 py-2 rounded-md bg-canvas border border-hairline text-xs text-ink"
                      />
                      <div className="flex items-center justify-end gap-2">
                        <button
                          type="button"
                          onClick={() => setReportingId(null)}
                          className="px-3 py-1.5 text-xs text-secondary hover:text-ink cursor-pointer"
                        >
                          Cancel
                        </button>
                        <button
                          type="submit"
                          disabled={submittingReport}
                          className="px-3.5 py-1.5 rounded-md bg-cta text-cta-fg text-xs font-semibold cursor-pointer disabled:opacity-50"
                        >
                          {submittingReport ? 'Reporting...' : 'Submit report'}
                        </button>
                      </div>
                    </form>
                  )}
                </article>
              ))}
            </div>
          )}
        </div>
      ) : null}
    </section>
  );
}
