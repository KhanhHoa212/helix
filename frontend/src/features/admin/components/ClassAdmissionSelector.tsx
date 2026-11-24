import { useMemo } from "react";
import { AlertCircle, GraduationCap, RefreshCw, School } from "lucide-react";
import { Button, StatusBadge, formatStatusLabel } from "@/components/ui";
import { SearchableSelect } from "@/components/common/SearchableSelect";
import { useTranslation } from "@/shared/i18n";
import { cn } from "@/shared/utils/cn";
import type { ClassLookupProgram } from "../types";

export interface ClassAdmissionValue {
  programId: number | null;
  courseId: number | null;
  classId: number | null;
}

export const EMPTY_CLASS_ADMISSION: ClassAdmissionValue = {
  programId: null,
  courseId: null,
  classId: null,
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

  const controlsDisabled = disabled || loading;

  const selectProgram = (programId: number | null) => {
    onChange({
      programId,
      courseId: null,
      classId: null,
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

  const activeLabel = formatStatusLabel("Active");

  const programOptions = useMemo(
    () =>
      programs.map((program) => ({
        id: program.id,
        title: program.name,
        badge: formatStatusLabel(program.status),
        badgeTone:
          program.status === "Active"
            ? ("success" as const)
            : ("neutral" as const),
      })),
    [programs],
  );

  const courseOptions = useMemo(
    () =>
      availableCourses.map((course) => ({
        id: course.id,
        title: course.name,
        badge: activeLabel,
        badgeTone: "success" as const,
      })),
    [availableCourses, activeLabel],
  );

  const classOptions = useMemo(
    () =>
      availableClasses.map((classItem) => ({
        id: classItem.id,
        title: classItem.name,
        subtitle: `${classItem.enrolledCount}/${classItem.capacity} · ${classItem.code}`,
        badge: formatStatusLabel(classItem.status),
        badgeTone:
          classItem.status === "InProgress" || classItem.status === "Upcoming"
            ? ("success" as const)
            : ("neutral" as const),
      })),
    [availableClasses],
  );

  return (
    <section className="rounded-2xl border border-line bg-surface p-5 shadow-xs">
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
                  className={cn("mr-1.5 h-3 w-3", fetching && "animate-spin")}
                  aria-hidden="true"
                />
                <span>{t("bulkImport.classAdmission.retry")}</span>
              </Button>
            </div>
          )}

          <div className="mt-4 grid grid-cols-1 gap-3 md:grid-cols-3">
            {/* Program */}
            <SearchableSelect
              id="admin-import-program"
              label={t("bulkImport.classAdmission.programLabel")}
              placeholder={
                programs.length === 0
                  ? t("bulkImport.classAdmission.noPrograms")
                  : t("bulkImport.classAdmission.programPlaceholder")
              }
              searchPlaceholder={t(
                "bulkImport.classAdmission.searchPlaceholderProgram",
              )}
              emptyMessage={t("bulkImport.classAdmission.noProgramsFound")}
              options={programOptions}
              value={value.programId}
              onChange={selectProgram}
              disabled={controlsDisabled}
            />

            {/* Course */}
            <SearchableSelect
              id="admin-import-course"
              label={t("bulkImport.classAdmission.courseLabel")}
              placeholder={
                !value.programId
                  ? t("bulkImport.classAdmission.selectProgramFirst")
                  : availableCourses.length === 0
                    ? t("bulkImport.classAdmission.noCourses")
                    : t("bulkImport.classAdmission.coursePlaceholder")
              }
              searchPlaceholder={t(
                "bulkImport.classAdmission.searchPlaceholderCourse",
              )}
              emptyMessage={t("bulkImport.classAdmission.noCoursesFound")}
              options={courseOptions}
              value={value.courseId}
              onChange={selectCourse}
              disabled={
                controlsDisabled ||
                !value.programId ||
                availableCourses.length === 0
              }
            />

            {/* Class */}
            <SearchableSelect
              id="admin-import-class"
              label={t("bulkImport.classAdmission.classLabel")}
              placeholder={
                !value.courseId
                  ? t("bulkImport.classAdmission.selectCourseFirst")
                  : availableClasses.length === 0
                    ? t("bulkImport.classAdmission.noClasses")
                    : t("bulkImport.classAdmission.classPlaceholder")
              }
              searchPlaceholder={t(
                "bulkImport.classAdmission.searchPlaceholderClass",
              )}
              emptyMessage={t("bulkImport.classAdmission.noClassesFound")}
              options={classOptions}
              value={value.classId}
              onChange={selectClass}
              disabled={
                controlsDisabled ||
                !value.courseId ||
                availableClasses.length === 0
              }
            />
          </div>

          {selectedProgram && selectedProgram.status !== "Active" && (
            <div
              role="alert"
              className="mt-3 flex items-center gap-2 rounded-xl border border-amber-200 bg-amber-50/70 px-3.5 py-2.5 text-xs text-amber-900"
            >
              <AlertCircle
                className="h-4 w-4 shrink-0 text-amber-600"
                aria-hidden="true"
              />
              <span>
                {t("bulkImport.classAdmission.programNotActive", {
                  program: selectedProgram.name,
                  status: formatStatusLabel(selectedProgram.status),
                })}
              </span>
            </div>
          )}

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
              <StatusBadge status={selectedClass.status} />
              <span className="font-mono text-[11px] text-ink-muted">
                {selectedClass.code}
              </span>
            </div>
          )}
        </>
      )}

      {!loading &&
        !hasError &&
        programs.length > 0 &&
        !selectedClass &&
        selectedProgram?.status !== "Draft" && (
          <p className="mt-3 text-xs text-ink-muted">
            {t("bulkImport.classAdmission.selectionRequired")}
          </p>
        )}
    </section>
  );
}
