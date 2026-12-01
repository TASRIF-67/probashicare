import { useEffect } from "react";
import { Link, useLocation } from "react-router-dom";
import { BookingRequestItem } from "../../components/caregiver/BookingRequestItem.jsx";
import { DashboardWeekStrip } from "../../components/dashboard/DashboardWeekStrip.jsx";
import {
  CalendarIcon,
  ChevronRightIcon,
  ClipboardListIcon,
  ClockIcon,
  FileTextIcon,
  ShoppingBasketIcon,
  StethoscopeIcon,
} from "../../components/Icons.jsx";
import { LoadState, SkeletonRows } from "../../components/ui/LoadState.jsx";
import { PageHeader } from "../../components/ui/PageHeader.jsx";
import { StatCard } from "../../components/ui/StatCard.jsx";
import { StatusTag } from "../../components/ui/StatusTag.jsx";
import { VisitTime } from "../../components/ui/VisitTime.jsx";
import { useAsync } from "../../hooks/useAsync.js";
import {
  CARE_ZONE_LABEL,
  calendarDateKey,
  careDateKey,
  formatCareDate,
  formatCareTimeRange,
  slotToInstants,
  toDate,
} from "../../lib/careTime.js";
import { formatMoney, humanize, plural } from "../../lib/format.js";
import { bookingService } from "../../services/bookingService.js";
import { doctorAppointmentService } from "../../services/doctorAppointmentService.js";
import { groceryRequestService } from "../../services/groceryRequestService.js";
import { wellnessReportService } from "../../services/wellnessReportService.js";

const ASSIGNED_BOOKING_STATUSES = ["accepted", "confirmed"];
const VISIT_ROWS = 3;

/**
 * Lists the visits the caregiver should see on Today: every visit of today's
 * Bangladesh date, then the next ones, soonest first.
 * @param {object[]} bookings - Caregiver bookings.
 * @param {Date} now - The current instant.
 * @returns {Array<{key: string, booking: object, occurrence: object, start: Date, end: Date, isToday: boolean}>} Visits to show.
 * @sideEffects None.
 */
function collectVisits(bookings, now) {
  const todayKey = careDateKey(now);
  const today = [];
  const later = [];

  for (const booking of bookings) {
    if (!ASSIGNED_BOOKING_STATUSES.includes(booking.status)) {
      continue;
    }

    for (const occurrence of booking.occurrences || []) {
      const instants = slotToInstants(occurrence.date, occurrence.timeSlot);
      const dayKey = calendarDateKey(occurrence.date);

      if (!instants || !dayKey || dayKey < todayKey) {
        continue;
      }

      const visit = {
        key: `${booking._id}-${dayKey}-${occurrence.timeSlot}`,
        booking,
        occurrence,
        start: instants.start,
        end: instants.end,
        isToday: dayKey === todayKey,
      };

      (visit.isToday ? today : later).push(visit);
    }
  }

  const byStart = (left, right) => left.start - right.start;
  today.sort(byStart);
  later.sort(byStart);

  return [...today, ...later.slice(0, Math.max(1, VISIT_ROWS - today.length))];
}

/**
 * Picks the visit whose report is the page's primary action: the one in
 * progress, else the next one today, else the last one that ended today, else
 * the next visit.
 * @param {ReturnType<typeof collectVisits>} visits - Visits shown on Today.
 * @param {Date} now - The current instant.
 * @returns {string} Key of the lead visit, or "".
 * @sideEffects None.
 */
function findLeadVisitKey(visits, now) {
  const today = visits.filter((visit) => visit.isToday);
  const inProgress = today.find((visit) => visit.start <= now && now < visit.end);
  const nextToday = today.find((visit) => visit.start > now);
  const lead = inProgress || nextToday || today[today.length - 1] || visits[0];

  return lead ? lead.key : "";
}

/**
 * Works out the "Visits today" number card from the loaded bookings.
 * @param {ReturnType<typeof collectVisits>} visits - Visits shown on Today.
 * @param {Date} now - The current instant.
 * @returns {{value: string, note: string}} The figure and the line under it.
 * @sideEffects None.
 */
export function describeVisitsToday(visits, now) {
  const today = visits.filter((visit) => visit.isToday);
  const upcoming = today.find((visit) => visit.end > now);
  const later = visits.find((visit) => !visit.isToday);

  if (today.length > 0) {
    return {
      value: String(today.length),
      note: upcoming ? formatCareTimeRange(upcoming.start, upcoming.end) : "Done for today",
    };
  }

  return { value: "0", note: later ? `Next: ${formatCareDate(later.start)}` : "None booked" };
}

