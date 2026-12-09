import { useState } from "react";
import { AlertTriangle, Trash2 } from "lucide-react";
import { ErrorState, SkeletonState } from "@/components/common/AsyncStates";
import { Button, Field, InlineNotice, Modal } from "@/components/ui";
import { academicDeletionApi } from "@/features/coordinator/api/academicDeletionApi";
import type {
  AcademicDeletionImpact,
  AcademicDeletionKind,
  DeleteWithContentsResult,
} from "@/features/coordinator/types";
import { useApiResource } from "@/shared/hooks/useApiResource";
import { normalizeApiError, type ApiError } from "@/shared/api/apiError";
import { useTranslation } from "@/shared/i18n";
import { getErrorMessage } from "@/shared/i18n/errorMessages";

interface DeleteWithContentsDialogProps {
  open: boolean;
  /** What is being deleted: a program, a course or a class. Decides the wording and which rows are shown. */
  kind: AcademicDeletionKind;
  record: { id: number; name: string };
  onClose: () => void;
  onDeleted: (result: DeleteWithContentsResult) => void;
}

/** The i18n suffix of a kind: `academic:deleteAll.title.program`, `.course`, `.class`. */
export const deletionKindKey = (kind: AcademicDeletionKind) =>
  kind.toLowerCase() as "program" | "course" | "class";

export default function DeleteWithContentsDialog(
  props: DeleteWithContentsDialogProps,
) {
  if (!props.open) return null;
  return <DialogContent key={`${props.kind}-${props.record.id}`} {...props} />;
}

function CountRow({
  label,
  value,
  note,
}: {
  label: string;
  value: number;
  note?: string;
}) {
  return (
    <li className="flex items-baseline justify-between gap-4 py-1.5 text-[13px]">
      <span className="text-ink-muted">
        {label}
        {note ? (
          <span className="ml-1.5 text-[12px] text-ink-subtle">{note}</span>
        ) : null}
      </span>
      <strong className="tabular-nums text-ink">{value}</strong>
    </li>
  );
}

/** Shown only when something is still running, so the person sees that this is not an empty or finished record. */
function InUseWarning({ impact }: { impact: AcademicDeletionImpact }) {
  const { t } = useTranslation();
  const lines = [
    impact.operationalClasses > 0
      ? t("academic:deleteAll.operationalClasses", {
          count: impact.operationalClasses,
        })
      : null,
    impact.upcomingSessions > 0
      ? t("academic:deleteAll.upcomingSessions", {
          count: impact.upcomingSessions,
        })
      : null,
    impact.activeEnrollments > 0
      ? t("academic:deleteAll.activeEnrollments", {
          count: impact.activeEnrollments,
        })
      : null,
  ].filter((line): line is string => line !== null);
  if (lines.length === 0) return null;
  return (
    <div
      role="alert"
      data-testid="delete-all-in-use"
      className="grid grid-cols-[auto_1fr] items-start gap-3 rounded-lg border border-red-200 bg-red-50 px-3.5 py-3 text-red-900"
    >
      <AlertTriangle size={18} aria-hidden="true" className="mt-0.5" />
      <div>
        <strong className="text-[13px]">
          {t("academic:deleteAll.inUseTitle")}
        </strong>
        <ul className="mt-1 list-disc pl-4 text-[13px]">
          {lines.map((line) => (
            <li key={line}>{line}</li>
          ))}
        </ul>
        <p className="mb-0 mt-1.5 text-[12px] leading-5">
          {t("academic:deleteAll.inUseHelp")}
        </p>
      </div>
    </div>
  );
}

