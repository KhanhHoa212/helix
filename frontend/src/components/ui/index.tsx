import React, {
  useEffect,
  useId,
  useRef,
  useState,
  type ButtonHTMLAttributes,
  type ComponentType,
  type KeyboardEvent,
  type ReactElement,
  type ReactNode,
  type RefObject,
  type SVGProps,
} from "react";
import { createPortal } from "react-dom";
import { i18n, useTranslation } from "@/shared/i18n";
import {
  X,
  Search,
  Inbox,
  CheckCircle2,
  AlertTriangle,
  Info,
  ChevronRight,
  UploadCloud,
  Loader2,
  LoaderCircle,
} from "lucide-react";
import { cn } from "@/shared/utils/cn";
import AutoGrowTextarea from "@/components/ui/AutoGrowTextarea";
import { toast as notify } from "@/shared/utils/toast";
import { DolphinSpinner } from "@/components/common/DolphinMascot";

const buttonBaseClasses =
  "inline-flex min-h-11 max-w-full cursor-pointer items-center justify-center gap-2 rounded-xl border border-solid border-transparent px-4 py-2 text-center text-sm font-semibold leading-5 no-underline transition-colors duration-150 md:min-h-10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-600 focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50";
const buttonVariantClasses: Record<string, string> = {
  primary:
    "border-brand-600 bg-brand-600 text-white shadow-2xs hover:enabled:border-brand-700 hover:enabled:bg-brand-700",
  secondary:
    "border-line-dark bg-surface text-ink hover:enabled:border-ink-subtle/60 hover:enabled:bg-surface-hover",
  outline:
    "border-line-dark bg-surface text-brand-700 hover:enabled:border-brand-300 hover:enabled:bg-brand-50",
  ghost:
    "border-transparent bg-transparent px-2 text-brand-700 hover:enabled:bg-brand-50",
  light: "border-line bg-surface text-brand-700 hover:enabled:bg-brand-50",
  danger:
    "border-[var(--red-700)] bg-[var(--red-700)] text-white hover:enabled:brightness-90",
};
const buttonSizeClasses: Record<string, string> = {
  sm: "min-h-9 px-3 py-1.5 text-xs md:min-h-9",
  md: "",
  lg: "min-h-12 px-5 py-[11px]",
};
const badgeToneClasses: Record<string, string> = {
  success: "border-[#c5e7d4] bg-[var(--green-100)] text-[var(--green-700)]",
  warning: "border-[#f0dc9d] bg-[var(--yellow-100)] text-[var(--yellow-800)]",
  danger: "border-[#efc7c5] bg-[var(--red-100)] text-[var(--red-700)]",
  info: "border-[#c5e1ef] bg-brand-100 text-brand-800",
  neutral: "border-[#dbe2e6] bg-[#edf1f3] text-ink-muted",
};
const noticeToneClasses: Record<string, string> = {
  info: "border-[#c6dfe9] border-l-brand-700 bg-brand-50 text-brand-900",
  danger:
    "border-[#efcbc8] border-l-[var(--red-700)] bg-[#fff7f6] text-[var(--red-700)]",
  success:
    "border-[#cbe8d7] border-l-[var(--green-700)] bg-[#f2fbf6] text-[var(--green-700)]",
  warning:
    "border-[#f1dea7] border-l-[#d18b00] bg-[#fffaf0] text-[var(--yellow-800)]",
};
const statusValuesByTone = {
  success: new Set([
    "active",
    "present",
    "completed",
    "returned",
    "success",
    "submitted",
    "published",
    "graded",
    "done",
  ]),
  warning: new Set([
    "pending",
    "late",
    "draft",
    "grading",
    "upcoming",
    "warning",
    "pastdue",
  ]),
  danger: new Set([
    "inactive",
    "absent",
    "error",
    "locked",
    "needsmentor",
    "dropped",
    "cancelled",
  ]),
  info: new Set(["info", "excused", "transferred", "inprogress"]),
};

type IconComponent = ComponentType<SVGProps<SVGSVGElement> & { size?: number }>;
type Tone = "success" | "warning" | "danger" | "info" | "neutral";

interface ButtonClassNameOptions {
  variant?: "primary" | "secondary" | "outline" | "ghost" | "light" | "danger";
  size?: "sm" | "md" | "lg";
  className?: string;
}

export function buttonClassName({
  variant = "primary",
  size = "md",
  className = "",
}: ButtonClassNameOptions = {}) {
  return cn(
    buttonBaseClasses,
    buttonVariantClasses[variant],
    buttonSizeClasses[size],
    className,
  );
}

interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  children: ReactNode;
  variant?: "primary" | "secondary" | "outline" | "ghost" | "light" | "danger";
  size?: "sm" | "md" | "lg";
  icon?: IconComponent | null;
  isLoading?: boolean;
  leadingIcon?: ReactNode;
  trailingIcon?: ReactNode;
}

export function Button({
  children,
  variant = "primary",
  size = "md",
  icon: Icon = null,
  isLoading = false,
  leadingIcon,
  trailingIcon,
  className = "",
  type = "button",
  ...props
}: ButtonProps) {
  const variantClass = variant === "outline" ? "outline" : variant;
  return (
    <button
      type={type}
      className={buttonClassName({ variant: variantClass, size, className })}
      {...props}
      disabled={isLoading || props.disabled}
    >
      {isLoading ? <DolphinSpinner size={17} /> : null}
      {!isLoading && Icon ? (
        // Callers pass Loader2 as the busy icon; show the mascot instead.
        Icon === Loader2 || Icon === LoaderCircle ? (
          <DolphinSpinner size={17} />
        ) : (
          <Icon size={17} aria-hidden="true" />
        )
      ) : null}
      {!isLoading && leadingIcon ? leadingIcon : null}
      <span className="inline-flex min-w-0 items-center justify-center gap-2 [&>svg]:shrink-0">
        {children}
      </span>
      {!isLoading && trailingIcon ? trailingIcon : null}
    </button>
  );
}

