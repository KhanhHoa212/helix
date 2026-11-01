import { Popover } from "@base-ui/react/popover";
import { useLocation } from "react-router-dom";
import { useRef } from "react";
import { useState } from "react";
import { useSearchParams } from "react-router-dom";
import { ChevronDown } from "lucide-react";
import { useTranslation } from "@/shared/i18n";
import { useAuth } from "@/features/auth/AuthContext";
import { useApiResource } from "@/shared/hooks/useApiResource";
import { useDebounce } from "@/shared/hooks/useDebounce";
import { vietnamDate } from "@/shared/utils/vietnamTime";
import { Button } from "@/components/ui";
import { useMonitoring } from "../context";
import { readMonitoringScope } from "../types";

export function MonitoringScopeFilters({
  period = false,
  defaultWeeks = 8,
}: {
  period?: boolean;
  defaultWeeks?: number;
}) {
  const { t } = useTranslation();
  const [params, setParams] = useSearchParams();
  const effective = new URLSearchParams(params);
  if (!effective.has("weeks")) effective.set("weeks", String(defaultWeeks));
  const scope = readMonitoringScope(effective);
  const { pathname } = useLocation();
  const active = Boolean(
    scope.programId ||
      scope.courseId ||
      scope.classId ||
      params.has("weeks") ||
      scope.fromDate ||
      scope.problem ||
      scope.search ||
      scope.studentId ||
      scope.sort,
  );
  const update = (key: string, value: string) =>
    setParams(
      (current) => {
        const next = new URLSearchParams(current);
        if (value) next.set(key, value);
        else next.delete(key);
        next.delete("page");
        if (key === "programId") {
          next.delete("courseId");
          next.delete("classId");
        }
        if (key === "courseId") next.delete("classId");
        if (key === "weeks") {
          next.delete("fromDate");
          next.delete("toDate");
        }
        return next;
      },
      { replace: true, preventScrollReset: true },
    );
  const [dateFrom, setDateFrom] = useState(scope.fromDate ?? "");
  const [dateTo, setDateTo] = useState(scope.toDate ?? "");
  const [expanded, setExpanded] = useState(false);
  const [custom, setCustom] = useState(Boolean(scope.fromDate));
  const validDates =
    dateFrom &&
    dateTo &&
    dateFrom <= dateTo &&
    dateTo <= vietnamDate() &&
    (Date.parse(dateTo) - Date.parse(dateFrom)) / 86400000 <= 365;
  return (
    <section
      aria-label={t("monitoring:liveScopeAria")}
      className="relative space-y-2"
    >
      <button
        type="button"
        className="flex w-full items-center justify-between rounded-lg bg-brand-50 px-3 py-2 text-sm font-semibold text-brand-800 sm:hidden"
        aria-expanded={expanded}
        onClick={() => setExpanded(!expanded)}
      >
        <span>
          {t("monitoring:dashboard.filters")}
          {active ? " •" : ""}
        </span>
        <ChevronDown size={16} className={expanded ? "rotate-180" : ""} />
      </button>
      <div
        className={`${expanded ? "grid" : "hidden sm:grid"} items-end gap-3 sm:grid-cols-2 ${period ? "lg:grid-cols-[repeat(4,minmax(0,1fr))_auto]" : "lg:grid-cols-[repeat(3,minmax(0,1fr))_auto]"}`}
      >
        <span className="sr-only">{t("monitoring:scopeTitle")}</span>
        <ScopePicker
          key={`${pathname}:program`}
          kind="program"
          selected={scope.programId}
          onChange={(id) => update("programId", id)}
        />
        <ScopePicker
          key={`${pathname}:course:${scope.programId}`}
          kind="course"
          programId={scope.programId}
          selected={scope.courseId}
          onChange={(id) => update("courseId", id)}
        />
        <ScopePicker
          key={`${pathname}:class:${scope.programId}:${scope.courseId}`}
          kind="class"
          programId={scope.programId}
          courseId={scope.courseId}
          selected={scope.classId}
          onChange={(id) => update("classId", id)}
        />
        {period && (
          <div className="min-w-0">
            <label className="block text-xs font-semibold text-ink-muted">
              <span className="mb-1 block">{t("monitoring:periodShort")}</span>
              <select
                aria-label={t("monitoring:periodAria")}
                className="h-10 w-full min-w-0 rounded-lg border border-line bg-white px-3 text-sm"
                value={custom ? "custom" : scope.weeks}
                onChange={(e) => {
                  if (e.target.value === "custom") setCustom(true);
                  else {
                    setCustom(false);
                    update("weeks", e.target.value);
                  }
                }}
              >
                <option value="4">{t("monitoring:last4")}</option>
                <option value="8">{t("monitoring:last8")}</option>
                <option value="custom">{t("monitoring:customPeriod")}</option>
              </select>
            </label>
          </div>
        )}
        <Button
          variant="ghost"
          size="sm"
          disabled={!active}
          className="h-10"
          onClick={() => {
            setCustom(false);
            setDateFrom("");
            setDateTo("");
            setParams({}, { replace: true });
          }}
        >
          {t("monitoring:resetFilters")}
        </Button>
      </div>
      {period && custom && (
        <div className="flex flex-wrap items-center gap-3">
          <label className="text-xs">
            {t("monitoring:fromDate")}
            <input
              type="date"
              value={dateFrom}
              max={vietnamDate()}
              onChange={(e) => setDateFrom(e.target.value)}
              className="ml-2 h-9 rounded-lg border border-line px-2"
            />
          </label>
          <label className="text-xs">
            {t("monitoring:toDate")}
            <input
              type="date"
              value={dateTo}
              max={vietnamDate()}
              min={dateFrom}
              onChange={(e) => setDateTo(e.target.value)}
              className="ml-2 h-9 rounded-lg border border-line px-2"
            />
          </label>
          <Button
            size="sm"
            disabled={!validDates}
            onClick={() =>
              setParams(
                (current) => {
                  const next = new URLSearchParams(current);
                  next.set("fromDate", dateFrom);
                  next.set("toDate", dateTo);
                  next.delete("weeks");
                  next.delete("page");
                  return next;
                },
                { replace: true },
              )
            }
          >
            {t("monitoring:applyPeriod")}
          </Button>
          <p
            role={dateFrom && dateTo && !validDates ? "alert" : "status"}
            className="w-full text-xs text-ink-muted"
          >
            {dateFrom && dateTo && !validDates
              ? t("monitoring:invalidDraftPeriod")
              : t("monitoring:applyDraftPeriod")}
          </p>
        </div>
      )}
    </section>
  );
}
function ScopePicker({
  kind,
  programId,
  courseId,
  selected,
  onChange,
}: {
  kind: "program" | "course" | "class";
  programId?: number;
  courseId?: number;
  selected?: number;
  onChange: (value: string) => void;
}) {
  const { t } = useTranslation();
  const { user } = useAuth();
  const { api, audience } = useMonitoring();
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState("");
  const term = useDebounce(search, 250);
  const [page, setPage] = useState(1);
  const list = useRef<HTMLDivElement>(null);
  const suffix =
    kind === "program" ? "Program" : kind === "course" ? "Course" : "Class";
  const input = {
    kind,
    programId: kind === "program" ? undefined : programId,
    courseId: kind === "class" ? courseId : undefined,
    search: term || undefined,
    pageNumber: page,
    pageSize: 20,
    weeks: 8,
  };
  const resource = useApiResource(
    (signal) => api.options(input, { signal }),
    [input],
    {
      queryKey: [audience, user?.id, "monitoring-options", input],
      enabled: open,
    },
  );
  const selection = useApiResource(
    (signal) =>
      api.options(
        { ...input, search: undefined, pageNumber: 1, selectedId: selected },
        { signal },
      ),
    [selected, kind, programId, courseId],
    {
      queryKey: [
        audience,
        user?.id,
        "monitoring-selection",
        kind,
        programId,
        courseId,
        selected,
      ],
      enabled: Boolean(selected),
    },
  );
  const selectedOption = selection.data?.items.find(
    (item) => item.id === selected,
  );
  const label = selected
    ? selectedOption
      ? `${selectedOption.name} #${selected}`
      : t(
          selection.loading
            ? "monitoring:selectionLoading"
            : "monitoring:selectionUnavailable",
        )
    : t(`monitoring:all${suffix}`);
  const choose = (id: string) => {
    onChange(id);
    setOpen(false);
  };
  return (
    <div className="min-w-0">
      <span className="mb-1 block text-xs font-semibold text-ink-muted">
        {t(`monitoring:scope${suffix}`)}
      </span>
      <Popover.Root open={open} onOpenChange={setOpen}>
        <Popover.Trigger
          aria-label={t(`monitoring:choose${suffix}`)}
          title={
            selectedOption ? `${label} · ${selectedOption.detail ?? ""}` : label
          }
          className="flex h-10 w-full min-w-0 items-center justify-between gap-2 rounded-lg border border-line bg-white px-3 text-left text-sm"
        >
          <span className="min-w-0 truncate">{label}</span>
          <ChevronDown size={14} className="shrink-0" />
        </Popover.Trigger>
        <Popover.Portal>
          <Popover.Positioner
            sideOffset={6}
            align="start"
            collisionPadding={8}
            className="z-[80]"
          >
            <Popover.Popup className="flex max-h-[min(28rem,var(--available-height))] w-[min(24rem,calc(100vw-1rem))] flex-col overflow-hidden rounded-xl border border-line bg-white p-3 shadow-lg">
              <Popover.Title className="sr-only">
                {t(`monitoring:choose${suffix}`)}
              </Popover.Title>
              <input
                aria-label={t("monitoring:searchOptions")}
                placeholder={t("monitoring:searchOptions")}
                value={search}
                onChange={(e) => {
                  setSearch(e.target.value);
                  setPage(1);
                }}
                onKeyDown={(e) => {
                  if (e.key === "ArrowDown") {
                    e.preventDefault();
                    list.current
                      ?.querySelector<HTMLButtonElement>("button")
                      ?.focus();
                  }
                }}
                className="mb-2 h-10 w-full shrink-0 rounded-lg border border-line px-3 text-sm"
              />
              <div
                ref={list}
                role="listbox"
                aria-label={t(`monitoring:choose${suffix}`)}
                className="min-h-0 flex-1 overflow-y-auto overscroll-contain"
                onKeyDown={(e) => {
                  const items = Array.from(
                    list.current?.querySelectorAll<HTMLButtonElement>(
                      'button[role="option"]',
                    ) ?? [],
                  );
                  const index = items.indexOf(e.target as HTMLButtonElement);
                  if (["ArrowDown", "ArrowUp", "Home", "End"].includes(e.key)) {
                    e.preventDefault();
                    items[
                      e.key === "Home"
                        ? 0
                        : e.key === "End"
                          ? items.length - 1
                          : (index +
                              (e.key === "ArrowDown" ? 1 : -1) +
                              items.length) %
                            items.length
                    ]?.focus();
                  }
                }}
              >
                <button
                  role="option"
                  aria-selected={!selected}
                  onClick={() => choose("")}
                  className="w-full rounded-lg p-2 text-left text-sm font-semibold text-brand-700 focus-visible:outline-brand-500"
                >
                  {t(`monitoring:all${suffix}`)}
                </button>
                {resource.loading ? (
                  <p role="status" className="p-2 text-sm">
                    {t("monitoring:optionsLoading")}
                  </p>
                ) : resource.error ? (
                  <p role="alert" className="p-2 text-sm">
                    {t("monitoring:optionsUnavailable")}{" "}
                    <button onClick={resource.reload} className="underline">
                      {t("monitoring:retry")}
                    </button>
                  </p>
                ) : resource.data?.items.length ? (
                  resource.data.items.map((item) => (
                    <button
                      key={item.id}
                      role="option"
                      aria-selected={selected === item.id}
                      onClick={() => choose(String(item.id))}
                      className="block w-full rounded-lg p-2 text-left hover:bg-brand-50 focus-visible:outline-brand-500"
                    >
                      <span className="block break-words text-sm font-medium">
                        {item.name}{" "}
                        <span className="text-xs text-ink-muted">
                          #{item.id}
                        </span>
                      </span>
                      {item.detail && (
                        <span className="mt-0.5 block break-words text-xs leading-relaxed text-ink-muted">
                          {item.detail}
                        </span>
                      )}
                    </button>
                  ))
                ) : (
                  <p className="p-2 text-sm">{t("monitoring:noOptions")}</p>
                )}
              </div>
              {resource.data && resource.data.totalPages > 1 && (
                <div className="mt-2 flex shrink-0 items-center justify-between border-t border-line pt-2 text-xs">
                  <button
                    disabled={page <= 1}
                    onClick={() => setPage(page - 1)}
                  >
                    {t("monitoring:previous")}
                  </button>
                  <span>
                    {page}/{resource.data.totalPages}
                  </span>
                  <button
                    disabled={page >= resource.data.totalPages}
                    onClick={() => setPage(page + 1)}
                  >
                    {t("monitoring:next")}
                  </button>
                </div>
              )}
            </Popover.Popup>
          </Popover.Positioner>
        </Popover.Portal>
      </Popover.Root>
    </div>
  );
}
