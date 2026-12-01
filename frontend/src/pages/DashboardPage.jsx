import { useState } from "react";
import { Link } from "react-router-dom";
import { CaregiverFeedbackModal } from "../components/booking/CaregiverFeedbackModal.jsx";
import { DashboardWeekStrip } from "../components/dashboard/DashboardWeekStrip.jsx";
import {
  BlockError,
  CareTeamPanel,
  LatestReportPanel,
  NeedsYouPanel,
  ProfileGapsPanel,
  RecentReportsPanel,
  TodayStat,
} from "../components/dashboard/TodayBlocks.jsx";
import { composeStatus } from "../components/dashboard/statusSentence.js";
import {
  bookingsForProfile,
  buildCareTeam,
  buildNeedsYou,
  dayLabel,
  listUpcomingVisits,
  serviceWords,
  shortName,
  summariseNeeds,
  summariseReadings,
} from "../components/dashboard/todayModel.js";
import { getMissingDetails } from "../components/elderly/profileOptions.js";
import { BloodIcon, CalendarIcon, ClipboardListIcon, HeartPulseIcon } from "../components/Icons.jsx";
import { LoadState, SkeletonRows, SkeletonText } from "../components/ui/LoadState.jsx";
import { PageHeader } from "../components/ui/PageHeader.jsx";
import { getRecipientName, useRecipient } from "../context/RecipientContext.jsx";
import { useSubscription } from "../context/SubscriptionContext.jsx";
import { useToast } from "../context/ToastContext.jsx";
import { useAsync } from "../hooks/useAsync.js";
import { useMediaQuery } from "../hooks/useMediaQuery.js";
import {
  CARE_ZONE_LABEL,
  formatCareTime,
  formatCareTimeRange,
  formatLocalTime,
  formatLocalTimeRange,
  isViewerInCareZone,
} from "../lib/careTime.js";
import { normalizeApiError } from "../services/api.js";
import { bookingService } from "../services/bookingService.js";
import { doctorAppointmentService } from "../services/doctorAppointmentService.js";
import { groceryRequestService } from "../services/groceryRequestService.js";
import { subscriptionService } from "../services/subscriptionService.js";
import { wellnessAlertService } from "../services/wellnessAlertService.js";
import { wellnessReportService } from "../services/wellnessReportService.js";

const REPORTS_LOADED = 10;
const RECENT_REPORT_ROWS = 5;
const NEVER_EMPTY = { isEmpty: () => false };
const AGREED_STATUSES = ["accepted", "confirmed", "completed"];

/**
 * Maps a `useAsync` status onto the three states a Today block draws.
 * A successful empty answer is "ready": each block words its own empty state.
 * @param {"loading"|"error"|"empty"|"ready"} status - Status from `useAsync`.
 * @returns {"loading"|"error"|"ready"} Block state.
 * @sideEffects None.
 */
function blockStatus(status) {
  return status === "empty" ? "ready" : status;
}

/**
 * The family's Today page: number cards for the selected parent (next visit,
 * blood pressure, blood sugar, what needs you), then what the newest visit
 * report says and what is waiting for this family member.
 *
 * Everything is about the parent chosen in the shell (`useRecipient().current`)
 * except "Needs you", which spans every parent and names the parent on each row.
 * Every source loads and fails on its own: a failed request shows an error with
 * its own Retry in the card or panel it feeds, never a zero and never "nothing
 * here". Nothing opens by itself on load: rating a finished booking and the
 * plan reminder are rows in "Needs you".
 *
 * @returns {import("react").ReactElement} Today.
 * @sideEffects Loads visit reports, bookings, essentials requests, doctor visits and wellness alerts; may hide the plan reminder for a day.
 */
