# Attendance confirmation — implementation and rollout

## Accepted behavior

- A teacher's explicit decision records Present or Absent. Ending a session, completing
  teaching, closing the edit window, or restarting a worker never creates an absence.
- Missing decisions are derived from the eligible session roster, not pre-created rows.
- `NeedsReview` rows remain pending. Only `Confirmed` manual decisions contribute to
  outcomes or absence-limit warnings. Invalidating an incorrect decision retains its
  stored result/audit and returns the effective result to unrecorded.
- Mentor editing still runs from the scheduled start to the next Vietnam-local midnight.
  Coordinator/Hope Rep permissions are unchanged. Admin may correct outside the window
  or invalidate with a reason. A correction/review needs a reason and a current version.
- Analytics use ended, non-cancelled sessions; the live roster can show the current
  session. The existing dropped-vs-transferred roster rule is shared across analytics.

## Data and API

`attendance_records` retains the unique session/student key and adds confirmation state,
recording source, and the latest correction reason. No default attendance outcome exists.
API reads return nullable effective `status`, `recordingState`, metadata and edit limits.
Session pages include whole-session confirmation totals independent of pagination.
`unrecorded` includes pending verification; `needsReviewRecords` is a subset, never an
additional denominator. Attendance = confirmed present/late divided by confirmed results;
coverage = confirmed results divided by eligible opportunities. A zero denominator is
no data. Historical Late/Excused continue the pre-existing analytics formula, separately
from the current Present/Absent write contract; no new excused-absence policy is implied.

## Migration and rollout

1. Inventory pending/confirmed counts per class and preserve a database backup.
2. Stop old API/worker instances before applying `20261101030000_RequireManualAttendanceConfirmation`.
3. Migration retains all outcomes. Complete manual attribution (`recorded_by` and
   `recorded_at`) becomes Confirmed/Manual. Others remain NeedsReview/LegacyUnknown;
   a missing actor is NOT proof of automatic origin. Pre-migration metadata/version
   for unverified rows is appended to `audit_logs` before any UPDATE trigger runs.
4. Deploy matching backend and frontend; do not run an old auto-finalizer against the
   upgraded application. Other background jobs are unchanged.
5. Reconcile legacy records against class evidence. Record a verified decision or use
   the Admin-only POST `/api/attendance/sessions/{sessionId}/students/{studentId}/void`
   with `reason` and `expectedUpdatedAt`. No hard deletion or fabricated attribution.
6. Compare class summary, Monitoring, evidence and new report exports. Old exported
   artifacts remain historical snapshots; new reports use `monitoring-v4`.

The migration deliberately refuses schema downgrade that discards verification state.
Use a corrective forward migration or a verified backup when rolling back deployment.
This development change does not automatically restart a shared host or apply a schema
change to an existing database. Unit tests use mocks/metadata only; optional acceptance
tools must target an isolated test database.

## Verification

Run attendance, monitoring learning/evidence/report and class-enrollment tests; inspect
PostgreSQL translation and migration SQL without connecting to a shared database.
Run frontend typecheck, i18n and attendance confirmation unit tests. Check explicit
absence, correction reason/conflict, unverified legacy records, partial/empty rosters,
pagination totals, Vietnam midnight, student read-only view and English/Vietnamese copy.