/**
 * Works out the "Awaiting my action" number card from the two waiting lists.
 * @param {number} escortCount - Doctor visits still to escort.
 * @param {number} essentialsCount - Essentials requests where the next step is the caregiver's.
 * @returns {{value: string, note: string}} The figure and the line under it.
 * @sideEffects None.
 */
export function describeAwaiting(escortCount, essentialsCount) {
  const parts = [];

  if (escortCount > 0) {
    parts.push(plural(escortCount, "doctor visit"));
  }

  if (essentialsCount > 0) {
    parts.push(`${essentialsCount} essentials`);
  }

  return { value: String(escortCount + essentialsCount), note: parts.join(", ") || "Nothing waiting" };
}

/**
 * Builds the link that opens the report editor for a visit. The editor accepts
 * `?assignment=<care assignment id>`; a booking does not carry that id, so the
 * assignment is matched by care recipient, preferring one whose dates cover the
 * visit. With no clear match the editor opens on its own default.
 * @param {ReturnType<typeof collectVisits>[number]} visit - The visit.
 * @param {object[]|null} assignments - Reportable assignments, when loaded.
 * @returns {string} Path to the report editor.
 * @sideEffects None.
 */
function buildReportPath(visit, assignments) {
  const recipientId = String(visit.booking.elderlyProfileId || visit.booking.elderlyProfile?.id || "");
  const candidates = (assignments || []).filter((item) => String(item.elderlyProfileId) === recipientId);
  const covering = candidates.filter((item) => {
    const start = toDate(item.startsAt);
    const end = toDate(item.endsAt);
    return start && start <= visit.end && (!end || end >= visit.start);
  });
  const match = covering.length === 1 ? covering[0] : candidates.length === 1 ? candidates[0] : null;

  return match
    ? `/caregiver/wellness-reports/new?assignment=${encodeURIComponent(match.id)}`
    : "/caregiver/wellness-reports/new";
}

/**
 * Builds the link to a recipient's task checklist (`?recipient=<elderly profile id>`).
 * @param {object} booking - The visit's booking.
 * @returns {string} Path to the tasks page.
 * @sideEffects None.
 */
function buildTasksPath(booking) {
  const recipientId = booking.elderlyProfileId || booking.elderlyProfile?.id;

  return recipientId ? `/caregiver/tasks?recipient=${encodeURIComponent(recipientId)}` : "/caregiver/tasks";
}

/**
 * Describes the essentials requests where the next step is the caregiver's.
 * approved (caregiver buys) → buy; purchasing → record the purchase;
 * purchased or out for delivery → confirm delivery.
 * @param {object} request - Essentials request.
 * @returns {{title: string, detail: string}|null} What to do, or null when the next step is the family's.
 * @sideEffects None.
 */
function describeEssentialsStep(request) {
  const recipient = request.elderly?.name || "the care recipient";
  const items = plural(request.items?.length || 0, "item");
  const budget = request.approvedBudget ? `up to ${formatMoney(request.approvedBudget)}` : "";

  if (request.status === "approved" && request.fulfillmentMethod === "caregiver-purchase") {
    return { title: `Buy ${items} for ${recipient}`, detail: budget ? `Approved, ${budget}` : "Approved" };
  }

  if (request.status === "purchasing") {
    return { title: `Record the purchase for ${recipient}`, detail: [items, budget].filter(Boolean).join(", ") };
  }

  if (request.status === "purchased") {
    return {
      title: `Confirm delivery to ${recipient}`,
      detail: request.actualTotal ? `Bought for ${formatMoney(request.actualTotal)}` : items,
    };
  }

  if (request.status === "out-for-delivery") {
    return { title: `Confirm delivery to ${recipient}`, detail: `${items}, ordered by the family` };
  }

  return null;
}

/**
 * The caregiver's Today page: booking requests to answer, today's and the next
 * visits, then doctor escorts and essentials where the next step is theirs.
 * Each list loads on its own, so one failure never blanks the others.
 * @returns {import("react").ReactElement} Today page content.
 * @sideEffects Loads bookings, doctor visits, essentials requests, the draft-report count and the reportable assignments.
 */
