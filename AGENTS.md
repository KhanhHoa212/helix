# HELIX — Project Context for AI Coding Agents

> Last verified against the repository: **2026-09-17**.
>
> This file describes both the current implementation and the rules an agent must
> follow. Detailed snapshots live in `docs/architecture/current-state.md` and
> `docs/development/frontend/frontend.md`.

---

## 0. Source of truth and mandatory preflight

Before changing code:

1. Inspect the root layout and the current worktree. Preserve unrelated user changes.
2. Read the manifests relevant to the task (`*.csproj`, `package.json`, Vite/Tailwind/
   TypeScript config) and inspect environment **key names only**. Never print secret values.
3. Read the entities, EF configurations, latest migrations, controller/API module,
   handler/page, and tests related to the requested feature.
4. For frontend work, read `docs/development/frontend/frontend.md` and
   `.agents/skills/frontend/SKILL.md`.
5. For backend work, read `.agents/skills/backend/SKILL.md`.
6. For test work, read `.agents/skills/testing/SKILL.md` and follow the existing
   xUnit + Moq patterns.
7. Use the repository code, manifests, and migrations as the source of truth for
   **current structure and implemented behavior**.
8. Treat the BR-01 → BR-43 section below as **target product requirements**, not as
   proof that the rule is already implemented. The full SRS file referenced by older
   documentation is not currently stored in this repository.
9. If a requested change touches a known code/BR mismatch or an unclear business
   decision, report the conflict and ask the user before choosing new behavior.

Do not create a duplicate abstraction, endpoint, page, entity, or schema object before
checking whether one already exists.

---

## 1. Product and actors

HELIX (Hope English Learning & Intelligent eXperience) is a role-based English
learning platform for Hope School programs operated with FPT University Da Nang.

The backend `UserRole` enum and frontend `UserRole` union use the same five values:

