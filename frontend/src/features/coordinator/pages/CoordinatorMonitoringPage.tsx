import { useMemo, useState } from "react";
import {
  Activity,
  ChevronDown,
  GraduationCap,
  LifeBuoy,
  Sparkles,
  type LucideIcon,
} from "lucide-react";
import {
  Link,
  Navigate,
  useLocation,
  useParams,
  useSearchParams,
} from "react-router-dom";
import { coordinatorRoutes } from "@/features/coordinator/routes";
import {
  sampleClasses,
  selectSampleClasses,
  dateLabel,
} from "@/features/coordinator/dashboard-preview/sampleData";
import { DashboardHeader } from "@/features/coordinator/components/dashboard-preview/DashboardHeader";
import {
  EvidencePanel,
  SourceTag,
  type PreviewEvidence,
} from "@/features/coordinator/components/dashboard-preview/PreviewPrimitives";
import {
  HealthWidget,
  SupportWidget,
} from "@/features/coordinator/components/dashboard-preview/MonitoringWidgets";
import { dashboardApi } from "@/features/coordinator/api/dashboardApi";
import { useApiResource } from "@/shared/hooks/useApiResource";
import { MonitoringScopeFilters } from "@/features/coordinator/components/monitoring/MonitoringScopeFilters";
import { readMonitoringScope } from "@/features/coordinator/types/monitoring";
import { LiveOperations } from "@/features/coordinator/components/monitoring/LiveOperations";
import { LiveLearning } from "@/features/coordinator/components/monitoring/LiveLearning";
import { LiveStudentEvidence } from "@/features/coordinator/components/monitoring/LiveStudentEvidence";
import {
  demoLearning,
  demoOperations,
  demoStudents,
} from "@/features/coordinator/components/monitoring/demoData";

const noop = () => undefined;
const demoResource = <T,>(data: T) => ({
  data,
  loading: false,
  error: false,
  retry: noop,
});

const tabs: ReadonlyArray<{
  key: "operations" | "learning" | "students";
  label: string;
  description: string;
  icon: LucideIcon;
}> = [
  {
    key: "operations",
    label: "Operations",
    description: "Delivery setup, capacity and teaching load",
    icon: Activity,
  },
  {
    key: "learning",
    label: "Learning",
    description: "Attendance, submitted work and grading queues",
    icon: GraduationCap,
  },
  {
    key: "students",
    label: "Student support",
    description: "Evidence for learner support and class health",
    icon: LifeBuoy,
  },
];

function readSampleScope(params: URLSearchParams) {
  const requestedProgram = params.get("sampleProgram") ?? "";
  const program = sampleClasses.some(
    (item) => item.program === requestedProgram,
  )
    ? requestedProgram
    : "";
  const requestedCourse = params.get("sampleCourse") ?? "";
  const course = selectSampleClasses(program, "").some(
    (item) => item.course === requestedCourse,
  )
    ? requestedCourse
    : "";
  return { program, course, weeks: params.get("sampleWeeks") === "4" ? 4 : 8 };
}

