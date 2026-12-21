# Study Buddies · Pomodoro

A Pomodoro study app with a chipmunk and a little T-Rex who study with you, plus a study plan with spaced repetition, a calendar and exam countdowns.

- Plain HTML, CSS and JavaScript: no build step, no libraries.
- Open `index.html` directly, or install it on an iPad or phone from its website: Safari → Share → **Add to Home Screen**. It works offline after the first visit.
- `ipad-demo.html` shows the app and its widgets on a simulated iPad, using separate sample data.
- Data stays in the browser's local storage on each device.
- Two timer types: **Pomodoro** rounds, or a **Countdown** for a whole study session (for example 5 hours) that you can pause, resume or finish early. Countdown time is added to your total study time.
- **Breaks**: with *Auto breaks* on, a 10 minute break starts when a pomodoro or countdown ends, and a 20 minute break after every 4th one. Turn it off to start breaks only yourself (10 or 20 minutes, at any time).
- The current time is shown next to the timer. *Total study time* has a **Day** chart (study per hour) besides 7 and 30 days.
- **My exams**: a table of the exams you want to take (programme, CFU, date, status) and a *My grades* folder with your grades, arithmetic and weighted (by CFU) average and graduation base out of 110. An exam marked as *Passed* gets a Grade field: the grade goes into *My grades* and counts in the averages. The *Exam schedule* table plans your exam dates (written or oral, time, booking deadline, notes), grouped by month, with the next exam and how many dates still need booking; mark each date Planned, Booked, Done or Skipped.
- **Settings** (top right): appearance Automatic, Light or Dark; sound; notifications when a timer or break ends while the app is open in the background (browsers cannot notify once the app is closed).
- **Home Screen widget** (off by default, in Settings): sends only study minutes (today, last 7 days, by hour, total; no task names) to a small service on the app's own Netlify website (`netlify/functions/study.mjs`, stored with Netlify Blobs), which the "Study today" widget in the Claude app reads every 15 minutes. Its source is in `study-widget/`.
- **Publishing:** Netlify builds the site from this repository (`netlify.toml` copies only the app's files into `dist/` and deploys the function). A zip uploaded by hand still runs the app, but without the widget service.
- **Tests:** `npm test` (logic and widget service).
- **My study plan** ends with a post-it for your internship dates.

Run the logic tests with `node --test`.
