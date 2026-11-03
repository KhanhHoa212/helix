import { useNavigate } from "react-router-dom";
import { useTranslation } from "@/shared/i18n";

import { mentorText } from "@/features/mentor/i18n";

import { useState } from "react";
import { EmptyState, Button } from "@/components/ui";
import { ErrorState, SkeletonState } from "@/components/common/AsyncStates";
import Pagination from "@/components/common/Pagination";
import { attendanceApi } from "@/features/attendance/api/attendanceApi";
import { useApiResource, pageCount } from "@/shared/hooks/useApiResource";
import { DEFAULT_PAGE_SIZE } from "@/shared/constants/pagination";
import { useAuth } from "@/features/auth/AuthContext";

export function ClassAttendanceSummary({ classId }: { classId: number }) {
  useTranslation("mentor");
  const warningLabels = {
    NotConfigured: mentorText("noLimitSet"),
    WithinLimit: mentorText("withinLimit"),
    AtLimit: mentorText("atAbsenceLimit"),
    Exceeded: mentorText("absenceLimitExceeded"),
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
      <Button
        variant="secondary"
        onClick={() =>
          navigate(`/mentor/classes/${classId}/attendance-history`)
        }
      >
        {mentorText("attendanceHistoryExport")}
      </Button>
      <div className="rounded-lg border border-line bg-white p-4">
        <h3 className="text-sm font-semibold text-ink">
          {mentorText("attendanceInThisClass")}{" "}
        </h3>
        <p className="mt-1 text-sm text-ink-muted break-words">
          {policy.courseName}:{" "}
          {policy.maxAbsences === null
            ? mentorText("noAbsenceLimitConfigured")
            : mentorText("absenceWarningThreshold", {
                count: policy.maxAbsences,
              })}
          {mentorText("coordinatorManagesAbsenceThreshold")}
        </p>
        <p className="mt-1 text-xs text-ink-muted">
          {mentorText(
            "countsIncludeStartedNonCancelledSessionsInThisClassOnlyUnrecordedAnd",
          )}{" "}
        </p>
      </div>
      {students.items.length === 0 ? (
        <EmptyState
          title={mentorText("noStudentAttendanceHistory")}
          description={mentorText("studentsWillAppearAfterEnrollment")}
        />
      ) : (
        <div className="rounded-lg border border-line bg-white overflow-x-auto">
          <table className="block w-full text-left text-sm sm:table sm:min-w-[660px]">
            <caption className="sr-only">
              {mentorText("attendanceTotalsForEachStudentInThisClass")}{" "}
            </caption>
            <thead className="hidden border-b border-line bg-surface-2 text-ink-muted sm:table-header-group">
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
                    className="px-4 py-3 font-semibold"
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
                  className="block py-3 sm:table-row sm:py-0"
                >
                  <th
                    scope="row"
                    className="block px-4 py-2 font-medium text-ink break-words sm:table-cell sm:max-w-60 sm:py-3"
                  >
                    <button
                      type="button"
                      className="text-left font-medium text-brand-800 hover:underline"
                      onClick={() =>
                        navigate(
                          `/mentor/classes/${classId}/attendance-history?studentId=${student.studentId}`,
                        )
                      }
                    >
                      {student.studentName}
                    </button>
                  </th>
                  <td className="flex justify-between gap-3 px-4 py-1 tabular-nums sm:table-cell sm:py-3">
                    <span
                      className="text-ink-muted sm:hidden"
                      aria-hidden="true"
                    >
                      {mentorText("present")}{" "}
                    </span>
                    {student.presentCount}
                  </td>
                  <td className="flex justify-between gap-3 px-4 py-1 tabular-nums sm:table-cell sm:py-3">
                    <span
                      className="text-ink-muted sm:hidden"
                      aria-hidden="true"
                    >
                      {mentorText("absent")}{" "}
                    </span>
                    {student.absentCount}
                  </td>
                  <td className="flex justify-between gap-3 px-4 py-1 tabular-nums sm:table-cell sm:py-3">
                    <span
                      className="text-ink-muted sm:hidden"
                      aria-hidden="true"
                    >
                      {mentorText("unrecorded")}{" "}
                    </span>
                    {student.unrecordedCount}
                  </td>
                  <td className="flex justify-between gap-3 px-4 py-1 tabular-nums sm:table-cell sm:py-3">
                    <span
                      className="text-ink-muted sm:hidden"
                      aria-hidden="true"
                    >
                      {mentorText("legacy")}{" "}
                    </span>
                    {student.legacyCount}
                  </td>
                  <td
                    className={`block px-4 py-2 sm:table-cell sm:py-3 ${student.warning === "Exceeded" ? "text-red-700 font-semibold" : student.warning === "AtLimit" ? "text-amber-800 font-semibold" : "text-ink-muted"}`}
                  >
                    {warningLabels[student.warning]}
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
