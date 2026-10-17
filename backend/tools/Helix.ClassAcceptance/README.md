# Class live acceptance (opt-in)

This executable is not part of production startup or the unit-test suite. It uses real API controllers, application/infrastructure DI, login/refresh/JWT, PostgreSQL and configured Cloudflare R2. It creates a uniquely named disposable database on the configured PostgreSQL server and applies migrations **only there**. It does not migrate or seed the project database. Requires CREATE DATABASE permission and local R2 configuration.

From repository root:

```powershell
dotnet run --project backend/tools/Helix.ClassAcceptance -- --serve
```

Then in another terminal, from `frontend`:

```powershell
node scripts/class-pages-live.browser.mjs
```

Ports: API loopback 4252, Vite loopback 4221. The loopback-only fixture endpoint contains generated disposable credentials; do not proxy/expose this host outside the machine. There are no intercepted/mock API responses, including auth. Outbox/email/import/finalization/cleanup background workers are omitted so unrelated records or mail are not processed. This is not verification of production startup/reverse proxy or load capacity.

Local config defaults to `backend/.env`; `HELIX_ACCEPTANCE_ENV` can point to an existing private file when running from a separate verification worktree. Secrets and signed URLs are never written to the results file. Screenshots and sanitized assertions go to the OS temp folder `helix-class-live-20261014`.

The browser signals completion using a per-run secret. The host also expires after 30 minutes. In either case it deletes only storage keys recorded in **that run's isolated DB**, verifies object absence, then drops only its validated `helix_class_verify_<12 hex digits>` DB. If object cleanup fails, it reports failure and retains the isolated DB for exact-key recovery; do not delete unrelated objects or project records. On a hard crash, review the disposable run resources before rerunning.
