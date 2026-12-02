import { useEffect, useRef, useState } from "react";
import { PERSONA_EMAILS, PREVIEW_STORAGE_KEYS } from "./config.js";
import { applyFaultSettings, clearFaults, describeFaults, serializeFaults, subscribeToFaults } from "./faults.js";
import { restartApplication } from "./navigation.js";
import { deviceStorage, tabStorage } from "./storage.js";
import {
  getCurrentUser,
  getPersonaHomePath,
  getSession,
  resetDatabase,
  setPersona,
  subscribeToPreviewSession,
} from "./store.js";

/**
 * Floating development control for preview mode. It is rendered into its own shadow
 * root (see `index.js`), so every rule below is private to the control and the
 * application's stylesheets — including future rewrites — cannot affect it.
 *
 * `mode="full"` is the collapsible control. `mode="label"` is the minimal, permanent
 * "sample data" corner label a demo build keeps when `previewChrome=off` is used.
 */

const STYLES = `
  :host { all: initial; }
  * { box-sizing: border-box; }
  .wrap {
    position: fixed;
    left: 0;
    right: 0;
    bottom: 10px;
    z-index: 2147483000;
    display: flex;
    justify-content: center;
    padding: 0 8px;
    pointer-events: none;
    font: 500 12px/1.3 system-ui, -apple-system, "Segoe UI", Roboto, Arial, sans-serif;
    color: #f4f1ea;
    -webkit-font-smoothing: antialiased;
  }
  .panel, .pill { pointer-events: auto; }
  .panel {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 6px;
    max-width: min(100%, 860px);
    padding: 5px 6px 5px 11px;
    border-radius: 12px;
    background: rgba(24, 27, 31, 0.94);
    border: 1px solid rgba(255, 255, 255, 0.16);
    box-shadow: 0 8px 28px rgba(0, 0, 0, 0.28);
  }
  .title { display: inline-flex; align-items: center; gap: 7px; font-weight: 650; white-space: nowrap; }
  .dot { width: 8px; height: 8px; border-radius: 50%; background: #f5b83d; flex: none; }
  .dot.is-faulty { background: #ff6b5e; }
  .who { color: #b9b4a8; white-space: nowrap; max-width: 150px; overflow: hidden; text-overflow: ellipsis; }
  .group { display: inline-flex; border: 1px solid rgba(255, 255, 255, 0.18); border-radius: 9px; overflow: hidden; }
  button, select, input {
    font: inherit;
    color: inherit;
    margin: 0;
    border: 0;
    background: transparent;
  }
  button, select { cursor: pointer; }
  button:disabled { cursor: not-allowed; opacity: 0.5; }
  .group button { padding: 4px 8px; }
  .group button + button { border-left: 1px solid rgba(255, 255, 255, 0.18); }
  .group button[aria-pressed="true"] { background: #f5b83d; color: #1b1d20; font-weight: 700; }
  .group button:hover:not([aria-pressed="true"]):not(:disabled) { background: rgba(255, 255, 255, 0.1); }
  select {
    padding: 4px 5px;
    border: 1px solid rgba(255, 255, 255, 0.18);
    border-radius: 9px;
    background: #24282d;
    max-width: 150px;
  }
  .ghost { padding: 4px 8px; white-space: nowrap; border: 1px solid rgba(255, 255, 255, 0.18); border-radius: 9px; }
  .ghost:hover:not(:disabled) { background: rgba(255, 255, 255, 0.1); }
  .ghost[aria-expanded="true"] { background: rgba(255, 255, 255, 0.14); }
  .ghost.is-faulty { border-color: #ff6b5e; color: #ffb4ab; }
  .icon { width: 24px; height: 24px; flex: none; border-radius: 8px; font-size: 15px; line-height: 1; }
  .icon:hover { background: rgba(255, 255, 255, 0.1); }
  button:focus-visible, select:focus-visible, input:focus-visible { outline: 2px solid #f5b83d; outline-offset: 2px; }
  .pill {
    display: inline-flex;
    align-items: center;
    gap: 7px;
    padding: 5px 10px;
    border-radius: 999px;
    background: rgba(24, 27, 31, 0.9);
    border: 1px solid rgba(255, 255, 255, 0.16);
    box-shadow: 0 4px 14px rgba(0, 0, 0, 0.24);
    font-weight: 650;
    white-space: nowrap;
  }
  .pill .warn { color: #ffb4ab; }
  /* Collapsed: the label (opens the full control) and, on wider screens, one-click persona
     buttons and Reset, so a live demo switches between family, caregiver and admin in one click. */
  .bar {
    pointer-events: auto;
    display: inline-flex;
    align-items: center;
    gap: 4px;
    padding: 3px 4px 3px 3px;
    border-radius: 999px;
    background: rgba(24, 27, 31, 0.92);
    border: 1px solid rgba(255, 255, 255, 0.16);
    box-shadow: 0 4px 14px rgba(0, 0, 0, 0.24);
  }
  .bar .pill { background: transparent; border: 0; box-shadow: none; }
  .bar .pill:hover { background: rgba(255, 255, 255, 0.1); }
  .bar .group { border-radius: 999px; }
  .bar .group button { padding: 4px 10px; }
  .bar .ghost { border-radius: 999px; }
  .pill-role { color: #b9b4a8; }
  .bar-notice { flex-basis: auto; max-width: 360px; padding: 0 8px; font-weight: 500; }
  .row { flex-basis: 100%; display: flex; flex-wrap: wrap; align-items: center; gap: 6px; }
  .hint { flex-basis: 100%; color: #b9b4a8; font-weight: 400; }
  .hint code, .chip code { font: 500 11px/1.3 ui-monospace, SFMono-Regular, Menlo, monospace; color: #f4f1ea; }
  .alert { flex-basis: 100%; color: #ffb4ab; font-weight: 600; }
  .chip { padding: 2px 7px; border-radius: 999px; background: rgba(255, 107, 94, 0.18); border: 1px solid rgba(255, 107, 94, 0.5); color: #ffd9d4; white-space: nowrap; }
  .faults { flex-basis: 100%; display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 6px; padding-top: 2px; }
  .faults label { display: grid; gap: 2px; color: #b9b4a8; font-weight: 400; min-width: 0; }
  .faults input {
    width: 100%;
    padding: 4px 6px;
    border: 1px solid rgba(255, 255, 255, 0.18);
    border-radius: 8px;
    background: #24282d;
    font: 500 11px/1.3 ui-monospace, SFMono-Regular, Menlo, monospace;
  }
  .faults input::placeholder { color: #7d786e; }
  .corner {
    position: fixed;
    left: 6px;
    bottom: 6px;
    z-index: 2147483000;
    padding: 2px 7px;
    border-radius: 6px;
    background: rgba(24, 27, 31, 0.78);
    color: #f4f1ea;
    font: 600 10px/1.4 system-ui, -apple-system, "Segoe UI", Roboto, Arial, sans-serif;
    letter-spacing: 0.02em;
    pointer-events: none;
    white-space: nowrap;
  }
  .corner .warn { color: #ffb4ab; }
  @media (min-width: 721px) {
    .pill-role { display: none; }
  }
  @media (max-width: 720px) {
    .quick { display: none; }
    .wrap { justify-content: flex-start; bottom: 8px; }
    .wrap.is-collapsed { opacity: 0.88; }
    .panel { padding: 8px; }
    .who { display: none; }
    .faults { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  }
  @media print { .wrap, .corner { display: none; } }
`;

