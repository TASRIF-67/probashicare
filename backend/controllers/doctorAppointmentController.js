import mongoose from "mongoose";
import { Booking } from "../models/Booking.js";
import { CaregiverProfile } from "../models/CaregiverProfile.js";
import { DoctorAppointment } from "../models/DoctorAppointment.js";
import { User } from "../models/User.js";
import { getAuthorizedElderlyProfile } from "../services/elderlyProfileAccessService.js";
import {
  createDoctorVisitCalendarEvent,
  deleteCalendarEvent,
} from "../services/googleCalendarService.js";
import { createNotification } from "../services/notificationService.js";
import { ApiError } from "../utils/ApiError.js";
import { BOOKABLE_CAREGIVER_FILTER } from "../utils/caregiverBookable.js";
import { elderlyDisplayName } from "../utils/elderlyName.js";

/** Bookings that make a caregiver part of a parent's care, and so a possible escort. */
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

/**
 * "Fri 4 Dec, 12:00 pm Bangladesh time", for notification texts.
 * @param {Date|string} value - Visit time.
 * @returns {string} Bangladesh-time label.
 * @sideEffects None.
 */
function describeVisitTime(value) {
  return `${careWhen.format(new Date(value)).replace(/^(\w{3}),/, "$1")} Bangladesh time`;
}

/**
 * Finds the caregiver a family wants as an escort and checks they may be one:
 * an approved, bookable caregiver who looks after this parent (an accepted,
 * confirmed or completed booking). A stranger cannot be sent the parent's
 * visit, and nobody is asked who has never been booked for them.
 * @param {string} caregiverUserId - Chosen caregiver.
 * @param {string|import("mongoose").Types.ObjectId} elderlyId - The parent.
 * @returns {Promise<import("../models/User.js").User>} The caregiver user.
 * @sideEffects Reads users, caregiver profiles and bookings.
 */
async function findEscort(caregiverUserId, elderlyId) {
  if (!mongoose.isValidObjectId(caregiverUserId)) {
    throw new ApiError(400, "caregiverUserId is invalid.");
  }

  const caregiverUser = await User.findOne({ _id: caregiverUserId, role: "caregiver" });
  if (!caregiverUser) throw new ApiError(404, "Assigned caregiver not found.");

  const caregiverProfile = await CaregiverProfile.findOne({ userId: caregiverUser._id, ...BOOKABLE_CAREGIVER_FILTER });
  if (!caregiverProfile) throw new ApiError(404, "Assigned caregiver not found.");

  const caresForParent = await Booking.exists({
    caregiverId: caregiverUser._id,
    elderlyProfileId: elderlyId,
    status: { $in: CARING_BOOKING_STATUSES },
  });

  if (!caresForParent) {
    throw new ApiError(422, "Choose a caregiver who looks after this parent.", {
      caregiverUserId: "Choose a caregiver who looks after this parent.",
    });
  }

  return caregiverUser;
}

/**
 * Validates required appointment fields and the appointment date.
 * @param {object} payload - Family-submitted appointment values.
 * @returns {void}
 * @sideEffects Throws an ApiError when validation fails.
 */
function ensureValidDoctorDetails(payload) {
  const requiredFields = [
    "elderlyId",
    "doctorName",
    "specialty",
    "clinicName",
    "clinicAddress",
    "contactPhone",
    "appointmentDate",
  ];

  for (const field of requiredFields) {
    if (!payload[field]) {
      throw new ApiError(400, `${field} is required.`);
    }
  }

  const appointmentDate = new Date(payload.appointmentDate);
  if (Number.isNaN(appointmentDate.getTime())) {
    throw new ApiError(400, "appointmentDate must be a valid date.");
  }
}

/**
 * Creates a doctor appointment for an authorized elderly profile.
 * POST /api/doctor-appointments
 * @param {import("express").Request} request - Authenticated family request.
 * @param {import("express").Response} response - Express response writer.
 * @returns {Promise<void>}
 * @sideEffects Reads users/profiles, creates an appointment and notification, optionally creates a Calendar event, and sends HTTP 201.
 */
