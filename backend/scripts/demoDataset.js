import { createHash } from "node:crypto";
import mongoose from "mongoose";
import { User } from "../models/User.js";
import { ElderlyProfile } from "../models/ElderlyProfile.js";
import { ElderlyFamilyLink } from "../models/ElderlyFamilyLink.js";
import { CaregiverProfile, WEEKDAYS } from "../models/CaregiverProfile.js";
import { Booking } from "../models/Booking.js";
import { CareAssignment } from "../models/CareAssignment.js";
import { WellnessReport } from "../models/WellnessReport.js";
import { FamilySubscription } from "../models/FamilySubscription.js";
import { SubscriptionPlan } from "../models/SubscriptionPlan.js";
import { SubscriptionPayment } from "../models/SubscriptionPayment.js";
import { GroceryRequest } from "../models/GroceryRequest.js";
import { DoctorAppointment } from "../models/DoctorAppointment.js";
import { CareTask } from "../models/CareTask.js";
import { CaregiverReview } from "../models/CaregiverReview.js";
import { CaregiverComplaint } from "../models/CaregiverComplaint.js";
import { Notification } from "../models/Notification.js";
import { SUBSCRIPTION_PLAN_DEFINITIONS } from "../config/subscriptionPlans.js";

// Stable private namespace: reruns update these fixtures, never arbitrary accounts.
export function demoId(key) {
  return new mongoose.Types.ObjectId(createHash("sha256").update(`probashicare-demo-v1:${key}`).digest("hex").slice(0, 24));
}

export const DEMO_ACCOUNTS = [
  { key: "family", name: "Nusrat Rahman (Demo)", email: "demo.family@example.com", role: "family" },
  { key: "caregiver", name: "Shahana Akter (Demo)", email: "demo.caregiver@example.com", role: "caregiver" },
  { key: "admin", name: "Demo Administrator", email: "demo.admin@example.com", role: "admin" },
  { key: "applicant", name: "Mousumi Akter (Demo)", email: "demo.applicant@example.com", role: "caregiver" },
];

