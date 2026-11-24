import { useState } from "react";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { BookOpen, Search } from "lucide-react";
import { translate as tr } from "@/shared/i18n/config";
import { normalizeApiError } from "@/shared/api/apiError";
import { cn } from "@/shared/utils/cn";
import { useDebounce } from "@/shared/hooks/useDebounce";
import { ErrorState, SkeletonState } from "@/components/common/AsyncStates";
import Pagination from "@/components/common/Pagination";
import { mentorText } from "@/features/mentor/i18n";
import { assignmentsApi } from "@/features/assignments/api/assignmentsApi";
import type { AssignmentStatus } from "@/features/assignments/types";
import ViewShell from "@/features/hope-school/components/class-workspace/ViewShell";
import AdminAssignmentCard from "./AdminAssignmentCard";

const PAGE_SIZE = 20;

/** Class-wide assignments for the Admin, read-only: filter by status, search by title, page through. */
export default function AdminClassAssignmentsView({
  classId,
}: {
  classId: number;
}) {
  const [status, setStatus] = useState<AssignmentStatus | "">("");
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const debounced = useDebounce(search.trim(), 300);

  const query = useQuery({
    queryKey: [
      "admin-class-workspace",
      "assignments",
      classId,
      status,
      debounced,
      page,
    ],
    queryFn: ({ signal }) =>
      assignmentsApi.list(
        {
          classId,
          status: status || undefined,
          search: debounced || undefined,
          pageNumber: page,
          pageSize: PAGE_SIZE,
        },
        { signal },
      ),
    placeholderData: keepPreviousData,
  });
  const data = query.data;
  const totalPages = data?.totalPages || 1;

  const tabs: { id: AssignmentStatus | ""; label: string }[] = [
    { id: "", label: mentorText("all") },
    { id: "Draft", label: mentorText("drafts") },
    { id: "Published", label: mentorText("published") },
    { id: "Closed", label: mentorText("closed") },
  ];

  return (
    <ViewShell
      meta={
        data
          ? `${data.totalCount} ${
              data.totalCount === 1
                ? mentorText("assignment")
                : mentorText("assignments")
            }`
          : undefined
      }
      title={mentorText("classAssignments")}
      description={tr("admin:classWorkspace.assignmentsIntro")}
    >
      <div className="flex flex-col justify-between gap-3 md:flex-row md:items-center">
        <div className="flex items-center gap-1 overflow-x-auto rounded-xl border border-line bg-surface-2/60 p-1">
          {tabs.map((tab) => (
            <button
              key={tab.id}
              type="button"
              aria-pressed={status === tab.id}
              onClick={() => {
                setStatus(tab.id);
                setPage(1);
              }}
              className={cn(
                "shrink-0 rounded-lg px-3 py-1.5 text-xs font-bold transition-all",
                status === tab.id
                  ? "bg-surface text-ink shadow-xs"
                  : "text-ink-muted hover:bg-surface/50 hover:text-ink",
              )}
            >
              {tab.label}
            </button>
          ))}
        </div>
        <div className="relative min-w-0 md:w-72">
          <Search
            className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-ink-muted"
            aria-hidden
          />
          <input
            type="text"
            maxLength={255}
            value={search}
            onChange={(event) => {
              setSearch(event.target.value);
              setPage(1);
            }}
            aria-label={mentorText("searchAssignments")}
            placeholder={mentorText("searchAssignments")}
            className="w-full rounded-xl border border-line bg-surface py-1.5 pl-8 pr-3 text-base text-ink placeholder:text-ink-muted focus:border-brand-600 focus:outline-none focus:ring-2 focus:ring-brand-500/20 md:text-xs"
          />
        </div>
      </div>

      {query.isPending ? (
        <SkeletonState />
      ) : query.isError ? (
        <ErrorState
          error={normalizeApiError(query.error)}
          onRetry={() => void query.refetch()}
        />
      ) : data && data.items.length === 0 ? (
        <div className="my-2 rounded-xl border border-dashed border-line bg-surface-2/30 p-8 text-center">
          <BookOpen className="mx-auto mb-3 h-10 w-10 text-ink-muted" />
          <h3 className="text-base font-bold text-ink">
            {mentorText("noAssignmentsFound")}
          </h3>
        </div>
      ) : data ? (
        <>
          <ul className="grid grid-cols-1 gap-3.5">
            {data.items.map((assignment) => (
              <AdminAssignmentCard
                key={assignment.id}
                assignment={assignment}
              />
            ))}
          </ul>
          <Pagination
            page={page}
            totalPages={totalPages}
            totalCount={data.totalCount}
            pageSize={PAGE_SIZE}
            onChange={setPage}
            hideOnSinglePage
          />
        </>
      ) : null}
    </ViewShell>
  );
}
