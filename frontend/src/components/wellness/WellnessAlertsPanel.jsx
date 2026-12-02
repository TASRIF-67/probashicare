import { Fragment, useState } from "react";
import { Link } from "react-router-dom";
import { Button } from "../Button.jsx";
import { Modal } from "../Modal.jsx";
import { ChoiceChips } from "../ui/ChoiceChips.jsx";
import { LoadState } from "../ui/LoadState.jsx";
import { StatusTag } from "../ui/StatusTag.jsx";
import { VisitTime } from "../ui/VisitTime.jsx";
import { useToast } from "../../context/ToastContext.jsx";
import { getErrorMessage } from "../../lib/format.js";
import { wellnessAlertService } from "../../services/wellnessAlertService.js";
import { PremiumBlockGate } from "./PremiumBlockGate.jsx";

const SEVERITY_LABELS = { high: "High priority", medium: "Medium priority", low: "Low priority" };
const RESOLVE_REASONS = [
  "Spoke with the caregiver",
  "Spoke with the doctor",
  "Already being treated",
  "It was a one-off",
];

/**
 * One alert: how serious, what was noticed, which visits it came from, and
 * what can be done about it.
 * @param {{alert: object, profileId: string, busy: boolean, anyBusy: boolean, onAcknowledge?: (alert: object) => void, onResolve?: (alert: object) => void}} props - The alert, the parent it belongs to, busy flags and the two actions (omitted for a resolved alert).
 * @returns {import("react").ReactElement} List item.
 * @sideEffects Calls the action handlers.
 */
function AlertItem({ alert, profileId, busy, anyBusy, onAcknowledge, onResolve }) {
  const reports = alert.sourceReportIds || [];

  return (
    <li className="health-alert">
      <div className="health-alert__tags">
        <StatusTag status={alert.severity} domain="severity" label={SEVERITY_LABELS[alert.severity]} />
        {alert.status !== "active" && <StatusTag status={alert.status} domain="alert" />}
      </div>
      <h3 className="health-alert__title">{alert.title}</h3>
      <p className="health-alert__message">{alert.message}</p>
      {reports.length > 0 && (
        <p className="health-alert__sources">
          From {reports.length === 1 ? "the visit" : "visits"} on{" "}
          {reports.map((report, index) => (
            <Fragment key={report._id}>
              {index > 0 && ", "}
              <Link to={`/wellness/${profileId}/reports/${report._id}`}>
                <VisitTime kind="date" value={report.visitDate} weekday={false} />
              </Link>
            </Fragment>
          ))}
        </p>
      )}
      {alert.resolutionNote && <p className="health-alert__resolution">Resolved: {alert.resolutionNote}</p>}
      {(onAcknowledge || onResolve) && (
        <div className="health-alert__actions">
          {onAcknowledge && alert.status === "active" && (
            <Button isLoading={busy} disabled={anyBusy} onClick={() => onAcknowledge(alert)}>
              Acknowledge
            </Button>
          )}
          {onResolve && (
            <Button variant="secondary" disabled={anyBusy} onClick={() => onResolve(alert)}>
              Resolve
            </Button>
          )}
        </div>
      )}
    </li>
  );
}

/**
 * Health alerts for one parent, in one panel: the open ones (new first, then
 * those already seen) with Acknowledge and Resolve, and the resolved ones
 * behind a disclosure. A Premium block: shows one gate when the plan does not
 * include it.
 *
 * @param {{profileId: string, alerts: {status: string, data: object|null, error: unknown, reload: Function}, gated?: boolean}} props - The parent, the alerts as a `useAsync` result (the page owns the request so its number card shows the same count), and whether the plan does not include alerts.
 * @returns {import("react").ReactElement} Alerts panel.
 * @sideEffects Acknowledges and resolves alerts through the API; shows toasts.
 */
