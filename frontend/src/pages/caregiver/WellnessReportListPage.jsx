import { useState } from "react";
import { Link } from "react-router-dom";
import { Pagination } from "../../components/Pagination.jsx";
import { LoadState } from "../../components/ui/LoadState.jsx";
import { PageHeader } from "../../components/ui/PageHeader.jsx";
import { StatusTag } from "../../components/ui/StatusTag.jsx";
import { VisitTime } from "../../components/ui/VisitTime.jsx";
import { getElderlyName, getReportFacts } from "../../components/wellness/reportLabels.js";
import { useAsync } from "../../hooks/useAsync.js";
import { wellnessReportService } from "../../services/wellnessReportService.js";

const REPORTS_PATH = "/caregiver/wellness-reports";
const DRAFT_LIMIT = 20;
const SENT_PAGE_SIZE = 10;

/**
 * One line that says what a report recorded, for scanning a list.
 * @param {object} report - Report from the API.
 * @returns {string} Recorded facts, or what is still to do for a draft.
 * @sideEffects None.
 */
function summarise(report) {
  const facts = getReportFacts(report);

  if (facts.length) {
    return facts.join(" · ");
  }

  return report.status === "draft" ? "Nothing recorded yet" : "";
}

/**
 * Lists the caregiver's drafts, then the reports already sent to families.
 * @param {void} _unused - This page accepts no props.
 * @returns {import("react").ReactElement} Caregiver report list.
 * @sideEffects Loads caregiver-owned drafts and one page of sent reports.
 */
export function WellnessReportListPage() {
  const [page, setPage] = useState(1);
  const drafts = useAsync(
    () => wellnessReportService.listMyReports({ status: "draft", page: 1, limit: DRAFT_LIMIT }),
    [],
    { isEmpty: (data) => data.reports.length === 0 },
  );
  const sent = useAsync(
    () => wellnessReportService.listMyReports({ status: "submitted", page, limit: SENT_PAGE_SIZE }),
    [page],
    { isEmpty: (data) => data.reports.length === 0 },
  );
  const hasDrafts = drafts.status === "ready";
  const draftTotal = hasDrafts ? drafts.data.pagination?.total ?? drafts.data.reports.length : 0;
  const draftsFailed = drafts.status === "error";

  return (
    <>
      <PageHeader
        title="Reports"
        actions={<Link className="button button--primary" to={`${REPORTS_PATH}/new`}>Write report</Link>}
      />

      <div className="report-list">
        {hasDrafts && (
          <section className="panel report-drafts" aria-labelledby="report-list-drafts">
            <h2 className="block__title" id="report-list-drafts">
              Drafts to finish <span className="count">{draftTotal}</span>
            </h2>
            <p className="report-drafts__note">Only you can see a draft until you send it.</p>
            <ul className="report-drafts__list">
              {drafts.data.reports.map((report) => (
                <li className="block__item" key={report._id}>
                  <div className="report-drafts__text">
                    <span className="report-drafts__name">{getElderlyName(report.elderly)}</span>
                    <span className="report-drafts__sub">
                      <VisitTime kind="date" value={report.visitDate} /> · {summarise(report)}
                    </span>
                  </div>
                  <Link className="button button--secondary" to={`${REPORTS_PATH}/${report._id}/edit`}>
                    Continue
                    <span className="sr-only"> the report for {getElderlyName(report.elderly)}</span>
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        )}
        {draftsFailed && (
          <section className="panel" aria-labelledby="report-list-drafts">
            <h2 className="block__title" id="report-list-drafts">Drafts</h2>
            <LoadState
              status="error"
              error={drafts.error}
              onRetry={drafts.reload}
              errorTitle="Your drafts did not load"
            />
          </section>
        )}

        <section className="report-sent" aria-labelledby="report-list-sent">
          <h2 className="report-sent__title" id="report-list-sent">
            Sent
            {sent.status === "ready" && (
              <span className="count count--neutral">{sent.data.pagination?.total ?? sent.data.reports.length}</span>
            )}
          </h2>
          <LoadState
            status={sent.status}
            error={sent.error}
            onRetry={sent.reload}
            loadingLabel="Loading sent reports"
            errorTitle="Your sent reports did not load"
            empty={{
              title: "No reports sent yet",
              body: "After a visit, write a report and send it. The family is notified and it is listed here.",
            }}
          >
            {() => (
              <>
                <div className="table-wrap">
                  <table className="table report-sent__table">
                    <thead>
                      <tr>
                        <th scope="col">For</th>
                        <th scope="col">Visit</th>
                        <th scope="col">Recorded</th>
                        <th scope="col">Status</th>
                      </tr>
                    </thead>
                    <tbody>
                      {sent.data.reports.map((report) => (
                        <tr className="report-sent__row" key={report._id}>
                          <th scope="row" className="report-sent__name">
                            <Link className="report-sent__link" to={`${REPORTS_PATH}/${report._id}`}>
                              {getElderlyName(report.elderly)}
                            </Link>
                          </th>
                          <td className="report-sent__date">
                            <VisitTime kind="date" value={report.visitDate} />
                          </td>
                          <td className="report-sent__summary">{summarise(report)}</td>
                          <td className="report-sent__status">
                            <StatusTag status={report.status} domain="report" />
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                <Pagination
                  page={sent.data.pagination?.page || page}
                  pages={sent.data.pagination?.pages || 1}
                  total={sent.data.pagination?.total || sent.data.reports.length}
                  label="reports"
                  disabled={sent.refreshing}
                  onPageChange={setPage}
                />
              </>
            )}
          </LoadState>
        </section>
      </div>
    </>
  );
}
