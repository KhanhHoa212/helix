import { useEffect, useState } from "react";
import { Eye, FileText } from "lucide-react";
import ConfirmDialog from "@/components/common/ConfirmDialog";
import { useCatalogLookups } from "../editor/CatalogLookupContext";
import { useTranslation } from "@/shared/i18n";
import { cn } from "@/shared/utils/cn";
import { CatalogQuestionNavigator } from "../components/CatalogQuestionNavigator";
import { StimulusAndQuestionViewer } from "../components/StimulusAndQuestionViewer";
import { AuthoringIssues } from "../editor/AuthoringFields";
import { QuestionFields } from "../editor/QuestionFields";
import { StimulusFields } from "../editor/StimulusFields";
import {
  blankQuestion,
  changeSetSkill,
  duplicateQuestion,
  type CatalogEditorDraft,
} from "../editor/catalogEditorModel";
import { catalogSourceLocation } from "../directory/catalogLabels";
import { editorPreviewEntry } from "../editor/previewEntry";
import { AiAnswerConfirmation } from "./AiAnswerConfirmation";
import {
  groupReferences,
  proposalIssues,
  proposalApproval,
  type AiProposal,
  type AiRun,
} from "./aiWorkspaceModel";
import { aiWorkspaceStore as store } from "./aiWorkspaceStore";

