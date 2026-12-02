import {
  BellIcon,
  CalendarIcon,
  ClipboardListIcon,
  FileTextIcon,
  HeartPulseIcon,
} from "../../components/Icons.jsx";
import { LogoMark } from "../../components/Logo.jsx";
import { Avatar } from "../../components/ui/Avatar.jsx";
import { CareNote } from "../../components/ui/CareNote.jsx";
import { Money } from "../../components/ui/Money.jsx";
import { StatusTag } from "../../components/ui/StatusTag.jsx";
import { VisitTime } from "../../components/ui/VisitTime.jsx";
import {
  careDateKey,
  formatCareDate,
  formatCareTime,
  formatLocalTime,
  formatSlot,
  isViewerInCareZone,
} from "../../lib/careTime.js";
import { formatMoney } from "../../lib/format.js";

const DAY_MS = 24 * 60 * 60 * 1000;

/*
 * Product visuals for the public home page.
 *
 * Each one is a small, non-interactive composition that looks like a piece of the
 * real app, built from the design system's own classes and shared components so
 * it stays crisp and follows the theme. The people and values in them are
 * invented sample data. They are decorative: every one is `aria-hidden`, and the
 * text beside it carries the meaning.
 */

/**
 * Builds a sample instant on a Bangladesh calendar day near today, so the example
 * times read naturally whenever the page is opened.
 * @param {string} time - "HH:mm" in Bangladesh time.
 * @param {number} [dayOffset=-1] - Days from today (yesterday by default).
 * @returns {string} ISO instant with the Bangladesh offset.
 * @sideEffects None.
 */
export function sampleInstant(time, dayOffset = -1) {
  return `${careDateKey(new Date(Date.now() + dayOffset * DAY_MS))}T${time}:00+06:00`;
}

/**
 * The newest report in three lines, as the family's Today page shows it.
 * @param {{floating?: boolean, className?: string}} props - `floating` gives it the shadow used over the photograph.
 * @returns {import("react").ReactElement} Decorative card.
 * @sideEffects None.
 */
export function LatestReportCard({ floating = false, className = "" }) {
  return (
    <div className={[floating ? "home-float" : "home-mini", className].filter(Boolean).join(" ")} aria-hidden="true">
      <div className="home-mini-head">
        <span className="home-mini-title">Latest report</span>
        <StatusTag tone="success" label="All medicines taken" />
      </div>
      <p className="home-mini-line">Mood good · Ate a full meal</p>
      <p className="home-mini-meta">
        Shahana Akter · <VisitTime value={sampleInstant("11:40")} part="time" />
      </p>
    </div>
  );
}

/**
 * Bangladesh time now with the viewer's own time beside it, exactly as the app
 * prints it (the second clock is left out for a viewer who is in Bangladesh).
 * @param {{now: Date, className?: string}} props - The moment to show.
 * @returns {import("react").ReactElement} Decorative chip.
 * @sideEffects None.
 */
export function TwoClocksChip({ now, className = "" }) {
  return (
    <div className={["home-float home-float--chip", className].filter(Boolean).join(" ")} aria-hidden="true">
      <VisitTime value={now} part="time" zoneLabel="short" showLocal />
    </div>
  );
}

/**
 * The notification a family receives when a caregiver sends a report.
 * @param {{className?: string}} props - Optional class for placement.
 * @returns {import("react").ReactElement} Decorative card.
 * @sideEffects None.
 */
export function ReportSentCard({ className = "" }) {
  return (
    <div className={["home-float home-float--notice", className].filter(Boolean).join(" ")} aria-hidden="true">
      <span className="icon-tile"><BellIcon size={18} strokeWidth={1.8} /></span>
      <div className="home-mini-stack">
        <span className="home-mini-title">Report sent</span>
        <span className="home-mini-meta">
          Shahana Akter · <VisitTime value={sampleInstant("11:40")} part="time" />
        </span>
      </div>
    </div>
  );
}

const PREVIEW_STATS = [
  { icon: CalendarIcon, label: "Next visit", value: "Tomorrow", note: formatSlot("09:00-11:00") },
  { icon: HeartPulseIcon, label: "Blood pressure", value: "132/84", note: "mmHg, today" },
  { icon: FileTextIcon, label: "Blood sugar", value: "118", note: "mg/dL, fasting" },
  { icon: ClipboardListIcon, label: "Needs you", value: "1", note: "1 approval" },
];

