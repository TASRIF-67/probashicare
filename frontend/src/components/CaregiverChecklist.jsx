import { useEffect, useId, useRef, useState } from "react";
import { Button } from "./Button.jsx";
import { CheckIcon, MinusIcon, UndoIcon } from "./Icons.jsx";
import { ChoiceChips } from "./ui/ChoiceChips.jsx";
import { LoadState } from "./ui/LoadState.jsx";
import { StatusTag } from "./ui/StatusTag.jsx";
import { useToast } from "../context/ToastContext.jsx";
import { useAsync } from "../hooks/useAsync.js";
import { calendarDateKey, careDateKey, formatCalendarDate } from "../lib/careTime.js";
import { normalizeApiError } from "../services/api.js";
import { careVisitService } from "../services/careVisitService.js";

const SKIP_REASONS = [
  "Not needed today",
  "Refused today",
  "Item not available",
  "Ran out of time",
];

const PRIORITY_ORDER = { high: 0, medium: 1, low: 2 };
const MINIMUM_REASON_LENGTH = 3;

/**
 * The most specific message for a failed request: the server's own message
 * first, then the network explanation, then the fallback.
 * @param {unknown} error - Error thrown by a service call.
 * @param {string} fallback - Used when nothing more specific exists.
 * @returns {string} Message for the person.
 * @sideEffects None.
 */
function describeError(error, fallback) {
  const { message, details, status, code } = normalizeApiError(error);
  const fieldMessage = Object.values(details || {}).find((value) => typeof value === "string" && value);

  if (fieldMessage) {
    return fieldMessage;
  }

  return status || code ? message : fallback;
}

/**
 * Groups the tasks still to do by visit: today first, then coming visits, then
 * visits that have passed, then tasks with no date. High priority leads each group.
 * @param {object[]} tasks - Tasks to do, in any order.
 * @param {string} todayKey - Today's date in Bangladesh, "YYYY-MM-DD".
 * @returns {{key: string, label: string, tasks: object[]}[]} Groups in display order.
 * @sideEffects None.
 */
function groupByVisit(tasks, todayKey) {
  const groups = new Map();

  for (const task of tasks) {
    const key = calendarDateKey(task.visitDate);

    if (!groups.has(key)) {
      groups.set(key, []);
    }

    groups.get(key).push(task);
  }

  /** Today 0, coming visits 1, passed visits 2, no date 3. */
  const rank = (key) => (key === "" ? 3 : key === todayKey ? 0 : key > todayKey ? 1 : 2);

  return [...groups.entries()]
    .sort(([left], [right]) => rank(left) - rank(right) || (rank(left) === 2 ? right.localeCompare(left) : left.localeCompare(right)))
    .map(([key, items]) => ({
      key: key || "none",
      label: key === "" ? "No date set" : key === todayKey ? "Today" : formatCalendarDate(key),
      tasks: items.sort((left, right) => (PRIORITY_ORDER[left.priority] ?? 1) - (PRIORITY_ORDER[right.priority] ?? 1)),
    }));
}

/**
 * The caregiver's checklist for one care recipient. One tap on a row marks the
 * task done; "Skip" asks for a reason; both can be undone.
 *
 * Safety: the list is loaded per recipient through `useAsync`, which drops the
 * previous recipient's tasks the moment the id changes and ignores a late
 * answer, so another person's tasks can never stay on screen — a failed load
 * shows an error with Retry, never an old or an empty list. Give the component
 * `key={elderlyProfileId}` as well, so open skip panels do not carry over.
 *
 * @param {{elderlyProfileId: string, elderlyName?: string}} props - Assigned recipient and their name.
 * @returns {import("react").ReactElement} Visit checklist.
 * @sideEffects Loads the recipient's tasks and updates task status through the API.
 */