const ROLES = [
  ["family", "Family"],
  ["caregiver", "Caregiver"],
  ["admin", "Admin"],
  ["guest", "Signed out"],
];

/** Who each persona is, for the buttons' tooltips. */
const ROLE_PEOPLE = {
  family: "Nusrat Rahman, living abroad, caring for her father in Dhaka",
  caregiver: "Shahana Akter, approved caregiver",
  admin: "ProbashiCare administrator",
  guest: "The public home page, signed out",
};

const CAREGIVER_STATUSES = [
  ["approved", "Approved caregiver"],
  ["draft", "Draft application"],
  ["submitted", "Submitted (waiting)"],
  ["rejected", "Returned for changes"],
  ["suspended", "Suspended"],
];

const SCENARIOS = [
  ["default", "Active Premium"],
  ["expired", "Expired subscription"],
  ["empty", "Brand-new account"],
];

function readCollapsedPreference() {
  // Collapsed until asked for, so the control never sits on top of page content uninvited.
  return deviceStorage.get(PREVIEW_STORAGE_KEYS.collapsed) !== "0";
}

/** Bars the app pins to the bottom of the screen: the phone tab bar, form action bars, sheet footers. */
const BOTTOM_BARS = ".shell-tabbar, .shell-actionbar, .modal__footer";

