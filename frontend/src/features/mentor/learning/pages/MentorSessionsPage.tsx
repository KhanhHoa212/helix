import { useEffect, useState, type FormEvent } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  BookOpen,
  CalendarDays,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  ClipboardCheck,
  ExternalLink,
  Filter,
  Link2,
  RefreshCw,
  Save,
  Unlink,
  UploadCloud,
  Users,
  Video,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { Button, Input } from "@/components/ui";
import { mentorLearningApi } from "@/features/mentor/learning/api/learningApi";
import type {
  AttendanceDto,
  MaterialDto,
  SessionDto,
} from "@/features/mentor/learning/types";
import { getApiErrorMessage } from "@/shared/api/getApiErrorMessage";
import { formatDate } from "@/shared/utils/date";

const PAGE_SIZE = 8;
const fieldClass =
  "mt-1 block h-11 w-full rounded-xl border border-slate-300 bg-white px-3 text-sm text-slate-900 outline-none transition focus:border-emerald-500 focus:ring-2 focus:ring-emerald-500/15 disabled:bg-slate-50";

interface AttendanceRowProps {
  row: AttendanceDto;
  isSaving: boolean;
  onSave: (studentId: number, status: number, note?: string) => void;
}

function AttendanceRow({ row, isSaving, onSave }: AttendanceRowProps) {
  const [status, setStatus] = useState(row.status);
  const [note, setNote] = useState(row.note ?? "");
  const changed = status !== row.status || note.trim() !== (row.note ?? "");

  useEffect(() => {
    setStatus(row.status);
    setNote(row.note ?? "");
  }, [row.note, row.status]);

  return (
    <div className="grid gap-3 border-b border-slate-100 py-3 last:border-0 sm:grid-cols-[minmax(150px,1fr)_150px_minmax(170px,1fr)_auto] sm:items-end">
      <div className="min-w-0">
        <p className="truncate text-sm font-bold text-slate-900">
          {row.studentName}
        </p>
        <p
          className={`text-xs font-medium ${row.isLocked ? "text-amber-700" : "text-slate-500"}`}
        >
          {row.isRecorded ? "Đã ghi nhận" : "Chưa ghi nhận"}
          {row.isLocked ? " · Đã khóa" : ""}
        </p>
      </div>
      <label className="text-xs font-bold text-slate-700">
        Trạng thái
        <select
          aria-label={`Điểm danh ${row.studentName}`}
          disabled={row.isLocked || isSaving}
          value={status}
          onChange={(event) =>
            setStatus(Number(event.target.value) as AttendanceDto["status"])
          }
          className={fieldClass}
        >
          <option value={0}>Có mặt</option>
          <option value={1}>Đi muộn</option>
          <option value={2}>Vắng</option>
          <option value={3}>Có phép</option>
        </select>
      </label>
      <Input
        label="Ghi chú"
        maxLength={255}
        disabled={row.isLocked || isSaving}
        value={note}
        onChange={(event) => setNote(event.target.value)}
      />
      <Button
        size="sm"
        disabled={row.isLocked || !changed}
        isLoading={isSaving}
        onClick={() => onSave(row.studentId, status, note.trim() || undefined)}
        leadingIcon={<Save className="h-4 w-4" />}
      >
        Lưu
      </Button>
    </div>
  );
}

function SessionStatusBadge({ status }: { status: SessionDto["status"] }) {
  const styles =
    status === 0
      ? "border-sky-200 bg-sky-50 text-sky-700"
      : status === 1
        ? "border-emerald-200 bg-emerald-50 text-emerald-700"
        : "border-slate-200 bg-slate-100 text-slate-600";
  const label =
    status === 0 ? "Sắp diễn ra" : status === 1 ? "Đã hoàn thành" : "Đã hủy";
  return (
    <span
      className={`inline-flex rounded-full border px-2.5 py-1 text-[11px] font-bold ${styles}`}
    >
      {label}
    </span>
  );
}

