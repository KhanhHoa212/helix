# HELIX — Current Implementation State

> Verified against source code, manifests, EF configurations, and migrations on
> **2026-09-17**. This document records what exists now; product requirements remain in
> `AGENTS.md` and may intentionally be ahead of implementation.

> Student import approval sections were updated on **2026-09-29**. See the
> [workflow contract](../development/student-import-approval.md) for its exact scope.

## Repository map

```text
backend/
├── Helix.slnx
├── src/
│   ├── Helix.Domain
│   ├── Helix.Application
│   ├── Helix.Infrastructure
│   ├── Helix.Shared
│   └── Helix.API
└── tests/Helix.UnitTests

frontend/
├── src
├── scripts
└── package.json
```

The active solution contains five production projects and one xUnit test project. A
standalone database project and an active integration-test project do not exist. Ignore
generated `bin`, `obj`, `dist`, `artifacts`, and `node_modules` directories when
determining architecture.

## Backend request and dependency flow

```text
HTTP Controller
    ↓ IMediator.Send
Command / Query
    ↓ pipeline: exception → validation → audit → logging
Handler
    ↓ application contracts
EF Core / identity / R2 / SMTP implementations
    ↓
PostgreSQL and external services
```

- Controllers inherit `BaseApiController` and are generally thin.
- Application features are organized under
  `Helix.Application/Features/<Feature>/<Commands|Queries>/<UseCase>/`.
- Handlers query `IApplicationDbContext` directly. `BaseRepository<T>` and
  `IUnitOfWork` are present but unused by active handlers.
- Authorization combines controller roles/policies with handler-level ownership checks.
- The exception middleware returns `{ success, message, errors }`. Success endpoints
  usually return DTOs or `PagedResponse<T>` directly.
- JSON enum values use C# names such as `Upcoming`, while PostgreSQL stores converted
  lowercase/snake_case values such as `upcoming` and `in_progress`.

## Active backend features

| Feature | Current server capability |
|---|---|
| Auth | Credential login, Google login, refresh rotation, logout |
| Users | Paged list/detail, create, edit, role and status changes |
| Student imports | Representative `.xlsx` preview/submit/history; Coordinator/Admin approve or reject whole batches; approval creates pending Student accounts |
| Audit | Admin-only paged audit-log query; writes through `AuditBehavior` |
| Programs | Paged list/detail, create, update, archive |
| Courses | Paged list/detail, create, update, archive |
| Classes | Paged list/detail, create/update/archive, assign/remove mentor, generate sessions |
| Sessions | Paged list/detail/options, create, schedule/teaching updates, cancel/complete |
| Attendance | Paged session attendance and record/update |
| Files | Upload to R2 and signed access URL |
| Materials | Create/list/access/delete and attach/detach from sessions |
| Assignments | Create/list/options/update/status, reopen, attachments |
| Submissions | Submit/withdraw/list/detail and file access |
| Grades | Grade/revise, return, history |
| Student profile | Get/update current student's learning profile |
| Lookups/skills | Learning profile options and skill-area list |
| Enrollments | Placeholder `GET` returning a text message |
| Notifications | Placeholder `GET` returning a text message |

Password reset/activation, failed-login lockout, and Admin direct `.xlsx` import are
also implemented. CSV import, official enrollment approval, placement tests, AI
matching/grading, risk snapshots, class health, and reporting remain separate work.

## Database model

The current EF model contains 22 mapped tables:

| Group | Tables |
|---|---|
| Identity | `users`, `learning_profiles`, `refresh_tokens` |
| Academic | `programs`, `courses`, `classes`, `sessions` |
| Enrollment | `enrollments`, `attendance_records` |
| Learning content | `skill_areas`, `materials`, `session_materials` |
| Assessment | `assignments`, `assignment_attachments`, `submissions`, `submission_files`, `grades`, `grade_comments` |
| Operations | `notifications`, `audit_logs` |
| Student intake | `import_batches`, `import_batch_rows` |

Important implemented constraints:

- `users.email`, `users.google_id`, and `skill_areas.name` are unique.
- `attendance_records` is unique by `(session_id, student_id)`.
- submissions are unique by attempt and use a separate optional idempotency key.
- a filtered unique index permits only one `grades.is_current = true` per submission.
- assignment submission files are configured between 1 and 5 per assignment.
- session material uses `(session_id, material_id)` as a composite key.
- a PostgreSQL trigger takes advisory locks and rejects overlapping active sessions for
  the same class or mentor.
