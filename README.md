# Daymark

Daymark is an iPhone-first personal task planner. The initial Expo app stores a local workspace in SQLite. The hosted staging backend contains a Neon schema and account API foundation. Task and note cloud sync is implemented for the staging rollout. See [Cloud sync setup and behavior](docs/cloud-sync.md). Media attachments are pending.

## Run locally

Use the Node version in `.node-version`. Install dependencies and start the Expo Go LAN preview.

```sh
npm ci
npm run preview:ios
npm run typecheck
npm test
```

Open the QR on an iPhone running an Expo Go release compatible with SDK 58. Use the same Wi-Fi network for the iPhone and development computer. The local app starts with an empty workspace.

## Neon and hosting

The versioned SQL lives in [server/migrations](server/migrations). Supply an unpooled Postgres URL privately and use the provisioning command to migrate. The runtime role uses a separate pooled connection with the grants from migration 002. Use [the verification record](docs/verification.md) for the exact staging resources.

```sh
npm run provision -- --migrate-only
npm run provision
```

The account command reads the owner username and password from the provisioning environment. To change a password and revoke existing sessions, supply the new credentials and run `npm run provision -- --reset-password`.

## iPhone build

The manual [iOS IPA workflow](.github/workflows/ios-ipa.yml) uses the committed npm lockfile and a GitHub Environment with a working HTTPS API under `DAYMARK_API_URL`. It checks the iPhoneOS archive, Face ID permission, release JS and checksum. After a successful run, extract `Daymark.ipa` from the private `Daymark-iOS-SideStore` artifact and open it in SideStore. See [the design trace](docs/design-trace.md) for the implemented and pending screens.