export function CaregiverDashboardPage() {
  const bookings = useAsync(
    () => bookingService.listCaregiverBookings().then((result) => result.bookings || []),
    [],
    { isEmpty: () => false },
  );
  const escorts = useAsync(
    () =>
      doctorAppointmentService
        .listAppointments()
        .then((result) => (result.appointments || []).filter((appointment) => appointment.status === "scheduled")),
    [],
  );
  const essentials = useAsync(
    () =>
      groceryRequestService
        .listCaregiverRequests({ page: 1, limit: 100 })
        .then((result) => (result.requests || []).filter((request) => describeEssentialsStep(request))),
    [],
  );
  const drafts = useAsync(
    () =>
      wellnessReportService
        .listMyReports({ status: "draft", page: 1, limit: 1 })
        .then((result) => result.pagination?.total || 0),
    [],
    { isEmpty: () => false },
  );

  // Only used to open the report editor on the right recipient; the page never waits for it.
  const assignments = useAsync(
    () => wellnessReportService.listAssignments().then((result) => result.assignments || []),
    [],
    { isEmpty: () => false },
  );

  // A number card that points at a panel on this page ("#cg-visits") scrolls to it.
  const location = useLocation();

  useEffect(() => {
    const target = location.hash ? document.getElementById(location.hash.slice(1)) : null;

    if (target) {
      target.scrollIntoView({ block: "start" });
      target.focus({ preventScroll: true });
    }
  }, [location.hash, location.key]);

  const now = new Date();
  const bookingsReady = bookings.status === "ready";
  const requests = bookingsReady ? bookings.data.filter((booking) => booking.status === "pending") : [];
  const visits = bookingsReady ? collectVisits(bookings.data, now) : [];
  const leadVisitKey = findLeadVisitKey(visits, now);
  const nothingWaiting = escorts.status === "empty" && essentials.status === "empty";

  const waitingReady =
    (escorts.status === "ready" || escorts.status === "empty")
    && (essentials.status === "ready" || essentials.status === "empty");
  const waitingFailed = escorts.status === "error" || essentials.status === "error";
  const visitsStat = bookingsReady ? describeVisitsToday(visits, now) : null;
  const awaitingStat = waitingReady
    ? describeAwaiting(escorts.data?.length || 0, essentials.data?.length || 0)
    : null;

  return (
    <>
      <PageHeader title="Today" meta={`${formatCareDate(now)}, ${CARE_ZONE_LABEL}`} />

      <div className="stats cg-stats">
        <StatCard
          className="cg-stat"
          to="#cg-visits"
          icon={CalendarIcon}
          label="Visits today"
          {...statProps(bookings.status, visitsStat?.value, visitsStat?.note)}
        />
        <StatCard
          className="cg-stat"
          to={requests.length > 0 ? "#cg-requests" : "/caregiver/bookings"}
          icon={ClockIcon}
          label="Requests waiting"
          {...statProps(
            bookings.status,
            String(requests.length),
            requests.length > 0 ? "For your answer" : "Nothing to answer",
          )}
        />
        <StatCard
          className="cg-stat"
          to="/caregiver/wellness-reports"
          icon={FileTextIcon}
          label="Reports to finish"
          {...statProps(drafts.status, String(drafts.data ?? 0), drafts.data > 0 ? "Drafts not sent" : "No drafts")}
        />
        <StatCard
          className="cg-stat"
          to="#cg-waiting"
          icon={ClipboardListIcon}
          label="Awaiting my action"
          {...statProps(
            waitingFailed ? "error" : waitingReady ? "ready" : "loading",
            awaitingStat?.value,
            awaitingStat?.note,
          )}
        />
      </div>

      <div className="cg-today">
        <div className="cg-today__main">
          {!bookingsReady && (
            <section className="panel cg-panel" aria-labelledby="cg-bookings-title">
              <h2 className="block__title" id="cg-bookings-title">Requests and visits</h2>
              <LoadState
                status={bookings.status}
                error={bookings.error}
                onRetry={bookings.reload}
                errorTitle="Your requests and visits did not load"
                loadingLabel="Loading requests and visits"
                skeleton={<SkeletonRows count={3} />}
              />
            </section>
          )}

          {bookingsReady && requests.length > 0 && (
            <section className="panel cg-panel" id="cg-requests" tabIndex={-1} aria-labelledby="cg-requests-title">
              <h2 className="block__title" id="cg-requests-title">
                Booking requests
                <span className="count">
                  {requests.length}
                  <span className="sr-only"> waiting for your answer</span>
                </span>
              </h2>
              <ul className="cg-plain-list">
                {requests.map((booking) => (
                  <BookingRequestItem
                    key={booking._id}
                    booking={booking}
                    onChanged={() => bookings.reload({ silent: true })}
                  />
                ))}
              </ul>
            </section>
          )}

          {bookingsReady && (
            <section className="panel cg-panel" id="cg-visits" tabIndex={-1} aria-labelledby="cg-visits-title">
              <h2 className="block__title" id="cg-visits-title">Today and next visits</h2>
              {visits.length === 0 ? (
                <p className="cg-quiet">No visits booked. A booking you accept appears here.</p>
              ) : (
                <ul className="cg-plain-list">
                  {visits.map((visit) => (
                    <VisitItem
                      key={visit.key}
                      visit={visit}
                      now={now}
                      isLead={visit.key === leadVisitKey}
                      reportPath={buildReportPath(visit, assignments.data)}
                    />
                  ))}
                </ul>
              )}
            </section>
          )}
        </div>

        <div className="cg-today__side" id="cg-waiting" tabIndex={-1}>
          {nothingWaiting ? (
            <section className="panel cg-panel" aria-labelledby="cg-waiting-title">
              <h2 className="block__title" id="cg-waiting-title">Waiting on you</h2>
              <p className="cg-quiet">Nothing is waiting on you.</p>
            </section>
          ) : (
            <>
              {escorts.status !== "empty" && (
                <section className="panel cg-panel" aria-labelledby="cg-escorts-title">
                  <h2 className="block__title" id="cg-escorts-title">Doctor visits to escort</h2>
                  <LoadState
                    status={escorts.status}
                    error={escorts.error}
                    onRetry={escorts.reload}
                    errorTitle="Doctor visits did not load"
                    loadingLabel="Loading doctor visits"
                    skeleton={<SkeletonRows count={1} />}
                  >
                    {() => (
                      <nav className="cg-links-list" aria-label="Doctor visits to escort">
                        {escorts.data.map((appointment) => (
                          <EscortRow key={appointment._id} appointment={appointment} now={now} />
                        ))}
                      </nav>
                    )}
                  </LoadState>
                </section>
              )}
              {essentials.status !== "empty" && (
                <section className="panel cg-panel" aria-labelledby="cg-essentials-title">
                  <h2 className="block__title" id="cg-essentials-title">Essentials waiting on you</h2>
                  <LoadState
                    status={essentials.status}
                    error={essentials.error}
                    onRetry={essentials.reload}
                    errorTitle="Essentials did not load"
                    loadingLabel="Loading essentials requests"
                    skeleton={<SkeletonRows count={2} />}
                  >
                    {() => (
                      <nav className="cg-links-list" aria-label="Essentials waiting for you">
                        {essentials.data.map((request) => (
                          <EssentialsRow key={request._id} request={request} />
                        ))}
                      </nav>
                    )}
                  </LoadState>
                </section>
              )}
            </>
          )}
        </div>

        {bookingsReady && (
          <div className="cg-today__week">
            <DashboardWeekStrip bookings={bookings.data} schedulePath="/caregiver/bookings" title="View schedule" />
          </div>
        )}

        <nav className="cg-links cg-today__links" aria-label="More of your work">
          <Link className="cg-links__link" to="/caregiver/reviews">Reviews</Link>
          <Link className="cg-links__link" to="/caregiver/profile">Profile</Link>
        </nav>
      </div>
    </>
  );
}

