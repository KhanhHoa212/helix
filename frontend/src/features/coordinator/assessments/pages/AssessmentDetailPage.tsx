import {
  assessmentDeadlineForSave,
  validateAssessmentForm,
} from "../assessmentForm";
import { formatDateTime } from "@/shared/utils/date";
import { toVietnamDateTimeInput } from "@/shared/utils/vietnamTime";
import { academicLevel } from "@/features/coordinator/utils/academicMessage";
import { useTranslation } from "@/shared/i18n";
import { formatNumber, formatPercentageValue } from "@/shared/i18n/formatting";
import { useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "@/shared/utils/toast";
import {
  AlertCircle,
  ArrowDown,
  ArrowUp,
  CheckCircle2,
  ChevronLeft,
  Headphones,
  Pencil,
  Plus,
  RotateCcw,
  Send,
  Trash2,
  XCircle,
} from "lucide-react";
import { Button, Card, ConfirmDialog, Input, Modal } from "@/components/ui";
import { CoordinatorSelectDropdown } from "@/features/coordinator/components/CoordinatorSelectDropdown";
import { assessmentAdminApi } from "../api/assessmentAdminApi";

import { UiNotice, normalizeUiError } from "@/shared/i18n/message";
import { cn } from "@/shared/utils/cn";
import { assessmentRoutes } from "../paths";
import type { AdminQuestionDto, CourseLevel, QuestionType } from "../types";
interface OptionDraft {
  optionId?: number;
  content: string;
  isCorrect: boolean;
}
export function AssessmentDetailPage() {
  const { t } = useTranslation();

  const navigate = useNavigate();
  const { assessmentId } = useParams<{
    assessmentId: string;
  }>();
  const id = Number(assessmentId);
  const queryClient = useQueryClient();
  const [showAdd, setShowAdd] = useState(false);
  const [showSettings, setShowSettings] = useState(false);
  const [editingQuestionId, setEditingQuestionId] = useState<number | null>(
    null,
  );
  const [editingQuestionVersion, setEditingQuestionVersion] = useState("");
  const [confirmPublish, setConfirmPublish] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [deactivateTarget, setDeactivateTarget] =
    useState<AdminQuestionDto | null>(null);
  const [settingsTitle, setSettingsTitle] = useState("");
  const [settingsDescription, setSettingsDescription] = useState("");
  const [settingsTimeLimit, setSettingsTimeLimit] = useState(30);
  const [settingsElementary, setSettingsElementary] = useState(40);
  const [settingsIntermediate, setSettingsIntermediate] = useState(70);
  const [settingsDeadline, setSettingsDeadline] = useState("");
  const settingsErrors = validateAssessmentForm({
    title: settingsTitle,
    timeLimit: settingsTimeLimit,
    deadline: settingsDeadline,
  });
  // Add-question form
  const [skillAreaId, setSkillAreaId] = useState<number | "">("");
  const [level, setLevel] = useState<CourseLevel>("Beginner");
  const [type, setType] = useState<QuestionType>("SingleChoice");
  const [content, setContent] = useState("");
  const [points, setPoints] = useState(1);
  const [audioKey, setAudioKey] = useState("");
  const [audioTranscript, setAudioTranscript] = useState("");
  const [allowedPlays, setAllowedPlays] = useState(0);
  const [uploading, setUploading] = useState(false);
  const [options, setOptions] = useState<OptionDraft[]>([
    { content: "", isCorrect: true },
    { content: "", isCorrect: false },
  ]);
  const detailQuery = useQuery({
    queryKey: ["coord-assessment", id],
    queryFn: () => assessmentAdminApi.getDetail(id),
    enabled: Number.isFinite(id),
  });
  const { data: skillAreas } = useQuery({
    queryKey: ["skill-areas"],
    queryFn: assessmentAdminApi.getSkillAreas,
    staleTime: 10 * 60 * 1000,
  });
  const skillName = (skillId: number) =>
    skillAreas?.find((s) => s.id === skillId)?.name ??
    t("assessments:skillId", { id: skillId });
  const skillsQuery = useQuery({
    queryKey: ["skill-areas"],
    queryFn: assessmentAdminApi.getSkillAreas,
    enabled: showAdd,
  });
  const invalidate = () => {
    queryClient.invalidateQueries({ queryKey: ["coord-assessment", id] });
    queryClient.invalidateQueries({ queryKey: ["coord-assessments"] });
  };
  const addMutation = useMutation({
    mutationFn: () =>
      assessmentAdminApi.addQuestion(id, {
        skillAreaId: Number(skillAreaId),
        level,
        type,
        content,
        points,
        visibility: "PlacementOnly",
        allowPracticeReuse: false,
        stage: 1,
        audioStorageKey: audioKey.trim() || null,
        audioTranscript: audioTranscript.trim() || null,
        allowedPlays,
        options: options.map((o) => ({
          content: o.content,
          isCorrect: o.isCorrect,
        })),
      }),
    onSuccess: () => {
      toast.success(
        <UiNotice message={{ key: "assessments:questionAdded" }} />,
      );
      setShowAdd(false);
      setContent("");
      setAudioKey("");
      setAudioTranscript("");
      setAllowedPlays(0);
      setOptions([
        { content: "", isCorrect: true },
        { content: "", isCorrect: false },
      ]);
      invalidate();
    },
    onError: (e: unknown) =>
      toast.error(
        <UiNotice
          message={normalizeUiError(e, {
            key: "assessments:addQuestionFailed",
          })}
        />,
      ),
  });
  const updateMutation = useMutation({
    mutationFn: () => {
      if (editingQuestionId === null || !detailQuery.data) {
        throw Object.assign(new Error("No question selected."), {
          code: "ASSESSMENT_QUESTION_MISSING",
        });
      }
      if (!editingQuestionVersion)
        throw Object.assign(new Error("Reload question before editing."), {
          code: "ASSESSMENT_QUESTION_VERSION_MISSING",
        });
      return assessmentAdminApi.updateQuestion(editingQuestionId, {
        content,
        points,
        type,
        allowPracticeReuse: false,
        audioStorageKey: audioKey.trim() || null,
        audioTranscript: audioTranscript.trim() || null,
        allowedPlays,
        options: options.map((o) => ({
          optionId: o.optionId ?? null,
          content: o.content,
          isCorrect: o.isCorrect,
        })),
        expectedUpdatedAt: editingQuestionVersion,
      });
    },
    onSuccess: () => {
      toast.success(
        <UiNotice message={{ key: "assessments:questionUpdated" }} />,
      );
      setShowAdd(false);
      setEditingQuestionId(null);
      invalidate();
    },
    onError: (e: unknown) =>
      toast.error(
        <UiNotice
          message={normalizeUiError(e, {
            key: "assessments:updateQuestionFailed",
          })}
        />,
      ),
  });
  const deactivateMutation = useMutation({
    mutationFn: (question: AdminQuestionDto) => {
      if (!question.updatedAt)
        throw Object.assign(new Error("Reload question before editing."), {
          code: "ASSESSMENT_QUESTION_VERSION_MISSING",
        });
      return assessmentAdminApi.deactivateQuestion(
        question.questionId,
        question.updatedAt,
      );
    },
    onSuccess: () => {
      toast.success(
        <UiNotice message={{ key: "assessments:questionDeactivated" }} />,
      );
      setDeactivateTarget(null);
      invalidate();
    },
    onError: (e: unknown) => {
      setDeactivateTarget(null);
      toast.error(
        <UiNotice
          message={normalizeUiError(e, { key: "assessments:deactivateFailed" })}
        />,
      );
    },
  });
  const reorderMutation = useMutation({
    mutationFn: (questionIds: number[]) =>
      assessmentAdminApi.reorderQuestions(
        id,
        questionIds,
        detailQuery.data!.updatedAt,
      ),
    onSuccess: () => {
      toast.success(<UiNotice message={{ key: "assessments:reordered" }} />);
      invalidate();
    },
    onError: (e: unknown) =>
      toast.error(
        <UiNotice
          message={normalizeUiError(e, { key: "assessments:reorderFailed" })}
        />,
      ),
  });
  const handleAudioFile = async (file: File | undefined) => {
    if (!file) return;
    setUploading(true);
    try {
      const res = await assessmentAdminApi.uploadAudio(file);
      setAudioKey(res.storageKey);
      toast.success(
        <UiNotice message={{ key: "assessments:audioUploaded" }} />,
      );
    } catch (e: unknown) {
      toast.error(
        <UiNotice
          message={normalizeUiError(e, { key: "assessments:uploadFailed" })}
        />,
      );
    } finally {
      setUploading(false);
    }
  };
  const publishMutation = useMutation({
    mutationFn: (expectedUpdatedAt: string) =>
      assessmentAdminApi.publish(id, expectedUpdatedAt),
    onSuccess: () => {
      toast.success(<UiNotice message={{ key: "assessments:published" }} />);
      setConfirmPublish(false);
      invalidate();
    },
    onError: (e: unknown) => {
      setConfirmPublish(false);
      toast.error(
        <UiNotice
          message={normalizeUiError(e, {
            key: "assessments:publishActionFailed",
          })}
        />,
      );
    },
  });
  const updateSettingsMutation = useMutation({
    mutationFn: () =>
      assessmentAdminApi.update(id, {
        title: settingsTitle,
        description: settingsDescription.trim() || null,
        timeLimitMinutes: settingsTimeLimit,
        elementaryThreshold: settingsElementary,
        intermediateThreshold: settingsIntermediate,
        isStaged: detailQuery.data!.isStaged,
        branchThreshold: detailQuery.data!.branchThreshold,
        deadline: assessmentDeadlineForSave(
          settingsDeadline,
          detailQuery.data!.deadline,
        ),
        expectedUpdatedAt: detailQuery.data!.updatedAt,
      }),
    onSuccess: () => {
      toast.success(
        <UiNotice message={{ key: "assessments:settingsUpdated" }} />,
      );
      setShowSettings(false);
      invalidate();
    },
    onError: (e: unknown) =>
      toast.error(
        <UiNotice
          message={normalizeUiError(e, { key: "assessments:settingsFailed" })}
        />,
      ),
  });
  const deleteMutation = useMutation({
    mutationFn: () => assessmentAdminApi.delete(id),
    onSuccess: (result) => {
      if (result.archived) {
        // The assessment still exists (it has student attempts): stay here and show its archived state.
        toast.success(
          <UiNotice
            message={{ key: "assessments:archivedInsteadOfDeleted" }}
          />,
        );
        setConfirmDelete(false);
        invalidate();
        return;
      }
      toast.success(<UiNotice message={{ key: "assessments:deletedShort" }} />);
      queryClient.invalidateQueries({ queryKey: ["coord-assessments"] });
      navigate(assessmentRoutes.list);
    },
    onError: (e: unknown) => {
      setConfirmDelete(false);
      toast.error(
        <UiNotice
          message={normalizeUiError(e, { key: "assessments:deleteFailed" })}
        />,
      );
    },
  });
  const setOption = (index: number, patch: Partial<OptionDraft>) =>
    setOptions((prev) =>
      prev.map((o, i) => (i === index ? { ...o, ...patch } : o)),
    );
  const toggleCorrect = (index: number) =>
    setOptions((prev) =>
      type === "SingleChoice"
        ? prev.map((o, i) => ({ ...o, isCorrect: i === index }))
        : prev.map((o, i) =>
            i === index ? { ...o, isCorrect: !o.isCorrect } : o,
          ),
    );
  const formValid =
    content.trim().length > 0 &&
    skillAreaId !== "" &&
    points > 0 &&
    options.length >= 2 &&
    options.every((o) => o.content.trim().length > 0) &&
    options.some((o) => o.isCorrect) &&
    (type !== "SingleChoice" ||
      options.filter((o) => o.isCorrect).length === 1);
  const resetQuestionForm = () => {
    setEditingQuestionId(null);
    setSkillAreaId("");
    setLevel("Beginner");
    setType("SingleChoice");
    setContent("");
    setPoints(1);
    setAudioKey("");
    setAudioTranscript("");
    setAllowedPlays(0);
    setOptions([
      { content: "", isCorrect: true },
      { content: "", isCorrect: false },
    ]);
  };
  const openAddQuestion = () => {
    resetQuestionForm();
    setShowAdd(true);
  };
  const openSettings = () => {
    if (!detailQuery.data) return;
    setSettingsTitle(detailQuery.data.title);
    setSettingsDescription(detailQuery.data.description ?? "");
    setSettingsTimeLimit(detailQuery.data.timeLimitMinutes);
    setSettingsElementary(detailQuery.data.elementaryThreshold);
    setSettingsIntermediate(detailQuery.data.intermediateThreshold);
    setSettingsDeadline(
      detailQuery.data.deadline
        ? toVietnamDateTimeInput(detailQuery.data.deadline).slice(0, 16)
        : "",
    );
    setShowSettings(true);
  };
  const openEditQuestion = (question: AdminQuestionDto) => {
    setEditingQuestionId(question.questionId);
    setEditingQuestionVersion(question.updatedAt);
    setSkillAreaId(question.skillAreaId);
    setLevel(question.level);
    setType(question.type);
    setContent(question.content);
    setPoints(question.points);
    setAudioKey(question.audioStorageKey ?? "");
    setAudioTranscript(question.audioTranscript ?? "");
    setAllowedPlays(question.allowedPlays);
    setOptions(
      question.options.map((option) => ({
        optionId: option.id,
        content: option.content,
        isCorrect: option.isCorrect === true,
      })),
    );
    setShowAdd(true);
  };
  const moveQuestion = (index: number, direction: -1 | 1) => {
    if (!detailQuery.data) return;
    const next = [...detailQuery.data.questions];
    const target = index + direction;
    if (target < 0 || target >= next.length) return;
    [next[index], next[target]] = [next[target], next[index]];
    reorderMutation.mutate(next.map((question) => question.questionId));
  };
  const publishChecks = detailQuery.data
    ? [
        {
          label: t("assessments:checkQuestion"),
          valid: detailQuery.data.questions.length > 0,
        },
        {
          label: t("assessments:checkOptions"),
          valid: detailQuery.data.questions.every(
            (question) =>
              question.options.length >= 2 &&
              question.options.every(
                (option) => option.content.trim().length > 0,
              ) &&
              question.options.some((option) => option.isCorrect === true) &&
              (question.type !== "SingleChoice" ||
                question.options.filter((option) => option.isCorrect === true)
                  .length === 1),
          ),
        },
        {
          label: t("assessments:checkSkill"),
          valid: detailQuery.data.questions.every(
            (question) => question.skillAreaId > 0,
          ),
        },
      ]
    : [];
  const canPublish = publishChecks.every((check) => check.valid);
  if (detailQuery.isLoading) {
    return (
      <div className="h-48 rounded-2xl border border-line assessments-shimmer" />
    );
  }
  if (detailQuery.isError || !detailQuery.data) {
    return (
      <div className="rounded-3xl bg-white border border-red-200 p-8 text-center space-y-4">
        <AlertCircle className="w-10 h-10 text-red-500 mx-auto" />
        <p className="font-semibold text-slate-900">
          {t("assessments:loadDetailFailed")}
        </p>
        <Button variant="outline" onClick={() => detailQuery.refetch()}>
          <RotateCcw className="w-4 h-4" />
          {t("assessments:retry")}
        </Button>
      </div>
    );
  }
  const detail = detailQuery.data;
  const isDraft = detail.status === "Draft";
  return (
    <div className="flex h-full min-h-0 w-full flex-col overflow-y-auto bg-transparent text-left">
      {/* Floating Transparent Top Bar on Canvas (exact Mentor TeachingWorkspacePage clone) */}
      <header className="shrink-0 px-4 py-2 sm:px-5 lg:px-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="min-w-0">
            <div className="mb-1 flex min-w-0 items-center gap-1.5 text-xs text-ink-muted">
              <Link
                to={assessmentRoutes.list}
                className="inline-flex min-h-6 shrink-0 items-center gap-1 hover:text-brand-700"
              >
                <ChevronLeft className="size-4" />
                {t("assessments:back")}
              </Link>
              <span aria-hidden="true">/</span>
              <span className="truncate">
                {t(`assessments:purpose.${detail.purpose}`)}
              </span>
            </div>

            <div className="flex min-w-0 flex-wrap items-center gap-2.5">
              <h1 className="min-w-0 break-words text-xl font-semibold text-ink">
                {detail.title}
              </h1>
              <span className="inline-flex items-center rounded-full border border-brand-200 bg-white px-2.5 py-0.5 text-xs font-medium text-brand-700">
                {t(`assessments:status.${detail.status}`)}
              </span>
              {detail.programName && (
                <span className="inline-flex items-center rounded-full border border-line bg-white px-2.5 py-0.5 text-xs text-ink-muted">
                  {detail.programName}
                </span>
              )}
            </div>
          </div>

          <div className="flex min-w-0 max-w-full flex-wrap items-center gap-2">
            {isDraft && (
              <>
                <Button
                  variant="outline"
                  size="sm"
                  className="bg-white"
                  onClick={openSettings}
                >
                  {t("assessments:settings")}
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  className="bg-white"
                  leadingIcon={<Plus className="h-3.5 w-3.5" />}
                  onClick={openAddQuestion}
                >
                  {t("assessments:addQuestion")}
                </Button>
                <Button
                  size="sm"
                  leadingIcon={<Send className="h-3.5 w-3.5" />}
                  onClick={() => setConfirmPublish(true)}
                  disabled={!canPublish}
                  title={
                    !canPublish
                      ? t("assessments:publishChecksHelp")
                      : t("assessments:publish")
                  }
                >
                  {t("assessments:publish")}
                </Button>
              </>
            )}
            <Button
              variant="ghost"
              size="sm"
              leadingIcon={<Trash2 className="h-3.5 w-3.5 text-rose-500" />}
              onClick={() => setConfirmDelete(true)}
              className="bg-rose-500/10 text-rose-700 hover:bg-rose-500/15"
            >
              {t("assessments:delete")}
            </Button>
          </div>
        </div>
      </header>

      {/* Main Floating Rounded-2xl White Card */}
      <div className="mx-4 mb-5 flex min-w-0 flex-1 flex-col rounded-2xl border border-line/70 bg-white sm:mx-5 lg:mx-6">
        <div className="flex flex-wrap items-start gap-3 border-b border-line/60 px-4 py-4 sm:px-5">
          <div
            aria-hidden="true"
            className="flex h-12 w-12 shrink-0 flex-col items-center justify-center rounded-xl bg-brand-50 text-brand-800"
          >
            <strong className="text-lg font-semibold leading-6 tabular-nums">
              {detail.questions.length}
            </strong>
            <span className="text-[10px] font-medium leading-3">
              {t("assessments:catalog.unitQuestion")}
            </span>
          </div>
          <div className="min-w-0 flex-1">
            <h2 className="text-base font-semibold text-ink">
              {t("assessments:catalog.tabs.questions")}
            </h2>
            <p className="mt-0.5 text-xs text-ink-muted">
              {t("assessments:questionSummary", {
                count: detail.questions.length,
                minutes: detail.timeLimitMinutes,
              })}
              {detail.isStaged &&
                t("assessments:stagedSummary", {
                  percent: formatPercentageValue(detail.branchThreshold),
                })}
              {detail.deadline && (
                <span className="ml-2 font-medium text-amber-700">
                  ·{" "}
                  {t("assessments:deadlineAt", {
                    date: formatDateTime(detail.deadline),
                  })}
                </span>
              )}
            </p>
          </div>
        </div>

        <div className="min-w-0 space-y-4 p-4 sm:p-5">
          {detail.description && (
            <p className="rounded-xl border border-line/80 bg-slate-50/50 p-3.5 text-sm text-ink-muted whitespace-pre-wrap">
              {detail.description}
            </p>
          )}

          {isDraft && (
            <div className="grid gap-2 sm:grid-cols-3">
              {publishChecks.map((check) => (
                <div
                  key={check.label}
                  className={cn(
                    "flex items-start gap-2 rounded-xl border px-3 py-2 text-xs font-medium",
                    check.valid
                      ? "border-emerald-200 bg-emerald-50 text-emerald-700"
                      : "border-amber-200 bg-amber-50 text-amber-800",
                  )}
                >
                  {check.valid ? (
                    <CheckCircle2 className="h-4 w-4 shrink-0" />
                  ) : (
                    <XCircle className="h-4 w-4 shrink-0" />
                  )}
                  <span>{check.label}</span>
                </div>
              ))}
            </div>
          )}

          {detail.questions.length === 0 ? (
            <div className="rounded-xl border border-line/80 bg-slate-50/40 p-10 text-center">
              <p className="font-semibold text-ink">
                {t("assessments:noQuestions")}
              </p>
              <p className="mt-1 text-xs text-ink-muted">
                {t("assessments:minimumQuestion")}
              </p>
            </div>
          ) : (
            <div className="space-y-3">
              {detail.questions.map((q, index) => (
                <Card
                  key={q.questionId}
                  className="border-line/80 bg-white p-4"
                >
                  <div className="flex min-w-0 flex-wrap items-start gap-3">
                    <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-brand-50 text-sm font-semibold text-brand-800">
                      {formatNumber(index + 1)}
                    </span>
                    <div className="min-w-0 flex-1 space-y-2">
                      <p className="break-words text-sm font-semibold text-ink">
                        {q.content}
                      </p>
                      <div className="flex flex-wrap gap-1.5 text-[11px] font-medium">
                        <span className="rounded-full border border-slate-200 bg-slate-50 px-2 py-0.5 text-slate-600">
                          {q.type === "SingleChoice"
                            ? t("assessments:singleChoice")
                            : t("assessments:multipleChoices")}
                        </span>
                        <span className="rounded-full border border-slate-200 bg-slate-50 px-2 py-0.5 text-slate-600">
                          {skillName(q.skillAreaId)}
                        </span>
                        <span className="rounded-full border border-slate-200 bg-slate-50 px-2 py-0.5 text-slate-600">
                          {academicLevel(q.level)}
                        </span>
                        <span className="rounded-full border border-amber-200 bg-amber-50 px-2 py-0.5 text-amber-700">
                          {t("assessments:pointCount", { count: q.points })}
                        </span>
                        {detail.isStaged && (
                          <span className="rounded-full border border-brand-200 bg-brand-50 px-2 py-0.5 text-brand-800">
                            {t("assessments:stage", { number: q.stage })}
                          </span>
                        )}
                        {q.hasAudio && (
                          <span className="inline-flex items-center gap-1 rounded-full border border-teal-200 bg-teal-50 px-2 py-0.5 text-teal-700">
                            <Headphones className="h-3 w-3" />{" "}
                            {t("assessments:listening")}
                            {q.allowedPlays > 0 ? ` ×${q.allowedPlays}` : ""}
                          </span>
                        )}
                      </div>
                      <ol className="grid gap-1.5 sm:grid-cols-2">
                        {q.options.map((o, oi) => (
                          <li
                            key={o.id}
                            className="flex items-start gap-2 rounded-xl border border-line/80 bg-slate-50/60 px-3 py-2 text-xs text-ink-muted"
                          >
                            <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-md border border-slate-300 bg-white text-[11px] font-bold text-slate-500">
                              {String.fromCharCode(65 + oi)}
                            </span>
                            <span className="min-w-0 break-words">
                              {o.content}
                            </span>
                          </li>
                        ))}
                      </ol>
                      <p className="text-[11px] text-ink-subtle">
                        {t("assessments:answersHidden")}
                      </p>
                    </div>
                    {isDraft && (
                      <div className="mt-2 flex w-full flex-wrap justify-end gap-1.5 border-t border-line/60 pt-2.5">
                        <Button
                          size="sm"
                          variant="ghost"
                          onClick={() => moveQuestion(index, -1)}
                          disabled={index === 0 || reorderMutation.isPending}
                          title={t("assessments:moveUp")}
                        >
                          <ArrowUp className="h-4 w-4" />
                        </Button>
                        <Button
                          size="sm"
                          variant="ghost"
                          onClick={() => moveQuestion(index, 1)}
                          disabled={
                            index === detail.questions.length - 1 ||
                            reorderMutation.isPending
                          }
                          title={t("assessments:moveDown")}
                        >
                          <ArrowDown className="h-4 w-4" />
                        </Button>
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => openEditQuestion(q)}
                        >
                          <Pencil className="h-4 w-4" />
                          {t("assessments:edit")}
                        </Button>
                        <Button
                          size="sm"
                          variant="ghost"
                          onClick={() => setDeactivateTarget(q)}
                          className="bg-rose-500/10 text-rose-700 hover:bg-rose-500/15"
                        >
                          <XCircle className="h-4 w-4" />
                          {t("assessments:deactivateQuestion")}
                        </Button>
                      </div>
                    )}
                  </div>
                </Card>
              ))}
            </div>
          )}
        </div>
      </div>

      <Modal
        open={showSettings}
        onClose={() => setShowSettings(false)}
        title={t("assessments:settingsTitle")}
        size="md"
        footer={
          <>
            <Button variant="outline" onClick={() => setShowSettings(false)}>
              {t("assessments:cancel")}
            </Button>
            <Button
              isLoading={updateSettingsMutation.isPending}
              disabled={Object.keys(settingsErrors).length > 0}
              onClick={() => updateSettingsMutation.mutate()}
            >
              {t("assessments:saveSettings")}
            </Button>
          </>
        }
      >
        <div className="space-y-4">
          <Input
            label={t("assessments:title")}
            error={
              settingsTitle && settingsErrors.title
                ? t(settingsErrors.title)
                : undefined
            }
            value={settingsTitle}
            onChange={(e) => setSettingsTitle(e.target.value)}
          />
          <div className="space-y-1.5">
            <label
              className="text-xs font-bold text-slate-700 tracking-wide"
              htmlFor="assessment-description"
            >
              {t("assessments:instructions")}
            </label>
            <textarea
              id="assessment-description"
              value={settingsDescription}
              onChange={(e) => setSettingsDescription(e.target.value)}
              rows={3}
              className="block w-full rounded-xl border border-slate-300 bg-white py-2.5 px-3.5 text-sm text-slate-900 focus:border-sky-600 focus:outline-none focus:ring-3 focus:ring-sky-500/15"
            />
          </div>
          <div className="grid grid-cols-1 items-start sm:grid-cols-2 gap-3">
            <Input
              label={t("assessments:timeLimitLong")}
              type="number"
              min={1}
              max={480}
              error={
                settingsErrors.timeLimit
                  ? t(settingsErrors.timeLimit)
                  : undefined
              }
              value={String(settingsTimeLimit)}
              onChange={(e) => setSettingsTimeLimit(Number(e.target.value))}
            />
            <Input
              label={t("assessments:deadline")}
              type="datetime-local"
              error={
                settingsErrors.deadline ? t(settingsErrors.deadline) : undefined
              }
              value={settingsDeadline}
              onChange={(e) => setSettingsDeadline(e.target.value)}
            />
          </div>
          <p className="text-xs text-slate-500">
            {t("assessments:vietnamTime")}
          </p>
        </div>
      </Modal>

      <Modal
        open={showAdd}
        onClose={() => {
          setShowAdd(false);
          setEditingQuestionId(null);
        }}
        title={
          editingQuestionId === null
            ? t("assessments:addQuestionTitle")
            : t("assessments:editQuestionTitle")
        }
        size="lg"
        footer={
          <>
            <Button
              variant="outline"
              onClick={() => {
                setShowAdd(false);
                setEditingQuestionId(null);
              }}
            >
              {t("assessments:cancel")}
            </Button>
            <Button
              isLoading={addMutation.isPending || updateMutation.isPending}
              disabled={!formValid}
              onClick={() =>
                editingQuestionId === null
                  ? addMutation.mutate()
                  : updateMutation.mutate()
              }
            >
              {editingQuestionId === null
                ? t("assessments:addQuestionButton")
                : t("assessments:saveChanges")}
            </Button>
          </>
        }
      >
        <div className="space-y-4">
          <div className="grid grid-cols-1 items-start sm:grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <span className="block text-sm font-semibold text-ink-muted">
                {t("assessments:skill")}
              </span>
              <CoordinatorSelectDropdown<string | number>
                size="lg"
                matchTriggerWidth
                ariaLabel={t("assessments:skill")}
                value={skillAreaId}
                disabled={editingQuestionId !== null}
                onChange={(val) =>
                  setSkillAreaId(val === "" ? "" : Number(val))
                }
                buttonClassName="rounded-xl border-line-dark"
                options={[
                  { value: "", label: t("assessments:choose") },
                  ...(skillsQuery.data ?? []).map((s) => ({
                    value: s.id,
                    label: s.name,
                  })),
                ]}
              />
            </div>
            <div className="space-y-1.5">
              <span className="block text-sm font-semibold text-ink-muted">
                {t("assessments:level")}
              </span>
              <CoordinatorSelectDropdown<CourseLevel>
                size="lg"
                matchTriggerWidth
                disabled={editingQuestionId !== null}
                ariaLabel={t("assessments:level")}
                value={level}
                onChange={(val) => setLevel(val)}
                buttonClassName="rounded-xl border-line-dark"
                options={[
                  { value: "Beginner", label: academicLevel("Beginner") },
                  { value: "Elementary", label: academicLevel("Elementary") },
                  {
                    value: "Intermediate",
                    label: academicLevel("Intermediate"),
                  },
                ]}
              />
            </div>
            <div className="space-y-1.5">
              <span className="block text-sm font-semibold text-ink-muted">
                {t("assessments:questionType")}
              </span>
              <CoordinatorSelectDropdown<QuestionType>
                size="lg"
                matchTriggerWidth
                ariaLabel={t("assessments:questionType")}
                value={type}
                onChange={(val) => setType(val)}
                buttonClassName="rounded-xl border-line-dark"
                options={[
                  {
                    value: "SingleChoice",
                    label: t("assessments:singleChoiceOption"),
                  },
                  {
                    value: "MultipleChoice",
                    label: t("assessments:multipleChoiceOption"),
                  },
                ]}
              />
            </div>
            <Input
              label={t("assessments:points")}
              type="number"
              value={String(points)}
              onChange={(e) => setPoints(Number(e.target.value))}
            />
          </div>
          <div className="rounded-xl border border-teal-200 bg-teal-50/50 p-4 space-y-3">
            <p className="text-sm font-semibold text-teal-800 inline-flex items-center gap-1.5">
              <Headphones className="w-4 h-4" />
              {t("assessments:audio")}
            </p>
            {audioKey ? (
              <p className="text-xs text-teal-700 break-all">
                {t("assessments:attached")}
                <code>{audioKey}</code>{" "}
                <button
                  type="button"
                  className="underline"
                  onClick={() => setAudioKey("")}
                >
                  {t("assessments:removeAudio")}
                </button>
              </p>
            ) : (
              <label className="flex items-center gap-2 text-sm">
                <input
                  type="file"
                  aria-label={t("assessments:audio")}
                  accept=".mp3,.wav,.m4a,.ogg,audio/*"
                  disabled={uploading}
                  onChange={(e) => handleAudioFile(e.target.files?.[0])}
                  className="text-xs text-slate-600 file:mr-2 file:rounded-lg file:border file:border-slate-300 file:bg-white file:px-3 file:py-1.5 file:text-xs file:font-semibold hover:file:bg-slate-50"
                />
                {uploading && (
                  <span className="text-xs text-slate-500">
                    {t("assessments:uploading")}
                  </span>
                )}
              </label>
            )}
            <div className="grid grid-cols-1 items-start sm:grid-cols-2 gap-3">
              <Input
                label={t("assessments:transcript")}
                value={audioTranscript}
                onChange={(e) => setAudioTranscript(e.target.value)}
                placeholder={t("assessments:scriptPlaceholder")}
              />
              <Input
                label={t("assessments:allowedPlays")}
                type="number"
                value={String(allowedPlays)}
                onChange={(e) => setAllowedPlays(Number(e.target.value))}
              />
            </div>
          </div>
          <Input
            label={t("assessments:questionContent")}
            value={content}
            onChange={(e) => setContent(e.target.value)}
            placeholder="She ___ a student."
          />
          <div className="space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-sm font-semibold text-slate-700">
                {t("assessments:correctOptions")}
              </span>
              <Button
                size="sm"
                variant="outline"
                onClick={() =>
                  setOptions((p) => [...p, { content: "", isCorrect: false }])
                }
              >
                <Plus className="w-3.5 h-3.5" />
                {t("assessments:addOption")}
              </Button>
            </div>
            {options.map((o, i) => (
              <div key={i} className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => toggleCorrect(i)}
                  aria-pressed={o.isCorrect}
                  aria-label={t("assessments:markCorrect")}
                  title={t("assessments:markCorrect")}
                  className={cn(
                    "shrink-0 w-6 h-6 border-2 flex items-center justify-center",
                    type === "SingleChoice" ? "rounded-full" : "rounded-md",
                    o.isCorrect
                      ? "border-emerald-500 bg-emerald-500 text-white"
                      : "border-slate-300",
                  )}
                >
                  {o.isCorrect && <CheckCircle2 className="w-4 h-4" />}
                </button>
                <Input
                  value={o.content}
                  onChange={(e) => setOption(i, { content: e.target.value })}
                  aria-label={t("assessments:option", { number: i + 1 })}
                  placeholder={t("assessments:option", { number: i + 1 })}
                />
                {options.length > 2 && (
                  <Button
                    size="sm"
                    variant="ghost"
                    aria-label={t("assessments:removeOption", {
                      number: i + 1,
                    })}
                    onClick={() =>
                      setOptions((p) => p.filter((_, x) => x !== i))
                    }
                  >
                    ×
                  </Button>
                )}
              </div>
            ))}
          </div>
        </div>
      </Modal>

      <ConfirmDialog
        isOpen={confirmPublish}
        title={t("assessments:publishConfirmTitle")}
        description={<span>{t("assessments:publishConfirm")}</span>}
        confirmLabel={t("assessments:publish")}
        tone="primary"
        isPending={publishMutation.isPending}
        onConfirm={() => publishMutation.mutate(detail.updatedAt)}
        onClose={() => setConfirmPublish(false)}
      />

      <ConfirmDialog
        isOpen={deactivateTarget !== null}
        title={t("assessments:removeQuestionTitle")}
        description={<span>{t("assessments:removeQuestionHelp")}</span>}
        confirmLabel={t("assessments:deactivateQuestion")}
        cancelLabel={t("assessments:keep")}
        tone="warning"
        isPending={deactivateMutation.isPending}
        onConfirm={() =>
          deactivateTarget && deactivateMutation.mutate(deactivateTarget)
        }
        onClose={() => setDeactivateTarget(null)}
      />

      <ConfirmDialog
        isOpen={confirmDelete}
        title={t("assessments:deleteConfirmTitle")}
        description={
          <span>
            {t("assessments:deleteNamedLead")} <strong>{detail.title}</strong>?{" "}
            {t("assessments:deletePermanent")}
          </span>
        }
        confirmLabel={t("assessments:deleteConfirmButton")}
        tone="danger"
        isPending={deleteMutation.isPending}
        onConfirm={() => deleteMutation.mutate()}
        onClose={() => setConfirmDelete(false)}
      />
    </div>
  );
}
