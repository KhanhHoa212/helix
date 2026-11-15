# Dolphin pond: real PostgreSQL/API/browser verification

Run from the repository root:

```powershell
dotnet run --project backend/tools/Helix.PondAcceptance -- --script
dotnet run --project backend/tools/Helix.PondAcceptance -- --verify --serve
```

`--script` prepares the DDL without opening a database connection. `--verify`
uses `backend/.env` (or `HELIX_ACCEPTANCE_ENV`), creates a uniquely named
`helix_pond_verify_<guid>` schema on that PostgreSQL server, applies the seven
actual pond/vocabulary migrations, and exercises the real controller, validation,
authentication, transactions and SQL queries. It does not apply migrations to
`public`, repair shared migration history, or seed real students. Other application
tables are empty test fixtures created from the current EF model; this is not a
verification of their historical migrations. Runtime connections search only the
owned schema, so a missing table cannot fall through to shared student data.

The API listens only on `127.0.0.1:5258`. All hosted workers are removed. Without
`--serve`, verification shuts down and removes its schema immediately. With
`--serve`, it waits up to 25 minutes for browser tests and then cleans up.

Start a second Vite instance with `/api` proxied to `http://127.0.0.1:5258`, then
run from `frontend`:

```powershell
$env:HELIX_UI_ORIGIN = 'http://127.0.0.1:5178'
node scripts/pond-rewards.browser.mjs
node scripts/pond-change.browser.mjs
node scripts/pond-live.browser.mjs
```

The reward browser check verifies the mandatory Phin adoption guide before the
student dashboard or a direct pond link can mount, saved login coins, logout,
one payment per day, adoption transfer, the earning UI and the corner speech
bubble at mobile/tablet/desktop widths. It deliberately injects one failed GET
to test retry; all successful adoption and reward responses use the real API.
Run it first; the live
pond browser check shuts down the fixture when finished.
The change check uses the second disposable student: cancel, responsive modal,
species reset, wallet/inventory preservation, stale-view protection and top-ten
ranking with exactly three podium places. It never resets a real account's pet.
The browser uses the disposable student's real login, cookies and API; no routes
are intercepted. It verifies decor persistence after reload, a bulk purchase,
quantity reset, wallet, responsive layouts and a real breakthrough result.
Its `finally` block requests shutdown with a per-run secret. Reports and
screenshots are written to the ignored `frontend/artifacts/pond-live/` directory.
The temporary credential file is removed on shutdown. Never commit that directory.

Checks include concurrent adoption/check-in/feeding, insufficient funds, stock
limits, ownership, category validation, all owned decor, upgrade replay,
ingredient accounting, forged balances/owners/prices/results, modified JWTs,
AI source read/write after RLS, uncapped completed-practice rewards and replay rejection,
concurrent vocabulary study/test payments, notebook privacy,
concurrent species changes, idempotent reset retries and preserved ownership/assets,
the leaderboard and ledger pagination. Random upgrade
outcomes are genuine; deterministic odds/boundaries remain covered by unit tests.
Cleanup verifies that shared schema metadata and migration history did not change.

This suite does **not** approve general deployment over unknown migrations.
An explicitly reviewed pond/vocabulary rollout uses `Helix.PondDeployment`; keep
automatic startup migration/seeding disabled and recover the missing migration
source before a future general rollout.
