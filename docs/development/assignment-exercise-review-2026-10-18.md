# Assignment and exercise review

Scope: the pending assignment/library consolidation and exercise-import/editor changes.
Existing visual direction is retained; this is a correctness and compatibility review,
not a new design. Existing saved templates remain reusable through Assignments.

## Fixed findings

- Published saves could revoke exercise approval while leaving the assignment published,
  making the student exercise unavailable. Question changes now require an explicit
  revert to Draft. Closed/past-due exercises are read-only as well.
- Revert-to-Draft was rejected by the command validator. The action is now validated
  and its no-submissions check runs under a parent-row update lock, coordinated with
  the existing submission `FOR SHARE` gate. Existing submissions prevent reverting.
- Word multi-answer parsing used a character class for `and`/`và`, extracting letters
  from separator words. Parse complete separators, reject ambiguous ranges and
  conflicting explicit answer sources, and require exact option sets for grading.
- Reject duplicate/unknown/malformed multiple-choice selections and ambiguous option
  IDs before publication. Student DTOs still omit answer keys and explanations.
- Keep one auto-created draft across upload/settings retries. Lock cancellation and
  saving during admission/upload, retain the reference until settings save succeeds,
  include the exercise version on replacement, and visibly handle cleanup failures.
- Poll imports serially, ignore stale responses, and expose a bounded timeout rather
  than leaving a permanent processing indicator. Removing a selected file also removes
  its automatically created draft; the class is fixed once file admission begins.
- Restore attachment access removed during card extraction. Published attachments are
  read-only; draft uploads/deletes use existing authorized endpoints and confirmation.
- Preserve both original creation modes: online exercises and file-submission-only
  assignments. File-only drafts remain on the list rather than entering the online editor.
- Keep page-size selection available for nonempty single-page assignment lists.
- Reuse the shared action menu and modal focus handling. Preview only the intended
  image crop, not the full teacher source page.
- Match practice feedback to case-sensitive, NFC-normalized server scoring; do not
  mark manually graded questions automatically right/wrong. Use English UI copy.
- Allocate an unused option ID after deleting an option; preserve option labels in
  student views instead of silently relabeling remaining choices.
- Match multiple-choice instructions to the checkbox interaction in Student and
  Mentor views; verify save/reload/submission retains the selected option set.
- Fix mobile editor overflow caused by intrinsic grid/textarea/select widths.
- Propagate worker shutdown cancellation; retain periodic polling as a lost-notification
  fallback.

## Verification and limits

Tests use synthetic HTTP fixtures or mocked persistence/storage. No live student work,
grades, assignment records or production files are changed by the review tests.

Focused regressions cover parser separators/conflicts, exact-set grading, status
validation/locking, import retries, attachment access, keyboard navigation, option IDs,
practice feedback and auto-growing fields at 375–1920px.

Verified locally on the branch after integrating `origin/develop`:

- Backend unit suite: 1,846 passed; no failures.
- Frontend exercise unit tests: 14 passed; dependency security regressions: 22 passed.
- Frontend typecheck and production build passed; changed TypeScript/JavaScript files
  passed ESLint and Prettier. Build retains the existing monitoring chunk-size warning.
- `test:reuse-assignments`: passed, including Student multiple-answer save/reload/submit
  at 375px and 1440px, retained import retries, attachment access, saved templates,
  class/session targets and failure/cancellation behavior.
- `test:exercise-autogrow`: passed at six widths, 375–1920px.
- `test:header-navigation`: passed for five roles at nine widths.
- `test:header-assignment`: passed at six widths, including file-only draft creation,
  retained form/retry data, single-page size controls and notification lifecycle.
- `test:class-pages`: passed all 13 routed page/tab cases, six widths and width sweeps,
  plus focused navigation, modal, roster, material and session regressions.
- `test:routes`: passed the registered SSR route checks.

The Class browser regression now locates the occupancy meter in Students, where the
current `develop` Class workspace places it, rather than assuming it is in Overview.

The repository-wide quality audit still reports 47 pre-existing findings outside this feature
(Student/placement copy, browser storage and direct Axios use). This review does not
claim that the entire repository or live infrastructure is free of defects. PostgreSQL
locking is implemented consistently with the existing persistence contract but is not
validated against a live database by unit tests.
