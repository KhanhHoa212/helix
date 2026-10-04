import React, { useState } from "react";
import { BookOpen, Search, ArrowRight, X } from "lucide-react";
import { Button, Toast } from "@/components/ui";
import { SkeletonState, ErrorState } from "@/components/common/AsyncStates";
import { exerciseTemplatesApi } from "@/features/exercises/api/exerciseTemplatesApi";
import { useApiResource, pageItems } from "@/shared/hooks/useApiResource";
import { normalizeApiError } from "@/shared/api/apiError";
import type { ExerciseTemplate } from "@/features/exercises/types/template";
import type { FeedbackMessage } from "@/shared/types/api";

function toLocalDateTimeString(d: Date): string {
  const pad = (n: number) => n.toString().padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

function generateAssignKey(templateId: number, classId: number, sessionId?: number | null): string {
  return `assign-${templateId}-${classId}-${sessionId ?? "class"}-${Date.now()}`;
}

interface ExerciseLibraryPickerModalProps {
  isOpen?: boolean;
  classId: number;
  sessionId?: number | null;
  onClose: () => void;
  onSuccess: () => void;
  sessionTitle?: string | null;
}

export const ExerciseLibraryPickerModal: React.FC<
  ExerciseLibraryPickerModalProps
> = ({ isOpen = true, classId, sessionId, onClose, onSuccess }) => {
  const [search, setSearch] = useState("");
  const [selectedTemplate, setSelectedTemplate] =
    useState<ExerciseTemplate | null>(null);
  const [title, setTitle] = useState("");
  const [deadline, setDeadline] = useState("");
  const [idempotencyKey, setIdempotencyKey] = useState("");
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<FeedbackMessage | null>(null);

  const resource = useApiResource(
    (signal) =>
      exerciseTemplatesApi.list(
        { search: search || undefined, pageSize: 50 },
        { signal },
      ),
    [search],
  );

  const templates: ExerciseTemplate[] = (
    pageItems(resource.data) as ExerciseTemplate[]
  ).filter((t) => t.status === "ready");

  const handleSelectTemplate = (template: ExerciseTemplate) => {
    setSelectedTemplate(template);
    setTitle(template.title);
    // default deadline: tomorrow 23:59 local time
    const tomorrow = new Date();
    tomorrow.setDate(tomorrow.getDate() + 1);
    tomorrow.setHours(23, 59, 0, 0);
    setDeadline(toLocalDateTimeString(tomorrow));
    // Generate persistent idempotencyKey once for this template selection so retries don't duplicate
    setIdempotencyKey(generateAssignKey(template.id, classId, sessionId));
  };

  const handleAssign = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedTemplate || !deadline || !title.trim()) return;

    setBusy(true);
    setFeedback(null);
    try {
      const utcDeadline = new Date(deadline).toISOString();
      const keyToSend =
        idempotencyKey ||
        `assign-${selectedTemplate.id}-${classId}-${sessionId ?? "class"}-${Date.now()}`;
      if (!idempotencyKey) setIdempotencyKey(keyToSend);

      await exerciseTemplatesApi.assign(selectedTemplate.id, {
        classId,
        sessionId: sessionId ?? null,
        title: title.trim(),
        deadline: utcDeadline,
        idempotencyKey: keyToSend,
      });
      onSuccess();
    } catch (err) {
      setFeedback({ tone: "danger", text: normalizeApiError(err).message });
    } finally {
      setBusy(false);
    }
  };

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50 backdrop-blur-sm">
      <div className="bg-white rounded-xl shadow-xl border border-slate-200 w-full max-w-2xl overflow-hidden animate-in fade-in zoom-in-95 duration-150">
        <div className="p-4 border-b border-slate-100 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <BookOpen className="w-5 h-5 text-brand-600" />
            <h3 className="text-sm font-bold text-slate-900">
              {selectedTemplate
                ? "Configure Assignment"
                : "Select from Exercise Library"}
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="text-slate-400 hover:text-slate-600"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {feedback && (
          <Toast tone={feedback.tone} onClose={() => setFeedback(null)}>
            {feedback.text}
          </Toast>
        )}

        {selectedTemplate ? (
          <form onSubmit={handleAssign} className="p-5 space-y-4">
            <div className="p-3 bg-brand-50 border border-brand-200 rounded-lg">
              <span className="text-[11px] font-semibold text-brand-700 uppercase tracking-wide">
                Selected Template
              </span>
              <div className="text-sm font-bold text-brand-950 mt-0.5">
                {selectedTemplate.title}
              </div>
              <div className="text-xs text-brand-800 mt-1">
                {selectedTemplate.skillAreaName} •{" "}
                {selectedTemplate.questionCount} interactive questions
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Assignment Title
              </label>
              <input
                type="text"
                required
                maxLength={255}
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="Title as students will see it..."
                className="w-full text-sm px-3 py-2 rounded-lg border border-slate-300 focus:outline-none focus:ring-2 focus:ring-brand-500/20 focus:border-brand-500"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Submission Deadline (Local Time)
              </label>
              <input
                type="datetime-local"
                required
                value={deadline}
                onChange={(e) => setDeadline(e.target.value)}
                className="w-full text-sm px-3 py-2 rounded-lg border border-slate-300 focus:outline-none focus:ring-2 focus:ring-brand-500/20 focus:border-brand-500"
              />
              <p className="text-[11px] text-slate-500 mt-1">
                Will be created as a Draft assignment linked to this session.
                You can review questions or publish anytime.
              </p>
            </div>

            <div className="flex items-center justify-between pt-3 border-t border-slate-100">
              <Button
                type="button"
                variant="ghost"
                onClick={() => setSelectedTemplate(null)}
                disabled={busy}
              >
                Back to library
              </Button>
              <div className="flex items-center gap-2">
                <Button
                  type="button"
                  variant="ghost"
                  onClick={onClose}
                  disabled={busy}
                >
                  Cancel
                </Button>
                <Button type="submit" disabled={busy}>
                  {busy ? "Assigning..." : "Assign to Session"}
                </Button>
              </div>
            </div>
          </form>
        ) : (
          <div className="flex flex-col h-[400px]">
            <div className="p-3 border-b border-slate-100 bg-slate-50">
              <div className="relative">
                <Search className="w-4 h-4 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search templates by title..."
                  className="w-full text-xs pl-8 pr-3 py-1.5 rounded-md border border-slate-300 focus:outline-none focus:ring-2 focus:ring-brand-500/20 bg-white"
                />
              </div>
            </div>

            <div className="flex-1 overflow-y-auto p-3 divide-y divide-slate-100">
              {resource.loading ? (
                <SkeletonState />
              ) : resource.error ? (
                <ErrorState error={resource.error} onRetry={resource.reload} />
              ) : templates.length === 0 ? (
                <div className="text-center py-12">
                  <BookOpen className="w-8 h-8 text-slate-300 mx-auto mb-2" />
                  <p className="text-sm font-medium text-slate-700">
                    No ready templates found
                  </p>
                  <p className="text-xs text-slate-500 mt-1">
                    Templates saved from assignments or created in the library
                    will show here.
                  </p>
                </div>
              ) : (
                templates.map((tpl) => (
                  <div
                    key={tpl.id}
                    className="py-3 flex items-center justify-between gap-3 hover:bg-slate-50 p-2 rounded-lg transition-colors"
                  >
                    <div>
                      <h4 className="text-xs font-semibold text-slate-900">
                        {tpl.title}
                      </h4>
                      <p className="text-[11px] text-slate-500 mt-0.5">
                        {tpl.skillAreaName} • {tpl.questionCount} questions
                      </p>
                    </div>
                    <Button
                      size="sm"
                      onClick={() => handleSelectTemplate(tpl)}
                      className="text-xs flex items-center gap-1"
                    >
                      Use template
                      <ArrowRight className="w-3.5 h-3.5" />
                    </Button>
                  </div>
                ))
              )}
            </div>

            <div className="p-3 border-t border-slate-100 flex justify-end bg-slate-50">
              <Button variant="ghost" onClick={onClose}>
                Cancel
              </Button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
