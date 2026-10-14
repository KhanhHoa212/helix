# Header fix and Class-page review — 2026-10-14

## Outcome and scope

This is the historical review and its baseline evidence. The user subsequently approved all R1–R12 fixes; see [implementation and verification](class-pages-fixes-2026-10-14.md). Pre-existing edits were preserved, including changes in files that the approved fixes needed to overlap. No commit or push was made.

Audit: React 19, React Router 7, TanStack Query 5, Tailwind 3.4. Existing AppShell, tokens, brand, typography, API modules and repository architecture were retained. Evon ui-ux review workflow was used; no redesign and no dark mode were introduced.

Reviewed real routed components, not the obsolete Mentor ClassDetailPage:
- Coordinator class directory, Overview, Setup, Sessions, Students; /schedule and /mentor handoffs are covered by the coordinator interaction suite.
- Mentor My Classes, class Materials and Assignments, session Overview, Materials, Exercises and Attendance.
- 12 route/tab cases × 375/768/1024/1280/1440/1920px; 55-step width sweep per case; additional targeted error, pagination, modal, filter and geometry checks.
- Browser account/API data are synthetic. No real credentials or database writes. Actual cloud upload/download, production authorization responses, real-device FPS and every possible user-data combination are not verified.

## Header changes

Source: frontend/src/layouts/AppShell.tsx; test: frontend/scripts/header-navigation.browser.mjs.

1. One defined brand-blue indicator follows hovered/focused navigation; hovering does not navigate.
2. React state is the only dropdown visibility owner; Escape closes even with a stationary pointer. Closed panels are inert.
3. Constant text weight prevents menu-width changes. Pointer-driven state is local to DesktopNavigation instead of rerendering the entire AppShell.
4. Desktop/mobile controls use the same 1280px boundary; tested 1081/1104/1280/1281 explicitly.
5. Group disclosures are buttons, with aria-expanded/aria-controls. Enter/Space/ArrowDown opens and focuses the first child; Escape restores trigger focus. Child links keep existing routes.
6. Quick-search placeholder and mobile-role text use readable existing tokens.

Measured fixed header: five roles × nine widths, stable nav geometry, hover, Escape, disclosure keyboard, outside click. Separate normal/4× CPU stress (20 alternating menu hovers) reported no >50ms long tasks. These are Vite/headless measurements, not a production FPS guarantee.

## Original findings (subsequently approved)

| ID | Severity/type | Finding and evidence | Proposed scoped change | Source |
| --- | --- | --- | --- | --- |
| R1 | High, access-control review | Class GET endpoints require login only. Both handlers lack role/current-user or ownership/enrollment filtering. Detail returns mentor email/phone and upcoming session meeting links/notes. Unrelated class IDs therefore have no server-side scope check in the reviewed path. This is a code finding, not a production exploit test. | Agree permitted Class-read scope for each role, then enforce it server-side and add negative authorization tests. Do not rely on client mentorId. | backend/src/Helix.API/Controllers/ClassesController.cs:23; backend/src/Helix.Application/Features/Classes/Queries/GetClasses/GetClassesQueryHandler.cs:29; backend/src/Helix.Application/Features/Classes/Queries/GetClassDetail/GetClassDetailQueryHandler.cs:29 |
| R2 | High, broken layout | At 375px the fixed 280px class navigator leaves only 95px for the workspace; class title, Edit, all four tabs and actions are clipped. Sweep detects content clipping 375–740px, with readiness metadata also too short around 940–1100px. Overview additionally keeps a 300px snapshot column on narrow containers. | Responsive directory/detail handoff, min-w-0, narrow-container single-column Overview and readable readiness layout. Retain routes/context/actions. | frontend/src/features/coordinator/pages/ClassesPage.tsx:64; frontend/src/features/coordinator/components/ClassOverviewTab.tsx:349 |
| R3 | High, broken modal isolation | Upload Class Material is z-50 below AppShell z-60; the header remains clickable. After seven Tab moves, focus leaves the dialog. Escape does not close it. Can navigate away with entered data. | Reuse the existing Modal focus/portal/layer behavior and preserve input on failed save. | frontend/src/features/mentor/components/ClassMaterialsView.tsx:582 |
| R4 | Medium, hidden error | /mentor/classes/999?view=materials returns 404 for directClass but displays a blank workspace. The direct query exposes only data, not loading/error, and the tab renders only when currentClass exists. | Explicit loading, 404/403/error and retry/back-to-classes states. | frontend/src/features/mentor/pages/TeachingWorkspacePage.tsx:169 |
| R5 | Medium, invalid filter clearing | For 105 valid class sessions, ?view=assignments&session=144 is removed although session 144 belongs to that class. Membership is checked against only the first 100 sessions. | Validate the selected session independently; use paginated/searchable session options. | frontend/src/features/mentor/components/ClassAssignmentsView.tsx:105 |
| R6 | Medium, misleading totals | With 21 classes, Students changes 200→10 and Upcoming 40→2 on page 1→2, while Classes remains 21. Totals mix full result count and current-page sums. | Label page-local counts accurately, or use a real server aggregate; do not invent a global total from one page. | frontend/src/features/mentor/pages/MyClassesPage.tsx:65 |
| R7 | Medium, horizontal overflow | My Classes metrics overflow at 375–380px; controls also overflow at 640–680px. Status button text wraps at 375–380px and 640–720px. Screenshot and width sweep confirm. | Let metrics/control groups fit/wrap coherently; keep status labels and controls reachable. | frontend/src/features/mentor/pages/MyClassesPage.tsx:174 |
| R8 | Medium, unreadable text | Class search placeholders are ~2.54–2.56:1; Coordinator subtle text ~3.5–3.8:1. White primary-button text on orange #f3703f is ~2.92:1. This primary-token issue affects more than Class pages. | Use readable existing text tokens; separately approve a shared primary foreground/background adjustment because it affects the app. Preserve brand hue. | frontend/src/features/coordinator/components/ClassNavigatorPane.tsx:350; frontend/src/features/coordinator/components/ClassWorkspacePane.tsx:182; frontend/src/components/ui/index.tsx |
| R9 | Medium, small pointer targets | Mentor mobile back-to-Classes button is 14×14px. Other measured class breadcrumb/setup/slot targets are under 24px. | Enlarge clickable padding without enlarging icons or changing actions; ignore intentionally offscreen targets. | frontend/src/features/mentor/pages/TeachingWorkspacePage.tsx:371; frontend/src/features/coordinator/components/ClassOverviewTab.tsx:126 |
| R10 | Medium, missing styles | Occupancy bars have positive widths but transparent fills: bg-brand-400/bg-brand-500/bg-brand-primary are not defined in the Tailwind map. Students track bg-surface-subtle is also undefined; danger/warning variants are absent. | Replace invalid utilities with actual existing tokens for each semantic state. | frontend/src/features/coordinator/components/ClassNavigatorPane.tsx:161; frontend/src/features/coordinator/components/ClassOverviewTab.tsx:233; frontend/src/features/coordinator/components/ClassStudentsTab.tsx:145 |
| R11 | Low, cramped session controls | Quizzes & Exercises wraps at 375–380px. Exercise actions wrap at 375–400px, 640–860px and 1024–1100px. | Fit controls to actual workspace/container width, preserve handlers and tab URLs. | frontend/src/features/mentor/pages/TeachingWorkspacePage.tsx:894; frontend/src/features/mentor/components/SessionExercisesTab.tsx |
| R12 | Low, misleading selected state | This session (aria-pressed=true) and hovered Student overview (false) have identical blue background and text. The current view becomes visually ambiguous. | Keep selected state distinguishable from hover, using the current component system. | frontend/src/features/mentor/components/SessionStudentsTab.tsx:192 |

