import { Component } from "react";
import { Button } from "../Button.jsx";

/**
 * Keeps a failing page from taking the whole application down with it. If the
 * routed page throws while rendering — or its code cannot be loaded, as happens
 * with an old tab after a new release — the navigation around it stays usable and
 * the page area says so, with a reload. Moving to another route clears the error.
 *
 * `variant="inline"` (default) renders inside a layout's `<main>`;
 * `variant="page"` renders a full-page panel for routes that have no layout.
 */
export class PageBoundary extends Component {
  /**
   * @param {{resetKey: string, variant?: "inline"|"page", children: import("react").ReactNode}} props - A value that changes on navigation (the pathname), presentation, and the page.
   */
  constructor(props) {
    super(props);
    this.state = { hasError: false };
  }

  /**
   * Switches to the fallback after a render or loading error below.
   * @returns {{hasError: boolean}} Next state.
   * @sideEffects None.
   */
  static getDerivedStateFromError() {
    return { hasError: true };
  }

  /**
   * Clears the error once the visitor has navigated somewhere else.
   * @param {{resetKey: string}} previousProps - Props before this update.
   * @returns {void}
   * @sideEffects May reset the error state.
   */
  componentDidUpdate(previousProps) {
    if (this.state.hasError && previousProps.resetKey !== this.props.resetKey) {
      this.setState({ hasError: false });
    }
  }

  /**
   * @returns {import("react").ReactNode} The page, or the fallback after an error.
   */
  render() {
    if (!this.state.hasError) return this.props.children;

    const message = (
      <div className="state state--error" role="alert">
        <p className="state__title">This page could not be shown</p>
        <p className="state__body">
          Something went wrong while opening it. Nothing you saved has been lost.
        </p>
        <div className="state__action">
          <Button type="button" variant="secondary" onClick={() => window.location.reload()}>
            Reload the page
          </Button>
        </div>
      </div>
    );

    if (this.props.variant === "page") {
      return (
        <main className="shell-status" id="main" tabIndex={-1}>
          <div className="shell-status-boundary">{message}</div>
        </main>
      );
    }

    return message;
  }
}
