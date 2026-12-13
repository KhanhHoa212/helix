import { useState } from "react";
import { Link } from "react-router-dom";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { ArrowRight } from "lucide-react";
import { Badge, Modal } from "@/components/ui";
import { ErrorState, SkeletonState } from "@/components/common/AsyncStates";
import Pagination from "@/components/common/Pagination";
import { DEFAULT_PAGE_SIZE } from "@/shared/constants/pagination";
import { formatDateTime } from "@/shared/utils/date";
import { useTranslation } from "@/shared/i18n";
import { selfStudyApi } from "../api/selfStudyApi";
import { historySessionPath } from "../historyLinks";
import { SELF_STUDY_SKILL_ICONS } from "./PracticeStage";

function scoreTone(
  correctCount: number,
  answeredCount: number,
): "success" | "warning" | "danger" | "neutral" {
  if (answeredCount <= 0) return "neutral";
  const ratio = correctCount / answeredCount;
  if (ratio >= 0.8) return "success";
  if (ratio >= 0.5) return "warning";
  return "danger";
}

/**
 * The student's past self-study sets, in a drawer on the Learning Hub. Nothing is loaded until it opens. A row opens the set's
 * result, and going back from it opens the drawer again.
 */
export function SelfStudyHistoryDrawer({
  open,
  onClose,
}: {
  open: boolean;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const [page, setPage] = useState(1);
  // Opened again, the drawer starts on the newest sets.
  const close = () => {
    setPage(1);
    onClose();
  };
  const history = useQuery({
    queryKey: ["self-study", "history", page, DEFAULT_PAGE_SIZE],
    queryFn: () => selfStudyApi.getHistory(page, DEFAULT_PAGE_SIZE),
    enabled: open,
    placeholderData: keepPreviousData,
  });

  return (
    <Modal
      open={open}
      onClose={close}
      title={t("selfStudy:historyTitle")}
      presentation="drawer"
    >
      <div data-self-study-history className="space-y-3">
        {history.isPending ? (
          <SkeletonState rows={5} />
        ) : !history.data ? (
          <ErrorState
            error={history.error}
            onRetry={() => void history.refetch()}
          />
        ) : history.data.items.length === 0 ? (
          <p className="py-6 text-center text-sm text-ink-muted">
            {t("selfStudy:historyEmpty")}
          </p>
        ) : (
          <>
            <ul className="divide-y divide-line">
              {history.data.items.map((entry) => {
                const SkillIcon = SELF_STUDY_SKILL_ICONS[entry.skill];
                return (
                  <li key={entry.id}>
                    <Link
                      to={historySessionPath(entry.id)}
                      data-history-session={entry.id}
                      className="group flex items-center justify-between gap-3 rounded-xl px-2 py-2.5 transition-colors hover:bg-surface-muted/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    >
                      <span className="flex min-w-0 items-center gap-2.5">
                        <span className="grid size-8 shrink-0 place-items-center rounded-lg bg-surface-muted text-ink-muted">
                          <SkillIcon size={15} aria-hidden />
                        </span>
                        <span className="min-w-0">
                          <span className="block truncate text-sm font-semibold text-ink">
                            {t(`selfStudy:skills.${entry.skill}`)}
                          </span>
                          <span className="block text-xs tabular-nums text-ink-muted">
                            {formatDateTime(entry.endedAt)}
                          </span>
                        </span>
                      </span>
                      <span className="flex shrink-0 items-center gap-2">
                        <Badge
                          tone={scoreTone(
                            entry.correctCount,
                            entry.answeredCount,
                          )}
                        >
                          {t("selfStudy:historyScore", {
                            correct: entry.correctCount,
                            answered: entry.answeredCount,
                          })}
                        </Badge>
                        <ArrowRight
                          size={14}
                          className="text-ink-subtle transition-transform group-hover:translate-x-0.5"
                          aria-hidden
                        />
                      </span>
                    </Link>
                  </li>
                );
              })}
            </ul>
            <Pagination
              page={page}
              totalPages={history.data.totalPages}
              totalCount={history.data.totalCount}
              pageSize={DEFAULT_PAGE_SIZE}
              onChange={setPage}
              disabled={history.isPlaceholderData}
            />
          </>
        )}
      </div>
    </Modal>
  );
}
