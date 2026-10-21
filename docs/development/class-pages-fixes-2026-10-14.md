# Class-page fixes — 2026-10-14

## Outcome and scope

The scope below records commit `0e2b8b7`. The user subsequently approved completing and pushing the previously excluded Materials/font changes; see [Materials follow-up](materials-polish-2026-10-14.md). Those exclusions are historical, not the final PR scope.

Implemented the approved R1–R12 findings from [the historical review](class-pages-header-review-2026-10-14.md), keeping existing routes, API handlers, brand, typography and repository architecture. Evon ui-ux guided responsive checks, readable tokens, target sizes and reuse of the shared Modal. No visual redesign, new dependencies, dark mode or application schema migration. The follow-up request authorizes a scoped commit, push and PR into develop after live acceptance.

Existing dirty files were backed up outside the repository before editing. Overlapping Materials/Assignments/Session Materials changes were preserved; unrelated student/assessment files, the user's font changes and MaterialLibraryBrowser edits were not reverted. The PR index was separated from those pre-existing changes and verified in a dedicated worktree. The original Materials card/list implementations remain in the PR; unrelated local visual rewrites and download-helper work are not included.

Actual-source before/after screenshots: http://localhost:4207/review/fixes/so-sanh.html

## Implemented findings

| Finding | Implemented change |
| --- | --- |
| R1 — Class read authorization | Resolve the active server-side actor; scope before count/paging and detail projection. Admin/Coordinator may read all; Mentor may read assigned Classes or Classes containing their assigned sessions; Student only actively enrolled Classes. Other roles receive 403; out-of-scope detail is 404. Client mentorId cannot broaden access. Mentor session previews show only their sessions; Student previews hide notes/recordings and expose meeting links only inside the existing join window. Class mutation capability flags are limited to Admin/Coordinator. |
| R2 — Coordinator workspace | Mobile directory/detail/back handoff retains filters and URL context. Narrow workspaces use stacked Overview/Setup layouts, wrapping long names and readable readiness metadata. Sessions card headers/actions/rows fit narrow cards; status filters deliberately scroll and remain keyboard-reachable. A document-level overflow check alone missed internal card clipping, so regression now checks card child bounds at every width. |
| R3 — Modal isolation | Upload Class Material and Attach Class Material reuse the shared portal/focus-trap/Escape Modal. Upload blocks backdrop dismissal and retains input after failed saves and reopening. Existing real mutation handlers remain connected. |
| R4 — Missing Class | Direct Class loading/error/404/403 state is explicit, with retry and Back to My Classes, instead of a blank workspace. |
| R5 — Assignment session filter | Validate the selected session through its own API query; page session options in groups of 20. A valid session beyond the first 100 is retained. Invalid/foreign/404/403 selections are cleared; transient network failures do not erase selections. |
| R6 — Totals | Students and Upcoming explicitly say “page”; Classes remains the API's result count. No invented global aggregates. |
| R7 — My Classes responsive | Metrics and toolbar groups fit narrow widths; status labels do not break within words. |
| R8 — Readability | Defined readable text/placeholder tokens; primary orange buttons use the shared dark foreground and a readable hover background. Empty/error descriptions previously used a surface token as text and now use ink-muted. This shared correction also affects other screens. |
| R9 — Target sizes | Expanded breadcrumb/back/setup/slot/page/icon targets without changing their handlers or enlarging icons unnecessarily. |
| R10 — Missing utility styles | Occupancy and student summary bars use actually defined brand/surface/semantic tokens. |
| R11 — Session controls | Session tab labels stay together in scrollable rows; exercise actions stack on narrow workspaces. |
| R12 — Attendance state | Selected “This session” remains visually distinct from a hovered “Student overview”, preserving aria-pressed. |

### Hope School Representative scope

[Student import approval](student-import-approval.md) documents downloading the Excel template, validating/submitting student batches, and reading only the account's own batch history/details/results. Admin/Coordinator approve/reject; approval creates Pending Student accounts, not enrollments. Class placement, school-wide delegation and program/report access are separate features. The Class fix does not invent Representative permission to read teaching workspaces. Substitute Mentor access is retained because the existing delivery workflow permits a session Mentor different from the Class Mentor.

> Update (2026-10-18): representative accounts now share one Hope School dataset — any representative can read and cancel any Hope School import batch, not only the account's own submissions. See [Student import approval](student-import-approval.md).

## Verification

