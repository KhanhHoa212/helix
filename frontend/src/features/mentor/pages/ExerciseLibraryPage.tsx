import { useState, useEffect } from "react";
import { useNavigate } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import {
  BookOpen,
  Plus,
  Search,
  Trash2,
  RotateCcw,
  ArrowRight,
  Loader2,
  X,
  AlertCircle,
  FileQuestion,
} from "lucide-react";
import { exerciseTemplatesApi } from "@/features/exercises/api/exerciseTemplatesApi";
import { lookupsApi } from "@/features/lookups/api/lookupsApi";
import type { SkillArea } from "@/features/lookups/types";
import { classesApi } from "@/features/coordinator/api/classesApi";
import { sessionsApi } from "@/features/sessions/api/sessionsApi";
import { useAuth } from "@/features/auth/AuthContext";
import type { ExerciseTemplate } from "@/features/exercises/types/template";
import type { Assignment } from "@/features/assignments/types";
import Pagination from "@/components/common/Pagination";
import { SkeletonState } from "@/components/common/AsyncStates";
import ConfirmDialog from "@/components/common/ConfirmDialog";
import { TemplateQuestionsModal } from "../components/TemplateQuestionsModal";
import { toast } from "sonner";
import { normalizeApiError } from "@/shared/api/apiError";