function ImpactSummary({ impact }: { impact: AcademicDeletionImpact }) {
  const { t } = useTranslation();
  const kind = deletionKindKey(impact.kind);
  return (
    <div className="grid gap-4">
      <InUseWarning impact={impact} />
      <section aria-labelledby="delete-all-removed">
        <h3
          id="delete-all-removed"
          className="text-[12px] font-bold uppercase tracking-wide text-red-700"
        >
          {t("academic:deleteAll.removedHeading")}
        </h3>
        <ul className="mt-1 divide-y divide-line/60 rounded-xl border border-line bg-surface px-3.5">
          {impact.kind === "Program" ? (
            <CountRow
              label={t("academic:deleteAll.courses")}
              value={impact.courses}
            />
          ) : null}
          {impact.kind !== "Class" ? (
            <CountRow
              label={t("academic:deleteAll.classes")}
              value={impact.classes}
            />
          ) : null}
          <CountRow
            label={t("academic:deleteAll.enrolledStudents")}
            value={impact.enrolledStudents}
          />
          <CountRow
            label={t("academic:deleteAll.sessions")}
            value={impact.sessions}
          />
          <CountRow
            label={t("academic:deleteAll.attendanceRecords")}
            value={impact.attendanceRecords}
          />
          <CountRow
            label={t("academic:deleteAll.assignments")}
            value={impact.assignments}
          />
          <CountRow
            label={t("academic:deleteAll.submissions")}
            value={impact.submissions}
            note={t("academic:deleteAll.submissionsNote", {
              count: impact.submittedStudentWork,
            })}
          />
        </ul>
      </section>

      <section aria-labelledby="delete-all-kept">
        <h3
          id="delete-all-kept"
          className="text-[12px] font-bold uppercase tracking-wide text-ink-subtle"
        >
          {t(`academic:deleteAll.keptHeading.${kind}`)}
        </h3>
        <ul className="mt-1 divide-y divide-line/60 rounded-xl border border-line bg-surface-muted/60 px-3.5">
          <CountRow
            label={t("academic:deleteAll.assessments")}
            value={impact.assessmentsDetached}
          />
          <CountRow
            label={t("academic:deleteAll.questionBanks")}
            value={impact.questionBanksDetached}
          />
          <CountRow
            label={t("academic:deleteAll.materials")}
            value={impact.materialsKept}
          />
        </ul>
        <p className="mt-2 text-[12px] leading-5 text-ink-muted">
          {t("academic:deleteAll.keptHelp")}
        </p>
      </section>
    </div>
  );
}

function DialogContent({
  open,
  kind,
  record,
  onClose,
  onDeleted,
}: DeleteWithContentsDialogProps) {
  const { t } = useTranslation();
  const kindKey = deletionKindKey(kind);
  // Fresh numbers for every opening: a cached preview could hide work added since.
  const impact = useApiResource(
    (signal) => academicDeletionApi.impact(kind, record.id, { signal }),
    [kind, record.id],
  );
  const [typedName, setTypedName] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<ApiError | null>(null);
  const nameMatches = typedName.trim() === record.name.trim();
  const canSubmit =
    !busy && nameMatches && impact.data !== null && !impact.refreshing;

  const submit = async () => {
    if (!canSubmit) return;
    setBusy(true);
    setError(null);
    try {
      onDeleted(
        await academicDeletionApi.deleteWithContents(
          kind,
          record.id,
          typedName.trim(),
        ),
      );
    } catch (caught) {
      setError(normalizeApiError(caught));
      setBusy(false);
    }
  };

  // Codes the server answers with have a tailored message (two name the kind of record); anything else uses the shared mapping.
  const errorText = !error
    ? ""
    : error.code === "ACADEMIC_DELETE_CONFIRMATION_MISMATCH"
      ? t(
          `academic:deleteAll.errors.ACADEMIC_DELETE_CONFIRMATION_MISMATCH.${kindKey}`,
        )
      : error.code === "ACADEMIC_DELETE_EXERCISE_PROCESSING"
        ? t("academic:deleteAll.errors.ACADEMIC_DELETE_EXERCISE_PROCESSING")
        : error.code === "ACADEMIC_DELETE_CHANGED"
          ? t(`academic:deleteAll.errors.ACADEMIC_DELETE_CHANGED.${kindKey}`)
          : getErrorMessage(error);

  return (
    <Modal
      open={open}
      onClose={busy ? undefined : onClose}
      size="md"
      title={t(`academic:deleteAll.title.${kindKey}`)}
      description={t(`academic:deleteAll.intro.${kindKey}`, {
        name: record.name,
      })}
      footer={
        <>
          <Button variant="secondary" disabled={busy} onClick={onClose}>
            {t("academic:actions.cancel")}
          </Button>
          <Button
            variant="danger"
            icon={Trash2}
            disabled={!canSubmit}
            onClick={submit}
          >
            {busy
              ? t("academic:deleteAll.deleting")
              : t("academic:deleteAll.confirm")}
          </Button>
        </>
      }
    >
      {error ? (
        <InlineNotice
          tone="danger"
          title={t(`academic:deleteAll.failed.${kindKey}`)}
        >
          {errorText}
        </InlineNotice>
      ) : null}

      <div className="grid gap-5">
        {impact.error ? (
          <ErrorState error={impact.error} onRetry={impact.reload} />
        ) : impact.data ? (
          <ImpactSummary impact={impact.data} />
        ) : (
          <SkeletonState rows={4} />
        )}

        <Field
          label={t("academic:deleteAll.typeLabel", { name: record.name })}
          hint={t(`academic:deleteAll.typeHint.${kindKey}`)}
        >
          <input
            value={typedName}
            disabled={busy}
            autoComplete="off"
            spellCheck={false}
            onChange={(event) => setTypedName(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === "Enter") void submit();
            }}
          />
        </Field>
      </div>
    </Modal>
  );
}
