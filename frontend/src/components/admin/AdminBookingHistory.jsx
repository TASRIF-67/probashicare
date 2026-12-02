import { useRef, useState } from "react";
import { Button } from "../Button.jsx";
import { Pagination } from "../Pagination.jsx";
import { LoadState } from "../ui/LoadState.jsx";
import { StatusTag } from "../ui/StatusTag.jsx";
import { VisitTime } from "../ui/VisitTime.jsx";
import { useAsync } from "../../hooks/useAsync.js";
import { getStatusLabel } from "../../lib/statusMap.js";
import { formatCount, humanize, plural } from "../../lib/format.js";
import { adminService } from "../../services/adminService.js";
import { AdminFilterChips, AdminTableSkeleton, AdminTimestamp, AdminToolbar } from "./AdminParts.jsx";
import { personName } from "../../lib/personName.js";

const ROWS_PER_PAGE = 20;
const BOOKING_STATUSES = ["pending", "accepted", "confirmed", "completed", "cancelled", "declined"];

/**
 * Displays read-only family-to-caregiver booking history for administrators.
 * @returns {import("react").ReactElement} Status filter, bookings table and pagination.
 * @sideEffects Loads protected admin booking pages when the filter or page changes.
 */
export function AdminBookingHistory() {
  const [status, setStatus] = useState("all");
  const [page, setPage] = useState(1);
  const history = useAsync(
    () =>
      adminService.listBookings({
        status,
        page,
        limit: ROWS_PER_PAGE,
      }),
    [status, page],
    { isEmpty: (data) => !data?.bookings?.length },
  );

  /**
   * Applies a status filter and returns to the first result page.
   * @param {string} nextStatus - Chosen booking status, or "all".
   * @returns {void}
   * @sideEffects Updates status and page state.
   */
  function changeStatus(nextStatus) {
    setStatus(nextStatus);
    setPage(1);
  }

  // Counts come from the server's summary; before the first answer the options carry no numbers.
  // The last summary is kept while the next page loads, so the labels do not flicker.
  const summaryRef = useRef(null);
  if (history.data?.summary) summaryRef.current = history.data.summary;
  if (history.status === "error") summaryRef.current = null;
  const summary = summaryRef.current;
  const statusOptions = [
    { value: "all", label: summary ? `All ${formatCount(summary.all)}` : "All" },
    ...BOOKING_STATUSES.map((value) => ({
      value,
      label: summary
        ? `${getStatusLabel("booking", value)} ${formatCount(summary[value] || 0)}`
        : getStatusLabel("booking", value),
    })),
  ];
  const pagination = history.data?.pagination;

  return (
    <section aria-label="Bookings">
      <AdminToolbar
        label="Filter bookings"
        count={pagination ? plural(pagination.total, "booking") : null}
      >
        <AdminFilterChips
          label="Filter by booking status"
          name="booking-status"
          value={status}
          onChange={changeStatus}
          options={statusOptions}
        />
        {status !== "all" && (
          <Button variant="ghost" onClick={() => changeStatus("all")}>
            Clear filter
          </Button>
        )}
      </AdminToolbar>

      <LoadState
        status={history.status}
        error={history.error}
        onRetry={history.reload}
        errorTitle="The bookings did not load"
        loadingLabel="Loading bookings"
        skeleton={<AdminTableSkeleton />}
        empty={
          status === "all"
            ? { title: "No bookings yet", body: "A booking appears here as soon as a family requests a caregiver." }
            : {
                title: `No bookings are ${getStatusLabel("booking", status).toLowerCase()}`,
                body: "Choose another status to see the rest.",
                action: (
                  <Button variant="secondary" onClick={() => changeStatus("all")}>
                    Show all bookings
                  </Button>
                ),
              }
        }
      >
        {() => (
          <div className="admin-list">
            <div className="table-wrap">
              <table className="table table--compact table--stack">
                <thead>
                  <tr>
                    <th scope="col">Family</th>
                    <th scope="col">Caregiver</th>
                    <th scope="col">Parent</th>
                    <th scope="col">Care</th>
                    <th scope="col">Dates</th>
                    <th scope="col" className="table__num">
                      Visits
                    </th>
                    <th scope="col">Requested</th>
                    <th scope="col">Status</th>
                  </tr>
                </thead>
                <tbody>
                  {history.data.bookings.map((booking) => {
                    const sameDay =
                      !booking.endDate || String(booking.endDate).slice(0, 10) === String(booking.startDate).slice(0, 10);

                    return (
                      <tr key={booking.id}>
                        <th scope="row" className="admin-td-nowrap">{booking.family?.name || "Unknown family"}</th>
                        <td data-label="Caregiver" className="admin-td-nowrap">{booking.caregiver?.name || "Unknown caregiver"}</td>
                        <td data-label="Parent" className="admin-td-nowrap">{personName(booking.elderlyProfile, "Not recorded")}</td>
                        <td data-label="Care" className="admin-td-nowrap">
                          <span className="admin-cell">
                            <span>{humanize(booking.serviceType)}</span>
                            <span className="admin-cell__sub">{humanize(booking.bookingType)}</span>
                          </span>
                        </td>
                        <td data-label="Dates" className="admin-td-nowrap">
                          <VisitTime kind="date" value={booking.startDate} weekday={false} />
                          {!sameDay && (
                            <>
                              {" – "}
                              <VisitTime kind="date" value={booking.endDate} weekday={false} />
                            </>
                          )}
                        </td>
                        <td data-label="Visits" className="table__num">
                          {formatCount(booking.occurrences?.length || 0)}
                        </td>
                        <td data-label="Requested">
                          <AdminTimestamp value={booking.createdAt} />
                        </td>
                        <td data-label="Status" className={booking.statusReason ? "admin-td-wrap admin-td-status" : undefined}>
                          <StatusTag status={booking.status} domain="booking" />
                          {booking.statusReason && (
                            <span className="admin-note admin-note--clamp" title={booking.statusReason}>
                              Reason given: {booking.statusReason}
                            </span>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            <Pagination
              page={pagination.page}
              pages={pagination.pages}
              total={pagination.total}
              label="bookings"
              disabled={history.refreshing}
              onPageChange={setPage}
            />
          </div>
        )}
      </LoadState>
    </section>
  );
}
