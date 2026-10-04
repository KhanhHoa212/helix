import React, { useState } from "react";
import { FileText, Plus, Unlink, ExternalLink, Search } from "lucide-react";
import { Button, Toast } from "@/components/ui";
import ConfirmDialog from "@/components/common/ConfirmDialog";
import { SkeletonState, ErrorState } from "@/components/common/AsyncStates";
import Pagination from "@/components/common/Pagination";
import { DEFAULT_PAGE_SIZE } from "@/shared/constants/pagination";
import { sessionsApi } from "@/features/sessions/api/sessionsApi";
import { materialsApi } from "@/features/materials/api/materialsApi";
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
    setBusy(true);
    setFeedback(null);
    try {
      await sessionsApi.attachMaterial(sessionId, materialId);
      setFeedback({ tone: "success", text: "Material attached to session." });
      attached.reload();
      setShowAttachModal(false);
    } catch (err) {
      setFeedback({ tone: "danger", text: normalizeApiError(err).message });
    } finally {
      setBusy(false);
    }
  };

  const handleDetach = async () => {
    if (!unlinkingMaterial) return;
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

  const handleOpenMaterial = async (item: Material) => {
    try {
      const res = await materialsApi.access(item.id);
      window.open(res.url, "_blank");
    } catch (err) {
      setFeedback({ tone: "danger", text: normalizeApiError(err).message });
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

      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-white p-4 rounded-lg border border-slate-200">
        <div>
          <h3 className="text-sm font-bold text-slate-900">
            Session Materials
          </h3>
          <p className="text-xs text-slate-500">
            Reference materials, readings, and handouts attached to this
            session.
          </p>
        </div>
        {isSessionMentor && (
          <div className="flex flex-wrap gap-2">
            <Button
              variant="secondary"
              onClick={() => setLibraryOpen(true)}
              icon={Plus}
            >
              From library
            </Button>
            <Button
              onClick={() => setShowAttachModal(true)}
              className="text-xs"
            >
              <Plus className="w-4 h-4 mr-1" />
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
        <div className="bg-white rounded-lg border border-dashed border-slate-300 p-8 text-center">
          <FileText className="w-8 h-8 text-slate-300 mx-auto mb-2" />
          <p className="text-sm font-medium text-slate-700">
            No materials attached yet
          </p>
          <p className="text-xs text-slate-500 mt-1">
            Attach class materials or handouts for students in this session.
          </p>
          {isSessionMentor && (
            <Button
              variant="secondary"
              onClick={() => setShowAttachModal(true)}
              className="mt-3 text-xs"
            >
              <Plus className="w-3.5 h-3.5 mr-1" />
              Attach material
            </Button>
          )}
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          {attachedItems.map((item) => (
            <div
              key={item.material.id}
              className="bg-white p-4 rounded-lg border border-slate-200 flex flex-col justify-between hover:border-slate-300 transition-colors shadow-sm"
            >
              <div className="flex items-start justify-between gap-2">
                <div className="flex items-start gap-3">
                  <div className="p-2 bg-brand-50 text-brand-600 rounded-lg">
                    <FileText className="w-5 h-5" />
                  </div>
                  <div>
                    <h4 className="text-sm font-semibold text-slate-900 line-clamp-1">
                      {item.material.title}
                    </h4>
                    <span className="inline-block text-[11px] font-medium text-slate-500 bg-slate-100 px-1.5 py-0.5 rounded mt-1">
                      {item.material.skillAreaName} • {item.material.fileType}
                    </span>
                    {item.material.description && (
                      <p className="text-xs text-slate-600 line-clamp-2 mt-1">
                        {item.material.description}
                      </p>
                    )}
                  </div>
                </div>
              </div>

              <div className="flex items-center justify-between pt-3 mt-3 border-t border-slate-100 text-xs">
                <button
                  type="button"
                  onClick={() => handleOpenMaterial(item.material)}
                  className="inline-flex items-center gap-1 font-medium text-brand-600 hover:text-brand-800"
                >
                  <ExternalLink className="w-3.5 h-3.5" />
                  View file
                </button>

                {isSessionMentor && (
                  <button
                    type="button"
                    onClick={() => setUnlinkingMaterial(item.material)}
                    className="inline-flex items-center gap-1 text-slate-500 hover:text-rose-600 font-medium transition-colors"
                  >
                    <Unlink className="w-3.5 h-3.5" />
                    Remove from session
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>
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
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50 backdrop-blur-sm">
          <div className="bg-white rounded-xl shadow-xl border border-slate-200 w-full max-w-lg overflow-hidden animate-in fade-in zoom-in-95 duration-150">
            <div className="p-4 border-b border-slate-100 flex items-center justify-between">
              <div>
                <h3 className="text-sm font-bold text-slate-900">
                  Attach Class Material
                </h3>
                <p className="text-xs text-slate-500">
                  Select a material from this class to link to the session.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowAttachModal(false)}
                aria-label="Close material picker"
                className="text-slate-400 hover:text-slate-600"
              >
                ✕
              </button>
            </div>

            <div className="p-3 border-b border-slate-100 bg-slate-50">
              <div className="relative">
                <Search className="w-4 h-4 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={pickerSearch}
                  onChange={(e) => {
                    setPickerSearch(e.target.value);
                    setPickerPage(1);
                  }}
                  maxLength={255}
                  aria-label="Search class materials"
                  placeholder="Search materials..."
                  className="w-full text-xs pl-8 pr-3 py-1.5 rounded-md border border-slate-300 focus:outline-none focus:ring-2 focus:ring-brand-500/20 bg-white"
                />
              </div>
            </div>

            <div className="max-h-72 overflow-y-auto p-3 divide-y divide-slate-100">
              {classMaterials.loading ? (
                <SkeletonState />
              ) : classMaterials.error ? (
                <ErrorState
                  error={classMaterials.error}
                  onRetry={classMaterials.reload}
                />
              ) : availableToAttach.length === 0 ? (
                <p className="text-xs text-slate-500 text-center py-6">
                  No additional materials available to attach.
                </p>
              ) : (
                availableToAttach.map((mat) => (
                  <div
                    key={mat.id}
                    className="py-2.5 flex items-center justify-between gap-3"
                  >
                    <div>
                      <div className="text-xs font-semibold text-slate-800">
                        {mat.title}
                      </div>
                      <div className="text-[11px] text-slate-500">
                        {mat.skillAreaName} • {mat.fileType}
                      </div>
                    </div>
                    <Button
                      size="sm"
                      onClick={() => handleAttach(mat.id)}
                      disabled={busy}
                      className="text-xs"
                    >
                      Attach
                    </Button>
                  </div>
                ))
              )}
            </div>

            {classMaterials.data && (
              <Pagination
                page={pickerPage}
                pageSize={DEFAULT_PAGE_SIZE}
                totalPages={classMaterials.data.totalPages}
                totalCount={classMaterials.data.totalCount}
                disabled={classMaterials.loading || classMaterials.refreshing}
                onChange={setPickerPage}
                hideOnSinglePage
              />
            )}
            <div className="p-3 border-t border-slate-100 flex justify-end bg-slate-50">
              <Button variant="ghost" onClick={() => setShowAttachModal(false)}>
                Close
              </Button>
            </div>
          </div>
        </div>
      )}

      {/* Detach Confirm Dialog */}
      <ConfirmDialog
        open={Boolean(unlinkingMaterial)}
        title="Remove Material from Session?"
        description={`This will detach "${unlinkingMaterial?.title}" from this session. The material will remain safe in the class library and can be re-attached anytime.`}
        confirmLabel="Remove"
        tone="danger"
        onConfirm={handleDetach}
        onCancel={() => setUnlinkingMaterial(null)}
      />
    </div>
  );
};
