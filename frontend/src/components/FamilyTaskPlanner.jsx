import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { Button, IconButton } from "./Button.jsx";
import { CheckIcon, PencilIcon, PlusIcon, TrashIcon } from "./Icons.jsx";
import { Input } from "./Input.jsx";
import { Select } from "./Select.jsx";
import { Textarea } from "./Textarea.jsx";
import { ChoiceChips } from "./ui/ChoiceChips.jsx";
import { ConfirmDialog } from "./ui/ConfirmDialog.jsx";
import { LoadState } from "./ui/LoadState.jsx";
import { StatusTag } from "./ui/StatusTag.jsx";
import { useToast } from "../context/ToastContext.jsx";
import { useAsync } from "../hooks/useAsync.js";
import { calendarDateKey, careDateKey, formatCalendarDate } from "../lib/careTime.js";
import { normalizeApiError } from "../services/api.js";
import { bookingService } from "../services/bookingService.js";
import { careVisitService } from "../services/careVisitService.js";

/**
 * Common visit tasks. Tapping one adds it to the next booked visit at once.
 * `label` is what the chip says; `title` is the task the caregiver reads.
 */
const QUICK_TASKS = [
  { label: "Morning medicines", title: "Give the morning medicines" },
  { label: "Blood pressure", title: "Check blood pressure" },
  { label: "Blood sugar", title: "Check blood sugar" },
  { label: "Lunch", title: "Help with lunch" },
  { label: "Drinking water", title: "Remind to drink water" },
  { label: "Short walk", title: "Take a short walk together" },
  { label: "Bathing", title: "Help with bathing" },
  { label: "Tidy the room", title: "Tidy the room" },
];

const PRIORITY_OPTIONS = [
  { value: "low", label: "Low" },
  { value: "medium", label: "Medium" },
  { value: "high", label: "High" },
];

const PRIORITY_ORDER = { high: 0, medium: 1, low: 2 };
const ASSIGNED_STATUSES = ["accepted", "confirmed"];
const DATE_CHIP_LIMIT = 6;
const TASK_FIELDS = ["title", "priority", "visitDate", "instructions", "caregiverUserId"];

/**
 * The most specific message for a failed request: the server's field message
 * first ("Select a future or current visit date."), then its general message
 * or the network explanation, then the fallback.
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
 * Reads the caregivers and upcoming visits booked for one parent out of the family's bookings.
 * @param {object[]} bookings - Every booking of the family.
 * @param {string} elderlyProfileId - The parent this planner is for.
 * @returns {{caregivers: {id: string, name: string}[], visits: {dateKey: string, caregiverId: string}[], names: Record<string, string>, hasPendingRequest: boolean}}
 *   Caregivers with an accepted booking, their visits from today (Bangladesh) onward in date order, every caregiver name seen, and whether a request still awaits a reply.
 * @sideEffects Reads the current date.
 */
function readSchedule(bookings, elderlyProfileId) {
  const todayKey = careDateKey();
  const caregivers = [];
  const visits = [];
  const names = {};
  let hasPendingRequest = false;

  for (const booking of bookings) {
    if (String(booking.elderlyProfileId) !== String(elderlyProfileId) || !booking.caregiverId) {
      continue;
    }

    const caregiverId = String(booking.caregiverId);

    if (booking.caregiver?.name) {
      names[caregiverId] = booking.caregiver.name;
    }

    if (booking.status === "pending") {
      hasPendingRequest = true;
    }

    if (!ASSIGNED_STATUSES.includes(booking.status)) {
      continue;
    }

    if (!caregivers.some((caregiver) => caregiver.id === caregiverId)) {
      caregivers.push({ id: caregiverId, name: booking.caregiver?.name || "Assigned caregiver" });
    }

    for (const occurrence of booking.occurrences || []) {
      const dateKey = calendarDateKey(occurrence.date);

      if (dateKey && dateKey >= todayKey && !visits.some((visit) => visit.dateKey === dateKey && visit.caregiverId === caregiverId)) {
        visits.push({ dateKey, caregiverId });
      }
    }
  }

  visits.sort((left, right) => left.dateKey.localeCompare(right.dateKey));

  return { caregivers, visits, names, hasPendingRequest };
}

