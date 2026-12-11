# Auth hardening — verification on a throwaway PostgreSQL

Checks the auth migrations (`HardenAuthTokensAndSessions`, `AddOutboxEmailExpiry`) and the raw
SQL in `ApplicationDbContext` against a **real PostgreSQL in Docker**. Unit tests mock the
database, so they cannot prove this part.

> ⚠️ Everything here runs against a **throwaway local container**. Never point it at the shared
> Supabase database: `check.cs` changes passwords, tokens and sessions. It refuses to run unless
> the connection string uses `Host=localhost`.

Commands are for **PowerShell**, run from the repository root unless stated otherwise.
Requirements: Docker Desktop running, .NET 10 SDK, `dotnet-ef` tool.

---

## Part A — Automatic check (≈ 5 minutes)

### A1. Start a throwaway database

```powershell
docker run --name helix-sqlcheck -e POSTGRES_PASSWORD=sqlcheck -e POSTGRES_DB=helix_check -p 55432:5432 -d postgres:16
docker exec helix-sqlcheck pg_isready -U postgres
```

Wait until the second command prints `accepting connections`.

### A2. Point the EF tools at it (this terminal only)

```powershell
$env:HELIX_DESIGN_CONNECTION = "Host=localhost;Port=55432;Database=helix_check;Username=postgres;Password=sqlcheck"
```

This variable is read only by the EF design-time factory; `backend/.env` is not touched.

### A3. Apply every migration up to the one before the auth changes

```powershell
cd backend
dotnet ef database update 20261116151231_RemoveProgramHopeSchoolReportSharing --project src/Helix.Infrastructure --startup-project src/Helix.Infrastructure --configuration MigrationGen
```

Expected: a list of `Applying migration ...` lines, then `Done.`
(`--configuration MigrationGen` builds into its own folder, so a running API does not lock DLLs.)

### A4. Load representative "old" data

```powershell
docker cp tools/auth-sql-check/seed.sql helix-sqlcheck:/seed.sql
docker exec helix-sqlcheck psql -U postgres -d helix_check -v ON_ERROR_STOP=1 -q -f /seed.sql
```

The seed contains, in the **old** schema (raw tokens, no new columns):
live activation link (Alice), live reset link (Bob), a 40-day refresh-token rotation family
(Dave), an activation link that already expired (Erin), and outbox jobs that are
pending / processing / sent, with a live link, a dead link, and no link at all.

### A5. Apply the two auth migrations on top of that data

```powershell
dotnet ef database update --project src/Helix.Infrastructure --startup-project src/Helix.Infrastructure --configuration MigrationGen --no-build
```

Expected: `Applying migration '20261117095822_HardenAuthTokensAndSessions'`,
`Applying migration '20261117143517_AddOutboxEmailExpiry'`, `Done.`

### A6. Check what the migrations did to the data

```powershell
docker cp tools/auth-sql-check/verify-migration.sql helix-sqlcheck:/verify-migration.sql
docker exec helix-sqlcheck psql -U postgres -d helix_check -f /verify-migration.sql
```

Expected output:

| Section | Expected |
|---|---|
| users | `alice_ok = t`, `bob_ok = t` (tokens replaced by their SHA-256), `security_version = 0` |
| refresh_tokens | user 9004 (Dave): `rows = 3`, `distinct_ends = 1`, `ends_about_30d_after_newest = t` |
| outbox | id 1, 2, 6, 7 → `has_expiry = t`, `expiry_matches_link = t`; id 3, 4 → `has_expiry = f`; id 5 → `body_removed = t` |

### A7. Run the real C# SQL methods against it

```powershell
cd tools/auth-sql-check
dotnet run check.cs
cd ../..
```

Expected: 23 lines starting with `PASS`, then `ALL CHECKS PASSED`. They cover:
token hash parity C# ↔ SQL, forgot-password cooldown (including **20 concurrent requests → 1
email**), reset password (password + session revocation + version bump in one statement,
**10 concurrent submissions → 1 success**, link refused for a non-active account), activation by hash,
logout chain (an old rotated token cannot end the live session; a just-rotated one reaches the
live successor), deactivation,
refresh-token purge, and dropping an outbox job whose link expired.

`check.cs` expects the fresh state from A4–A5. To run it again, start over from A1.

### A8. Optional — rollback works

