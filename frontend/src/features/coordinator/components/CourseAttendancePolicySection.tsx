import { getErrorMessage } from "@/shared/i18n/errorMessages";
import { AcademicNotice } from "@/features/coordinator/utils/academicMessage";
import type { ApiError } from "@/shared/api/apiError";
import { useTranslation } from "@/shared/i18n";
import { useId, useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { ShieldCheck, Pencil } from "lucide-react";
import { Button, Toast } from "@/components/ui";
import { ErrorState } from "@/components/common/AsyncStates";
import { attendanceApi } from "@/features/attendance/api/attendanceApi";
import type { CourseAttendancePolicy } from "@/features/attendance/types";
import { useApiResource } from "@/shared/hooks/useApiResource";
import { normalizeApiError } from "@/shared/api/apiError";
import { useAuth } from "@/features/auth/AuthContext";
import { cn } from "@/shared/utils/cn";

export default function CourseAttendancePolicySection({
  courseId,
  archived,
}: {
  courseId: number;
  archived: boolean;
}) {
  const { t } = useTranslation();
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
    <div className="rounded-xl border border-slate-200/90 bg-slate-50/70 p-3 transition-all">
      {editingPolicy && canManage ? (
        <InlinePolicyEditor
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
      ) : (
        <div className="flex items-center justify-between gap-2.5">
          <div
            className={cn(
              "flex items-center gap-2.5 min-w-0 flex-1",
              canManage && resource.data && "cursor-pointer group",
            )}
            onClick={() => {
              if (canManage && resource.data) {
                setSaved(false);
                setEditingPolicy(resource.data);
              }
            }}
          >
            <div className="grid size-7 shrink-0 place-items-center rounded-lg bg-brand-50 text-brand-700 border border-brand-200/60 shadow-2xs group-hover:border-brand-300">
              <ShieldCheck size={14} />
            </div>
            <div className="min-w-0">
              <span className="text-xs font-bold text-slate-800 truncate block group-hover:text-brand-900">
                {t("academic:attendance.title")}
              </span>
              <div className="text-[11.5px] mt-0.5">
                {resource.loading ? (
                  <span className="text-slate-400">{t("common:states.loading")}</span>
                ) : resource.error ? (
                  <span className="text-rose-600 font-medium">{t("common:states.loadFailed")}</span>
                ) : resource.data ? (
                  resource.data.maxAbsences === null ? (
                    <span className="text-slate-500 italic">
                      {t("academic:attendance.unlimited")}
                    </span>
                  ) : resource.data.maxAbsences === 0 ? (
                    <span className="font-semibold text-amber-700">
                      {t("academic:attendance.zero")}
                    </span>
                  ) : (
                    <span className="font-medium text-slate-700">
                      {t("academic:attendance.allowed", {
                        count: resource.data.maxAbsences,
                      })}
                    </span>
                  )
                ) : null}
              </div>
            </div>
          </div>

          {canManage && resource.data && (
            <Button
              size="sm"
              variant="secondary"
              className="shrink-0 h-7 text-xs font-semibold px-2.5 rounded-lg border-slate-200 bg-white hover:bg-slate-50 shadow-2xs"
              onClick={() => {
                setSaved(false);
                setEditingPolicy(resource.data);
              }}
            >
              <Pencil size={11} className="mr-1 text-slate-500" />
              {resource.data.maxAbsences === null
                ? t("academic:attendance.set")
                : t("academic:attendance.edit")}
            </Button>
          )}
        </div>
      )}

      {resource.error && !editingPolicy && (
        <div className="mt-2 pt-2 border-t border-slate-200/60">
          <ErrorState error={resource.error} onRetry={resource.reload} />
        </div>
      )}

      {archived && (
        <p className="mt-2 text-xs text-slate-400 border-t border-slate-200/50 pt-1.5">
          {t("academic:attendance.restoreHint")}
        </p>
      )}

      {saved && (
        <div className="mt-2">
          <Toast tone="success" onClose={() => setSaved(false)}>
            <AcademicNotice message={{ key: "attendance.saved" }} />
          </Toast>
        </div>
      )}
    </div>
  );
}

function InlinePolicyEditor({
  policy,
  onCancel,
  onSaved,
}: {
  policy: CourseAttendancePolicy;
  onCancel: () => void;
  onSaved: (policy: CourseAttendancePolicy) => void;
}) {
  const { t } = useTranslation();
  const inputId = useId();
  const queryClient = useQueryClient();
  const [value, setValue] = useState(
    policy.maxAbsences === null ? "" : String(policy.maxAbsences),
  );
  const [busy, setBusy] = useState(false);
  const saving = useRef(false);
  const [error, setError] = useState<ApiError | null>(null);
  const [conflict, setConflict] = useState(false);
  const valid =
    value === "" || (/^\d+$/.test(value) && Number(value) <= 2_147_483_647);

  return (
    <form
      className="space-y-2.5"
      onSubmit={async (event) => {
        event.preventDefault();
        if (!valid || saving.current || conflict) return;
        saving.current = true;
        setBusy(true);
        setError(null);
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
          setError(apiError);
        } finally {
          saving.current = false;
          setBusy(false);
        }
      }}
    >
      <div className="flex items-center gap-2">
        <div className="grid size-7 shrink-0 place-items-center rounded-lg bg-brand-50 text-brand-700 border border-brand-200/60 shadow-2xs">
          <ShieldCheck size={14} />
        </div>
        <label
          htmlFor={inputId}
          className="text-xs font-bold text-slate-800 cursor-pointer"
        >
          {t("academic:attendance.maximum")}
        </label>
      </div>

      <div className="flex items-center justify-between gap-2 pl-9">
        <div className="flex items-center gap-1.5 min-w-0">
          <input
            id={inputId}
            type="number"
            min={0}
            max={2_147_483_647}
            step={1}
            autoFocus
            aria-label={t("academic:attendance.maximum")}
            title={t("academic:attendance.inputHint")}
            placeholder={t("academic:attendance.noLimit")}
            className="h-8 w-24 px-2.5 py-1 text-xs font-bold text-slate-900 bg-white border border-brand-300 rounded-lg shadow-2xs focus:outline-none focus:ring-2 focus:ring-brand-500/20 focus:border-brand-600"
            value={value}
            disabled={busy}
            onChange={(event) => {
              setValue(event.target.value);
              setConflict(false);
              setError(null);
            }}
            onKeyDown={(event) => {
              if (event.key === "Escape") {
                onCancel();
              }
            }}
          />
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <Button
            type="submit"
            size="sm"
            className="h-8 bg-brand-900 text-white hover:bg-brand-950 text-xs px-3 font-bold rounded-lg shadow-2xs"
            disabled={busy || !valid || conflict}
          >
            {busy ? t("academic:actions.saving") : t("academic:attendance.save")}
          </Button>
          <Button
            type="button"
            size="sm"
            variant="secondary"
            disabled={busy}
            onClick={onCancel}
            className="h-8 text-xs px-2.5 rounded-lg border-slate-200 bg-white hover:bg-slate-50"
          >
            {t("academic:actions.cancel")}
          </Button>
        </div>
      </div>

      {(!valid || error) && (
        <div className="pt-1 border-t border-slate-200/60 pl-9">
          <p role="alert" className="text-xs font-semibold text-rose-700">
            {!valid ? t("academic:attendance.invalid") : getErrorMessage(error!)}
            {conflict && t("academic:attendance.conflict")}
          </p>
        </div>
      )}
    </form>
  );
}