/**
 * Orders tasks for the family: what is still to do first (soonest visit, then
 * priority), finished tasks after, newest visit first.
 * @param {object[]} tasks - Tasks from the API.
 * @returns {{todo: object[], finished: object[]}} Two ordered lists.
 * @sideEffects None.
 */
function groupTasks(tasks) {
  const todo = [];
  const finished = [];

  for (const task of tasks) {
    (task.status === "pending" ? todo : finished).push(task);
  }

  todo.sort((left, right) => {
    const leftKey = calendarDateKey(left.visitDate) || "9999";
    const rightKey = calendarDateKey(right.visitDate) || "9999";

    return leftKey.localeCompare(rightKey)
      || (PRIORITY_ORDER[left.priority] ?? 1) - (PRIORITY_ORDER[right.priority] ?? 1);
  });
  finished.sort((left, right) => calendarDateKey(right.visitDate).localeCompare(calendarDateKey(left.visitDate)));

  return { todo, finished };
}

/**
 * The fields of one task, shown in place of its row while it is being edited.
 * @param {{task: object, schedule: ReturnType<typeof readSchedule>, onSave: (task: object, form: object) => Promise<Record<string, string>|null>, onCancel: () => void}} props - Task, booked visits and caregivers, save and cancel actions. `onSave` resolves to field errors, or null on success.
 * @returns {import("react").ReactElement} Inline edit form.
 * @sideEffects Calls `onSave` and `onCancel`.
 */
function TaskEditFields({ task, schedule, onSave, onCancel }) {
  const todayKey = careDateKey();
  const originalDateKey = calendarDateKey(task.visitDate);
  const dateHasPassed = Boolean(originalDateKey) && originalDateKey < todayKey;
  const [form, setForm] = useState({
    title: task.title,
    instructions: task.instructions || "",
    priority: task.priority || "medium",
    visitDate: dateHasPassed ? "" : originalDateKey,
    caregiverUserId: String(task.caregiverUserId || schedule.caregivers[0]?.id || ""),
  });
  const [errors, setErrors] = useState({});
  const [isSaving, setIsSaving] = useState(false);
  const set = (name) => (value) => setForm((current) => ({ ...current, [name]: value }));

  const dateOptions = [];

  for (const visit of schedule.visits) {
    if (visit.caregiverId === form.caregiverUserId && dateOptions.length < DATE_CHIP_LIMIT) {
      dateOptions.push({ value: visit.dateKey, label: visit.dateKey === todayKey ? "Today" : formatCalendarDate(visit.dateKey) });
    }
  }

  if (form.visitDate && !dateOptions.some((option) => option.value === form.visitDate)) {
    // A date that is not one of the next booked visits (set earlier) stays selectable.
    dateOptions.unshift({ value: form.visitDate, label: formatCalendarDate(form.visitDate) });
  }

  dateOptions.push({ value: "", label: "No date" });

  /**
   * Moves the task to another caregiver and clears a date that caregiver does not visit on.
   * @param {import("react").ChangeEvent<HTMLSelectElement>} event - Caregiver selection.
   * @returns {void}
   * @sideEffects Updates the form.
   */
  function changeCaregiver(event) {
    const caregiverUserId = event.target.value;

    setForm((current) => ({
      ...current,
      caregiverUserId,
      visitDate: schedule.visits.some((visit) => visit.caregiverId === caregiverUserId && visit.dateKey === current.visitDate)
        ? current.visitDate
        : "",
    }));
  }

  /**
   * Saves the edited task.
   * @param {import("react").FormEvent<HTMLFormElement>} event - Form submission.
   * @returns {Promise<void>}
   * @sideEffects Calls `onSave`; shows field errors it returns.
   */
  async function handleSubmit(event) {
    event.preventDefault();

    if (!form.title.trim()) {
      setErrors({ title: "Add a task title." });
      return;
    }

    setIsSaving(true);
    const fieldErrors = await onSave(task, form);

    if (fieldErrors) {
      setErrors(fieldErrors);
      setIsSaving(false);
    }
  }

  return (
    <form className="tasks-edit" noValidate onSubmit={handleSubmit} aria-label={`Edit task: ${task.title}`}>
      {errors.form && <div className="alert alert--error" role="alert">{errors.form}</div>}
      <Input
        label="Task"
        value={form.title}
        maxLength={120}
        error={errors.title}
        onChange={(event) => set("title")(event.target.value)}
        data-autofocus=""
      />
      <ChoiceChips
        legend="Priority"
        name={`priority-${task.id}`}
        variant="segmented"
        value={form.priority}
        onChange={set("priority")}
        options={PRIORITY_OPTIONS}
        error={errors.priority}
      />
      {schedule.caregivers.length > 1 && (
        <Select
          label="Caregiver"
          value={form.caregiverUserId}
          onChange={changeCaregiver}
          options={schedule.caregivers.map((caregiver) => ({ value: caregiver.id, label: caregiver.name }))}
          error={errors.caregiverUserId}
        />
      )}
      <ChoiceChips
        legend="Visit"
        name={`visit-${task.id}`}
        value={form.visitDate}
        onChange={set("visitDate")}
        options={dateOptions}
        error={errors.visitDate}
        hint={dateHasPassed
          ? `It was set for ${formatCalendarDate(originalDateKey)}, which has passed. Choose the visit it moves to.`
          : undefined}
      />
      <Textarea
        label="Instructions"
        hint="Optional. Only what the caregiver needs to know."
        rows={3}
        maxLength={1000}
        value={form.instructions}
        error={errors.instructions}
        onChange={(event) => set("instructions")(event.target.value)}
      />
      <div className="cluster">
        <Button type="submit" isLoading={isSaving}>Save task</Button>
        <Button type="button" variant="ghost" disabled={isSaving} onClick={onCancel}>Cancel</Button>
      </div>
    </form>
  );
}

