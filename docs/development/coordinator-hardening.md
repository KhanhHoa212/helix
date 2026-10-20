# Coordinator hardening and academic periods

Implementation scope: H1–H4, H7, Medium findings M1–M7 and the associated query improvements P1/P2. Existing CQRS handlers, academic policies, transaction helpers and TanStack Query key families are extended; no new dependency or database migration is required.

## Periods and lifecycle

- Manual Program/Class creation requires both dates, with end >= start. Class dates are inclusively bounded by the parent Program period.
- Duplicate endpoints deliberately create undated preparation templates. Existing undated records remain readable; unchanged metadata can be corrected without invented dates. Delivery configuration/session creation requires a valid Program and Class period. A dated period cannot be cleared.
- Calendar progress (`NotScheduled`, `BeforeStart`, `WithinPeriod`, `PeriodEnded`) is a read model in Vietnam time, not a persisted lifecycle transition. Draft/Archived/Completed states are never changed automatically. The Coordinator cache refreshes across a local calendar-day boundary.
- A Program period change checks all child classes, including archived children, and non-cancelled session dates. It never cascades rewritten dates. Known endpoints of legacy partial Class periods are respected so missing parent dates can be repaired first.
- Before teaching, an existing timetable must be changed through Review/Replace, atomically. A class starting later today is not locked merely because its StartDate has arrived.
- Teaching evidence/status locks the known start date, weekly template and class mentor. EndDate may only be extended, within the Program. Future individual sessions remain subject to their own validation. Explicit repair of a missing legacy StartDate is permitted only if existing non-cancelled sessions remain within the resulting period.
- Completion is blocked while ongoing/future sessions remain; Program completion also requires no operational child classes. Archive never mass-cancels sessions.
- Completed/archived class membership can remain Active to preserve historical learning access. Operational queries additionally filter Class/Course/Program lifecycle; no bulk conversion to Dropped is performed.

## Integrity and authorization

- JWT validation checks the current account status and role in the database. Inactive/deleted accounts and stale role claims cannot keep old privileges. A role change requires authentication refresh. This adds one small account lookup per token authentication.
- Program owners must be active Coordinators. Admin-created programs are not incorrectly owned by the Admin as a Coordinator.
- Permanent-delete capability and commands share dependency predicates, covering enrollment/transfer history, sessions, assignments, legacy/library materials, assessments and question banks where applicable. Blocking dependencies produce a business conflict, not an unhandled FK error.
- Duplication copies both legacy and library-attached class resources, deduplicates shared source references and creates independent copied files/attachments. Student access supports legacy class-bound resources without exposing private library resources.
- Mentor readiness checks the account's current role/status, not just a non-null MentorId. Dated non-cancelled sessions count as a timetable even without a recurring template. Invalid/missing class or parent dates surface in the period attention queue.

## Enrollment preview

`GET /api/student-imports/{id}/enrollment-preview?classId=...` uses the same candidate planner as enrollment: eligible created/existing Student accounts, deduplicated, excluding current active membership in the destination. Preview reports candidates, already enrolled, to add, occupancy, capacity and a version signature.

The UI sends `expectedPreviewVersion`. The command recalculates the plan under the existing enrollment lock and rejects stale confirmation. The optional request field preserves old API-client compatibility; server-side capacity and eligibility checks always apply. Account activation is separate from enrollment eligibility; inactive imported Student accounts are not silently omitted.

## Read models and UX

- Overview total Program count is independent of its three-item preview. Its frontend requests `includeLegacyAnalytics=false`; the default remains compatible with older API consumers.
- Program inspector returns at most five Course previews and three readiness previews, with full-scope totals/next-session data and links to complete directories. `coursesCount` must be used instead of preview length for totals and mutation options.
- Placement overview filters, aggregates and pages in SQL. Latest-attempt ordering is deterministic. Npgsql query translation is tested without connecting to a database.
- Large assessment directories and Course/Class selectors use server pagination/search; preselected objects are retained when off-page. Existing all-page Program lookup is reused where appropriate.
- Enrollment queries use Coordinator cache keys. Course metadata correction is available on closed courses, while proficiency-level/delivery changes stay locked.
- Coordinator dropdown retains the existing visual design with portal positioning, keyboard navigation, typeahead, Escape/focus return and outside-click handling.

## Verification and rollout

Run Release backend unit tests, frontend typecheck/lint/build and focused Program/Course/Class/schedule/Action Center/import browser scripts. Browser tests use synthetic HTTP responses; they are not a live PostgreSQL concurrency or deployment certification. SQL-shape tests validate provider translation, not production execution plans.

No existing records are backfilled, reclassified, cancelled or deleted by this change. Restart the backend and frontend to load the new API/UI. Before deployment, smoke-test current login/role refresh, a legacy undated program, boundary-date class creation, timetable replacement, completion/archive with future sessions, and mixed new/existing batch enrollment against a disposable database.

Deferred scope remains H5/H6/H8, the broad H9 concurrency redesign and low-priority dead-code removal. Global frontend quality-audit findings in unrelated Student modules must be tracked separately, not suppressed by this change.

Develop merge verification: 1,887 backend unit tests passed. Program, Course, Class workspace, timetable, Action Center, academic-content, resource-access and student-transfer regressions passed. The full import audit now passes, including submitter/review columns, class-context links, preview-version confirmation, return filters and Hope School history at a 390px viewport. The import list uses a constrained single-column grid so its wide table scrolls inside the page instead of expanding the document. Browser fixtures now support the notification hub reconnect callback; pagination checks follow the new ten-row default or explicitly request twenty rows when testing a twenty-row boundary. These synthetic checks do not replace the disposable-database rollout checks above; unrelated global Student quality findings remain separate.
