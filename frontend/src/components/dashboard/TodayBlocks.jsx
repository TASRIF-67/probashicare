import { useState } from "react";
import { Link } from "react-router-dom";
import { Button } from "../Button.jsx";
import { CareNote } from "../ui/CareNote.jsx";
import { SkeletonRows, SkeletonText } from "../ui/LoadState.jsx";
import { StatCard } from "../ui/StatCard.jsx";
import { StatusTag } from "../ui/StatusTag.jsx";
import { plural } from "../../lib/format.js";
import { normalizeApiError } from "../../services/api.js";
import { describeReportFields } from "./statusSentence.js";
import { dayLabel } from "./todayModel.js";

const NEEDS_YOU_VISIBLE = 5;

/**
 * One line saying that part of the page did not load, with its own Retry.
 * Used inside a panel so a failed request never reads as "nothing here".
 * @param {{what: string, error?: unknown, onRetry?: () => void}} props - What failed, the error, and the retry.
 * @returns {import("react").ReactElement} Inline error.
 * @sideEffects Calls `onRetry` when the button is pressed.
 */
export function BlockError({ what, error, onRetry }) {
  const reason = error ? normalizeApiError(error).message : "";

  return (
    <div className="today-error" role="alert">
      <p className="today-error__text">
        <strong>{what} did not load.</strong> {reason}
      </p>
      {onRetry && (
        <Button type="button" variant="secondary" onClick={() => onRetry()}>
          Try again
        </Button>
      )}
    </div>
  );
}

/**
 * One number card on Today: a tinted icon, a small label, the figure, a muted
 * line, and a link to the page that explains the number.
 *
 * States: `loading` draws a skeleton figure; `error` says the number did not
 * load and offers Try again (never a zero); `ready` with no `value` draws "—"
 * and the note says what is missing.
 *
 * @param {object} props - Card properties.
 * @param {import("react").ComponentType<object>} props.icon - Icon from `Icons.jsx`.
 * @param {string} props.label - What the number is.
 * @param {import("react").ReactNode} [props.value] - The figure; nothing when there is no data.
 * @param {import("react").ReactNode} [props.note] - The small line under it.
 * @param {string} [props.to] - Route that explains the number.
 * @param {string} [props.href] - In-page anchor, instead of `to`.
 * @param {string} [props.linkLabel] - Accessible name of an in-page anchor.
 * @param {"loading"|"error"|"ready"} [props.status] - State of the data behind the number.
 * @param {() => void} [props.onRetry] - Reloads the data after a failure.
 * @returns {import("react").ReactElement} The card.
 * @sideEffects Calls `onRetry` when Try again is pressed.
 */
export function TodayStat({ icon: Icon, label, value, note, to, href, linkLabel, status = "ready", onRetry }) {
  const head = (
    <>
      <span className="stat__icon icon-tile" aria-hidden="true">
        <Icon size={18} strokeWidth={1.8} />
      </span>
      <span className="stat__label">{label}</span>
    </>
  );

  if (status === "loading") {
    return (
      <div className="stat" role="status" aria-busy="true">
        {head}
        <span className="sr-only">Loading</span>
        <span className="skeleton skeleton--text today-stat__skeleton" aria-hidden="true" />
        <span className="skeleton skeleton--text today-stat__skeleton today-stat__skeleton--note" aria-hidden="true" />
      </div>
    );
  }

  if (status === "error") {
    return (
      <div className="stat stat--empty" role="alert">
        {head}
        <span className="stat__value" aria-hidden="true">—</span>
        <span className="stat__note today-stat__failed">Did not load</span>
        {onRetry && (
          <button type="button" className="today-stat__retry" onClick={() => onRetry()}>
            Try again<span className="sr-only">: {label}</span>
          </button>
        )}
      </div>
    );
  }

  if (href) {
    const isMissing = value === undefined || value === null || value === "";

    // An in-page anchor: the shared card links by route only.
    return (
      <a className={isMissing ? "stat stat--empty" : "stat"} href={href} aria-label={linkLabel}>
        {head}
        <span className="stat__value">{isMissing ? "—" : value}</span>
        {note && <span className="stat__note">{note}</span>}
      </a>
    );
  }

  return <StatCard icon={Icon} label={label} value={value} note={note} to={to} />;
}

