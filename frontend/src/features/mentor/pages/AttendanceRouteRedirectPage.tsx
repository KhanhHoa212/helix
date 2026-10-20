import { Navigate, useParams } from "react-router-dom";
import { ErrorState, SkeletonState } from "@/components/common/AsyncStates";
import { sessionsApi } from "@/features/sessions/api/sessionsApi";
import { useApiResource } from "@/shared/hooks/useApiResource";

// Compatibility for saved links only. Attendance lives in the class workspace.
export default function AttendanceRouteRedirectPage() {
  const { sessionId: rawId = "" } = useParams();
  const sessionId = Number(rawId);
  const valid =
    /^\d+$/.test(rawId) && Number.isSafeInteger(sessionId) && sessionId > 0;
  const session = useApiResource(
    (signal) => sessionsApi.get(sessionId, { signal }),
    [sessionId],
    { enabled: valid },
  );

  if (!valid) return <Navigate to="/mentor/classes" replace />;
  if (session.error)
    return <ErrorState error={session.error} onRetry={session.reload} />;
  if (!session.data) return <SkeletonState />;
  return (
    <Navigate
      replace
      to={`/mentor/classes/${session.data.classId}/sessions/${session.data.id}?view=session&tab=students`}
    />
  );
}