export default function ExerciseLibraryPage() {
  const navigate = useNavigate();

  const [search, setSearch] = useState("");
  const [skillAreaId, setSkillAreaId] = useState<number | "">("");
  const [pageNumber, setPageNumber] = useState(1);
  const pageSize = 12;

  const [skillAreas, setSkillAreas] = useState<SkillArea[]>([]);
  const [createModalOpen, setCreateModalOpen] = useState(false);
  const [assignModalTemplate, setAssignModalTemplate] =
    useState<ExerciseTemplate | null>(null);
  const [deletingTemplate, setDeletingTemplate] =
    useState<ExerciseTemplate | null>(null);
  const [editingTemplateId, setEditingTemplateId] = useState<number | null>(
    null,
  );
  const [actionLoadingId, setActionLoadingId] = useState<number | null>(null);

  // Load skill areas
  useEffect(() => {
    lookupsApi
      .skillAreas()
      .then(setSkillAreas)
      .catch((err) => console.error("Failed to load skills:", err));
  }, []);

  // Fetch templates
  const {
    data: templatesPage,
    isLoading: loadingTemplates,
    refetch: refetchTemplates,
  } = useQuery({
    queryKey: ["exercise-templates", search, skillAreaId, pageNumber, pageSize],
    queryFn: () =>
      exerciseTemplatesApi.list({
        search: search || undefined,
        skillAreaId: skillAreaId ? Number(skillAreaId) : undefined,
        pageNumber,
        pageSize,
      }),
  });

  const templates = templatesPage?.items || [];
  const totalPages = templatesPage?.totalPages || 1;

  const handleDeleteTemplate = async (template: ExerciseTemplate) => {
    setDeletingTemplate(template);
  };

  const handleConfirmDeleteTemplate = async () => {
    if (!deletingTemplate) return;
    setActionLoadingId(deletingTemplate.id);
    try {
      await exerciseTemplatesApi.delete(
        deletingTemplate.id,
        deletingTemplate.updatedAt,
      );
      toast.success("Template deleted successfully.");
      setDeletingTemplate(null);
      refetchTemplates();
    } catch (err) {
      toast.error(normalizeApiError(err, "Unable to delete template.").message);
    } finally {
      setActionLoadingId(null);
    }
  };

  const handleRetryTemplate = async (template: ExerciseTemplate) => {
    setActionLoadingId(template.id);
    try {
      await exerciseTemplatesApi.retry(template.id);
      toast.success("Reprocessing exam template...");
      refetchTemplates();
    } catch (err) {
      toast.error(
        normalizeApiError(err, "Unable to retry template extraction.").message,
      );
    } finally {
      setActionLoadingId(null);
    }
  };

  return (
    <div className="mx-auto max-w-7xl px-4 py-6 sm:px-6 lg:px-8 space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 border-b border-line pb-5">
        <div>
          <div className="flex items-center gap-2 text-brand-600 mb-1">
            <BookOpen className="h-5 w-5" />
            <span className="text-xs font-semibold uppercase tracking-wider">
              Teaching Library
            </span>
          </div>
          <h1 className="text-xl sm:text-2xl font-bold text-ink">
            Exercise & Exam Template Library
          </h1>
          <p className="text-xs sm:text-sm text-ink-muted mt-0.5">
            Store, manage, and reuse exam templates across class sessions.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setCreateModalOpen(true)}
          className="flex items-center gap-2 rounded-md bg-brand-600 px-4 py-2 text-xs font-semibold text-white shadow-sm hover:bg-brand-700 transition-colors self-start sm:self-auto"
        >
          <Plus className="h-4 w-4" />
          <span>New Template</span>
        </button>
      </div>

      {/* Filters */}
      <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3 bg-surface p-3 rounded-lg border border-line shadow-sm">
        <div className="relative flex-1 max-w-md">
          <Search className="h-4 w-4 text-ink-muted absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setPageNumber(1);
            }}
            placeholder="Search templates by title..."
            className="w-full rounded-md border border-line bg-surface pl-9 pr-3 py-1.5 text-xs text-ink placeholder:text-ink-muted focus:border-brand-500 focus:outline-none focus:ring-1 focus:ring-brand-500"
          />
        </div>

        <div className="flex items-center gap-2">
          <span className="text-xs text-ink-muted whitespace-nowrap">
            Skill:
          </span>
          <select
            value={skillAreaId}
            onChange={(e) => {
              setSkillAreaId(e.target.value ? Number(e.target.value) : "");
              setPageNumber(1);
            }}
            className="rounded-md border border-line bg-surface px-3 py-1.5 text-xs text-ink focus:border-brand-500 focus:outline-none"
          >
            <option value="">All Skills</option>
            {skillAreas.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Templates Grid */}
      {loadingTemplates ? (
        <div className="p-8">
          <SkeletonState />
        </div>
      ) : templates.length === 0 ? (
        <div className="p-12 text-center bg-surface rounded-lg border border-line">
          <BookOpen className="h-12 w-12 text-ink-muted mx-auto mb-3" />
          <p className="text-sm font-semibold text-ink">No templates found</p>
          <p className="text-xs text-ink-muted max-w-sm mx-auto mt-1 mb-4">
            Upload Word/PDF files or create new templates to reuse across
            teaching sessions.
          </p>
          <button
            type="button"
            onClick={() => setCreateModalOpen(true)}
            className="inline-flex items-center gap-1.5 rounded-md bg-brand-600 px-3.5 py-2 text-xs font-medium text-white hover:bg-brand-700 transition-colors"
          >
            <Plus className="h-4 w-4" />
            <span>Create First Template</span>
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {templates.map((tpl) => {
            const isProcessing = actionLoadingId === tpl.id;
            return (
              <div
                key={tpl.id}
                className="flex flex-col justify-between rounded-lg border border-line bg-surface p-4 shadow-sm hover:border-brand-300 transition-all hover:shadow-md"
              >
                <div className="space-y-2.5">
                  <div className="flex items-start justify-between gap-2">
                    <span className="rounded bg-brand-50 px-2 py-0.5 text-[10px] font-semibold text-brand-700">
                      {tpl.skillAreaName}
                    </span>
                    <span
                      className={`inline-flex items-center rounded-full px-2 py-0.5 text-[10px] font-medium border ${
                        tpl.status === "ready"
                          ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                          : tpl.status === "failed"
                            ? "bg-rose-50 text-rose-700 border-rose-200"
                            : "bg-amber-50 text-amber-700 border-amber-200"
                      }`}
                    >
                      {tpl.status === "ready"
                        ? "Ready"
                        : tpl.status === "failed"
                          ? "Failed"
                          : "Processing"}
                    </span>
                  </div>

                  <div>
                    <h3 className="text-sm font-semibold text-ink line-clamp-2">
                      {tpl.title}
                    </h3>
                  </div>

                  <div className="flex items-center gap-3 text-[11px] text-ink-muted pt-1 border-t border-line">
                    <span>
                      Questions:{" "}
                      <strong className="text-ink">{tpl.questionCount}</strong>
                    </span>
                    <span>•</span>
                    <span>
                      {new Date(tpl.createdAt).toLocaleDateString("en-US", {
                        month: "short",
                        day: "numeric",
                        year: "numeric",
                      })}
                    </span>
                  </div>
                </div>

                {/* Actions */}
                <div className="mt-4 flex items-center justify-between border-t border-line pt-3 gap-2">
                  <button
                    type="button"
                    onClick={() => handleDeleteTemplate(tpl)}
                    disabled={isProcessing}
                    className="p-1.5 rounded-md text-ink-muted hover:bg-danger-50 hover:text-danger-600 transition-colors"
                    title="Delete template"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>

                  <div className="flex items-center gap-2">
                    {tpl.status === "failed" && (
                      <button
                        type="button"
                        onClick={() => handleRetryTemplate(tpl)}
                        disabled={isProcessing}
                        className="flex items-center gap-1 rounded-md border border-line bg-surface px-2.5 py-1.5 text-xs font-medium text-ink hover:bg-surface-alt transition-colors"
                      >
                        <RotateCcw className="h-3 w-3" />
                        <span>Retry</span>
                      </button>
                    )}
                    {tpl.status === "ready" && (
                      <button
                        type="button"
                        onClick={() => setEditingTemplateId(tpl.id)}
                        disabled={isProcessing}
                        className="flex items-center gap-1 rounded-md border border-line bg-surface px-2.5 py-1.5 text-xs font-medium text-ink hover:bg-surface-alt transition-colors"
                        title="View or edit questions"
                      >
                        <FileQuestion className="h-3.5 w-3.5 text-brand-600" />
                        <span>Questions</span>
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => setAssignModalTemplate(tpl)}
                      disabled={isProcessing || tpl.status !== "ready"}
                      className="flex items-center gap-1 rounded-md bg-brand-600 px-3 py-1.5 text-xs font-medium text-white shadow-sm hover:bg-brand-700 transition-colors disabled:opacity-50"
                    >
                      <span>Assign to Session</span>
                      <ArrowRight className="h-3 w-3" />
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Pagination */}
      {totalPages > 1 && (
        <Pagination
          page={pageNumber}
          totalPages={totalPages}
          onChange={setPageNumber}
        />
      )}

      {/* Create Template Modal */}
      {createModalOpen && (
        <CreateTemplateDialog
          onClose={() => setCreateModalOpen(false)}
          onCreated={(newId) => {
            void refetchTemplates();
            setCreateModalOpen(false);
            if (newId) {
              setEditingTemplateId(newId);
            }
          }}
          skillAreas={skillAreas}
        />
      )}

      {/* Edit Template Questions Modal */}
      <TemplateQuestionsModal
        templateId={editingTemplateId}
        isOpen={!!editingTemplateId}
        onClose={() => setEditingTemplateId(null)}
        onUpdated={() => void refetchTemplates()}
      />

      {/* Assign Template To Session Modal */}
      {assignModalTemplate && (
        <AssignTemplateDialog
          template={assignModalTemplate}
          isOpen={true}
          onClose={() => setAssignModalTemplate(null)}
          onAssigned={(assignment) => {
            setAssignModalTemplate(null);
            toast.success(`Assigned "${assignment.title}" to session!`);
            navigate(`/mentor/assignments/${assignment.id}/exercise`);
          }}
        />
      )}

      {/* Delete Confirmation Dialog */}
      <ConfirmDialog
        open={!!deletingTemplate}
        title="Delete Exam Template"
        description={`Are you sure you want to delete "${deletingTemplate?.title}"? This action cannot be undone.`}
        confirmLabel="Delete Template"
        tone="danger"
        busy={actionLoadingId === deletingTemplate?.id}
        onCancel={() => setDeletingTemplate(null)}
        onConfirm={handleConfirmDeleteTemplate}
      />
    </div>
  );
}

// Dialog: Create Template
function CreateTemplateDialog({
  onClose,
  onCreated,
  skillAreas,
}: {
  onClose: () => void;
  onCreated: (createdId?: number) => void;
  skillAreas: SkillArea[];
}) {
  const [title, setTitle] = useState("");
  const [skillAreaId, setSkillAreaId] = useState<number | "">(
    skillAreas[0]?.id || "",
  );
  const [file, setFile] = useState<File | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) {
      setError("Please enter a template title.");
      return;
    }
    if (!skillAreaId) {
      setError("Please select a skill.");
      return;
    }

    setLoading(true);
    setError(null);
    try {
      if (file) {
        await exerciseTemplatesApi.import(
          title.trim(),
          Number(skillAreaId),
          file,
        );
        toast.success(
          "Template uploaded and queued for background conversion!",
        );
        onCreated();
      } else {
        const created = await exerciseTemplatesApi.create({
          title: title.trim(),
          skillAreaId: Number(skillAreaId),
        });
        toast.success("Template created! Now you can add or edit questions.");
        onCreated(created.id);
      }
    } catch (err) {
      setError(normalizeApiError(err, "Unable to create template.").message);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-sm p-4 animate-in fade-in duration-200">
      <div className="relative w-full max-w-md rounded-lg border border-line bg-surface p-6 shadow-2xl">
        <div className="flex items-center justify-between border-b border-line pb-3 mb-4">
          <h2 className="text-sm font-semibold text-ink">
            Add Template to Library
          </h2>
          <button
            type="button"
            onClick={onClose}
            className="p-1 rounded-md text-ink-muted hover:bg-surface-alt"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {error && (
          <div className="mb-3 flex items-center gap-2 rounded-md bg-danger-50 p-2.5 text-xs text-danger-700">
            <AlertCircle className="h-4 w-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="space-y-1">
            <label className="text-xs font-semibold text-ink">
              Template Title
            </label>
            <input
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g. Cambridge Reading Practice Test 1"
              className="w-full rounded-md border border-line bg-surface px-3 py-1.5 text-xs text-ink focus:border-brand-500 focus:outline-none"
            />
          </div>

          <div className="space-y-1">
            <label className="text-xs font-semibold text-ink">Skill Area</label>
            <select
              value={skillAreaId}
              onChange={(e) => setSkillAreaId(Number(e.target.value))}
              className="w-full rounded-md border border-line bg-surface px-3 py-1.5 text-xs text-ink focus:border-brand-500 focus:outline-none"
            >
              {skillAreas.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>
          </div>

          <div className="space-y-1">
            <label className="text-xs font-semibold text-ink">
              Word or PDF File (Optional)
            </label>
            <input
              type="file"
              accept=".docx,.pdf,.doc"
              onChange={(e) => {
                if (e.target.files?.[0]) {
                  setFile(e.target.files[0]);
                  if (!title)
                    setTitle(e.target.files[0].name.replace(/\.[^/.]+$/, ""));
                }
              }}
              className="w-full text-xs text-ink file:mr-2 file:rounded file:border-0 file:bg-brand-50 file:px-2.5 file:py-1 file:text-xs file:font-semibold file:text-brand-700 hover:file:bg-brand-100"
            />
          </div>

          <div className="flex justify-end gap-2 pt-2 border-t border-line">
            <button
              type="button"
              onClick={onClose}
              className="rounded-md border border-line px-3 py-1.5 text-xs text-ink hover:bg-surface-alt"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={loading}
              className="flex items-center gap-1.5 rounded-md bg-brand-600 px-3.5 py-1.5 text-xs font-medium text-white hover:bg-brand-700 disabled:opacity-50"
            >
              {loading && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
              <span>Create Template</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

// Dialog: Assign Template To Class & Session
function AssignTemplateDialog({
  template,
  isOpen,
  onClose,
  onAssigned,
}: {
  template: ExerciseTemplate;
  isOpen: boolean;
  onClose: () => void;
  onAssigned: (assignment: Assignment) => void;
}) {
  const { user } = useAuth();
  const [chosenClassId, setChosenClassId] = useState<number | "">("");
  const [selectedSessionId, setSelectedSessionId] = useState<number | "">("");

  const { data: classesData, isLoading: loadingClasses } = useQuery({
    queryKey: ["mentor-classes-assign", user?.id],
    queryFn: () =>
      classesApi.list({ mentorId: user?.id, pageNumber: 1, pageSize: 100 }),
    enabled: isOpen && !!user?.id,
  });

  const classes = classesData?.items || [];
  const selectedClassId = chosenClassId || (classes[0]?.id ?? "");

  const { data: sessionsData, isLoading: loadingSessions } = useQuery({
    queryKey: ["class-sessions-assign", selectedClassId],
    queryFn: () =>
      sessionsApi.list({
        classId: Number(selectedClassId),
        pageNumber: 1,
        pageSize: 50,
      }),
    enabled: !!selectedClassId,
  });

  const sessions = sessionsData?.items || [];

  const [deadline, setDeadline] = useState(() => {
    const d = new Date();
    d.setDate(d.getDate() + 7);
    d.setHours(23, 59, 0, 0);
    const tzOffset = d.getTimezoneOffset() * 60000;
    return new Date(d.getTime() - tzOffset).toISOString().slice(0, 16);
  });
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!isOpen) return null;

  const handleAssign = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedClassId) {
      setError("Please select a class.");
      return;
    }
    if (!deadline) {
      setError("Please select a deadline.");
      return;
    }
    const deadlineDate = new Date(deadline);
    if (deadlineDate <= new Date()) {
      setError("Deadline must be in the future.");
      return;
    }

    setSubmitting(true);
    setError(null);
    try {
      const assignment = await exerciseTemplatesApi.assign(template.id, {
        classId: Number(selectedClassId),
        sessionId: selectedSessionId ? Number(selectedSessionId) : null,
        title: template.title,
        deadline: deadlineDate.toISOString(),
        idempotencyKey: crypto.randomUUID(),
      });
      onAssigned(assignment);
    } catch (err) {
      setError(
        normalizeApiError(err, "Unable to assign template to class.").message,
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-sm p-4 animate-in fade-in duration-200">
      <div className="relative w-full max-w-lg rounded-lg border border-line bg-surface p-6 shadow-2xl">
        <div className="flex items-center justify-between border-b border-line pb-3 mb-4">
          <div>
            <h2 className="text-sm font-semibold text-ink">
              Assign Template to Session
            </h2>
            <p className="text-xs text-ink-muted">Template: {template.title}</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1 rounded-md text-ink-muted hover:bg-surface-alt"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {error && (
          <div className="mb-3 flex items-center gap-2 rounded-md bg-danger-50 p-2.5 text-xs text-danger-700">
            <AlertCircle className="h-4 w-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        <form onSubmit={handleAssign} className="space-y-4">
          <div className="space-y-1">
            <label className="text-xs font-semibold text-ink">
              Select Class
            </label>
            <select
              value={selectedClassId}
              onChange={(e) => {
                setChosenClassId(Number(e.target.value));
                setSelectedSessionId("");
              }}
              disabled={loadingClasses}
              className="w-full rounded-md border border-line bg-surface px-3 py-2 text-xs text-ink focus:border-brand-500 focus:outline-none"
            >
              {classes.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name} ({c.courseName})
                </option>
              ))}
            </select>
          </div>

          <div className="space-y-1">
            <label className="text-xs font-semibold text-ink">
              Select Session (Optional)
            </label>
            <select
              value={selectedSessionId}
              onChange={(e) =>
                setSelectedSessionId(
                  e.target.value ? Number(e.target.value) : "",
                )
              }
              disabled={loadingSessions}
              className="w-full rounded-md border border-line bg-surface px-3 py-2 text-xs text-ink focus:border-brand-500 focus:outline-none"
            >
              <option value="">
                -- Unassigned (General class assignment) --
              </option>
              {sessions.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.title || `Session ${s.sessionDate}`} ({s.startTime} -{" "}
                  {s.endTime})
                </option>
              ))}
            </select>
          </div>

          <div className="space-y-1">
            <label className="text-xs font-semibold text-ink">
              Submission Deadline
            </label>
            <input
              type="datetime-local"
              value={deadline}
              onChange={(e) => setDeadline(e.target.value)}
              className="w-full rounded-md border border-line bg-surface px-3 py-2 text-xs text-ink focus:border-brand-500 focus:outline-none"
            />
          </div>

          <div className="flex justify-end gap-2 pt-3 border-t border-line">
            <button
              type="button"
              onClick={onClose}
              disabled={submitting}
              className="rounded-md border border-line px-3 py-1.5 text-xs text-ink hover:bg-surface-alt"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="flex items-center gap-1.5 rounded-md bg-brand-600 px-4 py-1.5 text-xs font-medium text-white hover:bg-brand-700 disabled:opacity-50"
            >
              {submitting && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
              <span>Confirm Assignment</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
