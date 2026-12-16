import { useState } from "react";
import { useInfiniteQuery, useQuery } from "@tanstack/react-query";
import { ChevronDown, ChevronLeft, ChevronRight, Info, X } from "lucide-react";
import { Button, Modal } from "@/components/ui";
import { cn } from "@/shared/utils/cn";
import { useTranslation } from "@/shared/i18n";
import { formatNumber, formatPercentageValue } from "@/shared/i18n/formatting";
import { formatDateTime } from "@/shared/utils/date";
import { PlacementResultDetails } from "@/features/assessments/components/PlacementResultDetails";
import {
  adaptivePlacementApi,
  isEstimatorAlgorithm,
  type AdaptiveResult,
} from "@/features/assessments/api/adaptivePlacementApi";
import {
  CoordinatorSelectDropdown,
  type DropdownOption,
} from "@/features/coordinator/components/CoordinatorSelectDropdown";
import type { PlacementOverviewRow } from "../types";
import type { CatalogSkillCode } from "../types/catalog";
import { catalogSkillIcon } from "./SkillBadge";
import { CEFR_ORDER, cefrBadgeClass } from "./placementCefr";

// Mirrors PlacementEstimatorSettings.FinalSd: above this a v3 skill level is still a guess.
const UNCERTAIN_SD = 0.8;
const SKILL_TONE: Record<string, string> = {
  Grammar: "bg-brand-600 text-white",
  Vocabulary: "bg-orange-500 text-white",
  Reading: "bg-teal-600 text-white",
  Listening: "bg-amber-500 text-white",
};

function initials(name: string) {
  const parts = name.trim().split(/\s+/);
  const first = parts[0]?.[0] ?? "";
  const last = parts.length > 1 ? (parts.at(-1)?.[0] ?? "") : "";
  return (first + last).toUpperCase();
}

export interface PlacementResultDrawerProps {
  row: PlacementOverviewRow | null;
  programId: number | undefined;
  statusText: (row: PlacementOverviewRow) => string;
  onClose: () => void;
  onPrev?: () => void;
  onNext?: () => void;
}

export function PlacementResultDrawer({
  row,
  programId,
  statusText,
  onClose,
  onPrev,
  onNext,
}: PlacementResultDrawerProps) {
  const { t } = useTranslation();
  return (
    <Modal
      open={row !== null}
      onClose={onClose}
      title={row?.fullName ?? ""}
      presentation="drawer"
      hideHeader
      dialogClassName="max-w-[560px]"
      contentClassName="p-0"
    >
      {row && (
        <>
          <div className="sticky top-0 z-[2] flex items-center gap-3 border-b border-line/80 bg-surface px-5 py-3.5">
            <span
              aria-hidden="true"
              className="grid size-10 shrink-0 place-items-center rounded-full bg-brand-50 text-sm font-bold text-brand-700"
            >
              {initials(row.fullName)}
            </span>
            <div className="min-w-0 flex-1">
              <p className="truncate text-base font-bold leading-tight text-ink">
                {row.fullName}
              </p>
              <p className="truncate text-xs text-ink-muted">{row.email}</p>
            </div>
            <div className="flex shrink-0 items-center gap-1">
              <IconButton
                label={t("assessments:resultsView.prevStudent")}
                disabled={!onPrev}
                onClick={onPrev}
              >
                <ChevronLeft className="size-4" />
              </IconButton>
              <IconButton
                label={t("assessments:resultsView.nextStudent")}
                disabled={!onNext}
                onClick={onNext}
              >
                <ChevronRight className="size-4" />
              </IconButton>
              <IconButton
                label={t("common:actions.closeDialog")}
                onClick={onClose}
              >
                <X className="size-4" />
              </IconButton>
            </div>
          </div>
          <div className="px-5 py-5">
            {row.hasResult && row.attemptId !== null ? (
              <ResultBody key={row.studentId} row={row} programId={programId} />
            ) : (
              <div className="rounded-xl border border-line bg-surface-muted/50 p-5">
                <p className="font-semibold text-ink">{statusText(row)}</p>
                <p className="mt-1 text-sm text-ink-muted">
                  {t(
                    row.status === "NotStarted"
                      ? "assessments:resultsView.optionalHelp"
                      : "assessments:resultsView.waitingHelp",
                  )}
                </p>
                {row.startedAt && (
                  <p className="mt-2 text-xs text-ink-subtle">
                    {t("assessments:resultsView.startedAt")}:{" "}
                    {formatDateTime(row.startedAt)}
                  </p>
                )}
              </div>
            )}
          </div>
        </>
      )}
    </Modal>
  );
}

