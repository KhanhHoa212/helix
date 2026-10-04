import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Link, useSearchParams } from "react-router-dom";
import { ArrowLeft, RefreshCw } from "lucide-react";
import { Button } from "@/components/ui";
import { useAuth } from "@/features/auth/AuthContext";
import { dashboardApi } from "@/features/coordinator/api/dashboardApi";
import { coordinatorQueryKeys } from "@/features/coordinator/queryKeys";
import { coordinatorRoutes } from "@/features/coordinator/routes";
import { sessionsApi } from "@/features/sessions/api/sessionsApi";
import { useImportBatches } from "@/features/student-imports/hooks/useStudentImports";
import { useApiResource } from "@/shared/hooks/useApiResource";
import {
  dateLabel,
  sampleClasses,
  selectSampleClasses,
  vietnamDate,
} from "@/features/coordinator/dashboard-preview/sampleData";
import {
  EvidencePanel,
  SectionTitle,
  SourceTag,
  type PreviewEvidence,
} from "@/features/coordinator/components/dashboard-preview/PreviewPrimitives";
import {
  AgendaWidget,
  AttentionWidget,
  ExecutiveSummary,
  IntakeWidget,
  ProgramSnapshot,
  PreparationWidget,
} from "@/features/coordinator/components/dashboard-preview/OperationsWidgets";
import {
  CapacityChart,
  LearningCharts,
  WeeklySessions,
} from "@/features/coordinator/components/dashboard-preview/LearningCharts";
import {
  ComparisonWidget,
  HealthWidget,
  MentorWidget,
  SupportWidget,
} from "@/features/coordinator/components/dashboard-preview/MonitoringWidgets";

