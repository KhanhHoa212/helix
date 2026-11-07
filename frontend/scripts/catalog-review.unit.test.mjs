import assert from "node:assert/strict";
import { before, after, test } from "node:test";
import { createServer } from "vite";
import { fileURLToPath } from "node:url";
let vite, review, directory, model, seed, preview, ai, aiModel;
before(async () => {
  vite = await createServer({
    root: fileURLToPath(new URL("..", import.meta.url)),
    cacheDir: "artifacts/catalog-review-unit/.vite",
    server: { middlewareMode: true, hmr: false },
    appType: "custom",
  });
  const load = (p) =>
    vite.ssrLoadModule("/src/features/coordinator/assessments/" + p);
  review = await load("review/catalogReviewModel.ts");
  directory = await load("directory/catalogDirectoryModel.ts");
  model = await load("editor/catalogEditorModel.ts");
  seed = await load("catalogSeedData.ts");
  ({ catalogPreviewStore: preview } = await load(
    "preview/catalogPreviewStore.ts",
  ));
  ({ aiWorkspaceStore: ai } = await load("ai/aiWorkspaceStore.ts"));
  aiModel = await load("ai/aiWorkspaceModel.ts");
});
after(async () => vite?.close());
function validQuestion(bank = "Practice") {
  const q = model.blankQuestion(bank, "Grammar", 1011, "A2", [1]);
  q.prompt = "Choose the correct answer for this temporary arrangement.";
  q.options.forEach((o, i) => {
    o.content = ["meet", "are meeting", "met", "have met"][i];
    o.isCorrect = i === 1;
  });
  q.explanation.rationale =
    "The situation is temporary, so the present continuous is appropriate.";
  return model.questionPayload(q);
}
test("only two approval filters; legacy drafts map to Draft and archived is never Draft", () => {
  assert.deepEqual(directory.CATALOG_REVIEW_STATES, ["Draft", "Approved"]);
  for (const state of ["Draft", "InReview", "NeedsChanges", "LegacyUnreviewed"])
    assert.equal(review.catalogApprovalStatus(state), "Draft");
  assert.equal(review.catalogApprovalStatus("Approved"), "Approved");
  assert.equal(review.catalogApprovalStatus("Retired"), null);
  for (const status of ["InReview", "NeedsChanges", "LegacyUnreviewed"])
    assert.equal(
      directory.readDirectoryFilters(new URLSearchParams({ status }))
        .reviewStatus,
      "Draft",
    );
  assert.equal(
    directory.readDirectoryFilters(new URLSearchParams({ status: "Retired" }))
      .reviewStatus,
    "All",
  );
});
test("all draft-like sources share filtering and weighted sidebar counts", () => {
  const entries = seed.buildInitialCatalogEntries("Practice");
  const q = entries.find((e) => e.entryKind === "question");
  const fixtures = [
    "Draft",
    "InReview",
    "NeedsChanges",
    "LegacyUnreviewed",
    "Approved",
    "Retired",
  ].map((state, i) => ({
    ...structuredClone(q),
    id: "fixture-" + i,
    item: { ...structuredClone(q.item), reviewStatus: state },
  }));
  const actual = fixtures.filter((e) =>
    review.isCatalogDraft(e.item.reviewStatus),
  );
  const results = directory.uniqueCatalogEntries(fixtures);
  assert.equal(actual.length, 4);
  assert.equal(results.length, 6);
  const summary = seed.computeTaxonomySummaryFromEntries("Practice", fixtures);
  assert.equal(summary.draftCount, 4);
  assert.equal(summary.approvedCount, 1);
  assert.equal(summary.totalItems, 5);
  assert.equal(summary.archivedCount, 1);
  assert.equal(summary.inReviewCount, 0);
  assert.equal(summary.needsChangesCount, 0);
});
test("default listing excludes archives; explicit archived view keeps content and history", async () => {
  const entry = await preview.saveQuestionDraft(validQuestion(), {
    fastApprove: true,
    reviewNotes: "Reviewed source and answers.",
  });
  const original = structuredClone(entry.item);
  await preview.archiveEntry("Practice", entry.id);
  assert.ok(
    !preview
      .getInitialEntriesSnapshot({ bankType: "Practice" })
      .some((e) => e.id === entry.id),
  );
  const archived = preview
    .getInitialEntriesSnapshot({ bankType: "Practice", viewMode: "archived" })
    .find((e) => e.id === entry.id);
  assert.equal(archived.item.reviewStatus, "Retired");
  assert.equal(archived.item.prompt, original.prompt);
  assert.equal(archived.item.reviewNotes, original.reviewNotes);
  assert.equal(archived.item.sealedAt, original.sealedAt);
  const result = await preview.fastApproveBatch({
    bankType: "Practice",
    entryIds: [entry.id],
    onlyZeroWarningItems: false,
    placementTargetEligibility: "Pilot",
  });
  assert.equal(result.approvedCount, 0);
  assert.equal(result.skippedCount, 1);
  await assert.rejects(
    preview.decideReview({
      bankType: "Practice",
      entryId: entry.id,
      decision: "Approve",
    }),
    /Archived/,
  );
});
test("approved content is immutable; edits create a draft, approval retains the older version in archives", async () => {
  const first = await preview.saveQuestionDraft(validQuestion(), {
    fastApprove: true,
  });
  await assert.rejects(
    preview.saveQuestionDraft({
      ...validQuestion(),
      id: first.item.id,
      prompt: "Unsafe overwrite",
    }),
    /draft version/,
  );
  const edited = model.createEditorDraft("question", "Practice", first);
  assert.equal(edited.questions[0].id, null);
  edited.questions[0].prompt =
    "A revised question with the same learning objective.";
  const draft = await preview.saveQuestionDraft(
    model.questionPayload(edited.questions[0]),
  );
  assert.equal(draft.item.reviewStatus, "Draft");
  assert.equal(draft.item.questionId, first.item.questionId);
  assert.equal(draft.item.versionNumber, first.item.versionNumber + 1);
  assert.equal(
    preview
      .getInitialEntriesSnapshot({ bankType: "Practice" })
      .find((e) => e.id === first.id).item.reviewStatus,
    "Approved",
  );
  const approved = await preview.saveQuestionDraft(
    {
      ...model.questionPayload(
        model.createEditorDraft("question", "Practice", draft).questions[0],
      ),
    },
    { fastApprove: true },
  );
  assert.equal(approved.item.reviewStatus, "Approved");
  assert.equal(
    preview
      .getInitialEntriesSnapshot({ bankType: "Practice", viewMode: "archived" })
      .find((e) => e.id === first.id).item.prompt,
    first.item.prompt,
  );
});
test("legacy sealed drafts create a version instead of rewriting historical content", () => {
  const source = seed
    .buildInitialCatalogEntries("Practice")
    .find((e) => review.catalogRecord(e).reviewStatus === "InReview");
  assert.ok(source);
  const d = model.createEditorDraft(source.entryKind, "Practice", source);
  if (d.kind === "question") assert.equal(d.questions[0].id, null);
  else assert.equal(model.setPayload(d).id, null);
});
test("fresh validation blocks malformed questions even if stored linter metadata is incomplete", async () => {
  const broken = { ...validQuestion(), skillAreaId: 2 };
  const entry = await preview.saveQuestionDraft(broken);
  assert.ok(!entry.item.linterIssues.some((i) => i.field === "skillAreaId"));
  const result = await preview.fastApproveBatch({
    bankType: "Practice",
    entryIds: [entry.id],
    onlyZeroWarningItems: false,
    placementTargetEligibility: "Pilot",
  });
  assert.equal(result.approvedCount, 0);
  assert.equal(result.skippedCount, 1);
  assert.equal(
    preview
      .getInitialEntriesSnapshot({ bankType: "Practice" })
      .find((e) => e.id === entry.id).item.reviewStatus,
    "Draft",
  );
});
test("a whole set cannot be approved when one child has invalid content", async () => {
  const source = seed
    .buildInitialCatalogEntries("Practice")
    .find(
      (e) => e.entryKind === "questionSet" && e.set.skillCode === "Reading",
    );
  const d = model.createEditorDraft("questionSet", "Practice", source);
  d.questions[0].prompt = "";
  const entry = await preview.saveQuestionSetDraft(model.setPayload(d));
  const result = await preview.fastApproveBatch({
    bankType: "Practice",
    entryIds: [entry.id],
    onlyZeroWarningItems: false,
    placementTargetEligibility: "Pilot",
  });
  assert.equal(result.approvedCount, 0);
  assert.ok(
    preview
      .getInitialEntriesSnapshot({ bankType: "Practice" })
      .some((e) => e.id === entry.id && e.set.reviewStatus === "Draft"),
  );
});
test("AI proposals can be approved directly after confirmation, without a separate review state", async () => {
  const run = ai.create("Placement");
  for (const source of run.sources) ai.selectSource(run.id, source.id, true);
  await ai.generate(run.id, 0);
  const p = ai
    .get(run.id)
    .proposals.find(
      (p) => !aiModel.proposalIssues(p).some((i) => i.severity === "blocker"),
    );
  assert.equal(aiModel.proposalApproval(p), "Draft");
  await ai.commit(run.id, [p.id], "approve", false, "Checked all answers.", {
    [p.id]: p.revision,
  });
  const saved = ai.get(run.id).proposals.find((item) => item.id === p.id);
  assert.equal(aiModel.proposalApproval(saved), "Approved");
  assert.equal(saved.savedEntry.item.eligibilityStatus, "Eligible");
  const d = structuredClone(saved.draft);
  d.questions[0].prompt += " Updated.";
  ai.edit(run.id, p.id, d);
  assert.equal(
    aiModel.proposalApproval(
      ai.get(run.id).proposals.find((item) => item.id === p.id),
    ),
    "Draft",
  );
  await assert.rejects(
    ai.commit(run.id, [p.id], "approve", false, "", { [p.id]: p.revision }),
    /approvalChanged/,
  );
});