function IconButton({
  label,
  disabled,
  onClick,
  children,
}: {
  label: string;
  disabled?: boolean;
  onClick?: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      disabled={disabled}
      onClick={onClick}
      className="grid size-9 place-items-center rounded-xl text-ink-muted transition-colors hover:bg-surface-hover hover:text-ink disabled:opacity-30"
    >
      {children}
    </button>
  );
}

function ResultBody({
  row,
  programId,
}: {
  row: PlacementOverviewRow;
  programId: number | undefined;
}) {
  const { t } = useTranslation();
  const [attemptId, setAttemptId] = useState<number>(row.attemptId!);
  const history = useInfiniteQuery({
    queryKey: ["coord-placement-history", row.studentId, programId ?? "All"],
    initialPageParam: 1,
    queryFn: ({ pageParam }) =>
      adaptivePlacementApi.history(row.studentId, programId, pageParam),
    getNextPageParam: (last) =>
      last.hasNextPage ? last.pageNumber + 1 : undefined,
  });
  const detail = useQuery({
    queryKey: ["coord-adaptive-result", attemptId],
    queryFn: () => adaptivePlacementApi.result(attemptId),
  });
  const items = history.data?.pages.flatMap((page) => page.items) ?? [];
  const attemptOptions: DropdownOption<number>[] = items.map((item) => ({
    value: item.attemptId,
    label: `${formatDateTime(item.testedAt)} · ${
      item.estimatedCefr ?? t("assessments:adaptive.notEnoughEvidence")
    }`,
  }));

  return (
    <div className="space-y-5">
      {(items.length > 1 || history.hasNextPage) && (
        <div className="flex items-center gap-2">
          <CoordinatorSelectDropdown<number>
            ariaLabel={t("assessments:resultsView.attempt")}
            value={attemptId}
            onChange={setAttemptId}
            options={attemptOptions}
            size="sm"
            className="min-w-0 flex-1"
            matchTriggerWidth
          />
          {history.hasNextPage && (
            <Button
              variant="outline"
              size="sm"
              isLoading={history.isFetchingNextPage}
              onClick={() => void history.fetchNextPage()}
            >
              {t("assessments:adaptive.moreHistory")}
            </Button>
          )}
        </div>
      )}
      {history.isError && (
        <p role="alert" className="text-xs text-rose-700">
          {t("assessments:resultsView.historyError")}
        </p>
      )}
      {detail.data ? (
        <ResultSummary result={detail.data} row={row} />
      ) : detail.isError ? (
        <div
          role="alert"
          className="flex items-center justify-between gap-3 rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-800"
        >
          <span>{t("assessments:resultsDetailFailed")}</span>
          <Button
            variant="outline"
            size="sm"
            onClick={() => void detail.refetch()}
          >
            {t("common:actions.retry")}
          </Button>
        </div>
      ) : (
        <div
          className="space-y-3"
          role="status"
          aria-label={t("assessments:adaptive.loading")}
        >
          <div className="h-20 rounded-2xl assessments-shimmer" />
          <div className="h-40 rounded-2xl assessments-shimmer" />
        </div>
      )}
    </div>
  );
}

