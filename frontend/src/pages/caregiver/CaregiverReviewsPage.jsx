import { useState } from "react";
import { MessageIcon, StarIcon } from "../../components/Icons.jsx";
import { Pagination } from "../../components/Pagination.jsx";
import { CareNote } from "../../components/ui/CareNote.jsx";
import { LoadState } from "../../components/ui/LoadState.jsx";
import { PageHeader } from "../../components/ui/PageHeader.jsx";
import { StatCard } from "../../components/ui/StatCard.jsx";
import { StatusTag } from "../../components/ui/StatusTag.jsx";
import { VisitTime } from "../../components/ui/VisitTime.jsx";
import { useAsync } from "../../hooks/useAsync.js";
import { caregiverFeedbackService } from "../../services/caregiverFeedbackService.js";

const REVIEWS_PER_PAGE = 10;

/**
 * Picks the soft label tint for a rating: 4 and 5 read as good, 3 as worth a
 * look, 1 and 2 as a problem. The label always carries the number as text.
 * @param {number} rating - Stars given, 1 to 5.
 * @returns {"success"|"attention"|"urgent"} Tag tone.
 * @sideEffects None.
 */
function ratingTone(rating) {
  if (rating >= 4) {
    return "success";
  }

  return rating === 3 ? "attention" : "urgent";
}

/**
 * Displays anonymous verified feedback received by an approved caregiver: the
 * average and count as number cards, then each review as a panel. Reviews never name
 * the family, the care recipient or the booking.
 * @returns {import("react").ReactElement} Paginated caregiver reviews page.
 * @sideEffects Loads protected review data when the page or pagination changes.
 */
export function CaregiverReviewsPage() {
  const [page, setPage] = useState(1);
  const reviews = useAsync(
    () => caregiverFeedbackService.listMyCaregiverReviews({ page, limit: REVIEWS_PER_PAGE }),
    [page],
    { isEmpty: (result) => !result?.reviews?.length },
  );
  const summary = reviews.data?.summary;
  const pagination = reviews.data?.pagination;

  return (
    <>
      <PageHeader
        title="Reviews"
        meta="What families said after a completed booking."
      />
      <LoadState
        status={reviews.status}
        error={reviews.error}
        onRetry={reviews.reload}
        errorTitle="Your reviews did not load"
        loadingLabel="Loading reviews"
        empty={{
          title: "No reviews yet",
          body: "When a booking is completed, the family can rate the care. Their review appears here without their name.",
        }}
      >
        {() => (
          <div className="review-page">
            <div className="stats">
              <StatCard
                icon={StarIcon}
                label="Average rating"
                value={summary.averageRating.toFixed(1)}
                note="out of 5"
              />
              <StatCard
                icon={MessageIcon}
                label="Reviews"
                value={String(summary.reviewCount)}
                note="from completed bookings"
              />
            </div>
            <p className="review-privacy">
              Reviews are anonymous. You see the rating and the words, never which family or booking they came from.
            </p>

            <ul className="review-list" aria-label="Reviews">
              {reviews.data.reviews.map((review) => (
                <li className="panel review-item" key={review.id}>
                  <p className="review-item__head">
                    <StatusTag tone={ratingTone(review.rating)} label={`${review.rating} out of 5`} />
                    <VisitTime value={review.createdAt} part="date" className="review-item__date" />
                  </p>
                  {review.feedback ? (
                    <CareNote text={review.feedback} author={review.reviewerLabel} />
                  ) : (
                    <p className="review-item__empty">Rating only. The family did not write anything.</p>
                  )}
                </li>
              ))}
            </ul>

            <Pagination
              page={pagination.page}
              pages={pagination.pages}
              total={pagination.total}
              label="reviews"
              disabled={reviews.refreshing}
              onPageChange={setPage}
            />
          </div>
        )}
      </LoadState>
    </>
  );
}
