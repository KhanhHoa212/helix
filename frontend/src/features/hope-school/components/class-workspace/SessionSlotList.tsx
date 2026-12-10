import { Fragment, useState } from "react";
import { Ban, Check, ChevronLeft, ChevronRight } from "lucide-react";
import { translate as tr } from "@/shared/i18n/config";
import { cn } from "@/shared/utils/cn";
import type { HopeSessionSlot } from "../../types";
import { slotPhase, type SlotPhase } from "./slots";

const PAGE_SIZE = 10;

type Filter = "all" | "past" | "upcoming";

function matchesFilter(phase: SlotPhase, filter: Filter) {
  if (filter === "all") return true;
  const past = phase === "ended" || phase === "cancelled";
  return filter === "past" ? past : !past;
}

function formatShortDayMonth(dateStr: string): string {
  const parts = dateStr.split("-");
  return parts.length === 3 ? `${parts[2]}/${parts[1]}` : dateStr;
}

function formatMonthYear(dateStr: string): string {
  const parts = dateStr.split("-");
  return parts.length === 3 ? `${parts[1]}/${parts[0]}` : dateStr;
}

function formatSlotStart(startTime?: string): string {
  return startTime ? startTime.slice(0, 5) : "";
}

/**
 * Left rail of the class workspace (1:1 parity with Mentor's ClassMasterPanel and
 * Coordinator's ClassSessionsTab rail): progress, All / Past / Upcoming filter,
 * lessons grouped by month, 10 per page.
 */
