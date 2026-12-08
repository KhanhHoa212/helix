import { useState } from "react";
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
import { normalizeUiError } from "@/shared/i18n/message";
import { normalizeApiError } from "@/shared/api/apiError";
import { formatDate } from "@/shared/utils/date";
import { toast } from "@/shared/utils/toast";
import { ErrorState, SkeletonState } from "@/components/common/AsyncStates";
import { MentorNotice, mentorMessage } from "@/features/mentor/i18n";
import { AttendanceRollCallSheet } from "@/features/attendance/components/AttendanceRollCallSheet";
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
import AdminAssignmentCard from "./AdminAssignmentCard";

/** Roll call of one lesson. Admin may record or correct the class sheet at any time once it started. */
export function AdminSessionAttendance({
  sessionId,
  cancelled,
  ended,
}: {
  sessionId: number;
  cancelled: boolean;
  /** Whether the lesson is over, so Admin remains able to record or correct attendance. */
  ended: boolean;
}) {
  const queryClient = useQueryClient();

  return (
    <AttendanceRollCallSheet
      sessionId={sessionId}
      mode="admin"
      cancelled={cancelled}
      ended={ended}
      editableHint={tr("admin:classWorkspace.attendanceNote")}
      lockedHint={tr("admin:classWorkspace.attendanceNotStarted")}
      savedToast={tr("admin:classWorkspace.attendanceSheetSaved")}
      onSaved={() => {
        void queryClient.invalidateQueries({
          queryKey: ["admin-class-workspace", "attendance", sessionId],
        });
        void queryClient.invalidateQueries({
          queryKey: ["sessions", "admin-class-workspace"],
        });
      }}
    />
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
