import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { GroceryRequestForm } from "../../components/grocery/GroceryRequestModal.jsx";
import { LoadState } from "../../components/ui/LoadState.jsx";
import { PageHeader } from "../../components/ui/PageHeader.jsx";
import { useToast } from "../../context/ToastContext.jsx";
import { useAsync } from "../../hooks/useAsync.js";
import { getErrorMessage } from "../../lib/format.js";
import { groceryRequestService } from "../../services/groceryRequestService.js";

/**
 * The caregiver's new essentials request: choose the recipient, repeat the last
 * request or pick from the catalogue, and send it to the family.
 * @returns {import("react").ReactElement} Full-page caregiver request form.
 * @sideEffects Loads caregiver assignments and previous requests, creates a request, shows feedback, and navigates.
 */
export function CreateGroceryRequestPage() {
  const navigate = useNavigate();
  const { showToast } = useToast();
  const assignments = useAsync(() => groceryRequestService.listAssignments(), [], {
    isEmpty: (data) => !data?.assignments?.length,
  });
  // Only used to offer "Repeat last request"; the form works without it.
  const previous = useAsync(() => groceryRequestService.listCaregiverRequests({ page: 1, limit: 100 }), []);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState("");

  /**
   * Creates the request and returns to the essentials list.
   * @param {object} payload - Existing grocery request API contract.
   * @returns {Promise<boolean>} Whether the request was sent.
   * @sideEffects Calls the create API, shows a toast, and changes routes.
   */
  async function createRequest(payload) {
    setIsSubmitting(true);
    setError("");

    try {
      await groceryRequestService.createRequest(payload);
      showToast("Request sent to the family", "success");
      navigate("/caregiver/groceries?view=waiting");
      return true;
    } catch (requestError) {
      setError(getErrorMessage(requestError));
      return false;
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <>
      <PageHeader title="New essentials request" back={{ to: "/caregiver/groceries", label: "Essentials" }} />
      <LoadState
        status={assignments.status}
        error={assignments.error}
        onRetry={assignments.reload}
        loadingLabel="Loading the people you care for"
        empty={{
          title: "No one to ask for yet",
          body: "You can ask for essentials once you have a care visit booked or completed with a family.",
          action: (
            <Link className="button button--secondary" to="/caregiver/bookings">
              See your bookings
            </Link>
          ),
        }}
      >
        {() => (
          <>
            {previous.status === "error" && (
              <div className="alert alert--warning essentials-new__notice">
                <div>Your earlier requests did not load, so "Repeat last request" is not offered yet.</div>
                <button type="button" className="button button--secondary alert__action" onClick={() => previous.reload()}>
                  Try again
                </button>
              </div>
            )}
            <GroceryRequestForm
              assignments={assignments.data.assignments}
              previousRequests={previous.data?.requests || null}
              isSubmitting={isSubmitting}
              error={error}
              resetKey="grocery-request-page"
              onSubmit={createRequest}
            />
          </>
        )}
      </LoadState>
    </>
  );
}