- learning-profile schedule/skills/device values use JSONB. Class schedule slots are
  serialized into a text column.
- import batches have submitter/request-key uniqueness and optimistic review
  concurrency; pending email reservations are unique across batches. Approval saves
  accounts, row links, reservation releases, and the decision atomically.

Model exceptions that older documentation described incorrectly:

- Not every entity inherits `BaseEntity`.
- Most primary keys are `long`, but `SkillArea.Id` is `int`; `SessionMaterial` has no
  single identity key.
- Most schema names are snake_case, but existing `learning_profiles` properties were
  migrated with EF's PascalCase column names.
- There is no global soft-delete mechanism. Archive/status transitions cover several
  aggregates, while material and child-file/link deletion currently uses `Remove`.

## Frontend structure

```text
frontend/src/
├── app/App.tsx                  # Query/Auth providers, lazy imports, all Routes
├── components/
│   ├── common/                  # Async states, pagination, dialogs, navigation helpers
│   └── ui/index.tsx             # Shared design-system primitives
├── features/
│   ├── admin/                   # Role pages + users/audit API
│   ├── coordinator/             # Role pages + program/course/class API
│   ├── mentor/                  # Role pages consuming domain APIs
│   ├── student/                 # Role pages + learning-profile API
│   ├── hope-school/             # Import, history, detail, and dashboard
│   ├── auth/                    # Context, guard, login page, API, types
│   └── {assignments,attendance,grades,lookups,materials,
│        notifications,sessions,student-imports,submissions}/  # Domain APIs/types
├── layouts/                     # AppShell and AuthLayout
├── pages/shared/                # Public/global pages not owned by one role
├── shared/
│   ├── api/                     # client.ts and apiError.ts
│   ├── constants/               # pagination
│   ├── hooks/                   # useApiResource
│   ├── types/                   # generic API types
│   └── utils/                   # cn
├── index.css                    # Tailwind layers and CSS design tokens
└── main.tsx                     # BrowserRouter, Google provider, Toaster
```

Frontend behavior and conventions:

- Role/workspace features own routed pages; domain features expose reusable API/types.
- Routes currently live in `App.tsx`, not a separate `routes.tsx`.
- The shared Axios singleton is `shared/api/client.ts`, not `axiosInstance.ts`.
- Access tokens remain in memory; refresh tokens are cookie-managed. One refresh promise
  prevents parallel refresh storms and each failed request is retried once.
- `useApiResource` is a common query wrapper. Both direct async calls with explicit
  query invalidation and TanStack `useMutation` are used (including import workflows).
- Forms include controlled state; React Hook Form, Zod, and resolvers are installed.
- Tailwind classes are primary. `index.css` defines tokens/base rules; limited inline
  styles are used for runtime values.
- Shared `Pagination` supports page sizes 10, 20, 50, and 100; the default is 20.

## Frontend capability status

Live API-backed areas include authentication, admin users/audit, coordinator academic
structure and sessions, mentor teaching workflows, and student learning-profile,
session, assignment/submission, and grade workflows. Representative student import
and Coordinator/Admin batch review are also backed by real API endpoints.

The UI intentionally renders unavailable states for capabilities without server support,
including enrollment management, notifications, profile editing, system
configuration, student enrolled-course view, AI practice, assessments, payments, and
meeting workspace. These states must not be replaced with mock success data.

## Known requirement gaps

These are current code facts, not replacement requirements:

| BR-01 lockout | Implemented: 5 consecutive failed logins lock account for 30 minutes |
| BR-02/03 reset/activation | Implemented: activation links (72h) and password reset flow (15-min token, single-use, anti-enumeration) |
| BR-16 24-hour attendance grace | Mentor updates are limited to the Vietnam-local session date |
| BR-19/20 late submission and penalty | Validator and DB require late submission off and penalty zero |
| BR-30–38 risk/class health | No model, job, API, or UI implementation |
| BR-42 no hard-delete business data | Material deletion currently removes DB row and R2 object |

When a task touches one of these rows, confirm intended business behavior instead of
assuming the current implementation or the target rule should silently win.

## Validation commands

```text
dotnet test backend/Helix.slnx

cd frontend
npm run typecheck
npm run lint
npm run build
npm run test:quality
npm run test:routes
npm run test:e2e
```

The frontend test scripts are repository-specific quality, route-render, browser, and
visual audits. There is currently no Vitest/Jest unit-test runner.
