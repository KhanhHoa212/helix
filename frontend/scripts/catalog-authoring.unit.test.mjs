import assert from "node:assert/strict";
import { before, after, test } from "node:test";
import { fileURLToPath } from "node:url";
import { createServer } from "vite";

let vite, model, seed, preview;
before(async () => {
  vite = await createServer({
    root: fileURLToPath(new URL("..", import.meta.url)),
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

test("new forms do not invent CEFR, taxonomy or a correct answer", () => {
  const q = model.createEditorDraft("question", "Practice").questions[0];
  assert.equal(q.targetCefr, null);
  assert.equal(q.primaryObjectiveId, null);
  assert.deepEqual(q.topicIds, []);
  assert.ok(q.options.every((o) => !o.isCorrect));
  const contextual = model.createEditorDraft(
    "question",
    "Practice",
    null,
    "Grammar",
    "GRM-COND",
  ).questions[0];
  assert.equal(contextual.primaryObjectiveId, 102);
  assert.equal(contextual.groupKey, "GRM-COND");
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

test("set defaults never overwrite question classification and child objectives are valid", () => {
  const draft = model.createEditorDraft("questionSet", "Practice", sourceSet());
  const original = structuredClone(draft.questions);
  draft.defaultCefr = "C1";
  draft.defaultObjectiveId = 301;
  assert.deepEqual(draft.questions, original);
  const payload = model.setPayload(draft);
  assert.equal(payload.questions[0].targetCefr, original[0].targetCefr);
  const single = model.createEditorDraft(
    "question",
    "Practice",
    sourceQuestion(),
  );
  single.questions[0].primaryObjectiveId = 1011;
  assert.ok(
    !model
      .editorIssues(single, "review")
      .some((i) => i.code === "objectiveMismatch"),
  );
});

test("changing shared skill normalizes children, preserves recoverable source and never invents audio", () => {
  const draft = model.createEditorDraft("questionSet", "Practice", sourceSet());
  const changed = model.changeSetSkill(draft, "Listening");
  assert.equal(changed.text, draft.text);
  assert.equal(changed.audio, null);
  assert.ok(
    changed.questions.every(
      (q) =>
        q.skillCode === "Listening" &&
        q.skillAreaId === 1 &&
        q.primaryObjectiveId === null,
    ),
  );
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

test("CEFR/group filters and coverage use each question, independently of set defaults", async () => {
  const draft = model.createEditorDraft("questionSet", "Practice", sourceSet());
  draft.source = null;
  draft.defaultCefr = null;
  draft.defaultObjectiveId = null;
  draft.defaultTopicIds = [];
  draft.title = "Mixed levels regression fixture";
  draft.questions.forEach((q, i) => {
    q.id = null;
    q.supersedesVersionId = null;
    q.targetCefr = i === 0 ? "A1" : "C1";
    q.primaryObjectiveId = i === 0 ? 301 : 302;
    q.groupKey = i === 0 ? "RDG-MAIN" : "RDG-DETAIL";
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
  const groups = taxonomy.skills.find((s) => s.skillCode === "Reading").groups;
  assert.equal(groups.find((g) => g.groupKey === "RDG-MAIN").cefrCounts.A1, 1);
  assert.equal(
    groups.find((g) => g.groupKey === "RDG-DETAIL").cefrCounts.C1,
    1,
  );
  assert.equal(taxonomy.uncategorizedCount, 0);
  const wrongCombination = await preview.catalogPreviewStore.getEntries({
    bankType: "Practice",
    viewMode: "group",
    skillCode: "Reading",
    groupKey: "RDG-MAIN",
    cefr: "C1",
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
