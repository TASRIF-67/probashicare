import { useEffect, useId, useState } from "react";
import { Button } from "../Button.jsx";
import { Modal } from "../Modal.jsx";
import { Textarea } from "../Textarea.jsx";
import { CareNote } from "../ui/CareNote.jsx";
import { ChoiceChips } from "../ui/ChoiceChips.jsx";
import { ConfirmDialog } from "../ui/ConfirmDialog.jsx";
import { StatusTag } from "../ui/StatusTag.jsx";
import { VisitTime } from "../ui/VisitTime.jsx";
import { useToast } from "../../context/ToastContext.jsx";
import { formatViewerDate } from "../../lib/format.js";
import { caregiverFeedbackService } from "../../services/caregiverFeedbackService.js";
import { apiMessage } from "./apiMessage.js";
import { RatingStars } from "./RatingStars.jsx";
import { serviceLabel } from "./bookingFormat.js";
import { personName } from "../../lib/personName.js";

const COMPLAINT_CATEGORIES = [
  {
    value: "care-quality",
    label: "Care quality",
  },
  {
    value: "attendance",
    label: "Attendance",
  },
  {
    value: "communication",
    label: "Communication",
  },
  {
    value: "conduct",
    label: "Conduct",
  },
  {
    value: "payment",
    label: "Payment",
  },
  {
    value: "safety",
    label: "Safety",
  },
  {
    value: "other",
    label: "Other",
  },
];
const RATING_OPTIONS = [
  { value: "1", label: "1 · Poor" },
  { value: "2", label: "2 · Fair" },
  { value: "3", label: "3 · Good" },
  { value: "4", label: "4 · Very good" },
  { value: "5", label: "5 · Excellent" },
];
const MODE_OPTIONS = [
  { value: "review", label: "Review" },
  { value: "complaint", label: "Private complaint" },
];
const MIN_COMPLAINT_LENGTH = 20;

/**
 * Returns the label of a stored complaint category.
 * @param {string} value - Stored category value.
 * @returns {string} Readable label.
 * @sideEffects None.
 */
function categoryLabel(value) {
  return COMPLAINT_CATEGORIES.find((option) => option.value === value)?.label || serviceLabel(value);
}

/**
 * Renders a completed-booking review or private complaint dialog.
 * @param {{booking: object|null, initialMode?: "review"|"complaint", onClose: () => void, onSaved: (result: object) => Promise<void>|void}} props - Selected booking and result handlers.
 * @returns {import("react").ReactElement|null} Feedback dialog for a selected booking.
 * @sideEffects Submits review or complaint APIs and displays toast feedback.
 */
