import { Link, useParams, useSearchParams } from "react-router-dom";
import { ArrowLeft } from "lucide-react";
import { ErrorState, SkeletonState } from "@/components/common/AsyncStates";
import { ClassAttendanceHistory } from "@/features/attendance/components/ClassAttendanceHistory";
import { classesApi } from "@/features/coordinator/api/classesApi";
import { useApiResource } from "@/shared/hooks/useApiResource";
import { useTranslation } from "@/shared/i18n";

export default function ClassAttendanceHistoryPage() {
  const { classId = "" } = useParams();
  return <ClassHistory key={classId} rawId={classId} />;
}
function ClassHistory({ rawId }: { rawId: string }) {
  const { t } = useTranslation();
  const [params, setParams] = useSearchParams();
  const classId = Number(rawId);
  const valid =
    /^\d+$/.test(rawId) && Number.isSafeInteger(classId) && classId > 0;
  const rawStudent = params.get("studentId") ?? "";
  const studentId =
    /^\d+$/.test(rawStudent) &&
    Number.isSafeInteger(Number(rawStudent)) &&
    Number(rawStudent) > 0
      ? Number(rawStudent)
      : null;
  const resource = useApiResource(
    (signal) => classesApi.get(classId, { signal }),
    [classId],
    { enabled: valid },
  );
  if (!valid) return <ErrorState error={{ message: t("errors:notFound") }} />;
  return (
    <div className="space-y-5">
      <Link
        className="inline-flex min-h-9 items-center gap-2 text-sm font-medium text-brand-800 hover:underline"
        to={`/mentor/classes/${classId}`}
      >
        <ArrowLeft size={16} aria-hidden="true" />
        {t("attendanceHistory:backClass")}
      </Link>
      {resource.loading ? (
        <SkeletonState />
      ) : resource.error ? (
        <ErrorState error={resource.error} onRetry={resource.reload} />
      ) : (
        <>
          <h1 className="m-0 break-words text-2xl font-bold leading-tight tracking-tight text-ink">
            {resource.data?.name}
          </h1>
          <ClassAttendanceHistory
            key={`${classId}:${studentId ?? "all"}`}
            classId={classId}
            student={
              studentId
                ? {
                    id: studentId,
                    name: t("attendanceHistory:studentNumber", {
                      id: studentId,
                    }),
                  }
                : null
            }
            onClearStudent={() =>
              setParams((previous) => {
                const next = new URLSearchParams(previous);
                next.delete("studentId");
                return next;
              })
            }
          />
        </>
      )}
    </div>
  );
}
