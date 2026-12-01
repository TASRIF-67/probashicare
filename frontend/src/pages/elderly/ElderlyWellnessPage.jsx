import { Link, useParams, useSearchParams } from "react-router-dom";
import { ActivityIcon, AlertIcon, BloodIcon, HeartPulseIcon } from "../../components/Icons.jsx";
import { Pagination } from "../../components/Pagination.jsx";
import { CareNote } from "../../components/ui/CareNote.jsx";
import { LoadState, SkeletonRows, SkeletonText } from "../../components/ui/LoadState.jsx";
import { PageHeader } from "../../components/ui/PageHeader.jsx";
import { StatusTag } from "../../components/ui/StatusTag.jsx";
import { VisitTime } from "../../components/ui/VisitTime.jsx";
import { PremiumBlockGate } from "../../components/wellness/PremiumBlockGate.jsx";
import { ReportLead, ReportStatement } from "../../components/wellness/ReportLetter.jsx";
import { VitalsTrendChart } from "../../components/wellness/VitalsTrendChart.jsx";
import { WellnessAlertsPanel } from "../../components/wellness/WellnessAlertsPanel.jsx";
import { WellnessInsightsPanel } from "../../components/wellness/WellnessInsightsPanel.jsx";
import {
  UNIT_PRESSURE,
  UNIT_SUGAR,
  UNIT_WEIGHT,
  formatBloodPressure,
  hasNumber,
  isPremiumRequired,
  medicineHeadline,
  sugarContextLabel,
} from "../../components/wellness/reportLabels.js";
import { getRecipientName, useRecipient } from "../../context/RecipientContext.jsx";
import { useSubscription } from "../../context/SubscriptionContext.jsx";
import { useAsync } from "../../hooks/useAsync.js";
import { formatCalendarDate } from "../../lib/careTime.js";
import { plural } from "../../lib/format.js";
import { elderlyProfileService } from "../../services/elderlyProfileService.js";
import { wellnessAlertService } from "../../services/wellnessAlertService.js";
import { wellnessReportService } from "../../services/wellnessReportService.js";

const HISTORY_PAGE_SIZE = 10;
const ALERT_LIMIT = 50;

const PRESSURE_SERIES = [
  { key: "systolic", label: "Systolic" },
  { key: "diastolic", label: "Diastolic" },
];
const SUGAR_SERIES = [{ key: "bloodSugar", label: "Blood sugar" }];
const WEIGHT_SERIES = [{ key: "weightKg", label: "Weight" }];

/**
 * One number card: a tinted icon, a small label, the figure and a muted note.
 * The figure is always real data; `value` is "—" with an explaining note when
 * there is none, and a placeholder bar while it loads.
 * @param {{icon: Function, label: string, value?: string, note?: import("react").ReactNode, to?: string, href?: string, loading?: boolean}} props - Icon component, label, figure, note, and where the card leads (a route or an in-page anchor).
 * @returns {import("react").ReactElement} Number card.
 * @sideEffects Navigates when it is a link.
 */
function HealthStat({ icon: Icon, label, value = "—", note, to, href, loading = false }) {
  const content = (
    <>
      <span className="stat__icon icon-tile"><Icon size={18} aria-hidden="true" /></span>
      <span className="stat__label">{label}</span>
      <span className="stat__value">
        {loading ? <span className="skeleton skeleton--text health-stat__loading" aria-label="Loading" /> : value}
      </span>
      <span className="stat__note">{loading ? " " : note}</span>
    </>
  );

  if (to && !loading) {
    return <Link className="stat" to={to}>{content}</Link>;
  }

  if (href && !loading) {
    return <a className="stat" href={href}>{content}</a>;
  }

  return <div className="stat">{content}</div>;
}

/**
 * The newest report among those loaded that carries a given reading.
 * @param {object[]} reports - Reports, newest first.
 * @param {(vitals: object) => boolean} has - Whether a report's vitals include the reading.
 * @returns {object|null} The report, or null.
 */
function newestWith(reports, has) {
  return reports.find((report) => report.vitals && has(report.vitals)) || null;
}

/**
 * The latest readings and the number of open alerts as four number cards,
 * taken from the newest visit reports (open on every plan) and the alerts
 * (Premium). Nothing is invented: a missing reading is "—" with the reason.
 * @param {{profileId: string, recent: object, alerts: object, alertsGated: boolean}} props - The profile, the first page of reports and the alerts as `useAsync` results, and whether alerts are outside the plan.
 * @returns {import("react").ReactElement} Row of number cards.
 * @sideEffects None.
 */
