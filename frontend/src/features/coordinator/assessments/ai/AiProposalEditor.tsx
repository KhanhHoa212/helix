import { useEffect, useState } from "react";
import { ArrowLeft, Eye } from "lucide-react";
import { Button } from "@/components/ui";
import ConfirmDialog from "@/components/common/ConfirmDialog";
import { useCatalogLookups } from "../editor/CatalogLookupContext";
import { useTranslation } from "@/shared/i18n";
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
  return (
    <div className="min-w-0 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Button
          variant="ghost"
          size="sm"
          onClick={() => store.view(run.id, { proposalId: null })}
        >
          <ArrowLeft size={16} />
          {t("assessments:aiWorkspace.backToResults")}
        </Button>
        <Button
          variant="outline"
          size="sm"
          onClick={() => setPreview(!preview)}
        >
          <Eye size={16} />
          {t(
            preview
              ? "assessments:aiWorkspace.editContent"
              : "assessments:aiWorkspace.studentPreview",
          )}
        </Button>
      </div>
      <section className="rounded-xl border border-sky-100 bg-sky-50/50 p-3">
        <h3 className="mb-2 text-xs font-semibold text-sky-900">
          {t("assessments:aiWorkspace.sourceEvidence")}
        </h3>
        <div className="flex flex-wrap gap-2">
          {groupReferences(proposal.references).map((group) => {
            const name =
              run.sourceSnapshot.find((s) => s.id === group.sourceId)?.name ??
              "";
            return (
              <button
                type="button"
                className="max-w-full break-words rounded-md border border-sky-200 bg-white px-2.5 py-1.5 text-left text-xs leading-5 text-sky-800 hover:bg-sky-100"
                key={`${group.sourceId}:${group.segmentId}`}
                title={[name, ...group.quotes].join("\n")}
                onClick={() => onCitation(group.index)}
              >
                <span className="hidden sm:inline">{name} · </span>
                {catalogSourceLocation(t, group.location)}
                {group.quotes.length > 1 && (
                  <span className="ml-1.5 rounded bg-sky-100 px-1 text-[10px] font-semibold">
                    {group.quotes.length}
                  </span>
                )}
              </button>
            );
          })}
        </div>
        <p className="mt-2 hidden text-xs leading-5 text-slate-500 sm:block">
          {t("assessments:aiWorkspace.suggestionHelp", {
            level: proposal.originalSuggestion.cefr,
          })}
        </p>
      </section>
      <AiAnswerConfirmation
        run={run}
        proposal={proposal}
        disabled={run.busy || readOnly}
      />
      {proposal.showIssues && issues.some((i) => i.severity === "blocker") && (
        <div
          role="alert"
          className="rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-800"
        >
          <p className="font-semibold">
            {t("assessments:aiWorkspace.fixBeforeReview")}
          </p>
          <ul className="mt-2 list-inside list-disc space-y-1">
            {issues
              .filter((i) => i.severity === "blocker")
              .map((issue, i) => (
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
            className="min-w-0 space-y-4"
          >
            {d.kind === "questionSet" && (
              <div
                className="flex gap-2 rounded-lg bg-slate-100 p-1"
                role="group"
                aria-label={t("assessments:aiWorkspace.editorSection")}
              >
                {(["question", "stimulus"] as const).map((section) => (
                  <button
                    key={section}
                    type="button"
                    aria-pressed={tab === section}
                    className={`flex-1 rounded-md px-3 py-2 text-sm font-semibold ${tab === section ? "bg-white text-sky-800 shadow-sm" : "text-slate-600"}`}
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
              className="space-y-4"
            >
              {d.kind === "questionSet" && (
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
      <p className="border-t border-slate-200 pt-3 text-xs leading-5 text-slate-500">
        {t("assessments:aiWorkspace.reviewHelp")}
      </p>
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
