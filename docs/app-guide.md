# Daymark: complete guide

What the app does, how it works inside, and how it is tested and shipped. Update this file in the same pull request as any change it describes.

Last updated: 24 December 2026, app version 0.1.0.

Related: [cloud-sync.md](cloud-sync.md) for sync in detail, [muse-api-key.md](muse-api-key.md) for Muse's access.

## 1. In short

- Daymark is a private iPhone planner for tasks, study, focus and notes. It is installed through SideStore, not the App Store.
- The app works from a copy on the phone, so it opens and saves without a connection. Changes sync to the account when online.
- An account is required. The phone keeps only a cache of it, plus a few settings that belong to that phone.

| Part | Built with |
|---|---|
| App | Expo SDK 58, React Native 0.88, React 19.3, TypeScript 6, expo-router |
| Storage on the phone | SQLite (`expo-sqlite`); sign-in and PIN data in the iPhone Keychain (`expo-secure-store`) |
| Widget and Dynamic Island | `expo-widgets` |
| API | Netlify Functions, TypeScript, Node 24 |
| Database | Neon Postgres |
| Photos, voice notes, PDFs and nightly backups | Netlify Blobs |
| Showing a PDF | `react-native-webview` |
| Checks and iPhone builds | GitHub Actions |

## 2. Screens

| Screen | What it does | File in `src/app` |
|---|---|---|
| Welcome | Greeting and shortcuts to Now, Calendar and a quick note | `index.tsx` |
| Now | The current task, what is next, missed work, tasks without a time, done today | `(tabs)/now.tsx` |
| Plan | One day as a timeline, with search, quick add, month view, missed work and the week's progress | `(tabs)/plan.tsx` |
| Notes | Instant note, search, starred notes on top, then the rest | `(tabs)/notes.tsx` |
| Calendar | Three days side by side by the hour; tap a free slot to add a task | `(tabs)/calendar.tsx` |
| Add task, Details | Every field of a task, its checklist and its notes | `task/` |
| Note | Text, photos, voice notes, star and linked tasks | `note/` |
| Focus | Countdown, breaks, checklist and notes of the running task | `focus.tsx` |
| Replan | Moves unfinished work to a new time | `replan.tsx` |
| Task completed | Shown after a focus session | `completed.tsx` |
| Notifications & Snooze | Next alert, coming reminders, snooze | `notifications.tsx` |
| Settings | Name, theme, breaks, alerts, account, backup, export, PIN | `settings.tsx` |
| Recently deleted | Brings back deleted tasks and notes | `deleted.tsx` |

Sign-in (`AuthGate.tsx`) and the lock (`LockGate.tsx`) are in `src/features`.

## 3. Features and their rules

### Tasks

- **Time:** pick Starts on and Ends on and the duration fills in. Pick a duration and the end fills in. A task lasts from 1 minute to 24 hours. Due is a separate deadline, and the form warns when it is before the start.
- **Repeats:** once, daily, or chosen weekdays. A change or delete of a repeating task asks whether it is for one day or all days.
- **Reminders:** up to 6 per task, from its start to 7 days before.
- **Colour:** chosen, or picked from the title so the same task always looks the same.
- **Busy time:** a meeting or class that holds its slot but is not work to do.
- **Quick add:** one line such as "Gym tomorrow 7am 45 min". The app shows how it understood the line before adding it.
- **Skip:** on every task. A skipped task stays on the plan marked Skipped, never counts as missed, and can be brought back.
- **Nothing disappears:** ticked and skipped tasks stay in Plan and Calendar until they are deleted.
- **Checklist:** ticking the last step in Details ticks the task too, with an Undo. While a focus session runs on the task it stays open, so the timer never stops by itself.
- **Checklist of a repeating task:** every day has its own ticks. Ticking a step from another day's page opens that day on its own and leaves the others alone. Steps ticked on two devices are joined.
- **Sleep:** a task named Sleep ticks itself when its time is over.

### Missed work

Plan missed work lists open tasks whose time is over. It suggests a free time for each, today first and then over the coming week, and any time can be changed. A repeating task is listed for its last turn only.

### Revisions

