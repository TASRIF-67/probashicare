import { Link } from "react-router-dom";
import { Logo } from "../Logo.jsx";

/**
 * The public site footer: what the service is in one sentence and the three ways
 * in. No invented company details. The theme switch is in the header.
 * @param {void} _unused - This component accepts no props.
 * @returns {import("react").ReactElement} Public footer.
 * @sideEffects Router links navigate when activated.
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
          </ul>
        </nav>
      </div>
    </footer>
  );
}
