import { useEffect, useId, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { Button } from "../../components/Button.jsx";
import { useChecklistActions, VisitChecklist } from "../../components/CaregiverChecklist.jsx";
import { serviceLabel } from "../../components/booking/bookingFormat.js";
import {
  buildVisitBoard,
  collectAssignedVisits,
  countTasks,
} from "../../components/caregiver/visitTasksModel.js";
import { ChevronRightIcon } from "../../components/Icons.jsx";
import { LoadState, SkeletonRows } from "../../components/ui/LoadState.jsx";
import { PageHeader } from "../../components/ui/PageHeader.jsx";
import { VisitTime } from "../../components/ui/VisitTime.jsx";
import { useAsync } from "../../hooks/useAsync.js";
import { careDateKey, formatCalendarDate } from "../../lib/careTime.js";
import { plural } from "../../lib/format.js";
import { normalizeApiError } from "../../services/api.js";
import { bookingService } from "../../services/bookingService.js";
import { careVisitService } from "../../services/careVisitService.js";

const NEXT_VISITS_SHOWN = 6;

/**
 * "4 to do", "All 3 done", "No tasks": a visit's checklist in a few words.
 * @param {object} visit - Visit from `buildVisitBoard`.
 * @returns {string} Summary.
 * @sideEffects None.
 */
function summarise(visit) {
  if (visit.tasksState === "loading") return "";
  if (visit.tasksState === "error") return "Not loaded";

  const counts = countTasks(visit.tasks);

  if (counts.total === 0) return "No tasks";
  if (counts.pending === 0) return counts.total === 1 ? "Done" : `All ${counts.total} done`;
  if (counts.pending === counts.total) return plural(counts.total, "task");

  return `${counts.pending} of ${counts.total} to do`;
}

/**
 * When a visit is: the time on today's visits, the date and time otherwise.
 * @param {{visit: object, withDate: boolean, zoneLabel?: "full"|"none"}} props - The visit, whether to show its date, and whether to say "Bangladesh time" (rows leave it to the page heading).
 * @returns {import("react").ReactElement} Text.
 */
function VisitWhen({ visit, withDate, zoneLabel = "full" }) {
  if (!visit.timeSlot) {
    return <span>{withDate ? formatCalendarDate(visit.dateKey) : "Today"}</span>;
  }

  return (
    <VisitTime date={visit.date} slot={visit.timeSlot} part={withDate ? "both" : "time"} zoneLabel={zoneLabel} />
  );
}

/**
 * The failure of one person's tasks, with Retry. Says whose tasks, so nothing
 * else can be read as theirs.
 * @param {{name: string, error: unknown, onRetry: () => void}} props - The person, the error and the retry.
 * @returns {import("react").ReactElement} Inline error.
 */
function TasksError({ name, error, onRetry }) {
  return (
    <div className="visit-block__error" role="alert">
      <p>
        <strong>{name}&rsquo;s tasks did not load.</strong>{" "}
        {error ? normalizeApiError(error).message : ""}
      </p>
      <Button type="button" variant="secondary" onClick={() => onRetry()}>Try again</Button>
    </div>
  );
}

/**
 * One visit, open: who (full name), when (Bangladesh time), where, and its checklist.
 * @param {{visit: object, actions: object, error: unknown, onRetry: () => void, withDate: boolean, headingLevel?: "h2"|"h3"}} props - The visit, the checklist actions, the tasks error, the retry, and whether to show the date.
 * @returns {import("react").ReactElement} Panel.
 */
function VisitBlock({ visit, actions, error, onRetry, withDate, headingLevel = "h3" }) {
  const headingId = useId();
  const Heading = headingLevel;
  // On a failure the block says so in full below; the head stays quiet.
  const summary = visit.tasksState === "error" ? "" : summarise(visit);
  const where = visit.person.address || visit.person.area;

  return (
    <section className="card card--flush visit-block" id={`visit-${visit.key}`} aria-labelledby={headingId}>
      <div className="visit-block__head">
        <div className="visit-block__who">
          <Heading className="visit-block__name" id={headingId}>{visit.person.name}</Heading>
          <p className="visit-block__when">
            <VisitWhen visit={visit} withDate={withDate} />
            {visit.serviceType && <> · {serviceLabel(visit.serviceType)}</>}
          </p>
          {where && (
            <p className="visit-block__where">
              {where}
              {visit.person.mapsUrl && (
                <>
                  {" · "}
                  <a href={visit.person.mapsUrl} target="_blank" rel="noopener noreferrer">
                    Open in Maps<span className="sr-only"> (opens in a new tab)</span>
                  </a>
                </>
              )}
            </p>
          )}
        </div>
        {summary && <p className="checklist__count" aria-live="polite">{summary}</p>}
      </div>
      {visit.tasksState === "loading" && (
        <div className="visit-block__pad" role="status">
          <span className="sr-only">Loading {visit.person.name}&rsquo;s tasks</span>
          <div aria-hidden="true"><SkeletonRows count={2} /></div>
        </div>
      )}
      {visit.tasksState === "error" && (
        <div className="visit-block__pad">
          <TasksError name={visit.person.name} error={error} onRetry={onRetry} />
        </div>
      )}
      {visit.tasksState === "ready" && (
        <VisitChecklist
          tasks={visit.tasks}
          actions={actions}
          label={`Tasks for ${visit.person.name}`}
          emptyText={`The family has not set any tasks for this visit. Ask them on the visit, or write it in the report.`}
        />
      )}
    </section>
  );
}

/**
 * One visit as a row that opens its checklist in place.
 * @param {{visit: object, isOpen: boolean, onToggle: () => void, children: import("react").ReactNode}} props - The visit, whether it is open, the toggle, and the open checklist.
 * @returns {import("react").ReactElement} List item.
 */
function VisitRow({ visit, isOpen, onToggle, children }) {
  const panelId = useId();

  return (
    <li className="visit-row" id={`visit-${visit.key}`} data-open={isOpen || undefined}>
      <button
        type="button"
        className="visit-row__toggle"
        aria-expanded={isOpen}
        aria-controls={panelId}
        onClick={onToggle}
      >
        <span className="visit-row__main">
          <span className="visit-row__when"><VisitWhen visit={visit} withDate zoneLabel="none" /></span>
          <span className="visit-row__who">
            {visit.person.name}
            {visit.person.area && <span className="visit-row__area"> · {visit.person.area}</span>}
          </span>
        </span>
        <span className="visit-row__count">{summarise(visit)}</span>
        <ChevronRightIcon size={18} className="visit-row__chevron" aria-hidden="true" />
      </button>
      {isOpen && <div className="visit-row__panel" id={panelId}>{children}</div>}
    </li>
  );
}

/**
 * The caregiver's care tasks, visit by visit, the way the work is done:
 * today's visit first with its checklist open, then the next visits (each opens
 * its checklist in place), tasks the family set for any visit, and earlier
 * visits that still hold tasks. People are named by their full name.
 *
 * `?visit=<profileId>:<YYYY-MM-DD>` opens one visit (from Today and Bookings);
 * the older `?recipient=<profileId>` opens that person's next visit.
 *
 * Safety (bug 7): each person's tasks are loaded on their own and a visit shows
 * only its own person's tasks; when a load fails that person's visits say so,
 * by name, with Retry.
 *
 * @returns {import("react").ReactElement} Tasks page.
 * @sideEffects Loads the caregiver's bookings and each booked person's tasks; updates task status.
 */
export function CaregiverTasksPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const [todayKey] = useState(() => careDateKey());
  const [showAllNext, setShowAllNext] = useState(false);
  const bookings = useAsync(
    async () => (await bookingService.listCaregiverBookings()).bookings || [],
    [],
    { isEmpty: (list) => collectAssignedVisits(list).people.size === 0 },
  );
  const profileIds = bookings.data ? [...collectAssignedVisits(bookings.data).people.keys()].sort().join(",") : "";
  const tasks = useAsync(
    async () => {
      const ids = profileIds.split(",").filter(Boolean);
      const results = await Promise.allSettled(ids.map((id) => careVisitService.listTasks(id)));

      return Object.fromEntries(ids.map((id, index) => [
        id,
        results[index].status === "fulfilled"
          ? { ok: true, tasks: results[index].value?.tasks || [] }
          : { ok: false, error: results[index].reason },
      ]));
    },
    [profileIds],
    { enabled: Boolean(profileIds), isEmpty: () => false },
  );
  const actions = useChecklistActions((mapTask) => {
    tasks.setData((current) => {
      const next = {};

      for (const [id, entry] of Object.entries(current || {})) {
        next[id] = entry.ok
          ? { ...entry, tasks: entry.tasks.map((task) => mapTask(task) || task) }
          : entry;
      }

      return next;
    });
  });

  const board = bookings.data
    ? buildVisitBoard({
      bookings: bookings.data,
      tasksByProfile: tasks.status === "ready" ? tasks.data : null,
      todayKey,
    })
    : null;

  // Which visit the address asks for.
  let requestedKey = searchParams.get("visit") || "";
  const legacyRecipient = searchParams.get("recipient") || "";

  if (!requestedKey && legacyRecipient && board) {
    const first = [...board.today, ...board.upcoming].find((visit) => visit.profileId === legacyRecipient);
    requestedKey = first ? first.key : "";
  }

  const [openKeys, setOpenKeys] = useState(() => new Set());
  const isOpen = (key) => openKeys.has(key) || key === requestedKey;

  // Bring a linked visit into view once it is on the page.
  const boardReady = Boolean(board);
  useEffect(() => {
    if (!requestedKey || !boardReady) {
      return;
    }

    const target = document.getElementById(`visit-${requestedKey}`);
    target?.scrollIntoView({ block: "start" });
  }, [requestedKey, boardReady]);

  /**
   * Opens or closes one visit's checklist; the address follows the last one opened.
   * @param {string} key - Visit key.
   * @returns {void}
   */
  function toggle(key) {
    const opening = !isOpen(key);

    setOpenKeys((current) => {
      const next = new Set(current);

      if (opening) next.add(key);
      else next.delete(key);

      return next;
    });

    const params = new URLSearchParams(searchParams);
    params.delete("recipient");

    if (opening) params.set("visit", key);
    else if (key === requestedKey) params.delete("visit");

    setSearchParams(params, { replace: true });
  }

  /**
   * Renders the checklist of one visit inside a row.
   * @param {object} visit - Visit.
   * @returns {import("react").ReactElement} Checklist, skeleton or error.
   */
  function rowChecklist(visit) {
    if (visit.tasksState === "loading") {
      return <SkeletonRows count={2} />;
    }

    if (visit.tasksState === "error") {
      return <TasksError name={visit.person.name} error={tasks.data?.[visit.profileId]?.error} onRetry={tasks.reload} />;
    }

    return (
      <VisitChecklist
        tasks={visit.tasks}
        actions={actions}
        label={`Tasks for ${visit.person.name}, ${formatCalendarDate(visit.dateKey)}`}
        emptyText="The family has not set any tasks for this visit yet."
      />
    );
  }

  return (
    <>
      <PageHeader title="Care tasks" meta="What each family asked for, visit by visit. Times are Bangladesh time." />
      <LoadState
        status={bookings.status}
        error={bookings.error}
        onRetry={bookings.reload}
        errorTitle="Your visits did not load"
        loadingLabel="Loading your visits"
        empty={{
          title: "No visits yet",
          body: "When you accept a booking, each visit and the tasks the family sets for it appear here.",
          action: <Link className="button button--secondary" to="/caregiver/bookings">See bookings</Link>,
        }}
      >
        {() => {
          const { today, upcoming, earlier, anyVisit } = board;
          // With no visit today, the next one leads, open.
          const lead = today.length === 0 ? upcoming[0] || null : null;
          const rest = lead ? upcoming.slice(1) : upcoming;
          const shownNext = showAllNext ? rest : rest.slice(0, NEXT_VISITS_SHOWN);
          const errorFor = (visit) => tasks.data?.[visit.profileId]?.error;

          return (
            <div className="visit-tasks">
              <section className="visit-tasks__section" aria-labelledby="visit-tasks-today">
                <h2 className="visit-tasks__heading" id="visit-tasks-today">
                  {today.length > 1 ? "Today's visits" : "Today's visit"}
                </h2>
                {today.length === 0 && (
                  <p className="visit-tasks__quiet">
                    No visit today.
                    {lead
                      ? <> Your next visit is on {formatCalendarDate(lead.dateKey)} with {lead.person.name}; its tasks are below.</>
                      : " No visit is booked after today either."}
                  </p>
                )}
                {today.map((visit) => (
                  <VisitBlock
                    key={visit.key}
                    visit={visit}
                    actions={actions}
                    error={errorFor(visit)}
                    onRetry={tasks.reload}
                    withDate={false}
                  />
                ))}
              </section>

              {lead && (
                <section className="visit-tasks__section" aria-labelledby="visit-tasks-lead">
                  <h2 className="visit-tasks__heading" id="visit-tasks-lead">Next visit</h2>
                  <VisitBlock
                    visit={lead}
                    actions={actions}
                    error={errorFor(lead)}
                    onRetry={tasks.reload}
                    withDate
                  />
                </section>
              )}

              {rest.length > 0 && (
                <section className="visit-tasks__section" aria-labelledby="visit-tasks-next">
                  <h2 className="visit-tasks__heading" id="visit-tasks-next">{lead ? "Later visits" : "Next visits"}</h2>
                  <ul className="card card--flush visit-rows">
                    {shownNext.map((visit) => (
                      <VisitRow key={visit.key} visit={visit} isOpen={isOpen(visit.key)} onToggle={() => toggle(visit.key)}>
                        {rowChecklist(visit)}
                      </VisitRow>
                    ))}
                  </ul>
                  {rest.length > shownNext.length && (
                    <div>
                      <button type="button" className="visit-tasks__more" onClick={() => setShowAllNext(true)}>
                        Show all {rest.length} visits
                      </button>
                    </div>
                  )}
                </section>
              )}

              {anyVisit.length > 0 && (
                <section className="visit-tasks__section" aria-labelledby="visit-tasks-any">
                  <h2 className="visit-tasks__heading" id="visit-tasks-any">Any visit</h2>
                  <p className="visit-tasks__quiet">Tasks the family did not tie to a day. Do them on whichever visit suits.</p>
                  {anyVisit.map((entry) => (
                    <section className="card card--flush visit-block" key={entry.person.id} aria-label={`Any visit: ${entry.person.name}`}>
                      <div className="visit-block__head">
                        <div className="visit-block__who">
                          <h3 className="visit-block__name">{entry.person.name}</h3>
                          {entry.person.area && <p className="visit-block__where">{entry.person.area}</p>}
                        </div>
                        <p className="checklist__count">{summarise({ tasksState: "ready", tasks: entry.tasks })}</p>
                      </div>
                      <VisitChecklist tasks={entry.tasks} actions={actions} label={`Tasks for ${entry.person.name}, any visit`} />
                    </section>
                  ))}
                </section>
              )}

              {earlier.length > 0 && (
                <section className="visit-tasks__section" aria-labelledby="visit-tasks-earlier">
                  <h2 className="visit-tasks__heading" id="visit-tasks-earlier">Earlier visits</h2>
                  <ul className="card card--flush visit-rows">
                    {earlier.map((visit) => (
                      <VisitRow key={visit.key} visit={visit} isOpen={isOpen(visit.key)} onToggle={() => toggle(visit.key)}>
                        {rowChecklist(visit)}
                      </VisitRow>
                    ))}
                  </ul>
                </section>
              )}
            </div>
          );
        }}
      </LoadState>
    </>
  );
}