export async function createDoctorAppointment(request, response) {
  const payload = request.body ?? {};
  ensureValidDoctorDetails(payload);

  if (!mongoose.isValidObjectId(payload.elderlyId)) {
    throw new ApiError(400, "elderlyId is invalid.");
  }

  await getAuthorizedElderlyProfile({
    profileId: payload.elderlyId,
    familyUserId: request.user._id,
    permissions: ["owner", "editor"],
  });

  const caregiverUser = payload.caregiverUserId
    ? await findEscort(payload.caregiverUserId, payload.elderlyId)
    : null;

  const appointment = await DoctorAppointment.create({
    elderlyId: payload.elderlyId,
    familyUserId: request.user._id,
    caregiverUserId: caregiverUser ? caregiverUser._id : null,
    doctorName: payload.doctorName,
    specialty: payload.specialty,
    clinicName: payload.clinicName,
    clinicAddress: payload.clinicAddress,
    contactPhone: payload.contactPhone,
    appointmentDate: payload.appointmentDate,
    notes: payload.notes || "",
    status: "scheduled",
  });

  const populatedAppointment = await DoctorAppointment.findById(appointment._id)
    .populate("elderlyId", "name personalInformation")
    .populate("caregiverUserId", "name");

  if (caregiverUser) {
    await createNotification({
      recipientUserId: caregiverUser._id,
      actorUserId: request.user._id,
      type: "doctor-appointment-assigned",
      priority: "important",
      title: "Doctor visit to go with",
      message: `${request.user.name || "A family member"} asked you to go with ${elderlyDisplayName(populatedAppointment.elderlyId, "their parent")} to ${populatedAppointment.doctorName} on ${describeVisitTime(populatedAppointment.appointmentDate)}.`,
      actionPath: "/caregiver/doctor-visits",
      relatedEntityType: "booking",
      relatedEntityId: populatedAppointment._id,
      eventKey: `doctor-appointment:${populatedAppointment._id}:assigned`,
    });
  }

  const calendarSync = await createDoctorVisitCalendarEvent({
    appointment: populatedAppointment,
    caregiverEmail: caregiverUser?.email || null,
  });

  if (calendarSync.event?.id) {
    populatedAppointment.googleCalendarEventId =
      calendarSync.event.id;
    await populatedAppointment.save();
  }

  response.status(201).json({
    success: true,
    data: {
      appointment: populatedAppointment,
      calendarSync: {
        status: calendarSync.status,
        message: calendarSync.message,
      },
    },
  });
}

/**
 * Lists appointments visible to the signed-in family or caregiver.
 * GET /api/doctor-appointments
 * @param {import("express").Request} request - Authenticated request with optional elderlyId query.
 * @param {import("express").Response} response - Express response writer.
 * @returns {Promise<void>}
 * @sideEffects Reads appointments and sends separate upcoming/history collections.
 */
export async function listDoctorAppointments(request, response) {
  const filter = {};
  const { elderlyId } = request.query;

  if (request.user.role === "family") {
    filter.familyUserId = request.user._id;
  } else if (request.user.role === "caregiver") {
    filter.caregiverUserId = request.user._id;
  }

  if (elderlyId) {
    if (!mongoose.isValidObjectId(String(elderlyId))) {
      throw new ApiError(400, "elderlyId is invalid.");
    }
    filter.elderlyId = elderlyId;
  }

  const appointments = await DoctorAppointment.find(filter)
    .populate("elderlyId", "name personalInformation")
    // Caregiver email is intentionally excluded from appointment responses.
    .populate("caregiverUserId", "name")
    .sort({ appointmentDate: 1 });

  const now = new Date();
  const upcoming = [];
  const history = [];

  for (const appointment of appointments) {
    const isScheduled = appointment.status === "scheduled";
    const hasNotPassed =
      new Date(appointment.appointmentDate) >= now;

    if (isScheduled && hasNotPassed) {
      upcoming.push(appointment);
    } else {
      history.push(appointment);
    }
  }

  response.json({
    success: true,
    data: {
      appointments,
      upcoming,
      history,
      count: appointments.length,
    },
  });
}

