# PDF exercises: local extraction, review, publication

Status: implementation in progress. This document is a checklist, not a claim of completion.

**Acceptance update (2026-09-29): NOT ACCEPTED for automatic conversion of the pilot PDF.** Direct invocation of the current parser on all 20 OCR pages produces **zero questions**. Page images match fresh source rendering on all 20 pages, but this is image preservation, not completed exercise conversion. See [the page-by-page acceptance report](exercise-acceptance-grade4-unit2.md). Earlier manually curated UI previews do not establish automatic conversion accuracy.

**Fix checkpoint 1:** the zero-question result above is the pre-fix baseline. With OCR block coordinates and the limited odd-one-out layout adapter, the pilot now yields **6 unapproved questions / 24 options (Ex8, page 6)**. Local scoring trials: 6/6 correct, 0/6 wrong, 0/6 blank, 5/6 with one omitted. These use a trial key, not official teacher sign-off. Backend suite: **519 passed**. All other pilot exercise formats and live-class acceptance remain unfinished; see the report's update section.

## Acceptance contract

- Learning materials remain downloadable resources; interactive exercises belong to an assignment/class.
- PDF/OCR output is an untrusted draft. Never silently discard pages, questions, pictures or warnings.
- A teacher checks the source alongside the editable exercise, supplies/corrects answer keys, and explicitly approves publication.
- Original PDFs and OCR text may contain answers and are teacher-only. Student responses must not expose keys, explanations or private source URLs.
- Preserve question images when text conversion cannot represent them. Unknown question formats require manual review, not guessed answers.
- Retain the existing hard deadline and assigned-Mentor/active-enrollment authorization. Do not change the reopened-assignment grading policy in this feature.
- Automated objective evaluation is a suggestion for the mentor; existing grade approval/return remains authoritative.
- No automatic publication or claim that every arbitrary PDF converts perfectly.

## Ordered implementation and evidence

1. [x] Baseline backend unit suite and frontend typecheck; record pre-existing failures. Backend baseline: 439 passed. Frontend stale dependencies resolved with lockfile install.
2. [ ] Local PDF extractor: bounded file/page/pixel/text sizes, native text when available, OCR fallback for scans, page provenance, warnings, no external document service.
3. [ ] Synthetic unit fixtures: question boundaries, multiline options, duplicate/missing numbers, answer-key boundaries, empty/scanned content, malformed inputs, timeouts/cancellation.
4. [ ] Assignment exercise schema and migration; durable queued import state; private source storage; optimistic concurrency; retry/restart behavior.
5. [ ] Mentor editor: upload/progress/failure, source preview, editable questions/options/keys/points, manual additions, per-question source reference, review gate.
6. [ ] Publication validation: no unresolved source coverage, missing question text/options/keys, duplicate IDs or invalid points; immutable published version.
7. [ ] Student form: published questions only, accessible controls, progress/unanswered list, persisted drafts, submit confirmation, server deadline enforcement and idempotency.
8. [ ] Objective scoring unit tests; no answer-key exposure in student contracts; preserve manual grading for essays and existing grade-return rules.
9. [ ] Manual acceptance using actual reference PDFs; compare each selected source question, image and answer to the rendered web form. Record discrepancies and fixes, not just OCR confidence.
10. [ ] Regression unit tests, typecheck/build/lint, visual review at desktop/mobile widths; deployment instructions and remaining limitations.

## Unit-test matrix (no integration tests)

| Area | Required cases |
| --- | --- |
| Upload | Valid PDF, zero bytes, wrong signature, spoofed MIME, size boundary, corrupt/encrypted PDF, oversized pages, cancellation |
| Extraction | Native text, scans, blank pages, multiline/Unicode, images, multicolumn ambiguity, no detected questions, mixed answer pages |
| Parsing | Single-choice/true-false/short answer, repeated numbering in separate exercises, missing choices, incomplete question, unsupported layout, answer-key mismatch |
| Access | Other mentor, wrong class, inactive student enrollment, draft source/key access denied, unauthorized publication |
| Review | Explicit source review, invalid key, edits invalidate approval, missing page/figure, stale version, immutable published exercise |
| Student | Draft isolation, unknown/duplicate question IDs, invalid option, submit twice/retry, before/exactly at/after deadline, reopened assignment |
| Scoring | Correct/incorrect/unanswered, decimal points, accepted text variants, no fuzzy answers, manual-only essay, no client-supplied score |
| Failure | OCR unavailable/timeout, storage failure, save failure cleanup, worker restart/retry, no fake success |

Use existing xUnit + Moq + MockQueryable conventions for .NET. Python helper pure logic uses standard-library unittest. Mock OCR/process/storage/DB dependencies in unit tests. Real reference files are local manual acceptance material, never production fixtures committed to the test suite. Do not run the frontend aggregate `npm test` because it includes E2E.

## PDF-to-web acceptance ledger

For each source, record SHA-256, page count, selected page range, source question count, imported count, excluded content with reason, required images/audio, correct-answer correspondence, review status, and screenshot paths. Verify content/order, not identical page layout: the web form is responsive.

Pilot sources already located:

