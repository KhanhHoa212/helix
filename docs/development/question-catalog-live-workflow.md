# Shared question catalog: integration and rollout

## Implemented scope

The Coordinator workspace uses `/api/QuestionCatalog` by default. Sample data requires
an explicit development-only `?preview=1`; request failures never substitute sample rows.
Placement and Self-study use separate, shared Coordinator catalogs. Existing Student
Practice and Mentor Class banks are not converted into shared catalogs.

Skills and taxonomy come from the API. Fixture IDs match the audited database:
Listening 1, Reading 3, Grammar 6, Vocabulary 7. Live forms must not assume these IDs.

Content has two business states: Draft and Approved. Every active Coordinator can
review content, including their own. Approval derives internal Eligible status and
records an immutable version/review. Editing approved content creates or reopens a
successor draft. The preceding approved version remains available until replaced.
Delete removes a family from future selection without removing pinned content,
answer options, submitted responses or results.

Initializing the shared Placement catalog only prepares the authoring banks. Existing
Student Placement tests keep accepting new attempts. Retirement requires a separate
`LegacyPlacementRetiredAt/By` rollout record on the shared Placement catalog; that
record cannot be silently cleared or moved to another bank. Coordinator test settings
publish the shared delivery policy first and expose a separate activation confirmation.
Neither legacy `Question.IsActive` nor historical assessment links are mass-updated.
The Student learning profile exposes the adaptive entry only after explicit activation.
Approved/Eligible means selectable content; it does not activate a test. Existing
legacy attempts/results remain readable after cutover.

## Adaptive Placement delivery

Coordinator manages one global versioned policy from the Placement catalog, rather
than assembling individual tests. Check the four-skill pool and starting-level
coverage, publish, then explicitly activate. Pool validation preserves whole
Reading/Listening sets and enforces the question budget. Publishing equivalent
settings does not create a new version or another attempt allowance. Changes create
a new policy version; in-progress attempts retain their pinned policy and content.

The confirmed initial parameters (2026-11-06) are A1, 16–32 questions, at least four
per skill, 30 minutes and two audio-access grants per Listening group. The existing
UI preset already matches these values. They remain editable and have not been
activated on the shared database. Other routing thresholds and the current limit
of one attempt per published policy version remain implementation settings to review
before activation; this parameter confirmation does not approve those separately.

The Student route `/student/placement/adaptive/:attemptId` resumes the saved current
group. Answers autosave; next-group submission commits an immutable response and
evaluation. Per-student transaction locks, revisions and idempotency protect against
stale tabs, double starts and duplicate submissions. Reading passages/audio remain
grouped; audio grants share one counter across that group. A lost audio response can
be retried with the same request key. Signed audio URLs are short-lived, but access
grants do not enforce an exact count of playback of already downloaded audio.

Selection starts at the configured level, balances Grammar/Vocabulary/Reading/Listening,
and adjusts levels from recent response windows. Already exposed question families,
exact fingerprints and shared passages/audio are excluded. It stops after stable
minimum coverage, the maximum budget, pool exhaustion, timeout or Student completion.
This is a transparent rule-based first version, **not a statistically calibrated CAT**.
It does not generate live questions or rely on AI to decide objective scores.

Running attempts never expose answer keys, explanations, source storage keys or
Listening transcripts. The server timer continues while the Student is away. After
timeout, only answers already saved on the server can be graded; late payloads cannot
change the result. Students access only their own attempts/results. Coordinators
can inspect results; Mentor and Hope Rep result access is not added by this phase.

Immutable `ResultEstimate` evidence retains the method/policy, delivered skill/band
counts and raw points. Insufficient evidence stays explicit; no default CEFR/course
level is invented. The displayed provisional band means supported **question difficulty**,
not certification or automatic class placement. Coordinator results/history combine
legacy and adaptive attempts, with detail routed to the appropriate result contract.
When adaptive results exist, the overview uses Student count instead of an average
of percentages from different question difficulties.
Program filters include this global Placement evidence for Students with an active
enrollment in the selected program; overview, progress and history use that scope.

The shared AI practice context receives only aggregate Placement evidence alongside
existing learning memory. Protected questions/keys are not sent into self-study prompts;
effective global level, Speaking data and Mentor judgments are not overwritten.

## Document intake and review

One workspace supports Extract existing questions and Propose new questions. It
reads text PDFs, DOCX, UTF-8 TXT and Markdown. Limits: 20 MB/file, 100 PDF pages,
120,000 extracted characters/file, five selected sources and 80,000 characters/run.
Generation requests at most 20 entries/40 questions. These limits are explicit;
partial or unreadable pages are reported and require acknowledgement.

PDF reading uses PdfPig 0.1.13 without OCR. DOCX reuses the safe package loader from
the existing Word service, independently of Mentor worksheet parsing. Image-only
PDFs are rejected. Layout, tables, images and automatic numbering need comparison
with the original. Document storage has a dedicated 20 MB bound; ordinary uploads
retain their configured limit.

Sources, extracted segments, settings, provider/prompt metadata and proposals are
persisted. Generation runs during an explicit HTTP request with a five-minute lease;
there is no autonomous catalog worker. After interruption, retry the same job. Ready
jobs return their existing result. Cancellation prevents late results from replacing
the cancelled state. Proposal saving and its idempotency mapping commit together.
Intermediate editor changes still require Save draft; unsaved edits are not autosaved.

