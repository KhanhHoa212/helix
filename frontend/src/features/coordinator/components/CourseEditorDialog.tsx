import { getErrorMessage } from "@/shared/i18n/errorMessages";
import { academicLevel } from "@/features/coordinator/utils/academicMessage";
import type { ApiError } from "@/shared/api/apiError";
import { useTranslation } from "@/shared/i18n";
import { useId, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { BookOpen, ChevronDown, GraduationCap, Lock } from "lucide-react";
import { Button, Field, Modal } from "@/components/ui";
import { coursesApi } from "@/features/coordinator/api/coursesApi";
import { useProgramOptions } from "@/features/coordinator/hooks/useProgramOptions";
import { invalidateAcademicOperations } from "@/features/coordinator/queryKeys";
import type {
  Course,
  CourseDetail,
  CourseInput,
  CourseLevel,
} from "@/features/coordinator/types";
import { normalizeApiError } from "@/shared/api/apiError";
import { cn } from "@/shared/utils/cn";

type CourseEditorSource = Pick<
  Course | CourseDetail,
  "id" | "programId" | "name" | "level" | "goal" | "description"
> & {
  programName?: string | null;
  status?: Course["status"];
  programStatus?: Course["programStatus"];
};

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
}

const blankCourse: CourseFormState = {
  programId: "",
  name: "",
  level: "Beginner",
  goal: "",
  description: "",
};