export function Badge({
  children,
  tone = "neutral",
  className,
}: {
  children: ReactNode;
  tone?: Tone;
  className?: string;
}) {
  return (
    <span
      className={cn(
        "inline-flex min-h-6 shrink-0 items-center justify-center whitespace-nowrap rounded-full border border-solid border-transparent px-2.5 py-0.5 text-xs font-semibold",
        badgeToneClasses[tone] || badgeToneClasses.neutral,
        className,
      )}
    >
      {children}
    </span>
  );
}

export function statusTone(status: unknown = ""): Tone {
  const value = String(status)
    .trim()
    .toLowerCase()
    .replace(/[\s_-]+/g, "");
  if (statusValuesByTone.success.has(value)) return "success";
  if (statusValuesByTone.warning.has(value)) return "warning";
  if (statusValuesByTone.danger.has(value)) return "danger";
  if (statusValuesByTone.info.has(value)) return "info";
  return "neutral";
}

export function formatStatusLabel(status: unknown = ""): string {
  const value = String(status).trim();
  const keys = {
    Active: "status.active",
    Inactive: "status.inactive",
    Pending: "status.pending",
    Draft: "status.draft",
    Archived: "status.archived",
    Completed: "status.completed",
    Done: "status.done",
    Cancelled: "status.cancelled",
    Upcoming: "status.upcoming",
    InProgress: "status.inProgress",
    Published: "status.published",
    Closed: "status.closed",
    PastDue: "status.pastDue",
    Submitted: "status.submitted",
    Graded: "status.graded",
    NotSubmitted: "status.notSubmitted",
    Withdrawn: "status.withdrawn",
    Returned: "status.returned",
    Transferred: "status.transferred",
    Present: "status.present",
    Absent: "status.absent",
    Late: "status.late",
    Excused: "status.excused",
  } as const;
  const key = keys[value as keyof typeof keys];
  if (key) return i18n.t(key);
  if (!value) return i18n.t("status.unknown");
  return value
    .replace(/[_-]+/g, " ")
    .replace(/([a-z0-9])([A-Z])/g, "$1 $2")
    .replace(/\s+/g, " ");
}

const statusDotClasses: Record<Tone, string> = {
  success: "bg-[var(--green-700)]",
  warning: "bg-[#d18b00]",
  danger: "bg-[var(--red-700)]",
  info: "bg-brand-600",
  neutral: "bg-ink-subtle",
};

export function StatusBadge({
  status,
  variant = "pill",
}: {
  status: unknown;
  variant?: "pill" | "dot";
}) {
  useTranslation();
  const tone = statusTone(status);
  const label = formatStatusLabel(status);

  if (variant === "dot") {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-ink">
        <span
          className={cn(
            "h-2 w-2 shrink-0 rounded-full",
            statusDotClasses[tone] || statusDotClasses.neutral,
          )}
          aria-hidden="true"
        />
        <span>{label}</span>
      </span>
    );
  }

  return <Badge tone={tone}>{label}</Badge>;
}

interface PageHeaderProps {
  eyebrow?: ReactNode;
  title: ReactNode;
  description?: ReactNode;
  actions?: ReactNode;
  breadcrumbs?: ReactNode;
  variant?: string;
  meta?: ReactNode;
  badge?: ReactNode;
}

export function PageHeader({
  eyebrow,
  title,
  description,
  actions,
  breadcrumbs,
  variant = "default",
  meta,
  badge,
}: PageHeaderProps) {
  return (
    <header
      className={cn(
        "relative mb-7 flex items-start justify-between gap-8 overflow-hidden",
        variant === "welcome" &&
          "hero-blue min-h-[220px] items-center border-y border-line px-8 py-9 text-white",
      )}
    >
      <div className="relative z-[1] min-w-0">
        {breadcrumbs ? (
          <div className="mb-2.5 text-xs text-ink-subtle">{breadcrumbs}</div>
        ) : null}
        {eyebrow ? (
          <div
            className={cn(
              "text-[10px] font-extrabold uppercase tracking-[0.12em] text-brand-700",
              variant === "welcome" && "text-white",
            )}
          >
            {eyebrow}
          </div>
        ) : null}
        <div className="mb-[9px] mt-1 flex flex-wrap items-center gap-3">
          <h1
            className={cn(
              "text-[clamp(28px,3vw,40px)] font-extrabold leading-[1.1] text-ink",
              variant === "welcome" && "text-white",
            )}
          >
            {title}
          </h1>
          {badge}
        </div>
        {description ? (
          <p
            className={cn(
              "m-0 max-w-[760px] leading-relaxed text-ink-muted",
              variant === "welcome" && "text-white",
            )}
          >
            {description}
          </p>
        ) : null}
        {meta ? <div className="mt-4">{meta}</div> : null}
      </div>
      {actions ? (
        <div className="relative z-[1] flex flex-wrap justify-end gap-2.5 pt-[7px]">
          {actions}
        </div>
      ) : null}
      {variant === "welcome" ? (
        <div
          className="pointer-events-none absolute inset-y-0 right-0 w-[38%] opacity-30"
          aria-hidden="true"
        >
          <i className="absolute bottom-[-20%] right-[8%] h-[86%] w-[34%] skew-y-[-8deg] border border-white/40" />
          <i className="absolute bottom-[-28%] right-[34%] h-[72%] w-[28%] skew-y-[9deg] border border-white/30" />
          <i className="absolute right-[14%] top-[15%] h-20 w-20 rounded-full border border-white/30" />
        </div>
      ) : null}
    </header>
  );
}

