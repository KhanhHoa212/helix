import { Tabs } from "@/components/ui";
import { Navigate, useParams, useSearchParams } from "react-router-dom";
import { useApiResource } from "@/shared/hooks/useApiResource";
import { collectPagedItems } from "@/shared/api/collectPagedItems";
import { classesApi } from "@/features/coordinator/api/classesApi";
import { sessionsApi } from "@/features/sessions/api/sessionsApi";
import { assignmentsApi } from "@/features/assignments/api/assignmentsApi";
import {
  EmptyState,
  ErrorState,
  SkeletonState,
} from "@/components/common/AsyncStates";
import { ClassCoursework } from "@/features/student/components/ClassCoursework";
import { sessionInstant } from "@/features/student/home/homeTime";
import { useTranslation } from "@/shared/i18n";

export default function ClassEntryPage() {
  const { classId: rawId } = useParams();
  const [params, setParams] = useSearchParams();
  const { t } = useTranslation([
    "studentAssignments",
    "classSpace",
    "studentHome",
  ]);
  const classId = Number(rawId);
  const valid =
    /^\d+$/.test(rawId || "") && Number.isSafeInteger(classId) && classId > 0;
  const resource = useApiResource(
    async (signal) => {
      const [slots, tasks, classDetail] = await Promise.all([
        collectPagedItems((pageNumber) =>
          sessionsApi.list(
            { classId, pageNumber, pageSize: 100, excludeCancelled: true },
            { signal },
          ),
        ),
        collectPagedItems((pageNumber) =>
          assignmentsApi.list(
            { classId, pageNumber, pageSize: 100 },
            { signal },
          ),
        ),
        classesApi.get(classId, { signal }).catch(() => null),
      ]);
      const ordered = slots
        .filter((s) => s.status !== "Cancelled")
        .sort(
          (a, b) =>
            sessionInstant(a, "start") - sessionInstant(b, "start") ||
            a.id - b.id,
        );
      return {
        target:
          ordered.find((s) => sessionInstant(s, "end") > Date.now()) ||
          ordered.at(-1),
        tasks,
        classDetail,
      };
    },
    [classId],
    { enabled: valid },
  );
  if (!valid) return <Navigate to="/student/courses" replace />;
  if (resource.error)
    return <ErrorState error={resource.error} onRetry={resource.reload} />;
  if (!resource.data) return <SkeletonState />;
  const requestedView = params.get("view");
  const requestedTab = params.get("tab");
  const view =
    requestedView === "materials" ||
    requestedView === "tasks" ||
    requestedView === "attendance"
      ? requestedView
      : null;
  const tab =
    requestedTab === "grades"
      ? "grades"
      : requestedTab === "tasks"
        ? "tasks"
        : "overview";
  if (resource.data.target)
    return (
      <Navigate
        to={`/student/classes/${classId}/sessions/${resource.data.target.id}?${view ? `view=${view}` : `tab=${tab}`}`}
        replace
      />
    );
  const { classDetail, tasks } = resource.data;
  const fallbackSection =
    view === "attendance" || requestedTab === "attendance"
      ? "attendance"
      : view === "materials" || requestedTab === "materials"
        ? "materials"
        : tab === "grades"
          ? "grades"
          : "tasks";
  return (
    <section className="mx-auto max-w-6xl overflow-hidden rounded-2xl border border-line bg-white">
      <header className="border-b border-line p-5">
        <h1 className="text-xl font-semibold">
          {classDetail?.name || tasks[0]?.className || t("workspaceClasses")}
        </h1>
        {(classDetail?.courseName || classDetail?.mentor?.fullName) && (
          <p className="mt-1 text-sm text-ink-muted">
            {[classDetail.courseName, classDetail.mentor?.fullName]
              .filter(Boolean)
              .join(" · ")}
          </p>
        )}
      </header>
      <div className="px-5 pt-4">
        <Tabs
          label={t("classWorkScope")}
          active={fallbackSection}
          items={[
            { key: "tasks", label: t("workspaceAssignments") },
            { key: "grades", label: t("workspaceGrades") },
            { key: "materials", label: t("classSpace:tab.materials") },
            { key: "attendance", label: t("workspaceAttendance") },
          ]}
          onChange={(value) => setParams({ tab: value }, { replace: true })}
        />
      </div>
      {fallbackSection === "attendance" ? (
        <div className="p-5">
          <EmptyState
            title={t("classSpace:attendanceNoSessions")}
            description={t("studentHome:journeyNoSessions")}
          />
        </div>
      ) : fallbackSection === "materials" ? (
        <div className="p-5">
          <EmptyState
            title={t("classSpace:tab.materials")}
            description={t("classSpace:noClassMaterials")}
          />
        </div>
      ) : (
        <ClassCoursework
          tasks={resource.data.tasks}
          grades={fallbackSection === "grades"}
        />
      )}
    </section>
  );
}
