import { Fragment, useEffect, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { Button } from "../../components/Button.jsx";
import { CalendarIcon } from "../../components/Icons.jsx";
import { Pagination } from "../../components/Pagination.jsx";
import { ChoiceChips } from "../../components/ui/ChoiceChips.jsx";
import { ConfirmDialog } from "../../components/ui/ConfirmDialog.jsx";
import { LoadState } from "../../components/ui/LoadState.jsx";
import { PageHeader } from "../../components/ui/PageHeader.jsx";
import { StatusTag } from "../../components/ui/StatusTag.jsx";
import { VisitTime } from "../../components/ui/VisitTime.jsx";
import { apiMessage } from "../../components/booking/apiMessage.js";
import { BookingSchedule } from "../../components/booking/BookingSchedule.jsx";
import { CaregiverFeedbackModal } from "../../components/booking/CaregiverFeedbackModal.jsx";
import { RatingStars } from "../../components/booking/RatingStars.jsx";
import {
  bookingTypeLabel,
  hasVisitFromToday,
  serviceLabel,
  shortName,
  splitVisits,
} from "../../components/booking/bookingFormat.js";
import { bookingService } from "../../services/bookingService.js";
import { useToast } from "../../context/ToastContext.jsx";
import { useAsync } from "../../hooks/useAsync.js";
import { plural } from "../../lib/format.js";
import { getStatusLabel } from "../../lib/statusMap.js";
import { personName } from "../../lib/personName.js";

const RECORDS_PER_PAGE = 10;
const CURRENT_STATUSES = ["pending", "accepted", "confirmed"];
const ASSIGNED_STATUSES = ["accepted", "confirmed"];
const CLOSED_STATUSES = ["cancelled", "declined"];
const DEFAULT_CANCEL_REASON = "Cancelled by family";
const CANCEL_REASONS = ["Plans changed", "Booked by mistake", "Found other care"];

const BOOKING_VIEWS = [
  {
    value: "current",
    label: "Current",
  },
  {
    value: "completed",
    label: "Completed",
  },
  {
    value: "closed",
    label: "Cancelled and declined",
  },
  {
    value: "all",
    label: "All",
  },
];

/**
 * Returns bookings that belong in the selected family history view.
 * @param {Array<object>} bookings - All family bookings returned by the API.
 * @param {string} view - Selected booking view.
 * @returns {Array<object>} Bookings matching the selected view.
 * @sideEffects None.
 */
function filterBookings(bookings, view) {
  const filteredBookings = [];

  for (const booking of bookings) {
    let shouldInclude = false;

    if (view === "all") {
      shouldInclude = true;
    } else if (view === "current") {
      shouldInclude = CURRENT_STATUSES.includes(booking.status);
    } else if (view === "completed") {
      shouldInclude = booking.status === "completed";
    } else if (view === "closed") {
      shouldInclude = CLOSED_STATUSES.includes(booking.status);
    }

    if (shouldInclude) {
      filteredBookings.push(booking);
    }
  }

  return filteredBookings;
}

/**
 * Returns the heading used when a booking view contains no records.
 * @param {string} view - Selected booking view.
 * @returns {string} Empty-state heading.
 * @sideEffects None.
 */
function getEmptyHeading(view) {
  if (view === "current") {
    return "No current bookings";
  }

  if (view === "completed") {
    return "No completed bookings yet";
  }

  if (view === "closed") {
    return "No cancelled or declined bookings";
  }

  return "No bookings yet";
}

/**
 * Returns supporting text for an empty booking view.
 * @param {string} view - Selected booking view.
 * @returns {string} Empty-state description.
 * @sideEffects None.
 */
function getEmptyMessage(view) {
  if (view === "current") {
    return "A request you send to a caregiver appears here, with every visit time, until the care is finished.";
  }

  if (view === "completed") {
    return "A booking moves here after the caregiver marks it completed. You can then rate the care.";
  }

  if (view === "closed") {
    return "Bookings you cancel and requests a caregiver declines are kept here for your records.";
  }

  return "A request you send to a caregiver appears here, with every visit time.";
}

/**
 * The page's statement: how the family's bookings stand, composed only from
 * the bookings the server returned. Never called before a successful load.
 * @param {Array<object>} bookings - All family bookings.
 * @returns {string} One or two plain sentences.
 * @sideEffects None.
 */
function composeStatement(bookings) {
  let current = 0;
  let pending = 0;
  let unrated = 0;

  for (const booking of bookings) {
    if (CURRENT_STATUSES.includes(booking.status)) {
      current += 1;
    }

    if (booking.status === "pending") {
      pending += 1;
    }

    if (booking.status === "completed" && !booking.review) {
      unrated += 1;
    }
  }

  if (bookings.length === 0) {
    return "No bookings yet.";
  }

  let sentence = "No bookings are current.";

  if (current === 1) {
    sentence = "1 booking is current.";
  } else if (current > 1) {
    sentence = current + " bookings are current.";
  }

  if (pending === 1) {
    sentence += current === 1
      ? " It is waiting for the caregiver's answer."
      : " 1 is waiting for a caregiver's answer.";
  } else if (pending > 1) {
    sentence += pending === current
      ? " All are waiting for a caregiver's answer."
      : " " + pending + " are waiting for a caregiver's answer.";
  } else if (unrated === 1) {
    sentence += " 1 finished booking has not been rated.";
  } else if (unrated > 1) {
    sentence += " " + unrated + " finished bookings have not been rated.";
  }

  return sentence;
}

/**
 * Reads the list view from the address. `?status=pending` (an older link from
 * Today) opens the current bookings; a `?review=` or `?complaint=` link opens
 * the completed ones.
 * @param {URLSearchParams} searchParams - Current query parameters.
 * @returns {string} One of the booking views.
 * @sideEffects None.
 */
function readView(searchParams) {
  const requested = searchParams.get("status");

  if (BOOKING_VIEWS.some((view) => view.value === requested)) {
    return requested;
  }

  if (CLOSED_STATUSES.includes(requested)) {
    return "closed";
  }

  if (!requested && (searchParams.has("review") || searchParams.has("complaint"))) {
    return "completed";
  }

  return "current";
}

/**
 * @param {string} name - A person's full name.
 * @returns {string} A short form of it, for sentences.
 */
function firstNameOf(name) {
  return shortName(name, "The caregiver");
}

/**
 * Displays and manages the family account's complete caregiver booking history.
 * @returns {import("react").ReactElement} Filtered and paginated booking page.
 * @sideEffects Loads bookings and may cancel an active booking.
 */
export function FamilyBookingsPage() {
  const { showToast } = useToast();
  const [searchParams, setSearchParams] = useSearchParams();
  const bookings = useAsync(async () => {
    const result = await bookingService.listMyBookings();
    return result.bookings || [];
  }, []);
  const [page, setPage] = useState(1);
  const [feedbackBooking, setFeedbackBooking] = useState(null);
  const [feedbackMode, setFeedbackMode] = useState("review");
  const [bookingToCancel, setBookingToCancel] = useState(null);
  const [cancelReason, setCancelReason] = useState("");
  const [cancelError, setCancelError] = useState("");
  const [busyId, setBusyId] = useState("");
  const [openId, setOpenId] = useState("");

  const selectedView = readView(searchParams);
  const requestedReviewId = searchParams.get("review");
  const requestedComplaintId = searchParams.get("complaint");
  const isLoaded = bookings.status === "ready" || bookings.status === "empty";
  const allBookings = bookings.data || [];

  // A notification link (`/bookings?review=<id>`) opens the review for that
  // completed booking once the list has loaded.
  useEffect(() => {
    const requestedId = requestedReviewId || requestedComplaintId;

    if (!requestedId || !isLoaded) {
      return;
    }

    const requested = (bookings.data || []).find((booking) => booking._id === requestedId);

    if (requested && requested.status === "completed") {
      setFeedbackMode(requestedReviewId ? "review" : "complaint");
      setFeedbackBooking(requested);
      return;
    }

    showToast(
      requested
        ? "That booking is not completed yet, so it cannot be rated."
        : "That booking is no longer in your list.",
      "info",
    );
    const nextSearchParams = new URLSearchParams(searchParams);
    nextSearchParams.delete("review");
    nextSearchParams.delete("complaint");
    setSearchParams(nextSearchParams, {
      replace: true,
    });
    // The link is handled once per load; later address changes are our own.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [requestedReviewId, requestedComplaintId, isLoaded]);

  /**
   * Opens the confirmation for cancelling an active booking.
   * @param {object} booking - Booking selected for cancellation.
   * @returns {void}
   * @sideEffects Opens the confirmation dialog.
   */
  function cancelBooking(booking) {
    setCancelReason("");
    setCancelError("");
    setBookingToCancel(booking);
  }

  /**
   * Cancels the booking after the family confirmed the action.
   * @returns {Promise<void>}
   * @sideEffects Calls the API, shows a toast, and refreshes data.
   */
  async function confirmCancellation() {
    const booking = bookingToCancel;

    if (!booking) {
      return;
    }

    setBusyId(booking._id);
    setCancelError("");

    try {
      await bookingService.cancelBooking(booking._id, cancelReason.trim());
      showToast(
        "Booking cancelled. " + firstNameOf(booking.caregiver?.name) + " has been told.",
        "success",
      );
      setBookingToCancel(null);
      setPage(1);
      bookings.reload({ silent: true });
    } catch (requestError) {
      setCancelError(apiMessage(requestError));
    } finally {
      setBusyId("");
    }
  }

  /**
   * Opens the review form or the review already posted.
   * @param {object} booking - Completed family booking.
   * @returns {void}
   * @sideEffects Selects a booking and opens the feedback modal.
   */
  function openReview(booking) {
    setFeedbackMode("review");
    setFeedbackBooking(booking);
  }

  /**
   * Opens the private complaint form or its current status.
   * @param {object} booking - Completed family booking.
   * @returns {void}
   * @sideEffects Selects a booking and opens the feedback modal.
   */
  function openComplaint(booking) {
    setFeedbackMode("complaint");
    setFeedbackBooking(booking);
  }

  /**
   * Closes family feedback and removes a notification review query.
   * @returns {void}
   * @sideEffects Closes the modal and updates the current URL query.
   */
  function closeFeedback() {
    setFeedbackBooking(null);

    if (searchParams.has("review") || searchParams.has("complaint")) {
      const nextSearchParams = new URLSearchParams(searchParams);
      nextSearchParams.delete("review");
      nextSearchParams.delete("complaint");
      setSearchParams(nextSearchParams, {
        replace: true,
      });
    }
  }

  /**
   * Reloads booking feedback after a successful review or complaint.
   * @returns {void}
   * @sideEffects Calls the booking API, updates history, and closes the modal.
   */
  function handleFeedbackSaved() {
    bookings.reload({ silent: true });
    closeFeedback();
  }

  const filteredBookings = filterBookings(allBookings, selectedView);
  const totalPages = Math.ceil(filteredBookings.length / RECORDS_PER_PAGE);
  const currentPage = Math.min(page, Math.max(totalPages, 1));
  const firstRecordIndex = (currentPage - 1) * RECORDS_PER_PAGE;
  const visibleBookings = filteredBookings.slice(firstRecordIndex, firstRecordIndex + RECORDS_PER_PAGE);
  const listStatus = isLoaded ? (filteredBookings.length ? "ready" : "empty") : bookings.status;
  const cancelTarget = bookingToCancel;
  const cancelVisits = cancelTarget?.occurrences?.length || 0;

  return (
    <>
      <PageHeader
        title="Visits"
        meta={isLoaded ? composeStatement(allBookings) : undefined}
        actions={(
          <Link className="button button--primary" to="/caregivers">
            Find a caregiver
          </Link>
        )}
      >
        <nav className="tabs booking-tabs" aria-label="Bookings by status">
          {BOOKING_VIEWS.map((view) => (
            <Link
              key={view.value}
              className="tabs__tab"
              to={"?status=" + view.value}
              replace
              aria-current={selectedView === view.value ? "page" : undefined}
              onClick={() => {
                setPage(1);
                setOpenId("");
              }}
            >
              {view.label}
              {isLoaded && (
                <span className="tabular booking-tabs__count">
                  {filterBookings(allBookings, view.value).length}
                </span>
              )}
            </Link>
          ))}
        </nav>
      </PageHeader>

      <LoadState
        status={listStatus}
        error={bookings.error ? apiMessage(bookings.error) : undefined}
        onRetry={bookings.reload}
        errorTitle="Your bookings did not load"
        loadingLabel="Loading bookings"
        empty={{
          title: getEmptyHeading(selectedView),
          body: getEmptyMessage(selectedView),
          action: selectedView === "current" || selectedView === "all" ? (
            <Link className="button button--secondary" to="/caregivers">
              Find a caregiver
            </Link>
          ) : undefined,
        }}
      >
        {() => (
          <>
            <div className="table-wrap booking-table-wrap">
              <table className="table table--stack">
                <caption className="sr-only">
                  {selectedView === "all"
                    ? "All bookings"
                    : BOOKING_VIEWS.find((view) => view.value === selectedView)?.label + " bookings"}
                </caption>
                <thead>
                  <tr>
                    <th scope="col">Caregiver</th>
                    <th scope="col">For</th>
                    <th scope="col">Dates, in Bangladesh time</th>
                    <th scope="col">Status</th>
                    <th scope="col"><span className="sr-only">Actions</span></th>
                  </tr>
                </thead>
                <tbody>
                  {visibleBookings.map((booking) => {
                    const caregiverName = booking.caregiver?.name || "Caregiver";
                    const firstName = firstNameOf(booking.caregiver?.name);
                    const recipientName = personName(booking.elderlyProfile, "your parent");
                    const isCurrent = CURRENT_STATUSES.includes(booking.status);
                    const canCancel = isCurrent && hasVisitFromToday(booking);
                    const profileId = booking.elderlyProfileId || booking.elderlyProfile?.id;
                    const visits = splitVisits(booking);
                    const isOpen = openId === booking._id;
                    const detailId = "booking-detail-" + booking._id;

                    return (
                      <Fragment key={booking._id}>
                        <tr className={isOpen ? "booking-line--open" : undefined}>
                          <th scope="row">
                            <span className="booking-who">
                              <span className="booking-who__name">{caregiverName}</span>
                              <span className="booking-who__sub">
                                {serviceLabel(booking.serviceType)}
                                {" · "}
                                {bookingTypeLabel(booking.bookingType)}
                              </span>
                            </span>
                          </th>
                          <td data-label="For">{recipientName}</td>
                          <td data-label="Dates">
                            <span className="booking-dates">
                              {visits.all.length === 1 ? (
                                <VisitTime date={visits.all[0].date} slot={visits.all[0].timeSlot} zoneLabel="none" />
                              ) : (
                                <span>
                                  <VisitTime kind="date" value={booking.startDate} weekday={false} />
                                  {" – "}
                                  <VisitTime kind="date" value={booking.endDate} weekday={false} />
                                  {visits.all.length > 0 && " · " + plural(visits.all.length, "visit")}
                                </span>
                              )}
                              {isCurrent && visits.all.length > 1 && visits.upcoming.length > 0 && (
                                <span className="booking-dates__next">
                                  Next{" "}
                                  <VisitTime
                                    date={visits.upcoming[0].date}
                                    slot={visits.upcoming[0].timeSlot}
                                    zoneLabel="none"
                                  />
                                </span>
                              )}
                            </span>
                          </td>
                          <td data-label="Status">
                            <StatusTag status={booking.status} domain="booking" />
                          </td>
                          <td className="booking-line__actions">
                            <span className="booking-line__buttons">
                              {booking.status === "completed" && !booking.review && (
                                <Button type="button" onClick={() => openReview(booking)}>
                                  Rate caregiver
                                </Button>
                              )}
                              <Button
                                type="button"
                                variant="secondary"
                                aria-expanded={isOpen}
                                aria-controls={detailId}
                                onClick={() => setOpenId(isOpen ? "" : booking._id)}
                              >
                                {isOpen ? "Close" : "Open"}
                                <span className="sr-only"> the booking with {caregiverName}</span>
                              </Button>
                            </span>
                          </td>
                        </tr>
                        {isOpen && (
                          <tr id={detailId}>
                            <td colSpan={5} className="booking-detail__cell">
                              <div className="panel booking-detail__panel">
                                <div className="booking-detail__part">
                                  <h3 className="booking-detail__title">
                                    <CalendarIcon size={18} aria-hidden="true" className="booking-detail__icon" />
                                    {visits.all.length === 1 ? "The visit" : "The visits"}
                                  </h3>
                                  <BookingSchedule booking={booking} showNext={isCurrent} />
                                  {ASSIGNED_STATUSES.includes(booking.status) && profileId && (
                                    <p className="booking-row__links">
                                      <Link className="booking-row__link" to={"/care-tasks/" + profileId}>
                                        Plan tasks for these visits
                                      </Link>
                                      <Link className="booking-row__link" to={"/wellness/" + profileId}>
                                        Read wellness reports
                                      </Link>
                                    </p>
                                  )}
                                </div>

                                <div className="booking-detail__part">
                                  {booking.status === "pending" && (
                                    <p className="booking-row__note">
                                      Waiting for {firstName} to accept or decline. You will be notified either way.
                                    </p>
                                  )}
                                  {ASSIGNED_STATUSES.includes(booking.status) && canCancel && (
                                    <p className="booking-row__note">
                                      {firstName} has accepted. Cancelling tells {firstName} straight away.
                                    </p>
                                  )}
                                  {isCurrent && !canCancel && (
                                    <p className="booking-row__note">
                                      Every visit date has passed, so this can no longer be cancelled. {firstName} marks
                                      it completed.
                                    </p>
                                  )}
                                  {booking.status === "declined" && (
                                    <p className="booking-row__reason">
                                      <span className="booking-row__label">{firstName}&apos;s reason</span>
                                      {booking.statusReason || "No reason was given."}
                                    </p>
                                  )}
                                  {booking.status === "cancelled" && (
                                    <p className="booking-row__reason">
                                      <span className="booking-row__label">Cancelled by you</span>
                                      {booking.statusReason && booking.statusReason !== DEFAULT_CANCEL_REASON
                                        ? booking.statusReason
                                        : "No reason was given."}
                                    </p>
                                  )}
                                  {booking.status === "completed" && (
                                    <p className="booking-row__note">
                                      {booking.completedAt && (
                                        <>
                                          Completed <VisitTime value={booking.completedAt} part="date" />
                                          {". "}
                                        </>
                                      )}
                                      {booking.review ? (
                                        <>
                                          You rated this care <RatingStars value={booking.review.rating} />
                                          {booking.review.moderationStatus === "hidden"
                                            ? ", hidden by an administrator."
                                            : ", shown to the caregiver without your name."}
                                        </>
                                      ) : (
                                        "You have not rated this care yet."
                                      )}
                                    </p>
                                  )}

                                  <div className="booking-detail__actions">
                                    {booking.status === "completed" && (
                                      <>
                                        <Button
                                          type="button"
                                          variant={booking.review ? "secondary" : "primary"}
                                          onClick={() => openReview(booking)}
                                        >
                                          {booking.review ? "View your review" : "Rate caregiver"}
                                        </Button>
                                        <Button
                                          type="button"
                                          variant="secondary"
                                          onClick={() => openComplaint(booking)}
                                        >
                                          {booking.complaint
                                            ? "Complaint: " + getStatusLabel("complaint", booking.complaint.status).toLowerCase()
                                            : "Report a concern"}
                                        </Button>
                                      </>
                                    )}
                                    {booking.status === "declined" && (
                                      <Link className="button button--secondary" to="/caregivers">
                                        Find another caregiver
                                      </Link>
                                    )}
                                    {canCancel && (
                                      <Button
                                        type="button"
                                        variant="secondary"
                                        className="booking-danger"
                                        disabled={Boolean(busyId)}
                                        onClick={() => cancelBooking(booking)}
                                      >
                                        Cancel booking
                                      </Button>
                                    )}
                                  </div>
                                </div>
                              </div>
                            </td>
                          </tr>
                        )}
                      </Fragment>
                    );
                  })}
                </tbody>
              </table>
            </div>

            <Pagination
              page={currentPage}
              pages={totalPages}
              total={filteredBookings.length}
              label="bookings"
              disabled={bookings.refreshing}
              onPageChange={(nextPage) => {
                setPage(nextPage);
                setOpenId("");
              }}
            />
          </>
        )}
      </LoadState>

      <ConfirmDialog
        open={Boolean(cancelTarget)}
        title={cancelTarget
          ? "Cancel this booking with " + (cancelTarget.caregiver?.name || "the caregiver") + "?"
          : "Cancel this booking?"}
        body={cancelTarget
          ? (cancelTarget.status === "pending"
            ? "The request is withdrawn before " + firstNameOf(cancelTarget.caregiver?.name) + " answers it."
            : firstNameOf(cancelTarget.caregiver?.name) + " is told straight away, and "
              + (cancelVisits === 1 ? "the visit is" : "every visit still to come (of " + plural(cancelVisits, "visit") + ") is")
              + " cancelled.")
            + " The booking stays under “Cancelled and declined” for your records. This cannot be undone."
          : ""}
        confirmLabel="Cancel booking"
        cancelLabel="Keep booking"
        tone="danger"
        busy={Boolean(busyId)}
        onConfirm={confirmCancellation}
        onCancel={() => setBookingToCancel(null)}
      >
        <div className="booking-confirm">
          <ChoiceChips
            legend="Reason (optional)"
            name="booking-cancel-reason"
            allowOther
            otherInputLabel="Your reason"
            hint="The caregiver sees the reason."
            value={cancelReason}
            onChange={setCancelReason}
            options={CANCEL_REASONS}
          />
          {cancelError && (
            <div className="alert alert--error" role="alert">{cancelError}</div>
          )}
        </div>
      </ConfirmDialog>

      <CaregiverFeedbackModal
        booking={feedbackBooking}
        initialMode={feedbackMode}
        onClose={closeFeedback}
        onSaved={handleFeedbackSaved}
      />
    </>
  );
}
