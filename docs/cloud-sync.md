# How Daymark syncs

For the app as a whole, see [app-guide.md](app-guide.md).

Netlify deploys the API-only `staging-api` and `production-api` branches to two sites, each with its own Neon branch. Staging is for checking a change before it goes live.

## What syncs

Tasks, notes and busy blocks. A note carries its star, its linked tasks and the list of its photos, voice notes and PDFs; the files themselves are uploaded separately after the note. The running focus session, break lengths, revision days, theme, sounds, snoozes and Recently deleted stay on the phone.

## How a change travels

1. The change and its outgoing message are saved together in SQLite, so nothing is lost if the app closes.
2. The app sends it with an operation ID. An interrupted upload retries with the same ID, so it is never applied twice.
3. The server stores the item, its child rows, the receipt and the change feed in one transaction. It reads and writes only the signed-in owner's records.
4. While the app is open it asks for changes every 4 seconds, and every 15 to 30 seconds after it has been quiet for a while. While it is closed, iOS now and then lets it download changes and update reminders.

**Two devices, one item:** edits to different fields are joined. Different edits to the same field appear in **Changes to review**, where you keep your edit or the cloud version. Deletions sync as markers, so a deleted item does not return.

**Away for long:** changes that were replaced more than 30 days ago are cleaned up. A phone that was away longer starts again from a fresh copy.

## Try it against staging

Build the staging IPA, or set the API address before starting the preview:

```sh
EXPO_PUBLIC_API_URL=https://jateens-daymark-staging.netlify.app npm run preview:ios
```

## Deploy

- Run `npm test` and `npm run typecheck`, deploy to `staging-api`, check `/v1/health`, then do the same for `production-api`.
- Deploy the backend before building an app that sends a new field. The server drops fields it does not know.
- New files in `server/migrations` run through the provisioning command, on staging first.

## Sessions, passwords and backups

- Refreshing a session returns a new 15-minute access token and keeps the same refresh token, so a lost answer cannot sign a phone out. Sign-out and a password change still revoke it.
- New passwords need 8 to 72 characters. Older six-character passwords keep working until they are changed.
- `netlify/functions/backup.ts` runs every night at 2:00 AM IST. It saves each account's tasks, notes and blocks as `<account id>/<YYYY-MM-DD>.json.gz` in the Netlify Blobs store `daily-backups`, outside Neon, and keeps 30 days. Photos and voice notes are in the store `note-attachments`.
- One account that fails does not stop the others. The same run removes files of deleted accounts that could not be removed at the time; they are listed in the `account-cleanup` store.
- **Settings → Restore from backup** adds back tasks and notes that are missing now. It uses `GET /v1/backups` and `GET /v1/backups/<day>`, which need a signed-in session. Deleting the account deletes its backups.
