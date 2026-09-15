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
  type SVGProps,
} from "react";
import { createPortal } from "react-dom";
import {
  X,
  Search,
  Inbox,
  CheckCircle2,
  AlertTriangle,
  Info,
  ChevronRight,
  UploadCloud,
} from "lucide-react";
import { cn } from "@/shared/utils/cn";

const buttonBaseClasses =
  "button inline-flex min-h-[42px] items-center justify-center gap-2 whitespace-nowrap rounded-[5px] border border-solid border-transparent px-4 py-[9px] text-[14px] font-[760] no-underline transition-[background,border-color,transform,box-shadow] duration-150 active:enabled:translate-y-px disabled:cursor-not-allowed disabled:opacity-[0.48]";
const buttonVariantClasses: Record<string, string> = {
  primary:
    "button--primary border-accent-600 bg-accent-600 text-white shadow-[0_2px_0_rgba(157,67,17,0.14)] hover:enabled:border-accent-700 hover:enabled:bg-accent-700",
  secondary:
    "button--secondary border-brand-700 bg-white text-brand-800 hover:bg-brand-50",
  ghost:
    "button--ghost border-transparent bg-transparent px-2 text-brand-800 hover:bg-brand-50",
  light:
    "button--light border-[rgba(255,255,255,0.55)] bg-white text-brand-900",
  danger: "button--danger",
};
const buttonSizeClasses: Record<string, string> = {
  sm: "button--sm min-h-[34px] px-[11px] py-1.5 text-[12px]",
  md: "button--md",
  lg: "button--lg min-h-12 px-5 py-[11px]",
};
const badgeToneClasses: Record<string, string> = {
  success:
    "badge--success border-[#c5e7d4] bg-[var(--green-100)] text-[var(--green-700)]",
  warning:
    "badge--warning border-[#f0dc9d] bg-[var(--yellow-100)] text-[var(--yellow-800)]",
  danger:
    "badge--danger border-[#efc7c5] bg-[var(--red-100)] text-[var(--red-700)]",
  info: "badge--info border-[#c5e1ef] bg-brand-100 text-brand-800",
  neutral: "badge--neutral border-[#dbe2e6] bg-[#edf1f3] text-ink-muted",
};
const noticeToneClasses: Record<string, string> = {
  info: "inline-notice--info border-[#c6dfe9] border-l-brand-700 bg-brand-50 text-brand-900",
  danger:
    "inline-notice--danger border-[#efcbc8] border-l-[var(--red-700)] bg-[#fff7f6] text-[var(--red-700)]",
  success:
    "inline-notice--success border-[#cbe8d7] border-l-[var(--green-700)] bg-[#f2fbf6] text-[var(--green-700)]",
  warning:
    "inline-notice--warning border-[#f1dea7] border-l-[#d18b00] bg-[#fffaf0] text-[var(--yellow-800)]",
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
  variant?: string;
  size?: string;
  className?: string;
}

export function buttonClassName({
  variant = "primary",
  size = "md",
  className = "",
}: ButtonClassNameOptions = {}) {
  return cn(
    buttonBaseClasses,
    buttonVariantClasses[variant] || `button--${variant}`,
    buttonSizeClasses[size] || `button--${size}`,
    className,
  );
}

interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  children: ReactNode;
  variant?: string;
  size?: string;
  icon?: IconComponent | null;
}

export function Button({
  children,
  variant = "primary",
  size = "md",
  icon: Icon = null,
  className = "",
  type = "button",
  ...props
}: ButtonProps) {
  return (
    <button
      type={type}
      className={buttonClassName({ variant, size, className })}
      {...props}
    >
      {Icon ? <Icon size={17} aria-hidden="true" /> : null}
      <span>{children}</span>
    </button>
  );
}

