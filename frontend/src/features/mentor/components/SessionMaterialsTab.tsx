import React, { useState } from "react";
import {
  FileText,
  Plus,
  Search,
  Download,
  Trash2,
  FolderPlus,
  Eye,
  Loader2,
} from "lucide-react";
import { Button, Modal, Toast } from "@/components/ui";
import ConfirmDialog from "@/components/common/ConfirmDialog";
import { SkeletonState, ErrorState } from "@/components/common/AsyncStates";
import Pagination from "@/components/common/Pagination";
import { DEFAULT_PAGE_SIZE } from "@/shared/constants/pagination";
import { sessionsApi } from "@/features/sessions/api/sessionsApi";
import { materialsApi } from "@/features/materials/api/materialsApi";
import {
  MaterialTable,
  MaterialTypeBadge,
  MaterialTypeIcon,
} from "@/features/materials/components/MaterialTable";
import { openMaterialPreview } from "@/features/materials/utils/openMaterialPreview";
import {
  downloadMaterial,
  materialDownloadName,
} from "@/features/materials/utils/downloadMaterial";
import { MaterialLibraryPicker } from "@/features/materials/components/MaterialLibraryPicker";
import { useApiResource } from "@/shared/hooks/useApiResource";
import { normalizeApiError } from "@/shared/api/apiError";
import type { Material } from "@/features/materials/types";
import type { FeedbackMessage } from "@/shared/types/api";

interface SessionMaterialsTabProps {
  sessionId: number;
  classId: number;
  isSessionMentor: boolean;
}

