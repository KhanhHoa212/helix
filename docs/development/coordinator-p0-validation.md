# Coordinator usability P0

This phase fixes existing workflow defects, not the P1 navigation/visual redesign.
No domain lifecycle, mentor-conflict, session-generation or rebuild rules change.

## Navigation

- `/coordinator/classes/:id`: Overview.
- `/coordinator/classes/:id/setup`: Setup. Optional anchors `#period`, `#mentor`,
  `#schedule`, `#generate` target a specific setup section/action.
- `/coordinator/classes/:id/sessions`: dated session operations.
- `/coordinator/classes/:id/students`: roster.
- Existing `/mentor` and `/schedule` links remain supported and open the appropriate
  Setup section. There is no new standalone Mentor or Schedule page.
- Class directory filters (`search`, `programId`, `courseId`, `status`) and server
  pagination (`page`, `pageSize`) stay in the URL across class/tab selection.
- Class header remains visible: the shell contains the workspace, and section
  handoff scrolls inside it instead of moving identity underneath global navigation.
- Global Create Class loads searchable, paginated active Course options. Creation
  from Course keeps that parent fixed. Both open the newly created Class's Setup.

## Data semantics

- Next activity uses injected UTC time converted to Vietnam-local date/time.
  Only Upcoming sessions with a start at or after now are eligible. A past Upcoming
  record is **not** automatically completed, cancelled or deleted.
- `UpcomingSessionsCount` remains a persisted-status count (used by status filters
  and rebuild). The bounded `upcomingSessions` preview is time-aware.
- GET `/api/sessions?status=Upcoming&notStartedOnly=true` supports the Course
  activity preview without fetching/filtering an incomplete client page.
- GET `/api/coordinatordashboard` is a coordinator-only CQRS read model. It returns
  true aggregates, a Vietnam-local Monday–Sunday week, seven daily counts, three
  active Program previews, at most five Class setup issues, and the three largest
  enrollment groups plus an exact Other bucket. No entity or schema changes.
- Week counts exclude Cancelled sessions; include Done and Upcoming. Enrollment
  mix counts active **enrollment seats**, not distinct students. Program bars are
  capacity utilization, not learning progress. Attention counts distinct operational
  Classes missing mentor, dates or both structured slots and schedule text, not
  summed issue counts. This is a setup-gap summary, not a claim that sessions are
  generated or that delivery quality is good.
- Saving weekly slots does not synchronize dated sessions. Generate adds sessions;
  Rebuild cancels/replaces eligible Upcoming sessions under the existing backend rules.
- A legacy text schedule remains visible but must be reviewed as structured slots
  before the UI offers generation from saved settings.

## Regression checks

```text
dotnet test backend/Helix.slnx -c Release --no-restore
cd frontend
npm run typecheck
npm run lint
npm run build
npm run test:quality
npm run test:routes
npm run test:coordinator
npm run test:imports
```

Release avoids overwriting Debug DLLs when the developer's API server is running.
The Coordinator browser test uses synthetic HTTP fixtures and a real browser at
desktop/laptop widths (1440 and 1280);
it does not claim live PostgreSQL/API integration. It exercises create validation,
URL restoration, scoped pagination, mentor → schedule → generation, inline conflict
errors, failed roster/session/mentor loads, and dashboard action handoff.

The currently running API must be restarted by the developer to load the new
read model and `notStartedOnly` query option. P1 sidebar/directory/visual redesign,
AI matching and other roles' dashboard data remain outside this phase.

The broad `test:e2e` smoke audit is not green: its generic mock returns 404 for
individual entity/detail endpoints. It also flags
mobile overflow and unnamed controls on unrelated role screens. These are reported
separately; the desktop Coordinator fixture suite does not weaken those assertions
or claim to replace the full audit.

`test:imports` passes its desktop validation/retry, approval, batch enrollment/cache
refresh, rejection and concurrent-review checks, then fails the existing 390px
history-overflow assertion. The old approval button selector was updated to the
current label; no business assertions were removed. Mobile layout repair is not
included in this desktop/laptop phase.