interface SectionProps {
  title?: ReactNode;
  description?: ReactNode;
  actions?: ReactNode;
  children: ReactNode;
  className?: string;
}

export function Section({
  title,
  description,
  actions,
  children,
  className = "",
}: SectionProps) {
  return (
    <section
      className={cn(
        "mb-6 overflow-visible rounded-2xl border border-line bg-surface",
        className,
      )}
    >
      {(title || actions) && (
        <div className="flex min-h-[70px] items-center justify-between gap-5 border-b border-line px-[21px] py-[18px]">
          <div>
            {title ? (
              <h2 className="m-0 text-[17px] font-bold text-ink">{title}</h2>
            ) : null}
            {description ? (
              <p className="mb-0 mt-1.5 text-[13px] text-ink-muted">
                {description}
              </p>
            ) : null}
          </div>
          {actions ? (
            <div className="flex items-center gap-2">{actions}</div>
          ) : null}
        </div>
      )}
      <div className="p-5">{children}</div>
    </section>
  );
}

interface MetricItem {
  label: string;
  value: ReactNode;
  note?: ReactNode;
  tone?: string;
}

export function MetricStrip({ items }: { items: MetricItem[] }) {
  return (
    <div
      className="mb-6 grid grid-cols-1 rounded-2xl border border-line bg-surface sm:grid-cols-2 lg:grid-cols-4"
      role="list"
    >
      {items.map((item) => (
        <div
          className="flex min-h-[126px] flex-col justify-center border-b border-line px-6 py-[22px] last:border-b-0 sm:border-r sm:[&:nth-child(2n)]:border-r-0 lg:border-b-0 lg:[&:nth-child(2n)]:border-r lg:last:border-r-0"
          key={item.label}
          role="listitem"
        >
          <div className="text-xs font-semibold text-ink-muted">
            {item.label}
          </div>
          <div className="my-2.5 text-[32px] font-extrabold leading-none text-brand-900">
            {item.value}
          </div>
          {item.note ? (
            <div
              className={cn(
                "text-[11px] text-ink-subtle",
                item.tone === "warning" && "text-[var(--yellow-800)]",
                item.tone === "danger" && "text-[var(--red-700)]",
                item.tone === "success" && "text-[var(--green-700)]",
              )}
            >
              {item.note}
            </div>
          ) : null}
        </div>
      ))}
    </div>
  );
}
export function Progress({
  value,
  label,
  compact = false,
}: {
  value: number;
  label?: string;
  compact?: boolean;
}) {
  const { t } = useTranslation();
  const safeValue = Math.min(100, Math.max(0, value));
  return (
    <div className="min-w-[120px]">
      {label ? (
        <div className="mb-[7px] flex items-center justify-between gap-3 text-[11px] text-ink-muted">
          <span>{label}</span>
          <strong className="text-brand-800">{safeValue}%</strong>
        </div>
      ) : null}
      <div
        className={cn(
          "h-2 overflow-hidden rounded-full bg-slate-100",
          compact && "h-1.5",
        )}
        role="progressbar"
        aria-label={label || t("states.progress")}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={safeValue}
      >
        <span
          className="block h-full bg-brand-600"
          style={{ width: `${safeValue}%` }}
        />
      </div>
    </div>
  );
}
export function SearchField({
  value,
  onChange,
  placeholder,
  className,
  inputClassName,
  size = "default",
  onClear,
}: {
  value: string;
  onChange?: (value: string) => void;
  placeholder?: string;
  className?: string;
  inputClassName?: string;
  size?: "default" | "sm";
  onClear?: () => void;
}) {
  const { t } = useTranslation();
  const isSm = size === "sm";

  return (
    <label
      className={cn(
        "relative flex min-w-[min(260px,100%)] flex-[1_1_320px] items-center",
        isSm && "h-[38px]",
        className,
      )}
    >
      <Search
        className={cn(
          "absolute left-3 text-ink-subtle pointer-events-none transition-colors",
          isSm ? "w-4 h-4 text-slate-400" : "size-[18px]",
        )}
        aria-hidden="true"
      />
      <input
        className={cn(
          isSm
            ? "h-[38px] w-full rounded-xl border border-line bg-white pl-9 text-xs font-medium text-ink placeholder:text-ink-subtle transition-colors shadow-2xs hover:border-slate-400 focus:border-brand-500 focus:outline-none focus:ring-2 focus:ring-brand-500/15 disabled:cursor-not-allowed disabled:bg-slate-100 disabled:text-ink-subtle"
            : `${fieldControlClassName} pl-10`,
          value && isSm && "pr-8",
          inputClassName,
        )}
        value={value}
        onChange={(e) => onChange?.(e.target.value)}
        placeholder={placeholder ?? t("actions.searchPlaceholder")}
        aria-label={placeholder ?? t("actions.searchPlaceholder")}
      />
      {value && isSm && (
        <button
          type="button"
          onClick={() => {
            onChange?.("");
            onClear?.();
          }}
          className="absolute right-2.5 top-1/2 -translate-y-1/2 cursor-pointer rounded p-0.5 text-slate-400 hover:bg-slate-100 hover:text-slate-600 transition-colors"
          aria-label={t("actions.clearSearch", {
            defaultValue: "Clear search",
          })}
          title={t("actions.clearSearch", { defaultValue: "Clear search" })}
        >
          <X className="w-3.5 h-3.5 stroke-[2.5]" />
        </button>
      )}
    </label>
  );
}

type TabItem = string | { key: string; label: ReactNode };

