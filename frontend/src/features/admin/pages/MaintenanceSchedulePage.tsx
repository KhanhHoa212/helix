import { useId, useState, type ReactNode } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowRight, ChevronDown, Clock, ExternalLink } from "lucide-react";
import {
  Button,
  ConfirmDialog,
  Field,
  PageHeader,
  buttonClassName,
  fieldControlClassName,
} from "@/components/ui";
import { ErrorState, SkeletonState } from "@/components/common/AsyncStates";
import {
  MaintenanceNoticeCard,
  addMinutes,
  defaultWindow,
  formatMaintenanceDay,
  formatVietnamTime,
  fromVietnamInput,
  maintenanceApi,
  maintenanceQueryKeys,
  quickStarts,
  scheduleStatus,
  shiftEnd,
  toVietnamInput,
  type MaintenanceSchedule,
} from "@/features/maintenance";
import { normalizeApiError } from "@/shared/api/apiError";
import { useTranslation } from "@/shared/i18n";
import { cn } from "@/shared/utils/cn";
import { toast } from "@/shared/utils/toast";

// Wall clock, read from handlers only so components stay pure.
const readClock = (): number => Date.now();

const MAX_MESSAGE_LENGTH = 500;
const MAX_LEAD_MS = 90 * 24 * 60 * 60 * 1000;
const MAX_DURATION_MS = 7 * 24 * 60 * 60 * 1000;
const TIME_OPTIONS = Array.from({ length: 96 }, (_, i) => {
  const h = String(Math.floor(i / 4)).padStart(2, "0");
  const m = String((i % 4) * 15).padStart(2, "0");
  return `${h}:${m}`;
});
const DURATIONS = [
  { key: "m30", minutes: 30 },
  { key: "h1", minutes: 60 },
  { key: "h2", minutes: 120 },
  { key: "h4", minutes: 240 },
] as const;

interface FormValues {
  startDate: string;
  startHour: string;
  startMinute: string;
  endDate: string;
  endHour: string;
  endMinute: string;
  message: string;
}

function splitIso(iso: string) {
  const { date, time } = toVietnamInput(iso);
  return { date, hour: time.slice(0, 2), minute: time.slice(3, 5) };
}

function initialValues(
  schedule: MaintenanceSchedule,
  template: string,
  nowMs: number,
): FormValues {
  const status = scheduleStatus(schedule, nowMs);
  const useSaved =
    (status === "upcoming" || status === "running") &&
    schedule.startsAt &&
    schedule.endsAt;
  const window = useSaved
    ? { startIso: schedule.startsAt as string, endIso: schedule.endsAt as string }
    : defaultWindow(nowMs);
  const start = splitIso(window.startIso);
  const end = splitIso(window.endIso);
  return {
    startDate: start.date,
    startHour: start.hour,
    startMinute: start.minute,
    endDate: end.date,
    endHour: end.hour,
    endMinute: end.minute,
    message: schedule.message ?? template,
  };
}

const startIsoOf = (v: FormValues): string | null =>
  v.startDate ? fromVietnamInput(v.startDate, `${v.startHour}:${v.startMinute}`) : null;
const endIsoOf = (v: FormValues): string | null =>
  v.endDate ? fromVietnamInput(v.endDate, `${v.endHour}:${v.endMinute}`) : null;

type ValidationKey =
  | "required"
  | "endBeforeStart"
  | "endInPast"
  | "startTooFar"
  | "tooLong"
  | "messageTooLong";

function validate(values: FormValues, nowMs: number): ValidationKey | null {
  const startIso = startIsoOf(values);
  const endIso = endIsoOf(values);
  if (!startIso || !endIso) return "required";
  const start = Date.parse(startIso);
  const end = Date.parse(endIso);
  if (Number.isNaN(start) || Number.isNaN(end)) return "required";
  if (end <= start) return "endBeforeStart";
  if (end <= nowMs) return "endInPast";
  if (start > nowMs + MAX_LEAD_MS) return "startTooFar";
  if (end - start > MAX_DURATION_MS) return "tooLong";
  if (values.message.trim().length > MAX_MESSAGE_LENGTH) return "messageTooLong";
  return null;
}

