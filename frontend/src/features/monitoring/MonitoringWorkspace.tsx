import { getErrorMessage } from "@/shared/i18n/errorMessages";
import { MonitoringReportButton } from "./components/MonitoringReportButton";
import { useTranslation } from "@/shared/i18n";
import { useEffect, useState } from "react";
import { Activity, GraduationCap, Users } from "lucide-react";
import { Link, Navigate, useParams, useSearchParams } from "react-router-dom";
import { useAuth } from "@/features/auth/AuthContext";
import { MonitoringProvider, useMonitoring } from "./context";

import { useApiResource } from "@/shared/hooks/useApiResource";
import { readMonitoringScope } from "./types";
import { MonitoringScopeFilters } from "./components/MonitoringScopeFilters";
import { MonitoringViewFilters } from "./components/MonitoringViewFilters";
import { MonitoringHeader } from "./components/MonitoringHeader";
import { LiveOperations } from "./components/LiveOperations";
import { MonitoringDashboard } from "./components/MonitoringDashboard";
import { LiveLearning } from "./components/LiveLearning";
import { LiveStudentEvidence } from "./components/LiveStudentEvidence";
import { MonitoringEvidenceDrawer } from "./components/MonitoringEvidenceDrawer";
import type { MonitoringSelection } from "./types";

