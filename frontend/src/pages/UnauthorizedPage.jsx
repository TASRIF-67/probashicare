import { Link } from "react-router-dom";
import { PageHeader } from "../components/ui/PageHeader.jsx";
import { useAuth } from "../context/AuthContext.jsx";
import { getHomePath } from "../hooks/useAuthRedirect.js";

const ROLE_NAMES = {
  family: "family",
  caregiver: "caregiver",
  admin: "administrator",
};

const HOME_LABELS = {
  "/dashboard": "Go to Today",
  "/onboarding": "Add your parent",
  "/caregiver/dashboard": "Go to Today",
  "/caregiver/application": "Go to your application",
  "/caregiver/application-status": "See your application status",
  "/admin": "Go to Overview",
};

/**
 * Explains a role-based access denial and offers the way back that suits the
 * account: its own first screen when signed in, the sign-in page otherwise.
 * @param {void} _unused - This page accepts no props.
 * @returns {import("react").ReactElement} Unauthorized status page.
 * @sideEffects Navigates when a link is selected.
 */
export function UnauthorizedPage() {
  const { user } = useAuth();

  if (!user) {
    return (
      <div className="pub-denied">
        <PageHeader
          title="Sign in to open that page"
          meta="That page is for signed-in accounts."
        />
        <div className="pub-denied-actions">
          <Link className="button button--primary" to="/login">Sign in</Link>
          <Link className="button button--secondary" to="/">Back to the home page</Link>
        </div>
      </div>
    );
  }

  const homePath = getHomePath(user);
  const roleName = ROLE_NAMES[user.role] || "signed-in";

  return (
    <div className="pub-denied">
      <PageHeader
        title="This page is not part of your account"
        meta="The page you asked for belongs to a different kind of account."
      />
      <div className="panel pub-denied-panel">
        <p>
          You are signed in as <strong>{user.name || user.email}</strong>, with a {roleName} account.
          Nothing has been changed.
        </p>
        <p className="pub-denied-text">
          If you followed a link from an email or a notification, it may have been meant
          for another account: sign out with the button above and sign in with that one.
        </p>
        <div className="pub-denied-actions">
          <Link className="button button--primary" to={homePath}>
            {HOME_LABELS[homePath] || "Go to your home page"}
          </Link>
        </div>
      </div>
    </div>
  );
}
