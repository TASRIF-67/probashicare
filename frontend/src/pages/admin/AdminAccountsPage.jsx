import { useEffect, useState } from "react";
import { useSearchParams } from "react-router-dom";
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
import { ConfirmDialog } from "../../components/ui/ConfirmDialog.jsx";
import { LoadState } from "../../components/ui/LoadState.jsx";
import { PageHeader } from "../../components/ui/PageHeader.jsx";
import { StatusTag } from "../../components/ui/StatusTag.jsx";
import { useToast } from "../../context/ToastContext.jsx";
import { useAsync } from "../../hooks/useAsync.js";
import { getErrorMessage, plural } from "../../lib/format.js";
import { adminService } from "../../services/adminService.js";
import { normalizeApiError } from "../../services/api.js";

// The accounts endpoint returns up to 200 matches in one response, so paging is done here.
const ROWS_PER_PAGE = 20;

const VERIFICATION_OPTIONS = [
  { value: "all", label: "All" },
  { value: "verified", label: "Verified" },
  { value: "unverified", label: "Not verified" },
];

const SIGN_IN_LABELS = {
  email: "Email and password",
  google: "Google",
  "email-and-google": "Email and Google",
};

/**
 * Renders admin-only family account management inside the shared admin shell.
 * @param {void} _unused - This page accepts no props.
 * @returns {import("react").ReactElement} Toolbar, accounts table and the delete confirmation.
 * @sideEffects Loads family users and deletes confirmed unlinked accounts.
 */