test("parallel successor forms cannot overwrite or duplicate the existing question draft", async () => {
  const first = await preview.saveQuestionDraft(validQuestion(), {
    fastApprove: true,
  });
  const source = model.createEditorDraft("question", "Practice", first);
  source.questions[0].prompt =
    "The existing unfinished version must remain intact.";
  const second = await preview.saveQuestionDraft(
    model.questionPayload(source.questions[0]),
  );
  const stale = model.createEditorDraft("question", "Practice", first);
  stale.questions[0].prompt =
    "This stale form must not replace the unfinished version.";
  await assert.rejects(
    preview.saveQuestionDraft(model.questionPayload(stale.questions[0])),
    /draft version already exists/,
  );
  const successor = preview.getDraftSuccessor("Practice", first.id);
  assert.equal(successor.id, second.id);
  assert.equal(successor.item.prompt, source.questions[0].prompt);
  successor.item.prompt = "A caller must not mutate the underlying draft.";
  assert.equal(
    preview.getEntryById("Practice", second.id).item.prompt,
    source.questions[0].prompt,
  );
  await preview.decideReview({
    bankType: "Practice",
    entryId: second.id,
    decision: "Approve",
  });
  assert.equal(
    preview.getEntryById("Practice", first.id).item.reviewStatus,
    "Retired",
  );
  const fromOldVersion = model.createEditorDraft("question", "Practice", first);
  const third = await preview.saveQuestionDraft(
    model.questionPayload(fromOldVersion.questions[0]),
  );
  assert.equal(third.item.questionId, first.item.questionId);
  assert.equal(third.item.versionNumber, 3);
  const family = [
    ...(await preview.getEntries({ bankType: "Practice" })),
    ...(await preview.getEntries({
      bankType: "Practice",
      viewMode: "archived",
    })),
  ].filter(
    (entry) =>
      entry.entryKind === "question" &&
      entry.item.questionId === first.item.questionId,
  );
  assert.deepEqual(
    family.map((entry) => entry.item.versionNumber).sort(),
    [1, 2, 3],
  );
  assert.equal(
    family.filter((entry) => entry.item.reviewStatus === "Approved").length,
    1,
  );
});

