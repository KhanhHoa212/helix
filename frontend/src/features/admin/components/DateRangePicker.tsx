import {
  createContext,
  useContext,
  useMemo,
  useState,
  type Dispatch,
  type SetStateAction,
} from "react";
import { Popover } from "@base-ui/react/popover";
import { enGB, vi } from "date-fns/locale";
import {
  CalendarDays,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  X,
} from "lucide-react";
import {
  DayPicker,
  type DateRange,
  type MonthCaptionProps,
} from "react-day-picker";
import "react-day-picker/style.css";
import { Button } from "@/components/ui";
import { cn } from "@/shared/utils/cn";
import { formatDate } from "@/shared/utils/date";
import { useTranslation } from "@/shared/i18n";

interface DateRangePickerProps {
  from: string;
  to: string;
  onChange: (range: { from: string; to: string }) => void;
}

interface DateRangePickerContextValue {
  months: string[];
  years: number[];
  setVisibleMonth: Dispatch<SetStateAction<Date>>;
  selectMonthLabel: string;
  selectYearLabel: string;
  prevMonthLabel: string;
  nextMonthLabel: string;
}

const DateRangePickerContext =
  createContext<DateRangePickerContextValue | null>(null);

function DateRangeMonthCaption({
  calendarMonth,
  className,
}: MonthCaptionProps) {
  const context = useContext(DateRangePickerContext);
  if (!context) {
    throw new Error("DateRangeMonthCaption requires its picker context.");
  }

  const month = calendarMonth.date;
  return (
    <div
      className={cn(
        className,
        "flex w-full items-center justify-between gap-1",
      )}
    >
      <button
        type="button"
        onClick={() =>
          context.setVisibleMonth((current) => addMonths(current, -1))
        }
        aria-label={context.prevMonthLabel}
        title={context.prevMonthLabel}
        className="flex h-7 w-7 cursor-pointer items-center justify-center rounded-md border border-line bg-white text-ink-muted shadow-2xs transition-colors hover:border-slate-300 hover:bg-slate-50 hover:text-ink focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-brand-600"
      >
        <ChevronLeft size={14} />
      </button>

      <div className="flex items-center gap-1.5">
        <label className="relative">
          <span className="sr-only">{context.selectMonthLabel}</span>
          <select
            value={month.getMonth()}
            onChange={(event) =>
              context.setVisibleMonth(
                (current) =>
                  new Date(
                    current.getFullYear(),
                    Number(event.target.value),
                    1,
                  ),
              )
            }
            className="h-7 max-w-[115px] cursor-pointer appearance-none rounded-md border border-line bg-white py-0.5 pl-2 pr-5 text-xs font-medium capitalize text-ink shadow-2xs outline-none transition-colors hover:border-brand-300 focus-visible:ring-1 focus-visible:ring-brand-600"
          >
            {context.months.map((name, monthIndex) => (
              <option value={monthIndex} key={monthIndex}>
                {name}
              </option>
            ))}
          </select>
          <ChevronDown
            size={12}
            aria-hidden="true"
            className="pointer-events-none absolute right-1.5 top-1/2 -translate-y-1/2 text-ink-muted"
          />
        </label>
        <label className="relative">
          <span className="sr-only">{context.selectYearLabel}</span>
          <select
            value={month.getFullYear()}
            onChange={(event) =>
              context.setVisibleMonth(
                (current) =>
                  new Date(Number(event.target.value), current.getMonth(), 1),
              )
            }
            className="h-7 w-[68px] cursor-pointer appearance-none rounded-md border border-line bg-white py-0.5 pl-2 pr-5 text-xs font-medium text-ink shadow-2xs outline-none transition-colors hover:border-brand-300 focus-visible:ring-1 focus-visible:ring-brand-600"
          >
            {context.years.map((year) => (
              <option value={year} key={year}>
                {year}
              </option>
            ))}
          </select>
          <ChevronDown
            size={12}
            aria-hidden="true"
            className="pointer-events-none absolute right-1.5 top-1/2 -translate-y-1/2 text-ink-muted"
          />
        </label>
      </div>

      <button
        type="button"
        onClick={() =>
          context.setVisibleMonth((current) => addMonths(current, 1))
        }
        aria-label={context.nextMonthLabel}
        title={context.nextMonthLabel}
        className="flex h-7 w-7 cursor-pointer items-center justify-center rounded-md border border-line bg-white text-ink-muted shadow-2xs transition-colors hover:border-slate-300 hover:bg-slate-50 hover:text-ink focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-brand-600"
      >
        <ChevronRight size={14} />
      </button>
    </div>
  );
}

function parseCalendarDate(value: string): Date | undefined {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!match) return undefined;

  const [, year, month, day] = match;
  const date = new Date(Number(year), Number(month) - 1, Number(day));
  if (
    date.getFullYear() !== Number(year) ||
    date.getMonth() !== Number(month) - 1 ||
    date.getDate() !== Number(day)
  ) {
    return undefined;
  }

  return date;
}

