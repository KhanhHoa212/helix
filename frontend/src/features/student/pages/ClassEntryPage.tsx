import { Tabs } from "@/components/ui";
import { Navigate, useParams, useSearchParams } from "react-router-dom";
import { useApiResource } from "@/shared/hooks/useApiResource";
import { classesApi } from "@/features/coordinator/api/classesApi";
import {
  loadClassSessions,
  loadClassTasks,
  studentClassKeys,
} from "@/features/student/api/studentClassQueries";
import {
  EmptyState,
  ErrorState,
  SkeletonState,
} from "@/components/common/AsyncStates";
import { ClassQaPanel } from "@/features/class-messages/components/ClassQaPanel";
import { ClassCoursework } from "@/features/student/components/ClassCoursework";
import { sessionInstant } from "@/features/student/home/homeTime";
import type { Session } from "@/features/sessions/types";
import { useTranslation } from "@/shared/i18n";

/** The first session that has not ended yet, or the last one when the class is over. */
function nextOrLastSession(slots: Session[]) {
  const now = Date.now();
  const ordered = slots
    .filter((s) => s.status !== "Cancelled")
    .sort(
      (a, b) =>
        sessionInstant(a, "start") - sessionInstant(b, "start") || a.id - b.id,
    );
  return ordered.find((s) => sessionInstant(s, "end") > now) || ordered.at(-1);
}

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
  // Sessions alone decide where to go, so the redirect does not wait for assignments or the class card.
  // All three share their cache entries with the session workspace and the overview.
  const slots = useApiResource(
    (signal) => loadClassSessions(classId, signal),
    [classId],
    {
      enabled: valid,
      queryKey: studentClassKeys.sessions(classId),
      staleTime: 60_000,
    },
  );
  const redirectTarget = slots.data ? nextOrLastSession(slots.data) : null;
  const tasks = useApiResource(
    (signal) => loadClassTasks(classId, signal),
    [classId],
    {
      enabled: valid,
      queryKey: studentClassKeys.tasks(classId),
      staleTime: 60_000,
    },
  );
  // Only fetch class detail when there is no session to redirect into.
  const classDetail = useApiResource(
    (signal) => classesApi.get(classId, { signal }).catch(() => null),
    [classId],
    {
      enabled: valid && Boolean(slots.data && !redirectTarget),
      queryKey: ["student", "class-detail", classId],
      staleTime: 60_000,
    },
  );
  if (!valid) return <Navigate to="/student/courses" replace />;
  if (slots.error)
    return <ErrorState error={slots.error} onRetry={slots.reload} />;
  if (!slots.data) return <SkeletonState />;
  const target = redirectTarget;
  const requestedView = params.get("view");
  const requestedTab = params.get("tab");
  const view =
    requestedView === "materials" ||
    requestedView === "tasks" ||
    requestedView === "messages" ||
    requestedView === "attendance"
      ? requestedView
      : null;
  const tab =
    requestedTab === "grades"
      ? "grades"
      : requestedTab === "tasks"
        ? "tasks"
        : "overview";
  if (target)
    return (
      <Navigate
        to={`/student/classes/${classId}/sessions/${target.id}?${view ? `view=${view}` : `tab=${tab}`}`}
        replace
      />
    );
  if (tasks.error)
    return <ErrorState error={tasks.error} onRetry={tasks.reload} />;
  if (!tasks.data) return <SkeletonState />;
  const taskList = tasks.data;
  const detail = classDetail.data;
  const fallbackSection =
    view === "messages" || requestedTab === "messages"
      ? "messages"
      : view === "attendance" || requestedTab === "attendance"
        ? "attendance"
        : view === "materials" || requestedTab === "materials"
          ? "materials"
          : tab === "grades"
            ? "grades"
            : "tasks";
  return (
    <section className="mx-auto max-w-6xl overflow-hidden rounded-2xl border border-line bg-surface">
      <header className="border-b border-line p-5">
        <h1 className="text-xl font-semibold">
          {detail?.name || taskList[0]?.className || t("workspaceClasses")}
        </h1>
        {(detail?.courseName || detail?.mentor?.fullName) && (
          <p className="mt-1 text-sm text-ink-muted">
            {[detail.courseName, detail.mentor?.fullName]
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
            { key: "messages", label: t("classSpace:askMentor") },
            { key: "attendance", label: t("workspaceAttendance") },
          ]}
          onChange={(value) => setParams({ tab: value }, { replace: true })}
        />
      </div>
      {fallbackSection === "messages" ? (
        <div className="p-5">
          <ClassQaPanel
            classId={classId}
            role="student"
            partnerName={detail?.mentor?.fullName}
            classNameLabel={detail?.name || taskList[0]?.className}
          />
        </div>
      ) : fallbackSection === "attendance" ? (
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
          tasks={taskList}
          grades={fallbackSection === "grades"}
        />
      )}
    </section>
  );
}