function TimeSelect({
  id,
  value,
  label,
  onChange,
}: {
  id: string;
  value: string;
  label: string;
  onChange: (value: string) => void;
}) {
  const options = TIME_OPTIONS.includes(value)
    ? TIME_OPTIONS
    : [...TIME_OPTIONS, value].sort();
  return (
    <span className="relative w-[124px] shrink-0">
      <Clock
        className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-muted"
        aria-hidden="true"
      />
      <select
        id={id}
        aria-label={label}
        className={cn(
          fieldControlClassName,
          "appearance-none pl-9 pr-8 font-medium tabular-nums",
        )}
        value={value}
        onChange={(event) => onChange(event.target.value)}
      >
        {options.map((option) => (
          <option key={option} value={option}>
            {option}
          </option>
        ))}
      </select>
      <ChevronDown
        className="pointer-events-none absolute right-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-muted"
        aria-hidden="true"
      />
    </span>
  );
}

// The active chip swaps classes instead of overriding them with `!`: the dark
// themes remap `.text-brand-700` / `.bg-brand-50`, not their important variants.
const chipBase =
  "h-8 rounded-full border px-3 text-xs font-medium disabled:cursor-not-allowed disabled:opacity-50";
const chipClass = `${chipBase} border-line bg-surface text-ink hover:border-brand-400 hover:text-brand-700`;
const chipActiveClass = `${chipBase} border-brand-500 bg-brand-50 text-brand-700`;

function MomentPanel({
  label,
  iso,
  children,
  chips,
  error,
}: {
  label: string;
  iso: string | null;
  children: ReactNode;
  chips: ReactNode;
  error: string;
}) {
  const { t: commonT } = useTranslation("common");
  return (
    <div
      className="grid min-w-0 content-start gap-3 rounded-xl border border-line bg-surface-muted/60 p-4"
      role="group"
      aria-label={label}
    >
      <div className="text-xs font-semibold uppercase tracking-wide text-ink-muted">
        {label}
      </div>
      <div>
        <div className="text-2xl font-semibold tabular-nums text-ink">
          {iso ? formatVietnamTime(iso) : "--:--"}
        </div>
        <div className="text-sm text-ink-muted">
          {iso ? formatMaintenanceDay(commonT, iso) : "\u00a0"}
        </div>
      </div>
      <div className="flex min-w-0 flex-wrap gap-2">{children}</div>
      <div className="flex flex-wrap gap-2">{chips}</div>
      {error ? (
        <p role="alert" className="m-0 text-sm text-[var(--red-700)]">
          {error}
        </p>
      ) : null}
    </div>
  );
}

function SideCard({
  title,
  description,
  children,
}: {
  title: string;
  description: string;
  children: ReactNode;
}) {
  return (
    <section className="min-w-0 overflow-visible rounded-2xl border border-line bg-surface">
      <div className="border-b border-line px-[21px] py-[18px]">
        <h2 className="m-0 text-[17px] font-bold text-ink">{title}</h2>
        <p className="mb-0 mt-1.5 text-[13px] text-ink-muted">{description}</p>
      </div>
      {children}
    </section>
  );
}

function HowToCard() {
  const { t } = useTranslation("admin");
  return (
    <SideCard
      title={t("maintenance.howTitle")}
      description={t("maintenance.howDescription")}
    >
      <ol className="m-0 list-decimal space-y-2 px-[21px] py-5 pl-[41px] text-sm text-ink">
        <li>{t("maintenance.howStep1")}</li>
        <li>{t("maintenance.howStep2")}</li>
        <li>{t("maintenance.howStep3")}</li>
      </ol>
    </SideCard>
  );
}

