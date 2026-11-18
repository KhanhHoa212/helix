import assert from "node:assert/strict";
import { before, after, test } from "node:test";
import { fileURLToPath } from "node:url";
import { createServer } from "vite";

let vite, model, seed, preview;
before(async () => {
  vite = await createServer({
    root: fileURLToPath(new URL("..", import.meta.url)),
    // A private cache: sharing node_modules/.vite breaks a running dev server ("Outdated Optimize Dep").
    cacheDir: "artifacts/catalog-authoring-unit/.vite",
    server: { middlewareMode: true },
    appType: "custom",
  });
  model = await vite.ssrLoadModule(
    "/src/features/coordinator/assessments/editor/catalogEditorModel.ts",
  );
  seed = await vite.ssrLoadModule(
    "/src/features/coordinator/assessments/catalogSeedData.ts",
  );
  preview = await vite.ssrLoadModule(
    "/src/features/coordinator/assessments/preview/catalogPreviewStore.ts",
  );
});
after(async () => {
  await vite?.close();
});
const sourceQuestion = () =>
  seed
    .buildInitialCatalogEntries("Practice")
    .find((e) => e.entryKind === "question" && e.item.originKind === "AI");
const sourceSet = () =>
  seed
    .buildInitialCatalogEntries("Practice")
    .find(
      (e) => e.entryKind === "questionSet" && e.set.skillCode === "Reading",
    );

test("new forms do not invent CEFR, detail label or a correct answer", () => {
  const q = model.createEditorDraft("question", "Practice").questions[0];
  assert.equal(q.targetCefr, null);
  assert.equal(q.detailLabel, null);
  assert.ok(q.options.every((o) => !o.isCorrect));
  const contextual = model.createEditorDraft(
    "question",
    "Practice",
    null,
    "Grammar",
    "B1",
  ).questions[0];
  assert.equal(contextual.skillCode, "Grammar");
  assert.equal(contextual.targetCefr, "B1");
  assert.equal(contextual.detailLabel, null);
});

test("draft validation permits incomplete content but blocks malformed numbers and excessive titles", () => {
  const draft = model.createEditorDraft("questionSet", "Practice");
  assert.deepEqual(model.editorIssues(draft, "draft"), []);
  draft.title = "x".repeat(301);
  draft.questions[0].maxPoints = NaN;
  assert.deepEqual(
    model.editorIssues(draft, "draft").map((i) => i.field),
    ["title", "questions.0.maxPoints"],
  );
  assert.equal(model.draftSchema((key) => key).safeParse(draft).success, false);
  assert.ok(
    model
      .editorIssues(draft, "review")
      .some((i) => i.field === "questions.0.targetCefr"),
  );
});

test("editing retains AI provenance and the source version without mutating the source", () => {
  const source = sourceQuestion();
  source.item.sourceSegmentId = 333;
  const snapshot = structuredClone(source);
  const draft = model.createEditorDraft("question", "Practice", source);
  draft.questions[0].prompt += " Revised.";
  const payload = model.questionPayload(draft.questions[0]);
  assert.equal(payload.contentJobId, source.item.contentJobId);
  assert.equal(payload.sourceDocumentName, source.item.sourceDocumentName);
  assert.equal(payload.sourceSegmentSnippet, source.item.sourceSegmentSnippet);
  assert.equal(payload.sourceSegmentId, 333);
  assert.equal(payload.originKind, "AI");
  assert.deepEqual(source, snapshot);
});

test("points respect numeric(8,2) and audio play limits are non-negative integers", () => {
  const draft = model.createEditorDraft(
    "questionSet",
    "Practice",
    null,
    "Listening",
  );
  for (const value of [0, 0.001, 1.001, Infinity, 1000000]) {
    draft.questions[0].maxPoints = value;
    assert.ok(
      model
        .editorIssues(draft, "draft")
        .some((i) => i.field === "questions.0.maxPoints"),
    );
  }
  for (const value of [0.01, 1.2, 999999.99]) {
    draft.questions[0].maxPoints = value;
    assert.ok(
      !model
        .editorIssues(draft, "draft")
        .some((i) => i.field === "questions.0.maxPoints"),
    );
  }
  for (const value of [-1, 0.5, NaN]) {
    draft.allowedPlays = value;
    assert.ok(
      model
        .editorIssues(draft, "draft")
        .some((i) => i.field === "allowedPlays"),
    );
  }
  draft.allowedPlays = 0;
  assert.ok(
    !model.editorIssues(draft, "draft").some((i) => i.field === "allowedPlays"),
  );
});