export function AiProposalEditor({
  run,
  proposal,
  focusField,
  onCitation,
}: {
  run: AiRun;
  proposal: AiProposal;
  focusField?: string;
  onCitation: (index: number) => void;
}) {
  const { t } = useTranslation();
  const lookups = useCatalogLookups();
  const [activeKey, setActiveKey] = useState(() => {
    const questionIndex = /^questions\.(\d+)(?:\.|$)/.exec(
      focusField ?? "",
    )?.[1];
    return (
      proposal.draft.questions[Number(questionIndex ?? 0)]?.clientId ??
      proposal.draft.questions[0]?.clientId
    );
  });
  const [tab, setTab] = useState<"question" | "stimulus">("question");
  const [preview, setPreview] = useState(false);
  const [skill, setSkill] = useState<"Reading" | "Listening" | null>(null);
  const [deleteChild, setDeleteChild] = useState(false);
  const [audioPending, setAudioPending] = useState(false);
  const d = proposal.draft;
  const readOnly = Boolean(
    run.live && proposalApproval(proposal) === "Approved",
  );
  const active =
    d.questions.find((q) => q.clientId === activeKey) ?? d.questions[0];
  const index = d.questions.indexOf(active);
  const issues = proposalIssues(proposal, "review", lookups);
  // AI_ANSWER_UNCONFIRMED already has its own dedicated single-line bar right above.
  const otherBlockers = issues.filter(
    (i) => i.severity === "blocker" && i.code !== "AI_ANSWER_UNCONFIRMED",
  );
  const [issueField, setIssueField] = useState(focusField);
  useEffect(() => {
    if (!issueField || preview) return;
    const frame = requestAnimationFrame(() => {
      const target = [
        ...document.querySelectorAll<HTMLElement>("[data-field]"),
      ].find((element) => element.dataset.field === issueField);
      target?.scrollIntoView({ behavior: "smooth", block: "center" });
      target?.focus({ preventScroll: true });
    });
    return () => cancelAnimationFrame(frame);
  }, [issueField, activeKey, tab, preview]);
  const update = (next: CatalogEditorDraft) =>
    store.edit(run.id, proposal.id, next);
  const patch = (values: Partial<CatalogEditorDraft>) =>
    update({ ...d, ...values });

  const groupedRefs = groupReferences(proposal.references);

  return (
    <div className="assessments-fade-enter min-w-0 space-y-3.5">
      {/* Slim inline sub-tabs (Edit / Student preview) + compact source chips */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line/60 pb-2">
        <div className="flex items-center gap-4">
          <button
            type="button"
            onClick={() => setPreview(false)}
            className={cn(
              "min-h-8 border-b-2 text-xs font-medium transition-colors",
              !preview
                ? "border-brand-600 text-brand-700"
                : "border-transparent text-ink-muted hover:text-ink",
            )}
          >
            {t("assessments:aiWorkspace.tabEdit")}
          </button>
          <button
            type="button"
            onClick={() => setPreview(true)}
            className={cn(
              "inline-flex min-h-8 items-center gap-1.5 border-b-2 text-xs font-medium transition-colors",
              preview
                ? "border-brand-600 text-brand-700"
                : "border-transparent text-ink-muted hover:text-ink",
            )}
          >
            <Eye size={13} />
            {t("assessments:aiWorkspace.tabPreview")}
          </button>
        </div>

        {groupedRefs.length > 0 && (
          <div className="flex min-w-0 flex-wrap items-center gap-1.5">
            {groupedRefs.map((group) => {
              const name =
                run.sourceSnapshot.find((s) => s.id === group.sourceId)?.name ??
                "";
              return (
                <button
                  type="button"
                  key={`${group.sourceId}:${group.segmentId}`}
                  title={[name, ...group.quotes].join("\n")}
                  onClick={() => onCitation(group.index)}
                  className="inline-flex max-w-full items-center gap-1 rounded-full border border-brand-200/80 bg-brand-50 px-2.5 py-0.5 text-[11px] font-medium text-brand-800 transition-colors hover:bg-brand-100"
                >
                  <FileText size={11} className="shrink-0 text-brand-600" />
                  <span className="max-w-36 truncate">{name}</span>
                  <span className="shrink-0 text-brand-700">
                    · {catalogSourceLocation(t, group.location)}
                  </span>
                </button>
              );
            })}
          </div>
        )}
      </div>

      {/* Single-line concise AI answer check bar */}
      <AiAnswerConfirmation
        run={run}
        proposal={proposal}
        disabled={run.busy || readOnly}
      />

      {/* Only render red validation summary for non-AI-confirmation blockers */}
      {proposal.showIssues && otherBlockers.length > 0 && (
        <div
          role="alert"
          className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs text-rose-800"
        >
          <p className="font-semibold">
            {t("assessments:aiWorkspace.fixBeforeReview")}
          </p>
          <ul className="mt-1.5 list-inside list-disc space-y-1">
            {otherBlockers.map((issue, i) => (
              <li key={`${issue.code}:${i}`}>
                <button
                  type="button"
                  className="text-left underline underline-offset-4"
                  onClick={() => {
                    setPreview(false);
                    const questionIndex = /^questions\.(\d+)(?:\.|$)/.exec(
                      issue.field,
                    )?.[1];
                    const question =
                      questionIndex === undefined
                        ? undefined
                        : d.questions[Number(questionIndex)];
                    if (question) {
                      setActiveKey(question.clientId);
                      setTab("question");
                    }
                    setIssueField(issue.field);
                  }}
                >
                  {t(issue.i18nKey, {
                    ...issue.params,
                    defaultValue: issue.code,
                  })}
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}

      {preview ? (
        <StimulusAndQuestionViewer
          entry={editorPreviewEntry(d, lookups)}
          initialPerspective="student"
          bankType={run.bank}
          focusedQuestionId={index + 1}
        />
      ) : (
        <AuthoringIssues.Provider value={proposal.showIssues ? issues : []}>
          <fieldset
            aria-busy={audioPending}
            disabled={run.busy || readOnly}
            className="min-w-0 space-y-3.5"
          >
            {d.kind === "questionSet" && (
              <div
                className="flex gap-1 rounded-lg bg-slate-50 p-1"
                role="group"
                aria-label={t("assessments:aiWorkspace.editorSection")}
              >
                {(["question", "stimulus"] as const).map((section) => (
                  <button
                    key={section}
                    type="button"
                    aria-pressed={tab === section}
                    className={cn(
                      "flex-1 rounded-md px-3 py-1.5 text-xs font-semibold transition-colors",
                      tab === section
                        ? "bg-white text-brand-800 shadow-sm"
                        : "text-ink-muted hover:text-ink",
                    )}
                    onClick={() => setTab(section)}
                  >
                    {t(
                      section === "stimulus"
                        ? "assessments:aiWorkspace.stimulus"
                        : "assessments:aiWorkspace.questions",
                    )}
                  </button>
                ))}
              </div>
            )}
            {d.kind === "questionSet" && (
              <div hidden={tab !== "stimulus"}>
                <StimulusFields
                  draft={d}
                  onChange={patch}
                  onSkillChange={setSkill}
                  onAudioPending={setAudioPending}
                />
              </div>
            )}
            <div
              hidden={d.kind === "questionSet" && tab !== "question"}
              className="space-y-3.5"
            >
              {d.kind === "questionSet" && (
                <div className="rounded-xl border border-line/80 bg-white p-2.5">
                  <CatalogQuestionNavigator
                    questions={d.questions.map((q, i) => ({
                      key: q.clientId,
                      number: i + 1,
                      prompt: q.prompt,
                      cefr: q.targetCefr,
                      issueCount: issues.filter(
                        (issue) =>
                          issue.field?.startsWith(`questions.${i}.`) &&
                          issue.severity === "blocker",
                      ).length,
                    }))}
                    activeKey={active.clientId}
                    disabled={run.busy}
                    showErrors={proposal.showIssues}
                    onSelect={setActiveKey}
                    onAdd={() => {
                      const q = blankQuestion(
                        run.bank,
                        d.skillCode,
                        d.defaultCefr,
                        lookups,
                        d.defaultDetailLabel,
                      );
                      patch({ questions: [...d.questions, q] });
                      setActiveKey(q.clientId);
                    }}
                    onDuplicate={() => {
                      const copy = duplicateQuestion(active);
                      const questions = [...d.questions];
                      questions.splice(index + 1, 0, copy);
                      patch({ questions });
                      setActiveKey(copy.clientId);
                    }}
                    onMove={(from, to) => {
                      const questions = [...d.questions];
                      questions.splice(to, 0, ...questions.splice(from, 1));
                      patch({ questions });
                    }}
                    canDelete={d.questions.length > 1}
                    onDelete={() => setDeleteChild(true)}
                  />
                </div>
              )}
              <QuestionFields
                key={active.clientId}
                question={active}
                index={index}
                grouped={d.kind === "questionSet"}
                onChange={(q) => {
                  const questions = d.questions.map((current) =>
                    current.clientId === q.clientId ? q : current,
                  );
                  patch({
                    questions,
                    skillCode:
                      d.kind === "question" ? q.skillCode : d.skillCode,
                  });
                }}
              />
            </div>
          </fieldset>
        </AuthoringIssues.Provider>
      )}

      <ConfirmDialog
        open={skill !== null}
        title={t("assessments:authoring.changeSkillTitle")}
        description={t("assessments:aiWorkspace.changeSkillHelp")}
        helpText=""
        onCancel={() => setSkill(null)}
        onConfirm={() => {
          if (skill) update(changeSetSkill(d, skill, lookups));
          setSkill(null);
        }}
      />
      <ConfirmDialog
        open={deleteChild}
        title={t("assessments:aiWorkspace.deleteQuestion")}
        helpText=""
        onCancel={() => setDeleteChild(false)}
        onConfirm={() => {
          patch({
            questions: d.questions.filter(
              (q) => q.clientId !== active.clientId,
            ),
          });
          setDeleteChild(false);
        }}
      />
    </div>
  );
}
