import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { CheckCircle2, FileEdit, Trash2 } from "lucide-react";
import ConfirmDialog from "@/components/common/ConfirmDialog";
import { DolphinMascot } from "@/components/common/DolphinMascot";
import Pagination from "@/components/common/Pagination";
import { ErrorState, LoadingState } from "@/components/common/AsyncStates";
import { Badge } from "@/components/ui";
import { normalizeApiError } from "@/shared/api/apiError";
import { getErrorMessage } from "@/shared/i18n/errorMessages";
import { useTranslation } from "@/shared/i18n";
import { formatDateTime } from "@/shared/utils/date";
import { cn } from "@/shared/utils/cn";
import { classAssistantApi } from "../api/classAssistantApi";
import { classAssistantKeys } from "../api/classAssistantKeys";
import type { ClassAssistantConversationSummary } from "../types";

const PAGE_SIZE = 10;

export default function AssistantHistoryList({
  currentId,
  onOpen,
  onDeleted,
}: {
  currentId: number | null;
  onOpen: (id: number) => void;
  /** Called after a conversation was deleted, so the dock can drop it when it was the open one. */
  onDeleted: (id: number) => void;
}) {
  const { t } = useTranslation("classAssistant");
  const queryClient = useQueryClient();
  // The list is mounted each time the history opens, so it always starts on the first page.
  const [page, setPage] = useState(1);
  const [toDelete, setToDelete] =
    useState<ClassAssistantConversationSummary | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  const history = useQuery({
    queryKey: classAssistantKeys.conversations(page, PAGE_SIZE),
    queryFn: ({ signal }) =>
      classAssistantApi.listConversations(
        { pageNumber: page, pageSize: PAGE_SIZE },
        { signal },
      ),
  });
  const items = history.data?.items ?? [];
  const totalPages = history.data?.totalPages ?? 1;

  // After a deletion the current page may no longer exist: step back during render, before anything is drawn.
  if (history.data && page > 1 && page > Math.max(1, totalPages))
    setPage(Math.max(1, totalPages));

  const confirmDelete = async () => {
    if (!toDelete) return;
    setDeleting(true);
    setDeleteError(null);
    try {
      await classAssistantApi.deleteConversation(toDelete.id);
      onDeleted(toDelete.id);
      if (items.length === 1 && page > 1) setPage(page - 1);
      setToDelete(null);
      await queryClient.invalidateQueries({ queryKey: classAssistantKeys.all });
    } catch (error) {
      if (normalizeApiError(error).status === 404) {
        // Already deleted elsewhere: the goal is reached, so treat it as a success.
        onDeleted(toDelete.id);
        if (items.length === 1 && page > 1) setPage(page - 1);
        setToDelete(null);
        await queryClient.invalidateQueries({
          queryKey: classAssistantKeys.all,
        });
      } else {
        setDeleteError(getErrorMessage(normalizeApiError(error)));
      }
    } finally {
      setDeleting(false);
    }
  };

  if (history.isPending)
    return (
      <div className="flex flex-1 items-center justify-center bg-surface">
        <LoadingState label={t("history.loading")} />
      </div>
    );
  if (history.isError)
    return (
      <div className="flex flex-1 items-center justify-center bg-surface p-4">
        <ErrorState
          error={normalizeApiError(history.error)}
          onRetry={() => void history.refetch()}
        />
      </div>
    );

  return (
    <div className="flex min-h-0 flex-1 flex-col bg-surface">
      {items.length === 0 ? (
        <div className="grid flex-1 place-content-center place-items-center gap-2 p-8 text-center">
          <DolphinMascot size={56} mood="sleepy" />
          <h3 className="m-0 text-sm font-semibold text-ink">
            {t("history.emptyTitle")}
          </h3>
          <p className="m-0 max-w-[260px] text-xs leading-relaxed text-ink-muted">
            {t("history.emptyDescription")}
          </p>
        </div>
      ) : (
        <ul className="m-0 flex-1 list-none space-y-1.5 overflow-y-auto overscroll-contain p-3">
          {items.map((item) => {
            const isCompleted = item.status === "Completed";
            const isActive = item.id === currentId;
            return (
              <li
                key={item.id}
                className={cn(
                  "flex items-center gap-1 rounded-xl border pr-2 transition-colors",
                  isActive
                    ? "border-brand-300 bg-brand-50/60"
                    : "border-line bg-surface hover:bg-surface-hover/60",
                )}
              >
                <button
                  type="button"
                  onClick={() => onOpen(item.id)}
                  aria-current={isActive ? "true" : undefined}
                  className="flex min-w-0 flex-1 cursor-pointer items-start gap-3 rounded-l-xl px-3 py-2.5 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-brand-600"
                >
                  <span
                    aria-hidden="true"
                    className={cn(
                      "mt-0.5 grid size-8 shrink-0 place-items-center rounded-lg",
                      isCompleted
                        ? "bg-emerald-500/15 text-emerald-700"
                        : "bg-brand-50 text-brand-700",
                    )}
                  >
                    {isCompleted ? (
                      <CheckCircle2 size={15} />
                    ) : (
                      <FileEdit size={15} />
                    )}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-semibold text-ink">
                      {item.title ?? t("history.untitled")}
                    </span>
                    <span className="mt-1 flex flex-wrap items-center gap-1.5 text-xs tabular-nums text-ink-muted">
                      <Badge tone={isCompleted ? "success" : "info"}>
                        {t(
                          isCompleted
                            ? "history.completed"
                            : "history.drafting",
                        )}
                      </Badge>
                      <span>{formatDateTime(item.lastMessageAt)}</span>
                    </span>
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setDeleteError(null);
                    setToDelete(item);
                  }}
                  aria-label={t("history.delete", {
                    title: item.title ?? t("history.untitled"),
                  })}
                  title={t("history.deleteShort")}
                  className="grid size-8 shrink-0 cursor-pointer place-items-center rounded-lg text-ink-subtle transition-colors hover:bg-rose-500/10 hover:text-rose-600 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-600"
                >
                  <Trash2 size={15} aria-hidden="true" />
                </button>
              </li>
            );
          })}
        </ul>
      )}
      <Pagination
        page={page}
        totalPages={totalPages}
        totalCount={history.data?.totalCount}
        pageSize={PAGE_SIZE}
        onChange={setPage}
        disabled={history.isFetching}
        hideOnSinglePage
        className="border-t border-line bg-surface px-3 py-2"
      />
      <ConfirmDialog
        open={toDelete !== null}
        title={t("history.deleteTitle")}
        description={t("history.deleteConfirm")}
        helpText=""
        confirmLabel={t("history.deleteAction")}
        busy={deleting}
        error={deleteError}
        onCancel={() => setToDelete(null)}
        onConfirm={() => void confirmDelete()}
      />
    </div>
  );
}
