# Muse API-key access to Daymark

Muse reads, adds, edits and deletes the owner's tasks and notes through the
existing sync API, authenticated with a long-lived API key instead of the
owner's password. The phone app is unchanged: it keeps signing in with
username and password, and picks up Muse's changes on its next sync.

## What a key can and cannot do

A key is scoped to one owner and can only read and write that owner's
records:

- `GET /v1/sync/bootstrap` — read all tasks, notes and busy blocks
- `GET /v1/sync/changes?cursor=<n>` — read changes since a cursor
- `POST /v1/sync/mutations` — add, edit or delete a task, note or block
  (a delete is a mutation with `value: null`, the same tombstone the app sends)
- `GET /v1/profile` — read the owner's display name

A key cannot change a password, delete the account, sign out a session,
sign up, provision accounts, or upload/download attachments. Those routes
need a session from a username/password sign-in. A key is sent as
`Authorization: Bearer dmk_<43 base64url characters>`; no other header
carries a key. Invalid or revoked keys get `401`; more than 40 failed
key attempts from one IP in 15 minutes get `429`.

Keys are stored only as SHA-256 hashes. The raw key is shown once, when it
is created, and never again. Revoking a key takes effect immediately.

## Create a key on staging

Staging is the verification environment. Run the provisioning command
against the staging database (it applies migration `006_api_keys` first):

```sh
DAYMARK_ENVIRONMENT=staging \
DAYMARK_USERNAME=<the staging username, exactly 6 characters> \
DAYMARK_API_KEY_NAME=Muse \
DATABASE_URL_UNPOOLED=<staging unpooled Neon URL> \
npm run provision -- --api-key
```

Store the printed key now — it is shown only once. Then check the API
answers with it:

```sh
curl https://jateens-daymark-staging.netlify.app/v1/sync/bootstrap \
  -H "Authorization: Bearer <the key>"
```

List and revoke keys the same way, without ever printing a raw key:

```sh
DAYMARK_ENVIRONMENT=staging DAYMARK_USERNAME=<username> \
DATABASE_URL_UNPOOLED=<staging unpooled Neon URL> \
npm run provision -- --list-api-keys

DAYMARK_ENVIRONMENT=staging DAYMARK_USERNAME=<username> \
DATABASE_URL_UNPOOLED=<staging unpooled Neon URL> \
npm run provision -- --revoke-api-key=<key id from the list>
```

## How Muse uses the key

Muse keeps the key in its own secure connection (see
`~/workspace/custom-connectors/custom.daymark/CONNECTOR.md`) and sends it
only to the Daymark API host. Its flow is the same as the app's sync:

1. `GET /v1/sync/bootstrap` for the current tasks and notes.
2. `GET /v1/sync/changes` to catch up after that snapshot.
3. `POST /v1/sync/mutations` for each add, edit or delete, with a fresh
   `operationId` and the `expectedRevision` from the latest change it has
   seen. A `409` with `status: 'conflict'` means the item changed on
   another device first; Muse must re-read it and ask the owner which
   version to keep, not retry blindly.

## Deploying

Migration `006_api_keys` adds the `api_keys` table (`owner_id`, `name`,
`key_hash`, `created_at`, `last_used_at`, `revoked_at`) and grants the
runtime role select, insert and update on it. It runs through the normal
provisioning command on staging first, then through the existing
production migration gate — no key is ever committed, and no production
deploy is part of this change.
