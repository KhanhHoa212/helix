import { useEffect, useMemo, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import {
  ArrowLeft,
  ArrowRight,
  Award,
  Calendar,
  CheckCircle2,
  ClipboardCheck,
  Clock,
  Download,
  ExternalLink,
  Eye,
  FileText,
  GraduationCap,
  Paperclip,
  UserCheck,
  Video,
  XCircle,
} from "lucide-react";
import { Button, StatusBadge } from "@/components/ui";
import {
  EmptyState,
  ErrorState,
  SkeletonState,
} from "@/components/common/AsyncStates";
import Pagination from "@/components/common/Pagination";
import { useAuth } from "@/features/auth/AuthContext";
import { sessionsApi } from "@/features/sessions/api/sessionsApi";
import { assignmentsApi } from "@/features/assignments/api/assignmentsApi";
import { materialsApi } from "@/features/materials/api/materialsApi";
import { attendanceApi } from "@/features/attendance/api/attendanceApi";
import type { Session } from "@/features/sessions/types";
import type { Attendance } from "@/features/attendance/types";
import StudentAttendanceReport from "@/features/student/components/StudentAttendanceReport";
import { openMaterialPreview } from "@/features/materials/utils/openMaterialPreview";
import {
  downloadMaterial,
  materialDownloadName,
} from "@/features/materials/utils/downloadMaterial";
import {
  useApiResource,
  pageItems,
  pageCount,
} from "@/shared/hooks/useApiResource";
import { formatDate, formatDateTime } from "@/shared/utils/date";
import { DEFAULT_PAGE_SIZE } from "@/shared/constants/pagination";
import { normalizeApiError } from "@/shared/api/apiError";

export default function SessionWorkspacePage() {
  const params = useParams();
  return (
    <SessionWorkspace
      key={`${params.classId}:${params.sessionId}`}
      rawClassId={params.classId}
      rawSessionId={params.sessionId}
    />
  );
}

function SessionWorkspace({
  rawClassId,
  rawSessionId,
}: {
  rawClassId?: string;
  rawSessionId?: string;
}) {
  const navigate = useNavigate();
  const { user } = useAuth();
  const classId = Number(rawClassId),
    sessionId = Number(rawSessionId);
  const valid = [rawClassId, rawSessionId].every(
    (value) =>
      /^\d+$/.test(value || "") &&
      Number.isSafeInteger(Number(value)) &&
      Number(value) > 0,
  );
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(DEFAULT_PAGE_SIZE);
  useEffect(() => {
    window.scrollTo({ top: 0, behavior: "instant" });
  }, []);
  const session = useApiResource(
    (signal) => sessionsApi.get(sessionId, { signal }),
    [sessionId],
    { enabled: valid },
  );
  const correctClass = session.data?.classId === classId;
  const assignments = useApiResource(
    (signal) =>
      assignmentsApi.list(
        { classId, sessionId, pageNumber: page, pageSize },
        { signal },
      ),
    [classId, sessionId, page, pageSize],
    { enabled: valid && correctClass && !session.error },
  );
  const materials = useApiResource(
    (signal) => sessionsApi.materials(sessionId, { signal }),
    [sessionId],
    { enabled: valid && correctClass && !session.error },
  );
  const classSessions = useApiResource(
    (signal) =>
      sessionsApi
        .list({ classId, pageSize: 100, excludeCancelled: true }, { signal })
        .catch(() => null),
    [classId],
    { enabled: valid && correctClass && !session.error },
  );
  const sessionAttendance = useApiResource(
    async (signal) => {
      try {
        const paged = await attendanceApi.list(
          sessionId,
          { pageSize: 100 },
          { signal },
        );
        const list = pageItems<Attendance>(paged);
        return (
          list.find((a) => !user?.id || a.studentId === user.id) || null
        );
      } catch {
        return null;
      }
    },
    [sessionId, user?.id],
    { enabled: valid && correctClass && !session.error },
  );
  const sortedClassSlots = useMemo(() => {
    const items = pageItems<Session>(classSessions.data).filter(
      (s) => s.status !== "Cancelled",
    );
    return [...items].sort(
      (a, b) =>
        a.sessionDate.localeCompare(b.sessionDate) ||
        a.startTime.localeCompare(b.startTime) ||
        a.id - b.id,
    );
  }, [classSessions.data]);
  const [openingMaterial, setOpeningMaterial] = useState(false);
  const [materialError, setMaterialError] = useState("");
  const [viewMode, setViewMode] = useState<"slot" | "attendance">("slot");

  return (
    <div className="flex min-h-[calc(100dvh-170px)] min-w-0 flex-col gap-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Link
          to={
            session.data
              ? `/student/timetable?week=${session.data.sessionDate}`
              : "/student/timetable"
          }
          className="inline-flex min-h-9 items-center gap-2 self-start text-sm font-medium text-brand-800 hover:underline"
        >
          <ArrowLeft aria-hidden="true" size={16} />
          Back to timetable
        </Link>
        {valid && correctClass && session.data && (
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() =>
                setViewMode((prev) =>
                  prev === "attendance" ? "slot" : "attendance",
                )
              }
              className={`inline-flex min-h-8 items-center gap-1.5 rounded-lg border px-3 py-1 text-xs font-semibold transition cursor-pointer ${
                viewMode === "attendance"
                  ? "border-brand-600 bg-brand-700 text-white shadow-2xs"
                  : "border-line bg-white text-ink hover:border-brand-300 hover:text-brand-700"
              }`}
            >
              <ClipboardCheck size={14} aria-hidden="true" />
              {viewMode === "attendance"
                ? "Back to slot workspace"
                : "Attendance report"}
            </button>
            <Link
              to="/student/courses"
              className="inline-flex min-h-8 items-center gap-1.5 rounded-lg border border-line bg-white px-3 py-1 text-xs font-semibold text-ink hover:border-brand-300 hover:text-brand-700"
            >
              <GraduationCap size={14} aria-hidden="true" />
              My classes
            </Link>
            <Link
              to={`/student/assignments?classId=${classId}`}
              className="inline-flex min-h-8 items-center gap-1.5 rounded-lg border border-line bg-white px-3 py-1 text-xs font-semibold text-ink hover:border-brand-300 hover:text-brand-700"
            >
              <FileText size={14} aria-hidden="true" />
              All class assignments
            </Link>
          </div>
        )}
      </div>
      {!valid ? (
        <EmptyState
          title="Invalid session"
          description="Choose a slot from your timetable."
        />
      ) : session.error ? (
        <ErrorState error={session.error} onRetry={session.reload} />
      ) : session.loading ? (
        <SkeletonState />
      ) : !correctClass ? (
        <EmptyState
          title="Session not found in this class"
          description="Choose the correct class and slot from your timetable."
        />
      ) : (
        session.data && (
          <>
            {/* Edunext-style Class Slots Switcher */}
            {sortedClassSlots.length > 1 && (
              <nav
                aria-label="Class slots"
                className="rounded-2xl border border-line bg-white p-3.5 shadow-2xs space-y-2"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] font-bold uppercase tracking-wider text-ink-subtle">
                    {session.data.className} · Class Slots ({sortedClassSlots.length})
                  </span>
                  <span className="text-[11px] text-ink-muted">
                    Select a slot to view its attendance, materials & coursework
                  </span>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {sortedClassSlots.map((slot, idx) => {
                    const slotNum = slot.classSessionNumber ?? idx + 1;
                    const active = slot.id === sessionId;
                    const done = slot.status === "Done";
                    return (
                      <Link
                        key={slot.id}
                        to={`/student/classes/${classId}/sessions/${slot.id}`}
                        onClick={() => setViewMode("slot")}
                        aria-current={active && viewMode === "slot" ? "page" : undefined}
                        className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-semibold transition ${
                          active && viewMode === "slot"
                            ? "border-brand-600 bg-brand-700 text-white shadow-2xs"
                            : done
                              ? "border-emerald-200 bg-emerald-50/60 text-emerald-900 hover:bg-emerald-100"
                              : "border-line bg-surface-muted text-ink hover:border-brand-300"
                        }`}
                      >
                        <span>Slot {slotNum}</span>
                        <span
                          className={`text-[10px] ${
                            active && viewMode === "slot" ? "text-brand-100" : "text-ink-muted"
                          }`}
                        >
                          · {formatDate(slot.sessionDate)}
                        </span>
                      </Link>
                    );
                  })}
                  <button
                    type="button"
                    onClick={() =>
                      setViewMode((prev) =>
                        prev === "attendance" ? "slot" : "attendance",
                      )
                    }
                    className={`ml-auto inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-semibold transition cursor-pointer ${
                      viewMode === "attendance"
                        ? "border-brand-600 bg-brand-700 text-white shadow-2xs"
                        : "border-brand-200 bg-brand-50/70 text-brand-800 hover:bg-brand-100"
                    }`}
                  >
                    <ClipboardCheck size={13} />
                    <span>Class attendance report</span>
                  </button>
                </div>
              </nav>
            )}

            {viewMode === "attendance" ? (
              <StudentAttendanceReport
                classes={[
                  {
                    classId,
                    className: session.data.className,
                    mentorName: session.data.mentorName,
                    sessions:
                      sortedClassSlots.length > 0
                        ? sortedClassSlots
                        : [session.data],
                  },
                ]}
                initialClassId={classId}
                showClassFilter={false}
              />
            ) : (
              <>
                <header className="space-y-3 rounded-2xl border border-line bg-white p-5 shadow-2xs">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <p className="text-sm font-semibold text-brand-700">
                      {session.data.className}
                    </p>
                    {session.data.classSessionNumber != null && (
                      <span className="inline-flex items-center rounded-md border border-brand-200 bg-brand-50 px-2 py-0.5 text-xs font-bold text-brand-800">
                        Slot {session.data.classSessionNumber}
                      </span>
                    )}
                  </div>
                  <h1 className="mt-1 break-words text-xl font-bold text-ink [overflow-wrap:anywhere]">
                    {session.data.title || "Learning session"}
                  </h1>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <StatusBadge status={session.data.status} />
                  {session.data.meetingLink &&
                    /^https?:\/\//i.test(session.data.meetingLink) && (
                      <Button
                        size="sm"
                        icon={Video}
                        onClick={() =>
                          window.open(
                            session.data?.meetingLink || undefined,
                            "_blank",
                            "noopener,noreferrer",
                          )
                        }
                      >
                        Join live class
                      </Button>
                    )}
                </div>
              </div>
              <div className="grid gap-2 text-sm text-ink-muted sm:flex sm:flex-wrap sm:items-center sm:gap-x-5 pt-2 border-t border-line/60">
                <span className="inline-flex items-center gap-2">
                  <Calendar size={16} aria-hidden="true" />
                  {formatDate(session.data.sessionDate)}
                </span>
                <span className="inline-flex items-center gap-2">
                  <Clock size={16} aria-hidden="true" />
                  {session.data.startTime.slice(0, 5)}–
                  {session.data.endTime.slice(0, 5)}
                </span>
                <span>Mentor: {session.data.mentorName}</span>

                {/* Attendance Status Pill */}
                <span className="sm:ml-auto inline-flex items-center gap-1.5">
                  <UserCheck size={15} className="text-brand-700" aria-hidden="true" />
                  <span className="text-xs font-semibold text-ink">
                    Attendance:
                  </span>
                  {sessionAttendance.loading ? (
                    <span className="text-xs text-ink-muted">Checking…</span>
                  ) : sessionAttendance.data ? (
                    <span
                      className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-xs font-bold ${
                        sessionAttendance.data.status === "Present"
                          ? "border-emerald-200 bg-emerald-50 text-emerald-800"
                          : sessionAttendance.data.status === "Late"
                            ? "border-amber-200 bg-amber-50 text-amber-800"
                            : sessionAttendance.data.status === "Excused"
                              ? "border-sky-200 bg-sky-50 text-sky-800"
                              : "border-rose-200 bg-rose-50 text-rose-800"
                      }`}
                    >
                      {sessionAttendance.data.status === "Present" ? (
                        <CheckCircle2 size={12} aria-hidden="true" />
                      ) : sessionAttendance.data.status === "Absent" ? (
                        <XCircle size={12} aria-hidden="true" />
                      ) : (
                        <Clock size={12} aria-hidden="true" />
                      )}
                      {sessionAttendance.data.status}
                    </span>
                  ) : (
                    <span className="inline-flex items-center rounded-full border border-line bg-surface-muted px-2.5 py-0.5 text-xs font-medium text-ink-muted">
                      {session.data.status === "Upcoming"
                        ? "Not taken yet"
                        : "Pending record"}
                    </span>
                  )}
                </span>
              </div>
              {sessionAttendance.data?.note && (
                <p className="text-xs text-ink-muted bg-surface-muted rounded-lg px-3 py-2 border border-line/60">
                  Attendance note: {sessionAttendance.data.note}
                </p>
              )}
            </header>

            {/* Slot Materials Section */}
            <section aria-label="Slot materials" className="space-y-3">
              <div className="flex items-center gap-2 border-b border-line pb-2">
                <Paperclip size={18} className="text-brand-700" />
                <h2 className="text-base font-semibold text-ink">
                  Lesson Materials & Handouts ({(materials.data || []).length})
                </h2>
              </div>
              {materials.loading ? (
                <SkeletonState />
              ) : materials.error ? (
                <ErrorState error={materials.error} onRetry={materials.reload} />
              ) : !(materials.data || []).length ? (
                <p className="text-xs text-ink-muted italic">
                  No reference slides or documents attached to this slot.
                </p>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                  {materials.data?.map((item) => (
                    <div
                      key={item.material.id}
                      className="flex flex-col justify-between gap-3 p-3.5 rounded-xl border border-line bg-white shadow-2xs hover:border-brand-300 transition"
                    >
                      <div className="flex items-start gap-2.5 min-w-0">
                        <FileText size={18} className="text-brand-700 shrink-0 mt-0.5" />
                        <div className="min-w-0">
                          <p className="text-xs font-bold text-ink truncate" title={item.material.title}>
                            {item.material.title}
                          </p>
                          <span className="text-[11px] text-ink-subtle">
                            {item.material.fileType}
                            {item.material.fileSize
                              ? ` · ${Math.round(item.material.fileSize / 1024)} KB`
                              : ""}
                          </span>
                        </div>
                      </div>
                      <div className="flex items-center justify-end gap-1.5 pt-2 border-t border-line/60">
                        {item.material.fileType !== "Docx" && (
                          <Button
                            size="sm"
                            variant="light"
                            icon={item.material.fileType === "Link" ? ExternalLink : Eye}
                            disabled={openingMaterial}
                            onClick={async () => {
                              setOpeningMaterial(true);
                              try {
                                await openMaterialPreview(
                                  async () => (await materialsApi.access(item.material.id)).url,
                                  item.material.fileType,
                                );
                              } catch (err) {
                                setMaterialError(normalizeApiError(err).message);
                              } finally {
                                setOpeningMaterial(false);
                              }
                            }}
                            className="h-7 px-2 text-xs text-brand-700"
                          >
                            {item.material.fileType === "Link" ? "Open link" : "View"}
                          </Button>
                        )}
                        {item.material.fileType !== "Link" && (
                          <Button
                            size="sm"
                            variant="ghost"
                            icon={Download}
                            disabled={openingMaterial}
                            onClick={async () => {
                              setOpeningMaterial(true);
                              try {
                                const res = await materialsApi.download(item.material.id);
                                if (!res?.url) throw new Error("File download link is unavailable.");
                                await downloadMaterial(
                                  res.url,
                                  materialDownloadName(item.material.title, item.material.fileType),
                                );
                              } catch (err) {
                                setMaterialError(normalizeApiError(err).message);
                              } finally {
                                setOpeningMaterial(false);
                              }
                            }}
                            className="h-7 px-2 text-xs text-slate-600 hover:text-brand-700"
                          >
                            Download
                          </Button>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )}
              {materialError && (
                <p role="alert" className="text-xs text-rose-600">
                  {materialError}
                </p>
              )}
            </section>

            <section aria-label="Slot assignments" className="flex-1 space-y-4">
              <h2 className="text-base font-semibold text-ink">
                Assignments & tests
              </h2>
              {assignments.loading ? (
                <SkeletonState />
              ) : assignments.error ? (
                <ErrorState
                  error={assignments.error}
                  onRetry={assignments.reload}
                />
              ) : !pageItems(assignments.data).length ? (
                <EmptyState
                  title="No assignments in this slot"
                  description="Published work for this session will appear here."
                />
              ) : (
                <ul className="grid min-w-0 grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
                  {pageItems(assignments.data).map((item) => (
                    <li
                      key={item.id}
                      className="flex min-w-0 flex-col gap-4 rounded-2xl border border-line bg-white p-5"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="text-xs font-medium text-ink-muted">
                          {item.hasInteractiveExercise
                            ? "Online test"
                            : "File submission"}
                        </span>
                        <div className="flex items-center gap-1.5">
                          {item.currentSubmission?.status === "Returned" &&
                            item.currentSubmission.currentGrade && (
                              <span className="inline-flex items-center gap-1 rounded-full border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-xs font-bold text-emerald-800">
                                <Award size={12} aria-hidden="true" />
                                {item.currentSubmission.currentGrade.score} /{" "}
                                {item.maxScore}
                              </span>
                            )}
                          <StatusBadge
                            status={item.currentSubmission?.status || item.status}
                          />
                        </div>
                      </div>
                      <h3 className="break-words text-base font-semibold text-ink [overflow-wrap:anywhere]">
                        {item.title}
                      </h3>
                      <p className="text-sm text-ink-muted">
                        Due {formatDateTime(item.deadline)} · {item.maxScore}{" "}
                        points
                      </p>
                      <div className="mt-auto flex justify-end border-t border-line pt-3">
                        <Button
                          size="sm"
                          variant="secondary"
                          icon={ArrowRight}
                          onClick={() =>
                            navigate(
                              `/student/assignments/${item.id}${item.hasInteractiveExercise ? "/exercise" : ""}?sessionId=${sessionId}&classId=${classId}`,
                            )
                          }
                        >
                          {item.currentSubmission &&
                          item.currentSubmission.status !== "NotSubmitted"
                            ? "View submission"
                            : item.hasInteractiveExercise
                              ? "Open test"
                              : "Open assignment"}
                        </Button>
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </section>
                {!assignments.error && (
                  <Pagination
                    page={page}
                    totalPages={pageCount(assignments.data)}
                    totalCount={assignments.data?.totalCount}
                    pageSize={pageSize}
                    onChange={setPage}
                    onPageSizeChange={(size) => {
                      setPageSize(size);
                      setPage(1);
                    }}
                  />
                )}
              </>
            )}
          </>
        )
      )}
    </div>
  );
}
