import { useState } from "react";
import { Link } from "react-router-dom";
import { Button, IconButton } from "../components/Button.jsx";
import { Card } from "../components/Card.jsx";
import {
  AlertIcon,
  BloodIcon,
  CalendarIcon,
  ClipboardListIcon,
  HeartPulseIcon,
  InfoIcon,
  PencilIcon,
  PhoneIcon,
  PlusIcon,
  ShoppingBasketIcon,
  StethoscopeIcon,
  TrashIcon,
} from "../components/Icons.jsx";
import { Input } from "../components/Input.jsx";
import { Logo } from "../components/Logo.jsx";
import { Modal } from "../components/Modal.jsx";
import { Pagination } from "../components/Pagination.jsx";
import { Select } from "../components/Select.jsx";
import { Textarea } from "../components/Textarea.jsx";
import { ThemeToggle } from "../components/ThemeToggle.jsx";
import { Avatar } from "../components/ui/Avatar.jsx";
import { CareNote } from "../components/ui/CareNote.jsx";
import { ChoiceChips } from "../components/ui/ChoiceChips.jsx";
import { ConfirmDialog } from "../components/ui/ConfirmDialog.jsx";
import { LoadState, SkeletonText } from "../components/ui/LoadState.jsx";
import { Money } from "../components/ui/Money.jsx";
import { PageHeader } from "../components/ui/PageHeader.jsx";
import { StatCard } from "../components/ui/StatCard.jsx";
import { StatusTag } from "../components/ui/StatusTag.jsx";
import { VisitTime } from "../components/ui/VisitTime.jsx";
import { useToast } from "../context/ToastContext.jsx";
import { useAsync } from "../hooks/useAsync.js";
import { useDeferredAction } from "../hooks/useDeferredAction.js";
import { careNowInputValue, toCareInstant } from "../lib/careTime.js";
import { formatMoney, formatRelativeTime } from "../lib/format.js";
import { STATUS_MAP } from "../lib/statusMap.js";

/*
 * Development-only reference page (/__ui). Every primitive and shared component
 * in realistic states, with the copy and structure the design calls for. Area
 * engineers: copy from here. Layout on this page uses the utilities (.stack,
 * .cluster) and a few inline styles built from tokens, so it needs no
 * stylesheet of its own.
 */

const PAGE_STYLE = {
  width: "100%",
  maxWidth: "var(--width-page)",
  margin: "0 auto",
  padding: "var(--space-6) var(--page-gutter) var(--space-16)",
};
const SECTION_STYLE = { "--stack-gap": "var(--space-4)", paddingTop: "var(--space-12)" };
const NOTE_STYLE = { color: "var(--color-text-muted)", maxWidth: "var(--width-reading)" };
const COLUMNS_STYLE = {
  display: "grid",
  gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 300px), 1fr))",
  gap: "var(--gap-panel)",
  alignItems: "start",
};
const READING_STYLE = { maxWidth: "var(--width-reading)" };
// Two panels side by side where there is room (about 3 : 2); one column on phones.
const SPLIT_STYLE = { display: "flex", flexWrap: "wrap", gap: "var(--gap-panel)", alignItems: "flex-start" };
const SPLIT_MAIN_STYLE = { flex: "3 1 420px", minWidth: 0 };
const SPLIT_SIDE_STYLE = { flex: "2 1 300px", minWidth: 0 };
const EXAMPLE_STYLE = { "--stack-gap": "var(--gap-panel)" };
const READINGS_STYLE = {
  display: "grid",
  gridTemplateColumns: "1fr auto",
  alignItems: "baseline",
  gap: "var(--space-2) var(--space-4)",
  margin: 0,
};
const PERSON_STYLE = { display: "flex", alignItems: "center", gap: "var(--space-3)", minWidth: 0 };
const SWATCH_GRID_STYLE = {
  display: "grid",
  gridTemplateColumns: "repeat(auto-fill, minmax(150px, 1fr))",
  gap: "var(--space-3)",
};

const HOUR = 60 * 60 * 1000;
const DAY = 24 * HOUR;

/**
 * Builds a sample instant a number of days from today at a UTC clock time.
 * @param {number} days - Offset in days (negative for the past).
 * @param {number} utcHour - Hour in UTC.
 * @param {number} [utcMinute] - Minute.
 * @returns {string} ISO instant.
 */
function sampleInstant(days, utcHour, utcMinute = 0) {
  const base = new Date(Date.now() + days * DAY);
  return new Date(Date.UTC(base.getUTCFullYear(), base.getUTCMonth(), base.getUTCDate(), utcHour, utcMinute)).toISOString();
}

/**
 * Builds a sample calendar date (UTC midnight), as the API stores date-only values.
 * @param {number} days - Offset in days.
 * @returns {string} ISO date at UTC midnight.
 */
function sampleDate(days) {
  return sampleInstant(days, 0, 0);
}

const SAMPLE = {
  parent: "রহিমা বেগম",
  parentLatin: "Rahima Begum",
  caregiver: "Shahana Akter",
  family: "Nusrat",
  checkIn: sampleInstant(0, 3, 2),
  checkOut: sampleInstant(0, 5, 10),
  nextVisit: sampleDate(3),
  doctorVisit: sampleInstant(6, 4, 30),
  noteEnglish:
    "Khala was in good spirits this morning and finished her whole breakfast. She took her blood-pressure tablet at 9:15 and we walked in the corridor for about ten minutes. Her left knee is still a little stiff, so I skipped the stairs.",
  noteBangla:
    "আজ খালাম্মা ভালো আছেন, দুপুরের খাবার পুরোটা খেয়েছেন এবং ওষুধ ঠিক সময়ে নিয়েছেন। বিকেলে বারান্দায় দশ মিনিট হেঁটেছেন। বাঁ হাঁটুতে এখনও একটু ব্যথা আছে।",
};

const COLOUR_TOKENS = [
  ["--color-canvas", "Page, inputs, sheets"],
  ["--color-sunken", "Panels, the sidebar"],
  ["--color-accent", "The chosen teal: icons, focus, selected border"],
  ["--color-action", "Filled buttons, links, teal text"],
  ["--color-action-soft", "Teal tint: selected, icon squares"],
  ["--color-text", "Text"],
  ["--color-text-muted", "Secondary text"],
  ["--color-border", "Hairlines, secondary-button outline"],
  ["--color-border-control", "Input and chip outline"],
  ["--color-success-soft", "Done, confirmed, taken"],
  ["--color-attention-soft", "Waiting, needs a decision"],
  ["--color-urgent-soft", "Urgent, errors, missed"],
  ["--color-info-soft", "Under way, notices"],
  ["--color-neutral-soft", "Neutral tag, skeleton"],
];

const TYPE_SCALE = [
  ["--text-24", "24", 700, "Page title"],
  ["--text-22", "22", 700, "The figure in a number card"],
  ["--text-18", "18", 700, "Section heading (h2), dialog title"],
  ["--text-16", "16", 700, "Panel title"],
  ["--text-15", "15", 400, "Body"],
  ["--text-14", "14", 400, "Field labels (at 600), secondary lines"],
  ["--text-13", "13", 600, "Status labels, table headers, hints"],
  ["--text-12", "12", 400, "The floor: count badges, legal lines"],
];

const VISITS = [
  { id: "v1", caregiver: "Shahana Akter", service: "Personal care", who: "আব্বা (Abba)", dates: "9 Nov – 28 Feb · 48 visits", status: "accepted" },
  { id: "v2", caregiver: "Sumaiya Khatun", service: "Companionship", who: "Amma", dates: "12 Nov – 31 Dec · 14 visits", status: "confirmed" },
  { id: "v3", caregiver: "Farhana Yasmin", service: "Companionship", who: "আব্বা (Abba)", dates: "Sat 6 Dec · 1 visit", status: "pending" },
  { id: "v4", caregiver: "Md. Jahangir Alam", service: "Personal care", who: "Amma", dates: "Fri 28 Nov · 1 visit", status: "declined" },
];

