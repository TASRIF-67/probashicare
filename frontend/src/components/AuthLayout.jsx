import { Link } from "react-router-dom";
import { Logo } from "./Logo.jsx";
import { SkipLink } from "./shell/SkipLink.jsx";
import { ThemeTextButton } from "./shell/ThemeTextButton.jsx";

/**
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
 * @sideEffects None.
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

  return (
    <div className="auth-frame" data-variant={safeVariant} data-layout={safeLayout}>
      <SkipLink />
      <header className="auth-frame-header">
        <Logo />
        <Link className="auth-frame-home" to="/">Home</Link>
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
        </section>
      </main>

      <footer className="auth-frame-footer">
        <span>ProbashiCare</span>
        <ThemeTextButton className="auth-frame-theme" />
      </footer>
    </div>
  );
}
