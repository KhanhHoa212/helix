import { useState } from "react";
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
import Pagination from "@/components/common/Pagination";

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
  const [error, setError] = useState<string | null>(null);
  const [coursePage, setCoursePage] = useState(1);
  const [courseSearch, setCourseSearch] = useState("");

  const loadCourses = !isCourseFixed && courseOptions.length === 0;
  const courses = useApiResource(
    (signal) =>
      coursesApi.list(
        {
          status: "Active",
          programId,
          pageNumber: coursePage,
          pageSize: 20,
          search: courseSearch.trim() || undefined,
        },
        { signal },
      ),
    [programId, coursePage, courseSearch],
    {
      queryKey: coordinatorQueryKeys.courses.list([
        "class-editor-options",
        programId,
        coursePage,
        courseSearch,
      ]),
      enabled: loadCourses,
    },
  );

  const effectiveCourseOptions: Array<{ id: number; name: string }> =
    courseOptions.length > 0
      ? courseOptions
      : (courses.data?.items || [])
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
  const periodChanged =
    !classItem ||
    form.startDate !== (classItem.startDate || "") ||
    form.endDate !== (classItem.endDate || "");
  const needsDates =
    !classItem ||
    Boolean(classItem.startDate || classItem.endDate) ||
    periodChanged;
  const periodError =
    needsDates && (!form.startDate || !form.endDate)
      ? "Both start and end dates are required."
      : periodChanged && !selectedCourse.loading && (!parentStart || !parentEnd)
        ? "Set the parent program's start and end dates first."
        : periodChanged &&
            parentStart &&
            parentEnd &&
            (form.startDate < parentStart || form.endDate > parentEnd)
          ? `Class dates must be within ${parentStart} – ${parentEnd}.`
          : null;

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
    (form.courseId ? `Course #${form.courseId}` : "Assigned course");

  // Validations
  const nameError =
    form.name.trim().length > 200
      ? "Class name must not exceed 200 characters."
      : undefined;

  const capacityNum = Number(form.capacity);
  const capacityValid =
    form.capacity.trim() !== "" &&
    Number.isInteger(capacityNum) &&
    capacityNum >= 1 &&
    capacityNum <= 200;
  const capacityError = !capacityValid
    ? "Capacity must be an integer between 1 and 200."
    : undefined;

  const dateError =
    deliveryStarted &&
    (!form.endDate ||
      Boolean(classItem?.endDate && form.endDate < classItem.endDate))
      ? "After teaching starts, the end date can only be kept or extended."
      : form.startDate && form.endDate && form.endDate < form.startDate
        ? "End date must be on or after start date."
        : null;

  const isFormValid =
    form.name.trim().length > 0 &&
    !nameError &&
    capacityValid &&
    !dateError &&
    !periodError &&
    (!periodChanged || (!selectedCourse.loading && !selectedCourse.error)) &&
    Number.isSafeInteger(Number(form.courseId)) &&
    Number(form.courseId) > 0 &&
    (isCourseFixed ||
      (!courses.loading &&
        !courses.error &&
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
      setError(normalizeApiError(submitError).message);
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
            {classItem ? "Edit class" : "Create class"}
          </span>
        </span>
      }
      description={
        classItem
          ? "Update class details, student capacity, delivery dates, and status"
          : "Configure class name, parent course, student capacity, and delivery period"
      }
      footer={
        <div className="flex w-full items-center justify-end gap-2.5 pt-1">
          <Button
            variant="outline"
            disabled={busy}
            onClick={onClose}
            className="h-[38px] rounded-lg border-slate-300 bg-white px-4 text-xs font-semibold text-slate-700 shadow-sm hover:bg-slate-50 hover:text-slate-900"
          >
            Cancel
          </Button>
          <Button
            disabled={busy || !isFormValid}
            onClick={submit}
            className="h-[38px] rounded-lg border border-transparent bg-brand-900 px-5 text-xs font-bold text-white shadow-sm transition-all hover:bg-brand-950 disabled:cursor-not-allowed disabled:border-slate-200 disabled:bg-slate-100 disabled:text-slate-400 disabled:shadow-none"
          >
            {busy ? "Saving…" : classItem ? "Save changes" : "Create class"}
          </Button>
        </div>
      }
    >
      {error && (
        <p
          role="alert"
          className="mb-3.5 rounded-lg border border-red-200 bg-red-50 p-2.5 text-xs font-medium text-red-700"
        >
          {error}
        </p>
      )}

      <fieldset
        disabled={busy}
        className="m-0 min-w-0 [min-inline-size:0] grid grid-cols-2 gap-3.5 border-0 p-0 max-md:grid-cols-1"
      >
        {/* Row 1: Class name (Full width) */}
        <Field
          label="Class name"
          required
          error={nameError}
          className="col-span-2 max-md:col-span-1"
        >
          <input
            placeholder="e.g. ENG101-Morning-A or IELTS Preparation Cohort 1"
            value={form.name}
            maxLength={200}
            required
            onChange={(event) =>
              setForm((current) => ({
                ...current,
                name: event.target.value,
              }))
            }
            className="w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm font-semibold text-slate-900 placeholder:text-slate-400 placeholder:font-normal transition-colors hover:border-slate-400 focus:border-brand-600 focus:outline-none focus:ring-4 focus:ring-brand-100 shadow-sm"
          />
        </Field>

        {/* Row 2: Course (50%) & Capacity (50%) */}
        <Field
          label="Course"
          required
          className="min-w-0"
          hint={
            !isCourseFixed &&
            !courses.loading &&
            !courses.error &&
            form.courseId &&
            !effectiveCourseOptions.some((c) => c.id === Number(form.courseId))
              ? "This course cannot accept new classes. Select an active course."
              : ""
          }
        >
          {isCourseFixed ? (
            <div
              title={`${resolvedCourseName} (Course cannot be changed)`}
              className="flex h-[42px] w-full min-w-0 items-center justify-between gap-2 overflow-hidden rounded-lg border border-slate-200 bg-slate-50/70 px-3.5 text-sm cursor-default hover:bg-slate-100/70 transition-colors"
            >
              <div className="flex min-w-0 flex-1 items-center gap-2">
                <BookOpen size={16} className="shrink-0 text-brand-700" />
                <span className="truncate font-semibold text-slate-800">
                  {resolvedCourseName}
                </span>
              </div>
              <span
                title="This course is locked and cannot be changed"
                className="shrink-0 text-slate-400"
              >
                <Lock size={14} />
              </span>
            </div>
          ) : (
            <div className="relative">
              {loadCourses && (
                <>
                  <input
                    type="search"
                    aria-label="Search course options"
                    value={courseSearch}
                    onChange={(event) => {
                      setCourseSearch(event.target.value);
                      setCoursePage(1);
                    }}
                    placeholder="Search courses…"
                    className="mb-2 w-full"
                  />
                  {courses.data && (
                    <Pagination
                      page={coursePage}
                      totalPages={courses.data.totalPages}
                      totalCount={courses.data.totalCount}
                      pageSize={20}
                      onChange={setCoursePage}
                      disabled={courses.refreshing}
                      hideOnSinglePage
                    />
                  )}
                </>
              )}
              {courses.error && (
                <p role="alert" className="mb-2 text-xs text-red-700">
                  Courses could not be loaded.{" "}
                  <button
                    type="button"
                    onClick={courses.reload}
                    className="underline"
                  >
                    Try again
                  </button>
                </p>
              )}
              <select
                value={form.courseId}
                required
                disabled={courses.loading || Boolean(courses.error)}
                onChange={(event) =>
                  setForm((current) => ({
                    ...current,
                    courseId: event.target.value,
                  }))
                }
                className="w-full appearance-none rounded-lg border border-slate-300 bg-white px-3.5 pr-9 py-2.5 text-sm font-semibold text-slate-900 transition-colors hover:border-slate-400 focus:border-brand-600 focus:outline-none focus:ring-4 focus:ring-brand-100 shadow-sm cursor-pointer"
              >
                <option value="" disabled>
                  {courses.loading
                    ? "Loading courses…"
                    : effectiveCourseOptions.length
                      ? "Select a course"
                      : "No active courses available"}
                </option>
                {form.courseId &&
                  !effectiveCourseOptions.some(
                    (c) => c.id === Number(form.courseId),
                  ) && (
                    <option value={form.courseId}>
                      {selectedCourse.data?.name ?? `Course #${form.courseId}`}{" "}
                      · selected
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
                className="pointer-events-none absolute right-3 bottom-[13px] text-slate-400"
              />
            </div>
          )}
        </Field>

        <Field
          label="Capacity"
          required
          error={capacityError}
          hint="Allowed size: 1 to 200 students"
        >
          <input
            type="number"
            min="1"
            max="200"
            placeholder="30"
            value={form.capacity}
            required
            onChange={(event) =>
              setForm((current) => ({
                ...current,
                capacity: event.target.value,
              }))
            }
            className="w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm font-semibold text-slate-900 placeholder:text-slate-400 placeholder:font-normal transition-colors hover:border-slate-400 focus:border-brand-600 focus:outline-none focus:ring-4 focus:ring-brand-100 shadow-sm"
          />
        </Field>

        {/* Row 3: Start date (50%) & End date (50%) */}
        <Field
          label="Start date"
          required={needsDates}
          error={periodError || selectedCourse.error?.message || undefined}
          hint={
            existingTimetable && !deliveryStarted
              ? "Use Settings → Review and replace timetable to change delivery dates."
              : deliveryStarted
                ? classItem?.startDate
                  ? "Start date is locked after teaching starts."
                  : "Restore the missing start date without excluding existing sessions."
                : undefined
          }
        >
          <input
            type="date"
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
            className="w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-sm font-medium text-slate-900 transition-colors hover:border-slate-400 focus:border-brand-600 focus:outline-none focus:ring-4 focus:ring-brand-100 shadow-sm [&::-webkit-calendar-picker-indicator]:cursor-pointer [&::-webkit-calendar-picker-indicator]:opacity-60 hover:[&::-webkit-calendar-picker-indicator]:opacity-100"
          />
        </Field>

        <Field
          label="End date"
          required={needsDates}
          error={dateError || undefined}
          hint={
            deliveryStarted
              ? "Extend this date if an additional future session is needed. The period cannot be cleared or shortened."
              : undefined
          }
        >
          <input
            type="date"
            disabled={existingTimetable && !deliveryStarted}
            min={
              (deliveryStarted ? classItem?.endDate : form.startDate) ||
              undefined
            }
            aria-invalid={Boolean(dateError)}
            value={form.endDate}
            required={needsDates}
            max={parentEnd || undefined}
            onChange={(event) =>
              setForm((current) => ({
                ...current,
                endDate: event.target.value,
              }))
            }
            className="w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-sm font-medium text-slate-900 transition-colors hover:border-slate-400 focus:border-brand-600 focus:outline-none focus:ring-4 focus:ring-brand-100 shadow-sm [&::-webkit-calendar-picker-indicator]:cursor-pointer [&::-webkit-calendar-picker-indicator]:opacity-60 hover:[&::-webkit-calendar-picker-indicator]:opacity-100"
          />
        </Field>

        {/* Row 4: Mentor (50%) & Status (50%) */}
        {classItem ? (
          <Field
            label="Mentor"
            className="min-w-0"
            hint="Use Class Setup to assign or reassign the mentor."
          >
            <div
              title={`${getMentorName(classItem) || "No mentor assigned"} (Use Class Setup to reassign)`}
              className="flex h-[42px] w-full min-w-0 items-center justify-between gap-2 overflow-hidden rounded-lg border border-slate-200 bg-slate-50/70 px-3.5 text-sm cursor-default hover:bg-slate-100/70 transition-colors"
            >
              <div className="flex min-w-0 flex-1 items-center gap-2">
                <UserCheck size={16} className="shrink-0 text-brand-700" />
                <span className="truncate font-semibold text-slate-800">
                  {getMentorName(classItem) || "No mentor assigned"}
                </span>
              </div>
              <span
                title="Mentor assignment is managed in Class Setup"
                className="shrink-0 text-slate-400"
              >
                <Lock size={14} />
              </span>
            </div>
          </Field>
        ) : (
          <Field label="Mentor">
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
                className="w-full appearance-none rounded-lg border border-slate-300 bg-white px-3.5 pr-9 py-2.5 text-sm font-semibold text-slate-900 transition-colors hover:border-slate-400 focus:border-brand-600 focus:outline-none focus:ring-4 focus:ring-brand-100 shadow-sm cursor-pointer"
              >
                <option value="">
                  {mentors.loading
                    ? "Loading mentors…"
                    : "No mentor assigned (optional)"}
                </option>
                {(mentors.data || []).map((mentor) => (
                  <option key={mentor.id} value={mentor.id}>
                    {mentor.fullName || mentor.name} (
                    {mentor.assignedClassesCount ?? 0} active)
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

        <Field label="Status">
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
                className="w-full appearance-none rounded-lg border border-slate-300 bg-white !pl-9 pr-9 py-2.5 text-sm font-semibold text-slate-900 transition-colors hover:border-slate-400 focus:border-brand-600 focus:outline-none focus:ring-4 focus:ring-brand-100 shadow-sm cursor-pointer"
              >
                {(["Upcoming", "InProgress", "Completed"] as ClassStatus[]).map(
                  (status) => (
                    <option
                      key={status}
                      value={status}
                      disabled={
                        deliveryStarted &&
                        classItem?.status !== "Upcoming" &&
                        status === "Upcoming"
                      }
                    >
                      {status}
                    </option>
                  ),
                )}
              </select>
              <ChevronDown
                size={16}
                className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-slate-400"
              />
            </div>
          ) : (
            <div className="flex h-[42px] w-full items-center justify-between rounded-lg border border-slate-200 bg-slate-50/70 px-3.5 text-sm">
              <div className="flex items-center gap-2">
                <span className="h-2 w-2 rounded-full bg-sky-500" />
                <span className="font-semibold text-slate-700">Upcoming</span>
              </div>
              <span className="text-xs font-medium text-slate-400">
                Initial
              </span>
            </div>
          )}
        </Field>
      </fieldset>
    </Modal>
  );
}
