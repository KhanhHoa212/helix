import { catalogErrorKey } from "../api/catalogApi";
import { isMutableCatalogDraft } from "../review/catalogReviewModel";
import { CatalogQuestionNavigator } from "../components/CatalogQuestionNavigator";
import {
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type MutableRefObject,
} from "react";
import { useForm, useWatch } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { UNSAFE_DataRouterContext, useBlocker } from "react-router-dom";
import {
  BookOpen,
  Check,
  ChevronLeft,
  ChevronRight,
  Eye,
  FilePenLine,
  Headphones,
  Save,
  X,
} from "lucide-react";
import { Button, ConfirmDialog, Modal } from "@/components/ui";
import { useTranslation } from "@/shared/i18n";
import type {
  CatalogQuestionDraftPayload,
  CatalogQuestionSetDraftPayload,
  QuestionLinterIssueDto,
} from "../types/catalog";
import {
  registerPreviewAudio,
  releaseUncommittedPreviewAudio,
} from "../preview/catalogPreviewStore";
import { StimulusAndQuestionViewer } from "../components/StimulusAndQuestionViewer";
import { AuthoringIssues } from "./AuthoringFields";
import { QuestionFields } from "./QuestionFields";
import { StimulusFields } from "./StimulusFields";
import {
  blankQuestion,
  changeSetSkill,
  draftSchema,
  duplicateQuestion,
  editorIssues,
  questionPayload,
  setPayload,
  type CatalogEditorDraft,
  type EditorQuestion,
} from "./catalogEditorModel";
import { editorPreviewEntry } from "./previewEntry";
import { useCatalogLookups } from "./CatalogLookupContext";

export type SaveAction = "draft" | "fastApprove";
export interface CatalogAuthoringFormProps {
  initial: CatalogEditorDraft;
  initialQuestionId?: number | null;
  presentation?: "panel" | "page";
  onClose: () => void;
  onSaveQuestion: (
    draft: CatalogQuestionDraftPayload,
    action: SaveAction,
  ) => void | Promise<void>;
  onSaveQuestionSet: (
    draft: CatalogQuestionSetDraftPayload,
    action: SaveAction,
  ) => void | Promise<void>;
  onSaved?: () => void;
  uploadAudio?: (file: File) => Promise<{ storageKey: string; url: string }>;
}

function NavigationGuard({
  dirty,
  saving,
  allowLeave,
}: {
  dirty: boolean;
  saving: boolean;
  allowLeave: MutableRefObject<boolean>;
}) {
  const { t } = useTranslation();
  const blocker = useBlocker(() => !allowLeave.current && (dirty || saving));
  return (
    <ConfirmDialog
      isOpen={blocker.state === "blocked"}
      title={t("assessments:authoring.discardTitle")}
      description={t("assessments:authoring.discardDescription")}
      confirmLabel={t("assessments:authoring.discard")}
      cancelLabel={t("assessments:authoring.keepEditing")}
      isPending={saving}
      onClose={() => blocker.state === "blocked" && blocker.reset()}
      onConfirm={() => {
        if (blocker.state === "blocked") blocker.proceed();
      }}
    />
  );
}

