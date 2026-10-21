import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import {
  Award,
  AlertCircle,
  RotateCcw,
  Search,
  Eye,
  BarChart3,
  Users,
  TrendingUp,
  History,
} from "lucide-react";
import { Button, Card, Input, SlidePanel } from "@/components/ui";
import { assessmentAdminApi } from "../api/assessmentAdminApi";
import { useProgramOptions } from "@/features/coordinator/hooks/useProgramOptions";
import { getApiErrorMessage } from "@/shared/api/getApiErrorMessage";
import { formatDate } from "@/shared/utils/date";
import { cn } from "@/shared/utils/cn";
import type { PlacementOverviewRow, PlacementProgressStatus } from "../types";

export function PlacementResultsPage() {
  const [status, setStatus] = useState<PlacementProgressStatus | "All">("All");
  const [programId, setProgramId] = useState<number | "All">("All");
  const [search, setSearch] = useState("");
  const [appliedSearch, setAppliedSearch] = useState("");
  const [page, setPage] = useState(1);
  const [selected, setSelected] = useState<PlacementOverviewRow | null>(null);

  const programsQuery = useProgramOptions();

  const overviewQuery = useQuery({
    queryKey: [
      "coord-placement-overview",
      status,
      appliedSearch,
      programId,
      page,
    ],
    queryFn: () =>
      assessmentAdminApi.getPlacementOverview({
        status: status === "All" ? undefined : status,
        search: appliedSearch || undefined,
        programId: programId === "All" ? undefined : programId,
        pageNumber: page,
        pageSize: 20,
      }),
  });

  const detailQuery = useQuery({
    queryKey: [
      "coord-placement-detail",
      selected?.studentId,
      selected?.attemptId,
    ],
    queryFn: () =>
      assessmentAdminApi.getStudentLatestResult(
        selected!.studentId,
        selected!.attemptId,
      ),
    enabled:
      selected !== null &&
      selected.attemptId !== null &&
      selected.status !== "InProgress" &&
      selected.status !== "NotStarted",
  });

  const { data: skillAreas } = useQuery({
    queryKey: ["skill-areas"],
    queryFn: assessmentAdminApi.getSkillAreas,
    staleTime: 10 * 60 * 1000,
    enabled: selected !== null,
  });

  const skillName = (id: string) =>
    skillAreas?.find((s) => String(s.id) === String(id))?.name ?? `Skill ${id}`;

  const historyQuery = useQuery({
    queryKey: ["coord-placement-history", selected?.studentId],
    queryFn: () =>
      assessmentAdminApi.getStudentPlacementHistory(selected!.studentId),
    enabled: selected !== null,
  });

  const summary = overviewQuery.data?.summary;
  const items = overviewQuery.data?.items ?? [];
  const totalPages = overviewQuery.data?.totalPages ?? 0;

  const statusLabel: Record<PlacementProgressStatus, string> = {
    NotStarted: "Not started",
    InProgress: "In progress",
    Completed: "Completed",
    Expired: "Expired",
  };

  const statusStyle: Record<PlacementProgressStatus, string> = {
    NotStarted: "bg-slate-100 text-slate-600 border-slate-200",
    InProgress: "bg-amber-50 text-amber-700 border-amber-200",
    Completed: "bg-emerald-50 text-emerald-700 border-emerald-200",
    Expired: "bg-red-50 text-red-700 border-red-200",
  };

  const applySearch = () => {
    setPage(1);
    setAppliedSearch(search.trim());
  };

  return (
    <div className="space-y-6 animate-in fade-in duration-200 text-left">
      <div className="rounded-3xl bg-white border border-slate-200/90 p-6 sm:p-8 shadow-2xs space-y-1">
        <span className="text-[11px] font-extrabold uppercase tracking-wider text-sky-600 block">
          Proficiency Placement
        </span>
        <h1 className="text-2xl sm:text-3xl font-black text-slate-900 tracking-tight flex items-center gap-2.5">
          <Award className="w-7 h-7 text-sky-600" /> Placement Results
        </h1>
        <p className="text-sm text-slate-500">
          Overview of all students who have completed initial evaluations —
          click on any student to view detailed breakdown.
        </p>
      </div>

      {/* Overview stats */}
      {overviewQuery.isLoading ? (
        <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
          {[0, 1, 2, 3].map((i) => (
            <div
              key={i}
              className="h-24 bg-slate-200 rounded-2xl animate-pulse"
            />
          ))}
        </div>
      ) : (
        summary && (
          <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
            <Card className="p-4">
              <p className="text-xs font-semibold text-slate-400 uppercase tracking-wide inline-flex items-center gap-1">
                <Users className="w-3.5 h-3.5" /> Total Students
              </p>
              <p className="text-2xl font-black text-slate-900 tabular-nums">
                {summary.totalStudents}
              </p>
            </Card>
            <Card className="p-4">
              <p className="text-xs font-semibold text-emerald-600 uppercase tracking-wide">
                Completed
              </p>
              <p className="text-2xl font-black text-emerald-700 tabular-nums">
                {summary.completedCount}
              </p>
            </Card>
            <Card className="p-4">
              <p className="text-xs font-semibold text-amber-600 uppercase tracking-wide">
                In Progress
              </p>
              <p className="text-2xl font-black text-amber-700 tabular-nums">
                {summary.inProgressCount + summary.notStartedCount}
              </p>
              <p className="text-[11px] text-slate-400">
                {summary.inProgressCount} taking · {summary.notStartedCount}{" "}
                pending
              </p>
            </Card>
            <Card className="p-4">
              <p className="text-xs font-semibold text-slate-400 uppercase tracking-wide inline-flex items-center gap-1">
                <TrendingUp className="w-3.5 h-3.5" /> Average Score
              </p>
              <p className="text-2xl font-black text-slate-900 tabular-nums">
                {summary.averagePercent}%
              </p>
            </Card>
          </div>
        )
      )}

      {/* Filters */}
      <div className="flex flex-col sm:flex-row flex-wrap gap-2 items-stretch sm:items-center">
        <div className="flex gap-2 flex-1 min-w-[240px]">
          <Input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && applySearch()}
            placeholder="Search student by name or email…"
          />
          <Button
            leadingIcon={<Search className="w-4 h-4" />}
            onClick={applySearch}
          >
            Search
          </Button>
        </div>
        <div className="flex items-center">
          <select
            value={programId}
            onChange={(e) => {
              setProgramId(
                e.target.value === "All" ? "All" : Number(e.target.value),
              );
              setPage(1);
            }}
            className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 focus:outline-none focus:ring-2 focus:ring-sky-500/20"
          >
            <option value="All">All Programs</option>
            {(programsQuery.data ?? []).map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>
        </div>
        <div className="flex gap-2 overflow-x-auto pb-1">
          {(
            ["All", "NotStarted", "InProgress", "Completed", "Expired"] as const
          ).map((value) => (
            <button
              key={value}
              onClick={() => {
                setStatus(value);
                setPage(1);
              }}
              className={cn(
                "px-3 py-1.5 rounded-full text-xs font-semibold border whitespace-nowrap",
                status === value
                  ? "bg-slate-800 text-white border-slate-800"
                  : "bg-white text-slate-600 border-slate-200 hover:border-slate-300",
              )}
            >
              {value === "All" ? "All statuses" : statusLabel[value]}
            </button>
          ))}
        </div>
      </div>

      {/* Table */}
      {overviewQuery.isLoading ? (
        <div className="h-64 bg-slate-200 rounded-3xl animate-pulse" />
      ) : overviewQuery.isError ? (
        <div className="rounded-3xl bg-white border border-red-200 p-8 text-center space-y-4">
          <AlertCircle className="w-10 h-10 text-red-500 mx-auto" />
          <p className="font-semibold text-slate-900">
            {getApiErrorMessage(
              overviewQuery.error,
              "Failed to load placement overview.",
            )}
          </p>
          <Button variant="outline" onClick={() => overviewQuery.refetch()}>
            <RotateCcw className="w-4 h-4" /> Try again
          </Button>
        </div>
      ) : items.length === 0 ? (
        <div className="rounded-3xl bg-white border border-slate-200 p-10 text-center">
          <p className="font-semibold text-slate-900">
            No student placement records found
          </p>
          <p className="text-sm text-slate-500 mt-1">
            Publish placement tests to allow students to take their assessment.
          </p>
        </div>
      ) : (
        <Card className="overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full min-w-[640px] text-sm">
              <thead>
                <tr className="text-left text-xs uppercase tracking-wide text-slate-400 border-b border-slate-100">
                  <th className="px-4 py-3 font-semibold">Student</th>
                  <th className="px-4 py-3 font-semibold">Status</th>
                  <th className="px-4 py-3 font-semibold">Latest Test</th>
                  <th className="px-4 py-3 font-semibold">Score</th>
                  <th className="px-4 py-3 font-semibold">Date</th>
                  <th className="px-4 py-3 font-semibold text-right">
                    Details
                  </th>
                </tr>
              </thead>
              <tbody>
                {items.map((row) => (
                  <tr
                    key={row.studentId}
                    role="button"
                    tabIndex={0}
                    className="border-b border-slate-50 last:border-0 hover:bg-slate-50/60 cursor-pointer"
                    onClick={() => setSelected(row)}
                    onKeyDown={(event) => {
                      if (event.key === "Enter" || event.key === " ") {
                        event.preventDefault();
                        setSelected(row);
                      }
                    }}
                  >
                    <td className="px-4 py-3">
                      <p className="font-semibold text-slate-900">
                        {row.fullName}
                      </p>
                      <p className="text-xs text-slate-400">{row.email}</p>
                    </td>
                    <td className="px-4 py-3">
                      <span
                        className={cn(
                          "text-[11px] font-bold px-2.5 py-0.5 rounded-full border",
                          statusStyle[row.status],
                        )}
                      >
                        {statusLabel[row.status]}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-xs text-slate-600 max-w-[220px] truncate">
                      {row.assessmentTitle ?? "No attempt"}
                    </td>
                    <td className="px-4 py-3">
                      {row.percent !== null ? (
                        <span className="tabular-nums font-bold text-slate-900">
                          {row.percent}%
                        </span>
                      ) : (
                        <span className="text-slate-400">—</span>
                      )}
                    </td>
                    <td className="px-4 py-3 text-slate-500 text-xs">
                      {row.testedAt ? formatDate(row.testedAt) : "—"}
                    </td>
                    <td className="px-4 py-3 text-right">
                      <Button size="sm" variant="ghost" title="View details">
                        <Eye className="w-4 h-4" />
                      </Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {totalPages > 1 && (
            <div className="flex items-center justify-between px-4 py-3 border-t border-slate-100 text-sm">
              <span className="text-slate-500">
                Page {overviewQuery.data?.pageNumber}/{totalPages} ·{" "}
                {overviewQuery.data?.totalCount} students
              </span>
              <div className="flex gap-2">
                <Button
                  size="sm"
                  variant="outline"
                  disabled={page <= 1}
                  onClick={() => setPage((p) => p - 1)}
                >
                  Previous
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  disabled={page >= totalPages}
                  onClick={() => setPage((p) => p + 1)}
                >
                  Next
                </Button>
              </div>
            </div>
          )}
        </Card>
      )}

      {/* Detail slide-over */}
      <SlidePanel
        isOpen={selected !== null}
        onClose={() => setSelected(null)}
        title={selected ? `${selected.fullName} — Placement Details` : ""}
        width="max-w-md md:max-w-2xl"
      >
        {selected && (
          <div className="p-5 space-y-5">
            {selected.status === "NotStarted" ||
            selected.status === "InProgress" ? (
              <div className="rounded-2xl bg-slate-50 border border-slate-200 p-5 text-center space-y-2">
                <p className="font-bold text-slate-900">
                  {statusLabel[selected.status]}
                </p>
                <p className="text-sm text-slate-500">
                  {selected.status === "NotStarted"
                    ? "Student has not started the latest placement assessment."
                    : "Student has started but not completed the placement assessment yet."}
                </p>
                {selected.assessmentTitle && (
                  <p className="text-xs text-slate-400">
                    {selected.assessmentTitle}
                  </p>
                )}
              </div>
            ) : detailQuery.isLoading ? (
              <div className="h-40 bg-slate-200 rounded-2xl animate-pulse" />
            ) : detailQuery.data ? (
              <>
                <div className="rounded-2xl bg-white border border-slate-200 p-5 shadow-2xs space-y-3">
                  <div className="flex items-center justify-between gap-3 border-b border-slate-100 pb-3">
                    <div className="min-w-0">
                      <h3 className="font-bold text-slate-900 text-base truncate">
                        {selected.fullName}
                      </h3>
                      <p className="text-xs text-slate-500 truncate">
                        {selected.email}
                      </p>
                    </div>
                    <div className="text-right shrink-0">
                      <p className="text-2xl font-black text-slate-900 tabular-nums">
                        {detailQuery.data.totalScore}
                        <span className="text-sm font-semibold text-slate-400">
                          /{detailQuery.data.maxScore}
                        </span>
                      </p>
                      <p className="text-xs font-semibold text-sky-700">
                        {detailQuery.data.percent}% total score
                      </p>
                    </div>
                  </div>

                  {(() => {
                    const entries = Object.entries(
                      detailQuery.data.skillScores,
                    );
                    const sorted = [...entries].sort(
                      (a, b) => b[1].percent - a[1].percent,
                    );
                    const top =
                      sorted.length > 0 && sorted[0][1].percent >= 60
                        ? sorted[0]
                        : null;
                    const weak =
                      sorted.length > 0 &&
                      sorted[sorted.length - 1][1].percent < 60
                        ? sorted[sorted.length - 1]
                        : null;
                    if (!top && !weak) return null;
                    return (
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs pt-1">
                        {top && (
                          <div className="rounded-xl bg-emerald-50/80 p-2.5 text-emerald-800 border border-emerald-100">
                            💪 <strong>Strongest:</strong> {skillName(top[0])} (
                            {top[1].percent}%)
                          </div>
                        )}
                        {weak && (
                          <div className="rounded-xl bg-amber-50/80 p-2.5 text-amber-800 border border-amber-100">
                            🎯 <strong>Focus area:</strong> {skillName(weak[0])}{" "}
                            ({weak[1].percent}%)
                          </div>
                        )}
                      </div>
                    );
                  })()}
                </div>
                <div className="space-y-3 rounded-2xl bg-white border border-slate-200 p-4 shadow-2xs">
                  <h4 className="font-bold text-slate-900 text-sm inline-flex items-center gap-1.5">
                    <BarChart3 className="w-4 h-4 text-sky-600" /> Skill
                    Breakdown
                  </h4>
                  {Object.entries(detailQuery.data.skillScores).map(
                    ([skillId, s]) => (
                      <div key={skillId} className="space-y-1 min-w-0">
                        <div className="flex justify-between items-center gap-2 text-xs">
                          <span className="font-semibold text-slate-700 break-words min-w-0">
                            {skillName(skillId)}
                          </span>
                          <div className="flex items-center gap-1.5 shrink-0">
                            <span
                              className={cn(
                                "text-[10px] font-bold px-1.5 py-0.5 rounded border",
                                s.percent >= 70
                                  ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                                  : s.percent >= 50
                                    ? "bg-sky-50 text-sky-700 border-sky-200"
                                    : "bg-amber-50 text-amber-700 border-amber-200",
                              )}
                            >
                              {s.percent >= 70
                                ? "Solid"
                                : s.percent >= 50
                                  ? "Developing"
                                  : "Needs support"}
                            </span>
                            <span className="tabular-nums text-slate-500 font-medium">
                              {s.earned}/{s.max} ({s.percent}%)
                            </span>
                          </div>
                        </div>
                        <div className="h-2 rounded-full bg-slate-100 overflow-hidden">
                          <div
                            className={cn(
                              "h-full rounded-full transition-all",
                              s.percent >= 70
                                ? "bg-emerald-500"
                                : s.percent >= 50
                                  ? "bg-sky-500"
                                  : "bg-amber-500",
                            )}
                            style={{ width: `${Math.min(100, s.percent)}%` }}
                          />
                        </div>
                      </div>
                    ),
                  )}
                </div>
              </>
            ) : (
              <p className="text-sm text-slate-500">Failed to load details.</p>
            )}

            {historyQuery.data && historyQuery.data.length > 1 && (
              <div className="space-y-2 rounded-2xl bg-white border border-slate-200 p-4 shadow-2xs">
                <h4 className="font-bold text-slate-900 text-sm inline-flex items-center gap-1.5">
                  <History className="w-4 h-4 text-sky-600" /> Assessment
                  History ({historyQuery.data.length})
                </h4>
                {historyQuery.data.map((h) => (
                  <div
                    key={h.attemptId}
                    className="flex items-center justify-between gap-2 text-xs rounded-xl border border-slate-200 px-3 py-2 min-w-0"
                  >
                    <span className="font-medium text-slate-700 break-words min-w-0">
                      {h.assessmentTitle}
                    </span>
                    <span className="tabular-nums text-slate-500 shrink-0">
                      {h.percent}% · {formatDate(h.testedAt)}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </SlidePanel>
    </div>
  );
}
