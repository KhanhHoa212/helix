import { useState } from "react";
import { useSearchParams } from "react-router-dom";
import { ChevronDown } from "lucide-react";
import { programsApi } from "@/features/coordinator/api/programsApi";
import { coursesApi } from "@/features/coordinator/api/coursesApi";
import { useApiResource } from "@/shared/hooks/useApiResource";
import { readMonitoringScope } from "@/features/coordinator/types/monitoring";
import { Button } from "@/components/ui";

export function MonitoringScopeFilters({
  period = false,
}: {
  period?: boolean;
}) {
  const [params, setParams] = useSearchParams();
  const scope = readMonitoringScope(params);
  const update = (key: string, value: string) => {
    const next = new URLSearchParams(params);
    if (value) next.set(key, value);
    else next.delete(key);
    next.delete("page");
    if (key === "programId") next.delete("courseId");
    setParams(next, { replace: true, preventScrollReset: true });
  };
  return (
    <section
      aria-label="Live monitoring scope"
      className="flex items-center gap-3 rounded-xl border border-line bg-white px-4 py-3"
    >
      <span className="mr-auto text-xs font-semibold text-brand-950">
        Live scope
      </span>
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
      {period && (
        <select
          aria-label="Live analytics period"
          value={scope.weeks}
          onChange={(e) => update("weeks", e.target.value)}
          className="h-9 rounded-lg border border-line px-3 text-xs"
        >
          <option value={4}>Last 4 weeks</option>
          <option value={8}>Last 8 weeks</option>
        </select>
      )}
      <Button
        variant="ghost"
        size="sm"
        onClick={() => {
          const next = new URLSearchParams(params);
          ["programId", "courseId", "page"].forEach((key) => next.delete(key));
          setParams(next, { replace: true, preventScrollReset: true });
        }}
      >
        Clear scope
      </Button>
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
    <details className="group relative">
      <summary
        aria-label={`Choose live ${kind}`}
        className="flex cursor-pointer list-none items-center justify-between gap-2 rounded-lg border border-line bg-white px-3 py-2 text-xs text-brand-950 transition hover:border-brand-600/40 focus-visible:outline-brand-600 [&::-webkit-details-marker]:hidden"
      >
        <span>
          {selected
            ? (label ??
              `${kind === "program" ? "Program" : "Course"} #${selected}`)
            : `All ${kind}s`}
        </span>
        <ChevronDown
          size={14}
          className="shrink-0 text-ink-muted transition-transform group-open:rotate-180"
        />
      </summary>
      <div className="absolute right-0 top-full z-30 mt-2 w-80 rounded-xl border border-line bg-white p-3 shadow-md">
        <input
          aria-label={`Search live ${kind}s`}
          value={search}
          onChange={(e) => {
            setSearch(e.target.value);
            setPage(1);
          }}
          className="mb-2 w-full rounded-md border border-line px-3 py-2 text-xs"
          placeholder={`Search ${kind}s…`}
        />
        <button
          className="block w-full px-2 py-2 text-left text-xs font-semibold text-brand-700"
          onClick={() => onChange("")}
        >
          All {kind}s
        </button>
        {resource.loading ? (
          <p role="status" className="p-2 text-xs">
            Loading options…
          </p>
        ) : resource.error ? (
          <p role="alert" className="p-2 text-xs">
            Options unavailable.{" "}
            <button onClick={resource.reload} className="underline">
              Retry
            </button>
          </p>
        ) : resource.data?.items.length === 0 ? (
          <p className="p-2 text-xs">No matching {kind}s.</p>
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
              Previous
            </button>
            <span>
              {page}/{resource.data.totalPages}
            </span>
            <button
              disabled={page >= resource.data.totalPages || resource.refreshing}
              onClick={() => setPage(page + 1)}
            >
              Next
            </button>
          </div>
        )}
      </div>
    </details>
  );
}