/**
 * Completes, cancels, or declines an appointment using role-specific transitions.
 * PATCH /api/doctor-appointments/:id/status
 * @param {import("express").Request} request - Authenticated family or assigned-caregiver request.
 * @param {import("express").Response} response - Express response writer.
 * @returns {Promise<void>}
 * @sideEffects Updates one appointment, may delete its Calendar event, and sends JSON.
 */
export async function updateDoctorAppointmentStatus(request, response) {
  const { status, reason } = request.body ?? {};

  if (!status || !["completed", "cancelled", "rejected"].includes(status)) {
    throw new ApiError(422, "Status must be completed, rejected, or cancelled.");
  }

  const appointment = await DoctorAppointment.findById(request.params.id);

  if (!appointment) {
    throw new ApiError(404, "Doctor appointment not found.");
  }

  const isFamilyOwner =
    request.user.role === "family"
    && appointment.familyUserId.toString()
      === request.user._id.toString();
  const isAssignedCaregiver =
    request.user.role === "caregiver"
    && appointment.caregiverUserId
    && appointment.caregiverUserId.toString()
      === request.user._id.toString();

  if (!isFamilyOwner && !isAssignedCaregiver) {
    throw new ApiError(403, "You are not authorized to update this appointment.");
  }

  // A visit whose escort declined still happens: the family can still complete
  // or cancel it. Everything else changes only a scheduled visit.
  const changeableFrom = isFamilyOwner && status !== "rejected" ? ["scheduled", "rejected"] : ["scheduled"];

  if (!changeableFrom.includes(appointment.status)) {
    throw new ApiError(
      409,
      "Only a scheduled appointment can change status.",
    );
  }

  if (status === "completed" && new Date(appointment.appointmentDate).getTime() > Date.now()) {
    throw new ApiError(409, "A visit can be marked completed once its time has passed.");
  }

  if (isFamilyOwner && status === "rejected") {
    throw new ApiError(
      403,
      "Only the assigned caregiver can decline this visit.",
    );
  }

  if (isAssignedCaregiver && status === "cancelled") {
    throw new ApiError(
      403,
      "Only the family can cancel this visit.",
    );
  }

  if (status === "rejected") {
    const trimmedReason = String(reason || "").trim();
    if (!trimmedReason) {
      throw new ApiError(422, "Please tell the family why you cannot join.");
    }
    appointment.statusReason = trimmedReason.slice(0, 1000);
  } else {
    appointment.statusReason = "";
  }

  const previousStatus = appointment.status;
  appointment.status = status;

  let calendarSync = null;

  if (
    status === "cancelled"
    && appointment.googleCalendarEventId
  ) {
    calendarSync = await deleteCalendarEvent(
      appointment.googleCalendarEventId,
    );

    if (calendarSync.status === "deleted") {
      appointment.googleCalendarEventId = null;
    }
  }

  await appointment.save();

  // Tell the other side: a decline goes to the family, a cancellation to the escort.
  const populated = await DoctorAppointment.findById(appointment._id)
    .populate("elderlyId", "name personalInformation")
    .populate("caregiverUserId", "name");
  const parentName = elderlyDisplayName(populated.elderlyId, "your parent");
  const when = describeVisitTime(populated.appointmentDate);

  if (status === "rejected") {
    await createNotification({
      recipientUserId: appointment.familyUserId,
      actorUserId: request.user._id,
      type: "doctor-appointment-declined",
      priority: "important",
      title: `${request.user.name || "The caregiver"} cannot go to ${populated.doctorName}`,
      message: `${request.user.name || "The caregiver"} cannot go with ${parentName} on ${when}: "${appointment.statusReason}". Choose another escort, or go without one.`,
      actionPath: "/doctor-appointments",
      relatedEntityType: "doctor-appointment",
      relatedEntityId: appointment._id,
      eventKey: `doctor-appointment:${appointment._id}:declined:${Date.now()}`,
    });
  }

  if (status === "cancelled" && previousStatus === "scheduled" && appointment.caregiverUserId) {
    await createNotification({
      recipientUserId: appointment.caregiverUserId,
      actorUserId: request.user._id,
      type: "doctor-appointment-cancelled",
      priority: "important",
      title: `Visit to ${populated.doctorName} cancelled`,
      message: `The family cancelled ${parentName}'s visit on ${when}. You no longer need to go.`,
      actionPath: "/caregiver/doctor-visits",
      relatedEntityType: "doctor-appointment",
      relatedEntityId: appointment._id,
      eventKey: `doctor-appointment:${appointment._id}:cancelled`,
    });
  }

  response.json({
    success: true,
    data: {
      appointment: populated,
      calendarSync,
    },
  });
}

