import { HttpError, created, isObjectId } from "../http.js";
import { createId, nowIso } from "../store.js";
import {
  caregiverProfileOf,
  createNotification,
  findElderlyProfile,
  findUser,
  isCaregiverBookable,
  requireFamilyProfile,
} from "./shared.js";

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

  let caregiverUser = null;
  if (body.caregiverUserId) {
    if (!isObjectId(body.caregiverUserId)) throw new HttpError(400, "caregiverUserId is invalid.");
    caregiverUser = findUser(db, body.caregiverUserId);
    if (!caregiverUser || caregiverUser.role !== "caregiver" || !isCaregiverBookable(caregiverProfileOf(db, caregiverUser._id))) {
      throw new HttpError(404, "Assigned caregiver not found.");
    }
  }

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
      title: "Doctor escort assigned",
      message: (user.name || "A family member") + " assigned you as the escort for " + appointment.doctorName + ".",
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
  if (appointment.status !== "scheduled") throw new HttpError(409, "Only a scheduled appointment can change status.");
  if (isFamilyOwner && status === "rejected") throw new HttpError(403, "Only the assigned caregiver can decline this visit.");
  if (isAssignedCaregiver && status === "cancelled") throw new HttpError(403, "Only the family can cancel this visit.");

  if (status === "rejected") {
    const trimmedReason = String(reason || "").trim();
    if (!trimmedReason) throw new HttpError(422, "Please tell the family why you cannot join.");
    appointment.statusReason = trimmedReason.slice(0, 1000);
  } else {
    appointment.statusReason = "";
  }
  appointment.status = status;
  appointment.updatedAt = nowIso();

  let calendarSync = null;
  if (status === "cancelled" && appointment.googleCalendarEventId) {
    calendarSync = { status: "deleted", message: "Preview mode: the sample calendar event was removed." };
    appointment.googleCalendarEventId = null;
  }
  return { appointment: { ...appointment }, calendarSync };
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
  ["DELETE", "/doctor-appointments/:id", deleteAppointment, { roles: ["family"] }],
];
