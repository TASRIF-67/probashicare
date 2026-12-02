import { api } from "./api.js";

async function createBooking(payload) {
  const response = await api.post("/bookings", payload);
  return response.data.data;
}

async function listMyBookings() {
  const response = await api.get("/bookings");
  return response.data.data;
}

async function cancelBooking(bookingId, reason = "") {
  const response = await api.patch(`/bookings/${bookingId}/cancel`, { reason });
  return response.data.data;
}

async function listCaregiverBookings() {
  const response = await api.get("/caregivers/bookings/mine");
  return response.data.data;
}

async function reviewBooking(bookingId, status, reason = "") {
  const response = await api.patch(`/caregivers/bookings/${bookingId}/status`, { status, reason });
  return response.data.data;
}

/**
 * Records that the caregiver arrived at, or left, one of today's visits.
 * @param {string} bookingId - The booking.
 * @param {{date: string, timeSlot: string, event: "arrived"|"left"}} visit - The visit day ("YYYY-MM-DD"), its slot ("HH:mm-HH:mm") and what happened.
 * @returns {Promise<{message: string, booking: object}>} The updated booking.
 * @sideEffects Calls POST `/caregivers/bookings/:bookingId/visits/presence`; the family is notified.
 */
async function recordVisitPresence(bookingId, visit) {
  const response = await api.post(`/caregivers/bookings/${bookingId}/visits/presence`, visit);
  return response.data.data;
}

export const bookingService = {
  createBooking,
  listMyBookings,
  cancelBooking,
  listCaregiverBookings,
  reviewBooking,
  recordVisitPresence,
};