/**
 * The highest top edge among the app's bars that sit at the bottom of the visible area, or
 * null when there are none, so the control can sit just above them instead of covering their
 * buttons (a phone's tab bar, a form's Send button, a bottom sheet's Request button).
 */
function bottomBarTop(visibleBottom) {
  try {
    let top = null;
    for (const bar of document.querySelectorAll(BOTTOM_BARS)) {
      const style = window.getComputedStyle(bar);
      if (style.display === "none" || style.visibility === "hidden") continue;
      const rect = bar.getBoundingClientRect();
      if (rect.height <= 0 || rect.bottom < visibleBottom - 24 || rect.top >= visibleBottom) continue;
      top = top === null ? rect.top : Math.min(top, rect.top);
    }
    return top;
  } catch {
    return null;
  }
}

/** Anchors a fixed element to the visual viewport (see the comment where it is used). */
function useVisualViewportAnchor(ref, dependency) {
  useEffect(() => {
    const viewport = window.visualViewport;
    const node = ref.current;
    if (!viewport || !node) return undefined;

    function place() {
      const margin = viewport.width <= 720 ? 8 : 10;
      const visibleBottom = viewport.offsetTop + viewport.height;
      const barTop = bottomBarTop(visibleBottom);
      const bottom = barTop !== null && barTop < visibleBottom ? barTop : visibleBottom;
      node.style.left = viewport.offsetLeft + "px";
      node.style.right = "auto";
      node.style.width = viewport.width + "px";
      node.style.bottom = "auto";
      node.style.top = Math.max(0, bottom - node.offsetHeight - margin) + "px";
    }

    place();
    viewport.addEventListener("resize", place);
    viewport.addEventListener("scroll", place);
    window.addEventListener("resize", place);
    const observer = typeof ResizeObserver === "function" ? new ResizeObserver(place) : null;
    observer?.observe(node);
    observer?.observe(document.documentElement);
    // Bottom bars come and go with in-app navigation and dialogs, which fire no event the
    // control can hear; a light periodic check keeps the control above them.
    const timer = window.setInterval(place, 800);
    return () => {
      viewport.removeEventListener("resize", place);
      viewport.removeEventListener("scroll", place);
      window.removeEventListener("resize", place);
      observer?.disconnect();
      window.clearInterval(timer);
    };
  }, [ref, dependency]);
}

/** Inputs for the failure settings, in the same grammar as the URL parameters. */
function FaultForm({ onApplied }) {
  const [values, setValues] = useState(serializeFaults);

  function update(name, value) {
    setValues((current) => ({ ...current, [name]: value }));
  }

  function apply(event) {
    event.preventDefault();
    applyFaultSettings({ slow: values.slow, fail: values.fail, failOnce: values.failOnce, expire: values.expire });
    setValues(serializeFaults());
    onApplied();
  }

  return (
    <form className="faults" data-preview-fault-form onSubmit={apply}>
      <label>
        Slow <span>ms[:target]</span>
        <input name="slow" value={values.slow} onChange={(event) => update("slow", event.target.value)} placeholder="20000:/auth/me" spellCheck="false" autoComplete="off" />
      </label>
      <label>
        Fail <span>target[:status]</span>
        <input name="fail" value={values.fail} onChange={(event) => update("fail", event.target.value)} placeholder="/bookings:500" spellCheck="false" autoComplete="off" />
      </label>
      <label>
        Fail once <span>target[:status]</span>
        <input name="failOnce" value={values.failOnce} onChange={(event) => update("failOnce", event.target.value)} placeholder="/notifications" spellCheck="false" autoComplete="off" />
      </label>
      <label>
        401 after <span>n requests</span>
        <input name="expire" value={values.expire} onChange={(event) => update("expire", event.target.value)} placeholder="6" inputMode="numeric" spellCheck="false" autoComplete="off" />
      </label>
      <span className="row">
        <button type="submit" className="ghost" data-preview-action="apply-faults" title="Applies to the next requests; reload the page to test what happens on load">
          Apply
        </button>
        <span className="hint" style={{ flexBasis: "auto" }}>
          Comma-separate several. Target is part of <code>METHOD /path</code>; <code>*</code> is everything. Takes effect on the next request.
        </span>
      </span>
    </form>
  );
}

