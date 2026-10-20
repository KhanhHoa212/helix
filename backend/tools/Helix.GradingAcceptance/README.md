# Grading live acceptance (opt-in)

This executable is excluded from the unit-test suite. It uses real controllers,
JWT authorization, MediatR, EF migrations, PostgreSQL transactions/row locks and R2.
It creates a fresh `helix_grading_verify_<12 hex digits>` database on the configured
PostgreSQL server. It never migrates/seeds the configured project database.

```powershell
dotnet run --project backend/tools/Helix.GradingAcceptance -c Release -- --verify
```

Configuration is read privately from `backend/.env` (or `HELIX_ACCEPTANCE_ENV`),
never from credentials in command arguments. CREATE DATABASE permission and R2
configuration are required. Mail/import/cleanup/finalization workers are disabled.

The suite verifies persisted response/file metadata, real signed file access,
Mentor/Student authorization, suggested-score privacy, grading before the deadline,
score bounds, stale and simultaneous edits, corrections/history/current-grade uniqueness, explicit
return and notification persistence, and real `FOR SHARE`/`FOR UPDATE` coordination
between Student submissions and reverting an assignment to Draft.

It also exercises the actual Student multipart-upload endpoint and verifies the
R2 download bytes, idempotent retries, active-enrollment checks on file withdrawal,
and replacement-attempt limits. It coordinates withdrawal with an uncommitted
assignment closure, and injects a PostgreSQL trigger failure to check that answer
content, file references and durable cleanup work roll back together. Rejected
last-attempt withdrawals must leave the submitted answer and file intact.

For browser acceptance, retain the disposable host using `--serve` instead of
`--verify`, then start a separate Vite process and run the browser script:

```powershell
# From frontend, in a separate terminal:
$env:VITE_API_URL='http://127.0.0.1:4254'
npm.cmd run dev -- --host 127.0.0.1 --port 4240 --strictPort
# Another terminal, also in frontend:
npm.cmd run test:grading:live
```

The API binds only to loopback on port 4254. Its `/acceptance/fixture` endpoint
contains generated disposable credentials; never expose this host externally.
The live browser script does not intercept API responses. It modifies only this
isolated fixture, then checks persistence and browser reload.

`--serve` expires after 60 minutes, or POST `/acceptance/finish` with the fixture's
`X-Acceptance-Key` header to stop it earlier. Cleanup deletes only exact storage
keys recorded by this run or inventoried from its fresh owned database, verifies their absence, then drops only
the validated owned database. Storage cleanup failure retains the isolated DB
for recovery. A hard process crash can require manual recovery of that run's
resources; never delete project data or unrelated bucket objects.

Passing these checks is evidence for the listed scenarios, not a guarantee that
every deployment, file format or unrelated feature is defect-free.
