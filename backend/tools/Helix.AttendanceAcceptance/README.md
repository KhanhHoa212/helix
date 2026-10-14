# Attendance PostgreSQL acceptance

An opt-in executable, deliberately excluded from `Helix.slnx` and unit tests.
It uses the real controllers, JWT authorization, MediatR behaviors, EF mappings,
migrations, PostgreSQL triggers, transactions and row locks. No database mocks.
The production API does not expose the acceptance fixture endpoint.

Run from the repository root with .NET 10. Configure the existing
`ConnectionStrings__DefaultConnection` environment variable or `backend/.env`.
Never put credentials in command arguments. Output includes a database fingerprint,
not the connection string.

```powershell
# Read-only inspection of the configured project database.
dotnet run --project backend/tools/Helix.AttendanceAcceptance -c Release

# Create, migrate, seed, test and remove an isolated PostgreSQL database.
dotnet run --project backend/tools/Helix.AttendanceAcceptance -c Release -- --verify

# Same acceptance tests, then retain the isolated loopback API for browser QA.
dotnet run --project backend/tools/Helix.AttendanceAcceptance -c Release -- --serve
# In another terminal:
cd frontend
npm.cmd run test:attendance:live
# Press Enter in the acceptance terminal to stop and clean up.
```

`--verify`/`--serve` require CREATE DATABASE permission and use only a freshly
created `helix_attendance_verify_<random>` database. They never insert synthetic
students, decisions or policies into the configured project database. A fixed
Vietnam-local clock makes session-start/midnight boundaries reproducible.
The test server has a random, ephemeral signing key. `/acceptance/fixture` issues
identities only for the disposable fixture. It must remain bound to loopback.
Browser QA substitutes only session restoration; attendance, course, class,
session and summary reads/writes reach the real API/DB.
Email, cloud storage and production background workers are not started.

Cleanup drops **only this run's validated, explicitly named disposable DB**, with
`FORCE` to release idle pooler connections. On process termination or cleanup
failure, inspect the printed DB name and remove only that owned disposable DB;
never drop or terminate sessions on the project database.

Covered behavior: Present/Absent, forbidden roles/assignments, own-student privacy,
enrollment periods/deduplication, pagination beyond 100 students, trimmed notes,
persisted version tokens, stale edits, simultaneous first inserts and corrections,
shared course limits (unset/zero/positive), audit atomicity, real lock waiting and
assignment rechecks, rollback, exact start/midnight, Admin exception, idempotent
finalization, future/cancelled exclusions and simultaneous last-seat transfers.
HTTP contract checks reject omitted decisions/limits, null or undefined decisions,
fractional/overflowing limits and invalid pagination, including offsets that overflow
the integer range used by EF Skip. Security checks revoke old
JWT privileges after account deactivation or role changes, reject writes to cancelled
sessions and archived course policies, and verify rejected writes do not change
decisions, policy versions or the successful audit trail. Clearing a limit requires
an explicit `maxAbsences: null`; an omitted field is not a deliberate clear action.
Live browser checks use six widths from 375 to 1920px, API read-back and reload.

## Explicit schema-only operation on the project database

Only after reviewing the database fingerprint and migration contents:

```powershell
dotnet run --project backend/tools/Helix.AttendanceAcceptance -c Release -- --apply-policy
```

This applies only `20261013155411_AddCourseAttendancePolicy`, refusing any unrelated
pending migration. It does not configure course limits or alter student decisions.
It verifies that the new table can be queried and the attendance record count is
unchanged. Run during a quiet window; concurrent legitimate attendance inserts can
invalidate that count comparison. This operation is not part of ordinary tests.
It also checks the enabled attendance-version trigger, unique student/session index,
and the course policy primary key, foreign keys and nonnegative-limit constraint.

Passing this suite is evidence for the covered scenarios, not proof that every
possible production configuration or unrelated feature is error-free.
