import { useTranslation } from "@/shared/i18n";

import { useState, type ReactNode } from "react";
import { useSearchParams } from "react-router-dom";
import { ChevronDown } from "lucide-react";
import { programsApi } from "@/features/coordinator/api/programsApi";
import { coursesApi } from "@/features/coordinator/api/coursesApi";
import { useApiResource } from "@/shared/hooks/useApiResource";
import { readMonitoringScope } from "@/features/coordinator/types/monitoring";
import { Button } from "@/components/ui";
import { Segmented } from "@/features/admin/components/monitoring/MonitoringBlocks";
export function MonitoringScopeFilters({
  period = false,
  pickers = true,
  note,
}: {
  period?: boolean;
  /** Program and course choices; a mentor's scope is already their own classes. */
  pickers?: boolean;
  /** Shown under the label, e.g. when the numbers were read. */
  note?: ReactNode;
}) {
  const { t } = useTranslation();

  const [params, setParams] = useSearchParams();
  const scope = readMonitoringScope(params);
  const update = (key: string, value: string) => {
    const next = new URLSearchParams(params);
    if (value) next.set(key, value);
    else next.delete(key);
    next.delete("page");
    if (key === "programId") next.delete("courseId");
    setParams(next, { replace: true });
  };
  const hasScopeFilter = Boolean(scope.programId || scope.courseId);
  return (
    <section
      aria-label={t("monitoring:liveScopeAria")}
      className="relative flex flex-col gap-3 rounded-2xl border border-line bg-white p-4 sm:flex-row sm:flex-wrap sm:items-center sm:py-3"
    >
      <div className="min-w-0 sm:mr-auto">
        <p className="m-0 text-xs font-semibold text-brand-950">
          {t("monitoring:liveScope")}
        </p>
        {note && (
          <p className="m-0 mt-0.5 text-[11px] text-ink-subtle">{note}</p>
        )}
      </div>
      <div className="flex w-full flex-wrap items-center gap-2 sm:w-auto">
        {pickers && (
          <div className="grid w-full grid-cols-2 gap-2 sm:flex sm:w-auto sm:items-center">
            <ScopePicker
              key={`program-${scope.programId}`}
              kind="program"
              selected={scope.programId}
              onChange={(id) => update("programId", id)}
            />
            <ScopePicker
              key={`course-${scope.programId}-${scope.courseId}`}
              kind="course"
              programId={scope.programId}
              selected={scope.courseId}
              onChange={(id) => update("courseId", id)}
            />
          </div>
        )}
        {period && (
          <Segmented
            label={t("monitoring:periodAria")}
            value={String(scope.weeks)}
            onChange={(value) => update("weeks", value)}
            options={[
              { value: "4", label: t("monitoring:last4") },
              { value: "8", label: t("monitoring:last8") },
            ]}
          />
        )}
        {pickers && hasScopeFilter && (
          <Button
            variant="ghost"
            size="sm"
            onClick={() => {
              const next = new URLSearchParams(params);
              ["programId", "courseId", "page"].forEach((key) =>
                next.delete(key),
              );
              setParams(next, { replace: true });
            }}
          >
            {t("monitoring:clearScope")}
          </Button>
        )}
      </div>
    </section>
  );
}
function ScopePicker({
  kind,
  programId,
  selected,
  onChange,
}: {
  kind: "program" | "course";
  programId?: number;
  selected?: number;
  onChange: (id: string) => void;
}) {
  const { t } = useTranslation();

  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const resource = useApiResource(
    async (signal) => {
      const options = {
        search: search || undefined,
        pageNumber: page,
        pageSize: 20,
      };
      return kind === "program"
        ? programsApi.list(options, { signal })
        : coursesApi.list({ ...options, programId }, { signal });
    },
    [kind, programId, search, page],
    {
      queryKey: [
        "coordinator",
        "monitoring-options",
        kind,
        programId,
        search,
        page,
      ],
    },
  );
  const label = resource.data?.items.find((item) => item.id === selected)?.name;
  return (
    <details
      name="monitoring-live-scope"
      className="group static min-w-0 max-w-full sm:relative"
    >
      <summary
        aria-label={t(
          kind === "program"
            ? "monitoring:chooseProgram"
            : "monitoring:chooseCourse",
        )}
        className="flex min-w-0 cursor-pointer list-none items-center justify-between gap-2 rounded-lg border border-line bg-white px-3 py-2 text-xs text-brand-950 transition hover:border-brand-600/40 focus-visible:outline-brand-600 [&::-webkit-details-marker]:hidden"
      >
        <span className="truncate">
          {selected
            ? (label ??
              t(
                kind === "program"
                  ? "monitoring:programId"
                  : "monitoring:courseId",
                { id: selected },
              ))
            : t(
                kind === "program"
                  ? "monitoring:allProgram"
                  : "monitoring:allCourse",
              )}
        </span>
        <ChevronDown
          size={14}
          className="shrink-0 text-ink-muted transition-transform group-open:rotate-180"
        />
      </summary>
      <div className="absolute left-0 top-full z-30 mt-2 w-[min(20rem,calc(100vw-4rem))] sm:left-auto sm:right-0 rounded-xl border border-line bg-white p-3 shadow-md">
        <input
          aria-label={t(
            kind === "program"
              ? "monitoring:searchAriaProgram"
              : "monitoring:searchAriaCourse",
          )}
          value={search}
          onChange={(e) => {
            setSearch(e.target.value);
            setPage(1);
          }}
          className="mb-2 w-full rounded-md border border-line px-3 py-2 text-base sm:text-xs"
          placeholder={t(
            kind === "program"
              ? "monitoring:searchProgram"
              : "monitoring:searchCourse",
          )}
        />
        <button
          className="block w-full px-2 py-2 text-left text-xs font-semibold text-brand-700"
          onClick={() => onChange("")}
        >
          {t(
            kind === "program"
              ? "monitoring:allProgram"
              : "monitoring:allCourse",
          )}
        </button>
        {resource.loading ? (
          <p role="status" className="p-2 text-xs">
            {t("monitoring:optionsLoading")}
          </p>
        ) : resource.error ? (
          <p role="alert" className="p-2 text-xs">
            {t("monitoring:optionsUnavailable")}
            <button onClick={resource.reload} className="underline">
              {t("monitoring:retry")}
            </button>
          </p>
        ) : resource.data?.items.length === 0 ? (
          <p className="p-2 text-xs">
            {t(
              kind === "program"
                ? "monitoring:noneProgram"
                : "monitoring:noneCourse",
            )}
          </p>
        ) : (
          resource.data?.items.map((item) => (
            <button
              key={item.id}
              className="block w-full rounded-md px-2 py-2 text-left text-xs hover:bg-brand-50"
              onClick={() => onChange(String(item.id))}
            >
              {item.name}
            </button>
          ))
        )}
        {resource.data && resource.data.totalPages > 1 && (
          <div className="mt-2 flex items-center justify-between border-t border-line pt-2 text-xs">
            <button
              disabled={page <= 1 || resource.refreshing}
              onClick={() => setPage(page - 1)}
            >
              {t("monitoring:previous")}
            </button>
            <span>
              {page}/{resource.data.totalPages}
            </span>
            <button
              disabled={page >= resource.data.totalPages || resource.refreshing}
              onClick={() => setPage(page + 1)}
            >
              {t("monitoring:next")}
            </button>
          </div>
        )}
      </div>
    </details>
  );
}
