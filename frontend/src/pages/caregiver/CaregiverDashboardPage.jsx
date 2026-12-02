import { useEffect, useState } from "react";
import { Link, useLocation } from "react-router-dom";
import { Button } from "../../components/Button.jsx";
import { BookingRequestItem } from "../../components/caregiver/BookingRequestItem.jsx";
import { describePerson, visitTasksPath } from "../../components/caregiver/visitTasksModel.js";
import { BlockError } from "../../components/dashboard/TodayBlocks.jsx";
import { TodoList, TodoRow } from "../../components/dashboard/TodoList.jsx";
import {
  CalendarIcon,
  CheckIcon,
  ClipboardListIcon,
  ClockIcon,
  FileTextIcon,
  MapPinIcon,
  ShoppingBasketIcon,
  StethoscopeIcon,
} from "../../components/Icons.jsx";
import { ConfirmDialog } from "../../components/ui/ConfirmDialog.jsx";
import { SkeletonRows, SkeletonText } from "../../components/ui/LoadState.jsx";
import { PageHeader } from "../../components/ui/PageHeader.jsx";
import { StatCard } from "../../components/ui/StatCard.jsx";
import { StatusTag } from "../../components/ui/StatusTag.jsx";
import { VisitTime } from "../../components/ui/VisitTime.jsx";
import { useToast } from "../../context/ToastContext.jsx";
import { useAsync } from "../../hooks/useAsync.js";
import {
  CARE_ZONE_LABEL,
  calendarDateKey,
  careDateKey,
  formatCalendarDate,
  formatCareDate,
  formatCareTime,
  formatCareTimeRange,
  slotToInstants,
  toDate,
} from "../../lib/careTime.js";
import { formatMoney, getErrorMessage, humanize, plural } from "../../lib/format.js";
import { personName } from "../../lib/personName.js";
import { bookingService } from "../../services/bookingService.js";
import { caregiverService } from "../../services/caregiverService.js";
import { doctorAppointmentService } from "../../services/doctorAppointmentService.js";
import { groceryRequestService } from "../../services/groceryRequestService.js";
import { wellnessReportService } from "../../services/wellnessReportService.js";

const ASSIGNED_BOOKING_STATUSES = ["accepted", "confirmed"];
const VISIT_ROWS = 4;
const DAY_MS = 24 * 60 * 60 * 1000;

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
 * Works out the "To do" number card: how many things wait for the caregiver,
 * and what they are, in a few words ("1 request, 1 report and 5 more").
 * @param {{requests: number, drafts: number, escorts: number, essentials: number}} counts - Items in each group.
 * @returns {{value: string, note: string}} The figure and the line under it.
 * @sideEffects None.
 */
export function describeTodo({ requests, drafts, escorts, essentials }) {
  const parts = [
    requests > 0 && { count: requests, text: plural(requests, "request") },
    drafts > 0 && { count: drafts, text: plural(drafts, "report") },
    escorts > 0 && { count: escorts, text: plural(escorts, "doctor visit") },
    essentials > 0 && { count: essentials, text: `${essentials} essentials` },
  ].filter(Boolean);
  const total = requests + drafts + escorts + essentials;

  if (parts.length === 0) {
    return { value: "0", note: "Nothing waiting" };
  }

  if (parts.length <= 2) {
    return { value: String(total), note: parts.map((part) => part.text).join(", ") };
  }

  const rest = parts.slice(2).reduce((sum, part) => sum + part.count, 0);

  return { value: String(total), note: `${parts[0].text}, ${parts[1].text} and ${rest} more` };
}

/**
 * Counts the caregiver's visits in this Bangladesh week (Monday to Sunday) and
 * how many of them are today or later.
 * @param {object[]} bookings - Caregiver bookings.
 * @param {Date} now - The current instant.
 * @returns {{total: number, left: number}} Visits this week, and those still to come.
 * @sideEffects None.
 */
