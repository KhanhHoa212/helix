# HELIX — Current Implementation State

> Verified against source code, manifests, EF configurations, and migrations on
> **2026-09-17**. This document records what exists now; product requirements remain in
> `AGENTS.md` and may intentionally be ahead of implementation.

> Student import approval sections were updated on **2026-09-29**. See the
> [workflow contract](../development/student-import-approval.md) for its exact scope.

> Background-worker claims, enrollment/notification endpoints, and the shared Hope
> School dataset were updated on **2026-10-18**.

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
| Auth | Credential login, Google login, refresh rotation, logout; failed-login lockout and reset/activation tokens |
| Users | Paged list/detail, create, edit, role and status changes |
| Student imports | Shared representative `.xlsx` preview/submit/history/cancel; Coordinator/Admin approve or reject whole batches; approval creates pending Student accounts and queues activation email in the outbox |
| Audit | Admin-only paged audit-log query; writes through `AuditBehavior` (academic commands audited: Programs 6, Courses 6, Classes 9 incl. timetable rebuild, Sessions create/reschedule/cancel/complete). Monthly archive: `AuditLogArchiveWorker` moves Vietnam-time months older than `AuditArchive:HotDays` (default 90) into a verified zip/CSV in R2 and then deletes them (manifest `audit_log_archives`); the Audit page lists archived months and downloads them through a 15-minute link (`GET /api/AuditLogs/archives`, `.../archives/{id}/download`, audited as `Audit.ArchiveDownloaded`); sign-ins are hidden by default |
| Programs | Paged list/detail, create, update, archive, restore, duplicate, delete (Admin only, unused programs only; Coordinators archive) |
| Courses | Paged list/detail, create, update, archive, restore, duplicate, delete (Admin only, courses without classes; Coordinators archive) |
| Classes | Paged list/detail, create/update/archive/duplicate, delete (Admin only, never-used Upcoming/Archived classes), assign/remove mentor (reassignment stays open while the class runs: Upcoming sessions, assignments and grading move to the new mentor; delivered sessions keep theirs), generate sessions |
| Sessions | Paged list/detail/options, create, schedule/teaching updates, cancel/complete. Admin and Coordinator: list/detail/options, create, reschedule, cancel. Assigned Mentor only: teaching details, complete, attach/detach/place session materials (reading materials is also open to Admin/Coordinator). |
| Attendance | Paged session attendance and record/update |
| Files | Upload to R2 and signed access URL |
| Materials | Create/list/access/delete and attach/detach from sessions |
| Assignments | Create/list/options/update/status, reopen, attachments |
| Submissions | Submit/withdraw/list/detail and file access |
| Grades | Grade/revise, return, history |
| Student profile | Get/update current student's learning profile |
| Account (all roles) | `/api/account`: own profile (`GET/PUT me`: phone for everyone, full name for non-students only, since student names come from the Hope School import; email/role never editable), change password (checks the current one; wrong attempts count towards the BR-01 lockout) or set a first password for Google-only accounts, sign out of other devices; each of these ends every other session, renews the current one and (for passwords) emails a notice. Profile picture upload/remove: bytes are recognised as JPEG/PNG/WebP, EXIF/text metadata stripped, stored in R2 under `profile/avatar/`; `users.avatar_url` holds `/api/account/avatars/{random}` which redirects to a 10-minute presigned URL, and an uploaded picture is not overwritten by the Google picture at sign-in |
| Lookups/skills | Learning profile options and skill-area list |
| Enrollments | Paged class enrollments, transfer targets, transfer (before delivery starts), remove from class (`POST /api/enrollments/drop`: enrollment becomes `Dropped`, history kept, Upcoming/InProgress classes only); enrolling a batch into a class happens only through the import review (`POST /api/student-imports/{id}/review`, capacity-checked), there is no separate batch-enroll endpoint |
| Notifications | Paged list with category/read filters, unread count, mark read/all read; SignalR realtime push |
| Class assistant | `/api/class-assistant` (Admin and Coordinator; every handler checks the role itself): `POST messages` (one turn of the Gemini Function Calling agent `GeminiClassAssistantAgent`: read/validate/draft tools run in `AssistantToolSession`, including the read-only lookups `get_class_details` (one class) and `get_mentor_schedule` (one mentor's classes, teaching slots and free school time slots, judged by `MentorScheduleConflictChecker`), and `update_existing_record`, which edits an existing class, course or program and saves the change within the turn without a confirm step; a turn on an untouched draft that ran a lookup tool saves no draft payload, every draft change passes the deterministic evaluators, the model writes a plain-text reply that is sanitized and replaced by the template reply when it claims something was created; when the agent fails fast without changing the draft, the older single-call interpreter answers instead; idempotent by `clientMessageId`; rate limited by policy `AiAssistant`), `PUT conversations/{id}/draft` (edit and choice buttons, never calls the model), `POST conversations/{id}/confirm` (class, weekly schedule, mentor and sessions in one transaction through `ExecuteClassCreationAsync`, or a new program and/or course together with the class through `ExecuteClassBundleCreationAsync`, sharing `ProgramCreationCore`, `CourseCreationCore`, `ClassCreationCore` and `ClassSessionGenerationCore` with the manual flows), `POST conversations/{id}/confirm-program` (one Active program through `ProgramCreationCore`; the manual Create Program form still starts Draft) and `POST conversations/{id}/confirm-course` (one Active course through `CourseCreationCore`), each in one transaction and each the only way to create a record of its kind (draft `target` program/course/class, yes/no `awaiting` between steps, at most one of each per conversation), paged history, open, delete (content purge), `PUT messages/{id}/feedback` (one compare-and-swap update of the message plus the conversation's thumbs counters, which leaves the conversation version unchanged so a vote never conflicts with a chat turn), Admin-only `GET stats`. Gemini is the only provider; settings `Assistant__*`; hourly `AssistantConversationRetentionWorker` |
| Hope School | Dashboard summary (every non-pending student, awaiting-review count, classes holding Hope students); student tracking with Placed/Unassigned/Moved filters, student detail (current classes, past classes, list history) and Excel export; dashboard widgets for today's lessons and attendance alerts (20% absence rule; the earlier below-60% submission warning was dropped on 2026-11-16); read-only class workspace under `/api/hope-school/classes` for every class holding Hope students (class list with mentor, schedule, progress and seats; lesson slots; per-lesson overview with the room link per BR-18, recording and notes, attendance with mentor notes, assignments with each student's result, materials with preview/download; whole-class figures, per-student class detail and class Excel export); student attendance log and gradebook (assignment results and placement test results); filter options (Active + Completed programs); rejected-rows workbook for resubmission; placement-change notifications to all active representatives (transfer, removal from a class, class completed) via MediatR post-processors. The class workspace, today/attention widgets and per-student attendance/gradebook endpoints are restricted to `HopeSchoolRepresentative`; summary, student tracking/export and program lookups still allow Coordinator/Admin |