export function CatalogAuthoringForm({
  initial,
  initialQuestionId,
  presentation = "panel",
  onClose,
  onSaveQuestion,
  onSaveQuestionSet,
  onSaved,
  uploadAudio,
}: CatalogAuthoringFormProps) {
  const { t } = useTranslation();
  const lookups = useCatalogLookups();
  const routerContext = useContext(UNSAFE_DataRouterContext);
  const schema = useMemo(
    () =>
      draftSchema(
        (key) =>
          t(key, {
            defaultValue: t("assessments:authoring.validation.checkField"),
          }),
        lookups,
      ),
    [t, lookups],
  );
  const form = useForm<CatalogEditorDraft>({
    defaultValues: initial,
    resolver: zodResolver(schema),
    mode: "onTouched",
  });
  const draft = useWatch({ control: form.control }) as CatalogEditorDraft;
  const dirty = form.formState.isDirty;
  const [activeId, setActiveId] = useState(
    (initialQuestionId != null
      ? initial.questions.find(
          (q) =>
            q.id === initialQuestionId ||
            q.supersedesVersionId === initialQuestionId,
        )?.clientId
      : undefined) ??
      initial.questions[0]?.clientId ??
      "",
  );
  const [tab, setTab] = useState<"authoring" | "preview">("authoring");
  const [attempted, setAttempted] = useState<"draft" | "review" | null>(null);
  const [saving, setSaving] = useState(false);
  const savingRef = useRef(false);
  const allowLeave = useRef(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [discardOpen, setDiscardOpen] = useState(false);
  const [reviewAction, setReviewAction] = useState<Exclude<
    SaveAction,
    "draft"
  > | null>(null);
  const [acknowledged, setAcknowledged] = useState(false);
  const [newSkill, setNewSkill] = useState<"Reading" | "Listening" | null>(
    null,
  );
  const [removeId, setRemoveId] = useState<string | null>(null);
  const [focusPath, setFocusPath] = useState<string | null>(null);
  const [audioPending, setAudioPending] = useState(false);
  const [bannerVisible, setBannerVisible] = useState(true);
  const root = useRef<HTMLFormElement>(null);
  const isSet = draft.kind === "questionSet";
  const activeIndex = Math.max(
    0,
    draft.questions.findIndex((q) => q.clientId === activeId),
  );
  const activeQuestion = draft.questions[activeIndex];
  const allReviewIssues = editorIssues(draft, "review", lookups);
  const questionIssueCounts = new Map<number, number>();
  for (const issue of allReviewIssues) {
    const match = issue.field.match(/^questions\.(\d+)\./);
    if (issue.severity === "blocker" && match) {
      const index = Number(match[1]);
      questionIssueCounts.set(index, (questionIssueCounts.get(index) ?? 0) + 1);
    }
  }
  const visibleIssues = attempted
    ? editorIssues(draft, attempted, lookups)
    : [];
  const blockers = visibleIssues.filter((i) => i.severity === "blocker");
  const warnings = visibleIssues.filter((i) => i.severity === "warning");
  const source =
    initial.source?.entryKind === "question"
      ? initial.source.item
      : initial.source?.set;
  const successor = source && !isMutableCatalogDraft(source);
  const title = t(
    isSet
      ? source
        ? "assessments:authoring.editSet"
        : "assessments:authoring.newSet"
      : source
        ? "assessments:authoring.editQuestion"
        : "assessments:authoring.newQuestion",
  );

  useEffect(() => {
    if (!dirty && !saving) return;
    const warn = (e: BeforeUnloadEvent) => {
      if (!allowLeave.current) e.preventDefault();
    };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty, saving]);
  useEffect(() => {
    if (!focusPath) return;
    const node = [
      ...(root.current?.querySelectorAll<HTMLElement>("[data-field]") ?? []),
    ].find((el) => el.dataset.field === focusPath);
    if (!node) return;
    node.focus();
    node.scrollIntoView({ behavior: "smooth", block: "center" });
    setFocusPath(null);
  }, [focusPath, activeId, tab]);
  const update = useCallback(
    (patch: Partial<CatalogEditorDraft>) => {
      for (const [key, value] of Object.entries(patch))
        form.setValue(key as keyof CatalogEditorDraft, value, {
          shouldDirty: true,
        });
      setSaveError(null);
    },
    [form],
  );
  function updateQuestion(q: EditorQuestion) {
    update({
      questions: draft.questions.map((current) =>
        current.clientId === q.clientId ? q : current,
      ),
    });
  }
  function close() {
    if (savingRef.current) return;
    if (dirty) setDiscardOpen(true);
    else {
      allowLeave.current = true;
      onClose();
    }
  }
  function goToIssue(issue: QuestionLinterIssueDto) {
    const match = issue.field.match(/^questions\.(\d+)/);
    if (match && draft.questions[Number(match[1])])
      setActiveId(draft.questions[Number(match[1])].clientId);
    setTab("authoring");
    setFocusPath(issue.field);
  }
  async function save(action: SaveAction) {
    if (savingRef.current) return;
    const intent = action === "draft" ? "draft" : "review";
    const current = form.getValues();
    const problems = editorIssues(current, intent, lookups).filter(
      (i) => i.severity === "blocker",
    );
    setAttempted(intent);
    if (problems.length || audioPending) {
      if (problems[0]) goToIssue(problems[0]);
      return;
    }
    savingRef.current = true;
    setSaving(true);
    setSaveError(null);
    try {
      if (uploadAudio && current.audio?.local && current.audio.file) {
        const uploaded = await uploadAudio(current.audio.file);
        current.audio = {
          ...current.audio,
          ...uploaded,
          local: false,
          file: undefined,
        };
        form.setValue("audio", current.audio, { shouldDirty: true });
      }
      if (current.audio?.local && current.audio.url)
        registerPreviewAudio(
          current.audio.storageKey ?? current.audio.name,
          current.audio.url,
        );
      if (current.kind === "question")
        await onSaveQuestion(
          questionPayload(current.questions[0], lookups),
          action,
        );
      else await onSaveQuestionSet(setPayload(current, lookups), action);
      allowLeave.current = true;
      form.reset(current);
      setReviewAction(null);
      onSaved?.();
    } catch (error) {
      if (current.audio?.local)
        releaseUncommittedPreviewAudio(
          current.audio.storageKey ?? current.audio.name,
        );
      setSaveError(
        lookups.live
          ? catalogErrorKey(error)
          : "assessments:authoring.saveError",
      );
      setReviewAction(null);
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
  }
  function requestReview(action: Exclude<SaveAction, "draft">) {
    setAttempted("review");
    const problem = allReviewIssues.find((i) => i.severity === "blocker");
    if (problem) {
      goToIssue(problem);
      return;
    }
    if (audioPending) return;
    setAcknowledged(false);
    setReviewAction(action);
  }
  function chooseQuestion(key: string) {
    setActiveId(key);
    requestAnimationFrame(() => {
      const section = root.current?.querySelector<HTMLElement>(
        "[data-authoring-question]",
      );
      if (!section) return;
      if (window.matchMedia("(min-width: 1024px)").matches)
        section.scrollTo({ top: 0 });
      else section.scrollIntoView({ block: "start", behavior: "smooth" });
    });
  }
  function moveQuestion(from: number, to: number) {
    const questions = [...draft.questions];
    const [q] = questions.splice(from, 1);
    questions.splice(to, 0, q);
    update({ questions });
  }
  const actions = (
    <div className="grid w-full grid-cols-[auto_1fr_1.2fr] items-stretch gap-2 sm:flex sm:w-auto sm:items-center sm:justify-end">
      <Button
        type="button"
        variant="outline"
        onClick={close}
        disabled={saving}
        className="px-2.5 text-xs sm:px-4 sm:text-sm"
      >
        {t("common:actions.cancel")}
      </Button>
      <Button
        type="button"
        variant="outline"
        disabled={saving || audioPending}
        onClick={() => void save("draft")}
        className="px-2.5 text-xs sm:px-4 sm:text-sm [&_svg]:hidden sm:[&_svg]:block"
      >
        <Save size={16} />
        {t("assessments:authoring.saveDraft")}
      </Button>
      <Button
        type="button"
        disabled={saving || audioPending}
        isLoading={saving}
        onClick={() => requestReview("fastApprove")}
        className="px-2.5 text-xs sm:px-4 sm:text-sm [&_svg]:hidden sm:[&_svg]:block"
      >
        <Check size={16} />
        {t("assessments:authoring.approve")}
      </Button>
    </div>
  );
  return (
    <>
      {routerContext && (
        <NavigationGuard
          dirty={dirty}
          saving={saving}
          allowLeave={allowLeave}
        />
      )}
      <form
        ref={root}
        noValidate
        onSubmit={(e) => e.preventDefault()}
        className={`flex h-full min-h-0 min-w-0 flex-1 flex-col overflow-hidden ${presentation === "page" ? "bg-transparent" : "bg-white"}`}
        aria-label={title}
        aria-busy={saving}
      >
        <div
          className={`shrink-0 ${presentation === "page" ? "px-4 py-2 sm:px-5 lg:px-6" : "border-b border-line bg-white px-5 pb-3 pt-4 sm:px-6"}`}
        >
          {presentation === "page" ? (
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="min-w-0">
                <div className="mb-1 flex min-w-0 items-center gap-1.5 text-xs text-ink-muted">
                  <button
                    type="button"
                    disabled={saving}
                    onClick={close}
                    data-authoring-close
                    className="inline-flex min-h-6 shrink-0 items-center gap-1 hover:text-brand-700"
                  >
                    <ChevronLeft className="size-4" />
                    {t("assessments:authoring.backToBank")}
                  </button>
                  <span aria-hidden="true">/</span>
                  <span className="truncate">
                    {t(
                      draft.bankType === "Placement"
                        ? "assessments:catalog.bankPlacementTitle"
                        : "assessments:catalog.bankPracticeTitle",
                    )}
                  </span>
                </div>

                <div className="flex min-w-0 flex-wrap items-center gap-2.5">
                  <h1 className="min-w-0 break-words text-xl font-semibold text-ink">
                    {draft.title.trim() || title}
                  </h1>
                  <span className="inline-flex shrink-0 items-center rounded-full border border-amber-200 bg-amber-50 px-2.5 py-0.5 text-[11px] font-medium text-amber-800">
                    {t("assessments:catalog.reviewStatus.Draft")}
                  </span>
                </div>
              </div>

              {/* Floating White Pill Nav matching Mentor TeachingWorkspacePage */}
              <div
                className="flex min-w-0 items-center gap-1 rounded-xl border border-line bg-white p-1"
                role="tablist"
                aria-label={t("assessments:authoring.editorView")}
              >
                {(["authoring", "preview"] as const).map((v) => {
                  const isActive = tab === v;
                  return (
                    <button
                      type="button"
                      key={v}
                      role="tab"
                      id={`authoring-tab-${v}`}
                      aria-selected={isActive}
                      tabIndex={isActive ? 0 : -1}
                      onKeyDown={(e) => {
                        if (
                          ["ArrowLeft", "ArrowRight", "Home", "End"].includes(
                            e.key,
                          )
                        ) {
                          e.preventDefault();
                          const next =
                            e.key === "Home"
                              ? "authoring"
                              : e.key === "End"
                                ? "preview"
                                : v === "preview"
                                  ? "authoring"
                                  : "preview";
                          setTab(next);
                          document
                            .getElementById(`authoring-tab-${next}`)
                            ?.focus();
                        }
                      }}
                      aria-controls={`authoring-panel-${v}`}
                      onClick={() => setTab(v)}
                      disabled={saving}
                      className={`inline-flex min-h-9 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg px-3 text-xs transition-colors ${
                        isActive
                          ? "bg-brand-50 font-semibold text-brand-800"
                          : "text-ink-muted hover:bg-slate-100 hover:text-ink"
                      }`}
                    >
                      {v === "authoring" ? (
                        <FilePenLine className="size-4 shrink-0" />
                      ) : (
                        <Eye className="size-4 shrink-0" />
                      )}
                      {t(`assessments:authoring.${v}`)}
                    </button>
                  );
                })}
              </div>
            </div>
          ) : (
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2.5 flex-wrap min-w-0">
                <h1 className="text-lg font-bold leading-6 text-slate-900 truncate">
                  {title}
                </h1>
                <span className="rounded-md border border-brand-200 bg-brand-50 px-2.5 py-0.5 text-xs font-semibold text-brand-800 rounded-full shrink-0">
                  {t(
                    draft.bankType === "Practice"
                      ? "assessments:catalog.bankPracticeTitle"
                      : "assessments:catalog.bankPlacementTitle",
                  )}
                  {source && !successor && ` / v${source.versionNumber}`}
                </span>
              </div>

              <div className="flex items-center gap-2.5">
                <div
                  className="flex items-center rounded-lg bg-slate-100 p-1"
                  role="tablist"
                  aria-label={t("assessments:authoring.editorView")}
                >
                  {(["authoring", "preview"] as const).map((v) => (
                    <button
                      type="button"
                      key={v}
                      role="tab"
                      id={`authoring-tab-${v}`}
                      aria-selected={tab === v}
                      tabIndex={tab === v ? 0 : -1}
                      onKeyDown={(e) => {
                        if (
                          ["ArrowLeft", "ArrowRight", "Home", "End"].includes(
                            e.key,
                          )
                        ) {
                          e.preventDefault();
                          const next =
                            e.key === "Home"
                              ? "authoring"
                              : e.key === "End"
                                ? "preview"
                                : v === "preview"
                                  ? "authoring"
                                  : "preview";
                          setTab(next);
                          document
                            .getElementById(`authoring-tab-${next}`)
                            ?.focus();
                        }
                      }}
                      aria-controls={`authoring-panel-${v}`}
                      onClick={() => setTab(v)}
                      disabled={saving}
                      className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1 text-xs font-semibold transition-all ${
                        tab === v
                          ? "bg-white text-slate-900 shadow-2xs"
                          : "text-slate-600 hover:text-slate-900"
                      }`}
                    >
                      {v === "authoring" ? (
                        <FilePenLine size={14} />
                      ) : (
                        <Eye size={14} />
                      )}
                      {t(`assessments:authoring.${v}`)}
                    </button>
                  ))}
                </div>

                <button
                  type="button"
                  className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700 transition-colors"
                  disabled={saving}
                  onClick={close}
                  data-authoring-close
                  aria-label={t("common:actions.closeDialog")}
                >
                  <X size={18} />
                </button>
              </div>
            </div>
          )}

          {!lookups.live && bannerVisible && (
            <div className="mt-2.5 flex items-center justify-between rounded-lg bg-brand-50 px-3 py-1.5 text-xs text-brand-900">
              <span className="min-w-0 break-words leading-5">
                {t("assessments:authoring.previewNotice")}
              </span>
              <button
                type="button"
                onClick={() => setBannerVisible(false)}
                className="ml-2 rounded p-0.5 text-brand-600 hover:bg-brand-100 hover:text-brand-800 shrink-0"
                aria-label={t("common:actions.close")}
              >
                <X size={13} />
              </button>
            </div>
          )}
          {successor && (
            <p className="mt-2 text-xs leading-5 text-amber-800">
              {t("assessments:authoring.newVersionNotice", {
                current: source.versionNumber,
              })}
            </p>
          )}
        </div>
        <div
          className={`min-h-0 flex-1 overflow-y-auto overscroll-contain ${isSet ? "lg:flex lg:flex-col lg:overflow-hidden" : ""}`}
          data-authoring-scroll
        >
          {saveError && (
            <div
              role="alert"
              className="mx-5 mt-4 rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-800"
            >
              {t(saveError, {
                defaultValue: t("assessments:authoring.saveError"),
              })}
            </div>
          )}
          {attempted && blockers.length > 0 && (
            <div
              role="alert"
              className="mx-5 mt-4 max-h-48 shrink-0 overflow-y-auto rounded-xl border border-red-200 bg-red-50 p-4"
            >
              <h2 className="text-sm font-semibold text-red-800">
                {t("assessments:authoring.fixErrors", {
                  count: blockers.length,
                })}
              </h2>
              <ul className="mt-2 space-y-1">
                {blockers.map((issue, n) => (
                  <li key={`${issue.field}-${issue.code}-${n}`}>
                    <button
                      type="button"
                      onClick={() => goToIssue(issue)}
                      className="text-left text-sm text-red-700 underline underline-offset-2"
                    >
                      {issue.field.startsWith("questions.") &&
                        `${t("assessments:authoring.questionNumber", { number: Number(issue.field.split(".")[1]) + 1 })}: `}
                      {t(issue.i18nKey, {
                        defaultValue: t(
                          "assessments:authoring.validation.checkField",
                        ),
                        ...issue.params,
                      })}
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          )}
          {warnings.length > 0 && (
            <details className="mx-5 mt-3 max-h-40 shrink-0 overflow-y-auto rounded-lg bg-amber-50 p-3 text-sm text-amber-900">
              <summary className="cursor-pointer font-medium">
                {t("assessments:authoring.warnings", {
                  count: warnings.length,
                })}
              </summary>
              <ul className="mt-2 space-y-1">
                {warnings.map((i, n) => (
                  <li key={n}>
                    {i.field.startsWith("questions.") &&
                      `${t("assessments:authoring.questionNumber", { number: Number(i.field.split(".")[1]) + 1 })}: `}
                    {t(i.i18nKey, {
                      defaultValue: t(
                        "assessments:authoring.validation.checkField",
                      ),
                      ...i.params,
                    })}
                  </li>
                ))}
              </ul>
            </details>
          )}
          <AuthoringIssues.Provider value={visibleIssues}>
            <div
              role="tabpanel"
              id="authoring-panel-authoring"
              aria-labelledby="authoring-tab-authoring"
              className={isSet ? "lg:min-h-0 lg:flex-1" : undefined}
              hidden={tab !== "authoring"}
            >
              {isSet && (
                <div
                  data-authoring-mobile-nav
                  className="sticky top-0 z-10 flex gap-2 border-b border-line bg-white/95 px-4 py-2 backdrop-blur-sm lg:hidden"
                >
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    disabled={saving}
                    onClick={() =>
                      root.current
                        ?.querySelector("[data-authoring-source]")
                        ?.scrollIntoView({ block: "start", behavior: "smooth" })
                    }
                  >
                    {t("assessments:authoring.mobileSource")}
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    disabled={saving}
                    onClick={() =>
                      root.current
                        ?.querySelector("[data-authoring-question]")
                        ?.scrollIntoView({ block: "start", behavior: "smooth" })
                    }
                  >
                    {t("assessments:authoring.questions", {
                      count: draft.questions.length,
                    })}
                  </Button>
                </div>
              )}
              <fieldset
                disabled={saving}
                className={isSet ? "min-w-0 lg:h-full" : "min-w-0"}
              >
                {isSet ? (
                  <div
                    className={`grid min-w-0 grid-cols-1 items-start lg:h-full lg:grid-cols-[minmax(330px,0.95fr)_minmax(0,1.3fr)] ${presentation === "page" ? "gap-3 px-4 pb-3 sm:px-5 lg:px-6" : ""}`}
                  >
                    <section
                      data-authoring-source
                      className={`min-w-0 scroll-mt-14 bg-white p-4 sm:p-5 lg:h-full lg:overflow-y-auto lg:overscroll-contain scrollbar-thin scrollbar-thumb-slate-200 hover:scrollbar-thumb-slate-300 ${presentation === "page" ? "rounded-2xl border border-line/70" : "border-b border-line lg:border-b-0 lg:border-r"}`}
                    >
                      <div className="mb-3.5 flex items-center gap-2.5">
                        <span className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-brand-200 bg-brand-50 text-brand-600">
                          {draft.skillCode === "Listening" ? (
                            <Headphones size={15} />
                          ) : (
                            <BookOpen size={15} />
                          )}
                        </span>
                        <div className="min-w-0">
                          <h2 className="truncate text-sm font-semibold tracking-tight text-ink">
                            {t(
                              draft.skillCode === "Listening"
                                ? "assessments:authoring.listeningSharedContent"
                                : "assessments:authoring.readingSharedContent",
                            )}
                          </h2>
                        </div>
                      </div>
                      <StimulusFields
                        draft={draft}
                        onChange={update}
                        onAudioPending={setAudioPending}
                        onSkillChange={(skill) => {
                          if (skill !== draft.skillCode) setNewSkill(skill);
                        }}
                      />
                    </section>
                    <section
                      data-authoring-question
                      className={`flex min-w-0 flex-col scroll-mt-14 lg:h-full lg:overflow-y-auto lg:overscroll-contain scrollbar-thin scrollbar-thumb-slate-200 hover:scrollbar-thumb-slate-300 ${presentation === "page" ? "overflow-hidden rounded-2xl border border-line/70 bg-white" : "bg-transparent"}`}
                    >
                      <div className="sticky top-0 z-10 shrink-0 border-b border-line/70 bg-white px-4 py-2.5 sm:px-5">
                        <CatalogQuestionNavigator
                          questions={draft.questions.map((q, i) => ({
                            key: q.clientId,
                            number: i + 1,
                            prompt: q.prompt,
                            cefr: q.targetCefr,
                            issueCount: questionIssueCounts.get(i) ?? 0,
                          }))}
                          activeKey={activeQuestion?.clientId ?? ""}
                          onSelect={chooseQuestion}
                          onMove={moveQuestion}
                          onAdd={() => {
                            const lastQuestion = draft.questions.at(-1);
                            const q = blankQuestion(
                              draft.bankType,
                              draft.skillCode,
                              lastQuestion?.targetCefr ??
                                draft.defaultCefr ??
                                null,
                              lookups,
                              lastQuestion?.detailLabel ??
                                draft.defaultDetailLabel ??
                                null,
                            );
                            update({ questions: [...draft.questions, q] });
                            setActiveId(q.clientId);
                          }}
                          onDuplicate={() => {
                            if (!activeQuestion) return;
                            const copy = duplicateQuestion(activeQuestion);
                            const questions = [...draft.questions];
                            questions.splice(activeIndex + 1, 0, copy);
                            update({ questions });
                            setActiveId(copy.clientId);
                          }}
                          onDelete={() => {
                            if (activeQuestion)
                              setRemoveId(activeQuestion.clientId);
                          }}
                          canDelete={draft.questions.length > 1}
                          showErrors={attempted !== null}
                          disabled={saving}
                        />
                      </div>
                      <div className="min-w-0 flex-1 p-4 sm:p-5 space-y-4">
                        {activeQuestion && (
                          <>
                            <QuestionFields
                              key={activeQuestion.clientId}
                              question={activeQuestion}
                              index={activeIndex}
                              grouped
                              defaultCefr={draft.defaultCefr}
                              defaultDetailLabel={draft.defaultDetailLabel}
                              onChange={updateQuestion}
                            />
                            <div className="mt-4 flex items-center justify-between gap-2 rounded-xl border border-line/80 bg-white px-3.5 py-2.5 shadow-2xs">
                              <Button
                                type="button"
                                size="sm"
                                variant="outline"
                                disabled={activeIndex === 0}
                                onClick={() =>
                                  chooseQuestion(
                                    draft.questions[activeIndex - 1].clientId,
                                  )
                                }
                              >
                                <ChevronLeft size={15} />
                                {t("assessments:authoring.previous")}
                              </Button>
                              <span className="text-xs font-semibold tabular-nums text-slate-500">
                                {t("assessments:authoring.questionOf", {
                                  number: activeIndex + 1,
                                  total: draft.questions.length,
                                })}
                              </span>
                              <Button
                                type="button"
                                size="sm"
                                variant="outline"
                                disabled={
                                  activeIndex === draft.questions.length - 1
                                }
                                onClick={() =>
                                  chooseQuestion(
                                    draft.questions[activeIndex + 1].clientId,
                                  )
                                }
                              >
                                {t("assessments:authoring.next")}
                                <ChevronRight size={15} />
                              </Button>
                            </div>
                          </>
                        )}
                      </div>
                    </section>
                  </div>
                ) : (
                  <div className="bg-slate-50/40 p-4 sm:p-6">
                    <QuestionFields
                      question={activeQuestion}
                      index={0}
                      grouped={false}
                      onChange={updateQuestion}
                    />
                  </div>
                )}
              </fieldset>
            </div>
          </AuthoringIssues.Provider>
          {tab === "preview" && (
            <div
              role="tabpanel"
              id="authoring-panel-preview"
              aria-labelledby="authoring-tab-preview"
              className="assessments-fade-enter flex min-h-0 flex-1 flex-col overflow-hidden"
            >
              {isSet && (
                <div className="shrink-0 border-b border-line bg-white px-4 py-2.5 sm:px-6 z-10 shadow-2xs">
                  <CatalogQuestionNavigator
                    questions={draft.questions.map((q, i) => ({
                      key: q.clientId,
                      number: i + 1,
                      prompt: q.prompt,
                      cefr: q.targetCefr,
                      issueCount: questionIssueCounts.get(i) ?? 0,
                    }))}
                    activeKey={activeQuestion?.clientId ?? ""}
                    onSelect={chooseQuestion}
                    disabled={saving}
                  />
                </div>
              )}
              <div className="min-h-0 flex-1 overflow-y-auto p-4 sm:p-6 space-y-4">
                <StimulusAndQuestionViewer
                  entry={editorPreviewEntry(draft, lookups)}
                  bankType={draft.bankType}
                  focusedQuestionId={isSet ? activeIndex + 1 : undefined}
                />
              </div>
            </div>
          )}
        </div>
        <footer
          className={`shrink-0 ${presentation === "page" ? "mx-4 mb-3 rounded-2xl border border-line/70 bg-white px-4 py-2.5 sm:mx-5 lg:mx-6" : "border-t border-line bg-slate-50 px-4 py-3 sm:px-6"}`}
        >
          <div className="flex flex-col items-stretch justify-between gap-2 sm:flex-row sm:items-center sm:gap-3">
            <p
              aria-live="polite"
              className="min-w-0 text-xs leading-5 text-slate-500"
            >
              {saving
                ? t("assessments:authoring.saving")
                : audioPending
                  ? t("assessments:authoring.readingAudio")
                  : t("assessments:authoring.draftHintShort")}
            </p>
            {actions}
          </div>
        </footer>
      </form>
      <ConfirmDialog
        isOpen={discardOpen}
        title={t("assessments:authoring.discardTitle")}
        description={t("assessments:authoring.discardDescription")}
        confirmLabel={t("assessments:authoring.discard")}
        cancelLabel={t("assessments:authoring.keepEditing")}
        onClose={() => setDiscardOpen(false)}
        onConfirm={() => {
          allowLeave.current = true;
          setDiscardOpen(false);
          onClose();
        }}
      />
      <ConfirmDialog
        isOpen={Boolean(newSkill)}
        title={t("assessments:authoring.changeSkillTitle")}
        description={t("assessments:authoring.changeSkillDescription")}
        confirmLabel={t("assessments:authoring.changeSkill")}
        onClose={() => setNewSkill(null)}
        onConfirm={() => {
          if (newSkill) update(changeSetSkill(draft, newSkill, lookups));
          setNewSkill(null);
          setAudioPending(false);
        }}
      />
      <ConfirmDialog
        isOpen={Boolean(removeId)}
        title={t("assessments:authoring.removeQuestion")}
        description={t("assessments:authoring.removeQuestionDescription")}
        confirmLabel={t("common:actions.delete")}
        onClose={() => setRemoveId(null)}
        onConfirm={() => {
          const questions = draft.questions.filter(
            (q) => q.clientId !== removeId,
          );
          update({ questions });
          if (removeId === activeId)
            setActiveId(
              questions[Math.min(activeIndex, questions.length - 1)].clientId,
            );
          setRemoveId(null);
        }}
      />
      <Modal
        open={Boolean(reviewAction)}
        title={t("assessments:authoring.approveTitle")}
        onClose={saving ? undefined : () => setReviewAction(null)}
        footer={
          <>
            <Button
              type="button"
              variant="outline"
              disabled={saving}
              onClick={() => setReviewAction(null)}
            >
              {t("assessments:authoring.keepEditing")}
            </Button>
            <Button
              type="button"
              disabled={!acknowledged || saving}
              isLoading={saving}
              onClick={() => reviewAction && void save(reviewAction)}
            >
              {t("assessments:authoring.confirmReview")}
            </Button>
          </>
        }
      >
        <div className="space-y-4 text-sm leading-6 text-slate-700">
          <p>{t("assessments:authoring.reviewDescription")}</p>
          {allReviewIssues.some((i) => i.severity === "warning") && (
            <p className="rounded-lg bg-amber-50 p-3 text-amber-900">
              {t("assessments:authoring.reviewWarnings")}
            </p>
          )}
          <label className="flex items-start gap-3 rounded-lg border border-line p-3">
            <input
              type="checkbox"
              className="mt-1"
              checked={acknowledged}
              onChange={(e) => setAcknowledged(e.target.checked)}
              disabled={saving}
            />
            <span>{t("assessments:authoring.acknowledge")}</span>
          </label>
          {!lookups.live && (
            <p className="text-xs text-brand-700">
              {t("assessments:authoring.previewNotice")}
            </p>
          )}
        </div>
      </Modal>
    </>
  );
}