function validReadingSet() {
  const d = model.createEditorDraft(
    "questionSet",
    "Practice",
    seed
      .buildInitialCatalogEntries("Practice")
      .find(
        (entry) =>
          entry.entryKind === "questionSet" &&
          entry.set.skillCode === "Reading",
      ),
  );
  d.source = null;
  d.questions.forEach((q) => {
    q.id = null;
    q.supersedesVersionId = null;
  });
  d.title = "Isolated versioning reading fixture";
  return model.setPayload(d);
}

test("archived sets remain addressable and set/stimulus versions advance across old source versions", async () => {
  const first = await preview.saveQuestionSetDraft(validReadingSet(), {
    fastApprove: true,
  });
  await preview.archiveEntry("Practice", first.id);
  const archived = preview.getEntryById("Practice", first.id);
  assert.equal(archived.set.reviewStatus, "Retired");
  assert.equal(preview.getEntryById("Placement", first.id), null);
  assert.equal(preview.getEntryById("Practice", "does-not-exist"), null);
  const copy = model.createEditorDraft("questionSet", "Practice", archived);
  const second = await preview.saveQuestionSetDraft(model.setPayload(copy));
  await assert.rejects(
    preview.saveQuestionSetDraft(model.setPayload(copy)),
    /draft version already exists/,
  );
  assert.equal(preview.getDraftSuccessor("Practice", first.id).id, second.id);
  await preview.decideReview({
    bankType: "Practice",
    entryId: second.id,
    decision: "Approve",
  });
  const third = await preview.saveQuestionSetDraft(
    model.setPayload(
      model.createEditorDraft("questionSet", "Practice", archived),
    ),
  );
  assert.equal(third.set.questionSetId, first.set.questionSetId);
  assert.equal(third.set.versionNumber, 3);
  assert.equal(third.set.stimulus.versionNumber, 3);
  third.set.questions.forEach((question, i) => {
    assert.equal(question.questionId, first.set.questions[i].questionId);
    assert.equal(question.versionNumber, 3);
  });
});

