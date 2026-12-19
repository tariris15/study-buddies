# Study Buddies · Pomodoro

A Pomodoro study app with a chipmunk and a little T-Rex who study with you, plus a study plan with spaced repetition, a calendar and exam countdowns.

- Plain HTML, CSS and JavaScript: no build step, no libraries.
- Open `index.html` directly, or install it on an iPad or phone from its website: Safari → Share → **Add to Home Screen**. It works offline after the first visit.
- `ipad-demo.html` shows the app and its widgets on a simulated iPad, using separate sample data.
- Data stays in the browser's local storage on each device.
- Two timer types: **Pomodoro** rounds, or a **Countdown** for a whole study session (for example 5 hours) that you can pause, resume or finish early. Countdown time is added to your total study time.
- **Breaks**: with *Auto breaks* on, a 10 minute break starts after every hour of study and a 20 minute break after 4 hours; the timer waits and carries on afterwards. You can also take a 10 or 20 minute break yourself.

Run the logic tests with `node --test`.