/**
 * One task as the family sees it.
 * @param {{task: object, caregiverName: string, canEdit: boolean, onEdit: (task: object) => void, onRemove: (task: object) => void}} props - Task, its caregiver's name, and the row actions.
 * @returns {import("react").ReactElement} Task row.
 * @sideEffects Calls `onEdit` and `onRemove`.
 */
function TaskRow({ task, caregiverName, canEdit, onEdit, onRemove }) {
  const isFinished = task.status !== "pending";
  const dateKey = calendarDateKey(task.visitDate);
  const dateLabel = dateKey ? (dateKey === careDateKey() ? "Today" : formatCalendarDate(dateKey)) : "No date";
  const facts = [dateLabel, caregiverName].filter(Boolean).join(" · ");

  return (
    <div
      className="tasks-row"
      data-finished={isFinished ? "true" : undefined}
      data-actions={canEdit && !isFinished ? "2" : "1"}
    >
      <div className="tasks-row__main">
        <p className="tasks-row__title">
          {task.title}
          {task.priority === "high" && !isFinished && <StatusTag status="high" domain="priority" />}
        </p>
        {task.instructions && <p className="tasks-row__text">{task.instructions}</p>}
        <p className="tasks-row__meta">
          {/* Under "To do" the heading already says it; the tag tells done from skipped. */}
          {isFinished && <StatusTag status={task.status} domain="task" />}
          <span>{facts}</span>
        </p>
        {task.skipReason && (
          <p className="tasks-row__note">
            <strong>Why it was skipped:</strong> {task.skipReason}
          </p>
        )}
        {task.notes && (
          <p className="tasks-row__note">
            <strong>{caregiverName ? `Note from ${caregiverName}:` : "Caregiver's note:"}</strong> {task.notes}
          </p>
        )}
      </div>
      <div className="tasks-row__actions">
        {canEdit && !isFinished && (
          <IconButton label={`Edit task: ${task.title}`} onClick={() => onEdit(task)}>
            <PencilIcon size={20} aria-hidden="true" />
          </IconButton>
        )}
        <IconButton label={`Remove task: ${task.title}`} onClick={() => onRemove(task)}>
          <TrashIcon size={20} aria-hidden="true" />
        </IconButton>
      </div>
    </div>
  );
}

/**
 * The family's care-task planner for one parent: the tasks, and an "Add a task"
 * area where one tap on a common task adds it to the next booked visit.
 * @param {{elderlyProfileId: string, elderlyName?: string}} props - Authorized profile and display name.
 * @returns {import("react").ReactElement} Task list and add area.
 * @sideEffects Loads bookings and tasks; creates, updates and deletes tasks through the API.
 */