Extract mode checks copied question/option text against the source. Without verified
explicit answer-key evidence, options remain unmarked. Explanations require review.
Listening proposals need an actual recording before saving. Neither mode approves
content automatically. Saved content retains job/segment/quotation references.

Approval requires structural validation and a completed AI review of the current
fingerprint. The first AI pass solves without the proposed answer/explanation; the
second reviews the explanation. Exact approved duplicates across banks block approval.
Similar wording among the latest 500 cross-bank questions and shared passage/audio
produce warnings. Warnings and evidence are shown, with a review note required to
approve them. Listening audio/transcript agreement still requires human listening.
AI review does not certify accuracy or statistically calibrate CEFR difficulty.

Configure the existing `Gemini__ApiKey`, `Gemini__Model` and `Gemini__TimeoutSeconds`.
Unavailable/invalid AI output leaves content in Draft. Private R2 reads require current
Coordinator authorization; files are protected while historical catalog rows reference them.
Provider arrays containing null members, duplicate solution keys, incomplete review
responses and foreign taxonomy IDs cannot become valid content/reviews. A document
run that discards malformed proposals reports a partial result for human review.

## Database deployment gate

Three new forward migrations follow the four pending catalog/delivery migrations:

1. `20261106013040_AddSharedCatalogAuthoring`
2. `20261106024331_AddCatalogDocumentMetadata`
3. `20261106062928_SeparateCatalogPreparationFromPlacementCutover`

Six historical migration pairs have been restored byte-for-byte from their original
Git commits (Monitoring, manual attendance, per-row import review and teaching workflow
schema). Their feature implementations are not backported by copying migration files;
existing tables and module-owned extra columns remain intact.

The owner confirmed that the source of `AddAiPracticeEntities`, `AddAiObservability`
and `AddLearningTwinCore` was intentionally removed. Their actual applied history rows
and database data are preserved. `RetainedMigrationHistory` explicitly recognizes only
those three IDs and verifies their complete audited table/column/type footprint; it
does not introduce fake empty migration classes. Partial history or an incompatible
footprint fails closed, and other unknown migration IDs still block deployment.

The unapplied Foundation now supports the complete 44-migration source baseline or
that baseline plus the three retained entries (47). A restored copy of the shared
public schema passed the seven-migration upgrade, with unchanged data digests for
all 52 existing application tables. A fresh database also passed the complete source
chain. This establishes technical compatibility, not permission to deploy.

**Shared upgrades are explicit operations.** Startup refuses pending migrations and
skips development seeding for this retained shared history. A reviewed, matching
backup and successful rehearsal must precede the shared deployment. Do not rewrite
applied migration bodies, delete/fabricate history rows or reset the shared DB.

After the owner's explicit approval on 2026-11-06, the seven reviewed migrations were
applied atomically to the shared DB. All 52 existing application-table data digests
were unchanged. The shared DB now has 54 applied entries (51 source migrations plus
the three retained AI entries), no pending migrations and a compatible authoring
schema. The logged-in Coordinator initialized the two shared banks through the real
UI. Both Placement and Self-study load successfully; they start empty, while old
questions/results remain in their original scope. No Student policy was published
or activated by this deployment, and general development seeding was not run.
The API returns `CATALOG_SCHEMA_REQUIRED` until the complete authoring schema exists.

## Verification

- `npm run typecheck`, `npm run lint`, `npm run test:quality`, `npm run test:i18n`.
- Existing catalog/AI workspace Node and browser regression scripts.
- `node scripts/catalog-live.browser.mjs`: real frontend API contracts with isolated
  HTTP fixtures, server skill IDs, review warnings, document recovery, language persistence.
- `node scripts/adaptive-placement.browser.mjs`: actual Student/Coordinator components
  with isolated HTTP contracts; save/resume, retry, audio access, insufficient evidence,
  explicit activation, EN/VI and mobile/desktop layouts.
- `dotnet test backend/tests/Helix.UnitTests/Helix.UnitTests.csproj`.
- `dotnet run --project backend/tools/Helix.CatalogAcceptance -- --native`: complete
  migrations and real handlers on the dedicated temporary PostgreSQL listener only.
  The runner rejects another data directory and uses an isolated disposable database.

Browser/native acceptance tests stub external AI and object storage. They do not
establish the educational quality of a live model response or perform a real R2 upload.

The explicit provider smoke tool is separate from unit/native tests:

```powershell
dotnet run --project backend/tools/Helix.CatalogProviderSmoke -- --env-file backend/.env --storage --ai
```

It sends only its own small English grammar fixture. Storage testing uploads one
random object, compares SDK and signed-URL reads, then deletes only that exact key
and verifies deletion. AI testing requests one extraction, one generated question
and a two-pass review; configuration/credentials are never printed. Exit 2 means a
provider was skipped because configuration is missing, not a successful end-to-end run.
This tool has no database input. It does not replace testing real documents through
the full frontend/API/database workflow or a human assessment of educational quality.

On 2026-11-06 the R2 smoke check passed including cleanup. Gemini was skipped because
`Gemini__ApiKey` was not configured in the inspected environment. No shared DB migration
or automatic data deletion was performed.
