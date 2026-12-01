import { useState } from "react";
import { Link } from "react-router-dom";
import { PublicFooter } from "../components/public/PublicFooter.jsx";
import { PublicHeader } from "../components/public/PublicHeader.jsx";
import {
  BadgeCheckIcon,
  CalendarIcon,
  CheckIcon,
  ClockIcon,
  FileTextIcon,
  InfoIcon,
  MoneyIcon,
  SearchIcon,
  ShieldCheckIcon,
  UploadIcon,
} from "../components/Icons.jsx";
import { Money } from "../components/ui/Money.jsx";
import { useAuth } from "../context/AuthContext.jsx";
import { useAsync } from "../hooks/useAsync.js";
import { getHomePath } from "../hooks/useAuthRedirect.js";
import { formatMoney, plural } from "../lib/format.js";
import { subscriptionService } from "../services/subscriptionService.js";
import {
  AppPreview,
  CaregiverCard,
  DoctorVisitCard,
  EssentialsCard,
  LatestReportCard,
  ProfileCard,
  ReportPanel,
  ReportSentCard,
  TrendCard,
  TwoClocksChip,
  TwoPlaces,
} from "./home/HomeVisuals.jsx";

const HEADER_LINKS = [
  { href: "#platform", label: "For families" },
  { href: "#how-it-works", label: "Vetting" },
  { href: "#plans", label: "Plans" },
  { to: "/caregiver/signup", label: "For caregivers" },
];

/**
 * The plan catalogue as the server defines it (`backend/config/subscriptionPlans.js`).
 * `GET /subscriptions/plans` needs a signed-in session, so a signed-out visitor is
 * shown this copy; a signed-in visitor gets the live list from the API instead.
 */
const PUBLISHED_PLANS = [
  { code: "day_pass", name: "Day Pass", durationType: "hours", durationValue: 24, price: 199 },
  { code: "monthly", name: "Monthly", durationType: "months", durationValue: 1, price: 1499 },
  { code: "yearly", name: "Yearly", durationType: "years", durationValue: 1, price: 14999 },
];

const DURATION_UNITS = { hours: "hour", months: "month", years: "year" };

/** True statements about the product, nothing counted or claimed beyond it. */
const FACTS = [
  { icon: ShieldCheckIcon, title: "Reviewed before booking", body: "An administrator reads every caregiver's application first." },
  { icon: FileTextIcon, title: "A report of each visit", body: "Mood, meals, medicines, readings and a written note." },
  { icon: ClockIcon, title: "Two clocks", body: "Every time in Bangladesh time, with yours beside it." },
  { icon: MoneyIcon, title: "Amounts in taka", body: "Plans and the amounts you approve are written in ৳." },
];

/** The real order a family follows, each step with a piece of the product. */
const START_STEPS = [
  {
    title: "Add your parent",
    body: "Six details: name, date of birth, gender, your relationship, district and address.",
    Visual: ProfileCard,
  },
  {
    title: "Book a reviewed caregiver",
    body: "Search by service and day, then ask for one visit, a weekly schedule or long-term care.",
    Visual: CaregiverCard,
  },
  {
    title: "Read the report of each visit",
    body: "How she was, what she ate, her medicines, her readings and a note.",
    Visual: LatestReportCard,
  },
];

/** What a family can do, one feature per row, each beside a product visual. */
const FEATURES = [
  {
    kicker: "Visit report",
    title: "Know how the visit went, in the caregiver's own words",
    body: "The caregiver fills in the report before leaving. You read it the same day, wherever you are.",
    points: [
      "Check-in in Bangladesh time, with your time beside it",
      "Mood, meals and medicines in plain words",
      "Readings with their units",
      "A written note, signed and timed",
    ],
    Visual: ReportPanel,
    bare: true,
  },
  {
    kicker: "Health over time",
    title: "See the readings as a trend, not one at a time",
    body: "Blood pressure, blood sugar and weight from each report are drawn over time, so a slow change is easy to see.",
    points: [
      "Blood pressure, blood sugar and weight",
      "An alert when a reading needs your attention",
    ],
    note: "Trends and alerts are part of a plan.",
    Visual: TrendCard,
  },
  {
    kicker: "Essentials",
    title: "Approve what is bought, in taka",
    body: "When groceries or medicines run low the caregiver sends a list. You approve an amount and choose who buys.",
    points: [
      "The items and quantities she asks for",
      "One decision: approve an amount, or decline with a reason",
      "The total recorded after the purchase",
    ],
    note: "Money for essentials is settled between you and the caregiver, outside ProbashiCare.",
    Visual: EssentialsCard,
  },
  {
    kicker: "Doctor visits",
    title: "Plan a doctor visit and ask a caregiver to go along",
    body: "Add the appointment once. The caregiver you ask sees the details and accepts or declines the escort.",
    points: [
      "The date and time in Bangladesh time, with yours",
      "The doctor, the clinic and what to bring",
      "The caregiver's answer",
    ],
    Visual: DoctorVisitCard,
  },
];

