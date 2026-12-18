# Daymark verification

- GitHub: private repository `jateen-kavita/jateens-task-manager` with default branch `main`.
- Neon: project `polished-thunder-55997996`, PostgreSQL 17, AWS Singapore.
- Staging: branch `br-nameless-cherry-bilejwet`, database `daymark`. Verified 21 public tables, the one-active-focus-session index and migration ledger through `002_runtime_role`. The runtime role can insert tasks and has no migration-write or schema-create grant.
- Production: branch `br-fragrant-truth-bik5cetv`, database `daymark`. Verified that no application migration has been applied.
- [Netlify staging](https://app.netlify.com/projects/jateens-daymark-staging/overview) deploys from the API-only GitHub branch `staging-api`. Its masked pooled credential uses the `daymark_web` login with the runtime grants. The live `/v1/health` response confirmed `ok: true`, environment `staging`, and migration `002_runtime_role`. Transactional fixtures verified foreign-key isolation between two owners and enforcement of one active focus session. The fixtures rolled back. The authenticated HTTP smoke test is pending.
- Local Node tests passed for recommendations, the Smart Capture example, invalid dates, timer expiry and replay-safe completion. The local sandbox could not resolve the npm registry. Expo bundling, phone installation, Face ID and reminder delivery require separate verification.