/**
 * The figure and note of a number card for the load state behind it: a
 * skeleton while loading, and "—" with "Did not load" after a failure — never a
 * zero that has not been confirmed by the server.
 * @param {"loading"|"error"|"empty"|"ready"} status - Load status of the data behind the number.
 * @param {string} [value] - The figure once loaded.
 * @param {string} [note] - The line under the figure once loaded.
 * @returns {{value: import("react").ReactNode, note: import("react").ReactNode}} Props for `StatCard`.
 * @sideEffects None.
 */
function statProps(status, value, note) {
  if (status === "loading") {
    return {
      value: (
        <>
          <span className="skeleton skeleton--text cg-stat__skeleton" aria-hidden="true" />
          <span className="sr-only">Loading</span>
        </>
      ),
      note: "\u00a0",
    };
  }

  if (status === "error") {
    return { value: null, note: "Did not load" };
  }

  return { value, note };
}

/**
 * One visit: who, which service and when, with "Write report" and "Tasks".
 * The lead visit carries the page's primary action.
 * @param {{visit: ReturnType<typeof collectVisits>[number], now: Date, isLead: boolean, reportPath: string}} props - The visit, the current instant, whether it is the lead visit, and the report editor link for it.
 * @returns {import("react").ReactElement} List item for the visit.
 * @sideEffects None.
 */
