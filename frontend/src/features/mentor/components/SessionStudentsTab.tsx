import React, { useState } from "react";
import { Users } from "lucide-react";
import { Toast } from "@/components/ui";
import { SkeletonState } from "@/components/common/AsyncStates";
import { attendanceApi } from "@/features/attendance/api/attendanceApi";
import { useApiResource, pageItems } from "@/shared/hooks/useApiResource";
import { normalizeApiError } from "@/shared/api/apiError";
import type { Attendance, AttendanceStatus } from "@/features/attendance/types";
import type { FeedbackMessage } from "@/shared/types/api";

interface SessionStudentsTabProps {
  sessionId: number;
  isSessionMentor: boolean;
}

export const SessionStudentsTab: React.FC<SessionStudentsTabProps> = ({
  sessionId,
  isSessionMentor,
}) => {
  const [feedback, setFeedback] = useState<FeedbackMessage | null>(null);
  const [busyStudentId, setBusyStudentId] = useState<number | null>(null);

  const resource = useApiResource(
    (signal) =>
      attendanceApi.list(
        sessionId,
        { pageNumber: 1, pageSize: 100 },
        { signal },
      ),
    [sessionId],
  );

  const records: Attendance[] = pageItems(resource.data);

  const handleUpdateStatus = async (
    record: Attendance,
    newStatus: AttendanceStatus,
  ) => {
    if (!isSessionMentor || record.status === newStatus) return;
    setBusyStudentId(record.studentId);
    setFeedback(null);
    try {
      await attendanceApi.update(sessionId, record.studentId, {
        status: newStatus,
        note: record.note,
        expectedUpdatedAt: record.updatedAt,
      });
      resource.reload();
    } catch (err) {
      setFeedback({ tone: "danger", text: normalizeApiError(err).message });
    } finally {
      setBusyStudentId(null);
    }
  };

  const statusColors: Record<
    AttendanceStatus,
    { bg: string; text: string; border: string }
  > = {
    Present: {
      bg: "bg-emerald-50",
      text: "text-emerald-700",
      border: "border-emerald-200",
    },
    Late: {
      bg: "bg-amber-50",
      text: "text-amber-700",
      border: "border-amber-200",
    },
    Absent: {
      bg: "bg-rose-50",
      text: "text-rose-700",
      border: "border-rose-200",
    },
    Excused: {
      bg: "bg-blue-50",
      text: "text-blue-700",
      border: "border-blue-200",
    },
  };

  const presentCount = records.filter((r) => r.status === "Present").length;
  const lateCount = records.filter((r) => r.status === "Late").length;
  const absentCount = records.filter((r) => r.status === "Absent").length;
  const excusedCount = records.filter((r) => r.status === "Excused").length;

  return (
    <div className="space-y-4">
      {feedback && (
        <Toast tone={feedback.tone} onClose={() => setFeedback(null)}>
          {feedback.text}
        </Toast>
      )}

      <div className="bg-white p-4 rounded-lg border border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3 shadow-sm">
        <div>
          <h3 className="text-sm font-bold text-slate-900">
            Class Roster & Attendance
          </h3>
          <p className="text-xs text-slate-500">
            {records.length} enrolled students • Live attendance status
          </p>
        </div>

        <div className="flex items-center gap-2 text-xs font-semibold">
          <span className="px-2.5 py-1 rounded-md bg-emerald-50 text-emerald-700 border border-emerald-200">
            {presentCount} Present
          </span>
          <span className="px-2.5 py-1 rounded-md bg-amber-50 text-amber-700 border border-amber-200">
            {lateCount} Late
          </span>
          <span className="px-2.5 py-1 rounded-md bg-rose-50 text-rose-700 border border-rose-200">
            {absentCount} Absent
          </span>
          <span className="px-2.5 py-1 rounded-md bg-blue-50 text-blue-700 border border-blue-200">
            {excusedCount} Excused
          </span>
        </div>
      </div>

      {resource.loading ? (
        <SkeletonState />
      ) : records.length === 0 ? (
        <div className="bg-white rounded-lg border border-dashed border-slate-300 p-8 text-center">
          <Users className="w-8 h-8 text-slate-300 mx-auto mb-2" />
          <p className="text-sm font-medium text-slate-700">
            No students enrolled yet
          </p>
          <p className="text-xs text-slate-500 mt-1">
            Students enrolled in this class will appear here.
          </p>
        </div>
      ) : (
        <div className="bg-white rounded-lg border border-slate-200 overflow-hidden shadow-sm">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 border-b border-slate-200 text-slate-600 font-semibold uppercase tracking-wider text-[11px]">
              <tr>
                <th className="px-4 py-3">Student Name</th>
                <th className="px-4 py-3">Current Status</th>
                <th className="px-4 py-3 text-right">Attendance Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {records.map((record) => {
                const isBusy = busyStudentId === record.studentId;
                return (
                  <tr
                    key={record.studentId}
                    className="hover:bg-slate-50/50 transition-colors"
                  >
                    <td className="px-4 py-3 font-semibold text-slate-900">
                      {record.studentName}
                    </td>
                    <td className="px-4 py-3">
                      <span
                        className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-semibold border ${
                          statusColors[record.status].bg
                        } ${statusColors[record.status].text} ${statusColors[record.status].border}`}
                      >
                        {record.status}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-right">
                      {isSessionMentor && !record.isLocked ? (
                        <div className="inline-flex items-center gap-1">
                          {(
                            [
                              "Present",
                              "Late",
                              "Absent",
                              "Excused",
                            ] as AttendanceStatus[]
                          ).map((st) => (
                            <button
                              key={st}
                              type="button"
                              disabled={isBusy || record.status === st}
                              onClick={() => handleUpdateStatus(record, st)}
                              className={`px-2 py-1 rounded text-[11px] font-medium transition-colors border ${
                                record.status === st
                                  ? "bg-slate-900 text-white border-slate-900"
                                  : "bg-white text-slate-600 border-slate-200 hover:bg-slate-100"
                              } disabled:opacity-50`}
                            >
                              {st}
                            </button>
                          ))}
                        </div>
                      ) : (
                        <span className="text-slate-400 italic text-[11px]">
                          {record.isLocked ? "Attendance locked" : "Read-only"}
                        </span>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
};