export function CaregiverChecklist({ elderlyProfileId, elderlyName }) {
  const { showToast } = useToast();
  const headingId = useId();
  const tasks = useAsync(
    async () => (await careVisitService.listTasks(elderlyProfileId)).tasks || [],
    [elderlyProfileId],
    { enabled: Boolean(elderlyProfileId) },
  );
  const [busyIds, setBusyIds] = useState([]);
  const [skippingId, setSkippingId] = useState("");
  const [skipReason, setSkipReason] = useState("");
  // Where each task sat when the list loaded. A task ticked during this visit keeps
  // its place (ticked, with Undo beside it) instead of jumping away under the thumb.
  const homeRef = useRef({ profileId: elderlyProfileId, groups: {} });

  if (homeRef.current.profileId !== elderlyProfileId || tasks.status === "loading") {
    homeRef.current = { profileId: elderlyProfileId, groups: {} };
  }

  // Toasts raised by this checklist leave with it, so "Done: … Undo" for one
  // recipient is never left on screen under another recipient's name.
  const toastDismissersRef = useRef([]);
  const isMountedRef = useRef(true);

  useEffect(() => {
    isMountedRef.current = true;

    return () => {
      isMountedRef.current = false;

      for (const dismiss of toastDismissersRef.current) {
        dismiss();
      }

      toastDismissersRef.current = [];
    };
  }, []);

  const taskList = tasks.data || [];
  const todayKey = careDateKey();
  const current = [];
  const earlier = [];
  let remaining = 0;

  for (const task of taskList) {
    if (!(task.id in homeRef.current.groups)) {
      homeRef.current.groups[task.id] = task.status === "pending" ? "current" : "earlier";
    }

    (homeRef.current.groups[task.id] === "current" ? current : earlier).push(task);

    if (task.status === "pending") {
      remaining += 1;
    }
  }

  const visitGroups = groupByVisit(current, todayKey);
  earlier.sort((left, right) => calendarDateKey(right.visitDate).localeCompare(calendarDateKey(left.visitDate)));

  /**
   * Shows a toast that is removed if this checklist goes away first.
   * @param {string} message - Toast text.
   * @param {"success"|"error"|"info"} tone - Toast tone.
   * @param {object} [options] - Toast options (action, duration).
   * @returns {void}
   * @sideEffects Shows a toast and remembers how to dismiss it.
   */
  function notify(message, tone, options) {
    if (!isMountedRef.current) {
      return;
    }

    toastDismissersRef.current.push(showToast(message, tone, options));
  }

  /**
   * Sets a task's status: the row changes at once and returns to what it was if the request fails.
   * @param {object} task - Task as currently shown.
   * @param {"pending"|"completed"|"skipped"} status - New status.
   * @param {string} [reason] - Skip reason (required for "skipped").
   * @returns {Promise<object|null>} The saved task, or null when the change was rolled back.
   * @sideEffects Calls the status API, updates the list, shows an error toast on failure.
   */
  async function setStatus(task, status, reason = "") {
    setBusyIds((ids) => [...ids, task.id]);
    tasks.setData((list) => (list || []).map((entry) => (
      entry.id === task.id ? { ...entry, status, skipReason: status === "skipped" ? reason : "" } : entry
    )));

    try {
      const result = await careVisitService.updateTaskStatus(task.id, status, reason, "");

      tasks.setData((list) => (list || []).map((entry) => (entry.id === task.id ? result.task : entry)));
      return result.task;
    } catch (error) {
      tasks.setData((list) => (list || []).map((entry) => (entry.id === task.id ? task : entry)));
      notify(`“${task.title}” was not saved. ${describeError(error, "Please try again.")}`, "error");
      return null;
    } finally {
      setBusyIds((ids) => ids.filter((id) => id !== task.id));
    }
  }

  /**
   * Puts a task back on the to-do list.
   * @param {object} task - Completed or skipped task.
   * @returns {Promise<void>}
   * @sideEffects Calls the status API.
   */
  async function undo(task) {
    await setStatus(task, "pending");
  }

  /**
   * Marks a task done with one tap.
   * @param {object} task - Task to complete.
   * @returns {Promise<void>}
   * @sideEffects Calls the status API; shows a toast with Undo.
   */
  async function complete(task) {
    if (skippingId === task.id) {
      closeSkip();
    }

    const saved = await setStatus(task, "completed");

    if (saved) {
      notify(`Done: ${task.title}`, "success", { action: { label: "Undo", onClick: () => undo(saved) } });
    }
  }

  /**
   * Opens the reason chips for one task.
   * @param {object} task - Task to skip.
   * @returns {void}
   * @sideEffects Updates the skip panel state.
   */
  function openSkip(task) {
    setSkippingId(task.id);
    setSkipReason("");
  }

  /**
   * Closes the reason chips.
   * @returns {void}
   * @sideEffects Clears the skip panel state.
   */
  function closeSkip() {
    setSkippingId("");
    setSkipReason("");
  }

  /**
   * Marks the task skipped with the chosen reason.
   * @param {object} task - Task to skip.
   * @returns {Promise<void>}
   * @sideEffects Calls the status API; shows a toast with Undo.
   */
  async function confirmSkip(task) {
    const reason = skipReason.trim();

    closeSkip();
    const saved = await setStatus(task, "skipped", reason);

    if (saved) {
      notify(`Skipped: ${task.title}`, "success", { action: { label: "Undo", onClick: () => undo(saved) } });
    }
  }

  /**
   * Renders the facts under a task's title.
   * @param {object} task - Task.
   * @returns {import("react").ReactElement|null} The family's instructions, when there are any.
   */
  function renderDetail(task) {
    return (
      task.instructions ? <span className="checklist-item__text">{task.instructions}</span> : null
    );
  }

  /**
   * Renders one task. To do: the whole row is the "done" button, with Skip beside it.
   * Finished: a quiet row with Undo.
   * @param {object} task - Task.
   * @param {boolean} showDate - Show the visit date in the row (rows not grouped by visit).
   * @returns {import("react").ReactElement} List item.
   */
  function renderItem(task, showDate) {
    const isBusy = busyIds.includes(task.id);
    const dateKey = calendarDateKey(task.visitDate);
    const dateLabel = dateKey ? (dateKey === todayKey ? "Today" : formatCalendarDate(dateKey)) : "";

    if (task.status !== "pending") {
      return (
        <li className="checklist-item" data-state={task.status} key={task.id}>
          <div className="checklist-item__static">
            <span className="checklist-item__box" aria-hidden="true">
              {task.status === "completed"
                ? <CheckIcon size={20} strokeWidth={3} />
                : <MinusIcon size={20} strokeWidth={3} />}
            </span>
            <span className="checklist-item__body">
              <span className="checklist-item__title">{task.title}</span>
              {renderDetail(task)}
              <span className="checklist-item__meta">
                <StatusTag status={task.status} domain="task" />
                {showDate && dateLabel && <span>{dateLabel}</span>}
              </span>
              {task.status === "skipped" && task.skipReason && (
                <span className="checklist-item__text">
                  <strong>Why it was skipped:</strong> {task.skipReason}
                </span>
              )}
            </span>
          </div>
          <Button
            type="button"
            variant="ghost"
            className="checklist-item__side"
            disabled={isBusy}
            aria-label={`Undo: ${task.title}`}
            onClick={() => undo(task)}
          >
            <UndoIcon size={20} aria-hidden="true" />
            Undo
          </Button>
        </li>
      );
    }

    const isSkipping = skippingId === task.id;
    const reasonIsMissing = skipReason.trim().length < MINIMUM_REASON_LENGTH;

    return (
      <li className="checklist-item" data-state="pending" key={task.id}>
        <button
          type="button"
          className="checklist-item__tap"
          disabled={isBusy}
          onClick={() => complete(task)}
        >
          <span className="checklist-item__box" aria-hidden="true" />
          <span className="checklist-item__body">
            <span className="sr-only">Mark done: </span>
            <span className="checklist-item__title">
              {task.title}
              {task.priority === "high" && <StatusTag status="high" domain="priority" />}
            </span>
            {renderDetail(task)}
            {showDate && dateLabel && <span className="checklist-item__meta">{dateLabel}</span>}
          </span>
        </button>
        {!isSkipping && (
          <Button
            type="button"
            variant="ghost"
            className="checklist-item__side"
            disabled={isBusy}
            aria-label={`Skip: ${task.title}`}
            onClick={() => openSkip(task)}
          >
            Skip
          </Button>
        )}
        {isSkipping && (
          <div className="checklist-skip">
            <ChoiceChips
              legend="Why is it being skipped?"
              name={`skip-${task.id}`}
              allowOther
              otherInputLabel="Reason for skipping"
              otherPlaceholder="A few words for the family"
              value={skipReason}
              onChange={setSkipReason}
              options={SKIP_REASONS}
            />
            <div className="cluster">
              <Button type="button" disabled={reasonIsMissing} onClick={() => confirmSkip(task)}>
                Skip task
              </Button>
              <Button type="button" variant="ghost" onClick={closeSkip}>Cancel</Button>
              {reasonIsMissing && <span className="field__hint">Choose a reason. The family sees it.</span>}
            </div>
          </div>
        )}
      </li>
    );
  }

  return (
    <section className="checklist" aria-labelledby={headingId}>
      <div className="checklist__head">
        <h2 id={headingId}>{elderlyName ? `Tasks for ${elderlyName}` : "Tasks"}</h2>
        {tasks.status === "ready" && (
          <p className="checklist__count" aria-live="polite">
            {remaining > 0 ? <><span className="tabular">{remaining}</span> to do</> : "All done"}
          </p>
        )}
      </div>

      <LoadState
        status={tasks.status}
        error={tasks.error}
        onRetry={tasks.reload}
        errorTitle="The tasks did not load"
        loadingLabel="Loading tasks"
        empty={{
          title: "No tasks yet",
          body: elderlyName
            ? `${elderlyName}'s family has not set any tasks. When they do, they appear here.`
            : "The family has not set any tasks. When they do, they appear here.",
        }}
      >
        {() => (
          <div className="checklist__body">
            {visitGroups.length > 0 && (
              <div className="card card--flush">
                {visitGroups.map((group) => (
                  <section className="checklist-group" key={group.key} aria-label={group.label}>
                    <h3 className="checklist-group__label">{group.label}</h3>
                    <ul className="checklist-list">
                      {group.tasks.map((task) => renderItem(task, false))}
                    </ul>
                  </section>
                ))}
              </div>
            )}
            {visitGroups.length === 0 && (
              <p className="checklist__none">Nothing is waiting to be done.</p>
            )}
            {earlier.length > 0 && (
              <section className="checklist-earlier" aria-label="Done or skipped">
                <h3 className="checklist-group__label">
                  Done or skipped <span className="count count--neutral">{earlier.length}</span>
                </h3>
                <ul className="card card--flush checklist-list">
                  {earlier.map((task) => renderItem(task, true))}
                </ul>
              </section>
            )}
          </div>
        )}
      </LoadState>
    </section>
  );
}
