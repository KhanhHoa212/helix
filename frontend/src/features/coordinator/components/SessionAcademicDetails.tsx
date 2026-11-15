import { formatNumber } from "@/shared/i18n/formatting";
import { useTranslation } from "@/shared/i18n";
import { useState } from "react";
import {
  ClipboardList,
  Download,
  ExternalLink,
  FileText,
  Loader2,
  Paperclip,
  Video,
  FolderOpen,
  ChevronDown,
  ChevronUp,
} from "lucide-react";
import { Button, Tabs } from "@/components/ui";
import { ErrorState } from "@/components/common/AsyncStates";
import Pagination from "@/components/common/Pagination";
import ReadOnlyAssignmentList from "@/features/coordinator/components/ReadOnlyAssignmentList";
import { sessionsApi } from "@/features/sessions/api/sessionsApi";
import { materialsApi } from "@/features/materials/api/materialsApi";
import {
  MaterialTypeBadge,
  MaterialTypeIcon,
} from "@/features/materials/components/MaterialTable";
import {
  downloadMaterial,
  materialDownloadName,
} from "@/features/materials/utils/downloadMaterial";
import { useApiResource } from "@/shared/hooks/useApiResource";
import { ApiError, normalizeApiError } from "@/shared/api/apiError";
import { DEFAULT_PAGE_SIZE } from "@/shared/constants/pagination";
import type { Session } from "@/features/sessions/types";
import type { Material, SessionMaterial } from "@/features/materials/types";
import type { AcademicFeedback as FeedbackMessage } from "@/features/coordinator/utils/academicMessage";
import { DolphinSpinner } from "@/components/common/DolphinMascot";

export function formatFileSize(bytes?: number | null): string {
  if (!bytes || bytes <= 0) return "—";
  if (bytes < 1024) return `${formatNumber(bytes)} B`;
  if (bytes < 1024 * 1024)
    return `${formatNumber(bytes / 1024, { minimumFractionDigits: 1, maximumFractionDigits: 1 })} KB`;
  return `${formatNumber(bytes / (1024 * 1024), { minimumFractionDigits: 1, maximumFractionDigits: 1 })} MB`;
}

async function accessMaterial(material: Material): Promise<void> {
  if (material.fileType !== "Link") {
    const result = await materialsApi.download(material.id);
    await downloadMaterial(
      result.url,
      materialDownloadName(material.title, material.fileType),
    );
    return;
  }

  // Reserve the tab in the click event so async authorization is not blocked as a popup.
  const tab = window.open("about:blank", "_blank");
  if (!tab)
    throw new ApiError({
      code: "MATERIAL_POPUP_BLOCKED",
      message: "Allow pop-ups to open this material.",
    });
  tab.opener = null;
  try {
    const result = await materialsApi.access(material.id);
    const url = new URL(result.url);
    if (url.protocol !== "https:" && url.protocol !== "http:")
      throw new ApiError({
        code: "MATERIAL_LINK_UNAVAILABLE",
        message: "The material link is unavailable.",
      });
    tab.location.href = url.href;
  } catch (error) {
    tab.close();
    throw error;
  }
}

interface SessionMaterialsListProps {
  sessionId: number;
  onFeedback: (msg: FeedbackMessage) => void;
}

export function SessionMaterialsList({
  sessionId,
  onFeedback,
}: SessionMaterialsListProps) {
  const { t } = useTranslation();
  const [downloadingId, setDownloadingId] = useState<number | null>(null);

  const materialsResource = useApiResource(
    (signal) => sessionsApi.materials(sessionId, { signal }),
    [sessionId],
    {
      queryKey: ["sessions", sessionId, "materials"],
    },
  );

  const handleDownload = async (material: Material) => {
    try {
      setDownloadingId(material.id);
      await accessMaterial(material);
    } catch (error) {
      onFeedback({
        tone: "danger",
        text: normalizeApiError(error),
      });
    } finally {
      setDownloadingId(null);
    }
  };

  if (materialsResource.loading) {
    return (
      <div className="flex items-center justify-center py-6 text-xs text-ink-muted">
        <DolphinSpinner size={16} className="mr-2" />
        {t("academic:classContent.loadingMaterials")}
      </div>
    );
  }

  if (materialsResource.error) {
    return (
      <ErrorState
        error={materialsResource.error}
        onRetry={materialsResource.reload}
      />
    );
  }

  const items = materialsResource.data || [];

  if (items.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-line bg-surface-muted/30 py-6 text-center">
        <FileText size={20} className="text-ink-muted/50 mb-1.5" />
        <p className="text-[12px] font-medium text-ink-muted">
          {t("academic:classContent.noSessionMaterials")}
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-2">
      {items.map((item: SessionMaterial) => {
        const mat = item.material;
        const isDownloading = downloadingId === mat.id;
        const isLink = mat.fileType === "Link";

        return (
          <div
            key={mat.id}
            className="flex items-center justify-between gap-3 rounded-xl border border-line bg-white px-3.5 py-2.5 shadow-xs hover:border-brand-200 transition-colors"
          >
            <div className="flex items-center gap-3 min-w-0">
              <MaterialTypeIcon type={mat.fileType} />
              <div className="min-w-0">
                <div className="text-[13px] font-semibold text-ink-dark truncate">
                  {mat.title}
                </div>
                <div className="flex flex-wrap items-center gap-2 mt-0.5 text-[11px] text-ink-muted">
                  <MaterialTypeBadge type={mat.fileType} />
                  <span>{mat.skillAreaName}</span>
                  {!isLink && mat.fileSize && (
                    <span>· {formatFileSize(mat.fileSize)}</span>
                  )}
                </div>
              </div>
            </div>

            <div className="shrink-0">
              <Button
                variant="outline"
                size="sm"
                disabled={isDownloading}
                icon={
                  isDownloading ? Loader2 : isLink ? ExternalLink : Download
                }
                onClick={() => handleDownload(mat)}
              >
                {isDownloading
                  ? t("academic:classContent.downloading")
                  : isLink
                    ? t("academic:classContent.open")
                    : t("academic:classContent.download")}
              </Button>
            </div>
          </div>
        );
      })}
    </div>
  );
}