function VisitItem({ visit, now, isLead, reportPath }) {
  const { booking, occurrence } = visit;
  const recipient = booking.elderlyProfile?.name || "Care recipient";
  const isNow = visit.start <= now && now < visit.end;
  const tasksPath = buildTasksPath(booking);
  const showReport = isLead || visit.isToday;

  return (
    <li className={showReport ? "cg-visit" : "cg-visit cg-visit--later"}>
      <div className="cg-visit__main">
        <p className="cg-visit__when">
          {visit.isToday ? "Today, " : ""}
          <VisitTime
            date={occurrence.date}
            slot={occurrence.timeSlot}
            part={visit.isToday ? "time" : "both"}
            zoneLabel="none"
          />
          {isNow && <StatusTag tone="info" label="Now" className="cg-visit__tag" />}
        </p>
        <p className="cg-visit__who">
          <span className="cg-visit__name">{recipient}</span>
          {" · "}
          {humanize(booking.serviceType)}
          {showReport && <> · {CARE_ZONE_LABEL}</>}
        </p>
      </div>
      <div className="cg-visit__actions">
        {showReport && (
          <Link className={isLead ? "button button--primary" : "button button--secondary"} to={reportPath}>
            Write report
          </Link>
        )}
        <Link className="button button--secondary" to={tasksPath}>
          Tasks
        </Link>
      </div>
    </li>
  );
}

/**
 * A doctor visit the caregiver is assigned to escort. Opens the doctor visits
 * page, where it is marked completed or declined.
 * @param {{appointment: object, now: Date}} props - The scheduled appointment and the current instant.
 * @returns {import("react").ReactElement} Row link.
 * @sideEffects None.
 */
function EscortRow({ appointment, now }) {
  const person = appointment.elderlyId?.personalInformation;
  const recipient = person?.preferredName || person?.fullName || "the care recipient";
  const when = toDate(appointment.appointmentDate);
  const isPast = Boolean(when) && when < now;

  return (
    <Link className="cg-links-list__row" to="/caregiver/doctor-visits">
      <span className="icon-tile cg-links-list__icon">
        <StethoscopeIcon size={18} aria-hidden="true" />
      </span>
      <span className="cg-links-list__text">
        <span className="cg-links-list__title">
          Escort {recipient} to {appointment.doctorName}
        </span>
        <span className="cg-links-list__sub">
          <VisitTime value={appointment.appointmentDate} />
        </span>
        <span className="cg-links-list__sub">{[appointment.specialty, appointment.clinicName].filter(Boolean).join(", ")}</span>
        {isPast && <StatusTag tone="attention" label="Mark completed or decline" className="cg-links-list__tag" />}
      </span>
      <ChevronRightIcon size={18} aria-hidden="true" className="cg-links-list__chevron" />
    </Link>
  );
}

/**
 * An essentials request whose next step is the caregiver's. Opens the
 * essentials page, where the step is carried out.
 * @param {{request: object}} props - The request.
 * @returns {import("react").ReactElement} Row link.
 * @sideEffects None.
 */
function EssentialsRow({ request }) {
  const step = describeEssentialsStep(request);

  return (
    <Link className="cg-links-list__row" to="/caregiver/groceries">
      <span className="icon-tile cg-links-list__icon">
        <ShoppingBasketIcon size={18} aria-hidden="true" />
      </span>
      <span className="cg-links-list__text">
        <span className="cg-links-list__title">{step.title}</span>
        <span className="cg-links-list__sub">
          {step.detail}
          {request.neededBy && request.status !== "purchased" && (
            <>
              {" · needed by "}
              <VisitTime value={request.neededBy} part="date" />
            </>
          )}
        </span>
        {request.urgency === "urgent" && <StatusTag status="urgent" domain="urgency" className="cg-links-list__tag" />}
      </span>
      <ChevronRightIcon size={18} aria-hidden="true" className="cg-links-list__chevron" />
    </Link>
  );
}