export function buildDemoDataset(now = new Date(), passwordHash = "validation-only") {
  const rows = [];
  const family = demoId("family"), caregiver = demoId("caregiver"), admin = demoId("admin");
  const today = new Date(new Date(now.getTime() + 6 * 3600000).toISOString().slice(0, 10) + "T00:00:00Z");
  // Scheduling stores calendar dates at UTC midnight; readings store real instants.
  const date = (offset, hour = null) => new Date(today.getTime() + offset * 86400000 + (hour === null ? 0 : hour - 6) * 3600000);
  const add = (Model, key, values) => {
    const doc = new Model({ _id: demoId(key), createdAt: date(-30), updatedAt: now, ...values });
    rows.push({ Model, doc });
    return doc;
  };
  for (const account of DEMO_ACCOUNTS) {
    add(User, account.key, { ...account, password: passwordHash, isVerified: true });
  }
  for (const [key, status] of [["caregiver", "approved"], ["applicant", "submitted"]]) {
    add(CaregiverProfile, `${key}-profile`, {
      userId: demoId(key), phone: "00000000000", bio: "Fictional demonstration caregiver. No real identity document.",
      skills: ["Elderly care", "Vital signs monitoring", "Medication reminders"], languages: ["Bangla", "English"],
      yearsOfExperience: 5, hourlyRate: 300, monthlyRate: 18000, serviceArea: "Dhanmondi, Dhaka",
      availability: WEEKDAYS.map(day => ({ day, startTime: "07:00", endTime: "19:00" })),
      applicationStatus: status, submittedAt: date(-32), reviewedAt: status === "approved" ? date(-31) : null,
      reviewedBy: status === "approved" ? admin : null,
      joiningFee: { status: status === "approved" ? "paid" : "not-required", amount: 500, currency: "BDT", paidAt: status === "approved" ? date(-31) : null, reference: "SYNTHETIC-DEMO" },
    });
  }
  const plan = SUBSCRIPTION_PLAN_DEFINITIONS.find(item => item.code === "monthly");
  const planDoc = add(SubscriptionPlan, "plan", { ...plan, code: "monthly" });
  const subscription = add(FamilySubscription, "subscription", {
    family, currentPlan: planDoc._id, accessLevel: "premium", status: "active", trialUsed: true,
    currentPeriodStartedAt: date(-1), currentPeriodEndsAt: date(29), planSnapshot: plan,
  });
  add(SubscriptionPayment, "payment", {
    family, subscription: subscription._id, plan: planDoc._id, planSnapshot: plan, amount: plan.price, currency: "BDT",
    paymentMethod: "test_card", provider: "prototype", status: "completed", transactionReference: "SYNTHETIC-DEMO-MONTHLY",
    completedAt: date(-1), activationAppliedAt: date(-1), createdAt: date(-1),
  });
  for (let elder = 0; elder < 2; elder++) {
    const profile = add(ElderlyProfile, `elder-${elder}`, {
      createdBy: family, personalInformation: {
        fullName: elder === 0 ? "Abdul Karim Rahman (Demo)" : "Ayesha Rahman (Demo)",
        dateOfBirth: elder === 0 ? "1948-03-12" : "1953-08-20", gender: elder === 0 ? "male" : "female",
        address: "Fictional Demo Home, Dhanmondi", district: "Dhaka", division: "Dhaka", familyRelationship: elder === 0 ? "father" : "mother",
        careNotes: "SYNTHETIC DATA for project demonstration only.",
      },
      chronicDiseases: [{ name: elder === 0 ? "Hypertension" : "Type 2 diabetes", status: "managed", notes: "Fictional screening scenario" }],
      emergencyContacts: [{ name: "Demo family contact", relationship: "daughter", phone: "00000000000", isPrimary: true }],
    });
    add(ElderlyFamilyLink, `link-${elder}`, { elderlyProfileId: profile._id, familyUserId: family, linkedBy: family, relationship: elder === 0 ? "daughter of father" : "daughter of mother", permission: "owner" });
    const booking = (key, offset, status) => add(Booking, key, {
      familyMemberId: family, caregiverId: caregiver, elderlyProfileId: profile._id, bookingType: "one-time", serviceType: "medical-support",
      startDate: date(offset), endDate: date(offset), timeSlot: elder === 0 ? "09:00-10:00" : "11:00-12:00",
      occurrences: [{ date: date(offset), timeSlot: elder === 0 ? "09:00-10:00" : "11:00-12:00" }],
      status, migrationStatus: "current", reviewedAt: date(offset - 1), completedAt: status === "completed" ? date(offset, elder === 0 ? 10 : 12) : null,
      createdAt: date(offset - 2),
    });
    const assignment = (key, visit, status) => add(CareAssignment, key, {
      elderlyProfileId: profile._id, caregiverUserId: caregiver, sourceBookingId: visit._id,
      assignmentType: "one-time", startsAt: visit.startDate, endsAt: visit.endDate, status,
    });
    // Thirty completed daily readings ending yesterday; today's visit remains writable.
    for (let day = 0; day < 30; day++) {
      const offset = day - 30, concerning = day >= 25;
      const visit = booking(`history-${elder}-${day}`, offset, "completed");
      const care = assignment(`assignment-${elder}-${day}`, visit, "completed");
      add(WellnessReport, `report-${elder}-${day}`, {
        elderlyProfileId: profile._id, caregiverUserId: caregiver, careAssignmentId: care._id,
        visitDate: date(offset), checkInAt: date(offset, elder === 0 ? 9 : 11), checkOutAt: date(offset, elder === 0 ? 10 : 12),
        status: "submitted", submittedAt: date(offset, elder === 0 ? 10 : 12),
        mood: elder === 1 && concerning ? "low" : "good", mealStatus: elder === 1 && concerning ? "missed" : "full",
        medicineIntakeStatus: elder === 1 && concerning ? "missed" : "all-taken",
        vitals: { systolic: elder === 0 ? 122 + Math.floor(day * 0.9) : 118 + day % 5,
          diastolic: elder === 0 ? 77 + Math.floor(day * 0.5) : 75 + day % 4,
          bloodSugar: elder === 1 && concerning ? 185 + (day - 25) * 8 : 100 + day % 12,
          bloodSugarContext: "fasting", weightKg: elder === 0 ? 70 + day % 3 * 0.1 : 58 + day % 3 * 0.1,
          measuredAt: date(offset, elder === 0 ? 9 : 11) },
        exerciseDurationMinutes: concerning ? 10 : 25,
        observations: concerning ? "Synthetic scenario: repeated changes for family review; arrange a doctor visit." : "Synthetic scenario: comfortable, regular meals and daily walk.",
        caregiverNotes: "Fictional readings for the project demo, not clinical advice.", createdAt: date(offset, 12),
      });
      if (day === 20) {
        add(CaregiverReview, `review-${elder}`, { bookingId: visit._id, caregiverId: caregiver, familyMemberId: family, elderlyProfileId: profile._id, rating: elder === 0 ? 5 : 4, feedback: "Demo feedback: clear reports and attentive care." });
        if (elder === 1) add(CaregiverComplaint, "complaint", { bookingId: visit._id, caregiverId: caregiver, familyMemberId: family, elderlyProfileId: profile._id, category: "communication", description: "Synthetic demo complaint: please send the visit update earlier so the family can review it.", status: "open" });
      }
    }
    // The app allows only one active visit per family per date.
    const upcoming = booking(`upcoming-${elder}`, elder, "accepted");
    const care = assignment(`upcoming-assignment-${elder}`, upcoming, "scheduled");
    booking(`pending-${elder}`, elder + 3, "pending");
    booking(`cancelled-${elder}`, -35 - elder, "cancelled");
    for (let task = 0; task < 3; task++) add(CareTask, `task-${elder}-${task}`, {
      elderlyProfileId: profile._id, familyUserId: family, caregiverUserId: caregiver, bookingId: upcoming._id, visitDate: date(elder),
      title: ["Record blood pressure and glucose", "Check meal and medicine routine", "Gentle walk and companionship"][task], priority: task === 0 ? "high" : "medium",
      instructions: "Demo checklist; record observations in the visit report.",
    });
    add(GroceryRequest, `grocery-${elder}`, { elderlyProfileId: profile._id, caregiverUserId: caregiver, careAssignmentId: care._id, sourceBookingId: upcoming._id,
      items: [{ name: elder === 0 ? "Blood pressure monitor batteries" : "Glucometer strips", category: "pharmacy", quantity: 1, unit: "pack" }],
      urgency: "urgent", neededBy: date(2), estimatedBudget: elder === 0 ? 350 : 950, caregiverNote: "Synthetic essentials request for demo approval.",
    });
    add(DoctorAppointment, `doctor-${elder}`, { elderlyId: profile._id, familyUserId: family, caregiverUserId: caregiver,
      doctorName: "Dr. Demo Physician", specialty: elder === 0 ? "Cardiology" : "Diabetology", clinicName: "Fictional Demo Clinic", clinicAddress: "Demo Road, Dhaka", contactPhone: "00000000000", appointmentDate: date(7 + elder, 15), notes: "Synthetic appointment to discuss recent readings. No external calendar event created." });
    add(Notification, `notification-${elder}`, { recipient: family, recipientUserId: family, actorUserId: caregiver, type: "wellness-report-submitted", title: "Demo: new wellness report", message: "Review the latest readings and repeated-pattern alerts.", actionUrl: `/wellness/${profile._id}`, actionPath: `/wellness/${profile._id}`, deduplicationKey: `synthetic-demo-report-${elder}` });
  }
  return rows;
}
