import { useEffect, useState } from "react";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { Link, useNavigate } from "react-router-dom";
import {
  BookOpen,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  Flame,
  Play,
  Star,
  Volume2,
  XCircle,
} from "lucide-react";
import { useTranslation } from "@/shared/i18n";
import { Button, buttonClassName } from "@/components/ui";
import Pagination from "@/components/common/Pagination";
import {
  EmptyState,
  ErrorState,
  LoadingState,
} from "@/components/common/AsyncStates";
import { useAiSpeech } from "@/features/student/ai-practice/hooks/useAiSpeech";
import { dictationPracticeApi } from "../api/dictationPracticeApi";
import type { DictationAttemptHistoryItem, DictationGameMode } from "../types";
import { gameSfx } from "../utils/gameSfx";

const RANK_BADGE: Record<string, string> = {
  S: "bg-amber-500 text-white",
  A: "bg-brand-600 text-white",
  B: "bg-sky-600 text-white",
  C: "bg-slate-600 text-white",
};

function formatDuration(seconds: number): string {
  const mins = Math.floor(seconds / 60);
  const secs = seconds % 60;
  return mins > 0 ? `${mins}m ${secs}s` : `${secs}s`;
}

function formatRunDate(iso: string, lang: string): string {
  try {
    return new Intl.DateTimeFormat(lang === "vi" ? "vi-VN" : "en-US", {
      timeZone: "Asia/Ho_Chi_Minh",
      day: "2-digit",
      month: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
    }).format(new Date(iso));
  } catch {
    return iso;
  }
}

