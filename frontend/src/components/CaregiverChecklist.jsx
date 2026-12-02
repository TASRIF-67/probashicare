import { useCallback, useEffect, useRef, useState } from "react";
import { Button } from "./Button.jsx";
import { CheckIcon, MinusIcon, UndoIcon } from "./Icons.jsx";
import { ChoiceChips } from "./ui/ChoiceChips.jsx";
import { StatusTag } from "./ui/StatusTag.jsx";
import { useToast } from "../context/ToastContext.jsx";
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
 * Task status changes for the caregiver's checklists: one tap marks a task
 * done, Skip needs a reason, and both can be undone (on the row and in the toast).
 * The row changes at once and goes back if the request fails.
 *
 * Toasts raised here leave with the page, so "Done: … Undo" is never left on
 * screen after the caregiver has moved on.
 *
 * @param {(update: (task: object) => object|null) => void} applyUpdate - Replaces a task in the loaded lists: called with a function that maps the task with the given id to its new value.
 * @returns {{busyIds: string[], complete: (task: object) => Promise<void>, skip: (task: object, reason: string) => Promise<void>, undo: (task: object) => Promise<void>}} Actions and the tasks being saved.
 * @sideEffects Calls the task status API and shows toasts.
 */
export function useChecklistActions(applyUpdate) {
  const { showToast } = useToast();
  const [busyIds, setBusyIds] = useState([]);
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

  const notify = useCallback((message, tone, options) => {
    if (isMountedRef.current) {
      toastDismissersRef.current.push(showToast(message, tone, options));
    }
  }, [showToast]);

  /**
   * Sets a task's status optimistically and rolls back on failure.
   * @param {object} task - Task as currently shown.
   * @param {"pending"|"completed"|"skipped"} status - New status.
   * @param {string} [reason] - Skip reason (required for "skipped").
   * @returns {Promise<object|null>} The saved task, or null when the change was rolled back.
   */
  async function setStatus(task, status, reason = "") {
    const replace = (next) => applyUpdate((entry) => (entry.id === task.id ? next : null));

    setBusyIds((ids) => [...ids, task.id]);
    replace({ ...task, status, skipReason: status === "skipped" ? reason : "" });

    try {
      const result = await careVisitService.updateTaskStatus(task.id, status, reason, "");

      replace(result.task);
      return result.task;
    } catch (error) {
      replace(task);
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
   */
  async function undo(task) {
    await setStatus(task, "pending");
  }

  return {
    busyIds,
    undo,
    /**
     * Marks a task done with one tap; the toast offers Undo.
     * @param {object} task - Task to complete.
     * @returns {Promise<void>}
     */
    async complete(task) {
      const saved = await setStatus(task, "completed");

      if (saved) {
        notify(`Done: ${task.title}`, "success", { action: { label: "Undo", onClick: () => undo(saved) } });
      }
    },
    /**
     * Marks a task skipped with a reason; the toast offers Undo.
     * @param {object} task - Task to skip.
     * @param {string} reason - Why, for the family.
     * @returns {Promise<void>}
     */
    async skip(task, reason) {
      const saved = await setStatus(task, "skipped", reason);

      if (saved) {
        notify(`Skipped: ${task.title}`, "success", { action: { label: "Undo", onClick: () => undo(saved) } });
      }
    },
  };
}

/**
 * One visit's checklist: every task as a 56 px row. To do: the whole row is the
 * "done" button, with Skip beside it (Skip opens reason chips). Done or skipped:
 * a quiet row with Undo. A task ticked during the visit keeps its place instead
 * of jumping away under the thumb; tasks still to do come first, high priority
 * first.
 *
 * @param {{tasks: object[], actions: ReturnType<typeof useChecklistActions>, label: string, emptyText?: string}} props - This visit's tasks (only ever one person's), the shared actions, the list's accessible name, and what to say when there are none.
 * @returns {import("react").ReactElement} The list.
 * @sideEffects Calls the actions.
 */
export function VisitChecklist({ tasks, actions, label, emptyText = "The family has not set any tasks for this visit." }) {
  const [skippingId, setSkippingId] = useState("");
  const [skipReason, setSkipReason] = useState("");
  // Where each task sat when this list first showed it: "todo" or "finished".
  const homeRef = useRef({});

  for (const task of tasks) {
    if (!(task.id in homeRef.current)) {
      homeRef.current[task.id] = task.status === "pending" ? "todo" : "finished";
    }
  }

  const ordered = [...tasks].sort((left, right) => {
    const leftHome = homeRef.current[left.id] === "todo" ? 0 : 1;
    const rightHome = homeRef.current[right.id] === "todo" ? 0 : 1;

    return leftHome - rightHome
      || (PRIORITY_ORDER[left.priority] ?? 1) - (PRIORITY_ORDER[right.priority] ?? 1);
  });

  if (tasks.length === 0) {
    return <p className="checklist__none">{emptyText}</p>;
  }

  /**
   * Closes the reason chips.
   * @returns {void}
   */
  function closeSkip() {
    setSkippingId("");
    setSkipReason("");
  }

  /**
   * Renders one task.
   * @param {object} task - Task.
   * @returns {import("react").ReactElement} List item.
   */
  function renderItem(task) {
    const isBusy = actions.busyIds.includes(task.id);
    const detail = task.instructions ? <span className="checklist-item__text">{task.instructions}</span> : null;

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
              {detail}
              <span className="checklist-item__meta">
                <StatusTag status={task.status} domain="task" />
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
            onClick={() => actions.undo(task)}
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
          onClick={() => {
            if (isSkipping) {
              closeSkip();
            }

            actions.complete(task);
          }}
        >
          <span className="checklist-item__box" aria-hidden="true" />
          <span className="checklist-item__body">
            <span className="sr-only">Mark done: </span>
            <span className="checklist-item__title">
              {task.title}
              {task.priority === "high" && <StatusTag status="high" domain="priority" />}
            </span>
            {detail}
          </span>
        </button>
        {!isSkipping && (
          <Button
            type="button"
            variant="ghost"
            className="checklist-item__side"
            disabled={isBusy}
            aria-label={`Skip: ${task.title}`}
            onClick={() => {
              setSkippingId(task.id);
              setSkipReason("");
            }}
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
              <Button
                type="button"
                disabled={reasonIsMissing}
                onClick={() => {
                  const reason = skipReason.trim();

                  closeSkip();
                  actions.skip(task, reason);
                }}
              >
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
    <ul className="checklist-list" aria-label={label}>
      {ordered.map(renderItem)}
    </ul>
  );
}
