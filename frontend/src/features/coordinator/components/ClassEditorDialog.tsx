import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { Button, Field, Modal } from "@/components/ui";
import { ErrorState } from "@/components/common/AsyncStates";
import Pagination from "@/components/common/Pagination";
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
      key={props.classItem?.id ?? `new-class-${props.courseId}`}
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
  const [courseSearch, setCourseSearch] = useState("");
  const [coursePage, setCoursePage] = useState(1);
  const [selectedCourseName, setSelectedCourseName] = useState("");
  const loadCourses = !courseId && !classItem && courseOptions.length === 0;
  const courses = useApiResource(
    (signal) =>
      coursesApi.list(
        {
          status: "Active",
          programId,
          search: courseSearch || undefined,
          pageNumber: coursePage,
          pageSize: 20,
        },
        { signal },
      ),
    [programId, courseSearch, coursePage],
    {
      queryKey: coordinatorQueryKeys.courses.list([
        "class-editor",
        programId,
        courseSearch,
        coursePage,
      ]),
      enabled: loadCourses,
    },
  );
  const options = loadCourses
    ? (courses.data?.items || [])
        .filter(
          (course) =>
            course.programStatus !== "Completed" &&
            course.programStatus !== "Archived",
        )
        .map((course) => ({
          id: course.id,
          name: `${course.name} · ${course.programName}`,
        }))
    : courseOptions;
  const mentors = useApiResource(
    (signal) => classesApi.availableMentors({}, { signal }),
    [],
    {
      queryKey: coordinatorQueryKeys.classes.mentors(),
      enabled: open && !classItem,
    },
  );

  const capacity = Number(form.capacity);
  const capacityValid =
    Number.isInteger(capacity) && capacity >= 1 && capacity <= 200;

  const submit = async () => {
    if (busy || !form.courseId || !form.name.trim() || !capacityValid) return;
    setBusy(true);
    setError(null);
    try {
      const input: ClassInput = {
        courseId: Number(form.courseId),
        name: form.name,
        capacity,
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
    <>
      <Modal
        open={open}
        onClose={busy ? undefined : onClose}
        size="lg"
        title={classItem ? "Edit class" : "Create class"}
        footer={
          <>
            <Button variant="secondary" disabled={busy} onClick={onClose}>
              Cancel
            </Button>
            <Button
              disabled={
                busy ||
                !form.courseId ||
                !form.name.trim() ||
                !capacityValid ||
                (!classItem &&
                  Boolean(form.mentorId) &&
                  (mentors.loading || Boolean(mentors.error)))
              }
              onClick={submit}
            >
              {busy ? "Saving…" : "Save class"}
            </Button>
          </>
        }
      >
        {error && (
          <p
            role="alert"
            className="mb-4 rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700"
          >
            {error}
          </p>
        )}
        <div className="grid grid-cols-2 gap-[19px] max-md:grid-cols-1">
          <Field label="Course" required>
            {courseId ? (
              <input
                value={courseName || `Course ${courseId}`}
                disabled
                readOnly
              />
            ) : (
              <>
                {loadCourses && (
                  <input
                    aria-label="Search target courses"
                    placeholder="Find a course…"
                    value={courseSearch}
                    onChange={(event) => {
                      setCourseSearch(event.target.value);
                      setCoursePage(1);
                    }}
                  />
                )}
                <select
                  value={form.courseId}
                  disabled={
                    Boolean(classItem) || (loadCourses && courses.loading)
                  }
                  onChange={(event) => {
                    setSelectedCourseName(
                      event.target.selectedOptions[0]?.textContent || "",
                    );
                    setForm((current) => ({
                      ...current,
                      courseId: event.target.value,
                    }));
                  }}
                >
                  <option value="">Select a course</option>
                  {form.courseId &&
                    !options.some(
                      (course) => String(course.id) === form.courseId,
                    ) && (
                      <option value={form.courseId}>
                        {selectedCourseName || `Course ${form.courseId}`}
                      </option>
                    )}
                  {options.map((course) => (
                    <option key={course.id} value={course.id}>
                      {course.name}
                    </option>
                  ))}
                </select>
                {loadCourses && courses.error && (
                  <ErrorState error={courses.error} onRetry={courses.reload} />
                )}
                {loadCourses &&
                  !courses.loading &&
                  !courses.error &&
                  options.length === 0 && (
                    <p className="text-sm text-ink-muted">
                      No active courses found. Create or restore a course first.
                    </p>
                  )}
                {loadCourses && courses.data && (
                  <Pagination
                    page={coursePage}
                    totalPages={courses.data.totalPages}
                    pageSize={20}
                    onChange={setCoursePage}
                    hideOnSinglePage
                    disabled={courses.refreshing}
                  />
                )}
              </>
            )}
          </Field>
          <Field label="Class name" required>
            <input
              value={form.name}
              onChange={(event) =>
                setForm((current) => ({
                  ...current,
                  name: event.target.value,
                }))
              }
            />
          </Field>
          {classItem ? (
            <Field
              label="Mentor"
              hint="Use Class Setup to assign or reassign the mentor."
            >
              <input
                value={getMentorName(classItem) || "Not assigned"}
                disabled
                readOnly
              />
            </Field>
          ) : (
            <Field label="Mentor">
              <select
                value={form.mentorId}
                disabled={mentors.loading || Boolean(mentors.error)}
                onChange={(event) =>
                  setForm((current) => ({
                    ...current,
                    mentorId: event.target.value,
                  }))
                }
              >
                <option value="">
                  {mentors.loading ? "Loading mentors…" : "No mentor assigned"}
                </option>
                {(mentors.data || []).map((mentor) => (
                  <option key={mentor.id} value={mentor.id}>
                    {mentor.fullName || mentor.name} (
                    {mentor.assignedClassesCount ?? 0} active)
                  </option>
                ))}
              </select>
              {mentors.error && (
                <ErrorState error={mentors.error} onRetry={mentors.reload} />
              )}
            </Field>
          )}
          <Field
            label="Capacity"
            required
            hint="Enter a whole number from 1 to 200."
          >
            <input
              type="number"
              min="1"
              max="200"
              value={form.capacity}
              onChange={(event) =>
                setForm((current) => ({
                  ...current,
                  capacity: event.target.value,
                }))
              }
            />
          </Field>
          <Field label="Start date">
            <input
              type="date"
              value={form.startDate}
              onChange={(event) =>
                setForm((current) => ({
                  ...current,
                  startDate: event.target.value,
                }))
              }
            />
          </Field>
          <Field label="End date">
            <input
              type="date"
              value={form.endDate}
              onChange={(event) =>
                setForm((current) => ({
                  ...current,
                  endDate: event.target.value,
                }))
              }
            />
          </Field>
          {classItem ? (
            <Field label="Status">
              <select
                value={form.status}
                onChange={(event) =>
                  setForm((current) => ({
                    ...current,
                    status: event.target.value as ClassStatus,
                  }))
                }
              >
                {(["Upcoming", "InProgress", "Completed"] as ClassStatus[]).map(
                  (status) => (
                    <option key={status}>{status}</option>
                  ),
                )}
              </select>
            </Field>
          ) : null}
        </div>
      </Modal>
    </>
  );
}
