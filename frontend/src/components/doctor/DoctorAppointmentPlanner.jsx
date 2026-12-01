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
  toCareInstant,
} from "../../lib/careTime.js";
import { getErrorMessage } from "../../lib/format.js";
import { caregiverService } from "../../services/caregiverService.js";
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
 * Renders one family doctor-visit record.
 * @param {{appointment: object, isBusy: boolean, onComplete: Function, onCancel: Function, onRemove: Function, onScheduleAgain: Function}} props - Appointment data and actions.
 * @returns {import("react").ReactElement} Doctor visit row.
 * @sideEffects Calls supplied actions after button clicks.
 */
function AppointmentRow({
  appointment,
  isBusy,
  onComplete,
  onCancel,
  onRemove,
  onScheduleAgain,
}) {
  const escortName = appointment.caregiverUserId?.name || "";
  const isScheduled = appointment.status === "scheduled";
  const isDeclined = appointment.status === "rejected";
  const isOverdue = isScheduled && !isAhead(appointment);
  const menuItems = [
    { id: "again", label: "Schedule again", onSelect: () => onScheduleAgain(appointment) },
    ...(isScheduled ? [{ id: "cancel", label: "Cancel visit", onSelect: () => onCancel(appointment) }] : []),
    { id: "remove", label: "Remove", tone: "danger", onSelect: () => onRemove(appointment) },
  ];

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
          {appointment.doctorName}
          {appointment.specialty && <span className="doctor-visit__specialty">{appointment.specialty}</span>}
        </p>

        <div>
          {isOverdue ? (
            <StatusTag tone="attention" icon="clock" label="Not marked completed" />
          ) : isDeclined ? (
            <StatusTag tone="attention" icon="alert" label="Escort declined" />
          ) : (
            <StatusTag status={appointment.status} domain="doctor" />
          )}
        </div>

        <div className="doctor-visit__actions">
          {isScheduled && (
            <Button variant="secondary" disabled={isBusy} onClick={() => onComplete(appointment)}>
              Mark completed
            </Button>
          )}
          {isDeclined && (
            <Button disabled={isBusy} onClick={() => onScheduleAgain(appointment)}>
              Schedule again
            </Button>
          )}
          <VisitMenu
            label={`More actions for the visit to ${appointment.doctorName}`}
            disabled={isBusy}
            items={isDeclined ? menuItems.filter((item) => item.id !== "again") : menuItems}
          />
        </div>
      </div>

      <div className="doctor-visit__col">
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
              {escortName ? (
                <>
                  {escortName}
                  {isDeclined ? (
                    <StatusTag tone="attention" label="Declined" />
                  ) : isScheduled ? (
                    <StatusTag tone="info" label="Assigned" />
                  ) : null}
                </>
              ) : (
                <span className="doctor-muted">No caregiver assigned</span>
              )}
            </dd>
          </div>
          {appointment.notes && (
            <div className="doctor-facts__row">
              <dt>Notes</dt>
              <dd>{appointment.notes}</dd>
            </div>
          )}
          {appointment.googleCalendarEventId && isScheduled && (
            <div className="doctor-facts__row">
              <dt>Calendar</dt>
              <dd>In the shared Google Calendar</dd>
            </div>
          )}
        </dl>

        {isDeclined && (
          <>
            <CareNote text={appointment.statusReason} author={escortName || "The caregiver"} />
            <p className="doctor-visit__ask">
              This visit has no escort now. Schedule it again with another caregiver, or without one.
            </p>
          </>
        )}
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

  // One request for the family's visits: the list is the chosen parent's, and
  // "Previous doctors" can draw on every visit the family has recorded.
  const visits = useAsync(
    async () => (await doctorAppointmentService.listAppointments()).appointments || [],
    [],
    { isEmpty: () => false, enabled: recipient.status === "ready" },
  );
  const reloadVisits = visits.reload;

  // Escort choices. A failure here must not block scheduling: the escort is optional.
  const caregiverOptions = useAsync(
    async () => (await caregiverService.listCaregivers()).caregivers || [],
    [],
    { isEmpty: () => false, enabled: isModalOpen },
  );
  const caregivers = caregiverOptions.data || [];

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

  // History reads newest first; upcoming stays soonest first (the API's order).
  appointmentHistory.reverse();

  const visibleAppointments =
    selectedTab === "upcoming"
      ? upcomingAppointments
      : appointmentHistory;

  const formProfileId = form.elderlyId || selectedProfileId;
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
  const isDirty =
    form.appointmentDate !== ""
    || form.notes !== ""
    || form.caregiverUserId !== ""
    || doctorChoice !== ""
    || DOCTOR_FIELDS.some((field) => form[field] !== "");

  // The disclosure opens by itself when it holds a value (a reopened sheet shows what was entered).
  useEffect(() => {
    if (form.notes || form.caregiverUserId) {
      setShowMore(true);
    }
  }, [form.notes, form.caregiverUserId]);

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
  }

  /**
   * Validates and creates an appointment.
   * @param {import("react").FormEvent<HTMLFormElement>} event - Form event.
   * @returns {Promise<void>}
   * @sideEffects Creates an appointment and may synchronize Calendar.
   */
  async function handleSubmit(event) {
    event.preventDefault();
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
      nextStatus === "completed" ? "Visit marked completed." : "Visit cancelled.",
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
    showToast("Visit removed.", "success");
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
      title: `Mark the visit to ${pending?.doctorName} as completed?`,
      body: `${pendingWhen}. It moves to History and cannot be reopened.`,
      confirmLabel: "Mark completed",
      cancelLabel: "Not yet",
      tone: "default",
    },
    cancel: {
      title: `Cancel the visit to ${pending?.doctorName}?`,
      body: `${pendingWhen}. It moves to History as cancelled and cannot be reopened.${
        pendingEscort ? ` ${pendingEscort} is not told automatically, so let them know.` : ""
      }`,
      confirmLabel: "Cancel visit",
      cancelLabel: "Keep visit",
      tone: "danger",
    },
    remove: {
      title: `Remove the visit to ${pending?.doctorName}?`,
      body: `${pendingWhen}. This deletes the record for good.${
        pendingEscort && pending?.status === "scheduled"
          ? ` ${pendingEscort} is not told automatically, so let them know.`
          : ""
      }`,
      confirmLabel: "Remove visit",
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
                onComplete={(target) => setPendingAction({ type: "complete", appointment: target })}
                onCancel={(target) => setPendingAction({ type: "cancel", appointment: target })}
                onRemove={(target) => setPendingAction({ type: "remove", appointment: target })}
                onScheduleAgain={openModal}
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
        title="Schedule a doctor visit"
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
              {scheduleLabel}
            </Button>
          </>
        }
      >
        <form className="doctor-form" id="doctor-visit-form" noValidate onSubmit={handleSubmit}>
          {profiles.length > 1 ? (
            <ChoiceChips
              legend="Who is the visit for?"
              name="elderlyId"
              value={form.elderlyId}
              error={formErrors.elderlyId}
              onChange={(value) => {
                if (!value) return;
                setForm((currentForm) => ({ ...currentForm, elderlyId: value }));
                setFormErrors((currentErrors) => ({ ...currentErrors, elderlyId: "", form: "" }));
              }}
              options={profiles.map((profile) => ({ value: profile._id, label: getRecipientName(profile) }))}
            />
          ) : (
            formProfile && <p className="doctor-form__for">For {getRecipientName(formProfile)}</p>
          )}

          {previousDoctors.length > 0 && (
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

          {chosenDoctor && !doctorFieldsVisible && (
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

          {doctorFieldsVisible && (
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

          <details
            open={showMore}
            onToggle={(event) => setShowMore(event.currentTarget.open)}
          >
            <summary>Add an escort or preparation notes</summary>
            <div className="form-grid doctor-form__more-body">
              <Select
                name="caregiverUserId"
                label="Caregiver to go with them"
                hint={
                  caregiverOptions.status === "error"
                    ? "The caregiver list did not load. You can schedule now and the visit will have no escort."
                    : "Optional. The caregiver is told straight away and can decline."
                }
                value={form.caregiverUserId}
                onChange={handleChange}
                disabled={caregiverOptions.status !== "ready"}
              >
                <option value="">
                  {caregiverOptions.status === "loading" ? "Loading caregivers…" : "No escort"}
                </option>
                {caregivers.map((caregiver) => (
                  <option
                    key={caregiver._id}
                    value={caregiver._id}
                  >
                    {caregiver.name}
                  </option>
                ))}
              </Select>
              {caregiverOptions.status === "error" && (
                <div>
                  <Button type="button" variant="secondary" onClick={() => caregiverOptions.reload()}>
                    Load caregivers again
                  </Button>
                </div>
              )}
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