Additional modules landed after the 2026-09-17 verification (exercises, assessments
and placement, coordinator dashboard, and material library); their own feature
documentation is authoritative for those contracts.

Password reset/activation, failed-login lockout, and Admin direct `.xlsx` import are
also implemented. CSV import, AI matching/grading, risk snapshots, class health, and
reporting remain separate work.

## Database model

The current EF model contains 42 mapped tables:

| Group | Tables |
|---|---|
| Identity | `users`, `learning_profiles`, `refresh_tokens` |
| Academic | `programs`, `courses`, `classes`, `sessions`, `course_attendance_policies` |
| Enrollment | `enrollments`, `attendance_records` |
| Learning content | `skill_areas`, `materials`, `material_folders`, `session_materials`, `class_materials` |
| Exercises | `assignment_exercises`, `exercise_templates`, `exercise_response_drafts` |
| Assignments & grading | `assignments`, `assignment_attachments`, `submissions`, `submission_files`, `grades`, `grade_comments` |
| Assessments & placement | `question_banks`, `questions`, `question_options`, `assessments`, `assessment_questions`, `assessment_attempts`, `attempt_answers`, `assessment_results` |
| Operations | `notifications`, `audit_logs`, `outbox_email_jobs`, `assignment_file_deletions`, `asset_operation_logs`, `bulk_import_requests` |
| Student intake | `import_batches`, `import_batch_rows` |
| Class assistant | `assistant_conversations` (summary row kept forever; `current_draft` jsonb; `created_class_id`, `created_program_id`, `created_course_id` ON DELETE SET NULL; `program_created_at`, `course_created_at`, `class_created_at` are never cleared, so statistics survive deleting what was created; `updated_at` is the concurrency token), `assistant_messages` (append-only except feedback; unique `client_message_id`) |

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
- Outbox email delivery and assignment-file deletion use claim-based leases
  (`outbox_email_jobs.claimed_at`/`claimed_by` with `FOR UPDATE SKIP LOCKED`;
  `assignment_file_deletions.retry_at` as a visibility timeout). The outbox lease is
  heartbeated while a slow SMTP send is in flight. Workers are safe to run on multiple
  API instances, and outbox delivery is at-least-once.