Ask me to revise is a switch on a task. Ticking such a task asks when to revise it, with days 1, 10 and 25 as the first suggestion. It allows up to 12 revisions, up to 365 days ahead, each with its own date, start and end. The days chosen last are remembered on that phone. Each revision becomes a task called "Revision 1 · Topic" and shows the topic's notes.

### Focus and breaks

- Starting late asks whether to count from the planned start or from now.
- Breaks are optional. Focus is 5 to 240 minutes and a break 1 to 60. Breaks count inside the task's time, so it still ends on time, and a session never ends with a break.
- The button on Now follows the timer: Pause while it runs, Resume while it is paused, and Open focus during a break or when time is up. Tapping the black bar always opens the focus screen.
- A break can be skipped or made 5 minutes longer. The lengths can be changed while a session runs.
- When the time is up, the screen offers Reschedule remaining work. **The swipe at the bottom is the only control on that screen that marks the task done.**
- Only real focus time is recorded, not breaks.

### Notes

- A note has a title, up to 12,000 characters and up to 12 files: photos and voice notes of 4 MB each, PDFs of 25 MB each. Photos and PDFs pinch to zoom.
- **PDFs:** the PDF button adds a file from the Files app. It opens full screen inside the app, can be shared from there, and its name is found by search. Update every phone or tablet on the account before adding the first PDF: a build from before PDFs stops syncing when it meets one.
- An instant note that was not saved is still there after leaving the screen.
- **Stars:** a starred note always comes first in Notes, in search, in a task's notes, in the list for linking and in the PDF. Starring does not change the note's date.
- **Links:** a note can belong to up to 50 tasks. All days of a repeating task share its notes.

### Alerts, widget and Dynamic Island

- iOS allows 64 waiting alerts per app, so Daymark plans at most 60. When there are more, it drops early warnings first. If it still runs out, the last alert asks to open the app.
- Morning agenda and Evening review are optional daily alerts that give counts, never task names.
- Hide task titles in alerts keeps names off the lock screen.
- The Next Up widget shows what is on now or next, on the Home Screen and the Lock Screen.
- A running focus session shows in the Dynamic Island and on the Lock Screen, with Pause and Mark done.

### Lock

Face ID first, then a 4-digit PIN. Daymark locks after a minute away. After more than three wrong PINs the wait grows, up to 5 minutes. The lock screen is always dark, in the light theme too.

### Getting things back

- **Undo** right after a tick, skip, delete or add.
- **Recently deleted** keeps the last 100 items for 30 days, on that phone only. Signing out clears it.
- **Restore from backup** adds tasks and notes from a nightly backup that are missing now. It never changes what is there.
- **Export** gives a PDF of tasks and notes, or a CSV of tasks for Excel.

## 4. How the code is laid out

| Folder | Holds |
|---|---|
| `src/app` | Screens |
| `src/features` | Shared parts of screens. `store.tsx` holds every action, `useWorkspace.ts` saving and syncing |
| `src/domain` | The rules, without any screen code. The server uses the same files |
| `src/data` | `local.ts` for SQLite, `cloud.ts` for the API |
| `src/platform` | Reminders, sounds, lock, background refresh, widget, Dynamic Island |
| `src/ui` | Buttons, cards, sheets, theme, animations |
| `server`, `netlify/functions` | The API and the nightly backup |
| `tests` | Tests of the rules, sync and server |

**What happens on a tap:** the screen calls an action in `store.tsx`. The action changes the plan with a function from `src/domain`. The plan and its outgoing change are saved together in SQLite, the screen updates, and the change is then sent to the API.

**Light and dark:** colours come from `src/ui/theme.ts`. Screens never set their own colours for a theme. In light, depth comes from shadows. In dark it comes from surfaces that get lighter as they come closer (background, sheet, card, button), and task icons are clear pastels with a dark sign.

## 5. Data

The types are in `src/domain/planner.ts`. Three kinds of item sync: tasks, notes and busy blocks.

