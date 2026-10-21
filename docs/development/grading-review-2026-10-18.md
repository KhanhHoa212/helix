# Grading review and database verification

## Implemented

- Keep the existing HELIX colors, typography and shared UI controls. The queue uses
  the existing table on desktop and readable submission rows below 1024px.
- Review fetches the latest submission detail before displaying the grading form.
  It displays all submitted text, even without an automatically suggested score,
  and every file's name/size with an authorized signed-file access action.
- Failed detail/file/grade requests expose retry or a useful error. Failed saves
  retain the entered score/feedback. Explicit discard-and-reload resets the form
  even if the server's version has not changed. Closing a dirty form asks first.
- Save and Return remain separate operations. A returned grade's corrections are
  already visible to the Student; the UI states that distinction explicitly.
- Scores enforce the assignment maximum and two decimal places. Corrections require
  a reason, retain history and use the latest submission concurrency token.
- Per the user's explicit decision, submitted work can be graded before the deadline,
  including while a deadline is reopened. Existing Mentor scope, latest-attempt,
  submitted-state and concurrency restrictions remain unchanged.
- Detail DTOs now include the suggested exercise score for the assigned Mentor only;
  Student grade visibility still requires Return, and suggestions remain private.

## Executed verification

- Backend unit suite: 1,850 passed, no failures.
- Typecheck, changed-file ESLint/Prettier, production build and SSR routes passed.
- Grading browser regressions passed at 375, 768, 1024, 1280, 1440 and 1920px:
  plain text/file access UI, detail retry, bounded score, retained failed save,
  explicit reload/discard, fresh version tokens, history and separate Return.
- Assignment/import/reuse browser regressions passed after the grading changes.
- Real PostgreSQL/API/R2 acceptance passed using a newly created disposable database:
  migrations, text/files, actual signed-file download, role/privacy boundaries,
  save before deadline, correction/history, stale edits, simultaneous corrections
  (one HTTP 200 and one HTTP 409), Return/notification persistence and uniqueness.
- Real assignment locks passed: revert waits for a submission `FOR SHARE` lock;
  after obtaining `FOR UPDATE`, it sees the newly committed submission and rejects
  reverting safely. An assignment without submissions can revert after lock release.
- Real browser acceptance (no HTTP interception): login/refresh, read actual response
  and file metadata, correct grade through UI, read the grade back from PostgreSQL,
  reload the browser and verify the saved score/feedback.
- Uploaded verification files and disposable databases were removed, with file
  absence verified. No synthetic records were inserted into the project database.

The opt-in executable and repeatable commands are documented in
`backend/tools/Helix.GradingAcceptance/README.md`.

## Visual review and limits

Evon's probe ran against the real disposable API for the review modal and queue,
at six widths and 55 width-sweep positions each. Screenshots were visually checked.
The mobile horizontally scrolling queue found in the first pass was replaced by
submission rows; the second queue pass no longer reports a scrolling table there.
No body horizontal overflow was measured in either queue pass.

The probe is **not globally clean**. Its modal pass P1–P18 and subsequent queue
pass P1–P20 also include the unchanged shared header/avatar/menu, pagination and
Button primitives. These are not silently counted as fixes:

- P1–P5: apparent 1:1 text/background pairs in shared avatar/hidden navigation.
  The visible screenshots do not show invisible grading text; hidden/overlaid
  header states need separate verification before changing global color tokens.
- P6: shared pagination intentionally wraps on narrow screens; the rows and actions
  remain reachable. Single-page navigation retains the project's existing behavior.
- Modal P7–P10/P18 and queue P7–P10/P20: shared navigation/Button motion reports,
  including probe checks aimed at Tailwind 4 while this project uses Tailwind 3.
  No global animation rewrite was made in this grading task.
- Modal P11–P17 and queue P11–P15/P18–P19: shared-control hover styling reports.
  Existing colors/controls are retained to match the approved Class/Assignments UI.
- Queue P16–P17: shared Classroom/Assessment header hover layout reports. These
  remain a separate shared-header follow-up, not a verified grading fix.
- Probe browser logs include SignalR negotiation being stopped during its repeated
  navigation/teardown. The scripted grading flows have no uncaught page errors.

The configured PostgreSQL session pool has a 15-client limit. Acceptance-host
startup retries hit `EMAXCONNSESSION`; the final verification ran successfully after
stopping the other local API and bounding the disposable pool to three connections.
This is not a production load/capacity test.

Build retains the existing monitoring chunk-size warning. NuGet also reports
existing transitive `System.Security.Cryptography.Pkcs` 10.0.0 advisories; this
grading change does not upgrade unrelated dependencies or claim a clean security
audit. No live mail or import/background workers run in the acceptance host.
