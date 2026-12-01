import { ActivityIcon, BloodIcon, HeartPulseIcon } from "../Icons.jsx";
import { Avatar } from "../ui/Avatar.jsx";
import { CareNote } from "../ui/CareNote.jsx";
import { StatusTag } from "../ui/StatusTag.jsx";
import { VisitTime } from "../ui/VisitTime.jsx";
import {
  UNIT_PRESSURE,
  UNIT_SUGAR,
  UNIT_WEIGHT,
  composeReportStatement,
  formatBloodPressure,
  hasNumber,
  hasReadings,
  sugarContextLabel,
} from "./reportLabels.js";

/**
 * What a report recorded, as one ordinary sentence: "Mood good. Ate a full
 * meal. All medicines taken. Blood pressure 132/84." Props only.
 *
 *   <ReportStatement report={report} />
 *
 * @param {{report: object, readings?: boolean, className?: string}} props - The report; `readings: false` leaves blood pressure out; extra class names.
 * @returns {import("react").ReactElement} The sentence, or a plain line when nothing has been recorded yet.
 * @sideEffects None.
 */
export function ReportStatement({ report, readings = true, className = "" }) {
  const sentences = composeReportStatement(report, { readings });

  if (!sentences.length) {
    return <p className={["report-statement-empty", className].filter(Boolean).join(" ")}>Nothing has been recorded yet.</p>;
  }

  return (
    <p className={["statement", "report-statement", className].filter(Boolean).join(" ")}>{sentences.join(" ")}</p>
  );
}

/**
 * The muted lines above a report's sentence in a summary: the visit day, who
 * visited, and when they arrived and left in Bangladesh time. Props only.
 *
 *   <ReportLead report={report} />
 *
 * @param {{report: object}} props - The report.
 * @returns {import("react").ReactElement} Lead lines.
 * @sideEffects None.
 */
export function ReportLead({ report }) {
  const caregiverName = report.caregiver?.name || "the caregiver";

  return (
    <div className="report-lead">
      <p className="report-lead__text">
        Visit on <VisitTime kind="date" value={report.visitDate} />, from{" "}
        <span className="report-lead__name">{caregiverName}</span>
      </p>
      {report.checkInAt && (
        <p className="report-lead__text">
          {report.checkOutAt ? (
            <>
              <VisitTime value={report.checkInAt} part="time" zoneLabel="none" /> to{" "}
              <VisitTime value={report.checkOutAt} part="time" />
            </>
          ) : (
            <>Checked in <VisitTime value={report.checkInAt} part="time" /></>
          )}
        </p>
      )}
    </div>
  );
}

/**
 * One reading as a small number card: tinted icon, label, the figure, and the
 * unit with the time it was measured.
 * @param {{icon: Function, label: string, value: string, unit: string, measuredAt?: string}} props - Icon component, label, figure, unit text (exactly "mmHg", "mg/dL", "kg", with any qualifier) and the measured-at instant.
 * @returns {import("react").ReactElement} Number card.
 * @sideEffects None.
 */
function ReadingCard({ icon: Icon, label, value, unit, measuredAt }) {
  return (
    <div className="stat">
      <span className="stat__icon icon-tile"><Icon size={18} aria-hidden="true" /></span>
      <span className="stat__label">{label}</span>
      <span className="stat__value">{value}</span>
      <span className="stat__note">
        {unit}
        {measuredAt && (
          <>
            {" · "}
            <span className="sr-only">measured at </span>
            <VisitTime value={measuredAt} part="time" zoneLabel="short" />
          </>
        )}
      </span>
    </div>
  );
}

/**
 * A visit report as one letter: who visited and when, the readings as small
 * number cards, what was recorded during the visit, and the caregiver's own
 * words, signed. Props only — no data fetching — so it can be reused wherever
 * a report is shown.
 *
 *   <ReportLetter report={report} showLocal />
 *
 * Date-only values (`visitDate`) are shown as calendar dates and instants in
 * Bangladesh time, so the visit date and the check-in can never disagree.
 * Units are written exactly "mmHg", "mg/dL" and "kg".
 *
 * @param {{report: object, showLocal?: boolean}} props - The report as the API returns it (`caregiver`, `vitals`, `observations` …), and whether to add the viewer's own clock to check-in and check-out (the family's report page only; never for a caregiver).
 * @returns {import("react").ReactElement} The letter.
 * @sideEffects None.
 */
