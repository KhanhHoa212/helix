# Coordinator navigation migration

Implementation checkpoint: 2026-09-23. The application targets desktop/laptop web;
this migration does not add phone-specific navigation, sheets or workflows.

## Responsibilities

- Overview: preserve the chosen Dashboard presentation. Its live-data integration
  is separate work; the current hardcoded summaries are not authoritative data.
- Programs, Courses, Classes: cross-program searchable directories.
- Program workspace: program identity, operational summary and ONE paginated
  directory of direct child courses. Do not expand operational class tables here.
- Course workspace: course identity, setup summary, bounded upcoming activity and
  ONE paginated directory of direct child classes.
- Class workspace: Overview / Sessions / Schedule / Mentor remain distinct tasks.
- Sessions: the global time-oriented view, complementary to Class Sessions.
- Recurring schedule is Class configuration, not a separate hierarchy entity.

## Implemented in this checkpoint

- Remove Academic Structure and unavailable Enrollment from Coordinator primary
  navigation. Their old URLs remain accessible for compatibility.
- Disable the Coordinator global-search control until it has a real search
  implementation. Entity directories retain their existing search.
- Program row name and Open Program action lead to the same Program workspace.
- Replace the explorer route with a compatibility resolver. Resolve the deepest
  selected entity through the existing API, validate supplied ancestors, and show
  loading/error/retry states for invalid or unavailable selections.
- Merge Program Overview/Courses and Course Overview/Classes. Fetch children from
  the existing paginated list APIs, not bounded previews in detail DTOs.
- Preserve page/pageSize in the workspace URL. Legacy child-tab URLs redirect to
  the canonical workspace and child-section anchor, preserving query parameters.
- Entity-name links remember their directory/parent origin for a Back link.
  Breadcrumbs continue to express structural ancestry, not browsing history.
- Program readiness links open the relevant Mentor/Schedule sub-workspace.
  The all-classes link no longer claims to be an issue-filtered list.
- Program, Course and Class create/edit actions now open reusable dialogs inside
  the current workspace. Successful mutations invalidate affected entity and
  ancestor aggregates without routing through a global directory.
- The three global directories use the same reusable editors. Legacy `create`,
  `edit` and `returnTo` query parameters remain supported on the Programs and
  Courses directories without retaining a second form implementation inside the
  page components. The Classes workspace does not read `create`/`edit`; class
  create/edit open from the Course inspector and the class workspace.
- Directory empty states keep one primary create action instead of duplicating
  the page-header action. Placeholder Program taxonomy labels that were not backed
  by the API/domain have been removed.

## Compatibility

| Legacy URL | Destination |
| --- | --- |
| `/coordinator/programs/:id/courses` | `/coordinator/programs/:id#courses` |
| `/coordinator/courses/:id/classes` | `/coordinator/courses/:id#classes` |
| `/coordinator/structure?classId=...` | validated Class workspace |
| `/coordinator/structure?courseId=...` | validated Course workspace |
| `/coordinator/structure?programId=...` | validated Program workspace |
| `/coordinator/structure` | Programs directory |

The old explorer page and prototype-only components were removed after the
compatibility resolver replaced them. They are not part of the supported
navigation architecture or production bundle.

## Multi-role Academic Workspace Reuse (Admin & Coordinator)

In 2026-11, the academic workspace was generalized for multi-role reuse between Coordinator (`/coordinator/*`) and Administrator (`/admin/academic/*`):
- `AcademicRoutesContext`: Encapsulates dynamic base path resolution (`/coordinator` or `/admin/academic`) using `useAcademicRoutes()`.
- Shared Page & Component hierarchy: `ProgramsPage`, `CoursesPage`, `ClassesPage`, `EnrollmentPage`, and inspectors render seamlessly under both base routes without duplicating code.
- Legacy Admin route compatibility: `/admin/classes/:classId` transparently redirects to `/admin/academic/classes/:classId/students`.

## Remaining migration work

- Share Session action behavior between Class Sessions and the global timetable;
  preserve existing authorization, concurrency and scheduling business rules.
- Preserve return context across every sub-workspace action/sibling switch, beyond
  the primary entity-name navigation links implemented here.
- Deep-link an individual session and improve global session ancestor visibility.
- Remove the 100-option assumption from sibling switchers if scale requires it.
- Add real issue-filter contracts and Dashboard read models only as scoped tasks.

## Validation

Use existing typecheck, build, quality and route checks. The targeted browser audit
is `node frontend/scripts/coordinator-navigation-audit.mjs` (or run from frontend as
`node scripts/coordinator-navigation-audit.mjs`). It uses mocked API responses and
Chrome, tests canonical/legacy navigation, pagination, return context, empty/error
states and web viewports 1280/1366/1920. It does not write business data.
