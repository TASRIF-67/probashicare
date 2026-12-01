import { Link } from "react-router-dom";
import { Logo } from "../Logo.jsx";
import { ThemeTextButton } from "../shell/ThemeTextButton.jsx";

/**
 * The public site footer: what the service is in one sentence, the three ways in,
 * and the theme switch. No invented company details.
 * @param {void} _unused - This component accepts no props.
 * @returns {import("react").ReactElement} Public footer.
 * @sideEffects Router links navigate when activated; the theme button changes the theme.
 */
export function PublicFooter() {
  return (
    <footer className="public-footer">
      <div className="public-container public-footer-inner">
        <div className="public-footer-brand">
          <Logo />
          <p className="public-footer-text">
            For families abroad looking after a parent at home in Bangladesh.
          </p>
        </div>
        <nav aria-label="Footer">
          <ul className="public-footer-links">
            <li><Link className="public-footer-link" to="/login">Sign in</Link></li>
            <li><Link className="public-footer-link" to="/signup">Create a family account</Link></li>
            <li><Link className="public-footer-link" to="/caregiver/signup">Become a caregiver</Link></li>
            <li><ThemeTextButton className="public-footer-link" /></li>
          </ul>
        </nav>
      </div>
    </footer>
  );
}
