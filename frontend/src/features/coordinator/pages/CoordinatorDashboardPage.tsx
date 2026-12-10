import { UiNotice } from "@/shared/i18n/message";
import { getErrorMessage } from "@/shared/i18n/errorMessages";
import { normalizeApiError } from "@/shared/api/apiError";
import { useTranslation } from "@/shared/i18n";
import { useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { toast } from "@/shared/utils/toast";
import { useAuth } from "@/features/auth/AuthContext";
import { coordinatorRoutes } from "@/features/coordinator/routes";
import {
  useCoordinatorAgenda,
  useCoordinatorOverview,
} from "@/features/coordinator/hooks/useCoordinatorOverview";
import { useImportBatches } from "@/features/student-imports/hooks/useStudentImports";
import ProgramEditorDialog from "@/features/coordinator/components/ProgramEditorDialog";
import {
  OverviewHeader,
  OverviewKpiCards,
  OverviewActionCenter,
  OverviewAgendaTimeline,
  OverviewSidebar,
} from "@/features/coordinator/components/overview";
import { parseSetupFilter } from "@/features/coordinator/types/dashboard";

export default function CoordinatorDashboardPage() {
  const { t } = useTranslation();
  const { user } = useAuth();
  const [createOpen, setCreateOpen] = useState(false);
  const navigate = useNavigate();

  const [params, setParams] = useSearchParams();
  const setupIssue = parseSetupFilter(params.get("setupIssue")) || "All";
  const overview = useCoordinatorOverview(setupIssue);
  const agenda = useCoordinatorAgenda();
  const imports = useImportBatches({
    status: "Pending",
    pageNumber: 1,
    pageSize: 5,
  });

  const attentionCount = overview.data
    ? overview.data.classesNeedingSetupCount -
      overview.data.preparationClassesCount
    : 0;

  const scrollToActions = () => {
    const el = document.getElementById("action-center");
    if (el) {
      el.scrollIntoView({ behavior: "smooth" });
    }
  };

  return (
    <div className="grid min-w-0 gap-5 pb-10" data-coordinator-overview="true">
      {/* 1. Compact Executive Welcome Bar (zero oversized mismatched banner) */}
      <OverviewHeader
        userName={user?.fullName}
        asOf={overview.error ? undefined : overview.data?.asOfUtc}
        attentionCount={attentionCount}
        statusKnown={Boolean(overview.data) && !overview.error}
        statusLoading={overview.loading && !overview.data}
        operationalClassesCount={overview.data?.operationalClassesCount ?? 0}
        sessionsToday={overview.data?.sessionsToday ?? 0}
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
        onCreateProgram={() => setCreateOpen(true)}
      />

      {/* 2. Single Hairline-Divided 4-Column Metric Strip */}
      <OverviewKpiCards
        data={overview.error ? null : overview.data}
        loading={overview.loading && !overview.data}
        onScrollToActionCenter={scrollToActions}
      />

      {/* 3. Balanced 2-Column Workspace: Action Center (7) + Agenda & Quick Access (5) */}
      <div className="grid min-w-0 items-start gap-5 lg:grid-cols-12">
        <div className="min-w-0 lg:col-span-7">
          <OverviewActionCenter
            overview={overview.data}
            overviewLoading={overview.loading}
            overviewRefreshing={overview.refreshing}
            overviewError={
              overview.error
                ? getErrorMessage(normalizeApiError(overview.error))
                : undefined
            }
            onRetryOverview={overview.reload}
            issueFilter={setupIssue}
            onIssueFilter={(filter) =>
              setParams(
                (current) => {
                  const next = new URLSearchParams(current);
                  if (filter === "All") next.delete("setupIssue");
                  else next.set("setupIssue", filter);
                  return next;
                },
                { replace: true },
              )
            }
            intakeBatches={imports.data?.items}
            intakeTotal={imports.data?.totalCount ?? 0}
            intakeLoading={imports.isPending}
            intakeRefreshing={imports.isFetching && !imports.isPending}
            intakeError={
              imports.isError ? t("overview:importUpdateFailed") : undefined
            }
            onRetryIntake={() => void imports.refetch()}
          />
        </div>

        <div className="grid min-w-0 gap-5 lg:col-span-5">
          <OverviewAgendaTimeline
            sessions={agenda.resource.data?.items}
            totalCount={agenda.resource.data?.totalCount}
            loading={agenda.resource.loading}
            refreshing={agenda.refreshing}
            error={agenda.resource.error}
            onRetry={agenda.resource.retry}
            nextSession={agenda.nextSession}
            nextLoading={agenda.nextLoading}
            today={agenda.today}
            mode={agenda.mode}
            onMode={agenda.setMode}
          />

          <OverviewSidebar overview={overview.data} />
        </div>
      </div>

      <ProgramEditorDialog
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        onSaved={(program) => {
          toast.success(
            <UiNotice message={{ key: "overview:programCreated" }} />,
          );
          navigate(coordinatorRoutes.program(program.id), {
            state: { backTo: coordinatorRoutes.overview },
          });
        }}
      />
    </div>
  );
}
