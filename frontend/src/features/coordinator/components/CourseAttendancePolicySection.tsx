import { useId, useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import {
  Button,
  Field,
  Section,
  Toast,
  fieldControlClassName,
} from "@/components/ui";
import { ErrorState, SkeletonState } from "@/components/common/AsyncStates";
import { attendanceApi } from "@/features/attendance/api/attendanceApi";
import type { CourseAttendancePolicy } from "@/features/attendance/types";
import { useApiResource } from "@/shared/hooks/useApiResource";
import { normalizeApiError } from "@/shared/api/apiError";
import { useAuth } from "@/features/auth/AuthContext";

export default function CourseAttendancePolicySection({
  courseId,
  archived,
}: {
  courseId: number;
  archived: boolean;
}) {
  const { user } = useAuth();
  const [editingPolicy, setEditingPolicy] =
    useState<CourseAttendancePolicy | null>(null);
  const [saved, setSaved] = useState(false);
  const resource = useApiResource(
    (signal) => attendanceApi.getCoursePolicy(courseId, { signal }),
    [courseId],
    { queryKey: ["attendance-policy", user?.id, courseId] },
  );
  const canManage =
    !archived && (user?.role === "Coordinator" || user?.role === "Admin");
  return (
    <Section
      title="Course attendance limit"
      description="One shared limit for every class in this course. Mentor attendance summaries use this limit to highlight students who need a reminder."
    >
      {editingPolicy && canManage ? (
        <PolicyEditor
          policy={editingPolicy}
          onCancel={() => {
            setEditingPolicy(null);
            resource.reload();
          }}
          onSaved={(policy) => {
            resource.setData(policy);
            setEditingPolicy(null);
            setSaved(true);
          }}
        />
      ) : resource.loading ? (
        <SkeletonState />
      ) : resource.error ? (
        <ErrorState error={resource.error} onRetry={resource.reload} />
      ) : resource.data ? (
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="text-sm text-ink">
            {resource.data.maxAbsences === null
              ? "No limit configured"
              : `${resource.data.maxAbsences} absences allowed per student in each class`}
          </p>
          {canManage && (
            <Button
              variant="secondary"
              onClick={() => {
                setSaved(false);
                setEditingPolicy(resource.data);
              }}
            >
              Edit absence limit
            </Button>
          )}
        </div>
      ) : null}
      {archived && (
        <p className="mt-2 text-sm text-ink-muted">
          Restore this course to change its limit.
        </p>
      )}
      {saved && (
        <Toast tone="success" onClose={() => setSaved(false)}>
          Attendance limit saved for all classes in this course.
        </Toast>
      )}
    </Section>
  );
}

function PolicyEditor({
  policy,
  onCancel,
  onSaved,
}: {
  policy: CourseAttendancePolicy;
  onCancel: () => void;
  onSaved: (policy: CourseAttendancePolicy) => void;
}) {
  const hintId = useId();
  const queryClient = useQueryClient();
  const [value, setValue] = useState(
    policy.maxAbsences === null ? "" : String(policy.maxAbsences),
  );
  const [busy, setBusy] = useState(false);
  const saving = useRef(false);
  const [error, setError] = useState("");
  const [conflict, setConflict] = useState(false);
  const valid =
    value === "" || (/^\d+$/.test(value) && Number(value) <= 2_147_483_647);
  return (
    <form
      className="space-y-4"
      onSubmit={async (event) => {
        event.preventDefault();
        if (!valid || saving.current || conflict) return;
        saving.current = true;
        setBusy(true);
        setError("");
        try {
          const updated = await attendanceApi.setCoursePolicy(policy.courseId, {
            maxAbsences: value === "" ? null : Number(value),
            expectedUpdatedAt: policy.updatedAt,
          });
          await queryClient.invalidateQueries({
            queryKey: ["attendance-summary"],
          });
          onSaved(updated);
        } catch (cause) {
          const apiError = normalizeApiError(cause);
          setConflict(apiError.status === 409);
          setError(apiError.message);
        } finally {
          saving.current = false;
          setBusy(false);
        }
      }}
    >
      <div className="max-w-sm">
        <Field
          label="Maximum absences"
          error={!valid ? "Enter a whole number between 0 and 2147483647." : ""}
        >
          <input
            type="number"
            min={0}
            max={2_147_483_647}
            step={1}
            aria-describedby={hintId}
            className={fieldControlClassName}
            value={value}
            disabled={busy}
            onChange={(event) => setValue(event.target.value)}
          />
        </Field>
        <p id={hintId} className="mt-2 text-xs text-ink-muted text-pretty">
          Blank means no limit. Zero allows no absences.
        </p>
      </div>
      <p className="text-sm text-ink-muted">
        Saving changes the warning threshold for all classes, including
        historical attendance. It does not mark students absent or remove them
        from a class.
      </p>
      {error && (
        <p role="alert" className="text-sm text-red-700">
          {error}
          {conflict &&
            " Your input is kept. Cancel to reload the latest policy before editing again."}
        </p>
      )}
      <div className="flex flex-wrap gap-2">
        <Button
          type="submit"
          variant="secondary"
          className="bg-brand-700 text-white hover:bg-brand-800"
          disabled={busy || !valid || conflict}
        >
          {busy ? "Saving…" : "Save limit"}
        </Button>
        <Button variant="secondary" disabled={busy} onClick={onCancel}>
          Cancel
        </Button>
      </div>
    </form>
  );
}
