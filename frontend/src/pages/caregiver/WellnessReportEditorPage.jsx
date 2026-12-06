import { useEffect, useState } from "react";
import { Link, useNavigate, useParams, useSearchParams } from "react-router-dom";
import { ConfirmDialog } from "../../components/ui/ConfirmDialog.jsx";
import { LoadState, SkeletonText } from "../../components/ui/LoadState.jsx";
import { PageHeader } from "../../components/ui/PageHeader.jsx";
import { VisitTime } from "../../components/ui/VisitTime.jsx";
import { WellnessReportForm } from "../../components/wellness/WellnessReportForm.jsx";
import {
  formatBloodSugar,
  formatWeight,
  getReportFacts,
} from "../../components/wellness/reportLabels.js";
import { useToast } from "../../context/ToastContext.jsx";
import { calendarDateKey, careDateKey } from "../../lib/careTime.js";
import { normalizeApiError } from "../../services/api.js";
import { wellnessReportService } from "../../services/wellnessReportService.js";

const REPORTS_PATH = "/caregiver/wellness-reports";

/**
 * Creates or edits a caregiver wellness-report draft and confirms final submission.
 * @param {void} _unused - Route params provide the optional report identifier.
 * @returns {import("react").ReactElement} Caregiver report editor with confirmation dialog.
 * @sideEffects Loads assignments/report data, writes drafts, submits reports, shows toasts, navigates, and warns before unsaved work is lost (tab close and the back link).
 */
