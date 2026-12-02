import { useEffect, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { Button } from "../Button.jsx";
import { Input } from "../Input.jsx";
import { Modal } from "../Modal.jsx";
import { Select } from "../Select.jsx";
import { Textarea } from "../Textarea.jsx";
import { CalendarIcon } from "../Icons.jsx";
import { CareNote } from "../ui/CareNote.jsx";
import { ChoiceChips } from "../ui/ChoiceChips.jsx";
import { ConfirmDialog } from "../ui/ConfirmDialog.jsx";
import { LoadState, SkeletonRows } from "../ui/LoadState.jsx";
import { PageHeader } from "../ui/PageHeader.jsx";
import { StatusTag } from "../ui/StatusTag.jsx";
import { VisitTime } from "../ui/VisitTime.jsx";
import { getRecipientName, useRecipient } from "../../context/RecipientContext.jsx";
import { useToast } from "../../context/ToastContext.jsx";
import { useAsync } from "../../hooks/useAsync.js";
import {
  CARE_ZONE_LABEL,
  careNowInputValue,
  formatCareDateTime,
  formatLocalTime,
  isViewerInCareZone,
  toCareInputValue,
  toCareInstant,
} from "../../lib/careTime.js";
import { getErrorMessage } from "../../lib/format.js";
import { bookingService } from "../../services/bookingService.js";
import { doctorAppointmentService } from "../../services/doctorAppointmentService.js";
import { VisitMenu } from "./VisitMenu.jsx";

const EMPTY_FORM = {
  elderlyId: "",
  caregiverUserId: "",
  doctorName: "",
  specialty: "",
  clinicName: "",
  clinicAddress: "",
  contactPhone: "",
  appointmentDate: "",
  notes: "",
};

// The backend stores any specialty up to 120 characters; this list covers the common ones.
const DOCTOR_SPECIALTIES = [
  "General medicine",
  "Cardiology",
  "Diabetology",
  "Endocrinology",
  "Neurology",
  "Orthopedics",
  "Ophthalmology",
  "Nephrology",
  "Gastroenterology",
  "Pulmonology",
  "Dermatology",
  "Dentistry",
  "Psychiatry",
  "Geriatric medicine",
];

const OTHER_SPECIALTY = "__other__";
const NO_ESCORT = "none";
/* Bookings that make a caregiver part of a parent's care (mirrors the backend's escort rule). */
const CARING_BOOKING_STATUSES = ["accepted", "confirmed", "completed"];
const NEW_DOCTOR = "__new__";
const MAX_PREVIOUS_DOCTORS = 6;
const DOCTOR_FIELDS = ["doctorName", "specialty", "clinicName", "clinicAddress", "contactPhone"];

/**
 * Reads the parent's id from a populated or plain `elderlyId`.
 * @param {object} appointment - Appointment record.
 * @returns {string} Elderly profile id, or "".
 * @sideEffects None.
 */
function getAppointmentProfileId(appointment) {
  const value = appointment?.elderlyId;

  return String((value && typeof value === "object" ? value._id : value) || "");
}

/**
 * Checks whether a visit is still ahead of now.
 * @param {object} appointment - Appointment record.
 * @returns {boolean} True when the visit time has not passed.
 * @sideEffects Reads the current system time.
 */
function isAhead(appointment) {
  const appointmentTime = new Date(appointment.appointmentDate).getTime();

  return !Number.isNaN(appointmentTime) && appointmentTime >= Date.now();
}

/**
 * Checks whether an appointment belongs on the Upcoming tab: still ahead, and
 * either scheduled or left without an escort because the caregiver declined
 * (the family has to act on that, so it must not vanish into History).
 * @param {object} appointment - Appointment record.
 * @returns {boolean} True when the appointment is upcoming.
 * @sideEffects Reads the current system time.
 */
function isUpcoming(appointment) {
  return isAhead(appointment) && (appointment.status === "scheduled" || appointment.status === "rejected");
}

/**
 * A visit whose time has passed while it is still open (scheduled, or its
 * escort declined): it waits for "did it happen?".
 * @param {object} appointment - Appointment record.
 * @returns {boolean} True when the family still has to close it.
 * @sideEffects Reads the current system time.
 */
function isOpenPast(appointment) {
  return (appointment.status === "scheduled" || appointment.status === "rejected") && !isAhead(appointment);
}

/**
 * The escort the change sheet starts with: the current one, or nobody when the
 * caregiver declined (they cannot be asked again for this visit).
 * @param {object} appointment - Appointment record.
 * @returns {string} Caregiver user id, or "".
 * @sideEffects None.
 */
function initialEscortOf(appointment) {
  return appointment.status === "rejected" ? "" : String(appointment.caregiverUserId?._id || appointment.caregiverUserId || "");
}

/**
 * Builds the "Previous doctors" choices from the family's own visits: one entry
 * per doctor and clinic, newest details first. The chosen parent's own doctors
 * are offered; a parent with none yet is offered the family's other doctors.
 * @param {object[]} appointments - Every visit this family has recorded.
 * @param {string} profileId - Parent the new visit is for.
 * @returns {Array<{key: string, doctorName: string, specialty: string, clinicName: string, clinicAddress: string, contactPhone: string}>} Distinct doctors.
 * @sideEffects None.
 */
function buildPreviousDoctors(appointments, profileId) {
  const doctors = new Map();
  const newestFirst = [...appointments].sort(
    (left, right) => new Date(right.appointmentDate) - new Date(left.appointmentDate),
  );

  for (const appointment of newestFirst) {
    const doctorName = String(appointment.doctorName || "").trim();
    const clinicName = String(appointment.clinicName || "").trim();

    if (!doctorName) {
      continue;
    }

    const key = `${doctorName.toLowerCase()}|${clinicName.toLowerCase()}`;
    const isForProfile = getAppointmentProfileId(appointment) === profileId;

    if (!doctors.has(key)) {
      doctors.set(key, {
        key,
        doctorName,
        specialty: String(appointment.specialty || "").trim(),
        clinicName,
        clinicAddress: String(appointment.clinicAddress || "").trim(),
        contactPhone: String(appointment.contactPhone || "").trim(),
        isForProfile,
      });
    } else if (isForProfile) {
      doctors.get(key).isForProfile = true;
    }
  }

  const all = [...doctors.values()];
  const forProfile = all.filter((doctor) => doctor.isForProfile);

  // This parent's own doctors when there are any; otherwise whatever the family has on record.
  return (forProfile.length > 0 ? forProfile : all).slice(0, MAX_PREVIOUS_DOCTORS);
}

/**
 * Turns a phone number as written into a `tel:` link target.
 * @param {string} phone - Number as stored.
 * @returns {string} Digits and a leading plus only.
 * @sideEffects None.
 */
function toTelHref(phone) {
  return "tel:" + String(phone || "").replace(/[^\d+]/g, "");
}

/**
 * The caregivers who look after a parent (an accepted, confirmed or completed
 * booking): the only people who can be asked to go with them to a doctor.
 * @param {object[]} bookings - The family's bookings.
 * @param {string} profileId - The parent.
 * @returns {Array<{id: string, name: string}>} Possible escorts, once each.
 * @sideEffects None.
 */
function listCaringCaregivers(bookings, profileId) {
  const byId = new Map();

  for (const booking of bookings || []) {
    const bookingProfileId = String(booking.elderlyProfileId || booking.elderlyProfile?.id || "");
    const caregiverId = String(booking.caregiverId || booking.caregiver?.id || "");

    if (bookingProfileId === profileId && caregiverId && CARING_BOOKING_STATUSES.includes(booking.status)) {
      byId.set(caregiverId, { id: caregiverId, name: booking.caregiver?.name || "Caregiver" });
    }
  }

  return [...byId.values()];
}

/**
 * One doctor visit. What it offers depends on where it stands:
 * - ahead, scheduled: Change (time, escort, notes) and Cancel visit;
 * - ahead, escort declined: the caregiver's reason, then Choose another escort
 *   or Go without an escort (and Cancel visit);
 * - its time has passed but nobody closed it: "Did this visit happen?" Yes / No;
 * - completed or cancelled: Book a follow-up, and Delete from history.
 * @param {{appointment: object, isBusy: boolean, onChange: Function, onNoEscort: Function, onComplete: Function, onCancel: Function, onRemove: Function, onFollowUp: Function}} props - The visit and its actions.
 * @returns {import("react").ReactElement} Doctor visit row.
 * @sideEffects Calls supplied actions after button clicks.
 */
function AppointmentRow({ appointment, isBusy, onChange, onNoEscort, onComplete, onCancel, onRemove, onFollowUp }) {
  const escortName = appointment.caregiverUserId?.name || "";
  const isOpen = appointment.status === "scheduled" || appointment.status === "rejected";
  const isDeclined = appointment.status === "rejected";
  const isPast = !isAhead(appointment);
  const needsAnswer = isOpen && isPast;
  const doctor = appointment.doctorName;

  let tag = <StatusTag status={appointment.status} domain="doctor" />;
  let actions;

  if (needsAnswer) {
    tag = <StatusTag tone="attention" icon="clock" label="Did it happen?" />;
    actions = (
      <>
        <Button disabled={isBusy} onClick={() => onComplete(appointment)}>Yes, it happened</Button>
        <Button variant="secondary" disabled={isBusy} onClick={() => onCancel(appointment)}>No, it did not</Button>
      </>
    );
  } else if (isDeclined) {
    tag = <StatusTag tone="attention" icon="alert" label="Needs an escort" />;
    actions = (
      <>
        <Button disabled={isBusy} onClick={() => onChange(appointment)}>Choose another escort</Button>
        <Button variant="secondary" disabled={isBusy} onClick={() => onNoEscort(appointment)}>Go without an escort</Button>
        <VisitMenu
          label={`More actions for the visit to ${doctor}`}
          disabled={isBusy}
          items={[{ id: "cancel", label: "Cancel visit", tone: "danger", onSelect: () => onCancel(appointment) }]}
        />
      </>
    );
  } else if (isOpen) {
    actions = (
      <>
        <Button variant="secondary" disabled={isBusy} onClick={() => onChange(appointment)}>Change</Button>
        <VisitMenu
          label={`More actions for the visit to ${doctor}`}
          disabled={isBusy}
          items={[{ id: "cancel", label: "Cancel visit", tone: "danger", onSelect: () => onCancel(appointment) }]}
        />
      </>
    );
  } else {
    actions = (
      <>
        <Button variant="secondary" disabled={isBusy} onClick={() => onFollowUp(appointment)}>Book a follow-up</Button>
        <VisitMenu
          label={`More actions for the visit to ${doctor}`}
          disabled={isBusy}
          items={[{ id: "remove", label: "Delete from history", tone: "danger", onSelect: () => onRemove(appointment) }]}
        />
      </>
    );
  }

  return (
    <li className="panel doctor-visit">
      <div className="doctor-visit__col">
        <div className="doctor-visit__head">
          <span className="icon-tile" aria-hidden="true">
            <CalendarIcon size={18} />
          </span>
          <div className="doctor-visit__lead">
            <h3 className="doctor-visit__when">
              <VisitTime value={appointment.appointmentDate} zoneLabel="none" />
            </h3>
            <p className="doctor-visit__zone">
              {CARE_ZONE_LABEL}
              {!isViewerInCareZone(appointment.appointmentDate) && (
                <> · {formatLocalTime(appointment.appointmentDate)} for you</>
              )}
            </p>
          </div>
        </div>

        <p className="doctor-visit__doctor">
          {doctor}
          {appointment.specialty && <span className="doctor-visit__specialty">{appointment.specialty}</span>}
        </p>

        <div>{tag}</div>

        {needsAnswer && <p className="doctor-visit__ask">Did this visit happen? Close it so it moves to History.</p>}

        <div className="doctor-visit__actions">{actions}</div>
      </div>

      <div className="doctor-visit__col">
        {isDeclined && !isPast && (
          <div className="doctor-visit__declined">
            <CareNote text={appointment.statusReason} author={`${escortName || "The caregiver"} cannot go`} />
            <p className="doctor-visit__ask">
              The visit still stands. Ask another caregiver to go, or go without one.
            </p>
          </div>
        )}

        <dl className="doctor-facts">
          <div className="doctor-facts__row">
            <dt>Clinic</dt>
            <dd>{appointment.clinicName}</dd>
          </div>
          <div className="doctor-facts__row">
            <dt>Address</dt>
            <dd>{appointment.clinicAddress}</dd>
          </div>
          <div className="doctor-facts__row">
            <dt>Phone</dt>
            <dd>
              <a className="doctor-facts__phone" href={toTelHref(appointment.contactPhone)}>
                {appointment.contactPhone}
              </a>
            </dd>
          </div>
          <div className="doctor-facts__row">
            <dt>Escort</dt>
            <dd className="doctor-facts__escort">
              {escortName && !isDeclined ? (
                <>
                  {escortName}
                  {appointment.status === "scheduled" && !isPast && <StatusTag tone="info" label="Going" />}
                </>
              ) : (
                <span className="doctor-muted">{isDeclined ? "None yet" : "No escort"}</span>
              )}
            </dd>
          </div>
          {appointment.notes && (
            <div className="doctor-facts__row">
              <dt>Notes</dt>
              <dd>{appointment.notes}</dd>
            </div>
          )}
          {appointment.googleCalendarEventId && appointment.status === "scheduled" && (
            <div className="doctor-facts__row">
              <dt>Calendar</dt>
              <dd>In the shared Google Calendar</dd>
            </div>
          )}
        </dl>
      </div>
    </li>
  );
}

/**
 * Renders the family doctor-visit planner and history for the parent chosen in
 * the shell.
 * @param {void} _unused - This component accepts no props.
 * @returns {import("react").ReactElement} Visit list and the scheduling sheet.
 * @sideEffects Loads and changes appointments through authenticated APIs.
 */
export function DoctorAppointmentPlanner() {
  const { showToast } = useToast();
  const recipient = useRecipient();
  const profiles = recipient.profiles;
  const selectedProfileId = recipient.current?._id || "";
  const [searchParams] = useSearchParams();
  const selectedTab = searchParams.get("view") === "history" ? "history" : "upcoming";
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [busyAppointmentId, setBusyAppointmentId] = useState("");
  const [form, setForm] = useState(EMPTY_FORM);
  const [formErrors, setFormErrors] = useState({});
  const [doctorChoice, setDoctorChoice] = useState("");
  const [showDoctorFields, setShowDoctorFields] = useState(false);
  const [isOtherSpecialty, setIsOtherSpecialty] = useState(false);
  const [showMore, setShowMore] = useState(false);
  const [pendingAction, setPendingAction] = useState(null);
  // The visit being changed (time, escort, notes); null while scheduling a new one.
  const [editing, setEditing] = useState(null);

  // One request for the family's visits: the list is the chosen parent's, and
  // "Previous doctors" can draw on every visit the family has recorded.
  const visits = useAsync(
    async () => (await doctorAppointmentService.listAppointments()).appointments || [],
    [],
    { isEmpty: () => false, enabled: recipient.status === "ready" },
  );
  const reloadVisits = visits.reload;

  // Escort choices come from the family's own bookings: only a caregiver who looks
  // after the parent can be asked. A failure here must not block scheduling.
  const bookings = useAsync(
    async () => (await bookingService.listMyBookings()).bookings || [],
    [],
    { isEmpty: () => false, enabled: recipient.status === "ready" },
  );

  const allAppointments = visits.data || [];
  const appointments = allAppointments.filter(
    (appointment) => getAppointmentProfileId(appointment) === selectedProfileId,
  );
  const upcomingAppointments = [];
  const appointmentHistory = [];

  for (const appointment of appointments) {
    if (isUpcoming(appointment)) {
      upcomingAppointments.push(appointment);
    } else {
      appointmentHistory.push(appointment);
    }
  }

  // History reads newest first, except visits still waiting for "did it happen?",
  // which come first; upcoming stays soonest first (the API's order).
  appointmentHistory.reverse();
  appointmentHistory.sort((left, right) => Number(isOpenPast(right)) - Number(isOpenPast(left)));

  const visibleAppointments =
    selectedTab === "upcoming"
      ? upcomingAppointments
      : appointmentHistory;

  const formProfileId = editing ? getAppointmentProfileId(editing) : form.elderlyId || selectedProfileId;
  const caringCaregivers = listCaringCaregivers(bookings.data, formProfileId);
  const declinedEscortId = editing?.status === "rejected" ? String(editing.caregiverUserId?._id || "") : "";
  const previousDoctors = buildPreviousDoctors(allAppointments, formProfileId);
  const chosenDoctor = previousDoctors.find((doctor) => doctor.key === doctorChoice) || null;
  const hasDoctorErrors = DOCTOR_FIELDS.some((field) => formErrors[field]);
  const doctorFieldsVisible =
    previousDoctors.length === 0 || doctorChoice === NEW_DOCTOR || showDoctorFields || hasDoctorErrors;
  const specialtyOptions = DOCTOR_SPECIALTIES.includes(form.specialty) || !form.specialty || isOtherSpecialty
    ? DOCTOR_SPECIALTIES
    : [form.specialty, ...DOCTOR_SPECIALTIES];
  const selectedProfileName = recipient.current ? getRecipientName(recipient.current) : "";
  const formProfile = profiles.find((profile) => profile._id === formProfileId) || recipient.current;
  const formParentName = formProfile ? getRecipientName(formProfile) : "your parent";
  const isDirty = editing
    ? form.appointmentDate !== toCareInputValue(editing.appointmentDate)
      || form.notes !== (editing.notes || "")
      || form.caregiverUserId !== initialEscortOf(editing)
    : form.appointmentDate !== ""
      || form.notes !== ""
      || form.caregiverUserId !== ""
      || doctorChoice !== ""
      || DOCTOR_FIELDS.some((field) => form[field] !== "");

  // The notes disclosure opens by itself when it holds a value (a reopened sheet shows what was entered).
  useEffect(() => {
    if (form.notes) {
      setShowMore(true);
    }
  }, [form.notes]);

  /**
   * Updates a form value and clears its field error.
   * @param {import("react").ChangeEvent<HTMLInputElement|HTMLSelectElement|HTMLTextAreaElement>} event - Changed field.
   * @returns {void}
   * @sideEffects Updates component state.
   */
  function handleChange(event) {
    const fieldName = event.target.name;
    const fieldValue = event.target.value;

    setForm((currentForm) => ({
      ...currentForm,
      [fieldName]: fieldValue,
    }));
    setFormErrors((currentErrors) => ({
      ...currentErrors,
      [fieldName]: "",
      form: "",
    }));
  }

  /**
   * Fills the doctor and clinic fields from a previous visit, or clears them
   * for a doctor the family has not used before.
   * @param {string} choice - A previous doctor's key, or the "new doctor" value.
   * @returns {void}
   * @sideEffects Updates form state.
   */
  function chooseDoctor(choice) {
    const doctor = previousDoctors.find((entry) => entry.key === choice);

    setDoctorChoice(choice);
    setShowDoctorFields(false);
    setIsOtherSpecialty(false);
    setFormErrors((currentErrors) => {
      const next = { ...currentErrors, form: "" };
      for (const field of DOCTOR_FIELDS) next[field] = "";
      return next;
    });
    setForm((currentForm) => ({
      ...currentForm,
      doctorName: doctor?.doctorName || "",
      specialty: doctor?.specialty || "",
      clinicName: doctor?.clinicName || "",
      clinicAddress: doctor?.clinicAddress || "",
      contactPhone: doctor?.contactPhone || "",
    }));
  }

  /**
   * Changes the specialty from the list, or switches to a typed one.
   * @param {import("react").ChangeEvent<HTMLSelectElement>} event - Specialty selection.
   * @returns {void}
   * @sideEffects Updates form state.
   */
  function handleSpecialtySelect(event) {
    const value = event.target.value;

    setIsOtherSpecialty(value === OTHER_SPECIALTY);
    setForm((currentForm) => ({ ...currentForm, specialty: value === OTHER_SPECIALTY ? "" : value }));
    setFormErrors((currentErrors) => ({ ...currentErrors, specialty: "", form: "" }));
  }

  /**
   * Opens the scheduling sheet, optionally starting from an earlier visit.
   * @param {object} [fromAppointment] - A visit whose doctor and clinic are reused.
   * @returns {void}
   * @sideEffects Updates modal and form state.
   */
  function openModal(fromAppointment) {
    if (!selectedProfileId) {
      showToast(
        "Add a parent before scheduling a visit.",
        "info",
      );
      return;
    }

    const source = fromAppointment && fromAppointment.doctorName ? fromAppointment : null;

    setForm({
      ...EMPTY_FORM,
      elderlyId: selectedProfileId,
      ...(source
        ? {
            doctorName: source.doctorName || "",
            specialty: source.specialty || "",
            clinicName: source.clinicName || "",
            clinicAddress: source.clinicAddress || "",
            contactPhone: source.contactPhone || "",
          }
        : {}),
    });
    setDoctorChoice(
      source
        ? `${String(source.doctorName || "").trim().toLowerCase()}|${String(source.clinicName || "").trim().toLowerCase()}`
        : "",
    );
    setShowDoctorFields(false);
    setIsOtherSpecialty(false);
    setShowMore(false);
    setFormErrors({});
    setEditing(null);
    setIsModalOpen(true);
  }

  /**
   * Opens the sheet to change a visit that is still ahead: its time, who goes
   * with the parent, and the notes. The doctor and clinic stay as they are.
   * @param {object} appointment - The visit.
   * @returns {void}
   * @sideEffects Updates modal and form state.
   */
  function openEdit(appointment) {
    setEditing(appointment);
    setForm({
      ...EMPTY_FORM,
      elderlyId: getAppointmentProfileId(appointment),
      appointmentDate: toCareInputValue(appointment.appointmentDate),
      caregiverUserId: initialEscortOf(appointment),
      notes: appointment.notes || "",
    });
    setShowMore(Boolean(appointment.notes));
    setFormErrors({});
    setIsModalOpen(true);
  }

  /**
   * Closes and resets the scheduling dialog.
   * @returns {void}
   * @sideEffects Updates modal and form state.
   */
  function closeModal() {
    if (isSubmitting) {
      return;
    }

    setIsModalOpen(false);
    setFormErrors({});
    setEditing(null);
  }

  /**
   * Validates and creates an appointment.
   * @param {import("react").FormEvent<HTMLFormElement>} event - Form event.
   * @returns {Promise<void>}
   * @sideEffects Creates an appointment and may synchronize Calendar.
   */
  async function handleSubmit(event) {
    event.preventDefault();

    if (editing) {
      await saveChanges();
      return;
    }

    const errors = {};

    if (!form.elderlyId) {
      errors.elderlyId = "Choose who the visit is for.";
    }
    if (!form.doctorName.trim()) {
      errors.doctorName = "Enter the doctor's name.";
    }
    if (!form.specialty.trim()) {
      errors.specialty = "Choose a specialty.";
    }
    if (!form.clinicName.trim()) {
      errors.clinicName = "Enter the clinic or hospital.";
    }
    if (!form.clinicAddress.trim()) {
      errors.clinicAddress = "Enter the clinic address.";
    }
    if (!form.contactPhone.trim()) {
      errors.contactPhone = "Enter the clinic's phone number.";
    }
    if (!form.appointmentDate) {
      errors.appointmentDate = "Choose the date and time.";
    }

    if (Object.keys(errors).length > 0) {
      setFormErrors(errors);
      return;
    }

    setIsSubmitting(true);

    let result;

    try {
      result =
        await doctorAppointmentService.createAppointment({
          ...form,
          // The field is Bangladesh time: say so to the server ("…T10:00:00+06:00").
          appointmentDate: toCareInstant(form.appointmentDate),
          caregiverUserId:
            form.caregiverUserId || undefined,
        });
    } catch (error) {
      setFormErrors({
        form: getErrorMessage(error),
      });
      setIsSubmitting(false);
      return;
    }

    // The visit is saved. Close first; a failed refresh must never read as a failed save.
    setIsSubmitting(false);
    setIsModalOpen(false);
    setFormErrors({});
    showToast(
      `Visit to ${result.appointment?.doctorName || form.doctorName} scheduled for ${formatCareDateTime(
        result.appointment?.appointmentDate || toCareInstant(form.appointmentDate),
      )} ${CARE_ZONE_LABEL}.`,
      "success",
    );

    if (form.elderlyId !== selectedProfileId) {
      recipient.setCurrent(form.elderlyId);
    }

    reloadVisits({ silent: true });
  }

  /**
   * Saves the change sheet: only what changed is sent. After a decline, saving
   * with someone else (or nobody) puts the visit back on.
   * @returns {Promise<void>}
   * @sideEffects Calls the update API, shows a toast and reloads the visits.
   */
  async function saveChanges() {
    if (!form.appointmentDate) {
      setFormErrors({ appointmentDate: "Choose the date and time." });
      return;
    }

    const changes = {};
    const newTime = toCareInstant(form.appointmentDate);

    if (form.appointmentDate !== toCareInputValue(editing.appointmentDate)) changes.appointmentDate = newTime;
    if (form.notes !== (editing.notes || "")) changes.notes = form.notes;
    if (form.caregiverUserId !== initialEscortOf(editing) || editing.status === "rejected") {
      changes.caregiverUserId = form.caregiverUserId || null;
    }

    if (Object.keys(changes).length === 0) {
      setIsModalOpen(false);
      setEditing(null);
      return;
    }

    setIsSubmitting(true);

    let result;

    try {
      result = await doctorAppointmentService.updateAppointment(editing._id, changes);
    } catch (error) {
      setFormErrors({ form: getErrorMessage(error, "The change was not saved. Please try again.") });
      setIsSubmitting(false);
      return;
    }

    const escort = result.appointment?.caregiverUserId?.name || "";
    setIsSubmitting(false);
    setIsModalOpen(false);
    setEditing(null);
    showToast(
      escort
        ? `Visit changed. ${escort} has been told.`
        : "Visit changed. It goes ahead without an escort.",
      "success",
    );
    reloadVisits({ silent: true });
  }

  /**
   * After an escort declined: keep the visit, with nobody from ProbashiCare going.
   * @param {object} appointment - The visit.
   * @returns {Promise<void>}
   * @sideEffects Calls the update API, shows a toast and reloads the visits.
   */
  async function keepWithoutEscort(appointment) {
    setBusyAppointmentId(appointment._id);

    try {
      await doctorAppointmentService.updateAppointment(appointment._id, { caregiverUserId: null });
      showToast(`The visit to ${appointment.doctorName} stays on, without an escort.`, "success");
      reloadVisits({ silent: true });
    } catch (error) {
      showToast(getErrorMessage(error, "That did not save. Please try again."), "error");
    } finally {
      setBusyAppointmentId("");
    }
  }

  /**
   * Changes an appointment status.
   * @param {string} appointmentId - Appointment identifier.
   * @param {"completed"|"cancelled"} nextStatus - New status.
   * @returns {Promise<void>}
   * @sideEffects Updates through the API and reloads data.
   */
  async function handleStatusChange(
    appointmentId,
    nextStatus,
  ) {
    try {
      setBusyAppointmentId(appointmentId);
      await doctorAppointmentService.updateStatus(
        appointmentId,
        nextStatus,
      );
    } catch (error) {
      showToast(getErrorMessage(error), "error");
      setBusyAppointmentId("");
      return;
    }

    setBusyAppointmentId("");
    setPendingAction(null);
    showToast(
      nextStatus === "completed"
        ? "Visit marked as happened. It is in History."
        : `Visit cancelled.${pendingAction?.appointment?.caregiverUserId?.name && pendingAction.appointment.status === "scheduled" ? ` ${pendingAction.appointment.caregiverUserId.name} has been told.` : ""}`,
      "success",
    );
    reloadVisits({ silent: true });
  }

  /**
   * Removes an appointment after the in-app confirmation.
   * @param {string} appointmentId - Appointment identifier.
   * @returns {Promise<void>}
   * @sideEffects Deletes and reloads data.
   */
  async function handleDelete(appointmentId) {
    try {
      setBusyAppointmentId(appointmentId);
      await doctorAppointmentService.removeAppointment(
        appointmentId,
      );
    } catch (error) {
      showToast(getErrorMessage(error), "error");
      setBusyAppointmentId("");
      return;
    }

    setBusyAppointmentId("");
    setPendingAction(null);
    showToast("Deleted from history.", "success");
    reloadVisits({ silent: true });
  }

  function confirmPendingAction() {
    if (!pendingAction) return;

    if (pendingAction.type === "remove") {
      handleDelete(pendingAction.appointment._id);
    } else {
      handleStatusChange(pendingAction.appointment._id, pendingAction.type === "complete" ? "completed" : "cancelled");
    }
  }

  const pending = pendingAction?.appointment;
  const pendingEscort = pending?.caregiverUserId?.name || "";
  const pendingWhen = pending ? `${formatCareDateTime(pending.appointmentDate)} ${CARE_ZONE_LABEL}` : "";
  const confirmCopy = {
    complete: {
      title: `Did the visit to ${pending?.doctorName} happen?`,
      body: `${pendingWhen}. It moves to History as completed.`,
      confirmLabel: "Yes, it happened",
      cancelLabel: "Go back",
      tone: "default",
    },
    cancel: {
      title: pending && !isAhead(pending) ? `Close the visit to ${pending?.doctorName} as not happened?` : `Cancel the visit to ${pending?.doctorName}?`,
      body: `${pendingWhen}. It moves to History as cancelled.${
        pendingEscort && pending?.status === "scheduled" && isAhead(pending) ? ` ${pendingEscort} is told straight away.` : ""
      }`,
      confirmLabel: pending && !isAhead(pending) ? "It did not happen" : "Cancel visit",
      cancelLabel: "Keep visit",
      tone: "danger",
    },
    remove: {
      title: `Delete the visit to ${pending?.doctorName} from history?`,
      body: `${pendingWhen}. The record is deleted for good.`,
      confirmLabel: "Delete",
      cancelLabel: "Keep it",
      tone: "danger",
    },
  }[pendingAction?.type || "complete"];

  const scheduleLabel = form.appointmentDate
    ? `Schedule ${formatCareDateTime(toCareInstant(form.appointmentDate))}`
    : "Schedule visit";

  // ---- Page states that come before the list ----
  let status = visits.status;
  let error = visits.error;
  let onRetry = () => reloadVisits();

  if (recipient.status === "error") {
    status = "error";
    error = null;
    onRetry = () => recipient.reload();
  } else if (recipient.status !== "ready") {
    status = "loading";
  } else if (profiles.length === 0) {
    status = "empty";
  } else if (visits.status === "ready" && visibleAppointments.length === 0) {
    status = "empty";
  }

  const isListReady = recipient.status === "ready" && visits.status === "ready" && profiles.length > 0;
  const emptyCopy =
    profiles.length === 0
      ? {
          title: "Add a parent first",
          body: "Doctor visits are recorded for a parent. Add one, then schedule their visits here.",
          action: (
            <Link className="button button--primary" to="/elderly-profiles/new">
              Add a parent
            </Link>
          ),
        }
      : selectedTab === "upcoming"
        ? {
            title: `No upcoming doctor visits for ${selectedProfileName}`,
            body: "Schedule a visit once the date is agreed with the doctor. Past visits are under History.",
          }
        : {
            title: `No past doctor visits for ${selectedProfileName}`,
            body: "Completed, cancelled and past visits are kept here.",
          };

  return (
    <>
      <PageHeader
        title="Doctor visits"
        meta={
          selectedProfileName
            ? `For ${selectedProfileName}. Times are ${CARE_ZONE_LABEL}.`
            : `Times are ${CARE_ZONE_LABEL}.`
        }
        actions={isListReady && <Button onClick={() => openModal()}>Schedule visit</Button>}
      >
        {isListReady && (
          <nav className="tabs" aria-label="Doctor visits by time">
            <Link
              className="tabs__tab"
              to="?"
              replace
              aria-current={selectedTab === "upcoming" ? "page" : undefined}
            >
              Upcoming <span className="tabular">{upcomingAppointments.length}</span>
            </Link>
            <Link
              className="tabs__tab"
              to="?view=history"
              replace
              aria-current={selectedTab === "history" ? "page" : undefined}
            >
              History <span className="tabular">{appointmentHistory.length}</span>
            </Link>
          </nav>
        )}
      </PageHeader>

      <LoadState
        status={status}
        error={error}
        onRetry={onRetry}
        errorTitle="The doctor visits did not load"
        loadingLabel="Loading doctor visits"
        skeleton={<SkeletonRows count={3} />}
        empty={emptyCopy}
      >
        {() => (
          <ul className="doctor-list" aria-label={selectedTab === "upcoming" ? "Upcoming visits" : "Past visits"}>
            {visibleAppointments.map((appointment) => (
              <AppointmentRow
                key={appointment._id}
                appointment={appointment}
                isBusy={
                  busyAppointmentId === appointment._id
                }
                onChange={openEdit}
                onNoEscort={keepWithoutEscort}
                onComplete={(target) => setPendingAction({ type: "complete", appointment: target })}
                onCancel={(target) => setPendingAction({ type: "cancel", appointment: target })}
                onRemove={(target) => setPendingAction({ type: "remove", appointment: target })}
                onFollowUp={openModal}
              />
            ))}
          </ul>
        )}
      </LoadState>

      <ConfirmDialog
        open={Boolean(pendingAction)}
        title={confirmCopy.title}
        body={confirmCopy.body}
        confirmLabel={confirmCopy.confirmLabel}
        cancelLabel={confirmCopy.cancelLabel}
        tone={confirmCopy.tone}
        busy={Boolean(busyAppointmentId)}
        onConfirm={confirmPendingAction}
        onCancel={() => setPendingAction(null)}
      />

      <Modal
        isOpen={isModalOpen}
        variant="sheet"
        title={editing ? `Change the visit to ${editing.doctorName}` : "Schedule a doctor visit"}
        dirty={isDirty}
        onClose={closeModal}
        className="doctor-sheet"
        footer={
          <>
            <Button
              type="button"
              variant="secondary"
              disabled={isSubmitting}
              onClick={closeModal}
            >
              {isDirty ? "Discard" : "Cancel"}
            </Button>
            <Button type="submit" form="doctor-visit-form" isLoading={isSubmitting}>
              {editing ? "Save changes" : scheduleLabel}
            </Button>
          </>
        }
      >
        <form className="doctor-form" id="doctor-visit-form" noValidate onSubmit={handleSubmit}>
          {editing ? (
            <p className="doctor-form__for">
              For {formParentName} · {editing.doctorName}, {editing.clinicName}
            </p>
          ) : profiles.length > 1 ? (
            <ChoiceChips
              legend="Who is the visit for?"
              name="elderlyId"
              value={form.elderlyId}
              error={formErrors.elderlyId}
              onChange={(value) => {
                if (!value) return;
                // The escorts differ per parent, so the choice starts again.
                setForm((currentForm) => ({ ...currentForm, elderlyId: value, caregiverUserId: "" }));
                setFormErrors((currentErrors) => ({ ...currentErrors, elderlyId: "", form: "" }));
              }}
              options={profiles.map((profile) => ({ value: profile._id, label: getRecipientName(profile) }))}
            />
          ) : (
            formProfile && <p className="doctor-form__for">For {getRecipientName(formProfile)}</p>
          )}

          {!editing && previousDoctors.length > 0 && (
            <ChoiceChips
              legend="Previous doctors"
              name="previous-doctor"
              value={doctorChoice}
              hint="Choosing one fills in the specialty, clinic, address and phone."
              onChange={chooseDoctor}
              options={[
                ...previousDoctors.map((doctor) => ({
                  value: doctor.key,
                  // The clinic is added only when the same doctor is on record at two clinics.
                  label:
                    previousDoctors.filter((other) => other.doctorName === doctor.doctorName).length > 1
                      ? `${doctor.doctorName}, ${doctor.clinicName}`
                      : doctor.doctorName,
                })),
                { value: NEW_DOCTOR, label: "A new doctor…" },
              ]}
            />
          )}

          {!editing && chosenDoctor && !doctorFieldsVisible && (
            <div className="panel doctor-form__summary">
              <dl className="doctor-facts">
                <div className="doctor-facts__row">
                  <dt>Specialty</dt>
                  <dd>{form.specialty}</dd>
                </div>
                <div className="doctor-facts__row">
                  <dt>Clinic</dt>
                  <dd>{form.clinicName}</dd>
                </div>
                <div className="doctor-facts__row">
                  <dt>Address</dt>
                  <dd>{form.clinicAddress}</dd>
                </div>
                <div className="doctor-facts__row">
                  <dt>Phone</dt>
                  <dd>{form.contactPhone}</dd>
                </div>
              </dl>
              <Button type="button" variant="ghost" onClick={() => setShowDoctorFields(true)}>
                Change these details
              </Button>
            </div>
          )}

          {!editing && doctorFieldsVisible && (
            <div className="form-grid form-grid--two">
              <Input
                name="doctorName"
                label="Doctor's name"
                value={form.doctorName}
                error={formErrors.doctorName}
                onChange={handleChange}
                maxLength={120}
                autoComplete="off"
                aria-required="true"
              />
              <Select
                name="specialtyChoice"
                label="Specialty"
                placeholder="Choose a specialty"
                value={isOtherSpecialty ? OTHER_SPECIALTY : form.specialty}
                error={isOtherSpecialty ? undefined : formErrors.specialty}
                onChange={handleSpecialtySelect}
                aria-required="true"
              >
                {specialtyOptions.map((specialty) => (
                  <option value={specialty} key={specialty}>
                    {specialty}
                  </option>
                ))}
                <option value={OTHER_SPECIALTY}>Other…</option>
              </Select>
              {isOtherSpecialty && (
                <Input
                  name="specialty"
                  label="Other specialty"
                  value={form.specialty}
                  error={formErrors.specialty}
                  onChange={handleChange}
                  maxLength={120}
                  wide
                  aria-required="true"
                />
              )}
              <Input
                name="clinicName"
                label="Clinic or hospital"
                value={form.clinicName}
                error={formErrors.clinicName}
                onChange={handleChange}
                maxLength={150}
                aria-required="true"
              />
              <Input
                name="contactPhone"
                label="Clinic phone"
                type="tel"
                inputMode="tel"
                autoComplete="off"
                value={form.contactPhone}
                error={formErrors.contactPhone}
                onChange={handleChange}
                maxLength={30}
                aria-required="true"
              />
              <Input
                name="clinicAddress"
                label="Clinic address"
                value={form.clinicAddress}
                error={formErrors.clinicAddress}
                onChange={handleChange}
                maxLength={250}
                wide
                aria-required="true"
              />
            </div>
          )}

          <div className="doctor-form__when">
            <Input
              name="appointmentDate"
              type="datetime-local"
              label={`Date and time (${CARE_ZONE_LABEL})`}
              hint="The clinic's local time in Bangladesh, as the doctor gave it."
              min={careNowInputValue()}
              value={form.appointmentDate}
              error={formErrors.appointmentDate}
              onChange={handleChange}
              aria-required="true"
            />
            {form.appointmentDate && (
              <p className="doctor-form__echo" aria-live="polite">
                <VisitTime value={toCareInstant(form.appointmentDate)} showLocal />
              </p>
            )}
          </div>

          {/* Who goes with the parent: only the caregivers who look after them. */}
          {bookings.status === "loading" ? (
            <p className="doctor-form__escort-note">Finding the caregivers who look after {formParentName}…</p>
          ) : bookings.status === "error" ? (
            <div className="doctor-form__escort-note">
              <p>The caregivers did not load. You can save now; the visit will have no escort.</p>
              <Button type="button" variant="secondary" onClick={() => bookings.reload()}>
                Try again
              </Button>
            </div>
          ) : caringCaregivers.length === 0 ? (
            <p className="doctor-form__escort-note">
              No caregiver looks after {formParentName} yet, so nobody from ProbashiCare can go along. Book a
              caregiver first if you want one to go with them.
            </p>
          ) : (
            <ChoiceChips
              legend={`Who goes with ${formParentName}?`}
              name="caregiverUserId"
              value={form.caregiverUserId || NO_ESCORT}
              error={formErrors.caregiverUserId}
              hint={
                declinedEscortId
                  ? `${editing.caregiverUserId?.name || "The caregiver"} said they cannot go. Ask someone else, or go without an escort.`
                  : "Only caregivers who look after them. They are told straight away and can say no."
              }
              onChange={(value) => {
                setForm((currentForm) => ({ ...currentForm, caregiverUserId: value === NO_ESCORT ? "" : value }));
                setFormErrors((currentErrors) => ({ ...currentErrors, caregiverUserId: "", form: "" }));
              }}
              options={[
                ...caringCaregivers.map((caregiver) => ({
                  value: caregiver.id,
                  label: caregiver.id === declinedEscortId ? `${caregiver.name} (cannot go)` : caregiver.name,
                  disabled: caregiver.id === declinedEscortId,
                })),
                { value: NO_ESCORT, label: "No escort" },
              ]}
            />
          )}

          <details
            open={showMore}
            onToggle={(event) => setShowMore(event.currentTarget.open)}
          >
            <summary>{form.notes ? "Preparation notes" : "Add preparation notes"}</summary>
            <div className="form-grid doctor-form__more-body">
              <Textarea
                name="notes"
                label="Preparation notes"
                hint="Optional. What to bring or arrange: reports, medicines, transport."
                value={form.notes}
                onChange={handleChange}
                rows={3}
                maxLength={1000}
              />
            </div>
          </details>

          {formErrors.form && (
            <div className="alert alert--error" role="alert">
              {formErrors.form}
            </div>
          )}
        </form>
      </Modal>
    </>
  );
}
