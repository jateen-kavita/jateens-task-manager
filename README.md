# Daymark

Daymark is a personal iPhone task planner. This repository contains the staging backend foundation.

## Database

The versioned SQL lives in [server/migrations](server/migrations). Supply an unpooled Postgres URL privately and use the provisioning command to migrate. The runtime role uses a separate pooled connection.

```sh
npm install
npm run provision -- --migrate-only
npm run provision
```

The account command reads the owner username and password from the provisioning environment. To change a password and revoke existing sessions, supply the new credentials and run `npm run provision -- --reset-password`.

See [the build plan](docs/build-plan.md) and [verification record](docs/verification.md).