export const SessionMaterialsTab: React.FC<SessionMaterialsTabProps> = ({
  sessionId,
  classId,
  isSessionMentor,
}) => {
  const [feedback, setFeedback] = useState<FeedbackMessage | null>(null);
  const [showAttachModal, setShowAttachModal] = useState(false);
  const [libraryOpen, setLibraryOpen] = useState(false);
  const [unlinkingMaterial, setUnlinkingMaterial] = useState<Material | null>(
    null,
  );
  const [busy, setBusy] = useState(false);
  const [accessingId, setAccessingId] = useState<number | null>(null);
  const [previewingId, setPreviewingId] = useState<number | null>(null);
  const [pickerSearch, setPickerSearch] = useState("");
  const [pickerPage, setPickerPage] = useState(1);

  const attached = useApiResource(
    (signal) => sessionsApi.materials(sessionId, { signal }),
    [sessionId],
    { queryKey: ["session-materials", sessionId] },
  );

  const classMaterials = useApiResource(
    (signal) =>
      showAttachModal
        ? materialsApi.list(
            classId,
            {
              pageNumber: pickerPage,
              pageSize: DEFAULT_PAGE_SIZE,
              search: pickerSearch.trim() || undefined,
            },
            { signal },
          )
        : Promise.resolve({
            items: [],
            pageNumber: 1,
            pageSize: DEFAULT_PAGE_SIZE,
            totalCount: 0,
            totalPages: 1,
          }),
    [showAttachModal, classId, pickerPage, pickerSearch],
  );

  const handleAttach = async (materialId: number) => {
    if (busy) return;
    setBusy(true);
    setFeedback(null);
    try {
      await sessionsApi.attachMaterial(sessionId, materialId);
      setFeedback({ tone: "success", text: "Material attached to session." });
      void attached.reload();
      setShowAttachModal(false);
    } catch (err) {
      setFeedback({ tone: "danger", text: normalizeApiError(err).message });
    } finally {
      setBusy(false);
    }
  };

  const handleDetach = async () => {
    if (!unlinkingMaterial || busy) return;
    setBusy(true);
    setFeedback(null);
    try {
      await sessionsApi.detachMaterial(sessionId, unlinkingMaterial.id);
      setFeedback({ tone: "success", text: "Material removed from session." });
      attached.reload();
      setUnlinkingMaterial(null);
    } catch (err) {
      setFeedback({ tone: "danger", text: normalizeApiError(err).message });
    } finally {
      setBusy(false);
    }
  };

  const handlePreviewMaterial = async (item: Material) => {
    setPreviewingId(item.id);
    try {
      await openMaterialPreview(
        async () => (await materialsApi.access(item.id)).url,
      );
    } catch (err) {
      setFeedback({ tone: "danger", text: normalizeApiError(err).message });
    } finally {
      setPreviewingId(null);
    }
  };

  const handleDownloadMaterial = async (item: Material) => {
    if (item.fileType === "Link") return handlePreviewMaterial(item);
    setAccessingId(item.id);
    try {
      const res = await materialsApi.download(item.id);
      if (!res?.url) {
        setFeedback({
          tone: "danger",
          text: "File download link is unavailable.",
        });
        return;
      }
      await downloadMaterial(
        res.url,
        materialDownloadName(item.title, item.fileType),
      );
    } catch (err) {
      setFeedback({ tone: "danger", text: normalizeApiError(err).message });
    } finally {
      setAccessingId(null);
    }
  };

  const attachedItems = attached.data || [];
  const attachedIds = new Set(attachedItems.map((m) => m.material.id));

  const availableToAttach = (classMaterials.data?.items || []).filter(
    (m) => !attachedIds.has(m.id),
  );

  return (
    <div className="space-y-4">
      {feedback && (
        <Toast tone={feedback.tone} onClose={() => setFeedback(null)}>
          {feedback.text}
        </Toast>
      )}

      {/* Header card with sleek, non-breaking compact buttons */}
      <div className="flex min-w-0 flex-col gap-4 xl:flex-row xl:items-start xl:justify-between">
        <div>
          <h3 className="text-base font-semibold text-ink">
            Session Materials
          </h3>
          <p className="mt-1 text-sm leading-5 text-ink-muted text-pretty">
            Reference materials, readings, and handouts attached to this
            session.
          </p>
        </div>
        {isSessionMentor && (
          <div className="flex flex-col gap-2 min-[400px]:flex-row xl:shrink-0">
            <Button
              size="sm"
              variant="outline"
              icon={FolderPlus}
              onClick={() => setLibraryOpen(true)}
            >
              From library
            </Button>
            <Button
              size="sm"
              icon={Plus}
              onClick={() => setShowAttachModal(true)}
            >
              Attach material
            </Button>
          </div>
        )}
      </div>

      {attached.loading ? (
        <SkeletonState />
      ) : attached.error ? (
        <ErrorState error={attached.error} onRetry={attached.reload} />
      ) : attachedItems.length === 0 ? (
        <div className="rounded-xl border border-line bg-surface p-4 text-center sm:p-6">
          <FileText className="w-8 h-8 text-ink-muted mx-auto mb-2" />
          <p className="text-sm font-bold text-ink">
            No materials attached yet
          </p>
          <p className="text-xs text-ink-muted mt-1 max-w-sm mx-auto">
            Attach class materials or handouts for students in this session.
          </p>
          {isSessionMentor && (
            <div className="mt-4 flex flex-col gap-2 sm:flex-row sm:justify-center">
              <Button
                size="sm"
                variant="outline"
                icon={FolderPlus}
                onClick={() => setLibraryOpen(true)}
              >
                From library
              </Button>
              <Button
                size="sm"
                icon={Plus}
                onClick={() => setShowAttachModal(true)}
              >
                Attach material
              </Button>
            </div>
          )}
        </div>
      ) : (
        <MaterialTable
          materials={attachedItems.map((item) => item.material)}
          actions={(m) => (
            <>
              <Button
                variant="outline"
                size="sm"
                className="size-9 min-h-9 shrink-0 p-0"
                title={`Preview ${m.title}`}
                aria-label={`Preview file ${m.title}`}
                onClick={() => void handlePreviewMaterial(m)}
                disabled={previewingId !== null}
              >
                {previewingId === m.id ? (
                  <Loader2 className="size-4 animate-spin" aria-hidden />
                ) : (
                  <Eye className="size-4" aria-hidden />
                )}
              </Button>
              <Button
                variant="outline"
                size="sm"
                className="min-h-9 text-xs"
                icon={Download}
                onClick={() => void handleDownloadMaterial(m)}
                disabled={accessingId !== null}
              >
                {m.fileType === "Link" ? "Open link" : "Download"}
              </Button>
              {isSessionMentor && (
                <Button
                  variant="ghost"
                  size="sm"
                  className="size-9 min-h-9 shrink-0 border-transparent bg-rose-500/10 p-0 text-rose-700 hover:bg-rose-500/15 hover:text-rose-700"
                  title="Remove from session"
                  aria-label={`Remove ${m.title} from session`}
                  onClick={() => setUnlinkingMaterial(m)}
                >
                  <Trash2 className="size-4" aria-hidden />
                </Button>
              )}
            </>
          )}
        />
      )}

      {/* Attach Picker Modal */}
      {libraryOpen && (
        <MaterialLibraryPicker
          key={`${classId}-${sessionId}`}
          classId={classId}
          sessionId={sessionId}
          onClose={() => setLibraryOpen(false)}
          onAttached={(count) => {
            setLibraryOpen(false);
            attached.reload();
            setFeedback({
              tone: "success",
              text: count
                ? `${count} materials added.`
                : "The selected materials are already attached.",
            });
          }}
        />
      )}

      {showAttachModal && (
        <Modal
          open={showAttachModal}
          title="Attach Class Material"
          description="Select a material from this class to link to the session."
          size="sm"
          onClose={busy ? undefined : () => setShowAttachModal(false)}
          closeOnBackdrop={false}
          contentClassName="p-0"
        >
          <div className="p-3 border-b border-slate-100 bg-slate-50/70 shrink-0">
            <div className="relative">
              <Search className="w-4 h-4 text-ink-muted absolute left-2.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={pickerSearch}
                onChange={(e) => {
                  setPickerSearch(e.target.value);
                  setPickerPage(1);
                }}
                maxLength={255}
                aria-label="Search class materials"
                placeholder="Search materials by title..."
                className="h-10 w-full text-base md:text-sm placeholder:text-ink-muted pl-8 pr-3 rounded-lg border border-slate-300 focus:outline-none focus:ring-2 focus:ring-brand-500/20 bg-white"
              />
            </div>
          </div>

          <div className="max-h-[50dvh] overflow-y-auto p-3 divide-y divide-slate-100 min-h-0">
            {classMaterials.loading ? (
              <SkeletonState />
            ) : classMaterials.error ? (
              <ErrorState
                error={classMaterials.error}
                onRetry={classMaterials.reload}
              />
            ) : availableToAttach.length === 0 ? (
              <div className="text-center py-8 text-xs text-ink-muted">
                No additional materials available to attach.
              </div>
            ) : (
              availableToAttach.map((mat) => {
                return (
                  <div
                    key={mat.id}
                    className="py-2.5 px-2 flex items-center justify-between gap-3 hover:bg-slate-50 rounded-lg transition-colors group"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <MaterialTypeIcon type={mat.fileType} />
                      <div className="min-w-0">
                        <div className="break-words text-sm font-medium text-ink [overflow-wrap:anywhere]">
                          {mat.title}
                        </div>
                        <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-ink-muted">
                          <MaterialTypeBadge type={mat.fileType} />
                          <span>•</span>
                          <span>{mat.skillAreaName || "General"}</span>
                        </div>
                      </div>
                    </div>

                    <Button
                      size="sm"
                      variant="outline"
                      className="shrink-0 min-h-9"
                      onClick={() => void handleAttach(mat.id)}
                      disabled={busy}
                    >
                      Attach
                    </Button>
                  </div>
                );
              })
            )}
          </div>

          {classMaterials.data && classMaterials.data.totalPages > 1 && (
            <div className="p-2 border-t border-slate-100 bg-slate-50/50 shrink-0">
              <Pagination
                page={pickerPage}
                pageSize={DEFAULT_PAGE_SIZE}
                totalPages={classMaterials.data.totalPages}
                totalCount={classMaterials.data.totalCount}
                disabled={classMaterials.loading || classMaterials.refreshing}
                onChange={setPickerPage}
                hideOnSinglePage
              />
            </div>
          )}

          <div className="p-3 border-t border-slate-100 flex justify-end bg-slate-50 shrink-0">
            <Button
              variant="ghost"
              size="sm"
              disabled={busy}
              onClick={() => setShowAttachModal(false)}
            >
              Close
            </Button>
          </div>
        </Modal>
      )}

      {/* Detach Confirm Dialog */}
      <ConfirmDialog
        open={Boolean(unlinkingMaterial)}
        title="Remove Material from Session?"
        description={`This will detach "${unlinkingMaterial?.title}" from this session. The material will remain safe in the class library and can be re-attached anytime.`}
        confirmLabel="Remove"
        tone="danger"
        busy={busy}
        onConfirm={handleDetach}
        onCancel={() => setUnlinkingMaterial(null)}
      />
    </div>
  );
};
