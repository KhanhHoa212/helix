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
import { CoordinatorSelectDropdown } from "@/features/coordinator/components/CoordinatorSelectDropdown";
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
      className="w-full select-none bg-surface"
      aria-label={t("assessments:authoring.questionNavigator")}
    >
      {/* Row 1: Question Tabs & Action controls */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex w-full min-w-0 items-center gap-2 sm:w-auto sm:flex-1">
          <span className="inline-flex shrink-0 items-center rounded-lg border border-line bg-surface-muted px-2.5 py-1 text-xs font-bold tabular-nums text-ink-muted">
            {t("assessments:authoring.questionOf", {
              number: activeNumber,
              total: questions.length,
            })}
          </span>

          <ol
            ref={list}
            className="no-scrollbar flex min-w-0 flex-1 items-center gap-1.5 overflow-x-auto py-0.5"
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
                      "group inline-flex items-center gap-1.5 whitespace-nowrap rounded-lg px-2.5 py-1 text-xs font-semibold transition-all duration-150",
                      isActive
                        ? "bg-brand-700 text-white shadow-xs"
                        : "border border-line bg-surface-muted/70 text-ink-muted hover:border-brand-300 hover:bg-brand-50/50 hover:text-ink",
                    )}
                  >
                    <span className="tabular-nums">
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
                            : "bg-slate-200/70 text-ink-muted",
                        )}
                      >
                        {q.cefr}
                      </span>
                    )}
                    {q.issueCount > 0 && (showErrors || incomplete) ? (
                      <span
                        className={cn(
                          "flex h-4 min-w-4 items-center justify-center rounded-full px-1 text-[10px] font-bold tabular-nums",
                          showErrors
                            ? "bg-rose-100 text-rose-800"
                            : "bg-amber-100 text-amber-800",
                        )}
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
                          isActive ? "text-brand-100" : "text-emerald-600"
                        }
                      />
                    ) : (
                      <span
                        className={cn(
                          "h-1.5 w-1.5 rounded-full",
                          isActive ? "bg-brand-200" : "bg-slate-300",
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
              className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-lg border border-brand-200 bg-brand-50 px-2.5 py-1 text-xs font-semibold text-brand-700 transition-colors duration-150 hover:border-brand-300 hover:bg-brand-100/80"
            >
              <Plus size={13} />
              <span>{t("assessments:authoring.addQuestion")}</span>
            </button>
          )}
        </div>

        {/* Action icons for current question */}
        <div className="flex shrink-0 items-center gap-1 border-l border-line pl-2">
          {onMove && (
            <div className="mr-0.5 flex items-center gap-0.5">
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
                className="rounded-lg p-1 text-ink-subtle transition-colors hover:bg-surface-muted hover:text-ink disabled:opacity-25"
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
                className="rounded-lg p-1 text-ink-subtle transition-colors hover:bg-surface-muted hover:text-ink disabled:opacity-25"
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
              className="h-7 px-2 text-xs text-ink-muted hover:text-ink"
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
              className="ml-0.5 rounded-lg p-1.5 text-ink-subtle transition-colors hover:bg-rose-500/10 hover:text-rose-700 disabled:opacity-25"
            >
              <Trash2 size={14} />
            </button>
          )}

          <button
            type="button"
            onClick={() => setShowSearch((prev) => !prev)}
            className={cn(
              "rounded-lg p-1.5 text-ink-subtle transition-colors hover:bg-surface-muted hover:text-ink",
              isSearchActive && "bg-brand-50 text-brand-700",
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
        <div className="assessments-fade-enter mt-2 flex flex-wrap items-center justify-between gap-2 border-t border-line/70 pt-2 text-xs">
          <div className="flex min-w-0 flex-1 flex-wrap items-center gap-2">
            <div className="relative min-w-[140px] max-w-xs flex-1">
              <Search
                size={13}
                className="pointer-events-none absolute left-2.5 top-2.5 text-ink-subtle"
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
                className="h-8 w-full rounded-lg border border-line bg-surface-muted/70 pl-7 pr-2.5 text-xs text-ink placeholder:text-ink-subtle focus:border-brand-600 focus:bg-surface focus:outline-none focus:ring-2 focus:ring-brand-600/20"
                aria-label={t("assessments:directory.findInSet")}
                placeholder={t("assessments:directory.findInSetHint")}
              />
            </div>

            <CoordinatorSelectDropdown
              size="sm"
              disabled={disabled}
              value={incomplete ? "incomplete" : "all"}
              onChange={(val) => setIncomplete(val === "incomplete")}
              ariaLabel={t("assessments:directory.questionFilter")}
              className="w-40"
              options={[
                {
                  value: "all",
                  label: t("assessments:directory.allQuestions"),
                },
                {
                  value: "incomplete",
                  label: t("assessments:directory.incompleteQuestions"),
                },
              ]}
            />

            <span
              aria-live="polite"
              className="text-[11px] tabular-nums text-ink-subtle"
            >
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
              className="h-7 px-2 text-xs text-ink-muted hover:text-ink"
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
        <p className="mt-2 rounded-lg border border-brand-100 bg-brand-50 px-3 py-1.5 text-xs leading-5 text-brand-900">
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
        <p role="status" className="py-2 text-center text-xs text-ink-subtle">
          {t("assessments:directory.noQuestionMatches")}
        </p>
      )}
    </nav>
  );
}
