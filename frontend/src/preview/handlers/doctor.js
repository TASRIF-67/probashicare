import { HttpError, created, isObjectId } from "../http.js";
import { createId, nowIso } from "../store.js";
import {
  caregiverProfileOf,
  createNotification,
  elderDisplayName,
  findElderlyProfile,
  findUser,
  isCaregiverBookable,
  requireFamilyProfile,
} from "./shared.js";

/** Mirrors backend CARING_BOOKING_STATUSES: who may be asked to go with a parent. */
const CARING_BOOKING_STATUSES = ["accepted", "confirmed", "completed"];

const careWhen = new Intl.DateTimeFormat("en-GB", {
  timeZone: "Asia/Dhaka",
  weekday: "short",
  day: "numeric",
  month: "short",
  hour: "numeric",
  minute: "2-digit",
  hour12: true,
});

function describeVisitTime(value) {
  return careWhen.format(new Date(value)).replace(/^(\w{3}),/, "$1") + " Bangladesh time";
}

/** Mirrors backend findEscort(): approved, bookable, and looking after this parent. */
function findEscort(db, caregiverUserId, elderlyId) {
  if (!isObjectId(caregiverUserId)) throw new HttpError(400, "caregiverUserId is invalid.");
  const caregiverUser = findUser(db, caregiverUserId);
  if (!caregiverUser || caregiverUser.role !== "caregiver" || !isCaregiverBookable(caregiverProfileOf(db, caregiverUser._id))) {
    throw new HttpError(404, "Assigned caregiver not found.");
  }
  const caresForParent = db.bookings.some((booking) => (
    booking.caregiverId === caregiverUser._id
    && booking.elderlyProfileId === elderlyId
    && CARING_BOOKING_STATUSES.includes(booking.status)
  ));
  if (!caresForParent) {
    throw new HttpError(422, "Choose a caregiver who looks after this parent.", {
      caregiverUserId: "Choose a caregiver who looks after this parent.",
    });
  }
  return caregiverUser;
}

const REQUIRED_FIELDS = ["elderlyId", "doctorName", "specialty", "clinicName", "clinicAddress", "contactPhone", "appointmentDate"];

/** Mirrors `.populate("elderlyId", "name personalInformation").populate("caregiverUserId", "name")`. */
function toPopulated(db, appointment) {
  const elderly = findElderlyProfile(db, appointment.elderlyId);
  const caregiver = appointment.caregiverUserId ? findUser(db, appointment.caregiverUserId) : null;
  return {
    ...appointment,
    elderlyId: elderly ? { _id: elderly._id, personalInformation: elderly.personalInformation } : null,
    caregiverUserId: caregiver ? { _id: caregiver._id, name: caregiver.name } : null,
  };
}

function createAppointment({ db, user, body }) {
  for (const field of REQUIRED_FIELDS) {
    if (!body?.[field]) throw new HttpError(400, field + " is required.");
  }
  const appointmentDate = new Date(body.appointmentDate);
  if (Number.isNaN(appointmentDate.getTime())) throw new HttpError(400, "appointmentDate must be a valid date.");
  if (!isObjectId(body.elderlyId)) throw new HttpError(400, "elderlyId is invalid.");
  requireFamilyProfile(db, user, body.elderlyId, ["owner", "editor"]);

  const caregiverUser = body.caregiverUserId ? findEscort(db, body.caregiverUserId, body.elderlyId) : null;

  const timestamp = nowIso();
  const appointment = {
    _id: createId(),
    elderlyId: body.elderlyId,
    familyUserId: user._id,
    caregiverUserId: caregiverUser ? caregiverUser._id : null,
    doctorName: String(body.doctorName).trim(),
    specialty: String(body.specialty).trim(),
    clinicName: String(body.clinicName).trim(),
    clinicAddress: String(body.clinicAddress).trim(),
    contactPhone: String(body.contactPhone).trim(),
    appointmentDate: appointmentDate.toISOString(),
    notes: String(body.notes || "").trim(),
    status: "scheduled",
    statusReason: "",
    // Google Calendar is never contacted in preview mode; this marks the sample "synchronized" state.
    googleCalendarEventId: "preview-calendar-event-" + Date.now().toString(36),
    createdAt: timestamp,
    updatedAt: timestamp,
  };
  db.doctorAppointments.push(appointment);

  if (caregiverUser) {
    createNotification(db, {
      recipientUserId: caregiverUser._id,
      actorUserId: user._id,
      type: "doctor-appointment-assigned",
      priority: "important",
      title: "Doctor visit to go with",
      message: `${user.name || "A family member"} asked you to go with ${elderDisplayName(findElderlyProfile(db, appointment.elderlyId), "their parent")} to ${appointment.doctorName} on ${describeVisitTime(appointment.appointmentDate)}.`,
      actionPath: "/caregiver/doctor-visits",
      relatedEntityType: "booking",
      relatedEntityId: appointment._id,
      eventKey: "doctor-appointment:" + appointment._id + ":assigned",
    });
  }

  return created({
    appointment: toPopulated(db, appointment),
    calendarSync: { status: "synced", message: "Preview mode: a sample calendar event was recorded. Google Calendar was not contacted." },
  });
}