export function DashboardPage() {
  const { profiles, current, status: recipientStatus, reload: reloadRecipients } = useRecipient();
  const subscription = useSubscription();
  const { showToast } = useToast();
  // Read once: the two clocks state the time the page was opened, they do not tick.
  const [now] = useState(() => new Date());
  const isWide = useMediaQuery("(min-width: 900px)");
  const [ratingBooking, setRatingBooking] = useState(null);
  const [isSnoozing, setIsSnoozing] = useState(false);

  const currentId = current?._id || "";
  const profileIds = profiles.map((profile) => profile._id).join(",");
  // Wellness alerts are a Premium feature. Unknown access is not "no access":
  // the request is made and the server's PREMIUM_REQUIRED answer decides.
  const alertsAreGated = subscription.isPremium === false;

  const reports = useAsync(
    async () => (await wellnessReportService.listElderlyReports(currentId, { limit: REPORTS_LOADED })).reports || [],
    [currentId],
    { enabled: Boolean(currentId) },
  );
  const bookings = useAsync(async () => (await bookingService.listMyBookings()).bookings || [], [], NEVER_EMPTY);
  const requests = useAsync(
    async () => (await groceryRequestService.listFamilyRequests({ limit: 100 })).requests || [],
    [],
    NEVER_EMPTY,
  );
  const appointments = useAsync(
    async () => (await doctorAppointmentService.listAppointments()).appointments || [],
    [],
    NEVER_EMPTY,
  );
  const alerts = useAsync(
    () => Promise.all(
      profiles.map(async (profile) => {
        try {
          const data = await wellnessAlertService.listAlerts(profile._id, { status: "active", limit: 20 });
          return { profile, alerts: data.alerts || [] };
        } catch (error) {
          if (normalizeApiError(error).details?.code === "PREMIUM_REQUIRED") {
            return { profile, alerts: [] };
          }

          throw error;
        }
      }),
    ),
    [profileIds, alertsAreGated],
    { ...NEVER_EMPTY, enabled: Boolean(profileIds) && subscription.status !== "loading" && !alertsAreGated },
  );

  /**
   * Hides the plan reminder for one day ("Remind me tomorrow").
   * @param {string} reminderId - The reminder notification.
   * @returns {Promise<void>}
   * @sideEffects Calls the dismissal API, refreshes the shared subscription state, shows a toast.
   */
  async function snoozePlanReminder(reminderId) {
    setIsSnoozing(true);

    try {
      await subscriptionService.dismissReminder(reminderId, 24);
      await subscription.refreshSubscription();
      showToast("We will remind you again tomorrow.", "success");
    } catch (error) {
      showToast(normalizeApiError(error).message, "error");
    } finally {
      setIsSnoozing(false);
    }
  }

  /**
   * Records a saved rating on the loaded booking so its row leaves "Needs you".
   * @param {{review?: object, complaint?: object}} result - Saved feedback.
   * @returns {void}
   * @sideEffects Updates the loaded bookings and closes the dialog.
   */
  function handleFeedbackSaved(result) {
    const bookingId = ratingBooking?._id;

    bookings.setData((list) => (list || []).map((booking) => (
      booking._id === bookingId
        ? { ...booking, review: result.review || booking.review, complaint: result.complaint || booking.complaint }
        : booking
    )));
    setRatingBooking(null);
  }

  if (recipientStatus !== "ready" || !current) {
    const status = recipientStatus === "error" ? "error" : recipientStatus === "ready" ? "empty" : "loading";

    return (
      <>
        <PageHeader title="Today" />
        <LoadState
          status={status}
          onRetry={reloadRecipients}
          errorTitle="Your parents did not load"
          skeleton={<SkeletonText lines={4} />}
          empty={{
            title: "No parent has been added yet",
            body: "Add the person you are caring for. Their visits, reports and needs appear here.",
            action: <Link className="button button--primary" to="/elderly-profiles/new">Add a parent</Link>,
          }}
        />
      </>
    );
  }

  const parentName = getRecipientName(current);
  const district = current.personalInformation?.district || "";
  const reportList = reports.data || [];
  const newestReport = reportList[0] || null;
  const reportsStatus = blockStatus(reports.status);
  const bookingsStatus = blockStatus(bookings.status);
  const parentBookings = bookings.data ? bookingsForProfile(bookings.data, currentId) : [];
  const nextVisit = listUpcomingVisits(parentBookings, now)[0] || null;
  const pendingRequest = parentBookings.find((booking) => booking.status === "pending") || null;
  const care = reportsStatus === "ready" ? composeStatus(newestReport, now) : null;
  const readings = summariseReadings(reportList);
  const pressure = readings.find((reading) => reading.key === "bloodPressure") || null;
  const sugar = readings.find((reading) => reading.key === "bloodSugar") || null;
  const canEditProfile = current.familyAccess?.permission !== "viewer";

  // "Needs you" spans all parents; each source contributes when it has loaded.
  const alertsStatus = alertsAreGated ? "ready" : blockStatus(alerts.status);
  const needsYou = buildNeedsYou({
    requests: requests.data,
    bookings: bookings.data,
    appointments: appointments.data,
    alerts: alertsAreGated ? [] : alerts.data,
    plan: subscription.data,
    now,
  });
  const needsLoading = [requests.status, bookings.status, appointments.status].includes("loading")
    || alertsStatus === "loading"
    || subscription.status === "loading";
  const needsFailures = [
    requests.status === "error" && { key: "requests", what: "Essentials requests", error: requests.error, onRetry: requests.reload },
    bookings.status === "error" && { key: "bookings", what: "Booking updates", error: bookings.error, onRetry: bookings.reload },
    appointments.status === "error" && { key: "appointments", what: "Doctor visits", error: appointments.error, onRetry: appointments.reload },
    alertsStatus === "error" && { key: "alerts", what: "Wellness alerts", error: alerts.error, onRetry: alerts.reload },
    subscription.status === "error" && { key: "plan", what: "Your plan", error: null, onRetry: subscription.refreshSubscription },
  ].filter(Boolean);

  // ── Number cards ──────────────────────────────────────────────────────────
  let visitNote = pendingRequest
    ? `${shortName(pendingRequest.caregiver?.name) || "The caregiver"} has not answered yet`
    : "No visit booked";

  if (nextVisit) {
    visitNote = `${formatCareTimeRange(nextVisit.start, nextVisit.end)}, ${shortName(nextVisit.booking.caregiver?.name) || "caregiver"}`;
  }

  let needsStatus = "ready";
  let needsValue = String(needsYou.length);
  let needsNote = needsYou.length > 0 ? summariseNeeds(needsYou) : "Nothing is waiting";

  if (needsLoading) {
    needsStatus = "loading";
  } else if (needsFailures.length > 0) {
    // Part of the list did not load: the count would be wrong, so none is shown.
    needsValue = "";
    needsNote = "Some of this did not load. See below.";
  }

  const stats = (
    <div className="stats today-stats">
      <TodayStat
        icon={CalendarIcon}
        label="Next visit"
        status={bookingsStatus}
        onRetry={bookings.reload}
        value={nextVisit ? dayLabel(nextVisit.occurrence.date, now) : ""}
        note={visitNote}
        to={nextVisit || pendingRequest ? "/bookings" : "/caregivers"}
      />
      <TodayStat
        icon={HeartPulseIcon}
        label="Blood pressure"
        status={reportsStatus}
        onRetry={reports.reload}
        value={pressure?.value}
        note={pressure ? `${pressure.unit}, ${dayLabel(pressure.date, now, { inSentence: true })}` : "No reading yet"}
        to={`/wellness/${currentId}`}
      />
      <TodayStat
        icon={BloodIcon}
        label="Blood sugar"
        status={reportsStatus}
        onRetry={reports.reload}
        value={sugar?.value}
        note={sugar
          ? `${sugar.unit}${sugar.context ? `, ${sugar.context}` : ""}, ${dayLabel(sugar.date, now, { inSentence: true })}`
          : "No reading yet"}
        to={`/wellness/${currentId}`}
      />
      <TodayStat
        icon={ClipboardListIcon}
        label="Needs you"
        status={needsStatus}
        value={needsValue}
        note={needsNote}
        href="#today-needs"
        linkLabel="Needs you: go to the list"
      />
    </div>
  );

  const reportPanel = (
    <LatestReportPanel
      status={reportsStatus}
      error={reports.error}
      onRetry={reports.reload}
      care={care}
      report={newestReport}
      profileId={currentId}
    />
  );

  const needsPanel = (
    <NeedsYouPanel
      items={needsYou}
      isLoading={needsLoading}
      failures={needsFailures}
      onRate={setRatingBooking}
      onSnoozePlan={snoozePlanReminder}
      isSnoozing={isSnoozing}
    />
  );

  // The strip marks visits that are agreed (or done); a request a caregiver has not answered is not a visit yet.
  let weekPanel = (
    <DashboardWeekStrip
      bookings={parentBookings.filter((booking) => AGREED_STATUSES.includes(booking.status))}
      schedulePath="/bookings"
      title="See all visits"
    >
      {nextVisit && (
        <p className="today-next">
          <strong>Next visit:</strong> {dayLabel(nextVisit.occurrence.date, now, { inSentence: true })},{" "}
          {formatCareTimeRange(nextVisit.start, nextVisit.end)} {CARE_ZONE_LABEL}
          {!isViewerInCareZone(nextVisit.start) && (
            <>
              {" "}({formatLocalTimeRange(nextVisit.start, nextVisit.end)}
              {formatLocalTime(nextVisit.start).split(" ").slice(2).map((word) => ` ${word}`).join("")} for you)
            </>
          )}
          , with {nextVisit.booking.caregiver?.name || "the caregiver"}
          {nextVisit.booking.serviceType ? ` for ${serviceWords(nextVisit.booking.serviceType)}` : ""}.
        </p>
      )}
    </DashboardWeekStrip>
  );

  if (bookingsStatus !== "ready") {
    weekPanel = (
      <section className="panel today-panel" aria-labelledby="today-week-title" aria-busy={bookingsStatus === "loading" || undefined}>
        <h2 className="block__title today-panel__title" id="today-week-title">This week</h2>
        {bookingsStatus === "error"
          ? <BlockError what="This week's visits" error={bookings.error} onRetry={bookings.reload} />
          : <SkeletonRows count={1} />}
      </section>
    );
  }

  const teamPanel = (
    <CareTeamPanel
      status={bookingsStatus}
      error={bookings.error}
      onRetry={bookings.reload}
      team={buildCareTeam(parentBookings, now)}
      parentName={parentName}
      now={now}
    />
  );

  // With no report at all the Latest report panel already says so; the list is left out.
  const recentPanel = reportsStatus === "ready" && reportList.length === 0 ? null : (
    <RecentReportsPanel
      status={reportsStatus}
      error={reports.error}
      onRetry={reports.reload}
      reports={reportList.slice(0, RECENT_REPORT_ROWS)}
      profileId={currentId}
      now={now}
    />
  );

  const gapsPanel = canEditProfile ? (
    <ProfileGapsPanel profileId={currentId} parentName={parentName} missing={getMissingDetails(current)} />
  ) : null;

  const clocks = isViewerInCareZone(now)
    ? `${formatCareTime(now)} ${CARE_ZONE_LABEL}`
    : `${formatCareTime(now)} there, ${formatLocalTime(now)} for you`;

  return (
    <div className="today">
      <PageHeader
        className="today-header"
        title={`Today for ${parentName}`}
        meta={[district, clocks].filter(Boolean).join(" \u00B7 ")}
        actions={<Link className="button button--primary" to="/caregivers">Find a caregiver</Link>}
      />

      {stats}

      {isWide ? (
        // Two independent columns: the parent's care on the left; what needs you and who is caring on the right.
        <div className="today-columns">
          <div className="today-column">
            {reportPanel}
            {weekPanel}
            {recentPanel}
          </div>
          <div className="today-column">
            {needsPanel}
            {teamPanel}
            {gapsPanel}
          </div>
        </div>
      ) : (
        // On a phone what needs you comes first.
        <>
          {needsPanel}
          {reportPanel}
          {weekPanel}
          {teamPanel}
          {recentPanel}
          {gapsPanel}
        </>
      )}

      <CaregiverFeedbackModal
        booking={ratingBooking}
        initialMode="review"
        onClose={() => setRatingBooking(null)}
        onSaved={handleFeedbackSaved}
      />
    </div>
  );
}