function toDateInputValue(date: Date): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function addMonths(date: Date, amount: number): Date {
  return new Date(date.getFullYear(), date.getMonth() + amount, 1);
}

function startOfMonth(date: Date): Date {
  return new Date(date.getFullYear(), date.getMonth(), 1);
}

function getCalendarMonths(range: DateRange | undefined) {
  const start = startOfMonth(range?.from ?? new Date());
  const selectedEndMonth = range?.to ? startOfMonth(range.to) : undefined;
  const end =
    selectedEndMonth && selectedEndMonth.getTime() !== start.getTime()
      ? selectedEndMonth
      : addMonths(start, 1);

  return { start, end };
}

function getYearOptions(visibleMonth: Date, currentYear: number): number[] {
  const startYear = Math.min(currentYear - 100, visibleMonth.getFullYear());
  const endYear = Math.max(currentYear + 10, visibleMonth.getFullYear());

  return Array.from(
    { length: endYear - startYear + 1 },
    (_, index) => startYear + index,
  );
}

function createDateRange(from: string, to: string): DateRange | undefined {
  const start = parseCalendarDate(from);
  if (!start) return undefined;

  return { from: start, to: parseCalendarDate(to) };
}

const calendarClassNames = {
  root: "rdp-root users-date-range-calendar mx-auto text-sm text-ink",
  months: "rdp-months flex flex-col gap-5 sm:flex-row sm:gap-5",
  month: "rdp-month w-full space-y-2",
  month_caption:
    "rdp-month_caption mb-2 flex h-8 items-center justify-between font-semibold text-ink px-0.5",
  month_grid: "rdp-month_grid w-full border-collapse",
  weekdays: "rdp-weekdays",
  weekday:
    "rdp-weekday h-7 text-center text-[11px] font-semibold text-ink-muted uppercase tracking-wider",
  week: "rdp-week",
  day: "rdp-day p-0 text-center align-middle relative",
  day_button:
    "rdp-day_button mx-auto text-xs font-medium text-ink transition-all hover:bg-brand-50 hover:text-brand-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-600 rounded-lg",
  outside: "rdp-outside text-ink-subtle opacity-30",
  disabled: "rdp-disabled text-ink-muted opacity-25 cursor-not-allowed",
};

const incompleteRangeModifierClassNames = {
  incompleteStart: "rdp-range_start",
};

