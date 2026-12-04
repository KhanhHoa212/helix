import { useTranslation } from "@/shared/i18n";
import { useEffect, useState } from "react";
import {
  useNavigate,
  useParams,
  useLocation,
  useSearchParams,
} from "react-router-dom";
import { useQueryClient } from "@tanstack/react-query";
import { ChevronLeft, Users } from "lucide-react";
import { cn } from "@/shared/utils/cn";
import ClassNavigatorPane from "@/features/coordinator/components/ClassNavigatorPane";
import ClassWorkspacePane from "@/features/coordinator/components/ClassWorkspacePane";
import ClassEditorDialog from "@/features/coordinator/components/ClassEditorDialog";
import { coordinatorQueryKeys } from "@/features/coordinator/queryKeys";
import { useAcademicRoutes } from "@/features/coordinator/AcademicRoutesContext";

/**
 * ClassesPage — 2-column workspace layout:
 *  Left (ClassNavigatorPane): searchable, filterable list of classes
 *  Right (ClassWorkspacePane): Overview / Sessions / Students / Settings
 *
 * Active class ID is taken from :classId URL param.
 * Legacy Setup links normalize to Settings; switching classes retains the current tab.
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
  const { t } = useTranslation();
  const routes = useAcademicRoutes();
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const location = useLocation();
  const [searchParams] = useSearchParams();
  const { classId } = useParams<{ classId?: string }>();
  const selectedClassId = classId ? Number(classId) : null;

  const [creatingNew, setCreatingNew] = useState(false);

  useEffect(() => {
    if (selectedClassId && location.pathname.endsWith("/setup")) {
      navigate(
        `${routes.classSettings(selectedClassId)}${location.search}${location.hash}`,
        { replace: true, state: location.state },
      );
    }
  }, [
    selectedClassId,
    location.pathname,
    location.search,
    location.hash,
    location.state,
    navigate,
    routes,
  ]);

  const handleSelect = (id: number) => {
    if (id === selectedClassId) return;
    const tab = getInitialTab(location.pathname);
    const path =
      tab === "sessions"
        ? routes.classSessions(id)
        : tab === "students"
          ? routes.classStudents(id)
          : tab === "settings"
            ? routes.classSettings(id)
            : routes.class(id);
    navigate(`${path}${location.search}`, {
      state: location.state,
    });
  };

  const handleMutated = () => {
    void queryClient.invalidateQueries({
      queryKey: coordinatorQueryKeys.classes.all,
    });
  };

  return (
    // The shell contains scrolling; only the directory and tab body scroll.
    <div className="flex h-full min-h-0 overflow-hidden">
      {/* ─── Left: Class Navigator ─── */}
      <div
        className={cn(
          "w-full shrink-0 overflow-hidden md:w-[312px] md:py-3 md:pl-4",
          selectedClassId && "hidden md:block",
        )}
      >
        <ClassNavigatorPane
          selectedClassId={selectedClassId}
          onSelect={handleSelect}
          onCreateNew={() => setCreatingNew(true)}
        />
      </div>

      {/* ─── Right: Class Workspace ─── */}
      <div
        className={cn(
          "min-w-0 flex-1 overflow-hidden",
          !selectedClassId && "hidden md:block",
        )}
      >
        {selectedClassId &&
        Number.isInteger(selectedClassId) &&
        selectedClassId > 0 ? (
          <div className="flex h-full min-h-0 flex-col">
            <button
              type="button"
              className="flex min-h-10 shrink-0 items-center gap-2 bg-white px-4 text-sm font-semibold text-brand-800 md:hidden"
              onClick={() =>
                navigate(`${routes.classes}${location.search}`, {
                  state: location.state,
                })
              }
            >
              <ChevronLeft size={16} />
              {t("academic:classWorkspace.back")}
            </button>
            <div className="min-h-0 flex-1">
              <ClassWorkspacePane
                key={selectedClassId}
                classId={selectedClassId}
                initialTab={getInitialTab(location.pathname)}
                onMutated={handleMutated}
              />
            </div>
          </div>
        ) : (
          <div className="flex h-full flex-col items-center justify-center gap-4 bg-transparent text-center">
            <div className="flex h-16 w-16 items-center justify-center rounded-2xl bg-brand-50 text-brand-500">
              <Users size={32} strokeWidth={1.2} />
            </div>
            <div>
              <h2 className="text-[18px] font-bold text-brand-950">
                {t("academic:classWorkspace.select")}
              </h2>
              <p className="mt-1 text-[13px] text-ink-muted">
                {t("academic:classWorkspace.selectHelp")}
              </p>
            </div>
          </div>
        )}
      </div>

      {/* Create new class dialog */}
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
