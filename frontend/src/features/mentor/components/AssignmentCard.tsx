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
  Tv,
  Paperclip,
} from "lucide-react";
import { Button, StatusBadge } from "@/components/ui";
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
    <article className="flex min-w-0 flex-col rounded-2xl border border-line bg-white p-5 transition-colors hover:border-brand-300">
      <div className="mb-4 flex items-start justify-between gap-3">
        <div className="flex min-w-0 flex-wrap gap-2 text-xs text-ink-muted">
          <span className="rounded-lg bg-brand-50 px-2.5 py-1 font-semibold text-brand-700">
            {assignment.className || "Class"}
          </span>
          <span className="rounded-lg bg-slate-50 px-2.5 py-1">
            {assignment.skillAreaName || "General"}
          </span>
        </div>
        <StatusBadge status={assignment.status || "Unknown"} />
      </div>
      <h3
        className="mb-2 line-clamp-2 break-words text-base font-semibold leading-6 text-ink"
        title={assignment.title}
      >
        {assignment.title}
      </h3>
      <div className="mb-5 flex flex-wrap items-center gap-2 text-xs text-ink-muted">
        <span className="inline-flex items-center gap-1.5">
          {assignment.hasInteractiveExercise ? (
            <Sparkles size={14} className="text-brand-700" />
          ) : (
            <Upload size={14} />
          )}
          {assignment.hasInteractiveExercise
            ? "Online Interactive Quiz"
            : "File Submission"}
        </span>
        {assignment.sessionTitle && (
          <span className="inline-flex min-w-0 items-center gap-1.5">
            <Calendar size={14} className="shrink-0" />
            <span className="truncate">{assignment.sessionTitle}</span>
          </span>
        )}
      </div>
      <dl className="mb-5 grid grid-cols-[minmax(0,1fr)_auto] gap-3 text-sm">
        <div className="min-w-0">
          <dt className="mb-1 text-xs text-ink-muted">Deadline</dt>
          <dd
            className={`flex items-start gap-1.5 font-medium ${isPastDue ? "text-red-700" : "text-ink"}`}
          >
            <Clock size={14} className="mt-0.5 shrink-0" />
            <span>
              {new Date(assignment.deadline).toLocaleDateString(undefined, {
                month: "short",
                day: "numeric",
              })}{" "}
              ·{" "}
              {new Date(assignment.deadline).toLocaleTimeString([], {
                hour: "2-digit",
                minute: "2-digit",
              })}
            </span>
          </dd>
        </div>
        <div className="text-right">
          <dt className="mb-1 text-xs text-ink-muted">Max score</dt>
          <dd className="font-semibold text-ink">{assignment.maxScore} pts</dd>
        </div>
      </dl>
      <div className="mt-auto flex flex-wrap items-center justify-end gap-2 border-t border-line pt-4">
        {assignment.hasInteractiveExercise && (
          <Button
            variant="ghost"
            size="sm"
            icon={Tv}
            disabled={busy}
            onClick={() =>
              onPractice
                ? onPractice(assignment)
                : onNavigateQuestions(assignment.id)
            }
            title="Practice together in class"
          >
            Practice
          </Button>
        )}
        {assignment.status === "Draft" ? (
          <>
            <Button
              variant="secondary"
              size="sm"
              icon={Pencil}
              disabled={busy}
              onClick={() =>
                assignment.hasInteractiveExercise
                  ? onNavigateQuestions(assignment.id)
                  : onEdit(assignment)
              }
            >
              {assignment.hasInteractiveExercise
                ? "Edit questions"
                : "Edit details"}
            </Button>
            <Button
              size="sm"
              icon={Play}
              disabled={busy}
              onClick={() => onPublish(assignment)}
            >
              Publish
            </Button>
          </>
        ) : (
          <Button
            variant="secondary"
            size="sm"
            icon={BookOpen}
            disabled={busy}
            onClick={() =>
              assignment.hasInteractiveExercise || !onFiles
                ? onNavigateQuestions(assignment.id)
                : onFiles(assignment)
            }
          >
            {assignment.hasInteractiveExercise
              ? "View questions"
              : "View files"}
          </Button>
        )}
        <ActionMenu
          label="More options"
          size="sm"
          triggerClassName="h-9 w-9 rounded-xl"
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
    </article>
  );
}
