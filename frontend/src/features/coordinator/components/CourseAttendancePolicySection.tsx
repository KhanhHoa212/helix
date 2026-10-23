import { useId, useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { ShieldCheck, Pencil } from "lucide-react";
import {
  Button,
  Field,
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
    <div className="rounded-xl border border-slate-200/80 bg-slate-50/60 p-4 transition-all">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-700">
            <ShieldCheck size={14} className="text-slate-500 shrink-0" />
            <span>Course attendance limit</span>
          </div>
          <p className="mt-0.5 text-xs text-slate-500">
            Applied per student in each class to flag attendance warnings.
          </p>
        </div>
        {canManage && !editingPolicy && resource.data && (
          <Button
            size="sm"
            variant="secondary"
            className="shrink-0 text-xs h-7 px-2.5"
            onClick={() => {
              setSaved(false);
              setEditingPolicy(resource.data);
            }}
          >
            <Pencil size={12} className="mr-1" />
            {resource.data.maxAbsences === null ? "Set limit" : "Edit limit"}
          </Button>
        )}
      </div>

      <div className="mt-3">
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
          <div>
            {resource.data.maxAbsences === null ? (
              <p className="text-xs italic text-slate-400">
                No limit configured — students can incur absences without automatic alert thresholds.
              </p>
            ) : resource.data.maxAbsences === 0 ? (
              <p className="text-xs font-semibold text-amber-800">
                0 absences allowed (Zero tolerance) per student in each class
              </p>
            ) : (
              <p className="text-xs font-medium text-slate-700">
                <span className="font-bold text-slate-900">{resource.data.maxAbsences}</span>{" "}
                absences allowed per student in each class
              </p>
            )}
          </div>
        ) : null}

        {archived && (
          <p className="mt-2 text-xs text-slate-400">
            Restore this course to change its attendance limit.
          </p>
        )}

        {saved && (
          <div className="mt-2">
            <Toast tone="success" onClose={() => setSaved(false)}>
              Attendance limit saved for all classes in this course.
            </Toast>
          </div>
        )}
      </div>
    </div>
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
      className="space-y-3 pt-1 border-t border-slate-200/60"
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
      <div className="max-w-xs">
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
            placeholder="No limit"
          />
        </Field>
        <p id={hintId} className="mt-1 text-[11px] text-slate-500">
          Leave blank for no limit. Enter 0 for zero tolerance.
        </p>
      </div>
      <p className="text-[11px] text-slate-500">
        Changes warning thresholds for all classes in this course. Does not remove students or mark them absent.
      </p>
      {error && (
        <p role="alert" className="text-xs text-red-700">
          {error}
          {conflict &&
            " Your input is kept. Cancel to reload the latest policy before editing again."}
        </p>
      )}
      <div className="flex flex-wrap gap-2 pt-1">
        <Button
          type="submit"
          size="sm"
          className="bg-brand-700 text-white hover:bg-brand-800 text-xs"
          disabled={busy || !valid || conflict}
        >
          {busy ? "Saving…" : "Save limit"}
        </Button>
        <Button size="sm" variant="secondary" disabled={busy} onClick={onCancel} className="text-xs">
          Cancel
        </Button>
      </div>
    </form>
  );
}
