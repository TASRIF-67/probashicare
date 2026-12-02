import { Fragment, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { Button } from "../../components/Button.jsx";
import { CalendarIcon, SearchIcon } from "../../components/Icons.jsx";
import { Pagination } from "../../components/Pagination.jsx";
import { ChoiceChips } from "../../components/ui/ChoiceChips.jsx";
import { ConfirmDialog } from "../../components/ui/ConfirmDialog.jsx";
import { LoadState } from "../../components/ui/LoadState.jsx";
import { PageHeader } from "../../components/ui/PageHeader.jsx";
import { StatusTag } from "../../components/ui/StatusTag.jsx";
import { VisitTime } from "../../components/ui/VisitTime.jsx";
import { apiMessage } from "../../components/booking/apiMessage.js";
import { BookingSchedule } from "../../components/booking/BookingSchedule.jsx";
import { describePerson, visitTasksPath } from "../../components/caregiver/visitTasksModel.js";
import {
  bookingTypeLabel,
  serviceLabel,
  splitVisits,
} from "../../components/booking/bookingFormat.js";
import { bookingService } from "../../services/bookingService.js";
import { useToast } from "../../context/ToastContext.jsx";
import { useAsync } from "../../hooks/useAsync.js";
import { plural } from "../../lib/format.js";
import { formatCalendarDate } from "../../lib/careTime.js";
import { personName } from "../../lib/personName.js";

const RECORDS_PER_PAGE = 10;
const ASSIGNED_STATUSES = ["accepted", "confirmed"];
const HISTORY_STATUSES = ["completed", "cancelled", "declined"];
const DECLINE_REASONS = [
  "Not free at these times",
  "Too far to travel",
  "Already fully booked",
  "Outside the care I provide",
];
const BOOKING_VIEWS = [
  {
    value: "pending",
    label: "Needs response",
  },
  {
    value: "assigned",
    label: "Assigned care",
  },
  {
    value: "history",
    label: "History",
  },
  {
    value: "all",
    label: "All",
  },
];

/**
 * Determines whether a booking belongs in a selected work-queue view.
 * @param {object} booking - Booking being tested.
 * @param {string} view - Selected view name.
 * @returns {boolean} True when the booking should be displayed.
 * @sideEffects None.
 */
function bookingMatchesView(booking, view) {
  if (view === "all") {
    return true;
  }

  if (view === "pending") {
    return booking.status === "pending";
  }

  if (view === "assigned") {
    return ASSIGNED_STATUSES.includes(booking.status);
  }

  return HISTORY_STATUSES.includes(booking.status);
}

/**
 * Filters caregiver bookings by workflow view and visible names.
 * @param {object[]} bookings - All caregiver booking records.
 * @param {string} view - Selected work-queue view.
 * @param {string} search - Recipient, family, or service search text.
 * @returns {object[]} Matching booking records.
 * @sideEffects None.
 */
function filterBookings(bookings, view, search) {
  const filteredBookings = [];
  const normalizedSearch = search.trim().toLowerCase();

  for (const booking of bookings) {
    if (!bookingMatchesView(booking, view)) {
      continue;
    }

    if (normalizedSearch) {
      const recipientName = personName(booking.elderlyProfile, "");
      const familyName = booking.familyMember?.name || "";
      const searchableText = (
        recipientName
        + " "
        + familyName
        + " "
        + booking.serviceType
        + " "
        + serviceLabel(booking.serviceType)
      ).toLowerCase();

      if (!searchableText.includes(normalizedSearch)) {
        continue;
      }
    }

    filteredBookings.push(booking);
  }

  return filteredBookings;
}

/**
 * Returns a readable empty-state title for the active view.
 * @param {string} view - Selected booking view.
 * @param {string} search - Current search text.
 * @returns {string} Empty-state heading.
 * @sideEffects None.
 */
function getEmptyTitle(view, search) {
  if (search.trim()) {
    return "No bookings match that search";
  }

  if (view === "pending") {
    return "No requests are waiting for you";
  }

  if (view === "assigned") {
    return "No assigned care yet";
  }

  if (view === "history") {
    return "No booking history yet";
  }

  return "No bookings yet";
}

/**
 * Returns supporting text for an empty view.
 * @param {string} view - Selected booking view.
 * @param {string} search - Current search text.
 * @returns {string} Empty-state description.
 * @sideEffects None.
 */
function getEmptyBody(view, search) {
  if (search.trim()) {
    return "Search looks at the recipient's name, the family member's name and the service. Shorten it, or look under another tab.";
  }

  if (view === "pending") {
    return "A family's new request appears here for you to accept or decline.";
  }

  if (view === "assigned") {
    return "Care you accept appears here with every visit time, its tasks and its report.";
  }

  if (view === "history") {
    return "Completed, cancelled and declined bookings are kept here.";
  }

  return "A family's request appears here as soon as they send one.";
}

/**
 * The page's statement: what is waiting for this caregiver and what is
 * assigned, composed only from the bookings the server returned.
 * @param {object[]} bookings - All caregiver bookings.
 * @returns {string} One or two plain sentences.
 * @sideEffects None.
 */
function composeStatement(bookings) {
  let pending = 0;
  let assigned = 0;

  for (const booking of bookings) {
    if (booking.status === "pending") {
      pending += 1;
    } else if (ASSIGNED_STATUSES.includes(booking.status)) {
      assigned += 1;
    }
  }

  if (bookings.length === 0) {
    return "No booking requests yet.";
  }

  const waiting = pending === 0
    ? "No requests are waiting for your answer."
    : pending === 1
      ? "1 request is waiting for your answer."
      : pending + " requests are waiting for your answer.";
  const care = assigned === 0
    ? "No care is assigned to you."
    : assigned === 1
      ? "1 booking is assigned to you."
      : assigned + " bookings are assigned to you.";

  return waiting + " " + care;
}

/**
 * Reads the list view from the address.
 * @param {URLSearchParams} searchParams - Current query parameters.
 * @returns {string} One of the booking views.
 * @sideEffects None.
 */
function readView(searchParams) {
  const requested = searchParams.get("view");
  return BOOKING_VIEWS.some((view) => view.value === requested) ? requested : "pending";
}

/**
 * Displays the caregiver's filterable booking work queue and status actions.
 * @returns {import("react").ReactElement} Booking management page.
 * @sideEffects Loads bookings and may accept, decline, or complete a booking.
 */
export function CaregiverBookingsPage() {
  const { showToast } = useToast();
  const [searchParams, setSearchParams] = useSearchParams();
  const bookings = useAsync(async () => {
    const result = await bookingService.listCaregiverBookings();
    return result.bookings || [];
  }, []);
  const [busyId, setBusyId] = useState("");
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const [reasons, setReasons] = useState({});
  const [decliningId, setDecliningId] = useState("");
  const [rowErrors, setRowErrors] = useState({});
  const [confirmation, setConfirmation] = useState(null);
  const [openId, setOpenId] = useState("");

  const selectedView = readView(searchParams);
  const isLoaded = bookings.status === "ready" || bookings.status === "empty";
  const allBookings = bookings.data || [];

  /**
   * Shows another work-queue view (the address keeps it, so Back works).
   * @param {string} view - View to show.
   * @returns {void}
   * @sideEffects Updates the query string and pagination.
   */
  function showView(view) {
    setSearchParams({ view }, { replace: true });
    setPage(1);
    setOpenId("");
  }

  /**
   * Sends one permitted caregiver booking transition to the API.
   * @param {object} booking - Booking being reviewed.
   * @param {"accepted"|"declined"|"completed"} status - Requested next status.
   * @returns {Promise<void>}
   * @sideEffects Updates the booking, shows a toast, and reloads the queue.
   */
  async function reviewBooking(booking, status) {
    setBusyId(booking._id);
    setRowErrors(function clearRowError(current) {
      return {
        ...current,
        [booking._id]: "",
      };
    });

    try {
      await bookingService.reviewBooking(
        booking._id,
        status,
        status === "declined" ? (reasons[booking._id] || "").trim() : "",
      );
      const recipientName = personName(booking.elderlyProfile, "the recipient");

      if (status === "accepted") {
        showToast("Accepted. The care for " + recipientName + " is now under Assigned care.", "success", {
          action: {
            label: "View",
            onClick: function openAssigned() {
              showView("assigned");
            },
          },
        });
      } else if (status === "declined") {
        showToast("Declined. The family has been told why.", "success");
      } else {
        showToast("Marked completed. The family has been asked to rate the care.", "success");
      }

      setPage(1);
      setDecliningId("");
      setConfirmation(null);
      setReasons(function clearUsedReason(current) {
        return {
          ...current,
          [booking._id]: "",
        };
      });
      bookings.reload({ silent: true });
    } catch (requestError) {
      // The server's own sentence (for example "A booking can be completed
      // only after its final visit ends.") is shown on the row that was acted on.
      const message = apiMessage(requestError);
      setRowErrors(function showRowError(current) {
        return {
          ...current,
          [booking._id]: message,
        };
      });
      setConfirmation(null);
      setOpenId(booking.status === "pending" ? "" : booking._id);
      showToast(message, "error");
    } finally {
      setBusyId("");
    }
  }

  /**
   * Updates the booking search and returns to the first page.
   * @param {import("react").ChangeEvent<HTMLInputElement>} event - Search input event.
   * @returns {void}
   * @sideEffects Updates search and pagination state.
   */
  function changeSearch(event) {
    setSearch(event.target.value);
    setPage(1);
  }

  /**
   * Updates the decline reason for one pending booking.
   * @param {string} bookingId - Booking identifier.
   * @param {string} reason - Current decline explanation.
   * @returns {void}
   * @sideEffects Updates the reason collection in component state.
   */
  function changeReason(bookingId, reason) {
    setReasons(function updateReason(current) {
      return {
        ...current,
        [bookingId]: reason.slice(0, 500),
      };
    });
  }

  // What needs this caregiver comes first, so it can sit in one block.
  const matchingBookings = filterBookings(allBookings, selectedView, search);
  const filteredBookings = [
    ...matchingBookings.filter((booking) => booking.status === "pending"),
    ...matchingBookings.filter((booking) => booking.status !== "pending"),
  ];
  const totalPages = Math.ceil(filteredBookings.length / RECORDS_PER_PAGE);
  const currentPage = Math.min(page, Math.max(totalPages, 1));
  const firstRecordIndex = (currentPage - 1) * RECORDS_PER_PAGE;
  const visibleBookings = filteredBookings.slice(firstRecordIndex, firstRecordIndex + RECORDS_PER_PAGE);
  const listStatus = isLoaded ? (filteredBookings.length ? "ready" : "empty") : bookings.status;
  const needsRows = visibleBookings.filter((booking) => booking.status === "pending");
  const otherRows = visibleBookings.filter((booking) => booking.status !== "pending");
  const confirmBooking = confirmation?.booking || null;
  const confirmVisits = confirmBooking?.occurrences?.length || 0;
  const confirmRecipient = personName(confirmBooking?.elderlyProfile, "the recipient");
  const confirmRange = confirmBooking
    ? (confirmVisits === 1
      ? "on " + formatCalendarDate(confirmBooking.occurrences[0].date)
      : "from " + formatCalendarDate(confirmBooking.startDate) + " to " + formatCalendarDate(confirmBooking.endDate))
    : "";

  /**
   * Renders one request that is waiting for this caregiver's answer.
   * @param {object} booking - Pending booking from the API.
   * @returns {import("react").ReactElement} Row in the "Needs your answer" panel.
   * @sideEffects None beyond the handlers it wires.
   */
  function renderRequest(booking) {
    const recipientName = personName(booking.elderlyProfile, "Care recipient");
    const declineReason = reasons[booking._id] || "";
    const isDeclining = decliningId === booking._id;
    const isBusy = busyId === booking._id;
    const rowError = rowErrors[booking._id];

    return (
      <li className="booking-row" key={booking._id}>
        <div className="booking-row__main">
          <h3 className="booking-row__name">{recipientName}</h3>
          <p className="booking-row__what">
            {describePerson(booking.elderlyProfile).area && <>{describePerson(booking.elderlyProfile).area} · </>}
            Requested by {booking.familyMember?.name || "a family member"}
            {" · "}
            {serviceLabel(booking.serviceType)}
            {" · "}
            {bookingTypeLabel(booking.bookingType)}
          </p>

          <BookingSchedule booking={booking} />

          {rowError && (
            <div className="alert alert--error booking-row__alert" role="alert">{rowError}</div>
          )}

          {isDeclining && (
            <div className="booking-decline">
              <ChoiceChips
                legend="Why are you declining?"
                name={"decline-" + booking._id}
                allowOther
                otherInputLabel="Your reason"
                hint="The family sees this reason."
                value={declineReason}
                disabled={Boolean(busyId)}
                onChange={(value) => changeReason(booking._id, value)}
                options={DECLINE_REASONS}
              />
              <div className="booking-decline__actions">
                <Button
                  type="button"
                  variant="danger"
                  isLoading={isBusy}
                  disabled={Boolean(busyId) || !declineReason.trim()}
                  onClick={() => reviewBooking(booking, "declined")}
                >
                  Decline this request
                </Button>
                <Button
                  type="button"
                  variant="secondary"
                  disabled={Boolean(busyId)}
                  onClick={() => setDecliningId("")}
                >
                  Keep the request
                </Button>
                {!declineReason.trim() && (
                  <span className="field__hint">Choose a reason to decline.</span>
                )}
              </div>
            </div>
          )}
        </div>

        {!isDeclining && (
          <div className="booking-row__actions">
            <Button
              type="button"
              disabled={Boolean(busyId)}
              onClick={() => setConfirmation({ booking, status: "accepted" })}
            >
              Accept
            </Button>
            <Button
              type="button"
              variant="secondary"
              disabled={Boolean(busyId)}
              onClick={() => setDecliningId(booking._id)}
            >
              Decline
            </Button>
          </div>
        )}
      </li>
    );
  }

  /**
   * Renders one assigned or past booking as a table row, with its details
   * underneath when opened.
   * @param {object} booking - Booking from the API.
   * @returns {import("react").ReactElement} Table row (and detail row).
   * @sideEffects None beyond the handlers it wires.
   */
  function renderLine(booking) {
    const recipientName = personName(booking.elderlyProfile, "Care recipient");
    const isAssigned = ASSIGNED_STATUSES.includes(booking.status);
    const visits = splitVisits(booking);
    const canComplete = isAssigned && Boolean(visits.lastEndsAt) && visits.lastEndsAt <= new Date();
    const rowError = rowErrors[booking._id];
    const isOpen = openId === booking._id;
    const detailId = "booking-detail-" + booking._id;

    return (
      <Fragment key={booking._id}>
        <tr className={isOpen ? "booking-line--open" : undefined}>
          <th scope="row">
            <span className="booking-who">
              <span className="booking-who__name">{recipientName}</span>
              <span className="booking-who__sub">
                {[describePerson(booking.elderlyProfile).area, `Requested by ${booking.familyMember?.name || "a family member"}`]
                  .filter(Boolean)
                  .join(" · ")}
              </span>
            </span>
          </th>
          <td data-label="Service">
            <span className="booking-who">
              <span>{serviceLabel(booking.serviceType)}</span>
              <span className="booking-who__sub">{bookingTypeLabel(booking.bookingType)}</span>
            </span>
          </td>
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
              {isAssigned && visits.all.length > 1 && visits.upcoming.length > 0 && (
                <span className="booking-dates__next">
                  Next{" "}
                  <VisitTime date={visits.upcoming[0].date} slot={visits.upcoming[0].timeSlot} zoneLabel="none" />
                </span>
              )}
            </span>
          </td>
          <td data-label="Status">
            <StatusTag status={booking.status} domain="booking" />
          </td>
          <td className="booking-line__actions">
            <span className="booking-line__buttons">
              {isAssigned && (
                <>
                  <Link
                    className="button button--secondary"
                    to={`/caregiver/wellness-reports/new?profile=${encodeURIComponent(booking.elderlyProfileId || booking.elderlyProfile?.id || "")}`}
                  >
                    Write report
                  </Link>
                  <Link
                    className="button button--secondary"
                    to={visits.upcoming[0]
                      ? visitTasksPath(String(booking.elderlyProfileId || booking.elderlyProfile?.id || ""), visits.upcoming[0].date)
                      : `/caregiver/tasks?recipient=${encodeURIComponent(booking.elderlyProfileId || "")}`}
                  >
                    Tasks
                  </Link>
                </>
              )}
              <Button
                type="button"
                variant="secondary"
                aria-expanded={isOpen}
                aria-controls={detailId}
                onClick={() => setOpenId(isOpen ? "" : booking._id)}
              >
                {isOpen ? "Close" : "Open"}
                <span className="sr-only"> the booking for {recipientName}</span>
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
                  <BookingSchedule booking={booking} showNext={isAssigned} />
                </div>

                <div className="booking-detail__part">
                  {booking.statusReason && (
                    <p className="booking-row__reason">
                      <span className="booking-row__label">
                        {booking.status === "declined"
                          ? "Your reason"
                          : booking.status === "cancelled"
                            ? "The family's reason"
                            : "Note"}
                      </span>
                      {booking.statusReason}
                    </p>
                  )}
                  {booking.status === "completed" && booking.completedAt && (
                    <p className="booking-row__note">
                      Marked completed <VisitTime value={booking.completedAt} part="date" />.
                    </p>
                  )}
                  {isAssigned && !canComplete && visits.last && (
                    <p className="booking-row__note">
                      You can mark this completed after the last visit ends:{" "}
                      <VisitTime date={visits.last.date} slot={visits.last.timeSlot} zoneLabel="none" />.
                    </p>
                  )}
                  {canComplete && (
                    <p className="booking-row__note">
                      The last visit has ended. Marking it completed asks the family to rate the care.
                    </p>
                  )}
                  {rowError && (
                    <div className="alert alert--error booking-row__alert" role="alert">{rowError}</div>
                  )}
                  <div className="booking-detail__actions">
                    {canComplete && (
                      <Button
                        type="button"
                        disabled={Boolean(busyId)}
                        onClick={() => setConfirmation({ booking, status: "completed" })}
                      >
                        Mark completed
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
  }

  return (
    <>
      <PageHeader
        title="Bookings"
        meta={isLoaded ? composeStatement(allBookings) : undefined}
      >
        <nav className="tabs booking-tabs" aria-label="Bookings by status">
          {BOOKING_VIEWS.map((view) => (
            <Link
              key={view.value}
              className="tabs__tab"
              to={"?view=" + view.value}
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
                  {filterBookings(allBookings, view.value, "").length}
                </span>
              )}
            </Link>
          ))}
        </nav>
      </PageHeader>

      <label className="field booking-search">
        <span className="sr-only">Search bookings by recipient, family member or service</span>
        <span className="booking-search__box">
          <SearchIcon size={18} aria-hidden="true" className="booking-search__icon" />
          <input
            className="input booking-search__input"
            type="search"
            value={search}
            placeholder="Search recipient, family or service"
            autoComplete="off"
            onChange={changeSearch}
          />
        </span>
      </label>

      <LoadState
        status={listStatus}
        error={bookings.error ? apiMessage(bookings.error) : undefined}
        onRetry={bookings.reload}
        errorTitle="Your bookings did not load"
        loadingLabel="Loading bookings"
        empty={{
          title: getEmptyTitle(selectedView, search),
          body: getEmptyBody(selectedView, search),
          action: search.trim() ? (
            <Button type="button" variant="secondary" onClick={() => setSearch("")}>
              Clear search
            </Button>
          ) : undefined,
        }}
      >
        {() => (
          <>
            {needsRows.length > 0 && (
              <section className="panel booking-needs" aria-labelledby="booking-needs-title">
                <h2 className="booking-needs__title" id="booking-needs-title">
                  {needsRows.length === 1 ? "Needs your answer" : "Need your answer"}
                  <span className="count">{needsRows.length}</span>
                </h2>
                <ul className="booking-list" aria-labelledby="booking-needs-title">
                  {needsRows.map(renderRequest)}
                </ul>
              </section>
            )}
            {otherRows.length > 0 && (
              <div className="table-wrap booking-table-wrap">
                <table className="table table--stack">
                  <caption className="sr-only">
                    {selectedView === "all"
                      ? "Assigned care and history"
                      : BOOKING_VIEWS.find((view) => view.value === selectedView)?.label}
                  </caption>
                  <thead>
                    <tr>
                      <th scope="col">Care recipient</th>
                      <th scope="col">Service</th>
                      <th scope="col">Dates, in Bangladesh time</th>
                      <th scope="col">Status</th>
                      <th scope="col"><span className="sr-only">Actions</span></th>
                    </tr>
                  </thead>
                  <tbody>
                    {otherRows.map(renderLine)}
                  </tbody>
                </table>
              </div>
            )}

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
        open={confirmation?.status === "accepted"}
        title={"Accept the care for " + confirmRecipient + "?"}
        body={
          "You are accepting "
          + (confirmVisits === 1 ? "one visit " : "all " + plural(confirmVisits, "visit") + " ")
          + confirmRange
          + ". You cannot undo this yourself: once accepted, only the family can cancel the booking."
        }
        confirmLabel={confirmVisits === 1 ? "Accept visit" : "Accept " + plural(confirmVisits, "visit")}
        cancelLabel="Not yet"
        busy={Boolean(busyId)}
        onConfirm={() => reviewBooking(confirmBooking, "accepted")}
        onCancel={() => setConfirmation(null)}
      />
      <ConfirmDialog
        open={confirmation?.status === "completed"}
        title={"Mark the care for " + confirmRecipient + " completed?"}
        body={
          (confirmVisits === 1 ? "The visit " : "All " + plural(confirmVisits, "visit") + " ")
          + confirmRange
          + (confirmVisits === 1 ? " is" : " are")
          + " recorded as finished, and the family is asked to rate the care. This cannot be undone."
        }
        confirmLabel="Mark completed"
        cancelLabel="Not yet"
        busy={Boolean(busyId)}
        onConfirm={() => reviewBooking(confirmBooking, "completed")}
        onCancel={() => setConfirmation(null)}
      />
    </>
  );
}
