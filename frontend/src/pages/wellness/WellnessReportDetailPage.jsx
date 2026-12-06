import { Link, useParams } from "react-router-dom";
import { LoadState, SkeletonText } from "../../components/ui/LoadState.jsx";
import { PageHeader } from "../../components/ui/PageHeader.jsx";
import { StatusTag } from "../../components/ui/StatusTag.jsx";
import { ReportLetter } from "../../components/wellness/ReportLetter.jsx";
import { getElderlyName } from "../../components/wellness/reportLabels.js";
import { useAuth } from "../../context/AuthContext.jsx";
import { formatCalendarDate } from "../../lib/careTime.js";
import { useAsync } from "../../hooks/useAsync.js";
import { wellnessReportService } from "../../services/wellnessReportService.js";

/**
 * Displays one authorized visit report as a letter, for the caregiver who
 * wrote it or a linked family member.
 * @param {void} _unused - Route params and auth context supply page identity.
 * @returns {import("react").ReactElement} Read-only visit report.
 * @sideEffects Loads one report from the API.
 */
export function WellnessReportDetailPage() {
  const { reportId, profileId } = useParams();
  const { user } = useAuth();
  const isCaregiver = user?.role === "caregiver";
  const report = useAsync(() => wellnessReportService.getReport(reportId).then((data) => data.report), [reportId]);
  const loaded = report.data;
  const recipientId = loaded?.elderlyProfileId || profileId;
  const back = isCaregiver
    ? { to: "/caregiver/wellness-reports", label: "Reports" }
    : { to: `/wellness/${recipientId}`, label: "Health" };
  const isDraft = loaded?.status === "draft";

  return (
    <>
      <PageHeader
        className="report-detail-width report-detail-header"
        title={loaded?.visitDate ? `Visit report, ${formatCalendarDate(loaded.visitDate)}` : "Visit report"}
        meta={
          loaded && (
            <>
              {getElderlyName(loaded.elderly)}
              {isCaregiver && (
                <>
                  {" "}
                  <StatusTag status={loaded.status} domain="report" className="report-detail-header__status" />
                </>
              )}
            </>
          )
        }
        back={back}
        actions={
          isCaregiver && isDraft ? (
            <Link className="button button--primary" to={`/caregiver/wellness-reports/${loaded._id}/edit`}>
              Edit
            </Link>
          ) : null
        }
      />
      <LoadState
        status={report.status}
        error={report.error}
        onRetry={report.reload}
        loadingLabel="Loading the report"
        errorTitle="The report did not load"
        skeleton={<SkeletonText lines={8} />}
        className="report-detail-width"
      >
        {() => (
          <div className="report-detail-width">
            <ReportLetter report={loaded} showLocal={!isCaregiver} />
          </div>
        )}
      </LoadState>
    </>
  );
}
