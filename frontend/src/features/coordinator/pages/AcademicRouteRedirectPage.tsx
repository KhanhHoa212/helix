import {
  Navigate,
  useLocation,
  useParams,
  useSearchParams,
} from "react-router-dom";
import { ErrorState, SkeletonState } from "@/components/common/AsyncStates";
import { classesApi } from "@/features/coordinator/api/classesApi";
import { coursesApi } from "@/features/coordinator/api/coursesApi";
import { programsApi } from "@/features/coordinator/api/programsApi";
import { useAcademicRoutes } from "@/features/coordinator/AcademicRoutesContext";
import { useApiResource } from "@/shared/hooks/useApiResource";

// Compatibility only: retired URLs never create another workspace.
export default function AcademicRouteRedirectPage({
  section,
}: {
  section?: "courses" | "classes";
}) {
  const routes = useAcademicRoutes();
  const params = useParams();
  const location = useLocation();
  const [search] = useSearchParams();
  const rawProgramId = section ? params.programId : search.get("programId");
  const rawCourseId = section ? params.courseId : search.get("courseId");
  const rawClassId = section ? null : search.get("classId");
  const invalid = [rawProgramId, rawCourseId, rawClassId].some(
    (value) =>
      value != null &&
      (!/^\d+$/.test(value) ||
        !Number.isSafeInteger(Number(value)) ||
        Number(value) <= 0),
  );
  const programId = Number(rawProgramId) || undefined;
  const courseId = Number(rawCourseId) || undefined;
  const classId = Number(rawClassId) || undefined;
  const hasSelection = Boolean(programId || courseId || classId);
  const destination = useApiResource(
    async (signal) => {
      if (classId) {
        const item = await classesApi.get(classId, { signal });
        if (
          (courseId && item.courseId !== courseId) ||
          (programId && item.programId !== programId)
        ) {
          throw new Error(
            "This class does not belong to the selected course or program.",
          );
        }
        return routes.class(item.id);
      }
      if (courseId) {
        const item = await coursesApi.get(courseId, { signal });
        if (programId && item.programId !== programId) {
          throw new Error(
            "This course does not belong to the selected program.",
          );
        }
        return routes.course(item.id);
      }
      const item = await programsApi.get(programId!, { signal });
      return routes.program(item.id);
    },
    [programId, courseId, classId, routes],
    { enabled: !invalid && hasSelection },
  );

  if (invalid)
    return (
      <ErrorState
        error={{ message: "Invalid academic identifier in this link." }}
      />
    );
  if (!hasSelection)
    return <Navigate to={routes.programs} replace />;
  if (destination.error)
    return (
      <ErrorState error={destination.error} onRetry={destination.reload} />
    );
  if (!destination.data) return <SkeletonState />;
  return (
    <Navigate
      replace
      to={`${destination.data}${section ? location.search : ""}${section ? `#${section}` : ""}`}
    />
  );
}