export function Tabs({
  items,
  active,
  onChange,
  label = "Content filters",
}: {
  items: TabItem[];
  active: string;
  onChange?: (key: string) => void;
  label?: string;
}) {
  const handleKeyDown = (
    event: KeyboardEvent<HTMLButtonElement>,
    index: number,
  ) => {
    if (!["ArrowLeft", "ArrowRight", "Home", "End"].includes(event.key)) return;
    event.preventDefault();
    const nextIndex =
      event.key === "Home"
        ? 0
        : event.key === "End"
          ? items.length - 1
          : (index + (event.key === "ArrowRight" ? 1 : -1) + items.length) %
            items.length;
    const next = items[nextIndex];
    onChange?.(typeof next === "string" ? next : next.key);
    const tabs =
      event.currentTarget.parentElement?.querySelectorAll('[role="tab"]');
    (tabs?.[nextIndex] as HTMLElement | undefined)?.focus();
  };
  return (
    <div
      className="mb-5 flex gap-7 overflow-x-auto border-b border-solid border-line [scrollbar-width:none]"
      role="tablist"
      aria-label={label}
    >
      {items.map((item, index) => {
        const key = typeof item === "string" ? item : item.key;
        const itemLabel = typeof item === "string" ? item : item.label;
        return (
          <button
            key={key}
            type="button"
            role="tab"
            aria-selected={active === key}
            tabIndex={active === key ? 0 : -1}
            className={cn(
              "relative min-h-[46px] flex-none border-0 bg-transparent px-0.5 py-0 text-[13px] font-bold text-ink-muted after:absolute after:inset-x-0 after:bottom-[-1px] after:h-[3px] after:bg-transparent after:content-['']",
              active === key && "text-brand-800 after:bg-brand-700",
            )}
            onKeyDown={(event) => handleKeyDown(event, index)}
            onClick={() => onChange?.(key)}
          >
            {itemLabel}
          </button>
        );
      })}
    </div>
  );
}

export interface DataTableColumn<T extends object> {
  key: keyof T | string;
  label: ReactNode;
  dataLabel?: string;
  render?: (row: T, index: number) => ReactNode;
  className?: string;
  headerClassName?: string;
  align?: "left" | "center" | "right";
  width?: string;
}

interface DataTableProps<T extends object> {
  columns: DataTableColumn<T>[];
  rows: T[];
  emptyTitle?: string;
  emptyText?: string;
  rowKey?: keyof T;
  tableLayout?: "auto" | "fixed";
}

