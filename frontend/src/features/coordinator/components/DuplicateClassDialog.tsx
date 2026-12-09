import { AcademicNotice } from "@/features/coordinator/utils/academicMessage";
import {
  formatAcademicMessage,
  type AcademicError,
} from "@/features/coordinator/utils/academicMessage";
import { useTranslation } from "@/shared/i18n";
import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { Check, Copy, X } from "lucide-react";
import { toast } from "@/shared/utils/toast";
import { Button, Field, InlineNotice, Modal } from "@/components/ui";
import { classesApi } from "@/features/coordinator/api/classesApi";
import { coursesApi } from "@/features/coordinator/api/coursesApi";
import { coordinatorQueryKeys } from "@/features/coordinator/queryKeys";
import type {
  ClassDetail,
  ClassRecord,
  DuplicateClassResult,
} from "@/features/coordinator/types";
import { normalizeApiError } from "@/shared/api/apiError";
import { pageItems, useApiResource } from "@/shared/hooks/useApiResource";
import Pagination from "@/components/common/Pagination";

type DuplicateSource = ClassRecord | ClassDetail;

interface DuplicateClassDialogProps {
  open: boolean;
  sourceClass: DuplicateSource;
  onClose: () => void;
  onDuplicated: (result: DuplicateClassResult) => void;
}

export default function DuplicateClassDialog(props: DuplicateClassDialogProps) {
  if (!props.open) return null;

  return <DuplicateClassDialogContent key={props.sourceClass.id} {...props} />;
}

