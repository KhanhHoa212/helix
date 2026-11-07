# Catalog schema acceptance checks

There are two independent modes. Neither reads `.env` or starts the HELIX API.

## Native PostgreSQL 17

Prepare an isolated temporary cluster with PostgreSQL 17 binaries. The runner deliberately accepts no connection string. It requires user `catalog_test`, host `127.0.0.1`, port `55439` and a data-directory suffix `/helix-catalog-v2-native/data`. It refuses another server before creating any database.

Example PowerShell setup, using an ASCII temporary directory rather than OneDrive:

```powershell
$catalogRoot = Join-Path $env:TEMP "helix-catalog-v2-native"
if (Test-Path -LiteralPath $catalogRoot) { throw "Inspect the existing directory before reuse." }
& "C:/Program Files/PostgreSQL/17/bin/initdb.exe" -D "$catalogRoot/data" -U catalog_test --locale=C --encoding=UTF8 --auth=trust
if ($LASTEXITCODE -ne 0) { throw "initdb failed" }
$catalogArgs = '-D "' + "$catalogRoot/data" + '" -l "' + "$catalogRoot/postgres.log" + '" -o "-p 55439 -h 127.0.0.1" -w -t 10 start'
$catalogProcess = Start-Process "C:/Program Files/PostgreSQL/17/bin/pg_ctl.exe" -ArgumentList $catalogArgs -WindowStyle Hidden -PassThru
if (-not $catalogProcess.WaitForExit(15000) -or $catalogProcess.ExitCode -ne 0) { throw "Temporary server failed to start" }
dotnet run --project backend/tools/Helix.CatalogAcceptance --artifacts-path backend/tests/bin -- --native
& "C:/Program Files/PostgreSQL/17/bin/pg_ctl.exe" -D "$catalogRoot/data" -m fast -w stop
```

Use this listener exclusively for synthetic acceptance data. The runner creates a unique `helix_catalog_acceptance_<guid>` database and drops exactly that database in finally; it does not stop other services or delete cluster files. Its history-mismatch fixture is confined to that disposable database.

It checks the entire source migration chain and a synthetic legacy-data upgrade, immutable review snapshots, editable drafts, grouped Reading/Listening, scope FKs, regular/pilot eligibility and concurrent sealing. M3/M4 checks cover canonical policy snapshots, exact group/option allocations, immutable answers and grading, unknown estimates, shared audio limits, reviewed study activities, saved answers and pause/resume progression. Shared/restored DB upgrade remains gated by migration-source reconciliation.

## Offline SQL export and optional in-memory smoke test

```powershell
dotnet run --project backend/tools/Helix.CatalogAcceptance --artifacts-path backend/tests/bin -- --catalog-script "$env:TEMP/helix-catalog.sql"
npm ci --prefix backend/tools/Helix.CatalogAcceptance --ignore-scripts
node backend/tools/Helix.CatalogAcceptance/verify-sql.mjs "$env:TEMP/helix-catalog.sql"
dotnet test backend/tests/Helix.UnitTests --artifacts-path backend/tests/bin --filter "FullyQualifiedName~Assessments|FullyQualifiedName~AiPractice"
```

Use `--script <output.sql>` separately to export all four new migrations for review. The minimal PGlite fixture accepts only the M1/M2 `--catalog-script` output; M3/M4 need the native runner. The exporter does not connect to PostgreSQL. PGlite uses only an in-memory synthetic schema; its narrower checks cover backfill preservation and history rejection. The Node dependency belongs only to this optional tool. The dedicated artifacts directory avoids locking/restarting the running user API and preserves the existing DOCX fixture's relative path.