/**
 * PATCH /api/doctor-appointments/:id
 * Body (each optional): `{ appointmentDate, caregiverUserId (id, or null/"" for
 * no escort), notes }`.
 * Success 200: `{ success: true, data: { appointment, calendarSync } }`.
 * Failure: 422 for a past date or an escort who does not look after this
 * parent, or for asking the caregiver who just declined again; 409 unless the
 * visit is scheduled or its escort declined; 403 unless the family owner.
 * Changing a visit whose escort declined puts it back to scheduled. A new
 * escort is asked; a removed escort is told; the escort is told of a new time.
 * Auth: authenticated `family` owner of the visit.
 * @param {import("express").Request} request - Family request with the changes.
 * @param {import("express").Response} response - Express response writer.
 * @returns {Promise<void>}
 * @sideEffects Updates the visit, may move its calendar event, creates notifications.
 */
export async function updateDoctorAppointment(request, response) {
  if (!mongoose.isValidObjectId(request.params.id)) throw new ApiError(404, "Doctor appointment not found.");

  const appointment = await DoctorAppointment.findById(request.params.id);
  if (!appointment) throw new ApiError(404, "Doctor appointment not found.");

  if (request.user.role !== "family" || appointment.familyUserId.toString() !== request.user._id.toString()) {
    throw new ApiError(403, "Only the family owner can change this visit.");
  }

  if (!["scheduled", "rejected"].includes(appointment.status)) {
    throw new ApiError(409, "Only a visit that is still ahead can be changed.");
  }

  const body = request.body ?? {};
  const previousCaregiverId = appointment.caregiverUserId ? appointment.caregiverUserId.toString() : "";
  const previousDate = new Date(appointment.appointmentDate);
  const wasDeclined = appointment.status === "rejected";

  if (body.appointmentDate !== undefined) {
    const nextDate = new Date(body.appointmentDate);

    if (Number.isNaN(nextDate.getTime())) throw new ApiError(422, "appointmentDate must be a valid date.");
    if (nextDate.getTime() < Date.now()) {
      throw new ApiError(422, "Choose a time that has not passed.", { appointmentDate: "Choose a time that has not passed." });
    }

    appointment.appointmentDate = nextDate;
  }

  let nextCaregiverId = previousCaregiverId;

  if (body.caregiverUserId !== undefined) {
    nextCaregiverId = body.caregiverUserId ? String(body.caregiverUserId) : "";

    if (nextCaregiverId) {
      if (wasDeclined && nextCaregiverId === previousCaregiverId) {
        throw new ApiError(422, "This caregiver said they cannot go. Choose someone else, or no escort.", {
          caregiverUserId: "This caregiver said they cannot go. Choose someone else, or no escort.",
        });
      }

      await findEscort(nextCaregiverId, appointment.elderlyId);
    }

    appointment.caregiverUserId = nextCaregiverId || null;
  }

  if (body.notes !== undefined) {
    appointment.notes = String(body.notes || "").trim().slice(0, 1000);
  }

  // Choosing again after a decline (someone else, or nobody) puts the visit back on.
  if (wasDeclined && (body.caregiverUserId !== undefined)) {
    appointment.status = "scheduled";
    appointment.statusReason = "";
  }

  const dateChanged = appointment.appointmentDate.getTime() !== previousDate.getTime();
  const escortChanged = nextCaregiverId !== previousCaregiverId;
  let calendarSync = null;

  if (dateChanged && appointment.googleCalendarEventId) {
    await deleteCalendarEvent(appointment.googleCalendarEventId);
    appointment.googleCalendarEventId = null;
  }

  await appointment.save();

  const populated = await DoctorAppointment.findById(appointment._id)
    .populate("elderlyId", "name personalInformation")
    .populate("caregiverUserId", "name email");
  const parentName = elderlyDisplayName(populated.elderlyId, "their parent");
  const when = describeVisitTime(populated.appointmentDate);
  const familyName = request.user.name || "The family";

  if (dateChanged && !appointment.googleCalendarEventId && populated.status === "scheduled") {
    calendarSync = await createDoctorVisitCalendarEvent({
      appointment: populated,
      caregiverEmail: populated.caregiverUserId?.email || null,
    });

    if (calendarSync.event?.id) {
      populated.googleCalendarEventId = calendarSync.event.id;
      await populated.save();
    }
  }

  if (escortChanged && nextCaregiverId) {
    await createNotification({
      recipientUserId: nextCaregiverId,
      actorUserId: request.user._id,
      type: "doctor-appointment-assigned",
      priority: "important",
      title: "Doctor visit to go with",
      message: `${familyName} asked you to go with ${parentName} to ${populated.doctorName} on ${when}.`,
      actionPath: "/caregiver/doctor-visits",
      relatedEntityType: "doctor-appointment",
      relatedEntityId: appointment._id,
      eventKey: `doctor-appointment:${appointment._id}:assigned:${nextCaregiverId}:${Date.now()}`,
    });
  }

  if (escortChanged && previousCaregiverId && !wasDeclined) {
    await createNotification({
      recipientUserId: previousCaregiverId,
      actorUserId: request.user._id,
      type: "doctor-appointment-cancelled",
      priority: "important",
      title: `You no longer need to go to ${populated.doctorName}`,
      message: `${familyName} changed who goes with ${parentName} on ${when}.`,
      actionPath: "/caregiver/doctor-visits",
      relatedEntityType: "doctor-appointment",
      relatedEntityId: appointment._id,
      eventKey: `doctor-appointment:${appointment._id}:unassigned:${previousCaregiverId}:${Date.now()}`,
    });
  }

  if (dateChanged && !escortChanged && nextCaregiverId) {
    await createNotification({
      recipientUserId: nextCaregiverId,
      actorUserId: request.user._id,
      type: "doctor-appointment-updated",
      priority: "important",
      title: `Visit to ${populated.doctorName} moved`,
      message: `${parentName}'s visit is now on ${when}.`,
      actionPath: "/caregiver/doctor-visits",
      relatedEntityType: "doctor-appointment",
      relatedEntityId: appointment._id,
      eventKey: `doctor-appointment:${appointment._id}:moved:${populated.appointmentDate.getTime()}`,
    });
  }

  response.json({ success: true, data: { appointment: populated, calendarSync } });
}

/**
 * Permanently removes a family-owned appointment.
 * DELETE /api/doctor-appointments/:id
 * @param {import("express").Request} request - Authenticated family request.
 * @param {import("express").Response} response - Express response writer.
 * @returns {Promise<void>}
 * @sideEffects May delete a Calendar event, deletes the appointment, and sends JSON.
 */
export async function deleteDoctorAppointment(request, response) {
  const appointment = await DoctorAppointment.findById(request.params.id);

  if (!appointment) {
    throw new ApiError(404, "Doctor appointment not found.");
  }

  const isFamilyOwner =
    request.user.role === "family"
    && appointment.familyUserId.toString()
      === request.user._id.toString();

  if (!isFamilyOwner) {
    throw new ApiError(403, "Only the family owner can delete this appointment.");
  }

  let calendarSync = null;

  if (appointment.googleCalendarEventId) {
    calendarSync = await deleteCalendarEvent(
      appointment.googleCalendarEventId,
    );
  }

  await DoctorAppointment.deleteOne({ _id: appointment._id });

  response.json({
    success: true,
    data: {
      deletedAppointmentId: appointment._id.toString(),
      calendarSync,
    },
  });
}
