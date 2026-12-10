import { useNavigate } from "react-router-dom";
import { useTranslation } from "@/shared/i18n";
import { mentorText } from "@/features/mentor/i18n";
import { useState } from "react";
import { History } from "lucide-react";
import { EmptyState, Button } from "@/components/ui";
import { ErrorState, SkeletonState } from "@/components/common/AsyncStates";
import Pagination from "@/components/common/Pagination";
import { attendanceApi } from "@/features/attendance/api/attendanceApi";
import { useApiResource, pageCount } from "@/shared/hooks/useApiResource";
import { DEFAULT_PAGE_SIZE } from "@/shared/constants/pagination";
import { useAuth } from "@/features/auth/AuthContext";
import { cn } from "@/shared/utils/cn";

export function ClassAttendanceSummary({ classId }: { classId: number }) {
  useTranslation("mentor");
  const warningLabels = {
    NotConfigured: mentorText("noLimitSet"),
    WithinLimit: mentorText("withinLimit"),
    AtLimit: mentorText("atAbsenceLimit"),
    Exceeded: mentorText("absenceLimitExceeded"),
  };
  const warningStyles = {
    NotConfigured: "bg-surface-muted text-ink-muted",
    WithinLimit: "bg-emerald-50 text-emerald-700",
    AtLimit: "bg-amber-50 text-amber-800",
    Exceeded: "bg-rose-50 text-rose-700",
  };

  const { user } = useAuth();
  const navigate = useNavigate();
  const [pageNumber, setPageNumber] = useState(1);
  const [pageSize, setPageSize] = useState(DEFAULT_PAGE_SIZE);
  const resource = useApiResource(
    (signal) =>
      attendanceApi.classSummary(classId, { pageNumber, pageSize }, { signal }),
    [classId, pageNumber, pageSize],
    {
      queryKey: ["attendance-summary", user?.id, classId, pageNumber, pageSize],
    },
  );
  if (resource.loading) return <SkeletonState />;
  if (resource.error)
    return <ErrorState error={resource.error} onRetry={resource.reload} />;
  if (!resource.data) return null;
  const { policy, students } = resource.data;

  return (
    <section
      className="space-y-4"
      aria-label={mentorText("studentAttendanceOverview")}
    >
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-line bg-surface-muted/40 px-4 py-3.5">
        <div className="min-w-0 flex-1">
          <h3 className="m-0 text-sm font-bold text-ink">
            {mentorText("attendanceInThisClass")}
          </h3>
          <p className="m-0 mt-1 break-words text-xs text-ink-muted">
            {policy.courseName}:{" "}
            {policy.maxAbsences === null
              ? mentorText("noAbsenceLimitConfigured")
              : mentorText("absenceWarningThreshold", {
                  count: policy.maxAbsences,
                })}{" "}
            {mentorText("coordinatorManagesAbsenceThreshold")}
          </p>
        </div>
        <Button
          variant="secondary"
          size="sm"
          icon={History}
          className="shrink-0 rounded-xl font-medium"
          onClick={() =>
            navigate(`/mentor/classes/${classId}/attendance-history`)
          }
        >
          {mentorText("attendanceHistoryExport")}
        </Button>
      </div>

      {students.items.length === 0 ? (
        <EmptyState
          title={mentorText("noStudentAttendanceHistory")}
          description={mentorText("studentsWillAppearAfterEnrollment")}
        />
      ) : (
        <div className="overflow-x-auto rounded-2xl border border-line bg-surface">
          <table className="block w-full text-left text-sm sm:table sm:min-w-[640px]">
            <caption className="sr-only">
              {mentorText("attendanceTotalsForEachStudentInThisClass")}
            </caption>
            <thead className="hidden border-b border-line bg-surface-muted/55 text-[11px] font-semibold uppercase tracking-wider text-ink-muted sm:table-header-group">
              <tr>
                {[
                  mentorText("student"),
                  mentorText("present"),
                  mentorText("absent"),
                  mentorText("unrecorded"),
                  mentorText("legacy"),
                  mentorText("status"),
                ].map((label) => (
                  <th
                    key={label}
                    scope="col"
                    className="px-4 py-2.5 font-semibold"
                  >
                    {label}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="block divide-y divide-line sm:table-row-group">
              {students.items.map((student) => (
                <tr
                  key={student.studentId}
                  className="block py-3 transition-colors hover:bg-surface-hover/50 sm:table-row sm:py-0"
                >
                  <th
                    scope="row"
                    className="block break-words px-4 py-2 font-semibold text-ink sm:table-cell sm:max-w-60 sm:py-3"
                  >
                    <button
                      type="button"
                      className="text-left font-semibold text-ink transition-colors hover:text-brand-700 hover:underline"
                      onClick={() =>
                        navigate(
                          `/mentor/classes/${classId}/attendance-history?studentId=${student.studentId}`,
                        )
                      }
                    >
                      {student.studentName}
                    </button>
                  </th>
                  <td className="flex justify-between gap-3 px-4 py-1 font-semibold tabular-nums text-emerald-700 sm:table-cell sm:py-3">
                    <span
                      className="font-normal text-ink-muted sm:hidden"
                      aria-hidden="true"
                    >
                      {mentorText("present")}
                    </span>
                    {student.presentCount}
                  </td>
                  <td
                    className={cn(
                      "flex justify-between gap-3 px-4 py-1 tabular-nums sm:table-cell sm:py-3",
                      student.absentCount > 0
                        ? "font-semibold text-rose-700"
                        : "text-ink-muted",
                    )}
                  >
                    <span
                      className="font-normal text-ink-muted sm:hidden"
                      aria-hidden="true"
                    >
                      {mentorText("absent")}
                    </span>
                    {student.absentCount}
                  </td>
                  <td className="flex justify-between gap-3 px-4 py-1 tabular-nums text-ink-muted sm:table-cell sm:py-3">
                    <span className="sm:hidden" aria-hidden="true">
                      {mentorText("unrecorded")}
                    </span>
                    {student.unrecordedCount}
                  </td>
                  <td className="flex justify-between gap-3 px-4 py-1 tabular-nums text-ink-muted sm:table-cell sm:py-3">
                    <span className="sm:hidden" aria-hidden="true">
                      {mentorText("legacy")}
                    </span>
                    {student.legacyCount}
                  </td>
                  <td className="block px-4 py-2 sm:table-cell sm:py-3">
                    <span
                      className={cn(
                        "inline-flex rounded-full px-2.5 py-0.5 text-xs font-semibold",
                        warningStyles[student.warning],
                      )}
                    >
                      {warningLabels[student.warning]}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <Pagination
        page={pageNumber}
        totalPages={pageCount(students)}
        totalCount={students.totalCount}
        pageSize={pageSize}
        disabled={resource.refreshing}
        onChange={setPageNumber}
        onPageSizeChange={(size) => {
          setPageSize(size);
          setPageNumber(1);
        }}
      />
    </section>
  );
}
