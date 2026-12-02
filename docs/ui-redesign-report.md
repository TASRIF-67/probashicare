# ProbashiCare UI/UX redesign — report

Branch: `redesign/ui-ux-overhaul` · December 2026

This report covers the audit, the design decisions, what changed in the code,
how it was checked, and what is still open. How to run the interface locally
without a backend is in the main [README](../README.md#local-preview-without-a-backend-or-login).

## 1. Summary

- The whole frontend was restyled in one consistent visual system that the
  project owner chose themselves: Manrope type, a teal accent (`#0D9488`) with
  light tints, light-grey rounded panels on a white page, pill-shaped buttons
  and chips, soft tinted status labels, and dashboards that open with number
  cards.
- Form filling was cut down across the product (the faculty's main complaint):
  the visit report, booking, caregiver application, sign-up, password reset,
  decline reasons, parent profile, care tasks, essentials and doctor visits.
- Eight workflow bugs were fixed, including sessions lost on a slow server,
  a free trial overwriting a paid plan, failed loads that looked like empty
  data, and times that shifted between countries.
- A local preview mode runs the full app on sample data with no database,
  credentials or login, and is compiled out of production builds.
- The first page load is lighter: 115 kB of JavaScript (gzip) instead of
  281 kB, and 27 kB of CSS instead of 63 kB.

## 2. How the work was done

The work used several AI agents (Claude) working in parallel, coordinated by a
lead agent, with the owner deciding the direction:

1. **Audit, in parallel:** five agents audited the codebase, the UI/UX, design
   references, user journeys (including a form-burden inventory of 31
   data-entry surfaces), and technical feasibility. A sixth built the preview
   mode so the signed-in pages could be seen.
2. **Design discussion:** the UI/UX and research agents debated a direction
   and tested type on a rendered specimen; the journey and feasibility agents
   reviewed it for usability and cost.
3. **Owner decisions:** the owner rejected three proposed looks (a warm paper
   palette, a black-and-white "highlighter" style, and its plain-font variant)
   and then chose every style parameter on an interactive chooser. That choice
   is binding and is what is built.
4. **Implementation, in parallel:** two foundation agents (design system and
   application shell) and seven area agents, with strict file ownership. These
   stopped part-way when their model reached a usage limit; the lead finished
   the work.
5. **Independent visual QA:** a reviewer agent checked every page at 390, 820,
   1280 and 1440 px and listed 56 defects; the lead fixed 54 of them (two are
   left deliberately, see section 9).

## 3. Problems found in the audit

**Visual system**
- Twelve stylesheets (about 16,000 lines) stacked as five generations of
  overrides; six parallel colour palettes; 166 different font sizes, 38 radii,
  307 hex colours, 58 card classes and seven badge systems.
- Most `font-weight` declarations asked for weights that were never loaded,
  so nearly everything rendered at one bold weight.
- 67% of declared font sizes were under 13 px (down to 7.8 px); input borders
  had 1.2:1 contrast; focus rings were barely visible.
- Template tells: uppercase eyebrow labels, slogan headlines, count-up stat
  tiles, icons in tinted squares on every block, a different (orange) theme for
  caregivers that collided with "warning".
- No font with Bengali coverage, although names, addresses and notes are often
  in Bangla.

**Structure and journeys**
- No shared page shell: 33 pages each rendered their own header and
  navigation, so the shell remounted on every navigation. On phones every
  destination sat behind one menu icon.
- The family dashboard never said how the parent was: greetings, count tiles
  and subscription prompts in nine places, and two dialogs could open on load.
- Long forms: the parent profile took 4 steps and up to about 68 fields; the
  visit report 19 fields over 3 steps; the caregiver application 4 steps.

**Bugs** (all fixed, see section 6)
- A slow server start signed users out; an expired session was not handled.
- "Activate free trial" could overwrite an active paid plan.
- Failed or in-flight loads were shown as "nothing here" with zero counts.
- Pop-up forms lost their contents on a backdrop tap or Escape.
- Date-times were posted without a time zone and read in the server's zone
  (UTC on Render), so they shifted by six hours; server "today" checks used the
  wrong day between midnight and 6 am in Bangladesh.
- A false "Premium required" while the subscription was still loading.
- The caregiver checklist could show another person's tasks after a failed
  load.
- Collapsible form sections (`<details defaultOpen>`) never opened.

**Performance**
- One 986 kB JavaScript bundle on every route (no code splitting); animation
  libraries used for simple fades; a 1.9 MB unused image and a 1.75 MB
  product-photo sprite.

## 4. Research findings and references

Patterns taken, and why they fit a diaspora elder-care service:

| Pattern | Where it is used | Reference |
| --- | --- | --- |
| Vetting shown as the real process, not a badge | Home page review steps | [Homage](https://www.homage.sg/app/), [Elder](https://www.elder.org/), [Papa](https://www.papa.com/) |
| The real visit report as the proof | Home page example report, report page | [Homage](https://www.homage.sg/app/), [Birdie family app](https://www.birdie.care/product-features/family-app) |
| Speaking to families supporting someone at home from abroad, in taka | Two clocks, amounts in ৳ | [Remitly (Bangla)](https://www.remitly.com/us/bn), [Emoha](https://www.emoha.com/) |
| One question at a time only for one-off tasks; whole-row task lists | Caregiver application, checklists | [GOV.UK task list](https://design-system.service.gov.uk/components/task-list/), [GOV.UK question pages](https://design-system.service.gov.uk/patterns/question-pages/) |
| Distinct empty, loading and error states | Every list (`LoadState`) | [Stripe empty states](https://docs.stripe.com/stripe-apps/patterns/empty-state) |
| Calm, dense admin tables and navigation | Admin pages | [Linear UI redesign](https://linear.app/now/how-we-redesigned-the-linear-ui) |
| Clear cancellation and booking rules | Booking and cancel dialogs | [Airbnb help](https://www.airbnb.com/help/article/1237) |
| Touch targets for older or stressed users | 44–48 px controls on phones | [WCAG 2.2 target size](https://www.w3.org/WAI/WCAG22/Understanding/target-size-minimum.html), [Android accessibility](https://support.google.com/accessibility/android/answer/7101858?hl=en) |
| Readable type for health information | Type scale and line height | [NHS typography](https://service-manual.nhs.uk/design-system/styles/typography) |

Rejected on purpose: stock photos of elders (and the project's own
AI-generated hero image), invented statistics or testimonials, gamified
"top rated" badges, Oura-style health scores, scroll-driven animation, and
glass or gradient effects.

## 5. Design decisions

- **Look:** the owner's chosen style (section 1). Dark mode is kept through
  the same tokens but light is the default.
- **One brand colour for every role.** The caregiver orange theme is gone;
  roles are told apart by a text label, so amber and red keep their meaning.
- **Teal shade:** filled buttons and teal text use `#0B7F75`, a shade deeper
  than the chosen `#0D9488`, so white labels and teal text reach 4.5:1
  contrast. The chosen teal is used for icons, tints and accents.
- **Type:** Manrope for everything, with Noto Sans Bengali for Bengali text;
  tabular figures for readings, times and money; no text under 12 px.
- **Navigation:** a grey sidebar on desktop with the current page tinted teal;
  on phones a white bottom tab bar (family: Today, Visits, Health, Essentials,
  More; caregiver: Today, Bookings, Reports, More; admin: Overview,
  Applications, Accounts, More). No route was renamed.
- **Time:** every care event is shown in Bangladesh time and says so; family
  members also see their own local time on the dashboard, booking slots,
  report times and doctor visits.
- **Imagery:** no photographs; the home page uses miniature product views
  built from the real components, labelled as examples.

## 6. What changed

### Design system and shell
- New token-based CSS in cascade layers (`frontend/src/styles/foundation`,
  `components`, `layout`, `areas`); the 12 legacy stylesheets were deleted.
- Shared components (`frontend/src/components/ui/`): `StatusTag`,
  `PageHeader`, `LoadState` (with `useAsync`), `ChoiceChips`, `VisitTime`,
  `Money`, `CareNote`, `ConfirmDialog`, `StatCard`, `Avatar`; `Modal` gained a
  bottom-sheet variant, a "discard changes?" guard and focus handling.
- Layout routes (`frontend/src/layouts/`) with a shared shell
  (`frontend/src/components/shell/`): sidebar, phone top bar, bottom tabs,
  More sheet, parent switcher, session status screen.
- Route-level code splitting; self-hosted fonts.

### Pages
Every page was rebuilt in the new style. Highlights:
- **Home:** a plain headline, the two main actions, a live-looking example of
  the family dashboard, how it works in three steps, feature rows with product
  views, the real caregiver review process, two clocks, plans, a caregiver
  section and an honest "what ProbashiCare is not".
- **Family dashboard:** number cards (next visit, blood pressure, blood sugar,
  what needs you), the latest report in plain words, a single "Needs you" list
  across both parents, the week, and the care team. No dialogs open on load.
- **Caregiver Today:** number cards, booking requests with Accept and Decline,
  today's and next visits with "Write report", escorts and essentials waiting.
- **Admin:** an overview of what needs attention, real tables with filters,
  and a two-column application review with the decision always in reach.

### Less form filling

| Task | Before | After |
| --- | --- | --- |
| Routine visit report | about 13 taps, 1 typed field, 3 steps | 5 taps, 0 typed, one screen (measured) |
| One-time booking | 5–6 inputs, guessing dates | 3 taps, 0 typed (measured) |
| Weekly booking | start and end pickers plus slots | 6 taps, 0 typed (measured) |
| Caregiver application | 3–4 steps, 5 typed fields | 2 steps, 1 typed field (measured) |
| Caregiver sign-up | 5 typed fields | 4 (measured) |
| Password reset | 2 typed fields | 1 (measured) |
| Sign in after verifying email | 2 typed fields | 1, email pre-filled (measured) |
| Decline a booking | a typed reason | 3 taps, reason chips (measured) |
| Add a parent | 4 steps, about 12 inputs | one screen, 6 inputs; details added later on the profile |
| Care tasks | about 5 interactions per task | one tap on a quick-task chip |
| Approve essentials | 4 fields | one tap for a repeat request, with Undo |
| Doctor visit | 5 typed fields every time | 0 typed for a doctor seen before ("previous doctors") |

The last four are built and covered by scripts but were not measured as
precisely as the others.

### Bug fixes
- Session: a timeout no longer signs the user out; a "waking the server"
  screen retries automatically; an expired session returns to sign-in with a
  notice and then back to the same page.
- Trial: hidden while a paid plan is active and confirmed before starting; the
  server also refuses it (new unit tests).
- Loads: every list shows loading, then an error with Retry, and "empty" only
  after a successful empty response.
- Forms in pop-ups ask before discarding changes.
- Time: date-times are sent with `+06:00` and shown in Bangladesh time; the
  server uses Bangladesh time for "today" and for visit completion (new
  `backend/utils/careTime.js` with tests).
- Premium gate, caregiver checklist and collapsible sections: fixed as listed
  in section 3.

### Accessibility
- One `h1` per page, ordered headings, a skip link to the main content.
- 44–48 px touch targets on phones (admin included); visible 3 px focus ring.
- Status never by colour alone (label text and an icon or dot).
- Contrast checked for body, muted text, buttons, tags and outlines.
- `prefers-reduced-motion` respected; no scroll animation.

### Dependencies and assets
- Added: `@fontsource-variable/manrope`, `@fontsource-variable/noto-sans-bengali`.
- Removed: `framer-motion`, `react-countup`; the unused hero image, the
  product-photo sprite and the legacy stylesheets.

### Backend
- `backend/utils/careTime.js` and its use in booking, completion, cancellation
  and essentials date checks; the trial guard in
  `backend/services/subscriptionService.js` and `entitlementService.js`.
  Backend tests went from 40 to 63, all passing.

## 7. Local preview

See the [README](../README.md#local-preview-without-a-backend-or-login):
`npm run dev:preview`, sign in with `family@preview.example`,
`caregiver@preview.example` or `admin@preview.example` and any password.

## 8. How it was checked

- Production build passes; a normal build contains none of the preview code
  (checked by searching the output for sample-data strings).
- Backend: 63 of 63 tests pass. Frontend time helpers: 10 of 10.
- Preview mock: 211 API checks pass; 80 failure-scenario checks.
- Interaction scripts for each area (sign-in, sign-up, booking, cancelling,
  accepting and declining, the visit report, checklists, profile editing,
  essentials approval and purchase, subscription and trial, admin decisions,
  expired sessions, failed loads and Retry).
- Visual review of every page at phone and desktop widths, plus tablet and
  laptop for the busiest pages; automated checks for horizontal overflow, text
  overflow, overlapping controls and tap-target size.

## 9. Limitations and open items

- Not tested on real phones, in Safari or Firefox, or with a screen reader.
- Not run against the real backend and database; behaviour was checked against
  the preview mock, which mirrors the backend's rules but was written by hand.
- Report and appointment times saved before this change are still six hours
  late in the database; repairing them needs a one-off data migration.
- The plan list on the home page is live only for signed-in visitors, because
  `GET /subscriptions/plans` requires a session; signed-out visitors see a copy
  of the plan list kept in the page.
- "Suspended" caregivers exist as a status, but no admin action sets it.
- Care-task dates accept yesterday between midnight and 6 am Bangladesh time
  (left unchanged; tightening it changes validation).
- Two visual-QA items left on purpose: names in two admin tables wrap at
  laptop width (keeping them on one line made the tables scroll sideways), and
  the visit-report form keeps mood, meals and medicine in separate panels.
- Dark mode was checked only on a few pages.
- There is no Bangla interface; Bangla appears only in user data.

## 10. Reliability pass (2 December)

- **Checks in one command.** `npm run check` at the repository root runs ESLint
  (JavaScript's recommended rules plus the React hook rules), every unit test
  and the production build. Frontend unit tests (`frontend/test/`, Node's
  built-in runner) now cover the pure logic of the main journey: the status
  sentence on Today, "Needs you", whose turn an essentials request is and what
  the one-tap approval starts with, booking dates and slots, status labels,
  error messages and names.
- **Against a real database.** The API's seven smoke scripts (profiles, admin
  users, caregiver applications, bookings, subscriptions, wellness reports,
  essentials) were run against a local MongoDB replica set and pass.
- **Cold starts.** The hosted API sleeps when idle and takes 30–60 s to wake.
  Production builds wait up to 60 s for an answer, and the sign-in pages say
  "Waking the server…" after 5 s.
- **Session cookie.** The deployed frontend must call `/api` on its own origin
  (forwarded to Render by `vercel.json`) so the session cookie is first-party;
  the README's deployment notes were corrected.
- **Errors.** An unexpected server error no longer shows the bare "An unexpected
  server error occurred."; the screen says what did not happen ("The approval
  was not sent. Please try again.").
- **Dependencies.** In-range security updates (axios, react-router, mongoose,
  multer, body-parser, qs, proxy-addr). nodemailer and googleapis still have
  advisories that need major upgrades, left for a separate change.
- **Smaller items.** Google's sign-in script loads only on the sign-in and
  sign-up pages; the theme switch is an icon at the top of every screen; people
  are named by their full name; plan definitions are applied when the API starts.