/**
 * A miniature of the family's Today page inside a window frame: the four number
 * cards, the latest report and one thing waiting for a decision. It is the home
 * page's main picture, drawn with the app's own classes and sample data, and
 * labelled as an example.
 * @param {{className?: string}} props - Optional class for placement.
 * @returns {import("react").ReactElement} Decorative app preview.
 * @sideEffects None.
 */
export function AppPreview({ className = "" }) {
  return (
    <div className={["home-app", className].filter(Boolean).join(" ")} aria-hidden="true">
      <div className="home-app-bar">
        <span className="home-app-dots"><i /><i /><i /></span>
        <span className="home-app-word">
          <LogoMark />
          <span>
            Probashi<span className="logo__word-care">Care</span>
          </span>
        </span>
        <StatusTag tone="info" label="Example" />
      </div>
      <div className="home-app-body">
        <div className="home-mini-stack">
          <span className="home-app-title">Today for Rahima Begum</span>
          <span className="home-mini-meta">Dhanmondi, Dhaka</span>
        </div>
        <div className="home-app-stats">
          {PREVIEW_STATS.map((stat) => {
            const Icon = stat.icon;

            return (
              <div className="home-app-stat" key={stat.label}>
                <span className="icon-tile icon-tile--sm"><Icon size={16} strokeWidth={1.8} /></span>
                <span className="home-mini-meta">{stat.label}</span>
                <span className="home-app-figure">{stat.value}</span>
                <span className="home-mini-meta">{stat.note}</span>
              </div>
            );
          })}
        </div>
        <div className="home-app-panels">
          <div className="home-app-panel">
            <div className="home-mini-head">
              <span className="home-mini-title">Latest report</span>
              <StatusTag tone="success" label="All medicines taken" />
            </div>
            <p className="home-mini-line">Mood good. Ate a full meal.</p>
            <p className="home-app-quote">She was in good spirits this morning and finished her whole breakfast.</p>
            <p className="home-mini-meta">
              Shahana Akter · <VisitTime value={sampleInstant("11:40", 0)} part="time" />
            </p>
          </div>
          <div className="home-app-panel home-app-needs">
            <span className="home-mini-title">Needs you</span>
            <div className="home-mini-stack">
              <span className="home-mini-line">Essentials for Rahima Begum</span>
              <span className="home-mini-meta">{formatMoney(1850)} · Shahana buys</span>
            </div>
            <span className="button button--primary home-fake home-app-button">Approve {formatMoney(1850)}</span>
          </div>
        </div>
      </div>
    </div>
  );
}

/**
 * A parent's profile in miniature: who she is, where she lives, what to know.
 * @param {void} _unused - This component accepts no props.
 * @returns {import("react").ReactElement} Decorative card.
 * @sideEffects None.
 */
export function ProfileCard() {
  return (
    <div className="home-mini" aria-hidden="true">
      <div className="home-mini-person">
        <Avatar name="Rahima Begum" />
        <div className="home-mini-stack">
          <span className="home-mini-title">Rahima Begum</span>
          <span className="home-mini-meta">Mother · Dhanmondi, Dhaka</span>
        </div>
      </div>
      <div className="home-mini-tags">
        <StatusTag tone="neutral" label="Diabetes" />
        <StatusTag tone="neutral" label="High blood pressure" />
      </div>
    </div>
  );
}

/**
 * A caregiver as she appears in search: reviewed, her rate, two slots she offers.
 * @param {void} _unused - This component accepts no props.
 * @returns {import("react").ReactElement} Decorative card.
 * @sideEffects None.
 */
export function CaregiverCard() {
  return (
    <div className="home-mini" aria-hidden="true">
      <div className="home-mini-person">
        <Avatar name="Shahana Akter" />
        <div className="home-mini-stack">
          <span className="home-mini-head">
            <span className="home-mini-title">Shahana Akter</span>
            <StatusTag tone="success" label="Reviewed" />
          </span>
          <span className="home-mini-meta">Personal care · <Money amount={350} /> an hour</span>
        </div>
      </div>
      <div className="home-mini-tags">
        <span className="home-chip">Fri {formatSlot("09:00-11:00")}</span>
        <span className="home-chip">Sat {formatSlot("16:00-18:00")}</span>
      </div>
    </div>
  );
}

