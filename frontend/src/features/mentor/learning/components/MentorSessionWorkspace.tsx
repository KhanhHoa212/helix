import { useState } from "react";
import {
  BookOpen,
  CalendarDays,
  Check,
  CheckCircle2,
  Clock3,
  Copy,
  ExternalLink,
  Link2,
  Save,
  Trash2,
  Unlink,
  UploadCloud,
  Users,
  Video,
  X,
  XCircle,
} from "lucide-react";
import { toast } from "sonner";
import { Button, ConfirmDialog, Input } from "@/components/ui";
import { MentorAttendanceRow } from "./MentorAttendanceRow";
import type {
  AttendanceStatus,
  AttendanceDto,
  MaterialDto,
  SessionDto,
  SessionMaterialDto,
} from "@/features/mentor/learning/types";
import { formatDate } from "@/shared/utils/date";
import { getSessionStatusConfig } from "./sessionStatus";

interface MentorSessionWorkspaceProps {
  session: SessionDto | null;
  onDeselect: () => void;
  // Details tab props
  meetingLink: string;
  onMeetingLinkChange: (val: string) => void;
  recordingLink: string;
  onRecordingLinkChange: (val: string) => void;
  notes: string;
  onNotesChange: (val: string) => void;
  onSaveDetails: () => void;
  isSavingDetails: boolean;
  // Complete session props
  onCompleteSession: (session: SessionDto) => void;
  isCompletingSession: boolean;
  // Attendance tab props
  attendanceList?: AttendanceDto[];
  isAttendanceLoading?: boolean;
  isAttendanceError?: boolean;
  onRecordAttendance: (row: AttendanceDto, status: AttendanceStatus, note?: string) => void;
  isRecordingAttendance: boolean;
  // Materials tab props
  materialsList?: MaterialDto[];
  sessionMaterialsList?: SessionMaterialDto[];
  isMaterialsLoading?: boolean;
  isMaterialsError?: boolean;
  onOpenMaterial: (material: MaterialDto) => void;
  onAttachMaterial: (material: MaterialDto) => void;
  isAttachingMaterial: boolean;
  onDetachMaterial: (materialId: number) => void;
  isDetachingMaterial: boolean;
  onDeleteMaterial: (material: MaterialDto) => void;
  isDeletingMaterial: boolean;
  onOpenUploadModal: () => void;
}

