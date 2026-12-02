import bcrypt from "bcryptjs";
import mongoose from "mongoose";
import app from "../app.js";
import { connectDatabase } from "../config/database.js";
import { validateEnvironment } from "../config/env.js";
import { Booking } from "../models/Booking.js";
import { CaregiverProfile } from "../models/CaregiverProfile.js";
import { DoctorAppointment } from "../models/DoctorAppointment.js";
import { ElderlyFamilyLink } from "../models/ElderlyFamilyLink.js";
import { ElderlyProfile } from "../models/ElderlyProfile.js";
import { Notification } from "../models/Notification.js";
import { User } from "../models/User.js";

/*
 * Doctor visits, end to end against a real database: who may be an escort,
 * changing a visit, a declined escort (choose again or go without), the
 * completion time rule, and who is told of what.
 * Run: MONGODB_URI=… JWT_SECRET=… CLIENT_URL=… node scripts/smokeDoctorAppointments.js
 */

const marker = `doctor-smoke-${Date.now()}`;
const password = "DoctorSmokePassword2026";
let server;
let baseUrl;

/**
 * Calls the API and checks the status.
 * @param {string} path - Path under /api.
 * @param {{method?: string, body?: object, cookie?: string, expectedStatus?: number}} [options] - Request options.
 * @returns {Promise<{payload: object, cookie: string}>} Parsed body and session cookie.
 * @sideEffects Sends an HTTP request to the local server.
 */
