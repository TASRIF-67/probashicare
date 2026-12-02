import { useEffect, useId, useMemo, useRef, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { Button } from "../Button.jsx";
import { Input } from "../Input.jsx";
import { Modal } from "../Modal.jsx";
import { ChoiceChips } from "../ui/ChoiceChips.jsx";
import { LoadState, SkeletonText } from "../ui/LoadState.jsx";
import { Money } from "../ui/Money.jsx";
import { VisitTime } from "../ui/VisitTime.jsx";
import { PremiumRequiredNotice } from "../subscription/PremiumFeatureGate.jsx";
import { getRecipientName, useRecipient } from "../../context/RecipientContext.jsx";
import { useToast } from "../../context/ToastContext.jsx";
import {
  careDateKey,
  formatCalendarDate,
  formatLocalTime,
  formatLocalTimeRange,
  formatSlot,
  isViewerInCareZone,
  slotToInstants,
} from "../../lib/careTime.js";
import { formatMoney, plural } from "../../lib/format.js";
import { bookingService } from "../../services/bookingService.js";
import { elderlyProfileService } from "../../services/elderlyProfileService.js";
import { normalizeApiError } from "../../services/api.js";
import { apiMessage } from "./apiMessage.js";
import {
  addDays,
  availabilityPattern,
  nextAvailableSlots,
  pluralWeekday,
  serviceLabel,
  shortName,
  spanInDays,
  weeklyPattern,
} from "./bookingFormat.js";
import { personName } from "../../lib/personName.js";

/*
 * How often. "Every week" covers both of the API's weekly kinds: they mean the
 * same days and times each week and differ only in length, so the length
 * chosen below decides which one is sent (see `apiBookingType`).
 */
const BOOKING_TYPES = [
  {
    value: "one-time",
    label: "One visit",
    description: "Care on one day.",
  },
  {
    value: "weekly",
    label: "Every week",
    description: "The same days and times each week, for 2 weeks to a year.",
  },
];

/* The server's weekly kinds by inclusive length (backend/middleware/validateBooking.js). */
const SCHEDULED_MAX_DAYS = 84;

/**
 * Hours in one visit: "09:00" to "13:00" → 4. An end at or before the start runs past midnight.
 * @param {string} startTime - "HH:mm".
 * @param {string} endTime - "HH:mm".
 * @returns {number} Hours (may be fractional), or 0 when malformed.
 * @sideEffects None.
 */
function visitHours(startTime, endTime) {
  const toMinutes = (time) => {
    const [hours, minutes] = String(time || "").split(":").map(Number);
    return Number.isFinite(hours) && Number.isFinite(minutes) ? hours * 60 + minutes : NaN;
  };
  const start = toMinutes(startTime);
  let end = toMinutes(endTime);

  if (!Number.isFinite(start) || !Number.isFinite(end)) {
    return 0;
  }

  if (end <= start) {
    end += 24 * 60;
  }

  return (end - start) / 60;
}

/**
 * What a visit costs at the caregiver's own rate, worked out from the chosen
 * times (no new field): "4 hours at ৳350 = about ৳1,400 for this visit" (plan copy deck §4).
 * ProbashiCare does not collect this money; the sheet says so under the rate.
 * @param {{startTime: string, endTime: string}[]} slots - Chosen visit times.
 * @param {number|undefined} hourlyRate - The caregiver's rate per hour.
 * @param {boolean} isOneVisit - One visit ("for this visit") or a weekly pattern ("a visit").
 * @returns {string} The line, or "" when the rate or times are unknown.
 * @sideEffects None.
 */
function visitCostLine(slots, hourlyRate, isOneVisit) {
  if (typeof hourlyRate !== "number" || hourlyRate <= 0 || slots.length === 0) {
    return "";
  }

  const hours = [...new Set(slots.map((slot) => visitHours(slot.startTime, slot.endTime)).filter((value) => value > 0))];

  if (hours.length === 0) {
    return "";
  }

  const rate = formatMoney(hourlyRate);
  const per = isOneVisit ? "for this visit" : "a visit";

  if (hours.length === 1) {
    const length = hours[0] === 1 ? "1 hour" : `${hours[0]} hours`;
    return `${length} at ${rate} = about ${formatMoney(Math.round(hours[0] * hourlyRate))} ${per}`;
  }

  const low = formatMoney(Math.round(Math.min(...hours) * hourlyRate));
  const high = formatMoney(Math.round(Math.max(...hours) * hourlyRate));
  return `About ${low} to ${high} a visit at ${rate} per hour`;
}

/*
 * End-date choices, in weeks. The end date is the start date plus
 * (weeks × 7 − 1) days, so 2, 4, 8 and 12 weeks are 14 to 84 days (sent as
 * weekly "scheduled" care, 2–84 days) and 6 months and 1 year are 182 and 364
 * days (sent as "long-term", 28–366 days).
 */
const DURATION_CHOICES = {
  weekly: [
    { weeks: 2, label: "2 weeks" },
    { weeks: 4, label: "4 weeks" },
    { weeks: 8, label: "8 weeks" },
    { weeks: 12, label: "12 weeks" },
    { weeks: 26, label: "6 months" },
    { weeks: 52, label: "1 year" },
  ],
};

/* Inclusive span limits in days for "Every week", as the server allows them overall. */
const SPAN_LIMITS = {
  weekly: { min: 2, max: 366, rule: "Weekly care can run from 2 days to one year." },
};

/**
 * The API's booking type for what the family chose: one visit, or weekly care
 * sent as "scheduled" up to 84 days and "long-term" beyond.
 * @param {string} choice - "one-time" or "weekly".
 * @param {string} startDate - First day, "YYYY-MM-DD".
 * @param {string} endDate - Last day, "YYYY-MM-DD".
 * @returns {"one-time"|"scheduled"|"long-term"} Booking type for the request.
 * @sideEffects None.
 */
function apiBookingType(choice, startDate, endDate) {
  if (choice === "one-time") {
    return "one-time";
  }

  return spanInDays(startDate, endDate) <= SCHEDULED_MAX_DAYS ? "scheduled" : "long-term";
}

const WEEKDAYS = [
  "sunday",
  "monday",
  "tuesday",
  "wednesday",
  "thursday",
  "friday",
  "saturday",
];

const ACTIVE_BOOKING_STATUSES = ["pending", "accepted", "confirmed"];
const BOOKING_PERMISSIONS = ["owner", "editor"];
const CUSTOM_CHOICE = "custom";
const NEXT_SLOT_COUNT = 6;
const START_DATE_COUNT = 3;

/**
 * Returns the lowercase weekday for a date-input value.
 * @param {string} value - Date in YYYY-MM-DD format.
 * @returns {string} Lowercase weekday, or an empty string for no value.
 * @sideEffects None.
 */
function dayForDate(value) {
  if (!value) {
    return "";
  }

  const date = new Date(value + "T00:00:00Z");
  return WEEKDAYS[date.getUTCDay()];
}

/**
 * Returns today's calendar date in Bangladesh, where the visit happens and
 * where the server decides what "in the past" means.
 * @returns {string} Date in YYYY-MM-DD format.
 * @sideEffects Reads the device clock.
 */
function today() {
  return careDateKey();
}

/**
 * Finds all weekdays that occur inside an inclusive date range.
 * @param {string} start - Start date in YYYY-MM-DD format.
 * @param {string} end - End date in YYYY-MM-DD format.
 * @returns {Set<string>} Unique lowercase weekdays in the range.
 * @sideEffects None.
 */
function weekdaysInRange(start, end) {
  const result = new Set();

  if (!start || !end || end < start) {
    return result;
  }

  const cursor = new Date(start + "T00:00:00Z");
  const last = new Date(end + "T00:00:00Z");

  while (cursor <= last && result.size < 7) {
    const dateValue = cursor.toISOString().slice(0, 10);
    result.add(dayForDate(dateValue));
    cursor.setUTCDate(cursor.getUTCDate() + 1);
  }

  return result;
}

/**
 * Returns a stable YYYY-MM-DD key for a stored occurrence date.
 * @param {string|Date} value - Stored occurrence date.
 * @returns {string} UTC calendar-date key.
 * @sideEffects None.
 */
function getDateKey(value) {
  return new Date(value).toISOString().slice(0, 10);
}

/**
 * Builds the family's upcoming active visit list from booking responses.
 * @param {Array<object>} bookings - Family bookings returned by the API.
 * @returns {Array<object>} Flattened visits ordered by date.
 * @sideEffects None.
 */
function collectUpcomingVisits(bookings) {
  const visits = [];
  const currentDate = today();

  for (const booking of bookings) {
    if (!ACTIVE_BOOKING_STATUSES.includes(booking.status)) {
      continue;
    }

    for (const occurrence of booking.occurrences || []) {
      const occurrenceDate = getDateKey(occurrence.date);

      if (occurrenceDate < currentDate) {
        continue;
      }

      visits.push({
        bookingId: booking._id,
        caregiverName: booking.caregiver?.name || "Caregiver",
        elderlyName: personName(booking.elderlyProfile, "Care recipient"),
        date: occurrenceDate,
        timeSlot: occurrence.timeSlot,
        status: booking.status,
      });
    }
  }

  visits.sort(function compareVisits(firstVisit, secondVisit) {
    return firstVisit.date.localeCompare(secondVisit.date);
  });

  return visits;
}

/**
 * Lists the actual dates produced by the currently selected weekly slots.
 * @param {object} form - Current booking form state.
 * @param {Array<object>} slots - Selected weekday and time slots.
 * @returns {Array<string>} Selected occurrence dates in YYYY-MM-DD format.
 * @sideEffects None.
 */
function getSelectedOccurrenceDates(form, slots) {
  const dates = [];

  if (!form.startDate || slots.length === 0) {
    return dates;
  }

  const endDate = form.bookingType === "one-time"
    ? form.startDate
    : form.endDate;

  if (!endDate) {
    return dates;
  }

  const selectedWeekdays = new Set();

  for (const slot of slots) {
    selectedWeekdays.add(slot.weekday);
  }

  const cursor = new Date(form.startDate + "T00:00:00Z");
  const last = new Date(endDate + "T00:00:00Z");

  while (cursor <= last) {
    const dateValue = cursor.toISOString().slice(0, 10);

    if (selectedWeekdays.has(dayForDate(dateValue))) {
      dates.push(dateValue);
    }

    cursor.setUTCDate(cursor.getUTCDate() + 1);
  }

  return dates;
}

/**
 * The viewer's own clock for a Bangladesh-time slot ("10 pm–2 am Thu"), or ""
 * when their clock already reads the same as Bangladesh's.
 * @param {string} date - Calendar date of the visit, YYYY-MM-DD.
 * @param {string} timeSlot - "HH:mm-HH:mm" in Bangladesh time.
 * @returns {string} Local range, with the weekday when the viewer's day differs.
 * @sideEffects Reads the device time zone.
 */
function localRangeText(date, timeSlot) {
  const instants = slotToInstants(date, timeSlot);

  if (!instants || isViewerInCareZone(instants.start)) {
    return "";
  }

  const localDay = formatLocalTime(instants.start).split(" ").slice(2).join(" ");
  return formatLocalTimeRange(instants.start, instants.end) + (localDay ? " " + localDay : "");
}

/**
 * The face of one time choice: what it is, its Bangladesh time, and the
 * viewer's own time underneath.
 * @param {{title: import("react").ReactNode, date: string, timeSlot: string, note?: string}} props - Heading (a date or a weekday), the date used to work out the viewer's time, the slot, and an optional remark.
 * @returns {import("react").ReactElement} Chip content.
 * @sideEffects None.
 */
function SlotFace({ title, date, timeSlot, note }) {
  const local = localRangeText(date, timeSlot);

  return (
    <span className="booking-slot">
      <span className="booking-slot__title">{title}</span>
      <span className="booking-slot__time">
        <VisitTime date={date} slot={timeSlot} part="time" zoneLabel="none" />
      </span>
      {local && <span className="booking-slot__local">{local} for you</span>}
      {note && <span className="booking-slot__local">{note}</span>}
    </span>
  );
}

/**
 * Lets a family request a caregiver's time on one sheet: who, how often, which
 * service, and the next times the caregiver works that the family has free.
 * @param {{caregiver: object|null, onClose: () => void, initialServiceType?: string}} props - Selected caregiver, close handler, and a service the family has already chosen (the directory filter), which is then not asked again.
 * @returns {import("react").ReactElement} Caregiver booking sheet.
 * @sideEffects Loads profiles and bookings, then may create a booking.
 */
export function CaregiverBookingModal({ caregiver, onClose, initialServiceType = "" }) {
  const { showToast } = useToast();
  const navigate = useNavigate();
  const { current: currentRecipient } = useRecipient();
  const formId = useId();
  const currentRecipientIdRef = useRef("");
  const initialServiceRef = useRef("");
  const [profiles, setProfiles] = useState([]);
  const [familyBookings, setFamilyBookings] = useState([]);
  const [loadingData, setLoadingData] = useState(false);
  const [loadError, setLoadError] = useState(null);
  const [loadAttempt, setLoadAttempt] = useState(0);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");
  const [fieldErrors, setFieldErrors] = useState({});
  const [premiumRequired, setPremiumRequired] = useState(false);
  const [touched, setTouched] = useState(false);
  const [dateMode, setDateMode] = useState("chips");
  const [endMode, setEndMode] = useState("chips");
  const [durationWeeks, setDurationWeeks] = useState(0);
  const [takenTimes, setTakenTimes] = useState([]);
  const [form, setForm] = useState({
    elderlyProfileId: "",
    bookingType: "one-time",
    serviceType: "",
    startDate: "",
    endDate: "",
    selectedSlots: {},
  });

  currentRecipientIdRef.current = currentRecipient?._id || "";
  initialServiceRef.current = initialServiceType;

  useEffect(() => {
    let cancelled = false;

    if (!caregiver) {
      return undefined;
    }

    // A service is filled in only when it is already known: the caregiver
    // offers exactly one, or the family filtered the directory by one.
    const supported = caregiver.supportedServiceTypes || [];
    let knownService = "";

    if (supported.length === 0) {
      knownService = "companionship";
    } else if (supported.length === 1) {
      knownService = supported[0];
    } else if (supported.includes(initialServiceRef.current)) {
      knownService = initialServiceRef.current;
    }

    setForm({
      elderlyProfileId: "",
      bookingType: "one-time",
      serviceType: knownService,
      startDate: "",
      endDate: "",
      selectedSlots: {},
    });
    setError("");
    setFieldErrors({});
    setPremiumRequired(false);
    setTouched(false);
    setDateMode("chips");
    setEndMode("chips");
    setDurationWeeks(0);
    setTakenTimes([]);
    setLoadError(null);
    setLoadingData(true);

    /**
     * Loads authorized care recipients and the family's current bookings.
     * @returns {Promise<void>}
     * @sideEffects Updates modal state unless the effect was cleaned up.
     */
    async function loadBookingData() {
      try {
        const results = await Promise.all([
          elderlyProfileService.listProfiles(),
          bookingService.listMyBookings(),
        ]);

        if (cancelled) {
          return;
        }

        // Only an owner or editor of a profile may book for that parent.
        const profileResult = (results[0].profiles || []).filter(function canBookFor(profile) {
          const permission = profile.familyAccess?.permission;
          return !permission || BOOKING_PERMISSIONS.includes(permission);
        });
        const bookingResult = results[1].bookings || [];
        const preferred = profileResult.find(function isCurrentRecipient(profile) {
          return profile._id === currentRecipientIdRef.current;
        });
        setProfiles(profileResult);
        setFamilyBookings(bookingResult);
        setForm(function selectKnownProfile(current) {
          return {
            ...current,
            elderlyProfileId: (preferred || profileResult[0])?._id || "",
          };
        });
      } catch (requestError) {
        if (!cancelled) {
          setLoadError(requestError);
        }
      } finally {
        if (!cancelled) {
          setLoadingData(false);
        }
      }
    }

    loadBookingData();

    return function stopStateUpdates() {
      cancelled = true;
    };
  }, [caregiver, loadAttempt]);

  const availability = caregiver?.availability;

  const upcomingVisits = useMemo(function buildUpcomingVisits() {
    return collectUpcomingVisits(familyBookings);
  }, [familyBookings]);

  const bookedDateSet = useMemo(function buildBookedDateSet() {
    const dates = new Set();

    for (const visit of upcomingVisits) {
      dates.add(visit.date);
    }

    return dates;
  }, [upcomingVisits]);

  const visibleSlots = useMemo(function findVisibleSlots() {
    const allSlots = availability || [];

    if (form.bookingType === "one-time") {
      return allSlots.filter(function matchesSelectedDate(slot) {
        return slot.day === dayForDate(form.startDate);
      });
    }

    const weekdays = weekdaysInRange(form.startDate, form.endDate);
    return allSlots.filter(function occursInRange(slot) {
      return weekdays.has(slot.day);
    });
  }, [availability, form.bookingType, form.startDate, form.endDate]);

  // The next times the caregiver works on days the family has nothing booked.
  // Times the server has refused in this sitting (the caregiver is already
  // booked then) are left out as well.
  const nextOptions = useMemo(function findNextOptions() {
    return nextAvailableSlots(availability, {
      count: NEXT_SLOT_COUNT + takenTimes.length,
      excludeDates: bookedDateSet,
    })
      .filter(function isNotTaken(option) {
        return !takenTimes.includes(option.date + "|" + option.timeSlot);
      })
      .slice(0, NEXT_SLOT_COUNT);
  }, [availability, bookedDateSet, takenTimes]);

  // The next few days the caregiver works, as start dates for weekly care.
  const startOptions = useMemo(function findStartOptions() {
    const dates = [];

    for (const option of nextAvailableSlots(availability, { count: 21 })) {
      if (!dates.includes(option.date)) {
        dates.push(option.date);
      }

      if (dates.length >= START_DATE_COUNT) {
        break;
      }
    }

    return dates;
  }, [availability]);

  // For weekly care: the booked dates inside the chosen period, by weekday.
  const bookedByWeekday = useMemo(function findBookedWeekdays() {
    const result = new Map();

    if (form.bookingType === "one-time" || !form.startDate || !form.endDate) {
      return result;
    }

    for (const date of bookedDateSet) {
      if (date >= form.startDate && date <= form.endDate) {
        const day = dayForDate(date);
        result.set(day, [...(result.get(day) || []), date]);
      }
    }

    return result;
  }, [bookedDateSet, form.bookingType, form.startDate, form.endDate]);

  // Weekly times that can be picked come first; days the family has already booked follow, greyed.
  const weeklySlotsFreeFirst = [...visibleSlots].sort(function freeFirst(left, right) {
    return Number(bookedByWeekday.has(left.day)) - Number(bookedByWeekday.has(right.day));
  });
  const hasNoFreeWeeklyTime = form.bookingType !== "one-time"
    && visibleSlots.length > 0
    && visibleSlots.every(function isBooked(slot) {
      return (bookedByWeekday.get(slot.day) || []).length > 0;
    });

  const slots = [];

  for (const entry of Object.entries(form.selectedSlots)) {
    const weekday = entry[0];
    const times = entry[1].split("-");
    slots.push({
      weekday,
      startTime: times[0],
      endTime: times[1],
    });
  }

  const conflictingDates = [];
  const selectedOccurrenceDates = getSelectedOccurrenceDates(form, slots);

  for (const date of selectedOccurrenceDates) {
    if (bookedDateSet.has(date)) {
      conflictingDates.push(date);
    }
  }

  const isOneTime = form.bookingType === "one-time";
  const hasConflict = conflictingDates.length > 0;
  const weeklySpan = isOneTime ? 0 : spanInDays(form.startDate, form.endDate);
  const isSpanOutOfRange = !isOneTime && Boolean(form.startDate && form.endDate)
    && (weeklySpan < SPAN_LIMITS.weekly.min || weeklySpan > SPAN_LIMITS.weekly.max);
  const hasRequiredDates = isOneTime || (form.endDate && !isSpanOutOfRange);
  const isValid = Boolean(
    form.elderlyProfileId
    && form.serviceType
    && form.startDate
    && slots.length
    && hasRequiredDates
    && !hasConflict,
  );

  /**
   * Closes the modal when a request is not being submitted.
   * @returns {void}
   * @sideEffects Calls the parent close handler.
   */
  function close() {
    if (!submitting) {
      onClose();
    }
  }

  /**
   * Forgets the messages that belonged to the previous attempt.
   * @param {string[]} [names] - Field messages to clear; all when omitted.
   * @returns {void}
   * @sideEffects Updates error state and marks the form as changed.
   */
  function clearMessages(names) {
    setError("");
    setTouched(true);
    setFieldErrors(function dropFieldErrors(current) {
      if (!names) {
        return {};
      }

      const next = { ...current };

      for (const name of names) {
        delete next[name];
      }

      return next;
    });
  }

  /**
   * Updates one form field and clears schedule choices when dates change.
   * @param {string} field - Form field name.
   * @param {string} value - New field value.
   * @returns {void}
   * @sideEffects Updates form and error state.
   */
  function updateField(field, value) {
    setForm(function updateCurrentForm(current) {
      const nextForm = {
        ...current,
        [field]: value,
      };

      if (["bookingType", "startDate", "endDate"].includes(field)) {
        nextForm.selectedSlots = {};
      }

      if (field === "bookingType" && value === "one-time") {
        nextForm.endDate = "";
      }

      return nextForm;
    });
    clearMessages([field, "slots"]);
  }

  /**
   * Selects or removes a caregiver availability slot.
   * @param {{day: string, startTime: string, endTime: string}} slot - Chosen weekly slot.
   * @returns {void}
   * @sideEffects Updates the selected schedule.
   */
  function toggleSlot(slot) {
    const timeSlot = slot.startTime + "-" + slot.endTime;

    setForm(function updateSelectedSlots(current) {
      const selected = {
        ...current.selectedSlots,
      };

      if (selected[slot.day] === timeSlot) {
        delete selected[slot.day];
      } else {
        selected[slot.day] = timeSlot;
      }

      if (current.bookingType === "one-time") {
        return {
          ...current,
          selectedSlots: {
            [slot.day]: timeSlot,
          },
        };
      }

      return {
        ...current,
        selectedSlots: selected,
      };
    });
    clearMessages(["slots"]);
  }

  /**
   * Switches between one visit, weekly and long-term care. The dates start
   * again, because each kind asks for them differently.
   * @param {string} value - Booking type.
   * @returns {void}
   * @sideEffects Updates form and date-entry state.
   */
  function chooseBookingType(value) {
    updateField("bookingType", value);
    setForm(function clearDates(current) {
      return {
        ...current,
        startDate: "",
        endDate: "",
        selectedSlots: {},
      };
    });
    setDateMode("chips");
    setEndMode("chips");
    setDurationWeeks(0);
    clearMessages(["bookingType", "startDate", "endDate", "slots"]);
  }

  /**
   * One visit: picks a date and its time together from the next free times,
   * or switches to entering another date.
   * @param {string} value - "YYYY-MM-DD|HH:mm-HH:mm", or the custom marker.
   * @returns {void}
   * @sideEffects Updates form state.
   */
  function chooseNextTime(value) {
    if (value === CUSTOM_CHOICE) {
      setDateMode("custom");
      updateField("startDate", "");
      return;
    }

    const option = nextOptions.find(function matchesValue(entry) {
      return entry.date + "|" + entry.timeSlot === value;
    });

    if (!option) {
      return;
    }

    setDateMode("chips");
    updateField("startDate", option.date);
    toggleSlot(option);
  }

  /**
   * Sets the start date. For one visit, when the caregiver works exactly one
   * slot that day it is chosen at once; for weekly care a chosen length keeps
   * its end date in step.
   * @param {string} value - Date in YYYY-MM-DD format.
   * @returns {void}
   * @sideEffects Updates form state.
   */
  function changeStartDate(value) {
    updateField("startDate", value);

    if (form.bookingType === "one-time") {
      const matches = (availability || []).filter(function worksThatDay(slot) {
        return value && slot.day === dayForDate(value);
      });

      if (matches.length === 1) {
        toggleSlot(matches[0]);
      }

      return;
    }

    if (endMode === "chips" && durationWeeks) {
      updateField("endDate", value ? addDays(value, durationWeeks * 7 - 1) : "");
    }
  }

  /**
   * Weekly care: picks a start date from the caregiver's next working days,
   * or switches to entering another date.
   * @param {string} value - Date in YYYY-MM-DD format, or the custom marker.
   * @returns {void}
   * @sideEffects Updates form state.
   */
  function chooseStartDate(value) {
    if (value === CUSTOM_CHOICE) {
      setDateMode("custom");
      changeStartDate("");
      return;
    }

    setDateMode("chips");
    changeStartDate(value);
  }

  /**
   * Weekly care: sets how long it runs, as a number of weeks from the start
   * date, or switches to entering the last day.
   * @param {string} value - Number of weeks, or the custom marker.
   * @returns {void}
   * @sideEffects Updates form state.
   */
  function chooseDuration(value) {
    if (value === CUSTOM_CHOICE) {
      setEndMode("custom");
      setDurationWeeks(0);
      updateField("endDate", "");
      return;
    }

    const weeks = Number(value);
    setEndMode("chips");
    setDurationWeeks(weeks);
    updateField("endDate", form.startDate ? addDays(form.startDate, weeks * 7 - 1) : "");
  }

  /**
   * Weekly care: applies a change to the chosen weekly times.
   * @param {string[]} values - Chosen "weekday|HH:mm-HH:mm" values after the press.
   * @returns {void}
   * @sideEffects Updates the selected schedule.
   */
  function chooseWeeklySlots(values) {
    const before = Object.entries(form.selectedSlots).map(function toValue(entry) {
      return entry[0] + "|" + entry[1];
    });
    const changed = values.find(function isNew(value) {
      return !before.includes(value);
    }) || before.find(function isGone(value) {
      return !values.includes(value);
    });
    const slot = visibleSlots.find(function matchesChanged(entry) {
      return entry.day + "|" + entry.startTime + "-" + entry.endTime === changed;
    });

    if (slot) {
      toggleSlot(slot);
    }
  }

  /**
   * Reloads the family's bookings after the server reported a clash, so the
   * times on offer reflect what is really booked.
   * @returns {Promise<void>}
   * @sideEffects Calls the bookings API and updates modal state.
   */
  async function refreshFamilyBookings() {
    try {
      const result = await bookingService.listMyBookings();
      setFamilyBookings(result.bookings || []);
    } catch {
      // The clash message already explains the problem; the list is a refinement.
    }
  }

  /**
   * Sends the validated booking request to the API.
   * @param {import("react").FormEvent<HTMLFormElement>} event - Form submission event.
   * @returns {Promise<void>}
   * @sideEffects Creates a booking, shows a toast, and closes the modal.
   */
  async function submit(event) {
    event.preventDefault();

    if (!isValid || submitting) {
      return;
    }

    setSubmitting(true);
    setError("");
    setFieldErrors({});
    setPremiumRequired(false);

    try {
      await bookingService.createBooking({
        caregiverId: caregiver._id,
        elderlyProfileId: form.elderlyProfileId,
        bookingType: apiBookingType(form.bookingType, form.startDate, form.endDate),
        serviceType: form.serviceType,
        startDate: form.startDate,
        endDate: form.bookingType === "one-time"
          ? form.startDate
          : form.endDate,
        slots,
      });
      // Land on Visits, where the new request is listed as "Awaiting reply":
      // the family sees it exists instead of being left on the list they booked from.
      showToast(
        "Request sent to " + caregiver.name + ". You will be told when it is accepted or declined.",
        "success",
      );
      onClose();
      navigate("/bookings?status=current");
    } catch (requestError) {
      const normalized = normalizeApiError(requestError);
      const details = normalized.details || {};

      if (details.code === "PREMIUM_REQUIRED") {
        setPremiumRequired(true);
      } else {
        const messages = {};

        for (const name of Object.keys(details)) {
          if (typeof details[name] === "string") {
            messages[name] = details[name];
          }
        }

        setFieldErrors(messages);
        setError(normalized.message);

        // A clash, or a timeout after which the request may have gone through:
        // read the bookings again before another attempt.
        if (normalized.status === 409 || normalized.code === "timeout") {
          refreshFamilyBookings();
        }

        // One visit that clashed: that time is taken, so it is withdrawn from
        // the choices and another one is asked for.
        if (normalized.status === 409 && form.bookingType === "one-time" && slots.length === 1) {
          const refused = form.startDate + "|" + slots[0].startTime + "-" + slots[0].endTime;
          setTakenTimes(function addTaken(current) {
            return current.includes(refused) ? current : [...current, refused];
          });

          if (dateMode === "chips") {
            setForm(function clearRefusedTime(current) {
              return {
                ...current,
                startDate: "",
                selectedSlots: {},
              };
            });
          }
        }
      }
    } finally {
      setSubmitting(false);
    }
  }

  const supportedServices = caregiver?.supportedServiceTypes || [];
  const selectedProfile = profiles.find(function isSelected(profile) {
    return profile._id === form.elderlyProfileId;
  });
  const recipientName = selectedProfile ? getRecipientName(selectedProfile) : "";
  const selectedType = BOOKING_TYPES.find(function isSelectedType(type) {
    return type.value === form.bookingType;
  });
  const firstName = shortName(caregiver?.name, "The caregiver");
  const workingPattern = availabilityPattern(availability).join("; ");
  const viewerSeesOwnTime = !isViewerInCareZone();
  const selectedEntry = Object.entries(form.selectedSlots)[0];
  const firstVisitDate = selectedOccurrenceDates[0] || "";
  const firstVisitSlot = firstVisitDate ? form.selectedSlots[dayForDate(firstVisitDate)] : "";
  const spanLimits = SPAN_LIMITS.weekly;
  const placedErrors = ["elderlyProfileId", "serviceType", "startDate", "endDate", "slots"];
  const otherMessages = Object.keys(fieldErrors)
    .filter(function isNotPlaced(name) {
      return !placedErrors.includes(name);
    })
    .map(function toMessage(name) {
      return fieldErrors[name];
    });

  let missing = "";

  if (!form.elderlyProfileId) {
    missing = "Choose who the care is for.";
  } else if (!form.serviceType) {
    missing = "Choose a service.";
  } else if (isOneTime && !form.startDate) {
    missing = dateMode === "custom" ? "Choose a date." : "Choose a time.";
  } else if (!form.startDate) {
    missing = "Choose a start date.";
  } else if (isSpanOutOfRange) {
    missing = "Choose a last day 2 days to one year after the first.";
  } else if (!hasRequiredDates) {
    missing = "Choose how long the care runs.";
  } else if (!slots.length) {
    missing = isOneTime ? "Choose a time on that date." : "Choose at least one weekly time.";
  } else if (hasConflict) {
    missing = "Choose dates on which your family has no care booked yet.";
  }

  const costLine = visitCostLine(slots, caregiver?.hourlyRate, isOneTime);
  let submitLabel = "Send request";

  if (isValid && isOneTime && selectedEntry) {
    submitLabel = "Request " + formatCalendarDate(form.startDate) + ", " + formatSlot(selectedEntry[1]);
  } else if (isValid && firstVisitDate) {
    submitLabel = "Request " + plural(selectedOccurrenceDates.length, "visit") + " from " + formatCalendarDate(firstVisitDate);
  }

  const oneTimeValue = dateMode === "custom"
    ? CUSTOM_CHOICE
    : form.startDate && selectedEntry
      ? form.startDate + "|" + selectedEntry[1]
      : "";
  const loadStatus = loadingData ? "loading" : loadError ? "error" : "ready";
  const isFormReady = Boolean(caregiver) && loadStatus === "ready" && profiles.length > 0;

  return (
    <Modal
      isOpen={Boolean(caregiver)}
      variant="sheet"
      title={"Book " + (caregiver?.name || "caregiver")}
      className="booking-sheet"
      dirty={touched && !submitting}
      onClose={close}
      footer={isFormReady ? (
        <>
          <div className="booking-sheet__summary">
            {premiumRequired && (
              <PremiumRequiredNotice featureName="Booking a caregiver" returnTo="/caregivers" />
            )}
            {error && (
              <div className="alert alert--error" role="alert">
                <div>
                  {error}
                  {otherMessages.map(function renderMessage(message) {
                    return <span className="booking-sheet__line" key={message}>{message}</span>;
                  })}
                </div>
              </div>
            )}
            {isValid ? (
              <p className="booking-sheet__recap">
                <strong className="booking-sheet__what">
                  {serviceLabel(form.serviceType)} for {recipientName}
                </strong>
                <span className="booking-sheet__line">
                  {isOneTime ? (
                    <VisitTime date={form.startDate} slot={selectedEntry[1]} showLocal />
                  ) : (
                    <>
                      {weeklyPattern(slots.map(function toEntry(slot) {
                        return { day: slot.weekday, timeSlot: slot.startTime + "-" + slot.endTime };
                      })).join("; ")}
                      {" · "}
                      <VisitTime kind="date" value={form.startDate} weekday={false} />
                      {" to "}
                      <VisitTime kind="date" value={form.endDate} weekday={false} />
                      {" · first visit "}
                      <VisitTime date={firstVisitDate} slot={firstVisitSlot} showLocal />
                    </>
                  )}
                </span>
                {costLine && <span className="booking-sheet__line booking-sheet__cost">{costLine}</span>}
              </p>
            ) : (
              <p className="field__hint" id={formId + "-missing"}>{missing}</p>
            )}
          </div>
          <Button
            type="submit"
            form={formId}
            className="booking-sheet__submit"
            isLoading={submitting}
            disabled={!isValid || loadingData}
            aria-describedby={isValid ? undefined : formId + "-missing"}
          >
            {submitLabel}
          </Button>
        </>
      ) : undefined}
    >
      {caregiver && (
        <LoadState
          status={loadStatus}
          error={loadError ? apiMessage(loadError) : undefined}
          errorTitle="Your parents and bookings did not load"
          loadingLabel="Loading your parents and bookings"
          skeleton={<SkeletonText lines={5} />}
          onRetry={function retryLoad() {
            setLoadAttempt(function nextAttempt(attempt) {
              return attempt + 1;
            });
          }}
        >
          {profiles.length === 0 ? (
            <div className="alert alert--info">
              <div>
                <strong className="alert__title">Add a parent first</strong>
                A booking is always for one of your parents, and you can book for a parent whose
                profile you own or may edit. <Link to="/elderly-profiles">Open parents</Link>
              </div>
            </div>
          ) : (
            <form id={formId} className="booking-form" noValidate onSubmit={submit}>
              <p className="booking-form__intro">
                {typeof caregiver.hourlyRate === "number" && (
                  <>
                    <Money amount={caregiver.hourlyRate} /> per hour ·{" "}
                  </>
                )}
                Times are Bangladesh time
                {viewerSeesOwnTime ? ", with your own time underneath." : "."}
                <span className="booking-form__fee">
                  Paid to {firstName} directly; ProbashiCare does not collect it.
                </span>
              </p>

              {profiles.length > 1 && (
                <ChoiceChips
                  legend="Who is the care for?"
                  name={formId + "-recipient"}
                  value={form.elderlyProfileId}
                  disabled={submitting}
                  error={fieldErrors.elderlyProfileId}
                  onChange={function changeProfile(value) {
                    updateField("elderlyProfileId", value);
                  }}
                  options={profiles.map(function toOption(profile) {
                    return { value: profile._id, label: getRecipientName(profile) };
                  })}
                />
              )}

              <ChoiceChips
                legend="How often?"
                name={formId + "-type"}
                variant="segmented"
                value={form.bookingType}
                disabled={submitting}
                hint={selectedType?.description}
                onChange={chooseBookingType}
                options={BOOKING_TYPES.map(function toOption(type) {
                  return { value: type.value, label: type.label };
                })}
              />

              {supportedServices.length > 1 && (
                <ChoiceChips
                  legend="Which service?"
                  name={formId + "-service"}
                  value={form.serviceType}
                  disabled={submitting}
                  error={fieldErrors.serviceType}
                  onChange={function chooseService(value) {
                    updateField("serviceType", value);
                  }}
                  options={supportedServices.map(function toOption(type) {
                    return { value: type, label: serviceLabel(type) };
                  })}
                />
              )}

              {isOneTime ? (
                <>
                  <ChoiceChips
                    legend="When?"
                    name={formId + "-when"}
                    value={oneTimeValue}
                    disabled={submitting}
                    error={dateMode === "chips" ? fieldErrors.startDate || fieldErrors.slots : undefined}
                    hint={nextOptions.length
                      ? `The next times ${firstName} works on days your family has no care booked.`
                      : `${firstName} has no free time in the next two months on days your family has nothing booked. Try another date.`}
                    onChange={chooseNextTime}
                    options={[
                      ...nextOptions.map(function toOption(option) {
                        return {
                          value: option.date + "|" + option.timeSlot,
                          label: (
                            <SlotFace
                              title={<VisitTime kind="date" value={option.date} />}
                              date={option.date}
                              timeSlot={option.timeSlot}
                            />
                          ),
                        };
                      }),
                      { value: CUSTOM_CHOICE, label: "Another date…" },
                    ]}
                  />

                  {dateMode === "custom" && (
                    <>
                      <Input
                        label="Date of the visit"
                        type="date"
                        min={today()}
                        value={form.startDate}
                        disabled={submitting}
                        error={fieldErrors.startDate}
                        hint={workingPattern ? `${firstName} works ${workingPattern}, Bangladesh time.` : undefined}
                        autoFocus
                        onChange={function changeDate(event) {
                          changeStartDate(event.target.value);
                        }}
                      />
                      {form.startDate && (
                        visibleSlots.length ? (
                          <ChoiceChips
                            legend="Time on that date"
                            name={formId + "-slot"}
                            value={selectedEntry ? selectedEntry[0] + "|" + selectedEntry[1] : ""}
                            disabled={submitting}
                            error={fieldErrors.slots}
                            onChange={function chooseSlot(value) {
                              const slot = visibleSlots.find(function matchesSlot(entry) {
                                return entry.day + "|" + entry.startTime + "-" + entry.endTime === value;
                              });

                              if (slot) {
                                toggleSlot(slot);
                              }
                            }}
                            options={visibleSlots.map(function toOption(slot) {
                              const timeSlot = slot.startTime + "-" + slot.endTime;
                              return {
                                value: slot.day + "|" + timeSlot,
                                label: (
                                  <SlotFace
                                    title={<VisitTime kind="date" value={form.startDate} />}
                                    date={form.startDate}
                                    timeSlot={timeSlot}
                                  />
                                ),
                              };
                            })}
                          />
                        ) : (
                          <p className="booking-form__note" role="status">
                            {firstName} does not work on {pluralWeekday(dayForDate(form.startDate))}. Choose
                            another date.
                          </p>
                        )
                      )}
                    </>
                  )}
                </>
              ) : (
                <>
                  <ChoiceChips
                    className="booking-date-chips"
                    legend="Starting"
                    name={formId + "-start"}
                    value={dateMode === "custom" ? CUSTOM_CHOICE : form.startDate}
                    disabled={submitting}
                    error={dateMode === "chips" ? fieldErrors.startDate : undefined}
                    onChange={chooseStartDate}
                    options={[
                      ...startOptions.map(function toOption(date) {
                        return { value: date, label: formatCalendarDate(date) };
                      }),
                      { value: CUSTOM_CHOICE, label: "Another date…" },
                    ]}
                  />
                  {dateMode === "custom" && (
                    <Input
                      label="First day"
                      type="date"
                      min={today()}
                      value={form.startDate}
                      disabled={submitting}
                      error={fieldErrors.startDate}
                      autoFocus
                      onChange={function changeDate(event) {
                        changeStartDate(event.target.value);
                      }}
                    />
                  )}

                  <ChoiceChips
                    legend="For how long?"
                    name={formId + "-length"}
                    value={endMode === "custom" ? CUSTOM_CHOICE : durationWeeks ? String(durationWeeks) : ""}
                    disabled={submitting}
                    error={endMode === "chips" ? fieldErrors.endDate : undefined}
                    hint={endMode === "chips" && form.startDate && form.endDate
                      ? `The last day is ${formatCalendarDate(form.endDate)}.`
                      : undefined}
                    onChange={chooseDuration}
                    options={[
                      ...DURATION_CHOICES.weekly.map(function toOption(choice) {
                        return { value: String(choice.weeks), label: choice.label };
                      }),
                      { value: CUSTOM_CHOICE, label: "Another end date…" },
                    ]}
                  />
                  {endMode === "custom" && (
                    <Input
                      label="Last day"
                      type="date"
                      min={form.startDate ? addDays(form.startDate, spanLimits.min - 1) : today()}
                      max={form.startDate ? addDays(form.startDate, spanLimits.max - 1) : undefined}
                      value={form.endDate}
                      disabled={submitting}
                      error={fieldErrors.endDate || (isSpanOutOfRange ? "Choose a last day 2 days to one year after the first." : undefined)}
                      hint={spanLimits.rule}
                      autoFocus
                      onChange={function changeEndDate(event) {
                        updateField("endDate", event.target.value);
                      }}
                    />
                  )}

                  {form.startDate && form.endDate ? (
                    visibleSlots.length && !hasNoFreeWeeklyTime ? (
                      <ChoiceChips
                        legend="Which times each week?"
                        name={formId + "-weekly"}
                        multiple
                        value={Object.entries(form.selectedSlots).map(function toValue(entry) {
                          return entry[0] + "|" + entry[1];
                        })}
                        disabled={submitting}
                        error={fieldErrors.slots}
                        hint={bookedByWeekday.size
                          ? "A day that cannot be chosen already has care booked for your family in this period. Only one booking a day is possible for the whole family."
                          : "One time for each weekday."}
                        onChange={chooseWeeklySlots}
                        options={weeklySlotsFreeFirst.map(function toOption(slot) {
                          const timeSlot = slot.startTime + "-" + slot.endTime;
                          const booked = bookedByWeekday.get(slot.day) || [];
                          const sampleDate = getSelectedOccurrenceDates(form, [{ weekday: slot.day }])[0] || form.startDate;
                          return {
                            value: slot.day + "|" + timeSlot,
                            disabled: booked.length > 0,
                            label: (
                              <SlotFace
                                title={pluralWeekday(slot.day)}
                                date={sampleDate}
                                timeSlot={timeSlot}
                                note={booked.length ? "Already booked" : undefined}
                              />
                            ),
                          };
                        })}
                      />
                    ) : hasNoFreeWeeklyTime ? (
                      <p className="booking-form__note" role="status">
                        {firstName} has no free weekly times on these dates. Try another start date or caregiver.
                      </p>
                    ) : (
                      <p className="booking-form__note" role="status">
                        {firstName} does not work on any day in this period
                        {workingPattern ? ` (${workingPattern})` : ""}. Choose a longer period.
                      </p>
                    )
                  ) : (
                    <p className="booking-form__note">
                      Choose a start date and a length to see {firstName}&apos;s weekly times.
                    </p>
                  )}
                </>
              )}

              {hasConflict && (
                <div className="alert alert--error" role="alert">
                  <div>
                    Your family already has care booked on{" "}
                    {conflictingDates.slice(0, 4).map(function formatConflict(date) {
                      return formatCalendarDate(date);
                    }).join(", ")}
                    {conflictingDates.length > 4 ? ` and ${conflictingDates.length - 4} more` : ""}. Only one
                    booking a day is possible for the whole family, whichever parent it is for. Choose a
                    different date.
                  </div>
                </div>
              )}
            </form>
          )}
        </LoadState>
      )}
    </Modal>
  );
}