interface SessionAssignmentsListProps {
  sessionId: number;
  classId: number;
  onFeedback: (msg: FeedbackMessage) => void;
}

export function SessionAssignmentsList(props: SessionAssignmentsListProps) {
  return <ReadOnlyAssignmentList {...props} />;
}

interface SessionAcademicDetailsProps {
  session: Session;
  classId: number;
  onFeedback: (msg: FeedbackMessage) => void;
}

export function SessionAcademicDetails({
  session,
  classId,
  onFeedback,
}: SessionAcademicDetailsProps) {
  const { t } = useTranslation();
  return (
    <div className="mt-3 rounded-2xl border border-line/80 bg-surface-muted/30 p-4 space-y-4">
      <p className="text-xs text-ink-muted">
        {t("academic:classContent.readOnlyHint")}
      </p>
      {/* Session Notes / Topic / Recording Bar */}
      {(session.notes || session.recordingLink) && (
        <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 rounded-xl border border-line bg-white p-3 text-[12px]">
          {session.notes && (
            <div className="text-ink-muted min-w-0">
              <strong className="font-semibold text-ink-dark">
                {t("academic:classContent.mentorNotes")}{" "}
              </strong>
              <span>{session.notes}</span>
            </div>
          )}
          {session.recordingLink && (
            <a
              href={session.recordingLink}
              target="_blank"
              rel="noreferrer"
              className="inline-flex shrink-0 items-center gap-1.5 font-semibold text-brand-700 hover:underline"
            >
              <Video size={14} />
              {t("academic:classContent.recording")}
              <ExternalLink size={12} />
            </a>
          )}
        </div>
      )}

      {/* Academic Resources Grid */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        {/* Materials Column */}
        <div className="space-y-2">
          <div className="flex items-center justify-between text-xs font-bold text-ink-dark">
            <span className="flex items-center gap-1.5">
              <Paperclip size={14} className="text-brand-600" />
              {t("academic:classContent.sessionMaterials")}
            </span>
          </div>
          <SessionMaterialsList
            sessionId={session.id}
            onFeedback={onFeedback}
          />
        </div>

        {/* Assignments Column */}
        <div className="space-y-2">
          <div className="flex items-center justify-between text-xs font-bold text-ink-dark">
            <span className="flex items-center gap-1.5">
              <ClipboardList size={14} className="text-amber-600" />
              {t("academic:classContent.linkedAssignments")}
            </span>
          </div>
          <SessionAssignmentsList
            sessionId={session.id}
            classId={classId}
            onFeedback={onFeedback}
          />
        </div>
      </div>
    </div>
  );
}

interface ClassResourceBankProps {
  classId: number;
  onFeedback: (msg: FeedbackMessage) => void;
}

function ClassMaterials({ classId, onFeedback }: ClassResourceBankProps) {
  const { t } = useTranslation();
  const [page, setPage] = useState(1);
  const [downloadingId, setDownloadingId] = useState<number | null>(null);
  const resource = useApiResource(
    (signal) =>
      materialsApi.list(
        classId,
        { pageNumber: page, pageSize: DEFAULT_PAGE_SIZE, unassignedOnly: true },
        { signal },
      ),
    [classId, page],
    { queryKey: ["materials", "class-unassigned", classId, page] },
  );
  const open = async (material: Material) => {
    setDownloadingId(material.id);
    try {
      await accessMaterial(material);
    } catch (error) {
      onFeedback({ tone: "danger", text: normalizeApiError(error) });
    } finally {
      setDownloadingId(null);
    }
  };
  if (resource.loading)
    return (
      <p role="status" className="py-4 text-xs text-ink-muted">
        {t("academic:classContent.loadingClassMaterials")}
      </p>
    );
  if (resource.error)
    return <ErrorState error={resource.error} onRetry={resource.reload} />;
  const data = resource.data;
  return (
    <section
      aria-label={t("academic:classContent.classMaterialsTitle")}
      className="space-y-3"
    >
      <p className="text-xs text-ink-muted">
        {t("academic:classContent.materialsCount", {
          count: data?.totalCount ?? 0,
        })}
      </p>
      {data?.items.length ? (
        <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
          {data.items.map((material) => (
            <div
              key={material.id}
              className="flex min-w-0 items-center justify-between gap-3 rounded-xl border border-line bg-white p-3"
            >
              <div className="flex min-w-0 items-center gap-3">
                <MaterialTypeIcon type={material.fileType} />
                <div className="min-w-0">
                  <div
                    className="truncate text-[13px] font-semibold text-ink-dark"
                    title={material.title}
                  >
                    {material.title}
                  </div>
                  <div className="mt-1 flex flex-wrap items-center gap-2 text-[11px] text-ink-muted">
                    <MaterialTypeBadge type={material.fileType} />
                    <span>{material.skillAreaName}</span>
                  </div>
                </div>
              </div>
              <Button
                variant="outline"
                size="sm"
                disabled={downloadingId !== null}
                icon={
                  downloadingId === material.id
                    ? Loader2
                    : material.fileType === "Link"
                      ? ExternalLink
                      : Download
                }
                onClick={() => void open(material)}
              >
                {downloadingId === material.id
                  ? "…"
                  : material.fileType === "Link"
                    ? t("academic:classContent.open")
                    : t("academic:classContent.download")}
              </Button>
            </div>
          ))}
        </div>
      ) : (
        <p className="py-5 text-center text-xs text-ink-muted">
          {t("academic:classContent.noClassMaterials")}
        </p>
      )}
      <Pagination
        page={page}
        totalPages={data?.totalPages}
        totalCount={data?.totalCount}
        pageSize={DEFAULT_PAGE_SIZE}
        onChange={setPage}
        disabled={resource.refreshing}
        hideOnSinglePage
      />
    </section>
  );
}

function ResourceBank({ classId, onFeedback }: ClassResourceBankProps) {
  const { t } = useTranslation();
  const [isOpen, setIsOpen] = useState(false);
  const [activeTab, setActiveTab] = useState<"materials" | "assignments">(
    "materials",
  );
  return (
    <div className="overflow-hidden rounded-xl border border-slate-200/80 bg-slate-50/50 shadow-xs">
      <button
        type="button"
        aria-expanded={isOpen}
        onClick={() => setIsOpen(!isOpen)}
        className="flex w-full items-center justify-between gap-3 px-3.5 py-2 text-left transition-colors hover:bg-slate-100/60"
      >
        <div className="flex min-w-0 items-center gap-2.5">
          <FolderOpen size={15} className="shrink-0 text-brand-700" />
          <div className="flex items-center gap-2 flex-wrap">
            <span className="text-[12.5px] font-bold text-brand-950">
              {t("academic:classContent.resourceBank")}
            </span>
            <span className="text-[11px] text-ink-muted">
              {t("academic:classContent.resourceBankHint")}
            </span>
          </div>
        </div>
        <span className="flex shrink-0 items-center gap-1.5 text-xs font-semibold text-brand-700">
          {isOpen
            ? t("academic:classContent.collapse")
            : t("academic:classContent.explore")}
          {isOpen ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
        </span>
      </button>
      {isOpen && (
        <div className="max-h-[380px] overflow-y-auto space-y-4 border-t border-line bg-surface-muted/20 p-4 sm:p-5">
          <Tabs
            label={t("academic:classContent.resources")}
            items={[
              {
                key: "materials",
                label: t("academic:classContent.classMaterials"),
              },
              {
                key: "assignments",
                label: t("academic:classContent.classAssignments"),
              },
            ]}
            active={activeTab}
            onChange={(value) =>
              setActiveTab(value as "materials" | "assignments")
            }
          />
          {activeTab === "materials" ? (
            <ClassMaterials classId={classId} onFeedback={onFeedback} />
          ) : (
            <ReadOnlyAssignmentList classId={classId} onFeedback={onFeedback} />
          )}
        </div>
      )}
    </div>
  );
}

export function ClassResourceBank(props: ClassResourceBankProps) {
  return <ResourceBank key={props.classId} {...props} />;
}