test("a newer Placement pilot retains the calibrated version until promoted to Eligible", async () => {
  const first = await preview.saveQuestionDraft(validQuestion("Placement"), {
    fastApprove: true,
    placementTargetEligibility: "Eligible",
  });
  const second = await preview.saveQuestionDraft(
    model.questionPayload(
      model.createEditorDraft("question", "Placement", first).questions[0],
    ),
  );
  await preview.decideReview({
    bankType: "Placement",
    entryId: second.id,
    decision: "Approve",
    placementTargetEligibility: "Pilot",
  });
  assert.equal(
    preview.getEntryById("Placement", first.id).item.reviewStatus,
    "Approved",
  );
  assert.equal(
    preview.getEntryById("Placement", second.id).item.reviewStatus,
    "Approved",
  );
  await preview.decideReview({
    bankType: "Placement",
    entryId: second.id,
    decision: "Approve",
    placementTargetEligibility: "Eligible",
  });
  assert.equal(
    preview.getEntryById("Placement", first.id).item.reviewStatus,
    "Retired",
  );
  assert.equal(
    preview.getEntryById("Placement", second.id).item.eligibilityStatus,
    "Eligible",
  );
});

test("save-and-approve applies full fresh validation and never inserts an invalid version", async () => {
  const before = (await preview.getEntries({ bankType: "Practice" })).length;
  await assert.rejects(
    preview.saveQuestionDraft(
      { ...validQuestion(), skillAreaId: 2 },
      { fastApprove: true },
    ),
    /blocking/,
  );
  assert.equal(
    (await preview.getEntries({ bankType: "Practice" })).length,
    before,
  );
  const reading = validReadingSet();
  const listening = {
    ...reading,
    skillCode: "Listening",
    skillAreaId: 4,
    groupKey: "LST-DETAIL",
    primaryObjectiveId: 402,
    stimulus: {
      ...reading.stimulus,
      kind: "Listening",
      text: null,
      audioStorageKey: "missing-audio.mp3",
      transcript: "Unverified transcript",
      durationSeconds: 20,
    },
    questions: reading.questions.map((q) => ({
      ...q,
      skillCode: "Listening",
      skillAreaId: 4,
      groupKey: "LST-DETAIL",
      primaryObjectiveId: 402,
    })),
  };
  await assert.rejects(
    preview.saveQuestionSetDraft(listening, { fastApprove: true }),
    /blocking/,
  );
  assert.equal(
    (await preview.getEntries({ bankType: "Practice" })).length,
    before,
  );
});

test("batch approval counts unique targets and reports missing targets as skipped", async () => {
  const draft = await preview.saveQuestionDraft(validQuestion());
  const result = await preview.fastApproveBatch({
    bankType: "Practice",
    entryIds: [draft.id, draft.id, "missing-entry"],
    onlyZeroWarningItems: false,
    placementTargetEligibility: "Pilot",
  });
  assert.equal(result.approvedCount, 1);
  assert.equal(result.skippedCount, 1);
});

