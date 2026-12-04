import { useState } from "react";
import {
  Link,
  Navigate,
  useLocation,
  useNavigate,
  useParams,
  useSearchParams,
} from "react-router-dom";
import {
  BentoHeader,
  BentoStyles,
  BentoSwitch,
  RefreshButton,
} from "@/features/admin/components/monitoring/bento/TelemetryBento";
import { needsAttention } from "@/features/admin/components/monitoring/monitoringUi";
import { dashboardApi } from "@/features/coordinator/api/dashboardApi";
import {
  EvidencePanel,
  type PreviewEvidence,
} from "@/features/coordinator/components/dashboard-preview/PreviewPrimitives";
import { LiveLearning } from "@/features/coordinator/components/monitoring/LiveLearning";
import { LiveOperations } from "@/features/coordinator/components/monitoring/LiveOperations";
import { LiveStudentEvidence } from "@/features/coordinator/components/monitoring/LiveStudentEvidence";
import { MonitoringScopeFilters } from "@/features/coordinator/components/monitoring/MonitoringScopeFilters";
import type { MonitoringAudience } from "@/features/coordinator/components/monitoring/monitoringAudience";
import { coordinatorRoutes } from "@/features/coordinator/routes";
import { readMonitoringScope } from "@/features/coordinator/types/monitoring";
import {
  BENTO_REFRESH,
  BentoRefreshControls,
  RoleBentoMonitoring,
  RolePill,
  type BentoRefresh,
} from "@/features/role-monitoring/components/RoleBentoMonitoring";
import { useRoleMonitoring } from "@/features/role-monitoring/hooks/useRoleMonitoring";
import { useApiResource } from "@/shared/hooks/useApiResource";
import { getLocale, useTranslation } from "@/shared/i18n";
import { cn } from "@/shared/utils";

type WorkspaceTab = "tasks" | "operations" | "learning" | "students";

/** A coordinator also sees how classes are set up; a mentor and Hope School read learning and students of their classes. */
const TABS: Record<MonitoringAudience, WorkspaceTab[]> = {
  coordinator: ["tasks", "operations", "learning", "students"],
  mentor: ["tasks", "learning", "students"],
  hopeSchool: ["tasks", "learning", "students"],
};

export const MONITORING_BASE: Record<MonitoringAudience, string> = {
  coordinator: "/coordinator/monitoring",
  mentor: "/mentor/monitoring",
  hopeSchool: "/hope-school-rep/monitoring",
};

const FOOTER = {
  coordinator: "monitoring:footer",
  mentor: "monitoring:footerMentor",
  hopeSchool: "monitoring:footerHope",
} as const;

const TAB_LABEL = {
  tasks: "monitoring:tabTasks",
  operations: "monitoring:tabOperations",
  learning: "monitoring:tabLearning",
  students: "monitoring:tabStudents",
} as const;

const TAB_INTRO = {
  operations: "monitoring:operationsIntro",
  learning: "monitoring:learningIntro",
  students: "monitoring:studentsIntro",
} as const;

/**
 * One monitoring page per role: the work the role is responsible for (the telemetry bento) next to the learning
 * evidence of its classes. Every number is read from the database for the signed-in account; nothing is sample data.
 */