/**
 * "Latest report": what the newest submitted visit report says, as a short
 * sentence, with the caregiver's own note and who sent it when.
 *
 * @param {object} props - Panel properties.
 * @param {"loading"|"error"|"ready"} props.status - State of the reports request.
 * @param {unknown} props.error - The failure, when there is one.
 * @param {() => void} props.onRetry - Reloads the reports.
 * @param {ReturnType<import("./statusSentence.js").composeStatus>|null} props.care - Composed status; null until the reports have loaded.
 * @param {object|null} props.report - The newest submitted report.
 * @param {string} props.profileId - The parent.
 * @returns {import("react").ReactElement} The panel.
 * @sideEffects None.
 */
export function LatestReportPanel({ status, error, onRetry, care, report, profileId }) {
  return (
    <section className="panel today-panel today-report" aria-labelledby="today-report-title" aria-busy={status === "loading" || undefined}>
      <div className="today-panel__head">
        <h2 className="block__title today-panel__title" id="today-report-title">Latest report</h2>
        {care?.tags.map((tag) => (
          <StatusTag key={tag.label} tone={tag.tone} label={tag.label} />
        ))}
      </div>

      {status === "loading" && (
        <div role="status">
          <span className="sr-only">Loading the latest report</span>
          <div aria-hidden="true"><SkeletonText lines={3} /></div>
        </div>
      )}

      {status === "error" && <BlockError what="The latest report" error={error} onRetry={onRetry} />}

      {care && (
        <>
          <p className="statement today-report__sentence">{care.statement}</p>

          {care.kind === "none" && (
            <p className="today-quiet">
              A report appears here after each visit, as soon as the caregiver sends it.
            </p>
          )}

          {care.kind === "stale" && care.previous && (
            <p className="today-quiet">That report said: {care.previous}</p>
          )}

          {care.attention.some((item) => item.note) && (
            <ul className="today-report__notes">
              {care.attention.filter((item) => item.note).map((item) => (
                <li key={item.key}>
                  <strong>{item.label}:</strong> {item.note}
                </li>
              ))}
            </ul>
          )}

          {care.kind === "current" && report?.observations && <CareNote text={report.observations} />}

          {care.signature && <p className="today-report__signature">{care.signature}</p>}

          {report && (
            <div>
              <Link className="button button--secondary" to={`/wellness/${profileId}/reports/${report._id}`}>
                Read the report
              </Link>
            </div>
          )}
        </>
      )}
    </section>
  );
}

/**
 * "Needs you": everything waiting for this family member, across all parents.
 * Uncapped; beyond five rows the rest sit behind "Show all N".
 *
 * @param {object} props - Panel properties.
 * @param {object[]} props.items - Rows from `buildNeedsYou`, most urgent first.
 * @param {boolean} props.isLoading - True while any source is still loading.
 * @param {{key: string, what: string, error: unknown, onRetry: () => void}[]} props.failures - Sources that failed, each with its own retry.
 * @param {(booking: object) => void} props.onRate - Opens the rating dialog for a finished booking.
 * @param {(reminderId: string) => void} props.onSnoozePlan - Hides the plan reminder for a day.
 * @param {boolean} props.isSnoozing - True while the reminder is being hidden.
 * @returns {import("react").ReactElement} The panel.
 * @sideEffects Calls the supplied handlers.
 */
