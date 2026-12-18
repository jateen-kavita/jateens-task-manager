# Daymark verification

- GitHub: private repository `jateen-kavita/jateens-task-manager` with default branch `main`.
- Neon: project `polished-thunder-55997996`, PostgreSQL 17, AWS Singapore.
- Staging: branch `br-nameless-cherry-bilejwet`, database `daymark`. Verified 21 public tables, the one-active-focus-session index and migration ledger through `002_runtime_role`. The runtime role can insert tasks and has no migration-write or schema-create grant.
- Production: branch `br-fragrant-truth-bik5cetv`, database `daymark`. Verified that no application migration has been applied.
- [Netlify staging](https://app.netlify.com/projects/jateens-daymark-staging/overview) was created from GitHub. The scoped pooled credential and hosted health verification are pending.
- Local Node tests passed for recommendations, the Smart Capture example, invalid dates, timer expiry and replay-safe completion. The local sandbox could not resolve the npm registry. Expo bundling, phone installation, Face ID and reminder delivery require separate verification.
