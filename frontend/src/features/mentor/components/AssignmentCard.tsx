import {
  Clock,
  Pencil,
  Play,
  BookOpen,
  Copy,
  Square,
  RotateCcw,
  Trash2,
  Calendar,
  Sparkles,
  Upload,
  ArrowRight,
  Tv,
  Paperclip,
} from "lucide-react";
import { StatusBadge } from "@/components/ui";
import ActionMenu from "@/components/common/ActionMenu";
import type { Assignment } from "@/features/assignments/types";

export interface AssignmentCardProps {
  assignment: Assignment;
  busy?: boolean;
  onEdit: (item: Assignment) => void;
  onFiles?: (item: Assignment) => void;
  onReuse?: (item: Assignment) => void;
  onPublish: (item: Assignment) => void;
  onClose: (item: Assignment) => void;
  onReopen: (item: Assignment) => void;
  onDelete: (item: Assignment) => void;
  onNavigateQuestions: (assignmentId: number) => void;
  onPractice?: (item: Assignment) => void;
}

export function AssignmentCard({
  assignment,
  busy,
  onEdit,
  onFiles,
  onReuse,
  onPublish,
  onClose,
  onReopen,
  onDelete,
  onNavigateQuestions,
  onPractice,
}: AssignmentCardProps) {
  const isPastDue = assignment.isPastDue || assignment.status === "PastDue";

  return (
    <div className="group relative flex flex-col justify-between rounded-xl border border-line bg-white p-5 shadow-xs hover:border-brand-400 hover:shadow-[0_10px_25px_-5px_rgba(7,59,102,0.08)] hover:-translate-y-0.5 transition-all duration-200">
      {/* Assignment indicator */}
      <span
        aria-hidden="true"
        className="absolute left-0 top-5 bottom-5 w-1 rounded-r-md bg-brand-700 scale-y-0 group-hover:scale-y-100 transition-transform duration-200 origin-center"
      />

      <div>
        {/* Class, skill and status */}
        <div className="flex items-center justify-between gap-3 mb-3.5">
          <div className="flex items-center gap-2 flex-wrap min-w-0">
            <span className="inline-flex items-center px-2.5 py-1 rounded-md text-xs font-bold bg-brand-50 text-brand-900 border border-brand-200/70">
              {assignment.className || "Class"}
            </span>

            <span className="inline-flex items-center px-2.5 py-1 rounded-md text-xs font-semibold bg-surface-muted text-ink-muted border border-line">
              {assignment.skillAreaName || "General"}
            </span>
          </div>

          <StatusBadge status={assignment.status || "Unknown"} />
        </div>

        {/* 2. Assignment Title & Format Info */}
        <div className="mb-4">
          <h3
            className="text-base font-bold text-ink group-hover:text-brand-800 transition-colors line-clamp-1 break-words"
            title={assignment.title}
          >
            {assignment.title}
          </h3>

          <div className="mt-1 flex items-center gap-2 text-xs text-ink-muted">
            {assignment.hasInteractiveExercise ? (
              <span className="inline-flex items-center gap-1 font-semibold text-emerald-700">
                <Sparkles className="h-3.5 w-3.5 text-emerald-600 shrink-0" />
                Online Interactive Quiz
              </span>
            ) : (
              <span className="inline-flex items-center gap-1 font-medium text-ink-muted">
                <Upload className="h-3.5 w-3.5 text-slate-400 shrink-0" />
                File Submission
              </span>
            )}

            {assignment.sessionTitle && (
              <span className="truncate flex items-center gap-1">
                • <Calendar className="h-3 w-3 text-brand-600 shrink-0" />
                <span className="truncate">{assignment.sessionTitle}</span>
              </span>
            )}
          </div>
        </div>

        {/* Deadline and maximum score */}
        <div className="mb-4 rounded-xl border border-line/80 bg-surface-muted/70 p-3 grid grid-cols-2 gap-2">
          <div className="min-w-0 space-y-0.5">
            <div className="text-[10px] font-bold uppercase tracking-wider text-ink-muted">
              Deadline
            </div>
            <div
              className={`text-xs font-semibold flex items-center gap-1.5 truncate ${
                isPastDue ? "text-red-700 font-bold" : "text-ink"
              }`}
            >
              <Clock
                className={`h-3.5 w-3.5 shrink-0 ${isPastDue ? "text-red-600" : "text-brand-700"}`}
              />
              <span className="truncate">
                {new Date(assignment.deadline).toLocaleDateString(undefined, {
                  month: "short",
                  day: "numeric",
                })}
                {" · "}
                {new Date(assignment.deadline).toLocaleTimeString([], {
                  hour: "2-digit",
                  minute: "2-digit",
                })}
              </span>
            </div>
          </div>

          <div className="text-right space-y-0.5">
            <div className="text-[10px] font-bold uppercase tracking-wider text-ink-muted">
              Max Score
            </div>
            <div className="text-xs font-extrabold text-brand-900">
              {assignment.maxScore} pts
            </div>
          </div>
        </div>
      </div>

      {/* 4. Footer: Status Dot on Left + Action Buttons on Right (Clean spacing, NO ID) */}
      <div className="mt-auto pt-3.5 border-t border-line/70 flex items-center justify-between gap-2">
        {/* Subtle Status Indicator Dot on Left */}
        <div>
          {assignment.status === "Draft" ? (
            <span className="inline-flex items-center gap-1.5 text-[11px] font-medium text-amber-700">
              <span className="h-1.5 w-1.5 rounded-full bg-amber-500 shrink-0" />
              <span>Draft</span>
            </span>
          ) : assignment.status === "Published" ? (
            <span className="inline-flex items-center gap-1.5 text-[11px] font-medium text-emerald-700">
              <span className="h-1.5 w-1.5 rounded-full bg-emerald-500 shrink-0" />
              <span>Live</span>
            </span>
          ) : isPastDue ? (
            <span className="inline-flex items-center gap-1.5 text-[11px] font-medium text-red-700">
              <span className="h-1.5 w-1.5 rounded-full bg-red-500 shrink-0" />
              <span>Overdue</span>
            </span>
          ) : (
            <span className="inline-flex items-center gap-1.5 text-[11px] font-medium text-ink-muted">
              <span className="h-1.5 w-1.5 rounded-full bg-slate-400 shrink-0" />
              <span>Closed</span>
            </span>
          )}
        </div>

        {/* Buttons on Right */}
        <div className="flex flex-wrap items-center gap-1.5 sm:gap-2 justify-end">
          {/* Practice button for interactive quizzes */}
          {assignment.hasInteractiveExercise && (
            <button
              type="button"
              disabled={busy}
              onClick={() =>
                onPractice
                  ? onPractice(assignment)
                  : onNavigateQuestions(assignment.id)
              }
              className="group/btn inline-flex h-8 items-center gap-1.5 px-2.5 rounded-lg text-xs font-bold text-brand-800 bg-brand-50 hover:bg-brand-100 hover:border-brand-300 border border-brand-200/80 shadow-2xs transition-all disabled:opacity-50 cursor-pointer"
              title="Practice together in class"
            >
              <Tv className="h-3.5 w-3.5 text-brand-700" />
              <span>Practice</span>
            </button>
          )}

          {assignment.status === "Draft" ? (
            <>
              {/* Secondary: Edit questions */}
              <button
                type="button"
                disabled={busy}
                onClick={() => onNavigateQuestions(assignment.id)}
                className="group/btn inline-flex h-8 items-center gap-1.5 px-3 rounded-lg text-xs font-bold text-brand-900 bg-brand-50 hover:bg-brand-100 hover:border-brand-300 border border-brand-200/80 shadow-2xs transition-all disabled:opacity-50"
              >
                <Pencil className="h-3.5 w-3.5 text-brand-700" />
                <span>Edit questions</span>
              </button>

              {/* Primary: Publish */}
              <button
                type="button"
                disabled={busy}
                onClick={() => onPublish(assignment)}
                className="group/btn inline-flex h-8 items-center gap-1.5 px-3.5 rounded-lg text-xs font-bold text-white bg-brand-700 hover:bg-brand-800 active:bg-brand-900 shadow-xs transition-all disabled:opacity-50"
              >
                <Play className="h-3.5 w-3.5 fill-white" />
                <span>Publish</span>
              </button>
            </>
          ) : (
            <button
              type="button"
              disabled={busy}
              onClick={() =>
                assignment.hasInteractiveExercise || !onFiles
                  ? onNavigateQuestions(assignment.id)
                  : onFiles(assignment)
              }
              className="group/btn inline-flex h-8 items-center gap-1.5 px-3 rounded-lg text-xs font-bold text-brand-900 bg-brand-50 hover:bg-brand-100 hover:border-brand-300 border border-brand-200/80 shadow-2xs transition-all disabled:opacity-50"
            >
              <BookOpen className="h-3.5 w-3.5 text-brand-700" />
              <span>
                {assignment.hasInteractiveExercise
                  ? "View questions"
                  : "View files"}
              </span>
              <ArrowRight className="h-3.5 w-3.5 transition-transform group-hover/btn:translate-x-0.5 text-brand-600" />
            </button>
          )}

          <ActionMenu
            label="More options"
            size="sm"
            items={[
              {
                label: "Edit details & deadline",
                icon: Pencil,
                disabled: busy || assignment.status !== "Draft",
                onSelect: () => onEdit(assignment),
              },
              ...(onFiles
                ? [
                    {
                      label: "Files",
                      icon: Paperclip,
                      disabled: busy,
                      onSelect: () => onFiles(assignment),
                    },
                  ]
                : []),
              ...(assignment.hasInteractiveExercise && onReuse
                ? [
                    {
                      label: "Reuse assignment",
                      icon: Copy,
                      disabled: busy,
                      onSelect: () => onReuse(assignment),
                    },
                  ]
                : []),
              ...(["Published", "PastDue"].includes(assignment.status)
                ? [
                    {
                      label: "Close assignment",
                      icon: Square,
                      disabled: busy,
                      onSelect: () => onClose(assignment),
                    },
                  ]
                : []),
              ...(["Closed", "PastDue"].includes(assignment.status)
                ? [
                    {
                      label: "Reopen assignment",
                      icon: RotateCcw,
                      disabled: busy,
                      onSelect: () => onReopen(assignment),
                    },
                  ]
                : []),
              {
                label: "Delete assignment",
                icon: Trash2,
                tone: "danger",
                divider: true,
                disabled: busy,
                onSelect: () => onDelete(assignment),
              },
            ]}
          />
        </div>
      </div>
    </div>
  );
}