| Actor | Contract value | Current responsibility |
|---|---|---|
| Admin | `Admin` | Full authority over the system (decided 2026-12-04): users, account status/role, audit access, academic structure management (programs, courses, classes, sessions, enrollments), and attendance correction at any time, including records locked for the Mentor |
| Coordinator | `Coordinator` | Programs, courses, classes, mentors, sessions |
| Mentor | `Mentor` | Assigned classes, sessions, attendance, materials, assignments, grading |
| Student | `Student` | Learning profile, sessions, assignments, submissions, grades |
| Hope School Representative | `HopeSchoolRepresentative` | Student import submission with shared batch history/cancel; dashboard (today's lessons, 20% absence alerts); read-only class workspace for every class holding Hope students (lessons, attendance, assignments, materials, class Excel export); student tracking (detail with attendance log and gradebook, Excel export) |

AI is a supporting module, not a user role. Every AI feature runs on Google Gemini (see §3).
The only AI feature that creates academic records is the academic assistant (Coordinator
and Admin; it creates programs, courses and classes and answers read-only class and
mentor-schedule lookups). Risk scoring, class health, and
class matching do not currently exist in source code; placement/assessment workflows
exist as a separate module.

---

## 2. Repository layout

```text
helix/
├── backend/
│   ├── Helix.slnx
│   ├── src/
│   │   ├── Helix.Domain/
│   │   ├── Helix.Application/
│   │   ├── Helix.Infrastructure/
│   │   ├── Helix.Shared/
│   │   └── Helix.API/
│   └── tests/
│       └── Helix.UnitTests/
├── frontend/
│   ├── src/
│   ├── scripts/
│   └── package.json
├── docs/
├── .agents/skills/
└── AGENTS.md
```

There is no standalone `database/` project. PostgreSQL schema history is owned by
EF Core configurations and migrations under
`backend/src/Helix.Infrastructure/Persistence/`.

Generated folders such as `bin/`, `obj/`, `dist/`, `artifacts/`, and `node_modules/`
are not architecture sources.

---

## 3. Current technology stack

| Area | Current implementation |
|---|---|
| Backend | ASP.NET Core Web API on .NET 10 |
| Architecture | Clean Architecture projects + feature-oriented CQRS handlers |
| Application pipeline | MediatR 14, FluentValidation, exception/validation/audit/logging behaviors |
| Persistence | EF Core 10 + Npgsql + PostgreSQL, code-first migrations |
| Authentication | BCrypt, JWT access token, rotating refresh token in HttpOnly cookie, Google ID token validation |
| File storage | Cloudflare R2 through the S3-compatible AWS SDK; DB stores object keys/metadata |
| Email | MailKit SMTP, optional/best-effort infrastructure |
| AI | Google Gemini only, over `HttpClient` (Function Calling `tools` with `thoughtSignature` preservation for the academic assistant; JSON `responseSchema` for the remaining AI modules), registered in `AiTextProviderRegistration` and `DependencyInjection`: academic assistant (programs, courses, classes), exercise import extraction, question catalog (generation, completion, quality review), placement feedback and proficiency summaries, assignment feedback suggestions for Mentors (background worker), AI practice (question sets, recorded speaking), listening questions. Settings: `Gemini:*` (models, fallbacks, timeouts) and `Assistant:*`; `Gemini:ApiKey` is server-only. DeepSeek and the `Ai:Provider` / `Ai:PracticeProvider` switches were removed: older plans under `docs/development/` that mention them are historical, and leftover `DeepSeek__*` / `Ai__*` keys in a local `.env` are ignored. Usage tracking: every AI operation (Gemini and the pronunciation service) opens an `AiUsageScope` (`IAiUsageTracker.TrackAsync`), an `AiUsageHttpHandler` on each AI `HttpClient` records requests, model, status and tokens, and `AiUsageWriter` saves one content-free `ai_usage_events` row per operation in batches; the Admin reads it at `/admin/ai-reports` (`AiReportsController`, `GET /api/ai-reports[/{feature}[/users]]`; feature status covers the last 24 hours, the rest the chosen period). Setting: `AiUsage:RetentionDays` |
| Pronunciation | Separate Python/FastAPI service in `services/pronunciation-service/` (own Dockerfile and CI workflow), called by the API through `PronunciationService:*` settings |
| Backend tests | xUnit + Moq + MockQueryable.Moq |
| Frontend | React 19, TypeScript 6, Vite 8 |
| Routing/state | React Router 7, TanStack Query 5, React Context/local state |
| HTTP | Axios singleton at `frontend/src/shared/api/client.ts` |
| Styling | Tailwind CSS 3.4, CSS variables in `index.css`, Segoe UI system font stack |
| UI | Lucide React, Sonner, shared primitives in `components/ui/index.tsx` |

Local defaults:

- API: `http://localhost:5250`
- Frontend: `http://localhost:5173`
- Vite proxies `/api/*` to `VITE_API_URL` (default `http://localhost:5250`).
- Backend local secrets are loaded from `backend/.env`; frontend uses `frontend/.env`.
- Never commit `.env` files or real credentials.

---

## 4. Backend architecture and conventions

### Dependency flow

`Helix.Domain` has no project dependency on infrastructure. `Helix.Application`
depends on Domain and Shared. `Helix.Infrastructure` implements Application contracts.
`Helix.API` composes Application, Infrastructure, and Shared.

### Request flow

1. A controller inheriting `BaseApiController` receives the HTTP request.
2. The controller maps route/form metadata when necessary and sends a MediatR
   command/query.
3. FluentValidation runs in the pipeline.
4. The handler performs authorization and business logic through interfaces such as
   `IApplicationDbContext`, `ICurrentUserService`, `IDateTimeService`, and storage/email
   contracts.
5. `ExceptionHandlingMiddleware` maps validation/not-found/unauthorized/forbidden/
   conflict exceptions to the shared error envelope.

Controllers stay thin and never query EF directly. Handlers currently query
`IApplicationDbContext` directly; `BaseRepository<T>` and `IUnitOfWork` exist but are
not used by the active feature handlers. Do not introduce a second data-access style
without a concrete need.

### Persistence facts

- Most aggregate entities use `long` identity keys, but this is **not universal**:
  `SkillArea.Id` is `int`, and `SessionMaterial` has a composite key.
- Several entities inherit `BaseEntity`; several smaller entities declare their own
  key/timestamps. Inspect the neighboring entity before choosing a base class.
- Tables are generally plural `snake_case`; most columns are `snake_case`. Existing
  `learning_profiles` columns are an exception because their configuration does not
  explicitly rename them.
- DB enum values are stored as lowercase/snake_case strings. API JSON enums are
  serialized as PascalCase names through `JsonStringEnumConverter`.
- Read queries use `AsNoTracking`, deterministic ordering, projection, async EF calls,
  and cancellation tokens where applicable.
- Schema changes require an entity/contract/configuration review and a new migration;
  never rewrite an already-applied migration just to change current schema.
- Soft deletion is implemented per aggregate through statuses for users, programs,
  courses, classes, and enrollments. There is no global soft-delete filter. Some child
  records and materials currently use physical deletion; verify the intended rule
  before changing delete semantics.
- Grade history is append-oriented with a filtered unique index allowing one current
  grade per submission.
- Assignment, session, submission, and attendance updates use `UpdatedAt`-based
  optimistic concurrency in relevant handlers/configurations.
- Session overlap is protected by a PostgreSQL trigger and mapped to HTTP 409.

### API contracts

- Route prefix: `/api/[controller]`.
- Success responses are usually raw DTOs, lists, or `PagedResponse<T>`; the generic
  `ApiResponse<T>` class exists but is not applied uniformly.
- Error shape: `{ success, message, errors }`.
- Unbounded business collections use `PageNumber`, `PageSize`, validators enforcing
  `PageNumber > 0` and `1 <= PageSize <= 100`, deterministic ordering, and
  `PagedResponse<T>`.

---

## 5. Frontend architecture and conventions

The current frontend is feature-based with two deliberate feature categories:

1. **Role/workspace features** own routed pages: `admin`, `coordinator`, `mentor`,
   `student`, and `hope-school`.
2. **Domain contract features** own reusable API clients and types: `assignments`,
   `attendance`, `grades`, `materials`, `sessions`, `submissions`, `lookups`,
   `notifications`, and `student-imports`.

A role page may import public API/types from a domain contract feature. Avoid imports
between role-page implementations, page-to-page coupling, and circular dependencies.

Current routing and state facts:

- All application routes and lazy page imports currently live in `src/app/App.tsx`.
- `createBrowserRouter` / `RouterProvider` and Google OAuth are composed in `src/main.tsx`; the data-router root enables unsaved-change navigation blockers while `App.tsx` retains the route registry.
- `ProtectedRoute` accepts an optional `roles` array and redirects unauthenticated users
  to `/login` and unauthorized users to `/unauthorized`.
- `AuthContext.tsx` owns the authenticated user and session restoration.
- `shared/api/client.ts` is the only general Axios client. It stores access tokens in
  memory, sends cookies, serializes concurrent refresh through one promise, retries a
  request once, and normalizes failures through `apiError.ts`.
- `useApiResource` wraps TanStack `useQuery`. Mutations are usually ordinary async
  calls followed by targeted `queryClient.invalidateQueries`; newer screens
  (assessments, placement, learning profile) use TanStack `useMutation`. Follow the
  nearest working pattern.
- Forms usually use controlled React state with server error normalization. React Hook
  Form, Zod, and `@hookform/resolvers` are installed and already used in some admin
  modals; follow the nearest working pattern instead of assuming either approach.
- Shared UI lives in `components/ui/index.tsx` and structural components in
  `components/common/`.
- Styling is primarily Tailwind. `index.css` defines Tailwind layers and design tokens,
  and `src/styles/themes.css` owns the four curated themes (`light`, `paper`, `dusk`, `lagoon`).
  Inline style is acceptable for genuinely runtime-computed values such as widths,
  coordinates, and animation duration.
- **Mandatory 4-theme support (all new and modified UI):** every new or redesigned page,
  panel, chart, modal, and SVG must render cleanly in all four themes — `light` (Daylight Sky),
  `paper` (Warm Paper), `dusk` (Ocean Dusk), and `lagoon` (Biolume Reef) — with zero
  blinding light surfaces, washed-out top gradients, or dark-on-dark text at night:
  - Prefer semantic theme tokens (`bg-surface`, `bg-surface-muted`, `text-ink`, `text-ink-muted`,
    `text-ink-subtle`, `border-line`, `bg-brand-600`, `var(--surface)`, `var(--ink)`) and shared
    theme-aware classes (`ocean-hero-banner`, `ocean-hero-cta`, `ocean-hero-pill`) over hardcoded
    light hexes (`#fff`, `#f8fafc`, `#082e4f`) or arbitrary Tailwind pastel opacity variants
    (`bg-slate-50/85`, `from-indigo-50/65`, `bg-white/75`).
  - Never pair `bg-white` with dark hex text (`text-[#082e4f]`) inside dark hero cards — `.bg-white`
    remaps to `var(--surface)` in dark themes; use `ocean-hero-cta` / `ocean-hero-pill` instead.
  - Whenever a new pastel surface, gradient stop, border, ring, or dark text utility is introduced,
    add its dark (`:is([data-theme="dusk"], [data-theme="lagoon"])`) and warm-paper
    (`:root[data-theme="paper"]`) mapping in `frontend/src/styles/themes.css`, and inspect the
    screen in all four themes before opening a PR.
- **No AI-slop decorative icons:** do not use `Sparkles`, `Wand2`, or `WandSparkles` from
  `lucide-react` in new or updated UI (eyebrow pills, section headings, badges, buttons, empty
  states). Use concrete domain icons instead (`Compass`, `BookOpen`, `Layers`, `Target`, `Award`,
  `GraduationCap`, `CheckCircle2`, `MessageSquare`, `Cpu`, `SlidersHorizontal`). Enforced by
  `npm run test:quality`.
- Use `@/` imports, strict TypeScript, double quotes/semicolons as formatted by Prettier,
  and the existing error/loading/empty/unavailable components.

See `docs/development/frontend/frontend.md` for the exact tree and examples.

---

## 6. Current schema and implemented modules

The current database contains these groups:

```text
users ── learning_profiles
  └── refresh_tokens

programs → courses → classes → sessions → attendance_records
                              └→ session_materials ← materials ← skill_areas
                └→ enrollments → users (students)
                └→ assignments → submissions → grades
                               ├→ assignment_attachments
                               ├→ submission_files
                               └→ grade_comments

users → notifications
users → audit_logs (optional actor)
users → assistant_conversations → assistant_messages
                  ├→ assistant_turn_metrics (one content-free row per answered chat turn)
                  ├→ created_program_id → programs (ON DELETE SET NULL)
                  ├→ created_course_id → courses (ON DELETE SET NULL)
                  └→ created_class_id → classes (ON DELETE SET NULL)
users → ai_usage_events (optional user, ON DELETE SET NULL; one content-free row per AI operation)
maintenance_schedules (singleton id = 1: one planned maintenance window; updated_by_user_id → users ON DELETE SET NULL)
```

Current implementation status:

- Maintenance mode: the on/off switch is only the App Setting `Maintenance__Enabled` (503
  `MAINTENANCE` for `/api` and `/hubs`, the static `frontend/public/maintenance.html` page, also
  served at `/maintenance`, for everything else except `/health/*`). An Admin plans one window
  (start, end, message) at `/admin/maintenance`. Everyone sees a notice card from 48 hours
  before the start. When the switch is on, the page reads the window once at startup and falls
  back to App Settings. The switch is never stored in the database. Design:
  `docs/development/maintenance-mode-design.md` and `maintenance-schedule-design.md`.
- Implemented backend flows: auth/session rotation (including lockout and
  reset/activation), users, audit query with a monthly R2 archive of rows older than 90 days
  (`audit_log_archives`, see §7), programs, courses, classes, mentor assignment,
  session scheduling, attendance, materials/files, assignments, exercises, submissions,
  grading/history, learning profile, skill/lookups, student import approval (shared
  representative dataset; the import review is the only way to enroll in bulk), class
  transfer/removal, notifications (REST +
  SignalR), Hope School dashboard reads and read-only class workspace (no sharing
  switch: classes holding Hope students are visible automatically) with placement-change
  notifications, placement/assessment workflows, and the academic assistant (conversational
  Gemini Function Calling agent with read/validate/draft tools for open programs, courses,
  classes, timetable, and real mentor conflict checking; read-only lookups of one class's
  details and of one mentor's classes, teaching slots and free school time slots; new
  records come only from the
  confirm commands creating an Active program, an Active course, or an atomic
  program/course/class bundle with weekly sessions and mentor in one transaction after human
  review (the coordinator's review is the approval, so assistant-created programs start Active,
  while the manual Create Program form still starts Draft); the `update_existing_record` tool
  edits an existing class, course or program that is not archived (classes and programs also
  not completed), such as its name, dates, capacity, weekly schedule or mentor (by default the
  record created last in the conversation), and saves the change within the chat turn without
  a confirm step; the model may end a conversation
  only by answering "no" to the yes/no question that follows a standalone program or course;
  at most one program, one course and one class per conversation; history kept 12
  months, delete button, thumbs up/down, Admin statistics), and AI usage reports (17 AI
  features in the enum, 16 shown: `SkillWorkout` lost its endpoint on 2026-11-30 and is
  hidden; tracked without content; Admin overview at `/admin/ai-reports` with the features
  that failed in the last 24 hours, a status per feature computed over those 24 hours,
  operations, success rate, latency, tokens (input, output and thinking per day) and users per
  feature, and a table by model across features; one report per feature at
  `/admin/ai-reports/{feature}`, with failures by error code, by model and by day (a day
  picked on the chart narrows them), where the academic assistant keeps its detailed
  page at `/admin/ai-reports/academic-assistant` (`/admin/ai-reports` is the only admin area
  for AI; the system monitoring page has no assistant tab, and the old `/admin/ai-assistant` and
  `/admin/monitoring?tab=assistant` links redirect there); no history before the feature shipped).
- Not implemented: CSV import, AI matching/grading, risk snapshots, class health,
  general (non–Hope School) reporting.
- Frontend routes exist for all five roles, but screens without backend support display
  an explicit unavailable state rather than fake data.

For a maintained detail snapshot, read `docs/architecture/current-state.md`.

---

## 7. Target business rules (BR-01 → BR-43)

These are product requirements supplied to the project. They are not a claim of current
completion.

- **BR-01–06 — Identity/security:** five failed logins lock an account for 30 minutes;
  reset links last 15 minutes; activation links last 72 hours and are single-use;
  login failure must not reveal account existence; Google SSO is pre-provisioned only;
  identity/role comes from the server JWT.
- **BR-07–12 — Academic/enrollment:** Course belongs to Program, Class belongs to Course;
  Program state is Coordinator-controlled; capacity applies to enrollment/transfer;
  unenroll/transfer preserves learning history.
- **BR-13–18 — Attendance/session:** live attendance defaults to Absent; allowed values
  are Present/Late/Absent/Excused; correction grace period defaults to 24 hours, then
  only Admin may edit; one record per student/session; room link opens at most 15 minutes
  before start.
- **BR-19–29 — Assignment/grading:** Mentor configures late submission, 0–100% penalty,
  and resubmission; final-submission confirmation is required where applicable; returned
  grades require written feedback; grade edits require a reason and retain history;
  only one current grade exists; concurrent edits conflict; AI suggestions never commit
  a final grade automatically.
- **BR-30–38 — Analytics:** yellow/red risk thresholds, nightly append-only snapshots,
  reasons accompanying risk flags, and class health as the average of attendance,
  engagement, and performance components.
- **BR-39–43 — Files/data:** materials require a SkillArea; file binary lives in cloud
  storage with a configurable default 10 MB limit; business data is not hard-deleted;
  timestamps are UTC.

Known implementation gaps that require explicit attention:

- BR-01 (account lockout), BR-02 (password reset: 15-minute token, anti-enumeration, session revocation), and BR-03 (activation token & resend) are implemented.
- Attendance currently allows Mentor changes only on the session's Vietnam-local date,
  not a 24-hour grace period.
- Assignment validation/database constraints currently disable late submissions and
  require a zero penalty.
- Risk, class-health, and matching models do not exist yet; placement/assessment
  workflows are implemented as a separate module.
- Material deletion currently removes the database row and R2 object.
- Decided exception to "business data is not hard-deleted": only an Admin may permanently
  delete a Program/Course/Class, and only while it is unused (guards in
  `AcademicDeletionPolicy` and the delete handlers). Coordinators archive instead.
- Second decided exception (2026-11-22, extended to Course and Class 2026-11-23): Admin
  **and** Coordinator may delete a Program, a Course or a Class together with its contents
  (`POST /api/{programs|courses|classes}/{id}/delete-with-contents`, typed record name required
  and checked server-side, preview at `GET .../deletion-impact`). A Coordinator may delete any
  of them, not only the ones they run. It removes the courses and classes under the root,
  sessions, enrollments, attendance, assignments, submissions, grades and their storage files
  (queued in `assignment_file_deletions` in the same Serializable transaction), but **keeps**
  assessments, question banks, library materials and Hope School import batches, only unlinking
  them: a Program root clears `program_id` and `class_id`, a Course or Class root clears only
  `class_id`. The question catalog and students' answers, results and learning plans are
  protected by database triggers that refuse DELETE, so do not disable those triggers to extend
  this delete. Archive stays the normal path for finished records; a record that is still
  running gets a warning in the dialog, not a block.
- Third decided exception: when a student import row is rejected by review or skipped by
  cancellation, the Pending account that import created for it is hard-deleted, but only if it
  was never activated and nothing else references it (`UnusedImportAccountCleanup`).
- Fourth decided exception (academic assistant, formerly the class creation assistant; designed 2026-11-25): the content of a
  chat with the assistant (`assistant_messages` rows, the conversation `title` and
  `current_draft`) is hard-deleted when its owner presses delete, or by
  `AssistantConversationRetentionWorker` once the last message is older than
  `Assistant:RetentionDays` (default 365). Both go through the single
  `ClassAssistantContentPurge`, in one `SaveChangesAsync` together with the audit row
  (`ClassAssistant.ConversationDeleted`, which never holds content). The summary row of
  `assistant_conversations` and its counters stay, and so do its `assistant_turn_metrics` rows
  (model, prompt version, outcome, error code, tokens, latency; never content), so the Admin
  statistics and the Admin report (`/admin/ai-reports/academic-assistant`; the old
  `/admin/ai-assistant` and `/admin/monitoring?tab=assistant` links redirect there) do not change.
  Backups may keep deleted content until they expire. Only the owner can read a
  conversation (others get 404); Admin sees totals only.
- Fifth decided exception (AI usage reports, 2026-12-04): `ai_usage_events` rows are
  operational records (feature, optional user, outcome, generic `AI_*` error code, model,
  request count, tokens, latency; never prompt or answer content). `AiUsageWriter` deletes
  rows older than `AiUsage:RetentionDays` (default 400, never below 30) once a day, only on
  hosts with `BackgroundJobs:Enabled`, and deleting a user only clears `user_id`. The
  assistant's own `assistant_turn_metrics` are not affected.
- Sixth decided exception (audit archive, 2026-12-12): `audit_logs` rows older than
  `AuditArchive:HotDays` (default 90, never below 30) move to R2 one Vietnam-time month at a
  time. `AuditLogArchiveWorker` (daily, only with `BackgroundJobs:Enabled` and
  `AuditArchive:Enabled`) writes a zip/CSV, uploads it to `uploads/audit-archives/`,
  re-downloads it, checks its SHA-256 and the row count, and only then deletes the month's rows
  and records `Audit.Archived`; the manifest is `audit_log_archives`. From then on the file is
  the record for that month: the Admin lists and downloads archives on the Audit page (each
  download audited as `Audit.ArchiveDownloaded`), they are not searchable in the app, and the
  app never deletes archive objects.

Do not silently resolve these gaps while working on an unrelated task.

---

## 8. Pagination contract

- Every unbounded business collection accepts `PageNumber` and `PageSize`, validates
  `PageNumber > 0` and `1 <= PageSize <= 100`, orders deterministically before
  `Skip`/`Take`, and returns `PagedResponse<T>`.
- Frontend list screens request one server page at a time, default to 10, and render the
  shared `Pagination` component.
- Reset page number to 1 when search, filters, parent resource, or page size changes.
- After mutation, invalidate/refetch the relevant query and clamp the current page if it
  is no longer valid.
- Only explicitly bounded child collections and lookup/option endpoints are exempt.

---

## 9. Testing, validation, and delivery

Backend unit tests use xUnit + Moq and live in `backend/tests/Helix.UnitTests`.
Use Arrange–Act–Assert, behavior-oriented names
`Method_Scenario_ExpectedResult`, mocked EF `DbSet`/external services, and no real DB.

Frontend has no Vitest/Jest unit-test setup. Its current checks are TypeScript/build,
ESLint/Prettier, Node quality/route audits, and Playwright-Core browser/visual audits.

Relevant commands:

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

Run checks proportional to the files changed. Report implementation, tests/checks run,
results, and known issues. Do not claim checks passed unless they were actually run.

---

## 10. When uncertain

- Prefer neighboring working code over an outdated example for structural conventions.
- Prefer migrations/configurations over comments for the current database contract.
- Prefer backend DTO/enum definitions over guessed frontend types.
- Preserve explicit unavailable states when no real endpoint exists; do not add mock
  fallback data or client-only persistence to simulate success.
- Ask the user before changing business behavior where current code and target BRs differ.