function HealthStats({ profileId, recent, alerts, alertsGated }) {
  const isLoading = recent.status === "loading";
  const reports = recent.data?.reports || [];
  const failed = recent.status === "error";
  const none = failed ? "Could not load" : "No reading in recent reports";
  const pressure = newestWith(reports, (vitals) => hasNumber(vitals.systolic) && hasNumber(vitals.diastolic));
  const sugar = newestWith(reports, (vitals) => hasNumber(vitals.bloodSugar));
  const weight = newestWith(reports, (vitals) => hasNumber(vitals.weightKg));
  const reportPath = (report) => `/wellness/${profileId}/reports/${report._id}`;
  const day = (report) => formatCalendarDate(report.visitDate, { weekday: false });
  const sugarContext = sugar ? sugarContextLabel(sugar.vitals.bloodSugarContext, { sentence: true }) : "";

  const open = (alerts.data?.alerts || []).filter((alert) => alert.status !== "resolved");
  const fresh = open.filter((alert) => alert.status === "active").length;
  let alertValue = "—";
  let alertNote = "Could not load";

  if (alertsGated) {
    alertNote = "Part of Premium";
  } else if (alerts.status === "ready" || alerts.status === "empty") {
    alertValue = String(open.length);
    alertNote = open.length === 0 ? "Nothing to look at" : fresh > 0 ? `${fresh} new` : "Seen, not resolved";
  }

  return (
    <div className="stats health-stats">
      <HealthStat
        icon={HeartPulseIcon}
        label="Blood pressure"
        loading={isLoading}
        value={pressure ? formatBloodPressure(pressure.vitals, { unit: false }) : "—"}
        note={pressure ? `${UNIT_PRESSURE} · ${day(pressure)}` : none}
        to={pressure ? reportPath(pressure) : undefined}
      />
      <HealthStat
        icon={BloodIcon}
        label="Blood sugar"
        loading={isLoading}
        value={sugar ? String(Number(sugar.vitals.bloodSugar)) : "—"}
        note={sugar ? `${UNIT_SUGAR}${sugarContext ? `, ${sugarContext}` : ""} · ${day(sugar)}` : none}
        to={sugar ? reportPath(sugar) : undefined}
      />
      <HealthStat
        icon={ActivityIcon}
        label="Weight"
        loading={isLoading}
        value={weight ? String(Number(weight.vitals.weightKg)) : "—"}
        note={weight ? `${UNIT_WEIGHT} · ${day(weight)}` : none}
        to={weight ? reportPath(weight) : undefined}
      />
      <HealthStat
        icon={AlertIcon}
        label="Open alerts"
        loading={!alertsGated && alerts.status === "loading"}
        value={alertValue}
        note={alertNote}
        href="#health-alerts"
      />
    </div>
  );
}

/**
 * The newest report in brief: who visited and when, what was recorded as an
 * ordinary sentence, the caregiver's observation as a quote, and the way into
 * the full report.
 * @param {{report: object, profileId: string}} props - Latest submitted report and elderly profile ID.
 * @returns {import("react").ReactElement} Latest-report panel.
 * @sideEffects None.
 */
function LatestReport({ report, profileId }) {
  const headline = medicineHeadline(report.medicineIntakeStatus);

  return (
    <section className="panel health-latest" aria-labelledby="health-latest-title">
      <h2 className="block__title health-latest__title" id="health-latest-title">
        Latest report
        {headline && <StatusTag status={report.medicineIntakeStatus} domain="medicine" label={headline} />}
      </h2>
      <ReportLead report={report} />
      <ReportStatement report={report} />
      <CareNote text={report.observations} author={report.caregiver?.name} at={report.submittedAt} />
      <div className="health-latest__action">
        <Link className="button button--secondary" to={`/wellness/${profileId}/reports/${report._id}`}>
          Read report
        </Link>
      </div>
    </section>
  );
}

/**
 * One recorded answer in the history table as a soft status label.
 * @param {{domain: "mood"|"meal"|"medicine", value?: string|null}} props - Which answer and its stored value.
 * @returns {import("react").ReactElement} Cell content.
 * @sideEffects None.
 */
function HistoryAnswer({ domain, value }) {
  if (!value) {
    return (
      <>
        <span aria-hidden="true">—</span>
        <span className="sr-only">Not recorded</span>
      </>
    );
  }

  return <StatusTag status={value} domain={domain} />;
}

/**
 * Submitted reports as a table: the date leads, then what a relative scans
 * for — mood, meals, medicine and blood pressure.
 * @param {{reports: object[], profileId: string}} props - One page of reports and the profile they belong to.
 * @returns {import("react").ReactElement} History table.
 * @sideEffects React Router navigates when a report is opened.
 */
