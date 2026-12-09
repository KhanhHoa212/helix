import { AcademicNotice } from "@/features/coordinator/utils/academicMessage";
import { getErrorMessage } from "@/shared/i18n/errorMessages";
import type { ApiError } from "@/shared/api/apiError";
import { useTranslation } from "@/shared/i18n";
import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { Check, Copy, X } from "lucide-react";
import { toast } from "@/shared/utils/toast";
import { Button, Field, InlineNotice, Modal } from "@/components/ui";
import { programsApi } from "@/features/coordinator/api/programsApi";
import { coordinatorQueryKeys } from "@/features/coordinator/queryKeys";
import type {
  DuplicateProgramResult,
  Program,
  ProgramDetail,
} from "@/features/coordinator/types";
import { normalizeApiError } from "@/shared/api/apiError";

type DuplicateSource = Program | ProgramDetail;

interface DuplicateProgramDialogProps {
  open: boolean;
  sourceProgram: DuplicateSource;
  onClose: () => void;
  onDuplicated: (result: DuplicateProgramResult) => void;
}

export default function DuplicateProgramDialog(
  props: DuplicateProgramDialogProps,
) {
  if (!props.open) return null;

  return (
    <DuplicateProgramDialogContent key={props.sourceProgram.id} {...props} />
  );
}

