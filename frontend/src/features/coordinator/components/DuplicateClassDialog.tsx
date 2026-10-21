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
  const queryClient = useQueryClient();
  const hasStructuredSchedule = Boolean(sourceClass.scheduleSlots?.length);
  const [targetCourseId, setTargetCourseId] = useState(
    String(sourceClass.courseId),
  );
  const [newName, setNewName] = useState(`${sourceClass.name} - Copy`);
  const [copyWeeklySchedule, setCopyWeeklySchedule] = useState(
    hasStructuredSchedule,
  );
  const [copyAssignments, setCopyAssignments] = useState(true);
  const [copyMaterials, setCopyMaterials] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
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
    newName.length > 200 ? "Class name cannot exceed 200 characters." : "";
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
    setError("");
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
      const copiedContent = [
        result.assignmentsCopiedCount
          ? `${result.assignmentsCopiedCount} assignment(s)`
          : null,
        result.materialsCopiedCount
          ? `${result.materialsCopiedCount} material(s)`
          : null,
      ].filter(Boolean);
      toast.success(
        copiedContent.length
          ? `Class “${result.createdName}” was created with ${copiedContent.join(" and ")}.`
          : `Class “${result.createdName}” was created.`,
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
      title="Duplicate class"
      description="Reuse safe class configuration, then finish delivery setup in the new workspace."
      footer={
        <>
          <Button variant="secondary" disabled={busy} onClick={onClose}>
            Cancel
          </Button>
          <Button icon={Copy} disabled={!canSubmit} onClick={submit}>
            {busy ? "Duplicating…" : "Duplicate class"}
          </Button>
        </>
      }
    >
      {error ? (
        <InlineNotice tone="danger" title="Class could not be duplicated">
          {error}
        </InlineNotice>
      ) : null}

      {courses.error ? (
        <InlineNotice tone="danger" title="Courses could not be loaded">
          {courses.error.message}
        </InlineNotice>
      ) : null}

      <div className="grid gap-5">
        <Field label="Search destination courses">
          <input
            value={search}
            disabled={busy}
            onChange={(event) => {
              setSearch(event.target.value);
              setPage(1);
            }}
            placeholder="Search courses…"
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
          <InlineNotice tone="danger" title="Destination unavailable">
            {target.error.message}
          </InlineNotice>
        )}
        <Field label="Source class">
          <input value={sourceClass.name} disabled readOnly />
        </Field>

        <Field label="Target course" required>
          <select
            value={targetCourseId}
            disabled={busy || courses.loading}
            onChange={(event) => setTargetCourseId(event.target.value)}
          >
            <option value="">
              {courses.loading ? "Loading courses…" : "Select a course"}
            </option>
            {targetCourseId &&
              !courseOptions.some(
                (course) => course.id === Number(targetCourseId),
              ) && (
                <option value={targetCourseId}>
                  {target.data?.name ?? `Course #${targetCourseId}`} · selected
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

        <Field label="New class name" required error={nameError}>
          <input
            value={newName}
            maxLength={201}
            onChange={(event) => setNewName(event.target.value)}
          />
        </Field>

        <Field label="Reusable content">
          <div className="grid gap-2">
            <label className="flex min-h-11 items-start gap-3 rounded-sm border border-line bg-surface-muted px-3 py-2.5 text-sm text-ink">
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
                <span className="block font-semibold">Weekly schedule</span>
                <span className="mt-0.5 block text-xs text-ink-muted">
                  {hasStructuredSchedule
                    ? "Copies recurring slots without creating dated sessions."
                    : sourceClass.schedulePattern
                      ? "Legacy schedule text cannot be copied safely. Configure structured slots in the new class."
                      : "The source class has no weekly schedule."}
                </span>
              </span>
            </label>
            <label className="flex min-h-11 items-start gap-3 rounded-sm border border-line bg-surface-muted px-3 py-2.5 text-sm text-ink">
              <input
                className="mt-0.5 h-4 w-4 accent-brand-600"
                type="checkbox"
                checked={copyAssignments}
                disabled={busy}
                onChange={(event) => setCopyAssignments(event.target.checked)}
              />
              <span>
                <span className="block font-semibold">Assignments</span>
                <span className="mt-0.5 block text-xs text-ink-muted">
                  Copies assignment content and attachments as drafts. Review
                  deadlines before publishing.
                </span>
              </span>
            </label>
            <label className="flex min-h-11 items-start gap-3 rounded-sm border border-line bg-surface-muted px-3 py-2.5 text-sm text-ink">
              <input
                className="mt-0.5 h-4 w-4 accent-brand-600"
                type="checkbox"
                checked={copyMaterials}
                disabled={busy}
                onChange={(event) => setCopyMaterials(event.target.checked)}
              />
              <span>
                <span className="block font-semibold">Learning materials</span>
                <span className="mt-0.5 block text-xs text-ink-muted">
                  Copies links and creates independent copies of stored files.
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
              `Capacity (${sourceClass.capacity})`,
              ...(copyWeeklySchedule && hasStructuredSchedule
                ? ["Weekly schedule"]
                : []),
              ...(copyAssignments ? ["Assignment drafts and attachments"] : []),
              ...(copyMaterials ? ["Learning materials"] : []),
            ]}
          />
          <SummaryList
            icon={X}
            iconClassName="text-ink-subtle"
            title="Not copied"
            items={[
              "Mentor and delivery period",
              "Students and sessions",
              ...(!copyAssignments ? ["Assignments"] : []),
              ...(!copyMaterials ? ["Learning materials"] : []),
              "Submissions, grades and history",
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