export function NeedsYouPanel({ items, isLoading, failures, onRate, onSnoozePlan, isSnoozing }) {
  const [showAll, setShowAll] = useState(false);
  const isSettled = !isLoading && failures.length === 0;
  const visible = showAll ? items : items.slice(0, NEEDS_YOU_VISIBLE);
  const hidden = items.length - visible.length;

  return (
    <section
      className="panel today-panel today-needs"
      id="today-needs"
      aria-labelledby="today-needs-title"
      aria-busy={isLoading || undefined}
    >
      <div className="today-panel__head">
        <h2 className="block__title today-panel__title" id="today-needs-title">Needs you</h2>
        {isSettled && items.length > 0 && (
          <>
            <span className="count" aria-hidden="true">{items.length}</span>
            <span className="sr-only">{plural(items.length, "thing")}</span>
          </>
        )}
      </div>

      {isSettled && items.length === 0 && (
        <p className="today-quiet">Nothing is waiting for you right now.</p>
      )}

      {visible.length > 0 && (
        <ul className="today-needs__list">
          {visible.map((item, index) => {
            const buttonClass = index === 0 ? "button button--primary" : "button button--secondary";

            return (
              <li className="today-needs__item" key={item.id}>
                <div className="today-needs__text">
                  <p className="today-needs__title">
                    {item.title}
                    {item.tag && <> <StatusTag tone="urgent" label={item.tag} /></>}
                  </p>
                  {item.sub && <p className="today-needs__sub">{item.sub}</p>}
                </div>
                <div className="today-needs__actions">
                  {item.action.kind === "rate" ? (
                    <Button
                      type="button"
                      variant={index === 0 ? "primary" : "secondary"}
                      aria-label={item.title}
                      onClick={() => onRate(item.action.booking)}
                    >
                      {item.action.label}
                    </Button>
                  ) : (
                    <Link className={buttonClass} to={item.action.to} aria-label={`${item.action.label}: ${item.title}`}>
                      {item.action.label}
                    </Link>
                  )}
                  {item.action.kind === "plan" && (
                    <Button
                      type="button"
                      variant="ghost"
                      isLoading={isSnoozing}
                      onClick={() => onSnoozePlan(item.action.reminderId)}
                    >
                      Remind me tomorrow
                    </Button>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
      )}

      {hidden > 0 && (
        <div>
          <button type="button" className="today-panel__link today-needs__more" aria-expanded="false" onClick={() => setShowAll(true)}>
            Show all {items.length}
          </button>
        </div>
      )}

      {isLoading && (
        <div role="status">
          <span className="sr-only">Checking what needs you</span>
          <div aria-hidden="true"><SkeletonRows count={visible.length > 0 ? 1 : 2} /></div>
        </div>
      )}

      {failures.map((failure) => (
        <BlockError key={failure.key} what={failure.what} error={failure.error} onRetry={failure.onRetry} />
      ))}
    </section>
  );
}

/**
 * The people caring for this parent, each linking to the bookings.
 *
 * @param {object} props - Panel properties.
 * @param {"loading"|"error"|"ready"} props.status - State of the bookings request.
 * @param {unknown} props.error - The failure, when there is one.
 * @param {() => void} props.onRetry - Reloads the bookings.
 * @param {object[]} props.team - Entries from `buildCareTeam`.
 * @param {string} props.parentName - The parent's name.
 * @param {Date} props.now - The moment the page was loaded.
 * @returns {import("react").ReactElement} The panel.
 * @sideEffects None.
 */
export function CareTeamPanel({ status, error, onRetry, team, parentName, now }) {
  let content = <SkeletonRows count={2} />;

  if (status === "error") {
    content = <BlockError what="The care team" error={error} onRetry={onRetry} />;
  } else if (status === "ready" && team.length === 0) {
    content = (
      <p className="today-quiet">
        No caregiver is looking after {parentName} yet. <Link to="/caregivers">Find a caregiver</Link>
      </p>
    );
  } else if (status === "ready") {
    content = (
      <ul className="today-rows">
        {team.map((member) => (
          <li key={member.id}>
            <Link className="row today-rows__row" to={member.awaitingReply ? "/bookings?status=current" : "/bookings"}>
              <span className="row__main">
                <span className="row__title">{member.name}</span>
                <span className="row__sub">
                  {member.service ? `${member.service.charAt(0).toUpperCase()}${member.service.slice(1)}` : "Care"}
                  {member.next && `. Next visit ${dayLabel(member.next.occurrence.date, now, { inSentence: true })}`}
                  {!member.awaitingReply && !member.next && ". No visit ahead"}
                </span>
              </span>
              {member.awaitingReply && <StatusTag status="pending" domain="booking" />}
            </Link>
          </li>
        ))}
      </ul>
    );
  }

  return (
    <section className="panel today-panel today-team" aria-labelledby="today-team-title" aria-busy={status === "loading" || undefined}>
      <h2 className="block__title today-panel__title" id="today-team-title">Care team</h2>
      {content}
    </section>
  );
}

/**
 * The recent visit reports as rows: the day, who wrote it, and what was recorded.
 *
 * @param {object} props - Panel properties.
 * @param {"loading"|"error"|"ready"} props.status - State of the reports request.
 * @param {unknown} props.error - The failure, when there is one.
 * @param {() => void} props.onRetry - Reloads the reports.
 * @param {object[]} props.reports - Submitted reports, newest first.
 * @param {string} props.profileId - The parent.
 * @param {Date} props.now - The moment the page was loaded.
 * @returns {import("react").ReactElement} The panel.
 * @sideEffects None.
 */
export function RecentReportsPanel({ status, error, onRetry, reports, profileId, now }) {
  let content = <SkeletonRows count={3} />;

  if (status === "error") {
    content = <BlockError what="The reports" error={error} onRetry={onRetry} />;
  } else if (status === "ready") {
    content = (
      <ul className="today-rows">
        {reports.map((report) => {
          const parts = describeReportFields(report);
          const needsLook = parts.filter((part) => part.attention);

          return (
            <li key={report._id}>
              <Link className="row today-rows__row" to={`/wellness/${profileId}/reports/${report._id}`}>
                <span className="row__main">
                  <span className="row__title">
                    {dayLabel(report.visitDate, now)}
                    {report.caregiver?.name && <span className="today-rows__by">, {report.caregiver.name}</span>}
                  </span>
                  <span className="row__sub">
                    {parts.map((part) => part.text).join(" ") || "No mood, meal or medicine details."}
                  </span>
                </span>
                {needsLook.length > 0 && (
                  <StatusTag
                    tone="attention"
                    label={(needsLook.find((part) => part.key === "medicine") || needsLook[0]).tag}
                  />
                )}
              </Link>
            </li>
          );
        })}
      </ul>
    );
  }

  return (
    <section className="panel today-panel today-reports" aria-labelledby="today-reports-title" aria-busy={status === "loading" || undefined}>
      <div className="today-panel__head today-panel__head--spread">
        <h2 className="block__title today-panel__title" id="today-reports-title">Recent reports</h2>
        <Link className="today-panel__link" to={`/wellness/${profileId}`}>All reports</Link>
      </div>
      {content}
    </section>
  );
}

/**
 * What the profile does not hold yet, each linking to the place it is added.
 * This is how the details the short create form no longer asks for get collected.
 *
 * @param {{profileId: string, parentName: string, missing: {key: string, label: string, tab: string, open: string}[]}} props - The parent and what is missing.
 * @returns {import("react").ReactElement|null} The panel, or nothing when the profile is complete.
 * @sideEffects None.
 */
export function ProfileGapsPanel({ profileId, parentName, missing }) {
  if (missing.length === 0) {
    return null;
  }

  return (
    <section className="panel today-panel today-gaps" aria-labelledby="today-gaps-title">
      <h2 className="block__title today-panel__title" id="today-gaps-title">Still to add to {parentName}&rsquo;s profile</h2>
      <p className="today-quiet">These were not asked when the profile was created. Add them when you have a minute.</p>
      <ul className="today-gaps__list">
        {missing.map((item) => (
          <li key={item.key}>
            <Link
              className="button button--secondary"
              to={
                item.open === "notes"
                  ? `/elderly-profiles/${profileId}?edit=notes`
                  : `/elderly-profiles/${profileId}?tab=${item.tab}&add=1`
              }
            >
              {item.label}
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
