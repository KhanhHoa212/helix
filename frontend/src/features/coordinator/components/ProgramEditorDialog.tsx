import { academicStatus } from "@/features/coordinator/utils/academicMessage";
import { getErrorMessage } from "@/shared/i18n/errorMessages";
import type { ApiError } from "@/shared/api/apiError";
import { useTranslation } from "@/shared/i18n";
import { useId, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { ChevronDown, GraduationCap } from "lucide-react";
import { Button, Field, Modal } from "@/components/ui";
import { programsApi } from "@/features/coordinator/api/programsApi";
import { invalidateAcademicOperations } from "@/features/coordinator/queryKeys";
import type {
  Program,
  ProgramDetail,
  ProgramInput,
  ProgramStatus,
} from "@/features/coordinator/types";
import { normalizeApiError } from "@/shared/api/apiError";
import { cn } from "@/shared/utils/cn";

type ProgramEditorSource = Pick<
  Program | ProgramDetail,
  | "id"
  | "name"
  | "description"
  | "startDate"
  | "endDate"
  | "hopeSchoolLink"
  | "status"
>;

interface ProgramEditorDialogProps {
  open: boolean;
  program?: ProgramEditorSource | null;
  onClose: () => void;
  onSaved?: (program: Program) => void;
}

interface ProgramFormState {
  name: string;
  description: string;
  startDate: string;
  endDate: string;
  hopeSchoolLink: string;
  status: ProgramStatus;
}

const blankProgram: ProgramFormState = {
  name: "",
  description: "",
  startDate: "",
  endDate: "",
  hopeSchoolLink: "",
  status: "Draft",
};

export default function ProgramEditorDialog(props: ProgramEditorDialogProps) {
  if (!props.open) return null;
  return (
    <ProgramEditorDialogContent
      key={props.program?.id ?? "new-program"}
      {...props}
    />
  );
}

function ProgramEditorDialogContent({
  open,
  program,
  onClose,
  onSaved,
}: ProgramEditorDialogProps) {
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const [form, setForm] = useState<ProgramFormState>(() =>
    program
      ? {
          name: program.name,
          description: program.description || "",
          startDate: program.startDate || "",
          endDate: program.endDate || "",
          hopeSchoolLink: program.hopeSchoolLink || "",
          status: program.status,
        }
      : blankProgram,
  );
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<ApiError | null>(null);
  const dateErrorId = useId();

  const datesRequired =
    !program ||
    Boolean(
      program.startDate || program.endDate || form.startDate || form.endDate,
    ) ||
    (form.status === "Active" && program.status !== "Active");

  const hasEitherDate = Boolean(form.startDate || form.endDate);
  const hasBothDates = Boolean(form.startDate && form.endDate);

  const dateRangeError =
    form.startDate && form.endDate && form.endDate < form.startDate
      ? t("academic:period.order")
      : datesRequired && hasEitherDate && !hasBothDates
        ? t("academic:period.both")
        : null;

  const nameError =
    form.name.trim().length > 200 ? t("academic:programs.nameMax") : undefined;
  const descriptionError =
    form.description.trim().length > 2000
      ? t("academic:fields.descriptionMax")
      : undefined;
  const referenceError =
    form.hopeSchoolLink.length > 255
      ? t("academic:programs.referenceMax")
      : undefined;

  const isFormValid =
    form.name.trim().length > 0 &&
    (!datesRequired || hasBothDates) &&
    !dateRangeError &&
    !nameError &&
    !descriptionError &&
    !referenceError;

  const submit = async () => {
    if (busy || !isFormValid) return;
    setBusy(true);
    setError(null);
    try {
      const input: ProgramInput = {
        ...form,
        name: form.name.trim(),
        description: form.description.trim() || null,
        startDate: form.startDate || null,
        endDate: form.endDate || null,
        hopeSchoolLink: form.hopeSchoolLink.trim() || null,
      };
      const saved = program
        ? await programsApi.update(program.id, input)
        : await programsApi.create(input);
      await invalidateAcademicOperations(queryClient);
      onSaved?.(saved);
      onClose();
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
            <GraduationCap size={20} />
          </span>
          <span className="block text-[17px] font-extrabold tracking-tight text-brand-950">
            {program
              ? t("academic:programs.edit")
              : t("academic:programs.create")}
          </span>
        </span>
      }
      description={
        program
          ? t("academic:programs.editIntro")
          : t("academic:programs.createIntro")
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
              : program
                ? t("academic:actions.saveChanges")
                : t("academic:programs.create")}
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
        {/* Row 1: Program name (Full width) */}
        <Field label={t("academic:programs.name")} required error={nameError}>
          <input
            placeholder={t("academic:programs.nameExample")}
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

        {/* Row 2: Dates (50% - 50%) */}
        <div className="space-y-1.5">
          <div className="grid grid-cols-2 gap-3.5 max-md:grid-cols-1">
            <Field label={t("academic:fields.start")} required={datesRequired}>
              <input
                type="date"
                aria-describedby={dateRangeError ? dateErrorId : undefined}
                aria-invalid={Boolean(dateRangeError)}
                value={form.startDate}
                required={datesRequired}
                disabled={program?.status === "Completed"}
                onChange={(event) =>
                  setForm((current) => ({
                    ...current,
                    startDate: event.target.value,
                  }))
                }
                className="h-[42px] min-h-[42px] w-full rounded-lg border border-slate-300 bg-white px-3.5 text-sm font-medium text-slate-900 transition-colors hover:border-slate-400 focus:border-brand-600 focus:outline-none focus:ring-4 focus:ring-brand-100 shadow-sm disabled:bg-slate-100 disabled:text-slate-400 [&::-webkit-calendar-picker-indicator]:cursor-pointer [&::-webkit-calendar-picker-indicator]:opacity-60 hover:[&::-webkit-calendar-picker-indicator]:opacity-100"
              />
            </Field>

            <Field label={t("academic:fields.end")} required={datesRequired}>
              <input
                type="date"
                aria-describedby={dateRangeError ? dateErrorId : undefined}
                min={form.startDate || undefined}
                aria-invalid={Boolean(dateRangeError)}
                value={form.endDate}
                required={datesRequired}
                disabled={program?.status === "Completed"}
                onChange={(event) =>
                  setForm((current) => ({
                    ...current,
                    endDate: event.target.value,
                  }))
                }
                className="h-[42px] min-h-[42px] w-full rounded-lg border border-slate-300 bg-white px-3.5 text-sm font-medium text-slate-900 transition-colors hover:border-slate-400 focus:border-brand-600 focus:outline-none focus:ring-4 focus:ring-brand-100 shadow-sm disabled:bg-slate-100 disabled:text-slate-400 [&::-webkit-calendar-picker-indicator]:cursor-pointer [&::-webkit-calendar-picker-indicator]:opacity-60 hover:[&::-webkit-calendar-picker-indicator]:opacity-100"
              />
            </Field>
          </div>

          {dateRangeError && (
            <p
              id={dateErrorId}
              role="alert"
              className="text-[12px] leading-[1.45] text-red-600 font-medium"
            >
              {dateRangeError}
            </p>
          )}
        </div>

        {/* Row 3: Status & School reference (50% - 50%) */}
        <div className="grid grid-cols-2 gap-3.5 max-md:grid-cols-1">
          <Field label={t("academic:fields.status")}>
            {program ? (
              <div className="relative">
                <span
                  className={cn(
                    "pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 h-2 w-2 rounded-full",
                    form.status === "Active"
                      ? "bg-emerald-500"
                      : form.status === "Completed"
                        ? "bg-purple-500"
                        : "bg-slate-400",
                  )}
                />
                <select
                  value={form.status}
                  disabled={program?.status === "Completed"}
                  onChange={(event) =>
                    setForm((current) => ({
                      ...current,
                      status: event.target.value as ProgramStatus,
                    }))
                  }
                  className="h-[42px] min-h-[42px] w-full appearance-none rounded-lg border border-slate-300 bg-white !pl-9 pr-9 text-sm font-semibold text-slate-900 transition-colors hover:border-slate-400 focus:border-brand-600 focus:outline-none focus:ring-4 focus:ring-brand-100 shadow-sm cursor-pointer disabled:bg-slate-100 disabled:text-slate-400"
                >
                  {(["Draft", "Active", "Completed"] as ProgramStatus[]).map(
                    (status) => (
                      <option key={status} value={status}>
                        {academicStatus(status)}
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
              <div className="flex h-[42px] min-h-[42px] w-full items-center justify-between rounded-lg border border-slate-200 bg-slate-50/70 px-3.5 text-sm">
                <div className="flex items-center gap-2">
                  <span className="h-2 w-2 rounded-full bg-slate-400" />
                  <span className="font-semibold text-slate-700">
                    {t("academic:status.Draft")}
                  </span>
                </div>
                <span className="text-xs font-medium text-slate-400">
                  {t("academic:actions.initial")}
                </span>
              </div>
            )}
          </Field>

          <Field
            label={t("academic:programs.reference")}
            error={referenceError}
          >
            <input
              placeholder={t("academic:programs.referenceExample")}
              value={form.hopeSchoolLink}
              maxLength={255}
              onChange={(event) =>
                setForm((current) => ({
                  ...current,
                  hopeSchoolLink: event.target.value,
                }))
              }
              className="h-[42px] min-h-[42px] w-full rounded-lg border border-slate-300 bg-white px-3.5 text-sm text-slate-900 placeholder:text-slate-400 placeholder:font-normal transition-colors hover:border-slate-400 focus:border-brand-600 focus:outline-none focus:ring-4 focus:ring-brand-100 shadow-sm"
            />
          </Field>
        </div>

        {/* Row 4: Description (Full width) */}
        <Field
          label={t("academic:fields.description")}
          error={descriptionError}
        >
          <textarea
            rows={3}
            maxLength={2000}
            placeholder={t("academic:programs.descriptionPlaceholder")}
            value={form.description}
            className="w-full rounded-lg border border-slate-300 bg-white p-3 text-sm text-slate-900 placeholder:text-slate-400 placeholder:font-normal resize-none leading-relaxed transition-colors hover:border-slate-400 focus:border-brand-600 focus:outline-none focus:ring-4 focus:ring-brand-100 shadow-sm"
            onChange={(event) =>
              setForm((current) => ({
                ...current,
                description: event.target.value,
              }))
            }
          />
        </Field>
      </fieldset>
    </Modal>
  );
}
