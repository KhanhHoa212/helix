import { useMemo, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  ClipboardList,
  Download,
  Eye,
  FileText,
  FolderOpen,
  Link2,
} from "lucide-react";
import { translate as tr } from "@/shared/i18n/config";
import { formatNumber } from "@/shared/i18n/formatting";
import { normalizeUiError } from "@/shared/i18n/message";
import { normalizeApiError } from "@/shared/api/apiError";
import { formatDate } from "@/shared/utils/date";
import { toast } from "@/shared/utils/toast";
import { ErrorState, SkeletonState } from "@/components/common/AsyncStates";
import { MentorNotice, mentorMessage } from "@/features/mentor/i18n";
import { attendanceApi } from "@/features/attendance/api/attendanceApi";
import type { Attendance } from "@/features/attendance/types";
import { fieldControlClassName } from "@/components/ui";
import { assignmentsApi } from "@/features/assignments/api/assignmentsApi";
import { sessionsApi } from "@/features/sessions/api/sessionsApi";
import { materialsApi } from "@/features/materials/api/materialsApi";
import { MaterialAudioButton } from "@/features/materials/components/MaterialAudioButton";
import { openMaterialPreview } from "@/features/materials/utils/openMaterialPreview";
import {
  downloadMaterial,
  materialDownloadName,
} from "@/features/materials/utils/downloadMaterial";
import type { Material, SessionMaterial } from "@/features/materials/types";
import { attendanceStyle } from "@/features/hope-school/components/report/statusStyles";
import StudentAvatar from "@/features/hope-school/components/StudentAvatar";
import AdminAssignmentCard from "./AdminAssignmentCard";

const ORDER = [
  "Present",
  "Late",
  "Absent",
  "Excused",
  "NotRecorded",
  "Upcoming",
] as const;

type AttendanceRowData = Attendance & {
  state: keyof typeof attendanceStyle;
};

/** One student's roll call line: status toggles save at once, the note saves on blur or Enter. */
function AdminAttendanceRow({
  row,
  index,
  canEdit,
  saving,
  onSave,
}: {
  row: AttendanceRowData;
  index: number;
  canEdit: boolean;
  saving: boolean;
  onSave: (
    row: AttendanceRowData,
    status: "Present" | "Absent",
    note: string,
  ) => void;
}) {
  const [note, setNote] = useState(row.note ?? "");
  const style = attendanceStyle[row.state];
  const disabled = !canEdit || saving;
  const current =
    row.isRecorded && (row.status === "Present" || row.status === "Absent")
      ? row.status
      : null;
  const noteChanged = note.trim() !== (row.note ?? "").trim();

  function commitNote() {
    // A note alone cannot create a record: it travels with the first status choice.
    if (!current || !noteChanged || disabled) return;
    onSave(row, current, note);
  }

  return (
    <tr className={row.state === "Absent" ? "bg-rose-50/40" : undefined}>
      <td className="px-3 py-2.5 tabular-nums text-ink-subtle">{index + 1}</td>
      <td className="px-3 py-2.5">
        <div className="flex items-center gap-2.5">
          <StudentAvatar name={row.studentName} />
          <div className="min-w-0">
            <p className="min-w-0 truncate font-semibold text-ink">
              {row.studentName}
            </p>
            {row.isLocked ? (
              <p className="text-[11px] text-ink-subtle">
                {tr("admin:classWorkspace.attendanceLockedHint")}
              </p>
            ) : null}
          </div>
        </div>
      </td>
      <td className="px-3 py-2.5">
        <div className="flex flex-wrap items-center gap-2">
          <span
            className={`inline-flex items-center rounded-md border px-1.5 py-0.5 text-[11px] font-medium ${style.tone}`}
          >
            {tr(style.key)}
          </span>
          <div
            className="inline-flex items-center gap-0.5 rounded-lg border border-line bg-surface-2 p-0.5"
            role="group"
            aria-label={row.studentName}
          >
            {(["Present", "Absent"] as const).map((status) => (
              <button
                key={status}
                type="button"
                aria-pressed={current === status}
                disabled={disabled}
                // Keep focus in the note: its blur would save first and swallow this click.
                // The status save already carries the note text.
                onMouseDown={(event) => event.preventDefault()}
                onClick={() => {
                  if (current !== status) onSave(row, status, note);
                }}
                className={`min-h-8 rounded-md px-2.5 py-1 text-xs font-medium disabled:cursor-not-allowed disabled:opacity-60 [@media(pointer:coarse)]:min-h-11 ${
                  current === status
                    ? "bg-brand-100 text-brand-900"
                    : "text-ink-muted hover:bg-white hover:text-ink"
                }`}
              >
                {tr(
                  status === "Present"
                    ? "attendanceSheet:present"
                    : "attendanceSheet:absent",
                )}
              </button>
            ))}
          </div>
        </div>
      </td>
      <td className="px-3 py-2.5">
        <input
          className={`${fieldControlClassName} h-8 min-h-8 rounded-md border-line bg-surface-2 px-2.5 py-1 text-xs leading-5 focus:bg-white [@media(pointer:coarse)]:h-11`}
          maxLength={255}
          value={note}
          disabled={disabled}
          aria-label={`${tr("attendanceSheet:note")} - ${row.studentName}`}
          placeholder={tr("attendanceSheet:note")}
          onChange={(event) => setNote(event.target.value)}
          onBlur={commitNote}
          onKeyDown={(event) => {
            if (event.key === "Enter") {
              event.preventDefault();
              commitNote();
            }
          }}
        />
      </td>
    </tr>
  );
}