test("multiple answers survive option addition/removal and unrelated changes", () => {
  let q = model.blankQuestion("Practice", "Grammar");
  q.type = "MultipleChoice";
  q = model.selectCorrectOption(model.selectCorrectOption(q, "A"), "C");
  q = model.addOption(q);
  assert.deepEqual(
    q.options.filter((o) => o.isCorrect).map((o) => o.optionKey),
    ["A", "C"],
  );
  q.options = q.options.filter((o) => o.optionKey !== "B");
  q = model.addOption(q);
  assert.equal(new Set(q.options.map((o) => o.optionKey)).size, 5);
  assert.deepEqual(
    q.options.filter((o) => o.isCorrect).map((o) => o.optionKey),
    ["A", "C"],
  );
  assert.ok(model.duplicateQuestion(q).options[0].isCorrect);
  assert.equal(model.duplicateQuestion(q).supersedesVersionId, null);
  assert.notEqual(model.duplicateQuestion(q).clientId, q.clientId);
});

test("set defaults never overwrite question classification and detailLabel is trimmed", () => {
  const draft = model.createEditorDraft("questionSet", "Practice", sourceSet());
  const original = structuredClone(draft.questions);
  draft.defaultCefr = "C1";
  draft.defaultDetailLabel = "Main idea";
  assert.deepEqual(draft.questions, original);
  const payload = model.setPayload(draft);
  assert.equal(payload.questions[0].targetCefr, original[0].targetCefr);
  assert.equal(
    payload.questions[0].detailLabel,
    original[0].detailLabel?.trim() || null,
  );
  const single = model.createEditorDraft(
    "question",
    "Practice",
    sourceQuestion(),
  );
  single.questions[0].detailLabel = "  Past simple  ";
  assert.equal(
    model.questionPayload(single.questions[0]).detailLabel,
    "Past simple",
  );
  single.questions[0].detailLabel = "   ";
  assert.equal(model.questionPayload(single.questions[0]).detailLabel, null);
});

test("changing shared skill normalizes children, preserves recoverable source and never invents audio", () => {
  const draft = model.createEditorDraft("questionSet", "Practice", sourceSet());
  draft.questions[0].detailLabel = "Supporting detail";
  const changed = model.changeSetSkill(draft, "Listening");
  assert.equal(changed.text, draft.text);
  assert.equal(changed.audio, null);
  assert.ok(
    changed.questions.every(
      (q) => q.skillCode === "Listening" && q.skillAreaId === 1,
    ),
  );
  assert.equal(changed.questions[0].detailLabel, "Supporting detail");
  assert.equal(model.setPayload(changed).stimulus.text, null);
  assert.equal(model.setPayload(changed).stimulus.audioStorageKey, null);
  assert.ok(
    model.editorIssues(changed, "review").some((i) => i.field === "audio"),
  );
});

test("preview versions keep aggregate IDs, increment beyond v2 and preserve option IDs during draft edits", async () => {
  const store = preview.catalogPreviewStore;
  let entry = sourceQuestion();
  for (let n = 0; n < 3; n++) {
    const draft = model.createEditorDraft("question", "Practice", entry);
    const prior = entry.item;
    entry = await store.saveQuestionDraft(
      model.questionPayload(draft.questions[0]),
      { fastApprove: true },
    );
    assert.equal(entry.item.questionId, prior.questionId);
    assert.equal(entry.item.versionNumber, prior.versionNumber + 1);
    assert.equal(entry.item.supersedesVersionId, prior.id);
    assert.equal(entry.item.contentHash, null);
  }
  let draft = model.createEditorDraft("question", "Practice", entry);
  const saved = await store.saveQuestionDraft(
    model.questionPayload(draft.questions[0]),
  );
  draft = model.createEditorDraft("question", "Practice", saved);
  draft.questions[0].options.reverse();
  const edited = await store.saveQuestionDraft(
    model.questionPayload(draft.questions[0]),
  );
  for (const option of saved.item.options)
    assert.equal(
      edited.item.options.find((o) => o.optionKey === option.optionKey).id,
      option.id,
    );
  assert.equal(edited.item.versionNumber, saved.item.versionNumber);
});

test("CEFR filters and skill coverage use each question, independently of set defaults", async () => {
  const draft = model.createEditorDraft("questionSet", "Practice", sourceSet());
  draft.source = null;
  draft.defaultCefr = null;
  draft.defaultDetailLabel = null;
  draft.title = "Mixed levels regression fixture";
  draft.questions.forEach((q, i) => {
    q.id = null;
    q.supersedesVersionId = null;
    q.targetCefr = i === 0 ? "A1" : "C1";
    q.detailLabel = i === 0 ? "Main idea" : "Specific detail";
  });
  const saved = await preview.catalogPreviewStore.saveQuestionSetDraft(
    model.setPayload(draft),
  );
  for (const cefr of ["A1", "C1"])
    assert.ok(
      (
        await preview.catalogPreviewStore.getEntries({
          bankType: "Practice",
          cefr,
        })
      ).some((e) => e.id === saved.id),
    );
  const taxonomy = seed.computeTaxonomySummaryFromEntries("Practice", [saved]);
  const reading = taxonomy.skills.find((s) => s.skillCode === "Reading");
  assert.equal(reading.cefrCounts.A1, 1);
  assert.equal(reading.cefrCounts.C1, 1);
  const wrongCombination = await preview.catalogPreviewStore.getEntries({
    bankType: "Practice",
    viewMode: "skill",
    skillCode: "Reading",
    cefr: "B2",
  });
  assert.ok(!wrongCombination.some((e) => e.id === saved.id));
});