export function DataTable<T extends object>({
  columns,
  rows,
  emptyTitle = "No data yet",
  emptyText = "Data will appear here when it is created.",
  rowKey,
  tableLayout,
}: DataTableProps<T>) {
  if (!rows?.length)
    return <EmptyState title={emptyTitle} description={emptyText} />;
  return (
    <div className="w-full overflow-x-auto border-y border-line bg-white">
      <table
        className={cn(
          "w-full min-w-[760px] border-collapse",
          tableLayout === "fixed" ? "table-fixed" : "table-auto",
        )}
      >
        <thead>
          <tr>
            {columns.map((col) => (
              <th
                className={cn(
                  "h-11 whitespace-nowrap border-0 border-b border-solid border-line bg-[#eef8f7] px-4 py-0 text-[10px] font-extrabold uppercase tracking-[0.07em] text-brand-900",
                  col.align === "right"
                    ? "text-right"
                    : col.align === "center"
                      ? "text-center"
                      : "text-left",
                  col.headerClassName,
                )}
                key={String(col.key)}
                style={col.width ? { width: col.width } : undefined}
              >
                {col.label}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row, index) => (
            <tr
              className="group last:[&>td]:border-b-0 hover:bg-[#f8fcfc]"
              key={
                rowKey
                  ? String(row[rowKey])
                  : String(
                      (row as Record<string, unknown>).id ??
                        (row as Record<string, unknown>).code ??
                        index,
                    )
              }
            >
              {columns.map((col) => (
                <td
                  className={cn(
                    "h-[68px] border-0 border-b border-solid border-line px-4 py-3 align-middle text-[13px] text-ink-muted transition-colors",
                    col.align === "right"
                      ? "text-right"
                      : col.align === "center"
                        ? "text-center"
                        : "text-left",
                    col.className,
                  )}
                  key={String(col.key)}
                  data-label={
                    typeof col.label === "string"
                      ? col.label
                      : col.dataLabel || ""
                  }
                  style={col.width ? { width: col.width } : undefined}
                >
                  {col.render
                    ? col.render(row, index)
                    : String(
                        (row as Record<string, unknown>)[String(col.key)] ?? "",
                      )}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function EmptyState({
  title = "No data yet",
  description,
  action,
}: {
  title?: string;
  description?: string;
  action?: ReactNode;
}) {
  return (
    <div className="grid min-h-[230px] place-content-center place-items-center p-[35px] text-center">
      <div
        className="grid h-[49px] w-[49px] place-items-center rounded-full bg-brand-50 text-brand-700"
        aria-hidden="true"
      >
        <Inbox size={24} />
      </div>
      <h3 className="mb-[7px] mt-[14px]">{title}</h3>
      {description ? (
        <p className="max-w-[430px] text-[13px]">{description}</p>
      ) : null}
      {action}
    </div>
  );
}

interface ModalProps {
  open: boolean;
  title: ReactNode;
  description?: ReactNode;
  onClose?: () => void;
  children: ReactNode;
  footer?: ReactNode;
  size?: "sm" | "md" | "lg";
  presentation?: "dialog" | "sheet" | "drawer";
  hideHeader?: boolean;
  contentClassName?: string;
  closeOnBackdrop?: boolean;
  compact?: boolean;
  overlayClassName?: string;
  dialogClassName?: string;
  initialFocusRef?: RefObject<HTMLElement | null>;
}

const mountedDialogs = new Set<HTMLElement>();
let modalScrollStyles: {
  bodyOverflow: string;
  bodyPaddingRight: string;
  rootOverflow: string;
  rootOverscroll: string;
} | null = null;

function topModal() {
  return [...document.querySelectorAll<HTMLElement>("[data-modal-dialog]")].at(
    -1,
  );
}

export function Modal({
  open,
  title,
  description,
  onClose,
  children,
  footer,
  size = "md",
  presentation = "dialog",
  hideHeader = false,
  contentClassName,
  closeOnBackdrop = true,
  compact = false,
  overlayClassName,
  dialogClassName,
  initialFocusRef,
}: ModalProps) {
  const { t } = useTranslation();
  const headingRef = useRef<HTMLHeadingElement>(null);
  const headingId = useId();
  const descriptionId = useId();
  const dialogRef = useRef<HTMLDivElement>(null);
  const returnFocusRef = useRef<HTMLElement | null>(null);
  const onCloseRef = useRef(onClose);
  useEffect(() => {
    onCloseRef.current = onClose;
  }, [onClose]);
  useEffect(() => {
    if (!open) return undefined;
    const dialog = dialogRef.current;
    if (!dialog) return undefined;
    returnFocusRef.current = document.activeElement as HTMLElement | null;
    const root = document.documentElement;
    if (mountedDialogs.size === 0) {
      const scrollbarWidth = Math.max(0, window.innerWidth - root.clientWidth);
      const currentBodyPadRight =
        parseFloat(getComputedStyle(document.body).paddingRight) || 0;
      modalScrollStyles = {
        bodyOverflow: document.body.style.overflow,
        bodyPaddingRight: document.body.style.paddingRight,
        rootOverflow: root.style.overflow,
        rootOverscroll: root.style.overscrollBehavior,
      };
      if (scrollbarWidth > 0) {
        document.body.style.paddingRight = `${currentBodyPadRight + scrollbarWidth}px`;
      }
      document.body.style.overflow = "hidden";
      root.style.overflow = "hidden";
      root.style.overscrollBehavior = "none";
    }
    mountedDialogs.add(dialog);
    const handler = (event: globalThis.KeyboardEvent) => {
      if (topModal() !== dialog) return;
      if (event.key === "Escape") {
        if (document.querySelector(`[data-dialog-owner="${headingId}"]`))
          return;
        event.preventDefault();
        onCloseRef.current?.();
        return;
      }
      if (event.key !== "Tab") return;
      const focusable = [
        ...(dialogRef.current?.querySelectorAll<HTMLElement>(
          'button:not(:disabled), input:not(:disabled), select:not(:disabled), textarea:not(:disabled), a[href], [tabindex]:not([tabindex="-1"])',
        ) ?? []),
        ...document.querySelectorAll<HTMLElement>(
          `[data-dialog-owner="${headingId}"] button:not(:disabled)`,
        ),
      ].filter(
        (element) =>
          element.tabIndex >= 0 &&
          !element.matches(":disabled") &&
          !element.closest("[inert]") &&
          element.getClientRects().length > 0 &&
          getComputedStyle(element).visibility !== "hidden",
      );
      if (!focusable.length) {
        event.preventDefault();
        headingRef.current?.focus({ preventScroll: true });
        return;
      }
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      if (
        event.shiftKey &&
        (document.activeElement === first ||
          !focusable.includes(document.activeElement as HTMLElement))
      ) {
        event.preventDefault();
        last.focus({ preventScroll: true });
      }
      if (
        !event.shiftKey &&
        (document.activeElement === last ||
          (!dialog.contains(document.activeElement) &&
            !focusable.includes(document.activeElement as HTMLElement)))
      ) {
        event.preventDefault();
        first.focus({ preventScroll: true });
      }
    };
    window.addEventListener("keydown", handler);
    (initialFocusRef?.current ?? headingRef.current)?.focus({
      preventScroll: true,
    });
    return () => {
      window.removeEventListener("keydown", handler);
      mountedDialogs.delete(dialog);
      if (mountedDialogs.size === 0 && modalScrollStyles) {
        document.body.style.overflow = modalScrollStyles.bodyOverflow;
        document.body.style.paddingRight = modalScrollStyles.bodyPaddingRight;
        root.style.overflow = modalScrollStyles.rootOverflow;
        root.style.overscrollBehavior = modalScrollStyles.rootOverscroll;
        modalScrollStyles = null;
      }
      const trigger = returnFocusRef.current;
      const remaining = topModal();
      if (remaining && (!trigger?.isConnected || !remaining.contains(trigger)))
        remaining
          .querySelector<HTMLElement>(
            "h2[tabindex], button:not(:disabled), [tabindex='0']",
          )
          ?.focus({ preventScroll: true });
      else if (trigger?.isConnected) trigger.focus({ preventScroll: true });
      else
        document
          .querySelector<HTMLElement>(
            'main button:not(:disabled), main a[href], main [tabindex="0"]',
          )
          ?.focus({ preventScroll: true });
    };
  }, [open, headingId, initialFocusRef]);
  if (!open) return null;
  const content = (
    <div
      className={cn(
        "fixed inset-0 z-[9999] flex overflow-hidden overscroll-none",
        presentation === "drawer"
          ? "justify-end bg-slate-950/25 p-0 backdrop-blur-[2px]"
          : presentation === "sheet"
            ? "flex items-end justify-center bg-slate-950/50 p-0 backdrop-blur-[3px] sm:p-4"
            : "items-center justify-center bg-slate-950/50 p-4 backdrop-blur-[3px] md:p-6",
        overlayClassName,
      )}
      role="presentation"
      onMouseDown={(e) =>
        closeOnBackdrop && e.target === e.currentTarget && onClose?.()
      }
    >
      <div
        ref={dialogRef}
        data-modal-dialog
        className={cn(
          "relative flex min-h-0 min-w-0 max-w-full flex-col overflow-hidden bg-surface shadow-[0_24px_64px_-16px_rgba(15,23,42,0.28)]",
          presentation === "drawer"
            ? "helix-drawer-panel h-full w-full max-w-[480px] border-l border-line sm:rounded-l-2xl"
            : presentation === "sheet"
              ? "max-h-[90dvh] w-full max-w-[580px] rounded-t-2xl border border-line sm:max-h-[min(90dvh,calc(100dvh-32px))] sm:rounded-2xl"
              : `max-h-[min(840px,calc(100dvh-32px))] rounded-2xl border border-line md:max-h-[min(840px,calc(100dvh-48px))] ${size === "lg" ? "w-[min(860px,100%)]" : size === "sm" ? "w-[min(440px,100%)]" : "w-[min(600px,100%)]"}`,
          dialogClassName,
        )}
        role="dialog"
        aria-modal="true"
        aria-labelledby={headingId}
        aria-describedby={description ? descriptionId : undefined}
      >
        {hideHeader ? (
          <h2 id={headingId} ref={headingRef} tabIndex={-1} className="sr-only">
            {title}
          </h2>
        ) : (
          <div
            className={cn(
              "z-[2] flex shrink-0 items-start justify-between gap-4 border-b border-line/80 bg-surface px-6 pb-4 pt-5",
              compact && "items-center px-5 py-3.5",
            )}
          >
            <div className="min-w-0 flex-1">
              <h2
                className="m-0 break-words text-lg font-bold leading-snug tracking-tight text-ink [overflow-wrap:anywhere]"
                id={headingId}
                tabIndex={-1}
                ref={headingRef}
              >
                {title}
              </h2>
              {description ? (
                <p
                  className="mb-0 mt-1 break-words text-sm leading-relaxed text-ink-muted [overflow-wrap:anywhere]"
                  id={descriptionId}
                >
                  {description}
                </p>
              ) : null}
            </div>
            <button
              type="button"
              className="inline-grid h-9 w-9 shrink-0 place-items-center rounded-xl border border-transparent bg-surface-muted/70 p-0 text-ink-muted transition-colors hover:bg-surface-hover hover:text-ink disabled:opacity-40"
              onClick={onClose}
              disabled={!onClose}
              aria-label={t("actions.closeDialog")}
            >
              <X size={18} aria-hidden="true" />
            </button>
          </div>
        )}
        <div
          data-modal-body
          className={cn(
            "min-h-0 min-w-0 flex-auto overflow-y-auto overscroll-contain px-6 py-5",
            contentClassName,
          )}
        >
          {children}
        </div>
        {footer ? (
          <div
            className={cn(
              "flex shrink-0 flex-wrap items-center justify-end gap-2.5 border-t border-line/80 bg-surface-muted/45 px-6 py-4",
              compact && "px-5 py-3",
            )}
          >
            {footer}
          </div>
        ) : null}
      </div>
    </div>
  );
  // Static route previews have no DOM. Keep their dialog markup renderable.
  return typeof document === "undefined"
    ? content
    : createPortal(content, document.body);
}

export function Toast({
  tone = "success",
  children,
  onClose,
  duration = 5000,
}: {
  tone?: "success" | "danger" | "warning" | "info";
  children: ReactNode;
  onClose?: () => void;
  duration?: number;
}) {
  const onCloseRef = useRef(onClose);
  const delivered = useRef<{
    children: ReactNode;
    tone: string;
    duration: number;
  } | null>(null);
  useEffect(() => {
    onCloseRef.current = onClose;
  }, [onClose]);
  useEffect(() => {
    const previous = delivered.current;
    if (
      previous &&
      previous.children === children &&
      previous.tone === tone &&
      previous.duration === duration
    )
      return;
    delivered.current = { children, tone, duration };
    notify[tone === "danger" ? "error" : tone](children, {
      duration: duration > 0 ? duration : Infinity,
    });
    // Consume the legacy single-message state immediately. The global toaster
    // now owns its lifetime, including after navigation; an old timer must never
    // clear a newer message. The ref also prevents StrictMode double delivery.
    onCloseRef.current?.();
  }, [children, duration, tone]);
  return null;
}
type FieldElementProps = {
  children?: ReactNode;
  className?: string;
  "aria-label"?: string;
  "aria-labelledby"?: string;
  "aria-describedby"?: string;
};

export const fieldControlClassName =
  "min-h-11 w-full rounded-xl border border-line-dark bg-surface px-3.5 py-2.5 text-sm text-ink transition-[border-color,box-shadow,background-color] placeholder:text-ink-subtle hover:border-ink-subtle/70 focus:border-brand-600 focus:outline-none focus:ring-2 focus:ring-brand-600/20 disabled:cursor-not-allowed disabled:bg-surface-muted disabled:text-ink-subtle";

export const filterControlClassName =
  "min-h-11 min-w-40 rounded-xl border border-line-dark bg-surface px-3.5 py-2.5 text-sm text-ink transition-[border-color,box-shadow,background-color] hover:border-ink-subtle/70 focus:border-brand-600 focus:outline-none focus:ring-2 focus:ring-brand-600/20 disabled:cursor-not-allowed disabled:bg-surface-muted disabled:text-ink-subtle";

function labelFieldControls(
  node: ReactNode,
  labelId: string,
  messageId?: string,
): ReactNode {
  if (!React.isValidElement(node)) return node;
  const element = node as ReactElement<FieldElementProps>;
  if (
    (typeof element.type === "string" &&
      ["input", "select", "textarea"].includes(element.type)) ||
    element.type === AutoGrowTextarea
  ) {
    const describedBy =
      [element.props["aria-describedby"], messageId]
        .filter(Boolean)
        .join(" ") || undefined;
    return React.cloneElement(element, {
      className: cn(
        fieldControlClassName,
        element.type === "select" && "helix-field-select pr-10",
        element.type === "textarea" && "resize-y",
        element.props.className,
      ),
      "aria-labelledby":
        element.props["aria-label"] || element.props["aria-labelledby"]
          ? element.props["aria-labelledby"]
          : labelId,
      "aria-describedby": describedBy,
    });
  }
  if (element.type === "label") return element;
  if (!element.props.children) return element;
  return React.cloneElement(
    element,
    undefined,
    React.Children.map(element.props.children, (child) =>
      labelFieldControls(child, labelId, messageId),
    ),
  );
}

export function Field({
  label,
  labelSuffix,
  required = false,
  error = "",
  hint = "",
  className = "",
  children,
}: {
  label: ReactNode;
  labelSuffix?: ReactNode;
  required?: boolean;
  error?: string;
  hint?: string;
  className?: string;
  children: ReactNode;
}) {
  const labelId = useId();
  const messageId = useId();
  const suffixId = useId();
  const hasMessage = Boolean(error || hint);
  const describedBy =
    [labelSuffix ? suffixId : undefined, hasMessage ? messageId : undefined]
      .filter(Boolean)
      .join(" ") || undefined;
  return (
    <div className={cn("grid min-w-0 content-start gap-1.5", className)}>
      <div className="flex items-baseline justify-between gap-2">
        <span id={labelId} className="text-sm font-semibold text-ink">
          {label}
          {required ? (
            <b className="text-[var(--red-700)]" aria-hidden="true">
              {" "}
              *
            </b>
          ) : null}
        </span>
        {labelSuffix ? (
          <span id={suffixId} className="text-xs text-ink-subtle">
            {labelSuffix}
          </span>
        ) : null}
      </div>
      {React.Children.map(children, (child) =>
        labelFieldControls(child, labelId, describedBy),
      )}
      {error ? (
        <span
          id={messageId}
          className="text-[12px] leading-[1.45] text-[var(--red-700)]"
          role="alert"
        >
          {error}
        </span>
      ) : hint ? (
        <span
          id={messageId}
          className="text-[12px] leading-[1.45] text-ink-subtle"
        >
          {hint}
        </span>
      ) : null}
    </div>
  );
}

export function UploadZone({
  title,
  description,
  accept = ".pdf,.doc,.docx,.ppt,.pptx,.xls,.xlsx,.csv,.txt,.mp4,.png,.jpg,.jpeg",
  maxSizeMb = 10,
  compact = false,
  disabled = false,
  className,
  onChange,
}: {
  title?: string;
  description?: string;
  accept?: string;
  maxSizeMb?: number;
  compact?: boolean;
  disabled?: boolean;
  className?: string;
  onChange?: (file: File | null) => void;
}) {
  const { t } = useTranslation();
  const [error, setError] = useState<{
    kind: "empty" | "types" | "size";
    value?: string | number;
  } | null>(null);
  const [selected, setSelected] = useState<File | null>(null);
  const [isDragging, setIsDragging] = useState(false);

  const processFile = (file: File) => {
    const extensions = accept
      .split(",")
      .map((value) => value.trim().toLowerCase())
      .filter((value) => value.startsWith("."));
    const extension = file.name.includes(".")
      ? `.${file.name.split(".").pop()?.toLowerCase()}`
      : "";
    if (!file.size) {
      setError({ kind: "empty" });
      setSelected(null);
      onChange?.(null);
      return;
    }
    if (extensions.length && !extensions.includes(extension)) {
      setError({ kind: "types", value: extensions.join(", ") });
      setSelected(null);
      onChange?.(null);
      return;
    }
    if (file.size > maxSizeMb * 1024 * 1024) {
      setError({ kind: "size", value: maxSizeMb });
      setSelected(null);
      onChange?.(null);
      return;
    }
    setError(null);
    setSelected(file);
    onChange?.(file);
  };

  const handleChange = (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;
    processFile(file);
    event.target.value = "";
  };

  const handleDragOver = (e: React.DragEvent<HTMLLabelElement>) => {
    e.preventDefault();
    e.stopPropagation();
    if (!disabled) setIsDragging(true);
  };

  const handleDragLeave = (e: React.DragEvent<HTMLLabelElement>) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragging(false);
  };

  const handleDrop = (e: React.DragEvent<HTMLLabelElement>) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragging(false);
    if (disabled) return;
    const file = e.dataTransfer.files?.[0];
    if (file) processFile(file);
  };

  return (
    <label
      onDragOver={handleDragOver}
      onDragLeave={handleDragLeave}
      onDrop={handleDrop}
      className={cn(
        "relative flex min-h-[190px] cursor-pointer flex-col items-center justify-center gap-2 rounded-xl border-2 border-dashed p-6 text-center transition-all duration-150",
        isDragging
          ? "border-brand-600 bg-brand-50/80 scale-[1.01]"
          : "border-brand-200/90 bg-surface-muted/60 hover:border-brand-500 hover:bg-brand-50/40",
        disabled && "opacity-50 cursor-not-allowed",
        "focus-within:ring-2 focus-within:ring-brand-600 focus-within:ring-offset-2",
        compact && "min-h-[110px] scale-100 gap-1 p-3 transition-colors",
        className,
      )}
    >
      <div
        className={cn(
          "flex h-11 w-11 items-center justify-center rounded-xl bg-brand-100/70 text-brand-700 mb-1 transition-transform",
          compact && "mb-0 h-8 w-8 rounded-lg",
        )}
      >
        <UploadCloud size={compact ? 20 : 24} />
      </div>
      <strong className="text-sm font-bold text-ink">
        {title ?? t("common:upload.title")}
      </strong>
      <span className="text-xs text-ink-muted">
        {description ?? t("common:upload.description")}
      </span>
      <small className="text-[11px] text-ink-subtle">
        {t("common:upload.supported", { formats: accept, size: maxSizeMb })}
      </small>
      <input
        className="pointer-events-none absolute opacity-0"
        type="file"
        accept={accept}
        disabled={disabled}
        onChange={handleChange}
      />
      {selected ? (
        <div
          className="mt-1 inline-flex max-w-full items-center gap-1.5 break-all rounded-lg bg-brand-100/70 px-2.5 py-1 text-xs font-semibold text-brand-900"
          role="status"
        >
          {t("common:upload.selected", { name: selected.name })}
        </div>
      ) : null}
      {error ? (
        <small className="text-xs font-medium text-red-700" role="alert">
          {error.kind === "empty"
            ? t("common:upload.empty")
            : error.kind === "types"
              ? t("common:upload.types", { types: error.value })
              : t("common:upload.size", { size: error.value })}
        </small>
      ) : null}
    </label>
  );
}

export function InlineNotice({
  tone = "info",
  title,
  children,
}: {
  tone?: "info" | "danger" | "success" | "warning";
  title: ReactNode;
  children?: ReactNode;
}) {
  const Icon =
    tone === "danger"
      ? AlertTriangle
      : tone === "success"
        ? CheckCircle2
        : Info;
  return (
    <div
      className={`mb-[18px] grid grid-cols-[auto_1fr] items-start gap-3 rounded-xl border border-solid border-l-[3px] px-4 py-3.5 ${noticeToneClasses[tone] || noticeToneClasses.info}`}
      role={tone === "danger" ? "alert" : "status"}
    >
      <Icon size={19} aria-hidden="true" />
      <div>
        <strong className="text-sm font-semibold">{title}</strong>
        {children ? (
          <p className="mb-0 mt-1 text-xs leading-relaxed text-inherit">
            {children}
          </p>
        ) : null}
      </div>
    </div>
  );
}

export function ListLink({
  title,
  meta,
  right,
  onClick,
}: {
  title: ReactNode;
  meta?: ReactNode;
  right?: ReactNode;
  onClick?: () => void;
}) {
  return (
    <button
      type="button"
      className="flex min-h-[62px] w-full items-center justify-between gap-4 border-0 border-b border-line bg-transparent px-1 py-3 text-left text-ink-muted transition-colors last:border-b-0 hover:bg-brand-50"
      onClick={onClick}
    >
      <span className="grid min-w-0 gap-1">
        <strong className="text-[13px] text-ink">{title}</strong>
        {meta ? (
          <small className="text-[11px] text-ink-subtle">{meta}</small>
        ) : null}
      </span>
      <span className="flex shrink-0 items-center gap-2 text-xs">
        {right}
        <ChevronRight size={18} />
      </span>
    </button>
  );
}

// Compatibility primitives for feature modules that predate the shared UI redesign.
// They reuse the current design tokens and can be removed once those feature pages
// are migrated to Section/Modal/Field.
export function Card({
  children,
  className = "",
  ...props
}: React.HTMLAttributes<HTMLDivElement>) {
  return (
    <div
      className={cn("rounded-2xl border border-line bg-surface p-6", className)}
      {...props}
    >
      {children}
    </div>
  );
}

export const Input = React.forwardRef<
  HTMLInputElement,
  React.InputHTMLAttributes<HTMLInputElement> & {
    label?: string;
    error?: string;
  }
>(function Input({ label, error, id, className = "", ...props }, ref) {
  return (
    <label className="grid w-full gap-1.5 text-left">
      {label ? (
        <span className="text-[13px] font-semibold text-ink">{label}</span>
      ) : null}
      <input
        ref={ref}
        id={id}
        className={cn(
          fieldControlClassName,
          error && "border-[var(--red-700)]",
          className,
        )}
        aria-invalid={error ? true : undefined}
        {...props}
      />
      {error ? (
        <span className="text-xs text-[var(--red-700)]">{error}</span>
      ) : null}
    </label>
  );
});

export function ConfirmDialog({
  isOpen,
  title,
  description,
  confirmLabel,
  cancelLabel,
  isPending = false,
  onConfirm,
  onClose,
}: {
  isOpen: boolean;
  title: string;
  description: ReactNode;
  confirmLabel?: string;
  cancelLabel?: string;
  tone?: "danger" | "warning" | "primary";
  isPending?: boolean;
  onConfirm: () => void;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  return (
    <Modal
      open={isOpen}
      title={title}
      description={description}
      onClose={isPending ? undefined : onClose}
      footer={
        <>
          <Button variant="outline" disabled={isPending} onClick={onClose}>
            {cancelLabel ?? t("common:actions.cancel")}
          </Button>
          <Button variant="danger" isLoading={isPending} onClick={onConfirm}>
            {confirmLabel ?? t("common:actions.confirm")}
          </Button>
        </>
      }
    >
      <span className="sr-only">{t("common:confirmation.required")}</span>
    </Modal>
  );
}

export function SlidePanel({
  isOpen,
  onClose,
  title,
  children,
}: {
  isOpen: boolean;
  onClose: () => void;
  title: ReactNode;
  children: ReactNode;
  className?: string;
  width?: string;
}) {
  return (
    <Modal open={isOpen} title={title} onClose={onClose} size="lg">
      {children}
    </Modal>
  );
}