function HistoryRunCard({
  run,
  lang,
  onReplay,
}: {
  run: DictationAttemptHistoryItem;
  lang: string;
  onReplay: (run: DictationAttemptHistoryItem) => void;
}) {
  const { t } = useTranslation();
  const { speak, stop } = useAiSpeech();
  const [expanded, setExpanded] = useState(false);
  const [wrongOnly, setWrongOnly] = useState(false);

  useEffect(() => () => stop(), [stop]);

  const wordList = run.itemResults ?? [];
  const wrongCount = wordList.filter((w) => !w.isCorrect).length;
  const visibleWords = wrongOnly
    ? wordList.filter((w) => !w.isCorrect)
    : wordList;

  const modeLabel =
    run.gameMode === "MeaningRecall"
      ? t("dictation.lobby.historyFilterMeaning")
      : t("dictation.lobby.historyFilterListen");

  return (
    <article className="rounded-[22px] border border-[var(--blue-100)] bg-white p-4 shadow-[0_1px_2px_rgb(8,46,79,0.04),0_10px_30px_rgb(8,46,79,0.05)]">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-start gap-3 min-w-0">
          <span
            className={`grid h-10 w-10 shrink-0 place-items-center rounded-xl text-sm font-black shadow-2xs ${
              RANK_BADGE[run.rankGrade] ?? RANK_BADGE.C
            }`}
          >
            {run.rankGrade}
          </span>
          <div className="min-w-0 space-y-1">
            <div className="flex flex-wrap items-center gap-1.5">
              <h3 className="m-0 truncate text-sm font-bold text-[var(--blue-950)]">
                {run.deckTitle}
              </h3>
              <span className="rounded-md border border-[var(--blue-200)] bg-[var(--blue-50)] px-1.5 py-0.5 text-[10px] font-bold text-brand-700">
                {run.cefrLevel}
              </span>
              <span className="rounded-md bg-slate-100 px-2 py-0.5 text-[10px] font-semibold text-slate-700">
                {modeLabel}
              </span>
            </div>
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-ink-muted">
              <span className="font-semibold text-slate-700 tabular-nums">
                {t("dictation.lobby.historyAccuracy", {
                  correct: run.correctItems,
                  total: run.totalItems,
                  percent: run.accuracyPercent,
                })}
              </span>
              <span className="inline-flex items-center gap-1 tabular-nums">
                <Star className="size-3.5 fill-amber-400 text-amber-500" />
                {run.starsEarned}/3
              </span>
              <span className="inline-flex items-center gap-1 tabular-nums">
                <Flame className="size-3.5 text-orange-500" />
                {run.maxCombo}x
              </span>
              <span className="font-semibold text-brand-700 tabular-nums">
                +{run.scoreXp} XP
              </span>
              <span className="inline-flex items-center gap-1 tabular-nums">
                <Clock className="size-3.5 text-slate-400" />
                {formatDuration(run.durationSeconds)} ·{" "}
                {formatRunDate(run.completedAt, lang)}
              </span>
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {wordList.length > 0 && (
            <button
              type="button"
              onClick={() => setExpanded((v) => !v)}
              className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--blue-100)] bg-[var(--blue-50)]/60 px-3 py-1.5 text-xs font-bold text-brand-800 transition-colors hover:bg-[var(--blue-100)] cursor-pointer"
            >
              {expanded ? (
                <>
                  <ChevronUp size={14} />
                  {t("dictation.lobby.historyHideWords")}
                </>
              ) : (
                <>
                  <ChevronDown size={14} />
                  {t("dictation.lobby.historyViewWords", {
                    count: wordList.length,
                  })}
                </>
              )}
            </button>
          )}
          <Button
            size="sm"
            variant="outline"
            icon={Play}
            onClick={() => onReplay(run)}
            className="bg-white"
          >
            {t("dictation.lobby.historyReplay")}
          </Button>
        </div>
      </div>

      {expanded && wordList.length > 0 && (
        <div className="mt-3 border-t border-[var(--blue-100)] pt-3 space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={() => setWrongOnly(false)}
                className={`rounded-lg px-2.5 py-1 text-xs font-bold transition-colors cursor-pointer ${
                  !wrongOnly
                    ? "bg-brand-600 text-white"
                    : "bg-slate-100 text-slate-600 hover:bg-slate-200"
                }`}
              >
                {t("dictation.lobby.historyAllWords", {
                  count: wordList.length,
                })}
              </button>
              {wrongCount > 0 && (
                <button
                  type="button"
                  onClick={() => setWrongOnly(true)}
                  className={`rounded-lg px-2.5 py-1 text-xs font-bold transition-colors cursor-pointer ${
                    wrongOnly
                      ? "bg-rose-600 text-white"
                      : "bg-rose-50 text-rose-700 hover:bg-rose-100"
                  }`}
                >
                  {t("dictation.lobby.historyWrongOnly", { count: wrongCount })}
                </button>
              )}
            </div>
            <span className="text-[11px] text-ink-muted">
              {t("dictation.victory.reviewHint")}
            </span>
          </div>

          <ul className="grid gap-2 sm:grid-cols-2">
            {visibleWords.map((w, idx) => (
              <li
                key={`${w.itemId}-${idx}`}
                className={`flex items-start justify-between gap-2 rounded-xl border px-3 py-2 ${
                  w.isCorrect
                    ? "border-emerald-200/80 bg-emerald-50/40"
                    : "border-rose-200 bg-rose-50/60"
                }`}
              >
                <div className="flex items-start gap-2 min-w-0">
                  {w.isCorrect ? (
                    <CheckCircle2
                      size={15}
                      className="mt-0.5 shrink-0 text-emerald-600"
                    />
                  ) : (
                    <XCircle
                      size={15}
                      className="mt-0.5 shrink-0 text-rose-500"
                    />
                  )}
                  <div className="min-w-0">
                    <p className="m-0 text-xs font-bold text-slate-900 break-words">
                      {w.expectedText}
                    </p>
                    <p className="m-0 text-[11px] text-sky-800">
                      {w.vietnameseMeaning}
                    </p>
                    {!w.isCorrect && (
                      <p className="m-0 text-[11px] font-semibold text-rose-600">
                        {t("dictation.victory.yourAnswerLabel")}{" "}
                        {w.submittedText || "—"}
                      </p>
                    )}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => void speak(w.expectedText)}
                  aria-label={t("dictation.arena.listenAgain")}
                  className="grid h-7 w-7 shrink-0 place-items-center rounded-lg border border-slate-200 bg-white text-slate-600 hover:bg-brand-50 hover:text-brand-700 cursor-pointer"
                >
                  <Volume2 size={13} />
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
    </article>
  );
}

export function DictationHistorySection({
  onSwitchToDecks,
}: {
  onSwitchToDecks: () => void;
}) {
  const { t, i18n } = useTranslation();
  const navigate = useNavigate();
  const [pageNumber, setPageNumber] = useState(1);
  const [pageSize, setPageSize] = useState(10);
  const [modeFilter, setModeFilter] = useState<"" | DictationGameMode>("");

  const historyQuery = useQuery({
    queryKey: ["dictation-history", pageNumber, pageSize, modeFilter],
    queryFn: ({ signal }) =>
      dictationPracticeApi.getHistory(
        {
          pageNumber,
          pageSize,
          gameMode: modeFilter || undefined,
        },
        { signal },
      ),
    placeholderData: keepPreviousData,
    staleTime: 30_000,
  });

  const handleModeChange = (next: "" | DictationGameMode) => {
    setModeFilter(next);
    setPageNumber(1);
  };

  const handleReplay = (run: DictationAttemptHistoryItem) => {
    gameSfx.warmup();
    const shooter = run.gameMode === "MeaningRecall" ? "meaning" : "sound";
    navigate(`/student/ai/dictation/${run.deckId}?shooter=${shooter}`);
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-col gap-3 rounded-[22px] border border-[var(--blue-100)] bg-white p-4 shadow-[0_1px_2px_rgb(8,46,79,0.04),0_10px_30px_rgb(8,46,79,0.05)] sm:flex-row sm:items-center sm:justify-between">
        <div className="flex flex-wrap items-center gap-1.5">
          {(
            [
              { value: "", label: t("dictation.lobby.historyFilterAll") },
              {
                value: "ListenAndType",
                label: t("dictation.lobby.historyFilterListen"),
              },
              {
                value: "MeaningRecall",
                label: t("dictation.lobby.historyFilterMeaning"),
              },
            ] as const
          ).map((opt) => (
            <button
              key={opt.value || "all"}
              type="button"
              onClick={() => handleModeChange(opt.value)}
              className={`rounded-xl px-3 py-1.5 text-xs font-bold transition-colors cursor-pointer ${
                modeFilter === opt.value
                  ? "bg-brand-600 text-white shadow-2xs"
                  : "bg-slate-100 text-slate-600 hover:bg-slate-200"
              }`}
            >
              {opt.label}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-2 text-xs text-ink-muted">
          <span>{t("dictation.lobby.historyNotebookHint")}</span>
          <Link
            to="/student/vocab/notebook"
            className={buttonClassName({
              variant: "outline",
              size: "sm",
              className: "bg-white",
            })}
          >
            <BookOpen className="size-3.5" aria-hidden />
            {t("dictation.lobby.historyNotebookCta")}
          </Link>
        </div>
      </div>

      {historyQuery.isLoading ? (
        <LoadingState label={t("dictation.arena.loadingStage")} />
      ) : historyQuery.isError ? (
        <ErrorState
          error={
            historyQuery.error as { message?: string; code?: string } | null
          }
          onRetry={() => void historyQuery.refetch()}
        />
      ) : !historyQuery.data || historyQuery.data.items.length === 0 ? (
        <EmptyState
          title={t("dictation.lobby.historyEmptyTitle")}
          description={t("dictation.lobby.historyEmptyDesc")}
          action={
            <Button onClick={onSwitchToDecks}>
              {t("dictation.lobby.tabMap")}
            </Button>
          }
        />
      ) : (
        <div className="space-y-3">
          {historyQuery.data.items.map((run) => (
            <HistoryRunCard
              key={run.id}
              run={run}
              lang={i18n.language}
              onReplay={handleReplay}
            />
          ))}

          <Pagination
            page={historyQuery.data.pageNumber}
            totalPages={historyQuery.data.totalPages}
            totalCount={historyQuery.data.totalCount}
            pageSize={pageSize}
            onChange={setPageNumber}
            onPageSizeChange={(next) => {
              setPageSize(next);
              setPageNumber(1);
            }}
          />
        </div>
      )}
    </div>
  );
}