export function WellnessAlertsPanel({ profileId, alerts, gated = false }) {
  const { showToast } = useToast();
  const [busyAlertId, setBusyAlertId] = useState("");
  const [resolvingAlert, setResolvingAlert] = useState(null);
  const [resolutionNote, setResolutionNote] = useState("");
  const [isResolvedOpen, setIsResolvedOpen] = useState(false);
  const all = alerts.data?.alerts || [];
  const open = [
    ...all.filter((alert) => alert.status === "active"),
    ...all.filter((alert) => alert.status === "acknowledged"),
  ];
  const resolved = all.filter((alert) => alert.status === "resolved");
  const note = resolutionNote.trim();
  const isLoaded = !gated && (alerts.status === "ready" || alerts.status === "empty");

  /** Acknowledges one alert. @param {object} alert - Active alert. @returns {Promise<void>} @sideEffects Updates the API and list. */
  async function acknowledge(alert) {
    setBusyAlertId(alert._id);
    try {
      await wellnessAlertService.acknowledgeAlert(alert._id);
      showToast("Marked as seen.", "success");
      alerts.reload({ silent: true });
    } catch (error) {
      showToast(getErrorMessage(error), "error");
    } finally {
      setBusyAlertId("");
    }
  }

  /** Opens resolution input. @param {object} alert - Selected alert. @returns {void} @sideEffects Opens the sheet. */
  function openResolve(alert) {
    setResolvingAlert(alert);
    setResolutionNote("");
  }

  /** Closes resolution input. @returns {void} @sideEffects Closes the sheet. */
  function closeResolve() {
    if (!busyAlertId) {
      setResolvingAlert(null);
      setResolutionNote("");
    }
  }

  /** Resolves the selected alert. @returns {Promise<void>} @sideEffects Updates the API and list. */
  async function resolve() {
    if (!resolvingAlert || note.length < 3) {
      return;
    }

    setBusyAlertId(resolvingAlert._id);
    try {
      await wellnessAlertService.resolveAlert(resolvingAlert._id, note);
      showToast("Alert resolved.", "success");
      setResolvingAlert(null);
      setResolutionNote("");
      alerts.reload({ silent: true });
    } catch (error) {
      showToast(getErrorMessage(error), "error");
    } finally {
      setBusyAlertId("");
    }
  }

  return (
    <section className="panel health-alerts" id="health-alerts" aria-labelledby="health-alerts-heading">
      <h2 className="block__title" id="health-alerts-heading">
        Alerts
        {isLoaded && open.length > 0 && <span className="count">{open.length}</span>}
      </h2>

      {gated ? (
        <PremiumBlockGate>Alerts for repeated high readings, missed medicine or low mood are part of the Family plan.</PremiumBlockGate>
      ) : (
        <LoadState
          status={alerts.status === "empty" ? "ready" : alerts.status}
          error={alerts.error}
          onRetry={alerts.reload}
          loadingLabel="Loading alerts"
          errorTitle="Alerts did not load"
        >
          {() => (
            <>
              <p className="health-alerts__note">
                Raised automatically when recent reports repeat a pattern. A prompt to look, not a diagnosis.
              </p>
              {open.length > 0 ? (
                <ul className="health-alert-list">
                  {open.map((alert) => (
                    <AlertItem
                      key={alert._id}
                      alert={alert}
                      profileId={profileId}
                      busy={busyAlertId === alert._id}
                      anyBusy={Boolean(busyAlertId)}
                      onAcknowledge={acknowledge}
                      onResolve={openResolve}
                    />
                  ))}
                </ul>
              ) : (
                <p className="health-alerts__empty">No open alerts.</p>
              )}
              {resolved.length > 0 && (
                <details
                  className="health-resolved"
                  open={isResolvedOpen}
                  onToggle={(event) => setIsResolvedOpen(event.currentTarget.open)}
                >
                  <summary>Resolved alerts ({resolved.length})</summary>
                  <ul className="health-alert-list">
                    {resolved.map((alert) => (
                      <AlertItem key={alert._id} alert={alert} profileId={profileId} busy={false} anyBusy={false} />
                    ))}
                  </ul>
                </details>
              )}
            </>
          )}
        </LoadState>
      )}

      <Modal
        isOpen={Boolean(resolvingAlert)}
        variant="sheet"
        title="Resolve this alert?"
        dirty={Boolean(note)}
        onClose={closeResolve}
        footer={
          <>
            <Button variant="secondary" disabled={Boolean(busyAlertId)} onClick={closeResolve}>Keep open</Button>
            <Button isLoading={Boolean(busyAlertId)} disabled={note.length < 3} onClick={resolve}>Resolve alert</Button>
          </>
        }
      >
        <div className="stack">
          <p>{resolvingAlert?.title}. Resolving closes the alert and keeps your note with it.</p>
          <ChoiceChips
            legend="What was done?"
            name="resolution-note"
            allowOther
            otherInputLabel="What was done"
            value={resolutionNote}
            onChange={setResolutionNote}
            options={RESOLVE_REASONS}
          />
          {note.length < 3 && <p className="field__hint">Choose what was done to resolve the alert.</p>}
        </div>
      </Modal>
    </section>
  );
}
