import { UiNotice } from "@/shared/i18n/message";
import { useTranslation } from "@/shared/i18n";
import { getLanguage, translate as tr } from "@/shared/i18n/config";
import React, { useEffect, useMemo, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import {
  AlertCircle,
  Calendar,
  Check,
  FileUp,
  GraduationCap,
  History,
  ListChecks,
  Loader2,
  RefreshCw,
  School,
  Search,
  Send,
  Users,
} from "lucide-react";
import { Link, useNavigate } from "react-router-dom";
import { toast } from "@/shared/utils/toast";
import { Button, PageHeader } from "@/components/ui";
import { ImportDropZone } from "@/components/common/ImportWizard/ImportDropZone";
import { ImportPreviewTable } from "@/components/common/ImportWizard/ImportPreviewTable";
import { studentImportsApi } from "@/features/student-imports/api/studentImportsApi";
import { useSubmitImportBatch } from "@/features/student-imports/hooks/useStudentImports";
import ImportRequestError from "@/features/student-imports/components/ImportRequestError";
import { hopeSchoolApi } from "@/features/hope-school/api/hopeSchoolApi";
import { formatDate } from "@/shared/utils/date";
import type { SubmitImportBatchInput } from "@/features/student-imports/types";
import type { ImportValidationResult } from "@/features/student-imports/types";
import { cn } from "@/shared/utils/cn";

export default function StudentImportPage() {
  useTranslation("hopeRep");
  const navigate = useNavigate();
  const submit = useSubmitImportBatch();

  const [selectedProgramId, setSelectedProgramId] = useState<number | null>(null);
  const [selectedCourseId, setSelectedCourseId] = useState<number | null>(null);
  const [selectedClassId, setSelectedClassId] = useState<number | null>(null);
  const [courseSearch, setCourseSearch] = useState("");
  const [classSearch, setClassSearch] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<ImportValidationResult | null>(null);
  const [error, setError] = useState<unknown>(null);
  const [validating, setValidating] = useState(false);

  const validationRequest = useRef<AbortController | null>(null);
  const payload = useRef<SubmitImportBatchInput | null>(null);
  const requestId = useRef<string | null>(null);
  const submitting = useRef(false);

  const programsLookupQuery = useQuery({
    queryKey: ["hope-school", "programs", "lookup"],
    queryFn: ({ signal }) => hopeSchoolApi.getProgramsLookup(signal),
    staleTime: 5 * 60 * 1000,
  });

  const programs = useMemo(
    () =>
      Array.isArray(programsLookupQuery.data)
        ? programsLookupQuery.data
        : [],
    [programsLookupQuery.data],
  );

  const selectedProgram = useMemo(
    () => programs.find((p) => p.id === selectedProgramId) ?? null,
    [programs, selectedProgramId],
  );

  const availableCourses = useMemo(
    () => selectedProgram?.courses ?? [],
    [selectedProgram],
  );

  const filteredCourses = useMemo(() => {
    const term = courseSearch.trim().toLowerCase();
    if (!term) return availableCourses;
    return availableCourses.filter((c) =>
      c.name.toLowerCase().includes(term),
    );
  }, [availableCourses, courseSearch]);

  const selectedCourse = useMemo(
    () => availableCourses.find((c) => c.id === selectedCourseId) ?? null,
    [availableCourses, selectedCourseId],
  );

  const availableClasses = useMemo(
    () =>
      (selectedCourse?.classes ?? []).filter(
        (cl) => cl.status === "Upcoming" || cl.status === "InProgress",
      ),
    [selectedCourse],
  );

  const filteredClasses = useMemo(() => {
    const term = classSearch.trim().toLowerCase();
    if (!term) return availableClasses;
    return availableClasses.filter((cl) =>
      cl.name.toLowerCase().includes(term),
    );
  }, [availableClasses, classSearch]);

  const upcomingClasses = useMemo(
    () => filteredClasses.filter((cl) => cl.status === "Upcoming"),
    [filteredClasses],
  );

  const inProgressClasses = useMemo(
    () => filteredClasses.filter((cl) => cl.status === "InProgress"),
    [filteredClasses],
  );

  const selectedClass = useMemo(
    () => availableClasses.find((cl) => cl.id === selectedClassId) ?? null,
    [availableClasses, selectedClassId],
  );

  useEffect(() => () => validationRequest.current?.abort(), []);

  function handleProgramChange(newProgramId: number | null) {
    setSelectedProgramId(newProgramId);
    setSelectedCourseId(null);
    setSelectedClassId(null);
    setCourseSearch("");
    setClassSearch("");
    if (file) {
      void validateFile(file, null);
    }
  }

  function handleCourseChange(newCourseId: number | null) {
    setSelectedCourseId(newCourseId);
    setSelectedClassId(null);
    setClassSearch("");
    if (file) {
      void validateFile(file, null);
    }
  }

  function handleClassChange(newClassId: number | null) {
    setSelectedClassId(newClassId);
    if (file) {
      void validateFile(file, newClassId);
    }
  }

  function selectFile(selected: File | undefined) {
    if (submitting.current) return;
    validationRequest.current?.abort();
    validationRequest.current = null;
    payload.current = null;
    requestId.current = crypto.randomUUID();
    setValidating(false);
    setPreview(null);
    setError(null);
    setFile(null);

    if (!selected) return;
    setFile(selected);
    requestId.current = crypto.randomUUID();
    void validateFile(selected, selectedClassId);
  }

  async function downloadTemplate() {
    const blob = await studentImportsApi.template({
      params: { language: getLanguage() },
    });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = "student_import_template.xlsx";
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    URL.revokeObjectURL(url);
    toast.success(<UiNotice message={{ key: "hopeRep:downloaded" }} />);
  }

  async function validateFile(target?: File, targetClassId?: number | null) {
    const current = target ?? file;
    const classId = targetClassId !== undefined ? targetClassId : selectedClassId;
    if (!current || submitting.current) return;
    validationRequest.current?.abort();
    const controller = new AbortController();
    validationRequest.current = controller;
    payload.current = null;
    setPreview(null);
    setError(null);
    setValidating(true);

    try {
      const result = await studentImportsApi.validate(current, classId, {
        signal: controller.signal,
      });

      if (controller.signal.aborted || validationRequest.current !== controller)
        return;

      setPreview(result);

      if (
        result.totalRows > 0 &&
        result.totalRows <= 500 &&
        result.errorCount === 0 &&
        result.validCount === result.totalRows &&
        result.rows.length === result.totalRows &&
        result.rows.every(
          (row) => row.isValid && row.fullName?.trim() && row.email?.trim(),
        )
      ) {
        payload.current = {
          clientRequestId: requestId.current ?? crypto.randomUUID(),
          fileName: current.name,
          classId: classId ?? null,
          rows: result.rows.map((row) => ({
            sourceRowNumber: row.rowNumber,
            fullName: row.fullName!.trim(),
            email: row.email!.trim(),
            phone: row.phone?.trim() || null,
          })),
        };
      }
    } catch (cause) {
      if (
        !controller.signal.aborted &&
        validationRequest.current === controller
      ) {
        setError(cause);
      }
    } finally {
      if (validationRequest.current === controller) setValidating(false);
    }
  }

  async function submitForReview() {
    if (!payload.current || submitting.current) return;
    if (!selectedClassId) {
      toast.error(<UiNotice message={{ key: "hopeRep:selectClassRequired" }} />);
      return;
    }
    payload.current.classId = selectedClassId;
    submitting.current = true;
    setError(null);
    try {
      const batch = await submit.mutateAsync(payload.current);
      toast.success(<UiNotice message={{ key: "hopeRep:submitted" }} />);
      navigate(`/hope-school-rep/import/history/${batch.id}`, {
        replace: true,
      });
    } catch (cause) {
      setError(cause);
    } finally {
      submitting.current = false;
    }
  }

  function handleBackToUpload() {
    validationRequest.current?.abort();
    validationRequest.current = null;
    payload.current = null;
    requestId.current = null;
    setPreview(null);
    setError(null);
    setFile(null);
  }

  const canSubmit =
    Boolean(selectedClassId) &&
    preview &&
    preview.totalRows > 0 &&
    preview.totalRows <= 500 &&
    preview.errorCount === 0 &&
    preview.validCount === preview.totalRows &&
    preview.rows.length === preview.totalRows &&
    preview.rows.every(
      (row) => row.isValid && row.fullName?.trim() && row.email?.trim(),
    );

  // Existing accounts are reused; rows already in the class or deactivated are skipped on submit.
  const accountCounts = {
    existing:
      preview?.rows.filter((row) => row.accountStatus === "Existing").length ??
      0,
    skipped:
      preview?.rows.filter(
        (row) =>
          row.accountStatus === "AlreadyInClass" ||
          row.accountStatus === "Inactive",
      ).length ?? 0,
  };

  const steps = [
    { num: 1, label: tr("hopeRep:uploadStep"), icon: FileUp },
    { num: 2, label: tr("hopeRep:previewStep"), icon: ListChecks },
  ];
  const currentStep = preview ? 2 : 1;

  return (
    <div className="space-y-6 pb-12">
      {/* Back link & Header */}
      <div>
        <Link
          to="/hope-school-rep/import/history"
          className="inline-flex items-center gap-1.5 text-xs font-semibold text-ink-muted transition-colors hover:text-ink mb-2"
        >
          <History size={14} />
          <span>{tr("hopeRep:importHistory")}</span>
        </Link>
        <PageHeader
          eyebrow={tr("hopeRep:schoolEyebrow")}
          title={tr("hopeRep:importStudents")}
          description={tr("hopeRep:importDescription")}
        />
      </div>

      {/* Target Class Selection Card (3-Tier Cascade: Program -> Course -> Class) */}
      <div className="rounded-2xl border border-line bg-surface p-5 shadow-xs">
        <div className="flex items-start gap-3">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-brand-50 text-brand-700">
            <School className="h-5 w-5" />
          </div>
          <div>
            <h2 className="text-sm font-bold text-ink">
              {tr("hopeRep:targetClassHeading")} <span className="text-rose-500">*</span>
            </h2>
            <p className="mt-0.5 text-xs text-ink-muted">
              {tr("hopeRep:targetClassDescription")}
            </p>
          </div>
        </div>

        {/* Error State with Retry Button when no cached programs */}
        {programsLookupQuery.isError && programs.length === 0 ? (
          <div className="mt-4 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 rounded-xl border border-rose-200 bg-rose-50/60 p-3.5 text-xs text-rose-900">
            <div className="flex items-center gap-2">
              <AlertCircle className="h-4 w-4 shrink-0 text-rose-600" />
              <span>{tr("hopeRep:classLookupFailed")}</span>
            </div>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => void programsLookupQuery.refetch()}
              disabled={programsLookupQuery.isFetching}
              className="shrink-0 h-8 gap-1.5 text-xs border-rose-300 hover:bg-rose-100/50"
            >
              <RefreshCw
                className={cn(
                  "h-3.5 w-3.5",
                  programsLookupQuery.isFetching && "animate-spin",
                )}
              />
              <span>{tr("hopeRep:retry")}</span>
            </Button>
          </div>
        ) : (
          <>
            {/* Inline warning banner when refetch fails but cached programs are available */}
            {programsLookupQuery.isError && programs.length > 0 && (
              <div className="mt-4 flex items-center justify-between gap-2 rounded-xl border border-amber-200 bg-amber-50/70 px-3.5 py-2.5 text-xs text-amber-900">
                <div className="flex items-center gap-2">
                  <AlertCircle className="h-4 w-4 shrink-0 text-amber-600" />
                  <span>{tr("hopeRep:classLookupFailed")}</span>
                </div>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={() => void programsLookupQuery.refetch()}
                  disabled={programsLookupQuery.isFetching}
                  className="h-7 px-2.5 text-xs text-amber-900 hover:bg-amber-100/80"
                >
                  <RefreshCw
                    className={cn(
                      "mr-1.5 h-3 w-3",
                      programsLookupQuery.isFetching && "animate-spin",
                    )}
                  />
                  <span>{tr("hopeRep:retry")}</span>
                </Button>
              </div>
            )}

            {/* Cascading 3-step dropdowns */}
            <div className="mt-4 grid grid-cols-1 md:grid-cols-3 gap-3">
              {/* Level 1: Program */}
              <div>
                <label
                  htmlFor="select-program"
                  className="block text-xs font-semibold text-ink-muted mb-1.5"
                >
                  {tr("hopeRep:levelProgram")} <span className="text-rose-500">*</span>
                </label>
                <select
                  id="select-program"
                  aria-label={tr("hopeRep:levelProgram")}
                  value={selectedProgramId ?? ""}
                  onChange={(e) =>
                    handleProgramChange(
                      e.target.value ? Number(e.target.value) : null,
                    )
                  }
                  disabled={
                    submit.isPending ||
                    validating ||
                    programsLookupQuery.isLoading
                  }
                  className="h-10 w-full rounded-xl border border-line bg-white px-3 text-xs font-semibold text-ink focus:border-brand-600 focus:outline-none disabled:bg-slate-50 disabled:text-ink-muted"
                >
                  <option value="">{tr("hopeRep:selectProgramPlaceholder")}</option>
                  {programs.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name}
                    </option>
                  ))}
                </select>
              </div>

              {/* Level 2: Course */}
              <div>
                <label
                  htmlFor="select-course"
                  className="block text-xs font-semibold text-ink-muted mb-1.5"
                >
                  {tr("hopeRep:levelCourse")} <span className="text-rose-500">*</span>
                </label>
                {availableCourses.length > 4 && (
                  <div className="relative mb-1.5">
                    <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 text-ink-muted h-3.5 w-3.5" />
                    <input
                      type="text"
                      aria-label={tr("hopeRep:searchPlaceholderCourse")}
                      placeholder={tr("hopeRep:searchPlaceholderCourse")}
                      value={courseSearch}
                      onChange={(e) => setCourseSearch(e.target.value)}
                      disabled={!selectedProgramId}
                      className="h-8 w-full rounded-lg border border-line bg-slate-50/70 pl-8 pr-2.5 text-xs text-ink placeholder:text-ink-muted/70 focus:bg-white focus:border-brand-600 focus:outline-none"
                    />
                  </div>
                )}
                <select
                  id="select-course"
                  aria-label={tr("hopeRep:levelCourse")}
                  value={selectedCourseId ?? ""}
                  onChange={(e) =>
                    handleCourseChange(
                      e.target.value ? Number(e.target.value) : null,
                    )
                  }
                  disabled={
                    submit.isPending ||
                    validating ||
                    !selectedProgramId ||
                    availableCourses.length === 0
                  }
                  className="h-10 w-full rounded-xl border border-line bg-white px-3 text-xs font-semibold text-ink focus:border-brand-600 focus:outline-none disabled:bg-slate-50 disabled:text-ink-muted"
                >
                  <option value="">
                    {!selectedProgramId
                      ? tr("hopeRep:selectProgramFirstOption")
                      : availableCourses.length === 0
                        ? tr("hopeRep:noCoursesAvailable")
                        : filteredCourses.length === 0
                          ? tr("hopeRep:noCoursesFound")
                          : tr("hopeRep:selectCoursePlaceholder")}
                  </option>
                  {filteredCourses.map((c) => {
                    const openCount = (c.classes ?? []).filter(
                      (cl) =>
                        cl.status === "Upcoming" || cl.status === "InProgress",
                    ).length;
                    const openCountLabel =
                      openCount > 0
                        ? tr("hopeRep:openClassesCount", { count: openCount })
                        : tr("hopeRep:noOpenClasses");
                    return (
                      <option key={c.id} value={c.id}>
                        {c.name} {openCountLabel}
                      </option>
                    );
                  })}
                </select>
              </div>

              {/* Level 3: Class */}
              <div>
                <label
                  htmlFor="select-class"
                  className="block text-xs font-semibold text-ink-muted mb-1.5"
                >
                  {tr("hopeRep:levelClass")} <span className="text-rose-500">*</span>
                </label>
                {availableClasses.length > 4 && (
                  <div className="relative mb-1.5">
                    <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 text-ink-muted h-3.5 w-3.5" />
                    <input
                      type="text"
                      aria-label={tr("hopeRep:searchPlaceholderClass")}
                      placeholder={tr("hopeRep:searchPlaceholderClass")}
                      value={classSearch}
                      onChange={(e) => setClassSearch(e.target.value)}
                      disabled={!selectedCourseId}
                      className="h-8 w-full rounded-lg border border-line bg-slate-50/70 pl-8 pr-2.5 text-xs text-ink placeholder:text-ink-muted/70 focus:bg-white focus:border-brand-600 focus:outline-none"
                    />
                  </div>
                )}
                <select
                  id="select-class"
                  aria-label={tr("hopeRep:levelClass")}
                  value={selectedClassId ?? ""}
                onChange={(e) =>
                  handleClassChange(
                    e.target.value ? Number(e.target.value) : null,
                  )
                }
                disabled={
                  submit.isPending ||
                  validating ||
                  !selectedCourseId ||
                  availableClasses.length === 0
                }
                className="h-10 w-full rounded-xl border border-line bg-white px-3 text-xs font-semibold text-ink focus:border-brand-600 focus:outline-none disabled:bg-slate-50 disabled:text-ink-muted"
              >
                <option value="">
                  {!selectedCourseId
                    ? tr("hopeRep:selectCourseFirst")
                    : availableClasses.length === 0
                      ? tr("hopeRep:noClassesAvailable")
                      : filteredClasses.length === 0
                        ? tr("hopeRep:noClassesFound")
                        : tr("hopeRep:selectClassPlaceholder")}
                </option>
                {upcomingClasses.length > 0 && (
                  <optgroup label={tr("hopeRep:upcomingGroup")}>
                    {upcomingClasses.map((cl) => {
                      const remainingSeats = Math.max(
                        0,
                        cl.capacity - cl.activeEnrollmentsCount,
                      );
                      const isFull = cl.activeEnrollmentsCount >= cl.capacity;
                      const startDateStr = cl.startDate
                        ? formatDate(cl.startDate)
                        : "";
                      const label = isFull
                        ? `${tr("hopeRep:fullCapacityBadge")} ${cl.name} (${cl.activeEnrollmentsCount}/${cl.capacity})`
                        : `${cl.name} — ${startDateStr ? `${tr("hopeRep:startsOn", { date: startDateStr })} — ` : ""}${tr("hopeRep:seatsAvailable", { remaining: remainingSeats, capacity: cl.capacity })}`;
                      return (
                        <option key={cl.id} value={cl.id} disabled={isFull}>
                          {label}
                        </option>
                      );
                    })}
                  </optgroup>
                )}
                {inProgressClasses.length > 0 && (
                  <optgroup label={tr("hopeRep:inProgressGroup")}>
                    {inProgressClasses.map((cl) => {
                      const remainingSeats = Math.max(
                        0,
                        cl.capacity - cl.activeEnrollmentsCount,
                      );
                      const isFull = cl.activeEnrollmentsCount >= cl.capacity;
                      const label = isFull
                        ? `${tr("hopeRep:fullCapacityBadge")} ${cl.name} (${cl.activeEnrollmentsCount}/${cl.capacity})`
                        : `${cl.name} — ${tr("hopeRep:inProgressLabel")} — ${tr("hopeRep:seatsAvailable", { remaining: remainingSeats, capacity: cl.capacity })}`;
                      return (
                        <option key={cl.id} value={cl.id} disabled={isFull}>
                          {label}
                        </option>
                      );
                    })}
                  </optgroup>
                )}
              </select>
            </div>
          </div>
        </>
      )}

      {/* Selected Class Summary Badge */}
        {selectedClass && (
          <div className="mt-4 flex flex-wrap items-center gap-4 rounded-xl border border-brand-100 bg-brand-50/40 px-4 py-3 text-xs text-ink">
            <div className="flex items-center gap-1.5 font-semibold text-brand-900">
              <GraduationCap className="h-4 w-4 text-brand-700" />
              <span>{selectedClass.name}</span>
            </div>
            <div className="text-ink-muted">
              {tr("hopeRep:courseLabel")}{" "}
              <span className="font-medium text-ink">
                {selectedCourse?.name}
              </span>
            </div>
            <div className="text-ink-muted">
              {tr("hopeRep:programLabel")}{" "}
              <span className="font-medium text-ink">
                {selectedProgram?.name}
              </span>
            </div>
            {selectedClass.startDate && (
              <div className="flex items-center gap-1 text-ink-muted">
                <Calendar className="h-3.5 w-3.5 text-ink-subtle" />
                <span>
                  {tr("hopeRep:startDateLabel")}{" "}
                  <strong className="text-ink">
                    {formatDate(selectedClass.startDate)}
                  </strong>
                </span>
              </div>
            )}
            {selectedClass.endDate && (
              <div className="text-ink-muted">
                <span>
                  {tr("hopeRep:endDateLabel")}{" "}
                  <strong className="text-ink">
                    {formatDate(selectedClass.endDate)}
                  </strong>
                </span>
              </div>
            )}
            <div className="flex items-center gap-1 text-ink-muted">
              <Users className="h-3.5 w-3.5 text-ink-subtle" />
              <span>
                {tr("hopeRep:enrollmentCountLabel")}{" "}
                <strong className="text-ink">
                  {selectedClass.activeEnrollmentsCount}
                </strong>{" "}
                / {selectedClass.capacity}{" "}
                <span className="text-emerald-700 font-medium">
                  ({tr("hopeRep:seatsAvailable", { remaining: Math.max(0, selectedClass.capacity - selectedClass.activeEnrollmentsCount), capacity: selectedClass.capacity })})
                </span>
              </span>
              {selectedClass.activeEnrollmentsCount >=
                selectedClass.capacity && (
                <span className="ml-1 font-semibold text-rose-600">
                  {tr("hopeRep:classFull", {
                    capacity: selectedClass.capacity,
                  })}
                </span>
              )}
            </div>
          </div>
        )}
      </div>

      {/* Step Indicator Wizard */}
      <div className="rounded-xl border border-line bg-surface p-4 shadow-sm">
        <div className="flex items-center justify-center gap-6 sm:gap-10 max-w-xl mx-auto">
          {steps.map((step, idx) => {
            const isCompleted = currentStep > step.num;
            const isCurrent = currentStep === step.num;
            const Icon = step.icon;

            return (
              <React.Fragment key={step.num}>
                {idx > 0 && (
                  <div
                    className={cn(
                      "h-0.5 w-24 sm:w-40 transition-colors",
                      currentStep >= step.num ? "bg-accent-600" : "bg-line",
                    )}
                  />
                )}
                <div className="flex flex-col items-center gap-1.5 text-center">
                  <div
                    className={cn(
                      "flex h-9 w-9 items-center justify-center rounded-full text-xs font-bold transition-all",
                      isCompleted
                        ? "bg-emerald-600 text-white shadow-xs"
                        : isCurrent
                          ? "bg-brand-700 text-white ring-4 ring-brand-100 shadow-sm"
                          : "bg-slate-100 text-ink-muted",
                    )}
                  >
                    {isCompleted ? <Check size={16} /> : <Icon size={16} />}
                  </div>
                  <span
                    className={cn(
                      "text-xs font-semibold",
                      isCurrent
                        ? "text-brand-700 font-bold"
                        : isCompleted
                          ? "text-emerald-700"
                          : "text-ink-muted",
                    )}
                  >
                    {step.label}
                  </span>
                </div>
              </React.Fragment>
            );
          })}
        </div>
      </div>

      {/* General Error Notice in Step 2 */}
      {preview && error ? <ImportRequestError error={error} /> : null}

      {/* Step 1: Upload */}
      {!preview && (
        <ImportDropZone
          onFileSelected={selectFile}
          isValidating={validating}
          onDownloadTemplate={downloadTemplate}
          serverError={error ? <ImportRequestError error={error} /> : null}
          onClearServerError={() => setError(null)}
        />
      )}

      {/* Step 2: Preview & Submit */}
      {preview && (
        <ImportPreviewTable
          fileName={file?.name || "student_list.xlsx"}
          summary={{
            totalRows: preview.totalRows,
            validCount: preview.validCount,
            errorCount: preview.errorCount,
          }}
          rows={preview.rows}
          isConfirming={submit.isPending}
          onBack={handleBackToUpload}
          validRowNote={tr("hopeRep:readySubmit")}
          validNotice={{
            title: tr("hopeRep:allValid"),
            body: (
              <>
                {tr("hopeRep:previewReady", { count: preview.validCount })}
                {accountCounts.existing + accountCounts.skipped > 0 && (
                  <span className="mt-1 block font-semibold">
                    {tr("imports:accountSummary", accountCounts)}
                  </span>
                )}
              </>
            ),
          }}
          errorNotice={(errorCount) => ({
            title: tr("hopeRep:rowsInvalid"),
            body: <>{tr("hopeRep:previewInvalid", { count: errorCount })}</>,
          })}
          headerAction={
            <Button
              variant="primary"
              icon={submit.isPending ? Loader2 : Send}
              onClick={() => void submitForReview()}
              disabled={!canSubmit || submit.isPending}
              className="w-full sm:ml-auto sm:w-auto"
            >
              {submit.isPending
                ? tr("hopeRep:submitting")
                : tr("hopeRep:submitReview")}
            </Button>
          }
          footerActions={
            <Button
              variant="primary"
              icon={submit.isPending ? Loader2 : Send}
              onClick={() => void submitForReview()}
              disabled={!canSubmit || submit.isPending}
              className="w-full sm:w-auto"
            >
              {submit.isPending
                ? tr("hopeRep:submitting")
                : tr("hopeRep:submitReview")}
            </Button>
          }
        />
      )}
    </div>
  );
}