No attribution to “Anti” is asserted: Git history alone does not establish which agent caused each issue.

Optional taste findings, not selected:
- G1: weak/blended hover surfaces across buttons. Existing brand/component choices, not automatic functional defects.
- G2: pagination/metadata wraps while all information/actions remain available.
- G3: repeated 10–11px secondary text is dense on these screens. Any density/font adjustment remains a separate choice.

## Actual checks

| Check | Result |
| --- | --- |
| npm run test:header-navigation | PASS: five roles × nine widths + pointer/keyboard behavior |
| npm run test:header-assignment | PASS: six widths, input retained, notification connection peak 1 |
| attendance.browser.mjs | PASS: attendance edits, conflicts/retry, errors, timezone/midnight locking and responsive checks |
| attendance-workspace.browser.mjs | Initial click timeout; clean comparison and subsequent full local rerun PASS at all six widths |
| npm run test:coordinator | PASS: create/error/input retention, tabs/back/refresh, mentor/schedule/generation, conflict visibility, paging, roster/session failures, delivery locks, archive conflict |
| npm run test:courses | PASS: 14 course/related Class/context cases |
| npm run test:programs | PASS: 21 program/related Class/context cases |
| material-download.unit.test.mjs | PASS: 3 tests, failed response/network surfaced, successful temporary URL/anchor cleanup |
| npm run typecheck | PASS |
| npm run lint | PASS |
| Prettier targeted check; git diff --check | PASS |
| npm run build | PASS; existing Monitoring chunk >500KB warning |
| Backend Class/Session/Enrollment/Attendance/Material filtered suite | PASS: 401/401; built to temporary artifacts because the initially running API locked main output DLLs |

Backend restore also reported existing NU1902/NU1903 warnings for System.Security.Cryptography.Pkcs 10.0.0. Dependency/security maintenance was not silently included in this header task.

## Probe reconciliation and evidence

Class probes produced 397 coded observations: 113 grouped into R2/R7/R8/R9/R11/R12; 102 optional G1/G2; 182 excluded with a reason for each code. Header-only fixed probe: 13 observations, 11 excluded and 2 optional hover-taste items. Exclusions include inferred 1:1 header/avatar colors, decorative separators, a Tailwind-v4-specific motion rule applied to v3, and popover motion incorrectly counted as page layout movement. Dedicated real-geometry tests found the nav and page heading coordinates unchanged.

Full code-by-code ledger: http://localhost:4207/review/probe-reconciliation.json
Screenshots, report and CSS-only proposal: http://localhost:4207/review/so-sanh.html

The Class “after” image is a temporary CSS proposal, not a completed fix. Header “after” is actual modified source.

Follow-up: R1–R12 were approved for implementation. The original CSS-only proposals above remain historical, not evidence of the completed implementation. See the linked implementation record for actual-source screenshots and checks.
