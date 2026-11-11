import assert from "node:assert/strict";
import { before, after, test } from "node:test";
import { fileURLToPath } from "node:url";
import { createServer } from "vite";

let vite, model, seed, store, editor, approval;
before(async () => {
  const root = fileURLToPath(new URL("..", import.meta.url));
  vite = await createServer({
    root,
    cacheDir: "artifacts/catalog-directory-unit/.vite",
    server: { middlewareMode: true },
    appType: "custom",
  });
  model = await vite.ssrLoadModule(
    "/src/features/coordinator/assessments/directory/catalogDirectoryModel.ts",
  );
  seed = await vite.ssrLoadModule(
    "/src/features/coordinator/assessments/catalogSeedData.ts",
  );
  ({ catalogPreviewStore: store } = await vite.ssrLoadModule(
    "/src/features/coordinator/assessments/preview/catalogPreviewStore.ts",
  ));
  approval = await vite.ssrLoadModule(
    "/src/features/coordinator/assessments/review/catalogApprovalSummary.ts",
  );
  editor = await vite.ssrLoadModule(
    "/src/features/coordinator/assessments/editor/catalogEditorModel.ts",
  );
});
after(async () => {
  await vite?.close();
});
const all = () => seed.buildInitialCatalogEntries("Practice");
const question = () =>
  structuredClone(all().find((e) => e.entryKind === "question"));
const set = () =>
  structuredClone(all().find((e) => e.entryKind === "questionSet"));

test("search normalizes case, accents and whitespace and finds codes and sources", () => {
  const entry = question();
  entry.item.sourceDocumentName =
    "Ngu\u1ed3n b\u00e0i h\u1ecdc Cambridge Unit 7.pdf";
  assert.equal(
    model.normalizeCatalogSearch("  \u0110\u1ec1   B\u00e0i  "),
    "de bai",
  );
  assert.equal(
    model.searchCatalogEntry(entry, "NGUON bai hoc").field,
    "source",
  );
  assert.equal(
    model.searchCatalogEntry(entry, model.catalogEntryCode(entry)).field,
    "code",
  );
  assert.equal(
    model.searchCatalogEntry(entry, "absentuniquephrase").matched,
    false,
  );
  entry.item.options[0].content = "hidden-option-evidence";
  assert.equal(
    model.searchCatalogEntry(entry, "hidden-option-evidence").field,
    "option",
  );
  entry.item.explanation.rationale = "unique-rationale-evidence";
  assert.equal(
    model.searchCatalogEntry(entry, "unique-rationale-evidence").field,
    "explanation",
  );
});

test("set search returns the exact global question number, searches detailLabel, and respects child skill and level", () => {
  const entry = set();
  const template = entry.set.questions[0];
  entry.set.questions = [
    {
      ...structuredClone(template),
      id: 701,
      questionId: 701,
      targetCefr: "A2",
      detailLabel: "Clause connector",
      prompt: "find needle-one",
    },
    {
      ...structuredClone(template),
      id: 702,
      questionId: 702,
      targetCefr: "B1",
      detailLabel: "Writer attitude",
      prompt: "find needle-two",
    },
  ];
  const match = model.searchCatalogEntry(entry, "needle-two");
  assert.equal(match.questionId, 702);
  assert.equal(match.questionNumber, 2);
  const labelMatch = model.searchCatalogEntry(entry, "attitude");
  assert.equal(labelMatch.field, "detailLabel");
  assert.equal(labelMatch.questionId, 702);
  assert.equal(labelMatch.questionNumber, 2);
  assert.equal(
    model.searchCatalogEntry(entry, "needle-two", {
      viewMode: "skill",
      skillCode: "Reading",
      cefr: "A2",
    }).matched,
    false,
  );
  assert.equal(
    model.searchCatalogEntry(entry, "needle-one needle-two").matched,
    false,
  );
  assert.equal(
    model.searchCatalogEntry(entry, "needle-two", {
      viewMode: "skill",
      skillCode: "Reading",
      cefr: "B1",
    }).matched,
    true,
  );
  entry.set.stimulus.text = "Shared migration evidence passage.";
  assert.equal(
    model.searchCatalogEntry(entry, "migration evidence").field,
    "passage",
  );
});