export default function SessionSlotList({
  sessions,
  selectedId,
  now,
  open,
  onToggle,
  onSelect,
  onPreview,
}: {
  sessions: HopeSessionSlot[];
  selectedId: number | undefined;
  now: number;
  open: boolean;
  onToggle: (open: boolean) => void;
  onSelect: (sessionId: number) => void;
  onPreview: (sessionId: number) => void;
}) {
  const [filter, setFilter] = useState<Filter>("all");
  const [page, setPage] = useState(1);
  const [alignedKey, setAlignedKey] = useState("");

  const phaseOf = (s: HopeSessionSlot) => slotPhase(s, now);
  const counted = sessions.filter((s) => phaseOf(s) !== "cancelled");
  const ended = counted.filter((s) => phaseOf(s) === "ended").length;
  const progress = Math.round((ended / Math.max(1, counted.length)) * 100);

  // A lesson reached by a link or the prev/next buttons must stay visible: drop a filter that
  // hides it, then show the page that holds it.
  const selected = sessions.find((s) => s.sessionId === selectedId);
  if (selected && !matchesFilter(phaseOf(selected), filter)) setFilter("all");
  const visible = sessions.filter((s) => matchesFilter(phaseOf(s), filter));
  const totalPages = Math.max(1, Math.ceil(visible.length / PAGE_SIZE));
  const selectedIndex = visible.findIndex((s) => s.sessionId === selectedId);
  const key = `${selectedId}:${filter}:${selectedIndex}`;
  if (selectedIndex >= 0 && alignedKey !== key) {
    setAlignedKey(key);
    setPage(Math.floor(selectedIndex / PAGE_SIZE) + 1);
  }
  const current = Math.min(page, totalPages);
  const items = visible.slice((current - 1) * PAGE_SIZE, current * PAGE_SIZE);

  if (!open) return null;

  return (
    <aside
      id="session-slots"
      aria-label={tr("hopeRep:slotsTitle")}
      className="flex w-full shrink-0 flex-col self-start rounded-2xl border border-line bg-surface min-[900px]:w-64"
    >
      <div className="flex shrink-0 items-center justify-between gap-2 px-4 pb-2 pt-4">
        <h2 className="m-0 text-sm font-bold text-ink">
          {tr("hopeRep:slotsTitle")}
        </h2>
        <div className="flex items-center gap-2">
          <span className="text-xs font-semibold tabular-nums text-ink-muted">
            {ended}/{counted.length}
          </span>
          <button
            type="button"
            onClick={() => onToggle(false)}
            className="inline-flex size-7 items-center justify-center rounded-lg text-ink-muted transition-colors hover:bg-surface-hover hover:text-ink"
            title={tr("hopeRep:collapseSlots")}
            aria-label={tr("hopeRep:collapseSlots")}
          >
            <ChevronLeft className="size-4" />
          </button>
        </div>
      </div>
      <div className="space-y-3 px-4 pb-3">
        <div
          role="progressbar"
          aria-label={tr("hopeRep:classProgress")}
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={progress}
          className="h-1.5 overflow-hidden rounded-full bg-surface-muted"
        >
          {/* Width is the share of lessons ended, a runtime value. */}
          <div
            className="h-full rounded-full bg-brand-600 transition-all duration-300"
            style={{ width: `${progress}%` }}
          />
        </div>
        <div
          role="group"
          aria-label={tr("hopeRep:slotFilterLabel")}
          className="grid grid-cols-3 gap-0.5 rounded-xl bg-surface-muted p-1"
        >
          {(
            [
              ["all", "hopeRep:slotFilterAll"],
              ["past", "hopeRep:slotFilterPast"],
              ["upcoming", "hopeRep:slotFilterUpcoming"],
            ] as const
          ).map(([value, label]) => (
            <button
              key={value}
              type="button"
              aria-pressed={filter === value}
              onClick={() => {
                setFilter(value);
                setPage(1);
              }}
              className={cn(
                "min-h-8 rounded-lg px-1.5 text-xs transition-colors",
                filter === value
                  ? "bg-surface font-semibold text-ink shadow-xs"
                  : "font-medium text-ink-muted hover:text-ink",
              )}
            >
              {tr(label)}
            </button>
          ))}
        </div>
      </div>
      <div className="space-y-1 px-2.5 pb-4">
        {items.length === 0 ? (
          <p className="p-4 text-center text-sm text-ink-muted">
            {sessions.length === 0
              ? tr("hopeRep:noLessonsYet")
              : tr("hopeRep:noSlotsMatch")}
          </p>
        ) : (
          items.map((s, index) => {
            const month = s.date.slice(0, 7);
            const startsMonth =
              index === 0 || items[index - 1].date.slice(0, 7) !== month;
            const phase = phaseOf(s);
            const isSelected = s.sessionId === selectedId;
            const lessonLabel = tr("hopeRep:lessonNumber", {
              number: s.number,
            });
            return (
              <Fragment key={s.sessionId}>
                {startsMonth ? (
                  <h3 className="m-0 px-2 pb-1 pt-2.5 text-xs font-semibold tabular-nums text-ink-subtle">
                    {formatMonthYear(s.date)}
                  </h3>
                ) : null}
                <button
                  type="button"
                  data-session-id={s.sessionId}
                  aria-current={isSelected ? "true" : undefined}
                  title={s.title ?? lessonLabel}
                  onClick={() => onSelect(s.sessionId)}
                  onMouseEnter={() => onPreview(s.sessionId)}
                  onFocus={() => onPreview(s.sessionId)}
                  className={cn(
                    "relative flex min-h-12 w-full items-center gap-3 rounded-xl border px-3 py-2 text-left transition-colors",
                    isSelected
                      ? "border-line-dark bg-surface-muted/80 text-ink before:absolute before:bottom-2.5 before:left-1 before:top-2.5 before:w-1 before:rounded-full before:bg-brand-600"
                      : "border-transparent text-ink-muted hover:bg-surface-hover/70 hover:text-ink",
                  )}
                >
                  <span
                    className={cn(
                      "grid size-7 shrink-0 place-items-center rounded-full text-xs font-semibold tabular-nums",
                      phase === "ended"
                        ? "bg-emerald-600 text-white"
                        : phase === "cancelled"
                          ? "bg-rose-500/15 text-rose-600"
                          : isSelected
                            ? "border-2 border-ink bg-surface font-bold text-ink"
                            : "border border-line-dark bg-surface text-ink-muted",
                    )}
                  >
                    {phase === "ended" ? (
                      <Check
                        className="size-3.5"
                        strokeWidth={2.5}
                        aria-hidden
                      />
                    ) : phase === "cancelled" ? (
                      <Ban className="size-3.5" aria-hidden />
                    ) : (
                      s.number
                    )}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span
                      className={cn(
                        "block truncate text-sm leading-tight",
                        isSelected
                          ? "font-bold text-ink"
                          : "font-semibold text-ink",
                        phase === "cancelled" &&
                          "font-medium text-ink-muted line-through opacity-70",
                      )}
                    >
                      {lessonLabel}
                    </span>
                    <span className="mt-0.5 block truncate text-xs leading-tight tabular-nums text-ink-muted">
                      {phase === "cancelled"
                        ? `${formatShortDayMonth(s.date)} · ${tr("hopeRep:sessionStatusCancelled")}`
                        : `${formatShortDayMonth(s.date)} · ${formatSlotStart(s.startTime)}`}
                    </span>
                  </span>
                </button>
              </Fragment>
            );
          })
        )}
      </div>
      {totalPages > 1 ? (
        <nav
          aria-label={tr("hopeRep:slotPages")}
          className="flex shrink-0 items-center justify-between gap-2 border-t border-line px-3.5 py-2.5 text-xs text-ink-muted"
        >
          <button
            type="button"
            disabled={current <= 1}
            onClick={() => setPage(current - 1)}
            className="inline-flex size-8 items-center justify-center rounded-xl border border-line bg-surface transition-colors hover:bg-surface-hover disabled:cursor-not-allowed disabled:opacity-40"
            aria-label={tr("hopeRep:previousPage")}
          >
            <ChevronLeft className="size-4" />
          </button>
          <span className="tabular-nums">
            {tr("hopeRep:pageOfTotal", { page: current, total: totalPages })}
          </span>
          <button
            type="button"
            disabled={current >= totalPages}
            onClick={() => setPage(current + 1)}
            className="inline-flex size-8 items-center justify-center rounded-xl border border-line bg-surface transition-colors hover:bg-surface-hover disabled:cursor-not-allowed disabled:opacity-40"
            aria-label={tr("hopeRep:nextPage")}
          >
            <ChevronRight className="size-4" />
          </button>
        </nav>
      ) : null}
    </aside>
  );
}
