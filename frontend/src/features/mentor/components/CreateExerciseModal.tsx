import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useNavigate } from "react-router";
import {
  X,
  Upload,
  FileText,
  PenTool,
  Calendar,
  AlertCircle,
  Loader2,
  Sparkles,
} from "lucide-react";
import { assignmentsApi } from "@/features/assignments/api/assignmentsApi";
import { exercisesApi } from "@/features/exercises/api/exercisesApi";
import { lookupsApi } from "@/features/lookups/api/lookupsApi";
import type { SkillArea } from "@/features/lookups/types";
import { toast } from "sonner";
import { normalizeApiError } from "@/shared/api/apiError";

interface CreateExerciseModalProps {
  isOpen: boolean;
  onClose: () => void;
  onCreated: () => void;
  classId: number;
  sessionId?: number | null;
  sessionTitle?: string | null;
}

export function CreateExerciseModal({
  isOpen,
  onClose,
  onCreated,
  classId,
  sessionId,
  sessionTitle,
}: CreateExerciseModalProps) {
  const navigate = useNavigate();

  const { data: skillAreas = [], isLoading: loadingSkills } = useQuery<
    SkillArea[]
  >({
    queryKey: ["lookups", "skill-areas"],
    queryFn: () => lookupsApi.skillAreas(),
    enabled: isOpen,
  });

  const [title, setTitle] = useState("");
  const [selectedSkillAreaId, setSelectedSkillAreaId] = useState<number | "">(
    "",
  );
  const skillAreaId = selectedSkillAreaId || (skillAreas[0]?.id ?? "");

  const [deadline, setDeadline] = useState(() => {
    const defaultDate = new Date();
    defaultDate.setDate(defaultDate.getDate() + 7);
    defaultDate.setHours(23, 59, 0, 0);
    const tzOffset = defaultDate.getTimezoneOffset() * 60000;
    return new Date(defaultDate.getTime() - tzOffset)
      .toISOString()
      .slice(0, 16);
  });

  const [creationMode, setCreationMode] = useState<"upload" | "manual">(
    "upload",
  );
  const [selectedFile, setSelectedFile] = useState<File | null>(null);

  const [submitting, setSubmitting] = useState(false);
  const [uploadProgress, setUploadProgress] = useState(0);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [createdAssignmentId, setCreatedAssignmentId] = useState<number | null>(
    null,
  );

  if (!isOpen) return null;

  const handleClose = () => {
    setCreatedAssignmentId(null);
    setErrorMessage(null);
    onClose();
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files[0]) {
      const file = e.target.files[0];
      setSelectedFile(file);
      if (!title.trim()) {
        const nameWithoutExt = file.name.replace(/\.[^/.]+$/, "");
        setTitle(nameWithoutExt);
      }
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) {
      setErrorMessage("Please enter an assignment title.");
      return;
    }
    if (!skillAreaId) {
      setErrorMessage("Please select a skill area.");
      return;
    }
    if (!deadline) {
      setErrorMessage("Please select a deadline.");
      return;
    }
    const deadlineDate = new Date(deadline);
    if (deadlineDate <= new Date()) {
      setErrorMessage("Deadline must be in the future.");
      return;
    }

    if (creationMode === "upload" && !selectedFile) {
      setErrorMessage("Please select a Word (.docx) or PDF file.");
      return;
    }

    setSubmitting(true);
    setErrorMessage(null);

    try {
      let assignmentId = createdAssignmentId;

      // 1. Create assignment with sessionId if not already created in a previous attempt
      if (!assignmentId) {
        const assignment = await assignmentsApi.create({
          classId,
          sessionId: sessionId ?? null,
          title: title.trim(),
          instructions: sessionTitle
            ? `Session assignment: ${sessionTitle}`
            : undefined,
          skillAreaId: Number(skillAreaId),
          deadline: deadlineDate.toISOString(),
          maxScore: 10,
          allowLateSubmission: false,
          latePenaltyPercent: 0,
          allowResubmission: false,
          maxResubmissionCount: 0,
          maxSubmissionFiles: 1,
        });
        assignmentId = assignment.id;
        setCreatedAssignmentId(assignment.id);
      }

      // 2. If uploading file, import questions into the created assignment
      if (creationMode === "upload" && selectedFile) {
        await exercisesApi.import(assignmentId, selectedFile, (percent) =>
          setUploadProgress(percent),
        );
        toast.success("Assignment created and exam parsed successfully!");
      } else {
        toast.success("Draft assignment created successfully!");
      }

      setCreatedAssignmentId(null);
      onCreated();
      onClose();
      navigate(`/mentor/assignments/${assignmentId}/exercise`);
    } catch (err) {
      setErrorMessage(
        normalizeApiError(
          err,
          createdAssignmentId
            ? "Assignment was created, but parsing the file failed. You can retry importing or edit questions manually."
            : "Unable to create assignment. Please try again.",
        ).message,
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-sm p-4 animate-in fade-in duration-200">
      <div className="relative w-full max-w-xl rounded-lg border border-line bg-surface p-6 shadow-2xl transition-all">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-line pb-4">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-brand-50 text-brand-600">
              <Sparkles className="h-5 w-5" />
            </div>
            <div>
              <h2 className="text-base font-semibold text-ink">
                Create New Assignment
              </h2>
              {sessionTitle && (
                <p className="text-xs text-ink-muted">
                  Linked to session:{" "}
                  <span className="font-medium text-ink">{sessionTitle}</span>
                </p>
              )}
            </div>
          </div>
          <button
            type="button"
            onClick={handleClose}
            disabled={submitting}
            className="rounded-md p-1.5 text-ink-muted hover:bg-surface-alt hover:text-ink transition-colors"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Error message */}
        {errorMessage && (
          <div className="mt-4 flex items-center gap-2 rounded-lg border border-danger-200 bg-danger-50 px-3.5 py-2.5 text-xs text-danger-700">
            <AlertCircle className="h-4 w-4 shrink-0" />
            <span>{errorMessage}</span>
          </div>
        )}

        <form onSubmit={handleSubmit} className="mt-4 space-y-4">
          {/* Method tabs */}
          <div className="grid grid-cols-2 gap-2 rounded-lg bg-surface-alt p-1 border border-line">
            <button
              type="button"
              onClick={() => setCreationMode("upload")}
              className={`flex items-center justify-center gap-2 rounded-md py-2 text-xs font-medium transition-all ${
                creationMode === "upload"
                  ? "bg-surface text-brand-700 shadow-sm"
                  : "text-ink-muted hover:text-ink"
              }`}
            >
              <Upload className="h-4 w-4" />
              Upload Word / PDF
            </button>
            <button
              type="button"
              onClick={() => setCreationMode("manual")}
              className={`flex items-center justify-center gap-2 rounded-md py-2 text-xs font-medium transition-all ${
                creationMode === "manual"
                  ? "bg-surface text-brand-700 shadow-sm"
                  : "text-ink-muted hover:text-ink"
              }`}
            >
              <PenTool className="h-4 w-4" />
              Manual Creation
            </button>
          </div>

          {/* Upload file zone */}
          {creationMode === "upload" && (
            <div className="space-y-1.5">
              <label className="text-xs font-semibold text-ink">
                Exam File (.docx, .pdf)
              </label>
              <div className="relative flex flex-col items-center justify-center rounded-lg border-2 border-dashed border-line bg-surface-alt/50 p-5 text-center hover:bg-surface-alt transition-colors">
                <input
                  type="file"
                  accept=".docx,.pdf,.doc"
                  onChange={handleFileChange}
                  className="absolute inset-0 cursor-pointer opacity-0"
                />
                <FileText className="h-8 w-8 text-brand-500 mb-1" />
                {selectedFile ? (
                  <div className="space-y-0.5">
                    <p className="text-xs font-medium text-ink">
                      {selectedFile.name}
                    </p>
                    <p className="text-[11px] text-ink-muted">
                      {(selectedFile.size / 1024 / 1024).toFixed(2)} MB • Click
                      to change file
                    </p>
                  </div>
                ) : (
                  <div className="space-y-0.5">
                    <p className="text-xs font-medium text-ink">
                      Drag and drop or click to upload Word or PDF
                    </p>
                    <p className="text-[11px] text-ink-muted">
                      Automated question, answer, and explanation extraction
                    </p>
                  </div>
                )}
              </div>
            </div>
          )}

          {/* Title */}
          <div className="space-y-1.5">
            <label className="text-xs font-semibold text-ink">
              Assignment Title <span className="text-danger-500">*</span>
            </label>
            <input
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g. Reading Practice - Unit 3 Daily Routine"
              className="w-full rounded-md border border-line bg-surface px-3 py-2 text-xs text-ink placeholder:text-ink-muted focus:border-brand-500 focus:outline-none focus:ring-1 focus:ring-brand-500"
            />
          </div>

          {/* Skill & Deadline */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <label className="text-xs font-semibold text-ink">
                Skill Area <span className="text-danger-500">*</span>
              </label>
              <select
                value={skillAreaId}
                onChange={(e) => setSelectedSkillAreaId(Number(e.target.value))}
                disabled={loadingSkills}
                className="w-full rounded-md border border-line bg-surface px-3 py-2 text-xs text-ink focus:border-brand-500 focus:outline-none focus:ring-1 focus:ring-brand-500"
              >
                {skillAreas.map((s: SkillArea) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-semibold text-ink flex items-center gap-1.5">
                <Calendar className="h-3.5 w-3.5 text-ink-muted" />
                Deadline <span className="text-danger-500">*</span>
              </label>
              <input
                type="datetime-local"
                value={deadline}
                onChange={(e) => setDeadline(e.target.value)}
                className="w-full rounded-md border border-line bg-surface px-3 py-2 text-xs text-ink focus:border-brand-500 focus:outline-none focus:ring-1 focus:ring-brand-500"
              />
            </div>
          </div>

          {/* Upload progress */}
          {submitting && uploadProgress > 0 && uploadProgress < 100 && (
            <div className="space-y-1">
              <div className="flex justify-between text-[11px] text-ink-muted">
                <span>Uploading and extracting...</span>
                <span>{uploadProgress}%</span>
              </div>
              <div className="h-1.5 w-full overflow-hidden rounded-full bg-surface-alt">
                <div
                  className="h-full bg-brand-600 transition-all duration-300"
                  style={{ width: `${uploadProgress}%` }}
                />
              </div>
            </div>
          )}

          {/* Actions */}
          <div className="flex items-center justify-end gap-2.5 border-t border-line pt-4">
            <button
              type="button"
              onClick={handleClose}
              disabled={submitting}
              className="rounded-md border border-line bg-surface px-4 py-2 text-xs font-medium text-ink hover:bg-surface-alt transition-colors"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="flex items-center gap-1.5 rounded-md bg-brand-600 px-4 py-2 text-xs font-medium text-white shadow-sm hover:bg-brand-700 transition-colors disabled:opacity-50"
            >
              {submitting ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  <span>Processing...</span>
                </>
              ) : (
                <span>Create Assignment</span>
              )}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
