import { PERSONA_EMAILS, PREVIEW_DATA_VERSION } from "./config.js";

/**
 * Builds the fictional preview database.
 *
 * Every person, address, phone number and email here is invented for local UI review.
 * All dates are generated relative to "now" so the data never goes stale, and a small
 * seeded random generator keeps identifiers and values stable between reloads so
 * screenshots are reproducible.
 */

const DAY_MS = 24 * 60 * 60 * 1000;
const WEEKDAYS = ["sunday", "monday", "tuesday", "wednesday", "thursday", "friday", "saturday"];
const PREMIUM_FEATURES = [
  "caregiver_booking",
  "scheduled_booking",
  "long_term_booking",
  "wellness_early_alerts",
  "wellness_ai_summary",
  "advanced_vitals",
];

const TYPE_CODES = {
  user: "a1",
  caregiverProfile: "a2",
  elderly: "b1",
  link: "b2",
  booking: "c1",
  assignment: "c2",
  task: "c3",
  handover: "c4",
  review: "d1",
  complaint: "d2",
  report: "e1",
  alert: "e2",
  insight: "e3",
  grocery: "f1",
  appointment: "f2",
  notification: "f3",
  plan: "f4",
  subscription: "f5",
  payment: "f6",
  sub: "f7",
};

function oid(type, number) {
  return "65c0ffee" + TYPE_CODES[type] + number.toString(16).padStart(14, "0");
}

export const PERSONA_USER_IDS = {
  family: oid("user", 1),
  familyNew: oid("user", 2),
  caregiver: oid("user", 101),
  admin: oid("user", 900),
  caregiverByStatus: {
    approved: oid("user", 101),
    draft: oid("user", 201),
    submitted: oid("user", 203),
    rejected: oid("user", 206),
    suspended: oid("user", 207),
  },
};

/** Stable sample identifiers used by the route coverage checks and documentation. */
export const SAMPLE_IDS = {
  dhakaProfile: oid("elderly", 1),
  sylhetProfile: oid("elderly", 2),
  submittedReport: oid("report", 1),
  draftReport: oid("report", 2304),
  submittedApplication: oid("caregiverProfile", 203),
};

function createRandom(seed) {
  let state = seed;
  return function next() {
    state |= 0;
    state = (state + 0x6d2b79f5) | 0;
    let value = Math.imul(state ^ (state >>> 15), 1 | state);
    value = (value + Math.imul(value ^ (value >>> 7), 61 | value)) ^ value;
    return ((value ^ (value >>> 14)) >>> 0) / 4294967296;
  };
}