function ReportHistory({ reports, profileId }) {
  return (
    <div className="table-wrap">
      <table className="table health-history__table">
        <thead>
          <tr>
            <th scope="col">Visit</th>
            <th scope="col">Mood</th>
            <th scope="col">Meals</th>
            <th scope="col">Medicine</th>
            <th scope="col" className="table__num">Blood pressure</th>
          </tr>
        </thead>
        <tbody>
          {reports.map((report) => {
            const bloodPressure = formatBloodPressure(report.vitals, { unit: false });

            return (
              <tr className="health-history__row" key={report._id}>
                <th scope="row" className="health-history__visit">
                  <Link className="health-history__link" to={`/wellness/${profileId}/reports/${report._id}`}>
                    <VisitTime kind="date" value={report.visitDate} />
                  </Link>
                  <span className="health-history__by">{report.caregiver?.name || "Caregiver"}</span>
                </th>
                <td><HistoryAnswer domain="mood" value={report.mood} /></td>
                <td><HistoryAnswer domain="meal" value={report.mealStatus} /></td>
                <td><HistoryAnswer domain="medicine" value={report.medicineIntakeStatus} /></td>
                <td className="table__num health-history__pressure">
                  {bloodPressure ? (
                    <>
                      {bloodPressure}
                      <span className="health-history__unit"> {UNIT_PRESSURE}</span>
                    </>
                  ) : (
                    <>
                      <span aria-hidden="true">—</span>
                      <span className="sr-only">Not taken</span>
                    </>
                  )}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

/**
 * Thirty days of readings as three small charts, each in its own panel. A
 * Premium block: one inline gate when the plan does not include it; the
 * server's answer decides while the plan is still unknown.
 * @param {{profileId: string, gated: boolean}} props - The parent, and whether the plan is already known not to include trends.
 * @returns {import("react").ReactElement} Trends section.
 * @sideEffects Loads the vitals series for the profile.
 */
function ReadingTrends({ profileId, gated }) {
  const trends = useAsync(
    () => wellnessReportService.getVitalsTrends(profileId),
    [profileId],
    { enabled: !gated, isEmpty: () => false },
  );
  const isGated = gated || (trends.status === "error" && isPremiumRequired(trends.error));

  return (
    <section className="health-section" aria-labelledby="health-trends-heading">
      <div className="health-section__head">
        <h2 className="health-section__title" id="health-trends-heading">Readings, last 30 days</h2>
        {!isGated && (
          <p className="health-section__note">
            Shown as the caregiver recorded them at each visit. They are not a medical assessment.
          </p>
        )}
      </div>
      {isGated ? (
        <PremiumBlockGate>Charts of blood pressure, blood sugar and weight are part of Premium.</PremiumBlockGate>
      ) : (
        <LoadState
          status={trends.status}
          error={trends.error}
          onRetry={trends.reload}
          loadingLabel="Loading readings"
          errorTitle="The readings did not load"
          skeleton={<SkeletonText lines={5} />}
        >
          {() => trends.data.points.length === 0 ? (
            <p className="panel health-section__empty">No readings were taken in the last 30 days.</p>
          ) : (
            <div className="health-trends">
              <VitalsTrendChart
                title="Blood pressure"
                unit={UNIT_PRESSURE}
                points={trends.data.points}
                series={PRESSURE_SERIES}
              />
              <VitalsTrendChart
                title="Blood sugar"
                unit={UNIT_SUGAR}
                points={trends.data.points}
                series={SUGAR_SERIES}
                detailLabel="When"
                getDetail={(point) => sugarContextLabel(point.bloodSugarContext, { sentence: true })}
              />
              <VitalsTrendChart
                title="Weight"
                unit={UNIT_WEIGHT}
                points={trends.data.points}
                series={WEIGHT_SERIES}
              />
            </div>
          )}
        </LoadState>
      )}
    </section>
  );
}

/**
 * The health page for one parent: the latest readings as number cards, the
 * latest visit report beside the open alerts, the report history, and thirty
 * days of readings.
 *
 * Reports are open on every plan. Alerts, trends and the automated summary are
 * Premium and are gated one block at a time; while the plan is still loading
 * or could not be checked, nothing is blocked and the server decides.
 *
 * @param {void} _unused - The route supplies the elderly profile identifier.
 * @returns {import("react").ReactElement} Family health page.
 * @sideEffects Loads profile identity, submitted reports and alerts; the other Premium blocks load their own data.
 */
export function ElderlyWellnessPage() {
  const { profileId } = useParams();
  const [searchParams, setSearchParams] = useSearchParams();
  const subscription = useSubscription();
  const recipient = useRecipient();
  const requestedPage = Number(searchParams.get("page"));
  const page = Number.isInteger(requestedPage) && requestedPage > 0 ? requestedPage : 1;

  // Known "not Premium" only once the subscription has answered. Loading and
  // error are unknown: the blocks ask the server, which answers PREMIUM_REQUIRED.
  const gated = subscription.status === "ready" && subscription.isPremium === false;

  const profile = useAsync(
    () => elderlyProfileService.getProfile(profileId).then((data) => data.profile),
    [profileId],
  );
  // The newest reports feed the number cards, the latest-report panel and the
  // first page of the table; later pages are loaded on their own.
  const recent = useAsync(
    () => wellnessReportService.listElderlyReports(profileId, { page: 1, limit: HISTORY_PAGE_SIZE }),
    [profileId],
    { isEmpty: (data) => data.reports.length === 0 },
  );
  const older = useAsync(
    () => wellnessReportService.listElderlyReports(profileId, { page, limit: HISTORY_PAGE_SIZE }),
    [profileId, page],
    { enabled: page > 1, isEmpty: (data) => data.reports.length === 0 },
  );
  const history = page > 1 ? older : recent;
  const alerts = useAsync(
    () => wellnessAlertService.listAlerts(profileId, { page: 1, limit: ALERT_LIMIT }),
    [profileId],
    { enabled: !gated },
  );
  const alertsGated = gated || (alerts.status === "error" && isPremiumRequired(alerts.error));

  const fromSwitcher = recipient?.profiles?.find((entry) => String(entry._id || entry.id) === String(profileId));
  const profileName = profile.data
    ? getRecipientName(profile.data)
    : fromSwitcher
      ? getRecipientName(fromSwitcher)
      : "";
  const reportTotal = recent.status === "ready" ? recent.data.pagination?.total ?? null : recent.status === "empty" ? 0 : null;

  /**
   * Moves the history to another page, keeping it in the address so Back
   * returns to the same page from a report.
   * @param {number} nextPage - Page to show.
   * @returns {void}
   * @sideEffects Updates the query string.
   */
  function handlePageChange(nextPage) {
    setSearchParams(nextPage > 1 ? { page: String(nextPage) } : {});
  }

  return (
    <>
      <PageHeader
        className="health-header"
        title={profileName || "Health"}
        meta={
          profileName
            ? reportTotal === null
              ? "Health"
              : `Health · ${plural(reportTotal, "visit report")}`
            : undefined
        }
      />

      <div className="health-page">
        <HealthStats profileId={profileId} recent={recent} alerts={alerts} alertsGated={alertsGated} />

        <div className="health-page__grid">
          <div className="health-page__lead">
            <LoadState
              status={recent.status}
              error={recent.error}
              onRetry={recent.reload}
              loadingLabel="Loading the latest report"
              errorTitle="The reports did not load"
              skeleton={<SkeletonText lines={6} />}
              className="panel"
              empty={{
                title: "No visit reports yet",
                body: "After each visit the caregiver sends a report: mood, meals, medicine, readings and what they noticed. It appears here.",
                action: <Link className="button button--secondary" to="/bookings">See visits</Link>,
              }}
            >
              {() => <LatestReport report={recent.data.reports[0]} profileId={profileId} />}
            </LoadState>
            {recent.status === "ready" && <WellnessInsightsPanel profileId={profileId} gated={gated} />}
          </div>

          <div className="health-page__alerts">
            <WellnessAlertsPanel profileId={profileId} alerts={alerts} gated={alertsGated} />
          </div>

          {recent.status === "ready" && (
            <section className="health-section health-page__reports" aria-labelledby="health-history-heading">
              <div className="health-section__head">
                <h2 className="health-section__title" id="health-history-heading">All reports</h2>
              </div>
              <LoadState
                status={history.status}
                error={history.error}
                onRetry={history.reload}
                loadingLabel="Loading reports"
                errorTitle="The report history did not load"
                skeleton={<SkeletonRows count={5} />}
                empty={{ title: "No reports on this page", body: "Go back to the first page to see the newest reports." }}
              >
                {() => (
                  <>
                    <ReportHistory reports={history.data.reports} profileId={profileId} />
                    <Pagination
                      page={history.data.pagination?.page || page}
                      pages={history.data.pagination?.pages || 1}
                      total={history.data.pagination?.total || history.data.reports.length}
                      label="reports"
                      disabled={history.refreshing}
                      onPageChange={handlePageChange}
                    />
                  </>
                )}
              </LoadState>
            </section>
          )}
        </div>

        <ReadingTrends profileId={profileId} gated={gated} />
      </div>
    </>
  );
}