test("import approval revalidates full payloads and imported IDs cannot edit approved content", async () => {
  const original = await preview.saveQuestionDraft(validQuestion(), {
    fastApprove: true,
  });
  const valid = {
    ...validQuestion(),
    id: original.item.id,
    supersedesVersionId: original.item.id,
    prompt: "Imported content must be a separate question family.",
  };
  const invalid = {
    ...validQuestion(),
    skillAreaId: 2,
    prompt: "This imported classification does not match its skill.",
  };
  assert.ok(
    model
      .questionDraftReviewIssues(invalid)
      .some((issue) => issue.severity === "blocker"),
  );
  const result = await preview.importStructuredDrafts({
    bankType: "Practice",
    fileName: "HELIX_Sample_Questions.json",
    questions: [invalid, valid],
    commitMode: "fastApprove",
  });
  assert.equal(result.importedCount, 1);
  const imported = (await preview.getEntries({ bankType: "Practice" })).find(
    (entry) =>
      entry.entryKind === "question" && entry.item.prompt === valid.prompt,
  );
  assert.ok(imported);
  assert.notEqual(imported.item.questionId, original.item.questionId);
  assert.equal(imported.item.versionNumber, 1);
  assert.equal(imported.item.supersedesVersionId, null);
  assert.equal(imported.item.sourceDocumentName, "HELIX_Sample_Questions.json");
  assert.deepEqual(preview.getEntryById("Practice", original.id), original);
});

test("legacy AI approval ignores stale linter metadata and checks current blockers and warnings", async () => {
  const original = seed
    .buildSampleAiIngestionJob("Practice")
    .proposals.find((proposal) => proposal.entryKind === "question");
  const malformed = {
    ...structuredClone(original),
    suggestedSkillAreaId: 2,
    linterIssues: [],
  };
  const warning = structuredClone(original);
  warning.questionDraft.prompt = "Pick?";
  warning.linterIssues = [];
  const result = await preview.commitAiJobProposals({
    bankType: "Practice",
    jobId: 99201,
    proposals: [malformed, warning],
    commitMode: "fastApprove",
    onlyZeroWarningItems: true,
  });
  assert.equal(result.committedCount, 0);
  const confirmed = await preview.commitAiJobProposals({
    bankType: "Practice",
    jobId: 99202,
    proposals: [malformed, warning],
    commitMode: "fastApprove",
    onlyZeroWarningItems: false,
  });
  assert.equal(confirmed.committedCount, 1);
  const saved = (await preview.getEntries({ bankType: "Practice" })).find(
    (entry) =>
      entry.entryKind === "question" && entry.item.contentJobId === 99202,
  );
  assert.equal(saved.item.prompt, "Pick?");
  assert.equal(saved.item.reviewStatus, "Approved");
});

test("legacy AI set approval cannot approve an audio key without playable audio", async () => {
  const original = seed
    .buildSampleAiIngestionJob("Practice")
    .proposals.find((proposal) => proposal.entryKind === "questionSet");
  const audio = structuredClone(original);
  audio.suggestedSkillCode = "Listening";
  audio.suggestedSkillAreaId = 4;
  audio.suggestedObjectiveId = 402;
  audio.suggestedGroupKey = "LIS-DETAIL";
  audio.setDraft.stimulus = {
    ...audio.setDraft.stimulus,
    kind: "Listening",
    text: null,
    audioStorageKey: "unresolved-audio.mp3",
    transcript: "An example audio transcript.",
    durationSeconds: 20,
  };
  audio.setDraft.questions.forEach((question) => {
    question.skillCode = "Listening";
    question.skillAreaId = 4;
    question.primaryObjectiveId = 402;
    question.groupKey = "LIS-DETAIL";
  });
  audio.linterIssues = [];
  const result = await preview.commitAiJobProposals({
    bankType: "Practice",
    jobId: 99203,
    proposals: [audio],
    commitMode: "fastApprove",
  });
  assert.equal(result.committedCount, 0);
  assert.ok(
    !(await preview.getEntries({ bankType: "Practice" })).some(
      (entry) =>
        entry.entryKind === "questionSet" && entry.set.contentJobId === 99203,
    ),
  );
});

test("stale deleted draft IDs cannot resurrect content or bypass a new version", async () => {
  const draft = await preview.saveQuestionDraft(validQuestion());
  const editing = model.questionPayload(
    model.createEditorDraft("question", "Practice", draft).questions[0],
  );
  await preview.deleteEntry("Practice", draft.id);
  await assert.rejects(
    preview.saveQuestionDraft(editing),
    /could not be found/,
  );
  const set = await preview.saveQuestionSetDraft(validReadingSet());
  const editingSet = model.setPayload(
    model.createEditorDraft("questionSet", "Practice", set),
  );
  await preview.deleteEntry("Practice", set.id);
  await assert.rejects(
    preview.saveQuestionSetDraft(editingSet),
    /could not be found/,
  );
  assert.equal(preview.getEntryById("Practice", draft.id), null);
  assert.equal(preview.getEntryById("Practice", set.id), null);
});