/**
 * The caregiver review pipeline exactly as the product runs it
 * (`backend/models/CaregiverProfile.js`, the admin review page, the booking guards).
 */
const REVIEW_STEPS = [
  {
    icon: FileTextIcon,
    title: "Application",
    body: "Experience, skills, languages, the area they cover, their services, rates and hours.",
  },
  {
    icon: UploadIcon,
    title: "Identity document",
    body: "Attached for the administrator. It is never shown on the caregiver's public profile.",
  },
  {
    icon: SearchIcon,
    title: "Admin review",
    body: "A ProbashiCare administrator reads it. Until then the caregiver cannot be booked.",
  },
  {
    icon: BadgeCheckIcon,
    title: "Approved, or returned",
    body: "Approved caregivers appear in search. Others get a written reason and can apply again.",
  },
];

/** What every plan gives, after its own length. */
const PLAN_POINTS = [
  "Book one visit, a weekly schedule or long-term care",
  "Reading trends and alerts",
];

/** How a caregiver starts, in the product's real order. */
const CAREGIVER_STEPS = [
  { icon: FileTextIcon, title: "Apply", body: "Fill in the application. It saves as a draft." },
  { icon: ShieldCheckIcon, title: "Review", body: "An administrator reads it and answers." },
  { icon: CalendarIcon, title: "Start", body: "Accept bookings and send a report of each visit." },
];

/**
 * Describes how long a plan lasts in words.
 * @param {{durationType: string, durationValue: number}} plan - Plan from the API or the published copy.
 * @returns {string} "24 hours", "1 month", "1 year".
 * @sideEffects None.
 */
function describeDuration(plan) {
  const unit = DURATION_UNITS[plan.durationType];
  return unit ? plural(plan.durationValue, unit) : "";
}

/**
 * A short list whose points each start with a teal check.
 * @param {{points: string[], className?: string}} props - The points.
 * @returns {import("react").ReactElement} Checked list.
 * @sideEffects None.
 */
function CheckList({ points, className = "" }) {
  return (
    <ul className={["home-checks", className].filter(Boolean).join(" ")}>
      {points.map((point) => (
        <li key={point}>
          <CheckIcon className="home-check" size={18} strokeWidth={2.25} aria-hidden="true" />
          <span>{point}</span>
        </li>
      ))}
    </ul>
  );
}

/**
 * Renders the public ProbashiCare home page: what the service is and for whom, a
 * preview of the product, how a family starts, what it can do, how caregivers are
 * reviewed, the plans with their prices, the way in for caregivers, and what the
 * service is not. Every picture on it is a product visual built from the design
 * system with sample data.
 * @param {void} _unused - This page accepts no props.
 * @returns {import("react").ReactElement} The public home page.
 * @sideEffects For a signed-in visitor, loads the live plan list from the API.
 */
