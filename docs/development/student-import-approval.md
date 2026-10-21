# Student import approval

> Updated 2026-10-18: shared representative dataset, batch cancel, batch enrollment,
> and durable outbox delivery are reflected below.

## Product scope

Hope School Representatives submit student data for review. Coordinators and Admins
can approve or reject an entire submission. Approval creates **new Student accounts
in Pending status**; it does not activate accounts or create enrollments.

The import contract supports `.xlsx` only; CSV remains out of scope. Related flows
now exist and are documented by their own contracts: batch enrollment from approved
batches, optional profile updates for existing accounts during approval, and the
Hope School dashboard/program/student-tracking views. The existing Admin direct
import flow retains its own behavior.

Confirmed decisions:

- Every submitted row must be valid. The Representative UI never silently discards
  invalid rows, unlike the existing Admin valid-row import flow.
- A submitted batch is immutable. Rejection requires a reason; corrections are
  submitted as a new batch so the previous decision remains available.
- All Hope School Representative accounts share one dataset: any representative may
  read every Hope School batch and cancel any Pending batch, regardless of who
  submitted it. The submitting account is retained on the batch for audit. Admins and
  Coordinators can read and review all batches.
- Existing accounts are conflicts, regardless of their role/status. This feature
  never merges accounts or interprets an existing account as a new enrollment.
- A batch contains 1–500 rows. Names and email addresses are limited to 150
  characters, phone numbers to 20, filenames to 255, and rejection reasons to 500.
  Uploads use the existing 5 MB limit and the `Students` worksheet/template.

## Workflow and invariants

```text
Upload → Validate → Preview → Submit → Pending
                                        ├─ Approve → Approved + Student/Pending accounts
                                        │              └─ Enroll into class (Coordinator/Admin)
                                        ├─ Reject  → Rejected + written reason
                                        └─ Cancel  → Cancelled (any Representative)
```

Preview does not persist a batch or create accounts. Submit validates the JSON
payload again; client-supplied preview flags are never trusted. Identity, initial
status, and row counts are derived by the server.

Email addresses are trimmed and normalized consistently. Duplicates inside a batch,
in existing users, or in another Pending batch are rejected. A unique pending-email
reservation on the new row table protects concurrent submissions; reservations are
released in the same transaction as approval, rejection, or cancellation. Rows
retain their original Excel row number and gain a stable `CreatedUserId` link on
approval.

Submit carries a `clientRequestId`. Retries with the same owner, key, and normalized
payload return the existing batch. Reusing a key with different data is a conflict.
Changing the source file starts a new request key.

Review and cancel commands carry the exact `expectedUpdatedAt` value returned by the
API. Optimistic concurrency prevents two reviewers from applying competing decisions.
Expected uniqueness/concurrency failures return HTTP 409. All account creation,
row links, reservation releases, and the final batch state are committed together.
If an email becomes registered after submission, approval fails as a whole and the
batch remains Pending; the reviewer can reject it with instructions to correct and
resubmit. Terminal batches cannot be approved or rejected again.

Audit records accompany successful mutations, with actor, batch identifier, UTC
time, and safe decision metadata. Tokens and full student payloads do not belong in
the audit trail. Business history has no delete endpoint.

## API contract

Base path: `/api/student-imports`.

| Method and route | Access | Result |
|---|---|---|
| `GET /template` | Representative | Excel template |
| `POST /validate` | Representative | Row preview and errors; multipart `file` |
| `POST /submit` | Representative | Batch summary |
| `GET /` | Representative / Coordinator / Admin | `PagedResponse` over the shared dataset |
| `GET /{id}` | Representative / Coordinator / Admin | Batch detail and bounded rows |
| `POST /{id}/approve` | Coordinator / Admin | Updated detail; optional `updateExistingProfiles` refresh |
| `POST /{id}/reject` | Coordinator / Admin | Updated detail |
| `POST /{id}/cancel` | Representative | Updated detail; Pending batches only |
| `POST /{id}/enroll` | Coordinator / Admin | Batch enrollment result; capacity-checked |

Submit body: `{ clientRequestId, fileName, rows }`, where each row has
`sourceRowNumber`, `fullName`, `email`, and optional `phone`. Approve body:
`{ expectedUpdatedAt, updateExistingProfiles }`; the flag only refreshes name/phone
of already-existing accounts and never creates an account or enrollment for them.
Reject body: `{ expectedUpdatedAt, rejectionReason }`. Cancel body:
`{ expectedUpdatedAt }`. Enroll body: `{ classId, studentUserIds? }`.

List parameters are `status`, `searchTerm`, `pageNumber` (default 1), and `pageSize`
(default 20, at most 100). Ordering is `CreatedAt DESC, Id DESC`. Detail rows have a
stable source-row order. Filters and paging are included in frontend query keys;
mutations invalidate affected lists/details and clamp an invalid current page.

Summaries expose identifiers, filename, status, count, submitter/reviewer names and
identifiers, timestamps, and rejection reason. Detail also includes row identifiers,
source row numbers, student contact fields, and `createdUserId`. Activation tokens,
password hashes, idempotency hashes, and pending reservations are not exposed.

## Frontend

`features/student-imports` owns shared API contracts and workflow components.
Hope School, Coordinator, and Admin retain role-specific route entry points.

- `/hope-school/import`
- `/hope-school/import/history` and `/hope-school/import/history/:id`
- `/coordinator/import-reviews` and `/coordinator/import-reviews/:id`
- `/admin/import-reviews` and `/admin/import-reviews/:id`

Pages distinguish loading, empty, error, and successful states, handle stale review
conflicts, and disable duplicate actions. The dashboard, program, and student-tracking
views are backed by real API queries, including import, review, and
enrollment/placement status. Import approval is never labelled as activation or class
placement.

## Activation delivery and operations

Activation tokens expire after 72 hours and use the existing single-use activation
flow. Approval inserts durable outbox rows in the same transaction as account
creation, and a background processor delivers them with **at-least-once** semantics:
jobs are claimed with time-limited leases (`FOR UPDATE SKIP LOCKED`), so repeated
delivery is possible after a crash and multiple API instances can process the queue
safely. An Approved batch proves account creation, not email delivery; jobs that keep
failing stay in `failed` status for operators, and Admins can use the existing resend
activation action for pending users.

Outbox claim columns were added by migration `20261018094728_AddOutboxEmailClaimLease`.
Migrations are applied automatically only in the Development environment
(`Program.cs`); production deployments must apply them explicitly, for example with
`dotnet ef database update`, before starting the new build.

## Verification

Unit tests cover validation, dataset access, state transitions, retry behavior,
account contents, conflict handling, audit/outbox ordering, and outbox claim/lease
behavior without a live DB.
Frontend checks cover TypeScript, lint, build, route rendering, and a dedicated
Playwright workflow audit using mocked API responses.

A PostgreSQL concurrency check must additionally exercise two independent requests
for submit/submit and approve/reject, uniqueness conflicts, and transaction rollback.
Mocked unit/browser checks do not prove database isolation or actual SMTP delivery.