const ESSENTIALS = [
  { id: "e1", items: "Rice 5 kg, lentils 2 kg, low-sugar biscuits", who: SAMPLE.parent, amount: 1850, status: "submitted", at: sampleInstant(0, 2, 40) },
  { id: "e2", items: "Blood-pressure tablets (30), glucose strips", who: SAMPLE.parent, amount: 2499.5, status: "purchased", at: sampleInstant(-1, 9, 5) },
  { id: "e3", items: "Fruit, milk, eggs", who: "আব্দুল করিম", amount: 920, status: "delivered", at: sampleInstant(-3, 6, 30) },
  { id: "e4", items: "Winter blanket", who: SAMPLE.parent, amount: 1400, status: "rejected", at: sampleInstant(-6, 11, 0) },
];

const PAYMENTS = [
  { id: "p1", family: "Nusrat", plan: "Premium, monthly", amount: 1850, status: "completed", at: sampleInstant(-1, 15, 12) },
  { id: "p2", family: "Tanvir Ahmed", plan: "Premium, quarterly", amount: 12499.5, status: "pending", at: sampleInstant(-2, 8, 47) },
  { id: "p3", family: "Farzana Haque", plan: "Premium, monthly", amount: 711.1, status: "failed", at: sampleInstant(-4, 4, 40) },
  { id: "p4", family: "Imran Chowdhury", plan: "Premium, monthly", amount: 1850, status: "refunded", at: sampleInstant(-9, 12, 3) },
];

/**
 * One titled block of the reference page.
 * @param {{id: string, title: string, note?: import("react").ReactNode, children: import("react").ReactNode}} props - Anchor id, heading, usage note and examples.
 * @returns {import("react").ReactElement} Section.
 * @sideEffects None.
 */
function Section({ id, title, note, children }) {
  return (
    <section id={id} className="stack" style={SECTION_STYLE} aria-labelledby={`${id}-title`}>
      <div className="stack" style={{ "--stack-gap": "var(--space-1)" }}>
        <h2 id={`${id}-title`}>{title}</h2>
        {note && <p style={NOTE_STYLE}>{note}</p>}
      </div>
      {children}
    </section>
  );
}

/**
 * A simulated request for the LoadState demo.
 * @param {"ready"|"empty"|"error"} outcome - What the request should do.
 * @returns {Promise<Array<object>>} Sample rows, an empty list, or a rejection shaped like an axios error.
 */
function fakeRequest(outcome) {
  return new Promise((resolve, reject) => {
    setTimeout(() => {
      if (outcome === "error") {
        reject({ response: { data: { message: "The care record service did not answer. Nothing has been lost." } } });
      } else {
        resolve(outcome === "empty" ? [] : ESSENTIALS.slice(0, 3));
      }
    }, 900);
  });
}

/**
 * Renders every primitive and shared component in realistic states.
 * Registered at /__ui in development only.
 * @param {void} _unused - This page accepts no props.
 * @returns {import("react").ReactElement} Reference page.
 * @sideEffects Shows toasts and dialogs on request; nothing is sent to the API.
 */