export function MentorSessionWorkspace({
  session,
  onDeselect,
  meetingLink,
  onMeetingLinkChange,
  recordingLink,
  onRecordingLinkChange,
  notes,
  onNotesChange,
  onSaveDetails,
  isSavingDetails,
  onCompleteSession,
  isCompletingSession,
  attendanceList,
  isAttendanceLoading,
  isAttendanceError,
  onRecordAttendance,
  isRecordingAttendance,
  materialsList,
  sessionMaterialsList,
  isMaterialsLoading,
  isMaterialsError,
  onOpenMaterial,
  onAttachMaterial,
  isAttachingMaterial,
  onDetachMaterial,
  isDetachingMaterial,
  onDeleteMaterial,
  isDeletingMaterial,
  onOpenUploadModal,
}: MentorSessionWorkspaceProps) {
  const [activeTab, setActiveTab] = useState<"details" | "attendance" | "materials">("details");
  const [copiedLink, setCopiedLink] = useState(false);
  const [confirmation, setConfirmation] = useState<
    | { action: "complete" }
    | { action: "detach" | "delete"; material: MaterialDto }
    | null
  >(null);

  if (!session) {
    return (
      <div className="flex h-full min-h-[400px] flex-col items-center justify-center rounded-2xl border border-dashed border-emerald-200 bg-white p-8 text-center shadow-2xs">
        <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-emerald-50 text-emerald-600">
          <CalendarDays className="h-7 w-7" />
        </div>
        <h3 className="mt-3 text-base font-black text-slate-800">
          Chọn buổi học để thao tác
        </h3>
        <p className="mt-1 max-w-sm text-xs text-slate-500">
          Bấm vào bất kỳ buổi học nào ở danh sách bên trái để lấy link vào lớp, điểm danh học sinh và quản lý tài liệu.
        </p>
      </div>
    );
  }

  const sessionEnd = new Date(`${session.sessionDate}T${session.endTime.slice(0, 8)}+07:00`);
  const canComplete = !Number.isNaN(sessionEnd.getTime()) && Date.now() >= sessionEnd.getTime();

  const handleCopyLink = async () => {
    if (!session.meetingLink) return;
    try {
      await navigator.clipboard.writeText(session.meetingLink);
      setCopiedLink(true);
      toast.success("Đã sao chép link phòng học");
      setTimeout(() => setCopiedLink(false), 2000);
    } catch {
      toast.error("Không thể sao chép liên kết");
    }
  };

  const statusConfig = getSessionStatusConfig(session?.status);

  const recordedAttendanceCount = attendanceList?.filter((a) => a.isRecorded).length ?? 0;
  const totalAttendanceCount = attendanceList?.length ?? 0;
  const attachedMaterialsCount = sessionMaterialsList?.length ?? 0;

  return (
    <div className="flex flex-col rounded-2xl border border-slate-200/90 bg-white shadow-xs overflow-hidden">
      {/* 1. Workspace Header */}
      <div className="flex flex-col gap-3 border-b border-slate-200/80 bg-gradient-to-r from-emerald-50/60 via-teal-50/40 to-white p-4 sm:p-5">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-2">
              <span className="text-[11px] font-bold uppercase tracking-wider text-emerald-700">
                Thông tin buổi học
              </span>
              <span className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-bold ${statusConfig.badgeClass}`}>
                {statusConfig.icon}
                <span>{statusConfig.label}</span>
              </span>
            </div>

            <h2 className="mt-1 truncate text-base font-black text-slate-900 sm:text-lg" title={session.className}>
              {session.className}
            </h2>

            <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-500">
              <span className="flex items-center gap-1 font-semibold text-slate-700">
                <CalendarDays className="h-3.5 w-3.5 text-emerald-600 shrink-0" />
                {formatDate(session.sessionDate, "DD/MM/YYYY")}
              </span>
              <span className="flex items-center gap-1 text-slate-600">
                <Clock3 className="h-3.5 w-3.5 text-slate-400 shrink-0" />
                {session.startTime.slice(0, 5)} – {session.endTime.slice(0, 5)}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {session.status === "Upcoming" && (
              <Button
                size="sm"
                className="bg-emerald-600 hover:bg-emerald-700 text-white text-xs h-8 px-3"
                isLoading={isCompletingSession}
                disabled={!canComplete}
                onClick={() => setConfirmation({ action: "complete" })}
                leadingIcon={<CheckCircle2 className="h-3.5 w-3.5" />}
              >
                {canComplete ? "Hoàn thành buổi" : "Chưa kết thúc"}
              </Button>
            )}

            <button
              type="button"
              onClick={onDeselect}
              aria-label="Đóng thông tin buổi học"
              className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-600 transition-colors"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Quick Meeting Link Strip if available */}
        {session.meetingLink && (
          <div className="flex items-center justify-between gap-2 rounded-xl border border-emerald-200/80 bg-emerald-50/70 px-3 py-2 text-xs">
            <div className="flex min-w-0 items-center gap-2">
              <Video className="h-4 w-4 text-emerald-700 shrink-0" />
              <span className="truncate font-semibold text-emerald-900">
                Link vào lớp học:{" "}
                <a
                  href={session.meetingLink}
                  target="_blank"
                  rel="noreferrer"
                  className="font-bold underline hover:text-emerald-700"
                >
                  Mở Google Meet / Zoom
                </a>
              </span>
            </div>

            <button
              type="button"
              onClick={handleCopyLink}
              className="inline-flex shrink-0 items-center gap-1 rounded-md border border-emerald-300 bg-white px-2 py-1 text-[11px] font-bold text-emerald-800 hover:bg-emerald-100/60 transition-colors"
            >
              {copiedLink ? (
                <>
                  <Check className="h-3 w-3 text-emerald-600" />
                  <span>Đã chép</span>
                </>
              ) : (
                <>
                  <Copy className="h-3 w-3" />
                  <span>Sao chép</span>
                </>
              )}
            </button>
          </div>
        )}
      </div>

      {/* 2. Tabs Bar */}
      <div
        role="tablist"
        aria-label="Các tác vụ của buổi học"
        className="flex items-center border-b border-slate-200 bg-slate-50/70 px-3"
      >
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === "details"}
          onClick={() => setActiveTab("details")}
          className={`inline-flex items-center gap-1.5 border-b-2 px-3.5 py-2.5 text-xs font-bold transition-all ${
            activeTab === "details"
              ? "border-emerald-600 text-emerald-800 bg-white"
              : "border-transparent text-slate-500 hover:text-slate-900"
          }`}
        >
          <Video className="h-3.5 w-3.5" />
          <span>Giảng dạy</span>
        </button>

        <button
          type="button"
          role="tab"
          aria-selected={activeTab === "attendance"}
          onClick={() => setActiveTab("attendance")}
          className={`inline-flex items-center gap-1.5 border-b-2 px-3.5 py-2.5 text-xs font-bold transition-all ${
            activeTab === "attendance"
              ? "border-emerald-600 text-emerald-800 bg-white"
              : "border-transparent text-slate-500 hover:text-slate-900"
          }`}
        >
          <Users className="h-3.5 w-3.5" />
          <span>Điểm danh</span>
          {totalAttendanceCount > 0 && (
            <span className="rounded-full bg-emerald-100 px-1.5 py-0.2 text-[10px] text-emerald-800">
              {recordedAttendanceCount}/{totalAttendanceCount}
            </span>
          )}
        </button>

        <button
          type="button"
          role="tab"
          aria-selected={activeTab === "materials"}
          onClick={() => setActiveTab("materials")}
          className={`inline-flex items-center gap-1.5 border-b-2 px-3.5 py-2.5 text-xs font-bold transition-all ${
            activeTab === "materials"
              ? "border-emerald-600 text-emerald-800 bg-white"
              : "border-transparent text-slate-500 hover:text-slate-900"
          }`}
        >
          <BookOpen className="h-3.5 w-3.5" />
          <span>Tài liệu</span>
          {attachedMaterialsCount > 0 && (
            <span className="rounded-full bg-emerald-100 px-1.5 py-0.2 text-[10px] text-emerald-800">
              {attachedMaterialsCount}
            </span>
          )}
        </button>
      </div>

      {/* 3. Tab Contents */}
      <div className="p-4 sm:p-5">
        {/* Tab 1: Giảng dạy */}
        {activeTab === "details" && (
          <div className="space-y-4">
            <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
              <Input
                label="Link phòng học trực tuyến (Meet/Zoom)"
                type="url"
                placeholder="https://meet.google.com/..."
                value={meetingLink}
                onChange={(e) => onMeetingLinkChange(e.target.value)}
                hint="Dán liên kết để học sinh có thể vào phòng học."
              />

              <Input
                label="Link bản ghi buổi học"
                type="url"
                placeholder="https://drive.google.com/..."
                value={recordingLink}
                onChange={(e) => onRecordingLinkChange(e.target.value)}
                hint="Dán link lưu trữ video buổi học nếu có."
              />
            </div>

            <div className="space-y-1">
              <label htmlFor="mentor-notes" className="block text-xs font-bold text-slate-700">
                Ghi chú & Dặn dò sau buổi học
              </label>
              <textarea
                id="mentor-notes"
                rows={3}
                placeholder="Nội dung cần nhắc nhở hoặc nhận xét chung sau buổi dạy..."
                value={notes}
                onChange={(e) => onNotesChange(e.target.value)}
                className="block w-full rounded-xl border border-slate-300 bg-white p-3 text-xs text-slate-900 placeholder:text-slate-400 outline-none transition focus:border-emerald-500 focus:ring-2 focus:ring-emerald-500/15"
              />
            </div>

            <div className="flex justify-end pt-1">
              <Button
                size="sm"
                className="bg-emerald-600 hover:bg-emerald-700 text-white"
                onClick={onSaveDetails}
                isLoading={isSavingDetails}
                leadingIcon={<Save className="h-3.5 w-3.5" />}
              >
                Lưu thông tin giảng dạy
              </Button>
            </div>
          </div>
        )}

        {/* Tab 2: Điểm danh */}
        {activeTab === "attendance" && (
          <div className="space-y-3">
            <div className="flex flex-col gap-1 sm:flex-row sm:items-center sm:justify-between pb-2 border-b border-slate-100">
              <div>
                <h4 className="text-xs font-bold text-slate-900 sm:text-sm">
                  Danh sách học sinh điểm danh ({totalAttendanceCount} em)
                </h4>
                <p className="text-[11px] text-slate-500">
                  Có thể chỉnh sửa điểm danh trong thời gian cho phép trước khi bản ghi bị khóa.
                </p>
              </div>

              <span className="text-[11px] font-bold text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded-full border border-emerald-200">
                Đã ghi nhận: {recordedAttendanceCount}/{totalAttendanceCount}
              </span>
            </div>

            {isAttendanceLoading && (
              <div className="space-y-2 py-4">
                {[1, 2, 3].map((n) => (
                  <div key={n} className="h-12 animate-pulse rounded-xl bg-slate-100" />
                ))}
              </div>
            )}

            {isAttendanceError && (
              <p role="alert" className="rounded-xl border border-red-200 bg-red-50 p-3 text-xs text-red-700">
                Không tải được danh sách điểm danh của lớp.
              </p>
            )}

            {!isAttendanceLoading && !isAttendanceError && attendanceList?.length === 0 && (
              <p className="rounded-xl bg-slate-50 p-6 text-center text-xs text-slate-500">
                Lớp học chưa có học sinh nào được ghi nhận.
              </p>
            )}

            {!isAttendanceLoading && !isAttendanceError && attendanceList && attendanceList.length > 0 && (
              <div className="space-y-2">
                {attendanceList.map((row) => (
                  <MentorAttendanceRow
                    key={row.studentId}
                    row={row}
                    isSaving={isRecordingAttendance}
                    onSave={onRecordAttendance}
                  />
                ))}
              </div>
            )}
          </div>
        )}

        {/* Tab 3: Tài liệu */}
        {activeTab === "materials" && (
          <div className="space-y-3">
            <div className="flex items-center justify-between pb-2 border-b border-slate-100">
              <div>
                <h4 className="text-xs font-bold text-slate-900 sm:text-sm">
                  Thư viện tài liệu của bạn
                </h4>
                <p className="text-[11px] text-slate-500">
                  Gắn tài liệu vào buổi học để học sinh trong lớp xem và tải về.
                </p>
              </div>

              <Button
                size="sm"
                className="bg-emerald-600 hover:bg-emerald-700 text-white text-xs h-8"
                onClick={onOpenUploadModal}
                leadingIcon={<UploadCloud className="h-3.5 w-3.5" />}
              >
                Tải tài liệu
              </Button>
            </div>

            {isMaterialsLoading && (
              <div className="space-y-2 py-4">
                {[1, 2, 3].map((n) => (
                  <div key={n} className="h-12 animate-pulse rounded-xl bg-slate-100" />
                ))}
              </div>
            )}

            {(isMaterialsError) && (
              <p role="alert" className="rounded-xl border border-red-200 bg-red-50 p-3 text-xs text-red-700">
                Không tải được thư viện tài liệu của bạn.
              </p>
            )}

            {!isMaterialsLoading && !isMaterialsError && materialsList?.length === 0 && (
              <div className="rounded-xl border border-dashed border-slate-200 bg-slate-50 p-6 text-center text-xs text-slate-500">
                Bạn chưa có tài liệu nào. Hãy tải lên tài liệu đầu tiên.
              </div>
            )}

            {!isMaterialsLoading && !isMaterialsError && materialsList && materialsList.length > 0 && (
              <div className="divide-y divide-slate-100 rounded-xl border border-slate-200/80 bg-white">
                {materialsList.map((material) => {
                  const isAttached = sessionMaterialsList?.some(
                    (item) => item.material.id === material.id
                  ) ?? false;

                  return (
                    <div
                      key={material.id}
                      className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2.5 p-3 hover:bg-slate-50/60 transition-colors"
                    >
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2">
                          <p className="truncate text-xs font-bold text-slate-900 sm:text-sm">
                            {material.title}
                          </p>
                          {isAttached && (
                            <span className="rounded bg-emerald-100 px-1.5 py-0.2 text-[10px] font-bold text-emerald-800">
                              Đã gắn
                            </span>
                          )}
                        </div>
                        <p className="text-[11px] text-slate-500">
                          Kỹ năng: <span className="font-semibold text-slate-700">{material.skillAreaName}</span>
                        </p>
                      </div>

                      <div className="flex items-center gap-1.5 self-end sm:self-auto">
                        <button
                          type="button"
                          onClick={() => onOpenMaterial(material)}
                          className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs font-semibold text-slate-700 hover:bg-slate-100 transition-colors"
                        >
                          <ExternalLink className="h-3 w-3" />
                          <span>Mở</span>
                        </button>

                        {isAttached ? (
                          <button
                            type="button"
                            disabled={isDetachingMaterial || isDeletingMaterial}
                            onClick={() => setConfirmation({ action: "detach", material })}
                            className="inline-flex items-center gap-1 rounded-lg border border-red-200 bg-white px-2.5 py-1 text-xs font-semibold text-red-600 hover:bg-red-50 transition-colors disabled:opacity-50"
                          >
                            <Unlink className="h-3 w-3" />
                            <span>Gỡ khỏi buổi</span>
                          </button>
                        ) : (
                          <button
                            type="button"
                            disabled={isAttachingMaterial || isDeletingMaterial}
                            onClick={() => onAttachMaterial(material)}
                            className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-2.5 py-1 text-xs font-bold text-white hover:bg-emerald-700 transition-colors disabled:opacity-50"
                          >
                            <Link2 className="h-3 w-3" />
                            <span>Gắn vào buổi</span>
                          </button>
                        )}
                        <button
                          type="button"
                          disabled={
                            isDeletingMaterial ||
                            isAttachingMaterial ||
                            isDetachingMaterial
                          }
                          onClick={() => setConfirmation({ action: "delete", material })}
                          className="inline-flex items-center gap-1 rounded-lg border border-red-200 bg-white px-2.5 py-1 text-xs font-semibold text-red-600 transition-colors hover:bg-red-50 disabled:opacity-50"
                          aria-label={`Xóa hẳn tài liệu ${material.title}`}
                        >
                          <Trash2 className="h-3 w-3" />
                          <span>Xóa</span>
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}
      </div>

      <ConfirmDialog
        isOpen={confirmation !== null}
        title={
          confirmation?.action === "complete"
            ? "Hoàn thành buổi học?"
            : confirmation?.action === "detach"
              ? "Gỡ tài liệu khỏi buổi học?"
              : "Xóa hẳn tài liệu?"
        }
        description={
          confirmation?.action === "complete" ? (
            <>Buổi học của <strong>{session.className}</strong> sẽ được chuyển sang trạng thái đã hoàn thành.</>
          ) : confirmation?.action === "detach" ? (
            <><strong>{confirmation.material.title}</strong> chỉ được gỡ khỏi buổi học này và vẫn còn trong thư viện tài liệu của bạn.</>
          ) : confirmation?.action === "delete" ? (
            <><strong>{confirmation.material.title}</strong> sẽ bị xóa khỏi thư viện và mọi buổi học đang sử dụng. Thao tác này không thể khôi phục.</>
          ) : null
        }
        confirmLabel={
          confirmation?.action === "complete"
            ? "Hoàn thành"
            : confirmation?.action === "detach"
              ? "Gỡ khỏi buổi"
              : "Xóa tài liệu"
        }
        tone={confirmation?.action === "complete" ? "primary" : "danger"}
        isPending={
          confirmation?.action === "complete"
            ? isCompletingSession
            : confirmation?.action === "detach"
              ? isDetachingMaterial
              : isDeletingMaterial
        }
        onClose={() => setConfirmation(null)}
        onConfirm={() => {
          if (confirmation?.action === "complete") onCompleteSession(session);
          if (confirmation?.action === "detach") onDetachMaterial(confirmation.material.id);
          if (confirmation?.action === "delete") onDeleteMaterial(confirmation.material);
          setConfirmation(null);
        }}
      />
    </div>
  );
}