function ResultSummary({
  result,
  row,
}: {
  result: AdaptiveResult;
  row: PlacementOverviewRow;
}) {
  const { t } = useTranslation();
  const estimator = isEstimatorAlgorithm(result.methodVersion);
  const [showLevels, setShowLevels] = useState(false);
  const [showFeedback, setShowFeedback] = useState(false);
  const level =
    result.attemptId === row.attemptId
      ? (row.currentCefr ?? result.estimatedCefr)
      : result.estimatedCefr;
  const percent =
    result.earned !== null && result.maximum
      ? (100 * result.earned) / result.maximum
      : null;
  const levels = CEFR_ORDER.filter((code) =>
    result.skills.some((skill) =>
      skill.bands.some((band) => band.level === code && band.maximum > 0),
    ),
  );

  return (
    <div className="space-y-5" data-adaptive-result={result.attemptId}>
      {/* The level is the headline; the raw score sits beside it, smaller. */}
      <div className="flex items-center gap-4">
        <div
          className={cn(
            "grid size-16 shrink-0 place-items-center rounded-2xl border text-xl font-bold",
            level
              ? cefrBadgeClass(level)
              : "border-line bg-surface-muted text-ink-muted",
          )}
        >
          {level ?? "—"}
        </div>
        <div className="min-w-0 flex-1">
          <p className="flex items-baseline gap-2 tabular-nums">
            <span className="text-2xl font-bold text-ink">
              {percent !== null ? formatPercentageValue(percent) : "—"}
            </span>
            {result.earned !== null && result.maximum !== null && (
              <span className="text-sm text-ink-muted">
                {formatNumber(result.earned)} / {formatNumber(result.maximum)}
              </span>
            )}
            <span
              className="inline-flex text-ink-subtle"
              title={t("assessments:adaptive.scoreLimit")}
              aria-label={t("assessments:adaptive.scoreLimit")}
              role="img"
            >
              <Info className="size-3.5" />
            </span>
          </p>
          <p className="text-xs text-ink-muted">
            {formatDateTime(result.completedAt)}
          </p>
          {result.attemptId === row.attemptId &&
            row.levelHolding &&
            row.estimatedCefr && (
              <p
                data-level-holding
                className="mt-1 inline-flex items-center gap-1.5 rounded-full bg-amber-50 px-2 py-0.5 text-[11px] font-medium text-amber-800"
              >
                <span className="size-1.5 rounded-full bg-amber-500" />
                {t("assessments:adaptive.overviewHolding", {
                  latest: row.estimatedCefr,
                })}
              </p>
            )}
          {!result.estimatedCefr && (
            <p className="mt-1 text-xs text-amber-800">
              {result.notReachedLevel
                ? t("assessments:adaptive.notReachedTitle", {
                    level: result.notReachedLevel,
                  })
                : t("assessments:adaptive.notEnoughEvidence")}
            </p>
          )}
        </div>
      </div>

      <ul className="divide-y divide-line/70 rounded-2xl border border-line">
        {result.skills.map((skill) => {
          const code = skill.skillCode as CatalogSkillCode;
          const Icon = catalogSkillIcon(code);
          const pct =
            skill.maximum > 0 ? (100 * skill.earned) / skill.maximum : null;
          const uncertain =
            estimator &&
            (!skill.supportedQuestionLevel ||
              (skill.posteriorSd ?? 0) > UNCERTAIN_SD);
          return (
            <li
              key={skill.skillCode}
              className="flex items-center gap-3 px-4 py-3"
            >
              <span
                className={cn(
                  "grid size-8 shrink-0 place-items-center rounded-xl",
                  SKILL_TONE[skill.skillCode] ?? "bg-slate-500 text-white",
                )}
              >
                <Icon className="size-4" aria-hidden="true" />
              </span>
              <div className="min-w-0 flex-1">
                <div className="flex items-center justify-between gap-2">
                  <span className="truncate text-sm font-semibold text-ink">
                    {t(`assessments:adaptive.skills.${skill.skillCode}`)}
                  </span>
                  <span className="shrink-0 text-xs tabular-nums text-ink-muted">
                    {skill.maximum > 0
                      ? `${formatNumber(skill.earned)}/${formatNumber(skill.maximum)}`
                      : "—"}
                  </span>
                </div>
                <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-slate-100">
                  {pct !== null && (
                    <div
                      className={cn(
                        "h-full rounded-full",
                        pct >= 60
                          ? "bg-emerald-500"
                          : pct >= 40
                            ? "bg-brand-500"
                            : "bg-amber-500",
                      )}
                      style={{ width: `${Math.max(pct, 2)}%` }}
                    />
                  )}
                </div>
              </div>
              <span
                className={cn(
                  "w-14 shrink-0 rounded-full border px-2 py-0.5 text-center text-xs font-bold",
                  skill.supportedQuestionLevel
                    ? cefrBadgeClass(skill.supportedQuestionLevel)
                    : "border-line bg-surface-muted text-ink-subtle",
                  uncertain && "border-dashed",
                )}
                title={
                  uncertain ? t("assessments:resultsView.uncertain") : undefined
                }
              >
                {skill.supportedQuestionLevel ?? "—"}
                {uncertain && skill.supportedQuestionLevel ? "?" : ""}
              </span>
            </li>
          );
        })}
      </ul>

      {levels.length > 0 && (
        <Disclosure
          open={showLevels}
          onToggle={() => setShowLevels((v) => !v)}
          label={t("assessments:resultsView.byLevel")}
        >
          <div className="overflow-x-auto">
            <table className="w-full text-center text-xs tabular-nums">
              <thead className="text-ink-muted">
                <tr>
                  <th className="py-1.5 pr-2 text-left font-medium" />
                  {levels.map((code) => (
                    <th key={code} className="px-1 py-1.5 font-semibold">
                      {code}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {result.skills.map((skill) => (
                  <tr key={skill.skillCode} className="border-t border-line/60">
                    <td className="py-2 pr-2 text-left font-medium text-ink">
                      {t(
                        `assessments:catalog.shortSkillName.${skill.skillCode}`,
                      )}
                    </td>
                    {levels.map((code) => {
                      const band = skill.bands.find(
                        (b) => b.level === code && b.maximum > 0,
                      );
                      if (!band)
                        return (
                          <td key={code} className="px-1 py-2 text-ink-subtle">
                            ·
                          </td>
                        );
                      const share = band.earned / band.maximum;
                      return (
                        <td key={code} className="px-1 py-1.5">
                          <span
                            className={cn(
                              "inline-block min-w-10 rounded-md px-1.5 py-0.5 font-semibold",
                              share >= 0.6
                                ? "bg-emerald-50 text-emerald-800"
                                : share > 0
                                  ? "bg-amber-50 text-amber-800"
                                  : "bg-rose-50 text-rose-700",
                            )}
                          >
                            {formatNumber(band.earned)}/
                            {formatNumber(band.maximum)}
                          </span>
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Disclosure>
      )}

      <Disclosure
        open={showFeedback}
        onToggle={() => setShowFeedback((v) => !v)}
        label={t("assessments:resultsView.feedbackAndAnswers")}
      >
        {/* Mounted only when opened: opening it is what asks for the AI feedback. */}
        <div className="[&>div]:mt-0 [&>div]:border-t-0 [&>div]:pt-0 [&_li]:leading-6 [&_p]:!text-sm [&_p]:!leading-6 [&_section]:!p-4">
          <PlacementResultDetails attemptId={result.attemptId} />
        </div>
      </Disclosure>
    </div>
  );
}

function Disclosure({
  open,
  onToggle,
  label,
  children,
}: {
  open: boolean;
  onToggle: () => void;
  label: string;
  children: React.ReactNode;
}) {
  return (
    <section className="rounded-2xl border border-line">
      <button
        type="button"
        aria-expanded={open}
        onClick={onToggle}
        className="flex w-full items-center justify-between gap-3 px-4 py-3 text-left text-sm font-semibold text-ink hover:bg-surface-hover/60"
      >
        {label}
        <ChevronDown
          className={cn(
            "size-4 text-ink-muted transition-transform",
            open && "rotate-180",
          )}
        />
      </button>
      {open && <div className="border-t border-line/70 p-4">{children}</div>}
    </section>
  );
}
