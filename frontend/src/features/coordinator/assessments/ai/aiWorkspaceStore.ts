import {
  catalogDocumentApi,
  type CatalogDocumentJob,
  type CatalogDocumentSource,
} from "../api/catalogDocumentApi";
import { catalogApi, type CatalogQualityCheck } from "../api/catalogApi";
import { normalizeApiError } from "@/shared/api/apiError";
import { type CatalogEditorLookups } from "../editor/catalogLookups";
import { buildSampleAiIngestionJob } from "../catalogSeedData";
import {
  catalogPreviewStore,
  retainWorkspaceAudio,
  releaseWorkspaceAudio,
} from "../preview/catalogPreviewStore";
import {
  createEditorDraft,
  type CatalogEditorDraft,
} from "../editor/catalogEditorModel";
import type { CatalogBankType, CefrBand } from "../types/catalog";
import {
  canReconfigure,
  draftFromProposal,
  inputsLocked,
  isSaved,
  proposalIssues,
  proposalReviewIssues,
  proposalPayload,
  sampleSources,
  type AiProposal,
  type AiRun,
  type AiSettings,
  type AiSource,
} from "./aiWorkspaceModel";

const runs = new Map<string, AiRun>(),
  listeners = new Set<() => void>(),
  epochs = new Map<string, number>(),
  locked = new Set<string>();