async function callApi(path, { method = "GET", body, cookie, expectedStatus = 200 } = {}) {
  const response = await fetch(`${baseUrl}${path}`, {
    method,
    headers: { ...(body ? { "Content-Type": "application/json" } : {}), ...(cookie ? { Cookie: cookie } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  const payload = await response.json();
  if (response.status !== expectedStatus) {
    throw new Error(`${method} ${path} returned ${response.status} (expected ${expectedStatus}): ${JSON.stringify(payload)}`);
  }
  return { payload, cookie: response.headers.get("set-cookie")?.split(";")[0] || cookie || "" };
}

async function createUser(role, suffix) {
  return User.create({ name: `${suffix} doctor smoke`, email: `${marker}-${suffix}@example.test`, password: await bcrypt.hash(password, 12), role, isVerified: true });
}

async function login(user) {
  return (await callApi("/auth/login", { method: "POST", body: { email: user.email, password } })).cookie;
}

async function run() {
  validateEnvironment();
  await connectDatabase();
  server = app.listen(0);
  await new Promise((resolve) => server.once("listening", resolve));
  baseUrl = `http://127.0.0.1:${server.address().port}/api`;

  const [family, caring, stranger] = await Promise.all([createUser("family", "family"), createUser("caregiver", "caring"), createUser("caregiver", "stranger")]);
  const elderly = await ElderlyProfile.create({ createdBy: family._id, personalInformation: { fullName: "Smoke Parent Doctor", dateOfBirth: new Date("1950-01-01"), gender: "male", address: "Smoke address", district: "Dhaka", division: "Dhaka", familyRelationship: "parent" } });
  await ElderlyFamilyLink.create({ elderlyProfileId: elderly._id, familyUserId: family._id, relationship: "parent", permission: "owner", linkedBy: family._id, status: "active" });
  for (const user of [caring, stranger]) {
    await CaregiverProfile.create({ userId: user._id, supportedServiceTypes: ["companionship"], applicationStatus: "approved" });
  }
  // Only "caring" looks after this parent.
  await Booking.create({ familyMemberId: family._id, caregiverId: caring._id, elderlyProfileId: elderly._id, bookingType: "one-time", serviceType: "companionship", startDate: new Date(), endDate: new Date(), timeSlot: "09:00-12:00", status: "accepted" });

  const [familyCookie, caringCookie] = await Promise.all([login(family), login(caring)]);
  const inDays = (days) => new Date(Date.now() + days * 86400000).toISOString();
  const visitBody = (extra) => ({ elderlyId: elderly._id.toString(), doctorName: "Dr. Smoke", specialty: "Cardiology", clinicName: "Smoke Clinic", clinicAddress: "Road 1", contactPhone: "01700000000", appointmentDate: inDays(3), ...extra });

  // A caregiver who does not look after the parent cannot be the escort.
  await callApi("/doctor-appointments", { method: "POST", cookie: familyCookie, body: visitBody({ caregiverUserId: stranger._id.toString() }), expectedStatus: 422 });
  const created = await callApi("/doctor-appointments", { method: "POST", cookie: familyCookie, body: visitBody({ caregiverUserId: caring._id.toString() }), expectedStatus: 201 });
  const id = created.payload.data.appointment._id;
  if (!(await Notification.exists({ recipientUserId: caring._id, type: "doctor-appointment-assigned" }))) throw new Error("The escort was not asked.");

  // Not completed before its time.
  await callApi(`/doctor-appointments/${id}/status`, { method: "PATCH", cookie: familyCookie, body: { status: "completed" }, expectedStatus: 409 });

  // Moving it tells the escort; a past time is refused.
  await callApi(`/doctor-appointments/${id}`, { method: "PATCH", cookie: familyCookie, body: { appointmentDate: inDays(-1) }, expectedStatus: 422 });
  await callApi(`/doctor-appointments/${id}`, { method: "PATCH", cookie: familyCookie, body: { appointmentDate: inDays(4) } });
  if (!(await Notification.exists({ recipientUserId: caring._id, type: "doctor-appointment-updated" }))) throw new Error("The escort was not told the visit moved.");

  // The escort declines: the family is told; asking the same caregiver again is refused; going without puts it back on.
  await callApi(`/doctor-appointments/${id}/status`, { method: "PATCH", cookie: caringCookie, body: { status: "rejected", reason: "Another visit then." } });
  if (!(await Notification.exists({ recipientUserId: family._id, type: "doctor-appointment-declined" }))) throw new Error("The family was not told of the decline.");
  await callApi(`/doctor-appointments/${id}`, { method: "PATCH", cookie: familyCookie, body: { caregiverUserId: caring._id.toString() }, expectedStatus: 422 });
  const without = await callApi(`/doctor-appointments/${id}`, { method: "PATCH", cookie: familyCookie, body: { caregiverUserId: null } });
  if (without.payload.data.appointment.status !== "scheduled" || without.payload.data.appointment.caregiverUserId) {
    throw new Error(`Going without an escort did not put the visit back on: ${JSON.stringify(without.payload.data.appointment)}`);
  }

  // Asking the caregiver again later, then cancelling, tells them.
  await callApi(`/doctor-appointments/${id}`, { method: "PATCH", cookie: familyCookie, body: { caregiverUserId: caring._id.toString() } });
  await callApi(`/doctor-appointments/${id}/status`, { method: "PATCH", cookie: familyCookie, body: { status: "cancelled" } });
  if (!(await Notification.exists({ recipientUserId: caring._id, type: "doctor-appointment-cancelled" }))) throw new Error("The escort was not told of the cancellation.");
  await callApi(`/doctor-appointments/${id}`, { method: "PATCH", cookie: familyCookie, body: { notes: "Too late" }, expectedStatus: 409 });

  // A visit whose time has passed can be completed.
  const past = await DoctorAppointment.create({ ...visitBody({}), elderlyId: elderly._id, familyUserId: family._id, appointmentDate: new Date(Date.now() - 3600e3), status: "scheduled" });
  await callApi(`/doctor-appointments/${past._id}/status`, { method: "PATCH", cookie: familyCookie, body: { status: "completed" } });

  console.log("Doctor appointment smoke test passed.");
}

async function cleanup() {
  if (server) await new Promise((resolve) => server.close(resolve));
  const users = await User.find({ email: { $regex: `^${marker}` } }).select("_id").lean();
  const ids = users.map((user) => user._id);
  await Notification.deleteMany({ recipientUserId: { $in: ids } });
  await DoctorAppointment.deleteMany({ familyUserId: { $in: ids } });
  await Booking.deleteMany({ familyMemberId: { $in: ids } });
  const profiles = await ElderlyProfile.find({ createdBy: { $in: ids } }).select("_id").lean();
  await ElderlyFamilyLink.deleteMany({ elderlyProfileId: { $in: profiles.map((profile) => profile._id) } });
  await ElderlyProfile.deleteMany({ createdBy: { $in: ids } });
  await CaregiverProfile.deleteMany({ userId: { $in: ids } });
  await User.deleteMany({ _id: { $in: ids } });
  await mongoose.disconnect();
}

run()
  .catch((error) => {
    console.error("Doctor appointment smoke test failed:", error.message);
    process.exitCode = 1;
  })
  .finally(cleanup);