export default function CoordinatorDashboardPreviewPage() {
  const { user } = useAuth();
  const [searchParams, setSearchParams] = useSearchParams();
  const requestedProgram = searchParams.get("sampleProgram") ?? "";
  const initialProgram = sampleClasses.some(
    (item) => item.program === requestedProgram,
  )
    ? requestedProgram
    : "";
  const requestedCourse = searchParams.get("sampleCourse") ?? "";
  const initialCourse = selectSampleClasses(initialProgram, "").some(
    (item) => item.course === requestedCourse,
  )
    ? requestedCourse
    : "";
  const [program, setProgram] = useState(initialProgram);
  const [course, setCourse] = useState(initialCourse);
  const [weeks, setWeeks] = useState(
    searchParams.get("sampleWeeks") === "4" ? 4 : 8,
  );
  const updateSampleScope = (
    nextProgram: string,
    nextCourse: string,
    nextWeeks: number,
  ) => {
    // Controlled inputs update immediately, even while the router commits its URL transition.
    setProgram(nextProgram);
    setCourse(nextCourse);
    setWeeks(nextWeeks);
    const next = new URLSearchParams(searchParams);
    for (const [key, value] of [
      ["sampleProgram", nextProgram],
      ["sampleCourse", nextCourse],
      ["sampleWeeks", nextWeeks === 4 ? "4" : ""],
    ]) {
      if (value) next.set(key, value);
      else next.delete(key);
    }
    setSearchParams(next, { replace: true });
  };
  const [agendaMode, setAgendaMode] = useState<"today" | "next">("today");
  const [now, setNow] = useState(() => new Date());
  const [evidence, setEvidence] = useState<PreviewEvidence | null>(null);
  const [trigger, setTrigger] = useState<HTMLElement | null>(null);
  const today = vietnamDate(now);
  const nextWeek = new Date(
    new Date(`${today}T00:00:00Z`).getTime() + 6 * 86400000,
  )
    .toISOString()
    .slice(0, 10);
  const scope = useMemo(
    () => selectSampleClasses(program, course),
    [program, course],
  );
  const courses = [
    ...new Set(selectSampleClasses(program, "").map((item) => item.course)),
  ];
  const overview = useApiResource(
    (signal) => dashboardApi.overview({ signal }),
    [],
    { queryKey: coordinatorQueryKeys.programs.overview },
  );
  const agenda = useQuery({
    queryKey: ["sessions", "dashboard-preview", user?.id, today, agendaMode],
    queryFn: ({ signal }) =>
      sessionsApi.list(
        {
          fromDate: today,
          toDate: agendaMode === "today" ? today : nextWeek,
          status: "Upcoming",
          notStartedOnly: true,
          pageNumber: 1,
          pageSize: 5,
        },
        { signal },
      ),
    enabled: Boolean(user),
  });
  const imports = useImportBatches({
    status: "Pending",
    pageNumber: 1,
    pageSize: 3,
  });
  const liveOverview = {
    data: overview.data,
    loading: overview.loading,
    error: Boolean(overview.error),
    retry: overview.reload,
  };
  const liveAgenda = {
    data: agenda.data,
    loading: agenda.isPending,
    error: agenda.isError,
    retry: () => {
      void agenda.refetch();
    },
  };
  const liveImports = {
    data: imports.data,
    loading: imports.isPending,
    error: imports.isError,
    retry: () => {
      void imports.refetch();
    },
  };
  const inspect = (value: PreviewEvidence, element: HTMLElement) => {
    setTrigger(element);
    setEvidence(value);
  };
  const refreshing =
    overview.refreshing || agenda.isFetching || imports.isFetching;
  const selectClass =
    "h-9 rounded-lg border border-line bg-white px-3 text-xs text-brand-950 focus-visible:outline-brand-600";

  return (
    <div className="space-y-5 pb-10" data-dashboard-preview="true">
      <header className="flex items-center justify-between gap-6 pt-1">
        <div>
          <Link
            to={coordinatorRoutes.overview}
            className="mb-3 inline-flex items-center gap-1.5 text-xs font-semibold text-brand-700 hover:underline"
          >
            <ArrowLeft size={13} /> Current dashboard
          </Link>
          <div className="flex items-center gap-3">
            <h1 className="text-[28px] font-bold tracking-tight text-brand-950">
              Academic operations
            </h1>
            <span className="rounded-full border border-line bg-white px-2.5 py-1 text-[10px] font-semibold text-ink-muted">
              Design preview
            </span>
          </div>
          <p className="mt-1 text-sm text-ink-muted">
            Understand delivery. Spot changes. Decide what to do next.
          </p>
        </div>
        <div className="text-right">
          <Button
            variant="secondary"
            size="sm"
            icon={RefreshCw}
            disabled={refreshing}
            onClick={() => {
              setNow(new Date());
              overview.reload();
              void agenda.refetch();
              void imports.refetch();
            }}
          >
            {refreshing ? "Refreshing live data…" : "Refresh live data"}
          </Button>
          <p className="mt-2 text-[10px] text-ink-subtle">
            {overview.data
              ? `Overview as of ${new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Ho_Chi_Minh", dateStyle: "medium", timeStyle: "short" }).format(new Date(overview.data.asOfUtc))} · Vietnam time`
              : "Overview timestamp unavailable"}
          </p>
        </div>
      </header>
      <div className="flex items-center justify-between gap-5 rounded-xl border border-brand-100 bg-brand-50 px-4 py-3 text-xs">
        <p className="leading-relaxed text-brand-900">
          <strong>Live operations + sample learning analytics.</strong> Sample
          records are fictional, read-only and never replace a failed API
          response.
        </p>
        <div className="flex shrink-0 items-center gap-3">
          <SourceTag live />
          <span className="text-ink-subtle">Systemwide</span>
          <SourceTag />
          <span className="text-ink-subtle">Filtered cohort</span>
        </div>
      </div>
      <nav
        className="flex items-center gap-6 border-b border-line pb-3 text-xs font-semibold text-ink-muted"
        aria-label="Dashboard sections"
      >
        {["Operations", "Learning", "Monitoring", "Support"].map((label) => (
          <a
            className="hover:text-brand-700 focus-visible:outline-brand-600"
            key={label}
            href={`#dashboard-${label.toLowerCase()}`}
          >
            {label}
          </a>
        ))}
      </nav>
      <SectionTitle
        id="dashboard-operations"
        label="Operations"
        detail="Live · systemwide · current week"
      />
      <ExecutiveSummary resource={liveOverview} />
      <div className="grid grid-cols-[minmax(0,7fr)_minmax(0,5fr)] gap-5">
        <AttentionWidget resource={liveOverview} />
        <AgendaWidget
          resource={liveAgenda}
          today={today}
          mode={agendaMode}
          onMode={setAgendaMode}
        />
      </div>
      <ProgramSnapshot resource={liveOverview} />
      <PreparationWidget resource={liveOverview} />
      <div className="flex items-center justify-between gap-5 rounded-xl border border-line bg-white px-4 py-3">
        <div className="flex items-center gap-2">
          <SourceTag />
          <span className="text-xs font-semibold text-brand-950">
            Learning analytics scope
          </span>
          <span className="text-[11px] text-ink-subtle">
            {scope.length} fictional classes · Live widgets stay systemwide
          </span>
        </div>
        <div className="flex items-center gap-2">
          <label className="sr-only" htmlFor="sample-program">
            Sample program
          </label>
          <select
            id="sample-program"
            className={selectClass}
            value={program}
            onChange={(event) => {
              updateSampleScope(event.target.value, "", weeks);
            }}
          >
            <option value="">All sample programs</option>
            {[...new Set(sampleClasses.map((item) => item.program))].map(
              (name) => (
                <option key={name}>{name}</option>
              ),
            )}
          </select>
          <label className="sr-only" htmlFor="sample-course">
            Sample course
          </label>
          <select
            id="sample-course"
            className={selectClass}
            value={course}
            onChange={(event) =>
              updateSampleScope(program, event.target.value, weeks)
            }
          >
            <option value="">All sample courses</option>
            {courses.map((name) => (
              <option key={name}>{name}</option>
            ))}
          </select>
          <label className="sr-only" htmlFor="sample-period">
            Sample analytics period
          </label>
          <select
            id="sample-period"
            className={selectClass}
            value={weeks}
            onChange={(event) =>
              updateSampleScope(program, course, Number(event.target.value))
            }
          >
            <option value={4}>Last 4 sample weeks</option>
            <option value={8}>Last 8 sample weeks</option>
          </select>
        </div>
      </div>
      <SectionTitle
        id="dashboard-learning"
        label="Learning engagement"
        detail={`${dateLabel(sampleClasses[0].weeks.at(-weeks)!.week, true)} – ${dateLabel("2026-10-04", true)} 2026 · sample period`}
      />
      <LearningCharts classes={scope} weeks={weeks} />
      <div className="grid grid-cols-2 gap-5">
        <WeeklySessions resource={liveOverview} />
        <CapacityChart classes={scope} inspect={inspect} />
      </div>
      <SectionTitle
        id="dashboard-monitoring"
        label="Academic monitoring"
        detail="Compare entities, then inspect evidence"
      />
      <ComparisonWidget classes={scope} weeks={weeks} inspect={inspect} />
      <div className="grid grid-cols-[minmax(0,4fr)_minmax(0,8fr)] gap-5">
        <HealthWidget classes={scope} weeks={weeks} inspect={inspect} />
        <SupportWidget classes={scope} inspect={inspect} />
      </div>
      <SectionTitle
        id="dashboard-support"
        label="Team & pending work"
        detail="Coordinate follow-up without mistaking workload for availability"
      />
      <div className="grid grid-cols-[minmax(0,7fr)_minmax(0,5fr)] gap-5">
        <MentorWidget classes={scope} inspect={inspect} />
        <IntakeWidget resource={liveImports} />
      </div>
      <footer className="border-t border-line pt-4 text-[11px] leading-relaxed text-ink-subtle">
        Preview only · existing role permissions and operational workflows are
        unchanged. Learning, health and support analytics require dedicated
        Coordinator read models before production use. No sample identifier is
        sent to an API.
      </footer>
      <EvidencePanel
        evidence={evidence}
        trigger={trigger}
        onClose={() => setEvidence(null)}
      />
    </div>
  );
}
