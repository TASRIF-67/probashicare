import { HttpError, created, isObjectId } from "../http.js";
import { createId, nowIso } from "../store.js";
import { assertText, findElderlyProfile, requireFamilyProfile } from "./shared.js";

const PRIORITY_ORDER = { high: 0, low: 1, medium: 2 };

function validationError(errors) {
  return new HttpError(422, "Please correct the care visit information.", errors);
}

function normalizeDate(value) {
  if (!value) return null;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
}

/** Mirrors `normalizeTaskRecord` / `normalizeHandoverRecord`: `id` replaces `_id`. */
function toRecord(record) {
  const { _id, ...rest } = record;
  return { ...rest, id: _id };
}

function ensureProfileAccessible(db, user, profileId) {
  if (user.role === "family") return requireFamilyProfile(db, user, profileId).profile;
  const profile = isObjectId(profileId) ? findElderlyProfile(db, profileId) : null;
  if (!profile || profile.status !== "active") throw new HttpError(404, "Elderly profile not found.");
  return profile;
}

function hasActiveVisit(db, familyUserId, caregiverUserId, profileId) {
  return db.bookings.some(
    (booking) =>
      booking.familyMemberId === familyUserId &&
      booking.caregiverId === caregiverUserId &&
      booking.elderlyProfileId === profileId &&
      ["accepted", "confirmed"].includes(booking.status),
  );
}

function listTasks({ db, user, query }) {
  const profileId = assertText(query.elderlyProfileId);
  if (!isObjectId(profileId)) throw new HttpError(404, "Elderly profile not found.");
  ensureProfileAccessible(db, user, profileId);
  const tasks = db.careTasks
    .filter((task) => task.elderlyProfileId === profileId && (user.role !== "caregiver" || task.caregiverUserId === user._id))
    .sort((left, right) => {
      const byDate = new Date(right.visitDate || 0) - new Date(left.visitDate || 0);
      if (byDate) return byDate;
      // The API sorts priority alphabetically (high, low, medium), then newest first.
      const byPriority = PRIORITY_ORDER[left.priority] - PRIORITY_ORDER[right.priority];
      return byPriority || new Date(right.createdAt) - new Date(left.createdAt);
    });
  return { count: tasks.length, tasks: tasks.map(toRecord) };
}

function readTaskInput(body, existing = null) {
  const title = assertText(body.title ?? existing?.title);
  const instructions = assertText(body.instructions ?? existing?.instructions);
  const priority = assertText(body.priority ?? existing?.priority ?? "medium").toLowerCase();
  const visitDate = normalizeDate(body.visitDate ?? existing?.visitDate ?? null);
  const caregiverUserId = assertText(body.caregiverUserId ?? existing?.caregiverUserId);
  const errors = {};
  if (!title) errors.title = "Add a task title.";
  if (!isObjectId(caregiverUserId)) errors.caregiverUserId = "Choose the caregiver assigned to this visit.";
  if (!["low", "medium", "high"].includes(priority)) errors.priority = "Choose low, medium, or high priority.";
  if (instructions.length > 1000) errors.instructions = "Instructions must be fewer than 1000 characters.";
  if (visitDate && visitDate < new Date(Date.now() - 24 * 60 * 60 * 1000)) errors.visitDate = "Select a future or current visit date.";
  return { title, instructions, priority, visitDate, caregiverUserId, errors };
}

function createTask({ db, user, body }) {
  const input = readTaskInput(body);
  const elderlyProfileId = assertText(body.elderlyProfileId);
  if (!isObjectId(elderlyProfileId)) input.errors.elderlyProfileId = "Select an elderly profile.";
  if (Object.keys(input.errors).length) throw validationError(input.errors);

  const profile = ensureProfileAccessible(db, user, elderlyProfileId);
  if (!hasActiveVisit(db, user._id, input.caregiverUserId, profile._id)) {
    throw new HttpError(422, "That caregiver is not assigned to this elderly profile for an active visit.");
  }
  const timestamp = nowIso();
  const task = {
    _id: createId(),
    elderlyProfileId: profile._id,
    familyUserId: user._id,
    caregiverUserId: input.caregiverUserId,
    bookingId: isObjectId(body.bookingId) ? body.bookingId : null,
    visitDate: input.visitDate ? input.visitDate.toISOString() : null,
    title: input.title,
    instructions: input.instructions,
    priority: input.priority,
    status: "pending",
    skipReason: "",
    completedAt: null,
    skippedAt: null,
    lastUpdatedBy: "family",
    notes: "",
    createdAt: timestamp,
    updatedAt: timestamp,
  };
  db.careTasks.push(task);
  return created({ message: "Care visit task created.", task: toRecord(task) });
}

function findFamilyTask(db, user, taskId) {
  const task = isObjectId(taskId) ? db.careTasks.find((entry) => entry._id === taskId && entry.familyUserId === user._id) : null;
  if (!task) throw new HttpError(404, "Care task not found.");
  return task;
}

