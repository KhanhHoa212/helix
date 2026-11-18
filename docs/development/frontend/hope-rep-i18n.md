# Hope Rep English–Vietnamese UI

Scope: the Hope School Representative workspace. Uses the existing i18next
runtime, explicit language preference, English fallback and Vietnam business time.

## Implementation order and coverage

1. Audit API semantics and inventory the workspace: Overview, student tracking,
   programs/courses, course-student dialog, Excel upload/preview, shared list
   history/detail/cancellation, navigation, profile and notification shell.
2. Add the `hopeRep` namespace to bundled EN/VI resources. Translate rendered
   labels, descriptions, actions, accessibility names, empty/error/loading states
   and quantities. Resolve notices/errors at render time so an existing notice
   follows a language change.
3. Preserve raw filters, query keys, request IDs, optimistic concurrency tokens,
   permissions and all-or-none representative submission. Translate account
   Pending as awaiting activation; batch Pending as awaiting review.
4. Add optional import issue codes/parameters while retaining legacy Field/Message.
   Localize recognized codes; retain unknown server detail and authored feedback.
   Preserve the original duplicate-email source row in translated messages.
5. Localize CSV report headings/results and the Excel template guide. Send the
   current language only when requesting a template. Keep worksheet names
   Students/Instructions, data headers and example data unchanged so both exports
   remain compatible with the parser. Unsupported template languages use English.
6. Check desktop/mobile layouts, language switching during previews/dialogs,
   cross-tab preference updates, reload/navigation, errors, submission/cancellation
   and Vietnam date boundaries. Keep horizontal scrolling inside data tables.

## Wording and data boundaries

| Concept | English | Vietnamese |
| --- | --- | --- |
| Program | Program | Chương trình |
| Course | Course | Khóa học |
| Class | Class | Lớp học |
| Session | Session | Buổi học |
| HopeSchoolRepresentative | Hope School representative | Đại diện Hope School |
| Coordinator | Coordinator | Điều phối viên |
| Admin | Admin | Quản trị viên |
| Student | Student | Học viên |
| Current enrollment | Current class enrollment | Đang ghi danh vào lớp |
| Unassigned student | No current class enrollment | Chưa có lớp |
| Pending account | Awaiting activation | Chờ kích hoạt |
| Pending list | Awaiting review | Chờ duyệt |
| Import batch | Student list / submission | Danh sách học viên / danh sách đã gửi |

Names, email addresses, phone numbers, program/course/class names, descriptions,
filenames, reviewer feedback and existing notification title/content remain
authored. Learning English content is never translated by the UI. Identifiers,
phone numbers and raw enum values are not locale-formatted.

Overview counts must describe the query: imported students are those whose rows
the coordinator accepted (new or re-imported existing accounts, once each);
assigned students have Active enrollments (not proof that teaching has started);
"awaiting coordinator review" counts students in rows still pending review and is
separate from missing class enrollment. Class counts include classes in Active
programs only and are not filtered catalog counts; Draft programs are never shown
to Hope School. A representative cannot approve/reject/enroll through translated controls.

## Acceptance and checks

- EN/VI catalog key/interpolation parity; no missing keys, replacement characters,
  premature plural formatting or English fragments outside the stated data boundary.
- Natural whole-sentence translations, consistent terms and contextual Pending.
- Shared preference `helix.ui.language.v1`; English first visit, explicit Vietnamese
  opt-in, reload and cross-tab sync; no language added to business payloads.
- Date-only values retain their calendar day; timestamp displays use
  Asia/Ho_Chi_Minh. Counts use locale grouping; identifiers retain original values.
- Representative submissions require every row valid. Switching language preserves
  file, preview, filters, selected course and request/concurrency tokens.
- A cancelled/rejected list cannot keep saying it awaits a decision. Historical
  reviewer/notification text is preserved instead of guessed translation.
- Browser verification uses a synthetic API, never a production database or emails.
  Real workbook parsing, permissions, validation and persistence behavior are
  covered by the existing backend unit suite plus import-language contract tests.

Production Vietnamese remains controlled by the existing `VITE_ENABLE_VI_UI=true`
build setting. This change does not deploy or alter runtime environment settings.


## Verification record (2026-10-28)

- i18n regression suite: 38 passed, including contextual account/list statuses,
  raw filter contracts, authored data, duplicate source rows, unknown server
  errors, cancellation permission/hints and CSV labels/content/escaping.
- Backend Release suite: 2,116 passed. New tests round-trip EN/VI templates through
  the actual parser, check English fallback and preserve the approval-only variant.
