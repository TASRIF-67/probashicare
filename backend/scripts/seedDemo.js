import { randomBytes } from "node:crypto";
import { writeFile } from "node:fs/promises";
import bcrypt from "bcryptjs";
import mongoose from "mongoose";
import { connectDatabase } from "../config/database.js";
import { User } from "../models/User.js";
import { Booking } from "../models/Booking.js";
import { BookingReservation } from "../models/BookingReservation.js";
import { FamilyBookingReservation } from "../models/FamilyBookingReservation.js";
import { SubscriptionPlan } from "../models/SubscriptionPlan.js";
import { WellnessAlert } from "../models/WellnessAlert.js";
import { analyzeWellnessReportValues } from "../services/wellnessAnalysisService.js";
import { WELLNESS_ALERT_RULES } from "../config/wellnessAlertRules.js";
import { buildReservationDocuments } from "../utils/bookingSchedule.js";
import { buildDemoDataset, DEMO_ACCOUNTS, demoId } from "./demoDataset.js";

async function main() {
  const dryRun = process.argv.includes("--dry-run");
  if (!dryRun && process.env.DEMO_SEED_ENABLED !== "true") throw new Error("Set DEMO_SEED_ENABLED=true to explicitly enable synthetic database writes.");
  const password = process.env.DEMO_PASSWORD || randomBytes(18).toString("base64url");
  if (password.length < 12) throw new Error("DEMO_PASSWORD must contain at least 12 characters.");
  const rows = buildDemoDataset(new Date(), await bcrypt.hash(password, 12));
  const profiles = rows.filter(row => row.Model.modelName === "ElderlyProfile");
  for (const { doc: profile } of profiles) {
    const reports = rows.filter(row => row.Model.modelName === "WellnessReport" && row.doc.elderlyProfileId.equals(profile._id))
      .map(row => row.doc.toObject()).sort((a, b) => b.visitDate - a.visitDate).slice(0, WELLNESS_ALERT_RULES.recentReportLimit);
    for (const result of analyzeWellnessReportValues(reports)) {
      const dedupeKey = `${result.ruleId}:${result.sourceReportIds.map(String).sort().join(",")}`;
      rows.push({ Model: WellnessAlert, doc: new WellnessAlert({ ...result, _id: demoId(`alert-${profile._id}-${result.ruleId}`), elderlyProfileId: profile._id, triggeredRules: [result.ruleId], dedupeKey, status: "active" }) });
    }
  }
  for (const { doc } of rows) await doc.validate();
  console.log(`Validated ${rows.length} synthetic documents, including 60 reports and ${rows.filter(row => row.Model === WellnessAlert).length} rule-generated alerts.`);
  if (dryRun) return;
  await connectDatabase();
  // Refuse to take over existing accounts that happen to use the demo addresses.
  for (const account of DEMO_ACCOUNTS) {
    const existing = await User.findOne({ $or: [{ email: account.email }, { _id: demoId(account.key) }] });
    if (existing && (!existing._id.equals(demoId(account.key)) || existing.email !== account.email || existing.role !== account.role)) {
      throw new Error(`Demo account collision for ${account.email}; no data written.`);
    }
  }
  const existingPlan = await SubscriptionPlan.findOne({ code: "monthly" });
  if (existingPlan) {
    for (const { doc } of rows) {
      if (doc.currentPlan) doc.currentPlan = existingPlan._id;
      if (doc.plan) doc.plan = existingPlan._id;
    }
  }
  // Store generated credentials locally before committing; this file is gitignored.
  const credentials = DEMO_ACCOUNTS.map(account => `${account.role} (${account.key}): ${account.email}`).join("\n") + `\nPassword: ${password}\n`;
  await writeFile(new URL("../.env.demo.local", import.meta.url), credentials, { mode: 0o600 });
  const session = await mongoose.startSession();
  try {
    await session.withTransaction(async () => {
      for (const { Model, doc } of rows) {
        if (Model === SubscriptionPlan && existingPlan) continue;
        await Model.replaceOne({ _id: doc._id }, doc.toObject(), { upsert: true, runValidators: true, session });
      }
      const bookings = rows.filter(row => row.Model === Booking).map(row => row.doc);
      const bookingIds = bookings.map(doc => doc._id);
      // Only fixture reservations are rebuilt when the relative dates move.
      await BookingReservation.deleteMany({ bookingId: { $in: bookingIds } }, { session });
      await FamilyBookingReservation.deleteMany({ bookingId: { $in: bookingIds } }, { session });
      for (const booking of bookings.filter(doc => ["pending", "accepted", "confirmed"].includes(doc.status))) {
        await BookingReservation.insertMany(buildReservationDocuments({ bookingId: booking._id, caregiverId: booking.caregiverId, occurrences: booking.occurrences }), { session });
        await FamilyBookingReservation.create([{ bookingId: booking._id, familyMemberId: booking.familyMemberId, occurrenceDate: booking.startDate }], { session });
      }
    });
  } finally {
    await session.endSession();
  }
  console.log(`Demo seeded successfully in database: ${mongoose.connection.name}. Credentials: backend/.env.demo.local`);
}

main().catch(error => {
  console.error("Demo seed failed:", error.message);
  process.exitCode = 1;
}).finally(() => mongoose.disconnect());
