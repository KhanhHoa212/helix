# Dolphin pond and vocabulary learning

The student workspace includes dolphin adoption, species changes, a top-ten
leaderboard, daily login rewards and the vocabulary game. Vocabulary study/test
rewards are credited by the API to the same dolphin wallet. The browser does not
choose scores, prices, balances or upgrade outcomes.

## Running against the team's shared database

Use the team's private `backend/.env`; never commit it. Keep a small Npgsql pool
(`Maximum Pool Size=3` is suitable for a developer's API). Install the usual
frontend dependencies, then run from the repository root:

```powershell
dotnet run --project backend/src/Helix.API --launch-profile http -- --Database:InitializeOnStartup=false --BackgroundJobs:Enabled=false
```

In another terminal, run `npm run dev` from `frontend`.

This explicit shared-database mode does not run migrations or development seeds
at startup. The shared database also has AI-practice/Shadowing migrations owned
by other branches. Keep their history and tables intact; do not delete migration
rows, recreate tables, or run a general `dotnet ef database update` from a
checkout missing those migration sources. The normal baseline guard remains
enabled for ordinary development startup.

## Scoped database release

`Helix.PondDeployment` supports `--inspect`, `--plan`, `--apply`, and `--verify`:

```powershell
dotnet run --project backend/tools/Helix.PondDeployment -- --inspect backend/.env artifacts/pond-vocab-release
dotnet run --project backend/tools/Helix.PondDeployment -- --plan backend/.env artifacts/pond-vocab-release
# Inspect the generated SQL and backup before applying that exact plan.
dotnet run --project backend/tools/Helix.PondDeployment -- --apply backend/.env artifacts/pond-vocab-release
dotnet run --project backend/tools/Helix.PondDeployment -- --verify backend/.env artifacts/pond-vocab-release
```

Only the seven listed pond/vocabulary migrations are supported. The tool checks
the plan fingerprint, applies changes transactionally, backs up existing feature
rows, and verifies business data and unrelated schema/history are preserved.
The upkeep migration recalculates only `rank_score`; it does not change fish
weight, wallets, inventory or earned vocabulary progress. The feature tables and
the two existing AI reward-source tables remain inaccessible to Supabase API
roles; the .NET database owner retains access. Backups/reports under `artifacts`
are local and must not be committed.

## Verification

- `dotnet test backend/tests/Helix.UnitTests`
- `npm run typecheck`, `npm run lint`, `npm run test:i18n`, `npm run test:pond`
- `node scripts/vocab-game.browser.mjs` and `node --experimental-strip-types scripts/pond-earn.browser.mjs`
- `node scripts/pond-ranking-page.browser.mjs` and `node scripts/home-long-labels.browser.mjs`
- Real PostgreSQL/API/browser verification: [pond acceptance guide](../../backend/tools/Helix.PondAcceptance/README.md).

The real acceptance suite uses a uniquely named disposable schema. It checks
ownership, concurrent payments, study-time accounting across tabs, replay-safe
species changes, all seven migrations and the actual routed UI without resetting
any real student's fish. Pure display tests also exercise empty/error states.