- Browser with synthetic API: Overview, unassigned/all tracking, no search results,
  course modal/deep link, cross-tab language updates, reload, invalid Excel preview,
  all-valid submission and cancellation. API log confirmed one submission, two rows,
  request ID and unchanged concurrency token. No live database or email was used.
- Responsive review: 1,366 × 900, 390 × 844 and 360 × 800. Header utilities stay
  visible; data-table scrolling stays inside its container; course dialog wraps.
- Browser download-event verification timed out in the in-app browser. CSV content
  is verified by executing the production report builder in tests; workbook bytes
  are verified by backend parser tests. OS-level completed downloads remain a
  manual browser check, not a claimed end-to-end success.
- Existing quality audit findings: 20 in unrelated Student pages. No new Hope Rep
  findings. Existing production chunk-size warning remains.


## Hope Rep wording and behavior refinement (2026-10-28)

- Navigation and actions now distinguish choosing/checking an Excel file from
  submitting a student list for review. Batch history labels describe account
  creation, not the current account status. Batch Pending means awaiting review;
  account Pending means awaiting activation. Download notices say download started.
- Overview/tracking help explicitly scopes students to accounts created from
  approved lists. Program/course counts are distinct students, not enrollment
  records. Approval and enrollment remain separate; permissions and query scope
  are unchanged. No schema migration is required.
- Program and student filters, search, sorting and pagination are stored in the
  URL. Selecting Unassigned clears program/course scope atomically; copied
  conflicting URLs normalize before an impossible query is sent. Course links
  resolve the original course name from lookup data. Lookup failure has a retry
  action and does not silently masquerade as an empty catalog.
- Course dialogs show every matching class placement for each student. They
  explicitly disclose the 50-student preview cap and link to full tracking.
  Unrelated class placements are excluded. The footer wraps; the minimum-width
  table scrolls within its container. Dates use Vietnam time.
- Known import 404/403 errors have stable codes while preserving legacy messages.
  Invalid Excel headers include a safe column number for localized guidance.
  Unknown backend detail and authored reviewer feedback remain unchanged.
- Packaging explicitly forwards the build-time Vietnamese flag. CI reads the
  repository variable VITE_ENABLE_VI_UI, defaulting to false. Enabling a release
  requires true and a new build; this work does not change a live deployment.

### Refinement verification

- 41 i18n tests passed, including URL normalization, multiple placements, partial
  previews, list-level versus row-level validation and unknown-error preservation.
- 2,120 backend Release tests passed, including legacy error contracts, safe
  header metadata and one student enrolled in two classes counted once.
- TypeScript and ESLint passed. Both production flag variants built successfully;
  public-environment on/off/default/invalid tests passed.
- Browser checks against a synthetic API verified production flag off/on, EN/VI
  switching, cross-tab synchronization, reload with filters, 50/51 preview,
  multiple placements, missing lookup/retry, Unassigned scope clearing,
  one-student cancellation and translated not-found errors. The cancellation
  request retained expectedUpdatedAt; no production database or email was used.
- A desktop screenshot records the corrected Vietnamese course dialog. The
  browser viewport capability failed during the final small-screen recheck;
  responsive rules were inspected in source, but the latest refinement still
  needs a visual check at 360/390 px. Earlier implementation checks above are
  retained as historical results, not proof of this final refinement.
- The quality audit still reports 20 findings in unrelated Student pages and the
  production bundle retains its existing chunk-size warning. Physical download
  completion remains a manual check. Historical notification Title/Content are
  authored data; structured multilingual notification templates remain separate
  work rather than an inferred translation or an unplanned schema migration.


## Branch synchronization verification (2026-10-28)

The release preparation merges remote notification updates into the bilingual UI.
Header popover, detail modal, safe-link handling, serialized optimistic actions,
SignalR user mapping and backend notification dispatch remain from the remote
implementation. New notification controls, fallback text and toast messages use
the same English/Vietnamese catalogs. Authored title/content are preserved.

- 43 i18n regression tests passed, including the merged notification bell and
  detail controls, authored content and safe/unsupported destination handling.
- 2,145 backend Release tests passed after synchronization.
- TypeScript, ESLint, public environment tests and both production flag builds
  passed. Runtime dependency audit reported zero vulnerabilities.
- Security regression: 22 passed using bundled Node 24.22.1. The installed Windows
  Node 24.11.1 crashes in the pre-existing patch-copy verification case with exit
  code 3221226505; test sources and dependency safeguards were not weakened.
- Existing Student quality findings and bundle-size warnings remain. The earlier
  small-screen and physical-download verification limitations still apply.
