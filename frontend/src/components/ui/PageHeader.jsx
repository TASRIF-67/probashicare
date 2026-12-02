import { Link } from "react-router-dom";
import { ChevronLeftIcon } from "../Icons.jsx";

// Whitespace, Latin (basic to extended-B), general punctuation and currency signs.
const LATIN_ONLY = /^[\s\u0020-\u024F\u2000-\u206F\u20A0-\u20CF]*$/;

/**
 * Renders the page's one header and its single `<h1>` (24 px, 700).
 *
 *   <PageHeader
 *     title={`Today for ${profile.name}`}
 *     meta="Dhanmondi, Dhaka · 9:42 pm there, 10:42 am for you"
 *     back={{ to: "/elderly-profiles", label: "Parents" }}
 *     actions={<Link className="button button--primary" to="/caregivers">Find a caregiver</Link>}
 *   />
 *
 * The title names the page or the thing on it; `meta` is one muted line under
 * it; `actions` holds the page's primary pill button, top right. No eyebrow.
 * `children` render below the title row (tabs, a filter bar).
 *
 * @param {{title: import("react").ReactNode, meta?: import("react").ReactNode, back?: string|{to: string, label?: string}, actions?: import("react").ReactNode, children?: import("react").ReactNode, className?: string}} props - Title, optional meta line, optional back link (path, or path and label), actions and extra content.
 * @returns {import("react").ReactElement} Page header.
 * @sideEffects The back link navigates through React Router.
 */
export function PageHeader({ title, meta, back, actions, children, className = "" }) {
  const backLink = typeof back === "string" ? { to: back, label: "Back" } : back;
  // A title that is not plainly Latin text (a Bengali name, or a node we cannot
  // read) gets the taller line so conjuncts are never clipped.
  const isLatinTitle = typeof title === "string" && LATIN_ONLY.test(title);

  return (
    <header className={["page-header", className].filter(Boolean).join(" ")}>
      {backLink && (
        <Link className="page-header__back" to={backLink.to}>
          <ChevronLeftIcon size={18} strokeWidth={1.8} aria-hidden="true" />
          {backLink.label || "Back"}
        </Link>
      )}
      <div className="page-header__row">
        <div className="page-header__text">
          <h1 className="page-header__title" data-script={isLatinTitle ? undefined : "mixed"}>{title}</h1>
          {meta && <p className="page-header__meta">{meta}</p>}
        </div>
        {actions && <div className="page-header__actions">{actions}</div>}
      </div>
      {children}
    </header>
  );
}
