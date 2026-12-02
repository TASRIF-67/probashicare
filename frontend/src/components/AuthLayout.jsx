import { GoogleOAuthProvider } from "@react-oauth/google";
import { Link } from "react-router-dom";
import { useSlowRequests } from "../hooks/useSlowRequests.js";
import { InfoIcon } from "./Icons.jsx";
import { Logo } from "./Logo.jsx";
import { SkipLink } from "./shell/SkipLink.jsx";
import { ThemeToggle } from "./ThemeToggle.jsx";

/**
 * Google's sign-in script is loaded only inside this frame: the provider wraps the
 * authentication pages instead of the whole app, so the home page and the
 * workspaces never fetch `accounts.google.com/gsi/client`.
 *
 * While any request has been waiting more than a few seconds (the hosted server
 * waking after a quiet spell) a polite note under the form says so, so a slow
 * first sign-in does not look broken.
 *
 * Frame shared by the sign-in, sign-up and recovery pages. It draws only the
 * structure — header, a "story" column (the page's single h1 and its description),
 * an "access" column holding the form, and a footer. In the split layout the story
 * sits in a grey rounded panel beside the form; in the single layout the two are
 * one centred column on white. Authentication logic and the form's own look stay in
 * the page components and `styles/areas/auth.css`.
 *
 * Slots:
 * - `title`, `description`   story column (the h1 has id `auth-page-title`)
 * - `story`                  optional extra content under the description
 * - `headerAccessory`        optional control above the form (the sign-up mode toggle)
 * - `children`               the form
 * - `layout`                 `"split"` (story beside the form from 900 px) or `"single"`
 * - `variant`                `"family"` | `"caregiver"`, exposed as `data-variant` for copy-level styling only
 *
 * @param {{children: import("react").ReactNode, title: string, description?: string, story?: import("react").ReactNode, headerAccessory?: import("react").ReactNode, layout?: "split"|"single", variant?: "family"|"caregiver"}} props - Slots described above.
 * @returns {import("react").ReactElement} Authentication page frame.
 * @sideEffects Loads Google's sign-in script while mounted; subscribes to the slow-request signal.
 */
export function AuthLayout({
  children,
  title,
  description = "",
  story = null,
  headerAccessory = null,
  layout = "split",
  variant = "family",
}) {
  const safeVariant = variant === "caregiver" ? "caregiver" : "family";
  const safeLayout = layout === "single" ? "single" : "split";
  const isServerSlow = useSlowRequests();

  return (
    <GoogleOAuthProvider clientId={import.meta.env.VITE_GOOGLE_CLIENT_ID || "google-client-id-not-configured"}>
      <div className="auth-frame" data-variant={safeVariant} data-layout={safeLayout}>
        <SkipLink />
        <header className="auth-frame-header">
          <Logo />
          <div className="auth-frame-header-actions">
            <ThemeToggle />
            <Link className="auth-frame-home" to="/">Home</Link>
          </div>
        </header>

        <main className="auth-frame-main" id="main" tabIndex={-1}>
          <section className="auth-frame-story" aria-labelledby="auth-page-title">
            <h1 className="auth-frame-title" id="auth-page-title">{title}</h1>
            {description && <p className="auth-frame-description">{description}</p>}
            {story}
          </section>

          <section className="auth-frame-access" aria-label="Account access">
            {headerAccessory && <div className="auth-frame-accessory">{headerAccessory}</div>}
            <div className="auth-frame-body">{children}</div>
            <div className="auth-frame-wait" role="status" aria-live="polite">
              {isServerSlow && (
                <p className="alert alert--info">
                  <InfoIcon size={20} aria-hidden="true" />
                  <span>
                    <strong>Waking the server…</strong> After a quiet spell the first request can take up to a
                    minute. Please keep this page open.
                  </span>
                </p>
              )}
            </div>
          </section>
        </main>

        <footer className="auth-frame-footer">
          <span>ProbashiCare</span>
        </footer>
      </div>
    </GoogleOAuthProvider>
  );
}
