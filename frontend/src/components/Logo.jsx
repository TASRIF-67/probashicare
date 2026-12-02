import { useId } from "react";
import { Link } from "react-router-dom";

/**
 * The ProbashiCare symbol: a house whose roofline runs on as a bridge between two
 * points (two places joined by care), with a heart inside. Drawn as a vector from
 * the owner's logo so it stays sharp at any size; it takes its colour from
 * `currentColor` (teal by default, see .logo__mark) and the heart is a true cut-out,
 * so whatever is behind the logo shows through it in light and dark themes.
 * @param {{className?: string, title?: string}} props - Optional class; a title makes it an image with an accessible name (otherwise decorative).
 * @returns {import("react").ReactElement} The symbol as inline SVG.
 * @sideEffects None.
 */
export function LogoMark({ className = "", title = "" }) {
  const maskId = `logo-heart-${useId().replace(/[^a-zA-Z0-9_-]/g, "")}`;

  return (
    <svg
      className={["logo__mark", className].filter(Boolean).join(" ")}
      viewBox="95 134 422 298"
      role={title ? "img" : undefined}
      aria-hidden={title ? undefined : "true"}
      aria-label={title || undefined}
      focusable="false"
    >
      <defs>
        <mask id={maskId} maskUnits="userSpaceOnUse" x="95" y="134" width="422" height="298">
          <rect x="95" y="134" width="422" height="298" fill="white" />
          <path
            d="M289 386 C 271 374 259 366 259 353 C 259 344 266 338 274 338 C 281 338 286 342 289 346 C 292 342 297 338 304 338 C 312 338 319 344 319 353 C 319 366 307 374 289 386 Z"
            fill="black"
          />
        </mask>
      </defs>
      <path
        d="M115 256 C 150 254 172 236 205 210 L 272 155 Q 290 140 308 155 L 375 210 C 410 238 440 254 497 256"
        fill="none"
        stroke="currentColor"
        strokeWidth="20"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <circle cx="115" cy="256" r="18" fill="currentColor" />
      <circle cx="497" cy="256" r="18" fill="currentColor" />
      <path
        d="M203 268 V 399 Q 203 422 226 422 H 352 Q 375 422 375 399 V 268"
        fill="none"
        stroke="currentColor"
        strokeWidth="20"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path
        d="M213 361 L 279 296 Q 289 286 299 296 L 365 361 V 412 H 213 Z"
        fill="currentColor"
        mask={`url(#${maskId})`}
      />
    </svg>
  );
}

/**
 * The ProbashiCare logo as a home link: the symbol and the wordmark
 * ("Probashi" in ink, "Care" in teal), or the symbol alone where space is tight.
 * Size it with the `--logo-size` custom property (the wordmark's font size; the
 * symbol scales with it).
 * @param {{to?: string, variant?: "full"|"mark", stacked?: boolean, className?: string}} props - Link target (default "/"), whether to show the wordmark, the ignored legacy `stacked` flag, and an optional class.
 * @returns {import("react").ReactElement} Linked logo.
 * @sideEffects Navigates through React Router when activated.
 */
// eslint-disable-next-line no-unused-vars
export function Logo({ to = "/", variant = "full", stacked = false, className = "" }) {
  return (
    <Link
      className={["logo", variant === "mark" ? "logo--mark" : "", className].filter(Boolean).join(" ")}
      to={to}
      aria-label="ProbashiCare home"
    >
      <LogoMark />
      {variant !== "mark" && (
        <span className="logo__word" aria-hidden="true">
          Probashi<span className="logo__word-care">Care</span>
        </span>
      )}
    </Link>
  );
}