function listAppointments({ db, user, query }) {
  if (query.elderlyId && !isObjectId(String(query.elderlyId))) throw new HttpError(400, "elderlyId is invalid.");
  const appointments = db.doctorAppointments
    .filter((appointment) => (user.role === "family" ? appointment.familyUserId === user._id : appointment.caregiverUserId === user._id))
    .filter((appointment) => !query.elderlyId || appointment.elderlyId === query.elderlyId)
    .sort((left, right) => new Date(left.appointmentDate) - new Date(right.appointmentDate))
    .map((appointment) => toPopulated(db, appointment));

  const now = new Date();
  const upcoming = [];
  const history = [];
  for (const appointment of appointments) {
    if (appointment.status === "scheduled" && new Date(appointment.appointmentDate) >= now) upcoming.push(appointment);
    else history.push(appointment);
  }
  return { appointments, upcoming, history, count: appointments.length };
}

function updateStatus({ db, user, params, body }) {
  const { status, reason } = body ?? {};
  if (!status || !["completed", "cancelled", "rejected"].includes(status)) {
    throw new HttpError(422, "Status must be completed, rejected, or cancelled.");
  }
  const appointment = db.doctorAppointments.find((entry) => entry._id === params.id);
  if (!appointment) throw new HttpError(404, "Doctor appointment not found.");

  const isFamilyOwner = user.role === "family" && appointment.familyUserId === user._id;
  const isAssignedCaregiver = user.role === "caregiver" && appointment.caregiverUserId === user._id;
  if (!isFamilyOwner && !isAssignedCaregiver) throw new HttpError(403, "You are not authorized to update this appointment.");
  const changeableFrom = isFamilyOwner && status !== "rejected" ? ["scheduled", "rejected"] : ["scheduled"];
  if (!changeableFrom.includes(appointment.status)) throw new HttpError(409, "Only a scheduled appointment can change status.");
  if (status === "completed" && new Date(appointment.appointmentDate).getTime() > Date.now()) {
    throw new HttpError(409, "A visit can be marked completed once its time has passed.");
  }
  if (isFamilyOwner && status === "rejected") throw new HttpError(403, "Only the assigned caregiver can decline this visit.");
  if (isAssignedCaregiver && status === "cancelled") throw new HttpError(403, "Only the family can cancel this visit.");

  if (status === "rejected") {
    const trimmedReason = String(reason || "").trim();
    if (!trimmedReason) throw new HttpError(422, "Please tell the family why you cannot join.");
    appointment.statusReason = trimmedReason.slice(0, 1000);
  } else {
    appointment.statusReason = "";
  }
  const previousStatus = appointment.status;
  appointment.status = status;
  appointment.updatedAt = nowIso();

  let calendarSync = null;
  if (status === "cancelled" && appointment.googleCalendarEventId) {
    calendarSync = { status: "deleted", message: "Preview mode: the sample calendar event was removed." };
    appointment.googleCalendarEventId = null;
  }

  const parentName = elderDisplayName(findElderlyProfile(db, appointment.elderlyId), "your parent");
  const when = describeVisitTime(appointment.appointmentDate);
  if (status === "rejected") {
    createNotification(db, {
      recipientUserId: appointment.familyUserId,
      actorUserId: user._id,
      type: "doctor-appointment-declined",
      priority: "important",
      title: `${user.name || "The caregiver"} cannot go to ${appointment.doctorName}`,
      message: `${user.name || "The caregiver"} cannot go with ${parentName} on ${when}: "${appointment.statusReason}". Choose another escort, or go without one.`,
      actionPath: "/doctor-appointments",
      relatedEntityType: "doctor-appointment",
      relatedEntityId: appointment._id,
      eventKey: `doctor-appointment:${appointment._id}:declined:${Date.now()}`,
    });
  }
  if (status === "cancelled" && previousStatus === "scheduled" && appointment.caregiverUserId) {
    createNotification(db, {
      recipientUserId: appointment.caregiverUserId,
      actorUserId: user._id,
      type: "doctor-appointment-cancelled",
      priority: "important",
      title: `Visit to ${appointment.doctorName} cancelled`,
      message: `The family cancelled ${parentName}'s visit on ${when}. You no longer need to go.`,
      actionPath: "/caregiver/doctor-visits",
      relatedEntityType: "doctor-appointment",
      relatedEntityId: appointment._id,
      eventKey: `doctor-appointment:${appointment._id}:cancelled`,
    });
  }
  return { appointment: toPopulated(db, appointment), calendarSync };
}

