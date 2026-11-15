# Scoped dolphin pond release

This is an explicitly authorized release of **four pond migrations only**:
the three schema migrations and `20261115061618_SecureDolphinPondAccess`.
The API now always persists through the server; `?preview=1` has no effect and
there is no client-side coin grant or offline wallet.

From the repository root, with the intended database configured in `backend/.env`:

```powershell
dotnet run --project backend/tools/Helix.PondDeployment -- --plan backend/.env backend/artifacts/pond-release
# Review pond-release.sql and plan.json before the authorized release:
dotnet run --project backend/tools/Helix.PondDeployment -- --apply backend/.env backend/artifacts/pond-release
# Later read-only verification (does not replay migration SQL):
dotnet run --project backend/tools/Helix.PondDeployment -- --verify backend/.env backend/artifacts/pond-release
```

Plan is read-only. It saves the existing schema/migration metadata and generated
SQL in the ignored artifact directory. This is a **metadata backup, not a full
database/data backup**. The initial release requires that all three pond tables
are absent, so there are no existing pond rows to modify or migrate.

Apply acquires a transaction-scoped release lock and a five-second lock timeout,
checks that the reviewed SQL/schema fingerprints are unchanged, and executes the
actual EF migration SQL in one transaction. A partial pond schema, an unrelated
pending migration or changed/unreviewed history stops the release. Existing table
definitions and unrelated migration rows are compared again before commit.
An already fully applied release is verified without replaying it.

The separately approved `20261114122230_AddAiPracticeMissions` history row is
**preserved verbatim**, along with its existing schema/data. Its missing source
is not fabricated, removed or added to the application's baseline allowlist.
This narrow release does not approve general migrations over that unknown
baseline. Keep automatic startup migration/seeding disabled on the shared DB;
recover that source from its author before a future general migration rollout.

The hardening migration enables RLS and revokes table/identity-sequence privileges
from PUBLIC and Supabase browser/API roles. The .NET backend must connect as the
table owner (or a separately reviewed privileged backend role). Browser clients
use the authenticated .NET endpoints, not direct Supabase writes. The release
verifies RLS, backend permissions and revoked direct API-role access before commit.
See [Supabase RLS](https://supabase.com/docs/guides/database/postgres/row-level-security).

Pond requests accept only their declared inputs. The authenticated JWT determines
ownership; the server determines all rewards, prices, growth and upgrade rolls.
Unique reward keys, per-student database locks, atomic saves, nonnegative database
constraints and upgrade request IDs prevent double payments/overspending/replay.
Mutation rate limits are per student, so schoolmates do not share one NAT budget.
The coin ledger records credits and purchases. Database administrators remain
privileged; protect backend credentials and never expose them through `VITE_*`.
