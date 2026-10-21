# Academic delivery lifecycle

Coordinator decisions confirmed on 2026-10-06. Existing workspace routes and domain enums are unchanged.

## Archive and completion

- Archive Program/Course/Class rejects ongoing or future non-cancelled sessions. A session is open until its Vietnam-local end time. No sessions are cancelled automatically.
- Existing active-enrollment and operational-child archive restrictions remain.
- Program completion rejects Upcoming/InProgress classes, active enrollments, and ongoing/future non-cancelled sessions. Child records are never transitioned automatically.
- Completed/Archived programs cannot receive new courses/classes/sessions or bulk delivery changes. Their structures remain available as duplication sources into open parents.
- Archived courses must be restored before receiving classes. Restore rejects a closed parent program and rechecks recurring reservations.

## When delivery starts

Delivery has started when any of these is true:

- Class status is InProgress or Completed.
- A non-cancelled session has reached its Vietnam-local start time, including exactly the start time.
- A session is Done, or attendance history exists (including on a cancelled session).

The planned class StartDate alone does not establish delivery history. Cancelled sessions without attendance do not start delivery.

After this boundary, bulk generate/rebuild and class-level mentor changes are rejected. Individual upcoming sessions can still be added, rescheduled, cancelled, or assigned a substitute mentor while the parent hierarchy is open. A session mentor change does not change the class mentor or other sessions. Existing session-version checks and overlap protection remain.

Rebuild before delivery retains its existing transactional cancellation/replacement behavior; it does not physically delete old sessions.

## Mentor time reservations

- Recurring configuration reserves mentor time only for an Active Program, Active Course, Upcoming/InProgress Class, assigned mentor, delivery dates, and structured schedule slots.
- Draft recurring configuration is preparation, not a reservation. Dated non-cancelled sessions still reserve their actual session mentor's time regardless of parent status.
- Available-mentor reads and Class writes share one conflict checker. Individual session scheduling also checks active recurring reservations.
- Activating a Program checks both prepared sibling classes and external mentor reservations/sessions before saving. A conflict leaves the program unchanged.
- Copying a schedule into an unassigned template does not reserve a mentor.

## API and UI

Class Detail returns parent statuses, `hasDeliveryStarted`, `canReassignMentor`, `canGenerateSessions`, and `canRebuildSessions`. UI uses these backend flags and explains locked bulk actions. API handlers independently enforce the same rules, including for direct requests or stale browser state. Archive conflicts are displayed inside confirmation dialogs.

No schema migration or new endpoint is required.

## Verification

- Backend: full xUnit suite plus lifecycle, Vietnam-time boundary, reservation, activation, parent-closure, and individual-session mentor tests.
- Frontend: typecheck, lint, production build; `npm run test:coordinator -- --academic-only` exercises mocked HTTP flows through real React pages.
- Browser fixtures verify UX, not database transactions. Live PostgreSQL contention/concurrency testing is a separate acceptance check; recurring reservation validation remains application-level.