export default function MentorSessionsPage() {
  const queryClient = useQueryClient();
  const [page, setPage] = useState(1);
  const [statusFilter, setStatusFilter] = useState("");
  const [selected, setSelected] = useState<SessionDto | null>(null);
  const [activeTab, setActiveTab] = useState<
    "details" | "attendance" | "materials"
  >("details");
  const [isUploadOpen, setIsUploadOpen] = useState(false);
  const [meetingLink, setMeetingLink] = useState("");
  const [recordingLink, setRecordingLink] = useState("");
  const [notes, setNotes] = useState("");
  const [materialClassId, setMaterialClassId] = useState(0);
  const [materialTitle, setMaterialTitle] = useState("");
  const [skillAreaId, setSkillAreaId] = useState(0);
  const [materialLevel, setMaterialLevel] = useState(3);
  const [materialSource, setMaterialSource] = useState<"file" | "link">("file");
  const [materialFile, setMaterialFile] = useState<File | null>(null);
  const [externalUrl, setExternalUrl] = useState("");
  const [materialError, setMaterialError] = useState<string | null>(null);
  const [fileInputKey, setFileInputKey] = useState(0);

  const listParams = {
    pageNumber: page,
    pageSize: PAGE_SIZE,
    status:
      statusFilter === ""
        ? undefined
        : (Number(statusFilter) as SessionDto["status"]),
  };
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
    enabled: Boolean(selected && activeTab === "attendance"),
  });
  const materials = useQuery({
    queryKey: ["class-materials", selected?.classId],
    queryFn: () => mentorLearningApi.materials(selected!.classId),
    enabled: Boolean(selected && activeTab === "materials"),
  });
  const sessionMaterials = useQuery({
    queryKey: ["session-materials", selected?.id],
    queryFn: () => mentorLearningApi.sessionMaterials(selected!.id),
    enabled: Boolean(selected && activeTab === "materials"),
  });

  const refreshSessions = () =>
    void queryClient.invalidateQueries({ queryKey: ["mentor-sessions"] });
  const complete = useMutation({
    mutationFn: mentorLearningApi.completeSession,
    onSuccess: (updated) => {
      toast.success("Đã hoàn thành buổi học");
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
      toast.success("Đã lưu thông tin giảng dạy");
      setSelected(updated);
      refreshSessions();
    },
    onError: (error) =>
      toast.error(
        getApiErrorMessage(error, "Không thể lưu thông tin giảng dạy."),
      ),
  });
  const record = useMutation({
    mutationFn: ({
      studentId,
      status,
      note,
    }: {
      studentId: number;
      status: number;
      note?: string;
    }) =>
      mentorLearningApi.recordAttendance(selected!.id, studentId, status, note),
    onSuccess: () => {
      toast.success("Đã lưu điểm danh");
      void queryClient.invalidateQueries({
        queryKey: ["session-attendance", selected?.id],
      });
    },
    onError: (error) =>
      toast.error(getApiErrorMessage(error, "Không thể cập nhật điểm danh.")),
  });
  const attach = useMutation({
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
  const detach = useMutation({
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
  const upload = useMutation({
    mutationFn: mentorLearningApi.uploadMaterial,
    onSuccess: (material) => {
      setMaterialTitle("");
      setMaterialFile(null);
      setExternalUrl("");
      setMaterialError(null);
      setFileInputKey((value) => value + 1);
      void queryClient.invalidateQueries({
        queryKey: ["class-materials", material.classId],
      });
      if (selected?.classId === material.classId) attach.mutate(material);
      else toast.success("Đã thêm tài liệu vào thư viện lớp");
    },
    onError: (error) =>
      toast.error(getApiErrorMessage(error, "Không thể tải tài liệu.")),
  });

  const chooseSession = (session: SessionDto) => {
    setSelected(session);
    setMaterialClassId(session.classId);
    setMeetingLink(session.meetingLink ?? "");
    setRecordingLink(session.recordingLink ?? "");
    setNotes(session.notes ?? "");
    setActiveTab("details");
    setTimeout(
      () =>
        document
          .getElementById("mentor-session-workspace")
          ?.scrollIntoView({ behavior: "smooth", block: "start" }),
      50,
    );
  };
  const submitMaterial = (event: FormEvent) => {
    event.preventDefault();
    setMaterialError(null);
    if (!materialClassId)
      return setMaterialError("Vui lòng chọn lớp nhận tài liệu.");
    if (!skillAreaId)
      return setMaterialError("Vui lòng chọn kỹ năng của tài liệu.");
    if (!materialTitle.trim())
      return setMaterialError("Vui lòng nhập tên tài liệu.");
    if (materialSource === "file" && !materialFile)
      return setMaterialError("Vui lòng chọn file PDF, DOCX hoặc MP4.");
    if (materialSource === "link" && !/^https:\/\//i.test(externalUrl.trim()))
      return setMaterialError("Liên kết tài liệu phải bắt đầu bằng https://.");
    const form = new FormData();
    form.append("classId", String(materialClassId));
    form.append("title", materialTitle.trim());
    form.append("skillAreaId", String(skillAreaId));
    form.append("level", String(materialLevel));
    if (materialSource === "link") {
      form.append("fileType", "3");
      form.append("externalUrl", externalUrl.trim());
    } else {
      const extension = materialFile!.name.split(".").pop()?.toLowerCase();
      form.append(
        "fileType",
        extension === "pdf" ? "0" : extension === "docx" ? "1" : "2",
      );
      form.append("file", materialFile!);
    }
    upload.mutate(form);
  };
  const openMaterial = async (material: MaterialDto) => {
    const tab = window.open("", "_blank");
    try {
      const { url } = await mentorLearningApi.materialAccessUrl(material.id);
      if (tab) {
        tab.opener = null;
        tab.location.href = url;
      } else window.location.assign(url);
    } catch (error) {
      tab?.close();
      toast.error(getApiErrorMessage(error, "Không thể mở tài liệu."));
    }
  };

  const result = sessions.data;
  const totalPages = Math.max(result?.totalPages ?? 1, 1);
  const stats = [
    { label: "Tổng buổi", value: result?.totalCount ?? 0, icon: CalendarDays },
    {
      label: "Trang hiện tại",
      value: result?.items.length ?? 0,
      icon: ClipboardCheck,
    },
    {
      label: "Sắp diễn ra · trang",
      value: result?.items.filter((item) => item.status === 0).length ?? 0,
      icon: Video,
    },
    {
      label: "Hoàn thành · trang",
      value: result?.items.filter((item) => item.status === 1).length ?? 0,
      icon: CheckCircle2,
    },
  ];
  useEffect(() => {
    if (!sessions.isFetching && page > totalPages) setPage(totalPages);
  }, [page, sessions.isFetching, totalPages]);

  return (
    <div className="mx-auto w-full max-w-7xl space-y-4 pb-12">
      <header className="relative overflow-hidden rounded-2xl bg-gradient-to-r from-emerald-600 via-teal-600 to-emerald-700 p-5 text-white shadow-lg shadow-emerald-600/15 sm:p-6">
        <div className="relative z-10 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <p className="text-xs font-bold uppercase tracking-widest text-emerald-100">
              Mentor Workspace
            </p>
            <h1 className="mt-1 text-xl font-black sm:text-2xl">
              Buổi học, điểm danh & tài liệu
            </h1>
            <p className="mt-1 max-w-2xl text-sm text-emerald-50">
              Mở một buổi học để quản lý toàn bộ công việc giảng dạy trong cùng
              một workspace.
            </p>
          </div>
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="border-white/40 bg-white/10 text-white hover:bg-white/20"
            onClick={() => void sessions.refetch()}
            leadingIcon={
              <RefreshCw
                className={`h-4 w-4 ${sessions.isFetching ? "animate-spin" : ""}`}
              />
            }
          >
            Làm mới
          </Button>
        </div>
      </header>

      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        {stats.map(({ label, value, icon: Icon }) => (
          <div
            key={label}
            className="flex items-center gap-3 rounded-xl border border-emerald-100 bg-white p-3 shadow-sm"
          >
            <div className="rounded-lg bg-emerald-50 p-2 text-emerald-700">
              <Icon className="h-4 w-4" />
            </div>
            <div>
              <p className="text-[11px] font-medium text-slate-500">{label}</p>
              <p className="text-lg font-black text-slate-900">
                {sessions.isLoading ? "—" : value}
              </p>
            </div>
          </div>
        ))}
      </div>

      <section className="rounded-2xl border border-slate-200 bg-white shadow-sm">
        <div className="flex flex-col gap-3 border-b border-slate-100 p-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="font-black text-slate-900">
              Buổi học được phân công
            </h2>
            <p className="text-xs text-slate-500">
              Chọn buổi học để mở khu vực thao tác.
            </p>
          </div>
          <label className="flex items-center gap-2 text-xs font-bold text-slate-600">
            <Filter className="h-4 w-4 text-emerald-600" />
            <span className="sr-only">Lọc trạng thái</span>
            <select
              value={statusFilter}
              onChange={(e) => {
                setStatusFilter(e.target.value);
                setPage(1);
              }}
              className="h-9 rounded-lg border border-slate-300 bg-white px-3 outline-none focus:border-emerald-500 focus:ring-2 focus:ring-emerald-500/15"
            >
              <option value="">Tất cả trạng thái</option>
              <option value="0">Sắp diễn ra</option>
              <option value="1">Đã hoàn thành</option>
              <option value="2">Đã hủy</option>
            </select>
          </label>
        </div>
        <div className="p-4">
          {sessions.isLoading && (
            <div className="grid gap-3 sm:grid-cols-2">
              {[1, 2, 3, 4].map((item) => (
                <div
                  key={item}
                  className="h-28 animate-pulse rounded-xl bg-slate-100"
                />
              ))}
            </div>
          )}
          {sessions.isError && (
            <div
              role="alert"
              className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700"
            >
              Không tải được buổi học.{" "}
              <button
                className="font-bold underline"
                onClick={() => void sessions.refetch()}
              >
                Thử lại
              </button>
            </div>
          )}
          {!sessions.isLoading &&
            !sessions.isError &&
            result?.items.length === 0 && (
              <div className="rounded-xl border border-dashed border-slate-300 bg-slate-50 p-8 text-center text-sm text-slate-500">
                Không có buổi học phù hợp.
              </div>
            )}
          <div className="grid gap-3 lg:grid-cols-2">
            {result?.items.map((session) => (
              <article
                key={session.id}
                className={`rounded-xl border p-4 transition ${selected?.id === session.id ? "border-emerald-400 bg-emerald-50/60 ring-2 ring-emerald-500/10" : "border-slate-200 hover:border-emerald-300"}`}
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <h3 className="truncate font-black text-slate-900">
                      {session.className}
                    </h3>
                    <p className="mt-1 text-xs text-slate-500">
                      {formatDate(session.sessionDate, "DD/MM/YYYY")} ·{" "}
                      {session.startTime.slice(0, 5)}–
                      {session.endTime.slice(0, 5)}
                    </p>
                  </div>
                  <SessionStatusBadge status={session.status} />
                </div>
                <div className="mt-4 flex flex-wrap gap-2">
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => chooseSession(session)}
                    leadingIcon={<ClipboardCheck className="h-4 w-4" />}
                  >
                    {selected?.id === session.id ? "Đang mở" : "Mở workspace"}
                  </Button>
                  {session.status === 0 && (
                    <Button
                      size="sm"
                      className="bg-emerald-600 hover:bg-emerald-700"
                      isLoading={
                        complete.isPending &&
                        complete.variables?.id === session.id
                      }
                      onClick={() =>
                        window.confirm("Xác nhận hoàn thành buổi học này?") &&
                        complete.mutate(session)
                      }
                      leadingIcon={<CheckCircle2 className="h-4 w-4" />}
                    >
                      Hoàn thành
                    </Button>
                  )}
                </div>
              </article>
            ))}
          </div>
        </div>
        {!sessions.isLoading &&
          !sessions.isError &&
          (result?.totalCount ?? 0) > 0 && (
            <nav
              aria-label="Phân trang buổi học"
              className="flex items-center justify-between border-t border-slate-100 px-4 py-3"
            >
              <p className="text-xs text-slate-500">
                Trang <b>{result?.pageNumber}</b>/{totalPages} ·{" "}
                {result?.totalCount} buổi
              </p>
              <div className="flex gap-2">
                <Button
                  size="sm"
                  variant="outline"
                  disabled={!result?.hasPreviousPage || sessions.isFetching}
                  onClick={() => setPage((value) => Math.max(1, value - 1))}
                  aria-label="Trang trước"
                >
                  <ChevronLeft className="h-4 w-4" />
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  disabled={!result?.hasNextPage || sessions.isFetching}
                  onClick={() => setPage((value) => value + 1)}
                  aria-label="Trang sau"
                >
                  <ChevronRight className="h-4 w-4" />
                </Button>
              </div>
            </nav>
          )}
      </section>

      {selected && (
        <section
          id="mentor-session-workspace"
          className="scroll-mt-24 overflow-hidden rounded-2xl border border-emerald-200 bg-white shadow-sm"
        >
          <div className="flex flex-col gap-3 bg-gradient-to-r from-emerald-50 to-teal-50 p-4 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <p className="text-xs font-bold uppercase tracking-wider text-emerald-700">
                Workspace đang mở
              </p>
              <h2 className="font-black text-slate-900">
                {selected.className} ·{" "}
                {formatDate(selected.sessionDate, "DD/MM/YYYY")}
              </h2>
            </div>
            <button
              type="button"
              onClick={() => setSelected(null)}
              className="self-start rounded-lg p-2 text-slate-500 hover:bg-white"
              aria-label="Đóng workspace"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
          <div
            className="flex overflow-x-auto border-b border-slate-200 px-3"
            role="tablist"
            aria-label="Công việc buổi học"
          >
            {(
              [
                ["details", "Giảng dạy", Video],
                ["attendance", "Điểm danh", Users],
                ["materials", "Tài liệu", BookOpen],
              ] as const
            ).map(([key, label, Icon]) => (
              <button
                key={key}
                type="button"
                role="tab"
                aria-selected={activeTab === key}
                onClick={() => setActiveTab(key)}
                className={`inline-flex shrink-0 items-center gap-2 border-b-2 px-4 py-3 text-sm font-bold ${activeTab === key ? "border-emerald-600 text-emerald-700" : "border-transparent text-slate-500 hover:text-slate-800"}`}
              >
                <Icon className="h-4 w-4" />
                {label}
              </button>
            ))}
          </div>
          {activeTab === "details" && (
            <div className="grid gap-4 p-4 sm:p-5 md:grid-cols-2">
              <Input
                label="Link vào lớp (HTTPS)"
                type="url"
                value={meetingLink}
                onChange={(e) => setMeetingLink(e.target.value)}
              />
              <Input
                label="Link bản ghi (HTTPS)"
                type="url"
                value={recordingLink}
                onChange={(e) => setRecordingLink(e.target.value)}
              />
              <label className="text-sm font-bold text-slate-700 md:col-span-2">
                Ghi chú sau buổi học
                <textarea
                  rows={4}
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  className={`${fieldClass} h-auto py-3`}
                />
              </label>
              <div className="md:col-span-2">
                <Button
                  className="bg-emerald-600 hover:bg-emerald-700"
                  onClick={() => saveDetails.mutate()}
                  isLoading={saveDetails.isPending}
                  leadingIcon={<Save className="h-4 w-4" />}
                >
                  Lưu thông tin
                </Button>
              </div>
            </div>
          )}
          {activeTab === "attendance" && (
            <div className="p-4 sm:p-5">
              <div className="mb-4">
                <h3 className="font-black text-slate-900">Điểm danh lớp</h3>
                <p className="text-xs text-slate-500">
                  Bản ghi quá thời hạn chỉnh sửa sẽ được hiển thị ở trạng thái
                  Đã khóa.
                </p>
              </div>
              {attendance.isLoading && (
                <p className="text-sm text-slate-500">Đang tải danh sách…</p>
              )}
              {attendance.isError && (
                <p role="alert" className="text-sm text-red-600">
                  Không tải được danh sách lớp.
                </p>
              )}
              {!attendance.isLoading &&
                !attendance.isError &&
                attendance.data?.length === 0 && (
                  <p className="rounded-xl bg-slate-50 p-4 text-sm text-slate-600">
                    Lớp chưa có học sinh đang theo học.
                  </p>
                )}
              {attendance.data?.map((row) => (
                <AttendanceRow
                  key={row.studentId}
                  row={row}
                  isSaving={record.isPending}
                  onSave={(studentId, status, note) =>
                    record.mutate({ studentId, status, note })
                  }
                />
              ))}
            </div>
          )}
          {activeTab === "materials" && (
            <div className="p-4 sm:p-5">
              <div className="mb-4 flex items-center justify-between gap-3">
                <div>
                  <h3 className="font-black text-slate-900">
                    Thư viện tài liệu lớp
                  </h3>
                  <p className="text-xs text-slate-500">
                    Một file trên R2 có thể dùng lại cho nhiều buổi.
                  </p>
                </div>
                <Button
                  size="sm"
                  className="bg-emerald-600 hover:bg-emerald-700"
                  onClick={() => {
                    setMaterialClassId(selected.classId);
                    setIsUploadOpen(true);
                  }}
                  leadingIcon={<UploadCloud className="h-4 w-4" />}
                >
                  Thêm tài liệu
                </Button>
              </div>
              {materials.isLoading && (
                <p className="text-sm text-slate-500">Đang tải thư viện…</p>
              )}
              {(materials.isError || sessionMaterials.isError) && (
                <p role="alert" className="text-sm text-red-600">
                  Không tải được tài liệu.
                </p>
              )}
              {!materials.isLoading &&
                !materials.isError &&
                materials.data?.items.length === 0 && (
                  <p className="rounded-xl bg-slate-50 p-4 text-sm text-slate-600">
                    Thư viện lớp chưa có tài liệu.
                  </p>
                )}
              {materials.data?.items.map((material) => {
                const isAttached =
                  sessionMaterials.data?.some(
                    (item) => item.material.id === material.id,
                  ) ?? false;
                return (
                  <div
                    key={material.id}
                    className="flex flex-col justify-between gap-3 border-b border-slate-100 py-3 last:border-0 sm:flex-row sm:items-center"
                  >
                    <div className="min-w-0">
                      <p className="truncate text-sm font-bold text-slate-900">
                        {material.title}
                      </p>
                      <p className="text-xs text-slate-500">
                        {material.skillAreaName}
                      </p>
                    </div>
                    <div className="flex flex-wrap gap-2">
                      <Button
                        size="sm"
                        variant="ghost"
                        onClick={() => void openMaterial(material)}
                        leadingIcon={<ExternalLink className="h-4 w-4" />}
                      >
                        Mở
                      </Button>
                      {isAttached ? (
                        <Button
                          size="sm"
                          variant="outline"
                          isLoading={detach.isPending}
                          onClick={() => detach.mutate(material.id)}
                          leadingIcon={<Unlink className="h-4 w-4" />}
                        >
                          Gỡ khỏi buổi
                        </Button>
                      ) : (
                        <Button
                          size="sm"
                          className="bg-emerald-600 hover:bg-emerald-700"
                          isLoading={attach.isPending}
                          onClick={() => attach.mutate(material)}
                          leadingIcon={<Link2 className="h-4 w-4" />}
                        >
                          Gắn vào buổi
                        </Button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      )}

      <section className="rounded-2xl border border-slate-200 bg-white shadow-sm">
        <button
          type="button"
          onClick={() => setIsUploadOpen((value) => !value)}
          aria-expanded={isUploadOpen}
          aria-controls="material-upload-form"
          className="flex w-full items-center justify-between gap-3 p-4 text-left"
        >
          <div>
            <h2 className="font-black text-slate-900">
              Tải tài liệu lớp lên R2
            </h2>
            <p className="text-xs text-slate-500">
              Tải một lần, dùng lại cho nhiều buổi học.
            </p>
          </div>
          <span className="rounded-lg bg-emerald-50 px-3 py-1.5 text-xs font-bold text-emerald-700">
            {isUploadOpen ? "Thu gọn" : "Mở biểu mẫu"}
          </span>
        </button>
        {isUploadOpen && (
          <form
            id="material-upload-form"
            noValidate
            onSubmit={submitMaterial}
            className="grid gap-4 border-t border-slate-100 p-4 sm:p-5 md:grid-cols-2"
          >
            <label className="text-sm font-bold text-slate-700">
              Lớp
              <select
                value={materialClassId || ""}
                onChange={(e) => setMaterialClassId(Number(e.target.value))}
                className={fieldClass}
              >
                <option value="">Chọn lớp</option>
                {options.data?.classes.map((item) => (
                  <option key={item.id} value={item.id}>
                    {item.name}
                  </option>
                ))}
              </select>
            </label>
            <label className="text-sm font-bold text-slate-700">
              Kỹ năng
              <select
                value={skillAreaId || ""}
                onChange={(e) => setSkillAreaId(Number(e.target.value))}
                className={fieldClass}
              >
                <option value="">Chọn kỹ năng</option>
                {options.data?.skillAreas.map((item) => (
                  <option key={item.id} value={item.id}>
                    {item.name}
                  </option>
                ))}
              </select>
            </label>
            <Input
              label="Tên tài liệu"
              maxLength={255}
              value={materialTitle}
              onChange={(e) => setMaterialTitle(e.target.value)}
            />
            <label className="text-sm font-bold text-slate-700">
              Trình độ
              <select
                value={materialLevel}
                onChange={(e) => setMaterialLevel(Number(e.target.value))}
                className={fieldClass}
              >
                <option value={0}>Beginner</option>
                <option value={1}>Elementary</option>
                <option value={2}>Intermediate</option>
                <option value={3}>Tất cả</option>
              </select>
            </label>
            <label className="text-sm font-bold text-slate-700">
              Nguồn tài liệu
              <select
                value={materialSource}
                onChange={(e) =>
                  setMaterialSource(e.target.value as "file" | "link")
                }
                className={fieldClass}
              >
                <option value="file">Tải file lên</option>
                <option value="link">Liên kết HTTPS</option>
              </select>
            </label>
            {materialSource === "file" ? (
              <Input
                key={fileInputKey}
                label="File PDF, DOCX hoặc MP4"
                type="file"
                accept=".pdf,.docx,.mp4"
                onChange={(e) => setMaterialFile(e.target.files?.[0] ?? null)}
              />
            ) : (
              <Input
                label="Liên kết tài liệu"
                type="url"
                value={externalUrl}
                onChange={(e) => setExternalUrl(e.target.value)}
              />
            )}
            {options.isError && (
              <p role="alert" className="text-sm text-red-600 md:col-span-2">
                Không tải được danh sách lớp và kỹ năng.
              </p>
            )}
            {materialError && (
              <p
                role="alert"
                className="text-sm font-medium text-red-600 md:col-span-2"
              >
                {materialError}
              </p>
            )}
            <div className="flex gap-2 md:col-span-2">
              <Button
                type="submit"
                className="bg-emerald-600 hover:bg-emerald-700"
                disabled={
                  options.isLoading ||
                  options.isError ||
                  !options.data?.classes.length ||
                  !options.data?.skillAreas.length
                }
                isLoading={upload.isPending}
                leadingIcon={<UploadCloud className="h-4 w-4" />}
              >
                Tải lên R2
              </Button>
              <Button
                type="button"
                variant="ghost"
                onClick={() => setIsUploadOpen(false)}
              >
                Hủy
              </Button>
            </div>
          </form>
        )}
      </section>
    </div>
  );
}
