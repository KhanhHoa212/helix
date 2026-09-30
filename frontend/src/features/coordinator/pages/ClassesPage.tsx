import { useState } from "react";
import { useNavigate, useParams, useLocation } from "react-router-dom";
import { useQueryClient } from "@tanstack/react-query";
import { Users } from "lucide-react";
import ClassNavigatorPane from "@/features/coordinator/components/ClassNavigatorPane";
import ClassWorkspacePane from "@/features/coordinator/components/ClassWorkspacePane";
import ClassEditorDialog from "@/features/coordinator/components/ClassEditorDialog";
import { coordinatorQueryKeys } from "@/features/coordinator/queryKeys";
import { coordinatorRoutes } from "@/features/coordinator/routes";

/**
 * ClassesPage — 2-column workspace layout:
 *  Left (ClassNavigatorPane): searchable, filterable list of classes
 *  Right (ClassWorkspacePane): class detail with Overview / Setup / Sessions tabs
 *
 * Active class ID is taken from :classId URL param.
 * Sub-routes (/sessions, /schedule, /mentor) are mapped to the correct workspace tab.
 */
function getInitialTab(pathname: string): "overview" | "setup" | "sessions" | "students" {
  if (pathname.endsWith("/sessions")) return "sessions";
  if (pathname.endsWith("/schedule") || pathname.endsWith("/mentor")) return "setup";
  if (pathname.endsWith("/students")) return "students";
  return "overview";
}

export default function ClassesPage() {
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const location = useLocation();
  const { classId } = useParams<{ classId?: string }>();
  const selectedClassId = classId ? Number(classId) : null;

  const [creatingNew, setCreatingNew] = useState(false);

  const handleSelect = (id: number) => {
    navigate(coordinatorRoutes.class(id), { replace: false });
  };

  const handleMutated = () => {
    void queryClient.invalidateQueries({ queryKey: coordinatorQueryKeys.classes.all });
  };

  return (
    // Negative margin to break out of AppShell's padding, then fill viewport height below header (74px)
    <div className="-mx-[clamp(22px,3.2vw,52px)] -mt-[38px] flex h-[calc(100vh-74px)] overflow-hidden">
      {/* ─── Left: Class Navigator ─── */}
      <div className="w-[280px] shrink-0 overflow-hidden">
        <ClassNavigatorPane
          selectedClassId={selectedClassId}
          onSelect={handleSelect}
          onCreateNew={() => setCreatingNew(true)}
        />
      </div>

      {/* ─── Right: Class Workspace ─── */}
      <div className="flex-1 overflow-hidden">
        {selectedClassId && Number.isInteger(selectedClassId) && selectedClassId > 0 ? (
          <ClassWorkspacePane
            key={selectedClassId}
            classId={selectedClassId}
            initialTab={getInitialTab(location.pathname)}
            onMutated={handleMutated}
          />
        ) : (
          <div className="flex h-full flex-col items-center justify-center gap-4 bg-[#f5f7fa] text-center">
            <div className="flex h-16 w-16 items-center justify-center rounded-2xl bg-brand-50 text-brand-500">
              <Users size={32} strokeWidth={1.2} />
            </div>
            <div>
              <h2 className="text-[18px] font-bold text-brand-950">Select a class</h2>
              <p className="mt-1 text-[13px] text-ink-muted">
                Choose a class from the left panel to view and manage its workspace.
              </p>
            </div>
          </div>
        )}
      </div>

      {/* Create new class dialog */}
      <ClassEditorDialog
        open={creatingNew}
        onClose={() => setCreatingNew(false)}
        onSaved={(saved) => {
          setCreatingNew(false);
          handleMutated();
          navigate(coordinatorRoutes.class(saved.id));
        }}
      />
    </div>
  );
}