export function HomePage() {
  const { user, status } = useAuth();
  const [now] = useState(() => new Date());
  const isSignedIn = status === "authenticated" && Boolean(user);
  const livePlans = useAsync(() => subscriptionService.listPlans(), [isSignedIn], { enabled: isSignedIn });
  const plans = livePlans.status === "ready" && livePlans.data?.plans?.length
    ? livePlans.data.plans
    : PUBLISHED_PLANS;
  const lowestPrice = Math.min(...plans.map((plan) => plan.price));
  const isFamily = user?.role === "family";
  const planLink = user ? "/subscription" : "/signup";
  const showPlanButtons = !user || isFamily;

  return (
    <>
      <PublicHeader links={HEADER_LINKS} />

      <main id="main" tabIndex={-1} className="home-main">
        <section className="public-container home-hero" aria-labelledby="home-title">
          <p className="home-kicker home-hero-kicker">For families abroad</p>
          <h1 className="home-title" id="home-title">
            Look after a parent in Bangladesh from wherever you live.
          </h1>
          <p className="home-lede">
            Book a caregiver whose application we have reviewed to visit your mother or
            father at home. After each visit you read a written report: how she was, what
            she ate, her medicines and her readings.
          </p>
          <div className="home-actions home-hero-actions">
            {user ? (
              <Link className="button button--primary" to={getHomePath(user)}>Open ProbashiCare</Link>
            ) : (
              <>
                <Link className="button button--primary" to="/signup">Create a family account</Link>
                <Link className="button button--secondary" to="/caregiver/signup">Apply as a caregiver</Link>
              </>
            )}
          </div>
          {!user && (
            <p className="home-fineprint">
              An account is free. Booking a visit needs a plan, from {formatMoney(lowestPrice)}.{" "}
              <a className="home-fineprint-link" href="#plans">See the plans</a>
            </p>
          )}
          <div className="home-hero-visual">
            <AppPreview />
            <TwoClocksChip now={now} className="home-hero-clocks" />
            <ReportSentCard className="home-hero-notice" />
          </div>
        </section>

        <section className="public-container home-strip" aria-label="What to expect">
          <ul className="home-facts">
            {FACTS.map((fact) => {
              const Icon = fact.icon;

              return (
                <li className="home-fact" key={fact.title}>
                  <span className="icon-tile" aria-hidden="true"><Icon size={18} strokeWidth={1.8} /></span>
                  <div>
                    <p className="home-fact-title">{fact.title}</p>
                    <p className="home-fact-body">{fact.body}</p>
                  </div>
                </li>
              );
            })}
          </ul>
        </section>

        <section className="public-container home-section" aria-labelledby="home-start-title">
          <div className="home-section-head">
            <p className="home-kicker">How it works</p>
            <h2 className="home-section-title" id="home-start-title">Three steps from an account to the first report</h2>
          </div>
          <ol className="home-starts">
            {START_STEPS.map((step, index) => (
              <li className="panel home-start" key={step.title}>
                <span className="icon-tile home-number" aria-hidden="true">{index + 1}</span>
                <h3 className="home-card-title">{step.title}</h3>
                <p className="home-muted">{step.body}</p>
                <div className="home-start-visual"><step.Visual /></div>
              </li>
            ))}
          </ol>
        </section>

        <section className="public-container home-section" id="platform" aria-labelledby="home-platform-title">
          <div className="home-section-head">
            <p className="home-kicker">For families</p>
            <h2 className="home-section-title" id="home-platform-title">What you can do from abroad</h2>
            <p className="home-muted">
              You decide from abroad, the caregiver acts at home, and both of you see the same record.
            </p>
          </div>
          <div className="home-features">
            {FEATURES.map((feature) => (
              <article className="home-feature" key={feature.title}>
                <div className="home-feature-copy">
                  <p className="home-kicker">{feature.kicker}</p>
                  <h3 className="home-feature-title">{feature.title}</h3>
                  <p>{feature.body}</p>
                  <CheckList points={feature.points} />
                  {feature.note && <p className="home-note">{feature.note}</p>}
                </div>
                {feature.bare ? (
                  <feature.Visual />
                ) : (
                  <div className="panel home-visual"><feature.Visual /></div>
                )}
              </article>
            ))}
          </div>
        </section>

        <section className="public-container home-section" id="how-it-works" aria-labelledby="home-review-title">
          <div className="home-section-head">
            <p className="home-kicker">Vetting</p>
            <h2 className="home-section-title" id="home-review-title">How a caregiver is reviewed</h2>
            <p className="home-muted">
              Nobody can be booked until an administrator has approved their application.
            </p>
          </div>
          <ol className="home-stepper">
            {REVIEW_STEPS.map((step) => {
              const Icon = step.icon;

              return (
                <li className="home-stepper-step" key={step.title}>
                  <span className="icon-tile home-stepper-tile" aria-hidden="true"><Icon size={20} strokeWidth={1.8} /></span>
                  <div className="home-stepper-text">
                    <h3 className="home-card-title">{step.title}</h3>
                    <p className="home-muted">{step.body}</p>
                  </div>
                </li>
              );
            })}
          </ol>
          <div className="home-review-notes">
            <div className="alert alert--info">
              <div>
                <strong className="alert__title">What review is not</strong>
                A person has read the application and the document. It is not a police check
                or a check of medical qualifications, and it cannot promise how a visit will go.
              </div>
            </div>
            <p className="home-muted">
              After a completed booking you can leave a rating and a review, or a private
              complaint that only administrators read. A suspended caregiver is removed from
              search and cannot be booked.
            </p>
          </div>
        </section>

        <section className="public-container home-section" aria-labelledby="home-places-title">
          <div className="panel home-wide">
            <div className="home-wide-copy">
              <p className="home-kicker home-kicker--plain">Distance</p>
              <h2 className="home-section-title" id="home-places-title">Two places, one view</h2>
              <p>
                Every visit, report and reading is shown in Bangladesh time with your own
                time beside it, so you never have to work out the difference.
              </p>
              <p className="home-wide-line">
                <span className="icon-tile icon-tile--sm home-tile-plain" aria-hidden="true"><MoneyIcon size={16} strokeWidth={1.8} /></span>
                <span>
                  Plans, and the amounts you approve for groceries and medicines, are written
                  in taka, because that is what is spent at home.
                </span>
              </p>
            </div>
            <TwoPlaces now={now} />
          </div>
        </section>

        <section className="public-container home-section" id="plans" aria-labelledby="home-plans-title">
          <div className="home-section-head">
            <p className="home-kicker">Plans</p>
            <h2 className="home-section-title" id="home-plans-title">The price, before you commit</h2>
            <p className="home-muted">
              A plan is needed to book a caregiver and to see reading trends and alerts. Visit
              reports, care tasks, essentials and doctor visits stay open without one.
            </p>
          </div>
          <ul className="home-plans" aria-label="Plans and prices">
            {plans.map((plan) => (
              <li className="panel home-plan" key={plan.code}>
                <h3 className="home-card-title">{plan.name}</h3>
                <p className="home-plan-price">
                  <Money amount={plan.price} />
                  <span className="home-plan-once">paid once</span>
                </p>
                <CheckList
                  className="home-plan-points"
                  points={[`Premium for ${describeDuration(plan)}`, ...PLAN_POINTS]}
                />
                {showPlanButtons && (
                  <Link className="button button--secondary home-plan-action" to={planLink}>
                    Choose {plan.name}
                  </Link>
                )}
              </li>
            ))}
          </ul>
          <div className="home-plan-terms">
            <p className="home-muted">
              Each plan is a single payment for a fixed period; nothing renews by itself. A
              family account can use one free 7-day trial of Premium. A caregiver sets their
              own hourly and monthly rates, shown on their profile before you book.
            </p>
            <div className="alert alert--info">
              <div>
                <strong className="alert__title">Payments are simulated in this prototype</strong>
                No real money is taken, and these prices are sample values.
              </div>
            </div>
          </div>
        </section>

        <section className="public-container home-section" id="caregivers" aria-labelledby="home-caregivers-title">
          <div className="home-band">
            <div className="home-band-copy">
              <p className="home-kicker home-kicker--plain">For caregivers</p>
              <h2 className="home-section-title" id="home-caregivers-title">Work as a caregiver with ProbashiCare</h2>
              <p>
                For people in Bangladesh who visit and care for older adults at home. Families
                book you for the hours you offer, at the rates you set.
              </p>
              {!user && (
                <div className="home-actions">
                  <Link className="button button--primary" to="/caregiver/signup">Apply as a caregiver</Link>
                  <Link className="button button--secondary" to="/login?mode=caregiver">Caregiver sign in</Link>
                </div>
              )}
            </div>
            <ol className="home-band-steps">
              {CAREGIVER_STEPS.map((step) => {
                const Icon = step.icon;

                return (
                  <li className="home-band-step" key={step.title}>
                    <span className="icon-tile home-tile-plain" aria-hidden="true"><Icon size={18} strokeWidth={1.8} /></span>
                    <div>
                      <h3 className="home-card-title">{step.title}</h3>
                      <p>{step.body}</p>
                    </div>
                  </li>
                );
              })}
            </ol>
          </div>
        </section>

        <section className="public-container home-not" aria-labelledby="home-limits-title">
          <span className="icon-tile home-tile-neutral" aria-hidden="true"><InfoIcon size={18} strokeWidth={1.8} /></span>
          <div>
            <h2 className="home-card-title" id="home-limits-title">What ProbashiCare is not</h2>
            <p className="home-muted">
              ProbashiCare is not a medical provider or an emergency service. A report or a
              reading is a record of a visit, not medical advice or a diagnosis. Contact a
              qualified healthcare professional for health concerns, and in an emergency in
              Bangladesh call 999.
            </p>
          </div>
        </section>
      </main>

      <PublicFooter />
    </>
  );
}