- Full backend: **1477/1477 passed**, including new Class-read negative authorization, actor status, count/paging, client-filter and substitute-Mentor cases. Built to temporary artifacts to avoid locked DLLs; no database integration/production exploit test implied.
- Frontend typecheck, lint and production build passed. Existing Monitoring bundle >500 KB warning remains.
- New `npm run test:class-pages`: actual React router/components with intercepted synthetic HTTP responses, 12 route/tab cases, six widths (375/768/1024/1280/1440/1920), plus 54 widths from 1440 to 380. Focused checks cover mobile/back, internal Sessions clipping, long names, error states, occupancy fills, page-local metrics, session 144 of 105, Modal isolation/input retention, primary button contrast and Attendance selected state. Mobile session screenshots dismiss the intentional slot drawer before inspecting the workspace.
- `test:coordinator` passed all 16 cases after Sessions layout changes. Header navigation passed five roles × nine widths; header assignment passed six widths. Courses passed 14 cases; Programs passed 21. Attendance browser passed; attendance workspace initially hit a harness connection failure and passed all six widths when rerun independently. Material download unit checks passed 3 tests.
- `test:quality` **does not pass**: 50 existing findings across ImportPreviewTable, Coordinator AssessmentsManagementPage/PlacementResultsPage and Student AssignmentListPage/ExercisePage/PlacementTakePage. Their flagged source excerpts were verified in HEAD; no additional flagged Class source was introduced. These unrelated findings were not silently changed. The aggregate `npm test`, route-render suite and generic e2e suite are not claimed green.
- Targeted Prettier and `git diff --check` checked. Backend restore reports existing NU1902/NU1903 warnings for System.Security.Cryptography.Pkcs 10.0.0; dependency remediation remains separate.

## Browser evidence and probe reconciliation

Fresh Evon probes and screenshots were inspected across all 12 reviewed routes/tabs: **267 coded observations, 164 excluded with individual reasons, 103 retained optional Gu G1/G2 choices, zero unreconciled observations**. Each code is retained in the [code-by-code ledger](http://localhost:4207/review/fixes/probe-reconciliation.json), including its widths and disposition. Optional weak/blended hover and readable metadata/pagination wrapping remain historical Gu G1/G2 choices. Exclusions are incorrect inferred header/avatar background, decorative separators, v4-only motion inference on Tailwind v3, and absolute popover motion misclassified as page movement; dedicated header geometry tests verify stability. Probe proxy HMR/fixture errors are distinguished from application page errors in the self-contained regression.

## Running web and limitations

- Frontend: http://localhost:5173 — real Vite source, not the synthetic review server.
- API: http://localhost:5250 — final verified backend build, Staging environment to skip Development automatic migrations/seeding. Normal configured background workers remain enabled.
- Frontend HTTP 200 and anonymous Class API HTTP 401 verified. Existing runtime configuration is retained; no credentials are included in this report.
- The regression suite uses synthetic HTTP fixtures; the follow-up opt-in [live acceptance host](../../backend/tools/Helix.ClassAcceptance/README.md) uses real login/refresh/JWT, API/controllers, PostgreSQL and configured R2 with isolated disposable records and no intercepted requests. Production startup/reverse proxy, real-device performance, load capacity and every data/file combination are not claimed verified. Live acceptance results are recorded separately below.

## Follow-up live acceptance and PR verification

Verified the scoped PR index in a separate worktree, not the original mixed dirty tree. No mocked/intercepted requests in the live run:

| Check | Final observation |
| --- | --- |
| Real login, refresh cookies and JWT | Seven disposable accounts covering all five roles, assigned/unassigned/substitute Mentors; real controller/DI/auth pipeline |
| PostgreSQL Class reads | Admin/Coordinator count 23; Mentor count 21, pages 20 + 1; forged mentorId cannot broaden scope; foreign detail 404; Representative 403; Student only active enrollment and no private preview fields; substitute sees only own session preview |
| Browser routes | Ten Class/session route-tab cases × 375/768/1024/1280/1440/1920, no page overflow; selected session 105 of 105 retained and session options page correctly |
| Actual R2 upload/download | Browser PDF upload returns 200; metadata is read back from PostgreSQL; reload displays the material; signed R2 download is byte-identical; unassigned Mentor receives 403 |
| Session material persistence | Browser Attach Class Material mutation finishes, reload retains attachment, real API returns the attached material |
| Schedule concurrency | Real UPDATE is read back with changed time; stale UpdatedAt returns 409 |
| Cleanup | Only run-owned material/journal keys deleted, object absence verified; run-owned database removed; no project records deleted |

The final live run passed with `mockedRequests: 0` and no browser page errors; sanitized results are in OS temp `helix-class-live-20261014/results.json`. Initial runs exposed intermittent database socket/DNS failures and acceptance-harness timing issues (awaiting option data and awaiting successful attach before reload). The host now uses a bounded per-run four-connection pool. This is not evidence that external DNS/network instability is solved in deployment.

On the scoped PR snapshot: backend 1477/1477; frontend typecheck/lint/build, Class regression, header navigation, header-assignment, Coordinator/Courses/Programs and full attendance browser suite passed. Targeted formatting/diff checks passed. `test:quality` retains the same 50 pre-existing findings outside Class; no blanket `npm test` success is claimed. Existing Pkcs vulnerability and Monitoring chunk-size warnings remain disclosed.

The source branch was created from fetched develop after the prior header/input branch's PR #67 had already merged. Commit scope excludes the user's pre-existing font, MaterialLibraryBrowser, visual Materials/Assignments rewrites, download helper/tests and attendance review plan; those remain in the original worktree.
