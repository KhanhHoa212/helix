# Shared question catalog: integration and rollout

## Implemented scope

The Coordinator workspace uses `/api/QuestionCatalog` by default. Sample data requires
an explicit development-only `?preview=1`; request failures never substitute sample rows.
Placement and Self-study use separate, shared Coordinator catalogs. Existing Student
Practice and Mentor Class banks are not converted into shared catalogs.

Skills and per-skill label suggestions come from the API. Fixture IDs match the audited database:
Listening 1, Reading 3, Grammar 6, Vocabulary 7. Live forms must not assume these IDs.
Catalog navigation and selection use Skill + CEFR (`PreA1`–`C2`) only. Each question may
carry at most one optional free-text `detailLabel` (up to 60 characters manually, 40 via AI);
editing `detailLabel` on an approved question updates it in place without creating a new
version and records an audit entry. Legacy `learning_objectives` and `content_topics` tables
remain dormant without driving UI filters or selection.

Content has two business states: Draft and Approved. Every active Coordinator can
review content, including their own. Approval derives internal Eligible status and
records an immutable version/review. Editing approved content creates or reopens a
successor draft. The preceding approved version remains available until replaced.
Delete removes a family from future selection without removing pinned content,
answer options, submitted responses or results.

Initializing the shared Placement catalog only prepares the authoring banks. The older
fixed-paper Placement test is retired outright: it cannot be created, edited,
published, deleted or started (`CATALOG_LEGACY_PLACEMENT_RETIRED`), no legacy
Placement bank can be created or edited, and no Placement test is offered to Students
until the adaptive policy is explicitly activated. Its assessments, attempts, answers
and results are never deleted and stay readable in the history screens. The API still
returns an attempt that was already in progress, but no screen opens it.
Activation writes the `LegacyPlacementRetiredAt/By` record on the shared Placement
catalog; that record cannot be silently cleared or moved to another bank. Coordinator
test settings publish the shared delivery policy first and expose a separate activation
confirmation. Neither legacy `Question.IsActive` nor historical assessment links are
mass-updated. The Student learning profile exposes the adaptive entry only after
explicit activation. Approved/Eligible means selectable content; it does not activate
a test.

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

Routing only counts answers given at the level a skill is on, so it is bounded to the
levels the bank can fill: a level with fewer questions than one routing window (four) is
never routed to, and the first and last usable levels are the floor and ceiling at which
a skill settles. The router therefore cannot be held at a level it cannot leave, and the
test ends once every skill has settled instead of running to the maximum. A finished
test that answered enough in every skill yet reached no level reports `notReachedLevel`
(the lowest level tested properly, PreA1 included: "not yet at PreA1" or "not yet at A1"), which is a different
message from "not enough evidence".

A result is saved only once the policy's minimum number of questions is answered. The
Student's Finish is refused below it (`ADAPTIVE_FINISH_TOO_EARLY`; the screen keeps the
button off), **Quit test** ends the attempt as `Cancelled` with no result, and a test
whose time ran out below the minimum is cancelled too. A test that was never returned
to is settled the next time the Student reads availability or starts a test. Cancelled
attempts keep their answers as evidence but are not part of history, the Coordinator
overview or resuming. Resuming is offered only while time remains (availability returns
`resumeExpiresAt`); leaving the page without quitting keeps the test resumable. Cancelling
needs migration `AddCancelledAttemptStatus` (it only widens `ck_attempts_status`); until
it is applied, quitting answers `ADAPTIVE_CANCEL_SCHEMA_REQUIRED` and a timed-out test
keeps the earlier behaviour of a result with insufficient evidence.

After a saved result the Student waits five days before a new test (agreed 2026-11-17).
**While the test itself is being tested the wait is switched off (0 days)**; set
`AdaptivePlacementPolicy.RetakeCooldownDays` back to 5 before it goes to students.
The wait starts when the result is saved, so a cancelled test never starts it, and it
does not hold back a test that is already running. Availability then returns
`reason: ADAPTIVE_RETAKE_COOLDOWN`, `available: false` and `retakeAvailableAt`, and starting
is refused with the same code. The five days are a system constant
(`AdaptivePlacementPolicy.RetakeCooldown`), not a Coordinator policy setting.

No AI summary is requested for a result that has no level and fewer answered questions
than the policy minimum: the server answers `ADAPTIVE_NO_EVIDENCE` without calling the
provider, and the page says there are too few answers instead of showing an error. A
summary written before this rule is still shown.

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
The requested count is a target number of **questions** (1-40 per run). A
reading/listening set is kept whole and counted by the questions inside it, so the
total may pass the target by at most one set. These limits are explicit; partial or
unreadable pages are reported and require acknowledgement.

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

Skill and CEFR choices are honoured. Only the Coordinator's explicit "let AI classify"
choice replaces them; then AI infers skill, CEFR level and an optional short English
`detailLabel` (up to 40 characters, reusing existing in-skill label spelling or `null`)
per question.