export default function CourseEditorDialog(props: CourseEditorDialogProps) {
  if (!props.open) return null;
  return (
    <CourseEditorDialogContent
      key={
        props.course?.id ??
        `new-course-${props.programId ?? props.initialProgramId ?? "any"}`
      }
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
  programOptions,
  onClose,
  onSaved,
}: CourseEditorDialogProps) {
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const isProgramFixed = Boolean(programId || course);
  const deliveryLocked = Boolean(
    course &&
      (course.status === "Archived" ||
        course.programStatus === "Completed" ||
        course.programStatus === "Archived"),
  );

  const loadOptions = !isProgramFixed && programOptions === undefined;
  const programsResource = useProgramOptions(loadOptions);
  const optionsLoading = loadOptions && programsResource.loading;
  const optionsError = loadOptions ? programsResource.error : null;

  const effectiveProgramOptions: Array<{ id: number; name: string }> =
    programOptions !== undefined
      ? programOptions
      : (programsResource.data ?? [])
          .filter((p) => p.status === "Draft" || p.status === "Active")
          .map((p) => ({
            id: p.id,
            name: p.name,
          }));

  const [form, setForm] = useState<CourseFormState>(() =>
    course
      ? {
          programId: String(course.programId),
          name: course.name,
          level: course.level,
          goal: course.goal || "",
          description: course.description || "",
        }
      : {
          ...blankCourse,
          programId: String(programId || initialProgramId || ""),
        },
  );
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<ApiError | null>(null);
  const programErrorId = useId();

  const resolvedProgramName =
    programName ||
    course?.programName ||
    effectiveProgramOptions.find((p) => String(p.id) === String(form.programId))
      ?.name ||
    (form.programId
      ? t("academic:fields.programNumber", { id: form.programId })
      : t("academic:fields.assignedProgram"));

  const nameError =
    form.name.trim().length > 200 ? t("academic:courses.nameMax") : undefined;
  const goalError =
    form.goal.length > 500 ? t("academic:courses.goalMax") : undefined;
  const descriptionError =
    form.description.trim().length > 2000
      ? t("academic:fields.descriptionMax")
      : undefined;

  const isFormValid =
    form.name.trim().length > 0 &&
    Number.isSafeInteger(Number(form.programId)) &&
    Number(form.programId) > 0 &&
    (isProgramFixed ||
      (!optionsLoading &&
        !optionsError &&
        effectiveProgramOptions.some(
          (p) => p.id === Number(form.programId),
        ))) &&
    !nameError &&
    !goalError &&
    !descriptionError;

  const submit = async () => {
    if (busy || !isFormValid) return;
    setBusy(true);
    setError(null);
    try {
      const input: CourseInput = {
        programId: Number(form.programId),
        name: form.name.trim(),
        level: form.level,
        goal: form.goal.trim() || null,
        description: form.description.trim() || null,
      };
      const saved = course
        ? await coursesApi.update(course.id, input)
        : await coursesApi.create(input);

      await invalidateAcademicOperations(queryClient);
      onClose();
      onSaved?.(saved);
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
            <BookOpen size={20} />
          </span>
          <span className="block text-[17px] font-extrabold tracking-tight text-brand-950">
            {course ? t("academic:courses.edit") : t("academic:courses.create")}
          </span>
        </span>
      }
      description={
        course
          ? t("academic:courses.editIntro")
          : t("academic:courses.createIntro")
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
              : course
                ? t("academic:actions.saveChanges")
                : t("academic:courses.create")}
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
        {/* Row 1: Course name (Full width) */}
        <Field label={t("academic:courses.name")} required error={nameError}>
          <input
            placeholder={t("academic:courses.nameExample")}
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

        {/* Row 2: Program & Level (50% - 50%) */}
        <div className="grid grid-cols-2 gap-3.5 max-md:grid-cols-1">
          <Field
            label={t("academic:fields.program")}
            required
            className="min-w-0"
            hint={
              !isProgramFixed &&
              !optionsLoading &&
              !optionsError &&
              form.programId &&
              !effectiveProgramOptions.some(
                (p) => p.id === Number(form.programId),
              )
                ? t("academic:courses.closedProgram")
                : ""
            }
          >
            {isProgramFixed ? (
              <div
                title={t("academic:fields.programReadonly", {
                  name: resolvedProgramName,
                })}
                className="flex h-[42px] min-h-[42px] w-full min-w-0 items-center justify-between gap-2 overflow-hidden rounded-lg border border-slate-200 bg-slate-50/70 px-3.5 text-sm cursor-default hover:bg-slate-100/70 transition-colors"
              >
                <div className="flex min-w-0 flex-1 items-center gap-2">
                  <GraduationCap
                    size={16}
                    className="shrink-0 text-brand-700"
                  />
                  <span className="truncate font-semibold text-slate-800">
                    {resolvedProgramName}
                  </span>
                </div>
                <span
                  title={t("academic:courses.programLocked")}
                  className="shrink-0 text-slate-400"
                >
                  <Lock size={14} />
                </span>
              </div>
            ) : (
              <div className="relative">
                <select
                  value={form.programId}
                  required
                  disabled={optionsLoading || Boolean(optionsError)}
                  aria-describedby={optionsError ? programErrorId : undefined}
                  onChange={(event) =>
                    setForm((current) => ({
                      ...current,
                      programId: event.target.value,
                    }))
                  }
                  className="h-[42px] min-h-[42px] w-full appearance-none rounded-lg border border-slate-300 bg-white px-3.5 pr-9 text-sm font-semibold text-slate-900 transition-colors hover:border-slate-400 focus:border-brand-600 focus:outline-none focus:ring-4 focus:ring-brand-100 shadow-sm cursor-pointer disabled:bg-slate-100 disabled:text-slate-400"
                >
                  <option value="" disabled>
                    {optionsLoading
                      ? t("academic:fields.loadingPrograms")
                      : optionsError
                        ? t("academic:fields.programsErrorTitle")
                        : effectiveProgramOptions.length
                          ? t("academic:fields.selectProgram")
                          : t("academic:fields.noOpenPrograms")}
                  </option>
                  {!optionsLoading &&
                    form.programId &&
                    !effectiveProgramOptions.some(
                      (p) => p.id === Number(form.programId),
                    ) && (
                      <option value={form.programId} disabled>
                        {t("academic:fields.programNumber", {
                          id: form.programId,
                        })}{" "}
                        {t("academic:fields.unavailable")}
                      </option>
                    )}
                  {effectiveProgramOptions.map((prog) => (
                    <option key={prog.id} value={prog.id}>
                      {prog.name}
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

          <Field label={t("academic:fields.level")} required>
            <div className="relative">
              <span
                className={cn(
                  "pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 h-2 w-2 rounded-full",
                  form.level === "Beginner"
                    ? "bg-emerald-500"
                    : form.level === "Elementary"
                      ? "bg-sky-500"
                      : "bg-indigo-500",
                )}
              />
              <select
                value={form.level}
                disabled={deliveryLocked}
                onChange={(event) =>
                  setForm((current) => ({
                    ...current,
                    level: event.target.value as CourseLevel,
                  }))
                }
                className="h-[42px] min-h-[42px] w-full appearance-none rounded-lg border border-slate-300 bg-white !pl-9 pr-9 text-sm font-semibold text-slate-900 transition-colors hover:border-slate-400 focus:border-brand-600 focus:outline-none focus:ring-4 focus:ring-brand-100 shadow-sm cursor-pointer disabled:bg-slate-100 disabled:text-slate-400"
              >
                {(
                  ["Beginner", "Elementary", "Intermediate"] as CourseLevel[]
                ).map((lvl) => (
                  <option key={lvl} value={lvl}>
                    {academicLevel(lvl)}
                  </option>
                ))}
              </select>
              <ChevronDown
                size={16}
                className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-slate-400"
              />
            </div>
          </Field>
        </div>

        {optionsError && (
          <p id={programErrorId} role="alert" className="text-xs text-red-700">
            {t("academic:fields.programsError")}{" "}
            <button
              type="button"
              onClick={programsResource.reload}
              className="underline"
            >
              {t("academic:actions.retry")}
            </button>
          </p>
        )}

        {/* Row 3: Learning goal & Description (50% - 50%) */}
        <div className="grid grid-cols-2 gap-3.5 max-md:grid-cols-1">
          <Field label={t("academic:courses.goal")} error={goalError}>
            <textarea
              rows={3}
              maxLength={500}
              placeholder={t("academic:courses.goalPlaceholder")}
              value={form.goal}
              className="w-full min-h-[96px] rounded-lg border border-slate-300 bg-white p-3 text-sm text-slate-900 placeholder:text-slate-400 placeholder:font-normal resize-none leading-relaxed transition-colors hover:border-slate-400 focus:border-brand-600 focus:outline-none focus:ring-4 focus:ring-brand-100 shadow-sm"
              onChange={(event) =>
                setForm((current) => ({
                  ...current,
                  goal: event.target.value,
                }))
              }
            />
          </Field>

          <Field
            label={t("academic:fields.description")}
            error={descriptionError}
          >
            <textarea
              rows={3}
              maxLength={2000}
              placeholder={t("academic:courses.descriptionPlaceholder")}
              value={form.description}
              className="w-full min-h-[96px] rounded-lg border border-slate-300 bg-white p-3 text-sm text-slate-900 placeholder:text-slate-400 placeholder:font-normal resize-none leading-relaxed transition-colors hover:border-slate-400 focus:border-brand-600 focus:outline-none focus:ring-4 focus:ring-brand-100 shadow-sm"
              onChange={(event) =>
                setForm((current) => ({
                  ...current,
                  description: event.target.value,
                }))
              }
            />
          </Field>
        </div>
      </fieldset>
    </Modal>
  );
}