const aliases = new Map<string, string>();
const generating = new Set<string>();
const generationControllers = new Map<string, AbortController>();
const resolve = (id: string) => aliases.get(id) ?? id;
let nextId = 0;
const notify = () => listeners.forEach((fn) => fn());
function update(id: string, fn: (run: AiRun) => AiRun) {
  id = resolve(id);
  const run = runs.get(resolve(id));
  if (!run) throw new Error("AI workspace not found");
  const next = fn(run);
  runs.set(id, next);
  notify();
  return next;
}
const failure = (message: string) => new Error(message);
export const aiWorkspaceStore = {
  subscribe(fn: () => void) {
    listeners.add(fn);
    return () => {
      listeners.delete(fn);
    };
  },
  get(id: string) {
    return runs.get(resolve(id)) ?? null;
  },
  latest(bank: CatalogBankType, live?: boolean) {
    return (
      [...runs.values()]
        .filter(
          (r) =>
            r.bank === bank && (live === undefined || Boolean(r.live) === live),
        )
        .at(-1) ?? null
    );
  },
  create(
    bank: CatalogBankType,
    previous?: AiRun,
    live = previous?.live ?? false,
  ) {
    const id = live ? `live-${crypto.randomUUID()}` : `run-${++nextId}`;
    const run: AiRun = {
      id,
      bank,
      live,
      lookups: previous?.lookups,
      jobId: null,
      startKey: live ? crypto.randomUUID() : undefined,
      sources: previous
        ? structuredClone(previous.sources)
        : live
          ? []
          : sampleSources(bank),
      sourceSnapshot: [],
      settings: previous
        ? structuredClone(previous.settings)
        : {
            // Skills and levels are honoured unless the Coordinator explicitly lets AI classify.
            autoClassify: false,
            skills: live
              ? ["Grammar", "Vocabulary", "Reading"]
              : ["Grammar", "Vocabulary", "Reading", "Listening"],
            levels: live
              ? ["PreA1", "A1", "A2", "B1", "B2", "C1", "C2"]
              : ["A2", "B1", "B2"],
            mode: "GenerateQuestions",
            count: 10,
            instruction: "",
          },
      status: "setup",
      error: null,
      proposals: [],
      dirty: false,
      busy: false,
      partial: false,
      view: {
        sourceOpen: true,
        sourceId: null,
        segmentId: null,
        proposalId: null,
        query: "",
        skill: "all",
        level: "all",
        sourceFilter: "all",
        limit: 20,
        listScroll: 0,
      },
    };
    runs.set(id, run);
    notify();
    return run;
  },
  setLookups(id: string, lookups: CatalogEditorLookups) {
    if (runs.has(resolve(id))) update(id, (r) => ({ ...r, lookups }));
  },
  async loadLive(
    id: string,
    bank: CatalogBankType,
    lookups: CatalogEditorLookups,
  ) {
    const number = Number(id.replace(/^job-/, ""));
    if (!Number.isSafeInteger(number) || number <= 0) return;
    await hydrateLive(id, await catalogDocumentApi.get(bank, number), lookups);
  },
  view(id: string, patch: Partial<AiRun["view"]>) {
    return update(id, (r) => ({ ...r, view: { ...r.view, ...patch } }));
  },
  setError(id: string, error: string | null) {
    return update(id, (run) => ({ ...run, error }));
  },
  settings(id: string, patch: Partial<AiSettings>) {
    return update(id, (r) =>
      inputsLocked(r)
        ? r
        : {
            ...r,
            settings: { ...r.settings, ...patch },
            dirty: true,
            error: null,
          },
    );
  },
  selectSource(id: string, sourceId: string, selected: boolean) {
    return update(id, (r) =>
      r.busy || r.status === "processing"
        ? r
        : {
            ...r,
            sources: r.sources.map((s) =>
              s.id === sourceId &&
              (s.kind === "sample" || s.kind === "remote") &&
              !s.removed
                ? { ...s, selected }
                : s,
            ),
            dirty: true,
          },
    );
  },
  removeSource(id: string, sourceId: string) {
    return update(id, (r) =>
      r.busy || r.status === "processing"
        ? r
        : {
            ...r,
            sources: r.sources.map((s) =>
              s.id === sourceId ? { ...s, selected: false, removed: true } : s,
            ),
            dirty: true,
          },
    );
  },
  async addFile(id: string, file: File) {
    if (
      !/\.(pdf|docx|txt|md|markdown)$/i.test(file.name) ||
      !file.size ||
      file.size > 20 * 1024 * 1024
    )
      throw failure("fileInvalid");
    const run = runs.get(resolve(id))!;
    if (run.live) {
      if (inputsLocked(run)) throw failure("settingsInvalid");
      if (run.sources.filter((s) => !s.removed).length >= 5)
        throw failure("CATALOG_DOCUMENT_COUNT");
      update(id, (r) => ({ ...r, busy: true, error: null }));
      let uploaded: CatalogDocumentSource;
      try {
        uploaded = await catalogDocumentApi.upload(run.bank, file);
      } finally {
        update(id, (r) => ({ ...r, busy: false }));
      }
      if (run.sources.some((s) => !s.removed && s.id === String(uploaded.id)))
        throw failure("fileDuplicate");
      const source = remoteSource(uploaded);
      update(id, (r) => ({
        ...r,
        sources: [...r.sources, source],
        dirty: true,
        view: {
          ...r.view,
          sourceOpen: true,
          sourceId: source.id,
          segmentId: null,
        },
      }));
      return source;
    }
    if (
      run.sources.some(
        (s) => !s.removed && s.name === file.name && s.size === file.size,
      )
    )
      throw failure("fileDuplicate");
    const text = /\.(txt|md|markdown)$/i.test(file.name)
      ? (await file.text()).slice(0, 50000)
      : "";
    const source: AiSource = {
      id: `local-${++nextId}`,
      version: 1,
      name: file.name,
      size: file.size,
      kind: "local",
      selected: false,
      removed: false,
      text,
      segments: [],
      file,
    };
    update(id, (r) => ({
      ...r,
      sources: [...r.sources, source],
      dirty: true,
      view: {
        ...r.view,
        sourceOpen: true,
        sourceId: source.id,
        segmentId: null,
      },
    }));
    return source;
  },
  async cancel(id: string) {
    const run = runs.get(resolve(id))!;
    if (run.live && run.jobId !== null) {
      if (run.busy) return run;
      update(id, (current) => ({ ...current, busy: true }));
      try {
        try {
          await catalogDocumentApi.cancel(run.bank, run.jobId);
        } catch (error) {
          if (normalizeApiError(error).code !== "CATALOG_JOB_FINISHED")
            throw error;
        }
        epochs.set(run.id, (epochs.get(run.id) ?? 0) + 1);
        generationControllers.get(run.id)?.abort();
        await hydrateLive(
          run.id,
          await catalogDocumentApi.get(run.bank, run.jobId),
          run.lookups!,
        );
      } catch (error) {
        update(id, (r) => ({
          ...r,
          error: normalizeApiError(error).code || "saveFailed",
          busy: false,
        }));
        return run;
      }
      return runs.get(resolve(id))!;
    }
    epochs.set(id, (epochs.get(id) ?? 0) + 1);
    return update(id, (r) => ({ ...r, status: "cancelled", dirty: true }));
  },
  async generate(id: string, delay = 450, continueProcessing = false) {
    const stale = runs.get(resolve(id));
    if (
      stale &&
      !continueProcessing &&
      !stale.busy &&
      !generating.has(stale.id) &&
      canReconfigure(stale)
    ) {
      // The earlier job was cancelled or failed without results: begin a fresh job with its own request key
      // instead of re-running a job that can no longer change, so edited settings really apply.
      if (stale.status === "failed" && stale.jobId !== null)
        await catalogDocumentApi
          .cancel(stale.bank, stale.jobId)
          .catch(() => undefined);
      update(id, (r) => ({
        ...r,
        jobId: null,
        leaseUntil: null,
        status: "setup",
        partial: false,
        sourceProgress: undefined,
        generation: undefined,
        error: null,
        startKey: crypto.randomUUID(),
      }));
    }
    const run = runs.get(resolve(id))!;
    if (
      generating.has(run.id) ||
      run.busy ||
      (run.status === "processing" &&
        (!run.live ||
          !run.leaseUntil ||
          new Date(run.leaseUntil).getTime() > Date.now()))
    )
      return;
    if (run.live) {
      const controller = new AbortController();
      const liveEpoch = (epochs.get(run.id) ?? 0) + 1;
      epochs.set(run.id, liveEpoch);
      generationControllers.set(run.id, controller);
      generating.add(run.id);
      update(id, (r) => ({ ...r, busy: r.jobId === null, error: null }));
      try {
        if (!run.lookups?.live) throw failure("CATALOG_LOOKUPS_REQUIRED");
        if (run.jobId === null) {
          const sourceIds = run.sources
            .filter((s) => s.selected && !s.removed && s.kind === "remote")
            .map((s) => Number(s.id));
          if (
            !sourceIds.length ||
            (!run.settings.autoClassify &&
              (!run.settings.skills.length || !run.settings.levels.length)) ||
            !Number.isInteger(run.settings.count) ||
            run.settings.count < 1 ||
            run.settings.count > 40
          )
            throw failure("settingsInvalid");
          const started = await catalogDocumentApi.start(run.bank, {
            mode: run.settings.mode ?? "GenerateQuestions",
            autoClassify: run.settings.autoClassify ?? false,
            documentIds: sourceIds,
            skills: run.settings.skills,
            levels: run.settings.levels,
            count: run.settings.count,
            instruction: run.settings.instruction,
            acknowledgePartialSources:
              run.settings.acknowledgePartialSources ?? false,
            idempotencyKey: run.startKey ?? run.id,
          });
          const canonical = `job-${started.id}`;
          generating.add(canonical);
          generationControllers.set(canonical, controller);
          epochs.set(canonical, liveEpoch);
          aliases.set(id, canonical);
          if (run.id !== id) aliases.set(run.id, canonical);
          runs.delete(id);
          runs.delete(run.id);
          runs.set(canonical, {
            ...run,
            id: canonical,
            jobId: started.id,
            sourceSnapshot: run.sources.filter((s) =>
              sourceIds.includes(Number(s.id)),
            ),
            status: "processing",
            busy: false,
            dirty: false,
            error: null,
          });
          notify();
        } else update(id, (r) => ({ ...r, status: "processing", error: null }));
        const current = runs.get(resolve(id))!;
        const result = await catalogDocumentApi.run(
          current.bank,
          current.jobId!,
          continueProcessing
            ? current.sourceProgress?.completedBatches
            : undefined,
          controller.signal,
        );
        if (epochs.get(current.id) === liveEpoch)
          await hydrateLive(current.id, result, current.lookups!);
      } catch (error) {
        const current = runs.get(resolve(id))!;
        if (epochs.get(current.id) !== liveEpoch) return;
        if (
          normalizeApiError(error).code === "CATALOG_JOB_PROCESSING" &&
          current.jobId &&
          current.lookups
        ) {
          await hydrateLive(
            current.id,
            await catalogDocumentApi.get(current.bank, current.jobId),
            current.lookups,
          );
        } else {
          update(id, (r) => ({
            ...r,
            status: "failed",
            error:
              normalizeApiError(error).code ||
              (error instanceof Error ? error.message : "generationFailed"),
          }));
        }
      } finally {
        if (generationControllers.get(resolve(id)) === controller) {
          generating.delete(run.id);
          generating.delete(resolve(id));
          generationControllers.delete(run.id);
          generationControllers.delete(resolve(id));
        }
        if (epochs.get(resolve(id)) === liveEpoch)
          update(id, (r) => ({ ...r, busy: false }));
      }
      return;
    }
    if (run.proposals.length) throw failure("newRunRequired");
    const sources = run.sources.filter(
      (s) => s.selected && !s.removed && s.kind === "sample",
    );
    if (
      !sources.length ||
      !run.settings.skills.length ||
      !run.settings.levels.length ||
      !Number.isInteger(run.settings.count) ||
      run.settings.count < 1 ||
      run.settings.count > 100
    ) {
      update(id, (r) => ({ ...r, error: "settingsInvalid" }));
      throw failure("settingsInvalid");
    }
    const epoch = (epochs.get(id) ?? 0) + 1;
    epochs.set(id, epoch);
    update(id, (r) => ({
      ...r,
      status: "processing",
      error: null,
      sourceSnapshot: structuredClone(sources),
      dirty: true,
    }));
    try {
      await new Promise((resolve) => setTimeout(resolve, delay));
      if (epochs.get(id) !== epoch) return;
      const job = await catalogPreviewStore.startWholeDocumentAiIngestion({
        bankType: run.bank,
        fileName: sources.map((s) => s.name).join("; "),
        fileSizeBytes: sources.reduce((n, s) => n + s.size, 0),
        requestedCefrBands: run.settings.levels,
        requestedSkills: run.settings.skills,
      });
      if (epochs.get(id) !== epoch) return;
      const proposals: AiProposal[] = [];
      for (const source of sources) {
        const items = buildSampleAiIngestionJob(
          run.bank,
          source.name,
        ).proposals.filter(
          (p) =>
            (p.entryKind === "questionSet") ===
              (source.template === "reading") &&
            run.settings.skills.includes(p.suggestedSkillCode) &&
            run.settings.levels.includes(p.suggestedCefr),
        );
        for (const prop of items) {
          if (proposals.length >= run.settings.count) break;
          const segment = source.segments.find(
            (s) => s.id === prop.proposalId,
          )!;
          const draft = draftFromProposal(prop, run.bank);
          draft.questions = draft.questions.map((q) => ({
            ...q,
            sourceDocumentName: source.name,
            contentJobId: job.id,
          }));
          proposals.push({
            id: `${id}-${source.id}-${prop.proposalId}`,
            jobId: job.id,
            draft,
            references: [
              {
                sourceId: source.id,
                version: source.version,
                segmentId: segment.id,
                location: segment.location,
                quote: prop.sourceExcerpt,
              },
            ],
            revision: 1,
            selected: false,
            showIssues: false,
            savedRevision: null,
            savedEntry: null,
            originalSuggestion: {
              skill: prop.suggestedSkillCode,
              cefr: prop.suggestedCefr,
            },
          });
        }
      }
      update(id, (r) => ({
        ...r,
        status: "ready",
        jobId: job.id,
        proposals,
        partial: proposals.length < run.settings.count,
        view: { ...r.view, proposalId: null, limit: 20 },
      }));
    } catch {
      if (epochs.get(id) === epoch)
        update(id, (r) => ({
          ...r,
          status: "failed",
          error: "generationFailed",
        }));
    }
  },
  edit(id: string, proposalId: string, draft: CatalogEditorDraft) {
    return update(id, (r) => {
      if (r.busy) return r;
      const proposals = r.proposals.map((p) => {
        if (
          p.id !== proposalId ||
          JSON.stringify(p.draft) === JSON.stringify(draft)
        )
          return p;
        if (draft.audio?.local && draft.audio.url)
          retainWorkspaceAudio(
            `${id}:${proposalId}`,
            draft.audio.storageKey ?? draft.audio.name,
            draft.audio.url,
          );
        else releaseWorkspaceAudio(`${id}:${proposalId}`);
        return {
          ...p,
          draft: structuredClone(draft),
          revision: p.revision + 1,
          approvalFailure: undefined,
        };
      });
      return { ...r, proposals, dirty: true };
    });
  },
  showIssues(id: string, ids: string[]) {
    return update(id, (r) => ({
      ...r,
      proposals: r.proposals.map((p) =>
        ids.includes(p.id) ? { ...p, showIssues: true } : p,
      ),
    }));
  },
  select(id: string, ids: string[], selected: boolean) {
    return update(id, (r) =>
      r.busy
        ? r
        : {
            ...r,
            proposals: r.proposals.map((p) =>
              ids.includes(p.id) ? { ...p, selected } : p,
            ),
          },
    );
  },
  async remove(id: string, proposalId: string) {
    const initial = runs.get(resolve(id))!;
    if (initial.busy || initial.status === "processing") return;
    if (initial.live && initial.jobId !== null) {
      update(id, (run) => ({ ...run, busy: true, error: null }));
      try {
        await catalogDocumentApi.discard(
          initial.bank,
          initial.jobId,
          proposalId,
        );
      } catch (error) {
        update(id, (run) => ({
          ...run,
          error: normalizeApiError(error).code || "saveFailed",
        }));
        throw error;
      } finally {
        update(id, (run) => ({ ...run, busy: false }));
      }
    }
    return update(id, (run) => ({
      ...run,
      discardedProposalCount: (run.discardedProposalCount ?? 0) + 1,
      proposals: run.proposals.filter((proposal) => proposal.id !== proposalId),
      dirty: initial.live
        ? run.proposals.some(
            (proposal) =>
              proposal.id !== proposalId &&
              proposal.revision > 1 &&
              !isSaved(proposal),
          )
        : true,
      view: {
        ...run.view,
        proposalId:
          run.view.proposalId === proposalId ? null : run.view.proposalId,
      },
    }));
  },
  batch(
    id: string,
    ids: string[],
    patch: { cefr?: CefrBand; detailLabel?: string | null },
  ) {
    const run = runs.get(resolve(id))!;
    const targets = run.proposals.filter((p) => ids.includes(p.id));
    if (
      run.busy ||
      targets.some((p) => p.draft.kind !== "question") ||
      !targets.length
    )
      throw failure("batchIncompatible");
    const trimmedLabel =
      patch.detailLabel !== undefined
        ? patch.detailLabel?.trim() || null
        : undefined;
    if (trimmedLabel && trimmedLabel.length > 60)
      throw failure("batchIncompatible");
    for (const p of targets) {
      const draft = structuredClone(p.draft);
      draft.questions = draft.questions.map((q) => ({
        ...q,
        targetCefr: patch.cefr ?? q.targetCefr,
        detailLabel: trimmedLabel === undefined ? q.detailLabel : trimmedLabel,
      }));
      this.edit(id, p.id, draft);
    }
  },
  async commit(
    id: string,
    ids: string[],
    mode: "draft" | "approve",
    onlyClean = false,
    reviewComment = "",
    expectedRevisions?: Record<string, number>,
    qualityChecks?: Record<string, CatalogQualityCheck>,
  ) {
    if (locked.has(id)) return { saved: 0, skipped: 0 };
    locked.add(id);
    const initial = runs.get(resolve(id))!;
    try {
      update(id, (r) => ({ ...r, error: null }));
      const chosen = initial.proposals.filter((p) => ids.includes(p.id));
      if (
        expectedRevisions &&
        (chosen.length !== ids.length ||
          chosen.some((p) => expectedRevisions[p.id] !== p.revision))
      )
        throw failure("approvalChanged");
      if (
        chosen.some((p) =>
          p.references.some(
            (ref) =>
              !initial.sourceSnapshot.some(
                (s) =>
                  s.id === ref.sourceId &&
                  s.version === ref.version &&
                  s.segments.some((segment) => segment.id === ref.segmentId),
              ),
          ),
        )
      )
        throw failure("sourceRequired");
      if (!chosen.length || initial.status === "processing")
        throw failure("nothingSelected");
      if (chosen.some((proposal) => proposal.removedFromBank))
        throw failure("CATALOG_SAVED_ENTRY_REMOVED");
      const changed = chosen.filter(
        (p) =>
          !isSaved(p) ||
          (mode === "approve" &&
            p.savedEntry &&
            (p.savedEntry.entryKind === "question"
              ? p.savedEntry.item
              : p.savedEntry.set
            ).reviewStatus !== "Approved"),
      );
      const invalid = changed.filter((p) =>
        proposalIssues(
          p,
          mode === "draft" ? "draft" : "review",
          initial.lookups,
        ).some((i) => i.severity === "blocker"),
      );
      if (invalid.length) {
        update(id, (r) => ({
          ...r,
          proposals: r.proposals.map((p) =>
            invalid.some((item) => item.id === p.id)
              ? { ...p, showIssues: true }
              : p,
          ),
        }));
        if (!(initial.live && mode === "approve"))
          throw failure(mode === "draft" ? "draftInvalid" : "reviewRequired");
      }
      const targets = changed.filter(
        (p) =>
          !invalid.includes(p) &&
          !(
            initial.live &&
            mode === "approve" &&
            (!qualityChecks?.[p.id] ||
              qualityChecks[p.id].executionStatus !== "Succeeded" ||
              proposalReviewIssues(
                p,
                initial.lookups!,
                qualityChecks[p.id],
              ).some((issue) => issue.severity === "blocker"))
          ) &&
          !(
            mode === "approve" &&
            onlyClean &&
            proposalReviewIssues(
              p,
              initial.lookups!,
              qualityChecks?.[p.id],
            ).some((i) => i.severity === "warning")
          ),
      );
      if (!targets.length) return { saved: 0, skipped: changed.length };
      update(id, (r) => ({ ...r, busy: true, error: null }));
      let saved = 0;
      const failures: string[] = [];
      for (const p of targets) {
        try {
          if (initial.live && p.draft.audio?.local && p.draft.audio.file) {
            const audio = await catalogApi.uploadAudio(
              initial.bank,
              p.draft.audio.file,
            );
            p.draft.audio = {
              ...p.draft.audio,
              local: false,
              storageKey: audio.storageKey,
              url: audio.url,
              file: undefined,
            };
          }
          const payload = proposalPayload(p, initial);
          let entry =
            initial.live && isSaved(p) && p.savedEntry
              ? p.savedEntry
              : initial.live
                ? await catalogDocumentApi.save(
                    initial.bank,
                    initial.jobId!,
                    p.id,
                    payload,
                  )
                : payload.kind === "question"
                  ? await catalogPreviewStore.saveQuestionDraft(payload.value, {
                      fastApprove: mode === "approve",
                      placementTargetEligibility: "Eligible",
                      reviewNotes: reviewComment,
                    })
                  : await catalogPreviewStore.saveQuestionSetDraft(
                      payload.value,
                      {
                        fastApprove: mode === "approve",
                        placementTargetEligibility: "Eligible",
                        reviewNotes: reviewComment,
                      },
                    );
          if (initial.live && mode === "approve")
            entry = await catalogApi.approve(
              initial.bank,
              entry,
              qualityChecks![p.id],
              reviewComment,
            );
          update(id, (r) => ({
            ...r,
            proposals: r.proposals.map((current) =>
              current.id === p.id
                ? {
                    ...current,
                    savedRevision: p.revision,
                    savedEntry: entry,
                    selected:
                      (entry.entryKind === "question" ? entry.item : entry.set)
                        .reviewStatus === "Approved"
                        ? false
                        : current.selected,
                    approvalFailure: undefined,
                    savedChildren:
                      entry.entryKind === "questionSet"
                        ? Object.fromEntries(
                            p.draft.questions.map((q, i) => [
                              q.clientId,
                              entry.set.questions[i].id,
                            ]),
                          )
                        : undefined,
                  }
                : current,
            ),
          }));
          saved++;
        } catch (error) {
          if (!(initial.live && mode === "approve")) throw error;
          const code = normalizeApiError(error).code || "DEFAULT";
          failures.push(p.id);
          update(id, (r) => ({
            ...r,
            proposals: r.proposals.map((current) =>
              current.id === p.id
                ? { ...current, approvalFailure: code }
                : current,
            ),
          }));
        }
      }
      update(id, (r) => ({
        ...r,
        dirty: r.proposals.some((p) => !isSaved(p)),
      }));
      return { saved, skipped: changed.length - saved, failures };
    } catch (error) {
      update(id, (r) => ({
        ...r,
        error:
          normalizeApiError(error).code ||
          (error instanceof Error ? error.message : "saveFailed"),
      }));
      throw error;
    } finally {
      locked.delete(id);
      update(id, (r) => ({ ...r, busy: false }));
    }
  },
};