const tabs = [
  { key: "operations", label: "monitoring:tabOperations", icon: Activity },
  { key: "learning", label: "monitoring:tabLearning", icon: GraduationCap },
  { key: "students", label: "monitoring:tabStudents", icon: Users },
] as const;
export default function MonitoringWorkspace({
  hope = false,
}: {
  hope?: boolean;
}) {
  return (
    <MonitoringProvider hope={hope}>
      <Workspace />
    </MonitoringProvider>
  );
}
function Workspace() {
  const { api, hope, audience } = useMonitoring();
  const base = hope ? "/hope-school-rep/monitoring" : "/coordinator/monitoring";
  const visibleTabs = tabs.filter((item) => !hope || item.key !== "operations");
  const { t } = useTranslation();
  const { user } = useAuth();
  const { tab = "dashboard" } = useParams();
  const [params, setParams] = useSearchParams();
  const effectiveParams = new URLSearchParams(params);
  if (tab === "dashboard" && !params.has("weeks"))
    effectiveParams.set("weeks", "4");
  const scope = {
    ...readMonitoringScope(effectiveParams),
    overview: tab === "dashboard",
  };
  // Old bookmarks must never switch the workspace to synthetic data.
  useEffect(() => {
    if (
      !["demo", "sampleProgram", "sampleCourse", "sampleWeeks"].some((key) =>
        params.has(key),
      )
    )
      return;
    const next = new URLSearchParams(params);
    ["demo", "sampleProgram", "sampleCourse", "sampleWeeks"].forEach((key) =>
      next.delete(key),
    );
    setParams(next, { replace: true });
  }, [params, setParams]);
  const operations = useApiResource(
    (signal) => api.operations(scope, { signal }),
    [scope],
    {
      queryKey: [audience, user?.id, "monitoring", "operations", scope],
      enabled: tab === "operations",
    },
  );
  const learning = useApiResource(
    (signal) => api.learning(scope, { signal }),
    [scope],
    {
      queryKey: [audience, user?.id, "monitoring", "learning", scope],
      enabled: tab === "learning" || tab === "dashboard",
    },
  );
  const students = useApiResource(
    (signal) => api.students(scope, { signal }),
    [scope],
    {
      queryKey: [audience, user?.id, "monitoring", "students", scope],
      enabled: tab === "students",
    },
  );
  const current =
    tab === "operations"
      ? operations
      : tab === "learning" || tab === "dashboard"
        ? learning
        : students;
  const [selected, setSelected] = useState<{
    evidence: MonitoringSelection;
    trigger: HTMLElement;
    scope: string;
  } | null>(null);
  const scopeKey = `${tab}:${params.toString()}`;
  // Discard a selection after a scope change so browser Back cannot revive a closed drawer.
  if (selected && selected.scope !== scopeKey) setSelected(null);
  const activeEvidence = selected?.scope === scopeKey ? selected : null;
  const inspect = (evidence: MonitoringSelection, trigger: HTMLElement) =>
    setSelected({ evidence, trigger, scope: scopeKey });
  if (tab !== "dashboard" && !visibleTabs.some((item) => item.key === tab))
    return (
      <Navigate to={`${base}${params.size ? "?" + params : ""}`} replace />
    );
  return (
    <div className="space-y-3 pb-10" data-coordinator-monitoring={tab}>
      <section className="space-y-4 rounded-2xl border border-line bg-white p-4 sm:p-5">
        <MonitoringHeader
          navigation={
            tab !== "dashboard" ? (
              <Link
                className="text-sm font-semibold text-brand-700"
                to={`${base}?${new URLSearchParams([...effectiveParams].filter(([key]) => !["page", "problem", "sort", "search", "report"].includes(key)))}`}
              >
                {t("monitoring:dashboard.back")}
              </Link>
            ) : undefined
          }
          action={
            <MonitoringReportButton
              scope={
                tab === "dashboard"
                  ? {
                      ...scope,
                      search: undefined,
                      sort: undefined,
                      pageNumber: 1,
                    }
                  : scope
              }
              view={tab === "dashboard" ? "learning" : tab}
              disabled={
                current.loading || Boolean(current.error) || !current.data
              }
            />
          }
          title={t("monitoring:title")}
          description={t("monitoring:intro")}
          asOf={current.error ? undefined : current.data?.asOfUtc}
          refreshing={current.loading || current.refreshing}
          onRefresh={current.reload}
        />
        <MonitoringScopeFilters
          key={`${scope.fromDate}:${scope.toDate}`}
          defaultWeeks={tab === "dashboard" ? 4 : 8}
          period={tab !== "operations"}
        />
        {hope && (
          <p className="rounded-lg border border-line bg-white p-3 text-xs text-ink-muted">
            {t("monitoring:hopeScope")}
          </p>
        )}
        {current.error && (
          <p
            role="alert"
            className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-sm text-rose-800"
          >
            {getErrorMessage(current.error)}{" "}
            <button onClick={current.reload} className="ml-2 underline">
              {t("monitoring:retry")}
            </button>
          </p>
        )}
        {tab !== "dashboard" && (
          <MonitoringViewFilters
            view={tab}
            resultCount={
              current.data
                ? "classes" in current.data
                  ? current.data.classes.totalCount
                  : current.data.students.totalCount
                : undefined
            }
            counts={
              current.error || current.loading
                ? undefined
                : current.data?.attentionCounts
            }
          />
        )}
      </section>
      {!current.error && tab === "dashboard" && (
        <MonitoringDashboard
          resource={learning}
          inspect={inspect}
          scope={scope}
        />
      )}
      {!current.error && tab === "operations" && (
        <LiveOperations
          resource={{
            data: operations.data,
            loading: operations.loading,
            error: Boolean(operations.error),
            retry: operations.reload,
          }}
        />
      )}
      {!current.error && tab === "learning" && (
        <LiveLearning
          inspect={inspect}
          resource={{
            data: learning.data,
            loading: learning.loading,
            error: Boolean(learning.error),
            retry: learning.reload,
          }}
        />
      )}
      {!current.error && tab === "students" && (
        <LiveStudentEvidence
          resource={{
            data: students.data,
            loading: students.loading,
            error: Boolean(students.error),
            retry: students.reload,
          }}
          inspect={inspect}
        />
      )}
      <details className="border-t border-line pt-3 text-xs leading-relaxed text-ink-muted">
        <summary className="cursor-pointer font-semibold">
          {t("monitoring:methodology")}
        </summary>
        <p className="mt-2">{t("monitoring:facetScope")}</p>
        <p className="mt-2">{t("monitoring:historyLimit")}</p>
      </details>
      {activeEvidence && (
        <MonitoringEvidenceDrawer
          key={`${scopeKey}:${activeEvidence.evidence.classId}:${activeEvidence.evidence.studentId}:${activeEvidence.evidence.sessionId}`}
          onInspect={inspect}
          selection={activeEvidence.evidence}
          scope={scope}
          trigger={activeEvidence.trigger}
          onClose={() => {
            setSelected(null);
            current.reload();
          }}
        />
      )}
    </div>
  );
}
