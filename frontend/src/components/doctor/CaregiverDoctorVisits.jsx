import { useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { Button } from "../Button.jsx";
import { CalendarIcon } from "../Icons.jsx";
import { CareNote } from "../ui/CareNote.jsx";
import { ChoiceChips } from "../ui/ChoiceChips.jsx";
import { ConfirmDialog } from "../ui/ConfirmDialog.jsx";
import { LoadState, SkeletonRows } from "../ui/LoadState.jsx";
import { PageHeader } from "../ui/PageHeader.jsx";
import { StatusTag } from "../ui/StatusTag.jsx";
import { VisitTime } from "../ui/VisitTime.jsx";
import { doctorAppointmentService } from "../../services/doctorAppointmentService.js";
import { useToast } from "../../context/ToastContext.jsx";
import { useAsync } from "../../hooks/useAsync.js";
import { CARE_ZONE_LABEL, formatCareDateTime } from "../../lib/careTime.js";
import { getErrorMessage } from "../../lib/format.js";
import { personName } from "../../lib/personName.js";

const DECLINE_REASONS = [
  "I have another visit at that time.",
  "I cannot reach the clinic in time.",
  "I am unwell that day.",
];

// For the caregiver, "rejected" is their own answer and "cancelled" is the family's.
const CAREGIVER_STATUS_LABELS = {
  rejected: "You declined",
  cancelled: "Cancelled by the family",
};

/**
 * Checks whether a scheduled appointment has not passed.
 * @param {object} appointment - Appointment record.
 * @returns {boolean} True when the appointment is upcoming.
 * @sideEffects Reads the current system time.
 */
function isUpcoming(appointment) {
  const appointmentTime = new Date(
    appointment.appointmentDate,
  ).getTime();

  return (
    !Number.isNaN(appointmentTime)
    && appointment.status === "scheduled"
    && appointmentTime >= Date.now()
  );
}

/**
 * Reads the parent's name from the appointment as the caregiver API returns it.
 * @param {object} appointment - Appointment record with a populated `elderlyId`.
 * @returns {string} Preferred or full name, or "" when it is not included.
 * @sideEffects None.
 */
function getRecipientLabel(appointment) {
  const profile = appointment?.elderlyId;

  if (!profile || typeof profile !== "object") {
    return "";
  }

  return personName(profile, "");
}

/**
 * Renders assigned doctor visits for an approved caregiver.
 * @param {void} _unused - This component accepts no props.
 * @returns {import("react").ReactElement} Caregiver escort schedule and history.
 * @sideEffects Loads and updates assigned appointments through authenticated APIs.
 */
export function CaregiverDoctorVisits() {
  const { showToast } = useToast();
  const [searchParams] = useSearchParams();
  const selectedTab = searchParams.get("view") === "history" ? "history" : "upcoming";
  const [busyAppointmentId, setBusyAppointmentId] = useState("");
  const [decliningAppointmentId, setDecliningAppointmentId] =
    useState("");
  const [completingAppointmentId, setCompletingAppointmentId] = useState("");
  const [rejectionReason, setRejectionReason] = useState("");
  const [reasonError, setReasonError] = useState("");

  /**
   * Loads visits assigned to the signed-in caregiver.
   */
  const visits = useAsync(
    async () => {
      const result =
        await doctorAppointmentService.listAppointments();
      const assignedAppointments = [];

      for (const appointment of result.appointments || []) {
        if (appointment.caregiverUserId) {
          assignedAppointments.push(appointment);
        }
      }

      return assignedAppointments;
    },
    [],
    { isEmpty: () => false },
  );
  const loadVisits = visits.reload;
  const appointments = visits.data || [];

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

  /**
   * Marks one escort visit as completed.
   * @param {string} appointmentId - Appointment identifier.
   * @returns {Promise<void>}
   * @sideEffects Updates through the API and reloads data.
   */
  async function markComplete(appointmentId) {
    try {
      setBusyAppointmentId(appointmentId);
      await doctorAppointmentService.updateStatus(
        appointmentId,
        "completed",
      );
    } catch (error) {
      showToast(getErrorMessage(error), "error");
      setBusyAppointmentId("");
      return;
    }

    setBusyAppointmentId("");
    setCompletingAppointmentId("");
    showToast(
      "Escort marked completed.",
      "success",
    );
    loadVisits({ silent: true });
  }

  /**
   * Opens a decline form for one visit.
   * @param {string} appointmentId - Appointment identifier.
   * @returns {void}
   * @sideEffects Updates decline-form state.
   */
  function beginDecline(appointmentId) {
    setDecliningAppointmentId(appointmentId);
    setRejectionReason("");
    setReasonError("");
  }

  /**
   * Closes and resets the decline form.
   * @returns {void}
   * @sideEffects Updates decline-form state.
   */
  function cancelDecline() {
    setDecliningAppointmentId("");
    setRejectionReason("");
    setReasonError("");
  }

  /**
   * Declines an escort assignment with a required reason.
   * @param {string} appointmentId - Appointment identifier.
   * @returns {Promise<void>}
   * @sideEffects Updates through the API and reloads data.
   */
  async function rejectVisit(appointmentId) {
    const trimmedReason = rejectionReason.trim();

    if (!trimmedReason) {
      setReasonError("Choose or write a reason. The family reads it.");
      return;
    }

    try {
      setBusyAppointmentId(appointmentId);
      await doctorAppointmentService.updateStatus(
        appointmentId,
        "rejected",
        trimmedReason,
      );
    } catch (error) {
      setReasonError(getErrorMessage(error));
      setBusyAppointmentId("");
      return;
    }

    setBusyAppointmentId("");
    cancelDecline();
    showToast(
      "The family can now see your reason.",
      "success",
    );
    loadVisits({ silent: true });
  }

  const isReady = visits.status === "ready";
  const declining = appointments.find((appointment) => appointment._id === decliningAppointmentId) || null;
  const completing = appointments.find((appointment) => appointment._id === completingAppointmentId) || null;

  return (
    <>
      <PageHeader
        title="Doctor visits"
        meta={`Visits a family has asked you to go to with their parent. Times are ${CARE_ZONE_LABEL}.`}
      >
        {isReady && (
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
        status={isReady && visibleAppointments.length === 0 ? "empty" : visits.status}
        error={visits.error}
        onRetry={visits.reload}
        errorTitle="Your doctor visits did not load"
        loadingLabel="Loading doctor visits"
        skeleton={<SkeletonRows count={3} />}
        empty={
          selectedTab === "upcoming"
            ? {
                title: "No doctor visits ahead",
                body: "When a family asks you to go with their parent to a doctor, the visit appears here.",
              }
            : {
                title: "No past doctor visits",
                body: "Visits you completed or declined, and visits a family cancelled, are kept here.",
              }
        }
      >
        {() => (
          <ul className="doctor-list" aria-label={selectedTab === "upcoming" ? "Upcoming visits" : "Past visits"}>
            {visibleAppointments.map((appointment) => {
              const isBusy =
                busyAppointmentId === appointment._id;
              const recipientLabel = getRecipientLabel(appointment);
              const isScheduled = appointment.status === "scheduled";
              const isOverdue = isScheduled && !isUpcoming(appointment);

              return (
                <li
                  className="panel doctor-visit"
                  key={appointment._id}
                >
                  <div className="doctor-visit__col">
                    <div className="doctor-visit__head">
                      <span className="icon-tile" aria-hidden="true">
                        <CalendarIcon size={18} />
                      </span>
                      <div className="doctor-visit__lead">
                        <h3 className="doctor-visit__when">
                          <VisitTime value={appointment.appointmentDate} zoneLabel="none" />
                        </h3>
                        <p className="doctor-visit__zone">{CARE_ZONE_LABEL}</p>
                      </div>
                    </div>

                    <p className="doctor-visit__doctor">
                      {appointment.doctorName}
                      {appointment.specialty && (
                        <span className="doctor-visit__specialty">{appointment.specialty}</span>
                      )}
                    </p>

                    <div>
                      {isOverdue ? (
                        <StatusTag tone="attention" icon="clock" label="Not marked completed" />
                      ) : (
                        <StatusTag
                          status={appointment.status}
                          domain="doctor"
                          label={CAREGIVER_STATUS_LABELS[appointment.status]}
                        />
                      )}
                    </div>

                    {/* Completed is offered once the visit's time has passed; before that, only "I cannot attend". */}
                    {isScheduled && (
                      <div className="doctor-visit__actions doctor-visit__actions--caregiver">
                        {isOverdue && (
                          <Button
                            disabled={isBusy}
                            onClick={() => setCompletingAppointmentId(appointment._id)}
                          >
                            Mark completed
                          </Button>
                        )}
                        {!isOverdue && (
                          <Button
                            variant="danger-quiet"
                            disabled={isBusy}
                            onClick={() =>
                              beginDecline(appointment._id)
                            }
                          >
                            I cannot attend
                          </Button>
                        )}
                      </div>
                    )}
                  </div>

                  <div className="doctor-visit__col">
                    <dl className="doctor-facts">
                      {recipientLabel && (
                        <div className="doctor-facts__row">
                          <dt>With</dt>
                          <dd>{recipientLabel}</dd>
                        </div>
                      )}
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
                          <a
                            className="doctor-facts__phone"
                            href={"tel:" + String(appointment.contactPhone || "").replace(/[^\d+]/g, "")}
                          >
                            {appointment.contactPhone}
                          </a>
                        </dd>
                      </div>
                    </dl>

                    <CareNote text={appointment.notes} author="Notes from the family" />

                    {appointment.status === "rejected" && (
                      <CareNote text={appointment.statusReason} author="Your reason" />
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </LoadState>

      <ConfirmDialog
        open={Boolean(completing)}
        title={completing ? `Mark the visit to ${completing.doctorName} as completed?` : "Mark completed?"}
        body={
          completing
            ? `${formatCareDateTime(completing.appointmentDate)} ${CARE_ZONE_LABEL}. The family sees it as completed. This cannot be reopened.`
            : ""
        }
        confirmLabel="Mark completed"
        cancelLabel="Not yet"
        busy={Boolean(busyAppointmentId)}
        onConfirm={() => markComplete(completingAppointmentId)}
        onCancel={() => setCompletingAppointmentId("")}
      />

      <ConfirmDialog
        open={Boolean(declining)}
        title={declining ? `Tell the family you cannot go to ${declining.doctorName}?` : "Decline this visit?"}
        body={
          declining
            ? `${formatCareDateTime(declining.appointmentDate)} ${CARE_ZONE_LABEL}. The family reads your reason and has to find someone else. You cannot take this visit back afterwards.`
            : ""
        }
        confirmLabel="Send to the family"
        cancelLabel="Keep the visit"
        tone="danger"
        busy={Boolean(busyAppointmentId)}
        onConfirm={() => rejectVisit(decliningAppointmentId)}
        onCancel={cancelDecline}
      >
        <ChoiceChips
          className="doctor-dialog-field"
          legend="Why can you not go?"
          name="decline-reason"
          allowOther
          otherInputLabel="Reason for the family"
          otherPlaceholder="A short reason the family can act on"
          value={rejectionReason}
          error={reasonError}
          onChange={(value) => {
            setRejectionReason(String(value).slice(0, 1000));
            setReasonError("");
          }}
          options={DECLINE_REASONS}
        />
      </ConfirmDialog>
    </>
  );
}