export function DateRangePicker({ from, to, onChange }: DateRangePickerProps) {
  const { t, i18n } = useTranslation("admin");
  const locale = i18n.resolvedLanguage === "vi" ? vi : enGB;
  const localeCode = i18n.resolvedLanguage === "vi" ? "vi-VN" : "en-GB";
  const [open, setOpen] = useState(false);
  const [draftRange, setDraftRange] = useState<DateRange | undefined>(() =>
    createDateRange(from, to),
  );
  const [fromMonth, setFromMonth] = useState(
    () => getCalendarMonths(createDateRange(from, to)).start,
  );
  const [toMonth, setToMonth] = useState(
    () => getCalendarMonths(createDateRange(from, to)).end,
  );

  const handleOpenChange = (nextOpen: boolean) => {
    if (nextOpen) {
      const currentRange = createDateRange(from, to);
      const months = getCalendarMonths(currentRange);
      setDraftRange(currentRange);
      setFromMonth(months.start);
      setToMonth(months.end);
    }
    setOpen(nextOpen);
  };

  const selectedFrom = parseCalendarDate(from);
  const displayValue = selectedFrom
    ? to && to !== from
      ? `${formatDate(from)} – ${formatDate(to)}`
      : formatDate(from)
    : t("users.dateRangePlaceholder");

  const currentYear = new Date().getFullYear();
  const fromYears = useMemo(
    () => getYearOptions(fromMonth, currentYear),
    [currentYear, fromMonth],
  );
  const toYears = useMemo(
    () => getYearOptions(toMonth, currentYear),
    [currentYear, toMonth],
  );
  const months = useMemo(() => {
    const formatter = new Intl.DateTimeFormat(localeCode, { month: "long" });
    return Array.from({ length: 12 }, (_, month) =>
      formatter.format(new Date(2024, month, 1)),
    );
  }, [localeCode]);

  const fromCaptionContext: DateRangePickerContextValue = {
    months,
    years: fromYears,
    setVisibleMonth: setFromMonth,
    selectMonthLabel: t("users.selectMonth"),
    selectYearLabel: t("users.selectYear"),
    prevMonthLabel: t("users.previousMonth"),
    nextMonthLabel: t("users.nextMonth"),
  };
  const toCaptionContext: DateRangePickerContextValue = {
    months,
    years: toYears,
    setVisibleMonth: setToMonth,
    selectMonthLabel: t("users.selectMonth"),
    selectYearLabel: t("users.selectYear"),
    prevMonthLabel: t("users.previousMonth"),
    nextMonthLabel: t("users.nextMonth"),
  };

  const handleApply = () => {
    if (!draftRange?.from) {
      onChange({ from: "", to: "" });
    } else {
      const end = draftRange.to ?? draftRange.from;
      onChange({
        from: toDateInputValue(draftRange.from),
        to: toDateInputValue(end),
      });
    }
    setOpen(false);
  };

  const handleClear = () => {
    setDraftRange(undefined);
    onChange({ from: "", to: "" });
  };

  const incompleteRangeModifiers =
    draftRange?.from && !draftRange.to
      ? { incompleteStart: draftRange.from }
      : undefined;

  const hasValue = Boolean(from || to);

  return (
    <Popover.Root open={open} onOpenChange={handleOpenChange}>
      <div className="relative inline-flex items-center text-left">
        <Popover.Trigger
          type="button"
          aria-haspopup="dialog"
          aria-expanded={open}
          aria-label={t("users.filterCreatedDateRange")}
          className={cn(
            "group flex h-[38px] items-center gap-2 rounded-md border text-xs shadow-2xs transition-colors pl-2.5",
            hasValue ? "pr-7" : "pr-2.5",
            hasValue
              ? "border-slate-300 bg-slate-50 font-medium text-slate-900"
              : open
                ? "border-brand-500 bg-white ring-2 ring-brand-500/15 text-slate-800"
                : "border-line bg-white text-ink hover:border-slate-400 hover:bg-slate-50/60",
          )}
        >
          <div className="flex items-center gap-1.5 min-w-0">
            <CalendarDays
              className={cn(
                "w-3.5 h-3.5 shrink-0 transition-colors",
                hasValue ? "text-brand-600" : "text-slate-400",
              )}
            />
            <span className="truncate max-w-[170px]">{displayValue}</span>
          </div>

          {!hasValue && (
            <ChevronDown
              className={cn(
                "w-3.5 h-3.5 text-slate-400 transition-transform duration-150",
                open && "rotate-180 text-brand-600",
              )}
            />
          )}
        </Popover.Trigger>

        {hasValue && (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              handleClear();
            }}
            aria-label={t("users.clearDateRange")}
            title={t("users.clearDateRange")}
            className="absolute right-2 top-1/2 -translate-y-1/2 cursor-pointer rounded p-0.5 text-slate-500 transition-colors hover:bg-slate-200/80 hover:text-slate-700"
          >
            <X className="w-3 h-3 stroke-[2.5]" />
          </button>
        )}
      </div>

      <Popover.Portal>
        <Popover.Positioner
          side="bottom"
          align="start"
          sideOffset={8}
          className="z-50"
        >
          <Popover.Popup className="w-[min(94vw,560px)] rounded-xl border border-line bg-white p-4 text-ink shadow-xl outline-none">
            <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 sm:gap-5">
              <DateRangePickerContext.Provider value={fromCaptionContext}>
                <DayPicker
                  aria-label={t("users.dateRangeTitle")}
                  mode="range"
                  selected={draftRange}
                  onSelect={setDraftRange}
                  resetOnSelect
                  month={fromMonth}
                  onMonthChange={setFromMonth}
                  hideNavigation
                  locale={locale}
                  weekStartsOn={1}
                  classNames={calendarClassNames}
                  modifiers={incompleteRangeModifiers}
                  modifiersClassNames={incompleteRangeModifierClassNames}
                  components={{ MonthCaption: DateRangeMonthCaption }}
                />
              </DateRangePickerContext.Provider>
              <DateRangePickerContext.Provider value={toCaptionContext}>
                <DayPicker
                  aria-label={t("users.dateRangeTitle")}
                  mode="range"
                  selected={draftRange}
                  onSelect={setDraftRange}
                  resetOnSelect
                  month={toMonth}
                  onMonthChange={setToMonth}
                  hideNavigation
                  locale={locale}
                  weekStartsOn={1}
                  classNames={calendarClassNames}
                  modifiers={incompleteRangeModifiers}
                  modifiersClassNames={incompleteRangeModifierClassNames}
                  components={{ MonthCaption: DateRangeMonthCaption }}
                />
              </DateRangePickerContext.Provider>
            </div>

            <div className="mt-4 flex items-center justify-between gap-3 border-t border-line pt-3">
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => setDraftRange(undefined)}
                disabled={!draftRange?.from}
                className="text-xs text-ink-muted hover:text-ink"
              >
                <X size={14} />
                {t("users.clearDateRange")}
              </Button>
              <div className="flex items-center gap-2">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => setOpen(false)}
                >
                  {t("users.cancelDateRange")}
                </Button>
                <Button type="button" size="sm" onClick={handleApply}>
                  {t("users.applyDateRange")}
                </Button>
              </div>
            </div>
          </Popover.Popup>
        </Popover.Positioner>
      </Popover.Portal>
    </Popover.Root>
  );
}
