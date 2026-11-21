import { useQueryClient } from "@tanstack/react-query";
import { formatPercent } from "@/shared/i18n/formatting";
import { MaterialAudioButton } from "@/features/materials/components/MaterialAudioButton";
import {
  MentorNotice,
  mentorMessage,
  mentorText,
} from "@/features/mentor/i18n";

import { useTranslation } from "@/shared/i18n";

import React, { useState } from "react";
import {
  FileText,
  Plus,
  Download,
  Trash2,
  FolderPlus,
  Eye,
  ExternalLink,
} from "lucide-react";
import { Button, Toast } from "@/components/ui";
import ConfirmDialog from "@/components/common/ConfirmDialog";
import { SkeletonState, ErrorState } from "@/components/common/AsyncStates";
import { sessionsApi } from "@/features/sessions/api/sessionsApi";
import { materialsApi } from "@/features/materials/api/materialsApi";
import {
  ActionSlot,
  MaterialTable,
} from "@/features/materials/components/MaterialTable";
import { openMaterialPreview } from "@/features/materials/utils/openMaterialPreview";
import {
  downloadMaterial,
  materialDownloadName,
} from "@/features/materials/utils/downloadMaterial";
import { MaterialLibraryPicker } from "@/features/materials/components/MaterialLibraryPicker";
import {
  MaterialLibraryUploadDialog,
  type MaterialUpload,
} from "@/features/materials/components/MaterialLibraryUploadDialog";
import ActionMenu from "@/components/common/ActionMenu";
import { useApiResource } from "@/shared/hooks/useApiResource";
import { normalizeApiError } from "@/shared/api/apiError";
import type { Material } from "@/features/materials/types";
import type { MentorFeedback as FeedbackMessage } from "@/features/mentor/i18n";
import { DolphinSpinner } from "@/components/common/DolphinMascot";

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
  const { t } = useTranslation();
  const [feedback, setFeedback] = useState<FeedbackMessage | null>(null);
  const [uploadOpen, setUploadOpen] = useState(false);
  const [libraryOpen, setLibraryOpen] = useState(false);
  const [unlinkingMaterial, setUnlinkingMaterial] = useState<Material | null>(
    null,
  );
  const [accessingId, setAccessingId] = useState<number | null>(null);
  const [previewingId, setPreviewingId] = useState<number | null>(null);

  const queryClient = useQueryClient();
  const attached = useApiResource(
    (signal) => sessionsApi.materials(sessionId, { signal }),
    [sessionId],
    { queryKey: ["session-materials", sessionId] },
  );

  // Show a change to the attached list at once; put it back if the server refuses.
  type AttachedList = NonNullable<typeof attached.data>;
  const changeAttached = async (
    change: (items: AttachedList) => AttachedList,
    request: Promise<unknown>,
    done?: FeedbackMessage["text"],
  ) => {
    const previous = attached.data;
    if (previous) attached.setData(change(previous));
    setFeedback(done ? { tone: "success", text: done } : null);
    try {
      await request;
      attached.reload();
    } catch (err) {
      if (previous) attached.setData(previous);
      setFeedback({ tone: "danger", text: normalizeApiError(err) });
    }
  };

  // Deleting removes the file from the class and from every session that uses it.
  const [deletingMaterial, setDeletingMaterial] = useState<Material | null>(
    null,
  );
  const handleDelete = () => {
    if (!deletingMaterial) return;
    const materialId = deletingMaterial.id;
    const wasPostSession = !!attached.data?.find(
      (item) => item.material.id === materialId,
    )?.isPostSession;
    setDeletingMaterial(null);
    // The server keeps files that a session still uses, so unlink first; if the delete is
    // refused (another session uses it), link it back where it was.
    const request = (async () => {
      await sessionsApi.detachMaterial(sessionId, materialId);
      try {
        await materialsApi.delete(materialId);
      } catch (error) {
        await sessionsApi.attachMaterial(sessionId, materialId);
        if (wasPostSession)
          await sessionsApi.setMaterialPlacement(
            sessionId,
            materialId,
            true,
            false,
          );
        throw error;
      }
      void queryClient.invalidateQueries({ queryKey: ["class-materials"] });
      void queryClient.invalidateQueries({ queryKey: ["material-library"] });
      void queryClient.invalidateQueries({ queryKey: ["session-materials"] });
    })();
    void changeAttached(
      (items) => items.filter((item) => item.material.id !== materialId),
      request,
      mentorMessage("materialDeletedSuccessfully"),
    );
  };

  const handleDetach = () => {
    if (!unlinkingMaterial) return;
    const materialId = unlinkingMaterial.id;
    setUnlinkingMaterial(null);
    void changeAttached(
      (items) => items.filter((item) => item.material.id !== materialId),
      sessionsApi.detachMaterial(sessionId, materialId),
      mentorMessage("materialRemovedFromSession"),
    );
  };

  // Files being uploaded show in the list at once, with their progress, until attached.
  const [uploads, setUploads] = useState<
    { material: Material; percent: number }[]
  >([]);
  const uploadingPercent = (id: number) =>
    uploads.find((item) => item.material.id === id)?.percent;
  const handleUploadStart = async (
    preview: Material,
    upload: MaterialUpload,
  ) => {
    setFeedback(null);
    setUploads((items) => [...items, { material: preview, percent: 0 }]);
    const forget = () =>
      setUploads((items) =>
        items.filter((item) => item.material.id !== preview.id),
      );
    try {
      const material = await upload((percent) =>
        setUploads((items) =>
          items.map((item) =>
            item.material.id === preview.id ? { ...item, percent } : item,
          ),
        ),
      );
      await sessionsApi.attachMaterial(sessionId, material.id);
      // Swap the preview for the real row before the list reloads, so nothing flickers.
      attached.setData((items) => [
        ...(items ?? []).filter((item) => item.material.id !== material.id),
        {
          material,
          displayOrder: items?.length ?? 0,
          attachedAt: new Date().toISOString(),
          isPostSession: false,
        },
      ]);
      forget();
      attached.reload();
      setFeedback({
        tone: "success",
        text: mentorMessage("materialAttachedToSession"),
      });
    } catch (err) {
      forget();
      setFeedback({ tone: "danger", text: normalizeApiError(err) });
    }
  };

  const handlePreviewMaterial = async (item: Material) => {
    setPreviewingId(item.id);
    try {
      await openMaterialPreview(
        async () => (await materialsApi.access(item.id)).url,
        item.fileType,
      );
    } catch (err) {
      setFeedback({ tone: "danger", text: normalizeApiError(err) });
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
          text: mentorMessage("fileDownloadLinkIsUnavailable"),
        });
        return;
      }
      await downloadMaterial(
        res.url,
        materialDownloadName(item.title, item.fileType),
      );
    } catch (err) {
      setFeedback({ tone: "danger", text: normalizeApiError(err) });
    } finally {
      setAccessingId(null);
    }
  };

  const attachedItems = attached.data || [];

  return (
    <div className="space-y-4">
      {feedback && (
        <Toast tone={feedback.tone} onClose={() => setFeedback(null)}>
          <MentorNotice message={feedback.text} />
        </Toast>
      )}

      {/* Header card with sleek, non-breaking compact buttons */}
      <div className="flex min-w-0 flex-col gap-4 xl:flex-row xl:items-start xl:justify-between">
        <div>
          <h3 className="text-base font-semibold text-ink">
            {mentorText("sessionMaterials")}{" "}
          </h3>
          <p className="mt-1 text-sm leading-5 text-ink-muted text-pretty">
            {mentorText(
              "referenceMaterialsReadingsAndHandoutsAttachedToThisSession",
            )}{" "}
          </p>
        </div>
        {isSessionMentor && (
          <div className="flex flex-col gap-2 min-[400px]:flex-row xl:shrink-0">
            <Button
              size="sm"
              variant="outline"
              icon={FolderPlus}
              className="hover:bg-slate-100"
              onClick={() => setLibraryOpen(true)}
            >
              {mentorText("fromLibrary")}{" "}
            </Button>
            <Button size="sm" icon={Plus} onClick={() => setUploadOpen(true)}>
              {mentorText("attachMaterial")}
            </Button>
          </div>
        )}
      </div>

      {attached.loading ? (
        <SkeletonState />
      ) : attached.error ? (
        <ErrorState error={attached.error} onRetry={attached.reload} />
      ) : attachedItems.length === 0 && uploads.length === 0 ? (
        <div className="rounded-xl border border-line bg-surface p-4 text-center sm:p-6">
          <FileText className="w-8 h-8 text-ink-muted mx-auto mb-2" />
          <p className="text-sm font-bold text-ink">
            {mentorText("noMaterialsAttachedYet")}{" "}
          </p>
          <p className="text-pretty text-xs text-ink-muted mt-1 max-w-sm mx-auto">
            {mentorText(
              "attachClassMaterialsOrHandoutsForStudentsInThisSession",
            )}{" "}
          </p>
        </div>
      ) : (
        <MaterialTable
          materials={[
            ...attachedItems.map((item) => item.material),
            ...uploads.map((item) => item.material),
          ]}
          metadata={(m) =>
            uploadingPercent(m.id) !== undefined ? null : (
              <span className="rounded-full bg-surface-muted px-2 py-1 text-xs text-ink-muted">
                {t(
                  attachedItems.find((item) => item.material.id === m.id)
                    ?.isPostSession
                    ? "materials:postSession"
                    : "materials:preSession",
                )}
              </span>
            )
          }
          actions={(m) => {
            const percent = uploadingPercent(m.id);
            if (percent !== undefined)
              return (
                <span
                  role="status"
                  className="inline-flex items-center gap-2 text-xs tabular-nums text-ink-muted"
                >
                  <DolphinSpinner className="size-4" />
                  {percent < 100
                    ? t("materials:uploadProgress", {
                        percent: formatPercent(percent / 100),
                      })
                    : t("materials:savingFile")}
                </span>
              );
            return (
              <>
                {m.fileType === "Audio" ? (
                  <MaterialAudioButton material={m} />
                ) : m.fileType === "Docx" || m.fileType === "Link" ? (
                  <ActionSlot />
                ) : (
                  <Button
                    variant="outline"
                    size="sm"
                    className="size-9 min-h-9 shrink-0 p-0"
                    title={mentorText("previewMaterial", { title: m.title })}
                    aria-label={mentorText("previewMaterialFile", {
                      title: m.title,
                    })}
                    onClick={() => void handlePreviewMaterial(m)}
                    disabled={previewingId !== null}
                  >
                    {previewingId === m.id ? (
                      <DolphinSpinner className="size-4" />
                    ) : (
                      <Eye className="size-4" aria-hidden />
                    )}
                  </Button>
                )}
                <Button
                  variant="outline"
                  size="sm"
                  className="size-9 min-h-9 shrink-0 p-0"
                  title={
                    m.fileType === "Link"
                      ? mentorText("openLink")
                      : mentorText("download")
                  }
                  aria-label={`${m.fileType === "Link" ? mentorText("openLink") : mentorText("download")} ${m.title}`}
                  onClick={() => void handleDownloadMaterial(m)}
                  disabled={accessingId !== null}
                >
                  {m.fileType === "Link" ? (
                    <ExternalLink className="size-4" aria-hidden />
                  ) : (
                    <Download className="size-4" aria-hidden />
                  )}
                </Button>
                {isSessionMentor && (
                  <ActionMenu
                    label={t("materials:actionsFor", { name: m.title })}
                    items={[
                      {
                        label: t(
                          attachedItems.find(
                            (item) => item.material.id === m.id,
                          )?.isPostSession
                            ? "materials:movePreSession"
                            : "materials:movePostSession",
                        ),
                        onSelect: () => {
                          const previous = !!attachedItems.find(
                            (item) => item.material.id === m.id,
                          )?.isPostSession;
                          void changeAttached(
                            (items) =>
                              items.map((item) =>
                                item.material.id === m.id
                                  ? { ...item, isPostSession: !previous }
                                  : item,
                              ),
                            sessionsApi.setMaterialPlacement(
                              sessionId,
                              m.id,
                              !previous,
                              previous,
                            ),
                          );
                        },
                      },
                      {
                        label: mentorText("removeFromSession"),
                        icon: Trash2,
                        tone: "danger",
                        onSelect: () => setUnlinkingMaterial(m),
                      },
                      ...(m.classId === classId && !m.isShared
                        ? [
                            {
                              label: mentorText("deleteMaterial"),
                              icon: Trash2,
                              tone: "danger" as const,
                              onSelect: () => setDeletingMaterial(m),
                            },
                          ]
                        : []),
                    ]}
                  />
                )}
              </>
            );
          }}
        />
      )}

      {uploadOpen && (
        <MaterialLibraryUploadDialog
          classId={classId}
          onClose={() => setUploadOpen(false)}
          onStart={(preview, upload) => void handleUploadStart(preview, upload)}
        />
      )}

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
                ? mentorMessage("materialsAdded", { count })
                : mentorMessage("theSelectedMaterialsAreAlreadyAttached"),
            });
          }}
        />
      )}

      <ConfirmDialog
        open={Boolean(deletingMaterial)}
        title={mentorText("deleteMaterial2")}
        description={deletingMaterial?.title}
        helpText={mentorText("thisCannotBeUndone")}
        confirmLabel={mentorText("delete")}
        tone="danger"
        busy={false}
        onConfirm={handleDelete}
        onCancel={() => setDeletingMaterial(null)}
      />

      {/* Detach Confirm Dialog */}
      <ConfirmDialog
        open={Boolean(unlinkingMaterial)}
        title={mentorText("removeMaterialFromSession2")}
        description={mentorText("detachMaterialDescription", {
          title: unlinkingMaterial?.title ?? "",
        })}
        confirmLabel={mentorText("remove")}
        tone="danger"
        busy={false}
        onConfirm={handleDetach}
        onCancel={() => setUnlinkingMaterial(null)}
      />
    </div>
  );
};
