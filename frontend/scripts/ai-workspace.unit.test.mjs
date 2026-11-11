import assert from "node:assert/strict";
import { before, after, test } from "node:test";
import { createServer } from "vite";
import { fileURLToPath } from "node:url";
let vite, store, model, preview, documents, api;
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
  ({ catalogDocumentApi: documents } = await vite.ssrLoadModule(
    "/src/features/coordinator/assessments/api/catalogDocumentApi.ts",
  ));
  ({ catalogApi: api } = await vite.ssrLoadModule(
    "/src/features/coordinator/assessments/api/catalogApi.ts",
  ));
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
test("skill changes invalidate mismatched skillCode and long detail labels fail validation", async () => {
  const r = await generated();
  const p = structuredClone(r.proposals[0]);
  p.draft.questions[0].skillCode = "Vocabulary";
  assert.ok(model.proposalIssues(p).some((i) => i.field.includes("skillCode")));
  p.draft.questions[0].skillCode = p.draft.skillCode;
  p.draft.questions[0].detailLabel = "x".repeat(61);
  assert.ok(
    model.proposalIssues(p).some((i) => i.field === "questions.0.detailLabel"),
  );
  p.draft.questions[0].detailLabel = "x".repeat(60);
  assert.ok(
    !model.proposalIssues(p).some((i) => i.field === "questions.0.detailLabel"),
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
test("batch classification is explicit and rejects sets or overlong detail labels", async () => {
  const r = await generated();
  const q = r.proposals[0],
    set = r.proposals.find((p) => p.draft.kind === "questionSet");
  assert.throws(
    () => store.batch(r.id, [q.id, set.id], { cefr: "B2" }),
    /batchIncompatible/,
  );
  assert.throws(
    () => store.batch(r.id, [q.id], { detailLabel: "x".repeat(61) }),
    /batchIncompatible/,
  );
  store.batch(r.id, [q.id], { cefr: "B2", detailLabel: "  Past simple  " });
  const current = store.get(r.id).proposals[0];
  assert.equal(current.draft.questions[0].targetCefr, "B2");
  assert.equal(current.draft.questions[0].detailLabel, "Past simple");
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

let liveJobId = 600;
async function withLiveDocuments(action) {
  const originalDocuments = { ...documents },
    originalApi = { ...api };
  const lookups = {
    ...(
      await vite.ssrLoadModule(
        "/src/features/coordinator/assessments/editor/catalogLookups.ts",
      )
    ).previewCatalogLookups,
    live: true,
  };
  const template = preview.catalogPreviewStore
    .getInitialEntriesSnapshot({ bankType: "Placement" })
    .find(
      (entry) =>
        entry.entryKind === "question" && entry.item.skillCode === "Grammar",
    );
  let job,
    request,
    batch = 0;
  const saved = new Map();
  documents.upload = async () => ({
    id: 80,
    name: "lesson.txt",
    size: 100,
    extractionStatus: "Completed",
    warnings: [],
    segments: [
      {
        id: 81,
        pageNumber: null,
        location: "Document text",
        text: "Source evidence.",
      },
    ],
  });
  documents.start = async (bank, settings) => {
    request = settings;
    job = {
      id: ++liveJobId,
      bankType: bank,
      status: "Queued",
      errorCode: null,
      leaseUntil: null,
      settings,
      sources: [await documents.upload()],
      manifest: {
        model: "synthetic",
        promptVersion: "test",
        partial: false,
        proposals: [],
      },
    };
    return structuredClone(job);
  };
  documents.run = async (_bank, _id, expected) => {
    if (batch) assert.equal(expected, 1);
    batch++;
    const count = batch === 1 ? 2 : 3;
    job.manifest.proposals = Array.from({ length: count }, (_, index) => ({
      proposal: {
        id: "p" + (index + 1),
        entryKind: "question",
        question: {
          ...structuredClone(template.item),
          prompt: "Synthetic source question " + (index + 1),
          targetCefr: "A1",
        },
        set: null,
        references: [{ segmentId: 81, quote: "Source evidence." }],
        warnings: [],
      },
      savedEntryId: null,
    }));
    job.status = "Review";
    Object.assign(job.manifest, {
      processedSegments: batch === 1 ? 13 : 20,
      totalSegments: 20,
      completedBatches: batch,
      hasMoreSources: batch === 1,
    });
    return structuredClone(job);
  };
  documents.save = async (_bank, _job, id, payload) => {
    const entry = {
      entryKind: "question",
      id: "q-" + id,
      item: {
        ...structuredClone(template.item),
        ...payload.value,
        id: Number(id.slice(1)),
        reviewStatus: "Draft",
        updatedAt: "2026-11-07T01:00:00Z",
      },
    };
    saved.set(id, entry);
    job.manifest.proposals.find(
      (item) => item.proposal.id === id,
    ).savedEntryId = entry.id;
    return structuredClone(entry);
  };
  documents.cancel = async () => {
    job.status = "Review";
  };
  documents.get = async () => structuredClone(job);
  documents.discard = async (_bank, _job, id) => {
    job.manifest.proposals.find((item) => item.proposal.id === id).discarded =
      true;
  };
  api.getEntry = async (_bank, id) =>
    structuredClone([...saved.values()].find((entry) => entry.id === id));
  api.approve = async (_bank, entry) => ({
    ...entry,
    item: { ...entry.item, reviewStatus: "Approved" },
  });
  try {
    const run = store.create("Placement", undefined, true);
    store.setLookups(run.id, lookups);
    await store.addFile(run.id, { name: "lesson.txt", size: 100 });
    await action(run, () => request, saved);
  } finally {
    Object.assign(documents, originalDocuments);
    Object.assign(api, originalApi);
  }
}

test("live document generation infers classification only when the Coordinator chooses automatic classification", async () => {
  await withLiveDocuments(async (run, request) => {
    assert.equal(store.get(run.id).settings.autoClassify, false);
    assert.ok(store.get(run.id).sources[0].selected);
    store.settings(run.id, { autoClassify: true, skills: [], levels: [] });
    await store.generate(run.id, 0);
    assert.equal(request().autoClassify, true);
    assert.deepEqual(request().skills, []);
    assert.deepEqual(request().levels, []);
    assert.equal(
      store.get(run.id).proposals[0].draft.questions[0].targetCefr,
      "A1",
    );
  });
});

test("continuing a source batch retains local edits, selection and the list position", async () => {
  await withLiveDocuments(async (run) => {
    await store.generate(run.id, 0);
    const first = store.get(run.id).proposals[0];
    const draft = structuredClone(first.draft);
    draft.questions[0].prompt = "Coordinator edit that must be kept.";
    store.edit(run.id, first.id, draft);
    store.select(run.id, [first.id], true);
    store.view(run.id, { listScroll: 350 });
    await store.generate(run.id, 0, true);
    const current = store.get(run.id);
    assert.equal(current.proposals.length, 3);
    assert.equal(
      current.proposals[0].draft.questions[0].prompt,
      draft.questions[0].prompt,
    );
    assert.ok(current.proposals[0].selected);
    assert.equal(current.view.listScroll, 350);
    assert.equal(current.sourceProgress.hasMoreSources, false);
    assert.ok(current.dirty);
  });
});

test("inline live approval approves valid items and keeps blocked items as drafts", async () => {
  await withLiveDocuments(async (run) => {
    await store.generate(run.id, 0);
    const proposals = store.get(run.id).proposals;
    await store.commit(
      run.id,
      proposals.map((p) => p.id),
      "draft",
    );
    const checks = Object.fromEntries(
      proposals.map((p, index) => [
        p.id,
        {
          id: index + 1,
          contentFingerprint: "synthetic",
          executionStatus: "Succeeded",
          errorCode: null,
          findings: index
            ? [
                {
                  code: "AI_AMBIGUOUS_QUESTION",
                  severity: "blocker",
                  message: "Ambiguous question",
                },
              ]
            : [],
        },
      ]),
    );
    const result = await store.commit(
      run.id,
      proposals.map((p) => p.id),
      "approve",
      false,
      "Checked",
      Object.fromEntries(proposals.map((p) => [p.id, p.revision])),
      checks,
    );
    assert.equal(result.saved, 1);
    assert.equal(result.skipped, 1);
    assert.equal(
      model.proposalApproval(store.get(run.id).proposals[0]),
      "Approved",
    );
    assert.equal(
      model.proposalApproval(store.get(run.id).proposals[1]),
      "Draft",
    );
  });
});

test("discarded live proposals stay hidden after reload while saved bank content is retained", async () => {
  await withLiveDocuments(async (run, _request, saved) => {
    await store.generate(run.id, 0);
    await store.commit(run.id, ["p1"], "draft");
    await store.remove(run.id, "p1");
    const current = store.get(run.id);
    await store.loadLive(current.id, current.bank, current.lookups);
    assert.deepEqual(
      store.get(run.id).proposals.map((proposal) => proposal.id),
      ["p2"],
    );
    assert.equal(store.get(run.id).discardedProposalCount, 1);
    assert.ok(saved.has("p1"));
  });
});

test("reload retains AI's original CEFR suggestion alongside the Coordinator's revised level", async () => {
  await withLiveDocuments(async (run) => {
    await store.generate(run.id, 0);
    const proposal = store.get(run.id).proposals[0];
    const draft = structuredClone(proposal.draft);
    draft.questions[0].targetCefr = "C1";
    store.edit(run.id, proposal.id, draft);
    await store.commit(run.id, [proposal.id], "draft");
    const current = store.get(run.id);
    await store.loadLive(current.id, current.bank, current.lookups);
    const restored = store.get(run.id).proposals[0];
    assert.equal(restored.originalSuggestion.cefr, "A1");
    assert.equal(restored.draft.questions[0].targetCefr, "C1");
  });
});

test("a new live run keeps the previous classification choice and otherwise honours the selection", () => {
  const previous = store.create("Placement", undefined, true);
  assert.equal(previous.settings.autoClassify, false);
  store.settings(previous.id, { autoClassify: true });
  assert.equal(
    store.create("Placement", store.get(previous.id)).settings.autoClassify,
    true,
  );
  store.settings(previous.id, { autoClassify: false, levels: ["B1"] });
  const next = store.create("Placement", store.get(previous.id));
  assert.equal(next.settings.autoClassify, false);
  assert.deepEqual(next.settings.levels, ["B1"]);
});

test("an older in-flight source response cannot remove a completed batch", async () => {
  await withLiveDocuments(async (run) => {
    await store.generate(run.id, 0);
    const stale = await documents.get();
    await store.generate(run.id, 0, true);
    documents.get = async () => stale;
    const current = store.get(run.id);
    await store.loadLive(current.id, current.bank, current.lookups);
    assert.equal(store.get(run.id).sourceProgress.completedBatches, 2);
    assert.equal(store.get(run.id).proposals.length, 3);
  });
});

test("cancelling a continued batch aborts its request and restores reviewable earlier results", async () => {
  await withLiveDocuments(async (run) => {
    await store.generate(run.id, 0);
    documents.run = async (_bank, _id, _expected, signal) =>
      new Promise((_resolve, reject) => {
        signal.addEventListener(
          "abort",
          () => reject(new Error("Cancelled request")),
          { once: true },
        );
      });
    const pending = store.generate(run.id, 0, true);
    await store.cancel(run.id);
    await pending;
    const current = store.get(run.id);
    assert.equal(current.status, "ready");
    assert.equal(current.proposals.length, 2);
    assert.equal(current.error, null);
    assert.equal(current.busy, false);
    assert.ok(current.sourceProgress.hasMoreSources);
  });
});

test("detailLabel is optional across all skills and trimmed in saved payloads", async () => {
  const run = await generated("Placement");
  const grammar = run.proposals.find((p) => p.draft.skillCode === "Grammar");
  const vocabulary = run.proposals.find(
    (p) => p.draft.skillCode === "Vocabulary",
  );
  const grammarDraft = structuredClone(grammar.draft);
  grammarDraft.questions[0].detailLabel = null;
  store.edit(run.id, grammar.id, grammarDraft);
  assert.equal(
    model
      .proposalIssues(
        store.get(run.id).proposals.find((p) => p.id === grammar.id),
      )
      .filter((i) => i.severity === "blocker").length,
    0,
  );
  const vocabularyDraft = structuredClone(vocabulary.draft);
  vocabularyDraft.questions[0].detailLabel = "  Word families  ";
  store.edit(run.id, vocabulary.id, vocabularyDraft);
  const editedVocab = store
    .get(run.id)
    .proposals.find((p) => p.id === vocabulary.id);
  assert.equal(
    model.proposalPayload(editedVocab, store.get(run.id)).value.detailLabel,
    "Word families",
  );
});

test("saved API question IDs map back to the editor question index", async () => {
  const run = await generated("Placement");
  const proposal = structuredClone(run.proposals[0]);
  proposal.savedEntry = { entryKind: "question", item: { id: 712 } };
  const issues = model.proposalReviewIssues(proposal, undefined, {
    executionStatus: "Succeeded",
    findings: [
      {
        code: "AI_CLASSIFICATION_MISMATCH",
        severity: "warning",
        field: "questions.712.skillCode",
        message: "Wrong skill",
        evidence: "Vocabulary focus",
      },
    ],
  });
  assert.equal(
    issues.find((issue) => issue.code === "AI_CLASSIFICATION_MISMATCH").field,
    "questions.0.skillCode",
  );
});

test("approval queue excludes confirmed approvals but can retain the brief success state", async () => {
  const run = await generated("Placement");
  const proposal = run.proposals[0];
  store.select(run.id, [proposal.id], true);
  await store.commit(
    run.id,
    [proposal.id],
    "approve",
    false,
    "Source reviewed.",
  );
  const current = store.get(run.id);
  assert.equal(current.proposals.length, run.proposals.length);
  assert.ok(!current.proposals.find((p) => p.id === proposal.id).selected);
  assert.ok(!model.filterProposals(current).some((p) => p.id === proposal.id));
  assert.ok(
    model
      .filterProposals(current, [proposal.id])
      .some((p) => p.id === proposal.id),
  );
});

test("manual classification sends the Coordinator's skill and level choices and needs both", async () => {
  await withLiveDocuments(async (run, request) => {
    store.settings(run.id, { skills: ["Reading"], levels: ["B1"] });
    await store.generate(run.id, 0);
    assert.equal(request().autoClassify, false);
    assert.deepEqual(request().skills, ["Reading"]);
    assert.deepEqual(request().levels, ["B1"]);
  });
  await withLiveDocuments(async (run) => {
    store.settings(run.id, { skills: [] });
    await store.generate(run.id, 0);
    const current = store.get(run.id);
    assert.equal(current.status, "failed");
    assert.equal(current.error, "settingsInvalid");
    assert.equal(current.jobId, null);
  });
});

test("canReconfigure releases only a live job that produced nothing", () => {
  const base = {
    live: true,
    jobId: 5,
    status: "cancelled",
    proposals: [],
    sourceProgress: { completedBatches: 0 },
    busy: false,
  };
  assert.equal(model.canReconfigure(base), true);
  assert.equal(model.canReconfigure({ ...base, status: "failed" }), true);
  assert.equal(model.canReconfigure({ ...base, status: "ready" }), false);
  assert.equal(model.canReconfigure({ ...base, proposals: [{}] }), false);
  assert.equal(
    model.canReconfigure({ ...base, sourceProgress: { completedBatches: 1 } }),
    false,
  );
  assert.equal(model.canReconfigure({ ...base, live: false }), false);
  assert.equal(model.canReconfigure({ ...base, jobId: null }), false);
  assert.equal(model.inputsLocked(base), false);
  assert.equal(model.inputsLocked({ ...base, status: "processing" }), true);
  assert.equal(
    model.inputsLocked({ ...base, status: "ready", proposals: [{}] }),
    true,
  );
  assert.equal(model.inputsLocked({ ...base, busy: true }), true);
});

test("looksLikeQuestionBank recognises numbered questions with lettered options only", () => {
  assert.equal(
    model.looksLikeQuestionBank(
      "Question 1: A. consist B. account C. hold D. make Question 2: A. causes B. makes C. gets D. does Question 3: A. put B. bring C. make D. take",
    ),
    true,
  );
  assert.equal(
    model.looksLikeQuestionBank(
      "1. Paul wasn't at the party. He ____ (go) home. 2. She ____ (live) in London. 3. After they ____ (eat) the shellfish.",
    ),
    false,
  );
  assert.equal(
    model.looksLikeQuestionBank(
      "Câu 1: A. one B. two C. three D. four Câu 2: A. a B. b C. c D. d Câu 3: A. x B. y C. z D. w",
    ),
    true,
  );
  assert.equal(
    model.looksLikeQuestionBank("Section A. A short reading passage."),
    false,
  );
});

test("cancelling before any result frees the settings, and the next start is a fresh job", async () => {
  await withLiveDocuments(async (run, request) => {
    const harnessRun = documents.run;
    const harnessGet = documents.get;
    documents.run = (_bank, _id, _expected, signal) =>
      new Promise((_resolve, reject) => {
        signal.addEventListener(
          "abort",
          () => reject(new Error("Cancelled request")),
          { once: true },
        );
      });
    documents.get = async (...args) => ({
      ...(await harnessGet(...args)),
      status: "Cancelled",
    });
    const pending = store.generate(run.id, 0);
    await new Promise((resolve) => setTimeout(resolve, 10));
    assert.equal(store.get(run.id).status, "processing");
    await store.cancel(run.id);
    await pending;
    const cancelled = store.get(run.id);
    assert.equal(cancelled.status, "cancelled");
    assert.ok(model.canReconfigure(cancelled));
    assert.equal(model.inputsLocked(cancelled), false);
    const firstJob = cancelled.jobId;
    const firstKey = request().idempotencyKey;

    store.settings(run.id, { skills: ["Reading"], levels: ["B1"], count: 5 });
    assert.deepEqual(store.get(run.id).settings.skills, ["Reading"]);

    documents.run = harnessRun;
    documents.get = harnessGet;
    await store.generate(run.id, 0);
    const restarted = store.get(run.id);
    assert.notEqual(restarted.jobId, firstJob);
    assert.notEqual(request().idempotencyKey, firstKey);
    assert.deepEqual(request().skills, ["Reading"]);
    assert.equal(request().count, 5);
    assert.equal(restarted.status, "ready");
    assert.ok(restarted.proposals.length > 0);
  });
});

test("after a failed first request the run can be edited and retried as a new job", async () => {
  await withLiveDocuments(async (run, request) => {
    const harnessRun = documents.run;
    documents.run = async () => {
      throw new Error("CATALOG_AI_GENERATION_TIMEOUT");
    };
    await store.generate(run.id, 0);
    const failed = store.get(run.id);
    assert.equal(failed.status, "failed");
    assert.equal(failed.error, "CATALOG_AI_GENERATION_TIMEOUT");
    assert.ok(model.canReconfigure(failed));
    const firstJob = failed.jobId;
    const firstKey = request().idempotencyKey;

    let released = 0;
    documents.cancel = async () => {
      released++;
    };
    store.settings(run.id, { count: 5 });
    assert.equal(store.get(run.id).settings.count, 5);

    documents.run = harnessRun;
    await store.generate(run.id, 0);
    assert.equal(released, 1);
    assert.notEqual(store.get(run.id).jobId, firstJob);
    assert.notEqual(request().idempotencyKey, firstKey);
    assert.equal(request().count, 5);
    assert.equal(store.get(run.id).status, "ready");
  });
});

test("a run keeps what the AI returned and why proposals were dropped", async () => {
  await withLiveDocuments(async (run) => {
    const harnessRun = documents.run;
    documents.run = async (...args) => {
      const job = await harnessRun(...args);
      job.manifest = {
        ...job.manifest,
        aiCalls: 2,
        generatedProposals: 6,
        rejectedProposals: 3,
        rejectionReasons: { QUOTE_NOT_IN_SOURCE: 3 },
      };
      return job;
    };
    await store.generate(run.id, 0);
    assert.deepEqual(store.get(run.id).generation, {
      calls: 2,
      generated: 6,
      rejected: 3,
      reasons: { QUOTE_NOT_IN_SOURCE: 3 },
    });
  });
});