/**
 * A faithful example of the report a family reads after a visit, drawn with the
 * components the signed-in report uses (`VisitTime`, `StatusTag`, `CareNote`) and
 * the real report fields and units.
 * @param {void} _unused - This component accepts no props.
 * @returns {import("react").ReactElement} Decorative report panel.
 * @sideEffects None.
 */
export function ReportPanel() {
  return (
    <div className="panel home-report" aria-hidden="true">
      <div className="home-mini-head">
        <span className="home-panel-title">Visit report</span>
        <StatusTag tone="info" label="Example" />
      </div>
      <p className="home-report-who">
        <strong>Rahima Begum</strong>
        <span className="home-muted"> · Personal care visit</span>
      </p>

      <dl className="home-report-tiles">
        <div className="home-report-tile">
          <dt>Blood pressure</dt>
          <dd><span className="home-mini-figure">132/84</span> mmHg</dd>
        </div>
        <div className="home-report-tile">
          <dt>Blood sugar</dt>
          <dd><span className="home-mini-figure">118</span> mg/dL, fasting</dd>
        </div>
        <div className="home-report-tile">
          <dt>Weight</dt>
          <dd><span className="home-mini-figure">61.5</span> kg</dd>
        </div>
      </dl>

      <dl className="home-report-rows">
        <div>
          <dt>Checked in</dt>
          <dd><VisitTime value={sampleInstant("09:02")} part="time" zoneLabel="short" showLocal /></dd>
        </div>
        <div>
          <dt>Mood</dt>
          <dd><StatusTag status="good" domain="mood" /></dd>
        </div>
        <div>
          <dt>Meals</dt>
          <dd><StatusTag status="full" domain="meal" /></dd>
        </div>
        <div>
          <dt>Medicines</dt>
          <dd><StatusTag status="all-taken" domain="medicine" /></dd>
        </div>
      </dl>

      <CareNote
        text="She was in good spirits this morning and ate all of her breakfast. We walked in the corridor for about fifteen minutes. Her left knee is a little stiff; there is no swelling."
        author="Shahana Akter, caregiver"
        at={sampleInstant("11:14")}
      />
    </div>
  );
}

const TREND = [138, 134, 141, 136, 130, 135, 132];
const TREND_WIDTH = 320;
const TREND_HEIGHT = 120;
const TREND_MIN = 124;
const TREND_MAX = 146;
const TREND_GRID = [130, 140];

/**
 * Maps a reading and its position in the series to chart coordinates.
 * @param {number} value - Reading.
 * @param {number} index - Position in the series.
 * @returns {{x: number, y: number}} Point in the chart's own units.
 * @sideEffects None.
 */
function trendPoint(value, index) {
  const x = 12 + (index * (TREND_WIDTH - 24)) / (TREND_SEVEN - 1);
  const y = 10 + ((TREND_MAX - value) * (TREND_HEIGHT - 20)) / (TREND_MAX - TREND_MIN);
  return { x, y };
}

const TREND_SEVEN = TREND.length;

/**
 * Blood pressure over seven visits: one series, one axis, a thin line with ringed
 * markers, quiet grid lines, and only the latest point labelled.
 * @param {void} _unused - This component accepts no props.
 * @returns {import("react").ReactElement} Decorative chart card.
 * @sideEffects None.
 */
export function TrendCard() {
  const points = TREND.map(trendPoint);
  const last = points[points.length - 1];
  const path = points.map((point, index) => `${index === 0 ? "M" : "L"}${point.x.toFixed(1)} ${point.y.toFixed(1)}`).join(" ");

  return (
    <div className="home-mini home-trend" aria-hidden="true">
      <div className="home-mini-head home-mini-head--spread">
        <div className="home-mini-stack">
          <span className="home-mini-meta">Blood pressure, latest</span>
          <span>
            <span className="home-mini-figure">132/84</span>{" "}
            <span className="home-mini-meta">mmHg</span>
          </span>
        </div>
        <StatusTag tone="neutral" label="Last 7 visits" />
      </div>
      <div className="home-trend-plot">
        <svg className="home-trend-chart" viewBox={`0 0 ${TREND_WIDTH} ${TREND_HEIGHT}`} focusable="false">
          {TREND_GRID.map((value) => {
            const { y } = trendPoint(value, 0);
            return <line className="home-trend-grid" key={value} x1="0" x2={TREND_WIDTH} y1={y} y2={y} />;
          })}
          <path className="home-trend-line" d={path} />
          {points.map((point, index) => (
            <circle className="home-trend-dot" key={index} cx={point.x} cy={point.y} r="4" />
          ))}
        </svg>
        <span
          className="home-trend-label"
          style={{ left: `${(last.x / TREND_WIDTH) * 100}%`, top: `${(last.y / TREND_HEIGHT) * 100}%` }}
        >
          132
        </span>
      </div>
      <div className="home-trend-axis">
        <span>{formatCareDate(sampleInstant("09:00", -43), { weekday: false })}</span>
        <span>Upper reading, mmHg</span>
        <span>{formatCareDate(sampleInstant("09:00"), { weekday: false })}</span>
      </div>
    </div>
  );
}