function remoteSource(d: CatalogDocumentSource): AiSource {
  return {
    id: String(d.id),
    version: 1,
    name: d.name,
    size: d.size,
    kind: "remote",
    selected: true,
    removed: false,
    text: d.segments.map((s) => s.text).join("\n\n"),
    segments: d.segments.map((s) => ({ ...s, id: String(s.id) })),
    warnings: d.warnings,
    partial: d.extractionStatus === "Partial",
  };
}
async function hydrateLive(
  id: string,
  job: CatalogDocumentJob,
  lookups: CatalogEditorLookups,
) {
  const sources = job.sources.map(remoteSource);
  const existing = runs.get(resolve(id));
  if (
    (job.manifest.completedBatches ?? 0) <
    (existing?.sourceProgress?.completedBatches ?? 0)
  )
    return;
  const run =
    existing ?? aiWorkspaceStore.create(job.bankType, undefined, true);
  if (!existing) runs.delete(run.id);
  const proposals = await Promise.all(
    job.manifest.proposals
      .filter((stored) => !stored.discarded)
      .map(async (stored) => {
        const p = stored.proposal;
        const draft = draftFromProposal(
          {
            entryKind: p.entryKind,
            questionDraft: p.question ?? undefined,
            setDraft: p.set ?? undefined,
          },
          job.bankType,
          lookups,
        );
        const saved = stored.savedEntryId
          ? await catalogApi
              .getEntry(job.bankType, stored.savedEntryId)
              .catch((error) => {
                if (normalizeApiError(error).status === 404) return null;
                throw error;
              })
          : null;
        const originalSuggestion = {
          skill: draft.skillCode,
          cefr: draft.questions[0]?.targetCefr ?? null,
        };
        if (saved) {
          const savedDraft = createEditorDraft(
            saved.entryKind,
            job.bankType,
            saved,
            draft.skillCode,
            null,
            lookups,
          );
          Object.assign(draft, savedDraft);
        }
        const previous = existing?.proposals.find((item) => item.id === p.id);
        if (previous && !isSaved(previous) && previous.revision > 1)
          return { ...previous, savedEntry: saved ?? previous.savedEntry };
        return {
          id: p.id,
          jobId: job.id,
          draft,
          references: p.references.map((ref) => {
            const source = sources.find((s) =>
              s.segments.some(
                (segment) => segment.id === String(ref.segmentId),
              ),
            )!;
            return {
              sourceId: source.id,
              version: source.version,
              segmentId: String(ref.segmentId),
              location: source.segments.find(
                (s) => s.id === String(ref.segmentId),
              )!.location,
              quote: ref.quote,
            };
          }),
          revision: 1,
          selected: previous?.selected ?? false,
          showIssues: false,
          savedRevision: saved ? 1 : null,
          savedEntry: saved,
          removedFromBank: Boolean(stored.savedEntryId && !saved),
          savedChildren:
            saved?.entryKind === "questionSet"
              ? Object.fromEntries(
                  draft.questions.map((q, i) => [
                    q.clientId,
                    saved.set.questions[i].id,
                  ]),
                )
              : undefined,
          warnings: p.warnings,
          originalSuggestion,
        } satisfies AiProposal;
      }),
  );
  runs.set(id, {
    ...run,
    id,
    bank: job.bankType,
    live: true,
    lookups,
    jobId: job.id,
    leaseUntil: job.leaseUntil,
    sources,
    sourceSnapshot: sources,
    view: existing
      ? existing.view
      : { ...run.view, sourceOpen: !proposals.length },
    settings: { ...job.settings },
    status:
      job.status === "Review" || job.status === "Completed"
        ? "ready"
        : job.status === "Cancelled"
          ? "cancelled"
          : job.status === "Failed"
            ? "failed"
            : job.status === "Processing"
              ? "processing"
              : "setup",
    proposals,
    dirty: proposals.some(
      (proposal) => proposal.revision > 1 && !isSaved(proposal),
    ),
    busy: false,
    partial: job.manifest.partial,
    discardedProposalCount: job.manifest.proposals.filter(
      (proposal) => proposal.discarded,
    ).length,
    generation:
      (job.manifest.aiCalls ?? 0) > 0
        ? {
            calls: job.manifest.aiCalls ?? 0,
            generated: job.manifest.generatedProposals ?? 0,
            rejected: job.manifest.rejectedProposals ?? 0,
            reasons: job.manifest.rejectionReasons ?? {},
          }
        : undefined,
    sourceProgress: {
      processedSegments: job.manifest.processedSegments ?? 0,
      totalSegments: job.manifest.totalSegments ?? 0,
      completedBatches: job.manifest.completedBatches ?? 0,
      hasMoreSources: job.manifest.hasMoreSources ?? false,
    },
    error: job.errorCode,
  });
  notify();
}
