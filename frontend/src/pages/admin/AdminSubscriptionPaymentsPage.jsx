import { useState } from "react";
import { AdminBusinessAnalytics } from "../../components/admin/AdminBusinessAnalytics.jsx";
import {
  AdminCell,
  AdminFilterChips,
  AdminSearch,
  AdminTableSkeleton,
  AdminTimestamp,
  AdminToolbar,
  useDebouncedValue,
} from "../../components/admin/AdminParts.jsx";
import { Button } from "../../components/Button.jsx";
import { Pagination } from "../../components/Pagination.jsx";
import { LoadState } from "../../components/ui/LoadState.jsx";
import { Money } from "../../components/ui/Money.jsx";
import { PageHeader } from "../../components/ui/PageHeader.jsx";
import { StatusTag } from "../../components/ui/StatusTag.jsx";
import { useAsync } from "../../hooks/useAsync.js";
import { humanize, plural } from "../../lib/format.js";
import { getStatusLabel } from "../../lib/statusMap.js";
import { adminService } from "../../services/adminService.js";

const ROWS_PER_PAGE = 20;
const STATUS_OPTIONS = ["all", "pending", "completed", "failed", "cancelled", "refunded"].map((value) => ({
  value,
  label: value === "all" ? "All" : getStatusLabel("payment", value),
}));

/**
 * Displays subscription payments to an administrator: a summary, then every
 * payment attempt with its references, family, plan, time, status and amount.
 * @returns {import("react").ReactElement} Summary and filterable payments table.
 * @sideEffects Loads Admin-only payment data when the filters or page change.
 */
export function AdminSubscriptionPaymentsPage() {
  const [status, setStatus] = useState("all");
  const [searchInput, setSearchInput] = useState("");
  const [page, setPage] = useState(1);
  const search = useDebouncedValue(searchInput.trim());

  const request = useAsync(
    () =>
      adminService.listSubscriptionPayments({
        status,
        search,
        page,
        limit: ROWS_PER_PAGE,
      }),
    [status, search, page],
    { isEmpty: (data) => !data?.payments?.length },
  );

  function changeStatus(nextStatus) {
    setPage(1);
    setStatus(nextStatus);
  }

  function changeSearch(value) {
    setPage(1);
    setSearchInput(value);
  }

  function clearFilters() {
    setPage(1);
    setStatus("all");
    setSearchInput("");
  }

  const hasFilters = status !== "all" || Boolean(searchInput);
  const pagination = request.data?.pagination;

  return (
    <>
      <PageHeader
        title="Payments"
        meta="Subscription payments from families. These are sandbox payments: no real money moves."
      />

      <AdminBusinessAnalytics>
      <section className="admin-payments" aria-labelledby="admin-payments-title">
        <h2 className="admin-section-title" id="admin-payments-title">
          All payments
        </h2>
        <div>
          <AdminToolbar
            label="Search and filter payments"
            count={pagination ? plural(pagination.total, "payment") + (hasFilters ? " match" : "") : null}
          >
            <AdminSearch
              label="Search by transaction reference"
              value={searchInput}
              onChange={changeSearch}
            />
            <AdminFilterChips
              label="Filter by payment status"
              name="payment-status"
              value={status}
              onChange={changeStatus}
              options={STATUS_OPTIONS}
            />
            {hasFilters && (
              <Button variant="ghost" onClick={clearFilters}>
                Clear filters
              </Button>
            )}
          </AdminToolbar>

          <LoadState
            status={request.status}
            error={request.error}
            onRetry={request.reload}
            errorTitle="The payments did not load"
            loadingLabel="Loading payments"
            skeleton={<AdminTableSkeleton />}
            empty={
              hasFilters
                ? {
                    title: "No payment matches these filters",
                    body: "Search looks at the transaction reference only, not the family's name or email.",
                    action: (
                      <Button variant="secondary" onClick={clearFilters}>
                        Clear filters
                      </Button>
                    ),
                  }
                : { title: "No payments yet", body: "Each payment attempt appears here as soon as a family starts one." }
            }
          >
            {() => (
              <div className="admin-list">
                <div className="table-wrap">
                  <table className="table table--compact table--stack">
                    <thead>
                      <tr>
                        <th scope="col">Family</th>
                        <th scope="col">Plan</th>
                        <th scope="col">Reference</th>
                        <th scope="col">Date</th>
                        <th scope="col">Status</th>
                        <th scope="col" className="table__num">
                          Amount
                        </th>
                      </tr>
                    </thead>
                    <tbody>
                      {request.data.payments.map((payment) => (
                        <tr key={payment._id}>
                          <th scope="row">
                            <AdminCell
                              title={payment.family?.name || "Deleted family account"}
                              sub={payment.family?.email || "Email no longer available"}
                            />
                          </th>
                          <td data-label="Plan">
                            <span className="admin-cell">
                              <span>{payment.planSnapshot?.name || "Plan not recorded"}</span>
                              <span className="admin-cell__sub">
                                {payment.provider === "stripe" ? "Stripe sandbox" : humanize(payment.paymentMethod)}
                              </span>
                            </span>
                          </td>
                          <td data-label="Reference" className="admin-td-wrap">
                            <span className="admin-cell">
                              <span className="admin-mono">{payment.transactionReference}</span>
                              {payment.confirmationReference ? (
                                <span className="admin-cell__sub admin-mono">{payment.confirmationReference}</span>
                              ) : (
                                <span className="admin-cell__sub">No confirmation reference</span>
                              )}
                            </span>
                          </td>
                          <td data-label="Date">
                            <AdminTimestamp value={payment.completedAt || payment.createdAt} />
                          </td>
                          <td data-label="Status">
                            <StatusTag status={payment.status} domain="payment" />
                          </td>
                          <td data-label="Amount" className="table__num">
                            <Money amount={payment.amount} />
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                <Pagination
                  page={pagination.page}
                  pages={pagination.pages}
                  total={pagination.total}
                  label="payments"
                  onPageChange={setPage}
                />
              </div>
            )}
          </LoadState>
        </div>
      </section>
      </AdminBusinessAnalytics>
    </>
  );
}
