# Question catalog implementation checkpoint

## Scope and deployment state

This worktree prepares the **M1–M4 database/model layer**. It does not yet implement the complete catalog-authoring API, adaptive selection engine, student UI, or competency projection. No shared DB migration, seed, history repair, commit, push, or merge has been performed.

Four new **unapplied** migrations are intentionally additive:

| Migration | Scope |
| --- | --- |
| `20261104024258_AddQuestionCatalogFoundation` | 14 content/taxonomy/source tables, conservative legacy backfill and scope/review guards. |
| `20261104024607_AddQuestionSetVersions` | Three group/membership/review tables for shared Reading/Listening material. |
| `20261104071732_AddVersionedLearningDelivery` | 13 tables for blueprint policies, attempt snapshots, allocations, responses, evaluations, audio access, exposure and study sessions. |
| `20261104073827_AddSelfStudyJourney` | Five activity/review/plan tables, with progress links on the new study/delivery tables. |

The 35 new tables extend the existing schema. Assessment configuration, attempt policy and result estimates use separate extension tables, avoiding new columns in the legacy assessment/result tables. Historical IDs, options, answers, grades and current readers are preserved. All new foreign keys restrict deletion; automatic destructive rollback is deliberately unsupported.

## Catalog and review lifecycle (M1/M2)

- Separate Coordinator-managed Placement and Practice catalogs share taxonomy and technical infrastructure. Student-owned Practice workspaces remain separate.
- Stable learning objectives and content topics have bilingual display labels. Sources retain document version, segment/page location and generation/import-job provenance.
- Logical stimuli have immutable Reading/audio versions. Ordered question sets bind several question versions to one stimulus and one bank. A group cannot contain two versions of the same logical question.
- Draft content/options/tags/groups can be edited. Submitting for review seals content and computes an authoritative hash from stored content and ordered members.
- An active Coordinator must record a decision against that exact hash. Decisions are append-only. Reviewed content is corrected through a successor version rather than overwritten.
- Child writes lock their parent to serialize edits against sealing. Scope foreign keys, protected families, topic/objective identities and cycle checks prevent cross-bank or semantic corruption.
- `catalog_set_is_eligible(set_id, pilot=false, pinned=false)` checks catalog, purpose, approval, child eligibility, objectives/topics and stimulus availability. Regular selection excludes Pilot and Suspended content. A reviewed activity may pin an older eligible group; pinning does not bypass suspension or purpose isolation.
- Legacy backfill is marked `LegacyUnreviewed` / `Unvalidated`, with unknown target CEFR. Reconstructed current content cannot recover edits that occurred before old attempts; it is never auto-approved or calibrated.
- The legacy practice generator excludes Placement/Class/student-owned source banks and rejects insufficient pools. It has not been switched to the versioned reader.

## Versioned delivery (M3)

- `placement_blueprint_versions` stores explicit coverage, routing, stopping, time/audio and release policies with schema/algorithm versions. Publishing requires a valid active catalog and explicit bounds; synthetic test values are not product CAT defaults.
- `assessment_delivery_configs` binds a legacy assessment container to a published policy. `attempt_delivery_snapshots` copies canonical server policy at start, preserving it against later changes.
- `delivery_blocks` belong to exactly one assessment attempt or study session. `delivery_items` pin the full ordered group, question versions, points and an exact permutation of option keys. A block cannot be delivered with missing members.
- Draft answers can be autosaved. Submitted responses and option selections retain their exact version; duplicate final answers are rejected. Revisions, uniqueness keys and request keys support transactional retry/conflict handling in the future API.
- `response_evaluations` preserves grading revisions. Published objective scores must match the sealed answer key under the implemented `objective-v1` policy. AI evaluations remain provisional; human publication requires an active Mentor. Endpoint-level class/ownership authorization remains required when these routes are built.
- `result_estimates` represents insufficient evidence without inventing A1 or zero points. Scores are nullable pairs, and any estimate retains its method and evidence summary. CEFR estimation/calibration is not implemented by these tables.
- Audio grants are tracked per shared stimulus/block with idempotent request keys. Failed grants do not consume a successful play. A grant records authorized access, not proof that a learner listened or understood.
- `student_content_exposures` links delivered question families/stimuli to the actual learner and block; this is exposure provenance, not a mastery claim.

## Continuous self-study (M4)