export function WellnessReportEditorPage() {
  const { reportId } = useParams();
  const [searchParams] = useSearchParams();
  const [state, setState] = useState({ loading: true, assignments: [], report: null, error: null });
  const [loadAttempt, setLoadAttempt] = useState(0);
  const [errors, setErrors] = useState({});
  const [isBusy, setIsBusy] = useState(false);
  const [pendingSubmission, setPendingSubmission] = useState(null);
  const [isDirty, setIsDirty] = useState(false);
  const [isLeaveOpen, setIsLeaveOpen] = useState(false);
  const { showToast } = useToast();
  const navigate = useNavigate();
  const assignmentParam = searchParams.get("assignment") || "";
  // Bookings link by person (`?profile=`): the visit's assignment is found here.
  const profileParam = searchParams.get("profile") || "";

  useEffect(() => {
    let isCurrent = true;

    /**
     * Loads the assignment choices and optional existing report.
     * @returns {Promise<void>}
     * @sideEffects Reads wellness APIs, updates page state, and may redirect.
     */
    async function loadEditor() {
      try {
        const assignmentData = await wellnessReportService.listAssignments();
        let reportData = {
          report: null,
        };

        if (reportId) {
          reportData = await wellnessReportService.getReport(reportId);
        }

        // "Write report" for a visit that already has a draft today carries on with
        // that draft instead of starting a second one. A failed check just starts a new report.
        const wantedAssignment = !reportId ? assignmentParam : "";
        const wantedProfile = !reportId ? profileParam : "";

        if (wantedAssignment || wantedProfile) {
          const draftData = await wellnessReportService
            .listMyReports({ status: "draft", page: 1, limit: 20 })
            .catch(() => null);
          const todayKey = careDateKey();
          const draft = (draftData?.reports || []).find((entry) => (
            (wantedAssignment
              ? String(entry.careAssignmentId) === String(wantedAssignment)
              : String(entry.elderlyProfileId) === String(wantedProfile))
            && (!entry.visitDate || calendarDateKey(entry.visitDate) === todayKey)
          ));

          if (!isCurrent) {
            return;
          }

          if (draft) {
            showToast("You had already started this report. Carry on from your draft.", "info");
            navigate(`${REPORTS_PATH}/${draft._id}/edit`, { replace: true });
            return;
          }
        }

        if (!isCurrent) {
          return;
        }

        if (reportData.report && reportData.report.status === "submitted") {
          navigate(`${REPORTS_PATH}/${reportData.report._id}`, { replace: true });
          return;
        }

        setState({
          loading: false,
          assignments: assignmentData.assignments,
          report: reportData.report,
          error: null,
        });
      } catch (error) {
        if (!isCurrent) {
          return;
        }

        setState((current) => {
          return {
            ...current,
            loading: false,
            error,
          };
        });
      }
    }

    loadEditor();

    return () => {
      isCurrent = false;
    };
  }, [navigate, reportId, loadAttempt, assignmentParam, profileParam, showToast]);

  // Unsaved work: the browser asks before the tab is closed or reloaded.
  useEffect(() => {
    if (!isDirty) {
      return undefined;
    }

    /**
     * Asks the browser to confirm leaving the page.
     * @param {BeforeUnloadEvent} event - Unload event.
     * @returns {string} Legacy return value some browsers still need.
     */
    function warnBeforeUnload(event) {
      event.preventDefault();
      event.returnValue = "";
      return "";
    }

    window.addEventListener("beforeunload", warnBeforeUnload);
    return () => window.removeEventListener("beforeunload", warnBeforeUnload);
  }, [isDirty]);

  /**
   * Intercepts the header's back link while there is unsaved work and asks
   * first. The link itself and the router are untouched: the click is stopped
   * before the link acts on it.
   * @param {import("react").MouseEvent<HTMLDivElement>} event - Click anywhere in the header, in the capture phase.
   * @returns {void}
   * @sideEffects May cancel the navigation and open the leave dialog.
   */
  function handleHeaderClickCapture(event) {
    if (!isDirty || !(event.target instanceof Element)) {
      return;
    }

    const link = event.target.closest("a[href]");

    if (!link || event.metaKey || event.ctrlKey || event.shiftKey || event.button !== 0) {
      return;
    }

    event.preventDefault();
    setIsLeaveOpen(true);
  }

  /**
   * Leaves the editor without saving, after the caregiver confirmed.
   * @returns {void}
   * @sideEffects Clears the unsaved flag and navigates to the reports list.
   */
  function handleLeave() {
    setIsDirty(false);
    setIsLeaveOpen(false);
    navigate(REPORTS_PATH);
  }

  /**
   * Loads the editor again after a failed load.
   * @returns {void}
   * @sideEffects Resets the load state and repeats the requests.
   */
  function retryLoad() {
    setState((current) => ({ ...current, loading: true, error: null }));
    setLoadAttempt((attempt) => attempt + 1);
  }

  /**
   * Persists the supplied values as a new or existing draft without managing busy state.
   * @param {Record<string, unknown>} values - Complete report request body (times carry the +06:00 offset).
   * @returns {Promise<object>} Created or updated report draft.
   * @sideEffects Calls the report API and updates local report state.
   */
  async function persistDraft(values) {
    let data;

    if (state.report) {
      data = await wellnessReportService.updateDraft(state.report._id, values);
    } else {
      data = await wellnessReportService.createReport(values);
    }

    setState((current) => {
      return {
        ...current,
        report: data.report,
      };
    });

    return data.report;
  }

  /**
   * Saves the current form as a draft and moves a new report onto its edit URL.
   * @param {Record<string, unknown>} values - Complete report request body.
   * @returns {Promise<void>}
   * @sideEffects Writes a report, displays feedback, and may replace the browser route.
   */
  async function handleSaveDraft(values) {
    setIsBusy(true);
    setErrors({});
    try {
      const report = await persistDraft(values);
      setIsDirty(false);
      showToast("Draft saved. The family cannot see it yet.", "success");
      if (!reportId) {
        navigate(`${REPORTS_PATH}/${report._id}/edit`, { replace: true });
      }
    } catch (error) {
      const normalized = normalizeApiError(error);
      setErrors({ ...(normalized.details || {}), form: normalized.message });
    } finally {
      setIsBusy(false);
    }
  }

  /**
   * Stores current values until the caregiver confirms irreversible submission.
   * @param {Record<string, unknown>} values - Complete report request body.
   * @param {{recipientName?: string, familyName?: string}} [context] - Names for the confirmation wording.
   * @returns {void}
   * @sideEffects Opens the submission confirmation dialog.
   */
  function handleRequestSubmit(values, context = {}) {
    setPendingSubmission({ values, ...context });
  }

  /**
   * Closes the submission confirmation dialog.
   * @returns {void}
   * @sideEffects Clears the pending form values from component state.
   */
  function handleCloseSubmission() {
    setPendingSubmission(null);
  }

  /**
   * Saves the latest form, submits it, and opens the read-only report detail.
   * @param {void} _unused - Uses values captured before opening the dialog.
   * @returns {Promise<void>}
   * @sideEffects Writes and submits a report, shows feedback, closes the dialog, and navigates.
   */
  async function handleConfirmSubmit() {
    setIsBusy(true);
    setErrors({});
    try {
      const draft = await persistDraft(pendingSubmission.values);
      await wellnessReportService.submitReport(draft._id);
      setIsDirty(false);
      setPendingSubmission(null);
      showToast("Report sent. The family has been notified.", "success");
      navigate(`${REPORTS_PATH}/${draft._id}`, { replace: true });
    } catch (error) {
      const normalized = normalizeApiError(error);
      setErrors({ ...(normalized.details || {}), form: normalized.message });
      setPendingSubmission(null);
    } finally {
      setIsBusy(false);
    }
  }

  const status = state.loading ? "loading" : state.error ? "error" : state.assignments.length || state.report ? "ready" : "empty";
  const pending = pendingSubmission?.values || null;
  const pendingFacts = pending
    ? [...getReportFacts(pending), formatBloodSugar(pending.vitals), formatWeight(pending.vitals)].filter(Boolean)
    : [];
  const sendLabel = pendingSubmission?.familyName ? `Send report to ${pendingSubmission.familyName}` : "Send report";

  return (
    <>
      <div onClickCapture={handleHeaderClickCapture}>
        <PageHeader
          className="report-editor-width"
          title={reportId ? "Continue report" : "Visit report"}
          back={{ to: REPORTS_PATH, label: "Reports" }}
        />
      </div>
      <LoadState
        status={status}
        error={state.error}
        onRetry={retryLoad}
        loadingLabel="Loading the report"
        errorTitle={reportId ? "The report did not load" : "The people you can report on did not load"}
        skeleton={<SkeletonText lines={6} />}
        className="report-editor-width"
        empty={{
          title: "No visit to report on yet",
          body: "A report is written for a person you are booked to visit. Once a booking is accepted, they appear here.",
          action: <Link className="button button--secondary" to="/caregiver/bookings">See bookings</Link>,
        }}
      >
        {() => (
          <WellnessReportForm
            report={state.report}
            assignments={state.assignments}
            errors={errors}
            isBusy={isBusy}
            initialAssignmentId={assignmentParam
              || (profileParam
                ? String(state.assignments.find((item) => String(item.elderlyProfileId) === profileParam && item.status !== "completed")?.id
                  || state.assignments.find((item) => String(item.elderlyProfileId) === profileParam)?.id
                  || "")
                : "")}
            onSaveDraft={handleSaveDraft}
            onRequestSubmit={handleRequestSubmit}
            onEdit={() => setIsDirty(true)}
          />
        )}
      </LoadState>
      <ConfirmDialog
        open={Boolean(pendingSubmission)}
        title={pendingSubmission?.recipientName ? `Send the report for ${pendingSubmission.recipientName}?` : "Send this report?"}
        body="The family will be notified and can read it straight away. Once sent, the report can no longer be edited."
        confirmLabel={sendLabel}
        cancelLabel="Keep editing"
        busy={isBusy}
        onConfirm={handleConfirmSubmit}
        onCancel={handleCloseSubmission}
      >
        {pending && (
          <dl className="report-confirm">
            <div>
              <dt>Checked in</dt>
              <dd><VisitTime value={pending.checkInAt} /></dd>
            </div>
            <div>
              <dt>Recorded</dt>
              <dd>{pendingFacts.join(" · ")}</dd>
            </div>
            <div>
              <dt>Observation</dt>
              <dd className="report-confirm__words">{pending.observations}</dd>
            </div>
          </dl>
        )}
      </ConfirmDialog>
      <ConfirmDialog
        open={isLeaveOpen}
        title="Leave without saving?"
        body="What you entered since the last save will be lost. Save a draft first to keep it."
        confirmLabel="Leave without saving"
        cancelLabel="Keep editing"
        tone="danger"
        onConfirm={handleLeave}
        onCancel={() => setIsLeaveOpen(false)}
      />
    </>
  );
}
