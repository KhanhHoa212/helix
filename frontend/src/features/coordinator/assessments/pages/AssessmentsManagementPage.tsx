import { validateAssessmentForm } from "../assessmentForm";
import { fromVietnamDateTimeInput } from "@/shared/utils/vietnamTime";
import { useTranslation } from "@/shared/i18n";
import { formatNumber } from "@/shared/i18n/formatting";
import { useState } from "react";
import Pagination from "@/components/common/Pagination";
import { Link } from "react-router-dom";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "@/shared/utils/toast";
import {
  ClipboardList,
  Plus,
  Eye,
  Send,
  AlertCircle,
  RotateCcw,
  Trash2,
} from "lucide-react";
import { Button, Card, ConfirmDialog, Input, Modal } from "@/components/ui";
import { assessmentAdminApi } from "../api/assessmentAdminApi";
import { useProgramOptions } from "@/features/coordinator/hooks/useProgramOptions";

import { UiNotice, normalizeUiError } from "@/shared/i18n/message";
import { formatDate } from "@/shared/utils/date";
import { cn } from "@/shared/utils/cn";
import { assessmentRoutes } from "../paths";
import type { AdminAssessmentDto, AssessmentStatus } from "../types";
const STATUS_STYLE: Record<string, string> = {
  Draft: "bg-slate-100 text-slate-700 border-slate-200",
  Published: "bg-emerald-50 text-emerald-700 border-emerald-200",
};
export function AssessmentsManagementPage() {
  const { t } = useTranslation();

  const queryClient = useQueryClient();
  const [page, setPage] = useState(1);
  const [status, setStatus] = useState<AssessmentStatus | "All">("All");
  const [selectedProgramId, setSelectedProgramId] = useState<number | "All">(
    "All",
  );
  const [showCreate, setShowCreate] = useState(false);
  const [confirm, setConfirm] = useState<{
    action: "publish" | "delete";
    item: AdminAssessmentDto;
  } | null>(null);
  // Create form state
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [bankId, setBankId] = useState<number | "">("");
  const [programId, setProgramId] = useState<number | "">("");
  const [questionCount, setQuestionCount] = useState<number | "">(20);
  const [timeLimit, setTimeLimit] = useState(30);
  const [deadline, setDeadline] = useState("");
  const programsQuery = useProgramOptions();
  const listQuery = useQuery({
    queryKey: [
      "coord-assessments",
      "Placement",
      status,
      selectedProgramId,
      page,
    ],
    queryFn: () =>
      assessmentAdminApi.getAssessments({
        purpose: "Placement",
        status: status === "All" ? undefined : status,
        programId: selectedProgramId === "All" ? undefined : selectedProgramId,
        pageNumber: page,
        pageSize: 20,
      }),
  });
  const banksQuery = useQuery({
    queryKey: ["coord-banks", "Placement"],
    queryFn: () => assessmentAdminApi.getBanks("Placement"),
    enabled: showCreate,
  });
  const invalidate = () =>
    queryClient.invalidateQueries({ queryKey: ["coord-assessments"] });
  const selectedBank = banksQuery.data?.find((b) => b.id === bankId);
  const formErrors = validateAssessmentForm({
    title,
    timeLimit,
    deadline,
    questionCount,
    available: selectedBank?.questionCount,
  });
  const hasFilters = status !== "All" || selectedProgramId !== "All";
  const handleBankChange = (newBankId: number | "") => {
    setBankId(newBankId);
    if (newBankId !== "") {
      const bank = banksQuery.data?.find((b) => b.id === newBankId);
      setQuestionCount(
        bank?.questionCount ? Math.min(20, bank.questionCount) : "",
      );
    }
  };
  const createMutation = useMutation({
    mutationFn: () =>
      assessmentAdminApi.create({
        title,
        description: description.trim() || null,
        purpose: "Placement",
        bankId: Number(bankId),
        programId: programId !== "" ? Number(programId) : null,
        timeLimitMinutes: timeLimit,
        maxAttempts: 1,
        elementaryThreshold: 40,
        intermediateThreshold: 70,
        isStaged: false,
        branchThreshold: 50,
        deadline: deadline ? fromVietnamDateTimeInput(deadline) : null,
        questionCount: questionCount ? Number(questionCount) : null,
      }),
    onSuccess: (data) => {
      toast.success(
        data.questionCount > 0 ? (
          <UiNotice
            message={{
              key: "assessments:createdFromBank",
              values: { count: data.questionCount },
            }}
          />
        ) : (
          <UiNotice message={{ key: "assessments:created" }} />
        ),
      );
      setShowCreate(false);
      setTitle("");
      setDescription("");
      setBankId("");
      setProgramId("");
      setQuestionCount(20);
      setDeadline("");
      invalidate();
    },
    onError: (e: unknown) =>
      toast.error(
        <UiNotice
          message={normalizeUiError(e, { key: "assessments:createFailed" })}
        />,
      ),
  });
  const deleteMutation = useMutation({
    mutationFn: (id: number) => assessmentAdminApi.delete(id),
    onSuccess: () => {
      toast.success(<UiNotice message={{ key: "assessments:deleted" }} />);
      setConfirm(null);
      invalidate();
    },
    onError: (e: unknown) => {
      setConfirm(null);
      toast.error(
        <UiNotice
          message={normalizeUiError(e, { key: "assessments:deleteFailed" })}
        />,
      );
    },
  });
  const publishMutation = useMutation({
    mutationFn: (item: AdminAssessmentDto) =>
      assessmentAdminApi.publish(item.id, item.updatedAt),
    onSuccess: () => {
      toast.success(<UiNotice message={{ key: "assessments:published" }} />);
      setConfirm(null);
      invalidate();
    },
    onError: (e: unknown) => {
      setConfirm(null);
      toast.error(
        <UiNotice
          message={normalizeUiError(e, { key: "assessments:publishFailed" })}
        />,
      );
    },
  });
  const items = listQuery.data?.items ?? [];
  return (
    <div className="space-y-6 animate-in fade-in duration-200 text-left">
      <div className="rounded-3xl bg-white border border-slate-200/90 p-6 sm:p-8 shadow-2xs flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="space-y-1">
          <span className="text-[11px] font-extrabold uppercase tracking-wider text-sky-600 block">
            {t("assessments:eyebrow")}
          </span>
          <h1 className="text-2xl sm:text-3xl font-black text-slate-900 tracking-tight flex items-center gap-2.5">
            <ClipboardList className="w-7 h-7 text-sky-600" />
            {t("assessments:placementTests")}
          </h1>
          <p className="text-sm text-slate-500">
            {t("assessments:manageIntro")}
          </p>
        </div>
        <Button
          leadingIcon={<Plus className="w-4 h-4" />}
          onClick={() => setShowCreate(true)}
        >
          {t("assessments:createAssessment")}
        </Button>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap gap-2">
          {(["All", "Draft", "Published"] as const).map((s) => (
            <button
              key={s}
              onClick={() => {
                setStatus(s);
                setPage(1);
              }}
              className={cn(
                "px-3.5 py-1.5 rounded-full text-xs font-semibold border transition-colors",
                status === s
                  ? "bg-slate-800 text-white border-slate-800"
                  : "bg-white text-slate-600 border-slate-200 hover:border-slate-300",
              )}
            >
              {s === "All"
                ? t("assessments:all")
                : t(`assessments:status.${s}`)}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-2">
          <label className="text-xs font-semibold text-slate-500 whitespace-nowrap">
            {t("assessments:programFilter")}
          </label>
          <select
            aria-label={t("assessments:programCohort")}
            value={selectedProgramId}
            onChange={(e) => {
              setSelectedProgramId(
                e.target.value === "All" ? "All" : Number(e.target.value),
              );
              setPage(1);
            }}
            className="rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs text-slate-700 focus:outline-none focus:ring-2 focus:ring-sky-500/20"
          >
            <option value="All">{t("assessments:allPrograms")}</option>
            {(programsQuery.data ?? []).map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>
        </div>
      </div>

      {listQuery.isLoading ? (
        <div className="h-48 bg-slate-200 rounded-3xl animate-pulse" />
      ) : listQuery.isError ? (
        <div className="rounded-3xl bg-white border border-red-200 p-8 text-center space-y-4">
          <AlertCircle className="w-10 h-10 text-red-500 mx-auto" />
          <p className="font-semibold text-slate-900">
            {t("assessments:loadAssessmentsFailed")}
          </p>
          <Button variant="outline" onClick={() => listQuery.refetch()}>
            <RotateCcw className="w-4 h-4" />
            {t("assessments:retry")}
          </Button>
        </div>
      ) : items.length === 0 ? (
        <div className="rounded-3xl bg-white border border-slate-200 p-10 text-center">
          <p className="font-semibold text-slate-900">
            {hasFilters
              ? t("assessments:filteredTests")
              : t("assessments:none")}
          </p>
          <p className="text-sm text-slate-500 mt-1">
            {hasFilters
              ? t("assessments:filteredTestsHint")
              : t("assessments:createHint")}
          </p>
        </div>
      ) : (
        <Card className="overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full min-w-[720px] text-sm">
              <thead>
                <tr className="text-left text-xs uppercase tracking-wide text-slate-400 border-b border-slate-100">
                  <th className="px-4 py-3 font-semibold">
                    {t("assessments:assessment")}
                  </th>
                  <th className="px-4 py-3 font-semibold">
                    {t("assessments:statusLabel")}
                  </th>
                  <th className="px-4 py-3 font-semibold">
                    {t("assessments:questions")}
                  </th>
                  <th className="px-4 py-3 font-semibold">
                    {t("assessments:updated")}
                  </th>
                  <th className="px-4 py-3 font-semibold text-right">
                    {t("assessments:actions")}
                  </th>
                </tr>
              </thead>
              <tbody>
                {items.map((a) => (
                  <tr
                    key={a.id}
                    className="border-b border-slate-50 last:border-0 hover:bg-slate-50/60"
                  >
                    <td className="px-4 py-3">
                      <Link
                        to={assessmentRoutes.detail(a.id)}
                        className="font-semibold text-sky-700 hover:underline"
                      >
                        {a.title}
                      </Link>
                      <div className="flex flex-wrap items-center gap-1.5 mt-0.5 text-xs text-slate-400">
                        {a.programName ? (
                          <span className="inline-flex items-center font-medium text-sky-700 bg-sky-50 px-2 py-0.5 rounded-full text-[11px] border border-sky-200">
                            {a.programName}
                          </span>
                        ) : (
                          <span className="inline-flex items-center font-medium text-slate-600 bg-slate-100 px-2 py-0.5 rounded-full text-[11px]">
                            {t("assessments:general")}
                          </span>
                        )}
                        <span>·</span>
                        <span>
                          {t("assessments:minutes", {
                            count: a.timeLimitMinutes,
                          })}
                        </span>
                        <span>·</span>
                        <span>
                          {t("assessments:attempts", { count: a.maxAttempts })}
                        </span>
                        {a.isStaged && <span>{t("assessments:staged")}</span>}
                      </div>
                    </td>
                    <td className="px-4 py-3">
                      <span
                        className={cn(
                          "text-[11px] font-bold px-2.5 py-0.5 rounded-full border",
                          STATUS_STYLE[a.status],
                        )}
                      >
                        {t(`assessments:status.${a.status}`)}
                      </span>
                    </td>
                    <td className="px-4 py-3 tabular-nums">
                      {formatNumber(a.questionCount)}
                    </td>
                    <td className="px-4 py-3 text-slate-500 text-xs">
                      {formatDate(a.updatedAt)}
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex justify-end gap-1.5">
                        <Link to={assessmentRoutes.detail(a.id)}>
                          <Button
                            size="sm"
                            variant="ghost"
                            title={t("assessments:viewDetails")}
                          >
                            <Eye className="w-4 h-4" />
                          </Button>
                        </Link>
                        {a.status === "Draft" && (
                          <Button
                            size="sm"
                            variant="outline"
                            title={t("assessments:publish")}
                            onClick={() =>
                              setConfirm({ action: "publish", item: a })
                            }
                          >
                            <Send className="w-4 h-4" />
                          </Button>
                        )}
                        <Button
                          size="sm"
                          variant="ghost"
                          title={t("assessments:deleteAssessment")}
                          className="text-red-500 hover:text-red-700 hover:bg-red-50"
                          onClick={() =>
                            setConfirm({ action: "delete", item: a })
                          }
                        >
                          <Trash2 className="w-4 h-4" />
                        </Button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}

      {listQuery.data && (
        <Pagination
          page={page}
          totalPages={listQuery.data.totalPages}
          totalCount={listQuery.data.totalCount}
          pageSize={20}
          onChange={setPage}
          disabled={listQuery.isFetching}
          hideOnSinglePage
        />
      )}

      <Modal
        open={showCreate}
        onClose={() => setShowCreate(false)}
        title={t("assessments:createTitle")}
        description={t("assessments:createDescription")}
        size="md"
        footer={
          <>
            <Button variant="outline" onClick={() => setShowCreate(false)}>
              {t("assessments:cancel")}
            </Button>
            <Button
              isLoading={createMutation.isPending}
              disabled={
                bankId === "" ||
                !selectedBank ||
                Object.keys(formErrors).length > 0
              }
              onClick={() => createMutation.mutate()}
            >
              {t("assessments:create")}
            </Button>
          </>
        }
      >
        <div className="space-y-4">
          <Input
            label={t("assessments:assessmentTitle")}
            error={title && formErrors.title ? t(formErrors.title) : undefined}
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder={t("assessments:titleExample")}
          />
          <div className="space-y-1.5">
            <label
              className="text-xs font-bold text-slate-700 tracking-wide"
              htmlFor="placement-description"
            >
              {t("assessments:instructions")}
            </label>
            <textarea
              id="placement-description"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              rows={3}
              placeholder={t("assessments:instructionsPlaceholder")}
              className="block w-full rounded-xl border border-slate-300 bg-white py-2.5 px-3.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-sky-600 focus:outline-none focus:ring-3 focus:ring-sky-500/15"
            />
          </div>
          <div className="space-y-1.5">
            <label className="text-sm font-semibold text-slate-700">
              {t("assessments:programApplies")}
            </label>
            <select
              aria-label={t("assessments:programApplies")}
              value={programId}
              onChange={(e) =>
                setProgramId(
                  e.target.value === "" ? "" : Number(e.target.value),
                )
              }
              className="w-full rounded-xl border border-slate-300 px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-sky-500/30"
            >
              <option value="">{t("assessments:allGeneral")}</option>
              {(programsQuery.data ?? []).map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
            <p className="text-xs text-slate-500">
              {t("assessments:programHelp")}
            </p>
          </div>

          <div className="space-y-1.5">
            <label className="text-sm font-semibold text-slate-700">
              {t("assessments:questionBank")}
            </label>
            <select
              aria-label={t("assessments:questionBank")}
              value={bankId}
              onChange={(e) =>
                handleBankChange(
                  e.target.value === "" ? "" : Number(e.target.value),
                )
              }
              className="w-full rounded-xl border border-slate-300 px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-sky-500/30"
            >
              <option value="">{t("assessments:chooseBank")}</option>
              {(banksQuery.data ?? []).map((b) => (
                <option key={b.id} value={b.id}>
                  {t("assessments:bankAvailable", {
                    name: b.name,
                    count: b.questionCount ?? 0,
                    locked: b.isLocked ? t("assessments:bankLocked") : "",
                  })}
                </option>
              ))}
            </select>
          </div>

          {selectedBank && (
            <div className="rounded-xl border border-sky-200 bg-sky-50/70 p-3.5 space-y-2">
              <div className="flex items-center justify-between text-xs">
                <span className="font-semibold text-sky-900">
                  {t("assessments:bankName", { name: selectedBank.name })}
                </span>
                <span className="font-bold text-sky-700 bg-sky-100 px-2 py-0.5 rounded-full">
                  {t("assessments:availableCount", {
                    count: selectedBank.questionCount ?? 0,
                  })}
                </span>
              </div>
              <div>
                <Input
                  label={t("assessments:drawCount")}
                  type="number"
                  min={1}
                  max={Math.min(500, selectedBank.questionCount ?? 500)}
                  error={
                    formErrors.questionCount
                      ? t(formErrors.questionCount, {
                          available: formatNumber(
                            Math.min(500, selectedBank.questionCount ?? 500),
                          ),
                        })
                      : undefined
                  }
                  value={String(questionCount)}
                  onChange={(e) =>
                    setQuestionCount(
                      e.target.value === "" ? "" : Number(e.target.value),
                    )
                  }
                />
                <p className="text-xs text-sky-800/80 mt-1">
                  {t("assessments:randomDrawHelp", {
                    count: questionCount || 0,
                  })}{" "}
                  {t("assessments:drawOptional")}
                </p>
              </div>
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <Input
                label={t("assessments:timeLimit")}
                type="number"
                min={1}
                max={480}
                error={
                  formErrors.timeLimit ? t(formErrors.timeLimit) : undefined
                }
                value={String(timeLimit)}
                onChange={(e) => setTimeLimit(Number(e.target.value))}
              />
              <p className="text-xs text-slate-500 mt-1">
                {t("assessments:recommended")}
              </p>
            </div>
            <div>
              <Input
                label={t("assessments:deadline")}
                type="datetime-local"
                error={formErrors.deadline ? t(formErrors.deadline) : undefined}
                value={deadline}
                onChange={(e) => setDeadline(e.target.value)}
              />
              <p className="text-xs text-slate-500 mt-1">
                {t("assessments:noDeadline")}
              </p>
            </div>
          </div>
          <p className="text-xs text-slate-400">
            {t("assessments:singleAttemptHelp")}
          </p>
        </div>
      </Modal>

      <ConfirmDialog
        isOpen={confirm !== null}
        title={
          confirm?.action === "delete"
            ? t("assessments:deleteQuestion")
            : t("assessments:publishQuestion")
        }
        description={
          confirm?.action === "delete"
            ? t("assessments:deleteNamed", { name: confirm?.item.title ?? "" })
            : t("assessments:publishHelp")
        }
        confirmLabel={
          confirm?.action === "delete"
            ? t("assessments:delete")
            : t("assessments:publish")
        }
        tone={confirm?.action === "delete" ? "danger" : "primary"}
        isPending={publishMutation.isPending || deleteMutation.isPending}
        onConfirm={() => {
          if (!confirm) return;
          if (confirm.action === "delete") {
            deleteMutation.mutate(confirm.item.id);
          } else {
            publishMutation.mutate(confirm.item);
          }
        }}
        onClose={() => setConfirm(null)}
      />
    </div>
  );
}