export function ReportLetter({ report, showLocal = false }) {
  const caregiverName = report.caregiver?.name || "Caregiver";
  const vitals = report.vitals || {};
  const isSubmitted = report.status === "submitted";
  const hasObservation = Boolean(report.observations?.trim());
  const hasHandoff = Boolean(report.caregiverNotes?.trim());
  const signedAt = isSubmitted ? report.submittedAt : null;
  const bloodPressure = formatBloodPressure(vitals, { unit: false });
  const sugarContext = sugarContextLabel(vitals.bloodSugarContext, { sentence: true });

  return (
    <article className="report-letter">
      {!isSubmitted && (
        <p className="report-letter__unsent">This report is a draft. The family cannot see it until it is sent.</p>
      )}

      <header className="panel report-letter__head">
        <div className="report-letter__author">
          <Avatar name={caregiverName} />
          <div className="report-letter__author-text">
            <span className="report-letter__author-name">{caregiverName}</span>
            <span className="report-letter__author-meta">
              Caregiver · visit on <VisitTime kind="date" value={report.visitDate} />
            </span>
          </div>
        </div>
        <dl className="report-letter__times">
          <div>
            <dt>Checked in</dt>
            <dd>
              {report.checkInAt ? (
                <VisitTime value={report.checkInAt} part="time" showLocal={showLocal} className="report-letter__clock" />
              ) : (
                <span className="report-letter__missing">Not recorded</span>
              )}
            </dd>
          </div>
          <div>
            <dt>Checked out</dt>
            <dd>
              {report.checkOutAt ? (
                <VisitTime value={report.checkOutAt} part="time" showLocal={showLocal} className="report-letter__clock" />
              ) : (
                <span className="report-letter__missing">Not recorded</span>
              )}
            </dd>
          </div>
        </dl>
      </header>

      {hasReadings(vitals) ? (
        <div className="stats report-letter__stats" role="group" aria-label="Readings">
          {bloodPressure && (
            <ReadingCard
              icon={HeartPulseIcon}
              label="Blood pressure"
              value={bloodPressure}
              unit={UNIT_PRESSURE}
              measuredAt={vitals.measuredAt}
            />
          )}
          {hasNumber(vitals.bloodSugar) && (
            <ReadingCard
              icon={BloodIcon}
              label="Blood sugar"
              value={String(Number(vitals.bloodSugar))}
              unit={sugarContext ? `${UNIT_SUGAR}, ${sugarContext}` : UNIT_SUGAR}
              measuredAt={vitals.measuredAt}
            />
          )}
          {hasNumber(vitals.weightKg) && (
            <ReadingCard
              icon={ActivityIcon}
              label="Weight"
              value={String(Number(vitals.weightKg))}
              unit={UNIT_WEIGHT}
              measuredAt={vitals.measuredAt}
            />
          )}
        </div>
      ) : (
        <p className="panel report-letter__missing">No readings were taken on this visit.</p>
      )}

      <section className="panel" aria-labelledby="report-letter-visit">
        <h2 className="block__title report-letter__title" id="report-letter-visit">During the visit</h2>
        <dl className="report-letter__rows">
          <div>
            <dt>Mood</dt>
            <dd>
              {report.mood ? (
                <StatusTag status={report.mood} domain="mood" />
              ) : (
                <span className="report-letter__missing">Not recorded</span>
              )}
            </dd>
          </div>
          <div>
            <dt>Meals</dt>
            <dd>
              {report.mealStatus ? (
                <StatusTag status={report.mealStatus} domain="meal" />
              ) : (
                <span className="report-letter__missing">Not recorded</span>
              )}
              {report.mealNotes && <p className="report-letter__remark">{report.mealNotes}</p>}
            </dd>
          </div>
          <div>
            <dt>Medicine</dt>
            <dd>
              {report.medicineIntakeStatus ? (
                <StatusTag status={report.medicineIntakeStatus} domain="medicine" />
              ) : (
                <span className="report-letter__missing">Not recorded</span>
              )}
              {report.medicineNotes && <p className="report-letter__remark">{report.medicineNotes}</p>}
            </dd>
          </div>
          {hasNumber(report.exerciseDurationMinutes) && (
            <div>
              <dt>Exercise</dt>
              <dd className="tabular">
                {Number(report.exerciseDurationMinutes) === 0
                  ? "None today"
                  : `${Number(report.exerciseDurationMinutes)} minutes`}
              </dd>
            </div>
          )}
          {report.nextVisitDate && (
            <div>
              <dt>Next visit</dt>
              <dd><VisitTime value={report.nextVisitDate} /></dd>
            </div>
          )}
        </dl>
      </section>

      <section className="panel report-letter__words" aria-labelledby="report-letter-words">
        <h2 className="block__title report-letter__title" id="report-letter-words">In {caregiverName}’s words</h2>
        {hasObservation ? (
          <CareNote
            text={report.observations}
            author={hasHandoff ? undefined : caregiverName}
            at={hasHandoff ? undefined : signedAt}
          />
        ) : (
          <p className="report-letter__missing">Nothing written yet.</p>
        )}
        {hasHandoff && (
          <>
            <h3 className="report-letter__subheading">Hand-off note</h3>
            <CareNote text={report.caregiverNotes} author={caregiverName} at={signedAt} />
          </>
        )}
      </section>
    </article>
  );
}
