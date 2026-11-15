import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import {
  AlertCircle,
  ArrowRight,
  Calendar,
  CheckCircle2,
  Clock,
  Info,
  School,
  UserCheck,
  XCircle,
} from "lucide-react";
import { filterControlClassName } from "@/components/ui";
import {
  EmptyState,
  ErrorState,
  SkeletonState,
} from "@/components/common/AsyncStates";
import { attendanceApi } from "@/features/attendance/api/attendanceApi";
import { useAuth } from "@/features/auth/AuthContext";
import { pageItems, useApiResource } from "@/shared/hooks/useApiResource";
import type { Session } from "@/features/sessions/types";
import type { Attendance } from "@/features/attendance/types";

interface ClassOption {
  classId: number;
  className: string;
  mentorName: string;
  sessions: Session[];
}

interface StudentAttendanceReportProps {
  classes: ClassOption[];
  initialClassId?: number | null;
  showClassFilter?: boolean;
}

function formatStudyDate(dateStr: string): string {
  const [y, m, d] = dateStr.split("-").map(Number);
  if (!y || !m || !d) return dateStr;
  const date = new Date(Date.UTC(y, m - 1, d));
  const weekday = date.toLocaleDateString("en-US", {
    weekday: "long",
    timeZone: "UTC",
  });
  return `${weekday} ${String(d).padStart(2, "0")}/${String(m).padStart(2, "0")}/${y}`;
}

function formatSlotTime(start: string, end: string): string {
  return `${start.slice(0, 5)} - ${end.slice(0, 5)}`;
}