- Failed emails back off 1, 5, 15, 30, then every 60 minutes (`OutboxEmailRetryPolicy`). An
  email with a link (activation, reset) is retried until the link expires; one without a link
  stops after 15 attempts; a rejected unknown recipient (5.1.x) or an unparseable address fails
  at once. SMTP with `EnableSsl` always requires TLS (465: TLS on connect, other ports:
  mandatory STARTTLS). Transactional mail carries no List-Unsubscribe header.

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
│   ├── hope-school/             # Dashboard, classes + read-only class workspace, students, import, history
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
  per tab plus a single retry reduces parallel refresh storms. The API treats an
  immediate replay of a just-rotated token as a benign multi-tab race, and refresh
  failure no longer clears the shared cookie so a winning tab keeps its session.
- Access tokens live 15 minutes and carry `sv` (`users.security_version`). The JWT validator
  rejects a token whose version is stale; the version is bumped by password reset, logout
  and deactivation, so those end issued access tokens at once (role changes are already
  rejected by the role check; the user's other devices silently refresh). A login session has a hard 30-day end
  (`refresh_tokens.session_expires_at`, `AuthSessionPolicy`); rotation slides 7 days but never
  past it, and `RefreshTokenCleanupWorker` deletes rows of sessions ended over a day ago.
  The validator leaves the account row it read in `HttpContext.Items` (`ValidatedActor`), so
  `CurrentActorResolver` does not read the same user again in that request (WebSocket traffic
  always re-reads). Outbox emails carrying an activation/reset link have `expires_at`; an
  undelivered job past it is dropped and its body cleared.
- `useApiResource` is a common query wrapper. Both direct async calls with explicit
  query invalidation and TanStack `useMutation` are used (for example in coordinator
  assessments, placement, and learning-profile screens).
- Forms include controlled state; React Hook Form, Zod, and resolvers are installed.
- Tailwind classes are primary. `index.css` defines tokens/base rules; limited inline
  styles are used for runtime values.
- Shared `Pagination` supports page sizes 10, 20, 50, and 100; the default is 20.

## Frontend capability status

Live API-backed areas include authentication, admin users/audit, coordinator academic
structure and sessions, mentor teaching workflows, and student learning-profile,
session, assignment/submission, and grade workflows. Representative student import,
batch review/cancel (the review also enrolls accepted students into the batch's class), notifications (REST + SignalR), and the
Hope School dashboard, class workspace, student-tracking views, student detail and history,
and Excel exports are also backed by real API endpoints.

The academic assistant is the shared feature `features/class-assistant` (not a routed
page): a floating chat dock mounted in `AppShell` for Coordinators and `AdminLayout` for
Admins, with its open/view/conversation state in `ClassAssistantStateProvider` at the
application root and the conversation itself in the TanStack Query cache. It makes no request
while closed. The Admin dashboard shows its 30-day totals (`ClassAssistantStatsCard`: conversations, programs, courses and classes created, success rate, response time, errors, tokens, ratings). The draft card follows the draft `target` (`ProgramDraftCard`, `CourseDraftCard`, `AssistantDraftCard`); after a program or course is created the dock shows a yes/no question instead of a card. Chat turns go through `POST /api/class-assistant/messages/stream` (NDJSON: progress lines carrying only a step kind, a known tool name and the hop, never user text, then one `turn` or `error` line; an error before the first line is a normal error response); `POST /api/class-assistant/messages` stays for non-streaming callers. The pending bubble names the current step, a Stop button (or Escape) aborts the request and cancels the turn on the server, and the review card lists the planned sessions (`SessionsPreview`, first 60; `SessionsPreviewCount` stays the full count). The card's Mentor row is an inline picker: the server's free-mentor suggestions plus a search over `GET /api/class-assistant/conversations/{id}/mentor-options?search=` (owner only, at most 20 active mentors with availability and conflict reason for the draft's schedule). Every answered chat turn also writes one content-free `assistant_turn_metrics` row (path agent/interpreter/interpreter_fallback, model, prompt version, outcome, error code, tokens, latency, tool hops, fallback model), which survives content purges; the Admin page `/admin/ai-reports/academic-assistant` (`AdminAcademicAssistantReportPage` with `AcademicAssistantReport`; the old `/admin/ai-assistant` and `/admin/monitoring?tab=assistant` links redirect there) reads it through `GET /api/class-assistant/report?days=` (totals vs the previous period, daily series in Vietnam-local days, by model/prompt version with p95 latency, errors by code) and `GET /api/class-assistant/report/users` (paged, counts only), and the dashboard card links to it. A bundle confirm writes `Program.Created` / `Course.Created` audit rows for the records it creates, next to `Class.Created`, in the same transaction.

Hope School rules worth knowing before changing these queries: every student in HELIX is a
"Hope School student": any account with role Student whose status is not Pending (Inactive
stays included), however it was created (Hope School import, Admin bulk import, or created
directly by an Admin), defined once in `HopeSchoolStudentScope.StudentIds` as a server-side
subquery. Pending students are excluded (awaiting coordinator review, counted separately by
`AwaitingReviewStudentIds`, or invited but not yet activated). Students without an import row
show "—" for the latest list and submitted-on date (tracking list and Excel export) because
`HopeSchoolStudentScope.AcceptedRows` is kept only for the import history itself (latest list,
a student's import history, the resend-activation import-review guard); Draft and Archived programs are never shown to
representatives; imports are only accepted into Active programs. Class visibility is defined
once in `HopeSchoolClassAccess`: a class is visible when it is not archived, its program is
Active or Completed, and a Hope student is or was enrolled; inside a visible class every
enrolled student is shown. HELIX serves Hope School students only, so the workspace does not mark
or filter students by origin (no Hope badge, "Hope students only" toggle or "Hope student" Excel
column; the former `IsHopeStudent` DTO field and `WholeClassVisible` switch were removed on
2026-11-17). The student Excel export is capped at 5,000 rows: a larger match is refused with
409 `HOPE_EXPORT_TOO_LARGE` (the page warns before downloading) instead of being truncated.
The same rule limits every list or count of a student's classes (student detail,
tracking list and its Placed/Unassigned/program/course filters and Excel export, dashboard
counts) via `HopeSchoolClassAccess.VisibleClassIds`, so Hope School never sees or links to a
class it cannot open. There is no sharing switch any more (`programs.share_report_with_hope_school` was
dropped by migration `RemoveProgramHopeSchoolReportSharing`). Warnings
(`HopeSchoolAttendancePolicy`): a Hope student may be **Absent** from at most 20% of the
class's non-cancelled sessions (held and upcoming; Late/Excused/not recorded do not count); this is the only
warning (submission rates are shown but not flagged). The per-student detail
(`GET /api/hope-school/classes/{classId}/students/{studentId}`) covers
one class only and shows a score or feedback only when the student may already see it
(`ShowScoreImmediately`/`ShowFeedbackImmediately`, or the grade was returned). MediatR 14 does not add
the pre/post-processor pipeline steps automatically, so `DependencyInjection.cs` registers
`RequestPreProcessorBehavior` and `RequestPostProcessorBehavior` explicitly.

Assignment AI feedback for Mentors (question explanations/grading guides and essay evaluation,
contract `IAiFeedbackService`) runs on Gemini through `GeminiPersonalizationService`, like the catalog,
the placement summary and AI Practice. The prompts live in `AiFeedbackPrompts`; replies are validated and
bounded before they are stored.

AI essay feedback (`submission_ai_feedbacks`) is mentor-gated (BR-29). The worker writes the raw
AI output; a student sees nothing from it until the assigned mentor approves it, optionally edited
(`POST /api/submissions/{id}/ai-feedback/approve`, optimistic concurrency on `updated_at`, audited
as `SubmissionAiFeedback.Approved`). The first approval notifies the student (`GradeReturned`)
when the feedback is already visible to them; otherwise the later grade return does. Approval stores a separate released copy
(`released_overall_feedback`, `released_per_question_json`) without AI points; AI scores are never
returned to students, the mentor's grade is the only score. Score/feedback visibility for a
submission is one rule, `SubmissionFeedbackVisibility`, shared by the exercise review and the AI
feedback endpoint (feedback is never shown while the score is hidden). Per-question essay JSON is
camelCase (`EssayFeedbackJson`); rows written earlier in PascalCase are normalized on read.
Lease reclaim of an essay job moves `updated_at`, so a worker that lost its claim cannot overwrite
the new owner's result.

AI usage reports (design `docs/development/ai-usage-reports-design.md`, upgraded per
`docs/development/ai-reports-upgrade-design.md`) cover the 17 AI features of the `AiFeature`
enum, from the academic assistant to pronunciation scoring and speech synthesis. The pages list
16: `SkillWorkout` lost its endpoint on 2026-11-30, is never tracked and stays only in the enum. Each service entry point wraps its work in `IAiUsageTracker.TrackAsync`,
which opens an ambient `AiUsageScope`; the `AiUsageHttpHandler` on every AI `HttpClient`
reports each provider request to it (model, HTTP status, Gemini `usageMetadata` tokens for
non-streaming calls, daily-quota 429s), and streamed practice turns add their tokens
directly. A scope opened while one of the same feature is already open joins it, so the
academic assistant counts one operation per chat turn: `SendClassAssistantMessageCommandHandler`
opens it through the Application contract `IAiOperationTracker` and marks it from the turn
metric, and the agent, interpreter fallback and reply writer join it. Speech calls skipped
because the pronunciation service is off or the input is empty are not tracked (an open
circuit is, as a failed `AI_NOT_SENT` operation). On dispose the scope queues exactly one `ai_usage_events` row (feature, optional
user, Vietnam-local day, outcome Succeeded/Failed/Canceled, a generic `AI_*` error code,
model, request count, fallback flag, tokens, latency; never prompt or answer content) into
the bounded in-memory `AiUsageQueue` (5,000 events, new events dropped and counted when
full); an operation that sent no request and did not fail queues nothing. `AiUsageWriter`
saves the queue in batches, drains it on shutdown and deletes rows older than
`AiUsage:RetentionDays` (default 400, never below 30) once a day, only on hosts with
`BackgroundJobs:Enabled`. Tracking never fails or slows the AI call
itself. The Admin pages `/admin/ai-reports` (all features grouped, with provider and
configured models from `IAiFeatureCatalog`; a status NotConfigured/Idle/Attention/Healthy
computed over the last 24 hours, not the period: Attention when at least 10% of 5 or more
succeeded-or-failed operations failed, or when 2 or more failed and none succeeded; a strip of
the features that failed in those 24 hours; operations, success rate, latency, tokens, users, a
daily trend of operations or of input, output and thinking tokens, a table by model across
features, and the previous period for comparison, omitted (`previous: null`) when tracking began
after that period started) and `/admin/ai-reports/{feature}` (the 24-hour summary, KPIs, a daily
series with an operations, tokens or errors-per-code view, outcomes, failures by error code with
share, last occurrence and most affected model, by model and per day, where a day picked on the
chart narrows them, models with nearest-rank p95 latency computed in SQL, top users paged) read
`GET /api/ai-reports?days=`,
`GET /api/ai-reports/{feature}?days=` and `GET /api/ai-reports/{feature}/users` (Admin only,
SQL aggregation, periods of 1–365 Vietnam-local days). The academic assistant keeps its own
detailed report built on `assistant_turn_metrics` at `/admin/ai-reports/academic-assistant`; `/admin/ai-reports` is
the only admin area for AI (the system monitoring page has no assistant tab). These persisted reports are separate from the monitoring page's in-memory Gemini
traffic counter (`AiProviderTraffic`, last 60 minutes, reset on restart). `AiUsageWriter` reports each saved batch and
each retention run to the worker heartbeat (key `aiUsage`, no fixed interval). There is no history from before the
tracking shipped, and the reports show usage, not money cost.

Notification links are internal routes only (`NotificationUrlSanitizer` on the server,
`isSafeInternalRoute` in the client): absolute URLs are dropped, so a notification can never
redirect off-site or hand out a link that bypasses a page's own rules (e.g. BR-18 room links).

Google sign-in binds the Google subject (`users.google_id`) on first use, with one conditional
UPDATE (`google_id IS NULL`) so concurrent first sign-ins cannot both bind, and then requires the
same subject: a different Google identity for the same email is rejected with the generic
sign-in answer instead of being re-linked. There is no admin or self-service unlink endpoint; the audit label `User.GoogleUnlinked` is kept
only for old rows. Changes that
remove an active Admin (deactivate, demote, edit) check the remaining Admins, end sessions and
save inside one transaction holding the `helix:admin-roster` advisory lock, so concurrent
requests cannot leave the system without an active Admin. Outside Development the API refuses
to start with `Smtp:EnableSsl=false` unless the SMTP host is loopback. New passwords
are limited to 72 UTF-8 bytes (BCrypt's input limit); refresh-token metadata (User-Agent, IP) is
truncated to its column size.

The UI intentionally renders unavailable states for capabilities without server support,
including system configuration, student enrolled-course view,
payments, and meeting workspace. These states must not be replaced with mock success
data.

## Known requirement gaps

These are current code facts, not replacement requirements:

| BR-01 lockout | Implemented: 5 consecutive failed logins lock account for 30 minutes; unknown emails and locked accounts still spend one BCrypt check (`IIdentityService.SimulatePasswordVerification`) so timing does not reveal accounts |
| BR-02/03 reset/activation | Implemented: activation links (72h) and password reset flow (15-min token, single-use, anti-enumeration). Tokens are stored as SHA-256 (`OneTimeToken`); the raw token exists only in the emailed link. Reset emails go through the outbox (no SMTP wait in the request) and processed outbox bodies are cleared. A new reset link for the same account is issued at most every 2 minutes (same public answer); the cooldown check, token write and outbox email are one SQL statement, so concurrent requests cannot both pass. Google verification outages answer 503 `AUTH_GOOGLE_UNAVAILABLE` instead of an invalid-credential error. Refresh/logout are rate-limited per client IP, never per (unauthenticated) cookie. Login failures share one public answer (inactive accounts included; Google: `AUTH_GOOGLE_SIGN_IN_UNAVAILABLE` for unprovisioned, inactive or locked) with the reason logged. The reset/setup pages drop the token from the URL on load and suppress Referer. `Jwt__ExpiryInMinutes` is validated at startup (1-60, required outside Development). The password change, refresh-token revocation and `security_version` bump are one SQL statement |
| BR-16 24-hour attendance grace | Mentor updates are limited to the Vietnam-local session date |
| BR-19/20 late submission and penalty | Validator and DB require late submission off and penalty zero |
| BR-30–38 risk/class health | No model, job, API, or UI implementation |
| BR-42 no hard-delete business data | Material deletion currently removes DB row and R2 object. Programs, courses and classes can be deleted with their contents by Admin or Coordinator (typed name, Serializable transaction, `ACADEMIC_DELETE_*` conflict codes); assessments, question banks, materials and import batches are unlinked, not deleted. Decided exception: a Pending account created by a student import row that is then rejected or cancelled is hard-deleted in the same transaction, only if never activated and unreferenced (`UnusedImportAccountCleanup`; the row keeps name/email/phone and its created/matched user link is cleared) |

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
