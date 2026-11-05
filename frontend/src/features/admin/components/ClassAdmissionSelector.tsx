import { useMemo } from "react";
import { AlertCircle, GraduationCap, RefreshCw, School } from "lucide-react";
import { Button } from "@/components/ui";
import { useTranslation } from "@/shared/i18n";
import { cn } from "@/shared/utils/cn";
import type { ClassLookupProgram } from "../types";

export interface ClassAdmissionValue {
  programId: number | null;
  courseId: number | null;
  classId: number | null;
  skipClassAssignment: boolean;
}

export const EMPTY_CLASS_ADMISSION: ClassAdmissionValue = {
  programId: null,
  courseId: null,
  classId: null,
  skipClassAssignment: false,
};

interface ClassAdmissionSelectorProps {
  programs: ClassLookupProgram[];
  value: ClassAdmissionValue;
  onChange: (next: ClassAdmissionValue) => void;
  loading: boolean;
  fetching: boolean;
  hasError: boolean;
  onRetry: () => void;
  disabled?: boolean;
}

export function ClassAdmissionSelector({
  programs,
  value,
  onChange,
  loading,
  fetching,
  hasError,
  onRetry,
  disabled = false,
}: ClassAdmissionSelectorProps) {
  const { t } = useTranslation("admin");

  const selectedProgram = useMemo(
    () => programs.find((program) => program.id === value.programId) ?? null,
    [programs, value.programId],
  );
  const availableCourses = useMemo(
    () => selectedProgram?.courses ?? [],
    [selectedProgram],
  );
  const selectedCourse = useMemo(
    () =>
      availableCourses.find((course) => course.id === value.courseId) ?? null,
    [availableCourses, value.courseId],
  );
  const availableClasses = useMemo(
    () => selectedCourse?.classes ?? [],
    [selectedCourse],
  );
  const selectedClass = useMemo(
    () =>
      availableClasses.find((classItem) => classItem.id === value.classId) ??
      null,
    [availableClasses, value.classId],
  );

  const controlsDisabled = disabled || loading || value.skipClassAssignment;

  const selectProgram = (programId: number | null) => {
    onChange({
      programId,
      courseId: null,
      classId: null,
      skipClassAssignment: false,
    });
  };

  const selectCourse = (courseId: number | null) => {
    onChange({
      ...value,
      courseId,
      classId: null,
    });
  };

  const selectClass = (classId: number | null) => {
    onChange({
      ...value,
      classId,
    });
  };

  const toggleSkip = (skipClassAssignment: boolean) => {
    onChange({
      programId: null,
      courseId: null,
      classId: null,
      skipClassAssignment,
    });
  };

  return (
    <section className="rounded-2xl border border-line bg-surface p-5 shadow-xs">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
        <div className="flex items-start gap-3">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-brand-50 text-brand-700">
            <School className="h-5 w-5" aria-hidden="true" />
          </div>
          <div>
            <h2 className="text-sm font-bold text-ink">
              {t("bulkImport.classAdmission.heading")}
            </h2>
            <p className="mt-0.5 text-xs text-ink-muted">
              {t("bulkImport.classAdmission.description")}
            </p>
          </div>
        </div>

        <label
          htmlFor="admin-import-skip-class"
          className="inline-flex items-center gap-2.5 rounded-xl border border-line bg-slate-50/70 px-3.5 py-2.5 text-xs font-semibold text-ink"
        >
          <input
            id="admin-import-skip-class"
            type="checkbox"
            role="switch"
            checked={value.skipClassAssignment}
            disabled={disabled}
            onChange={(event) => toggleSkip(event.target.checked)}
            className="h-4 w-4 shrink-0 accent-brand-700"
          />
          <span>{t("bulkImport.classAdmission.skipSwitch")}</span>
        </label>
      </div>

      {value.skipClassAssignment ? (
        <p className="mt-4 rounded-xl border border-sky-200 bg-sky-50/70 px-3.5 py-2.5 text-xs text-sky-900">
          {t("bulkImport.classAdmission.skipHint")}
        </p>
      ) : (
        <>
          {hasError && programs.length === 0 ? (
            <div className="mt-4 flex flex-col items-start justify-between gap-3 rounded-xl border border-rose-200 bg-rose-50/60 p-3.5 text-xs text-rose-900 sm:flex-row sm:items-center">
              <div className="flex items-center gap-2">
                <AlertCircle
                  className="h-4 w-4 shrink-0 text-rose-600"
                  aria-hidden="true"
                />
                <span>{t("bulkImport.classAdmission.lookupFailed")}</span>
              </div>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={onRetry}
                disabled={fetching}
                className="h-8 shrink-0 gap-1.5 border-rose-300 text-xs hover:bg-rose-100/50"
              >
                <RefreshCw
                  className={cn("h-3.5 w-3.5", fetching && "animate-spin")}
                  aria-hidden="true"
                />
                <span>{t("bulkImport.classAdmission.retry")}</span>
              </Button>
            </div>
          ) : (
            <>
              {hasError && programs.length > 0 && (
                <div className="mt-4 flex items-center justify-between gap-2 rounded-xl border border-amber-200 bg-amber-50/70 px-3.5 py-2.5 text-xs text-amber-900">
                  <div className="flex items-center gap-2">
                    <AlertCircle
                      className="h-4 w-4 shrink-0 text-amber-600"
                      aria-hidden="true"
                    />
                    <span>{t("bulkImport.classAdmission.lookupFailed")}</span>
                  </div>
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={onRetry}
                    disabled={fetching}
                    className="h-7 px-2.5 text-xs text-amber-900 hover:bg-amber-100/80"
                  >
                    <RefreshCw
                      className={cn(
                        "mr-1.5 h-3 w-3",
                        fetching && "animate-spin",
                      )}
                      aria-hidden="true"
                    />
                    <span>{t("bulkImport.classAdmission.retry")}</span>
                  </Button>
                </div>
              )}

              <div className="mt-4 grid grid-cols-1 gap-3 md:grid-cols-3">
                <div>
                  <label
                    htmlFor="admin-import-program"
                    className="mb-1.5 block text-xs font-semibold text-ink-muted"
                  >
                    {t("bulkImport.classAdmission.programLabel")}
                  </label>
                  <select
                    id="admin-import-program"
                    value={value.programId ?? ""}
                    disabled={controlsDisabled}
                    onChange={(event) =>
                      selectProgram(
                        event.target.value ? Number(event.target.value) : null,
                      )
                    }
                    className="h-10 w-full rounded-xl border border-line bg-white px-3 text-xs font-semibold text-ink focus:border-brand-600 focus:outline-none disabled:bg-slate-50 disabled:text-ink-muted"
                  >
                    <option value="">
                      {programs.length === 0
                        ? t("bulkImport.classAdmission.noPrograms")
                        : t("bulkImport.classAdmission.programPlaceholder")}
                    </option>
                    {programs.map((program) => (
                      <option key={program.id} value={program.id}>
                        {program.name}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label
                    htmlFor="admin-import-course"
                    className="mb-1.5 block text-xs font-semibold text-ink-muted"
                  >
                    {t("bulkImport.classAdmission.courseLabel")}
                  </label>
                  <select
                    id="admin-import-course"
                    value={value.courseId ?? ""}
                    disabled={
                      controlsDisabled ||
                      !value.programId ||
                      availableCourses.length === 0
                    }
                    onChange={(event) =>
                      selectCourse(
                        event.target.value ? Number(event.target.value) : null,
                      )
                    }
                    className="h-10 w-full rounded-xl border border-line bg-white px-3 text-xs font-semibold text-ink focus:border-brand-600 focus:outline-none disabled:bg-slate-50 disabled:text-ink-muted"
                  >
                    <option value="">
                      {!value.programId
                        ? t("bulkImport.classAdmission.selectProgramFirst")
                        : availableCourses.length === 0
                          ? t("bulkImport.classAdmission.noCourses")
                          : t("bulkImport.classAdmission.coursePlaceholder")}
                    </option>
                    {availableCourses.map((course) => (
                      <option key={course.id} value={course.id}>
                        {course.name}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label
                    htmlFor="admin-import-class"
                    className="mb-1.5 block text-xs font-semibold text-ink-muted"
                  >
                    {t("bulkImport.classAdmission.classLabel")}
                  </label>
                  <select
                    id="admin-import-class"
                    value={value.classId ?? ""}
                    disabled={
                      controlsDisabled ||
                      !value.courseId ||
                      availableClasses.length === 0
                    }
                    onChange={(event) =>
                      selectClass(
                        event.target.value ? Number(event.target.value) : null,
                      )
                    }
                    className="h-10 w-full rounded-xl border border-line bg-white px-3 text-xs font-semibold text-ink focus:border-brand-600 focus:outline-none disabled:bg-slate-50 disabled:text-ink-muted"
                  >
                    <option value="">
                      {!value.courseId
                        ? t("bulkImport.classAdmission.selectCourseFirst")
                        : availableClasses.length === 0
                          ? t("bulkImport.classAdmission.noClasses")
                          : t("bulkImport.classAdmission.classPlaceholder")}
                    </option>
                    {availableClasses.map((classItem) => (
                      <option key={classItem.id} value={classItem.id}>
                        {t("bulkImport.classAdmission.classOption", {
                          name: classItem.name,
                          enrolled: classItem.enrolledCount,
                          capacity: classItem.capacity,
                        })}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {selectedClass && (
                <div className="mt-4 flex flex-wrap items-center gap-3 rounded-xl border border-brand-100 bg-brand-50/40 px-4 py-3 text-xs text-ink">
                  <div className="flex items-center gap-1.5 font-semibold text-brand-900">
                    <GraduationCap
                      className="h-4 w-4 text-brand-700"
                      aria-hidden="true"
                    />
                    <span>{selectedClass.name}</span>
                  </div>
                  <span className="text-ink-muted">
                    {t("bulkImport.classAdmission.selectedCapacity", {
                      enrolled: selectedClass.enrolledCount,
                      capacity: selectedClass.capacity,
                    })}
                  </span>
                  <span className="font-mono text-[11px] text-ink-muted">
                    {selectedClass.code}
                  </span>
                </div>
              )}
            </>
          )}
        </>
      )}

      {!value.skipClassAssignment &&
        !loading &&
        !hasError &&
        programs.length > 0 &&
        !selectedClass && (
          <p className="mt-3 text-xs text-ink-muted">
            {t("bulkImport.classAdmission.selectionRequired")}
          </p>
        )}
    </section>
  );
}
