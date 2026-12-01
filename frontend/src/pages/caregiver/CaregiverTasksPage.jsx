import { Link, useSearchParams } from "react-router-dom";
import { CaregiverChecklist } from "../../components/CaregiverChecklist.jsx";
import { ChoiceChips } from "../../components/ui/ChoiceChips.jsx";
import { LoadState } from "../../components/ui/LoadState.jsx";
import { PageHeader } from "../../components/ui/PageHeader.jsx";
import { useAsync } from "../../hooks/useAsync.js";
import { calendarDateKey, careDateKey } from "../../lib/careTime.js";
import { bookingService } from "../../services/bookingService.js";

const ASSIGNED_STATUSES = ["accepted", "confirmed"];

/**
 * Builds one entry per care recipient with an accepted booking, the one visited soonest first.
 * @param {object[]} bookings - The caregiver's bookings.
 * @returns {{id: string, name: string}[]} Recipients in visit order.
 * @sideEffects Reads the current date.
 */
function buildRecipients(bookings) {
  const todayKey = careDateKey();
  const recipients = [];

  for (const booking of bookings) {
    if (!ASSIGNED_STATUSES.includes(booking.status)) {
      continue;
    }

    const id = String(booking.elderlyProfileId || booking.elderlyProfile?.id || booking.elderlyProfile?._id || "");

    if (!id) {
      continue;
    }

    let recipient = recipients.find((entry) => entry.id === id);

    if (!recipient) {
      recipient = { id, name: booking.elderlyProfile?.name || "Care recipient", nextVisitKey: "" };
      recipients.push(recipient);
    }

    for (const occurrence of booking.occurrences || []) {
      const key = calendarDateKey(occurrence.date);

      if (key >= todayKey && (!recipient.nextVisitKey || key < recipient.nextVisitKey)) {
        recipient.nextVisitKey = key;
      }
    }
  }

  // Recipients with a coming visit first, soonest first; the rest keep their order.
  recipients.sort((left, right) => (left.nextVisitKey || "9999").localeCompare(right.nextVisitKey || "9999"));

  return recipients.map(({ id, name }) => ({ id, name }));
}

/**
 * The caregiver's tasks, one checklist per care recipient. The recipient is kept
 * in the address (`?recipient=<id>`) so Today and a booking can link straight to it.
 * @param {void} _unused - This page accepts no props.
 * @returns {import("react").ReactElement} Recipient switch and that recipient's checklist.
 * @sideEffects Loads the caregiver's bookings; the checklist loads and updates tasks.
 */
export function CaregiverTasksPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const recipients = useAsync(
    async () => buildRecipients((await bookingService.listCaregiverBookings()).bookings || []),
    [],
  );
  const list = recipients.data || [];
  const requestedId = searchParams.get("recipient") || "";
  const selected = list.find((recipient) => recipient.id === requestedId) || list[0] || null;

  /**
   * Opens another recipient's checklist.
   * @param {string} recipientId - Elderly profile id.
   * @returns {void}
   * @sideEffects Replaces the `recipient` query parameter.
   */
  function selectRecipient(recipientId) {
    const next = new URLSearchParams(searchParams);

    next.set("recipient", recipientId);
    setSearchParams(next, { replace: true });
  }

  return (
    <>
      <PageHeader title="Tasks" />
      <LoadState
        status={recipients.status}
        error={recipients.error}
        onRetry={recipients.reload}
        errorTitle="Your visits did not load"
        loadingLabel="Loading tasks"
        empty={{
          title: "No tasks yet",
          body: "When you accept a booking, the tasks the family sets for each visit appear here.",
          action: <Link className="button button--secondary" to="/caregiver/bookings">See bookings</Link>,
        }}
      >
        {() => (
          <div className="checklist-page">
            {list.length > 1 && (
              <ChoiceChips
                legend="Care recipient"
                hideLegend
                name="task-recipient"
                variant={list.length <= 3 ? "segmented" : "chips"}
                value={selected.id}
                onChange={selectRecipient}
                options={list.map((recipient) => ({ value: recipient.id, label: recipient.name }))}
              />
            )}
            {/* The key gives each recipient their own checklist instance: nothing carries over. */}
            <CaregiverChecklist
              key={selected.id}
              elderlyProfileId={selected.id}
              elderlyName={selected.name}
            />
          </div>
        )}
      </LoadState>
    </>
  );
}
