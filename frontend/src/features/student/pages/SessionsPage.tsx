import { useTranslation } from "@/shared/i18n";
import { attendanceRecordingState } from "@/features/attendance/presentation";
import { useMemo, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import {
  AlertCircle,
  BookOpen,
  Calendar,
  CalendarDays,
  CheckCircle2,
  Clock,
  Download,
  ExternalLink,
  Eye,
  FileText,
  HelpCircle,
  Paperclip,
  Search,
  Sparkles,
  User,
  UserCheck,
  Video,
  XCircle,
} from "lucide-react";
import {
  Button,
  DataTable,
  Modal,
  PageHeader,
  StatusBadge,
  Toast,
  filterControlClassName,
  type DataTableColumn,
} from "@/components/ui";
import Pagination from "@/components/common/Pagination";
import StatusFilterTabs, {
  type StatusFilterItem,
} from "@/components/common/StatusFilterTabs";
import {
  EmptyState,
  ErrorState,
  SkeletonState,
} from "@/components/common/AsyncStates";
import { sessionsApi } from "@/features/sessions/api/sessionsApi";
import { materialsApi } from "@/features/materials/api/materialsApi";
import { assignmentsApi } from "@/features/assignments/api/assignmentsApi";
import type { Assignment } from "@/features/assignments/types";
import {
  downloadMaterial,
  materialDownloadName,
} from "@/features/materials/utils/downloadMaterial";
import { openMaterialPreview } from "@/features/materials/utils/openMaterialPreview";
import { attendanceApi } from "@/features/attendance/api/attendanceApi";
import { useAuth } from "@/features/auth/AuthContext";
import { pageItems, useApiResource } from "@/shared/hooks/useApiResource";
import { normalizeApiError } from "@/shared/api/apiError";
import { DEFAULT_PAGE_SIZE } from "@/shared/constants/pagination";
import type { Session } from "@/features/sessions/types";
import type { SessionMaterial } from "@/features/materials/types";
import type { Attendance } from "@/features/attendance/types";
import type { FeedbackMessage } from "@/shared/types/api";

type StatusTab = "all" | "Upcoming" | "Done" | "Cancelled";

export default function SessionsPage() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { user } = useAuth();
  const [activeTab, setActiveTab] = useState<StatusTab>("all");
  const [searchTerm, setSearchTerm] = useState("");
  const [pageNumber, setPageNumber] = useState(1);
  const pageSize = DEFAULT_PAGE_SIZE;

  const [activeSession, setActiveSession] = useState<Session | null>(null);
  const [notice, setNotice] = useState<FeedbackMessage | null>(null);
  const fileLock = useRef(false);
  const [openingMaterial, setOpeningMaterial] = useState(false);

  const resource = useApiResource(
    (signal) =>
      sessionsApi.list({ pageSize: 100, excludeCancelled: true }, { signal }),
    [],
  );

  const sessions = pageItems<Session>(resource.data);

  // Load materials for active session
  const sessionMaterials = useApiResource(
    (signal) =>
      activeSession
        ? sessionsApi.materials(activeSession.id, { signal })
        : Promise.resolve([]),
    [activeSession?.id],
  );

  // Load assignments for active session
  const sessionAssignments = useApiResource(
    (signal) =>
      activeSession
        ? assignmentsApi.list(
            { sessionId: activeSession.id, pageSize: 20 },
            { signal },
          )
        : Promise.resolve(null),
    [activeSession?.id],
  );

  // Load attendance list for active session to extract current student's record
  const sessionAttendance = useApiResource(
    async (signal) => {
      if (!activeSession) return null;
      try {
        const paged = await attendanceApi.list(
          activeSession.id,
          { pageSize: 100 },
          { signal },
        );
        const list = pageItems<Attendance>(paged);
        return list.find((a) => a.studentId === user?.id) || null;
      } catch {
        return null;
      }
    },
    [activeSession?.id, user?.id],
  );

  const getFileExtensionBadge = (title: string, fileType?: string) => {
    const ext =
      title.split(".").pop()?.toUpperCase() ||
      (fileType ? fileType.toUpperCase() : "FILE");
    switch (ext) {
      case "PDF":
        return { label: "PDF", style: "bg-red-50 text-red-700 border-red-200" };
      case "DOC":
      case "DOCX":
        return {
          label: "DOCX",
          style: "bg-blue-50 text-blue-700 border-blue-200",
        };
      case "XLS":
      case "XLSX":
        return {
          label: "EXCEL",
          style: "bg-emerald-50 text-emerald-700 border-emerald-200",
        };
      case "PPT":
      case "PPTX":
        return {
          label: "PPT",
          style: "bg-amber-50 text-amber-700 border-amber-200",
        };
      case "ZIP":
      case "RAR":
        return {
          label: "ZIP",
          style: "bg-purple-50 text-purple-700 border-purple-200",
        };
      case "MP4":
      case "WEBM":
        return {
          label: "VIDEO",
          style: "bg-indigo-50 text-indigo-700 border-indigo-200",
        };
      case "MP3":
      case "WAV":
        return {
          label: "AUDIO",
          style: "bg-sky-50 text-sky-700 border-sky-200",
        };
      default:
        return {
          label: ext.length > 5 ? "DOC" : ext,
          style: "bg-slate-50 text-slate-700 border-slate-200",
        };
    }
  };

  const openMaterial = async (item: SessionMaterial, download = false) => {
    if (fileLock.current) return;
    fileLock.current = true;
    setOpeningMaterial(true);
    try {
      const material = item.material;
      if (!download && material.fileType !== "Docx") {
        await openMaterialPreview(
          async () => (await materialsApi.access(material.id)).url,
          material.fileType,
        );
      } else
        await downloadMaterial(
          (await materialsApi.download(material.id)).url,
          materialDownloadName(material.title, material.fileType),
        );
    } catch (error) {
      setNotice({ tone: "danger", text: normalizeApiError(error).message });
    } finally {
      fileLock.current = false;
      setOpeningMaterial(false);
    }
  };

  // Filter sessions
  const filteredSessions = useMemo(() => {
    return sessions.filter((session) => {
      const matchesSearch =
        session.className.toLowerCase().includes(searchTerm.toLowerCase()) ||
        session.mentorName.toLowerCase().includes(searchTerm.toLowerCase()) ||
        session.sessionDate.includes(searchTerm);

      if (!matchesSearch) return false;

      if (activeTab === "Upcoming") return session.status === "Upcoming";
      if (activeTab === "Done") return session.status === "Done";
      if (activeTab === "Cancelled") return session.status === "Cancelled";
      return true;
    });
  }, [sessions, searchTerm, activeTab]);

  const totalFiltered = filteredSessions.length;
  const totalPages = Math.ceil(totalFiltered / pageSize) || 1;
  const paginatedSessions = filteredSessions.slice(
    (pageNumber - 1) * pageSize,
    pageNumber * pageSize,
  );

  const upcomingCount = sessions.filter((s) => s.status === "Upcoming").length;
  const doneCount = sessions.filter((s) => s.status === "Done").length;

  const statusTabItems: StatusFilterItem[] = useMemo(
    () => [
      { label: "All", value: "all", count: sessions.length },
      { label: "Upcoming", value: "Upcoming", count: upcomingCount },
      { label: "Completed", value: "Done", count: doneCount },
    ],
    [sessions.length, upcomingCount, doneCount],
  );

  const columns: DataTableColumn<Session>[] = [
    {
      key: "sessionDate",
      label: "Date & Time",
      render: (row) => (
        <div className="grid gap-1 py-1">
          <strong className="text-sm font-bold text-ink">
            {new Date(row.sessionDate).toLocaleDateString(undefined, {
              weekday: "short",
              month: "short",
              day: "numeric",
              year: "numeric",
            })}
          </strong>
          <span className="text-xs text-ink-muted flex items-center gap-1">
            <Clock size={12} /> {row.startTime} – {row.endTime}
          </span>
        </div>
      ),
    },
    {
      key: "className",
      label: "Class & Mentor",
      render: (row) => (
        <div className="grid gap-0.5">
          <span className="text-sm font-bold text-ink">{row.className}</span>
          <span className="text-xs text-ink-muted flex items-center gap-1">
            <User size={12} className="text-brand-700" /> Mentor:{" "}
            {row.mentorName}
          </span>
        </div>
      ),
    },
    {
      key: "status",
      label: "Session Status",
      render: (row) => <StatusBadge status={row.status || "Unknown"} />,
    },
    {
      key: "actions",
      label: "",
      render: (row) => (
        <div className="flex flex-wrap items-center justify-end gap-2">
          {row.meetingLink && row.status === "Upcoming" && (
            <Button
              size="sm"
              icon={Video}
              onClick={() =>
                window.open(
                  row.meetingLink || undefined,
                  "_blank",
                  "noopener,noreferrer",
                )
              }
            >
              Join live
            </Button>
          )}
          <Button
            size="sm"
            variant="secondary"
            icon={BookOpen}
            onClick={() => setActiveSession(row)}
          >
            Details & materials
          </Button>
        </div>
      ),
    },
  ];

  return (
    <main className="grid gap-6">
      <PageHeader
        eyebrow="STUDENT · TIMETABLE & SESSIONS"
        title="Class sessions"
        description="View scheduled live classes, access Google Meet/Zoom links, track attendance records, and download materials."
        actions={
          <Button
            variant="secondary"
            icon={CalendarDays}
            onClick={() => navigate("/student/timetable")}
          >
            Weekly timetable
          </Button>
        }
      />

      {/* KPI Overview Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="flex items-center gap-3.5 rounded-xl border border-line bg-white p-4 shadow-xs">
          <div className="grid h-11 w-11 shrink-0 place-items-center rounded-lg bg-brand-50 text-brand-700">
            <Calendar size={22} />
          </div>
          <div className="min-w-0">
            <span className="text-[11px] font-bold uppercase tracking-wider text-ink-subtle">
              Total sessions
            </span>
            <p className="text-2xl font-extrabold text-ink leading-tight">
              {sessions.length}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-3.5 rounded-xl border border-line bg-white p-4 shadow-xs">
          <div className="grid h-11 w-11 shrink-0 place-items-center rounded-lg bg-[var(--yellow-100)] text-[var(--yellow-800)]">
            <Clock size={22} />
          </div>
          <div className="min-w-0">
            <span className="text-[11px] font-bold uppercase tracking-wider text-ink-subtle">
              Upcoming classes
            </span>
            <p className="text-2xl font-extrabold text-ink leading-tight">
              {upcomingCount}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-3.5 rounded-xl border border-line bg-white p-4 shadow-xs">
          <div className="grid h-11 w-11 shrink-0 place-items-center rounded-lg bg-emerald-50 text-emerald-700">
            <CheckCircle2 size={22} />
          </div>
          <div className="min-w-0">
            <span className="text-[11px] font-bold uppercase tracking-wider text-ink-subtle">
              Completed sessions
            </span>
            <p className="text-2xl font-extrabold text-ink leading-tight">
              {doneCount}
            </p>
          </div>
        </div>
      </div>

      {/* Tabs and Search Controls */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <StatusFilterTabs
          items={statusTabItems}
          value={activeTab}
          onChange={(val) => {
            setActiveTab(val as StatusTab);
            setPageNumber(1);
          }}
          label="Filter sessions by status"
        />

        <div className="relative sm:w-72">
          <Search
            size={16}
            className="absolute left-3 top-1/2 -translate-y-1/2 text-ink-subtle"
          />
          <input
            type="text"
            className={filterControlClassName}
            style={{ paddingLeft: "34px" }}
            placeholder="Search class or mentor..."
            value={searchTerm}
            onChange={(e) => {
              setSearchTerm(e.target.value);
              setPageNumber(1);
            }}
          />
        </div>
      </div>

      {/* Main Content Area */}
      {resource.loading ? (
        <SkeletonState />
      ) : resource.error ? (
        <ErrorState error={resource.error} onRetry={resource.reload} />
      ) : paginatedSessions.length > 0 ? (
        <div className="space-y-4">
          <DataTable
            rows={paginatedSessions}
            columns={columns}
            emptyTitle="No sessions found"
          />
          <Pagination
            page={pageNumber}
            totalPages={totalPages}
            totalCount={totalFiltered}
            pageSize={pageSize}
            onChange={(newPage) => setPageNumber(newPage)}
          />
        </div>
      ) : (
        <EmptyState
          title={
            searchTerm
              ? "No sessions found"
              : activeTab !== "all"
                ? `No ${activeTab.toLowerCase()} sessions found`
                : "No learning sessions scheduled yet"
          }
          description={
            searchTerm
              ? "No sessions matched your search criteria."
              : activeTab !== "all"
                ? "There are no sessions in this status category right now."
                : "Once you are assigned to an active class, your weekly live lessons, Zoom/Meet links, and course materials will appear here."
          }
          action={
            searchTerm ? (
              <Button
                variant="secondary"
                onClick={() => {
                  setSearchTerm("");
                  setPageNumber(1);
                }}
              >
                Clear search
              </Button>
            ) : sessions.length === 0 ? (
              <div className="flex flex-wrap justify-center gap-3 mt-2">
                <Button
                  variant="primary"
                  onClick={() => navigate("/student/courses")}
                >
                  View courses
                </Button>
                <Button
                  variant="light"
                  onClick={() => navigate("/student/learning-profile")}
                >
                  Set up learning profile
                </Button>
              </div>
            ) : undefined
          }
        />
      )}

      {/* Session Details & Materials Modal with Personal Attendance Tracking */}
      <Modal
        open={Boolean(activeSession)}
        onClose={() => setActiveSession(null)}
        title={
          activeSession
            ? `${activeSession.className} · Session Details`
            : "Session Details"
        }
        footer={
          <Button variant="secondary" onClick={() => setActiveSession(null)}>
            Close
          </Button>
        }
      >
        {activeSession && (
          <div className="space-y-5 text-xs text-ink">
            {/* Header info */}
            <div className="rounded-xl border border-line bg-surface-muted p-4 space-y-2">
              <div className="flex items-center justify-between">
                <span className="font-bold text-ink-subtle uppercase text-[11px]">
                  Scheduled Time:
                </span>
                <span className="font-semibold text-ink">
                  {new Date(activeSession.sessionDate).toLocaleDateString(
                    undefined,
                    {
                      weekday: "long",
                      month: "short",
                      day: "numeric",
                      year: "numeric",
                    },
                  )}
                  {" · "}
                  {activeSession.startTime} – {activeSession.endTime}
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span className="font-bold text-ink-subtle uppercase text-[11px]">
                  Instructor:
                </span>
                <span className="font-semibold text-ink">
                  {activeSession.mentorName}
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span className="font-bold text-ink-subtle uppercase text-[11px]">
                  Session Status:
                </span>
                <StatusBadge status={activeSession.status || "Unknown"} />
              </div>

              {activeSession.meetingLink && (
                <div className="pt-2 border-t border-line flex items-center justify-between">
                  <span className="font-bold text-ink-subtle uppercase text-[11px]">
                    Online Room:
                  </span>
                  <a
                    href={activeSession.meetingLink}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 font-bold text-brand-700 hover:text-brand-900"
                  >
                    Open Meeting Link <ExternalLink size={13} />
                  </a>
                </div>
              )}
            </div>

            {/* Personal Attendance Status Section */}
            <div className="rounded-xl border border-line bg-white p-4 space-y-2">
              <div className="flex items-center gap-2 border-b border-line pb-2">
                <UserCheck size={16} className="text-brand-700" />
                <h3 className="font-bold text-ink text-sm">
                  {t("academic:attendanceConfirmation.recordTitle")}
                </h3>
              </div>

              {sessionAttendance.loading ? (
                <p className="text-xs text-ink-subtle italic">
                  Checking attendance records...
                </p>
              ) : sessionAttendance.data &&
                attendanceRecordingState(sessionAttendance.data) ===
                  "Confirmed" ? (
                <div className="space-y-2 pt-1">
                  <div className="flex items-center justify-between">
                    <span className="text-xs text-ink-muted">
                      {t("academic:attendanceConfirmation.recordedStatus")}
                    </span>
                    {sessionAttendance.data.status === "Present" && (
                      <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-100 px-3 py-0.5 text-xs font-bold text-emerald-800">
                        <CheckCircle2 size={13} /> Present
                      </span>
                    )}
                    {sessionAttendance.data.status === "Late" && (
                      <span className="inline-flex items-center gap-1.5 rounded-full bg-amber-100 px-3 py-0.5 text-xs font-bold text-amber-800">
                        <Clock size={13} /> Late
                      </span>
                    )}
                    {sessionAttendance.data.status === "Absent" && (
                      <span className="inline-flex items-center gap-1.5 rounded-full bg-rose-100 px-3 py-0.5 text-xs font-bold text-rose-800">
                        <XCircle size={13} /> Absent
                      </span>
                    )}
                    {sessionAttendance.data.status === "Excused" && (
                      <span className="inline-flex items-center gap-1.5 rounded-full bg-blue-100 px-3 py-0.5 text-xs font-bold text-blue-800">
                        <HelpCircle size={13} /> Excused
                      </span>
                    )}
                  </div>
                  {sessionAttendance.data.note && (
                    <p className="text-xs text-ink-muted bg-surface-muted p-2 rounded border border-line">
                      Mentor note: <em>"{sessionAttendance.data.note}"</em>
                    </p>
                  )}
                </div>
              ) : (
                <div className="flex items-center gap-2 text-xs text-ink-subtle pt-1">
                  <AlertCircle size={14} />
                  <span>
                    {sessionAttendance.data &&
                    attendanceRecordingState(sessionAttendance.data) ===
                      "NotApplicable"
                      ? t("academic:attendanceConfirmation.NotApplicable")
                      : sessionAttendance.data &&
                          attendanceRecordingState(sessionAttendance.data) ===
                            "NeedsReview"
                        ? t("academic:attendanceConfirmation.unverifiedHelp")
                        : t("academic:attendanceConfirmation.studentPending")}
                  </span>
                </div>
              )}
            </div>

            {/* Materials List Section */}
            <div className="rounded-xl border border-line bg-white p-4 space-y-3">
              <div className="flex items-center gap-2 border-b border-line pb-2">
                <Paperclip size={16} className="text-brand-700" />
                <h3 className="font-bold text-ink text-sm">
                  Learning Materials ({(sessionMaterials.data || []).length})
                </h3>
              </div>

              {sessionMaterials.loading ? (
                <p className="text-xs text-ink-subtle italic">
                  Loading files...
                </p>
              ) : sessionMaterials.error ? (
                <p className="text-xs text-red-600">
                  Failed to load materials for this session.
                </p>
              ) : !(sessionMaterials.data || []).length ? (
                <p className="text-xs text-ink-subtle italic">
                  No materials attached to this session.
                </p>
              ) : (
                <div className="grid gap-2">
                  {sessionMaterials.data?.map((item) => {
                    const badge = getFileExtensionBadge(
                      item.material.title,
                      item.material.fileType,
                    );
                    return (
                      <div
                        key={item.material.id}
                        className="flex flex-wrap items-center justify-between gap-3 p-3 rounded-xl border border-line bg-surface-muted hover:border-brand-300 transition"
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <span
                            className={`rounded-md border px-1.5 py-0.5 text-[10px] font-extrabold uppercase shrink-0 ${badge.style}`}
                          >
                            {badge.label}
                          </span>
                          <span
                            className="text-xs font-semibold text-ink truncate"
                            title={item.material.title}
                          >
                            {item.material.title}
                          </span>
                        </div>
                        <div className="flex w-full justify-end items-center gap-1 shrink-0">
                          {item.material.fileType !== "Docx" && (
                            <Button
                              size="sm"
                              variant="light"
                              icon={
                                item.material.fileType === "Link"
                                  ? ExternalLink
                                  : Eye
                              }
                              disabled={openingMaterial}
                              onClick={() => openMaterial(item)}
                              title="Open in a new tab"
                              className="h-8 px-2 text-xs text-brand-700"
                            >
                              {item.material.fileType === "Link"
                                ? "Open link"
                                : "View file"}
                            </Button>
                          )}
                          {item.material.fileType !== "Link" && (
                            <Button
                              size="sm"
                              variant="ghost"
                              icon={Download}
                              disabled={openingMaterial}
                              onClick={() => openMaterial(item, true)}
                              title="Download material"
                              className="h-8 px-2 text-xs text-slate-600 hover:text-brand-700"
                            >
                              Download
                            </Button>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Session Homework & Quizzes */}
            <div className="space-y-3">
              <div className="flex items-center gap-2 border-b border-line pb-2">
                <Sparkles size={16} className="text-amber-600" />
                <h3 className="font-bold text-ink text-sm">
                  Session Coursework & Quizzes ({(sessionAssignments.data?.items || []).length})
                </h3>
              </div>

              {sessionAssignments.loading ? (
                <p className="text-xs text-ink-subtle italic">
                  Loading assignments...
                </p>
              ) : sessionAssignments.error ? (
                <p className="text-xs text-red-600">
                  Failed to load assignments for this session.
                </p>
              ) : !(sessionAssignments.data?.items || []).length ? (
                <p className="text-xs text-ink-subtle italic">
                  No assignments or quizzes assigned to this session.
                </p>
              ) : (
                <div className="grid gap-2">
                  {sessionAssignments.data?.items?.map((a: Assignment) => {
                    const isQuiz = Boolean(a.hasInteractiveExercise);
                    const sub = a.currentSubmission;
                    const hasSub = Boolean(sub && sub.status !== "NotSubmitted");
                    return (
                      <div
                        key={a.id}
                        className="flex flex-col gap-2 p-3 rounded-xl border border-line bg-surface-muted hover:border-brand-300 transition"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <div className="flex items-center gap-1.5 mb-1">
                              <span
                                className={`inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[10px] font-bold ${
                                  isQuiz
                                    ? "bg-sky-50 text-sky-800 border border-sky-200"
                                    : "bg-amber-50 text-amber-800 border border-amber-200"
                                }`}
                              >
                                {isQuiz ? (
                                  <>
                                    <Sparkles size={10} className="text-sky-600" /> Daily Quiz
                                  </>
                                ) : (
                                  <>
                                    <FileText size={10} className="text-amber-600" /> Written Essay
                                  </>
                                )}
                              </span>
                              <span className="text-[10px] text-ink-subtle">
                                {a.maxScore} pts
                              </span>
                            </div>
                            <p className="font-semibold text-ink text-xs line-clamp-1 m-0">
                              {a.title}
                            </p>
                            <span className="text-[10px] text-ink-muted flex items-center gap-1 mt-0.5">
                              <Clock size={11} className="text-ink-subtle" />
                              Due {new Date(a.deadline).toLocaleString()}
                            </span>
                          </div>
                          {sub && <StatusBadge status={sub.status} />}
                        </div>
                        <div className="flex justify-end pt-2 border-t border-line/40">
                          <Button
                            size="sm"
                            variant={hasSub ? "secondary" : "primary"}
                            onClick={() => {
                              navigate(
                                `/student/assignments/${a.id}${isQuiz ? "/exercise" : ""}?sessionId=${activeSession.id}&classId=${activeSession.classId}`,
                              );
                            }}
                            className="h-7 px-2.5 text-[11px]"
                          >
                            {hasSub
                              ? "View submission"
                              : isQuiz
                                ? "Start quiz"
                                : "Submit work"}
                          </Button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        )}
      </Modal>

      {notice && (
        <Toast tone={notice.tone} onClose={() => setNotice(null)}>
          {notice.text}
        </Toast>
      )}
    </main>
  );
}
