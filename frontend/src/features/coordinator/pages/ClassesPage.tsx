import { useEffect, useState } from "react";
import {
  useLocation,
  useNavigate,
  useParams,
  useSearchParams,
} from "react-router-dom";
import { useQueryClient } from "@tanstack/react-query";
import { useAcademicRoutes } from "@/features/coordinator/AcademicRoutesContext";
import ClassEditorDialog from "@/features/coordinator/components/ClassEditorDialog";
import ClassesDirectoryView from "@/features/coordinator/components/ClassesDirectoryView";
import ClassWorkspacePane from "@/features/coordinator/components/ClassWorkspacePane";
import { coordinatorQueryKeys } from "@/features/coordinator/queryKeys";
import type { ClassRecord } from "@/features/coordinator/types";

/**
 * ClassesPage — 1:1 parity with Student's MyCoursesPage + SessionWorkspacePage flow:
 *  - `/coordinator/classes`: spacious 3-column Class Card Grid directory
 *  - `/coordinator/classes/:classId/*`: full-width Class Workspace with squircle icon tabs + SessionRail
 */
function getInitialTab(
  pathname: string,
): "overview" | "sessions" | "students" | "settings" {
  if (pathname.endsWith("/sessions")) return "sessions";
  if (pathname.endsWith("/students")) return "students";
  if (
    pathname.endsWith("/settings") ||
    pathname.endsWith("/setup") ||
    pathname.endsWith("/schedule") ||
    pathname.endsWith("/mentor")
  )
    return "settings";
  return "overview";
}

export default function ClassesPage() {
  const routes = useAcademicRoutes();
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const location = useLocation();
  const [searchParams] = useSearchParams();
  const { classId } = useParams<{ classId?: string }>();
  const selectedClassId = classId ? Number(classId) : null;
  const hasValidClassId =
    selectedClassId !== null &&
    Number.isInteger(selectedClassId) &&
    selectedClassId > 0;

  const [creatingNew, setCreatingNew] = useState(false);

  useEffect(() => {
    if (hasValidClassId && location.pathname.endsWith("/setup")) {
      navigate(
        `${routes.classSettings(selectedClassId)}${location.search}${location.hash}`,
        { replace: true, state: location.state },
      );
    }
  }, [
    hasValidClassId,
    selectedClassId,
    location.pathname,
    location.search,
    location.hash,
    location.state,
    navigate,
    routes,
  ]);

  const handleOpenClass = (cls: ClassRecord) => {
    const target =
      (cls.sessionsCount ?? 0) > 0
        ? routes.classSessions(cls.id)
        : routes.class(cls.id);
    navigate(`${target}${location.search}`, { state: location.state });
  };

  const handleOpenSettings = (cls: ClassRecord) => {
    navigate(`${routes.classSettings(cls.id)}${location.search}`, {
      state: location.state,
    });
  };

  const handleMutated = () => {
    void queryClient.invalidateQueries({
      queryKey: coordinatorQueryKeys.classes.all,
    });
  };

  return (
    <div
      data-workspace-scroll
      className="scrollbar-hover h-full min-h-0 w-full overflow-y-auto bg-transparent px-4 sm:px-6 lg:px-[clamp(22px,3.2vw,52px)]"
    >
      <div className="mx-auto w-full max-w-[1480px] pb-16 pt-6">
        {hasValidClassId ? (
          <ClassWorkspacePane
            key={selectedClassId}
            classId={selectedClassId}
            initialTab={getInitialTab(location.pathname)}
            onMutated={handleMutated}
          />
        ) : (
          <ClassesDirectoryView
            onOpenClass={handleOpenClass}
            onOpenSettings={handleOpenSettings}
            onCreateNew={() => setCreatingNew(true)}
          />
        )}
      </div>

      <ClassEditorDialog
        open={creatingNew}
        initialCourseId={Number(searchParams.get("courseId")) || undefined}
        programId={Number(searchParams.get("programId")) || undefined}
        onClose={() => setCreatingNew(false)}
        onSaved={(saved) => {
          setCreatingNew(false);
          handleMutated();
          const nextScope = new URLSearchParams(location.search);
          if (nextScope.has("courseId"))
            nextScope.set("courseId", String(saved.courseId));
          ["search", "status", "page"].forEach((key) => nextScope.delete(key));
          const search = nextScope.size ? `?${nextScope}` : "";
          navigate(`${routes.classSetup(saved.id)}${search}`, {
            state: location.state,
          });
        }}
      />
    </div>
  );
}
