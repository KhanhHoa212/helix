import { useState } from "react";
import { Dialog } from "@base-ui/react/dialog";
import { X } from "lucide-react";
import { useAuth } from "@/features/auth/AuthContext";
import { useApiResource } from "@/shared/hooks/useApiResource";
import { useTranslation } from "@/shared/i18n";
import { formatDateTime } from "@/shared/utils/date";
import Pagination from "@/components/common/Pagination";
import {
  useMonitoring,
  MonitoringEntityLink,
  monitoringRoutes,
} from "../context";
import type { MonitoringParams } from "../types";
import { WidgetState } from "./MonitoringStates";
export function MonitoringQueueDrawer({
  scope,
  mentorId,
  initialState,
  trigger,
  onClose,
}: {
  scope: MonitoringParams;
  mentorId?: number;
  initialState?: string;
  trigger: HTMLElement;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const { user } = useAuth();
  const { api, audience } = useMonitoring();
  const [state, setState] = useState(initialState ?? "All");
  const [page, setPage] = useState(1);
  const input = {
    ...scope,
    fromDate: undefined,
    toDate: undefined,
    weeks: 8,
    studentId: undefined,
    problem: undefined,
    search: undefined,
    sort: undefined,
    mentorId,
    state,
    pageNumber: page,
    pageSize: 20,
  };
  const resource = useApiResource(
    (signal) => api.gradingQueue(input, { signal }),
    [input],
    { queryKey: [audience, user?.id, "monitoring-current-queue", input] },
  );
  const rows = resource.data?.rows;
  return (
    <Dialog.Root
      open
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
    >
      <Dialog.Portal>
        <Dialog.Backdrop className="fixed inset-0 z-[9998] bg-slate-950/25" />
        <Dialog.Popup
          finalFocus={() => trigger}
          className="fixed inset-y-0 right-0 z-[9999] flex w-[720px] max-w-full flex-col border-l border-line bg-white shadow-xl"
        >
          <header className="flex items-start justify-between gap-3 border-b border-line p-5">
            <div className="min-w-0">
              <Dialog.Title className="text-xl font-bold text-brand-950">
                {t("monitoring:gradingQueue")}
              </Dialog.Title>
              <Dialog.Description className="mt-2 text-sm leading-relaxed text-ink-muted">
                {t("monitoring:queueScopeShort")}
              </Dialog.Description>
            </div>
            <Dialog.Close
              aria-label={t("common:actions.close")}
              className="shrink-0 rounded-lg p-2"
            >
              <X size={20} />
            </Dialog.Close>
          </header>
          <div className="flex flex-wrap items-center gap-2 border-b border-line px-5 py-3">
            {(["All", "AwaitingGrade", "Unreleased"] as const).map((key) => (
              <button
                key={key}
                aria-pressed={state === key}
                onClick={() => {
                  setState(key);
                  setPage(1);
                }}
                className={`rounded-lg px-3 py-2 text-sm ${state === key ? "bg-brand-50 font-semibold text-brand-800" : "text-ink-muted"}`}
              >
                {t(
                  key === "All"
                    ? "monitoring:allProblems"
                    : key === "AwaitingGrade"
                      ? "monitoring:awaitingGrade"
                      : "monitoring:gradedUnreleased",
                )}
              </button>
            ))}
          </div>
          <div className="min-h-0 flex-1 overflow-auto p-5">
            {resource.loading || resource.error ? (
              <WidgetState
                loading={resource.loading}
                error={Boolean(resource.error)}
                retry={resource.reload}
              />
            ) : !rows?.items.length ? (
              <WidgetState empty={t("monitoring:noQueue")} />
            ) : (
              <>
                <p className="mb-3 text-xs text-ink-muted">
                  {formatDateTime(resource.data!.asOfUtc)} ·{" "}
                  {t("monitoring:periodTimeZone")}
                </p>
                <ul className="divide-y divide-line rounded-lg border border-line px-4">
                  {rows.items.map((row) => (
                    <li
                      key={row.submissionId}
                      className="space-y-1 break-words py-4 text-sm"
                    >
                      <p className="font-semibold text-brand-950">
                        {row.assignmentName}{" "}
                        <span className="font-normal text-ink-muted">
                          #{row.assignmentId}
                        </span>
                      </p>
                      <p>
                        {row.studentName} ·{" "}
                        {t("monitoring:submissionNumber", {
                          id: row.submissionId,
                        })}
                      </p>
                      <MonitoringEntityLink
                        to={monitoringRoutes.class(row.classId)}
                        className="font-semibold text-brand-700 underline"
                      >
                        {row.className} #{row.classId}
                      </MonitoringEntityLink>
                      <p className="text-xs text-ink-muted">
                        {row.courseName} · {row.programName}
                      </p>
                      <p>
                        {t(
                          row.state === "AwaitingGrade"
                            ? "monitoring:awaitingGrade"
                            : "monitoring:gradedUnreleased",
                        )}
                      </p>
                      <p className="text-xs text-ink-muted">
                        {t("monitoring:deadlineAt")}:{" "}
                        {formatDateTime(row.deadline)}
                      </p>
                      <p className="text-xs text-ink-muted">
                        {t("monitoring:currentMentor")}:{" "}
                        {row.mentorName ??
                          t("monitoring:problems.MissingMentor")}
                      </p>
                    </li>
                  ))}
                </ul>
                <Pagination
                  page={rows.pageNumber}
                  pageSize={rows.pageSize}
                  totalPages={rows.totalPages}
                  totalCount={rows.totalCount}
                  onChange={setPage}
                />
              </>
            )}
          </div>
        </Dialog.Popup>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