export function Badge({
  children,
  tone = "neutral",
}: {
  children: ReactNode;
  tone?: Tone;
}) {
  return (
    <span
      className={cn(
        "badge inline-flex min-h-6 items-center justify-center whitespace-nowrap rounded-full border border-solid border-transparent px-[9px] py-[3px] text-[10px] font-extrabold",
        badgeToneClasses[tone] || badgeToneClasses.neutral,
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
  if (!value) return "Unknown";
  return value
    .replace(/[_-]+/g, " ")
    .replace(/([a-z0-9])([A-Z])/g, "$1 $2")
    .replace(/\s+/g, " ");
}

export function StatusBadge({ status }: { status: unknown }) {
  return <Badge tone={statusTone(status)}>{formatStatusLabel(status)}</Badge>;
}

interface PageHeaderProps {
  eyebrow?: ReactNode;
  title: ReactNode;
  description?: ReactNode;
  actions?: ReactNode;
  breadcrumbs?: ReactNode;
  variant?: string;
  meta?: ReactNode;
}

export function PageHeader({
  eyebrow,
  title,
  description,
  actions,
  breadcrumbs,
  variant = "default",
  meta,
}: PageHeaderProps) {
  return (
    <header className={cn("page-header", `page-header--${variant}`)}>
      <div className="page-header__copy">
        {breadcrumbs ? <div className="breadcrumbs">{breadcrumbs}</div> : null}
        {eyebrow ? <div className="eyebrow">{eyebrow}</div> : null}
        <h1>{title}</h1>
        {description ? <p>{description}</p> : null}
        {meta ? <div className="page-header__meta">{meta}</div> : null}
      </div>
      {actions ? <div className="page-header__actions">{actions}</div> : null}
      {variant === "welcome" ? (
        <div className="page-header__architecture" aria-hidden="true">
          <i />
          <i />
          <i />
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
        "section overflow-visible border border-line bg-white",
        className,
      )}
    >
      {(title || actions) && (
        <div className="section__header">
          <div>
            {title ? <h2>{title}</h2> : null}
            {description ? <p>{description}</p> : null}
          </div>
          {actions ? <div className="section__actions">{actions}</div> : null}
        </div>
      )}
      <div className="section__body">{children}</div>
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
    <div className="metric-strip" role="list">
      {items.map((item) => (
        <div className="metric-strip__item" key={item.label} role="listitem">
          <div className="metric-strip__label">{item.label}</div>
          <div className="metric-strip__value">{item.value}</div>
          {item.note ? (
            <div
              className={`metric-strip__note ${item.tone ? `text-${item.tone}` : ""}`}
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
  const safeValue = Math.min(100, Math.max(0, value));
  return (
    <div
      className={`progress min-w-[120px] ${compact ? "progress--compact" : ""}`}
    >
      {label ? (
        <div className="progress__meta mb-[7px] flex items-center justify-between gap-3 text-[11px] text-ink-muted">
          <span>{label}</span>
          <strong className="text-brand-800">{safeValue}%</strong>
        </div>
      ) : null}
      <div
        className={`progress__track h-[7px] overflow-hidden rounded-[1px] bg-[#e5eaed] ${compact ? "h-[5px]" : ""}`}
        role="progressbar"
        aria-label={label || "Progress"}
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
  placeholder = "Search…",
}: {
  value: string;
  onChange?: (value: string) => void;
  placeholder?: string;
}) {
  return (
    <label className="search-field relative flex min-w-[min(320px,100%)] flex-[1_1_520px] items-center">
      <Search
        className="absolute left-3 text-ink-subtle"
        size={18}
        aria-hidden="true"
      />
      <input
        className="pl-10"
        value={value}
        onChange={(e) => onChange?.(e.target.value)}
        placeholder={placeholder}
        aria-label={placeholder}
      />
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
      className="tabs mb-5 flex gap-7 overflow-x-auto border-b border-solid border-line [scrollbar-width:none]"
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
            className={`relative min-h-[46px] flex-none border-0 bg-transparent px-0.5 py-0 text-[13px] font-bold text-ink-muted ${active === key ? "is-active text-brand-800" : ""}`}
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
}

interface DataTableProps<T extends object> {
  columns: DataTableColumn<T>[];
  rows: T[];
  emptyTitle?: string;
  emptyText?: string;
  rowKey?: keyof T;
}

export function DataTable<T extends object>({
  columns,
  rows,
  emptyTitle = "No data yet",
  emptyText = "Data will appear here when it is created.",
  rowKey,
}: DataTableProps<T>) {
  if (!rows?.length)
    return <EmptyState title={emptyTitle} description={emptyText} />;
  return (
    <div className="table-wrap w-full overflow-x-auto border-y border-line bg-white">
      <table className="data-table min-w-[760px] w-full border-collapse">
        <thead>
          <tr>
            {columns.map((col) => (
              <th
                className="h-11 whitespace-nowrap border-0 border-b border-solid border-line bg-[#eef8f7] px-4 py-0 text-left text-[10px] font-extrabold uppercase tracking-[0.07em] text-brand-900"
                key={String(col.key)}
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
                  className="h-[68px] border-0 border-b border-solid border-line px-4 py-3 align-middle text-[13px] text-ink-muted transition-colors"
                  key={String(col.key)}
                  data-label={
                    typeof col.label === "string"
                      ? col.label
                      : col.dataLabel || ""
                  }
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
    <div className="empty-state grid min-h-[230px] place-content-center place-items-center p-[35px] text-center">
      <div
        className="empty-state__icon grid h-[49px] w-[49px] place-items-center rounded-full bg-brand-50 text-brand-700"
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
}

export function Modal({
  open,
  title,
  description,
  onClose,
  children,
  footer,
  size = "md",
}: ModalProps) {
  const headingRef = useRef<HTMLHeadingElement>(null);
  const dialogRef = useRef<HTMLDivElement>(null);
  const returnFocusRef = useRef<HTMLElement | null>(null);
  const onCloseRef = useRef(onClose);
  useEffect(() => {
    onCloseRef.current = onClose;
  }, [onClose]);
  useEffect(() => {
    if (!open) return undefined;
    returnFocusRef.current = document.activeElement as HTMLElement | null;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const handler = (event: globalThis.KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        onCloseRef.current?.();
        return;
      }
      if (event.key !== "Tab") return;
      const focusable = [
        ...(dialogRef.current?.querySelectorAll<HTMLElement>(
          'button:not(:disabled), input:not(:disabled), select:not(:disabled), textarea:not(:disabled), a[href], [tabindex]:not([tabindex="-1"])',
        ) ?? []),
      ];
      if (!focusable.length) {
        event.preventDefault();
        headingRef.current?.focus();
        return;
      }
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      }
      if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    };
    window.addEventListener("keydown", handler);
    headingRef.current?.focus();
    return () => {
      window.removeEventListener("keydown", handler);
      document.body.style.overflow = previousOverflow;
      returnFocusRef.current?.focus?.();
    };
  }, [open]);
  if (!open) return null;
  return createPortal(
    <div
      className="modal-backdrop fixed inset-0 z-[9999] grid place-items-center bg-slate-950/60 backdrop-blur-sm p-4 md:p-6 overflow-y-auto"
      role="presentation"
      onMouseDown={(e) => e.target === e.currentTarget && onClose?.()}
    >
      <div
        ref={dialogRef}
        className={`modal modal--${size} my-auto max-h-[min(840px,calc(100vh-48px))] overflow-auto rounded-xl bg-white shadow-2xl border border-line ${size === "lg" ? "w-[min(860px,100%)]" : size === "sm" ? "w-[min(440px,100%)]" : "w-[min(580px,100%)]"}`}
        role="dialog"
        aria-modal="true"
        aria-labelledby="modal-title"
        aria-describedby={description ? "modal-description" : undefined}
      >
        <div className="modal__header sticky top-0 z-[2] flex items-start justify-between gap-4 border-b border-solid border-line bg-white/95 backdrop-blur-sm px-[22px] py-5 rounded-t-xl">
          <div>
            <h2
              className="m-0 text-[20px] font-bold text-ink"
              id="modal-title"
              tabIndex={-1}
              ref={headingRef}
            >
              {title}
            </h2>
            {description ? (
              <p
                className="mb-0 mt-1.5 text-[13px] text-ink-muted"
                id="modal-description"
              >
                {description}
              </p>
            ) : null}
          </div>
          <button
            type="button"
            className="icon-button"
            onClick={onClose}
            aria-label="Close dialog"
          >
            <X size={20} aria-hidden="true" />
          </button>
        </div>
        <div className="modal__body p-[22px]">{children}</div>
        {footer ? (
          <div className="modal__footer sticky bottom-0 flex justify-end gap-[9px] border-t border-solid border-line bg-white px-[22px] py-[15px] rounded-b-xl">
            {footer}
          </div>
        ) : null}
      </div>
    </div>,
    document.body,
  );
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
  const onCloseRef = useRef<(() => void) | undefined>(onClose);
  useEffect(() => {
    onCloseRef.current = onClose;
  }, [onClose]);
  useEffect(() => {
    if (!duration || !onCloseRef.current) return undefined;
    const timeoutId = window.setTimeout(() => onCloseRef.current?.(), duration);
    return () => window.clearTimeout(timeoutId);
  }, [children, duration, tone]);
  const Icon =
    tone === "success"
      ? CheckCircle2
      : tone === "danger"
        ? AlertTriangle
        : Info;
  const toast = (
    <div
      className={`toast toast--${tone} fixed right-6 top-[86px] z-[10050] grid min-w-[310px] max-w-[440px] grid-cols-[auto_1fr_auto] items-center gap-[10px] overflow-hidden rounded-sm border border-solid border-line border-l-4 bg-white px-[14px] pb-[17px] pt-[13px] text-[13px] font-[650] shadow-md ${tone === "danger" ? "border-l-[var(--red-700)]" : "border-l-[var(--green-700)]"}`}
      role={tone === "danger" ? "alert" : "status"}
      aria-live={tone === "danger" ? "assertive" : "polite"}
    >
      <Icon size={19} aria-hidden="true" />
      <span>{children}</span>
      {onClose ? (
        <button
          className="border-0 bg-transparent p-[3px]"
          type="button"
          onClick={onClose}
          aria-label="Close notification"
        >
          <X size={16} aria-hidden="true" />
        </button>
      ) : null}
      {duration > 0 && onClose ? (
        <span
          className="toast__progress pointer-events-none absolute inset-x-0 bottom-0 h-1 origin-left bg-current"
          style={{ animationDuration: `${duration}ms` }}
          aria-hidden="true"
        />
      ) : null}
    </div>
  );
  return typeof document === "undefined"
    ? toast
    : createPortal(toast, document.body);
}
type FieldElementProps = {
  children?: ReactNode;
  "aria-label"?: string;
  "aria-labelledby"?: string;
  "aria-describedby"?: string;
};

function labelFieldControls(
  node: ReactNode,
  labelId: string,
  messageId?: string,
): ReactNode {
  if (!React.isValidElement(node)) return node;
  const element = node as ReactElement<FieldElementProps>;
  if (
    typeof element.type === "string" &&
    ["input", "select", "textarea"].includes(element.type)
  ) {
    const describedBy =
      [element.props["aria-describedby"], messageId]
        .filter(Boolean)
        .join(" ") || undefined;
    return React.cloneElement(element, {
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
  required = false,
  error = "",
  hint = "",
  children,
}: {
  label: ReactNode;
  required?: boolean;
  error?: string;
  hint?: string;
  children: ReactNode;
}) {
  const labelId = useId();
  const messageId = useId();
  const hasMessage = Boolean(error || hint);
  return (
    <div
      className={`field grid min-w-0 gap-[7px] ${error ? "field--error" : ""}`}
    >
      <span
        id={labelId}
        className="field__label text-[13px] font-[720] text-ink"
      >
        {label}
        {required ? (
          <b className="text-[var(--red-700)]" aria-hidden="true">
            {" "}
            *
          </b>
        ) : null}
      </span>
      {React.Children.map(children, (child) =>
        labelFieldControls(child, labelId, hasMessage ? messageId : undefined),
      )}
      {error ? (
        <span
          id={messageId}
          className="field__error text-[12px] leading-[1.45] text-[var(--red-700)]"
          role="alert"
        >
          {error}
        </span>
      ) : hint ? (
        <span
          id={messageId}
          className="field__hint text-[12px] leading-[1.45] text-ink-subtle"
        >
          {hint}
        </span>
      ) : null}
    </div>
  );
}

export function UploadZone({
  title = "Drop a file here",
  description = "Or choose a file from your device",
  accept = ".pdf,.doc,.docx,.ppt,.pptx,.xls,.xlsx,.csv,.txt,.mp4,.png,.jpg,.jpeg",
  maxSizeMb = 10,
  onChange,
}: {
  title?: string;
  description?: string;
  accept?: string;
  maxSizeMb?: number;
  onChange?: (file: File | null) => void;
}) {
  const [error, setError] = useState("");
  const [selected, setSelected] = useState<File | null>(null);
  const handleChange = (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;
    const extensions = accept
      .split(",")
      .map((value) => value.trim().toLowerCase())
      .filter((value) => value.startsWith("."));
    const extension = file.name.includes(".")
      ? `.${file.name.split(".").pop()?.toLowerCase()}`
      : "";
    if (!file.size) {
      setError("Choose a file that is not empty.");
      setSelected(null);
      onChange?.(null);
      event.target.value = "";
      return;
    }
    if (extensions.length && !extensions.includes(extension)) {
      setError(`Choose one of these file types: ${extensions.join(", ")}.`);
      setSelected(null);
      onChange?.(null);
      event.target.value = "";
      return;
    }
    if (file.size > maxSizeMb * 1024 * 1024) {
      setError(`File must be ${maxSizeMb} MB or smaller.`);
      setSelected(null);
      onChange?.(null);
      event.target.value = "";
      return;
    }
    setError("");
    setSelected(file);
    onChange?.(file);
  };
  return (
    <label className="upload-zone flex min-h-[190px] cursor-pointer flex-col items-center justify-center gap-[7px] rounded-sm border border-dashed border-[#aebdc5] bg-surface-muted p-7 text-center text-brand-700 hover:border-brand-600 hover:bg-brand-50">
      <UploadCloud size={28} />
      <strong className="text-ink">{title}</strong>
      <span className="text-ink-subtle">{description}</span>
      <small className="text-ink-subtle">
        Supported formats: {accept} · Max {maxSizeMb} MB
      </small>
      <input
        className="pointer-events-none absolute opacity-0"
        type="file"
        accept={accept}
        onChange={handleChange}
      />
      {selected ? <small role="status">Selected: {selected.name}</small> : null}
      {error ? (
        <small className="text-danger" role="alert">
          {error}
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
      className={`inline-notice mb-[18px] grid grid-cols-[auto_1fr] items-start gap-[11px] rounded-sm border border-solid border-l-[3px] px-[14px] py-[13px] ${noticeToneClasses[tone] || noticeToneClasses.info}`}
      role={tone === "danger" ? "alert" : "status"}
    >
      <Icon size={19} aria-hidden="true" />
      <div>
        <strong className="text-[13px]">{title}</strong>
        {children ? (
          <p className="mb-0 mt-1 text-[12px] leading-[1.5] text-inherit">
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
    <button type="button" className="list-link" onClick={onClick}>
      <span>
        <strong>{title}</strong>
        {meta ? <small>{meta}</small> : null}
      </span>
      <span className="list-link__right">
        {right}
        <ChevronRight size={18} />
      </span>
    </button>
  );
}
