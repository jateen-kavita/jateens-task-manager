# Daymark

An iPhone task planner built with Expo. Tasks and notes are saved on the phone in SQLite and sync to a Netlify API backed by Neon Postgres.

## Layout

- `src/app`: screens (expo-router)
- `src/features`, `src/ui`: shared state, components and theme
- `src/domain`: planner rules and sync validation, shared with the server
- `src/platform`: reminders, Face ID lock and the focus Live Activity
- `server`, `netlify/functions`: the API, plus SQL migrations in `server/migrations`
- `tests`: run with `npm test`

## Develop

```sh
npm ci
npm run preview:ios   # open in Expo Go
npm test && npm run typecheck
```

Put `EXPO_PUBLIC_API_URL` (the staging API) in `.env.local`. To add sample data, run `node --env-file=.env.local scripts/seed-staging.mjs`.

## Branches and deploys

- `main`: the app and all source.
- `staging-api` / `production-api`: API-only branches that Netlify deploys to the staging and production sites. Don't open pull requests from them into `main`.

## Documentation

- [docs/app-guide.md](docs/app-guide.md): the complete guide to features, rules, code, data, API and releases
- [docs/cloud-sync.md](docs/cloud-sync.md): how sync works
- [docs/muse-api-key.md](docs/muse-api-key.md): Muse's access

## Build the IPA

Run the **Build iOS IPA** workflow in GitHub Actions and choose `staging` or `production`. Download the `Daymark-iOS-SideStore` artifact and open `Daymark.ipa` in SideStore.

Face ID, Live Activities and notifications only work in this build, not in Expo Go.
