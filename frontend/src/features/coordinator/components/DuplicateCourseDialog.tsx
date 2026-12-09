import {
  AcademicNotice,
  academicStatus,
} from "@/features/coordinator/utils/academicMessage";
import { getErrorMessage } from "@/shared/i18n/errorMessages";
import type { ApiError } from "@/shared/api/apiError";
import { useTranslation } from "@/shared/i18n";
import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { Check, Copy, X } from "lucide-react";
import { toast } from "@/shared/utils/toast";
import { Button, Field, InlineNotice, Modal } from "@/components/ui";
import { coursesApi } from "@/features/coordinator/api/coursesApi";
import { useProgramOptions } from "@/features/coordinator/hooks/useProgramOptions";
import { coordinatorQueryKeys } from "@/features/coordinator/queryKeys";
import type {
  Course,
  CourseDetail,
  DuplicateCourseResult,
} from "@/features/coordinator/types";
import { normalizeApiError } from "@/shared/api/apiError";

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
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const hasClasses = sourceCourse.classesCount > 0;
  const [targetProgramId, setTargetProgramId] = useState(
    String(sourceCourse.programId),
  );
  const [newName, setNewName] = useState(
    `${sourceCourse.name} - ${t("academic:duplicate.suffix")}`,
  );
  const [copyClassTemplates, setCopyClassTemplates] = useState(hasClasses);
  const [copyWeeklySchedules, setCopyWeeklySchedules] = useState(hasClasses);
  const [copyAssignments, setCopyAssignments] = useState(hasClasses);
  const [copyMaterials, setCopyMaterials] = useState(hasClasses);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<ApiError | null>(null);

  const programs = useProgramOptions();
  const programOptions = programs.data ?? [];
  const targetProgram = programOptions.find(
    (program) => program.id === Number(targetProgramId),
  );
  const targetProgramIsAvailable =
    Boolean(targetProgram) &&
    targetProgram?.status !== "Archived" &&
    targetProgram?.status !== "Completed";
  const trimmedName = newName.trim();
  const nameError =
    newName.length > 200 ? t("academic:courses.duplicateNameMax") : "";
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
    setError(null);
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
      toast.success(
        <AcademicNotice
          message={{
            key: "duplicate.courseSuccess",
            values: {
              name: result.createdName,
              classes: result.classesCreatedCount,
              assignments: result.assignmentsCopiedCount,
              materials: result.materialsCopiedCount,
            },
          }}
        />,
      );
      onDuplicated(result);
    } catch (caught) {
      setError(normalizeApiError(caught));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={busy ? undefined : onClose}
      size="md"
      title={t("academic:courses.duplicate")}
      description={t("academic:duplicate.courseIntro")}
      footer={
        <>
          <Button variant="secondary" disabled={busy} onClick={onClose}>
            {t("academic:actions.cancel")}
          </Button>
          <Button icon={Copy} disabled={!canSubmit} onClick={submit}>
            {busy
              ? t("academic:actions.duplicating")
              : t("academic:courses.duplicate")}
          </Button>
        </>
      }
    >
      {error ? (
        <InlineNotice tone="danger" title={t("academic:duplicate.courseError")}>
          {getErrorMessage(error)}
        </InlineNotice>
      ) : null}

      {programs.error ? (
        <InlineNotice
          tone="danger"
          title={t("academic:fields.programsErrorTitle")}
        >
          {getErrorMessage(programs.error)}
          <button
            type="button"
            onClick={programs.reload}
            className="ml-2 underline"
          >
            {t("academic:actions.retry")}
          </button>
        </InlineNotice>
      ) : null}

      <div className="grid gap-5">
        <Field label={t("academic:duplicate.sourceCourse")}>
          <input value={sourceCourse.name} disabled readOnly />
        </Field>

        <Field label={t("academic:duplicate.targetProgram")} required>
          <select
            value={targetProgramId}
            disabled={busy || programs.loading}
            onChange={(event) => setTargetProgramId(event.target.value)}
          >
            <option value="">
              {programs.loading
                ? t("academic:fields.loadingPrograms")
                : t("academic:fields.selectProgram")}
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
                  ? ` (${academicStatus(program.status)})`
                  : ""}
              </option>
            ))}
          </select>
        </Field>

        <Field
          label={t("academic:duplicate.newCourseName")}
          required
          error={nameError}
        >
          <input
            value={newName}
            maxLength={201}
            onChange={(event) => setNewName(event.target.value)}
          />
        </Field>

        <Field label={t("academic:duplicate.structure")}>
          <div className="grid gap-2">
            <label className="flex min-h-11 items-start gap-3 rounded-xl border border-line bg-surface-muted/60 px-3.5 py-2.5 text-sm text-ink transition-colors hover:border-brand-300">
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
                <span className="block font-semibold">
                  {t("academic:duplicate.classes")}
                </span>
                <span className="mt-0.5 block text-xs text-ink-muted">
                  {hasClasses
                    ? t("academic:duplicate.classTemplatesHint", {
                        count: sourceCourse.classesCount,
                      })
                    : t("academic:duplicate.noCourseClasses")}
                </span>
              </span>
            </label>

            <label className="flex min-h-11 items-start gap-3 rounded-xl border border-line bg-surface-muted/60 px-3.5 py-2.5 text-sm text-ink transition-colors hover:border-brand-300">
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
                <span className="block font-semibold">
                  {t("academic:duplicate.weekly")}
                </span>
                <span className="mt-0.5 block text-xs text-ink-muted">
                  {t("academic:duplicate.courseWeeklyHint")}
                </span>
              </span>
            </label>

            <label className="flex min-h-11 items-start gap-3 rounded-xl border border-line bg-surface-muted/60 px-3.5 py-2.5 text-sm text-ink transition-colors hover:border-brand-300">
              <input
                className="mt-0.5 h-4 w-4 accent-brand-600"
                type="checkbox"
                checked={copyClassTemplates && copyAssignments}
                disabled={!copyClassTemplates || busy}
                onChange={(event) => setCopyAssignments(event.target.checked)}
              />
              <span>
                <span className="block font-semibold">
                  {t("academic:duplicate.assignments")}
                </span>
                <span className="mt-0.5 block text-xs text-ink-muted">
                  {t("academic:duplicate.courseAssignmentsHint")}
                </span>
              </span>
            </label>

            <label className="flex min-h-11 items-start gap-3 rounded-xl border border-line bg-surface-muted/60 px-3.5 py-2.5 text-sm text-ink transition-colors hover:border-brand-300">
              <input
                className="mt-0.5 h-4 w-4 accent-brand-600"
                type="checkbox"
                checked={copyClassTemplates && copyMaterials}
                disabled={!copyClassTemplates || busy}
                onChange={(event) => setCopyMaterials(event.target.checked)}
              />
              <span>
                <span className="block font-semibold">
                  {t("academic:duplicate.materials")}
                </span>
                <span className="mt-0.5 block text-xs text-ink-muted">
                  {t("academic:duplicate.materialsHint")}
                </span>
              </span>
            </label>
          </div>
        </Field>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 rounded-xl border border-line/70 bg-surface-muted/70 p-4">
          <SummaryList
            icon={Check}
            iconClassName="text-emerald-600"
            title={t("academic:duplicate.copied")}
            items={[
              t("academic:duplicate.courseContent"),
              ...(copyClassTemplates
                ? [
                    t("academic:duplicate.classCapacityCount", {
                      count: sourceCourse.classesCount,
                    }),
                  ]
                : []),
              ...(copyClassTemplates && copyWeeklySchedules
                ? [t("academic:duplicate.structuredWeekly")]
                : []),
              ...(copyClassTemplates && copyAssignments
                ? [t("academic:duplicate.draftAttachments")]
                : []),
              ...(copyClassTemplates && copyMaterials
                ? [t("academic:duplicate.classMaterials")]
                : []),
            ]}
          />
          <SummaryList
            icon={X}
            iconClassName="text-ink-subtle"
            title={t("academic:duplicate.excluded")}
            items={[
              t("academic:duplicate.mentorDates"),
              t("academic:duplicate.studentsSessions"),
              ...(!copyClassTemplates || !copyAssignments
                ? [t("academic:duplicate.assignments")]
                : []),
              ...(!copyClassTemplates || !copyMaterials
                ? [t("academic:duplicate.classMaterialsShort")]
                : []),
              t("academic:duplicate.sessionSubmissions"),
              t("academic:duplicate.gradesHistory"),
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