export function buildSeedDatabase() {
  const random = createRandom(20260214);
  const now = new Date();
  const counters = {};

  function nextId(type) {
    counters[type] = (counters[type] || 0) + 1;
    return oid(type, counters[type]);
  }

  function pick(list) {
    return list[Math.floor(random() * list.length)];
  }

  // Today's calendar date in Bangladesh (UTC+06:00), so the sample data reads the
  // same whatever time zone the browser is in.
  const dhaka = new Date(now.getTime() + 6 * 3600000);
  const dhakaY = dhaka.getUTCFullYear(), dhakaM = dhaka.getUTCMonth(), dhakaD = dhaka.getUTCDate();

  /** Bangladesh wall-clock time `offset` days from today, as a real instant. */
  function at(offset, hour = 9, minute = 0) {
    return new Date(Date.UTC(dhakaY, dhakaM, dhakaD + offset, hour - 6, minute, 0, 0)).toISOString();
  }

  /** Relative instant, for "created 3 hours ago" style timestamps. */
  function ago({ days = 0, hours = 0, minutes = 0 }) {
    return new Date(now.getTime() - days * DAY_MS - hours * 3600000 - minutes * 60000).toISOString();
  }

  /** UTC midnight of the Bangladesh calendar date `offset` days from today (how the API stores dates). */
  function utcDay(offset) {
    return new Date(Date.UTC(dhakaY, dhakaM, dhakaD + offset)).toISOString();
  }

  function weekdayOfOffset(offset) {
    return WEEKDAYS[new Date(utcDay(offset)).getUTCDay()];
  }

  // ─────────────────────── The demo week, relative to today ───────────────────────
  // The story has to read the same on whatever day it is shown: Shahana is with Abdul Karim
  // Rahman today, the family has a free day for a new booking, and a second family is later
  // in the week. Weekly patterns are therefore written as day numbers k (0 = today, 1 =
  // tomorrow … 6) and turned into weekday names here, and today's visit is placed around the
  // current hour so it shows as happening now during a demo held in the daytime.
  const TODAY_INDEX = new Date(utcDay(0)).getUTCDay();
  const dayK = (...ks) => ks.map((k) => WEEKDAYS[(TODAY_INDEX + k) % 7]);
  const kOf = (offset) => ((offset % 7) + 7) % 7;
  const hh = (hour) => String(hour).padStart(2, "0") + ":00";
  const visitStartHour = Math.min(Math.max(dhaka.getUTCHours() - 1, 7), 15);
  const VISIT = { start: hh(visitStartHour), end: hh(visitStartHour + 4), hour: visitStartHour };
  /** Abdul Karim Rahman's visits with Shahana: today, in two days and in five days. */
  const ABBA_K = [0, 2, 5];
  /** Rokeya Begum's visits in Sylhet, on the family's other days. */
  const AMMA_K = [1, 3];
  /** Days the family has nothing booked, where the demo booking can go. */
  const FREE_K = [4, 6];
  /** Shahana's second regular family (Shamsul Alam Chowdhury), afternoons later in the week. */
  const SHAMSUL_K = [3, 6];

  const db = {
    meta: { version: PREVIEW_DATA_VERSION, seededAt: now.toISOString(), sequence: 0, scenario: "default" },
    users: [],
    caregiverProfiles: [],
    elderlyProfiles: [],
    elderlyFamilyLinks: [],
    bookings: [],
    careAssignments: [],
    careTasks: [],
    visitHandovers: [],
    caregiverReviews: [],
    caregiverComplaints: [],
    wellnessReports: [],
    wellnessAlerts: [],
    wellnessInsights: [],
    groceryRequests: [],
    doctorAppointments: [],
    notifications: [],
    subscriptionPlans: [],
    subscriptions: [],
    subscriptionPayments: [],
  };

  // ───────────────────────────── Users ─────────────────────────────

  function addUser(number, name, email, role, daysOld, options = {}) {
    const user = {
      _id: oid("user", number),
      name,
      email,
      role,
      isVerified: options.isVerified !== false,
      googleId: options.google ? "preview-google-" + number : null,
      hasPassword: options.google !== "only",
      createdAt: ago({ days: daysOld, hours: number % 9 }),
      updatedAt: ago({ days: Math.max(0, daysOld - 1) }),
    };
    db.users.push(user);
    return user;
  }

  const family = addUser(1, "Nusrat Rahman", PERSONA_EMAILS.family, "family", 96);
  addUser(2, "Imran Hossain", "newfamily@preview.example", "family", 0);
  const otherFamilies = [
    addUser(3, "Tanvir Ahmed", "tanvir.ahmed@example.com", "family", 142),
    addUser(4, "Sadia Chowdhury", "sadia.chowdhury@example.com", "family", 118, { google: true }),
    addUser(5, "Mahmudul Hasan", "mahmudul.hasan@example.com", "family", 87),
    addUser(6, "Farzana Kabir", "farzana.kabir@example.com", "family", 64),
    addUser(7, "Rezaul Karim", "rezaul.karim@example.com", "family", 51, { google: "only" }),
    addUser(8, "Shirin Akhter", "shirin.akhter@example.com", "family", 33),
  ];
  addUser(9, "Arif Mahmud", "arif.mahmud@example.com", "family", 21, { isVerified: false });
  addUser(10, "Lubna Islam", "lubna.islam@example.com", "family", 14, { google: "only" });
  addUser(11, "Zahid Hossain", "zahid.hossain@example.com", "family", 9);
  addUser(12, "Priya Das", "priya.das@example.com", "family", 5, { isVerified: false });
  addUser(13, "Kazi Nafis Iqbal", "kazi.nafis@example.com", "family", 3, { google: true });
  addUser(14, "Mitu Sarker", "mitu.sarker@example.com", "family", 1);
  const admin = addUser(900, "Preview Admin", PERSONA_EMAILS.admin, "admin", 400);

  // ─────────────────────────── Caregivers ───────────────────────────

  function buildAvailability(blocks) {
    const availability = [];
    for (const block of blocks) {
      for (const day of block.days) {
        availability.push({ _id: nextId("sub"), day, startTime: block.start, endTime: block.end });
      }
    }
    return availability;
  }

  function documentFor(name, daysOld, format = "pdf") {
    const slug = name.toLowerCase().replace(/[^a-z]+/g, "-").replace(/^-|-$/g, "");
    return {
      publicId: "preview/caregiver-documents/" + slug,
      resourceType: format === "pdf" ? "raw" : "image",
      format,
      originalName: "nid-" + slug + "." + format,
      bytes: 180000 + Math.floor(random() * 900000),
      uploadedAt: ago({ days: daysOld }),
    };
  }

  const EMPTY_DOCUMENT = { publicId: null, resourceType: null, format: null, originalName: null, bytes: null, uploadedAt: null };

  function addCaregiver(number, name, email, daysOld, profile, userOptions = {}) {
    const user = addUser(number, name, email, "caregiver", daysOld, userOptions);
    const status = profile.applicationStatus;
    const wasSubmitted = status !== "draft";
    const wasReviewed = ["approved", "rejected", "suspended"].includes(status);
    const record = {
      _id: oid("caregiverProfile", number),
      userId: user._id,
      phone: profile.phone || "",
      bio: profile.bio || "",
      skills: profile.skills || [],
      languages: profile.languages || [],
      yearsOfExperience: profile.yearsOfExperience ?? null,
      hourlyRate: profile.hourlyRate ?? null,
      monthlyRate: profile.monthlyRate ?? null,
      serviceArea: profile.serviceArea || "",
      supportedServiceTypes: profile.supportedServiceTypes || ["companionship", "personal-care", "medical-support"],
      availability: buildAvailability(profile.availability || []),
      verificationDocument: profile.hasDocument === false ? { ...EMPTY_DOCUMENT } : documentFor(name, daysOld - 1, profile.documentFormat),
      applicationStatus: status,
      rejectionReason: profile.rejectionReason || "",
      submittedAt: wasSubmitted ? ago({ days: profile.submittedDaysAgo ?? Math.max(1, daysOld - 2), hours: 3 }) : null,
      reviewedAt: wasReviewed ? ago({ days: profile.reviewedDaysAgo ?? Math.max(0, daysOld - 4), hours: 1 }) : null,
      reviewedBy: wasReviewed ? admin._id : null,
      createdAt: user.createdAt,
      updatedAt: ago({ days: profile.updatedDaysAgo ?? Math.max(0, daysOld - 4) }),
    };
    db.caregiverProfiles.push(record);
    return { user, profile: record };
  }

  const caregivers = {
    shahana: addCaregiver(101, "Shahana Akter", PERSONA_EMAILS.caregiver, 210, {
      applicationStatus: "approved",
      phone: "+880 1555-010101",
      bio: "Diploma nurse with eight years of home-care experience for seniors living with hypertension and diabetes. Calm, punctual, and comfortable sending clear updates to family members abroad. বয়স্কদের যত্নে ধৈর্য ও সম্মানকে সবচেয়ে গুরুত্ব দিই।",
      skills: ["Personal care", "Medication support", "Vitals monitoring", "Meal preparation"],
      languages: ["Bangla", "English"],
      yearsOfExperience: 8,
      hourlyRate: 350,
      monthlyRate: 28000,
      serviceArea: "Dhanmondi, Lalmatia, Mohammadpur — Dhaka",
      availability: [{ days: dayK(0, 1, 2, 4, 5), start: VISIT.start, end: VISIT.end }, { days: dayK(...SHAMSUL_K), start: "15:00", end: "18:00" }],
    }),
    farhana: addCaregiver(102, "Farhana Yasmin", "farhana.yasmin@example.com", 180, {
      applicationStatus: "approved",
      phone: "+880 1555-010102",
      bio: "Warm companion carer who enjoys reading the newspaper aloud, short walks, and helping with daily routines. Five years supporting families in Gulshan and Banani.",
      skills: ["Companionship", "Personal care", "Meal preparation"],
      languages: ["Bangla", "English", "Hindi"],
      yearsOfExperience: 5,
      hourlyRate: 300,
      monthlyRate: 24000,
      serviceArea: "Gulshan, Banani, Dhanmondi — Dhaka",
      supportedServiceTypes: ["companionship", "personal-care"],
      availability: [{ days: ["saturday", "sunday", "monday", "wednesday", "friday"], start: "15:00", end: "19:00" }],
    }),
    rafiqul: addCaregiver(103, "Rafiqul Islam", "rafiqul.islam@example.com", 320, {
      applicationStatus: "approved",
      phone: "+880 1555-010103",
      bio: "Former hospital ward assistant with twelve years of experience in post-surgery recovery, safe transfers, and physiotherapy exercise support.",
      skills: ["Mobility support", "Medication support", "Vitals monitoring", "Personal care"],
      languages: ["Bangla", "English"],
      yearsOfExperience: 12,
      hourlyRate: 420,
      monthlyRate: 32000,
      serviceArea: "Mirpur, Uttara, Dhanmondi — Dhaka",
      supportedServiceTypes: ["medical-support", "personal-care"],
      availability: [{ days: ["sunday", "monday", "tuesday", "wednesday", "thursday", "friday", "saturday"], start: "08:00", end: "12:00" }],
    }),
    sumaiya: addCaregiver(104, "Sumaiya Khatun", "sumaiya.khatun@example.com", 150, {
      applicationStatus: "approved",
      phone: "+880 1555-010104",
      bio: "Sylhet-based caregiver who speaks Sylheti and standard Bangla. Six years helping elders with meals, medicines, prayer-time routines, and clinic visits.",
      skills: ["Companionship", "Meal preparation", "Medication support", "Personal care"],
      languages: ["Bangla", "Sylheti", "English"],
      yearsOfExperience: 6,
      hourlyRate: 280,
      monthlyRate: 22000,
      serviceArea: "Zindabazar, Amberkhana, Subid Bazar — Sylhet",
      availability: [{ days: dayK(...AMMA_K, 5), start: "10:00", end: "14:00" }, { days: dayK(0, 6), start: "15:00", end: "18:00" }],
    }),
    tahmina: addCaregiver(105, "Tahmina Sultana", "tahmina.sultana@example.com", 95, {
      applicationStatus: "approved",
      phone: "+880 1555-010105",
      bio: "Friendly companion for elders who live alone. Helps with groceries, phone calls to relatives abroad, and light housekeeping.",
      skills: ["Companionship", "Meal preparation"],
      languages: ["Bangla", "Sylheti"],
      yearsOfExperience: 3,
      hourlyRate: 240,
      monthlyRate: 19000,
      serviceArea: "Shibganj, Uposhohor, Zindabazar — Sylhet",
      supportedServiceTypes: ["companionship"],
      availability: [{ days: ["sunday", "tuesday", "thursday", "friday"], start: "09:00", end: "12:00" }],
    }),
    jahangir: addCaregiver(106, "Md. Jahangir Alam", "jahangir.alam@example.com", 400, {
      applicationStatus: "approved",
      phone: "+880 1555-010106",
      bio: "Senior caregiver with fifteen years of experience in dementia support and overnight supervision. Trained in first aid and safe medication handling.",
      skills: ["Personal care", "Mobility support", "Medication support", "Vitals monitoring", "Companionship"],
      languages: ["Bangla", "Chatgaiya", "English"],
      yearsOfExperience: 15,
      hourlyRate: 450,
      monthlyRate: 35000,
      serviceArea: "Agrabad, Nasirabad, Khulshi — Chattogram",
      availability: [{ days: ["saturday", "sunday", "monday", "tuesday"], start: "10:00", end: "16:00" }],
    }),
    nasrin: addCaregiver(107, "Nasrin Jahan", "nasrin.jahan@example.com", 260, {
      applicationStatus: "approved",
      phone: "+880 1555-010107",
      bio: "Nine years of home nursing support: insulin reminders, wound-dressing assistance, blood pressure logs, and careful diet planning with the family.",
      skills: ["Medication support", "Vitals monitoring", "Personal care"],
      languages: ["Bangla", "English", "Urdu"],
      yearsOfExperience: 9,
      hourlyRate: 380,
      monthlyRate: 30000,
      serviceArea: "Bashundhara, Baridhara, Dhanmondi — Dhaka",
      supportedServiceTypes: ["medical-support", "personal-care", "companionship"],
      availability: [{ days: ["monday", "tuesday", "wednesday", "thursday"], start: "14:00", end: "18:00" }, { days: ["saturday"], start: "09:00", end: "13:00" }],
    }),
    kamrul: addCaregiver(108, "Kamrul Hasan", "kamrul.hasan@example.com", 75, {
      applicationStatus: "approved",
      phone: "+880 1555-010108",
      bio: "Patient and physically strong carer for elders who need walking support, wheelchair transfers, and hospital escorts.",
      skills: ["Mobility support", "Companionship", "Personal care"],
      languages: ["Bangla"],
      yearsOfExperience: 4,
      hourlyRate: 260,
      monthlyRate: 20000,
      serviceArea: "Sonadanga, Khalishpur, Boyra — Khulna",
      supportedServiceTypes: ["personal-care", "companionship"],
      availability: [{ days: ["sunday", "monday", "wednesday", "thursday"], start: "08:00", end: "11:00" }],
    }),
    ayesha: addCaregiver(109, "Ayesha Siddiqua", "ayesha.siddiqua@example.com", 28, {
      applicationStatus: "approved",
      phone: "+880 1555-010109",
      bio: "Recently certified caregiver with two years of family caregiving experience. Gentle, attentive, and eager to learn each household's routine.",
      skills: ["Companionship", "Personal care", "Meal preparation"],
      languages: ["Bangla", "English"],
      yearsOfExperience: 2,
      hourlyRate: 220,
      monthlyRate: 17000,
      serviceArea: "Mohammadpur, Shyamoli, Adabor — Dhaka",
      supportedServiceTypes: ["companionship", "personal-care"],
      availability: [{ days: ["friday", "saturday"], start: "10:00", end: "16:00" }, { days: ["tuesday", "thursday"], start: "16:00", end: "19:00" }],
    }),
  };

  // Application queue for the admin persona and the alternate caregiver states.
  addCaregiver(201, "Rubina Parvin", "rubina.parvin@example.com", 4, {
    applicationStatus: "draft",
    phone: "+880 1555-010201",
    bio: "Three years caring for my grandmother after her stroke; now looking for part-time companionship work.",
    skills: ["Companionship", "Meal preparation"],
    languages: ["Bangla"],
    yearsOfExperience: 3,
    serviceArea: "Mirpur — Dhaka",
    availability: [],
    hasDocument: false,
    updatedDaysAgo: 1,
  });
  addCaregiver(202, "Sohel Rana", "sohel.rana@example.com", 2, {
    applicationStatus: "draft",
    phone: "+880 1555-010202",
    hasDocument: false,
    updatedDaysAgo: 2,
  });
  addCaregiver(203, "Mousumi Akter", "mousumi.akter@example.com", 6, {
    applicationStatus: "submitted",
    phone: "+880 1555-010203",
    bio: "Certified nursing aide with four years in a private clinic in Sylhet. Experienced with diabetic meal planning, insulin reminders, and gentle mobility exercises. পরিবারের সাথে নিয়মিত যোগাযোগ রাখি।",
    skills: ["Medication support", "Vitals monitoring", "Personal care", "Meal preparation"],
    languages: ["Bangla", "Sylheti", "English"],
    yearsOfExperience: 4,
    hourlyRate: 290,
    monthlyRate: 23000,
    serviceArea: "Amberkhana, Shahi Eidgah, Zindabazar — Sylhet",
    availability: [{ days: ["sunday", "monday", "tuesday", "wednesday"], start: "09:00", end: "13:00" }],
    submittedDaysAgo: 2,
    updatedDaysAgo: 2,
    documentFormat: "jpg",
  });
  addCaregiver(204, "Abdul Malek", "abdul.malek@example.com", 11, {
    applicationStatus: "submitted",
    phone: "+880 1555-010204",
    bio: "Retired army medical assistant. Ten years of experience with elderly male patients who need help with bathing, walking, and physiotherapy routines.",
    skills: ["Personal care", "Mobility support", "Vitals monitoring"],
    languages: ["Bangla", "English"],
    yearsOfExperience: 10,
    hourlyRate: 400,
    monthlyRate: 31000,
    serviceArea: "Cantonment, Mirpur DOHS, Uttara — Dhaka",
    supportedServiceTypes: ["personal-care", "medical-support"],
    availability: [{ days: ["saturday", "sunday", "monday", "tuesday", "wednesday", "thursday"], start: "07:00", end: "11:00" }],
    submittedDaysAgo: 5,
    updatedDaysAgo: 5,
  });
  addCaregiver(205, "Shathi Rani Das", "shathi.das@example.com", 3, {
    applicationStatus: "submitted",
    phone: "+880 1555-010205",
    bio: "Home-care assistant with two years of experience supporting elders after cataract surgery and during recovery at home.",
    skills: ["Companionship", "Personal care"],
    languages: ["Bangla", "Hindi"],
    yearsOfExperience: 2,
    hourlyRate: 230,
    monthlyRate: 18000,
    serviceArea: "Wari, Old Dhaka, Motijheel — Dhaka",
    supportedServiceTypes: ["companionship", "personal-care"],
    availability: [{ days: ["friday", "saturday"], start: "09:00", end: "17:00" }],
    submittedDaysAgo: 1,
    updatedDaysAgo: 1,
  });
  addCaregiver(206, "Habibur Rahman", "habibur.rahman@example.com", 19, {
    applicationStatus: "rejected",
    phone: "+880 1555-010206",
    bio: "Seven years as a live-in attendant for elderly patients in Chattogram.",
    skills: ["Personal care", "Companionship"],
    languages: ["Bangla", "Chatgaiya"],
    yearsOfExperience: 7,
    hourlyRate: 310,
    monthlyRate: 25000,
    serviceArea: "Chattogram",
    availability: [{ days: ["sunday", "monday", "tuesday"], start: "10:00", end: "15:00" }],
    rejectionReason: "The uploaded NID photo is too blurred to read. Please upload a clear scan of both sides and list the specific neighbourhoods you can travel to.",
    submittedDaysAgo: 9,
    reviewedDaysAgo: 7,
    updatedDaysAgo: 7,
    documentFormat: "jpg",
  });
  addCaregiver(207, "Liton Mia", "liton.mia@example.com", 240, {
    applicationStatus: "suspended",
    phone: "+880 1555-010207",
    bio: "Six years of companionship and escort support for seniors in Khulna.",
    skills: ["Companionship", "Mobility support"],
    languages: ["Bangla"],
    yearsOfExperience: 6,
    hourlyRate: 250,
    monthlyRate: 19500,
    serviceArea: "Khulna Sadar, Daulatpur — Khulna",
    availability: [{ days: ["monday", "thursday"], start: "09:00", end: "12:00" }],
    submittedDaysAgo: 236,
    reviewedDaysAgo: 12,
    updatedDaysAgo: 12,
  });
  addCaregiver(208, "Jannatul Ferdous", "jannatul.ferdous@example.com", 1, {
    applicationStatus: "draft",
    phone: "+880 1555-010208",
    hasDocument: false,
    updatedDaysAgo: 1,
  }, { isVerified: false });

  // ──────────────────────── Elderly profiles ────────────────────────

  function addProfile(owner, number, personalInformation, sections = {}, options = {}) {
    const createdDays = options.createdDays ?? 60;
    const profile = {
      _id: oid("elderly", number),
      createdBy: owner._id,
      personalInformation: {
        preferredName: "",
        bloodGroup: "unknown",
        phone: "",
        preferredLanguage: "Bangla",
        careNotes: "",
        ...personalInformation,
      },
      profilePhotoUrl: null,
      medicalHistory: (sections.medicalHistory || []).map((item) => ({ _id: nextId("sub"), treatmentSummary: "", hospitalOrDoctor: "", status: "unknown", notes: "", diagnosisDate: null, ...item })),
      allergies: (sections.allergies || []).map((item) => ({ _id: nextId("sub"), type: "other", reaction: "", severity: "unknown", notes: "", ...item })),
      medications: (sections.medications || []).map((item) => ({ _id: nextId("sub"), strength: "", dosage: "", form: "", reason: "", prescribingDoctor: "", startDate: null, endDate: null, isActive: true, notes: "", ...item })),
      chronicDiseases: (sections.chronicDiseases || []).map((item) => ({ _id: nextId("sub"), diagnosisDate: null, managingDoctor: "", status: "active", notes: "", ...item })),
      emergencyContacts: (sections.emergencyContacts || []).map((item, index) => ({ _id: nextId("sub"), alternativePhone: "", address: "", priority: index + 1, isPrimary: index === 0, ...item })),
      status: options.archived ? "archived" : "active",
      archivedAt: options.archived ? ago({ days: 20 }) : null,
      createdAt: ago({ days: createdDays }),
      updatedAt: ago({ days: options.updatedDays ?? 2, hours: number }),
    };
    db.elderlyProfiles.push(profile);
    db.elderlyFamilyLinks.push({
      _id: oid("link", number),
      elderlyProfileId: profile._id,
      familyUserId: owner._id,
      relationship: profile.personalInformation.familyRelationship,
      permission: "owner",
      linkedBy: owner._id,
      status: "active",
      createdAt: profile.createdAt,
      updatedAt: profile.createdAt,
    });
    return profile;
  }

  const abba = addProfile(family, 1, {
    fullName: "Abdul Karim Rahman",
    preferredName: "Abba",
    dateOfBirth: "1948-03-12T00:00:00.000Z",
    gender: "male",
    bloodGroup: "B+",
    phone: "+880 1555-010301",
    address: "House 27, Road 9/A, Dhanmondi, Dhaka 1209 · বাড়ি ২৭, রোড ৯/এ, ধানমন্ডি",
    district: "Dhaka",
    division: "Dhaka",
    preferredLanguage: "Bangla",
    familyRelationship: "Father",
    careNotes: "Retired school headmaster. Likes the morning newspaper and tea without sugar. Uses a walking stick on stairs; please stay beside him on the way to the mosque. সকালে হাঁটার পর প্রেশার মাপতে হবে এবং দুপুরের ওষুধ খাওয়ার কথা মনে করিয়ে দিতে হবে।",
  }, {
    medicalHistory: [
      { condition: "Coronary angioplasty (single stent)", diagnosisDate: "2019-11-04T00:00:00.000Z", treatmentSummary: "Stent placed; on dual medication since. Annual echo recommended.", hospitalOrDoctor: "Dr. Mahbub Alam, Dhanmondi Heart Centre", status: "managed", notes: "Avoid heavy lifting and long stair climbs." },
      { condition: "Cataract surgery (right eye)", diagnosisDate: "2022-06-18T00:00:00.000Z", treatmentSummary: "Lens replaced without complications.", hospitalOrDoctor: "Lalmatia Eye Clinic", status: "recovered" },
    ],
    allergies: [
      { allergen: "Penicillin", type: "medicine", reaction: "Skin rash and itching", severity: "severe", notes: "Always remind new doctors and pharmacists." },
      { allergen: "Shrimp (চিংড়ি)", type: "food", reaction: "Swelling of lips", severity: "moderate" },
    ],
    medications: [
      { name: "Amlodipine", strength: "5 mg", dosage: "1 tablet every morning after breakfast", form: "Tablet", reason: "Blood pressure", prescribingDoctor: "Dr. Mahbub Alam", startDate: "2019-11-20T00:00:00.000Z" },
      { name: "Metformin", strength: "500 mg", dosage: "1 tablet twice daily with meals", form: "Tablet", reason: "Type 2 diabetes", prescribingDoctor: "Dr. Nazneen Sultana", startDate: "2016-02-01T00:00:00.000Z" },
      { name: "Atorvastatin", strength: "10 mg", dosage: "1 tablet at night", form: "Tablet", reason: "Cholesterol", prescribingDoctor: "Dr. Mahbub Alam", startDate: "2019-11-20T00:00:00.000Z" },
      { name: "Antibiotic eye drops", strength: "", dosage: "2 drops, three times daily", form: "Drops", reason: "After cataract surgery", prescribingDoctor: "Lalmatia Eye Clinic", startDate: "2022-06-18T00:00:00.000Z", endDate: "2022-07-18T00:00:00.000Z", isActive: false },
    ],
    chronicDiseases: [
      { name: "Hypertension", diagnosisDate: "2012-05-01T00:00:00.000Z", managingDoctor: "Dr. Mahbub Alam", status: "managed", notes: "Target below 140/90. Log every visit." },
      { name: "Type 2 diabetes", diagnosisDate: "2016-01-15T00:00:00.000Z", managingDoctor: "Dr. Nazneen Sultana", status: "active", notes: "Fasting sugar checked on Sunday and Thursday mornings." },
    ],
    emergencyContacts: [
      { name: "Nusrat Rahman", relationship: "Daughter (Toronto)", phone: "+1 416-555-0142", address: "Toronto, Canada" },
      { name: "Shafiqul Rahman", relationship: "Nephew (ভাতিজা)", phone: "+880 1555-010302", alternativePhone: "+880 1555-010303", address: "Road 12, Dhanmondi, Dhaka" },
    ],
  }, { createdDays: 92, updatedDays: 1 });

  const amma = addProfile(family, 2, {
    fullName: "Rokeya Begum",
    preferredName: "Amma",
    dateOfBirth: "1953-09-27T00:00:00.000Z",
    gender: "female",
    bloodGroup: "O+",
    phone: "+880 1555-010311",
    address: "Holding 14, Nayasarak Road, Zindabazar, Sylhet 3100 · নয়াসড়ক, জিন্দাবাজার, সিলেট",
    district: "Sylhet",
    division: "Sylhet",
    preferredLanguage: "Sylheti",
    familyRelationship: "Mother-in-law",
    careNotes: "Lives with a housekeeper. Enjoys gardening on the rooftop and phone calls after Maghrib. Knee pain is worse in cold weather — হাঁটুর ব্যথার জন্য সিঁড়ি এড়িয়ে চলতে হবে। Prefers soft rice and fish curry with little oil.",
  }, {
    medicalHistory: [
      { condition: "Left knee osteoarthritis", diagnosisDate: "2018-08-09T00:00:00.000Z", treatmentSummary: "Physiotherapy twice a week; knee brace during walks.", hospitalOrDoctor: "Sylhet Orthopaedic Care", status: "managed" },
    ],
    allergies: [{ allergen: "Dust and pollen", type: "environmental", reaction: "Sneezing and watery eyes", severity: "mild" }],
    medications: [
      { name: "Calcium with Vitamin D", strength: "500 mg", dosage: "1 tablet after lunch", form: "Tablet", reason: "Bone health", prescribingDoctor: "Dr. Farid Uddin" },
      { name: "Levothyroxine", strength: "50 mcg", dosage: "1 tablet on an empty stomach at 7 AM", form: "Tablet", reason: "Hypothyroidism", prescribingDoctor: "Dr. Shamima Nasrin" },
    ],
    chronicDiseases: [
      { name: "Hypothyroidism", diagnosisDate: "2015-03-10T00:00:00.000Z", managingDoctor: "Dr. Shamima Nasrin", status: "managed" },
      { name: "Osteoarthritis", diagnosisDate: "2018-08-09T00:00:00.000Z", managingDoctor: "Dr. Farid Uddin", status: "active" },
    ],
    emergencyContacts: [
      { name: "Nusrat Rahman", relationship: "Daughter-in-law (Toronto)", phone: "+1 416-555-0142" },
      { name: "Salma Khanom", relationship: "Neighbour (প্রতিবেশী)", phone: "+880 1555-010312", address: "Holding 16, Nayasarak Road, Sylhet" },
    ],
  }, { createdDays: 80, updatedDays: 3 });

  addProfile(family, 3, {
    fullName: "Mohammad Yusuf Ali",
    preferredName: "Chacha",
    dateOfBirth: "1945-01-30T00:00:00.000Z",
    gender: "male",
    bloodGroup: "A+",
    address: "Village: Purbo Para, Savar, Dhaka",
    district: "Dhaka",
    division: "Dhaka",
    familyRelationship: "Uncle",
    careNotes: "Moved in with his son in Malaysia; profile kept for records.",
  }, {
    emergencyContacts: [{ name: "Jamal Ali", relationship: "Son", phone: "+60 3-5550 0188" }],
  }, { createdDays: 85, archived: true, updatedDays: 20 });

  const otherProfiles = [
    addProfile(otherFamilies[0], 4, { fullName: "Hasina Banu", preferredName: "Ma", dateOfBirth: "1950-07-02T00:00:00.000Z", gender: "female", bloodGroup: "A+", address: "Flat 4B, Tajmahal Road, Mohammadpur, Dhaka", district: "Dhaka", division: "Dhaka", familyRelationship: "Mother" }, { emergencyContacts: [{ name: "Tanvir Ahmed", relationship: "Son (London)", phone: "+44 20 7946 0155" }] }, { createdDays: 130 }),
    addProfile(otherFamilies[1], 5, { fullName: "Shamsul Alam Chowdhury", dateOfBirth: "1946-12-19T00:00:00.000Z", gender: "male", bloodGroup: "AB+", address: "House 8, Block C, Lalmatia, Dhaka 1207", district: "Dhaka", division: "Dhaka", familyRelationship: "Father" }, { emergencyContacts: [{ name: "Sadia Chowdhury", relationship: "Daughter (Dubai)", phone: "+971 4 555 0164" }] }, { createdDays: 110 }),
    addProfile(otherFamilies[2], 6, { fullName: "Jahanara Khatun", dateOfBirth: "1952-04-08T00:00:00.000Z", gender: "female", address: "Road 3, Nasirabad Housing Society, Chattogram", district: "Chattogram", division: "Chattogram", familyRelationship: "Mother" }, { emergencyContacts: [{ name: "Mahmudul Hasan", relationship: "Son (New York)", phone: "+1 212-555-0171" }] }, { createdDays: 80 }),
    addProfile(otherFamilies[3], 7, { fullName: "Golam Kabir", dateOfBirth: "1944-10-22T00:00:00.000Z", gender: "male", address: "Sonadanga Residential Area, Khulna", district: "Khulna", division: "Khulna", familyRelationship: "Father" }, { emergencyContacts: [{ name: "Farzana Kabir", relationship: "Daughter (Sydney)", phone: "+61 2 5550 0133" }] }, { createdDays: 60 }),
    addProfile(otherFamilies[4], 8, { fullName: "Amena Khatun", dateOfBirth: "1949-02-14T00:00:00.000Z", gender: "female", address: "Uposhohor Block D, Sylhet", district: "Sylhet", division: "Sylhet", familyRelationship: "Mother" }, { emergencyContacts: [{ name: "Rezaul Karim", relationship: "Son (Riyadh)", phone: "+966 11 555 0120" }] }, { createdDays: 48 }),
    addProfile(otherFamilies[5], 9, { fullName: "Nurul Haque", dateOfBirth: "1951-06-05T00:00:00.000Z", gender: "male", address: "Sector 7, Uttara, Dhaka", district: "Dhaka", division: "Dhaka", familyRelationship: "Father" }, { emergencyContacts: [{ name: "Shirin Akhter", relationship: "Daughter (Kuala Lumpur)", phone: "+60 3-5550 0147" }] }, { createdDays: 30 }),
  ];

  // ──────────────────────────── Bookings ────────────────────────────

  function slotsFor(caregiver, weekdays) {
    return caregiver.profile.availability
      .filter((slot) => weekdays.includes(slot.day))
      .map((slot) => ({ weekday: slot.day, startTime: slot.startTime, endTime: slot.endTime }));
  }

  /**
   * Finds the closest day offset, moving in `step` direction, on which the caregiver works and,
   * when `allowedK` is given, which falls on one of those days of the demo week (so a booking
   * never lands on a date the same family or caregiver already has taken).
   */
  function availableOffset(caregiver, fromOffset, step = 1, allowedK = null) {
    const days = new Set(caregiver.profile.availability.map((slot) => slot.day));
    let offset = fromOffset;
    for (let attempts = 0; attempts < 21; attempts += 1) {
      if (days.has(weekdayOfOffset(offset)) && (!allowedK || allowedK.includes(kOf(offset)))) return offset;
      offset += step;
    }
    return fromOffset;
  }

  function addBooking(input) {
    const { caregiver, owner, profile, bookingType, serviceType, status } = input;
    let startOffset = input.startOffset;
    let endOffset = input.endOffset ?? input.startOffset;
    let weekdays = input.weekdays;

    if (bookingType === "one-time") {
      startOffset = availableOffset(caregiver, startOffset, startOffset < 0 ? -1 : 1, input.allowedK || null);
      endOffset = startOffset;
      weekdays = [weekdayOfOffset(startOffset)];
    }

    const slots = slotsFor(caregiver, weekdays);
    const slotByDay = new Map(slots.map((slot) => [slot.weekday, slot.startTime + "-" + slot.endTime]));
    const occurrences = [];
    for (let offset = startOffset; offset <= endOffset; offset += 1) {
      const timeSlot = slotByDay.get(weekdayOfOffset(offset));
      if (timeSlot) occurrences.push({ date: utcDay(offset), timeSlot, offset });
    }

    const createdDaysAgo = input.createdDaysAgo ?? Math.max(1, -startOffset + 3);
    const booking = {
      _id: nextId("booking"),
      familyMemberId: owner._id,
      caregiverId: caregiver.user._id,
      elderlyProfileId: profile._id,
      bookingType,
      serviceType,
      startDate: utcDay(startOffset),
      endDate: utcDay(endOffset),
      timeSlot: occurrences[0]?.timeSlot || "09:00-13:00",
      slots,
      occurrences: occurrences.map(({ date, timeSlot }) => ({ date, timeSlot })),
      status,
      statusReason: input.statusReason || "",
      reviewedAt: status === "pending" ? null : ago({ days: Math.max(0, createdDaysAgo - 1), hours: 5 }),
      cancelledAt: status === "cancelled" ? ago({ days: Math.max(0, createdDaysAgo - 2) }) : null,
      completedAt: status === "completed" ? at(endOffset, 18, 30) : null,
      schemaVersion: 2,
      migrationStatus: "current",
      createdAt: ago({ days: createdDaysAgo, hours: 2 }),
      updatedAt: status === "completed" ? at(endOffset, 18, 30) : ago({ days: Math.max(0, createdDaysAgo - 1), hours: 5 }),
    };
    db.bookings.push(booking);

    if (["accepted", "confirmed", "completed"].includes(status)) {
      db.careAssignments.push({
        _id: nextId("assignment"),
        elderlyProfileId: profile._id,
        caregiverUserId: caregiver.user._id,
        sourceBookingId: booking._id,
        assignmentType: bookingType,
        startsAt: booking.startDate,
        endsAt: booking.endDate,
        status: status === "completed" ? "completed" : "scheduled",
        createdAt: booking.createdAt,
        updatedAt: booking.updatedAt,
      });
    }

    return { booking, occurrences, assignment: db.careAssignments.find((entry) => entry.sourceBookingId === booking._id) || null };
  }

  const REVIEW_FEEDBACK = {
    5: [
      "Arrived on time every visit and sent a clear update after each one. My mother looks forward to her days.",
      "Very respectful and patient. She noticed the swelling in his feet and told us the same evening.",
      "Exactly the kind of calm, careful person we hoped for. খুব ভালো লেগেছে — we are very happy.",
      "Handled the clinic visit from start to finish and kept the prescriptions organised.",
    ],
    4: [
      "Kind and dependable. Updates were sometimes brief, but care itself was excellent.",
      "Good with medicines and meals. Arrived ten minutes late once and informed us in advance.",
      "My father was comfortable with him from the first day. Would book again.",
    ],
    3: [
      "Care was fine, but the visit notes could be more detailed for those of us living abroad.",
      "Polite and capable, though we had to remind about the blood sugar log twice.",
    ],
    2: ["Arrived late on two of the visits and left before the agreed time once."],
  };

  function addReview(booking, rating, options = {}) {
    const review = {
      _id: nextId("review"),
      bookingId: booking._id,
      caregiverId: booking.caregiverId,
      familyMemberId: booking.familyMemberId,
      elderlyProfileId: booking.elderlyProfileId,
      rating,
      feedback: options.feedback ?? pick(REVIEW_FEEDBACK[rating]),
      moderationStatus: options.hidden ? "hidden" : "published",
      createdAt: new Date(new Date(booking.completedAt).getTime() + (4 + Math.floor(random() * 30)) * 3600000).toISOString(),
    };
    if (new Date(review.createdAt) > now) review.createdAt = ago({ hours: 3 });
    review.updatedAt = review.createdAt;
    db.caregiverReviews.push(review);
    return review;
  }

  // The main family's bookings: one in every status. The two regular schedules take the
  // family's days ABBA_K and AMMA_K; one-off visits sit on FREE_K or before the schedules began,
  // because the backend allows one booking per family per date.
  const longTermDhaka = addBooking({ caregiver: caregivers.shahana, owner: family, profile: abba, bookingType: "long-term", serviceType: "personal-care", startOffset: -22, endOffset: 40, weekdays: dayK(...ABBA_K), status: "accepted", createdDaysAgo: 26 });
  const scheduledSylhet = addBooking({ caregiver: caregivers.sumaiya, owner: family, profile: amma, bookingType: "scheduled", serviceType: "companionship", startOffset: -19, endOffset: 30, weekdays: dayK(...AMMA_K), status: "accepted", createdDaysAgo: 23 });
  addBooking({ caregiver: caregivers.farhana, owner: family, profile: abba, bookingType: "one-time", serviceType: "companionship", startOffset: 11, allowedK: FREE_K, status: "pending", createdDaysAgo: 0 });
  const completedRafiqul = addBooking({ caregiver: caregivers.rafiqul, owner: family, profile: abba, bookingType: "one-time", serviceType: "medical-support", startOffset: -8, allowedK: FREE_K, status: "completed", createdDaysAgo: 13 });
  const completedTahmina = addBooking({ caregiver: caregivers.tahmina, owner: family, profile: amma, bookingType: "one-time", serviceType: "companionship", startOffset: -24, status: "completed", createdDaysAgo: 32 });
  addBooking({ caregiver: caregivers.nasrin, owner: family, profile: abba, bookingType: "scheduled", serviceType: "medical-support", startOffset: 8, endOffset: 29, weekdays: ["monday", "wednesday"], status: "cancelled", statusReason: "His cardiologist moved the follow-up, so we no longer need afternoon cover.", createdDaysAgo: 6 });
  addBooking({ caregiver: caregivers.jahangir, owner: family, profile: amma, bookingType: "one-time", serviceType: "personal-care", startOffset: -6, status: "declined", statusReason: "Sylhet is outside my travel area. I can only cover Chattogram city.", createdDaysAgo: 10 });
  // Completed and not yet rated: the family can rate it from Visits or from "Needs you".
  addBooking({ caregiver: caregivers.shahana, owner: family, profile: abba, bookingType: "one-time", serviceType: "medical-support", startOffset: -32, status: "completed", createdDaysAgo: 37 });

  addReview(completedRafiqul.booking, 5, { feedback: "Rafiqul bhai handled my father's physiotherapy session very carefully and explained every exercise to us on a video call." });
  addReview(completedTahmina.booking, 2, { feedback: "Arrived almost an hour late and left before the agreed time. My mother-in-law was alone during lunch." });
  db.caregiverComplaints.push({
    _id: nextId("complaint"),
    bookingId: completedTahmina.booking._id,
    caregiverId: caregivers.tahmina.user._id,
    familyMemberId: family._id,
    elderlyProfileId: amma._id,
    category: "attendance",
    description: "The caregiver arrived about fifty minutes late without calling and left twenty minutes early. My mother-in-law had to manage her lunch medicine alone.",
    status: "under-review",
    adminResponse: "We have contacted the caregiver for her account of the visit and will update you within two working days.",
    reviewedBy: admin._id,
    resolvedAt: null,
    createdAt: ago({ days: 23, hours: 4 }),
    updatedAt: ago({ days: 21 }),
  });

  // The caregiver persona's work for other families, covering every booking status. Shahana
  // sees three people besides Abdul Karim Rahman, all in Dhaka with distinct names and areas:
  // Shamsul Alam Chowdhury (Lalmatia; a regular afternoon schedule later in the week, plus an
  // earlier block she has not marked completed), Hasina Banu (Mohammadpur; a new request) and
  // Nurul Haque (Uttara; a request she declined).
  const pendingForShahana = addBooking({ caregiver: caregivers.shahana, owner: otherFamilies[0], profile: otherProfiles[0], bookingType: "one-time", serviceType: "companionship", startOffset: 8, allowedK: [1], status: "pending", createdDaysAgo: 0 });
  // An earlier block of visits she has not marked completed yet ("Mark completed" on Bookings).
  addBooking({ caregiver: caregivers.shahana, owner: otherFamilies[1], profile: otherProfiles[1], bookingType: "scheduled", serviceType: "personal-care", startOffset: -27, endOffset: -15, weekdays: dayK(...SHAMSUL_K), status: "accepted", createdDaysAgo: 31 });
  const shamsulOngoing = addBooking({ caregiver: caregivers.shahana, owner: otherFamilies[1], profile: otherProfiles[1], bookingType: "scheduled", serviceType: "personal-care", startOffset: -12, endOffset: 16, weekdays: dayK(...SHAMSUL_K), status: "accepted", createdDaysAgo: 14 });
  addBooking({ caregiver: caregivers.shahana, owner: otherFamilies[5], profile: otherProfiles[5], bookingType: "one-time", serviceType: "medical-support", startOffset: 7, status: "declined", statusReason: "Uttara is too far to reach in time from my morning visit in Dhanmondi.", createdDaysAgo: 5 });
  addBooking({ caregiver: caregivers.shahana, owner: otherFamilies[0], profile: otherProfiles[0], bookingType: "one-time", serviceType: "personal-care", startOffset: 11, allowedK: [4], status: "cancelled", statusReason: "A relative is visiting that day, so the visit is no longer needed.", createdDaysAgo: 3 });
  const completedForTanvir = addBooking({ caregiver: caregivers.shahana, owner: otherFamilies[0], profile: otherProfiles[0], bookingType: "one-time", serviceType: "medical-support", startOffset: -6, allowedK: [1, 4], status: "completed", createdDaysAgo: 10 });
  addReview(completedForTanvir.booking, 5, { feedback: "Shahana apa checked my mother's pressure twice, sorted the weekly pill box, and sent photos of the readings. Excellent care." });

  // Historical completed visits give every caregiver a believable rating and the admin lists real volume.
  // Each caregiver's past families live in the caregiver's own city; Shahana's are the two Dhaka
  // families she already knows, on days that never clash with her regular visits.
  const SERVICE_TYPES = ["companionship", "personal-care", "medical-support"];
  const familiesByCity = { Dhaka: [0, 1, 5], Chattogram: [2], Khulna: [3], Sylhet: [4] };
  const history = [
    [caregivers.shahana, [5, 5, 4, 5, 4]],
    [caregivers.farhana, [5, 4, 4, 5]],
    [caregivers.rafiqul, [5, 5, 5, 4, 5, 3]],
    [caregivers.sumaiya, [4, 5, 4]],
    [caregivers.tahmina, [4, 3]],
    [caregivers.jahangir, [5, 5, 4, 5, 5, 5, 4]],
    [caregivers.nasrin, [5, 4, 5, 3, 4]],
    [caregivers.kamrul, [4, 4]],
  ];
  let historyIndex = 0;
  for (const [caregiver, ratings] of history) {
    const isShahana = caregiver === caregivers.shahana;
    const city = caregiver.profile.serviceArea.split("— ").pop();
    const pool = isShahana ? [0, 1] : familiesByCity[city] || [0];
    ratings.forEach((rating, index) => {
      const ownerIndex = pool[index % pool.length];
      const supported = caregiver.profile.supportedServiceTypes;
      const result = addBooking({
        caregiver,
        owner: otherFamilies[ownerIndex],
        profile: otherProfiles[ownerIndex],
        bookingType: "one-time",
        serviceType: supported[historyIndex % supported.length] || SERVICE_TYPES[0],
        startOffset: -(12 + ((historyIndex * 7) % 75)),
        allowedK: isShahana ? [1, 4] : null,
        status: "completed",
      });
      addReview(result.booking, rating, { hidden: historyIndex === 11 });
      historyIndex += 1;
    });
  }
  // A few open requests from other families so admin lists show every status.
  addBooking({ caregiver: caregivers.rafiqul, owner: otherFamilies[5], profile: otherProfiles[5], bookingType: "scheduled", serviceType: "medical-support", startOffset: 2, endOffset: 23, weekdays: ["sunday", "tuesday", "thursday"], status: "pending", createdDaysAgo: 0 });
  addBooking({ caregiver: caregivers.jahangir, owner: otherFamilies[2], profile: otherProfiles[2], bookingType: "long-term", serviceType: "personal-care", startOffset: -40, endOffset: 80, weekdays: ["saturday", "sunday", "monday"], status: "accepted", createdDaysAgo: 45 });
  addBooking({ caregiver: caregivers.kamrul, owner: otherFamilies[3], profile: otherProfiles[3], bookingType: "scheduled", serviceType: "personal-care", startOffset: -5, endOffset: 20, weekdays: ["sunday", "wednesday"], status: "accepted", createdDaysAgo: 8 });
  addBooking({ caregiver: caregivers.tahmina, owner: otherFamilies[4], profile: otherProfiles[4], bookingType: "one-time", serviceType: "companionship", startOffset: 6, status: "cancelled", statusReason: "Travel plans changed.", createdDaysAgo: 2 });

  const kamrulVisit = db.bookings.find((entry) => entry.caregiverId === caregivers.kamrul.user._id && entry.status === "completed");
  const nasrinVisit = db.bookings.find((entry) => entry.caregiverId === caregivers.nasrin.user._id && entry.status === "completed");
  db.caregiverComplaints.push(
    {
      _id: nextId("complaint"),
      bookingId: kamrulVisit._id,
      caregiverId: caregivers.kamrul.user._id,
      familyMemberId: kamrulVisit.familyMemberId,
      elderlyProfileId: kamrulVisit.elderlyProfileId,
      category: "communication",
      description: "We did not receive any update after the visit and could not reach the caregiver by phone until the next morning.",
      status: "open",
      adminResponse: "",
      reviewedBy: null,
      resolvedAt: null,
      createdAt: ago({ days: 1, hours: 6 }),
      updatedAt: ago({ days: 1, hours: 6 }),
    },
    {
      _id: nextId("complaint"),
      bookingId: nasrinVisit._id,
      caregiverId: caregivers.nasrin.user._id,
      familyMemberId: nasrinVisit.familyMemberId,
      elderlyProfileId: nasrinVisit.elderlyProfileId,
      category: "payment",
      description: "The caregiver asked my father for an extra transport fee in cash that was not part of the agreed booking.",
      status: "resolved",
      adminResponse: "We confirmed the request with both sides. The caregiver has refunded the amount and was reminded that all fees are agreed through the booking only.",
      reviewedBy: admin._id,
      resolvedAt: ago({ days: 15 }),
      createdAt: ago({ days: 19 }),
      updatedAt: ago({ days: 15 }),
    },
  );

  // ─────────────────────── Wellness reports ───────────────────────

  function addReport(assignment, booking, occurrence, values, status = "submitted", fixedId = null) {
    const [start, end] = occurrence.timeSlot.split("-");
    const [startHour, startMinute] = start.split(":").map(Number);
    const [endHour, endMinute] = end.split(":").map(Number);
    const report = {
      _id: fixedId || nextId("report"),
      elderlyProfileId: booking.elderlyProfileId,
      caregiverUserId: booking.caregiverId,
      careAssignmentId: assignment._id,
      visitDate: occurrence.date,
      checkInAt: at(occurrence.offset, startHour, startMinute + 4),
      checkOutAt: status === "submitted" ? at(occurrence.offset, endHour, endMinute + 6) : null,
      mood: null,
      mealStatus: null,
      mealNotes: "",
      medicineIntakeStatus: null,
      medicineNotes: "",
      vitals: { systolic: null, diastolic: null, bloodSugar: null, bloodSugarContext: "unknown", weightKg: null, measuredAt: null },
      exerciseDurationMinutes: null,
      observations: "",
      caregiverNotes: "",
      nextVisitDate: null,
      ...values,
      status,
      submittedAt: status === "submitted" ? at(occurrence.offset, endHour, endMinute + 20) : null,
      createdAt: at(occurrence.offset, startHour, startMinute + 5),
      updatedAt: at(occurrence.offset, endHour, endMinute + 20),
    };
    if (report.vitals.systolic || report.vitals.bloodSugar || report.vitals.weightKg) {
      report.vitals.measuredAt = at(occurrence.offset, startHour, startMinute + 25);
    }
    db.wellnessReports.push(report);
    return report;
  }

  const ABBA_VISITS = [
    { systolic: 132, diastolic: 84, sugar: 128, weight: 69.4, mood: "good", meal: "full", medicine: "all-taken", walk: 20, note: "Read the newspaper together and walked two rounds on the rooftop. No dizziness." },
    { systolic: 136, diastolic: 86, sugar: 134, weight: 69.3, mood: "good", meal: "full", medicine: "all-taken", walk: 25, note: "Good appetite at breakfast. Asked for less salt in the dal himself." },
    { systolic: 141, diastolic: 88, sugar: 142, weight: 69.1, mood: "okay", meal: "partial", medicine: "all-taken", walk: 15, note: "Slept poorly because of load-shedding. Slightly tired, pressure a little higher than usual." },
    { systolic: 138, diastolic: 87, sugar: 151, weight: 69.0, mood: "good", meal: "full", medicine: "partially-taken", walk: 20, note: "Night-time Atorvastatin was missed yesterday; reminded him and set the pill box for the week.", medicineNote: "Missed last night's Atorvastatin." },
    { systolic: 146, diastolic: 92, sugar: 168, weight: 68.8, mood: "okay", meal: "partial", medicine: "all-taken", walk: 10, note: "Complained of a mild headache in the morning. Rested after medication; headache eased by noon." },
    { systolic: 149, diastolic: 93, sugar: 186, weight: 68.6, mood: "low", meal: "partial", medicine: "missed", walk: 0, note: "Had sweets at a relative's milad yesterday. Sugar is high and he skipped the morning Metformin before I arrived.", medicineNote: "Morning Metformin taken late at 10:40 AM after reminder." },
    { systolic: 152, diastolic: 94, sugar: 192, weight: 68.5, mood: "okay", meal: "full", medicine: "all-taken", walk: 15, note: "Pressure still elevated on two readings ten minutes apart. Suggested the family bring forward the cardiology follow-up." },
    { systolic: 144, diastolic: 90, sugar: 164, weight: 68.4, mood: "good", meal: "full", medicine: "all-taken", walk: 20, note: "Feeling better after reducing salt and sweets. Walked to the mosque for Zuhr with support." },
    { systolic: 139, diastolic: 88, sugar: 149, weight: 68.3, mood: "good", meal: "full", medicine: "all-taken", walk: 25, note: "Bright mood today — talked about his school years. আজ শরীর ভালো, হাঁটাহাঁটি করেছেন।" },
    { systolic: 142, diastolic: 89, sugar: 156, weight: 68.2, mood: "excellent", meal: "full", medicine: "all-taken", walk: 30, note: "Very cheerful after a long video call with his granddaughter. Completed the full walk without resting." },
  ];

  const abbaPast = longTermDhaka.occurrences.filter((occurrence) => occurrence.offset < 0);
  const abbaReports = [];
  abbaPast.forEach((occurrence, index) => {
    const visit = ABBA_VISITS[(ABBA_VISITS.length - abbaPast.length + index + ABBA_VISITS.length * 4) % ABBA_VISITS.length];
    abbaReports.push(addReport(longTermDhaka.assignment, longTermDhaka.booking, occurrence, {
      mood: visit.mood,
      mealStatus: visit.meal,
      mealNotes: visit.meal === "partial" ? "Ate about half of the rice; finished the vegetables and dal." : "Finished breakfast: ruti, vegetables, one boiled egg.",
      medicineIntakeStatus: visit.medicine,
      medicineNotes: visit.medicineNote || "",
      vitals: { systolic: visit.systolic, diastolic: visit.diastolic, bloodSugar: visit.sugar, bloodSugarContext: index % 2 === 0 ? "fasting" : "after-meal", weightKg: visit.weight, measuredAt: null },
      exerciseDurationMinutes: visit.walk,
      observations: visit.note,
      caregiverNotes: index % 3 === 0 ? "Refilled the weekly pill organiser and checked the stock of test strips." : "",
      nextVisitDate: null,
    }));
  });

  // Today's visit has no report yet: writing it is part of the demo (docs/demo-script.md).

  const AMMA_VISITS = [
    { systolic: 124, diastolic: 78, weight: 58.2, mood: "good", meal: "full", medicine: "all-taken", walk: 15, note: "Watered the rooftop plants together. Knee pain mild; wore the brace during the walk." },
    { systolic: 126, diastolic: 80, weight: 58.1, mood: "okay", meal: "full", medicine: "all-taken", walk: 10, note: "A little quiet today — misses her grandchildren. Called her sister after lunch." },
    { systolic: 122, diastolic: 76, weight: 58.0, mood: "low", meal: "partial", medicine: "all-taken", walk: 5, note: "Rainy day, knee pain worse. Did seated exercises only. Ate less than usual at lunch." },
    { systolic: 128, diastolic: 82, weight: 57.8, mood: "low", meal: "partial", medicine: "partially-taken", walk: 0, note: "Did not feel like talking much. Skipped the calcium tablet after lunch; took it at 4 PM after reminder.", medicineNote: "Calcium tablet delayed." },
    { systolic: 125, diastolic: 79, weight: 57.9, mood: "okay", meal: "full", medicine: "all-taken", walk: 10, note: "Better mood after a visit from the neighbour. Cooked a small fish curry together." },
    { systolic: 123, diastolic: 78, weight: 57.9, mood: "good", meal: "full", medicine: "all-taken", walk: 15, note: "আজ মন ভালো। Physiotherapy exercises completed and she walked to the gate and back twice." },
  ];
  const ammaPast = scheduledSylhet.occurrences.filter((occurrence) => occurrence.offset < 0);
  const ammaReports = [];
  ammaPast.forEach((occurrence, index) => {
    const visit = AMMA_VISITS[(AMMA_VISITS.length - ammaPast.length + index + AMMA_VISITS.length * 4) % AMMA_VISITS.length];
    ammaReports.push(addReport(scheduledSylhet.assignment, scheduledSylhet.booking, occurrence, {
      mood: visit.mood,
      mealStatus: visit.meal,
      mealNotes: visit.meal === "partial" ? "Had soup and a little rice only." : "Soft rice, fish curry, and vegetables.",
      medicineIntakeStatus: visit.medicine,
      medicineNotes: visit.medicineNote || "",
      vitals: { systolic: visit.systolic, diastolic: visit.diastolic, bloodSugar: null, bloodSugarContext: "unknown", weightKg: visit.weight, measuredAt: null },
      exerciseDurationMinutes: visit.walk,
      observations: visit.note,
      caregiverNotes: "",
    }));
  });

  // Reports the caregiver persona filed for Shamsul Alam Chowdhury; yesterday's is still a draft.
  const otherFamilyVisits = shamsulOngoing.occurrences.filter((occurrence) => occurrence.offset < 0).slice(-3);
  otherFamilyVisits.forEach((occurrence, index) => {
    const isDraft = index === otherFamilyVisits.length - 1;
    addReport(shamsulOngoing.assignment, shamsulOngoing.booking, occurrence, {
      mood: "good",
      mealStatus: "full",
      mealNotes: "Ate well.",
      medicineIntakeStatus: isDraft ? null : "all-taken",
      vitals: { systolic: 128 + Math.floor(random() * 8), diastolic: 80 + Math.floor(random() * 5), bloodSugar: 112 + Math.floor(random() * 16), bloodSugarContext: "fasting", weightKg: 72.4, measuredAt: null },
      exerciseDurationMinutes: 20,
      observations: isDraft ? "" : "Stable and comfortable. Helped with his bath and a short walk along the corridor.",
    }, isDraft ? "draft" : "submitted", isDraft ? SAMPLE_IDS.draftReport : null);
  });

  // ───────────────────── Wellness alerts and insights ─────────────────────

  function addAlert(profile, input) {
    const alert = {
      _id: nextId("alert"),
      elderlyProfileId: profile._id,
      sourceReportIds: input.reports.map((report) => report._id),
      category: input.category,
      severity: input.severity,
      title: input.title,
      message: input.message,
      detectedValues: input.detectedValues || {},
      triggeredRules: input.triggeredRules || [],
      dedupeKey: profile._id + ":" + (input.triggeredRules?.[0] || input.category) + ":" + input.reports.map((report) => report._id).join(","),
      status: input.status || "active",
      acknowledgedBy: input.status && input.status !== "active" ? family._id : null,
      acknowledgedAt: input.status && input.status !== "active" ? ago({ days: input.daysAgo - 0.5 }) : null,
      resolvedBy: input.status === "resolved" ? family._id : null,
      resolvedAt: input.status === "resolved" ? ago({ days: Math.max(0, input.daysAgo - 2) }) : null,
      resolutionNote: input.resolutionNote || "",
      createdAt: ago({ days: input.daysAgo }),
      updatedAt: ago({ days: Math.max(0, input.daysAgo - 1) }),
    };
    db.wellnessAlerts.push(alert);
    return alert;
  }

  const highPressure = abbaReports.filter((report) => report.vitals.systolic >= 140).slice(-4);
  const highSugar = abbaReports.filter((report) => report.vitals.bloodSugar >= 180).slice(-3);
  const missedMedicine = abbaReports.filter((report) => ["missed", "partially-taken"].includes(report.medicineIntakeStatus));

  if (highPressure.length) {
    addAlert(abba, {
      reports: highPressure,
      category: "blood_pressure",
      severity: "high",
      title: "Repeated elevated blood-pressure readings",
      message: "Multiple recent reports contain elevated blood-pressure readings.",
      detectedValues: { unit: "mmHg", readings: highPressure.map((report) => ({ reportId: report._id, visitDate: report.visitDate, systolic: report.vitals.systolic, diastolic: report.vitals.diastolic })) },
      triggeredRules: ["repeated-high-blood-pressure"],
      daysAgo: 2,
    });
  }
  if (highSugar.length) {
    addAlert(abba, {
      reports: highSugar,
      category: "blood_sugar",
      severity: "medium",
      title: "Repeated elevated blood-sugar readings",
      message: "Multiple recent reports contain elevated blood-sugar readings.",
      detectedValues: { unit: "mg/dL", readings: highSugar.map((report) => ({ reportId: report._id, visitDate: report.visitDate, bloodSugar: report.vitals.bloodSugar })) },
      triggeredRules: ["repeated-high-blood-sugar"],
      status: "acknowledged",
      daysAgo: 6,
    });
  }
  if (missedMedicine.length) {
    addAlert(abba, {
      reports: missedMedicine.slice(-2),
      category: "medicine",
      severity: "medium",
      title: "Repeated missed or partial medicine intake",
      message: "More than one recent report recorded missed or partially taken medicine.",
      detectedValues: { count: missedMedicine.length },
      triggeredRules: ["repeated-missed-medicine"],
      status: "resolved",
      resolutionNote: "Spoke with my father on a video call; Shahana now prepares a weekly pill organiser and we set a phone alarm for the night dose.",
      daysAgo: 11,
    });
  }
  if (abbaReports.length >= 2) {
    addAlert(abba, {
      reports: [abbaReports[0], abbaReports.at(-1)],
      category: "weight",
      severity: "low",
      title: "Gradual recent weight change",
      message: "Recorded weight has moved steadily in one direction across recent visits.",
      detectedValues: { unit: "kg", oldest: { weightKg: abbaReports[0].vitals.weightKg }, latest: { weightKg: abbaReports.at(-1).vitals.weightKg }, changePercent: -1.7 },
      triggeredRules: ["weight-change"],
      status: "acknowledged",
      daysAgo: 4,
    });
  }
  const lowMood = ammaReports.filter((report) => report.mood === "low");
  if (lowMood.length) {
    addAlert(amma, {
      reports: lowMood,
      category: "mood",
      severity: "medium",
      title: "Repeated low mood",
      message: "More than one recent report recorded a low mood.",
      detectedValues: { count: lowMood.length },
      triggeredRules: ["repeated-low-mood"],
      status: "acknowledged",
      daysAgo: 5,
    });
  }

  function addInsight(profile, reports, text) {
    if (!reports.length) return;
    db.wellnessInsights.push({
      _id: nextId("insight"),
      elderlyProfileId: profile._id,
      reportIds: reports.map((report) => report._id),
      reportSignature: reports.map((report) => report._id).join(","),
      periodStart: reports[0].visitDate,
      periodEnd: reports.at(-1).visitDate,
      summary: text.summary,
      highlights: text.highlights,
      recommendedFollowUp: text.recommendedFollowUp,
      generatedBy: "gemini",
      generatedAt: ago({ days: 1, hours: 2 }),
      createdAt: ago({ days: 1, hours: 2 }),
      updatedAt: ago({ days: 1, hours: 2 }),
    });
  }

  addInsight(abba, abbaReports, {
    summary: "Across the last three weeks Abdul Karim has stayed active and in good spirits, with regular walks and full meals on most visits. Blood pressure climbed above 140/90 on several consecutive visits and fasting sugar peaked after a family gathering, before both began to settle again. One night-time dose and one morning dose of medicine were missed during the period.",
    highlights: [
      "Blood pressure was above 140/90 on four recent visits, peaking at 152/94.",
      "Blood sugar rose to 186–192 mg/dL after sweets at a family event, then eased to the 150s.",
      "Two visits recorded missed or late medicine; a weekly pill organiser is now in use.",
      "Mood and walking time improved again over the last three visits.",
    ],
    recommendedFollowUp: "Share the pressure log with the cardiologist at the upcoming follow-up and ask whether the Amlodipine dose needs review. Keep the reduced-salt meals and the night-dose phone alarm in place.",
  });
  addInsight(amma, ammaReports, {
    summary: "Rokeya Begum's vitals have been steady, with blood pressure consistently near 125/80 and stable weight. Mood dipped on two rainy days when knee pain limited her walking, and she ate less at lunch on those visits. Mood and activity recovered once visitors came and the weather cleared.",
    highlights: [
      "Blood pressure stable between 122/76 and 128/82.",
      "Low mood recorded on two consecutive visits alongside increased knee pain.",
      "One delayed calcium tablet; all other medicines taken on time.",
    ],
    recommendedFollowUp: "Consider a short daily phone or video call on days without a caregiver visit, and ask the physiotherapist about indoor exercises for rainy days.",
  });

  // ─────────────────────────── Care tasks ───────────────────────────

  function addTask(owner, profile, caregiver, bookingRecord, input) {
    const hour = input.hour ?? VISIT.hour;
    const task = {
      _id: nextId("task"),
      elderlyProfileId: profile._id,
      familyUserId: owner._id,
      caregiverUserId: caregiver.user._id,
      bookingId: bookingRecord._id,
      visitDate: at(input.offset, hour, 0),
      title: input.title,
      instructions: input.instructions || "",
      priority: input.priority || "medium",
      status: input.status || "pending",
      skipReason: input.skipReason || "",
      completedAt: input.status === "completed" ? at(input.offset, hour + 2, 20) : null,
      skippedAt: input.status === "skipped" ? at(input.offset, hour + 2, 40) : null,
      lastUpdatedBy: input.status && input.status !== "pending" ? "caregiver" : "family",
      notes: input.notes || "",
      createdAt: ago({ days: Math.max(1, -input.offset + 2), hours: 6 }),
      updatedAt: input.status && input.status !== "pending" ? at(input.offset, hour + 2, 40) : ago({ days: Math.max(1, -input.offset + 2), hours: 6 }),
    };
    db.careTasks.push(task);
    return task;
  }

  const abbaNext = (longTermDhaka.occurrences.find((occurrence) => occurrence.offset >= 0) || { offset: 0 }).offset;
  const abbaLast = (abbaPast.at(-1) || { offset: -2 }).offset;
  const abbaEarlier = (abbaPast.at(-2) || { offset: -4 }).offset;
  addTask(family, abba, caregivers.shahana, longTermDhaka.booking, { offset: abbaNext, title: "Check blood pressure before and after his walk", instructions: "Take two readings ten minutes apart. If the top number is above 150, call me on WhatsApp straight away.", priority: "high" });
  addTask(family, abba, caregivers.shahana, longTermDhaka.booking, { offset: abbaNext, title: "Refill the weekly pill organiser", instructions: "Amlodipine (morning), Metformin (breakfast and dinner), Atorvastatin (night). Extra strips are in the bedside drawer.", priority: "high" });
  addTask(family, abba, caregivers.shahana, longTermDhaka.booking, { offset: abbaNext, title: "Prepare a low-salt lunch", instructions: "ভাত, পাতলা ডাল, সবজি এবং ছোট মাছ — no pickles and no extra salt at the table.", priority: "medium" });
  addTask(family, abba, caregivers.shahana, longTermDhaka.booking, { offset: abbaNext, title: "Read the newspaper together", instructions: "He enjoys the sports page and the editorial. Large-print glasses are on the study table.", priority: "low" });
  addTask(family, abba, caregivers.shahana, longTermDhaka.booking, { offset: abbaLast, title: "Fasting blood sugar check", instructions: "Use the glucometer in the dining cabinet and note the reading in the report.", priority: "high", status: "completed", notes: "Reading recorded in today's wellness report." });
  addTask(family, abba, caregivers.shahana, longTermDhaka.booking, { offset: abbaLast, title: "Walk to the mosque for Zuhr", instructions: "Stay beside him on the stairs and carry his walking stick.", priority: "medium", status: "completed" });
  addTask(family, abba, caregivers.shahana, longTermDhaka.booking, { offset: abbaLast, title: "Collect the lab report from the diagnostic centre", instructions: "Receipt is in the blue folder.", priority: "medium", status: "skipped", skipReason: "The centre said the report will be ready tomorrow after 5 PM." });
  addTask(family, abba, caregivers.shahana, longTermDhaka.booking, { offset: abbaEarlier, title: "Trim fingernails and check feet for swelling", priority: "low", status: "completed", notes: "No swelling. Small dry patch on the left heel — applied moisturiser." });

  const ammaNext = (scheduledSylhet.occurrences.find((occurrence) => occurrence.offset >= 0) || { offset: 1 }).offset;
  const ammaLast = (ammaPast.at(-1) || { offset: -2 }).offset;
  addTask(family, amma, caregivers.sumaiya, scheduledSylhet.booking, { hour: 10, offset: ammaNext, title: "Seated knee exercises (15 minutes)", instructions: "Follow the physiotherapist's printed sheet on the fridge. Stop if pain goes above mild.", priority: "high" });
  addTask(family, amma, caregivers.sumaiya, scheduledSylhet.booking, { hour: 10, offset: ammaNext, title: "Water the rooftop plants together", instructions: "Use the lift, not the stairs. She likes to do the tulsi and chilli plants herself.", priority: "low" });
  addTask(family, amma, caregivers.sumaiya, scheduledSylhet.booking, { hour: 10, offset: ammaNext, title: "Remind about the calcium tablet after lunch", priority: "medium" });
  addTask(family, amma, caregivers.sumaiya, scheduledSylhet.booking, { hour: 10, offset: ammaLast, title: "Video call with the grandchildren at 12:30", instructions: "Tablet is charged and kept beside the sofa.", priority: "medium", status: "completed", notes: "Call lasted twenty minutes. She was very happy afterwards." });
  addTask(family, amma, caregivers.sumaiya, scheduledSylhet.booking, { hour: 10, offset: ammaLast, title: "Change the bed linen", priority: "low", status: "skipped", skipReason: "The housekeeper had already changed it this morning." });

  // Tasks Shamsul Alam Chowdhury's family set for the caregiver persona: yesterday's are done,
  // the next visit (later this week) has two waiting.
  const shamsulNext = (shamsulOngoing.occurrences.find((occurrence) => occurrence.offset >= 0) || { offset: 3 }).offset;
  const shamsulLast = (shamsulOngoing.occurrences.filter((occurrence) => occurrence.offset < 0).at(-1) || { offset: -1 }).offset;
  addTask(otherFamilies[1], otherProfiles[1], caregivers.shahana, shamsulOngoing.booking, { hour: 15, offset: shamsulNext, title: "Help with his bath and a change of clothes", priority: "high" });
  addTask(otherFamilies[1], otherProfiles[1], caregivers.shahana, shamsulOngoing.booking, { hour: 15, offset: shamsulNext, title: "Give the 5 PM medicines", instructions: "The evening strip is in the top kitchen drawer.", priority: "medium" });
  addTask(otherFamilies[1], otherProfiles[1], caregivers.shahana, shamsulOngoing.booking, { hour: 15, offset: shamsulLast, title: "Help with his bath and a change of clothes", priority: "high", status: "completed" });
  addTask(otherFamilies[1], otherProfiles[1], caregivers.shahana, shamsulOngoing.booking, { hour: 15, offset: shamsulLast, title: "Give the 5 PM medicines", priority: "medium", status: "completed" });
  addTask(otherFamilies[1], otherProfiles[1], caregivers.shahana, shamsulOngoing.booking, { hour: 15, offset: shamsulLast, title: "Note his weight in the visit report", instructions: "The scale is under the bed in the guest room.", priority: "low", status: "completed", notes: "72.4 kg, in the report." });

  // ───────────────────────── Visit handovers ─────────────────────────

  function addHandover(owner, profile, caregiver, offset, input) {
    db.visitHandovers.push({
      _id: nextId("handover"),
      elderlyProfileId: profile._id,
      familyUserId: owner._id,
      caregiverUserId: caregiver.user._id,
      visitDate: at(offset, input.hour ?? VISIT.hour, 0),
      type: "final",
      mood: input.mood,
      mealsEaten: input.mealsEaten || "",
      incidents: input.incidents || "",
      summary: input.summary,
      carePlanNotes: input.carePlanNotes || "",
      createdAt: at(offset, (input.hour ?? VISIT.hour) + 4, 15),
      updatedAt: at(offset, (input.hour ?? VISIT.hour) + 4, 15),
    });
  }

  addHandover(family, abba, caregivers.shahana, abbaLast, { mood: "good", mealsEaten: "Full breakfast; half of lunch before I left.", summary: "Pressure 142/89 after the walk, sugar 156 fasting. All morning medicines taken. Walked thirty minutes without resting and was cheerful after the video call.", carePlanNotes: "Lab report can be collected tomorrow after 5 PM — receipt is in the blue folder." });
  addHandover(family, abba, caregivers.shahana, abbaEarlier, { mood: "good", mealsEaten: "Ruti, vegetables, one boiled egg.", summary: "Comfortable visit. Feet checked — no swelling. Pill organiser filled for the week.", carePlanNotes: "Test strips will run out in about ten days." });
  addHandover(family, abba, caregivers.shahana, (abbaPast.at(-4) || { offset: -8 }).offset, { mood: "okay", mealsEaten: "Partial breakfast.", incidents: "Brief dizziness when standing up quickly from the prayer mat; settled after sitting for five minutes.", summary: "Pressure 152/94 on two readings. Advised rest and informed the family the same afternoon.", carePlanNotes: "Please remind him to stand up slowly. Cardiology follow-up recommended." });
  addHandover(family, amma, caregivers.sumaiya, ammaLast, { hour: 10, mood: "good", mealsEaten: "Soft rice with fish curry; fruit in the afternoon.", summary: "Physiotherapy exercises done. Knee pain mild today. Happy after speaking with the grandchildren.", carePlanNotes: "Knee brace strap is wearing out — may need a replacement soon." });
  addHandover(family, amma, caregivers.sumaiya, (ammaPast.at(-3) || { offset: -7 }).offset, { hour: 10, mood: "low", mealsEaten: "Soup and a little rice.", summary: "Quiet and tired on a rainy day. Seated exercises only. Calcium tablet taken late after a reminder.", carePlanNotes: "A phone call from family on rainy days would help her mood." });

  // ───────────────────────── Grocery requests ─────────────────────────

  function addGrocery(input) {
    const history = [{ status: "submitted", changedBy: input.caregiver.user._id, changedByRole: "caregiver", note: "Request submitted for family review.", changedAt: ago({ days: input.daysAgo, hours: 5 }) }];
    let step = 0;
    for (const entry of input.history || []) {
      step += 1;
      history.push({
        status: entry.status,
        changedBy: entry.by === "family" ? family._id : input.caregiver.user._id,
        changedByRole: entry.by,
        note: entry.note || "",
        changedAt: ago({ days: Math.max(0, input.daysAgo - step * (input.stepDays ?? 0.4)), hours: 1 }),
      });
    }
    const last = history.at(-1);
    const reached = (status) => history.find((entry) => entry.status === status);
    const request = {
      _id: nextId("grocery"),
      elderlyProfileId: input.profile._id,
      caregiverUserId: input.caregiver.user._id,
      careAssignmentId: input.assignment._id,
      sourceBookingId: input.assignment.sourceBookingId,
      items: input.items.map(([name, category, quantity, unit, notes = ""]) => ({ _id: nextId("sub"), name, category, quantity, unit, notes })),
      urgency: input.urgency || "normal",
      // A "needed by" day is stored like the API stores a date-only field: UTC midnight of that day.
      neededBy: input.neededInDays === undefined ? null : utcDay(input.neededInDays),
      caregiverNote: input.caregiverNote || "",
      estimatedBudget: input.estimatedBudget ?? null,
      approvedBudget: input.approvedBudget ?? null,
      fulfillmentMethod: input.fulfillmentMethod || null,
      familyDecisionNote: input.familyDecisionNote || "",
      actualTotal: input.actualTotal ?? null,
      paymentArrangement: input.paymentArrangement || null,
      paymentSettled: Boolean(input.paymentSettled),
      externalOrderReference: input.externalOrderReference || "",
      purchaseNote: input.purchaseNote || "",
      selectedStore: input.selectedStore || null,
      receipt: input.receipt
        ? { publicId: "preview/grocery-receipts/" + input.receipt, resourceType: "image", format: "jpg", originalName: input.receipt, bytes: 248000, uploadedAt: last.changedAt }
        : null,
      status: last.status,
      statusHistory: history,
      reviewedAt: (reached("approved") || reached("rejected"))?.changedAt || null,
      purchasedAt: (reached("purchased") || reached("ordered"))?.changedAt || null,
      deliveredAt: reached("delivered")?.changedAt || null,
      createdAt: history[0].changedAt,
      updatedAt: last.changedAt,
    };
    db.groceryRequests.push(request);
    return request;
  }

  const dhakaStore = { source: "openstreetmap", externalId: "node/9000000101", name: "Dhanmondi Fresh Bazaar", category: "supermarket", address: "Road 8/A, Dhanmondi, Dhaka", phone: "", latitude: 23.7461, longitude: 90.3742 };
  const sylhetStore = { source: "manual", externalId: "", name: "Zindabazar Online Grocer", category: "grocery", address: "Zindabazar, Sylhet", phone: "+880 1555-010401", latitude: 24.8949, longitude: 91.8687 };

  const urgentEssentials = addGrocery({ profile: abba, caregiver: caregivers.shahana, assignment: longTermDhaka.assignment, daysAgo: 0.2, urgency: "urgent", neededInDays: 1, estimatedBudget: 1850, caregiverNote: "Test strips will finish in two days and the low-salt biscuits are over. Pharmacy near the mosque has the strips in stock.", items: [["Glucometer test strips (box of 50)", "pharmacy", 1, "box", "Same brand as the current meter"], ["Amlodipine 5 mg", "pharmacy", 2, "strip"], ["Sugar-free digestive biscuits", "grocery", 2, "pack"], ["Green tea bags", "grocery", 1, "box"]] });
  addGrocery({ profile: abba, caregiver: caregivers.shahana, assignment: longTermDhaka.assignment, daysAgo: 1.5, neededInDays: 2, estimatedBudget: 2400, approvedBudget: 2500, fulfillmentMethod: "caregiver-purchase", familyDecisionNote: "Approved — please buy from the usual shop and keep the memo. I will bKash the amount tonight.", history: [{ status: "approved", by: "family", note: "Approved — please buy from the usual shop and keep the memo. I will bKash the amount tonight." }], caregiverNote: "Weekly kitchen items. Rice and dal are nearly finished.", items: [["Miniket rice", "grocery", 5, "kg"], ["Masoor dal (মসুর ডাল)", "grocery", 1, "kg"], ["Soybean oil", "grocery", 2, "litre"], ["Rui fish", "grocery", 1.5, "kg", "Medium pieces, cleaned"], ["Seasonal vegetables", "grocery", 3, "kg", "Lau, spinach, green papaya"]] });
  addGrocery({ profile: abba, caregiver: caregivers.shahana, assignment: longTermDhaka.assignment, daysAgo: 9, stepDays: 0.5, estimatedBudget: 900, approvedBudget: 1000, fulfillmentMethod: "caregiver-purchase", familyDecisionNote: "Fine, go ahead.", actualTotal: 940, paymentArrangement: "family-transferred-beforehand", paymentSettled: true, purchaseNote: "Bought at the corner shop; memo kept in the blue folder.", selectedStore: dhakaStore, history: [{ status: "approved", by: "family", note: "Fine, go ahead." }, { status: "purchasing", by: "caregiver", note: "On my way to the shop after today's visit." }, { status: "purchased", by: "caregiver", note: "Bought at the corner shop; memo kept in the blue folder." }, { status: "delivered", by: "caregiver", note: "Put away in the store room." }], caregiverNote: "Household supplies for the month.", items: [["Hand wash refill", "household", 2, "pack"], ["Dish-washing liquid", "household", 1, "bottle"], ["Tissue rolls", "household", 6, "roll"], ["Mosquito coil", "household", 2, "box"]] });
  const purchasedDryGoods = addGrocery({ profile: abba, caregiver: caregivers.shahana, assignment: longTermDhaka.assignment, daysAgo: 6, estimatedBudget: 3200, approvedBudget: 3200, fulfillmentMethod: "caregiver-purchase", actualTotal: 3080, paymentArrangement: "caregiver-paid-reimbursement-pending", purchaseNote: "Bought everything except the brown bread, which was out of stock. Memo photo attached.", selectedStore: dhakaStore, receipt: "dhanmondi-fresh-bazaar-memo.jpg", history: [{ status: "approved", by: "family", note: "Approved." }, { status: "purchasing", by: "caregiver" }, { status: "purchased", by: "caregiver", note: "Bought everything except the brown bread, which was out of stock. Memo photo attached." }], caregiverNote: "Monthly dry goods and fruit.", items: [["Atta (whole-wheat flour)", "grocery", 2, "kg"], ["Eggs", "grocery", 24, "piece"], ["Low-fat milk", "grocery", 4, "litre"], ["Apples", "grocery", 1, "kg"], ["Papaya", "grocery", 1, "piece"], ["Oats", "grocery", 1, "pack"]] });
  addGrocery({ profile: amma, caregiver: caregivers.sumaiya, assignment: scheduledSylhet.assignment, daysAgo: 2, estimatedBudget: 2100, approvedBudget: 2200, fulfillmentMethod: "family-remote-order", familyDecisionNote: "I will order this online from Toronto so it arrives tomorrow.", actualTotal: 2145, paymentArrangement: "family-paid-store-directly", externalOrderReference: "ZOG-PREVIEW-48213", purchaseNote: "Ordered online; delivery promised before noon.", selectedStore: sylhetStore, history: [{ status: "approved", by: "family", note: "I will order this online from Toronto so it arrives tomorrow." }, { status: "ordered", by: "family", note: "Ordered online; delivery promised before noon." }], caregiverNote: "She asked for hilsa this week and the calcium tablets are low.", items: [["Hilsa fish (ইলিশ)", "grocery", 1, "kg"], ["Calcium with Vitamin D tablets", "pharmacy", 2, "strip"], ["Soft bread", "grocery", 2, "pack"], ["Bananas", "grocery", 12, "piece"]] });
  addGrocery({ profile: amma, caregiver: caregivers.sumaiya, assignment: scheduledSylhet.assignment, daysAgo: 4, estimatedBudget: 1500, approvedBudget: 1500, fulfillmentMethod: "family-remote-order", actualTotal: 1460, paymentArrangement: "cash-on-delivery", externalOrderReference: "ZOG-PREVIEW-47990", purchaseNote: "Cash on delivery — money is in the kitchen drawer envelope.", selectedStore: sylhetStore, history: [{ status: "approved", by: "family" }, { status: "ordered", by: "family", note: "Cash on delivery — money is in the kitchen drawer envelope." }, { status: "out-for-delivery", by: "family", note: "Rider is on the way." }], caregiverNote: "Personal-care items.", items: [["Knee support brace (medium)", "personal-care", 1, "piece"], ["Moisturising lotion", "personal-care", 1, "bottle"], ["Herbal toothpaste", "personal-care", 2, "tube"]] });
  addGrocery({ profile: abba, caregiver: caregivers.shahana, assignment: longTermDhaka.assignment, daysAgo: 12, stepDays: 0.6, estimatedBudget: 2800, approvedBudget: 2800, fulfillmentMethod: "caregiver-purchase", actualTotal: 2715, paymentArrangement: "family-transferred-beforehand", paymentSettled: true, purchaseNote: "All items bought. Change of 85 taka kept in the kitchen jar.", selectedStore: dhakaStore, receipt: "weekly-bazaar-memo.jpg", history: [{ status: "approved", by: "family", note: "Money sent to your bKash in advance." }, { status: "purchasing", by: "caregiver" }, { status: "purchased", by: "caregiver", note: "All items bought. Change of 85 taka kept in the kitchen jar." }, { status: "delivered", by: "caregiver", note: "Stored in the kitchen and fridge." }], caregiverNote: "Weekly bazaar.", items: [["Chicken (skinless)", "grocery", 2, "kg"], ["Miniket rice", "grocery", 5, "kg"], ["Onions", "grocery", 2, "kg"], ["Lemons", "grocery", 8, "piece"], ["Yoghurt (টক দই)", "grocery", 1, "kg"]] });
  addGrocery({ profile: amma, caregiver: caregivers.sumaiya, assignment: scheduledSylhet.assignment, daysAgo: 8, estimatedBudget: 4500, familyDecisionNote: "The room heater can wait until I visit next month — I would rather choose it myself.", history: [{ status: "rejected", by: "family", note: "The room heater can wait until I visit next month — I would rather choose it myself." }], caregiverNote: "Mornings are getting cold and she feels it in her knee.", items: [["Electric room heater", "household", 1, "piece", "Oil-filled type if possible"], ["Woollen shawl", "personal-care", 1, "piece"]] });
  addGrocery({ profile: abba, caregiver: caregivers.shahana, assignment: longTermDhaka.assignment, daysAgo: 15, estimatedBudget: 600, history: [{ status: "cancelled", by: "caregiver", note: "His nephew brought these items the same evening." }], caregiverNote: "Fruit for the week.", items: [["Oranges", "grocery", 1, "kg"], ["Guava", "grocery", 1, "kg"]] });

  // A request the caregiver persona raised for Shamsul Alam Chowdhury: bought and delivered,
  // so it sits in her history rather than in today's to-do list.
  const shamsulFamily = otherFamilies[1];
  db.groceryRequests.push({
    _id: nextId("grocery"),
    elderlyProfileId: otherProfiles[1]._id,
    caregiverUserId: caregivers.shahana.user._id,
    careAssignmentId: shamsulOngoing.assignment._id,
    sourceBookingId: shamsulOngoing.booking._id,
    items: [{ _id: nextId("sub"), name: "Adult diapers (large)", category: "personal-care", quantity: 2, unit: "pack", notes: "" }, { _id: nextId("sub"), name: "Antiseptic liquid", category: "pharmacy", quantity: 1, unit: "bottle", notes: "" }],
    urgency: "normal",
    neededBy: null,
    caregiverNote: "Stock will last about one more week.",
    estimatedBudget: 1900,
    approvedBudget: 2000,
    fulfillmentMethod: "caregiver-purchase",
    familyDecisionNote: "Approved, thank you.",
    actualTotal: 1860,
    paymentArrangement: "caregiver-paid-reimbursement-pending",
    paymentSettled: false,
    externalOrderReference: "",
    purchaseNote: "Bought at the pharmacy on Lalmatia Block D.",
    selectedStore: null,
    receipt: null,
    status: "delivered",
    statusHistory: [
      { status: "submitted", changedBy: caregivers.shahana.user._id, changedByRole: "caregiver", note: "Request submitted for family review.", changedAt: ago({ days: 5, hours: 3 }) },
      { status: "approved", changedBy: shamsulFamily._id, changedByRole: "family", note: "Approved, thank you.", changedAt: ago({ days: 4, hours: 20 }) },
      { status: "purchased", changedBy: caregivers.shahana.user._id, changedByRole: "caregiver", note: "Bought at the pharmacy on Lalmatia Block D.", changedAt: ago({ days: 4, hours: 2 }) },
      { status: "delivered", changedBy: caregivers.shahana.user._id, changedByRole: "caregiver", note: "Put in the bathroom cupboard.", changedAt: ago({ days: 4, hours: 1 }) },
    ],
    reviewedAt: ago({ days: 4, hours: 20 }),
    purchasedAt: ago({ days: 4, hours: 2 }),
    deliveredAt: ago({ days: 4, hours: 1 }),
    createdAt: ago({ days: 5, hours: 3 }),
    updatedAt: ago({ days: 4, hours: 1 }),
  });

  // ──────────────────────── Doctor appointments ────────────────────────

  function addAppointment(profile, input) {
    db.doctorAppointments.push({
      _id: nextId("appointment"),
      elderlyId: profile._id,
      familyUserId: family._id,
      caregiverUserId: input.caregiver ? input.caregiver.user._id : null,
      doctorName: input.doctorName,
      specialty: input.specialty,
      clinicName: input.clinicName,
      clinicAddress: input.clinicAddress,
      contactPhone: input.contactPhone,
      appointmentDate: at(input.offset, input.hour, input.minute || 0),
      notes: input.notes || "",
      status: input.status || "scheduled",
      statusReason: input.statusReason || "",
      googleCalendarEventId: input.synced ? "preview-calendar-event-" + (db.doctorAppointments.length + 1) : null,
      createdAt: ago({ days: input.createdDaysAgo ?? 6 }),
      updatedAt: ago({ days: Math.max(0, (input.createdDaysAgo ?? 6) - 1) }),
    });
  }

  addAppointment(abba, { caregiver: caregivers.shahana, doctorName: "Dr. Mahbub Alam", specialty: "Cardiology", clinicName: "Dhanmondi Heart Centre", clinicAddress: "Road 6, Dhanmondi, Dhaka 1205", contactPhone: "+880 1555-010501", offset: 2, hour: VISIT.hour + 1, minute: 0, notes: "Bring the blood-pressure log from the last three weeks and the previous ECG. পুরনো প্রেসক্রিপশন সাথে নিতে হবে।", synced: true, createdDaysAgo: 2 });
  addAppointment(amma, { doctorName: "Dr. Shamima Nasrin", specialty: "Endocrinology", clinicName: "Sylhet Diabetic & Thyroid Clinic", clinicAddress: "Mirboxtula, Sylhet 3100", contactPhone: "+880 1555-010502", offset: 9, hour: 11, notes: "Fasting blood test at 8 AM before the appointment. Carry the last TSH report.", synced: true, createdDaysAgo: 5 });
  addAppointment(abba, { caregiver: caregivers.shahana, doctorName: "Dr. Rumana Hoque", specialty: "Ophthalmology", clinicName: "Lalmatia Eye Clinic", clinicAddress: "Block D, Lalmatia, Dhaka 1207", contactPhone: "+880 1555-010503", offset: 16, hour: VISIT.hour + 1, minute: 30, notes: "Annual check after cataract surgery. Eyes will be dilated — he must not walk home alone.", createdDaysAgo: 1 });
  addAppointment(abba, { caregiver: caregivers.shahana, doctorName: "Dr. Nazneen Sultana", specialty: "Diabetology", clinicName: "Green Life Diabetes Care", clinicAddress: "Green Road, Dhaka 1205", contactPhone: "+880 1555-010504", offset: -18, hour: 18, notes: "Quarterly HbA1c review.", status: "completed", synced: true, createdDaysAgo: 30 });
  addAppointment(amma, { caregiver: caregivers.sumaiya, doctorName: "Dr. Farid Uddin", specialty: "Orthopaedics", clinicName: "Sylhet Orthopaedic Care", clinicAddress: "Chowhatta, Sylhet 3100", contactPhone: "+880 1555-010505", offset: -6, hour: 16, notes: "Knee review and physiotherapy plan.", status: "rejected", statusReason: "I have another family's visit until 5 PM that day and cannot reach Chowhatta in time. I am free any day after 5:30 PM.", createdDaysAgo: 12 });
  addAppointment(amma, { doctorName: "Dr. Tahsin Reza", specialty: "Dentistry", clinicName: "Smile Dental Point", clinicAddress: "Zindabazar, Sylhet 3100", contactPhone: "+880 1555-010506", offset: -12, hour: 12, notes: "Denture adjustment.", status: "cancelled", createdDaysAgo: 20 });
  addAppointment(abba, { doctorName: "Dr. Kamal Uddin", specialty: "General medicine", clinicName: "Dhanmondi Family Clinic", clinicAddress: "Satmasjid Road, Dhaka 1209", contactPhone: "+880 1555-010507", offset: -33, hour: 19, notes: "Seasonal flu vaccination.", status: "completed", createdDaysAgo: 40 });

  // ─────────────────────────── Notifications ───────────────────────────

  function addNotification(recipient, input) {
    const createdAt = input.when || ago(input.ago);
    const id = nextId("notification");
    db.notifications.push({
      _id: id,
      recipient: recipient._id,
      recipientUserId: recipient._id,
      actorUserId: input.actor ? input.actor._id : null,
      type: input.type,
      title: input.title,
      message: input.message,
      actionUrl: input.path || "/subscription",
      isRead: Boolean(input.read),
      readAt: input.read ? new Date(new Date(createdAt).getTime() + 2 * 3600000).toISOString() : null,
      dismissedUntil: null,
      deduplicationKey: "preview:" + id,
      metadata: input.metadata || {},
      priority: input.priority || "normal",
      actionPath: input.path || "",
      relatedEntityType: input.entityType || "",
      relatedEntityId: input.entityId || null,
      eventKey: "preview:" + id,
      createdAt,
      updatedAt: createdAt,
    });
  }

  const latestAbbaReport = abbaReports.at(-1);
  const latestAmmaReport = ammaReports.at(-1);
  addNotification(family, { type: "grocery-request-submitted", title: "Urgent essentials request", message: "A caregiver submitted grocery or essential items for approval.", path: "/groceries", priority: "important", actor: caregivers.shahana.user, entityType: "grocery-request", entityId: urgentEssentials._id, when: urgentEssentials.createdAt });
  if (latestAbbaReport) addNotification(family, { type: "wellness-report-submitted", title: "New wellness report", message: "A caregiver submitted a new wellness update.", path: "/elderly-profiles/" + abba._id + "/wellness-reports/" + latestAbbaReport._id, priority: "important", actor: caregivers.shahana.user, entityType: "wellness-report", entityId: latestAbbaReport._id, when: latestAbbaReport.submittedAt });
  addNotification(family, { type: "grocery-purchase-updated", title: "Essentials purchased", message: "The caregiver recorded the completed local purchase.", path: "/groceries", actor: caregivers.shahana.user, entityType: "grocery-request", entityId: purchasedDryGoods._id, when: purchasedDryGoods.purchasedAt, read: true });
  if (latestAmmaReport) addNotification(family, { type: "wellness-report-submitted", title: "New wellness report", message: "A caregiver submitted a new wellness update.", path: "/elderly-profiles/" + amma._id + "/wellness-reports/" + latestAmmaReport._id, priority: "important", actor: caregivers.sumaiya.user, entityType: "wellness-report", entityId: latestAmmaReport._id, when: latestAmmaReport.submittedAt, read: true });
  addNotification(family, { type: "booking-declined", title: "Booking declined", message: "A caregiver declined your booking request.", path: "/bookings", priority: "important", actor: caregivers.jahangir.user, entityType: "booking", ago: { days: 9, hours: 8 }, read: true });
  addNotification(family, { type: "booking-completed", title: "Care visit completed", message: "A caregiver marked your booking as completed.", path: "/bookings?review=" + completedRafiqul.booking._id, priority: "important", actor: caregivers.rafiqul.user, entityType: "booking", entityId: completedRafiqul.booking._id, when: completedRafiqul.booking.completedAt, read: true });
  addNotification(family, { type: "payment_completed", title: "Test payment completed", message: "Family plan · Monthly is on. This was a development simulation.", path: "/subscription", ago: { days: 12 }, read: true });
  addNotification(family, { type: "caregiver-complaint-updated", title: "Complaint status updated", message: "Your caregiver complaint is now under review.", path: "/bookings", priority: "important", actor: admin, entityType: "caregiver-complaint", ago: { days: 21 }, read: true });
  addNotification(family, { type: "booking-accepted", title: "Booking accepted", message: "A caregiver accepted your booking request.", path: "/bookings", priority: "important", actor: caregivers.sumaiya.user, entityType: "booking", entityId: scheduledSylhet.booking._id, ago: { days: 22 }, read: true });
  addNotification(family, { type: "booking-accepted", title: "Booking accepted", message: "A caregiver accepted your booking request.", path: "/bookings", priority: "important", actor: caregivers.shahana.user, entityType: "booking", entityId: longTermDhaka.booking._id, ago: { days: 25 }, read: true });

  const shahanaUser = caregivers.shahana.user;
  addNotification(shahanaUser, { type: "booking-requested", title: "New booking request", message: "A family requested a new care schedule.", path: "/caregiver/bookings", priority: "important", actor: otherFamilies[0], entityType: "booking", entityId: pendingForShahana.booking._id, ago: { hours: 2 } });
  addNotification(shahanaUser, { type: "doctor-appointment-assigned", title: "Doctor escort assigned", message: "Nusrat Rahman assigned you as the escort for Dr. Rumana Hoque.", path: "/caregiver/doctor-visits", priority: "important", actor: family, entityType: "booking", ago: { days: 1, hours: 1 } });
  addNotification(shahanaUser, { type: "grocery-request-approved", title: "Essentials request approved", message: "The family approved your grocery and essentials request.", path: "/caregiver/groceries", priority: "important", actor: family, entityType: "grocery-request", ago: { days: 1, hours: 9 } });
  addNotification(shahanaUser, { type: "caregiver-review-received", title: "New verified feedback", message: "A family submitted anonymous feedback for completed care.", path: "/caregiver/reviews", actor: otherFamilies[0], entityType: "caregiver-review", ago: { days: 5 }, read: true });
  addNotification(shahanaUser, { type: "booking-cancelled", title: "Booking cancelled", message: "A family cancelled a care booking.", path: "/caregiver/bookings", priority: "important", actor: otherFamilies[0], entityType: "booking", ago: { days: 2, hours: 5 }, read: true });
  addNotification(shahanaUser, { type: "doctor-appointment-assigned", title: "Doctor escort assigned", message: "Nusrat Rahman assigned you as the escort for Dr. Mahbub Alam.", path: "/caregiver/doctor-visits", priority: "important", actor: family, entityType: "booking", ago: { days: 2, hours: 2 }, read: true });
  addNotification(shahanaUser, { type: "grocery-delivery-updated", title: "Essentials status updated", message: "The family marked the request cancelled.", path: "/caregiver/groceries", priority: "important", actor: family, entityType: "grocery-request", ago: { days: 14 }, read: true });

  addNotification(admin, { type: "caregiver-complaint-submitted", title: "New caregiver complaint", message: "A family submitted a complaint about completed care.", path: "/admin/feedback", priority: "important", actor: otherFamilies[1], entityType: "caregiver-complaint", ago: { days: 1, hours: 6 } });
  addNotification(admin, { type: "caregiver-complaint-submitted", title: "New caregiver complaint", message: "A family submitted a complaint about completed care.", path: "/admin/feedback", priority: "important", actor: family, entityType: "caregiver-complaint", ago: { days: 23 }, read: true });

  // ─────────────────────────── Subscriptions ───────────────────────────

  const planDefinitions = [
    // The Day Pass is no longer sold (owner, 2026-12-02); it stays so past payments still resolve.
    { code: "day_pass", name: "Day Pass", description: "Twenty-four hours of the Family plan. No longer sold.", durationType: "hours", durationValue: 24, price: 199, isActive: false },
    { code: "monthly", name: "Monthly", description: "One month of the Family plan.", durationType: "months", durationValue: 1, price: 1499 },
    { code: "yearly", name: "Yearly", description: "One year of the Family plan: ৳1,250 a month, ৳2,989 less than paying monthly.", durationType: "years", durationValue: 1, price: 14999 },
  ];
  for (const definition of planDefinitions) {
    db.subscriptionPlans.push({ _id: nextId("plan"), accessLevel: "premium", currency: "BDT", features: [...PREMIUM_FEATURES], isActive: true, ...definition, createdAt: ago({ days: 400 }), updatedAt: ago({ days: 90 }) });
  }
  const planByCode = Object.fromEntries(db.subscriptionPlans.map((plan) => [plan.code, plan]));

  function snapshotOf(plan) {
    return { code: plan.code, name: plan.name, accessLevel: plan.accessLevel, durationType: plan.durationType, durationValue: plan.durationValue, price: plan.price, currency: plan.currency, features: [...plan.features] };
  }

  function addSubscription(owner, input) {
    const plan = input.plan ? planByCode[input.plan] : null;
    const subscription = {
      _id: nextId("subscription"),
      family: owner._id,
      currentPlan: plan ? plan._id : null,
      accessLevel: ["active", "trialing"].includes(input.status) ? "premium" : "core",
      status: input.status,
      trialUsed: Boolean(input.trialUsed),
      trialStartedAt: input.trialUsed ? ago({ days: input.trialDaysAgo ?? 70 }) : null,
      trialEndsAt: input.trialUsed ? ago({ days: (input.trialDaysAgo ?? 70) - 7 }) : null,
      currentPeriodStartedAt: input.startedDaysAgo === undefined ? null : ago({ days: input.startedDaysAgo }),
      currentPeriodEndsAt: input.endsInDays === undefined ? null : new Date(now.getTime() + input.endsInDays * DAY_MS).toISOString(),
      cancelledAt: null,
      cancellationReason: "",
      planSnapshot: plan ? snapshotOf(plan) : null,
      lastExpiryCheckAt: ago({ hours: 1 }),
      createdAt: owner.createdAt,
      updatedAt: ago({ days: input.startedDaysAgo ?? 1 }),
    };
    db.subscriptions.push(subscription);
    return subscription;
  }

  let paymentNumber = 0;
  function addPayment(owner, subscription, planCode, status, daysAgo, options = {}) {
    paymentNumber += 1;
    const plan = planByCode[planCode];
    const createdAt = ago({ days: daysAgo, hours: paymentNumber % 7 });
    const finishedAt = new Date(new Date(createdAt).getTime() + 90000).toISOString();
    const reference = (paymentNumber * 7919 + 100000).toString(36).toUpperCase();
    db.subscriptionPayments.push({
      _id: nextId("payment"),
      family: owner._id,
      subscription: subscription._id,
      plan: plan._id,
      planSnapshot: snapshotOf(plan),
      amount: plan.price,
      currency: "BDT",
      paymentMethod: options.method || ["test_card", "test_mobile_banking", "test_wallet"][paymentNumber % 3],
      provider: "prototype",
      status,
      transactionReference: "DEV-PREVIEW-" + reference + "-" + String(paymentNumber).padStart(3, "0"),
      ...(status === "completed" || status === "refunded" ? { confirmationReference: "SIM-CONF-PREVIEW-" + reference } : {}),
      completedAt: status === "completed" || status === "refunded" ? finishedAt : null,
      failedAt: status === "failed" ? finishedAt : null,
      cancelledAt: status === "cancelled" ? finishedAt : null,
      failureReason: status === "failed" ? "Development simulation failure" : status === "cancelled" ? "Cancelled during development checkout" : "",
      activationAppliedAt: status === "completed" ? finishedAt : null,
      createdAt,
      updatedAt: finishedAt,
    });
  }

  const familySubscription = addSubscription(family, { plan: "monthly", status: "active", trialUsed: true, trialDaysAgo: 90, startedDaysAgo: 12, endsInDays: 18 });
  addPayment(family, familySubscription, "monthly", "completed", 12, { method: "test_card" });
  addPayment(family, familySubscription, "monthly", "failed", 12.2, { method: "test_mobile_banking" });
  addPayment(family, familySubscription, "day_pass", "completed", 47, { method: "test_wallet" });
  addPayment(family, familySubscription, "yearly", "cancelled", 48, { method: "test_card" });
  addPayment(family, familySubscription, "monthly", "completed", 78, { method: "test_mobile_banking" });

  const tanvirSubscription = addSubscription(otherFamilies[0], { plan: "yearly", status: "active", trialUsed: true, trialDaysAgo: 140, startedDaysAgo: 120, endsInDays: 245 });
  addPayment(otherFamilies[0], tanvirSubscription, "yearly", "completed", 120);
  const sadiaSubscription = addSubscription(otherFamilies[1], { plan: "monthly", status: "active", trialUsed: true, trialDaysAgo: 110, startedDaysAgo: 20, endsInDays: 10 });
  addPayment(otherFamilies[1], sadiaSubscription, "monthly", "completed", 20);
  addPayment(otherFamilies[1], sadiaSubscription, "monthly", "completed", 51);
  addPayment(otherFamilies[1], sadiaSubscription, "monthly", "completed", 82);
  const mahmudulSubscription = addSubscription(otherFamilies[2], { plan: "monthly", status: "active", trialUsed: true, trialDaysAgo: 85, startedDaysAgo: 5, endsInDays: 25 });
  addPayment(otherFamilies[2], mahmudulSubscription, "monthly", "completed", 5);
  addPayment(otherFamilies[2], mahmudulSubscription, "monthly", "refunded", 40);
  const farzanaSubscription = addSubscription(otherFamilies[3], { plan: "day_pass", status: "expired", trialUsed: true, trialDaysAgo: 60, startedDaysAgo: 9, endsInDays: -8 });
  addPayment(otherFamilies[3], farzanaSubscription, "day_pass", "completed", 9);
  addPayment(otherFamilies[3], farzanaSubscription, "monthly", "failed", 3);
  const rezaulSubscription = addSubscription(otherFamilies[4], { status: "trialing", trialUsed: true, trialDaysAgo: 3, startedDaysAgo: 3, endsInDays: 4 });
  rezaulSubscription.trialEndsAt = rezaulSubscription.currentPeriodEndsAt;
  const shirinSubscription = addSubscription(otherFamilies[5], { plan: "monthly", status: "active", trialUsed: true, trialDaysAgo: 32, startedDaysAgo: 2, endsInDays: 28 });
  addPayment(otherFamilies[5], shirinSubscription, "monthly", "completed", 2);
  addPayment(otherFamilies[5], shirinSubscription, "monthly", "cancelled", 2.1);
  const zahid = db.users.find((user) => user.email === "zahid.hossain@example.com");
  const zahidSubscription = addSubscription(zahid, { status: "trialing", trialUsed: true, trialDaysAgo: 1, startedDaysAgo: 1, endsInDays: 6 });
  zahidSubscription.trialEndsAt = zahidSubscription.currentPeriodEndsAt;
  addPayment(zahid, zahidSubscription, "yearly", "pending", 0.003);

  return db;
}