export function PreviewControl({ mode = "full" }) {
  const [session, setSession] = useState(() => ({ ...getSession() }));
  const [collapsed, setCollapsed] = useState(readCollapsedPreference);
  const [showHelp, setShowHelp] = useState(false);
  const [showFaults, setShowFaults] = useState(false);
  const [faults, setFaults] = useState(describeFaults);
  const [notice, setNotice] = useState("");
  const wrapRef = useRef(null);

  useEffect(() => subscribeToPreviewSession((next) => setSession({ ...next })), []);
  useEffect(() => subscribeToFaults(() => setFaults(describeFaults())), []);

  // Anchor to the visual viewport. A page that overflows horizontally on a phone widens the
  // layout viewport, which would otherwise push a bottom-fixed element below the visible area.
  useVisualViewportAnchor(wrapRef, collapsed);

  const faultsOn = faults.length > 0;

  if (mode === "label") {
    return (
      <>
        <style>{STYLES}</style>
        <div className="corner" data-preview-control="label" role="note">
          Preview mode · sample data{faultsOn && <span className="warn"> · failures on</span>}
        </div>
      </>
    );
  }

  function toggleCollapsed() {
    setCollapsed((current) => {
      const next = !current;
      deviceStorage.set(PREVIEW_STORAGE_KEYS.collapsed, next ? "1" : "0");
      return next;
    });
  }

  /** Restarts at the persona's home so every provider starts clean (guarded: see `navigation.js`). */
  function restart(applied) {
    const restarted = restartApplication(getPersonaHomePath(applied.role, applied.caregiverStatus, applied.scenario), applied);
    if (!restarted) {
      setNotice("This page cannot keep state across a reload (storage is blocked), so the change applies only after you reload it yourself with ?previewRole=… in the address.");
    }
  }

  /** After a switch or a reset the page restarts with the control folded away, out of the demo's way. */
  function foldAfterRestart() {
    deviceStorage.set(PREVIEW_STORAGE_KEYS.collapsed, "1");
  }

  function switchPersona(next) {
    foldAfterRestart();
    restart(setPersona(next));
  }

  function resetData() {
    foldAfterRestart();
    resetDatabase();
    const current = getSession();
    restart(setPersona({ role: current.role, caregiverStatus: current.caregiverStatus, scenario: current.scenario }));
  }

  /** Arms the cold-start preset and reloads, because it is about what happens on page load. */
  function simulateColdStart() {
    applyFaultSettings({ coldStart: true });
    if (!tabStorage.survivesReload) {
      // Nothing outlives a reload here, so the armed setting would be lost with the page.
      setNotice("Cold start is armed for the next requests. This page cannot keep it across a reload (storage is blocked).");
      return;
    }
    try {
      window.location.reload();
    } catch {
      setNotice("Cold start is armed; reload the page to see it.");
    }
  }

  const user = getCurrentUser();
  const roleLabel = ROLES.find(([role]) => role === session.role)?.[1] || "Signed out";

  if (collapsed) {
    return (
      <>
        <style>{STYLES}</style>
        <div ref={wrapRef} className="wrap is-collapsed" data-preview-control="collapsed">
          <div className="bar" role="region" aria-label="Preview mode controls">
            <button
              type="button"
              className="pill"
              onClick={toggleCollapsed}
              aria-expanded="false"
              title={"Preview mode · sample data. Open for scenarios, failures and help." + (faultsOn ? " Failure settings on: " + faults.join("; ") : "")}
            >
              <span className={"dot" + (faultsOn ? " is-faulty" : "")} aria-hidden="true" />
              Sample data<span className="pill-role"> · {roleLabel}</span>
              {faultsOn && <span className="warn" data-preview-faults-flag>· failures on</span>}
            </button>
            <span className="group quick" role="group" aria-label="Switch persona">
              {ROLES.map(([role, label]) => (
                <button
                  key={role}
                  type="button"
                  data-preview-quick-role={role}
                  aria-pressed={session.role === role}
                  title={ROLE_PEOPLE[role]}
                  onClick={() => switchPersona({ role, caregiverStatus: "approved", scenario: "default" })}
                >
                  {label}
                </button>
              ))}
            </span>
            <button
              type="button"
              className="ghost quick"
              data-preview-quick-action="reset"
              onClick={resetData}
              title="Discard every change made in this tab and start the sample data again"
            >
              Reset
            </button>
            {notice && <span className="alert bar-notice" role="status">{notice}</span>}
          </div>
        </div>
      </>
    );
  }

  return (
    <>
      <style>{STYLES}</style>
      <div ref={wrapRef} className="wrap" data-preview-control="expanded" role="region" aria-label="Preview mode controls">
        <div className="panel">
          <span className="title">
            <span className={"dot" + (faultsOn ? " is-faulty" : "")} aria-hidden="true" />
            Preview mode · sample data
          </span>

          <span className="group" role="group" aria-label="Persona">
            {ROLES.map(([role, label]) => (
              <button
                key={role}
                type="button"
                data-preview-role={role}
                aria-pressed={session.role === role}
                title={ROLE_PEOPLE[role]}
                onClick={() => switchPersona({ role, caregiverStatus: "approved", scenario: "default" })}
              >
                {label}
              </button>
            ))}
          </span>

          {session.role === "caregiver" && (
            <select
              aria-label="Caregiver application state"
              data-preview-select="caregiver-status"
              value={session.caregiverStatus}
              onChange={(event) => switchPersona({ role: "caregiver", caregiverStatus: event.target.value })}
            >
              {CAREGIVER_STATUSES.map(([value, label]) => (
                <option key={value} value={value}>{label}</option>
              ))}
            </select>
          )}

          {session.role === "family" && (
            <select
              aria-label="Family account scenario"
              data-preview-select="scenario"
              value={session.scenario}
              onChange={(event) => switchPersona({ role: "family", scenario: event.target.value })}
            >
              {SCENARIOS.map(([value, label]) => (
                <option key={value} value={value}>{label}</option>
              ))}
            </select>
          )}

          {user && <span className="who" title={user.email}>{user.name}</span>}

          <button
            type="button"
            className={"ghost" + (faultsOn ? " is-faulty" : "")}
            data-preview-action="toggle-faults"
            aria-expanded={showFaults}
            onClick={() => setShowFaults((current) => !current)}
            title="Simulate slow, failing or expired requests"
          >
            Failures{faultsOn ? " (" + faults.length + ")" : ""}
          </button>
          <button type="button" className="ghost" data-preview-action="reset" onClick={resetData} title="Discard every change made in this tab, restore the sample data and switch failure settings off">
            Reset data
          </button>
          <button type="button" className="icon" onClick={() => setShowHelp((current) => !current)} aria-expanded={showHelp} aria-label="Preview mode help" title="Help">
            ?
          </button>
          <button type="button" className="icon" onClick={toggleCollapsed} aria-expanded="true" aria-label="Collapse preview controls" title="Collapse">
            –
          </button>

          {faultsOn && (
            <span className="row" data-preview-faults-active>
              <span className="alert" style={{ flexBasis: "auto" }}>Failure settings on:</span>
              {faults.map((line) => (
                <span key={line} className="chip">{line}</span>
              ))}
              <button type="button" className="ghost" data-preview-action="clear-faults" onClick={() => clearFaults()}>
                Switch off
              </button>
            </span>
          )}

          {showFaults && (
            <>
              <FaultForm key={JSON.stringify(serializeFaults())} onApplied={() => setNotice("")} />
              <span className="row">
                <button type="button" className="ghost" data-preview-action="cold-start" onClick={simulateColdStart} title="Reloads; the first requests wait about 15 s for the backend to wake, so session restore times out once">
                  Simulate cold start (reloads)
                </button>
              </span>
            </>
          )}

          {notice && <span className="alert" role="status">{notice}</span>}

          {showHelp && (
            <span className="hint">
              Nothing here reaches a server. Sign in with any password as <code>{PERSONA_EMAILS.family}</code>,{" "}
              <code>{PERSONA_EMAILS.caregiver}</code> or <code>{PERSONA_EMAILS.admin}</code>. URL switches:{" "}
              <code>?previewRole=family|caregiver|admin|guest</code>, <code>&amp;previewCaregiverStatus=draft|submitted|rejected|suspended</code>,{" "}
              <code>&amp;previewScenario=empty|expired|slowstart</code>, <code>&amp;previewSlow=ms[:target]</code>,{" "}
              <code>&amp;previewFail=target[:status]</code>, <code>&amp;previewFailOnce=target</code>, <code>&amp;preview401=n</code>,{" "}
              <code>&amp;previewChrome=off</code>, <code>&amp;previewReset=1</code>.
            </span>
          )}
        </div>
      </div>
    </>
  );
}