export default function CoordinatorMonitoringPage() {
  const { tab = "operations" } = useParams();
  const location = useLocation();
  const [params, setParams] = useSearchParams();
  const liveScope = readMonitoringScope(params);
  const demo = params.get("demo") === "1";
  const toggleDemo = () => {
    const next = new URLSearchParams(params);
    if (demo) next.delete("demo");
    else next.set("demo", "1");
    next.delete("page");
    setParams(next, { replace: true, preventScrollReset: true });
  };
  const operations = useApiResource(
    (signal) => dashboardApi.operations(liveScope, { signal }),
    [liveScope],
    {
      queryKey: ["coordinator", "monitoring", "operations", liveScope],
      enabled: tab === "operations" && !demo,
    },
  );
  const learning = useApiResource(
    (signal) => dashboardApi.learning(liveScope, { signal }),
    [liveScope],
    {
      queryKey: ["coordinator", "monitoring", "learning", liveScope],
      enabled: tab === "learning" && !demo,
    },
  );
  const students = useApiResource(
    (signal) => dashboardApi.students(liveScope, { signal }),
    [liveScope],
    {
      queryKey: ["coordinator", "monitoring", "students", liveScope],
      enabled: tab === "students" && !demo,
    },
  );
  const current =
    tab === "operations"
      ? operations
      : tab === "learning"
        ? learning
        : students;
  const [evidence, setEvidence] = useState<PreviewEvidence | null>(null);
  const [trigger, setTrigger] = useState<HTMLElement | null>(null);
  const search = params.toString();
  const [selection, setSelection] = useState(() => ({
    search,
    ...readSampleScope(params),
  }));
  // Immediate controlled-input updates avoid losing the parent in rapid changes.
  // Reconcile URL navigation/back changes without an effect loop.
  if (selection.search !== search)
    setSelection({ search, ...readSampleScope(params) });
  const { program, course, weeks } = selection;
  const scope = useMemo(
    () => selectSampleClasses(program, course),
    [program, course],
  );
  const courses = [
    ...new Set(selectSampleClasses(program, "").map((item) => item.course)),
  ];
  const inspect = (value: PreviewEvidence, element: HTMLElement) => {
    setTrigger(element);
    setEvidence(value);
  };
  const updateScope = (
    nextProgram: string,
    nextCourse: string,
    nextWeeks: number,
  ) => {
    setSelection({
      search,
      program: nextProgram,
      course: nextCourse,
      weeks: nextWeeks,
    });
    const next = new URLSearchParams(params);
    for (const [key, value] of [
      ["sampleProgram", nextProgram],
      ["sampleCourse", nextCourse],
      ["sampleWeeks", nextWeeks === 4 ? "4" : ""],
    ]) {
      if (value) next.set(key, value);
      else next.delete(key);
    }
    setParams(next, { replace: true, preventScrollReset: true });
  };
  const selectClass =
    "h-9 rounded-lg border border-line bg-white px-3 text-xs text-brand-950 focus-visible:outline-brand-600";
  if (!tabs.some((item) => item.key === tab))
    return (
      <Navigate
        to={`${coordinatorRoutes.monitoring}${location.search}`}
        replace
      />
    );
  const activeTab = tabs.find((item) => item.key === tab)!;
  return (
    <div className="space-y-5 pb-10" data-coordinator-monitoring={tab}>
      <DashboardHeader
        title="Monitoring"
        description="Compare delivery and learning signals. Inspect evidence before acting."
        asOf={current.error ? undefined : current.data?.asOfUtc}
        refreshing={current.loading || current.refreshing}
        onRefresh={current.reload}
        demo={demo}
      />
      <div
        className={`flex items-center justify-between gap-6 rounded-2xl border px-5 py-3.5 text-xs ${demo ? "border-[#ddd3fa] bg-gradient-to-r from-[#f4f0ff] to-white text-[#43308f]" : "border-brand-100 bg-gradient-to-r from-brand-50 to-white text-brand-900"}`}
      >
        <p className="flex items-center gap-2.5">
          {demo && (
            <Sparkles size={15} className="shrink-0" aria-hidden="true" />
          )}
          <span>
            {demo ? (
              <>
                <strong>Demo data is on.</strong> Every figure below is
                fictional and for UX review only. Program/course scope filters
                are not applied; period and paging still work.
              </>
            ) : (
              <>
                <strong>Live operations and learning evidence.</strong> Risk
                labels and Class Health remain illustrative samples; no live
                risk score or intervention workflow is introduced.
              </>
            )}
          </span>
        </p>
        <Link
          to={coordinatorRoutes.overview}
          className="shrink-0 font-semibold hover:underline"
        >
          Back to Overview →
        </Link>
      </div>
      <div className="flex items-end justify-between gap-6">
        <nav
          className="inline-flex gap-1 rounded-2xl bg-brand-50/70 p-1"
          aria-label="Monitoring views"
        >
          {tabs.map((item) => {
            const Icon = item.icon;
            const query = new URLSearchParams(params);
            query.delete("page");
            return (
              <Link
                key={item.key}
                to={`${coordinatorRoutes.monitoringTab(item.key)}${query.size ? `?${query}` : ""}`}
                aria-current={tab === item.key ? "page" : undefined}
                className={`inline-flex items-center gap-2 rounded-xl px-4 py-2 text-sm font-semibold transition-all motion-reduce:transition-none focus-visible:outline-brand-600 ${tab === item.key ? "bg-white text-brand-900 shadow-[0_2px_10px_rgb(6,43,74,0.1)]" : "text-ink-muted hover:text-brand-700"}`}
              >
                <Icon size={15} aria-hidden="true" />
                {item.label}
              </Link>
            );
          })}
        </nav>
        <button
          type="button"
          role="switch"
          aria-checked={demo}
          onClick={toggleDemo}
          className="inline-flex items-center gap-2.5 rounded-full border border-line bg-white py-1.5 pl-3 pr-2 text-xs font-semibold text-brand-950 transition hover:border-[#b9a6f5] focus-visible:outline-brand-600"
        >
          <Sparkles size={13} className="text-[#7c5ce0]" aria-hidden="true" />
          Demo data
          <span
            className={`relative h-5 w-9 rounded-full transition-colors ${demo ? "bg-[#7c5ce0]" : "bg-[#cbd8e2]"}`}
          >
            <span
              className={`absolute top-0.5 h-4 w-4 rounded-full bg-white shadow transition-all ${demo ? "left-[18px]" : "left-0.5"}`}
            />
          </span>
        </button>
      </div>
      <h2 className="text-xl font-bold tracking-tight text-brand-950">
        {activeTab.description}
      </h2>
      <MonitoringScopeFilters period={tab !== "operations"} />
      {tab === "operations" && (
        <LiveOperations
          demo={demo}
          resource={
            demo
              ? demoResource(demoOperations(liveScope))
              : {
                  data: operations.data,
                  loading: operations.loading,
                  error: Boolean(operations.error),
                  retry: operations.reload,
                }
          }
        />
      )}
      {tab === "learning" && (
        <LiveLearning
          demo={demo}
          resource={
            demo
              ? demoResource(demoLearning(liveScope))
              : {
                  data: learning.data,
                  loading: learning.loading,
                  error: Boolean(learning.error),
                  retry: learning.reload,
                }
          }
        />
      )}
      {tab === "students" && (
        <LiveStudentEvidence
          demo={demo}
          resource={
            demo
              ? demoResource(demoStudents(liveScope))
              : {
                  data: students.data,
                  loading: students.loading,
                  error: Boolean(students.error),
                  retry: students.reload,
                }
          }
          inspect={inspect}
        />
      )}
      {tab === "students" && (
        <details className="group rounded-xl border border-line bg-white p-4">
          <summary className="flex cursor-pointer list-none items-center justify-between text-sm font-semibold text-brand-700 hover:text-brand-900 focus-visible:outline-brand-600 [&::-webkit-details-marker]:hidden">
            <span>Illustrative Risk & Class Health design — sample only</span>
            <ChevronDown
              size={16}
              className="shrink-0 text-ink-muted transition-transform group-open:rotate-180"
            />
          </summary>
          <section
            aria-label="Sample analytics scope"
            className="my-4 flex items-center justify-between gap-4 rounded-xl border border-line px-4 py-3"
          >
            <div>
              <SourceTag />
              <p className="mt-1 text-xs text-ink-subtle">
                {scope.length} fictional classes ·{" "}
                {dateLabel(sampleClasses[0].weeks.at(-weeks)!.week, true)} – 4
                Oct 2026. Sample filters do not affect live evidence.
              </p>
            </div>
            <div className="flex gap-2">
              <select
                aria-label="Sample program"
                className={selectClass}
                value={program}
                onChange={(e) => updateScope(e.target.value, "", weeks)}
              >
                <option value="">All sample programs</option>
                {[...new Set(sampleClasses.map((item) => item.program))].map(
                  (name) => (
                    <option key={name}>{name}</option>
                  ),
                )}
              </select>
              <select
                aria-label="Sample course"
                className={selectClass}
                value={course}
                onChange={(e) => updateScope(program, e.target.value, weeks)}
              >
                <option value="">All sample courses</option>
                {courses.map((name) => (
                  <option key={name}>{name}</option>
                ))}
              </select>
            </div>
          </section>
          <p className="mb-4 text-xs leading-relaxed text-ink-muted">
            Support labels and health scores are illustrative, not diagnoses or
            confirmed thresholds. No outreach or intervention is saved.
          </p>
          <div className="grid grid-cols-[minmax(0,8fr)_minmax(0,4fr)] items-start gap-5">
            <SupportWidget classes={scope} inspect={inspect} />
            <HealthWidget classes={scope} weeks={weeks} inspect={inspect} />
          </div>
        </details>
      )}
      <footer className="border-t border-line pt-4 text-[11px] leading-relaxed text-ink-subtle">
        Live requests never fall back to sample data. Sample identifiers never
        reach APIs. Configure delivery in Class Setup; use Sessions and Import
        reviews for their existing workflows. Reports, risk scoring and
        intervention tracking are not introduced by this page.
      </footer>
      <EvidencePanel
        evidence={evidence}
        trigger={trigger}
        onClose={() => setEvidence(null)}
      />
    </div>
  );
}