function DuplicateClassDialogContent({
  open,
  sourceClass,
  onClose,
  onDuplicated,
}: DuplicateClassDialogProps) {
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const hasStructuredSchedule = Boolean(sourceClass.scheduleSlots?.length);
  const [targetCourseId, setTargetCourseId] = useState(
    String(sourceClass.courseId),
  );
  const [newName, setNewName] = useState(
    `${sourceClass.name} - ${t("academic:duplicate.suffix")}`,
  );
  const [copyWeeklySchedule, setCopyWeeklySchedule] = useState(
    hasStructuredSchedule,
  );
  const [copyAssignments, setCopyAssignments] = useState(true);
  const [copyMaterials, setCopyMaterials] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<AcademicError>(null);
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState("");

  const courses = useApiResource(
    (signal) =>
      coursesApi.list(
        {
          status: "Active",
          pageNumber: page,
          pageSize: 20,
          search: search.trim() || undefined,
        },
        { signal },
      ),
    [page, search],
    {
      queryKey: coordinatorQueryKeys.courses.list([
        "duplicate-class-options",
        page,
        search,
      ]),
    },
  );
  const courseOptions = pageItems(courses.data);
  const target = useApiResource(
    (signal) => coursesApi.get(Number(targetCourseId), { signal }),
    [targetCourseId],
    {
      queryKey: coordinatorQueryKeys.courses.detail(Number(targetCourseId)),
      enabled: Number(targetCourseId) > 0,
    },
  );
  const targetCourseIsAvailable =
    target.data?.status === "Active" &&
    target.data.programStatus !== "Completed" &&
    target.data.programStatus !== "Archived";
  const trimmedName = newName.trim();
  const nameError =
    newName.length > 200 ? t("academic:classDuplicate.nameMax") : "";
  const canSubmit =
    !busy &&
    !courses.loading &&
    !courses.error &&
    !target.loading &&
    !target.error &&
    Boolean(targetCourseId) &&
    targetCourseIsAvailable &&
    Boolean(trimmedName) &&
    !nameError;

  const submit = async () => {
    if (!canSubmit) return;
    setBusy(true);
    setError(null);
    try {
      const result = await classesApi.duplicate(sourceClass.id, {
        targetCourseId: Number(targetCourseId),
        newName: trimmedName,
        copyWeeklySchedule: copyWeeklySchedule && hasStructuredSchedule,
        copyAssignments,
        copyMaterials,
      });
      await Promise.all([
        queryClient.invalidateQueries({
          queryKey: coordinatorQueryKeys.classes.all,
        }),
        queryClient.invalidateQueries({
          queryKey: coordinatorQueryKeys.courses.all,
        }),
        queryClient.invalidateQueries({
          queryKey: coordinatorQueryKeys.programs.all,
        }),
      ]);
      toast.success(
        <AcademicNotice
          message={{
            key:
              result.assignmentsCopiedCount || result.materialsCopiedCount
                ? "classDuplicate.createdContent"
                : "classDuplicate.created",
            values: {
              name: result.createdName,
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
      title={t("academic:classWorkspace.duplicate")}
      description={t("academic:classDuplicate.intro")}
      footer={
        <>
          <Button variant="secondary" disabled={busy} onClick={onClose}>
            {t("academic:actions.cancel")}
          </Button>
          <Button icon={Copy} disabled={!canSubmit} onClick={submit}>
            {busy
              ? t("academic:actions.duplicating")
              : t("academic:classWorkspace.duplicate")}
          </Button>
        </>
      }
    >
      {error ? (
        <InlineNotice
          tone="danger"
          title={t("academic:classDuplicate.errorTitle")}
        >
          {formatAcademicMessage(error)}
        </InlineNotice>
      ) : null}

      {courses.error ? (
        <InlineNotice
          tone="danger"
          title={t("academic:classDuplicate.coursesError")}
        >
          {courses.error.message}
        </InlineNotice>
      ) : null}

      <div className="grid gap-5">
        <Field label={t("academic:classDuplicate.search")}>
          <input
            value={search}
            disabled={busy}
            onChange={(event) => {
              setSearch(event.target.value);
              setPage(1);
            }}
            placeholder={t("academic:classDuplicate.searchPlaceholder")}
          />
        </Field>
        {courses.data && (
          <Pagination
            page={page}
            totalPages={courses.data.totalPages}
            totalCount={courses.data.totalCount}
            pageSize={20}
            onChange={setPage}
            disabled={busy || courses.refreshing}
            hideOnSinglePage
          />
        )}
        {target.error && (
          <InlineNotice
            tone="danger"
            title={t("academic:classDuplicate.destinationUnavailable")}
          >
            {target.error.message}
          </InlineNotice>
        )}
        <Field label={t("academic:classDuplicate.source")}>
          <input value={sourceClass.name} disabled readOnly />
        </Field>

        <Field label={t("academic:classDuplicate.target")} required>
          <select
            value={targetCourseId}
            disabled={busy || courses.loading}
            onChange={(event) => setTargetCourseId(event.target.value)}
          >
            <option value="">
              {courses.loading
                ? t("academic:fields.loadingCourses")
                : t("academic:fields.selectCourse")}
            </option>
            {targetCourseId &&
              !courseOptions.some(
                (course) => course.id === Number(targetCourseId),
              ) && (
                <option value={targetCourseId}>
                  {target.data?.name ??
                    t("academic:fields.courseNumber", { id: targetCourseId })}
                  {t("academic:classDuplicate.selected")}
                </option>
              )}
            {courseOptions.map((course) => (
              <option
                key={course.id}
                value={course.id}
                disabled={
                  course.programStatus === "Completed" ||
                  course.programStatus === "Archived"
                }
              >
                {course.name}
                {course.programName ? ` — ${course.programName}` : ""}
              </option>
            ))}
          </select>
        </Field>

        <Field
          label={t("academic:classDuplicate.name")}
          required
          error={nameError}
        >
          <input
            value={newName}
            maxLength={201}
            onChange={(event) => setNewName(event.target.value)}
          />
        </Field>

        <Field label={t("academic:classDuplicate.reusable")}>
          <div className="grid gap-2">
            <label className="flex min-h-11 items-start gap-3 rounded-xl border border-line bg-surface-muted/60 px-3.5 py-2.5 text-sm text-ink transition-colors hover:border-brand-300">
              <input
                className="mt-0.5 h-4 w-4 accent-brand-600"
                type="checkbox"
                checked={copyWeeklySchedule && hasStructuredSchedule}
                disabled={!hasStructuredSchedule || busy}
                onChange={(event) =>
                  setCopyWeeklySchedule(event.target.checked)
                }
              />
              <span>
                <span className="block font-semibold">
                  {t("academic:classDuplicate.weekly")}
                </span>
                <span className="mt-0.5 block text-xs text-ink-muted">
                  {hasStructuredSchedule
                    ? t("academic:classDuplicate.weeklyHint")
                    : sourceClass.schedulePattern
                      ? t("academic:classDuplicate.legacySchedule")
                      : t("academic:classDuplicate.noWeekly")}
                </span>
              </span>
            </label>
            <label className="flex min-h-11 items-start gap-3 rounded-xl border border-line bg-surface-muted/60 px-3.5 py-2.5 text-sm text-ink transition-colors hover:border-brand-300">
              <input
                className="mt-0.5 h-4 w-4 accent-brand-600"
                type="checkbox"
                checked={copyAssignments}
                disabled={busy}
                onChange={(event) => setCopyAssignments(event.target.checked)}
              />
              <span>
                <span className="block font-semibold">
                  {t("academic:classStudents.assignments")}
                </span>
                <span className="mt-0.5 block text-xs text-ink-muted">
                  {t("academic:classDuplicate.assignmentHint")}
                </span>
              </span>
            </label>
            <label className="flex min-h-11 items-start gap-3 rounded-xl border border-line bg-surface-muted/60 px-3.5 py-2.5 text-sm text-ink transition-colors hover:border-brand-300">
              <input
                className="mt-0.5 h-4 w-4 accent-brand-600"
                type="checkbox"
                checked={copyMaterials}
                disabled={busy}
                onChange={(event) => setCopyMaterials(event.target.checked)}
              />
              <span>
                <span className="block font-semibold">
                  {t("academic:duplicate.materials")}
                </span>
                <span className="mt-0.5 block text-xs text-ink-muted">
                  {t("academic:classDuplicate.materialHint")}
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
              t("academic:classDuplicate.capacity", {
                count: sourceClass.capacity,
              }),
              ...(copyWeeklySchedule && hasStructuredSchedule
                ? [t("academic:classDuplicate.weekly")]
                : []),
              ...(copyAssignments
                ? [t("academic:duplicate.draftAttachments")]
                : []),
              ...(copyMaterials ? [t("academic:duplicate.materials")] : []),
            ]}
          />
          <SummaryList
            icon={X}
            iconClassName="text-ink-subtle"
            title={t("academic:duplicate.excluded")}
            items={[
              t("academic:classDuplicate.mentorPeriod"),
              t("academic:classDuplicate.studentsSessions"),
              ...(!copyAssignments
                ? [t("academic:duplicate.assignments")]
                : []),
              ...(!copyMaterials ? [t("academic:duplicate.materials")] : []),
              t("academic:classDuplicate.submissionsHistory"),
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