export function countWeekVisits(bookings, now) {
  const todayKey = careDateKey(now);
  const today = new Date(`${todayKey}T00:00:00Z`);
  const monday = new Date(today.getTime() - ((today.getUTCDay() + 6) % 7) * DAY_MS);
  const firstKey = calendarDateKey(monday);
  const lastKey = calendarDateKey(new Date(monday.getTime() + 6 * DAY_MS));
  let total = 0;
  let left = 0;

  for (const booking of bookings) {
    if (!ASSIGNED_BOOKING_STATUSES.includes(booking.status)) {
      continue;
    }

    for (const occurrence of booking.occurrences || []) {
      const key = calendarDateKey(occurrence.date);

      if (key && key >= firstKey && key <= lastKey) {
        total += 1;
        left += key >= todayKey ? 1 : 0;
      }
    }
  }

  return { total, left };
}

/**
 * Finds the caregiver's unsent report for this visit: same person, same day.
 * @param {ReturnType<typeof collectVisits>[number]} visit - The visit.
 * @param {object[]|null} drafts - The caregiver's draft reports.
 * @returns {object|null} The draft, or null.
 * @sideEffects None.
 */
function findDraft(visit, drafts) {
  const recipientId = String(visit.booking.elderlyProfileId || visit.booking.elderlyProfile?.id || "");
  const dayKey = calendarDateKey(visit.occurrence.date);

  return (drafts || []).find((draft) => (
    String(draft.elderlyProfileId?._id || draft.elderlyProfileId || "") === recipientId
    && (!draft.visitDate || calendarDateKey(draft.visitDate) === dayKey)
  )) || null;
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
 * Builds the link that opens this visit's checklist on the Tasks page.
 * @param {object} booking - The visit's booking.
 * @param {object} occurrence - The visit day ({date, timeSlot}).
 * @returns {string} Path to the tasks page with the visit open.
 * @sideEffects None.
 */
function buildTasksPath(booking, occurrence) {
  return visitTasksPath(String(booking.elderlyProfileId || booking.elderlyProfile?.id || ""), occurrence?.date);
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
  const recipient = personName(request.elderly, "the care recipient");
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
 * The caregiver's Today page, in the order a caregiver needs it: three number
 * cards; the visit now (or next) with its address, "Write report" and "Tasks";
 * one "To do" list (booking requests to answer, reports not sent, doctor visits
 * to escort, essentials to buy or deliver); and the visits coming up.
 * Each list loads on its own, so one failure never blanks the others.
 * @returns {import("react").ReactElement} Today page content.
 * @sideEffects Loads bookings, doctor visits, essentials requests, draft reports and the reportable assignments.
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
    { isEmpty: () => false },
  );
  const essentials = useAsync(
    () =>
      groceryRequestService
        .listCaregiverRequests({ page: 1, limit: 100 })
        .then((result) => (result.requests || []).filter((request) => describeEssentialsStep(request))),
    [],
    { isEmpty: () => false },
  );
  const drafts = useAsync(
    () =>
      wellnessReportService
        .listMyReports({ status: "draft", page: 1, limit: 10 })
        .then((result) => result.reports || []),
    [],
    { isEmpty: () => false },
  );

  // Only for the joining fee: the panel shows while it is due.
  const application = useAsync(
    () => caregiverService.getApplication().then((result) => result.application || null),
    [],
    { isEmpty: () => false },
  );

  // Only used to open the report editor on the right recipient; the page never waits for it.
  const assignments = useAsync(
    () => wellnessReportService.listAssignments().then((result) => result.assignments || []),
    [],
    { isEmpty: () => false },
  );

  // A number card that points at a panel on this page ("#cg-todo") scrolls to it.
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
  const leadVisit = visits.find((visit) => visit.key === leadVisitKey) || null;
  const laterVisits = visits.filter((visit) => visit.key !== leadVisitKey).slice(0, VISIT_ROWS - 1);

  const sources = [bookings, drafts, escorts, essentials];
  const todoLoading = sources.some((source) => source.status === "loading");
  const todoFailures = [
    bookings.status === "error" && { key: "requests", what: "Booking requests", error: bookings.error, onRetry: bookings.reload },
    drafts.status === "error" && { key: "drafts", what: "Unsent reports", error: drafts.error, onRetry: drafts.reload },
    escorts.status === "error" && { key: "escorts", what: "Doctor visits", error: escorts.error, onRetry: escorts.reload },
    essentials.status === "error" && { key: "essentials", what: "Essentials", error: essentials.error, onRetry: essentials.reload },
  ].filter(Boolean);
  const draftList = drafts.data || [];
  const escortList = escorts.data || [];
  const essentialsList = essentials.data || [];
  const todoCount = requests.length + draftList.length + escortList.length + essentialsList.length;

  const visitsStat = bookingsReady ? describeVisitsToday(visits, now) : null;
  const week = bookingsReady ? countWeekVisits(bookings.data, now) : null;
  const todoStat = describeTodo({
    requests: requests.length,
    drafts: draftList.length,
    escorts: escortList.length,
    essentials: essentialsList.length,
  });
  let todoStatus = todoLoading ? "loading" : "ready";

  if (!todoLoading && todoFailures.length > 0) {
    todoStatus = "error";
  }

  return (
    <>
      <PageHeader title="Today" meta={`${formatCareDate(now)}, ${CARE_ZONE_LABEL}`} />

      {application.data?.joiningFee?.status === "unpaid" && (
        <JoiningFeePanel
          fee={application.data.joiningFee}
          onPaid={(updated) => application.setData(updated)}
        />
      )}

      <div className="stats cg-stats">
        <StatCard
          className="cg-stat"
          to="#cg-now"
          icon={ClockIcon}
          label="Visits today"
          {...statProps(bookings.status, visitsStat?.value, visitsStat?.note)}
        />
        <StatCard
          className="cg-stat"
          to="#cg-todo"
          icon={ClipboardListIcon}
          label="To do"
          {...statProps(todoStatus, todoStat.value, todoStat.note)}
        />
        <StatCard
          className="cg-stat"
          to="/caregiver/bookings"
          icon={CalendarIcon}
          label="This week"
          {...statProps(
            bookings.status,
            week ? String(week.total) : "",
            week && week.total > 0 ? `${week.left} still to come` : "No visits this week",
          )}
        />
      </div>

      <div className="cg-today">
        <section className="panel cg-panel cg-now" id="cg-now" tabIndex={-1} aria-labelledby="cg-now-title" aria-busy={bookings.status === "loading" || undefined}>
          {bookings.status === "loading" && (
            <>
              <h2 className="block__title" id="cg-now-title">Your visit</h2>
              <div role="status">
                <span className="sr-only">Loading your visits</span>
                <div aria-hidden="true"><SkeletonText lines={3} /></div>
              </div>
            </>
          )}
          {bookings.status === "error" && (
            <>
              <h2 className="block__title" id="cg-now-title">Your visit</h2>
              <BlockError what="Your visits" error={bookings.error} onRetry={bookings.reload} />
            </>
          )}
          {bookingsReady && !leadVisit && (
            <>
              <h2 className="block__title" id="cg-now-title">Your visit</h2>
              <p className="cg-quiet">No visits booked. When you accept a booking request, the visit appears here.</p>
            </>
          )}
          {bookingsReady && leadVisit && (
            <LeadVisit
              visit={leadVisit}
              now={now}
              draft={findDraft(leadVisit, drafts.data)}
              reportPath={buildReportPath(leadVisit, assignments.data)}
              onBookingUpdated={(updated) => bookings.setData((list) => (list || []).map((booking) => (
                booking._id === updated._id ? updated : booking
              )))}
            />
          )}
        </section>

        <section className="panel cg-panel cg-todo" id="cg-todo" tabIndex={-1} aria-labelledby="cg-todo-title" aria-busy={todoLoading || undefined}>
          <h2 className="block__title" id="cg-todo-title">
            To do
            {!todoLoading && todoFailures.length === 0 && todoCount > 0 && (
              <span className="count">
                {todoCount}
                <span className="sr-only"> waiting for you</span>
              </span>
            )}
          </h2>

          {!todoLoading && todoFailures.length === 0 && todoCount === 0 && (
            <p className="cg-quiet">Nothing is waiting for you. New requests and errands appear here.</p>
          )}

          {todoCount > 0 && (
            <TodoList label="To do">
              {requests.map((booking) => (
                <BookingRequestItem
                  key={booking._id}
                  booking={booking}
                  kicker="New booking request"
                  onChanged={() => bookings.reload({ silent: true })}
                />
              ))}
              {draftList.map((draft) => (
                <TodoRow
                  key={draft._id}
                  icon={FileTextIcon}
                  tone="attention"
                  title={`Finish the report for ${personName(draft.elderly, "your client")}`}
                  sub={draft.visitDate ? `Visit on ${formatCalendarDate(draft.visitDate)} · not sent yet` : "Not sent yet"}
                  to={`/caregiver/wellness-reports/${draft._id}/edit`}
                  action="Continue"
                />
              ))}
              {escortList.map((appointment) => (
                <EscortRow key={appointment._id} appointment={appointment} now={now} />
              ))}
              {essentialsList.map((request) => (
                <EssentialsRow key={request._id} request={request} />
              ))}
            </TodoList>
          )}

          {todoLoading && (
            <div role="status">
              <span className="sr-only">Checking what is waiting for you</span>
              <div aria-hidden="true"><SkeletonRows count={todoCount > 0 ? 1 : 2} /></div>
            </div>
          )}

          {todoFailures.map((failure) => (
            <BlockError key={failure.key} what={failure.what} error={failure.error} onRetry={failure.onRetry} />
          ))}
        </section>

        {bookingsReady && (
          <section className="panel cg-panel cg-coming" aria-labelledby="cg-coming-title">
            <div className="cg-panel__head">
              <h2 className="block__title" id="cg-coming-title">Coming up</h2>
              <Link className="cg-panel__link" to="/caregiver/bookings">Full schedule</Link>
            </div>
            {laterVisits.length === 0 ? (
              <p className="cg-quiet">Nothing else is booked yet.</p>
            ) : (
              <TodoList label="Coming up">
                {laterVisits.map((visit) => (
                  <TodoRow
                    key={visit.key}
                    icon={CalendarIcon}
                    title={`${visit.isToday ? "Today" : formatCareDate(visit.start)}, ${formatCareTimeRange(visit.start, visit.end)}`}
                    sub={[
                      describePerson(visit.booking.elderlyProfile).name,
                      humanize(visit.booking.serviceType),
                      describePerson(visit.booking.elderlyProfile).area,
                    ].filter(Boolean).join(" · ")}
                    to={buildTasksPath(visit.booking, visit.occurrence)}
                    action="Tasks"
                  />
                ))}
              </TodoList>
            )}
          </section>
        )}
      </div>
    </>
  );
}

