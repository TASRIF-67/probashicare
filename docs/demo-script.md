# ProbashiCare — demo script (2–3 minutes)

A click-by-click walk through the main journey: a family abroad, a caregiver at home, and an administrator. It runs on the built-in **sample data** (preview mode), so it needs no backend, database or internet, apart from map tiles.

## The story you are telling

Nusrat Rahman lives in Toronto. Her father, **Abdul Karim Rahman** (78), lives alone in Dhanmondi, Dhaka, with high blood pressure and type 2 diabetes. **Shahana Akter**, a diploma nurse whose application ProbashiCare has reviewed, visits him three times a week. She is with him **right now**. Over the last three weeks his blood pressure climbed from about 136 to 152 and an alert was raised. This morning Shahana asked, urgently, for glucometer strips and blood-pressure medicine.

In the demo, Nusrat approves that request and books an extra visit. Shahana accepts it, ticks off the visit's tasks and sends her report with today's reading. Nusrat sees the report, and the reading on the chart. Finally, an administrator approves a new caregiver.

All people, places and numbers are invented. Times are shown in Bangladesh time with the viewer's own time beside them. The sample week is built around *today*, whatever day and time you run it: there is always a visit happening today, a free day to book and a request waiting.

## Before the demo (1 minute, once)

1. From the repository root: `npm run dev:preview`. Open the address it prints (normally `http://localhost:5173`).
2. Open **`/?previewReset=1`** (for example `http://localhost:5173/?previewReset=1`). This loads fresh sample data and opens the public home page, signed out.
3. Use a desktop browser window about 1440 × 900 and zoom to 100%. The floating **Sample data** bar at the bottom switches between Family, Caregiver and Admin in one click. **Reset** starts the sample data again.

To run it again: press **Reset** on the bar (or open `/?previewReset=1`), then **Signed out** to return to the home page.

---

## The script

Timings are a guide. Bold items are what you click.

### 1. Home page — the problem (≈ 15 s)
*Say:* "Millions of Bangladeshi families live abroad while their parents grow old at home. ProbashiCare lets them book a reviewed caregiver, read a report of every visit, approve purchases in taka and follow the readings over time."
- Point at the headline, the example Today screen and the price line (an account is free; the Family plan is ৳1,499 a month after a free 7-day trial).
- Under **Sample data**, click **Family abroad**.

### 2. Family — Today, approve, book (≈ 45 s)
*Say:* "This is Nusrat's morning in Toronto. One screen tells her how her father is."
- Point at the number cards: **Next visit: Today** (Shahana is there now), **Blood pressure 142/89**, **Blood sugar**, and **Needs you: 3**. Then point at **Latest report** in plain words, and at **Coming up**, where today's visit is marked **Now**.
- In **Needs you**, click **Approve essentials for Abdul Karim Rahman** (marked Urgent). It opens Essentials on that request.
- Click **Approve ৳1,850 · caregiver buys**. *Say:* "One tap. Undo is right there for a few seconds. Money is settled outside the app; ProbashiCare records the budget."
- Click **Find a caregiver** (on Today; from Essentials use **Caregivers** in the menu).
- On **Shahana Akter**, click **Check dates and book**. The sheet already knows the parent (Abdul Karim Rahman) and offers only times when the family has nothing booked.
- Click **Medical support**, then the **first time** offered, then **Request …**. *Say:* "Four taps. It is a request until Shahana accepts."

### 3. Caregiver — accept, tasks, report (≈ 60 s)
- On the bar, click **Caregiver**.
*Say:* "Now Shahana, on her phone during the visit."
- Point at **Visit now** (Abdul Karim Rahman, with the **Now** tag and his address) and at **To do**, where Nusrat's **New booking request** is first.
- In the **Visit now** card, click **I've arrived**. *Say:* "One tap, and the family abroad sees that she is there."
- On that request, click **Accept**, then **Accept visit**.
- In the **Visit now** card, click **Tasks**. Tick **Check blood pressure before and after his walk** and **Refill the weekly pill organiser** (each offers Undo).
- Click **Today** in the menu, then **Write report** in the **Visit now** card.
- Tap **Good** (mood), **Full meal**, **All taken** and **In good spirits.**. In **Readings**, type **136** and **84** (the time is filled in).
- Click **Send report**, then **Send report** again in the confirmation. *Say:* "Four choices, one reading, send. The family is told at once."

### 4. Family — the report arrives (≈ 30 s)
- On the bar, click **Family**.
- Point at the **Next visit** card ("Shahana arrived at …" and the **Arrived** tag in **Coming up**), **Latest report** (today, "In good spirits."), **Blood pressure 136/84, today**, and the notifications (**Shahana Akter arrived**, **New visit report**, **Booking accepted**). **Needs you** is down to 2.
- Click **Health** in the menu and scroll to **Readings, last 30 days**. *Say:* "Three weeks of readings from every visit. The pressure rose to 152 and is back to 136 today. The alert, with the visits that raised it, is on the right. These are records, not a diagnosis."

### 5. Admin — reviewing caregivers (≈ 20 s)
- On the bar, click **Admin**.
- On the Overview, under **Needs attention**, click **Review** next to "Caregiver applications to review".
- Click **Mousumi Akter** (Sylhet, four years in a clinic). Point at the details, the identity document and the weekly hours.
- Click **Approve for bookings**, then **Approve caregiver**. *Say:* "Nobody can be booked until an administrator has read their application and document, and the caregiver has paid a one-time ৳500 joining fee."
- *Optional (≈ 15 s):* open `/caregiver/dashboard?previewCaregiverStatus=submitted` to be Mousumi. Today shows **One step left: the joining fee**; click **Pay ৳500**, then **Pay ৳500** in the confirmation. Families can now find and book her.

*Close:* "One family abroad, one caregiver at home, one record they share, in taka and in Bangladesh time."

---

## If something goes differently
- **The essentials request is already approved, or the booking already exists.** Someone ran the demo in this tab before. Press **Reset** on the bar.
- **Showing it on a phone.** It works at 390 px wide. The bar sits above the bottom menu; tap **Sample data** to open it and choose the persona. On Today, **Find a caregiver** is under the title, the rows in **Needs you** and **To do** show only a chevron (tap the row), and **Health** is in the bottom menu.
- **Late at night in Bangladesh.** Today's visit is placed around the current Bangladesh hour, between 7 am and 7 pm, so in the daytime it shows as **Visit now**. Run late in the evening, the card reads **Today's visit, finished**; run before 7 am, it reads **Next visit**. **Write report** and **Tasks** are there either way, so the script still works.
- **Hiding the bar for screenshots:** add `?previewChrome=off` (dev server). **Reset data** and the failure switches are under the bar's **Sample data** button.

## What is real and what is simulated
- Everything you click runs the real app, with the same rules as the backend: who may do what, booking clashes, the report rules, alerts from repeated readings. The data comes from an in-memory sample set, not a server.
- Payments are simulated (sandbox); no real money moves. That covers the family plan and the caregiver's one-time ৳500 joining fee (charged only after approval). The caregiver's hourly or monthly rate is paid to the caregiver directly and is not collected by ProbashiCare.
- The "Automated summary" on Health is written by software from the reports and is labelled as such.

## Checked
The whole script is automated in a Playwright check kept with the team's working files (`fd-demo.mjs`). It runs end to end at 1440 × 900 and 390 × 844 and checks each screen: the visit is today, three things are waiting for the family, Undo appears, the booking request reaches the caregiver, the report takes 4 taps + send + confirm, the family sees today's report and 136/84 without duplicate alerts, and the application is approved. It also checks for console errors.