- Grade 4 Unit 2: 20-page scanned PDF, 18,254,298 bytes; image-heavy exercises and separate WAV files. Must not be treated as plain text or silently lose the illustrations. Existing 10 MiB upload limit cannot accept this source unchanged.
- Grade 11 Unit 1 Test 1: separate student/teacher DOCX, 40 MCQs. DOCX is a later input adapter; do not pretend a PDF-only importer supports it.
- Grade 5 files exceed 25 MiB; define bounded import-specific limits rather than removing every upload limit.

## Deployment and safety

- Run local OCR outside the HTTP request, with bounded concurrency/time/memory and no shell interpolation of uploaded filenames.
- Keep temporary working directories private and clean up on failure/cancellation.
- Use existing private storage for source documents; never attach teacher answer PDFs as student-visible assignment attachments.
- Apply shared-database migrations only with explicit approval. User approved on 2026-09-29; `20260929104857_AddAssignmentExercises` applied successfully, then migration listing confirmed no pending migrations. No class/exercise/submission data was created for verification.
- Worker disabled until configured; missing OCR must show an actionable unavailable/failure status, never successful empty conversion.
- Read-only/source matching checks do not prove deployed storage/DB/network integration. Report that verification boundary explicitly.

## Open decisions / limits

- Local OCR chosen by the user on 2026-09-29. No cloud OCR provider or document transfer authorized.
- Existing reopen logic replaces the deadline; leave grade timing unchanged until explicitly decided.
- Audio mapping, legacy `.doc`, handwriting and arbitrary complex layouts require separate coverage; unsupported content blocks publication until manually represented/reviewed.

## Verification checkpoint — 2026-09-29

- Backend: 509 unit tests passed (70 more than baseline), including mocked import processing, review, authorization, answers and scoring. No integration tests run.
- Frontend: 10 pure unit tests passed; TypeScript, targeted exercise ESLint and production build passed after the image-load guard changes.
- Python helper: 10 unit tests rerun and passed; actual local OCR successfully processed all 20 Grade 4 Unit 2 pages. Processing all pages does NOT prove all questions were extracted.
- Confirmed discrepancy: page 1 OCR omits clock digits. Keep the original cropped clock image, do not reconstruct its time from OCR.
- Visual inspection: manually curated page 1 clock question with original word bank, shown in Mentor and Student views at 1440px and 390px. No horizontal document overflow or page JavaScript errors in these four captures. This is a read-only mocked-API visual fixture, not a live upload/submission test or a full-PDF acceptance result.
- Local captures (ignored): `frontend/artifacts/exercise-visual/{Mentor,Student}-{1440,390}.png`. Source page and cropped clock inspected side by side. Original clock reads 6:00 AM and its pixels remain visible on the student form.
- Student submission now blocked until each required question image loads; drafts remain saveable; refreshed signed URLs must load again. Refetch failures preserve the existing form instead of unmounting unsaved answers.
- Database DNS failed intermittently; retry succeeded without changing credentials or disabling transport security. Existing EF warning about `Class.ScheduleSlots` value comparer remains unrelated to this feature.

### Remaining acceptance work — not production-complete

- Compare every intended question/answer/image in the selected real PDF, not merely this one visual excerpt. Complex layouts still require manual entry; teacher review is mandatory.
- Exercise withdrawal/resubmission UI and retention/clearing of structured answers need completion against existing submission policy. Concurrent draft-save/submit behavior needs additional review.
- Verify private storage, queued upload and approved publication using an authorized test class/account before rollout; no real class was used here.
- Source replacement, keyboard-accessible crop editing, in-app unsaved navigation protection and image URL refresh in the Mentor editor remain limitations.
- PDF admission requires configured OCR. The worker also handles native DOCX without OCR. OS-level process memory/network isolation and deployment resource limits are not verified; Python socket blocking is defense in depth, not a sandbox.
- DOCX student MCQ import is now implemented for the verified Hope School source; arbitrary Word layouts, automatic teacher-key import, audio-to-question association and handwriting are not implemented. See `exercise-acceptance-word-hope-unit1.md` and `backend/tools/pdf_import/README.md`.

## Word checkpoint — 2026-09-29

Latest update: [nine-file acceptance and teacher answer detection](exercise-acceptance-word-multiple-files.md), [teacher format](exercise-word-teacher-format.md). Explicit inline keys, numbered key sections and Hope cyan labels are now supported. Statements below about rejecting all teacher documents/no key import describe the earlier checkpoint, not the latest behavior.

- Located actual student/teacher DOCX through the Sheet's Hope School folder. Native reader recovers automatic list labels and underlines, conservatively rejects unsupported content and teacher explanation documents.
- Actual Grade 11 Unit 1 Test 1 HS conversion: 40 questions, 160 choices, six shared passage groups. All 160 option texts checked against source XML in order. No keys inferred or automatically published.
- Mentor accepts DOCX and reviews text sections/downloadable original; Student renders choices and underline markers without interpreting source HTML. No extra database migration required.
- Verification details and explicit limitations: [Word acceptance](exercise-acceptance-word-hope-unit1.md).