export default function MonitoringWorkspacePage({
  audience,
}: {
  audience: MonitoringAudience;
}) {
  const { t } = useTranslation();
  const { t: ta } = useTranslation("admin");
  const { tab = "tasks" } = useParams();
  const location = useLocation();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const scope = readMonitoringScope(params);
  const tabs = TABS[audience];
  const current = tabs.find((item) => item === tab);

  const [refresh, setRefresh] = useState<BentoRefresh>("60");
  const refreshMs =
    BENTO_REFRESH.find((option) => option.value === refresh)?.ms ?? false;
  const work = useRoleMonitoring(refreshMs);

  const operations = useApiResource(
    (signal) => dashboardApi.operations(scope, { signal }),
    [scope],
    {
      queryKey: ["coordinator", "monitoring", "operations", scope],
      enabled: audience === "coordinator" && current === "operations",
      staleTime: 30_000,
      keepPreviousData: true,
    },
  );
  const learning = useApiResource(
    (signal) => dashboardApi.learning(scope, { signal }, audience),
    [scope, audience],
    {
      queryKey: [audience, "monitoring", "learning", scope],
      enabled: current === "learning",
      staleTime: 30_000,
      keepPreviousData: true,
    },
  );
  const students = useApiResource(
    (signal) => dashboardApi.students(scope, { signal }, audience),
    [scope, audience],
    {
      queryKey: [audience, "monitoring", "students", scope],
      enabled: current === "students",
      staleTime: 30_000,
      keepPreviousData: true,
    },
  );
  const [evidence, setEvidence] = useState<PreviewEvidence | null>(null);
  const [trigger, setTrigger] = useState<HTMLElement | null>(null);

  if (!current)
    return (
      <Navigate to={`${MONITORING_BASE[audience]}${location.search}`} replace />
    );

  const live =
    current === "operations"
      ? operations
      : current === "learning"
        ? learning
        : current === "students"
          ? students
          : null;
  const flagged =
    work.data?.items.filter((item) => needsAttention(item.status)).length ?? 0;

  const open = (next: WorkspaceTab) => {
    const query = new URLSearchParams(params);
    query.delete("page");
    navigate(
      `${MONITORING_BASE[audience]}${next === "tasks" ? "" : `/${next}`}${query.size ? `?${query}` : ""}`,
    );
  };

  const asOf = live?.data?.asOfUtc;
  const asOfNote = asOf
    ? t("monitoring:snapshot", {
        time: new Intl.DateTimeFormat(getLocale(), {
          timeZone: "Asia/Ho_Chi_Minh",
          dateStyle: "medium",
          timeStyle: "short",
        }).format(new Date(asOf)),
      })
    : t("monitoring:noTimestamp");

  return (
    <div
      className="mx-auto grid w-full max-w-[1760px] min-w-0 gap-4 pb-8"
      data-monitoring-workspace={audience}
      data-coordinator-monitoring={
        audience === "coordinator" ? current : undefined
      }
    >
      <BentoStyles />
      <BentoHeader
        pill={<RolePill data={work.data} />}
        title={t("monitoring:workspaceTitle")}
        subtitle={
          current === "tasks"
            ? ta(`taskMonitoring.subtitle.${audience}`)
            : t(TAB_INTRO[current])
        }
        action={
          <RefreshButton
            label={ta("monitoring.refresh.now")}
            busy={
              current === "tasks"
                ? work.isFetching
                : Boolean(live?.loading || live?.refreshing)
            }
            onClick={() =>
              current === "tasks" ? void work.refetch() : live?.reload()
            }
          />
        }
      >
        <BentoSwitch
          label={t("monitoring:views")}
          value={current}
          onChange={open}
          options={tabs.map((key) => ({
            value: key,
            label:
              key === "tasks" && flagged > 0 ? (
                <span className="inline-flex items-center gap-1.5">
                  <span>{t(TAB_LABEL[key])}</span>
                  <span
                    className={cn(
                      "text-[11px] font-semibold tabular-nums",
                      work.data?.overall === "Critical"
                        ? "text-red-700"
                        : "text-amber-700",
                    )}
                  >
                    {flagged}
                  </span>
                </span>
              ) : (
                t(TAB_LABEL[key])
              ),
          }))}
        />
        {current === "tasks" && (
          <BentoRefreshControls
            refresh={refresh}
            onChangeRefresh={setRefresh}
            busy={work.isFetching}
            onRefreshNow={() => void work.refetch()}
            hideButton
          />
        )}
      </BentoHeader>

      <div key={current} className="bento-panel-enter grid min-w-0 gap-4">
        {current === "tasks" ? (
          <RoleBentoMonitoring
            embedded
            role={audience}
            data={work.data}
            isError={work.isError}
            isFetching={work.isFetching}
            onRetry={() => void work.refetch()}
            refresh={refresh}
            onChangeRefresh={setRefresh}
          />
        ) : (
          <>
            <MonitoringScopeFilters
              period={current !== "operations"}
              pickers={audience === "coordinator"}
              note={asOfNote}
            />
            {current === "operations" && (
              <LiveOperations
                resource={{
                  data: operations.data,
                  loading: operations.loading,
                  error: Boolean(operations.error),
                  retry: operations.reload,
                }}
              />
            )}
            {current === "learning" && (
              <LiveLearning
                audience={audience}
                resource={{
                  data: learning.data,
                  loading: learning.loading,
                  error: Boolean(learning.error),
                  retry: learning.reload,
                }}
              />
            )}
            {current === "students" && (
              <LiveStudentEvidence
                audience={audience}
                resource={{
                  data: students.data,
                  loading: students.loading,
                  error: Boolean(students.error),
                  retry: students.reload,
                }}
                inspect={(value, element) => {
                  setTrigger(element);
                  setEvidence(value);
                }}
              />
            )}
            <footer
              className={cn(
                "flex flex-wrap items-start justify-between gap-x-6 gap-y-2 border-t border-line pt-4 text-[11px] leading-relaxed text-ink-subtle",
              )}
            >
              <p className="m-0 max-w-[90ch]">{t(FOOTER[audience])}</p>
              {audience === "coordinator" && (
                <Link
                  to={coordinatorRoutes.overview}
                  className="shrink-0 font-semibold text-brand-700 hover:underline"
                >
                  {t("monitoring:backOverview")}
                </Link>
              )}
            </footer>
          </>
        )}
      </div>
      <EvidencePanel
        evidence={evidence}
        trigger={trigger}
        onClose={() => setEvidence(null)}
      />
    </div>
  );
}