test("local result filtering searches beyond the first display batch and combines skill and level", async () => {
  const draft = editor.createEditorDraft(
    "questionSet",
    "Practice",
    null,
    "Reading",
  );
  draft.title = "Scope regression fixture";
  draft.questions = [
    {
      ...editor.blankQuestion("Practice", "Reading"),
      targetCefr: "A2",
      prompt: "scope-alpha",
    },
    {
      ...editor.blankQuestion("Practice", "Reading"),
      targetCefr: "B1",
      prompt: "scope-beta",
    },
  ];
  const saved = await store.saveQuestionSetDraft(editor.setPayload(draft));
  const base = {
    bankType: "Practice",
    viewMode: "skill",
    skillCode: "Reading",
    cefr: "A2",
  };
  assert.ok(
    (await store.getEntries({ ...base, search: "scope-alpha" })).some(
      (e) => e.id === saved.id,
    ),
  );
  assert.ok(
    !(await store.getEntries({ ...base, search: "scope-beta" })).some(
      (e) => e.id === saved.id,
    ),
  );
  assert.ok(
    !(
      await store.getEntries({ ...base, cefr: "B1", search: "scope-alpha" })
    ).some((e) => e.id === saved.id),
  );
  assert.ok(
    !(
      await store.getEntries({ bankType: "Placement", search: "scope-alpha" })
    ).some((e) => e.id === saved.id),
  );
});

test("sorting is deterministic, prioritizes stronger matches, and drops duplicate records", () => {
  const a = question(),
    b = question();
  a.id = "q-a";
  b.id = "q-b";
  a.item.id = a.item.questionId = 110;
  b.item.id = b.item.questionId = 120;
  a.item.prompt = "relevance-fixture";
  b.item.prompt = "Other content";
  b.item.explanation.rationale = "relevance-fixture";
  a.item.updatedAt = "2026-01-01T00:00:00Z";
  b.item.updatedAt = "2026-02-01T00:00:00Z";
  assert.deepEqual(
    model
      .sortCatalogEntries([b, a], "relevance-fixture", "relevance")
      .map((e) => e.id),
    [a.id, b.id],
  );
  assert.deepEqual(
    model.sortCatalogEntries([a, b], "", "recent").map((e) => e.id),
    [b.id, a.id],
  );
  assert.deepEqual(
    model.sortCatalogEntries([b, a], "", "code").map((e) => e.id),
    [a.id, b.id],
  );
  assert.deepEqual(
    model.uniqueCatalogEntries([a, b, a]).map((e) => e.id),
    [a.id, b.id],
  );
});

test("URL filters reject invalid values and a changed scope cannot restore an old result list", () => {
  const filters = model.readDirectoryFilters(
    new URLSearchParams(
      "q=water&cefr=B1&status=NeedsChanges&origin=AI&format=reading",
    ),
  );
  assert.equal(filters.sort, "relevance");
  assert.equal(filters.reviewStatus, "Draft");
  const bad = model.readDirectoryFilters(
    new URLSearchParams(
      "cefr=INVALID&status=INVALID&origin=INVALID&sort=INVALID&format=INVALID",
    ),
  );
  assert.equal(bad.cefr, "All");
  assert.equal(bad.reviewStatus, "All");
  assert.equal(bad.format, "all");
  const scope = model.catalogScopeKey({ ...filters, bankType: "Practice" });
  assert.equal(
    model.readCatalogSnapshot(
      { catalogView: { scopeKey: "other", visibleCount: 60 } },
      scope,
    ),
    null,
  );
  const snapshot = model.readCatalogSnapshot(
    {
      catalogView: {
        scopeKey: scope,
        visibleCount: -1,
        scrollY: NaN,
        anchorOffset: Infinity,
        selectedIds: ["q-1", 5, "q-1"],
      },
    },
    scope,
  );
  assert.equal(snapshot.visibleCount, 20);
  assert.equal(snapshot.scrollY, 0);
  assert.equal(snapshot.anchorOffset, 60);
  assert.deepEqual(snapshot.selectedIds, ["q-1"]);
});

