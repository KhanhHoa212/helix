# Student import approval

## Product scope

Hope School Representatives submit student data for review. Coordinators and Admins
can approve or reject an entire submission. Approval creates **new Student accounts
in Pending status**; it does not activate accounts or create enrollments.

The first release supports `.xlsx` only. CSV, enrollment/class placement, requests
to update existing students, school-wide delegation, and program/report access are
separate features. The existing Admin direct import flow retains its own behavior.

Confirmed decisions:

- Every submitted row must be valid. The Representative UI never silently discards
  invalid rows, unlike the existing Admin valid-row import flow.
- A submitted batch is immutable. Rejection requires a reason; corrections are
  submitted as a new batch so the previous decision remains available.
- Representatives see only batches submitted by their own account. Admins and
  Coordinators can read and review all batches. Replacing a Representative does not
  automatically transfer ownership of that account's historical submissions.
- Existing accounts are conflicts, regardless of their role/status. This feature
  never merges accounts or interprets an existing account as a new enrollment.
- A batch contains 1–500 rows. Names and email addresses are limited to 150
  characters, phone numbers to 20, filenames to 255, and rejection reasons to 500.
  Uploads use the existing 5 MB limit and the `Students` worksheet/template.

## Workflow and invariants

```text
Upload → Validate → Preview → Submit → Pending
                                        ├─ Approve → Approved + Student/Pending accounts
                                        └─ Reject  → Rejected + written reason
```

Preview does not persist a batch or create accounts. Submit validates the JSON
payload again; client-supplied preview flags are never trusted. Identity, initial
status, and row counts are derived by the server.

Email addresses are trimmed and normalized consistently. Duplicates inside a batch,
in existing users, or in another Pending batch are rejected. A unique pending-email
reservation on the new row table protects concurrent submissions; reservations are
released in the same transaction as approval/rejection. Rows retain their original
Excel row number and gain a stable `CreatedUserId` link on approval.

Submit carries a `clientRequestId`. Retries with the same owner, key, and normalized
payload return the existing batch. Reusing a key with different data is a conflict.
Changing the source file starts a new request key.

Review commands carry the exact `expectedUpdatedAt` value returned by the API.
Optimistic concurrency prevents two reviewers from applying competing decisions.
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
| `GET /` | Representative / Coordinator / Admin | Scoped `PagedResponse` |
| `GET /{id}` | Representative owner / Coordinator / Admin | Batch detail and bounded rows |
| `POST /{id}/approve` | Coordinator / Admin | Updated detail |
| `POST /{id}/reject` | Coordinator / Admin | Updated detail |

Submit body: `{ clientRequestId, fileName, rows }`, where each row has
`sourceRowNumber`, `fullName`, `email`, and optional `phone`. Approve body:
`{ expectedUpdatedAt }`. Reject body:
`{ expectedUpdatedAt, rejectionReason }`.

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
conflicts, and disable duplicate actions. The dashboard uses real navigation and
scope explanations; enrollment metrics remain unavailable until supported by real
data. Import approval is never labelled as activation or class placement.

## Activation delivery and operations

Activation tokens expire after 72 hours and use the existing single-use activation
flow. Email is dispatched only after commit and remains best-effort in this MVP;
process termination or SMTP failure can prevent delivery. An Approved batch proves
account creation, not email delivery. Admins can use the existing resend activation
action for pending users. Automatic durable delivery/outbox is outside this release.

Only the two import tables are added by the migration; existing accounts and
academic records keep their current schema. Apply migrations using the project's
normal deployment procedure before exposing the new routes.

## Verification

Unit tests cover validation, identity/ownership, state transitions, retry behavior,
account contents, conflict handling, and audit/email ordering without a live DB.
Frontend checks cover TypeScript, lint, build, route rendering, and a dedicated
Playwright workflow audit using mocked API responses.

A PostgreSQL concurrency check must additionally exercise two independent requests
for submit/submit and approve/reject, uniqueness conflicts, and transaction rollback.
Mocked unit/browser checks do not prove database isolation or actual SMTP delivery.
