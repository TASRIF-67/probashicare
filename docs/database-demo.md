# Database demo

This seed creates real login accounts and synthetic MongoDB records for the normal app. The separate browser-only preview remains available with `npm run dev:preview`.

Run from the repository root after configuring `backend/.env` with the intended demo database:

```powershell
npm run seed:demo:check --prefix backend
$env:DEMO_SEED_ENABLED = "true"
npm run seed:demo --prefix backend
```

MongoDB must support transactions (Atlas or a replica set, like the booking workflow). The command prints the database name on success. It sends no email, charges no payment, uploads no document and creates no external calendar event. It is an explicit manual operation, never a server startup task.

The generated password is saved to the gitignored `backend/.env.demo.local`. Optionally supply a private `DEMO_PASSWORD` of at least 12 characters. Do not commit or deploy the credentials file. Rerunning resets these demo accounts, their password and fixture records with dates relative to today in Bangladesh. It leaves unrelated records alone and refuses to overwrite an existing non-demo account with the same email. Any extra records manually created during a demo are retained. The monthly plan is reused when present.

| Login | Role |
| --- | --- |
| demo.family@example.com | Nusrat, family abroad |
| demo.caregiver@example.com | Shahana, approved caregiver with synthetic paid joining fee |
| demo.admin@example.com | Administrator |
| demo.applicant@example.com | Mousumi, pending caregiver application |

All people and contact details are fictional and visibly labelled Demo. The applicant has no identity upload; describe it as a synthetic application, not verified identity evidence.

## Family walkthrough

Sign in as the family. Both parents have 30 submitted daily reports ending yesterday, plus upcoming visits, care tasks, essentials requests and doctor appointments. The Family plan is active for another 29 days with a prototype payment, so advanced readings and early alerts are available.

- **Abdul Karim:** blood pressure gradually rises from 122/77 to 148/91 while glucose, weight, meals and medicine remain steady. Health shows a repeated high blood pressure alert with source readings.
- **Ayesha:** initially stable readings; the last five reports show glucose rising from 185 to 217 mg/dL, missed meals and medicine, and low mood. Health shows four separate repeated-pattern alerts.
- Open Health, switch between parents, inspect the last 30 days and alert evidence. Acknowledge an alert or resolve it with a demo follow-up note. These are the existing informational screening rules, not diagnoses or predictions.
- Approve an urgent essentials request; review the scheduled doctor visit and the care checklist.

## Caregiver walkthrough

Sign in as Shahana. Abdul has an accepted visit today and Ayesha tomorrow. Two further requests await acceptance on separate dates. Open the checklist, record arrival when available, complete tasks and submit a fresh report. The 60 historical reports remain available. Booking reservations are populated so new bookings follow the usual clash checks.

## Admin walkthrough

Sign in as admin. Show the user roles, approved caregiver and submitted applicant, completed/accepted/pending/cancelled booking history, two published reviews, an open communication complaint, the active family subscription and the synthetic BDT 1,499 prototype payment. Approve or reject the applicant, review the complaint and inspect analytics. Dashboard totals also include any pre-existing data in the database.

For a clean rerun, execute the seed again. The command validates all fixture documents before writing and commits fixture changes and booking reservations in one transaction.
