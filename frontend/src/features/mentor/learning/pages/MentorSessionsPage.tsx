import { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  Filter,
  RefreshCw,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui";
import { mentorLearningApi } from "@/features/mentor/learning/api/learningApi";
import {
  MentorMaterialUploadModal,
  MentorSessionListCard,
  MentorSessionStatsStrip,
  MentorSessionWorkspace,
} from "@/features/mentor/learning/components";
import type {
  AttendanceStatus,
  AttendanceDto,
  MaterialDto,
  MaterialPage,
  SessionDto,
  SessionMaterialDto,
  SessionStatus,
} from "@/features/mentor/learning/types";
import { getApiErrorMessage } from "@/shared/api/getApiErrorMessage";

const PAGE_SIZE = 8;

export default function MentorSessionsPage() {
  const queryClient = useQueryClient();

  // State management for pagination & filters
  const [page, setPage] = useState(1);
  const [statusFilter, setStatusFilter] = useState("");

  // Selected session for workspace
  const [selected, setSelected] = useState<SessionDto | null>(null);

  // Teaching details form state for selected session
  const [meetingLink, setMeetingLink] = useState("");
  const [recordingLink, setRecordingLink] = useState("");
  const [notes, setNotes] = useState("");

  // Upload modal state
  const [isUploadModalOpen, setIsUploadModalOpen] = useState(false);

  // Server-side query params
  const listParams = {
    pageNumber: page,
    pageSize: PAGE_SIZE,
    status:
      statusFilter === ""
        ? undefined
        : (statusFilter as SessionStatus),
  };

  // Queries
  const sessions = useQuery({
    queryKey: ["mentor-sessions", listParams],
    queryFn: () => mentorLearningApi.sessions(listParams),
  });

  const options = useQuery({
    queryKey: ["assignment-options"],
    queryFn: mentorLearningApi.assignmentOptions,
    staleTime: 60_000,
  });

  const attendance = useQuery({
    queryKey: ["session-attendance", selected?.id],
    queryFn: () => mentorLearningApi.attendance(selected!.id),
    enabled: Boolean(selected),
  });

  const materials = useQuery({
    queryKey: ["class-materials", selected?.classId],
    queryFn: () => mentorLearningApi.materials(selected!.classId),
    enabled: Boolean(selected),
  });

  const sessionMaterials = useQuery({
    queryKey: ["session-materials", selected?.id],
    queryFn: () => mentorLearningApi.sessionMaterials(selected!.id),
    enabled: Boolean(selected),
  });

  // Keep the workspace aligned with the current page and filters.
  useEffect(() => {
    const items = sessions.data?.items ?? [];
    if (items.length === 0) {
      if (selected) setSelected(null);
      return;
    }

    const matching = selected
      ? items.find((session) => session.id === selected.id)
      : undefined;
    const next =
      matching ??
      items.find((session) => session.status === "Upcoming") ??
      items[0];

    if (!selected || !matching || matching.updatedAt !== selected.updatedAt) {
      setSelected(next);
      setMeetingLink(next.meetingLink ?? "");
      setRecordingLink(next.recordingLink ?? "");
      setNotes(next.notes ?? "");
    }
  }, [sessions.data?.items]);

  const refreshSessions = () =>
    void queryClient.invalidateQueries({ queryKey: ["mentor-sessions"] });

  // Mutations
  const complete = useMutation({
    mutationFn: mentorLearningApi.completeSession,
    onSuccess: (updated) => {
      toast.success("Đã đánh dấu hoàn thành buổi học");
      setSelected(updated);
      refreshSessions();
    },
    onError: (error) =>
      toast.error(getApiErrorMessage(error, "Không thể hoàn thành buổi học.")),
  });

  const saveDetails = useMutation({
    mutationFn: () =>
      mentorLearningApi.updateTeachingDetails(selected!, {
        meetingLink: meetingLink.trim() || undefined,
        recordingLink: recordingLink.trim() || undefined,
        notes: notes.trim() || undefined,
      }),
    onSuccess: (updated) => {
      toast.success("Đã lưu thông tin giảng dạy thành công");
      setSelected(updated);
      refreshSessions();
    },
    onError: (error) =>
      toast.error(
        getApiErrorMessage(error, "Không thể lưu thông tin giảng dạy.")
      ),
  });

  const recordAttendance = useMutation({
    mutationFn: ({
      attendance,
      status,
      note,
    }: {
      attendance: AttendanceDto;
      status: AttendanceStatus;
      note?: string;
    }) =>
      mentorLearningApi.recordAttendance(attendance, status, note),
    onSuccess: () => {
      toast.success("Đã lưu điểm danh học sinh");
      void queryClient.invalidateQueries({
        queryKey: ["session-attendance", selected?.id],
      });
    },
    onError: (error) =>
      toast.error(getApiErrorMessage(error, "Không thể cập nhật điểm danh.")),
  });

  const attachMaterial = useMutation({
    mutationFn: (material: MaterialDto) =>
      mentorLearningApi.attachSessionMaterial(selected!.id, material.id),
    onSuccess: () => {
      toast.success("Đã gắn tài liệu vào buổi học");
      void queryClient.invalidateQueries({
        queryKey: ["session-materials", selected?.id],
      });
    },
    onError: (error) =>
      toast.error(getApiErrorMessage(error, "Không thể gắn tài liệu.")),
  });

  const detachMaterial = useMutation({
    mutationFn: (materialId: number) =>
      mentorLearningApi.detachSessionMaterial(selected!.id, materialId),
    onSuccess: () => {
      toast.success("Đã gỡ tài liệu khỏi buổi học");
      void queryClient.invalidateQueries({
        queryKey: ["session-materials", selected?.id],
      });
    },
    onError: (error) =>
      toast.error(getApiErrorMessage(error, "Không thể gỡ tài liệu.")),
  });

  const deleteMaterial = useMutation({
    mutationFn: mentorLearningApi.deleteMaterial,
    onSuccess: (_, materialId) => {
      toast.success("Đã xóa tài liệu");
      queryClient.setQueriesData<MaterialPage>(
        { queryKey: ["class-materials"] },
        (current) => {
          if (!current) return current;
          const containedMaterial = current.items.some((item) => item.id === materialId);
          return {
            ...current,
            items: current.items.filter((item) => item.id !== materialId),
            totalCount: containedMaterial
              ? Math.max(0, current.totalCount - 1)
              : current.totalCount,
          };
        },
      );
      queryClient.setQueriesData<SessionMaterialDto[]>(
        { queryKey: ["session-materials"] },
        (current) =>
          current?.filter((item) => item.material.id !== materialId),
      );
      void queryClient.invalidateQueries({ queryKey: ["class-materials"] });
      void queryClient.invalidateQueries({ queryKey: ["session-materials"] });
    },
    onError: (error) =>
      toast.error(getApiErrorMessage(error, "Không thể xóa tài liệu.")),
  });

  const uploadMaterial = useMutation({
    mutationFn: mentorLearningApi.uploadMaterial,
    onSuccess: (material) => {
      toast.success("Đã tải tài liệu lên thành công");
      setIsUploadModalOpen(false);
      void queryClient.invalidateQueries({
        queryKey: ["class-materials", material.classId],
      });
      if (selected?.classId === material.classId) {
        attachMaterial.mutate(material);
      }
    },
    onError: (error) =>
      toast.error(getApiErrorMessage(error, "Không thể tải lên tài liệu.")),
  });

  const handleSelectSession = (session: SessionDto) => {
    setSelected(session);
    setMeetingLink(session.meetingLink ?? "");
    setRecordingLink(session.recordingLink ?? "");
    setNotes(session.notes ?? "");
  };

  const handleOpenMaterial = async (material: MaterialDto) => {
    const newTab = window.open("", "_blank");
    try {
      const { url } = await mentorLearningApi.materialAccessUrl(material.id);
      if (newTab) {
        newTab.opener = null;
        newTab.location.href = url;
      } else {
        window.location.assign(url);
      }
    } catch (error) {
      newTab?.close();
      toast.error(getApiErrorMessage(error, "Không thể mở tài liệu."));
    }
  };

  const result = sessions.data;
  const sessionList = result?.items ?? [];
  const totalCount = result?.totalCount ?? 0;
  const totalPages = Math.max(result?.totalPages ?? 1, 1);

  return (
    <div className="mx-auto w-full max-w-7xl space-y-4 pb-12">
      {/* 1. Header (Emerald / Teal gradient preserved) */}
      <header className="relative overflow-hidden rounded-2xl bg-gradient-to-r from-emerald-600 via-teal-600 to-emerald-700 p-4 sm:p-5 text-white shadow-lg shadow-emerald-600/15">
        <div className="relative z-10 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <div className="flex items-center gap-2">
              <span className="inline-flex items-center rounded-full bg-white/20 backdrop-blur-xs px-2.5 py-0.5 text-[11px] font-bold uppercase tracking-wider text-white">
                Khu vực giảng dạy
              </span>
              {totalCount > 0 && (
                <span className="text-xs text-emerald-100 font-semibold">
                  ({totalCount} buổi học)
                </span>
              )}
            </div>
            <h1 className="mt-1 text-lg font-black tracking-tight sm:text-2xl">
              Buổi học, điểm danh & tài liệu
            </h1>
            <p className="mt-0.5 max-w-2xl text-xs text-emerald-50 sm:text-sm">
              Xem lịch giảng dạy, lấy link vào lớp, điểm danh học sinh và quản lý tài liệu trong một giao diện tập trung.
            </p>
          </div>

          <Button
            type="button"
            variant="outline"
            size="sm"
            className="border-white/30 bg-white/10 text-white hover:bg-white/20 text-xs shrink-0 self-start sm:self-auto"
            onClick={() => void sessions.refetch()}
            leadingIcon={
              <RefreshCw
                className={`h-3.5 w-3.5 ${sessions.isFetching ? "animate-spin" : ""}`}
              />
            }
          >
            Làm mới
          </Button>
        </div>

        {/* Decorative soft glow */}
        <div className="absolute right-0 bottom-0 translate-x-12 translate-y-12 w-48 h-48 rounded-full bg-white/10 blur-xl pointer-events-none" />
      </header>

      {/* 2. Compact Stats Ribbon (Preserved Emerald color palette) */}
      <MentorSessionStatsStrip
        totalCount={totalCount}
        items={sessionList}
        isLoading={sessions.isLoading}
      />

      {/* 3. Master-Detail Layout (2 Columns on Desktop) */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12 lg:items-start">
        {/* Left Column: Session List (40% width on Desktop) */}
        <div className="lg:col-span-5 xl:col-span-4 space-y-3">
          <div className="rounded-2xl border border-slate-200/90 bg-white shadow-xs overflow-hidden">
            {/* Filter toolbar */}
            <div className="flex items-center justify-between border-b border-slate-100 p-3 bg-slate-50/70">
              <div className="flex items-center gap-1.5 text-xs font-bold text-slate-800">
                <CalendarDays className="h-4 w-4 text-emerald-600" />
                <span>Lịch buổi học</span>
              </div>

              <div className="flex items-center gap-1.5">
                <Filter className="h-3.5 w-3.5 text-slate-400" />
                <select
                  value={statusFilter}
                  aria-label="Lọc theo trạng thái"
                  onChange={(e) => {
                    setStatusFilter(e.target.value);
                    setPage(1);
                  }}
                  className="h-8 rounded-lg border border-slate-300 bg-white px-2 text-xs font-semibold text-slate-800 outline-none transition focus:border-emerald-500 focus:ring-2 focus:ring-emerald-500/15"
                >
                  <option value="">Tất cả trạng thái</option>
                  <option value="Upcoming">Sắp diễn ra</option>
                  <option value="Done">Đã hoàn thành</option>
                  <option value="Cancelled">Đã hủy</option>
                </select>
              </div>
            </div>

            {/* List Content */}
            <div className="p-3 space-y-2.5 max-h-[600px] overflow-y-auto">
              {sessions.isLoading && (
                <div className="space-y-2.5">
                  {[1, 2, 3].map((n) => (
                    <div
                      key={n}
                      className="h-20 animate-pulse rounded-xl bg-slate-100"
                    />
                  ))}
                </div>
              )}

              {sessions.isError && (
                <div
                  role="alert"
                  className="rounded-xl border border-red-200 bg-red-50 p-3 text-center text-xs text-red-700"
                >
                  <p>Không tải được danh sách buổi học.</p>
                  <button
                    onClick={() => void sessions.refetch()}
                    className="mt-1 font-bold underline text-red-800"
                  >
                    Thử lại
                  </button>
                </div>
              )}

              {!sessions.isLoading && !sessions.isError && sessionList.length === 0 && (
                <div className="rounded-xl border border-dashed border-slate-200 bg-slate-50 p-6 text-center text-xs text-slate-500">
                  Không có buổi học nào phù hợp với bộ lọc.
                </div>
              )}

              {!sessions.isLoading &&
                !sessions.isError &&
                sessionList.map((session) => (
                  <MentorSessionListCard
                    key={session.id}
                    session={session}
                    isSelected={selected?.id === session.id}
                    onSelect={handleSelectSession}
                  />
                ))}
            </div>

            {/* Pagination */}
            {!sessions.isLoading && !sessions.isError && totalCount > 0 && (
              <div className="flex items-center justify-between border-t border-slate-100 px-3 py-2 text-xs bg-slate-50/50">
                <span className="text-[11px] text-slate-500">
                  Trang <strong>{result?.pageNumber}</strong>/{totalPages} · {totalCount} buổi
                </span>

                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    disabled={!result?.hasPreviousPage || sessions.isFetching}
                    onClick={() => setPage((v) => Math.max(1, v - 1))}
                    aria-label="Trang trước"
                    className="rounded-lg border border-slate-300 bg-white p-1 text-slate-600 hover:bg-slate-100 disabled:opacity-40 transition-colors"
                  >
                    <ChevronLeft className="h-3.5 w-3.5" />
                  </button>

                  <button
                    type="button"
                    disabled={!result?.hasNextPage || sessions.isFetching}
                    onClick={() => setPage((v) => v + 1)}
                    aria-label="Trang sau"
                    className="rounded-lg border border-slate-300 bg-white p-1 text-slate-600 hover:bg-slate-100 disabled:opacity-40 transition-colors"
                  >
                    <ChevronRight className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Right Column: Session Workspace (60% width on Desktop) */}
        <div className="lg:col-span-7 xl:col-span-8">
          <MentorSessionWorkspace
            session={selected}
            onDeselect={() => setSelected(null)}
            meetingLink={meetingLink}
            onMeetingLinkChange={setMeetingLink}
            recordingLink={recordingLink}
            onRecordingLinkChange={setRecordingLink}
            notes={notes}
            onNotesChange={setNotes}
            onSaveDetails={() => saveDetails.mutate()}
            isSavingDetails={saveDetails.isPending}
            onCompleteSession={(session) => complete.mutate(session)}
            isCompletingSession={complete.isPending}
            attendanceList={attendance.data}
            isAttendanceLoading={attendance.isLoading}
            isAttendanceError={attendance.isError}
            onRecordAttendance={(attendanceRow, status, note) =>
              recordAttendance.mutate({ attendance: attendanceRow, status, note })
            }
            isRecordingAttendance={recordAttendance.isPending}
            materialsList={materials.data?.items}
            sessionMaterialsList={sessionMaterials.data}
            isMaterialsLoading={materials.isLoading || sessionMaterials.isLoading}
            isMaterialsError={materials.isError || sessionMaterials.isError}
            onOpenMaterial={handleOpenMaterial}
            onAttachMaterial={(mat) => attachMaterial.mutate(mat)}
            isAttachingMaterial={attachMaterial.isPending}
            onDetachMaterial={(matId) => detachMaterial.mutate(matId)}
            isDetachingMaterial={detachMaterial.isPending}
            onDeleteMaterial={(material) => deleteMaterial.mutate(material.id)}
            isDeletingMaterial={deleteMaterial.isPending}
            onOpenUploadModal={() => setIsUploadModalOpen(true)}
          />
        </div>
      </div>

      {/* 4. Upload Material Modal (Replaces the sprawling form at the bottom of the page) */}
      <MentorMaterialUploadModal
        isOpen={isUploadModalOpen}
        onClose={() => setIsUploadModalOpen(false)}
        defaultClassId={selected?.classId ?? 0}
        options={options.data}
        isOptionsLoading={options.isLoading}
        isOptionsError={options.isError}
        isSubmitting={uploadMaterial.isPending}
        onSubmit={(formData) => uploadMaterial.mutate(formData)}
      />
    </div>
  );
}