export default function DevKitchenSink() {
  const { showToast } = useToast();
  const [mood, setMood] = useState("");
  const [meal, setMeal] = useState("full");
  const [observations, setObservations] = useState(["Ate well"]);
  const [view, setView] = useState("upcoming");
  const [reason, setReason] = useState("");
  const [whoBuys, setWhoBuys] = useState("caregiver");
  const [tab, setTab] = useState("schedule");
  const [page, setPage] = useState(3);
  const [outcome, setOutcome] = useState("ready");
  const [isDialogOpen, setIsDialogOpen] = useState(false);
  const [isSheetOpen, setIsSheetOpen] = useState(false);
  const [sheetForm, setSheetForm] = useState({ doctor: "", when: careNowInputValue(), notes: "" });
  const [confirm, setConfirm] = useState(null);
  const [isConfirmBusy, setIsConfirmBusy] = useState(false);
  const [taskDone, setTaskDone] = useState(false);
  const [approved, setApproved] = useState(false);

  const demo = useAsync(() => fakeRequest(outcome), [outcome]);
  const isSheetDirty = sheetForm.doctor !== "" || sheetForm.notes !== "";

  const approval = useDeferredAction(
    () => showToast(`Approval sent to ${SAMPLE.caregiver}`, "info"),
    { delayMs: 6000 },
  );

  /**
   * Demonstrates the delayed-commit undo used for approving essentials.
   * @returns {void}
   * @sideEffects Schedules the (pretend) commit and shows a toast with Undo.
   */
  function approveWithUndo() {
    setApproved(true);
    approval.run();
    showToast(`Approved ${formatMoney(1850)}`, "success", {
      durationMs: 6000,
      action: {
        label: "Undo",
        onClick: () => {
          approval.undo();
          setApproved(false);
        },
      },
    });
  }

  /**
   * Demonstrates real undo (the API call is reversible): mark a task done.
   * @returns {void}
   * @sideEffects Updates local state and shows a toast with Undo.
   */
  function completeTaskWithUndo() {
    setTaskDone(true);
    showToast("Marked done: Morning medicines", "success", {
      action: { label: "Undo", onClick: () => setTaskDone(false) },
    });
  }

  /**
   * Pretends to run the confirmed action.
   * @returns {void}
   * @sideEffects Shows the busy state, then closes the dialog and confirms with a toast.
   */
  function runConfirmedAction() {
    setIsConfirmBusy(true);
    setTimeout(() => {
      setIsConfirmBusy(false);
      showToast(confirm === "danger" ? "Friday's visit is cancelled" : `Report sent to ${SAMPLE.family}`, "success");
      setConfirm(null);
    }, 900);
  }

  /**
   * Closes the sheet and clears its form.
   * @returns {void}
   * @sideEffects Resets local form state.
   */
  function closeSheet() {
    setIsSheetOpen(false);
    setSheetForm({ doctor: "", when: careNowInputValue(), notes: "" });
  }

  return (
    <div style={PAGE_STYLE}>
      <PageHeader
        title="Design system"
        meta="The owner’s chosen style: Manrope, teal, grey rounded panels on a white page, pill buttons and chips, soft tinted labels. Development only."
        back={{ to: "/", label: "Home" }}
        actions={
          <>
            <ThemeToggle showLabel />
            <a className="button button--secondary" href="#modals">Jump to modals</a>
          </>
        }
      >
        <nav className="cluster" aria-label="Sections" style={{ "--cluster-gap": "var(--space-2) var(--space-4)" }}>
          {[
            ["dashboard", "Dashboard"], ["list", "List page"], ["form", "Form"], ["tokens", "Colour"], ["type", "Type"],
            ["buttons", "Buttons"], ["fields", "Fields"], ["chips", "Chips"], ["status", "Status labels"], ["alerts", "Alerts"],
            ["loadstate", "Load state"], ["surfaces", "Panels and rows"], ["tables", "Tables"], ["tabs", "Tabs"],
            ["people", "People, time, money"], ["notes", "Care notes"], ["pagination", "Pagination"], ["toasts", "Toasts"],
            ["modals", "Modals"], ["compact", "Compact density"], ["bare", "Bare elements"],
          ].map(([id, label]) => (
            <a key={id} href={`#${id}`}>{label}</a>
          ))}
        </nav>
      </PageHeader>

      {/* ------------------------------------------------------------ */}
      <Section
        id="dashboard"
        title="A dashboard: number cards first"
        note="A page title with a muted line and the primary pill button at the top right; then four number cards built from real data; then grey panels. Each card links to the page that explains its number. When there is no data a card shows “—” and a muted note — never a zero or an invented figure."
      >
        <div className="stack" style={EXAMPLE_STYLE}>
          <div className="page-header__row">
            <div className="page-header__text">
              <h3 className="page-header__title" data-script="mixed">Today for আব্বা (Abba)</h3>
              <p className="page-header__meta">Dhanmondi, Dhaka · 9:42 pm there, 10:42 am for you</p>
            </div>
            <div className="page-header__actions">
              <Link className="button button--primary" to="/">Find a caregiver</Link>
            </div>
          </div>

          <div className="stats">
            <StatCard icon={CalendarIcon} label="Next visit" value="Tomorrow" note="9–11 am, Shahana" to="/" />
            <StatCard icon={HeartPulseIcon} label="Blood pressure" value="132/84" note="mmHg, today" to="/" />
            <StatCard icon={BloodIcon} label="Blood sugar" value="118" note="mg/dL, fasting" to="/" />
            <StatCard icon={ClipboardListIcon} label="Needs you" value="2" note="1 approval, 1 request" to="/" />
          </div>

          <div style={SPLIT_STYLE}>
            <section className="panel" style={SPLIT_MAIN_STYLE} aria-labelledby="ks-report-title">
              <h3 className="block__title" id="ks-report-title">
                Latest report <StatusTag tone="success" label="All medicines taken" />
              </h3>
              <div className="stack" style={{ "--stack-gap": "var(--space-3)" }}>
                <p>Mood good. Ate a full meal. Blood pressure 132/84 mmHg.</p>
                <CareNote
                  text="Khala was in good spirits this morning and finished her whole breakfast."
                  author={SAMPLE.caregiver}
                  at={SAMPLE.checkOut}
                />
                <div className="cluster">
                  <Link className="button button--secondary" to="/">Read the report</Link>
                </div>
              </div>
            </section>

            <section className="panel" style={SPLIT_SIDE_STYLE} aria-labelledby="ks-needs-title">
              <h3 className="block__title" id="ks-needs-title">
                Needs you <span className="count">2</span>
              </h3>
              <div className="block__item">
                <div>
                  <strong>Essentials for Amma</strong>
                  <small>{formatMoney(1850)} · Shahana buys</small>
                </div>
                <Button onClick={approveWithUndo}>Approve</Button>
              </div>
              <div className="block__item">
                <div>
                  <strong>Farhana has not answered</strong>
                  <small>Saturday 6 Dec</small>
                </div>
                <Button variant="secondary">View</Button>
              </div>
            </section>
          </div>

          <div className="stack" style={{ "--stack-gap": "var(--space-2)" }}>
            <p style={NOTE_STYLE}>No data yet, a tone for the icon square, and a card that is not a link:</p>
            <div className="stats">
              <StatCard icon={BloodIcon} label="Blood sugar" value={null} note="No reading yet" />
              <StatCard icon={AlertIcon} label="Open complaints" value="1" note="Waiting 2 days" tone="urgent" to="/" />
              <StatCard icon={ClipboardListIcon} label="Applications waiting" value="4" note="Oldest: 3 days" tone="attention" to="/" />
              <StatCard icon={StethoscopeIcon} label="Doctor visits" value="2" note="This month" tone="success" />
            </div>
          </div>
        </div>
      </Section>

      {/* ------------------------------------------------------------ */}
      <Section
        id="list"
        title="A list page: tabs and a table"
        note="Title, a muted line, the primary button top right; in-page tabs with counts; then a table directly on the white page — white header with muted labels, hairline rows, soft tinted status labels, a secondary pill button per row."
      >
        <div className="stack" style={EXAMPLE_STYLE}>
          <div className="page-header__row">
            <div className="page-header__text">
              <h3 className="page-header__title">Visits</h3>
              <p className="page-header__meta">3 bookings are current. 1 is waiting for a caregiver’s answer.</p>
            </div>
            <div className="page-header__actions">
              <Link className="button button--primary" to="/">Find a caregiver</Link>
            </div>
          </div>

          <nav className="tabs" aria-label="Bookings by status">
            <a className="tabs__tab" href="#list" aria-current="page">Current 3</a>
            <a className="tabs__tab" href="#list">Completed 3</a>
            <a className="tabs__tab" href="#list">Cancelled 2</a>
          </nav>

          <div className="table-wrap">
            <table className="table table--stack">
              <thead>
                <tr>
                  <th scope="col">Caregiver</th>
                  <th scope="col">For</th>
                  <th scope="col">Dates</th>
                  <th scope="col">Status</th>
                  <th scope="col" className="table__actions"><span className="sr-only">Actions</span></th>
                </tr>
              </thead>
              <tbody>
                {VISITS.map((visit) => (
                  <tr key={visit.id}>
                    <th scope="row">
                      {visit.caregiver}
                      <div style={{ ...NOTE_STYLE, fontWeight: "var(--weight-regular)", fontSize: "var(--text-14)" }}>{visit.service}</div>
                    </th>
                    <td data-label="For">{visit.who}</td>
                    <td data-label="Dates">{visit.dates}</td>
                    <td data-label="Status"><StatusTag status={visit.status} domain="booking" /></td>
                    <td className="table__actions"><Button variant="secondary">Open</Button></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </Section>

      {/* ------------------------------------------------------------ */}
      <Section
        id="form"
        title="A form in panels"
        note="Fields are grouped in grey panels; inputs and unselected chips are white so they stand out. Chips first, typing second. The primary action is a filled teal pill; the secondary is white."
      >
        <div className="stack" style={EXAMPLE_STYLE}>
          <div className="page-header__row">
            <div className="page-header__text">
              <h3 className="page-header__title">Visit report</h3>
              <p className="page-header__meta">For আব্বা (Abba) · today</p>
            </div>
          </div>

          <section className="panel">
            <div className="stack">
              <ChoiceChips
                legend="Mood"
                name="ks-form-mood"
                value={mood || "good"}
                onChange={setMood}
                options={[
                  { value: "excellent", label: "Excellent" },
                  { value: "good", label: "Good" },
                  { value: "okay", label: "Okay" },
                  { value: "low", label: "Low" },
                ]}
              />
              <ChoiceChips
                legend="Meals"
                name="ks-form-meals"
                value={meal}
                onChange={setMeal}
                options={[
                  { value: "full", label: "Full meal" },
                  { value: "partial", label: "Ate part" },
                  { value: "missed", label: "Did not eat" },
                ]}
              />
            </div>
          </section>

          <section className="panel">
            <div className="form-grid form-grid--two">
              <Input label="Blood pressure" id="ks-form-bp" inputMode="numeric" defaultValue="132 / 84" hint="mmHg" />
              <Input label="Checked in" id="ks-form-in" type="datetime-local" defaultValue={careNowInputValue()} hint="Bangladesh time" />
              <Textarea label="What you noticed" id="ks-form-note" wide defaultValue="Khala was in good spirits this morning and finished her whole breakfast." />
            </div>
          </section>

          <div className="cluster">
            <Button>Send report</Button>
            <Button variant="secondary">Save draft</Button>
          </div>
        </div>
      </Section>

      {/* ------------------------------------------------------------ */}
      <Section
        id="tokens"
        title="Colour"
        note="A white page with light grey panels. One brand hue, teal: the chosen teal for icons, tints and focus, and one shade deeper wherever it carries text. Green, amber, red and blue appear only in status labels and alerts, as soft tints. No gradients, no cream, no second brand colour."
      >
        <div style={SWATCH_GRID_STYLE}>
          {COLOUR_TOKENS.map(([token, use]) => (
            <div key={token} className="stack" style={{ "--stack-gap": "var(--space-1)" }}>
              <div
                style={{
                  height: "var(--space-12)",
                  borderRadius: "var(--radius-sm)",
                  border: "1px solid var(--color-border)",
                  background: `var(${token})`,
                }}
              />
              <code>{token}</code>
              <small style={NOTE_STYLE}>{use}</small>
            </div>
          ))}
        </div>
      </Section>

      {/* ------------------------------------------------------------ */}
      <Section
        id="type"
        title="Type"
        note="Manrope for everything, headings included, with Noto Sans Bengali for Bengali. Body is 15 px. Headings are normal size and bold. Letter-spacing is 0; no uppercase labels; no display or serif face."
      >
        <section className="panel">
          <h3 className="block__title">Scale</h3>
          <div className="stack" style={{ "--stack-gap": "var(--space-3)" }}>
            {TYPE_SCALE.map(([token, size, weight, use]) => (
              <div key={token} style={{ display: "grid", gap: "2px" }}>
                <span style={{ fontSize: `var(${token})`, fontWeight: weight, lineHeight: 1.4 }}>
                  How is Ma today? {SAMPLE.parent}
                </span>
                <small style={NOTE_STYLE}><code>{token}</code> · {size} px · {weight} · {use}</small>
              </div>
            ))}
          </div>
        </section>
        <div style={COLUMNS_STYLE}>
          <section className="panel">
            <h3 className="block__title">Weights, both scripts</h3>
            <p>400 Rahima Begum রহিমা বেগম 128/82</p>
            <p style={{ fontWeight: "var(--weight-medium)" }}>500 Rahima Begum রহিমা বেগম 128/82</p>
            <p style={{ fontWeight: "var(--weight-strong)" }}>600 Rahima Begum রহিমা বেগম 128/82</p>
            <p style={{ fontWeight: "var(--weight-bold)" }}>700 Rahima Begum রহিমা বেগম 128/82</p>
          </section>
          <section className="panel">
            <h3 className="block__title">Figures that line up</h3>
            <p className="tabular">128/82 · 131/85 · 118/79</p>
            <p className="tabular">9:02 am · 11:17 am · 4:40 pm</p>
            <p className="tabular">৳1,850 · ৳12,499.50 · ৳711.10</p>
            <p style={NOTE_STYLE}><small>Manrope’s figures are proportional by default. Tables, number cards, <code>.figure</code>, <code>.row__meta</code> and <code>.tabular</code> turn tabular figures on; running text stays proportional.</small></p>
          </section>
          <section className="panel">
            <h3 className="block__title">Wordmark</h3>
            <Logo to="#type" />
          </section>
        </div>
      </Section>

      {/* ------------------------------------------------------------ */}
      <Section
        id="buttons"
        title="Buttons"
        note="Pill-shaped. Primary is filled teal; secondary is white with a light outline; ghost is teal text; danger is solid red; quiet danger is white with red text. One primary per view. A label states the consequence, and a disabled button says, beside it, what is missing."
      >
        <div className="stack">
          <div className="cluster">
            <Button>Approve {formatMoney(1850)}</Button>
            <Button variant="secondary">Ask a question</Button>
            <Button variant="ghost">Not now</Button>
            <Button variant="danger">Cancel visit</Button>
            <Button variant="danger-quiet">Remove task</Button>
          </div>
          <div className="cluster">
            <Button><PlusIcon size={18} strokeWidth={1.8} aria-hidden="true" />Book a visit</Button>
            <Button variant="secondary"><PhoneIcon size={18} strokeWidth={1.8} aria-hidden="true" />Call Shahana</Button>
            <Link className="button button--secondary" to="/">A link styled as a button</Link>
            <IconButton label="Edit instructions"><PencilIcon size={18} strokeWidth={1.8} aria-hidden="true" /></IconButton>
            <IconButton label="Delete task"><TrashIcon size={18} strokeWidth={1.8} aria-hidden="true" /></IconButton>
          </div>
          <div className="cluster">
            <Button isLoading>Send report to Nusrat</Button>
            <Button variant="secondary" isLoading>Save draft</Button>
            <Button variant="danger" isLoading>Cancel visit</Button>
          </div>
          <div className="cluster">
            <Button disabled>Confirm booking</Button>
            <span style={NOTE_STYLE}>Choose a day and a time slot to confirm.</span>
          </div>
          <div className="cluster">
            <Button>অনুমোদন করুন</Button>
            <Button variant="secondary">প্রশ্ন করুন</Button>
            <span style={NOTE_STYLE}>Bengali labels sit on the same centre line.</span>
          </div>
          <section className="panel">
            <h3 className="block__title">On a panel</h3>
            <div className="cluster">
              <Button>Approve {formatMoney(1850)}</Button>
              <Button variant="secondary">View</Button>
              <Button variant="ghost">Decline</Button>
              <Button variant="danger-quiet">Remove</Button>
            </div>
          </section>
          <div style={READING_STYLE}>
            <Button block>Confirm Fri 4 Dec, 9–11 am</Button>
          </div>
        </div>
      </Section>

      {/* ------------------------------------------------------------ */}
      <Section
        id="fields"
        title="Fields"
        note="Label above in 600, a white control with a 1 px outline and 12 px corners, help below, then the error with the server’s own message. Focus is a teal ring. Ask only what is needed; offer a choice before a text box."
      >
        <div>
          <form className="form-grid form-grid--two" style={READING_STYLE} noValidate onSubmit={(event) => event.preventDefault()}>
            <Input label="Approved budget (৳)" id="ks-budget" inputMode="numeric" defaultValue="1,850" hint="Shahana estimated about ৳1,850 for this list." />
            <Input label="Phone" id="ks-phone" type="tel" inputMode="tel" autoComplete="tel" placeholder="01XXXXXXXXX" />
            <Input label="Home address" id="ks-address" wide defaultValue="বাড়ি ১২, রোড ৫, ধানমন্ডি" error="Enter the district as well, for example Dhaka." />
            <Input label="Password" id="ks-password" type="password" showPasswordToggle autoComplete="new-password" defaultValue="correct horse" hint="At least 8 characters." />
            <Input label="Birth date" id="ks-birth" type="date" defaultValue="1948-03-21" />
            <Select label="District" id="ks-district" placeholder="Choose a district" options={["Dhaka", "Chattogram", "Sylhet", "Rajshahi", "Khulna", "Barishal", "Rangpur", "Mymensingh"]} defaultValue="Dhaka" hint="A select is for long lists. Up to seven options are chips." />
            <Input label="Measured at" id="ks-measured" type="datetime-local" defaultValue={careNowInputValue()} hint="Bangladesh time" />
            <Textarea label="Instructions for the caregiver" id="ks-notes" wide defaultValue={"Ma takes her blood-pressure tablet after breakfast.\nচা-তে চিনি দেবেন না।"} hint="Shown to the caregiver at the start of each visit." />
            <Input label="Email" id="ks-email" type="email" defaultValue="nusrat@example.org" disabled wide hint="Verified. Contact support to change it." />
          </form>
        </div>
        <Card>
          <div className="stack" style={READING_STYLE}>
            <h3 className="block__label">The raw class contract</h3>
            <p style={NOTE_STYLE}>
              The components above emit exactly this markup, and it keeps working wherever it is written by hand.
            </p>
            <div className="form-grid">
              <label className="field">
                <span>Doctor's name</span>
                <input className="input" defaultValue="Dr. Farhana Islam" />
                <small className="field__hint">As printed on the prescription.</small>
              </label>
              <label className="field">
                <span>Blood sugar context</span>
                <select className="input" defaultValue="fasting">
                  <option value="fasting">Fasting</option>
                  <option value="after-meal">After a meal</option>
                </select>
              </label>
              <label className="field">
                <span>Weight (kg)</span>
                <input className="input input--error" defaultValue="5.4" aria-invalid="true" />
                <small className="field__error">Enter a weight between 20 and 250 kg.</small>
              </label>
            </div>
          </div>
        </Card>
      </Section>

      {/* ------------------------------------------------------------ */}
      <Section
        id="chips"
        title="Choice chips"
        note="Pill chips: real radios and checkboxes in a fieldset, so Tab reaches the group and arrow keys move within it. Unselected is white with an outline; selected is the teal tint with a teal border and a deep-teal label. They replace selects with up to seven options and every “reason” text box. Never pre-select an answer the person has not given."
      >
        <div>
          <div className="stack" style={{ "--stack-gap": "var(--space-6)" }}>
            <ChoiceChips
              legend="How was her mood?"
              name="ks-mood"
              value={mood}
              onChange={setMood}
              options={[
                { value: "excellent", label: "Excellent" },
                { value: "good", label: "Good" },
                { value: "okay", label: "Okay" },
                { value: "low", label: "Low" },
                { value: "distressed", label: "Distressed" },
              ]}
            />
            <ChoiceChips
              legend="What did you notice? Choose any that apply"
              name="ks-observations"
              multiple
              allowOther
              otherInputLabel="Something else you noticed"
              value={observations}
              onChange={setObservations}
              options={["Ate well", "Took all medicines", "Walked a little", "Slept in the afternoon", "Knee pain"]}
              hint={`Sends: ${JSON.stringify(observations)}`}
            />
            <ChoiceChips
              legend="Why are you declining?"
              name="ks-reason"
              allowOther
              value={reason}
              onChange={setReason}
              options={["Not available that day", "Too far to travel", "Already booked"]}
              error={reason ? undefined : "Choose a reason so the family knows what to change."}
            />
            <ChoiceChips
              legend="Who buys?"
              name="ks-who"
              variant="segmented"
              value={whoBuys}
              onChange={setWhoBuys}
              options={[
                { value: "caregiver", label: "Caregiver buys" },
                { value: "family", label: "I will order" },
              ]}
            />
            <ChoiceChips
              legend="Show"
              hideLegend
              name="ks-view"
              variant="segmented"
              value={view}
              onChange={setView}
              options={[
                { value: "upcoming", label: "Upcoming" },
                { value: "past", label: "Past" },
                { value: "cancelled", label: "Cancelled" },
              ]}
            />
            <ChoiceChips
              legend="Frequency (unavailable on this plan)"
              name="ks-disabled"
              disabled
              value="one-time"
              onChange={() => {}}
              options={[{ value: "one-time", label: "One visit" }, { value: "scheduled", label: "Every week" }]}
            />
          </div>
        </div>
      </Section>

      {/* ------------------------------------------------------------ */}
      <Section
        id="status"
        title="Status tags"
        note="Soft tinted pills, never colour alone: success is green, attention amber, urgent red (with a small alert glyph), info blue, neutral grey. Cancelled and declined are neutral, not red. Every stored status comes from lib/statusMap.js."
      >
        <div>
          <div className="stack">
            <div className="cluster">
              <StatusTag tone="neutral" label="Neutral" />
              <StatusTag tone="info" label="Info" />
              <StatusTag tone="attention" label="Needs your decision" />
              <StatusTag tone="urgent" label="Act now" />
              <StatusTag tone="success" label="Report filed" />
              <StatusTag status="a-new-backend-status" domain="booking" />
            </div>
            <hr />
            <dl style={{ display: "grid", gap: "var(--space-3)", margin: 0 }}>
              {Object.entries(STATUS_MAP).map(([domain, statuses]) => (
                <div key={domain} style={{ display: "grid", gridTemplateColumns: "minmax(0, 7.5rem) minmax(0, 1fr)", gap: "var(--space-3)", alignItems: "baseline" }}>
                  <dt><code>{domain}</code></dt>
                  <dd className="cluster">
                    {Object.keys(statuses).map((status) => (
                      <StatusTag key={status} status={status} domain={domain} />
                    ))}
                  </dd>
                </div>
              ))}
            </dl>
          </div>
        </div>
      </Section>

      {/* ------------------------------------------------------------ */}
      <Section
        id="alerts"
        title="Alerts"
        note="Inline, next to the cause, with the specific message: a soft tinted panel in the matching status tint with a bold title. Success is a toast, not an alert, unless it must stay on the page."
      >
        <div className="stack" style={{ ...READING_STYLE, "--stack-gap": "var(--space-3)" }}>
          <div className="alert alert--error" role="alert">
            <AlertIcon size={20} strokeWidth={1.8} aria-hidden="true" />
            <div>
              <strong className="alert__title">That time is already booked</strong>
              Shahana has another visit on Friday from 9 to 11 am. Choose a different slot.
            </div>
          </div>
          <div className="alert alert--warning">
            <div>
              <strong className="alert__title">Your plan ends in 3 days</strong>
              Visits already booked will still take place.
            </div>
            <Link className="button button--secondary alert__action" to="/">Renew</Link>
          </div>
          <div className="alert alert--info">
            <InfoIcon size={20} strokeWidth={1.8} aria-hidden="true" />
            <div>Money for essentials is settled between you and the caregiver, outside ProbashiCare.</div>
          </div>
          <div className="alert alert--success">
            <div><strong className="alert__title">Your email is verified</strong>You can sign in now.</div>
          </div>
          <div className="alert">A neutral notice: this booking was made before the plan changed.</div>
          <div className="alert alert--error">Plain text only: we could not save the report. Check the blood-pressure reading and try again.</div>
        </div>
      </Section>

      {/* ------------------------------------------------------------ */}
      <Section
        id="loadstate"
        title="Load state"
        note="Skeleton, then an error with Try again, and an empty state only after a successful empty response. A failed or in-flight request never shows as “nothing here”, as zeros or as a number card with an invented figure."
      >
        <div style={COLUMNS_STYLE}>
          <div className="stack" style={{ "--stack-gap": "var(--space-2)" }}>
            <code>status="loading"</code>
            <div><LoadState status="loading" /></div>
          </div>
          <div className="stack" style={{ "--stack-gap": "var(--space-2)" }}>
            <code>status="error"</code>
            <LoadState status="error" error={{ response: { data: { message: "The server took too long to answer." } } }} onRetry={() => showToast("Retrying", "info")} />
          </div>
          <div className="stack" style={{ "--stack-gap": "var(--space-2)" }}>
            <code>status="empty"</code>
            <LoadState
              status="empty"
              empty={{
                title: "No essentials requests yet",
                body: "When Shahana asks for groceries or medicines, the request appears here for you to approve.",
                action: <Link className="button button--secondary" to="/">See how essentials work</Link>,
              }}
            />
          </div>
          <div className="stack" style={{ "--stack-gap": "var(--space-2)" }}>
            <code>status="ready"</code>
            <LoadState status="ready">
              <ul className="card card--flush">
                <li className="row"><div className="row__main"><span className="row__title">Rice 5 kg, lentils 2 kg</span><span className="row__sub">{SAMPLE.parent}</span></div><span className="row__meta"><Money amount={1850} /></span></li>
                <li className="row"><div className="row__main"><span className="row__title">Fruit, milk, eggs</span><span className="row__sub">আব্দুল করিম</span></div><span className="row__meta"><Money amount={920} /></span></li>
              </ul>
            </LoadState>
          </div>
        </div>

        <Card>
          <div className="stack">
            <h3 className="block__label">Live, with useAsync</h3>
            <ChoiceChips
              legend="The next request will"
              name="ks-outcome"
              variant="segmented"
              value={outcome}
              onChange={setOutcome}
              options={[{ value: "ready", label: "Succeed" }, { value: "empty", label: "Return nothing" }, { value: "error", label: "Fail" }]}
            />
            <LoadState
              status={demo.status}
              error={demo.error}
              onRetry={demo.reload}
              empty={{ title: "No essentials requests yet", body: "Requests from the caregiver appear here." }}
            >
              {() => (
                <ul className="card card--flush">
                  {demo.data.map((request) => (
                    <li className="row" key={request.id}>
                      <div className="row__main">
                        <span className="row__title">{request.items}</span>
                        <span className="row__sub">{request.who} · {formatRelativeTime(request.at)}</span>
                      </div>
                      <StatusTag status={request.status} domain="grocery" />
                      <span className="row__meta"><Money amount={request.amount} /></span>
                    </li>
                  ))}
                </ul>
              )}
            </LoadState>
            <div className="cluster">
              <Button variant="secondary" onClick={() => demo.reload()}>Reload</Button>
              <Button variant="ghost" onClick={() => demo.reload({ silent: true })}>Reload quietly</Button>
              <span style={NOTE_STYLE}>status: <code>{demo.status}</code>{demo.refreshing ? " (refreshing)" : ""}</span>
            </div>
          </div>
        </Card>

        <Card>
          <div className="stack" style={READING_STYLE}>
            <h3 className="block__label">Skeletons</h3>
            <p style={NOTE_STYLE}>Shape the skeleton like the content that will replace it. Pass it to LoadState as <code>skeleton</code>.</p>
            <SkeletonText lines={3} />
            <span className="skeleton skeleton--block" />
          </div>
        </Card>
      </Section>

      {/* ------------------------------------------------------------ */}
      <Section
        id="surfaces"
        title="Panels and rows"
        note="Every section is a light grey rounded panel (.panel, .card, <Card>): no border, no shadow, never one inside another. A list of like things is rows divided by hairlines inside one panel. Icons are welcome beside a panel title and in rows where they help scanning."
      >
        <section className="panel" aria-labelledby="ks-requests-title">
          <h3 className="block__title" id="ks-requests-title">
            <ShoppingBasketIcon size={18} strokeWidth={1.8} aria-hidden="true" />
            Essentials requests
          </h3>
          <ul style={{ listStyle: "none", margin: 0, padding: 0 }}>
            {ESSENTIALS.map((request) => (
              <li className="row" key={request.id}>
                <div className="row__main">
                  <span className="row__title">{request.items}</span>
                  <span className="row__sub">{request.who} · <VisitTime value={request.at} zoneLabel="short" /></span>
                </div>
                <StatusTag status={request.status} domain="grocery" />
                <span className="row__meta"><Money amount={request.amount} /></span>
                <div className="row__action">
                  {request.status === "submitted" ? (
                    <Button onClick={approveWithUndo} disabled={approved}>{approved ? "Approved" : `Approve ${formatMoney(request.amount)}`}</Button>
                  ) : (
                    <Button variant="secondary">View</Button>
                  )}
                </div>
              </li>
            ))}
          </ul>
        </section>

        <div style={COLUMNS_STYLE}>
          <nav className="card card--flush" aria-label="Parents">
            <Link className="row" to="/">
              <Avatar name={SAMPLE.parent} />
              <div className="row__main">
                <span className="row__title">{SAMPLE.parent}</span>
                <span className="row__sub">Dhanmondi, Dhaka · Last report today, 9:02 am</span>
              </div>
              <StatusTag tone="attention" label="1 decision" />
            </Link>
            <Link className="row" to="/">
              <Avatar name="আব্দুল করিম" />
              <div className="row__main">
                <span className="row__title">আব্দুল করিম</span>
                <span className="row__sub">Sylhet Sadar, Sylhet · Last report yesterday</span>
              </div>
              <StatusTag tone="success" label="All well" />
            </Link>
          </nav>

          <Card>
            <h3 className="block__title">Today’s tasks</h3>
            <div className="row">
              <span className="icon-tile icon-tile--sm" aria-hidden="true"><ClipboardListIcon size={16} strokeWidth={1.8} /></span>
              <div className="row__main">
                <span className="row__title" style={taskDone ? { textDecoration: "line-through" } : undefined}>Morning medicines</span>
                <span className="row__sub">Amlodipine 5 mg after breakfast</span>
              </div>
              <StatusTag status={taskDone ? "completed" : "pending"} domain="task" />
              <div className="row__action">
                <Button variant="secondary" onClick={completeTaskWithUndo} disabled={taskDone}>Mark done</Button>
              </div>
            </div>
            <div className="row">
              <span className="icon-tile icon-tile--sm" aria-hidden="true"><HeartPulseIcon size={16} strokeWidth={1.8} /></span>
              <div className="row__main">
                <span className="row__title">Ten-minute walk</span>
                <span className="row__sub">Corridor only; no stairs while the knee is stiff</span>
              </div>
              <StatusTag status="skipped" domain="task" />
            </div>
          </Card>
        </div>

        <div style={COLUMNS_STYLE}>
          <section className="panel">
            <h3 className="block__title">Latest readings</h3>
            <dl style={READINGS_STYLE}>
              <dt>Blood pressure</dt>
              <dd><span className="figure" style={{ "--figure-size": "var(--text-18)" }}>132/84<span className="figure__unit">mmHg</span></span></dd>
              <dt>Blood sugar, fasting</dt>
              <dd><span className="figure" style={{ "--figure-size": "var(--text-18)" }}>118<span className="figure__unit">mg/dL</span></span></dd>
              <dt>Weight</dt>
              <dd><span className="figure" style={{ "--figure-size": "var(--text-18)" }}>61.5<span className="figure__unit">kg</span></span></dd>
            </dl>
          </section>
          <section className="panel">
            <h3 className="block__title">Icon tiles</h3>
            <div className="cluster" style={{ "--cluster-gap": "var(--space-3)" }}>
              <span className="icon-tile" aria-hidden="true"><CalendarIcon size={18} strokeWidth={1.8} /></span>
              <span className="icon-tile" aria-hidden="true"><HeartPulseIcon size={18} strokeWidth={1.8} /></span>
              <span className="icon-tile" aria-hidden="true"><ShoppingBasketIcon size={18} strokeWidth={1.8} /></span>
              <span className="icon-tile icon-tile--sm" aria-hidden="true"><StethoscopeIcon size={16} strokeWidth={1.8} /></span>
              <span style={NOTE_STYLE}><code>.icon-tile</code> 34 px, <code>.icon-tile--sm</code> 28 px</span>
            </div>
          </section>
        </div>
      </Section>

      {/* ------------------------------------------------------------ */}
      <Section
        id="tables"
        title="Tables"
        note="A real table for admin lists and data-heavy lists on desktop, directly on the white page: a white header with muted labels, hairline rows, right-aligned tabular numbers. No zebra, no outer box. With .table--stack and data-label on each cell, rows become labelled blocks on phones."
      >
        <div className="table-wrap">
          <table className="table table--stack">
            <thead>
              <tr>
                <th scope="col">Family</th>
                <th scope="col">Plan</th>
                <th scope="col">Paid</th>
                <th scope="col">Status</th>
                <th scope="col" className="table__num">Amount</th>
              </tr>
            </thead>
            <tbody>
              {PAYMENTS.map((payment) => (
                <tr key={payment.id}>
                  <th scope="row">{payment.family}</th>
                  <td data-label="Plan">{payment.plan}</td>
                  <td data-label="Paid">{formatRelativeTime(payment.at)}</td>
                  <td data-label="Status"><StatusTag status={payment.status} domain="payment" /></td>
                  <td data-label="Amount" className="table__num"><Money amount={payment.amount} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <div className="table-wrap">
          <table className="table table--compact">
            <caption>Compact: 14 px, tighter rows. Readings from the last three visits, Bangladesh time.</caption>
            <thead>
              <tr>
                <th scope="col">Measured</th>
                <th scope="col" className="table__num">Blood pressure</th>
                <th scope="col" className="table__num">Sugar (mmol/L)</th>
                <th scope="col" className="table__num">Weight (kg)</th>
              </tr>
            </thead>
            <tbody>
              <tr><td><VisitTime value={sampleInstant(0, 3, 2)} zoneLabel="short" /></td><td className="table__num">128/82</td><td className="table__num">6.4</td><td className="table__num">58.2</td></tr>
              <tr><td><VisitTime value={sampleInstant(-2, 5, 17)} zoneLabel="short" /></td><td className="table__num">131/85</td><td className="table__num">7.1</td><td className="table__num">58.0</td></tr>
              <tr><td><VisitTime value={sampleInstant(-4, 10, 40)} zoneLabel="short" /></td><td className="table__num">118/79</td><td className="table__num">5.9</td><td className="table__num">57.6</td></tr>
            </tbody>
          </table>
        </div>
      </Section>

      {/* ------------------------------------------------------------ */}
      <Section
        id="tabs"
        title="Tabs"
        note="Text tabs for page-level views; the selected one is teal, 600, with a 2 px teal underline. State comes from aria-selected (or aria-current on a NavLink), never a class. For a two- or three-way switch use the segmented chips."
      >
        <div className="tabs" role="tablist" aria-label="Visits">
          {[["schedule", "Schedule"], ["caregivers", "Caregivers"], ["tasks", "Care tasks"]].map(([id, label]) => (
            <button
              key={id}
              type="button"
              role="tab"
              id={`ks-tab-${id}`}
              className="tabs__tab"
              aria-selected={tab === id}
              aria-controls="ks-tabpanel"
              tabIndex={tab === id ? 0 : -1}
              onClick={() => setTab(id)}
              onKeyDown={(event) => {
                const order = ["schedule", "caregivers", "tasks"];
                const step = event.key === "ArrowRight" ? 1 : event.key === "ArrowLeft" ? -1 : 0;
                if (step) {
                  const next = order[(order.indexOf(id) + step + order.length) % order.length];
                  setTab(next);
                  document.getElementById(`ks-tab-${next}`)?.focus();
                }
              }}
            >
              {label}
              {id === "tasks" && <span className="tabular"> 3</span>}
            </button>
          ))}
        </div>
        <div id="ks-tabpanel" role="tabpanel" aria-labelledby={`ks-tab-${tab}`} tabIndex={0}>
          <p style={NOTE_STYLE}>
            {tab === "schedule" && "Upcoming and past visits for every parent."}
            {tab === "caregivers" && "Caregivers you can book, with rates and availability."}
            {tab === "tasks" && "What the caregiver should do on each visit."}
          </p>
        </div>
      </Section>

      {/* ------------------------------------------------------------ */}
      <Section
        id="people"
        title="People, time and money"
        note="Every care event is shown in Bangladesh time and says so. The viewer’s own time is added only on the five family surfaces in the spec, and only when their clock differs. Money is written one way. Avatars are round, with the name beside them."
      >
        <div style={COLUMNS_STYLE}>
          <Card>
            <div className="stack" style={{ "--stack-gap": "var(--space-3)" }}>
              <h3 className="block__label">Avatar</h3>
              <div className="cluster" style={{ "--cluster-gap": "var(--space-4)" }}>
                <Avatar name={SAMPLE.parent} size="lg" />
                <Avatar name={SAMPLE.caregiver} />
                <Avatar name={SAMPLE.family} size="sm" />
                <Avatar name="ক্ষিতীশ চন্দ্র" />
                <Avatar />
              </div>
              <div style={PERSON_STYLE}>
                <Avatar name={SAMPLE.parent} size="lg" />
                <div>
                  <strong>{SAMPLE.parent}</strong>
                  <div style={NOTE_STYLE}>Mother · Dhanmondi, Dhaka</div>
                </div>
              </div>
              <small style={NOTE_STYLE}>Sizes sm 32, md 40, lg 56. Always with the name beside it.</small>
            </div>
          </Card>
          <Card>
            <div className="stack" style={{ "--stack-gap": "var(--space-2)" }}>
              <h3 className="block__label">VisitTime</h3>
              <p><VisitTime value={SAMPLE.checkIn} /></p>
              <p><VisitTime value={SAMPLE.checkIn} showLocal /></p>
              <p>Checked in at <VisitTime value={SAMPLE.checkIn} part="time" showLocal />, out at <VisitTime value={SAMPLE.checkOut} part="time" zoneLabel="none" />.</p>
              <p><VisitTime date={SAMPLE.nextVisit} slot="09:00-11:00" /></p>
              <p><VisitTime date={SAMPLE.nextVisit} slot="16:30-19:00" showLocal /></p>
              <p><VisitTime value={SAMPLE.doctorVisit} zoneLabel="short" /> <span style={NOTE_STYLE}>(short label, for tables)</span></p>
              <p>Born <VisitTime kind="date" value="1948-03-21T00:00:00.000Z" weekday={false} /> <span style={NOTE_STYLE}>(a calendar date: no zone)</span></p>
              <small style={NOTE_STYLE}>
                A datetime-local value is Bangladesh time: <code>{careNowInputValue()}</code> is sent as <code>{toCareInstant(careNowInputValue())}</code>.
              </small>
            </div>
          </Card>
          <Card>
            <div className="stack" style={{ "--stack-gap": "var(--space-2)" }}>
              <h3 className="block__label">Money</h3>
              <p><Money amount={1850} /> · <Money amount={12499.5} /> · <Money amount={711.1} /> · <Money amount={0} /></p>
              <p>Missing amount: <Money amount={null} /></p>
              <p style={NOTE_STYLE}>Notification ages stay in the viewer's terms: {formatRelativeTime(Date.now() - 3 * HOUR)}, {formatRelativeTime(Date.now() - 26 * HOUR)}, {formatRelativeTime(Date.now() - 4 * DAY)}.</p>
            </div>
          </Card>
        </div>
      </Section>

      {/* ------------------------------------------------------------ */}
      <Section
        id="notes"
        title="Care notes"
        note="A person’s own words: a quote with a 3 px light bar on the left, in muted text, signed in small muted type with the name and Bangladesh time. No serif, no italics. Used for the caregiver’s observation and a family’s review, nothing else."
      >
        <div style={COLUMNS_STYLE}>
          <CareNote text={SAMPLE.noteEnglish} author={SAMPLE.caregiver} at={SAMPLE.checkOut} />
          <CareNote text={SAMPLE.noteBangla} author="শাহানা আক্তার" at={SAMPLE.checkOut} showLocal />
        </div>
        <CareNote
          text={"She asked for more of the low-sugar biscuits she likes. আজ খালাম্মা ভালো আছেন।\nI will bring the weighing scale on Friday."}
          author={SAMPLE.caregiver}
          at={sampleInstant(-2, 11, 40)}
        />
      </Section>

      {/* ------------------------------------------------------------ */}
      <Section id="pagination" title="Pagination" note="Lists show 10 to 20 items a page. On phones the page numbers give way to Previous, Next and the summary.">
        <Pagination page={page} pages={8} total={152} label="visits" onPageChange={setPage} />
      </Section>

      {/* ------------------------------------------------------------ */}
      <Section
        id="toasts"
        title="Toasts"
        note="Success is confirmed with a toast, with Undo where the action can be reversed. Errors that have a cause on the page go inline instead."
      >
        <div className="cluster">
          <Button variant="secondary" onClick={() => showToast(`Report sent to ${SAMPLE.family}`, "success")}>Success</Button>
          <Button variant="secondary" onClick={() => showToast("We can't reach the server. Check your connection and try again.", "error")}>Error</Button>
          <Button variant="secondary" onClick={() => showToast("Shahana has been told about the change.", "info")}>Info</Button>
          <Button variant="secondary" onClick={completeTaskWithUndo}>Real undo (task done)</Button>
          <Button variant="secondary" onClick={approveWithUndo}>Delayed commit (approve)</Button>
        </div>
        <p style={NOTE_STYLE}>
          Delayed commit: nothing is sent for six seconds, or until the page is hidden or left; Undo cancels it.
          Pending: <code>{String(approval.pending)}</code>
        </p>
      </Section>

      {/* ------------------------------------------------------------ */}
      <Section
        id="modals"
        title="Modals and sheets"
        note="White, 22 px corners, a soft shadow. Rendered in a portal; focus goes to the first field and returns to the opener; Escape, the backdrop and the browser Back button close. With unsaved input (dirty) they ask “Discard changes?” first. A sheet is a bottom sheet on phones and a dialog on larger screens."
      >
        <div className="cluster">
          <Button variant="secondary" onClick={() => setIsDialogOpen(true)}>Open a dialog</Button>
          <Button variant="secondary" onClick={() => setIsSheetOpen(true)}>Open a sheet with a form</Button>
          <Button variant="secondary" onClick={() => setConfirm("default")}>Confirm: send report</Button>
          <Button variant="secondary" onClick={() => setConfirm("danger")}>Confirm: cancel visit</Button>
        </div>

        <Modal isOpen={isDialogOpen} title="Thursday's visit report" onClose={() => setIsDialogOpen(false)}>
          <div className="stack">
            <p>
              Shahana checked in at <VisitTime value={SAMPLE.checkIn} part="time" showLocal /> and completed 6 of 7 tasks.
            </p>
            <CareNote text={SAMPLE.noteEnglish} author={SAMPLE.caregiver} at={SAMPLE.checkOut} />
          </div>
          <div className="modal-actions">
            <Button variant="secondary" onClick={() => setIsDialogOpen(false)}>Close</Button>
            <Button onClick={() => setIsDialogOpen(false)}>Read the full report</Button>
          </div>
        </Modal>

        <Modal
          isOpen={isSheetOpen}
          variant="sheet"
          title="Add a doctor visit"
          dirty={isSheetDirty}
          onClose={closeSheet}
          footer={
            <>
              <Button variant="secondary" onClick={closeSheet}>Cancel</Button>
              <Button
                disabled={!sheetForm.doctor}
                onClick={() => {
                  showToast(`Doctor visit added for ${SAMPLE.parentLatin}`, "success");
                  closeSheet();
                }}
              >
                Add visit
              </Button>
            </>
          }
        >
          <div className="form-grid">
            <ChoiceChips
              legend="Previous doctors"
              name="ks-sheet-doctor"
              allowOther
              otherLabel="Another doctor…"
              otherInputLabel="Doctor's name"
              value={sheetForm.doctor}
              onChange={(doctor) => setSheetForm((form) => ({ ...form, doctor }))}
              options={["Dr. Farhana Islam, cardiology", "Dr. Kamal Hossain, medicine"]}
            />
            <Input
              label="Date and time"
              type="datetime-local"
              value={sheetForm.when}
              onChange={(event) => setSheetForm((form) => ({ ...form, when: event.target.value }))}
              hint="Bangladesh time"
            />
            <Textarea
              label="Notes for the caregiver"
              value={sheetForm.notes}
              onChange={(event) => setSheetForm((form) => ({ ...form, notes: event.target.value }))}
              hint="Optional. Type here, then press Escape or tap outside to see the discard prompt."
            />
            {!sheetForm.doctor && <p className="field__hint">Choose a doctor to add the visit.</p>}
          </div>
        </Modal>

        <ConfirmDialog
          open={confirm === "default"}
          title={`Send this report to ${SAMPLE.family}?`}
          body="A sent report cannot be edited. Readings and your note will be visible to the family straight away."
          confirmLabel="Send report"
          busy={isConfirmBusy}
          onConfirm={runConfirmedAction}
          onCancel={() => setConfirm(null)}
        />
        <ConfirmDialog
          open={confirm === "danger"}
          title="Cancel Friday's visit?"
          body="Shahana will be told straight away. You can book another visit at any time."
          confirmLabel="Cancel visit"
          cancelLabel="Keep visit"
          tone="danger"
          busy={isConfirmBusy}
          onConfirm={runConfirmedAction}
          onCancel={() => setConfirm(null)}
        />
      </Section>

      {/* ------------------------------------------------------------ */}
      <Section
        id="compact"
        title="Compact density (admin)"
        note="A container with data-density=&quot;compact&quot; gets 40 px controls and 14 px body text. Touch density (48 px, 16 px) is the default for families and caregivers."
      >
        <div data-density="compact" className="stack">
          <div className="cluster">
            <label className="field" style={{ flex: "1 1 14rem", maxWidth: "20rem" }}>
              <span className="sr-only">Search applications</span>
              <input className="input" type="search" placeholder="Search by name or phone" />
            </label>
            <ChoiceChips
              legend="Status"
              hideLegend
              name="ks-admin-filter"
              variant="segmented"
              value="submitted"
              onChange={() => {}}
              options={[{ value: "submitted", label: "Awaiting review" }, { value: "approved", label: "Approved" }, { value: "all", label: "All" }]}
            />
            <Button variant="secondary">Export</Button>
            <Button>Review next</Button>
          </div>
          <div className="table-wrap">
            <table className="table table--compact">
              <thead>
                <tr><th scope="col">Applicant</th><th scope="col">District</th><th scope="col">Submitted</th><th scope="col">Status</th><th scope="col" className="table__num">Rate / hour</th></tr>
              </thead>
              <tbody>
                <tr><th scope="row">Shahana Akter</th><td>Dhaka</td><td>{formatRelativeTime(Date.now() - 3 * HOUR)}</td><td><StatusTag status="submitted" domain="application" /></td><td className="table__num"><Money amount={350} /></td></tr>
                <tr><th scope="row">Mitu Rani Das</th><td>Sylhet</td><td>{formatRelativeTime(Date.now() - 2 * DAY)}</td><td><StatusTag status="approved" domain="application" /></td><td className="table__num"><Money amount={300} /></td></tr>
                <tr><th scope="row">Rokeya Sultana</th><td>Chattogram</td><td>{formatRelativeTime(Date.now() - 5 * DAY)}</td><td><StatusTag status="suspended" domain="application" /></td><td className="table__num"><Money amount={420} /></td></tr>
              </tbody>
            </table>
          </div>
        </div>
      </Section>

      {/* ------------------------------------------------------------ */}
      <Section
        id="bare"
        title="Bare elements"
        note="Markup with no classes still looks orderly: headings, paragraphs, links, lists, rules, disclosure, native checkboxes and radios."
      >
        <div>
          <div className="stack" style={READING_STYLE}>
            <h1>Heading one: {SAMPLE.parent}</h1>
            <h2>Heading two: Thursday's visit report</h2>
            <h3>Heading three: Needs your decision</h3>
            <h4>Heading four: Medicines</h4>
            <p>
              Shahana Akter (শাহানা আক্তার) visited this morning. She checked in at 9:02 am Bangladesh time, completed 6 of 7 tasks,
              and asked you to approve essentials worth ৳1,850. <a href="#bare">Read the full report</a>.
            </p>
            <ul>
              <li>Blood pressure 128/82</li>
              <li>Ate a full breakfast</li>
              <li>Walked for ten minutes</li>
            </ul>
            <hr />
            <details>
              <summary>Add readings</summary>
              <p style={{ paddingBottom: "var(--space-3)" }}>Blood pressure, blood sugar and weight are optional and stay on this screen.</p>
            </details>
            <fieldset>
              <legend>Remind me by</legend>
              <div className="cluster" style={{ "--cluster-gap": "var(--space-2) var(--space-6)" }}>
                <label className="cluster"><input type="checkbox" defaultChecked /> Email</label>
                <label className="cluster"><input type="checkbox" /> In the app</label>
                <label className="cluster"><input type="radio" name="ks-radio" defaultChecked /> Daily</label>
                <label className="cluster"><input type="radio" name="ks-radio" /> Weekly</label>
              </div>
            </fieldset>
            <p>Bare elements take the same family, sizes and teal links as everything else.</p>
          </div>
        </div>
      </Section>
    </div>
  );
}