export function FamilyTaskPlanner({ elderlyProfileId, elderlyName }) {
  const { showToast } = useToast();
  const name = elderlyName || "this parent";
  const tasks = useAsync(
    async () => (await careVisitService.listTasks(elderlyProfileId)).tasks || [],
    [elderlyProfileId],
  );
  const bookings = useAsync(
    async () => (await bookingService.listMyBookings()).bookings || [],
    [],
    { isEmpty: () => false },
  );
  const [editingId, setEditingId] = useState("");
  const [addingTitles, setAddingTitles] = useState([]);
  const [customTitle, setCustomTitle] = useState("");
  const [customError, setCustomError] = useState("");
  const [toRemove, setToRemove] = useState(null);
  const [isRemoving, setIsRemoving] = useState(false);
  const [removeError, setRemoveError] = useState("");

  const schedule = useMemo(
    () => readSchedule(bookings.data || [], elderlyProfileId),
    [bookings.data, elderlyProfileId],
  );
  const nextVisit = schedule.visits[0] || null;
  const targetCaregiverId = nextVisit?.caregiverId || schedule.caregivers[0]?.id || "";
  const targetCaregiverName = schedule.names[targetCaregiverId] || "the caregiver";
  const targetDateKey = nextVisit?.dateKey || "";
  const targetDateLabel = targetDateKey
    ? (targetDateKey === careDateKey() ? "today" : formatCalendarDate(targetDateKey))
    : "";
  const taskList = tasks.data || [];
  const groups = groupTasks(taskList);

  /**
   * Tells whether a task with this title is already waiting on the next visit.
   * @param {string} title - Task title.
   * @returns {boolean} True when adding it again would duplicate it.
   * @sideEffects None.
   */
  function isAlreadyPlanned(title) {
    const wanted = title.trim().toLowerCase();

    return taskList.some((task) => (
      task.status === "pending"
      && task.title.trim().toLowerCase() === wanted
      && calendarDateKey(task.visitDate) === targetDateKey
    ));
  }

  /**
   * Removes a task that was just added (the toast's Undo).
   * @param {object} task - The created task.
   * @returns {Promise<void>}
   * @sideEffects Deletes the task and updates the list.
   */
  async function undoAdd(task) {
    try {
      await careVisitService.deleteTask(task.id);
      tasks.setData((current) => (current || []).filter((entry) => entry.id !== task.id));
      setEditingId((current) => (current === task.id ? "" : current));
    } catch (error) {
      showToast(describeError(error, "The task could not be removed."), "error");
    }
  }

  /**
   * Adds a task to the next booked visit with medium priority.
   * @param {string} title - Task title.
   * @returns {Promise<string>} "" on success, otherwise the message to show.
   * @sideEffects Creates the task, updates the list and shows a toast with Undo.
   */
  async function addTask(title) {
    const cleanTitle = title.trim();

    setAddingTitles((current) => [...current, cleanTitle]);

    try {
      const result = await careVisitService.createTask({
        title: cleanTitle,
        instructions: "",
        priority: "medium",
        visitDate: targetDateKey,
        elderlyProfileId,
        caregiverUserId: targetCaregiverId,
      });

      // After a failed task load the list is not on screen; the next successful load will include this task.
      tasks.setData((current) => [result.task, ...(current || [])]);
      showToast(
        targetDateLabel ? `Added “${cleanTitle}” for ${targetDateLabel}` : `Added “${cleanTitle}”`,
        "success",
        { action: { label: "Undo", onClick: () => undoAdd(result.task) } },
      );
      return "";
    } catch (error) {
      return describeError(error, "The task could not be added.");
    } finally {
      setAddingTitles((current) => current.filter((entry) => entry !== cleanTitle));
    }
  }

  /**
   * Adds a common task with one tap.
   * @param {string} title - Quick-task title.
   * @returns {Promise<void>}
   * @sideEffects Creates the task; shows an error toast on failure.
   */
  async function addQuickTask(title) {
    const message = await addTask(title);

    if (message) {
      showToast(message, "error");
    }
  }

  /**
   * Adds the task typed in the "Something else" field.
   * @param {import("react").FormEvent<HTMLFormElement>} event - Form submission.
   * @returns {Promise<void>}
   * @sideEffects Creates the task; shows the server's message under the field on failure.
   */
  async function addCustomTask(event) {
    event.preventDefault();

    if (!customTitle.trim()) {
      setCustomError("Type the task first.");
      return;
    }

    if (isAlreadyPlanned(customTitle)) {
      setCustomError(targetDateLabel ? `That task is already on the list for ${targetDateLabel}.` : "That task is already on the list.");
      return;
    }

    setCustomError("");
    const message = await addTask(customTitle);

    if (message) {
      setCustomError(message);
    } else {
      setCustomTitle("");
    }
  }

  /**
   * Saves the fields edited in a row.
   * @param {object} task - Task being edited.
   * @param {{title: string, instructions: string, priority: string, visitDate: string, caregiverUserId: string}} form - Edited values.
   * @returns {Promise<Record<string, string>|null>} Field errors to show in the row, or null when saved.
   * @sideEffects Updates the task through the API and in the list.
   */
  async function saveTask(task, form) {
    try {
      const result = await careVisitService.updateTask(task.id, {
        title: form.title.trim(),
        instructions: form.instructions.trim(),
        priority: form.priority,
        visitDate: form.visitDate,
        elderlyProfileId,
        caregiverUserId: form.caregiverUserId,
      });

      tasks.setData((current) => (current || []).map((entry) => (entry.id === task.id ? result.task : entry)));
      setEditingId("");
      showToast("Task saved", "success");
      return null;
    } catch (error) {
      const details = normalizeApiError(error).details || {};
      const hasFieldMessage = TASK_FIELDS.some((field) => details[field]);

      return hasFieldMessage ? details : { form: describeError(error, "The task could not be saved.") };
    }
  }

  /**
   * Deletes the task chosen in the confirm dialog.
   * @returns {Promise<void>}
   * @sideEffects Deletes the task, updates the list and shows feedback.
   */
  async function removeTask() {
    setIsRemoving(true);
    setRemoveError("");

    try {
      await careVisitService.deleteTask(toRemove.id);
      tasks.setData((current) => (current || []).filter((entry) => entry.id !== toRemove.id));
      setEditingId((current) => (current === toRemove.id ? "" : current));
      showToast("Task removed", "success");
      setToRemove(null);
    } catch (error) {
      setRemoveError(describeError(error, "The task could not be removed."));
    } finally {
      setIsRemoving(false);
    }
  }

  /**
   * Renders one group of tasks as rows in a single surface.
   * @param {object[]} items - Tasks in display order.
   * @param {string} label - Accessible name of the list.
   * @returns {import("react").ReactElement} List of rows.
   */
  function renderList(items, label) {
    return (
      <ul className="tasks-list" aria-label={label}>
        {items.map((task) => (
          <li className="tasks-list__item" key={task.id}>
            {editingId === task.id ? (
              <TaskEditFields
                task={task}
                schedule={schedule}
                onSave={saveTask}
                onCancel={() => setEditingId("")}
              />
            ) : (
              <TaskRow
                task={task}
                caregiverName={schedule.names[String(task.caregiverUserId)] || ""}
                canEdit={schedule.caregivers.length > 0}
                onEdit={(entry) => setEditingId(entry.id)}
                onRemove={(entry) => {
                  setRemoveError("");
                  setToRemove(entry);
                }}
              />
            )}
          </li>
        ))}
      </ul>
    );
  }

  const removeIsFinished = toRemove ? toRemove.status !== "pending" : false;

  return (
    <div className="tasks-layout">
      <section className="panel tasks-add" aria-labelledby="tasks-add-title">
        <h2 className="block__title tasks-add__title" id="tasks-add-title">Add a task</h2>
        <LoadState
          status={bookings.status}
          error={bookings.error}
          onRetry={bookings.reload}
          errorTitle="The booked visits did not load"
          loadingLabel="Loading booked visits"
        >
          {() => (schedule.caregivers.length === 0 ? (
            <div className="tasks-add__blocked">
              <p>Tasks can be given once a caregiver has accepted a visit for {name}.</p>
              {schedule.hasPendingRequest && (
                <p className="tasks-add__context">Your booking request is still awaiting the caregiver&apos;s reply.</p>
              )}
              <div>
                {schedule.hasPendingRequest ? (
                  <Link className="button button--secondary" to="/bookings">See the request</Link>
                ) : (
                  <Link className="button button--primary" to="/caregivers">Find a caregiver</Link>
                )}
              </div>
            </div>
          ) : (
            <>
              <p className="tasks-add__context">
                {targetDateKey
                  ? <>Tap to add to the next visit: <strong>{targetDateLabel}</strong>, with {targetCaregiverName}.</>
                  : <>No visit is booked ahead, so a new task has no date yet. It goes to {targetCaregiverName}.</>}
              </p>
              <ul className="tasks-quick" aria-label="Common tasks">
                {QUICK_TASKS.map(({ label, title }) => {
                  const isPlanned = isAlreadyPlanned(title);
                  const isAdding = addingTitles.includes(title);

                  return (
                    <li key={title}>
                      <button
                        type="button"
                        className="button button--secondary tasks-quick__chip"
                        disabled={isPlanned || isAdding}
                        aria-busy={isAdding || undefined}
                        onClick={() => addQuickTask(title)}
                      >
                        {isPlanned
                          ? <CheckIcon size={20} aria-hidden="true" />
                          : <PlusIcon size={20} aria-hidden="true" />}
                        {label}
                        <span className="sr-only">{isPlanned ? `: “${title}” is already added` : `: add “${title}”`}</span>
                      </button>
                    </li>
                  );
                })}
              </ul>
              <form className="tasks-custom" noValidate onSubmit={addCustomTask}>
                <Input
                  label="Something else"
                  fieldClassName="tasks-custom__field"
                  value={customTitle}
                  maxLength={120}
                  placeholder="Type a task"
                  error={customError}
                  onChange={(event) => {
                    setCustomTitle(event.target.value);
                    setCustomError("");
                  }}
                />
                <Button
                  type="submit"
                  variant="secondary"
                  className="tasks-custom__submit"
                  isLoading={addingTitles.includes(customTitle.trim()) && customTitle.trim() !== ""}
                >
                  Add task
                </Button>
              </form>
            </>
          ))}
        </LoadState>
      </section>

      <div className="tasks-main">
        <LoadState
          status={tasks.status}
          error={tasks.error}
          onRetry={tasks.reload}
          errorTitle="The tasks did not load"
          loadingLabel="Loading tasks"
          empty={{
            title: "No tasks yet",
            body: `Tasks you add appear here, and ${name}'s caregiver ticks them off during the visit.`,
          }}
        >
          {() => (
            <>
              <section className="panel tasks-group" aria-labelledby="tasks-todo-title">
                <h2 className="block__title tasks-group__title" id="tasks-todo-title">
                  To do <span className="count tasks-group__count">{groups.todo.length}</span>
                </h2>
                {groups.todo.length > 0
                  ? renderList(groups.todo, "Tasks to do")
                  : <p className="tasks-group__none">Nothing is waiting. Add a task for the next visit.</p>}
              </section>
              {groups.finished.length > 0 && (
                <section className="panel tasks-group" aria-labelledby="tasks-finished-title">
                  <h2 className="block__title tasks-group__title" id="tasks-finished-title">
                    Done or skipped <span className="count count--neutral tasks-group__count">{groups.finished.length}</span>
                  </h2>
                  {renderList(groups.finished, "Tasks done or skipped")}
                </section>
              )}
            </>
          )}
        </LoadState>
      </div>

      <ConfirmDialog
        open={Boolean(toRemove)}
        title="Remove this task?"
        body={toRemove
          ? (removeIsFinished
            ? `“${toRemove.title}” and the caregiver's record of it (${toRemove.status === "skipped" ? "skipped, with the reason" : "done"}) will be removed for good.`
            : `“${toRemove.title}” will be taken off the caregiver's list.`)
          : ""}
        confirmLabel="Remove task"
        cancelLabel="Keep task"
        tone="danger"
        busy={isRemoving}
        onConfirm={removeTask}
        onCancel={() => setToRemove(null)}
      >
        {removeError && <div className="alert alert--error" role="alert">{removeError}</div>}
      </ConfirmDialog>
    </div>
  );
}
