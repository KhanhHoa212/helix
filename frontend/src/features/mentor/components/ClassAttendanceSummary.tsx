import { useTranslation } from "@/shared/i18n";
import { useState } from "react";
import { EmptyState } from "@/components/ui";
import { ErrorState, SkeletonState } from "@/components/common/AsyncStates";
import Pagination from "@/components/common/Pagination";
import { attendanceApi } from "@/features/attendance/api/attendanceApi";
import { useApiResource, pageCount } from "@/shared/hooks/useApiResource";
import { DEFAULT_PAGE_SIZE } from "@/shared/constants/pagination";
import { useAuth } from "@/features/auth/AuthContext";

const warningLabels = {
  NotConfigured: "academic:attendanceConfirmation.notConfigured",
  WithinLimit: "academic:attendanceConfirmation.within",
  AtLimit: "academic:attendanceConfirmation.atLimit",
  Exceeded: "academic:attendanceConfirmation.exceeded",
  NoConfirmedData: "academic:attendanceConfirmation.noConfirmedWarning",
} as const;

export function ClassAttendanceSummary({ classId }: { classId: number }) {
  const { t } = useTranslation();
  const { user } = useAuth();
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
    <section className="space-y-4" aria-label="Student attendance overview">
      <div className="rounded-lg border border-line bg-white p-4">
        <h3 className="text-sm font-semibold text-ink">
          Attendance in this class
        </h3>
        <p className="mt-1 text-sm text-ink-muted break-words">
          {policy.courseName}:{" "}
          {policy.maxAbsences === null
            ? "No absence limit configured"
            : `Maximum ${policy.maxAbsences} absences allowed`}
          . The Coordinator manages this limit for all classes in the course.
        </p>
        <p className="mt-1 text-xs text-ink-muted">
          {t("academic:attendanceConfirmation.summaryHelp")}
        </p>
      </div>
      {students.items.length === 0 ? (
        <EmptyState
          title="No student attendance history"
          description="Students will appear after enrollment."
        />
      ) : (
        <div className="rounded-lg border border-line bg-white overflow-x-auto">
          <table className="block w-full text-left text-sm sm:table sm:min-w-[660px]">
            <caption className="sr-only">
              Attendance totals for each student in this class
            </caption>
            <thead className="hidden border-b border-line bg-surface-2 text-ink-muted sm:table-header-group">
              <tr>
                {[
                  "Student",
                  "Present",
                  "Absent",
                  "Unrecorded",
                  "Legacy",
                  "Status",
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
                    {student.studentName}
                  </th>
                  <td className="flex justify-between gap-3 px-4 py-1 tabular-nums sm:table-cell sm:py-3">
                    <span
                      className="text-ink-muted sm:hidden"
                      aria-hidden="true"
                    >
                      Present
                    </span>
                    {student.presentCount}
                  </td>
                  <td className="flex justify-between gap-3 px-4 py-1 tabular-nums sm:table-cell sm:py-3">
                    <span
                      className="text-ink-muted sm:hidden"
                      aria-hidden="true"
                    >
                      Absent
                    </span>
                    {student.absentCount}
                  </td>
                  <td className="flex justify-between gap-3 px-4 py-1 tabular-nums sm:table-cell sm:py-3">
                    <span
                      className="text-ink-muted sm:hidden"
                      aria-hidden="true"
                    >
                      Unrecorded
                    </span>
                    {student.unrecordedCount}
                    {(student.needsReviewCount ?? 0) > 0 && (
                      <p className="text-xs text-amber-800">
                        {t("academic:attendanceConfirmation.reviewCount", {
                          count: student.needsReviewCount ?? 0,
                        })}
                      </p>
                    )}
                  </td>
                  <td className="flex justify-between gap-3 px-4 py-1 tabular-nums sm:table-cell sm:py-3">
                    <span
                      className="text-ink-muted sm:hidden"
                      aria-hidden="true"
                    >
                      Legacy
                    </span>
                    {student.legacyCount}
                  </td>
                  <td
                    className={`block px-4 py-2 sm:table-cell sm:py-3 ${student.warning === "Exceeded" ? "text-red-700 font-semibold" : student.warning === "AtLimit" ? "text-amber-800 font-semibold" : "text-ink-muted"}`}
                  >
                    {student.presentCount +
                      student.absentCount +
                      student.legacyCount ===
                      0 && student.eligibleCount > 0
                      ? t("academic:attendanceConfirmation.noConfirmedWarning")
                      : t(warningLabels[student.warning])}
                    {student.unrecordedCount > 0 && (
                      <p className="text-xs font-normal text-ink-muted">
                        {t("academic:attendanceConfirmation.coverageWarning")}
                      </p>
                    )}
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
