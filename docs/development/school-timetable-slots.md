# School-wide timetable slots

Coordinator → Weekly timetable → **Configure slots** defines the ordered daily
slot catalog. Each slot has its own start/end times, so duration need not be uniform.
Class weekly plans choose a weekday and one catalog slot. Individual session creation
and rescheduling use the same selector. Only Coordinator can change the catalog;
Mentor, Student and Admin can read it.

`GET/PUT /api/timetable/configuration` uses a singleton configuration with an opaque
version. PUT requires the version originally loaded by the editor (null for initial
creation). Invalid order, duplicate start times, fractional minutes and stale versions
are rejected. Periods may overlap, but each must have a unique start time. Coordinators
can edit, add and remove periods; saving sorts them and numbers them from Slot 1.
Shared/exclusive transaction-scoped PostgreSQL advisory locks serialize catalog edits
with class/session scheduling; configured hours are checked again server-side.

Migration `20261026152936_AddSchoolTimetableConfiguration` adds only the configuration
table. It does not seed arbitrary hours or rewrite existing plans, sessions or attendance.
Before the first catalog is saved, GET supplies school-wide defaults from existing
non-cancelled sessions and active class plans, grouping identical starts with the latest
end time. A school without schedules starts with eight two-hour periods from 07:00 to
23:00. Reading defaults does not write them. Legacy API callers retain their previous
scheduling behavior until the first explicit save. After configuration,
create/update class plans, session creation/rescheduling, preview, generation and rebuild
must use exact start/end pairs from the catalog. Dated sessions retain saved times.
Configuration changes do not move dated sessions or rewrite saved plans. Old plans must
be adjusted before generating against changed hours. Clients refresh shared configuration
on focus and every 30 seconds, preserving unsaved editor state and its original version.

The weekly axis contains one row per configured start. Existing sessions map to their
exact start, or the latest period containing their start; cards retain actual times.
Sessions outside all periods appear separately, without extra “Saved time” rows.
Narrow screens use daily cards. Cancelled sessions remain excluded. The old
invented room names, attendance-by-ID logic and sample exam timetable were removed.
Class/session details remain accessible through their respective workspaces.

Opening a Mentor class or a timetable card defaults to **Overview**. Valid explicit
tab links (Exercises, Attendance, Materials) retain their destination; an invalid tab
falls back to Overview. Switching classes resets the slot filter/page and opens Overview.
Switching slots retains the tab deliberately selected by the user. Header and sidebar
slot numbers use the API class-session ordinal, including filtered and deep-linked slots.
Mentor class lists use the server-authorized scope so individual session assignments
remain accessible. Grading retains its existing class-mentor scope.

Overview editing captures the version when editing starts, preserves edits on conflict,
and disables fields while saving. Refreshing data cannot silently upgrade the pending
mutation's version. The shared session header contains the single Join Classroom action.

Long configuration forms use the shared Modal's bounded flex layout: fixed header and
footer, one scrollable body, and a non-scrolling backdrop. Document scroll is restored
after the final dialog closes. Nested dialogs handle Escape/focus only in the top layer;
busy dialogs retain their close guard. Login and the custom exercise preview use the
same viewport limit. `npm run test:modal-scroll` verifies wheel boundaries, backdrop
scroll, focus, nested close order and custom preview on mobile/desktop without live writes.

Coordinators can assign from empty or occupied cells and choose **Assign another class**
in session details. The form allows another class even with active timetable filters.
Successful assignment outside those filters clears them; changing the date to another
week opens that week. API checks and the database trigger reject overlapping sessions
for the same class or assigned mentor. Different classes with different mentors may
share a period. Valid HTTP(S) meeting links show the green **Online** indicator.

Cards and the session list label **Slot N** using `ClassSessionNumber`: the session's
chronological position among all non-cancelled sessions of its own class, ordered by
date, start time and ID. This is independent of the daily time-slot catalog and remains
correct when filtering by week, mentor, status or page. The API supplies the same number
to the class workspace and session detail; cancelled history has no active slot number.

## Verification

- `dotnet test backend/Helix.slnx`: handler/validator tests and existing backend suite.
- With Vite on port 5173, `npm run test:timetable`: pure model tests, routed browser
  fixtures at 375–1920px, long names, editor containment, defaults, add/remove/sort/save,
  stale-edit retention, empty/occupied assignment, resource conflicts and cancelled
  filtering for all three portal roles.
- `node scripts/session-workflow.browser.mjs`: correct session navigation and scoped
  student quiz/file submissions at six widths.
- `npm run test:teaching-workspace`: Overview defaults, explicit tab links, class switch,
  filtered/deep-linked ordinals, busy and concurrent edits, assigned-class scope,
  ten-slot paging, layout, unique actions and assignment workflows.
- `node scripts/class-schedule.browser.mjs`: saved-plan generation/replacement guards
  and configured-slot selection included in the replacement payload.
- `npm run typecheck`, scoped ESLint/Prettier, and `npm run build`.

Browser mutation checks use isolated HTTP fixtures. No sample catalog was saved to the
live database. Live checks are read-only: effective defaults, installed overlap guard
and independent SQL comparison of class-session numbers. The existing monitoring bundle
size warning is unrelated to this change.
