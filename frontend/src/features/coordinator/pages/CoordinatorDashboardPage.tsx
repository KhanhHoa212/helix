import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { toast } from "sonner";
import { ArrowUpRight, CalendarDays, Plus } from "lucide-react";
import { AcademicEntityLink } from "@/features/coordinator/components/AcademicNavigation";
import { coordinatorRoutes } from "@/features/coordinator/routes";
import {
  useCoordinatorAgenda,
  useCoordinatorOverview,
} from "@/features/coordinator/hooks/useCoordinatorOverview";
import { useImportBatches } from "@/features/student-imports/hooks/useStudentImports";
import { DashboardHeader } from "@/features/coordinator/components/dashboard-preview/DashboardHeader";
import {
  AgendaWidget,
  AttentionWidget,
  ExecutiveSummary,
  IntakeWidget,
  PreparationWidget,
} from "@/features/coordinator/components/dashboard-preview/OperationsWidgets";
import { WeeklySessions } from "@/features/coordinator/components/dashboard-preview/LearningCharts";
import ProgramEditorDialog from "@/features/coordinator/components/ProgramEditorDialog";

export default function CoordinatorDashboardPage() {
  const [createOpen, setCreateOpen] = useState(false);
  const navigate = useNavigate();
  const overview = useCoordinatorOverview();
  const agenda = useCoordinatorAgenda();
  const imports = useImportBatches({
    status: "Pending",
    pageNumber: 1,
    pageSize: 3,
  });
  const resource = {
    data: overview.data,
    loading: overview.loading,
    error: Boolean(overview.error),
    retry: overview.reload,
  };
  return (
    <div className="space-y-5 pb-8" data-coordinator-overview="true">
      <DashboardHeader
        title="Overview"
        description="Review delivery, resolve setup gaps and plan your next action."
        asOf={overview.error ? undefined : overview.data?.asOfUtc}
        refreshing={
          overview.loading ||
          overview.refreshing ||
          agenda.refreshing ||
          imports.isFetching
        }
        onRefresh={() => {
          overview.reload();
          agenda.refresh();
          void imports.refetch();
        }}
      />
      <ExecutiveSummary resource={resource} compact />
      <div className="grid grid-cols-[minmax(0,7fr)_minmax(0,5fr)] items-start gap-5">
        <AttentionWidget resource={resource} />
        <AgendaWidget
          resource={agenda.resource}
          today={agenda.today}
          mode={agenda.mode}
          onMode={agenda.setMode}
        />
      </div>
      <div className="grid grid-cols-[minmax(0,7fr)_minmax(0,5fr)] items-start gap-5">
        <PreparationWidget resource={resource} />
        <IntakeWidget
          resource={{
            data: imports.data,
            loading: imports.isPending,
            error: imports.isError,
            retry: () => {
              void imports.refetch();
            },
          }}
        />
      </div>
      <div className="grid grid-cols-[minmax(0,7fr)_minmax(0,5fr)] items-start gap-5">
        <WeeklySessions resource={resource} />
        <section
          aria-label="Quick actions"
          className="rounded-[20px] border border-line/70 bg-white p-5 shadow-sm"
        >
          <h2 className="text-base font-bold text-brand-950">
            Continue your work
          </h2>
          <p className="mt-1 text-xs text-ink-subtle">
            Configure in workspaces. Investigate trends in Monitoring.
          </p>
          <div className="mt-5 divide-y divide-line/70 text-sm">
            <button
              type="button"
              onClick={() => setCreateOpen(true)}
              className="flex items-center gap-3 py-3 font-semibold text-brand-700 hover:underline focus-visible:outline-brand-600"
            >
              <Plus size={16} /> Create program
            </button>
            <AcademicEntityLink
              to={coordinatorRoutes.sessions}
              className="flex items-center gap-3 py-3 font-semibold text-brand-700 hover:underline"
            >
              <CalendarDays size={16} /> Open timetable
            </AcademicEntityLink>
            <Link
              to={coordinatorRoutes.monitoring}
              className="flex items-center gap-3 py-3 font-semibold text-brand-700 hover:underline"
            >
              <ArrowUpRight size={16} /> Explore Monitoring
            </Link>
          </div>
          <p className="mt-4 text-xs leading-relaxed text-ink-subtle">
            Learning engagement, class health and student support previews live
            in Monitoring, not in the operational alerts above.
          </p>
        </section>
      </div>
      <ProgramEditorDialog
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        onSaved={(program) => {
          toast.success("Program created.");
          navigate(coordinatorRoutes.program(program.id), {
            state: { backTo: coordinatorRoutes.overview },
          });
        }}
      />
    </div>
  );
}