function updateTask({ db, user, params, body }) {
  const task = findFamilyTask(db, user, params.taskId);
  const input = readTaskInput(body, task);
  if (Object.keys(input.errors).length) throw validationError(input.errors);
  if (!hasActiveVisit(db, user._id, input.caregiverUserId, task.elderlyProfileId)) {
    throw new HttpError(422, "That caregiver is not assigned to this elderly profile for an active visit.");
  }
  Object.assign(task, {
    title: input.title,
    instructions: input.instructions,
    priority: input.priority,
    caregiverUserId: input.caregiverUserId,
    visitDate: input.visitDate ? input.visitDate.toISOString() : null,
    lastUpdatedBy: "family",
    updatedAt: nowIso(),
  });
  return { message: "Care task updated.", task: toRecord(task) };
}

function updateTaskStatus({ db, user, params, body }) {
  const status = assertText(body.status).toLowerCase();
  const skipReason = assertText(body.skipReason);
  if (!isObjectId(params.taskId)) throw new HttpError(404, "Care task not found.");
  if (!["pending", "completed", "skipped"].includes(status)) throw new HttpError(422, "Status must be pending, completed, or skipped.");
  if (status === "skipped" && !skipReason) throw new HttpError(422, "Add a reason when skipping a task.");
  const task = db.careTasks.find((entry) => entry._id === params.taskId);
  if (!task) throw new HttpError(404, "Care task not found.");
  if (task.caregiverUserId && task.caregiverUserId !== user._id) throw new HttpError(403, "This task is assigned to another caregiver.");

  Object.assign(task, {
    caregiverUserId: user._id,
    status,
    skipReason: status === "skipped" ? skipReason : "",
    lastUpdatedBy: "caregiver",
    completedAt: status === "completed" ? nowIso() : null,
    skippedAt: status === "skipped" ? nowIso() : null,
    notes: body.notes ? assertText(body.notes).slice(0, 500) : task.notes || "",
    updatedAt: nowIso(),
  });
  return { message: "Task status updated.", task: toRecord(task) };
}

function deleteTask({ db, user, params }) {
  const task = findFamilyTask(db, user, params.taskId);
  db.careTasks.splice(db.careTasks.indexOf(task), 1);
  return { message: "Care task removed." };
}

function listHandovers({ db, user, params }) {
  if (!isObjectId(params.profileId)) throw new HttpError(404, "Handover not found.");
  ensureProfileAccessible(db, user, params.profileId);
  const handovers = db.visitHandovers
    .filter((handover) => handover.elderlyProfileId === params.profileId)
    .sort((left, right) => new Date(right.visitDate) - new Date(left.visitDate) || new Date(right.createdAt) - new Date(left.createdAt));
  return { count: handovers.length, handovers: handovers.map(toRecord) };
}

function createHandover({ db, user, body }) {
  const errors = {};
  const elderlyProfileId = assertText(body.elderlyProfileId);
  const summary = assertText(body.summary);
  const visitDate = normalizeDate(body.visitDate);
  const mood = assertText(body.mood || "unknown").toLowerCase();
  if (!isObjectId(elderlyProfileId)) errors.elderlyProfileId = "Select an elderly profile.";
  if (!visitDate) errors.visitDate = "Choose a visit date.";
  if (!summary) errors.summary = "Provide a final handover note.";
  if (!["good", "okay", "low", "concerned", "unknown"].includes(mood)) errors.mood = "Choose a valid mood value.";
  if (Object.keys(errors).length) throw validationError(errors);

  const profile = ensureProfileAccessible(db, user, elderlyProfileId);
  const familyLink = db.elderlyFamilyLinks.find((link) => link.elderlyProfileId === profile._id && link.status === "active");
  const timestamp = nowIso();
  const handover = {
    _id: createId(),
    elderlyProfileId: profile._id,
    familyUserId: familyLink?.familyUserId || null,
    caregiverUserId: user._id,
    visitDate: visitDate.toISOString(),
    type: "final",
    mood,
    mealsEaten: assertText(body.mealsEaten).slice(0, 300),
    incidents: assertText(body.incidents).slice(0, 1000),
    summary: summary.slice(0, 2000),
    carePlanNotes: assertText(body.carePlanNotes).slice(0, 1000),
    createdAt: timestamp,
    updatedAt: timestamp,
  };
  db.visitHandovers.push(handover);
  return created({ message: "Handover note submitted.", handover: toRecord(handover) });
}

export const careVisitRoutes = [
  ["GET", "/care-visit/tasks", listTasks, { roles: ["family", "caregiver"] }],
  ["POST", "/care-visit/tasks", createTask, { roles: ["family"] }],
  ["PUT", "/care-visit/tasks/:taskId", updateTask, { roles: ["family"] }],
  ["DELETE", "/care-visit/tasks/:taskId", deleteTask, { roles: ["family"] }],
  ["PATCH", "/care-visit/tasks/:taskId/status", updateTaskStatus, { roles: ["caregiver"] }],
  ["GET", "/care-visit/handover/:profileId", listHandovers, { roles: ["family", "caregiver"] }],
  ["POST", "/care-visit/handover", createHandover, { roles: ["caregiver"] }],
];
