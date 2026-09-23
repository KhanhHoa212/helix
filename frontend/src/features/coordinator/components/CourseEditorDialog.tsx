import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { Button, Field, Modal, Toast } from "@/components/ui";
import { coursesApi } from "@/features/coordinator/api/coursesApi";
import { coordinatorQueryKeys } from "@/features/coordinator/queryKeys";
import type {
  Course,
  CourseDetail,
  CourseInput,
  CourseLevel,
  CourseStatus,
} from "@/features/coordinator/types";
import { normalizeApiError } from "@/shared/api/apiError";

type CourseEditorSource = Pick<
  Course | CourseDetail,
  "id" | "programId" | "name" | "level" | "goal" | "description" | "status"
>;

interface CourseEditorDialogProps {
  open: boolean;
  course?: CourseEditorSource | null;
  programId?: number;
  programName?: string;
  initialProgramId?: number;
  programOptions?: Array<{ id: number; name: string }>;
  onClose: () => void;
  onSaved?: (course: Course) => void;
}

interface CourseFormState {
  programId: string;
  name: string;
  level: CourseLevel;
  goal: string;
  description: string;
  status: CourseStatus;
}

const blankCourse: CourseFormState = {
  programId: "",
  name: "",
  level: "Beginner",
  goal: "",
  description: "",
  status: "Active",
};

export default function CourseEditorDialog(props: CourseEditorDialogProps) {
  if (!props.open) return null;
  return (
    <CourseEditorDialogContent
      key={props.course?.id ?? `new-course-${props.programId}`}
      {...props}
    />
  );
}

function CourseEditorDialogContent({
  open,
  course,
  programId,
  programName,
  initialProgramId,
  programOptions = [],
  onClose,
  onSaved,
}: CourseEditorDialogProps) {
  const queryClient = useQueryClient();
  const [form, setForm] = useState<CourseFormState>(() =>
    course
      ? {
          programId: String(course.programId),
          name: course.name,
          level: course.level,
          goal: course.goal || "",
          description: course.description || "",
          status: course.status,
        }
      : {
          ...blankCourse,
          programId: String(programId || initialProgramId || ""),
        },
  );
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async () => {
    if (busy || !form.name.trim() || !form.programId) return;
    setBusy(true);
    setError(null);
    try {
      const input: CourseInput = {
        ...form,
        programId: Number(form.programId),
        goal: form.goal || null,
        description: form.description || null,
      };
      const saved = course
        ? await coursesApi.update(course.id, input)
        : await coursesApi.create(input);
      await Promise.all([
        queryClient.invalidateQueries({
          queryKey: coordinatorQueryKeys.courses.all,
        }),
        queryClient.invalidateQueries({
          queryKey: coordinatorQueryKeys.programs.all,
        }),
      ]);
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
        title={course ? "Edit course" : "Create course"}
        footer={
          <>
            <Button variant="secondary" disabled={busy} onClick={onClose}>
              Cancel
            </Button>
            <Button
              disabled={busy || !form.name.trim() || !form.programId}
              onClick={submit}
            >
              {busy ? "Saving…" : "Save course"}
            </Button>
          </>
        }
      >
        <div className="grid grid-cols-2 gap-[19px] max-md:grid-cols-1">
          <Field label="Program" required>
            {programId ? (
              <input
                value={programName || `Program ${programId}`}
                disabled
                readOnly
              />
            ) : (
              <select
                value={form.programId}
                disabled={Boolean(course)}
                onChange={(event) =>
                  setForm((current) => ({
                    ...current,
                    programId: event.target.value,
                  }))
                }
              >
                <option value="">Select a program</option>
                {programOptions.map((program) => (
                  <option key={program.id} value={program.id}>
                    {program.name}
                  </option>
                ))}
              </select>
            )}
          </Field>
          <Field label="Course name" required>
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
          <Field label="Level" required>
            <select
              value={form.level}
              onChange={(event) =>
                setForm((current) => ({
                  ...current,
                  level: event.target.value as CourseLevel,
                }))
              }
            >
              {(
                ["Beginner", "Elementary", "Intermediate"] as CourseLevel[]
              ).map((level) => (
                <option key={level}>{level}</option>
              ))}
            </select>
          </Field>
          <Field label="Learning goal">
            <textarea
              value={form.goal}
              onChange={(event) =>
                setForm((current) => ({
                  ...current,
                  goal: event.target.value,
                }))
              }
            />
          </Field>
          <Field label="Description">
            <textarea
              value={form.description}
              onChange={(event) =>
                setForm((current) => ({
                  ...current,
                  description: event.target.value,
                }))
              }
            />
          </Field>
        </div>
      </Modal>
      {error ? (
        <Toast tone="danger" onClose={() => setError(null)}>
          {error}
        </Toast>
      ) : null}
    </>
  );
}