- Reviewed `learning_activity_versions` contain ordered Explanation, Stimulus, Practice and Review steps; groups must belong to the self-study catalog. Review seals the lesson and its material references.
- `student_learning_plans` stores the goal, preferences, profile-basis revision and state. `student_plan_steps` pins an activity version and recommendation reason, optionally linking to an earlier review step.
- `study_sessions` retains the owner, plan, current plan step and pause/resume state. Blocks also pin the exact plan/activity step so history remains attributable after moving on.
- Changing a skill preference or pausing does not erase the current step or saved answers. Future recommendations may change; started/finished activity versions and submitted answers remain fixed.
- Completing a plan step requires its practice blocks to be submitted. Open blocks must be resolved before switching or skipping. A browser resume experience, recommendation service and per-explanation navigation cursor are not yet implemented.

## Existing AI data and M5 dependency

The read-only DB audit confirms existing `learning_events`, `student_skill_states`, `question_calibrations`, `review_items`, `review_logs`, `student_ai_memories` and `ai_invocations`. These are not duplicated or dropped by this change.

In particular, current events have source/type/skill/payload/idempotency fields; skill states store skill/grammar keys, mastery/confidence/rating/counters; calibrations are keyed by legacy QuestionId. They currently lack the versioned response/objective/projection linkage required by this design. The next stage must reconcile their original source, then add nullable source-version/objective/evaluation links, revisioned projections and version-specific calibration through forward migrations. Existing values must not be silently reinterpreted as new evidence or validated CEFR.

The intended boundary remains: original answers and Mentor grades → versioned evidence/evaluation → rebuildable competency projection → AI-facing memory. Provisional/unreleased results must not be promoted into final competency evidence. No new writer has been enabled on this path yet.

## Shared rollout and M0

The inspected shared DB has 46 applied migration IDs and additional schemas from other branches. Five missing sources were located on Monitoring/Mentor branches. The sources for `AddAiPracticeEntities`, `AddAiObservability` and `AddLearningTwinCore` are still absent from this checkout. The user will provide an update when those sources are pushed; no repeated source request is needed.

Startup/catalog guards retain the history mismatch check. Do not rename a different migration to impersonate an applied ID, insert history rows, or drop AI tables. Reconcile the owning migrations/models and regenerate/review these **unapplied** migrations against the accepted baseline before shared rollout. Two original Learning Profile migrations now have discovery metadata only; their historical Up/Down SQL is unchanged.

## Validation and remaining work

Native PostgreSQL acceptance creates and drops only a uniquely named database inside a dedicated temporary cluster. It tests the complete locally available source chain, synthetic legacy preservation, review/concurrent sealing, Reading/Listening groups, delivery snapshots/answer keys, audio limits, result nullability and self-study pause/resume/progression. It does not prove an upgrade of the unreconciled shared DB.

The optional PGlite smoke test uses `--catalog-script` for M1/M2 only. `--script` exports all new migrations for offline review; use the native runner for M3/M4 behavior. Unit checks also verify model/snapshot consistency and compatibility boundaries.

Remaining implementation: authoring/taxonomy/review endpoints, import/generation workers and secure previews; transactional start/save/submit/grade readers and handlers; adaptive routing and validated estimation; student self-study/recommendation UI; M5 evidence/profile/calibration integration; and M6 restore rehearsal/cutover. Coordinator UI prototypes elsewhere in the worktree are separate and do not make the new DB path operational.

See `backend/tools/Helix.CatalogAcceptance/README.md` and `backend/tools/Helix.SchemaAudit/README.md` for commands. Verification counts are recorded after the final run below.

## Verification on 2026-11-04

- API build: passed, zero errors; the existing duplicate Pkcs package warning remains.
- Assessment/AI unit tests: **109 passed**. Full suite: **2,219 passed / 6 failed / 2,225 total**. The six failures are the previously reproduced Rebuild Sessions handler/validator cases; those implementations were not changed.
- Native PostgreSQL 17: the complete **42-migration local source chain** and synthetic legacy upgrade passed, including concurrent catalog sealing, delivery and study progression scenarios. Disposable acceptance databases were dropped in finally.
- M1/M2 PGlite smoke test and unknown-history rollback: passed. EF model/snapshot consistency passed in the focused unit run.
- Final shared metadata audit was read-only: **53 tables, 46 applied IDs, 42 source IDs, 8 unknown applied IDs, 4 new pending migrations**. No shared schema/data/history update was made.
- Backend/document whitespace check passed. A full worktree check reports an unrelated trailing blank line in the concurrently edited frontend assessment types file; frontend changes were preserved.
- No commit, push or merge. Runtime API/UI cutover and competency writers remain disabled/unimplemented as described above.
