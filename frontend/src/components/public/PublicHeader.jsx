import { useEffect, useId, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { useAuth } from "../../context/AuthContext.jsx";
import { getHomePath } from "../../hooks/useAuthRedirect.js";
import { CloseIcon, MenuIcon } from "../Icons.jsx";
import { Logo } from "../Logo.jsx";
import { ThemeToggle } from "../ThemeToggle.jsx";
import { SkipLink } from "../shell/SkipLink.jsx";

/**
 * Default in-page destinations. Each `href` must match a section id on the page
 * that renders this header; pass `links` to change them.
 */
const DEFAULT_LINKS = [
  { href: "#platform", label: "What you get" },
  { href: "#how-it-works", label: "How it works" },
  { href: "#plans", label: "Plans" },
  { to: "/caregiver/signup", label: "For caregivers" },
];

/**
 * Renders one header destination as an in-page anchor or a router link.
 * @param {{link: {href?: string, to?: string, label: string}, className: string, onNavigate?: () => void}} props - Destination, class and optional callback after activation.
 * @returns {import("react").ReactElement} Anchor or router link.
 * @sideEffects Navigates when activated.
 */
function HeaderLink({ link, className, onNavigate }) {
  if (link.to) {
    return <Link className={className} to={link.to} onClick={onNavigate}>{link.label}</Link>;
  }

  return <a className={className} href={link.href} onClick={onNavigate}>{link.label}</a>;
}

/**
 * The public site header: logo, three or four section links, the theme switch,
 * "Sign in" and "Get started". Below 900 px the links move into a menu opened by
 * a labelled button; the theme switch stays in the header row beside it. A signed-in visitor is offered their workspace instead of sign-in.
 * @param {{links?: Array<{href?: string, to?: string, label: string}>}} props - Optional replacement for the section links.
 * @returns {import("react").ReactElement} Public header.
 * @sideEffects Registers Escape and outside-pointer listeners while the menu is open.
 */
export function PublicHeader({ links = DEFAULT_LINKS }) {
  const { user } = useAuth();
  const headerRef = useRef(null);
  const menuButtonRef = useRef(null);
  const [isMenuOpen, setIsMenuOpen] = useState(false);
  const menuId = useId();

  useEffect(() => {
    if (!isMenuOpen) return undefined;

    /**
     * Closes the menu on Escape or a pointer action outside the header.
     * @param {KeyboardEvent|PointerEvent} event - Browser event.
     * @returns {void}
     * @sideEffects Updates menu state and may return focus to the menu button.
     */
    function dismissMenu(event) {
      if (event.type === "keydown" && event.key === "Escape") {
        setIsMenuOpen(false);
        menuButtonRef.current?.focus();
      } else if (event.type === "pointerdown" && !headerRef.current?.contains(event.target)) {
        setIsMenuOpen(false);
      }
    }

    document.addEventListener("keydown", dismissMenu);
    document.addEventListener("pointerdown", dismissMenu);

    return () => {
      document.removeEventListener("keydown", dismissMenu);
      document.removeEventListener("pointerdown", dismissMenu);
    };
  }, [isMenuOpen]);

  /** Closes the mobile menu. @returns {void} No value. @sideEffects Updates local state. */
  function closeMenu() {
    setIsMenuOpen(false);
  }

  const accountLinks = user ? (
    <Link className="button button--primary" to={getHomePath(user)} onClick={closeMenu}>
      Open ProbashiCare
    </Link>
  ) : (
    <>
      <Link className="public-header-signin" to="/login" onClick={closeMenu}>Sign in</Link>
      <Link className="button button--primary" to="/signup" onClick={closeMenu}>Get started</Link>
    </>
  );

  return (
    <header ref={headerRef} className="public-header">
      <SkipLink />
      <div className="public-container public-header-inner">
        <Logo />
        <nav className="public-nav" aria-label="Main">
          <ul className="public-nav-list">
            {links.map((link) => (
              <li key={link.label}>
                <HeaderLink className="public-nav-link" link={link} />
              </li>
            ))}
          </ul>
        </nav>
        <ThemeToggle className="public-theme-toggle" />
        <div className="public-header-actions">{accountLinks}</div>
        <div className="public-menu-toggle">
          <button
            ref={menuButtonRef}
            className="button button--secondary public-menu-button"
            type="button"
            aria-expanded={isMenuOpen}
            aria-controls={menuId}
            onClick={() => setIsMenuOpen((current) => !current)}
          >
            {isMenuOpen ? <CloseIcon size={18} aria-hidden="true" /> : <MenuIcon size={18} aria-hidden="true" />}
            <span>{isMenuOpen ? "Close" : "Menu"}</span>
          </button>
        </div>
      </div>
      <div className="public-menu" id={menuId} hidden={!isMenuOpen}>
        <nav className="public-container" aria-label="Menu">
          <ul className="public-menu-list">
            {links.map((link) => (
              <li key={link.label}>
                <HeaderLink className="public-menu-link" link={link} onNavigate={closeMenu} />
              </li>
            ))}
          </ul>
          <div className="public-menu-actions">{accountLinks}</div>
        </nav>
      </div>
    </header>
  );
}