export function CaregiverFeedbackModal({
  booking,
  initialMode = "review",
  onClose,
  onSaved,
}) {
  const { showToast } = useToast();
  const formId = useId();
  const [mode, setMode] = useState(initialMode);
  const [rating, setRating] = useState(0);
  const [feedback, setFeedback] = useState("");
  const [category, setCategory] = useState("");
  const [description, setDescription] = useState("");
  const [error, setError] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isConfirmingReview, setIsConfirmingReview] = useState(false);

  useEffect(() => {
    setMode(initialMode);
    setRating(0);
    setFeedback("");
    setCategory("");
    setDescription("");
    setError("");
    setIsSubmitting(false);
    setIsConfirmingReview(false);
  }, [booking?._id, initialMode]);

  if (!booking) {
    return null;
  }

  const caregiverName = booking.caregiver?.name || "Caregiver";
  const hasReview = Boolean(booking.review);
  const hasComplaint = Boolean(booking.complaint);
  const isReviewForm = mode === "review" && !hasReview;
  const isComplaintForm = mode === "complaint" && !hasComplaint;
  const trimmedDescription = description.trim();
  const isDirty = !isSubmitting && (
    (!hasReview && (rating > 0 || feedback.trim() !== ""))
    || (!hasComplaint && (category !== "" || trimmedDescription !== ""))
  );
  let title = "Rate the care from " + caregiverName;

  if (mode === "complaint") {
    title = hasComplaint ? "Your complaint" : "Report a concern privately";
  } else if (hasReview) {
    title = "Your review of " + caregiverName;
  }

  /**
   * Selects a rating.
   * @param {number} value - Rating from 1 to 5 chosen by the family.
   * @returns {void}
   * @sideEffects Updates local form state and clears feedback errors.
   */
  function chooseRating(value) {
    setRating(value);
    setError("");
  }

  /**
   * Switches between the review and the private complaint in the same dialog;
   * what was typed in either is kept.
   * @param {"review"|"complaint"} value - Section to show.
   * @returns {void}
   * @sideEffects Changes local dialog mode.
   */
  function showMode(value) {
    setMode(value);
    setError("");
  }

  /**
   * Checks the rating, then asks for confirmation: a review cannot be changed.
   * @param {import("react").FormEvent<HTMLFormElement>} event - Review form submission.
   * @returns {void}
   * @sideEffects Prevents navigation; opens the confirmation or shows the error.
   */
  function requestReview(event) {
    event.preventDefault();

    if (rating < 1 || rating > 5) {
      setError("Choose a rating from 1 to 5.");
      return;
    }

    setError("");
    setIsConfirmingReview(true);
  }

  /**
   * Submits a verified review for the selected completed booking.
   * @returns {Promise<void>}
   * @sideEffects Calls the API, refreshes parent data, and shows a toast.
   */
  async function submitReview() {
    if (rating < 1 || rating > 5) {
      setError("Choose a rating from 1 to 5.");
      return;
    }

    setIsSubmitting(true);
    setError("");

    try {
      const result = await caregiverFeedbackService.submitReview(
        booking._id,
        {
          rating,
          feedback,
        },
      );
      showToast(result.message, "success");
      setIsConfirmingReview(false);
      await onSaved(result);
    } catch (requestError) {
      setError(apiMessage(requestError));
      setIsConfirmingReview(false);
      setIsSubmitting(false);
    }
  }

  /**
   * Submits a private complaint for administrator investigation.
   * @param {import("react").FormEvent<HTMLFormElement>} event - Complaint form submission.
   * @returns {Promise<void>}
   * @sideEffects Prevents navigation, calls the API, refreshes parent data, and shows a toast.
   */
  async function submitComplaint(event) {
    event.preventDefault();

    if (!category) {
      setError("Choose what the concern is about.");
      return;
    }

    if (trimmedDescription.length < MIN_COMPLAINT_LENGTH) {
      setError("Explain the concern using at least 20 characters.");
      return;
    }

    setIsSubmitting(true);
    setError("");

    try {
      const result = await caregiverFeedbackService.submitComplaint(
        booking._id,
        {
          category,
          description: trimmedDescription,
        },
      );
      showToast(result.message + " You will be notified when an administrator responds.", "success");
      await onSaved(result);
    } catch (requestError) {
      setError(apiMessage(requestError));
      setIsSubmitting(false);
    }
  }

  let content;
  let footer;
  let complaintMissing = "";

  if (isComplaintForm) {
    if (!category) {
      complaintMissing = "Choose what the concern is about.";
    } else if (trimmedDescription.length < MIN_COMPLAINT_LENGTH) {
      complaintMissing = trimmedDescription.length
        ? `Add ${MIN_COMPLAINT_LENGTH - trimmedDescription.length} more characters so an administrator can look into it.`
        : "Describe what happened, in at least 20 characters.";
    }
  }

  if (mode === "review" && hasReview) {
    content = (
      <div className="feedback-existing">
        <RatingStars value={booking.review.rating} className="feedback-existing__rating" />
        {booking.review.feedback ? (
          <CareNote text={booking.review.feedback} author="You" />
        ) : (
          <p className="feedback-note">You gave a rating without written words.</p>
        )}
        {booking.review.moderationStatus === "hidden" && (
          <div className="alert alert--info">
            An administrator has hidden this review, so the caregiver and other families do not see it.
          </div>
        )}
        <p className="feedback-note">
          The caregiver sees this without your name or your parent&apos;s name. Administrators can see
          which booking it came from. A review cannot be changed or removed.
        </p>
      </div>
    );
    footer = <Button type="button" variant="secondary" onClick={onClose}>Close</Button>;
  } else if (mode === "complaint" && hasComplaint) {
    content = (
      <div className="feedback-existing">
        <div className="feedback-existing__status">
          <StatusTag status={booking.complaint.status} domain="complaint" />
          <span className="feedback-note">
            {categoryLabel(booking.complaint.category)}
            {booking.complaint.createdAt && " · sent " + formatViewerDate(booking.complaint.createdAt)}
            {booking.complaint.resolvedAt && " · resolved " + formatViewerDate(booking.complaint.resolvedAt)}
          </span>
        </div>
        <CareNote text={booking.complaint.description} author="You" />
        {booking.complaint.adminResponse ? (
          <div className="feedback-response">
            <h3 className="feedback-response__title">Administrator&apos;s response</h3>
            <p>{booking.complaint.adminResponse}</p>
          </div>
        ) : (
          <p className="feedback-note">
            No response yet. You will be notified when an administrator responds.
          </p>
        )}
        <p className="feedback-note">
          Complaints are private. Only administrators see them; they are never published as a review.
        </p>
      </div>
    );
    footer = <Button type="button" variant="secondary" onClick={onClose}>Close</Button>;
  } else if (mode === "complaint") {
    content = (
      <form id={formId} className="feedback-form" noValidate onSubmit={submitComplaint}>
        <div className="alert alert--info">
          Complaints are private. They are sent to administrators and are not published as caregiver
          feedback.
        </div>
        <ChoiceChips
          legend="What is the concern about?"
          name={formId + "-category"}
          value={category}
          disabled={isSubmitting}
          required
          onChange={(value) => {
            setCategory(value);
            setError("");
          }}
          options={COMPLAINT_CATEGORIES}
        />
        <Textarea
          label="What happened?"
          value={description}
          maxLength={2000}
          rows={5}
          disabled={isSubmitting}
          hint={`Give enough detail for an administrator to look into it. At least 20 characters · ${description.length} of 2,000 used.`}
          onChange={(event) => {
            setDescription(event.target.value);
            setError("");
          }}
        />
        {error && <div className="alert alert--error" role="alert">{error}</div>}
      </form>
    );
    footer = (
      <>
        {complaintMissing && <p className="field__hint feedback-footer__hint">{complaintMissing}</p>}
        <Button type="button" variant="secondary" disabled={isSubmitting} onClick={onClose}>
          Not now
        </Button>
        <Button type="submit" form={formId} isLoading={isSubmitting} disabled={Boolean(complaintMissing)}>
          Send complaint privately
        </Button>
      </>
    );
  } else {
    content = (
      <form id={formId} className="feedback-form" noValidate onSubmit={requestReview}>
        <ChoiceChips
          className="feedback-rating"
          legend="How was the care? Rate it from 1 to 5"
          name={formId + "-rating"}
          value={rating ? String(rating) : ""}
          disabled={isSubmitting}
          required
          error={error || undefined}
          onChange={(value) => chooseRating(Number(value))}
          options={RATING_OPTIONS}
        />
        <Textarea
          label="Add a few words (optional)"
          value={feedback}
          maxLength={1500}
          rows={4}
          disabled={isSubmitting}
          hint={`What went well, or what could be better. ${feedback.length} of 1,500 used.`}
          onChange={(event) => {
            setFeedback(event.target.value);
          }}
        />
        <p className="feedback-note">
          The caregiver sees your rating and words without your name or your parent&apos;s name.
          Administrators can see which booking it came from. A review cannot be changed or removed after
          you post it.
        </p>
      </form>
    );
    footer = (
      <>
        {!rating && <p className="field__hint feedback-footer__hint">Choose a rating to post your review.</p>}
        <Button type="button" variant="secondary" disabled={isSubmitting} onClick={onClose}>
          Not now
        </Button>
        <Button type="submit" form={formId} isLoading={isSubmitting} disabled={!rating}>
          {rating ? `Post review: ${rating} of 5` : "Post review"}
        </Button>
      </>
    );
  }

  return (
    <>
      <Modal
        isOpen={Boolean(booking)}
        variant="sheet"
        title={title}
        dirty={isDirty}
        footer={footer}
        onClose={isSubmitting ? () => {} : onClose}
      >
        <p className="feedback-summary">
          {serviceLabel(booking.serviceType)} for {personName(booking.elderlyProfile, "your parent")}
          {booking.completedAt && (
            <>
              {" · completed "}
              <VisitTime value={booking.completedAt} part="date" />
            </>
          )}
        </p>

        <ChoiceChips
          legend="Review or private complaint"
          hideLegend
          variant="segmented"
          name={formId + "-mode"}
          className="feedback-mode"
          value={mode}
          disabled={isSubmitting}
          onChange={showMode}
          options={MODE_OPTIONS}
          hint={mode === "complaint"
            ? "A private complaint goes to administrators only. It is never published."
            : "A review is a rating and a few words the caregiver sees, without your name."}
        />

        {content}
      </Modal>

      <ConfirmDialog
        open={isConfirmingReview && isReviewForm}
        title="Post this review?"
        body={`${rating} of 5 for ${caregiverName}${feedback.trim() ? ", with your words" : ""}. It is shown to the caregiver without your name, and it cannot be changed or removed afterwards.`}
        confirmLabel="Post review"
        cancelLabel="Keep editing"
        busy={isSubmitting}
        onConfirm={submitReview}
        onCancel={() => setIsConfirmingReview(false)}
      />
    </>
  );
}