/** Mirrors backend updateDoctorAppointment(): date, escort and notes of a visit still ahead. */
function updateAppointment({ db, user, params, body }) {
  const appointment = isObjectId(params.id) ? db.doctorAppointments.find((entry) => entry._id === params.id) : null;
  if (!appointment) throw new HttpError(404, "Doctor appointment not found.");
  if (appointment.familyUserId !== user._id) throw new HttpError(403, "Only the family owner can change this visit.");
  if (!["scheduled", "rejected"].includes(appointment.status)) throw new HttpError(409, "Only a visit that is still ahead can be changed.");

  const input = body ?? {};
  const previousCaregiverId = appointment.caregiverUserId || "";
  const previousDate = appointment.appointmentDate;
  const wasDeclined = appointment.status === "rejected";

  if (input.appointmentDate !== undefined) {
    const nextDate = new Date(input.appointmentDate);
    if (Number.isNaN(nextDate.getTime())) throw new HttpError(422, "appointmentDate must be a valid date.");
    if (nextDate.getTime() < Date.now()) {
      throw new HttpError(422, "Choose a time that has not passed.", { appointmentDate: "Choose a time that has not passed." });
    }
    appointment.appointmentDate = nextDate.toISOString();
  }

  let nextCaregiverId = previousCaregiverId;
  if (input.caregiverUserId !== undefined) {
    nextCaregiverId = input.caregiverUserId ? String(input.caregiverUserId) : "";
    if (nextCaregiverId) {
      if (wasDeclined && nextCaregiverId === previousCaregiverId) {
        throw new HttpError(422, "This caregiver said they cannot go. Choose someone else, or no escort.", {
          caregiverUserId: "This caregiver said they cannot go. Choose someone else, or no escort.",
        });
      }
      findEscort(db, nextCaregiverId, appointment.elderlyId);
    }
    appointment.caregiverUserId = nextCaregiverId || null;
  }

  if (input.notes !== undefined) appointment.notes = String(input.notes || "").trim().slice(0, 1000);
  if (wasDeclined && input.caregiverUserId !== undefined) {
    appointment.status = "scheduled";
    appointment.statusReason = "";
  }
  appointment.updatedAt = nowIso();

  const dateChanged = appointment.appointmentDate !== previousDate;
  const escortChanged = nextCaregiverId !== previousCaregiverId;
  const parentName = elderDisplayName(findElderlyProfile(db, appointment.elderlyId), "their parent");
  const when = describeVisitTime(appointment.appointmentDate);
  const familyName = user.name || "The family";
  const notice = (recipientUserId, type, title, message, key) => createNotification(db, {
    recipientUserId,
    actorUserId: user._id,
    type,
    priority: "important",
    title,
    message,
    actionPath: "/caregiver/doctor-visits",
    relatedEntityType: "doctor-appointment",
    relatedEntityId: appointment._id,
    eventKey: `doctor-appointment:${appointment._id}:${key}`,
  });

  if (escortChanged && nextCaregiverId) {
    notice(nextCaregiverId, "doctor-appointment-assigned", "Doctor visit to go with",
      `${familyName} asked you to go with ${parentName} to ${appointment.doctorName} on ${when}.`, `assigned:${nextCaregiverId}:${Date.now()}`);
  }
  if (escortChanged && previousCaregiverId && !wasDeclined) {
    notice(previousCaregiverId, "doctor-appointment-cancelled", `You no longer need to go to ${appointment.doctorName}`,
      `${familyName} changed who goes with ${parentName} on ${when}.`, `unassigned:${previousCaregiverId}:${Date.now()}`);
  }
  if (dateChanged && !escortChanged && nextCaregiverId) {
    notice(nextCaregiverId, "doctor-appointment-updated", `Visit to ${appointment.doctorName} moved`,
      `${parentName}'s visit is now on ${when}.`, `moved:${appointment.appointmentDate}`);
  }

  const calendarSync = dateChanged && appointment.googleCalendarEventId
    ? { status: "synced", message: "Preview mode: the sample calendar event was moved." }
    : null;
  return { appointment: toPopulated(db, appointment), calendarSync };
}

function deleteAppointment({ db, user, params }) {
  const appointment = db.doctorAppointments.find((entry) => entry._id === params.id);
  if (!appointment) throw new HttpError(404, "Doctor appointment not found.");
  if (appointment.familyUserId !== user._id) throw new HttpError(403, "Only the family owner can delete this appointment.");
  const calendarSync = appointment.googleCalendarEventId
    ? { status: "deleted", message: "Preview mode: the sample calendar event was removed." }
    : null;
  db.doctorAppointments.splice(db.doctorAppointments.indexOf(appointment), 1);
  return { deletedAppointmentId: appointment._id, calendarSync };
}

export const doctorRoutes = [
  ["POST", "/doctor-appointments", createAppointment, { roles: ["family"] }],
  ["GET", "/doctor-appointments", listAppointments, { roles: ["family", "caregiver"] }],
  ["PATCH", "/doctor-appointments/:id/status", updateStatus, { roles: ["family", "caregiver"] }],
  ["PATCH", "/doctor-appointments/:id", updateAppointment, { roles: ["family"] }],
  ["DELETE", "/doctor-appointments/:id", deleteAppointment, { roles: ["family"] }],
];
