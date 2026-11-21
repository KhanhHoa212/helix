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
import { MaterialTable } from "@/features/materials/components/MaterialTable";
import { openMaterialPreview } from "@/features/materials/utils/openMaterialPreview";
import {
  downloadMaterial,
  materialDownloadName,
} from "@/features/materials/utils/downloadMaterial";
import { MaterialLibraryPicker } from "@/features/materials/components/MaterialLibraryPicker";
import { MaterialLibraryUploadDialog } from "@/features/materials/components/MaterialLibraryUploadDialog";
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
      ) : attachedItems.length === 0 ? (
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
          materials={attachedItems.map((item) => item.material)}
          metadata={(m) => (
            <span className="rounded-full bg-surface-muted px-2 py-1 text-xs text-ink-muted">
              {t(
                attachedItems.find((item) => item.material.id === m.id)
                  ?.isPostSession
                  ? "materials:postSession"
                  : "materials:preSession",
              )}
            </span>
          )}
          actions={(m) => (
            <>
              {m.fileType === "Audio" && <MaterialAudioButton material={m} />}
              {m.fileType !== "Audio" &&
                m.fileType !== "Docx" &&
                m.fileType !== "Link" && (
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
                className="min-h-9 text-xs"
                icon={m.fileType === "Link" ? ExternalLink : Download}
                onClick={() => void handleDownloadMaterial(m)}
                disabled={accessingId !== null}
              >
                {m.fileType === "Link"
                  ? mentorText("openLink")
                  : mentorText("download")}
              </Button>
              {isSessionMentor && (
                <ActionMenu
                  label={t("materials:actionsFor", { name: m.title })}
                  items={[
                    {
                      label: t(
                        attachedItems.find((item) => item.material.id === m.id)
                          ?.isPostSession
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
                  ]}
                />
              )}
            </>
          )}
        />
      )}

      {uploadOpen && (
        <MaterialLibraryUploadDialog
          classId={classId}
          onClose={() => setUploadOpen(false)}
          onUploaded={async (material) => {
            await sessionsApi.attachMaterial(sessionId, material.id);
            setUploadOpen(false);
            attached.reload();
            setFeedback({
              tone: "success",
              text: mentorMessage("materialAttachedToSession"),
            });
          }}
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

      {/* Detach Confirm Dialog */}
      <ConfirmDialog
        open={Boolean(unlinkingMaterial)}
        title={mentorText("removeMaterialFromSession")}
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