export default function StudentAttendanceReport({
  classes,
  initialClassId = null,
  showClassFilter = true,
}: StudentAttendanceReportProps) {
  const { user } = useAuth();
  const [selectedClassId, setSelectedClassId] = useState<number | null>(null);
  const [selectedTerm, setSelectedTerm] = useState("Fall2026");

  const effectiveClassId =
    selectedClassId ?? initialClassId ?? classes[0]?.classId ?? 0;

  const activeClass = useMemo(
    () =>
      classes.find((c) => c.classId === effectiveClassId) || classes[0] || null,
    [classes, effectiveClassId],
  );

  const sortedSessions = useMemo(() => {
    if (!activeClass) return [];
    return [...activeClass.sessions]
      .filter((s) => s.status !== "Cancelled")
      .sort(
        (a, b) =>
          a.sessionDate.localeCompare(b.sessionDate) ||
          a.startTime.localeCompare(b.startTime) ||
          a.id - b.id,
      );
  }, [activeClass]);

  const sessionIdsKey = sortedSessions.map((s) => s.id).join(",");

  const attendanceMapResource = useApiResource(
    async (signal) => {
      if (!sortedSessions.length) return new Map<number, Attendance>();
      const entries = await Promise.all(
        sortedSessions.map(async (session) => {
          const paged = await attendanceApi.list(
            session.id,
            { pageSize: 100 },
            { signal },
          );
          const record =
            pageItems<Attendance>(paged).find(
              (a) => a.studentId === user?.id && a.isRecorded,
            ) ?? null;
          return [session.id, record] as const;
        }),
      );
      const map = new Map<number, Attendance>();
      for (const [id, record] of entries) {
        if (record) map.set(id, record);
      }
      return map;
    },
    [sessionIdsKey, user?.id],
  );

  const attendanceMap = useMemo(
    () => attendanceMapResource.data || new Map<number, Attendance>(),
    [attendanceMapResource.data],
  );

  const stats = useMemo(() => {
    let present = 0;
    let late = 0;
    let excused = 0;
    let absent = 0;
    let notTaken = 0;

    for (const s of sortedSessions) {
      const rec = attendanceMap.get(s.id);
      if (!rec) {
        notTaken += 1;
      } else if (rec.status === "Present") {
        present += 1;
      } else if (rec.status === "Late") {
        late += 1;
      } else if (rec.status === "Excused") {
        excused += 1;
      } else if (rec.status === "Absent") {
        absent += 1;
      } else {
        notTaken += 1;
      }
    }

    const total = sortedSessions.length;
    const absentPercent = total > 0 ? Math.round((absent / total) * 100) : 0;

    return {
      total,
      present,
      late,
      excused,
      absent,
      notTaken,
      absentPercent,
    };
  }, [sortedSessions, attendanceMap]);

  if (!classes.length || !activeClass) {
    return (
      <EmptyState
        title="No class attendance records"
        description="You do not have any active class sessions scheduled yet."
      />
    );
  }

  if (attendanceMapResource.loading) return <SkeletonState />;

  // An outage is not an unrecorded attendance result. Do not show misleading totals.
  if (attendanceMapResource.error)
    return (
      <ErrorState
        error={attendanceMapResource.error}
        onRetry={attendanceMapResource.reload}
      />
    );
  return (
    <div className="space-y-4">
      {showClassFilter && (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 rounded-2xl border border-line bg-white p-4 shadow-2xs">
          <div className="space-y-1.5">
            <label
              htmlFor="attendance-term-select"
              className="block text-xs font-semibold text-ink-muted"
            >
              Term / Academic Period
            </label>
            <select
              id="attendance-term-select"
              value={selectedTerm}
              onChange={(e) => setSelectedTerm(e.target.value)}
              className={`${filterControlClassName} w-full rounded-xl border-line bg-white text-sm font-medium text-ink`}
            >
              <option value="Fall2026">Fall2026 · Hope English Program</option>
              <option value="All">All Terms</option>
            </select>
          </div>
          <div className="space-y-1.5">
            <label
              htmlFor="attendance-class-select"
              className="block text-xs font-semibold text-ink-muted"
            >
              Course / Enrolled Class
            </label>
            <select
              id="attendance-class-select"
              value={activeClass.classId}
              onChange={(e) => setSelectedClassId(Number(e.target.value))}
              className={`${filterControlClassName} w-full rounded-xl border-line bg-white text-sm font-medium text-ink`}
            >
              {classes.map((item) => (
                <option key={item.classId} value={item.classId}>
                  {item.className} ({item.mentorName})
                </option>
              ))}
            </select>
          </div>
        </div>
      )}

      <div className="overflow-hidden rounded-2xl border border-line bg-white shadow-xs">
        {/* Report Header */}
        <div className="border-b border-line p-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h3 className="text-base font-extrabold text-ink m-0">
                  {activeClass.className}
                </h3>
                <span className="inline-flex items-center rounded-md bg-brand-50 px-2 py-0.5 text-[11px] font-bold text-brand-700 border border-brand-200">
                  CLASS #{activeClass.classId}
                </span>
              </div>
              <div className="mt-1.5 flex flex-wrap items-center gap-4 text-xs text-ink-muted">
                <span className="inline-flex items-center gap-1.5">
                  <School size={13} className="text-brand-700" />
                  {activeClass.className}
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <Calendar size={13} className="text-brand-700" />
                  {selectedTerm}
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <UserCheck size={13} className="text-brand-700" />
                  Lecturer:{" "}
                  <strong className="text-ink">{activeClass.mentorName}</strong>
                </span>
              </div>
            </div>
          </div>
        </div>

        {/* Summary Banner (FAP style) */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-sky-100 bg-sky-50/60 px-5 py-3 text-xs">
          <div className="flex items-center gap-2 font-medium text-slate-700">
            <Info size={15} className="text-sky-600 shrink-0" />
            <span>
              Absent{" "}
              <strong className="text-slate-900">{stats.absentPercent}%</strong>{" "}
              ({stats.absent}/{stats.total} sessions),{" "}
              <strong className="text-slate-900">{stats.notTaken}</strong>{" "}
              {stats.notTaken === 1 ? "session" : "sessions"} not taken.
            </span>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 border border-emerald-200 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-700">
              Present: {stats.present}
            </span>
            <span className="inline-flex items-center gap-1 rounded-full bg-amber-50 border border-amber-200 px-2.5 py-0.5 text-[11px] font-semibold text-amber-700">
              Late: {stats.late}
            </span>
            <span className="inline-flex items-center gap-1 rounded-full bg-sky-50 border border-sky-200 px-2.5 py-0.5 text-[11px] font-semibold text-sky-700">
              Excused: {stats.excused}
            </span>
            <span className="inline-flex items-center gap-1 rounded-full bg-rose-50 border border-rose-200 px-2.5 py-0.5 text-[11px] font-semibold text-rose-700">
              Absent: {stats.absent}
            </span>
            <span className="inline-flex items-center gap-1 rounded-full bg-slate-100 border border-slate-200 px-2.5 py-0.5 text-[11px] font-semibold text-slate-600">
              Not taken: {stats.notTaken}
            </span>
          </div>
        </div>

        {/* Attendance Table */}
        {attendanceMapResource.loading ? (
          <div className="p-5">
            <SkeletonState />
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left text-xs">
              <thead>
                <tr className="border-b border-line bg-slate-50/80 text-[11px] font-bold uppercase tracking-wider text-slate-500">
                  <th className="py-3 pl-5 pr-3 w-10">#</th>
                  <th className="py-3 px-3">Study date</th>
                  <th className="py-3 px-3">Study slot</th>
                  <th className="py-3 px-3">Lesson / Topic</th>
                  <th className="py-3 px-3">Lecturer</th>
                  <th className="py-3 px-3">Class</th>
                  <th className="py-3 px-3">Status</th>
                  <th className="py-3 px-3">Comment</th>
                  <th className="py-3 pl-3 pr-5 text-right">Slot</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line/70">
                {sortedSessions.map((s, idx) => {
                  const slotNumber = s.classSessionNumber || idx + 1;
                  const record = attendanceMap.get(s.id);
                  const status = record?.status;

                  return (
                    <tr
                      key={s.id}
                      className="hover:bg-slate-50/70 transition-colors"
                    >
                      <td className="py-3.5 pl-5 pr-3 font-semibold text-slate-500 tabular-nums">
                        {idx + 1}
                      </td>
                      <td className="py-3.5 px-3 whitespace-nowrap">
                        <span className="inline-flex items-center gap-1.5 rounded-md bg-indigo-50 border border-indigo-200/80 px-2.5 py-1 text-[11px] font-semibold text-indigo-700">
                          <Calendar size={12} className="shrink-0" />
                          {formatStudyDate(s.sessionDate)}
                        </span>
                      </td>
                      <td className="py-3.5 px-3 whitespace-nowrap">
                        <span className="inline-flex items-center gap-1.5 rounded-md bg-amber-50 border border-amber-200/80 px-2.5 py-1 text-[11px] font-semibold text-amber-800">
                          <Clock size={12} className="shrink-0" />
                          Slot {slotNumber} ·{" "}
                          {formatSlotTime(s.startTime, s.endTime)}
                        </span>
                      </td>
                      <td
                        className="py-3.5 px-3 font-medium text-ink max-w-[240px] truncate"
                        title={s.title || `Slot ${slotNumber}`}
                      >
                        {s.title || `Session ${slotNumber}`}
                      </td>
                      <td className="py-3.5 px-3 text-slate-700 whitespace-nowrap">
                        {s.mentorName || activeClass.mentorName}
                      </td>
                      <td className="py-3.5 px-3 text-slate-700 whitespace-nowrap">
                        {s.className || activeClass.className}
                      </td>
                      <td className="py-3.5 px-3 whitespace-nowrap">
                        {status === "Present" ? (
                          <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 border border-emerald-200 px-2.5 py-1 text-[11px] font-bold text-emerald-700">
                            <CheckCircle2 size={12} />
                            Present
                          </span>
                        ) : status === "Late" ? (
                          <span className="inline-flex items-center gap-1.5 rounded-full bg-amber-50 border border-amber-200 px-2.5 py-1 text-[11px] font-bold text-amber-700">
                            <Clock size={12} />
                            Late
                          </span>
                        ) : status === "Excused" ? (
                          <span className="inline-flex items-center gap-1.5 rounded-full bg-sky-50 border border-sky-200 px-2.5 py-1 text-[11px] font-bold text-sky-700">
                            <CheckCircle2 size={12} />
                            Excused
                          </span>
                        ) : status === "Absent" ? (
                          <span className="inline-flex items-center gap-1.5 rounded-full bg-rose-50 border border-rose-200 px-2.5 py-1 text-[11px] font-bold text-rose-700">
                            <XCircle size={12} />
                            Absent
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1.5 rounded-full bg-slate-100 border border-slate-200 px-2.5 py-1 text-[11px] font-semibold text-slate-600">
                            <AlertCircle size={12} />
                            {s.status === "Upcoming"
                              ? "Future / Not taken"
                              : "Not taken"}
                          </span>
                        )}
                      </td>
                      <td className="py-3.5 px-3 text-slate-600 max-w-[260px]">
                        {record?.note || (
                          <span className="text-slate-400">—</span>
                        )}
                      </td>
                      <td className="py-3.5 pl-3 pr-5 text-right whitespace-nowrap">
                        <Link
                          to={`/student/classes/${activeClass.classId}/sessions/${s.id}`}
                          className="inline-flex items-center gap-1 rounded-lg border border-line bg-white px-2.5 py-1 text-[11px] font-semibold text-brand-700 hover:border-brand-300 hover:bg-brand-50"
                        >
                          Open slot
                          <ArrowRight size={11} />
                        </Link>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