test("preview snapshots are isolated and review refuses incomplete content", async () => {
  const first = preview.catalogPreviewStore.getInitialEntriesSnapshot({
    bankType: "Practice",
  });
  const question = first.find((e) => e.entryKind === "question");
  question.item.prompt =
    "Mutating a React Query snapshot must not change the store.";
  assert.notEqual(
    preview.catalogPreviewStore
      .getInitialEntriesSnapshot({ bankType: "Practice" })
      .find((e) => e.id === question.id).item.prompt,
    question.item.prompt,
  );
  const blank = model.blankQuestion("Practice", "Grammar");
  await assert.rejects(
    preview.catalogPreviewStore.saveQuestionDraft(
      model.questionPayload(blank),
      { fastApprove: true },
    ),
    /blocking/,
  );
});

test("audio duration fits the API millisecond range", () => {
  const draft = model.createEditorDraft(
    "questionSet",
    "Placement",
    null,
    "Listening",
  );
  draft.audio = {
    name: "clip.wav",
    url: "blob:fixture",
    durationSeconds: 2147483647 / 1000,
    local: false,
  };
  assert.ok(
    !model
      .editorIssues(draft, "draft")
      .some((issue) => issue.field === "audio"),
  );
  draft.audio.durationSeconds += 0.001;
  assert.ok(
    model.editorIssues(draft, "draft").some((issue) => issue.field === "audio"),
  );
});

test("detail label is optional and rejects trimmed values over 60 characters", () => {
  const codes = (detailLabel) => {
    const draft = model.createEditorDraft(
      "question",
      "Practice",
      sourceQuestion(),
    );
    draft.questions[0].detailLabel = detailLabel;
    return model.editorIssues(draft, "review").map((i) => i.code);
  };
  assert.ok(!codes(null).includes("detailLabelLength"));
  assert.ok(!codes("").includes("detailLabelLength"));
  assert.ok(!codes(`  ${"a".repeat(60)}  `).includes("detailLabelLength"));
  assert.ok(codes("a".repeat(61)).includes("detailLabelLength"));
});

test("taxonomy summary aggregates Skill -> CEFR counts and top detail labels", () => {
  const summary = seed.computeTaxonomySummaryFromEntries(
    "Practice",
    seed.buildInitialCatalogEntries("Practice"),
  );
  const grammar = summary.skills.find((s) => s.skillCode === "Grammar");
  assert.ok(grammar);
  assert.equal(grammar.totalCount, 3);
  assert.equal(grammar.approvedCount, 2);
  assert.equal(grammar.cefrCounts.A2, 1);
  assert.equal(grammar.approvedCefrCounts.A2, 1);
  assert.equal(grammar.cefrCounts.B1, 2);
  assert.equal(grammar.approvedCefrCounts.B1, 1);
  assert.ok(
    grammar.detailLabels.some((item) => item.label === "Present continuous"),
  );
});

test("updating detailLabel on an approved question edits it in place without creating a new version", async () => {
  const entries = preview.catalogPreviewStore.getInitialEntriesSnapshot({
    bankType: "Practice",
  });
  const approvedEntry = entries.find(
    (e) => e.entryKind === "question" && e.item.reviewStatus === "Approved",
  );
  assert.ok(approvedEntry);
  const questionId = approvedEntry.item.questionId;
  const beforeVersion = approvedEntry.item.versionNumber;
  const beforeCount = entries.filter(
    (e) => e.entryKind === "question" && e.item.questionId === questionId,
  ).length;

  const updated = await preview.catalogPreviewStore.updateQuestionDetailLabel(
    "Practice",
    questionId,
    "  Past simple vs continuous  ",
  );
  assert.equal(updated.detailLabel, "Past simple vs continuous");

  const afterEntries = preview.catalogPreviewStore.getInitialEntriesSnapshot({
    bankType: "Practice",
  });
  const matching = afterEntries.filter(
    (e) => e.entryKind === "question" && e.item.questionId === questionId,
  );
  assert.equal(matching.length, beforeCount);
  const updatedApproved = matching.find(
    (e) => e.item.id === approvedEntry.item.id,
  );
  assert.ok(updatedApproved);
  assert.equal(updatedApproved.item.versionNumber, beforeVersion);
  assert.equal(updatedApproved.item.reviewStatus, "Approved");
  assert.equal(updatedApproved.item.detailLabel, "Past simple vs continuous");

  await assert.rejects(
    () =>
      preview.catalogPreviewStore.updateQuestionDetailLabel(
        "Practice",
        questionId,
        "a".repeat(61),
      ),
    /CATALOG_DETAIL_LABEL_TOO_LONG/,
  );
  await assert.rejects(
    () =>
      preview.catalogPreviewStore.updateQuestionDetailLabel(
        "Practice",
        questionId,
        "--- !!! ---",
      ),
    /CATALOG_DETAIL_LABEL_INVALID/,
  );
});
