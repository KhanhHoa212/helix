import { useEffect, useRef, useState } from "react";
import {
  ArrowDown,
  ArrowUp,
  Check,
  Copy,
  Plus,
  Search,
  Trash2,
  X,
} from "lucide-react";
import { Button } from "@/components/ui";
import { useTranslation } from "@/shared/i18n";
import { cn } from "@/shared/utils";
import { filterQuestionNavigation } from "../directory/catalogDirectoryModel";
import type { CefrBand } from "../types/catalog";
import { toPagePx } from "@/shared/utils/zoom";

export interface NavigableCatalogQuestion {
  key: string;
  number: number;
  prompt: string;
  cefr: CefrBand | null;
  issueCount: number;
}

export function CatalogQuestionNavigator({
  questions,
  activeKey,
  onSelect,
  onMove,
  onAdd,
  onDuplicate,
  onDelete,
  canDelete = true,
  showErrors = false,
  disabled = false,
}: {
  questions: NavigableCatalogQuestion[];
  activeKey: string;
  onSelect: (key: string) => void;
  onMove?: (from: number, to: number) => void;
  onAdd?: () => void;
  onDuplicate?: () => void;
  onDelete?: () => void;
  canDelete?: boolean;
  showErrors?: boolean;
  disabled?: boolean;
}) {
  const { t } = useTranslation();
  const [query, setQuery] = useState("");
  const [incomplete, setIncomplete] = useState(false);
  const [showSearch, setShowSearch] = useState(false);
  const [focusKey, setFocusKey] = useState<string | null>(null);
  const list = useRef<HTMLOListElement>(null);
  const matches = filterQuestionNavigation(questions, query, incomplete);
  const tabbable =
    matches.find((q) => q.key === focusKey)?.key ??
    matches.find((q) => q.key === activeKey)?.key ??
    matches[0]?.key;
  const outside = !matches.some((q) => q.key === activeKey);
  const constrained = Boolean(query.trim() || incomplete);
  const activeNumber = questions.find((q) => q.key === activeKey)?.number ?? 1;
  const isSearchActive = showSearch || questions.length > 5 || constrained;

  const reveal = (key: string) => {
    const node = [
      ...(list.current?.querySelectorAll<HTMLElement>("[data-question-key]") ??
        []),
    ].find((el) => el.dataset.questionKey === key);
    if (!node || !list.current) return;
    const row = node.getBoundingClientRect();
    const frame = list.current.getBoundingClientRect();
    if (row.left < frame.left)
      list.current.scrollLeft -= toPagePx(frame.left - row.left) + 8;
    else if (row.right > frame.right)
      list.current.scrollLeft += toPagePx(row.right - frame.right) + 8;
  };

  useEffect(() => {
    reveal(activeKey);
  }, [activeKey, query, incomplete]);

  return (
    <nav
      data-catalog-question-nav
      className="w-full bg-white select-none"
      aria-label={t("assessments:authoring.questionNavigator")}
    >
      {/* Row 1: Question Tabs & Action controls */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex w-full min-w-0 items-center gap-2 sm:w-auto sm:flex-1">
          <span className="inline-flex shrink-0 items-center rounded-md bg-slate-100 px-2 py-1 text-xs font-bold tabular-nums text-slate-700">
            {t("assessments:authoring.questionOf", {
              number: activeNumber,
              total: questions.length,
            })}
          </span>

          <ol
            ref={list}
            className="flex min-w-0 flex-1 items-center gap-1.5 overflow-x-auto py-0.5 no-scrollbar"
            aria-label={t("assessments:authoring.questionNavigator")}
          >
            {matches.map((q, index) => {
              const isActive = q.key === activeKey;
              return (
                <li key={q.key} data-question-key={q.key} className="shrink-0">
                  <button
                    type="button"
                    disabled={disabled}
                    tabIndex={q.key === tabbable ? 0 : -1}
                    aria-current={isActive ? "true" : undefined}
                    aria-label={t("assessments:authoring.questionNumber", {
                      number: q.number,
                    })}
                    onFocus={() => {
                      setFocusKey(q.key);
                      reveal(q.key);
                    }}
                    onClick={() => onSelect(q.key)}
                    onKeyDown={(e) => {
                      let target: NavigableCatalogQuestion | undefined;
                      if (e.key === "ArrowRight" || e.key === "ArrowDown")
                        target =
                          matches[Math.min(index + 1, matches.length - 1)];
                      if (e.key === "ArrowLeft" || e.key === "ArrowUp")
                        target = matches[Math.max(index - 1, 0)];
                      if (e.key === "Home") target = matches[0];
                      if (e.key === "End") target = matches.at(-1);
                      if (target) {
                        e.preventDefault();
                        const row = [
                          ...(list.current?.querySelectorAll<HTMLElement>(
                            "[data-question-key]",
                          ) ?? []),
                        ].find((el) => el.dataset.questionKey === target.key);
                        row
                          ?.querySelector<HTMLButtonElement>("button")
                          ?.focus();
                      }
                    }}
                    className={cn(
                      "group inline-flex items-center gap-1.5 whitespace-nowrap rounded-lg px-2.5 py-1 text-xs font-semibold transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-500",
                      isActive
                        ? "bg-sky-600 text-white shadow-sm"
                        : "border border-slate-200/80 bg-slate-50 text-slate-600 hover:border-slate-300 hover:bg-slate-100 hover:text-slate-900",
                    )}
                  >
                    <span>
                      {t("assessments:authoring.questionNumber", {
                        number: q.number,
                      })}
                    </span>
                    {q.cefr && (
                      <span
                        className={cn(
                          "rounded px-1 text-[10px] font-bold",
                          isActive
                            ? "bg-white/20 text-white"
                            : "bg-slate-200/70 text-slate-600",
                        )}
                      >
                        {q.cefr}
                      </span>
                    )}
                    {q.issueCount > 0 && (showErrors || incomplete) ? (
                      <span
                        className={`flex h-4 min-w-4 items-center justify-center rounded-full px-1 text-[10px] font-bold ${
                          showErrors
                            ? "bg-red-100 text-red-800"
                            : "bg-amber-100 text-amber-800"
                        }`}
                        aria-label={t(
                          "assessments:directory.missingInfoCount",
                          {
                            count: q.issueCount,
                          },
                        )}
                      >
                        {q.issueCount}
                      </span>
                    ) : q.issueCount === 0 ? (
                      <Check
                        size={11}
                        className={
                          isActive ? "text-sky-100" : "text-emerald-600"
                        }
                      />
                    ) : (
                      <span
                        className={cn(
                          "h-1.5 w-1.5 rounded-full",
                          isActive ? "bg-sky-200" : "bg-slate-300",
                        )}
                      />
                    )}
                  </button>
                </li>
              );
            })}
          </ol>

          {onAdd && (
            <button
              type="button"
              disabled={disabled}
              onClick={onAdd}
              className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-lg border border-sky-200 bg-sky-50/70 px-2.5 py-1 text-xs font-semibold text-sky-700 hover:border-sky-300 hover:bg-sky-100/80 transition-colors shadow-sm"
            >
              <Plus size={13} />
              <span>{t("assessments:authoring.addQuestion")}</span>
            </button>
          )}
        </div>

        {/* Action icons for current question */}
        <div className="flex shrink-0 items-center gap-1 border-l border-slate-200 pl-2">
          {onMove && (
            <div className="flex items-center gap-0.5 mr-0.5">
              <button
                type="button"
                disabled={disabled || constrained || activeNumber === 1}
                onClick={() => onMove(activeNumber - 1, activeNumber - 2)}
                aria-label={t("assessments:authoring.moveQuestionUp", {
                  number: activeNumber,
                })}
                title={t("assessments:authoring.moveQuestionUp", {
                  number: activeNumber,
                })}
                className="rounded p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700 disabled:opacity-20"
              >
                <ArrowUp size={13} />
              </button>
              <button
                type="button"
                disabled={
                  disabled || constrained || activeNumber === questions.length
                }
                onClick={() => onMove(activeNumber - 1, activeNumber)}
                aria-label={t("assessments:authoring.moveQuestionDown", {
                  number: activeNumber,
                })}
                title={t("assessments:authoring.moveQuestionDown", {
                  number: activeNumber,
                })}
                className="rounded p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700 disabled:opacity-20"
              >
                <ArrowDown size={13} />
              </button>
            </div>
          )}

          {onDuplicate && (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              disabled={disabled}
              onClick={onDuplicate}
              aria-label={t("assessments:authoring.duplicate")}
              title={t("assessments:authoring.duplicate")}
              className="h-7 px-2 text-xs text-slate-600 hover:text-slate-900"
            >
              <Copy size={13} className="mr-1" />
              <span className="hidden lg:inline">
                {t("assessments:authoring.duplicate")}
              </span>
            </Button>
          )}

          {onDelete && (
            <button
              type="button"
              disabled={disabled || !canDelete}
              onClick={onDelete}
              aria-label={t("assessments:authoring.removeQuestion")}
              title={t("assessments:authoring.removeQuestion")}
              className="rounded p-1.5 text-slate-400 hover:bg-red-50 hover:text-red-700 disabled:opacity-20 transition-colors ml-0.5"
            >
              <Trash2 size={14} />
            </button>
          )}

          <button
            type="button"
            onClick={() => setShowSearch((prev) => !prev)}
            className={cn(
              "rounded p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700 transition-colors",
              isSearchActive && "text-sky-600 bg-sky-50",
            )}
            title={t("assessments:directory.findInSet")}
            aria-label={t("assessments:directory.findInSet")}
          >
            <Search size={14} />
          </button>
        </div>
      </div>

      {/* Row 2: Search & Filter Toolbar (Only shown when active or > 5 questions) */}
      {isSearchActive && (
        <div className="mt-2 flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-2 text-xs">
          <div className="flex min-w-0 flex-1 items-center gap-2">
            <div className="relative min-w-[140px] max-w-xs flex-1">
              <Search
                size={13}
                className="pointer-events-none absolute left-2 top-2 text-slate-400"
              />
              <input
                type="search"
                value={query}
                disabled={disabled}
                onChange={(e) => setQuery(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    e.preventDefault();
                    e.stopPropagation();
                    if (matches[0]) onSelect(matches[0].key);
                  }
                }}
                className="h-7 w-full rounded-md border border-slate-200 bg-slate-50/70 pl-6 pr-2 text-xs text-slate-800 placeholder:text-slate-400 focus:border-sky-400 focus:bg-white focus:outline-none"
                aria-label={t("assessments:directory.findInSet")}
                placeholder={t("assessments:directory.findInSetHint")}
              />
            </div>

            <select
              className="h-7 rounded-md border border-slate-200 bg-slate-50/70 px-2 text-xs text-slate-700 focus:border-sky-400 focus:bg-white focus:outline-none"
              value={incomplete ? "incomplete" : "all"}
              disabled={disabled}
              onChange={(e) => setIncomplete(e.target.value === "incomplete")}
              aria-label={t("assessments:directory.questionFilter")}
            >
              <option value="all">
                {t("assessments:directory.allQuestions")}
              </option>
              <option value="incomplete">
                {t("assessments:directory.incompleteQuestions")}
              </option>
            </select>

            <span aria-live="polite" className="text-[11px] text-slate-400">
              {t("assessments:directory.questionMatches", {
                count: matches.length,
                total: questions.length,
              })}
            </span>
          </div>

          {constrained && (
            <Button
              type="button"
              size="sm"
              variant="ghost"
              disabled={disabled}
              className="h-6 px-1.5 text-xs text-slate-500 hover:text-slate-800"
              onClick={() => {
                setQuery("");
                setIncomplete(false);
              }}
            >
              <X size={12} className="mr-0.5" />
              {t("assessments:directory.clearQuestionFilters")}
            </Button>
          )}
        </div>
      )}

      {outside && (
        <p className="mt-2 rounded-md bg-sky-50 px-2.5 py-1 text-xs leading-5 text-sky-900">
          {t("assessments:directory.openQuestionOutside")}{" "}
          <button
            type="button"
            disabled={disabled}
            className="font-semibold underline"
            onClick={() => {
              setQuery("");
              setIncomplete(false);
            }}
          >
            {t("assessments:directory.showOpenQuestion")}
          </button>
        </p>
      )}

      {!matches.length && (
        <p role="status" className="py-2 text-center text-xs text-slate-500">
          {t("assessments:directory.noQuestionMatches")}
        </p>
      )}
    </nav>
  );
}