```powershell
dotnet ef database update 20261116151231_RemoveProgramHopeSchoolReportSharing --project src/Helix.Infrastructure --startup-project src/Helix.Infrastructure --configuration MigrationGen --no-build
```

Expected: both auth migrations reverted, `Done.` (Rollback clears pending activation/reset
links by design: a hash cannot be turned back into the emailed token.)

### A9. Clean up

```powershell
cd ..
docker rm -f helix-sqlcheck
Remove-Item Env:HELIX_DESIGN_CONNECTION
```

---

## Part B — Manual test through the app (≈ 20 minutes)

### B1. Local database for the app

```powershell
docker run --name helix-local-db -e POSTGRES_PASSWORD=helix_local -e POSTGRES_DB=helix -p 5433:5432 -d postgres:16
```

### B2. Point the backend at it

In `backend/.env`, put `#` in front of the existing `ConnectionStrings__DefaultConnection=...`
line (keep it) and add:

```text
ConnectionStrings__DefaultConnection=Host=localhost;Port=5433;Database=helix;Username=postgres;Password=helix_local
```

Setting the variable in the terminal is not enough: the app loads `.env` over it.

### B3. Start backend and frontend

```powershell
cd backend/src/Helix.API
dotnet run
```

In Development the app applies all migrations and seeds test accounts on start (accounts and
their passwords: `ApplicationDbContextInitializer.cs`). Expect `Now listening on:
http://localhost:5250` and **no** `DATABASE_BASELINE_MISMATCH`. Then, in another terminal:

```powershell
cd frontend
npm run dev
```

### B4. Useful database queries while testing

```powershell
docker exec helix-local-db psql -U postgres -d helix -c "SELECT email, status, security_version, password_reset_token, password_reset_token_expires_at FROM users WHERE email = 'student1@helix.com';"
docker exec helix-local-db psql -U postgres -d helix -c "SELECT outbox_email_job_id, to_email, status, expires_at, retry_count, left(body, 300) FROM outbox_email_jobs ORDER BY 1 DESC LIMIT 5;"
docker exec helix-local-db psql -U postgres -d helix -c "SELECT token_id, user_id, is_revoked, revoked_reason, expires_at, session_expires_at FROM refresh_tokens ORDER BY 1 DESC LIMIT 5;"
```

### B5. Test cases

| # | Do this | Expect |
|---|---|---|
| 1 | Log in with a seeded account | Works. `refresh_tokens.session_expires_at` ≈ now + 30 days |
| 2 | Log in with an email that does not exist, then with a wrong password | Same message both times |
| 3 | Wrong password 5 times on one account | Locked; still the same generic message |
| 4 | Admin: set a student Inactive, then log in as that student with the right password | Generic "invalid email or password" (reason only in the API log) |
| 5 | Log in on two browsers (normal + private) with one account; log out in one | `security_version` +1; the other browser keeps working after one silent refresh |
| 6 | Forgot password for a seeded account | Generic success. Outbox has a job with `expires_at` ≈ now + 15 min; `users.password_reset_token` is 64 hex characters, **not** the token in the email link |
| 7 | Submit forgot password again within 2 minutes | Still generic success, **no** new outbox job, token unchanged |
| 8 | Open the reset link from the outbox body (`http://localhost:5173/auth/reset-password?token=...`) | The address bar drops `?token=...` immediately; set a new password → success |
| 9 | After step 8 | `security_version` +1, every `refresh_tokens` row of that user `is_revoked = t`; the other browser is signed out on its next request |
| 10 | Open the same reset link again | "Invalid or expired" |
| 11 | Admin: create a user by invite (no password) | Outbox job with `expires_at` ≈ now + 72 h; the setup link works once and the URL drops the token |
| 12 | Submit forgot password 11 times within one minute (any email) | The 11th returns 429; the API log shows `Rate limit AuthRecoveryRateLimit rejected POST /api/auth/forgot-password with 429.` |

**About email in step 6–11:** in Development the app starts without SMTP. Then each send fails
and is retried (after about 1 and 5 minutes); the body stays readable until the third failure,
when it is replaced by `[removed after processing]`. Copy the link within that window, or fill
the `Smtp__*` values in `.env` to receive real emails.

### B6. Restore and clean up

1. In `backend/.env`: remove the local line and the `#` in front of the Supabase line.
2. Stop the API (Ctrl+C), then:

```powershell
docker rm -f helix-local-db
```