function ScheduleForm({
  schedule,
  onReload,
}: {
  schedule: MaintenanceSchedule;
  onReload: () => void;
}) {
  const { t } = useTranslation("admin");
  const baseId = useId();
  const ids = {
    startDate: `${baseId}-start-date`,
    start: `${baseId}-start`,
    endDate: `${baseId}-end-date`,
    end: `${baseId}-end`,
    message: `${baseId}-message`,
    counter: `${baseId}-counter`,
  };
  const queryClient = useQueryClient();
  // Sampled in handlers, not during render, so the check stays pure.
  const [nowMs, setNowMs] = useState(readClock);
  const [values, setValues] = useState<FormValues>(() =>
    initialValues(schedule, t("maintenance.defaultMessage"), nowMs),
  );
  const [confirmCancel, setConfirmCancel] = useState(false);
  const [conflict, setConflict] = useState(false);
  const [serverError, setServerError] = useState("");

  const set = (patch: Partial<FormValues>) => {
    setNowMs(readClock());
    setValues((current) => ({ ...current, ...patch }));
  };

  const setStart = (patch: Partial<FormValues>) => {
    const next = { ...values, ...patch };
    const prevIso = startIsoOf(values);
    const nextIso = startIsoOf(next);
    const endIso = endIsoOf(values);
    if (prevIso && nextIso && endIso) {
      const end = splitIso(shiftEnd(prevIso, nextIso, endIso));
      set({
        ...patch,
        endDate: end.date,
        endHour: end.hour,
        endMinute: end.minute,
      });
    } else {
      set(patch);
    }
  };
  const startFromIso = (iso: string) => {
    const start = splitIso(iso);
    setStart({
      startDate: start.date,
      startHour: start.hour,
      startMinute: start.minute,
    });
  };
  const endFromIso = (iso: string) => {
    const end = splitIso(iso);
    set({ endDate: end.date, endHour: end.hour, endMinute: end.minute });
  };

  const validationKey = validate(values, nowMs);
  const validationText = validationKey
    ? t(`maintenance.validation.${validationKey}`)
    : "";
  const startError =
    validationKey === "startTooFar" || validationKey === "required"
      ? validationText
      : "";
  const endError =
    validationKey === "endBeforeStart" ||
    validationKey === "endInPast" ||
    validationKey === "tooLong"
      ? validationText
      : "";
  const messageError = validationKey === "messageTooLong" ? validationText : "";
  const startIso = startIsoOf(values);
  const endIso = endIsoOf(values);

  const refresh = async () => {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: maintenanceQueryKeys.schedule }),
      queryClient.invalidateQueries({ queryKey: maintenanceQueryKeys.upcoming }),
    ]);
  };

  const handleFailure = (error: unknown) => {
    const normalized = normalizeApiError(error);
    if (normalized.status === 409) {
      setConflict(true);
      setServerError("");
    } else {
      setServerError(normalized.message);
    }
  };

  const saveMutation = useMutation({
    mutationFn: () =>
      maintenanceApi.saveSchedule({
        expectedVersion: schedule.version,
        startsAt: startIso as string,
        endsAt: endIso as string,
        message: values.message.trim() || null,
      }),
    onSuccess: async () => {
      setConflict(false);
      setServerError("");
      toast.success(t("maintenance.saved"));
      await refresh();
    },
    onError: handleFailure,
  });

  const cancelMutation = useMutation({
    mutationFn: () =>
      maintenanceApi.cancelSchedule({ expectedVersion: schedule.version }),
    onSuccess: async () => {
      setConfirmCancel(false);
      setConflict(false);
      setServerError("");
      toast.success(t("maintenance.cancelled"));
      await refresh();
    },
    onError: (error) => {
      setConfirmCancel(false);
      handleFailure(error);
    },
  });

  const submit = (event: React.FormEvent) => {
    event.preventDefault();
    const now = readClock();
    setNowMs(now);
    if (validate(values, now)) return;
    saveMutation.mutate();
  };

  const previewWindow = validationKey
    ? null
    : {
        startsAt: startIso as string,
        endsAt: endIso as string,
      };
  const trimmedLength = values.message.trim().length;

  const quick = quickStarts(nowMs);
  const status = scheduleStatus(schedule, nowMs);
  const canCancel = status === "upcoming" || status === "running";
  const durationMs =
    startIso && endIso ? Date.parse(endIso) - Date.parse(startIso) : null;

  return (
    <div className="grid items-start gap-6 xl:grid-cols-[minmax(0,1fr)_360px]">
      <section className="min-w-0 overflow-visible rounded-2xl border border-line bg-surface">
        <div className="border-b border-line px-[21px] py-[18px]">
          <div className="min-w-0">
            <h2 className="m-0 text-[17px] font-bold text-ink">
              {t("maintenance.formTitle")}
            </h2>
            <p className="mb-0 mt-1.5 text-[13px] text-ink-muted">
              {t("maintenance.formDescription")}
            </p>
          </div>
        </div>
        <form className="grid gap-5 px-[21px] py-5" onSubmit={submit} noValidate>
          <div className="grid items-stretch gap-4 md:grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)]">
            <MomentPanel
              label={t("maintenance.startLabel")}
              iso={startIso}
              error={startError}
              chips={quick.map((chip) => (
                <button
                  key={chip.key}
                  type="button"
                  className={chipClass}
                  disabled={chip.disabled}
                  onClick={() => startFromIso(chip.iso)}
                >
                  {t(`maintenance.quick.${chip.key}`)}
                </button>
              ))}
            >
              <input
                id={ids.startDate}
                aria-label={t("maintenance.startDate")}
                type="date"
                className={cn(fieldControlClassName, "!w-auto min-w-[140px] flex-1")}
                value={values.startDate}
                onChange={(event) => setStart({ startDate: event.target.value })}
              />
              <TimeSelect
                id={ids.start}
                value={`${values.startHour}:${values.startMinute}`}
                label={t("maintenance.startHour")}
                onChange={(time) =>
                  setStart({ startHour: time.slice(0, 2), startMinute: time.slice(3, 5) })
                }
              />
            </MomentPanel>
            <div className="hidden items-center justify-center text-ink-subtle md:flex">
              <ArrowRight className="h-5 w-5" aria-hidden="true" />
            </div>
            <MomentPanel
              label={t("maintenance.endLabel")}
              iso={endIso}
              error={endError}
              chips={DURATIONS.map((duration) => {
                const active =
                  durationMs !== null && durationMs === duration.minutes * 60000;
                return (
                  <button
                    key={duration.key}
                    type="button"
                    className={active ? chipActiveClass : chipClass}
                    disabled={!startIso}
                    aria-pressed={active}
                    onClick={() =>
                      startIso &&
                      endFromIso(addMinutes(startIso, duration.minutes))
                    }
                  >
                    {t(`maintenance.duration.${duration.key}`)}
                  </button>
                );
              })}
            >
              <input
                id={ids.endDate}
                aria-label={t("maintenance.endDate")}
                type="date"
                className={cn(fieldControlClassName, "!w-auto min-w-[140px] flex-1")}
                value={values.endDate}
                onChange={(event) => set({ endDate: event.target.value })}
              />
              <TimeSelect
                id={ids.end}
                value={`${values.endHour}:${values.endMinute}`}
                label={t("maintenance.endHour")}
                onChange={(time) =>
                  set({ endHour: time.slice(0, 2), endMinute: time.slice(3, 5) })
                }
              />
            </MomentPanel>
          </div>
          <Field
            label={t("maintenance.message")}
            hint={t("maintenance.messageHint")}
            labelSuffix={
              <span id={ids.counter} className="text-xs text-ink-subtle">
                {trimmedLength}/{MAX_MESSAGE_LENGTH}
              </span>
            }
          >
            <textarea
              id={ids.message}
              aria-label={t("maintenance.message")}
              aria-describedby={ids.counter}
              rows={4}
              className={fieldControlClassName}
              value={values.message}
              onChange={(event) => set({ message: event.target.value })}
            />
          </Field>
          {messageError ? (
            <p role="alert" className="m-0 text-sm text-[var(--red-700)]">
              {messageError}
            </p>
          ) : null}

          {serverError ? (
            <p role="alert" className="m-0 text-sm text-[var(--red-700)]">
              {serverError}
            </p>
          ) : null}
          {conflict ? (
            <div
              role="alert"
              className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-line-dark bg-surface-muted px-4 py-3 text-sm text-ink"
            >
              <span>{t("maintenance.conflict")}</span>
              <Button variant="outline" size="sm" onClick={onReload}>
                {t("maintenance.reload")}
              </Button>
            </div>
          ) : null}

          <div className="flex flex-wrap items-center gap-3 border-t border-line pt-5">
            <Button
              type="submit"
              isLoading={saveMutation.isPending}
              disabled={Boolean(validationKey) || cancelMutation.isPending}
            >
              {t("maintenance.save")}
            </Button>
            {canCancel ? (
              <Button
                variant="outline"
                disabled={saveMutation.isPending}
                onClick={() => setConfirmCancel(true)}
              >
                {t("maintenance.cancel")}
              </Button>
            ) : null}
          </div>
        </form>
      </section>

      <aside className="grid min-w-0 gap-6 xl:sticky xl:top-24">
        <SideCard
          title={t("maintenance.preview")}
          description={t("maintenance.previewDescription")}
        >
          <div className="px-[21px] py-5">
            {previewWindow ? (
              <MaintenanceNoticeCard
                state="dismissible"
                started={false}
                startsAt={previewWindow.startsAt}
                endsAt={previewWindow.endsAt}
                nowMs={nowMs}
                className="w-full"
              />
            ) : (
              <p className="m-0 rounded-xl border border-dashed border-line px-4 py-3 text-sm text-[var(--red-700)]">
                {validationText}
              </p>
            )}
            <a
              href="/maintenance?preview=1"
              target="_blank"
              rel="noreferrer"
              className={buttonClassName({
                variant: "outline",
                size: "md",
                className: "mt-3 w-full justify-center",
              })}
            >
              {t("maintenance.viewPage")}
              <ExternalLink size={14} aria-hidden="true" />
            </a>
          </div>
        </SideCard>
        <HowToCard />
      </aside>
      <ConfirmDialog
        isOpen={confirmCancel}
        title={t("maintenance.cancelTitle")}
        description={t("maintenance.cancelDescription")}
        confirmLabel={t("maintenance.cancelConfirm")}
        isPending={cancelMutation.isPending}
        onConfirm={() => cancelMutation.mutate()}
        onClose={() => setConfirmCancel(false)}
      />
    </div>
  );
}

export default function MaintenanceSchedulePage() {
  const { t } = useTranslation("admin");
  const scheduleQuery = useQuery({
    queryKey: maintenanceQueryKeys.schedule,
    queryFn: maintenanceApi.getSchedule,
  });
  const schedule = scheduleQuery.data;

  return (
    <>
      <PageHeader
        eyebrow={t("maintenance.eyebrow")}
        title={t("maintenance.title")}
        description={t("maintenance.description")}
      />
      {scheduleQuery.isLoading ? <SkeletonState /> : null}
      {scheduleQuery.isError ? (
        <ErrorState
          error={scheduleQuery.error}
          onRetry={() => void scheduleQuery.refetch()}
        />
      ) : null}
      {schedule ? (
        <ScheduleForm
          key={`${schedule.version ?? "none"}|${scheduleQuery.dataUpdatedAt}`}
          schedule={schedule}
          onReload={() => void scheduleQuery.refetch()}
        />
      ) : null}

    </>
  );
}