export function AdminAccountsPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const [selectedUser, setSelectedUser] = useState(null);
  const [isDeleting, setIsDeleting] = useState(false);
  const [error, setError] = useState("");
  const { showToast } = useToast();
  const appliedSearch = useDebouncedValue(search.trim());

  const requestedFilter = searchParams.get("verification") || "all";
  const verificationFilter = VERIFICATION_OPTIONS.some((option) => option.value === requestedFilter)
    ? requestedFilter
    : "all";

  const accounts = useAsync(
    async () => (await adminService.listFamilyUsers(appliedSearch)).users || [],
    [appliedSearch],
    { isEmpty: () => false },
  );

  useEffect(() => {
    setPage(1);
  }, [appliedSearch, verificationFilter]);

  function changeVerification(value) {
    const next = new URLSearchParams(searchParams);

    if (value === "all") next.delete("verification");
    else next.set("verification", value);

    setSearchParams(next, { replace: true });
  }

  function clearFilters() {
    setSearch("");
    changeVerification("all");
  }

  /**
   * Permanently deletes the selected unlinked family account.
   * @param {void} _unused - Uses the selected user in component state.
   * @returns {Promise<void>}
   * @sideEffects Calls the deletion API, updates the list, and shows feedback.
   */
  async function handleDelete() {
    if (!selectedUser) return;
    setIsDeleting(true);
    setError("");
    try {
      const result = await adminService.deleteFamilyUser(selectedUser.id);
      accounts.setData((current) => (current || []).filter((item) => item.id !== result.deletedUserId));
      setSelectedUser(null);
      showToast("Family account deleted.", "success");
    } catch (requestError) {
      // Shown inside the dialog, next to the action that failed.
      setError(getErrorMessage(requestError, normalizeApiError(requestError).message));
    } finally {
      setIsDeleting(false);
    }
  }

  function closeDelete() {
    if (isDeleting) return;
    setSelectedUser(null);
    setError("");
  }

  const users = accounts.data || [];
  const visibleUsers = users.filter((familyUser) => {
    if (verificationFilter === "verified") return familyUser.isVerified;
    if (verificationFilter === "unverified") return !familyUser.isVerified;
    return true;
  });
  const pages = Math.max(1, Math.ceil(visibleUsers.length / ROWS_PER_PAGE));
  const currentPage = Math.min(page, pages);
  const pageUsers = visibleUsers.slice((currentPage - 1) * ROWS_PER_PAGE, currentPage * ROWS_PER_PAGE);
  const hasFilters = Boolean(search) || verificationFilter !== "all";
  const isReady = accounts.status === "ready";

  return (
    <>
      <PageHeader
        title="Family accounts"
        meta="Every family that has registered, with its email status and the parents linked to it."
        actions={
          <Button
            variant="secondary"
            onClick={() => accounts.reload({ silent: true })}
            isLoading={accounts.refreshing}
            disabled={accounts.status === "loading"}
          >
            Refresh
          </Button>
        }
      />

      <AdminToolbar
        label="Search and filter accounts"
        count={isReady ? plural(visibleUsers.length, "account") + (hasFilters ? " match" : "") : null}
      >
        <AdminSearch label="Search by name or email" value={search} onChange={setSearch} />
        <AdminFilterChips
          label="Filter by email status"
          name="account-verification"
          value={verificationFilter}
          onChange={changeVerification}
          options={VERIFICATION_OPTIONS}
        />
        {hasFilters && (
          <Button variant="ghost" onClick={clearFilters}>
            Clear filters
          </Button>
        )}
      </AdminToolbar>

      <LoadState
        status={isReady && visibleUsers.length === 0 ? "empty" : accounts.status}
        error={accounts.error}
        onRetry={accounts.reload}
        errorTitle="The accounts did not load"
        loadingLabel="Loading family accounts"
        skeleton={<AdminTableSkeleton />}
        empty={
          hasFilters
            ? {
                title: "No account matches these filters",
                body: "Search looks at the name and the email address.",
                action: (
                  <Button variant="secondary" onClick={clearFilters}>
                    Clear filters
                  </Button>
                ),
              }
            : { title: "No family accounts yet", body: "Families appear here as soon as they register." }
        }
      >
        {() => (
          <div className="admin-list">
            <div className="table-wrap">
              <table className="table table--compact table--stack">
                <thead>
                  <tr>
                    <th scope="col">Account</th>
                    <th scope="col">Email status</th>
                    <th scope="col">Sign-in</th>
                    <th scope="col" className="table__num">
                      Parents linked
                    </th>
                    <th scope="col">Joined</th>
                    <th scope="col" className="admin-th-action">
                      <span className="sr-only">Actions</span>
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {pageUsers.map((familyUser) => {
                    const linkedCount = familyUser.linkedElderlyProfileCount || 0;

                    return (
                      <tr key={familyUser.id}>
                        <th scope="row">
                          <AdminCell title={familyUser.name || "Unnamed account"} sub={familyUser.email} />
                        </th>
                        <td data-label="Email status">
                          <StatusTag status={familyUser.isVerified ? "verified" : "unverified"} domain="account" />
                        </td>
                        <td data-label="Sign-in">{SIGN_IN_LABELS[familyUser.authMethod] || "Email and password"}</td>
                        <td data-label="Parents linked" className="table__num">
                          {linkedCount}
                        </td>
                        <td data-label="Joined">
                          <AdminTimestamp value={familyUser.createdAt} />
                        </td>
                        <td className="admin-td-action">
                          {linkedCount > 0 ? (
                            <span className="admin-muted">Has linked parents</span>
                          ) : (
                            <Button
                              variant="ghost"
                              className="admin-delete button--flush-end"
                              aria-label={`Delete ${familyUser.email}`}
                              onClick={() => {
                                setError("");
                                setSelectedUser(familyUser);
                              }}
                            >
                              Delete
                            </Button>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            {pageUsers.some((familyUser) => familyUser.linkedElderlyProfileCount > 0) && (
              <p className="admin-caption">
                An account with linked parents holds care records, so it cannot be deleted from here.
              </p>
            )}
            <Pagination
              page={currentPage}
              pages={pages}
              total={visibleUsers.length}
              label="accounts"
              onPageChange={setPage}
            />
          </div>
        )}
      </LoadState>

      <ConfirmDialog
        open={Boolean(selectedUser)}
        title={`Delete ${selectedUser?.name || "this"} account?`}
        body={
          <>
            This permanently removes <strong>{selectedUser?.email}</strong> and any unused verification links. It
            cannot be undone.
          </>
        }
        confirmLabel="Delete account"
        cancelLabel="Keep account"
        tone="danger"
        busy={isDeleting}
        onConfirm={handleDelete}
        onCancel={closeDelete}
      >
        {error && (
          <div className="alert alert--error admin-dialog-field" role="alert">
            {error}
          </div>
        )}
      </ConfirmDialog>
    </>
  );
}