- **Task:** title, details, minutes, start, due, done time, reminders, checklist, repeat, busy, colour, skipped days, focused seconds, `carried` (focused seconds from before the task was planned again, so only the time left is asked for). The old `area` field is only used to remember Ask me to revise (`Study`).
- **Note:** title, text, date, attachments, `starred`, `taskId` for the first linked task and `alsoTasks` for the others.
- **Repeating task:** one item for the whole series. Each ticked day is saved as a finished copy with an id made from the series and the day, so two devices ticking the same day make the same copy. Skipped days are in `skips`.
- **Only on the phone:** the running focus session, break lengths, revision days, theme, sounds, haptics, agenda times, snoozes and Recently deleted.

**Adding a field that syncs:** `readValue` in `src/domain/sync.ts` drops fields it does not know. Add the field there, deploy the backend, and only then build an app that uses it. Otherwise the server removes the field.

## 6. API

All routes start with `/v1` and are in `server/http.ts`.

| Route | Use |
|---|---|
| `GET /health` | Whether the API and database answer |
| `POST /auth/sign-up`, `sign-in`, `refresh`, `sign-out`, `password` | Account and sessions |
| `POST /account/delete` | Deletes the account and everything in it |
| `GET`, `PATCH /profile` | Display name |
| `GET /sync/bootstrap`, `GET /sync/changes`, `POST /sync/mutations` | Sync |
| `GET /tasks`, `POST /tasks/tick`, `POST /tasks/skip` | Simple actions, used by Muse |
| `PUT`, `GET /attachments/<id>` | Photos, voice notes and PDFs. A PDF over 4 MB goes in parts with `?part=0`, `?part=1` and so on, and counts only when the whole file matches its checksum |
| `GET /backups`, `GET /backups/<day>` | Nightly backups |

**Security**

- Passwords are stored as scrypt hashes, and session tokens and API keys as SHA-256 hashes.
- An access token lasts 15 minutes. A session ends after 30 days without use.
- Sign-in, sign-up and API keys have attempt limits.
- Changing the password signs out the other devices.
- This repository is public. Never commit a password, key, token or database address.

The tables are created by the numbered files in `server/migrations` (001 to 006).

## 7. Branches, tests and releases

| Branch | Purpose |
|---|---|
| `main` | The app and all source |
| `staging-api` | API only; a push deploys the staging site |
| `production-api` | API only; a push deploys the live site |

Never open a pull request from the two API branches into `main`.

1. Work on a branch and open a pull request. Daymark CI runs the tests, the type check, Expo's own check and an iPhone bundle.
2. Merge into `main`. This changes nothing on the phone or on the servers.
3. If `server`, `netlify`, `docs` or the shared rules in `src/domain` changed, copy them to `staging-api`, run the tests there and push. Check `/v1/health`.
4. Copy the same files to `production-api`, push and check `/v1/health` again.
5. Run the **Build iOS IPA** workflow from `main` with `production`. Download the `Daymark-iOS-SideStore` artifact and open `Daymark.ipa` in SideStore.

The backend always goes before the app build. `react-native-worklets`, `react-native-reanimated` and `react-native-gesture-handler` are pinned under `overrides` in `package.json`: Expo SDK 58 does not compile with worklets 0.15. Tests don't notice that, only an iPhone build does, so after changing native packages expect the first build to be the real check. Face ID, the widget, the Dynamic Island and background refresh only work in the installed build, not in Expo Go.

## 8. Decisions to keep

- The purple "now" line crosses task names on purpose.
- Swipe buttons stay at the bottom while the screen scrolls. A screen that has a swipe does not repeat the same action as a button.
- Ticks and the selected day are round, pressed-in and purple.
- Calendar tiles use the full width, without a time on overlapping tasks.
- No cat and mouse in the Dynamic Island. Closed, it shows the logo and the timer.

## 9. Known limits

- Recently deleted, snoozes and break lengths do not follow you to another phone.
- Restore from backup covers tasks and notes that are missing, not older versions of ones you still have.
- PDFs open in the installed build. Only the first version of a file is kept: a PDF cannot be edited or marked in the app.
- Repeats are daily or by weekday; there is no monthly or every-other-day repeat.
- iOS decides when a closed app may refresh, so a change from another device can take a while to update the reminders and the widget.