/** Roll call of one lesson. Admin may record or correct any student at any time once it started. */
export function AdminSessionAttendance({
  sessionId,
  cancelled,
  ended,
}: {
  sessionId: number;
  cancelled: boolean;
  /** Whether the lesson is over, so an empty mark reads "not recorded" instead of "upcoming". */
  ended: boolean;
}) {
  const queryClient = useQueryClient();
  const [saving, setSaving] = useState<ReadonlySet<number>>(new Set());
  const inFlight = useRef(new Set<number>());
  const query = useQuery({
    queryKey: ["admin-class-workspace", "attendance", sessionId],
    queryFn: ({ signal }) =>
      attendanceApi.list(
        sessionId,
        { pageNumber: 1, pageSize: 100 },
        { signal },
      ),
    enabled: !cancelled,
  });
  const rows = useMemo<AttendanceRowData[]>(
    () =>
      (query.data?.items ?? []).map((row) => ({
        ...row,
        state: row.isRecorded
          ? row.status
          : ended
            ? ("NotRecorded" as const)
            : ("Upcoming" as const),
      })),
    [query.data, ended],
  );
  const counts = useMemo(() => {
    const result = new Map<string, number>();
    for (const row of rows)
      result.set(row.state, (result.get(row.state) ?? 0) + 1);
    return result;
  }, [rows]);
  // Editing opens when the lesson starts, judged on the server clock carried by the rows
  // (refreshed on every refetch, including window focus).
  const first = rows[0];
  const serverNow = Date.parse(first?.serverNow ?? "");
  const opensAt = Date.parse(first?.editableFrom ?? "");
  const canEdit =
    ended ||
    (Number.isFinite(serverNow) &&
      Number.isFinite(opensAt) &&
      serverNow >= opensAt);

  async function save(
    row: AttendanceRowData,
    status: "Present" | "Absent",
    note: string,
  ) {
    if (inFlight.current.has(row.studentId)) return;
    inFlight.current.add(row.studentId);
    setSaving(new Set(inFlight.current));
    try {
      await attendanceApi.update(sessionId, row.studentId, {
        status,
        note: note.trim() || null,
        expectedUpdatedAt: row.isRecorded ? (row.updatedAt ?? null) : null,
      });
      toast.success(
        tr("admin:classWorkspace.attendanceSaved", { name: row.studentName }),
      );
    } catch (cause) {
      const error = normalizeApiError(cause);
      toast.error(error.message);
    }
    // Refetch on success and on conflict alike, so the sheet shows the latest server state.
    try {
      await Promise.all([
        queryClient.invalidateQueries({
          queryKey: ["admin-class-workspace", "attendance", sessionId],
        }),
        queryClient.invalidateQueries({ queryKey: ["attendance-summary"] }),
      ]);
    } finally {
      inFlight.current.delete(row.studentId);
      setSaving(new Set(inFlight.current));
    }
  }

  if (cancelled)
    return (
      <p className="py-8 text-center text-sm text-ink-subtle">
        {tr("hopeRep:cancelledNoAttendance")}
      </p>
    );
  if (query.isPending) return <SkeletonState />;
  if (query.isError)
    return (
      <ErrorState
        error={normalizeApiError(query.error)}
        onRetry={() => void query.refetch()}
      />
    );
  if (rows.length === 0)
    return (
      <p className="py-8 text-center text-sm text-ink-subtle">
        {tr("hopeRep:noAttendanceRoster")}
      </p>
    );

  return (
    <div className="space-y-3">
      <p className="text-xs text-ink-muted">
        {canEdit
          ? tr("admin:classWorkspace.attendanceNote")
          : tr("admin:classWorkspace.attendanceNotStarted")}
      </p>
      <div className="flex flex-wrap gap-1.5">
        {ORDER.filter((key) => (counts.get(key) ?? 0) > 0).map((key) => (
          <span
            key={key}
            className={`inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-xs font-medium ${attendanceStyle[key].tone}`}
          >
            {tr(attendanceStyle[key].key)}
            <strong className="tabular-nums">
              {formatNumber(counts.get(key) ?? 0)}
            </strong>
          </span>
        ))}
      </div>
      <div className="relative overflow-x-auto rounded-lg border border-line">
        <table className="w-full min-w-[720px] text-left text-xs">
          <thead className="bg-slate-50 text-[11px] font-semibold uppercase tracking-wider text-ink-subtle">
            <tr>
              <th scope="col" className="w-12 px-3 py-2.5">
                #
              </th>
              <th scope="col" className="px-3 py-2.5">
                {tr("hopeRep:student")}
              </th>
              <th scope="col" className="px-3 py-2.5">
                {tr("hopeRep:reportAttendanceRate")}
              </th>
              <th scope="col" className="px-3 py-2.5">
                {tr("hopeRep:sessionNote")}
              </th>
            </tr>
          </thead>
          <tbody className="divide-y divide-line">
            {rows.map((row, index) => (
              <AdminAttendanceRow
                key={`${row.studentId}:${row.updatedAt ?? ""}`}
                row={row}
                index={index}
                canEdit={canEdit}
                saving={saving.has(row.studentId)}
                onSave={(target, status, note) =>
                  void save(target, status, note)
                }
              />
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

/** Assignments given in this lesson, read-only. */
export function AdminSessionAssignments({
  classId,
  sessionId,
}: {
  classId: number;
  sessionId: number;
}) {
  const query = useQuery({
    queryKey: ["admin-class-workspace", "session-assignments", sessionId],
    queryFn: ({ signal }) =>
      assignmentsApi.list(
        { classId, sessionId, pageNumber: 1, pageSize: 100 },
        { signal },
      ),
  });
  if (query.isPending) return <SkeletonState />;
  if (query.isError)
    return (
      <ErrorState
        error={normalizeApiError(query.error)}
        onRetry={() => void query.refetch()}
      />
    );
  if (query.data.items.length === 0)
    return (
      <div className="flex flex-col items-center gap-2 py-10 text-center text-sm text-ink-subtle">
        <ClipboardList size={22} />
        {tr("hopeRep:noLessonAssignments")}
      </div>
    );
  return (
    <ul className="space-y-3">
      {query.data.items.map((assignment) => (
        <AdminAssignmentCard key={assignment.id} assignment={assignment} />
      ))}
    </ul>
  );
}

function formatSize(bytes: number | null | undefined) {
  if (bytes == null || bytes <= 0) return null;
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function AdminMaterialRow({
  material,
  isPostSession,
}: {
  material: Material;
  isPostSession: boolean;
}) {
  const [busy, setBusy] = useState<"preview" | "download" | null>(null);
  const isLink = material.fileType === "Link";
  const canPreview =
    material.fileType !== "Docx" && material.fileType !== "Audio";

  async function preview() {
    setBusy("preview");
    try {
      await openMaterialPreview(
        async () => (await materialsApi.access(material.id)).url,
        material.fileType,
      );
    } catch (cause) {
      toast.error(
        <MentorNotice
          message={normalizeUiError(
            cause,
            mentorMessage("unableToPreviewFile"),
          )}
        />,
      );
    } finally {
      setBusy(null);
    }
  }

  async function download() {
    setBusy("download");
    try {
      const response = await materialsApi.download(material.id);
      if (!response?.url) {
        toast.error(
          <MentorNotice
            message={mentorMessage("fileDownloadLinkIsUnavailable")}
          />,
        );
        return;
      }
      await downloadMaterial(
        response.url,
        materialDownloadName(material.title, material.fileType),
      );
    } catch (cause) {
      toast.error(
        <MentorNotice
          message={normalizeUiError(
            cause,
            mentorMessage("unableToDownloadFile"),
          )}
        />,
      );
    } finally {
      setBusy(null);
    }
  }

  const size = formatSize(material.fileSize);
  const buttonClass =
    "inline-flex items-center gap-1.5 rounded-lg border border-line px-3 py-1.5 text-xs font-semibold text-ink hover:border-brand-300 hover:text-brand-700 disabled:opacity-50";
  return (
    <li className="flex flex-col gap-2 px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
      <div className="flex min-w-0 items-start gap-3">
        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-brand-50 text-brand-700">
          {isLink ? <Link2 size={16} /> : <FileText size={16} />}
        </span>
        <div className="min-w-0">
          <p className="break-words text-sm font-semibold text-ink">
            {material.title}
          </p>
          <p className="text-[11px] text-ink-subtle">
            {[
              material.fileType.toUpperCase(),
              size,
              tr("hopeRep:uploadedOn", {
                date: formatDate(material.createdAt),
              }),
              isPostSession ? tr("hopeRep:postSession") : null,
            ]
              .filter(Boolean)
              .join(" · ")}
          </p>
        </div>
      </div>
      <div className="flex shrink-0 gap-2 pl-12 sm:pl-0">
        {material.fileType === "Audio" ? (
          <MaterialAudioButton material={material} />
        ) : canPreview || isLink ? (
          <button
            type="button"
            onClick={() => void preview()}
            disabled={busy !== null}
            className={buttonClass}
          >
            <Eye size={14} />
            {isLink ? tr("hopeRep:openLink") : tr("hopeRep:preview")}
          </button>
        ) : null}
        {!isLink ? (
          <button
            type="button"
            onClick={() => void download()}
            disabled={busy !== null}
            className={buttonClass}
          >
            <Download size={14} />
            {tr("hopeRep:download")}
          </button>
        ) : null}
      </div>
    </li>
  );
}

/** Materials attached to this lesson, with preview and download only. */
export function AdminSessionMaterials({ sessionId }: { sessionId: number }) {
  const query = useQuery({
    queryKey: ["admin-class-workspace", "session-materials", sessionId],
    queryFn: ({ signal }) => sessionsApi.materials(sessionId, { signal }),
  });
  if (query.isPending) return <SkeletonState />;
  if (query.isError)
    return (
      <ErrorState
        error={normalizeApiError(query.error)}
        onRetry={() => void query.refetch()}
      />
    );
  const items: SessionMaterial[] = query.data;
  if (items.length === 0)
    return (
      <div className="flex flex-col items-center gap-2 py-10 text-center text-sm text-ink-subtle">
        <FolderOpen size={22} />
        {tr("hopeRep:noMaterials")}
      </div>
    );
  return (
    <section>
      <h3 className="mb-2 text-xs font-semibold uppercase tracking-wider text-ink-subtle">
        {tr("hopeRep:lessonMaterials")}
      </h3>
      <ul className="divide-y divide-line rounded-xl border border-line">
        {items.map((item) => (
          <AdminMaterialRow
            key={item.material.id}
            material={item.material}
            isPostSession={Boolean(item.isPostSession)}
          />
        ))}
      </ul>
    </section>
  );
}
