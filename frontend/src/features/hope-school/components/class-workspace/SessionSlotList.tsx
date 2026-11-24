import { Fragment, useState } from "react";
import { Ban, Check, ChevronLeft, ChevronRight } from "lucide-react";
import { translate as tr } from "@/shared/i18n/config";
import { cn } from "@/shared/utils/cn";
import { formatTimeRange } from "../../reportFormat";
import type { HopeSessionSlot } from "../../types";
import {
  formatSlotDay,
  formatSlotMonth,
  slotPhase,
  type SlotPhase,
} from "./slots";

const PAGE_SIZE = 10;

type Filter = "all" | "past" | "upcoming";

function matchesFilter(phase: SlotPhase, filter: Filter) {
  if (filter === "all") return true;
  const past = phase === "ended" || phase === "cancelled";
  return filter === "past" ? past : !past;
}

/**
 * Left rail of the class workspace (same layout as the mentor's lesson slots): progress,
 * All / Past / Upcoming filter, lessons grouped by month, 10 per page. Read-only.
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
      className="flex w-full shrink-0 flex-col self-start rounded-2xl border border-line/70 bg-white min-[900px]:w-52"
    >
      <div className="flex shrink-0 items-center justify-between gap-3 px-4 pb-2 pt-3">
        <h2 className="text-sm font-semibold text-ink">
          {tr("hopeRep:slotsTitle")}
        </h2>
        <button
          type="button"
          onClick={() => onToggle(false)}
          className="inline-flex size-7 items-center justify-center rounded-lg text-ink-muted transition-colors hover:bg-brand-50 hover:text-brand-700"
          title={tr("hopeRep:collapseSlots")}
          aria-label={tr("hopeRep:collapseSlots")}
        >
          <ChevronLeft className="size-4" />
        </button>
      </div>
      <div className="px-4 pb-3">
        <div className="mb-1 flex justify-between gap-2 text-[10px] text-ink-muted">
          <span>
            {tr("hopeRep:slotsEnded", { done: ended, total: counted.length })}
          </span>
          <span>{progress}%</span>
        </div>
        <div
          role="progressbar"
          aria-label={tr("hopeRep:classProgress")}
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={progress}
          className="h-1 overflow-hidden rounded-full bg-slate-100"
        >
          {/* Width is the share of lessons ended, a runtime value. */}
          <div
            className="h-full rounded-full bg-brand-500"
            style={{ width: `${progress}%` }}
          />
        </div>
        <div
          role="group"
          aria-label={tr("hopeRep:slotFilterLabel")}
          className="mt-2 flex rounded-lg bg-slate-50 p-0.5"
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
                "min-h-8 flex-1 rounded-md px-1 text-[11px] font-medium",
                filter === value
                  ? "bg-white text-brand-800 shadow-sm"
                  : "text-ink-muted hover:text-ink",
              )}
            >
              {tr(label)}
            </button>
          ))}
        </div>
      </div>
      <div className="space-y-1 px-2 pb-4">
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
            return (
              <Fragment key={s.sessionId}>
                {startsMonth ? (
                  <h3 className="px-2 pb-1 pt-2 text-[10px] font-medium uppercase tracking-wide text-ink-muted">
                    {formatSlotMonth(s.date)}
                  </h3>
                ) : null}
                <button
                  type="button"
                  aria-current={isSelected ? "true" : undefined}
                  title={
                    s.title ?? tr("hopeRep:lessonNumber", { number: s.number })
                  }
                  onClick={() => onSelect(s.sessionId)}
                  onMouseEnter={() => onPreview(s.sessionId)}
                  onFocus={() => onPreview(s.sessionId)}
                  className={cn(
                    "flex min-h-10 w-full items-center gap-2 rounded-xl border border-transparent px-2 py-1 text-left transition-colors",
                    isSelected
                      ? "border-brand-100 bg-brand-50 text-ink"
                      : "text-ink-muted hover:bg-slate-50",
                  )}
                >
                  <span
                    className={cn(
                      "grid size-4 shrink-0 place-items-center rounded-full",
                      phase === "ended"
                        ? "bg-emerald-600 text-white"
                        : phase === "cancelled"
                          ? "bg-rose-100 text-rose-700"
                          : isSelected
                            ? "border-2 border-brand-500 ring-2 ring-brand-100"
                            : "border border-slate-300 bg-white",
                    )}
                  >
                    {phase === "ended" ? (
                      <Check className="size-3" aria-hidden />
                    ) : phase === "cancelled" ? (
                      <Ban className="size-3" aria-hidden />
                    ) : null}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span
                      className={cn(
                        "block text-xs leading-4",
                        isSelected && "font-semibold",
                        phase === "cancelled" && "line-through opacity-70",
                      )}
                    >
                      {formatSlotDay(s.date)}
                    </span>
                    <span className="mt-0.5 block text-[10px] leading-3 text-ink-muted">
                      {phase === "cancelled"
                        ? tr("hopeRep:sessionStatusCancelled")
                        : tr("hopeRep:slotLine", {
                            number: s.number,
                            time: formatTimeRange(s.startTime, s.endTime),
                          })}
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
          className="flex shrink-0 items-center justify-between gap-2 border-t border-line px-4 py-3 text-xs text-ink-muted"
        >
          <button
            type="button"
            disabled={current <= 1}
            onClick={() => setPage(current - 1)}
            className="inline-flex size-10 items-center justify-center rounded-xl border border-line bg-white hover:bg-slate-100 disabled:cursor-not-allowed disabled:opacity-40"
            aria-label={tr("hopeRep:previousPage")}
          >
            <ChevronLeft className="size-4" />
          </button>
          <span>
            {tr("hopeRep:pageOfTotal", { page: current, total: totalPages })}
          </span>
          <button
            type="button"
            disabled={current >= totalPages}
            onClick={() => setPage(current + 1)}
            className="inline-flex size-10 items-center justify-center rounded-xl border border-line bg-white hover:bg-slate-100 disabled:cursor-not-allowed disabled:opacity-40"
            aria-label={tr("hopeRep:nextPage")}
          >
            <ChevronRight className="size-4" />
          </button>
        </nav>
      ) : null}
    </aside>
  );
}
