# Dolphin pond: real PostgreSQL/API/browser verification

Run from the repository root:

```powershell
dotnet run --project backend/tools/Helix.PondAcceptance -- --script
dotnet run --project backend/tools/Helix.PondAcceptance -- --verify --serve
```

`--script` prepares the DDL without opening a database connection. `--verify`
uses `backend/.env` (or `HELIX_ACCEPTANCE_ENV`), creates a uniquely named
`helix_pond_verify_<guid>` schema on that PostgreSQL server, applies the five
actual pond migrations, and exercises the real controller, validation,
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
node scripts/pond-live.browser.mjs
```

The reward browser check verifies dashboard login before adoption, saved coins,
one payment per day, adoption transfer and the earning UI. Run it first; the live
pond browser check shuts down the fixture when finished.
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
the leaderboard and ledger pagination. Random upgrade
outcomes are genuine; deterministic odds/boundaries remain covered by unit tests.
Cleanup verifies that shared schema metadata and migration history did not change.

This suite does **not** approve general deployment over unknown migrations.
An explicitly reviewed pond-only rollout uses `Helix.PondDeployment`; keep
automatic startup migration/seeding disabled and recover the missing migration
source before a future general rollout.
