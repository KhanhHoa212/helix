import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { Check, Copy, X } from "lucide-react";
import { toast } from "sonner";
import { Button, Field, InlineNotice, Modal } from "@/components/ui";
import { coursesApi } from "@/features/coordinator/api/coursesApi";
import { programsApi } from "@/features/coordinator/api/programsApi";
import { coordinatorQueryKeys } from "@/features/coordinator/queryKeys";
import type {
  Course,
  CourseDetail,
  DuplicateCourseResult,
} from "@/features/coordinator/types";
import { normalizeApiError } from "@/shared/api/apiError";
import { pageItems, useApiResource } from "@/shared/hooks/useApiResource";

type DuplicateSource = Course | CourseDetail;

interface DuplicateCourseDialogProps {
  open: boolean;
  sourceCourse: DuplicateSource;
  onClose: () => void;
  onDuplicated: (result: DuplicateCourseResult) => void;
}

export default function DuplicateCourseDialog(
  props: DuplicateCourseDialogProps,
) {
  if (!props.open) return null;

  return (
    <DuplicateCourseDialogContent key={props.sourceCourse.id} {...props} />
  );
}

function DuplicateCourseDialogContent({
  open,
  sourceCourse,
  onClose,
  onDuplicated,
}: DuplicateCourseDialogProps) {
  const queryClient = useQueryClient();
  const hasClasses = sourceCourse.classesCount > 0;
  const [targetProgramId, setTargetProgramId] = useState(
    String(sourceCourse.programId),
  );
  const [newName, setNewName] = useState(`${sourceCourse.name} - Copy`);
  const [copyClassTemplates, setCopyClassTemplates] = useState(hasClasses);
  const [copyWeeklySchedules, setCopyWeeklySchedules] = useState(hasClasses);
  const [copyAssignments, setCopyAssignments] = useState(hasClasses);
  const [copyMaterials, setCopyMaterials] = useState(hasClasses);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const programs = useApiResource(
    (signal) => programsApi.list({ pageNumber: 1, pageSize: 100 }, { signal }),
    [],
    {
      queryKey: coordinatorQueryKeys.programs.list([
        "duplicate-course-options",
      ]),
    },
  );
  const programOptions = pageItems(programs.data);
  const targetProgram = programOptions.find(
    (program) => program.id === Number(targetProgramId),
  );
  const targetProgramIsAvailable =
    Boolean(targetProgram) &&
    targetProgram?.status !== "Archived" &&
    targetProgram?.status !== "Completed";
  const trimmedName = newName.trim();
  const nameError =
    newName.length > 200 ? "Course name cannot exceed 200 characters." : "";
  const canSubmit =
    !busy &&
    !programs.loading &&
    !programs.error &&
    Boolean(targetProgramId) &&
    targetProgramIsAvailable &&
    Boolean(trimmedName) &&
    !nameError;

  const submit = async () => {
    if (!canSubmit) return;
    setBusy(true);
    setError("");
    try {
      const result = await coursesApi.duplicate(sourceCourse.id, {
        targetProgramId: Number(targetProgramId),
        newName: trimmedName,
        copyClassTemplates,
        copyWeeklySchedules: copyClassTemplates && copyWeeklySchedules,
        copyAssignments: copyClassTemplates && copyAssignments,
        copyMaterials: copyClassTemplates && copyMaterials,
      });
      await Promise.all([
        queryClient.invalidateQueries({
          queryKey: coordinatorQueryKeys.programs.all,
        }),
        queryClient.invalidateQueries({
          queryKey: coordinatorQueryKeys.courses.all,
        }),
        queryClient.invalidateQueries({
          queryKey: coordinatorQueryKeys.classes.all,
        }),
      ]);
      const copiedSummary = result.classesCreatedCount
        ? ` with ${result.classesCreatedCount} class template${result.classesCreatedCount === 1 ? "" : "s"}`
        : "";
      const contentSummary =
        result.assignmentsCopiedCount || result.materialsCopiedCount
          ? `, ${result.assignmentsCopiedCount} assignment${result.assignmentsCopiedCount === 1 ? "" : "s"}, and ${result.materialsCopiedCount} material${result.materialsCopiedCount === 1 ? "" : "s"}`
          : "";
      toast.success(
        `Course “${result.createdName}” was created${copiedSummary}${contentSummary}.`,
      );
      onDuplicated(result);
    } catch (caught) {
      setError(normalizeApiError(caught).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={busy ? undefined : onClose}
      size="md"
      title="Duplicate course"
      description="Reuse academic structure without carrying operational or student data into the new course."
      footer={
        <>
          <Button variant="secondary" disabled={busy} onClick={onClose}>
            Cancel
          </Button>
          <Button icon={Copy} disabled={!canSubmit} onClick={submit}>
            {busy ? "Duplicating…" : "Duplicate course"}
          </Button>
        </>
      }
    >
      {error ? (
        <InlineNotice tone="danger" title="Course could not be duplicated">
          {error}
        </InlineNotice>
      ) : null}

      {programs.error ? (
        <InlineNotice tone="danger" title="Programs could not be loaded">
          {programs.error.message}
        </InlineNotice>
      ) : null}

      <div className="grid gap-5">
        <Field label="Source course">
          <input value={sourceCourse.name} disabled readOnly />
        </Field>

        <Field label="Target program" required>
          <select
            value={targetProgramId}
            disabled={busy || programs.loading}
            onChange={(event) => setTargetProgramId(event.target.value)}
          >
            <option value="">
              {programs.loading ? "Loading programs…" : "Select a program"}
            </option>
            {programOptions.map((program) => (
              <option
                key={program.id}
                value={program.id}
                disabled={
                  program.status === "Archived" ||
                  program.status === "Completed"
                }
              >
                {program.name}
                {program.status === "Archived" || program.status === "Completed"
                  ? ` (${program.status})`
                  : ""}
              </option>
            ))}
          </select>
        </Field>

        <Field label="New course name" required error={nameError}>
          <input
            value={newName}
            maxLength={201}
            onChange={(event) => setNewName(event.target.value)}
          />
        </Field>

        <Field label="Copy structure">
          <div className="grid gap-2">
            <label className="flex min-h-11 items-start gap-3 rounded-sm border border-line bg-surface-muted px-3 py-2.5 text-sm text-ink">
              <input
                className="mt-0.5 h-4 w-4 accent-brand-600"
                type="checkbox"
                checked={copyClassTemplates}
                disabled={!hasClasses || busy}
                onChange={(event) => {
                  const checked = event.target.checked;
                  setCopyClassTemplates(checked);
                  if (!checked) {
                    setCopyWeeklySchedules(false);
                    setCopyAssignments(false);
                    setCopyMaterials(false);
                  }
                }}
              />
              <span>
                <span className="block font-semibold">Class templates</span>
                <span className="mt-0.5 block text-xs text-ink-muted">
                  {hasClasses
                    ? `Creates ${sourceCourse.classesCount} new class template${sourceCourse.classesCount === 1 ? "" : "s"} with capacity preserved.`
                    : "The source course has no classes to copy."}
                </span>
              </span>
            </label>

            <label className="flex min-h-11 items-start gap-3 rounded-sm border border-line bg-surface-muted px-3 py-2.5 text-sm text-ink">
              <input
                className="mt-0.5 h-4 w-4 accent-brand-600"
                type="checkbox"
                checked={copyClassTemplates && copyWeeklySchedules}
                disabled={!copyClassTemplates || busy}
                onChange={(event) =>
                  setCopyWeeklySchedules(event.target.checked)
                }
              />
              <span>
                <span className="block font-semibold">Weekly schedules</span>
                <span className="mt-0.5 block text-xs text-ink-muted">
                  Copies structured recurring slots for the new Class templates.
                  Legacy text-only schedules are left unconfigured.
                </span>
              </span>
            </label>

            <label className="flex min-h-11 items-start gap-3 rounded-sm border border-line bg-surface-muted px-3 py-2.5 text-sm text-ink">
              <input
                className="mt-0.5 h-4 w-4 accent-brand-600"
                type="checkbox"
                checked={copyClassTemplates && copyAssignments}
                disabled={!copyClassTemplates || busy}
                onChange={(event) => setCopyAssignments(event.target.checked)}
              />
              <span>
                <span className="block font-semibold">Assignments</span>
                <span className="mt-0.5 block text-xs text-ink-muted">
                  Copies assignments from each Class as drafts, including
                  independent copies of their attachments.
                </span>
              </span>
            </label>

            <label className="flex min-h-11 items-start gap-3 rounded-sm border border-line bg-surface-muted px-3 py-2.5 text-sm text-ink">
              <input
                className="mt-0.5 h-4 w-4 accent-brand-600"
                type="checkbox"
                checked={copyClassTemplates && copyMaterials}
                disabled={!copyClassTemplates || busy}
                onChange={(event) => setCopyMaterials(event.target.checked)}
              />
              <span>
                <span className="block font-semibold">Learning materials</span>
                <span className="mt-0.5 block text-xs text-ink-muted">
                  Copies Class-level files and links. Session materials remain
                  excluded.
                </span>
              </span>
            </label>
          </div>
        </Field>

        <div className="grid grid-cols-2 gap-4 rounded-md bg-surface-muted p-4">
          <SummaryList
            icon={Check}
            iconClassName="text-emerald-600"
            title="Copied"
            items={[
              "Course level, goal and description",
              ...(copyClassTemplates
                ? [
                    `${sourceCourse.classesCount} class template(s) and capacity`,
                  ]
                : []),
              ...(copyClassTemplates && copyWeeklySchedules
                ? ["Structured weekly schedules"]
                : []),
              ...(copyClassTemplates && copyAssignments
                ? ["Assignment drafts and attachments"]
                : []),
              ...(copyClassTemplates && copyMaterials
                ? ["Class-level learning materials"]
                : []),
            ]}
          />
          <SummaryList
            icon={X}
            iconClassName="text-ink-subtle"
            title="Not copied"
            items={[
              "Mentors and class delivery dates",
              "Students, sessions and attendance",
              ...(!copyClassTemplates || !copyAssignments
                ? ["Assignments"]
                : []),
              ...(!copyClassTemplates || !copyMaterials
                ? ["Class-level materials"]
                : []),
              "Session materials and submissions",
              "Grades and historical learning data",
            ]}
          />
        </div>
      </div>
    </Modal>
  );
}

function SummaryList({
  icon: Icon,
  iconClassName,
  title,
  items,
}: {
  icon: typeof Check;
  iconClassName: string;
  title: string;
  items: string[];
}) {
  return (
    <div>
      <h3 className="m-0 text-xs font-extrabold uppercase tracking-wide text-ink-subtle">
        {title}
      </h3>
      <ul className="mb-0 mt-2 grid gap-2 p-0">
        {items.map((item) => (
          <li
            className="flex items-start gap-2 text-xs text-ink-muted"
            key={item}
          >
            <Icon className={`mt-px shrink-0 ${iconClassName}`} size={14} />
            <span>{item}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}
