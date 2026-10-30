import { formatDate } from "@/shared/utils/date";
import { academicStatus } from "@/features/coordinator/utils/academicMessage";
import { getErrorMessage } from "@/shared/i18n/errorMessages";
import type { ApiError } from "@/shared/api/apiError";
import { useTranslation } from "@/shared/i18n";
import { useId, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { BookOpen, ChevronDown, Lock, UserCheck, Users } from "lucide-react";
import { Button, Field, Modal } from "@/components/ui";
import { coursesApi } from "@/features/coordinator/api/coursesApi";
import { classesApi } from "@/features/coordinator/api/classesApi";
import {
  coordinatorQueryKeys,
  invalidateAcademicOperations,
} from "@/features/coordinator/queryKeys";
import type {
  ClassDetail,
  ClassInput,
  ClassRecord,
  ClassScheduleSlot,
  ClassStatus,
} from "@/features/coordinator/types";
import { normalizeApiError } from "@/shared/api/apiError";
import { useApiResource } from "@/shared/hooks/useApiResource";
import { cn } from "@/shared/utils/cn";
import { getClassEditorPeriodState } from "@/features/coordinator/utils/classEditorPeriod";

type ClassEditorSource = ClassRecord | ClassDetail;

interface ClassEditorDialogProps {
  open: boolean;
  classItem?: ClassEditorSource | null;
  courseId?: number;
  courseName?: string;
  initialCourseId?: number;
  programId?: number;
  courseOptions?: Array<{ id: number; name: string }>;
  onClose: () => void;
  onSaved?: (classItem: ClassRecord) => void;
}

interface ClassFormState {
  courseId: string;
  name: string;
  capacity: string;
  startDate: string;
  endDate: string;
  schedulePattern: string;
  scheduleSlots: ClassScheduleSlot[];
  mentorId: string;
  status: ClassStatus;
}

const blankClass: ClassFormState = {
  courseId: "",
  name: "",
  capacity: "30",
  startDate: "",
  endDate: "",
  schedulePattern: "",
  scheduleSlots: [],
  mentorId: "",
  status: "Upcoming",
};

function getMentorId(classItem: ClassEditorSource): number | null {
  return (
    (classItem as ClassRecord).mentorId ??
    (classItem as ClassDetail).mentor?.id ??
    null
  );
}

function getMentorName(classItem: ClassEditorSource): string | null {
  return (
    (classItem as ClassRecord).mentorName ??
    (classItem as ClassDetail).mentor?.fullName ??
    null
  );
}

export default function ClassEditorDialog(props: ClassEditorDialogProps) {
  if (!props.open) return null;
  return (
    <ClassEditorDialogContent
      key={
        props.classItem?.id ??
        `new-class-${props.courseId ?? props.initialCourseId ?? "any"}`
      }
      {...props}
    />
  );
}

function ClassEditorDialogContent({
  open,
  classItem,
  courseId,
  courseName,
  initialCourseId,
  programId,
  courseOptions = [],
  onClose,
  onSaved,
}: ClassEditorDialogProps) {
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const isCourseFixed = Boolean(courseId || classItem);
  const deliveryStarted = Boolean(
    classItem &&
      (classItem.status === "InProgress" ||
        classItem.status === "Completed" ||
        ("hasDeliveryStarted" in classItem && classItem.hasDeliveryStarted)),
  );
  const existingTimetable = Boolean(
    classItem &&
      ("nonCancelledSessionsCount" in classItem
        ? classItem.nonCancelledSessionsCount > 0
        : classItem.sessionsCount > 0),
  );

  const [form, setForm] = useState<ClassFormState>(() =>
    classItem
      ? {
          courseId: String(classItem.courseId),
          name: classItem.name,
          capacity: String(classItem.capacity),
          startDate: classItem.startDate || "",
          endDate: classItem.endDate || "",
          schedulePattern: classItem.schedulePattern || "",
          scheduleSlots: classItem.scheduleSlots || [],
          mentorId: String(getMentorId(classItem) || ""),
          status: classItem.status,
        }
      : {
          ...blankClass,
          courseId: String(courseId || initialCourseId || ""),
        },
  );
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<ApiError | null>(null);
  const dateErrorId = useId();
  const dateHintId = useId();
  const courseErrorId = useId();
  const courseDetailErrorId = useId();

  const loadCourses = !isCourseFixed && courseOptions.length === 0;
  const courses = useApiResource(
    async (signal) => {
      const first = await coursesApi.list(
        {
          status: "Active",
          programId,
          pageNumber: 1,
          pageSize: 100,
        },
        { signal },
      );
      const items = [...(first.items || [])];
      for (let p = 2; p <= first.totalPages; p++) {
        signal.throwIfAborted();
        const next = await coursesApi.list(
          {
            status: "Active",
            programId,
            pageNumber: p,
            pageSize: 100,
          },
          { signal },
        );
        items.push(...(next.items || []));
      }
      return items;
    },
    [programId],
    {
      queryKey: coordinatorQueryKeys.courses.list([
        "class-editor-options-all",
        programId,
      ]),
      enabled: loadCourses,
    },
  );
  const coursesLoading = loadCourses && courses.loading;
  const coursesError = loadCourses ? courses.error : null;

  const effectiveCourseOptions: Array<{ id: number; name: string }> =
    courseOptions.length > 0
      ? courseOptions
      : (courses.data || [])
          .filter(
            (c) =>
              c.programStatus !== "Completed" && c.programStatus !== "Archived",
          )
          .map((c) => ({
            id: c.id,
            name: `${c.name} · ${c.programName}`,
          }));

  const selectedCourse = useApiResource(
    (signal) => coursesApi.get(Number(form.courseId), { signal }),
    [form.courseId],
    {
      queryKey: coordinatorQueryKeys.courses.detail(Number(form.courseId)),
      enabled: Number(form.courseId) > 0,
    },
  );
  const parentStart = selectedCourse.data?.programStartDate;
  const parentEnd = selectedCourse.data?.programEndDate;
  const {
    periodChanged,
    needsDates,
    hasBothDates,
    dateRangeError,
    dateRangeHint,
  } = getClassEditorPeriodState({
    existing: classItem,
    startDate: form.startDate,
    endDate: form.endDate,
    deliveryStarted,
    existingTimetable,
    messages: {
      endLocked: t("academic:classes.endLocked"),
      order: t("academic:period.order"),
      parentDates: t("academic:classes.parentDates"),
      both: t("academic:period.both"),
      withinDates: (start, end) =>
        t("academic:classes.withinDates", {
          start: formatDate(start),
          end: formatDate(end),
        }),
      replaceTimetable: t("academic:classes.replaceTimetable"),
      missingBoth: t("academic:classes.missingBoth"),
      missingStart: t("academic:classes.missingStart"),
      missingEnd: t("academic:classes.missingEnd"),
      startedHint: t("academic:classes.startedHint"),
    },
    parentPeriod:
      selectedCourse.data && !selectedCourse.error
        ? { startDate: parentStart, endDate: parentEnd }
        : null,
  });
  const dateDescribedBy =
    [
      dateRangeError ? dateErrorId : undefined,
      dateRangeHint ? dateHintId : undefined,
      selectedCourse.error ? courseDetailErrorId : undefined,
    ]
      .filter(Boolean)
      .join(" ") || undefined;

  const mentors = useApiResource(
    (signal) => classesApi.availableMentors({}, { signal }),
    [],
    {
      queryKey: coordinatorQueryKeys.classes.mentors(),
      enabled: open && !classItem,
    },
  );

  const resolvedCourseName =
    courseName ||
    (classItem as ClassRecord | ClassDetail)?.courseName ||
    effectiveCourseOptions.find((c) => String(c.id) === String(form.courseId))
      ?.name ||
    (form.courseId
      ? t("academic:fields.courseNumber", { id: form.courseId })
      : t("academic:fields.assignedCourse"));

  // Validations
  const nameError =
    form.name.trim().length > 200 ? t("academic:classes.nameMax") : undefined;

  const capacityNum = Number(form.capacity);
  const capacityValid =
    form.capacity.trim() !== "" &&
    Number.isInteger(capacityNum) &&
    capacityNum >= 1 &&
    capacityNum <= 200;
  const capacityError = !capacityValid
    ? t("academic:classes.capacityError")
    : undefined;

  const isFormValid =
    form.name.trim().length > 0 &&
    !nameError &&
    capacityValid &&
    (!needsDates || hasBothDates) &&
    !dateRangeError &&
    (!periodChanged || (!selectedCourse.loading && !selectedCourse.error)) &&
    Number.isSafeInteger(Number(form.courseId)) &&
    Number(form.courseId) > 0 &&
    (isCourseFixed ||
      (!coursesLoading &&
        !coursesError &&
        selectedCourse.data?.status === "Active" &&
        selectedCourse.data.programStatus !== "Completed" &&
        selectedCourse.data.programStatus !== "Archived")) &&
    (!classItem && Boolean(form.mentorId)
      ? !mentors.loading && !mentors.error
      : true);

  const submit = async () => {
    if (busy || !isFormValid) return;
    setBusy(true);
    setError(null);
    try {
      const input: ClassInput = {
        courseId: Number(form.courseId),
        name: form.name.trim(),
        capacity: capacityNum,
        startDate: form.startDate || null,
        endDate: form.endDate || null,
        schedulePattern: form.schedulePattern || null,
        scheduleSlots: form.scheduleSlots.length ? form.scheduleSlots : null,
        mentorId: form.mentorId ? Number(form.mentorId) : null,
        status: form.status,
      };
      const saved = classItem
        ? await classesApi.update(classItem.id, input)
        : await classesApi.create(input);
      await invalidateAcademicOperations(queryClient);
      onSaved?.(saved);
      onClose();
    } catch (submitError) {
      setError(normalizeApiError(submitError));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={busy ? undefined : onClose}
      title={
        <span className="flex items-center gap-3">
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-brand-200/90 bg-brand-50 text-brand-800 shadow-sm">
            <Users size={20} />
          </span>
          <span className="block text-[17px] font-extrabold tracking-tight text-brand-950">
            {classItem
              ? t("academic:classes.edit")
              : t("academic:classes.create")}
          </span>
        </span>
      }
      description={
        classItem
          ? t("academic:classes.editIntro")
          : t("academic:classes.createIntro")
      }
      footer={
        <div className="flex w-full items-center justify-end gap-2.5 pt-1">
          <Button
            variant="outline"
            disabled={busy}
            onClick={onClose}
            className="h-[38px] rounded-lg border-slate-300 bg-white px-4 text-xs font-semibold text-slate-700 shadow-sm hover:bg-slate-50 hover:text-slate-900"
          >
            {t("academic:actions.cancel")}
          </Button>
          <Button
            disabled={busy || !isFormValid}
            onClick={submit}
            className="h-[38px] rounded-lg border border-transparent bg-brand-900 px-5 text-xs font-bold text-white shadow-sm transition-all hover:bg-brand-950 disabled:cursor-not-allowed disabled:border-slate-200 disabled:bg-slate-100 disabled:text-slate-400 disabled:shadow-none"
          >
            {busy
              ? t("academic:actions.saving")
              : classItem
                ? t("academic:actions.saveChanges")
                : t("academic:classes.create")}
          </Button>
        </div>
      }
    >
      {error && (
        <p
          role="alert"
          className="mb-3.5 rounded-lg border border-red-200 bg-red-50 p-2.5 text-xs font-medium text-red-700"
        >
          {getErrorMessage(error)}
        </p>
      )}

      <fieldset
        disabled={busy}
        className="m-0 min-w-0 [min-inline-size:0] flex flex-col gap-4 border-0 p-0"
      >
        {/* Row 1: Class name (Full width) */}
        <Field label={t("academic:classes.name")} required error={nameError}>
          <input
            placeholder={t("academic:classes.nameExample")}
            value={form.name}
            maxLength={200}
            required
            onChange={(event) =>
              setForm((current) => ({
                ...current,
                name: event.target.value,
              }))
            }
            className="h-[42px] min-h-[42px] w-full rounded-lg border border-slate-300 bg-white px-3.5 text-sm font-semibold text-slate-900 placeholder:text-slate-400 placeholder:font-normal transition-colors hover:border-slate-400 focus:border-brand-600 focus:outline-none focus:ring-4 focus:ring-brand-100 shadow-sm"
          />
        </Field>

        {/* Row 2: Course & Capacity */}
        <div className="grid grid-cols-2 gap-3.5 max-md:grid-cols-1">
          <Field
            label={t("academic:fields.course")}
            required
            className="min-w-0"
            hint={
              !isCourseFixed &&
              !coursesLoading &&
              !coursesError &&
              form.courseId &&
              !effectiveCourseOptions.some(
                (c) => c.id === Number(form.courseId),
              )
                ? t("academic:classes.courseClosed")
                : ""
            }
          >
            {isCourseFixed ? (
              <div
                title={t("academic:fields.courseReadonly", {
                  name: resolvedCourseName,
                })}
                className="flex h-[42px] min-h-[42px] w-full min-w-0 items-center justify-between gap-2 overflow-hidden rounded-lg border border-slate-200 bg-slate-50/70 px-3.5 text-sm cursor-default hover:bg-slate-100/70 transition-colors"
              >
                <div className="flex min-w-0 flex-1 items-center gap-2">
                  <BookOpen size={16} className="shrink-0 text-brand-700" />
                  <span className="truncate font-semibold text-slate-800">
                    {resolvedCourseName}
                  </span>
                </div>
                <span
                  title={t("academic:classes.courseLocked")}
                  className="shrink-0 text-slate-400"
                >
                  <Lock size={14} />
                </span>
              </div>
            ) : (
              <div className="relative">
                <select
                  value={form.courseId}
                  required
                  disabled={coursesLoading || Boolean(coursesError)}
                  aria-describedby={coursesError ? courseErrorId : undefined}
                  onChange={(event) =>
                    setForm((current) => ({
                      ...current,
                      courseId: event.target.value,
                    }))
                  }
                  className="h-[42px] min-h-[42px] w-full appearance-none rounded-lg border border-slate-300 bg-white px-3.5 pr-9 text-sm font-semibold text-slate-900 transition-colors hover:border-slate-400 focus:border-brand-600 focus:outline-none focus:ring-4 focus:ring-brand-100 shadow-sm cursor-pointer disabled:bg-slate-100 disabled:text-slate-400"
                >
                  <option value="" disabled>
                    {coursesLoading
                      ? t("academic:fields.loadingCourses")
                      : coursesError
                        ? t("academic:fields.coursesError")
                        : effectiveCourseOptions.length
                          ? t("academic:fields.selectCourse")
                          : t("academic:fields.noActiveCourses")}
                  </option>
                  {form.courseId &&
                    !effectiveCourseOptions.some(
                      (c) => c.id === Number(form.courseId),
                    ) && (
                      <option value={form.courseId} disabled>
                        {selectedCourse.data?.name ??
                          t("academic:fields.courseNumber", {
                            id: form.courseId,
                          })}{" "}
                        {t("academic:fields.unavailableDot")}
                      </option>
                    )}
                  {effectiveCourseOptions.map((course) => (
                    <option key={course.id} value={course.id}>
                      {course.name}
                    </option>
                  ))}
                </select>
                <ChevronDown
                  size={16}
                  className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-slate-400"
                />
              </div>
            )}
          </Field>

          <Field
            label={t("academic:fields.capacity")}
            labelSuffix={t("academic:classes.capacityRange")}
            required
            error={capacityError}
          >
            <input
              type="number"
              min="1"
              max="200"
              placeholder="30"
              value={form.capacity}
              required
              aria-invalid={Boolean(capacityError)}
              onChange={(event) =>
                setForm((current) => ({
                  ...current,
                  capacity: event.target.value,
                }))
              }
              className="h-[42px] min-h-[42px] w-full rounded-lg border border-slate-300 bg-white px-3.5 text-sm font-semibold text-slate-900 placeholder:text-slate-400 placeholder:font-normal transition-colors hover:border-slate-400 focus:border-brand-600 focus:outline-none focus:ring-4 focus:ring-brand-100 shadow-sm"
            />
          </Field>
        </div>

        {coursesError && (
          <p id={courseErrorId} role="alert" className="text-xs text-red-700">
            {t("academic:classes.coursesError")}{" "}
            <button
              type="button"
              onClick={courses.reload}
              className="underline"
            >
              {t("academic:actions.retry")}
            </button>
          </p>
        )}
        {Number(form.courseId) > 0 && selectedCourse.loading && (
          <p role="status" className="text-xs text-ink-subtle">
            {t("academic:classes.loadingSettings")}
          </p>
        )}
        {selectedCourse.error && (
          <p
            id={courseDetailErrorId}
            role="alert"
            className="text-xs text-red-700"
          >
            {t("academic:classes.settingsError")}{" "}
            <button
              type="button"
              onClick={selectedCourse.reload}
              className="underline"
            >
              {t("academic:actions.retry")}
            </button>
          </p>
        )}

        {/* Row 3: Dates (Start & End) */}
        <div className="space-y-1.5">
          <div className="grid grid-cols-2 gap-3.5 max-md:grid-cols-1">
            <Field label={t("academic:fields.start")} required={needsDates}>
              <input
                type="date"
                aria-describedby={dateDescribedBy}
                aria-invalid={Boolean(dateRangeError)}
                disabled={
                  deliveryStarted
                    ? Boolean(classItem?.startDate)
                    : existingTimetable
                }
                value={form.startDate}
                required={needsDates}
                min={parentStart || undefined}
                max={parentEnd || undefined}
                onChange={(event) =>
                  setForm((current) => ({
                    ...current,
                    startDate: event.target.value,
                  }))
                }
                className="h-[42px] min-h-[42px] w-full rounded-lg border border-slate-300 bg-white px-3.5 text-sm font-medium text-slate-900 transition-colors hover:border-slate-400 focus:border-brand-600 focus:outline-none focus:ring-4 focus:ring-brand-100 shadow-sm disabled:bg-slate-100 disabled:text-slate-400 [&::-webkit-calendar-picker-indicator]:cursor-pointer [&::-webkit-calendar-picker-indicator]:opacity-60 hover:[&::-webkit-calendar-picker-indicator]:opacity-100"
              />
            </Field>

            <Field label={t("academic:fields.end")} required={needsDates}>
              <input
                type="date"
                aria-describedby={dateDescribedBy}
                disabled={existingTimetable && !deliveryStarted}
                min={
                  (deliveryStarted ? classItem?.endDate : form.startDate) ||
                  undefined
                }
                aria-invalid={Boolean(dateRangeError)}
                value={form.endDate}
                required={needsDates}
                max={parentEnd || undefined}
                onChange={(event) =>
                  setForm((current) => ({
                    ...current,
                    endDate: event.target.value,
                  }))
                }
                className="h-[42px] min-h-[42px] w-full rounded-lg border border-slate-300 bg-white px-3.5 text-sm font-medium text-slate-900 transition-colors hover:border-slate-400 focus:border-brand-600 focus:outline-none focus:ring-4 focus:ring-brand-100 shadow-sm disabled:bg-slate-100 disabled:text-slate-400 [&::-webkit-calendar-picker-indicator]:cursor-pointer [&::-webkit-calendar-picker-indicator]:opacity-60 hover:[&::-webkit-calendar-picker-indicator]:opacity-100"
              />
            </Field>
          </div>

          {dateRangeError && (
            <p
              id={dateErrorId}
              role="alert"
              className="text-[12px] leading-[1.45] text-red-600 font-medium"
            >
              {dateRangeError}
            </p>
          )}
          {dateRangeHint && (
            <p
              id={dateHintId}
              className="text-[12px] leading-[1.45] text-slate-500"
            >
              {dateRangeHint}
            </p>
          )}
        </div>

        {/* Row 4: Mentor & Status */}
        <div className="grid grid-cols-2 gap-3.5 max-md:grid-cols-1">
          {classItem ? (
            <Field
              label={t("academic:fields.mentor")}
              labelSuffix={
                deliveryStarted
                  ? t("academic:classes.locked")
                  : t("academic:classes.settings")
              }
              className="min-w-0"
            >
              <div
                title={`${getMentorName(classItem) || t("academic:classes.noMentor")} (${deliveryStarted ? t("academic:classes.mentorLockedHint") : t("academic:classes.mentorSetupHint")})`}
                className="flex h-[42px] min-h-[42px] w-full min-w-0 items-center justify-between gap-2 overflow-hidden rounded-lg border border-slate-200 bg-slate-50/70 px-3.5 text-sm cursor-default hover:bg-slate-100/70 transition-colors"
              >
                <div className="flex min-w-0 flex-1 items-center gap-2">
                  <UserCheck size={16} className="shrink-0 text-brand-700" />
                  <span className="truncate font-semibold text-slate-800">
                    {getMentorName(classItem) || t("academic:classes.noMentor")}
                  </span>
                </div>
                <span
                  title={
                    deliveryStarted
                      ? t("academic:classes.mentorLocked")
                      : t("academic:classes.mentorSettings")
                  }
                  className="shrink-0 text-slate-400"
                >
                  <Lock size={14} />
                </span>
              </div>
            </Field>
          ) : (
            <Field label={t("academic:fields.mentor")}>
              <div className="relative">
                <select
                  value={form.mentorId}
                  disabled={mentors.loading || Boolean(mentors.error)}
                  onChange={(event) =>
                    setForm((current) => ({
                      ...current,
                      mentorId: event.target.value,
                    }))
                  }
                  className="h-[42px] min-h-[42px] w-full appearance-none rounded-lg border border-slate-300 bg-white px-3.5 pr-9 text-sm font-semibold text-slate-900 transition-colors hover:border-slate-400 focus:border-brand-600 focus:outline-none focus:ring-4 focus:ring-brand-100 shadow-sm cursor-pointer disabled:bg-slate-100 disabled:text-slate-400"
                >
                  <option value="">
                    {mentors.loading
                      ? t("academic:classes.loadingMentors")
                      : t("academic:classes.noMentorOptional")}
                  </option>
                  {(mentors.data || []).map((mentor) => (
                    <option key={mentor.id} value={mentor.id}>
                      {t("academic:classes.mentorOption", {
                        name: mentor.fullName || mentor.name,
                        count: mentor.assignedClassesCount ?? 0,
                      })}
                    </option>
                  ))}
                </select>
                <ChevronDown
                  size={16}
                  className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-slate-400"
                />
              </div>
            </Field>
          )}

          <Field label={t("academic:fields.status")}>
            {classItem ? (
              <div className="relative">
                <span
                  className={cn(
                    "pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 h-2 w-2 rounded-full",
                    form.status === "InProgress"
                      ? "bg-emerald-500"
                      : form.status === "Completed"
                        ? "bg-purple-500"
                        : "bg-sky-500",
                  )}
                />
                <select
                  value={form.status}
                  onChange={(event) =>
                    setForm((current) => ({
                      ...current,
                      status: event.target.value as ClassStatus,
                    }))
                  }
                  className="h-[42px] min-h-[42px] w-full appearance-none rounded-lg border border-slate-300 bg-white !pl-9 pr-9 text-sm font-semibold text-slate-900 transition-colors hover:border-slate-400 focus:border-brand-600 focus:outline-none focus:ring-4 focus:ring-brand-100 shadow-sm cursor-pointer"
                >
                  {(
                    ["Upcoming", "InProgress", "Completed"] as ClassStatus[]
                  ).map((status) => (
                    <option
                      key={status}
                      value={status}
                      disabled={
                        deliveryStarted &&
                        classItem?.status !== "Upcoming" &&
                        status === "Upcoming"
                      }
                    >
                      {academicStatus(status)}
                    </option>
                  ))}
                </select>
                <ChevronDown
                  size={16}
                  className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-slate-400"
                />
              </div>
            ) : (
              <div className="flex h-[42px] min-h-[42px] w-full items-center justify-between rounded-lg border border-slate-200 bg-slate-50/70 px-3.5 text-sm">
                <div className="flex items-center gap-2">
                  <span className="h-2 w-2 rounded-full bg-sky-500" />
                  <span className="font-semibold text-slate-700">
                    {t("academic:status.Upcoming")}
                  </span>
                </div>
                <span className="text-xs font-medium text-slate-400">
                  {t("academic:actions.initial")}
                </span>
              </div>
            )}
          </Field>
        </div>
      </fieldset>
    </Modal>
  );
}