/**
 * Says what did not happen, then why: the server's own reason for a refused
 * request ("Your arrival is already recorded."), or "<what failed> <why>" when
 * the request never got an answer ("Your arrival was not sent. We can't reach
 * the server…").
 * @param {unknown} requestError - The failure.
 * @param {string} whatFailed - One sentence saying what did not happen.
 * @returns {string} Message for the caregiver.
 * @sideEffects None.
 */
function explainFailure(requestError, whatFailed) {
  const message = getErrorMessage(requestError, `${whatFailed} Please try again.`);
  const answered = Boolean(requestError?.response) && requestError.response.status < 500;

  return answered || message.startsWith(whatFailed) ? message : `${whatFailed} ${message}`;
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
 * The visit the caregiver needs now: the one under way, else the next one today,
 * else the last one that ended today, else the next visit. Its time is the
 * biggest line on the page, then who and where (with the address and a maps
 * link), then "Write report" (or "Continue report" when a draft exists) and
 * "Tasks". On the day, "I've arrived" and then "I've left" tell the family, in
 * one tap each. A visit on a later day has no report or arrival button yet.
 * @param {{visit: ReturnType<typeof collectVisits>[number], now: Date, draft: object|null, reportPath: string, onBookingUpdated: (booking: object) => void}} props - The visit, the current instant, its unsent report if any, the report editor link, and a callback with the booking after an arrival or leaving is recorded.
 * @returns {import("react").ReactElement} The panel's content.
 * @sideEffects Records arrival or leaving through the API and shows a toast.
 */
function LeadVisit({ visit, now, draft, reportPath, onBookingUpdated }) {
  const { showToast } = useToast();
  const [pending, setPending] = useState("");
  const [error, setError] = useState("");
  const { booking, occurrence } = visit;
  const arrivedAt = occurrence.arrivedAt || null;
  const leftAt = occurrence.leftAt || null;

  /**
   * Tells the family the caregiver has arrived or left.
   * @param {"arrived"|"left"} event - What happened.
   * @returns {Promise<void>}
   * @sideEffects Calls the API, updates the loaded booking, shows a toast.
   */
  async function record(event) {
    setPending(event);
    setError("");

    try {
      const result = await bookingService.recordVisitPresence(booking._id, {
        date: calendarDateKey(occurrence.date),
        timeSlot: occurrence.timeSlot,
        event,
      });
      onBookingUpdated(result.booking);
      showToast(result.message, "success");
    } catch (requestError) {
      setError(explainFailure(requestError, event === "arrived" ? "Your arrival was not sent." : "Your leaving was not sent."));
    } finally {
      setPending("");
    }
  }

  const person = describePerson(booking.elderlyProfile);
  const isNow = visit.start <= now && now < visit.end;
  const isOver = visit.isToday && visit.end <= now;
  const tasksPath = buildTasksPath(booking, occurrence);
  let heading = "Next visit";

  if (isNow) {
    heading = "Visit now";
  } else if (isOver) {
    heading = "Today's visit, finished";
  }

  const when = visit.isToday
    ? `Today, ${formatCareTimeRange(visit.start, visit.end)}`
    : `${formatCareDate(visit.start)}, ${formatCareTimeRange(visit.start, visit.end)}`;
  const where = person.address || person.area;

  return (
    <>
      <div className="cg-now__head">
        <h2 className="block__title" id="cg-now-title">{heading}</h2>
        {isNow && <StatusTag tone="info" label="Now" />}
      </div>
      <p className="cg-now__when">{when}</p>
      <p className="cg-now__who">
        <span className="cg-now__name">{person.name}</span>
        <span className="cg-now__service">{humanize(booking.serviceType)}</span>
      </p>
      {where && (
        <p className="cg-now__where">
          <MapPinIcon size={16} aria-hidden="true" className="cg-now__pin" />
          <span>
            {where}
            {person.mapsUrl && (
              <>
                {" · "}
                <a href={person.mapsUrl} target="_blank" rel="noopener noreferrer">
                  Open in Maps<span className="sr-only"> (opens in a new tab)</span>
                </a>
              </>
            )}
          </span>
        </p>
      )}
      {arrivedAt && (
        <p className="cg-now__presence">
          <CheckIcon size={16} aria-hidden="true" />
          <span>
            Arrived at {formatCareTime(arrivedAt)}
            {leftAt ? `, left at ${formatCareTime(leftAt)}` : ""}. The family can see this.
          </span>
        </p>
      )}
      <div className="cg-now__actions">
        {visit.isToday && !arrivedAt && (
          <Button type="button" isLoading={pending === "arrived"} disabled={Boolean(pending)} onClick={() => record("arrived")}>
            I&rsquo;ve arrived
          </Button>
        )}
        {visit.isToday && (
          <Link
            className={arrivedAt ? "button button--primary" : "button button--secondary"}
            to={draft ? `/caregiver/wellness-reports/${draft._id}/edit` : reportPath}
          >
            {draft ? "Continue report" : "Write report"}
          </Link>
        )}
        <Link className={visit.isToday ? "button button--secondary" : "button button--primary"} to={tasksPath}>
          Tasks
        </Link>
        {visit.isToday && arrivedAt && !leftAt && (
          <Button
            type="button"
            variant="secondary"
            isLoading={pending === "left"}
            disabled={Boolean(pending)}
            onClick={() => record("left")}
          >
            I&rsquo;ve left
          </Button>
        )}
      </div>
      {error && <p className="cg-now__error" role="alert">{error}</p>}
    </>
  );
}

/**
 * Shown on Today while the joining fee is due (after approval): what it is, that
 * it is paid once, and one button. Payment is simulated in this prototype.
 * @param {{fee: {amount: number}, onPaid: (application: object) => void}} props - The fee due and a callback with the updated application.
 * @returns {import("react").ReactElement} The panel.
 * @sideEffects Calls the payment API and shows a toast.
 */
function JoiningFeePanel({ fee, onPaid }) {
  const { showToast } = useToast();
  const [isConfirming, setIsConfirming] = useState(false);
  const [isPaying, setIsPaying] = useState(false);
  const [error, setError] = useState("");
  const amount = formatMoney(fee.amount);

  /**
   * Pays the fee after the caregiver confirms.
   * @returns {Promise<void>}
   * @sideEffects Calls the API, shows a toast, hands the updated application back.
   */
  async function pay() {
    setIsPaying(true);
    setError("");

    try {
      const result = await caregiverService.payJoiningFee();
      setIsConfirming(false);
      showToast(result.message, "success");
      onPaid(result.application);
    } catch (requestError) {
      setIsConfirming(false);
      setError(explainFailure(requestError, "The payment did not go through. Nothing was charged."));
    } finally {
      setIsPaying(false);
    }
  }

  return (
    <section className="panel cg-fee" aria-labelledby="cg-fee-title">
      <div className="cg-fee__text">
        <h2 className="block__title" id="cg-fee-title">One step left: the joining fee</h2>
        <p className="cg-quiet">
          Your application is approved. Pay the one-time joining fee of {amount} and families can find and book
          you. You pay it once; nothing renews.
        </p>
        {error && <p className="cg-now__error" role="alert">{error}</p>}
      </div>
      <Button type="button" className="cg-fee__pay" onClick={() => setIsConfirming(true)} disabled={isPaying}>
        Pay {amount}
      </Button>
      <ConfirmDialog
        open={isConfirming}
        title={`Pay the ${amount} joining fee?`}
        body="This is a prototype: no card is needed and no money is taken. Families can book you straight after."
        confirmLabel={`Pay ${amount}`}
        busy={isPaying}
        onConfirm={pay}
        onCancel={() => setIsConfirming(false)}
      />
    </section>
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
  const recipient = personName(appointment.elderlyId, "the care recipient");
  const when = toDate(appointment.appointmentDate);
  const isPast = Boolean(when) && when < now;

  return (
    <TodoRow
      icon={StethoscopeIcon}
      title={`Go with ${recipient} to ${appointment.doctorName}`}
      tag={isPast ? "Mark completed or decline" : ""}
      tagTone="attention"
      sub={(
        <>
          <VisitTime value={appointment.appointmentDate} zoneLabel="none" />
          {appointment.clinicName ? ` · ${appointment.clinicName}` : ""}
        </>
      )}
      to="/caregiver/doctor-visits"
      action="Open"
    />
  );
}

/**
 * An essentials request whose next step is the caregiver's. Opens the
 * essentials page, where the step is carried out.
 * @param {{request: object}} props - The request.
 * @returns {import("react").ReactElement} Row.
 * @sideEffects None.
 */
function EssentialsRow({ request }) {
  const step = describeEssentialsStep(request);

  return (
    <TodoRow
      icon={ShoppingBasketIcon}
      title={step.title}
      tag={request.urgency === "urgent" ? "Urgent" : ""}
      sub={(
        <>
          {step.detail}
          {request.neededBy && request.status !== "purchased" && (
            <>
              {" · needed by "}
              <VisitTime value={request.neededBy} part="date" />
            </>
          )}
        </>
      )}
      to={`/caregiver/groceries/${request._id}`}
      action="Open"
    />
  );
}
