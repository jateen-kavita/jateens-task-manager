# Daymark task and note sync

Staging is the verification environment for this change. The `main` branch contains the iPhone app and CI workflow. Netlify deploys the API-only `staging-api` and `production-api` branches to different sites and Neon branches.

## Use the staging app

Build the staging IPA or set the API URL before starting the Expo preview.

```powershell
$env:EXPO_PUBLIC_API_URL = 'https://jateens-daymark-staging.netlify.app'
npm ci
npm run preview:ios
```

In Daymark, open **Settings → Cloud sync** and sign in with a provisioned staging username and password. Existing local tasks and notes can be copied from the same screen after the initial download. A copy leaves the original device workspace intact. Working in local mode requires no account.

A task or note and its outgoing change save together in SQLite. Each account has a separate local workspace, and refresh credentials are in Keychain through SecureStore. An interrupted upload retries with the same operation ID. An account change from another device is applied when Daymark next syncs. Simultaneous edits to different fields of one item are joined. Two different edits to the same field appear in **Changes to review**, with actions to keep your edit or use the cloud version. Deletions sync as tombstones. Busy blocks, media, and timer sessions are outside this task and note sync release.

## Verify and deploy

- `003_task_note_sync` adds the task area and recorded focus time to the existing Neon schema and indexes the owner-scoped change history.
- `006_api_keys` adds the `api_keys` table so Muse can use the sync API with a long-lived key instead of the owner's password. See [docs/muse-api-key.md](muse-api-key.md) for creating, listing and revoking keys and for what a key can and cannot do.
- The API reads and writes only the authenticated owner's records. An owner cursor serializes writes. The task or note, normalized child rows, idempotency receipt and change feed commit in one transaction.
- Run `npm test` for offline outbox replay, conflict choices, tombstones and input validation. Run `npm run typecheck` and `npx expo export --platform ios --output-dir dist-ios` on the locked dependencies.
- The staging smoke script requires two disposable accounts. Keep their values out of Git and clean up the fixtures after the run. Provision the real owner only through the existing secure provisioning command.
- Before promoting to production, verify the staging API and the staging app on an iPhone. Apply revision 003 with the existing production migration gate and deploy the corresponding API revision.

## Sessions, passwords and backups

- Refreshing a session returns a new 15-minute access token and keeps the same refresh token, so a lost answer cannot sign a phone out. Sign-out and a password change still revoke it.
- New passwords need 8 to 72 characters. Older six-character passwords keep working until they are changed.
- `netlify/functions/backup.ts` runs every night at 2:00 AM IST. It saves each account's current tasks, notes and blocks as `<account id>/<YYYY-MM-DD>.json.gz` in the Netlify Blobs store `daily-backups`, outside Neon, and keeps 30 days. `GET /v1/backups` (session only) lists the days. There is no restore button: each file is a list of the same items the sync API accepts. Deleting the account deletes its backups.