test("restored display includes its anchor after result ordering changes", () => {
  const template = question();
  const entries = Array.from({ length: 85 }, (_, i) => ({
    ...template,
    id: `q-${i}`,
  }));
  assert.equal(model.initialCatalogLimit(entries, null), 20);
  assert.equal(
    model.initialCatalogLimit(entries, { visibleCount: 40, anchorId: "q-64" }),
    80,
  );
  assert.equal(
    model.initialCatalogLimit(entries, {
      visibleCount: 60,
      anchorId: "removed",
    }),
    60,
  );
});

test("question navigation preserves global numbering and filters incomplete questions without modifying drafts", () => {
  const rows = [
    { number: 1, prompt: "First task", issueCount: 0 },
    { number: 12, prompt: "A detailed task", issueCount: 2 },
    { number: 13, prompt: "Another task", issueCount: 1 },
  ];
  const original = structuredClone(rows);
  assert.deepEqual(
    model.filterQuestionNavigation(rows, "#12", false).map((q) => q.number),
    [12],
  );
  assert.deepEqual(
    model
      .filterQuestionNavigation(rows, "detailed TASK", true)
      .map((q) => q.number),
    [12],
  );
  assert.deepEqual(
    model.filterQuestionNavigation(rows, "", true).map((q) => q.number),
    [12, 13],
  );
  assert.deepEqual(model.filterQuestionNavigation(rows, "#99", false), []);
  assert.deepEqual(rows, original);
});

test("changing content type preserves archive and draft views", () => {
  for (const view of ["archived", "needsReview"]) {
    const params = new URLSearchParams(`bank=Practice&view=${view}&q=water`);
    const patch = model.catalogFormatFilterPatch({ viewMode: view }, "reading");
    for (const [key, value] of Object.entries(patch)) {
      if (value === null) params.delete(key);
      else params.set(key, value);
    }
    assert.equal(params.get("view"), view);
    assert.equal(params.get("q"), "water");
    assert.equal(params.get("format"), "reading");
    assert.equal(params.get("skill"), "Reading");
  }
  assert.deepEqual(
    model.catalogFormatFilterPatch(
      { viewMode: "skill", skillCode: "Reading" },
      "reading",
    ),
    { format: "reading" },
  );
  assert.deepEqual(
    model.catalogFormatFilterPatch(
      { viewMode: "skill", skillCode: "Reading" },
      "listening",
    ),
    { format: "listening", skill: "Listening" },
  );
  assert.deepEqual(
    model.catalogFormatFilterPatch(
      { viewMode: "skill", skillCode: "Reading" },
      "question",
    ),
    { format: "question", skill: null },
  );
});

test("approval summary excludes blockers from both clean and warning approvals", () => {
  const warning = {
    severity: "warning",
    code: "warning",
    field: "prompt",
    i18nKey: "warning",
  };
  const blocker = {
    severity: "blocker",
    code: "required",
    field: "prompt",
    i18nKey: "required",
  };
  assert.deepEqual(
    approval.summarizeCatalogApprovalIssues([
      [],
      [warning],
      [blocker],
      [warning, blocker],
    ]),
    { total: 4, clean: 1, warnings: 1, blocked: 2 },
  );
  assert.deepEqual(approval.summarizeCatalogApprovalIssues([[blocker]]), {
    total: 1,
    clean: 0,
    warnings: 0,
    blocked: 1,
  });
});

