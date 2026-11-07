import assert from "node:assert/strict";
import { before, after, test } from "node:test";
import { createServer } from "vite";
import { fileURLToPath } from "node:url";
let vite, store, model, preview;
before(async () => {
  vite = await createServer({
    root: fileURLToPath(new URL("..", import.meta.url)),
    cacheDir: "artifacts/ai-workspace-unit/.vite",
    server: { middlewareMode: true, hmr: false },
    appType: "custom",
  });
  ({ aiWorkspaceStore: store } = await vite.ssrLoadModule(
    "/src/features/coordinator/assessments/ai/aiWorkspaceStore.ts",
  ));
  model = await vite.ssrLoadModule(
    "/src/features/coordinator/assessments/ai/aiWorkspaceModel.ts",
  );
  preview = await vite.ssrLoadModule(
    "/src/features/coordinator/assessments/preview/catalogPreviewStore.ts",
  );
});
after(async () => vite?.close());
test("mixed or missing child levels are not reported as the first child's level", async () => {
  const r = await generated();
  const p = structuredClone(
    r.proposals.find((item) => item.draft.kind === "questionSet"),
  );
  p.draft.questions[0].targetCefr = "A2";
  p.draft.questions[1].targetCefr = "B1";
  assert.equal(model.proposalLevel(p), "mixed");
  p.draft.questions[1].targetCefr = null;
  assert.equal(model.proposalLevel(p), null);
});
test("approval uses the current revision, stores review notes and becomes Eligible", async () => {
  const r = await generated("Placement");
  const p = r.proposals[0];
  await store.commit(
    r.id,
    [p.id],
    "approve",
    false,
    "Checked the answer against the source.",
  );
  const entry = store.get(r.id).proposals[0].savedEntry;
  assert.equal(entry.item.reviewStatus, "Approved");
  assert.equal(entry.item.eligibilityStatus, "Eligible");
  assert.equal(
    entry.item.reviewNotes,
    "Checked the answer against the source.",
  );
  const count = preview.catalogPreviewStore.getInitialEntriesSnapshot({
    bankType: "Placement",
  }).length;
  await store.commit(r.id, [p.id], "approve");
  assert.equal(
    preview.catalogPreviewStore.getInitialEntriesSnapshot({
      bankType: "Placement",
    }).length,
    count,
  );
});
async function generated(bank = "Practice") {
  const r = store.create(bank);
  for (const s of r.sources) store.selectSource(r.id, s.id, true);
  await store.generate(r.id, 0);
  return store.get(r.id);
}
test("a new run never selects a source or proposal implicitly", () => {
  const r = store.create("Placement");
  assert.equal(r.proposals.length, 0);
  assert.ok(r.sources.every((s) => !s.selected));
  assert.equal(r.bank, "Placement");
});
test("missing generation input is actionable and does not create proposals", async () => {
  const r = store.create("Practice");
  await assert.rejects(store.generate(r.id, 0), /settingsInvalid/);
  assert.equal(store.get(r.id).error, "settingsInvalid");
  assert.equal(store.get(r.id).status, "setup");
});
test("generation preserves source, job and labels without fabricating requested samples", async () => {
  const r = await generated("Placement");
  assert.equal(r.proposals.length, 4);
  assert.ok(r.partial);
  for (const p of r.proposals) {
    assert.equal(p.jobId, r.jobId);
    assert.ok(!p.selected);
    assert.equal(p.draft.bankType, "Placement");
    assert.ok(r.sourceSnapshot.some((s) => s.id === p.references[0].sourceId));
    assert.equal(p.originalSuggestion.cefr, p.draft.questions[0].targetCefr);
  }
});
test("unsupported Listening samples return zero, not relabelled Reading content", async () => {
  const r = store.create("Practice");
  store.selectSource(r.id, r.sources[0].id, true);
  store.settings(r.id, { skills: ["Listening"] });
  await store.generate(r.id, 0);
  assert.deepEqual(store.get(r.id).proposals, []);
  assert.ok(store.get(r.id).partial);
});
test("cancel ignores delayed generation completion", async () => {
  const r = store.create("Practice");
  store.selectSource(r.id, r.sources[0].id, true);
  const pending = store.generate(r.id, 20);
  store.cancel(r.id);
  await pending;
  assert.equal(store.get(r.id).status, "cancelled");
  assert.equal(store.get(r.id).jobId, null);
  assert.equal(store.get(r.id).proposals.length, 0);
});
test("editing approved content returns it to Draft; empty prompts cannot be approved", async () => {
  const r = await generated();
  const p = r.proposals[0];
  await store.commit(r.id, [p.id], "approve");
  assert.equal(
    model.proposalApproval(store.get(r.id).proposals[0]),
    "Approved",
  );
  const d = structuredClone(p.draft);
  d.questions[0].prompt = "";
  store.edit(r.id, p.id, d);
  assert.equal(model.proposalApproval(store.get(r.id).proposals[0]), "Draft");
  await assert.rejects(store.commit(r.id, [p.id], "approve"), /reviewRequired/);
  assert.ok(
    model
      .proposalIssues(store.get(r.id).proposals[0])
      .some((i) => i.field === "questions.0.prompt"),
  );
});
test("skill changes cannot retain incompatible objective or skill area", async () => {
  const r = await generated();
  const p = structuredClone(r.proposals[0]);
  p.draft.questions[0].skillCode = "Vocabulary";
  assert.ok(model.proposalIssues(p).some((i) => i.field.includes("skillCode")));
  assert.ok(
    model.proposalIssues(p).some((i) => i.field.includes("primaryObjectiveId")),
  );
});
test("two overlapping saves and repeated saves create one record; edits update its draft", async () => {
  const r = await generated();
  const p = r.proposals[0];
  const before = preview.catalogPreviewStore.getInitialEntriesSnapshot({
    bankType: r.bank,
  }).length;
  await Promise.all([
    store.commit(r.id, [p.id], "draft"),
    store.commit(r.id, [p.id], "draft"),
  ]);
  await store.commit(r.id, [p.id], "draft");
  assert.equal(
    preview.catalogPreviewStore.getInitialEntriesSnapshot({ bankType: r.bank })
      .length,
    before + 1,
  );
  const current = store.get(r.id).proposals[0];
  const d = structuredClone(current.draft);
  d.questions[0].prompt += " Updated.";
  store.edit(r.id, p.id, d);
  await store.commit(r.id, [p.id], "draft");
  assert.equal(
    preview.catalogPreviewStore.getInitialEntriesSnapshot({ bankType: r.bank })
      .length,
    before + 1,
  );
  assert.equal(
    store.get(r.id).proposals[0].savedEntry.item.contentJobId,
    r.jobId,
  );
});
test("set children retain identity across reorder and new children", async () => {
  const r = await generated();
  const p = r.proposals.find((p) => p.draft.kind === "questionSet");
  await store.commit(r.id, [p.id], "draft");
  const saved = store.get(r.id).proposals.find((v) => v.id === p.id);
  const original = { ...saved.savedChildren };
  const d = structuredClone(saved.draft);
  d.questions.reverse();
  store.edit(r.id, p.id, d);
  await store.commit(r.id, [p.id], "draft");
  const result = store.get(r.id).proposals.find((v) => v.id === p.id);
  assert.deepEqual(result.savedChildren, original);
});
test("removing an input preserves immutable references; forged references cannot save", async () => {
  const r = await generated();
  const p = r.proposals[0];
  store.removeSource(r.id, p.references[0].sourceId);
  await store.commit(r.id, [p.id], "draft");
  assert.equal(
    model.proposalPayload(store.get(r.id).proposals[0], store.get(r.id)).value
      .sourceDocumentName,
    r.sourceSnapshot[0].name,
  );
  const corrupt = store.get(r.id).proposals[1];
  corrupt.references[0].version = 999;
  await assert.rejects(
    store.commit(r.id, [corrupt.id], "draft"),
    /sourceRequired/,
  );
});
test("batch classification is explicit and rejects sets or incompatible objectives", async () => {
  const r = await generated();
  const q = r.proposals[0],
    set = r.proposals.find((p) => p.draft.kind === "questionSet");
  assert.throws(
    () => store.batch(r.id, [q.id, set.id], { cefr: "B2" }),
    /batchIncompatible/,
  );
  assert.throws(
    () => store.batch(r.id, [q.id], { objectiveId: 401 }),
    /batchIncompatible/,
  );
  store.batch(r.id, [q.id], { cefr: "B2" });
  const current = store.get(r.id).proposals[0];
  assert.equal(current.draft.questions[0].targetCefr, "B2");
  assert.equal(
    current.draft.questions[0].primaryObjectiveId,
    q.draft.questions[0].primaryObjectiveId,
  );
});
test("filtering is independent of selection, editing and source viewing", async () => {
  const r = await generated();
  const p = r.proposals[0];
  store.select(r.id, [p.id], true);
  store.view(r.id, { sourceId: r.sources[1].id, query: "no-match" });
  assert.equal(model.filterProposals(store.get(r.id)).length, 0);
  assert.equal(store.get(r.id).proposals[0].selected, true);
  assert.ok(store.get(r.id).sources.every((s) => s.selected));
  store.view(r.id, { query: "", skill: "Reading" });
  assert.equal(model.filterProposals(store.get(r.id)).length, 1);
});
test("a failed save is visible and retry skips items already saved", async () => {
  const r = await generated();
  const original = preview.catalogPreviewStore.saveQuestionDraft;
  let calls = 0;
  preview.catalogPreviewStore.saveQuestionDraft = async (...args) => {
    if (++calls === 2) throw new Error("fixture failure");
    return original(...args);
  };
  const ids = r.proposals.slice(0, 2).map((p) => p.id);
  try {
    await assert.rejects(store.commit(r.id, ids, "draft"), /fixture failure/);
    assert.ok(model.isSaved(store.get(r.id).proposals[0]));
    assert.ok(!model.isSaved(store.get(r.id).proposals[1]));
  } finally {
    preview.catalogPreviewStore.saveQuestionDraft = original;
  }
  const result = await store.commit(r.id, ids, "draft");
  assert.equal(result.saved, 1);
  assert.equal(store.get(r.id).busy, false);
});

test("local preview and removed documents cannot be selected for generation", async () => {
  const run = store.create("Practice");
  const local = await store.addFile(run.id, {
    name: "preview-only.txt",
    size: 3,
    text: async () => "abc",
  });
  store.selectSource(run.id, local.id, true);
  assert.equal(
    store.get(run.id).sources.find((s) => s.id === local.id).selected,
    false,
  );
  const sample = run.sources[0];
  store.removeSource(run.id, sample.id);
  store.selectSource(run.id, sample.id, true);
  assert.equal(
    store.get(run.id).sources.find((s) => s.id === sample.id).selected,
    false,
  );
  await assert.rejects(store.generate(run.id, 0), /settingsInvalid/);
  const remaining = store
    .get(run.id)
    .sources.find((s) => s.kind === "sample" && !s.removed);
  store.selectSource(run.id, remaining.id, true);
  assert.equal(
    store.get(run.id).sources.find((s) => s.id === remaining.id).selected,
    true,
  );
});