const ESSENTIALS = [
  ["Rice", "5 kg"],
  ["Red lentils", "2 kg"],
  ["Eggs", "12"],
  ["Test strips", "1 box"],
];

/**
 * An essentials request waiting for the family's decision.
 * @param {void} _unused - This component accepts no props.
 * @returns {import("react").ReactElement} Decorative decision card.
 * @sideEffects None.
 */
export function EssentialsCard() {
  return (
    <div className="home-mini" aria-hidden="true">
      <div className="home-mini-head home-mini-head--spread">
        <span className="home-mini-title">Essentials for Rahima Begum</span>
        <StatusTag tone="attention" label="To approve" />
      </div>
      <ul className="home-mini-list">
        {ESSENTIALS.map(([name, amount]) => (
          <li key={name}>
            <span>{name}</span>
            <span className="home-mini-meta">{amount}</span>
          </li>
        ))}
      </ul>
      <p className="home-mini-meta">Asked for by Shahana Akter, who will buy them</p>
      <div className="home-mini-actions">
        <span className="button button--primary home-fake">Approve {formatMoney(1850)}</span>
        <span className="button button--secondary home-fake">Decline</span>
      </div>
    </div>
  );
}

/**
 * A planned doctor visit with the caregiver who will go along.
 * @param {void} _unused - This component accepts no props.
 * @returns {import("react").ReactElement} Decorative visit card.
 * @sideEffects None.
 */
export function DoctorVisitCard() {
  return (
    <div className="home-mini" aria-hidden="true">
      <div className="home-mini-when">
        <span className="icon-tile"><CalendarIcon size={18} strokeWidth={1.8} /></span>
        <VisitTime value={sampleInstant("10:30", 5)} zoneLabel="short" showLocal />
      </div>
      <div className="home-mini-stack">
        <span className="home-mini-title">Dr. Farzana Haque</span>
        <span className="home-mini-meta">Medicine · Road 8 Clinic, Dhanmondi</span>
      </div>
      <div className="home-mini-tags">
        <StatusTag tone="success" label="Shahana Akter will go along" />
      </div>
      <p className="home-mini-meta">Bring the last three reports and the medicine list.</p>
    </div>
  );
}

/**
 * Two clocks joined by an arc: Bangladesh time now, and the viewer's own time
 * (or, for a viewer who is in Bangladesh, Toronto as a labelled example).
 * @param {{now: Date}} props - The moment to show.
 * @returns {import("react").ReactElement} Decorative composition.
 * @sideEffects None.
 */
export function TwoPlaces({ now }) {
  const isAway = !isViewerInCareZone(now);
  const other = isAway
    ? { place: "Where you are", time: formatLocalTime(now), note: "Your own time" }
    : { place: "Toronto", time: formatLocalTime(now, { timeZone: "America/Toronto" }), note: "As an example" };

  return (
    <div className="home-places" aria-hidden="true">
      <svg className="home-places-arc" viewBox="0 0 240 56" focusable="false">
        <path className="home-places-path" d="M8 48 Q120 -28 232 48" />
        <circle className="home-places-dot" cx="8" cy="48" r="5" />
        <circle className="home-places-dot" cx="232" cy="48" r="5" />
      </svg>
      <div className="home-mini home-clock">
        <span className="home-mini-meta">Dhaka</span>
        <span className="home-mini-figure">{formatCareTime(now)}</span>
        <span className="home-mini-meta">Bangladesh time</span>
      </div>
      <div className="home-mini home-clock">
        <span className="home-mini-meta">{other.place}</span>
        <span className="home-mini-figure">{other.time}</span>
        <span className="home-mini-meta">{other.note}</span>
      </div>
    </div>
  );
}
