# Coordinator Monitoring — P1 live read models

Implemented 4 October 2026. P0 introduced Overview / Monitoring separation;
P1 replaces operational and learning fixtures with Coordinator-only read models.
The legacy `/coordinator/dashboard-preview` remains an explicitly labelled design
preview. No migration, new dependency, learning-data mutation, or risk model is added.

## API and scopes

All endpoints below require an active Coordinator. Controllers dispatch CQRS queries;
handlers project through `IApplicationDbContext`, using `AsNoTracking` and cancellation.
They never call the Mentor-only attendance, submission, or grading write APIs.

| GET `/api/coordinatordashboard/...` | Content | Scope |
| --- | --- | --- |
| `operations` | Current class/capacity/setup totals, paged class directory, top 5 mentor teaching load | Upcoming/InProgress Class + Active Course + Active Program. Draft preparations separately counted, not urgent issues. |
| `learning` | Weekly attendance and due-work outcomes, paged class comparisons, current grading queues | All lifecycle statuses with actual opportunities in the selected period; Completed/Archived history is not discarded. |
| `students` | Paged student × class evidence, recorded absence/missing work counts | Same learning period; sorted by recorded absences, missing work, name, student ID, class ID. No risk classification. |

Parameters: optional positive `ProgramId`, `CourseId`; `Weeks=4|8`; `PageNumber>0`,
`PageSize=1..100`. Pagination has deterministic ordering and an overflow-safe page
limit. Period starts on Vietnam-local Monday, includes 4/8 calendar weeks up to now,
and ends in a partial current week. Operations is a current snapshot, not a historical
enrollment trend; its session status counts are lifetime counts for that current cohort.

Overview's operational class, assigned mentor, enrollment-seat and weekly session
totals now use the same Active-parent cohort. The setup total includes Active/Draft
preparation, with Draft separated in the existing Preparation widget.

## Confirmed metric rules (B1–B6)

- **People vs seats:** distinct StudentId in active operational enrollments vs count
  of those enrollment rows. Never calculate unique students by adding class counts.
- **Attendance:** only ended non-cancelled sessions. Expected opportunities use the
  retained enrollment interval at session start (Vietnam UTC+07). Existing records
  also preserve historical evidence after re-enrollment. A record is known only when
  both RecordedAt and RecordedBy exist. Present + Late / all known statuses is the
  attendance rate; known / (known + unrecorded) is recording coverage. Unknown is
  neither absence nor zero-percent attendance. Empty denominators remain unknown.
- **Assignment opportunities:** currently Published/PastDue/Closed assignments whose
  deadlines fall in the period and have been reached. Distinct student × assignment,
  enrolled at the deadline: `EnrolledAt <= Deadline < UnenrolledAt` (open interval when
  still Active). A student joining **after** the deadline is excluded, never missing.
  Draft assignments and withdrawn/NotSubmitted responses do not count as submissions.
- **Latest work:** latest valid submitted attempt, with deterministic ID tie-break.
  Only current grades count. Missing / awaiting grade / unreleased / returned form
  mutually exclusive opportunity states. Rates use summed counts, not averaged rates.
- **Current grading queue:** all dates in the selected Program/Course scope, independent
  of the chart period. Deadline must have passed, no newer attempt can exist (matching
  the grading handler), and a valid submission must exist. Awaiting current grade and
  current graded-but-not-Returned are separate. No invented overdue SLA or load limit.
- **Support:** recorded evidence is live. Risk tiers, support classifications and Class
  Health scores remain fictional fixtures behind an explicitly Sample-labelled section.
  No outreach, support case, availability estimate, or intervention is persisted.

## Historical limitations

Enrollment stores EnrolledAt / UnenrolledAt, but re-enrollment overwrites the interval.
No read query can recover deleted intervals. Recorded attendance survives via stored
records; missing assignment opportunities before the overwritten interval cannot be
reconstructed. The UI and API disclose this limitation rather than treating all current
students as eligible for all old work. Accurate immutable historical analytics would
require a separately agreed enrollment/publication history design.

Assignment has no PublishedAt/history field. Charts reflect **current outcomes** grouped
by session date / assignment deadline, not "what was known on that historical day".
No fake deltas, prior-snapshot risk trend, or health score is inferred. Stored Upcoming
session status does not guarantee a future date; Operations labels this explicitly.

## Frontend behavior

- Preserve HELIX palette, desktop/laptop layout, existing Recharts and Base UI drawer.
- Fetch only the active Monitoring tab. Live filters use URL `programId`, `courseId`,
  `weeks`; changing parent/period/page size resets page, parent also resets Course.
- Existing paged/searchable Program/Course endpoints provide filter choices. Options
  are not silently truncated to the first 100 records. Sample filters remain separate.
- Class, Course and Program links reuse `AcademicEntityLink`; the existing workspace
  back-link returns to the same Monitoring scope. Student links go to an existing class
  roster, not a nonexistent Coordinator student-detail or Mentor grading workspace.
- Live evidence drawer is read-only, labelled Live, supports Escape and focus return.
  Sample identifiers never reach API requests. Failures never fall back to fixtures or
  present cached results as a successful refresh. Loading, error/retry and empty states
  are explicit. Charts include count-table alternatives and no invented null-to-zero rate.

## Verification

Backend behavior tests cover late joins/deadline boundary, exits, repeated enrollments,
attempts, withdrawn responses, current vs historical grades, current backlog outside
the chart period, unknown/missing attendance rows, Vietnam session-start eligibility,
cancelled/future sessions, completed-class history, filters, pagination and role guards.

Frontend checks: typecheck, lint, build, quality/routes, numeric/scope Node tests,
Coordinator workflow audit, Dashboard browser audit at 1366/1440. Browser transports are
synthetic; fixture values are not production fallback data. PostgreSQL provider SQL
translation is checked offline, without connecting to a database. This does not establish
real-database execution-plan performance or an authenticated API integration result.

Restart/redeploy the API together with the frontend to expose the three new endpoints.
Profile the period-bounded aggregate queries against representative data before broad
production rollout; add indexes/read-model optimization only if measurement warrants it.
