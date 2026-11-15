# Teaching workspace workflows

Apply the new EF migrations before running this API version. They add material
lifecycle/version fields, session material placement, assignment publication
schedules and the `attendance_exports` table. They do not repair or reset existing
assignments, attendance, submissions or grades.

## Scheduled publication

Mentors use the draft assignment's **Schedule publication** action. Questions must
already be approved. The UI interprets the chosen time in Vietnam time; the API
stores an ISO UTC instant and requires the assignment's `ExpectedUpdatedAt`.

`PUT /api/assignments/{id}/schedule` accepts `publishAt` (explicit `null` cancels)
and `expectedUpdatedAt`. Publication remains Draft until the worker publishes it.
The schedule covers the selected content revision, including question/audio
references and attachments. After editing, the mentor must schedule again.

The worker locks the assignment and its mentor/class/session facts, rechecks
authorization, readiness, revision and deadline, then saves publication and student
notifications together. A changed prerequisite stops the schedule and leaves the
draft available for review. The worker never approves questions on its own.

## Attendance history and exports

History is reached from a class's attendance overview. The class-specific URL is
`/mentor/classes/{id}/attendance-history`; an optional `studentId` narrows the list.
It lists saved records for non-cancelled sessions. Unrecorded attendance is not
converted to Absent by the history query.

`POST /api/attendance/classes/{id}/exports` accepts the date/student/name filters,
`language` (`en`/`vi`) and a UUID `requestKey`. Retrying the same key/filter request
returns the existing job; changing filters requires a new key. Export ranges are
limited to one year, with at most five unfinished exports per requester.

The durable lifecycle is Queued → Processing → Ready or Failed. The worker saves a
unique output key before upload, fences competing/abandoned claims, and queues
cleanup for failed outputs. CSV generation streams database rows and stops above
100,000 rows or 10 MB; it never silently truncates. Spreadsheet formula prefixes
are escaped. Ready files expire after 24 hours, with durable deletion queued.

`GET /api/attendance/exports/{id}` returns status and filters, never a storage key.
`GET /api/attendance/exports/{id}/download` checks the requester, their current
class access and expiry before signing an attachment URL. The UI retains
`exportId` in the class history URL so reloads and ready notifications can reopen
the job.

Both new workers follow the existing `BackgroundJobs:Enabled` switch (enabled by
default). Disabling background jobs leaves new work queued.

## Statistics and language

The grading queue's statistics use the latest attempt per student and current
grades only. Former students with submitted work remain included; missing counts
cover active class members. No grades produces null score aggregates, not zero.
The ten score bands are percentages of the assignment's own maximum score.

Student assignment pages support EN/VI, including persisted save/error messages.
Authored questions, options, class names, instructions and feedback stay intact;
translation never changes answer IDs, status/filter values or stored responses.

## Local review sessions

Set `BackgroundJobs__Enabled=false` and `Database__InitializeOnStartup=false`
when running a Development API against existing data for manual review. The latter
only controls Development migration/seeding at startup; it defaults to true.
Attendance changes still use the real API and normal authorization/time rules.

## Attendance sheet saving

The session roster uses one shared list. Present/Absent and note edits stay local
across roster pages until the mentor saves the complete sheet. Selecting a status
never writes an individual record. Saved rows can be edited directly while the
existing attendance window permits it; there is no separate bulk-edit mode.

`PUT /api/attendance/sessions/{id}/sheet` validates the entire roster and row
versions, then commits all marks in one transaction. A stale, locked or missing
row rejects the whole sheet. Failed saves preserve the UI draft. The completed
label is reconstructed from the shared mentor-recorded timestamp, uses Vietnam
time, and is not shown for automatic absence records.

Attendance editing closes through `AttendanceWindow` at Vietnam-local midnight;
finalization fills missing absences without locking records early. The persisted
`attendance_records.is_locked` is a separate override honored when present; no
current workflow sets it. The DTO `isLocked` combines that flag with the session
window/cancellation rules for the requesting role. Removing the column or adding
a manual locking workflow would be a separate business-rule/schema change.
