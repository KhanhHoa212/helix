# Class timetable lifecycle

Approved workflow, October 2026. This is a narrowly scoped exception to the general
business-data soft-delete convention: only unused setup sessions can be physically
replaced. There is no new Draft session status or schedule publication workflow.

## Before delivery

- Generate uses the saved period and structured weekly slots, and requires no
  non-cancelled timetable. It does not append a second recurring plan.
- Rebuild reviews a proposed period and weekly pattern, then saves configuration,
  deletes eligible Upcoming sessions and creates their replacements in the existing
  locked transaction. A failure rolls back the whole transaction.
- Existing Cancelled rows are retained, including legacy rebuild cancellations.
  Their origin cannot be reliably inferred, so there is no automatic cleanup.
- Any attendance in the class, or assignments (including Draft), material links,
  titles, notes, recordings or individual instructor overrides on replaced sessions
  blocks replacement. Class-level resources and enrollments are not removed.
- Notes are conservatively protected even if originally entered during generation:
  there is no provenance distinguishing template notes from mentor preparation.
- All clean Upcoming sessions are in scope, including individually added ones.
  The confirmation explicitly discloses this and that old session URLs will expire.
- Identical plans do not write or recreate sessions. Configuration-only changes
  that preserve occurrences also preserve session IDs.

## Once delivery starts

Delivery is considered started at the first non-cancelled session's Vietnam-local
start time, or when the class is InProgress/Completed, a session is Done, or
attendance exists. A date-only Class.StartDate is not the start-of-teaching clock.

- Bulk generation/rebuild, class mentor reassignment, weekly-template and start-date
  changes are locked. The class cannot be moved back from a started status to Upcoming.
- EndDate can be extended, but not cleared/shortened. Session dates must remain
  inside the class period, so extend the end date before adding a makeup session.
- Individual future sessions may be added/rescheduled or assigned a substitute
  instructor. Rescheduling keeps their IDs and linked academic content; assignment
  deadlines are not automatically shifted.
- Ordinary rescheduling/cancellation is prohibited once that session has started,
  or if attendance/recording evidence exists. Upcoming status alone is insufficient.
- Explicit cancellation retains the session and its links. A cancellation reason,
  actor and timestamp are retained through the existing append-only audit pipeline.

## API and concurrency

- GET `/api/classes/{id}/schedule-preview` reviews the saved configuration.
- POST to the same path previews `{ schedule: { startDate, endDate, slots },
  meetingLink, notes }` without writes.
- POST `/api/classes/{id}/rebuild-sessions` accepts that proposal together with
  `expectedClassUpdatedAt` and `expectedSessionsVersion` from preview.
- The result is `{ deletedSessionsCount, createdSessionsCount }`, not a cancelled
  count. Preview reports no-op and ID-preserving configuration changes separately.
- Parent/class/session locks and authoritative rechecks protect application writes;
  linked-content inserts reject deleted or cancelled target sessions after waiting
  for replacement. Rebuild audit metadata commits in the same transaction.
- Cancellation endpoints require a nonblank reason (maximum 500 characters).

Pre-start sessions are not guaranteed private: enrolled students may already see
them. No new publication lock or automated learner notification is implied here.

Verification includes mocked backend unit tests and browser tests with synthetic API
responses. These do not substitute for PostgreSQL concurrency/rollback validation.