function DuplicateProgramDialogContent({
  open,
  sourceProgram,
  onClose,
  onDuplicated,
}: DuplicateProgramDialogProps) {
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const coursesCount =
    sourceProgram.coursesCount ??
    ("courses" in sourceProgram ? sourceProgram.courses.length : 0);
  const hasCourses = coursesCount > 0;
  const hasClasses = sourceProgram.classesCount > 0;
  const [newName, setNewName] = useState(
    `${sourceProgram.name} - ${t("academic:duplicate.suffix")}`,
  );
  const [copyCourses, setCopyCourses] = useState(hasCourses);
  const [copyClassTemplates, setCopyClassTemplates] = useState(hasClasses);
  const [copyWeeklySchedules, setCopyWeeklySchedules] = useState(hasClasses);
  const [copyAssignments, setCopyAssignments] = useState(hasClasses);
  const [copyMaterials, setCopyMaterials] = useState(hasClasses);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<ApiError | null>(null);
  const trimmedName = newName.trim();
  const nameError =
    newName.length > 200 ? t("academic:programs.duplicateNameMax") : "";
  const canSubmit = !busy && Boolean(trimmedName) && !nameError;

  const submit = async () => {
    if (!canSubmit) return;
    setBusy(true);
    setError(null);
    try {
      const result = await programsApi.duplicate(sourceProgram.id, {
        newName: trimmedName,
        copyCourses,
        copyClassTemplates: copyCourses && copyClassTemplates,
        copyWeeklySchedules:
          copyCourses && copyClassTemplates && copyWeeklySchedules,
        copyAssignments: copyCourses && copyClassTemplates && copyAssignments,
        copyMaterials: copyCourses && copyClassTemplates && copyMaterials,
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
            key: "duplicate.programSuccess",
            values: {
              name: result.createdName,
              courses: result.coursesCreatedCount,
              classes: result.classesCreatedCount,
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

  const disableClassOptions = !copyCourses || !hasClasses || busy;

  return (
    <Modal
      open={open}
      onClose={busy ? undefined : onClose}
      size="md"
      title={t("academic:programs.duplicate")}
      description={t("academic:duplicate.programIntro")}
      footer={
        <>
          <Button variant="secondary" disabled={busy} onClick={onClose}>
            {t("academic:actions.cancel")}
          </Button>
          <Button icon={Copy} disabled={!canSubmit} onClick={submit}>
            {busy
              ? t("academic:actions.duplicating")
              : t("academic:programs.duplicate")}
          </Button>
        </>
      }
    >
      {error ? (
        <InlineNotice
          tone="danger"
          title={t("academic:duplicate.programError")}
        >
          {getErrorMessage(error)}
        </InlineNotice>
      ) : null}

      <div className="grid gap-5">
        <Field label={t("academic:duplicate.sourceProgram")}>
          <input value={sourceProgram.name} disabled readOnly />
        </Field>

        <Field
          label={t("academic:duplicate.newProgramName")}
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
            <OptionRow
              checked={copyCourses}
              disabled={!hasCourses || busy}
              title={t("academic:courses.title")}
              description={
                hasCourses
                  ? t("academic:duplicate.courseTemplatesHint", {
                      count: coursesCount,
                    })
                  : t("academic:duplicate.noCourses")
              }
              onChange={(checked) => {
                setCopyCourses(checked);
                if (!checked) {
                  setCopyClassTemplates(false);
                  setCopyWeeklySchedules(false);
                  setCopyAssignments(false);
                  setCopyMaterials(false);
                }
              }}
            />
            <OptionRow
              checked={copyCourses && copyClassTemplates}
              disabled={disableClassOptions}
              title={t("academic:duplicate.classes")}
              description={
                hasClasses
                  ? t("academic:duplicate.classTemplatesHint", {
                      count: sourceProgram.classesCount,
                    })
                  : t("academic:duplicate.noProgramClasses")
              }
              onChange={(checked) => {
                setCopyClassTemplates(checked);
                if (!checked) {
                  setCopyWeeklySchedules(false);
                  setCopyAssignments(false);
                  setCopyMaterials(false);
                }
              }}
            />
            <OptionRow
              checked={copyCourses && copyClassTemplates && copyWeeklySchedules}
              disabled={!copyCourses || !copyClassTemplates || busy}
              title={t("academic:duplicate.weekly")}
              description={t("academic:duplicate.weeklyHint")}
              onChange={setCopyWeeklySchedules}
            />
            <OptionRow
              checked={copyCourses && copyClassTemplates && copyAssignments}
              disabled={!copyCourses || !copyClassTemplates || busy}
              title={t("academic:duplicate.assignments")}
              description={t("academic:duplicate.assignmentsHint")}
              onChange={setCopyAssignments}
            />
            <OptionRow
              checked={copyCourses && copyClassTemplates && copyMaterials}
              disabled={!copyCourses || !copyClassTemplates || busy}
              title={t("academic:duplicate.materials")}
              description={t("academic:duplicate.materialsHint")}
              onChange={setCopyMaterials}
            />
          </div>
        </Field>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 rounded-xl border border-line/70 bg-surface-muted/70 p-4">
          <SummaryList
            icon={Check}
            iconClassName="text-emerald-600"
            title={t("academic:duplicate.copied")}
            items={[
              t("academic:duplicate.programDescription"),
              ...(copyCourses ? [t("academic:duplicate.courseTemplates")] : []),
              ...(copyCourses && copyClassTemplates
                ? [t("academic:duplicate.classCapacity")]
                : []),
              ...(copyCourses && copyClassTemplates && copyWeeklySchedules
                ? [t("academic:duplicate.structuredWeekly")]
                : []),
              ...(copyCourses && copyClassTemplates && copyAssignments
                ? [t("academic:duplicate.draftAttachments")]
                : []),
              ...(copyCourses && copyClassTemplates && copyMaterials
                ? [t("academic:duplicate.classMaterials")]
                : []),
            ]}
          />
          <SummaryList
            icon={X}
            iconClassName="text-ink-subtle"
            title={t("academic:duplicate.excluded")}
            items={[
              t("academic:duplicate.dates"),
              t("academic:duplicate.schoolMentors"),
              ...(!copyCourses
                ? [t("academic:duplicate.courseClassTemplates")]
                : []),
              ...(copyCourses && !copyClassTemplates
                ? [t("academic:duplicate.classes")]
                : []),
              ...(!copyCourses || !copyClassTemplates || !copyAssignments
                ? [t("academic:duplicate.assignments")]
                : []),
              ...(!copyCourses || !copyClassTemplates || !copyMaterials
                ? [t("academic:duplicate.classMaterialsShort")]
                : []),
              t("academic:duplicate.studentsSessions"),
              t("academic:duplicate.sessionSubmissions"),
              t("academic:duplicate.gradesHistory"),
            ]}
          />
        </div>
      </div>
    </Modal>
  );
}

function OptionRow({
  checked,
  disabled,
  title,
  description,
  onChange,
}: {
  checked: boolean;
  disabled: boolean;
  title: string;
  description: string;
  onChange: (checked: boolean) => void;
}) {
  return (
    <label className="flex min-h-11 items-start gap-3 rounded-xl border border-line bg-surface-muted/60 px-3.5 py-2.5 text-sm text-ink transition-colors hover:border-brand-300">
      <input
        className="mt-0.5 h-4 w-4 accent-brand-600"
        type="checkbox"
        checked={checked}
        disabled={disabled}
        onChange={(event) => onChange(event.target.checked)}
      />
      <span>
        <span className="block font-semibold">{title}</span>
        <span className="mt-0.5 block text-xs text-ink-muted">
          {description}
        </span>
      </span>
    </label>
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