test("taxonomy counts distinct sets across skills", () => {
  const first = structuredClone(
    all().find(
      (entry) =>
        entry.entryKind === "questionSet" && entry.set.skillCode === "Reading",
    ),
  );
  const second = structuredClone(first);
  first.id = "set-count-1";
  first.set.reviewStatus = "Approved";
  first.set.questions = [
    { ...first.set.questions[0], targetCefr: "B1", detailLabel: "Main idea" },
  ];
  second.id = "set-count-2";
  second.set.reviewStatus = "Approved";
  second.set.questions = [
    { ...second.set.questions[0], targetCefr: "B1", detailLabel: "Main idea" },
    {
      ...second.set.questions[0],
      id: 99002,
      questionId: 99002,
      targetCefr: "B1",
      detailLabel: "Specific detail",
    },
  ];
  const unlabeled = question();
  unlabeled.item.detailLabel = null;
  unlabeled.item.targetCefr = "B1";
  const summary = seed.computeTaxonomySummaryFromEntries("Practice", [
    first,
    second,
    unlabeled,
  ]);
  const reading = summary.skills.find((skill) => skill.skillCode === "Reading");
  assert.equal(summary.stimulusSetCount, 2);
  assert.equal(reading.stimulusSetCount, 2);
  assert.equal(reading.totalCount, 3);
  assert.equal(reading.cefrCounts.B1, 3);
  assert.equal(summary.totalItems, 4);
  assert.equal(summary.cefrCounts.B1, 4);
});

test("older filter URL commits cannot overwrite a newer staged filter and the queue drains", () => {
  const old = new URLSearchParams("bank=Practice&q=Garden");
  const latest = new URLSearchParams("bank=Practice&q=Garden&cefr=B1");
  const pending = [old.toString(), latest.toString()];
  const intermediate = model.reconcileCatalogDirectoryParams(
    latest,
    pending,
    old,
    "bank=Practice",
  );
  assert.equal(intermediate.latest.get("cefr"), "B1");
  assert.deepEqual(intermediate.pending, [latest.toString()]);
  const repeated = model.reconcileCatalogDirectoryParams(
    intermediate.latest,
    intermediate.pending,
    old,
    old.toString(),
  );
  assert.equal(repeated.latest.get("cefr"), "B1");
  const settled = model.reconcileCatalogDirectoryParams(
    repeated.latest,
    repeated.pending,
    latest,
    old.toString(),
  );
  assert.equal(settled.latest.get("cefr"), "B1");
  assert.deepEqual(settled.pending, []);
});

test("browser Back and external directory navigation replace staged filters", () => {
  const staged = new URLSearchParams("bank=Placement&cefr=B2");
  const back = new URLSearchParams("bank=Practice&q=previous");
  const popped = model.reconcileCatalogDirectoryParams(
    staged,
    [staged.toString()],
    back,
    "bank=Practice",
    true,
  );
  assert.equal(popped.latest.get("bank"), "Practice");
  assert.equal(popped.latest.get("q"), "previous");
  assert.deepEqual(popped.pending, []);
  const external = model.reconcileCatalogDirectoryParams(
    staged,
    [staged.toString()],
    new URLSearchParams("view=archived"),
    "bank=Practice",
  );
  assert.equal(external.latest.get("view"), "archived");
  assert.deepEqual(external.pending, []);
});

test("approval separates unchecked and interrupted checks from content defects", () => {
  const valid = {
    id: 1,
    executionStatus: "Succeeded",
    findings: [],
    errorCode: null,
  };
  const failed = {
    ...valid,
    executionStatus: "Failed",
    errorCode: "CATALOG_AI_UNAVAILABLE",
  };
  const blocker = { severity: "blocker" };
  assert.equal(approval.catalogReviewStatus([], undefined, true), "pending");
  assert.equal(
    approval.catalogReviewStatus(
      [],
      { ...valid, executionStatus: "Running" },
      true,
    ),
    "pending",
  );
  assert.equal(approval.catalogReviewStatus([], failed, true), "failed");
  assert.equal(
    approval.catalogReviewStatus([blocker], failed, true),
    "blocked",
  );
  assert.equal(approval.catalogReviewStatus([], valid, true), "ready");
  assert.equal(approval.catalogReviewStatus([], undefined, false), "ready");
  const states = [undefined, failed, valid];
  const ready = states.filter(
    (check) => approval.catalogReviewStatus([], check, true) === "ready",
  );
  assert.equal(
    approval.summarizeCatalogApprovalIssues(ready.map(() => [])).clean,
    1,
  );
});