One run makes small AI requests (up to 10 questions each) and tops a short result up
with at most two follow-up requests, while the shared 200-second budget allows and each
request adds something new. A failed follow-up keeps what was already gathered; a failed
first request fails the job. The job manifest records how many requests ran, how many
proposals came back and why proposals were dropped (`QUOTE_NOT_IN_SOURCE`,
`SKILL_NOT_SELECTED`, `LEVEL_NOT_SELECTED`, `OPTIONS_INVALID`,
`NOT_VERBATIM`, `DUPLICATE`, `COUNT_LIMIT`); the workspace shows this summary.

A cancelled or failed job that produced nothing is released: the Coordinator can edit
the settings and sources, and the next start creates a new job with a new request key.

Source quotations and copied passages are matched ignoring case, spacing, quotation and
dash styles, numbered blanks and punctuation, but never the words themselves.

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

**AI provider.** The catalog (document extraction, question generation, completion of missing answers and
explanations, quality review) and the placement summary run on the provider named by `Ai__Provider`:
`DeepSeek` (the default) or `Gemini`. The choice is read at startup; an unknown value stops the API. AI Practice
is not part of this switch: it sends the student's recorded speech, which only the Gemini integration accepts, so it
keeps using `Gemini__ApiKey` whichever provider the catalog uses. The one exception is the two AI practice question
sets (a set about a skill and a set from the student's recorded mistakes): they are text in and JSON out, and have a switch
of their own, `Ai__PracticeProvider` (`DeepSeek` by default, or `Gemini`; an unknown value stops the API, and a failing
provider is never replaced by the other one silently). They share `DeepSeek__ApiKey`, `DeepSeek__Model` and
`DeepSeek__BaseUrl`, and `DeepSeek__PracticeThinking` (default `false`) turns reasoning on for them.

DeepSeek is configured with `DeepSeek__ApiKey`, `DeepSeek__Model` (default `deepseek-flash`), `DeepSeek__BaseUrl`
(default `https://api.deepseek.com`; https only, http is accepted for localhost), `DeepSeek__TimeoutSeconds`,
`DeepSeek__GenerationTimeoutSeconds` and `DeepSeek__MaxOutputTokens` (default 32,000; reasoning tokens count against it;
quality review and the placement summary use at most 16,000). DeepSeek's documentation names the V4.1 Flash model
`deepseek-flash`; `deepseek-v4-flash` is still accepted but retired, and a name the endpoint does not know (for
example `deepseek-v4.1-flash`) is rejected and reported as `CATALOG_AI_MODEL_UNAVAILABLE`. Requests use `/chat/completions`
with `response_format: json_object` and a per-task reasoning switch: `DeepSeek__ExtractThinking` (default false, because
extraction mostly copies text), `GenerateThinking` (true), `CompleteThinking` (true, each question is solved before the
source key is compared), `ReviewThinking` (false) and `FeedbackThinking` (false). The temperature is only sent when
reasoning is off, because it has no effect otherwise. Transient failures (HTTP 429, 5xx, a dropped connection) are
repeated up to `DeepSeek__TransientRetryCount` times (default 2, never more than 3) inside the request's time budget.
An empty prepaid balance (HTTP 402) is reported as `CATALOG_AI_BALANCE_EXHAUSTED`, with a message asking an administrator to add credit. The prompts, result rules and error codes are
the same on both providers.

**Speed.** Measured on a third-party OpenAI-compatible gateway for DeepSeek: it ignored `thinking: disabled` and still
spent about 3,300 reasoning tokens on a ten-question review (33 s, and timeouts on longer sets), but honoured
`reasoning_effort: none` (0 tokens, 7 s). With reasoning off the client therefore sends both fields; set
`DeepSeek__SendReasoningEffortNone=false` if a gateway rejects the second one. The same review of ten questions went
from 120 s to 20 s. Large quality checks are split into batches of eight questions and `DeepSeek__ReviewConcurrency`
(default 3; `Gemini__ReviewConcurrency` defaults to 1) of them run at once: 24 questions took 38 s one batch at a time
and 14 s three at a time. Completion batches (up to 20 questions each) also run in parallel, three at a time, inside one
shared time budget. Twenty completed questions took 19 s with reasoning on and 14 s with it off, with identical
answers; `DeepSeek__CompleteThinking=false` is the faster choice if answers prove equally good on your documents.

Approving many proposals used to save each draft with its own request (about 35 database round trips each, mostly to read
the saved entry back) and to check one group before saving the next. Drafts are now saved by one request per group of up
to 20 (`POST .../document-jobs/{id}/proposals/drafts`; all or nothing, and the page falls back to saving one at a time
to find a proposal that cannot be saved), the AI check of one group runs while the next group is being saved, and groups
are eight proposals. The model often cited a reading passage once per question and every citation was attached to every
question; the server now drops repeated quotations and keeps at most three per place in the source, and the page shows one
source chip per place. Database round trips dominate when the API runs far from the database (each query cost about
80 ms from a laptop to a remote database); deploying the API in the same region as the database shrinks that part most.

Switching providers keeps earlier quality checks: a cached check is reused for unchanged content whatever model
produced it, so only new or edited content is reviewed by the new provider.

The notes below describe the Gemini provider.

Configure the existing `Gemini__ApiKey`, `Gemini__Model` and `Gemini__TimeoutSeconds`
(quality checks). Question generation uses `Gemini__GenerationTimeoutSeconds` (default
120, capped at 180); the larger of the two values applies to generation. Generation
timeouts report `CATALOG_AI_GENERATION_TIMEOUT`, separate from the quality-check timeout.

Measured on gemini-2.5-flash, unbounded "thinking" dominated request time (about 6-10k thinking tokens against
about 4-7k answer tokens for 10 questions), and one run spent 15,986 of its 16,000 output tokens and came back
incomplete. The output limit counts thinking tokens, so it is now 32,000. `Gemini__ExtractThinkingBudget` defaults to
0 (extraction measured about 2x faster with the same extracted passages and questions) and
`Gemini__GenerateThinkingBudget` defaults to -1 (provider default) until generation quality under a cap has been
checked; set it to a positive number to cap it. Both apply to gemini-2.5-flash models only.

Provider failures keep distinct codes: `CATALOG_AI_QUOTA_EXHAUSTED` (a daily quota, for example the Free Tier limit of
20 generate requests per day per model), `CATALOG_AI_RATE_LIMITED` (a per-minute limit), `CATALOG_AI_UNAVAILABLE`
(5xx), `CATALOG_AI_ACCESS_DENIED` and `CATALOG_AI_MODEL_UNAVAILABLE`. One document run makes 1-3 requests and one
quality check makes 2 requests per batch of up to 8 questions, so a small daily quota is used up quickly.
Unavailable/invalid AI output leaves content in Draft. Private R2 reads require current
Coordinator authorization; files are protected while historical catalog rows reference them.
Provider arrays containing null members, duplicate solution keys and incomplete review
responses cannot become valid content/reviews; overlong or non-alphanumeric AI `detailLabel`
suggestions are normalized or cleared to `null`. A document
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

### Migrations added after that deployment

Four later forward migrations (November 2026) are **not** covered by the record above.
Their status on the retained shared database is recorded after the list; any other database
must apply them deliberately:

1. `20261107152315_CompleteStudentPlacementFlow` creates `placement_item_presentations`
   (immutable per-item exposure records) and `placement_result_feedback` (AI feedback with
   lease and evidence fingerprint), plus the `guard_placement_item_presentation` trigger.
   The trigger rejects updates and deletes, and only accepts an insert for a delivered block
   of an open `adaptive-placement-rule-v2` attempt once every earlier item in that block has
   a response.
2. `20261107180000_ClarifyCatalogClassification` replaces `catalog_validate_question` and
   `catalog_set_is_eligible`: a context topic is required for every skill except Grammar.
   It also adds the learning objective `GRM-TENSE-PAST-PERF` (`ON CONFLICT DO NOTHING`).
3. `20261110190000_RelaxCatalogClassification` relaxes question classification:
   primary learning objective and topics become optional management labels. Selection for
   adaptive placement testing and practice pools is based strictly on Skill + CEFR level.
   Replaces `catalog_validate_question` and `catalog_set_is_eligible` functions.
4. `20261111032441_AddQuestionDetailLabels` creates the `question_detail_labels` table
   (primary key `question_id`, indexed `(bank_id, skill_area_id, label_key)` for
   case- and diacritic-insensitive search and Top 50 per-skill suggestions) and backfills
   labels from existing `question_objectives` rows (`is_primary = true`) using
   `learning_objectives.label_en`. Legacy `learning_objectives` and `content_topics` tables
   remain intact in a dormant state.

None of these migrations changes existing approved questions, and all have no `Down` by design
(`NotSupportedException`: use a forward repair migration). Startup still refuses pending
migrations, so the shared upgrade follows the same rule as above: a reviewed backup, a
rehearsal on a restored copy and the owner's explicit approval.

**Shared database record (2026-11-11).** Migrations 1 and 2 were already in the shared
history when it was inspected that day. Migrations 3 and 4 were applied after the owner's
explicit approval, in one transaction, following a `pg_dump` backup and a rehearsal on a
restored copy (PostgreSQL 17, `public` schema only). The transaction verified that the data
digest (row count and md5) of the 95 existing application tables was unchanged, that history
grew by exactly two entries and that the backfill produced the expected 12 labels, and it
would have rolled back otherwise. The `CATALOG_SCHEMA_REQUIRED` guard now passes. A
transactional rollback script that restores both SQL functions, drops the new table and removes
the two history rows was proven on the restored copy, but it does not undo labels or
questions added after the deployment; for those, use a fresh backup.

Open item: the shared history also contains `20261109131833_AddAssignmentAiFeedbackTables`
and `20261110094508_AddAudioMaterialType`, which belong to other branches. Until those
migrations are present in this branch's code, local startup reports `DATABASE_BASELINE_MISMATCH`.
Startup initialization only runs in Development, where the error is logged and ignored; other
environments apply migrations explicitly and run no such check. Merge the owning branches
before the next shared deployment so the migration chain is complete.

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
